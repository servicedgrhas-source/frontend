"use client";

import { useMemo } from "react";
import { ChoixListe } from "@/components/recensement/saisie-terrain";
import type { Proposition } from "@/components/recensement/specialites-academiques";

/**
 * « Fonction dans la structure » sur le terrain (19/12/2026) : ce que la personne fait là où elle
 * travaille. On propose d'abord ce que dit sa nomination, puis ce que dit son métier (« CB », « Sec »),
 * puis les fonctions du lieu (bureau, service, lycée, inspection…), avec le titre de son chef.
 */

/** L'endroit où il travaille : son bureau, ou la structure visitée. */
export interface LieuFonction {
  nom: string;
  type: string;
  cycle: string | null;
  /** Le titre du chef de ce lieu (« Chef de bureau », « Proviseur »). */
  poste: string | null;
  /** La structure a des bureaux, et le sien n'est pas choisi. */
  bureauAChoisir: boolean;
}

const plat = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
/** « Directrice du CEG » = « Directeur de collège » : sans accents, au masculin, sans mots de liaison. */
const cle = (t: string | null | undefined) =>
  plat(t ?? "")
    .replace(/\(.*?\)/g, " ")
    .replace(/[’'`]/g, " ")
    .replace(/\bDIRECTRICE\b/g, "DIRECTEUR")
    .replace(/\bINSPECTRICE\b/g, "INSPECTEUR")
    .replace(/\bCHEFFE\b/g, "CHEF")
    .replace(/\bCEG\b/g, "COLLEGE")
    .replace(/\b(DES|DE|DU|D|LA|LE|LES|L|ET|A|AU|AUX)\b/g, " ")
    .replace(/[^A-Z0-9]/g, "");

/** Cette fonction est-elle celle du chef de ce lieu ? (« Proviseur de lycée » = « Proviseur ».) */
export function estChef(fonction: string | undefined, poste: string | null | undefined) {
  const f = cle(fonction);
  const p = cle(poste);
  return !!f && !!p && (f === p || f.startsWith(p) || (f.length >= 8 && p.startsWith(f)));
}

/** Enseigne-t-il ? D'après sa fonction (null : pas encore choisie). */
export const enseigne = (fonction: string | undefined) => (!fonction?.trim() ? null : /^(ENSEI|ANIMAT|PROF|INSTIT|EDUCAT|MAITRE|MONIT|ALPHABETISEUR)/.test(plat(fonction)));

/** Le rang que donne une fonction, comme au serveur : 1 un directeur, 2 un chef de service, 3 un chef de bureau, 4 les autres. */
export function rangDeLaFonction(fonction: string) {
  const f = plat(fonction).replace(/[’']/g, " ");
  if (/CHEF(FE)? D[EU] BUREAU/.test(f)) return 3;
  if (/CHEF(FE)? D[EU] SERVICE/.test(f)) return 2;
  return /(^|[^A-Z])(DIRECTEUR|DIRECTRICE|PROVISEUR|PRINCIPAL|INSPECTEUR|INSPECTRICE|COORDONNATEUR|COORDONNATRICE|CHEF(FE)? D.(ETABLISSEMENT|INSPECTION|ECOLE))/.test(f) ? 1 : 4;
}

/** Les abréviations de nos bases, dans la case du métier : « CB », « Sec », « Surgé », « D.E »… */
const ABREGES: [RegExp, string][] = [
  [/^C\.? ?B\.?$|^CHEF(FE)? D[EU] BUREAU/, "Chef de bureau"],
  [/^C\.? ?S\.?$|^CHEF(FE)? D[EU] SERVICE/, "Chef de service"],
  [/^D[.,]? ?E[.,]?( ?[AB])?$|^DIRECT(EUR|RICE) DES ETUDES/, "Directeur des études"],
  [/^SURG|^SURV\.? ?GEN|^SURVEILLANTE? GENERALE?|^S\.? ?G\.?$/, "Surveillant général"],
  [/^SURV/, "Surveillant"],
  [/^ECON|^ECO$/, "Économe"],
  [/^INTEND/, "Intendant"],
  [/^PROVI/, "Proviseur"],
  [/^CENS/, "Censeur"],
  [/^SEC(\b|RETAIR)/, "Secrétaire"],
  [/^COLL?(\b|AB)/, "Collaborateur"],
  [/^CHAUF/, "Chauffeur"],
  [/^INFORM/, "Informaticien"],
  [/^I\.? ?CAP/, "Inspecteur chargé des activités pédagogiques"],
  [/^CONS.{0,3}PEDA|^CP[PD]?$|^C\.P\.?$/, "Conseiller pédagogique"],
  [/^PLANTON/, "Planton"],
  [/^GARDIEN/, "Gardien"],
  [/^COMPTA/, "Comptable"],
];
function duMetier(metier: string | undefined, lieu: LieuFonction) {
  const m = plat(metier ?? "");
  if (!m) return null;
  if (/^DIRECT(EUR|RICE)?$/.test(m)) return lieu.poste;
  if (enseigne(m)) return lieu.type === "ETABLISSEMENT" ? "Enseignant" : null;
  return ABREGES.find(([r]) => r.test(m))?.[1] ?? null;
}

/** Toutes les fonctions à proposer dans ce lieu : la plus courante, le titre du chef, les autres du lieu, puis tous les postes. */
export function fonctionsDuLieu(lieu: LieuFonction, parLieu: Record<string, string[]> | undefined, postes: Proposition[]) {
  const ici = parLieu?.[`${lieu.type}:${lieu.cycle ?? ""}`] ?? parLieu?.[lieu.type] ?? [];
  const vues = new Set<string>();
  const garder = (t: string | null) => !!t && !vues.has(cle(t)) && !!vues.add(cle(t));
  const duLieu: Proposition[] = [ici[0], lieu.poste, ...ici.slice(1)].filter((x): x is string => garder(x ?? null)).map((x) => ({ valeur: x, libelle: x, detail: x === lieu.poste ? `le responsable : ${lieu.nom}` : undefined }));
  const autres = postes.filter((x) => garder(x.valeur));
  return { duLieu, toutes: [...duLieu, ...autres] };
}

export function CaseFonction({
  titre,
  valeur,
  maj,
  classe,
  grande,
  commun,
  manque,
  lieu,
  parLieu,
  postes,
  metier,
  nomination,
  avant,
  autreChef,
}: {
  titre: string;
  valeur: string;
  maj: (v: string) => void;
  classe: string;
  grande: boolean;
  commun: Record<string, unknown>;
  manque: boolean;
  lieu: LieuFonction;
  parLieu?: Record<string, string[]>;
  postes: Proposition[];
  metier?: string;
  nomination?: { fonction: string; annee: string } | null;
  /** Ce que disait la base quand il arrive d'une autre structure. */
  avant?: string | null;
  /** Le nom de celui qui a déjà le poste de chef ici. */
  autreChef: string | null;
}) {
  const { duLieu, toutes } = useMemo(() => fonctionsDuLieu(lieu, parLieu, postes), [lieu, parLieu, postes]);
  const liste = <ChoixListe titre={titre} valeur={valeur} maj={maj} liste={toutes} classe={classe} grande={grande} commun={commun} manque={manque} />;
  if (!grande) return liste;
  // Un geste suffit dans la plupart des cas : sa nomination, ce que dit son métier, puis les plus courantes ici
  const vues = new Set<string>();
  // (« Proviseur de lycée » dans la nomination : « Proviseur » n'est pas proposé en plus)
  const nommeChef = estChef(nomination?.fonction, lieu.poste);
  const rapides = [nomination?.fonction, duMetier(metier, lieu), ...duLieu.map((x) => x.valeur).filter((x) => !(nommeChef && x === lieu.poste))].filter((x): x is string => !!x && !vues.has(cle(x)) && !!vues.add(cle(x))).slice(0, 6);
  const chef = estChef(valeur, lieu.poste);
  return (
    <div className="space-y-2">
      {liste}
      {!valeur && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Fonctions les plus courantes ici">
          {rapides.map((x) => (
            <button key={x} type="button" onClick={() => maj(x)} className="min-h-10 cursor-pointer rounded-full bg-marque-50 px-3.5 py-1.5 text-left text-[14px] font-medium text-marque-800 ring-1 ring-marque-200 active:bg-marque-100">
              {x}
            </button>
          ))}
        </div>
      )}
      <div className="text-[12px] leading-snug font-normal text-zinc-500">
        Ce qu’il fait ici : <span className="font-medium text-zinc-700">{lieu.nom}</span>.
        {nomination ? ` Nommé en ${nomination.annee} : ${nomination.fonction}.` : ""}
        {!valeur && avant ? ` Avant, ailleurs : ${avant}.` : ""}
      </div>
      {lieu.bureauAChoisir && /^CHEF(FE)? D[EU] (SERVICE|BUREAU)/.test(plat(valeur)) && <p className="text-[12px] font-normal text-or-800">De quel service ou bureau ? Choisissez-le dans « Son bureau », juste au-dessus.</p>}
      {chef && autreChef && (
        <p className="text-[12px] font-normal text-or-800">
          {autreChef} est déjà responsable ici : {lieu.nom}. Vérifiez qui l’est vraiment.
        </p>
      )}
    </div>
  );
}
