<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use DateTimeImmutable;
use DateTimeZone;

/**
 * The looks you can pin the panel to.
 *
 * Each one is an INSTANT, not a palette: pinning freezes the seasonal clock
 * rather than introducing a second definition of colour. So none of these can
 * drift away from the walk, none can break the lightness invariant, and tuning
 * the walk tunes every one of them at once — the same reason ADR-0034 keeps a
 * single `isSettled()` predicate instead of a second literal list.
 */
enum PinnedMoment: string
{
    case WinterMorning = 'winter-morning';
    case WinterNight = 'winter-night';
    case SpringAfternoon = 'spring-afternoon';
    case SummerDawn = 'summer-dawn';
    case SummerAfternoon = 'summer-afternoon';
    case AutumnDusk = 'autumn-dusk';

    /** A non-leap reference year keeps every instant stable forever. */
    private const int REFERENCE_YEAR = 2025;

    public function instant(): DateTimeImmutable
    {
        return new DateTimeImmutable(
            self::REFERENCE_YEAR.'-'.$this->dayAndHour(),
            new DateTimeZone('UTC'),
        );
    }

    private function dayAndHour(): string
    {
        return match ($this) {
            self::WinterMorning => '12-21 09:00:00',
            self::WinterNight => '12-21 23:00:00',
            self::SpringAfternoon => '03-21 14:00:00',
            self::SummerDawn => '06-21 06:00:00',
            self::SummerAfternoon => '06-21 14:00:00',
            self::AutumnDusk => '09-21 20:00:00',
        };
    }
}
