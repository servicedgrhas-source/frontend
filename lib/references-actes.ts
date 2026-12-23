/*
 * Les références des actes (19/12/2026) : « Arrêté n° 21996/MFPTSS/DGFP du 31/12/2025 », « Note de
 * service n° 1038/MEPPSA-CAB du 15/10/2026 ». Sur le terrain, on ne tape que le numéro et les
 * lettres qui le suivent, et on choisit la date : l'application écrit le reste (« n° », « / », « du »).
 */

export interface Reference {
  /** « Arrêté », « Décret », « Note de service »… (vide : pas écrite). */
  nature: string;
  numero: string;
  /** Ce qui suit la barre : « MEPPSA-CAB ». */
  suite: string;
  /** AAAA-MM-JJ. */
  date: string;
}
export const REFERENCE_VIDE: Reference = { nature: "", numero: "", suite: "", date: "" };

/** Majuscules sans accents, même longueur que le texte (les positions se correspondent). */
const plat = (t: string) =>
  [...t]
    .map((x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase())
    .map((x, i) => (x.length === 1 ? x : [...t][i]))
    .join("");

const MOIS = ["JANVIER", "FEVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOUT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DECEMBRE"];
const NATURES: Record<string, string> = {
  ARRETE: "Arrêté", ARR: "Arrêté", AR: "Arrêté", A: "Arrêté",
  DECRET: "Décret", DEC: "Décret", D: "Décret",
  "NOTE DE SERVICE": "Note de service", NS: "Note de service", NOTE: "Note",
  N: "", NO: "", "": "",
};

const iso = (j: string, m: number, a: string) => {
  const annee = a.length === 4 ? Number(a) : Number(a) + (Number(a) > new Date().getFullYear() % 100 ? 1900 : 2000);
  const jour = Number(j);
  return m >= 1 && m <= 12 && jour >= 1 && jour <= 31 ? `${annee}-${String(m).padStart(2, "0")}-${String(jour).padStart(2, "0")}` : "";
};

/** La date à la fin du texte (« du 12/05/2020 », « du 12 mai 2020 ») : sa place et sa valeur. */
function dateFinale(p: string): { debut: number; date: string } | null {
  const chiffres = /(?:^|\s)(?:DU\s+|EN DATE DU\s+)?(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\s*$/.exec(p);
  if (chiffres) {
    const date = iso(chiffres[1], Number(chiffres[2]), chiffres[3]);
    return date ? { debut: chiffres.index, date } : null;
  }
  const lettres = new RegExp(`(?:^|\\s)(?:DU\\s+|EN DATE DU\\s+)?(\\d{1,2})(?:ER)?\\s+(${MOIS.join("|")})\\s+(\\d{4})\\s*$`).exec(p);
  if (!lettres) return null;
  const date = iso(lettres[1], MOIS.indexOf(lettres[2]) + 1, lettres[3]);
  return date ? { debut: lettres.index, date } : null;
}

/** Lire une référence déjà écrite, d'où qu'elle vienne. Ce qui ne se lit pas rend un numéro vide. */
export function lireReference(v: string): Reference {
  const t = (v ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!t) return REFERENCE_VIDE;
  const p = plat(t);
  const fin = dateFinale(p);
  const texte = (fin ? t.slice(0, fin.debut) : t).trim();
  const q = plat(texte);
  const m = /^([A-Z][A-Z' .-]*?)?\s*(?:N\s*[°ºO]?\s*\.?\s*)?(\d.*)$/.exec(q);
  const mots = (m ? (m[1] ?? "") : q).replace(/[.\s]+$/, "").replace(/\s+DU$/, "");
  const nature = mots in NATURES ? NATURES[mots] : texte.slice(0, mots.length).replace(/^./, (x) => x.toUpperCase());
  if (!m) return { nature, numero: "", suite: "", date: fin?.date ?? "" };
  const reste = texte.slice(texte.length - m[2].length);
  const n = /^(\d[^\s/]*)\s*\/?\s*(.*)$/.exec(reste);
  return { nature, numero: (n?.[1] ?? reste).toUpperCase(), suite: (n?.[2] ?? "").toUpperCase(), date: fin?.date ?? "" };
}

export type MorceauReference = "numero" | "suite" | "date";
/**
 * Ce qui manque à une référence commencée (23/12/2026) : le numéro sans ses lettres, sans sa date…
 * Choisir sa nature la commence aussi (« commence »). Rien si elle est vide, complète, ou si c'est un
 * texte libre où rien ne se lit. Des lettres arrêtées en route (« MEPPSA- ») manquent aussi.
 */
export function manquesReference(r: Reference, commence = false): MorceauReference[] {
  const morceaux: MorceauReference[] = ["numero", "suite", "date"];
  if (!commence && morceaux.every((k) => !r[k].trim())) return [];
  return morceaux.filter((k) => !r[k].trim() || (k === "suite" && /[-/]$/.test(r.suite.trim())));
}
/** Le dire en une phrase ; "" s'il ne manque rien. */
export function direManquesReference(manques: MorceauReference[], lettres = ""): string {
  const noms: Record<MorceauReference, string> = { numero: "le numéro", suite: lettres.trim() ? `la fin des lettres après « ${lettres.trim()} »` : "les lettres après la barre", date: "la date" };
  return manques.length ? `Il manque ${manques.map((k) => noms[k]).join(", ").replace(/, (?=[^,]*$)/, " et ")}.${manques.join() === "suite" && !lettres.trim() ? " Laissez vide si le papier n’en a pas." : ""}` : "";
}

/** L'écrire au format attendu : « Arrêté n° 20464 du 12/05/2020 », « N° 45/DDEPPSA-NIARI du 02/10/2026 ». */
export function ecrireReference(r: Reference): string {
  const suite = r.suite.trim().replace(/^[/\s]+|[/\s]+$/g, "");
  const numero = r.numero.trim();
  if (!numero && !suite && !r.date) return "";
  const no = numero || suite ? `${r.nature ? "n°" : "N°"} ${numero}${suite ? `${numero ? "/" : ""}${suite}` : ""}` : "";
  return [r.nature, no, r.date ? `du ${r.date.split("-").reverse().join("/")}` : ""].filter(Boolean).join(" ");
}
