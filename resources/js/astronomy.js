/*
 * Positions of the sun and the moon, the phase of the moon, and the twilights.
 *
 * Formulas after SunCalc (c) 2011-2015 Vladimir Agafonkin, BSD 2-Clause licence,
 * https://github.com/mourner/suncalc — themselves after Jean Meeus, «Astronomical
 * Algorithms», and https://aa.quae.nl/en/reken/hemelpositie.html. The moon here
 * carries more of Meeus's periodic terms than SunCalc 1.x (evection, variation,
 * annual equation, reduction to the ecliptic) and a topocentric parallax, so its
 * altitude and its phase are close to the ephemerides rather than within a degree.
 *
 * SunCalc's notice, reproduced as its licence asks:
 *   Copyright (c) 2014, Vladimir Agafonkin. All rights reserved.
 *   Redistribution and use in source and binary forms, with or without
 *   modification, are permitted provided that the following conditions are met:
 *   1. Redistributions of source code must retain the above copyright notice,
 *      this list of conditions and the following disclaimer.
 *   2. Redistributions in binary form must reproduce the above copyright notice,
 *      this list of conditions and the following disclaimer in the documentation
 *      and/or other materials provided with the distribution.
 *   THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 *   AND ANY EXPRESS OR IMPLIED WARRANTIES ARE DISCLAIMED. IN NO EVENT SHALL THE
 *   COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DAMAGES ARISING IN ANY WAY
 *   OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 *
 * Every function is pure: a Date in, numbers out, no clock and no network. The
 * renderer relies on that — a position that is a continuous function of time
 * cannot jump, whatever the frame rate.
 *
 * Conventions: angles returned in DEGREES; azimuth counted from north through
 * east (0 = north, 90 = east, 180 = south); altitudes apparent, refraction
 * included, for the centre of the disc.
 */

const PI = Math.PI;
const RAD = PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITY = RAD * 23.4397;
const EARTH_RADIUS_KM = 6378.14;
const SUN_DISTANCE_KM = 149598000;

export function toDays(date) {
    return date.valueOf() / DAY_MS - 0.5 + J1970 - J2000;
}

function rightAscension(longitude, latitude) {
    return Math.atan2(Math.sin(longitude) * Math.cos(OBLIQUITY) - Math.tan(latitude) * Math.sin(OBLIQUITY), Math.cos(longitude));
}

function declination(longitude, latitude) {
    return Math.asin(Math.sin(latitude) * Math.cos(OBLIQUITY) + Math.cos(latitude) * Math.sin(OBLIQUITY) * Math.sin(longitude));
}

function azimuthFromSouth(hourAngle, phi, dec) {
    return Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
}

function geometricAltitude(hourAngle, phi, dec) {
    return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hourAngle));
}

/* Greenwich mean sidereal time (Meeus 12.4), the same equinox of date as the sun and the moon. */
function siderealTime(days, lw) {
    return RAD * (280.46061837 + 360.98564736629 * days) - lw;
}

/*
 * Bennett's refraction, in radians. Below the horizon the refraction of the
 * horizon is kept, constant: the apparent altitude stays a continuous function,
 * and a centre at −0.833° geometric reads −0.267° apparent — the upper limb on
 * the horizon, which is what « sunrise » means.
 */
function refraction(altitude) {
    const h = Math.max(altitude, 0);

    return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179));
}

function normalizeDegrees(value) {
    return ((value % 360) + 360) % 360;
}

function sunCoordinates(days) {
    const anomaly = RAD * (357.5291 + 0.98560028 * days);
    const centre = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
    /*
     * The mean longitude of the sun, referred to the equinox of date (Meeus 25.2),
     * rather than SunCalc's anomaly + a fixed perihelion: that sum drifts by the
     * precession, 0.46° by 2026, and puts every new and full moon 45 minutes early
     * against a moon whose elements are of date.
     */
    const longitude = RAD * (280.46646 + 0.98564736 * days) + centre;

    return { dec: declination(longitude, 0), ra: rightAscension(longitude, 0) };
}

/* Meeus, chapter 47, truncated to the terms above 0.1°. */
function moonCoordinates(days) {
    const meanLongitude = 218.316 + 13.176396 * days;
    const anomaly = RAD * (134.963 + 13.064993 * days);
    const sunAnomaly = RAD * (357.529 + 0.98560028 * days);
    const elongation = RAD * (297.850 + 12.190749 * days);
    const argument = RAD * (93.272 + 13.22935 * days);

    const longitude = RAD * (meanLongitude
        + 6.289 * Math.sin(anomaly)
        + 1.274 * Math.sin(2 * elongation - anomaly)
        + 0.658 * Math.sin(2 * elongation)
        + 0.214 * Math.sin(2 * anomaly)
        - 0.186 * Math.sin(sunAnomaly)
        - 0.114 * Math.sin(2 * argument)
        + 0.0588 * Math.sin(2 * elongation - 2 * anomaly)
        + 0.0572 * Math.sin(2 * elongation - sunAnomaly - anomaly)
        + 0.0533 * Math.sin(2 * elongation + anomaly)
        + 0.0458 * Math.sin(2 * elongation - sunAnomaly)
        + 0.041 * Math.sin(anomaly - sunAnomaly)
        - 0.0348 * Math.sin(elongation)
        - 0.0305 * Math.sin(sunAnomaly + anomaly));
    const latitude = RAD * (5.128 * Math.sin(argument)
        + 0.281 * Math.sin(anomaly + argument)
        + 0.278 * Math.sin(anomaly - argument)
        + 0.173 * Math.sin(2 * elongation - argument));
    const distance = 385001 - 20905 * Math.cos(anomaly) - 3699 * Math.cos(2 * elongation - anomaly) - 2956 * Math.cos(2 * elongation);

    return { ra: rightAscension(longitude, latitude), dec: declination(longitude, latitude), distance };
}

