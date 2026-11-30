"use client";

import { useMemo } from "react";
import { useAppState } from "./app-state";
import { buildCreativeHub } from "@/lib/creative-hub";

export function useHub(accountId: string = "all") {
  const { ds, settings, rules, platform, finishedLevas } = useAppState();
  return useMemo(
    () => (ds ? buildCreativeHub(ds, settings, rules, { accountId, platform }, finishedLevas) : null),
    [ds, settings, rules, platform, accountId, finishedLevas],
  );
}
