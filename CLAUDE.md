# Notes for Claude

A Hebrew anagram builder that runs in the browser. See [README.md](README.md).

- **This repo is public**, and every push to `main` publishes the live site.
- What people type must never leave the browser.
- **On trial since 2027-01-01:** a live tour in Hebrew, with a voice, in `tour/`. Only `trial.html` has it, a copy of `index.html`
  with the button, and nothing links to it. To open it to everybody, make the same changes in `index.html` and delete `trial.html`.
  A change to `index.html` during the trial belongs in `trial.html` too.
- The tour runs on empty data in memory (`tour/demo-mode.js`, the first script of the page), so a visitor's draft is never touched.
  The owner wants no video file on the site.

## GitHub security services (all on since 2026-12-25)

- Secret scanning and push protection. Never bypass a blocked push: remove the secret.
- CodeQL code scanning (default setup, no workflow file).
- Dependabot alerts and security updates. There are no libraries today, so they matter only if one is added.
- Private vulnerability reporting.

Look at the open alerts in the repo's Security tab when you work here. The scans do not find names,
emails or local paths, so check for those before every push.
