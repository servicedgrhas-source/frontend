"use client";

import { MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { cx } from "@/components/ui";
import { useApi } from "@/lib/api";

export interface EtatAssistant {
  cle: boolean;
  active: boolean;
  prete: boolean;
  modele: string;
  limite: number;
  envoyees: number;
  peutActiver: boolean;
  /** Voit l'icône même éteinte : le DG, et le compte créé par le système au tout début. */
  visibleEteint?: boolean;
}

export const useEtatAssistant = () => useApi<EtatAssistant>("/assistant/ia");

/** Pages dont les boutons d'enregistrement sont collés en bas : l'icône passe au-dessus. */
const PAGES_BARRE_EN_BAS = [/^\/administration\/(droits|menu)$/, /^\/personnel\/agents\/\d+$/];

/**
 * L'icône de l'assistant, en bas à droite de toutes les pages du DG et de l'administrateur
 * (01/12/2026) : elle ouvre la page où l'on pose ses questions. Grise : éteint.
 */
export function IconeAssistant({ chemin }: { chemin: string }) {
  const { donnees: e } = useEtatAssistant();
  // Éteint : le DG la voit (pour l'allumer), et le compte créé par le système au tout début
  if (chemin === "/assistant" || !e || (!e.active && !e.visibleEteint)) return null;
  const titre = e.prete ? "Poser une question" : "Assistant (éteint)";
  return (
    <Link
      href="/assistant"
      title={titre}
      aria-label={titre}
      className={cx(
        "no-print fixed right-4 z-40 flex size-14 items-center justify-center rounded-full text-white shadow-xl transition hover:scale-105",
        PAGES_BARRE_EN_BAS.some((x) => x.test(chemin)) ? "bottom-24" : "bottom-4",
        e.prete ? "bg-marque-600 hover:bg-marque-700" : "bg-zinc-400 hover:bg-zinc-500",
      )}
    >
      <MessageCircleQuestion className="size-7" />
    </Link>
  );
}
