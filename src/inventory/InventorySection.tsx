import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import SettingsRounded from '@mui/icons-material/SettingsRounded';
import type { InventoryApi } from './client';
import { DeductionsScreen } from './DeductionsScreen';
import { PutAwayScreen } from './PutAwayScreen';
import { ReorderScreen } from './ReorderScreen';
import { inventoryHash, type InventoryPage } from './route';
import {
  clearInventorySettings,
  readInventorySettings,
  writeInventorySettings,
  type InventorySettings,
} from './settings';
import { SettingsScreen } from './SettingsScreen';
import { StockScreen } from './StockScreen';

interface InventorySectionProps {
  readonly page: InventoryPage;
  /** Back to the shopping list. */
  readonly onLeave: () => void;
  readonly apiFor: (settings: InventorySettings) => InventoryApi;
}

/** Inventory screens (PLAN.md D11): settings, "Put away", stock, deductions and reorder. */
export function InventorySection({ page, onLeave, apiFor }: InventorySectionProps) {
  const [settings, setSettings] = useState<InventorySettings | null>(readInventorySettings);
  const api = useMemo(() => (settings === null ? null : apiFor(settings)), [settings, apiFor]);
  const go = (next: InventoryPage): void => {
    window.location.hash = inventoryHash(next);
  };

  const save = (next: InventorySettings): boolean => {
    if (!writeInventorySettings(next)) {
      return false;
    }
    setSettings(next);
    return true;
  };

  const forget = (): void => {
    clearInventorySettings();
    setSettings(null);
  };

  const showSettings = page === 'settings' || api === null;

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          <IconButton
            color="inherit"
            edge="start"
            aria-label={page === 'settings' ? 'Back to inventory' : 'Shopping list'}
            onClick={page === 'settings' ? () => go('putAway') : onLeave}
            sx={{ mr: 1 }}
          >
            <ArrowBackRounded />
          </IconButton>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
            {page === 'settings' ? 'Inventory settings' : 'Inventory'}
          </Typography>
          {page !== 'settings' && (
            <IconButton color="inherit" edge="end" aria-label="Inventory settings" onClick={() => go('settings')}>
              <SettingsRounded />
            </IconButton>
          )}
        </Toolbar>
        {page !== 'settings' && (
          <Tabs
            value={page}
            textColor="inherit"
            indicatorColor="secondary"
            variant="scrollable"
            scrollButtons={false}
            aria-label="Inventory screens"
          >
            <Tab label="Put away" value="putAway" onClick={() => go('putAway')} />
            <Tab label="Stock" value="stock" onClick={() => go('stock')} />
            <Tab label="Deductions" value="deductions" onClick={() => go('deductions')} />
            <Tab label="Reorder" value="reorder" onClick={() => go('reorder')} />
          </Tabs>
        )}
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {page !== 'settings' && api === null && (
          <Alert severity="info" sx={{ m: 2, mb: 0 }}>
            Set the InventoryService address and API key first.
          </Alert>
        )}
        {showSettings ? (
          <SettingsScreen
            settings={settings}
            onSave={save}
            onForget={forget}
            apiFor={apiFor}
          />
        ) : page === 'stock' ? (
          <StockScreen api={api} />
        ) : page === 'deductions' ? (
          <DeductionsScreen api={api} />
        ) : page === 'reorder' ? (
          <ReorderScreen api={api} />
        ) : (
          <PutAwayScreen api={api} />
        )}
      </Container>
    </>
  );
}
