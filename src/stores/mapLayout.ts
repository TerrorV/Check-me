// How a store's map is laid out on the screen, for the editor and for shopping: a grid that is as wide as the page allows.
import { useEffect, useState, type RefObject } from 'react';
import type { MapBox, StoreMap } from './storeMap';

/** A cell is at most this wide, so that a small map does not fill a large screen. */
const maxCell = 40;
/** What a finger needs; small boxes react this far around them. */
const touchSize = 32;

/** How wide a cell of the grid in this element is, in pixels; 0 until that is measured. */
export function useCellSize(gridRef: RefObject<HTMLElement | null>, { columns }: StoreMap): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const grid = gridRef.current;
    if (grid === null) {
      return;
    }
    const observer = new ResizeObserver(() => setWidth(grid.clientWidth));
    observer.observe(grid);
    return () => observer.disconnect();
  }, [gridRef]);
  return width / columns;
}

export const percent = (cells: number, of: number): string => `${(cells / of) * 100}%`;

/** The grid with its lines, which take the text colour of the element. */
export const gridSx = ({ columns, rows }: StoreMap) => ({
  position: 'relative',
  width: '100%',
  maxWidth: columns * maxCell,
  aspectRatio: `${columns} / ${rows}`,
  color: 'divider',
  backgroundImage: 'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
  backgroundSize: `${percent(1, columns)} ${percent(1, rows)}`,
  boxShadow: 'inset -1px -1px currentColor',
});

/** Where a box is on the grid. */
export const boxStyle = ({ columns, rows }: StoreMap, { x, y, width, height }: MapBox) => ({
  left: percent(x, columns),
  top: percent(y, rows),
  width: percent(width, columns),
  height: percent(height, rows),
});

/** What the boxes of both maps have in common; the text size is the one `labelFits` counts with. */
export const boxSx = {
  position: 'absolute',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  m: 0,
  p: 0,
  borderRadius: 1,
  font: 'inherit',
  fontSize: 12,
  lineHeight: '15px',
  // Below the sticky app bar when the focus scrolls it into view.
  scrollMargin: '80px',
  '&:focus-visible': { outline: '3px solid', outlineColor: 'text.primary', outlineOffset: '1px' },
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: `min(0px, calc((100% - ${touchSize}px) / 2))`,
  },
} as const;
