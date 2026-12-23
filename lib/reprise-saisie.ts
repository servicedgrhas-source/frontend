/** Une case vide est une case vide : "", null, absente, tableau sans ligne. L'ordre des cases d'une ligne ne compte pas. */
function enCle(v: unknown): string {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "";
  if (Array.isArray(v)) return `[${v.map(enCle).join(",")}]`;
  if (typeof v === "object")
    return `{${Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => [k, enCle(x)])
      .filter(([, x]) => x)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${k}:${x}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

/**
 * La fiche revient du serveur (après « Enregistrer », ou modifiée par quelqu'un d'autre) pendant qu'on
 * tape : ce qui a été changé à l'écran depuis reste tel quel, tout le reste prend la valeur du serveur
 * (23/12/2026 : ce qu'on tapait pendant l'enregistrement était perdu sans un mot).
 * « avant » : ce que l'écran contenait au moment de l'envoi, sinon la fiche telle qu'elle a été ouverte.
 */
export function reprendreSaisie(ecran: Record<string, unknown>, avant: Record<string, unknown>, serveur: Record<string, unknown>): Record<string, unknown> {
  const d = { ...serveur };
  for (const k of new Set([...Object.keys(ecran), ...Object.keys(avant)])) if (enCle(ecran[k]) !== enCle(avant[k])) d[k] = ecran[k] ?? null;
  return d;
}
