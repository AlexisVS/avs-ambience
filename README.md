# alexisvs/ambience

The weather sphere and the seasonal ambience, copied from `avs-automation` (`app/Ambience`, `resources/js/ambience`,
the `.amb-*` CSS) and shared with Agentic OS. Behaviour and defaults are the CRM's, unchanged (Brussels fallback included).

## What the host provides

- A binding of `Alexisvs\Ambience\AmbiencePreferences` (pinned moment, weather location, place name, sphere setting).
  The package stores nothing: columns and the `User` model stay in the host.
- Assets: `php artisan vendor:publish --tag=ambience-js` (to `resources/js/ambience`) and `--tag=ambience-css`.
  The host loads `app.js` (Vite) and `ambience.css`, and supplies `--amb-canvas` and the `--amb-h-*` tokens' consumers.
- The theme key written by `app.js` and `head-theme.js` is `filament:theme:mode` (CRM). A host with another theme store adapts those two files.

## Route

`ambience/sky` (name `ambience.sky`, middleware `web`, `auth`), registered by the package. A host that registers it
itself sets `ambience.route.register` to `false` and `ambience.route.name` to its own route name.

## Tests

`composer install && vendor/bin/pest` and `node scripts/verify-ambience-astronomy.mjs` (needs Node).
