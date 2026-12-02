/*
 * From what the sky is doing to what the sphere shows.
 *
 * The weather code only says the KIND of sky (rain, snow, hail, a storm, fog).
 * Everything that has a magnitude — how hard it rains, how big the flakes are,
 * how far one sees, how the wind leans the drops — is read from the numbers, and
 * every number reaches the screen through a continuous law. The nineteen states
 * are therefore PRESETS of those numbers, not steps of rendering: forcing « Pluie
 * forte » fills the same variables a real downpour would.
 */

import { clamp01, lerp, smoothstep } from './sky.js';

/*
 * One row per state: the kind flags, and the numbers a typical instance of it
 * carries (rain and showers in mm/h, snow in cm/h, visibility in metres).
 */
export const STATES = {
    clear: { cloud: 0.03, visibility: 40000 },
    mainly_clear: { cloud: 0.25, visibility: 30000 },
    partly_cloudy: { cloud: 0.55, visibility: 25000 },
    overcast: { cloud: 0.97, visibility: 15000 },
    fog: { cloud: 1, visibility: 220, fog: true },
    rime_fog: { cloud: 1, visibility: 260, fog: true, freezing: true },
    drizzle: { cloud: 0.95, visibility: 5000, rain: 0.3, drizzle: true },
    freezing_drizzle: { cloud: 0.95, visibility: 4000, rain: 0.3, drizzle: true, freezing: true },
    light_rain: { cloud: 0.9, visibility: 9000, rain: 1.2 },
    rain: { cloud: 1, visibility: 4000, rain: 7 },
    freezing_rain: { cloud: 1, visibility: 5000, rain: 2.5, freezing: true },
    rain_showers: { cloud: 0.6, visibility: 8000, showers: 4 },
    light_snow: { cloud: 0.95, visibility: 6000, snow: 0.5 },
    snow: { cloud: 1, visibility: 1200, snow: 2.5 },
    snow_grains: { cloud: 0.95, visibility: 5000, snow: 0.3, grains: true },
    snow_showers: { cloud: 0.65, visibility: 5000, snow: 1.2, showery: true },
    thunderstorm: { cloud: 0.9, visibility: 6000, showers: 9, storm: 0.6 },
    thunderstorm_hail: { cloud: 0.9, visibility: 5000, showers: 6, storm: 0.6, hail: true },
    severe_thunderstorm: { cloud: 1, visibility: 3000, showers: 22, storm: 1 },
};

/* A forced state, plus forced wind and temperature, as a sample would carry it. */
export function presetSample(state, { windSpeed = 8, windDirection = 270, temperature = 10, gusts = null } = {}) {
    const p = STATES[state] ?? STATES.clear;
    const snowy = (p.snow ?? 0) > 0;
    const t = snowy || p.freezing ? Math.min(temperature, 0) : temperature;

    return {
        state,
        cloud_cover: p.cloud,
        rain: (p.rain ?? 0) / 4,
        showers: (p.showers ?? 0) / 4,
        snowfall: (p.snow ?? 0) / 4,
        precipitation: ((p.rain ?? 0) + (p.showers ?? 0)) / 4 + ((p.snow ?? 0) / 4) * 0.7,
        wind_speed: windSpeed,
        wind_gusts: gusts ?? windSpeed * 1.6 + (p.storm ? 25 : 0),
        wind_direction: windDirection,
        temperature: t,
        visibility: p.visibility,
    };
}

/*
 * The quarter-hour series, interpolated to the second: the sphere never sees the
 * data « fall » at a refresh. Numbers interpolate linearly; the KIND of sky is
 * that of the nearest sample, and its change is smoothed downstream (densities
 * fade over a minute).
 */
const NUMERIC = ['cloud_cover', 'precipitation', 'rain', 'showers', 'snowfall', 'wind_speed', 'wind_gusts', 'temperature', 'visibility'];

