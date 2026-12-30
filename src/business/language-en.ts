// A chunk of its own (texts.ts).
import { enUS } from '@mui/material/locale';
import { texts as business } from '../i18n/business/en';
import { texts as shared } from '../i18n/shared/en';
import { packOf } from './pack';

export const pack = packOf({ ...shared, ...business }, enUS);
