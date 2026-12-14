/**
 * Staff roles - the one place the web app names them (the API's copy is
 * server/roles.py).
 *
 * sysadmin  everything an admin can do, plus admin accounts, viewing and
 *           resetting every password, and the full backup (own link: /sysadmin)
 * admin     billing, analytics, the menu, deleting bills, Management and
 *           cashier accounts
 * cashier   billing and adding one-off menu items
 */
export const SYSADMIN = 'sysadmin';
export const ADMIN = 'admin';
export const CASHIER = 'cashier';
export const ROLES = [SYSADMIN, ADMIN, CASHIER];

/** Admin rights: an admin, or the sys admin (who can do all an admin can). */
export const isAdmin = (user) => user?.role === ADMIN || user?.role === SYSADMIN;

export const isSysadmin = (user) => user?.role === SYSADMIN;

/** The category one-off items from the + button are filed under. */
export const CUSTOM_CATEGORY = 'custom';
