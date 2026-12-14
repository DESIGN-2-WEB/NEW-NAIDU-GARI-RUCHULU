import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { downloadBackup } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../../components/notifications/notification-context';
import { saveBlob } from '../../utils/download';
import { rangeProblem } from '../../utils/dateRange';
import { toDateInput } from '../../utils/format';
import RestoreSection from './RestoreSection';

const firstOfMonth = () => {
  const today = new Date();
  return toDateInput(new Date(today.getFullYear(), today.getMonth(), 1));
};

/**
 * Sys admin -> Backup: download the database as one file with the bills of
 * a date range of up to 6 months (the menu, settings and accounts are always
 * included in full), and restore one.
 */
export default function BackupTab({ onBusy }) {
  const [busy, setBusyState] = useState(false);
  const setBusy = (value) => { setBusyState(value); onBusy(value); };

  return (
    <div className="mgmt-users">
      <section>
        <h3 className="mgmt-section-title"><Download size={17} aria-hidden="true" /> Download a backup</h3>
        <DownloadSection busy={busy} setBusy={setBusy} />
      </section>
      <section>
        <h3 className="mgmt-section-title"><Upload size={17} aria-hidden="true" /> Restore from a backup</h3>
        <RestoreSection busy={busy} setBusy={setBusy} />
      </section>
    </div>
  );
}

function DownloadSection({ busy, setBusy }) {
  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(() => toDateInput(new Date()));
  const notify = useNotify();

  const download = async (event) => {
    event.preventDefault();
    const problem = rangeProblem(from, to);
    if (problem) { notify(problem, 'error'); return; }

    setBusy(true);
    try {
      const { blob, filename } = await downloadBackup(from, to);
      saveBlob(blob, filename);
      notify(`Backup saved: ${filename}`, 'success');
    } catch (err) {
      notify(errorMessage(err, 'Could not make the backup'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mgmt-form mgmt-narrow" onSubmit={download}>
      <ul className="sys-list">
        <li>Menu items, categories and their order</li>
        <li>Restaurant details and settings</li>
        <li>All accounts (with their password data)</li>
        <li>Bills between the two dates below (up to 6 months at a time)</li>
      </ul>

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

      <p className="mgmt-hint">
        The file is compressed (.json.gz) and contains password data, so keep it somewhere private,
        such as your own Google Drive. Download a backup at least once a week; bills are kept 18 months,
        so three 6-month backups cover all of them.
      </p>
      <div className="mgmt-actions">
        <button type="submit" className="mgmt-btn mgmt-btn-primary" disabled={busy}>
          <Download size={16} aria-hidden="true" /> {busy ? 'Preparing…' : 'Download backup'}
        </button>
      </div>
    </form>
  );
}