export function sunPosition(date, latitude, longitude) {
    const lw = RAD * -longitude;
    const phi = RAD * latitude;
    const days = toDays(date);
    const c = sunCoordinates(days);
    const hourAngle = siderealTime(days, lw) - c.ra;
    const h = geometricAltitude(hourAngle, phi, c.dec);

    return {
        altitude: (h + refraction(h)) / RAD,
        geometricAltitude: h / RAD,
        azimuth: normalizeDegrees(azimuthFromSouth(hourAngle, phi, c.dec) / RAD + 180),
    };
}

export function moonPosition(date, latitude, longitude) {
    const lw = RAD * -longitude;
    const phi = RAD * latitude;
    const days = toDays(date);
    const c = moonCoordinates(days);
    const hourAngle = siderealTime(days, lw) - c.ra;
    const geocentric = geometricAltitude(hourAngle, phi, c.dec);
    /* Seen from the surface rather than the centre of the Earth: up to 0.95° lower. */
    const parallax = Math.asin(EARTH_RADIUS_KM / c.distance) * Math.cos(geocentric);
    const h = geocentric - parallax;
    const parallacticAngle = Math.atan2(Math.sin(hourAngle), Math.tan(phi) * Math.cos(c.dec) - Math.sin(c.dec) * Math.cos(hourAngle));

    return {
        altitude: (h + refraction(h)) / RAD,
        azimuth: normalizeDegrees(azimuthFromSouth(hourAngle, phi, c.dec) / RAD + 180),
        distance: c.distance,
        parallacticAngle: parallacticAngle / RAD,
    };
}

/*
 * fraction: the illuminated share of the disc, 0..1.
 * phase: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter.
 * angle: position angle of the midpoint of the bright limb, eastward from north,
 * in degrees — negative while waxing.
 * phaseAngle: the Sun–Moon–Earth angle, in degrees (0 full, 180 new).
 */
export function moonIllumination(date) {
    const days = toDays(date);
    const s = sunCoordinates(days);
    const m = moonCoordinates(days);
    const elongation = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    const incidence = Math.atan2(SUN_DISTANCE_KM * Math.sin(elongation), m.distance - SUN_DISTANCE_KM * Math.cos(elongation));
    const angle = Math.atan2(
        Math.cos(s.dec) * Math.sin(s.ra - m.ra),
        Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra),
    );

    return {
        fraction: (1 + Math.cos(incidence)) / 2,
        phase: 0.5 + (0.5 * incidence * (angle < 0 ? -1 : 1)) / PI,
        angle: angle / RAD,
        phaseAngle: incidence / RAD,
    };
}

/*
 * Where the bright limb points ON SCREEN, for an observer facing the moon with
 * the zenith up: a unit vector in screen axes (x to the right, y DOWN). The
 * position angle is reckoned eastward from north, which on a sky seen from below
 * is counter-clockwise; minus the parallactic angle it is reckoned from the zenith.
 */
export function brightLimbOnScreen(illumination, position) {
    const chi = (illumination.angle - position.parallacticAngle) * RAD;

    return { x: -Math.sin(chi), y: -Math.cos(chi) };
}

export const TWILIGHTS = Object.freeze({
    sunrise: -0.833,
    civil: -6,
    nautical: -12,
    astronomical: -18,
});

/*
 * Every crossing of the given geometric altitudes in [start, start + 24 h): a
 * scan every ten minutes, refined by bisection to the second. Brute force, but
 * exact enough, without a branch per latitude, and it never misses a crossing a
 * closed formula would mishandle near the poles.
 */
export function sunEvents(start, latitude, longitude, thresholds = TWILIGHTS) {
    const startMs = start.valueOf();
    const step = 10 * 60000;
    const altitudeAt = (ms) => sunPosition(new Date(ms), latitude, longitude).geometricAltitude;
    const events = {};

    for (const [name, threshold] of Object.entries(thresholds)) {
        events[name] = { rise: null, set: null };
        let previous = altitudeAt(startMs) - threshold;

        for (let ms = startMs + step; ms <= startMs + DAY_MS; ms += step) {
            const current = altitudeAt(ms) - threshold;

            if ((previous < 0) !== (current < 0)) {
                let low = ms - step;
                let high = ms;

                while (high - low > 1000) {
                    const mid = (low + high) / 2;

                    if ((altitudeAt(low) - threshold < 0) === (altitudeAt(mid) - threshold < 0)) {
                        low = mid;
                    } else {
                        high = mid;
                    }
                }

                const at = new Date(Math.round((low + high) / 2));

                if (current >= 0 && events[name].rise === null) {
                    events[name].rise = at;
                } else if (current < 0 && events[name].set === null) {
                    events[name].set = at;
                }
            }

            previous = current;
        }
    }

    return events;
}

export function phaseName(phase) {
    const names = ['Nouvelle lune', 'Premier croissant', 'Premier quartier', 'Gibbeuse croissante', 'Pleine lune', 'Gibbeuse décroissante', 'Dernier quartier', 'Dernier croissant'];

    return names[Math.round(phase * 8) % 8];
}
