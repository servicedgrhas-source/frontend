"use client";

import { ArrowLeft, ArrowRight, FileText, Loader2, Search, Shuffle, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ICONE_FAMILLE } from "@/components/portail";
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

/** Une demande, telle qu'on l'affiche : une carte qui mène à son formulaire. */
interface Demarche {
  href: string;
  titre: string;
  texte: string;
  /** Mots en plus pour la recherche (famille, acte…). */
  mots: string;
}

/** Un type de demande : mutations, affectations, congés… */
interface TypeDemande {
  code: string;
  libelle: string;
  Icone: typeof FileText;
  fond: string;
  demarches: Demarche[];
}

/**
 * « Faire une demande » (DG, 20/12/2026) : d'abord les types de demande ; en touchant un type, ses demandes.
 * La recherche (« congé », « prime », « attestation »…) cherche dans toutes les demandes, quel que soit le type.
 * Chaque carte mène au même formulaire qu'avant : seule la présentation a changé.
 */
export default function Demarches() {
  const [catalogue, setCatalogue] = useState<DefinitionPrestation[] | null>(null);
  // false : la liste des mutations n'a pas pu être lue (la carte d'ensemble la remplace)
  const [refs, setRefs] = useState<ReferencesPortail | null | false>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [q, setQ] = useState("");
  // Type ouvert : il suit l'adresse (#MUTATION, #CONGE…), le bouton « retour » du navigateur ramène aux types
  const [ouvert, setOuvert] = useState<string | null>(null);
  const liste = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Recherche lancée depuis l'accueil du site (?q=congé)
    const depart = new URLSearchParams(window.location.search).get("q");
    const lireAncre = () => setOuvert(decodeURIComponent(window.location.hash.slice(1)) || null);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (depart) setQ(depart);
    lireAncre();
    window.addEventListener("hashchange", lireAncre);
    appelPublic<DefinitionPrestation[]>("/prestations/catalogue")
      .then(setCatalogue)
      .catch((e: Error) => setErreur(e.message));
    // Les demandes de mutation ouvertes, et les démarches de l'ancien circuit encore ouvertes par le DG (congés…)
    appelPublic<ReferencesPortail>("/references")
      .then(setRefs)
      .catch(() => setRefs(false));
    return () => window.removeEventListener("hashchange", lireAncre);
  }, []);

  /** Ouvre un type (ou revient aux types), en gardant l'adresse à jour pour le bouton « retour ». */
  function ouvrir(code: string | null) {
    if (code) window.location.hash = code;
    else history.pushState(null, "", window.location.pathname + window.location.search);
    setOuvert(code);
    requestAnimationFrame(() => liste.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  // Les mutations, une carte par demande, comme les affectations. Toutes mènent au formulaire de mutation.
  const typesMutation = (refs ? refs.types : []).filter((t) => t.mutation);
  const mutations: Demarche[] = typesMutation.length
    ? typesMutation.map((t) => ({
        href: "/portail/mutation",
        titre: t.libelle,
        texte: `${t.decision === "DDEPPSA" ? "Décidée par votre directeur départemental" : "Décidée par la DGRHAS"} · ${t.pieces.length} pièce${t.pieces.length > 1 ? "s" : ""} à joindre`,
        mots: "mutation",
      }))
    : // Liste des mutations pas encore reçue (ou injoignable) : la carte d'ensemble, comme avant
      [
        {
          href: "/portail/mutation",
          titre: "Demande de mutation",
          texte: "Raisons de santé, sociales, rapprochement de conjoints, ancienneté, permutation…",
          mots: "mutation",
        },
      ];

  const types: TypeDemande[] = [
    { code: "MUTATION", libelle: "Mutations", Icone: Shuffle, fond: "bg-marque-500 text-white", demarches: mutations },
    ...(Object.keys(FAMILLES) as (keyof typeof FAMILLES)[]).map((f) => ({
      code: f,
      libelle: FAMILLES[f],
      Icone: ICONE_FAMILLE[f],
      fond: "bg-or-400 text-encre",
      demarches: (catalogue ?? [])
        .filter((p) => p.famille === f)
        .map((p) => ({ href: `/portail/prestation?type=${p.code}`, titre: p.libelle, texte: p.pourQui, mots: `${FAMILLES[f]} ${p.acte}` })),
    })),
    ...((refs ? refs.types : []).some((t) => !t.mutation)
      ? [
          {
            code: "AUTRES",
            libelle: "Autres démarches",
            Icone: FileText,
            fond: "bg-nuit text-white",
            demarches: [{ href: "/portail/demande", titre: "Congé, autorisation, attestation…", texte: "Les autres démarches ouvertes en ligne", mots: "" }],
          },
        ]
      : []),
  ].filter((t) => t.demarches.length);

  // Tous les mots tapés doivent se trouver dans le titre, l'explication ou le type
  const mots = simple(q).split(/\s+/).filter(Boolean);
  const trouve = (t: TypeDemande, d: Demarche) => {
    const texte = simple(`${d.titre} ${d.texte} ${d.mots} ${t.libelle}`);
    return mots.every((m) => texte.includes(m));
  };
  const resultats = types.map((t) => ({ ...t, demarches: t.demarches.filter((d) => trouve(t, d)) })).filter((t) => t.demarches.length);
  const typeOuvert = types.find((t) => t.code === ouvert) ?? null;
  // Les deux listes lues (ou celle des mutations en échec) : sinon « Mutations » changerait sous les yeux
  // Catalogue en échec : les mutations restent proposées, comme avant
  const charge = (catalogue !== null || erreur !== null) && refs !== null;

  const carte = (d: Demarche, t: TypeDemande) => (
    <Link key={`${d.href}|${d.titre}`} href={d.href} className="flex items-center gap-4 rounded-3xl bg-white p-4 shadow-doux ring-1 ring-transparent hover:ring-marque-300 active:scale-[0.99]">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${t.fond}`}>
        <t.Icone className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug font-semibold">{d.titre}</span>
        <span className="block text-[12px] leading-snug text-zinc-500">{d.texte}</span>
      </span>
      <ArrowRight className="size-5 shrink-0 text-zinc-300" />
    </Link>
  );

  return (
    <div className="space-y-5">
      <div>
        <Link href="/portail" className="text-[13px] text-marque-700">
          ← Accueil
        </Link>
        <h1 className="mt-2 text-[26px] font-bold tracking-tight sm:text-[32px]">Faire une demande</h1>
        <p className="mt-1 text-[14px] text-zinc-600">Choisissez le type de votre demande. Vous devez être enregistré(e) dans la base du personnel du ministère.</p>
      </div>

      {erreur &&<div className="rounded-2xl bg-rouge-100 px-4 py-3 text-[14px] text-rouge-600">{erreur}</div>}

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

      <div ref={liste} className="scroll-mt-28 lg:scroll-mt-44">
        {!charge && !erreur && (
          <p className="flex items-center justify-center gap-2 py-8 text-[14px] text-zinc-400">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Chargement des demandes…
          </p>
        )}

        {/* Une recherche : les demandes trouvées, de tous les types */}
        {charge && q && (
          <div className="space-y-5">
            {!resultats.length && (
              <p className="rounded-2xl bg-white/60 px-4 py-3 text-[14px] text-zinc-600 ring-1 ring-zinc-200">
                Aucune démarche ne correspond à « {q} ». Essayez un autre mot (ex. « congé », « prime », « certificat »), ou effacez la recherche pour tout voir.
              </p>
            )}
            {resultats.map((t) => (
              <section key={t.code} className="space-y-2">
                <h2 className="text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">{t.libelle}</h2>
                <div className="grid gap-2 md:grid-cols-2">{t.demarches.map((d) => carte(d, t))}</div>
              </section>
            ))}
          </div>
        )}

        {/* Un type ouvert : ses demandes */}
        {charge && !q && typeOuvert && (
          <section id={typeOuvert.code} className="space-y-3">
            <button type="button" onClick={() => ouvrir(null)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-semibold text-marque-700 ring-1 ring-marque-200 hover:bg-marque-50">
              <ArrowLeft className="size-4" /> Tous les types de demande
            </button>
            <div className="flex items-center gap-3">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${typeOuvert.fond}`}>
                <typeOuvert.Icone className="size-5" />
              </span>
              <h2 className="text-[20px] font-bold tracking-tight">{typeOuvert.libelle}</h2>
              <span className="text-[13px] text-zinc-500">
                {typeOuvert.demarches.length} demande{typeOuvert.demarches.length > 1 ? "s" : ""}
              </span>
            </div>
            <div className="grid gap-2 md:grid-cols-2">{typeOuvert.demarches.map((d) => carte(d, typeOuvert))}</div>
          </section>
        )}

        {/* D'abord, les types de demande */}
        {charge && !q && !typeOuvert && (
          <section className="space-y-2">
            <h2 className="text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">Types de demande</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {types.map((t) => (
                <button
                  key={t.code}
                  type="button"
                  onClick={() => ouvrir(t.code)}
                  className="flex items-start gap-3 rounded-3xl bg-white p-4 text-left shadow-doux ring-1 ring-transparent hover:ring-marque-300 active:scale-[0.99]"
                >
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${t.fond}`}>
                    <t.Icone className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-snug font-semibold">{t.libelle}</span>
                    <span className="block text-[12px] font-semibold text-marque-700">
                      {t.demarches.length} demande{t.demarches.length > 1 ? "s" : ""}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-zinc-500">{t.demarches.map((d) => d.titre).join(" · ")}</span>
                  </span>
                  <ArrowRight className="mt-3 size-5 shrink-0 text-zinc-300" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Mode d'emploi en frise, sous les types (le DG veut voir les types d'abord) : de l'établissement jusqu'à l'acte (20/12/2026) */}
      <section aria-labelledby="etapes" className="rounded-3xl bg-white p-5 shadow-doux">
        <h2 id="etapes" className="text-[14px] font-semibold text-marque-700">
          Comment faire une demande : 4 étapes
        </h2>
        <ol className="mt-4 grid gap-5 sm:grid-cols-4 sm:gap-4">
          {ETAPES.map((e, i) => (
            <li key={e.titre} className="relative flex gap-3 sm:block">
              {/* Trait vers l'étape suivante : vertical sur téléphone, horizontal sur ordinateur */}
              {i < ETAPES.length - 1 && (
                <span aria-hidden className="absolute top-9 -bottom-5 left-[17px] w-0.5 bg-marque-200 sm:top-[17px] sm:bottom-auto sm:left-9 sm:h-0.5 sm:w-[calc(100%-1.25rem)]" />
              )}
              <span className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-marque-600 text-[14px] font-bold text-white ring-4 ring-white">{i + 1}</span>
              <span className="block sm:mt-3">
                <span className="block text-[14px] font-semibold">{e.titre}</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-zinc-600">{e.texte}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
