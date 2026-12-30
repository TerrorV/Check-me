import { useId, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { Theme } from '@mui/material/styles';
import { useTexts } from '../i18n/context';
import type { PeriodLength } from './client';
import type { Amounts } from './trends';

/** A column of the table. */
export interface ChartColumn {
  readonly label: string;
  readonly text: (index: number) => string;
}

/** Bars over time, with a scale of their own. */
export interface ChartRow {
  readonly key: string;
  /** Null when there is only one, which the heading names. */
  readonly label: string | null;
  /** On top of each other; the second one is what failed, or what it cost. */
  readonly bars: readonly Amounts[];
  /** The amounts of one period, for the eye. */
  readonly text: (index: number) => string;
  readonly columns: readonly ChartColumn[];
}

interface TrendChartProps {
  readonly titleId: string;
  /** The first day of each period. */
  readonly starts: readonly string[];
  readonly by: PeriodLength;
  readonly rows: readonly ChartRow[];
  /** What a period is called. */
  readonly periodText: (index: number) => string;
  /** The heading of the periods in the table. */
  readonly periodLabel: string;
  /** The period whose amounts show at first. */
  readonly first: number;
  /** The last period is not over: its bar is pale. */
  readonly isLastOpen: boolean;
  /** The highest amount, over the bars. */
  readonly highest?: string;
}

/** Blue and orange, which colour-blind people can tell apart; checked against the light and the dark background. */
const colours = (theme: Theme) => ({
  '--chart-first': '#257de0',
  '--chart-second': '#c2410c',
  '--chart-selected': 'rgba(0, 0, 0, 0.09)',
  ...theme.applyStyles('dark', { '--chart-first': '#338ced', '--chart-second': '#e76624', '--chart-selected': 'rgba(255, 255, 255, 0.16)' }),
});

/** A sample of the colour and pattern of the bars, for a legend. */
export function ChartKey({ kind }: { readonly kind: 'first' | 'second' }) {
  const pattern = useId();
  return (
    <Box component="svg" aria-hidden width={14} height={14} sx={[colours, { flexShrink: 0 }]}>
      {kind === 'second' && <Stripes id={pattern} />}
      <rect width="100%" height="100%" rx={2} fill={kind === 'first' ? 'var(--chart-first)' : `url(#${pattern})`} />
    </Box>
  );
}

/** The second one is striped as well: nobody has to tell two colours apart. */
function Stripes({ id }: { readonly id: string }) {
  return (
    <defs>
      <pattern id={id} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={5} height={5} fill="var(--chart-second)" fillOpacity={0.45} />
        <rect width={3} height={5} fill="var(--chart-second)" />
      </pattern>
    </defs>
  );
}

/** For screen readers only. */
const hidden = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' } as const;

const percent = (share: number): string => `${share * 100}%`;

interface BarsProps {
  readonly bars: readonly Amounts[];
  readonly height: number;
  readonly selected: number;
  readonly isLastOpen: boolean;
  readonly onSelect: (index: number) => void;
}

function Bars({ bars, height, selected, isLastOpen, onSelect }: BarsProps) {
  const pattern = useId();
  const count = bars[0].length;
  const highest = Math.max(...bars[0].map((_, i) => bars.reduce((total, amounts) => total + amounts[i], 0)));
  // A few bars are not as wide as their share of the screen, or they would be blocks.
  const width = count > 8 ? 0.76 : 0.4;

  const select = (event: MouseEvent<SVGSVGElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) {
      onSelect(Math.min(count - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * count))));
    }
  };

  return (
    <Box
      component="svg"
      width="100%"
      height={height}
      onClick={select}
      onPointerMove={select}
      sx={{ display: 'block', touchAction: 'pan-y', borderBottom: 1, borderColor: 'text.disabled' }}
    >
      {bars.length > 1 && <Stripes id={pattern} />}
      <rect x={percent(selected / count)} width={percent(1 / count)} height="100%" fill="var(--chart-selected)" />
      {bars[0].map((_, i) => {
        let bottom = height;
        return (
          <g key={i} opacity={isLastOpen && i === count - 1 ? 0.5 : 1}>
            {bars.map((amounts, part) => {
              if (amounts[i] <= 0) {
                return null;
              }
              // What is there can be seen, however little it is.
              const size = Math.max(2, (amounts[i] / highest) * (height - 4));
              bottom -= size;
              return (
                <rect
                  key={part}
                  data-bar={i}
                  x={percent((i + (1 - width) / 2) / count)}
                  width={percent(width / count)}
                  y={bottom}
                  // A gap between the two.
                  height={part > 0 && size > 4 ? size - 2 : size}
                  rx={1.5}
                  fill={part === 0 ? 'var(--chart-first)' : `url(#${pattern})`}
                />
              );
            })}
          </g>
        );
      })}
    </Box>
  );
}

