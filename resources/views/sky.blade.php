{{--
    The layer and the engine. The script loads even when the sphere is off, for
    the « météo » theme mode: through Vite, or from the URLs a host without Vite
    names (AmbienceChrome::body()).
--}}
@include('ambience::layer')
@if ($engineUrl ?? null)
    @if ($stylesheetUrl ?? null)
        <link rel="stylesheet" href="{{ $stylesheetUrl }}"@if ($nonce ?? null) nonce="{{ $nonce }}"@endif>
    @endif
    <script type="module" src="{{ $engineUrl }}"@if ($nonce ?? null) nonce="{{ $nonce }}"@endif></script>
@else
    @vite(config('ambience.vite_entry', 'resources/js/ambience/app.js'))
@endif
