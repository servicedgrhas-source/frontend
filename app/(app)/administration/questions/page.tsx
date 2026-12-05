"use client";

import { ArrowRight, CircleHelp, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { VueReponse, type Calcul, type Catalogue, type Critere, type Reponse } from "@/components/assistant/reponse";
import { filtrerSouple } from "@/components/liste-cherchable";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, Liste, Saisie, cx } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import { preparer } from "@/lib/recherche-souple";

/*
 * Questions et chiffres (01/12/2026) : le catalogue de ce que le système sait répondre au DG. On
 * choisit une question, on change un critère ; le chiffre est calculé au moment même, avec sa réserve
 * et la liste qui le justifie. Lecture seule. (Poser une question avec ses mots : page /assistant.)
 */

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
  // « theme » : le thème ouvert dans la liste des questions, pas un critère du calcul
  const valeurs = Object.fromEntries([...params.entries()].filter(([k, v]) => k !== "calcul" && k !== "theme" && v));
  const [theme, setTheme] = useState(params.get("theme") ?? "");
  const [cherche, setCherche] = useState("");
  const toutes = useMemo(() => cat.donnees?.questions ?? [], [cat.donnees]);
  const prepares = useMemo(() => toutes.map((q) => ({ item: q, prepare: preparer(`${q.theme} ${q.texte}`), texte: `${q.theme} ${q.texte}` })), [toutes]);
  const calcul = cat.donnees?.calculs.find((x) => x.code === choisi);
  const reponse = useApi<Reponse>(permis && calcul ? `/assistant/calculs/${calcul.code}${qs(valeurs)}` : null);
  if (!permis) return <Alerte>Cette page est ouverte au DG pendant l’essai.</Alerte>;

  const aller = (code: string, v: Record<string, string | undefined>) => router.push(`/administration/questions${qs({ calcul: code, ...v })}`);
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
          {calcul && (
            <Carte titre={calcul.libelle} actions={<Bouton onClick={() => router.push("/administration/questions")}>Toutes les questions</Bouton>}>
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

          <Carte titre={`Les questions (${toutes.length})`}>
            <div className="mb-4 space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
                <Saisie className="w-full pl-9" placeholder="Chercher une question : « communautaires primaire budget », « retraite enseignants »…" value={cherche} onChange={(e) => setCherche(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["", ...new Set(toutes.map((q) => q.theme))].map((t) => (
                  <button
                    key={t || "tous"}
                    type="button"
                    onClick={() => setTheme(t)}
                    className={cx("cursor-pointer rounded-full px-3 py-1 text-[12px] ring-1 transition", theme === t ? "bg-marque-600 font-medium text-white ring-marque-600" : "bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50")}
                  >
                    {t || "Tous les thèmes"} <span className={theme === t ? "text-white/80" : "text-zinc-400"}>{t ? toutes.filter((q) => q.theme === t).length : toutes.length}</span>
                  </button>
                ))}
              </div>
            </div>
            {(() => {
              const trouvees = filtrerSouple(cherche, prepares).filter((q) => !theme || q.theme === theme);
              if (!trouvees.length) return <p className="py-6 text-center text-[13px] text-zinc-500">Aucune question ne ressemble à « {cherche} ». Essayez un autre mot, ou un autre thème.</p>;
              const ligne = (q: (typeof trouvees)[number], avecTheme: boolean) => {
                const active = q.calcul === choisi && memes(q.valeurs ?? {}, valeurs);
                return (
                  <li key={q.texte}>
                    <Link
                      href={`/administration/questions${qs({ calcul: q.calcul, ...q.valeurs, theme: theme || undefined })}`}
                      className={cx("-mx-2 flex items-center gap-2 rounded-xl px-2 py-2 text-[13px]", active ? "bg-marque-50 font-medium text-marque-700" : "hover:bg-zinc-50")}
                    >
                      <CircleHelp className="size-4 shrink-0 text-marque-500" />
                      <span className="flex-1">{q.texte}</span>
                      {avecTheme && <span className="hidden text-[11px] text-zinc-400 sm:inline">{q.theme}</span>}
                      <ArrowRight className="size-3.5 shrink-0 text-zinc-300" />
                    </Link>
                  </li>
                );
              };
              // Une recherche : les plus ressemblantes d'abord ; sinon rangées par thème
              if (cherche.trim()) return <ul className="lg:columns-2 lg:gap-8">{trouvees.slice(0, 40).map((q) => ligne(q, true))}</ul>;
              return (
                <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
                  {[...new Set(trouvees.map((q) => q.theme))].map((t) => (
                    <div key={t}>
                      <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">{t}</div>
                      <ul>{trouvees.filter((q) => q.theme === t).map((q) => ligne(q, false))}</ul>
                    </div>
                  ))}
                </div>
              );
            })()}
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
    const simples = optionsSimples(c);
    // Plusieurs valeurs venues de SIRHAS (« 1,7 ») : une ligne « Bouenza ou Kouilou » en tête (05/12/2026)
    const v = valeurs[c.code];
    if (!v?.includes(",")) return simples;
    const libelle = v
      .split(",")
      .map((x) => simples.find((o) => String(o.valeur) === x)?.libelle ?? x)
      .join(" ou ");
    return [{ valeur: v, libelle }, ...simples];
  };
  const optionsSimples = (c: Critere): { valeur: string | number; libelle: string }[] => {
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
