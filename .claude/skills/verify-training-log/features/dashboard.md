# Dashboard

The home page: this week, month and year, a countdown to the next race, race time predictions, a yearly goal, weekly distance, the latest activity and how worn each pair of shoes is. Stat-nerd mode adds charts and tables.

## Sub-features

- `tiles` shows this week, this month and the year so far for the chosen sport (`[data-group]`).
- `goal` sets, edits and removes a yearly km goal per sport. The bar shows an even-pace marker.
- `races` adds and edits races, with a countdown and "on track for" from the predictions.
- `predictions` shows 5K to marathon times (Runs only), with a "How is this worked out?" explanation.
- `gear` lists shoes or bikes with a wear bar. Edit sets the limit or retires them.
- `stale` nudges to add a fresh Strava file after 10 days with nothing new. "Not now" hides it for a week.
- `nerd` toggles extra charts (`.nerd-switch`).

## How to get to it (user POV)

- `#/` after adding data, or "Try it with sample data".

## Driving it with verify.mjs

Preconditions: demo data (`.lp-demo`), desktop viewport.

- **Panels.** `#races .race-num`, `#predictions .predict`, `.goal-bar` and `.gear-card .gear` are all present.
- **Goal.** Click `[data-group=Ride]`, then `.goal-set`. Type 500 into `dialog input[name=km]`. The hint says "about 9.6 km a week". Save. `.goal-text` shows "of 500 km".
- **Stale nudge.** Covered by the `import` journey (old fixture data).
- **Proof.** `demo--dashboard.png`, `goal--goal.png`.

## Gotchas

- Demo changes aren't saved (a toast says so), but the page still redraws with the change, so the goal journey can assert it.
- Demo dates are fixed, while the demo goal and races are placed relative to today. Percentages shift from day to day, so assert words, not numbers.
