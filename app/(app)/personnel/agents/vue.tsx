"use client";

import { ArrowRight, Download, FileUp, Loader2, Plus, Printer, Search, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Pagination } from "@/components/pagination";
import { ouCorriger, type AnomalieFiche } from "@/components/recensement/anomalies";
import { libelleStatut, peutRecenser, Taux, useConfigRecensement, type Manques } from "@/components/recensement/commun";
import { CorrectionNouvelleDeppsa } from "@/components/recensement/nouvelle-deppsa";
import { MemesPersonnesEnSerie } from "@/components/recensement/memes-personnes-serie";
import { FichesAValider } from "@/components/rattachement";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, Liste, Saisie, Tableau, Vide, cx } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { A_LA_DISPOSITION, libelleRattachement } from "@/lib/structures";
import { CHOIX_CRITERES, CRITERES_LISTE, libelleCritere, type CritereListe } from "@/lib/criteres-agents";

interface Ligne {
  id: number;
  numeroFiche: string;
  statut: string;
  nomComplet: string;
  dateNaissance: string | null;
  matricule: string | null;
  telephone: string | null;
  departementId: number | null;
  structureNom: string | null;
  lieuService: string | null;
  /** Fonction (directeur, enseignant…) : juste après le lieu de service (DG, 01/12/2026). */
  fonction: string | null;
  /** Volontaires et communautaires : la bourse qui les paie, ou NON_PAYE. */
  bourse?: string | null;
  genre: string | null;
  lieuNaissance: string | null;
  taux: number;
  complet: boolean;
  manques: Manques;
  contentieux: string | null;
  /** Fiches présentant des anomalies : ses problèmes (mode « anomalies »). */
  anomalies?: AnomalieFiche[];
}

const dateFr = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

/** Le filtre « bourse » (tableau de bord, DG 02/12/2026). */
const LIBELLES_BOURSE: Record<string, string> = {
  VOLONTAIRE: "payés par la bourse des volontaires",
  COMMUNAUTAIRE: "payés par la bourse des communautaires",
  PAYE: "payés en bourse",
  NON_PAYE: "non payés en bourse",
  CONTROLES: "agents contrôlés (sans les volontaires et communautaires non payés en bourse)",
};

