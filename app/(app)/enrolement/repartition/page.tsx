"use client";

import { ArrowRight, CheckCircle2, Download, Loader2, MapPin, Search, Sparkles, Star, Trash2, Users, X } from "lucide-react";
import Link from "next/link";
import { Suspense, useMemo, useRef, useState } from "react";
import { SelecteurCampagne, useCampagne } from "@/components/enrolement/commun";
import { type Fiche, FicheRepartitionTableau, TitreFiche, libelleLigne } from "@/components/enrolement/fiche-repartition";
import { ListeCherchable, filtrerSouple, texteCherchable } from "@/components/liste-cherchable";
import { useSession } from "@/components/session";
import { Aide, Alerte, Annonce, Badge, Bouton, Carte, Chargement, EnTete, Modale, Saisie, Segments, cx } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";
import { preparer } from "@/lib/recherche-souple";

/**
 * Répartition des retenus par département (commission, réunion DG du 06/11/2026) :
 * 1. on fixe les places par département, croisées avec le cycle (et la matière au collège et au lycée,
 *    DG 07/12/2026), le diplôme, ou rien ;
 * 2. on place les candidats sur un brouillon (ceux qui ont demandé le département d'abord ; les
 *    origines que la commission privilégie passent en tête). Ceux qui ont déjà un département retenu
 *    (validé avant, donné à la main, ou dans une note) y comptent déjà (DG, 07/12/2026) ;
 * 3. le DG valide : les changements du brouillon passent sur les fiches.
 */

interface Case {
  valeur: string;
  quota: number;
  places: number;
  retenus: number;
  demandeurs: number;
  premierChoix: number;
  parMatiere?: boolean;
}
interface Grille {
  campagne: { id: number; annee: number; anneeScolaire: string };
  critere: string;
  criteres: Record<string, string>;
  colonnes: string[];
  grille: { departementId: number; departement: string; cases: Case[] }[];
  parColonne: { valeur: string; candidats: number; places: number; quota: number }[];
  /** Cycle et spécialité : la fiche de répartition, comme celle du chef. */
  fiche: Fiche | null;
  candidats: number;
  places: number;
  nonPlaces: number;
  /** Placés à leur département déjà retenu (validé, ou donné à la main). */
  dejaUnDepartement: number;
  /** Ce que le brouillon change : ce que le DG valide. */
  changements: number;
  /** Retenus déjà dans une note, comptés à leur département. */
  dansUneNote: number;
  nonRetenusAvecDepartement?: number;
  voitOrigine: boolean;
  originesPrivilegiees: number;
  modifiePar: string | null;
  valideePar: string | null;
  valideeLe: string | null;
}
interface Candidat {
  id: string;
  nom: string;
  diplome: string;
  specialite: string | null;
  promotion: string | null;
  cycle: string | null;
  rang: number | null;
  souhaits: string[];
  /** Où il est : le brouillon s'il change quelque chose, sinon son département retenu. */
  placeA: number | null;
  placeANom: string | null;
  /** Le département retenu sur sa fiche, avant le brouillon. */
  retenuA: number | null;
  retenuANom: string | null;
  dansNote: boolean;
  origine: string | null;
  origineCle: string | null;
  privilegie: boolean;
}
interface Ouverte {
  departementId: number;
  departement: string;
  valeur: string;
  titre: string;
}

