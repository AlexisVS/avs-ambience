import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backgroundMix, displayedThemeMode } from '../../resources/js/sky.js';

test('a page that shows its theme by data-theme is drawn in that theme, whatever the system says', () => {
    assert.equal(displayedThemeMode({ dataTheme: 'light' }), 'light');
    assert.equal(displayedThemeMode({ dataTheme: 'dark' }), 'dark');

    const systemDark = true;
    assert.equal(backgroundMix(displayedThemeMode({ dataTheme: 'light' }), 20, systemDark).dark, 0);
    assert.equal(backgroundMix(displayedThemeMode({ dataTheme: 'dark' }), 20, !systemDark).dark, 1);
});

test('the displayed theme wins over a stored mode that says otherwise', () => {
    assert.equal(displayedThemeMode({ dataTheme: 'dark', stored: 'light' }), 'dark');
    assert.equal(displayedThemeMode({ darkClass: true, stored: 'system' }), 'dark');
});

test('a Filament page keeps its stored mode, and its .dark class means dark', () => {
    assert.equal(displayedThemeMode({ stored: 'light' }), 'light');
    assert.equal(displayedThemeMode({ stored: 'dark', darkClass: true }), 'dark');
    assert.equal(displayedThemeMode({ stored: 'system' }), 'system');
});

test('the weather mode is the sun\'s, never the page\'s', () => {
    assert.equal(displayedThemeMode({ weather: true, dataTheme: 'light', darkClass: true, stored: 'light' }), 'weather');
});

test('a page that declares nothing follows its default, then the system', () => {
    assert.equal(displayedThemeMode({ fallback: 'dark' }), 'dark');
    assert.equal(displayedThemeMode({}), 'system');
    assert.equal(displayedThemeMode({ dataTheme: 'sepia' }), 'system');
});
