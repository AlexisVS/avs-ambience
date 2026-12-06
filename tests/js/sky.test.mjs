import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cachedSkyFor, pinnedDate } from '../../resources/js/sky.js';

test('a pinned moment is a wall-clock time read in the browser time zone', () => {
    const date = pinnedDate('2025-09-21T20:00');

    assert.equal(date.getFullYear(), 2025);
    assert.equal(date.getMonth(), 8);
    assert.equal(date.getDate(), 21);
    assert.equal(date.getHours(), 20);
    assert.equal(date.getMinutes(), 0);
});

test('no pinned moment, or an unreadable one, lets the clock run', () => {
    assert.equal(pinnedDate(null), null);
    assert.equal(pinnedDate(undefined), null);
    assert.equal(pinnedDate(''), null);
    assert.equal(pinnedDate('dusk'), null);
});

test('the cached sky serves only the place it was fetched for, and only while fresh', () => {
    const now = 1_000_000_000;
    const entry = { fetchedAt: now - 60_000, place: '50.8,4.4', body: { weather: 'brussels' } };

    assert.deepEqual(cachedSkyFor(entry, { latitude: 50.8, longitude: 4.4 }, now, 600_000), { weather: 'brussels' });
    assert.equal(cachedSkyFor(entry, { latitude: 50.6, longitude: 5.6 }, now, 600_000), null);
    assert.equal(cachedSkyFor(entry, { latitude: 50.8, longitude: 4.4 }, now + 600_000, 600_000), null);
    assert.equal(cachedSkyFor({ fetchedAt: now, body: {} }, { latitude: 50.8, longitude: 4.4 }, now, 600_000), null);
    assert.equal(cachedSkyFor(null, { latitude: 50.8, longitude: 4.4 }, now, 600_000), null);
});
