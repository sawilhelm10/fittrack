// Firebase loaded straight from Google's CDN as ES modules: no build step, no npm.
// Pinned version so a Firebase release can't break the app under you.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, addDoc, setDoc, deleteDoc, doc, onSnapshot, query, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { readLiftList } from "./lifts.js";
import { drawChart } from "./chart.js";
import { weightTrend, goalProgress } from "./trend.js";
import { splits, pickWorkout, pickSwap, nextSets } from "./suggest.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// The key line for sync: Firestore keeps a local copy in IndexedDB. Writes land
// locally first (works offline / in a gym basement), then upload when there's signal.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

const INK = "#1f3f9e";            // the blue pen, for charts; matches --ink in style.css
const $ = (id) => document.getElementById(id);
let unsubscribe = null;
let unsubscribeLifts = null;
let unsubscribeWeights = null;
let unsubscribeBody = null;
let unsubscribeRatings = null;
let unsubscribeRoutines = null;
let workouts = [];                // everything logged, newest first
let weights = [];                 // body weight entries, oldest first, one per date
let height = null;                // in inches; null until this user has entered it
let goal = null;                  // goal weight: { weight, setOn }; null until this user has set one
let ratings = {};                 // this user's thumbs: exercise key -> 1 (up) or -1 (down)
let routines = [];                // saved routines: { id, name, exercises }, sorted by name
let liftList = readLiftList();    // the exercises to pick from; the built-in ones until Firestore's arrive

// ---------- Auth ----------
onAuthStateChanged(auth, (user) => {
  $("auth-view").hidden = !!user;
  $("app-view").hidden = !user;
  $("signout").hidden = !user;
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  if (unsubscribeLifts) { unsubscribeLifts(); unsubscribeLifts = null; }
  if (unsubscribeWeights) { unsubscribeWeights(); unsubscribeWeights = null; }
  if (unsubscribeBody) { unsubscribeBody(); unsubscribeBody = null; }
  if (unsubscribeRatings) { unsubscribeRatings(); unsubscribeRatings = null; }
  if (unsubscribeRoutines) { unsubscribeRoutines(); unsubscribeRoutines = null; }
  syncState = {};
  ratings = {};
  routines = [];
  renderRoutines();
  if (user) { startSync(user.uid); startLiftSync(); startWeightSync(user.uid); startBodySync(user.uid); startRatingSync(user.uid); startRoutineSync(user.uid); }
  else { workouts = []; weights = []; height = null; goal = null; editing = null; shown = PAGE; $("sync-status").textContent = "signed out"; }
  updateTimer();
});

$("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await runAuth(signInWithEmailAndPassword);
});
$("signup").addEventListener("click", () => runAuth(createUserWithEmailAndPassword));
$("signout").addEventListener("click", () => signOut(auth));

async function runAuth(fn) {
  $("auth-error").textContent = "";
  try { await fn(auth, $("email").value.trim(), $("password").value); }
  catch (err) { $("auth-error").textContent = err.code.replace("auth/", "").replaceAll("-", " "); }
}

// ---------- Data ----------
// Each user's data lives under users/{uid}/workouts, which the security rules lock to that user.
const workoutsRef = (uid) => collection(db, "users", uid, "workouts");

function startSync(uid) {
  const q = query(workoutsRef(uid), orderBy("date", "desc"));
  // onSnapshot = live subscription. Log a workout on your laptop and it appears on the phone
  // within a second or two. includeMetadataChanges lets us show pending vs. synced state.
  unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    // "estimate" gives entries still waiting to upload a local time, so lifts logged offline sort properly.
    workouts = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    const loggedAt = (w) => w.createdAt?.toMillis() ?? 0;
    workouts.sort((a, b) => b.date.localeCompare(a.date) || loggedAt(b) - loggedAt(a));
    render(uid);
    renderHistory();
    if (openItem === null) renderWorkout();   // its "felt hard last time" notes; not while sets are being typed in
    showSync("workouts", snap.metadata);
  }, (err) => {
    showSync("workouts", { failed: true });
    console.error(err);
  });
}

// Workouts, body weight, height and goal, ratings and routines sync separately, so "synced" has to mean all of them are.
let syncState = {};
function showSync(name, state) {
  syncState[name] = state;
  const any = (key) => Object.values(syncState).some((x) => x[key]);
  const text = any("failed") ? "error" : any("hasPendingWrites") ? "saving…" : any("fromCache") ? "offline" : "synced";
  $("sync-status").textContent = text;
  $("sync-status").className = `pill ${text === "synced" ? "synced" : "pending"}`;
}

// The exercise list is shared by every user: one document, shared/lifts. It's edited in the Firebase
// console; the security rules make it read-only from the app. It only holds names and settings. What
// each person logs stays in their own users/{uid} data.
function startLiftSync() {
  renderGroups();
  unsubscribeLifts = onSnapshot(doc(db, "shared", "lifts"), (snap) => {
    liftList = readLiftList(snap.data());
    renderGroups();
    render(auth.currentUser?.uid);   // "per side" and timed settings change how older entries read
  }, (err) => console.error("Couldn't load the lift list:", err));
}

// Fills a dropdown, keeping its first option (the label) and the current choice if it's still there.
function fillSelect(select, names) {
  const picked = select.value;
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  select.replaceChildren(select.options[0], ...sorted.map((n) => new Option(n, n)));
  select.value = names.includes(picked) ? picked : "";
}

// Each step refreshes the one after it: muscle group -> exercise -> that exercise's history.
// Kettlebell and Bodyweight skip the muscle group and go straight to their exercises.
function renderGroups() {
  fillSelect($("muscle-group"), Object.keys(liftList.groups));
  renderExercises();
}
function renderExercises() {
  const ungrouped = { Kettlebell: liftList.kettlebell, Bodyweight: liftList.bodyweight }[$("type").value];
  $("muscle-group").hidden = $("muscle-group").disabled = !!ungrouped;
  const names = ungrouped ?? liftList.groups[$("muscle-group").value] ?? [];
  fillSelect($("exercise"), names);
  $("exercise").hidden = $("exercise").disabled = !names.length;
  renderHistory();
}

// ---------- Exercise data ----------
// These types share the same fields and the timer. "Bodyweight" is exercises like push-ups; the
// "Body Weight" type further down is the page for tracking what you weigh.
const isStrength = (type) => ["Lift", "Kettlebell", "Bodyweight"].includes(type);
// Lifts logged before muscle groups existed kept their name in liftType.
const exerciseOf = (x) => x.exercise ?? x.liftType;
const isSide = (x) => x.perSide ?? !!liftList.perSide[x.type]?.includes(exerciseOf(x));
// Which history an exercise belongs to. That's its type, except that exercises listed under both Lift
// and Bodyweight, like pull-ups, count as Bodyweight wherever they were logged.
function historyOf(x) {
  const shared = x.type === "Lift" && liftList.sharedHistory.some((n) => n.toLowerCase() === exerciseOf(x)?.toLowerCase());
  return shared ? "Bodyweight" : x.type;
}
// Holds like a plank are timed: the "reps" of each set are seconds.
const isTimed = (x) => x.timed ?? (x.type === "Bodyweight" && liftList.timedHolds.includes(exerciseOf(x)));

// The muscle group an exercise trains. Lifts remember the one they were picked from; the rest are looked up.
function muscleOf(x) {
  if (x.type === "Lift" && x.muscleGroup) return x.muscleGroup;
  const groups = { Kettlebell: liftList.kettlebellGroups, Bodyweight: liftList.bodyweightGroups }[x.type] ?? liftList.groups;
  const name = exerciseOf(x)?.toLowerCase();
  return Object.keys(groups).find((g) => groups[g].some((n) => n.toLowerCase() === name)) ?? "Other";
}

