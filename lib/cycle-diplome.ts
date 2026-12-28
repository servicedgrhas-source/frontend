/**
 * Le cycle du diplôme professionnel actuel (28/12/2026) : le système le met d'après la table des
 * diplômes de la DGRHAS, envoyée par le serveur ; on peut toujours en choisir un autre. La même règle
 * que le serveur (recensement/cycle-diplome.ts), pour le téléphone sans réseau et la fiche du bureau.
 */
export interface CycleDUnDiplome {
  /** Le diplôme, en lettres et chiffres seulement : il reconnaît aussi tout ce qui commence par lui. */
  ecrit: string;
  /** Son cycle ; null : à choisir (« CFEEN » : primaire ou préscolaire). */
  cycle: string | null;
}

const compact = (t: string | undefined) =>
  (t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

/** Le cycle de ce diplôme (l'écriture la plus longue l'emporte) ; null : à choisir. */
export function cycleDuDiplome(cycles: CycleDUnDiplome[] | undefined, diplome: string | undefined): string | null {
  const k = compact(diplome);
  let trouve: CycleDUnDiplome | null = null;
  if (k) for (const x of cycles ?? []) if (k.startsWith(x.ecrit) && (!trouve || x.ecrit.length > trouve.ecrit.length)) trouve = x;
  return trouve?.cycle ?? null;
}

/** Le diplôme change : son cycle suit ; le même diplôme, plus ou moins détaillé, garde le cycle choisi ; sans diplôme, aucun. */
export function cycleApresDiplome(cycles: CycleDUnDiplome[] | undefined, avant: string | undefined, apres: string | undefined, actuel: string | undefined): string {
  const a = compact(avant);
  const b = compact(apres);
  if (!b) return "";
  const propose = cycleDuDiplome(cycles, apres);
  const meme = !a || ((a.startsWith(b) || b.startsWith(a)) && cycleDuDiplome(cycles, avant) === propose);
  return actuel && meme ? actuel : (propose ?? "");
}
