"use client";

import { ArrowRight, CircleHelp, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AssistantQuestion } from "@/components/assistant-question";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, Liste, Saisie, Tableau, Vide, cx } from "@/components/ui";
import { qs, useApi } from "@/lib/api";

/*
 * Questions et chiffres (01/12/2026) : le catalogue de ce que le système sait répondre au DG. On
 * choisit une question, on change un critère ; le chiffre est calculé au moment même, avec sa réserve
 * et la liste qui le justifie. Lecture seule. (L'assistant en langage courant viendra se poser dessus.)
 */

interface Choix {
  code: string;
  libelle: string;
}
interface Critere {
  code: string;
  libelle: string;
  type: "choix" | "departement" | "age" | "retraite" | "annee" | "mois";
  choix?: Choix[];
}
interface Calcul {
  code: string;
  libelle: string;
  unite: string;
  criteres: string[];
  par: Choix[];
  parDefaut?: string;
  page: { href: string; libelle: string };
}
interface Catalogue {
  questions: { theme: string; texte: string; calcul: string; valeurs?: Record<string, string> }[];
  calculs: Calcul[];
  criteres: Critere[];
  departements: { id: number; nom: string }[];
  mois: Choix[];
  annees: Record<string, string[]>;
  sansReponse: { question: string; pourquoi: string; aFaire: string }[];
}
interface Reponse {
  comprise: string;
  valeurs: Record<string, string>;
  par: string | null;
  total: number | null;
  unite: string;
  lignes: { cle: string; libelle: string; n: number; href?: string; detail?: string }[];
  sommable: boolean;
  reserves: string[];
  liste?: { titre: string; total: number; lignes: { libelle: string; departement: string; precision: string; href?: string }[] };
  lien: { href: string; libelle: string };
  calculeLe: string;
}

const nf = new Intl.NumberFormat("fr-FR");
const pc = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <Questions />
    </Suspense>
  );
}

function Questions() {
  const { profil } = useSession();
  const permis = profil.role === "DG" || profil.role === "ADMIN";
  const router = useRouter();
  const params = useSearchParams();
  const cat = useApi<Catalogue>(permis ? "/assistant/catalogue" : null);
  const choisi = params.get("calcul") ?? "";
  const valeurs = Object.fromEntries([...params.entries()].filter(([k, v]) => k !== "calcul" && v));
  const calcul = cat.donnees?.calculs.find((x) => x.code === choisi);
  const reponse = useApi<Reponse>(permis && calcul ? `/assistant/calculs/${calcul.code}${qs(valeurs)}` : null);
  if (!permis) return <Alerte>Cette page est ouverte au DG pendant l’essai.</Alerte>;

  const aller = (code: string, v: Record<string, string | undefined>) => router.push(`/assistant${qs({ calcul: code, ...v })}`);
  const changer = (k: string, v: string) => calcul && aller(calcul.code, { ...valeurs, [k]: v });
  const memes = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

  return (
    <div className="space-y-6">
      <EnTete titre="Questions et chiffres" sousTitre="Choisissez une question : le système calcule la réponse dans nos bases. Les nombres d’agents s’ouvrent sur leur liste. Rien n’est modifié." />
      {cat.erreur && <Alerte>{cat.erreur}</Alerte>}
      {!cat.donnees ? (
        !cat.erreur && <Chargement />
      ) : (
        <>
          <AssistantQuestion />
          {calcul && (
            <Carte titre={calcul.libelle} actions={<Bouton onClick={() => router.push("/assistant")}>Toutes les questions</Bouton>}>
              {reponse.erreur ? (
                <Alerte>{reponse.erreur}</Alerte>
              ) : !reponse.donnees ? (
                <div>
                  <Chargement />
                  {calcul.code === "QUALITE" && <p className="text-center text-[12px] text-zinc-500">Tous les contrôles du personnel sont refaits : cela peut prendre une à deux minutes après un changement.</p>}
                </div>
              ) : (
                <VueReponse r={reponse.donnees} calcul={calcul} />
              )}
              <Criteres key={params.toString()} calcul={calcul} cat={cat.donnees} valeurs={{ ...valeurs, ...(reponse.donnees?.valeurs ?? {}) }} par={reponse.donnees?.par ?? valeurs.par ?? calcul.parDefaut ?? ""} changer={changer} />
            </Carte>
          )}

          <Carte titre="Les questions">
            <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
              {[...new Set(cat.donnees.questions.map((q) => q.theme))].map((theme) => (
                <div key={theme}>
                  <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">{theme}</div>
                  <ul>
                    {cat.donnees!.questions
                      .filter((q) => q.theme === theme)
                      .map((q) => {
                        const active = q.calcul === choisi && memes(q.valeurs ?? {}, valeurs);
                        return (
                          <li key={q.texte}>
                            <Link
                              href={`/assistant${qs({ calcul: q.calcul, ...q.valeurs })}`}
                              className={cx("-mx-2 flex items-center gap-2 rounded-xl px-2 py-2 text-[13px]", active ? "bg-marque-50 font-medium text-marque-700" : "hover:bg-zinc-50")}
                            >
                              <CircleHelp className="size-4 shrink-0 text-marque-500" />
                              <span className="flex-1">{q.texte}</span>
                              <ArrowRight className="size-3.5 shrink-0 text-zinc-300" />
                            </Link>
                          </li>
                        );
                      })}
                  </ul>
                </div>
              ))}
            </div>
          </Carte>

          {!!cat.donnees.sansReponse.length && (
            <Carte titre="Ces questions n’ont pas encore de réponse fiable">
              <ul className="divide-y divide-zinc-100">
                {cat.donnees.sansReponse.map((x) => (
                  <li key={x.question} className="py-2.5 text-[13px]">
                    <div className="font-medium">{x.question}</div>
                    <div className="mt-0.5 text-zinc-600">{x.pourquoi}</div>
                    <div className="text-zinc-500">À faire : {x.aFaire}</div>
                  </li>
                ))}
              </ul>
            </Carte>
          )}
        </>
      )}
    </div>
  );
}