const nf = new Intl.NumberFormat("fr-FR");
const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${nf.format(n)} ${n > 1 ? motPluriel : mot}`;

function Repartition() {
  const { profil } = useSession();
  const { liste, campagne, choisir } = useCampagne();
  const [critere, setCritere] = useState<string | null>(null);
  const g = useApi<Grille>(campagne ? `/enrolement/repartition${qs({ campagne: campagne.id, critere: critere ?? "" })}` : null);
  // Places déjà fixées : la page s’ouvre sur « 2. Choisir les noms », là où l’on place les gens
  const [mode, setMode] = useState<"places" | "noms" | null>(null);
  const ficheRef = useRef<HTMLDivElement>(null);
  const [ouverte, setOuverte] = useState<Ouverte | null>(null);
  const [voirOrigines, setVoirOrigines] = useState(false);
  const [voirProposer, setVoirProposer] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState<"valider" | "vider" | null>(null);
  const [occupe, setOccupe] = useState(false);
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;
  const d = g.donnees;
  const dg = profil.role === "DG";
  const quotaTotal = d?.parColonne.reduce((t, c) => t + c.quota, 0) ?? 0;
  const modeVu = mode ?? (quotaTotal > 0 ? "noms" : "places");
  const allerPlacer = () => {
    setMode("noms");
    ficheRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // Changement de critère en cours : l'ancienne grille reste visible, grisée, avec un bandeau
  const calcul = !!d && (g.chargement || (critere !== null && critere !== d.critere));

  async function action(chemin: string, texte: (r: Record<string, number>) => string, corps: Record<string, unknown> = {}) {
    if (!campagne) return;
    setOccupe(true);
    setErreur(null);
    try {
      const r = await api.post<Record<string, number>>(chemin, { campagne: campagne.id, ...corps });
      setMessage(texte(r));
      setConfirmer(null);
      g.recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  /** « Proposer selon les choix » : partout (null) ou seulement sur ces lignes de la fiche. */
  const proposer = (lignes: string[] | null) =>
    action(
      "/enrolement/repartition/proposer",
      (r) => `${pluriel(r.ajoutes ?? 0, "candidat proposé", "candidats proposés")} dans le brouillon${r.dontPrivilegies ? `, dont ${nf.format(r.dontPrivilegies)} des origines privilégiées` : ""}. Vérifiez et changez ce qu’il faut.`,
      lignes ? { lignes } : {},
    ).then(() => setVoirProposer(false));

  /** Retirer les places tapées pour tout le collège (ou le lycée) avant la fiche par matière. */
  async function oublierPrevu(cycle: string) {
    if (!campagne || !g.donnees?.fiche) return;
    try {
      for (const dep of g.donnees.fiche.departements) await api.put("/enrolement/repartition/quota", { campagne: campagne.id, departement: dep.id, valeur: cycle, places: 0 });
      g.recharger();
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  async function fixer(departementId: number, valeur: string, places: number) {
    if (!campagne) return;
    try {
      await api.put("/enrolement/repartition/quota", { campagne: campagne.id, departement: departementId, valeur, places });
      g.recharger();
    } catch (e) {
      setErreur((e as Error).message);
      // La case revient à ce qui est enregistré : pas de chiffre affiché qui ne compte pas
      g.recharger();
    }
  }

  return (
    <div className="space-y-5">
      <EnTete
        titre="Répartition par département"
        sousTitre="La commission fixe les places de chaque département (au collège et au lycée, matière par matière), puis choisit qui prend chaque place, sur un brouillon. Rien ne change dans la base tant que le DG n’a pas validé : alors chacun reçoit son département retenu et peut entrer dans les notes."
        actions={
          campagne &&
          d && (
            <Bouton onClick={() => api.telecharger(`/enrolement/repartition/excel${qs({ campagne: campagne.id })}`, `Répartition ${d.campagne.anneeScolaire}.xlsx`).catch((e: Error) => setErreur(e.message))}>
              <Download className="size-4" aria-hidden /> Excel
              <Aide>Les places (département, cycle, matière) et le brouillon : une ligne par candidat, avec sa matière, son origine et ses trois choix, pour travailler aussi sur papier en salle.</Aide>
            </Bouton>
          )
        }
      />
      <SelecteurCampagne liste={liste} campagne={campagne} choisir={choisir} />
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {erreur && <Alerte>{erreur}</Alerte>}
      {g.erreur && <Alerte>{g.erreur}</Alerte>}
      {campagne && !d && !g.erreur && <Chargement />}
      {d && (
        <>
          {!!d.nonRetenusAvecDepartement && (
            <Alerte ton="jaune">
              {pluriel(d.nonRetenusAvecDepartement, "dossier non retenu garde", "dossiers non retenus gardent")} un département retenu : ni la répartition ni les notes ne les comptent. Dans la Base des enrôlés, retirez ce département ou retenez le dossier.
            </Alerte>
          )}
          {/* Les trois étapes, et où on en est */}
          <div className="grid gap-3 md:grid-cols-3">
            <Etape
              n={1}
              titre="Fixer les places"
              fait={quotaTotal > 0}
              texte={
                quotaTotal
                  ? `${pluriel(quotaTotal, "place fixée", "places fixées")}. Vous pouvez en changer à tout moment.`
                  : "Tapez le nombre de places de chaque case (puis Entrée). Au collège et au lycée : matière par matière, dans leurs onglets, ou dans la fenêtre de la campagne."
              }
            />
            <Etape
              n={2}
              titre="Choisir qui prend les places"
              fait={d.places > 0}
              texte={`${nf.format(d.places)} placé(s) sur ${nf.format(d.candidats)} retenus${d.dejaUnDepartement ? `, dont ${nf.format(d.dejaUnDepartement)} à leur département déjà retenu` : ""} · ${nf.format(d.nonPlaces)} pas encore placé(s)${d.dansUneNote ? ` · ${nf.format(d.dansUneNote)} déjà dans une note (${d.dansUneNote > 1 ? "comptés à leur département" : "compté à son département"})` : ""}.`}
            >
              {d.fiche && (
                <Bouton variante="principal" onClick={allerPlacer}>
                  <Users className="size-4" aria-hidden /> Placer des personnes
                  <Aide>Ouvre « 2. Choisir les noms » : cliquez la case du département et de la matière, puis « Placer ici » sur une carte, ou cochez-en plusieurs.</Aide>
                </Bouton>
              )}
              <Bouton disabled={!quotaTotal || occupe} onClick={() => (d.fiche ? setVoirProposer(true) : proposer(null))}>
                <Sparkles className="size-4" aria-hidden /> Proposer selon les choix
                <Aide>Une aide, pas une décision : chaque case encore incomplète reçoit d’abord les candidats des origines privilégiées qui ont demandé ce département (1er, puis 2e, puis 3e choix), puis les autres dans le même ordre, la promotion la plus ancienne d’abord. Tout reste modifiable.</Aide>
              </Bouton>
              {d.voitOrigine && (
                <Bouton variante="discret" onClick={() => setVoirOrigines(true)}>
                  <Star className="size-4" aria-hidden /> Origines privilégiées{d.originesPrivilegiees ? ` (${d.originesPrivilegiees})` : ""}
                </Bouton>
              )}
              {d.changements > 0 && (
                <Bouton variante="discret" disabled={occupe} onClick={() => setConfirmer("vider")}>
                  <Trash2 className="size-4" aria-hidden /> Vider le brouillon
                </Bouton>
              )}
              {!quotaTotal && <Raison>« Proposer » s’active dès que des places sont fixées (étape 1).</Raison>}
            </Etape>
            <Etape
              n={3}
              titre="Le DG valide"
              fait={!!d.valideeLe && !d.changements}
              texte={
                d.changements
                  ? `${pluriel(d.changements, "changement")} du brouillon à valider. Chaque candidat placé reçoit alors son département retenu et peut entrer dans les notes.`
                  : d.valideeLe
                    ? `Validée le ${new Date(d.valideeLe).toLocaleDateString("fr-FR")}${d.valideePar ? ` par ${d.valideePar}` : ""}. Rien de nouveau à valider.`
                    : "Chaque candidat placé reçoit alors son département retenu et peut entrer dans les notes."
              }
            >
              {dg ? (
                <>
                  <Bouton variante="principal" disabled={!d.changements || occupe} onClick={() => setConfirmer("valider")}>
                    <CheckCircle2 className="size-4" aria-hidden /> Valider la répartition
                  </Bouton>
                  {!d.changements && <Raison>Le bouton s’active dès que le brouillon place, déplace ou retire quelqu’un (étape 2).</Raison>}
                </>
              ) : (
                <Raison>Seul le DG valide : le bouton « Valider la répartition » apparaît ici sur son compte. En attendant, rien ne change dans la base.</Raison>
              )}
            </Etape>
          </div>

          <Carte
            titre={
              <span className="inline-flex items-center gap-2">
                {d.fiche ? "Fiche de répartition" : "Places par département"}
                <Aide>
                  {d.fiche
                    ? "Comme la fiche du chef : une ligne par cycle et spécialité (au collège et au lycée, la matière enseignée), une colonne par département. « Fixer les places » : tapez les nombres. « Choisir les noms » : chaque case montre placés / places ; cliquez-la pour choisir qui prend les places."
                    : "Dans chaque case : les places (à taper), les candidats placés dans le brouillon, et ceux qui ont demandé ce département. Cliquez « Placer » pour choisir les noms."}
                </Aide>
              </span>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-zinc-500">
                Croiser le département avec :
                <Segments
                  valeur={critere ?? d.critere}
                  changer={(c) => setCritere(c)}
                  options={Object.entries(d.criteres).map(([valeur, libelle]) => ({ valeur, libelle }))}
                />
              </div>
            }
          >
            {calcul && (
              <div className="mb-3 flex items-center gap-2 rounded-xl bg-marque-50 px-3 py-2 text-[13px] font-medium text-marque-900 ring-1 ring-marque-200">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Calcul de la grille par {(d.criteres[critere ?? d.critere] ?? "").toLowerCase()}… ({nf.format(d.candidats)} candidats à classer, quelques secondes)
              </div>
            )}
            {!d.candidats ? (
              <Alerte ton="jaune">Aucun retenu à répartir dans cette campagne (les retenus déjà dans une note ne sont plus ici).</Alerte>
            ) : d.fiche ? (
              <div ref={ficheRef} className={cx("scroll-mt-4 transition-opacity", calcul && "pointer-events-none opacity-40")}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <Segments
                    valeur={modeVu}
                    changer={setMode}
                    options={[
                      { valeur: "places" as const, libelle: "1. Fixer les places" },
                      { valeur: "noms" as const, libelle: "2. Choisir les noms" },
                    ]}
                  />
                  <span className="text-[12px] text-zinc-500">
                    {modeVu === "places" ? (
                      <>
                        Tapez le nombre de places, puis Entrée : c’est enregistré. Le petit nombre à côté : les personnes déjà placées. Pour placer des personnes :{" "}
                        <button type="button" onClick={() => setMode("noms")} className="font-medium text-marque-700 hover:underline">
                          2. Choisir les noms
                        </button>
                        .
                      </>
                    ) : (
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        Placés / places :<span className="rounded bg-or-100 px-1.5 text-or-800">en cours</span>
                        <span className="rounded bg-emerald-100 px-1.5 text-emerald-800">complet</span>
                        <span className="rounded bg-rouge-100 px-1.5 text-rouge-700">trop</span> · cliquez une case pour choisir les noms.
                      </span>
                    )}
                  </span>
                </div>
                <TitreFiche fiche={d.fiche} />
                <FicheRepartitionTableau
                  fiche={d.fiche}
                  mode={modeVu}
                  fixer={(dep, l, n) => fixer(dep, l.valeur, n)}
                  oublierPrevu={(cycle) => oublierPrevu(cycle)}
                  ouvrir={(dep, l) => setOuverte({ departementId: dep.id, departement: dep.nom, valeur: l.valeur, titre: `${dep.nom} · ${libelleLigne(l)}` })}
                />
              </div>
            ) : (
              <div className={cx("overflow-x-auto rounded-xl ring-1 ring-zinc-200 transition-opacity", calcul && "pointer-events-none opacity-40")}>
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr className="bg-zinc-50 text-zinc-600">
                      <th className="sticky left-0 z-10 bg-zinc-50 px-3 py-2 text-left font-medium">Département</th>
                      {d.colonnes.map((c) => (
                        <th key={c} className="min-w-[150px] border-l border-zinc-200 px-3 py-2 text-left font-medium">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {d.grille.map((l) => (
                      <tr key={l.departementId} className="border-t border-zinc-100 align-top">
                        <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-zinc-900">{l.departement}</td>
                        {l.cases.map((x) =>
                          (
                            <CaseGrille
                              key={x.valeur}
                              c={x}
                              fixer={(n) => fixer(l.departementId, x.valeur, n)}
                              ouvrir={() => setOuverte({ departementId: l.departementId, departement: l.departement, valeur: x.valeur, titre: `${l.departement}${x.valeur !== "Tous" ? ` · ${x.valeur}` : ""}` })}
                            />
                          ),
                        )}
                      </tr>
                    ))}
                    <tr className="border-t-2 border-zinc-200 bg-zinc-50 font-semibold text-zinc-800">
                      <td className="sticky left-0 z-10 bg-zinc-50 px-3 py-2">Total</td>
                      {d.parColonne.map((c) => (
                        <td key={c.valeur} className="border-l border-zinc-200 px-3 py-2 text-[12px]">
                          <div>{pluriel(c.quota, "place")}</div>
                          <div className="font-normal text-zinc-500">
                            {nf.format(c.places)} placé(s) · {nf.format(c.candidats)} retenus
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </Carte>
        </>
      )}
      {ouverte && campagne && (
        <FenetreCase
          campagne={campagne.id}
          ouverte={ouverte}
          fermer={() => setOuverte(null)}
          apres={() => g.recharger()}
        />
      )}
      {voirProposer && d?.fiche && <FenetreProposer fiche={d.fiche} occupe={occupe} fermer={() => setVoirProposer(false)} lancer={proposer} />}
      {voirOrigines && campagne && (
        <FenetreOrigines
          campagne={campagne.id}
          fermer={() => setVoirOrigines(false)}
          apres={(n) => {
            setMessage(n ? `${pluriel(n, "origine privilégiée", "origines privilégiées")} : leurs candidats passent en tête dans chaque case et sont proposés en premier.` : "Plus aucune origine privilégiée.");
            g.recharger();
          }}
        />
      )}
      {confirmer && d && (
        <Modale titre={confirmer === "valider" ? "Valider la répartition" : "Vider le brouillon"} ouverte fermer={() => setConfirmer(null)}>
          <p className="text-[13px] leading-relaxed text-zinc-700">
            {confirmer === "valider" ? (
              <>
                Les <strong>{nf.format(d.changements)}</strong> changements du brouillon passent sur les fiches : chaque candidat placé reçoit ce département retenu, chaque candidat
                retiré perd le sien (sans département, il n’entre pas dans les notes). Les autres gardent ce qu’ils ont.
              </>
            ) : (
              <>
                Les <strong>{nf.format(d.changements)}</strong> changements du brouillon sont annulés : chacun retrouve son département retenu, ou aucun. Les places fixées restent.
              </>
            )}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Bouton onClick={() => setConfirmer(null)}>Annuler</Bouton>
            <Bouton
              variante="principal"
              disabled={occupe}
              onClick={() =>
                confirmer === "valider"
                  ? action(
                      "/enrolement/repartition/valider",
                      (r) => `Répartition validée : ${nf.format(r.candidats ?? 0)} candidat(s) placé(s) dans ${nf.format(r.departements ?? 0)} département(s)${r.retires ? `, ${nf.format(r.retires)} retiré(s)` : ""}.`,
                    )
                  : action("/enrolement/repartition/vider", (r) => `Brouillon vidé : ${pluriel(r.annules ?? 0, "changement annulé", "changements annulés")}.`)
              }
            >
              {confirmer === "valider" ? "Valider" : "Vider"}
            </Bouton>
          </div>
        </Modale>
      )}
    </div>
  );
}

function Etape({ n, titre, texte, fait, children }: { n: number; titre: string; texte: string; fait: boolean; children?: React.ReactNode }) {
  return (
    <div className={`flex gap-3 rounded-2xl px-4 py-3 ring-1 ${fait ? "bg-emerald-50 ring-emerald-200" : "bg-white ring-zinc-200"}`}>
      <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${fait ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-600"}`}>
        {fait ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-zinc-900">{titre}</div>
        <div className="text-[12px] text-zinc-600">{texte}</div>
        {children && <div className="mt-2.5 flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </div>
  );
}

