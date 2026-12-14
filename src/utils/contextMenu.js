/**
 * Turn off the browser's right-click (and long-press) menu across the app,
 * so staff at the counter do not open "Save image", "Inspect", "Print" and
 * the like by accident.
 *
 * Text boxes keep their menu, so typed text can still be cut, copied,
 * pasted and spell-checked.
 */
const EDITABLE = 'input, textarea, [contenteditable=""], [contenteditable="true"]';

export function disableContextMenu() {
  document.addEventListener('contextmenu', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(EDITABLE)) return;
    event.preventDefault();
  });
}
