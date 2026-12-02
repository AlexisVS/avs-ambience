#!/usr/bin/env node
/*
 * Proves the weather sphere's astronomy and physics against known values, with
 * nothing but Node: the repository has no JavaScript test runner, and this keeps
 * it that way. Run by tests/Feature/Ambience/AmbienceAstronomyTest.php.
 *
 *   node scripts/verify-ambience-astronomy.mjs
 *
 * Exit code 0 and a final « OK » line when every check holds; 1 otherwise, each
 * failure named.
 */

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { brightLimbOnScreen, moonIllumination, moonPosition, sunEvents, sunPosition } from '../resources/js/astronomy.js';
import { project, skyAt, interfaceTheme, backgroundMix, sunColour, BACKGROUND_GLIDE_SECONDS, DARK_SIDE_MIN, LIGHT_SIDE_MAX } from '../resources/js/sky.js';
import { approach, dropSpeed, fallAngle, interpolateSeries, planeFor, READABLE_TILT_DEGREES, screenWind, visualTargets, presetSample, STATES } from '../resources/js/weather.js';
import { boltChannel, nextStrikeDelay, seededRandom, strikeEnvelope, worstFlashesPerSecond, MIN_SECONDS_BETWEEN_STRIKES } from '../resources/js/lightning.js';

const BRUSSELS = [50.85, 4.35];
const failures = [];
let checks = 0;

function check(name, ok, detail = '') {
    checks += 1;
    console.log(`${ok ? '  ok ' : 'FAIL '} ${name}${detail ? ` — ${detail}` : ''}`);

    if (!ok) {
        failures.push(name);
    }
}

const minutesBetween = (a, b) => Math.abs(a.valueOf() - b.valueOf()) / 60000;
const local = (d) => d.toLocaleTimeString('fr-BE', { timeZone: 'Europe/Brussels' });

/* 1. Sunrise and sunset at the solstices, Brussels (timeanddate.com, USNO): ±2 min. */
const solstices = [
    ['21 juin 2026', '2026-06-21T00:00:00+02:00', '2026-06-21T05:29:00+02:00', '2026-06-21T22:00:00+02:00'],
    ['21 décembre 2026', '2026-12-21T00:00:00+01:00', '2026-12-21T08:44:00+01:00', '2026-12-21T16:39:00+01:00'],
];

for (const [label, day, rise, set] of solstices) {
    const events = sunEvents(new Date(day), ...BRUSSELS);
    check(`lever ${label}`, minutesBetween(events.sunrise.rise, new Date(rise)) <= 2, `${local(events.sunrise.rise)} (référence ${local(new Date(rise))})`);
    check(`coucher ${label}`, minutesBetween(events.sunrise.set, new Date(set)) <= 2, `${local(events.sunrise.set)} (référence ${local(new Date(set))})`);
}

/*
 * 2. Moon phases on dated events of 2026 (eclipses fall on syzygies): the disc is
 * full or dark there, and the extreme of the lit fraction falls within 20 minutes
 * of the published instant of the new or full moon.
 */
const phases = [
    ['pleine lune du 3 mars 2026 (éclipse totale)', '2026-03-03T11:38Z', 'full'],
    ['pleine lune du 28 août 2026 (éclipse partielle)', '2026-08-28T04:18Z', 'full'],
    ['nouvelle lune du 17 février 2026 (éclipse annulaire)', '2026-02-17T12:01Z', 'new'],
    ['nouvelle lune du 12 août 2026 (éclipse totale)', '2026-08-12T17:37Z', 'new'],
];

for (const [label, at, kind] of phases) {
    const t0 = Date.parse(at);
    const { fraction } = moonIllumination(new Date(t0));
    let extreme = { score: -Infinity, minute: 0 };

    for (let minute = -360; minute <= 360; minute++) {
        const f = moonIllumination(new Date(t0 + minute * 60000)).fraction;
        const score = kind === 'full' ? f : -f;

        if (score > extreme.score) {
            extreme = { score, minute };
        }
    }

    const disc = kind === 'full' ? fraction > 0.995 : fraction < 0.005;
    check(label, disc && Math.abs(extreme.minute) <= 20, `fraction ${fraction.toFixed(4)}, extrême à ${extreme.minute >= 0 ? '+' : ''}${extreme.minute} min`);
}

const waxing = moonIllumination(new Date('2026-11-13T17:00Z'));
check('croissant du 13 novembre 2026, croissant et grandissant', waxing.fraction > 0.08 && waxing.fraction < 0.3 && waxing.phase < 0.25, `fraction ${waxing.fraction.toFixed(3)}, phase ${waxing.phase.toFixed(3)}`);

