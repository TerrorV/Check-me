import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'inventory.open': 'Наличности',
  'inventory.opening': 'Наличностите се отварят',
} as const satisfies Translation<typeof english>;
