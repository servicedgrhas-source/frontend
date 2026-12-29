import { lireReference } from "@/lib/references-actes";

/*
 * Les affectations et les nominations successives d'un agent (DG, 29/12/2026) : nationales (la note du
 * ministère) ou locales (dans un bureau, un service, une division). On y demande la même chose : la note, la
 * prise de service, le lieu ; pour une nomination, la fonction aussi, et si c'est encore son poste. C'est sa
 * carrière : le module « Nominations » n'en reçoit rien.
 */
type LigneLue = Record<string, string>;

const dit = (v: string | undefined, mot: RegExp) => mot.test((v ?? "").trim());
/** « Nationale », « Locale », ou vide : pas encore dit (le code au bureau, le mot sur le téléphone). */
export const niveauDe = (l: LigneLue) => (dit(l.NIVEAU, /^nationale$/i) ? "Nationale" : dit(l.NIVEAU, /^locale$/i) ? "Locale" : "");
/** Il occupe encore ce poste ; il ne l'occupe plus. Sans réponse : ni l'un ni l'autre. */
export const encoreSonPoste = (l: LigneLue) => dit(l.EN_COURS, /^oui$/i);
export const plusSonPoste = (l: LigneLue) => dit(l.EN_COURS, /^non$/i);

/**
 * Une note signée dans le système dit aussi ce qu'elle est : « Note de service n° … du 15/10/2026 (nomination :
 * Directeur de CEG) ». La référence se lit sans cette mention, qui reste écrite.
 */
export function sansMention(note: string | undefined): { reference: string; mention: string } {
  const t = (note ?? "").trim();
  const m = /\s*\(([^()]*)\)$/.exec(t);
  return m ? { reference: t.slice(0, m.index), mention: m[1].trim() } : { reference: t, mention: "" };
}
export const avecMention = (reference: string, mention: string) => (reference && mention ? `${reference} (${mention})` : reference);

const jour = (v: string | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(v ?? "") ? v!.slice(0, 10).split("-").reverse().join("/") : (v ?? "").trim());
/** Sous le lieu d'une affectation, ou sous la fonction d'une nomination : « Nationale · Note n° … · prise de service le … ». */
export function direLigneDuPoste(l: LigneLue, nomination: boolean): string {
  return [
    niveauDe(l),
    nomination && l.LIEU?.trim(),
    l.NOTE?.trim(),
    l.DATE?.trim() && `prise de service le ${jour(l.DATE)}`,
    nomination && !encoreSonPoste(l) && l.FIN?.trim() && `jusqu’au ${jour(l.FIN)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Ce qui reste à dire d'une ligne, sur sa carte : jamais bloquant (les lettres manquantes se voient dans sa
 * fenêtre). Une école téléchargée avant le 29/12/2026 n'a pas la case « nationale ou locale ».
 */
export function manqueALaLigne(l: LigneLue, nomination: boolean): string[] {
  const r = lireReference(sansMention(l.NOTE).reference);
  return [
    "NIVEAU" in l && !niveauDe(l) && "nationale ou locale",
    !l.NOTE?.trim() ? "la note" : !r.numero ? "le numéro de la note" : !r.date && "la date de la note",
    nomination && !l.FONCTION?.trim() && "la fonction",
    nomination && !encoreSonPoste(l) && !plusSonPoste(l) && "si c’est encore son poste",
    !l.LIEU?.trim() && "le lieu",
    !l.DATE?.trim() && "la prise de service",
  ].filter((x): x is string => !!x);
}

/** Les fonctions que l'on tient d'une note de nomination : directeur, économe, chef de bureau… */
const NOMMEES = /^(DIRECT(EUR|RICE)|PROVISEUR|CENSEUR|SURVEILLANTE? GENERALE?|ECONOME|INTENDANTE?|INSPECT(EUR|RICE)|CHEF(FE)? D|COORDONNAT(EUR|RICE)|CONSEILLERE? (PEDAGOGIQUE|TECHNIQUE)|SECRETAIRE GENERALE?)/;
export const estUnPosteNomme = (fonction: string | null | undefined) =>
  NOMMEES.test(
    (fonction ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .trim(),
  );
