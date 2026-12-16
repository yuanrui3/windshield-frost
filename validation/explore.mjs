import { likely, score, selectRows, warn } from './scores.mjs';

const el = id => document.getElementById(id);
async function load(name) {
  const response = await fetch(new URL(name + '.json', import.meta.url));
  if (!response.ok) throw new Error('Unavailable field test data');
  return response.json();
}

function morning(row, warning) {
  const entry = document.createElement('details');
  const label = document.createElement('summary');
  const outcome = row.frost ? (warning ? 'Frost detected' : 'Missed frost') :
    (warning ? 'False alarm' : 'Correctly quiet');
  label.textContent = row.date + ' · ' + row.station + ' · ' + outcome;
  const conditions = document.createElement('p');
  const risk = { low: 'unlikely', possible: 'possible', likely: 'likely' }[row.risk];
  conditions.textContent = `At ${row.time} local time, frost was ${risk} in the replay. Air ${row.airF.toFixed(1)}°F, modeled glass ${row.glassF.toFixed(1)}°F.` +
    (row.snow ? ' The model also showed snow on the glass.' : '');
  const report = document.createElement('p');
  report.textContent = (row.note || 'The observer reported frost on the windshield.') + ' ';
  const source = document.createElement('a');
  source.href = row.url;
  source.textContent = 'View ' + row.network + ' report';
  report.append(source);
  entry.append(label, conditions, report);
  return entry;
}

function setup(observations, results) {
  const explorer = el('explorer');
  function render() {
    const rule = el('policy').value === 'likely' ? likely : warn;
    const rows = selectRows(observations, results, el('product').value)
      .filter(row => !el('exclude-snow').checked || !row.snow);
    const { falseAlarms, clear, missed, frosty } = score(rows, rule);
    const filter = el('filter').value;
    const visible = rows.filter(row => {
      if (filter === 'false') return !row.frost && rule(row);
      if (filter === 'miss') return row.frost && !rule(row);
      return filter === 'all' || row.frost !== rule(row);
    });
    el('totals').textContent = `False alarms on ${falseAlarms} of ${clear} frost-free mornings. Missed frost on ${missed} of ${frosty} frosty mornings. Showing ${visible.length} of ${rows.length} records.`;
    el('cases').replaceChildren(...visible.reverse().map(row => morning(row, rule(row))));
  }
  explorer.addEventListener('change', render);
  render();
  explorer.hidden = false;
  el('fallback').hidden = true;
}

Promise.all([load('observations'), load('results')]).then(data => setup(...data)).catch(() => {
  el('fallback').prepend('The interactive comparison could not load. ');
});
