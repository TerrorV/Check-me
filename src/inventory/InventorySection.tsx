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
import { useTexts } from '../i18n/context';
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
  const { t } = useTexts();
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
            aria-label={t(page === 'settings' ? 'inventory.back' : 'inventory.leave')}
            onClick={page === 'settings' ? () => go('putAway') : onLeave}
            sx={{ mr: 1 }}
          >
            <ArrowBackRounded />
          </IconButton>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
            {t(page === 'settings' ? 'inventory.settings.title' : 'inventory.open')}
          </Typography>
          {page !== 'settings' && (
            <IconButton color="inherit" edge="end" aria-label={t('inventory.settings.title')} onClick={() => go('settings')}>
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
            aria-label={t('inventory.screens')}
            // All four fit a 360 px screen in every language.
            sx={{ '& .MuiTab-root': { minWidth: 0, flexGrow: 1, px: { xs: 0.5, sm: 2 }, fontSize: { xs: '0.8125rem', sm: '0.875rem' }, textTransform: 'none' } }}
          >
            <Tab label={t('inventory.tab.putAway')} value="putAway" onClick={() => go('putAway')} />
            <Tab label={t('inventory.tab.stock')} value="stock" onClick={() => go('stock')} />
            <Tab label={t('inventory.tab.deductions')} value="deductions" onClick={() => go('deductions')} />
            <Tab label={t('inventory.tab.reorder')} value="reorder" onClick={() => go('reorder')} />
          </Tabs>
        )}
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {page !== 'settings' && api === null && (
          <Alert severity="info" sx={{ m: 2, mb: 0 }}>
            {t('inventory.notSet')}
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