// Every exercise has a list of sets, each { reps, weight }. Older ones stored one sets/reps/weight
// for the whole exercise, so spell those out as a list too. In the current workout, a set that's been
// checked off also has done: true. That's only for keeping track while lifting, so it isn't saved.
function setsOf(x) {
  if (x.setList) return x.setList;
  if (!x.sets && !x.reps && !x.weight) return [];
  return Array.from({ length: x.sets || 1 }, () => ({ reps: x.reps ?? null, weight: x.weight ?? null }));
}

// Saved workouts hold several exercises; older strength entries are a single exercise themselves.
function exercisesOf(w) {
  if (w.exercises) return w.exercises;
  return isStrength(w.type) && (exerciseOf(w) || setsOf(w).length) ? [w] : [];
}

// A separate copy in the current format, safe to edit without touching the saved workout.
function copyExercise(x) {
  return {
    type: x.type, exercise: exerciseOf(x) ?? "Unnamed lift", perSide: isSide(x), notes: x.notes ?? "",
    setList: setsOf(x).map((s) => ({ ...s })),
    ...(isTimed(x) && { timed: true }),
    ...(x.difficulty && { difficulty: x.difficulty }),   // "Easy" or "Hard"; Normal isn't stored
    ...(x.muscleGroup && { muscleGroup: x.muscleGroup })   // Firestore rejects undefined values
  };
}

// Total weight moved: reps x weight for every set, counting both sides when the weight is per side.
// Bodyweight exercises only count weight that was added, and holds don't move any.
const totalWeight = (x) => isTimed(x) ? 0 : setsOf(x).reduce((sum, s) => sum + (s.reps || 0) * (s.weight || 0), 0) * (isSide(x) ? 2 : 1);
const workoutWeight = (items) => items.reduce((sum, x) => sum + totalWeight(x), 0);
const pounds = (n) => `${Math.round(n).toLocaleString()} lb`;

// Estimated one rep max from the best set; 0 if there's no weight to go on. The formula needs the whole
// load, so it doesn't work for bodyweight exercises, where only the added weight is known.
const oneRepMax = (x) => historyOf(x) === "Bodyweight" ? 0 : Math.max(0, ...setsOf(x).map((s) => (s.reps ? (s.weight || 0) * (1 + s.reps / 30) : 0)));

// "3 × 8 @ 135 lb", "8, 8, 6 @ 135 lb" or "8 @ 135, 6 @ 145 lb", depending on what changed between sets.
function liftText(x) {
  const sets = setsOf(x);
  if (!sets.length) return "";
  const same = (key) => sets.every((s) => s[key] === sets[0][key]);
  if (historyOf(x) === "Bodyweight") {
    // "3 × 12", "3 × 30 sec per side" or "3 × 8 + 25 lb", where the weight is what was added
    const reps = (n) => `${n}${isTimed(x) ? " sec" : ""}${isSide(x) ? " per side" : ""}`;
    const added = (s) => (s.weight ? ` + ${s.weight} lb` : "");
    if (!same("weight")) return sets.map((s) => reps(s.reps) + added(s)).join(", ");
    return reps(same("reps") ? `${sets.length} × ${sets[0].reps}` : sets.map((s) => s.reps).join(", ")) + added(sets[0]);
  }
  const unit = ` lb${isSide(x) ? " per side" : ""}`;
  if (!same("weight")) return sets.map((s) => (s.weight ? `${s.reps} @ ${s.weight}` : s.reps)).join(", ") + unit;
  const reps = !sets[0].reps ? `${sets.length} sets`
    : same("reps") ? `${sets.length} × ${sets[0].reps}` : sets.map((s) => s.reps).join(", ");
  return sets[0].weight ? `${reps} @ ${sets[0].weight}${unit}` : reps;
}

// "Bench press · 3 × 8 @ 135 lb · 3,240 lb total"
function exerciseLine(x, total = totalWeight(x)) {
  const line = [exerciseOf(x), liftText(x), total && `${pounds(total)} total`,
    x.difficulty && `felt ${x.difficulty.toLowerCase()}`].filter(Boolean).join(" · ");
  return x.notes ? `${line} — ${x.notes}` : line;
}

// ---------- Small page helpers ----------
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;   // textContent = no HTML injection
  return el;
}
function makeButton(className, text, onclick, label) {
  const button = make("button", className, text);
  button.type = "button";
  button.onclick = onclick;
  if (label) button.setAttribute("aria-label", label);
  return button;
}
// Pen-stroke icons, drawn as SVG so they look the same on every phone.
const icons = {
  thumb: "M7 21H4a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 4 11h3m0 10V11l4-8.5a3 3 0 0 1 3 3V9h5.5a2 2 0 0 1 2 2.3l-1.3 8a2 2 0 0 1-2 1.7Z",
  up: "M12 20V4M5 11l7-7 7 7",
  down: "M12 4v16M5 13l7 7 7-7",
  swap: "M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"
};
function iconButton(name, onclick, label) {
  const button = makeButton("icon", "", onclick, label);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", icons[name]);
  svg.append(path);
  button.append(svg);
  return button;
}
function labelled(label, value) {
  const div = make("div");
  div.append(label, make("strong", "", value));
  return div;
}
// The same, with the value circled in red pen.
function record(label, value) {
  const div = labelled(label, value);
  div.lastChild.className = "record";
  return div;
}
// Reads an optional number field: blank becomes null.
function optionalNumber(id) {
  const n = parseFloat($(id).value);
  return Number.isFinite(n) ? n : null;
}

// ---------- History and progress ----------
// Histories are kept apart because some names, like Deadlift, are both a barbell and a kettlebell exercise.
const isExercise = (x, type, name) =>
  historyOf(x) === historyOf({ type, exercise: name }) && exerciseOf(x)?.toLowerCase() === name.toLowerCase() && setsOf(x).length > 0;

// The latest logged entry for an exercise (the one in the form, unless told otherwise), or undefined. workouts is newest first.
function lastLift(type = $("type").value, name = $("exercise").value) {
  for (const w of workouts) {
    const match = exercisesOf(w).findLast((x) => isExercise(x, type, name));
    if (match) return { ...match, date: w.date };
  }
}

// One row per day the exercise was done, oldest first, with that day's bests.
function progressOf(type, name) {
  const days = new Map();
  for (const w of [...workouts].reverse()) {
    const lifts = exercisesOf(w).filter((x) => isExercise(x, type, name));
    if (lifts.length) days.set(w.date, [...(days.get(w.date) ?? []), ...lifts]);
  }
  return [...days].map(([date, lifts]) => {
    const sets = lifts.flatMap(setsOf);
    return {
      date,
      oneRepMax: Math.max(...lifts.map(oneRepMax)),
      weight: Math.max(...sets.map((s) => s.weight || 0)),
      reps: Math.max(...sets.map((s) => s.reps || 0)),
      text: lifts.map(liftText).join("; ")
    };
  });
}
// The earliest day that reached the highest value.
const recordOf = (days, key) => days.reduce((best, d) => (d[key] > best[key] ? d : best));

