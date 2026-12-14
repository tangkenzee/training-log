// Public configuration. The Google OAuth *client ID* is not a secret: every browser that signs
// in sees it, and Google only accepts it from the origins listed for it in Google Cloud Console.
export const GOOGLE_CLIENT_ID = import.meta.env?.VITE_GOOGLE_CLIENT_ID || '';