export function interpolateSeries(series, current, atSeconds) {
    if (!Array.isArray(series) || series.length === 0) {
        return current;
    }

    if (atSeconds <= series[0].at) {
        return series[0];
    }

    const last = series[series.length - 1];

    if (atSeconds >= last.at) {
        return last;
    }

    for (let i = 1; i < series.length; i++) {
        const b = series[i];

        if (atSeconds <= b.at) {
            const a = series[i - 1];
            const t = (atSeconds - a.at) / (b.at - a.at);
            const out = { ...(t < 0.5 ? a : b), at: atSeconds };

            for (const key of NUMERIC) {
                if (typeof a[key] === 'number' && typeof b[key] === 'number') {
                    out[key] = lerp(a[key], b[key], t);
                }
            }

            /* A bearing goes the short way round: 350° → 10° passes through north. */
            const delta = ((((b.wind_direction - a.wind_direction) % 360) + 540) % 360) - 180;
            out.wind_direction = (a.wind_direction + delta * t + 360) % 360;

            return out;
        }
    }

    return last;
}

/* --- Physics (research §2.4) -------------------------------------------------- */

/* Marshall–Palmer median diameter, mm, for a rain rate in mm/h. */
export const dropDiameter = (rate) => 0.9 * Math.max(rate, 0.05) ** 0.21;

/* Atlas et al. (1973), terminal velocity of a drop of diameter D mm, m/s. */
export const dropSpeed = (diameter) => Math.max(0.8, 9.65 - 10.3 * Math.exp(-0.6 * diameter));

/* Hail, D in cm: v ≈ 9·D^0.8 m/s (Pruppacher & Klett). */
export const hailSpeed = (diameterCm) => 9 * diameterCm ** 0.8;

/*
 * The angle a falling particle makes with the vertical, in radians: the wind
 * carries it sideways while it falls at its own speed. A drizzle drop at 1 m/s
 * lies down in a breeze; a big drop stays nearly upright.
 */
export const fallAngle = (windMetresPerSecond, fallMetresPerSecond) => Math.atan(windMetresPerSecond / fallMetresPerSecond);

/*
 * The screen-horizontal component of a wind given its meteorological bearing
 * (the direction it blows FROM). The observer faces south, so east is on the
 * left: a westerly (270°) pushes towards the left, an easterly to the right, and a
 * north or south wind pushes nothing sideways.
 */
export const screenWind = (speed, bearing) => Math.sin((bearing * Math.PI) / 180) * speed;

/*
 * Light particles — snowflakes, grains, drizzle — fall at about a metre a
 * second, so a strong wind lays them almost flat: true, and unreadable, a sphere
 * of horizontal lines. Their sideways drift saturates at 60° from the vertical
 * (tan 60° ≈ 1.73), smoothly — a breeze still leans them as physics says, a gale
 * no longer flattens them — and the wind is still read in the gust streaks.
 */
export const READABLE_TILT_DEGREES = 60;
const READABLE_TAN = Math.tan((READABLE_TILT_DEGREES * Math.PI) / 180);

export const readableDrift = (fall, wind) => READABLE_TAN * fall * Math.tanh(wind / (READABLE_TAN * fall));

/* Flake size, mm: big wet aggregates near 0 °C, fine crystals in the deep cold. */
export const flakeSize = (temperature) => lerp(2, 8, smoothstep(-10, 0, temperature));

export const flakeSpeed = (temperature) => lerp(0.55, 1.15, smoothstep(-10, 0, temperature));

/* The diameter of the sphere stands for this much air, so speeds stay physical. */
export const COLUMN_METRES = 3.2;

/*
 * The visual parameters for one sample. Pure: the renderer smooths them over
 * time, this only says where they are heading.
 */
