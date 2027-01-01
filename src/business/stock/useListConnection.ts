import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AccountFailure, Household } from '../../account/api';
import { describePartyFailure } from '../../account/partyFailures';
import type { ListConnection } from '../../inventory/ConnectLists';
import { useOnReturn } from '../../inventory/useOnReturn';
import { useSharedTexts } from '../../i18n/context';
import type { BusinessSession } from '../BusinessSession';
import { createLists, type BusinessList } from '../day/listClient';

/** The lists of a business, and how one is connected to its stock; undefined for staff, whose lists they are not. */
export function useListConnection(session: BusinessSession, business: Household): ListConnection | undefined {
  const texts = useSharedTexts();
  const api = useMemo(() => createLists(business.id, session.sender()), [business.id, session]);
  const isStaff = business.role === 'staff';
  const [lists, setLists] = useState<readonly BusinessList[] | null>(null);

  const read = useCallback(async (): Promise<void> => {
    const result = isStaff ? null : await api.lists();
    if (result?.ok === true) {
      setLists(result.value);
    }
  }, [api, isStaff]);
  useEffect(() => {
    void read(); // eslint-disable-line react-hooks/set-state-in-effect -- it is set once the server has answered
  }, [read]);
  useOnReturn(
    useCallback(() => {
      void read();
    }, [read]),
  );

  if (isStaff) {
    return undefined;
  }
  const settle = async (call: Promise<{ readonly ok: true; readonly value: BusinessList } | AccountFailure>): Promise<string | null> => {
    const result = await call;
    if (!result.ok) {
      void read(); // it may have ended meanwhile
      return describePartyFailure(result, texts);
    }
    const { value } = result;
    setLists((current) => [value, ...(current ?? []).filter(({ id }) => id !== value.id)]);
    return null;
  };
  return { lists, connect: ({ id }) => settle(api.connect(id)), make: (id, name) => settle(api.register(id, name)) };
}
