<?php

declare(strict_types=1);

/*
 * The core is pure PHP: the seasonal walk and the weather modulation stay testable
 * without booting Laravel. The framework belongs to Infrastructure (adapters, style
 * tag, chrome, provider, controller).
 */
arch('the core uses no framework')
    ->expect('Alexisvs\Ambience')
    ->not->toUse(['Illuminate', 'Filament', 'Laravel'])
    ->ignoring('Alexisvs\Ambience\Infrastructure');
