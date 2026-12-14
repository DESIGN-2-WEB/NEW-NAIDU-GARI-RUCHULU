/**
 * The portals: one definition each, used for the page title, the login page
 * and the sign-in kept on this device (one per portal, see api/session.js).
 * The installable app is the billing portal only, described by the manifest
 * the API builds (server/routes/system.py) - keep paths in step with it.
 */
export const PORTALS = {
  billing: {
    id: 'billing',
    name: 'Billing Portal',
    path: '/billing',
  },
  // The sys admin's own link, with its own sign-in; not on the staff login list.
  sysadmin: {
    id: 'sysadmin',
    name: 'Sys Admin',
    path: '/sysadmin',
  },
};

/** The portal a URL path belongs to (billing unless the path names another). */
export function portalForPath(pathname) {
  const first = String(pathname || '').split('/')[1];
  return PORTALS[first] || PORTALS.billing;
}
