import Alert from '@mui/material/Alert';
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
import { StaleProblem } from './StaleProblem';
import { isLimitReached } from './status';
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
}

/**
 * For whoever runs the installation: the engines and their keys, the engine for each kind of photo, the monthly limits and
 * this month's usage. What the owner of a household sees is in `HouseholdSettings`.
 */
export function SettingsView({ admin, settings, usage, problem, busy, onRefresh }: SettingsViewProps) {
  const texts = useTexts();
  const { t } = texts;
  return (
    <Stack spacing={4} sx={{ p: 2 }}>
      {problem !== null && <StaleProblem problem={problem} busy={busy} onAgain={() => void onRefresh()} />}
      <section aria-labelledby="recognition-about">
        <Typography id="recognition-about" variant="h6" component="h2">
          {t('recognition.settings.about')}
        </Typography>
        <Stack component="ul" spacing={1} sx={{ m: 0, pl: 2.5 }}>
          {(['aboutBill', 'aboutLimit', 'aboutPhotos', 'aboutLogin'] as const).map((key) => (
            <Typography key={key} component="li" variant="body2">
              {t(`recognition.settings.${key}`)}
            </Typography>
          ))}
          <Typography component="li" variant="body2">
            {t('recognition.privacy')}
          </Typography>
        </Stack>
      </section>
      <Stack component="section" spacing={1.5} aria-labelledby="recognition-engines">
        <Typography id="recognition-engines" variant="h6" component="h2">
          {t('recognition.settings.engines')}
        </Typography>
        <Typography variant="body2" color="textSecondary">
          {t(settings.engines.length === 0 ? 'recognition.settings.noEngines' : 'recognition.settings.test.hint')}
        </Typography>
        {settings.engines.map((engine) => (
          <EngineCard
            key={engine.name}
            engine={engine}
            ofHousehold={false}
            onSave={async (key) => {
              const saved = await admin.setKey(engine.name, key);
              return saved.ok ? { ok: true, value: null } : saved;
            }}
            onTest={() => admin.test(engine.name)}
            onRemove={() => admin.removeKey(engine.name)}
            onChanged={onRefresh}
          />
        ))}
      </Stack>
      <ChoicesForm settings={settings} currency={usage.ok ? usage.value.currency : ''} admin={admin} onSaved={onRefresh} ofHousehold={false} />
      <Stack component="section" spacing={1} aria-labelledby="recognition-usage">
        <Typography id="recognition-usage" variant="h6" component="h2">
          {usage.ok
            ? t('recognition.settings.usage', { month: texts.formatMonth(usage.value.month) })
            : t('recognition.settings.usageOnly')}
        </Typography>
        {usage.ok ? <UsageView usage={usage.value} /> : <ProblemAlert problem={describeAdminFailure(usage, texts)} />}
        {usage.ok && isLimitReached(settings, usage.value) && <Alert severity="warning">{t('recognition.settings.limitReached')}</Alert>}
        <div>
          <Button disabled={busy} onClick={() => void onRefresh()}>
            {t('inventory.refresh')}
          </Button>
        </div>
      </Stack>
    </Stack>
  );
}
