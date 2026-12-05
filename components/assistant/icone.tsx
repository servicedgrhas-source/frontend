"use client";

import Image from "next/image";
import Link from "next/link";
import { cx } from "@/components/ui";
import { useApi } from "@/lib/api";

export interface EtatAssistant {
  cle: boolean;
  active: boolean;
  prete: boolean;
  /** Allumé, mais les questions du jour sont toutes utilisées : reprend demain (05/12/2026). */
  enPause?: boolean;
  modele: string;
  limite: number;
  envoyees: number;
  peutActiver: boolean;
  /** Voit l'icône même éteinte : le DG, et le compte créé par le système au tout début. */
  visibleEteint?: boolean;
}

/** Le nom de l'assistant, et ce qu'il veut dire (01/12/2026). */
export const SIRHAS = "SIRHAS";
export const SIRHAS_EN_ENTIER = "Système Intelligent des Ressources Humaines et de l’Administration Scolaire";

/** La photo de profil de SIRHAS : les armoiries. */
export function PhotoSirhas({ taille = 40, className }: { taille?: number; className?: string }) {
  return (
    <span className={cx("flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-doux ring-1 ring-zinc-200", className)} style={{ width: taille, height: taille }}>
      <Image src="/armoiries-transparent.png" alt="" width={taille * 2} height={taille * 2} className="size-[78%] object-contain" />
    </span>
  );
}

export const useEtatAssistant = () => useApi<EtatAssistant>("/assistant/ia");

/** Pages dont les boutons d'enregistrement sont collés en bas : l'icône passe au-dessus. */
const PAGES_BARRE_EN_BAS = [/^\/administration\/(droits|menu)$/, /^\/personnel\/agents\/\d+$/];

/**
 * L'icône de l'assistant, en bas à droite de toutes les pages du DG et de l'administrateur
 * (01/12/2026) : elle ouvre la page où l'on pose ses questions. Les armoiries ; en gris : éteint.
 */
export function IconeAssistant({ chemin }: { chemin: string }) {
  const { donnees: e } = useEtatAssistant();
  // Éteint : le DG la voit (pour l'allumer), et le compte créé par le système au tout début
  if (chemin === "/assistant" || !e || (!e.active && !e.visibleEteint)) return null;
  const titre = e.prete ? "Poser une question à SIRHAS" : e.enPause ? "SIRHAS en pause jusqu’à demain (questions du jour utilisées)" : "SIRHAS (éteint)";
  return (
    <Link
      href="/assistant"
      title={titre}
      aria-label={titre}
      className={cx(
        "no-print fixed right-4 z-40 flex size-14 items-center justify-center rounded-full text-white shadow-xl transition hover:scale-105",
        PAGES_BARRE_EN_BAS.some((x) => x.test(chemin)) ? "bottom-24" : "bottom-4",
        e.prete ? "bg-marque-600" : "bg-zinc-400",
      )}
    >
      <PhotoSirhas taille={50} className={e.prete ? undefined : "grayscale"} />
    </Link>
  );
}
