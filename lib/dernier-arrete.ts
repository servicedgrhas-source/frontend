/** Une date (AAAA-MM-JJ ou JJ/MM/AAAA, seule ou à la fin d'un acte) en AAAA-MM-JJ ; "" sinon. */
export const jourDe = (v: unknown): string => {
  const t = typeof v === "string" ? v.trim() : "";
  const fr = /(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (fr) return `${fr[3]}-${fr[2]}-${fr[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : "";
};

/** La date de chaque ligne de « Grade et échelon successifs » (AAAA-MM-JJ, "" si elle n'en a pas). */
function datesDesLignes(promotions: unknown): string[] {
  return typeof promotions === "string"
    ? promotions
        .split(" ; ")
        .map((x) => x.split(" | ").map((y) => y.trim()))
        .filter((x) => x.some(Boolean))
        // (la date du rectificatif de l'acte n'est pas celle du changement, 29/12/2026)
        .map((x) => x.filter((y) => !/^rectificatif/i.test(y)))
        // (une case qui n'est qu'une date : celle du changement ; sinon la date de l'acte)
        .map((x) => jourDe(x.find((y) => /^(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})$/.test(y))) || x.map(jourDe).find(Boolean) || "")
    : Array.isArray(promotions)
      ? (promotions as Record<string, unknown>[]).map((l) => jourDe(l?.DATE) || jourDe(l?.TEXTE))
      : [];
}

/** La date de la ligne la plus récente de « Grade et échelon successifs » (AAAA-MM-JJ), "" sans ligne datée. */
export const dateDeLaDerniereLigne = (promotions: unknown) => [...datesDesLignes(promotions)].sort().at(-1) ?? "";

/**
 * La date de la dernière promotion (ou du dernier avancement) suit la ligne la plus récente de « Grade
 * et échelon successifs » (DG, 22/12/2026) : elle n'est jamais plus ancienne qu'elle, comme dans le
 * calcul de la prochaine promotion. Retirer ou corriger la ligne qui la donnait la ramène à la date
 * d'avant : celle choisie à la main, sinon celle de la base, ou à la ligne devenue la plus récente.
 * « sous » : la date d'avant les lignes (gardée avec la fiche) ; « tapee » : la date choisie à la main.
 */
export function dateDePromotionQuiSuit(avant: { date: string; promotions: string; sous?: string }, apres: { promotions: string; tapee?: string }, base: string): { date: string; sous: string } {
  const derniere = dateDeLaDerniereLigne(apres.promotions);
  const plusRecente = (a: string, b: string) => (b && b > jourDe(a) ? b : a);
  // (au clavier, l'année se tape chiffre par chiffre : « 0202 » n'est pas encore une date à corriger)
  if (apres.tapee !== undefined) return { date: Number(jourDe(apres.tapee).slice(0, 4)) < 1950 && apres.tapee ? apres.tapee : plusRecente(apres.tapee, derniere), sous: apres.tapee };
  const suivait = !!avant.date && jourDe(avant.date) === dateDeLaDerniereLigne(avant.promotions);
  const sous = avant.sous ?? (suivait ? base : avant.date);
  return { date: plusRecente(sous, derniere), sous };
}

/**
 * Les lignes (à partir de 1) de la promotion la plus récente : leur arrêté scanné vaut « l'arrêté de la
 * dernière promotion » (20/12/2026). La même règle que backend/src/recensement/pieces-lignes.ts.
 * « promotions » : le tableau de la fiche, ou son texte sur le téléphone (« date | acte | … ; … »).
 */
export function dernieresPromotions(promotions: unknown, dateGrade: unknown): number[] {
  const dates = datesDesLignes(promotions);
  const derniere = [...dates].sort().at(-1) ?? "";
  if (!derniere) return dates.length === 1 ? [1] : [];
  if (jourDe(dateGrade) > derniere) return [];
  return dates.flatMap((d, i) => (d === derniere ? [i + 1] : []));
}
