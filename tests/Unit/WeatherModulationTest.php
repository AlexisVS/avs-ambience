<?php

declare(strict_types=1);

use Alexisvs\Ambience\AmbienceSource;
use Alexisvs\Ambience\Palette;
use Alexisvs\Ambience\SkyReading;
use Alexisvs\Ambience\SkyReadings;
use Alexisvs\Ambience\WeatherModulation;

final class FixedAmbience implements AmbienceSource
{
    public function __construct(private Palette $palette) {}

    public function resolve(DateTimeImmutable $at): Palette
    {
        return $this->palette;
    }
}

final class FixedSky implements SkyReadings
{
    public function __construct(private ?SkyReading $reading) {}

    public function current(): ?SkyReading
    {
        return $this->reading;
    }
}

final class BrokenSky implements SkyReadings
{
    public function current(): ?SkyReading
    {
        throw new RuntimeException('the forecast service is down');
    }
}

$base = static fn (): Palette => new Palette(86.0, 86.0, [86.0, 40.0, 300.0], 1.6, 0.6);
$now = static fn (): DateTimeImmutable => new DateTimeImmutable('2026-06-21 14:00:00', new DateTimeZone('UTC'));

/**
 * The whole point of modelling weather as a MODULATION rather than a source:
 * "no weather" is not a fallback branch, it is the identity function. There is
 * no dead-API code path to write, and therefore none to forget to test.
 */
it('is the identity function when no sky reading is available', function () use ($base, $now): void {
    $modulated = new WeatherModulation(new FixedAmbience($base()), new FixedSky(null));

    expect($modulated->resolve($now()))->toEqual($base());
});

it('is the identity function when the forecast service throws', function () use ($base, $now): void {
    $modulated = new WeatherModulation(new FixedAmbience($base()), new BrokenSky);

    expect($modulated->resolve($now()))->toEqual($base());
});

it('drains colour and presence as the sky clouds over', function () use ($base, $now): void {
    $overcast = new WeatherModulation(
        new FixedAmbience($base()),
        new FixedSky(new SkyReading(cloudCover: 1.0, precipitation: 0.0)),
    );

    $palette = $overcast->resolve($now());

    expect($palette->chroma)->toBeLessThan($base()->chroma)
        ->and($palette->veil)->toBeLessThan($base()->veil);
});

it('leaves a clear sky essentially alone', function () use ($base, $now): void {
    $clear = new WeatherModulation(
        new FixedAmbience($base()),
        new FixedSky(new SkyReading(cloudCover: 0.0, precipitation: 0.0)),
    );

    $palette = $clear->resolve($now());

    expect(abs($palette->chroma - $base()->chroma))->toBeLessThan(0.01)
        ->and(abs($palette->veil - $base()->veil))->toBeLessThan(0.01);
});

/**
 * Le plus court chemin sur le cercle des teintes, signé : +20 et -340 sont le
 * même geste, et c'est ce que `toBeGreaterThan` sur des degrés bruts ne sait
 * pas voir.
 */
function shortestHueShift(float $from, float $to): float
{
    return fmod(fmod($to - $from, 360.0) + 540.0, 360.0) - 180.0;
}

/**
 * Une teinte vit sur un cercle : comparer deux degrés avec `>` mesure leur
 * position, pas le sens du geste. Avec une base à 86°, une inversion de signe
 * donnait 66 et le test rougissait — mais près de 0°, la même inversion
 * repasse par 360 et « la pluie réchauffe » serait passé au vert.
 *
 * Le jeu de données porte donc les deux bases, et l'assertion porte sur le
 * DÉPLACEMENT, pas sur la valeur d'arrivée.
 */
it('cools the hue when it rains, wherever on the wheel it starts', function (float $from) use ($now): void {
    $base = new Palette($from, $from, [$from, 40.0, 300.0], 1.6, 0.6);

    $rain = new WeatherModulation(
        new FixedAmbience($base),
        new FixedSky(new SkyReading(cloudCover: 0.8, precipitation: 3.0)),
    );

    $shift = shortestHueShift($base->neutralHue, $rain->resolve($now())->neutralHue);

    expect($shift)->toBeGreaterThan(0.0);
    expect($shift)->toBeLessThan(180.0);
})->with([86.0, 10.0, 355.0]);

it('refuses a cloud cover that is not a fraction', function (float $cover): void {
    new SkyReading(cloudCover: $cover, precipitation: 0.0);
})->with([-0.1, 1.1])->throws(InvalidArgumentException::class);
