import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadBackup } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../../components/notifications/notification-context';
import { saveBlob } from '../../utils/download';
import { toDateInput } from '../../utils/format';

const ALL = 'all';
const RANGE = 'range';

const firstOfMonth = () => {
  const today = new Date();
  return toDateInput(new Date(today.getFullYear(), today.getMonth(), 1));
};

/**
 * Sys admin -> Backup: download the database as one file, with every bill
 * or only the bills of a date range (the menu, settings and accounts are
 * always included in full).
 */
export default function BackupTab({ onBusy }) {
  const [scope, setScope] = useState(ALL);
  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(() => toDateInput(new Date()));
  const [busy, setBusy] = useState(false);
  const notify = useNotify();

  const download = async (event) => {
    event.preventDefault();
    const ranged = scope === RANGE;
    if (ranged && (!from || !to)) { notify('Pick both dates.', 'error'); return; }
    if (ranged && from > to) { notify('The start date must be on or before the end date.', 'error'); return; }

    setBusy(true);
    onBusy(true);
    try {
      const { blob, filename } = ranged ? await downloadBackup(from, to) : await downloadBackup();
      saveBlob(blob, filename);
      notify(`Backup saved: ${filename}`, 'success');
    } catch (err) {
      notify(errorMessage(err, 'Could not make the backup'), 'error');
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  return (
    <form className="mgmt-form mgmt-narrow" onSubmit={download}>
      <ul className="sys-list">
        <li>Menu items, categories and their order</li>
        <li>Restaurant details and settings</li>
        <li>All accounts (with their password data)</li>
        <li>Bills: all of them, or only those between two dates</li>
      </ul>

      <fieldset className="sys-choice" disabled={busy}>
        <legend>Bills to include</legend>
        <label>
          <input type="radio" name="backup-scope" value={ALL} checked={scope === ALL} onChange={() => setScope(ALL)} />
          All bills (the last 18 months)
        </label>
        <label>
          <input type="radio" name="backup-scope" value={RANGE} checked={scope === RANGE} onChange={() => setScope(RANGE)} />
          Only bills between two dates
        </label>
      </fieldset>

      {scope === RANGE && (
        <div className="mgmt-grid">
          <div className="mgmt-field">
            <label htmlFor="backup-from">From</label>
            <input id="backup-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} disabled={busy} />
          </div>
          <div className="mgmt-field">
            <label htmlFor="backup-to">To</label>
            <input id="backup-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} disabled={busy} />
          </div>
        </div>
      )}

      <p className="mgmt-hint">
        The file is compressed (.json.gz) and contains password data, so keep it somewhere private,
        such as your own Google Drive. Download a full backup at least once a week.
      </p>
      <div className="mgmt-actions">
        <button type="submit" className="mgmt-btn mgmt-btn-primary" disabled={busy}>
          <Download size={16} aria-hidden="true" /> {busy ? 'Preparing…' : 'Download backup'}
        </button>
      </div>
    </form>
  );
}
