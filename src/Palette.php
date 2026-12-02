<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use InvalidArgumentException;

/**
 * The complete output of the ambience engine: seven numbers, and nothing else.
 *
 * Note what is ABSENT — there is no lightness here, and there never will be.
 * Filament's components read `var(--gray-*)` 797 times and `var(--primary-*)`
 * 137 times; those ramps take their L verbatim from Filament's own Zinc and
 * Amber. Since oklch's L *is* perceived lightness, freezing it freezes every
 * contrast ratio in the panel. A winter palette and a summer palette are
 * exactly as legible as each other — not by testing, but because no ambience
 * source is able to express the difference.
 */
final readonly class Palette
{
    private const float MAX_CHROMA = 5.0;

    public float $neutralHue;

    public float $primaryHue;

    /** @var list<float> */
    public array $haloHues;

    public float $chroma;

    public float $veil;

    /** @param list<float> $haloHues */
    public function __construct(
        float $neutralHue,
        float $primaryHue,
        array $haloHues,
        float $chroma,
        float $veil,
    ) {
        if (count($haloHues) !== 3) {
            throw new InvalidArgumentException('A palette lights the page with exactly three halos.');
        }

        if ($chroma < 0.0 || $chroma > self::MAX_CHROMA) {
            throw new InvalidArgumentException("Chroma multiplier {$chroma} sits outside 0..".self::MAX_CHROMA.'.');
        }

        if ($veil < 0.0 || $veil > 1.0) {
            throw new InvalidArgumentException("Veil {$veil} sits outside 0..1.");
        }

        $this->neutralHue = self::onWheel($neutralHue);
        $this->primaryHue = self::onWheel($primaryHue);
        $this->haloHues = array_map(self::onWheel(...), $haloHues);
        $this->chroma = $chroma;
        $this->veil = $veil;
    }

    private static function onWheel(float $hue): float
    {
        return fmod(fmod($hue, 360.0) + 360.0, 360.0);
    }
}
