<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use DateTimeImmutable;

/**
 * Pinning bypasses the weather as well as the hour, which is why this takes two
 * collaborators rather than wrapping one. Someone who pins "summer afternoon"
 * wants that exact look — having a rain shower drain the colour out of a
 * deliberately chosen palette would be a bug, not a feature.
 */
final readonly class PinnedAmbience implements AmbienceSource
{
    public function __construct(
        private AmbienceSource $live,
        private AmbienceSource $frozen,
        private AmbiencePreferences $preferences,
    ) {}

    public function resolve(DateTimeImmutable $at): Palette
    {
        $moment = $this->preferences->pinnedMoment();

        return $moment === null
            ? $this->live->resolve($at)
            : $this->frozen->resolve($moment->instant());
    }
}
