"use client";

/*
 * Les cases du recensement sur téléphone (19/12/2026) : tout ce qui peut se choisir se choisit (date,
 * année, échelon en chiffres romains, grade, spécialité), et la référence d'un acte se tape à moitié :
 * l'application écrit « Arrêté n° », « / » et « du ». Ce qui est enregistré garde le format d'avant.
 */
import { Camera, CheckCircle2, ChevronDown, Plus, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FeuilleBas } from "@/components/recensement/feuille-bas";
import { Scanner, type DocumentScanne } from "@/components/recensement/scanner";
import type { Proposition } from "@/components/recensement/specialites-academiques";
import { Bouton, cx } from "@/components/ui";
import { romain } from "@/lib/libelles";
import { chercher, preparer } from "@/lib/recherche-souple";
import { referenceRectificatif, reponseRectificatif } from "@/lib/rectificatif";
import { direManquesReference, ecrireReference, lireReference, manquesReference, type Reference } from "@/lib/references-actes";

const CASE = "h-11 w-full min-w-0 rounded-md border border-zinc-200 bg-white px-3 text-[15px] text-encre outline-none focus:border-marque-500 focus:ring-2 focus:ring-marque-200";
const TUILE = (actif: boolean) => cx("flex h-12 cursor-pointer items-center justify-center rounded-lg border text-[15px]", actif ? "border-marque-600 bg-marque-600 font-semibold text-white" : "border-zinc-200 bg-white text-encre active:bg-marque-50");
const LIEN = "cursor-pointer text-[13px] text-zinc-500 underline";

/** Les réponses les plus courantes, à toucher sous une case vide. */
export function ChoixRapides({ choix, prendre, nom }: { choix: { valeur: string; libelle?: string }[]; prendre: (v: string) => void; nom: string }) {
  if (!choix.length) return null;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={nom}>
      {choix.map((x) => (
        <button key={x.valeur} type="button" onClick={() => prendre(x.valeur)} className="min-h-10 cursor-pointer rounded-full bg-marque-50 px-3.5 py-1.5 text-left text-[14px] font-medium text-marque-800 ring-1 ring-marque-200 active:bg-marque-100">
          {x.libelle ?? x.valeur}
        </button>
      ))}
    </div>
  );
}

/** Une case qui ouvre une fenêtre : la valeur, une flèche. */
export function CaseOuvrir({ texte, vide, ouvrir, classe, grande, commun }: { texte: string; vide: string; ouvrir: () => void; classe?: string; grande?: boolean; commun?: Record<string, unknown> }) {
  return (
    <button type="button" {...commun} onClick={ouvrir} className={cx(classe ?? CASE, "flex cursor-pointer items-center gap-1 text-left", !texte && "text-zinc-400")}>
      <span className="min-w-0 flex-1 truncate">{texte || vide}</span>
      <ChevronDown className={cx("shrink-0 text-zinc-400", grande === false ? "size-4" : "size-5")} />
    </button>
  );
}

/* ------------------------------ Une date, une année ------------------------------ */

const MOIS_ANNEE = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** Jours du mois (m de 1 à 12) ; sans année, février garde son 29. */
const joursDuMois = (m: number | null, a: number | null) => (m ? new Date(a ?? 2000, m, 0).getDate() : 31);
type MorceauxDate = { j: number | null; m: number | null; a: number | null };
const lireDate = (v: string): MorceauxDate => {
  const x = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || "");
  return x ? { j: +x[3], m: +x[2], a: +x[1] } : { j: null, m: null, a: null };
};