function renderHistory() {
  const box = $("history");
  const type = $("type").value, name = $("exercise").value;
  box.hidden = !name;
  if (!name) return;
  const last = lastLift();
  if (!last) { box.replaceChildren("No history for this exercise yet", thumbs({ type, exercise: name })); return; }
  const side = isSide(last) ? " per side" : "";
  box.replaceChildren(
    labelled(`Last time (${last.date}): `, liftText(last)),
    ...feltNote(last, formSets, (sets) => {
      formSets = sets;
      renderSets($("form-sets"), formSets, { type, exercise: name });
      renderHistory();
    })
  );
  if (oneRepMax(last)) box.append(labelled("Estimated one rep max: ", pounds(oneRepMax(last)) + side));
  // A record is something that was really done: the heaviest weight lifted, never the estimate.
  const days = progressOf(type, name), heaviest = recordOf(days, "weight");
  if (historyOf(last) !== "Bodyweight") {
    if (heaviest.weight) box.append(record(`Personal record (${heaviest.date}): `, `${heaviest.weight} lb${side}`));
  } else {
    const best = recordOf(days, "reps");
    box.append(record(`Personal record (${best.date}): `, `${best.reps} ${isTimed(last) ? "sec" : "reps"}${side}`));
  }
  box.append(makeButton("link", "See progress", () => openProgress(type, name)), thumbs({ type, exercise: name }));
}

function openProgress(type, name) {
  const days = progressOf(type, name);
  if (!days.length) return;
  const side = isSide({ type, exercise: name }) ? " per side" : "";
  const history = historyOf({ type, exercise: name });
  const bodyweight = history === "Bodyweight", timed = isTimed({ type, exercise: name });
  $("progress-title").textContent = history === "Lift" ? name : `${name} (${history.toLowerCase()})`;
  const heaviest = recordOf(days, "weight"), strongest = recordOf(days, "oneRepMax"), most = recordOf(days, "reps");
  const weighted = heaviest.weight && !bodyweight;
  $("progress-records").replaceChildren(...(weighted ? [
    record(`Personal record (${heaviest.date}): `, `${heaviest.weight} lb${side}`),
    labelled(`Best estimated one rep max (${strongest.date}): `, pounds(strongest.oneRepMax) + side)
  ] : [
    record(`${timed ? "Longest hold" : "Most reps in a set"} (${most.date}): `, `${most.reps}${timed ? " sec" : ""}${bodyweight ? side : ""}`),
    ...(heaviest.weight ? [record(`Most added weight (${heaviest.date}): `, `${heaviest.weight} lb`)] : [])
  ]));
  $("progress-days").replaceChildren(...[...days].reverse().map((d) => labelled(`${d.date}: `, d.text)));
  $("progress").showModal();   // open first, so the chart can measure its width
  // Days logged without a weight would drop the lines to zero, so leave them off the weight chart.
  const points = weighted ? days.filter((d) => d.oneRepMax) : days;
  if (points.length < 2) $("progress-chart").textContent = "Log this on another day to see a chart.";
  else if (weighted) drawChart($("progress-chart"), points, [
    { key: "oneRepMax", label: "Estimated one rep max", color: INK },
    { key: "weight", label: "Heaviest weight", color: "#4a4a4a", circle: true }
  ], " lb");
  else drawChart($("progress-chart"), points, [{ key: "reps", label: timed ? "Longest hold" : "Most reps", color: INK, circle: true }], timed ? " sec" : "");
}
$("progress-close").addEventListener("click", () => $("progress").close());

// ---------- Set rows ----------
// The circled set number. Tapping it checks the set off, and tapping again undoes that.
function tickButton(set, i, onChange) {
  const button = makeButton("tick", "", () => {
    if (set.done) delete set.done; else set.done = true;
    show();
    onChange?.();
    if (set.done) startClockOnFirstCheck();
  }, `Set ${i + 1} done`);
  const show = () => {
    button.setAttribute("aria-pressed", !!set.done);
    button.replaceChildren(make("span", "", set.done ? "✓" : i + 1));
  };
  show();
  return button;
}
// Checking off the workout's first set starts its clock, in case Start was forgotten. Only the first, so
// a clock that was discarded stays off, and only for today, not when writing down an earlier workout.
function startClockOnFirstCheck() {
  if (editing || timerStart() || $("date").value !== today()) return;
  const sets = [...getBuffer().flatMap((x) => x.setList), ...formSets];
  if (sets.filter((s) => s.done).length === 1) startClock();
}
const withoutTicks = (sets) => sets.map(({ done, ...set }) => set);

// Draws one row per set of exercise x, editing the sets array in place.
function renderSets(box, sets, x, onChange) {
  const side = isSide(x) ? " per side" : "", timed = isTimed(x), bodyweight = historyOf(x) === "Bodyweight";
  const inputs = { reps: [], weight: [] };
  const redraw = () => { renderSets(box, sets, x, onChange); onChange?.(); };

  const field = (i, key, label) => {
    const input = make("input");
    const isReps = key === "reps";
    Object.assign(input, {
      type: "number", min: isReps ? 1 : 0, step: isReps ? 1 : "any",
      inputMode: isReps ? "numeric" : "decimal", required: isReps, value: sets[i][key] ?? ""
    });
    input.setAttribute("aria-label", `Set ${i + 1} ${label}`);
    // Changing a set also changes the ones right below it that had the same value, so a new
    // weight only needs typing once. Worked out on focus, before any digits change. Finished sets
    // already happened, so correcting one doesn't change the rest, and they aren't changed either.
    let followers = [];
    input.onfocus = () => {
      followers = [];
      if (sets[i].done) return;
      for (let j = i + 1; j < sets.length && sets[j][key] === sets[i][key] && !sets[j].done; j++) followers.push(j);
    };
    input.oninput = () => {
      const n = parseFloat(input.value);
      for (const j of [i, ...followers]) {
        sets[j][key] = Number.isFinite(n) ? n : null;
        if (j !== i) inputs[key][j].value = input.value;
      }
      onChange?.();
    };
    inputs[key].push(input);
    return input;
  };

  const header = make("div", "set head");
  header.append(
    make("span", "", "Set"),
    make("span", "", (timed ? "Seconds" : "Reps") + (bodyweight ? side : "")),
    make("span", "", bodyweight ? "Added lbs (opt.)" : `Lbs${side}`),
    make("span")
  );
  box.replaceChildren(header, ...sets.map((_, i) => {
    const row = make("div", "set");
    const remove = makeButton("del", "✕", () => { sets.splice(i, 1); redraw(); }, `Remove set ${i + 1}`);
    remove.style.visibility = sets.length > 1 ? "" : "hidden";
    row.append(editing ? make("span", "", i + 1) : tickButton(sets[i], i, onChange), field(i, "reps", timed ? "seconds" : "reps"), field(i, "weight", bodyweight ? "added pounds" : "pounds"), remove);
    return row;
  }), makeButton("link", "+ Add set", () => { sets.push(...withoutTicks([sets.at(-1) ?? { reps: 8, weight: null }])); redraw(); }));
}

// Sets with last time's weights. They're 3 sets of 8 (or 30 seconds for holds), unless told each set's reps.
const usualReps = (x) => (isTimed(x) ? 30 : 8);
function startingSets(type, exercise, reps = Array(3).fill(usualReps({ type, exercise }))) {
  const last = exercise ? setsOf(lastLift(type, exercise) ?? {}) : [];
  return reps.map((n, i) => ({ reps: n, weight: (last[i] ?? last.at(-1))?.weight ?? null }));
}
let formSets = [], formDifficulty;
function resetFormSets() {
  const type = $("type").value, exercise = $("exercise").value;
  formSets = startingSets(type, exercise);
  renderSets($("form-sets"), formSets, { type, exercise });
  setFormDifficulty();
}