export function visualTargets(sample) {
    const kind = STATES[sample.state] ?? STATES.clear;
    const cloud = clamp01(sample.cloud_cover ?? 0);
    const rainRate = Math.max(0, ((sample.rain ?? 0) + (sample.showers ?? 0)) * 4);
    const snowRate = Math.max(0, (sample.snowfall ?? 0) * 4);
    const temperature = sample.temperature ?? 10;
    const wind = Math.max(0, sample.wind_speed ?? 0) / 3.6;
    const gusts = Math.max(0, (sample.wind_gusts ?? 0) - (sample.wind_speed ?? 0)) / 3.6;
    const visibility = sample.visibility ?? 20000;
    const sideways = screenWind(wind, sample.wind_direction ?? 270);

    const rainy = !kind.drizzle && (rainRate > 0.02 || (kind.rain ?? 0) > 0 || (kind.showers ?? 0) > 0) && !(kind.snow > 0);
    const drizzly = !!kind.drizzle;
    const snowy = (kind.snow ?? 0) > 0 && !kind.grains;
    const grainy = !!kind.grains;
    const haily = !!kind.hail;

    const effectiveRain = drizzly ? Math.max(rainRate, 0.15) : Math.max(rainRate, rainy ? 0.6 : 0);
    const diameter = drizzly ? 0.35 : dropDiameter(effectiveRain);
    const rainFall = dropSpeed(diameter);
    const snowFall = grainy ? 1.6 : flakeSpeed(temperature);
    const hailFall = hailSpeed(1.2);

    return {
        cloud,
        light: 1 - 0.65 * cloud ** 1.5,
        softness: cloud * cloud,
        size: 1 + 0.3 * smoothstep(0.6, 1, cloud) + 0.35 * clamp01(Math.log10(10000 / Math.max(visibility, 50)) / 2)
            + 0.22 * clamp01((temperature - 25) / 7) - 0.12 * clamp01((3 - temperature) / 8),
        fog: clamp01(Math.log10(10000 / Math.max(visibility, 50)) / 2) * (kind.fog ? 1 : 0.7),
        rain: rainy ? clamp01(0.18 + 0.82 * (effectiveRain / 25) ** 0.6) : 0,
        drizzle: drizzly ? clamp01(0.35 + 0.65 * (effectiveRain / 1.5) ** 0.6) : 0,
        dropLength: rainFall,
        rainFall,
        rainTilt: fallAngle(sideways, drizzly ? 1.1 : rainFall),
        snow: snowy ? clamp01(0.2 + 0.8 * (snowRate / 3) ** 0.6) : 0,
        grains: grainy ? 0.7 : 0,
        flake: grainy ? 1.5 : flakeSize(temperature),
        snowFall,
        snowTilt: Math.atan(readableDrift(snowFall, sideways) / snowFall),
        hail: haily ? 0.8 : 0,
        hailFall,
        windX: sideways,
        gustiness: clamp01(gusts / 8),
        showery: kind.showers || kind.showery ? clamp01(((sample.showers ?? 0) + 0.1) / ((sample.precipitation ?? 0) + 0.1)) : 0,
        storm: kind.storm ?? 0,
        freezing: kind.freezing ? 1 : 0,
        heat: clamp01((temperature - 25) / 7),
        cold: clamp01((3 - temperature) / 8),
        temperature,
    };
}

/*
 * Which of the four depths the light sits at, by cloud cover: in front of the
 * halos when the sky is clear, behind all three when it is overcast. Five points
 * of hysteresis either side, so a sky hesitating on a threshold does not make
 * the sphere swap planes back and forth.
 */
export const PLANES = [6, 4, 2, 0];
const PLANE_EDGES = [0.3, 0.5, 0.7];

export function planeFor(cloud, previous) {
    const index = (c) => PLANE_EDGES.filter((edge) => c >= edge).length;

    if (previous === undefined || previous === null) {
        return PLANES[index(cloud)];
    }

    const current = PLANES.indexOf(previous);
    const up = index(cloud - 0.05);
    const down = index(cloud + 0.05);

    if (up > current) {
        return PLANES[up];
    }

    if (down < current) {
        return PLANES[down];
    }

    return previous;
}

/* First-order filter: never follows a number by steps. */
export function approach(current, target, dt, tau) {
    if (tau <= 0) {
        return target;
    }

    return current + (target - current) * (1 - Math.exp(-dt / tau));
}

export const WIND_WORDS = (kmh) => (kmh < 10 ? 'calme' : kmh < 30 ? 'léger' : kmh < 50 ? 'modéré' : kmh < 75 ? 'fort' : 'tempête');

export function bearingWord(bearing) {
    const names = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];

    return names[Math.round(bearing / 45) % 8];
}
