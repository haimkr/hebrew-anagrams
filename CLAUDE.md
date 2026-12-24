# Notes for Claude

A Hebrew anagram builder that runs in the browser. See [README.md](README.md).

- **This repo is public**, and every push to `main` publishes the live site.
- What people type must never leave the browser.

## GitHub security services (all on since 2026-12-25)

- Secret scanning and push protection. Never bypass a blocked push: remove the secret.
- CodeQL code scanning (default setup, no workflow file).
- Dependabot alerts and security updates. There are no libraries today, so they matter only if one is added.
- Private vulnerability reporting.

Look at the open alerts in the repo's Security tab when you work here. The scans do not find names,
emails or local paths, so check for those before every push.