// ---------- Difficulty ----------
// Easy, Normal or Hard for a whole exercise. Normal is stored as nothing at all.
function difficultyPicker(current, onPick) {
  const box = make("div", "difficulty");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "How did it feel?");
  box.append(...["Easy", "Normal", "Hard"].map((level) => {
    const button = makeButton("choice", level, () => onPick(level === "Normal" ? undefined : level));
    button.setAttribute("aria-pressed", level === (current ?? "Normal"));
    return button;
  }));
  return box;
}
function setFormDifficulty(level) {
  formDifficulty = level;
  $("form-difficulty").replaceChildren(difficultyPicker(level, setFormDifficulty));
}

// "Felt easy last time", with a button that swaps in the sets to try instead, leaving any that are
// already checked off. Empty if it felt normal.
function feltNote(last, sets, onAccept) {
  if (!last?.difficulty) return [];
  const note = make("div", "felt", `Felt ${last.difficulty.toLowerCase()} last time`);
  const history = historyOf(last);
  const next = nextSets(setsOf(last), last.difficulty, isTimed(last) ? "timed" : history === "Lift" ? "lift" : history.toLowerCase());
  const remaining = () => { const done = sets.filter((s) => s.done); return [...done, ...next.slice(done.length)]; };
  const same = next && remaining().length === sets.length && remaining().every((s, i) => s.reps === sets[i].reps && s.weight === sets[i].weight);
  if (next && !same) note.append(makeButton("try", `Try ${liftText({ ...last, setList: next })}`, () => onAccept(remaining())));
  return [note];
}

// ---------- Thumbs up and down ----------
// Kept in users/{uid}/settings/ratings, so they're private and follow the user to every device.
const ratingsRef = (uid) => doc(db, "users", uid, "settings", "ratings");
// Goes by history, so a pull-up has one rating whichever type it's picked from.
const ratingKey = (x) => `${historyOf(x)}: ${x.exercise}`;

function startRatingSync(uid) {
  unsubscribeRatings = onSnapshot(ratingsRef(uid), { includeMetadataChanges: true }, (snap) => {
    const saved = snap.data()?.ratings ?? {};
    // Only redraw for a new rating, so a sync update can't interrupt typing in a set.
    if (Object.keys({ ...saved, ...ratings }).some((key) => saved[key] !== ratings[key])) {
      ratings = saved;
      renderHistory();
      renderWorkout();
    }
    showSync("ratings", snap.metadata);
  }, (err) => {
    showSync("ratings", { failed: true });
    console.error(err);
  });
}

// Tapping the thumb that's already on takes the rating off again.
function thumbs(x) {
  const key = ratingKey(x), box = make("span", "thumbs");
  for (const [value, word] of [[1, "more"], [-1, "less"]]) {
    const on = ratings[key] === value;
    const button = iconButton("thumb", () => {
      // merge changes this one rating and leaves the others alone. Not awaited, for the same reason as saveWorkout.
      setDoc(ratingsRef(auth.currentUser.uid), { ratings: { [key]: on ? 0 : value } }, { merge: true })
        .catch((err) => alert("Save failed: " + err.message));
    }, `Suggest ${x.exercise} ${word} often`);
    button.setAttribute("aria-pressed", on);
    if (value < 0) button.classList.add("down");
    box.append(button);
  }
  return box;
}

// ---------- Routines ----------
// Named workouts to load again, each one a document in users/{uid}/routines. A routine keeps its
// exercises, their order and the reps of each set. The weights aren't kept; they come from last time.
const routinesRef = (uid) => collection(db, "users", uid, "routines");

function startRoutineSync(uid) {
  unsubscribeRoutines = onSnapshot(routinesRef(uid), { includeMetadataChanges: true }, (snap) => {
    routines = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    renderRoutines();
    showSync("routines", snap.metadata);
  }, (err) => {
    showSync("routines", { failed: true });
    console.error(err);
  });
}

function renderRoutines() {
  $("routines").hidden = !routines.length || !isStrength($("type").value);
  $("routine-list").replaceChildren(...routines.map((r) => {
    const li = make("li"), n = r.exercises.length;
    li.append(
      makeButton("secondary", `${r.name} · ${n} exercise${n === 1 ? "" : "s"}`, () => loadRoutine(r)),
      makeButton("del", "✕", () => {
        if (!confirm(`Delete your routine "${r.name}"? Workouts you've logged with it stay.`)) return;
        deleteDoc(doc(routinesRef(auth.currentUser.uid), r.id)).catch((err) => alert("Delete failed: " + err.message));
      }, `Delete routine ${r.name}`)
    );
    return li;
  }));
}

function loadRoutine(r) {
  addToWorkout(r.exercises.map(({ reps, ...x }) =>
    copyExercise({ ...x, setList: startingSets(x.type, x.exercise, reps.length ? reps : undefined) })));
}

// Using a name that's taken replaces that routine, which is how one gets updated.
function saveRoutine(items, button) {
  const name = prompt("Name this routine:")?.trim().slice(0, 40);
  if (!name) return;
  const same = routines.find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (same && !confirm(`Replace your routine "${same.name}" with these exercises?`)) return;
  const entry = {
    name,
    exercises: items.map((x) => ({
      type: x.type, exercise: exerciseOf(x), ...(x.muscleGroup && { muscleGroup: x.muscleGroup }),
      reps: setsOf(x).map((s) => (s.reps >= 1 ? s.reps : usualReps(x)))
    }))
  };
  // Not awaited, for the same reason as saveWorkout.
  const ref = routinesRef(auth.currentUser.uid);
  (same ? setDoc(doc(ref, same.id), entry) : addDoc(ref, entry)).catch((err) => alert("Save failed: " + err.message));
  button.textContent = `Saved as "${name}"`;
}
$("save-routine").addEventListener("click", () => saveRoutine(getBuffer(), $("save-routine")));

// ---------- Suggested workouts ----------
$("split").append(...Object.keys(splits).map((name) => new Option(name, name)));
$("split-count").append(...[3, 4, 5, 6, 7, 8, 9, 10].map((n) => new Option(`${n} exercises`, n)));
$("split-count").value = localStorage.getItem("suggestCount") ?? "5";
$("split-count").addEventListener("change", () => localStorage.setItem("suggestCount", $("split-count").value));

// How likely each exercise is to be suggested: thumbs count, and so does being in the last two workouts.
function suggestionWeight() {
  const recent = new Set(workouts.filter((w) => exercisesOf(w).length).slice(0, 2)
    .flatMap(exercisesOf).map((x) => ratingKey({ type: x.type, exercise: exerciseOf(x) })));
  return (x) => {
    const key = ratingKey(x);
    return ({ 1: 3, [-1]: 0.1 }[ratings[key]] ?? 1) * (recent.has(key) ? 0.2 : 1);
  };
}
// Turns a pick into an exercise for the current workout. "suggested" is what the swap button needs; it isn't saved.
const suggestedItem = (split, { type, exercise, group }) => ({
  ...copyExercise({ type, exercise, setList: startingSets(type, exercise), ...(type === "Lift" && { muscleGroup: group }) }),
  suggested: { split, group }
});

$("split-fill").addEventListener("click", () => {
  const split = $("split").value;
  if (!split) { $("split").focus(); return; }
  if (editing) { alert("Save or cancel your edits first."); return; }
  const current = getBuffer();
  if (current.length && !confirm(`Add these to the ${current.length} already in your current workout?`)) return;
  const picked = pickWorkout({
    list: liftList, split, count: Number($("split-count").value), weight: suggestionWeight(), taken: current.map((x) => x.exercise)
  });
  setItems([...current, ...picked.map((x) => suggestedItem(split, x))]);
  $("split").value = "";
  $("workout").scrollIntoView({ behavior: "smooth" });
});

