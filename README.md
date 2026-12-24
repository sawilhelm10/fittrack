# FitTrack: PWA starter (GitHub Pages + Firebase sync)

## 1. Firebase (sync backend), about 10 min
1. console.firebase.google.com → **Add project** (Analytics is optional; you can turn it off).
2. **Build → Authentication → Get started → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** → production mode → pick a US region (e.g. `us-east4`).
4. Firestore → **Rules** tab: replace everything there with the contents of `firestore.rules` and Publish.
   (That file is the reference copy. Pushing to GitHub does not update the live rules.)
   The exercise list is shared by every user, in the Firestore document `shared/lifts`. Edit it in the
   Firebase console and everyone gets the change, with no code push. Its fields:
   - `groups` (*map*): one *array* of names per muscle group, for the Lift type
   - `kettlebell`, `bodyweight` (*arrays*): the names for those types
   - `perSide` (*map* of `Lift`, `Kettlebell` and `Bodyweight` *arrays*): exercises done one arm or leg at a time
   - `timedHolds` (*array*): bodyweight exercises measured in seconds
   - `sharedHistory` (*array*): exercises that share one history between Lift and Bodyweight
   - `kettlebellGroups`, `bodyweightGroups` (*maps* like `groups`): what each of those exercises trains. One
     that isn't in here still shows in the menus, but is never suggested, and its weekly sets count as "Other"

   These are only for suggested workouts:
   - `mainLifts` (*map* like `perSide`): the big lifts a suggested workout starts with
   - `pullShoulders` (*array*): lifts under Shoulders that go with pull workouts instead of push

   Spell a name exactly the same everywhere it appears, and don't rename one that's in use: history is
   looked up by name. `lifts.js` has a backup copy, used for any field that's missing.
5. Project settings (gear) → **Your apps → Web (</>)** → register → copy the config values into `config.js`.
6. Authentication → Settings → **Authorized domains** → add `YOURNAME.github.io`.

## 2. GitHub Pages (hosting), about 5 min
```bash
cd fittrack
git init && git add . && git commit -m "Initial FitTrack"
gh repo create fittrack --public --source=. --push     # or create it on github.com and push
```
Repo → **Settings → Pages** → Source: *Deploy from a branch* → `main` / `(root)` → Save.
After about 1 minute the app is live at `https://YOURNAME.github.io/fittrack/`.

## 3. Install on iPhone
Open the URL in **Safari** → Share → **Add to Home Screen**. Launch it from the icon.

## 4. Shipping updates
1. Edit files.
2. Bump `VERSION` in `sw.js` (e.g. `v1` → `v2`).
3. `git commit -am "..." && git push`
4. Pages redeploys in about 1 min. Open the app on the phone (or bring it to the foreground) and it picks up the new version and reloads itself.

## Local testing
```bash
python3 -m http.server 8000    # then open http://localhost:8000
```
Service workers need HTTPS or localhost; opening index.html from the file system won't work.
