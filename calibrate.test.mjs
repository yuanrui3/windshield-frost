import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./calibrate.mjs', import.meta.url));
const headers = [
  'Source event ID', 'Forecast date', 'Surface', 'Explicit observation', 'Classification',
  'Issued verdict', 'Issued at UTC', 'Recorded at UTC', 'Channel', 'Checked at local',
  'Cleared at local', 'Model version', 'Reported assessment', 'Departure local',
  'Parking cover', 'Sun exposure', 'Initially wet',
];

// All examples are synthetic. At 02:00 UTC it is still the previous evening in Indiana.
function reply(day, changes = {}) {
  const date = '2026-12-' + String(day).padStart(2, '0');
  const row = [
    'gmail:example-' + day, date, 'front', 'clear', 'false-positive',
    'likely', date + 'T02:00:00Z', date + 'T13:30:00Z', 'gmail', '',
    '', 'v1', '', '08:00', 'open', 'moderate', 'false',
  ];
  for (const [column, value] of Object.entries(changes)) {
    const index = headers.indexOf(column);
    assert.notEqual(index, -1);
    row[index] = value;
  }
  return row;
}

function evaluate(rows, csv = false) {
  const values = [headers, ...rows];
  const input = csv ? values.map(row => row.join(',')).join('\r\n') : JSON.stringify({ values });
  return JSON.parse(execFileSync(process.execPath, [script, '-'], { input, encoding: 'utf8' }));
}

test('untimed replies describe volunteered outcomes by issued version and warning level only', () => {
  const report = evaluate([
    reply(1),
    reply(2, { 'Issued verdict': 'possible', Classification: 'uncertain' }),
    reply(3, { 'Explicit observation': 'frost', Classification: 'true-positive' }),
    reply(4, { 'Issued verdict': 'low', 'Explicit observation': 'ice', Classification: 'false-negative' }),
    reply(5, { 'Model version': 'v2', 'Recorded at UTC': '2026-12-06T12:00:00Z' }),
  ], true);
  assert.equal(report.untimedGmail.distinctMornings, 5);
  const [first, second] = report.untimedGmail.byModelVersion;
  assert.deepEqual(first, {
    modelVersion: 'v1', reportedMornings: 4, warningsReported: 3, clearAfterWarning: 2,
    outcomesByIssuedRisk: {
      low: { icy: 1, clear: 0 }, possible: { icy: 0, clear: 1 }, likely: { icy: 1, clear: 1 },
    },
  });
  assert.equal(second.modelVersion, 'v2');
  assert.equal(second.reportedMornings, 1);
  assert.equal(report.distinctMornings, 0);
  assert.equal(report.commonHoldoutStarts, null);
  assert.equal(report.results.every(surface => surface.matchedMornings === 0), true);
  assert.equal(JSON.stringify(report).includes('gmail:example'), false);
});

test('missing or contradictory metadata and non-front or non-Gmail replies are excluded', () => {
  const invalid = [
    { 'Source event ID': ' ' }, { 'Source event ID': 'form:123' }, { Channel: 'website' },
    { Surface: 'side' }, { Surface: 'mirror' }, { 'Explicit observation': '' },
    { 'Explicit observation': 'snow' }, { 'Explicit observation': 'frost' },
    { Classification: 'unverified' }, { 'Issued verdict': '' }, { 'Model version': '' },
    { 'Reported assessment': 'true-positive' }, { 'Departure local': '08:99' },
    { 'Checked at local': 'unknown' }, { 'Checked at local': '06:59' }, { 'Sun exposure': 'unknown' },
    { 'Initially wet': '' }, { 'Parking cover': '' }, { 'Forecast date': '2026-02-30' },
    { 'Issued at UTC': '2026-02-30T00:00:00Z' }, { 'Recorded at UTC': '2026-12-21T12:00' },
    { 'Issued verdict': 'possible', Classification: 'uncertain', 'Reported assessment': 'false-negative' },
  ];
  const report = evaluate([[], Array(17).fill(''), ...invalid.map((changes, i) => reply(i + 1, changes))]);
  assert.equal(report.sheetRows, invalid.length);
  assert.equal(report.untimedGmail.distinctMornings, 0);
  assert.equal(report.distinctMornings, 0);
  assert.equal(Object.values(report.excluded).reduce((a, b) => a + b, 0), invalid.length);
});

test('Indianapolis midnight bounds issuance and reporting without guessing a check time', () => {
  const report = evaluate([
    reply(1, { 'Issued at UTC': '2026-12-01T04:59:59Z', 'Recorded at UTC': '2026-12-01T05:00:00Z' }),
    reply(2, { 'Issued at UTC': '2026-12-02T05:00:00Z' }),
    reply(3, { 'Recorded at UTC': '2026-12-03T04:59:59Z' }),
    reply(4, { 'Issued at UTC': '2026-12-04T13:00:00Z' }),
    reply(5, { 'Forecast date': '2026-07-05', 'Issued at UTC': '2026-07-05T04:00:00Z' }),
  ]);
  assert.equal(report.untimedGmail.distinctMornings, 1);
  assert.equal(report.distinctMornings, 0);
});

test('duplicates count once and conflicting untimed reports count zero times', () => {
  const report = evaluate([
    reply(1), reply(1), reply(1, { 'Source event ID': 'gmail:another' }),
    reply(2), reply(2, { 'Explicit observation': 'frost', Classification: 'true-positive' }),
    reply(3), reply(3, { 'Parking cover': 'sheltered' }),
    reply(4), reply(4, { 'Model version': 'v2' }),
    reply(5), reply(5, { 'Issued at UTC': '2026-12-05T03:00:00Z' }),
  ]);
  assert.equal(report.untimedGmail.distinctMornings, 1);
  assert.equal(report.excluded['agreeing same-morning reports collapsed'], 2);
  assert.equal(report.excluded['reports disagree on the same morning and surface'], 8);
});

test('untimed replies cannot change timed samples, date splits or scores', () => {
  const timed = Array.from({ length: 30 }, (_, i) => reply(i + 1, {
    'Checked at local': '08:00',
    ...(i % 2 ? { 'Explicit observation': 'frost', Classification: 'true-positive' } :
      { 'Issued verdict': 'low', Classification: 'true-negative' }),
  }));
  const baseline = evaluate(timed);
  const mixed = evaluate([reply(2), ...timed, reply(31),
    reply(31, { 'Checked at local': '08:00', 'Recorded at UTC': '2026-12-31T12:59:00Z' }),
    reply(31, { 'Checked at local': '08:00', 'Issued at UTC': '2026-12-31T13:00:00Z' }),
  ]);
  assert.equal(mixed.untimedGmail.distinctMornings, 1);
  assert.equal(mixed.distinctMornings, 30);
  assert.deepEqual(mixed.eligibleByChannel, { gmail: 30, website: 0 });
  assert.equal(mixed.commonHoldoutStarts, '2026-12-21');
  assert.equal(mixed.results[0].byModelVersion[0].holdoutMornings, 10);
  assert.deepEqual(mixed.results, baseline.results);
});
