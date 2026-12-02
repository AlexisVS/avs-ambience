<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure;

use Alexisvs\Ambience\AmbiencePreferences;
use Alexisvs\Ambience\AmbienceSource;
use Alexisvs\Ambience\PinnedAmbience;
use Alexisvs\Ambience\PlaceSearch;
use Alexisvs\Ambience\SeasonalClockAmbience;
use Alexisvs\Ambience\SkyReadings;
use Alexisvs\Ambience\WeatherModulation;
use Alexisvs\Ambience\WeatherReadings;
use Alexisvs\Ambience\Infrastructure\Http\SkyController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

final class AmbienceServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->mergeConfigFrom(__DIR__.'/../../config/ambience.php', 'ambience');

        /* AmbiencePreferences is the host application's to bind: it owns where preferences are stored. */
        $this->app->bind(PlaceSearch::class, OpenMeteoPlaceSearch::class);

        /*
         * One adapter answers both readers from one request: the palette's two
         * numbers and the weather sphere's whole sky come from the same call.
         */
        $readings = function (): NoSkyReadings|OpenMeteoSkyReadings {
            $where = $this->app->make(AmbiencePreferences::class)->weatherLocation();

            if ($where === null) {
                return new NoSkyReadings;
            }

            $weather = config('ambience.weather');

            return new OpenMeteoSkyReadings(
                where: $where,
                cacheMinutes: is_array($weather) && is_int($weather['cache_minutes'] ?? null) ? $weather['cache_minutes'] : 30,
                timeoutSeconds: is_array($weather) && is_int($weather['timeout_seconds'] ?? null) ? $weather['timeout_seconds'] : 3,
            );
        };

        $this->app->bind(SkyReadings::class, $readings);
        $this->app->bind(WeatherReadings::class, $readings);

        /*
         * One clock, reached two ways. Pinned freezes it on a named instant and
         * bypasses the weather entirely — someone who chose "summer afternoon"
         * should not have a rain shower drain the colour out of their choice.
         */
        $this->app->bind(AmbienceSource::class, function (): AmbienceSource {
            $clock = new SeasonalClockAmbience;

            return new PinnedAmbience(
                live: new WeatherModulation($clock, $this->app->make(SkyReadings::class)),
                frozen: $clock,
                preferences: $this->app->make(AmbiencePreferences::class),
            );
        });
    }

    public function boot(): void
    {
        $this->loadViewsFrom(__DIR__.'/../../resources/views', 'ambience');

        $this->publishes([
            __DIR__.'/../../resources/js' => resource_path('js/ambience'),
        ], 'ambience-js');
        $this->publishes([
            __DIR__.'/../../resources/css/ambience.css' => resource_path('css/ambience.css'),
        ], 'ambience-css');

        if (config('ambience.route.register') === true) {
            $route = config('ambience.route');
            Route::middleware(is_array($route) && is_array($route['middleware'] ?? null) ? $route['middleware'] : ['web', 'auth'])
                ->get(is_array($route) && is_string($route['path'] ?? null) ? $route['path'] : 'ambience/sky', SkyController::class)
                ->name(is_array($route) && is_string($route['name'] ?? null) ? $route['name'] : 'ambience.sky');
        }
    }
}
