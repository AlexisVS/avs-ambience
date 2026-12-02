<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure;

use Alexisvs\Ambience\AmbiencePreferences;
use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\SphereSetting;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\HtmlString;

/**
 * What every page of the panel carries for the weather ambience: in <head>, the
 * « météo » theme decided before the first paint; at the top of <body>, the root
 * the weather sphere draws into, and the script that drives both.
 *
 * The place goes to the person's own browser rounded to a tenth of a degree —
 * about ten kilometres, the precision of a city name (SkyController says why).
 * Without a place in the profile, Brussels: the astronomy needs somewhere.
 */
final readonly class AmbienceChrome
{
    private const int COORDINATE_DECIMALS = 1;

    private const float DEFAULT_LATITUDE = 50.85;

    private const float DEFAULT_LONGITUDE = 4.35;

    public function __construct(private AmbiencePreferences $preferences) {}

    public function head(): HtmlString
    {
        $script = (string) file_get_contents(__DIR__.'/../../resources/js/head-theme.js');

        return new HtmlString(
            '<script>window.avsAmbienceWhere='.json_encode($this->place(), JSON_THROW_ON_ERROR).';'."\n".$script.'</script>'
        );
    }

    public function body(): HtmlString
    {
        $setting = $this->setting();
        $place = $this->place();

        return new HtmlString(view('ambience::sky', [
            'shown' => $setting->isShown(),
            'density' => $setting->density(),
            'latitude' => $place['latitude'],
            'longitude' => $place['longitude'],
            'skyUrl' => Auth::check() ? route(config('ambience.route.name', 'ambience.sky')) : null,
        ])->render());
    }

    public function setting(): SphereSetting
    {
        return $this->preferences->sphereSetting();
    }

    /** @return array{latitude: float, longitude: float} */
    private function place(): array
    {
        $where = $this->preferences->weatherLocation() ?? new GeoPoint(self::DEFAULT_LATITUDE, self::DEFAULT_LONGITUDE);

        return [
            'latitude' => round($where->latitude, self::COORDINATE_DECIMALS),
            'longitude' => round($where->longitude, self::COORDINATE_DECIMALS),
        ];
    }
}
