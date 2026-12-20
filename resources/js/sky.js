/*
 * The sky at one instant: where each light sits on screen, how much of it shows,
 * what colour it is, and how dark the page behind it is.
 *
 * The rule that makes the sphere jump-free BY CONSTRUCTION, not by tuning: there
 * is no `if` on an elevation anywhere below. Three lights always exist — the sun,
 * the moon and the faint antisolar glow — each with a weight that is a smoothstep
 * of altitudes, so position, weight, colour and background are all continuous
 * functions of time. The old canvas jumped at 17 h 49 in winter because its list
 * of lights changed length; this one never does.
 */

import { brightLimbOnScreen, moonIllumination, moonPosition, sunPosition } from './astronomy.js';

export const clamp01 = (value) => Math.max(0, Math.min(1, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (edge0, edge1, x) => {
    const t = clamp01((x - edge0) / (edge1 - edge0));

    return t * t * (3 - 2 * t);
};

/*
 * The observer faces south: east on the left, west on the right. The real course
 * is kept — a December sun culminates at 16° over Brussels, and that low arc says
 * the season better than any label.
 */
export function project(azimuth, altitude) {
    const fromSouth = ((((azimuth - 180) % 360) + 540) % 360) - 180;

    return { x: 50 + (fromSouth / 130) * 45, y: 78 - (altitude / 65) * 64 };
}

/*
 * A light behind the observer (its azimuth near north) is off both edges at once:
 * x wraps from +112 % to −12 %. Its weight must already be zero there, or a faint
 * moon would hop from one side to the other — so the fade is on the angle from
 * south, reaching 0 before the wrap.
 */
export function onScreen(azimuth) {
    const fromSouth = Math.abs(((((azimuth - 180) % 360) + 540) % 360) - 180);

    return 1 - smoothstep(140, 175, fromSouth);
}

const MOON_COLOUR = { l: 0.9, c: 0.03, h: 250 };
const GLOW_COLOUR = { l: 0.86, c: 0.045, h: 255 };
export const GLOW_STRENGTH = 0.3;

/*
 * The colour of the solar disc by elevation, from Rayleigh transmittance plus
 * town aerosols over the Kasten–Young air mass (research §2.2). Interpolated,
 * never stepped: the old canvas changed hue in three jumps over an afternoon.
 */
const SUN_COLOURS = [
    [-12, 0.52, 0.13, 24],
    [-4, 0.62, 0.17, 34],
    [0, 0.69, 0.208, 42],
    [1, 0.738, 0.182, 54],
    [3, 0.813, 0.152, 71],
    [6, 0.874, 0.12, 80],
    [10, 0.914, 0.09, 84],
    [15, 0.938, 0.068, 86],
    [30, 0.966, 0.039, 87],
    [60, 0.98, 0.023, 88],
    [90, 0.98, 0.02, 88],
];

export function sunColour(altitude) {
    const table = SUN_COLOURS;

    if (altitude <= table[0][0]) {
        return { l: table[0][1], c: table[0][2], h: table[0][3] };
    }

    for (let i = 1; i < table.length; i++) {
        if (altitude <= table[i][0]) {
            const a = table[i - 1];
            const b = table[i];
            const t = smoothstep(0, 1, (altitude - a[0]) / (b[0] - a[0]));

            return { l: lerp(a[1], b[1], t), c: lerp(a[2], b[2], t), h: lerp(a[3], b[3], t) };
        }
    }

    const last = table[table.length - 1];

    return { l: last[1], c: last[2], h: last[3] };
}

/*
 * The sun of the light theme: a soft disc of pale light, filled to its centre.
 * It used to be a ring of coloured veil, darker than the page so as to be seen —
 * a hollow sun read as a loading ring, in the very amber of the host's « yours »
 * accent. The disc is seen by its colour instead: paler than any accent
 * (L ≥ 0.86, C ≤ 0.13) yet never white, in the sun's own hue. A grey sky still
 * darkens and greys it, never paler: the one thing on screen that says « grey ».
 */
export function sunDiscColour(colour, sky) {
    return {
        l: lerp(0.9, 0.74, clamp01(sky.cloud * 1.1)) - 0.08 * sky.storm,
        c: Math.max(0.02, Math.min(0.13, colour.c * 1.2 + 0.04) * (1 - 0.55 * sky.cloud)),
        h: colour.h,
    };
}

/*
 * The moon and the glow of the light theme: soft discs of cold, pale light, in
 * their own blue hue — half a wheel from the sun and from any amber accent. A
 * little darker than the sun's disc: a night light on a pale page is seen by
 * its colour or not at all. A grey sky darkens and greys them, never paler.
 */
export function nightDiscColour(colour, sky) {
    return {
        l: lerp(0.84, 0.72, clamp01(sky.cloud * 1.1)) - 0.08 * sky.storm,
        c: Math.max(0.02, Math.min(0.08, colour.c * 1.2 + 0.03) * (1 - 0.55 * sky.cloud)),
        h: colour.h,
    };
}

/*
 * The body of a light in the dark theme: a glow on a night page, not a lamp. Its
 * own colour stopped at a mid lightness — the sun a warm ochre, never the pale
 * beige that shone like a bulb on the night page (Alexis, 2026-12-20 : « la
 * couleur est pas adapté pour le mode dark »), the moon and the glow a cold grey
 * — so that, with the dark theme's emission (radialTerms), text laid over it
 * keeps 4.5:1 and it stays under 3:1 against the page (tests/js/dark-glow).
 */
export function darkBodyColour(kind, colour) {
    return kind === 'sun'
        ? { l: Math.min(colour.l, 0.66), c: Math.min(0.11, colour.c + 0.04), h: colour.h }
        : { l: Math.min(colour.l, 0.7), c: colour.c, h: colour.h };
}

/* OKLCH → linear sRGB (Björn Ottosson's OKLab matrices). */
export function oklchToLinear({ l, c, h }) {
    const a = c * Math.cos((h * Math.PI) / 180);
    const b = c * Math.sin((h * Math.PI) / 180);
    const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;

    return [
        4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1,
        -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1,
        -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1,
    ];
}

/* Near the horizon the sun's chroma leaves sRGB: chroma gives way, never hue. */
export function oklchToLinearInGamut(colour) {
    let chroma = colour.c;

    for (let i = 0; i < 24; i++) {
        const rgb = oklchToLinear({ ...colour, c: chroma });

        if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) {
            return rgb.map((v) => Math.max(0, Math.min(1, v)));
        }

        chroma *= 0.92;
    }

    return oklchToLinear({ ...colour, c: 0 }).map((v) => Math.max(0, Math.min(1, v)));
}

export function blendHue(from, to, amount) {
    const delta = ((((to - from) % 360) + 540) % 360) - 180;

    return (from + delta * amount + 360) % 360;
}

/*
 * The text of the interface cannot be half dark, so Filament's `dark` class flips
 * once, at −3°, with a quarter of a degree either side so that a sun hovering on
 * the threshold does not flicker the whole page.
 */
export const UI_DARK_BELOW = -3;
const UI_HYSTERESIS = 0.25;

/*
 * How far the page may darken on each side of that flip. The first law glided
 * the canvas straight from light to dark between +4° and −4°, and the middle of
 * that glide was a dull grey-mauve — under text still in the light theme (16 h 40
 * in December: dark text on a mid-grey page). The page now stays on the side of
 * the text it carries: a light page dims a little and warms while the text is
 * dark, and a dark page starts at a deep blue hour when the text turns light.
 * The step between the two at −3° is never drawn as a step: the engine glides it
 * over a couple of seconds (`BACKGROUND_GLIDE_SECONDS`).
 */
export const LIGHT_SIDE_MAX = 0.1;
export const DARK_SIDE_MIN = 0.75;
export const BACKGROUND_GLIDE_SECONDS = 0.9;

/*
 * How dark the page is, 0 (light) to 1 (dark), and how much dusk tints it, for
 * the interface theme in force. `dusk` peaks between −1° and −6° — the afterglow
 * — and is gone by −13°.
 */
export function backgroundMix(mode, sunAltitude, systemDark = false, theme = null) {
    if (mode === 'light') {
        return { dark: 0, dusk: 0 };
    }

    if (mode === 'dark' || (mode === 'system' && systemDark)) {
        return { dark: 1, dusk: 0 };
    }

    if (mode === 'system') {
        return { dark: 0, dusk: 0 };
    }

    const dusk = smoothstep(6, -1, sunAltitude) * (1 - smoothstep(-6, -13, sunAltitude));
    const dark = (theme ?? interfaceTheme(sunAltitude, null)) === 'dark'
        ? lerp(DARK_SIDE_MIN, 1, smoothstep(UI_DARK_BELOW, -12, sunAltitude))
        : LIGHT_SIDE_MAX * smoothstep(6, UI_DARK_BELOW, sunAltitude);

    return { dark, dusk };
}

/*
 * The page canvas for a mix: the theme's own light and dark values, warmed on
 * the light side of a dusk and turned to a blue hour on the dark side. `neutral`
 * is the ambience's grey hue of the moment (ADR-0040).
 */
export function canvasColour(mix, neutral) {
    const t = mix.dark;
    const warm = mix.dusk * (1 - t);
    const blue = mix.dusk * t;
    let hue = blendHue(neutral, 62, clamp01(warm * 1.6));
    hue = blendHue(hue, 266, clamp01(blue * 1.4));

    return { l: lerp(0.96, 0.125, t), c: lerp(0.006, 0.008, t) + 0.024 * warm + 0.055 * blue, h: hue };
}

/*
 * The afterglow, as two CSS layers: a glow on the horizon under the sun — peach
 * on a light page, ember on a dark one, kept small enough to stay a glow rather
 * than a tint of the whole screen — and a wash from the top of the sky, lilac by
 * day's end and indigo at the blue hour. Transparent when there is no dusk.
 */
export function duskGradient(mix, sunX) {
    const a = mix.dusk;

    if (a < 0.002) {
        return 'linear-gradient(transparent, transparent)';
    }

    const t = mix.dark;
    const f = (v, d = 3) => v.toFixed(d);
    const glow = `oklch(${f(lerp(0.8, 0.6, t))} ${f(lerp(0.1, 0.165, t))} ${f(lerp(56, 34, t), 1)} / ${f(a * lerp(0.42, 0.42, t))})`;
    const top = `oklch(${f(lerp(0.9, 0.32, t))} ${f(lerp(0.035, 0.085, t))} ${f(lerp(318, 266, t), 1)} / ${f(a * lerp(0.4, 0.5, t))})`;

    return `radial-gradient(58rem 24rem at ${f(sunX, 2)}% 104%, ${glow}, transparent 70%), linear-gradient(to bottom, ${top}, transparent 65%)`;
}

export function interfaceTheme(sunAltitude, previous) {
    if (previous === 'dark') {
        return sunAltitude > UI_DARK_BELOW + UI_HYSTERESIS ? 'light' : 'dark';
    }

    if (previous === 'light') {
        return sunAltitude < UI_DARK_BELOW - UI_HYSTERESIS ? 'dark' : 'light';
    }

    return sunAltitude < UI_DARK_BELOW ? 'dark' : 'light';
}

/*
 * The theme the sphere draws for is the one the page SHOWS, not the system's:
 * a host that keeps its own choice puts it on <html> — `data-theme="dark|light"`
 * (the OS), or Filament's `.dark` class (the CRM) — and a light page under a
 * dark system got the dark sphere. Only a page that shows nothing falls back to
 * its stored mode, its default, then the system. The weather mode stays the
 * sun's: the sphere itself decides the page's theme there.
 */
export function displayedThemeMode({ weather = false, dataTheme = null, darkClass = false, stored = null, fallback = '' } = {}) {
    if (weather) {
        return 'weather';
    }

    if (dataTheme === 'dark' || dataTheme === 'light') {
        return dataTheme;
    }

    if (darkClass) {
        return 'dark';
    }

    return stored || fallback || 'system';
}

/*
 * The three lights. Weights:
 *   sun   smoothstep(−10°, −2°, alt): below the horizon it sinks off the bottom of
 *         the screen as an afterglow rather than vanishing;
 *   moon  its own horizon × the darkness of the sky × (¼ + ¾ of its lit fraction);
 *   glow  the gegenschein, after −12° only and only where the moon is not.
 */
export function skyAt(date, latitude, longitude) {
    const sun = sunPosition(date, latitude, longitude);
    const moon = moonPosition(date, latitude, longitude);
    const illumination = moonIllumination(date);
    const night = 1 - smoothstep(-8, 2, sun.altitude);
    const moonVisible = smoothstep(-3, 3, moon.altitude) * onScreen(moon.azimuth);
    const antiAzimuth = (sun.azimuth + 180) % 360;

    return {
        sun: {
            kind: 'sun',
            altitude: sun.altitude,
            azimuth: sun.azimuth,
            ...project(sun.azimuth, sun.altitude),
            weight: smoothstep(-10, -2, sun.altitude) * onScreen(sun.azimuth),
            colour: sunColour(sun.altitude),
        },
        moon: {
            kind: 'moon',
            altitude: moon.altitude,
            azimuth: moon.azimuth,
            ...project(moon.azimuth, moon.altitude),
            weight: moonVisible * night * (0.25 + 0.75 * illumination.fraction),
            colour: MOON_COLOUR,
            fraction: illumination.fraction,
            phase: illumination.phase,
            phaseAngle: illumination.phaseAngle,
            limb: brightLimbOnScreen(illumination, moon),
        },
        glow: {
            kind: 'glow',
            altitude: -sun.altitude,
            azimuth: antiAzimuth,
            ...project(antiAzimuth, -sun.altitude),
            /* « Très faible »: the real gegenschein is at the edge of perception. */
            weight: GLOW_STRENGTH * smoothstep(12, 18, -sun.altitude) * (1 - moonVisible * night) * onScreen(antiAzimuth),
            colour: GLOW_COLOUR,
        },
    };
}

/* --- Wall-clock time in a named zone, without a library --------------------- */

export function zonedParts(date, timeZone) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const o = {};

    for (const p of parts) {
        o[p.type] = Number(p.value);
    }

    return { year: o.year, month: o.month, day: o.day, hour: o.hour, minute: o.minute, second: o.second };
}

