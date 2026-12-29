"use client";

import { ChevronRight, Landmark, Lock, Plus, School, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/components/session";
import { type ListeReference, SaisieReferentiel } from "@/components/saisie-referentiel";
import { Bouton, Champ, Liste, Modale, Saisie, SaisieDate, Zone, cx } from "@/components/ui";
import { useApi } from "@/lib/api";
import type { Role } from "@/lib/api";
import { emailFaux, espacerTelephone, taperTelephone, telephoneFaux } from "@/lib/controles-saisie";
import type { CycleDUnDiplome } from "@/lib/cycle-diplome";
import { alertesPremierePrise, anneesDepuis, DATE_PREMIERE_PRISE, enJour, PREMIERE_PRISE, premiereRetenue, sansDatePremiere, type FicheDesPrises } from "@/lib/premiere-prise";
import { estRectificatif, manqueAuRectificatif, pasDeRectificatif, QUESTION_RECTIFICATIF, referenceRectificatif, reponseRectificatif } from "@/lib/rectificatif";
import { ecrireReference, lireReference } from "@/lib/references-actes";
import { A_LA_DISPOSITION } from "@/lib/structures";

/* ------------------------------ Configuration ------------------------------ */

export type TypeChamp = "TEXTE" | "NOMBRE" | "DATE" | "LISTE" | "LISTE_MULTIPLE" | "TELEPHONE" | "EMAIL" | "LIGNES" | "TABLEAU" | "DEPARTEMENT";

/** Case d'une ligne de tableau (promotion : date, texte, nature…). */
export interface ColonneTableau {
  code: string;
  libelle: string;
  type: "TEXTE" | "DATE" | "NOMBRE" | "LISTE";
  options: OptionChamp[];
}

export interface OptionChamp {
  code: string;
  libelle: string;
  synonymes: string[];
}
export interface Condition {
  champ: string;
  valeurs: string[];
}
export interface ChampFiche {
  code: string;
  libelle: string;
  section: string;
  type: TypeChamp;
  obligatoirePour: string[];
  si: Condition | null;
  options: OptionChamp[];
  autreValeur: boolean;
  entetes: string[];
  aide: string;
  exemple: string;
  actif: boolean;
  systeme: boolean;
  colonnes: ColonneTableau[];
  /** Liste de référence (école, inspection, localité, matière, poste…) : choix avec recherche, saisie libre possible. */
  referentiel?: ListeReference | null;
  /** Demandée aux recenseurs sur le terrain (false : retirée par le DG). */
  terrain?: boolean | null;
}
/** Rubriques qui se remplissent toutes seules sur le terrain (structure, bureau, constat, nomination). */
/** Demandées sur le terrain même si la fiche les dit facultatives (même liste que le serveur). */
export const EXIGEES_TERRAIN = ["TELEPHONE_1", "FONCTION", "FONCTION_STRUCTURE", "ENFANTS", "CYCLE_DIPLOME"];
export const AUTOMATIQUES_TERRAIN = ["LIEU_SERVICE", "VILLE", "DIRECTION_GENERALE", "DIRECTION_CENTRALE", "SERVICE", "BUREAU", "DEPARTEMENT", "INSPECTION", "POSITION"];
/** Types que le formulaire du terrain sait faire remplir. */
export const TYPES_TERRAIN = ["TEXTE", "NOMBRE", "DATE", "LISTE", "TELEPHONE", "EMAIL", "TABLEAU"];
export interface PieceExigee {
  code: string;
  libelle: string;
  exigeePour: string[];
  si: Condition | null;
  nombreSelon: string | null;
  actif: boolean;
}
export interface RegleCoherence {
  code: string;
  libelle: string;
  si: Condition;
  alors: Condition;
  actif: boolean;
}
export interface StatutAgent {
  code: string;
  libelle: string;
  synonymes: string[];
  actif: boolean;
}
export interface ConfigRecensement {
  version: 1;
  revision?: number;
  statuts: StatutAgent[];
  /** colonnes : cases par ligne à l'écran (3 par défaut ; 5 pour un diplôme sur une ligne). */
  sections: { code: string; libelle: string; colonnes?: number }[];
  champs: ChampFiche[];
  pieces: PieceExigee[];
  regles: RegleCoherence[];
  ageMinimum: number;
  /** Vide : aucun âge supposé quand la catégorie de l'agent est inconnue. */
  ageRetraite: number | null;
  /** Promotion du fonctionnaire (24 mois) et avancement du contractuel (28 mois). */
  delaiPromotionMois: number;
  delaiAvancementMois: number;
  telephonePartage: number;
  contentieuxHorsBase: boolean;
}
export interface ReponseConfigRecensement {
  configuration: ConfigRecensement;
  defaut: ConfigRecensement;
  types: Record<TypeChamp, string>;
  /** Le cycle de chaque diplôme, d'après la table de la DGRHAS. */
  cyclesDiplomes?: CycleDUnDiplome[];
}

export function useConfigRecensement() {
  return useApi<ReponseConfigRecensement>("/recensement/configuration");
}

/** Agents de la DGRHAS, DDEPPSA et comptes d'établissement : saisir, importer, corriger. */
export const peutRecenser = (r?: Role) => !!r && ["ADMIN", "INFORMATIQUE", "AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES", "DG", "DDEPPSA", "STRUCTURE"].includes(r);

/** Bureau du contrôle : avis sur les agents ajoutés au recensement, avant la décision du DG. */
export const peutControlerAjout = (r?: Role) => !!r && ["ADMIN", "INFORMATIQUE", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES"].includes(r);

/** Où en est un agent ajouté au recensement. */
export const ETAT_AJOUT: Record<ContentieuxAgent["etat"], { libelle: string; ton: "jaune" | "bleu" | "vert" | "rouge" }> = {
  EN_COURS: { libelle: "À contrôler", ton: "jaune" },
  CONTROLE: { libelle: "À décider par le DG", ton: "bleu" },
  CONFIRME: { libelle: "Accepté dans la base", ton: "vert" },
  REJETE: { libelle: "Rejeté", ton: "rouge" },
};

export interface Manques {
  champs?: string[];
  pieces?: { code: string; manque: number }[];
  aVerifier?: string[];
}

export interface EtapeStatut {
  statut: string;
  depuis: string | null;
  texte: string | null;
  par: string | null;
  le: string;
}
/** Agent ajouté au recensement (absent de la base) : à contrôler (EN_COURS), à décider par le DG (CONTROLE), accepté ou rejeté. */
export interface ContentieuxAgent {
  etat: "EN_COURS" | "CONTROLE" | "CONFIRME" | "REJETE";
  motif: string;
  ouvertPar: string | null;
  ouvertLe: string;
  avisControle?: "FAVORABLE" | "DEFAVORABLE" | null;
  noteControle?: string | null;
  controlePar?: string | null;
  controleLe?: string | null;
  decidePar?: string | null;
  decideLe?: string | null;
  note?: string | null;
}
/** Pourquoi une fiche est dans la base des retraits (23/11/2026). */
export const MOTIFS_RETRAIT: Record<string, string> = {
  RETIRE_DDEPPSA: "sortie de la bourse : retirée par la DDEPPSA",
  DOUBLON_REGISTRE: "sortie de la bourse : en double dans le registre",
  SORTI_AUTRE: "sortie de la bourse",
  DOUBLON_BOURSIER: "en double d’un boursier qui a déjà sa fiche",
  ABSENT_REGISTRE: "absente du registre de la bourse (pas payée en bourse)",
};

export interface AgentRecense {
  /** Dans la base des retraits : hors des effectifs (réintégrable). */
  retrait?: { motif: string; le: string; par: string | null } | null;
  id: number;
  numeroFiche: string | null;
  statut: string;
  nomComplet: string;
  dateNaissance: string | null;
  matricule: string | null;
  telephone: string | null;
  departementId: number | null;
  structureId: number | null;
  donnees: Record<string, unknown>;
  /** Lieu écrit qui contredit la structure (à trancher dans Personnel › Lieu de service), sinon null. */
  lieuEcrit?: string | null;
  manques: Manques;
  taux: number;
  complet: boolean;
  parcours?: EtapeStatut[];
  contentieux?: ContentieuxAgent | null;
  distinctes?: number[];
  source: string;
  creePar: string | null;
  modifiePar: string | null;
  creeLe: string;
  modifieLe: string;
}

/* ------------------------------ Règles (comme le serveur) ------------------------------ */

export const estVide = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

export function conditionRemplie(cd: Condition | null, d: Record<string, unknown>) {
  if (!cd) return true;
  const v = d[cd.champ];
  if (estVide(v) || pasDeRectificatif(cd.champ, v)) return false;
  if (!cd.valeurs.length) return true;
  const vals = Array.isArray(v) ? v.map(String) : [String(v)];
  return vals.some((x) => cd.valeurs.includes(x));
}

/** Sans poste : vides, ces rubriques et ces pièces ne sont pas réclamées (mêmes listes que le serveur, valeurs.ts). */
const SANS_OBJET_SANS_POSTE = {
  champs: ["FONCTION_STRUCTURE", "NOTE_AFFECTATION", "RECTIFICATIF_AFFECTATION", "DATE_PRISE_SERVICE", "PREMIERE_PRISE_SERVICE", "DATE_PREMIERE_PRISE_SERVICE", "PRESENCE_POSTE", "REFERENCE_PRESENCE", "INSPECTION"],
  pieces: ["NOTE_AFFECTATION", "RECTIFICATIF_AFFECTATION", "PRISE_SERVICE", "PREMIERE_PRISE_SERVICE", "ATTESTATION_PRESENCE"],
};

export const obligatoire = (ch: ChampFiche, statut: string, d: Record<string, unknown>) =>
  ch.obligatoirePour.includes(statut) && conditionRemplie(ch.si, d) && !(d.STATUT_ACTIVITE === A_LA_DISPOSITION && SANS_OBJET_SANS_POSTE.champs.includes(ch.code));

export function nombreDe(v: unknown) {
  if (Array.isArray(v)) return v.length;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 30) : 0;
}

/** Pièces attendues pour une fiche : exigées (avec leur nombre) puis facultatives. */
export function piecesAttendues(c: ConfigRecensement, statut: string, d: Record<string, unknown>) {
  return c.pieces
    .filter((p) => p.actif)
    .map((p) => {
      const exigee = p.exigeePour.includes(statut) && conditionRemplie(p.si, d) && !(d.STATUT_ACTIVITE === A_LA_DISPOSITION && SANS_OBJET_SANS_POSTE.pieces.includes(p.code));
      const nombre = p.nombreSelon ? nombreDe(d[p.nombreSelon]) : 1;
      return { piece: p, exigee: exigee && nombre > 0, nombre: exigee ? nombre : 0 };
    })
    .sort((a, b) => Number(b.exigee) - Number(a.exigee));
}

/** Les papiers d'une affectation ou d'une nomination successive (29/12/2026) : proposés quand il y en a une. */
const PAPIERS_D_UNE_LIGNE = ["PRISE_SERVICE_ANCIENNE", "NOTE_NOMINATION", "PRISE_SERVICE_NOMINATION"];
/** Le scan d'un rectificatif ne se propose que s'il y en a un (29/12/2026) : sinon, sa ligne n'encombre pas les pièces. */
export function pieceSansObjet(p: PieceExigee, d: Record<string, unknown>) {
  if (p.code === PREMIERE_PRISE) return !conditionRemplie(p.si, d);
  if (PAPIERS_D_UNE_LIGNE.includes(p.code)) return !!p.nombreSelon && !nombreDe(d[p.nombreSelon]);
  if (!estRectificatif(p.code)) return false;
  if (!p.nombreSelon) return !conditionRemplie(p.si, d);
  const lignes = d[p.nombreSelon];
  return !Array.isArray(lignes) || !lignes.some((l) => l && typeof l === "object" && reponseRectificatif(enTexte((l as LigneTableau).RECTIFICATIF)) === "OUI");
}

export const libelleStatut = (c: ConfigRecensement | undefined, code: string) => c?.statuts.find((s) => s.code === code)?.libelle ?? code;

/** « 54 % » coloré : rouge, jaune, vert. */
export function Taux({ taux, complet }: { taux: number; complet: boolean }) {
  const ton = complet ? "bg-marque-100 text-marque-700" : taux >= 70 ? "bg-or-100 text-or-700" : "bg-rouge-100 text-rouge-600";
  return <span className={cx("inline-flex min-w-12 justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums", ton)}>{complet ? "Complet" : `${taux} %`}</span>;
}

/* ------------------------------ Saisie d'une rubrique ------------------------------ */

const enTexte = (v: unknown) => (estVide(v) ? "" : String(v));

/** Champ de saisie d'une rubrique, selon son type (texte, date, liste, plusieurs lignes…). */
/* ------------------------------ Suggestions et contrôles de saisie (DG, 30/10/2026) ------------------------------ */

/** Grade tapé à la main : à relire. */
const AVERTIR_GRADE = "Veuillez relire ce que vous venez de taper, ou choisissez ce qui s’affiche dans les suggestions.";
/** Autres rubriques : tapé à la main, gardé tel quel. */
const AVERTIR_MAIN = "Tapé à la main : ce n’est pas identique à ce que le système connaît (vous pouvez le garder).";

/**
 * Rubriques avec des suggestions : on propose ce que le système connaît, la personne peut toujours
 * écrire autre chose (une phrase en jaune le signale, sans bloquer). Lieu de naissance et nationalité :
 * des suggestions seulement, sans phrase (un lieu ou une nationalité d'ailleurs est normal).
 */
const SUGGESTIONS: Record<string, { liste: ListeReference; avertissement: string | null }> = {
  GRADE: { liste: "GRADE", avertissement: AVERTIR_GRADE },
  CATEGORIE: { liste: "CATEGORIE", avertissement: AVERTIR_MAIN },
  ECHELLE: { liste: "ECHELLE", avertissement: AVERTIR_MAIN },
  ECHELON: { liste: "ECHELON", avertissement: AVERTIR_MAIN },
  LIEU_NAISSANCE: { liste: "LIEU_NAISSANCE", avertissement: null },
  NATIONALITE: { liste: "NATIONALITE", avertissement: null },
  FONCTION_STRUCTURE: { liste: "POSTE", avertissement: AVERTIR_MAIN },
  // Cases des tableaux : « rubrique.case »
  "PROMOTIONS.GRADE": { liste: "GRADE", avertissement: AVERTIR_GRADE },
  "PROMOTIONS.ECHELON": { liste: "ECHELON", avertissement: AVERTIR_MAIN },
  "AUTRES_DIPLOMES.SPECIALITE": { liste: "SPECIALITE", avertissement: AVERTIR_MAIN },
  "ENFANTS.LIEU_NAISSANCE": { liste: "LIEU_NAISSANCE", avertissement: null },
  "NOMINATIONS.FONCTION": { liste: "POSTE", avertissement: null },
};

/** Années d'obtention : quatre chiffres, de 1940 à cette année. */
const ANNEES = new Set(["PROMOTION_FORMATION", "AUTRES_DIPLOMES.ANNEE"]);

export { emailFaux };
const anneeFausse = (v: string) => !!v.trim() && (!/^\d{4}$/.test(v.trim()) || +v < 1940 || +v > new Date().getFullYear());

/** Saisie contrôlée : seuls les caractères permis passent, et un message rouge dit ce qui ne va pas (à la sortie du champ). */
function SaisieControlee({
  valeur,
  changer,
  filtre,
  faux,
  message,
  desactive,
  placeholder,
  className,
  inputMode,
  maxLength,
  type = "text",
  "aria-label": libelle,
  telephone,
}: {
  valeur: string;
  changer: (v: string) => void;
  filtre?: (v: string) => string;
  faux: (v: string) => boolean;
  message: string;
  desactive?: boolean;
  placeholder?: string;
  className?: string;
  inputMode?: "numeric" | "tel" | "email";
  maxLength?: number;
  type?: string;
  "aria-label"?: string;
  /** Un numéro de téléphone, espacé pendant la frappe : « 06 945 67 23 » (22/12/2026). */
  telephone?: boolean;
}) {
  const [vu, setVu] = useState(false);
  const erreur = vu && faux(valeur);
  return (
    <span className="flex flex-col gap-0.5">
      <Saisie
        type={type}
        inputMode={inputMode}
        maxLength={maxLength}
        aria-label={libelle}
        aria-invalid={erreur || undefined}
        // (un numéro déjà là, « 069456723 », se montre espacé lui aussi)
        value={telephone ? espacerTelephone(valeur) : valeur}
        disabled={desactive}
        placeholder={placeholder}
        onChange={(e) => (telephone ? taperTelephone(e, valeur, changer, filtre) : changer(filtre ? filtre(e.target.value) : e.target.value))}
        onBlur={() => setVu(true)}
        className={cx(className, erreur && "ring-2 ring-rouge-400")}
      />
      {erreur && <span className="text-[11px] text-rouge-600">{message}</span>}
    </span>
  );
}

const SaisieAnnee = (p: { valeur: string; changer: (v: string) => void; desactive?: boolean; className?: string; "aria-label"?: string }) => (
  <SaisieControlee
    {...p}
    inputMode="numeric"
    maxLength={4}
    placeholder="Ex. 2015"
    filtre={(v) => v.replace(/\D/g, "").slice(0, 4)}
    faux={anneeFausse}
    message={`Une année sur quatre chiffres, au plus ${new Date().getFullYear()}.`}
  />
);

export function SaisieRubrique({
  ch,
  valeur,
  changer,
  requis,
  manquant,
  desactive,
  departementId,
  extraLigne,
  fige,
}: {
  ch: ChampFiche;
  valeur: unknown;
  changer: (v: unknown) => void;
  requis: boolean;
  /** Tableau : une case de plus au bout de chaque ligne (l'acte de naissance de l'enfant…). */
  extraLigne?: (i: number) => React.ReactNode;
  /** Rubrique obligatoire encore vide (après une tentative d'enregistrement). */
  manquant: boolean;
  desactive?: boolean;
  /** Département de la fiche : il restreint la liste des écoles, inspections et localités. */
  departementId?: number | null;
  /**
   * Rubrique tirée d'ailleurs (le lieu de service et les directions suivent la structure choisie) :
   * montrée en lecture, avec ce texte qui dit pourquoi et où la changer (DG, 11/12/2026).
   */
  fige?: React.ReactNode;
}) {
  const { refs } = useSession();
  const aide = [ch.aide, ch.exemple && `Ex. ${ch.exemple}`].filter(Boolean).join(" ");
  const libelle = `${ch.libelle}${requis ? " *" : ""}`;
  const erreur = manquant ? "À remplir" : null;
  const large = ch.type === "LIGNES" || ch.type === "LISTE_MULTIPLE" || ch.type === "TABLEAU";
  let saisie: React.ReactNode;
  switch (ch.type) {
    case "LISTE": {
      const v = enTexte(valeur);
      const horsListe = !!v && !ch.options.some((o) => o.code === v);
      saisie = (
        <div className="flex flex-col gap-1.5">
          <Liste
            value={horsListe ? "__AUTRE__" : v}
            disabled={desactive}
            onChange={(e) => changer(e.target.value === "__AUTRE__" ? " " : e.target.value || null)}
            vide="— Choisir —"
            options={[...ch.options.map((o) => ({ valeur: o.code, libelle: o.libelle })), ...(ch.autreValeur ? [{ valeur: "__AUTRE__", libelle: "Autre (à préciser)…" }] : [])]}
          />
          {horsListe && <Saisie value={v.trim()} disabled={desactive} onChange={(e) => changer(e.target.value || " ")} placeholder="Précisez" />}
        </div>
      );
      break;
    }
    case "LISTE_MULTIPLE": {
      const vals = Array.isArray(valeur) ? (valeur as string[]) : [];
      const autres = vals.filter((x) => !ch.options.some((o) => o.code === x));
      saisie = (
        <div className="space-y-2 rounded-xl bg-zinc-100/80 px-3 py-2">
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {ch.options.map((o) => (
              <label key={o.code} className="flex items-center gap-1.5 text-[13px]">
                <input
                  type="checkbox"
                  className="size-4 accent-marque-600"
                  disabled={desactive}
                  checked={vals.includes(o.code)}
                  onChange={(e) => changer(e.target.checked ? [...vals, o.code] : vals.filter((x) => x !== o.code))}
                />
                {o.libelle}
              </label>
            ))}
          </div>
          {ch.autreValeur && (
            <Saisie
              value={autres.join(" ; ")}
              disabled={desactive}
              onChange={(e) =>
                changer([
                  ...vals.filter((x) => ch.options.some((o) => o.code === x)),
                  ...e.target.value
                    .split(";")
                    .map((s) => s.trim())
                    .filter(Boolean),
                ])
              }
              placeholder="Autres (séparés par « ; »)"
              className="bg-white"
            />
          )}
        </div>
      );
      break;
    }
    case "LIGNES":
      saisie = (
        <Zone
          value={Array.isArray(valeur) ? (valeur as string[]).join("\n") : enTexte(valeur)}
          disabled={desactive}
          onChange={(e) => changer(e.target.value.split("\n"))}
          placeholder="Une ligne par élément"
        />
      );
      break;
    case "TABLEAU":
      saisie = <SaisieTableau ch={ch} valeur={valeur} changer={changer} desactive={desactive} extraLigne={extraLigne} />;
      break;
    case "DEPARTEMENT":
      saisie = (
        <Liste
          value={enTexte(valeur)}
          disabled={desactive}
          onChange={(e) => changer(e.target.value || null)}
          vide="— Choisir —"
          options={refs.departements.map((d) => ({ valeur: d.code, libelle: d.nom }))}
        />
      );
      break;
    case "DATE":
      // Date tapée au clavier ; le calendrier ne s'ouvre qu'avec son bouton (DG, 30/10/2026)
      saisie = <SaisieDate aria-label={ch.libelle} value={enTexte(valeur)} disabled={desactive} onChange={(v) => changer(v || null)} />;
      break;
    case "NOMBRE":
      saisie = <Saisie inputMode="numeric" value={enTexte(valeur)} disabled={desactive} onChange={(e) => changer(e.target.value.replace(/[^\d]/g, "") || null)} placeholder={ch.exemple ? `Ex. ${ch.exemple}` : undefined} />;
      break;
    case "TEXTE":
      if (estRectificatif(ch.code)) {
        // (pas dans un <label> : toucher son titre répondrait « Oui »)
        return (
          <div id={`champ-${ch.code}`} className="col-span-full scroll-mt-24 rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200 transition-shadow">
            <p className="mb-1.5 text-xs font-medium text-zinc-500">{ch.libelle.replace(" (n° et date)", "")}</p>
            <SaisieRectificatif valeur={enTexte(valeur)} changer={changer} desactive={desactive} />
            {erreur && <p className="mt-1 text-[11px] font-medium text-rouge-600">{erreur}</p>}
          </div>
        );
      }
      if (ANNEES.has(ch.code)) {
        saisie = <SaisieAnnee aria-label={ch.libelle} valeur={enTexte(valeur)} changer={(v) => changer(v || null)} desactive={desactive} />;
        break;
      }
      if (!ch.referentiel && SUGGESTIONS[ch.code]) {
        saisie = (
          <SaisieReferentiel
            liste={SUGGESTIONS[ch.code].liste}
            avertissement={SUGGESTIONS[ch.code].avertissement}
            valeur={enTexte(valeur)}
            changer={(v) => changer(v || null)}
            desactive={desactive}
            placeholder={ch.exemple ? `Ex. ${ch.exemple}` : undefined}
          />
        );
        break;
      }
      if (ch.referentiel) {
        saisie = (
          <SaisieReferentiel
            liste={ch.referentiel}
            valeur={enTexte(valeur)}
            changer={(v) => changer(v || null)}
            departementId={["ETABLISSEMENT", "INSPECTION", "LOCALITE"].includes(ch.referentiel) ? departementId : null}
            desactive={desactive}
            placeholder={ch.exemple ? `Ex. ${ch.exemple}` : undefined}
          />
        );
        break;
      }
      saisie = (
        <Saisie
          type="text"
          value={enTexte(valeur)}
          disabled={desactive}
          // Le matricule solde en majuscules (« 179407z » → « 179407Z », 16/12/2026)
          autoCapitalize={ch.code === "MATRICULE_SOLDE" ? "characters" : undefined}
          onChange={(e) => changer(ch.code === "MATRICULE_SOLDE" ? e.target.value.toUpperCase() : e.target.value)}
          placeholder={ch.exemple ? `Ex. ${ch.exemple}` : undefined}
        />
      );
      break;
    case "TELEPHONE":
      // Chiffres, espaces, « + » et « / » (deux numéros) seulement
      saisie = (
        <SaisieControlee
          inputMode="tel"
          aria-label={ch.libelle}
          valeur={enTexte(valeur)}
          changer={(v) => changer(v || null)}
          filtre={(v) => v.replace(/[^\d\s+/]/g, "")}
          telephone
          faux={telephoneFaux}
          message="Numéro incomplet ou trop long : 9 chiffres au Congo (ex. 06 649 12 52), deux numéros séparés par « / »."
          desactive={desactive}
          placeholder={ch.exemple ? `Ex. ${ch.exemple}` : "Ex. 06 649 12 52"}
        />
      );
      break;
    case "EMAIL":
      saisie = (
        <SaisieControlee
          type="email"
          inputMode="email"
          aria-label={ch.libelle}
          valeur={enTexte(valeur)}
          changer={(v) => changer(v.trim() || null)}
          faux={emailFaux}
          message="Adresse e-mail incomplète (ex. nom@exemple.com)."
          desactive={desactive}
          placeholder={ch.exemple ? `Ex. ${ch.exemple}` : "Ex. nom@exemple.com"}
        />
      );
      break;
    default:
      saisie = (
        <Saisie
          type="text"
          value={enTexte(valeur)}
          disabled={desactive}
          onChange={(e) => changer(e.target.value)}
          placeholder={ch.exemple ? `Ex. ${ch.exemple}` : undefined}
        />
      );
  }
  if (fige !== undefined)
    return (
      <div id={`champ-${ch.code}`} className="scroll-mt-24 transition-shadow">
        <Champ libelle={libelle}>
          <div className="flex min-h-[38px] items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2 text-[13px] text-encre ring-1 ring-zinc-200" title="Rempli d’après la structure de rattachement">
            <Lock className="size-3.5 shrink-0 text-zinc-400" aria-hidden />
            <span className="min-w-0 truncate">{enTexte(valeur) || <span className="text-zinc-400">—</span>}</span>
          </div>
        </Champ>
        <div className="mt-1 text-[11px] leading-snug text-zinc-500">{fige}</div>
      </div>
    );
  // Noms et prénoms : deux cases, chacune son libellé (« Nom(s) », « Prénom(s) »)
  if (ch.code === "NOMS_PRENOMS" && ch.type === "TEXTE")
    return (
      <div id={`champ-${ch.code}`} className="scroll-mt-24 transition-shadow sm:col-span-2">
        <SaisieNom valeur={enTexte(valeur)} changer={(v) => changer(v || null)} desactive={desactive} requis={requis} erreur={erreur} aide={aide || undefined} />
      </div>
    );
  // Repère de la rubrique : « Corriger » (anomalies de la fiche) y mène directement
  return (
    <div id={`champ-${ch.code}`} className={cx("scroll-mt-24 transition-shadow", large ? "col-span-full" : ch.code === "NOMS_PRENOMS" ? "sm:col-span-2" : undefined)}>
      <Champ libelle={libelle} aide={aide || undefined} erreur={erreur}>
        {saisie}
      </Champ>
    </div>
  );
}

/* ------------------------------ Noms et prénoms ------------------------------ */

const lettres = (m: string) => m.replace(/[^\p{L}]/gu, "");
const enMajuscules = (m: string) => !!lettres(m) && lettres(m) === lettres(m).toUpperCase();
/** « jEAN-pierre » → « Jean-Pierre » : majuscule au début de chaque prénom. */
export const prenomsJolis = (t: string) => t.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, l: string) => sep + l.toUpperCase());

