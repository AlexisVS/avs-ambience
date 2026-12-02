<?php

declare(strict_types=1);

use Alexisvs\Ambience\AmbiencePreferences;
use Alexisvs\Ambience\AmbienceSource;
use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\Palette;
use Alexisvs\Ambience\PinnedAmbience;
use Alexisvs\Ambience\PinnedMoment;
use Alexisvs\Ambience\SeasonalClockAmbience;
use Alexisvs\Ambience\SphereSetting;

final class StandingPreferences implements AmbiencePreferences
{
    public function __construct(
        private ?PinnedMoment $moment = null,
        private ?GeoPoint $where = null,
    ) {}

    public function pinnedMoment(): ?PinnedMoment
    {
        return $this->moment;
    }

    public function weatherLocation(): ?GeoPoint
    {
        return $this->where;
    }

    public function placeName(): ?string
    {
        return null;
    }

    public function sphereSetting(): SphereSetting
    {
        return SphereSetting::Discreet;
    }
}

final class ShoutingAmbience implements AmbienceSource
{
    public ?DateTimeImmutable $askedFor = null;

    public function resolve(DateTimeImmutable $at): Palette
    {
        $this->askedFor = $at;

        return new Palette(1.0, 1.0, [1.0, 2.0, 3.0], 1.0, 0.5);
    }
}

$now = static fn (): DateTimeImmutable => new DateTimeImmutable('2026-09-11 19:00:00', new DateTimeZone('UTC'));

it('asks the live source for the real instant when nothing is pinned', function () use ($now): void {
    $live = new ShoutingAmbience;
    $frozen = new ShoutingAmbience;

    (new PinnedAmbience($live, $frozen, new StandingPreferences))->resolve($now());

    expect($live->askedFor)->toEqual($now())
        ->and($frozen->askedFor)->toBeNull();
});

/**
 * Pinning is literally freezing the clock — not a second palette definition to
 * keep in step. Every pinned look is therefore the seasonal walk evaluated at a
 * named instant, so none of them can drift from it or violate the lightness
 * invariant, and adjusting the walk adjusts them all.
 */
it('freezes the clock on the pinned instant, ignoring the real one', function () use ($now): void {
    $live = new ShoutingAmbience;
    $frozen = new ShoutingAmbience;

    (new PinnedAmbience($live, $frozen, new StandingPreferences(PinnedMoment::SummerAfternoon)))->resolve($now());

    expect($frozen->askedFor)->toEqual(PinnedMoment::SummerAfternoon->instant())
        ->and($live->askedFor)->toBeNull();
});

it('reaches every named moment through the seasonal walk, so each keeps its own colour', function (): void {
    $clock = new SeasonalClockAmbience;

    $hues = array_map(
        static fn (PinnedMoment $m): int => (int) round($clock->resolve($m->instant())->neutralHue),
        PinnedMoment::cases(),
    );

    expect(count(array_unique($hues)))->toBeGreaterThan(3)
        ->and($hues)->each->toBeGreaterThanOrEqual(0);
});

it('refuses coordinates that are not on the planet', function (float $lat, float $lon): void {
    new GeoPoint($lat, $lon);
})->with([[91.0, 0.0], [-91.0, 0.0], [0.0, 181.0], [0.0, -181.0]])->throws(InvalidArgumentException::class);

it('accepts Liège', function (): void {
    $where = new GeoPoint(50.633, 5.567);

    expect($where->latitude)->toBe(50.633)->and($where->longitude)->toBe(5.567);
});
