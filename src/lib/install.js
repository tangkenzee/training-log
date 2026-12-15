// "Install app": Chrome and Edge offer a prompt we can trigger from a button; Safari doesn't,
// so there the Help page explains Share → Add to Home Screen.
let deferred = null;
const listeners = new Set();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((fn) => fn()); });
window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((fn) => fn()); });

export const canInstall = () => !!deferred;
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred; deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  listeners.forEach((fn) => fn());
  return outcome === 'accepted';
}
