import { lazy, Suspense, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import InsightsRounded from '@mui/icons-material/InsightsRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import SettingsRounded from '@mui/icons-material/SettingsRounded';
import ShoppingBasketRounded from '@mui/icons-material/ShoppingBasketRounded';
import { useTexts } from '../i18n/context';
import type { AccountSession } from '../account/AccountSession';
import type { Role } from '../account/api';
import { describeAccountFailure } from '../account/failures';
import { householdHash } from '../account/route';
import { BarButton } from '../navigation/BarButton';
import { BasketScreen } from './BasketScreen';
import type { InventoryApi } from './client';
import type { ListConnection } from './ConnectLists';
import { DeductionsScreen } from './DeductionsScreen';
import { NoInventory } from './NoInventory';
import { PutAwayScreen } from './PutAwayScreen';
import { QuestionsSwitch } from './QuestionsSwitch';
import { RecipesScreen } from './RecipesScreen';
import { ReorderScreen } from './ReorderScreen';
import { SalesScreen } from './SalesScreen';
import { inventoryHash, type InventoryPage } from './route';
import {
  clearInventorySettings,
  readInventorySettings,
  writeInventorySettings,
  type InventorySettings,
} from './settings';
import { SettingsScreen } from './SettingsScreen';
import type { HouseholdList } from './shoppingList';
import type { LoadPeople } from './stockFormat';
import { StockScreen } from './StockScreen';

// Its own chunk: few people ever open it, and a brand can leave it out.
const RecognitionSettingsScreen = __FEATURE_RECOGNITION__
  ? lazy(() => import('../photo/RecognitionSettingsScreen').then((module) => ({ default: module.RecognitionSettingsScreen })))
  : null;

// Its own chunk as well: it is opened from the page with the lists, once in a while.
const ForecastScreen = lazy(() => import('./ForecastScreen').then((module) => ({ default: module.ForecastScreen })));

// The charts load with the page, and so do its texts.
const InsightsScreen = lazy(() => import('./InsightsScreen').then((module) => ({ default: module.InsightsScreen })));

/** With accounts: the household whose inventory shows. Give the section a key of its own for each. */
export interface InventoryHousehold {
  readonly id: string;
  readonly api: InventoryApi;
  /** To tell it from the others; null when there is only one. */
  readonly name: string | null;
  /** Owners manage photo recognition; members only see whether it works. */
  readonly role: Role;
  readonly loadPeople: LoadPeople;
  /** Its lists, without those that have ended; null while they are not known. */
  readonly lists: readonly HouseholdList[] | null;
}

interface InventorySectionProps {
  readonly page: InventoryPage;
  readonly apiFor: (settings: InventorySettings) => InventoryApi;
  /** Opens a list with the camera for what was bought; undefined without photo recognition. */
  readonly onPhoto?: (listId: string) => void;
  /** With accounts: then there is no address and no key to set. */
  readonly accounts?: { readonly account: AccountSession; readonly household: InventoryHousehold | null };
}

/**
 * Inventory screens (PLAN.md D11): "Put away", stock, deductions, reorder, recipes, sales, "Our basket", "Insights", what is running out and photo recognition. Without accounts also the
 * settings; with accounts (D21) it is the household's inventory.
 */
export function InventorySection({ page: asked, apiFor, onPhoto, accounts }: InventorySectionProps) {
  const household = accounts?.household ?? null;
  const texts = useTexts();
  const { t } = texts;
  const [settings, setSettings] = useState<InventorySettings | null>(readInventorySettings);
  const ownApi = useMemo(() => (accounts !== undefined || settings === null ? null : apiFor(settings)), [accounts, settings, apiFor]);
  const api = accounts === undefined ? ownApi : (household?.api ?? null);
  // With accounts there are no settings of the connection, and photo recognition is a household's; recipes, sales, the
  // basket, the insights and the estimates need an inventory: else the first page opens.
  const isMissing =
    (accounts !== undefined && (asked === 'settings' || (asked === 'recognition' && household === null))) || (api === null && ['recipes', 'sales', 'basket', 'insights', 'forecast'].includes(asked));
  const page = isMissing ? 'putAway' : asked;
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

  const feeding = household?.lists?.find((list) => list.feedsInventory);
  /** Nothing that is ticked off comes here. */
  const hasNoList = household !== null && household.lists !== null && feeding === undefined;
  const connection: ListConnection | undefined =
    accounts === undefined || household === null
      ? undefined
      : {
          lists: household.lists,
          connect: async ({ id }) => {
            const failure = await accounts.account.changeDocument(household.id, id, { feedsInventory: true });
            return failure === null ? null : describeAccountFailure(failure, texts);
          },
          make: async (id, name) => {
            const failure = await accounts.account.createDocument(household.id, { id, kind: 'list', name, access: 'members', feedsInventory: true });
            return failure === null ? null : describeAccountFailure(failure, texts);
          },
        };
  const showSettings = page === 'settings' || api === null;
  /** The pages above the tabs: their title, and where the arrow goes. */
  const above =
    page === 'settings'
      ? { title: t('inventory.settings.title'), back: t('inventory.back'), to: inventoryHash('putAway') }
      : page === 'recognition'
        ? {
            title: t('recognition.settings.title'),
            ...(accounts === undefined
              ? { back: t('recognition.settings.back'), to: inventoryHash('settings') }
              : { back: t('recognition.settings.toHousehold'), to: householdHash }),
          }
        : page === 'recipes'
          ? { title: t('inventory.recipes.title'), back: t('inventory.recipes.back'), to: inventoryHash('deductions') }
          : page === 'sales'
            ? { title: t('inventory.log.title'), back: t('inventory.log.back'), to: inventoryHash('stock') }
            : page === 'basket'
              ? { title: t('inventory.basket.title'), back: t('inventory.back'), to: inventoryHash('putAway') }
              : page === 'insights'
                ? { title: t('inventory.insights.title'), back: t('inventory.back'), to: inventoryHash('putAway') }
                : page === 'forecast'
                  ? { title: t('inventory.forecast.title'), back: t('inventory.forecast.back'), to: inventoryHash('reorder') }
                  : null;

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          {above !== null && (
            <IconButton color="inherit" edge="start" aria-label={above.back} onClick={() => (window.location.hash = above.to)} sx={{ mr: 1 }}>
              <ArrowBackRounded />
            </IconButton>
          )}
          <Box sx={{ flexGrow: 1, minWidth: 0, py: 0.5 }}>
            <Typography variant="h6" component="h1">
              {above?.title ?? t('inventory.open')}
            </Typography>
            {household !== null && household.name !== null && (
              <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                {household.name}
              </Typography>
            )}
          </Box>
          {above === null && api !== null && (
            <>
              <BarButton label={t('inventory.insights.title')} icon={<InsightsRounded />} href={inventoryHash('insights')} />
              <BarButton label={t('inventory.basket.title')} icon={<ShoppingBasketRounded />} href={inventoryHash('basket')} />
            </>
          )}
          {above === null && accounts === undefined && (
            <IconButton color="inherit" edge="end" aria-label={t('inventory.settings.title')} onClick={() => go('settings')}>
              <SettingsRounded />
            </IconButton>
          )}
        </Toolbar>
        {above === null && (accounts === undefined || api !== null) && (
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
        {hasNoList && (page === 'reorder' || page === 'basket' || page === 'insights') && (
          <Alert
            severity="info"
            sx={{ m: 2, mb: 0, flexWrap: 'wrap' }}
            action={
              <Button color="inherit" size="small" component="a" href={inventoryHash('putAway')}>
                {t('inventory.tab.putAway')}
              </Button>
            }
          >
            {t('inventory.noLists', { putAway: t('inventory.tab.putAway') })}
          </Alert>
        )}
        {accounts === undefined && page !== 'settings' && api === null && (
          <Alert severity="info" sx={{ m: 2, mb: 0 }}>
            {t('inventory.notSet')}
          </Alert>
        )}
        {accounts !== undefined && api === null ? (
          <NoInventory account={accounts.account} />
        ) : showSettings ? (
          <>
            <SettingsScreen settings={settings} onSave={save} onForget={forget} apiFor={apiFor} />
            {page === 'settings' && api !== null && (
              <Box sx={{ px: 2, pb: 2 }}>
                <QuestionsSwitch householdId={null} />
              </Box>
            )}
            {__FEATURE_RECOGNITION__ && page === 'settings' && api !== null && (
              <Box sx={{ px: 2, pb: 2 }}>
                <Button startIcon={<PhotoCameraRounded />} onClick={() => go('recognition')}>
                  {t('recognition.settings.open')}
                </Button>
              </Box>
            )}
          </>
        ) : page === 'recognition' ? (
          RecognitionSettingsScreen !== null && (
            <Suspense
              fallback={
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                  <CircularProgress aria-label={t('recognition.settings.loading')} />
                </Box>
              }
            >
              <RecognitionSettingsScreen api={api} role={household?.role} />
            </Suspense>
          )
        ) : page === 'stock' ? (
          <StockScreen
            api={api}
            loadPeople={household?.loadPeople}
            photo={feeding === undefined || onPhoto === undefined ? null : { list: feeding.name, onOpen: () => onPhoto(feeding.id) }}
          />
        ) : page === 'deductions' ? (
          <DeductionsScreen api={api} />
        ) : page === 'recipes' ? (
          <RecipesScreen api={api} />
        ) : page === 'sales' ? (
          <SalesScreen api={api} loadPeople={household?.loadPeople} />
        ) : page === 'basket' ? (
          <BasketScreen api={api} householdId={household?.id ?? null} lists={household === null ? undefined : household.lists} />
        ) : page === 'insights' || page === 'forecast' ? (
          <Suspense
            fallback={
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                <CircularProgress aria-label={t('inventory.opening')} />
              </Box>
            }
          >
            {page === 'insights' ? (
              <InsightsScreen api={api} />
            ) : (
              <ForecastScreen api={api} householdId={household?.id ?? null} lists={household === null ? undefined : household.lists} />
            )}
          </Suspense>
        ) : page === 'reorder' ? (
          <ReorderScreen api={api} />
        ) : (
          <PutAwayScreen api={api} stockPage={t('inventory.tab.stock')} connection={connection} />
        )}
      </Container>
    </>
  );
}
