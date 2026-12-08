"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Aide, cx } from "@/components/ui";

/**
 * La fiche de répartition, comme celle du chef (« Fiche relative à la répartition des volontaires de
 * l'enseignement à recruter et incidence mensuelle », 07/12/2026) : une ligne par cycle et spécialité
 * (préscolaire, primaire, DEMA, administration, puis le collège et le lycée matière par matière), une
 * colonne par département, puis l'effectif total, le taux de bourse, les montants et les reçus.
 * Mêmes places dans la fenêtre de la campagne et dans la répartition par département.
 */

export interface CaseFiche {
  quota: number;
  places: number;
  /** Parmi les placés : ceux dont c'est déjà le département retenu (validé, ou dans une note). */
  retenus: number;
  demandeurs: number;
  premierChoix: number;
}
export interface LigneFiche {
  valeur: string;
  cycle: string;
  specialite: string;
  taux: number;
  recus: number;
  effectif: number;
  places: number;
  montantMensuel: number;
  montantAnnuel: number;
  cases: CaseFiche[];
}
export interface SommeFiche {
  parDepartement: number[];
  placesParDepartement: number[];
  effectif: number;
  places: number;
  montantMensuel: number;
  montantAnnuel: number;
  recus: number;
}
export interface Fiche {
  volontaires: number;
  anneeScolaire: string;
  departements: { id: number; nom: string; court: string }[];
  groupes: {
    code: string;
    total: string;
    lignes: LigneFiche[];
    somme: SommeFiche;
    /** Places tapées pour tout le collège (ou le lycée) avant la fiche par matière, par département. */
    prevuParDepartement?: number[] | null;
  }[];
  general: SommeFiche;
}

const nf = new Intl.NumberFormat("fr-FR");
const fcfa = (n: number) => nf.format(n);

/** Le titre d'une ligne : « Collège · Français », « DEMA · Dessin », « Primaire ». */
export const libelleLigne = (l: LigneFiche) => (l.cycle === l.specialite ? l.cycle : `${l.cycle} · ${l.specialite}`);