/** « MOUKOKO Jean Pierre » → nom « MOUKOKO », prénoms « Jean Pierre » (tout en majuscules : tout dans le nom). */
export function couperNom(v: string) {
  const mots = v.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  let n = 0;
  while (n < mots.length && enMajuscules(mots[n])) n++;
  return { nom: mots.slice(0, n).join(" "), prenoms: mots.slice(n).join(" ") };
}

/**
 * Le nom et les prénoms dans deux cases (DG, 24/10/2026) : le NOM s'écrit tout seul en majuscules,
 * les Prénoms avec une majuscule au début ; on voit ainsi où finit le nom, même avec plusieurs noms.
 */
function SaisieNom({
  valeur,
  changer,
  desactive,
  requis,
  erreur,
  aide,
}: {
  valeur: string;
  changer: (v: string) => void;
  desactive?: boolean;
  requis?: boolean;
  erreur?: string | null;
  aide?: string;
}) {
  const [p, setP] = useState(() => couperNom(valeur));
  const [ecrit, setEcrit] = useState(valeur);
  // Le nom change ailleurs que dans ces deux cases (fiche relue après l'enregistrement) : elles suivent
  if (ecrit !== valeur) {
    setEcrit(valeur);
    setP(couperNom(valeur));
  }
  const maj = (x: { nom: string; prenoms: string }) => {
    const v = `${x.nom.toUpperCase()} ${x.prenoms}`.replace(/\s+/g, " ").trim();
    setP(x);
    setEcrit(v);
    changer(v);
  };
  const toutEnMajuscules = !!p.nom && !p.prenoms && p.nom.includes(" ");
  return (
    <div className="space-y-1">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <Champ libelle={`Nom(s)${requis ? " *" : ""}`} erreur={erreur}>
          <Saisie value={p.nom.toUpperCase()} disabled={desactive} onChange={(e) => maj({ ...p, nom: e.target.value.toUpperCase() })} placeholder="NOM (ex. MOUKOKO)" />
        </Champ>
        <Champ libelle="Prénom(s)">
          <Saisie value={p.prenoms} disabled={desactive} onChange={(e) => maj({ ...p, prenoms: prenomsJolis(e.target.value) })} placeholder="Prénoms (ex. Jean Pierre)" />
        </Champ>
      </div>
      {aide && <p className="text-[11px] text-zinc-400">{aide}</p>}
      {toutEnMajuscules && <p className="text-[11px] text-or-700">Tout est écrit en majuscules : laissez le nom à gauche et écrivez les prénoms dans la case de droite.</p>}
    </div>
  );
}

