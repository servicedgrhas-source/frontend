"use client";

import { PenLine } from "lucide-react";
import { useContenuPortail } from "@/lib/portail";

/**
 * Emplacement d'un texte ou d'un nom que la DGRHAS doit fournir (Administration › Site public).
 * Pendant que le contenu se charge, une barre grise : « à compléter » ne clignote pas avant le texte.
 */
export function ACompleter({ quoi, sombre = false }: { quoi?: string; sombre?: boolean }) {
  if (!useContenuPortail()) return <span className={`inline-block h-4 w-32 animate-pulse rounded ${sombre ? "bg-white/10" : "bg-zinc-100"}`} aria-hidden />;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border border-dashed px-2 py-0.5 text-[12px] leading-snug font-medium ${
        sombre ? "border-white/30 bg-white/5 text-white/70" : "border-or-500/50 bg-or-50 text-or-700"
      }`}
    >
      <PenLine className="size-3.5 shrink-0" aria-hidden />
      <span>À compléter par la DGRHAS{quoi ? ` : ${quoi}` : ""}</span>
    </span>
  );
}

/** Bloc de texte encore vide : ce qui est attendu, en clair. */
export function BlocACompleter({ titre, attendu }: { titre: string; attendu: string }) {
  if (!useContenuPortail()) return <div className="h-28 animate-pulse rounded-2xl bg-zinc-100" aria-hidden />;
  return (
    <div className="rounded-2xl border border-dashed border-or-500/40 bg-or-50/60 p-5">
      <div className="flex items-center gap-2 text-[13px] font-semibold text-or-700">
        <PenLine className="size-4" aria-hidden /> À compléter par la DGRHAS
      </div>
      <p className="mt-1 text-[14px] font-semibold text-encre">{titre}</p>
      <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-600">{attendu}</p>
    </div>
  );
}
