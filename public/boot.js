/*
 * Runs before the app loads (a plain, blocking script in index.html). It is a
 * file rather than inline code so the Content-Security-Policy in vercel.json
 * can refuse every inline script.
 */

// Apply the saved theme before React loads: no flash. System default follows
// prefers-color-scheme when unset or 'system'. Mirrors src/styles/theme.js.
(function () {
  try {
    var saved = localStorage.getItem('theme');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = saved === 'dark' ? 'dark' : saved === 'light' ? 'light' : (prefersDark ? 'dark' : 'light');
    document.documentElement.classList.toggle('theme-light', theme === 'light');
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#F6EBD3' : '#2E1A0D');
  } catch { /* private mode etc. - React applies the fallback */ }
})();

// The portal installs as its own app: link the manifest before the browser
// reads it. The API builds it from the restaurant settings.
(function () {
  var manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = '/api/manifest.webmanifest';
  document.head.appendChild(manifest);
})();
