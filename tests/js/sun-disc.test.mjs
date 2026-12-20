import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sunColour, sunDiscColour } from '../../resources/js/sky.js';

const clear = { cloud: 0, storm: 0 };
const overcast = { cloud: 1, storm: 0 };
const altitudes = [-10, -4, 0, 1, 3, 6, 10, 12.8, 15, 30, 51, 60, 90];

/*
 * The light theme's sun sits on a pale page next to the host's accents (the OS's
 * amber « à toi » is oklch(0.78 0.16 72)): it must read as light, never as one
 * of them — paler, and less saturated.
 */
test('by a clear sky the light theme\'s sun is a pale disc, never an accent\'s saturation', () => {
    for (const altitude of altitudes) {
        const disc = sunDiscColour(sunColour(altitude), clear);

        assert.ok(disc.l >= 0.86, `L ${disc.l.toFixed(3)} at ${altitude}°`);
        assert.ok(disc.c <= 0.13, `C ${disc.c.toFixed(3)} at ${altitude}°`);
        assert.ok(disc.c >= 0.06, `a white disc on a white page says nothing: C ${disc.c.toFixed(3)} at ${altitude}°`);
    }
});

test('the disc keeps the sun\'s own hue, from the red of the horizon to the yellow of noon', () => {
    for (const altitude of altitudes) {
        assert.equal(sunDiscColour(sunColour(altitude), clear).h, sunColour(altitude).h);
    }
});

test('a grey sky makes the disc darker and greyer, never paler', () => {
    for (const altitude of altitudes) {
        const bright = sunDiscColour(sunColour(altitude), clear);
        const grey = sunDiscColour(sunColour(altitude), overcast);

        assert.ok(grey.l < bright.l - 0.08, `L ${grey.l.toFixed(3)} vs ${bright.l.toFixed(3)} at ${altitude}°`);
        assert.ok(grey.c < bright.c, `C at ${altitude}°`);
    }
});
