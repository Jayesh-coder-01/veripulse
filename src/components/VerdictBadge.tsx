"use client";

import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { FactualVerdict, MediaAuthenticity } from "@/types/factcheck";

const VERDICT_STYLES: Record<
  FactualVerdict,
  { bg: string; text: string; border: string; icon: typeof CheckCircle2 }
> = {
  True: {
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200",
    icon: CheckCircle2,
  },
  "Mostly True": {
    bg: "bg-teal-50",
    text: "text-teal-800",
    border: "border-teal-200",
    icon: CheckCircle2,
  },
  Misleading: {
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200",
    icon: AlertTriangle,
  },
  False: {
    bg: "bg-rose-50",
    text: "text-rose-800",
    border: "border-rose-200",
    icon: XCircle,
  },
  Unverifiable: {
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-300",
    icon: HelpCircle,
  },
};

const AUTH_STYLES: Record<
  MediaAuthenticity,
  { bg: string; text: string; border: string }
> = {
  "Likely Authentic": {
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-200",
  },
  "AI-Assisted / Edited": {
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200",
  },
  "Likely AI-Generated": {
    bg: "bg-rose-50",
    text: "text-rose-800",
    border: "border-rose-200",
  },
  "No Provenance Data": {
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
  },
};

export function VerdictBadge({
  verdict,
  size = "md",
}: {
  verdict: FactualVerdict;
  size?: "sm" | "md" | "lg";
}) {
  const style = VERDICT_STYLES[verdict] || VERDICT_STYLES.Unverifiable;
  const Icon = style.icon;
  const sizeClass =
    size === "lg"
      ? "px-3.5 py-1.5 text-sm font-semibold gap-2"
      : size === "sm"
      ? "px-2 py-0.5 text-xs font-medium gap-1"
      : "px-2.5 py-1 text-xs font-semibold gap-1.5";

  return (
    <span
      className={`inline-flex items-center rounded-full border ${style.bg} ${style.text} ${style.border} ${sizeClass}`}
    >
      <Icon className={size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5"} />
      {verdict}
    </span>
  );
}

export function AuthenticityBadge({
  authenticity,
}: {
  authenticity: MediaAuthenticity;
}) {
  const style = AUTH_STYLES[authenticity] || AUTH_STYLES["No Provenance Data"];
  const Icon =
    authenticity === "Likely AI-Generated"
      ? ShieldAlert
      : authenticity === "No Provenance Data"
      ? Info
      : CheckCircle2;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${style.bg} ${style.text} ${style.border}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {authenticity}
    </span>
  );
}
