// The live exercise list is in Firestore, in the document shared/lifts, and every user shares it.
// Edit it there, not here. This built-in copy is only the backup for any part that can't be read
// from Firestore, like the first time the app opens with no signal.

// Muscle group -> exercises. "groups" in shared/lifts.
// Keep exercise names stable: each lift's history is looked up by name.
export const starterLifts = {
  "Chest": [
    "Bench press", "Incline bench press", "Decline bench press", "Dumbbell bench press",
    "Incline dumbbell press", "Machine chest press", "Dumbbell fly", "Cable fly", "Pec deck", "Chest dip", "Push-up"
  ],
  "Back": [
    "Deadlift", "Barbell row", "Dumbbell row", "T-bar row", "Seated cable row", "Chest-supported row",
    "Lat pulldown", "Pull-up", "Chin-up", "Straight-arm pulldown", "Back extension"
  ],
  "Shoulders": [
    "Overhead press", "Dumbbell shoulder press", "Arnold press", "Machine shoulder press", "Lateral raise",
    "Cable lateral raise", "Front raise", "Rear delt fly", "Face pull", "Upright row", "Shrug"
  ],
  "Biceps": [
    "Barbell curl", "EZ-bar curl", "Dumbbell curl", "Hammer curl", "Incline dumbbell curl",
    "Preacher curl", "Concentration curl", "Cable curl"
  ],
  "Triceps": [
    "Close-grip bench press", "Triceps pushdown", "Rope pushdown", "Skull crusher",
    "Overhead triceps extension", "Triceps dip", "Triceps kickback"
  ],
  "Quads": [
    "Squat", "Front squat", "Goblet squat", "Hack squat", "Leg press", "Leg extension",
    "Lunge", "Bulgarian split squat", "Step-up"
  ],
  "Hamstrings": [
    "Romanian deadlift", "Stiff-leg deadlift", "Lying leg curl", "Seated leg curl", "Good morning", "Nordic curl"
  ],
  "Glutes": [
    "Hip thrust", "Glute bridge", "Sumo deadlift", "Cable kickback", "Cable pull-through", "Hip abduction"
  ],
  "Calves": ["Standing calf raise", "Seated calf raise", "Leg press calf raise"],
  "Core": [
    "Cable crunch", "Weighted sit-up", "Hanging leg raise", "Ab wheel rollout", "Russian twist", "Cable woodchop"
  ]
};

// The Kettlebell type has its own list with no muscle groups. "kettlebell" in shared/lifts.
export const starterKettlebell = [
  "Two-hand swing", "One-arm swing", "Goblet squat", "Front rack squat", "Clean", "Clean and press", "Clean and jerk",
  "Snatch", "High pull", "Overhead press", "Push press", "Floor press", "Turkish get-up", "Windmill", "Halo",
  "Deadlift", "Single-leg deadlift", "One-arm row", "Gorilla row", "Renegade row", "Lunge", "Thruster", "Figure 8", "Russian twist"
];

// So does the Bodyweight type. "bodyweight" in shared/lifts.
export const starterBodyweight = [
  "Push-up", "Incline push-up", "Decline push-up", "Diamond push-up", "Wide push-up", "Pike push-up", "Handstand push-up",
  "Pull-up", "Chin-up", "Inverted row", "Chest dip", "Bench dip",
  "Squat", "Jump squat", "Pistol squat", "Lunge", "Reverse lunge", "Bulgarian split squat", "Step-up", "Wall sit",
  "Glute bridge", "Single-leg glute bridge", "Nordic curl", "Calf raise", "Single-leg calf raise",
  "Plank", "Side plank", "Hollow hold", "L-sit", "Dead hang", "Sit-up", "Crunch", "Bicycle crunch", "Leg raise",
  "Hanging leg raise", "Russian twist", "Superman", "Mountain climber", "Burpee", "Jumping jack"
];

// Listed under both Lift and Bodyweight, and the same movement in each, so they share one history.
// Others only share a name: a barbell squat's history shouldn't mix with a bodyweight squat's.
// "sharedHistory" in shared/lifts.
export const sharedHistory = [
  "Push-up", "Pull-up", "Chin-up", "Chest dip", "Nordic curl", "Hanging leg raise", "Russian twist"
];

// Bodyweight exercises measured in seconds instead of reps. "timedHolds" in shared/lifts.
export const timedHolds = ["Wall sit", "Plank", "Side plank", "Hollow hold", "L-sit", "Dead hang"];

// Exercises where the weight entered is for one arm or leg. Their weight shows as "per side" and
// counts twice in the totals. Listed by type, because a barbell overhead press isn't per side.
// For Bodyweight it's the reps or seconds that are per side. "perSide" in shared/lifts.
export const perSide = {
  Lift: [
    "Dumbbell bench press", "Incline dumbbell press", "Dumbbell fly", "Cable fly", "Dumbbell row",
    "Dumbbell shoulder press", "Arnold press", "Lateral raise", "Cable lateral raise", "Front raise", "Rear delt fly",
    "Dumbbell curl", "Hammer curl", "Incline dumbbell curl", "Concentration curl", "Triceps kickback",
    "Lunge", "Bulgarian split squat", "Step-up", "Cable kickback"
  ],
  Kettlebell: [
    "One-arm swing", "Front rack squat", "Clean", "Clean and press", "Clean and jerk", "Snatch", "High pull",
    "Overhead press", "Push press", "Floor press", "Turkish get-up", "Windmill", "Single-leg deadlift",
    "One-arm row", "Gorilla row", "Renegade row", "Lunge", "Thruster"
  ],
  Bodyweight: [
    "Pistol squat", "Lunge", "Reverse lunge", "Bulgarian split squat", "Step-up",
    "Single-leg glute bridge", "Single-leg calf raise", "Side plank"
  ]
};

