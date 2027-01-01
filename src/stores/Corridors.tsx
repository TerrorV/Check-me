import { useEffect, useId, useRef, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import { AisleSign } from './AisleSign';
import { drawnIndex, goesUp, type Corridor, type CorridorWay } from './aisles';
import type { Section } from './types';

/** How wide the corridor itself is, beside its shelves. */
const lane = 16;
/** How thick the line of the way is. */
const line = 4;
const near = (lane - line) / 2;
/** Narrower than this a name has no room, and the map scrolls to the side instead. */
const minWidth = 84;

const lineSx = { position: 'absolute', bgcolor: 'text.primary' } as const;
const floorSx = { position: 'relative', flexShrink: 0, bgcolor: 'action.selected' } as const;

/** The way across at the top or the bottom of a corridor, and its corner into the corridor. */
function Across({ end, left, right, into }: { readonly end: 'top' | 'bottom'; readonly left: boolean; readonly right: boolean; readonly into: boolean }) {
  // The parts do not overlap: the text colour lets what is under it through.
  const corner = left || right ? near + line : near;
  return (
    <Box aria-hidden sx={{ ...floorSx, height: lane }}>
      {left && <Box sx={{ ...lineSx, top: near, height: line, left: 0, width: near + line }} />}
      {right && <Box sx={{ ...lineSx, top: near, height: line, left: left ? near + line : near, right: 0 }} />}
      {into && <Box sx={{ ...lineSx, left: near, width: line, ...(end === 'top' ? { top: corner, bottom: 0 } : { top: 0, bottom: corner }) }} />}
    </Box>
  );
}

/** The corridor beside one section. */
function Lane({ upper, lower }: { readonly upper: boolean; readonly lower: boolean }) {
  return (
    <Box aria-hidden data-way={upper || lower ? '' : undefined} sx={{ ...floorSx, width: lane }}>
      {upper && <Box sx={{ ...lineSx, left: near, width: line, top: 0, height: '50%' }} />}
      {lower && <Box sx={{ ...lineSx, left: near, width: line, top: '50%', bottom: 0 }} />}
    </Box>
  );
}

const noWay = { left: false, right: false };

interface CorridorsProps {
  readonly label: string;
  readonly corridors: readonly Corridor[];
  /** The way to the next section, as `wayTo` gives it. */
  readonly way?: ReadonlyMap<number, CorridorWay>;
  /** The aisle that matters now: it is scrolled into view. */
  readonly current: number | undefined;
  /** With it the number of an aisle is a button, and the current one is marked. */
  readonly onPick?: (aisle: number) => void;
  /** What is drawn for a section, which is the `index`th one meets in its aisle, from 0. */
  readonly drawSection: (section: Section, index: number) => ReactNode;
}

/**
 * The aisles of a store side by side, each a corridor with its sections along it. Nobody has to draw it. For a screen
 * reader each aisle is a list in the order one meets its sections, which is also the order of the keyboard.
 */
export function Corridors({ label, corridors, way, current, onPick, drawSection }: CorridorsProps) {
  const id = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = frameRef.current;
    const column = currentRef.current;
    if (frame !== null && column !== null) {
      // Not `scrollIntoView`: the page itself stays where it is.
      frame.scrollLeft = column.offsetLeft - (frame.clientWidth - column.offsetWidth) / 2;
    }
  }, [current, corridors.length]);

  return (
    // The padding is room for the outlines of what has the focus or is next.
    <Box ref={frameRef} role="group" aria-label={label} sx={{ position: 'relative', overflowX: 'auto', py: 2, px: '4px', mx: '-4px' }}>
      <Box sx={{ display: 'flex' }}>
        {corridors.map((corridor) => {
          const { aisle, sections } = corridor;
          const up = goesUp(aisle);
          const { top = noWay, bottom = noWay, cells = [] } = way?.get(aisle) ?? {};
          const picked = onPick !== undefined && aisle === current;
          const sign = (
            <>
              <AisleSign aisle={aisle} />
              {up ? <ArrowUpwardRounded sx={{ fontSize: 16 }} /> : <ArrowDownwardRounded sx={{ fontSize: 16 }} />}
            </>
          );
          const headSx = { display: 'flex', alignItems: 'center', gap: '2px', height: 32, px: '2px', color: 'text.secondary' } as const;
          return (
            <Box
              key={aisle}
              ref={aisle === current ? currentRef : undefined}
              data-testid={`aisle-${aisle}`}
              sx={{
                position: 'relative',
                flex: `1 0 ${minWidth}px`,
                maxWidth: 200,
                display: 'flex',
                flexDirection: 'column',
                ...(picked && { boxShadow: (theme) => `inset 0 0 0 2px ${(theme.vars ?? theme).palette.primary.main}`, borderRadius: 1 }),
              }}
            >
              {onPick === undefined ? (
                <Box id={`${id}-${aisle}`} sx={headSx}>
                  {sign}
                </Box>
              ) : (
                <Box
                  component="button"
                  type="button"
                  id={`${id}-${aisle}`}
                  aria-pressed={picked}
                  onClick={() => onPick(aisle)}
                  sx={{
                    ...headSx,
                    border: 0,
                    bgcolor: 'transparent',
                    font: 'inherit',
                    cursor: 'pointer',
                    touchAction: 'manipulation',
                    scrollMargin: '80px',
                    // The whole corridor can be tapped.
                    '&::before': { content: '""', position: 'absolute', inset: 0, zIndex: 1 },
                    '&:focus-visible': { outline: 'none' },
                    '&:focus-visible::before': { outline: '3px solid', outlineColor: 'text.primary', borderRadius: 1 },
                  }}
                >
                  {sign}
                </Box>
              )}
              <Across end="top" {...top} into={cells[0]?.upper ?? false} />
              {sections.length === 0 ? (
                <Box sx={{ flexGrow: 1, display: 'flex', minHeight: 56 }}>
                  <Lane upper={cells[0]?.upper ?? false} lower={cells[0]?.lower ?? false} />
                </Box>
              ) : (
                <Box
                  component="ol"
                  // Safari takes a list without markers for no list.
                  role="list"
                  aria-labelledby={`${id}-${aisle}`}
                  sx={{ flexGrow: 1, display: 'flex', flexDirection: up ? 'column-reverse' : 'column', listStyle: 'none', m: 0, p: 0 }}
                >
                  {sections.map((section, i) => {
                    const cell = cells[drawnIndex(corridor, i)];
                    return (
                      <Box component="li" key={section.id} sx={{ flexGrow: 1, display: 'flex', minHeight: 56 }}>
                        <Lane upper={cell?.upper ?? false} lower={cell?.lower ?? false} />
                        <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex', py: '2px', pl: '2px', pr: '6px' }}>{drawSection(section, i)}</Box>
                      </Box>
                    );
                  })}
                </Box>
              )}
              <Across end="bottom" {...bottom} into={cells.at(-1)?.lower ?? false} />
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
