/*
 * The weather sphere as a loop: what each frame needs from the sky, the weather
 * and the theme, drawn onto one of two stages.
 *
 *   lab      the ambience laboratory (ui-map §0.7): the application's background
 *            re-composed as DOM layers (canvas, dusk, three halos) so that a light
 *            can pass behind, between or in front of the halos;
 *   overlay  every page of the panel: the page's own background stays exactly as
 *            it is (ADR-0040), the lights float over it and under the content, and
 *            the top bar — which repaints the background to hide what scrolls
 *            beneath it — gets a copy of the lights it covers.
 *
 * Nothing of the theme is redefined: the halos read the same CSS variables the
 * page does. In weather mode only, the engine slides those variables between
 * their light and dark values, so the page darkens with the sun.
 */

import { createRenderer, EXTENT } from './renderer.js';
import { backgroundMix, BACKGROUND_GLIDE_SECONDS, blendHue, canvasColour, clamp01, duskGradient, interfaceTheme, lerp, oklchToLinearInGamut, skyAt, smoothstep, sunDiscColour } from './sky.js';
import { approach, COLUMN_METRES, PLANES, planeFor, readableDrift, visualTargets } from './weather.js';
import { boltChannel, nextStrikeDelay, seededRandom, strikeEnvelope } from './lightning.js';

const PLANE_Z = { 0: 8, 2: 20, 4: 40, 6: 60 };
const LIGHTS = ['sun', 'moon', 'glow'];
const INTENSITY = { sun: 1, moon: 0.85, glow: 0.5 };
const METRE = 2 / COLUMN_METRES;
const MAX_STEP_SECONDS = 0.05;

const LIGHT_THEME = { haloL: 0.72, haloC: 1, veil: 1 };
const DARK_THEME = { haloL: 0.33, haloC: 1.35, veil: 0.55 };

/*
 * `fps` while something moves (particles, gusts, a storm), `stillFps` when only
 * the slow breathing of the light is left: periods of 5 to 14 s need no thirty
 * images a second. Every image drawn under a pane of glass makes the browser blur
 * that pane again — measured as half the cost of the sphere — so a light behind
 * glass runs slower still (`glassFps`, `glassStillFps`): the pane blurs it to a
 * soft glow anyway. `resolution` renders the application's light at 60 % of its
 * size: a light with no edge loses nothing to the upscale, and the shader does a
 * third of the work.
 */
export const DENSITIES = {
    application: { size: 0.2, minPx: 110, maxPx: 230, particles: 0.4, particleSize: 1.7, exposure: 0.055, fps: 30, stillFps: 12, glassFps: 20, glassStillFps: 8, resolution: 0.6, flash: 0.55 },
    immersion: { size: 0.36, minPx: 170, maxPx: 560, particles: 1, particleSize: 1, exposure: 0.04, fps: 60, stillFps: 60, glassFps: 30, glassStillFps: 20, resolution: 1.25, flash: 0.85 },
};

const toSrgb = (linear) => linear.map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));

/* Slow, smooth, never periodic: two incommensurable sines through a soft gate. */
const slowNoise = (t, seed) => 0.5 + 0.3 * Math.sin(t * 0.37 + seed) + 0.2 * Math.sin(t * 0.151 + seed * 2.7);

/*
 * A storm turns every light to the same violet in both themes. The first law
 * turned the HUE from the sun's yellow (≈ 85°) towards violet (≈ 280°): the two
 * are half a wheel apart, so halfway the short way round passed through red —
 * the storm read rose on a pale page. The mix is now made in OKLab, where yellow
 * and violet meet in grey, and the violet takes over as the storm builds.
 */
const STORM = { l: 0.62, c: 0.13, h: 290 };

