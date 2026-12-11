"use client";

import { ArrowRight, Building2, Clock, FileCheck2, FilePlus2, Hash, KeyRound, Mail, MapPin, Megaphone, Phone, Printer, Search, Shuffle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ACompleter, BlocACompleter, ICONE_FAMILLE, TitreSection, dateLongue } from "@/components/portail";
import { CONTENU, CONTENU_VIDE, imageActualite } from "@/lib/portail-contenu";
import { FAMILLES, type DefinitionPrestation } from "@/lib/prestations";
import { appelPublic, useContenuPortail } from "@/lib/portail";
import { Apparitions } from "@/components/portail-animations";

const CHAMP = "w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-[16px] text-encre outline-none placeholder:text-zinc-400 focus:border-marque-500 focus:ring-4 focus:ring-marque-100";

const ETAPES = [
  { Icone: FilePlus2, titre: "Écrire la demande", texte: "Écrivez et signez votre demande manuscrite, puis faites-la enregistrer dans le registre de votre établissement." },
  { Icone: FileCheck2, titre: "La déposer en ligne", texte: "Choisissez votre démarche, remplissez le formulaire et joignez la photo ou le scan de la demande et des pièces." },
  { Icone: KeyRound, titre: "Garder numéro et code", texte: "Notez le numéro et le code affichés à la fin : ils servent à suivre votre dossier." },
  { Icone: Printer, titre: "Suivre et imprimer l’acte", texte: "La demande suit la voie hiérarchique jusqu’à la DGRHAS. Accordée, son acte s’imprime depuis « Suivre ma demande »." },
];

