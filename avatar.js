/* avatar.js: builds the players' faces from parts, plus anything they doodle on top.
   To add a part, add an entry to one of the lists below. Faces are drawn in a 100 x 100 box. */
(function () {
  'use strict';
  const BACK = ['#ffcf33', '#ff9f45', '#ff8f7d', '#ff9ecb', '#c5aaff', '#82c6ff', '#62d8d0', '#82dc92', '#c8e44f', '#d3d8e8'];
  const SKIN = ['#ffe0c7', '#f6c59b', '#dfa06d', '#bd7a4a', '#925a36', '#70432a', '#ff6f5e', '#ffa92e', '#4fbf6b', '#3aa7e8', '#9168e8', '#ffffff'];
  const HAIR = ['#1f1a1c', '#5a3420', '#a85a24', '#e9b44c', '#d9482b', '#b9bdc9', '#ff5fa2', '#6a4be0', '#1f8fd6', '#2f9e62', '#ffffff', '#f7d23e'];
  const INK = '#1c1f4a';
  const c = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  const p = (d, f, more) => `<path d="${d}" fill="${f || 'none'}" ${more || ''}/>`;
  const ln = (d, col, w) => p(d, 'none', `stroke="${col}" stroke-width="${w || 3.4}" stroke-linecap="round" stroke-linejoin="round"`);
  const ears = s => c(17, 60, 7, s) + c(83, 60, 7, s);
  const fuzzy = (() => { let d = ''; for (let i = 0; i < 36; i++) { const a = i / 36 * 6.2832, r = i % 2 ? 31 : 38; d += (i ? 'L' : 'M') + (50 + Math.cos(a) * r).toFixed(1) + ' ' + (58 + Math.sin(a) * r).toFixed(1); } return d + 'Z'; })();

  const PARTS = {
    head: {
      round: s => ears(s) + c(50, 58, 33, s),
      egg: s => ears(s) + `<ellipse cx="50" cy="58" rx="30" ry="36" fill="${s}"/>`,
      block: s => ears(s) + `<rect x="18" y="26" width="64" height="64" rx="19" fill="${s}"/>`,
      pear: s => p('M50 23C66 23 69 41 76 57C85 79 71 92 50 92C29 92 15 79 24 57C31 41 34 23 50 23Z', s),
      cat: s => p('M20 50L22 18Q23 14 27 17L46 31ZM80 50L78 18Q77 14 73 17L54 31Z', s) + p('M26 34L27 24L36 31ZM74 34L73 24L64 31Z', '#ff9ecb') + c(50, 58, 33, s),
      bear: s => c(24, 31, 12, s) + c(76, 31, 12, s) + c(24, 31, 6, 'rgba(28,31,74,.22)') + c(76, 31, 6, 'rgba(28,31,74,.22)') + c(50, 58, 33, s),
      fuzzy: s => p(fuzzy, s, `stroke="${s}" stroke-width="4" stroke-linejoin="round"`),
      ghost: s => p('M18 92V56a32 32 0 0 1 64 0V92Q76 82 71 88Q64 96 57 88Q50 81 43 88Q36 96 29 88Q24 82 18 92Z', s),
      none: () => ''
    },
    eyes: {
      dots: i => c(38, 55, 4.6, i) + c(62, 55, 4.6, i) + c(39.6, 53.4, 1.4, '#fff') + c(63.6, 53.4, 1.4, '#fff'),
      wide: i => c(37, 54, 9, '#fff') + c(63, 54, 9, '#fff') + c(38.5, 55, 4.6, i) + c(61.5, 55, 4.6, i),
      aside: i => c(37, 54, 9, '#fff') + c(63, 54, 9, '#fff') + c(41, 52, 4.4, i) + c(67, 52, 4.4, i),
      happy: i => ln('M32 57Q38 48 44 57M56 57Q62 48 68 57', i),
      sleepy: i => ln('M32 54Q38 60 44 54M56 54Q62 60 68 54', i),
      wink: i => c(38, 55, 4.8, i) + c(39.6, 53.4, 1.4, '#fff') + ln('M56 56Q62 50 68 56', i),
      lashes: i => c(38, 56, 4.8, i) + c(62, 56, 4.8, i) + ln('M31 51L34 53M34 46L36 50M69 51L66 53M66 46L64 50', i, 2.4),
      one: i => c(50, 52, 13, '#fff') + c(50, 53, 6.5, i) + c(52.4, 50.6, 2, '#fff'),
      cross: i => ln('M32 49L43 53M68 49L57 53', i, 3.6) + c(39, 58, 4, i) + c(61, 58, 4, i),
      stars: () => [37, 63].map(x => p(`M${x} 45l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4-5.7-3.1-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z`, '#ffcf33', `stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"`)).join('')
    },
    mouth: {
      smile: i => ln('M39 71Q50 81 61 71', i),
      grin: i => p('M36 69H64Q62 85 50 85T36 69Z', i) + p('M39 69H61V73H39Z', '#fff'),
      laugh: i => p('M35 68H65Q64 87 50 87T35 68Z', i) + p('M42 82Q50 74 58 82Q54 87 50 87T42 82Z', '#ff6f5e'),
      oh: i => `<ellipse cx="50" cy="75" rx="6" ry="7.5" fill="${i}"/>`,
      flat: i => ln('M41 74H59', i),
      smirk: i => ln('M41 75Q53 78 61 69', i),
      tongue: i => p('M46 74H57V80a5.500 5.500 0 0 1-11 0Z', '#ff5f7a') + ln('M39 72Q50 77 61 72', i),
      fangs: i => ln('M37 71Q50 78 63 71', i) + p('M41 73L44 81L47 75ZM59 73L56 81L53 75Z', '#fff'),
      wobbly: i => ln('M37 74Q41 69 45 74T53 74T63 74', i),
      sad: i => ln('M40 78Q50 69 60 78', i)
    },
    top: {
      none: () => '',
      curls: h => [[23, 42, 10], [28, 29, 11], [41, 21, 12], [57, 20, 12], [71, 28, 11], [77, 41, 10]].map(a => c(...a, h)).join(''),
      spikes: h => p('M18 48L14 28L28 32L30 14L43 25L52 8L60 25L73 14L73 32L87 29L82 48Q66 34 50 35T18 48Z', h, `stroke="${h}" stroke-width="3" stroke-linejoin="round"`),
      swoop: h => p('M17 54Q12 22 48 19Q84 17 84 54Q78 40 66 37Q46 46 28 39Q20 44 17 54Z', h),
      bob: h => p('M16 60Q12 21 50 20Q88 21 84 60Q80 44 70 38H30Q20 44 16 60Z', h),
      long: h => p('M16 60Q14 21 50 20Q86 21 84 60Q80 42 52 34Q24 42 16 60Z', h),
      bun: h => c(50, 14, 11, h) + p('M17 52Q17 22 50 21Q83 22 83 52Q70 34 50 34T17 52Z', h),
      mohawk: h => p('M41 36Q36 6 50 5Q64 6 59 36Q50 31 41 36Z', h),
      sprout: h => ln('M50 27Q50 18 50 13', '#2f9e62', 3.6) + p('M50 15Q34 17 32 4Q48 2 50 15ZM50 15Q66 17 68 4Q52 2 50 15Z', h === '#ffffff' ? '#fff' : '#4fbf6b'),
      beanie: h => p('M18 42Q18 12 50 12T82 42Z', h) + `<rect x="14" y="36" width="72" height="11" rx="5.500" fill="${h}"/><rect x="14" y="36" width="72" height="11" rx="5.500" fill="rgba(28,31,74,.24)"/>` + c(50, 11, 7, '#fff'),
      cap: h => p('M20 41Q20 14 50 14T80 41Z', h) + p('M48 35H88Q96 36 94 43H48Z', h) + p('M48 35H88Q96 36 94 43H48Z', 'rgba(28,31,74,.28)'),
      crown: () => p('M25 38L21 13L37 24L50 7L63 24L79 13L75 38Z', '#ffcf33', `stroke="#e39a10" stroke-width="2.4" stroke-linejoin="round"`) + c(50, 29, 3.6, '#f0452f') + c(35, 31, 2.6, '#3aa7e8') + c(65, 31, 2.6, '#3aa7e8'),
      party: h => p('M31 36L52 2L71 33Q50 26 31 36Z', h) + ln('M40 25L62 20M46 14L57 12', 'rgba(255,255,255,.75)', 3) + c(52, 4, 5, '#ffcf33'),
      bow: h => p('M50 25L31 13Q26 25 31 37ZM50 25L69 13Q74 25 69 37Z', h) + c(50, 25, 5.500, h) + c(50, 25, 5.500, 'rgba(28,31,74,.25)')
    },
    extra: {
      none: () => '',
      glasses: () => `<g fill="rgba(255,255,255,.35)" stroke="${INK}" stroke-width="3"><circle cx="37" cy="55" r="11"/><circle cx="63" cy="55" r="11"/></g>` + ln('M48 54Q50 52 52 54', INK, 3),
      shades: () => p('M23 47H48V54a11 11 0 0 1-22 2ZM77 47H52V54a11 11 0 0 0 22 2Z', INK) + ln('M23 48H77', INK, 3) + ln('M31 51L28 56M60 51L57 56', 'rgba(255,255,255,.6)', 2.4),
      blush: () => c(28, 67, 5.500, 'rgba(255,80,110,.45)') + c(72, 67, 5.500, 'rgba(255,80,110,.45)'),
      freckles: () => [[29, 65], [34, 68], [27, 70], [71, 65], [66, 68], [73, 70]].map(a => c(...a, 1.6, 'rgba(120,50,20,.6)')).join(''),
      moustache: h => p('M50 66Q43 60 36 66Q32 70 27 66Q30 76 39 74Q47 73 50 69Q53 73 61 74Q70 76 73 66Q68 70 64 66Q57 60 50 66Z', h),
      beard: h => p('M18 60Q20 95 50 96T82 60Q76 68 66 66Q50 60 34 66Q24 68 18 60Z', h),
      patch: () => ln('M22 38L78 62', INK, 3) + p('M52 46H74V56a11 11 0 0 1-22 0Z', INK),
      nose: () => c(50, 64, 6, '#f0452f') + c(48, 62, 1.700, 'rgba(255,255,255,.8)')
    }
  };
  /* hair that hangs behind the head */
  const BEHIND = { bob: h => p('M15 58Q12 20 50 20T85 58V74Q85 82 76 82H24Q15 82 15 74Z', h), long: h => p('M14 58Q12 20 50 20T86 58L90 100H10Z', h) };

  const pick = a => a[Math.floor(Math.random() * a.length)];
  const hex = v => /^#[0-9a-f]{6}$/i.test(v);
  function random() {
    const o = {}; for (const k in PARTS) o[k] = pick(Object.keys(PARTS[k]).filter(n => k !== 'head' || n !== 'none'));
    if (Math.random() < 0.5) o.extra = 'none';
    o.back = pick(BACK); o.skin = pick(SKIN); o.hair = pick(HAIR.filter(h => h !== o.skin)); o.ink = []; return o;
  }
  /* Faces arrive from other tablets, so only known parts, real colors and plain numbers get through. */
  function clean(a) {
    a = a && typeof a === 'object' ? a : {}; const o = {};
    for (const k in PARTS) o[k] = Object.prototype.hasOwnProperty.call(PARTS[k], a[k]) ? a[k] : Object.keys(PARTS[k])[0];
    o.back = BACK.includes(a.back) ? a.back : BACK[0]; o.skin = hex(a.skin) ? a.skin : SKIN[1]; o.hair = hex(a.hair) ? a.hair : HAIR[1];
    let room = 1600; o.ink = [];
    for (const s of Array.isArray(a.ink) ? a.ink : []) {
      if (!s || !hex(s.c) || !Array.isArray(s.p) || s.p.length < 2 || s.p.length % 2 || s.p.length > room || !s.p.every(Number.isFinite)) continue;
      room -= s.p.length; o.ink.push({ c: s.c, w: Math.max(1, Math.min(20, +s.w || 4)), p: s.p.map(n => Math.max(-5, Math.min(105, Math.round(n)))) });
    }
    return o;
  }
  function inkPath(s) {
    const q = s.p; let d = `M${q[0]} ${q[1]}`; if (q.length === 2) return ln(d + 'h.01', s.c, s.w);
    for (let i = 2; i < q.length - 2; i += 2) d += `Q${q[i]} ${q[i + 1]} ${(q[i] + q[i + 2]) / 2} ${(q[i + 1] + q[i + 3]) / 2}`;
    return ln(d + `L${q[q.length - 2]} ${q[q.length - 1]}`, s.c, s.w);
  }
  function markup(a) {
    const i = Draw.luma(a.skin) < 85 ? '#120b0a' : INK, bare = a.head === 'none';
    return (bare ? '' : (BEHIND[a.top] ? BEHIND[a.top](a.hair) : '') + PARTS.head[a.head](a.skin)
      + (a.extra === 'beard' ? PARTS.extra.beard(a.hair) : '') + PARTS.eyes[a.eyes](i) + PARTS.mouth[a.mouth](a.extra === 'beard' && Draw.luma(a.hair) < 85 ? '#ffffff' : i)
      + PARTS.top[a.top](a.hair) + (a.extra === 'beard' ? '' : PARTS.extra[a.extra](a.hair))) + a.ink.map(inkPath).join('');
  }
  /* A finished face as an element. `a` must have been through clean(). */
  function face(a, cls) {
    const n = document.createElement('span'); n.className = 'av ' + (cls || ''); n.style.backgroundColor = a.back; n.setAttribute('aria-hidden', 'true');
    n.innerHTML = '<svg viewBox="0 0 100 100">' + markup(a) + '</svg>'; return n;
  }
  window.Avatar = { PARTS, BACK, SKIN, HAIR, random, clean, face, markup };
})();
