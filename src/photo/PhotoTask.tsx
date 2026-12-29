import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import { findDocument, type AccountSession } from '../account/AccountSession';
import { useAccountIfAny } from '../account/useAccount';
import { useTexts } from '../i18n/context';
import type { Capabilities, InventoryApi, RecognitionMode } from '../inventory/client';
import type { InventorySettings } from '../inventory/settings';
import { listHash } from '../routing/shareLink';
import { photoTexts, type PhotoPurpose } from './modes';
import { PhotoDialog } from './PhotoDialog';
import { modeFor, recallReady, rememberReady } from './readiness';
import { FindHousehold, HouseholdStep, SignInStep, UnknownAccount, type MissingHousehold } from './setup/AccountSteps';
import { ConnectionStep, RecognitionStep } from './setup/RecognitionSteps';
import { Waiting } from './setup/Step';
import { ShelfDialog } from './ShelfDialog';

/** Nothing is missing any more. */
interface Ready {
  readonly api: InventoryApi;
  readonly mode: RecognitionMode;
}

interface PhotoTaskProps {
  /** The list the photo is for. */
  readonly listId: string;
  readonly purpose: PhotoPurpose;
  /** The list on screen; undefined while another page is. */
  readonly openId: string | undefined;
  readonly account: AccountSession | undefined;
  /** The inventory of the list on screen, as it is now; null when there is none. */
  readonly inventory: () => InventoryApi | null;
  readonly inventoryApi: (settings: InventorySettings) => InventoryApi;
  /** Nothing is missing any more. */
  readonly onReady: () => void;
  readonly onClose: () => void;
}

/**
 * What a photo button of a list opens (PLAN.md D25). What is missing for a photo is said and done here, one step at a
 * time: signing in, a household, the settings of photo recognition; without accounts the address of the inventory instead
 * of the first two. Then the dialog for the photo opens, on the same list. Signing in leaves the page; `App` opens this again.
 * A list that had everything once goes straight to the photo from then on (`readiness.ts`).
 */
export function PhotoTask({ listId, purpose, openId, account, inventory, inventoryApi, onReady, onClose }: PhotoTaskProps) {
  const { t } = useTexts();
  const titleId = useId();
  const who = useAccountIfAny(account);
  const withAccounts = who !== null && who.status !== 'off';
  const me = withAccounts && who.status !== 'ended' ? who.me : null;
  const [recognition, setRecognition] = useState<Ready | null>(() => {
    const api = openId === listId && (!withAccounts || me !== null) ? inventory() : null;
    const mode = api === null ? null : recallReady(api, listId, purpose);
    return api === null || mode === null ? null : { api, mode };
  });
  /** The owner wants to go on with a key of their own, because no included photos are left. */
  const [wantsOwnKey, setWantsOwnKey] = useState(false);
  /** What the household step has to do; null: nothing (more), undefined: not known yet. */
  const [missing, setMissing] = useState<MissingHousehold | null | undefined>(undefined);
  const [isConnecting, setIsConnecting] = useState(false);
  const [wasOpen, setWasOpen] = useState(openId === listId);
  if (!wasOpen && openId === listId) {
    setWasOpen(true);
  }

  const registered = who === null ? null : findDocument(who, listId);
  const household = registered?.household ?? who?.household ?? null;
  // The list on screen that a household has: there is nothing to find out.
  const hasPlace = missing === null || (missing === undefined && registered !== null && wasOpen);
  const isSettled = !withAccounts || (me !== null && household !== null && hasPlace);

  if (!isConnecting && recognition === null && !withAccounts && inventory() === null) {
    setIsConnecting(true);
  }

  useEffect(() => {
    if (wasOpen && openId !== listId) {
      onClose(); // the user went elsewhere
    } else if (!wasOpen && isSettled) {
      window.location.hash = listHash(listId);
    }
  }, [wasOpen, openId, listId, isSettled, onClose]);

  const isReady = recognition !== null;
  useEffect(() => {
    if (isReady) {
      onReady();
    }
  }, [isReady, onReady]);
  const ready = useCallback(
    (api: InventoryApi, capabilities: Capabilities): void => {
      rememberReady(api, listId, capabilities);
      setRecognition({ api, mode: modeFor(purpose, capabilities) });
    },
    [listId, purpose],
  );

  if (recognition !== null) {
    const enterKey = (): void => {
      setWantsOwnKey(true);
      setRecognition(null);
    };
    const ForPhoto = purpose === 'shelf' ? ShelfDialog : PhotoDialog;
    const { api, mode } = recognition;
    return <ForPhoto inventory={api} mode={mode} onOwnKey={withAccounts && household?.role === 'owner' ? enterKey : undefined} onClose={onClose} />;
  }
  if (who !== null && who.invitation !== null) {
    return null; // it comes first: the household one joins may be the one the list goes into
  }

  const step = (): ReactNode => {
    if (account !== undefined && withAccounts) {
      if (who.status !== 'signedIn' && who.providers === null) {
        return <UnknownAccount account={account} onClose={onClose} />;
      }
      if (me === null) {
        return <SignInStep account={account} onClose={onClose} />;
      }
      if (missing === undefined && !hasPlace) {
        return <FindHousehold key={me.id} account={account} me={me} listId={listId} onFound={setMissing} onClose={onClose} />;
      }
      if (missing || household === null) {
        return <HouseholdStep account={account} me={me} missing={missing ?? { list: null }} purpose={purpose} onDone={() => setMissing(null)} onClose={onClose} />;
      }
    } else if (isConnecting) {
      return <ConnectionStep inventoryApi={inventoryApi} purpose={purpose} onDone={() => setIsConnecting(false)} onClose={onClose} />;
    }
    if (openId !== listId) {
      return <Waiting onClose={onClose} />;
    }
    return (
      <RecognitionStep
        key={household?.id ?? 'device'}
        inventory={inventory}
        purpose={purpose}
        ofHousehold={account === undefined || household === null ? null : { account, household }}
        wantsOwnKey={wantsOwnKey}
        onReady={ready}
        onConnection={withAccounts ? undefined : () => setIsConnecting(true)}
        onClose={onClose}
      />
    );
  };

  return (
    // A tap beside it does not close it: what was typed would be gone.
    <Dialog
      open
      onClose={(_, reason) => reason === 'escapeKeyDown' && onClose()}
      fullWidth
      maxWidth="sm"
      aria-labelledby={titleId}
      // On a phone the settings some steps show need the width.
      slotProps={{ paper: { sx: { mx: { xs: 2, sm: 4 }, width: { xs: 'calc(100% - 32px)', sm: 'calc(100% - 64px)' } } } }}
    >
      <DialogTitle id={titleId}>{t(photoTexts[purpose].open)}</DialogTitle>
      {step()}
    </Dialog>
  );
}
