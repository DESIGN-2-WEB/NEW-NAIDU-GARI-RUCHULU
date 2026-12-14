import { useRef, useState } from 'react';
import { FileArchive, Upload } from 'lucide-react';
import { downloadBackup, restoreBackup } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../../components/notifications/notification-context';
import { saveBlob } from '../../utils/download';
import { toDateInput } from '../../utils/format';

const CONFIRM_WORD = 'RESTORE';

const LABELS = {
  bills: 'Bills',
  custom_items: 'Menu items',
  categories: 'Categories',
  settings: 'Restaurant settings',
  users: 'Accounts',
};

/**
 * Sys admin -> Backup -> Restore: load a backup file back. Missing records
 * come back; nothing that exists now is deleted, existing accounts keep
 * their passwords and bill numbering carries on. A copy of the current menu,
 * settings and accounts is downloaded first, so the restore can be undone.
 */
export default function RestoreSection({ busy, setBusy }) {
  const [file, setFile] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [summary, setSummary] = useState(null);
  const fileInput = useRef(null);
  const notify = useNotify();

  const ready = Boolean(file) && confirm.trim() === CONFIRM_WORD;

  const run = async (event) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setSummary(null);
    try {
      // Safety copy before anything changes. A restore only adds bills and
      // never changes one, so today's bills are enough; the menu, settings
      // and accounts (what a restore can change) are always in full.
      const today = toDateInput(new Date());
      const current = await downloadBackup(today, today);
      saveBlob(current.blob, `before-restore-${current.filename}`);

      const result = await restoreBackup(file);
      setSummary(result.summary);
      setFile(null);
      setConfirm('');
      if (fileInput.current) fileInput.current.value = '';
      notify('Backup restored.', 'success');
    } catch (err) {
      notify(errorMessage(err, 'Could not restore the backup'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mgmt-form" onSubmit={run}>
      <p className="mgmt-hint">
        Puts back bills, menu items, categories, settings and accounts from a backup file. Nothing
        that exists now is deleted, existing accounts keep their current passwords, and bill numbers
        carry on as they are. A copy of the current menu, settings and accounts is downloaded first,
        just in case. To restore more than 6 months of bills, restore each backup file in turn.
      </p>

      <div className="mgmt-field">
        <span className="sys-file-title">Backup file (.json.gz)</span>
        {/* The browser's own file box is hidden; the label is the button. */}
        <div className="sys-file">
          <input
            id="restore-file"
            className="sys-file-input"
            ref={fileInput}
            type="file"
            accept=".gz,.json,application/gzip,application/json"
            onChange={(e) => { setFile(e.target.files?.[0] || null); setSummary(null); }}
            disabled={busy}
          />
          <label htmlFor="restore-file" className="mgmt-btn sys-file-btn" aria-disabled={busy}>
            <FileArchive size={16} aria-hidden="true" /> Choose backup file
          </label>
          <span className={`sys-file-name${file ? '' : ' is-empty'}`}>
            {file ? file.name : 'No file chosen'}
          </span>
        </div>
      </div>

      {file && (
        <div className="mgmt-field">
          <label htmlFor="restore-confirm">Type {CONFIRM_WORD} to confirm</label>
          <input
            id="restore-confirm"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={busy}
            autoComplete="off"
            placeholder={CONFIRM_WORD}
          />
        </div>
      )}

      <div className="mgmt-actions">
        <button type="submit" className="mgmt-btn mgmt-btn-danger" disabled={busy || !ready}>
          <Upload size={16} aria-hidden="true" /> {busy ? 'Working…' : 'Restore backup'}
        </button>
      </div>

      {summary && (
        <table className="sys-summary">
          <thead>
            <tr><th>What</th><th>Put back</th><th>Already there</th><th>Skipped</th></tr>
          </thead>
          <tbody>
            {Object.entries(LABELS).map(([key, label]) => summary[key] && (
              <tr key={key}>
                <td>{label}</td>
                <td>{summary[key].written}</td>
                <td>{summary[key].alreadyThere}</td>
                <td>{summary[key].clashes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </form>
  );
}
