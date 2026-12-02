<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

/**
 * What the person looking at the panel has asked for. Both answers are optional
 * and both defaults are "just follow the world": no pin means follow the clock,
 * no location means no weather modulation.
 */
interface AmbiencePreferences
{
    public function pinnedMoment(): ?PinnedMoment;

    public function weatherLocation(): ?GeoPoint;

    /*
     * The two answers the host application owns besides the pin and the place: the
     * place's name as the person typed it (shown by the sphere), and the sphere
     * setting itself. The package stores nothing; the host implements this contract.
     */
    public function placeName(): ?string;

    public function sphereSetting(): SphereSetting;
}