/** Une case à taper : enregistrée en quittant la case, ou avec Entrée. */
function CasePlaces({ quota, places, fixer, libelle, source }: { quota: number; places: number; fixer: (n: number) => void; libelle: string; source: object }) {
  const [valeur, setValeur] = useState(quota ? String(quota) : "");
  const champ = useRef<HTMLInputElement>(null);
  const enEnvoi = useRef(false);
  // À chaque rechargement de la fiche, la case montre ce qui est vraiment enregistré (08/12/2026 : un
  // chiffre non enregistré restait affiché en gris, et le total semblait faux) ; sauf pendant la frappe
  // ou l'envoi de cette case (sa propre réponse rechargera la fiche)
  useEffect(() => {
    if (!enEnvoi.current && champ.current !== document.activeElement) setValeur(quota ? String(quota) : "");
  }, [quota, source]);
  return (
    <div className="flex items-center gap-0.5">
      <input
        ref={champ}
        value={valeur}
        onChange={(e) => setValeur(e.target.value.replace(/\D/g, ""))}
        onBlur={(e) => {
          // La valeur de la case elle-même (pas l’état, qui peut avoir un temps de retard)
          const n = Number(e.target.value.replace(/\D/g, "") || 0);
          if (n !== quota) {
            enEnvoi.current = true;
            Promise.resolve(fixer(n)).finally(() => {
              enEnvoi.current = false;
            });
          }
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        onFocus={(e) => e.target.select()}
        placeholder="0"
        inputMode="numeric"
        aria-label={libelle}
        title={libelle}
        className={cx(
          "h-6 w-full min-w-8 rounded-md bg-transparent px-1 text-center text-[12.5px] tabular-nums outline-none placeholder:text-zinc-300 hover:bg-white focus:bg-white focus:ring-2 focus:ring-marque-400",
          quota > 0 && "font-semibold text-encre",
        )}
      />
      {/* Les personnes déjà placées ici (brouillon, départements retenus, notes), pour fixer en connaissance */}
      {places > 0 && (
        <span
          title={`${places} personne(s) déjà placée(s) ici pour ${quota} place(s)`}
          className={cx(
            "shrink-0 rounded px-1 text-[10.5px] font-semibold tabular-nums",
            places > quota ? "bg-rouge-100 text-rouge-700" : places === quota ? "bg-emerald-100 text-emerald-800" : "bg-or-100 text-or-800",
          )}
        >
          {places}
        </span>
      )}
    </div>
  );
}

/** Une case en mode « Choisir les noms » : placés / places, couleur selon où on en est. */
function CaseNoms({ c, titre, ouvrir }: { c: CaseFiche; titre: string; ouvrir: () => void }) {
  const ton =
    c.quota > 0 && c.places > c.quota
      ? "bg-rouge-100 text-rouge-700"
      : c.quota > 0 && c.places === c.quota
        ? "bg-emerald-100 text-emerald-800"
        : c.quota > 0 && c.places > 0
          ? "bg-or-100 text-or-800"
          : c.quota > 0
            ? "bg-white text-encre ring-1 ring-zinc-300"
            : c.places > 0
              ? "bg-rouge-100 text-rouge-700"
              : "text-zinc-300";
  return (
    <button type="button" onClick={ouvrir} title={titre} className={cx("h-6 w-full min-w-8 rounded-md px-0.5 text-center text-[11.5px] font-semibold tabular-nums hover:ring-2 hover:ring-marque-400", ton)}>
      {c.quota > 0 ? `${c.places}/${c.quota}` : c.places > 0 ? c.places : "·"}
    </button>
  );
}

export function FicheRepartitionTableau({
  fiche,
  mode,
  fixer,
  ouvrir,
  oublierPrevu,
}: {
  fiche: Fiche;
  mode: "places" | "noms";
  fixer?: (departementId: number, ligne: LigneFiche, places: number) => void;
  ouvrir?: (departement: { id: number; nom: string }, ligne: LigneFiche) => void;
  /** Ne plus rappeler les places tapées pour tout le cycle (« Collège » ou « Lycée »). */
  oublierPrevu?: (cycle: string) => void;
}) {
  const deps = fiche.departements;
  const th = "border border-zinc-300 px-1 py-1 font-semibold whitespace-normal";
  const td = "border border-zinc-200 px-1 py-px";
  // Largeurs fixes : les deux premières colonnes restent visibles quand on fait défiler la fiche
  const sticky1 = "sticky left-0 z-10 w-[100px] min-w-[100px] max-w-[100px]";
  const sticky2 = "sticky left-[100px] z-10 w-[106px] min-w-[106px] max-w-[106px]";

  // Les places tapées pour tout le collège (ou le lycée), rappelées tant que les matières diffèrent
  const cycleDe: Record<string, string> = { COLLEGE: "Collège", LYCEE: "Lycée" };
  const rappels = fiche.groupes
    .filter((g) => g.prevuParDepartement?.some((n, i) => n !== g.somme.parDepartement[i]))
    .map((g) => {
      const prevu = g.prevuParDepartement!;
      // Un exemple pris dans la fiche : le premier département où les deux nombres diffèrent
      const i = prevu.findIndex((n, j) => n !== g.somme.parDepartement[j]);
      return { cycle: cycleDe[g.code], total: prevu.reduce((t, n) => t + n, 0), ex: { dep: deps[i].court, matieres: g.somme.parDepartement[i], avant: prevu[i] } };
    });
  const ligneTotal = (texte: string, s: SommeFiche, general = false, prevu?: number[] | null) => (
    <tr className={cx("font-semibold text-zinc-900", general ? "bg-zinc-300" : "bg-zinc-200")}>
      <td colSpan={2} className={cx(td, "sticky left-0 z-10 border-zinc-300 text-[11px] whitespace-normal uppercase", general ? "bg-zinc-300" : "bg-zinc-200")}>
        {texte}
      </td>
      {s.parDepartement.map((n, i) => (
        <td key={deps[i].id} className={cx(td, "border-zinc-300 text-center")}>
          {mode === "noms" ? `${s.placesParDepartement[i]}/${n}` : n}
          {mode === "places" && prevu && prevu[i] !== n && (
            <span className="ml-0.5 text-[10px] font-semibold text-or-700" title={`Avant la fiche par matière, ${prevu[i]} place(s) avaient été tapées pour tout le cycle à ${deps[i].nom}.`}>
              /{prevu[i]}
            </span>
          )}
        </td>
      ))}
      <td className={cx(td, "border-zinc-300 text-center")}>{mode === "noms" ? `${nf.format(s.places)}/${nf.format(s.effectif)}` : nf.format(s.effectif)}</td>
      <td className={cx(td, "border-zinc-300")} />
      <td className={cx(td, "border-zinc-300 text-right")}>{fcfa(s.montantMensuel)}</td>
      <td className={cx(td, "border-zinc-300 text-right")}>{fcfa(s.montantAnnuel)}</td>
      <td className={cx(td, "border-zinc-300 text-center")}>{nf.format(s.recus)}</td>
    </tr>
  );

  return (
    <div>
      {mode === "places" &&
        rappels.map((x) => (
          <div key={x.cycle} className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-or-100 px-3 py-2 text-[12.5px] text-or-800">
            <span>
              {x.cycle} : {nf.format(x.total)} places avaient été tapées pour tout le {x.cycle.toLowerCase()}, sans matière ; elles ne comptent plus. Sur « Total{" "}
              {x.cycle.toLowerCase()} », le nombre orange les rappelle : à {x.ex.dep}, {x.ex.matieres}/{x.ex.avant} veut dire {x.ex.matieres} place(s) tapée(s) par matière pour {x.ex.avant}{" "}
              tapée(s) avant. Tapez les matières, puis cliquez « Ne plus les rappeler ».
            </span>
            {oublierPrevu && (
              <button type="button" onClick={() => oublierPrevu(x.cycle)} className="font-semibold underline underline-offset-2 hover:text-or-900">
                Ne plus les rappeler
              </button>
            )}
          </div>
        ))}
      <div className="overflow-x-auto rounded-xl ring-1 ring-zinc-300">
        <table className="w-full border-collapse text-[12px] whitespace-nowrap tabular-nums">
          <thead className="bg-zinc-100 text-[11.5px] text-zinc-700">
            <tr>
              <th rowSpan={2} className={cx(th, sticky1, "bg-zinc-100")}>
                Cycle
              </th>
              <th rowSpan={2} className={cx(th, sticky2, "bg-zinc-100")}>
                Spécialité
              </th>
              <th colSpan={deps.length} className={th}>
                Départements
              </th>
              <th rowSpan={2} className={cx(th, "w-16")}>
                Effectif total
              </th>
              <th rowSpan={2} className={cx(th, "w-16")}>
                Taux de bourse
              </th>
              <th rowSpan={2} className={cx(th, "w-24")}>
                Montant mensuel
              </th>
              <th rowSpan={2} className={cx(th, "w-28")}>
                Montant annuel
              </th>
              <th rowSpan={2} className={cx(th, "w-14")}>
                <span className="inline-flex items-center gap-1">
                  Reçus
                  <Aide>Dossiers retenus de cette spécialité qui ne sont pas encore dans une note : ceux que l’on peut placer.</Aide>
                </span>
              </th>
            </tr>
            <tr>
              {deps.map((d) => (
                <th key={d.id} className={cx(th, "min-w-[42px] text-[10.5px] leading-tight font-medium")} title={d.nom}>
                  {d.court}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fiche.groupes.map((g) => (
              <Fragment key={g.code}>
                {g.lignes.map((l, i) => {
                  const premier = i === 0 || g.lignes[i - 1].cycle !== l.cycle;
                  let n = 1;
                  while (g.lignes[i + n]?.cycle === l.cycle) n++;
                  const trop = mode === "places" && l.effectif > l.recus;
                  return (
                    <tr key={l.valeur} className="hover:bg-marque-50/40">
                      {premier && (
                        <td rowSpan={n} className={cx(td, sticky1, "bg-white text-center text-[10.5px] font-semibold whitespace-normal uppercase text-zinc-800")}>
                          <div className="w-[92px] whitespace-normal">{l.cycle}</div>
                        </td>
                      )}
                      <td className={cx(td, sticky2, "bg-white text-[12px] leading-tight whitespace-normal text-zinc-800")}>
                        <div className="w-[96px] whitespace-normal">{l.specialite}</div>
                      </td>
                      {l.cases.map((c, j) => (
                        <td key={deps[j].id} className={cx(td, "px-0.5 text-center", c.quota > 0 && mode === "places" && "bg-marque-50/50")}>
                          {mode === "places" ? (
                            <CasePlaces
                              key={l.valeur}
                              quota={c.quota}
                              places={c.places}
                              source={c}
                              fixer={(x) => fixer?.(deps[j].id, l, x)}
                              libelle={`${deps[j].nom} · ${libelleLigne(l)} : places`}
                            />
                          ) : (
                            <CaseNoms
                              c={c}
                              ouvrir={() => ouvrir?.(deps[j], l)}
                              titre={`${deps[j].nom} · ${libelleLigne(l)} : ${c.places} placé(s)${c.retenus ? ` (dont ${c.retenus} déjà retenu(s) ici)` : ""} sur ${c.quota} place(s) ; ${c.demandeurs} ${c.demandeurs > 1 ? "l’ont" : "l’a"} demandé (${c.premierChoix} en 1er choix). Cliquez pour choisir les noms.`}
                            />
                          )}
                        </td>
                      ))}
                      <td className={cx(td, "text-center font-semibold", trop ? "bg-or-100 text-or-800" : "text-encre")} title={trop ? `Plus de places (${l.effectif}) que de reçus (${l.recus}) : des places resteront vides.` : undefined}>
                        {mode === "noms" ? `${nf.format(l.places)}/${nf.format(l.effectif)}` : nf.format(l.effectif)}
                      </td>
                      <td className={cx(td, "text-right text-zinc-600")}>{l.taux ? fcfa(l.taux) : "—"}</td>
                      <td className={cx(td, "text-right")}>{l.montantMensuel ? fcfa(l.montantMensuel) : "-"}</td>
                      <td className={cx(td, "text-right")}>{l.montantAnnuel ? fcfa(l.montantAnnuel) : "-"}</td>
                      <td className={cx(td, "text-center text-zinc-600")}>{nf.format(l.recus)}</td>
                    </tr>
                  );
                })}
                {ligneTotal(g.total, g.somme, false, g.prevuParDepartement)}
              </Fragment>
            ))}
            {ligneTotal("Total général", fiche.general, true)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Le titre de la fiche, comme sur le papier du chef. */
export function TitreFiche({ fiche }: { fiche: Fiche }) {
  return (
    <div className="mb-3 text-center">
      <div className="text-[13px] font-bold tracking-wide text-encre uppercase">
        Fiche relative à la répartition de {nf.format(fiche.volontaires)} volontaires de l’enseignement à recruter et incidence mensuelle
      </div>
      <div className="text-[12px] font-semibold text-zinc-600 uppercase">Année scolaire {fiche.anneeScolaire}</div>
      {fiche.general.effectif > 0 && fiche.general.effectif !== fiche.volontaires && (
        <div className="mx-auto mt-2 w-fit rounded-lg bg-or-100 px-3 py-1 text-[12px] text-or-800">
          La fiche compte {nf.format(fiche.general.effectif)} places pour un quota de {nf.format(fiche.volontaires)} volontaires : ajustez les places ou le quota de la campagne.
        </div>
      )}
    </div>
  );
}
