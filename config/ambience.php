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

    /*
     * The Vite entry the sphere's view loads. The default is the copy published by
     * `vendor:publish --tag=ambience-js`; a host that imports the engine straight from
     * the package names `vendor/alexisvs/ambience/resources/js/app.js` instead (and
     * lists that same path in its Vite inputs), so no copy of the engine lives in it.
     */
    'vite_entry' => 'resources/js/ambience/app.js',
];