function mixLab(from, to, amount) {
    const ab = ({ c, h }) => [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
    const [a1, b1] = ab(from);
    const [a2, b2] = ab(to);
    const a = lerp(a1, a2, amount);
    const b = lerp(b1, b2, amount);

    return { l: lerp(from.l, to.l, amount), c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

function tintedColour(base, kind, sky) {
    let { l, c, h } = mixLab(base, STORM, smoothstep(0, 0.6, sky.storm) * 0.9);

    c *= 1 - 0.55 * sky.cloud ** 1.2 * (1 - 0.6 * sky.storm) - 0.3 * sky.fog;

    if (sky.heat > 0) {
        const k = kind === 'sun' ? sky.heat : sky.heat * 0.4;
        h = blendHue(h, 55, k);
        c += (0.17 - c) * k * 0.8;
    }

    if (sky.cold > 0) {
        h = blendHue(h, 240, sky.cold);
        c += (Math.min(c, 0.03) - c) * sky.cold;
        l += (0.95 - l) * sky.cold * 0.5;
    }

    return { l: clamp01(l), c: Math.max(0, c), h };
}

/*
 * The light theme's ring (the moon, the glow) is a coloured veil on a pale page: it must stay darker
 * than the page to be seen at all. A grey sky makes it darker still, never paler —
 * by an overcast noon the ring is the one thing on screen that says « grey ».
 */
function ringColour(colour, sky) {
    return {
        l: lerp(0.78, 0.58, clamp01(sky.cloud * 1.1)) - 0.06 * clamp01((0.6 - colour.l) * 2) - 0.1 * sky.storm,
        c: Math.min(0.18, Math.max(0.035, colour.c * 1.6 + 0.04 * (1 - sky.cloud))),
        h: colour.h,
    };
}

function fallbackGradient(light, dark) {
    const body = toSrgb(light.bodyRgb).map((v) => Math.round(v * 255)).join(' ');
    const ring = toSrgb(light.ringRgb).map((v) => Math.round(v * 255)).join(' ');
    const w = light.weight;
    const pct = (k) => `${((k / EXTENT) * 100).toFixed(1)}%`;

    if (!dark && light.discRgb) {
        const disc = light.discRgb.map((v) => Math.round(v * 255)).join(' ');

        return `radial-gradient(circle closest-side, rgb(${disc} / ${(0.78 * w).toFixed(3)}) 0%, rgb(${disc} / ${(0.55 * w).toFixed(3)}) ${pct(0.6)}, rgb(${disc} / ${(0.16 * w).toFixed(3)}) ${pct(1.15)}, transparent ${pct(1.8)})`;
    }

    return dark
        ? `radial-gradient(circle closest-side, rgb(${body} / ${(0.7 * w).toFixed(3)}) 0%, rgb(${body} / ${(0.42 * w).toFixed(3)}) ${pct(0.7)}, rgb(${body} / ${(0.12 * w).toFixed(3)}) ${pct(1.25)}, transparent ${pct(2.4)})`
        : `radial-gradient(circle closest-side, rgb(${ring} / ${(0.05 * w).toFixed(3)}) 0%, rgb(${ring} / ${(0.06 * w).toFixed(3)}) ${pct(0.55)}, rgb(${ring} / ${(0.55 * w).toFixed(3)}) ${pct(0.85)}, rgb(${ring} / ${(0.1 * w).toFixed(3)}) ${pct(1.15)}, transparent ${pct(1.8)})`;
}

function lightElement(renderer, name) {
    const element = renderer ? document.createElement('canvas') : document.createElement('div');
    element.className = 'amb-light';
    element.dataset.ambLight = name;
    element.setAttribute('aria-hidden', 'true');

    return element;
}

function copyInto(target, source, pixels) {
    if (target.width !== pixels) {
        target.width = pixels;
        target.height = pixels;
    }

    const context = target.getContext('2d');
    context.clearRect(0, 0, pixels, pixels);
    context.drawImage(source, 0, 0);
}

function place(element, x, y, side, opacity, z = null) {
    element.style.width = `${side}px`;
    element.style.height = `${side}px`;
    element.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    element.style.opacity = opacity.toFixed(4);

    if (z !== null) {
        element.style.zIndex = String(z);
    }
}

/* --- Stage: the laboratory, with its four depths between the halos --------- */

function labStage(root, renderer) {
    const scene = root.querySelector('[data-amb-scene]');
    const layers = {};

    for (const name of LIGHTS) {
        const elements = [0, 1].map(() => scene.appendChild(lightElement(renderer, name)));
        layers[name] = { elements, plane: null, previousPlane: null, fade: 1 };
    }

    return {
        size: () => ({ width: scene.clientWidth || window.innerWidth, height: scene.clientHeight || window.innerHeight }),
        begin() {},
        theme(vars) {
            for (const [key, value] of Object.entries(vars ?? {})) {
                root.style.setProperty(key, value);
            }
        },
        hide(name) {
            layers[name].elements.forEach((element) => (element.style.opacity = '0'));
        },
        paint(name, { light, geometry, source, pixels, sky, rawDt, fadeSpeed, dark }) {
            const layer = layers[name];
            const plane = planeFor(sky.cloud, layer.plane);

            if (layer.plane === null) {
                layer.plane = plane;
                layer.fade = 1;
            } else if (plane !== layer.plane) {
                layer.previousPlane = layer.plane;
                layer.plane = plane;
                layer.fade = 0;
            }

            layer.fade = Math.min(1, layer.fade + fadeSpeed * rawDt);
            const [front, back] = layer.elements;
            const x = (light.x / 100) * geometry.width - geometry.side / 2;
            const y = (light.y / 100) * geometry.height - geometry.side / 2;
            place(front, x, y, geometry.side, layer.fade, PLANE_Z[layer.plane]);
            place(back, x, y, geometry.side, layer.fade < 1 ? 1 - layer.fade : 0, PLANE_Z[layer.previousPlane ?? layer.plane]);

            for (const target of layer.fade < 1 ? [front, back] : [front]) {
                if (source) {
                    copyInto(target, source, pixels);
                } else {
                    target.style.backgroundImage = fallbackGradient(light, dark > 0.5);
                }
            }
        },
        planes: () => Object.fromEntries(LIGHTS.map((n) => [n, layers[n].plane])),
        underGlass: () => false,
    };
}

/* --- Stage: every page, over the background and under the content ---------- */

/* The glass surfaces of theme.css: what re-blurs when the sphere behind it moves. */
const GLASS_SELECTOR = '.fi-section:not(.fi-section-not-contained), .fi-ta-ctn, .fi-simple-main, .fi-wi-stats-overview-stat, .fi-tabs, .avs-surface';

/*
 * The top bar paints the page's background (canvas + halos, fixed to the
 * viewport) so that what scrolls under it is hidden — and that paint hides the
 * lights too. Rather than a seam where a light meets the bar, the bar carries a
 * clipped copy of the lights, drawn at the same viewport coordinates: its pixels
 * stay those of the page behind it, lights included. Livewire may re-render the
 * bar; the copy is re-attached on the next frame.
 */
function overlayStage(root, renderer, { mirrorSelector = '.fi-topbar-ctn', themeTarget = document.body } = {}) {
    const layers = {};
    let wrap = null;
    let bar = null;
    let barRect = null;

    for (const name of LIGHTS) {
        layers[name] = { main: root.appendChild(lightElement(renderer, name)), mirror: null };
    }

    function attachMirror() {
        const host = document.querySelector(mirrorSelector);

        if (!host) {
            return null;
        }

        if (!wrap || !wrap.isConnected || wrap.parentElement !== host) {
            wrap = document.createElement('div');
            wrap.className = 'amb-sky-mirror';
            wrap.setAttribute('aria-hidden', 'true');

            for (const name of LIGHTS) {
                layers[name].mirror = wrap.appendChild(lightElement(renderer, name));
            }

            host.prepend(wrap);
        }

        return host;
    }

    let themed = false;
    let glassCheckedAt = -Infinity;
    let behindGlass = false;

    return {
        size: () => ({ width: root.clientWidth || window.innerWidth, height: root.clientHeight || window.innerHeight }),
        begin() {
            bar = attachMirror();
            barRect = bar ? bar.getBoundingClientRect() : null;
        },
        theme(vars) {
            if (vars) {
                for (const [key, value] of Object.entries(vars)) {
                    themeTarget.style.setProperty(key, value);
                }

                themed = true;
            } else if (themed) {
                for (const key of ['--amb-canvas', '--amb-halo-l', '--amb-halo-c', '--amb-veil', '--amb-dusk']) {
                    themeTarget.style.removeProperty(key);
                }

                themed = false;
            }
        },
        hide(name) {
            layers[name].main.style.opacity = '0';
            layers[name].box = null;

            if (layers[name].mirror) {
                layers[name].mirror.style.opacity = '0';
            }
        },
        paint(name, { light, geometry, source, pixels, dark }) {
            const { main, mirror } = layers[name];
            const x = (light.x / 100) * geometry.width - geometry.side / 2;
            const y = (light.y / 100) * geometry.height - geometry.side / 2;
            const paintOne = (target) => (source ? copyInto(target, source, pixels) : (target.style.backgroundImage = fallbackGradient(light, dark > 0.5)));

            place(main, x, y, geometry.side, 1);
            paintOne(main);
            /* The whole square, transparent edges included: that is what the browser re-blurs. */
            layers[name].box = { x, y, side: geometry.side };

            if (!mirror) {
                return;
            }

            const crosses = barRect && barRect.height > 0
                && x < barRect.right && x + geometry.side > barRect.left
                && y < barRect.bottom && y + geometry.side > barRect.top;

            if (!crosses) {
                mirror.style.opacity = '0';

                return;
            }

            place(mirror, x - barRect.left, y - barRect.top, geometry.side, 1);
            paintOne(mirror);
        },
        planes: () => Object.fromEntries(LIGHTS.map((n) => [n, 'overlay'])),
        /* Re-measured once a second at most: does any visible light lie behind a pane of glass? */
        underGlass() {
            const now = performance.now();

            if (now - glassCheckedAt < 1000) {
                return behindGlass;
            }

            glassCheckedAt = now;
            const boxes = LIGHTS.map((n) => layers[n].box).filter(Boolean);
            const panes = document.querySelectorAll(GLASS_SELECTOR);
            behindGlass = false;

            for (const pane of panes) {
                const r = pane.getBoundingClientRect();

                if (boxes.some((b) => b.x < r.right && b.x + b.side > r.left && b.y < r.bottom && b.y + b.side > r.top)) {
                    behindGlass = true;
                    break;
                }
            }

            return behindGlass;
        },
    };
}

/* --- The loop ---------------------------------------------------------------- */

/* The ambience's grey hue of the moment, read from the page every two seconds. */
function computedNeutralHue() {
    let cached = 70;
    let readAt = -Infinity;

    return () => {
        const now = performance.now();

        if (now - readAt > 2000) {
            readAt = now;
            const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--amb-h-neutral'));
            cached = Number.isFinite(value) ? value : cached;
        }

        return cached;
    };
}

export function createSphere(root, { stage = 'lab', inputs, onFrame, onTheme, initialTheme = null, neutralHue = computedNeutralHue(), themesBackground = true } = {}) {
    const renderer = createRenderer();
    const surface = stage === 'overlay' ? overlayStage(root, renderer) : labStage(root, renderer);
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const random = seededRandom(20261113);
    const seeds = Object.fromEntries(LIGHTS.map((name) => [name, random() * 10]));

    const state = {
        smoothed: null,
        mix: null,
        offsets: { rain: [0, 0], drizzle: [0, 0], snow: [0, 0], hail: [0, 0], grains: [0, 0], drift: 0 },
        time: 0,
        last: null,
        lastDrawn: 0,
        theme: null,
        nextStrike: 4,
        strikeAt: -100,
        bolt: [],
        running: false,
        frame: 0,
        handle: 0,
        lively: true,
    };

    function smooth(targets, dt, fast) {
        if (state.smoothed === null) {
            state.smoothed = { ...targets };

            return state.smoothed;
        }

        const tau = (key) => {
            if (fast) {
                return 1.2;
            }

            if (['rain', 'drizzle', 'snow', 'grains', 'hail', 'fog', 'freezing', 'storm'].includes(key)) {
                return 20;
            }

            return key === 'size' ? 600 : 90;
        };

        for (const [key, value] of Object.entries(targets)) {
            state.smoothed[key] = approach(state.smoothed[key] ?? value, value, dt, tau(key));
        }

        return state.smoothed;
    }

    /* The flip of the interface at −3° is a step of the background: glide it. */
    function glideMix(target, dt) {
        if (state.mix === null) {
            state.mix = { ...target };

            return state.mix;
        }

        state.mix.dark = approach(state.mix.dark, target.dark, dt, BACKGROUND_GLIDE_SECONDS);
        state.mix.dusk = approach(state.mix.dusk, target.dusk, dt, BACKGROUND_GLIDE_SECONDS);

        return state.mix;
    }

    function themeVariables(mix, sunX) {
        const t = mix.dark;
        const canvas = canvasColour(mix, neutralHue());

        return {
            '--amb-canvas': `oklch(${canvas.l.toFixed(4)} ${canvas.c.toFixed(4)} ${canvas.h.toFixed(2)})`,
            '--amb-halo-l': lerp(LIGHT_THEME.haloL, DARK_THEME.haloL, t).toFixed(4),
            '--amb-halo-c': lerp(LIGHT_THEME.haloC, DARK_THEME.haloC, t).toFixed(4),
            '--amb-veil': `calc(var(--amb-veil-base, 0.5) * ${lerp(LIGHT_THEME.veil, DARK_THEME.veil, t).toFixed(4)})`,
            '--amb-dusk': duskGradient(mix, sunX),
        };
    }

    function lightGeometry(density) {
        const { width, height } = surface.size();
        const diameter = Math.max(density.minPx, Math.min(density.maxPx, Math.min(width, height) * density.size));

        return { width, height, diameter, side: diameter * EXTENT };
    }

    function particleLayers(sky, density) {
        const count = (key, max) => sky[key] * max * density.particles * (key === 'rain' ? 1 - 0.75 * sky.showery * (1 - slowNoise(state.time / 9, 3)) : 1);
        const gusty = sky.windX * (1 + 1.4 * sky.gust);
        const direction = (fall, x = gusty) => {
            const length = Math.hypot(x, fall) || 1;

            return [x / length, -fall / length];
        };

        return [
            { type: 0, count: count('rain', 560), offset: state.offsets.rain, direction: direction(sky.rainFall), length: Math.hypot(gusty, sky.rainFall) * density.exposure * METRE, sizePx: 1.3 },
            { type: 4, count: count('drizzle', 620), offset: state.offsets.drizzle, direction: [0, -1], sizePx: 1.5, opacity: 0.8 },
            { type: 1, count: count('snow', 320), offset: state.offsets.snow, direction: [0, -1], sizePx: 2 + sky.flake * 0.6, sway: 0.03 + 0.02 * sky.flake / 8 },
            { type: 3, count: count('grains', 300), offset: state.offsets.grains, direction: [0, -1], sizePx: 2.2 },
            { type: 2, count: count('hail', 130), offset: state.offsets.hail, direction: [0, -1], sizePx: 3.6 },
        ].map((layer) => ({ ...layer, sizePx: layer.sizePx * density.particleSize }));
    }

    const lightDrift = readableDrift;

    function integrate(sky, dt) {
        const gusty = sky.windX * (1 + 1.4 * sky.gust);
        const add = (key, fall, x = gusty) => {
            state.offsets[key] = [state.offsets[key][0] + x * METRE * dt, state.offsets[key][1] + fall * METRE * dt];
        };

        add('rain', sky.rainFall);
        add('drizzle', 1.1, lightDrift(1.1, gusty));
        add('snow', sky.snowFall * 0.8, lightDrift(sky.snowFall * 0.8, gusty));
        add('grains', 1.6, lightDrift(1.6, gusty));
        add('hail', sky.hailFall);
        state.offsets.drift += gusty * METRE * dt * 0.2;
    }

    function lightning(sky, motion, density) {
        if (!motion || sky.storm < 0.05) {
            return 0;
        }

        if (state.time >= state.nextStrike) {
            state.strikeAt = state.time;
            state.bolt = boltChannel(Math.floor(random() * 1e9));
            state.nextStrike = state.time + nextStrikeDelay(random, sky.storm);
        }

        return strikeEnvelope(state.time - state.strikeAt) * Math.min(1, sky.storm * 1.4) * density.flash;
    }

    function frame(now) {
        state.handle = requestAnimationFrame(frame);
        const input = inputs();
        const density = DENSITIES[input.density] ?? DENSITIES.immersion;
        const reduced = reducedQuery.matches;
        const glass = surface.underGlass();
        const fps = state.lively ? (glass ? density.glassFps : density.fps) : (glass ? density.glassStillFps : density.stillFps);
        const interval = reduced ? 1000 : 1000 / fps;

        if (state.last !== null && now - state.lastDrawn < interval - 2) {
            return;
        }

        const rawDt = state.last === null ? 0 : (now - state.last) / 1000;
        state.last = now;
        state.lastDrawn = now;
        /* Back from a hidden tab: the sky has moved on (no jump — positions are functions of the clock), particles have not. */
        const dt = Math.min(rawDt, MAX_STEP_SECONDS);
        const motion = reduced ? 0 : 1;

        const sky = smooth(visualTargets(input.sample), rawDt, input.fast);
        sky.gust = sky.gustiness * smoothstep(0.55, 0.9, slowNoise(state.time / 3.5, 1.7));

        if (motion) {
            state.time += dt;
            integrate(sky, dt);
        }

        sky.flash = lightning(sky, motion, density);
        sky.bolt = state.bolt;
        sky.time = state.time;
        sky.motion = motion;
        sky.drift = state.offsets.drift;
        state.lively = sky.rain + sky.drizzle + sky.snow + sky.grains + sky.hail > 0.01 || sky.storm > 0.05 || sky.gust > 0.02;

        const lights = skyAt(input.date, input.latitude, input.longitude);
        const systemDark = darkQuery.matches;
        let theme;

        if (input.mode === 'weather') {
            theme = interfaceTheme(lights.sun.altitude, state.theme ?? initialTheme);
        } else {
            theme = input.mode === 'system' ? (systemDark ? 'dark' : 'light') : input.mode;
        }

        if (theme !== state.theme) {
            state.theme = theme;
            onTheme?.(theme, input.mode);
        }

        const mix = glideMix(backgroundMix(input.mode, lights.sun.altitude, systemDark, theme), rawDt);
        sky.dark = mix.dark;
        surface.theme(themesBackground || input.mode === 'weather' ? themeVariables(mix, lights.sun.x) : null);

        surface.begin();
        const geometry = lightGeometry(density);
        const fadeSpeed = input.fast ? 1 / 2 : 1 / 20;
        const pixels = Math.round(geometry.side * Math.min(window.devicePixelRatio || 1, density.resolution));
        sky.particles = particleLayers(sky, density);

        for (const name of LIGHTS) {
            const light = lights[name];
            const colour = tintedColour(light.colour, name, sky);
            light.bodyRgb = toSrgb(oklchToLinearInGamut(colour));
            light.ringRgb = toSrgb(oklchToLinearInGamut(ringColour(colour, sky)));
            light.discRgb = name === 'sun' ? toSrgb(oklchToLinearInGamut(sunDiscColour(colour, sky))) : null;
            light.intensity = INTENSITY[name];
            light.seed = seeds[name];

            if (light.weight < 0.002) {
                surface.hide(name);
                continue;
            }

            const source = renderer ? renderer.draw(pixels, light, sky) : null;
            surface.paint(name, { light, geometry, source, pixels, sky, rawDt, fadeSpeed, dark: mix.dark });
        }

        state.frame += 1;
        onFrame?.({ lights, sky, mix, theme, planes: surface.planes(), engine: renderer ? 'webgl2' : 'css', reduced, sample: input.sample, lively: state.lively });
    }

    let destroyed = false;

    function start() {
        if (destroyed || state.running) {
            return;
        }

        state.running = true;
        state.last = null;
        state.handle = requestAnimationFrame(frame);
    }

    function stop() {
        state.running = false;
        cancelAnimationFrame(state.handle);
    }

    /* A hidden tab costs nothing: some browsers keep rAF alive, so stop it ourselves. */
    const followVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', followVisibility);

    /* stop() pauses (a visible tab starts it again); destroy() ends it: nothing restarts it. */
    function destroy() {
        destroyed = true;
        stop();
        document.removeEventListener('visibilitychange', followVisibility);
    }

    return {
        start,
        stop,
        destroy,
        engine: renderer ? 'webgl2' : 'css',
        resetSmoothing: () => {
            state.smoothed = null;
            state.mix = null;
        },
        get frames() {
            return state.frame;
        },
        get theme() {
            return state.theme;
        },
    };
}

export { PLANES };
