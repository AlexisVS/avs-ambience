<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure;

use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\Place;
use Alexisvs\Ambience\PlaceSearch;
use Alexisvs\Ambience\PlaceSearchUnavailable;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Same provider as the forecast, same terms: no key, no account. Kept separate
 * from SkyReadings because they answer different questions — one is "where is
 * this place", asked once while typing; the other is "what is the sky doing",
 * asked on every render behind a cache.
 */
final readonly class OpenMeteoPlaceSearch implements PlaceSearch
{
    private const string ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';

    /**
     * @return list<Place>
     *
     * @throws PlaceSearchUnavailable
     */
    public function matching(string $query): array
    {
        if (mb_strlen(trim($query)) < 2) {
            return [];
        }

        try {
            $response = Http::timeout(4)->get(self::ENDPOINT, [
                'name' => trim($query),
                'count' => 8,
                'language' => 'fr',
                'format' => 'json',
            ]);
        } catch (Throwable $failure) {
            throw new PlaceSearchUnavailable('The place service could not be reached.', previous: $failure);
        }

        if (! $response->successful()) {
            throw new PlaceSearchUnavailable("The place service answered {$response->status()}.");
        }

        /* Open-Meteo leaves `results` out when nothing matches. */
        $results = $response->json('results', []);

        if (! is_array($results)) {
            throw new PlaceSearchUnavailable('The place service answered something unreadable.');
        }

        $places = [];

        foreach ($results as $result) {
            if (! is_array($result) || ! is_string($result['name'] ?? null)) {
                continue;
            }

            if (! is_numeric($result['latitude'] ?? null) || ! is_numeric($result['longitude'] ?? null)) {
                continue;
            }

            $region = is_string($result['admin1'] ?? null) ? ', '.$result['admin1'] : '';
            $country = is_string($result['country'] ?? null) ? ' ('.$result['country'].')' : '';

            $places[] = new Place(
                label: $result['name'].$region.$country,
                point: new GeoPoint((float) $result['latitude'], (float) $result['longitude']),
            );
        }

        return $places;
    }
}
