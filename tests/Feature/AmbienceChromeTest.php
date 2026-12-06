<?php

declare(strict_types=1);

use Alexisvs\Ambience\AmbiencePreferences;
use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\Infrastructure\AmbienceChrome;
use Alexisvs\Ambience\PinnedMoment;
use Alexisvs\Ambience\SphereSetting;
use Illuminate\Foundation\Vite;

function aHostPinnedTo(?PinnedMoment $moment): void
{
    app()->bind(AmbiencePreferences::class, fn (): AmbiencePreferences => new readonly class($moment) implements AmbiencePreferences
    {
        public function __construct(private ?PinnedMoment $moment) {}

        public function pinnedMoment(): ?PinnedMoment
        {
            return $this->moment;
        }

        public function weatherLocation(): ?GeoPoint
        {
            return new GeoPoint(50.6326, 5.5797);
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

beforeEach(function (): void {
    $hot = (string) tempnam(sys_get_temp_dir(), 'vite-hot');
    file_put_contents($hot, 'http://vite.test');
    app(Vite::class)->useHotFile($hot);
    aHostPinnedTo(null);
});

it('loads the engine through Vite by default', function (): void {
    $html = (string) app(AmbienceChrome::class)->body();

    expect($html)->toContain('data-amb-sky')
        ->and($html)->toContain('http://vite.test/resources/js/ambience/app.js');
});

it('loads the engine from the URLs a host without Vite names, under its CSP nonce', function (): void {
    $html = (string) app(AmbienceChrome::class)->body(
        engineUrl: '/vendor/ambience/js/app.js',
        stylesheetUrl: '/vendor/ambience/css/ambience.css',
        nonce: 'n0nce',
    );

    expect($html)->toContain('data-amb-sky')
        ->and($html)->toContain('data-latitude="50.6"')
        ->and($html)->toContain('<script type="module" src="/vendor/ambience/js/app.js" nonce="n0nce"></script>')
        ->and($html)->toContain('<link rel="stylesheet" href="/vendor/ambience/css/ambience.css" nonce="n0nce">')
        ->and($html)->not->toContain('vite.test');
});

it('serves the layer alone, for a host that loads the engine itself', function (): void {
    $html = view('ambience::layer', ['shown' => true, 'density' => 'application', 'latitude' => 50.8, 'longitude' => 4.4, 'skyUrl' => null, 'pinned' => null])->render();

    expect($html)->toContain('data-amb-sky')
        ->and($html)->not->toContain('<script');
});

it('poses the CSP nonce on the head script, the one it is given or the one Vite carries', function (): void {
    expect((string) app(AmbienceChrome::class)->head('given'))->toStartWith('<script nonce="given">');

    app(Vite::class)->useCspNonce('from-vite');

    expect((string) app(AmbienceChrome::class)->head())->toStartWith('<script nonce="from-vite">');
});

it('writes no nonce attribute when there is none', function (): void {
    expect((string) app(AmbienceChrome::class)->head())->toStartWith('<script>');
});

it('tells the sphere and the head script the pinned moment, as a wall-clock time', function (): void {
    aHostPinnedTo(PinnedMoment::AutumnDusk);
    $chrome = app(AmbienceChrome::class);

    expect((string) $chrome->body())->toContain('data-pinned="2025-09-21T20:00"')
        ->and((string) $chrome->head())->toContain('window.avsAmbienceAt="2025-09-21T20:00";');
});

it('tells no pinned moment when the clock runs', function (): void {
    $chrome = app(AmbienceChrome::class);

    expect((string) $chrome->body())->not->toContain('data-pinned')
        ->and((string) $chrome->head())->toContain('window.avsAmbienceAt=null;');
});
