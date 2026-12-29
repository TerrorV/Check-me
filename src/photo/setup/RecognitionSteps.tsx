import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import type { AccountSession } from '../../account/AccountSession';
import type { Household } from '../../account/api';
import { useTexts } from '../../i18n/context';
import type {
  Capabilities,
  InventoryApi,
  InventoryResult,
  RecognitionAdmin,
  RecognitionAllowance,
  RecognitionChoice,
  RecognitionEngine,
  RecognitionSettings,
} from '../../inventory/client';
import { describeFailure, type Problem } from '../../inventory/failures';
import {
  clearInventorySettings,
  readInventorySettings,
  writeInventorySettings,
  type InventorySettings,
} from '../../inventory/settings';
import { SettingsScreen } from '../../inventory/SettingsScreen';
import { describeAdminFailure, describeTestCode } from '../failures';
import { KeyHelp } from '../KeyHelp';
import { photoTexts, type PhotoPurpose } from '../modes';
import { canReadPhotos, enterKey, hasItsKey, suggestForShelf, switchKey, switchShelfOn, tryKey } from '../ownKey';
import { canTake } from '../readiness';
import { isSecret } from '../secret';
import { SecretField } from '../SecretField';
import { describeNoneLeft } from '../status';
import { Failed, Step, Waiting } from './Step';

// Its own chunk, which the inventory section loads too: with a key and nothing else to choose, nobody sees it here.
const RecognitionSettingsScreen = lazy(() =>
  import('../RecognitionSettingsScreen').then((module) => ({ default: module.RecognitionSettingsScreen })),
);

/**
 * A screen of the inventory in a step: it has a margin of its own, which takes the place of most of the dialog's. In a
 * `div`, because a `Stack` sets the margins of its own children.
 */
function ScreenInStep({ children }: { readonly children: ReactNode }) {
  return (
    <div>
      <Box sx={{ mx: -2 }}>{children}</Box>
    </div>
  );
}

interface ConnectionStepProps {
  readonly inventoryApi: (settings: InventorySettings) => InventoryApi;
  readonly purpose: PhotoPurpose;
  readonly onDone: () => void;
  readonly onClose: () => void;
}

/** Without accounts: address and key of the inventory, which also takes the photos. */
export function ConnectionStep({ inventoryApi, purpose, onDone, onClose }: ConnectionStepProps) {
  const { t } = useTexts();
  const [settings, setSettings] = useState(readInventorySettings);
  const save = (next: InventorySettings): boolean => {
    const isStored = writeInventorySettings(next);
    if (isStored) {
      setSettings(next);
    }
    return isStored;
  };
  const forget = (): void => {
    clearInventorySettings();
    setSettings(null);
  };
  return (
    <Step
      lines={[t('recognition.setup.connect')]}
      note={t(photoTexts[purpose].privacy)}
      onClose={onClose}
      action={
        <Button variant="contained" disabled={settings === null} onClick={onDone}>
          {t('recognition.settings.continue')}
        </Button>
      }
    >
      <ScreenInStep>
        <SettingsScreen settings={settings} onSave={save} onForget={forget} apiFor={inventoryApi} />
      </ScreenInStep>
    </Step>
  );
}

interface OfHousehold {
  readonly account: AccountSession;
  readonly household: Household;
}

interface RecognitionStepProps {
  readonly inventory: () => InventoryApi | null;
  readonly purpose: PhotoPurpose;
  /** Null without accounts. */
  readonly ofHousehold: OfHousehold | null;
  /** The owner has asked to use a key of their own: it is entered whether photos can be recognised or not. */
  readonly wantsOwnKey: boolean;
  /** Photos can be recognised. */
  readonly onReady: (api: InventoryApi, capabilities: Capabilities) => void;
  /** Without accounts: to change the address and key of the inventory. */
  readonly onConnection: (() => void) | undefined;
  readonly onClose: () => void;
}

/** Photos can be recognised, but not those of a shelf, which is what the user wants. */
const lacksShelf = (purpose: PhotoPurpose, { recognition, modes }: Capabilities): boolean =>
  purpose === 'shelf' && recognition && !modes.includes('shelf');

