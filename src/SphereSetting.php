<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

/**
 * Whether the weather sphere floats behind the pages, and how much of it.
 *
 * Discreet is the default — a stored null means it: the sphere is the point of
 * the weather ambience, and its absence is a choice someone makes, not a gap to
 * fill. Immersive is the laboratory's density (a larger light, every particle,
 * sixty images a second) for someone who wants the weather more than the work.
 */
enum SphereSetting: string
{
    case Discreet = 'application';
    case Immersive = 'immersion';
    case Off = 'off';

    public static function fromStored(?string $value): self
    {
        return ($value === null ? null : self::tryFrom($value)) ?? self::Discreet;
    }

    public function isShown(): bool
    {
        return $this !== self::Off;
    }

    /** The engine's name for the density, `resources/js/ambience/engine.js` DENSITIES. */
    public function density(): string
    {
        return $this === self::Immersive ? 'immersion' : 'application';
    }
}
