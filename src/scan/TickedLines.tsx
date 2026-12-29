import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import { useTexts } from '../i18n/context';
import type { Scanned } from './useTicking';

interface TickedLinesProps {
  readonly scanned: readonly Scanned[];
  readonly maxHeight: string | number;
}

/** What was ticked off since the scanner was opened, each with "Undo". */
export function TickedLines({ scanned, maxHeight }: TickedLinesProps) {
  const { t } = useTexts();
  return (
    scanned.length > 0 && (
      <List dense aria-label={t('scan.ticked')} sx={{ width: '100%', maxHeight, overflowY: 'auto' }}>
        {scanned.map((line) => (
          // The button is not a `secondaryAction`: MUI keeps room for an icon there, and a word is wider.
          <ListItem key={line.key} sx={{ gap: 1 }}>
            <ListItemText primary={t('scan.tickedItem', { name: line.name })} sx={{ overflowWrap: 'anywhere' }} />
            <Button
              size="small"
              // On the dark picture of the camera the colour of the brand cannot be read.
              color="inherit"
              aria-label={t('scan.undoItem', { name: line.name })}
              onClick={() => void line.undo()}
              sx={{ flexShrink: 0, fontWeight: 700 }}
            >
              {t('scan.undo')}
            </Button>
          </ListItem>
        ))}
      </List>
    )
  );
}
