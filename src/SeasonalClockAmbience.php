<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use DateTimeImmutable;

/**
 * The year is one full turn of the colour wheel, anchored on the winter solstice.
 *
 * Each season therefore arrives by its own route rather than being looked up in a
 * table: spring climbs through teal, summer peaks at gold, autumn falls through
 * deep red, winter settles on blue. A season enum would change the whole panel
 * overnight on an arbitrary date; a continuous walk never moves more than a
 * degree a day, which is why nobody ever catches it happening.
 *
 * The hour is deliberately kept off the hue and put on PRESENCE instead — the
 * halos swell towards mid-afternoon and recede at night. Hue says what time of
 * YEAR it is; veil says what time of DAY it is. Two signals, two channels.
 */
final readonly class SeasonalClockAmbience implements AmbienceSource
{
    /** Deep blue — the coldest point of the year, and the anchor of the walk. */
    private const float SOLSTICE_HUE = 265.0;

    /** Where the walk stands at midsummer — the warm end, and amber's natural home. */
    private const float SUMMER_HUE = self::SOLSTICE_HUE - 180.0;

    /** Filament's own Amber. The primary ramp is unrotated when it lands here. */
    private const float AMBER_ANCHOR = 70.0;

    /**
     * How much of the year's walk the primary follows. At 1.0 it toured the whole
     * wheel and December's buttons were blue — an app that felt alive at the cost
     * of a brand with no anchor. At 0.18 it spans 65°, so three seasons out of four
     * stay recognisably amber and only winter drifts to a cool gold.
     */
    private const float PRIMARY_DAMPING = 0.18;

    /** Zero-based day-of-year of 21 December. */
    private const float SOLSTICE_DAY = 354.0;

    /** Hour at which the halos are at their faintest; they peak twelve hours later. */
    private const float DIMMEST_HOUR = 2.0;

    private const float VEIL_AT_NIGHT = 0.30;

    private const float VEIL_AT_PEAK = 0.62;

    private const float CHROMA_AT_NIGHT = 1.20;

    private const float CHROMA_AT_PEAK = 1.80;

    /** The three halos are spread around the seasonal hue so the page never reads flat. */
    private const float SECOND_HALO_OFFSET = 52.0;

    private const float THIRD_HALO_OFFSET = -64.0;

    public function resolve(DateTimeImmutable $at): Palette
    {
        $hue = self::SOLSTICE_HUE - $this->yearPhase($at) * 360.0;
        $presence = $this->presence($at);

        return new Palette(
            neutralHue: $hue,
            primaryHue: self::AMBER_ANCHOR + $this->signedArc($hue - self::SUMMER_HUE) * self::PRIMARY_DAMPING,
            haloHues: [$hue, $hue + self::SECOND_HALO_OFFSET, $hue + self::THIRD_HALO_OFFSET],
            chroma: self::CHROMA_AT_NIGHT + $presence * (self::CHROMA_AT_PEAK - self::CHROMA_AT_NIGHT),
            veil: self::VEIL_AT_NIGHT + $presence * (self::VEIL_AT_PEAK - self::VEIL_AT_NIGHT),
        );
    }

    /**
     * Brings a hue difference into (-180, 180]. Without it the damping walks the
     * long way round the wheel in autumn — September sits at 354°, which is 269°
     * *ahead* of midsummer but only 91° behind it, and only the short arc keeps
     * the result anywhere near amber.
     */
    private function signedArc(float $degrees): float
    {
        $wrapped = fmod(fmod($degrees, 360.0) + 540.0, 360.0) - 180.0;

        return $wrapped <= -180.0 ? $wrapped + 360.0 : $wrapped;
    }

    /** 0.0 on the winter solstice, rising to 1.0 the day before the next one. */
    private function yearPhase(DateTimeImmutable $at): float
    {
        $lengthOfYear = $at->format('L') === '1' ? 366.0 : 365.0;
        $elapsed = (float) $at->format('z') + $this->fractionOfDay($at);

        return fmod($elapsed - self::SOLSTICE_DAY + $lengthOfYear, $lengthOfYear) / $lengthOfYear;
    }

    /** 0.0 at the dimmest hour, 1.0 twelve hours later, on a cosine so dawn and dusk glide. */
    private function presence(DateTimeImmutable $at): float
    {
        $hour = $this->fractionOfDay($at) * 24.0;

        return (1.0 - cos((($hour - self::DIMMEST_HOUR) / 24.0) * 2.0 * M_PI)) / 2.0;
    }

    private function fractionOfDay(DateTimeImmutable $at): float
    {
        $seconds = (float) $at->format('H') * 3600.0
            + (float) $at->format('i') * 60.0
            + (float) $at->format('s');

        return $seconds / 86400.0;
    }
}