/** Les critères du calcul : changer l'un refait le calcul. */
function Criteres({ calcul, cat, valeurs, par, changer }: { calcul: Calcul; cat: Catalogue; valeurs: Record<string, string>; par: string; changer: (k: string, v: string) => void }) {
  const [ages, setAges] = useState<Record<string, string>>({ ageMin: valeurs.ageMin ?? "", ageMax: valeurs.ageMax ?? "" });
  const annee = new Date().getFullYear();
  const options = (c: Critere): { valeur: string | number; libelle: string }[] => {
    if (c.type === "choix") return (c.choix ?? []).map((x) => ({ valeur: x.code, libelle: x.libelle }));
    if (c.type === "departement") return cat.departements.map((d) => ({ valeur: d.id, libelle: d.nom }));
    if (c.type === "mois") return cat.mois.map((m) => ({ valeur: m.code, libelle: m.libelle }));
    if (c.type === "annee") return (cat.annees[calcul.code] ?? []).map((a) => ({ valeur: a, libelle: a }));
    const l = [
      ...Array.from({ length: 10 }, (_, i) => ({ valeur: String(annee + i), libelle: `En ${annee + i}` })),
      { valeur: `${annee + 1}-${annee + 5}`, libelle: `De ${annee + 1} à ${annee + 5}` },
      { valeur: `${annee}-${annee + 9}`, libelle: `De ${annee} à ${annee + 9}` },
      { valeur: "DEPASSE", libelle: "Âge déjà dépassé" },
      { valeur: "INCONNU", libelle: "Date inconnue" },
    ];
    // Une période ouverte par un lien reste lisible dans la liste
    return valeurs.retraite && !l.some((x) => x.valeur === valeurs.retraite) ? [{ valeur: valeurs.retraite, libelle: valeurs.retraite.replace("-", " à ") }, ...l] : l;
  };
  const criteres = calcul.criteres.map((k) => cat.criteres.find((c) => c.code === k)).filter((c): c is Critere => !!c);
  if (!criteres.length && !calcul.par.length) return null;
  return (
    <div className="mt-6 border-t border-zinc-100 pt-4">
      <div className="mb-3 text-[13px] font-semibold">Préciser la question</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {criteres.map((c) => (
        <label key={c.code} className="block min-w-0 text-[12px] text-zinc-500">
          <span className="mb-1 block">{c.libelle}</span>
          {c.type === "age" ? (
            <Saisie
              className="w-full"
              inputMode="numeric"
              maxLength={3}
              placeholder="ans"
              value={ages[c.code] ?? ""}
              onChange={(e) => setAges((a) => ({ ...a, [c.code]: e.target.value.replace(/\D/g, "") }))}
              onBlur={() => (ages[c.code] ?? "") !== (valeurs[c.code] ?? "") && changer(c.code, ages[c.code] ?? "")}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          ) : (
            <Liste className="w-full" value={valeurs[c.code] ?? ""} vide={c.type === "mois" || c.type === "annee" ? "Le plus récent" : "Tous"} onChange={(e) => changer(c.code, e.target.value)} options={options(c)} />
          )}
        </label>
      ))}
      {!!calcul.par.length && (
        <label className="block min-w-0 text-[12px] text-zinc-500">
          <span className="mb-1 block font-medium text-marque-700">Présenter par</span>
          <Liste className="w-full" value={par} onChange={(e) => changer("par", e.target.value)} options={calcul.par.map((p) => ({ valeur: p.code, libelle: p.libelle }))} />
        </label>
      )}
      </div>
    </div>
  );
}

function VueReponse({ r, calcul }: { r: Reponse; calcul: Calcul }) {
  const max = Math.max(1, ...r.lignes.map((l) => Math.abs(l.n)));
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
