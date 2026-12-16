# Google sync

Signing in with Google saves everything to one file in the person's own Drive (drive.file scope), so it follows them to other devices. Signing out clears this device.

## Sub-features

- `signin` signs in from the landing page and imports straight into the account.
- `upload` saves to Drive after each change ("Saved to Drive" in `#sync-status`).
- `second-device` loads everything on another device from Drive after sign-in.
- `signout` clears IndexedDB on this device.

## How to get to it (user POV)

- "Continue with Google" (`.lp-google`) on the landing page, or "Sign in with Google" in Settings.

## Driving it with verify.mjs

Preconditions: Google Identity Services and the Drive API are faked. One fake Drive file is shared by every page in the run.

- **Sign in and import.** Click `.lp-google`, then set `#file` to the export zip. `#sync-status` reads "Saved to Drive" and the fake Drive file holds 4 activities.
- **Second device.** In a fresh phone context, click `.lp-google`. The dashboard shows "4 activities".
- **Sign out.** Settings, `#signout`, accept the dialog. The landing page returns and IndexedDB is empty.
- **Proof.** `sync--sync-second-device.png`.

## Gotchas

- This proves the app's side of the Drive protocol, not Google's. A real sign-in on the live site is the only proof of the OAuth setup and the Content Security Policy for Google.
