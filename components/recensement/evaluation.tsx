"use client";

import { Printer, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Badge, BoutonIcone, Bouton, Carte, Champ, Chargement, Liste, Modale, Saisie, Zone, useConfirmation } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { APPRECIATIONS, TON_APPRECIATION } from "@/lib/ecoles";

export interface Evaluation {
  id: string;
  annee: string;
  date: string;
  competenceProfessionnelle: number;
  competenceSociale: number;
  globale: number;
  appreciation: string;
  decision: string | null;
  commentaireProfessionnel: string | null;
  commentaireSocial: string | null;
  evaluateur: string | null;
  /** Fonction de l'évaluateur et lieu de l'évaluation, écrits en clair à l'évaluation. */
  fonctionEvaluateur: string | null;
  lieu: string | null;
  lecture: string;
  /** Validée par le chef de la structure : plus modifiable par lui (sinon brouillon). */
  valideeLe: string | null;
  valideePar: string | null;
  /** Avis de la DGRHAS, après la validation (DG, 11/12/2026). */
  avisDgrhas: string | null;
  viseeLe: string | null;
  viseePar: string | null;
  /** Annulations par la DGRHAS (avis motivé) : l'évaluation est alors redevenue un brouillon. */
  annulations: { le: string; par: string; motif: string; professionnelle: number; sociale: number; globale: number }[] | null;
}

/** Comptes de la DGRHAS : ils donnent leur avis sur une évaluation validée, ou l'annulent. */
export const ROLES_DGRHAS = ["ADMIN", "AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES", "DG"];

const dateFr = (d: string) => new Date(d).toLocaleDateString("fr-FR");

const NOTES = [1, 2, 3, 4, 5];
/** La moyenne de l'échelle de 1 à 5 (DG, 24/10/2026) : à 2,5, l'agent a la moyenne. */
export const MOYENNE = 2.5;
/** Même appréciation que le serveur : 2,5 et 3,5 « bon », 4 et 4,5 « très bon », 5 « excellent », 2 « faible ». */
export const appreciation = (g: number) => APPRECIATIONS[(g >= 5 ? 5 : g >= 4 ? 4 : g >= MOYENNE ? 3 : g >= 2 ? 2 : 1) - 1];
const virgule = (n: number) => String(n).replace(".", ",");
/** Même lecture que le serveur : l'écart entre les deux compétences dit le type de personne. */
export function lecture(pro: number, social: number) {
  if (pro >= MOYENNE && social >= MOYENNE) return "Compétent dans son métier et à l’aise avec les autres.";
  if (pro >= MOYENNE) return "Compétent dans son métier, mais relations difficiles avec son entourage.";
  if (social >= MOYENNE) return "Bonnes relations avec son entourage, mais compétences professionnelles à renforcer.";
  return "Compétences professionnelles et relations à renforcer.";
}

/** Deux barres sur 5 : le détail qui compte autant que la moyenne. */
export function Competences({ pro, social, compact }: { pro: number; social: number; compact?: boolean }) {
  const barre = (n: number) => (
    <span className="flex gap-0.5">
      {NOTES.map((i) => (
        <span key={i} className={`h-2 ${compact ? "w-2.5" : "w-4"} rounded-sm ${i <= n ? (n >= 3 ? "bg-marque-600" : "bg-rouge-500") : "bg-zinc-200"}`} />
      ))}
    </span>
  );
  return (
    <span className="inline-flex flex-col gap-1 text-[11px] text-zinc-500">
      <span className="flex items-center gap-2">
        <span className="w-20">Professionnelle</span>
        {barre(pro)}
        <strong className="text-encre">{pro}</strong>
      </span>
      <span className="flex items-center gap-2">
        <span className="w-20">Sociale</span>
        {barre(social)}
        <strong className="text-encre">{social}</strong>
      </span>
    </span>
  );
}

