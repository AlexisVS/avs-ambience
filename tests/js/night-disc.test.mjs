import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nightDiscColour, skyAt, sunColour, sunDiscColour } from '../../resources/js/sky.js';

const clear = { cloud: 0, storm: 0 };
const overcast = { cloud: 1, storm: 0 };
const sky = skyAt(new Date(2027, 0, 15, 19, 0), 50.9, 4.4);
const hueDistance = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

for (const kind of ['moon', 'glow']) {
    const colour = sky[kind].colour;

    test(`by a clear sky the light theme's ${kind} is a pale disc of cold light`, () => {
        const disc = nightDiscColour(colour, clear);

        assert.ok(disc.l >= 0.8 && disc.l <= 0.9, `L ${disc.l.toFixed(3)}`);
        assert.ok(disc.c >= 0.03 && disc.c <= 0.08, `C ${disc.c.toFixed(3)}`);
        assert.equal(disc.h, colour.h);
    });

    test(`the ${kind} is never taken for the sun, nor for the host's amber « yours »`, () => {
        const disc = nightDiscColour(colour, clear);

        assert.ok(hueDistance(disc.h, 72) >= 120, 'amber « à toi », oklch(0.78 0.16 72)');

        for (const altitude of [-10, -4, 0, 3, 10, 30, 90]) {
            assert.ok(hueDistance(disc.h, sunDiscColour(sunColour(altitude), clear).h) >= 120, `sun at ${altitude}°`);
        }
    });

    test(`a grey sky makes the ${kind} darker and greyer, never paler`, () => {
        const bright = nightDiscColour(colour, clear);
        const grey = nightDiscColour(colour, overcast);

        assert.ok(grey.l < bright.l - 0.08, `L ${grey.l.toFixed(3)} vs ${bright.l.toFixed(3)}`);
        assert.ok(grey.c < bright.c);
    });
}
