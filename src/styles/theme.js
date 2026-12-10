/**
 * Dark/light/system theme, controlled from the settings menu.
 *
 * The choice lives in localStorage under `theme` and is applied by a small
 * inline script in index.html *before* React loads, so the page never flashes
 * the wrong palette. This module mirrors that logic, adds the
 * class to <html>, keeps the browser UI colour (mobile) in step, and reacts
 * to OS theme changes when set to System default.
 *
 * Colours themselves are CSS variables: `:root` holds the dark palette and
 * `html[data-theme='light']` overrides it in index.css. Components never read
 * the theme — they just use var(--…).
 */

const STORAGE_KEY = 'theme';
const LIGHT = 'light';
const DARK = 'dark';
const SYSTEM = 'system';
const MEDIA_QUERY = '(prefers-color-scheme: dark)';

let mediaListenerAttached = false;

/** Resolve the OS colour scheme when System default is active. */
function systemTheme() {
  try {
    return window.matchMedia?.(MEDIA_QUERY).matches ? DARK : LIGHT;
  } catch {
    return LIGHT;
  }
}

function resolveTheme(choice) {
  if (choice === LIGHT || choice === DARK) return choice;
  return systemTheme();
}

function storedTheme() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === LIGHT || value === DARK || value === SYSTEM ? value : null;
  } catch {
    return null;
  }
}

export function activeTheme() {
  return storedTheme() || SYSTEM;
}

function apply(theme) {
  document.documentElement.classList.toggle('theme-light', theme === LIGHT);
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === LIGHT ? '#F6EBD3' : '#2E1A0D');
}

/** Set up the theme at startup; returns the selected theme mode. */
export function initTheme() {
  const choice = activeTheme();
  apply(resolveTheme(choice));

  if (!mediaListenerAttached && typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia(MEDIA_QUERY);
    const onSystemChange = () => {
      if (activeTheme() === SYSTEM) apply(systemTheme());
    };
    mq.addEventListener?.('change', onSystemChange);
    mediaListenerAttached = true;
  }

  return choice;
}

/** Switch the theme, remember the choice and return the new value. */
export function setTheme(theme) {
  const next = theme === LIGHT || theme === DARK ? theme : SYSTEM;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* private mode: still apply for this session */
  }
  apply(resolveTheme(next));
  return next;
}
