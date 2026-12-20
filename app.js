// Firebase loaded straight from Google's CDN as ES modules: no build step, no npm.
// Pinned version so a Firebase release can't break the app under you.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, addDoc, deleteDoc, doc, onSnapshot, query, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { starterLifts, starterKettlebell, perSide } from "./lifts.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

// The key line for sync: Firestore keeps a local copy in IndexedDB. Writes land
// locally first (works offline / in a gym basement), then upload when there's signal.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

const $ = (id) => document.getElementById(id);
let unsubscribe = null;
let unsubscribeLifts = null;
let workouts = [];                // everything logged, newest first
let liftGroups = starterLifts;    // muscle group -> exercise names
let kettlebellNames = starterKettlebell;

// ---------- Auth ----------
onAuthStateChanged(auth, (user) => {
  $("auth-view").hidden = !!user;
  $("app-view").hidden = !user;
  $("signout").hidden = !user;
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  if (unsubscribeLifts) { unsubscribeLifts(); unsubscribeLifts = null; }
  if (user) { startSync(user.uid); startLiftSync(); }
  else { workouts = []; $("sync-status").textContent = "signed out"; }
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
    render(uid, workouts);
    renderHistory();
    const s = $("sync-status");
    if (snap.metadata.hasPendingWrites) { s.textContent = "saving…"; s.className = "pill pending"; }
    else if (snap.metadata.fromCache) { s.textContent = "offline"; s.className = "pill pending"; }
    else { s.textContent = "synced"; s.className = "pill synced"; }
  }, (err) => {
    $("sync-status").textContent = "error";
    console.error(err);
  });
}

// The exercise list is shared by every user: document shared/lifts, field "groups", which maps each
// muscle group to an array of exercise names. It's edited in the Firebase console; the security
// rules make it read-only from the app. Until "groups" exists there, the list in lifts.js is used.
// Kettlebell exercises work the same way, from a plain "kettlebell" array in the same document.
const validNames = (names) => Array.isArray(names) ? names.filter((n) => typeof n === "string" && n.trim()) : [];

