import { Briefcase, Building, Building2, FileText, Landmark, Layers, type LucideIcon, MapPin, ScanSearch, School, ShieldCheck, Users } from "lucide-react";

/**
 * Présentation de chaque niveau de structure (icône, couleurs). L'ordre d'affichage vient du serveur,
 * le même que dans l'organigramme : le rang donné par le DG, puis la préséance du niveau, puis le sigle.
 */
export interface TypeStructure {
  libelle: string;
  rang: number;
  icone: LucideIcon;
  /** Pastille de l'icône et étiquette du niveau. */
  pastille: string;
  etiquette: string;
}

const T = (libelle: string, rang: number, icone: LucideIcon, pastille: string, etiquette: string): TypeStructure => ({ libelle, rang, icone, pastille, etiquette });

export const TYPES_STRUCTURE: Record<string, TypeStructure> = {
  MINISTERE: T("Ministère", 0, Landmark, "bg-marque-700 text-white", "bg-marque-700 text-white"),
  CABINET: T("Cabinet", 1, Briefcase, "bg-or-100 text-or-700", "bg-or-100 text-or-700"),
  INSPECTION_GENERALE: T("Inspection générale", 2, ShieldCheck, "bg-rouge-100 text-rouge-600", "bg-rouge-100 text-rouge-600"),
  DIRECTION_GENERALE: T("Direction générale", 3, Building2, "bg-marque-100 text-marque-700", "bg-marque-50 text-marque-700"),
  ORGANISME_TUTELLE: T("Organisme sous tutelle", 3, Landmark, "bg-indigo-100 text-indigo-700", "bg-indigo-50 text-indigo-700"),
  DGRHAS: T("Direction générale", 3, Building2, "bg-marque-100 text-marque-700", "bg-marque-50 text-marque-700"),
  DIRECTION_CENTRALE: T("Direction centrale", 4, Building, "bg-sky-100 text-sky-700", "bg-sky-50 text-sky-700"),
  DIRECTION_DGRHAS: T("Direction", 4, Building, "bg-sky-100 text-sky-700", "bg-sky-50 text-sky-700"),
  SERVICE: T("Service", 5, Layers, "bg-violet-100 text-violet-700", "bg-violet-50 text-violet-700"),
  SERVICE_DGRHAS: T("Service", 5, Layers, "bg-violet-100 text-violet-700", "bg-violet-50 text-violet-700"),
  SERVICE_DEPARTEMENTAL: T("Service départemental", 8.5, Layers, "bg-orange-100 text-orange-700", "bg-orange-50 text-orange-700"),
  BUREAU: T("Bureau", 6, FileText, "bg-zinc-100 text-zinc-600", "bg-zinc-100 text-zinc-600"),
  BUREAU_DGRHAS: T("Bureau", 6, FileText, "bg-zinc-100 text-zinc-600", "bg-zinc-100 text-zinc-600"),
  DDEPPSA: T("Direction départementale", 7, MapPin, "bg-amber-100 text-amber-700", "bg-amber-50 text-amber-700"),
  INSPECTION: T("Inspection", 8, ScanSearch, "bg-teal-100 text-teal-700", "bg-teal-50 text-teal-700"),
  ETABLISSEMENT: T("Établissement scolaire", 9, School, "bg-lime-100 text-lime-700", "bg-lime-50 text-lime-700"),
  /** Regroupement affiché sous le ministère (pas une structure). */
  GROUPE: T("Regroupement", 7, Users, "bg-amber-100 text-amber-700", "bg-amber-50 text-amber-700"),
};
const INCONNU = T("Structure", 9, Building, "bg-zinc-100 text-zinc-600", "bg-zinc-100 text-zinc-600");
export const typeStructure = (t: string) => TYPES_STRUCTURE[t] ?? INCONNU;

/** « Statut d'activité » de celui qui n'a plus de poste et attend une affectation (28/12/2026). */
export const A_LA_DISPOSITION = "A_LA_DISPOSITION";

