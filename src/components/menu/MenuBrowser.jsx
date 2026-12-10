import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNotify } from '../notifications/notification-context';
import { rupees } from '../../utils/format';
import { bodyZoom, toCssPx } from '../../utils/zoom';
import { cardImageProps } from './cardImage';
import usePanelArrange from './usePanelArrange';

/**
 * Category tabs plus the menu grid for the billing portal.
 *
 * The dashboards previously carried their own copy of this, and only one
 * copy was ever kept in step with the API - which is how group-priced
 * items ended up rendering as ₹0 in the other.
 */

function priceLabel(item) {
  if (!item.isGroup) return rupees(item.price || 0);
  const values = Object.values(item.prices || {}).map(Number).filter((n) => !Number.isNaN(n));
  if (values.length === 0) return rupees(0);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? rupees(min) : `${rupees(min)} – ${rupees(max)}`;
}

// Narrowest a category tab may get before its name stops fitting.
const MIN_TAB_PX = 150;
const MIN_TAB_PX_NARROW = 110;
const TAB_GAP_PX = 10;

/**
 * How many tabs per row so the bar fills its width: the fewest rows that fit
 * at the minimum tab width, with the tabs shared out evenly between them
 * (9 tabs that fit 7 to a row become rows of 5 and 4, not 7 and 2). The CSS
 * lets each row stretch, so no row ends in empty space.
 */
function useTabColumns(count) {
  const ref = useRef(null);
  const [columns, setColumns] = useState(count || 1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || count === 0) return undefined;
    const measure = () => {
      const style = getComputedStyle(el);
      const width = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const minTab = width < 520 ? MIN_TAB_PX_NARROW : MIN_TAB_PX;
      const fit = Math.max(1, Math.floor((width + TAB_GAP_PX) / (minTab + TAB_GAP_PX)));
      const rows = Math.ceil(count / fit);
      setColumns(Math.ceil(count / rows));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);

  return [ref, columns];
}

function MenuCard({ item, onSelect }) {
  return (
    <button
      type="button"
      className="menu-item"
      {...cardImageProps(item.imageUrl)}
      onClick={() => onSelect(item)}
    >
      <div className="menu-item-info">
        <div className="item-name">{item.name}</div>
        <div className="item-price">{priceLabel(item)}</div>
      </div>
    </button>
  );
}

function ArrangeCard({
  item,
  index,
  total,
  isDragging,
  onMoveEdge,
  onStartDrag,
}) {
  return (
    <div
      role="listitem"
      data-arrange-id={item.id}
      className={`menu-item menu-item-arrange${isDragging ? ' is-drag-slot' : ''}`}
      {...cardImageProps(item.imageUrl)}
      onPointerDown={(event) => onStartDrag(event, item, false)}
    >
      <div className="arrange-card-bar">
        <span
          className="arrange-grip"
          title="Drag to reorder"
          onPointerDown={(event) => {
            event.stopPropagation();
            onStartDrag(event, item, true);
          }}
        >
          <span className="arrange-rank">#{index + 1}</span>
        </span>

        <div className="arrange-actions" onPointerDown={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="arrange-pos-btn"
            onClick={() => onMoveEdge(item.id, 'first')}
            disabled={index === 0}
            title="Move to first"
          >
            First
          </button>
          <button
            type="button"
            className="arrange-pos-btn"
            onClick={() => onMoveEdge(item.id, 'last')}
            disabled={index === total - 1}
            title="Move to last"
          >
            Last
          </button>
        </div>
      </div>

      <div className="menu-item-info">
        <div className="item-name">{item.name}</div>
        <div className="item-price">{priceLabel(item)}</div>
      </div>
    </div>
  );
}

function DragGhost({ dragState }) {
  if (!dragState) return null;
  const zoom = bodyZoom();
  const imageProps = cardImageProps(dragState.item.imageUrl);
  return createPortal(
    <div
      className="menu-item menu-item-arrange is-drag-ghost"
      {...imageProps}
      style={{
        ...(imageProps.style || {}),
        left: `${toCssPx(dragState.clientX - dragState.offsetX, zoom)}px`,
        top: `${toCssPx(dragState.clientY - dragState.offsetY, zoom)}px`,
        width: `${toCssPx(dragState.width, zoom)}px`,
        height: `${toCssPx(dragState.height, zoom)}px`,
      }}
    >
      <div className="menu-item-info">
        <div className="item-name">{dragState.item.name}</div>
        <div className="item-price">{priceLabel(dragState.item)}</div>
      </div>
    </div>,
    document.body,
  );
}

export default function MenuBrowser({
  items = [],
  categories = [],
  activeCategory,
  onCategoryChange,
  onSelect,
  loading,
  error,
  panelView = false,
  onClosePanelView,
  onOrderSaved,
}) {
  const {
    activeItems,
    hasChanges,
    savingOrder,
    dragState,
    moveEdge,
    startDrag,
    saveOrder,
    cancelOrder,
  } = usePanelArrange({
    items,
    activeCategory,
    panelView,
    onClosePanelView,
    onOrderSaved,
  });

  const visible = useMemo(
    () => activeItems.filter((item) => item.category === activeCategory),
    [activeItems, activeCategory],
  );
  const [tabsRef, tabColumns] = useTabColumns(categories.length);
  const notify = useNotify();

  // A menu that failed to load used to sit as red text in the grid. It is a
  // failure to report, so it goes to the toast stack; the grid keeps a quiet
  // line so the screen never looks blank.
  useEffect(() => {
    if (error) notify(error, 'error');
  }, [error, notify]);

  return (
    <div className={`left${panelView ? ' is-panel-view' : ''}`}>
      <div className="tabs" role="tablist" ref={tabsRef} style={{ '--tab-columns': tabColumns }}>
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            role="tab"
            aria-selected={activeCategory === category}
            className={activeCategory === category ? 'active' : ''}
            onClick={() => onCategoryChange(category)}
          >
            {category}
          </button>
        ))}
      </div>

      {panelView && (
        <div className="arrange-toolbar" role="region" aria-label="Panel view">
          <div className="arrange-toolbar-text">
            <strong>Panel view</strong>
            <span>Drag cards to arrange like apps, or tap First / Last.</span>
          </div>
          <div className="arrange-toolbar-actions">
            <button
              type="button"
              className="arrange-btn"
              onClick={cancelOrder}
              disabled={savingOrder}
            >
              Cancel
            </button>
            <button
              type="button"
              className="arrange-btn arrange-btn-primary"
              onClick={saveOrder}
              disabled={savingOrder || !hasChanges}
            >
              {savingOrder ? 'Saving…' : 'Save order'}
            </button>
          </div>
        </div>
      )}

      <div className="menu" id="menu" role={panelView ? 'list' : undefined}>
        {loading && <div className="menu-message">Loading menu…</div>}
        {!loading && error && (
          <div className="menu-message">Menu unavailable. Reload the page to try again.</div>
        )}
        {!loading && !error && visible.length === 0 && (
          <div className="menu-message">No items in this category yet.</div>
        )}
        {!loading && !error && !panelView && visible.map((item) => (
          <MenuCard key={item.id} item={item} onSelect={onSelect} />
        ))}
        {!loading && !error && panelView && visible.map((item, idx) => (
          <ArrangeCard
            key={item.id}
            item={item}
            index={idx}
            total={visible.length}
            isDragging={dragState?.id === item.id}
            onMoveEdge={moveEdge}
            onStartDrag={startDrag}
          />
        ))}
      </div>

      <DragGhost dragState={dragState} />
    </div>
  );
}
