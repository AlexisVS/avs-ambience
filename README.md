# alexisvs/ambience

The weather sphere and the seasonal ambience, copied from `avs-automation` (`app/Ambience`, `resources/js/ambience`,
the `.amb-*` CSS) and shared with Agentic OS. Behaviour and defaults are the CRM's, unchanged (Brussels fallback included).
Namespace `Alexisvs\Ambience` (was `App\Ambience`). Where the package is hosted is Alexis's decision: nothing here decides it.

## What the package owns

Domain (palette, clock, weather modulation, sphere setting), Open-Meteo adapters, `SkyController`, `AmbienceChrome`,
`AmbienceStyleTag`, the view `ambience::sky`, the JS engine (`resources/js`), the CSS (`resources/css/ambience.css`),
the route, and its tests. It stores nothing and imports no `User` model, no Filament.

## What the host does (adoption steps)

1. Require it: a Composer `path` repository to the package folder, then `composer require alexisvs/ambience:@dev`.
   The provider is auto-discovered (`extra.laravel.providers`). With `"options": {"symlink": false}` the package is copied into `vendor/`
   (needed in a container that does not see the folder: run `composer update alexisvs/ambience` after each change).
2. Bind `Alexisvs\Ambience\AmbiencePreferences`: `pinnedMoment()`, `weatherLocation()`, `placeName()`, `sphereSetting()`.
   The host owns the storage (CRM: columns `ambience_*` of `users`; OS: same names, migration `add_ambience_preferences_to_users`).
3. Keep the location fallback in the host. The package reads NO latitude or longitude from config: the CRM's
   `weatherLocation()` keeps falling back on `config('ambience.weather.latitude' / 'longitude')` (env `AMBIENCE_LATITUDE`, `AMBIENCE_LONGITUDE`)
   when the account has no place. That fallback, and those two config keys, stay in the CRM's own `config/ambience.php`
   (which also repeats `cache_minutes`, `timeout_seconds` and the `route` keys, since config files merge one level deep).
4. Route `ambience/sky` (name `ambience.sky`, middleware `web`, `auth`) is registered by the package. A host that registers it itself
   (the CRM, inside its Filament panel) sets `ambience.route.register` = `false` and `ambience.route.name` = `filament.admin.ambience.sky`;
   `AmbienceChrome` builds the sky URL from that name.
5. Views: `AmbienceChrome::body()` renders `ambience::sky` (replaces the CRM's `filament.ambience.sky`).
   `AmbienceChrome::head()` inlines `head-theme.js` from the package.
6. Assets, one of two ways. Either import them from the package, with no copy in the host: set `ambience.vite_entry` to
   `vendor/alexisvs/ambience/resources/js/app.js`, list that path in the host's Vite inputs, and `@import` `vendor/alexisvs/ambience/resources/css/ambience.css`
   from the host's stylesheet (the CRM does this). Or publish them: `php artisan vendor:publish --tag=ambience-js` (to `resources/js/ambience`, the host's Vite then loads `app.js`;
   `app.js` imports its sibling modules) and `--tag=ambience-css` (to `resources/css/ambience.css`, which replaces the `.amb-*` blocks
   of the CRM's `theme.css`). The host supplies `--amb-canvas` and the `--amb-h-*` tokens' consumers; `AmbienceStyleTag` writes the tokens.
7. The theme key written by `app.js` and `head-theme.js` is `filament:theme:mode` (CRM). A host with another theme store (the OS reads `data-theme`)
   adapts those two files.

## Tests

`composer install && vendor/bin/pest`, and `node scripts/verify-ambience-astronomy.mjs` (needs Node; the PHP test skips without it).
