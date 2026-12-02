/*
 * Lightning: the channel, and the schedule that keeps it gentle.
 *
 * The channel is built by midpoint displacement — split a segment, push its
 * middle sideways by ±d, halve d, repeat — with branches born on some midpoints.
 * A real flash re-strikes the same channel 3–4 times, 40–80 ms apart.
 *
 * The schedule is where accessibility is decided (WCAG 2.3.1, research §2.6):
 * the sphere in immersion is larger than the 341 × 256 px area a flash is judged
 * on, so it may not flash more than three times in any second. Each strike is
 * therefore TWO pulses at most, 70 ms apart, and strikes are never closer than
 * six seconds — at most two flashes in any one-second window, and a soft rise and
 * fall rather than a white square wave. No red or orange in the flash.
 */

export const MAX_SEGMENTS = 48;
export const MIN_SECONDS_BETWEEN_STRIKES = 6;
export const PULSE_GAP_SECONDS = 0.07;
export const PULSES_PER_STRIKE = 2;

export function seededRandom(seed) {
    let s = (seed >>> 0) || 1;

    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;

        return ((s >>> 0) % 1000000) / 1000000;
    };
}

/* Segments as [x1, y1, x2, y2, intensity] in sphere units (radius 1, y up). */
export function boltChannel(seed) {
    const random = seededRandom(seed);
    const segments = [];
    const top = { x: (random() - 0.5) * 0.5, y: 0.95 };
    const bottom = { x: top.x + (random() - 0.5) * 0.9, y: -0.95 };

    const grow = (a, b, displacement, depth, intensity) => {
        if (segments.length >= MAX_SEGMENTS) {
            return;
        }

        if (depth === 0) {
            segments.push([a.x, a.y, b.x, b.y, intensity]);

            return;
        }

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.hypot(dx, dy) || 1;
        const offset = (random() - 0.5) * 2 * displacement;
        const mid = { x: (a.x + b.x) / 2 - (dy / length) * offset, y: (a.y + b.y) / 2 + (dx / length) * offset };

        grow(a, mid, displacement / 2, depth - 1, intensity);

        if (intensity > 0.6 && depth <= 3 && random() < 0.3) {
            const turn = (random() < 0.5 ? -1 : 1) * (25 + random() * 10) * (Math.PI / 180);
            const reach = (0.3 + random() * 0.3) * Math.hypot(b.x - mid.x, b.y - mid.y) * 2;
            const heading = Math.atan2(b.y - mid.y, b.x - mid.x) + turn;
            const end = { x: mid.x + Math.cos(heading) * reach, y: mid.y + Math.sin(heading) * reach };

            grow(mid, end, displacement / 3, Math.max(depth - 2, 0), 0.4);
        }

        grow(mid, b, displacement / 2, depth - 1, intensity);
    };

    grow(top, bottom, 0.35, 5, 1);

    return segments;
}

/*
 * The brightness of a strike `t` seconds after it began, 0..1: two pulses, each
 * a 25 ms rise and a 140 ms fall, the second at 60 % of the first.
 */
export function strikeEnvelope(t) {
    let value = 0;

    for (let pulse = 0; pulse < PULSES_PER_STRIKE; pulse++) {
        const local = t - pulse * PULSE_GAP_SECONDS;
        const peak = pulse === 0 ? 1 : 0.6;

        if (local >= 0 && local < 0.025) {
            value = Math.max(value, peak * (local / 0.025));
        } else if (local >= 0.025) {
            value = Math.max(value, peak * Math.exp(-(local - 0.025) / 0.07));
        }
    }

    return value < 0.002 ? 0 : value;
}

/*
 * The waiting time before the next strike: exponential (strikes are a Poisson
 * process), mean shorter as the storm is stronger, and never under six seconds.
 */
export function nextStrikeDelay(random, stormLevel) {
    const mean = 20 - 12 * Math.max(0, Math.min(1, stormLevel));

    return MIN_SECONDS_BETWEEN_STRIKES + -Math.log(1 - random() * 0.999) * (mean - MIN_SECONDS_BETWEEN_STRIKES * 0.5);
}

/*
 * The worst one-second window of a schedule, in flashes: each pulse is one rise
 * and one fall, a « flash » in WCAG's sense. Used by the verification script.
 */
export function worstFlashesPerSecond(strikeTimes) {
    const pulses = strikeTimes.flatMap((t) => Array.from({ length: PULSES_PER_STRIKE }, (_, k) => t + k * PULSE_GAP_SECONDS));
    let worst = 0;

    for (const start of pulses) {
        worst = Math.max(worst, pulses.filter((p) => p >= start && p < start + 1).length);
    }

    return worst;
}
