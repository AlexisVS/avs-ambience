<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

final readonly class Place
{
    public function __construct(
        public string $label,
        public GeoPoint $point,
    ) {}
}
