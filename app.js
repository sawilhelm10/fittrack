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
import { starterLifts } from "./lifts.js";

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
function startLiftSync() {
  renderGroups();
  unsubscribeLifts = onSnapshot(doc(db, "shared", "lifts"), (snap) => {
    const groups = {};
    for (const [group, names] of Object.entries(snap.data()?.groups ?? {})) {
      const valid = Array.isArray(names) ? names.filter((n) => typeof n === "string" && n.trim()) : [];
      if (valid.length) groups[group] = valid;
    }
    liftGroups = Object.keys(groups).length ? groups : starterLifts;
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
function renderGroups() {
  fillSelect($("muscle-group"), Object.keys(liftGroups));
  renderExercises();
}
function renderExercises() {
  const group = $("muscle-group").value;
  fillSelect($("exercise"), group ? liftGroups[group] : []);
  $("exercise").hidden = $("exercise").disabled = !group;
  renderHistory();
}

// Shows the most recent sets/reps/weight for the chosen exercise, and the one rep max it implies.
function renderHistory() {
  const box = $("history");
  const exercise = $("exercise").value;
  box.hidden = !exercise;
  if (!exercise) return;
  // workouts is newest first, so the first match is the latest one.
  const last = workouts.find((w) => exerciseOf(w)?.toLowerCase() === exercise.toLowerCase() && liftText(w));
  if (!last) { box.textContent = "No history for this exercise yet"; return; }
  const line = (label, value) => {
    const div = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = value;
    div.append(label, strong);
    return div;
  };
  box.replaceChildren(line(`Last time (${last.date}): `, liftText(last)));
  if (last.weight && last.reps) box.append(line("Estimated one rep max: ", `${Math.round(oneRepMax(last))} lb`));
}

const oneRepMax = (w) => w.weight * (1 + w.reps / 30);
// Lifts logged before muscle groups existed kept their name in liftType.
const exerciseOf = (w) => w.exercise ?? w.liftType;

$("muscle-group").addEventListener("change", renderExercises);
$("exercise").addEventListener("change", renderHistory);

// Lifts and everything else use different fields. Disabling a group as well as hiding it means
// a bad or missing value in a hidden field can't block the form from submitting.
function updateTypeFields() {
  const isLift = $("type").value === "Lift";
  $("lift-fields").hidden = $("lift-fields").disabled = !isLift;
  $("cardio-fields").hidden = $("cardio-fields").disabled = isLift;
  $("timer").hidden = !isLift;
}
$("type").addEventListener("change", updateTypeFields);
updateTypeFields();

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
  $("timer-finish").hidden = $("timer-discard").hidden = !start;
  showElapsed();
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
$("timer-finish").addEventListener("click", () => {
  const uid = auth.currentUser?.uid;
  const start = timerStart();
  if (!uid || !start) return;
  const duration = Math.max(1, Math.round((Date.now() - start) / 60000));
  if (!confirm(`Finish and save a ${duration} min workout?`)) return;
  // The time covers the whole workout, so it's saved as its own entry rather than on each exercise.
  saveWorkout(uid, { type: "Lift", session: true, date: localDate(new Date(start)), duration, notes: "" });
  localStorage.removeItem(timerKey());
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
  const isLift = $("type").value === "Lift";
  const entry = { type: $("type").value, date: $("date").value, notes: $("notes").value.trim() };
  if (isLift) {
    entry.muscleGroup = $("muscle-group").value;
    entry.exercise = $("exercise").value;
    entry.sets = optionalNumber("sets");
    entry.reps = optionalNumber("reps");
    entry.weight = optionalNumber("weight");     // blank for bodyweight exercises
  } else {
    entry.duration = parseInt($("duration").value, 10);
    entry.distance = optionalNumber("distance");
  }
  saveWorkout(uid, entry);
  e.target.reset();
  $("date").value = today();
  updateTypeFields();                            // reset put the type back to Lift
  renderExercises();                             // and cleared the muscle group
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
  if (w.weight) parts.push(`${parts.length ? "@ " : ""}${w.weight} lb`);
  return parts.join(" ");
}

function render(uid, workouts) {
  const list = $("list");
  list.replaceChildren();
  for (const w of workouts) {
    const li = document.createElement("li");
    const main = document.createElement("div");
    main.className = "main";
    const title = document.createElement("div");
    title.textContent = [
      w.session ? "Lift workout" : w.type,
      exerciseOf(w),
      w.duration && `${w.duration} min`,
      w.distance && `${w.distance} mi`,
      liftText(w)
    ].filter(Boolean).join(" · ");
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = w.notes ? `${w.date} — ${w.notes}` : w.date;   // textContent = no HTML injection
    main.append(title, meta);
    const del = document.createElement("button");
    del.className = "del";
    del.textContent = "✕";
    del.setAttribute("aria-label", "Delete workout");
    del.onclick = () => { if (confirm("Delete this workout?")) deleteDoc(doc(db, "users", uid, "workouts", w.id)); };
    li.append(main, del);
    list.append(li);
  }
  renderSummary(workouts);
}

function renderSummary(workouts) {
  const weekAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const recent = workouts.filter((w) => w.date >= weekAgo);
  const mins = recent.reduce((a, w) => a + (w.duration || 0), 0);
  const miles = recent.reduce((a, w) => a + (w.distance || 0), 0);
  // Each exercise is its own entry, so count lifting once per day (or once per timed workout, if more).
  const lifts = recent.filter((w) => w.type === "Lift");
  let count = recent.length - lifts.length;
  for (const date of new Set(lifts.map((w) => w.date))) {
    count += Math.max(1, lifts.filter((w) => w.date === date && w.session).length);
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
