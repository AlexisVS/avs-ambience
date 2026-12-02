<?php

declare(strict_types=1);

use Alexisvs\Ambience\Palette;

it('normalises hues onto the colour wheel', function (): void {
    $palette = new Palette(
        neutralHue: 420.0,
        primaryHue: -20.0,
        haloHues: [730.0, -370.0, 180.0],
        chroma: 1.0,
        veil: 0.5,
    );

    expect($palette->neutralHue)->toBe(60.0)
        ->and($palette->primaryHue)->toBe(340.0)
        ->and($palette->haloHues)->toBe([10.0, 350.0, 180.0]);
});

it('refuses a chroma multiplier outside its band', function (float $chroma): void {
    new Palette(70.0, 70.0, [70.0, 25.0, 300.0], $chroma, 0.5);
})->with([-0.1, 5.1])->throws(InvalidArgumentException::class);

it('refuses a veil outside zero to one', function (float $veil): void {
    new Palette(70.0, 70.0, [70.0, 25.0, 300.0], 1.0, $veil);
})->with([-0.01, 1.01])->throws(InvalidArgumentException::class);

it('refuses anything but three halo hues', function (): void {
    new Palette(70.0, 70.0, [70.0, 25.0], 1.0, 0.5);
})->throws(InvalidArgumentException::class);

/**
 * ADR note — the D7 invariant is made UNREPRESENTABLE rather than merely tested:
 * a Palette carries no lightness at all, so no ambience source can ever shift one.
 * Lightness lives only in the stylesheet, copied from Filament's own ramps.
 */
it('cannot express a lightness, which is what freezes every contrast ratio', function (): void {
    $properties = array_map(
        static fn (ReflectionProperty $p): string => strtolower($p->getName()),
        (new ReflectionClass(Palette::class))->getProperties(),
    );

    expect($properties)->not->toContain('lightness')
        ->and($properties)->not->toContain('luminance')
        ->and(implode(' ', $properties))->not->toContain('light');
});