/* ------------------------------ Tableau (promotions, affectations, enfants…) ------------------------------ */

type LigneTableau = Record<string, unknown>;

/**
 * Lignes d'un tableau : un ancien historique en texte (« Arrêté n° 12 du 03/02/2020 ») devient une
 * ligne ; une ancienne valeur d'une liste (« CEPE » d'une liste de diplômes) va dans la case de la liste.
 */
export function lignesTableau(ch: ChampFiche, v: unknown): LigneTableau[] {
  if (!Array.isArray(v)) return [];
  const texte = ch.colonnes.find((c) => c.type === "TEXTE") ?? ch.colonnes[0];
  const liste = ch.colonnes.find((c) => c.type === "LISTE");
  return v.map((l) => {
    if (l && typeof l === "object") return l as LigneTableau;
    if (liste?.options.some((o) => o.code === String(l))) return { [liste.code]: String(l) };
    return texte ? { [texte.code]: String(l) } : {};
  });
}

/** L'ordre où l'on remplit les cases (celui de la configuration est aussi l'ordre d'Excel, il ne change pas). */
const ORDRE_CASES: Record<string, string[]> = {
  ENFANTS: ["NOM", "SEXE", "NAISSANCE", "LIEU_NAISSANCE", "PERE", "MERE", "A_CHARGE"],
  AFFECTATIONS_SUCCESSIVES: ["NIVEAU", "NOTE", "LIEU", "DATE"],
  NOMINATIONS: ["NIVEAU", "NOTE", "FONCTION", "EN_COURS", "FIN", "LIEU", "DATE"],
};
const casesOrdonnees = (ch: ChampFiche) => {
  const rang = (code: string) => (ORDRE_CASES[ch.code] ?? []).indexOf(code) + 1 || 99;
  return [...ch.colonnes].sort((x, y) => rang(x.code) - rang(y.code));
};

