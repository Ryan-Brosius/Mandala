/* ==========================================================================
   Ryan's daily-game kit (shared by every game; copied into each repo).
   - daily numbering + seeded random
   - local stats, streaks, share text, countdown, toasts
   - shareable levels in the URL
   - anonymous worldwide counters (Abacus today, own Worker later)
   - light AdSense slots driven by /webgames/site-config.js
   No personal data is ever sent: only anonymous +1 counters.
   ========================================================================== */
(function () {
    'use strict';

    const DEFAULT_CONFIG = {
        adsenseClient: '',
        adSlots: {},
        statsBackend: { type: 'abacus', base: 'https://abacus.jasoncameron.dev', namespace: 'ryanbrosius.com' }
    };
    const IS_DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    const cfg = () => {
        const c = Object.assign({}, DEFAULT_CONFIG, window.SITE_CONFIG || {});
        // Local testing never touches the real worldwide counters
        if (IS_DEV && c.statsBackend && c.statsBackend.type === 'abacus') c.statsBackend = Object.assign({}, c.statsBackend, { namespace: c.statsBackend.namespace + '-dev' });
        return c;
    };

    // ---------- Days ----------
    const EPOCH = new Date(2026, 11, 3);        // shared puzzle #1 date (3 Dec 2026)
    const DAY_MS = 864e5;
    const midnight = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const today = () => Math.round((midnight() - EPOCH) / DAY_MS) + 1;
    const dateOf = (day) => new Date(EPOCH.getTime() + (day - 1) * DAY_MS);
    const fmtDate = (day) => dateOf(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

    // ---------- Random ----------
    function hash(str) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }
    function rng(seed) {
        let a = typeof seed === 'string' ? hash(seed) : seed >>> 0;
        const r = () => {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
        r.pick = (arr) => arr[Math.floor(r() * arr.length)];
        r.range = (lo, hi) => lo + r() * (hi - lo);
        return r;
    }

    // ---------- Storage ----------
    function store(key, defaults) {
        let data;
        try { data = JSON.parse(localStorage.getItem(key)); } catch { data = null; }
        if (!data || typeof data !== 'object') data = {};
        for (const k in defaults) if (!(k in data)) data[k] = JSON.parse(JSON.stringify(defaults[k]));
        return {
            data,
            save() { try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* full or off */ } }
        };
    }

    /* Standard stats block used by every game:
       { played, wins, streak, maxStreak, lastWinDay, history: {day: {score, won, label}} } */
    const statsDefaults = () => ({ played: 0, wins: 0, streak: 0, maxStreak: 0, lastWinDay: null, history: {} });
    function fixStreak(stats) {
        if (stats.lastWinDay !== null && stats.lastWinDay < today() - 1) stats.streak = 0;
    }
    function recordDaily(stats, day, result) {
        if (stats.history[day]) return false;               // first result of the day counts
        stats.history[day] = result;
        stats.played++;
        if (result.won) {
            stats.wins++;
            if (day === today()) {
                stats.streak = stats.lastWinDay === day - 1 ? stats.streak + 1 : 1;
                stats.lastWinDay = day;
                stats.maxStreak = Math.max(stats.maxStreak, stats.streak);
            }
        } else if (day === today()) stats.streak = 0;
        return true;
    }

    // ---------- UI helpers ----------
    function toast(msg, ms = 2200) {
        let t = document.getElementById('kit-toast');
        if (!t) {
            t = document.createElement('div');
            t.id = 'kit-toast';
            t.className = 'kit-toast';
            t.setAttribute('role', 'status');
            document.body.appendChild(t);
        }
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => t.classList.remove('show'), ms);
    }
    async function share(text) {
        try {
            if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return; }
            await navigator.clipboard.writeText(text);
            toast('Copied to clipboard!');
        } catch { toast('Could not copy. Try again.'); }
    }
    function countdown(el) {
        const tick = () => {
            const now = new Date();
            const diff = midnight(new Date(now.getTime() + DAY_MS)) - now;
            el.textContent = [Math.floor(diff / 3.6e6), Math.floor((diff % 3.6e6) / 6e4), Math.floor((diff % 6e4) / 1000)]
                .map((x) => String(x).padStart(2, '0')).join(':');
        };
        tick();
        return setInterval(tick, 1000);
    }
    /* Bars: labels[], counts[], highlight index (or -1) */
    function bars(el, labels, counts, highlight = -1, opts = {}) {
        el.innerHTML = '';
        const total = counts.reduce((a, b) => a + b, 0);
        const max = Math.max(1, ...counts);
        labels.forEach((lab, i) => {
            const row = document.createElement('div');
            row.className = 'kit-bar-row';
            const k = document.createElement('span');
            k.className = 'kit-bar-key';
            k.textContent = lab;
            const b = document.createElement('div');
            b.className = 'kit-bar' + (i === highlight ? ' hl' : '');
            b.style.width = Math.max(6, (counts[i] / max) * 100) + '%';
            b.textContent = opts.percent && total ? Math.round((counts[i] / total) * 100) + '%' : counts[i];
            row.append(k, b);
            el.appendChild(row);
        });
    }
    function wireDialogs() {
        document.querySelectorAll('dialog').forEach((d) => {
            if (d._kit) return;
            d._kit = true;
            d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
        });
    }

    // ---------- Shareable levels ----------
    function encodeLevel(obj) {
        const json = JSON.stringify(obj);
        const b64 = btoa(unescape(encodeURIComponent(json)));
        return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function decodeLevel(str) {
        try {
            const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
            return JSON.parse(decodeURIComponent(escape(atob(b64))));
        } catch { return null; }
    }
    function levelUrl(obj) {
        const u = new URL(location.href);
        u.search = '';
        u.hash = '';
        u.searchParams.set('level', encodeLevel(obj));
        return u.toString();
    }
    const params = () => new URLSearchParams(location.search);

    // ---------- Worldwide counters (anonymous) ----------
    const KEY_OK = /^[A-Za-z0-9_.-]{3,64}$/;
    const counter = {
        _url(op, key) {
            const b = cfg().statsBackend;
            if (!b || !b.base) return null;
            if (b.type === 'worker') return `${b.base.replace(/\/$/, '')}/${op}/${encodeURIComponent(key)}`;
            return `${b.base.replace(/\/$/, '')}/${op}/${encodeURIComponent(b.namespace)}/${encodeURIComponent(key)}`;
        },
        async hit(key) {
            if (!KEY_OK.test(key)) return null;
            const url = this._url('hit', key);
            if (!url) return null;
            try {
                const r = await fetch(url, { method: cfg().statsBackend.type === 'worker' ? 'POST' : 'GET', cache: 'no-store' });
                if (!r.ok) return null;
                return (await r.json()).value ?? null;
            } catch { return null; }
        },
        async get(key) {
            if (!KEY_OK.test(key)) return 0;
            const url = this._url('get', key);
            if (!url) return null;
            try {
                const r = await fetch(url, { cache: 'no-store' });
                if (r.status === 404) return 0;
                if (!r.ok) return null;
                return (await r.json()).value ?? 0;
            } catch { return null; }
        },
        /* Fetch many keys, a few at a time (keeps under public rate limits) */
        async getMany(keys) {
            const out = [];
            for (let i = 0; i < keys.length; i += 6) {
                const chunk = await Promise.all(keys.slice(i, i + 6).map((k) => this.get(k)));
                out.push(...chunk);
            }
            return out;
        }
    };

    /* One anonymous "visit" per browser per day per game */
    function visit(game) {
        const k = `kit-visit:${game}`;
        const d = String(today());
        if (localStorage.getItem(k) === d) return;
        localStorage.setItem(k, d);
        counter.hit(`${game}-visits`);
    }

    /* Worldwide daily results: one anonymous +1 into a result bucket */
    const world = {
        key: (game, day, bucket) => `${game}-d${day}-b${bucket}`,
        async submit(game, day, bucket) {
            const flag = `kit-world:${game}:${day}`;
            if (localStorage.getItem(flag)) return;
            localStorage.setItem(flag, '1');
            await counter.hit(this.key(game, day, bucket));
        },
        async fetch(game, day, nBuckets) {
            const keys = Array.from({ length: nBuckets }, (_, b) => this.key(game, day, b));
            const vals = await counter.getMany(keys);
            if (vals.every((v) => v === null)) return null;
            return vals.map((v) => v || 0);
        },
        /* "better than X% of players" given your bucket (lower bucket = better) */
        percentile(counts, bucket) {
            const total = counts.reduce((a, b) => a + b, 0);
            if (!total) return null;
            const worse = counts.slice(bucket + 1).reduce((a, b) => a + b, 0);
            const same = counts[bucket] || 0;
            return Math.round(((worse + same / 2) / total) * 100);
        }
    };

    // ---------- Ads (light: only fills .ad-slot elements; nothing if not configured) ----------
    function ads() {
        const c = cfg();
        if (!c.adsenseClient) return;
        const slots = document.querySelectorAll('.ad-slot[data-slot]');
        if (!slots.length) return;
        const s = document.createElement('script');
        s.async = true;
        s.crossOrigin = 'anonymous';
        s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(c.adsenseClient);
        document.head.appendChild(s);
        slots.forEach((el) => {
            const id = (c.adSlots || {})[el.dataset.slot];
            if (!id) return;
            const ins = document.createElement('ins');
            ins.className = 'adsbygoogle';
            ins.style.display = 'block';
            ins.dataset.adClient = c.adsenseClient;
            ins.dataset.adSlot = id;
            ins.dataset.adFormat = 'horizontal';
            ins.dataset.fullWidthResponsive = 'true';
            el.appendChild(ins);
            el.classList.add('on');
            (window.adsbygoogle = window.adsbygoogle || []).push({});
        });
    }

    window.Kit = {
        cfg, EPOCH, today, dateOf, fmtDate, hash, rng, store, statsDefaults, fixStreak, recordDaily,
        toast, share, countdown, bars, wireDialogs, encodeLevel, decodeLevel, levelUrl, params,
        counter, visit, world, ads
    };
    document.addEventListener('DOMContentLoaded', () => { wireDialogs(); ads(); });
})();
