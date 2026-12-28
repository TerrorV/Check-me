import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { InventoryResult, RecognitionAdmin, RecognitionSettings, RecognitionUsage } from '../inventory/client';
import type { Problem } from '../inventory/failures';
import { ProblemAlert } from '../inventory/ProblemAlert';
import { ChoicesForm } from './ChoicesForm';
import { EngineCard } from './EngineCard';
import { describeAdminFailure } from './failures';
import { UsageView } from './UsageView';

interface SettingsViewProps {
  readonly admin: RecognitionAdmin;
  readonly settings: RecognitionSettings;
  readonly usage: InventoryResult<RecognitionUsage>;
  /** Why the settings could not be read again; what shows is then the last that was read. */
  readonly problem: Problem | null;
  readonly busy: boolean;
  /** Reads settings and usage again; true when that worked. */
  readonly onRefresh: () => Promise<boolean>;
  /** The settings are those of a household, not of the whole installation. */
  readonly ofHousehold: boolean;
}

/** The engines and their keys, the engine for each kind of photo, the monthly limits and this month's usage. */
export function SettingsView({ admin, settings, usage, problem, busy, onRefresh, ofHousehold }: SettingsViewProps) {
  const texts = useTexts();
  const { t } = texts;
  const about = [
    ...(['aboutBill', 'aboutLimit', 'aboutPhotos', 'aboutLogin'] as const).map((key) => t(`recognition.settings.${key}`)),
    ...(ofHousehold ? [t('recognition.household.about')] : []),
  ];
  const noEngines = ofHousehold ? 'recognition.household.noEngines' : 'recognition.settings.noEngines';
  return (
    <Stack spacing={4} sx={{ p: 2 }}>
      {problem !== null && (
        <Stack spacing={1}>
          <ProblemAlert problem={{ ...problem, text: `${problem.text} ${t('recognition.settings.failure.stale')}` }} />
          <div>
            <Button variant="outlined" disabled={busy} onClick={() => void onRefresh()}>
              {t('inventory.tryAgain')}
            </Button>
          </div>
        </Stack>
      )}
      <section aria-labelledby="recognition-about">
        <Typography id="recognition-about" variant="h6" component="h2">
          {t('recognition.settings.about')}
        </Typography>
        <Stack component="ul" spacing={1} sx={{ m: 0, pl: 2.5 }}>
          {about.map((text) => (
            <Typography key={text} component="li" variant="body2">
              {text}
            </Typography>
          ))}
        </Stack>
      </section>
      <Stack component="section" spacing={1.5} aria-labelledby="recognition-engines">
        <Typography id="recognition-engines" variant="h6" component="h2">
          {t('recognition.settings.engines')}
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {t(settings.engines.length === 0 ? noEngines : 'recognition.settings.test.hint')}
        </Typography>
        {settings.engines.map((engine) => (
          <EngineCard key={engine.name} engine={engine} admin={admin} ofHousehold={ofHousehold} onChanged={onRefresh} />
        ))}
      </Stack>
      <ChoicesForm settings={settings} currency={usage.ok ? usage.value.currency : ''} admin={admin} onSaved={onRefresh} />
      <Stack component="section" spacing={1} aria-labelledby="recognition-usage">
        <Typography id="recognition-usage" variant="h6" component="h2">
          {usage.ok
            ? t('recognition.settings.usage', { month: texts.formatMonth(usage.value.month) })
            : t('recognition.settings.usageOnly')}
        </Typography>
        {usage.ok ? <UsageView usage={usage.value} settings={settings} /> : <ProblemAlert problem={describeAdminFailure(usage, texts)} />}
        <div>
          <Button disabled={busy} onClick={() => void onRefresh()}>
            {t('inventory.refresh')}
          </Button>
        </div>
      </Stack>
    </Stack>
  );
}
