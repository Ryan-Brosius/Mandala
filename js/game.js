/* ==========================================================================
   Mandala: find the complex seed c whose Julia set (z -> z^p + c) matches
   today's target. Rendered with WebGL fragment shaders; scored on the CPU
   by comparing smooth escape-time fields of the two patterns.
   Modes: daily (3 targets), hard (z^3 + c), practice (live match + diff),
   archive, editor (create + share a target), custom (?level=...).
   ========================================================================== */
(() => {
    'use strict';
    const GAME = 'mandala';
    const $ = (id) => document.getElementById(id);
    const TODAY = Kit.today();
    const S = Kit.store('mandala:v1', { stats: Kit.statsDefaults(), hard: {}, progress: {}, perfect: 0, practice: 0, seenHelp: false });
    Kit.fixStreak(S.data.stats);
    Kit.visit(GAME);

    // ---------- Palettes (cosine palettes: a + b*cos(2pi(c*t + d))) ----------
    const PALETTES = [
        { name: 'Aurora', a: [0.5, 0.5, 0.5], b: [0.5, 0.5, 0.5], c: [1, 1, 1], d: [0.0, 0.33, 0.67] },
        { name: 'Ember', a: [0.5, 0.4, 0.35], b: [0.5, 0.4, 0.35], c: [1, 1, 0.8], d: [0.0, 0.1, 0.2] },
        { name: 'Lagoon', a: [0.4, 0.5, 0.6], b: [0.4, 0.4, 0.4], c: [1, 1, 1], d: [0.3, 0.2, 0.2] },
        { name: 'Orchid', a: [0.55, 0.4, 0.6], b: [0.45, 0.4, 0.4], c: [1, 0.8, 1], d: [0.8, 0.9, 0.3] },
        { name: 'Gold leaf', a: [0.6, 0.5, 0.35], b: [0.4, 0.35, 0.3], c: [0.8, 0.8, 0.8], d: [0.0, 0.05, 0.15] },
        { name: 'Neon', a: [0.5, 0.5, 0.5], b: [0.5, 0.5, 0.5], c: [2, 1, 0], d: [0.5, 0.2, 0.25] }
    ];

    // ---------- WebGL renderer ----------
    const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
    const FRAG = `
precision highp float;
uniform vec2 uRes; uniform vec2 uC; uniform vec2 uC2; uniform float uPow; uniform int uMode;
uniform vec2 uCenter; uniform float uScale; uniform vec3 uPa; uniform vec3 uPb; uniform vec3 uPc; uniform vec3 uPd; uniform float uTime;
vec2 cpow(vec2 z, float p){ if (p < 2.5) return vec2(z.x*z.x - z.y*z.y, 2.0*z.x*z.y); return vec2(z.x*z.x*z.x - 3.0*z.x*z.y*z.y, 3.0*z.x*z.x*z.y - z.y*z.y*z.y); }
// returns smooth iteration count (negative if inside) and orbit trap in .y
vec2 run(vec2 z, vec2 c){
  float trap = 1e9;
  for (int i = 0; i < 260; i++) {
    z = cpow(z, uPow) + c;
    float m = dot(z, z);
    trap = min(trap, abs(length(z) - 0.5));
    if (m > 4096.0) { return vec2(float(i) + 1.0 - log(log(m) * 0.5) / log(uPow), trap); }
  }
  return vec2(-1.0, trap);
}
vec3 pal(float t){ return uPa + uPb * cos(6.28318 * (uPc * t + uPd)); }
float val(vec2 r){ return r.x < 0.0 ? 1.0 : 1.0 - exp(-r.x / 10.0); }
vec3 shade(vec2 r){
  if (r.x < 0.0) return pal(0.25 + r.y * 1.6) * (0.13 + 0.38 * exp(-r.y * 28.0)) + vec3(0.02, 0.01, 0.04);  // inside: deep, with glowing orbit-trap veins
  float t = log(r.x + 1.0) * 0.55;
  float glow = pow(1.0 - exp(-r.x / 9.0), 1.4);                                  // far away = dark, edge = bright
  return pal(t) * glow * 1.25 + vec3(0.02, 0.01, 0.05);
}
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * min(uRes.x, uRes.y));
  vec2 p = uCenter + uv * uScale;
  vec3 col;
  if (uMode == 1) {                      // seed map: Mandelbrot / multibrot
    vec2 r = run(vec2(0.0), p);
    col = r.x < 0.0 ? vec3(0.06, 0.04, 0.14) + pal(0.6) * 0.05 : shade(r) * 0.95;
  } else if (uMode == 2) {               // difference view
    vec2 a = run(p, uC), b = run(p, uC2);
    float d = abs(val(a) - val(b));
    col = mix(shade(a) * 0.25, vec3(1.0, 0.35, 0.75), smoothstep(0.02, 0.5, d));
  } else {                               // julia
    col = shade(run(p, uC));
  }
  float vig = 1.0 - 0.35 * dot(uv, uv) * (uMode == 1 ? 0.0 : 0.5);
  gl_FragColor = vec4(col * vig, 1.0);
}`;
    function renderer(canvas) {
        const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
        if (!gl) return null;
        const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        const pr = gl.createProgram();
        gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(pr); gl.useProgram(pr);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(pr, 'p');
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        const U = {};
        ['uRes', 'uC', 'uC2', 'uPow', 'uMode', 'uCenter', 'uScale', 'uPa', 'uPb', 'uPc', 'uPd', 'uTime'].forEach((n) => { U[n] = gl.getUniformLocation(pr, n); });
        return {
            canvas,
            draw(o) {
                const dpr = Math.min(2, window.devicePixelRatio || 1);
                const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
                if (!w || !h) return;
                if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
                gl.viewport(0, 0, w, h);
                const P = PALETTES[o.pal || 0];
                gl.uniform2f(U.uRes, w, h);
                gl.uniform2f(U.uC, o.c[0], o.c[1]);
                gl.uniform2f(U.uC2, (o.c2 || o.c)[0], (o.c2 || o.c)[1]);
                gl.uniform1f(U.uPow, o.p || 2);
                gl.uniform1i(U.uMode, o.mode || 0);
                gl.uniform2f(U.uCenter, o.center[0], o.center[1]);
                gl.uniform1f(U.uScale, o.scale);
                gl.uniform3fv(U.uPa, P.a); gl.uniform3fv(U.uPb, P.b); gl.uniform3fv(U.uPc, P.c); gl.uniform3fv(U.uPd, P.d);
                gl.uniform1f(U.uTime, 0);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
        };
    }
    const R = { target: renderer($('cv-target')), yours: renderer($('cv-yours')), map: renderer($('cv-map')) };
    if (!R.target) {
        $('stage').innerHTML = '<p style="padding:30px;text-align:center">Mandala needs WebGL, which this browser has turned off. Try another browser or device.</p>';
        return;
    }

    // ---------- CPU field (scoring) ----------
    const JVIEW = 1.55;
    function iterCount(zx, zy, cx, cy, p, max) {
        for (let i = 0; i < max; i++) {
            let nx, ny;
            if (p === 2) { nx = zx * zx - zy * zy; ny = 2 * zx * zy; }
            else { nx = zx * zx * zx - 3 * zx * zy * zy; ny = 3 * zx * zx * zy - zy * zy * zy; }
            zx = nx + cx; zy = ny + cy;
            const m = zx * zx + zy * zy;
            if (m > 4096) return i + 1 - Math.log(Math.log(m) * 0.5) / Math.log(p);
        }
        return -1;
    }
    function field(c, p, N = 64) {
        const f = new Float32Array(N * N);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const x = ((i + 0.5) / N * 2 - 1) * JVIEW, y = ((j + 0.5) / N * 2 - 1) * JVIEW;
            if (x * x + y * y > JVIEW * JVIEW) { f[j * N + i] = NaN; continue; }   // the views are round
            const n = iterCount(x, y, c[0], c[1], p, 160);
            f[j * N + i] = n < 0 ? 1 : 1 - Math.exp(-n / 10);
        }
        return f;
    }
    /* Weighted mean difference where either pattern has structure */
    function similarity(fa, fb) {
        let num = 0, den = 0;
        for (let k = 0; k < fa.length; k++) {
            const a = fa[k], b = fb[k];
            if (a !== a) continue;
            const w = 0.15 + Math.max(a, b);
            num += w * Math.abs(a - b); den += w;
        }
        const err = num / den;
        return Math.max(0, Math.min(100, Math.round(100 * (1 - err * 2.6))));
    }

    // ---------- Targets ----------
    const MAPVIEW = { 2: { center: [-0.65, 0], scale: 1.3 }, 3: { center: [0, 0], scale: 1.35 } };
    function mandelEscape(c, p, max) { return iterCount(0, 0, c[0], c[1], p, max); }
    /* tier 0: well inside (chunky), 1: inside near the edge (lacy), 2: just outside (spirals and dust) */
    function pickSeed(r, p, tier) {
        const V = MAPVIEW[p];
        for (let g = 0; g < 4000; g++) {
            const c = [V.center[0] + r.range(-1.2, 1.2) * V.scale, r.range(-1, 1) * V.scale];
            const n = mandelEscape(c, p, 300);
            if (tier === 2) { if (n >= 18 && n <= 140) return c; continue; }
            if (n >= 0) continue;
            let edge = false;
            for (let k = 0; k < 8 && !edge; k++) {
                const a = k / 8 * Math.PI * 2, d = tier === 0 ? 0.06 : 0.02;
                if (mandelEscape([c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d], p, 300) >= 0) edge = true;
            }
            if (tier === 0 && !edge && Math.hypot(c[0] + (p === 2 ? 0.1 : 0), c[1]) > 0.25) return c;
            if (tier === 1 && edge) return c;
        }
        return p === 2 ? [-0.123, 0.745] : [0.4, 0.2];
    }
    const round4 = (c) => [Math.round(c[0] * 1e4) / 1e4, Math.round(c[1] * 1e4) / 1e4];
    function buildRound(kind, day) {
        const r = Kit.rng(`${GAME}-${kind}-${day}`);
        const p = kind === 'hard' ? 3 : 2;
        const pal = r.int(0, PALETTES.length - 1);
        return [0, 1, 2].map((tier) => ({ c: round4(pickSeed(r, p, tier)), p, pal: (pal + tier) % PALETTES.length }));
    }

    // ---------- State ----------
    let mode = 'daily', day = TODAY, rounds = [], idx = 0, results = [], seed = [-0.5, 0], view = null, targetField = null, revealed = false, practiceCount = 0;
    const recorded = () => mode === 'daily' || mode === 'hard' || mode === 'archive-day';
    const progressKey = () => `${mode === 'archive-day' ? 'daily' : mode}-${day}`;
    const cur = () => rounds[idx];

    function start(m, d = TODAY) {
        mode = m; day = d;
        document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b.dataset.mode === ({ 'archive-day': 'archive', custom: '' }[m] ?? m)));
        $('end-panel').hidden = true;
        $('archive-panel').hidden = true;
        $('stage').hidden = m === 'archive';
        const ed = m === 'editor';
        $('editor-tools').hidden = !ed;
        $('plant-btn').hidden = ed;
        $('live').hidden = m !== 'practice';
        $('diff-wrap').hidden = m !== 'practice';
        $('diff').checked = false;
        if (m === 'archive') return renderArchive();
        if (ed) {
            const p = +$('ed-pow').value;
            rounds = [{ c: seed.slice(), p, pal: +$('ed-pal').value }];
            idx = 0; results = [];
            view = { ...MAPVIEW[p] };
            $('round-title').textContent = 'Create a pattern';
            $('cap-target').textContent = 'your pattern';
            $('cap-yours').textContent = 'the seed map ↓ shapes it';
            $('dots').innerHTML = '';
            return setupRound();
        }
        if (m === 'custom') {
            const lv = Kit.decodeLevel(Kit.params().get('level') || '');
            const ok = lv && Array.isArray(lv.c) && lv.c.length === 2 && lv.c.every((v) => typeof v === 'number' && Math.abs(v) < 3) && (lv.p === 2 || lv.p === 3);
            if (!ok) { Kit.toast('That pattern link looks broken.'); return start('daily'); }
            rounds = [{ c: lv.c, p: lv.p, pal: Math.max(0, Math.min(PALETTES.length - 1, lv.pal | 0)), name: typeof lv.n === 'string' ? lv.n.slice(0, 24) : '' }];
        } else if (m === 'practice') {
            rounds = [randomRound()];
        } else rounds = buildRound(m === 'hard' ? 'hard' : 'daily', d);
        results = recorded() ? (S.data.progress[progressKey()] || []).slice() : [];
        idx = Math.min(results.length, rounds.length - 1);
        $('cap-target').textContent = 'the target';
        $('cap-yours').textContent = 'your seed grows…';
        if (recorded() && results.length >= rounds.length) { setupRound(true); finish(false); return; }
        setupRound();
    }
    function randomRound() {
        const r = Kit.rng(Math.floor(Math.random() * 2 ** 31));
        const p = r() < 0.3 ? 3 : 2;
        return { c: round4(pickSeed(r, p, r.int(0, 2))), p, pal: r.int(0, PALETTES.length - 1) };
    }
    function setupRound(showDone = false) {
        const t = cur();
        view = { ...MAPVIEW[t.p] };
        const done = results[idx];
        revealed = !!done;
        seed = done ? done.g.slice() : (mode === 'editor' ? seed : [0, 0]);          // c = 0 grows a plain circle
        targetField = mode === 'editor' ? null : field(t.c, t.p);
        $('badge').hidden = true;
        $('next-btn').hidden = true;
        $('plant-btn').disabled = !!done;
        $('map-hint').hidden = idx > 0 || !!done || mode === 'editor' && false;
        const titles = { daily: `Daily #${day}`, hard: `Hard #${day}`, 'archive-day': `Archive #${day}`, practice: `Practice · ${practiceCount} grown`, custom: t.name ? `“${t.name}”` : 'A friend’s pattern' };
        if (mode !== 'editor') $('round-title').textContent = titles[mode] || '';
        dots();
        drawAll();
        if (done && !showDone) showBadge(done.score);
    }
    function dots() {
        const el = $('dots');
        el.innerHTML = '';
        if (mode === 'practice' || mode === 'custom' || mode === 'editor') return;
        rounds.forEach((_, i) => {
            const d = document.createElement('i');
            if (results[i]) d.className = grade(results[i].score);
            if (i === idx && !results[i]) d.classList.add('cur');
            el.appendChild(d);
        });
    }

    // ---------- Drawing ----------
    let raf = 0;
    function drawAll() {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
            const t = cur();
            const jv = { center: [0, 0], scale: JVIEW };
            if (mode === 'editor') {
                t.c = seed.slice();
                R.target.draw({ ...jv, c: seed, p: t.p, pal: t.pal });
                R.yours.draw({ ...jv, c: seed, p: t.p, pal: (t.pal + 1) % PALETTES.length });
            } else {
                R.target.draw({ ...jv, c: t.c, p: t.p, pal: t.pal });
                const diff = (revealed && $('badge').hidden === false && mode !== 'practice') || $('diff').checked;
                R.yours.draw({ ...jv, c: seed, c2: t.c, p: t.p, pal: t.pal, mode: diff && $('diff').checked ? 2 : 0 });
            }
            R.map.draw({ center: view.center, scale: view.scale, c: [0, 0], p: t.p, pal: t.pal, mode: 1 });
            drawMarks();
            $('coords').textContent = `c = ${seed[0].toFixed(4)} ${seed[1] < 0 ? '−' : '+'} ${Math.abs(seed[1]).toFixed(4)}i`;
            if (mode === 'practice' && targetField) liveScore();
        });
    }
    let liveT = 0;
    function liveScore() {
        clearTimeout(liveT);
        liveT = setTimeout(() => {
            const t = cur();
            if (!t.f48) t.f48 = field(t.c, t.p, 48);
            $('live-score').textContent = similarity(t.f48, field(seed, t.p, 48));
        }, 60);
    }
    const mark = $('cv-mark');
    const mctx = mark.getContext('2d');
    function toScreen(c) {
        const w = mark.clientWidth, h = mark.clientHeight, m = Math.min(w, h) / 2;
        return [w / 2 + (c[0] - view.center[0]) / view.scale * m, h / 2 - (c[1] - view.center[1]) / view.scale * m];
    }
    function toPlane(x, y) {
        const w = mark.clientWidth, h = mark.clientHeight, m = Math.min(w, h) / 2;
        return [view.center[0] + (x - w / 2) / m * view.scale, view.center[1] - (y - h / 2) / m * view.scale];
    }
    function drawMarks() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = mark.clientWidth, h = mark.clientHeight;
        if (mark.width !== Math.round(w * dpr)) { mark.width = Math.round(w * dpr); mark.height = Math.round(h * dpr); }
        mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        mctx.clearRect(0, 0, w, h);
        // axes
        mctx.strokeStyle = 'rgba(255,255,255,.12)'; mctx.lineWidth = 1;
        const o = toScreen([0, 0]);
        mctx.beginPath(); mctx.moveTo(0, o[1]); mctx.lineTo(w, o[1]); mctx.moveTo(o[0], 0); mctx.lineTo(o[0], h); mctx.stroke();
        const s = toScreen(seed);
        if (revealed && mode !== 'editor') {
            const t = toScreen(cur().c);
            mctx.strokeStyle = 'rgba(255,207,134,.8)'; mctx.setLineDash([4, 4]);
            mctx.beginPath(); mctx.moveTo(s[0], s[1]); mctx.lineTo(t[0], t[1]); mctx.stroke(); mctx.setLineDash([]);
            mctx.strokeStyle = '#ffcf86'; mctx.lineWidth = 2.5;
            mctx.beginPath(); mctx.arc(t[0], t[1], 9, 0, Math.PI * 2); mctx.stroke();
            mctx.fillStyle = '#ffcf86'; mctx.font = '600 12px Outfit, sans-serif';
            mctx.fillText('target', t[0] + 12, t[1] - 8);
        }
        const g = mctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], 18);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,111,216,.9)'); g.addColorStop(1, 'rgba(255,111,216,0)');
        mctx.fillStyle = g;
        mctx.beginPath(); mctx.arc(s[0], s[1], 18, 0, Math.PI * 2); mctx.fill();
        mctx.strokeStyle = '#fff'; mctx.lineWidth = 1.5;
        mctx.beginPath(); mctx.arc(s[0], s[1], 6, 0, Math.PI * 2); mctx.stroke();
    }
    window.addEventListener('resize', drawAll);

    // ---------- Input ----------
    let dragging = false;
    const setSeedFromEvent = (e) => {
        const r = mark.getBoundingClientRect();
        seed = toPlane(e.clientX - r.left, e.clientY - r.top);
        $('map-hint').hidden = true;
        drawAll();
    };
    mark.addEventListener('pointerdown', (e) => {
        if (revealed && mode !== 'practice' && mode !== 'editor') return;
        if (revealed && mode === 'practice') return;
        dragging = true; mark.setPointerCapture(e.pointerId); setSeedFromEvent(e);
    });
    mark.addEventListener('pointermove', (e) => { if (dragging) setSeedFromEvent(e); });
    const stop = () => { dragging = false; };
    mark.addEventListener('pointerup', stop);
    mark.addEventListener('pointercancel', stop);
    $('cv-map').addEventListener('keydown', (e) => {
        if (revealed && mode !== 'editor') return;
        const st = view.scale * 0.01;
        const k = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] }[e.key];
        if (!k) return;
        e.preventDefault();
        seed = [seed[0] + k[0], seed[1] + k[1]];
        drawAll();
    });
    $('zin').addEventListener('click', () => { view = { center: seed.slice(), scale: Math.max(0.004, view.scale / 3) }; drawAll(); });
    $('zout').addEventListener('click', () => {
        const base = MAPVIEW[cur().p];
        const sc = Math.min(base.scale, view.scale * 3);
        view = sc >= base.scale ? { ...base } : { center: view.center, scale: sc };
        drawAll();
    });
    $('zreset').addEventListener('click', () => { view = { ...MAPVIEW[cur().p] }; drawAll(); });
    $('diff').addEventListener('change', drawAll);

    // ---------- Planting ----------
    const grade = (s) => (s >= 95 ? 'g' : s >= 85 ? 'y' : s >= 70 ? 'o' : 'r');
    const EMOJI = { g: '🟩', y: '🟨', o: '🟧', r: '🟥' };
    function showBadge(score) {
        const b = $('badge');
        b.innerHTML = `<b>${score}</b><small>${score >= 98 ? 'perfect bloom' : score >= 95 ? 'beautiful' : score >= 85 ? 'very close' : score >= 70 ? 'getting there' : 'a different flower'}</small>`;
        b.hidden = false;
    }
    $('plant-btn').addEventListener('click', () => {
        if (revealed || mode === 'editor') return;
        const score = similarity(targetField, field(seed, cur().p));
        results[idx] = { score, g: round4(seed) };
        revealed = true;
        if (score >= 98) { S.data.perfect++; S.save(); }
        if (recorded()) { S.data.progress[progressKey()] = results.slice(); S.save(); }
        showBadge(score);
        $('plant-btn').disabled = true;
        dots();
        drawAll();
        if (mode === 'practice') {
            practiceCount++; S.data.practice++; S.save();
            $('next-btn').textContent = 'Another one →';
            $('next-btn').hidden = false;
            return;
        }
        if (idx < rounds.length - 1) { $('next-btn').textContent = 'Next pattern →'; $('next-btn').hidden = false; }
        else setTimeout(() => finish(true), 900);
    });
    $('next-btn').addEventListener('click', () => {
        if (mode === 'practice') { rounds = [randomRound()]; idx = 0; results = []; return setupRound(); }
        idx++;
        setupRound();
    });

    // ---------- Finish ----------
    const TOTAL_B = [285, 270, 250, 225, 200, 150, 0];
    const TOTAL_L = ['285+', '270+', '250+', '225+', '200+', '150+', 'under 150'];
    const totalBucket = (t) => TOTAL_B.findIndex((b) => t >= b);
    async function finish(fresh) {
        const panel = $('end-panel');
        panel.hidden = false;
        const total = results.reduce((s, r) => s + r.score, 0);
        const max = rounds.length * 100;
        $('end-title').textContent = total >= max * 0.95 ? 'Transcendent.' : total >= max * 0.85 ? 'Beautiful.' : total >= max * 0.7 ? 'Blooming nicely.' : 'Every flower is different.';
        $('end-score').textContent = `${total} / ${max}`;
        $('end-rows').innerHTML = results.map((r) => `<span>${EMOJI[grade(r.score)]} ${r.score}</span>`).join('');
        if (fresh) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        if (mode === 'custom') { $('end-world').textContent = 'Make your own in “Create” and send it back!'; $('world-bars').innerHTML = ''; return; }
        if (mode === 'daily' && day === TODAY && fresh) { if (Kit.recordDaily(S.data.stats, day, { score: total, won: true })) S.save(); }
        if (mode === 'hard' && fresh) { S.data.hard[day] = total; S.save(); }
        const g = mode === 'hard' ? `${GAME}-hard` : GAME;
        const b = totalBucket(total);
        if (fresh && (mode === 'daily' || mode === 'hard') && day === TODAY) await Kit.world.submit(g, day, b);
        const counts = await Kit.world.fetch(g, day, TOTAL_B.length);
        if (!counts) { $('end-world').textContent = 'Worldwide results are unavailable right now.'; $('world-bars').innerHTML = ''; return; }
        const n = counts.reduce((a, c) => a + c, 0);
        $('end-world').textContent = n ? `${n} gardener${n === 1 ? '' : 's'} today · you beat about ${Kit.world.percentile(counts, b)}% of them` : 'You’re the first gardener today!';
        Kit.bars($('world-bars'), TOTAL_L, counts, b, { percent: true });
    }
    $('share-btn').addEventListener('click', () => {
        const total = results.reduce((s, r) => s + r.score, 0);
        if (mode === 'custom') return Kit.share(`I grew your Mandala at ${results[0].score}% 🌸\n${location.href}`);
        const label = mode === 'hard' ? `Mandala Hard #${day}` : mode === 'archive-day' ? `Mandala #${day} (archive)` : `Mandala #${day}`;
        const flowers = results.map((r) => (r.score >= 98 ? '🌸' : r.score >= 95 ? '🌼' : r.score >= 85 ? '🌱' : '🍂')).join('');
        Kit.share(`${label} ✦ ${total}/300\n${results.map((r) => EMOJI[grade(r.score)]).join('')} ${flowers}\n${location.origin}${location.pathname}`);
    });
    $('practice-btn').addEventListener('click', () => start('practice'));

    // ---------- Editor ----------
    PALETTES.forEach((p, i) => $('ed-pal').add(new Option(p.name, i)));
    $('ed-pow').addEventListener('change', () => { seed = [MAPVIEW[+$('ed-pow').value].center[0] + 0.3, 0.4]; start('editor'); });
    $('ed-pal').addEventListener('change', () => { cur().pal = +$('ed-pal').value; drawAll(); });
    function editorLevel() { return { c: round4(seed), p: +$('ed-pow').value, pal: +$('ed-pal').value }; }
    $('ed-try').addEventListener('click', () => {
        history.replaceState(null, '', '?level=' + Kit.encodeLevel(editorLevel()));
        start('custom');
    });
    $('ed-share').addEventListener('click', async () => {
        const lv = editorLevel();
        const name = prompt('Name your pattern (optional):', '') || '';
        if (name) lv.n = name.slice(0, 24);
        const url = Kit.levelUrl(lv);
        try { await navigator.clipboard.writeText(url); Kit.toast('Link copied! Send it to a friend.'); } catch { prompt('Copy this link:', url); }
    });

    // ---------- Archive ----------
    function renderArchive() {
        const list = $('archive-list');
        list.innerHTML = '';
        $('archive-panel').hidden = false;
        for (let d = TODAY; d >= Math.max(1, TODAY - 59); d--) {
            const b = document.createElement('button');
            const prog = S.data.progress[`daily-${d}`];
            const fin = prog && prog.length >= 3;
            if (fin) b.classList.add('done');
            b.innerHTML = `<b>#${d}</b>${Kit.fmtDate(d)}${fin ? `<br>${prog.reduce((s, r) => s + r.score, 0)}/300` : ''}`;
            b.addEventListener('click', () => start(d === TODAY ? 'daily' : 'archive-day', d));
            list.appendChild(b);
        }
        if (TODAY < 3) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Mandala is brand new: past days pile up here, one per day.'; list.appendChild(p); }
    }

    // ---------- Stats ----------
    function renderStats() {
        const s = S.data.stats;
        const days = Object.values(s.history);
        $('st-played').textContent = s.played;
        $('st-avg').textContent = days.length ? Math.round(days.reduce((a, d) => a + d.score, 0) / days.length) : '-';
        $('st-streak').textContent = s.streak;
        $('st-max').textContent = s.maxStreak;
        $('st-perfect').textContent = S.data.perfect;
        $('st-practice').textContent = S.data.practice;
        const counts = TOTAL_B.map(() => 0);
        days.forEach((d) => counts[totalBucket(d.score)]++);
        Kit.bars($('st-bars'), TOTAL_L, counts, s.history[TODAY] ? totalBucket(s.history[TODAY].score) : -1);
    }
    $('stats-btn').addEventListener('click', () => { renderStats(); $('stats-modal').showModal(); });
    $('help-btn').addEventListener('click', () => $('help-modal').showModal());
    document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => start(b.dataset.mode)));
    Kit.countdown($('countdown'));

    // ---------- Boot ----------
    if (Kit.params().get('level')) start('custom'); else start('daily');
    if (!S.data.seenHelp) { S.data.seenHelp = true; S.save(); setTimeout(() => $('help-modal').showModal(), 400); }
    window.__mandala = {
        state: () => ({ mode, idx, rounds, results, seed, revealed }),
        setSeed: (c) => { seed = c.slice(); drawAll(); },
        plant: () => $('plant-btn').click(), similarity, field, buildRound
    };
})();