/** Where a name fits under the bars: of the days or months themselves when there are few, else of each new month. */
function axisNames(starts: readonly string[], by: PeriodLength, language: string): { index: number; name: string }[] {
  const count = starts.length;
  const date = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language, { ...options, timeZone: 'UTC' });
  const inDays = by === 'week' && count <= 10;
  // The first letters of the month: "short" is a number in Bulgarian.
  const day = date({ day: 'numeric', month: 'short' });
  const month = date({ month: 'long' });
  const nameOf = (start: string): string => (inDays ? day.format(new Date(start)) : month.format(new Date(start)).slice(0, 3));
  const all = starts.flatMap((start, index) => (by === 'week' && !inDays && Number(start.slice(8)) > 7 ? [] : [{ index, name: nameOf(start) }]));
  const step = Math.ceil(all.length / (inDays ? 5 : 7));
  // The last one needs room to its right.
  return all.filter(({ index }, i) => i % step === 0 && (count <= 5 || index / count < 0.9));
}

/**
 * Bars over weeks or months, in one row or in several below each other. The amounts of one period stand beside them: a tap, the
 * mouse or the arrow keys choose which. Screen readers have a table as well.
 */
export function TrendChart({ titleId, starts, by, rows, periodText, periodLabel, first, isLastOpen, highest }: TrendChartProps): ReactNode {
  const { language } = useTexts();
  const [selected, setSelected] = useState(first);
  const last = starts.length - 1;

  const onKeyDown = (event: KeyboardEvent): void => {
    const to = { ArrowLeft: selected - 1, ArrowDown: selected - 1, ArrowRight: selected + 1, ArrowUp: selected + 1, Home: 0, End: last }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      setSelected(Math.min(last, Math.max(0, to)));
    }
  };

  const columns = rows.flatMap((row) => row.columns.map((column, i) => ({ ...column, key: `${row.key} ${i}` })));
  const amounts = rows.map((row) => (row.label === null ? row.text(selected) : `${row.label} ${row.text(selected)}`)).join('; ');
  const few = starts.length <= 5;
  return (
    <Box sx={[colours, { position: 'relative' }]}>
      <Box
        role="slider"
        tabIndex={0}
        aria-labelledby={titleId}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={selected}
        aria-valuetext={`${periodText(selected)}: ${amounts}`}
        onKeyDown={onKeyDown}
        sx={{ borderRadius: 1, cursor: 'pointer', '&:focus-visible': { outline: 2, outlineOffset: 4, outlineColor: 'primary.main' } }}
      >
        {/* Stays in sight under the bar of the app while a long chart is scrolled. */}
        <Typography variant="subtitle2" component="p" sx={{ position: 'sticky', top: { xs: 56, sm: 64 }, zIndex: 1, bgcolor: 'background.default' }}>
          {periodText(selected)}
        </Typography>
        {rows.map((row) => (
          <Box key={row.key} data-row={row.label ?? ''} sx={{ mt: row.label === null ? 0 : 1 }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, justifyContent: 'space-between' }}>
              {row.label !== null && (
                <Typography variant="body2" sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>
                  {row.label}
                </Typography>
              )}
              <Typography variant="body2" sx={{ ml: row.label === null ? 0 : 'auto', fontWeight: 'fontWeightMedium' }}>
                {row.text(selected)}
              </Typography>
            </Box>
            {highest !== undefined && (
              <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1, borderBottom: 1, borderColor: 'divider' }}>
                {highest}
              </Typography>
            )}
            <Bars bars={row.bars} height={row.label === null ? 120 : 36} selected={selected} isLastOpen={isLastOpen} onSelect={setSelected} />
          </Box>
        ))}
        <Box sx={{ position: 'relative', height: '1.5rem' }}>
          {axisNames(starts, by, language).map(({ index, name }) => (
            <Typography
              key={index}
              variant="caption"
              color="text.secondary"
              sx={{
                position: 'absolute',
                left: percent(index / starts.length),
                whiteSpace: 'nowrap',
                ...(few && { width: percent(1 / starts.length), textAlign: 'center' }),
              }}
            >
              {name}
            </Typography>
          ))}
        </Box>
      </Box>
      <Box sx={hidden}>
        <table aria-labelledby={titleId}>
          <thead>
            <tr>
              <th scope="col">{periodLabel}</th>
              {columns.map(({ key, label }) => (
                <th key={key} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {starts.map((start, i) => (
              <tr key={start}>
                <th scope="row">{periodText(i)}</th>
                {columns.map(({ key, text }) => (
                  <td key={key}>{text(i)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Box>
    </Box>
  );
}