/* The apparent altitude carries the refraction: at sunrise the upper limb touches the horizon. */
{
    const rise = sunEvents(new Date('2026-12-21T00:00:00+01:00'), ...BRUSSELS).sunrise.rise;
    const apparent = sunPosition(rise, ...BRUSSELS).altitude;
    check('réfraction : au lever, le centre apparent est à environ −0,3°', apparent > -0.45 && apparent < -0.2, `${apparent.toFixed(3)}°`);
}

/* 3. The bright limb faces the sun, on screen. */
let limbWorst = 1;

for (let h = 0; h < 48; h++) {
    const at = new Date(Date.UTC(2026, 10, 13, 12) + h * 1800000);
    const sun = sunPosition(at, ...BRUSSELS);
    const moon = moonPosition(at, ...BRUSSELS);

    if (moon.altitude < 5 || Math.abs(((moon.azimuth - sun.azimuth + 540) % 360) - 180) > 100) {
        continue;
    }

    const limb = brightLimbOnScreen(moonIllumination(at), moon);
    const s = project(sun.azimuth, sun.altitude);
    const m = project(moon.azimuth, moon.altitude);
    const towards = [s.x - m.x, (s.y - m.y) * (900 / 1440)];
    const length = Math.hypot(...towards);
    limbWorst = Math.min(limbWorst, (limb.x * towards[0] + limb.y * towards[1]) / length);
}

check('le côté éclairé de la lune regarde le soleil à l\'écran', limbWorst > 0.5, `cosinus minimal ${limbWorst.toFixed(2)}`);

/* 4. No jump: 24 h at the minute, on four days, every light continuous. */
for (const day of ['2026-03-20', '2026-06-21', '2026-09-22', '2026-12-21']) {
    let previous = null;
    let worstPosition = 0;
    let worstWeight = 0;

    for (let minute = 0; minute <= 1440; minute++) {
        const at = new Date(new Date(`${day}T00:00:00+01:00`).valueOf() + minute * 60000);
        const sky = skyAt(at, ...BRUSSELS);

        if (previous) {
            for (const name of ['sun', 'moon', 'glow']) {
                const a = previous[name];
                const b = sky[name];
                const visible = Math.max(a.weight, b.weight);

                if (visible > 0.001) {
                    worstPosition = Math.max(worstPosition, Math.hypot(b.x - a.x, b.y - a.y));
                }

                worstWeight = Math.max(worstWeight, Math.abs(b.weight - a.weight));
            }
        }

        previous = sky;
    }

    /* 0.4 % of the screen per minute is the course itself; a jump would be tens of %. */
    check(`aucun saut le ${day}`, worstPosition < 0.4 && worstWeight < 0.05, `position ${worstPosition.toFixed(3)} %/min, poids ${worstWeight.toFixed(4)}/min`);
}

/*
 * 4b. Where a light crosses north while visible — the midnight sun over Tromsø —
 * its projected x wraps from one edge to the other; its weight must be nil there.
 */
{
    let previous = null;
    let worst = 0;

    for (let minute = 0; minute <= 1440; minute++) {
        const sky = skyAt(new Date(Date.parse('2026-06-21T00:00:00+02:00') + minute * 60000), 69.65, 18.96);

        if (previous && Math.max(sky.sun.weight, previous.sun.weight) > 0.001) {
            worst = Math.max(worst, Math.hypot(sky.sun.x - previous.sun.x, sky.sun.y - previous.sun.y));
        }

        previous = sky;
    }

    check('soleil de minuit à Tromsø : aucun saut au passage du nord', worst < 0.4, `pas maximal ${worst.toFixed(3)} %/min`);
}

/* 5. The old canvas bug: 21 December, 17:00–18:00 — the list of lights never changes. */
{
    let worst = 0;
    let previous = null;

    for (let s = 0; s <= 3600; s += 10) {
        const sky = skyAt(new Date(Date.parse('2026-12-21T17:00:00+01:00') + s * 1000), ...BRUSSELS);

        if (previous) {
            for (const name of ['sun', 'moon', 'glow']) {
                if (Math.max(sky[name].weight, previous[name].weight) > 0.001) {
                    worst = Math.max(worst, Math.hypot(sky[name].x - previous[name].x, sky[name].y - previous[name].y));
                }
            }
        }

        previous = sky;
    }

    check('21 décembre 17 h – 18 h, toutes les 10 s : aucune téléportation', worst < 0.1, `pas maximal ${worst.toFixed(4)} % d'écran`);
}

