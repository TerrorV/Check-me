import { useMemo } from 'react';
import { encode } from 'uqr';

/** Light modules around the code; readers need four of them (ISO/IEC 18004) to find it on a dark page. */
const quietZone = 4;

/** The dark modules as one SVG path in module units, a rectangle for each run in a row. */
function darkModules(rows: readonly (readonly boolean[])[]): string {
  let path = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      const start = x;
      while (row[x]) {
        x += 1;
      }
      if (x > start) {
        path += `M${start} ${y}h${x - start}v1h${start - x}z`;
      }
    }
  });
  return path;
}

interface QrCodeProps {
  /** What a reader gets: exactly this text. */
  readonly text: string;
  /** Says to screen readers what the code holds. */
  readonly label: string;
}

/**
 * A QR code, drawn here in the browser: the text, which may be a secret link, is sent nowhere. Black on white in every
 * theme, because many readers cannot read light modules on a dark field.
 */
export function QrCode({ text, label }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const code = encode(text, { ecc: 'M', border: quietZone });
    return { size: code.size, path: darkModules(code.data) };
  }, [text]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      style={{ display: 'block', width: '100%', maxWidth: 280, margin: '0 auto' }}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
