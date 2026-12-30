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
      // What is there for screen readers only, such as the table of a chart, is in a box of a pixel.
      const isForReaders = parent?.clientWidth === 1 || parent?.closest('table')?.parentElement?.clientWidth === 1;
      if (parent === null || isForReaders || !/[\p{L}\d]/u.test(text) || parent.closest('legend') !== null || !parent.checkVisibility()) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      texts.push({ text, parent, boxes: [...range.getClientRects()] });
    }

    /** The bar at the bottom of a phone (CM-112): the page scrolls behind it. Dialogs and menus are above it. */
    const bar = root === document.body ? document.querySelector('nav') : null;
    /** The bar at the top stays there, and a page that is scrolled goes behind it. */
    const head = root === document.body && window.scrollY > 0 ? document.querySelector('header') : null;
    /** What stays at the bottom, above that bar, while the page goes behind it: the order at the counter (CM-136). */
    const panels = [...root.querySelectorAll('section')].filter((x) => getComputedStyle(x).position === 'sticky');
    /** The part of a text's box that is not scrolled out of sight. */
    const inSight = (box: DOMRect, parent: Element): { left: number; right: number; top: number; bottom: number } => {
      let { top, bottom } = box;
      if (head !== null && !head.contains(parent)) {
        top = Math.max(top, head.getBoundingClientRect().bottom);
      }
      if (bar !== null && !bar.contains(parent) && bar.clientWidth === document.documentElement.clientWidth) {
        bottom = Math.min(bottom, bar.getBoundingClientRect().top);
      }
      for (const panel of panels) {
        const over = panel.getBoundingClientRect();
        if (!panel.contains(parent) && box.left < over.right && box.right > over.left) {
          bottom = Math.min(bottom, over.top);
        }
      }
      for (let around: Element | null = parent; around !== null; around = around.parentElement) {
        if (['auto', 'scroll'].includes(getComputedStyle(around).overflowY)) {
          const frame = around.getBoundingClientRect();
          top = Math.max(top, frame.top);
          bottom = Math.min(bottom, frame.bottom);
        }
      }
      return { left: box.left, right: box.right, top, bottom };
    };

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
    const seen = texts.map(({ text, parent, boxes }) => ({ text, boxes: boxes.map((box) => inSight(box, parent)) }));
    seen.forEach((one, i) => {
      for (const other of seen.slice(i + 1)) {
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
