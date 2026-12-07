"use client";

import { Check, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { chercher, mots, preparer } from "@/lib/recherche-souple";

/** Un choix de la liste : son titre, une précision courte, son groupe, d'autres mots pour le trouver. */
export interface ElementCherchable {
  cle: string;
  titre: string;
  detail?: string;
  groupe?: string;
  /** Mots qui ne s'affichent pas mais permettent de le trouver (sigle, anciens noms…). */
  mots?: string;
  /** À droite de la ligne (nombre de comptes…). */
  fin?: ReactNode;
  desactive?: boolean;
  /** Pourquoi il est désactivé (au survol). */
  raison?: string;
}

/**
 * Abréviations de la DGRHAS : on trouve « Chef du service de la coordination des RH » en tapant
 * « ressources humaines », et l'inverse.
 */
const ABREVIATIONS: [RegExp, string][] = [
  [/\bRH\b/i, "ressources humaines"],
  [/\bFP\b/i, "fonction publique"],
  [/\bAS\b/, "administration scolaire"],
  [/\bDG\b/, "directeur général"],
  [/\bDRSC\b/i, "direction des recrutements et du suivi des carrières"],
  [/\bDDEPPSA\b/i, "directeur départemental"],
  [/\bCAP\b/, "commission administrative paritaire"],
  [/\bressources humaines\b/i, "RH"],
  [/\bdirect(eur|ion) départementa/i, "DDEPPSA"],
];
/** Le texte où l'on cherche, avec ses abréviations développées. */
export const texteCherchable = (t: string) => [t, ...ABREVIATIONS.filter(([r]) => r.test(t)).map(([, x]) => x)].join(" ");

/** Tous les mots tapés se retrouvent tels quels (sans accents) : utile pour un sigle ou un mot court. */
const contient = (texte: string, q: string) => {
  const t = ` ${mots(texte).join(" ")} `;
  return mots(q).every((m) => t.includes(m));
};

/**
 * Filtre souple d'une liste déjà préparée (une fois) : d'abord ce qui contient les mots tapés, puis
 * ce qui leur ressemble (fautes, sons, début des mots). Rien de tapé : toute la liste.
 */
export function filtrerSouple<T>(q: string, prepares: { item: T; prepare: ReturnType<typeof preparer>; texte: string }[], max = 500): T[] {
  const cherche = q.trim();
  if (!cherche) return prepares.map((p) => p.item);
  const exacts = prepares.filter((p) => contient(p.texte, cherche));
  const vus = new Set(exacts);
  const proches = chercher(cherche, prepares.filter((p) => !vus.has(p)).map((p) => ({ item: p, prepare: p.prepare })), max).map((r) => r.item);
  return [...exacts, ...proches].slice(0, max).map((p) => p.item);
}

/**
 * Une longue liste à choisir, avec sa recherche (DG, 05/12/2026 : « on doit pouvoir rechercher, et
 * la recherche doit être très souple, on n'est pas là pour écrire à la lettre »). On tape comme on
 * entend : accents, ordre des mots, fautes, début d'un mot, sigle. Flèches ↑ ↓ et Entrée au clavier.
 * Sans recherche, la liste est rangée par groupe ; elle défile dans sa case, sans pousser la page.
 */
export function ListeCherchable({
  elements,
  valeur,
  valeurs,
  choisir,
  placeholder = "Chercher…",
  hauteur = "max-h-72",
  autoFocus,
  sansResultat = "Rien ne correspond. Essayez un autre mot, ou une partie seulement.",
}: {
  elements: ElementCherchable[];
  valeur?: string | null;
  /** Plusieurs choix à la fois (cases à cocher) : choisir() coche ou décoche. */
  valeurs?: string[];
  choisir: (cle: string) => void;
  placeholder?: string;
  hauteur?: string;
  autoFocus?: boolean;
  sansResultat?: string;
}) {
  const [q, setQ] = useState("");
  const [actif, setActif] = useState(0);
  const boite = useRef<HTMLDivElement>(null);
  const prepares = useMemo(
    () =>
      elements.map((e) => ({
        item: e,
        prepare: preparer(texteCherchable([e.titre, e.detail, e.groupe, e.mots].filter(Boolean).join(" "))),
        texte: texteCherchable([e.titre, e.groupe, e.mots].filter(Boolean).join(" ")),
      })),
    [elements],
  );
  const cherche = q.trim();
  const trouves = useMemo(() => filtrerSouple(cherche, prepares, 80), [cherche, prepares]);
  const choisissables = trouves.filter((e) => !e.desactive);

  // Le choix en cours est visible à l'ouverture
  useEffect(() => {
    if (!valeur) return;
    boite.current?.querySelector(`[data-cle="${CSS.escape(valeur)}"]`)?.scrollIntoView({ block: "nearest" });
    // seulement à l'ouverture
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const e = choisissables[actif];
    if (e && cherche) boite.current?.querySelector(`[data-cle="${CSS.escape(e.cle)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [actif, cherche, choisissables]);

  const ligne = (e: ElementCherchable) => {
    const choisi = valeurs ? valeurs.includes(e.cle) : e.cle === valeur;
    const surligne = !!cherche && choisissables[actif]?.cle === e.cle;
    return (
      <button
        key={e.cle}
        type="button"
        data-cle={e.cle}
        disabled={e.desactive}
        title={e.desactive ? e.raison : undefined}
        onClick={() => choisir(e.cle)}
        className={cx(
          "flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45",
          choisi ? "bg-marque-50" : surligne ? "bg-zinc-100" : "hover:bg-zinc-50",
        )}
      >
        <span className={cx("flex size-4 shrink-0 items-center justify-center", valeurs ? "rounded" : "rounded-full", choisi ? "bg-marque-600 text-white" : "ring-1 ring-zinc-300")}>
          {choisi && <Check className="size-3" strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cx("block truncate text-[13px]", choisi ? "font-semibold text-marque-800" : "font-medium text-encre")}>{e.titre}</span>
          {e.detail && <span className="block truncate text-[11px] text-zinc-500">{e.detail}</span>}
        </span>
        {e.fin && <span className="shrink-0 text-[11px] text-zinc-500">{e.fin}</span>}
      </button>
    );
  };

  // Sans recherche : par groupe, dans l'ordre où ils arrivent
  const groupes: { titre: string; elements: ElementCherchable[] }[] = [];
  if (!cherche)
    for (const e of trouves) {
      const g = e.groupe ?? "";
      const dernier = groupes.find((x) => x.titre === g);
      if (dernier) dernier.elements.push(e);
      else groupes.push({ titre: g, elements: [e] });
    }

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
      <div className="relative border-b border-zinc-100">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400" />
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActif(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActif((i) => Math.min(i + 1, choisissables.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActif((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && cherche && choisissables[actif]) {
              e.preventDefault();
              choisir(choisissables[actif].cle);
            } else if (e.key === "Escape" && q) {
              e.stopPropagation();
              setQ("");
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full bg-transparent py-2.5 pr-24 pl-10 text-[13px] text-encre outline-none placeholder:text-zinc-400"
        />
        <span className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1.5 text-[11px] text-zinc-400">
          {cherche ? `${trouves.length} trouvé(s)` : `${elements.length}`}
          {q && (
            <button type="button" onClick={() => (setQ(""), setActif(0))} aria-label="Effacer la recherche" className="cursor-pointer rounded-full p-0.5 hover:bg-zinc-100 hover:text-zinc-600">
              <X className="size-3.5" />
            </button>
          )}
        </span>
      </div>
      <div ref={boite} className={cx("overflow-y-auto", hauteur)}>
        {cherche ? (
          trouves.length ? (
            <div className="divide-y divide-zinc-50">{trouves.map(ligne)}</div>
          ) : (
            <p className="px-3 py-4 text-[12px] text-zinc-500">{sansResultat}</p>
          )
        ) : (
          groupes.map((g) => (
            <div key={g.titre}>
              {g.titre && (
                <p className="sticky top-0 z-10 border-b border-zinc-100 bg-zinc-50/95 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase backdrop-blur">
                  {g.titre} <span className="font-normal normal-case">({g.elements.length})</span>
                </p>
              )}
              <div className="divide-y divide-zinc-50">{g.elements.map(ligne)}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
