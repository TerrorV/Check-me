import { useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import type {
  Capabilities,
  InventoryResult,
  RecognitionAdmin,
  RecognitionKeyChoice,
  RecognitionSettings,
  RecognitionTest,
  RecognitionUsage,
} from '../inventory/client';
import { describeFailure, type Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { ChoicesForm } from './ChoicesForm';
import { Disclosure } from './Disclosure';
import { EngineCard } from './EngineCard';
import { describeAdminFailure } from './failures';
import { KeyHelp } from './KeyHelp';
import { Lines } from './Lines';
import { enterKey, hasItsKey, switchKey, tryKey } from './ownKey';
import { StaleProblem } from './StaleProblem';
import { describeLeft, describeNoneLeft, findObstacle, type Obstacle } from './status';
import { UsageView } from './UsageView';

const obstacles = {
  noService: 'recognition.household.noEngines',
  noKey: 'recognition.own.noKey',
  allOff: 'recognition.own.allOff',
  limit: 'recognition.settings.limitReached',
  unknown: 'recognition.included.unavailable',
} as const satisfies Record<Obstacle, string>;

/** Whether it works, how many photos are left, and if not, why. */
function describeStatus(capabilities: Capabilities, settings: RecognitionSettings, usage: RecognitionUsage | null, texts: Texts): string[] {
  const { t } = texts;
  const { recognition, allowance } = capabilities;
  if (!recognition) {
    return allowance === null ? [t(obstacles[findObstacle(settings, usage)])] : describeNoneLeft(allowance, true, texts);
  }
  const { monthlyPhotoLimit } = settings;
  const left =
    allowance === null && monthlyPhotoLimit !== null && usage !== null
      ? t('recognition.own.left', { count: Math.max(0, monthlyPhotoLimit - usage.photos) })
      : describeLeft(capabilities, texts);
  return [t('recognition.household.works'), ...(left === null ? [] : [left])];
}

export interface HouseholdSettingsData {
  readonly settings: RecognitionSettings;
  readonly usage: InventoryResult<RecognitionUsage>;
  readonly capabilities: InventoryResult<Capabilities>;
}

interface HouseholdSettingsProps extends HouseholdSettingsData {
  readonly admin: RecognitionAdmin;
  /** Why the settings could not be read again; what shows is then the last that was read. */
  readonly problem: Problem | null;
  readonly busy: boolean;
  /** Reads everything again; true when that worked. */
  readonly onRefresh: () => Promise<boolean>;
}

/**
 * Photo recognition for the owner of a household (PLAN.md D25): whether it works and how many photos are left, then whose
 * key it uses, if the installation includes one; for a key of their own that key, and the rest behind "More".
 */
export function HouseholdSettings({ admin, settings, usage, capabilities, problem, busy, onRefresh }: HouseholdSettingsProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  /** "My own key" was chosen, but there is none yet that works: what is included still counts. */
  const [wantsOwn, setWantsOwn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Problem | null>(null);
  const { engines, usesKey } = settings;
  const needKey = engines.filter((engine) => engine.needsKey);
  const isOffered = usesKey !== undefined;
  const isInUse = usesKey !== 'included';
  const showsOwn = isInUse || wantsOwn;
  const month = usage.ok ? usage.value : null;
  const obstacle = isInUse ? findObstacle(settings, month) : null;

  const choose = async (choice: RecognitionKeyChoice): Promise<void> => {
    setFailure(null);
    setWantsOwn(choice === 'own');
    if (choice === 'own' || !isInUse) {
      return; // a key of one's own counts once it has been tested
    }
    setSaving(true);
    const saved = await switchKey(admin, settings, choice);
    if (saved.ok) {
      await onRefresh();
    } else {
      setFailure(describeAdminFailure(saved, texts));
    }
    setSaving(false);
  };

  /** A test that made the key count changes what shows above. */
  const test = async (engine: string): Promise<InventoryResult<RecognitionTest>> => {
    if (isInUse) {
      return admin.test(engine);
    }
    const tested = await tryKey(admin, settings, engine);
    if (tested.ok && tested.value.ok) {
      await onRefresh();
    }
    return tested;
  };

  return (
    <Stack spacing={3} sx={{ p: 2 }}>
      {problem !== null && <StaleProblem problem={problem} busy={busy} onAgain={() => void onRefresh()} />}
      <Stack spacing={1}>
        {capabilities.ok ? (
          <Alert severity={capabilities.value.recognition ? 'success' : 'warning'}>
            <Lines lines={describeStatus(capabilities.value, settings, month, texts)} />
          </Alert>
        ) : (
          <ProblemAlert problem={describeFailure(capabilities, texts)} />
        )}
        <div>
          <Button disabled={busy} onClick={() => void onRefresh()}>
            {t('inventory.refresh')}
          </Button>
        </div>
      </Stack>
      {isOffered && (
        <FormControl fullWidth disabled={saving}>
          <FormLabel id={`${id}-which`}>{t('recognition.key.which')}</FormLabel>
          <RadioGroup
            aria-labelledby={`${id}-which`}
            value={showsOwn ? 'own' : 'included'}
            onChange={(_, value) => void choose(value as RecognitionKeyChoice)}
          >
            {(['included', 'own'] as const).map((choice) => (
              <div key={choice}>
                <FormControlLabel
                  value={choice}
                  control={<Radio slotProps={{ input: { 'aria-describedby': `${id}-${choice}` } }} />}
                  label={t(`recognition.key.${choice}`)}
                />
                <Typography id={`${id}-${choice}`} variant="body2" color="textSecondary" sx={{ pl: 4 }}>
                  {t(`recognition.key.${choice}.help`)}
                </Typography>
              </div>
            ))}
          </RadioGroup>
        </FormControl>
      )}
      {failure !== null && <ProblemAlert problem={failure} />}
      {showsOwn && engines.length > 0 && (
        <>
          <Stack component="section" spacing={1.5} aria-labelledby={`${id}-own`}>
            <Typography id={`${id}-own`} variant="h6" component="h2">
              {t('recognition.key.own')}
            </Typography>
            {!isInUse && <Alert severity="info">{t('recognition.key.notYet')}</Alert>}
            <Typography variant="body2" color="textSecondary">
              {t('recognition.household.about')}
            </Typography>
            {engines.map((engine) => (
              <EngineCard
                key={engine.name}
                engine={engine}
                ofHousehold
                onSave={(key) => enterKey(admin, settings, engine.name, key)}
                onTest={() => test(engine.name)}
                onRemove={() => admin.removeKey(engine.name)}
                onChanged={onRefresh}
              />
            ))}
            {needKey.length > 0 && <KeyHelp engines={needKey} open={!engines.some(hasItsKey)} />}
          </Stack>
          {isInUse && (
            <Stack component="section" spacing={1} aria-labelledby={`${id}-usage`}>
              <Typography id={`${id}-usage`} variant="h6" component="h2">
                {month === null ? t('recognition.settings.usageOnly') : t('recognition.settings.usage', { month: texts.formatMonth(month.month) })}
              </Typography>
              {usage.ok ? <UsageView usage={usage.value} /> : <ProblemAlert problem={describeAdminFailure(usage, texts)} />}
            </Stack>
          )}
          <Disclosure label={t('recognition.more')} open={obstacle === 'allOff' || obstacle === 'limit'}>
            <ChoicesForm settings={settings} currency={month?.currency ?? ''} admin={admin} onSaved={onRefresh} ofHousehold />
          </Disclosure>
        </>
      )}
      <Typography variant="body2" color="textSecondary">
        {t('recognition.privacy')}
      </Typography>
    </Stack>
  );
}