function swapItem(items, i) {
  const { split, group } = items[i].suggested;
  const pick = pickSwap({ list: liftList, split, group, weight: suggestionWeight(), taken: items.map((x) => x.exercise) });
  if (!pick) { alert(`There are no other ${group.toLowerCase()} exercises to swap in.`); return; }
  setItems(items.map((x, j) => (j === i ? suggestedItem(split, pick) : x)));
}

$("muscle-group").addEventListener("change", () => { renderExercises(); resetFormSets(); });
$("exercise").addEventListener("change", () => { resetFormSets(); renderHistory(); });

// Strength, Other and Body Weight use different fields. Disabling a group as well as hiding it means
// a bad or missing value in a hidden field can't block the form from submitting.
function updateTypeFields() {
  const strength = isStrength($("type").value), weight = isWeight();
  $("app-view").classList.toggle("weight-page", weight);
  $("weight-page").hidden = !weight;
  $("weight-fields").hidden = $("weight-fields").disabled = !weight;
  $("lift-fields").hidden = $("lift-fields").disabled = !strength;
  $("form-feel").hidden = !strength;
  $("suggest").hidden = !strength;
  renderRoutines();
  $("other-fields").hidden = $("other-fields").disabled = strength || weight;
  $("submit").textContent = strength ? "Add to workout" : weight ? "Log weight" : "Log workout";
  renderExercises();
  resetFormSets();
  updateTimer();
  renderWeight();
}
$("type").addEventListener("change", () => {
  $("exercise").value = "";   // a barbell weight shouldn't carry over to a kettlebell
  updateTypeFields();
});

// ---------- Workout timer ----------
// Only the start time is stored, on this device. Elapsed time is worked out from it, so the timer
// stays right while the phone is locked or the app is closed.
let timerTick = null;
const timerKey = () => `workoutStart:${auth.currentUser?.uid}`;
const timerStart = () => Number(localStorage.getItem(timerKey())) || null;

function clockText(secs) {
  const two = (n) => String(n).padStart(2, "0");
  const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60;
  return h ? `${h}:${two(m)}:${two(secs % 60)}` : `${m}:${two(secs % 60)}`;
}

function updateTimer() {
  const start = timerStart();
  clearInterval(timerTick);
  if (start) timerTick = setInterval(showElapsed, 1000);
  $("timer-start").hidden = !!start;
  $("timer-discard").hidden = !start;
  $("timer").hidden = !start && !isStrength($("type").value);
  showElapsed();
  updateScreenLock();
  renderWorkout();
}
function showElapsed() {
  const start = timerStart();
  $("timer-clock").textContent = clockText(start ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : 0);
}

function startClock() {
  localStorage.setItem(timerKey(), Date.now());
  updateTimer();
}
$("timer-start").addEventListener("click", startClock);
$("timer-discard").addEventListener("click", () => {
  if (!confirm("Discard this workout's time?")) return;
  localStorage.removeItem(timerKey());
  updateTimer();
});

// The screen stays on while the workout clock is running. The phone drops the lock whenever the app
// goes to the background, so ask again on coming back. It can also say no, such as when it wants a
// tap first, so every tap checks too.
let screenLock = null, askingForLock = false;
async function updateScreenLock() {
  const wanted = () => !!timerStart() && document.visibilityState === "visible";
  if (!wanted()) { screenLock?.release(); screenLock = null; return; }
  if (askingForLock || (screenLock && !screenLock.released)) return;
  askingForLock = true;
  try { screenLock = await navigator.wakeLock?.request("screen") ?? null; }
  catch { screenLock = null; }
  askingForLock = false;
  if (!wanted()) updateScreenLock();   // the clock was stopped while waiting for the answer
}
document.addEventListener("visibilitychange", updateScreenLock);
document.addEventListener("click", updateScreenLock);

// ---------- Current workout (the buffer) ----------
// Exercises wait here until the whole workout is saved as one entry. Like the timer, it's kept on
// this device, so closing the app mid-workout doesn't lose anything.
// Editing a saved workout uses the same card, but leaves the buffer alone until you're done.
let editing = null;     // { workout, items }, where items is null for Other and for older runs, rides and swims
let openItem = null;    // which exercise in the card has its sets showing
const bufferKey = () => `workoutBuffer:${auth.currentUser?.uid}`;
const getBuffer = () => JSON.parse(localStorage.getItem(bufferKey()) ?? "[]")
  .map((x) => ({ ...copyExercise(x), ...(x.suggested && { suggested: x.suggested }) }));
const getItems = () => (editing ? editing.items ?? [] : getBuffer());

function storeItems(items) {
  if (editing) editing.items = items;
  else if (items.length) localStorage.setItem(bufferKey(), JSON.stringify(items));
  else localStorage.removeItem(bufferKey());
}
function setItems(items) {
  openItem = null;
  storeItems(items);
  renderWorkout();
}

// Moves an exercise one place up (step -1) or down (step 1).
function moveItem(items, i, step) {
  const to = i + step;
  const arrow = (n) => $("workout-items").children[n].querySelector(step < 0 ? ".move-up" : ".move-down");
  const before = arrow(i).getBoundingClientRect().top;
  [items[i], items[to]] = [items[to], items[i]];
  if (openItem === i) openItem = to;
  else if (openItem === to) openItem = i;
  storeItems(items);
  renderWorkout();
  // Scroll along with it, so the arrow stays under your finger for another tap.
  window.scrollBy(0, arrow(to).getBoundingClientRect().top - before);
  arrow(to).focus({ preventScroll: true });
}

