# Notes for Claude

A Hebrew anagram builder that runs in the browser. See [README.md](README.md).

- **This repo is public**, and every push to `main` publishes the live site.
- What people type must never leave the browser.
- `demo.html` shows a short demo video from `demo/`. It is on trial: nothing links to it and search engines are told to skip it.
  It is a page of its own so that `index.html` keeps its strict Content-Security-Policy. Every new version of the video stays
  in the history for good, so replace it only when it is final.

## GitHub security services (all on since 2026-12-25)

- Secret scanning and push protection. Never bypass a blocked push: remove the secret.
- CodeQL code scanning (default setup, no workflow file).
- Dependabot alerts and security updates. There are no libraries today, so they matter only if one is added.
- Private vulnerability reporting.

Look at the open alerts in the repo's Security tab when you work here. The scans do not find names,
emails or local paths, so check for those before every push.
