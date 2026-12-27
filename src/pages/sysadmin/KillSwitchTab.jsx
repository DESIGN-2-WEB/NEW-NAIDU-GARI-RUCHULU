import { useCallback, useEffect, useState } from 'react';
import { Power } from 'lucide-react';
import { fetchKillSwitch, setKillSwitch } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../../components/notifications/notification-context';

const CONFIRM_WORD = 'STOP';

/**
 * Sys admin -> Kill switch: shut every admin and cashier out of the billing
 * portal, and let them back in. The server enforces it; nothing is deleted.
 */
export default function KillSwitchTab({ onBusy }) {
  const [current, setCurrent] = useState(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const notify = useNotify();

  const load = useCallback(() => {
    setFailed(false);
    fetchKillSwitch()
      .then(setCurrent)
      .catch((err) => {
        setFailed(true);
        notify(errorMessage(err, 'Could not read the kill switch'), 'error');
      });
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  if (!current) {
    return failed
      ? <button type="button" className="mgmt-btn" onClick={load}>Try again</button>
      : <p className="mgmt-hint" role="status">Loading…</p>;
  }

  const turningOn = !current.on;
  const ready = !turningOn || confirm.trim() === CONFIRM_WORD;

  const submit = async (event) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    onBusy(true);
    try {
      setCurrent(await setKillSwitch(turningOn, turningOn ? message : ''));
      setConfirm('');
      setMessage('');
      notify(turningOn ? 'The billing portal is off for all staff.' : 'The billing portal is on again.', 'success');
    } catch (err) {
      notify(errorMessage(err, 'Could not change the kill switch'), 'error');
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  return (
    <form className="mgmt-form mgmt-narrow" onSubmit={submit}>
      <div className={`sys-switch${current.on ? ' is-off' : ''}`} role="status">
        <Power size={22} aria-hidden="true" />
        <div>
          <strong>{current.on ? 'Billing portal is OFF' : 'Billing portal is running'}</strong>
          {current.changedAt && (
            <span>
              Turned {current.on ? 'off' : 'on'} by {current.changedBy || 'sys admin'},{' '}
              {new Date(current.changedAt).toLocaleString('en-IN')}
            </span>
          )}
          {current.on && <span>Staff see: “{current.message}”</span>}
        </div>
      </div>

      {turningOn ? (
        <>
          <p className="mgmt-hint">
            Stops billing within seconds: every open billing screen is covered by your message, and no
            admin or cashier can use it or sign in until you turn the portal on again. No data is
            touched, and this sys admin page keeps working.
          </p>
          <div className="mgmt-field">
            <label htmlFor="kill-message">Message for staff (optional)</label>
            <input
              id="kill-message"
              value={message}
              maxLength={200}
              onChange={(e) => setMessage(e.target.value)}
              disabled={busy}
              autoComplete="off"
              placeholder="The website has been taken down."
            />
          </div>
          <div className="mgmt-field">
            <label htmlFor="kill-confirm">Type {CONFIRM_WORD} to confirm</label>
            <input
              id="kill-confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              disabled={busy}
              autoComplete="off"
              placeholder={CONFIRM_WORD}
            />
          </div>
        </>
      ) : (
        <p className="mgmt-hint">Turn the portal on again and staff screens come back by themselves within seconds.</p>
      )}

      <div className="mgmt-actions">
        <button
          type="submit"
          className={`mgmt-btn ${turningOn ? 'mgmt-btn-danger' : 'mgmt-btn-primary'}`}
          disabled={busy || !ready}
        >
          <Power size={16} aria-hidden="true" />{' '}
          {busy ? 'Working…' : turningOn ? 'Turn portal off' : 'Turn portal on'}
        </button>
      </div>
    </form>
  );
}