/** Asks whether photos can be recognised. If not, whoever may set that up does it here; anyone else is told whom to ask. */
export function RecognitionStep({ inventory, purpose, ofHousehold, wantsOwnKey, onReady, onConnection, onClose }: RecognitionStepProps) {
  const texts = useTexts();
  const { t } = texts;
  const [asked, setAsked] = useState<{ readonly api: InventoryApi; readonly answer: InventoryResult<Capabilities> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const goesOn = !wantsOwnKey || attempt > 0;

  useEffect(() => {
    let live = true;
    const api = inventory();
    void api?.getCapabilities().then((answer) => {
      if (!live) {
        return;
      }
      if (answer.ok && canTake(purpose, answer.value) && goesOn) {
        onReady(api, answer.value);
      } else {
        setAsked({ api, answer });
      }
    });
    return () => {
      live = false;
    };
  }, [inventory, purpose, onReady, attempt, goesOn]);

  const again = (): void => {
    setAsked(null);
    setAttempt((n) => n + 1);
  };

  if (asked === null) {
    return <Waiting onClose={onClose} />;
  }
  const { api, answer } = asked;
  if (!answer.ok) {
    // Nothing answers at that address: the installation keeps no inventory, or one from before there were photos.
    const isNone = answer.status === 404 && answer.code !== 'not_found';
    return (
      <Failed problem={isNone ? { text: t('recognition.household.failure.noService') } : describeFailure(answer, texts)} onAgain={again} onClose={onClose}>
        {onConnection !== undefined && <Button onClick={onConnection}>{t('recognition.setup.connection')}</Button>}
      </Failed>
    );
  }
  const shelfIsOff = lacksShelf(purpose, answer.value);
  if (ofHousehold === null) {
    return (
      <AllSettings text={t(shelfIsOff ? 'recognition.setup.shelf.admin' : 'recognition.setup.admin')} done={t('common.tryAgain')} onDone={again} onClose={onClose}>
        <RecognitionSettingsScreen api={api} />
      </AllSettings>
    );
  }
  return ofHousehold.household.role === 'owner' ? (
    <OwnerStep api={api} shelfIsOff={shelfIsOff} allowance={answer.value.allowance} wantsOwnKey={!goesOn} onDone={again} onClose={onClose} />
  ) : (
    <MemberStep {...ofHousehold} shelfIsOff={shelfIsOff} allowance={answer.value.allowance} onAgain={again} onClose={onClose} />
  );
}

interface MemberStepProps extends OfHousehold {
  /** Only photos of a shelf cannot be recognised. */
  readonly shelfIsOff: boolean;
  readonly allowance: RecognitionAllowance | null;
  readonly onAgain: () => void;
  readonly onClose: () => void;
}

/** Only an owner can set it up, or enter a key when no included photos are left. */
function MemberStep({ account, household: { id }, shelfIsOff, allowance, onAgain, onClose }: MemberStepProps) {
  const texts = useTexts();
  const { t, formatChoice } = texts;
  const lines = (): readonly string[] => {
    if (shelfIsOff) {
      return [t('recognition.setup.shelf')];
    }
    return allowance === null ? [t('recognition.household.off')] : describeNoneLeft(allowance, false, texts);
  };
  const [owners, setOwners] = useState<readonly string[]>([]);
  useEffect(() => {
    let live = true;
    void account.loadHousehold(id).then((result) => {
      if (live && result.ok) {
        setOwners(result.value.members.filter((member) => member.role === 'owner').map((member) => member.displayName));
      }
    });
    return () => {
      live = false;
    };
  }, [account, id]);
  return (
    <Step
      lines={[
        ...lines(),
        ...(owners.length === 0 ? [] : [t('recognition.setup.ask', { names: formatChoice(owners) })]),
      ]}
      onClose={onClose}
      action={<Button onClick={onAgain}>{t('common.tryAgain')}</Button>}
    />
  );
}

interface AllSettingsProps {
  readonly text: string;
  /** On the button that asks again whether it works. The admin key has a "Continue" of its own. */
  readonly done: string;
  readonly children: ReactNode;
  readonly onDone: () => void;
  readonly onClose: () => void;
}

/** For whatever is not just a missing key. */
function AllSettings({ text, done, children, onDone, onClose }: AllSettingsProps) {
  return (
    <Suspense fallback={<Waiting onClose={onClose} />}>
      <Step
        lines={[text]}
        onClose={onClose}
        action={
          <Button variant="contained" onClick={onDone}>
            {done}
          </Button>
        }
      >
        <ScreenInStep>{children}</ScreenInStep>
      </Step>
    </Suspense>
  );
}

/**
 * The service whose key is missing: the one chosen for photos, or the first there is when none is chosen and none has its
 * key. Null when a key is not what is missing.
 */
function withoutKey({ engines, modes }: RecognitionSettings): RecognitionEngine | null {
  const chosen = (['receipt', 'cart', 'item', 'shelf'] as const).flatMap((mode) => engines.find((engine) => engine.name === modes[mode]?.engine) ?? []);
  const asked = chosen.length > 0 ? chosen : engines;
  return asked.some(hasItsKey) ? null : (asked[0] ?? null);
}

interface OwnerStepProps {
  readonly api: InventoryApi;
  /** Only photos of a shelf cannot be recognised. */
  readonly shelfIsOff: boolean;
  /** Of the included photos, when the household uses those. */
  readonly allowance: RecognitionAllowance | null;
  readonly wantsOwnKey: boolean;
  readonly onDone: () => void;
  readonly onClose: () => void;
}

function OwnerStep({ api, shelfIsOff, allowance, wantsOwnKey, onDone, onClose }: OwnerStepProps) {
  const texts = useTexts();
  const { t } = texts;
  const admin = useMemo(() => api.recognitionAdmin(null), [api]);
  const [settings, setSettings] = useState<InventoryResult<RecognitionSettings> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showsAll, setShowsAll] = useState(false);
  const [isAsked, setIsAsked] = useState(wantsOwnKey);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void admin.getSettings().then((result) => {
      if (live) {
        setSettings(result);
      }
    });
    return () => {
      live = false;
    };
  }, [admin, attempt]);

  if (settings === null) {
    return <Waiting onClose={onClose} />;
  }
  if (!settings.ok) {
    const again = (): void => {
      setSettings(null);
      setAttempt((n) => n + 1);
    };
    return <Failed problem={describeAdminFailure(settings, texts)} onAgain={again} onClose={onClose} />;
  }
  const { value } = settings;
  if (allowance !== null && !isAsked && !showsAll) {
    /** What was chosen before, or a key that was entered before, only has to work. */
    const goOnWithOwnKey = async (): Promise<void> => {
      const ready = value.engines.find((x) => canReadPhotos({ ...value, engines: [x] })) ?? value.engines.find((x) => x.key !== null);
      if (ready === undefined) {
        setIsAsked(true);
        return;
      }
      setBusy(true);
      const tried = await tryKey(admin, value, ready.name);
      setBusy(false);
      if (tried.ok && tried.value.ok) {
        onDone();
      } else {
        setShowsAll(true);
      }
    };
    return (
      <Step
        lines={
          shelfIsOff
            ? [t('recognition.setup.shelf.notIncluded'), ...(value.engines.length > 0 ? [t('recognition.included.ownKey')] : [])]
            : describeNoneLeft(allowance, true, texts)
        }
        onClose={onClose}
        action={
          value.engines.length > 0 && (
            <Button variant="contained" disabled={busy} onClick={() => void goOnWithOwnKey()}>
              {t('recognition.setup.ownKey')}
            </Button>
          )
        }
      >
        {busy && <Alert severity="info">{t('recognition.settings.test.running')}</Alert>}
      </Step>
    );
  }
  // A service that wants no key is not what was asked for: it takes the place of the key only when it has been chosen.
  const isNoneEntered = !canReadPhotos(value) && value.engines.every((x) => x.key === null);
  const engine = withoutKey(value) ?? (isAsked && isNoneEntered ? value.engines.find((x) => x.needsKey) : undefined) ?? null;
  // Photos are read with the household's own key; for those of a shelf only a model is missing.
  const shelf = shelfIsOff && engine === null && value.usesKey !== 'included' && !value.modes.shelf ? suggestForShelf(value) : null;
  if (shelf !== null && !showsAll) {
    return <ShelfStep choice={shelf} settings={value} admin={admin} onDone={onDone} onAll={() => setShowsAll(true)} onClose={onClose} />;
  }
  return engine === null || showsAll ? (
    <AllSettings text={t(shelfIsOff ? 'recognition.setup.shelf' : 'recognition.setup.check')} done={t('recognition.settings.continue')} onDone={onDone} onClose={onClose}>
      <RecognitionSettingsScreen api={api} role="owner" />
    </AllSettings>
  ) : (
    <KeyStep engine={engine} settings={value} admin={admin} onDone={onDone} onAll={() => setShowsAll(true)} onClose={onClose} />
  );
}

