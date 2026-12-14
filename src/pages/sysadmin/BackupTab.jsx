import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadBackup } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../../components/notifications/notification-context';
import { saveBlob } from '../../utils/download';

/** Sys admin -> Backup: download the whole database as one file. */
export default function BackupTab({ onBusy }) {
  const [busy, setBusy] = useState(false);
  const notify = useNotify();

  const download = async () => {
    setBusy(true);
    onBusy(true);
    try {
      const { blob, filename } = await downloadBackup();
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
    <div className="mgmt-form mgmt-narrow">
      <ul className="sys-list">
        <li>Menu items, categories and their order</li>
        <li>Restaurant details and settings</li>
        <li>All accounts (with their password data)</li>
        <li>Every bill still kept (the last 15 months)</li>
      </ul>
      <p className="mgmt-hint">
        The file is compressed (.json.gz) and contains password data, so keep it somewhere private,
        such as your own Google Drive. Download one at least once a week.
      </p>
      <div className="mgmt-actions">
        <button type="button" className="mgmt-btn mgmt-btn-primary" onClick={download} disabled={busy}>
          <Download size={16} aria-hidden="true" /> {busy ? 'Preparing…' : 'Download backup'}
        </button>
      </div>
    </div>
  );
}
