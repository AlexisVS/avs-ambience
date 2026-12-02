<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

/**
 * Turning "Liège" into coordinates. An empty result is an ordinary answer —
 * a typo, a service outage — and simply leaves the field unchanged.
 */
interface PlaceSearch
{
    /** @return list<Place> */
    public function matching(string $query): array;
}
