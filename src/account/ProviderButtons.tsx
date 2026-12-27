import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import type { AccountSession } from './AccountSession';
import { useAccount } from './useAccount';

/** The ways to sign in this server offers; each leaves the app and comes back. */
export function ProviderButtons({ account }: { readonly account: AccountSession }) {
  const { providers } = useAccount(account);
  return (
    <Stack spacing={1}>
      {(providers ?? []).map((provider) => (
        <Button key={provider.name} variant="outlined" onClick={() => account.signIn(provider.name)}>
          {provider.displayName}
        </Button>
      ))}
    </Stack>
  );
}
