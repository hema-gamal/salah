/* صلاتي — شريط الصلوات، التاريخ الهجري، القبلة، الأذكار، التسبيح */
(function () {
    'use strict';

    var ADH_KEY = 'slh.adhkar.v1';
    var TAS_KEY = 'slh.tasbih.v1';
    var ZK_KEY = 'slh.zakat.v1';
    var QIB_KEY = 'slh.qibla.v1';
    var KAABA = { lat: 21.4225, lng: 39.8262 };
    var D = Math.PI / 180;

    var P5 = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    var PN = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };

    var DHIKR = [
        { k: 'subhan', t: 'سبحان الله' },
        { k: 'hamd', t: 'الحمد لله' },
        { k: 'akbar', t: 'الله أكبر' },
        { k: 'tahlil', t: 'لا إله إلا الله' },
        { k: 'istighfar', t: 'أستغفر الله' },
        { k: 'hawla', t: 'لا حول ولا قوة إلا بالله' }
    ];

    function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
    function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    function ar(v) { return String(v); }
    function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

    var api = { render: function () {} };

    /* ---------------- التاريخ الهجري ---------------- */
    var fmtHij = null;
    try {
        fmtHij = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
            timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric'
        });
    } catch (e) { fmtHij = null; }

    function hijri() {
        if (!fmtHij) return '';
        try { return fmtHij.format(new Date()).replace(/\s*هـ\s*$/, ''); } catch (e) { return ''; }
    }

    /* ---------------- شريط الصلوات ---------------- */
    function strip(t, now) {
        var nx = Prayer.next(now);
        var h = '<div class="strip">';
        for (var i = 0; i < P5.length; i++) {
            var k = P5[i], at = t[k];
            var cls = 'sp';
            if (at <= now) cls += ' past';
            if (k === nx.name && Math.abs(at - nx.at) < 60000) cls += ' next';
            var x = Prayer.hhmm12(at);
            h += '<div class="' + cls + '"><div class="sp-n">' + PN[k] + '</div>' +
                '<div class="sp-t"><span class="t">' + x.t + '</span><span class="ap">' + x.ap + '</span></div></div>';
        }
        h += '</div>';
        var sx = Prayer.hhmm12(t.sunrise), ss = Prayer.hhmm12(t.maghrib - 60000);
        h += '<div class="sunrow">' +
            '<span>الشروق <b class="t">' + sx.t + '</b><i>' + sx.ap + '</i></span>' +
            '<span>الغروب <b class="t">' + ss.t + '</b><i>' + ss.ap + '</i></span></div>';
        return h;
    }

    /* ---------------- القبلة ---------------- */
    function bearing(lat, lng) {
        var f1 = lat * D, f2 = KAABA.lat * D, dl = (KAABA.lng - lng) * D;
        var y = Math.sin(dl), x = Math.cos(f1) * Math.tan(f2) - Math.sin(f1) * Math.cos(dl);
        return (Math.atan2(y, x) / D + 360) % 360;
    }

    var qb = { on: false, h: null, timer: null, abs: false, failed: false, granted: !!load(QIB_KEY, {}).granted };

    function qiblaView() {
        var b = bearing(Prayer.LAT, Prayer.LNG);
        var h = '<div class="qwrap">' +
            '<div class="compass"><div class="lubber"></div>' +
            '<div class="dial" id="dial">' +
            '<span class="cd cn">ش</span><span class="cd ce">ق</span><span class="cd cs">ج</span><span class="cd cw">غ</span>' +
            '<div class="needle" id="needle" style="transform:rotate(' + b.toFixed(1) + 'deg)"><i></i></div>' +
            '</div></div>' +
            '<div class="qbig"><b class="t">' + ar(Math.round(b)) + '\u00b0</b></div>';
        if (qb.on) {
            h += '<div class="qrow"><span id="qhead" class="t">' + (qb.h === null ? '\u2014' : ar(Math.round(qb.h)) + '\u00b0') +
                '</span><span id="qstate" class="qstate"></span></div>';
        } else if (qb.failed) {
            h += '<div class="qrow2">البوصلة غير متاحة</div>';
        } else {
            h += '<button class="pill solid qbtn" data-act="qstart">تشغيل البوصلة</button>';
        }
        h += '</div>';
        return h;
    }

    function onOrient(e) {
        var isAbs = e.type === 'deviceorientationabsolute' || e.absolute === true;
        if (isAbs) qb.abs = true;
        else if (qb.abs) return;
        var h = null;
        if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading;
        else if (typeof e.alpha === 'number' && e.alpha !== null && !isNaN(e.alpha)) h = (360 - e.alpha) % 360;
        if (h === null) return;
        applyHeading(h);
    }

    function applyHeading(h) {
        qb.h = h;
        qb.failed = false;
        if (qb.timer) { clearTimeout(qb.timer); qb.timer = null; }
        var dial = document.getElementById('dial');
        if (dial) {
            dial.style.transform = 'rotate(' + (-h).toFixed(1) + 'deg)';
            dial.style.setProperty('--h', h.toFixed(1) + 'deg');
        }
        var hd = document.getElementById('qhead');
        if (hd) hd.textContent = ar(Math.round(h)) + '°';
        var st = document.getElementById('qstate');
        if (st) {
            var b = bearing(Prayer.LAT, Prayer.LNG);
            var d = Math.abs(((h - b + 540) % 360) - 180);
            st.textContent = d < 7 ? 'على القبلة' : '';
            st.className = 'qstate' + (d < 7 ? ' ok' : '');
        }
    }

    function attach() {
        detach();
        qb.on = true;
        qb.abs = false;
        window.addEventListener('deviceorientationabsolute', onOrient, true);
        window.addEventListener('deviceorientation', onOrient, true);
        qb.timer = setTimeout(function () {
            qb.timer = null;
            if (qb.h === null) { detach(); qb.failed = true; qb.granted = false; save(QIB_KEY, { granted: false }); api.render(true); }
        }, 2500);
    }

    function detach() {
        window.removeEventListener('deviceorientationabsolute', onOrient, true);
        window.removeEventListener('deviceorientation', onOrient, true);
        if (qb.timer) { clearTimeout(qb.timer); qb.timer = null; }
        qb.on = false;
        qb.h = null;
    }

    function startQibla() {
        var DOE = window.DeviceOrientationEvent;
        qb.failed = false;
        if (!DOE) { qb.failed = true; api.render(true); return; }
        if (typeof DOE.requestPermission === 'function') {
            DOE.requestPermission().then(function (r) {
                if (r === 'granted') { qb.granted = true; save(QIB_KEY, { granted: true }); attach(); api.render(true); }
                else { qb.granted = false; qb.failed = true; save(QIB_KEY, { granted: false }); api.render(true); }
            }).catch(function () { qb.granted = false; qb.failed = true; save(QIB_KEY, { granted: false }); api.render(true); });
        } else {
            qb.granted = true;
            save(QIB_KEY, { granted: true });
            attach();
            api.render(true);
        }
    }

    function stopQibla() { if (qb.on) detach(); }

    function autoStart() { if (qb.granted && !qb.on) attach(); }

    /* ---------------- الأذكار ---------------- */
    var SEGS = [['morning', 'الصباح'], ['evening', 'المساء'], ['sleep', 'النوم'], ['tasbih', 'التسبيح'], ['asma', 'الأسماء']];
    var curSeg = 'morning';

    function todayKey() { return Prayer.key(Date.now()); }

    function adh() {
        var s = load(ADH_KEY, null);
        if (!s || s.d !== todayKey()) s = { d: todayKey(), morning: {}, evening: {}, sleep: {} };
        if (!s.morning) s.morning = {};
        if (!s.evening) s.evening = {};
        if (!s.sleep) s.sleep = {};
        return s;
    }
    function items(seg) {
        var A = window.ADHKAR || { morning: [], sleep: [] };
        return seg === 'sleep' ? A.sleep : A.morning;
    }
    function doneCount(seg, list, st) {
        var d = st[seg] || {}, n = 0;
        for (var i = 0; i < list.length; i++) if ((d[i] || 0) >= list[i].c) n++;
        return n;
    }
    function ctr(it, c) {
        if (it.c > 1) return ar(Math.min(c, it.c)) + '/' + ar(it.c);
        return c >= it.c ? '✓' : '○';
    }
    function segsHTML(seg) {
        var h = '<div class="segs">';
        for (var i = 0; i < SEGS.length; i++) {
            h += '<button class="seg' + (SEGS[i][0] === seg ? ' on' : '') + '" data-act="aseg" data-seg="' + SEGS[i][0] + '">' + SEGS[i][1] + '</button>';
        }
        return h + '</div>';
    }

    function adhkarView(seg) {
        curSeg = seg;
        var h = segsHTML(seg);
        if (seg === 'tasbih') return h + tasbihView();
        if (seg === 'asma') return h + asmaView();
        var list = items(seg), st = adh(), d = st[seg], n = doneCount(seg, list, st);
        h += '<div class="adh-hd"><span id="adhn">' + ar(n) + '/' + ar(list.length) + '</span>' +
            '<button class="mini" data-act="areset">تصفير</button></div>';
        for (var i = 0; i < list.length; i++) {
            var it = list[i], c = d[i] || 0, full = c >= it.c;
            h += '<div class="card adh' + (full ? ' done' : '') + '" data-act="adh" data-i="' + i + '">' +
                '<div class="adh-t">' + it.t + '</div>' +
                '<div class="adh-f"><span class="adh-c">' + ctr(it, c) + '</span></div></div>';
        }
        h += '<div class="src">' + ((window.ADHKAR && window.ADHKAR.source) || '') + '</div>';
        return h;
    }

    function adhTap(el) {
        var i = +el.getAttribute('data-i');
        var list = items(curSeg), it = list[i];
        if (!it) return;
        var st = adh();
        var c = (st[curSeg][i] || 0) + 1;
        if (c > it.c) return;
        st[curSeg][i] = c;
        save(ADH_KEY, st);
        var s = el.querySelector('.adh-c');
        if (s) s.textContent = ctr(it, c);
        if (c >= it.c) el.classList.add('done');
        buzz(12);
        var hd = document.getElementById('adhn');
        if (hd) hd.textContent = ar(doneCount(curSeg, list, st)) + '/' + ar(list.length);
    }

    /* ---------------- التسبيح ---------------- */
    function tas() {
        var s = load(TAS_KEY, null);
        if (!s || !s.k || !s.n) s = { k: 'subhan', n: {} };
        return s;
    }
    function dhikrName(k) {
        for (var i = 0; i < DHIKR.length; i++) if (DHIKR[i].k === k) return DHIKR[i].t;
        return DHIKR[0].t;
    }
    function tasbihView() {
        var s = tas(), chips = '';
        for (var i = 0; i < DHIKR.length; i++) {
            chips += '<button class="chip' + (DHIKR[i].k === s.k ? ' on' : '') + '" data-act="tdh" data-k="' + DHIKR[i].k + '">' + DHIKR[i].t + '</button>';
        }
        return '<div class="tas">' +
            '<div class="chips">' + chips + '</div>' +
            '<button class="tas-btn" data-act="tcount">' +
            '<span class="tas-l" id="tasl">' + dhikrName(s.k) + '</span>' +
            '<span class="tas-n" id="tasn">' + ar(s.n[s.k] || 0) + '</span></button>' +
            '<button class="mini" data-act="treset">تصفير</button>' +
            '</div>';
    }

    function action(act, el) {
        if (act === 'adh') { adhTap(el); return true; }
        if (act === 'areset') { var st = adh(); st[curSeg] = {}; save(ADH_KEY, st); api.render(true); return true; }
        if (act === 'aseg') { api.render(false, el.getAttribute('data-seg')); return true; }
        if (act === 'tcount') {
            var s = tas();
            s.n[s.k] = (s.n[s.k] || 0) + 1;
            save(TAS_KEY, s);
            var n = document.getElementById('tasn');
            if (n) n.textContent = ar(s.n[s.k]);
            buzz(12);
            return true;
        }
        if (act === 'tdh') {
            var k = el.getAttribute('data-k');
            var s2 = tas();
            s2.k = k;
            save(TAS_KEY, s2);
            var chips = document.querySelectorAll('.chip');
            for (var i = 0; i < chips.length; i++) {
                if (chips[i].getAttribute('data-k') === k) chips[i].classList.add('on');
                else chips[i].classList.remove('on');
            }
            var l = document.getElementById('tasl');
            if (l) l.textContent = dhikrName(k);
            var n2 = document.getElementById('tasn');
            if (n2) n2.textContent = ar(s2.n[k] || 0);
            return true;
        }
        if (act === 'treset') {
            var s3 = tas();
            s3.n[s3.k] = 0;
            save(TAS_KEY, s3);
            var n3 = document.getElementById('tasn');
            if (n3) n3.textContent = '0';
            return true;
        }
        if (act === 'qstart') { startQibla(); return true; }
        return false;
    }

    /* ---------------- أسماء الله الحسنى ---------------- */
    function asmaView() {
        var A = window.ASMA || [], rows = '';
        for (var i = 0; i < A.length; i++) {
            rows += '<div class="nm"><div class="nm-n">' + A[i].n + '</div><div class="nm-m">' + A[i].m + '</div></div>';
        }
        return '<div class="card nm-list">' + rows + '</div>' +
            '<div class="src">' + ((window.ASMA_SRC) || '') + '</div>';
    }

    /* ---------------- حاسبة الزكاة ---------------- */
    var ZK = [['cash', 'نقد'], ['gold', 'ذهب'], ['silver', 'فضة'], ['stocks', 'أسهم']];

    function zakatState() {
        var s = load(ZK_KEY, null);
        if (!s || typeof s !== 'object') s = {};
        return s;
    }
    function zakatTotal(s) {
        var t = 0;
        for (var i = 0; i < ZK.length; i++) {
            var v = parseFloat(s[ZK[i][0]]);
            if (isFinite(v) && v > 0) t += v;
        }
        return t;
    }
    function money(n) {
        if (!isFinite(n) || n <= 0) return '0';
        return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }
    function zakatView() {
        var s = zakatState(), rows = '';
        for (var i = 0; i < ZK.length; i++) {
            var k = ZK[i][0];
            rows += '<div class="zk-row' + (k === 'stocks' ? ' zk-row-last' : '') + '"><label class="zk-l" for="zk-' + k + '">' + ZK[i][1] + '</label>' +
                '<input class="zk-i t" id="zk-' + k + '" data-k="' + k + '" type="text" inputmode="decimal" autocomplete="off" value="' + (s[k] || '') + '"></div>';
            if (k === 'stocks') {
                rows += '<div class="zk-hint">أسهم للتجارة بتُزكّى بقيمتها، وأسهم للاستثمار بتُزكّى بأرباحها.</div>';
            }
        }
        var t = zakatTotal(s);
        return '<div class="card zk">' + rows + '</div>' +
            '<div class="card zk-out">' +
            '<div class="zk-line"><span>الإجمالي</span><b class="t" id="zkt">' + money(t) + '</b></div>' +
            '<div class="zk-line zk-big"><span>تقدير 2.5٪</span><b class="t" id="zkz">' + money(t * 0.025) + '</b></div>' +
            '</div>' +
            '<div class="zk-note">ده تقدير على المبالغ اللي تدخلها. اكتب بس المبالغ اللي متأكد إنها خاضعة للزكاة، وراجع النصاب والحول لوحدهم.</div>' +
            '<div class="zk-note zk-info">للعلم: النصاب 85 جرام ذهب أو 595 جرام فضة، وتُخرج 2.5% بعد مرور الحول.</div>';
    }

    function zakatInput(el) {
        var k = el.getAttribute('data-k');
        var v = el.value.replace(/[^\d.]/g, '');
        var parts = v.split('.');
        if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
        if (v !== el.value) el.value = v;
        var s = zakatState();
        s[k] = v;
        save(ZK_KEY, s);
        var t = zakatTotal(s);
        var a = document.getElementById('zkt'), b = document.getElementById('zkz');
        if (a) a.textContent = money(t);
        if (b) b.textContent = money(t * 0.025);
    }

    document.addEventListener('input', function (e) {
        var el = e.target;
        if (el && el.classList && el.classList.contains('zk-i')) zakatInput(el);
    });

    window.FEAT = {
        hijri: hijri,
        strip: strip,
        qiblaView: qiblaView,
        startQibla: startQibla,
        stopQibla: stopQibla,
        qiblaOn: function () { return qb.on; },
        autoStart: autoStart,
        adhkarView: adhkarView,
        zakatView: zakatView,
        action: action,
        qiblaGranted: function () { return qb.granted; },
        init: function (o) { if (o && typeof o.render === 'function') api.render = o.render; }
    };
})();
