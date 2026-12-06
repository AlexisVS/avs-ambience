{{--
    The weather sphere behind every page (ADR-0057): a fixed layer over the page's
    own background and under its content. Absent when the profile switched it
    off. A host that loads the engine itself renders this view alone.
--}}
@if ($shown)
    <div
        class="amb-sky"
        data-amb-sky
        data-density="{{ $density }}"
        data-latitude="{{ $latitude }}"
        data-longitude="{{ $longitude }}"
        @if ($skyUrl ?? null) data-sky-url="{{ $skyUrl }}" @endif
        @if ($pinned ?? null) data-pinned="{{ $pinned }}" @endif
        aria-hidden="true"
    ></div>
@endif
