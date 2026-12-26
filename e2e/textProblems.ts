/// <reference lib="dom" />
import type { Page } from '@playwright/test';

/** What is wrong with the texts on screen: cut off by a box around them, or over another text. */
export function textProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')].at(-1) ?? document.body;
    const texts: { text: string; parent: Element; boxes: DOMRect[] }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim() ?? '';
      const parent = walker.currentNode.parentElement;
      // The legend is MUI's invisible copy of the label, which makes the gap in the border. A closed <details> has boxes too.
      if (parent === null || !/[\p{L}\d]/u.test(text) || parent.closest('legend') !== null || !parent.checkVisibility()) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      texts.push({ text, parent, boxes: [...range.getClientRects()] });
    }

    const problems: string[] = [];
    for (const { text, parent, boxes } of texts) {
      for (let around: Element | null = parent; around !== null; around = around.parentElement) {
        const { left, right } = around.getBoundingClientRect();
        const clips = getComputedStyle(around).overflowX !== 'visible' || around === document.documentElement;
        if (clips && boxes.some((box) => box.left < left - 0.5 || box.right > right + 0.5)) {
          problems.push(`cut off: ${text}`);
          break;
        }
      }
    }
    texts.forEach((one, i) => {
      for (const other of texts.slice(i + 1)) {
        const over = one.boxes.some((a) =>
          other.boxes.some(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4, // line boxes may touch
          ),
        );
        if (over) {
          problems.push(`over each other: ${one.text} / ${other.text}`);
        }
      }
    });
    // The number has a fixed length and is compared with the product's. A name may be longer than any field and scrolls.
    for (const input of root.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]')) {
      if (input.scrollWidth > input.clientWidth) {
        problems.push(`cut off in its field: ${input.value}`);
      }
    }
    return problems;
  });
}
