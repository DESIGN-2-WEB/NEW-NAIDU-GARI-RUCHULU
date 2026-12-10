import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveMenuOrder } from '../../api';
import { errorMessage } from '../../api/client';
import { useNotify } from '../notifications/notification-context';

function moveIndex(list, fromIdx, toIdx) {
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return list;
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

/** Reorder items within a single category while leaving other categories in place. */
export function reorderCategoryItems(allItems, category, transform) {
  const catItems = allItems.filter((item) => item.category === category);
  const reordered = transform(catItems);
  let cursor = 0;
  return allItems.map((item) => (item.category === category ? reordered[cursor++] : item));
}

export function moveItemToEdge(catItems, id, edge) {
  const fromIdx = catItems.findIndex((item) => item.id === id);
  const toIdx = edge === 'first' ? 0 : catItems.length - 1;
  return moveIndex(catItems, fromIdx, toIdx);
}

export function moveItemToTarget(catItems, fromId, toId) {
  const fromIdx = catItems.findIndex((item) => item.id === fromId);
  const toIdx = catItems.findIndex((item) => item.id === toId);
  return moveIndex(catItems, fromIdx, toIdx);
}

/**
 * State, pointer drag-and-drop, and persistence for Panel view arrangement.
 *
 * Keeps a working draft of all menu items so the user can rearrange multiple
 * categories before clicking Save order, or Cancel to discard changes.
 */
export default function usePanelArrange({
  items,
  activeCategory,
  panelView,
  onClosePanelView,
  onOrderSaved,
}) {
  const notify = useNotify();
  const [draftItems, setDraftItems] = useState(items);
  const [savingOrder, setSavingOrder] = useState(false);
  const [dragState, setDragState] = useState(null);
  const pendingDragRef = useRef(null);
  const lastSwappedIdRef = useRef(null);
  const wasPanelViewRef = useRef(false);

  useEffect(() => {
    if (panelView && !wasPanelViewRef.current) {
      setDraftItems(items);
    }
    if (!panelView && wasPanelViewRef.current) {
      pendingDragRef.current = null;
      lastSwappedIdRef.current = null;
      setDragState(null);
    }
    wasPanelViewRef.current = panelView;
  }, [panelView, items]);

  const activeItems = panelView ? draftItems : items;
  const hasChanges = useMemo(
    () =>
      panelView &&
      (draftItems.length !== items.length ||
        draftItems.some((item, idx) => item.id !== items[idx]?.id)),
    [panelView, draftItems, items],
  );

  const moveEdge = useCallback(
    (id, edge) => {
      setDraftItems((prev) =>
        reorderCategoryItems(prev, activeCategory, (cat) => moveItemToEdge(cat, id, edge)),
      );
    },
    [activeCategory],
  );

  const startDrag = useCallback(
    (event, item, fromGrip) => {
      if (!panelView || savingOrder) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.pointerType === 'touch' && !fromGrip) return;

      const card = event.currentTarget.closest('[data-arrange-id]');
      if (!card) return;
      const rect = card.getBoundingClientRect();
      pendingDragRef.current = {
        id: item.id,
        item,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        width: rect.width,
        height: rect.height,
      };
    },
    [panelView, savingOrder],
  );

  const activeDragId = dragState?.id ?? null;

  useEffect(() => {
    if (!panelView) return undefined;

    const onPointerMove = (event) => {
      const pending = pendingDragRef.current;
      if (pending && !activeDragId) {
        if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < 6) return;
        setDragState({
          id: pending.id,
          item: pending.item,
          clientX: event.clientX,
          clientY: event.clientY,
          offsetX: pending.offsetX,
          offsetY: pending.offsetY,
          width: pending.width,
          height: pending.height,
        });
        pendingDragRef.current = null;
        return;
      }

      if (!activeDragId) return;
      setDragState((current) =>
        current ? { ...current, clientX: event.clientX, clientY: event.clientY } : null,
      );

      const hit = document
        .elementsFromPoint(event.clientX, event.clientY)
        .find((el) => el.dataset?.arrangeId);
      const targetId = hit?.dataset?.arrangeId;

      if (!targetId || targetId === activeDragId) {
        lastSwappedIdRef.current = null;
        return;
      }
      if (lastSwappedIdRef.current === targetId) return;

      lastSwappedIdRef.current = targetId;
      setDraftItems((prev) =>
        reorderCategoryItems(prev, activeCategory, (cat) =>
          moveItemToTarget(cat, activeDragId, targetId),
        ),
      );
    };

    const endDrag = () => {
      pendingDragRef.current = null;
      lastSwappedIdRef.current = null;
      setDragState(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [panelView, activeDragId, activeCategory]);

  const saveOrder = useCallback(async () => {
    if (savingOrder || draftItems.length === 0) return;
    setSavingOrder(true);
    try {
      await saveMenuOrder(draftItems.map((item) => item.id));
      notify('Panel view order saved.', 'success');
      await onOrderSaved?.();
      onClosePanelView?.();
    } catch (err) {
      notify(errorMessage(err, 'Could not save panel order'), 'error');
    } finally {
      setSavingOrder(false);
    }
  }, [savingOrder, draftItems, notify, onOrderSaved, onClosePanelView]);

  const cancelOrder = useCallback(() => {
    if (savingOrder) return;
    setDraftItems(items);
    onClosePanelView?.();
  }, [savingOrder, items, onClosePanelView]);

  return {
    activeItems,
    hasChanges,
    savingOrder,
    dragState,
    moveEdge,
    startDrag,
    saveOrder,
    cancelOrder,
  };
}
