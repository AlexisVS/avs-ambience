<?php

declare(strict_types=1);

use Illuminate\Foundation\Vite;

beforeEach(function (): void {
    $hot = (string) tempnam(sys_get_temp_dir(), 'vite-hot');
    file_put_contents($hot, 'http://vite.test');
    app(Vite::class)->useHotFile($hot);
});

it('loads the engine from the published copy by default', function (): void {
    $html = view('ambience::sky', ['shown' => false])->render();

    expect($html)->toContain('http://vite.test/resources/js/ambience/app.js');
});

it('loads the engine from the entry the host names, so a host can import it from vendor without publishing', function (): void {
    config()->set('ambience.vite_entry', 'vendor/alexisvs/ambience/resources/js/app.js');

    $html = view('ambience::sky', ['shown' => false])->render();

    expect($html)->toContain('http://vite.test/vendor/alexisvs/ambience/resources/js/app.js')
        ->and($html)->not->toContain('http://vite.test/resources/js/ambience/app.js');
});