function renderWorkout() {
  const items = getItems();
  const cardio = !!editing && !editing.items;
  $("workout").hidden = !editing && !items.length && !timerStart();
  $("workout-title").textContent = editing ? "Edit saved workout" : "Current workout";
  $("edit-fields").hidden = $("edit-cancel").hidden = !editing;
  $("edit-miles-label").hidden = !cardio;
  $("workout-form").hidden = cardio;
  $("workout-items").hidden = cardio;
  $("finish").textContent = editing ? "Save changes" : "Finish and save workout";
  $("save-routine").hidden = !!editing || !items.length;
  $("save-routine").textContent = "Save as a routine";
  // In the current workout, weight only counts once its set is checked off. Every set of a saved one was done.
  const lifted = (x) => totalWeight(editing ? x : { ...x, setList: x.setList.filter((s) => s.done) });
  const showTotal = () => {
    const sets = items.flatMap((x) => x.setList);
    const total = items.reduce((sum, x) => sum + lifted(x), 0);
    $("workout-total").replaceChildren(
      ...(!editing && sets.length ? [labelled("Sets done ", `${sets.filter((s) => s.done).length} of ${sets.length}`)] : []),
      ...(workoutWeight(items) ? [labelled("Total weight ", pounds(total))] : [])   // left out if no set has any, like only push-ups
    );
    $("workout-total").hidden = !$("workout-total").children.length;
  };
  showTotal();
  $("workout-items").replaceChildren(...items.map((x, i) => {
    const li = make("li");
    const text = make("div", "main");
    const showLine = () => { text.textContent = exerciseLine(x, lifted(x)); };
    showLine();
    const open = openItem === i;
    li.append(
      text,
      ...(x.suggested && !editing ? [iconButton("swap", () => swapItem(items, i), `Swap ${x.exercise} for another ${x.suggested.group.toLowerCase()} exercise`)] : []),
      makeButton("link", open ? "Done" : "Edit", () => { openItem = open ? null : i; renderWorkout(); }, `${open ? "Finish editing" : "Edit"} ${x.exercise}`),
      makeButton("del", "✕", () => setItems(items.filter((_, j) => j !== i)), `Remove ${x.exercise}`)
    );
    // The set circles, with the arrows for reordering beside them.
    const track = make("div", "track"), ticks = make("div", "ticks");
    // With the sets open, their rows have the same circles.
    if (!editing && !open) ticks.append(...x.setList.map((set, n) => tickButton(set, n, () => { storeItems(items); showLine(); showTotal(); })));
    track.append(ticks);
    if (items.length > 1) {
      const up = iconButton("up", () => moveItem(items, i, -1), `Move ${x.exercise} up`);
      const down = iconButton("down", () => moveItem(items, i, 1), `Move ${x.exercise} down`);
      up.classList.add("move-up");
      down.classList.add("move-down");
      up.style.visibility = i > 0 ? "" : "hidden";   // hidden but still taking up space, so the rows line up
      down.style.visibility = i < items.length - 1 ? "" : "hidden";
      track.append(up, down);
    }
    li.append(track);
    const tools = make("div", "tools");
    tools.append(difficultyPicker(x.difficulty, (level) => {
      if (level) x.difficulty = level; else delete x.difficulty;
      storeItems(items);
      renderWorkout();
    }));
    if (!editing) {
      tools.append(thumbs(x));
      li.append(...feltNote(lastLift(x.type, x.exercise), x.setList, (sets) => { x.setList = sets; storeItems(items); renderWorkout(); }));
    }
    li.append(tools);
    if (open) {
      const box = make("div", "sets");
      renderSets(box, x.setList, x, () => { storeItems(items); showLine(); showTotal(); });
      li.append(box);
    }
    return li;
  }));
}

// Which sets get saved: once any set in the workout is checked off, only the checked ones. If none
// are, they all count, so a workout can still be logged afterwards without checking anything off.
function savedSets(items) {
  const ticking = items.some((x) => x.setList.some((s) => s.done));
  return (x) => (ticking ? x.setList.filter((s) => s.done) : x.setList);
}

// Checks sets edited inside the card, which the form's own checks don't cover.
function setsAreValid(items) {
  const saved = savedSets(items);
  const bad = items.findIndex((x) => saved(x).some((s) => !(s.reps >= 1) || s.weight < 0));
  if (bad < 0) return true;
  openItem = bad;
  renderWorkout();
  alert(`Check the sets for ${items[bad].exercise}: each one needs at least 1 ${isTimed(items[bad]) ? "second" : "rep"}, and weight can't be negative.`);
  return false;
}
const workoutType = (items, fallback) => [...new Set(items.map((x) => x.type))].join(" + ") || fallback;
const notAdded = () => {
  const name = isStrength($("type").value) && $("exercise").value;
  return name ? `\n\n${name} is still in the form and hasn't been added.` : "";
};

$("finish").addEventListener("click", () => {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  if (editing) { saveEdit(uid); return; }
  const planned = getBuffer();
  const start = timerStart();
  if ((!planned.length && !start) || !setsAreValid(planned)) return;
  const saved = savedSets(planned);
  const items = planned.map((x) => ({ ...x, setList: withoutTicks(saved(x)) })).filter((x) => x.setList.length);
  const skipped = planned.filter((x) => saved(x).length < x.setList.length)
    .map((x) => `${x.exercise}: ${x.setList.length - saved(x).length} of ${x.setList.length} sets`);
  const leftOut = skipped.length ? `\n\nNot checked off, so these won't be saved:\n${skipped.join("\n")}` : "";
  const duration = start ? Math.max(1, Math.round((Date.now() - start) / 60000)) : null;
  // A timed workout that runs past midnight belongs to the day it started, unless another date was picked.
  const date = start && $("date").value === today() ? localDate(new Date(start)) : $("date").value || today();
  const details = [
    `${items.length} exercise${items.length === 1 ? "" : "s"}`,
    duration && `${duration} min`,
    workoutWeight(items) && `${pounds(workoutWeight(items))} total`
  ].filter(Boolean).join(", ");
  if (!confirm(`Save this workout for ${date}?\n${details}${leftOut}${notAdded()}`)) return;
  const formType = $("type").value;
  saveWorkout(uid, {
    type: workoutType(items, isStrength(formType) ? formType : "Lift"), date, duration, exercises: items.map(copyExercise), notes: ""
  });
  localStorage.removeItem(timerKey());
  setItems([]);
  $("date").value = today();
  updateTimer();
});

// ---------- Repeat and edit saved workouts ----------
function repeatWorkout(w) {
  // Last time's notes and difficulty were about that day, so they're left behind.
  addToWorkout(exercisesOf(w).filter((x) => exerciseOf(x)).map((x) => ({ ...copyExercise(x), notes: "", difficulty: undefined })).map(copyExercise));
}
// Puts a whole list of exercises in the current workout.
function addToWorkout(items) {
  if (editing) { alert("Save or cancel your edits first."); return; }
  const current = getBuffer();
  if (current.length && !confirm(`Add these to the ${current.length} already in your current workout?`)) return;
  setItems([...current, ...items]);
  $("workout").scrollIntoView({ behavior: "smooth" });
}

function startEdit(w) {
  if (editing && !confirm("Drop the edits you haven't saved?")) return;
  const strength = !!w.exercises || isStrength(w.type);
  // An older entry's note belongs to the whole entry, so don't repeat it on the exercise.
  const items = exercisesOf(w).map((x) => ({ ...copyExercise(x), ...(!w.exercises && { notes: "" }) }));
  editing = { workout: w, items: strength ? items : null };
  openItem = null;
  $("edit-date").value = w.date;
  $("edit-minutes").value = w.duration ?? "";
  $("edit-miles").value = w.distance ?? "";
  $("edit-notes").value = w.notes ?? "";
  renderWorkout();
  $("workout").scrollIntoView({ behavior: "smooth" });
}
function stopEdit() {
  editing = null;
  openItem = null;
  renderWorkout();
}
$("edit-cancel").addEventListener("click", stopEdit);

function saveEdit(uid) {
  const { workout, items } = editing;
  const date = $("edit-date").value;
  const duration = optionalNumber("edit-minutes"), distance = optionalNumber("edit-miles");
  if (!date) { alert("Pick a date."); return; }
  if (duration === null ? !items : duration < 1) { alert("Minutes must be at least 1."); return; }
  if (distance < 0) { alert("Miles can't be negative."); return; }
  if (items && !items.length && !duration) { alert("There's nothing left in this workout. Delete it instead."); return; }
  if (items && !setsAreValid(items)) return;
  if (items && notAdded() && !confirm(`Save your changes?${notAdded()}`)) return;
  const entry = { type: workout.type, date, duration, notes: $("edit-notes").value.trim() };
  if (items) Object.assign(entry, { type: workoutType(items, workout.type), exercises: items });
  else entry.distance = distance;
  // Replaces the whole entry but keeps when it was first logged. Not awaited, for the same reason as saveWorkout.
  setDoc(doc(db, "users", uid, "workouts", workout.id), { ...entry, createdAt: workout.createdAt ?? serverTimestamp() })
    .catch((err) => alert("Save failed: " + err.message));
  stopEdit();
}