/**
 * « Y a-t-il un rectificatif ? » (29/12/2026), la même question que sur le téléphone : « Oui » ouvre son numéro,
 * ses lettres et sa date, dans l'ordre des notes. Répondre « Non » par erreur, puis « Oui » : la référence revient.
 */
function SaisieRectificatif({ valeur, changer, desactive }: { valeur: string; changer: (v: string | null) => void; desactive?: boolean }) {
  const reponse = reponseRectificatif(valeur);
  const reference = referenceRectificatif(valeur);
  const [r, setR] = useState(() => lireReference(reference));
  const [vu, setVu] = useState(reference);
  const [gardee, setGardee] = useState(reference);
  if (reference !== vu) {
    setVu(reference);
    setR(lireReference(reference));
  }
  if (reference && reference !== gardee) setGardee(reference);
  const poser = (n: Partial<typeof r>) => {
    const x = { ...r, ...n, nature: "Rectificatif" };
    const texte = ecrireReference(x);
    setR(x);
    setVu(texte);
    changer(texte || "Oui");
  };
  const propre = (t: string) => t.toUpperCase().replace(/[|;]/g, "");
  // « 45/MFPTSS » collé d'un coup : chaque morceau va à sa place
  const numero = (t: string) => {
    const [n, ...reste] = propre(t).split("/");
    poser(t.includes("/") ? { numero: n.trim(), suite: reste.join("/") || r.suite } : { numero: n });
  };
  const repondre = (x: "OUI" | "NON") => changer(x === "NON" ? (reponse === "NON" ? null : "Non") : reponse === "OUI" ? (reference ? valeur : null) : gardee || "Oui");
  const manque = manqueAuRectificatif(valeur);
  const mot = "text-[12px] whitespace-nowrap text-zinc-500";
  return (
    <div className="space-y-1.5 text-sm font-normal">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={QUESTION_RECTIFICATIF}>
        <span className="text-[12px] font-medium text-zinc-600" title="Une autre note qui corrige une erreur de celle-ci : nom, date, lieu…">
          {QUESTION_RECTIFICATIF}
        </span>
        {(["OUI", "NON"] as const).map((x) => (
          <button
            key={x}
            type="button"
            disabled={desactive}
            aria-pressed={reponse === x}
            onClick={(e) => {
              e.preventDefault();
              repondre(x);
            }}
            className={cx("rounded-full px-3 py-0.5 text-[12px] font-medium ring-1", reponse === x ? "bg-marque-600 text-white ring-marque-600" : "bg-white text-zinc-600 ring-zinc-300 hover:ring-marque-500")}
          >
            {x === "OUI" ? "Oui" : "Non"}
          </button>
        ))}
      </div>
      {reponse === "OUI" && (
        <>
          <div className="grid max-w-2xl grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1.6fr)_auto_minmax(0,1.3fr)]">
            <span className={mot}>Rectificatif n°</span>
            <Saisie type="text" aria-label="Rectificatif : numéro" placeholder="numéro" value={r.numero} disabled={desactive} onChange={(e) => numero(e.target.value)} className="w-full min-w-0 bg-white" />
            <span className={mot}>/</span>
            <Saisie type="text" aria-label="Rectificatif : lettres après la barre" placeholder="lettres" value={r.suite} disabled={desactive} onChange={(e) => poser({ suite: propre(e.target.value) })} className="w-full min-w-0 bg-white" />
            <span className={mot}>du</span>
            <SaisieDate aria-label="Rectificatif : date" value={r.date} disabled={desactive} onChange={(v) => poser({ date: v })} className="min-w-0 [&>input]:bg-white" />
          </div>
          {reference && reference !== ecrireReference({ ...r, nature: "Rectificatif" }) && <p className="text-[11px] text-or-800">Dans la fiche : « {reference} »</p>}
          <p className="text-[11px] text-zinc-500">{[manque, "Son scan se dépose dans les pièces de la fiche."].filter(Boolean).join(" ")}</p>
        </>
      )}
    </div>
  );
}

