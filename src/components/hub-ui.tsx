"use client";

import { Pill } from "./ui";
import { LEVA_STATUS_LABEL, STATUS_LABEL, type CreativeStatus, type LevaRow } from "@/lib/creative-hub";

export function LevaStatusPill({ s }: { s: LevaRow["status"] }) {
  return <Pill tone={s === "finalizada" ? "green" : s === "em_teste" ? "amber" : "gray"}>{LEVA_STATUS_LABEL[s]}</Pill>;
}

export function CreativeStatusPill({ s }: { s: CreativeStatus }) {
  const tone = s === "campeao" ? "violet" : s === "validado" ? "green" : s === "em_teste" ? "amber" : s === "reprovado" ? "red" : "gray";
  return <Pill tone={tone}>{STATUS_LABEL[s]}</Pill>;
}
