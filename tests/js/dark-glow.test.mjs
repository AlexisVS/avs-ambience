import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DARK_ALPHA, radialEnvelope, radialTerms } from '../../resources/js/renderer.js';
import { darkBodyColour, oklchToLinearInGamut, skyAt, sunColour } from '../../resources/js/sky.js';

/*
 * In the dark theme a light is a glow on a night page, not a lamp (Alexis,
 * 2026-12-20: « la couleur est pas adapté pour le mode dark »). Its brightest
 * point is bounded against the darkest host page, the OS's oklab(0.15 0 −0.02):
 *   - body text (#CDD4E2) laid over it keeps 4.5:1 (WCAG 1.4.3);
 *   - it stays under 3:1 against the page (WCAG 1.4.11): it never reads as an
 *     object on screen, only as light in the background.
 * The first bound is the tighter one: a relative luminance of 0.106.
 */
const encode = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const decode = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (srgb) => 0.2126 * decode(srgb[0]) + 0.7152 * decode(srgb[1]) + 0.0722 * decode(srgb[2]);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const page = oklchToLinearInGamut({ l: 0.15, c: 0.02, h: 270 }).map(encode);
const text = [0xcd, 0xd4, 0xe2].map((v) => v / 255);
const BREATH = 1.075;
const night = skyAt(new Date(2026, 11, 22, 18, 30), 50.9, 4.4);
const INTENSITY = { sun: 1, moon: 0.85, glow: 0.5 };

/*
 * The canvas composites premultiplied: body × emission over the page × (1 − 0.22 × emission).
 * The widest bloom (softness 1) at full light is the worst case: a grey sky only dims the light.
 */
function peak(kind, colour) {
    const emission = radialEnvelope(radialTerms(kind, 1).dark, 0) * BREATH * INTENSITY[kind];
    const body = oklchToLinearInGamut(darkBodyColour(kind, colour)).map(encode);

    return luminance(body.map((v, i) => Math.min(1, v * emission + page[i] * (1 - DARK_ALPHA * emission))));
}

const bodies = [
    ...[-10, -4, 0, 3, 6, 10, 12.8, 15, 30, 51, 60, 90].map((altitude) => ['sun', `sun at ${altitude}°`, sunColour(altitude)]),
    ['moon', 'full moon', night.moon.colour],
    ['glow', 'glow', night.glow.colour],
];

test('in the dark theme no light outshines body text\'s legibility nor reads as an object', () => {
    for (const [kind, label, colour] of bodies) {
        const brightest = peak(kind, colour);

        assert.ok(contrast(luminance(text), brightest) >= 4.5, `${label}: text over it ${contrast(luminance(text), brightest).toFixed(2)}:1`);
        assert.ok(contrast(brightest, luminance(page)) < 3, `${label}: against the page ${contrast(brightest, luminance(page)).toFixed(2)}:1`);
    }
});

test('the dark sun is still a light: brighter than the page it sits on', () => {
    for (const [kind, label, colour] of bodies.filter(([kind]) => kind === 'sun')) {
        assert.ok(contrast(peak(kind, colour), luminance(page)) >= 1.4, label);
    }
});

test('without WebGL the colours are drawn as they are: sRGB already, never encoded twice', async () => {
    const { fallbackGradient } = await import('../../resources/js/engine.js');
    const colour = [0.9, 0.8, 0.5];

    for (const dark of [false, true]) {
        assert.match(fallbackGradient({ kind: 'sun', weight: 1, bodyRgb: colour, discRgb: colour }, dark), /rgb\(230 204 128 \//);
    }
});
