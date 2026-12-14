import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadSalesWorkbook } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../../components/notifications/notification-context';
import { saveBlob } from '../../utils/download';
import { rangeProblem } from '../../utils/dateRange';
import { toDateInput } from '../../utils/format';

const firstOfMonth = () => {
  const today = new Date();
  return toDateInput(new Date(today.getFullYear(), today.getMonth(), 1));
};

/**
 * Sys admin -> Reports: the sales report for any date range, as Excel
 * (summary, daily sales, payments, order types, item sales and every bill).
 */
export default function ReportsTab({ onBusy }) {
  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo] = useState(() => toDateInput(new Date()));
  const [busy, setBusy] = useState(false);
  const notify = useNotify();

  const download = async (event) => {
    event.preventDefault();
    const problem = rangeProblem(from, to);
    if (problem) { notify(problem, 'error'); return; }
    setBusy(true);
    onBusy(true);
    try {
      const { blob, filename } = await downloadSalesWorkbook(from, to);
      saveBlob(blob, filename);
      notify(`Report saved: ${filename}`, 'success');
    } catch (err) {
      notify(errorMessage(err, 'Could not build the report'), 'error');
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  return (
    <form className="mgmt-form mgmt-narrow" onSubmit={download}>
      <div className="mgmt-grid">
        <div className="mgmt-field">
          <label htmlFor="report-from">From</label>
          <input id="report-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} disabled={busy} />
        </div>
        <div className="mgmt-field">
          <label htmlFor="report-to">To</label>
          <input id="report-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} disabled={busy} />
        </div>
      </div>
      <p className="mgmt-hint">
        Up to 6 months at a time. The Excel file has a summary, daily sales, payments, order types,
        item sales and every bill in the range.
      </p>
      <div className="mgmt-actions">
        <button type="submit" className="mgmt-btn mgmt-btn-primary" disabled={busy}>
          <Download size={16} aria-hidden="true" /> {busy ? 'Preparing…' : 'Download report'}
        </button>
      </div>
    </form>
  );
}