// ---------- Logging ----------
$("workout-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const type = $("type").value;
  const notes = $("notes").value.trim();
  if (isWeight()) { logWeight(uid); return; }
  if (isStrength(type)) {
    const exercise = $("exercise").value;
    const item = { type, exercise, perSide: isSide({ type, exercise }), notes, setList: editing ? withoutTicks(formSets) : formSets };
    if (isTimed(item)) item.timed = true;
    if (formDifficulty) item.difficulty = formDifficulty;
    if (type === "Lift") item.muscleGroup = $("muscle-group").value;
    setItems([...getItems(), item]);
    // Ready for the next exercise, keeping the type, date and muscle group.
    $("exercise").value = $("notes").value = "";
    resetFormSets();
    renderHistory();
    return;
  }
  saveWorkout(uid, {
    type, date: $("date").value, notes,
    duration: parseInt($("duration").value, 10),
    distance: optionalNumber("distance")
  });
  e.target.reset();
  $("date").value = today();
  updateTypeFields();                            // reset put the type back to Lift
});

function saveWorkout(uid, entry) {
  // Deliberately NOT awaited: addDoc's promise only resolves once the server confirms,
  // which never happens while offline. The local write shows up in the list immediately anyway.
  // Dates are "YYYY-MM-DD", which sorts correctly as a string.
  addDoc(workoutsRef(uid), { ...entry, createdAt: serverTimestamp() })
    .catch((err) => alert("Save failed: " + err.message));
}

// ---------- Saved workouts ----------
const PAGE = 10;
let shown = PAGE;
$("more").addEventListener("click", () => { shown += PAGE; render(auth.currentUser?.uid); });

function render(uid) {
  $("list").replaceChildren(...workouts.slice(0, shown).map((w) => {
    const li = make("li");
    const main = make("div", "main");
    const exercises = exercisesOf(w);
    const total = workoutWeight(exercises);
    const title = [
      w.session || w.exercises ? `${w.type} workout` : w.type,
      exerciseOf(w),
      w.duration && `${w.duration} min`,
      w.distance && `${w.distance} mi`,
      !w.exercises && liftText(w),
      total && `${pounds(total)} total`
    ].filter(Boolean).join(" · ");
    main.append(make("div", "", title));
    // Tap an exercise to see its progress.
    for (const x of w.exercises ?? []) {
      main.append(makeButton("detail", exerciseLine(x), () => openProgress(x.type, exerciseOf(x))));
    }
    main.append(make("div", "meta", w.notes ? `${w.date} — ${w.notes}` : w.date));
    const actions = make("div", "actions");
    if (exercises.some((x) => exerciseOf(x))) actions.append(makeButton("link", "Do this again", () => repeatWorkout(w)));
    actions.append(makeButton("link", "Edit", () => startEdit(w)));
    if (w.exercises?.length) {
      const save = makeButton("link", "Save as a routine", () => saveRoutine(w.exercises, save));
      actions.append(save);
    }
    main.append(actions);
    li.append(main, makeButton("del", "✕", () => {
      if (!confirm("Delete this workout?")) return;
      if (editing?.workout.id === w.id) stopEdit();
      deleteDoc(doc(db, "users", uid, "workouts", w.id));
    }, "Delete workout"));
    return li;
  }));
  const older = workouts.length - shown;
  $("more").hidden = older <= 0;
  $("more").textContent = `Show more (${older} older)`;
  renderSummary();
}

function renderSummary() {
  const weekAgo = localDate(new Date(Date.now() - 6 * 864e5));
  const recent = workouts.filter((w) => w.date >= weekAgo);
  const mins = recent.reduce((a, w) => a + (w.duration || 0), 0);
  const miles = recent.reduce((a, w) => a + (w.distance || 0), 0);
  // Older entries hold one exercise each, so strength work counts once per day, or once per saved workout if more.
  const strength = recent.filter((w) => w.exercises || isStrength(w.type));
  let count = recent.length - strength.length;
  for (const date of new Set(strength.map((w) => w.date))) {
    count += Math.max(1, strength.filter((w) => w.date === date && (w.session || w.exercises)).length);
  }
  $("summary").replaceChildren(labelled("Last 7 days: ", [
    `${count} workout${count === 1 ? "" : "s"}`, `${mins} min`, miles && `${miles.toFixed(1)} mi`,
    `${pounds(workoutWeight(recent.flatMap(exercisesOf)))} lifted`
  ].filter(Boolean).join(" · ")), ...muscleSets(recent.flatMap(exercisesOf)));
}

// How many sets each muscle group got, most first, so the ones being missed are at the end.
function muscleSets(exercises) {
  const counts = new Map(Object.keys(liftList.groups).map((group) => [group, 0]));
  for (const x of exercises) counts.set(muscleOf(x), (counts.get(muscleOf(x)) ?? 0) + setsOf(x).length);
  if (![...counts.values()].some(Boolean)) return [];
  const list = make("ul");
  list.id = "muscle-sets";
  list.append(...[...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([group, n]) => {
    const li = make("li", n ? "" : "none");
    li.append(make("span", "", group), make("strong", "", n));
    return li;
  }));
  return [make("h2", "", "Sets per muscle group"), list];
}

// ---------- Body weight ----------
// Has its own page, picked from the same dropdown as the workout types.
const isWeight = () => $("type").value === "Body Weight";

// Stored in users/{uid}/weights. The date is also the document's ID, so there's only ever one entry
// per day: logging the same date again replaces it, which is how you fix a typo.
const weightRef = (uid, date) => doc(db, "users", uid, "weights", date);

function startWeightSync(uid) {
  const q = query(collection(db, "users", uid, "weights"), orderBy("date"));
  unsubscribeWeights = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    weights = snap.docs.map((d) => d.data());
    renderWeight();
    showSync("weights", snap.metadata);
  }, (err) => {
    showSync("weights", { failed: true });
    console.error(err);
  });
}

// "Trending down 1.8 lb over 12 days", with a line underneath saying what that's based on.
function trendLines() {
  const trend = weightTrend(weights);
  if (!trend) return [make("div", "", "Log your weight on another day to see a trend.")];
  const { change, days, count, from, to } = trend;
  const over = `over ${days} day${days === 1 ? "" : "s"}`;
  const size = Math.round(Math.abs(change) * 10) / 10;
  // Less than half a pound is too small to call a direction.
  const text = size < 0.5 ? `Holding steady ${over}` : `Trending ${change > 0 ? "up" : "down"} ${size} lb ${over}`;
  return [make("strong", "", text), make("div", "meta", `Best fit of your last ${count} entries, ${from} to ${to}`)];
}

// How the latest weight compares with the goal, like "11.2 lb to lose to reach 170 lb".
function goalLines() {
  const progress = goal && goalProgress(weights, goal);
  if (!progress) return [];
  const { left, start, percent, reached } = progress;
  const size = `${Math.abs(left)} lb`;
  const text = !reached ? `${size} to ${left > 0 ? "lose" : "gain"} to reach ${goal.weight} lb`
    : left ? `Goal reached! You're ${size} ${left > 0 ? "above" : "below"} ${goal.weight} lb` : `Goal reached! You're at ${goal.weight} lb`;
  const lines = [make("strong", "", text)];
  // There's no progress to show until there's a weigh-in after the one the goal started from.
  if (start !== weights.at(-1) && start.weight !== goal.weight) lines.push(make("div", "meta", `${percent}% of the way from ${start.weight} lb on ${start.date}`));
  return lines;
}

