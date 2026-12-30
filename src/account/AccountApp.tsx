import App, { type AppProps } from '../App';
import type { AccountSession } from './AccountSession';
import { useAccount } from './useAccount';

interface AccountAppProps extends Omit<AppProps, 'store' | 'stores' | 'receipts' | 'account'> {
  readonly account: AccountSession;
}

/** The app with the data of whoever is signed in. For another person it starts anew: nothing on screen is carried over. */
export function AccountApp({ account, ...props }: AccountAppProps) {
  const { data } = useAccount(account);
  return data === null ? null : <App key={data.owner} {...props} account={account} store={data.store} stores={data.stores} receipts={data.receipts} />;
}