/** Les années, de la plus récente à la plus ancienne ; on arrive devant l'année choisie (ou `vue`). */
function GrilleAnnees({ choisie, vue, depuis, choisir }: { choisie: number | null; vue: number; depuis: number; choisir: (a: number) => void }) {
  const cette = new Date().getFullYear();
  const repere = useRef<HTMLButtonElement | null>(null);
  // (accolades nécessaires : sur les navigateurs récents, scrollIntoView rend une promesse)
  useEffect(() => {
    repere.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div className="grid max-h-[55vh] grid-cols-4 gap-1.5 overflow-y-auto">
      {Array.from({ length: cette + 1 - depuis }, (_, i) => cette - i).map((a) => (
        <button key={a} type="button" ref={a === (choisie ?? vue) ? repere : undefined} onClick={() => choisir(a)} className={TUILE(choisie === a)}>
          {a}
        </button>
      ))}
    </div>
  );
}

/**
 * Une date choisie comme sur un téléphone Android (18/12/2026) : trois cases Jour, Mois, Année ; chacune
 * ouvre sa fenêtre (les jours du mois choisi, les 12 mois, les années). Seul l'affichage change : la
 * date s'enregistre comme avant, AAAA-MM-JJ, dès que les trois sont choisis.
 */
export function ChoixDate({ valeur, maj, titre, commun, manque, change, faux, naissance, enfant }: { valeur: string; maj: (v: string) => void; titre: string; commun?: Record<string, unknown>; manque?: boolean; change?: boolean; /** Refusée par le serveur : en rouge, même remplie. */ faux?: boolean; naissance?: boolean; enfant?: boolean }) {
  const [p, setP] = useState<MorceauxDate>(() => lireDate(valeur));
  const [vu, setVu] = useState(valeur);
  if (valeur !== vu) {
    setVu(valeur);
    setP(lireDate(valeur));
  }
  const [ouvert, setOuvert] = useState<"j" | "m" | "a" | null>(null);
  const cette = new Date().getFullYear();
  const poser = (n: Partial<MorceauxDate>) => {
    const x = { ...p, ...n };
    // Un 31 qui n'existe plus dans le mois choisi devient le dernier jour du mois
    if (x.j && x.j > joursDuMois(x.m, x.a)) x.j = joursDuMois(x.m, x.a);
    setP(x);
    if (x.j && x.m && x.a) maj(`${x.a}-${String(x.m).padStart(2, "0")}-${String(x.j).padStart(2, "0")}`);
    // La case suivante s'ouvre seule tant qu'il en manque une
    setOuvert(!x.m ? "m" : !x.a ? "a" : !x.j ? "j" : null);
  };
  const vider = () => {
    setP({ j: null, m: null, a: null });
    setOuvert(null);
    if (valeur) maj("");
  };
  // Pas d'année choisie : on montre d'abord celles d'un adulte en âge de travailler (ou d'un enfant)
  const anneeVue = naissance ? (enfant ? cette - 10 : cette - 35) : cette;
  const bouton = (quoi: "j" | "m" | "a", libelle: string, texte: string | null) => (
    <button
      type="button"
      onClick={() => setOuvert(quoi)}
      aria-label={`${titre} : ${libelle.toLowerCase()}`}
      className={cx(
        "flex h-11 min-w-0 cursor-pointer flex-col justify-center rounded-md border px-2 text-left leading-tight",
        faux || (manque && !texte && !change) ? "border-2 border-rouge-500 bg-rouge-50" : change ? "border-or-300 bg-or-50" : "border-zinc-200 bg-white",
      )}
    >
      <span className="text-[10px] font-medium tracking-wide text-zinc-500 uppercase">{libelle}</span>
      <span className={cx("truncate text-[15px]", texte ? "text-encre" : "text-zinc-400")}>{texte ?? "—"}</span>
    </button>
  );
  return (
    <div {...commun} className="grid w-full grid-cols-[1fr_1.7fr_1.2fr] gap-1.5">
      {bouton("j", "Jour", p.j ? String(p.j) : null)}
      {bouton("m", "Mois", p.m ? MOIS_ANNEE[p.m - 1] : null)}
      {bouton("a", "Année", p.a ? String(p.a) : null)}
      {ouvert && (
        <FeuilleBas titre={`${titre} : ${ouvert === "j" ? "le jour" : ouvert === "m" ? "le mois" : "l’année"}`} fermer={() => setOuvert(null)}>
          <div className="space-y-3">
            {ouvert === "j" && (
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: joursDuMois(p.m, p.a) }, (_, i) => i + 1).map((j) => (
                  <button key={j} type="button" onClick={() => poser({ j })} className={TUILE(p.j === j)}>
                    {j}
                  </button>
                ))}
              </div>
            )}
            {ouvert === "m" && (
              <div className="grid grid-cols-3 gap-1.5">
                {MOIS_ANNEE.map((nom, i) => (
                  <button key={nom} type="button" onClick={() => poser({ m: i + 1 })} className={TUILE(p.m === i + 1)}>
                    {nom}
                  </button>
                ))}
              </div>
            )}
            {ouvert === "a" && <GrilleAnnees choisie={p.a} vue={anneeVue} depuis={1920} choisir={(a) => poser({ a })} />}
            {(p.j || p.m || p.a) && (
              <button type="button" className={LIEN} onClick={vider}>
                Effacer la date
              </button>
            )}
          </div>
        </FeuilleBas>
      )}
    </div>
  );
}

