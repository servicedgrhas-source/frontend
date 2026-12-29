import { direManquesReference, lireReference, manquesReference } from "@/lib/references-actes";

/*
 * Le rectificatif d'une note (29/12/2026) : la note qui en corrige une autre, quand le nom, la date ou le
 * lieu y étaient mal écrits. On garde sa référence et son scan, pour information : rien d'autre ne change.
 * Dans la fiche : vide (la question n'a pas eu de réponse), « Non », « Oui » (sa référence reste à écrire),
 * ou sa référence (« Rectificatif n° 45/MEPPSA-CAB du 12/03/2024 »).
 */
export const QUESTION_RECTIFICATIF = "Y a-t-il un rectificatif ?";
export const estRectificatif = (code: string) => /^RECTIFICATIF(_|$)/.test(code);

export const reponseRectificatif = (v: string | null | undefined): "" | "OUI" | "NON" => {
  const t = (v ?? "").trim();
  return !t ? "" : /^non$/i.test(t) ? "NON" : "OUI";
};
/** « Non » : la question a sa réponse, il n'y a rien à montrer ni à scanner. */
export const pasDeRectificatif = (code: string, v: unknown) => estRectificatif(code) && typeof v === "string" && reponseRectificatif(v) === "NON";
/** Sa référence ; vide tant qu'elle n'est pas écrite. */
export const referenceRectificatif = (v: string | null | undefined) => (/^(oui|non)$/i.test((v ?? "").trim()) ? "" : (v ?? "").trim());

/** Ce qui reste à écrire de sa référence, en une phrase ; vide s'il n'y en a pas, ou si tout y est. */
export function manqueAuRectificatif(v: string | null | undefined): string {
  if (reponseRectificatif(v) !== "OUI") return "";
  const r = lireReference(referenceRectificatif(v));
  return direManquesReference(manquesReference(r, true), r.suite);
}

/** En clair, sur une carte ou à l'impression ; vide s'il n'y en a pas. */
export const rectificatifLisible = (v: string | null | undefined) => (reponseRectificatif(v) !== "OUI" ? "" : referenceRectificatif(v) || "Rectificatif : référence à écrire");
