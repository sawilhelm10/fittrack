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

// Exercises where the weight entered is for one arm or leg. Their weight shows as "per side" and
// counts twice in the totals. Listed by type, because a barbell overhead press isn't per side.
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
  ]
};
