<?php

declare(strict_types=1);

use Alexisvs\Ambience\Infrastructure\OpenMeteoPlaceSearch;
use Alexisvs\Ambience\PlaceSearchUnavailable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

it('finds a place with its region and country', function (): void {
    Http::fake(['geocoding-api.open-meteo.com/*' => Http::response(['results' => [
        ['name' => 'Liège', 'admin1' => 'Wallonie', 'country' => 'Belgique', 'latitude' => 50.633, 'longitude' => 5.567],
    ]])]);

    $places = (new OpenMeteoPlaceSearch)->matching('Liège');

    expect($places)->toHaveCount(1)
        ->and($places[0]->label)->toBe('Liège, Wallonie (Belgique)');
});

it('answers an empty list when nothing matches', function (): void {
    Http::fake(['geocoding-api.open-meteo.com/*' => Http::response(['generationtime_ms' => 0.4])]);

    expect((new OpenMeteoPlaceSearch)->matching('Xqzwv'))->toBe([]);
});

it('asks nothing for less than two letters', function (): void {
    Http::fake();

    expect((new OpenMeteoPlaceSearch)->matching('L'))->toBe([]);
    Http::assertNothingSent();
});

it('says the service failed rather than answering an empty list, on an error status', function (): void {
    Http::fake(['geocoding-api.open-meteo.com/*' => Http::response('down', 503)]);

    (new OpenMeteoPlaceSearch)->matching('Liège');
})->throws(PlaceSearchUnavailable::class);

it('says the service failed when it cannot be reached', function (): void {
    Http::fake(['geocoding-api.open-meteo.com/*' => fn () => throw new ConnectionException('timeout')]);

    (new OpenMeteoPlaceSearch)->matching('Liège');
})->throws(PlaceSearchUnavailable::class);

it('says the service failed on an answer it cannot read', function (): void {
    Http::fake(['geocoding-api.open-meteo.com/*' => Http::response(['results' => 'nope'])]);

    (new OpenMeteoPlaceSearch)->matching('Liège');
})->throws(PlaceSearchUnavailable::class);