/* 6. Colour and background are continuous too. */
{
    let worstL = 0;

    for (let alt = -15; alt < 90; alt += 0.05) {
        worstL = Math.max(worstL, Math.abs(sunColour(alt + 0.05).l - sunColour(alt).l), Math.abs(sunColour(alt + 0.05).h - sunColour(alt).h) / 100);
    }

    /* Continuous on each side of the interface's flip; the flip itself is glided in time. */
    let worstDark = 0;
    let worstDusk = 0;
    let lightestDark = 1;
    let darkestLight = 0;

    for (const theme of ['light', 'dark']) {
        for (let alt = -20; alt < 20; alt += 0.05) {
            const a = backgroundMix('weather', alt, false, theme);
            const b = backgroundMix('weather', alt + 0.05, false, theme);
            worstDark = Math.max(worstDark, Math.abs(b.dark - a.dark));
            worstDusk = Math.max(worstDusk, Math.abs(b.dusk - a.dusk));

            if (theme === 'light') {
                darkestLight = Math.max(darkestLight, a.dark);
            } else {
                lightestDark = Math.min(lightestDark, a.dark);
            }
        }
    }

    let mix = backgroundMix('weather', -3.1, false, 'light').dark;
    const target = backgroundMix('weather', -3.1, false, 'dark').dark;
    let seconds = 0;

    while (Math.abs(target - mix) > 0.1 * Math.abs(target - backgroundMix('weather', -3.1, false, 'light').dark)) {
        mix = approach(mix, target, 1 / 30, BACKGROUND_GLIDE_SECONDS);
        seconds += 1 / 30;
    }

    check('couleur du soleil continue en élévation', worstL < 0.01, `pas maximal ${worstL.toFixed(4)}`);
    check('fond continu en élévation de chaque côté de la bascule (mode météo)', worstDark < 0.02 && worstDusk < 0.02, `pas maximal ${worstDark.toFixed(4)}, crépuscule ${worstDusk.toFixed(4)}`);
    /* The bounds are the contrast floors, written as numbers: canvas L ≥ 0.87 under dark text, ≤ 0.34 under light text. */
    check('le fond reste du côté du texte : clair sous une interface claire, sombre sous une sombre', darkestLight <= 0.11 && lightestDark >= 0.74 && LIGHT_SIDE_MAX <= 0.11 && DARK_SIDE_MIN >= 0.74, `clair jusqu'à ${darkestLight.toFixed(2)}, sombre dès ${lightestDark.toFixed(2)}`);
    check('la bascule du fond est un fondu de plus d\'une seconde, jamais une coupe', seconds > 1.5 && seconds < 4, `${seconds.toFixed(2)} s pour 90 %`);
}

/* 7. The interface flips once at −3°, with hysteresis. */
{
    const theme = (alts) => alts.reduce((acc, alt) => interfaceTheme(alt, acc), null);
    check('interface sombre sous −3°', theme([0, -3.3]) === 'dark' && theme([0, -2.9]) === 'light');
    check('hystérésis : un soleil qui hésite à −3° ne fait pas clignoter l\'interface', theme([0, -3.3, -2.9, -3.1, -2.8]) === 'dark' && theme([-5, -2.7]) === 'light');
}

/* 8. Physics. */
check('vitesse terminale d\'une goutte de 2 mm ≈ 6,5 m/s (Atlas)', Math.abs(dropSpeed(2) - 6.48) < 0.2, `${dropSpeed(2).toFixed(2)} m/s`);
check('angle = atan(vent / chute) : 6,5 m/s de vent sur 6,5 m/s de chute = 45°', Math.abs((fallAngle(6.5, 6.5) * 180) / Math.PI - 45) < 1e-9);
check('un vent d\'ouest (270°) pousse vers la gauche, l\'est', screenWind(10, 270) < -9.99 && screenWind(10, 90) > 9.99 && Math.abs(screenWind(10, 180)) < 1e-9);
{
    const breeze = { ...presetSample('drizzle', { windSpeed: 20 }) };
    const downpour = { ...presetSample('rain', { windSpeed: 20 }) };
    check('une bruine se couche plus qu\'une pluie forte dans le même vent', Math.abs(visualTargets(breeze).rainTilt) > Math.abs(visualTargets(downpour).rainTilt), `${(Math.abs(visualTargets(breeze).rainTilt) * 57.3).toFixed(0)}° contre ${(Math.abs(visualTargets(downpour).rainTilt) * 57.3).toFixed(0)}°`);
}
{
    const gale = visualTargets(presetSample('snow', { windSpeed: 110, temperature: -2 }));
    const breeze = visualTargets(presetSample('snow', { windSpeed: 3, temperature: -2 }));
    const deg = 180 / Math.PI;
    const physical = (fallAngle(screenWind(110 / 3.6, 270), gale.snowFall) * 180) / Math.PI;
    check(`la neige par grand vent penche, sans se coucher : au plus ${READABLE_TILT_DEGREES}°`, Math.abs(gale.snowTilt * deg) <= 60 && READABLE_TILT_DEGREES <= 60 && Math.abs(gale.snowTilt * deg) > 45, `${Math.abs(gale.snowTilt * deg).toFixed(1)}° affichés pour ${Math.abs(physical).toFixed(0)}° physiques`);
    const breezePhysical = Math.abs(fallAngle(screenWind(3 / 3.6, 270), breeze.snowFall)) * deg;
    check('dans une brise légère la neige penche, à 5° près, comme le dit la physique', Math.abs(Math.abs(breeze.snowTilt * deg) - breezePhysical) < 5, `${Math.abs(breeze.snowTilt * deg).toFixed(1)}° pour ${breezePhysical.toFixed(1)}°`);
}

