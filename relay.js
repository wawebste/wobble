/* relay.js: the backup path, for when two devices can't reach each other directly.
   Messages travel through free public MQTT brokers, encrypted with a key made from the room code. */
(function () {
  'use strict';
  const BROKERS = window.RELAY_BROKERS || ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];   // best first
  const enc = new TextEncoder(), dec = new TextDecoder();
  const usable = () => BROKERS.length > 0 && !!(window.WebSocket && window.crypto && crypto.subtle);
  const rand = () => [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(16).padStart(2, '0')).join('');
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

  async function secrets(roomId) {
    const topic = 'wobbly/' + hex(await crypto.subtle.digest('SHA-256', enc.encode('topic ' + roomId))).slice(0, 32);
    const base = await crypto.subtle.importKey('raw', enc.encode(roomId), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('wobbly pencil relay'), iterations: 100000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return { topic, key };
  }

  /* Just enough MQTT 3.1.1: connect, subscribe to one topic, publish, ping. */
  class Broker {
    constructor(url, secret, mine, onMessage, onUp, onDown) {
      this.secret = secret; this.up = false; this.dead = false; this.inbox = new Uint8Array(0);
      this.sending = Promise.resolve(); this.reading = Promise.resolve();
      const ws = this.ws = new WebSocket(url, 'mqtt'); ws.binaryType = 'arraybuffer';
      const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
      this.str = str;
      ws.onopen = () => this.packet(0x10, [...str('MQTT'), 4, 2, 0, 40, ...str('wob' + rand())]);
      ws.onmessage = e => {
        const add = new Uint8Array(e.data), all = new Uint8Array(this.inbox.length + add.length); all.set(this.inbox); all.set(add, this.inbox.length);
        let at = 0;
        for (;;) {
          let i = at + 1, len = 0, mul = 1, byte = 128;
          while (byte & 128 && i < all.length && i < at + 5) { byte = all[i++]; len += (byte & 127) * mul; mul *= 128; }
          if (byte & 128 || i + len > all.length) break;
          const type = all[at] >> 4, qos = all[at] & 6, body = all.subarray(i, i + len); at = i + len;
          if (type === 2) { if (body[1]) return this.close(); this.packet(0x82, [0, 1, ...str(mine), 0]); }
          else if (type === 9) { this.up = true; onUp(this); }
          else if (type === 3) {
            const data = body.slice(2 + (body[0] << 8 | body[1]) + (qos ? 2 : 0));
            this.reading = this.reading.then(async () => {
              try {
                const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12), additionalData: enc.encode(mine) }, secret.key, data.subarray(12));
                onMessage(this, JSON.parse(dec.decode(plain)));
              } catch (_) {}   // not from this room
            });
          }
        }
        this.inbox = all.slice(at);
      };
      ws.onclose = ws.onerror = () => { if (this.dead) return; this.close(); onDown(this); };
      this.ping = setInterval(() => { if (this.up) this.packet(0xC0, []); }, 15000);
    }
    packet(head, body) {
      if (this.ws.readyState !== 1) return;
      const len = []; let n = body.length; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; len.push(b); } while (n);
      const p = new Uint8Array(1 + len.length + body.length); p[0] = head; p.set(len, 1); p.set(body, 1 + len.length); this.ws.send(p);
    }
    send(topic, m) {
      this.sending = this.sending.then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12)), data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(topic) }, this.secret.key, enc.encode(JSON.stringify(m)))), t = this.str(topic);
        const body = new Uint8Array(t.length + 12 + data.length); body.set(t); body.set(iv, t.length); body.set(data, t.length + 12); this.packet(0x30, body);
      }).catch(() => {});
    }
    close() { if (this.dead) return; this.dead = true; this.up = false; clearInterval(this.ping); this.sending.then(() => setTimeout(() => { try { this.ws.close(); } catch (_) {} }, 50)); }
  }

  /* Looks like a PeerJS connection to the rest of the game: open, send, close and on(). */
  class Link {
    constructor(broker, topic, id) { this.broker = broker; this.topic = topic; this.id = id; this.open = false; this.on_ = {}; this.queue = []; this.relay = true; this.out = 0; this.in = 0; }
    on(k, f) { this.on_[k] = f; }
    fire(k, v) { if (this.on_[k]) this.on_[k](v); }
    send(m) {
      if (!this.open) return;
      this.queue.push(m); if (!this.timer) this.timer = setTimeout(() => this.flush(), 100);   // group quick strokes together
    }
    flush() { clearTimeout(this.timer); this.timer = null; if (this.queue.length) { this.broker.send(this.topic, { id: this.id, n: this.out++, m: this.queue }); this.queue = []; } }
    /* Free brokers sometimes drop messages. A gap closes the link, and rejoining brings back the whole drawing. */
    take(d) { if (this.shut) return; if (d.n !== this.in++) return this.close(); d.m.forEach(m => this.fire('data', m)); }
    close(quiet) { if (this.shut) return; this.flush(); this.shut = true; this.open = false; if (!quiet) this.broker.send(this.topic, { id: this.id, k: 'bye' }); this.fire('close'); }
  }

  /* The host listens on every broker, so it doesn't matter which one a player reaches. */
  async function listen(roomId, onLink) {
    if (!usable()) return;
    const secret = await secrets(roomId), mine = secret.topic + '/host';
    BROKERS.forEach(url => {
      let wait = 2000;
      const start = () => {
        const links = new Map();
        new Broker(url, secret, mine, (b, d) => {
          if (typeof d.id !== 'string' || !/^[0-9a-f]{18}$/.test(d.id)) return;
          let l = links.get(d.id); const to = secret.topic + '/' + d.id;
          if (d.k === 'hi') {
            if (!l) { if (links.size >= 40) return; l = new Link(b, to, d.id); l.open = true; links.set(d.id, l); const id = d.id, gone = l.fire.bind(l); l.fire = (k, v) => { if (k === 'close') links.delete(id); gone(k, v); }; onLink(l); }
            b.send(to, { id: d.id, k: 'ok' });
          } else if (d.k === 'bye') { if (l) l.close(true); }
          else if (!l) b.send(to, { id: d.id, k: 'bye' });   // from before the host reloaded: ask it to join again
          else if (Array.isArray(d.m)) l.take(d);
        }, () => { wait = 2000; }, () => { [...links.values()].forEach(l => l.close(true)); setTimeout(start, wait); wait = Math.min(60000, wait * 2); });
      };
      start();
    });
  }

  /* A player or TV tries every broker and keeps the first one the host answers on. Returns a function that gives up. */
  function reach(roomId, onLink) {
    let done = false; const all = [], timers = [];
    const stop = keep => { done = true; timers.forEach(clearInterval); all.forEach(b => { if (b !== keep) b.close(); }); };
    if (usable()) secrets(roomId).then(secret => {
      if (done) return;
      BROKERS.forEach((url, i) => timers.push(setTimeout(() => {
        const id = rand(), mine = secret.topic + '/' + id, host = secret.topic + '/host'; let link = null;
        all.push(new Broker(url, secret, mine, (b, d) => {
          if (d.id !== id) return;
          if (d.k === 'ok') { if (done || link) return; link = new Link(b, host, id); link.open = true; const gone = link.close.bind(link); link.close = q => { gone(q); b.close(); }; stop(b); onLink(link); }
          else if (link && d.k === 'bye') link.close(true);
          else if (link && Array.isArray(d.m)) link.take(d);
        }, b => { const hi = () => { if (!done) b.send(host, { id, k: 'hi' }); }; hi(); timers.push(setInterval(hi, 2000)); }, () => { if (link) link.close(true); }));
      }, i * 4000)));
    }).catch(() => {});
    return () => { if (!done) stop(null); };
  }
  window.Relay = { usable, listen, reach };
})();
