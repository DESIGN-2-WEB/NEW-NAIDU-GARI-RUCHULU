import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchBills } from '../../../api';
import { errorMessage } from '../../../api/client';
import { rangeProblem } from '../../../utils/dateRange';
import { toDateInput } from '../../../utils/format';

/**
 * The days Analytics always shows: from the earliest of the start of this
 * month, the start of this week and six days ago (the 7-day trend) up to
 * today. Matches how useSalesStats counts weeks (from Sunday).
 */
function baseWindow() {
  const today = new Date();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  const trendStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
  const from = new Date(Math.min(monthStart, weekStart, trendStart));
  return { from: toDateInput(from), to: toDateInput(today) };
}

/** The picked date or range, if one is complete. */
function pickedWindow({ mode, customDate, rangeFrom, rangeTo }) {
  if (mode === 'custom' && customDate) return { from: customDate, to: customDate };
  if (mode === 'range' && rangeFrom && rangeTo) return { from: rangeFrom, to: rangeTo };
  return null;
}

const byId = (lists) => [...new Map(lists.flat().map((bill) => [bill.id, bill])).values()];

/**
 * Bills for Analytics, fetched by date instead of "the newest 1000": the
 * usual days on opening, plus the picked date or range when it reaches
 * further back. Each request covers at most 6 months.
 */
export default function useAnalyticsBills(filters, notify) {
  const [base, setBase] = useState([]);
  const [extra, setExtra] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const usual = useMemo(baseWindow, []);
  const picked = pickedWindow(filters);
  const pickedKey = picked ? `${picked.from}|${picked.to}` : '';
  // Only a pick outside the usual days needs its own request.
  const needsExtra = Boolean(picked) && (picked.from < usual.from || picked.to > usual.to);

  const loadBase = useCallback(async () => {
    setBase(await fetchBills(usual.from, usual.to));
  }, [usual]);

  const loadExtra = useCallback(async () => {
    if (!needsExtra) { setExtra([]); return; }
    const problem = rangeProblem(picked.from, picked.to);
    if (problem) { setExtra([]); notify(problem, 'error'); return; }
    setExtra(await fetchBills(picked.from, picked.to));
  // pickedKey stands for picked's dates.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsExtra, pickedKey, notify]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      await loadBase();
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'Could not load the bill history'));
    } finally {
      setLoading(false);
    }
  }, [loadBase]);

  /** After a delete: refresh the data behind the visible screen, no spinner. */
  const refreshQuietly = useCallback(async () => {
    try {
      await Promise.all([loadBase(), loadExtra()]);
      setError('');
    } catch {
      /* keep showing the previous list; the row action already reported */
    }
  }, [loadBase, loadExtra]);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    loadExtra().catch((err) => notify(errorMessage(err, 'Could not load those dates'), 'error'));
  }, [loadExtra, notify]);

  const bills = useMemo(() => byId([base, extra]), [base, extra]);
  return { bills, loading, error, reload, refreshQuietly };
}
