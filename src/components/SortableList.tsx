import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Icon } from './Icons';

interface Drag {
  from: number;
  to: number;
  offset: number;
  /** Space the dragged item leaves, gap included. */
  size: number;
}

const EDGE = 90;
const SCROLL_STEP = 9;

/** Vertical list whose items are moved by a handle: dragging with mouse or finger, or with the arrow keys. */
export function SortableList<T extends { id: string }>({
  items,
  className,
  itemClassName,
  handleLabel,
  onMove,
  children,
}: {
  items: T[];
  className?: string;
  itemClassName: (item: T) => string;
  handleLabel: (item: T) => string;
  onMove: (id: string, index: number) => void;
  children: (item: T) => ReactNode;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const session = useRef<{ from: number; to: number; startY: number; clientY: number; centers: number[]; size: number; frame: number } | null>(null);
  const refocus = useRef<string | null>(null);

  const update = () => {
    const current = session.current;
    const list = listRef.current;
    if (!current || !list) return;
    // Measured against the list, so that scrolling the page counts as movement too.
    const offset = current.clientY - list.getBoundingClientRect().top - current.startY;
    const center = current.centers[current.from] + offset;
    let to = current.from;
    while (to < current.centers.length - 1 && center > current.centers[to + 1]) to++;
    while (to > 0 && center < current.centers[to - 1]) to--;
    current.to = to;
    setDrag({ from: current.from, to, offset, size: current.size });
  };

  const finish = (save: boolean) => {
    const current = session.current;
    if (!current) return;
    cancelAnimationFrame(current.frame);
    session.current = null;
    setDrag(null);
    if (save && current.to !== current.from) onMove(items[current.from].id, current.to);
  };

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') finish(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => () => cancelAnimationFrame(session.current?.frame ?? 0), []);

  // Moving the element in the page takes the focus away from its handle.
  useEffect(() => {
    if (!refocus.current) return;
    const index = items.findIndex((item) => item.id === refocus.current);
    refocus.current = null;
    listRef.current?.children[index]?.querySelector<HTMLElement>('.drag-handle')?.focus();
  }, [items]);

  const start = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    const list = listRef.current;
    if (!list || event.button !== 0 || session.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const top = list.getBoundingClientRect().top;
    const rects = Array.from(list.children, (child) => child.getBoundingClientRect());
    const gap = rects.length > 1 ? rects[1].top - rects[0].bottom : 0;
    session.current = {
      from: index,
      to: index,
      startY: event.clientY - top,
      clientY: event.clientY,
      centers: rects.map((rect) => rect.top - top + rect.height / 2),
      size: rects[index].height + gap,
      frame: 0,
    };
    const scroll = () => {
      const current = session.current;
      if (!current) return;
      const step = current.clientY < EDGE ? -SCROLL_STEP : current.clientY > window.innerHeight - EDGE ? SCROLL_STEP : 0;
      if (step && current.clientY - list.getBoundingClientRect().top !== current.startY) {
        const before = window.scrollY;
        window.scrollBy({ top: step, behavior: 'instant' });
        if (window.scrollY !== before) update();
      }
      current.frame = requestAnimationFrame(scroll);
    };
    session.current.frame = requestAnimationFrame(scroll);
    update();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, item: T, index: number) => {
    const target = event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : -1;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (target < 0 || target >= items.length || session.current) return;
    refocus.current = item.id;
    onMove(item.id, target);
  };

  const shiftOf = (index: number) => {
    if (!drag) return 0;
    if (index === drag.from) return drag.offset;
    if (index > drag.from && index <= drag.to) return -drag.size;
    if (index < drag.from && index >= drag.to) return drag.size;
    return 0;
  };

  return (
    <div ref={listRef} className={`${className ?? ''} ${dragging ? 'sorting' : ''}`}>
      {items.map((item, index) => {
        const shift = shiftOf(index);
        return (
          <div
            key={item.id}
            className={`${itemClassName(item)} ${drag?.from === index ? 'dragged' : ''}`}
            style={shift ? { transform: `translateY(${shift}px)` } : undefined}
          >
            {children(item)}
            {items.length > 1 && (
              <button
                type="button"
                className="drag-handle"
                aria-label={handleLabel(item)}
                title={handleLabel(item)}
                onPointerDown={(event) => start(event, index)}
                onPointerMove={(event) => {
                  if (!session.current) return;
                  session.current.clientY = event.clientY;
                  update();
                }}
                onPointerUp={() => finish(true)}
                onPointerCancel={() => finish(false)}
                onLostPointerCapture={() => finish(false)}
                onKeyDown={(event) => onKeyDown(event, item, index)}
              >
                <Icon name="grip" size={20} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
