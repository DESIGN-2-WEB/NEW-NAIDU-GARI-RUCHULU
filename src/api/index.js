/**
 * Every backend call the portals make, in one place.
 *
 * Components import these instead of hand-writing URLs, which is how the
 * front end and back end drifted apart (`POST /api/bills` vs `POST /api/bill`,
 * and a `PUT /api/custom-items/:name` with no route behind it).
 */

import client from './client';

// ------------------------------------------------------------------ auth

export const fetchLoginAccounts = () =>
  client.get('/api/auth/accounts', { skipAuthRedirect: true }).then((r) => r.data.accounts || []);

/** The kill switch's message while the billing portal is off, or ''. */
export const fetchPortalStatus = () =>
  client.get('/api/portal-status', { skipAuthRedirect: true, timeout: 8000 }).then((r) => r.data.off || '');

/** Sign in with an account name from the login picker (or an email). */
export const login = (account, password) =>
  client.post('/api/auth/login', { account, password }, { skipAuthRedirect: true }).then((r) => r.data);

/** The sys admin link's sign-in: the password alone (there is one sys admin). */
export const sysadminLogin = (password) =>
  client.post('/api/auth/sysadmin-login', { password }, { skipAuthRedirect: true }).then((r) => r.data);

export const logout = () => client.post('/api/auth/logout').then((r) => r.data);

// -------------------------------------------------------------- settings

/** The restaurant settings (name, phones, payment methods, …) - public. */
export const fetchSettings = () =>
  client.get('/api/settings', { skipAuthRedirect: true }).then((r) => r.data.settings);

// ------------------------------------------------------------ management

/** Management -> Restaurant: save name, tagline, owner, address, phones, GSTIN. */
export const updateSettings = (fields) =>
  client.put('/api/settings', fields).then((r) => r.data.settings);

/** Management -> Users: the accounts this user may see, and whether passwords can be viewed. */
export const fetchUsers = () => client.get('/api/users').then((r) => ({
  users: r.data.users || [],
  passwordsViewable: Boolean(r.data.passwordsViewable),
}));

/** Sys admin only: an account's current password. */
export const viewUserPassword = (id) =>
  client.get(`/api/users/${encodeURIComponent(id)}/password`).then((r) => r.data.password);

export const createUser = (user) => client.post('/api/users', user).then((r) => r.data);

export const deleteUser = (id) =>
  client.delete(`/api/users/${encodeURIComponent(id)}`).then((r) => r.data);

export const resetUserPassword = (id, password) =>
  client.put(`/api/users/${encodeURIComponent(id)}/password`, { password }).then((r) => r.data);

/**
 * Management -> My account: change the signed-in user's own password. Other
 * devices are signed out; the reply carries a fresh token for this one.
 */
export const changeMyPassword = (currentPassword, newPassword) =>
  client.post('/api/auth/password', { currentPassword, newPassword }).then((r) => r.data);

/** Sys admin only: the kill switch, { on, message, changedAt, changedBy }. */
export const fetchKillSwitch = () => client.get('/api/killswitch').then((r) => r.data.killSwitch);

/** Sys admin only: shut all staff out of the billing portal (on) or let them back in. */
export const setKillSwitch = (on, message) =>
  client.put('/api/killswitch', { on, message }).then((r) => r.data.killSwitch);

// ------------------------------------------------------------------ menu

export const fetchMenuItems = () => client.get('/api/custom-items').then((r) => r.data.items || []);

export const fetchCategories = () => client.get('/api/categories').then((r) => r.data.categories || []);

export const createMenuItem = (formData) =>
  client.post('/api/custom-items', formData).then((r) => r.data);

export const updateMenuItem = (name, payload) =>
  client.put(`/api/custom-items/${encodeURIComponent(name)}`, payload).then((r) => r.data);

export const saveMenuOrder = (itemIds) =>
  client.put('/api/custom-items-order', { itemIds }).then((r) => r.data);

export const deleteMenuItem = (name) =>
  client.delete(`/api/custom-items/${encodeURIComponent(name)}`).then((r) => r.data);

export const createCategory = (name) => client.post('/api/categories', { name }).then((r) => r.data);

/** Category view: save the order the category tabs follow. */
export const saveCategoryOrder = (names) =>
  client.put('/api/categories-order', { names }).then((r) => r.data);

export const deleteCategory = (name) =>
  client.delete(`/api/categories/${encodeURIComponent(name)}`).then((r) => r.data);

// ------------------------------------------------------------------ bills

export const fetchNextBillNumber = () =>
  client.get('/api/bill-number').then((r) => r.data.billNumber);

export const saveBill = (bill) => client.post('/api/bill', bill).then((r) => r.data);

/** Bills of the restaurant's days from / to (YYYY-MM-DD, up to 6 months), newest first. */
export const fetchBills = (from, to) =>
  client.get('/api/bills', { params: { from, to } }).then((r) => r.data.bills || []);

// Bills are addressed by their unique document id. Bill *numbers* restart at
// 1 each morning, so hundreds of bills share one - addressing by number could
// delete an unrelated day's bill.

export const deleteBillPermanently = (id) =>
  client.delete(`/api/bill/${id}/permanent-delete`).then((r) => r.data);

// ------------------------------------------------------------- downloads

/**
 * GET a file from the API as a Blob ready to save, with the file name the
 * server gave it (or `fallbackName`).
 */
async function downloadFile(url, params, fallbackName) {
  let response;
  try {
    response = await client.get(url, { params, responseType: 'blob' });
  } catch (err) {
    // With responseType 'blob' the JSON error body arrives as a Blob too;
    // unwrap it so the UI can show "No bills in that date range" rather than
    // a bare status code.
    const body = err.response?.data;
    if (body instanceof Blob) {
      try {
        err.response.data = JSON.parse(await body.text());
      } catch {
        /* not JSON - leave it */
      }
    }
    throw err;
  }

  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return { blob: response.data, filename: match ? match[1] : fallbackName };
}

/**
 * Sys admin only: the database as one compressed file. With from / to
 * (YYYY-MM-DD) only the bills of those days are in it; the rest is complete.
 */
export const downloadBackup = (from, to) =>
  downloadFile('/api/backup', from && to ? { from, to } : {}, 'backup.json.gz');

/**
 * Sys admin only: load a backup file back. Missing records come back;
 * nothing that exists now is deleted. Returns counts per collection.
 */
export const restoreBackup = (file) => {
  const form = new FormData();
  form.append('file', file);
  return client.post('/api/backup/restore', form).then((r) => r.data);
};

/**
 * The sales workbook for a date range. Built by the server from every bill
 * in the range, not from the page's already-loaded list, so a long range
 * cannot be silently truncated.
 */
export const downloadSalesWorkbook = (from, to) =>
  downloadFile('/api/reports/sales.xlsx', { from, to }, `Sales_${from}_to_${to}.xlsx`);
