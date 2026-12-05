"use client";

import { ArrowRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Tableau, Vide, cx } from "@/components/ui";

/*
 * La réponse d'un calcul du catalogue (01/12/2026) : ce qui est compté, le chiffre, sa réserve, la
 * répartition et la liste. La même dans « Questions et chiffres » et dans l'assistant.
 */

export interface Choix {
  code: string;
  libelle: string;
}
export interface Critere {
  code: string;
  libelle: string;
  type: "choix" | "departement" | "age" | "retraite" | "annee" | "mois";
  choix?: Choix[];
}
export interface Calcul {
  code: string;
  libelle: string;
  unite: string;
  criteres: string[];
  par: Choix[];
  parDefaut?: string;
  page: { href: string; libelle: string };
  /** La réponse donne aussi une somme d'argent (bourses payées). */
  montant?: boolean;
}
export interface Catalogue {
  questions: { theme: string; texte: string; calcul: string; valeurs?: Record<string, string> }[];
  calculs: Calcul[];
  criteres: Critere[];
  departements: { id: number; nom: string }[];
  mois: Choix[];
  annees: Record<string, string[]>;
  sansReponse: { question: string; pourquoi: string; aFaire: string }[];
}
export interface Reponse {
  comprise: string;
  valeurs: Record<string, string>;
  par: string | null;
  total: number | null;
  /** Somme payée (francs CFA). */
  montant?: number | null;
  unite: string;
  lignes: { cle: string; libelle: string; n: number; href?: string; detail?: string; montant?: number }[];
  sommable: boolean;
  reserves: string[];
  liste?: { titre: string; total: number; lignes: { libelle: string; departement: string; precision: string; href?: string }[] };
  lien: { href: string; libelle: string };
  calculeLe: string;
}

export const nf = new Intl.NumberFormat("fr-FR");
const pc = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export function VueReponse({ r, calcul }: { r: Reponse; calcul: Calcul }) {
  const max = Math.max(1, ...r.lignes.map((l) => Math.abs(l.n)));
  const avecMontant = r.lignes.some((l) => l.montant != null);
  const heure = new Date(r.calculeLe).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="space-y-4">
      <div className="text-[12px] text-zinc-500">
        <span className="font-medium text-zinc-700">Ce qui est compté : </span>
        {r.comprise}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {r.total !== null && (
            <div className="text-[38px] leading-tight font-semibold text-marque-700 tabular-nums">
              {nf.format(r.total)} <span className="text-[16px] font-medium text-zinc-500">{r.unite}</span>
            </div>
          )}
          {r.montant != null && (
            <div className="text-[22px] leading-tight font-semibold text-zinc-800 tabular-nums">
              {nf.format(r.montant)} <span className="text-[14px] font-medium text-zinc-500">FCFA pour le mois</span>
            </div>
          )}
          <div className="text-[11px] text-zinc-400">Calculé le {heure}</div>
        </div>
        <Link href={r.lien.href} className="inline-flex items-center gap-1.5 rounded-2xl bg-marque-50 px-4 py-2.5 text-[13px] font-medium text-marque-700 hover:bg-marque-100">
          {r.lien.href === calcul.page.href ? `Ouvrir : ${r.lien.libelle}` : r.lien.libelle} <ArrowRight className="size-4" />
        </Link>
      </div>
      {!!r.reserves.length && (
        <ul className="space-y-1 rounded-2xl bg-or-50 px-4 py-3 text-[12px] text-or-800 ring-1 ring-or-200">
          {r.reserves.map((x) => (
            <li key={x} className="flex items-start gap-2">
              <TriangleAlert className="mt-px size-3.5 shrink-0" /> <span>{x}</span>
            </li>
          ))}
        </ul>
      )}
      {!r.lignes.length ? (
        <Vide>Aucun résultat pour ces critères.</Vide>
      ) : (
        <table className="w-full text-[13px]">
          {avecMontant && (
            <thead>
              <tr className="text-[11px] text-zinc-400">
                <th className="pb-1 text-left font-medium" />
                <th className="hidden sm:table-cell" />
                <th className="pb-1 pl-4 text-right font-medium">{r.unite}</th>
                <th className="pb-1 pl-4 text-right font-medium">Montant</th>
                {r.sommable && <th />}
              </tr>
            </thead>
          )}
          <tbody className="divide-y divide-zinc-100">
            {r.lignes.map((l) => (
              <tr key={l.cle} className="hover:bg-zinc-50">
                <td className="py-2 pr-3 align-middle">
                  {l.href ? (
                    <Link href={l.href} className="font-medium text-marque-700 hover:underline" title="Ouvrir la liste de ces fiches">
                      {l.libelle}
                    </Link>
                  ) : (
                    l.libelle
                  )}
                  {l.detail && <div className="text-[11px] text-zinc-500">{l.detail}</div>}
                </td>
                <td className="hidden w-2/5 py-2 align-middle sm:table-cell" aria-hidden>
                  <div className="h-2.5 rounded-full bg-zinc-100">
                    <div className={cx("h-2.5 rounded-full", l.n < 0 ? "bg-rouge-400" : "bg-marque-500")} style={{ width: `${l.n ? Math.max(1, (100 * Math.abs(l.n)) / max) : 0}%` }} />
                  </div>
                </td>
                <td className="py-2 pl-4 text-right font-semibold whitespace-nowrap tabular-nums">{calcul.code === "MUTATIONS" && !r.sommable && l.n > 0 ? `+${nf.format(l.n)}` : nf.format(l.n)}</td>
                {avecMontant && <td className="py-2 pl-4 text-right whitespace-nowrap text-zinc-700 tabular-nums">{l.montant != null ? `${nf.format(l.montant)} FCFA` : "—"}</td>}
                {r.sommable && <td className="w-20 py-2 pl-3 text-right whitespace-nowrap text-zinc-500 tabular-nums">{pc.format(r.total ? (100 * l.n) / r.total : 0)} %</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.liste && !!r.liste.total && (
        <details className="rounded-2xl border border-zinc-100 p-4" open={r.liste.total <= 30}>
          <summary className="cursor-pointer text-[13px] font-medium">
            {r.liste.titre} ({nf.format(r.liste.total)})
          </summary>
          {r.liste.total > r.liste.lignes.length && <p className="mt-2 text-[12px] text-zinc-500">Les {nf.format(r.liste.lignes.length)} premières sont affichées : choisissez un département ou un cycle pour voir les autres.</p>}
          <Tableau className="mt-3">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Département</th>
                <th>Précision</th>
              </tr>
            </thead>
            <tbody>
              {r.liste.lignes.map((l, i) => (
                <tr key={`${l.href ?? l.libelle}-${i}`}>
                  <td>
                    {l.href ? (
                      <Link href={l.href} className="font-medium text-marque-700 hover:underline">
                        {l.libelle}
                      </Link>
                    ) : (
                      l.libelle
                    )}
                  </td>
                  <td>{l.departement}</td>
                  <td className="text-zinc-500">{l.precision}</td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </details>
      )}
    </div>
  );
}
