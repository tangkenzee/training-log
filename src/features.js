// Feature switches: set one to false to hide a page while it's being worked on.
export const FEATURES = {
  review: true,
};

export const enabled = (name) => !!FEATURES[name];