/** Pourquoi un bouton est grisé, ou qui doit agir. */
function Raison({ children }: { children: React.ReactNode }) {
  return <p className="w-full text-[11.5px] leading-snug text-zinc-500">{children}</p>;
}

/** La jauge des placés sur les places d'une case. */
function JaugePlaces({ c, ouvrir, libelle }: { c: Case; ouvrir: () => void; libelle: string }) {
  const depasse = c.quota > 0 && c.places > c.quota;
  const complet = c.quota > 0 && c.places === c.quota;
  return (
    <>
      {c.quota > 0 && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100">
          <div className={`h-full ${depasse ? "bg-rouge-600" : complet ? "bg-emerald-500" : "bg-marque-500"}`} style={{ width: `${Math.min(100, (c.places / c.quota) * 100)}%` }} />
        </div>
      )}
      <button type="button" onClick={ouvrir} className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left text-[11.5px] hover:bg-marque-50">
        <span className={depasse ? "font-semibold text-rouge-600" : complet ? "font-semibold text-emerald-700" : "text-zinc-700"}>
          <Users className="mr-1 inline size-3.5" aria-hidden />
          {nf.format(c.places)}
          {c.quota ? ` / ${nf.format(c.quota)}` : ""} placé(s)
        </span>
        <span className="whitespace-nowrap text-marque-700">{libelle}</span>
      </button>
      <div className="px-1.5 text-[11px] text-zinc-400" title="Candidats qui ont demandé ce département (dont en 1er choix)">
        {c.demandeurs ? `${nf.format(c.demandeurs)} ${c.demandeurs > 1 ? "l’ont" : "l’a"} demandé (${nf.format(c.premierChoix)} en 1er choix)` : "Personne ne l’a demandé"}
      </div>
    </>
  );
}

