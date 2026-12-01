"use client";

import { ArrowLeftRight, GitMerge, Split } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alerte, Bouton, Carte, Tableau } from "@/components/ui";
import { api, useApi } from "@/lib/api";

/*
 * « Même personne probable sous deux fiches » (01/12/2026) : les paires au nom écrit pareil se
 * fusionnent d'un clic ; toutes les autres se décident ici, une ligne par paire (Fusionner,
 * inverser la fiche gardée, Deux personnes), avec ce qui aide à trancher.
 */

interface Fiche {
  id: number;
  numeroFiche: string;
  nomComplet: string;
  dateNaissance: string | null;
  statut: string;
  matricule: string | null;
  structure: string | null;
  registre: boolean;
  inscription: { population: string; statut: string; motif: string | null; etablissement: string | null } | null;
}

interface Paire {
  garder: Fiche;
  absorber: Fiche;
  indice?: string;
}

interface Serie {
  paires: number;
  memes: Paire[];
  aDecider: Paire[];
}

const nf = new Intl.NumberFormat("fr-FR");
const dateFr = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "sans date");
const enMinuscules = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const MOTIFS: Record<string, string> = { DOUBLON: "doublon", RECRUTE_FP: "recruté à la FP" };

/** La fusion de ~100 paires dure près d'une minute : le serveur la fait en arrière-plan. */
async function attendreOperation<T>(): Promise<T> {
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const e = await api.get<{ enCours: boolean; resultat: T | null; erreur: string | null }>("/recensement/retraits/operation");
    if (!e.enCours) {
      if (e.erreur) throw new Error(e.erreur);
      return e.resultat as T;
    }
  }
}

function UneFiche({ f }: { f: Fiche }) {
  const i = f.inscription;
  return (
    <div className="min-w-0">
      <Link href={`/personnel/agents/${f.id}`} target="_blank" className="font-medium text-marque-700 hover:underline">
        {f.nomComplet}
      </Link>
      <div className="text-[11px] text-zinc-500">{[enMinuscules(f.statut), dateFr(f.dateNaissance), f.matricule ? `mat. ${f.matricule}` : null, f.structure].filter(Boolean).join(" · ")}</div>
      {i && (
        <div className={`text-[11px] ${i.statut === "EN_POSTE" ? "text-or-700" : "text-zinc-400"}`}>
          Registre : {i.population.toLowerCase()} {i.statut === "EN_POSTE" ? "en poste" : `sorti${i.motif ? ` (${MOTIFS[i.motif] ?? i.motif.toLowerCase()})` : ""}`}
          {i.etablissement ? ` · ${i.etablissement}` : ""}
        </div>
      )}
    </div>
  );
}

