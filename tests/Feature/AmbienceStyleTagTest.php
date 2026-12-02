<?php

declare(strict_types=1);

use Alexisvs\Ambience\AmbienceSource;
use Alexisvs\Ambience\GeoPoint;
use Alexisvs\Ambience\Infrastructure\AmbienceStyleTag;
use Alexisvs\Ambience\Infrastructure\NoSkyReadings;
use Alexisvs\Ambience\Infrastructure\OpenMeteoSkyReadings;
use Alexisvs\Ambience\Palette;
use Alexisvs\Ambience\SkyReading;
use Alexisvs\Ambience\SkyReadings;
use Illuminate\Support\Facades\Http;


it('writes the seven ambience tokens', function (): void {
    $css = (string) app(AmbienceStyleTag::class)();

    foreach (['--amb-h-neutral', '--amb-h-primary', '--amb-h-1', '--amb-h-2', '--amb-h-3', '--amb-chroma', '--amb-veil-base'] as $token) {
        expect($css)->toContain($token);
    }
});

it('emits nothing but numbers, so the tag cannot carry markup', function (): void {
    $css = (string) app(AmbienceStyleTag::class)();

    expect($css)->toMatch('#^<style>:root\{(--[a-z0-9-]+:-?\d+\.\d{3};?)+\}</style>$#');
});

it('writes the veil as a base, because a mode rule would out-specify the final value', function (): void {
    $css = (string) app(AmbienceStyleTag::class)();

    expect($css)->toContain('--amb-veil-base:');
    expect(str_contains($css, '--amb-veil:'))->toBeFalse();
});

it('falls back to no sky readings when nobody has said where they are', function (): void {
    config()->set('ambience.weather.latitude', null);
    config()->set('ambience.weather.longitude', null);
    Http::fake();

    expect(app(SkyReadings::class))->toBeInstanceOf(NoSkyReadings::class);
    Http::assertNothingSent();
});

it('reads cloud cover and rain from Open-Meteo', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(['current' => ['cloud_cover' => 75, 'precipitation' => 1.4]])]);

    $reading = (new OpenMeteoSkyReadings(new GeoPoint(50.633, 5.567)))->current();

    expect($reading)->toBeInstanceOf(SkyReading::class)
        ->and($reading?->cloudCover)->toBe(0.75)
        ->and($reading?->precipitation)->toBe(1.4);
});

it('answers null rather than throwing when the forecast service fails', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(status: 503)]);

    expect((new OpenMeteoSkyReadings(new GeoPoint(50.633, 5.567)))->current())->toBeNull();
});

it('keeps painting the panel when the forecast service is down', function (): void {
    Http::fake(['api.open-meteo.com/*' => Http::response(status: 503)]);
    config()->set('ambience.weather', ['latitude' => 50.633, 'longitude' => 5.567, 'cache_minutes' => 30, 'timeout_seconds' => 3]);

    expect(app(AmbienceSource::class)->resolve(new DateTimeImmutable('2026-06-21 14:00:00')))
        ->toBeInstanceOf(Palette::class);
});
