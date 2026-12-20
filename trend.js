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
