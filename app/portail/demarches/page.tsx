"use client";

import { ArrowRight, FileText, Search, Shuffle, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ICONE_FAMILLE as ICONE } from "@/components/portail";
import { FAMILLES, type DefinitionPrestation } from "@/lib/prestations";
import { appelPublic, type ReferencesPortail } from "@/lib/portail";

/** Sans accents ni majuscules : « Congé » se trouve en tapant « conge ». */
const simple = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const ETAPES = [
  { titre: "Écrire la demande", texte: "Écrivez et signez votre demande manuscrite, puis faites-la enregistrer dans le registre de votre établissement." },
  { titre: "La déposer en ligne", texte: "Choisissez votre démarche, remplissez le formulaire et joignez la photo ou le scan de la demande et des pièces." },
  { titre: "Garder numéro et code", texte: "Notez le numéro et le code affichés à la fin : ils servent à suivre votre dossier." },
  { titre: "Suivre et imprimer l’acte", texte: "La demande suit la voie hiérarchique jusqu’à la DGRHAS. Accordée, son acte s’imprime depuis « Suivre ma demande »." },
];

/**
 * « Faire une demande » : toutes les démarches ouvertes, rangées par famille, avec une recherche
 * (« congé », « prime », « attestation »…) qui filtre la liste aussitôt.
 */
export default function Demarches() {
  const [catalogue, setCatalogue] = useState<DefinitionPrestation[] | null>(null);
  const [autres, setAutres] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    // Recherche lancée depuis l'accueil du site (?q=congé)
    const depart = new URLSearchParams(window.location.search).get("q");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (depart) setQ(depart);
    appelPublic<DefinitionPrestation[]>("/prestations/catalogue")
      .then((c) => {
        setCatalogue(c);
        // Famille choisie sur l'accueil (#CONGE) : on y descend une fois la liste affichée
        const ancre = window.location.hash.slice(1);
        if (ancre) requestAnimationFrame(() => document.getElementById(ancre)?.scrollIntoView());
      })
      .catch((e: Error) => setErreur(e.message));
    // Démarches de l'ancien circuit encore ouvertes par le DG (congés…), s'il y en a
    appelPublic<ReferencesPortail>("/references")
      .then((r) => setAutres(r.types.some((t) => !t.mutation)))
      .catch(() => undefined);
  }, []);

  const carte = (href: string, titre: string, texte: string, Icone: typeof FileText, fond: string) => (
    <Link key={href} href={href} className="flex items-center gap-4 rounded-3xl bg-white p-4 shadow-doux ring-1 ring-transparent hover:ring-marque-300 active:scale-[0.99]">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${fond}`}>
        <Icone className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug">{titre}</span>
        <span className="block text-[12px] leading-snug text-zinc-500">{texte}</span>
      </span>
      <ArrowRight className="size-5 shrink-0 text-zinc-300" />
    </Link>
  );

  // Tous les mots tapés doivent se trouver dans le titre, l'explication ou la famille
  const mots = simple(q).split(/\s+/).filter(Boolean);
  const trouve = (...textes: string[]) => mots.every((m) => simple(textes.join(" ")).includes(m));
  const mutationVisible = trouve("Demande de mutation santé sociales rapprochement de conjoints ancienneté permutation");
  const visibles = (catalogue ?? []).filter((p) => trouve(p.libelle, p.pourQui, FAMILLES[p.famille], p.acte));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/portail" className="text-[13px] text-marque-700">
          ← Accueil
        </Link>
        <h1 className="mt-2 text-[26px] font-bold tracking-tight sm:text-[32px]">Faire une demande</h1>
        <p className="mt-1 text-[14px] text-zinc-600">Choisissez votre démarche. Vous devez être enregistré(e) dans la base du personnel du ministère.</p>
      </div>
      {/* Mode d'emploi (ex-accueil, DG 14/12/2026) : de l'établissement jusqu'à l'acte */}
      <details className="rounded-3xl bg-white p-4 shadow-doux">
        <summary className="cursor-pointer text-[14px] font-semibold text-marque-700">Comment faire une demande : 4 étapes</summary>
        <ol className="mt-3 grid gap-3 sm:grid-cols-2">
          {ETAPES.map((e, i) => (
            <li key={e.titre} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-marque-600 text-[13px] font-bold text-white">{i + 1}</span>
              <span>
                <span className="block text-[14px] font-semibold">{e.titre}</span>
                <span className="block text-[13px] leading-relaxed text-zinc-600">{e.texte}</span>
              </span>
            </li>
          ))}
        </ol>
      </details>
      {erreur && <div className="rounded-2xl bg-rouge-100 px-4 py-3 text-[14px] text-rouge-600">{erreur}</div>}

      <label className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-zinc-400" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher : congé, prime, attestation…"
          aria-label="Chercher une démarche"
          className="w-full rounded-2xl border border-zinc-200 bg-white py-3 pr-11 pl-12 text-[16px] outline-none focus:border-marque-300 focus:ring-4 focus:ring-marque-100"
        />
        {q && (
          <button type="button" aria-label="Effacer la recherche" onClick={() => setQ("")} className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-zinc-400 hover:bg-zinc-100">
            <X className="size-5" />
          </button>
        )}
      </label>
      {catalogue && q && !mutationVisible && !visibles.length && (
        <p className="rounded-2xl bg-white/60 px-4 py-3 text-[14px] text-zinc-600 ring-1 ring-zinc-200">
          Aucune démarche ne correspond à « {q} ». Essayez un autre mot (ex. « congé », « prime », « certificat »), ou effacez la recherche pour tout voir.
        </p>
      )}

      {mutationVisible && (
        <section className="space-y-2">
          <h2 className="text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">Mutations</h2>
          {carte("/portail/mutation", "Demande de mutation", "Raisons de santé, sociales, rapprochement de conjoints, ancienneté, permutation…", Shuffle, "bg-marque-500 text-white")}
        </section>
      )}

      {!catalogue && !erreur && <p className="py-6 text-center text-zinc-400">Chargement…</p>}
      {catalogue &&
        (Object.keys(FAMILLES) as (keyof typeof FAMILLES)[]).map((f) => {
          const liste = visibles.filter((p) => p.famille === f);
          if (!liste.length) return null;
          return (
            <section key={f} id={f} className="scroll-mt-28 space-y-2 lg:scroll-mt-44">
              <h2 className="text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">{FAMILLES[f]}</h2>
              <div className="grid gap-2 md:grid-cols-2">
                {liste.map((p) => carte(`/portail/prestation?type=${p.code}`, p.libelle, p.pourQui, ICONE[p.famille], "bg-or-400 text-encre"))}
              </div>
            </section>
          );
        })}

      {autres && !q && (
        <section className="space-y-2">
          <h2 className="text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">Autres démarches</h2>
          {carte("/portail/demande", "Congé, autorisation, attestation…", "Les autres démarches ouvertes en ligne", FileText, "bg-nuit text-white")}
        </section>
      )}
    </div>
  );
}
