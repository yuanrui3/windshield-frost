import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read, replay } from './replay.mjs';
import { score, likely, seasonCheck, selectRows } from './scores.mjs';

const observations = read('observations');
const results = replay(observations);
const rows = product => selectRows(observations, results, product);

test('every station morning has one explicit outcome and an observation source', () => {
  assert.equal(Object.keys(observations).length, 40);
  for (const [id, row] of Object.entries(observations)) {
    assert.equal(id, row.station + '-' + row.date);
    assert.equal(typeof row.frost, 'boolean');
    const source = new URL(row.url);
    assert.equal(source.protocol, 'https:');
    assert.equal(source.hostname, row.frost ? 'mesonet.agron.iastate.edu' : 'dex.cocorahs.org');
    assert(source.href.includes(row.station));
  }
});

test('the published case viewer matches the live solver on every saved input', () => {
  const expected = read('results');
  assert.equal(results.model, expected.model);
  for (const [product, runs] of Object.entries(results.runs)) {
    assert.deepEqual(Object.keys(runs), Object.keys(expected.runs[product]));
    for (const [id, run] of Object.entries(runs)) {
      for (const [field, value] of Object.entries(run)) {
        const saved = expected.runs[product][id][field];
        const label = [product, id, field].join(' ');
        if (typeof value === 'number') assert(Math.abs(saved - value) < 1e-7, label);
        else assert.equal(value, saved, label);
      }
    }
  }
});

test('clear and frosty reports have separate denominators for each weather product', () => {
  for (const [product, clear, frosty, fp, tp, strictFP, strictTP] of [
    ['ifs', 9, 15, 5, 14, 4, 8], ['hrrr', 4, 8, 2, 6, 2, 3], ['era5', 19, 21, 15, 15, 7, 10],
  ]) {
    const set = rows(product);
    assert.deepEqual(score(set), { clear, falseAlarms: fp, frosty, detected: tp, missed: frosty - tp });
    assert.deepEqual(score(set, likely), {
      clear, falseAlarms: strictFP, frosty, detected: strictTP, missed: frosty - strictTP,
    });
  }
  assert.equal(rows('era5').filter(row => row.snow).length, 2);
  assert.equal(score(rows('era5').filter(row => !row.snow)).falseAlarms, 14);
});

test('the temperature cutoff and warning rule use only earlier dates', () => {
  const data = rows('ifs');
  const check = seasonCheck(data);
  assert.equal(check.earlier, 13);
  assert.equal(check.later, 11);
  assert.equal(check.current.falseAlarms, 2);
  assert.equal(check.current.missed, 1);
  assert.equal(check.stricter.falseAlarms, 1);
  assert.equal(check.stricter.missed, 3);
  assert.equal(check.fittedPolicy.name, 'Possible or likely');
  assert.equal(check.fittedAir.name, 'Air ≤ 36°F');
  assert.equal(check.fittedAir.currentWins, 5);
  assert.equal(check.fittedAir.alternativeWins, 1);
  const flipped = seasonCheck(data.map(row => row.date < '2026-07-01' ? row : { ...row, frost: !row.frost }));
  assert.equal(flipped.fittedAir.name, check.fittedAir.name);
  assert.equal(flipped.fittedPolicy.name, check.fittedPolicy.name);
  assert.equal(seasonCheck(rows('hrrr')), null);
});
