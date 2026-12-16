# Training Log: notes for coding agents

A static Strava dashboard. Each person's data lives in their browser (IndexedDB) and, if they sign in, in one file in their own Google Drive. No server, no database. GitHub Actions tests, builds and deploys `main` to GitHub Pages.

## Commands

| Do | Run |
|---|---|
| Install | `npm ci` |
| Dev server | `npm run dev` |
| Logic tests | `npm test` |
| Prove it works in a browser | `npm run verify` (builds, then drives every user journey) |
| One journey | `node scripts/verify/verify.mjs <journey>`. `--list` shows them, `--doctor` checks the build is current |
| Regenerate demo data | `npm run demo` |

The project skill [`.claude/skills/verify-training-log`](.claude/skills/verify-training-log/SKILL.md) explains the verification harness and keeps a feature map, one file per area of the app.

## Layout

- `src/main.js`: routes (hash-based) and the app shell. Views are in `src/views/`, one per page. Pure logic is in `src/lib/`.
- `src/store.js`: the only place data is loaded, saved and synced. Hand-edited lists (plans, races, goals, gear) go through `setList`.
- `src/lib/sanitize.js`: everything from outside (files, Drive, IndexedDB) is reshaped here before use.
- `test/*.test.mjs`: node's test runner. `test/fixtures.mjs` builds fake Strava exports and watch files.

## Rules, and what enforces each

A rule nothing checks gets forgotten, so each rule here has a check. When the same mistake happens twice, add a check rather than another line.

| Rule | Enforced by |
|---|---|
| Text from people's data is escaped before it goes into HTML | `test/repo-rules.test.mjs` (escaping scan) |
| Each new hand-edited list is sanitised, merged across devices and remembers deletions | `test/repo-rules.test.mjs` (lists) |
| The Content Security Policy stays strict: no inline scripts, `default-src 'self'` | `test/repo-rules.test.mjs` (CSP) and the browser at runtime. The verify journeys fail on any violation |
| No one's real data is committed: no exports, watch files or backups | `test/repo-rules.test.mjs` (data) and `.gitignore` |
| Data from outside is cleaned before use | `test/sanitize.test.mjs` |
| A change works for a user, not just in a unit test | `npm run verify` in CI (`.github/workflows/deploy.yml`) |
| No page errors in any journey | `scripts/verify/verify.mjs` fails a journey on any page error |

## How to work here

These are borrowed from [pstack](https://github.com/backnotprop/pstack)'s principles and cut down to what fits this repo.

- **Prove it works.** Run `npm run verify` and look at the screenshots in `verify-artifacts/`. A passing unit test or a clean build doesn't prove the page works.
- **Test behaviour, not implementation.** Assert what a person sees or what gets saved, so a test only fails when something a user notices breaks.
- **Smallest change that solves it.** Delete before you add. No new layers for a single caller.
- **Experience first.** Phone first, plain words, one obvious next step. If a screen could leave someone stuck, give them the way out on that screen.
- **Small verifiable steps.** One feature per commit, each one tested and verified before the next.
- **Say what you couldn't check.** Real Google sign-in, real map tiles and installing on a real phone can't be faked here. Name them when a change touches them.

## Don't

- Don't ask for or store the Google OAuth client secret. The site only uses the public client ID.
- Don't put model names or other tool identifiers in commits or code.