/** Le nombre de places d'une case : tapé, puis enregistré en quittant la case (ou Entrée). */
function SaisiePlaces({ quota, fixer, libelle }: { quota: number; fixer: (n: number) => void; libelle: string }) {
  const [valeur, setValeur] = useState(quota ? String(quota) : "");
  return (
    <Saisie
      value={valeur}
      onChange={(e) => setValeur(e.target.value.replace(/\D/g, ""))}
      onBlur={(e) => {
        // La valeur de la case elle-même (pas l’état, qui peut avoir un temps de retard)
        const n = Number(e.target.value.replace(/\D/g, "") || 0);
        if (n !== quota) fixer(n);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      placeholder="0"
      inputMode="numeric"
      className="!h-8 !w-16 !px-2 text-right"
      aria-label={libelle}
    />
  );
}

/** Une case : les places (à taper), la jauge des placés, les demandeurs, et le bouton « Placer ». */
function CaseGrille({ c, fixer, ouvrir }: { c: Case; fixer: (n: number) => void; ouvrir: () => void }) {
  return (
    <td className="border-l border-zinc-100 px-3 py-2">
      <div className="flex items-center gap-2">
        <SaisiePlaces key={c.quota} quota={c.quota} fixer={fixer} libelle="Places" />
        <span className="text-[11.5px] text-zinc-400">places</span>
      </div>
      <JaugePlaces c={c} ouvrir={ouvrir} libelle="Placer →" />
    </td>
  );
}

/* ------------------------- Choisir qui prend les places ------------------------- */

type Filtre = "DEMANDE" | "PREMIER" | "ICI" | "TOUS";

/**
 * Les candidats d'une case en cartes : ceux qui ont demandé le département d'abord (origines
 * privilégiées en tête), un clic pour placer, retirer ou déplacer. Filtres en segments, avec les
 * nombres ; recherche souple sur le nom et l'origine.
 */
function FenetreCase({ campagne, ouverte, fermer, apres }: { campagne: number; ouverte: Ouverte; fermer: () => void; apres: () => void }) {
  const dep = ouverte.departementId;
  const r = useApi<{ departement: string; valeur: string; quota: number; voitOrigine: boolean; lignes: Candidat[] }>(
    `/enrolement/repartition/case${qs({ campagne, departement: dep, valeur: ouverte.valeur })}`,
  );
  const [filtre, setFiltre] = useState<Filtre | null>(null);
  const [origine, setOrigine] = useState("TOUTES");
  const [recherche, setRecherche] = useState("");
  const [combien, setCombien] = useState(60);
  const [coches, setCoches] = useState<string[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const lignes = useMemo(() => r.donnees?.lignes ?? [], [r.donnees]);
  const quota = r.donnees?.quota ?? 0;
  const ici = lignes.filter((x) => x.placeA === dep).length;
  const demande = (x: Candidat) => x.rang !== null || x.placeA === dep;
  const compte = {
    DEMANDE: lignes.filter(demande).length,
    PREMIER: lignes.filter((x) => x.rang === 1).length,
    ICI: ici,
    TOUS: lignes.length,
  };
  const f: Filtre = filtre ?? (compte.DEMANDE ? "DEMANDE" : "TOUS");
  const parFiltre = lignes.filter((x) => (f === "DEMANDE" ? demande(x) : f === "PREMIER" ? x.rang === 1 : f === "ICI" ? x.placeA === dep : true));
  // Les origines présentes, avec leurs nombres (sur le filtre choisi)
  const comptesOrigines = new Map<string, { libelle: string; n: number }>();
  for (const x of parFiltre) if (x.origineCle) comptesOrigines.set(x.origineCle, { libelle: x.origine ?? x.origineCle, n: (comptesOrigines.get(x.origineCle)?.n ?? 0) + 1 });
  const origines = [...comptesOrigines.entries()].sort((a, b) => b[1].n - a[1].n);
  const parOrigine = parFiltre.filter((x) =>
    origine === "TOUTES" ? true : origine === "PRIVILEGIEES" ? x.privilegie : origine === "SANS" ? !x.origineCle : x.origineCle === origine,
  );
  const prepares = useMemo(
    () => lignes.map((x) => ({ item: x, prepare: preparer(texteCherchable([x.nom, x.origine].filter(Boolean).join(" "))), texte: texteCherchable([x.nom, x.origine].filter(Boolean).join(" ")) })),
    [lignes],
  );
  const gardes = new Set(parOrigine);
  const visibles = recherche.trim() ? filtrerSouple(recherche, prepares.filter((p) => gardes.has(p.item)), 500) : parOrigine;
  const manque = Math.max(0, quota - ici);
  const libres = visibles.filter((x) => !x.placeA).slice(0, manque);
  // Cases à cocher : sur les cartes affichées (sauf ceux déjà dans une note)
  const cochables = visibles.slice(0, combien).filter((x) => !x.dansNote);
  const toutCoche = cochables.length > 0 && cochables.every((x) => coches.includes(x.id));
  const cocher = (id: string) => setCoches((c) => (c.includes(id) ? c.filter((y) => y !== id) : [...c, id]));

  async function placer(ids: string[], cible: number | null) {
    setErreur(null);
    setOccupe(true);
    try {
      await api.post("/enrolement/repartition/placer", { campagne, ids, departement: cible });
      setCoches([]);
      r.recharger();
      apres();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  const ton = quota && ici > quota ? "bg-rouge-100 text-rouge-600 ring-rouge-600/30" : quota && ici === quota ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-marque-50 text-marque-900 ring-marque-200";
  const nomDep = r.donnees?.departement || ouverte.departement;

  return (
    <Modale titre={ouverte.titre} ouverte fermer={fermer} ecran>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-3 py-1 text-[13px] font-semibold ring-1 ${ton}`}>
          <MapPin className="mr-1 inline size-4" aria-hidden />
          {nf.format(ici)} placé(s){quota ? ` sur ${pluriel(quota, "place")}` : " (places pas encore fixées)"}
        </span>
        {quota > 0 && ici > quota && <span className="text-[12px] font-medium text-rouge-600">Plus que les places : retirez-en {ici - quota}.</span>}
        {libres.length > 0 && (
          <Bouton variante="principal" disabled={occupe} onClick={() => placer(libres.map((x) => x.id), dep)}>
            Placer {libres.length > 1 ? `les ${libres.length} premiers` : "le premier"} de la liste
            <Aide>Ceux qui ne sont placés nulle part, dans l’ordre de la liste affichée (filtres compris) : origines privilégiées et 1er choix d’abord, puis la promotion la plus ancienne. Chacun reste modifiable.</Aide>
          </Bouton>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segments
          valeur={f}
          changer={(v) => (setFiltre(v), setCombien(60))}
          options={[
            { valeur: "DEMANDE" as Filtre, libelle: `Ont demandé ${nomDep} (${nf.format(compte.DEMANDE)})` },
            { valeur: "PREMIER" as Filtre, libelle: `En 1er choix (${nf.format(compte.PREMIER)})` },
            { valeur: "ICI" as Filtre, libelle: `Placés ici (${nf.format(compte.ICI)})` },
            { valeur: "TOUS" as Filtre, libelle: `Tous les candidats (${nf.format(compte.TOUS)})` },
          ]}
        />
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
          <Saisie value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={r.donnees?.voitOrigine ? "Chercher un nom ou une origine" : "Chercher un nom"} className="!pl-9" />
        </div>
      </div>
      {r.donnees?.voitOrigine && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[12px] text-zinc-500">
          Origine :
          <Segments
            valeur={["TOUTES", "PRIVILEGIEES", "SANS"].includes(origine) ? origine : "UNE"}
            changer={(v) => v !== "UNE" && setOrigine(v)}
            options={[
              { valeur: "TOUTES", libelle: "Toutes" },
              { valeur: "PRIVILEGIEES", libelle: `★ Privilégiées (${nf.format(parFiltre.filter((x) => x.privilegie).length)})` },
              { valeur: "SANS", libelle: `Sans origine (${nf.format(parFiltre.filter((x) => !x.origineCle).length)})` },
            ]}
          />
          {origines.length > 0 && (
            <select
              value={["TOUTES", "PRIVILEGIEES", "SANS"].includes(origine) ? "" : origine}
              onChange={(e) => setOrigine(e.target.value || "TOUTES")}
              className={cx("h-9 rounded-xl bg-white px-3 text-[13px] ring-1 ring-zinc-200", !["TOUTES", "PRIVILEGIEES", "SANS"].includes(origine) && "font-semibold text-encre ring-nuit")}
              aria-label="Une origine précise"
            >
              <option value="">Une origine précise…</option>
              {origines.map(([cle, o]) => (
                <option key={cle} value={cle}>
                  {o.libelle} ({o.n})
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {erreur && <Alerte>{erreur}</Alerte>}

      <div className="h-[58vh] overflow-auto rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
        {!r.donnees ? (
          <Chargement />
        ) : !visibles.length ? (
          <p className="px-3 py-10 text-center text-[13px] text-zinc-500">
            {f === "DEMANDE" && !compte.DEMANDE ? "Personne n’a demandé ce département. Ouvrez « Tous les candidats »." : "Personne ne correspond à ces filtres."}
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibles.slice(0, combien).map((x) => (
                <CarteCandidat key={x.id} x={x} dep={dep} occupe={occupe} placer={placer} coche={coches.includes(x.id)} cocher={() => cocher(x.id)} />
              ))}
            </div>
            {visibles.length > combien && (
              <div className="mt-3 text-center">
                <Bouton onClick={() => setCombien((n) => n + 60)}>Afficher {Math.min(60, visibles.length - combien)} de plus ({nf.format(visibles.length - combien)} restants)</Bouton>
              </div>
            )}
          </>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-[12.5px] text-zinc-600">
          <input
            type="checkbox"
            className="size-4 accent-marque-600"
            checked={toutCoche}
            disabled={!cochables.length}
            onChange={() => setCoches(toutCoche ? [] : cochables.map((x) => x.id))}
          />
          Tout cocher ({nf.format(cochables.length)} affichés)
          {coches.length > 0 && <span className="font-medium text-encre">· {nf.format(coches.length)} coché(s)</span>}
        </label>
        <div className="flex flex-wrap gap-2">
          <Bouton disabled={!coches.length || occupe} onClick={() => placer(coches, null)}>
            Retirer les cochés
          </Bouton>
          <Bouton variante="principal" disabled={!coches.length || occupe} onClick={() => placer(coches, dep)}>
            Placer les {coches.length || ""} cochés ici
          </Bouton>
          <Bouton onClick={fermer}>Fermer</Bouton>
        </div>
      </div>
      <p className="mt-1.5 text-[11.5px] text-zinc-500">Ordre : placés ici, puis ceux qui ont demandé ce département (origines privilégiées d’abord, puis 1er, 2e, 3e choix), puis la promotion la plus ancienne.</p>
    </Modale>
  );
}

/** Où en est un candidat : déjà retenu, changement du brouillon à valider, ou pas placé. */
function situationCandidat(x: Candidat, ici: boolean) {
  const aValider = x.placeA !== x.retenuA;
  if (ici) return aValider ? `Placé ici, à valider${x.retenuANom ? ` (retenu avant à ${x.retenuANom})` : ""}` : "Retenu ici";
  if (x.placeA) return aValider ? `Placé à ${x.placeANom}, à valider` : `Retenu à ${x.placeANom}`;
  return x.retenuA ? `Retiré de ${x.retenuANom}, à valider` : "Pas encore placé";
}

function CarteCandidat({
  x,
  dep,
  occupe,
  placer,
  coche,
  cocher,
}: {
  x: Candidat;
  dep: number;
  occupe: boolean;
  placer: (ids: string[], cible: number | null) => void;
  coche: boolean;
  cocher: () => void;
}) {
  const ici = x.placeA === dep;
  return (
    <div className={cx("flex flex-col rounded-2xl bg-white p-3 ring-1", coche ? "ring-2 ring-marque-500" : ici ? "ring-2 ring-emerald-400" : x.privilegie ? "ring-or-300" : "ring-zinc-200")}>
      <div className="flex items-start justify-between gap-2">
        {!x.dansNote && <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-marque-600" checked={coche} onChange={cocher} aria-label={`Cocher ${x.nom}`} />}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-encre" title={x.nom}>
            {x.nom}
          </div>
          <div className="truncate text-[11.5px] text-zinc-500">{[x.diplome, x.specialite, x.promotion && `promotion ${x.promotion}`].filter(Boolean).join(" · ")}</div>
        </div>
        {x.privilegie && <Star className="size-4 shrink-0 fill-or-400 text-or-400" aria-label="Origine privilégiée" />}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {x.rang ? <Badge ton={x.rang === 1 ? "vert" : "bleu"}>{x.rang === 1 ? "1er choix" : `${x.rang}e choix`}</Badge> : <Badge>pas demandé</Badge>}
        {x.origine && (
          <Badge ton={x.privilegie ? "jaune" : "gris"} titre="Origine : qui a transmis le dossier">
            {x.origine}
          </Badge>
        )}
      </div>
      <div className="mt-1.5 truncate text-[11.5px] text-zinc-500" title={x.souhaits.map((s, i) => `${i + 1}. ${s}`).join("  ")}>
        {x.souhaits.length ? `Choix : ${x.souhaits.map((s, i) => `${i + 1}. ${s}`).join(" · ")}` : "Aucun département demandé"}
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
        <span className={cx("text-[11.5px] font-medium", ici ? "text-emerald-700" : x.placeA ? "text-or-700" : x.retenuA ? "text-rouge-600" : "text-zinc-400")}>
          {situationCandidat(x, ici)}
        </span>
        {x.dansNote ? (
          <span className="text-[11px] text-zinc-400">Déjà dans une note</span>
        ) : ici ? (
          <Bouton variante="discret" disabled={occupe} onClick={() => placer([x.id], null)}>
            <X className="size-3.5" aria-hidden /> Retirer
          </Bouton>
        ) : x.placeA ? (
          <Bouton disabled={occupe} onClick={() => placer([x.id], dep)}>
            Déplacer ici <ArrowRight className="size-3.5" aria-hidden />
          </Bouton>
        ) : (
          <Bouton variante="principal" disabled={occupe} onClick={() => placer([x.id], dep)}>
            Placer ici
          </Bouton>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Proposer par cycle ------------------------------ */

/** Choisir où « Proposer selon les choix » remplit les cases incomplètes : tous les cycles ou quelques-uns. */
function FenetreProposer({ fiche, occupe, fermer, lancer }: { fiche: Fiche; occupe: boolean; fermer: () => void; lancer: (lignes: string[] | null) => void }) {
  // Les cycles de la fiche, dans son ordre, avec les places encore libres (cases incomplètes)
  const cycles = useMemo(() => {
    const m = new Map<string, { valeurs: string[]; libres: number }>();
    for (const g of fiche.groupes)
      for (const l of g.lignes) {
        const x = m.get(l.cycle) ?? { valeurs: [], libres: 0 };
        x.valeurs.push(l.valeur);
        x.libres += l.cases.reduce((t, c) => t + Math.max(0, c.quota - c.places), 0);
        m.set(l.cycle, x);
      }
    return [...m.entries()].map(([cycle, x]) => ({ cycle, ...x }));
  }, [fiche]);
  const [choix, setChoix] = useState<string[]>(() => cycles.filter((c) => c.libres > 0).map((c) => c.cycle));
  const basculer = (c: string) => setChoix((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));
  const choisis = cycles.filter((c) => choix.includes(c.cycle));
  const libres = choisis.reduce((t, c) => t + c.libres, 0);
  const partout = choisis.length === cycles.length;
  return (
    <Modale titre="Proposer selon les choix" ouverte fermer={fermer}>
      <p className="mb-3 text-[13px] text-zinc-600">
        Le système remplit les cases encore incomplètes des cycles cochés, avec ceux qui ont demandé le département (origines privilégiées d’abord, puis 1er, 2e, 3e choix). Les autres cycles ne bougent pas.
      </p>
      <div className="space-y-1.5">
        {cycles.map((c) => (
          <label key={c.cycle} className={cx("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ring-1", choix.includes(c.cycle) ? "bg-marque-50 ring-marque-300" : "bg-white ring-zinc-200")}>
            <input type="checkbox" className="size-4 accent-marque-600" checked={choix.includes(c.cycle)} onChange={() => basculer(c.cycle)} />
            <span className="flex-1 text-[13.5px] font-medium text-encre">{c.cycle}</span>
            <span className={cx("text-[12px]", c.libres ? "text-zinc-600" : "text-zinc-400")}>{c.libres ? `${pluriel(c.libres, "place libre", "places libres")}` : "complet ou sans places"}</span>
          </label>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="text-[12.5px] font-medium text-marque-700 hover:underline" onClick={() => setChoix(partout ? [] : cycles.map((c) => c.cycle))}>
          {partout ? "Tout décocher" : "Tout cocher"}
        </button>
        <div className="flex gap-2">
          <Bouton onClick={fermer}>Annuler</Bouton>
          <Bouton variante="principal" disabled={!libres || occupe} onClick={() => lancer(partout ? null : choisis.flatMap((c) => c.valeurs))}>
            <Sparkles className="size-4" aria-hidden /> Proposer {libres ? `(${pluriel(libres, "place", "places")})` : ""}
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}

/* ------------------------------ Origines privilégiées ------------------------------ */

interface OriginesRepartition {
  privilegiees: string[];
  origines: { cle: string; libelle: string; candidats: number; places: number; cycles: Record<string, number> }[];
  sansOrigine: number;
  candidats: number;
}

/** Cocher les origines à privilégier : leurs candidats passent en tête et sont proposés en premier. */
function FenetreOrigines({ campagne, fermer, apres }: { campagne: number; fermer: () => void; apres: (n: number) => void }) {
  const o = useApi<OriginesRepartition>(`/enrolement/repartition/origines${qs({ campagne })}`);
  const [choix, setChoix] = useState<string[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const actuel = choix ?? o.donnees?.privilegiees ?? [];
  const parCle = new Map((o.donnees?.origines ?? []).map((g) => [g.cle, g]));
  const elements = useMemo(
    () =>
      (o.donnees?.origines ?? []).map((g) => ({
        cle: g.cle,
        titre: g.libelle,
        detail: Object.entries(g.cycles)
          .sort((a, b) => b[1] - a[1])
          .map(([c, n]) => `${c} ${n}`)
          .join(" · "),
        mots: g.cle,
        fin: `${pluriel(g.candidats, "à répartir", "à répartir")}${g.places ? ` · ${nf.format(g.places)} placé(s)` : ""}`,
      })),
    [o.donnees],
  );
  const basculer = (cle: string) => setChoix(actuel.includes(cle) ? actuel.filter((c) => c !== cle) : [...actuel, cle]);

  async function enregistrer() {
    setErreur(null);
    setOccupe(true);
    try {
      await api.put("/enrolement/repartition/origines", { campagne, origines: actuel });
      apres(actuel.length);
      fermer();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  return (
    <Modale titre="Origines privilégiées" ouverte fermer={fermer} large>
      <p className="mb-3 text-[13px] leading-relaxed text-zinc-600">
        L’origine, c’est l’institution qui a transmis le dossier. Les candidats des origines cochées passent en tête dans chaque case (★) et « Proposer selon les choix » les place en premier.
        Rien d’autre ne change.
      </p>
      {!o.donnees ? (
        <Chargement />
      ) : (
        <>
          <div className="mb-3 flex min-h-8 flex-wrap items-center gap-1.5">
            {actuel.length ? (
              actuel.map((cle) => (
                <button key={cle} type="button" onClick={() => basculer(cle)} className="inline-flex items-center gap-1 rounded-full bg-or-100 px-2.5 py-1 text-[12px] font-medium text-or-700 hover:bg-or-200" title="Retirer">
                  <Star className="size-3 fill-current" aria-hidden /> {parCle.get(cle)?.libelle ?? cle} <X className="size-3" aria-hidden />
                </button>
              ))
            ) : (
              <span className="text-[12px] text-zinc-500">Aucune origine privilégiée pour l’instant : cochez-en dans la liste.</span>
            )}
          </div>
          <ListeCherchable elements={elements} valeurs={actuel} choisir={basculer} placeholder="Chercher une origine (CDEP, DRSC, une DDEPPSA…)" autoFocus />
          <p className="mt-2 text-[12px] text-zinc-500">
            {pluriel(o.donnees.origines.length, "origine")} chez les {nf.format(o.donnees.candidats)} candidats à répartir ; {nf.format(o.donnees.sansOrigine)} n’ont pas d’origine écrite. Deux
            écritures pour la même origine (ex. « AJOUT CDEP » et « CDEP ») ? Regroupez-les dans{" "}
            <Link href="/enrolement/base" className="font-medium text-marque-700 hover:underline">
              Base des enrôlés › Origines
            </Link>
            .
          </p>
        </>
      )}
      {erreur && <Alerte>{erreur}</Alerte>}
      <div className="mt-5 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton variante="principal" disabled={occupe || !o.donnees || choix === null} onClick={enregistrer}>
          Enregistrer
        </Bouton>
      </div>
    </Modale>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <Repartition />
    </Suspense>
  );
}