/**
 * « Est-ce sa toute première prise de service ? » (30/12/2026) : Oui, l'actuelle sert ; Non, sa date se demande à
 * côté. Dessous, la date que le système prend pour ses années de service, et en rouge ce qui se contredit.
 */
export function SaisiePremierePrise({
  question,
  date: chDate,
  statut,
  donnees,
  avant,
  pasRecruteAvant,
  requis,
  manquant,
  changer,
}: {
  question: ChampFiche;
  /** Absente : la DGRHAS a retiré la rubrique de la date. */
  date?: ChampFiche;
  statut: string;
  donnees: Record<string, unknown>;
  /** La fiche telle qu'elle est enregistrée. */
  avant?: Record<string, unknown>;
  pasRecruteAvant: boolean;
  requis: boolean;
  manquant: boolean;
  changer: (v: Record<string, string | null>) => void;
}) {
  const reponse = enTexte(donnees[PREMIERE_PRISE]);
  const date = enTexte(donnees[DATE_PREMIERE_PRISE]);
  const [gardee, setGardee] = useState(date);
  if (date && date !== gardee) setGardee(date);
  const lignes = (code: string) => (Array.isArray(donnees[code]) ? (donnees[code] as unknown[]).filter((l): l is Record<string, string> => !!l && typeof l === "object") : []);
  const f: FicheDesPrises = {
    statut,
    reponse,
    premiere: date,
    actuelle: enTexte(donnees.DATE_PRISE_SERVICE),
    recrutement: enTexte(donnees.DATE_RECRUTEMENT),
    pasRecruteAvant,
    affectations: lignes("AFFECTATIONS_SUCCESSIVES"),
    nominations: lignes("NOMINATIONS"),
  };
  const poser = (r: string | null, d: string | null) => changer({ [PREMIERE_PRISE]: r, [DATE_PREMIERE_PRISE]: d });
  const retenue = premiereRetenue(f);
  const ans = retenue ? anneesDepuis(retenue.date) : 0;
  return (
    <div id={`champ-${PREMIERE_PRISE}`} className="col-span-full scroll-mt-24 space-y-2 rounded-xl bg-zinc-50 p-3 text-sm ring-1 ring-zinc-200 transition-shadow">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={question.libelle}>
        <span className="text-xs font-medium text-zinc-500" title={question.aide}>
          {question.libelle}
          {requis ? " *" : ""}
        </span>
        {(["OUI", "NON"] as const).map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={reponse === x}
            onClick={() => (reponse === x ? poser(null, null) : poser(x, x === "NON" ? gardee || null : null))}
            className={cx("rounded-full px-3 py-0.5 text-[12px] font-medium ring-1", reponse === x ? "bg-marque-600 text-white ring-marque-600" : "bg-white text-zinc-600 ring-zinc-300 hover:ring-marque-500")}
          >
            {x === "OUI" ? "Oui" : "Non"}
          </button>
        ))}
        {manquant && <span className="text-[11px] font-medium text-rouge-600">À remplir</span>}
      </div>
      {chDate && (reponse === "NON" || date) && (
        <div className="max-w-xs">
          <div className="mb-1 text-xs font-medium text-zinc-500">{chDate.libelle}</div>
          <SaisieDate aria-label={chDate.libelle} value={date} onChange={(v) => changer({ [DATE_PREMIERE_PRISE]: v || null })} className="[&>input]:bg-white" />
        </div>
      )}
      {reponse === "NON" && <p className="text-[11px] text-zinc-500">{[!date && sansDatePremiere(f), "Son scan se dépose dans les pièces de la fiche."].filter(Boolean).join(" ")}</p>}
      {alertesPremierePrise(f, { reponse: enTexte(avant?.[PREMIERE_PRISE]), actuelle: enTexte(avant?.DATE_PRISE_SERVICE) }).map((x) => (
        <p key={x.texte} role="alert" className="rounded-lg bg-rouge-50 px-2.5 py-1.5 text-[12px] text-rouge-800 ring-1 ring-rouge-200">
          {x.texte}{" "}
          {x.prendre && (
            <button type="button" onClick={() => poser("NON", x.prendre!)} className="font-semibold underline">
              Sa première est le {enJour(x.prendre)}
            </button>
          )}
        </p>
      ))}
      <p className="text-[12px] text-zinc-600">
        {retenue ? (
          <>
            Années de service comptées depuis le <strong>{enJour(retenue.date)}</strong> : {ans < 1 ? "moins d’un an" : `${ans} an${ans > 1 ? "s" : ""}`}
            {retenue.notee ? "." : `. ${reponse === "OUI" || date ? "La première notée est avant son recrutement" : "Première prise de service pas notée"} : c’est la plus ancienne ${f.recrutement ? "depuis son recrutement" : "écrite"} (${retenue.ou}).`}
          </>
        ) : (
          `Années de service : pas encore comptées${pasRecruteAvant && !f.recrutement ? " (ancien volontaire ou communautaire : écrivez sa date de recrutement ou sa première prise de service)" : ""}.`
        )}
      </p>
    </div>
  );
}

/** La place de chaque case sur la ligne : la référence d'une note ou d'un arrêté est longue, un échelon tient en un chiffre. */
const PART_DE_CASE: Record<string, number> = { NOTE: 1.8, NIVEAU: 0.7, TEXTE: 2, NATURE: 1.6, GRADE: 1.4, ECHELON: 0.6 };

