<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

/**
 * Returning null is a first-class answer, not a failure: no location configured,
 * nothing cached, service unreachable. WeatherModulation treats it as "no change".
 */
interface SkyReadings
{
    public function current(): ?SkyReading;
}
