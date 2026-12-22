// Works out suggested workouts, and what to try after a lift that felt easy or hard.
// Nothing in here touches the page or Firestore.

// Which muscle groups each split trains, in the order they get a turn. If there are more exercises than
// groups it goes round again, without Core, so a workout has one core exercise at most.
export const splits = {
  "Push": ["Chest", "Shoulders", "Triceps"],
  "Pull": ["Back", "Biceps", "Back", "Shoulders"],
  "Legs": ["Quads", "Hamstrings", "Core", "Glutes", "Calves"],
  "Upper Body": ["Chest", "Back", "Shoulders", "Biceps", "Triceps"],
  "Lower Body": ["Quads", "Hamstrings", "Glutes", "Calves"],
  "Full Body": ["Quads", "Chest", "Back", "Shoulders", "Core", "Hamstrings", "Biceps", "Triceps", "Glutes", "Calves"],
  "Bodyweight": ["Quads", "Chest", "Back", "Core", "Glutes", "Shoulders", "Triceps", "Hamstrings", "Calves"]
};

// Every exercise that could fill a muscle group's turn in a split.
function candidates(list, split, group) {
  const from = (type, groups) => (groups[group] ?? []).map((exercise) => ({
    type, exercise, group, main: list.mainLifts[type].includes(exercise)
  }));
  const all = [
    ...(split === "Bodyweight" ? [] : [...from("Lift", list.groups), ...from("Kettlebell", list.kettlebellGroups)]),
    ...from("Bodyweight", list.bodyweightGroups)
  ];
  if (group !== "Shoulders" || !["Push", "Pull"].includes(split)) return all;
  // Some shoulder exercises, like face pulls, belong with pull instead of push.
  return all.filter((x) => (x.type === "Lift" && list.pullShoulders.includes(x.exercise)) === (split === "Pull"));
}

// A random pick where something with twice the weight is twice as likely.
function pickOne(options, weight, random) {
  let left = random() * options.reduce((sum, x) => sum + weight(x), 0);
  return options.find((x) => (left -= weight(x)) < 0) ?? options.at(-1);
}

const lower = (names) => new Set(names.map((n) => n.toLowerCase()));

// weight(x) says how likely x should be: 1 is normal. taken is names to leave out. The same name under
// two types, like a barbell and a kettlebell deadlift, is never picked twice.
export function pickWorkout({ list, split, count, weight, taken = [], random = Math.random }) {
  const used = lower(taken), picked = [];
  const first = splits[split], later = first.filter((g) => g !== "Core");
  let mains = 0;
  for (let turn = 0, misses = 0; picked.length < count && misses < first.length + later.length; turn++) {
    const group = turn < first.length ? first[turn] : later[(turn - first.length) % later.length];
    let options = candidates(list, split, group).filter((x) => !used.has(x.exercise.toLowerCase()));
    if (!options.length) { misses++; continue; }
    misses = 0;
    // Aim for two main lifts, but don't force one that's disliked or was just done.
    const main = mains < 2 ? options.filter((x) => x.main && weight(x) >= 1) : [];
    if (main.length) options = main;
    const x = pickOne(options, weight, random);
    if (x.main) mains++;
    used.add(x.exercise.toLowerCase());
    picked.push(x);
  }
  // Main lifts first, while you're fresh, and core last.
  const order = (x) => (x.main ? 0 : x.group === "Core" ? 2 : 1);
  return picked.sort((a, b) => order(a) - order(b));
}

// Another exercise for the same muscle group, or undefined if there isn't one.
export function pickSwap({ list, split, group, weight, taken, random = Math.random }) {
  const used = lower(taken);
  const options = candidates(list, split, group).filter((x) => !used.has(x.exercise.toLowerCase()));
  return options.length ? pickOne(options, weight, random) : undefined;
}

// Kettlebells come in fixed sizes, so 5 lb more often isn't one you can pick up.
const bells = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120];

// The sets to try after ones that felt "Easy" or "Hard", or null if there's nothing to change.
// kind is "lift", "kettlebell", "bodyweight" or "timed".
export function nextSets(sets, difficulty, kind) {
  const up = difficulty === "Easy";
  if (!up && difficulty !== "Hard") return null;
  const step = (n, size, least) => (up ? n + size : Math.max(Math.min(n, least), n - size));
  const next = sets.map(({ reps, weight }) => {
    if (kind === "timed") return { reps: reps && step(reps, 5, 5), weight };
    if (kind === "bodyweight") return { reps: reps && step(reps, reps < 10 ? 1 : 2, 1), weight };
    if (!weight) return { reps, weight };
    if (kind === "kettlebell") return { reps, weight: (up ? bells.find((b) => b > weight) : bells.findLast((b) => b < weight)) ?? weight };
    return { reps, weight: step(weight, 5, 5) };
  });
  return next.some((s, i) => s.reps !== sets[i].reps || s.weight !== sets[i].weight) ? next : null;
}
