import { describe, expect, it } from 'vitest';
import { labelFits } from './labelFits';
import { freeBox, freeEntrance, moveBox, overlapping, resizeBox, type MapBox } from './storeMap';

const map = { columns: 10, rows: 12 };
const box = (x: number, y: number, width: number, height: number): MapBox => ({ x, y, width, height });

describe('moving and resizing', () => {
  it('stops at the edges of the map', () => {
    expect(moveBox(map, box(2, 2, 3, 2), 1, -1)).toEqual(box(3, 1, 3, 2));
    expect(moveBox(map, box(2, 2, 3, 2), 99, 99)).toEqual(box(7, 10, 3, 2));
    expect(moveBox(map, box(2, 2, 3, 2), -99, -99)).toEqual(box(0, 0, 3, 2));
    expect(resizeBox(map, box(2, 2, 3, 2), 99, 99)).toEqual(box(2, 2, 8, 10));
    expect(resizeBox(map, box(2, 2, 3, 2), -99, -99)).toEqual(box(2, 2, 1, 1));
  });
});

it('finds the boxes that lie over others; ones side by side do not', () => {
  const boxes = [box(0, 0, 2, 2), box(2, 0, 2, 2), box(3, 1, 1, 1), box(0, 2, 2, 1)].map((x, i) => ({ id: `s${i}`, box: x }));
  expect([...overlapping(boxes)]).toEqual(['s1', 's2']);
  expect([...overlapping([boxes[0], boxes[1], boxes[3]])]).toEqual([]);
});

describe('where something new goes', () => {
  it('is the first free spot, smaller when there is no other', () => {
    expect(freeBox(map, [])).toEqual(box(0, 0, 3, 2));
    expect(freeBox(map, [box(0, 0, 3, 2)])).toEqual(box(3, 0, 3, 2));
    expect(freeBox(map, [box(0, 0, 10, 11)])).toEqual(box(0, 11, 2, 1));
    expect(freeBox(map, [box(0, 0, 10, 12)])).toEqual(box(0, 0, 3, 2));
    expect(freeBox({ columns: 4, rows: 4 }, [box(0, 0, 4, 3)])).toEqual(box(0, 3, 1, 1));
  });

  it('is the bottom edge for the entrance', () => {
    expect(freeEntrance(map, [])).toEqual({ x: 5, y: 11 });
    expect(freeEntrance(map, [box(4, 10, 3, 2)])).toEqual({ x: 3, y: 11 });
    expect(freeEntrance(map, [box(0, 11, 10, 1)])).toEqual({ x: 5, y: 11 });
  });
});

it('shows a name only where its words fit under the number', () => {
  expect(labelFits('Fruit and vegetables', 96, 64)).toBe(true);
  expect(labelFits('Fruit and vegetables', 96, 48)).toBe(false); // two lines
  expect(labelFits('Fruit and vegetables', 64, 200)).toBe(false); // the last word
  expect(labelFits('Tea', 0, 0)).toBe(false);
});
