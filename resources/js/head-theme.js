/*
 * The « météo » theme mode, decided before the first paint.
 *
 * Inlined into <head> by the panel (AmbienceChrome), after Filament's own
 * dark-mode script: a module would run after the first paint, and a dark page at
 * night would flash light first. Filament knows three modes and stores them under
 * `filament:theme:mode`; the fourth is ours, under `avs:theme:mode`, and in it
 * Filament's key simply carries the theme the sun decided — so Filament applies
 * it on every later step (its Alpine store, its `livewire:navigated` hook) without
 * knowing the weather mode exists.
 *
 * The sun's altitude is the same law as `astronomy.js` (SunCalc, mean longitude
 * of date, Bennett's refraction), in plain ES5 so that it can be inlined;
 * `scripts/verify-ambience-astronomy.mjs` holds the two to the same values.
 * `window.avsAmbienceWhere` carries the profile's place rounded to ≈ 10 km;
 * `window.avsAmbienceAt`, a pinned moment as a wall-clock time, or null.
 */
(function () {
    var RAD = Math.PI / 180;
    var OBLIQUITY = RAD * 23.4397;
    var MODE_KEY = 'avs:theme:mode';
    var WEATHER_KEY = 'avs:theme:weather';
    var FILAMENT_KEY = 'filament:theme:mode';
    var DARK_BELOW = -3;
    var HYSTERESIS = 0.25;

    function sunAltitude(date, latitude, longitude) {
        var days = date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
        var anomaly = RAD * (357.5291 + 0.98560028 * days);
        var centre = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
        var eclipticLongitude = RAD * (280.46646 + 0.98564736 * days) + centre;
        var dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(eclipticLongitude));
        var ra = Math.atan2(Math.sin(eclipticLongitude) * Math.cos(OBLIQUITY), Math.cos(eclipticLongitude));
        var lw = RAD * -longitude;
        var phi = RAD * latitude;
        var hourAngle = RAD * (280.46061837 + 360.98564736629 * days) - lw - ra;
        var h = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hourAngle));
        var above = Math.max(h, 0);

        return (h + 0.0002967 / Math.tan(above + 0.00312536 / (above + 0.08901179))) / RAD;
    }

    function decide(altitude, previous) {
        if (previous === 'dark') {
            return altitude > DARK_BELOW + HYSTERESIS ? 'light' : 'dark';
        }

        if (previous === 'light') {
            return altitude < DARK_BELOW - HYSTERESIS ? 'dark' : 'light';
        }

        return altitude < DARK_BELOW ? 'dark' : 'light';
    }

    function read(key) {
        try {
            return window.localStorage.getItem(key);
        } catch (error) {
            return null;
        }
    }

    function write(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch (error) {
            /* Private window: the decision still applies to this page. */
        }
    }

    var where = window.avsAmbienceWhere || { latitude: 50.85, longitude: 4.35 };

    /* Same reading as sky.js pinnedDate(): the browser's own time zone. */
    function pinnedDate(value) {
        var parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || '');

        return parts ? new Date(+parts[1], +parts[2] - 1, +parts[3], +parts[4], +parts[5]) : null;
    }

    var pinned = pinnedDate(window.avsAmbienceAt);

    /* The theme the sun asks for now, remembered for the hysteresis, written where Filament reads. */
    function now() {
        var theme = decide(sunAltitude(pinned || new Date(), where.latitude, where.longitude), read(WEATHER_KEY));
        write(WEATHER_KEY, theme);
        write(FILAMENT_KEY, theme);

        return theme;
    }

    window.avsWeatherTheme = {
        sunAltitude: sunAltitude,
        decide: decide,
        now: now,
        isActive: function () {
            return read(MODE_KEY) === 'weather';
        },
    };

    if (read(MODE_KEY) === 'weather') {
        document.documentElement.classList.toggle('dark', now() === 'dark');
    }
})();
