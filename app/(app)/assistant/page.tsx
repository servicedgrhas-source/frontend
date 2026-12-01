"use client";

import { ArrowRight, Send, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { VueReponse, type Catalogue, type Reponse } from "@/components/assistant/reponse";
import { useEtatAssistant, type EtatAssistant } from "@/components/assistant/icone";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, Saisie } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";

/*
 * L'assistant (01/12/2026) : la page où l'on pose ses questions avec ses mots, ouverte par l'icône en
 * bas à droite. L'IA traduit la question en un calcul du catalogue, le système calcule. Aucun nom
 * d'agent ne part, ni aucun chiffre ; ce qui part est montré. Les questions restent le temps de la
 * session (rien n'est gardé sur l'appareil).
 */

interface ReponseQuestion {
  statut: "COMPRISE" | "PAS_COMPRISE";
  calcul?: string;
  valeurs?: Record<string, string>;
  par?: string | null;
  message?: string;
  proches?: { texte: string; calcul: string; valeurs: Record<string, string> }[];
  lien?: { href: string; libelle: string };
  envoye: string | null;
}
interface Echange {
  id: number;
  question: string;
  r?: ReponseQuestion;
  erreur?: string;
}

const QUESTIONS = "/administration/questions";
const EXEMPLES = ["Combien de fonctionnaires dans le Niari ?", "Combien de départs à la retraite l’an prochain, par département ?", "Quelles écoles n’ont aucun agent dans le Pool ?"];

// Les échanges de la personne connectée, gardés en mémoire quand on change de page
let fil: { compte: string; echanges: Echange[] } = { compte: "", echanges: [] };
const VIDE: Echange[] = [];
const ecouteurs = new Set<() => void>();
const poserFil = (compte: string, echanges: Echange[]) => {
  fil = { compte, echanges };
  ecouteurs.forEach((f) => f());
};
let prochain = 1;

export default function Page() {
  const { profil } = useSession();
  if (profil.role !== "DG" && profil.role !== "ADMIN") return <Alerte>L’assistant est ouvert au DG pendant l’essai.</Alerte>;
  return <Assistant compte={profil.id} />;
}

