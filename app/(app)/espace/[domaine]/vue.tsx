"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BlocsRubrique } from "@/components/accueil/blocs-rubriques";
import { GuideEnrolement } from "@/components/enrolement/guide";
import { useSession } from "@/components/session";
import { Alerte, EnTete, Pastille } from "@/components/ui";
import { useApi } from "@/lib/api";
import { ESPACES, lienEspace, POLES, rubriquesVisibles, travailEspace, type Compteurs, type Pole, type Rubrique } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

/** Page d'accueil d'un domaine : ses rubriques, dans l'ordre du travail, avec ce qui attend. */
export function VueEspace() {
  const { profil } = useSession();
  const { domaine } = useParams<{ domaine: string }>();
  const espace = ESPACES.find((e) => e.cle === domaine);
  const pole = POLES.find((x) => x.cle === domaine);
  const { donnees: c } = useApi<Compteurs>("/menu/compteurs");

  if (pole) return <VuePole pole={pole} c={c} />;
  if (!espace) return <Alerte>Cette page n’existe pas.</Alerte>;
  const toutes = rubriquesVisibles(espace, profil);
  // Les rubriques rangées dans une autre (« dans ») : un lien dans la carte de celle-ci, pas une carte
  // à part (sauf si leur rubrique n'est pas ici : menu réglé autrement, ou fermée à ce compte)
  const ici = new Set(toutes.map((r) => r.href));
  const rubriques = toutes.filter((r) => !r.dans || !ici.has(r.dans));
  // (les pages « internes » s'ouvrent depuis leur rubrique, pas d'ici)
  const dedans = (href: string) => toutes.filter((r) => r.dans === href && !r.interne);
  if (!toutes.length) return <Alerte>Ce domaine n’est pas ouvert à votre rôle.</Alerte>;
  const Icone = espace.icone;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <Pastille taille="lg">
          <Icone />
        </Pastille>
        <div className="min-w-0 flex-1">
          <EnTete titre={espace.titre} sousTitre={espace.description} />
        </div>
      </div>

      {espace.circuit && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white px-5 py-3 text-[13px] text-zinc-600 shadow-doux">
          <span className="font-medium text-zinc-400">Le circuit :</span>
          {espace.circuit.split(" → ").map((etape, i, tout) => (
            <span key={etape} className="inline-flex items-center gap-2">
              <span className="rounded-full bg-zinc-100 px-3 py-1 font-medium text-encre">{etape}</span>
              {i < tout.length - 1 && <ArrowRight className="size-3.5 text-zinc-300" />}
            </span>
          ))}
        </div>
      )}

      {espace.cle === "enrolement" && peut.traiter(profil.role) && !profil.compteVide && <GuideEnrolement />}

      {/* Les chiffres de la rubrique, venus du tableau de bord (DG, 01/12/2026) */}
      <BlocsRubrique domaine={espace.cle} />

      {/* Rubriques rangées par groupe (« Chaque mois : payer »…) quand le domaine en a */}
      {[...new Set(rubriques.map((r) => r.groupe ?? ""))].map((groupe) => (
      <div key={groupe || "tout"} className="space-y-3">
      {groupe && <h2 className="pt-2 text-[12px] font-semibold tracking-wider text-zinc-400 uppercase">{groupe}</h2>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rubriques.filter((r) => (r.groupe ?? "") === groupe).map((r, i) => {
          const travail = c && r.compteur ? r.compteur(c) : null;
          const info = c && r.info ? r.info(c) : null;
          const R = r.icone;
          const enfants = dedans(r.href);
          if (enfants.length)
            return <CarteAvecRubriques key={r.href} r={r} enfants={enfants} c={c} />;
          return (
            <Link
              key={r.href}
              href={r.href}
              className="group flex flex-col rounded-3xl bg-white p-6 shadow-doux transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="flex items-start gap-3">
                <Pastille ton={travail?.n ? "jaune" : "gris"}>
                  <R />
                </Pastille>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-zinc-400">{r.groupe ? "Rubrique" : rubriques.length > 1 ? `Étape ${i + 1}` : "Rubrique"}</div>
                  <div className="text-[16px] font-semibold text-encre">{r.libelle}</div>
                </div>
                {!!travail?.n && <span className="rounded-full bg-or-400 px-2.5 py-0.5 text-[13px] font-bold text-zinc-900 tabular-nums">{travail.n}</span>}
              </div>
              <p className="mt-3 flex-1 text-[13px] leading-relaxed text-zinc-500">{r.explication}</p>
              {(travail || info) && (
                <div className="mt-3 space-y-1 text-[12px]">
                  {/* Notes : une pastille par étape du circuit qui attend (06/11/2026) */}
                  {travail?.etapes ? (
                    travail.etapes.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {travail.etapes.map((x) => (
                          <span
                            key={x.texte}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ring-1 ${x.ton === "jaune" ? "bg-or-100 text-or-700 ring-or-400/40" : x.ton === "bleu" ? "bg-sky-50 text-sky-800 ring-sky-200" : "bg-marque-50 text-marque-700 ring-marque-200"}`}
                          >
                            <strong className="tabular-nums">{x.n}</strong> {x.texte}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-zinc-400">Rien en attente</div>
                    )
                  ) : (
                    travail && <div className={travail.n ? "font-medium text-or-700" : "text-zinc-400"}>{travail.n ? travail.texte : "Rien en attente"}</div>
                  )}
                  {info && info.n > 0 && <div className="text-zinc-500">{info.texte}</div>}
                </div>
              )}
              <div className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-marque-700">
                Ouvrir <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
              </div>
            </Link>
          );
        })}
      </div>
      </div>
      ))}
    </div>
  );
}

/**
 * Une rubrique qui en contient d'autres (Recensement : le recensement ouvert, le terrain, les
 * recenseurs, leur suivi, l'import) : la carte s'ouvre sur la rubrique, et chacune des autres a
 * sa ligne dedans, avec ce qu'on y fait.
 */
function CarteAvecRubriques({ r, enfants, c }: { r: Rubrique; enfants: Rubrique[]; c: Compteurs | null }) {
  const travail = c && r.compteur ? r.compteur(c) : null;
  const R = r.icone;
  return (
    <div className="flex flex-col rounded-3xl bg-white p-6 shadow-doux md:col-span-2 xl:col-span-3">
      <Link href={r.href} className="group flex items-start gap-3">
        <Pastille ton={travail?.n ? "jaune" : "gris"}>
          <R />
        </Pastille>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-zinc-400">Rubrique · {enfants.length + 1} pages</div>
          <div className="text-[16px] font-semibold text-encre group-hover:text-marque-700">{r.libelle}</div>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">{r.explication}</p>
          {!!travail?.n && <div className="mt-1 text-[12px] font-medium text-or-700">{travail.texte}</div>}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-marque-700">
          Ouvrir <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
        </span>
      </Link>
      <div className="mt-4 grid gap-2 border-t border-zinc-100 pt-4 sm:grid-cols-2 xl:grid-cols-3">
        {enfants.map((x) => {
          const X = x.icone;
          const t = c && x.compteur ? x.compteur(c) : null;
          return (
            <Link key={x.href} href={x.href} className="group flex items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-marque-50">
              <X className="mt-0.5 size-5 shrink-0 text-zinc-400 group-hover:text-marque-600" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-encre group-hover:text-marque-700">
                  {x.libelle}
                  {!!t?.n && <span className="rounded-full bg-or-400 px-2 py-0.5 text-[11px] font-bold text-zinc-900 tabular-nums">{t.n}</span>}
                </div>
                <p className="line-clamp-2 text-[12px] leading-snug text-zinc-500">{x.explication}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Page d'une grande rubrique (« Personnel ») : une case par domaine, avec ce qu'on y fait et ce
 * qui attend ; on entre dans le domaine pour voir ses rubriques.
 */
function VuePole({ pole, c }: { pole: Pole; c: Compteurs | null }) {
  const { profil } = useSession();
  // Les droits suivent chaque rubrique (comptes des écoles compris) : un domaine sans rubrique permise est caché
  const espaces = pole.espaces
    .map((k) => ESPACES.find((e) => e.cle === k))
    .filter((e): e is NonNullable<typeof e> => !!e && rubriquesVisibles(e, profil).length > 0);
  const Icone = pole.icone;
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <Pastille taille="lg">
          <Icone />
        </Pastille>
        <div className="min-w-0 flex-1">
          <EnTete titre={pole.titre} sousTitre={pole.description} />
        </div>
      </div>
      {/* Cartes comme celles de « Structures et besoins » : grandes, même hauteur, texte entier (14/12/2026) */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {espaces.map((e) => {
          const travail = travailEspace(e, profil, c);
          const n = rubriquesVisibles(e, profil).length;
          const E = e.icone;
          return (
            <Link
              key={e.cle}
              href={lienEspace(e, profil)}
              title={e.description}
              className="group flex flex-col rounded-3xl bg-white p-6 shadow-doux transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
            >
              <div className="flex items-start gap-3">
                <Pastille ton={travail ? "jaune" : "gris"}>
                  <E />
                </Pastille>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-zinc-400">{n > 1 ? `${n} rubriques` : "Rubrique"}</div>
                  <div className="text-[16px] font-semibold text-encre">{e.titre}</div>
                </div>
                {travail > 0 && <span className="rounded-full bg-or-400 px-2.5 py-0.5 text-[13px] font-bold text-zinc-900 tabular-nums">{travail}</span>}
              </div>
              <p className="mt-3 flex-1 text-[13px] leading-relaxed text-zinc-500">{e.resume ?? e.description}</p>
              <div className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-marque-700">
                Ouvrir <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