/** Une ligne par élément (une promotion : date, texte, nature), ajoutée ou retirée à la main. */
function SaisieTableau({
  ch,
  valeur,
  changer,
  desactive,
  extraLigne,
}: {
  ch: ChampFiche;
  valeur: unknown;
  changer: (v: unknown) => void;
  desactive?: boolean;
  extraLigne?: (i: number) => React.ReactNode;
}) {
  const lignes = lignesTableau(ch, valeur);
  const maj = (i: number, code: string, v: unknown) => changer(lignes.map((l, j) => (j === i ? { ...l, [code]: v === "" ? null : v } : l)));
  // La question du rectificatif de l'acte se pose sous sa ligne (29/12/2026)
  const colonnes = casesOrdonnees(ch).filter((c) => !estRectificatif(c.code));
  const rectificatif = ch.colonnes.find((c) => estRectificatif(c.code));
  const part = (code: string) => PART_DE_CASE[code] ?? 1;
  const grille = { "--cases": `${colonnes.map((c) => `minmax(0, ${part(c.code)}fr)`).join(" ")}${extraLigne ? " 10.5rem" : ""} 2rem` } as React.CSSProperties;
  // Plus de cinq cases ne tiennent plus sur une ligne (enfants, 23/12/2026) : une carte par ligne
  const enCartes = colonnes.length > 5;
  const caseDe = (l: Record<string, unknown>, i: number, c: ChampFiche["colonnes"][number]) =>
    c.type === "LISTE" ? (
      <Liste
        aria-label={c.libelle}
        value={enTexte(l[c.code])}
        disabled={desactive}
        onChange={(e) => maj(i, c.code, e.target.value)}
        vide="—"
        options={[
          ...c.options.map((o) => ({ valeur: o.code, libelle: o.libelle })),
          ...(l[c.code] && !c.options.some((o) => o.code === l[c.code]) ? [{ valeur: String(l[c.code]), libelle: String(l[c.code]) }] : []),
        ]}
        className="bg-white"
      />
    ) : c.type === "DATE" ? (
      // Date au clavier ; le calendrier par son bouton seulement
      <SaisieDate aria-label={c.libelle} value={enTexte(l[c.code])} disabled={desactive} onChange={(v) => maj(i, c.code, v)} className="[&>input]:bg-white" />
    ) : ANNEES.has(`${ch.code}.${c.code}`) ? (
      <SaisieAnnee aria-label={c.libelle} valeur={enTexte(l[c.code])} changer={(v) => maj(i, c.code, v)} desactive={desactive} className="bg-white" />
    ) : SUGGESTIONS[`${ch.code}.${c.code}`] ? (
      <SaisieReferentiel
        liste={SUGGESTIONS[`${ch.code}.${c.code}`].liste}
        avertissement={SUGGESTIONS[`${ch.code}.${c.code}`].avertissement}
        valeur={enTexte(l[c.code])}
        changer={(v) => maj(i, c.code, v)}
        desactive={desactive}
        placeholder={c.libelle}
      />
    ) : (
      <Saisie
        aria-label={c.libelle}
        placeholder={c.libelle}
        type="text"
        inputMode={c.type === "NOMBRE" ? "numeric" : undefined}
        value={enTexte(l[c.code])}
        disabled={desactive}
        onChange={(e) => maj(i, c.code, e.target.value)}
        className="bg-white"
      />
    );
  const retirer = (i: number, className?: string) => (
    <button
      type="button"
      disabled={desactive}
      title="Retirer cette ligne"
      onClick={(e) => {
        e.preventDefault();
        changer(lignes.filter((_, j) => j !== i));
      }}
      className={cx("justify-self-center rounded-full p-1 text-zinc-400 hover:bg-rouge-100 hover:text-rouge-600", className)}
    >
      <X className="size-4" />
    </button>
  );
  return (
    <div className="space-y-2 rounded-xl bg-zinc-100/80 p-2">
      {!!lignes.length && !enCartes && (
        <div className="hidden gap-2 px-1 text-[11px] font-medium text-zinc-400 sm:grid sm:[grid-template-columns:var(--cases)]" style={grille}>
          {colonnes.map((c) => (
            <span key={c.code}>{c.libelle}</span>
          ))}
          {extraLigne && <span>Pièce</span>}
        </div>
      )}
      {lignes.map((l, i) =>
        enCartes ? (
        <div key={i} className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2">
          <span className="w-4 shrink-0 pt-0.5 text-[12px] text-zinc-400">{i + 1}.</span>
          <div className="grid min-w-0 flex-1 gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
            {colonnes.map((c) => (
              <div key={c.code} className={cx("grid min-w-0 grid-cols-1 content-start", c.code === "NOTE" && "sm:col-span-2")}>
                <span className="mb-0.5 block text-[11px] font-medium text-zinc-500">{c.libelle}</span>
                {caseDe(l, i, c)}
              </div>
            ))}
            {extraLigne && (
              <div className="grid min-w-0 grid-cols-1 content-start">
                <span className="mb-0.5 block text-[11px] font-medium text-zinc-500">Pièce</span>
                {extraLigne(i)}
              </div>
            )}
            {rectificatif && (
              <div className="col-span-full">
                <SaisieRectificatif valeur={enTexte(l[rectificatif.code])} changer={(v) => maj(i, rectificatif.code, v)} desactive={desactive} />
              </div>
            )}
          </div>
          {retirer(i)}
        </div>
        ) : (
        // (sur un téléphone, une case par ligne avec son nom : côte à côte, on n'y lisait plus rien)
        <div key={i} className="space-y-1 max-sm:relative max-sm:rounded-lg max-sm:border max-sm:border-zinc-200 max-sm:bg-zinc-50 max-sm:p-2">
          <div className="grid gap-2 sm:items-center sm:[grid-template-columns:var(--cases)]" style={grille}>
            {colonnes.map((c) => (
              <div key={c.code} className="grid min-w-0 grid-cols-1 content-start">
                <span className="mb-0.5 block text-[11px] font-medium text-zinc-500 sm:hidden">{c.libelle}</span>
                {caseDe(l, i, c)}
              </div>
            ))}
            {extraLigne?.(i)}
            {retirer(i, "max-sm:absolute max-sm:right-1.5 max-sm:top-1")}
          </div>
          {rectificatif && <SaisieRectificatif valeur={enTexte(l[rectificatif.code])} changer={(v) => maj(i, rectificatif.code, v)} desactive={desactive} />}
        </div>
        ),
      )}
      <button
        type="button"
        disabled={desactive}
        onClick={(e) => {
          e.preventDefault();
          changer([...lignes, {}]);
        }}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-marque-700 hover:bg-white"
      >
        <Plus className="size-3.5" /> Ajouter une ligne
      </button>
    </div>
  );
}

/* ------------------------------ Choix d'une structure (école, inspection…) ------------------------------ */

export interface StructureCourte {
  id: number;
  nom: string;
  sigle: string;
  type: string;
  departementId: number | null;
  parentId?: number | null;
  cycle?: string | null;
  localite?: string | null;
}

// (04/12/2026 : ponctuation et apostrophes ignorées — « Ministère (Ministère de l’Enseignement… » ne trouvait rien)
const cleRecherche = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ");

/** Familles de structures, dans l'ordre d'affichage d'un département puis de l'administration centrale. */
const FAMILLES_STRUCTURE: { code: string; libelle: string; types: string[] | null }[] = [
  { code: "DIRECTION", libelle: "Direction départementale", types: ["DDEPPSA"] },
  { code: "SERVICE", libelle: "Services de la direction départementale", types: ["SERVICE_DEPARTEMENTAL"] },
  { code: "INSPECTION", libelle: "Inspections", types: ["INSPECTION"] },
  { code: "ECOLE", libelle: "Écoles", types: ["ETABLISSEMENT"] },
  { code: "CENTRALE", libelle: "Administration centrale", types: null },
];
/** Une structure d'un département qui n'est ni une école ni une inspection va avec les services départementaux. */
const familleDe = (s: StructureCourte) => FAMILLES_STRUCTURE.find((f) => f.types?.includes(s.type))?.code ?? (s.departementId != null ? "SERVICE" : "CENTRALE");
/** Nombre de structures montrées d'un coup ; « Voir les suivantes » en ajoute autant. */
const PAR_PAGE = 150;
const alpha = (a: StructureCourte, b: StructureCourte) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" });

/**
 * Choix d'une structure de l'organigramme, dans une fenêtre (DG, 11-12/12/2026) : d'abord structure
 * scolaire (un département : direction départementale, services, inspections qui déroulent leurs
 * écoles) ou administrative (l'arbre de l'administration centrale, à dérouler). En tapant
 * quelques lettres, on cherche partout : nom, sigle, localité, inspection d'une école ; les noms qui
 * commencent par ce qui est tapé viennent d'abord. Flèches et Entrée choisissent au clavier.
 */
