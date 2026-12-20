/*
 * The weather sphere behind every page of the panel, and the « météo » theme.
 *
 * Loaded on every page. Two jobs, independent of each other:
 *
 *   - the theme: in weather mode the interface turns dark when the sun sinks
 *     below −3° (hysteresis ±0.25°), and back. The decision before the first
 *     paint is head-theme.js's; this keeps it true while the page stays open.
 *   - the sphere, when the profile has not switched it off: the real sun, moon
 *     and antisolar glow of the person's place, carrying the real sky of the
 *     quarter-hour, over the page's background and under its content.
 *
 * A pinned moment (data-pinned, window.avsAmbienceAt) freezes both on that
 * instant, under a clear sky: no weather is fetched for it.
 *
 * The laboratory runs its own sphere; on its page this file does nothing.
 */

import { sunPosition } from './astronomy.js';
import { cachedSkyFor, displayedThemeMode, interfaceTheme, pinnedDate, skyPlaceKey } from './sky.js';
import { interpolateSeries, presetSample } from './weather.js';

const MODE_KEY = 'avs:theme:mode';
const WEATHER_KEY = 'avs:theme:weather';
const FILAMENT_KEY = 'filament:theme:mode';
const SKY_CACHE_KEY = 'avs:ambience:sky';
const SKY_CACHE_MS = 10 * 60 * 1000;
const THEME_CHECK_MS = 60 * 1000;

const read = (store, key) => {
    try {
        return window[store].getItem(key);
    } catch {
        return null;
    }
};

const write = (store, key, value) => {
    try {
        window[store].setItem(key, value);
    } catch {
        /* Private window or full storage: the page still works, it just forgets. */
    }
};

const defaultMode = () => getComputedStyle(document.documentElement).getPropertyValue('--default-theme-mode').trim() || 'system';

export function currentMode() {
    const html = document.documentElement;

    return displayedThemeMode({
        weather: read('localStorage', MODE_KEY) === 'weather',
        dataTheme: html.getAttribute('data-theme'),
        darkClass: html.classList.contains('dark'),
        stored: read('localStorage', FILAMENT_KEY),
        fallback: defaultMode(),
    });
}

/*
 * The sun decided a theme: write it where Filament reads it, apply the class at
 * once (Alpine may not have started yet), and tell Filament's store.
 */
export function applyWeatherTheme(theme) {
    write('localStorage', WEATHER_KEY, theme);

    const isDark = document.documentElement.classList.contains('dark');

    if (read('localStorage', FILAMENT_KEY) === theme && isDark === (theme === 'dark')) {
        return;
    }

    write('localStorage', FILAMENT_KEY, theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.dispatchEvent(new CustomEvent('theme-changed', { detail: theme }));
}

function where(root) {
    const latitude = Number(root?.dataset.latitude ?? window.avsAmbienceWhere?.latitude);
    const longitude = Number(root?.dataset.longitude ?? window.avsAmbienceWhere?.longitude);

    return {
        latitude: Number.isFinite(latitude) ? latitude : 50.85,
        longitude: Number.isFinite(longitude) ? longitude : 4.35,
    };
}

/* Without the sphere the theme still follows the sun, checked once a minute. */
function driveThemeAlone(place, pinned) {
    const check = () => {
        if (currentMode() !== 'weather' || document.hidden) {
            return;
        }

        const altitude = sunPosition(pinned ?? new Date(), place.latitude, place.longitude).altitude;
        applyWeatherTheme(interfaceTheme(altitude, read('localStorage', WEATHER_KEY)));
    };

    window.addEventListener('avs-theme-mode', check);
    document.addEventListener('visibilitychange', check);
    setInterval(check, THEME_CHECK_MS);
}

async function fetchSky(url, place) {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });

    if (!response.ok) {
        throw new Error(String(response.status));
    }

    const body = await response.json();
    write('sessionStorage', SKY_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), place: skyPlaceKey(place), body }));

    return body;
}

function cachedSky(place) {
    try {
        return cachedSkyFor(JSON.parse(read('sessionStorage', SKY_CACHE_KEY) ?? 'null'), place, Date.now(), SKY_CACHE_MS);
    } catch {
        return null;
    }
}

async function bootSphere(root, place, pinned) {
    const { createSphere } = await import('./engine.js');
    const data = { weather: null, ...place };
    const density = root.dataset.density === 'immersion' ? 'immersion' : 'application';
    let mode = currentMode();

    const refreshMode = () => {
        mode = currentMode();
    };

    window.addEventListener('theme-changed', () => queueMicrotask(refreshMode));
    window.addEventListener('avs-theme-mode', refreshMode);
    window.addEventListener('storage', refreshMode);
    /* A host that switches its theme in place, without telling us (the OS's data-theme). */
    new MutationObserver(refreshMode).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });

    const accept = (body) => {
        data.weather = body?.weather ?? null;

        if (Number.isFinite(body?.latitude) && Number.isFinite(body?.longitude)) {
            data.latitude = body.latitude;
            data.longitude = body.longitude;
        }
    };

    const skyUrl = pinned ? null : root.dataset.skyUrl;
    const cached = skyUrl ? cachedSky(place) : null;
    let lastFrame = null;

    if (cached) {
        accept(cached);
    }

    const sphere = createSphere(root, {
        stage: 'overlay',
        themesBackground: false,
        initialTheme: read('localStorage', WEATHER_KEY),
        inputs: () => {
            const date = pinned ?? new Date();
            const sample = data.weather
                ? interpolateSeries(data.weather.series, data.weather.current, date.valueOf() / 1000)
                : presetSample('clear');

            return { date, latitude: data.latitude, longitude: data.longitude, sample, mode, density, fast: false };
        },
        onFrame: (frame) => {
            lastFrame = frame;
        },
        onTheme: (theme, inMode) => {
            if (inMode === 'weather') {
                applyWeatherTheme(theme);
            }
        },
    });

    const ready = () => root.setAttribute('data-amb-ready', '');

    if (cached || !skyUrl) {
        ready();
    } else {
        fetchSky(skyUrl, place)
            .then((body) => {
                accept(body);
                sphere.resetSmoothing();
            })
            .catch(() => {})
            .finally(ready);
    }

    const refresh = setInterval(() => {
        if (!document.hidden && skyUrl) {
            fetchSky(skyUrl, place).then(accept).catch(() => {});
        }
    }, SKY_CACHE_MS);

    sphere.start();

    /* A page replaced in place (an expired session's 419) ends the sphere for good: destroy(). */
    const destroy = () => {
        clearInterval(refresh);
        sphere.destroy();
    };

    /* For the verification scripts: the sky the last frame drew. */
    window.ambienceSphere = { sphere, data, destroy, get mode() { return mode; }, get lastFrame() { return lastFrame; } };
}

function boot() {
    if (document.querySelector('[data-amb-lab]')) {
        return;
    }

    const root = document.querySelector('[data-amb-sky]');
    const place = where(root);
    const pinned = pinnedDate(root?.dataset.pinned ?? window.avsAmbienceAt);

    if (!root) {
        driveThemeAlone(place, pinned);

        return;
    }

    bootSphere(root, place, pinned).catch((error) => {
        console.warn('Sphère météo : démarrage impossible.', error);
        driveThemeAlone(place, pinned);
    });
}

boot();