export function MemesPersonnesEnSerie({ fait }: { fait: () => void }) {
  const d = useApi<Serie>("/recensement/agents/memes-personnes");
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ton: "vert" | "jaune"; texte: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [voirMemes, setVoirMemes] = useState(false);
  // Paires décidées à l'instant (elles quittent la liste) et paires dont on garde l'autre fiche
  const [faites, setFaites] = useState<Set<string>>(new Set());
  // Fiches fusionnées dans une autre à l'instant : une fiche peut être dans plusieurs paires
  const [disparues, setDisparues] = useState<Set<number>>(new Set());
  const [inversees, setInversees] = useState<Set<string>>(new Set());
  const [ligneEnCours, setLigneEnCours] = useState<string | null>(null);
  const cle = (p: Paire) => `${Math.min(p.garder.id, p.absorber.id)}-${Math.max(p.garder.id, p.absorber.id)}`;

  const fusionnerTout = async () => {
    if (!d.donnees || !confirm(`Fusionner ${nf.format(d.donnees.memes.length)} paire(s) ? Dans chaque paire, la fiche gardée reçoit ce qui lui manque, l’autre fiche disparaît.`)) return;
    setErreur(null);
    setEnCours(true);
    try {
      await api.post("/recensement/agents/memes-personnes/fusionner", {});
      const r = await attendreOperation<{ fusionnees: number; echecs: string[] }>();
      setMessage({ ton: r.echecs.length ? "jaune" : "vert", texte: `${nf.format(r.fusionnees)} paire(s) fusionnée(s).${r.echecs.length ? ` ${nf.format(r.echecs.length)} non fusionnée(s) : ${r.echecs.slice(0, 5).join(" ; ")}` : ""}` });
      setVoirMemes(false);
      d.recharger();
      fait();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(false);
    }
  };

  /** Une paire : fusionner (dans la fiche gardée) ou déclarer deux personnes. */
  const decider = async (p: Paire, choix: "FUSION" | "DEUX") => {
    const k = cle(p);
    const [g, x] = inversees.has(k) ? [p.absorber, p.garder] : [p.garder, p.absorber];
    setErreur(null);
    setMessage(null);
    setLigneEnCours(k);
    try {
      if (choix === "FUSION") await api.post(`/recensement/agents/${g.id}/fusionner`, { avec: x.id, doublonRegistre: true });
      else await api.post(`/recensement/agents/${g.id}/distinct`, { de: x.id });
      setFaites(new Set([...faites, k]));
      if (choix === "FUSION") setDisparues(new Set([...disparues, x.id]));
      // La liste est relue : la fiche gardée peut former d'autres paires
      d.recharger();
      setMessage({ ton: "vert", texte: choix === "FUSION" ? `${g.nomComplet} : les deux fiches n’en font plus qu’une.` : `${g.nomComplet} et ${x.nomComplet} : deux personnes, la paire n’est plus signalée.` });
      fait();
    } catch (e) {
      const m = (e as Error).message;
      if (/introuvable/i.test(m)) {
        setMessage({ ton: "jaune", texte: "Une de ces deux fiches a déjà été fusionnée dans une autre paire : la liste est mise à jour." });
        d.recharger();
      } else setErreur(m);
    } finally {
      setLigneEnCours(null);
    }
  };

  const s = d.donnees;
  const restantes = (s?.aDecider ?? []).filter((p) => !faites.has(cle(p)) && !disparues.has(p.garder.id) && !disparues.has(p.absorber.id));
  return (
    <Carte titre="Traiter les doublons">
      {erreur && <Alerte>{erreur}</Alerte>}
      {message && <Alerte ton={message.ton}>{message.texte}</Alerte>}
      {d.erreur && <Alerte>{d.erreur}</Alerte>}
      {!s ? (
        <div className="h-24 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl bg-zinc-50 p-4 ring-1 ring-zinc-200">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-encre">
                <GitMerge className="size-4 text-marque-600" /> La même personne, nom écrit pareil
              </div>
              <div className="mt-1 text-[28px] leading-tight font-semibold tabular-nums">{nf.format(s.memes.length)}</div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Bouton variante="principal" chargement={enCours} disabled={!s.memes.length || enCours} onClick={() => void fusionnerTout()}>
                  {enCours ? "Fusion en cours…" : "Tout fusionner"}
                </Bouton>
                {s.memes.length > 0 && (
                  <button type="button" className="text-[12px] font-medium text-marque-700 hover:underline" onClick={() => setVoirMemes(!voirMemes)}>
                    {voirMemes ? "Masquer" : "Voir les paires"}
                  </button>
                )}
              </div>
            </div>
            <div className="rounded-2xl bg-or-50 p-4 ring-1 ring-or-200">
              <div className="text-[13px] font-semibold text-encre">À décider, paire par paire</div>
              <div className="mt-1 text-[28px] leading-tight font-semibold tabular-nums">{nf.format(restantes.length)}</div>
              <p className="text-[12px] text-zinc-600">Dans la liste ci-dessous : « Fusionner » garde la fiche de gauche (⇄ pour garder l’autre), « Deux personnes » ne la signale plus.</p>
            </div>
          </div>

          {voirMemes && (
            <div className="max-h-[24rem] overflow-y-auto rounded-xl border border-zinc-200">
              <Tableau>
                <thead>
                  <tr>
                    <th>Fiche gardée</th>
                    <th>Fiche fusionnée dedans</th>
                  </tr>
                </thead>
                <tbody>
                  {s.memes.map((p) => (
                    <tr key={cle(p)}>
                      <td>
                        <UneFiche f={p.garder} />
                      </td>
                      <td>
                        <UneFiche f={p.absorber} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            </div>
          )}

          {restantes.length > 0 && (
            <div className="max-h-[40rem] overflow-y-auto rounded-xl border border-zinc-200">
              <Tableau>
                <thead>
                  <tr>
                    <th>Fiche gardée</th>
                    <th></th>
                    <th>Fiche fusionnée dedans</th>
                    <th className="text-right">Décision</th>
                  </tr>
                </thead>
                <tbody>
                  {restantes.map((p) => {
                    const k = cle(p);
                    const [g, x] = inversees.has(k) ? [p.absorber, p.garder] : [p.garder, p.absorber];
                    return (
                      <tr key={k} className="align-top">
                        <td className="w-[38%]">
                          <UneFiche f={g} />
                        </td>
                        <td className="w-8 pt-3">
                          <button
                            type="button"
                            title="Garder l’autre fiche"
                            aria-label="Garder l’autre fiche"
                            className="rounded-full p-1 text-zinc-400 hover:bg-zinc-100 hover:text-encre"
                            onClick={() => {
                              const n = new Set(inversees);
                              if (n.has(k)) n.delete(k);
                              else n.add(k);
                              setInversees(n);
                            }}
                          >
                            <ArrowLeftRight className="size-4" />
                          </button>
                        </td>
                        <td className="w-[38%]">
                          <UneFiche f={x} />
                          {p.indice && <div className="mt-1 text-[11px] text-zinc-600 italic">{p.indice}</div>}
                        </td>
                        <td>
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Bouton variante="principal" chargement={ligneEnCours === k} disabled={!!ligneEnCours} onClick={() => void decider(p, "FUSION")}>
                              <GitMerge /> Fusionner
                            </Bouton>
                            <Bouton disabled={!!ligneEnCours} onClick={() => void decider(p, "DEUX")}>
                              <Split /> Deux personnes
                            </Bouton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Tableau>
            </div>
          )}
          {!s.memes.length && !restantes.length && <Alerte ton="vert">Plus aucun doublon probable dans la base du personnel.</Alerte>}
        </div>
      )}
    </Carte>
  );
}
