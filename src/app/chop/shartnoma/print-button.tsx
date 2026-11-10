"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";

export function PrintButton({ backHref }: { backHref: string }) {
  return (
    <>
      <Link href={backHref} className="inline-flex h-10 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-semibold hover:bg-neutral-50">
        <ArrowLeft size={16} aria-hidden="true" /> Orqaga
      </Link>
      <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0073d7] px-4 text-sm font-semibold text-white hover:bg-[#0060b5]">
        <Printer size={16} aria-hidden="true" /> Chop etish / PDF
      </button>
    </>
  );
}
