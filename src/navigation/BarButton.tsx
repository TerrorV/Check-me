import type { ReactElement } from 'react';
import Button from '@mui/material/Button';

interface BarButtonProps {
  readonly label: string;
  readonly icon: ReactElement;
  /** Where it leads; without it, `onClick` says what it does. */
  readonly href?: string;
  readonly onClick?: () => void;
}

/** A button of the bar at the top, with its word: under the icon on a phone, beside it on a wider screen. */
export function BarButton({ label, icon, href, onClick }: BarButtonProps) {
  return (
    <Button
      color="inherit"
      href={href}
      onClick={onClick}
      sx={{
        flexShrink: 0,
        flexDirection: { xs: 'column', sm: 'row' },
        gap: { xs: 0.25, sm: 1 },
        minWidth: 0,
        maxWidth: { xs: 80, sm: 'none' },
        px: { xs: 0.75, sm: 1 },
        py: 0.5,
        fontSize: { xs: '0.75rem', sm: '0.875rem' },
        lineHeight: 1.15,
        textTransform: 'none',
        textAlign: 'center',
      }}
    >
      {icon}
      <span>{label}</span>
    </Button>
  );
}
