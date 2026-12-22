import type { Translation } from '../messages';
import type { texts as english } from './en';

export const texts = {
  'recognition.open': 'Отметни от снимка',
} as const satisfies Translation<typeof english>;
