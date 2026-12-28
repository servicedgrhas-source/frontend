"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { type ColonneImprimee, ImpressionListe } from "@/components/impression-liste";
import { Chargement } from "@/components/ui";
import { CYCLES } from "@/lib/ecoles";

interface Ecole {
  nom: string;
  code?: string | null;
  cycle: string | null;
  inspection: string | null;
  localite: string | null;
  departement: string | null;
  classes: number;
  /** Élèves des classes de l'année, classes en pléthore, classes en déficit d'élèves. */
  eleves: number | null;
  trop: number;
  peu: number;
  salles: number;
  agents: number;
}

const COLONNES: ColonneImprimee<Ecole>[] = [
  { titre: "N°", largeur: 5, valeur: (_l, i) => i + 1, droite: true },
  { titre: "Code", largeur: 9, valeur: (l) => l.code ?? "—" },
  { titre: "École", largeur: 24, valeur: (l) => l.nom },
  { titre: "Cycle", largeur: 10, valeur: (l) => (l.cycle ? (CYCLES[l.cycle] ?? l.cycle) : "—") },
  { titre: "Inspection", largeur: 13, valeur: (l) => l.inspection ?? "—" },
  { titre: "Localité", largeur: 15, valeur: (l) => l.localite ?? "—" },
  { titre: "Département", largeur: 12, valeur: (l) => l.departement ?? "—" },
  { titre: "Classes", largeur: 5, valeur: (l) => l.classes, droite: true },
  { titre: "Salles", largeur: 5, valeur: (l) => l.salles, droite: true },
  { titre: "Agents", largeur: 7, valeur: (l) => l.agents, droite: true },
];
/** Filtre « pléthore / déficit d'élèves » : la feuille donne les élèves et le nombre de classes concernées. */
const avecEleves = (titre: string, valeur: (l: Ecole) => number): ColonneImprimee<Ecole>[] => [
  ...COLONNES.slice(0, 8),
  { titre: "Élèves", largeur: 6, valeur: (l) => l.eleves ?? "—", droite: true },
  { titre, largeur: 8, valeur, droite: true },
  ...COLONNES.slice(8),
];
const COLONNES_TROP = avecEleves("Classes en pléthore", (l) => l.trop);
const COLONNES_PEU = avecEleves("Classes en déficit", (l) => l.peu);
const sousTitre = (d: Record<string, unknown>) => String(d.sousTitre ?? "");
const arrete = (n: number) => `Arrêtée la présente liste à ${n.toLocaleString("fr-FR")} école(s).`;

function Liste() {
  const eleves = useSearchParams().get("eleves");
  const colonnes = eleves === "TROP" ? COLONNES_TROP : eleves === "PEU" ? COLONNES_PEU : COLONNES;
  return <ImpressionListe chemin="/etablissements/export/json" titre="LISTE DES ÉCOLES" sousTitre={sousTitre} colonnes={colonnes} arrete={arrete} pied="Liste des écoles" />;
}

/** Liste des écoles imprimable, avec les filtres choisis sur la page « Écoles et classes » (DG, 08/11/2026). */
export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <Liste />
    </Suspense>
  );
}