/** Poste de chef devenu vacant tout seul (29/12/2026) : qui l'a laissé, comment et quand. */
export interface DepartDuChef {
  id: number;
  nom: string;
  motif: "DISPOSITION" | "MUTE" | "RETRAITE" | "DECEDE" | "PARTI" | "INCONNU";
  le: string;
  /** Muté : où il est aujourd'hui. */
  vers?: string | null;
}
/** Un poste de chef que quelqu'un tient aujourd'hui, en clair (« Directeur d'école, EP Moungali 1 »). */
export interface PosteTenu {
  id: number;
  poste: string;
  /** Intérim tenu ailleurs que là où il est : changer de structure ne le lui retire pas. */
  ailleurs?: boolean;
}
/** Le poste de chef qu'un agent a laissé, encore vacant. */
export interface PosteLaisse {
  id: number;
  type: string;
  sigle: string;
  nom: string;
  poste: string;
  motif: DepartDuChef["motif"];
  le: string;
}
/** « Directeur d'école, EP Moungali 1 ». */
export const posteEnClair = (p: PosteLaisse) => `${p.poste}, ${p.type === "ETABLISSEMENT" ? p.nom : p.sigle || p.nom}`;

/** Libellé d'une ligne « Où sont rattachées les fiches » (aussi dans la liste du personnel). */
export function libelleRattachement(r: string) {
  if (r === "SANS_LIEU") return "Sans structure, mais un lieu de service est écrit sur la fiche";
  if (r === "SANS_RIEN") return "Sans structure et sans lieu de service écrit";
  if (r === "ETABLISSEMENT") return "Rattachées à une école (établissement scolaire)";
  if (r === A_LA_DISPOSITION) return "Sans poste, à la disposition de la DGRHAS ou d’une DDEPPSA";
  return `Rattachées à : ${typeStructure(r).libelle.toLowerCase()}`;
}

/**
 * Les lignes « Structures administratives, par type » du tableau de bord (DG, 04/12/2026) et les
 * structures que chacune compte : le Cabinet compte aussi les directions qui lui sont rattachées
 * (elles ne sont plus dans « Directions centrales »). Même règle que le serveur (tableau de bord).
 */
export const CATEGORIES_STRUCTURES: Record<string, { libelle: string; types: string[] }> = {
  MINISTERE: { libelle: "Ministère", types: ["MINISTERE"] },
  CABINET: { libelle: "Cabinet et ce qui lui est rattaché", types: ["CABINET"] },
  INSPECTION_GENERALE: { libelle: "Inspection générale", types: ["INSPECTION_GENERALE"] },
  DIRECTIONS_GENERALES: { libelle: "Directions générales", types: ["DIRECTION_GENERALE", "DGRHAS"] },
  ORGANISMES: { libelle: "Organismes sous tutelle", types: ["ORGANISME_TUTELLE"] },
  DIRECTIONS_CENTRALES: { libelle: "Directions centrales", types: ["DIRECTION_CENTRALE", "DIRECTION_DGRHAS"] },
  DDEPPSA: { libelle: "Directions départementales (DDEPPSA)", types: ["DDEPPSA"] },
  INSPECTIONS: { libelle: "Inspections", types: ["INSPECTION"] },
  SERVICES: { libelle: "Services centraux", types: ["SERVICE", "SERVICE_DGRHAS"] },
  SERVICES_DEPARTEMENTAUX: { libelle: "Services départementaux (DDEPPSA)", types: ["SERVICE_DEPARTEMENTAL"] },
  BUREAUX: { libelle: "Bureaux", types: ["BUREAU", "BUREAU_DGRHAS"] },
};

/**
 * La ligne du tableau de bord où compte une structure : son type ; ce qui est rattaché directement au
 * Cabinet (secrétariat central, protocole, sécurité, directions, organismes sous tutelle) : Cabinet.
 */
export function categorieStructure(s: { type: string; parentId: number | null }, typeDuParent: (id: number) => string | undefined): string | null {
  if (s.parentId && typeDuParent(s.parentId) === "CABINET") return "CABINET";
  return Object.entries(CATEGORIES_STRUCTURES).find(([, c]) => c.types.includes(s.type))?.[0] ?? null;
}
