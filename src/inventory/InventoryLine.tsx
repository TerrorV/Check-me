import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { useTexts } from '../i18n/context';
import type { Notice } from './NoticeAlert';

/** What each line gets from the block it is in. */
export interface LineState {
  readonly isOpen: boolean;
  readonly onToggle: () => void;
  /** Shows above the block, also when the line goes. */
  readonly notify: (notice: Notice | null) => void;
}

interface InventoryLineProps extends Pick<LineState, 'isOpen' | 'onToggle'> {
  readonly id: string;
  readonly icon: ReactNode;
  readonly title: string;
  /** How many there are; left out where that says nothing. */
  readonly count?: number;
  readonly children: ReactNode;
}

/** One line of the block on the page with the lists: a tap opens what is behind it. */
export function InventoryLine({ id, icon, title, count, isOpen, onToggle, children }: InventoryLineProps) {
  const { formatNumber } = useTexts();
  return (
    <Box component="section" aria-labelledby={id} sx={{ '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Typography variant="subtitle1" component="h3">
        <ButtonBase
          aria-expanded={isOpen}
          onClick={onToggle}
          sx={{ font: 'inherit', width: '100%', minHeight: 48, px: 2, py: 0.5, gap: 1.5, justifyContent: 'flex-start', textAlign: 'start' }}
        >
          {icon}
          <Box component="span" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <span id={id}>{title}</span>
            {count !== undefined && ' '}
            {count !== undefined && (
              <Box component="span" sx={{ color: 'text.secondary' }}>
                {`· ${formatNumber(count)}`}
              </Box>
            )}
          </Box>
          {isOpen ? <ExpandLessRounded color="action" /> : <ExpandMoreRounded color="action" />}
        </ButtonBase>
      </Typography>
      {isOpen && children}
    </Box>
  );
}
