# Notes for Claude

A Hebrew anagram builder that runs in the browser. See [README.md](README.md).

- **This repo is public**, and every push to `main` publishes the live site.
- What people type must never leave the browser.
- The button next to the title opens a live tour in Hebrew, with a voice (`tour/`, open to everybody since 2027-01-01).
  It presses the site's own buttons, so after changing the page, run the tour to its end. `tour/start.js` has its steps.
- The tour runs on empty data in memory (`tour/demo-mode.js`, the first script of the page), so a visitor's draft is never touched.
  The owner wants no video file on the site, and hears every new Hebrew recording before it is published.
- The version under the title is written by `tools/version.mjs`, which the commit hook runs. In a new clone turn the hook on once:
  `git config core.hooksPath .githooks`. Without it, run `node tools/version.mjs` before each commit.
- A tour that fails is counted by `tour-failed.html`, a page view in the same Cloudflare counter (the owner agreed, 2027-01-01).
  Only the step and what failed are sent, never what was typed.

## GitHub security services (all on since 2026-12-25)

- Secret scanning and push protection. Never bypass a blocked push: remove the secret.
- CodeQL code scanning (default setup, no workflow file).
- Dependabot alerts and security updates. There are no libraries today, so they matter only if one is added.
- Private vulnerability reporting.

Look at the open alerts in the repo's Security tab when you work here. The scans do not find names,
emails or local paths, so check for those before every push.
