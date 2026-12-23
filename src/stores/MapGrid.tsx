import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import { labelFits } from './labelFits';
import { moveBox, resizeBox, sameBox, type MapBox, type StoreMap } from './storeMap';

/** Something on the map: a section, or the entrance. */
export interface MapItem {
  readonly id: string;
  readonly name: string;
  readonly box: MapBox;
  /** What stands in the box when its name does not fit. */
  readonly mark: ReactNode;
  /** For screen readers: what it is and where. */
  readonly label: string;
  readonly fixedSize?: boolean;
  readonly overlaps?: boolean;
}

interface Drag {
  readonly id: string;
  readonly resize: boolean;
  /** Where the pointer went down on the page, and the size of a cell, in pixels. */
  readonly startX: number;
  readonly startY: number;
  readonly cell: number;
  /** How far the pointer is from there, in cells. */
  readonly right: number;
  readonly down: number;
}

/** A cell is at most this wide, so that a small map does not fill a large screen. */
const maxCell = 40;
/** What a finger needs; small boxes react this far around them. */
const touchSize = 32;
/** The handle reacts this far outside the corner of its box; the page has as much room beside the map. */
const handleOutside = 22;
const handleRadius = 8;

const arrows: Readonly<Record<string, readonly [right: number, down: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

interface MapGridProps {
  readonly map: StoreMap;
  readonly items: readonly MapItem[];
  readonly label: string;
  /** ID of the element that explains the keys. */
  readonly describedBy: string;
  readonly selectedId: string | null;
  readonly onSelect: (id: string | null) => void;
  readonly onChange: (item: MapItem, box: MapBox) => void;
}

/**
 * The map as a grid of cells. The mouse drags any box. A finger drags the selected one only: on the others it scrolls
 * the page, which would else move things by accident. The arrow keys move the box that has the focus, with Shift they
 * resize it.
 */
export function MapGrid({ map, items, label, describedBy, selectedId, onSelect, onChange }: MapGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const cell = width / map.columns;

  useEffect(() => {
    const grid = gridRef.current;
    if (grid === null) {
      return;
    }
    const observer = new ResizeObserver(() => setWidth(grid.clientWidth));
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  const dragged = (item: MapItem, by: Drag | null): MapBox =>
    by?.id !== item.id ? item.box : (by.resize ? resizeBox : moveBox)(map, item.box, by.right, by.down);
  const change = (item: MapItem, box: MapBox): void => {
    if (!sameBox(item.box, box)) {
      onChange(item, box);
    }
  };

  const dragProps = (item: MapItem, resize: boolean) => {
    const at = (current: Drag, event: PointerEvent): Drag => ({
      ...current,
      right: Math.round((event.pageX - current.startX) / current.cell),
      down: Math.round((event.pageY - current.startY) / current.cell),
    });
    return {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        const grid = gridRef.current;
        if (grid === null || event.button !== 0 || !event.isPrimary || (event.pointerType !== 'mouse' && item.id !== selectedId)) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        onSelect(item.id);
        const size = grid.getBoundingClientRect().width / map.columns;
        setDrag({ id: item.id, resize, startX: event.pageX, startY: event.pageY, cell: size, right: 0, down: 0 });
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => setDrag((current) => current && at(current, event)),
      onPointerUp: (event: PointerEvent<HTMLElement>) => {
        setDrag(null);
        if (drag !== null) {
          change(item, dragged(item, at(drag, event)));
        }
      },
      onPointerCancel: () => setDrag(null),
    };
  };

  const onKeyDown = (event: KeyboardEvent, item: MapItem): void => {
    const step = arrows[event.key];
    if (step === undefined || event.ctrlKey || event.altKey || event.metaKey) {
      return;
    }
    event.preventDefault(); // the page would scroll
    if (!event.shiftKey) {
      change(item, moveBox(map, item.box, ...step));
    } else if (item.fixedSize !== true) {
      change(item, resizeBox(map, item.box, ...step));
    }
  };

  const percent = (cells: number, of: number): string => `${(cells / of) * 100}%`;

  return (
    <Box
      ref={gridRef}
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      data-testid="map-grid"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onSelect(null);
        }
      }}
      sx={{
        position: 'relative',
        width: '100%',
        maxWidth: map.columns * maxCell,
        aspectRatio: `${map.columns} / ${map.rows}`,
        // The lines, in the text colour of this element.
        color: 'divider',
        backgroundImage: 'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
        backgroundSize: `${percent(1, map.columns)} ${percent(1, map.rows)}`,
        boxShadow: 'inset -1px -1px currentColor',
      }}
    >
      {items.map((item) => {
        const box = dragged(item, drag);
        const selected = item.id === selectedId;
        const nameFits = labelFits(item.name, box.width * cell, box.height * cell);
        return (
          <Box
            key={item.id}
            component="button"
            type="button"
            data-map-item={item.id}
            aria-label={item.label}
            aria-pressed={selected}
            {...dragProps(item, false)}
            onClick={() => onSelect(item.id)}
            onFocus={() => onSelect(item.id)}
            onKeyDown={(event: KeyboardEvent) => onKeyDown(event, item)}
            style={{
              left: percent(box.x, map.columns),
              top: percent(box.y, map.rows),
              width: percent(box.width, map.columns),
              height: percent(box.height, map.rows),
            }}
            sx={{
              position: 'absolute',
              zIndex: selected ? 2 : item.fixedSize === true ? 1 : 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              m: 0,
              p: 0,
              border: '2px solid',
              borderStyle: item.overlaps === true ? 'dashed' : 'solid',
              borderColor: item.overlaps === true ? 'error.main' : 'primary.main',
              borderRadius: 1,
              bgcolor: selected ? 'primary.main' : 'background.paper',
              color: selected ? 'primary.contrastText' : 'text.primary',
              font: 'inherit',
              fontSize: 12,
              lineHeight: '15px',
              cursor: 'grab',
              userSelect: 'none',
              WebkitTouchCallout: 'none',
              // Else a finger on the selected box would scroll the page.
              touchAction: selected ? 'none' : 'manipulation',
              // Below the sticky app bar when the focus scrolls it into view.
              scrollMargin: '80px',
              '&:focus-visible': { outline: '3px solid', outlineColor: 'text.primary', outlineOffset: '1px' },
              '&::before': {
                content: '""',
                position: 'absolute',
                inset: `min(0px, calc((100% - ${touchSize}px) / 2))`,
              },
            }}
          >
            {/* On a ground of its own, as it is larger than the smallest boxes. */}
            <Box
              component="span"
              sx={{ display: 'flex', px: '1px', borderRadius: 1, bgcolor: 'inherit', '& svg': { fontSize: cell < 28 ? 16 : 24 } }}
            >
              {item.mark}
            </Box>
            {nameFits && <Box component="span" sx={{ maxWidth: '100%', overflowWrap: 'break-word' }}>{item.name}</Box>}
          </Box>
        );
      })}
      {items
        .filter((item) => item.id === selectedId && item.fixedSize !== true)
        .map((item) => {
          const box = dragged(item, drag);
          const side = Math.min(box.width, box.height) * cell;
          // Mostly outside the box, and wholly beside a small one, which could not be seen and dragged else.
          const inside = Math.min(10, side / 4);
          const circleAt = inside - (side < 24 ? 0 : handleRadius);
          return (
            <Box
              key={item.id}
              aria-hidden
              data-testid="resize-handle"
              {...dragProps(item, true)}
              style={{ left: percent(box.x + box.width, map.columns), top: percent(box.y + box.height, map.rows) }}
              sx={{
                position: 'absolute',
                zIndex: 3,
                width: inside + handleOutside,
                height: inside + handleOutside,
                m: `${-inside}px 0 0 ${-inside}px`,
                cursor: 'nwse-resize',
                touchAction: 'none',
                '&::before': {
                  content: '""',
                  position: 'absolute',
                  left: circleAt,
                  top: circleAt,
                  width: 2 * handleRadius,
                  height: 2 * handleRadius,
                  boxSizing: 'border-box',
                  borderRadius: '50%',
                  bgcolor: 'background.paper',
                  border: '3px solid',
                  borderColor: 'text.primary',
                },
              }}
            />
          );
        })}
    </Box>
  );
}
