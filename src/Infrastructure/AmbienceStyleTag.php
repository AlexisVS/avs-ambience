<?php

declare(strict_types=1);

namespace Alexisvs\Ambience\Infrastructure;

use Alexisvs\Ambience\AmbienceSource;
use Alexisvs\Ambience\Palette;
use DateTimeImmutable;
use Illuminate\Support\HtmlString;

/**
 * The whole moving part of the theme: seven numbers in a <style> tag.
 *
 * Filament emits its own `:root` palette at base.blade.php:70 and our Vite theme
 * at :72; this lands on the `STYLES_AFTER` hook at :95, so it wins on source
 * order alone — no `!important`, no specificity war, no JavaScript, and no flash
 * on load because it is already in the document when the first paint happens.
 *
 * Veil is written as a BASE rather than the final value: dark mode scales it
 * down, and a `.dark` rule would out-specify anything written on `:root` here.
 */
final readonly class AmbienceStyleTag
{
    public function __construct(private AmbienceSource $ambience) {}

    public function __invoke(): HtmlString
    {
        return new HtmlString('<style>:root{'.$this->declarations($this->ambience->resolve(new DateTimeImmutable)).'}</style>');
    }

    private function declarations(Palette $palette): string
    {
        /*
         * Every value goes through %.3F, which can only ever produce digits, a dot
         * and a minus sign. Injection is impossible by construction rather than by
         * escaping — there is no path from user input to this string anyway, but
         * this keeps it true if one is ever added.
         */
        return implode(';', [
            $this->number('--amb-h-neutral', $palette->neutralHue),
            $this->number('--amb-h-primary', $palette->primaryHue),
            $this->number('--amb-h-1', $palette->haloHues[0]),
            $this->number('--amb-h-2', $palette->haloHues[1]),
            $this->number('--amb-h-3', $palette->haloHues[2]),
            $this->number('--amb-chroma', $palette->chroma),
            $this->number('--amb-veil-base', $palette->veil),
        ]);
    }

    private function number(string $token, float $value): string
    {
        return $token.':'.sprintf('%.3F', $value);
    }
}
