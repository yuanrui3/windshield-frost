import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, predict } from './model.mjs';

const date = '2026-12-15';
const origin = Date.parse('2026-12-14T00:00:00Z');
const hour = 3_600_000;
const dryCold = { temperature_2m: -6, dew_point_2m: -25, cloud_cover_low: 100, wind_speed_10m: 6 };

function weather(overrides = {}) {
  const values = {
    temperature_2m: -5,
    dew_point_2m: -5.5,
    cloud_cover_low: 0,
    cloud_cover_mid: 0,
    cloud_cover_high: 0,
    wind_speed_10m: 1,
    direct_radiation_instant: 0,
    diffuse_radiation_instant: 0,
    rain: 0,
    showers: 0,
    snowfall: 0,
    ...overrides,
  };
  const time = Array.from({ length: 49 }, (_, i) => (origin + i * hour) / 1000);
  return { hourly: { time, ...Object.fromEntries(Object.entries(values).map(
    ([key, value]) => [key, Array(time.length).fill(value)],
  )) } };
}

function setAt(input, variable, time, value) {
  input.hourly[variable][(Date.parse(time) - origin) / hour] = value;
}

test('snow on the glass reduces new frost even after the snowfall stops', () => {
  const input = weather();
  assert.equal(predict(input, DEFAULTS, date).risk, 'likely');
  setAt(input, 'snowfall', '2026-12-14T16:00:00Z', 1);
  const snowy = predict(input, DEFAULTS, date);
  assert.equal(snowy.risk, 'low');
  assert.equal(snowy.snowAtDeparture, true);
  assert.ok(snowy.atDeparture.ice < 0.005);
});

test('trace snow and a roof do not cancel a frost forecast', () => {
  const input = weather();
  const roof = { ...DEFAULTS, parking: 'covered' };
  const dryUnderRoof = predict(input, roof, date);
  setAt(input, 'snowfall', '2026-12-14T23:00:00Z', 0.01);
  assert.equal(predict(input, DEFAULTS, date).risk, 'likely');
  setAt(input, 'snowfall', '2026-12-14T23:00:00Z', 1);
  assert.deepEqual(predict(input, roof, date), dryUnderRoof);
});

test('snow can cover frost that formed earlier in the night', () => {
  const input = weather();
  setAt(input, 'snowfall', '2026-12-15T12:00:00Z', 1);
  const snowy = predict(input, DEFAULTS, date);
  assert.equal(snowy.snowAtDeparture, true);
  assert.equal(snowy.risk, 'likely');
});

test('rain can still freeze when snow is present', () => {
  const input = weather(dryCold);
  setAt(input, 'snowfall', '2026-12-14T23:00:00Z', 1);
  assert.equal(predict(input, DEFAULTS, date).risk, 'low');
  setAt(input, 'rain', '2026-12-15T09:00:00Z', 0.5);
  setAt(input, 'rain', '2026-12-15T10:00:00Z', 0.5);
  const snowy = predict(input, DEFAULTS, date);
  assert.equal(snowy.snowAtDeparture, true);
  assert.equal(snowy.risk, 'likely');
});

test('snow that melts can leave ice when the glass cools again', () => {
  const input = weather({ ...dryCold, dew_point_2m: -18, wind_speed_10m: 2 });
  setAt(input, 'temperature_2m', '2026-12-15T07:00:00Z', 7);
  setAt(input, 'temperature_2m', '2026-12-15T08:00:00Z', 7);
  assert.equal(predict(input, DEFAULTS, date).risk, 'low');
  setAt(input, 'snowfall', '2026-12-14T23:00:00Z', 0.25);
  const refrozen = predict(input, DEFAULTS, date);
  assert.equal(refrozen.snowAtDeparture, false);
  assert.equal(refrozen.risk, 'likely');
});
