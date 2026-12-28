import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { AccountSession } from '../../account/AccountSession';
import type { Household } from '../../account/api';
import { useTexts } from '../../i18n/context';
import type { Capabilities, InventoryApi, InventoryResult, RecognitionAdmin, RecognitionEngine, RecognitionSettings } from '../../inventory/client';
import { describeFailure, type Problem } from '../../inventory/failures';
import {
  clearInventorySettings,
  readInventorySettings,
  writeInventorySettings,
  type InventorySettings,
} from '../../inventory/settings';
import { SettingsScreen } from '../../inventory/SettingsScreen';
import { describeAdminFailure, describeTestCode } from '../failures';
import { isSecret } from '../secret';
import { SecretField } from '../SecretField';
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
  readonly onDone: () => void;
  readonly onClose: () => void;
}

/** Without accounts: address and key of the inventory, which also takes the photos. */
export function ConnectionStep({ inventoryApi, onDone, onClose }: ConnectionStepProps) {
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
  /** Null without accounts. */
  readonly ofHousehold: OfHousehold | null;
  /** Photos can be recognised. */
  readonly onReady: (api: InventoryApi) => void;
  /** Without accounts: to change the address and key of the inventory. */
  readonly onConnection: (() => void) | undefined;
  readonly onClose: () => void;
}

/** Asks whether photos can be recognised. If not, whoever may set that up does it here; anyone else is told whom to ask. */
export function RecognitionStep({ inventory, ofHousehold, onReady, onConnection, onClose }: RecognitionStepProps) {
  const texts = useTexts();
  const { t } = texts;
  const [asked, setAsked] = useState<{ readonly api: InventoryApi; readonly answer: InventoryResult<Capabilities> } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const api = inventory();
    void api?.getCapabilities().then((answer) => {
      if (!live) {
        return;
      }
      if (answer.ok && answer.value.recognition) {
        onReady(api);
      } else {
        setAsked({ api, answer });
      }
    });
    return () => {
      live = false;
    };
  }, [inventory, onReady, attempt]);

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
  if (ofHousehold === null) {
    return (
      <AllSettings text={t('recognition.setup.admin')} done={t('common.tryAgain')} onDone={again} onClose={onClose}>
        <RecognitionSettingsScreen api={api} />
      </AllSettings>
    );
  }
  return ofHousehold.household.role === 'owner' ? (
    <OwnerStep api={api} onDone={again} onClose={onClose} />
  ) : (
    <MemberStep {...ofHousehold} onAgain={again} onClose={onClose} />
  );
}

/** Only an owner can set it up. */
function MemberStep({ account, household: { id }, onAgain, onClose }: OfHousehold & { readonly onAgain: () => void; readonly onClose: () => void }) {
  const { t, formatChoice } = useTexts();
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
      lines={[t('recognition.household.off'), ...(owners.length === 0 ? [] : [t('recognition.setup.ask', { names: formatChoice(owners) })])]}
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

/** The service chosen for some kind of photo that only needs its key; null when a key is not what is missing. */
function withoutKey({ engines, modes: { receipt, cart, item } }: RecognitionSettings): RecognitionEngine | null {
  const chosen = [receipt, cart, item].flatMap((mode) => engines.find((engine) => engine.name === mode?.engine) ?? []);
  const lacksKey = ({ needsKey, key }: RecognitionEngine): boolean => needsKey && key === null;
  return chosen.every(lacksKey) ? (chosen[0] ?? null) : null;
}

function OwnerStep({ api, onDone, onClose }: { readonly api: InventoryApi; readonly onDone: () => void; readonly onClose: () => void }) {
  const texts = useTexts();
  const { t } = texts;
  const admin = useMemo(() => api.recognitionAdmin(null), [api]);
  const [settings, setSettings] = useState<InventoryResult<RecognitionSettings> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showsAll, setShowsAll] = useState(false);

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
  const engine = withoutKey(settings.value);
  return engine === null || showsAll ? (
    <AllSettings text={t('recognition.setup.check')} done={t('recognition.settings.continue')} onDone={onDone} onClose={onClose}>
      <RecognitionSettingsScreen api={api} role="owner" />
    </AllSettings>
  ) : (
    <KeyStep engine={engine.name} admin={admin} onDone={onDone} onAll={() => setShowsAll(true)} onClose={onClose} />
  );
}

interface KeyStepProps {
  readonly engine: string;
  readonly admin: RecognitionAdmin;
  readonly onDone: () => void;
  readonly onAll: () => void;
  readonly onClose: () => void;
}

/** The key, saved and tried out at once. It is in the field until it works, and nowhere else. */
function KeyStep({ engine, admin, onDone, onAll, onClose }: KeyStepProps) {
  const texts = useTexts();
  const { t } = texts;
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** The key is fine or cannot be judged; something else is wrong. */
  const [isElse, setIsElse] = useState(false);
  const [busy, setBusy] = useState(false);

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
    const saved = await admin.setKey(engine, key);
    const tested = saved.ok ? await admin.test(engine) : saved;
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
      lines={[t('recognition.setup.key', { engine })]}
      problem={problem}
      onSubmit={() => void save()}
      onClose={onClose}
      action={
        <>
          {isElse && <Button onClick={onAll}>{t('recognition.settings.open')}</Button>}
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
      <section aria-labelledby="photo-key-about">
        <Typography id="photo-key-about" variant="subtitle1" component="h3">
          {t('recognition.settings.about')}
        </Typography>
        <Stack component="ul" spacing={0.5} sx={{ m: 0, pl: 2.5 }}>
          {(['aboutBill', 'aboutLimit', 'aboutPhotos', 'aboutLogin'] as const).map((key) => (
            <Typography key={key} component="li" variant="body2">
              {t(`recognition.settings.${key}`)}
            </Typography>
          ))}
        </Stack>
      </section>
    </Step>
  );
}
