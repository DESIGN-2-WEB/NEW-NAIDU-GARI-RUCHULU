import { useCallback, useEffect, useRef, useState } from 'react';

/** Move one entry of a list to another index; the same list when nothing moves. */
export function moveIndex(list, fromIdx, toIdx) {
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return list;
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

/**
 * Pointer drag-and-drop shared by Item view and Category view.
 *
 * Cards carry `data-arrange-id`; dragging one over another calls
 * `onSwap(fromId, toId)` so the caller can reorder its draft. A drag starts
 * only after the pointer moves a few pixels, so a tap on a card's buttons is
 * still a tap. On touch screens only the grip starts a drag, leaving the rest
 * of the card free to scroll the page.
 */
export default function usePointerReorder({ active, locked = false, onSwap }) {
  const [dragState, setDragState] = useState(null);
  const pendingDragRef = useRef(null);
  const lastSwappedIdRef = useRef(null);

  // Leaving the view drops any drag in progress.
  useEffect(() => {
    if (active) return;
    pendingDragRef.current = null;
    lastSwappedIdRef.current = null;
    setDragState(null);
  }, [active]);

  const startDrag = useCallback(
    (event, entry, fromGrip) => {
      if (!active || locked) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.pointerType === 'touch' && !fromGrip) return;

      const card = event.currentTarget.closest('[data-arrange-id]');
      if (!card) return;
      const rect = card.getBoundingClientRect();
      pendingDragRef.current = {
        id: entry.id,
        item: entry,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        width: rect.width,
        height: rect.height,
      };
    },
    [active, locked],
  );

  const activeDragId = dragState?.id ?? null;

  useEffect(() => {
    if (!active) return undefined;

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
      onSwap(activeDragId, targetId);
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
  }, [active, activeDragId, onSwap]);

  return { dragState, startDrag };
}
