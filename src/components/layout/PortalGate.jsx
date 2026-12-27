import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Power } from 'lucide-react';
import { fetchPortalStatus } from '../../api';
import { RESTAURANT } from '../../config/settings';
import './PortalGate.css';

/** How often an open page asks whether the portal is still on. */
const ACTIVE_MS = 3000;
/** Slower once nobody has touched the page for IDLE_AFTER_MS; a touch checks at once. */
const IDLE_MS = 15000;
const IDLE_AFTER_MS = 2 * 60 * 1000;

/** The last message seen, so a reload while the portal is off shows it at once. */
const LAST_KEY = 'portal:off';

function readLast() {
  try {
    return localStorage.getItem(LAST_KEY) || '';
  } catch {
    return '';
  }
}

function remember(message) {
  try {
    if (message) localStorage.setItem(LAST_KEY, message);
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* blocked storage: the next check answers it */
  }
}

/**
 * Covers the whole billing portal with the sys admin's message while the kill
 * switch is on, and uncovers it when it is turned off - without a reload.
 *
 * The page stays loaded underneath, so a bill being made is still there
 * afterwards. A page opened while the portal is off is only loaded once it is
 * on again. This is the screen only: the server refuses staff by itself.
 */
export default function PortalGate({ children }) {
  const [off, setOff] = useState(readLast);
  const [seenOpen, setSeenOpen] = useState(false);
  const screenRef = useRef(null);

  useEffect(() => {
    let stopped = false;
    let running = false;
    let timer;
    let lastTouch = Date.now();
    const idle = () => Date.now() - lastTouch > IDLE_AFTER_MS;

    const show = (message) => {
      remember(message);
      setOff(message);
      if (!message) setSeenOpen(true);
    };

    const check = async () => {
      if (running || stopped) return;
      running = true;
      clearTimeout(timer);
      try {
        const message = await fetchPortalStatus();
        if (!stopped) show(message);
      } catch {
        /* a network blip changes nothing; the next check follows */
      }
      running = false;
      // A hidden tab stops asking; it checks as soon as it is shown again.
      if (!stopped && !document.hidden) timer = setTimeout(check, idle() ? IDLE_MS : ACTIVE_MS);
    };

    const onTouch = () => {
      const wasIdle = idle();
      lastTouch = Date.now();
      if (wasIdle) check();
    };
    const onVisible = () => { if (!document.hidden) check(); };
    // Any request the server refused because of the switch (api/client.js).
    const onRefused = (event) => show(event.detail);

    check();
    window.addEventListener('pointerdown', onTouch, true);
    window.addEventListener('keydown', onTouch, true);
    window.addEventListener('portal:off', onRefused);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('pointerdown', onTouch, true);
      window.removeEventListener('keydown', onTouch, true);
      window.removeEventListener('portal:off', onRefused);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Take the keyboard away from whatever was being typed in underneath.
  useEffect(() => { if (off) screenRef.current?.focus(); }, [off]);

  return (
    <>
      {(!off || seenOpen) && <div style={{ display: off ? 'none' : 'contents' }}>{children}</div>}
      {off && createPortal(
        <div className="portal-off" role="alertdialog" aria-modal="true" aria-labelledby="portal-off-message" tabIndex={-1} ref={screenRef}>
          <img src="/icons/logo-192.png" alt="" width="88" height="88" />
          {RESTAURANT.name && <p className="portal-off-name">{RESTAURANT.name}</p>}
          <Power className="portal-off-icon" size={44} aria-hidden="true" />
          <h1 id="portal-off-message">{off}</h1>
        </div>,
        document.body,
      )}
    </>
  );
}
