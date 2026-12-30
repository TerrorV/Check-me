// "Our basket" of a household (CM-126), in the whole app with a fake gateway: the card on the page with the lists, once a
// week, and which list an idea goes on. The page itself: src/inventory/basketScreen.test.tsx.
import { beforeAll, describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey, languages, type Language } from '../i18n/languages';
import { basketNotesKey } from '../inventory/basketNotes';
import { button, freshBrowserPerTest, gateway, openPage, signInAs, user } from '../test/accountPages';
import { FakeBasket } from '../test/fakeBasket';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
const ham = { meat: ['Ham'] };

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => Promise.all([import('../inventory/InventorySection'), import('../inventory/InventoryLines')]));

const go = (hash: string) => act(() => void (window.location.hash = hash));
/** The line of the block above the lists, opened by a tap. */
const card = async (title = 'Our basket') => {
  const line = await screen.findByRole('region', { name: title });
  await user.click(within(line).getByRole('button', { expanded: false }));
  return line;
};
const insights = () => gateway.calls.filter(({ path }) => path.includes('/insights/')).map(({ path }) => path.split('/insights/')[1]);
/** Long enough for a card that is not to come. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

/** Ana in Home, whose list feeds the inventory, and with a basket of three weeks. */
async function openHome({ feeds = true, enabled = true } = {}) {
  const home = gateway.household('Home', ['Ana', 'Boris']);
  gateway.list(otherListId, home, [], { name: 'Party' });
  gateway.list(listId, home, ['milk'], { feedsInventory: feeds });
  const basket = new FakeBasket([['Ham'], ['Ham'], ['Ham']], ham);
  basket.enabled = enabled;
  gateway.baskets.set(home, basket);
  const page = await signInAs('Ana');
  go('#/lists');
  await screen.findByRole('link', { name: /^Groceries/ });
  return { page, home, basket };
}

describe('the card on the page with the lists', () => {
  it('leads to the page, and is gone until next week once that was opened', async () => {
    const { page, home } = await openHome();
    const link = within(await card()).getByRole('link', { name: 'Take a look' });
    expect(link).toHaveAttribute('href', '#/inventory/basket');
    await user.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Our basket' })).toBeInTheDocument();
    await screen.findAllByRole('article');
    const before = insights().length;
    go('#/lists');
    await screen.findByRole('link', { name: /^Groceries/ });
    await settle();
    expect(screen.queryByRole('region', { name: 'Our basket' })).not.toBeInTheDocument();
    expect(insights()).toHaveLength(before);
    page.close();

    // A week later.
    const key = `${basketNotesKey}@${gateway.accountId('Ana')}`;
    const notes = JSON.parse(localStorage.getItem(key) as string) as Record<string, object>;
    localStorage.setItem(key, JSON.stringify({ [home]: { ...notes[home], seenWeek: '2026-01-05' } }));
    openPage('#/lists');
    expect(await card()).toBeInTheDocument();
  });

  it('can be closed, for this household and this week', async () => {
    const { page } = await openHome();
    await user.click(within(await card()).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Our basket' })).not.toBeInTheDocument();
    page.close();
    openPage('#/lists');
    await screen.findByRole('link', { name: /^Groceries/ });
    await settle();
    expect(screen.queryByRole('region', { name: 'Our basket' })).not.toBeInTheDocument();
  });

  it.each([
    ['is switched off', { enabled: false }, ['settings']],
    ['has no list that feeds the inventory', { feeds: false }, []],
  ])('is not there while the household %s, and no product is read', async (_, options, asked) => {
    const { basket } = await openHome(options);
    await settle();
    expect(screen.queryByRole('region', { name: 'Our basket' })).not.toBeInTheDocument();
    expect(new Set(insights())).toEqual(new Set(asked));
    expect(basket.sent).toEqual([]);
  });

  it('is not there without purchases, or without an inventory', async () => {
    const { page, basket } = await openHome({ enabled: false });
    page.close();
    basket.enabled = true;
    basket.weeks = [];
    const next = openPage('#/lists');
    await waitFor(() => expect(insights()).toContain('basket'));
    await settle();
    expect(screen.queryByRole('region', { name: 'Our basket' })).not.toBeInTheDocument();
    next.close();
    gateway.hasInventory = false;
    openPage('#/lists');
    await screen.findByRole('link', { name: /^Groceries/ });
    await settle();
    expect(screen.queryByRole('region', { name: 'Our basket' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each<[Language, string, string]>([
    ['bg', 'Нашата кошница', 'Разгледай'],
    ['es', 'Nuestra cesta', 'Echar un vistazo'],
  ])('is worded in %s', async (language, title, look) => {
    localStorage.setItem(languageKey, language);
    expect(languages).toContain(language);
    await openHome();
    const found = await card(title);
    expect(within(found).getByRole('link', { name: look })).toBeInTheDocument();
  });
});

describe('an idea', () => {
  it('goes on the list that feeds the inventory, though another one was open', async () => {
    await openHome();
    go(`#/l/${otherListId}`);
    await screen.findByRole('heading', { level: 1, name: 'Party' });
    go('#/inventory/basket');
    const [idea] = await screen.findAllByRole('article');
    const name = idea.getAttribute('aria-label') as string;
    await user.click(within(idea).getByRole('button', { name: 'Add to the list' }));
    expect(await screen.findByText(`Added to “Groceries”: ${name}.`)).toBeInTheDocument();
    expect(await within(idea).findByRole('button', { name: 'On the list' })).toBeDisabled();
    await user.click(screen.getByRole('link', { name: 'Open the list' }));
    expect(await screen.findByRole('checkbox', { name })).not.toBeChecked();
    expect(await screen.findByRole('checkbox', { name: 'milk' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Groceries' })).toBeInTheDocument();
  });

  it('has nowhere to go without a list, and says where to make one', async () => {
    const home = gateway.household('Home', ['Ana']);
    gateway.baskets.set(home, new FakeBasket([['Ham'], ['Ham'], ['Ham']], ham));
    await signInAs('Ana');
    go('#/inventory/basket');
    expect(await screen.findByText(/^There is no list to add to yet\./)).toBeInTheDocument();
    for (const add of screen.getAllByRole('button', { name: 'Add to the list' })) {
      expect(add).toBeDisabled();
    }
  });
});

it('is the same for every member, who can also switch it and sort', async () => {
  const { page, basket } = await openHome();
  page.close();
  gateway.signIn('Boris');
  await openPage('').started;
  await button('Open list'); // somebody else starts at the lists
  go('#/inventory/basket');
  await user.click(await screen.findByRole('button', { name: 'Ham' }));
  await user.click(await screen.findByRole('button', { name: 'Other food' }));
  await waitFor(() => expect(basket.groups.get('ham')).toBe('otherFood'));
  await user.click(await button('Switch off “Our basket”'));
  expect(await button('Switch on for the household')).toBeInTheDocument();
  expect(basket.enabled).toBe(false);
});
