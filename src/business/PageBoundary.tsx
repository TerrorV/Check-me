import { Component, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { useBusinessTexts } from './texts';

function NotLoaded() {
  const { t } = useBusinessTexts();
  return (
    <Alert
      severity="error"
      sx={{ m: 2 }}
      action={
        <Button color="inherit" onClick={() => window.location.reload()}>
          {t('common.tryAgain')}
        </Button>
      }
    >
      {t('business.load.failed')}
    </Alert>
  );
}

/** A page is a file of its own, and so are its texts. Without them the other places, and what waits on this device, are still there. */
export class PageBoundary extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? <NotLoaded /> : this.props.children;
  }
}
