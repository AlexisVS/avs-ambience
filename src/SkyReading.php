<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use InvalidArgumentException;

final readonly class SkyReading
{
    public function __construct(
        public float $cloudCover,
        public float $precipitation,
    ) {
        if ($cloudCover < 0.0 || $cloudCover > 1.0) {
            throw new InvalidArgumentException("Cloud cover {$cloudCover} is a fraction of the sky, so it sits in 0..1.");
        }

        if ($precipitation < 0.0) {
            throw new InvalidArgumentException('Precipitation cannot be negative.');
        }
    }
}
