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

/** Adds one file's restore counts into the running totals. */
function addCounts(totals, summary) {
  const next = { ...totals };
  Object.keys(LABELS).forEach((key) => {
    const part = summary?.[key];
    if (!part) return;
    const sum = next[key] || { written: 0, clashes: 0 };
    next[key] = { written: sum.written + part.written, clashes: sum.clashes + part.clashes };
  });
  return next;
}

/**
 * Sys admin -> Backup & restore -> Restore: load one or more backup files
 * back, one after another (a year is two 6-month files). Missing records come
 * back; nothing that exists now is deleted, existing accounts keep their
 * passwords and bill numbering carries on. A copy of the current menu,
 * settings and accounts is downloaded first, so the restore can be undone.
 */
export default function RestoreSection({ busy, setBusy }) {
  const [files, setFiles] = useState([]);
  const [confirm, setConfirm] = useState('');
  const [progress, setProgress] = useState('');
  const [totals, setTotals] = useState(null);
  const fileInput = useRef(null);
  const notify = useNotify();

  const ready = files.length > 0 && confirm.trim() === CONFIRM_WORD;

  const choose = (event) => {
    // Backup file names start with their dates, so name order is date order.
    const chosen = [...(event.target.files || [])].sort((a, b) => a.name.localeCompare(b.name));
    setFiles(chosen);
    setTotals(null);
  };

  const reset = () => {
    setFiles([]);
    setConfirm('');
    if (fileInput.current) fileInput.current.value = '';
  };

  const run = async (event) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setTotals(null);
    let sum = {};
    let done = 0;
    try {
      // Safety copy before anything changes. A restore only adds bills and
      // never changes one, so today's bills are enough; the menu, settings
      // and accounts (what a restore can change) are always in full.
      setProgress('Saving a copy of the current data…');
      const today = toDateInput(new Date());
      const current = await downloadBackup(today, today);
      saveBlob(current.blob, `before-restore-${current.filename}`);

      // One file per request keeps each upload small.
      for (const file of files) {
        setProgress(`Restoring file ${done + 1} of ${files.length}: ${file.name}`);
        const result = await restoreBackup(file);
        sum = addCounts(sum, result.summary);
        done += 1;
      }
      setTotals(sum);
      reset();
      notify(files.length === 1 ? 'Backup restored.' : `${files.length} backups restored.`, 'success');
    } catch (err) {
      if (done > 0) setTotals(sum);
      const failed = files[done]?.name;
      const message = errorMessage(err, 'Could not restore the backup');
      notify(
        failed && done > 0
          ? `${failed}: ${message} (the ${done} file${done === 1 ? '' : 's'} before it ${done === 1 ? 'was' : 'were'} restored)`
          : failed ? `${failed}: ${message}` : message,
        'error',
      );
    } finally {
      setProgress('');
      setBusy(false);
    }
  };

  return (
    <form className="mgmt-form" onSubmit={run}>
      <p className="mgmt-hint">
        Load backup files back to put missing bills, menu items, categories, settings and accounts
        back. Nothing is deleted, passwords and bill numbers stay as they are, and a copy of today&apos;s
        data is saved first. For more than 6 months, choose all the files together.
      </p>

      <div className="mgmt-field">
        <span className="sys-file-title">Backup files (.json.gz), one or more</span>
        {/* The browser's own file box is hidden; the label is the button. */}
        <div className="sys-file">
          <input
            id="restore-file"
            className="sys-file-input"
            ref={fileInput}
            type="file"
            multiple
            accept=".gz,.json,application/gzip,application/json"
            onChange={choose}
            disabled={busy}
          />
          <label htmlFor="restore-file" className="mgmt-btn sys-file-btn" aria-disabled={busy}>
            <FileArchive size={16} aria-hidden="true" /> Choose backup files
          </label>
          {files.length === 0 ? (
            <span className="sys-file-name is-empty">No file chosen</span>
          ) : (
            <ul className="sys-file-list">
              {files.map((file) => <li key={file.name} className="sys-file-name">{file.name}</li>)}
            </ul>
          )}
        </div>
      </div>

      {files.length > 0 && (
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

      {progress && <p className="mgmt-hint" role="status">{progress}</p>}

      <div className="mgmt-actions">
        <button type="submit" className="mgmt-btn mgmt-btn-danger" disabled={busy || !ready}>
          <Upload size={16} aria-hidden="true" />
          {' '}
          {busy ? 'Working…' : files.length > 1 ? `Restore ${files.length} backups` : 'Restore backup'}
        </button>
      </div>

      {totals && (
        <table className="sys-summary">
          <thead>
            <tr><th>What</th><th>Put back</th><th>Skipped</th></tr>
          </thead>
          <tbody>
            {Object.entries(LABELS).map(([key, label]) => totals[key] && (
              <tr key={key}>
                <td>{label}</td>
                <td>{totals[key].written}</td>
                <td>{totals[key].clashes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </form>
  );
}
