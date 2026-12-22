import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'recognition.open': 'Tachar con una foto',
} as const satisfies Translation<typeof english>;
