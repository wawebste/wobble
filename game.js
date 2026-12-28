/* game.js: the rules. Runs only on the host's tablet, which keeps score and time. */
(function () {
  'use strict';
  const PICK_SECONDS = 30, REVEAL_SECONDS = 7;

  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/^(is it |its )/, '').replace(/^(a|an|the) (?=.)/, '');
  const squash = s => norm(s).replace(/ /g, '');
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0]; row[0] = i;
      for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return row[b.length];
  }
  /* 'yes', 'close' or 'no'. An entry such as "TV|television" accepts either word. */
  function judge(guess, entry) {
    const g = squash(guess); let close = false;
    if (!g) return 'no';
    for (const alt of entry.split('|')) {
      const w = squash(alt); if (!w) continue;
      if (g === w || g === w + 's' || g + 's' === w || g === w + 'es' || g + 'es' === w) return 'yes';
      if (w.length >= 5 && distance(g, w) <= (w.length > 8 ? 2 : 1)) close = true;
    }
    return close ? 'close' : 'no';
  }
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  class Game {
    /* out(playerId, message) delivers to one tablet; playerId null means the host's own screen when it isn't playing */
    constructor(setup, out, saved) {
      this.setup = setup; this.out = out;
      Object.assign(this, {
        players: [], nextId: 1, phase: 'lobby', round: 0, queue: [], drawer: null, word: null, options: [], cat: '',
        left: 0, paused: false, pausedBy: null, shown: [], result: null, turn: 0, used: [], teamScore: [0, 0], teamTurn: [0, 0], locked: false, hostId: null, banned: [], knownTvs: [], gameId: null, artist: ''
      });
      this.viewers = [];   // TVs that only watch: they see what guessers see and have no seat
      this.steps = new Draw.Steps();
      if (saved) {
        Object.assign(this, saved.data); this.steps.ops = saved.ops;
        this.players.forEach(p => { p.online = p.id === this.hostId; });
        if (this.phase !== 'lobby' && this.phase !== 'end') { this.paused = true; this.pausedBy = this.hostId; }
      }
      this.at = Date.now();
    }
    snapshot() {
      const { setup, out, steps, at, onEnd, onArt, viewers, ...data } = this;
      return { data, ops: steps.ops };
    }
    get rules() { return this.setup.rules; }
    player(id) { return this.players.find(p => p.id === id); }
    online() { return this.players.filter(p => p.online); }
    everyone(fn) { this.online().forEach(p => { if (p.id !== this.hostId) fn(p.id); }); this.viewers.forEach(id => fn(id)); fn(this.hostId); }
    push() { this.everyone(id => this.out(id, this.view(id))); }
    note(id, text, sound) { this.out(id, { t: 'note', text, sound }); }
    /* faces are sent only when they change, because doodled ones can be big */
    faces() { const m = {}; this.players.forEach(p => { m[p.id] = p.av; }); this.everyone(id => this.out(id, { t: 'faces', m })); }

    /* What one tablet is allowed to know. The secret word only goes to the drawer until it is revealed. */
    view(id) {
      const s = this.setup, mine = id !== null && id === this.drawer, reveal = this.phase === 'reveal';
      return {
        t: 'state', phase: this.phase, title: s.title, accent: s.accent, you: id, drawer: this.drawer, kit: s.kit, rules: s.rules,
        players: this.players.map(({ token, av, ...p }) => p), round: this.round, left: this.left, paused: this.paused, pausedBy: this.pausedBy, locked: this.locked, tvs: this.viewers.length,
        teamScore: this.teamScore, cat: s.rules.showCategory && this.phase === 'draw' || mine || reveal ? this.cat : '',
        word: this.word && (reveal || (mine && this.phase === 'draw')) ? Pics.label(this.word) : null,
        mask: this.phase === 'draw' ? this.mask() : null, options: mine && this.phase === 'pick' ? this.options.map(o => Pics.label(o.w)) : null,
        pics: mine && this.phase === 'pick' && s.rules.pictures ? this.options.map(o => Pics.find(o.w)) : null,
        result: reveal ? this.result : null, turn: this.turn, game: this.gameId
      };
    }
    mask() { return [...Pics.label(this.word)].map((c, i) => /[\p{L}\p{N}]/u.test(c) && !this.shown.includes(i) ? '_' : c).join(''); }
    canvas(id) { this.out(id, { t: 'canvas', ops: this.steps.ops, live: this.steps.live }); }

    /* ---- people ---- */
    join(token, name, av) {
      name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Player';
      if (this.banned.includes(token)) return { error: 'The host removed you from this room.' };
      let p = this.players.find(q => q.token === token) || this.players.find(q => !q.online && norm(q.name) === norm(name));
      if (!p) {
        if (this.locked) return { error: 'The host has locked this room.' };
        if (this.players.length >= 16) return { error: 'This room is full.' };
        const base = name; let n = 2;
        while (this.players.some(q => q.name.toLowerCase() === name.toLowerCase())) name = base + ' ' + n++;
        const size = t => this.players.filter(q => q.team === t).length;
        p = { id: this.nextId++, name, team: size(1) < size(0) ? 1 : 0, score: 0, got: false, said: '' };
        this.players.push(p);
      }
      p.token = token; p.online = true; p.av = Avatar.clean(av || p.av);
      return { player: p };
    }
    watch(token) {
      const id = 'tv-' + token.slice(0, 40);
      if (this.locked && !this.knownTvs.includes(id)) return { error: 'The host has locked this room.' };
      if (!this.viewers.includes(id)) { if (this.viewers.length >= 4) return { error: 'This room already has 4 TVs.' }; this.viewers.push(id); }
      if (!this.knownTvs.includes(id)) this.knownTvs.push(id);
      return { player: { id } };
    }
    offline(id) {
      if (this.viewers.includes(id)) { this.viewers = this.viewers.filter(v => v !== id); this.push(); return; }
      const p = this.player(id); if (p && p.online) { p.online = false; if (this.paused && this.phase === 'pick' && this.pausedBy === id && id !== this.hostId) this.paused = false; this.push(); }
    }
    remove(id) {
      const p = this.player(id); if (!p) return;
      this.players = this.players.filter(q => q !== p); this.queue = this.queue.filter(q => q !== id);
      if (this.drawer === id && (this.phase === 'pick' || this.phase === 'draw')) { if (this.pausedBy === id) this.paused = false; this.endTurn(p.name + ' left'); }
      else this.checkAllGot();
      this.push();
    }

    /* ---- turns ---- */
    words() { return this.setup.categories.filter(c => c.on).flatMap(c => c.words.map(w => ({ w, c: c.name }))); }
    problem() {
      const on = this.online(), n = t => on.filter(p => p.team === t).length;
      if (!this.words().length) return 'Turn on at least one word list.';
      if (this.rules.teams) return n(0) < 2 || n(1) < 2 ? 'Each team needs at least 2 players.' : null;
      return on.length < 2 ? 'You need at least 2 players.' : null;
    }
    start() {
      const why = this.problem(); if (why) return why;
      this.players = this.players.filter(p => p.online);
      this.players.forEach(p => { p.score = 0; p.got = false; });
      this.teamScore = [0, 0]; this.teamTurn = [0, 0]; this.round = 0; this.queue = []; this.turn = 0; this.paused = false; this.gameId = Date.now().toString(36);
      this.nextTurn(); return null;
    }
    fillQueue() {
      if (!this.rules.teams) { this.queue = this.players.map(p => p.id); return; }
      // Both teams get the same number of turns, even when one team is smaller.
      const t = [0, 1].map(k => this.players.filter(p => p.team === k).map(p => p.id));
      const n = t[0].length && t[1].length ? Math.max(t[0].length, t[1].length) : 0;
      for (let i = 0; i < n; i++) for (const k of [0, 1]) this.queue.push(t[k][this.teamTurn[k]++ % t[k].length]);
    }
    nextTurn() {
      let id = null;
      for (let tries = 0; id === null && tries < 200; tries++) {
        if (!this.queue.length) { if (this.round >= this.rules.rounds) return this.finish(); this.round++; this.fillQueue(); }
        const p = this.player(this.queue.shift()); if (p && p.online) id = p.id;
      }
      if (id === null) return this.finish();
      const n = this.rules.choices; let pool = this.words().filter(o => !this.used.includes(o.w));
      if (pool.length < n) { this.used = []; pool = this.words(); }
      this.options = shuffle(pool).slice(0, n);
      this.drawer = id; this.artist = this.player(id).name; this.word = null; this.cat = ''; this.result = null; this.shown = []; this.gains = {};
      this.players.forEach(p => { p.got = false; p.said = ''; }); this.turn++;
      this.steps = new Draw.Steps(); this.everyone(i => this.canvas(i));
      if (this.options.length === 1) return this.pick(0);
      this.phase = 'pick'; this.setClock(PICK_SECONDS); this.push();
    }
    pick(i) {
      const o = Number.isInteger(i) && this.options[i]; if (!o) return;
      this.word = o.w; this.cat = o.c; this.used.push(o.w); this.phase = 'draw';
      this.setClock(this.rules.seconds); this.push();
    }
    canGuess(p) { return p && p.online && p.id !== this.drawer && !p.got && (!this.rules.teams || p.team === this.player(this.drawer).team); }
    award(id, pts) { const p = this.player(id); if (p) { p.score += pts; this.gains[id] = (this.gains[id] || 0) + pts; } }
    correct(p) {
      p.got = true; p.said = '';
      const place = this.players.filter(q => q.got).length;
      if (this.rules.teams) { this.teamScore[p.team]++; this.award(p.id, 1); this.award(this.drawer, 1); return this.endTurn('Point for the ' + ['Red', 'Blue'][p.team] + ' team'); }
      this.award(p.id, [3, 2][place - 1] || 1);
      if (place === 1) this.award(this.drawer, 2);
      if (this.rules.guess === 'aloud') return this.endTurn(p.name + ' got it');
      this.everyone(id => this.out(id, { t: 'sound', name: 'ok' }));
      this.checkAllGot(); if (this.phase === 'draw') this.push();
    }
    checkAllGot() {
      if (this.phase !== 'draw' || this.rules.teams || !this.player(this.drawer)) return;
      if (this.players.some(p => p.got) && !this.players.some(p => this.canGuess(p))) this.endTurn('Everyone got it!');
    }
    /* hand a finished drawing over to be kept for the winner screen (blank pages are skipped) */
    keepArt() {
      this.steps.finish(); const ops = this.steps.ops;
      if (this.phase === 'draw' && ops.length && ops[ops.length - 1].k !== 'clear' && this.onArt) this.onArt({ g: this.gameId, n: this.turn, by: this.artist, word: Pics.label(this.word) });
    }
    endTurn(why) {
      this.keepArt();
      this.result = { why, gains: this.gains || {} };
      this.phase = 'reveal'; this.setClock(REVEAL_SECONDS); this.push();
      this.everyone(id => this.out(id, { t: 'sound', name: Object.keys(this.result.gains).length ? 'win' : 'end' }));
    }
    finish() { const live = this.phase !== 'end'; this.keepArt(); this.phase = 'end'; this.drawer = null; this.word = null; this.left = 0; this.paused = false; if (live && this.onEnd) this.onEnd(); this.push(); }
    /* everyone who shares first place */
    winners() {
      const [a, b] = this.teamScore, top = Math.max(0, ...this.players.map(p => p.score));
      if (this.rules.teams) return a === b ? [] : this.players.filter(p => p.team === (a > b ? 0 : 1));
      return top ? this.players.filter(p => p.score === top) : [];
    }

    /* ---- clock ---- */
    setClock(s) { this.left = s * 1000; this.at = Date.now(); }
    tick() {
      const now = Date.now(), gone = now - this.at; this.at = now;
      if (this.paused || !['pick', 'draw', 'reveal'].includes(this.phase)) return;
      const before = this.left; this.left = Math.max(0, this.left - gone);
      if (this.phase === 'draw' && this.rules.hints) {
        const total = this.rules.seconds * 1000;
        if ([0.5, 0.25].some(f => before > total * f && this.left <= total * f)) this.hint();
      }
      if (this.left > 0) return;
      if (this.phase === 'pick') { const p = this.player(this.drawer); if (p && p.online) this.pick(0); else this.endTurn('Turn skipped'); }
      else if (this.phase === 'draw') this.endTurn("Time's up");
      else if (this.online().length >= 2) this.nextTurn();
    }
    hint() {
      const w = [...Pics.label(this.word)], hidden = w.map((c, i) => i).filter(i => /[\p{L}\p{N}]/u.test(w[i]) && !this.shown.includes(i));
      if (hidden.length > 2) { this.shown.push(hidden[Math.floor(Math.random() * hidden.length)]); this.push(); }
    }

    /* ---- messages from tablets ---- */
    handle(id, m, isHost) {
      if (!m || typeof m !== 'object') return;
      const p = this.player(id), drawing = this.phase === 'draw' && !this.paused;
      if (m.t === 'draw' && drawing && id === this.drawer && p) {
        const d = Draw.cleanDraw(m.d, this.setup.kit); if (!d || this.steps.ops.length > 3000) return;
        this.steps.apply(JSON.parse(JSON.stringify(d)));
        this.everyone(i => { if (i !== id) this.out(i, { t: 'draw', d }); });
      } else if (m.t === 'pick' && this.phase === 'pick' && id === this.drawer && (!this.paused || this.pausedBy === id)) { if (Number.isInteger(m.i) && this.options[m.i]) { this.paused = false; this.pick(m.i); } }
      else if (m.t === 'pause' && !isHost && this.phase === 'pick' && id === this.drawer && (!this.paused || this.pausedBy === id)) { this.paused = !this.paused; this.pausedBy = id; this.push(); }
      else if (m.t === 'guess' && drawing && this.rules.guess === 'type' && this.canGuess(p)) {
        const text = String(m.text || '').trim().slice(0, 40); if (!text) return;
        const v = judge(text, this.word);
        if (v === 'yes') return this.correct(p);
        if (v === 'close') return this.note(id, '“' + text + '” is very close!', 'close');
        p.said = text; p.sayN = (p.sayN || 0) + 1; this.push();
      } else if (m.t === 'got' && drawing && this.rules.guess === 'aloud' && (isHost || id === this.drawer)) {
        const g = this.player(m.id); if (this.canGuess(g)) this.correct(g);
      } else if (m.t === 'avatar' && p) { p.av = Avatar.clean(m.av); this.faces();
      } else if (m.t === 'team' && this.phase === 'lobby') {
        const q = isHost && m.id ? this.player(m.id) : p; if (q) { q.team = m.team ? 1 : 0; this.push(); }
      } else if (m.t === 'giveup' && this.phase === 'draw' && id === this.drawer) this.endTurn(p.name + ' passed');
      else if (isHost) this.hostSays(m);
    }
    hostSays(m) {
      const live = ['pick', 'draw', 'reveal'].includes(this.phase);
      if (m.t === 'start') { const why = this.start(); if (why) this.note(this.hostId, why); }
      else if (m.t === 'pause' && live) { this.paused = !this.paused; this.pausedBy = this.hostId; this.push(); }
      else if (m.t === 'skip' && live) { this.paused = false; if (this.phase === 'reveal') this.nextTurn(); else this.endTurn('Turn skipped'); }
      else if (m.t === 'finish' && live) this.finish();
      else if (m.t === 'lobby') { this.phase = 'lobby'; this.drawer = null; this.players = this.players.filter(p => p.online); this.players.forEach(p => { p.score = 0; p.got = false; }); this.push(); }
      else if (m.t === 'lock') { this.locked = !this.locked; this.push(); }
      else if (m.t === 'setup') this.push();
    }
  }
  window.Game = Game; window.Game.judge = judge;
})();
