<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Process;
use Symfony\Component\Process\ExecutableFinder;

/*
 * The weather sphere's astronomy runs in the browser, in plain ES modules, and the
 * repository has no JavaScript test runner. Rather than add one, a Node script
 * checks it against known values — the solstices' sunrise and sunset over
 * Brussels, the phases on 2026's eclipses, no jump at the minute over four days,
 * the WCAG flash budget — and this test runs it, so the build breaks with it.
 */
it('holds the astronomy and the physics of the sphere to their reference values', function (): void {
    $result = Process::path(dirname(__DIR__, 2))->run(['node', 'scripts/verify-ambience-astronomy.mjs']);

    expect($result->exitCode())->toBe(0, $result->output().$result->errorOutput())
        ->and($result->output())->toContain("\nOK");
})->skip(
    fn (): bool => (new ExecutableFinder)->find('node') === null,
    'Node is not installed here; run `node scripts/verify-ambience-astronomy.mjs` by hand.',
);