function Assistant({ compte }: { compte: string }) {
  const etat = useEtatAssistant();
  const echanges = useSyncExternalStore(
    (f) => (ecouteurs.add(f), () => void ecouteurs.delete(f)),
    () => (fil.compte === compte ? fil.echanges : VIDE),
    () => VIDE,
  );
  const [texte, setTexte] = useState("");
  const [encours, setEncours] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const nombre = echanges.length;
  useEffect(() => {
    if (nombre) fin.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [nombre]);
  const e = etat.donnees;

  const demander = async (question: string) => {
    if (question.length < 5 || encours) return;
    const id = prochain++;
    const avant = fil.compte === compte ? fil.echanges : [];
    poserFil(compte, [...avant, { id, question }]);
    setTexte("");
    setEncours(true);
    const finir = (x: Partial<Echange>) =>
      poserFil(
        compte,
        fil.echanges.map((y) => (y.id === id ? { ...y, ...x } : y)),
      );
    try {
      finir({ r: await api.post<ReponseQuestion>("/assistant/question", { texte: question }) });
      etat.recharger();
    } catch (x) {
      finir({ erreur: (x as Error).message });
    } finally {
      setEncours(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <EnTete
        titre="Assistant"
        sousTitre="Posez votre question avec vos mots : l’assistant la comprend, le système calcule la réponse. Les noms sont retirés avant l’envoi."
        actions={
          !!echanges.length && (
            <Bouton onClick={() => poserFil(compte, [])}>
              <Trash2 /> Effacer
            </Bouton>
          )
        }
      />
      {etat.erreur && <Alerte>{etat.erreur}</Alerte>}
      {!e ? (
        !etat.erreur && <Chargement />
      ) : !e.prete ? (
        <Eteint e={e} change={etat.setDonnees} />
      ) : (
        <>
          {!echanges.length && (
            <Carte titre="Par exemple">
              <ul className="space-y-1">
                {EXEMPLES.map((x) => (
                  <li key={x}>
                    <button type="button" className="-mx-2 w-full cursor-pointer rounded-xl px-2 py-2 text-left text-[13px] text-marque-700 hover:bg-zinc-50" onClick={() => void demander(x)}>
                      {x}
                    </button>
                  </li>
                ))}
              </ul>
              <Link href={QUESTIONS} className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-zinc-500 hover:underline">
                Choisir une question toute prête <ArrowRight className="size-3.5" />
              </Link>
            </Carte>
          )}
          {echanges.map((x, i) => (
            <div key={x.id} ref={i === echanges.length - 1 ? fin : undefined} className="scroll-mt-4 space-y-2">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-3xl rounded-br-lg bg-marque-600 px-4 py-2.5 text-[14px] text-white">{x.question}</div>
              </div>
              <Carte>{x.erreur ? <Alerte>{x.erreur}</Alerte> : !x.r ? <Chargement /> : <UneReponse r={x.r} />}</Carte>
            </div>
          ))}
          <div className="sticky bottom-3 z-20 rounded-3xl bg-white p-3 shadow-lg ring-1 ring-zinc-200">
            <form
              className="flex gap-2"
              onSubmit={(x) => {
                x.preventDefault();
                void demander(texte.trim());
              }}
            >
              <Saisie className="w-full min-w-0 flex-1" maxLength={300} autoFocus value={texte} onChange={(x) => setTexte(x.target.value)} placeholder="Votre question…" aria-label="Votre question" />
              <Bouton type="submit" variante="principal" chargement={encours} disabled={texte.trim().length < 5}>
                <Send /> Demander
              </Bouton>
            </form>
            <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-zinc-400">
              <span>
                {e.envoyees} question(s) sur {e.limite} aujourd’hui
              </span>
              <Eteindre change={etat.setDonnees} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function UneReponse({ r }: { r: ReponseQuestion }) {
  const compris = r.statut === "COMPRISE" && !!r.calcul;
  const criteres = { ...r.valeurs, par: r.par ?? undefined };
  const reponse = useApi<Reponse>(compris ? `/assistant/calculs/${r.calcul}${qs(criteres)}` : null);
  const cat = useApi<Catalogue>(compris ? "/assistant/catalogue" : null);
  const calcul = cat.donnees?.calculs.find((c) => c.code === r.calcul);
  return (
    <div className="space-y-3">
      {!compris ? (
        <div className="text-[14px]">
          <p>{r.message}</p>
          {r.lien && (
            <Link href={r.lien.href} className="mt-2 inline-flex items-center gap-1 font-medium text-marque-700 hover:underline">
              {r.lien.libelle} <ArrowRight className="size-3.5" />
            </Link>
          )}
          {!!r.proches?.length && (
            <ul className="mt-2 space-y-1 text-[13px]">
              {r.proches.map((p) => (
                <li key={p.texte}>
                  <Link href={`${QUESTIONS}${qs({ calcul: p.calcul, ...p.valeurs })}`} className="font-medium text-marque-700 hover:underline">
                    {p.texte}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : reponse.erreur || cat.erreur ? (
        <Alerte>{reponse.erreur ?? cat.erreur}</Alerte>
      ) : !reponse.donnees || !calcul ? (
        <Chargement />
      ) : (
        <>
          <VueReponse r={reponse.donnees} calcul={calcul} />
          <Link href={`${QUESTIONS}${qs({ calcul: r.calcul, ...criteres })}`} className="inline-flex items-center gap-1 text-[12px] font-medium text-marque-700 hover:underline">
            Changer un critère <ArrowRight className="size-3.5" />
          </Link>
        </>
      )}
      <p className="flex items-start gap-1.5 text-[11px] text-zinc-400">
        <ShieldCheck className="mt-px size-3.5 shrink-0 text-marque-500" />
        <span>{r.envoye ? <>Envoyé à l’IA : « {r.envoye} »</> : "Rien n’a été envoyé à l’IA."}</span>
      </p>
    </div>
  );
}

async function regler(active: boolean, change: (e: EtatAssistant) => void) {
  if (
    active &&
    !confirm(
      "Allumer l’assistant ?\n\nVos questions seront envoyées à un service étranger (Anthropic, aux États-Unis) pour être comprises. Les noms, matricules, téléphones et dates de naissance sont retirés avant l’envoi ; aucune fiche et aucun chiffre ne partent.\n\nVotre accord sera noté au journal.",
    )
  )
    return;
  change(await api.post<EtatAssistant>("/assistant/ia", { active }));
}

function Eteindre({ change }: { change: (e: EtatAssistant) => void }) {
  return (
    <button type="button" className="cursor-pointer hover:underline" onClick={() => void regler(false, change).catch((x: Error) => alert(x.message))}>
      éteindre l’assistant
    </button>
  );
}

function Eteint({ e, change }: { e: EtatAssistant; change: (e: EtatAssistant) => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const clic = (active: boolean) => {
    setErreur(null);
    regler(active, change).catch((x: Error) => setErreur(x.message));
  };
  return (
    <Carte titre={e.active ? "L’assistant attend sa clé" : "L’assistant est éteint"}>
      <div className="space-y-3 text-[13px] text-zinc-600">
        {e.active ? <p>Sa clé n’est pas encore sur le serveur : l’administrateur doit l’ajouter.</p> : <p>Aucune question ne sort. {e.cle ? "" : "Sa clé n’est pas encore sur le serveur."}</p>}
        {erreur && <Alerte>{erreur}</Alerte>}
        <div className="flex flex-wrap items-center gap-3">
          {e.active ? (
            <Bouton onClick={() => clic(false)}>Éteindre</Bouton>
          ) : e.peutActiver ? (
            <Bouton variante="principal" onClick={() => clic(true)}>
              Allumer l’assistant
            </Bouton>
          ) : (
            <span className="text-zinc-500">Seul le DG peut l’allumer.</span>
          )}
          <Link href={QUESTIONS} className="inline-flex items-center gap-1 font-medium text-marque-700 hover:underline">
            Choisir une question toute prête <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>
    </Carte>
  );
}
