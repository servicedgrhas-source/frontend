"use client";

import { ArrowRight, Building2, Clock, Mail, MapPin, Phone, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ACompleter, EnTetePage, TitreSection } from "@/components/portail";
import { CONTENU, CONTENU_VIDE } from "@/lib/portail-contenu";
import { appelPublic, useContenuPortail, type ReferencesPortail } from "@/lib/portail";

/** Contacts : le siège de la DGRHAS et les directions départementales (tirées de l'organigramme). */
export default function PageContact() {
  const [refs, setRefs] = useState<ReferencesPortail | null>(null);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    appelPublic<ReferencesPortail>("/references")
      .then(setRefs)
      .catch(() => setErreur(true));
  }, []);

  const directions = useMemo(() => {
    if (!refs) return null;
    const dep = new Map(refs.departements.map((d) => [d.id, d.nom]));
    return refs.structures
      .filter((s) => s.type === "DDEPPSA")
      .map((s) => ({ ...s, departement: s.departementId ? (dep.get(s.departementId) ?? "") : "" }))
      .sort((a, b) => a.departement.localeCompare(b.departement, "fr"));
  }, [refs]);

  const saisi = useContenuPortail();
  const c = (saisi ?? CONTENU_VIDE).contact;
  const lignes = [
    { Icone: MapPin, titre: "Adresse", valeur: c.adresse, quoi: "adresse du siège" },
    { Icone: Mail, titre: "Boîte postale", valeur: c.boitePostale, quoi: "boîte postale" },
    { Icone: Phone, titre: "Téléphone", valeur: c.telephone, quoi: "numéro" },
    { Icone: Mail, titre: "Courriel", valeur: c.courriel, quoi: "adresse électronique" },
    { Icone: Clock, titre: "Horaires d’accueil", valeur: c.horaires, quoi: "jours et heures" },
  ];

  return (
    <>
      <EnTetePage titre="Contact" chapeau="Le siège de la DGRHAS et les directions départementales du ministère." />
      <div className="mx-auto max-w-6xl space-y-16 px-4 py-10 sm:px-6 sm:py-14">
        <section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div className="rounded-3xl border border-zinc-200 p-6 sm:p-8">
            <h2 className="text-[20px] font-bold">{CONTENU.direction}</h2>
            <p className="mt-1 text-[14px] text-zinc-500">Siège · {CONTENU.sigle}</p>
            <dl className="mt-6 space-y-4">
              {lignes.map((l) => (
                <div key={l.titre} className="flex gap-3">
                  <l.Icone className="mt-0.5 size-5 shrink-0 text-marque-600" />
                  <div>
                    <dt className="text-[13px] font-semibold text-zinc-500">{l.titre}</dt>
                    <dd className="mt-0.5 text-[15px] font-semibold break-words">{l.valeur ?? <ACompleter quoi={l.quoi} />}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-col gap-4">
            <div className="rounded-3xl bg-nuit p-6 text-white sm:p-8">
              <Search className="size-6 text-or-300" />
              <h2 className="mt-3 text-[18px] font-bold">Une demande en cours ?</h2>
              <p className="mt-1 text-[14px] leading-relaxed text-white/75">Son numéro et son code suffisent pour savoir où elle en est, sans vous déplacer.</p>
              <Link href="/portail/suivi" className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[14px] font-semibold text-encre hover:bg-or-100">
                Suivre ma demande <ArrowRight className="size-4" />
              </Link>
            </div>
            <div className="rounded-3xl bg-fond p-6 text-[14px] leading-relaxed text-zinc-600 sm:p-8">
              <p className="font-semibold text-encre">Avant toute démarche</p>
              <p className="mt-1">Adressez-vous d’abord à votre chef d’établissement : toute demande suit la voie hiérarchique (établissement, inspection, direction départementale, puis DGRHAS ; dans une direction : chef de service, directeur, directeur général, puis DGRHAS).</p>
            </div>
          </div>
        </section>

        <section>
          <TitreSection titre="Directions départementales (DDEPPSA)" intro="Une direction par département, selon l’organigramme du ministère." />
          <div className="mt-6">
            {erreur && <p className="rounded-2xl bg-rouge-50 px-4 py-3 text-[14px] text-rouge-700">Liste indisponible pour le moment. Réessayez plus tard.</p>}
            {!directions && !erreur && <div className="h-48 animate-pulse rounded-2xl bg-zinc-100" aria-hidden />}
            {directions && (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {directions.map((d) => {
                  const a = saisi?.departements.find((x) => x.departement === d.departement) ?? { adresse: null, telephone: null };
                  return (
                    <li key={d.id} className="rounded-2xl border border-zinc-200 p-5">
                      <div className="flex items-start gap-3">
                        <Building2 className="mt-0.5 size-5 shrink-0 text-marque-600" />
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold tracking-wider text-marque-700 uppercase">{d.departement || "Département"}</p>
                          <p className="mt-0.5 text-[15px] leading-snug font-bold">{d.nom}</p>
                        </div>
                      </div>
                      <div className="mt-3 space-y-1.5 border-t border-zinc-100 pt-3 text-[13px] text-zinc-600">
                        <p className="flex gap-2">
                          <MapPin className="mt-0.5 size-3.5 shrink-0 text-zinc-400" /> {a.adresse ?? <ACompleter quoi="adresse" />}
                        </p>
                        <p className="flex gap-2">
                          <Phone className="mt-0.5 size-3.5 shrink-0 text-zinc-400" /> {a.telephone ?? <ACompleter quoi="téléphone" />}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
