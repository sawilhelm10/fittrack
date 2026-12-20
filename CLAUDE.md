# FitTrack project rules

- Static PWA with no build step, hosted on GitHub Pages from the main branch root.
- Firebase Auth + Firestore. config.js holds the public web config; it is safe to commit.
- Firebase SDK version must match everywhere it appears (app.js imports and the FIREBASE constant in sw.js).
- On every change I approve: bump VERSION in sw.js, add any new files to the SHELL list in sw.js, then git add, commit with a clear message, and git push to main.
- Never commit passwords, service-account keys or anything marked secret.
- Explain what you changed and why in plain terms; I'm learning.
