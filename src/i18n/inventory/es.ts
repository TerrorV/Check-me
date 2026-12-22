import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'inventory.open': 'Inventario',
  'inventory.opening': 'Abriendo el inventario',
} as const satisfies Translation<typeof english>;
