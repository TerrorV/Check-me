// How a section looks on the map of the aisles, in the editor and while shopping.
/** What the shelves of both maps of the aisles have in common. */
export const shelfSx = {
  position: 'relative',
  flexGrow: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  m: 0,
  p: '3px',
  border: '1px solid',
  borderRadius: 1,
  font: 'inherit',
  fontSize: 12,
  lineHeight: '15px',
  textAlign: 'center',
} as const;
/** A name on a shelf: a word that is wider than that is broken. */
export const shelfNameSx = { maxWidth: '100%', overflowWrap: 'anywhere', hyphens: 'auto' } as const;
