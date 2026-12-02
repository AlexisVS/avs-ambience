<?php

declare(strict_types=1);

use Alexisvs\Ambience\SkyState;

/*
 * Every code Open-Meteo documents, and the state it must draw. The sphere's whole
 * vocabulary hangs on this table: a code that falls through draws the wrong sky.
 */
it('maps every documented WMO code to its state', function (int $code, SkyState $state): void {
    expect(SkyState::fromWmoCode($code))->toBe($state);
})->with([
    [0, SkyState::Clear], [1, SkyState::MainlyClear], [2, SkyState::PartlyCloudy], [3, SkyState::Overcast],
    [45, SkyState::Fog], [48, SkyState::RimeFog],
    [51, SkyState::Drizzle], [53, SkyState::Drizzle], [55, SkyState::Drizzle],
    [56, SkyState::FreezingDrizzle], [57, SkyState::FreezingDrizzle],
    [61, SkyState::LightRain], [63, SkyState::Rain], [65, SkyState::Rain],
    [66, SkyState::FreezingRain], [67, SkyState::FreezingRain],
    [71, SkyState::LightSnow], [73, SkyState::Snow], [75, SkyState::Snow], [77, SkyState::SnowGrains],
    [80, SkyState::RainShowers], [81, SkyState::RainShowers], [82, SkyState::RainShowers],
    [85, SkyState::SnowShowers], [86, SkyState::SnowShowers],
    [95, SkyState::Thunderstorm], [96, SkyState::ThunderstormWithHail], [99, SkyState::ThunderstormWithHail],
    [97, SkyState::SevereThunderstorm],
]);

it('knows nineteen states, each with at least one code, and no code twice', function (): void {
    $codes = array_merge(...array_map(static fn (SkyState $state): array => $state->wmoCodes(), SkyState::cases()));

    expect(SkyState::cases())->toHaveCount(19)
        ->and($codes)->toHaveCount(29)
        ->and(array_unique($codes))->toHaveCount(29);
});

it('falls back on the cloud cover for a code it does not know', function (): void {
    expect(SkyState::fromWmoCode(42))->toBeNull()
        ->and(SkyState::fromCloudCover(0.05))->toBe(SkyState::Clear)
        ->and(SkyState::fromCloudCover(0.3))->toBe(SkyState::MainlyClear)
        ->and(SkyState::fromCloudCover(0.6))->toBe(SkyState::PartlyCloudy)
        ->and(SkyState::fromCloudCover(0.9))->toBe(SkyState::Overcast);
});
