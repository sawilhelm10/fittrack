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

// ---------- Auth ----------
onAuthStateChanged(auth, (user) => {
  $("auth-view").hidden = !!user;
  $("app-view").hidden = !user;
  $("signout").hidden = !user;
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  if (unsubscribeLifts) { unsubscribeLifts(); unsubscribeLifts = null; }
  if (user) { startSync(user.uid); startLiftSync(); }
  else $("sync-status").textContent = "signed out";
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
    const workouts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render(uid, workouts);
    const s = $("sync-status");
    if (snap.metadata.hasPendingWrites) { s.textContent = "saving…"; s.className = "pill pending"; }
    else if (snap.metadata.fromCache) { s.textContent = "offline"; s.className = "pill pending"; }
    else { s.textContent = "synced"; s.className = "pill synced"; }
  }, (err) => {
    $("sync-status").textContent = "error";
    console.error(err);
  });
}

// The lift names live in one document shared by every user: shared/lifts, with a "names" array.
// It's edited in the Firebase console; the security rules make it read-only from the app.
function startLiftSync() {
  unsubscribeLifts = onSnapshot(doc(db, "shared", "lifts"), (snap) => {
    const names = snap.data()?.names;
    renderLiftOptions(Array.isArray(names) ? names.filter((n) => typeof n === "string" && n.trim()) : []);
  }, (err) => console.error("Couldn't load the lift list:", err));
}

function renderLiftOptions(names) {
  const select = $("lift-type");
  const picked = select.value;
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  select.replaceChildren(select.options[0], ...sorted.map((n) => new Option(n, n)));
  // Keep the current choice if the list updates while the form is being filled in.
  select.value = names.includes(picked) ? picked : "";
}

// Lift type/sets/reps/weight only apply to lifts, and miles only to everything else. Disabling the inputs as well as hiding them means
// a bad value left in a hidden field can't block the form from submitting.
function updateLiftFields() {
  const isLift = $("type").value === "Lift";
  $("lift-type").hidden = $("lift-fields").hidden = !isLift;
  for (const id of ["lift-type", "sets", "reps", "weight"]) $(id).disabled = !isLift;
  $("distance").hidden = $("distance").disabled = isLift;
}
$("type").addEventListener("change", updateLiftFields);
updateLiftFields();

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
  // Deliberately NOT awaited: addDoc's promise only resolves once the server confirms,
  // which never happens while offline. The local write shows up in the list immediately anyway.
  addDoc(workoutsRef(uid), {
    type: $("type").value,
    date: $("date").value,                       // "YYYY-MM-DD" sorts correctly as a string
    duration: parseInt($("duration").value, 10),
    distance: isLift ? null : optionalNumber("distance"),
    liftType: isLift ? $("lift-type").value || null : null,   // null until one is picked
    sets: isLift ? optionalNumber("sets") : null,
    reps: isLift ? optionalNumber("reps") : null,
    weight: isLift ? optionalNumber("weight") : null,
    notes: $("notes").value.trim(),
    createdAt: serverTimestamp()
  }).catch((err) => alert("Save failed: " + err.message));
  e.target.reset();
  $("date").value = today();
  updateLiftFields();                            // reset put the type back to Lift
});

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
    const lift = liftText(w);
    title.textContent = `${w.type}${w.liftType ? ` · ${w.liftType}` : ""} · ${w.duration} min${w.distance ? ` · ${w.distance} mi` : ""}${lift ? ` · ${lift}` : ""}`;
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
  $("summary").innerHTML = "";
  $("summary").append(`Last 7 days: `);
  const b = document.createElement("strong");
  b.textContent = `${recent.length} workouts · ${mins} min · ${miles.toFixed(1)} mi`;
  $("summary").append(b);
}

function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}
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
