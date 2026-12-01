"use client";

import { ArrowRight, Send, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alerte, Bouton, Carte, Saisie } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";

/*
 * Poser une question en français (01/12/2026) : l'IA la traduit en un calcul du catalogue, le système
 * calcule. Aucun nom d'agent ne part, ni aucun chiffre ; ce qui part est montré. Éteinte tant que le
 * DG ne l'a pas allumée et que la clé n'est pas sur le serveur : les questions toutes prêtes suffisent.
 */

interface Etat {
  cle: boolean;
  active: boolean;
  prete: boolean;
  modele: string;
  limite: number;
  envoyees: number;
  peutActiver: boolean;
}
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

export function AssistantQuestion() {
  const etat = useApi<Etat>("/assistant/ia");
  const router = useRouter();
  const [texte, setTexte] = useState("");
  const [encours, setEncours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [derniere, setDerniere] = useState<{ question: string; r: ReponseQuestion } | null>(null);
  const e = etat.donnees;
  if (!e) return null;

  const regler = async (active: boolean) => {
    if (
      active &&
      !confirm(
        "Allumer l’assistant ?\n\nVos questions seront envoyées à un service étranger (Anthropic, aux États-Unis) pour être comprises. Les noms, matricules, téléphones et dates de naissance sont retirés avant l’envoi ; aucune fiche et aucun chiffre ne partent.\n\nVotre accord sera noté au journal.",
      )
    )
      return;
    setErreur(null);
    try {
      etat.setDonnees(await api.post<Etat>("/assistant/ia", { active }));
    } catch (x) {
      setErreur((x as Error).message);
    }
  };

  const demander = async () => {
    const question = texte.trim();
    if (!question || encours) return;
    setEncours(true);
    setErreur(null);
    setDerniere(null);
    try {
      const r = await api.post<ReponseQuestion>("/assistant/question", { texte: question });
      setDerniere({ question, r });
      if (r.statut === "COMPRISE" && r.calcul) router.push(`/assistant${qs({ calcul: r.calcul, ...r.valeurs, par: r.par ?? undefined })}`);
      // Pas de réponse : l'ancien chiffre ne reste pas sous la nouvelle question
      else router.push("/assistant");
      etat.recharger();
    } catch (x) {
      setErreur((x as Error).message);
      router.push("/assistant");
    } finally {
      setEncours(false);
    }
  };

  if (!e.prete)
    return (
      <Carte titre="Poser une question en français">
        <div className="space-y-3 text-[13px] text-zinc-600">
          <p>
            {e.active
              ? "L’assistant est allumé, mais sa clé n’est pas encore sur le serveur : l’administrateur doit l’ajouter."
              : "Vous pourrez écrire votre question avec vos mots. L’assistant la comprend, le système calcule la réponse. Il est éteint : aucune question ne sort."}
          </p>
          {!e.active && !e.cle && <p>Sa clé n’est pas encore sur le serveur.</p>}
          {erreur && <Alerte>{erreur}</Alerte>}
          {e.active ? (
            <Bouton onClick={() => void regler(false)}>Éteindre</Bouton>
          ) : e.peutActiver ? (
            <Bouton variante="principal" onClick={() => void regler(true)}>
              Allumer l’assistant
            </Bouton>
          ) : (
            <p className="text-zinc-500">Seul le DG peut l’allumer.</p>
          )}
        </div>
      </Carte>
    );

  return (
    <Carte
      titre="Poser une question"
      actions={
        <span className="flex items-center gap-3 text-[11px] text-zinc-400">
          {e.envoyees} sur {e.limite} aujourd’hui
          <button type="button" className="hover:underline" onClick={() => void regler(false)}>
            éteindre
          </button>
        </span>
      }
    >
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(x) => {
          x.preventDefault();
          void demander();
        }}
      >
        <Saisie className="w-full flex-1" maxLength={300} value={texte} onChange={(x) => setTexte(x.target.value)} placeholder="Combien de départs à la retraite dans le Pool en 2027 ?" aria-label="Votre question" />
        <Bouton type="submit" variante="principal" chargement={encours} disabled={texte.trim().length < 5}>
          <Send /> Demander
        </Bouton>
      </form>
      {erreur && (
        <div className="mt-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {derniere?.r.statut === "PAS_COMPRISE" && (
        <div className="mt-3 rounded-2xl bg-or-50 px-4 py-3 text-[13px] text-or-800 ring-1 ring-or-200">
          <p>{derniere.r.message}</p>
          {derniere.r.lien && (
            <Link href={derniere.r.lien.href} className="mt-2 inline-flex items-center gap-1 font-medium text-marque-700 hover:underline">
              {derniere.r.lien.libelle} <ArrowRight className="size-3.5" />
            </Link>
          )}
          {!!derniere.r.proches?.length && (
            <ul className="mt-2 space-y-1">
              {derniere.r.proches.map((p) => (
                <li key={p.texte}>
                  <Link href={`/assistant${qs({ calcul: p.calcul, ...p.valeurs })}`} className="font-medium text-marque-700 hover:underline">
                    {p.texte}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {derniere && (
        <p className="mt-3 flex items-start gap-1.5 text-[11px] text-zinc-500">
          <ShieldCheck className="mt-px size-3.5 shrink-0 text-marque-500" />
          <span>{derniere.r.envoye ? <>Envoyé à l’IA : « {derniere.r.envoye} »</> : "Rien n’a été envoyé à l’IA."} {derniere.r.statut === "COMPRISE" && "Vérifiez « Ce qui est compté » ci-dessous."}</span>
        </p>
      )}
    </Carte>
  );
}
