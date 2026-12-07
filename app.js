/* صلاتي — prayer times, daily deeds, mushaf. All data stays in localStorage. */
(function () {
    'use strict';

    var DAYS_KEY = 'slh.days.v1';
    var UI_KEY = 'slh.ui.v1';

    var NAMES = {
        fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر',
        maghrib: 'المغرب', isha: 'العشاء', qiyam: 'قيام الليل', sadaqa: 'صدقة'
    };
    var ORDER = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    var EXTRA = ['qiyam', 'sadaqa'];
    var LIST = ORDER.concat(EXTRA);

    var BISM = '';
    var FS_STEPS = [21, 24, 27, 30, 34, 38, 43];

    function ar(v) { return String(v); }
    function p2(n) { return (n < 10 ? '0' : '') + n; }

    function load(k, d) {
        try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
    }
    function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

    var days = load(DAYS_KEY, {});
    var ui = load(UI_KEY, {});

    /* ---------------- dates ---------------- */
    var fmtFull = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' });
    function cairoDate() { return fmtFull.format(new Date()); }
    function dayKey(ts) { return Prayer.key(ts == null ? Date.now() : ts); }
    function addDays(key, delta) {
        var p = key.split('-').map(Number);
        var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]) + delta * 86400000);
        return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
    }
    function dow(key) {
        var p = key.split('-').map(Number);
        return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
    }
    function weekStart(key) {
        return addDays(key, -((dow(key) + 1) % 7));
    }

    /* ---------------- state ---------------- */
    function dayObj(k) { return days[k] || {}; }
    function count(k) {
        var d = dayObj(k), n = 0;
        for (var i = 0; i < LIST.length; i++) if (d[LIST[i]]) n++;
        return n;
    }
    function fardAll(k) {
        var d = dayObj(k);
        for (var i = 0; i < ORDER.length; i++) if (!d[ORDER[i]]) return false;
        return true;
    }
    function toggle(item) {
        var k = dayKey();
        var d = days[k] || (days[k] = {});
        if (d[item]) delete d[item]; else d[item] = 1;
        if (!Object.keys(d).length) delete days[k];
        save(DAYS_KEY, days);
    }
    function streak() {
        var k = dayKey();
        var n = 0;
        if (!fardAll(k)) k = addDays(k, -1);
        while (fardAll(k)) { n++; k = addDays(k, -1); }
        return n;
    }

    /* ---------------- helpers ---------------- */
    function dur(ms) {
        var s = Math.max(0, Math.floor(ms / 1000));
        var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
        return ar(h > 0 ? h + ':' + p2(m) + ':' + p2(sec) : p2(m) + ':' + p2(sec));
    }

    function timeHTML(ts) {
        var x = Prayer.hhmm12(ts);
        return '<span class="t">' + x.t + '</span><span class="ap">' + x.ap + '</span>';
    }

    function adhanDue(now) {
        var t = Prayer.timesFor(now);
        for (var i = ORDER.length - 1; i >= 0; i--) {
            var at = t[ORDER[i]];
            if (now >= at && now - at < 25 * 60000) return { k: ORDER[i], at: at };
        }
        return null;
    }

    var audio = document.getElementById('adhan');
    var playing = false;
    function playAdhan() {
        try {
            audio.currentTime = 0;
            var p = audio.play();
            if (p && p.catch) p.catch(function () {});
        } catch (e) {}
    }
    if (audio) {
        audio.addEventListener('play', function () { playing = true; paintAdhanBtn(); });
        audio.addEventListener('pause', function () { playing = false; paintAdhanBtn(); });
        audio.addEventListener('ended', function () { playing = false; paintAdhanBtn(); });
    }
    function paintAdhanBtn() {
        var b = document.querySelector('[data-act="adhan"][data-main]');
        if (b) b.textContent = playing ? 'إيقاف' : 'أذان';
    }

    /* ---------------- quran data ---------------- */
    var SURAHS = null, QV = null, qLoading = false;

    function parseQuran() {
        if (SURAHS) return;
        SURAHS = window.QURAN_SURAHS;
        BISM = '';
        var lines = window.QURAN_RAW.split('\n');
        QV = {};
        for (var i = 0; i < lines.length; i++) {
            var m = /^(\d+)\|(\d+)\|(.+)$/.exec(lines[i]);
            if (!m) continue;
            var s = +m[1];
            (QV[s] || (QV[s] = []))[+m[2] - 1] = m[3];
        }
        BISM = QV[1][0];
    }
    function ensureQuran(cb) {
        if (window.QURAN_RAW) { parseQuran(); cb(); return; }
        if (qLoading) { setTimeout(function () { ensureQuran(cb); }, 120); return; }
        qLoading = true;
        var el = document.createElement('script');
        el.src = 'quran.js';
        el.onload = function () { parseQuran(); qLoading = false; cb(); };
        el.onerror = function () { qLoading = false; cb(); };
        document.head.appendChild(el);
    }

    /* ---------------- views ---------------- */
    var app = document.getElementById('app');
    var state = { tab: 'prayer', surah: null, jump: 0, fs: typeof ui.fs === 'number' ? ui.fs : 1, aseg: 'morning' };
    var renderedNext = '';
    var renderedDay = '';

    function top(title, sub) {
        var hj = window.FEAT ? FEAT.hijri() : '';
        return '<div class="top"><div class="brand">' + title + '</div><div class="date">' + (sub || '') +
            (hj ? '<i class="hij">' + hj + '</i>' : '') + '</div></div>';
    }

    function prayerHTML() {
        var now = Date.now();
        var t = Prayer.timesFor(now);
        var k = dayKey(now);
        var nx = Prayer.next(now);
        renderedNext = nx.name + '|' + nx.at;
        renderedDay = k;

        var due = adhanDue(now);
        var prompt = '';
        if (due && ui.adhanSeen !== k + '|' + due.k) {
            prompt = '<div class="card prompt"><div class="pt-t">أذان ' + NAMES[due.k] + '</div>' +
                '<div class="pt-b"><button class="pill solid" data-act="adhan">تشغيل</button>' +
                '<button class="pill" data-act="dismiss">إغلاق</button></div></div>';
        }

        var h = top('صلاتي', cairoDate());
        h += prompt;
        h += '<div class="card stripc">' + FEAT.strip(t, now) + '</div>';
        h += '<div class="card nextcard">' +
            '<div class="nx-top"><span class="nx-lbl">الصلاة القادمة</span>' +
            '<button class="btn-adhan" data-act="adhan" data-main="1">' + (playing ? 'إيقاف' : 'أذان') + '</button></div>' +
            '<div class="nx-row"><div class="nx-name">' + NAMES[nx.name] + '</div>' +
            '<div class="nx-time">' + timeHTML(nx.at) + '</div></div>' +
            '<div class="nx-cd" id="cd"><i>باقي</i>' + dur(nx.at - now) + '</div>' +
            '</div>';
        h += checksHTML(k);
        return h;
    }

    function checksHTML(k) {
        var d = dayObj(k);
        var rows = '';
        for (var i = 0; i < LIST.length; i++) {
            var key = LIST[i], on = !!d[key];
            rows += '<div class="chk-row' + (on ? ' done' : '') + '">' +
                '<div class="chk-name">' + NAMES[key] + '</div>' +
                '<button class="chk' + (on ? ' on' : '') + '" data-act="chk" data-k="' + key + '" aria-label="' + NAMES[key] + '"></button></div>';
        }
        return '<div class="card"><div class="card-hd">اليوم <span>' + ar(count(k)) + '/' + ar(7) + '</span></div>' + rows + '</div>';
    }

    function quranHTML() {
        var h = top('القرآن', ar(114) + ' سورة');
        if (!SURAHS) return h + '<div class="empty">…</div>';
        if (ui.last && ui.last.s) {
            h += '<button class="resume" data-act="resume"><span class="rs">متابعة · ' + SURAHS[ui.last.s - 1].name + ' ' + ar(ui.last.a || 1) + '</span><span>›</span></button>';
        }
        var rows = '';
        for (var i = 0; i < SURAHS.length; i++) {
            var s = SURAHS[i];
            rows += '<button class="srow" data-act="surah" data-s="' + s.n + '">' +
                '<span class="snum">' + ar(s.n) + '</span>' +
                '<span class="sname">' + s.name + '</span>' +
                '<span class="sayat">' + ar(s.ayat) + '</span></button>';
        }
        return h + '<div class="card">' + rows + '</div>';
    }

    function readerHTML() {
        var n = state.surah;
        var su = SURAHS[n - 1];
        var verses = QV[n] || [];
        var showBism = n !== 1 && n !== 9;
        var h = '<div class="rhead">' +
            '<button class="rback" data-act="back">›</button>' +
            '<div class="rtitle">' + su.name + '</div>' +
            '<div class="fsz"><button data-act="fs" data-d="-1">أ−</button><button data-act="fs" data-d="1">أ+</button></div>' +
            '</div>';
        h += '<div class="qbody" style="--qfs:' + FS_STEPS[state.fs] + 'px">';
        if (showBism) h += '<div class="bism">' + BISM + '</div>';
        h += '<div class="qtext">';
        for (var i = 0; i < verses.length; i++) {
            var txt = verses[i];
            if (i === 0 && showBism && txt.indexOf(BISM) === 0) txt = txt.slice(BISM.length).replace(/^\s+/, '');
            h += '<span class="ay" data-act="ay" data-a="' + (i + 1) + '" id="ay' + (i + 1) + '">' + txt +
                '<span class="anum">' + ar(i + 1) + '</span> </span>';
        }
        h += '</div></div>';
        return h;
    }

    function progressHTML() {
        var k = dayKey();
        var p = k.split('-').map(Number);
        var elapsed = p[2];

        var st = streak();

        var ws = weekStart(k);
        var wdNames = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'];
        var cells = '', wTotal = 0, wDays = 0;
        for (var i = 0; i < 7; i++) {
            var dk = addDays(ws, i);
            var c = count(dk);
            var future = dk > k;
            if (!future) { wTotal += c; wDays++; }
            var cls = 'wc' + (future ? '' : (c >= 7 ? ' full' : (c > 0 ? ' part' : '')));
            cells += '<div><div class="wd">' + wdNames[i] + '</div><div class="' + cls + '">' + (future ? '' : ar(c)) + '</div></div>';
        }

        var mRows = '';
        for (var j = 0; j < LIST.length; j++) {
            var key = LIST[j], n = 0;
            for (var dd = 1; dd <= elapsed; dd++) {
                var dk2 = p[0] + '-' + p[1] + '-' + p2(dd);
                if (dayObj(dk2)[key]) n++;
            }
            var pct = elapsed ? Math.round(n / elapsed * 100) : 0;
            mRows += '<div class="mrow"><div class="mtop"><span>' + NAMES[key] + '</span><b>' + ar(n) + ' / ' + ar(elapsed) + '</b></div>' +
                '<div class="bar"><i style="width:' + pct + '%"></i></div></div>';
        }

        var h = top('التقدم', cairoDate());
        h += '<div class="card streakcard"><div><div class="big">' + ar(st) + '</div><div class="big-lbl">يوم متتالي</div></div>' +
            '<div class="today-pill">' + ar(count(k)) + '/' + ar(7) + '</div></div>';
        h += '<div class="card"><div class="card-hd">هذا الأسبوع <span>' + ar(wTotal) + '/' + ar(wDays * 7) + '</span></div><div class="week">' + cells + '</div></div>';
        h += '<div class="card"><div class="card-hd">هذا الشهر <span>' + ar(elapsed) + ' يوم</span></div>' + mRows + '</div>';
        return h;
    }

    function tabbarHTML() {
        var t = state.surah ? 'quran' : state.tab;
        function cls(n) { return 'tab' + (t === n ? ' on' : ''); }
        return '<nav class="tabbar">' +
            '<button class="' + cls('prayer') + '" data-act="tab" data-tab="prayer">' +
            '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/></svg><span>الصلاة</span></button>' +
            '<button class="' + cls('adhkar') + '" data-act="tab" data-tab="adhkar">' +
            '<svg viewBox="0 0 24 24"><circle cx="12" cy="4.6" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.2" cy="8.2" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.2" cy="15.8" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="19.4" r="1.5" fill="currentColor" stroke="none"/><circle cx="5.8" cy="15.8" r="1.5" fill="currentColor" stroke="none"/><circle cx="5.8" cy="8.2" r="1.5" fill="currentColor" stroke="none"/></svg><span>الأذكار</span></button>' +
            '<button class="' + cls('quran') + '" data-act="tab" data-tab="quran">' +
            '<svg viewBox="0 0 24 24"><path d="M12 6.6C10.4 5 8.4 4.4 5 4.4v13.2c3.4 0 5.4.6 7 2.2 1.6-1.6 3.6-2.2 7-2.2V4.4c-3.4 0-5.4.6-7 2.2z"/><path d="M12 6.6v13.2"/></svg><span>القرآن</span></button>' +
            '<button class="' + cls('qibla') + '" data-act="tab" data-tab="qibla">' +
            '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.4 5.6-5.6 2.4 2.4-5.6z"/></svg><span>القبلة</span></button>' +
            '<button class="' + cls('zakat') + '" data-act="tab" data-tab="zakat">' +
            '<svg viewBox="0 0 24 24"><rect x="3.2" y="6.4" width="17.6" height="11.6" rx="3"/><path d="M15.6 12.2h3"/><path d="M3.2 9.6h17.6"/></svg><span>الزكاة</span></button>' +
            '<button class="' + cls('progress') + '" data-act="tab" data-tab="progress">' +
            '<svg viewBox="0 0 24 24"><path d="M5 20V11M12 20V4M19 20v-6"/></svg><span>التقدم</span></button>' +
            '</nav>';
    }

    function render(keep, seg) {
        if (seg) state.aseg = seg;
        if (state.surah && SURAHS) {
            FEAT.stopQibla();
            app.innerHTML = '<div class="page rpage">' + readerHTML() + '</div>' + tabbarHTML();
            if (state.jump > 1) {
                var el = document.getElementById('ay' + state.jump);
                if (el) {
                    var y = el.getBoundingClientRect().top + window.pageYOffset - 80;
                    window.scrollTo(0, Math.max(0, y));
                    suppressSaveUntil = Date.now() + 1200;
                }
            } else {
                window.scrollTo(0, 0);
            }
            state.jump = 0;
            return;
        }
        var y = keep ? window.pageYOffset : 0;
        var body;
        if (state.tab === 'prayer') body = prayerHTML();
        else if (state.tab === 'quran') body = quranHTML();
        else if (state.tab === 'adhkar') body = top('الأذكار', cairoDate()) + FEAT.adhkarView(state.aseg);
        else if (state.tab === 'qibla') body = top('القبلة', cairoDate()) + FEAT.qiblaView();
        else if (state.tab === 'zakat') body = top('الزكاة', cairoDate()) + FEAT.zakatView();
        else body = progressHTML();
        app.innerHTML = '<div class="page">' + body + '</div>' + tabbarHTML();
        if (state.tab === 'qibla') FEAT.autoStart();
        else FEAT.stopQibla();
        if (keep) window.scrollTo(0, y); else window.scrollTo(0, 0);
    }

    /* ---------------- actions ---------------- */
    document.addEventListener('click', function (e) {
        var el = e.target.closest ? e.target.closest('[data-act]') : null;
        if (!el) return;
        var act = el.getAttribute('data-act');

        if (act === 'tab') {
            var tab = el.getAttribute('data-tab');
            state.surah = null;
            state.tab = tab;
            if (tab === 'quran' && !SURAHS) {
                render();
                ensureQuran(function () { if (state.tab === 'quran' && !state.surah) render(); });
                return;
            }
            render();
        } else if (act === 'chk') {
            toggle(el.getAttribute('data-k'));
            render();
        } else if (act === 'adhan') {
            if (playing) { try { audio.pause(); } catch (err) {} }
            else playAdhan();
            if (adhanDue(Date.now())) {
                var due = adhanDue(Date.now());
                ui.adhanSeen = dayKey() + '|' + due.k;
                save(UI_KEY, ui);
            }
            paintAdhanBtn();
        } else if (act === 'dismiss') {
            var d2 = adhanDue(Date.now());
            if (d2) { ui.adhanSeen = dayKey() + '|' + d2.k; save(UI_KEY, ui); }
            render();
        } else if (act === 'surah') {
            ensureQuran(function () {
                var n = +el.getAttribute('data-s');
                state.surah = n;
                state.jump = (ui.last && ui.last.s === n) ? (ui.last.a || 1) : 1;
                render();
            });
        } else if (act === 'resume') {
            ensureQuran(function () {
                if (!ui.last) return;
                state.surah = ui.last.s;
                state.jump = ui.last.a || 1;
                render();
            });
        } else if (act === 'back') {
            state.surah = null;
            state.tab = 'quran';
            render();
        } else if (act === 'fs') {
            var d = +el.getAttribute('data-d');
            state.fs = Math.max(0, Math.min(FS_STEPS.length - 1, state.fs + d));
            ui.fs = state.fs;
            save(UI_KEY, ui);
            var body = document.querySelector('.qbody');
            if (body) body.style.setProperty('--qfs', FS_STEPS[state.fs] + 'px');
        } else if (window.FEAT && FEAT.action(act, el)) {
            return;
        } else if (act === 'ay') {
            var a = +el.getAttribute('data-a');
            var marks = document.querySelectorAll('.ay.mark');
            for (var i = 0; i < marks.length; i++) marks[i].classList.remove('mark');
            el.classList.add('mark');
            ui.last = { s: state.surah, a: a };
            save(UI_KEY, ui);
        }
    });

    /* ---------------- scroll position ---------------- */
    var scrollTimer = null;
    var suppressSaveUntil = 0;
    window.addEventListener('scroll', function () {
        if (!state.surah || Date.now() < suppressSaveUntil) return;
        if (scrollTimer) return;
        scrollTimer = setTimeout(function () {
            scrollTimer = null;
            var els = document.querySelectorAll('.ay');
            if (!els.length) return;
            var a = 1;
            for (var i = 0; i < els.length; i++) {
                if (els[i].getBoundingClientRect().bottom > 90) { a = +els[i].getAttribute('data-a'); break; }
            }
            if (!ui.last || ui.last.s !== state.surah || ui.last.a !== a) {
                ui.last = { s: state.surah, a: a };
                save(UI_KEY, ui);
            }
        }, 500);
    }, { passive: true });

    /* ---------------- clock ---------------- */
    setInterval(function () {
        if (state.tab !== 'prayer' || state.surah) return;
        var now = Date.now();
        var nx = Prayer.next(now);
        if (dayKey(now) !== renderedDay || nx.name + '|' + nx.at !== renderedNext) {
            render();
            return;
        }
        var cd = document.getElementById('cd');
        if (cd) cd.innerHTML = '<i>باقي</i>' + dur(nx.at - now);
        var due = adhanDue(now);
        var hasPrompt = !!document.querySelector('.prompt');
        if (due && !hasPrompt && ui.adhanSeen !== dayKey(now) + '|' + due.k) render();
    }, 1000);

    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) render();
    });

    FEAT.init({ render: render });
    render();

    if (state.tab === 'prayer') {
        var dueNow = adhanDue(Date.now());
        if (dueNow && ui.adhanSeen !== dayKey() + '|' + dueNow.k) playAdhan();
    }
})();
