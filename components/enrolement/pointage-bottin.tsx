"use client";

import { ArrowRightLeft, BadgeCheck, Camera, Download, FileSearch, GraduationCap, Loader2, Printer, RotateCcw, Search, Trash2, Upload, UserMinus, UserPlus, Users, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { type Classeur, type FeuilleListe, type FeuilleRecap, type FeuilleRetraits } from "@/components/enrolement/classeur-bourse";
import { categoriesDe, fcfa, moisFr, nf, peutGerer, useConfigEnrolement } from "@/components/enrolement/volontaires";
import { SaisieReferentiel } from "@/components/saisie-referentiel";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, Carte, Champ, Chargement, Chiffre, ChoixMois, EnTete, Liste, Modale, Saisie, Segments, Tableau, Vide, Zone, ZoneFichier, cx, useConfirmation } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { noter, preparer } from "@/lib/recherche-souple";
import { accesDonne, niveauPage } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

export type Population = "VOLONTAIRE" | "COMMUNAUTAIRE";

interface MoisBottin {
  mois: string;
  n: number;
  sources: string[];
  le: string;
  par: string | null;
  /** Sorties faites depuis ce bottin : à revoir (contrôle), faites, annulées. */
  enAttente: number;
  validees: number;
  refusees: number;
}
interface Rapport {
  essai: boolean;
  mois: string;
  lues: number;
  enDoubleDansLeFichier: number;
  nouvelles: number;
  remplacees: number;
  dejaCeMois: number;
  colonnes: string[];
  sansMatricule: number;
  ignorees: string[];
  /** PDF de la Solde : date d'édition imprimée en tête (AAAA-MM-JJ). */
  editeLe?: string | null;
  /** Personnes de ce volet encore payées par la bourse retrouvées dans ce fichier. */
  retrouves?: Record<string, { probables: number; aRegarder: number }>;
}
interface Resultat {
  volontaire: { id: string; nomComplet: string; dateNaissance: string | null; departement: string | null; etablissement: string | null; categorie: string | null; vague: string | null; population: string };
  ligne: { id: number; mois: string; matricule: string | null; nomComplet: string; dateNaissance: string | null; departement: string | null; grade: string | null; indice: number | null; brut: number | null };
  certitude: "PROBABLE" | "POSSIBLE";
  memeDepartement: boolean;
  memeNaissance: boolean;
  autres: number;
  /** Statut proposé au premier salaire (âges limites des Paramètres). */
  proposition: { statut: "FONCTIONNAIRE" | "CONTRACTUEL"; categorie: string | null; age: number | null; dateAge: string; ageLimite: number; explication: string };
}
interface Pointage {
  resultats: Resultat[];
  enPoste: number;
  enPosteParPopulation?: Record<string, number>;
  lignes: number;
  sortiesEnAttente?: number;
}
/**
 * État d'une opération. Le compte qui pointe voit FAITE, EN_COURS (ancienne demande) ou ANNULEE ;
 * le contrôle voit APPLIQUEE (faite, à revoir), VALIDEE (confirmée), ANNULEE, et les anciens
 * A_CONTROLER (pas encore appliquée) et REJETEE (refusée).
 */
type EtatDemande = "A_CONTROLER" | "APPLIQUEE" | "VALIDEE" | "REJETEE" | "ANNULEE" | "FAITE" | "EN_COURS";
interface Demande {
  id: number;
  type: "AJOUT" | "SORTIE" | "RETRAIT" | "TRANSFERT" | "REINTEGRATION";
  etat: EtatDemande;
  nomComplet: string;
  volontaireId: string | null;
  statut: string | null;
  donnees: Record<string, string | number | boolean | null>;
  photos: { presence: boolean; priseService: boolean };
  faitePar: string | null;
  faiteLe: string;
  moi: boolean;
  /** Son auteur peut encore la défaire. */
  defaire: boolean;
  controlePar: string | null;
  controleLe: string | null;
  note: string | null;
}
interface ReponseDemandes {
  peutValider: boolean;
  aValider: { SORTIE: number; AJOUT: number; RETRAIT?: number; TRANSFERT?: number; REINTEGRATION?: number };
  demandes: Demande[];
}

const VOLETS: Record<Population, { seul: string; pluriel: string; base: string; href: string; icone: typeof Users }> = {
  VOLONTAIRE: { seul: "volontaire", pluriel: "Volontaires", base: "/enrolement/bottin", href: "/enrolement/bottin", icone: GraduationCap },
  COMMUNAUTAIRE: { seul: "communautaire", pluriel: "Communautaires", base: "/enrolement/bottin/communautaires", href: "/enrolement/bottin/communautaires", icone: Users },
};
const COLONNES: Record<string, string> = {
  nom: "Nom",
  prenom: "Prénom",
  matricule: "Matricule",
  naissance: "Date de naissance",
  departement: "Département",
  grade: "Grade",
  indice: "Indice",
  brut: "Salaire brut",
  banque: "Banque",
};
const TYPE_DEMANDE: Record<Demande["type"], { libelle: string; ton: "bleu" | "rouge" | "gris" | "jaune" | "vert" }> = {
  AJOUT: { libelle: "Ajout", ton: "bleu" },
  // Une sortie au bottin est un retrait : motif « recruté à la Fonction publique »
  SORTIE: { libelle: "Retrait", ton: "rouge" },
  RETRAIT: { libelle: "Retrait", ton: "rouge" },
  TRANSFERT: { libelle: "Changement de département", ton: "jaune" },
  REINTEGRATION: { libelle: "Réintégration", ton: "vert" },
};
const ETATS: Record<EtatDemande, { libelle: string; ton: "jaune" | "vert" | "rouge" }> = {
  APPLIQUEE: { libelle: "À revoir", ton: "jaune" },
  A_CONTROLER: { libelle: "Pas encore appliquée", ton: "jaune" },
  VALIDEE: { libelle: "Confirmée", ton: "vert" },
  REJETEE: { libelle: "Refusée", ton: "rouge" },
  ANNULEE: { libelle: "Annulée", ton: "rouge" },
  FAITE: { libelle: "Faite", ton: "vert" },
  EN_COURS: { libelle: "En cours", ton: "jaune" },
};
/** Chiffre pas encore connu (chargement) : une barre qui bat, jamais un « 0 » trompeur. */
const EnCalcul = () => <span className="inline-block h-7 w-20 animate-pulse rounded-lg bg-zinc-200 align-middle" aria-label="Chargement" />;
const dateFr = (d: unknown) => (typeof d === "string" && d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const jour = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
const moisPrecedent = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 7);
};

/** Où l'on est dans le volet : l'accueil, une page ouverte depuis une carte, ou un bottin (dans l'adresse). */
type Vue = { vue: "PAYES" | "BOTTINS" | null; mois: string | null };
const lireVue = (): Vue => {
  const p = new URLSearchParams(window.location.search);
  const v = p.get("vue");
  return { vue: v === "payes" ? "PAYES" : v === "bottins" ? "BOTTINS" : null, mois: p.get("mois") };
};

/**
 * Pointage du bottin de la solde, un volet par liste (DG, 03/12/2026) : les volontaires d'un côté,
 * les communautaires de l'autre, chacun avec son import. Chaque opération (retrait, changement de
 * département, réintégration, ajout) prend effet tout de suite (04/12/2026) ; les comptes du
 * contrôle les revoient et peuvent en annuler une. Le compte qui pointe ne voit rien du contrôle.
 * L'écran (DGRHAS, 04/12/2026) : « Rechercher un nom » bien en vue, deux cartes qui ouvrent leur page
 * (les payés : liste et RECAP ; les bottins importés), puis les opérations faites, chaque onglet
 * avec son Excel et son PDF.
 */
