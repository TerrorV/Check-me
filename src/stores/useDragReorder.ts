import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';

interface Row {
  readonly top: number;
  readonly height: number;
}

interface Drag {
  /** The rows when the drag began; when another device changes them meanwhile, the drag is off. */
  readonly ids: readonly string[];
  readonly rows: readonly Row[];
  readonly from: number;
  /** Where the row would land. */
  readonly to: number;
  /** How far from its place the row is drawn, in page pixels: scrolling counts too. */
  readonly offset: number;
  readonly startY: number;
  /** Let go: the row stays there until `ids` has the new order, which ends the drag. */
  readonly dropped?: true;
}

interface DragReorder {
  /** For the list element, whose children must be the rows, in the order of `ids`. */
  readonly listRef: RefObject<HTMLOListElement | null>;
  /** For the part of the row that is dragged. */
  readonly handleProps: (id: string) => {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerCancel: () => void;
  };
  readonly rowStyle: (id: string) => CSSProperties | undefined;
  readonly draggedId: string | null;
}

/** Closer to the top or bottom of the window than this, dragging scrolls the page. */
const scrollZone = 72;
const scrollStep = 8;

function moved(drag: Drag, pageY: number): Drag {
  const distance = pageY - drag.startY;
  const dragged = drag.rows[drag.from];
  const middle = dragged.top + dragged.height / 2 + distance;
  const to = drag.rows.filter((row, i) => i !== drag.from && row.top + row.height / 2 < middle).length;
  // Drawn inside the list only: below its end the row would make the page longer, and scrolling would never stop.
  const first = drag.rows[0];
  const last = drag.rows[drag.rows.length - 1];
  const highest = first.top - dragged.top;
  const lowest = last.top + last.height - dragged.top - dragged.height;
  return { ...drag, offset: Math.max(highest, Math.min(lowest, distance)), to };
}

/**
 * Reorders a list by dragging, with mouse, pen or finger. Keyboard users need buttons beside it.
 * @param onMove Puts row `id` before row `beforeId`, or at the end. Resolves once `ids` has the new order.
 */
export function useDragReorder(ids: readonly string[], onMove: (id: string, beforeId: string | undefined) => Promise<unknown>): DragReorder {
  const listRef = useRef<HTMLOListElement>(null);
  const pointerY = useRef(0);
  const [state, setDrag] = useState<Drag | null>(null);
  const drag = state !== null && state.ids.length === ids.length && state.ids.every((id, i) => id === ids[i]) ? state : null;
  const dragging = drag !== null && !drag.dropped;

  useEffect(() => {
    if (!dragging) {
      return;
    }
    let frame = 0;
    const scroll = (): void => {
      const y = pointerY.current;
      const step = y < scrollZone ? -scrollStep : y > window.innerHeight - scrollZone ? scrollStep : 0;
      if (step !== 0) {
        window.scrollBy(0, step);
        setDrag((current) => current && moved(current, y + window.scrollY));
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [dragging]);

  const handleProps = useCallback<DragReorder['handleProps']>(
    (id) => ({
      onPointerDown: (event) => {
        const list = listRef.current;
        if (list === null || event.button !== 0 || !event.isPrimary) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        pointerY.current = event.clientY;
        const rows = [...list.children].map((row): Row => {
          const { top, height } = row.getBoundingClientRect();
          return { top: top + window.scrollY, height };
        });
        const from = ids.indexOf(id);
        setDrag({ ids, rows, from, to: from, offset: 0, startY: event.clientY + window.scrollY });
      },
      onPointerMove: (event) => {
        pointerY.current = event.clientY;
        const pageY = event.clientY + window.scrollY;
        setDrag((current) => (current === null || current.dropped ? current : moved(current, pageY)));
      },
      onPointerUp: (event) => {
        if (drag?.dropped) {
          return;
        }
        const dropped = drag && { ...moved(drag, event.clientY + window.scrollY), dropped: true as const };
        if (dropped === null || dropped.to === dropped.from) {
          setDrag(null);
          return;
        }
        setDrag(dropped);
        void onMove(id, ids.filter((x) => x !== id)[dropped.to]).finally(() => setDrag((current) => (current === dropped ? null : current)));
      },
      onPointerCancel: () => setDrag(null),
    }),
    [ids, drag, onMove],
  );

  const rowStyle = (id: string): CSSProperties | undefined => {
    if (drag === null) {
      return undefined;
    }
    const index = ids.indexOf(id);
    if (index === drag.from) {
      return { transform: `translateY(${drag.offset}px)`, zIndex: 1 };
    }
    const { height } = drag.rows[drag.from];
    const shift = index > drag.from && index <= drag.to ? -height : index < drag.from && index >= drag.to ? height : 0;
    return { transform: `translateY(${shift}px)`, transition: 'transform 150ms' };
  };

  return { listRef, handleProps, rowStyle, draggedId: drag === null ? null : ids[drag.from] };
}
