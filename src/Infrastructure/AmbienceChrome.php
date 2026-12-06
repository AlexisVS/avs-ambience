<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure;

use Alexisvs\Ambience\AmbiencePreferences;
use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\SphereSetting;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\HtmlString;

/**
 * What every page of the panel carries for the weather ambience: in <head>, the
 * « météo » theme decided before the first paint; at the top of <body>, the root
 * the weather sphere draws into, and the script that drives both.
 *
 * The place goes to the person's own browser rounded to a tenth of a degree —
 * about ten kilometres, the precision of a city name (SkyController says why).
 * Without a place in the profile, Brussels: the astronomy needs somewhere.
 *
 * A pinned moment goes as a wall-clock time ("2025-09-21T20:00"): the browser
 * reads it in its own time zone, so "autumn dusk" is dusk where the person is.
 *
 * A host without Vite names the engine's URLs to body(); a host with a CSP
 * gets its nonce on every tag (the one it passes, or the one Vite carries).
 */
final readonly class AmbienceChrome
{
    private const int COORDINATE_DECIMALS = 1;

    private const float DEFAULT_LATITUDE = 50.85;

    private const float DEFAULT_LONGITUDE = 4.35;

    public function __construct(private AmbiencePreferences $preferences) {}

    public function head(?string $nonce = null): HtmlString
    {
        $script = (string) file_get_contents(__DIR__.'/../../resources/js/head-theme.js');
        $nonce ??= Vite::cspNonce();
        $opening = $nonce === null ? '<script>' : '<script nonce="'.e($nonce).'">';

        return new HtmlString(
            $opening
            .'window.avsAmbienceWhere='.json_encode($this->place(), JSON_THROW_ON_ERROR).';'
            .'window.avsAmbienceAt='.json_encode($this->pinned(), JSON_THROW_ON_ERROR).';'."\n"
            .$script.'</script>'
        );
    }

    public function body(?string $engineUrl = null, ?string $stylesheetUrl = null, ?string $nonce = null): HtmlString
    {
        $setting = $this->setting();
        $place = $this->place();

        return new HtmlString(view('ambience::sky', [
            'shown' => $setting->isShown(),
            'density' => $setting->density(),
            'latitude' => $place['latitude'],
            'longitude' => $place['longitude'],
            'skyUrl' => Auth::check() ? route(config('ambience.route.name', 'ambience.sky')) : null,
            'pinned' => $this->pinned(),
            'engineUrl' => $engineUrl,
            'stylesheetUrl' => $stylesheetUrl,
            'nonce' => $nonce ?? Vite::cspNonce(),
        ])->render());
    }

    public function setting(): SphereSetting
    {
        return $this->preferences->sphereSetting();
    }

    private function pinned(): ?string
    {
        return $this->preferences->pinnedMoment()?->instant()->format('Y-m-d\TH:i');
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
