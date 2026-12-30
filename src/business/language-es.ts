// A chunk of its own (texts.ts).
import { esES } from '@mui/material/locale';
import { texts as business } from '../i18n/business/es';
import { texts as shared } from '../i18n/shared/es';
import { packOf } from './pack';

export const pack = packOf({ ...shared, ...business }, esES);
