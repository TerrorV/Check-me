// Runs the repo's own ESLint configuration, so this also checks which folders the rule covers.
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const eslint = new ESLint();

async function hardCoded(jsx: string, filePath = 'src/screens/Probe.tsx'): Promise<string[]> {
  const [result] = await eslint.lintText(`export const Probe = ({ t, x }: any) => ${jsx};\n`, { filePath });
  return result.messages.filter((message) => message.ruleId === 'local/no-hard-coded-text').map((message) => message.message);
}

// The first run loads the configuration and its plugins, which can take longer than one test may.
beforeAll(() => hardCoded('null'), 60_000);

describe('no-hard-coded-text', () => {
  it.each([
    '<p>Nothing left to get.</p>',
    '<p>Няма нищо за купуване.</p>',
    "<p>{'Done'}</p>",
    "<p>{x ? t('add') : 'Add'}</p>",
    "<p>{x && 'done'}</p>",
    '<p>{`Done (${x})`}</p>',
    '<button aria-label="add" />',
    "<button aria-label={x ? 'Open' : t('close')} />",
    '<button aria-label={`Edit ${x}`} />',
    '<Field label="quantity" />',
    "<Field helperText={x ?? 'Wrong'} />",
    '<Row caption="Bought" />',
    "<Menu slotProps={{ list: { 'aria-label': 'languages' } }} />",
  ])('refuses %s', async (jsx) => {
    expect(await hardCoded(jsx)).toHaveLength(1);
  });

  it.each([
    "<p>{t('list.empty')} ({x}) · {' '}</p>",
    "<button aria-label={t('list.edit', { name: x })} color=\"inherit\" type=\"submit\" />",
    "<p id=\"title\" className={x ? 'done' : 'open'}>{x === 'done' ? t('a') : t('b')}</p>",
    '<a href={`https://example.com/${x}`} rel="noreferrer">{x}</a>',
    "<Box sx={{ display: 'flex' }} slotProps={{ htmlInput: { inputMode: 'decimal' } }}>1 / 2</Box>",
  ])('accepts %s', async (jsx) => {
    expect(await hardCoded(jsx)).toEqual([]);
  });

  it('covers all of src/ and not the tests', async () => {
    const text = '<p>Text</p>';
    for (const file of ['src/App.tsx', 'src/i18n/Probe.tsx', 'src/inventory/Probe.tsx', 'src/photo/Probe.tsx', 'src/new/part/Probe.tsx']) {
      expect(await hardCoded(text, file), file).toHaveLength(1);
    }
    expect(await hardCoded(text, 'src/screens/probe.test.tsx')).toEqual([]);
  });
});