/** Accueil du site public de la DGRHAS. */
export default function AccueilPortail() {
  const router = useRouter();
  const [catalogue, setCatalogue] = useState<DefinitionPrestation[] | null>(null);
  const [q, setQ] = useState("");
  const [numero, setNumero] = useState("");
  const [code, setCode] = useState("");

  useEffect(() => {
    appelPublic<DefinitionPrestation[]>("/prestations/catalogue")
      .then(setCatalogue)
      .catch(() => setCatalogue([]));
  }, []);

  // Familles du catalogue, dans l'ordre officiel, avec le nombre de démarches de chacune
  const familles = (Object.keys(FAMILLES) as (keyof typeof FAMILLES)[])
    .map((f) => ({ f, liste: (catalogue ?? []).filter((p) => p.famille === f) }))
    .filter((x) => x.liste.length);
  // La mutation a son propre formulaire, en plus du catalogue
  const nbDemarches = catalogue ? catalogue.length + 1 : null;
  const saisi = useContenuPortail();
  const c = (saisi ?? CONTENU_VIDE).contact;
  const actualites = saisi?.actualites ?? [];

  return (
    <>
      <Apparitions />
      {/* ——— La DGRHAS d'abord : qui elle est, ce qu'elle fait ——— */}
      <section className="relative overflow-hidden border-b border-zinc-200 bg-nuit">
        {/* Le siège de la DGRHAS en fond (photo nettoyée et agrandie le 07/12/2026), assombri pour lire le texte */}
        <div aria-hidden className="pa-parallaxe pointer-events-none absolute inset-0">
          <Image src="/portail/siege-dgrhas.webp" alt="" fill priority sizes="100vw" className="pa-recul object-cover object-[center_35%]" />
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-r from-nuit/85 via-nuit/60 to-nuit/25" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-[1.45fr_1fr] lg:items-center lg:gap-14">
          <div className="pa-entree">
            <p className="text-[13px] font-semibold tracking-wider text-marque-200 uppercase">
              {CONTENU.republique} · {CONTENU.sigleMinistere}
            </p>
            <h1 className="mt-3 text-[30px] leading-[1.12] font-bold tracking-tight text-white sm:text-[44px]">{CONTENU.direction}</h1>
            <figure className="mt-6 max-w-2xl border-l-4 border-marque-400 pl-4 sm:pl-5">
              <blockquote className="text-justify text-[16px] leading-relaxed text-zinc-100 sm:text-[18px]">{`«\u202f${CONTENU.role.texte}\u202f»`}</blockquote>
              <figcaption className="mt-2 text-[12px] text-zinc-300">{CONTENU.role.source}</figcaption>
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

          {/* Accès rapide aux services en ligne */}
          <div className="pa-carte-entree rounded-3xl bg-white p-5 shadow-[0_1px_2px_rgb(16_24_20/0.05),0_20px_40px_-20px_rgb(16_24_20/0.25)] ring-1 ring-zinc-200 sm:p-6">
            <p className="text-[13px] font-semibold tracking-wider text-zinc-500 uppercase">Accès rapide · agents</p>
            <ul className="mt-3 divide-y divide-zinc-100">
              {[
                { href: "/portail/demarches", Icone: FilePlus2, titre: "Faire une demande", texte: nbDemarches ? `${nbDemarches} démarches en ligne` : "Démarches en ligne", fond: "bg-marque-600 text-white" },
                { href: "/portail/suivi", Icone: Search, titre: "Suivre ma demande", texte: "Avec le numéro et le code reçus", fond: "bg-nuit text-white" },
                { href: "/portail/mutation", Icone: Shuffle, titre: "Demande de mutation", texte: "Santé, conjoints, ancienneté, permutation…", fond: "bg-marque-50 text-marque-700" },
              ].map((x) => (
                <li key={x.href}>
                  <Link href={x.href} className="pa-ligne group flex items-center gap-4 py-3.5">
                    <span className={`pa-icone flex size-11 shrink-0 items-center justify-center rounded-2xl ${x.fond}`}>
                      <x.Icone className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-bold group-hover:text-marque-700">{x.titre}</span>
                      <span className="block text-[13px] text-zinc-500">{x.texte}</span>
                    </span>
                    <ArrowRight className="pa-fleche size-5 shrink-0 text-zinc-300 group-hover:text-marque-600" />
                  </Link>
                </li>
              ))}
            </ul>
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

      {/* ——— Organisation ——— */}
      <section className="border-y border-zinc-200 bg-fond/60">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div data-apparait="gauche" className="flex flex-wrap items-end justify-between gap-4">
            <TitreSection
              surtitre="Organisation"
              titre="Ses directions"
              intro="Dirigée et animée par un directeur général, la DGRHAS comprend, outre le secrétariat de direction, quatre directions centrales et les directions départementales (décret n° 2017-517, articles 2 et 3)."
            />
            <Link href="/portail/direction#organisation" className="pa-bouton inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-4 py-2 text-[14px] font-semibold hover:border-marque-500 hover:text-marque-700">
              Services et attributions <ArrowRight className="pa-fleche size-4" />
            </Link>
          </div>
          <ul data-apparait="cascade" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CONTENU.directions.map((d) => {
              const a = CONTENU.attributions[d.sigle];
              return (
                <li key={d.sigle} className="pa-carte rounded-2xl bg-white p-5 ring-1 ring-zinc-200">
                  <p className="text-[12px] font-bold tracking-wider text-marque-700">{d.sigle}</p>
                  <p className="mt-1 text-[16px] leading-snug font-bold">{d.nom}</p>
                  {a && <p className="mt-2 text-[13px] leading-relaxed text-zinc-600">{a.liste.slice(0, 2).join(" ; ")}…</p>}
                </li>
              );
            })}
            <li>
              <Link href="/portail/contact" className="pa-carte pa-carte-sombre group flex h-full flex-col rounded-2xl bg-marque-700 p-5 text-white hover:bg-marque-800">
                <p className="text-[12px] font-bold tracking-wider text-white/70">DDEPPSA</p>
                <p className="mt-1 text-[16px] leading-snug font-bold">Les directions départementales</p>
                <p className="mt-2 flex-1 text-[13px] leading-relaxed text-white/75">Une par département, régies par des textes spécifiques (article 13).</p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-semibold">
                  Voir la liste <ArrowRight className="pa-fleche size-4" />
                </span>
              </Link>
            </li>
          </ul>
        </div>
      </section>

      {/* Pas de chiffres sur le portail (DG, 05/12/2026) : ils restent dans le système */}
      {/* ——— Services en ligne ——— */}
      <section id="services" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-14 lg:scroll-mt-44 sm:px-6 sm:py-20">
        <div data-apparait="" className="flex flex-wrap items-end justify-between gap-4">
          <TitreSection
            surtitre="Services en ligne"
            titre="Vos démarches en ligne"
            intro={`${nbDemarches ? `${nbDemarches} démarches ouvertes` : "Les démarches ouvertes"} aux agents enregistrés dans la base du personnel du ministère. La demande suit ensuite la voie hiérarchique : chef d’établissement, inspection, direction départementale (dans une direction : chef de service, directeur, directeur général), puis la ${CONTENU.sigle}.`}
          />
          <Link href="/portail/demarches" className="pa-bouton inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-4 py-2 text-[14px] font-semibold hover:border-marque-500 hover:text-marque-700">
            Toutes les démarches <ArrowRight className="pa-fleche size-4" />
          </Link>
        </div>
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px] lg:items-start">
          <div data-apparait="gauche" className="min-w-0">
                <form
                  role="search"
                  className="flex max-w-xl flex-col gap-2 sm:flex-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    router.push(q.trim() ? `/portail/demarches?q=${encodeURIComponent(q.trim())}` : "/portail/demarches");
                  }}
                >
                  <label className="relative flex-1">
                    <span className="sr-only">Quelle démarche cherchez-vous ?</span>
                    <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-zinc-400" />
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Congé, attestation, prime, mutation…" className={`${CHAMP} pl-12`} />
                  </label>
                  <button type="submit" className="pa-bouton rounded-xl bg-marque-600 px-6 py-3 text-[15px] font-semibold text-white hover:bg-marque-700">
                    Chercher
                  </button>
                </form>
            <ul data-apparait="cascade" className="mt-5 grid gap-3 sm:grid-cols-2">
              <li>
                <Link href="/portail/mutation" className="pa-carte group flex h-full gap-4 rounded-2xl border border-zinc-200 bg-white p-5 hover:border-marque-400">
                  <span className="pa-icone flex size-11 shrink-0 items-center justify-center rounded-xl bg-marque-600 text-white">
                    <Shuffle className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[16px] font-bold group-hover:text-marque-700">Mutations</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-zinc-500">Santé, raisons sociales, rapprochement de conjoints, ancienneté, permutation</span>
                  </span>
                </Link>
              </li>
              {familles.map(({ f, liste }) => {
                const Icone = ICONE_FAMILLE[f];
                return (
                  <li key={f}>
                    <Link href={`/portail/demarches#${f}`} className="pa-carte group flex h-full gap-4 rounded-2xl border border-zinc-200 bg-white p-5 hover:border-marque-400">
                      <span className="pa-icone flex size-11 shrink-0 items-center justify-center rounded-xl bg-marque-50 text-marque-700">
                        <Icone className="size-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[16px] font-bold group-hover:text-marque-700">{FAMILLES[f]}</span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-zinc-500">
                          {liste.length} démarche{liste.length > 1 ? "s" : ""} · {liste[0].libelle}
                          {liste.length > 1 ? "…" : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
              {!catalogue &&
                Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="h-[92px] animate-pulse rounded-2xl bg-zinc-100" aria-hidden />
                ))}
            </ul>
          </div>

            {/* Suivre sa demande, directement depuis l'accueil */}
            <form
              data-apparait="droite"
              className="rounded-3xl bg-white p-6 lg:sticky lg:top-44 shadow-[0_1px_2px_rgb(16_24_20/0.05),0_20px_40px_-20px_rgb(16_24_20/0.25)] ring-1 ring-zinc-200 sm:p-7"
              onSubmit={(e) => {
                e.preventDefault();
                router.push(`/portail/suivi?numero=${encodeURIComponent(numero.trim())}&code=${encodeURIComponent(code.trim())}`);
              }}
            >
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-nuit text-white">
                  <Search className="size-5" />
                </span>
                <div>
                  <h2 className="text-[18px] font-bold">Suivre ma demande</h2>
                  <p className="text-[13px] text-zinc-500">Avec le numéro et le code reçus à l’envoi</p>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                <label className="block">
                  <span className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-zinc-700">
                    <Hash className="size-3.5" /> Numéro de la demande
                  </span>
                  <input required value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex. 125 ou P-12" className={CHAMP} />
                </label>
                <label className="block">
                  <span className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-zinc-700">
                    <KeyRound className="size-3.5" /> Code de suivi
                  </span>
                  <input required value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" className={CHAMP} />
                </label>
              </div>
              <button type="submit" className="pa-bouton mt-5 w-full rounded-xl bg-nuit px-5 py-3.5 text-[15px] font-semibold text-white hover:bg-black">
                Voir où en est ma demande
              </button>
              <p className="mt-3 text-[12px] leading-relaxed text-zinc-500">Une demande accordée : son acte s’affiche et s’imprime sur la même page.</p>
            </form>
        </div>
      </section>

      {/* ——— Comment faire ——— */}
      <section className="border-y border-zinc-200 bg-fond/60">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div data-apparait="">
            <TitreSection id="comment-faire" surtitre="Mode d’emploi" titre="Comment faire une demande" intro="Quatre étapes, de votre établissement jusqu’à l’acte." />
          </div>
          <div data-apparait="fond" className="mt-8">
            {/* Le fil des quatre étapes se dessine en arrivant à l'écran */}
            <div aria-hidden className="pa-fil mb-5 hidden h-1 rounded-full bg-linear-to-r from-marque-500 via-or-300 to-marque-700 lg:block" />
          <ol data-apparait="cascade" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ETAPES.map((e, i) => (
              <li key={e.titre} className="pa-carte rounded-2xl bg-white p-5 ring-1 ring-zinc-200">
                <div className="flex items-center justify-between">
                  <span className="pa-icone flex size-10 items-center justify-center rounded-full bg-marque-600 text-[16px] font-bold text-white">{i + 1}</span>
                  <e.Icone className="size-5 text-zinc-300" aria-hidden />
                </div>
                <h3 className="mt-4 text-[16px] font-bold">{e.titre}</h3>
                <p className="mt-1 text-[14px] leading-relaxed text-zinc-600">{e.texte}</p>
              </li>
            ))}
          </ol>
          </div>
        </div>
      </section>

      {/* ——— Actualités ——— */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div data-apparait="" className="flex flex-wrap items-end justify-between gap-4">
          <TitreSection surtitre="Actualités" titre="Actualités et communiqués" />
          <Link href="/portail/actualites" className="pa-bouton inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-4 py-2 text-[14px] font-semibold hover:border-marque-500 hover:text-marque-700">
            Toutes les actualités <ArrowRight className="pa-fleche size-4" />
          </Link>
        </div>
        <ul data-apparait="cascade" className="mt-8 grid gap-4 md:grid-cols-3">
          {actualites.length
            ? actualites.slice(0, 3).map((a) => (
                <li key={a.id}>
                  <Link href={`/portail/actualites#${a.id}`} className="pa-carte flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white p-5 hover:border-marque-400">
                    {a.image && (
                      // eslint-disable-next-line @next/next/no-img-element -- image saisie dans le système, servie par l'API
                      <img src={imageActualite(a.image)} alt="" loading="lazy" className="-mx-5 -mt-5 mb-4 aspect-[16/9] w-[calc(100%+2.5rem)] max-w-none bg-zinc-100 object-cover" />
                    )}
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="rounded-full bg-marque-50 px-2.5 py-0.5 font-semibold text-marque-700">{a.type}</span>
                      <span className="text-zinc-500">{dateLongue(a.date)}</span>
                    </div>
                    <h3 className="mt-3 text-[17px] leading-snug font-bold">{a.titre}</h3>
                    <p className="mt-2 line-clamp-4 text-[14px] leading-relaxed text-zinc-600">{a.resume}</p>
                  </Link>
                </li>
              ))
            : (["Communiqué", "Note de service", "Actualité"] as const).map((t) => (
                <li key={t} className="flex flex-col rounded-2xl border border-dashed border-zinc-300 p-5">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-semibold text-zinc-600">{t}</span>
                    <span className="text-zinc-400">Date</span>
                  </div>
                  <Megaphone className="mt-4 size-6 text-zinc-300" aria-hidden />
                  <p className="mt-2 text-[14px] leading-relaxed text-zinc-500">Titre et résumé du texte publié par la direction.</p>
                  <div className="mt-3">
                    <ACompleter />
                  </div>
                </li>
              ))}
        </ul>
      </section>

      {/* ——— Contacts ——— */}
      <section className="border-t border-zinc-200 bg-fond/60">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1fr_1.3fr] lg:items-start">
          <div data-apparait="gauche">
            <TitreSection surtitre="Contact" titre="Nous trouver, nous joindre" intro="Pour une demande déjà envoyée, son numéro et son code suffisent : suivez-la en ligne avant de vous déplacer." />
          </div>
          <div data-apparait="cascade" className="grid gap-3 sm:grid-cols-2">
            {[
              { Icone: MapPin, titre: "Adresse", valeur: c.adresse, quoi: "adresse du siège" },
              { Icone: Phone, titre: "Téléphone", valeur: c.telephone, quoi: "numéro" },
              { Icone: Mail, titre: "Courriel", valeur: c.courriel, quoi: "adresse électronique" },
              { Icone: Clock, titre: "Horaires d’accueil", valeur: c.horaires, quoi: "jours et heures" },
            ].map((x) => (
              <div key={x.titre} className="pa-carte rounded-2xl bg-white p-5 ring-1 ring-zinc-200">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-zinc-500">
                  <x.Icone className="pa-icone size-4 text-marque-600" /> {x.titre}
                </div>
                <div className="mt-2 text-[15px] font-semibold break-words">{x.valeur ?? <ACompleter quoi={x.quoi} />}</div>
              </div>
            ))}
            <Link href="/portail/contact" className="pa-carte flex items-center gap-3 rounded-2xl bg-white p-5 ring-1 ring-zinc-200 hover:ring-marque-400 sm:col-span-2">
              <Building2 className="pa-icone size-5 text-marque-600" />
              <span className="flex-1 text-[15px] font-semibold">Les directions départementales (DDEPPSA)</span>
              <ArrowRight className="pa-fleche size-4 text-zinc-400" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