// Kettlebell and Bodyweight menus have no muscle groups, so these say what each exercise trains, for
// suggested workouts and the weekly sets. One that isn't listed here is never suggested, and its sets
// count as "Other".
// "kettlebellGroups" and "bodyweightGroups" in shared/lifts.
export const kettlebellGroups = {
  "Chest": ["Floor press"],
  "Back": ["One-arm row", "Gorilla row", "Renegade row", "High pull"],
  "Shoulders": ["Overhead press", "Push press", "Clean and press", "Clean and jerk", "Halo"],
  "Quads": ["Goblet squat", "Front rack squat", "Lunge", "Thruster"],
  "Hamstrings": ["Deadlift", "Single-leg deadlift"],
  "Glutes": ["Two-hand swing", "One-arm swing", "Clean", "Snatch"],
  "Core": ["Turkish get-up", "Windmill", "Figure 8", "Russian twist"]
};
export const bodyweightGroups = {
  "Chest": ["Push-up", "Incline push-up", "Decline push-up", "Wide push-up", "Chest dip"],
  "Back": ["Pull-up", "Chin-up", "Inverted row", "Dead hang", "Superman"],
  "Shoulders": ["Pike push-up", "Handstand push-up"],
  "Triceps": ["Diamond push-up", "Bench dip"],
  "Quads": [
    "Squat", "Jump squat", "Pistol squat", "Lunge", "Reverse lunge", "Bulgarian split squat", "Step-up", "Wall sit", "Burpee"
  ],
  "Hamstrings": ["Nordic curl"],
  "Glutes": ["Glute bridge", "Single-leg glute bridge"],
  "Calves": ["Calf raise", "Single-leg calf raise", "Jumping jack"],
  "Core": [
    "Plank", "Side plank", "Hollow hold", "L-sit", "Sit-up", "Crunch", "Bicycle crunch", "Leg raise",
    "Hanging leg raise", "Russian twist", "Mountain climber"
  ]
};

// The rest is only for suggested workouts.
// The big lifts a suggested workout starts with. "mainLifts" in shared/lifts.
export const mainLifts = {
  Lift: [
    "Bench press", "Incline bench press", "Dumbbell bench press", "Overhead press", "Dumbbell shoulder press",
    "Deadlift", "Barbell row", "Lat pulldown", "Pull-up", "Squat", "Front squat", "Leg press", "Romanian deadlift", "Hip thrust"
  ],
  Kettlebell: ["Floor press", "Clean and press", "One-arm row", "Front rack squat", "Deadlift", "Two-hand swing"],
  Bodyweight: ["Push-up", "Pull-up", "Chin-up", "Squat", "Bulgarian split squat"]
};

// Lifts listed under Shoulders that go with pull workouts, not push. "pullShoulders" in shared/lifts.
export const pullShoulders = ["Face pull", "Rear delt fly", "Shrug", "Upright row"];

// Turns the shared/lifts document into the list the app uses, skipping anything that isn't a name.
const validNames = (names) => names.filter((n) => typeof n === "string" && n.trim()).map((n) => n.trim());
export function readLiftList(data) {
  // A menu can't be empty, so an empty one falls back too. The settings below can: "none" is a real answer.
  const menu = (names, starter) => {
    const valid = Array.isArray(names) ? validNames(names) : [];
    return valid.length ? valid : starter;
  };
  const setting = (names, starter) => (Array.isArray(names) ? validNames(names) : starter);
  const byGroup = (map, starter) => {
    const groups = {};
    for (const [group, names] of Object.entries(map ?? {})) {
      const valid = menu(names, null);
      if (valid) groups[group] = valid;
    }
    return Object.keys(groups).length ? groups : starter;
  };
  const byType = (map, starter) =>
    Object.fromEntries(Object.entries(starter).map(([type, names]) => [type, setting(map?.[type], names)]));
  return {
    groups: byGroup(data?.groups, starterLifts),
    kettlebell: menu(data?.kettlebell, starterKettlebell),
    bodyweight: menu(data?.bodyweight, starterBodyweight),
    sharedHistory: setting(data?.sharedHistory, sharedHistory),
    timedHolds: setting(data?.timedHolds, timedHolds),
    perSide: byType(data?.perSide, perSide),
    kettlebellGroups: byGroup(data?.kettlebellGroups, kettlebellGroups),
    bodyweightGroups: byGroup(data?.bodyweightGroups, bodyweightGroups),
    mainLifts: byType(data?.mainLifts, mainLifts),
    pullShoulders: setting(data?.pullShoulders, pullShoulders)
  };
}