/* The instant at which the clocks of `timeZone` read the given wall time. */
export function zonedInstant(year, month, day, minutes, timeZone) {
    const guess = Date.UTC(year, month - 1, day, 0, 0, 0) + minutes * 60000;
    let instant = guess;

    for (let i = 0; i < 3; i++) {
        const p = zonedParts(new Date(instant), timeZone);
        const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);

        instant += guess - shown;
    }

    return new Date(instant);
}

export function dayOfYear(year, month, day) {
    return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;
}

export function dateOfDay(year, dayNumber) {
    const d = new Date(Date.UTC(year, 0, dayNumber));

    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/*
 * A pinned moment (AmbienceChrome) is a wall-clock time, "2025-09-21T20:00",
 * read in the browser's own time zone: "autumn dusk" is dusk where the person is.
 */
export function pinnedDate(value) {
    const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value ?? '');

    return parts ? new Date(+parts[1], +parts[2] - 1, +parts[3], +parts[4], +parts[5]) : null;
}

export const skyPlaceKey = (place) => `${place.latitude},${place.longitude}`;

/* A cached sky serves only the place it was fetched for: a new city is a new sky at once. */
export function cachedSkyFor(entry, place, now, maxAgeMs) {
    if (!entry || entry.place !== skyPlaceKey(place) || now - entry.fetchedAt >= maxAgeMs) {
        return null;
    }

    return entry.body;
}
