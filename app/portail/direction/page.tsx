"use client";

import { ArrowRight, Building2, FileText, Network } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ACompleter, BlocACompleter, EnTetePage, TitreSection } from "@/components/portail";
import { CONTENU } from "@/lib/portail-contenu";
import { appelPublic, useContenuPortail } from "@/lib/portail";

interface Structure {
  id: number;
  type: string;
  sigle: string;
  nom: string;
  parentId: number | null;
}

const SOMMAIRE = [
  { id: "presentation", libelle: "Présentation" },
  { id: "mot", libelle: "Mot du directeur général" },
  { id: "missions", libelle: "Missions" },
  { id: "organisation", libelle: "Organisation" },
  { id: "textes", libelle: "Textes de référence" },
];

/** « La Direction » : présentation, missions, organisation (tirée de l'organigramme du système) et textes. */
export default function PageDirection() {
  const [structures, setStructures] = useState<Structure[] | null>(null);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    appelPublic<Structure[]>("/organisation")
      .then(setStructures)
      .catch(() => setErreur(true));
  }, []);

  // La DGRHAS dans l'organigramme, ses directions et leurs services (sans noms de personnes)
  const organisation = useMemo(() => {
    if (!structures) return null;
    const dg = structures.find((s) => s.type === "DGRHAS");
    if (!dg) return [];
    const enfants = (id: number) => structures.filter((s) => s.parentId === id);
    // Bureaux : comptés sous chaque service, sans les détailler
    const bureaux = (id: number): number => enfants(id).reduce((n, b) => n + 1 + bureaux(b.id), 0);
    return enfants(dg.id).map((d) => ({ d, services: enfants(d.id).map((s) => ({ ...s, bureaux: bureaux(s.id) })) }));
  }, [structures]);

  const saisi = useContenuPortail();
  const mot = saisi?.motDuDirecteur ?? { nom: null, titre: null, texte: [] };
  const presentation = saisi?.presentation ?? [];

  return (
    <>
      <EnTetePage titre="La Direction" chapeau={`${CONTENU.direction} (${CONTENU.sigle}), au sein du ${CONTENU.ministere}.`} />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[220px_1fr] lg:gap-14">
        <nav aria-label="Sommaire" className="lg:sticky lg:top-44 lg:self-start">
          <p className="text-[12px] font-semibold tracking-wider text-zinc-500 uppercase">Sur cette page</p>
          <ul className="mt-3 flex flex-wrap gap-2 lg:flex-col lg:gap-0 lg:border-l lg:border-zinc-200">
            {SOMMAIRE.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="block rounded-full bg-fond px-3 py-1.5 text-[13px] font-medium text-zinc-700 hover:text-marque-700 lg:-ml-px lg:rounded-none lg:border-l-2 lg:border-transparent lg:bg-transparent lg:px-4 lg:py-2 lg:text-[14px] lg:hover:border-marque-500">
                  {s.libelle}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-16">
          <section>
            <TitreSection id="presentation" titre="Présentation" />
            <figure className="mt-5 border-l-4 border-marque-500 pl-5">
              <blockquote className="text-justify text-[17px] leading-relaxed text-encre">{`«\u202f${CONTENU.role.texte}\u202f»`}</blockquote>
              <figcaption className="mt-2 text-[13px] text-zinc-500">{CONTENU.role.source}</figcaption>
            </figure>
            <p className="mt-4 text-[15px] leading-relaxed text-zinc-700">
              Elle est dirigée et animée par un directeur général et comprend, outre le secrétariat de direction, quatre directions centrales et les directions
              départementales (décret n° 2017-517, articles 2 et 3).
            </p>
            <div className="mt-4 space-y-4 text-[16px] leading-relaxed text-zinc-700">
              {presentation.length ? (
                presentation.map((p) => <p key={p}>{p}</p>)
              ) : (
                <BlocACompleter titre="Présentation de la direction par elle-même" attendu="Son action auprès des agents et des établissements, son siège, ses priorités." />
              )}
            </div>
          </section>

          <section>
            <TitreSection id="mot" titre="Mot du directeur général" />
            <figure className="mt-5 rounded-3xl bg-fond p-6 sm:p-8">
              {mot.texte.length ? (
                <blockquote className="space-y-3 text-[16px] leading-relaxed text-zinc-700">
                  {mot.texte.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </blockquote>
              ) : (
                <p className="text-[15px] leading-relaxed text-zinc-600">Le message du directeur général aux agents et aux usagers du site.</p>
              )}
              <figcaption className="mt-5 flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-4 text-[14px]">
                {mot.nom ? <span className="font-bold">{mot.nom}</span> : <ACompleter quoi="nom" />}
                {mot.titre ? <span className="text-zinc-500">{mot.titre}</span> : <ACompleter quoi="titre exact" />}
                {!mot.texte.length && <ACompleter quoi="texte du message" />}
              </figcaption>
            </figure>
          </section>

          <section>
            <TitreSection id="missions" titre="Missions" intro={`${CONTENU.sourceMissions}. La DGRHAS est chargée, notamment, de :`} />
            {CONTENU.missions.length ? (
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {CONTENU.missions.map((m) => (
                  <li key={m} className="flex gap-3 rounded-2xl border border-zinc-200 p-4 text-[15px] leading-relaxed">
                    <span className="mt-2 size-2 shrink-0 rounded-full bg-marque-500" />
                    {m}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-5">
                <BlocACompleter titre="Liste des missions" attendu="Les missions de la DGRHAS, recopiées du décret n° 2017-517 ; une par ligne." />
              </div>
            )}
          </section>

          <section>
            <TitreSection id="organisation" titre="Organisation" intro="Les directions et services de la DGRHAS, tels qu’ils figurent dans l’organigramme du ministère." />
            <div className="mt-5">
              {erreur && <p className="rounded-2xl bg-rouge-50 px-4 py-3 text-[14px] text-rouge-700">Organisation indisponible pour le moment. Réessayez plus tard.</p>}
              {!organisation && !erreur && <div className="h-40 animate-pulse rounded-2xl bg-zinc-100" aria-hidden />}
              {organisation && !organisation.length && <BlocACompleter titre="Organigramme de la DGRHAS" attendu="Les directions et services de la DGRHAS." />}
              {organisation && organisation.length > 0 && (
                <ul className="grid gap-3 md:grid-cols-2">
                  {organisation.map(({ d, services }) => (
                    <li key={d.id} className="rounded-2xl border border-zinc-200 p-5">
                      <div className="flex gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-marque-50 text-marque-700">
                          {services.length ? <Network className="size-5" /> : <Building2 className="size-5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[15px] leading-snug font-bold">{d.nom}</p>
                          {d.sigle && d.sigle !== d.nom && <p className="text-[12px] font-semibold text-zinc-500">{d.sigle}</p>}
                        </div>
                      </div>
                      {services.length > 0 && (
                        <ul className="mt-3 space-y-1.5 border-t border-zinc-100 pt-3">
                          {services.map((s) => (
                            <li key={s.id} className="flex gap-2 text-[13px] leading-snug text-zinc-600">
                              <span className="mt-1.5 size-1 shrink-0 rounded-full bg-zinc-400" />
                              <span>
                                {s.nom}
                                {s.bureaux > 0 && <span className="text-zinc-400"> · {s.bureaux} bureau{s.bureaux > 1 ? "x" : ""}</span>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {CONTENU.attributions[d.sigle] && (
                        <details className="group mt-3 border-t border-zinc-100 pt-3">
                          <summary className="cursor-pointer text-[13px] font-semibold text-marque-700 select-none">
                            Ses attributions <span className="font-normal text-zinc-400">(décret n° 2017-517, {CONTENU.attributions[d.sigle].article})</span>
                          </summary>
                          <ul className="mt-2 space-y-1.5">
                            {CONTENU.attributions[d.sigle].liste.map((a) => (
                              <li key={a} className="flex gap-2 text-[13px] leading-snug text-zinc-700">
                                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-marque-500" />
                                {a}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section>
            <TitreSection id="textes" titre="Textes de référence" intro="Publiés au Journal officiel de la République du Congo." />
            <ul className="mt-5 divide-y divide-zinc-200 rounded-2xl border border-zinc-200">
              {CONTENU.textes.map((t) => (
                <li key={t.reference} className="flex gap-4 p-4 sm:p-5">
                  <FileText className="mt-0.5 size-5 shrink-0 text-marque-600" />
                  <div>
                    <p className="text-[15px] font-bold">{t.reference}</p>
                    <p className="mt-0.5 text-[14px] leading-relaxed text-zinc-600">{t.objet}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <Link href="/portail/demarches" className="flex items-center gap-4 rounded-3xl bg-marque-700 p-6 text-white hover:bg-marque-800">
            <span className="flex-1">
              <span className="block text-[18px] font-bold">Faire une démarche en ligne</span>
              <span className="block text-[14px] text-white/75">Mutation, affectation, congé, attestation, prime…</span>
            </span>
            <ArrowRight className="size-6" />
          </Link>
        </div>
      </div>
    </>
  );
}
