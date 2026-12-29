/* app.js: screens, saved settings, and the connection between tablets. */
(function () {
  'use strict';
  /* ---------- Settings you may want to change ---------- */
  const PEER_OPTIONS = window.PEER_OPTIONS || { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] } };   // see "Your own connection server" in README.md
  /* ----------------------------------------------------- */

  const { Pad, TOOLS, luma } = window.Draw, Game = window.Game;
  const $app = document.getElementById('app'), $toast = document.getElementById('toast');
  const store = {
    get(k, area) { try { return JSON.parse((area || localStorage).getItem('wobbly.' + k)); } catch (_) { return null; } },
    set(k, v, area) { try { (area || localStorage).setItem('wobbly.' + k, JSON.stringify(v)); } catch (_) {} },
    del(k) { try { localStorage.removeItem('wobbly.' + k); } catch (_) {} }
  };
  const TV = new URLSearchParams(location.search).has('tv');   // this screen only shows the game (see tvScreen)
  let zoom = 1;
  const TEAM = ['Red', 'Blue'], reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'style') Object.assign(n.style, v);
      else if (k.startsWith('on')) n[k] = v; else if (k in n && k !== 'autocorrect') n[k] = v; else n.setAttribute(k, v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) n.append(c);
    return n;
  }
  const btn = (text, cls, onclick, more) => h('button', { type: 'button', class: 'btn ' + cls, onclick, ...more }, text);
  const show = n => { $app.textContent = ''; $app.append(n); };
  let toastTimer;
  function toast(text) { $toast.textContent = text; $toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $toast.classList.remove('show'), 3200); }
  function dialog(...kids) { const d = h('dialog', {}, kids); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d; }
  function ask(text, yes, then) {
    const d = dialog(h('div', { class: 'stack' }, h('h2', {}, text), h('div', { class: 'row end' }, btn('Cancel', '', () => d.close()), btn(yes, 'main', () => { d.close(); then(); }))));
  }

  /* ---------- sound and screen ---------- */
  let audio, muted = !!store.get('muted');
  document.addEventListener('pointerdown', () => {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (_) {}
  });
  function sound(name) {
    if (muted || !audio || audio.state !== 'running') return;
    const notes = { ok: [660, 880], win: [523, 659, 784, 1047], end: [330, 262], close: [440, 494], tick: [900], turn: [587, 784] }[name] || [];
    notes.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.1;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.17);
    });
  }
  let lockWanted = false;
  async function keepAwake() { lockWanted = true; try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (_) {} }
  document.addEventListener('visibilitychange', () => { if (lockWanted) keepAwake(); });
  const setVh = () => {
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight, typing = document.activeElement && document.activeElement.matches('.guessform input');
    if (TV) { zoom = Math.max(1, Math.min(vh / 720, window.innerWidth / 1180)); document.body.style.zoom = zoom; }   // sized to read from the couch
    document.documentElement.style.setProperty('--vh', vh / zoom + 'px'); document.body.classList.toggle('kb', !!typing && vh < screen.height * 0.62 && vh < 620);
  };
  setVh(); window.addEventListener('resize', setVh); if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { setVh(); window.scrollTo(0, 0); });

  /* ---------- setup: title, rules, drawing kit, word lists ---------- */
  const FALLBACK = { title: 'Wobbly Pencil', categories: [{ name: 'Starter', on: true, words: ['sun', 'house', 'tree', 'fish', 'cat', 'car', 'hat', 'boat'] }] };
  const parseWords = t => [...new Set(String(t).split(/[\n,;]+/).map(w => w.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 40)).filter(w => /[\p{L}\p{N}]/u.test(w.split('|')[0])))];
  function cleanSetup(s) {
    s = s && typeof s === 'object' ? s : {};
    const r = s.rules || {}, k = s.kit || {}, hex = c => /^#[0-9a-f]{6}$/i.test(c), num = (v, d, lo, hi) => Number.isFinite(+v) && v != null ? Math.max(lo, Math.min(hi, Math.round(+v))) : d;
    const list = (v, d, ok) => { const a = Array.isArray(v) ? [...new Set(v.filter(ok))] : d; return a.length ? a : d; };
    return {
      v: 2,   // older saved settings used 3 words as the default
      title: String(s.title || 'Wobbly Pencil').slice(0, 30), accent: hex(s.accent) ? s.accent : '#ffc928',
      rules: {
        rounds: num(r.rounds, 3, 1, 10), seconds: num(r.seconds, 90, 15, 600), choices: !s.v && +r.choices === 3 ? 5 : num(r.choices, 5, 1, 5), pictures: r.pictures !== false, guess: r.guess === 'aloud' ? 'aloud' : 'type',
        teams: !!r.teams, hints: r.hints !== false, hostPlays: r.hostPlays !== false, showCategory: r.showCategory !== false
      },
      kit: {
        tools: list(k.tools, ['pen', 'eraser'], t => TOOLS[t]), colors: list(k.colors, ['#1b1b1b', '#e8322b', '#1f6fe0', '#36a83f'], hex).slice(0, 30),
        sizes: list(k.sizes, [6, 14, 30, 60], n => n >= 1 && n <= 200).slice(0, 4), paper: ['plain', 'grid', 'lines', 'dots'].includes(k.paper) ? k.paper : 'plain',
        paperColor: hex(k.paperColor) ? k.paperColor : '#ffffff', stamps: Array.isArray(k.stamps) ? k.stamps.filter(e => typeof e === 'string' && e.length <= 12).slice(0, 18) : []
      },
      categories: (Array.isArray(s.categories) ? s.categories : FALLBACK.categories).filter(c => c && c.name).map(c => ({ name: String(c.name).slice(0, 40), on: c.on !== false, words: parseWords((Array.isArray(c.words) ? c.words : []).join('\n')) }))
    };
  }
  const FIRST_LISTS = ['Easy pictures', 'Animals', 'Food and drink', 'Around the house', 'Actions', 'Places', 'Jobs', 'Things that go', 'Winter holidays', 'Tricky ones'];   // what the site had before it remembered this
  let siteSetup, setup;
  async function loadSetup() {
    let loaded = false;
    try { siteSetup = cleanSetup(await (await fetch('setup.json', { cache: 'no-cache' })).json()); loaded = true; }
    catch (e) { siteSetup = cleanSetup(FALLBACK); console.warn('setup.json could not be read, using a tiny starter list.', e); toast('setup.json could not be read, so a small starter list is loaded.'); }
    const mine = store.get('setup'); setup = mine ? cleanSetup(mine) : JSON.parse(JSON.stringify(siteSetup));
    /* A tablet with its own saved lists still gets lists added to setup.json later, once each, so deleting one sticks. */
    if (loaded) {
      const names = siteSetup.categories.map(c => c.name), known = store.get('known') || FIRST_LISTS;
      if (mine) {
        const fresh = siteSetup.categories.filter(c => !known.includes(c.name) && !setup.categories.some(m => m.name.toLowerCase() === c.name.toLowerCase()));
        if (fresh.length) { setup.categories.unshift(...JSON.parse(JSON.stringify(fresh))); store.set('setup', setup); }
      }
      store.set('known', [...new Set([...known, ...names])]);
    }
  }
  function theme(accent, title) {
    const s = document.documentElement.style; s.setProperty('--accent', accent); s.setProperty('--on-accent', luma(accent) > 120 ? '#1c1f4a' : '#ffffff'); document.title = title;
  }
  function saveSetup() { store.set('setup', setup); theme(setup.accent, setup.title); if (A.game) A.game.hostSays({ t: 'setup' }); }

  /* ---------- connection ---------- */
  const site = (location.host + location.pathname.replace(/[^/]*$/, '')).toLowerCase();
  let hash = 5381; for (const c of site) hash = (hash * 33 ^ c.charCodeAt(0)) >>> 0;
  const roomId = code => 'wobbly-' + hash.toString(36) + '-' + code.toLowerCase();   // keeps your site's rooms apart from other copies
  const newCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
  const token = (() => { let t = store.get('token', sessionStorage); if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('token', t, sessionStorage); } return t; })();

  const A = { role: null, view: null, code: null, game: null, faces: {}, conns: new Map(), art: [], pad: null, screen: null };
  const send = m => { if (A.role === 'host') A.game.handle(A.game.hostId, m, true); else if (A.conn && A.conn.open) A.conn.send(m); };
  function netbar(text) { let b = document.querySelector('.netbar'); if (!text) { if (b) b.remove(); return; } if (!b) { b = h('div', { class: 'netbar', role: 'alert' }); document.body.append(b); } b.textContent = text; }

  function host(name, saved) {
    A.role = 'host'; A.code = saved ? saved.code : newCode(); if (saved) setup = cleanSetup(saved.setup);
    A.game = new Game(setup, (id, m) => { if (id === A.game.hostId) return receive(m); const c = A.conns.get(id); if (c && c.open) c.send(m); }, saved && saved.game);
    A.hostName = saved ? saved.name : name;
    if (!saved && setup.rules.hostPlays) A.game.hostId = A.game.join(token, name, myFace()).player.id;
    if (saved && A.game.hostId) A.game.player(A.game.hostId).token = token;
    A.game.onEnd = recordGame; A.game.onArt = keepArt; if (saved) ((store.get('art') || {}).list || []).forEach(addArt); keepAwake(); openRoom(!!saved);
    A.game.faces(); A.game.push(); A.game.canvas(A.game.hostId);
    let n = 0;
    setInterval(() => {
      A.game.tick();
      if (++n % 8 === 0) store.set('room', { code: A.code, setup, name: A.hostName, game: A.game.snapshot(), when: Date.now() });
      if (n % 12 === 0) for (const [id, c] of A.conns) {
        if (Date.now() - c.heard > 12000) { A.conns.delete(id); c.close(); A.game.offline(id); } else if (c.open) c.send({ t: 'hb', left: A.game.left });
      }
    }, 250);
  }
  /* a player or TV has reached the host, directly or through the relay */
  function accept(c) {
    c.heard = Date.now();
    c.on('data', m => {
      c.heard = Date.now();
      if (!m || typeof m !== 'object') return;
      if (m.t === 'join') {
        const r = m.view ? A.game.watch(String(m.token)) : A.game.join(String(m.token), m.name, m.av);
        if (r.error) { c.send({ t: 'refused', text: r.error }); setTimeout(() => c.close(), 500); return; }
        const old = A.conns.get(r.player.id); c.pid = r.player.id; A.conns.set(c.pid, c); if (old && old !== c) old.close();
        A.game.faces(); shareBoard(c.pid); A.game.push(); A.game.canvas(c.pid); catchUpArt(c, m.have);
      } else if (c.pid && A.conns.get(c.pid) === c) {
        if (m.t === 'leave') { A.conns.delete(c.pid); if (A.game.phase === 'lobby' && A.game.player(c.pid)) A.game.remove(c.pid); else A.game.offline(c.pid); }
        else if (m.t !== 'hb') A.game.handle(c.pid, m, false);
      }
    });
    c.on('close', () => { if (c.pid && A.conns.get(c.pid) === c) { A.conns.delete(c.pid); A.game.offline(c.pid); } });
  }
  function openRoom(keepCode) {
    const peer = A.peer = new Peer(roomId(A.code), PEER_OPTIONS); let opened = false, tries = 0;
    peer.on('open', () => { opened = true; tries = 0; netbar(''); if (A.relayFor !== A.code) { A.relayFor = A.code; Relay.listen(roomId(A.code), accept).catch(() => {}); } });
    peer.on('connection', accept);
    peer.on('disconnected', () => { if (!peer.destroyed) { netbar('New players can’t join right now. Reconnecting…'); setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000 + Math.min(8000, tries++ * 1000)); } });
    peer.on('error', e => {
      console.warn(e.type, e.message);
      if (e.type === 'unavailable-id') {
        peer.destroy();
        if (keepCode) { netbar('Reopening room ' + A.code + '…'); setTimeout(() => openRoom(true), 3000); }
        else { A.code = newCode(); openRoom(false); A.screen = null; render(); }
      } else if (!opened && ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
        netbar('Can’t reach the connection service. Check the internet. Trying again…'); peer.destroy(); setTimeout(() => openRoom(keepCode), 4000);
      } else if (e.type === 'browser-incompatible') netbar('This browser can’t connect tablets. Try Chrome, Silk, Safari or Edge.');
    });
  }

  function join(code, name) {
    A.role = 'player'; A.code = code; A.joined = false; if (TV) store.set('tvcode', code); else store.set('name', name);
    history.replaceState(null, '', '#' + code); keepAwake(); connect(name);
    show(h('div', { class: 'joining' }, !TV && Avatar.face(myFace(), 'hop'), h('h1', {}, (TV ? 'Connecting to ' : 'Joining ') + code), h('p', {}, 'This usually takes a few seconds.'), btn('Cancel', '', home)));
    A.beat = setInterval(() => {
      if (A.conn && A.conn.open) { A.conn.send({ t: 'hb' }); if (Date.now() - A.heard > 12000) retry(name); }
    }, 3000);
  }
  function drop() { clearTimeout(A.slow); clearTimeout(A.backup); clearTimeout(A.again); if (A.stopRelay) A.stopRelay(); const p = A.peer, c = A.conn; A.peer = A.conn = A.stopRelay = null; if (c && c.relay) c.close(); if (p) p.destroy(); }
  function home(message) { const b = A.beat; clearInterval(b); drop(); A.role = 'leaving'; if (typeof message === 'string') store.set('bye', message, sessionStorage); location.hash = ''; location.reload(); }
  function retry(name) {
    if (A.role !== 'player') return;
    drop(); if (A.joined) netbar('Lost the host. Reconnecting…');
    A.again = setTimeout(() => connect(name), 2000);
  }
  /* Try directly first. If that hasn't worked after a few seconds, try the relay too, and use whichever opens first. */
  function connect(name) {
    const peer = A.peer = new Peer(PEER_OPTIONS), mine = () => A.peer === peer;
    const use = c => {   // c is open: this is the connection to keep
      if (!mine() || A.conn) { c.close(); return; }
      A.conn = c; A.heard = Date.now(); clearTimeout(A.backup); A.viaRelay = !!c.relay; if (!c.relay && A.stopRelay) A.stopRelay();
      c.on('data', m => { if (A.conn === c) { A.heard = Date.now(); clearTimeout(A.slow); receive(m); } });
      c.on('close', () => { if (A.conn === c) retry(name); });
      c.send({ t: 'join', token, name, view: TV, av: TV ? null : myFace(), have: A.art.map(a => a.g + a.n) });
    };
    const backup = () => { if (mine() && !A.conn && !A.stopRelay && Relay.usable()) A.stopRelay = Relay.reach(roomId(A.code), use); };
    clearTimeout(A.backup); A.backup = setTimeout(backup, A.viaRelay ? 0 : 5000);
    A.slow = setTimeout(() => {
      if (!mine()) return;
      if (A.joined) retry(name); else home('Couldn’t get through to room ' + A.code + '. Refresh the page on the host’s tablet, then try again with the new code.');
    }, 25000);
    peer.on('open', () => {
      if (!mine()) return;
      const c = peer.connect(roomId(A.code), { reliable: true });
      c.on('open', () => use(c));
    });
    peer.on('error', e => {
      if (!mine() || A.conn) return; console.warn(e.type, e.message);
      if (e.type === 'peer-unavailable' && !A.joined) home('There’s no open room called ' + A.code + '. Check the code on the host’s screen.');
      else if (e.type === 'peer-unavailable' || !Relay.usable()) retry(name);
      else backup();   // the direct route is broken, so go straight to the relay
    });
  }

  function receive(m) {
    if (m.t === 'state') { A.joined = true; if (A.role === 'player') netbar(''); A.view = m; A.ends = Date.now() + m.left; render(); }
    else if (m.t === 'faces') { A.faces = {}; for (const k in m.m) A.faces[k] = Avatar.clean(m.m[k]); if (A.view && A.screen !== 'end') render(); }
    else if (m.t === 'board') { mergeBoard(m.b); if (A.screen === 'end' && A.$board) A.$board.replaceChildren(h('h2', {}, 'Leaderboard'), boardView(false)); }
    else if (m.t === 'canvas') { A.steps = m; if (A.pad && A.screen === 'game') A.pad.load(JSON.parse(JSON.stringify(m.ops)), m.live && JSON.parse(JSON.stringify(m.live))); else A.pending = JSON.parse(JSON.stringify(m)); }
    else if (m.t === 'draw') { if (A.pad && A.screen === 'game') A.pad.apply(JSON.parse(JSON.stringify(m.d))); }
    else if (m.t === 'hb') A.ends = Date.now() + m.left;
    else if (m.t === 'art') addArt(m.a);
    else if (m.t === 'note') { toast(m.text); if (m.sound) sound(m.sound); }
    else if (m.t === 'sound') sound(m.name);
    else if (m.t === 'refused') home(m.text);
  }

  /* ---------- faces ---------- */
  const ICONS = {
    pause: 'M8 5v14M16 5v14', play: 'M7 4l12 8-12 8z',
    sound: 'M4 9v6h4l5 4V5L8 9zM16.5 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12', mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6', menu: 'M5 12h.01M12 12h.01M19 12h.01', door: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
    cup: 'M7 4h10v6a5 5 0 0 1-10 0zM7 6H3.500q0 5 4 5M17 6h3.500q0 5-4 5M12 15v4M8 20h8', pencil: TOOLS.pen.icon, dice: 'M5 5h14v14H5zM9 9h.01M15 15h.01M12 12h.01', x: 'M6 6l12 12M18 6L6 18', swap: 'M4 8h14l-4-4M20 16H6l4 4', check: 'M5 13l4.500 4.500L19 7', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3'
  };
  function ico(name) { const d = h('span', { class: 'icn' }); d.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>'; return d; }
  const iconBtn = (name, label, onclick, cls) => h('button', { type: 'button', class: 'round ' + (cls || ''), title: label, 'aria-label': label, onclick }, ico(name));
  const myFace = () => { let a = store.get('avatar'); if (!a) { a = Avatar.random(); store.set('avatar', a); } return Avatar.clean(a); };
  const faceOf = id => A.faces[id] || Avatar.clean(null);
  const face = (id, cls) => Avatar.face(faceOf(id), cls);
  const room = color => { document.body.style.setProperty('--room', color); const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = color; };

  function avatarMaker(done) {
    let a = myFace(), tab = 'head', color = '#1c1f4a', width = 4;
    const P = Avatar.PARTS, tabs = { head: 'Head', eyes: 'Eyes', mouth: 'Mouth', top: 'Hair and hats', extra: 'Extras', back: 'Background', draw: 'Draw on it' };
    const big = h('div', { class: 'bigface' }), nav = h('div', { class: 'tabs', role: 'tablist' }), body = h('div', { class: 'maker-body' }), tip = h('p', { class: 'hint center' });
    const preview = () => { big.textContent = ''; big.append(Avatar.face(a)); };
    const swatches = (list, key, label) => h('div', { class: 'chips', role: 'group', 'aria-label': label }, list.map(c => h('button', { type: 'button', class: 'ink' + (a[key] === c ? ' on' : ''), style: { background: c }, 'aria-label': label + ' ' + c, 'aria-pressed': String(a[key] === c), onclick: () => { a[key] = c; draw(); } })));
    function draw() {
      preview(); nav.textContent = ''; body.textContent = '';
      for (const k in tabs) nav.append(h('button', { type: 'button', class: 'tab' + (tab === k ? ' on' : ''), role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; draw(); } }, tabs[k]));
      big.classList.toggle('drawable', tab === 'draw'); tip.textContent = tab === 'draw' ? 'Draw right on the face.' : a.ink.length ? 'Your doodles stay on top.' : '';
      if (tab === 'back') body.append(swatches(Avatar.BACK, 'back', 'Background'));
      else if (tab === 'draw') {
        body.append(h('div', { class: 'chips' }, ['#1c1f4a', '#ffffff', '#f0452f', '#ff9f45', '#ffcf33', '#2f9e62', '#3aa7e8', '#9168e8', '#ff5fa2', '#8a5427'].map(c => h('button', { type: 'button', class: 'ink' + (c === color ? ' on' : ''), style: { background: c }, 'aria-label': 'Draw with ' + c, 'aria-pressed': String(c === color), onclick: () => { color = c; draw(); } }))),
          h('div', { class: 'chips' }, [[2, 'Thin'], [4, 'Medium'], [9, 'Thick']].map(([w, n]) => h('button', { type: 'button', class: 'chip' + (w === width ? ' on' : ''), 'aria-pressed': String(w === width), onclick: () => { width = w; draw(); } }, n))),
          h('div', { class: 'row' }, btn('Undo', 'small', () => { a.ink.pop(); draw(); }), btn('Erase my drawing', 'small', () => { a.ink = []; draw(); }), a.head === 'none' ? btn('Bring back the face', 'small', () => { a.head = 'round'; draw(); }) : btn('Start from blank', 'small', () => { a.head = 'none'; draw(); })));
      } else {
        const names = Object.keys(P[tab]);
        body.append(h('div', { class: 'options' }, names.map(n => { const b = h('button', { type: 'button', class: 'option' + (a[tab] === n ? ' on' : ''), 'aria-label': tabs[tab] + ': ' + n, 'aria-pressed': String(a[tab] === n), onclick: () => { a[tab] = n; if (tab !== 'head' && a.head === 'none') a.head = 'round'; draw(); } }); b.append(Avatar.face({ ...a, head: tab !== 'head' && a.head === 'none' ? 'round' : a.head, [tab]: n, ink: [] })); return b; })));
        if (tab === 'head') body.prepend(swatches(Avatar.SKIN, 'skin', 'Skin'));
        if (tab === 'top' || tab === 'extra') body.prepend(swatches(Avatar.HAIR, 'hair', 'Hair and hat color'));
      }
    }
    let stroke = null;
    const at = e => { const r = big.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 100), Math.round((e.clientY - r.top) / r.height * 100)]; };
    big.addEventListener('pointerdown', e => {
      if (tab !== 'draw') return; if (a.ink.reduce((n, s) => n + s.p.length, 0) > 1500) return toast('That’s all the ink. Undo something to draw more.');
      e.preventDefault(); try { big.setPointerCapture(e.pointerId); } catch (_) {} stroke = { c: color, w: width, p: at(e) }; a.ink.push(stroke); preview(); });
    big.addEventListener('pointermove', e => { if (!stroke || stroke.p.length > 400) return; const [x, y] = at(e), n = stroke.p.length; if (Math.hypot(x - stroke.p[n - 2], y - stroke.p[n - 1]) >= 2) { stroke.p.push(x, y); preview(); } });
    const up = () => { if (stroke) { stroke = null; draw(); } }; big.addEventListener('pointerup', up); big.addEventListener('pointercancel', up);
    const d = dialog(h('div', { class: 'maker' }, h('div', { class: 'maker-side' }, h('h2', {}, 'Your avatar'), big, tip, h('button', { type: 'button', class: 'btn', onclick: () => { const ink = a.ink; a = Avatar.random(); a.ink = tab === 'draw' ? ink : []; draw(); } }, ico('dice'), 'Surprise me')),
      h('div', { class: 'maker-main' }, nav, body, h('div', { class: 'row end' }, btn('Cancel', '', () => d.close()), btn('Save avatar', 'main', () => { a = Avatar.clean(a); store.set('avatar', a); d.close(); done(a); })))));
    d.classList.add('wide'); draw();
  }

  /* ---------- leaderboard ----------
     Every finished game is a small record: { id, when, r: [{ n: name, p: points, w: won }] }.
     The host's tablet sends its records to the others, so any tablet that has played can host next time. */
  const nameKey = n => String(n).trim().toLowerCase();
  function cleanBoard(b) {
    b = b && typeof b === 'object' ? b : {}; const seen = new Set();
    const games = (Array.isArray(b.games) ? b.games : []).filter(g => g && typeof g.id === 'string' && g.id.length < 40 && Number.isFinite(g.when) && Array.isArray(g.r) && !seen.has(g.id) && seen.add(g.id))
      .map(g => ({ id: g.id, when: g.when, r: g.r.slice(0, 16).filter(x => x && x.n).map(x => ({ n: String(x.n).slice(0, 18), p: Math.max(0, Math.min(9999, Math.round(+x.p) || 0)), w: x.w ? 1 : 0 })) })).sort((a, b) => a.when - b.when).slice(-250);
    const faces = {}, src = b.faces && typeof b.faces === 'object' ? b.faces : {}; Object.keys(src).filter(k => k !== '__proto__').slice(-40).forEach(k => { faces[k.slice(0, 18)] = Avatar.clean(src[k]); });
    return { games, gone: (Array.isArray(b.gone) ? b.gone : []).filter(x => typeof x === 'string').slice(-250), faces };
  }
  const board = () => cleanBoard(store.get('board'));
  function mergeBoard(theirs) {
    const mine = board(), t = cleanBoard(theirs), gone = new Set(t.gone);
    store.set('board', cleanBoard({ games: [...mine.games.filter(g => !gone.has(g.id)), ...t.games], gone: mine.gone, faces: Object.assign({}, mine.faces, t.faces) }));
  }
  function recordGame() {
    const g = A.game, won = g.winners(); if (!g.players.some(p => p.score > 0)) return;
    const b = board(); b.games.push({ id: token.slice(0, 8) + Date.now().toString(36), when: Date.now(), r: g.players.map(p => ({ n: p.name, p: p.score, w: won.includes(p) ? 1 : 0 })) });
    g.players.forEach(p => { const k = nameKey(p.name); delete b.faces[k]; b.faces[k] = p.av; });
    store.set('board', b); shareBoard();
  }
  function shareBoard(id) { const m = { t: 'board', b: board() }; for (const [k, c] of A.conns) if ((id == null || k === id) && c.open) c.send(m); }
  const boardPick = { span: 'all', sort: 'w' };
  function standings() {
    const b = board(), today = new Date().toDateString(), rows = new Map();
    for (const g of b.games) if (boardPick.span === 'all' || new Date(g.when).toDateString() === today) for (const x of g.r) {
      const k = nameKey(x.n), o = rows.get(k) || { n: x.n, g: 0, w: 0, p: 0, b: 0 }; o.n = x.n; o.g++; o.w += x.w; o.p += x.p; o.b = Math.max(o.b, x.p); rows.set(k, o);
    }
    const s = boardPick.sort; return [...rows.values()].map(o => ({ ...o, face: b.faces[nameKey(o.n)] || Avatar.clean(null) })).sort((x, y) => y[s] - x[s] || y.w - x.w || y.p - x.p || x.n.localeCompare(y.n));
  }
  function boardView(canClear) {
    const root = h('div', { class: 'board' });
    const pick = (key, list) => h('div', { class: 'seg' }, list.map(([v, t]) => h('button', { type: 'button', class: boardPick[key] === v ? 'on' : '', 'aria-pressed': String(boardPick[key] === v), onclick: () => { boardPick[key] = v; draw(); } }, t)));
    function draw() {
      const rows = standings(), any = board().games.length, s = boardPick.sort, me = nameKey(store.get('name') || ''); let rank = 0;
      root.textContent = '';
      if (any) root.append(h('div', { class: 'row' }, pick('span', [['all', 'All time'], ['today', 'Today']]), pick('sort', [['w', 'Wins'], ['p', 'Points'], ['b', 'Best game']])));
      root.append(!rows.length ? h('div', { class: 'empty' }, ico('cup'), h('p', {}, any ? 'No games finished today yet.' : 'Finish a game and everyone’s wins and points show up here.'))
        : h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Place')), h('th', { scope: 'col', class: 'who' }, 'Player'), [['w', 'Wins'], ['p', 'Points'], ['b', 'Best'], ['g', 'Games']].map(([k, t]) => h('th', { scope: 'col', class: k === s ? 'key' : '' }, t)))),
          h('tbody', {}, rows.map((o, i) => { if (!i || rows[i - 1][s] !== o[s]) rank = i + 1; return h('tr', { class: nameKey(o.n) === me ? 'me' : '' }, h('td', {}, h('span', { class: 'medal m' + rank }, String(rank))), h('td', { class: 'who' }, h('div', { class: 'whois' }, Avatar.face(o.face), h('b', {}, o.n))), ['w', 'p', 'b', 'g'].map(k => h('td', { class: k === s ? 'key' : '' }, String(o[k])))); }))));
      if (canClear && any) root.append(h('div', {}, btn('Clear the leaderboard', 'small danger', () => ask('Clear every saved score? This can’t be undone.', 'Clear', () => { const b = board(); store.set('board', { games: [], gone: [...b.gone, ...b.games.map(g => g.id)], faces: {} }); if (A.role === 'host') shareBoard(); draw(); }))));
    }
    draw(); return root;
  }
  function boardDialog() { const d = dialog(h('div', { class: 'stack' }, h('div', { class: 'row between' }, h('h2', {}, 'Leaderboard'), iconBtn('x', 'Close', () => d.close(), 'plain')), boardView(!A.role || A.role === 'host'))); d.classList.add('mid'); }

  /* ---------- drawings from this game ----------
     The host turns each finished drawing into a small picture { g: game, n: turn, by, word, img } and sends it round.
     They scroll past on the winner screen until the next game starts. */
  function addArt(a) {
    if (!a || typeof a !== 'object' || typeof a.g !== 'string' || !Number.isInteger(a.n) || !/^data:image\/jpeg;base64,[\w+/=]+$/.test(a.img)) return;
    if (A.art.length && A.art[0].g !== a.g) A.art = [];
    if (A.art.some(b => b.n === a.n)) return;
    A.art.push({ g: a.g, n: a.n, by: String(a.by).slice(0, 18), word: String(a.word).slice(0, 40), img: a.img }); A.art.sort((x, y) => x.n - y.n);
    if (A.screen === 'end') { clearTimeout(A.reelSoon); A.reelSoon = setTimeout(() => { if (A.screen === 'end') fillReel(); }, 400); }
  }
  function keepArt(info) {
    if (!A.pad) return;
    const a = { ...info, img: A.pad.picture() }; addArt(a);
    for (const c of A.conns.values()) if (c.open) c.send({ t: 'art', a });
    // The copy for "Resume it" has a size limit so it can't crowd out the saved room. The newest drawings win.
    let room = 2e6; store.set('art', { list: [...A.art].reverse().filter(x => (room -= x.img.length) > 0).reverse() });
  }
  /* Someone who joins late or reconnects gets the drawings they missed, a few at a time so the game keeps moving. */
  function catchUpArt(c, have) {
    const list = A.art.filter(a => a.g === A.game.gameId && !(Array.isArray(have) && have.includes(a.g + a.n)));
    const next = () => { if (!list.length || !c.open) return; c.send({ t: 'art', a: list.shift() }); setTimeout(next, c.relay ? 150 : 30); }; next();
  }
  function showArt(a) {
    const d = dialog(h('div', { class: 'stack center' }, h('img', { class: 'bigart', src: a.img, alt: 'Drawing of ' + a.word }), h('h2', {}, a.word), h('p', {}, 'Drawn by ' + a.by), btn('Close', 'main', () => d.close())));
    d.classList.add('mid'); A.$reel.classList.add('hold'); d.addEventListener('close', () => A.$reel.classList.remove('hold'));
  }
  function fillReel() {
    const list = A.art.filter(a => a.g === A.view.game), reel = A.$reel; reel.hidden = !list.length; if (!list.length) return;
    const set = copy => h('div', { class: 'reelset', 'aria-hidden': copy ? 'true' : null }, list.map(a => h('button', { type: 'button', class: 'art', tabIndex: copy || TV ? -1 : 0, 'aria-label': a.word + ', drawn by ' + a.by, onclick: () => showArt(a) }, h('img', { src: a.img, alt: '' }), h('b', {}, a.word), h('span', {}, a.by))));
    const first = set(false), belt = h('div', { class: 'belt' }, first); reel.replaceChildren(belt);
    if (reduced) return;   // stays still and can be swiped instead
    // Enough drawings to fill the screen: loop without a gap. Only a few: they cross from one side to the other.
    const w = first.offsetWidth, wide = reel.clientWidth, loop = w >= wide;
    if (loop) belt.append(set(true));
    belt.style.setProperty('--from', loop ? '0px' : wide + 'px'); belt.style.setProperty('--to', -w + 'px'); belt.style.animationDuration = (loop ? w : w + wide) / 70 + 's';
    if (!loop) belt.style.animationDelay = -wide * 0.4 / 70 + 's';   // the first one is already on screen
    A.reelWide = wide;
  }
  window.addEventListener('resize', () => { if (A.screen === 'end' && A.$reel.clientWidth !== A.reelWide) { clearTimeout(A.reelSoon); A.reelSoon = setTimeout(() => { if (A.screen === 'end') fillReel(); }, 200); } });

  /* ---------- screens ---------- */
  function homeScreen() {
    const code0 = location.hash.slice(1).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4), saved = store.get('room'), bye = store.get('bye', sessionStorage); store.set('bye', null, sessionStorage);
    const name = h('input', { class: 'field', maxLength: 14, value: store.get('name') || '', placeholder: 'Type your name', autocomplete: 'off', 'aria-label': 'Your name' });
    const code = h('input', { class: 'field code-in', maxLength: 4, value: code0, placeholder: 'ABCD', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, 'aria-label': 'Room code' });
    const who = () => { const n = name.value.trim(); if (!n) { toast('Type your name first.'); name.focus(); } else store.set('name', n); return n; };
    const go = e => { e.preventDefault(); const c = code.value.toUpperCase().replace(/[^A-Z]/g, ''); if (!who()) return; if (c.length !== 4) { toast('The room code is 4 letters.'); code.focus(); } else join(c, name.value.trim()); };
    const me = h('button', { type: 'button', class: 'meface', 'aria-label': 'Change your avatar', onclick: () => avatarMaker(paintMe) });
    function paintMe() { const a = myFace(); me.textContent = ''; me.append(Avatar.face(a), h('span', { class: 'tag' }, ico('pencil'), 'Change')); room(a.back); }
    paintMe();
    const line = h('div', { class: 'squiggle' }); line.innerHTML = '<svg viewBox="0 0 420 34" aria-hidden="true"><path d="M8 22c40-28 48 18 90-2s44 18 88-2 46 16 90-1 60 6 136-8"/></svg>';
    show(h('main', { class: 'home' },
      h('header', { class: 'hero' }, h('h1', { class: setup.title.length > 16 ? 'long' : '' }, setup.title), line, h('p', {}, 'One person draws. Everyone else guesses.')),
      h('div', { class: 'stack' },
        bye && h('div', { class: 'panel alert', role: 'alert' }, bye),
        saved && Date.now() - saved.when < 3 * 3600e3 && h('div', { class: 'panel row between' }, h('div', { class: 'grow' }, h('b', {}, 'You were hosting room ' + saved.code), h('div', { class: 'hint' }, 'Scores and drawings are still on this tablet.')), h('div', { class: 'row' }, btn('Forget it', 'small', () => { store.del('room'); store.del('art'); homeScreen(); }), btn('Resume it', 'small main', () => host(saved.name, saved)))),
        h('section', { class: 'panel stack' }, h('div', { class: 'mewrap' }, me, h('label', { class: 'lbl grow' }, 'Your name', name)),
          h('form', { class: 'joinrow', onsubmit: go }, h('label', { class: 'lbl' }, 'Room code', code), h('button', { class: 'btn go large' }, 'Join')),
          h('div', { class: 'or' }, 'or'),
          btn('Host a game', 'main large', () => { if (who()) { store.del('room'); host(name.value.trim()); } })),
        h('button', { type: 'button', class: 'btn', onclick: boardDialog }, ico('cup'), 'Leaderboard'),
        h('a', { class: 'tvlink', href: '?tv' }, 'Show the game on this screen, like a TV'))));
    if (code0 && !name.value) name.focus();
  }

  function render() {
    const v = A.view; if (!v) return;
    theme(v.accent, v.title);
    const screen = v.phase === 'lobby' ? 'lobby' : v.phase === 'end' ? 'end' : 'game';
    if (screen !== A.screen) {
      A.screen = screen; if (A.pad) { A.pad.destroy(); A.pad = null; } document.querySelectorAll('dialog').forEach(d => d.close());
      ({ lobby: TV ? buildTvLobby : A.role === 'host' ? buildHostLobby : buildGuestLobby, end: endScreen, game: buildGame })[screen]();
    }
    const dr = v.players.find(p => p.id === v.drawer); room(screen === 'game' && dr ? faceOf(dr.id).back : v.accent);
    ({ lobby: updateLobby, end: () => {}, game: updateGame })[screen]();
  }

  /* lobby */
  const editFace = () => avatarMaker(av => send({ t: 'avatar', av }));
  function roomQr() {
    const url = location.origin + location.pathname + '#' + A.code, q = qrcode(0, 'M'); q.addData(url); q.make();
    let d = ''; const n = q.getModuleCount(); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + x + ' ' + y + 'h1v1h-1z';
    const pic = h('div'); pic.innerHTML = '<svg class="qr" role="img" aria-label="Scan to join" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges"><path d="' + d + '"/></svg>';
    return { url, svg: pic.firstChild };
  }
  function buildHostLobby() {
    const { url, svg } = roomQr();
    A.$people = h('section', { class: 'bench', 'aria-label': 'Players' }); A.$start = btn('Start game', 'go large', () => send({ t: 'start' })); A.$why = h('p', { class: 'hint center' }); A.$lock = h('span'); A.$tab = h('div'); A.$tabs = h('div', { class: 'tabs', role: 'tablist' });
    show(h('main', { class: 'lobby' },
      h('aside', { class: 'panel ticket' }, h('div', { class: 'ticket-code' }, h('p', { class: 'hint' }, 'Room code'), h('div', { class: 'roomcode' }, A.code)), svg,
        h('p', { class: 'hint ticket-how' }, 'Scan this on each tablet, or open ', h('b', {}, url.split('#')[0].replace(/^https?:\/\//, '')), ' and type the code.'),
        h('div', { class: 'ticket-go' }, A.$start, A.$why, A.$lock)),
      h('div', { class: 'lobby-main' }, A.$people, h('section', { class: 'panel' }, A.$tabs, A.$tab))));
    A.tab = A.tab || 'words'; hostTab();
  }
  function buildGuestLobby() {
    A.$people = h('section', { class: 'bench', 'aria-label': 'Players' }); A.pad = new Pad(A.view.kit); A.pad.setEnabled(true); A.kitKey = JSON.stringify(A.view.kit);
    show(h('main', { class: 'lobby guest' }, h('div', { class: 'guest-side' }, h('div', {}, h('h1', {}, 'You’re in!'), h('p', {}, 'Room ' + A.code + '. The host will start the game soon. Doodle while you wait; only you can see it.')), A.$people,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small main', onclick: editFace }, ico('pencil'), 'Avatar'), h('button', { type: 'button', class: 'btn small', onclick: boardDialog }, ico('cup'), 'Leaderboard'), btn('Leave', 'small', leave))), h('div', { class: 'padwrap' }, A.pad.root)));
  }
  function leave() { ask('Leave this room?', 'Leave', () => { send({ t: 'leave' }); setTimeout(home, 250); }); }
  function kick(p) { ask('Remove ' + p.name + '?', 'Remove', () => { const pl = A.game.player(p.id), c = A.conns.get(p.id); if (pl) A.game.banned.push(pl.token); if (c) { c.send({ t: 'refused', text: 'The host removed you from this room.' }); A.conns.delete(p.id); setTimeout(() => c.close(), 500); } A.game.remove(p.id); }); }
  function updateLobby() {
    const v = A.view, isHost = A.role === 'host', known = A.benchSeen || new Set();
    if (!isHost && A.pad && A.kitKey !== JSON.stringify(v.kit)) { A.kitKey = JSON.stringify(v.kit); A.pad.setKit(v.kit); }
    const one = p => { const mine = p.id === v.you, f = face(p.id); return h('div', { class: 'sitter' + (p.online ? '' : ' away') + (known.has(p.id) ? '' : ' new') },
      mine ? h('button', { type: 'button', class: 'meface', 'aria-label': 'Change your avatar', onclick: editFace }, f, h('span', { class: 'tag' }, ico('pencil'))) : f, h('span', { class: 'nm' }, p.name + (mine ? ' (you)' : '')),
      h('span', { class: 'mini' }, v.rules.teams && (isHost || mine) && iconBtn('swap', 'Move ' + p.name + ' to the other team', () => send({ t: 'team', id: p.id, team: p.team ? 0 : 1 }), 'tiny'), isHost && !mine && iconBtn('x', 'Remove ' + p.name, () => kick(p), 'tiny'))); };
    A.$people.textContent = '';
    if (v.rules.teams) A.$people.append(...[0, 1].map(t => h('div', { class: 'team' }, h('h3', { class: 't' + t }, TEAM[t] + ' team'), h('div', { class: 'sitters' }, v.players.filter(p => p.team === t).map(one)))));
    else A.$people.append(h('div', { class: 'sitters' }, v.players.map(one), isHost && v.players.length < 2 && h('p', { class: 'invite' }, v.players.length ? 'Now get the other tablets in with the room code.' : 'Players show up here when they join.')));
    A.benchSeen = new Set(v.players.map(p => p.id));
    if (isHost) {
      const why = A.game.problem(); A.$start.disabled = !!why; A.$why.textContent = why || ''; A.$why.hidden = !why;
      A.$lock.textContent = ''; A.$lock.append(h('button', { type: 'button', class: 'btn small quiet', 'aria-pressed': String(v.locked), onclick: () => send({ t: 'lock' }) }, ico('lock'), v.locked ? 'Room is locked. Unlock' : 'Lock the room'));
      if (v.tvs) A.$lock.append(h('p', { class: 'hint center' }, v.tvs === 1 ? 'Showing on a TV' : 'Showing on ' + v.tvs + ' TVs'));
    }
  }

  /* host tabs */
  function hostTab() {
    const tabs = { words: 'Words', kit: 'Drawing kit', rules: 'Rules', board: 'Leaderboard', save: 'Save and share' };
    A.$tabs.textContent = '';
    for (const k in tabs) A.$tabs.append(h('button', { type: 'button', class: 'tab' + (A.tab === k ? ' on' : ''), role: 'tab', 'aria-selected': String(A.tab === k), onclick: () => { A.tab = k; hostTab(); } }, tabs[k]));
    if (A.pad) { A.pad.destroy(); A.pad = null; }
    A.$tab.textContent = ''; A.$tab.append({ words: wordsTab, kit: kitTab, rules: rulesTab, board: () => boardView(true), save: saveTab }[A.tab]());
  }
  const changed = () => { saveSetup(); hostTab(); };

  function wordsTab() {
    const total = setup.categories.filter(c => c.on).reduce((n, c) => n + c.words.length, 0);
    return h('div', { class: 'stack' },
      h('div', { class: 'row' }, h('p', { class: 'grow' }, 'Tap a list to use it in the game. ', h('b', {}, total + ' words'), ' in play.'), btn('New word list', 'main small', () => editCat(null))),
      h('div', { class: 'cats' }, setup.categories.map(c => h('div', { class: 'cat' + (c.on ? ' on' : '') },
        h('button', { type: 'button', class: 'pickit', 'aria-pressed': String(c.on), onclick: () => { c.on = !c.on; changed(); } }, h('span', { class: 'tick' }, c.on ? ico('check') : ''), h('span', {}, h('b', {}, c.name), h('div', { class: 'hint' }, c.words.length + ' words'))),
        h('button', { type: 'button', class: 'edit', onclick: () => editCat(c), 'aria-label': 'Edit ' + c.name }, 'Edit')))));
  }
  function editCat(cat) {
    const name = h('input', { class: 'field', maxLength: 40, value: cat ? cat.name : '', placeholder: 'e.g. Our family' }), words = h('textarea', { class: 'field', value: cat ? cat.words.join('\n') : '', placeholder: 'One per line, or separated by commas' }), count = h('span', { class: 'hint' });
    const recount = () => { count.textContent = parseWords(words.value).length + ' words'; }; words.oninput = recount; recount();
    const prompt = h('textarea', { class: 'field', readOnly: true, style: { minHeight: '96px' } }), theme = h('input', { class: 'field', placeholder: 'e.g. dinosaurs, 90s movies, camping' });
    const write = () => { prompt.value = 'Make a word list for a family draw-and-guess game. Theme: ' + (theme.value.trim() || name.value.trim() || '(your theme)') + '. Give me 40 things that can be drawn, 1 to 3 words each, from easy to hard, no duplicates. Reply with only the words, one per line. If something has two common names, write them as name|other name.'; };
    theme.oninput = write; write();
    const d = dialog(h('form', { class: 'stack', onsubmit: e => {
      e.preventDefault(); const w = parseWords(words.value), n = name.value.trim();
      if (!n) { name.focus(); return toast('Give the list a name.'); } if (!w.length) { words.focus(); return toast('Add at least one word.'); }
      if (cat) { cat.name = n; cat.words = w; } else setup.categories.unshift({ name: n, on: true, words: w });
      d.close(); changed();
    } }, h('h2', {}, cat ? 'Edit word list' : 'New word list'), h('label', { class: 'lbl' }, 'Name', name), h('label', { class: 'lbl' }, 'Words', words), h('div', { class: 'row' }, count, h('span', { class: 'hint' }, 'To accept two answers, write couch|sofa. To choose a word’s picture, add an emoji after it, like Grandma 👵.')),
      h('details', {}, h('summary', { style: { fontWeight: '700', padding: '8px 0', cursor: 'pointer' } }, 'Stuck for ideas? Get an AI to write the list'),
        h('div', { class: 'stack' }, h('label', { class: 'lbl' }, 'Theme', theme), prompt, h('div', { class: 'row' }, btn('Copy this request', 'small', async () => { try { await navigator.clipboard.writeText(prompt.value); } catch (_) { prompt.focus(); prompt.select(); document.execCommand('copy'); } toast('Copied. Paste it into Claude or another chatbot.'); }), h('span', { class: 'hint' }, 'Then paste its answer into Words above.')))),
      h('div', { class: 'row' }, h('button', { class: 'btn main' }, 'Save list'), btn('Cancel', '', () => d.close()), h('span', { class: 'grow' }),
        cat && btn('Delete', 'danger', () => ask('Delete “' + cat.name + '”?', 'Delete', () => { setup.categories = setup.categories.filter(c => c !== cat); d.close(); changed(); })))));
    (cat ? words : name).focus();
  }

  function seg(value, options, set) { return h('div', { class: 'seg' }, options.map(([v, t]) => h('button', { type: 'button', class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => { set(v); changed(); } }, t))); }
  function iconSvg(t) { const d = h('div'); d.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + TOOLS[t].icon + '"/></svg>'; return d.firstChild; }
  function kitTab() {
    const k = setup.kit; A.pad = new Pad(k); A.pad.setEnabled(true);
    const live = () => { saveSetup(); A.pad.setKit(k); };
    const ink = (value, title, onpick) => h('label', { class: 'ink', title, style: { background: value } }, h('input', { type: 'color', value, 'aria-label': title, oninput: e => { e.target.parentNode.style.background = e.target.value; }, onchange: e => onpick(e.target.value) }));
    let removing = false; const colors = h('div', { class: 'chips' });
    const drawColors = () => {
      colors.textContent = '';
      k.colors.forEach((c, i) => colors.append(removing ? h('button', { type: 'button', class: 'ink', style: { background: c, color: luma(c) > 128 ? '#1c1f4a' : '#fff', fontWeight: 700 }, 'aria-label': 'Remove ' + c, onclick: () => { if (k.colors.length > 1) { k.colors.splice(i, 1); live(); drawColors(); } else toast('Keep at least one color.'); } }, '✕') : ink(c, 'Change ' + c, n => { if (k.colors.includes(n)) toast('That color is already there.'); else k.colors[i] = n; live(); drawColors(); })));
      if (!removing && k.colors.length < 30) { const a = ink('#00b3a4', 'Add a color', n => { if (!k.colors.includes(n)) k.colors.push(n); live(); drawColors(); }); a.classList.add('add'); a.style.background = ''; a.prepend('+'); colors.append(a); }
      colors.append(btn(removing ? 'Done' : 'Remove some', 'small', () => { removing = !removing; drawColors(); }));
    }; drawColors();
    const papers = [['#ffffff', 'White'], ['#f3e3c3', 'Kraft'], ['#20302c', 'Chalkboard'], ['#cfe6ff', 'Sky']];
    const stamps = h('input', { class: 'field', value: k.stamps.join(' '), 'aria-label': 'Stamps', onchange: e => {
      const t = e.target.value.replace(/\s/g, ''); k.stamps = [...new Set(window.Intl && Intl.Segmenter ? [...new Intl.Segmenter().segment(t)].map(s => s.segment) : e.target.value.trim().split(/\s+/))].filter(Boolean).slice(0, 18); live(); } });
    return h('div', { class: 'kitgrid' }, h('div', { class: 'stack' },
      h('h3', {}, 'Tools players can use'), h('div', { class: 'chips' }, Object.keys(TOOLS).map(t => h('button', { type: 'button', class: 'chip' + (k.tools.includes(t) ? ' on' : ''), 'aria-pressed': String(k.tools.includes(t)), onclick: () => {
        if (k.tools.includes(t)) { if (k.tools.length === 1) return toast('Keep at least one tool.'); k.tools = k.tools.filter(x => x !== t); } else k.tools = Object.keys(TOOLS).filter(x => x === t || k.tools.includes(x)); changed(); } }, iconSvg(t), TOOLS[t].name))),
      h('h3', {}, 'Colors'), h('p', { class: 'hint' }, 'Tap a color to change it.'), colors,
      h('h3', {}, 'Brush sizes'), h('div', { class: 'stack' }, k.sizes.map((z, i) => h('label', { class: 'row' }, h('span', { style: { width: '66px' } }, ['Small', 'Medium', 'Large', 'Huge'][i]), h('input', { type: 'range', min: 2, max: 120, value: z, class: 'grow', 'aria-label': ['Small', 'Medium', 'Large', 'Huge'][i] + ' brush', onchange: e => { const n = +e.target.value; if (k.sizes.includes(n)) { e.target.value = k.sizes[i]; return toast('Another brush already has that size.'); } k.sizes[i] = n; live(); } })))),
      h('h3', {}, 'Paper'), h('div', { class: 'chips' }, papers.map(([c, n]) => h('button', { type: 'button', class: 'chip' + (k.paperColor === c ? ' on' : ''), onclick: () => { k.paperColor = c; changed(); } }, h('span', { class: 'blob', style: { background: c, boxShadow: 'inset 0 0 0 1.5px rgba(28,31,74,.3)' } }), n)), ink(k.paperColor, 'Your own paper color', c => { k.paperColor = c; changed(); })),
      h('div', {}, seg(k.paper, [['plain', 'Plain'], ['grid', 'Grid'], ['lines', 'Lines'], ['dots', 'Dots']], v => { k.paper = v; })),
      h('h3', {}, 'Stamps'), h('p', { class: 'hint' }, 'Any emoji or letters. Turn on the Stamp tool to use them.'), stamps),
    h('div', { class: 'stack' }, h('h3', {}, 'Try it'), h('div', { class: 'tryout' }, A.pad.root)));
  }
  function rulesTab() {
    const r = setup.rules, opt = (t, hint, c) => h('div', { class: 'opt' }, h('div', {}, h('b', {}, t), hint && h('div', { class: 'hint' }, hint)), c), yn = k => seg(r[k], [[true, 'On'], [false, 'Off']], v => { r[k] = v; });
    const near = (v, list) => (list.includes(v) ? list : [...list, v].sort((a, b) => a - b)).map(n => [n, String(n)]);
    return h('div', { class: 'opts' },
      opt('Game name', 'Shown on every tablet.', h('input', { class: 'field', style: { maxWidth: '260px' }, maxLength: 30, value: setup.title, 'aria-label': 'Game name', onchange: e => { setup.title = e.target.value.trim() || 'Wobbly Pencil'; saveSetup(); } })),
      opt('Room color', 'The background in the lobby and on the results.', h('div', { class: 'chips' }, Avatar.BACK.slice(0, 9).map(c => h('button', { type: 'button', class: 'ink' + (setup.accent === c ? ' on' : ''), 'aria-label': 'Room color ' + c, style: { background: c }, onclick: () => { setup.accent = c; changed(); } })))),
      opt('How people guess', r.guess === 'type' ? 'Everyone types. The game checks the answers.' : 'Everyone shouts. The person drawing taps who got it first.', seg(r.guess, [['type', 'Type it'], ['aloud', 'Say it out loud']], v => { r.guess = v; })),
      opt('Teams', 'Red against Blue. Only the drawer’s team guesses.', yn('teams')),
      opt('Seconds per drawing', '', seg(r.seconds, near(r.seconds, [30, 60, 90, 120, 180]), v => { r.seconds = v; })),
      opt('Rounds', 'Everyone draws once per round.', seg(r.rounds, near(r.rounds, [1, 2, 3, 5]), v => { r.rounds = v; })),
      opt('Words to choose from', '', seg(r.choices, near(r.choices, [1, 2, 3, 5]), v => { r.choices = v; })),
      opt('Pictures beside words', 'Helps children who can’t read yet choose what to draw.', yn('pictures')),
      opt('Letter hints', 'Shows a letter at half time and another near the end.', yn('hints')),
      opt('Show the word list’s name', 'Guessers see “Animals”, for example.', yn('showCategory')),
      opt('This tablet plays too', 'Turn off to use it as a scoreboard, such as on a TV.', seg(r.hostPlays, [[true, 'On'], [false, 'Off']], v => {
        r.hostPlays = v; const g = A.game; if (v && !g.hostId) { const j = g.join(token, A.hostName, myFace()); g.faces(); if (j.player) g.hostId = j.player.id; else toast(j.error); } else if (!v && g.hostId) { const id = g.hostId; g.hostId = null; g.remove(id); } })));
  }
  function saveTab() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.categories)) throw 0; const n = cleanSetup(j); for (const k in n) setup[k] = n[k]; changed(); toast('Loaded ' + n.categories.length + ' word lists and your settings.'); } catch (_) { toast('That file isn’t a setup file from this game.'); } } });
    return h('div', { class: 'stack' }, h('p', {}, 'Your word lists, drawing kit and rules save on this tablet by themselves. To make them the starting point on every tablet:'),
      h('ol', { style: { paddingLeft: '22px' } }, h('li', {}, 'Download the setup file.'), h('li', {}, 'In your GitHub repository, upload it over the old ', h('b', {}, 'setup.json'), '.')),
      h('div', { class: 'row' }, btn('Download setup.json', 'main', () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(setup, null, 2)], { type: 'application/json' })), download: 'setup.json' }); document.body.append(a); a.click(); a.remove(); }), btn('Load a setup file', '', () => file.click()), file),
      h('div', {}, btn('Go back to the site’s setup', 'danger', () => ask('Replace this tablet’s word lists and settings with the site’s?', 'Replace', () => { const n = JSON.parse(JSON.stringify(siteSetup)); for (const k in n) setup[k] = n[k]; changed(); toast('Back to the site’s setup.'); }))));
  }

  /* game */
  function buildGame() {
    A.pad = new Pad(A.view.kit, d => send({ t: 'draw', d })); A.key = null; A.turn = null; A.topKey = null; A.seats = new Map();
    A.$secs = h('div', { class: 'secs', role: 'timer' }); A.$who = h('div', { class: 'whodraws' }); A.$task = h('div', { class: 'task' });
    A.$pencil = h('div', { class: 'pencil', 'aria-hidden': 'true' }, h('i', { class: 'rubber' }), h('i', { class: 'band' }), h('i', { class: 'wood' }), h('i', { class: 'cone' }));
    A.$cover = h('div'); A.$teams = h('div', { class: 'teamline' }); A.$seats = h('div', { class: 'seats' }); A.$say = h('div', { class: 'saybox' });
    const snd = iconBtn(muted ? 'mute' : 'sound', muted ? 'Turn sound on' : 'Turn sound off', () => { muted = !muted; store.set('muted', muted); const l = muted ? 'Turn sound on' : 'Turn sound off'; snd.replaceChildren(ico(muted ? 'mute' : 'sound')); snd.title = l; snd.setAttribute('aria-label', l); });
    A.$game = h('main', { class: 'game' }, h('header', { class: 'top' }, A.$who, A.$task, h('div', { class: 'row nowrap' }, snd, A.role === 'host' ? iconBtn('menu', 'Host menu', hostMenu) : iconBtn('door', 'Leave', leave))),
      h('div', { class: 'timer' }, h('div', { class: 'track' }, A.$pencil), A.$secs), h('div', { class: 'padwrap' }, A.pad.root, A.$cover), h('aside', { class: 'side' }, A.$teams, A.$seats, A.$say));
    show(A.$game);
    if (A.pending) { A.pad.load(A.pending.ops, A.pending.live); A.pending = null; } else if (A.steps) A.pad.load(JSON.parse(JSON.stringify(A.steps.ops)), null);
  }
  function hostMenu() {
    const v = A.view, act = (t, m, cls) => btn(t, cls || '', () => { d.close(); send({ t: m }); });
    const d = dialog(h('div', { class: 'stack' }, h('div', { class: 'row between' }, h('h2', {}, 'Room ' + A.code), iconBtn('x', 'Close', () => d.close(), 'plain')), h('p', { class: 'hint' }, v.locked ? 'The room is locked, so nobody new can join.' : 'Late players can still join with this code.'),
      act(v.paused ? 'Resume the game' : 'Pause the game', 'pause', 'main'), act(v.phase === 'reveal' ? 'Next turn now' : 'Skip this turn', 'skip'), act(v.locked ? 'Unlock the room' : 'Lock the room', 'lock'), act('End game and show scores', 'finish', 'danger')));
  }
  /* the small drawing on a word card: one or two files from the pics folder */
  function picture(codes) {
    const ok = (Array.isArray(codes) ? codes : []).filter(c => /^[\w-]{2,40}$/.test(c)).slice(0, 2); if (!ok.length) return null;
    return h('span', { class: 'pic' + (ok.length > 1 ? ' two' : '') }, ok.map(c => h('img', { src: 'pics/' + c + '.svg', alt: '', draggable: false, onerror: e => { const box = e.target.parentNode; e.target.remove(); if (box && !box.children.length) box.remove(); } })));
  }
  function wordSlots(mask) {
    const box = h('div', { class: 'slots', 'aria-label': 'Hidden word, ' + mask.replace(/[^_\p{L}\p{N}]/gu, '').length + ' letters', role: 'img' }); box.style.setProperty('--n', Math.max(8, [...mask].length));
    mask.split(' ').forEach(w => box.append(h('span', {}, [...w].map(c => h('i', { class: c === '_' ? '' : 'shown' }, c === '_' ? '' : c))))); return box;
  }
  function updateSeats(v, dr) {
    /* keep one element per player, so changes can move and pop instead of redrawing */
    const list = [...v.players].sort((a, b) => b.score - a.score), before = new Map();
    A.seats.forEach((s, id) => before.set(id, s.el.getBoundingClientRect()));
    A.seats.forEach((s, id) => { if (!v.players.some(p => p.id === id)) { s.el.remove(); A.seats.delete(id); } });
    list.forEach((p, i) => {
      let s = A.seats.get(p.id);
      if (!s) { s = { face: h('div', { class: 'seatface' }), nm: h('b'), said: h('div', { class: 'said' }), pts: h('div', { class: 'pts' }) }; s.el = h('div', { class: 'seat' }, s.face, h('div', { class: 'seatname' }, s.nm, s.said), s.pts); A.seats.set(p.id, s); }
      const av = JSON.stringify(faceOf(p.id)); if (av !== s.av) { s.av = av; s.face.textContent = ''; s.face.append(face(p.id)); }
      const drawing = p.id === v.drawer, said = !p.online ? 'Away' : drawing && v.phase !== 'reveal' ? (v.phase === 'pick' ? 'Choosing' : 'Drawing') : p.got ? 'Got it!' : p.said || '';
      s.el.className = 'seat' + (p.online ? '' : ' away') + (drawing ? ' drawer' : '') + (p.got ? ' got' : '') + (p.id === v.you ? ' me' : '') + (v.rules.teams ? ' team' + p.team : '');
      s.nm.textContent = p.name; s.said.textContent = said; s.said.className = 'said' + (p.got ? ' yes' : p.said && !drawing && p.online ? ' bubble' : '');
      if (s.n !== undefined && !reduced && ((p.sayN || 0) !== s.n || (p.got && !s.got))) { s.said.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 260 }); if (p.got && !s.got) s.face.animate([{ transform: 'none' }, { transform: 'translateY(-10px) rotate(-8deg)' }, { transform: 'none' }, { transform: 'translateY(-6px) rotate(6deg)' }, { transform: 'none' }], { duration: 620 }); }
      s.n = p.sayN || 0; s.got = p.got; s.pts.textContent = p.score;
      if (A.$seats.children[i] !== s.el) A.$seats.insertBefore(s.el, A.$seats.children[i] || null);
    });
    if (!reduced) A.seats.forEach((s, id) => { const o = before.get(id); if (!o) return; const r = s.el.getBoundingClientRect(), dx = (o.left - r.left) / zoom, dy = (o.top - r.top) / zoom; if (Math.abs(dx) + Math.abs(dy) > 4) s.el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.3,.5,1)' }); });
  }
  function updateGame() {
    const v = A.view, me = v.players.find(p => p.id === v.you), dr = v.players.find(p => p.id === v.drawer), mine = v.you !== null && v.you === v.drawer, isHost = A.role === 'host', typed = v.rules.guess === 'type';
    const guesser = me && !mine && !me.got && (!v.rules.teams || (dr && me.team === dr.team));
    A.pad.setEnabled(mine && v.phase === 'draw' && !v.paused);
    A.$game.classList.toggle('iamdrawing', mine && v.phase === 'draw');
    if (v.turn + v.phase !== A.turn) { if (mine && v.phase === 'pick') sound('turn'); A.turn = v.turn + v.phase; }
    const name = dr ? dr.name : 'Someone', dface = dr ? faceOf(dr.id) : null;
    const topKey = JSON.stringify([v.drawer, v.phase, v.mask, v.word, v.round, v.cat, dface]);
    if (topKey !== A.topKey) {
      A.topKey = topKey; A.$who.textContent = ''; if (dr) A.$who.append(face(dr.id));
      A.$task.textContent = '';
      A.$task.append(h('p', {}, (v.phase === 'draw' && !mine ? name + ' is drawing' + (v.cat ? ' from ' + v.cat : '') : v.phase === 'draw' ? 'Draw this' : 'Round ' + v.round + ' of ' + v.rules.rounds)),
        v.phase === 'draw' ? (mine ? h('div', { class: 'headline' }, v.word) : wordSlots(v.mask)) : h('div', { class: 'headline' }, v.phase === 'pick' ? (mine ? 'Your turn to draw' : name + ' is up next') : 'Next turn in a moment'));
    }
    /* cards over the paper */
    const key = JSON.stringify([v.phase, v.paused, v.drawer, v.options, v.pausedBy, v.word, v.players.filter(p => p.online).length < 2, v.result, dface]);
    if (key !== A.key) {
      A.key = key; A.$cover.textContent = ''; A.$cover.className = '';
      const card = (kind, ...k) => { A.$cover.className = 'cover ' + kind; A.$cover.append(h('div', { class: 'card' }, k)); };
      const pauseBtn = () => h('button', { type: 'button', class: 'btn pausebtn', onclick: () => send({ t: 'pause' }) }, ico(v.paused ? 'play' : 'pause'), v.paused ? 'Start the clock' : 'Pause');
      if (v.phase === 'pick' && mine && (!v.paused || v.pausedBy === v.you)) card('full picking', h('h2', {}, 'Pick a word to draw'),
        h('div', { class: 'choices n' + (v.options || []).length }, (v.options || []).map((w, i) => h('button', { type: 'button', class: 'btn', onclick: () => send({ t: 'pick', i }) }, picture(v.pics && v.pics[i]), h('span', {}, w)))),
        h('div', { class: 'row center' }, pauseBtn(), v.paused && h('p', {}, 'Paused. Take your time.')));
      else if (v.phase === 'pick' && v.paused && v.pausedBy === v.drawer) card('full', dr && face(dr.id), h('h2', {}, name + ' paused the game'), isHost ? pauseBtn() : h('p', {}, 'It starts again when ' + name + ' picks a word.'));
      else if (v.paused) card('veil', h('h2', {}, 'Paused'), isHost ? btn('Resume', 'main large', () => send({ t: 'pause' })) : h('p', {}, 'The host will start the clock again.'));
      else if (v.phase === 'pick') card('full', dr && face(dr.id, 'hop'), h('h2', {}, name + ' is picking a word'), v.rules.teams && dr && h('p', {}, me && me.team === dr.team ? 'Your team guesses this one.' : 'The ' + TEAM[dr.team] + ' team guesses this one.'), isHost && pauseBtn());
      else if (v.phase === 'reveal') { const g = v.result.gains, waiting = v.players.filter(p => p.online).length < 2;
        card('foot', h('p', {}, v.result.why), v.word && h('h2', {}, v.word), Object.keys(g).length ? h('div', { class: 'gains' }, v.players.filter(p => g[p.id]).map(p => h('span', {}, face(p.id), h('b', {}, '+' + g[p.id]), h('span', { class: 'sr' }, ' ' + p.name)))) : h('p', { class: 'hint' }, 'No points this time.'), waiting && h('p', {}, 'Waiting for players to come back.')); }
    }
    A.$teams.hidden = !v.rules.teams; if (v.rules.teams) A.$teams.replaceChildren(...[0, 1].map(t => h('div', { class: 't' + t }, h('span', {}, TEAM[t]), h('b', {}, String(v.teamScore[t])))));
    updateSeats(v, dr);
    /* the box under the seats: leave the text field alone while people type */
    const can = p => p.online && p.id !== v.drawer && (!v.rules.teams || p.team === dr.team), drawing = v.phase === 'draw';
    const mode = !drawing ? (TV && !v.locked ? 'tv' : 'none') : !typed && (mine || isHost) ? 'got' + v.players.filter(can).map(p => p.id) : typed && guesser ? 'type' : mine ? 'mine' : !typed && guesser ? 'shout' : me && me.got ? 'done' : me ? 'watch' : TV && !v.locked ? 'tv' : 'none';
    if (mode !== A.$say.dataset.mode || !A.$say.dataset.mode) {
      A.$say.dataset.mode = mode; A.$say.textContent = ''; const pass = btn('Pass this turn', 'small', () => send({ t: 'giveup' }));
      if (mode.startsWith('got')) A.$say.append(h('b', {}, 'Who got it?'), h('div', { class: 'gotlist' }, v.players.filter(can).map(p => h('button', { type: 'button', class: 'gotbtn', 'aria-label': p.name + ' got it', onclick: () => send({ t: 'got', id: p.id }) }, face(p.id), h('span', {}, p.name)))), mine ? pass : '');
      else if (mode === 'type') {
        const box = h('input', { class: 'field', placeholder: 'Type your guess', maxLength: 40, autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: false, enterKeyHint: 'send', 'aria-label': 'Your guess' });
        A.$say.append(h('form', { class: 'guessform', onsubmit: e => { e.preventDefault(); if (box.value.trim()) send({ t: 'guess', text: box.value }); box.value = ''; box.focus(); } }, box, h('button', { class: 'btn go' }, 'Guess')));
      } else if (mode === 'mine') A.$say.append(pass);
      else if (mode === 'tv') A.$say.append(h('div', { class: 'latecode' }, h('span', {}, 'Join with code'), h('b', {}, A.code)));
      else if (mode !== 'none') A.$say.append(h('p', { class: 'tell' }, { shout: 'Shout out your guess!', done: 'You got it! Keep it secret.', watch: 'The other team is guessing.' }[mode]));
    }
    clock();
  }
  let lastTick;
  function clock() {
    const v = A.view; if (!v || A.screen !== 'game' || !A.$secs) return;
    const ms = v.paused ? v.left : Math.max(0, A.ends - Date.now()), s = Math.ceil(ms / 1000), full = { pick: 30, draw: v.rules.seconds, reveal: 7 }[v.phase] * 1000;
    A.$secs.textContent = s; A.$pencil.style.setProperty('--t', Math.min(1, ms / full).toFixed(4));
    const low = v.phase === 'draw' && s <= 10; A.$secs.classList.toggle('low', low); A.$pencil.classList.toggle('low', low && !v.paused);
    if (low && s > 0 && s !== lastTick && !v.paused) sound('tick'); lastTick = s;
  }
  setInterval(clock, 200);

  function endScreen() {
    const v = A.view, list = [...v.players].sort((a, b) => b.score - a.score), top = list[0] ? list[0].score : 0, [r, b] = v.teamScore, win = list.filter(p => p.score === top).map(p => p.name);
    const head = v.rules.teams ? (r === b ? 'It’s a tie, ' + r + ' all!' : TEAM[r > b ? 0 : 1] + ' team wins, ' + Math.max(r, b) + ' to ' + Math.min(r, b) + '!') : !top ? 'No points this game' : win.length > 1 ? win.slice(0, -1).join(', ') + ' and ' + win[win.length - 1] + ' tie!' : win[0] + ' wins!';
    const place = p => list.filter(q => q.score > p.score).length + 1;
    const step = (p, i) => p && h('div', { class: 'step s' + Math.min(3, place(p)) + ' o' + i }, face(p.id), h('b', { class: 'nm' }, p.name), h('div', { class: 'block' }, h('span', {}, String(p.score)), h('small', {}, p.score === 1 ? 'point' : 'points')));
    const bits = h('div', { class: 'confetti', 'aria-hidden': 'true' }); if (top && !reduced) for (let i = 0; i < 44; i++) bits.append(h('i', { style: { left: Math.random() * 100 + '%', background: Avatar.BACK[i % 9], animationDelay: Math.random() * 1.2 + 's', animationDuration: 2.2 + Math.random() * 1.6 + 's', width: 8 + Math.random() * 8 + 'px' } }));
    A.$board = h('section', { class: 'panel stack' }, h('h2', {}, 'Leaderboard'), boardView(false));
    A.$reel = h('section', { class: 'reel', 'aria-label': 'Drawings from this game', hidden: true });
    show(h('main', { class: 'results' }, bits, h('section', { class: 'result' }, h('h1', {}, head), h('div', { class: 'podium' }, step(list[1], 2), step(list[0], 1), step(list[2], 3)),
      list.length > 3 && h('ol', { class: 'rest', start: 4 }, list.slice(3).map(p => h('li', {}, h('span', {}, String(place(p))), face(p.id), h('b', { class: 'nm' }, p.name), h('span', { class: 'pts' }, String(p.score))))),
      A.role === 'host' ? h('div', { class: 'row center' }, btn('Play again', 'go large', () => send({ t: 'start' })), btn('Change words or rules', 'large', () => send({ t: 'lobby' }))) : h('div', { class: 'row center' }, h('p', {}, 'The host can start another game.'), !TV && btn('Leave', 'small', leave))), A.$reel, A.$board));
    fillReel();
  }

  /* ---------- TV display ----------
     Opened with ?tv on the end of the address. Works with a controller, a remote's arrow keys, a keyboard or a mouse. */
  const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  let tvAct = () => {};
  function tvScreen() {
    const bye = store.get('bye', sessionStorage); store.set('bye', null, sessionStorage);
    const start = (location.hash.slice(1).toUpperCase() || store.get('tvcode') || '').split('').filter(c => LETTERS.includes(c)).slice(0, 4);
    const code = [0, 1, 2, 3].map(i => start[i] || 'A'); let at = 0;
    const connect = () => join(code.join(''), 'TV');
    const turn = (i, d) => { at = i; code[i] = LETTERS[(LETTERS.indexOf(code[i]) + d + LETTERS.length) % LETTERS.length]; draw(); };
    const dials = h('div', { class: 'dials' }), go = btn('Show the game', 'go large', connect); go.tabIndex = -1;
    function draw() {
      dials.replaceChildren(...code.map((c, i) => h('div', { class: 'dial' + (i === at ? ' on' : '') },
        h('button', { type: 'button', tabIndex: -1, 'aria-label': 'Letter ' + (i + 1) + ' back', onclick: () => turn(i, -1) }, '▲'), h('b', {}, c), h('button', { type: 'button', tabIndex: -1, 'aria-label': 'Letter ' + (i + 1) + ' forward', onclick: () => turn(i, 1) }, '▼'))));
      go.classList.toggle('picked', at === 4);
    }
    tvAct = k => {
      if (k === 'left') at = Math.max(0, at - 1); else if (k === 'right') at = Math.min(4, at + 1);
      else if ((k === 'up' || k === 'down') && at < 4) return turn(at, k === 'up' ? -1 : 1);
      else if (k === 'down' || k === 'up') return;
      else if (k === 'ok') { if (at === 4) return connect(); at++; } else if (k === 'back') at = Math.max(0, at - 1);
      else if (k === 'start') return connect();
      else if (LETTERS.includes(k) && k.length === 1) { if (at > 3) at = 0; code[at++] = k; }
      draw();
    };
    room(setup.accent); draw();
    show(h('main', { class: 'tvstart' }, h('h1', {}, setup.title), h('p', {}, 'Enter the room code from the host’s tablet'), bye && h('p', { class: 'panel alert', role: 'alert' }, bye), dials, go,
      h('div', { class: 'keys' }, h('span', {}, h('kbd', {}, '▲▼'), 'Change letter'), h('span', {}, h('kbd', {}, '◀▶'), 'Move'), h('span', {}, h('kbd', {}, 'A'), 'Next'))));
  }
  function buildTvLobby() {
    const { url, svg } = roomQr(); A.$people = h('section', { class: 'bench', 'aria-label': 'Players' });
    show(h('main', { class: 'tvlobby' }, h('aside', { class: 'panel' }, svg, h('div', { class: 'roomcode' }, A.code)),
      h('div', {}, h('h1', {}, 'Come and play!'), h('p', {}, 'Scan the code, or open ', h('b', {}, url.split('#')[0].replace(/^https?:\/\//, '')), ' and type ', h('b', {}, A.code), '.'), A.$people)));
  }
  function tvLeave() {
    if (A.role !== 'player') return;
    const d = dialog(h('div', { class: 'stack center' }, h('h2', {}, 'Stop showing this room?'), h('div', { class: 'row center' }, btn('Stop (A)', 'main large', () => stop()), btn('Keep watching (B)', 'large', () => d.close()))));
    const stop = () => { send({ t: 'leave' }); setTimeout(home, 250); }, was = tvAct;
    tvAct = k => { if (k === 'ok') stop(); else if (k === 'back') d.close(); }; d.addEventListener('close', () => { tvAct = was; });
  }
  if (TV) {
    document.body.classList.add('tv');
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(() => {}); } catch (_) {}
    const press = k => { if (audio && audio.state === 'suspended') audio.resume().catch(() => {}); if (A.role === 'player' && k === 'back' && !document.querySelector('dialog')) tvLeave(); else if (!A.role || document.querySelector('dialog')) tvAct(k); };
    const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', ' ': 'ok', Escape: 'back', Backspace: 'back' };
    window.addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; const k = KEYS[e.key] || (/^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : null); if (k) { e.preventDefault(); press(k); } });
    const PADS = { 0: 'ok', 1: 'back', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }; let held = null, next = 0;
    setInterval(() => {
      let k = null;
      for (const g of navigator.getGamepads ? navigator.getGamepads() : []) {
        if (!g || k) continue;
        for (const b in PADS) if (g.buttons[b] && g.buttons[b].pressed) k = PADS[b];
        const [x, y] = g.axes; if (!k && Math.abs(x) > 0.6) k = x < 0 ? 'left' : 'right'; if (!k && Math.abs(y) > 0.6) k = y < 0 ? 'up' : 'down';
      }
      const now = Date.now();
      if (k !== held) { held = k; next = now + 420; if (k) press(k); } else if ((k === 'up' || k === 'down') && now > next) { next = now + 120; press(k); }
    }, 30);
  }

  window.addEventListener('beforeunload', e => { if (A.role === 'host' && A.view && A.view.phase !== 'lobby' && A.view.phase !== 'end') { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('hashchange', () => { if (!A.role && !TV) homeScreen(); });
  loadSetup().then(() => { theme(setup.accent, setup.title); if (TV) tvScreen(); else homeScreen(); });
  window.__app = A;
})();
