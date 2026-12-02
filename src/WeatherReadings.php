<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

/**
 * What the weather sphere reads. Same contract as SkyReadings: null is the
 * ordinary answer of an installation that has no place, or a service that is down.
 */
interface WeatherReadings
{
    public function snapshot(): ?WeatherSnapshot;
}