function startLiftSync() {
  renderGroups();
  unsubscribeLifts = onSnapshot(doc(db, "shared", "lifts"), (snap) => {
    const groups = {};
    for (const [group, names] of Object.entries(snap.data()?.groups ?? {})) {
      const valid = validNames(names);
      if (valid.length) groups[group] = valid;
    }
    liftGroups = Object.keys(groups).length ? groups : starterLifts;
    const kettlebell = validNames(snap.data()?.kettlebell);
    kettlebellNames = kettlebell.length ? kettlebell : starterKettlebell;
    renderGroups();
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
// Kettlebell skips the muscle group and goes straight to its exercises.
function renderGroups() {
  fillSelect($("muscle-group"), Object.keys(liftGroups));
  renderExercises();
}
function renderExercises() {
  const isKettlebell = $("type").value === "Kettlebell";
  $("muscle-group").hidden = $("muscle-group").disabled = isKettlebell;
  const names = isKettlebell ? kettlebellNames : liftGroups[$("muscle-group").value] ?? [];
  fillSelect($("exercise"), names);
  $("exercise").hidden = $("exercise").disabled = !names.length;
  renderHistory();
}

// The latest logged entry for the exercise in the form, or undefined.
function lastLift() {
  const type = $("type").value;
  const name = $("exercise").value.toLowerCase();
  // workouts is newest first. Saved workouts hold several exercises; older entries hold just one.
  const lifts = workouts.flatMap((w) => w.exercises ? w.exercises.map((x) => ({ ...x, date: w.date })).reverse() : [w]);
  // Types are kept apart because some names, like Deadlift, are both a barbell and a kettlebell exercise.
  return lifts.find((x) => x.type === type && exerciseOf(x)?.toLowerCase() === name && liftText(x));
}

const isPerSide = () => !!perSide[$("type").value]?.includes($("exercise").value);

// Shows the most recent sets/reps/weight for the chosen exercise, and the one rep max it implies.
function renderHistory() {
  const box = $("history");
  const side = isPerSide();
  $("weight-label").textContent = side ? "Lbs per side" : "Lbs";
  box.hidden = !$("exercise").value;
  if (box.hidden) return;
  const last = lastLift();
  if (!last) { box.textContent = "No history for this exercise yet"; return; }
  const line = (label, value) => {
    const div = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = value;
    div.append(label, strong);
    return div;
  };
  box.replaceChildren(line(`Last time (${last.date}): `, liftText({ ...last, perSide: side })));
  if (last.weight && last.reps) box.append(line("Estimated one rep max: ", `${Math.round(oneRepMax(last))} lb${side ? " per side" : ""}`));
}

const oneRepMax = (w) => w.weight * (1 + w.reps / 30);
// Lifts logged before muscle groups existed kept their name in liftType.
const exerciseOf = (w) => w.exercise ?? w.liftType;

$("muscle-group").addEventListener("change", renderExercises);
$("exercise").addEventListener("change", () => {
  $("weight").value = lastLift()?.weight ?? "";   // start from last time's weight
  renderHistory();
});

// Lift and Kettlebell share the sets/reps/weight fields and the timer.
const isStrength = (type) => type === "Lift" || type === "Kettlebell";

// Strength and everything else use different fields. Disabling a group as well as hiding it means
// a bad or missing value in a hidden field can't block the form from submitting.
function updateTypeFields() {
  const strength = isStrength($("type").value);
  $("lift-fields").hidden = $("lift-fields").disabled = !strength;
  $("cardio-fields").hidden = $("cardio-fields").disabled = strength;
  $("submit").textContent = strength ? "Add to workout" : "Log workout";
  renderExercises();
  updateTimer();
}
$("type").addEventListener("change", () => {
  $("exercise").value = $("weight").value = "";   // a barbell weight shouldn't carry over to a kettlebell
  updateTypeFields();
});

// ---------- Workout timer ----------
// Only the start time is stored, on this device. Elapsed time is worked out from it, so the timer
// stays right while the phone is locked or the app is closed.
let timerTick = null;
const timerKey = () => `workoutStart:${auth.currentUser?.uid}`;
const timerStart = () => Number(localStorage.getItem(timerKey())) || null;

function updateTimer() {
  const start = timerStart();
  clearInterval(timerTick);
  if (start) timerTick = setInterval(showElapsed, 1000);
  $("timer-start").hidden = !!start;
  $("timer-discard").hidden = !start;
  $("timer").hidden = !start && !isStrength($("type").value);
  showElapsed();
  renderBuffer();
}

function showElapsed() {
  const start = timerStart();
  const secs = start ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : 0;
  const two = (n) => String(n).padStart(2, "0");
  const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60;
  $("timer-clock").textContent = h ? `${h}:${two(m)}:${two(secs % 60)}` : `${m}:${two(secs % 60)}`;
}

$("timer-start").addEventListener("click", () => {
  localStorage.setItem(timerKey(), Date.now());
  updateTimer();
});
$("timer-discard").addEventListener("click", () => {
  if (!confirm("Discard this workout's time?")) return;
  localStorage.removeItem(timerKey());
  updateTimer();
});
// ---------- Current workout (the buffer) ----------
// Exercises wait here until the whole workout is saved as one entry. Like the timer, it's kept on
// this device, so closing the app mid-workout doesn't lose anything.
const bufferKey = () => `workoutBuffer:${auth.currentUser?.uid}`;
const getBuffer = () => JSON.parse(localStorage.getItem(bufferKey()) ?? "[]");
function setBuffer(items) {
  if (items.length) localStorage.setItem(bufferKey(), JSON.stringify(items));
  else localStorage.removeItem(bufferKey());
  renderBuffer();
}

// Total weight moved: sets x reps x weight, counting both sides when the weight is per side.
const totalWeight = (x) => (x.sets || 0) * (x.reps || 0) * (x.weight || 0) * (x.perSide ? 2 : 1);
const workoutWeight = (items) => items.reduce((sum, x) => sum + totalWeight(x), 0);
const pounds = (n) => `${Math.round(n).toLocaleString()} lb`;

// "Bench press · 3 × 8 @ 135 lb · 3,240 lb total"
function exerciseLine(x) {
  const total = totalWeight(x);
  const line = [x.exercise, liftText(x), total && `${pounds(total)} total`].filter(Boolean).join(" · ");
  return x.notes ? `${line} — ${x.notes}` : line;
}

function renderBuffer() {
  const items = getBuffer();
  $("workout").hidden = !items.length && !timerStart();
  $("workout-items").replaceChildren(...items.map((x, i) => {
    const li = document.createElement("li");
    const text = document.createElement("div");
    text.className = "main";
    text.textContent = exerciseLine(x);
    li.append(text, deleteButton(`Remove ${x.exercise}`, () => setBuffer(getBuffer().filter((_, j) => j !== i))));
    return li;
  }));
  $("workout-total").textContent = pounds(workoutWeight(items));
}

$("finish").addEventListener("click", () => {
  const uid = auth.currentUser?.uid;
  const items = getBuffer();
  const start = timerStart();
  if (!uid || (!items.length && !start)) return;
  const duration = start ? Math.max(1, Math.round((Date.now() - start) / 60000)) : null;
  // A timed workout that runs past midnight belongs to the day it started, unless another date was picked.
  const date = start && $("date").value === today() ? localDate(new Date(start)) : $("date").value || today();
  const details = [
    `${items.length} exercise${items.length === 1 ? "" : "s"}`,
    duration && `${duration} min`,
    `${pounds(workoutWeight(items))} total`
  ].filter(Boolean).join(", ");
  const unsaved = $("exercise").value;
  if (!confirm(`Save this workout for ${date}?\n${details}`
    + (unsaved ? `\n\n${unsaved} is still in the form and hasn't been added.` : ""))) return;
  const formType = $("type").value;
  const type = [...new Set(items.map((x) => x.type))].join(" + ") || (isStrength(formType) ? formType : "Lift");
  saveWorkout(uid, { type, date, duration, exercises: items, notes: "" });
  localStorage.removeItem(timerKey());
  setBuffer([]);
  $("date").value = today();
  updateTimer();
});

// ---------- Logging ----------
// Reads an optional number field: blank becomes null.
function optionalNumber(id) {
  const n = parseFloat($(id).value);
  return Number.isFinite(n) ? n : null;
}

$("workout-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const type = $("type").value;
  const notes = $("notes").value.trim();
  if (isStrength(type)) {
    const item = {
      type,
      exercise: $("exercise").value,
      sets: optionalNumber("sets"),
      reps: optionalNumber("reps"),
      weight: optionalNumber("weight"),          // blank for bodyweight exercises
      perSide: isPerSide(),
      notes
    };
    if (type === "Lift") item.muscleGroup = $("muscle-group").value;
    setBuffer([...getBuffer(), item]);
    // Ready for the next exercise, keeping the type, date and muscle group.
    for (const id of ["exercise", "weight", "notes"]) $(id).value = "";
    for (const id of ["sets", "reps"]) $(id).value = $(id).defaultValue;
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

// "3 × 10 @ 135 lb", leaving out whatever wasn't filled in. Older workouts have none of these.
function liftText(w) {
  const parts = [];
  if (w.sets && w.reps) parts.push(`${w.sets} × ${w.reps}`);
  else if (w.sets) parts.push(`${w.sets} sets`);
  else if (w.reps) parts.push(`${w.reps} reps`);
  if (w.weight) parts.push(`${parts.length ? "@ " : ""}${w.weight} lb${w.perSide ? " per side" : ""}`);
  return parts.join(" ");
}

function deleteButton(label, onclick) {
  const del = document.createElement("button");
  del.type = "button";
  del.className = "del";
  del.textContent = "✕";
  del.setAttribute("aria-label", label);
  del.onclick = onclick;
  return del;
}

function render(uid, workouts) {
  const list = $("list");
  list.replaceChildren();
  for (const w of workouts) {
    const li = document.createElement("li");
    const main = document.createElement("div");
    main.className = "main";
    const title = document.createElement("div");
    const total = workoutWeight(w.exercises ?? []);
    title.textContent = [
      w.session || w.exercises ? `${w.type} workout` : w.type,
      exerciseOf(w),
      w.duration && `${w.duration} min`,
      w.distance && `${w.distance} mi`,
      liftText(w),
      total && `${pounds(total)} total`
    ].filter(Boolean).join(" · ");
    const details = (w.exercises ?? []).map((x) => {
      const div = document.createElement("div");
      div.className = "detail";
      div.textContent = exerciseLine(x);
      return div;
    });
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = w.notes ? `${w.date} — ${w.notes}` : w.date;   // textContent = no HTML injection
    main.append(title, ...details, meta);
    li.append(main, deleteButton("Delete workout", () => {
      if (confirm("Delete this workout?")) deleteDoc(doc(db, "users", uid, "workouts", w.id));
    }));
    list.append(li);
  }
  renderSummary(workouts);
}

function renderSummary(workouts) {
  const weekAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const recent = workouts.filter((w) => w.date >= weekAgo);
  const mins = recent.reduce((a, w) => a + (w.duration || 0), 0);
  const miles = recent.reduce((a, w) => a + (w.distance || 0), 0);
  // Older entries hold one exercise each, so strength work counts once per day, or once per saved workout if more.
  const strength = recent.filter((w) => w.exercises || isStrength(w.type));
  let count = recent.length - strength.length;
  for (const date of new Set(strength.map((w) => w.date))) {
    count += Math.max(1, strength.filter((w) => w.date === date && (w.session || w.exercises)).length);
  }
  $("summary").innerHTML = "";
  $("summary").append(`Last 7 days: `);
  const b = document.createElement("strong");
  b.textContent = `${count} workout${count === 1 ? "" : "s"} · ${mins} min · ${miles.toFixed(1)} mi`;
  $("summary").append(b);
}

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
