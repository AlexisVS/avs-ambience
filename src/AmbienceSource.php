<?php

declare(strict_types=1);

namespace Alexisvs\Ambience;

use DateTimeImmutable;

/**
 * The instant is a parameter rather than an injected clock: determinism without
 * an abstraction to maintain. Callers at the edge pass `now()`; tests pass a date.
 */
interface AmbienceSource
{
    public function resolve(DateTimeImmutable $at): Palette;
}
