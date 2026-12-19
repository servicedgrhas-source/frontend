"use client";

import { ArrowLeft, ArrowRight, PenLine, School, UserPlus, UserX, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ETAT_AJOUT, libelleStatut, type Manques, peutControlerAjout, peutRecenser, Taux, useConfigRecensement } from "@/components/recensement/commun";
import { ApercuFiche } from "@/components/recensement/apercu-fiche";
import { PropositionsAgents } from "@/components/banque-mondiale/propositions";
import { cheminModifications, ControleModifications, type ReponseModifications } from "@/components/recensement/controle-modifications";
import { AgentsSignales, cheminEcoles, cheminSignales, EcolesAuControle } from "@/components/recensement/controle-terrain";
import { jourFr, type Campagne } from "@/components/recensement/recensement-ouvert";
import { useSession } from "@/components/session";
import { Alerte, Badge, Bouton, Carte, Chargement, EnTete, Modale, Segments, Tableau, Vide, cx } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";

interface Ligne {
  id: number;
  numeroFiche: string;
  statut: string;
  nomComplet: string;
  dateNaissance: string | null;
  matricule: string | null;
  structureNom: string | null;
  lieuService: string | null;
  taux: number;
  complet: boolean;
  manques: Manques;
  contentieux: "EN_COURS" | "CONTROLE" | "CONFIRME" | "REJETE" | null;
  ajouteLe: string | null;
  ajoutePar: string | null;
  motifAjout: string | null;
  avisControle: "FAVORABLE" | "DEFAVORABLE" | null;
  controlePar: string | null;
  /** Pourquoi l'avis est défavorable ; pourquoi le DG a rejeté. */
  noteControle?: string | null;
  noteDecision?: string | null;
}
type Reponse = { total: number; page: number; parPage: number; lignes: Ligne[]; parAjout?: Record<string, number> };

const dateFr = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const ONGLETS = [
  { valeur: "controler", libelle: "À contrôler", ajout: "A_CONTROLER" },
  { valeur: "decider", libelle: "À décider par le DG", ajout: "A_DECIDER" },
  { valeur: "acceptes", libelle: "Acceptés", ajout: "ACCEPTES" },
  { valeur: "rejetes", libelle: "Rejetés", ajout: "REJETES" },
] as const;
type Onglet = (typeof ONGLETS)[number]["valeur"];
const RUBRIQUES = ["ajouts", "modifications", "signales", "ecoles", "propositions"] as const;
type Rubrique = (typeof RUBRIQUES)[number];

/**
 * Contrôle des données d'un recensement (DG, 25/11/2026) : les agents ajoutés (à contrôler, à décider
 * par le DG, acceptés, rejetés) et les fiches modifiées. Sans recensement choisi : tous.
 */
export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <Controle />
    </Suspense>
  );
}

