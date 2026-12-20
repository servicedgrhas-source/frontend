const jourDe = (v: unknown): string => {
  const t = typeof v === "string" ? v.trim() : "";
  const fr = /(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (fr) return `${fr[3]}-${fr[2]}-${fr[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : "";
};

/**
 * Les lignes (à partir de 1) de la promotion la plus récente : leur arrêté scanné vaut « l'arrêté de la
 * dernière promotion » (20/12/2026). La même règle que backend/src/recensement/pieces-lignes.ts.
 * « promotions » : le tableau de la fiche, ou son texte sur le téléphone (« date | acte | … ; … »).
 */
export function dernieresPromotions(promotions: unknown, dateGrade: unknown): number[] {
  const dates =
    typeof promotions === "string"
      ? promotions
          .split(" ; ")
          .map((x) => x.split(" | ").map((y) => y.trim()))
          .filter((x) => x.some(Boolean))
          // (une case qui n'est qu'une date : celle du changement ; sinon la date de l'acte)
          .map((x) => jourDe(x.find((y) => /^(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})$/.test(y))) || x.map(jourDe).find(Boolean) || "")
      : Array.isArray(promotions)
        ? (promotions as Record<string, unknown>[]).map((l) => jourDe(l?.DATE) || jourDe(l?.TEXTE))
        : [];
  const derniere = [...dates].sort().at(-1) ?? "";
  if (!derniere) return dates.length === 1 ? [1] : [];
  if (jourDe(dateGrade) > derniere) return [];
  return dates.flatMap((d, i) => (d === derniere ? [i + 1] : []));
}
