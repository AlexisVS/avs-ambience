<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use DateTimeImmutable;
use InvalidArgumentException;

/**
 * The sky over one place at one quarter of an hour, in the units Open-Meteo
 * serves: precipitation, rain and showers in millimetres and snowfall in
 * centimetres, each the total of the fifteen minutes that END at `at`; wind in
 * km/h, its direction the bearing it blows FROM; visibility in metres.
 *
 * `isDay` is kept because the provider sends it, and only for that: it is a
 * step function, and the sphere reads the sun's elevation instead.
 */
final readonly class WeatherSample
{
    public function __construct(
        public DateTimeImmutable $at,
        public int $weatherCode,
        public float $cloudCover,
        public float $precipitation,
        public float $rain,
        public float $showers,
        public float $snowfall,
        public float $windSpeed,
        public float $windGusts,
        public float $windDirection,
        public float $temperature,
        public bool $isDay,
        public ?float $visibility,
    ) {
        if ($cloudCover < 0.0 || $cloudCover > 1.0) {
            throw new InvalidArgumentException("Cloud cover {$cloudCover} is a fraction of the sky, so it sits in 0..1.");
        }

        foreach (['precipitation' => $precipitation, 'rain' => $rain, 'showers' => $showers, 'snowfall' => $snowfall, 'wind speed' => $windSpeed, 'wind gusts' => $windGusts] as $name => $value) {
            if ($value < 0.0) {
                throw new InvalidArgumentException("The {$name} cannot be negative.");
            }
        }

        if ($windDirection < 0.0 || $windDirection > 360.0) {
            throw new InvalidArgumentException("Wind direction {$windDirection} is a bearing, so it sits in 0..360.");
        }

        if ($visibility !== null && $visibility < 0.0) {
            throw new InvalidArgumentException('Visibility cannot be negative.');
        }
    }

    public function state(): SkyState
    {
        return SkyState::fromWmoCode($this->weatherCode) ?? SkyState::fromCloudCover($this->cloudCover);
    }

    public function reading(): SkyReading
    {
        return new SkyReading(cloudCover: $this->cloudCover, precipitation: $this->precipitation);
    }
}