/** Base du personnel, par ordre alphabétique : recherche, filtres (ce qui manque, contrôles), accès aux fiches, export et bottin. */
export function VueAgents() {
  const { profil, refs } = useSession();
  const config = useConfigRecensement();
  const params = useSearchParams();
  const router = useRouter();
  const [recherche, setRecherche] = useState(params.get("recherche") ?? "");
  const f = {
    recherche: params.get("recherche") ?? "",
    statut: params.get("statut") ?? "",
    departement: params.get("departement") ?? "",
    structures: params.get("structures") ?? "",
    complet: params.get("complet") ?? "",
    manque: params.get("manque") ?? "",
    controle: params.get("controle") ?? "",
    anomalies: params.get("anomalies") ?? "",
    effectif: params.get("effectif") ?? "",
    rattachement: params.get("rattachement") ?? "",
    bourse: params.get("bourse") ?? "",
    ...(Object.fromEntries(CRITERES_LISTE.map((k) => [k, params.get(k) ?? ""])) as Record<CritereListe, string>),
    // Liste ouverte depuis « Questions et chiffres » : seulement les fiches admises, celles qui sont comptées
    admis: params.get("admis") ?? "",
    page: Number(params.get("page") ?? 1),
  };
  const liste = useApi<{ total: number; page: number; parPage: number; lignes: Ligne[]; parAnomalie?: { code: string; libelle: string; n: number }[] }>(`/recensement/agents${qs(f)}`);
  const criteres = CRITERES_LISTE.filter((k) => f[k]);
  const [plus, setPlus] = useState(false);
  // Mode « fiches présentant des anomalies » : tous les problèmes, ou un seul (filtre « controle »)
  const enAnomalies = !!f.anomalies || !!f.controle;
  const tableau = useApi<{ controles: { code: string; libelle: string; n: number }[] }>("/recensement/tableau");
  // Une catégorie du centre de contrôle des effectifs (tableau de bord du personnel)
  const effectifs = useApi<{ groupes: { lignes: { code: string; libelle: string; explication: string }[] }[]; aCorriger?: { code: string; libelle: string; explication: string }[] }>(f.effectif ? "/recensement/tableau/effectifs" : null);
  const filtreEffectif = [...(effectifs.donnees?.groupes.flatMap((g) => g.lignes) ?? []), ...(effectifs.donnees?.aCorriger ?? [])].find((x) => x.code === f.effectif);
  const c = config.donnees?.configuration;
  // Recherche pendant la frappe (DG, 11/12/2026) : plus besoin de « Entrée » ; on voit qu'elle travaille
  const enAttente = recherche.trim() !== f.recherche.trim();
  const cherche = enAttente || liste.chargement;
  useEffect(() => {
    if (!enAttente) return;
    const x = setTimeout(() => router.replace(`/personnel/agents${qs({ ...f, page: 1, recherche: recherche.trim() })}`), 350);
    return () => clearTimeout(x);
    // f est relu de l'adresse à chaque rendu : seul ce qui est tapé relance le délai
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recherche, enAttente]);
  if (!peutRecenser(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS, aux DDEPPSA et aux chefs d’établissement.</Alerte>;

  const aller = (p: Partial<typeof f>) => router.replace(`/personnel/agents${qs({ ...f, page: 1, ...p })}`);
  const filtreManque = f.manque.startsWith("piece:") ? c?.pieces.find((x) => `piece:${x.code}` === f.manque)?.libelle : c?.champs.find((x) => x.code === f.manque)?.libelle;
  const filtreControle = tableau.donnees?.controles.find((x) => x.code === f.controle)?.libelle;
  const pages = liste.donnees ? Math.max(1, Math.ceil(liste.donnees.total / liste.donnees.parPage)) : 1;
  const nomDep = (id: number | null) => refs.departements.find((d) => d.id === id)?.nom ?? "—";

  return (
    <div className="space-y-6">
      <EnTete
        titre="Base du personnel"
        sousTitre={
          profil.role === "STRUCTURE"
            ? "Les agents de votre établissement : créez leur fiche, corrigez-la, déposez leurs pièces, ou importez-les depuis le modèle Excel."
            : "Une seule fiche par personne : fonctionnaires, contractuels, volontaires (venus du registre de l’enrôlement) et communautaires, avec leurs pièces. Cliquez sur un nom pour ouvrir la fiche."
        }
        actions={
          <>
            <Bouton variante={enAnomalies ? "sombre" : "secondaire"} onClick={() => aller(enAnomalies ? { anomalies: "", controle: "" } : { anomalies: "1", controle: "" })} title="Les fiches qui ont un problème (doublon, matricule commun, valeur fausse, incohérence…), et où le corriger">
              <TriangleAlert /> {enAnomalies ? "Toutes les fiches" : "Afficher les fiches présentant des anomalies"}
            </Bouton>
            <Bouton onClick={() => api.telecharger(`/recensement/export${qs(f)}`, "Base du personnel.xlsx")}>
              <Download /> Exporter en Excel
            </Bouton>
            <Bouton onClick={() => window.open(`/impression/bottin${qs({ ...f, page: undefined })}`, "_blank")} title="Liste imprimable (en-tête, pages numérotées, signature), avec les filtres choisis">
              <Printer /> Imprimer le bottin
            </Bouton>
            <Link href="/personnel/import">
              <Bouton>
                <FileUp /> Importer
              </Bouton>
            </Link>
            <Link href="/personnel/agents/nouveau">
              <Bouton variante="principal">
                <Plus /> Nouvelle fiche
              </Bouton>
            </Link>
          </>
        }
      />
      {profil.role !== "STRUCTURE" && profil.role !== "DDEPPSA" && <BandeauFichesCreees />}

      <Carte>
        <form
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-6"
          onSubmit={(e) => {
            e.preventDefault();
            aller({ recherche });
          }}
        >
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
            <Saisie
              placeholder="Nom, n° de fiche, matricule, téléphone, lieu de service…"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              className="pr-10 pl-10"
              aria-busy={cherche}
            />
            {cherche ? (
              <Loader2 className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-marque-600" aria-label="Recherche en cours" />
            ) : (
              recherche && (
                <button type="button" title="Effacer la recherche" className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600" onClick={() => setRecherche("")}>
                  <X className="size-3.5" />
                </button>
              )
            )}
          </div>
          {/* « Agents salariés » : l'accolade du tableau de bord (fonctionnaires et contractuels, 20/12/2026) */}
          <Liste
            value={f.statut}
            onChange={(e) => aller({ statut: e.target.value })}
            vide="Tous les types d’agent"
            options={[
              ...(c?.statuts ?? []).map((s) => ({ valeur: s.code, libelle: s.libelle })),
              { valeur: "FONCTIONNAIRE,CONTRACTUEL", libelle: "Agents salariés (fonctionnaires et contractuels)" },
            ]}
          />
          {profil.role !== "DDEPPSA" && profil.role !== "STRUCTURE" ? (
            <Liste value={f.departement} onChange={(e) => aller({ departement: e.target.value })} vide="Tous les départements" options={refs.departements.map((d) => ({ valeur: d.id, libelle: d.nom }))} />
          ) : (
            <span />
          )}
          {/* Administration centrale ou départementale (DDEPPSA, services départementaux, inspections, écoles) : DG, 12/12/2026 */}
          {profil.role !== "DDEPPSA" && profil.role !== "STRUCTURE" && (
            <Liste
              value={f.structures}
              onChange={(e) => aller({ structures: e.target.value })}
              vide="Tous les agents"
              options={[
                { valeur: "CENTRALE", libelle: "Administration centrale" },
                { valeur: "DEPARTEMENTALE", libelle: "Administration départementale" },
              ]}
            />
          )}
          <Liste
            value={f.complet}
            onChange={(e) => aller({ complet: e.target.value })}
            vide="Complètes et incomplètes"
            options={[
              { valeur: "non", libelle: "À compléter" },
              { valeur: "oui", libelle: "Complètes" },
            ]}
          />
        </form>
        {(recherche.trim() || f.recherche) && (
          <p className="mt-2 text-[12px]" aria-live="polite">
            {cherche ? (
              <span className="text-marque-700">Recherche de « {recherche.trim()} »…</span>
            ) : liste.donnees && liste.donnees.total > 0 ? (
              <span className="text-zinc-600">
                <strong className="text-encre">{liste.donnees.total.toLocaleString("fr-FR")}</strong> agent(s) pour « {f.recherche} »
                {f.statut || f.departement || f.structures || f.complet || criteres.length ? ", avec les filtres choisis" : ""}.
              </span>
            ) : (
              liste.donnees && (
                <span className="text-or-700">
                  Aucun agent pour « {f.recherche} »{f.statut || f.departement || f.structures || f.complet || criteres.length ? " avec les filtres choisis (essayez sans eux)" : ""}. Vérifiez l’orthographe ou cherchez par
                  matricule, n° de fiche ou téléphone.
                </span>
              )
            )}
          </p>
        )}
        {plus ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <Liste value={f.genre} onChange={(e) => aller({ genre: e.target.value })} vide="Hommes et femmes" options={CHOIX_CRITERES.genre} />
            <Liste value={f.categorie} onChange={(e) => aller({ categorie: e.target.value })} vide="Toutes les catégories" options={CHOIX_CRITERES.categorie} />
            {/* Ceux qui n'ont plus de poste et attendent une affectation se retrouvent ici (28/12/2026) */}
            <Liste
              value={f.rattachement === A_LA_DISPOSITION ? A_LA_DISPOSITION : f.lieu}
              onChange={(e) => {
                const attend = e.target.value === A_LA_DISPOSITION;
                aller({ lieu: attend ? "" : e.target.value, rattachement: attend ? A_LA_DISPOSITION : f.rattachement === A_LA_DISPOSITION ? "" : f.rattachement });
              }}
              vide="Tous les lieux de service"
              options={[...CHOIX_CRITERES.lieu, { valeur: A_LA_DISPOSITION, libelle: "À la disposition, attend une affectation" }]}
            />
            <Liste value={f.cycle} onChange={(e) => aller({ cycle: e.target.value })} vide="Tous les cycles" options={CHOIX_CRITERES.cycle} />
            <Liste value={f.matricule} onChange={(e) => aller({ matricule: e.target.value })} vide="Avec ou sans matricule" options={CHOIX_CRITERES.matricule} />
            <Liste value={f.typePersonnel} onChange={(e) => aller({ typePersonnel: e.target.value })} vide="Tous les types de personnel" options={CHOIX_CRITERES.typePersonnel} />
          </div>
        ) : (
          <button type="button" className="mt-3 text-[12px] font-medium text-marque-700 hover:underline" onClick={() => setPlus(true)}>
            Plus de filtres (genre, catégorie, lieu, cycle, matricule, type de personnel)
          </button>
        )}
        {(!!criteres.length || !!f.admis) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-zinc-500">Critères :</span>
            {criteres.map((k) => (
              <span key={k} className="inline-flex items-center gap-2 rounded-full bg-or-100 px-3 py-1 font-medium text-or-700">
                {libelleCritere(k, f[k])}
                <button type="button" className="text-or-700 hover:underline" onClick={() => aller({ [k]: "" } as Partial<typeof f>)}>
                  retirer
                </button>
              </span>
            ))}
            {f.admis && <span className="text-zinc-500">fiches admises seulement</span>}
          </div>
        )}
        {enAnomalies && liste.donnees?.parAnomalie && (
          <div className="mt-4 rounded-2xl bg-or-50 p-3 ring-1 ring-or-200">
            <div className="mb-2 text-[13px] font-semibold text-or-800">Fiches présentant des anomalies : choisissez un problème, puis « Corriger » sur chaque fiche</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => aller({ anomalies: "1", controle: "" })} className={cx("rounded-full px-3 py-1 text-[12px] ring-1", !f.controle ? "bg-nuit text-white ring-nuit" : "bg-white ring-zinc-200 hover:bg-zinc-50")}>
                Tous les problèmes
              </button>
              {liste.donnees.parAnomalie.map((x) => (
                <button
                  key={x.code}
                  type="button"
                  onClick={() => aller({ anomalies: "1", controle: x.code })}
                  className={cx("rounded-full px-3 py-1 text-left text-[12px] ring-1", f.controle === x.code ? "bg-or-500 text-white ring-or-500" : "bg-white ring-zinc-200 hover:bg-zinc-50")}
                >
                  {x.libelle} · <strong>{x.n.toLocaleString("fr-FR")}</strong>
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Même personne probable : les paires sûres se traitent d'un clic (DG, 01/12/2026) */}
        {f.controle === "MEME_PERSONNE" && (profil.role === "DG" || profil.role === "ADMIN") && (
          <div className="mt-4">
            <MemesPersonnesEnSerie fait={() => { liste.recharger(); tableau.recharger(); }} />
          </div>
        )}
        {f.effectif && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-zinc-500">Centre de contrôle des effectifs :</span>
            <span className="rounded-full bg-or-100 px-3 py-1 font-medium text-or-700" title={filtreEffectif?.explication}>{filtreEffectif?.libelle ?? f.effectif}</span>
            <button type="button" className="font-medium text-marque-700 hover:underline" onClick={() => aller({ effectif: "" })}>
              retirer
            </button>
            {filtreEffectif && <span className="basis-full text-zinc-500">{filtreEffectif.explication}</span>}
          </div>
        )}
        {f.bourse && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-zinc-500">Bourse :</span>
            <span className="rounded-full bg-or-100 px-3 py-1 font-medium text-or-700">{LIBELLES_BOURSE[f.bourse] ?? f.bourse}</span>
            <button type="button" className="font-medium text-marque-700 hover:underline" onClick={() => aller({ bourse: "" })}>
              retirer
            </button>
          </div>
        )}
        {f.rattachement && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-zinc-500">Rattachement :</span>
            <span className="rounded-full bg-or-100 px-3 py-1 font-medium text-or-700">{libelleRattachement(f.rattachement)}</span>
            <button type="button" className="font-medium text-marque-700 hover:underline" onClick={() => aller({ rattachement: "" })}>
              retirer
            </button>
          </div>
        )}
        {/* Fiches à passer dans leur nouvelle DEPPSA : vérifier, cocher, appliquer */}
        {f.effectif === "DEPARTEMENT_NOUVELLE_DEPPSA" && (
          <div className="mt-4">
            <CorrectionNouvelleDeppsa fait={() => { liste.recharger(); effectifs.recharger(); }} />
          </div>
        )}
        {!enAnomalies && (filtreManque || filtreControle) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-zinc-500">Filtre :</span>
            <span className="rounded-full bg-or-100 px-3 py-1 font-medium text-or-700">{filtreManque ? `${f.manque.startsWith("piece:") ? "pièce manquante" : "rubrique vide"} : ${filtreManque}` : filtreControle}</span>
            <button type="button" className="font-medium text-marque-700 hover:underline" onClick={() => aller({ manque: "", controle: "" })}>
              retirer
            </button>
          </div>
        )}
      </Carte>

      <Carte titre={liste.donnees ? `${liste.donnees.total.toLocaleString("fr-FR")} agent(s)` : undefined}>
        {liste.erreur && <Alerte>{liste.erreur}</Alerte>}
        {!liste.donnees ? (
          <Chargement />
        ) : !liste.donnees.lignes.length ? (
          <Vide>
            Aucun agent.{" "}
            <Link href="/personnel/agents/nouveau" className="font-medium text-marque-700 hover:underline">
              Créer une fiche
            </Link>{" "}
            ou{" "}
            <Link href="/personnel/import" className="font-medium text-marque-700 hover:underline">
              importer un fichier Excel
            </Link>
            .
          </Vide>
        ) : (
          <div className={cx("transition-opacity", cherche && "pointer-events-none opacity-50")} aria-busy={cherche}>
            <Tableau>
              <thead>
                <tr>
                  <th>N° fiche</th>
                  <th>Noms et prénoms</th>
                  <th>Genre</th>
                  <th>Type</th>
                  <th>Date de naissance</th>
                  <th>Lieu de naissance</th>
                  <th>Lieu de service</th>
                  <th>Profession</th>
                  <th>Département</th>
                  <th>{enAnomalies ? "Problèmes et où corriger" : "Fiche"}</th>
                </tr>
              </thead>
              <tbody>
                {liste.donnees.lignes.map((l) => (
                  <tr key={l.id}>
                    <td className="text-[12px] whitespace-nowrap text-zinc-500 tabular-nums">{l.numeroFiche}</td>
                    <td>
                      <Link href={`/personnel/agents/${l.id}`} className="font-medium text-encre underline decoration-zinc-300 decoration-dotted underline-offset-4 hover:text-marque-700">
                        {l.nomComplet}
                      </Link>
                      {l.matricule && <div className="text-[11px] text-zinc-400">Matricule {l.matricule}</div>}
                    </td>
                    <td className="text-[12px]" title={l.genre === "F" ? "Féminin" : l.genre === "M" ? "Masculin" : undefined}>
                      {l.genre === "F" ? "F" : l.genre === "M" ? "M" : "—"}
                    </td>
                    <td className="text-[12px]">
                      {libelleStatut(c, l.statut)}
                      {l.bourse === "NON_PAYE" ? (
                        <div className="text-[11px] font-medium whitespace-nowrap text-or-700">Non payé en bourse</div>
                      ) : l.bourse ? (
                        <div className="text-[11px] whitespace-nowrap text-marque-700">{l.bourse === l.statut ? "Payé en bourse" : `Payé en bourse des ${l.bourse === "VOLONTAIRE" ? "volontaires" : "communautaires"}`}</div>
                      ) : null}
                      {l.contentieux === "EN_COURS" && <div className="text-[11px] font-medium text-or-700">Ajouté au recensement : à contrôler</div>}
                      {l.contentieux === "CONTROLE" && <div className="text-[11px] font-medium text-marque-700">Ajouté au recensement : à décider par le DG</div>}
                      {l.contentieux === "REJETE" && <div className="text-[11px] font-medium text-rouge-600">Rejeté par le DG</div>}
                    </td>
                    <td className="text-[12px] whitespace-nowrap tabular-nums">{dateFr(l.dateNaissance)}</td>
                    <td className="max-w-40 truncate text-[12px]">{l.lieuNaissance ?? "—"}</td>
                    <td className="max-w-64 truncate text-[12px]">{l.structureNom ?? l.lieuService ?? "—"}</td>
                    <td className="max-w-48 truncate text-[12px]" title={l.fonction ?? undefined}>{l.fonction ?? "—"}</td>
                    <td className="text-[12px]">{nomDep(l.departementId)}</td>
                    {enAnomalies ? (
                      <td className="min-w-72">
                        <ul className="space-y-1.5">
                          {(l.anomalies ?? []).map((x) => {
                            const o = c ? ouCorriger(x.code, c, { manques: l.manques, nomComplet: l.nomComplet }) : null;
                            return (
                              <li key={x.code} className="text-[12px]">
                                <div className="flex items-start gap-1.5">
                                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-or-600" />
                                  <span className="min-w-0 flex-1">{x.libelle}</span>
                                  <Link href={o?.lien && !o.cible ? o.lien : `/personnel/agents/${l.id}?corriger=${encodeURIComponent(x.code)}`} className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-marque-700 hover:underline">
                                    Corriger <ArrowRight className="size-3" />
                                  </Link>
                                </div>
                                {!!x.avec.length && (
                                  <div className="ml-5 text-[11px] text-zinc-500">
                                    avec{" "}
                                    {x.avec.map((y, i) => (
                                      <span key={y.id}>
                                        {i > 0 && ", "}
                                        <Link href={`/personnel/agents/${y.id}`} className="underline">
                                          {y.nomComplet} ({y.numeroFiche})
                                        </Link>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </td>
                    ) : (
                      <td title={!l.complet ? `${(l.manques.champs ?? []).length} rubrique(s) et ${(l.manques.pieces ?? []).length} pièce(s) à fournir` : undefined}>
                        <Taux taux={l.taux} complet={l.complet} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Tableau>
            <Pagination page={f.page} pages={pages} aller={(p) => aller({ ...f, page: p })} />
          </div>
        )}
      </Carte>
    </div>
  );
}

/** Fiches créées depuis une mutation ou une nomination (personne introuvable) : à valider. */
function BandeauFichesCreees() {
  const liste = useApi<{ id: number }[]>("/rattachement/fiches/a-valider");
  const [ouvert, setOuvert] = useState(false);
  if (!liste.donnees?.length) return null;
  return (
    <>
      <Alerte ton="jaune">
        <strong>{liste.donnees.length} fiche(s) créée(s) depuis des mutations ou des nominations</strong> : ces personnes n’étaient pas dans la base.
        Vérifiez-les : valider, rejeter ou supprimer.{" "}
        <button type="button" className="font-semibold underline" onClick={() => setOuvert(true)}>
          Voir les fiches à valider
        </button>
      </Alerte>
      {ouvert && (
        <FichesAValider
          fermer={() => {
            setOuvert(false);
            liste.recharger();
          }}
        />
      )}
    </>
  );
}
