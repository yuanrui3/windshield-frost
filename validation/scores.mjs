// A warning here is a binary decision about the front windshield at check time.
// Keep the three original risk categories intact for the poll and private log.
export const warn = row => row.risk === 'possible' || row.risk === 'likely';
export const likely = row => row.risk === 'likely';
export const split = '2026-07-01';

export function score(rows, rule = warn) {
  const result = { clear: 0, falseAlarms: 0, frosty: 0, detected: 0 };
  for (const row of rows) {
    if (row.frost) {
      result.frosty++;
      if (rule(row)) result.detected++;
    } else {
      result.clear++;
      if (rule(row)) result.falseAlarms++;
    }
  }
  return { ...result, missed: result.frosty - result.detected };
}

export function selectRows(observations, results, product) {
  return Object.entries(results.runs[product]).map(([id, run]) => ({ ...observations[id], ...run }));
}

// Earlier records alone choose a rule. Equal error counts keep the first candidate.
function fit(earlier, candidates) {
  let best;
  for (const [name, rule] of candidates) {
    const { falseAlarms, missed } = score(earlier, rule);
    const errors = falseAlarms + missed;
    if (!best || errors < best.errors) best = { name, rule, errors };
  }
  return best;
}

function compare(later, { name, rule }) {
  const disagreed = later.filter(row => warn(row) !== rule(row));
  const currentWins = disagreed.filter(row => warn(row) === row.frost).length;
  return { name, ...score(later, rule), currentWins, alternativeWins: disagreed.length - currentWins };
}

export function seasonCheck(rows) {
  const earlier = rows.filter(row => row.date < split);
  const later = rows.filter(row => row.date >= split);
  // Do not fit on the single earlier pair available for HRRR.
  if ([earlier, later].some(group => {
    const { clear, frosty } = score(group);
    return clear < 2 || frosty < 2;
  })) return null;
  const policies = [['Possible or likely', warn], ['Likely only', likely],
    ...[5, 10, 15].map(g => [`Central ice ≥ ${g} g/m²`, row => row.iceGM2 >= g])];
  const offsets = Array.from({ length: 11 }, (_, degrees) =>
    [`Air ≤ ${32 + degrees}°F`, row => row.airF <= 32 + degrees]);
  return {
    earlier: earlier.length, later: later.length,
    current: score(later), stricter: score(later, likely),
    fittedPolicy: compare(later, fit(earlier, policies)),
    fittedAir: compare(later, fit(earlier, offsets)),
  };
}
