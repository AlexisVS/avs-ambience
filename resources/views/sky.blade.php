{{--
    The weather sphere behind every page (ADR-0057): a fixed layer over the page's
    own background and under its content. Absent when the profile switched it
    off — the script still loads, for the « météo » theme mode.
--}}
@if ($shown)
    <div
        class="amb-sky"
        data-amb-sky
        data-density="{{ $density }}"
        data-latitude="{{ $latitude }}"
        data-longitude="{{ $longitude }}"
        @if ($skyUrl) data-sky-url="{{ $skyUrl }}" @endif
        aria-hidden="true"
    ></div>
@endif
@vite(config('ambience.vite_entry', 'resources/js/ambience/app.js'))
