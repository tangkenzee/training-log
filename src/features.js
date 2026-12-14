// Feature switches. `owner` = the site owner's published data; `friends` = people using the
// sharing link (#/start) with their own data in their browser.
// To release a feature to friends, set `friends: true` and redeploy.
export const FEATURES = {
  review: { owner: true, friends: false },
};

export function enabled(name, local) {
  const f = FEATURES[name];
  return !!f && (local ? f.friends : f.owner);
}
