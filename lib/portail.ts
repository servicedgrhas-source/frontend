import { useEffect, useSyncExternalStore } from "react";
import { API_URL } from "./api";
import { CONTENU_VIDE, type ContenuPortail } from "./portail-contenu";

/** Appel du portail public (sans compte ni jeton). */
export async function appelPublic<T>(chemin: string, options: RequestInit = {}): Promise<T> {
  let rep: Response;
  try {
    rep = await fetch(`${API_URL}/portail${chemin}`, options);
  } catch {
    throw new Error("Connexion impossible. Vérifiez votre accès à Internet et réessayez.");
  }
  const texte = await rep.text();
  let corps: { message?: string | string[] } | null = null;
  try {
    corps = texte ? JSON.parse(texte) : null;
  } catch {
    throw new Error("Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  }
  if (!rep.ok) {
    const m = corps?.message;
    throw new Error(Array.isArray(m) ? m.join(" ; ") : (m ?? `Erreur ${rep.status}`));
  }
  return corps as T;
}

export interface ReferencesPortail {
  departements: { id: number; nom: string }[];
  structures: { id: number; type: string; sigle: string; nom: string; parentId: number | null; departementId: number | null }[];
  types: { code: string; libelle: string; pieces: string[]; motif: string | null; decision: string; acte: string | null; mutation: boolean }[];
  motifs: { code: string; libelle: string }[];
  cycles: { code: string; libelle: string }[];
}

/* ------------- Contenu saisi dans le système (Administration › Site public) ------------- */

let contenu: ContenuPortail | null = null;
let chargement: Promise<ContenuPortail> | null = null;
const abonnes = new Set<() => void>();

function chargerContenu() {
  chargement ??= appelPublic<ContenuPortail>("/contenu")
    .then((c) => (contenu = { ...CONTENU_VIDE, ...c }))
    // Service injoignable : les emplacements restent « à compléter », le site reste lisible
    .catch(() => (contenu = CONTENU_VIDE))
    .finally(() => abonnes.forEach((f) => f()));
  return chargement;
}

function abonner(f: () => void) {
  abonnes.add(f);
  return () => {
    abonnes.delete(f);
  };
}

/**
 * Le contenu du site (une seule lecture par visite) ; null pendant le chargement.
 * Magasin partagé (07/12/2026) : toutes les parties de la page reçoivent le contenu au même moment,
 * et la page construite par le serveur (sans contenu) correspond toujours à la première image du
 * navigateur (plus d'erreur « hydration failed »).
 */
export function useContenuPortail() {
  const c = useSyncExternalStore(
    abonner,
    () => contenu,
    () => null,
  );
  useEffect(() => {
    if (!contenu) void chargerContenu();
  }, []);
  return c;
}

/** Après un enregistrement dans l'administration : le site relit le contenu. */
export function oublierContenuPortail() {
  contenu = null;
  chargement = null;
}
