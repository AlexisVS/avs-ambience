<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure;

use Alexisvs\Ambience\SkyReading;
use Alexisvs\Ambience\SkyReadings;
use Alexisvs\Ambience\WeatherReadings;
use Alexisvs\Ambience\WeatherSnapshot;

/**
 * Bound whenever no location is configured. Not a stub for tests — the ordinary
 * production answer for an installation that has not been told where it is.
 */
final readonly class NoSkyReadings implements SkyReadings, WeatherReadings
{
    public function current(): ?SkyReading
    {
        return null;
    }

    public function snapshot(): ?WeatherSnapshot
    {
        return null;
    }
}
