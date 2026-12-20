# Ambience

**A living background for Laravel applications: the interface takes the colour of the season and the hour, and a quiet weather sphere shows the real sky behind every page.**

| Day, clear sky | Night, snow |
|---|---|
| ![The sphere by day: a soft sun over seasonal halos](docs/sphere-day.png) | ![The sphere at night: snow falling through dark halos](docs/sphere-night-snow.png) |

Ambience paints; it never decides. It moves hue and chroma only, never lightness, so contrast and legibility stay
the host's. Built for (and extracted from) an agency CRM and its agent OS, it is a Laravel package with no
database of its own.

## What it does

- **A seasonal palette from the clock alone.** Seven CSS custom properties (`--amb-h-*`, `--amb-chroma`,
  `--amb-veil-base`) follow the season and the time of day, written as numbers into one inline `<style>` tag.
  With no network at all, the clock still produces a full palette.
- **Weather that modulates, never replaces.** Cloud cover and precipitation soften the palette. The forecast
  comes from [Open-Meteo](https://open-meteo.com) (free, no key, no account), fetched by the server and cached:
  the browser never talks to the provider.
- **The weather sphere.** A WebGL2 scene behind the page: sun and moon placed by real astronomy (SunCalc formulas,
  moon phase and bright limb), 19 sky states from clear to severe thunderstorm, rain, snow and hail that follow the
  wind, and lightning. Two densities (discreet, immersive) or off.
- **A « weather » theme mode.** Light or dark decided by the sun at the person's place, before the first paint,
  so a page at night never flashes light first.
- **Pinned moments.** Freeze the ambience on a named instant (winter morning, summer afternoon, autumn dusk…);
  a pinned moment ignores the weather.
- **Safe by construction.** Lightning respects WCAG 2.3.1 (at most two flashes in any second, soft envelopes, no
  red). Under `prefers-reduced-motion` it redraws once a second. It disappears under `prefers-contrast: more` and forced colours, and never takes a click.
  Coordinates sent to the browser are rounded to a tenth of a degree (about a city).

## Requirements

PHP 8.4+, Laravel 13, Vite. Node is only needed to run the astronomy checks.

## Installation

```bash
composer config repositories.ambience vcs https://github.com/AlexisVS/avs-ambience
composer require alexisvs/ambience:dev-main
```

The service provider is auto-discovered. Then bind the one contract the package leaves to you, where your
preferences live:

```php
use Alexisvs\Ambience\AmbiencePreferences;

$this->app->bind(AmbiencePreferences::class, MyAmbiencePreferences::class);
```

`AmbiencePreferences` answers four questions about whoever is looking: `pinnedMoment()`, `weatherLocation()`,
`placeName()` and `sphereSetting()`. No pin and no place are valid answers: the defaults simply follow the world.

Render the tokens in your `<head>` with `app(AmbienceStyleTag::class)()`, and the sphere with
`app(AmbienceChrome::class)->head()` and `->body()`. The detailed steps follow.

## Adoption steps in detail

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
5. Views: `AmbienceChrome::body()` renders `ambience::sky`, the layer plus the engine through Vite.
   A host without Vite passes the engine's URLs instead — `body(engineUrl: …, stylesheetUrl: …)` — and gets a
   `<script type="module">` (the engine is plain ES modules, no dependency). A host that loads the engine itself
   renders `ambience::layer` alone. `AmbienceChrome::head()` inlines `head-theme.js` from the package.
   Both take a CSP nonce (`head($nonce)`, `body(nonce: …)`); without one they use `Vite::cspNonce()`, if set.
   A pinned moment reaches the browser as a wall-clock time (`data-pinned`, `window.avsAmbienceAt`): the sphere and
   the theme freeze on it, under a clear sky, read in the browser's own time zone.
6. Assets, one of two ways. Either import them from the package, with no copy in the host: set `ambience.vite_entry` to
   `vendor/alexisvs/ambience/resources/js/app.js`, list that path in the host's Vite inputs, and `@import` `vendor/alexisvs/ambience/resources/css/ambience.css`
   from the host's stylesheet (the CRM does this). Or publish them: `php artisan vendor:publish --tag=ambience-js` (to `resources/js/ambience`, the host's Vite then loads `app.js`;
   `app.js` imports its sibling modules) and `--tag=ambience-css` (to `resources/css/ambience.css`, which replaces the `.amb-*` blocks
   of the CRM's `theme.css`). The host supplies `--amb-canvas` and the `--amb-h-*` tokens' consumers; `AmbienceStyleTag` writes the tokens.
7. `PlaceSearch::matching()` answers an empty list when nothing matches and throws `PlaceSearchUnavailable` when the
   service fails: tell the person to try again rather than "no such place".
8. Ending the sphere for good (a page replaced in place): `window.ambienceSphere.destroy()`, or `destroy()` on what
   `createSphere()` returns. `stop()` only pauses: a tab shown again starts it.
9. The sphere draws for the theme the page shows: `data-theme="dark|light"` on `<html>`, else Filament's `.dark` class,
   else the stored `filament:theme:mode`, `--default-theme-mode`, then the system. A host that switches its theme in place
   needs nothing more: the sphere watches those two attributes. The « weather » mode alone writes `filament:theme:mode`
   (`app.js`, `head-theme.js`): a host with another theme store adapts those two files to offer it.

## Tests

`composer install && vendor/bin/pest`, and `node --test tests/js/` (needs Node 18+, no dependency) for the browser-side helpers.

## License

Proprietary. The source is public to read; reuse needs the author's permission.
