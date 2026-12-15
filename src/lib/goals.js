// Yearly distance goals: "1,500 km of running in 2026". One goal per year and sport group.

export const GOAL_GROUPS = ['Run', 'Ride', 'Walk', 'All'];
export const goalId = (year, group) => `goal_${year}_${group}`;
export const goalFor = (goals, year, group) => (goals || []).find((g) => g.year === Number(year) && g.group === group) || null;

/**
 * How a goal is going on day `asOf` (YYYY-MM-DD), with `doneKm` covered so far this year.
 * Today counts as a day already used, so the "expected" line includes it.
 */
export function goalProgress(goalKm, doneKm, asOf) {
  const [y, m, d] = asOf.split('-').map(Number);
  const start = Date.UTC(y, 0, 1), end = Date.UTC(y + 1, 0, 1), now = Date.UTC(y, m - 1, d + 1);
  const frac = Math.min(1, (now - start) / (end - start));
  const expected = goalKm * frac;
  const daysLeft = Math.max(0, (end - now) / 864e5);
  const remaining = Math.max(0, goalKm - doneKm);
  return {
    pct: goalKm > 0 ? doneKm / goalKm : 0,
    frac,
    expected,
    ahead: doneKm - expected,
    projected: frac > 0 ? doneKm / frac : 0,
    remaining,
    perWeek: daysLeft >= 1 ? remaining / (daysLeft / 7) : remaining,
    daysLeft,
    done: doneKm >= goalKm,
  };
}
