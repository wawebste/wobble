/* draw.js: the drawing board, its tools, and the toolbar.
   Every device draws on the same 1200 x 900 grid, so all tablets show the same picture. */
(function () {
  'use strict';
  const W = 1200, H = 900;

  const TOOLS = {
    pen:     { name: 'Pencil',  icon: 'M4 20l1-5L16 4l4 4L9 19z M14 6l4 4' },
    spray:   { name: 'Spray',   icon: 'M8 10h8v11H8z M10 10V6h4v4 M17 5h.01 M20 3h.01 M20 7h.01 M17 2h.01' },
    rainbow: { name: 'Rainbow', icon: 'M2 18a10 10 0 0 1 20 0 M6 18a6 6 0 0 1 12 0 M10 18a2 2 0 0 1 4 0' },
    eraser:  { name: 'Eraser',  icon: 'M8 20h12 M4 14L14 4l6 6-10 10H8z M9 9l6 6' },
    fill:    { name: 'Fill',    icon: 'M4 12l8-8 8 8-8 8z M4 12h16 M21 16v4' },
    line:    { name: 'Line',    icon: 'M5 19L19 5' },
    rect:    { name: 'Box',     icon: 'M4 6h16v12H4z' },
    ellipse: { name: 'Circle',  icon: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16' },
    stamp:   { name: 'Stamp',   icon: 'M9 3h6l-1 8h4v5H6v-5h4z M5 20h14' }
  };
  const STROKES = ['pen', 'spray', 'rainbow', 'eraser'];
  const SHAPES = ['line', 'rect', 'ellipse'];

  const hexToRgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const luma = c => { const [r, g, b] = hexToRgb(c); return (r * 299 + g * 587 + b * 114) / 1000; };

  /* ---- keeping the list of drawing steps (used by the host and by every screen) ---- */
  class Steps {
    constructor() { this.ops = []; this.live = null; }
    apply(m) {
      if (m.a === 'start') { this.finish(); this.live = m.op; }
      else if (m.a === 'pts') { if (this.live) for (const n of m.p) this.live.p.push(n); }
      else if (m.a === 'end') this.finish();
      else if (m.a === 'op') { this.finish(); this.ops.push(m.op); }
      else if (m.a === 'undo') { this.finish(); this.ops.pop(); }
      else if (m.a === 'clear') { this.finish(); if (this.ops.length) this.ops.push({ k: 'clear' }); }
    }
    finish() { if (this.live) { this.ops.push(this.live); this.live = null; } }
  }

  /* Reject anything malformed, or any tool the host has turned off. */
  function cleanDraw(m, kit) {
    const int = (v, lo, hi) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null;
    const pts = p => Array.isArray(p) && p.length <= 4000 && p.length % 2 === 0 && p.every(Number.isFinite)
      ? p.map(n => int(n, -200, 1400)) : null;
    if (!m || typeof m !== 'object') return null;
    if (m.a === 'end' || m.a === 'undo' || m.a === 'clear') return { a: m.a };
    if (m.a === 'pts') { const p = pts(m.p); return p && { a: 'pts', p }; }
    const o = m.op;
    if (!o || !kit.tools.includes(o.k)) return null;
    const c = /^#[0-9a-f]{6}$/i.test(o.c) ? o.c : '#000000', w = int(o.w, 1, 200) || 6;
    if (m.a === 'start' && STROKES.includes(o.k)) { const p = pts(o.p); return p && p.length >= 2 ? { a: 'start', op: { k: o.k, c, w, p } } : null; }
    if (m.a !== 'op') return null;
    if (SHAPES.includes(o.k)) { const p = pts(o.p); return p && p.length === 4 ? { a: 'op', op: { k: o.k, c, w, p } } : null; }
    const x = int(o.x, 0, W - 1), y = int(o.y, 0, H - 1);
    if (x === null || y === null) return null;
    if (o.k === 'fill') return { a: 'op', op: { k: 'fill', c, x, y } };
    if (o.k === 'stamp' && kit.stamps.includes(o.e)) return { a: 'op', op: { k: 'stamp', e: o.e, w, x, y } };
    return null;
  }

  /* ---- painting ---- */
  const noise = (a, b, c) => { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };

  function paintStroke(g, op, st, done) {
    const p = op.p, n = p.length / 2;
    g.save();
    g.lineCap = g.lineJoin = 'round';
    g.lineWidth = op.w;
    g.strokeStyle = g.fillStyle = op.c;
    if (op.k === 'eraser') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = g.fillStyle = '#000'; }
    if (op.k === 'spray') {
      const r = op.w * 1.4, dots = Math.round(8 + op.w / 3);
      for (; st.i < n; st.i++) for (let k = 0; k < dots; k++) {
        const x = p[st.i * 2], y = p[st.i * 2 + 1];
        const a = noise(x, y, k) * 6.283, d = Math.sqrt(noise(y, x, k + 50)) * r;
        g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 3, 3);
      }
    } else {
      const hue = () => { if (op.k === 'rainbow') g.strokeStyle = g.fillStyle = 'hsl(' + (st.d * 0.6 % 360) + ',90%,52%)'; };
      const seg = (cx, cy, x, y) => {
        hue(); g.beginPath(); g.moveTo(st.x, st.y); g.quadraticCurveTo(cx, cy, x, y); g.stroke();
        st.d += Math.hypot(x - st.x, y - st.y); st.x = x; st.y = y;
      };
      if (st.i === 0 && n) {
        st.x = p[0]; st.y = p[1]; st.d = 0; st.i = 1; hue();
        g.beginPath(); g.arc(st.x, st.y, op.w / 2, 0, 7); g.fill();
      }
      for (; st.i < n - 1; st.i++) {
        const j = st.i * 2;
        seg(p[j], p[j + 1], (p[j] + p[j + 2]) / 2, (p[j + 1] + p[j + 3]) / 2);
      }
      if (done && n > 1) seg(st.x, st.y, p[n * 2 - 2], p[n * 2 - 1]);
    }
    g.restore();
  }

  function paintShape(g, op) {
    const [x1, y1, x2, y2] = op.p;
    g.save();
    g.lineCap = g.lineJoin = 'round'; g.lineWidth = op.w; g.strokeStyle = op.c;
    g.beginPath();
    if (op.k === 'line') { g.moveTo(x1, y1); g.lineTo(x2, y2); }
    else if (op.k === 'rect') g.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    else g.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, 7);
    g.stroke(); g.restore();
  }

  function paintFill(g, op) {
    const img = g.getImageData(0, 0, W, H), d = img.data, start = op.y * W + op.x;
    const t = start * 4, tr = d[t], tg = d[t + 1], tb = d[t + 2], empty = d[t + 3] < 128;
    const [r, gr, b] = hexToRgb(op.c), seen = new Uint8Array(W * H);
    const same = i => {
      if (seen[i]) return false;
      const q = i * 4;
      if (empty) return d[q + 3] < 128;
      return d[q + 3] >= 128 && Math.abs(d[q] - tr) < 48 && Math.abs(d[q + 1] - tg) < 48 && Math.abs(d[q + 2] - tb) < 48;
    };
    const stack = [start];
    while (stack.length) {
      let i = stack.pop();
      if (!same(i)) continue;
      const row = i - i % W, end = row + W - 1;
      while (i > row && same(i - 1)) i--;
      let up = false, down = false;
      for (; i <= end && same(i); i++) {
        seen[i] = 1;
        if (i >= W) { const s = same(i - W); if (s && !up) stack.push(i - W); up = s; }
        if (i < W * (H - 1)) { const s = same(i + W); if (s && !down) stack.push(i + W); down = s; }
      }
    }
    for (let i = 0; i < W * H; i++) {
      const q = i * 4;
      if (seen[i]) { d[q] = r; d[q + 1] = gr; d[q + 2] = b; d[q + 3] = 255; }
      else if (d[q + 3] < 255 && ((i % W && seen[i - 1]) || (i % W < W - 1 && seen[i + 1]) || seen[i - W] || seen[i + W])) {
        const a = d[q + 3] / 255;   // tuck color under soft line edges so no pale halo shows
        d[q] = d[q] * a + r * (1 - a); d[q + 1] = d[q + 1] * a + gr * (1 - a); d[q + 2] = d[q + 2] * a + b * (1 - a); d[q + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }

  function paint(g, op) {
    if (STROKES.includes(op.k)) paintStroke(g, op, { i: 0 }, true);
    else if (SHAPES.includes(op.k)) paintShape(g, op);
    else if (op.k === 'fill') paintFill(g, op);
    else if (op.k === 'clear') g.clearRect(0, 0, W, H);
    else if (op.k === 'stamp') {
      g.save(); g.font = (60 + op.w * 3) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#000'; g.fillText(op.e, op.x, op.y); g.restore();
    }
  }

  /* ---- the pad: canvas + pointer input + toolbar ---- */
  function el(tag, cls, parent) { const n = document.createElement(tag); if (cls) n.className = cls; if (parent) parent.appendChild(n); return n; }
  function icon(d) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ico'); p.setAttribute('d', d); s.appendChild(p); return s;
  }

  class Pad {
    constructor(kit, onDraw) {
      this.onDraw = onDraw || (() => {});
      this.steps = new Steps(); this.enabled = false; this.buf = [];
      this.root = el('div', 'pad');
      this.bar = el('div', 'toolbar', this.root);
      this.stage = el('div', 'stage', this.root);
      this.paper = el('div', 'paper', this.stage);
      this.cv = el('canvas', '', this.paper); this.top = el('canvas', 'top', this.paper);
      for (const c of [this.cv, this.top]) { c.width = W; c.height = H; }
      this.g = this.cv.getContext('2d', { willReadFrequently: true }); this.tg = this.top.getContext('2d');
      this.setKit(kit);
      this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(this.stage);
      this.listen(); this.setEnabled(false);
    }
    destroy() { this.ro.disconnect(); clearInterval(this.timer); this.root.remove(); }
    fit() {
      const w = this.stage.clientWidth, h = this.stage.clientHeight, s = Math.min(w / W, h / H);
      if (s > 0) { this.paper.style.width = Math.floor(W * s) + 'px'; this.paper.style.height = Math.floor(H * s) + 'px'; }
    }
    setKit(kit) {
      this.kit = kit;
      if (!kit.tools.includes(this.tool)) this.tool = kit.tools[0];
      if (!kit.colors.includes(this.color)) {
        const p = luma(kit.paperColor);
        this.color = kit.colors.reduce((a, b) => Math.abs(luma(b) - p) > Math.abs(luma(a) - p) ? b : a);
      }
      if (!kit.sizes.includes(this.size)) this.size = kit.sizes[Math.min(1, kit.sizes.length - 1)];
      if (!kit.stamps.includes(this.stampPick)) this.stampPick = kit.stamps[0];
      this.paper.style.backgroundColor = kit.paperColor;
      this.paper.dataset.paper = kit.paper;
      this.paper.style.setProperty('--rule', luma(kit.paperColor) > 128 ? 'rgba(30,90,140,.2)' : 'rgba(255,255,255,.17)');
      this.renderBar();
    }
    setEnabled(on) {
      if (!on && this.pid != null) { this.pid = null; this.buf = []; this.tg.clearRect(0, 0, W, H); }
      this.enabled = on; this.root.classList.toggle('drawing', on); this.fit();
    }
    renderBar() {
      const b = this.bar, k = this.kit; b.textContent = '';
      const btn = (parent, cls, label, on, click) => {
        const n = el('button', cls + (on ? ' on' : ''), parent); n.type = 'button'; n.title = label;
        n.setAttribute('aria-label', label); if (on !== null) n.setAttribute('aria-pressed', !!on); n.onclick = click; return n;
      };
      const set = (key, v) => () => { this[key] = v; this.renderBar(); };
      const tools = el('div', 'tools', b);
      for (const t of k.tools) if (t !== 'stamp' || k.stamps.length)
        btn(tools, 'tool', TOOLS[t].name, this.tool === t, set('tool', t)).appendChild(icon(TOOLS[t].icon));
      if (this.tool === 'stamp') {
        const s = el('div', 'stamps', b);
        for (const e of k.stamps) btn(s, 'stamp', 'Stamp ' + e, this.stampPick === e, set('stampPick', e)).textContent = e;
      } else {
        const s = el('div', 'swatches' + (this.tool === 'eraser' || this.tool === 'rainbow' ? ' idle' : ''), b);
        for (const c of k.colors) btn(s, 'swatch', 'Color ' + c, this.color === c, set('color', c)).style.backgroundColor = c;
      }
      {
        const s = el('div', 'sizes' + (this.tool === 'fill' ? ' idle' : ''), b);
        k.sizes.forEach(z => { const d = el('i', '', btn(s, 'size', 'Size ' + z, this.size === z, set('size', z))); d.style.width = d.style.height = Math.max(4, Math.min(22, z / 2.7)) + 'px'; });
      }
      const a = el('div', 'acts', b);
      btn(a, 'act', 'Undo', null, () => this.local({ a: 'undo' })).textContent = 'Undo';
      btn(a, 'act', 'Clear the page', null, () => this.local({ a: 'clear' })).textContent = 'Clear';
    }
    /* m came from this tablet: show it and pass it on */
    local(m) { if (this.enabled) { this.apply(JSON.parse(JSON.stringify(m))); this.onDraw(m); } }
    apply(m) {
      if (m.a !== 'pts' && this.steps.live) { paintStroke(this.g, this.steps.live, this.st, true); }
      this.steps.apply(m);
      if (m.a === 'start') { this.st = { i: 0 }; paintStroke(this.g, this.steps.live, this.st, false); }
      else if (m.a === 'pts' && this.steps.live) paintStroke(this.g, this.steps.live, this.st, false);
      else if (m.a === 'op') paint(this.g, m.op);
      else if (m.a === 'undo') this.redraw();
      else if (m.a === 'clear') this.g.clearRect(0, 0, W, H);
    }
    load(ops, live) {
      this.pid = null; this.buf = [];
      this.steps.ops = ops; this.steps.live = live || null; this.redraw();
    }
    redraw() {
      this.g.clearRect(0, 0, W, H);
      const ops = this.steps.ops; let from = 0;
      ops.forEach((o, i) => { if (o.k === 'clear') from = i; });
      for (let i = from; i < ops.length; i++) paint(this.g, ops[i]);
      if (this.steps.live) { this.st = { i: 0 }; paintStroke(this.g, this.steps.live, this.st, false); }
    }
    /* a small JPEG of the page as it looks now, paper included */
    picture(w = 560) {
      const c = document.createElement('canvas'), g = c.getContext('2d'), hgt = c.height = w * H / W, k = this.kit; c.width = w;
      g.fillStyle = k.paperColor; g.fillRect(0, 0, w, hgt); g.fillStyle = luma(k.paperColor) > 128 ? 'rgba(30,90,140,.2)' : 'rgba(255,255,255,.17)';
      const sx = w / 20, sy = hgt / 15, line = hgt / 12;
      if (k.paper === 'lines') for (let i = 1; i < 12; i++) g.fillRect(0, i * line, w, 1);
      if (k.paper === 'grid') { for (let i = 1; i < 20; i++) g.fillRect(i * sx, 0, 1, hgt); for (let i = 1; i < 15; i++) g.fillRect(0, i * sy, w, 1); }
      if (k.paper === 'dots') for (let x = 0; x < 20; x++) for (let y = 0; y < 15; y++) { g.beginPath(); g.arc((x + 0.5) * sx, (y + 0.5) * sy, 1.5, 0, 7); g.fill(); }
      g.imageSmoothingQuality = 'high'; g.drawImage(this.cv, 0, 0, w, hgt);
      return c.toDataURL('image/jpeg', 0.82);
    }
    listen() {
      const t = this.top;
      const at = e => { const r = t.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; };
      const flush = () => { if (this.buf.length) { const p = this.buf; this.buf = []; this.local({ a: 'pts', p }); } };
      this.timer = setInterval(flush, 35);
      t.addEventListener('contextmenu', e => e.preventDefault());
      t.addEventListener('touchstart', e => { if (this.enabled) e.preventDefault(); }, { passive: false });
      t.addEventListener('pointerdown', e => {
        if (!this.enabled || this.pid != null || e.button > 0) return;
        if (e.pointerType === 'pen') this.pen = Date.now();
        else if (e.pointerType === 'touch' && Date.now() - (this.pen || 0) < 3000) return;   // resting palm next to a stylus
        const [x, y] = at(e), k = this.tool;
        if (k === 'fill') return this.local({ a: 'op', op: { k, c: this.color, x, y } });
        if (k === 'stamp') return this.local({ a: 'op', op: { k, e: this.stampPick, w: this.size, x, y } });
        this.pid = e.pointerId; try { t.setPointerCapture(e.pointerId); } catch (_) {}
        this.last = [x, y]; this.shape = null;
        if (SHAPES.includes(k)) this.shape = { k, c: this.color, w: this.size, p: [x, y, x, y] };
        else this.local({ a: 'start', op: { k, c: this.color, w: this.size, p: [x, y] } });
      });
      t.addEventListener('pointermove', e => {
        if (e.pointerId !== this.pid) return;
        if (e.pointerType === 'pen') this.pen = Date.now();
        if (this.shape) {
          const [x, y] = at(e); this.shape.p[2] = x; this.shape.p[3] = y;
          this.tg.clearRect(0, 0, W, H); paintShape(this.tg, this.shape); return;
        }
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        for (const q of list.length ? list : [e]) {
          const [x, y] = at(q);
          if (Math.hypot(x - this.last[0], y - this.last[1]) >= 3) { this.buf.push(x, y); this.last = [x, y]; }
        }
      });
      const up = e => {
        if (e.pointerId !== this.pid) return;
        this.pid = null;
        if (this.shape) {
          const op = this.shape; this.shape = null; this.tg.clearRect(0, 0, W, H);
          if (Math.hypot(op.p[2] - op.p[0], op.p[3] - op.p[1]) > 4) this.local({ a: 'op', op });
        } else { flush(); this.local({ a: 'end' }); }
      };
      t.addEventListener('pointerup', up); t.addEventListener('pointercancel', up);
    }
  }

  window.Draw = { Pad, Steps, cleanDraw, TOOLS, luma };
})();
