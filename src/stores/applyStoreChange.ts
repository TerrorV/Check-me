import { normalizeName, sameName } from '../store/applyOp';
import { maxNameLength } from '../store/types';
import { cellBox, isOnMap, sameBox, sameMap } from './storeMap';
import {
  maxPlacements,
  maxSectionNameLength,
  maxSections,
  maxStoreNameLength,
  type Placement,
  type Section,
  type StoreChange,
  type StoreChangeResult,
  type StoreContent,
  type StoreRejectReason,
} from './types';

interface Applied {
  /** The same object when nothing changed. */
  readonly store: StoreContent;
  readonly result: StoreChangeResult;
}

const withoutBox = ({ id, name, aisle }: Section): Section => ({ id, name, ...(aisle !== undefined && { aisle }) });

/** Applies one change the way the server does (stores-v2.md rules 2, 3, 4, 7, 8 and 9), so the screen shows what the server will end up with. */
export function applyStoreChange(store: StoreContent, change: StoreChange): Applied {
  const applied = (part: Partial<StoreContent>): Applied => ({ store: { ...store, ...part }, result: { status: 'applied' } });
  const noop: Applied = { store, result: { status: 'noop' } };
  const rejected = (reason: StoreRejectReason): Applied => ({ store, result: { status: 'rejected', reason } });
  const { sections } = store;
  const nameTaken = (name: string, exceptId: string): boolean =>
    sections.some((section) => section.id !== exceptId && sameName(section.name, name));

  if (change.type === 'renameStore') {
    const name = normalizeName(change.name);
    if (name === '' || name.length > maxStoreNameLength) {
      return rejected('invalid_name');
    }
    return name === store.name ? noop : applied({ name });
  }

  if (change.type === 'setMap') {
    const { map } = change;
    if (map === undefined) {
      // Only a store with a map has boxes.
      return store.map === undefined
        ? noop
        : applied({ map, sections: sections.map(withoutBox) });
    }
    const drawn = [...sections.map((x) => x.box), map.entrance && cellBox(map.entrance)];
    if (drawn.some((box) => box !== undefined && !isOnMap(map, box))) {
      return rejected('out_of_bounds');
    }
    return sameMap(store.map, map) ? noop : applied({ map });
  }

  const from = sections.findIndex((section) => section.id === change.sectionId);
  if (change.type === 'addSection') {
    const name = normalizeName(change.name);
    if (name === '' || name.length > maxSectionNameLength) {
      return rejected('invalid_name');
    }
    if (from >= 0) {
      return noop;
    }
    if (nameTaken(name, change.sectionId)) {
      return rejected('name_taken');
    }
    if (sections.length >= maxSections) {
      return rejected('store_full');
    }
    return applied({ sections: [...sections, { id: change.sectionId, name }] });
  }

  if (from < 0) {
    return rejected('not_found');
  }
  const section = sections[from];
  const others = sections.filter((x) => x !== section);
  switch (change.type) {
    case 'renameSection': {
      const name = normalizeName(change.name);
      if (name === '' || name.length > maxSectionNameLength) {
        return rejected('invalid_name');
      }
      if (nameTaken(name, section.id)) {
        return rejected('name_taken');
      }
      const renamed: Section = { ...section, name };
      return name === section.name ? noop : applied({ sections: sections.map((x) => (x === section ? renamed : x)) });
    }
    case 'moveSection': {
      const { beforeSectionId } = change;
      if (beforeSectionId === section.id) {
        return noop;
      }
      const to = beforeSectionId === undefined ? others.length : others.findIndex((x) => x.id === beforeSectionId);
      if (to < 0) {
        return rejected('not_found');
      }
      return to === from ? noop : applied({ sections: [...others.slice(0, to), section, ...others.slice(to)] });
    }
    case 'removeSection':
      return applied({ sections: others, placements: store.placements.filter((x) => x.sectionId !== section.id) });
    case 'place': {
      const name = normalizeName(change.name);
      if (name === '' || name.length > maxNameLength) {
        return rejected('invalid_name');
      }
      const { placements } = store;
      const existing = placements.find((x) => sameName(x.name, name));
      if (existing === undefined && placements.length >= maxPlacements) {
        return rejected('store_full');
      }
      const barcode = change.barcode ?? existing?.barcode;
      if (existing?.name === name && existing.barcode === barcode && existing.sectionId === section.id) {
        return noop;
      }
      const placement: Placement = { name, ...(barcode !== undefined && { barcode }), sectionId: section.id };
      const rest = placements
        .filter((x) => x !== existing)
        // A barcode belongs to one placement at most; the other one stays where it is.
        .map((x): Placement => (barcode !== undefined && x.barcode === barcode ? { name: x.name, sectionId: x.sectionId } : x));
      return applied({ placements: [...rest, placement] });
    }
    case 'setBox': {
      const { box } = change;
      if (box !== undefined && store.map === undefined) {
        return rejected('no_map');
      }
      if (box !== undefined && store.map !== undefined && !isOnMap(store.map, box)) {
        return rejected('out_of_bounds');
      }
      const drawn: Section = { ...withoutBox(section), ...(box !== undefined && { box }) };
      return sameBox(section.box, box) ? noop : applied({ sections: sections.map((x) => (x === section ? drawn : x)) });
    }
    case 'setAisle': {
      const { aisle } = change;
      const { id, name, box } = section;
      const moved: Section = { id, name, ...(box !== undefined && { box }), ...(aisle !== undefined && { aisle }) };
      return aisle === section.aisle ? noop : applied({ sections: sections.map((x) => (x === section ? moved : x)) });
    }
  }
}