export function ChoixStructure({
  structures,
  valeur,
  changer,
  desactive,
  vide = "Aucune",
  titre,
}: {
  structures: StructureCourte[];
  valeur: string;
  changer: (id: string) => void;
  desactive?: boolean;
  /** null : le choix est obligatoire (pas de « Retirer »). */
  vide?: string | null;
  /** Titre de la fenêtre de choix (par défaut : « Choisir la structure de rattachement », pour une fiche). */
  titre?: string;
}) {
  const { refs } = useSession();
  const choisie = structures.find((s) => String(s.id) === valeur);
  const [ouvert, setOuvert] = useState(false);
  const parId = new Map(structures.map((s) => [s.id, s]));
  const decrire = (s: StructureCourte) => {
    const parent = s.parentId ? parId.get(s.parentId) : undefined;
    return [parent?.sigle || parent?.nom, s.localite, refs.departements.find((d) => d.id === s.departementId)?.nom].filter(Boolean).join(" · ");
  };
  return (
    <div className="space-y-2">
      {choisie ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-marque-50 px-3 py-2 text-[13px]">
          <span className="font-medium text-marque-700">{choisie.nom}</span>
          <span className="text-[11px] text-zinc-500">{decrire(choisie)}</span>
          {!desactive && (
            <span className="ml-auto flex gap-3">
              <button type="button" className="text-[12px] font-medium text-marque-700 hover:underline" onClick={() => setOuvert(true)}>
                Changer
              </button>
              {vide !== null && (
                <button type="button" className="text-[12px] text-zinc-500 hover:underline" onClick={() => changer("")}>
                  Retirer
                </button>
              )}
            </span>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={desactive}
          className="w-full rounded-xl border border-dashed border-zinc-300 bg-white px-3 py-2 text-left text-[13px] text-zinc-500 hover:border-marque-300"
          onClick={() => setOuvert(true)}
        >
          {vide ?? "À choisir"} : cliquez pour chercher dans l’organigramme
        </button>
      )}
      {ouvert && !desactive && (
        <FenetreStructures
          structures={structures}
          choisie={choisie}
          decrire={decrire}
          titre={titre}
          choisir={(id) => {
            changer(id);
            setOuvert(false);
          }}
          fermer={() => setOuvert(false)}
        />
      )}
    </div>
  );
}

function FenetreStructures({
  structures,
  choisie,
  decrire,
  choisir,
  fermer,
  titre = "Choisir la structure de rattachement",
}: {
  structures: StructureCourte[];
  choisie: StructureCourte | undefined;
  decrire: (s: StructureCourte) => string;
  choisir: (id: string) => void;
  fermer: () => void;
  titre?: string;
}) {
  const { refs } = useSession();
  const parId = new Map(structures.map((s) => [s.id, s]));
  // Premier choix (DG, 11/12/2026) : structure scolaire (un département) ou administrative (le centre)
  // La fenêtre s'ouvre toujours sur les deux cartes : structures administratives ou scolaires
  const [domaine, setDomaine] = useState<"" | "SCOLAIRE" | "ADMIN">("");
  const [dep, setDep] = useState<string>("");
  const domaineActuel = choisie ? (choisie.departementId != null ? "SCOLAIRE" : "ADMIN") : "";
  const [q, setQ] = useState("");
  const [nombre, setNombre] = useState(PAR_PAGE);
  const [actif, setActif] = useState(0);
  // Branches déroulées : au départ, le chemin de la structure actuelle
  const [ouverts, setOuverts] = useState<Set<number>>(() => {
    const o = new Set<number>();
    // Le sommet de l'administration centrale est déjà déroulé (Cabinet, directions générales…)
    for (const s of structures) if (s.departementId == null && !s.parentId) o.add(s.id);
    for (let p = choisie?.parentId ? parId.get(choisie.parentId) : undefined; p; p = p.parentId ? parId.get(p.parentId) : undefined) o.add(p.id);
    return o;
  });
  // Rubriques d'un département ouvertes : la direction, les inspections, et celle de la structure actuelle
  const [familles, setFamilles] = useState<Set<string>>(() => new Set(["DIRECTION", "INSPECTION", ...(choisie ? [familleDe(choisie)] : [])]));
  const basculerFamille = (f: string) =>
    setFamilles((o) => {
      const n = new Set(o);
      if (n.has(f)) n.delete(f);
      else n.add(f);
      return n;
    });
  // À l'ouverture, la structure actuelle est montrée au milieu de la liste
  const liste = useRef<HTMLUListElement>(null);
  useEffect(() => {
    liste.current?.querySelector("[data-choisie]")?.scrollIntoView({ block: "center" });
  }, [domaine, dep]);
  const basculer = (id: number) =>
    setOuverts((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const mots = cleRecherche(q).split(/\s+/).filter(Boolean);
  const dansLieu = (s: StructureCourte) => (domaine === "ADMIN" ? s.departementId == null : domaine === "SCOLAIRE" && (!dep || String(s.departementId) === dep));
  const nombreDuDep = (id: number) => structures.filter((s) => s.departementId === id).length;
  const centrales = structures.filter((s) => s.departementId == null);
  const scolaires = structures.filter((s) => s.departementId != null);

  // Les lignes montrées : titres de groupe et structures (avec leurs sous-structures à dérouler)
  type LigneS = { s: StructureCourte; profondeur: number; enfants: number };
  type Ligne = { titre: string; famille?: string } | LigneS;
  const lignes: Ligne[] = [];
  /** Une structure et, si elle est déroulée, ses sous-structures (écoles en dernier, par ordre alphabétique). */
  const branche = (s: StructureCourte, profondeur: number, enfantsDe: Map<number, StructureCourte[]>, vus: Set<number>) => {
    if (vus.has(s.id)) return;
    vus.add(s.id);
    const enfants = enfantsDe.get(s.id) ?? [];
    lignes.push({ s, profondeur, enfants: enfants.length });
    if (ouverts.has(s.id)) for (const e of enfants) branche(e, profondeur + 1, enfantsDe, vus);
  };

  if (mots.length) {
    // Recherche : dans tout l'organigramme ; les noms qui commencent par ce qui est tapé d'abord, ceux du lieu ouvert en tête
    const tape = mots.join(" ");
    const rang = (s: StructureCourte) => {
      const nom = cleRecherche(s.nom).trim();
      const sigle = cleRecherche(s.sigle ?? "").trim();
      if (nom === tape || sigle === tape) return 0;
      if (nom.startsWith(tape) || sigle.startsWith(tape)) return 1;
      if (nom.split(" ").some((m) => m.startsWith(mots[0]))) return 2;
      return 3;
    };
    const trouvees = structures
      .filter((s) => {
        const parent = s.parentId ? parId.get(s.parentId) : undefined;
        const cle = cleRecherche(`${s.nom} ${s.sigle} ${s.localite ?? ""} ${parent?.sigle ?? ""} ${parent?.nom ?? ""}`);
        return mots.every((m) => cle.includes(m));
      })
      .map((s) => ({ s, r: rang(s) }))
      .sort((a, b) => a.r - b.r || Number(!dansLieu(a.s)) - Number(!dansLieu(b.s)) || FAMILLES_STRUCTURE.findIndex((f) => f.code === familleDe(a.s)) - FAMILLES_STRUCTURE.findIndex((f) => f.code === familleDe(b.s)) || alpha(a.s, b.s));
    for (const { s } of trouvees) lignes.push({ s, profondeur: 0, enfants: 0 });
  } else if (domaine === "ADMIN") {
    // Administration centrale : l'arbre de l'organigramme (le serveur sert les structures dans son ordre)
    const ids = new Set(centrales.map((s) => s.id));
    const enfantsDe = new Map<number, StructureCourte[]>();
    for (const s of centrales) if (s.parentId && ids.has(s.parentId)) enfantsDe.set(s.parentId, [...(enfantsDe.get(s.parentId) ?? []), s]);
    const vus = new Set<number>();
    for (const s of centrales) if (!s.parentId || !ids.has(s.parentId)) branche(s, 0, enfantsDe, vus);
  } else if (domaine === "SCOLAIRE" && dep) {
    // Un département, rangé par familles : la direction départementale, ses services, les
    // inspections (chacune déroule ses écoles), puis les écoles rattachées à aucune d'elles
    const duDep = scolaires.filter((s) => String(s.departementId) === dep);
    const ids = new Set(duDep.filter((s) => familleDe(s) !== "ECOLE").map((s) => s.id));
    const enfantsDe = new Map<number, StructureCourte[]>();
    for (const s of duDep) if (familleDe(s) === "ECOLE" && s.parentId && ids.has(s.parentId) && parId.get(s.parentId)?.type !== "DDEPPSA") enfantsDe.set(s.parentId, [...(enfantsDe.get(s.parentId) ?? []), s]);
    for (const l of enfantsDe.values()) l.sort(alpha);
    const rattachees = new Set([...enfantsDe.values()].flat().map((s) => s.id));
    const vus = new Set<number>();
    for (const f of FAMILLES_STRUCTURE.filter((x) => x.code !== "CENTRALE")) {
      const l = duDep.filter((s) => familleDe(s) === f.code && !rattachees.has(s.id)).sort(alpha);
      if (!l.length) continue;
      lignes.push({ titre: f.code === "ECOLE" ? `Écoles rattachées à aucune inspection (${l.length})` : `${f.libelle} (${l.length})`, famille: f.code });
      if (familles.has(f.code)) for (const s of l) branche(s, 0, enfantsDe, vus);
    }
  }
  // Recherche : par tranches ; parcours : tout ce qui est déroulé
  let vues = 0;
  const montrees: Ligne[] = [];
  for (const l of lignes) {
    if ("s" in l) {
      if (mots.length && vues >= nombre) break;
      vues++;
    }
    montrees.push(l);
  }
  const total = lignes.filter((l) => "s" in l).length;
  const choix = montrees.filter((l): l is LigneS => "s" in l).map((l) => l.s);
  const toutDeplier = (oui: boolean) => {
    const racines = structures.filter((s) => s.departementId == null && !s.parentId).map((s) => s.id);
    setOuverts(new Set(oui ? structures.filter((s) => dansLieu(s) && s.parentId).map((s) => s.parentId!) : racines));
    setFamilles(new Set(oui ? FAMILLES_STRUCTURE.map((f) => f.code) : []));
  };
  const changerLieu = (d: "" | "SCOLAIRE" | "ADMIN", departement = "") => {
    setDomaine(d);
    setDep(departement);
    setActif(0);
  };
  const chemin = domaine === "ADMIN" ? "Structures administratives" : domaine === "SCOLAIRE" ? `Structures scolaires${dep ? ` › ${refs.departements.find((d) => String(d.id) === dep)?.nom ?? ""}` : ""}` : "";

  return (
    <Modale titre={titre} ouverte fermer={fermer} large>
      <div
        className="space-y-3"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActif((i) => Math.min(i + 1, choix.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActif((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && choix[actif]) {
            e.preventDefault();
            choisir(String(choix[actif].id));
          }
        }}
      >
        {choisie && (
          <div className="rounded-xl bg-marque-50 px-3 py-2 text-[12px] text-zinc-600">
            Actuellement : <span className="font-semibold text-marque-700">{choisie.nom}</span> {decrire(choisie) && <span className="text-zinc-500">· {decrire(choisie)}</span>}
          </div>
        )}
        <Saisie
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setNombre(PAR_PAGE);
            setActif(0);
          }}
          placeholder="Ou tapez directement un nom, un sigle, une localité…"
          className="w-full"
        />

        {mots.length ? null : !domaine ? (
          // 1. Type de structure
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { d: "ADMIN" as const, titre: "Structures administratives", texte: "Le Cabinet, les directions générales, les directions centrales, leurs services et bureaux.", n: centrales.length },
              { d: "SCOLAIRE" as const, titre: "Structures scolaires", texte: "Par département : la direction départementale, ses services, les inspections et leurs écoles.", n: scolaires.length },
            ].map((x) => (
              <button
                key={x.d}
                type="button"
                onClick={() => changerLieu(x.d)}
                className="flex min-h-36 flex-col rounded-2xl bg-white p-5 text-left ring-1 ring-zinc-200 transition hover:bg-marque-50 hover:ring-2 hover:ring-marque-300"
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-marque-50 text-marque-700">{x.d === "ADMIN" ? <Landmark className="size-5" /> : <School className="size-5" />}</span>
                <span className="mt-3 text-[15px] font-semibold text-encre">{x.titre}</span>
                <p className="mt-1 text-[12px] text-zinc-500">{x.texte}</p>
                <span className="mt-auto pt-2 text-[11px] text-zinc-400">
                  {x.n} structures{domaineActuel === x.d ? " · la structure actuelle est ici" : ""}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <button type="button" className="rounded-lg px-2 py-1 font-medium text-marque-700 hover:bg-marque-50" onClick={() => changerLieu(domaine === "SCOLAIRE" && dep ? "SCOLAIRE" : "")}>
              ← {domaine === "SCOLAIRE" && dep ? "Autre département" : "Autre type de structure"}
            </button>
            <span className="font-semibold text-zinc-700">{chemin}</span>
            {(domaine === "ADMIN" || dep) && (
              <span className="ml-auto flex gap-1">
                <button type="button" className="rounded-lg px-2 py-1 text-zinc-600 hover:bg-zinc-100" onClick={() => toutDeplier(true)}>
                  Tout dérouler
                </button>
                <button type="button" className="rounded-lg px-2 py-1 text-zinc-600 hover:bg-zinc-100" onClick={() => toutDeplier(false)}>
                  Tout replier
                </button>
              </span>
            )}
          </div>
        )}

        {!mots.length && domaine === "SCOLAIRE" && !dep ? (
          // 2. Le département
          <div className="grid gap-2 sm:grid-cols-3">
            {refs.departements.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => changerLieu("SCOLAIRE", String(d.id))}
                className={cx(
                  "flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] ring-1 hover:bg-marque-50 hover:ring-marque-300",
                  choisie?.departementId === d.id ? "bg-marque-50 ring-marque-300" : "bg-white ring-zinc-200",
                )}
                title={choisie?.departementId === d.id ? "Département de la structure actuelle" : undefined}
              >
                <span className="font-medium">{d.nom}</span>
                <span className="text-[11px] text-zinc-400">{nombreDuDep(d.id)}</span>
              </button>
            ))}
          </div>
        ) : (mots.length || domaine === "ADMIN" || dep) ? (
          <>
            <div className="px-1 text-[11px] text-zinc-500">
              {mots.length
                ? `${total} structure(s) trouvée(s) dans tout l’organigramme${domaine ? ", celles du lieu ouvert en tête" : ""}`
                : `Cliquez sur un nom pour le choisir ; la flèche déroule ce qui y est rattaché (${domaine === "ADMIN" ? "directions, services, bureaux" : "les écoles d’une inspection"})`}{" "}
              · flèches et Entrée pour choisir au clavier
            </div>
            <ul ref={liste} className="max-h-[26rem] overflow-y-auto rounded-xl bg-white ring-1 ring-zinc-200">
              {montrees.map((l, i) =>
                "titre" in l ? (
                  <li key={`t${i}`} className="sticky top-0 z-10 bg-zinc-100">
                    {l.famille ? (
                      <button
                        type="button"
                        onClick={() => basculerFamille(l.famille!)}
                        className="flex w-full items-center gap-1 px-1.5 py-1.5 text-left text-[11px] font-semibold tracking-wide text-zinc-600 uppercase hover:bg-zinc-200"
                      >
                        <ChevronRight className={cx("size-4 transition", familles.has(l.famille) && "rotate-90")} />
                        {l.titre}
                      </button>
                    ) : (
                      <div className="px-3 py-1.5 text-[11px] font-semibold tracking-wide text-zinc-600 uppercase">{l.titre}</div>
                    )}
                  </li>
                ) : (
                  <li key={l.s.id} data-choisie={choisie?.id === l.s.id ? "" : undefined} className={cx("flex items-center", choix[actif]?.id === l.s.id && "bg-marque-50")} style={{ paddingLeft: `${0.25 + l.profondeur * 1.25}rem` }}>
                    {l.enfants ? (
                      <button
                        type="button"
                        onClick={() => basculer(l.s.id)}
                        title={ouverts.has(l.s.id) ? "Replier" : `Dérouler (${l.enfants})`}
                        className="flex size-7 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200"
                      >
                        <ChevronRight className={cx("size-4 transition", ouverts.has(l.s.id) && "rotate-90")} />
                      </button>
                    ) : (
                      <span className="size-7 shrink-0" />
                    )}
                    <button
                      type="button"
                      onMouseEnter={() => setActif(choix.indexOf(l.s))}
                      onClick={() => choisir(String(l.s.id))}
                      className={cx("flex min-w-0 flex-1 items-baseline gap-2 py-1.5 pr-3 text-left text-[13px]", choisie?.id === l.s.id && "font-semibold text-marque-700")}
                    >
                      <span className="font-medium">{l.s.nom}</span>
                      {l.s.sigle && l.s.sigle !== l.s.nom && <span className="text-[11px] text-zinc-500">{l.s.sigle}</span>}
                      {!!l.enfants && !ouverts.has(l.s.id) && <span className="shrink-0 text-[11px] whitespace-nowrap text-zinc-400">{l.enfants} rattachée(s)</span>}
                      <span className="ml-auto shrink-0 text-[11px] text-zinc-400">{mots.length ? decrire(l.s) : l.s.localite}</span>
                    </button>
                  </li>
                ),
              )}
              {mots.length > 0 && total > vues && (
                <li>
                  <button type="button" className="w-full px-3 py-2 text-center text-[12px] font-medium text-marque-700 hover:bg-marque-50" onClick={() => setNombre(nombre + PAR_PAGE)}>
                    Voir les {Math.min(PAR_PAGE, total - vues)} suivantes ({total - vues} restantes)
                  </button>
                </li>
              )}
              {!total && (
                <li className="px-3 py-3 text-[12px] text-zinc-500">
                  Aucune structure trouvée{mots.length ? " : vérifiez l’orthographe, ou tapez une partie du nom seulement" : ""}. Si l’école n’est pas encore dans l’organigramme, le DG l’ajoute dans Administration › Organigramme.
                </li>
              )}
            </ul>
          </>
        ) : null}
        <div className="flex justify-end">
          <Bouton onClick={fermer}>Fermer</Bouton>
        </div>
      </div>
    </Modale>
  );
}
