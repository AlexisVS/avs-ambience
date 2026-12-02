<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure;

use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\SkyReading;
use Alexisvs\Ambience\SkyReadings;
use Alexisvs\Ambience\WeatherReadings;
use Alexisvs\Ambience\WeatherSample;
use Alexisvs\Ambience\WeatherSnapshot;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Open-Meteo: free, no API key, no account. One call per cache window serves the
 * whole installation, so a page render costs arithmetic rather than a round trip.
 * The call is made here, on the server, and only here: the browser never talks to
 * the provider, so the place it is asked about never leaves the installation.
 *
 * One request answers both readers. The palette (SkyReadings) only wants cloud
 * and precipitation now; the weather sphere (WeatherReadings) wants the whole sky
 * and the quarter-hour series around now, so that it can interpolate instead of
 * jumping at every refresh.
 *
 * A failure is never written where a reading lives. It returns null, and leaves a
 * one-minute back-off marker under its own key so that a provider outage does not
 * turn every render into a timed-out request. The next success replaces nothing
 * it should not: there was nothing stored.
 */
final readonly class OpenMeteoSkyReadings implements SkyReadings, WeatherReadings
{
    private const string ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

    private const string VARIABLES = 'weather_code,cloud_cover,precipitation,rain,showers,snowfall,wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,is_day,visibility';

    /** Two hours behind now and four ahead, in quarters of an hour. */
    private const int PAST_QUARTERS = 8;

    private const int FORECAST_QUARTERS = 16;

    private const int BACKOFF_SECONDS = 60;

    public function __construct(
        private GeoPoint $where,
        private int $cacheMinutes = 30,
        private int $timeoutSeconds = 3,
    ) {}

    /**
     * The palette needs two numbers, and reads them on their own: an answer that
     * lacks what the sphere wants still colours the page.
     */
    public function current(): ?SkyReading
    {
        $payload = $this->payload();

        return $payload === null ? null : self::palette($payload);
    }

    public function snapshot(): ?WeatherSnapshot
    {
        $payload = $this->payload();

        return $payload === null ? null : self::parse($payload);
    }

    /** @return array<mixed>|null */
    private function payload(): ?array
    {
        $key = $this->cacheKey();
        $cached = Cache::get($key);

        if (is_array($cached) && self::readable($cached)) {
            return $cached;
        }

        if ($cached !== null) {
            /* A payload the parser no longer accepts is stale code, not weather. */
            Cache::forget($key);
        }

        if (Cache::has($key.'.backoff')) {
            return null;
        }

        $payload = $this->fetch();

        if ($payload === null || ! self::readable($payload)) {
            Cache::put($key.'.backoff', true, now()->addSeconds(self::BACKOFF_SECONDS));

            return null;
        }

        Cache::put($key, $payload, now()->addMinutes($this->cacheMinutes));

        return $payload;
    }

    /** @param array<mixed> $body */
    private static function readable(array $body): bool
    {
        return self::palette($body) !== null || self::parse($body) !== null;
    }

    /** @param array<mixed> $body */
    private static function palette(array $body): ?SkyReading
    {
        $current = is_array($body['current'] ?? null) ? $body['current'] : [];
        $cover = $current['cloud_cover'] ?? null;
        $rain = $current['precipitation'] ?? null;

        if (! is_numeric($cover) || ! is_numeric($rain)) {
            return null;
        }

        return new SkyReading(
            cloudCover: max(0.0, min(1.0, (float) $cover / 100.0)),
            precipitation: max(0.0, (float) $rain),
        );
    }

    public function cacheKey(): string
    {
        return sprintf('ambience.weather.v2.%.3F.%.3F', $this->where->latitude, $this->where->longitude);
    }

    /** @return array<mixed>|null */
    private function fetch(): ?array
    {
        try {
            $response = Http::timeout($this->timeoutSeconds)->get(self::ENDPOINT, [
                'latitude' => $this->where->latitude,
                'longitude' => $this->where->longitude,
                'current' => self::VARIABLES,
                'minutely_15' => self::VARIABLES,
                'past_minutely_15' => self::PAST_QUARTERS,
                'forecast_minutely_15' => self::FORECAST_QUARTERS,
                'daily' => 'sunrise,sunset',
                'forecast_days' => 1,
                'timezone' => 'auto',
                'timeformat' => 'unixtime',
            ]);
        } catch (Throwable) {
            return null;
        }

        if (! $response->successful()) {
            return null;
        }

        $body = $response->json();

        return is_array($body) ? $body : null;
    }

    /**
     * The same parser reads the provider's answer and the cache, so a cached
     * payload can never mean something a fresh one would not.
     *
     * @param  array<mixed>  $body
     */
    public static function parse(array $body): ?WeatherSnapshot
    {
        $current = is_array($body['current'] ?? null) ? self::sample($body['current']) : null;

        if ($current === null) {
            return null;
        }

        $timezone = is_string($body['timezone'] ?? null) ? $body['timezone'] : 'UTC';
        $offset = is_int($body['utc_offset_seconds'] ?? null) ? $body['utc_offset_seconds'] : 0;
        $daily = is_array($body['daily'] ?? null) ? $body['daily'] : [];

        return new WeatherSnapshot(
            current: $current,
            series: self::series(is_array($body['minutely_15'] ?? null) ? $body['minutely_15'] : []),
            sunrise: self::firstInstant($daily['sunrise'] ?? null),
            sunset: self::firstInstant($daily['sunset'] ?? null),
            timezone: $timezone,
            utcOffsetSeconds: $offset,
        );
    }

    /**
     * Open-Meteo serves the series by column; a sample is a row. A row with a
     * hole in it is dropped rather than filled: interpolating across the gap is
     * the sphere's job, inventing a value is nobody's.
     *
     * @param  array<mixed>  $columns
     * @return list<WeatherSample>
     */
    private static function series(array $columns): array
    {
        $times = is_array($columns['time'] ?? null) ? array_values($columns['time']) : [];
        $samples = [];
        $last = null;

        foreach ($times as $index => $time) {
            $row = ['time' => $time];

            foreach ($columns as $name => $values) {
                if ($name !== 'time' && is_array($values)) {
                    $row[$name] = array_values($values)[$index] ?? null;
                }
            }

            $sample = self::sample($row);

            if ($sample !== null && ($last === null || $sample->at > $last->at)) {
                $samples[] = $sample;
                $last = $sample;
            }
        }

        return $samples;
    }

    /** @param array<mixed> $row */
    private static function sample(array $row): ?WeatherSample
    {
        $required = ['time', 'weather_code', 'cloud_cover', 'precipitation', 'rain', 'showers', 'snowfall', 'wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m', 'temperature_2m', 'is_day'];

        foreach ($required as $name) {
            if (! is_numeric($row[$name] ?? null)) {
                return null;
            }
        }

        $number = static function (string $name) use ($row): float {
            $value = $row[$name] ?? null;

            return is_numeric($value) ? (float) $value : 0.0;
        };

        $at = self::instant($row['time']);
        $visibility = $row['visibility'] ?? null;

        if ($at === null) {
            return null;
        }

        try {
            return new WeatherSample(
                at: $at,
                weatherCode: (int) $number('weather_code'),
                cloudCover: max(0.0, min(1.0, $number('cloud_cover') / 100.0)),
                precipitation: max(0.0, $number('precipitation')),
                rain: max(0.0, $number('rain')),
                showers: max(0.0, $number('showers')),
                snowfall: max(0.0, $number('snowfall')),
                windSpeed: max(0.0, $number('wind_speed_10m')),
                windGusts: max(0.0, $number('wind_gusts_10m')),
                windDirection: fmod(fmod($number('wind_direction_10m'), 360.0) + 360.0, 360.0),
                temperature: $number('temperature_2m'),
                isDay: $number('is_day') >= 0.5,
                visibility: is_numeric($visibility) ? max(0.0, (float) $visibility) : null,
            );
        } catch (Throwable) {
            return null;
        }
    }

    private static function firstInstant(mixed $values): ?DateTimeImmutable
    {
        return is_array($values) ? self::instant(array_values($values)[0] ?? null) : null;
    }

    private static function instant(mixed $unix): ?DateTimeImmutable
    {
        if (! is_numeric($unix)) {
            return null;
        }

        return (new DateTimeImmutable('@'.(int) $unix))->setTimezone(new DateTimeZone('UTC'));
    }
}
