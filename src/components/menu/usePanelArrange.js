import { useCallback, useEffect, useMemo, useState } from 'react';
import { saveCategoryOrder, saveMenuOrder } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../notifications/notification-context';
import usePointerReorder, { moveIndex } from './usePointerReorder';

/** Reorder items within a single category while leaving other categories in place. */
function reorderCategoryItems(allItems, category, transform) {
  const catItems = allItems.filter((item) => item.category === category);
  const reordered = transform(catItems);
  let cursor = 0;
  return allItems.map((item) => (item.category === category ? reordered[cursor++] : item));
}

function moveItemToEdge(catItems, id, edge) {
  const fromIdx = catItems.findIndex((item) => item.id === id);
  const toIdx = edge === 'first' ? 0 : catItems.length - 1;
  return moveIndex(catItems, fromIdx, toIdx);
}

function moveItemToTarget(catItems, fromId, toId) {
  const fromIdx = catItems.findIndex((item) => item.id === fromId);
  const toIdx = catItems.findIndex((item) => item.id === toId);
  return moveIndex(catItems, fromIdx, toIdx);
}

/**
 * A working copy of a list that the admin rearranges and then saves or drops.
 * While the view is closed the copy follows the source, so it opens on the
 * current order and a cancelled arrangement never leaks into the next one.
 */
function useDraft(source, active) {
  const [draft, setDraft] = useState(source);

  useEffect(() => {
    if (!active) setDraft(source);
  }, [active, source]);

  return [active ? draft : source, setDraft];
}

const sameOrder = (a, b, key) => a.length === b.length && a.every((entry, idx) => key(entry) === key(b[idx]));

/**
 * Item view: drag the menu cards of the open category into a new order, then
 * Save order (or Cancel). Cards in several categories can be moved before one
 * save.
 */
export default function usePanelArrange({
  items,
  activeCategory,
  active,
  onClose,
  onSaved,
}) {
  const notify = useNotify();
  const [draftItems, setDraftItems] = useDraft(items, active);
  const [savingOrder, setSavingOrder] = useState(false);

  const hasChanges = useMemo(
    () => active && !sameOrder(draftItems, items, (item) => item.id),
    [active, draftItems, items],
  );

  const moveEdge = useCallback(
    (id, edge) => {
      setDraftItems((prev) =>
        reorderCategoryItems(prev, activeCategory, (cat) => moveItemToEdge(cat, id, edge)),
      );
    },
    [activeCategory, setDraftItems],
  );

  const onSwap = useCallback(
    (fromId, toId) => {
      setDraftItems((prev) =>
        reorderCategoryItems(prev, activeCategory, (cat) => moveItemToTarget(cat, fromId, toId)),
      );
    },
    [activeCategory, setDraftItems],
  );

  const { dragState, startDrag } = usePointerReorder({ active, locked: savingOrder, onSwap });

  const saveOrder = useCallback(async () => {
    if (savingOrder || draftItems.length === 0) return;
    setSavingOrder(true);
    try {
      await saveMenuOrder(draftItems.map((item) => item.id));
      notify('Item order saved.', 'success');
      await onSaved?.();
      onClose?.();
    } catch (err) {
      notify(errorMessage(err, 'Could not save the item order'), 'error');
    } finally {
      setSavingOrder(false);
    }
  }, [savingOrder, draftItems, notify, onSaved, onClose]);

  const cancelOrder = useCallback(() => {
    if (savingOrder) return;
    onClose?.();
  }, [savingOrder, onClose]);

  return {
    activeItems: draftItems,
    hasChanges,
    savingOrder,
    dragState,
    moveEdge,
    startDrag,
    saveOrder,
    cancelOrder,
  };
}

/**
 * Category view: drag the category buttons into a new order, then Save
 * order (or Cancel).
 */
export function useCategoryArrange({ categories, active, onClose, onSaved }) {
  const notify = useNotify();
  const [draft, setDraft] = useDraft(categories, active);
  const [saving, setSaving] = useState(false);

  const hasChanges = useMemo(
    () => active && !sameOrder(draft, categories, (name) => name),
    [active, draft, categories],
  );

  const onSwap = useCallback(
    (fromName, toName) => {
      setDraft((prev) => moveIndex(prev, prev.indexOf(fromName), prev.indexOf(toName)));
    },
    [setDraft],
  );

  const { dragState, startDrag } = usePointerReorder({ active, locked: saving, onSwap });

  const save = useCallback(async () => {
    if (saving || draft.length === 0) return;
    setSaving(true);
    try {
      await saveCategoryOrder(draft);
      notify('Category order saved.', 'success');
      await onSaved?.();
      onClose?.();
    } catch (err) {
      notify(errorMessage(err, 'Could not save the category order'), 'error');
    } finally {
      setSaving(false);
    }
  }, [saving, draft, notify, onSaved, onClose]);

  const cancel = useCallback(() => {
    if (saving) return;
    onClose?.();
  }, [saving, onClose]);

  return {
    orderedCategories: draft,
    hasChanges,
    saving,
    dragState,
    startDrag,
    save,
    cancel,
  };
}
