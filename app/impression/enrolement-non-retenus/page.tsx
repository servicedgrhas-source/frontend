"use client";

import { Suspense } from "react";
import { type ColonneImprimee, ImpressionListe } from "@/components/impression-liste";
import { Chargement } from "@/components/ui";

interface NonRetenu {
  nom: string;
  naissance: string;
  age: number | null;
  horsLimite: boolean;
  diplome: string;
  promotion?: string | null;
  cycle: string | null;
  specialite?: string | null;
  souhaite1?: string | null;
  souhaite2?: string | null;
  souhaite3?: string | null;
  motif: string;
  observation?: string | null;
  decision: string | null;
  /** Origine regroupée : donnée à la DGRHAS seulement. */
  origine?: string | null;
}

const COLONNES: ColonneImprimee<NonRetenu>[] = [
  { titre: "N°", largeur: 5, valeur: (_l, i) => i + 1, droite: true },
  { titre: "Noms et prénoms", largeur: 22, valeur: (l) => l.nom },
  { titre: "Date de naissance", largeur: 9, valeur: (l) => l.naissance || "—" },
  { titre: "Âge", largeur: 5, valeur: (l) => (l.age === null ? "—" : <span className={l.horsLimite ? "font-bold text-red-700" : ""}>{l.age}</span>), droite: true },
  { titre: "Diplôme", largeur: 11, valeur: (l) => l.diplome },
  { titre: "Promotion", largeur: 6, valeur: (l) => l.promotion ?? "—" },
  { titre: "Cycle", largeur: 8, valeur: (l) => l.cycle ?? "—" },
  { titre: "Spécialité", largeur: 9, valeur: (l) => l.specialite ?? "—" },
  { titre: "Département souhaité 1", largeur: 7, valeur: (l) => l.souhaite1 ?? "—" },
  { titre: "Département souhaité 2", largeur: 7, valeur: (l) => l.souhaite2 ?? "—" },
  { titre: "Département souhaité 3", largeur: 7, valeur: (l) => l.souhaite3 ?? "—" },
  { titre: "Motif (où il est déjà connu)", largeur: 18, valeur: (l) => l.motif },
  { titre: "Observation saisie", largeur: 9, valeur: (l) => l.observation ?? "—" },
  { titre: "Décidé par", largeur: 9, valeur: (l) => l.decision ?? "—" },
  { titre: "Origine", largeur: 8, valeur: (l) => l.origine ?? "" },
];
const sousTitre = (d: Record<string, unknown>) => String(d.sousTitre ?? "");
const arrete = (n: number) => `Arrêtée la présente liste à ${n.toLocaleString("fr-FR")} non retenu(s).`;

/** Liste des non retenus de l'enrôlement : déjà connus ailleurs et autres motifs (DG, 16/11/2026). */
export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <ImpressionListe chemin="/enrolement/listes/non-retenus/json" titre="LISTE DES NON RETENUS DE L’ENRÔLEMENT" sousTitre={sousTitre} colonnes={COLONNES} arrete={arrete} pied="Liste des non retenus" />
    </Suspense>
  );
}
