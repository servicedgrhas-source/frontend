"use client";

import { GitMerge, Split } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alerte, Bouton, Carte, Tableau } from "@/components/ui";
import { api, useApi } from "@/lib/api";

/*
 * « Même personne probable sous deux fiches » traité en série (01/12/2026 : 538 fiches, 280 paires).
 * Deux groupes sûrs se traitent d'un clic ; le reste se regarde une paire à la fois (« Corriger »).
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
}

interface Serie {
  paires: number;
  differentes: { a: Fiche; b: Fiche; raison: string }[];
  memes: { garder: Fiche; absorber: Fiche }[];
  aRegarder: number;
}

const nf = new Intl.NumberFormat("fr-FR");
const dateFr = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "sans date");
const statutCourt = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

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

function UneFiche({ f, note }: { f: Fiche; note?: string }) {
  return (
    <div>
      <Link href={`/personnel/agents/${f.id}`} target="_blank" className="font-medium text-marque-700 hover:underline">
        {f.nomComplet}
      </Link>
      <div className="text-[11px] text-zinc-500">
        {[note, statutCourt(f.statut), dateFr(f.dateNaissance), f.matricule ? `mat. ${f.matricule}` : f.registre ? "registre de l’enrôlement" : null, f.structure].filter(Boolean).join(" · ")}
      </div>
    </div>
  );
}

export function MemesPersonnesEnSerie({ fait }: { fait: () => void }) {
  const d = useApi<Serie>("/recensement/agents/memes-personnes");
  const [enCours, setEnCours] = useState<"distinguer" | "fusionner" | null>(null);
  const [message, setMessage] = useState<{ ton: "vert" | "jaune"; texte: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [voir, setVoir] = useState<"differentes" | "memes" | null>(null);

  const apres = (ton: "vert" | "jaune", texte: string) => {
    setMessage({ ton, texte });
    setVoir(null);
    d.recharger();
    fait();
  };
  const distinguer = async () => {
    if (!d.donnees || !confirm(`Déclarer ${nf.format(d.donnees.differentes.length)} paire(s) « deux personnes différentes » ?`)) return;
    setErreur(null);
    setEnCours("distinguer");
    try {
      const r = await api.post<{ declarees: number }>("/recensement/agents/memes-personnes/distinguer", {});
      apres("vert", `${nf.format(r.declarees)} paire(s) déclarée(s) différentes : elles ne sont plus signalées.`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(null);
    }
  };
  const fusionner = async () => {
    if (!d.donnees || !confirm(`Fusionner ${nf.format(d.donnees.memes.length)} paire(s) ? Dans chaque paire, la fiche gardée reçoit ce qui lui manque, l’autre fiche disparaît.`)) return;
    setErreur(null);
    setEnCours("fusionner");
    try {
      await api.post("/recensement/agents/memes-personnes/fusionner", {});
      const r = await attendreOperation<{ fusionnees: number; echecs: string[] }>();
      apres(r.echecs.length ? "jaune" : "vert", `${nf.format(r.fusionnees)} paire(s) fusionnée(s).${r.echecs.length ? ` ${nf.format(r.echecs.length)} non fusionnée(s) : ${r.echecs.slice(0, 5).join(" ; ")}` : ""}`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(null);
    }
  };

  const s = d.donnees;
  return (
    <Carte titre="Traiter en série">
      {erreur && <Alerte>{erreur}</Alerte>}
      {message && <Alerte ton={message.ton}>{message.texte}</Alerte>}
      {d.erreur && <Alerte>{d.erreur}</Alerte>}
      {!s ? (
        <div className="h-24 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-2xl bg-zinc-50 p-4 ring-1 ring-zinc-200">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-encre">
                <Split className="size-4 text-sky-600" /> Deux personnes différentes
              </div>
              <div className="mt-1 text-[28px] leading-tight font-semibold tabular-nums">{nf.format(s.differentes.length)}</div>
              <p className="text-[12px] text-zinc-500">paires : deux matricules, ou deux inscriptions au registre</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Bouton chargement={enCours === "distinguer"} disabled={!s.differentes.length || !!enCours} onClick={() => void distinguer()}>
                  Déclarer différentes
                </Bouton>
                {s.differentes.length > 0 && (
                  <button type="button" className="text-[12px] font-medium text-marque-700 hover:underline" onClick={() => setVoir(voir === "differentes" ? null : "differentes")}>
                    {voir === "differentes" ? "Masquer" : "Voir les paires"}
                  </button>
                )}
              </div>
            </div>
            <div className="rounded-2xl bg-zinc-50 p-4 ring-1 ring-zinc-200">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-encre">
                <GitMerge className="size-4 text-marque-600" /> La même personne
              </div>
              <div className="mt-1 text-[28px] leading-tight font-semibold tabular-nums">{nf.format(s.memes.length)}</div>
              <p className="text-[12px] text-zinc-500">paires : nom écrit pareil, rien de contraire</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Bouton variante="principal" chargement={enCours === "fusionner"} disabled={!s.memes.length || !!enCours} onClick={() => void fusionner()}>
                  {enCours === "fusionner" ? "Fusion en cours…" : "Fusionner"}
                </Bouton>
                {s.memes.length > 0 && (
                  <button type="button" className="text-[12px] font-medium text-marque-700 hover:underline" onClick={() => setVoir(voir === "memes" ? null : "memes")}>
                    {voir === "memes" ? "Masquer" : "Voir les paires"}
                  </button>
                )}
              </div>
            </div>
            <div className="rounded-2xl bg-or-50 p-4 ring-1 ring-or-200">
              <div className="text-[13px] font-semibold text-encre">À regarder une par une</div>
              <div className="mt-1 text-[28px] leading-tight font-semibold tabular-nums">{nf.format(s.aRegarder)}</div>
              <p className="text-[12px] text-zinc-600">paires : « Corriger » sur chaque fiche de la liste ci-dessous, puis fusionner ou déclarer différentes.</p>
            </div>
          </div>
          {voir && (
            <div className="max-h-[28rem] overflow-y-auto rounded-xl border border-zinc-200">
              <Tableau>
                <thead>
                  <tr>
                    {voir === "memes" ? (
                      <>
                        <th>Fiche gardée</th>
                        <th>Fiche fusionnée dedans</th>
                      </>
                    ) : (
                      <>
                        <th>Première fiche</th>
                        <th>Deuxième fiche</th>
                        <th>Pourquoi deux personnes</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {voir === "memes"
                    ? s.memes.map((p) => (
                        <tr key={p.absorber.id}>
                          <td>
                            <UneFiche f={p.garder} />
                          </td>
                          <td>
                            <UneFiche f={p.absorber} />
                          </td>
                        </tr>
                      ))
                    : s.differentes.map((p) => (
                        <tr key={`${p.a.id}-${p.b.id}`}>
                          <td>
                            <UneFiche f={p.a} />
                          </td>
                          <td>
                            <UneFiche f={p.b} />
                          </td>
                          <td className="text-[12px] text-zinc-600">{p.raison}</td>
                        </tr>
                      ))}
                </tbody>
              </Tableau>
            </div>
          )}
          {voir && <p className="text-[12px] text-zinc-500">Une paire ne convient pas ? Ouvrez la fiche et réglez-la à la main avant de cliquer : elle sort de ce groupe.</p>}
        </div>
      )}
    </Carte>
  );
}
