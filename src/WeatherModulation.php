<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use DateTimeImmutable;
use Throwable;

/**
 * Weather MODULATES the clock; it never replaces it.
 *
 * That choice is what makes the degraded path free. No location, no cache, a
 * timeout, an outage — every one of them lands on the identity function, and the
 * clock's palette passes through untouched. There is no "forecast unavailable"
 * branch to write, and therefore none to forget to test. Same discipline as
 * RecordOnlyInvoiceIssuer returning null rather than pretending to issue.
 */
final readonly class WeatherModulation implements AmbienceSource
{
    /** A fully overcast sky drains this share of the colour out of the page. */
    private const float CLOUD_DRAINS_CHROMA = 0.45;

    private const float CLOUD_DRAINS_VEIL = 0.35;

    /** Rain walks every hue this far towards blue. */
    private const float RAIN_COOLS_BY = 20.0;

    public function __construct(
        private AmbienceSource $clock,
        private SkyReadings $sky,
    ) {}

    public function resolve(DateTimeImmutable $at): Palette
    {
        $palette = $this->clock->resolve($at);

        try {
            $sky = $this->sky->current();
        } catch (Throwable) {
            return $palette;
        }

        if ($sky === null) {
            return $palette;
        }

        $cooling = $sky->precipitation > 0.0 ? self::RAIN_COOLS_BY : 0.0;

        return new Palette(
            neutralHue: $palette->neutralHue + $cooling,
            primaryHue: $palette->primaryHue + $cooling,
            haloHues: array_map(
                static fn (float $hue): float => $hue + $cooling,
                $palette->haloHues,
            ),
            chroma: $palette->chroma * (1.0 - self::CLOUD_DRAINS_CHROMA * $sky->cloudCover),
            veil: $palette->veil * (1.0 - self::CLOUD_DRAINS_VEIL * $sky->cloudCover),
        );
    }
}
