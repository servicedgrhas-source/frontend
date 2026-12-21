"use client";

import { Suspense } from "react";
import { type ColonneImprimee, ImpressionListe } from "@/components/impression-liste";
import { Chargement } from "@/components/ui";

interface Rubrique {
  partie: string;
  rubrique: string;
  obligation: string;
}

const COLONNES: ColonneImprimee<Rubrique>[] = [
  { titre: "N°", largeur: 5, valeur: (_l, i) => i + 1, droite: true },
  { titre: "Partie de la fiche", largeur: 22, valeur: (l) => l.partie },
  { titre: "Rubrique demandée", largeur: 35, valeur: (l) => <strong>{l.rubrique}</strong> },
  { titre: "Obligation", largeur: 38, valeur: (l) => l.obligation },
];
const sousTitre = (d: Record<string, unknown>) => String(d.sousTitre ?? "");
const fin = (_n: number, d: Record<string, unknown>) => String(d.fin ?? "");

/**
 * Rubriques recensées sur le terrain, imprimables (DG, 21/12/2026) : pour que les agents sachent ce
 * que les recenseurs vont leur demander. Le choix enregistré (celui des téléphones), en A4 portrait.
 */
export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <ImpressionListe chemin="/recensement/configuration/terrain/json" titre="RUBRIQUES RECENSÉES SUR LE TERRAIN" sousTitre={sousTitre} colonnes={COLONNES} arrete={fin} pied="Rubriques recensées sur le terrain" portrait sansDirection />
    </Suspense>
  );
}
