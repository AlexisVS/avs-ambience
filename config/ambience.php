<?php

declare(strict_types=1);

return [
    /*
     * Weather only modulates the palette — the clock always produces one on its
     * own. Leaving this off, or leaving the coordinates empty, is a supported
     * state, not a broken one: the modulation simply becomes the identity.
     * These move to a per-user setting once the appearance page exists.
     */
    'weather' => [
        'latitude' => env('AMBIENCE_LATITUDE'),
        'longitude' => env('AMBIENCE_LONGITUDE'),
        'cache_minutes' => (int) env('AMBIENCE_CACHE_MINUTES', 30),
        'timeout_seconds' => (int) env('AMBIENCE_TIMEOUT_SECONDS', 3),
    ],

    /*
     * The one route the sphere's JavaScript calls. A host that registers it
     * itself (the CRM, inside its panel) sets register to false and names its own route.
     */
    'route' => [
        'register' => true,
        'path' => 'ambience/sky',
        'name' => 'ambience.sky',
        'middleware' => ['web', 'auth'],
    ],
];
