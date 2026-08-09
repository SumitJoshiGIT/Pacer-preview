"use client";

import { useCallback, useEffect, useState } from "react";
import { authClient } from "./auth-client";

export interface LinkedAccount {
  id: string;
  providerId: string;
  accountId: string;
  createdAt: Date;
}

/** Shared by SecuritySection (needs to know if a "credential" account exists)
 * and ConnectedAccountsSection (renders/links/unlinks the full list). */
export function useLinkedAccounts() {
  const [accounts, setAccounts] = useState<LinkedAccount[] | null>(null);

  const refetch = useCallback(async () => {
    const { data } = await authClient.listAccounts();
    setAccounts(data ?? []);
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { accounts, refetch };
}