check('dix-neuf états du ciel, orage fort compris', Object.keys(STATES).length === 19 && 'severe_thunderstorm' in STATES);
check('plan : devant par ciel clair, derrière par ciel couvert, hystérésis de 5 points', planeFor(0.1) === 6 && planeFor(0.9) === 0 && planeFor(0.32, 6) === 6 && planeFor(0.36, 6) === 4);
{
    const series = [{ at: 0, cloud_cover: 0, wind_direction: 350, rain: 0, temperature: 0 }, { at: 900, cloud_cover: 1, wind_direction: 10, rain: 1, temperature: 2 }];
    const mid = interpolateSeries(series, null, 450);
    check('la série au quart d\'heure s\'interpole, le vent par le chemin court', Math.abs(mid.cloud_cover - 0.5) < 1e-9 && (Math.abs(mid.wind_direction) < 1e-9 || Math.abs(mid.wind_direction - 360) < 1e-9));
}

/* 9. Lightning stays under WCAG 2.3.1: never more than three flashes in a second. */
{
    const random = seededRandom(7);
    const strikes = [];
    let t = 0;

    for (let i = 0; i < 400; i++) {
        t += nextStrikeDelay(random, 1);
        strikes.push(t);
    }

    const gaps = strikes.slice(1).map((s, i) => s - strikes[i]);
    check('éclairs : au plus 3 flashs par seconde (WCAG 2.3.1)', worstFlashesPerSecond(strikes) <= 3, `${worstFlashesPerSecond(strikes)} au pire`);
    check('éclairs : jamais moins de 6 s entre deux frappes', Math.min(...gaps) >= MIN_SECONDS_BETWEEN_STRIKES, `${Math.min(...gaps).toFixed(2)} s au plus court`);
    check('éclair : l\'enveloppe retombe à zéro avant 0,5 s', strikeEnvelope(0.5) === 0 && strikeEnvelope(0.02) > 0.5);
    const channel = boltChannel(42);
    check('éclair : un canal de 32 à 48 segments, du haut vers le bas', channel.length >= 32 && channel.length <= 48 && channel[0][1] > 0.9, `${channel.length} segments`);
}

/*
 * 10. The « météo » theme decided in <head> before the first paint: an ES5 copy
 * of the sun's altitude, inlined by the panel. It must agree with astronomy.js,
 * and decide the same way as the engine.
 */
{
    const source = readFileSync(new URL('../resources/js/head-theme.js', import.meta.url), 'utf8');
    const storage = new Map();
    const classes = new Set();
    const sandbox = {
        window: { localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) }, avsAmbienceWhere: { latitude: 50.9, longitude: 4.4 } },
        document: { documentElement: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } } },
        Date,
        Math,
    };
    vm.runInNewContext(source, sandbox);
    const head = sandbox.window.avsWeatherTheme;
    let worst = 0;

    for (let minute = 0; minute < 365 * 1440; minute += 997) {
        const at = new Date(Date.parse('2026-01-01T00:00:00Z') + minute * 60000);
        worst = Math.max(worst, Math.abs(head.sunAltitude(at, 50.85, 4.35) - sunPosition(at, 50.85, 4.35).altitude));
    }

    check('le thème météo du <head> calcule le même soleil que astronomy.js', worst < 0.01, `écart maximal ${worst.toFixed(5)}°`);
    const sequence = [0, -3.3, -2.9, -3.1, -2.8, -2.7, -3.3];
    check('le <head> et le moteur décident pareil, hystérésis comprise', sequence.every((_, i) => {
        const prev = i === 0 ? null : sequence.slice(0, i).reduce((acc, alt) => interfaceTheme(alt, acc), null);

        return head.decide(sequence[i], prev) === interfaceTheme(sequence[i], prev);
    }));

    storage.set('avs:theme:mode', 'weather');
    storage.set('avs:theme:weather', 'light');
    vm.runInNewContext(source, sandbox);
    const decided = storage.get('filament:theme:mode');
    check('en mode météo, le <head> écrit sa décision là où Filament lit, et pose la classe', (decided === 'dark') === classes.has('dark') && ['light', 'dark'].includes(decided), `filament:theme:mode = ${decided}`);
}

console.log(`\n${checks - failures.length}/${checks} vérifications`);

if (failures.length > 0) {
    console.log(`ÉCHEC : ${failures.join(' · ')}`);
    process.exit(1);
}

console.log('OK');
