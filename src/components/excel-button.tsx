"use client";

import { Download, FileText } from "lucide-react";
import { useUi } from "@/lib/data/store";

const LOOK = "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-text transition-colors hover:bg-surface-2";

/** Downloads the list as .xlsx for the branch chosen in the top bar. */
export function ExcelButton({ name, params }: { name: string; params?: Record<string, string | number> }) {
  const { branchId } = useUi();
  const q = new URLSearchParams({ filial: branchId, ...Object.fromEntries(Object.entries(params ?? {}).map(([k, v]) => [k, String(v)])) });
  return (
    <a href={`/export/${name}?${q}`} download className={LOOK}>
      <Download size={16} aria-hidden="true" /> Excel
    </a>
  );
}

/** Downloads the chosen month's report as a PDF, for the branch chosen in the top bar. */
export function ReportButton({ name, year, month }: { name: string; year: number; month: number }) {
  const { branchId } = useUi();
  const q = new URLSearchParams({ oy: `${year}-${String(month).padStart(2, "0")}`, filial: branchId });
  return (
    <a href={`/hisobot/${name}?${q}`} download className={LOOK}>
      <FileText size={16} aria-hidden="true" /> Hisobot (PDF)
    </a>
  );
}
