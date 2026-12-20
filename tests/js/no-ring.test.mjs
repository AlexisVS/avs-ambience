import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BODY_FRAGMENT, DARK_ALPHA, EXTENT, moonShade, radialEnvelope, radialTerms } from '../../resources/js/renderer.js';
import { fallbackGradient } from '../../resources/js/engine.js';

/*
 * Alexis, 2026-12-20: « je veux pas d'anneaux, faut pas d'anneaux ». Every light
 * of the sphere is full at its centre and only fades outwards: its radial profile
 * never rises again. Checked for each body, each theme (and the glide between
 * the two), each sky from clear to overcast and fog (the softness).
 */
const KINDS = ['sun', 'moon', 'glow'];
const SOFTNESS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const DARKNESS = [0, 0.1, 0.5, 0.75, 1];

/* The first radius where the profile rises again (a ring, or a rim), or null. */
function riseIn(profile) {
    let previous = profile(0);

    for (let r = 0.01; r <= EXTENT; r += 0.01) {
        const value = profile(r);

        if (value > previous + 1e-9) {
            return r;
        }

        previous = value;
    }

    return null;
}

const alphaProfile = (kind, soft, dark) => {
    const terms = radialTerms(kind, soft);

    return (r) => (1 - dark) * radialEnvelope(terms.light, r) + dark * DARK_ALPHA * radialEnvelope(terms.dark, r);
};

test('the checker sees the ring the light theme used to draw', () => {
    const smoothstep = (a, b, x) => {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));

        return t * t * (3 - 2 * t);
    };
    const oldRing = (r) => 0.62 * Math.exp(-0.5 * ((r - 0.85) / 0.12) ** 2) + 0.06 * (1 - smoothstep(0, 1, r)) + 0.1 * Math.exp(-(((r - 1.15) / 0.4) ** 2));

    assert.notEqual(riseIn(oldRing), null);
});

test('no light is a ring: full at the centre, fading outwards, in every theme and every sky', () => {
    for (const kind of KINDS) {
        for (const soft of SOFTNESS) {
            for (const dark of DARKNESS) {
                const profile = alphaProfile(kind, soft, dark);

                assert.equal(riseIn(profile), null, `${kind}, softness ${soft}, darkness ${dark}`);
                assert.ok(profile(0) > 0, `${kind} shows at its centre`);
            }
        }
    }
});

test('every term of a light is centred on it: none sits on a radius', () => {
    for (const kind of KINDS) {
        for (const soft of SOFTNESS) {
            const terms = radialTerms(kind, soft);

            for (const [amplitude, scale, power] of [...terms.light, ...terms.dark]) {
                assert.ok(amplitude >= 0 && scale > 0 && power > 0, `${kind}, softness ${soft}: ${amplitude}, ${scale}, ${power}`);
            }
        }
    }
});

test('the moon\'s phase is a shade that only falls outwards, at every phase, in both themes', () => {
    for (const soft of SOFTNESS) {
        for (const dark of DARKNESS) {
            const profile = alphaProfile('moon', soft, dark);

            for (let rimLit = 0; rimLit <= 1.0001; rimLit += 0.05) {
                assert.equal(riseIn((r) => profile(r) * moonShade(rimLit, r)), null, `softness ${soft}, darkness ${dark}, rim lit ${rimLit.toFixed(2)}`);
            }
        }
    }

    assert.ok(moonShade(0, 1) < 0.2, 'the unlit side does dim: the phase shows');
});

test('the shader draws each light from those terms, with no band around a radius', () => {
    assert.match(BODY_FRAGMENT, /uLightTerms/);
    assert.match(BODY_FRAGMENT, /uDarkTerms/);
    assert.match(BODY_FRAGMENT, /envelope\(uLightTerms, r\) \* phaseShade \* light/);
    assert.match(BODY_FRAGMENT, /envelope\(uDarkTerms, r\) \* phaseShade \* light/);
    assert.match(BODY_FRAGMENT, /moonLit\(normalize\(p[^*]*\* 0\.86\)\) \* smoothstep\(0\.0, /, 'the shade reads the rim by direction only');
    assert.doesNotMatch(BODY_FRAGMENT, /\(\s*r\s*-\s*[\d.]/, 'a band around a radius: (r - r0)');
    assert.doesNotMatch(BODY_FRAGMENT, /\(\s*rq\s*-\s*[\d.]/, 'a band around a radius: (rq - r0)');
});

test('without WebGL, no light is a ring either', () => {
    const opacities = (gradient) => [...gradient.matchAll(/\/ ([\d.]+)\)/g)].map((match) => Number(match[1]));
    const colour = [0.9, 0.8, 0.5];

    for (const kind of KINDS) {
        for (const dark of [false, true]) {
            const gradient = fallbackGradient({ kind, weight: 1, bodyRgb: colour, discRgb: colour, tintRgb: colour, ringRgb: colour }, dark);
            const stops = opacities(gradient);

            assert.ok(stops.length >= 3, gradient);
            stops.slice(1).forEach((value, i) => assert.ok(value <= stops[i], `${kind}, ${dark ? 'dark' : 'light'}: ${stops.join(', ')}`));
        }
    }
});