interface ShelfStepProps {
  /** What to read photos of a shelf with. */
  readonly choice: RecognitionChoice;
  readonly settings: RecognitionSettings;
  readonly admin: RecognitionAdmin;
  readonly onDone: () => void;
  readonly onAll: () => void;
  readonly onClose: () => void;
}

/** The household set photos up before there were any of a shelf: they cost it money, so the owner says yes once. */
function ShelfStep({ choice, settings, admin, onDone, onAll, onClose }: ShelfStepProps) {
  const texts = useTexts();
  const { t } = texts;
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const switchOn = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const saved = await switchShelfOn(admin, settings, choice);
    setBusy(false);
    if (saved.ok) {
      onDone();
    } else {
      setProblem(describeAdminFailure(saved, texts));
    }
  };
  return (
    <Step
      lines={[t('recognition.setup.shelf'), t('recognition.setup.shelf.model', { model: choice.model })]}
      note={t('recognition.shelf.privacy')}
      problem={problem}
      onClose={onClose}
      action={
        <>
          <Button onClick={onAll}>{t('recognition.settings.open')}</Button>
          <Button variant="contained" disabled={busy} onClick={() => void switchOn()}>
            {t('recognition.setup.shelf.on')}
          </Button>
        </>
      }
    />
  );
}

