<?php

declare(strict_types=1);

return [
    /*
     * Weather only modulates the palette: the clock always produces one on its
     * own. A host with no location is a supported state, not a broken one.
     * The location itself is the HOST's (AmbiencePreferences::weatherLocation()):
     * the package reads no latitude or longitude from config (the CRM keeps its
     * AMBIENCE_LATITUDE and AMBIENCE_LONGITUDE fallback in its own adapter).
     */
    'weather' => [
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
