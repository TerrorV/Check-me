import { useId, useState, type ReactNode } from 'react';
import Button from '@mui/material/Button';
import ExpandLessRounded from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';

interface DisclosureProps {
  readonly label: string;
  /** Whether it is open at first. */
  readonly open: boolean;
  readonly children: ReactNode;
}

/** What few people need, behind a button. It stays there while it is closed, with what was typed into it. */
export function Disclosure({ label, open, children }: DisclosureProps) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(open);
  return (
    <div>
      <Button
        aria-expanded={isOpen}
        aria-controls={id}
        endIcon={isOpen ? <ExpandLessRounded /> : <ExpandMoreRounded />}
        sx={{ textTransform: 'none', textAlign: 'start' }}
        onClick={() => setIsOpen(!isOpen)}
      >
        {label}
      </Button>
      <div id={id} hidden={!isOpen}>
        {children}
      </div>
    </div>
  );
}
