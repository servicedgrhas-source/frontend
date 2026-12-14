"use client";

import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { BlocACompleter, TitreSection } from "@/components/portail";
import { CONTENU } from "@/lib/portail-contenu";
import { Apparitions } from "@/components/portail-animations";

/**
 * Accueil du site public de la DGRHAS : la Direction et ses missions, rien de plus (DG, 14/12/2026).
 * Faire une demande, la suivre, les actualités et les contacts sont dans le menu du haut.
 */
export default function AccueilPortail() {
  return (
    <>
      <Apparitions />
      {/* ——— La DGRHAS d'abord : qui elle est, ce qu'elle fait ——— */}
      <section className="relative overflow-hidden border-b border-zinc-200 bg-nuit">
        {/* Le siège de la DGRHAS en fond (photo nettoyée et agrandie le 07/12/2026), assombri pour lire le texte */}
        <div aria-hidden className="pa-parallaxe pointer-events-none absolute inset-0">
          <Image src="/portail/siege-dgrhas.webp" alt="" fill priority sizes="100vw" className="pa-recul object-cover object-[center_35%]" />
        </div>
        {/* Texte lisible sur la photo (DG, 14/12/2026 : les écrits étaient pâles, noyés dans le fond) */}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-r from-nuit/95 via-nuit/80 to-nuit/35" />
        {/* Seulement la Direction et ses missions (DG, 14/12/2026) : à droite, la photo du siège */}
        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
          <div className="pa-entree max-w-2xl">
            <p className="text-[13px] font-semibold tracking-wider text-or-300 uppercase">
              {CONTENU.republique} · {CONTENU.sigleMinistere}
            </p>
            <h1 className="mt-3 text-[30px] leading-[1.12] font-bold tracking-tight text-white sm:text-[44px]">{CONTENU.direction}</h1>
            <figure className="mt-6 max-w-2xl border-l-4 border-marque-400 pl-4 sm:pl-5">
              <blockquote className="text-justify text-[16px] leading-relaxed text-white sm:text-[18px]">{`«\u202f${CONTENU.role.texte}\u202f»`}</blockquote>
              <figcaption className="mt-2 text-[12px] text-zinc-200">{CONTENU.role.source}</figcaption>
            </figure>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/portail/direction" className="pa-bouton inline-flex items-center gap-2 rounded-full bg-marque-600 px-5 py-3 text-[15px] font-semibold text-white hover:bg-marque-700">
                Découvrir la Direction <ArrowRight className="pa-fleche size-4" />
              </Link>
              <a href="#missions" className="pa-bouton inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/10 px-5 py-3 text-[15px] font-semibold text-white backdrop-blur-sm hover:border-white hover:bg-white/20">
                Ses missions
              </a>
            </div>
          </div>

        </div>
      </section>

      {/* ——— Missions ——— */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div data-apparait="">
          <TitreSection id="missions" surtitre="La Direction" titre="Ses missions" intro={`${CONTENU.sourceMissions}. La ${CONTENU.sigle} est chargée, notamment, de :`} />
        </div>
        {CONTENU.missions.length ? (
          <ol data-apparait="cascade" className="mt-6 grid gap-2 sm:mt-8 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
            {CONTENU.missions.map((m, i) => (
              <li key={m} className="pa-carte flex gap-4 rounded-2xl border border-zinc-200 bg-white p-4 hover:border-marque-300 sm:p-5">
                <span className="pa-numero text-[22px] leading-none font-bold text-marque-600 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-[15px] leading-relaxed text-zinc-700">{m}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="mt-8">
            <BlocACompleter titre="Liste des missions" attendu="Les missions de la DGRHAS, recopiées du décret n° 2017-517 ; une par ligne." />
          </div>
        )}
      </section>

      {/* L'accueil s'arrête aux missions (DG, 14/12/2026) : la Direction, les démarches, le suivi, les
          actualités et les contacts ont chacun leur page dans le menu du haut, sans répétition ici */}
    </>
  );
}
