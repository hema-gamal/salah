/* Prayer times — Egyptian General Authority of Survey (Fajr 19.5, Isha 17.5),
   Asr standard (Shafi). Computed locally, no network. */
(function (root) {
    'use strict';

    var DEG = Math.PI / 180;
    function dsin(d) { return Math.sin(d * DEG); }
    function dcos(d) { return Math.cos(d * DEG); }
    function dtan(d) { return Math.tan(d * DEG); }
    function darcsin(x) { return Math.asin(x) / DEG; }
    function darccos(x) { return Math.acos(x) / DEG; }
    function darctan2(y, x) { return Math.atan2(y, x) / DEG; }
    function darccot(x) { return Math.atan(1 / x) / DEG; }
    function fixHour(a) { a = a - 24 * Math.floor(a / 24); return a < 0 ? a + 24 : a; }
    function fixAngle(a) { a = a - 360 * Math.floor(a / 360); return a < 0 ? a + 360 : a; }

    var LAT = 30.0444;
    var LNG = 31.2357;
    var TZ = 'Africa/Cairo';
    var FAJR_ANGLE = 19.5;
    var ISHA_ANGLE = 17.5;
    var ASR_FACTOR = 1;
    var SUN_ANGLE = 0.833;

    function julian(y, m, d) {
        if (m <= 2) { y -= 1; m += 12; }
        var A = Math.floor(y / 100);
        var B = 2 - A + Math.floor(A / 4);
        return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
    }

    function sunPos(jd) {
        var D = jd - 2451545.0;
        var g = fixAngle(357.529 + 0.98560028 * D);
        var q = fixAngle(280.459 + 0.98564736 * D);
        var L = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
        var e = 23.439 - 0.00000036 * D;
        var RA = fixHour(darctan2(dcos(e) * dsin(L), dcos(L)) / 15);
        var eqt = q / 15 - RA;
        if (eqt > 12) eqt -= 24;
        if (eqt < -12) eqt += 24;
        var decl = darcsin(dsin(e) * dsin(L));
        return { decl: decl, eqt: eqt };
    }

    function angleHours(angle, decl, noon, ccw) {
        var c = (-dsin(angle) - dsin(decl) * dsin(LAT)) / (dcos(decl) * dcos(LAT));
        if (c > 1) c = 1;
        if (c < -1) c = -1;
        var t = darccos(c) / 15;
        return noon + (ccw ? -t : t);
    }

    /* returns UTC ms timestamps for the given Cairo calendar date */
    function times(y, m, d) {
        var jd = julian(y, m, d);
        var s0 = sunPos(jd + 0.5);
        var noon = 12 - LNG / 15 - s0.eqt;
        var s1 = sunPos(jd + noon / 24);
        noon = 12 - LNG / 15 - s1.eqt;
        var decl = s1.decl;

        var asrAngle = -darccot(ASR_FACTOR + dtan(Math.abs(LAT - decl)));
        var base = Date.UTC(y, m - 1, d);
        function at(h) { return base + h * 3600000; }

        return {
            fajr: at(angleHours(FAJR_ANGLE, decl, noon, true)),
            sunrise: at(angleHours(SUN_ANGLE, decl, noon, true)),
            dhuhr: at(noon),
            asr: at(angleHours(asrAngle, decl, noon, false)),
            maghrib: at(angleHours(SUN_ANGLE, decl, noon, false)) + 60000,
            isha: at(angleHours(ISHA_ANGLE, decl, noon, false))
        };
    }

    var fmtDate = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
    var fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

    function ymd(ts) {
        var p = fmtDate.format(new Date(ts)).split('-');
        return { y: +p[0], m: +p[1], d: +p[2] };
    }
    function key(ts) {
        return fmtDate.format(new Date(ts));
    }
    function hhmm(ts) {
        return fmtTime.format(new Date(ts));
    }

    var fmt12 = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
    function hhmm12(ts) {
        var parts = fmt12.formatToParts(new Date(ts)), h = '', m = '', ap = '';
        for (var i = 0; i < parts.length; i++) {
            if (parts[i].type === 'hour') h = parts[i].value;
            else if (parts[i].type === 'minute') m = parts[i].value;
            else if (parts[i].type === 'dayPeriod') ap = parts[i].value;
        }
        return { t: h + ':' + m, ap: ap === 'AM' ? 'ص' : 'م' };
    }
    function timesFor(ts) {
        var p = ymd(ts);
        return times(p.y, p.m, p.d);
    }
    /* next prayer strictly after ts */
    function next(ts) {
        var order = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
        var t = timesFor(ts);
        for (var i = 0; i < order.length; i++) {
            if (t[order[i]] > ts) return { name: order[i], at: t[order[i]] };
        }
        var p = ymd(ts + 86400000);
        var n = times(p.y, p.m, p.d);
        return { name: 'fajr', at: n.fajr };
    }

    var Prayer = {
        LAT: LAT, LNG: LNG, TZ: TZ,
        times: times, timesFor: timesFor, next: next,
        ymd: ymd, key: key, hhmm: hhmm, hhmm12: hhmm12
    };

    root.Prayer = Prayer;
    if (typeof module !== 'undefined' && module.exports) module.exports = Prayer;
})(typeof window !== 'undefined' ? window : globalThis);