export function PointageBottin({ population }: { population: Population }) {
  const { profil } = useSession();
  const V = VOLETS[population];
  const autre = VOLETS[population === "VOLONTAIRE" ? "COMMUNAUTAIRE" : "VOLONTAIRE"];
  const mois = useApi<MoisBottin[]>(V.base);
  const pointage = useApi<Pointage>(`${V.base}/pointage`);
  const demandes = useApi<ReponseDemandes>(`${V.base}/demandes`);
  // La page ouverte est dans l'adresse (?vue=… ou ?mois=…) : « Retour » du navigateur y revient
  const [vue, setVue] = useState<Vue>({ vue: null, mois: null });
  const [importer, setImporter] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  // Recalcul après un import ou une opération : les chiffres affichés ne sont plus à jour
  const [recalcul, setRecalcul] = useState(false);
  const [ajout, setAjout] = useState(false);
  // Retrait, changement de département, réintégration d'une personne du registre
  const [demande, setDemande] = useState<{ genre: GenreDemande; population: Population; personne?: Trouve } | null>(null);
  // Après une opération, la recherche se relit
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const lire = () => setVue(lireVue());
    const minuterie = setTimeout(lire, 0);
    window.addEventListener("popstate", lire);
    return () => {
      clearTimeout(minuterie);
      window.removeEventListener("popstate", lire);
    };
  }, []);
  const aller = (v: Vue) => {
    const q = v.mois ? `?mois=${v.mois}` : v.vue ? `?vue=${v.vue === "PAYES" ? "payes" : "bottins"}` : "";
    window.history.pushState(null, "", `${window.location.pathname}${q}`);
    setVue(v);
    window.scrollTo({ top: 0 });
  };
  // Un compte vide (profil « Pointage du bottin ») ne voit que les rubriques qu'on lui a ouvertes
  const ouvertA = profil.compteVide ? accesDonne(profil) : peut.traiter(profil.role) || accesDonne(profil);
  if (!ouvertA) return <Alerte>Cette page n’est pas ouverte à votre compte. Demandez-la à l’administrateur.</Alerte>;
  // Volet ouvert en lecture seule (ex. les communautaires pour le profil « Pointage du bottin ») : on regarde, on imprime
  const lectureSeule = niveauPage(V.href, profil) === "LECTURE";
  const gerer = !lectureSeule && (peutGerer(profil.role) || profil.role === "BUREAU_ETUDES");
  const autreOuvert = !profil.compteVide || ["LECTURE", "MODIFICATION"].includes(profil.droits?.[autre.href] ?? "");
  // Compte du contrôle : il revoit les opérations faites (jamais le compte qui pointe)
  const controle = !!demandes.donnees?.peutValider && !lectureSeule;

  async function recalculer() {
    setRecalcul(true);
    try {
      pointage.setDonnees(await api.get<Pointage>(`${V.base}/pointage`));
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setRecalcul(false);
    }
    demandes.recharger();
    mois.recharger();
    setVersion((x) => x + 1);
  }

  const resultats = pointage.donnees?.resultats ?? [];
  const enPoste = pointage.donnees?.enPosteParPopulation?.[population] ?? pointage.donnees?.enPoste ?? 0;
  const nRevoir = demandes.donnees?.aValider;
  const aRevoir = (nRevoir?.SORTIE ?? 0) + (nRevoir?.AJOUT ?? 0) + (nRevoir?.RETRAIT ?? 0) + (nRevoir?.TRANSFERT ?? 0) + (nRevoir?.REINTEGRATION ?? 0);
  // Les opérations se font dans un volet que le compte gère (pas les communautaires en lecture seule)
  const gereVolet = (p: Population) => (peutGerer(profil.role) || profil.role === "BUREAU_ETUDES") && !["LECTURE", "MASQUE"].includes(niveauPage(VOLETS[p].href, profil) ?? "");
  const boutons = gerer ? (
    <div className="flex flex-wrap gap-2">
      <Bouton onClick={() => setDemande({ genre: "RETRAIT", population })}>
        <UserMinus /> Retirer
      </Bouton>
      <Bouton onClick={() => setDemande({ genre: "TRANSFERT", population })}>
        <ArrowRightLeft /> Changer de département
      </Bouton>
      <Bouton onClick={() => setDemande({ genre: "REINTEGRATION", population })}>
        <RotateCcw /> Réintégrer
      </Bouton>
      {population === "VOLONTAIRE" && (
        <Bouton variante="principal" onClick={() => setAjout(true)}>
          <UserPlus /> Ajouter un volontaire
        </Bouton>
      )}
    </div>
  ) : undefined;
  const recherche = <RechercheNom agir={(genre, p, personne) => setDemande({ genre, population: p, personne })} peutAgir={gereVolet} version={version} />;
  const fenetres = (
    <>
      {demande && (
        <DemandePersonne
          genre={demande.genre}
          population={demande.population}
          personne={demande.personne}
          fermer={() => setDemande(null)}
          apres={(m) => {
            setDemande(null);
            setMessage(m);
            void recalculer();
          }}
        />
      )}
      {ajout && (
        <AjoutVolontaire
          fermer={() => setAjout(false)}
          apres={(nom) => {
            setAjout(false);
            setMessage(`${nom} est ajouté au registre des volontaires.`);
            void recalculer();
          }}
        />
      )}
      {importer && (
        <ImportBottinModale
          population={population}
          fermer={() => setImporter(false)}
          fait={(m) => {
            setImporter(false);
            void recalculer();
            aller({ vue: null, mois: m });
          }}
        />
      )}
    </>
  );
  // Premier chargement ou recalcul après un import ou une opération : jamais de « 0 » trompeur
  const enCours = recalcul || (!pointage.donnees && !pointage.erreur);
  const aTraiter = (m: string) => resultats.filter((r) => r.ligne.mois === m);
  const accueil = () => aller({ vue: null, mois: null });

  if (vue.mois)
    return (
      <DetailBottin
        population={population}
        mois={vue.mois}
        retour={() => aller({ vue: "BOTTINS", mois: null })}
        resultats={aTraiter(vue.mois)}
        enCours={enCours}
        gerer={gerer}
        lectureSeule={lectureSeule}
        controle={controle}
        apres={recalculer}
        recherche={recherche}
        fenetre={fenetres}
      />
    );

  if (vue.vue === "BOTTINS")
    return (
      <>
        <PageBottins
          population={population}
          mois={mois.donnees}
          erreurMois={mois.erreur}
          aTraiter={aTraiter}
          enCours={enCours}
          controle={controle}
          lectureSeule={lectureSeule}
          retour={accueil}
          ouvrir={(m) => aller({ vue: null, mois: m })}
          importer={() => setImporter(true)}
          retire={(m) => {
            setMessage(m);
            void recalculer();
          }}
        />
        {fenetres}
      </>
    );

  if (vue.vue === "PAYES") return <PagePayes population={population} nombre={enCours ? null : enPoste} retour={accueil} />;

  return (
    <div className="space-y-5">
      <EnTete
        titre={`Pointage du bottin : ${V.pluriel.toLowerCase()}`}
        sousTitre={`Chaque mois, importez le fichier de la Solde, puis entrez dans le bottin : les ${V.pluriel.toLowerCase()} encore payés par la bourse qui y sont retrouvés sortent du registre.`}
        actions={
          <>
            {autreOuvert && (
              <Link href={autre.href} className="text-[13px] font-medium text-marque-700 hover:underline">
                Volet des {autre.pluriel.toLowerCase()} →
              </Link>
            )}
            {!lectureSeule && (
              <Bouton variante="principal" onClick={() => setImporter(true)}>
                <Upload /> Importer un bottin
              </Bouton>
            )}
          </>
        }
      />
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {erreur && <Alerte>{erreur}</Alerte>}
      {lectureSeule && <Alerte ton="jaune">Volet ouvert en lecture seule : vous voyez et imprimez, sans rien importer ni changer.</Alerte>}
      {pointage.erreur && !pointage.donnees && (
        <Alerte>
          Le pointage n’a pas pu être chargé : {pointage.erreur}{" "}
          <button type="button" className="font-semibold underline" onClick={() => pointage.recharger()}>
            Réessayer
          </button>
        </Alerte>
      )}

      {/* Les opérations d'abord, à part ; la recherche ensuite (DGRHAS, 04/12/2026) */}
      {boutons}
      {recherche}

      <div className={cx("grid gap-4", controle ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        <Chiffre
          icone={<V.icone />}
          ton={population === "COMMUNAUTAIRE" ? "jaune" : undefined}
          libelle={`${V.pluriel} encore payés par la bourse`}
          valeur={enCours ? <EnCalcul /> : nf.format(enPoste)}
          detail={enCours ? "Recherche dans le bottin…" : "Cliquez : la liste et le RECAP, en Excel ou en PDF"}
          onClick={() => aller({ vue: "PAYES", mois: null })}
        />
        <Chiffre
          icone={<FileSearch />}
          ton="bleu"
          libelle="Bottins importés"
          valeur={!mois.donnees ? <EnCalcul /> : nf.format(mois.donnees.length)}
          detail={enCours ? "Recherche dans le bottin…" : resultats.length ? `${nf.format(resultats.length)} personne(s) retrouvée(s), à traiter` : "Cliquez pour les voir et y entrer"}
          onClick={() => aller({ vue: "BOTTINS", mois: null })}
        />
        {controle && <Chiffre icone={<BadgeCheck />} ton="jaune" libelle="Opérations à revoir" valeur={!demandes.donnees ? <EnCalcul /> : nf.format(aRevoir)} detail="Déjà faites : à confirmer ou à annuler" />}
      </div>

      <Operations population={population} lectureSeule={lectureSeule} donnees={demandes.donnees} erreur={demandes.erreur} apres={recalculer} message={setMessage} />

      {fenetres}
    </div>
  );
}

/** Les bottins importés (ouverte depuis la carte) : un par mois de premier salaire, un clic pour y entrer. */
function PageBottins({
  population,
  mois,
  erreurMois,
  aTraiter,
  enCours,
  controle,
  lectureSeule,
  retour,
  ouvrir,
  importer,
  retire,
}: {
  population: Population;
  mois: MoisBottin[] | null | undefined;
  erreurMois: string | null | undefined;
  aTraiter: (m: string) => Resultat[];
  enCours: boolean;
  controle: boolean;
  lectureSeule: boolean;
  retour: () => void;
  ouvrir: (m: string) => void;
  importer: () => void;
  retire: (message: string) => void;
}) {
  const { profil } = useSession();
  const V = VOLETS[population];
  const autre = VOLETS[population === "VOLONTAIRE" ? "COMMUNAUTAIRE" : "VOLONTAIRE"];
  // « Retirer ce bottin » : fenêtre qui dit ce qui est effacé et ce qui ne l'est pas
  const [retrait, setRetrait] = useState<MoisBottin | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <div>
        <button type="button" onClick={retour} className="text-[13px] font-medium text-marque-700 hover:underline">
          ← Pointage du bottin
        </button>
      </div>
      <EnTete
        titre={`Bottins importés : ${V.pluriel.toLowerCase()}`}
        sousTitre="Un bottin par mois de premier salaire. Cliquez sur un bottin pour y entrer."
        actions={
          !lectureSeule && (
            <Bouton variante="principal" onClick={importer}>
              <Upload /> Importer un bottin
            </Bouton>
          )
        }
      />
      {erreur && <Alerte>{erreur}</Alerte>}
      <Carte>
        {erreurMois && !mois && <Alerte>{erreurMois}</Alerte>}
        {!mois ? (
          <Chargement texte="Chargement des bottins…" />
        ) : !mois.length ? (
          <Vide>{lectureSeule ? "Aucun bottin importé dans ce volet." : "Aucun bottin importé. Cliquez sur « Importer un bottin » et déposez le fichier de la Solde."}</Vide>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <th>Premier salaire</th>
                <th>Fichier(s)</th>
                <th className="text-right">Personnes</th>
                <th>Où on en est</th>
                <th>Importé</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {mois.map((m) => {
                const n = aTraiter(m.mois).length;
                return (
                  <tr key={m.mois} className="cursor-pointer hover:bg-marque-50/50" onClick={() => ouvrir(m.mois)}>
                    <td className="font-medium whitespace-nowrap text-marque-700">{moisFr(m.mois)}</td>
                    <td className="max-w-64 truncate text-[12px] text-zinc-500" title={m.sources.join(", ")}>
                      {m.sources.join(", ")}
                    </td>
                    <td className="text-right tabular-nums">{nf.format(m.n)}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {enCours ? <Badge>calcul…</Badge> : n > 0 && <Badge ton="bleu">{n} à traiter</Badge>}
                        {!!m.validees && <Badge ton="vert">{m.validees} sorti(s)</Badge>}
                        {controle && !!m.enAttente && <Badge ton="jaune">{m.enAttente} à revoir</Badge>}
                        {controle && !!m.refusees && <Badge ton="rouge">{m.refusees} annulée(s)</Badge>}
                        {!enCours && !n && !m.validees && <span className="text-[12px] text-zinc-400">rien à traiter</span>}
                      </div>
                    </td>
                    <td className="text-[12px] whitespace-nowrap text-zinc-500">
                      {jour(m.le)}
                      {m.par ? ` · ${m.par}` : ""}
                    </td>
                    <td className="text-right" onClick={(e) => e.stopPropagation()}>
                      {!lectureSeule && peutGerer(profil.role) && (
                        <Bouton variante="discret" onClick={() => setRetrait(m)} title="Retirer ce bottin (importé par erreur)">
                          <Trash2 />
                        </Bouton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>
        )}
      </Carte>

      <Modale titre={retrait ? `Retirer le bottin de ${moisFr(retrait.mois)} ?` : ""} ouverte={!!retrait} fermer={() => setRetrait(null)}>
        {retrait && (
          <div className="space-y-3 text-[13px] leading-relaxed text-zinc-600">
            <p>
              <strong>À quoi ça sert :</strong> effacer un fichier importé par erreur (mauvais mois, mauvais fichier, fichier incomplet), pour importer ensuite le bon.
            </p>
            <p>Ce qui est effacé, dans ce volet seulement :</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                les <strong>{nf.format(retrait.n)} personne(s)</strong> lues dans le bottin de {moisFr(retrait.mois)} ({retrait.sources.join(", ")}) ;
              </li>
              <li>elles ne seront plus proposées au pointage.</li>
            </ul>
            <p>Ce qui ne change pas :</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>les personnes déjà <strong>sorties du registre</strong> restent sorties, et leur fiche du personnel garde son statut et son matricule ;</li>
              <li>le volet des {autre.pluriel.toLowerCase()}, le registre, les bourses et les autres mois du bottin.</li>
            </ul>
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Bouton onClick={() => setRetrait(null)}>Garder ce bottin</Bouton>
          <Bouton
            variante="danger"
            onClick={async () => {
              if (!retrait) return;
              try {
                await api.delete(population === "COMMUNAUTAIRE" ? `${V.base}/mois/${retrait.mois}` : `${V.base}/${retrait.mois}`);
                retire(`Bottin de ${moisFr(retrait.mois)} retiré de ce volet.`);
              } catch (e) {
                setErreur((e as Error).message);
              }
              setRetrait(null);
            }}
          >
            <Trash2 /> Retirer ce bottin
          </Bouton>
        </div>
      </Modale>
    </div>
  );
}

/**
 * Les personnes encore payées par la bourse (ouverte depuis la carte) : la liste et le RECAP, chacun
 * dans son onglet ; filtres département, cycle, nom ; Excel et PDF au modèle de la bourse.
 */
function PagePayes({ population, nombre, retour }: { population: Population; nombre: number | null; retour: () => void }) {
  const V = VOLETS[population];
  const { refs } = useSession();
  const config = useConfigEnrolement();
  const [onglet, setOnglet] = useState<"LISTE" | "RECAP">("LISTE");
  const [filtre, setFiltre] = useState({ departement: "", cycle: "", q: "" });
  // Le nom tapé part au serveur après une courte pause
  const [nom, setNom] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setFiltre((f) => (f.q === nom.trim() ? f : { ...f, q: nom.trim() })), 400);
    return () => clearTimeout(t);
  }, [nom]);
  const r = useApi<Classeur>(`${V.base}/listes/payes${qs({ format: "modele", apercu: 1, ...filtre })}`);
  const recap = r.donnees?.feuilles.find((f): f is FeuilleRecap => f.type === "RECAP");
  const liste = r.donnees?.feuilles.find((f): f is FeuilleListe => f.type === "LISTE");
  const personnes = liste?.blocs.reduce((s, b) => s + b.lignes.length, 0) ?? 0;
  const sansCycle = liste?.blocs.flatMap((b) => b.lignes).filter((l) => !l.cycle) ?? [];
  const total = recap ? recap.departements.flatMap((d) => d.cycles).reduce((s, c) => s + c.effectif * c.montant, 0) : 0;
  const filtres = Object.values(filtre).filter(Boolean).length;
  return (
    <div className="space-y-5">
      <div>
        <button type="button" onClick={retour} className="text-[13px] font-medium text-marque-700 hover:underline">
          ← Pointage du bottin
        </button>
      </div>
      <EnTete
        titre={`${V.pluriel} encore payés par la bourse`}
        sousTitre={recap ? `${recap.periode.trim()} : la période est celle du dernier bottin importé.` : "La période est celle du dernier bottin importé."}
        actions={<Impressions liste="payes" population={population} params={filtre} nomFichier={r.donnees?.nomFichier} vide={!personnes} />}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Chiffre icone={<V.icone />} ton={population === "COMMUNAUTAIRE" ? "jaune" : undefined} libelle="Personnes payées" valeur={nombre === null || !r.donnees ? <EnCalcul /> : nf.format(filtres ? personnes : nombre)} detail={filtres ? "dans ce qui est filtré" : "au registre, en bourse"} />
        <Chiffre icone={<FileSearch />} ton="bleu" libelle="Montant du mois" valeur={!r.donnees ? <EnCalcul /> : fcfa(total)} detail="selon le RECAP" />
        <Chiffre icone={<Users />} ton="gris" libelle="Départements" valeur={!r.donnees ? <EnCalcul /> : nf.format(recap?.departements.filter((d) => d.cycles.some((c) => c.effectif)).length ?? 0)} detail="avec au moins une personne" />
      </div>
      <Carte>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <Segments
            valeur={onglet}
            changer={setOnglet}
            options={[
              { valeur: "LISTE", libelle: `La liste${r.donnees ? ` (${nf.format(personnes)})` : ""}` },
              { valeur: "RECAP", libelle: "Le RECAP" },
            ]}
          />
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-3">
            <Champ libelle="Département">
              <Liste value={filtre.departement} onChange={(e) => setFiltre({ ...filtre, departement: e.target.value })} vide="Tous" options={refs.departements.map((d) => ({ valeur: String(d.id), libelle: d.nom }))} />
            </Champ>
            <Champ libelle="Cycle">
              <Liste value={filtre.cycle} onChange={(e) => setFiltre({ ...filtre, cycle: e.target.value })} vide="Tous" options={categoriesDe(config.donnees?.configuration, population).map((c) => ({ valeur: c.code, libelle: c.libelle }))} />
            </Champ>
            <Champ libelle="Nom">
              <Saisie value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom ou prénom" />
            </Champ>
          </div>
        </div>
        {r.erreur && !r.donnees ? (
          <Alerte>{r.erreur}</Alerte>
        ) : !r.donnees ? (
          <Chargement texte="Préparation de la liste…" />
        ) : onglet === "RECAP" ? (
          recap ? <RecapEcran recap={recap} personnes={personnes} sansCycle={sansCycle} /> : <Vide>Pas de RECAP.</Vide>
        ) : liste ? (
          <ListeEcran feuille={liste} />
        ) : (
          <Vide>Personne dans cette liste.</Vide>
        )}
      </Carte>
    </div>
  );
}

/** Les boutons Excel et PDF d'une liste au modèle de la bourse (mêmes filtres qu'à l'écran). */
function Impressions({ liste, population, params, nomFichier, vide }: { liste: string; population: Population; params: Record<string, string | undefined>; nomFichier?: string; vide?: boolean }) {
  const V = VOLETS[population];
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const chemin = liste.startsWith("mois/") ? liste : `listes/${liste}`;
  async function excel() {
    setErreur(null);
    setOccupe(true);
    try {
      await api.telecharger(`${V.base}/${chemin}${qs({ format: "xlsx", ...params })}`, `${nomFichier ?? "Liste"}.xlsx`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }
  const pdf = liste.startsWith("mois/") ? qs({ population, mois: liste.slice(5), ...params }) : qs({ liste, population, ...params });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {erreur && <span className="text-[12px] text-red-700">{erreur}</span>}
      <Bouton disabled={vide || occupe} onClick={excel}>
        {occupe ? <Loader2 className="animate-spin" /> : <Download />} Excel
      </Bouton>
      <Bouton disabled={vide} onClick={() => window.open(`/impression/bottin-listes${pdf}`, "_blank")}>
        <Printer /> PDF
      </Bouton>
    </div>
  );
}

/** Dépôt d'un fichier de la Solde dans ce volet : vérifié d'abord, puis enregistré et ouvert. */
function ImportBottinModale({ population, fermer, fait }: { population: Population; fermer: () => void; fait: (mois: string) => void }) {
  const V = VOLETS[population];
  const [moisImport, setMoisImport] = useState(moisPrecedent());
  const [rapport, setRapport] = useState<Rapport | null>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function importer(f: File, essai: boolean, m = moisImport) {
    setErreur(null);
    setEnvoi(true);
    try {
      const fd = new FormData();
      fd.append("fichier", f);
      const r = await api.post<Rapport>(`${V.base}/import?mois=${m}&essai=${essai ? 1 : 0}`, fd);
      if (essai) {
        setRapport(r);
        setFichier(f);
      } else fait(r.mois);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }
  const trouves = rapport?.retrouves?.[population];
  return (
    <Modale titre={`Importer un bottin : ${V.pluriel.toLowerCase()}`} ouverte fermer={fermer} large>
      <p className="mb-4 text-[13px] text-zinc-600">
        Le PDF <strong>« Liste des agents pris en charge »</strong> se dépose tel quel ; un Excel convient aussi (nom, et matricule ou date de naissance). Seuls les {V.pluriel.toLowerCase()} y sont cherchés. Plusieurs fichiers peuvent compléter le même mois.
      </p>
      <div className="mb-4 max-w-xs">
        <Champ libelle="Mois du premier salaire (mois payé par ce bottin)" aide="La bourse s’arrête à la fin du mois précédent. Pour le PDF de la Solde, le système lit sa date d’édition et vous prévient si elle ne correspond pas.">
          <ChoixMois value={moisImport} onChange={setMoisImport} />
        </Champ>
      </div>
      <ZoneFichier accept=".pdf,.xlsx" envoi={envoi} envoyer={(f) => importer(f, true)} libelleBouton="Vérifier le fichier" aide="PDF « Liste des agents pris en charge » de la Solde, ou fichier Excel (.xlsx)" />
      {erreur && (
        <div className="mt-4">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {rapport && (
        <div className="mt-4 space-y-3 rounded-2xl bg-zinc-50 p-4 text-[13px]">
          <div>
            <strong>{nf.format(rapport.lues)}</strong> personne(s) lue(s) pour {moisFr(rapport.mois)} : {nf.format(rapport.nouvelles)} nouvelle(s)
            {rapport.remplacees ? `, ${nf.format(rapport.remplacees)} déjà importée(s) ce mois (remplacée(s))` : ""}
            {rapport.enDoubleDansLeFichier ? `, ${nf.format(rapport.enDoubleDansLeFichier)} en double dans le fichier` : ""}
            {rapport.sansMatricule ? `, ${nf.format(rapport.sansMatricule)} sans matricule` : ""}.
          </div>
          <div className="text-[12px] text-zinc-600">Colonnes reconnues : {rapport.colonnes.map((c) => COLONNES[c] ?? c).join(", ")}.</div>
          {rapport.editeLe && (
            <div className="text-[12px] text-zinc-600">
              Le PDF a été <strong>édité le {dateFr(rapport.editeLe)}</strong> par la Solde.
            </div>
          )}
          {rapport.editeLe && rapport.editeLe.slice(0, 7) !== rapport.mois && (
            <Alerte ton="jaune">
              <div className="space-y-2">
                <p>
                  Vous avez choisi <strong>{moisFr(rapport.mois)}</strong>, mais ce PDF a été édité en <strong>{moisFr(rapport.editeLe.slice(0, 7))}</strong>. Le mois choisi est celui du premier salaire : la bourse s’arrêtera
                  à la fin du mois précédent. Vérifiez le bon mois avant d’enregistrer.
                </p>
                <Bouton
                  disabled={!fichier || envoi}
                  onClick={() => {
                    const m = rapport.editeLe!.slice(0, 7);
                    setMoisImport(m);
                    if (fichier) void importer(fichier, true, m);
                  }}
                >
                  Prendre {moisFr(rapport.editeLe.slice(0, 7))}
                </Bouton>
              </div>
            </Alerte>
          )}
          <div className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-doux">
            <V.icone className={cx("size-5 shrink-0", population === "COMMUNAUTAIRE" ? "text-or-700" : "text-marque-700")} />
            <div>
              <div className="text-[13px]">
                <strong className="text-base tabular-nums">{nf.format((trouves?.probables ?? 0) + (trouves?.aRegarder ?? 0))}</strong> {V.pluriel.toLowerCase()} encore payé(s) par la bourse dans ce fichier
              </div>
              <div className="text-[11px] text-zinc-500">
                {nf.format(trouves?.probables ?? 0)} probable(s) · {nf.format(trouves?.aRegarder ?? 0)} à regarder
              </div>
            </div>
          </div>
          {!!rapport.ignorees.length && <div className="text-[12px] text-zinc-500">Lignes ignorées (titres, totaux) : {rapport.ignorees.join(" · ")}</div>}
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton variante="principal" disabled={!rapport || !fichier || envoi} onClick={() => fichier && importer(fichier, false)}>
          {envoi ? <Loader2 className="animate-spin" /> : <Download />} Enregistrer et ouvrir ce bottin
        </Bouton>
      </div>
    </Modale>
  );
}

interface DetailMois {
  mois: string;
  fichiers: { id: number; nomFichier: string; garde: boolean; lignes: number; nouvelles: number; remplacees: number; importePar: string | null; importeLe: string }[];
  lignes: {
    id: number;
    nomComplet: string;
    matricule: string | null;
    dateNaissance: string | null;
    departement: string | null;
    grade: string | null;
    source: string | null;
    demande: number | null;
    etat: EtatDemande | null;
    personne: string | null;
    statut: string | null;
    controlePar: string | null;
    note: string | null;
  }[];
}
type OngletBottin = "A_TRAITER" | "A_REVOIR" | "SORTIS" | "ANNULEES" | "TOUT";
/** Sortie qui a pris effet (ou ancienne demande pas encore appliquée). */
const SORTIE_FAITE: EtatDemande[] = ["FAITE", "EN_COURS", "APPLIQUEE", "VALIDEE", "A_CONTROLER"];
const ANNULEE: EtatDemande[] = ["ANNULEE", "REJETEE"];
const A_REVOIR: EtatDemande[] = ["APPLIQUEE", "A_CONTROLER"];

/**
 * Un bottin ouvert (DGRHAS, 04/12/2026) : « Rechercher un nom » en haut, puis trois onglets : à traiter,
 * sortis (avec leur Excel et leur PDF), tout le fichier. Le contrôle a en plus « À revoir » et « Annulées ».
 */
function DetailBottin({
  population,
  mois,
  retour,
  resultats,
  enCours,
  gerer,
  lectureSeule,
  controle,
  apres,
  recherche,
  fenetre,
}: {
  population: Population;
  mois: string;
  retour: () => void;
  resultats: Resultat[];
  enCours: boolean;
  gerer: boolean;
  lectureSeule: boolean;
  /** Compte du contrôle : revoit les sorties faites. */
  controle: boolean;
  apres: () => Promise<void>;
  /** « Rechercher un nom » et les fenêtres d'opération (gérées par la page). */
  recherche: ReactNode;
  fenetre: ReactNode;
}) {
  const V = VOLETS[population];
  const d = useApi<DetailMois>(/^\d{4}-(0[1-9]|1[0-2])$/.test(mois) ? `${V.base}/mois/${mois}` : null);
  // Rien à traiter : on ouvre tout le fichier, avec la suite donnée à chacun
  const [onglet, setOnglet] = useState<OngletBottin>(enCours || resultats.length ? "A_TRAITER" : "TOUT");
  // Revue sur place (comptes du contrôle)
  const [coches, setCoches] = useState<Set<number>>(new Set());
  const [annulation, setAnnulation] = useState(false);
  const [motif, setMotif] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const cocher = onglet === "A_REVOIR" && controle;
  async function decider(decision: "VALIDER" | "REFUSER", note = "") {
    setProbleme(null);
    setOccupe(true);
    try {
      const r = await api.post<{ faites: number; erreurs: string[] }>(`${V.base}/demandes/decision`, { ids: [...coches], decision, note });
      setMessage(decision === "VALIDER" ? `${r.faites} sortie(s) confirmée(s).` : `${r.faites} sortie(s) annulée(s) : ces personnes reviennent dans le registre.`);
      if (r.erreurs.length) setProbleme(`Non traitées : ${r.erreurs.join(" · ")}`);
      setCoches(new Set());
      setAnnulation(false);
      setMotif("");
      await recharger();
    } catch (e) {
      setProbleme((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }
  const [cherche, setCherche] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const lignes = d.donnees?.lignes ?? [];
  const aTraiter = new Set(resultats.map((r) => r.ligne.id));
  const dans = (etats: EtatDemande[]) => lignes.filter((l) => l.etat && etats.includes(l.etat)).length;
  // Recherche souple (sons, fautes, ordre des mots, accents) sur le nom au bottin et le nom au registre ; le matricule tel quel
  const requete = useMemo(() => (cherche.trim() ? preparer(cherche) : null), [cherche]);
  const prepares = useMemo(() => new Map((d.donnees?.lignes ?? []).map((l) => [l.id, [preparer(l.nomComplet), l.personne ? preparer(l.personne) : null] as const])), [d.donnees]);
  const correspond = (l: DetailMois["lignes"][number]) => {
    if (!requete?.sons.length) return true;
    const m = cherche.replace(/\s+/g, "").toUpperCase();
    if (l.matricule && m.length >= 3 && l.matricule.toUpperCase().includes(m)) return true;
    const [a, b] = prepares.get(l.id) ?? [preparer(l.nomComplet), null];
    return noter(requete, a) >= 0.6 || (!!b && noter(requete, b) >= 0.6);
  };
  const filtreOnglet: Partial<Record<OngletBottin, EtatDemande[]>> = { A_REVOIR, SORTIS: SORTIE_FAITE, ANNULEES: ANNULEE };
  const visibles = lignes.filter((l) => (onglet === "TOUT" || (!!l.etat && !!filtreOnglet[onglet]?.includes(l.etat))) && correspond(l));
  const AFFICHEES = 200;
  const recharger = async () => {
    await apres();
    d.recharger();
  };
  const options: { valeur: OngletBottin; libelle: string }[] = [
    { valeur: "A_TRAITER", libelle: `À traiter (${enCours ? "…" : resultats.length})` },
    ...(controle ? [{ valeur: "A_REVOIR" as const, libelle: `À revoir (${dans(A_REVOIR)})` }] : []),
    { valeur: "SORTIS", libelle: `Sortis (${dans(SORTIE_FAITE)})` },
    ...(controle ? [{ valeur: "ANNULEES" as const, libelle: `Annulées (${dans(ANNULEE)})` }] : []),
    { valeur: "TOUT", libelle: `Tout le fichier (${nf.format(lignes.length)})` },
  ];
  // Un mois tapé dans l'adresse sans bottin importé (ou mal écrit) : on le dit, sans écran vide
  const moisValide = /^\d{4}-(0[1-9]|1[0-2])$/.test(mois);
  if (!moisValide || (d.erreur && !d.donnees))
    return (
      <div className="space-y-5">
        <div>
          <button type="button" onClick={retour} className="text-[13px] font-medium text-marque-700 hover:underline">
            ← Tous les bottins
          </button>
        </div>
        <EnTete titre="Bottin introuvable" />
        <Alerte ton="jaune">
          {moisValide ? d.erreur : `« ${mois} » n’est pas un mois.`} Ouvrez un bottin depuis la liste des bottins importés.
        </Alerte>
        <Bouton onClick={retour}>Voir les bottins importés</Bouton>
      </div>
    );
  return (
    <div className="space-y-5">
      <div>
        <button type="button" onClick={retour} className="text-[13px] font-medium text-marque-700 hover:underline">
          ← Tous les bottins
        </button>
      </div>
      <EnTete
        titre={`Bottin de ${moisFr(mois)} : ${V.pluriel.toLowerCase()}`}
        sousTitre={`Mois du premier salaire : la bourse s’arrête à la fin du mois précédent. « À traiter » : les ${V.pluriel.toLowerCase()} encore payés par la bourse retrouvés dans ce bottin.`}
      />
      {d.donnees && (
        <div className="flex flex-wrap gap-2 text-[12px] text-zinc-600">
          {d.donnees.fichiers.length ? (
            d.donnees.fichiers.map((f) => (
              <span key={f.id} className="rounded-xl bg-white px-3 py-2 shadow-doux">
                <strong>{f.nomFichier}</strong> · {nf.format(f.lignes)} personne(s) · déposé le {jour(f.importeLe)}
                {f.importePar ? ` par ${f.importePar}` : ""}
              </span>
            ))
          ) : (
            <span className="rounded-xl bg-white px-3 py-2 shadow-doux">{nf.format(lignes.length)} personne(s) lue(s) (bottin importé avant le 03/12/2026)</span>
          )}
        </div>
      )}
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {recherche}
      <Segments
        valeur={onglet}
        changer={(v) => {
          setOnglet(v);
          setCoches(new Set());
        }}
        options={options}
      />
      {onglet === "A_TRAITER" ? (
        <Retrouves population={population} resultats={resultats} enCours={enCours} gerer={gerer} lectureSeule={lectureSeule} apres={recharger} message={setMessage} />
      ) : (
        <Carte>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-64 max-w-md flex-1">
              <Saisie value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Filtrer cette liste : un nom ou un matricule" aria-label="Filtrer cette liste" />
            </div>
            {/* Les sortis de ce bottin, au modèle de la bourse (feuille RETRAITS) */}
            {onglet === "SORTIS" && <Impressions liste={`mois/${mois}`} population={population} params={{ sorties: "1", q: cherche.trim() || undefined }} nomFichier={`Bottin ${moisFr(mois)} - sortis`} vide={!visibles.length} />}
          </div>
          {d.erreur && !d.donnees ? (
            <Alerte>{d.erreur}</Alerte>
          ) : !d.donnees ? (
            <Chargement texte="Lecture du bottin…" />
          ) : !visibles.length ? (
            <Vide>Personne ici.</Vide>
          ) : (
            <>
              {probleme && (
                <div className="mb-3">
                  <Alerte>{probleme}</Alerte>
                </div>
              )}
              {visibles.length > AFFICHEES && <p className="mb-2 text-[12px] text-zinc-500">Les {AFFICHEES} premières personnes sur {nf.format(visibles.length)} : cherchez un nom pour trouver les autres.</p>}
              <Tableau>
                <thead>
                  <tr>
                    {cocher && (
                      <th>
                        <input
                          type="checkbox"
                          className="size-4 accent-marque-600"
                          aria-label="Tout cocher"
                          checked={visibles.every((l) => !l.demande || coches.has(l.demande))}
                          onChange={(e) => setCoches(new Set(e.target.checked ? visibles.flatMap((l) => (l.demande ? [l.demande] : [])) : []))}
                        />
                      </th>
                    )}
                    <th>Dans le fichier de la Solde</th>
                    <th>Notre registre</th>
                    <th>Suite donnée</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.slice(0, AFFICHEES).map((l) => (
                    <tr key={l.id}>
                      {cocher && (
                        <td>
                          {l.demande && (
                            <input
                              type="checkbox"
                              className="size-4 accent-marque-600"
                              aria-label={`Cocher ${l.nomComplet}`}
                              checked={coches.has(l.demande)}
                              onChange={(e) => {
                                const n = new Set(coches);
                                if (e.target.checked) n.add(l.demande!);
                                else n.delete(l.demande!);
                                setCoches(n);
                              }}
                            />
                          )}
                        </td>
                      )}
                      <td>
                        <div className="font-medium">{l.nomComplet}</div>
                        <div className="text-[11px] text-zinc-500">
                          {l.matricule ? `Matricule ${l.matricule}` : "Sans matricule"} · {dateFr(l.dateNaissance)} · {l.departement ?? "—"}
                          {l.grade && ` · ${l.grade}`}
                        </div>
                      </td>
                      <td className="text-[12px]">{l.personne ?? (aTraiter.has(l.id) ? <Badge ton="bleu">retrouvé, à traiter</Badge> : <span className="text-zinc-400">—</span>)}</td>
                      <td className="text-[12px]">
                        {l.etat ? (
                          ANNULEE.includes(l.etat) ? (
                            <Badge ton="rouge">Sortie annulée</Badge>
                          ) : (
                            <>
                              <Badge ton="vert">Sorti</Badge>
                              <span className="ml-1 text-zinc-500">→ {l.statut === "CONTRACTUEL" ? "contractuel" : "fonctionnaire"}</span>
                              {controle && A_REVOIR.includes(l.etat) && (
                                <span className="ml-1">
                                  <Badge ton="jaune">{ETATS[l.etat].libelle}</Badge>
                                </span>
                              )}
                            </>
                          )
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                        {l.controlePar && <div className="text-[11px] text-zinc-500">revue par {l.controlePar}</div>}
                        {l.note && <div className="text-[11px] text-zinc-600">« {l.note} »</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
              {cocher && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Bouton variante="principal" disabled={!coches.size || occupe} onClick={() => decider("VALIDER")}>
                    {occupe ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Confirmer ({coches.size})
                  </Bouton>
                  <Bouton disabled={!coches.size || occupe} onClick={() => setAnnulation(true)}>
                    <XCircle /> Annuler ({coches.size})
                  </Bouton>
                  <span className="text-[12px] text-zinc-500">Ces sorties ont déjà pris effet. Annuler : la personne revient dans le registre, sa bourse reprend et sa fiche du personnel redevient comme avant.</span>
                </div>
              )}
            </>
          )}
        </Carte>
      )}
      {fenetre}
      <Modale titre={`Annuler ${coches.size} sortie(s)`} ouverte={annulation} fermer={() => setAnnulation(false)}>
        <p className="mb-3 text-[13px] text-zinc-600">Chaque personne revient dans le registre, comme avant la sortie. Dites pourquoi.</p>
        <Zone value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. pas la même personne : date de naissance différente" />
        <div className="mt-5 flex justify-end gap-2">
          <Bouton onClick={() => setAnnulation(false)}>Fermer</Bouton>
          <Bouton variante="danger" disabled={occupe || motif.trim().length < 3} onClick={() => decider("REFUSER", motif)}>
            Annuler les sorties
          </Bouton>
        </div>
      </Modale>
    </div>
  );
}

/** Les personnes encore payées par la bourse retrouvées dans un bottin : cocher, puis les sortir du registre. */
function Retrouves({
  population,
  resultats,
  enCours,
  gerer,
  lectureSeule,
  apres,
  message,
}: {
  population: Population;
  resultats: Resultat[];
  enCours: boolean;
  gerer: boolean;
  lectureSeule: boolean;
  apres: () => Promise<void>;
  message: (m: string) => void;
}) {
  const V = VOLETS[population];
  const [filtre, setFiltre] = useState<"PROBABLE" | "POSSIBLE" | "TOUS">("TOUS");
  const [coches, setCoches] = useState<Set<string>>(new Set());
  // Statut choisi pour chaque personne cochée (sinon : la proposition du système)
  const [statuts, setStatuts] = useState<Record<string, "FONCTIONNAIRE" | "CONTRACTUEL">>({});
  const [ecart, setEcart] = useState<Resultat | null>(null);
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  // Enregistrement en cours : bouton bloqué, pas de double clic
  const [occupe, setOccupe] = useState<string | null>(null);
  const visibles = resultats.filter((r) => filtre === "TOUS" || r.certitude === filtre);
  const probables = resultats.filter((r) => r.certitude === "PROBABLE").length;
  return (
    <Carte>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segments
          valeur={filtre}
          changer={(v) => {
            setFiltre(v);
            setCoches(new Set());
          }}
          options={[
            { valeur: "TOUS", libelle: `Tous (${resultats.length})` },
            { valeur: "PROBABLE", libelle: `Probables (${probables})` },
            { valeur: "POSSIBLE", libelle: `À regarder (${resultats.length - probables})` },
          ]}
        />
        <span className="text-[12px] text-zinc-500">
          <Badge ton="vert">probable</Badge> même nom + même date ou même département · <Badge ton="jaune">à regarder</Badge> nom proche seulement
        </span>
      </div>
      {erreur && (
        <div className="mb-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {enCours ? (
        <Chargement texte={`Recherche des ${V.pluriel.toLowerCase()} dans le bottin…`} />
      ) : !visibles.length ? (
        <Vide>{resultats.length ? "Aucune personne dans ce filtre." : `Plus aucun ${V.seul} à traiter dans ce bottin : ceux déjà sortis sont dans « Sortis ».`}</Vide>
      ) : (
        <>
          <Tableau>
            <thead>
              <tr>
                {gerer && (
                  <th>
                    <input
                      type="checkbox"
                      className="size-4 accent-marque-600"
                      aria-label="Tout cocher"
                      checked={visibles.every((r) => coches.has(r.volontaire.id))}
                      onChange={(e) => setCoches(new Set(e.target.checked ? visibles.map((r) => r.volontaire.id) : []))}
                    />
                  </th>
                )}
                <th>{V.pluriel.slice(0, -1)} (notre registre)</th>
                <th>Dans le fichier de la Solde</th>
                <th>Devient</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visibles.map((r) => (
                <tr key={r.volontaire.id}>
                  {gerer && (
                    <td>
                      <input
                        type="checkbox"
                        className="size-4 accent-marque-600"
                        aria-label={`Cocher ${r.volontaire.nomComplet}`}
                        checked={coches.has(r.volontaire.id)}
                        onChange={(e) => {
                          const n = new Set(coches);
                          if (e.target.checked) n.add(r.volontaire.id);
                          else n.delete(r.volontaire.id);
                          setCoches(n);
                        }}
                      />
                    </td>
                  )}
                  <td>
                    <div className="font-medium">{r.volontaire.nomComplet}</div>
                    <div className="text-[11px] text-zinc-500">
                      {dateFr(r.volontaire.dateNaissance)} · {r.volontaire.departement ?? "—"}
                      {r.volontaire.etablissement && ` · ${r.volontaire.etablissement}`}
                      {r.volontaire.vague && ` · ${r.volontaire.vague}`}
                    </div>
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{r.ligne.nomComplet}</span>
                      <Badge ton={r.certitude === "PROBABLE" ? "vert" : "jaune"}>{r.certitude === "PROBABLE" ? "probable" : "à regarder"}</Badge>
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {r.ligne.matricule ? `Matricule ${r.ligne.matricule}` : "Sans matricule"} · {dateFr(r.ligne.dateNaissance)}
                      {r.memeNaissance && " (même date)"} · {r.ligne.departement ?? "—"}
                      {r.memeDepartement && " (même département)"}
                      {r.ligne.indice && ` · indice ${r.ligne.indice}`}
                      {r.ligne.brut && ` · ${fcfa(r.ligne.brut)}`}
                      {r.autres > 0 && ` · ${r.autres} autre(s) homonyme(s) dans le bottin`}
                    </div>
                  </td>
                  <td className="min-w-48">
                    {gerer ? (
                      <select
                        aria-label="Statut dans la base du personnel"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-[12px] font-medium"
                        value={statuts[r.volontaire.id] ?? r.proposition.statut}
                        onChange={(e) => setStatuts({ ...statuts, [r.volontaire.id]: e.target.value as "FONCTIONNAIRE" | "CONTRACTUEL" })}
                      >
                        <option value="FONCTIONNAIRE">Fonctionnaire</option>
                        <option value="CONTRACTUEL">Contractuel</option>
                      </select>
                    ) : (
                      <span className="text-[12px] font-medium">{r.proposition.statut === "CONTRACTUEL" ? "Contractuel" : "Fonctionnaire"}</span>
                    )}
                    <div className="mt-1 text-[11px] leading-snug text-zinc-500">
                      {statuts[r.volontaire.id] && statuts[r.volontaire.id] !== r.proposition.statut ? "Changé à la main. " : "Proposé : "}
                      {r.proposition.explication}
                    </div>
                  </td>
                  <td>
                    {!lectureSeule && (
                      <Bouton variante="discret" onClick={() => setEcart(r)}>
                        Pas la même personne
                      </Bouton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tableau>
          {gerer && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Bouton
                variante="principal"
                disabled={!coches.size || !!occupe}
                onClick={async () => {
                  const choix = visibles
                    .filter((r) => coches.has(r.volontaire.id))
                    .map((r) => ({ volontaireId: r.volontaire.id, ligneId: r.ligne.id, statut: statuts[r.volontaire.id] ?? r.proposition.statut }));
                  if (!(await demander(`Sortir ${choix.length} ${V.seul}(s) du registre ? Leur bourse s’arrête et leur fiche du personnel prend le statut choisi et le matricule du bottin.`, "Sortir du registre"))) return;
                  setErreur(null);
                  setOccupe(`Sortie de ${choix.length} personne(s)…`);
                  try {
                    const res = await api.post<{ demandes: number; erreurs: string[] }>(`${V.base}/sortie`, { choix });
                    message(`${res.demandes} ${V.seul}(s) sorti(s) du registre : bourse arrêtée, fiche du personnel à jour.${res.erreurs.length ? ` Pas sortis : ${res.erreurs.join(" · ")}` : ""}`);
                    setCoches(new Set());
                    await apres();
                  } catch (e) {
                    setErreur((e as Error).message);
                  } finally {
                    setOccupe(null);
                  }
                }}
              >
                {occupe ? <Loader2 className="animate-spin" /> : <UserMinus />} {occupe ?? `Sortir du registre (${coches.size})`}
              </Bouton>
              <span className="text-[12px] text-zinc-500">La personne sort du registre et devient fonctionnaire ou contractuelle.</span>
            </div>
          )}
        </>
      )}
      <Modale titre="Pas la même personne" ouverte={!!ecart} fermer={() => setEcart(null)}>
        <p className="mb-3 text-[13px] text-zinc-600">
          {ecart?.volontaire.nomComplet} ne sera plus proposé, sauf s’il est retrouvé dans un bottin importé plus tard. Dites ce que vous avez vérifié.
        </p>
        <Zone value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. dates de naissance différentes, homonyme d’un autre département" />
        <div className="mt-5 flex justify-end gap-2">
          <Bouton onClick={() => setEcart(null)}>Annuler</Bouton>
          <Bouton
            variante="principal"
            disabled={!!occupe || note.trim().length < 5}
            onClick={async () => {
              setErreur(null);
              setOccupe("Enregistrement…");
              try {
                await api.post(`${V.base}/ecart/${ecart!.volontaire.id}`, { note });
                setEcart(null);
                setNote("");
                await apres();
              } catch (e) {
                setErreur((e as Error).message);
                setEcart(null);
              } finally {
                setOccupe(null);
              }
            }}
          >
            {occupe ? (
              <>
                <Loader2 className="animate-spin" /> {occupe}
              </>
            ) : (
              "Confirmer"
            )}
          </Bouton>
        </div>
      </Modale>
      {confirmation}
    </Carte>
  );
}

/**
 * Les opérations du volet, les plus récentes d'abord, un onglet par type (DGRHAS, 04/12/2026 : les
 * sorties au bottin sont des retraits, motif « recruté à la Fonction publique » ; chaque onglet
 * s'imprime en Excel et en PDF). Le compte qui pointe peut défaire sa propre opération. Le compte
 * du contrôle les revoit : confirmer, ou annuler (la personne redevient comme avant).
 */
function Operations({
  population,
  lectureSeule,
  donnees,
  erreur,
  apres,
  message,
}: {
  population: Population;
  lectureSeule: boolean;
  donnees: ReponseDemandes | null | undefined;
  erreur: string | null | undefined;
  apres: () => Promise<void>;
  message: (m: string) => void;
}) {
  const V = VOLETS[population];
  const controle = !!donnees?.peutValider && !lectureSeule;
  // Par type d'opération ; le contrôle choisit aussi l'état de revue
  const [type, setType] = useState<"TOUT" | "RETRAIT" | "TRANSFERT" | "REINTEGRATION" | "AJOUT">("TOUT");
  const [choixEtat, setChoixEtat] = useState<"A_REVOIR" | "VALIDEE" | "ANNULEES" | "TOUT" | null>(null);
  const etat = controle ? (choixEtat ?? "A_REVOIR") : "TOUT";
  const [cherche, setCherche] = useState("");
  const [coches, setCoches] = useState<Set<number>>(new Set());
  const [annulation, setAnnulation] = useState(false);
  const [motif, setMotif] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  const toutes = useMemo(() => donnees?.demandes ?? [], [donnees]);
  // Onglet Retraits : TOUS les retirés du registre, même sortis ailleurs que par le pointage (états de
  // paiement, registre) ; ceux du pointage gardent leur auteur et « Défaire » (DGRHAS, 04/12/2026)
  const registre = useApi<Classeur>(`${V.base}/listes/sortis${qs({ format: "modele" })}`);
  const retires = useMemo(() => {
    const f = registre.donnees?.feuilles.find((x): x is FeuilleRetraits => x.type === "RETRAITS" && x.nom === "RETRAITS");
    const cle = (d: string) => (/^\d{2}\/\d{2}\/\d{4}$/.test(d) ? d.split("/").reverse().join("-") : "");
    return [...(f?.lignes ?? [])].sort((a, b) => cle(b.date).localeCompare(cle(a.date)));
  }, [registre.donnees]);
  const parPointage = useMemo(() => {
    const m = new Map<string, Demande>();
    for (const d of toutes) if ((d.type === "RETRAIT" || d.type === "SORTIE") && d.volontaireId && !ANNULEE.includes(d.etat) && !m.has(d.volontaireId)) m.set(d.volontaireId, d);
    return m;
  }, [toutes]);
  const DE_TYPE: Record<typeof type, (d: Demande) => boolean> = {
    TOUT: () => true,
    // Une sortie au bottin est un retrait (motif : recruté à la Fonction publique)
    RETRAIT: (d) => d.type === "RETRAIT" || d.type === "SORTIE",
    TRANSFERT: (d) => d.type === "TRANSFERT",
    REINTEGRATION: (d) => d.type === "REINTEGRATION",
    AJOUT: (d) => d.type === "AJOUT",
  };
  const D_ETAT: Record<string, (d: Demande) => boolean> = {
    TOUT: () => true,
    A_REVOIR: (d) => A_REVOIR.includes(d.etat),
    VALIDEE: (d) => d.etat === "VALIDEE",
    ANNULEES: (d) => ANNULEE.includes(d.etat),
  };
  const types: { valeur: typeof type; libelle: string; liste: string }[] = [
    { valeur: "TOUT", libelle: "Toutes", liste: "operations" },
    { valeur: "RETRAIT", libelle: "Retraits", liste: "sortis" },
    { valeur: "TRANSFERT", libelle: "Changements de département", liste: "transferts" },
    { valeur: "REINTEGRATION", libelle: "Réintégrations", liste: "reintegrations" },
    ...(population === "VOLONTAIRE" ? [{ valeur: "AJOUT" as const, libelle: "Ajouts", liste: "ajoutes" }] : []),
  ];
  const requete = useMemo(() => (cherche.trim() ? preparer(cherche) : null), [cherche]);
  const dansEtat = toutes.filter((d) => D_ETAT[etat](d));
  const visibles = dansEtat.filter((d) => DE_TYPE[type](d) && (!requete?.sons.length || noter(requete, preparer(d.nomComplet)) >= 0.6));
  const retiresVisibles = retires.filter((l) => !requete?.sons.length || noter(requete, preparer(l.nom)) >= 0.6);
  const AFFICHEES = 200;
  const cocher = controle && etat === "A_REVOIR";

  async function decider(decision: "VALIDER" | "REFUSER", note = "") {
    setProbleme(null);
    setOccupe(true);
    try {
      const r = await api.post<{ faites: number; erreurs: string[] }>(`${V.base}/demandes/decision`, { ids: [...coches], decision, note });
      message(decision === "VALIDER" ? `${r.faites} opération(s) confirmée(s).` : `${r.faites} opération(s) annulée(s) : ces personnes redeviennent comme avant.`);
      if (r.erreurs.length) setProbleme(`Non traitées : ${r.erreurs.join(" · ")}`);
      setCoches(new Set());
      setAnnulation(false);
      setMotif("");
      await apres();
    } catch (e) {
      setProbleme((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  async function defaire(d: Demande) {
    if (!(await demander(`Défaire « ${TYPE_DEMANDE[d.type].libelle.toLowerCase()} » de ${d.nomComplet} ? La personne redevient comme avant cette opération.`, "Défaire"))) return;
    setProbleme(null);
    try {
      await api.delete(`${V.base}/demandes/${d.id}`);
      message(`Opération défaite : ${d.nomComplet} redevient comme avant.`);
      await apres();
    } catch (e) {
      setProbleme((e as Error).message);
    }
  }

  return (
    <Carte
      titre="Opérations faites"
      actions={<Impressions liste={types.find((t) => t.valeur === type)?.liste ?? "operations"} population={population} params={{ q: cherche.trim() || undefined }} nomFichier={`${types.find((t) => t.valeur === type)?.libelle ?? "Opérations"} - ${V.pluriel.toLowerCase()}`} />}
    >
      {controle && type !== "RETRAIT" && (
        <div className="mb-3">
          <Segments
            valeur={etat}
            changer={(v) => {
              setChoixEtat(v);
              setCoches(new Set());
            }}
            options={[
              { valeur: "A_REVOIR" as const, libelle: "À revoir" },
              { valeur: "VALIDEE" as const, libelle: "Confirmées" },
              { valeur: "ANNULEES" as const, libelle: "Annulées" },
              { valeur: "TOUT" as const, libelle: "Toutes" },
            ].map((o) => ({ ...o, libelle: `${o.libelle} (${toutes.filter((d) => D_ETAT[o.valeur](d)).length})` }))}
          />
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segments
          valeur={type}
          changer={(v) => {
            setType(v);
            setCoches(new Set());
          }}
          options={types.map((t) => ({
            valeur: t.valeur,
            libelle: `${t.libelle} (${t.valeur === "RETRAIT" ? (registre.donnees ? nf.format(retires.length) : "…") : dansEtat.filter((d) => DE_TYPE[t.valeur](d)).length})`,
          }))}
        />
        <div className="w-full max-w-xs">
          <Saisie value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Filtrer par nom" aria-label="Filtrer par nom" />
        </div>
      </div>
      <p className="mb-3 text-[12px] text-zinc-500">
        {type === "RETRAIT"
          ? "Tous les retirés du registre, les plus récents d’abord : par le pointage, par les états de paiement ou au registre. « Défaire » : seulement vos propres retraits."
          : controle
          ? "Ces opérations ont déjà pris effet. Confirmez-les, ou annulez-les : la personne redevient comme avant (registre, bourse, fiche du personnel). Vous ne revoyez pas vos propres opérations."
          : "Le plus récent d’abord. « Défaire » remet la personne comme avant. Excel et PDF : la liste de l’onglet ouvert."}
      </p>
      {probleme && (
        <div className="mb-3">
          <Alerte>{probleme}</Alerte>
        </div>
      )}
      {type === "RETRAIT" ? (
        registre.erreur && !registre.donnees ? (
          <Alerte>Les retraits n’ont pas pu être chargés : {registre.erreur}</Alerte>
        ) : !registre.donnees ? (
          <Chargement texte="Chargement des retraits…" />
        ) : !retiresVisibles.length ? (
          <Vide>Aucun retrait ici.</Vide>
        ) : (
          <>
            {retiresVisibles.length > AFFICHEES && <p className="mb-2 text-[12px] text-zinc-500">Les {AFFICHEES} plus récents sur {nf.format(retiresVisibles.length)} : cherchez un nom pour trouver les autres, ou prenez l’Excel.</p>}
            <Tableau>
              <thead>
                <tr>
                  <th>Personne</th>
                  <th>Motif</th>
                  <th>Retiré le</th>
                  <th>Retiré par</th>
                </tr>
              </thead>
              <tbody>
                {retiresVisibles.slice(0, AFFICHEES).map((l, i) => {
                  const d = l.volontaireId ? parPointage.get(l.volontaireId) : undefined;
                  return (
                    <tr key={`${l.volontaireId ?? l.nom}-${i}`}>
                      <td>
                        <div className="font-medium">{l.nom}</div>
                        <div className="text-[11px] text-zinc-500">{[l.cycle, l.departement].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className="text-[12px]">{l.obs}</td>
                      <td className="whitespace-nowrap text-[12px]">{l.date || "—"}</td>
                      <td className="text-[12px]">
                        {d ? (
                          <>
                            {d.faitePar ?? "Pointage du bottin"}
                            <div className="text-[11px] text-zinc-500">le {jour(d.faiteLe)}</div>
                            {d.defaire && !lectureSeule && (
                              <div className="mt-1">
                                <Bouton variante="discret" onClick={() => defaire(d)}>
                                  <RotateCcw /> Défaire
                                </Bouton>
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            {l.par ?? <span className="text-zinc-500">—</span>}
                            {l.comment && <div className="text-[11px] text-zinc-500">{l.comment}</div>}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tableau>
          </>
        )
      ) : erreur && !donnees ? (
        <Alerte>Les opérations n’ont pas pu être chargées : {erreur}</Alerte>
      ) : !donnees ? (
        <Chargement texte="Chargement des opérations…" />
      ) : !visibles.length ? (
        <Vide>{etat === "A_REVOIR" && controle ? "Rien à revoir." : "Aucune opération ici."}</Vide>
      ) : (
        <>
          {visibles.length > AFFICHEES && <p className="mb-2 text-[12px] text-zinc-500">Les {AFFICHEES} plus récentes sur {nf.format(visibles.length)} : cherchez un nom pour trouver les autres.</p>}
          <Tableau>
            <thead>
              <tr>
                {cocher && (
                  <th>
                    <input
                      type="checkbox"
                      className="size-4 accent-marque-600"
                      aria-label="Tout cocher"
                      checked={visibles.every((d) => coches.has(d.id))}
                      onChange={(e) => setCoches(new Set(e.target.checked ? visibles.slice(0, AFFICHEES).map((d) => d.id) : []))}
                    />
                  </th>
                )}
                <th>Opération</th>
                <th>Personne</th>
                <th>Détail</th>
                <th>Faite par</th>
              </tr>
            </thead>
            <tbody>
              {visibles.slice(0, AFFICHEES).map((d) => {
                const x = d.donnees;
                const piece = (genre: "piece" | "presence" | "priseService", libelle: string) => (
                  <Bouton variante="discret" onClick={() => api.ouvrirFichier(`${V.base}/demandes/${d.id}/photo/${genre}`).catch((e: Error) => setProbleme(e.message))}>
                    <Camera /> {libelle}
                  </Bouton>
                );
                return (
                  <tr key={d.id}>
                    {cocher && (
                      <td>
                        <input
                          type="checkbox"
                          className="size-4 accent-marque-600"
                          aria-label={`Cocher l’opération de ${d.nomComplet}`}
                          checked={coches.has(d.id)}
                          onChange={(e) => {
                            const n = new Set(coches);
                            if (e.target.checked) n.add(d.id);
                            else n.delete(d.id);
                            setCoches(n);
                          }}
                        />
                      </td>
                    )}
                    <td className="whitespace-nowrap">
                      <Badge ton={TYPE_DEMANDE[d.type].ton}>{TYPE_DEMANDE[d.type].libelle}</Badge>
                      <div className="mt-1 text-[11px] text-zinc-500">n° {d.id}</div>
                    </td>
                    <td>
                      <div className="font-medium">{d.nomComplet}</div>
                      <div className="text-[11px] text-zinc-500">
                        {d.type === "AJOUT" ? `${x.genre === "F" ? "Femme" : "Homme"} · né(e) le ${dateFr(x.dateNaissance)}${x.lieuNaissance ? ` à ${x.lieuNaissance}` : ""}` : `né(e) le ${dateFr(x.dateNaissance)}`}
                        {x.departement && ` · ${x.departement}`}
                        {x.etablissement && ` · ${x.etablissement}`}
                      </div>
                    </td>
                    <td className="text-[12px]">
                      {d.type === "TRANSFERT" ? (
                        <>
                          <strong>{String(x.departement ?? "?")}</strong> → <strong>{String(x.versDepartement ?? "")}</strong>
                          {x.versEtablissement && ` (${x.versEtablissement})`} · {String(x.motifLibelle ?? "")} · à compter du {dateFr(x.date)}
                        </>
                      ) : d.type === "REINTEGRATION" ? (
                        <>
                          Retiré pour <strong>{String(x.motifSortieLibelle ?? "?")}</strong>
                          {x.dateSortie && ` le ${dateFr(x.dateSortie)}`} · reprise le <strong>{dateFr(x.date)}</strong>
                        </>
                      ) : d.type === "RETRAIT" ? (
                        <>
                          Motif : <strong>{String(x.motifLibelle ?? x.motif ?? "")}</strong> · à compter du {dateFr(x.date)}
                        </>
                      ) : d.type === "SORTIE" ? (
                        <>
                          Motif : <strong>recruté à la Fonction publique</strong> · au bottin : <strong>{String(x.nomBottin ?? "")}</strong>
                          {x.matricule ? `, matricule ${x.matricule}` : ", sans matricule"}
                          <div className="text-[11px] text-zinc-500">
                            Premier salaire {moisFr(String(x.mois ?? ""))} · devient {d.statut === "CONTRACTUEL" ? "contractuel" : "fonctionnaire"}
                          </div>
                        </>
                      ) : (
                        <>
                          Prise de service le {dateFr(x.datePriseService)}
                          {x.telephone && ` · ${x.telephone}`}
                          {x.diplome && <div className="text-[11px] text-zinc-500">Diplôme : {String(x.diplome)}{x.specialite ? ` · spécialité : ${String(x.specialite)}` : ""}</div>}
                        </>
                      )}
                      {x.explication && <div className="text-[11px] text-zinc-600">« {String(x.explication)} »</div>}
                      {(d.photos.presence || d.photos.priseService) && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {d.photos.presence && piece(d.type === "AJOUT" ? "presence" : "piece", d.type === "AJOUT" ? "Présence au poste" : "Pièce jointe")}
                          {d.photos.priseService && piece("priseService", "Prise de service")}
                        </div>
                      )}
                    </td>
                    <td className="text-[12px]">
                      {d.faitePar ?? "—"}
                      <div className="text-[11px] text-zinc-500">le {jour(d.faiteLe)}</div>
                      {/* Le contrôle seul voit où en est la revue, et seulement dans « Toutes » */}
                      {controle && etat === "TOUT" && (
                        <div className="mt-1">
                          <Badge ton={ETATS[d.etat].ton}>{ETATS[d.etat].libelle}</Badge>
                        </div>
                      )}
                      {controle && d.controlePar && (
                        <div className="mt-1 text-[11px] text-zinc-500">
                          {d.controlePar} le {jour(d.controleLe)}
                        </div>
                      )}
                      {d.note && <div className="text-[11px] text-zinc-600">« {d.note} »</div>}
                      {d.defaire && !lectureSeule && (
                        <div className="mt-1">
                          <Bouton variante="discret" onClick={() => defaire(d)}>
                            <RotateCcw /> Défaire
                          </Bouton>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>
          {cocher && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Bouton variante="principal" disabled={!coches.size || occupe} onClick={() => decider("VALIDER")}>
                {occupe ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Confirmer ({coches.size})
              </Bouton>
              <Bouton disabled={!coches.size || occupe} onClick={() => setAnnulation(true)}>
                <XCircle /> Annuler ({coches.size})
              </Bouton>
            </div>
          )}
        </>
      )}
      <Modale titre={`Annuler ${coches.size} opération(s)`} ouverte={annulation} fermer={() => setAnnulation(false)}>
        <p className="mb-3 text-[13px] text-zinc-600">
          Chaque personne redevient comme avant l’opération : registre, bourse, fiche du personnel. Une opération suivie d’une autre sur la même personne ne s’annule pas : annulez d’abord la plus récente. Dites pourquoi.
        </p>
        <Zone value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. pas la même personne : date de naissance différente" />
        <div className="mt-5 flex justify-end gap-2">
          <Bouton onClick={() => setAnnulation(false)}>Fermer</Bouton>
          <Bouton variante="danger" disabled={occupe || motif.trim().length < 3} onClick={() => decider("REFUSER", motif)}>
            Annuler les opérations
          </Bouton>
        </div>
      </Modale>
      {confirmation}
    </Carte>
  );
}

const AFFICHEES = 100;
const Plus = ({ n }: { n: number }) => (n > AFFICHEES ? <span className="text-zinc-500"> · les {AFFICHEES} premières ici, toutes dans l’Excel et le PDF</span> : null);

function RecapEcran({ recap, personnes, sansCycle = [] }: { recap: FeuilleRecap; personnes?: number; sansCycle?: FeuilleListe["blocs"][number]["lignes"] }) {
  const tous = recap.departements.flatMap((d) => d.cycles);
  const total = tous.reduce((s, c) => s + c.effectif * c.montant, 0);
  const comptes = tous.reduce((s, c) => s + c.effectif, 0);
  const horsRecap = personnes ? personnes - comptes : 0;
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold">
        RECAP · {recap.periode.trim()} : {nf.format(comptes)} personne(s), {fcfa(total)}
      </h3>
      {horsRecap > 0 && (
        <div className="mb-3">
          <Alerte ton="jaune">
            {nf.format(horsRecap)} personne(s) de la liste sans cycle renseigné : le RECAP ne les compte pas. Corrigez leur cycle au registre des volontaires.
            {sansCycle.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                {sansCycle.slice(0, 20).map((l, i) => (
                  <li key={i}>
                    <strong>{l.nom}</strong>
                    {l.departement ? ` · ${l.departement}` : ""}
                    {l.etablissement ? ` · ${l.etablissement}` : ""}
                  </li>
                ))}
                {sansCycle.length > 20 && <li>et {nf.format(sansCycle.length - 20)} autre(s), dans « La liste » (colonne Cycle vide).</li>}
              </ul>
            )}
          </Alerte>
        </div>
      )}
      <Tableau>
        <thead>
          <tr>
            <th>Département</th>
            <th>Cycle</th>
            <th className="text-right">Effectif</th>
            <th className="text-right">Montant / mois</th>
            <th className="text-right">Total du cycle</th>
            <th className="text-right">Total du département</th>
          </tr>
        </thead>
        <tbody>
          {/* Un département = un bloc : fond alterné et trait épais dessous, pour voir où il s'arrête (DGRHAS, 04/12/2026) */}
          {recap.departements.map((d, i) => {
            const fond = i % 2 ? "bg-zinc-50" : "bg-white";
            const fin = "border-b-2! border-zinc-400!";
            return d.cycles.map((c, k) => {
              const dernier = k === d.cycles.length - 1;
              const cellule = cx(fond, dernier ? fin : "border-zinc-200!");
              return (
                <tr key={`${d.nom}-${k}`}>
                  {k === 0 && (
                    <td rowSpan={d.cycles.length} className={cx(fond, fin, "align-middle font-semibold")}>
                      {d.nom}
                    </td>
                  )}
                  <td className={cx(cellule, "py-2! text-[12px]")}>{c.libelle}</td>
                  <td className={cx(cellule, "py-2! text-right tabular-nums")}>{c.effectif ? nf.format(c.effectif) : "—"}</td>
                  <td className={cx(cellule, "py-2! whitespace-nowrap text-right tabular-nums text-zinc-500")}>{fcfa(c.montant)}</td>
                  <td className={cx(cellule, "py-2! whitespace-nowrap text-right tabular-nums")}>{c.effectif ? fcfa(c.effectif * c.montant) : "—"}</td>
                  {k === 0 && (
                    <td rowSpan={d.cycles.length} className={cx(fond, fin, "whitespace-nowrap text-right align-middle font-semibold tabular-nums")}>
                      {fcfa(d.cycles.reduce((s, x) => s + x.effectif * x.montant, 0))}
                    </td>
                  )}
                </tr>
              );
            });
          })}
          <tr className="font-semibold">
            <td colSpan={2} className="bg-zinc-100">TOTAL GÉNÉRAL</td>
            <td className="bg-zinc-100 text-right tabular-nums">{nf.format(tous.reduce((s, c) => s + c.effectif, 0))}</td>
            <td className="bg-zinc-100" />
            <td className="bg-zinc-100" />
            <td className="whitespace-nowrap bg-zinc-100 text-right tabular-nums">{fcfa(total)}</td>
          </tr>
        </tbody>
      </Tableau>
      <p className="mt-2 text-[12px] text-zinc-600">{recap.arrete}</p>
    </section>
  );
}

function ListeEcran({ feuille }: { feuille: FeuilleListe }) {
  const n = feuille.blocs.reduce((s, b) => s + b.lignes.length, 0);
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold">
        {feuille.nom} : {nf.format(n)} personne(s)
      </h3>
      {!n ? (
        <Vide>Personne dans cette liste.</Vide>
      ) : (
        feuille.blocs.map((b, bi) => (
          <div key={bi} className="mb-4">
            {b.titre && <div className="mb-1 text-[12px] font-semibold text-zinc-600">{b.titre}</div>}
            <div className="mb-1 text-[12px]">
              <Plus n={b.lignes.length} />
            </div>
            <Tableau>
              <thead>
                <tr>
                  <th>N°</th>
                  <th>Nom et prénoms</th>
                  <th>Cycle</th>
                  <th>Département</th>
                  <th>Établissement</th>
                  <th>Vague</th>
                  <th className="text-right">Montant</th>
                  <th>Téléphone</th>
                  <th>Obs.</th>
                </tr>
              </thead>
              <tbody>
                {b.lignes.slice(0, AFFICHEES).map((l, i) => (
                  <tr key={i}>
                    <td className="tabular-nums text-zinc-500">{i + 1}</td>
                    <td className="font-medium">{l.nom}</td>
                    <td className="text-[12px]">{l.cycle || "—"}</td>
                    <td className="text-[12px]">{l.departement || "—"}</td>
                    <td className="text-[12px]">{l.etablissement || "—"}</td>
                    <td className="text-[12px]">{l.vague || "—"}</td>
                    <td className="text-right tabular-nums">{fcfa(l.montant)}</td>
                    <td className="text-[12px]">{l.telephone || "—"}</td>
                    <td className="text-[12px]">{l.obs || ""}</td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          </div>
        ))
      )}
    </section>
  );
}

/** Une personne d'un volet retrouvée par son nom (pour une opération). */
interface Trouve {
  id: string;
  nomComplet: string;
  dateNaissance: string | null;
  departement: string | null;
  etablissement: string | null;
  cycle: string | null;
  vague: string | null;
  /** Retirée : son motif et sa date de sortie. */
  motif?: string | null;
  dateSortie?: string | null;
  reintegrable?: boolean;
  /** Une ancienne demande sur cette personne est encore en cours (laquelle). */
  enAttente: string | null;
}

/** Les trois opérations sur une personne du registre : elles prennent effet tout de suite. */
export type GenreDemande = "RETRAIT" | "TRANSFERT" | "REINTEGRATION";
const GENRES: Record<GenreDemande, { titre: string; envoye: string; explique: string; chercher: string }> = {
  RETRAIT: {
    titre: "Retirer du registre",
    envoye: "{nom} est retiré du registre : sa bourse s’arrête.",
    explique: "Déserteur, décès, non partant… La personne sort du registre dès l’enregistrement. Le passage en fonctionnaire se fait par le bottin de la Solde.",
    chercher: "en bourse",
  },
  TRANSFERT: {
    titre: "Changer de département",
    envoye: "{nom} change de département : les listes et le RECAP le comptent dans le nouveau.",
    explique: "Ex. il quitte la Sangha pour Pointe-Noire (maladie, famille…). Son département change dès l’enregistrement : les listes et le RECAP le comptent dans le nouveau.",
    chercher: "en bourse",
  },
  REINTEGRATION: {
    titre: "Réintégrer",
    envoye: "{nom} est réintégré : la bourse reprend.",
    explique: "Pour une personne retirée qui revient (retour au poste, retrait par erreur…). La bourse reprend le mois de la reprise. Un décès ou un passage en fonctionnaire ne se réintègre pas.",
    chercher: "retirées",
  },
};

interface References {
  diplomes: { code: string; libelle: string; categorie: string | null }[];
  specialites?: string[];
  motifsTransfert: { code: string; libelle: string }[];
}

/**
 * Opération sur une personne du registre (DGRHAS, 03/12/2026 ; effet immédiat le 04/12/2026) : retrait (motif ; « Retiré par la
 * DDEPPSA » à expliquer), changement de département (motif et explication obligatoires) ou
 * réintégration d'un retiré (explication obligatoire). Le nom se cherche de façon souple. Ouverte
 * aussi depuis « Où en est un nom ? », la personne déjà choisie.
 */
function DemandePersonne({ genre, population, personne, fermer, apres }: { genre: GenreDemande; population: Population; personne?: Trouve; fermer: () => void; apres: (message: string) => void }) {
  const V = VOLETS[population];
  const G = GENRES[genre];
  const { refs } = useSession();
  const config = useConfigEnrolement();
  const references = useApi<References>(genre === "TRANSFERT" ? `${V.base}/references` : null);
  const [q, setQ] = useState("");
  const [trouves, setTrouves] = useState<Trouve[] | null>(null);
  const [choisi, setChoisi] = useState<Trouve | null>(personne ?? null);
  const [motif, setMotif] = useState("");
  const [departement, setDepartement] = useState("");
  const [etablissement, setEtablissement] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [explication, setExplication] = useState("");
  const [piece, setPiece] = useState<File | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    let actif = true;
    const t = setTimeout(() => {
      if (q.trim().length < 3) return setTrouves(null);
      api
        .get<Trouve[]>(`${V.base}/recherche${qs({ q, statut: genre === "REINTEGRATION" ? "SORTI" : undefined })}`)
        .then((d) => actif && setTrouves(d))
        .catch((e: Error) => actif && setErreur(e.message));
    }, 400);
    return () => {
      actif = false;
      clearTimeout(t);
    };
  }, [q, V.base, genre]);
  // Le passage en fonctionnaire se fait par le bottin de la Solde, pas ici
  const motifsRetrait = (config.donnees?.configuration.motifsSortie ?? []).filter((m) => m.actif && m.code !== "RECRUTE_FP");
  const explicationObligatoire = genre !== "RETRAIT" || motif === "RETIRE_DDEPPSA";
  const bloque = choisi?.enAttente ? `Une opération (${choisi.enAttente}) est déjà en cours sur cette personne.` : choisi && genre === "REINTEGRATION" && choisi.reintegrable === false ? `Retiré pour « ${choisi.motif} » : la réintégration n’est pas permise.` : null;
  const manque = !choisi
    ? "Choisissez la personne."
    : bloque
    ? bloque
    : genre === "TRANSFERT" && !departement
    ? "Choisissez le nouveau département."
    : genre !== "REINTEGRATION" && !motif
    ? "Choisissez le motif."
    : !date
    ? "Indiquez la date."
    : explicationObligatoire && explication.trim().length < 10
    ? "Écrivez l’explication (10 caractères au moins)."
    : null;

  async function envoyer() {
    if (!choisi) return;
    setErreur(null);
    setEnvoi(true);
    try {
      const fd = new FormData();
      fd.append("volontaireId", choisi.id);
      fd.append("date", date);
      if (motif) fd.append("motif", motif);
      if (departement) fd.append("departementId", departement);
      if (etablissement.trim()) fd.append("etablissement", etablissement.trim());
      if (explication.trim()) fd.append("explication", explication.trim());
      if (piece) fd.append("piece", piece);
      await api.post(`${V.base}/${genre === "RETRAIT" ? "retrait" : genre === "TRANSFERT" ? "transfert" : "reintegration"}`, fd);
      apres(G.envoye.replace("{nom}", choisi.nomComplet));
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  const fiche = (t: Trouve) => (
    <>
      né(e) le {dateFr(t.dateNaissance)} · {t.departement ?? "département non indiqué"}
      {t.etablissement && ` · ${t.etablissement}`}
      {t.cycle && ` · ${t.cycle}`}
      {t.motif && ` · retiré : ${t.motif}${t.dateSortie ? ` le ${dateFr(t.dateSortie)}` : ""}`}
    </>
  );

  return (
    <Modale titre={`${G.titre} (${V.seul})`} ouverte fermer={fermer} large>
      <p className="mb-4 text-[13px] text-zinc-600">{G.explique}</p>
      {!choisi ? (
        <>
          <Champ libelle={`${V.seul[0].toUpperCase()}${V.seul.slice(1)} (personnes ${G.chercher})`} aide="Tapez le nom comme vous l’entendez : l’ordre des mots, les accents et une faute ne gênent pas.">
            <Saisie autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. MOUANDA Jean Paul" />
          </Champ>
          {trouves && !trouves.length && <p className="mt-2 text-[13px] text-zinc-500">Personne {G.chercher === "retirées" ? "de retiré" : "en bourse"} sous ce nom. Essayez avec moins de mots ou une autre orthographe.</p>}
          {trouves && trouves.length > 0 && (
            <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
              {trouves.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setChoisi(t)} className="w-full rounded-lg px-3 py-2 text-left text-[13px] ring-1 ring-zinc-200 hover:bg-marque-50 hover:ring-marque-300">
                    <span className="font-medium">{t.nomComplet}</span>
                    <span className="block text-[11.5px] text-zinc-500">
                      {fiche(t)}
                      {t.enAttente && <strong className="text-or-700"> · {t.enAttente} en cours</strong>}
                      {genre === "REINTEGRATION" && t.reintegrable === false && <strong className="text-rouge-700"> · ne se réintègre pas</strong>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-start justify-between gap-3 rounded-xl bg-zinc-50 px-3 py-2 text-[13px] ring-1 ring-zinc-200 sm:col-span-2">
            <div>
              <div className="font-medium">{choisi.nomComplet}</div>
              <div className="text-[11.5px] text-zinc-500">{fiche(choisi)}</div>
            </div>
            <Bouton variante="discret" onClick={() => setChoisi(null)}>
              Changer
            </Bouton>
          </div>
          {bloque && (
            <div className="sm:col-span-2">
              <Alerte ton="jaune">{bloque}</Alerte>
            </div>
          )}
          {genre === "RETRAIT" && (
            <Champ libelle="Motif *">
              <Liste value={motif} onChange={(e) => setMotif(e.target.value)} vide="— À choisir —" options={motifsRetrait.map((m) => ({ valeur: m.code, libelle: m.libelle }))} />
            </Champ>
          )}
          {genre === "TRANSFERT" && (
            <>
              <Champ libelle="Nouveau département *" aide={choisi.departement ? `Aujourd’hui : ${choisi.departement}` : undefined}>
                <Liste value={departement} onChange={(e) => setDepartement(e.target.value)} vide="— À choisir —" options={refs.departements.filter((d) => d.nom !== choisi.departement).map((d) => ({ valeur: String(d.id), libelle: d.nom }))} />
              </Champ>
              <Champ libelle="Motif *">
                <Liste value={motif} onChange={(e) => setMotif(e.target.value)} vide="— À choisir —" options={(references.donnees?.motifsTransfert ?? []).map((m) => ({ valeur: m.code, libelle: m.libelle }))} />
              </Champ>
              <Champ libelle="Nouvel établissement" aide="Facultatif : s’il est déjà connu.">
                <SaisieReferentiel liste="ETABLISSEMENT" valeur={etablissement} changer={setEtablissement} departementId={departement ? Number(departement) : undefined} />
              </Champ>
            </>
          )}
          <Champ libelle={genre === "REINTEGRATION" ? "Date de reprise *" : genre === "TRANSFERT" ? "À compter du *" : "À compter du *"} aide={genre === "REINTEGRATION" ? "La bourse reprend ce mois-là." : "Date d’effet."}>
            <Saisie type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Champ>
          <div className="sm:col-span-2">
            <Champ
              libelle={explicationObligatoire ? "Explication *" : "Explication (facultative)"}
              aide={genre === "RETRAIT" && motif === "RETIRE_DDEPPSA" ? "« Retiré par la DDEPPSA » ne suffit pas : dites pourquoi la DDEPPSA le retire." : explicationObligatoire ? "Obligatoire : ce qui justifie l’opération." : undefined}
            >
              <Zone
                value={explication}
                onChange={(e) => setExplication(e.target.value)}
                placeholder={genre === "TRANSFERT" ? "Ex. malade, suivi médical à Pointe-Noire, certificat médical du …" : genre === "REINTEGRATION" ? "Ex. revenu à son poste le …, rapport du chef d’établissement" : "Ex. acte de décès du …, rapport du chef d’établissement…"}
              />
            </Champ>
          </div>
          <div className="sm:col-span-2">
            <Champ libelle="Pièce jointe" aide="Facultative. Photo ou PDF (certificat, rapport, acte…), 10 Mo au plus.">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-3 py-2 text-[13px] text-zinc-600 hover:border-marque-400">
                <Camera className="size-4 shrink-0 text-marque-700" />
                <span className="min-w-0 flex-1 truncate">{piece ? piece.name : "Choisir un fichier"}</span>
                {piece && (
                  <button
                    type="button"
                    className="text-[12px] font-medium text-zinc-500 hover:text-red-600"
                    onClick={(e) => {
                      e.preventDefault();
                      setPiece(null);
                    }}
                  >
                    Retirer
                  </button>
                )}
                <input type="file" accept="image/*,.pdf" className="sr-only" onChange={(e) => setPiece(e.target.files?.[0] ?? null)} />
              </label>
            </Champ>
          </div>
        </div>
      )}
      {erreur && (
        <div className="mt-4">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
        {choisi && manque && <span className="mr-auto text-[12px] text-zinc-500">{manque}</span>}
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton variante="principal" disabled={envoi || !!manque} onClick={envoyer}>
          {envoi ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Enregistrer
        </Bouton>
      </div>
    </Modale>
  );
}

/** La situation d'une personne du registre (volontaire ou communautaire, en bourse ou retirée). */
interface Situation {
  id: string;
  nom: string;
  naissance: string | null;
  lieuNaissance: string | null;
  population: Population;
  enBourse: boolean;
  reintegrable: boolean;
  motif: string | null;
  dateSortie: string | null;
  observation: string | null;
  departement: string | null;
  etablissement: string | null;
  cycle: string | null;
  vague: string | null;
  telephone: string | null;
  premierMois: string | null;
  dernierMoisPaye: string | null;
  enAttente: { type: string; motif: string | null; le: string } | null;
}
const LIBELLE_ATTENTE: Record<string, string> = { RETRAIT: "Retrait", SORTIE: "Sortie (premier salaire au bottin)", TRANSFERT: "Changement de département", REINTEGRATION: "Réintégration" };

/**
 * « Rechercher un nom » (DGRHAS, 03/12/2026 ; barre bien en vue le 04/12/2026) : on vient demander au pointage la situation d'une
 * personne. Volontaires et communautaires, en bourse ou retirés (motif, date). Recherche souple :
 * sons, ordre des mots, accents, début de mot, faute de frappe. Depuis chaque personne : retirer,
 * changer de département ou réintégrer (si le compte gère ce volet).
 */
function RechercheNom({
  agir,
  peutAgir,
  version = 0,
}: {
  agir?: (genre: GenreDemande, population: Population, p: Trouve) => void;
  peutAgir?: (population: Population) => boolean;
  version?: number;
}) {
  const [q, setQ] = useState("");
  const [r, setR] = useState<{ total: number; personnes: Situation[] } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    let actif = true;
    const t = setTimeout(() => {
      if (q.trim().length < 3) return setR(null);
      setEnCours(true);
      api
        .get<{ total: number; personnes: Situation[] }>(`/enrolement/bottin/situation${qs({ q })}`)
        .then((d) => {
          if (!actif) return;
          setR(d);
          setErreur(null);
        })
        .catch((e: Error) => actif && setErreur(e.message))
        .finally(() => actif && setEnCours(false));
    }, 400);
    return () => {
      actif = false;
      clearTimeout(t);
    };
  }, [q, version]);
  const trouve = (p: Situation): Trouve => ({
    id: p.id,
    nomComplet: p.nom,
    dateNaissance: p.naissance,
    departement: p.departement,
    etablissement: p.etablissement,
    cycle: p.cycle,
    vague: p.vague,
    motif: p.motif,
    dateSortie: p.dateSortie,
    reintegrable: p.reintegrable,
    enAttente: null,
  });
  return (
    <section className="rounded-3xl bg-white p-5 shadow-doux ring-2 ring-marque-200">
      <label htmlFor="rechercher-un-nom" className="mb-3 flex items-center gap-2 text-base font-semibold text-encre">
        <Search className="size-5 text-marque-700" /> Rechercher un nom
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-zinc-400" />
        <input
          id="rechercher-un-nom"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tapez un nom : volontaires et communautaires, en bourse ou retirés"
          autoComplete="off"
          className="h-14 w-full rounded-2xl border-2 border-marque-300 bg-white pr-12 pl-12 text-base text-encre placeholder:text-zinc-400 focus:border-marque-600 focus:outline-none"
        />
        {enCours && <Loader2 className="absolute top-1/2 right-4 size-5 -translate-y-1/2 animate-spin text-zinc-400" />}
      </div>
      <p className="mt-2 text-[12px] text-zinc-500">L’ordre des mots, les accents et une faute ne gênent pas.</p>
      {erreur && (
        <div className="mt-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {r && !r.personnes.length && <p className="mt-3 text-[13px] text-zinc-500">Personne sous ce nom chez les volontaires ni chez les communautaires. Essayez avec moins de mots ou une autre orthographe.</p>}
      {r && r.personnes.length > 0 && (
        <>
          <div className="mt-3 mb-2 text-[12px] text-zinc-500">
            {nf.format(r.total)} personne(s) trouvée(s){r.total > r.personnes.length ? `, les ${r.personnes.length} plus proches ici : ajoutez un prénom pour réduire` : ""}.
          </div>
          <ul className="space-y-2">
            {r.personnes.map((p) => {
              const actions = agir && peutAgir?.(p.population) && !p.enAttente;
              return (
                <li key={p.id} className="rounded-xl px-3 py-2.5 text-[13px] ring-1 ring-zinc-200">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{p.nom}</span>
                        <Badge ton={p.population === "COMMUNAUTAIRE" ? "jaune" : "bleu"}>{p.population === "COMMUNAUTAIRE" ? "Communautaire" : "Volontaire"}</Badge>
                        {p.enBourse ? <Badge ton="vert">En bourse</Badge> : <Badge ton="rouge">{!p.motif ? "Retiré" : /^retir/i.test(p.motif) ? p.motif : `Retiré : ${p.motif}`}</Badge>}
                      </div>
                      <div className="mt-0.5 text-[12px] text-zinc-600">
                        né(e) le {dateFr(p.naissance)}
                        {p.lieuNaissance && ` à ${p.lieuNaissance}`} · {p.departement ?? "département non indiqué"}
                        {p.etablissement && ` · ${p.etablissement}`}
                        {p.cycle && ` · ${p.cycle}`}
                        {p.vague && ` · vague ${p.vague}`}
                        {p.telephone && ` · ${p.telephone}`}
                      </div>
                      <div className="mt-0.5 text-[12px] text-zinc-500">
                        {!p.enBourse && `Sorti le ${dateFr(p.dateSortie)} · `}
                        {p.dernierMoisPaye ? `dernier mois payé : ${moisFr(p.dernierMoisPaye)}` : "aucun mois payé dans les états validés"}
                        {p.premierMois && ` · premier mois : ${moisFr(p.premierMois)}`}
                      </div>
                      {!p.enBourse && p.observation && <div className="mt-0.5 text-[11.5px] text-zinc-500">« {p.observation} »</div>}
                      {p.enAttente && (
                        <div className="mt-1 text-[12px] font-medium text-or-700">
                          {LIBELLE_ATTENTE[p.enAttente.type] ?? "Opération"}
                          {p.enAttente.motif ? ` (${p.enAttente.motif})` : ""} en cours depuis le {jour(p.enAttente.le)}.
                        </div>
                      )}
                      {!p.enBourse && !p.reintegrable && <div className="mt-0.5 text-[11.5px] text-zinc-500">Ce motif de sortie ne se réintègre pas.</div>}
                    </div>
                    {actions && (
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        {p.enBourse ? (
                          <>
                            <Bouton variante="discret" onClick={() => agir("TRANSFERT", p.population, trouve(p))}>
                              <ArrowRightLeft /> Changer de département
                            </Bouton>
                            <Bouton variante="discret" onClick={() => agir("RETRAIT", p.population, trouve(p))}>
                              <UserMinus /> Retirer
                            </Bouton>
                          </>
                        ) : (
                          p.reintegrable && (
                            <Bouton variante="discret" onClick={() => agir("REINTEGRATION", p.population, trouve(p))}>
                              <RotateCcw /> Réintégrer
                            </Bouton>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** Une personne déjà connue sous ce nom (registre, base du personnel, recrutés, enrôlés, ajouts demandés). */
interface PersonneConnue {
  nom: string;
  naissance: string | null;
  situation: string;
  departement: string | null;
  etablissement: string | null;
  probable: boolean;
  sure: boolean;
}

/** Ajout d'un volontaire (jamais d'un communautaire) : les informations du registre et deux photos facultatives. */
function AjoutVolontaire({ fermer, apres }: { fermer: () => void; apres: (nom: string) => void }) {
  const { refs } = useSession();
  const config = useConfigEnrolement();
  const [f, setF] = useState<Record<string, string>>({});
  const [presence, setPresence] = useState<File | null>(null);
  const [priseService, setPriseService] = useState<File | null>(null);
  const [doublon, setDoublon] = useState<string | null>(null);
  const [forcer, setForcer] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [connus, setConnus] = useState<PersonneConnue[]>([]);
  // Le diplôme se choisit dans la liste de la saisie des enrôlements ; le cycle se propose tout seul
  const references = useApi<References>("/enrolement/bottin/references");
  const [diplomeCode, setDiplomeCode] = useState("");
  const [precision, setPrecision] = useState("");
  const diplomeChoisi = references.donnees?.diplomes.find((d) => d.code === diplomeCode);
  // Spécialité : au collège et au lycée seulement, comme à la saisie des enrôlements
  const [specialite, setSpecialite] = useState("");
  const avecSpecialite = f.categorie === "COLLEGE" || f.categorie === "LYCEE";
  const diplome = !diplomeChoisi ? "" : diplomeChoisi.code === "AUTRE" ? precision.trim() : precision.trim() ? `${diplomeChoisi.libelle} — ${precision.trim()}` : diplomeChoisi.libelle;
  const nomSaisi = f.nomComplet ?? "";
  const naissanceSaisie = f.dateNaissance ?? "";
  // Comme à la saisie des enrôlements : la personne est-elle déjà connue quelque part, et où ?
  useEffect(() => {
    let actif = true;
    const t = setTimeout(() => {
      if (nomSaisi.trim().split(/\s+/).length < 2) return setConnus([]);
      api
        .get<PersonneConnue[]>(`/enrolement/bottin/connus${qs({ nom: nomSaisi, naissance: naissanceSaisie })}`)
        .then((d) => actif && setConnus(d))
        .catch(() => undefined);
    }, 500);
    return () => {
      actif = false;
      clearTimeout(t);
    };
  }, [nomSaisi, naissanceSaisie]);
  const memePersonne = connus.some((c) => c.probable);
  const champ = (k: string, libelle: string, type = "text") => (
    <Champ libelle={libelle}>
      <Saisie type={type} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Champ>
  );
  const photo = (libelle: string, valeur: File | null, changer: (x: File | null) => void) => (
    <Champ libelle={libelle} aide="Facultative. Photo ou PDF, 10 Mo au plus.">
      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-3 py-2 text-[13px] text-zinc-600 hover:border-marque-400">
        <Camera className="size-4 shrink-0 text-marque-700" />
        <span className="min-w-0 flex-1 truncate">{valeur ? valeur.name : "Choisir ou prendre une photo"}</span>
        {valeur && (
          <button
            type="button"
            className="text-[12px] font-medium text-zinc-500 hover:text-red-600"
            onClick={(e) => {
              e.preventDefault();
              changer(null);
            }}
          >
            Retirer
          </button>
        )}
        <input type="file" accept="image/*,.pdf" className="sr-only" onChange={(e) => changer(e.target.files?.[0] ?? null)} />
      </label>
    </Champ>
  );
  async function envoyer() {
    setErreur(null);
    setEnvoi(true);
    try {
      const fd = new FormData();
      for (const [k, v] of Object.entries(f)) if (v) fd.append(k, v);
      fd.append("diplome", diplome);
      if (avecSpecialite && specialite.trim()) fd.append("specialite", specialite.trim());
      if (forcer) fd.append("forcer", "true");
      if (presence) fd.append("presence", presence);
      if (priseService) fd.append("priseService", priseService);
      await api.post("/enrolement/bottin/ajout", fd);
      apres(f.nomComplet ?? "Le volontaire");
    } catch (x) {
      const m = (x as Error).message;
      if (m.startsWith("Déjà connu")) setDoublon(m);
      else setErreur(m);
    } finally {
      setEnvoi(false);
    }
  }
  return (
    <Modale titre="Ajouter un volontaire" ouverte fermer={fermer} large>
      <p className="mb-4 text-[13px] text-zinc-600">Le volontaire entre dans le registre dès l’enregistrement.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {champ("nomComplet", "Nom et prénoms")}
        <Champ libelle="Sexe">
          <Liste value={f.genre ?? ""} onChange={(e) => setF({ ...f, genre: e.target.value })} vide="— À choisir —" options={[{ valeur: "M", libelle: "Homme" }, { valeur: "F", libelle: "Femme" }]} />
        </Champ>
        {champ("dateNaissance", "Date de naissance", "date")}
        {champ("lieuNaissance", "Lieu de naissance")}
        {connus.length > 0 && (
          <div className="sm:col-span-2">
            <Alerte ton={memePersonne ? "rouge" : "jaune"}>
              <div className="font-semibold">{memePersonne ? "Cette personne semble déjà connue :" : "Personnes qui ressemblent :"}</div>
              <p className="mt-0.5 text-[12px] font-normal opacity-80">
                {memePersonne
                  ? "Même nom (ou très proche) et même date de naissance. Ne l’ajoutez pas, sauf si c’est un homonyme."
                  : "Un nom en commun ou la même date de naissance. Vérifiez avant d’enregistrer."}
              </p>
              <ul className="mt-1.5 space-y-1 text-[12.5px] font-normal">
                {connus.map((c, i) => (
                  <li key={i} className="rounded-lg bg-white/80 px-2.5 py-1.5 text-zinc-800 ring-1 ring-current/20">
                    <span className="font-medium">{c.nom}</span> · né(e) le {c.naissance ? dateFr(c.naissance) : "?"}
                    <span className="block">
                      <strong className={c.probable ? "text-rouge-700" : "text-zinc-700"}>{c.situation}</strong>
                      {c.departement ? <> · département : {c.departement}</> : " · département non indiqué"}
                      {c.etablissement ? <span className="text-zinc-500"> · {c.etablissement}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Alerte>
          </div>
        )}
        <Champ libelle="Diplôme *" aide="Comme à la saisie des enrôlements : choisissez-le, le cycle se propose tout seul.">
          <Liste
            value={diplomeCode}
            onChange={(e) => {
              const d = references.donnees?.diplomes.find((x) => x.code === e.target.value);
              setDiplomeCode(e.target.value);
              const cycle = categoriesDe(config.donnees?.configuration, "VOLONTAIRE").find((c) => c.actif && c.code === d?.categorie);
              if (cycle) setF({ ...f, categorie: cycle.code });
            }}
            vide="— Choisir —"
            options={(references.donnees?.diplomes ?? []).map((d) => ({ valeur: d.code, libelle: d.libelle }))}
          />
        </Champ>
        <Champ libelle={diplomeCode === "AUTRE" ? "Quel diplôme ? *" : "Précision du diplôme"} aide={diplomeCode === "AUTRE" ? "Écrivez le diplôme (ex. BAC série A)." : "Facultative : ex. ENS, ou le pays d’obtention."}>
          <Saisie value={precision} onChange={(e) => setPrecision(e.target.value)} />
        </Champ>
        <Champ libelle="Cycle (catégorie de bourse)">
          <Liste
            value={f.categorie ?? ""}
            onChange={(e) => {
              setF({ ...f, categorie: e.target.value });
              setSpecialite("");
            }}
            vide="— À choisir —"
            options={categoriesDe(config.donnees?.configuration, "VOLONTAIRE")
              .filter((x) => x.actif)
              .map((x) => ({ valeur: x.code, libelle: x.libelle }))}
          />
        </Champ>
        <Champ libelle="Spécialité" aide={avecSpecialite ? "Choisissez dans la liste (ou écrivez-en une autre)" : "Sans objet pour ce cycle"}>
          <Saisie list="specialites-ajout-volontaire" value={avecSpecialite ? specialite : ""} onChange={(e) => setSpecialite(e.target.value)} disabled={!avecSpecialite} placeholder={avecSpecialite ? "Ex. Anglais" : ""} />
          <datalist id="specialites-ajout-volontaire">
            {(references.donnees?.specialites ?? []).map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Champ>
        <Champ libelle="Département">
          <Liste value={f.departementId ?? ""} onChange={(e) => setF({ ...f, departementId: e.target.value })} vide="— À choisir —" options={refs.departements.map((d) => ({ valeur: d.id, libelle: d.nom }))} />
        </Champ>
        <Champ libelle="Établissement">
          <SaisieReferentiel liste="ETABLISSEMENT" valeur={f.etablissement ?? ""} changer={(x) => setF({ ...f, etablissement: x })} departementId={f.departementId} />
        </Champ>
        {champ("telephone", "Téléphone")}
        {champ("datePriseService", "Date de prise de service", "date")}
        {photo("Photo de la présence au poste", presence, setPresence)}
        {photo("Photo de la prise de service", priseService, setPriseService)}
        <div className="sm:col-span-2">
          <Champ libelle="Observation (facultative)">
            <Zone value={f.observation ?? ""} onChange={(e) => setF({ ...f, observation: e.target.value })} placeholder="Ex. dossier arrivé hors liste, note de service n°…" />
          </Champ>
        </div>
      </div>
      {(doublon || memePersonne) && (
        <div className="mt-4 space-y-2">
          {doublon && <Alerte ton="jaune">{doublon}</Alerte>}
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="size-4 accent-marque-600" checked={forcer} onChange={(e) => setForcer(e.target.checked)} />
            J’ai vérifié : c’est une autre personne (homonyme).
          </label>
        </div>
      )}
      {erreur && (
        <div className="mt-4">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        {!diplome && <span className="mr-auto self-center text-[12px] text-zinc-500">{diplomeCode === "AUTRE" ? "Écrivez le diplôme." : "Choisissez le diplôme."}</span>}
        <Bouton variante="principal" disabled={envoi || !diplome || ((!!doublon || memePersonne) && !forcer)} onClick={envoyer}>
          {envoi ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Enregistrer
        </Bouton>
      </div>
    </Modale>
  );
}
