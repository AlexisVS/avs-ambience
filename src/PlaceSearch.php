<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

/**
 * Turning "Liège" into coordinates. An empty result is an ordinary answer — a
 * typo, a village the service does not know — and leaves the field unchanged; an
 * outage is not, so the host can tell the person to try again later.
 */
interface PlaceSearch
{
    /**
     * @return list<Place>
     *
     * @throws PlaceSearchUnavailable
     */
    public function matching(string $query): array;
}
