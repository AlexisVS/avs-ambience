<?php

declare(strict_types=1);

use Alexisvs\Ambience\SeasonalClockAmbience;

$at = static fn (string $iso): DateTimeImmutable => new DateTimeImmutable($iso, new DateTimeZone('UTC'));

/**
 * The year is walked as one full turn of the colour wheel, anchored on the
 * winter solstice. Each season therefore reaches the wheel by a different route:
 * spring climbs through teal, autumn falls through deep red. A discrete
 * season enum would jump overnight; this cannot.
 */
it('walks the whole colour wheel across the year', function (string $date, float $expected) use ($at): void {
    $hue = (new SeasonalClockAmbience)->resolve($at($date.' 12:00:00'))->neutralHue;

    expect($hue)->toBeGreaterThan($expected - 12.0)
        ->and($hue)->toBeLessThan($expected + 12.0);
})->with([
    'solstice d\'hiver → bleu froid' => ['2026-12-21', 265.0],
    'équinoxe de printemps → sarcelle' => ['2026-03-21', 176.0],
    'solstice d\'été → or' => ['2026-06-21', 86.0],
    'équinoxe d\'automne → rouge profond' => ['2026-09-21', 356.0],
]);

it('never jumps: two consecutive days stay within a couple of degrees', function () use ($at): void {
    $source = new SeasonalClockAmbience;
    $biggestStep = 0.0;

    for ($day = 0; $day < 365; $day++) {
        $today = $source->resolve($at('2026-01-01 12:00:00')->modify("+{$day} days"))->neutralHue;
        $tomorrow = $source->resolve($at('2026-01-01 12:00:00')->modify('+'.($day + 1).' days'))->neutralHue;

        $step = abs($tomorrow - $today);
        $biggestStep = max($biggestStep, min($step, 360.0 - $step));
    }

    expect($biggestStep)->toBeLessThan(2.0);
});

it('is deterministic — the same instant always yields the same palette', function () use ($at): void {
    $source = new SeasonalClockAmbience;
    $instant = $at('2026-09-11 18:30:00');

    expect($source->resolve($instant))->toEqual($source->resolve($instant));
});

it('lets the hour drive presence, not hue', function () use ($at): void {
    $source = new SeasonalClockAmbience;
    $night = $source->resolve($at('2026-06-21 03:00:00'));
    $noon = $source->resolve($at('2026-06-21 14:00:00'));

    expect($noon->veil)->toBeGreaterThan($night->veil)
        ->and(abs($noon->neutralHue - $night->neutralHue))->toBeLessThan(2.0);
});

it('keeps every produced palette inside its own invariants, all year, every hour', function () use ($at): void {
    $source = new SeasonalClockAmbience;
    $start = $at('2026-01-01 00:00:00');

    for ($hour = 0; $hour < 8760; $hour += 7) {
        $palette = $source->resolve($start->modify("+{$hour} hours"));

        expect($palette->veil)->toBeGreaterThanOrEqual(0.0)->toBeLessThanOrEqual(1.0)
            ->and($palette->chroma)->toBeGreaterThan(0.0)
            ->and($palette->haloHues)->toHaveCount(3);
    }
});

/**
 * The primary is the action colour — buttons, active nav, links. Letting it walk
 * the whole wheel with the season made it a different colour in December than in
 * June, which is a brand losing its anchor rather than an app feeling alive. It
 * therefore follows only a damped share of the walk, while the background halos
 * keep the full turn: the season is read in the décor, not in the controls.
 */
it('keeps the primary inside the amber family all year long', function (string $date) use ($at): void {
    $hue = (new SeasonalClockAmbience)->resolve($at($date.' 12:00:00'))->primaryHue;

    expect($hue)->toBeGreaterThan(40.0)->toBeLessThan(110.0);
})->with(['2026-12-21', '2026-03-21', '2026-06-21', '2026-09-21', '2026-09-11']);

it('still gives each season its own primary — damped is not frozen', function () use ($at): void {
    $source = new SeasonalClockAmbience;

    $hues = array_map(
        static fn (string $d): int => (int) round($source->resolve($at($d.' 12:00:00'))->primaryHue),
        ['2026-12-21', '2026-03-21', '2026-06-21', '2026-09-21'],
    );

    expect(array_unique($hues))->toHaveCount(4)
        ->and(max($hues) - min($hues))->toBeGreaterThan(30);
});

it('puts the summer solstice exactly on Filament amber, leaving the ramp unrotated', function () use ($at): void {
    $hue = (new SeasonalClockAmbience)->resolve($at('2026-06-21 12:00:00'))->primaryHue;

    expect(abs($hue - 70.0))->toBeLessThan(1.0);
});

/**
 * The whole point of damping: the background still swings through the entire
 * wheel. If this ever fails alongside the band test above, someone damped the
 * wrong hue and the seasons stopped being visible at all.
 */
it('leaves the background hue free to walk the whole wheel', function () use ($at): void {
    $source = new SeasonalClockAmbience;

    $hues = array_map(
        static fn (string $d): float => $source->resolve($at($d.' 12:00:00'))->neutralHue,
        ['2026-12-21', '2026-03-21', '2026-06-21', '2026-09-21'],
    );

    expect(max($hues) - min($hues))->toBeGreaterThan(250.0);
});
