import { normalizeName, sameName } from '../store/applyOp';
import {
  maxSectionNameLength,
  maxSections,
  maxStoreNameLength,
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

/** Applies one change the way the server does (stores-v2.md rules 2, 3 and 8), so the screen shows what the server will end up with. */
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
  }
}
