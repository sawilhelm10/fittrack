// The starter exercise list: muscle group -> exercises. The app uses this until shared/lifts in
// Firestore has a "groups" map of the same shape, and from then on uses that one instead.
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

// The Kettlebell type has its own list with no muscle groups. A "kettlebell" array in shared/lifts replaces it.
export const starterKettlebell = [
  "Two-hand swing", "One-arm swing", "Goblet squat", "Front rack squat", "Clean", "Clean and press", "Clean and jerk",
  "Snatch", "High pull", "Overhead press", "Push press", "Floor press", "Turkish get-up", "Windmill", "Halo",
  "Deadlift", "Single-leg deadlift", "One-arm row", "Gorilla row", "Renegade row", "Lunge", "Thruster", "Figure 8", "Russian twist"
];

// So does the Bodyweight type, replaced by a "bodyweight" array.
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
export const sharedHistory = [
  "Push-up", "Pull-up", "Chin-up", "Chest dip", "Nordic curl", "Hanging leg raise", "Russian twist"
];

// Bodyweight exercises measured in seconds instead of reps.
export const timedHolds = ["Wall sit", "Plank", "Side plank", "Hollow hold", "L-sit", "Dead hang"];

// Exercises where the weight entered is for one arm or leg. Their weight shows as "per side" and
// counts twice in the totals. Listed by type, because a barbell overhead press isn't per side.
// For Bodyweight it's the reps or seconds that are per side.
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
