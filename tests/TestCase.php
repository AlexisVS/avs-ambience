<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Tests;

use Alexisvs\Ambience\AmbiencePreferences;
use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\Infrastructure\AmbienceServiceProvider;
use Alexisvs\Ambience\PinnedMoment;
use Alexisvs\Ambience\SphereSetting;
use Orchestra\Testbench\TestCase as Orchestra;

abstract class TestCase extends Orchestra
{
    protected function getPackageProviders($app): array
    {
        return [AmbienceServiceProvider::class];
    }

    protected function setUp(): void
    {
        parent::setUp();

        /* The host owns the preferences; the package tests stand in for it with a host that knows nothing. */
        $this->app->bind(AmbiencePreferences::class, fn (): AmbiencePreferences => new class implements AmbiencePreferences
        {
            public function pinnedMoment(): ?PinnedMoment
            {
                return null;
            }

            public function weatherLocation(): ?GeoPoint
            {
                $latitude = config('ambience.weather.latitude');
                $longitude = config('ambience.weather.longitude');

                return is_numeric($latitude) && is_numeric($longitude) ? new GeoPoint((float) $latitude, (float) $longitude) : null;
            }

            public function placeName(): ?string
            {
                return null;
            }

            public function sphereSetting(): SphereSetting
            {
                return SphereSetting::Discreet;
            }
        });
    }
}
