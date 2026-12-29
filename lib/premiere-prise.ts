/*
 * La toute première prise de service (30/12/2026) : les années de service partent de là. Celle qui est notée
 * passe avant (« Oui, c'est l'actuelle », ou sa date) ; sinon, la plus ancienne prise de service écrite sur la
 * fiche (même règle que le serveur, premiere-prise.ts). Fonctionnaires et contractuels seulement : le temps de
 * volontaire ou de communautaire ne compte pas.
 */
export const PREMIERE_PRISE = "PREMIERE_PRISE_SERVICE";
export const DATE_PREMIERE_PRISE = "DATE_PREMIERE_PRISE_SERVICE";
export const QUESTION_PREMIERE_PRISE = "Est-ce sa toute première prise de service ?";

const ISO = /^(19|20)\d{2}-\d{2}-\d{2}$/;
const enIso = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  const d = /^\d{2}\/\d{2}\/\d{4}$/.test(t) ? t.split("/").reverse().join("-") : t;
  return ISO.test(d) ? d : "";
};
export const enJour = (d: string) => d.split("-").reverse().join("/");

export interface FicheDesPrises {
  statut: string;
  actuelle?: string;
  /** « OUI », « NON », ou vide. */
  reponse?: string;
  premiere?: string;
  recrutement?: string;
  /** Il a été volontaire ou communautaire (son parcours le dit) : sans date de recrutement, aucune date n'est prise toute seule. */
  pasRecruteAvant?: boolean;
  affectations: Record<string, string>[];
  nominations: Record<string, string>[];
}
export interface PriseEcrite {
  date: string;
  /** « affectation à EPP Exemple ». */
  ou: string;
}
/** La question ne se pose ni pour un volontaire, ni pour un communautaire. */
export const avecPremierePrise = (statut: string) => ["FONCTIONNAIRE", "CONTRACTUEL"].includes(statut);

/** Les prises de service écrites sur la fiche, la plus ancienne d'abord ; celles d'avant son recrutement n'y sont pas. */
function prisesEcrites(f: FicheDesPrises): PriseEcrite[] {
  const debut = enIso(f.recrutement);
  if (!debut && f.pasRecruteAvant) return [];
  return [
    { date: enIso(f.actuelle), ou: "sa prise de service actuelle" },
    ...f.affectations.map((l) => ({ date: enIso(l.DATE), ou: l.LIEU?.trim() ? `affectation à ${l.LIEU.trim()}` : "une affectation successive" })),
    ...f.nominations.map((l) => ({ date: enIso(l.DATE), ou: l.FONCTION?.trim() ? `nomination : ${l.FONCTION.trim()}` : "une nomination successive" })),
  ]
    .filter((x) => x.date && x.date >= debut)
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}
const dire = (x: PriseEcrite) => `${enJour(x.date)} (${x.ou})`;

/** Celle qui est notée. */
const notee = (f: FicheDesPrises) => (f.reponse === "OUI" ? enIso(f.actuelle) : enIso(f.premiere));
/** La date que le système prend pour ses années de service, et d'où elle vient ; null : aucune. */
export function premiereRetenue(f: FicheDesPrises): (PriseEcrite & { notee: boolean }) | null {
  if (!avecPremierePrise(f.statut)) return null;
  const n = notee(f);
  // (notée avant son recrutement : c'est du temps de volontaire ou de communautaire, jamais compté)
  if (n && n >= enIso(f.recrutement)) return { date: n, ou: f.reponse === "OUI" ? "sa prise de service actuelle" : "notée ici", notee: true };
  const [x] = prisesEcrites(f);
  return x ? { ...x, notee: false } : null;
}
/** Années révolues depuis cette date. */
export function anneesDepuis(date: string): number {
  const [a, m, j] = date.split("-").map(Number);
  const t = new Date();
  return t.getFullYear() - a - (t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < j) ? 1 : 0);
}

export interface AlertePrise {
  texte: string;
  /** Un geste qui corrige : cette date devient la première. */
  prendre?: string;
}
/**
 * Ce qui ne va pas, dit en rouge, sans jamais bloquer. « avant » : la fiche telle qu'elle est dans la base, pour
 * une prise de service actuelle qui change alors que la réponse était « Oui ».
 */
export function alertesPremierePrise(f: FicheDesPrises, avant?: { reponse?: string; actuelle?: string }): AlertePrise[] {
  if (!avecPremierePrise(f.statut)) return [];
  const oui = f.reponse === "OUI";
  const n = notee(f);
  if (oui && !n) return [{ texte: "Écrivez d’abord la date de prise de service actuelle, juste au-dessus." }];
  if (!n) return [];
  const alertes: AlertePrise[] = [];
  const ancienne = enIso(avant?.actuelle);
  const change = oui && avant?.reponse === "OUI" && !!ancienne && ancienne !== n;
  const [x] = prisesEcrites(f);
  const plusAncienne = x && x.date < n ? x : null;
  // (jamais deux dates proposées à la fois : la plus ancienne des deux)
  if (change && !(plusAncienne && plusAncienne.date <= ancienne))
    alertes.push({
      texte: `La prise de service actuelle a changé : c’était le ${enJour(ancienne)}, et c’était sa première. S’il a changé de poste, gardez le ${enJour(ancienne)} comme première. Si la date était seulement mal écrite, laissez « Oui ».`,
      prendre: ancienne,
    });
  else if (plusAncienne)
    alertes.push({
      texte: oui
        ? `« Oui » ne va pas : une prise de service plus ancienne est écrite, le ${dire(plusAncienne)}. Si elle est juste, sa première n’est pas l’actuelle. Sinon, corrigez-la là où elle est écrite.`
        : `Le ${enJour(n)} ne peut pas être sa première prise de service : une plus ancienne est écrite, le ${dire(plusAncienne)}. Prenez celle-là, ou corrigez-la là où elle est écrite.`,
      prendre: plusAncienne.date,
    });
  const debut = enIso(f.recrutement);
  if (debut && n < debut)
    alertes.push({ texte: `Le ${enJour(n)} est avant sa date de recrutement (${enJour(debut)}). Le temps de volontaire ou de communautaire ne compte pas : écrivez sa première prise de service depuis son recrutement.` });
  return alertes;
}
/** « Non », et la date n'est pas écrite : ce que le système fera, sans rien exiger. */
export function sansDatePremiere(f: FicheDesPrises): string {
  const r = premiereRetenue(f);
  return `S’il ne la connaît plus, laissez vide : ${r ? `le système prend la plus ancienne écrite, le ${dire(r)}.` : "le système prendra la plus ancienne écrite dans ses affectations et ses nominations."}`;
}
