// Works out which way body weight is heading, from the last few entries.
// entries: [{ date: "YYYY-MM-DD", weight }], oldest first, one per date.
// Returns null until there are two entries to compare.
const ENTRIES = 5;

export function weightTrend(entries) {
  const recent = entries.slice(-ENTRIES);
  if (recent.length < 2) return null;
  const day = (e) => Date.parse(e.date) / 864e5;
  const average = (numbers) => numbers.reduce((a, b) => a + b, 0) / numbers.length;

  // Weight bounces around from day to day, so rather than just comparing the first and last entries,
  // find the straight line that fits them all best. Its slope is in pounds per day.
  const midDay = average(recent.map(day)), midWeight = average(recent.map((e) => e.weight));
  const slope = recent.reduce((sum, e) => sum + (day(e) - midDay) * (e.weight - midWeight), 0)
    / recent.reduce((sum, e) => sum + (day(e) - midDay) ** 2, 0);
  const days = Math.round(day(recent.at(-1)) - day(recent[0]));
  return { change: slope * days, days, count: recent.length, from: recent[0].date, to: recent.at(-1).date };
}

// Compares the latest entry with a goal: { weight, setOn }, where setOn is the date it was set.
// Returns null until there's an entry. Otherwise:
//   left: pounds from the goal; positive means above it, negative below
//   start: the entry the goal started from, which is the latest one when it was set
//   percent: how much of the way from start to goal, 0 to 100
//   reached: true once it's at the goal, or past it on the far side from where it started
export function goalProgress(entries, goal) {
  const latest = entries.at(-1);
  if (!latest) return null;
  const start = entries.findLast((e) => e.date <= goal.setOn) ?? entries[0];
  const left = Math.round((latest.weight - goal.weight) * 10) / 10;
  const total = start.weight - goal.weight;
  const reached = left === 0 || (total !== 0 && Math.sign(left) !== Math.sign(total));
  // Rounded down, so it can't say 100% before the goal is reached.
  const percent = reached ? 100 : total ? Math.max(0, Math.floor((1 - left / total) * 100)) : 0;
  return { left, start, percent, reached };
}