function Controle() {
  const { profil } = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const config = useConfigRecensement();
  const c = config.donnees?.configuration;
  const campagne = /^\d+$/.test(params.get("campagne") ?? "") ? Number(params.get("campagne")) : undefined;
  const ongletInitial = ONGLETS.some((o) => o.valeur === params.get("onglet")) ? (params.get("onglet") as Onglet) : profil.role === "DG" ? "decider" : "controler";
  const [onglet, setOnglet] = useState<Onglet>(ongletInitial);
  // Fiche ouverte dans une fenêtre depuis les onglets (DG, 30/10/2026)
  const [apercu, setApercu] = useState<number | null>(null);

  const campagnes = useApi<{ lignes: Campagne[] }>("/recensement/campagnes");
  const recensement = campagne ? campagnes.donnees?.lignes.find((x) => x.id === campagne) : undefined;
  // L'onglet ouvert seulement (01/12/2026) ; sa réponse donne aussi le nombre de chaque onglet
  const courante = useApi<Reponse>(`/recensement/agents${qs({ ajout: ONGLETS.find((o) => o.valeur === onglet)!.ajout, campagne })}`);
  const nombres = courante.donnees?.parAjout;
  // Rien à décider par le DG mais des agents à contrôler : leur onglet, pas une liste vide (19/12/2026)
  const ongletVide = !params.get("onglet") && onglet === "decider" && !!nombres && !nombres.A_DECIDER && !!nombres.A_CONTROLER;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ongletVide) setOnglet("controler");
  }, [ongletVide]);
  // Le sommaire (19/12/2026) : ce qui attend, rubrique par rubrique ; une seule à la fois dessous
  const modifs = useApi<ReponseModifications>(cheminModifications(campagne));
  const signales = useApi<unknown[]>(cheminSignales(campagne));
  const ecoles = useApi<unknown[]>(cheminEcoles(campagne));
  const propositions = useApi<{ total: number }>("/propositions-ajout");
  const attend: Record<Rubrique, number | null> = {
    ajouts: nombres ? (nombres.A_CONTROLER ?? 0) + (nombres.A_DECIDER ?? 0) : null,
    modifications: modifs.donnees?.total ?? (modifs.erreur ? 0 : null),
    signales: signales.donnees?.length ?? (signales.erreur ? 0 : null),
    ecoles: ecoles.donnees?.length ?? (ecoles.erreur ? 0 : null),
    propositions: propositions.donnees?.total ?? (propositions.erreur ? 0 : null),
  };
  const demandee = RUBRIQUES.find((x) => x === params.get("voir")) ?? (params.get("onglet") ? "ajouts" : null);
  const [rubrique, setRubrique] = useState<Rubrique | null>(demandee);
  // La première rubrique où quelque chose attend s'ouvre (une fois tous les nombres connus)
  const tousConnus = Object.values(attend).every((n) => n !== null) || !!courante.erreur;
  const premiere = RUBRIQUES.find((x) => attend[x]) ?? "ajouts";
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!rubrique && tousConnus) setRubrique(premiere);
  }, [rubrique, tousConnus, premiere]);
  const ouvrir = (x: Rubrique) => {
    setRubrique(x);
    router.replace(`/recensement/controle${qs({ campagne, voir: x })}`, { scroll: false });
  };
  // Plusieurs fiches d'un coup (17/12/2026) : cases à cocher, « tout sélectionner », puis l'avis ou la décision
  const [choisis, setChoisis] = useState<Set<number>>(new Set());
  const [enCours, setEnCours] = useState<string | null>(null);
  const [resultat, setResultat] = useState<{ ton: "vert" | "jaune" | "rouge"; texte: string } | null>(null);
  const [motif, setMotif] = useState<{ action: "DEFAVORABLE" | "REJETER"; texte: string } | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChoisis(new Set());
  }, [onglet, campagne]);
  const peutDecider = profil.role === "DG" || profil.role === "ADMIN";
  const parLot = (onglet === "controler" && peutControlerAjout(profil.role)) || (onglet === "decider" && peutDecider);
  const lignesVues = courante.donnees?.lignes ?? [];
  const tousChoisis = lignesVues.length > 0 && lignesVues.every((l) => choisis.has(l.id));
  const basculer = (id: number) => setChoisis((c) => (c.has(id) ? new Set([...c].filter((x) => x !== id)) : new Set([...c, id])));
  const appliquer = async (action: "FAVORABLE" | "DEFAVORABLE" | "CONFIRMER" | "REJETER", note?: string) => {
    const ids = [...choisis];
    setResultat(null);
    let faits = 0;
    const refus: string[] = [];
    for (let i = 0; i < ids.length; i += 5) {
      setEnCours(`${Math.min(i + 5, ids.length)} / ${ids.length}…`);
      await Promise.all(
        ids.slice(i, i + 5).map((id) =>
          (action === "FAVORABLE" || action === "DEFAVORABLE" ? api.post(`/recensement/agents/${id}/controle`, { avis: action, note }) : api.post(`/recensement/agents/${id}/contentieux`, { decision: action, note }))
            .then(() => faits++)
            .catch((e: Error) => refus.push(`${lignesVues.find((l) => l.id === id)?.nomComplet ?? id} : ${e.message}`)),
        ),
      );
    }
    setEnCours(null);
    setChoisis(new Set());
    const verbe = { FAVORABLE: "avis favorable donné", DEFAVORABLE: "avis défavorable donné", CONFIRMER: "confirmé(s)", REJETER: "rejeté(s)" }[action];
    setResultat({ ton: refus.length ? (faits ? "jaune" : "rouge") : "vert", texte: `${faits} fiche(s) : ${verbe}.${refus.length ? ` ${refus.length} refusée(s) — ${refus.slice(0, 3).join(" ; ")}${refus.length > 3 ? "…" : ""}` : ""}` });
    courante.recharger();
  };

  if (!peutRecenser(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS, aux DDEPPSA et aux chefs d’établissement.</Alerte>;

  return (
    <div className="space-y-6">
      <Link href={campagne ? `/recensement/campagnes/${campagne}` : "/recensement"} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-marque-700 hover:underline">
        <ArrowLeft className="size-4" /> {recensement ? recensement.nom : campagne ? "Le recensement" : "Les recensements"}
      </Link>
      <EnTete
        titre="Contrôle des données"
        sousTitre={
          recensement
            ? `${recensement.nom}${recensement.anneeScolaire ? ` · année scolaire ${recensement.anneeScolaire}` : ""} · du ${jourFr(recensement.debut)}${recensement.fin ? ` au ${jourFr(recensement.fin)}` : ""}. Les agents ajoutés comptent tout de suite ; le bureau du contrôle vérifie ensuite, et seul un rejet du DG les retire.`
            : "Tous les recensements. Un agent ajouté compte tout de suite ; le bureau du contrôle vérifie ensuite, et seul un rejet du DG le retire."
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {(
          [
            { cle: "ajouts", icone: <UserPlus />, titre: "Agents ajoutés", detail: nombres ? `${nombres.A_CONTROLER ?? 0} à contrôler · ${nombres.A_DECIDER ?? 0} à décider` : "" },
            { cle: "modifications", icone: <PenLine />, titre: "Fiches modifiées", detail: "à valider ou rejeter" },
            { cle: "signales", icone: <UserX />, titre: "Agents signalés", detail: "partis, inconnus, décédés…" },
            { cle: "ecoles", icone: <School />, titre: "Écoles et structures", detail: "corrections, unités, écoles absentes" },
            { cle: "propositions", icone: <Users />, titre: "Personnes proposées", detail: "Banque mondiale" },
          ] as { cle: Rubrique; icone: React.ReactNode; titre: string; detail: string }[]
        )
          .filter((x) => x.cle !== "propositions" || !!attend.propositions || rubrique === "propositions")
          .map((x) => (
            <button
              key={x.cle}
              type="button"
              aria-pressed={rubrique === x.cle}
              onClick={() => ouvrir(x.cle)}
              className={cx("cursor-pointer rounded-2xl p-3 text-left ring-1 transition sm:p-4", rubrique === x.cle ? "bg-nuit text-white ring-nuit" : "bg-white text-encre ring-zinc-200 hover:ring-marque-400")}
            >
              <span className={cx("flex items-center gap-2 text-[13px] font-medium [&_svg]:size-4 [&_svg]:shrink-0", rubrique === x.cle ? "text-white/80" : "text-zinc-600")}>
                {x.icone} {x.titre}
              </span>
              <span className={cx("mt-1 block text-2xl font-semibold tabular-nums", rubrique === x.cle ? (attend[x.cle] ? "text-white" : "text-white/60") : attend[x.cle] ? "text-encre" : "text-zinc-400")}>{attend[x.cle] ?? "…"}</span>
              <span className={cx("block text-[12px]", rubrique === x.cle ? "text-white/70" : "text-zinc-500")}>{x.detail}</span>
            </button>
          ))}
      </div>

      {!rubrique && <Chargement />}
      {rubrique === "ajouts" && (
      <Carte titre="Agents ajoutés">
        <p className="-mt-2 mb-4 text-[13px] leading-relaxed text-zinc-600">
          {profil.role === "DG"
            ? "Les agents ajoutés comptent déjà dans la base. Lisez l’avis du contrôle, puis confirmez-les ou rejetez ceux qui n’existent pas : cochez-en plusieurs pour aller plus vite."
            : peutControlerAjout(profil.role)
              ? "Vérifiez les pièces et que l’agent n’est pas déjà dans la base sous un autre nom, puis donnez votre avis : une fiche à la fois, ou cochez-en plusieurs. L’agent compte déjà ; votre avis part au DG."
              : "Les agents ajoutés, et où ils en sont. Ils comptent déjà dans les effectifs ; seul un rejet du DG les retire."}
        </p>
        <Segments
          valeur={onglet}
          changer={(v) => {
            setOnglet(v);
            router.replace(`/recensement/controle${qs({ campagne, onglet: v })}`, { scroll: false });
          }}
          options={ONGLETS.map((o) => ({ valeur: o.valeur, libelle: `${o.libelle}${nombres ? ` (${nombres[o.ajout] ?? 0})` : ""}` }))}
        />
        <div className="mt-4">
          {resultat && (
            <div className="mb-3">
              <Alerte ton={resultat.ton}>{resultat.texte}</Alerte>
            </div>
          )}
          {courante.erreur ? (
            <Alerte>{courante.erreur}</Alerte>
          ) : !courante.donnees || courante.chargement ? (
            <Chargement />
          ) : !courante.donnees.lignes.length ? (
            <Vide>
              {onglet === "controler" ? "Aucun agent ajouté n’attend le contrôle." : onglet === "decider" ? "Aucun agent n’attend la décision du DG." : onglet === "acceptes" ? "Aucun agent accepté pour l’instant." : "Aucun agent rejeté."}
            </Vide>
          ) : (
            <>
            {parLot && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 px-3 py-2 ring-1 ring-zinc-200">
                <label className="flex cursor-pointer items-center gap-2 text-[14px] font-medium">
                  <input type="checkbox" className="size-4 accent-marque-600" checked={tousChoisis} onChange={() => setChoisis(tousChoisis ? new Set() : new Set(lignesVues.map((l) => l.id)))} />
                  Tout sélectionner ({lignesVues.length})
                </label>
                <span className="text-[13px] text-zinc-500">{choisis.size ? `${choisis.size} coché(s)` : "ou cochez les fiches une à une"}</span>
                <span className="flex-1" />
                {onglet === "controler" ? (
                  <>
                    <Bouton variante="principal" disabled={!choisis.size || !!enCours} chargement={!!enCours} onClick={() => void appliquer("FAVORABLE")}>
                      Avis favorable{choisis.size ? ` (${choisis.size})` : ""}
                    </Bouton>
                    <Bouton disabled={!choisis.size || !!enCours} onClick={() => setMotif({ action: "DEFAVORABLE", texte: "" })}>
                      Avis défavorable…
                    </Bouton>
                  </>
                ) : (
                  <>
                    <Bouton variante="principal" disabled={!choisis.size || !!enCours} chargement={!!enCours} onClick={() => void appliquer("CONFIRMER")}>
                      Confirmer{choisis.size ? ` (${choisis.size})` : ""}
                    </Bouton>
                    <Bouton disabled={!choisis.size || !!enCours} onClick={() => setMotif({ action: "REJETER", texte: "" })}>
                      Rejeter…
                    </Bouton>
                  </>
                )}
                {enCours && <span className="text-[13px] text-zinc-500">{enCours}</span>}
              </div>
            )}
            <Tableau>
              <thead>
                <tr>
                  {parLot && <th className="w-8" />}
                  <th className="min-w-48">Agent</th>
                  <th>Ajouté</th>
                  <th>Pourquoi / d’où</th>
                  <th>Avis du contrôle</th>
                  <th>Fiche</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {courante.donnees.lignes.map((l) => (
                  <tr key={l.id} className={cx(choisis.has(l.id) && "bg-marque-50/60")}>
                    {parLot && (
                      <td>
                        <input type="checkbox" className="size-4 cursor-pointer accent-marque-600" checked={choisis.has(l.id)} onChange={() => basculer(l.id)} aria-label={`Cocher ${l.nomComplet}`} />
                      </td>
                    )}
                    <td>
                      <button type="button" onClick={() => setApercu(l.id)} className="text-left font-medium text-marque-700 hover:underline" title="Voir toutes ses informations">
                        {l.nomComplet}
                      </button>
                      <div className="text-[11px] text-zinc-400">
                        {[l.numeroFiche, libelleStatut(c, l.statut), l.dateNaissance ? `né(e) le ${dateFr(l.dateNaissance)}` : "naissance non notée"].filter(Boolean).join(" · ")}
                      </div>
                      {(l.structureNom || l.lieuService) && <div className="text-[12px] text-zinc-600">{l.structureNom ?? l.lieuService}</div>}
                      {l.contentieux && (
                        <div className="mt-0.5">
                          <Badge ton={ETAT_AJOUT[l.contentieux].ton}>{ETAT_AJOUT[l.contentieux].libelle}</Badge>
                        </div>
                      )}
                    </td>
                    <td className="text-[12px]">
                      <span className="whitespace-nowrap">{dateFr(l.ajouteLe)}</span>
                      <div className="text-[11px] text-zinc-400">{l.ajoutePar ?? "—"}</div>
                    </td>
                    <td className="max-w-96 text-[12px] text-zinc-600">{l.motifAjout ?? "—"}</td>
                    <td className="text-[12px]">
                      {l.avisControle ? (
                        <>
                          <Badge ton={l.avisControle === "FAVORABLE" ? "vert" : "rouge"}>{l.avisControle === "FAVORABLE" ? "Favorable" : "Défavorable"}</Badge>
                          {l.noteControle && <div className="text-zinc-700">« {l.noteControle} »</div>}
                          <div className="text-[11px] text-zinc-400">{l.controlePar}</div>
                        </>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                      {onglet === "rejetes" && l.noteDecision && <div className="mt-1 text-rouge-700">Rejeté : « {l.noteDecision} »</div>}
                    </td>
                    <td>
                      <Taux taux={l.taux} complet={l.complet} />
                    </td>
                    <td className="text-right">
                      <Link href={`/personnel/agents/${l.id}`}>
                        <Bouton variante={onglet === "controler" || onglet === "decider" ? "principal" : "secondaire"}>
                          {onglet === "controler" && peutControlerAjout(profil.role) ? "Contrôler" : onglet === "decider" && profil.role === "DG" ? "Décider" : "Ouvrir"} <ArrowRight />
                        </Bouton>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
            </>
          )}
          <Modale titre={motif?.action === "REJETER" ? `Rejeter ${choisis.size} fiche(s)` : `Avis défavorable pour ${choisis.size} fiche(s)`} ouverte={!!motif} fermer={() => setMotif(null)}>
            <div className="space-y-3 text-[14px]">
              <p className="text-zinc-600">{motif?.action === "REJETER" ? "Le motif du rejet est écrit sur chaque fiche : ces agents sortent de la base." : "Dites pourquoi : le DG le lira sur chaque fiche avant de décider."}</p>
              <textarea autoFocus className="h-24 w-full rounded-xl border border-zinc-200 p-3 text-[15px]" value={motif?.texte ?? ""} onChange={(e) => setMotif((m) => (m ? { ...m, texte: e.target.value } : m))} placeholder={motif?.action === "REJETER" ? "Ex. : personne inconnue sur place, doublon d’une autre fiche…" : "Ex. : pièces absentes, déjà dans la base sous un autre nom…"} />
              <div className="grid grid-cols-2 gap-2">
                <Bouton onClick={() => setMotif(null)}>Annuler</Bouton>
                <Bouton
                  variante="principal"
                  disabled={!motif?.texte.trim()}
                  onClick={() => {
                    const m = motif!;
                    setMotif(null);
                    void appliquer(m.action, m.texte.trim());
                  }}
                >
                  {motif?.action === "REJETER" ? "Rejeter" : "Envoyer l’avis"}
                </Bouton>
              </div>
            </div>
          </Modale>
          {!!courante.donnees && !courante.chargement && courante.donnees.total > courante.donnees.lignes.length && (
            <p className="mt-3 text-[12px] text-zinc-500">
              {courante.donnees.lignes.length} affichés sur {courante.donnees.total}.{" "}
              <Link href={`/personnel/agents${qs({ controle: onglet === "controler" ? "CONTENTIEUX" : onglet === "decider" ? "CONTENTIEUX_DG" : undefined })}`} className="font-medium text-marque-700 hover:underline">
                Voir toute la liste
              </Link>
            </p>
          )}
        </div>
      </Carte>
      )}
      {rubrique === "modifications" && <ControleModifications campagne={campagne} />}
      {rubrique === "signales" && <AgentsSignales campagne={campagne} />}
      {rubrique === "ecoles" && <EcolesAuControle campagne={campagne} />}
      {rubrique === "propositions" && (attend.propositions === 0 ? <Vide>Aucune personne proposée n’attend le contrôle.</Vide> : <PropositionsAgents />)}
      {apercu !== null && (
        <ApercuFiche
          id={apercu}
          c={c}
          fermer={() => setApercu(null)}
          action={onglet === "controler" && peutControlerAjout(profil.role) ? "Contrôler la fiche" : onglet === "decider" && profil.role === "DG" ? "Décider" : undefined}
        />
      )}
    </div>
  );
}