interface KeyStepProps {
  readonly engine: RecognitionEngine;
  readonly settings: RecognitionSettings;
  readonly admin: RecognitionAdmin;
  readonly onDone: () => void;
  readonly onAll: () => void;
  readonly onClose: () => void;
}

/** The key, saved and tried out at once. It is in the field until it works, and nowhere else. */
function KeyStep({ engine, settings, admin, onDone, onAll, onClose }: KeyStepProps) {
  const texts = useTexts();
  const { t } = texts;
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** The key is fine or cannot be judged; something else is wrong. */
  const [isElse, setIsElse] = useState(false);
  const [busy, setBusy] = useState(false);

  const goBackToIncluded = async (): Promise<void> => {
    setBusy(true);
    const saved = await switchKey(admin, settings, 'included');
    setBusy(false);
    if (saved.ok) {
      onDone();
    } else {
      setProblem(describeAdminFailure(saved, texts));
    }
  };

  const save = async (): Promise<void> => {
    const key = typed.trim();
    if (busy) {
      return;
    }
    if (!isSecret(key)) {
      setTypedError(t(key === '' ? 'recognition.settings.key.missing' : 'recognition.settings.key.wrong'));
      return;
    }
    setBusy(true);
    setProblem(null);
    setIsElse(false);
    const tested = await enterKey(admin, settings, engine.name, key);
    setBusy(false);
    if (!tested.ok) {
      setProblem(describeAdminFailure(tested, texts));
    } else if (tested.value.ok) {
      onDone();
    } else if (tested.value.code === 'key_refused') {
      setTypedError(describeTestCode(tested.value.code, texts));
    } else {
      setProblem({ text: describeTestCode(tested.value.code, texts) });
      setIsElse(true);
    }
  };

  return (
    <Step
      lines={[t('recognition.setup.key', { engine: engine.name })]}
      note={t('recognition.privacy')}
      problem={problem}
      onSubmit={() => void save()}
      onClose={onClose}
      action={
        <>
          {settings.usesKey === 'own' && (
            <Button disabled={busy} onClick={() => void goBackToIncluded()}>
              {t('recognition.setup.included')}
            </Button>
          )}
          {(isElse || settings.engines.length > 1) && <Button onClick={onAll}>{t('recognition.settings.open')}</Button>}
          <Button type="submit" variant="contained" disabled={busy}>
            {t('recognition.setup.key.save')}
          </Button>
        </>
      }
    >
      <SecretField
        label={t('recognition.settings.key.field')}
        help={t('recognition.household.keyHelp')}
        value={typed}
        error={typedError}
        disabled={busy}
        onChange={(value) => {
          setTyped(value);
          setTypedError(null);
        }}
      />
      {busy && <Alert severity="info">{t('recognition.settings.test.running')}</Alert>}
      <KeyHelp engines={[engine]} open />
    </Step>
  );
}
