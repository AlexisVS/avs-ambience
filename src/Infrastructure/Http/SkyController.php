<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure\Http;

use Alexisvs\Ambience\AmbiencePreferences;
use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\WeatherReadings;
use Alexisvs\Ambience\WeatherSample;
use Alexisvs\Ambience\WeatherSnapshot;
use Illuminate\Http\JsonResponse;

/**
 * The sky of the signed-in person's own place, for the weather sphere.
 *
 * The forecast is fetched here and never by the browser. The browser still needs
 * a latitude and a longitude — the sun and the moon are computed on its side —
 * so they come rounded to a tenth of a degree (about ten kilometres): the
 * precision of a city name, which is all the astronomy needs, and all the
 * person typed in the first place. They go to that person's own browser, and to
 * no third party.
 */
final readonly class SkyController
{
    private const int COORDINATE_DECIMALS = 1;

    public function __invoke(AmbiencePreferences $preferences, WeatherReadings $readings): JsonResponse
    {
        $where = $preferences->weatherLocation();
        $place = $preferences->placeName();
        $snapshot = $where === null ? null : $readings->snapshot();

        return new JsonResponse([
            'place' => $place,
            'located' => $where !== null,
            'latitude' => $this->rounded($where, 'latitude'),
            'longitude' => $this->rounded($where, 'longitude'),
            'weather' => $snapshot === null ? null : $this->weather($snapshot),
            'served_at' => time(),
        ], headers: ['Cache-Control' => 'private, no-store']);
    }

    private function rounded(?GeoPoint $where, string $axis): ?float
    {
        if ($where === null) {
            return null;
        }

        return round($axis === 'latitude' ? $where->latitude : $where->longitude, self::COORDINATE_DECIMALS);
    }

    /** @return array<string, mixed> */
    private function weather(WeatherSnapshot $snapshot): array
    {
        return [
            'timezone' => $snapshot->timezone,
            'utc_offset_seconds' => $snapshot->utcOffsetSeconds,
            'sunrise' => $snapshot->sunrise?->getTimestamp(),
            'sunset' => $snapshot->sunset?->getTimestamp(),
            'current' => $this->sample($snapshot->current),
            'series' => array_map($this->sample(...), $snapshot->series),
        ];
    }

    /** @return array<string, mixed> */
    private function sample(WeatherSample $sample): array
    {
        return [
            'at' => $sample->at->getTimestamp(),
            'code' => $sample->weatherCode,
            'state' => $sample->state()->value,
            'cloud_cover' => $sample->cloudCover,
            'precipitation' => $sample->precipitation,
            'rain' => $sample->rain,
            'showers' => $sample->showers,
            'snowfall' => $sample->snowfall,
            'wind_speed' => $sample->windSpeed,
            'wind_gusts' => $sample->windGusts,
            'wind_direction' => $sample->windDirection,
            'temperature' => $sample->temperature,
            'is_day' => $sample->isDay,
            'visibility' => $sample->visibility,
        ];
    }
}
