// What someone reads who has reached a limit of the server (CM-142; accounts-v1.md, "Limits"), in both apps and every language.
import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { button, choose, freshBrowserPerTest, gateway, openHousehold, openPortal, signInAs, user } from '../test/accountPages';
import { businessLanguages } from '../business/texts';
import type { AccountFailure } from './api';
import { describePartyFailure } from './partyFailures';

freshBrowserPerTest();
await businessLanguages.load('en');

const hour = 3600;

interface Words {
  readonly household: string;
  readonly newHousehold: string;
  readonly newBusiness: string;
  readonly create: string;
  readonly newList: string;
  readonly name: string;
  readonly parties: string;
  readonly inADay: string;
  readonly documents: string;
  readonly owned: string;
  readonly options: string;
  readonly makeOwner: string;
}

const spoken: [Language, Words][] = [
  [
    'en',
    {
      household: 'Household',
      newHousehold: 'New household',
      newBusiness: 'New business',
      create: 'Create',
      newList: 'New list',
      name: 'Name',
      parties: 'You own as many households and businesses as one person can. To make another one, first give one of them another owner and leave it.',
      inADay: 'You have made as many households and businesses in one day as one person can. Try again in 18 hours.',
      documents: 'There is no room for another list or store: there are as many as there can be. Those that have ended count too. Use one of those you have.',
      owned: 'This person already owns as many households and businesses as one person can.',
      options: 'Options for Boris',
      makeOwner: 'Make owner',
    },
  ],
  [
    'bg',
    {
      household: 'Домакинство',
      newHousehold: 'Ново домакинство',
      newBusiness: 'Нова фирма',
      create: 'Създай',
      newList: 'Нов списък',
      name: 'Име',
      parties: 'Вече притежаваш толкова домакинства и фирми, колкото може един човек. За да създадеш още, първо направи друг човек собственик на някое от тях и го напусни.',
      inADay: 'За един ден създаде толкова домакинства и фирми, колкото може един човек. Опитай пак след 18 часа.',
      documents: 'Няма място за още един списък или магазин: вече са толкова, колкото може да има. Броят се и закритите. Използвай някой от тези, които имаш.',
      owned: 'Този човек вече притежава толкова домакинства и фирми, колкото може един човек.',
      options: 'Възможности за „Boris“',
      makeOwner: 'Направи собственик',
    },
  ],
  [
    'es',
    {
      household: 'Hogar',
      newHousehold: 'Hogar nuevo',
      newBusiness: 'Negocio nuevo',
      create: 'Crear',
      newList: 'Lista nueva',
      name: 'Nombre',
      parties: 'Ya eres propietario de tantos hogares y negocios como puede tener una persona. Para crear otro, primero haz propietario de uno de ellos a otra persona y sal de él.',
      inADay: 'En un día has creado tantos hogares y negocios como puede crear una persona. Inténtalo de nuevo dentro de 18 horas.',
      documents: 'No cabe otra lista ni otra tienda: ya hay tantas como puede haber. Las cerradas también cuentan. Usa una de las que tienes.',
      owned: 'Esta persona ya es propietaria de tantos hogares y negocios como puede tener una persona.',
      options: 'Opciones de «Boris»',
      makeOwner: 'Hacer propietario',
    },
  ],
];

describe.each(spoken)('in %s', (language, words) => {
  const dialog = async () => within(await screen.findByRole('dialog'));
  /** Names what is to be made and tries, once for each refusal. */
  const isRefused = async (refusals: readonly (readonly [() => void, string])[]) => {
    await user.type((await dialog()).getByRole('textbox', { name: words.name }), 'Cabin');
    for (const [refuse, text] of refusals) {
      refuse();
      await user.click((await dialog()).getByRole('button', { name: words.create }));
      expect(await (await dialog()).findByText(text)).toBeInTheDocument();
    }
  };
  const forParties = [
    [() => gateway.refusals.set('POST /parties', { status: 409, code: 'too_many_parties' }), words.parties],
    [() => gateway.refusals.set('POST /parties', { status: 429, code: 'too_many_new_parties', retryAfter: 17.2 * hour }), words.inADay],
  ] as const;

  it('says why there is no further household, list or owner', async () => {
    localStorage.setItem(languageKey, language);
    const home = gateway.household('Home', ['Ana', 'Boris']);
    await signInAs('Ana');
    await user.click(await screen.findByRole('link', { name: words.household }));
    await user.click(await button(words.newHousehold));
    await isRefused(forParties);
    await user.keyboard('{Escape}');

    gateway.refusals.set(`PATCH /parties/${home}/members/${gateway.accountId('Boris')}`, { status: 409, code: 'too_many_parties' });
    await user.click(await button(words.options));
    await user.click(await screen.findByRole('menuitem', { name: words.makeOwner }));
    expect(await screen.findByText(words.owned)).toBeInTheDocument();

    window.location.hash = '#/lists';
    await screen.findByRole('heading', { name: 'Home' });
    await user.click((await screen.findAllByRole('button', { name: words.newList })).at(-1) as HTMLElement);
    await isRefused([[() => (gateway.refusing = { call: /^PUT .*\/documents\//, status: 409, code: 'too_many_documents' }), words.documents]]);
  });

  it('says why there is no further business', async () => {
    localStorage.setItem(languageKey, language);
    gateway.signIn('Ana');
    openPortal('');
    await user.click(await button(words.newBusiness));
    await isRefused(forParties);
  });
});

describe('when to try again', () => {
  const limited: AccountFailure = { ok: false, status: 429, code: 'rate_limited' };
  const inOneDay: AccountFailure = { ok: false, status: 429, code: 'too_many_new_parties' };

  it.each([
    [limited, undefined, 'Too many tries. Wait a minute and try again.'],
    [limited, 60, 'Too many tries. Wait a minute and try again.'],
    [limited, 61, 'Too many tries. Try again in 2 minutes.'],
    [limited, 59 * 60, 'Too many tries. Try again in 59 minutes.'],
    [limited, hour, 'Too many tries. Try again in 1 hour.'],
    [limited, hour + 1, 'Too many tries. Try again in 2 hours.'],
    [inOneDay, undefined, 'You have made as many households and businesses in one day as one person can. Try again tomorrow.'],
    [inOneDay, 20, 'You have made as many households and businesses in one day as one person can. Try again in 1 minute.'],
    [inOneDay, 24 * hour, 'You have made as many households and businesses in one day as one person can. Try again in 24 hours.'],
  ])('is never too early (%#)', async (failure, seconds, text) => {
    const { t } = await loadLanguage('en');
    const wait = seconds === undefined ? {} : { retryAfterMs: seconds * 1000 };
    expect(describePartyFailure({ ...failure, ...wait }, { t } as Parameters<typeof describePartyFailure>[1])).toBe(text);
  });

  it('comes from the answer of the server', async () => {
    await signInAs('Ana');
    gateway.refusals.set('PATCH /me', { status: 429, code: 'rate_limited', retryAfter: 5 * 60 });
    await openHousehold();
    await choose('Change your name');
    await user.type(await screen.findByLabelText('Name'), 'B{Enter}');
    expect(await screen.findByText('Too many tries. Try again in 5 minutes.')).toBeInTheDocument();
  });
});
