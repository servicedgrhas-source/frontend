"use client";

import { Suspense } from "react";
import { type ColonneImprimee, ImpressionListe } from "@/components/impression-liste";
import { Chargement } from "@/components/ui";

interface Retenu {
  nom: string;
  naissance: string;
  age: number | null;
  horsLimite: boolean;
  lieu: string | null;
  diplome: string;
  promotion?: string | null;
  cycle: string | null;
  specialite?: string | null;
  souhaite1?: string | null;
  souhaite2?: string | null;
  souhaite3?: string | null;
  departement: string | null;
  etablissement: string | null;
  /** Origine regroupée : donnée à la DGRHAS seulement. */
  origine?: string | null;
}

const age = (l: { age: number | null; horsLimite: boolean }) =>
  l.age === null ? "—" : <span className={l.horsLimite ? "font-bold text-red-700" : ""}>{l.age}</span>;

const COLONNES: ColonneImprimee<Retenu>[] = [
  { titre: "N°", largeur: 3, valeur: (_l, i) => i + 1, droite: true },
  { titre: "Noms et prénoms", largeur: 13, valeur: (l) => l.nom },
  { titre: "Date de naissance", largeur: 6.6, valeur: (l) => l.naissance || "—" },
  { titre: "Âge", largeur: 3.2, valeur: age, droite: true },
  { titre: "Lieu de naissance", largeur: 6.8, valeur: (l) => l.lieu ?? "—" },
  { titre: "Diplôme", largeur: 8, valeur: (l) => l.diplome },
  { titre: "Promo.", largeur: 5, valeur: (l) => l.promotion ?? "—" },
  { titre: "Cycle", largeur: 6.8, valeur: (l) => l.cycle ?? "—" },
  { titre: "Spécialité", largeur: 8.2, valeur: (l) => <span className="break-words">{l.specialite ?? "—"}</span> },
  { titre: "Dép. souhaité 1", largeur: 6.7, valeur: (l) => l.souhaite1 ?? "—" },
  { titre: "Dép. souhaité 2", largeur: 6.7, valeur: (l) => l.souhaite2 ?? "—" },
  { titre: "Dép. souhaité 3", largeur: 6.7, valeur: (l) => l.souhaite3 ?? "—" },
  { titre: "Dép. retenu", largeur: 6.7, valeur: (l) => l.departement ?? "à placer" },
  { titre: "Établissement", largeur: 7.5, valeur: (l) => l.etablissement ?? "—" },
  { titre: "Origine", largeur: 5.1, valeur: (l) => l.origine ?? "" },
];
const sousTitre = (d: Record<string, unknown>) => String(d.sousTitre ?? "");
const arrete = (n: number) => `Arrêtée la présente liste à ${n.toLocaleString("fr-FR")} retenu(s).`;

/** Liste des retenus de l'enrôlement, avec l'âge au 31 décembre (DG, 12/11/2026). */
export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <ImpressionListe chemin="/enrolement/listes/retenus/json" titre="LISTE DES RETENUS DE L’ENRÔLEMENT" sousTitre={sousTitre} colonnes={COLONNES} arrete={arrete} pied="Liste des retenus" />
    </Suspense>
  );
}
