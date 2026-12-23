/** Of the 12 px letters on the map, on average and with some room to spare. */
const letterWidth = 7.5;
const lineHeight = 15;
/** The border, and the line with the section's number. */
const taken = { width: 6, height: 4 + lineHeight };

/** Whether a name fits in a box of so many pixels, under the number and without breaking a word. */
export function labelFits(name: string, width: number, height: number): boolean {
  const perLine = Math.floor((width - taken.width) / letterWidth);
  const maxLines = Math.floor((height - taken.height) / lineHeight);
  let lines = 1;
  let used = 0;
  for (const word of name.split(/\s+/)) {
    if (word.length > perLine) {
      return false;
    }
    if (used > 0 && used + 1 + word.length > perLine) {
      lines += 1;
      used = word.length;
    } else {
      used += (used > 0 ? 1 : 0) + word.length;
    }
  }
  return lines <= maxLines;
}