/** L'année d'obtention d'un diplôme : choisie, jamais tapée. Une ancienne écriture (« 98-99 ») reste lisible. */
export function ChoixAnnee({ valeur, maj, titre, classe, grande, commun, manque }: { valeur: string; maj: (v: string) => void; titre: string; classe?: string; grande?: boolean; commun?: Record<string, unknown>; manque?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const prendre = (v: string) => {
    maj(v);
    setOuvert(false);
  };
  return (
    <>
      <CaseOuvrir texte={valeur} vide={manque ? "À choisir" : "Choisir…"} ouvrir={() => setOuvert(true)} classe={classe} grande={grande} commun={commun ?? { "aria-label": titre }} />
      {ouvert && (
        <FeuilleBas titre={titre} fermer={() => setOuvert(false)}>
          <div className="space-y-3">
            <GrilleAnnees choisie={/^\d{4}$/.test(valeur) ? Number(valeur) : null} vue={new Date().getFullYear() - 10} depuis={1950} choisir={(a) => prendre(String(a))} />
            {valeur && (
              <button type="button" className={LIEN} onClick={() => prendre("")}>
                Vider la case
              </button>
            )}
          </div>
        </FeuilleBas>
      )}
    </>
  );
}

/* ------------------------------ Catégorie, échelle, échelon ------------------------------ */

/**
 * Des valeurs à toucher plutôt qu'à écrire. Seule la catégorie est en chiffres romains ; l'échelle et
 * l'échelon sont des chiffres ordinaires (26/12/2026), écrits comme ils sont enregistrés (échelle
 * « 2 », échelon « 4 » ou « HC 1 ») : les calculs d'avancement lisent ce format.
 */
const A_TOUCHER: Record<string, { valeurs: string[]; aide?: string }> = {
  CATEGORIE: { valeurs: ["I", "II", "III"] },
  ECHELLE: { valeurs: ["1", "2", "3"] },
  ECHELON: { valeurs: [...Array.from({ length: 16 }, (_, i) => String(i + 1)), "HC 1", "HC 2", "HC 3", "HC 4"], aide: "HC : hors classe, après l’échelon 16." },
};
export const aToucher = (code: string) => code in A_TOUCHER;
/** La catégorie en romains, même notée « 2 » dans la base ; l'échelle et l'échelon tels quels. */
const enClair = (code: string, v: string) => (code === "CATEGORIE" && /^\d$/.test(v.trim()) ? romain(Number(v)) : v.trim());

export function ChoixAToucher({ code, valeur, maj, titre, classe, grande, commun, manque }: { code: string; valeur: string; maj: (v: string) => void; titre: string; classe?: string; grande?: boolean; commun?: Record<string, unknown>; manque?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const { valeurs, aide } = A_TOUCHER[code];
  const prendre = (v: string) => {
    maj(v);
    setOuvert(false);
  };
  return (
    <>
      <CaseOuvrir texte={enClair(code, valeur)} vide={manque ? "À choisir" : "Choisir…"} ouvrir={() => setOuvert(true)} classe={classe} grande={grande} commun={commun ?? { "aria-label": titre }} />
      {ouvert && (
        <FeuilleBas titre={titre} fermer={() => setOuvert(false)}>
          <div className="space-y-3">
            <div className={cx("grid gap-2", valeurs.length > 4 ? "grid-cols-4" : "grid-cols-3")}>
              {valeurs.map((v) => {
                const oui = v === enClair(code, valeur);
                return (
                  <button key={v} type="button" aria-pressed={oui} onClick={() => prendre(v)} className={cx("flex h-14 cursor-pointer items-center justify-center rounded-xl border text-[17px] leading-none font-semibold", oui ? "border-marque-600 bg-marque-600 text-white" : "border-zinc-200 bg-white text-encre active:bg-marque-50")}>
                    {v}
                  </button>
                );
              })}
            </div>
            {aide && <p className="text-[13px] text-zinc-500">{aide}</p>}
            {valeur && (
              <button type="button" className={LIEN} onClick={() => prendre("")}>
                Vider la case
              </button>
            )}
          </div>
        </FeuilleBas>
      )}
    </>
  );
}

/* ------------------------------ Une liste avec sa recherche ------------------------------ */

/**
 * Une valeur choisie dans une liste (grade, spécialité, lieu de naissance…). La recherche reste en
 * haut, les propositions juste dessous : elles se voient même clavier ouvert (19/12/2026). Une valeur
 * absente de la liste reste possible (« Garder »), toujours au-dessus du clavier.
 */
export function ChoixListe({ titre, valeur, maj, liste, classe, grande, commun, manque, libre }: { titre: string; valeur: string; maj: (v: string) => void; liste: Proposition[]; classe?: string; grande?: boolean; commun?: Record<string, unknown>; manque?: boolean; /** La liste aide seulement : la réponse peut ne pas y être (un bureau d’autrefois), on le dit. */ libre?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  // (le mot « matière » écrit sous chaque ligne n'est pas cherché : « math » ressortait toutes les matières)
  const index = useMemo(() => (ouvert ? liste.map((o) => ({ item: o, prepare: preparer(`${o.libelle} ${(o.detail ?? "").replace(/^matière/i, "")}`) })) : []), [liste, ouvert]);
  const exacts = q.trim() ? chercher(q, index, 60, false, 0.45).map((x) => x.item) : liste;
  // Un mot de trop (« instituteur princ… ») : on montre quand même ce qui s'en approche
  const proches = exacts.length ? [] : [...new Set(q.split(/\s+/).filter((m) => m.length > 2).flatMap((m) => chercher(m, index, 20, false, 0.6).map((x) => x.item)))].slice(0, 20);
  const trouves = exacts.length ? exacts : proches;
  const tape = q.replace(/[|;]/g, " ").replace(/\s+/g, " ").trim();
  const dejaLa = liste.some((o) => o.libelle.toLowerCase() === tape.toLowerCase());
  const fermer = useCallback(() => {
    setOuvert(false);
    setQ("");
  }, []);
  const prendre = (v: string) => {
    maj(v);
    fermer();
  };
  const choisie = liste.find((o) => o.valeur === valeur);
  return (
    <>
      <CaseOuvrir texte={choisie?.libelle ?? valeur} vide={manque ? "À choisir" : libre ? "Choisir ou écrire…" : "Choisir…"} ouvrir={() => setOuvert(true)} classe={classe} grande={grande} commun={commun ?? { "aria-label": titre }} />
      {ouvert && (
        <FeuilleBas
          titre={titre}
          fermer={fermer}
          pleine
          haut={
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-zinc-400" />
              <input
                // (une liste courte se lit sans chercher : le clavier ne s'ouvre que si on le demande)
                autoFocus={liste.length > 20 || !liste.length}
                value={q}
                onChange={(x) => setQ(x.target.value)}
                placeholder={!liste.length ? "Écrire…" : libre ? "Rechercher ou écrire…" : "Rechercher…"}
                aria-label={`Rechercher : ${titre}`}
                enterKeyHint="search"
                autoComplete="off"
                className="h-12 w-full rounded-xl border border-zinc-200 bg-zinc-50 pr-10 pl-10 text-[16px] outline-none focus:border-marque-500 focus:bg-white focus:ring-2 focus:ring-marque-200"
              />
              {q && (
                <button type="button" aria-label="Effacer la recherche" onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-1.5 text-zinc-400">
                  <X className="size-5" />
                </button>
              )}
            </div>
          }
          pied={
            tape.length >= 2 && !dejaLa ? (
              <button type="button" onClick={() => prendre(tape)} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-zinc-300 px-3 text-left active:bg-zinc-50">
                <Plus className="size-5 shrink-0 text-zinc-500" />
                <span className="min-w-0 flex-1 truncate text-[15px] text-zinc-700">
                  Pas dans la liste : garder <strong>« {tape} »</strong>
                </span>
              </button>
            ) : undefined
          }
        >
          {proches.length > 0 && <p className="px-1 pb-2 text-[13px] text-zinc-500">Pas exactement « {tape} », mais proche :</p>}
          {trouves.length ? (
            <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
              {trouves.map((o) => (
                <li key={o.valeur}>
                  <button type="button" onClick={() => prendre(o.valeur)} className={cx("flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left active:bg-marque-50", valeur === o.valeur && "bg-marque-50")}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] text-encre">{o.libelle}</span>
                      {o.detail && <span className="block text-[12px] text-zinc-500">{o.detail}</span>}
                    </span>
                    {valeur === o.valeur && <CheckCircle2 className="size-5 shrink-0 text-marque-700" />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-1 py-3 text-[14px] text-zinc-500">{tape ? `Rien ne ressemble à « ${tape} ».` : "Écrivez ci-dessus."}</p>
          )}
          {valeur && !tape && (
            <button type="button" className={cx(LIEN, "mt-3")} onClick={() => prendre("")}>
              Vider la case
            </button>
          )}
        </FeuilleBas>
      )}
    </>
  );
}

/* ------------------------------ La référence d'un acte ------------------------------ */

/**
 * On tape le numéro, puis (s'il y en a) les lettres après la barre, toujours en majuscules ; on
 * choisit la date. « Arrêté n° », « / » et « du » s'écrivent tout seuls et ne se touchent pas.
 * Commencée mais pas finie (un numéro sans ses lettres ou sans sa date, une nature choisie sans son
 * numéro : « commence ») : ce qui manque s'entoure en rouge une fois sorti des cases, sans rien
 * bloquer (23/12/2026).
 */
export function SaisieReference({ valeur, maj, nature, titre, manque, change, faux, commence, dateChoisie }: { valeur: string; maj: (v: string) => void; nature: string; titre: string; manque?: boolean; change?: boolean; /** Refusée par le serveur : en rouge, même remplie. */ faux?: boolean; commence?: boolean; dateChoisie?: (iso: string) => void }) {
  const [r, setR] = useState<Reference>(() => lireReference(valeur));
  const [vu, setVu] = useState(valeur);
  if (valeur !== vu) {
    setVu(valeur);
    setR(lireReference(valeur));
  }
  const suite = useRef<HTMLInputElement>(null);
  const [dedans, setDedans] = useState(false);
  const absents = dedans ? [] : manquesReference(r, commence);
  const poser = (n: Partial<Reference>) => {
    const x = { ...r, ...n, nature };
    const texte = ecrireReference(x);
    setR(x);
    setVu(texte);
    maj(texte);
  };
  const propre = (t: string) => t.toUpperCase().replace(/[|;]/g, "");
  // « 1038/MEPPSA » tapé ou collé d'un coup : chaque morceau va à sa place
  const numero = (t: string) => {
    const [n, ...reste] = propre(t).split("/");
    if (t.includes("/")) {
      poser({ numero: n.trim(), suite: reste.join("/") || r.suite });
      suite.current?.focus();
    } else poser({ numero: n });
  };
  const attendu = ecrireReference({ ...r, nature });
  const bord = faux || (manque && !change) ? "border-2 border-rouge-500 bg-rouge-50" : change ? "border-or-300 bg-or-50" : "border-zinc-200 bg-white";
  const boite = (absent: boolean) => cx("flex h-11 items-stretch overflow-hidden rounded-md border focus-within:border-marque-500 focus-within:ring-2 focus-within:ring-marque-200", absent ? "border-2 border-rouge-500 bg-rouge-50" : bord);
  const frappe = { onFocus: () => setDedans(true), onBlur: () => setDedans(false) };
  const fixe = "flex shrink-0 items-center border-r border-zinc-200 bg-zinc-100 px-3 text-[15px] whitespace-nowrap text-zinc-600 select-none";
  const champ = "w-full min-w-0 bg-transparent px-3 text-[15px] text-encre outline-none";
  return (
    <div className="space-y-1.5 font-normal">
      <div className={boite(absents.includes("numero"))}>
        <span className={fixe}>{nature ? `${nature} n°` : "N°"}</span>
        <input {...frappe} className={champ} value={r.numero} onChange={(e) => numero(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="numéro" aria-label={`${titre} : numéro`} enterKeyHint="next" onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), suite.current?.focus())} />
      </div>
      <div className={boite(absents.includes("suite"))}>
        <span className={fixe}>/</span>
        <input ref={suite} {...frappe} className={cx(champ, "uppercase placeholder:normal-case")} value={r.suite} onChange={(e) => poser({ suite: propre(e.target.value) })} autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="lettres du papier" aria-label={`${titre} : lettres après la barre`} />
      </div>
      <div className="flex items-center gap-2">
        <span className="w-6 shrink-0 text-center text-[15px] text-zinc-600">du</span>
        <div className="min-w-0 flex-1">
          <ChoixDate
            valeur={r.date}
            maj={(d) => {
              poser({ date: d });
              dateChoisie?.(d);
            }}
            titre={`${titre} : date`}
            change={change && !absents.includes("date")}
            manque={manque || absents.includes("date")}
            faux={faux}
          />
        </div>
      </div>
      {absents.length > 0 && (
        <p role="alert" className="text-[12px] leading-snug text-rouge-700">
          {direManquesReference(absents, r.suite)}
        </p>
      )}
      {valeur && valeur !== attendu ? (
        <p className="text-[12px] text-or-800">Dans la fiche : « {valeur} »</p>
      ) : (
        attendu && <p className="text-[12px] text-zinc-500">{attendu}</p>
      )}
    </div>
  );
}

const ACTES_DE_GRADE = ["Arrêté", "Décret"];
/**
 * L'acte d'un changement de grade (arrêté, décret), d'une nomination (note de service, arrêté, décret),
 * ou un autre que l'on nomme, puis sa référence. « habitude » : la nature la plus courante, déjà choisie ;
 * rien n'est réclamé tant qu'on n'a rien écrit.
 */
export function SaisieActe({ valeur, maj, titre, dateChoisie, natures = ACTES_DE_GRADE, habitude = "" }: { valeur: string; maj: (v: string) => void; titre: string; dateChoisie?: (iso: string) => void; natures?: string[]; habitude?: string }) {
  const [nature, setNature] = useState(() => lireReference(valeur).nature || (valeur ? "" : habitude));
  const [autre, setAutre] = useState(() => !!nature && !natures.includes(nature));
  const [touchee, setTouchee] = useState(false);
  const poser = (n: string, libre: boolean) => {
    setNature(n);
    setAutre(libre);
    setTouchee(true);
    // (rien d'écrit : la nature seule ne fait pas une référence)
    const r = lireReference(valeur);
    if (r.numero || r.date) maj(ecrireReference({ ...r, nature: n }));
  };
  return (
    <div className="space-y-1.5">
      <div className={cx("grid gap-1.5", natures.length % 2 ? "grid-cols-2" : "grid-cols-3")}>
        {[...natures, "Autre"].map((x) => {
          const oui = x === "Autre" ? autre : !autre && nature === x;
          return (
            <button key={x} type="button" aria-pressed={oui} onClick={() => (x === "Autre" ? poser("", true) : poser(x, false))} className={TUILE(oui)}>
              {x}
            </button>
          );
        })}
      </div>
      {autre && <input className={CASE} value={nature} onChange={(e) => poser(e.target.value.replace(/[|;]/g, "").replace(/^./, (x) => x.toUpperCase()), true)} placeholder={`Quel acte ? (décision${natures.includes("Note de service") ? "" : ", note de service"}…)`} aria-label={`${titre} : nature de l’acte`} />}
      {(nature || autre) && <SaisieReference valeur={valeur} maj={maj} nature={nature.trim()} titre={titre} commence={!!nature.trim() && (touchee || !!valeur)} dateChoisie={dateChoisie} />}
    </div>
  );
}

/* ------------------------------ Le rectificatif d'une note ------------------------------ */

export const QUESTION_RECTIFICATIF = "Y a-t-il un rectificatif ?";
/**
 * « Y a-t-il un rectificatif ? » (29/12/2026) : la note qui corrige une erreur de celle que l'on vient
 * d'écrire (« de » : « la note d'affectation », « cet acte »). « Oui » ouvre son numéro, ses lettres et sa
 * date ; son scan se demande juste après. Jamais obligatoire, et rien d'autre ne change sur la fiche.
 * Retoucher la réponse l'efface, sauf si la référence est déjà écrite ; « Non » par erreur, puis « Oui » :
 * la référence tapée revient.
 */
export function SaisieRectificatif({ valeur, maj, de, change, faux, commun }: { valeur: string; maj: (v: string) => void; de: string; change?: boolean; /** Refusée par le serveur : en rouge, même remplie. */ faux?: boolean; commun?: Record<string, unknown> }) {
  const reponse = reponseRectificatif(valeur);
  const reference = referenceRectificatif(valeur);
  const [gardee, setGardee] = useState(reference);
  if (reference && reference !== gardee) setGardee(reference);
  const repondre = (r: "OUI" | "NON") => (r === "NON" ? maj(reponse === "NON" ? "" : "Non") : reponse === "OUI" ? !reference && maj("") : maj(gardee || "Oui"));
  return (
    <div {...commun} className="space-y-1.5 font-normal">
      <p className="text-[12px] leading-snug text-zinc-500">Une autre note qui corrige une erreur de {de} : nom, date, lieu…</p>
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={QUESTION_RECTIFICATIF}>
        {(["OUI", "NON"] as const).map((x) => (
          <button key={x} type="button" aria-pressed={reponse === x} onClick={() => repondre(x)} className={TUILE(reponse === x)}>
            {x === "OUI" ? "Oui" : "Non"}
          </button>
        ))}
      </div>
      {reponse === "OUI" && <SaisieReference valeur={reference} maj={(v) => maj(v || "Oui")} nature="Rectificatif" titre="Rectificatif" change={change && !!reference} faux={faux} commence />}
    </div>
  );
}

/* ------------------------------ La pièce d'une case ------------------------------ */

/** Où en est une pièce : prise ici (elle part avec « Envoyer »), déjà reçue, refusée par le serveur, ou pas encore. */
export type EtatPiece = "attente" | "envoye" | "refuse" | null;
/** Déjà dans la base, scanné par cette équipe ou une autre (29/12/2026) : ne pas le refaire pour rien. */
export const DEJA_SCANNE = "Déjà scanné : il est dans la base. À refaire seulement s’il est illisible.";

/** « Je ne l'ai pas » ou « Scanner » : la pièce est facultative, on peut toujours y revenir par l'icône. */
export function FenetrePiece({ titre, detail, etat, apercu, fermer, scanner, oter }: { titre: string; detail?: string; etat: EtatPiece; /** Ce qui a été scanné, encore sur l'appareil. */ apercu?: React.ReactNode; fermer: () => void; scanner: () => void; oter?: () => void }) {
  return (
    <FeuilleBas titre={titre} fermer={fermer}>
      <div className="space-y-3">
        {apercu}
        {etat === "refuse" ? (
          <p className="flex items-center gap-2 rounded-xl bg-rouge-50 px-3 py-3 text-[15px] text-rouge-800">
            <TriangleAlert className="size-5 shrink-0" /> Refusé à l’envoi : reprenez-le.
          </p>
        ) : etat ? (
          <p className="flex items-center gap-2 rounded-xl bg-marque-50 px-3 py-3 text-[15px] text-marque-800">
            <CheckCircle2 className="size-5 shrink-0" /> {etat === "envoye" ? DEJA_SCANNE : "Déjà scanné : il part avec « Envoyer »."}
          </p>
        ) : (
          detail && <p className="text-[15px] text-zinc-700">{detail}</p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Bouton className="h-12 w-full text-[15px]" onClick={fermer}>
            {etat ? "Fermer" : "Je ne l’ai pas"}
          </Bouton>
          <Bouton variante="principal" className="h-12 w-full text-[15px]" onClick={scanner}>
            <Camera /> {etat ? "Reprendre" : "Scanner"}
          </Bouton>
        </div>
        {oter && (etat === "attente" || etat === "refuse") && (
          <button type="button" onClick={oter} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 text-[14px] font-medium text-rouge-700">
            <Trash2 className="size-4" /> Retirer ce document
          </button>
        )}
      </div>
    </FeuilleBas>
  );
}

/**
 * L'icône de la pièce à côté de sa case : un appareil photo tant qu'elle manque, un rond vert quand on
 * l'a. `demander` (une valeur qui change) ouvre la question « Je ne l'ai pas / Scanner ». Avec un `libelle`,
 * c'est un bouton qui dit lequel : une affectation a sa note et sa prise de service (29/12/2026).
 */
export function IconePiece({ titre, libelle, detail, etat, garder, oter, apercu, demande, fermerDemande, petite }: { titre: string; libelle?: string; detail?: string; etat: EtatPiece; garder: (d: DocumentScanne) => void; oter?: () => void; apercu?: React.ReactNode; demande?: boolean; fermerDemande?: () => void; petite?: boolean }) {
  const [vue, setVue] = useState<"question" | "scan" | null>(null);
  const question = vue === "question" || (demande && vue === null);
  const fermer = () => {
    setVue(null);
    fermerDemande?.();
  };
  const dessin = petite || libelle ? "size-4" : "size-6";
  return (
    <>
      <button
        type="button"
        onClick={() => setVue(etat ? "question" : "scan")}
        aria-label={etat === "refuse" ? `${titre} : refusé, à reprendre` : etat ? `${titre} : scanné` : `Scanner : ${titre.toLowerCase()}`}
        title={titre}
        className={cx("flex shrink-0 cursor-pointer items-center justify-center ring-1", libelle ? "h-10 gap-1.5 rounded-full px-3 text-[13px] font-medium" : petite ? "size-8 rounded-xl" : "size-11 rounded-xl", etat === "refuse" ? "bg-rouge-50 text-rouge-700 ring-rouge-400" : etat ? "bg-marque-600 text-white ring-marque-600" : "bg-white text-marque-700 ring-zinc-300 active:bg-marque-50")}
      >
        {etat === "refuse" ? <TriangleAlert className={dessin} /> : etat ? <CheckCircle2 className={dessin} /> : <Camera className={dessin} />}
        {libelle}
      </button>
      {question && <FenetrePiece titre={titre} detail={detail} etat={etat} apercu={apercu} fermer={fermer} scanner={() => setVue("scan")} oter={oter && (() => (oter(), fermer()))} />}
      {vue === "scan" && (
        <Scanner
          titre={titre}
          fermer={fermer}
          termine={(d) => {
            garder(d);
            fermer();
          }}
        />
      )}
    </>
  );
}
