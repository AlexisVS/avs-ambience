<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use DateTimeImmutable;
use InvalidArgumentException;

/**
 * One answer from the forecast: the sample of the current quarter of an hour,
 * the quarter-hour series around it (so the sphere can interpolate to the second
 * instead of changing in steps every refresh), and the day's sunrise and sunset
 * as the provider computed them — a cross-check for the astronomy, not its source.
 */
final readonly class WeatherSnapshot
{
    /** @param list<WeatherSample> $series */
    public function __construct(
        public WeatherSample $current,
        public array $series,
        public ?DateTimeImmutable $sunrise,
        public ?DateTimeImmutable $sunset,
        public string $timezone,
        public int $utcOffsetSeconds,
    ) {
        $previous = null;

        foreach ($series as $sample) {
            if ($previous !== null && $sample->at <= $previous->at) {
                throw new InvalidArgumentException('The quarter-hour series must run forward in time, one sample per instant.');
            }

            $previous = $sample;
        }
    }
}
