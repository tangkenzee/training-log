# Year in review

A recap of the year: totals and comparisons, all routes together, highlights, fun facts and a poster to share.

## Sub-features

- `recap` shows the year hero, equivalents, routes, places and highlights.
- `facts` shows fun facts (steps, pizza, coldest outing and more).
- `share` hands the poster to the phone's share sheet where the browser supports it.
- `download` saves the poster as `year-in-review-<year>.png` everywhere else.

## How to get to it (user POV)

- The Year in review tab, or `#/review`.

## Driving it with verify.mjs

Preconditions: demo data, phone viewport, `navigator.share` faked to record what was shared.

- **Share.** Click `#poster-share`. One PNG named `year-in-review-<year>.png`, over 100 kB, was shared.
- **Recap.** The `demo` journey opens `#/review` and screenshots it.
- **Proof.** `share--share.png`, `demo--review.png`.

## Gotchas

- Desktop Chromium can't share files, so `#poster-share` only shows when `navigator.canShare` says yes. Desktop gets `#poster` (download).