/** Cinq boutons de 1 (très faible) à 5 (excellent). */
function Notes({ valeur, changer, fige }: { valeur: number; changer: (n: number) => void; fige?: boolean }) {
  return (
    <div className="grid grid-cols-5 gap-1">
      {NOTES.map((n) => (
        <button
          key={n}
          type="button"
          disabled={fige}
          onClick={() => changer(n)}
          className={`rounded-lg px-1 py-2 text-center text-[11px] leading-tight ring-1 transition disabled:cursor-not-allowed ${valeur === n ? (n >= 3 ? "bg-marque-600 text-white ring-marque-600" : "bg-rouge-600 text-white ring-rouge-600") : "bg-white ring-zinc-200 enabled:hover:bg-zinc-50"}`}
        >
          <span className="block text-[15px] font-bold">{n}</span>
          {APPRECIATIONS[n - 1]}
        </button>
      ))}
    </div>
  );
}

/** Évaluation d'un agent pour une année : deux notes de 1 à 5, la globale et la décision proposée. */
export function ModaleEvaluation({
  agentId,
  nom,
  annee,
  existante,
  decisions,
  evaluateur,
  lieuActuel,
  fermer,
  apres,
}: {
  agentId: number;
  nom: string;
  annee: string;
  existante?: Partial<Evaluation> | null;
  decisions: Record<string, string[]>;
  /** Qui évalue (le compte connecté) et sa fonction proposée. */
  evaluateur?: { nom: string; fonction: string | null };
  /** École ou structure de l'agent aujourd'hui : le lieu de l'évaluation. */
  lieuActuel?: string | null;
  fermer: () => void;
  /** Après chaque enregistrement : la fenêtre reste ouverte, la liste se met à jour derrière. */
  apres: (e: Evaluation) => void;
}) {
  const { profil } = useSession();
  const dgrhas = ROLES_DGRHAS.includes(profil.role);
  const [pro, setPro] = useState(existante?.competenceProfessionnelle ?? 0);
  const [social, setSocial] = useState(existante?.competenceSociale ?? 0);
  const [decision, setDecision] = useState(existante?.decision ?? "");
  const [cPro, setCPro] = useState(existante?.commentaireProfessionnel ?? "");
  const [cSocial, setCSocial] = useState(existante?.commentaireSocial ?? "");
  const [date, setDate] = useState(existante?.date?.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  // Ouverte depuis la campagne d'évaluation : l'évaluateur, sa fonction et le lieu se lisent ici
  const info = useApi<{ evaluations: Evaluation[]; evaluateur: { nom: string; fonction: string | null }; lieuActuel: string | null }>(evaluateur ? null : `/evaluations/agents/${agentId}`);
  const ev = evaluateur ?? info.donnees?.evaluateur;
  const lieuAujourdhui = lieuActuel !== undefined ? lieuActuel : info.donnees?.lieuActuel;
  // Ce que le serveur a enregistré pendant que la fenêtre est ouverte (brouillon, validation, avis…)
  const [faite, setFaite] = useState<Partial<Evaluation> | null>(null);
  const enregistree = faite ?? (existante?.id ? existante : info.donnees?.evaluations.find((x) => x.annee === annee));
  const etat = faite ?? existante ?? null;
  const [message, setMessage] = useState<string | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  const [motif, setMotif] = useState<string | null>(null);
  // Tant que rien n'est écrit : la fonction enregistrée, sinon celle que le serveur propose
  const [fonctionSaisie, setFonction] = useState<string | null>(null);
  const fonction = fonctionSaisie ?? enregistree?.fonctionEvaluateur ?? ev?.fonction ?? "";
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [confirmation, demander] = useConfirmation();
  // Validée : affichée en lecture seule
  const fige = !!etat?.valideeLe;
  const annulation = !fige ? etat?.annulations?.at(-1) : undefined;
  const heure = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const globale = pro && social ? (pro + social) / 2 : null;
  const app = globale ? appreciation(globale) : null;
  // Avant les deux notes : toutes les décisions possibles (la proposition dépend de l'appréciation)
  const proposees = app ? (decisions[app] ?? []) : [...new Set(Object.values(decisions).flat())];
  async function enregistrer(valider: boolean) {
    if (
      valider &&
      !(await demander(
        "Valider l’évaluation ? Une fois validée, vous ne pourrez plus la modifier : seule la DGRHAS pourra l’annuler, par un avis motivé, et en demander la reprise.",
        "Valider",
      ))
    )
      return;
    setErreur(null);
    setMessage(null);
    setEnvoi(true);
    try {
      const r = await api.post<Evaluation>(`/evaluations/agents/${agentId}`, {
        annee,
        date,
        competenceProfessionnelle: pro,
        competenceSociale: social,
        decision: decision || null,
        commentaireProfessionnel: cPro || null,
        commentaireSocial: cSocial || null,
        fonctionEvaluateur: fonction.trim() || null,
        valider,
      });
      // La fenêtre reste ouverte (DG, 11/12/2026) : on voit ce qui est enregistré
      setFaite(r);
      setMessage(valider ? `Évaluation validée à ${heure()}. Elle attend maintenant l’avis de la DGRHAS.` : `Brouillon enregistré à ${heure()}.`);
      apres(r);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }
  async function decisionDgrhas(action: "avis" | "annuler") {
    const texte = (action === "avis" ? (avis ?? etat?.avisDgrhas ?? "") : (motif ?? "")).trim();
    if (
      action === "annuler" &&
      !(await demander(`Annuler l’évaluation ${annee} de ${nom} ? Elle redevient un brouillon : l’évaluateur lira votre avis et devra la reprendre.`, "Annuler l’évaluation"))
    )
      return;
    setErreur(null);
    setMessage(null);
    setEnvoi(true);
    try {
      const r = await api.post<Evaluation>(`/evaluations/agents/${agentId}/${etat?.id}/${action}`, action === "avis" ? { avis: texte } : { motif: texte });
      setFaite(r);
      setAvis(null);
      setMotif(null);
      setMessage(action === "avis" ? `Avis de la DGRHAS enregistré à ${heure()}.` : "Évaluation annulée : elle est redevenue un brouillon, l’évaluateur doit la reprendre.");
      apres(r);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }
  return (
    <Modale titre={`Évaluation ${annee} — ${nom}`} ouverte fermer={fermer} large>
      <div className="space-y-4">
        {fige ? (
          <Alerte ton="vert">
            Validée par {etat?.valideePar ?? "—"} le {dateFr(etat!.valideeLe!)} : elle n’est plus modifiable. Seule la DGRHAS peut l’annuler, par un avis motivé.
          </Alerte>
        ) : (
          <>
            {annulation && (
              <Alerte ton="rouge">
                <strong>
                  Évaluation annulée par la DGRHAS ({annulation.par}) le {dateFr(annulation.le)}
                </strong>{" "}
                : « {annulation.motif.replace(/[.\s]+$/, "")} ». La DGRHAS demande qu’elle soit reprise : corrigez les notes, puis validez de nouveau. (Notes annulées : professionnelle {annulation.professionnelle},
                sociale {annulation.sociale}.)
              </Alerte>
            )}
            <Alerte ton={etat?.id ? "jaune" : "bleu"}>
              {etat?.id ? "Brouillon : vous pouvez encore corriger les notes. " : ""}Tant que l’évaluation n’est pas validée, vous pouvez la corriger. Une fois validée, seule la{" "}
              <strong>DGRHAS</strong> peut l’annuler, par un avis motivé ; elle peut alors demander que l’évaluation soit reprise.
            </Alerte>
          </>
        )}
        <div>
          <div className="mb-1 text-[13px] font-semibold">Compétence professionnelle</div>
          <p className="mb-2 text-[12px] text-zinc-500">Maîtrise du métier : qualité du service (administration), préparation et conduite des cours (enseignement), résultats, ponctualité, respect des consignes.</p>
          <Notes valeur={pro} changer={setPro} fige={fige} />
          <Zone className="mt-2 w-full" value={cPro} disabled={fige} onChange={(e) => setCPro(e.target.value)} placeholder="Ce qui justifie la note (facultatif)" />
        </div>
        <div>
          <div className="mb-1 text-[13px] font-semibold">Compétence sociale</div>
          <p className="mb-2 text-[12px] text-zinc-500">Relations avec les chefs, avec les collègues, avec les collaborateurs, avec les élèves et les parents ; comportement dans le service et dans la cité.</p>
          <Notes valeur={social} changer={setSocial} fige={fige} />
          <Zone className="mt-2 w-full" value={cSocial} disabled={fige} onChange={(e) => setCSocial(e.target.value)} placeholder="Ce qui justifie la note (facultatif)" />
        </div>
        {globale !== null && app && (
          <div className="rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              Compétence globale : <strong>{virgule(globale)} / 5</strong>
              <Badge ton={TON_APPRECIATION[app]}>{app}</Badge>
            </div>
            <div className="mt-1 text-[12px] text-zinc-600">{lecture(pro, social)}</div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
          {/* La liste et « Autre décision » chacune dans son propre libellé : deux champs dans un même
              libellé ne réagissent pas bien au clic sous Firefox (DG, 28/10/2026) */}
          <div className="flex flex-col gap-1.5">
            <Champ
              libelle="Décision proposée"
              aide={app ? "Proposée selon l’appréciation ; vous pouvez en écrire une autre. Elle figure dans la fiche de l’agent et sur la fiche d’évaluation." : "Donnez d’abord les deux notes : la liste propose alors les décisions qui conviennent à l’appréciation."}
            >
              <Liste
                value={proposees.includes(decision) ? decision : ""}
                vide="— Choisir ou écrire ci-dessous —"
                disabled={fige}
                onChange={(e) => setDecision(e.target.value)}
                options={proposees.map((x) => ({ valeur: x, libelle: x }))}
              />
            </Champ>
            <Champ libelle="Ou une autre décision">
              <Saisie value={decision} disabled={fige} onChange={(e) => setDecision(e.target.value)} placeholder="Écrivez la décision" />
            </Champ>
          </div>
          <Champ libelle="Date de l’évaluation">
            <Saisie type="date" value={date} disabled={fige} onChange={(e) => setDate(e.target.value)} />
          </Champ>
        </div>
        {/* Qui évalue, avec sa fonction, et où (DG, 09/12/2026) : repris sur la fiche imprimable de l'agent */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ libelle="Évaluateur" aide="Le compte qui évalue.">
            <Saisie value={enregistree?.evaluateur ?? ev?.nom ?? ""} disabled />
          </Champ>
          <Champ libelle="Fonction de l’évaluateur *" aide="Ex. Directeur d’école, Chef de service. Exigée pour valider.">
            <Saisie value={fonction} disabled={fige} onChange={(e) => setFonction(e.target.value)} placeholder="Votre fonction" />
          </Champ>
        </div>
        <p className="text-[12px] text-zinc-500">
          Lieu de l’évaluation : <strong className="text-encre">{(fige ? enregistree?.lieu : lieuAujourdhui) ?? "lieu de service non renseigné"}</strong>
          {!fige && " (l’école ou la structure de l’agent aujourd’hui, gardée avec l’évaluation)."}
        </p>
        {/* Après la validation par le chef de la structure : l'avis de la DGRHAS (DG, 11/12/2026) */}
        {fige && (
          <div className="space-y-2 rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
            <div className="text-[13px] font-semibold">Avis de la DGRHAS</div>
            {etat?.viseeLe ? (
              <p className="text-[13px]">
                « {etat.avisDgrhas} »{" "}
                <span className="text-[11px] text-zinc-500">
                  — {etat.viseePar}, le {dateFr(etat.viseeLe)}
                </span>
              </p>
            ) : (
              <p className="text-[12px] text-zinc-500">Pas encore donné : la DGRHAS lit l’évaluation validée par le chef de la structure et donne son avis.</p>
            )}
            {dgrhas && motif === null && (
              <>
                <Zone className="w-full" value={avis ?? etat?.avisDgrhas ?? ""} onChange={(e) => setAvis(e.target.value)} placeholder="Ex. Avis favorable : évaluation conforme." />
                <div className="flex flex-wrap justify-end gap-2">
                  <Bouton variante="danger" disabled={envoi} onClick={() => setMotif("")}>
                    Annuler l’évaluation…
                  </Bouton>
                  <Bouton variante="principal" disabled={envoi || !(avis ?? etat?.avisDgrhas ?? "").trim() || avis === null} onClick={() => decisionDgrhas("avis")}>
                    {etat?.viseeLe ? "Corriger l’avis" : "Donner l’avis"}
                  </Bouton>
                </div>
              </>
            )}
            {dgrhas && motif !== null && (
              <div className="space-y-2 rounded-lg bg-rouge-50 p-3 ring-1 ring-rouge-200">
                <div className="text-[13px] font-semibold text-rouge-700">Annuler l’évaluation : avis motivé</div>
                <p className="text-[12px] text-rouge-700">
                  Pourquoi l’évaluation n’est pas acceptée (notes données par colère ou règlement de compte, faits contraires…). L’évaluation redevient un brouillon : l’évaluateur lit cet avis et
                  la reprend. Les notes annulées sont gardées.
                </p>
                <Zone autoFocus className="w-full" value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Avis motivé de la DGRHAS" />
                <div className="flex justify-end gap-2">
                  <Bouton disabled={envoi} onClick={() => setMotif(null)}>
                    Retour
                  </Bouton>
                  <Bouton variante="danger" disabled={envoi || motif.trim().length < 15} onClick={() => decisionDgrhas("annuler")} title={motif.trim().length < 15 ? "Écrivez au moins une phrase." : undefined}>
                    Annuler l’évaluation
                  </Bouton>
                </div>
              </div>
            )}
          </div>
        )}
        {erreur && <Alerte>{erreur}</Alerte>}
      </div>
      {/* Ce qui vient d'être enregistré : une ligne, sans fenêtre à fermer (la saisie continue) */}
      {message && (
        <p className="mt-4 rounded-lg bg-marque-50 px-3 py-2 text-[12px] font-medium text-marque-800 ring-1 ring-marque-200" role="status">
          {message}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Bouton onClick={fermer}>{fige || etat?.id ? "Fermer" : "Annuler"}</Bouton>
        {!fige && (
          <>
            <Bouton disabled={!pro || !social || envoi} onClick={() => enregistrer(false)}>
              {envoi ? "Enregistrement…" : "Enregistrer le brouillon"}
            </Bouton>
            <Bouton variante="principal" disabled={!pro || !social || !fonction.trim() || envoi} onClick={() => enregistrer(true)} title={!fonction.trim() ? "Écrivez d’abord votre fonction." : undefined}>
              Valider l’évaluation
            </Bouton>
          </>
        )}
      </div>
      {confirmation}
    </Modale>
  );
}

/** Évaluations d'un agent, dans sa fiche. */
export function CarteEvaluations({ agentId, nom }: { agentId: number; nom: string }) {
  const d = useApi<{ evaluations: Evaluation[]; anneeCourante: string; decisions: Record<string, string[]>; evaluateur: { nom: string; fonction: string | null }; lieuActuel: string | null }>(`/evaluations/agents/${agentId}`);
  const [ouvert, setOuvert] = useState(false);
  const [confirmation, demander] = useConfirmation();
  const [erreur, setErreur] = useState<string | null>(null);
  const courante = d.donnees?.evaluations.find((e) => e.annee === d.donnees!.anneeCourante);
  return (
    <Carte
      titre="Évaluations"
      actions={
        d.donnees && (
          <Bouton variante="discret" onClick={() => setOuvert(true)}>
            {!courante ? `Évaluer (${d.donnees.anneeCourante})` : courante.valideeLe ? `Voir l’évaluation ${d.donnees.anneeCourante}` : `Reprendre le brouillon ${d.donnees.anneeCourante}`}
          </Bouton>
        )
      }
    >
      <p className="-mt-2 mb-3 text-[12px] text-zinc-500">
        Par le chef immédiat, une fois par an : compétence professionnelle et compétence sociale, de 1 (très faible) à 5 (excellent). La globale est leur moyenne, mais c’est le détail qui apprécie le
        mieux l’agent. Validée par le chef de la structure, l’évaluation reçoit ensuite l’avis de la DGRHAS, qui seule peut l’annuler (avis motivé) et en demander la reprise.
      </p>
      {d.erreur && <Alerte>{d.erreur}</Alerte>}
      {erreur && <Alerte>{erreur}</Alerte>}
      {!d.donnees ? (
        <Chargement />
      ) : !d.donnees.evaluations.length ? (
        <p className="text-[13px] text-zinc-500">Pas encore évalué.</p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {d.donnees.evaluations.map((e) => (
            <li key={e.id} className="flex flex-wrap items-start gap-4 py-2.5">
              <div className="w-24">
                <div className="text-[13px] font-semibold">{e.annee}</div>
                <div className="text-[11px] text-zinc-400">{e.date.slice(0, 10).split("-").reverse().join("/")}</div>
              </div>
              <Competences pro={e.competenceProfessionnelle} social={e.competenceSociale} />
              <div className="min-w-0 flex-1 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{virgule(e.globale)} / 5</strong>
                  <Badge ton={TON_APPRECIATION[e.appreciation]}>{e.appreciation}</Badge>
                  {e.valideeLe ? <Badge ton="vert">Validée</Badge> : <Badge ton="jaune">{e.annulations?.length ? "Annulée par la DGRHAS : à reprendre" : "Brouillon"}</Badge>}
                  {e.valideeLe && (e.viseeLe ? <Badge ton="bleu">Avis de la DGRHAS donné</Badge> : <Badge ton="gris">Attend l’avis de la DGRHAS</Badge>)}
                  {e.decision && <span className="text-zinc-600">· {e.decision}</span>}
                </div>
                <div className="text-[12px] text-zinc-500">{e.lecture}</div>
                {(e.commentaireProfessionnel || e.commentaireSocial) && (
                  <div className="mt-1 text-[12px] italic text-zinc-500">{[e.commentaireProfessionnel, e.commentaireSocial].filter(Boolean).join(" · ")}</div>
                )}
                {e.evaluateur && (
                  <div className="text-[11px] text-zinc-400">
                    par {e.evaluateur}
                    {e.fonctionEvaluateur && `, ${e.fonctionEvaluateur}`}
                    {e.lieu && ` · à ${e.lieu}`}
                    {e.valideeLe && ` · validée le ${dateFr(e.valideeLe)}${e.valideePar && e.valideePar !== e.evaluateur ? ` par ${e.valideePar}` : ""}`}
                  </div>
                )}
              </div>
              {e.valideeLe && (
                <BoutonIcone libelle="Imprimer la fiche d’évaluation" onClick={() => window.open(`/impression/evaluation/${agentId}?ev=${e.id}`, "_blank")}>
                  <Printer />
                </BoutonIcone>
              )}
              {/* Une évaluation validée ne se retire plus */}
              {!e.valideeLe && (
                <BoutonIcone
                  libelle="Retirer l’évaluation"
                  ton="rouge"
                  onClick={async () => {
                    if (!(await demander(`Retirer l’évaluation ${e.annee} ?`, "Retirer"))) return;
                    try {
                      await api.delete(`/evaluations/agents/${agentId}/${e.id}`);
                      d.recharger();
                    } catch (x) {
                      setErreur((x as Error).message);
                    }
                  }}
                >
                  <Trash2 />
                </BoutonIcone>
              )}
            </li>
          ))}
        </ul>
      )}
      {ouvert && d.donnees && (
        <ModaleEvaluation
          agentId={agentId}
          nom={nom}
          annee={d.donnees.anneeCourante}
          existante={courante}
          decisions={d.donnees.decisions}
          evaluateur={d.donnees.evaluateur}
          lieuActuel={d.donnees.lieuActuel}
          fermer={() => setOuvert(false)}
          apres={() => d.recharger()}
        />
      )}
      {confirmation}
    </Carte>
  );
}
