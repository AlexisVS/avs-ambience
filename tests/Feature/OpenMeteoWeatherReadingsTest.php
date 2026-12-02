<?php

declare(strict_types=1);

use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\Infrastructure\OpenMeteoSkyReadings;
use Alexisvs\Ambience\SkyState;
use Alexisvs\Ambience\WeatherSnapshot;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

use function Pest\Laravel\travel;

/**
 * A trimmed copy of a real answer (Brussels, 13 November 2026, 00:30 local), with
 * the series shortened to four quarters and its third quarter turned into rain.
 *
 * @return array<string, mixed>
 */
function openMeteoForecast(): array
{
    return [
        'latitude' => 50.854,
        'longitude' => 4.35,
        'utc_offset_seconds' => 3600,
        'timezone' => 'Europe/Brussels',
        'current' => [
            'time' => 1794526200, 'interval' => 900, 'weather_code' => 61, 'cloud_cover' => 88,
            'precipitation' => 0.3, 'rain' => 0.2, 'showers' => 0.1, 'snowfall' => 0, 'wind_speed_10m' => 14.4,
            'wind_gusts_10m' => 31.7, 'wind_direction_10m' => 249, 'temperature_2m' => 3.6, 'is_day' => 0, 'visibility' => 8200,
        ],
        'minutely_15' => [
            'time' => [1794524400, 1794525300, 1794526200, 1794527100],
            'weather_code' => [3, 3, 61, 63],
            'cloud_cover' => [70, 80, 88, 100],
            'precipitation' => [0, 0, 0.3, 1.1],
            'rain' => [0, 0, 0.2, 1.0],
            'showers' => [0, 0, 0.1, 0.1],
            'snowfall' => [0, 0, 0, 0],
            'wind_speed_10m' => [3.2, 3.6, 14.4, 18.0],
            'wind_gusts_10m' => [11.5, 10.8, 31.7, 40.0],
            'wind_direction_10m' => [217, 213, 249, 361],
            'temperature_2m' => [3.8, 3.7, 3.6, 3.4],
            'is_day' => [0, 0, 0, 0],
            'visibility' => [13440, 22580, 8200, null],
        ],
        'daily' => ['time' => [1794524400], 'sunrise' => [1794552895], 'sunset' => [1794585498]],
    ];
}

function brusselsReadings(): OpenMeteoSkyReadings
{
    return new OpenMeteoSkyReadings(new GeoPoint(50.85045, 4.34878), cacheMinutes: 30, timeoutSeconds: 3);
}

it('reads the whole sky of the current quarter of an hour', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(openMeteoForecast())]);

    $snapshot = brusselsReadings()->snapshot();

    expect($snapshot)->toBeInstanceOf(WeatherSnapshot::class);
    assert($snapshot instanceof WeatherSnapshot);

    $now = $snapshot->current;
    expect($now->at->getTimestamp())->toBe(1794526200)
        ->and($now->weatherCode)->toBe(61)
        ->and($now->state())->toBe(SkyState::LightRain)
        ->and($now->cloudCover)->toBe(0.88)
        ->and($now->precipitation)->toBe(0.3)
        ->and($now->rain)->toBe(0.2)
        ->and($now->showers)->toBe(0.1)
        ->and($now->snowfall)->toBe(0.0)
        ->and($now->windSpeed)->toBe(14.4)
        ->and($now->windGusts)->toBe(31.7)
        ->and($now->windDirection)->toBe(249.0)
        ->and($now->temperature)->toBe(3.6)
        ->and($now->isDay)->toBeFalse()
        ->and($now->visibility)->toBe(8200.0)
        ->and($snapshot->timezone)->toBe('Europe/Brussels')
        ->and($snapshot->utcOffsetSeconds)->toBe(3600)
        ->and($snapshot->sunrise?->getTimestamp())->toBe(1794552895)
        ->and($snapshot->sunset?->getTimestamp())->toBe(1794585498);
});

it('reads the quarter-hour series around now, row by row, in order', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(openMeteoForecast())]);

    $snapshot = brusselsReadings()->snapshot();
    assert($snapshot instanceof WeatherSnapshot);
    $series = $snapshot->series;

    expect($series)->toHaveCount(4)
        ->and(array_map(static fn ($s): int => $s->at->getTimestamp(), $series))->toBe([1794524400, 1794525300, 1794526200, 1794527100])
        ->and(array_map(static fn ($s): int => $s->weatherCode, $series))->toBe([3, 3, 61, 63])
        ->and($series[3]->state())->toBe(SkyState::Rain)
        ->and($series[3]->rain)->toBe(1.0)
        /* A bearing past north wraps, and a missing visibility stays unknown rather than zero. */
        ->and($series[3]->windDirection)->toBe(1.0)
        ->and($series[3]->visibility)->toBeNull();
});

it('asks the provider for the series, the day and every variable the sphere reads', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(openMeteoForecast())]);

    brusselsReadings()->snapshot();

    Http::assertSent(function (Request $request): bool {
        $query = [];
        parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $query);
        $variables = 'weather_code,cloud_cover,precipitation,rain,showers,snowfall,wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,is_day,visibility';

        return ($query['current'] ?? null) === $variables
            && ($query['minutely_15'] ?? null) === $variables
            && ($query['past_minutely_15'] ?? null) === '8'
            && ($query['forecast_minutely_15'] ?? null) === '16'
            && ($query['daily'] ?? null) === 'sunrise,sunset'
            && ($query['timeformat'] ?? null) === 'unixtime';
    });
});

it('serves one request to both readers, and the palette keeps its two numbers', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(openMeteoForecast())]);
    $readings = brusselsReadings();

    $reading = $readings->current();
    $readings->snapshot();

    expect($reading?->cloudCover)->toBe(0.88)
        ->and($reading?->precipitation)->toBe(0.3);
    Http::assertSentCount(1);
});

it('never writes a failure where a reading lives', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response('boom', 503)]);
    $readings = brusselsReadings();

    expect($readings->snapshot())->toBeNull()
        ->and(Cache::has($readings->cacheKey()))->toBeFalse();
});

it('backs off for a minute after a failure, then reads again', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::sequence()
        ->push('boom', 500)
        ->push(openMeteoForecast())]);
    $readings = brusselsReadings();

    expect($readings->snapshot())->toBeNull();
    /* Within the minute: no second request, so an outage costs one timeout, not one per render. */
    expect($readings->snapshot())->toBeNull();
    Http::assertSentCount(1);

    travel(61)->seconds();

    expect($readings->snapshot()?->current->weatherCode)->toBe(61);
    Http::assertSentCount(2);
});

it('treats a malformed answer as a failure, not as weather', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(['current' => ['time' => 1794526200, 'weather_code' => 'storm']])]);
    $readings = brusselsReadings();

    expect($readings->snapshot())->toBeNull()
        ->and(Cache::has($readings->cacheKey()))->toBeFalse();
});

it('reads a good answer from the cache without asking again', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(openMeteoForecast())]);

    brusselsReadings()->snapshot();
    $again = brusselsReadings()->snapshot();

    expect($again?->series)->toHaveCount(4);
    Http::assertSentCount(1);
});
