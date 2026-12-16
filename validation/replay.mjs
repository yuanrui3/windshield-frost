import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DEFAULTS, MODEL_VERSION, predict } from '../model.mjs';
import { score, likely, seasonCheck, selectRows } from './scores.mjs';

const file = name => new URL(name + '.json', import.meta.url);
export const read = name => JSON.parse(readFileSync(file(name), 'utf8'));
const clock = timeZone => new Intl.DateTimeFormat('sv-SE', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const indiana = clock('America/Indiana/Indianapolis');
const shifts = { 'America/Los_Angeles': -3, 'America/Denver': -2, 'America/Chicago': -1, 'America/New_York': 0 };

function run(observation, product, { start, ...series }) {
  const { date, time, zone } = observation;
  const local = clock(zone);
  const shift = shifts[zone] * 3600;
  const analysis = product === 'era5';
  const hours = analysis ? 72 : 47;
  const priorMidnight = Date.parse(date + 'T00:00:00Z') / 1000 - 86400;
  // Single runs begin one hour after initialization, when accumulations exist.
  assert.equal(start, priorMidnight + (analysis ? 0 : 19 * 3600));
  for (const values of Object.values(series)) {
    assert.equal(values.length, hours);
    assert(values.every(Number.isFinite));
  }
  // The live solver reads Indiana time. Preserve the station's wall clock
  // at every step, including DST changes, without shifting any weather values.
  const stamps = Array.from({ length: hours }, (_, i) => {
    const utc = start + i * 3600;
    assert.equal(indiana.format((utc + shift) * 1000), local.format(utc * 1000));
    return utc + shift;
  });
  const weather = { hourly: { ...series, time: stamps } };
  const settings = { ...DEFAULTS, departure: time };
  const out = predict(weather, settings, date, 'front');
  assert.equal(local.format(out.departure - shift * 1000), date + ' ' + time);
  const { air, glass, ice } = out.atDeparture;
  const sheltered = predict(weather, { ...settings, parking: 'sheltered' }, date, 'front');
  return {
    risk: out.risk, airF: air, glassF: glass, iceGM2: ice * 1000,
    snow: out.snowAtDeparture, shelteredRisk: sheltered.risk,
  };
}

export function replay(observations) {
  const runs = {};
  for (const product of ['ifs', 'hrrr', 'era5']) {
    runs[product] = {};
    for (const [id, weather] of Object.entries(read(product))) {
      assert(observations[id], 'Missing observation for ' + id);
      runs[product][id] = run(observations[id], product, weather);
    }
  }
  return { model: MODEL_VERSION, runs };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const observations = read('observations');
  const results = replay(observations);
  const report = {};
  for (const product of Object.keys(results.runs)) {
    const rows = selectRows(observations, results, product);
    report[product] = {
      warnings: score(rows), likelyOnly: score(rows, likely),
      sheltered: score(rows, row => row.shelteredRisk !== 'low'),
      excludingModeledSnow: score(rows.filter(row => !row.snow)),
      seasonCheck: seasonCheck(rows),
    };
  }
  console.log(JSON.stringify({ model: results.model, report }, null, 2));
  if (process.argv.includes('--write')) {
    writeFileSync(file('results'), JSON.stringify(results, null, 2) + '\n');
  }
}
