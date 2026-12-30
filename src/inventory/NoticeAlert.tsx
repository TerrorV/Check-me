import { useEffect, useRef } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';

/** What the last tap did, with a way on or back. */
export interface Notice {
  readonly severity?: 'success' | 'error';
  readonly text: string;
  readonly action?: { readonly label: string; readonly href: string } | { readonly label: string; readonly onClick: () => void };
}

interface NoticeAlertProps {
  readonly notice: Notice;
  readonly onClose: () => void;
}

/** Takes the focus: the button that had it goes with its row. */
export function NoticeAlert({ notice, onClose }: NoticeAlertProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), [notice]);
  const { severity = 'success', text, action } = notice;
  return (
    <Alert
      ref={ref}
      tabIndex={-1}
      severity={severity}
      role={severity === 'error' ? 'alert' : 'status'}
      sx={{ flexWrap: 'wrap', overflowWrap: 'anywhere', '& .MuiAlert-message': { flex: '1 1 10rem', minWidth: 0 } }}
      {...(action === undefined
        ? { onClose }
        : {
            action:
              'href' in action ? (
                <Button color="inherit" size="small" href={action.href}>
                  {action.label}
                </Button>
              ) : (
                <Button color="inherit" size="small" onClick={action.onClick}>
                  {action.label}
                </Button>
              ),
          })}
    >
      {text}
    </Alert>
  );
}
