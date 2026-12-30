import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import { findDocument, type AccountSession } from '../account/AccountSession';
import { useAccountIfAny } from '../account/useAccount';
import { useTexts } from '../i18n/context';
import type { Capabilities, InventoryApi } from '../inventory/client';
import { readInventorySettings, type InventorySettings } from '../inventory/settings';
import type { ReceiptOutbox } from '../receipts/ReceiptOutbox';
import { listHash } from '../routing/shareLink';
import { photoTexts, readsBarcodes, type PhotoPurpose } from './modes';
import { PhotoDialog, type ReceiptPlace } from './PhotoDialog';
import { canTake, modeFor, recallReady, rememberReady, type Ready } from './readiness';
import { FindHousehold, HouseholdStep, SignInStep, UnknownAccount, type MissingHousehold } from './setup/AccountSteps';
import { ConnectionStep, RecognitionStep } from './setup/RecognitionSteps';
import { Waiting } from './setup/Step';
import { ShelfDialog } from './ShelfDialog';

interface PhotoTaskProps {
  /** The list the photo is for. */
  readonly listId: string;
  readonly purpose: PhotoPurpose;
  /** The page was left or loaded again while something was missing: it goes on with that. */
  readonly isResumed: boolean;
  /** The list on screen; undefined while another page is. */
  readonly openId: string | undefined;
  readonly account: AccountSession | undefined;
  /** The inventory of the list on screen, as it is now; null when there is none. */
  readonly inventory: () => InventoryApi | null;
  readonly inventoryApi: (settings: InventorySettings) => InventoryApi;
  /** Takes the receipts whose prices are kept; undefined where there is none. */
  readonly receipts: ReceiptOutbox | undefined;
  /** The dialog for the photo is open, or its camera. */
  readonly onReady: () => void;
  /** What is missing is being asked for, which can lead away from the page. */
  readonly onMissing: () => void;
  readonly onClose: () => void;
}

/**
 * What a photo button of a list opens (PLAN.md D25). What is missing for a photo is said and done here, one step at a
 * time: signing in, a household, the settings of photo recognition; without accounts the address of the inventory instead
 * of the first two. Then the dialog for the photo opens, on the same list. Signing in leaves the page; `App` opens this again.
 * A list that had everything once goes straight to the photo from then on (`readiness.ts`).
 *
 * A camera that also reads barcodes opens first of all, because those need none of this: what is missing is asked for
 * when a photo is wanted (D29).
 */
export function PhotoTask({ listId, purpose, isResumed, openId, account, inventory, inventoryApi, receipts, onReady, onMissing, onClose }: PhotoTaskProps) {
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
  /** The camera is there without a photo being possible yet. */
  const cameraFirst = readsBarcodes(purpose);
  const [isAsking, setIsAsking] = useState(!cameraFirst || isResumed);
  /** The server has said that something is missing, or nothing. */
  const [isRefused, setIsRefused] = useState(false);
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

  const isInDialog = recognition !== null || !isAsking;
  useEffect(() => {
    if (isInDialog) {
      onReady();
    } else {
      onMissing();
    }
  }, [isInDialog, onReady, onMissing]);
  const ready = useCallback(
    (api: InventoryApi, capabilities: Capabilities): void => {
      rememberReady(api, listId, capabilities);
      setRecognition({ api, mode: modeFor(purpose, capabilities) });
    },
    [listId, purpose],
  );

  /** The server can be asked whether something is missing; else something is. */
  const canAsk = isSettled && openId === listId && inventory() !== null;
  const isInCamera = !isAsking && recognition === null;
  useEffect(() => {
    const api = isInCamera && canAsk ? inventory() : null;
    if (api === null) {
      return;
    }
    let live = true;
    void api.getCapabilities().then((answer) => {
      if (!live) {
        return;
      }
      if (answer.ok && canTake(purpose, answer.value)) {
        ready(api, answer.value);
      } else {
        setIsRefused(true); // why, is said by the step that asks again
      }
    });
    return () => {
      live = false;
    };
  }, [isInCamera, canAsk, inventory, purpose, ready]);

  if (recognition === null && who !== null && who.invitation !== null) {
    return null; // it comes first: the household one joins may be the one the list goes into
  }
  if (isInDialog) {
    const enterKey = (): void => {
      setWantsOwnKey(true);
      setIsAsking(true);
      setRecognition(null);
    };
    const onOwnKey = withAccounts && household?.role === 'owner' ? enterKey : undefined;
    if (purpose === 'shelf') {
      return recognition !== null && <ShelfDialog ready={recognition} onOwnKey={onOwnKey} onClose={onClose} />;
    }
    const askForMissing = (): void => {
      setIsRefused(false);
      setIsAsking(true);
    };
    // As `inventory`: that of the household, else the one whose address this device has.
    const place = withAccounts ? household?.id : readInventorySettings()?.baseUrl;
    const receiptPlace: ReceiptPlace | undefined =
      receipts === undefined || place === undefined ? undefined : { id: place, save: (receipt) => receipts.save(place, receipt) };
    return (
      <PhotoDialog
        ready={recognition}
        isMissing={!canAsk || isRefused}
        onMissing={askForMissing}
        barcodeInventory={inventory}
        receipts={receiptPlace}
        onOwnKey={onOwnKey}
        onClose={onClose}
      />
    );
  }
  /** Back to the camera, which reads barcodes also when no photo can be read. */
  const leave = (): void => {
    if (cameraFirst && !isResumed && openId === listId) {
      setWantsOwnKey(false);
      setIsAsking(false);
    } else {
      onClose();
    }
  };

  const step = (): ReactNode => {
    if (account !== undefined && withAccounts) {
      if (who.status !== 'signedIn' && who.providers === null) {
        return <UnknownAccount account={account} onClose={leave} />;
      }
      if (me === null) {
        return <SignInStep account={account} onClose={leave} />;
      }
      if (missing === undefined && !hasPlace) {
        return <FindHousehold key={me.id} account={account} me={me} listId={listId} onFound={setMissing} onClose={leave} />;
      }
      if (missing || household === null) {
        return <HouseholdStep account={account} me={me} missing={missing ?? { list: null }} purpose={purpose} onDone={() => setMissing(null)} onClose={leave} />;
      }
    } else if (isConnecting) {
      return <ConnectionStep inventoryApi={inventoryApi} purpose={purpose} onDone={() => setIsConnecting(false)} onClose={leave} />;
    }
    if (openId !== listId) {
      return <Waiting onClose={leave} />;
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
        onClose={leave}
      />
    );
  };

  return (
    // A tap beside it does not close it: what was typed would be gone.
    <Dialog
      open
      onClose={(_, reason) => reason === 'escapeKeyDown' && leave()}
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