function renderWeight() {
  const latest = weights.at(-1);
  $("weight-entries").hidden = !latest;
  if (!latest) $("weight-info").textContent = "No weight logged yet";
  else $("weight-info").replaceChildren(
    labelled(`Latest (${latest.date}): `, `${latest.weight} lb`),
    ...(height ? [bmiLine(bmi(latest.weight, height))] : []),
    ...trendLines(),
    ...goalLines()
  );
  $("weight-days").replaceChildren(...[...weights].reverse().map(({ date, weight }) => {
    const li = make("li");
    li.append(labelled(`${date}: `, `${weight} lb${height ? ` · BMI ${bmi(weight, height).toFixed(1)}` : ""}`), makeButton("del", "✕", () => {
      if (!confirm(`Delete your weight for ${date}?`)) return;
      deleteDoc(weightRef(auth.currentUser.uid, date)).catch((err) => alert("Delete failed: " + err.message));
    }, `Delete weight for ${date}`));
    return li;
  }));
  renderWeightCharts();
}
function renderWeightCharts() {
  const box = $("weight-chart"), bmiBox = $("bmi-chart");
  bmiBox.hidden = weights.length < 2 || !height;
  if (weights.length < 2) box.replaceChildren();
  // The chart is drawn to fit its box, which has no width while the page is hidden.
  else if (box.clientWidth) {
    drawChart(box, weights, [{ key: "weight", label: "Weight", color: INK, decimals: 1 }], " lb",
      { target: goal && { name: "Goal", value: goal.weight } });
    if (height) drawChart(bmiBox, weights.map((w) => ({ date: w.date, bmi: bmi(w.weight, height) })),
      [{ key: "bmi", label: "BMI", color: INK, decimals: 1, describe: (n) => bmiBand(n).name }], "", { bands: bmiBands });
  }
}
window.addEventListener("resize", renderWeightCharts);   // such as turning the phone sideways

function logWeight(uid) {
  const date = $("date").value, weight = optionalNumber("weight");
  if (date > today()) { alert("That date hasn't happened yet."); return; }
  const logged = weights.find((w) => w.date === date);
  if (logged && logged.weight !== weight && !confirm(`Replace the ${logged.weight} lb you logged for ${date} with ${weight} lb?`)) return;
  // Not awaited, for the same reason as saveWorkout.
  setDoc(weightRef(uid, date), { date, weight }).catch((err) => alert("Save failed: " + err.message));
  $("weight").value = "";
  $("date").value = today();
}

// ---------- Height, BMI and goal weight ----------
// Height and goal are kept once per user, in users/{uid}/settings/body, so they follow them to every
// device. Each is saved with merge, which leaves the other one alone.
const bodyRef = (uid) => doc(db, "users", uid, "settings", "body");
const heightText = (inches) => `${Math.floor(inches / 12)} ft ${inches % 12} in`;

// The standard formula for pounds and inches, rounded to one decimal so the category always matches
// the number on screen: 24.96 shows as 25.0, so it has to count as Overweight.
const bmi = (pounds, inches) => Math.round(7030 * pounds / inches ** 2) / 10;

// The standard adult categories. Each one runs from its "from" up to, but not including, its "to".
const bmiBands = [
  { name: "Underweight", from: 0, to: 18.5, color: "#3aa0d8" },
  { name: "Normal", from: 18.5, to: 25, color: "#0aac23" },
  { name: "Overweight", from: 25, to: 30, color: "#fbb315" },
  { name: "Obese", from: 30, to: Infinity, color: "#dc3c3d" }
];
const bmiBand = (value) => bmiBands.find((b) => value < b.to);

function bmiLine(value) {
  const band = bmiBand(value);
  const badge = make("span", "badge"), dot = make("i");
  badge.style.background = `${band.color}33`;   // the 33 on the end makes it see-through
  dot.style.background = band.color;
  badge.append(dot, `${value.toFixed(1)} ${band.name}`);
  const line = make("div", "", "BMI: ");
  line.append(badge);
  return line;
}

function startBodySync(uid) {
  unsubscribeBody = onSnapshot(bodyRef(uid), { includeMetadataChanges: true }, (snap) => {
    const { heightInches: saved = null, goalWeight = null, goalSetOn } = snap.data() ?? {};
    // Only redraw a form for a new value, so a sync update can't close it while it's being filled in.
    if (saved !== height || (!saved && $("height-form").hidden)) { height = saved; showHeightForm(!height); }
    const newGoal = goalWeight !== (goal?.weight ?? null);
    goal = goalWeight && { weight: goalWeight, setOn: goalSetOn };
    if (newGoal || (!goal && $("goal-form").hidden)) showGoalForm(!goal);
    else if (goal && $("goal-form").hidden) showGoalForm(false);   // its BMI changes with the height
    renderWeight();
    showSync("body", snap.metadata);
  }, (err) => {
    showSync("body", { failed: true });
    console.error(err);
  });
}

// Shows either the height form or the saved height with a Change link.
function showHeightForm(open) {
  $("height-form").hidden = !open;
  $("height-saved").hidden = open;
  $("height-feet").value = height ? Math.floor(height / 12) : "";
  $("height-inches").value = height ? height % 12 : "";
  if (height) $("height-saved").replaceChildren(labelled("Height: ", heightText(height)), makeButton("link", "Change", () => showHeightForm(true)));
}

$("height-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const heightInches = optionalNumber("height-feet") * 12 + optionalNumber("height-inches");
  setDoc(bodyRef(uid), { heightInches }, { merge: true }).catch((err) => alert("Save failed: " + err.message));
  if (heightInches === height) showHeightForm(false);   // nothing new to sync, so close it here
});

// Shows either the goal form or the saved goal with links to change or remove it.
function showGoalForm(open) {
  $("goal-form").hidden = !open;
  $("goal-saved").hidden = open;
  $("goal-weight").value = goal?.weight ?? "";
  if (!goal) return;
  const goalBmi = height && bmi(goal.weight, height);
  const actions = make("div", "actions");
  actions.append(
    makeButton("link", "Change", () => showGoalForm(true), "Change goal weight"),
    makeButton("link", "Remove", () => { if (confirm("Remove your goal weight?")) saveGoal(null); }, "Remove goal weight")
  );
  $("goal-saved").replaceChildren(
    labelled("Goal weight: ", `${goal.weight} lb${goalBmi ? ` · BMI ${goalBmi.toFixed(1)}, ${bmiBand(goalBmi).name}` : ""}`), actions
  );
}

function saveGoal(goalWeight) {
  // A new goal starts from today, which is what its progress is measured from.
  setDoc(bodyRef(auth.currentUser.uid), { goalWeight, goalSetOn: goalWeight && today() }, { merge: true })
    .catch((err) => alert("Save failed: " + err.message));
}

$("goal-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!auth.currentUser) return;
  const goalWeight = optionalNumber("goal-weight");
  if (goalWeight === goal?.weight) showGoalForm(false);   // same goal, so keep its progress
  else saveGoal(goalWeight);
});

function localDate(d) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}
function today() { return localDate(new Date()); }
$("date").value = today();
updateTypeFields();

// iOS often resumes the app instead of relaunching it, so move the date on if it was left at an earlier "today".
let openedOn = today();
document.addEventListener("visibilitychange", () => {
  if ($("date").value === openedOn) $("date").value = today();
  openedOn = today();
});

// ---------- Service worker + update handling ----------
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("./sw.js").then((reg) => {
    // iOS home-screen apps often *resume* instead of relaunching, so check for a new
    // version every time the app comes back to the foreground.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update();
    });
  });
  // When a new service worker takes over, reload once so you're running the new code.
  // (Skipped on the very first install, when there was no previous version.)
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
}
