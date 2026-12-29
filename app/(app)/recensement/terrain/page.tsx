"use client";

import { Activity, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BellRing, Briefcase, Building2, Check, ChevronLeft, ChevronRight, GraduationCap, IdCard, Link2, Loader2, Phone, Network, CalendarDays, Camera, CheckCircle2, ChevronDown, ClipboardCheck, Clock, DoorOpen, FileText, MapPin, PenLine, Users, CloudOff, MapPinned, Download, Globe2, Plus, RefreshCw, ScanLine, Search, Send, Smartphone, Trash2, TriangleAlert, UserMinus, UserPlus, UserRound, Wifi, X } from "lucide-react";
import Link from "next/link";
import { AppareilPhoto } from "@/components/recensement/appareil-photo";
import { dispositionsProches, GroupeDisposition, nomDeDisposition, type Disposition } from "@/components/recensement/disposition-terrain";
import { FeuilleBas } from "@/components/recensement/feuille-bas";
import { CaseFonction, cleFonction, enseigne, estChef, fonctionsDuLieu, memeFonction, rangDeLaFonction, type LieuFonction } from "@/components/recensement/fonction-terrain";
import { PROPOSITIONS_TERRAIN } from "@/components/recensement/propositions-terrain";
import { aToucher, CaseOuvrir, ChoixAnnee, ChoixAToucher, ChoixDate, ChoixListe, ChoixRapides, DEJA_SCANNE, IconePiece, QUESTION_RECTIFICATIF, SaisieActe, SaisieRectificatif, SaisieReference, TUILE, type EtatPiece } from "@/components/recensement/saisie-terrain";
import { familleDiplome, propositionsDiplome, type Proposition } from "@/components/recensement/specialites-academiques";
import { createPortal } from "react-dom";
import { createContext, Fragment, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BlocLocalisation, preleverPosition, type Position } from "@/components/ecoles/localisation";
import { ChargementBase, type ProgresBase } from "@/components/recensement/chargement-base";
import { BoutonsAppareil, CoffreTerrain, ICONE_ENTETE } from "@/components/recensement/coffre";
import { Scanner, type DocumentScanne } from "@/components/recensement/scanner";
import { useSession } from "@/components/session";
import { Alerte, Badge, Bouton, Carte, EnTete, Liste, Modale, Saisie, Segments, Vide, cx } from "@/components/ui";
import { api, APPAREIL_EFFACE, ErreurApi, SESSION_ROUVERTE } from "@/lib/api";
import { cycleApresDiplome, cycleDuDiplome, type CycleDUnDiplome } from "@/lib/cycle-diplome";
import { dateDeLaDerniereLigne, dateDePromotionQuiSuit, dernieresPromotions, jourDe } from "@/lib/dernier-arrete";
import { CYCLES } from "@/lib/ecoles";
import { A_LA_DISPOSITION, TYPES_STRUCTURE, typeStructure } from "@/lib/structures";
import { edtEnAttente, envoyerEdt, HorairesEcole, PlagesEnseignants, type EdtEnAttente, type EdtPaquet, type Plage } from "@/components/recensement/emploi-du-temps-terrain";
import { accesDonne } from "@/lib/espaces";
import { cles, ecrire, effacerTout, fixerEffacement, garderImage, lire, lireImage, nettoyerImages, noterEnAttente, noterServeur, reglerRangement, surAvantEffacement } from "@/lib/coffre-terrain";
import { emailFaux, espacerTelephone, matriculeFaux, taperTelephone, telephoneFaux } from "@/lib/controles-saisie";
import { avecMention, direLigneDuPoste, encoreSonPoste, estUnPosteNomme, manqueALaLigne, niveauDe, plusSonPoste, sansMention } from "@/lib/lignes-du-poste";
import { alertesPremierePrise, avecPremierePrise, DATE_PREMIERE_PRISE, enJour, PREMIERE_PRISE, QUESTION_PREMIERE_PRISE, sansDatePremiere, type FicheDesPrises } from "@/lib/premiere-prise";
import { estRectificatif, manqueAuRectificatif, rectificatifLisible, referenceRectificatif, reponseRectificatif } from "@/lib/rectificatif";
import { direManquesReference, ecrireReference, lireReference, manquesReference } from "@/lib/references-actes";
import { chercher, preparer, type Prepare } from "@/lib/recherche-souple";
import { dernierePosition, envoyerPositions, useSuiviPosition } from "@/lib/suivi-position";
import { garderScanner, vignette } from "@/lib/scanner";
import { useRetourTelephone } from "@/lib/retour-telephone";
import { useBloquerDefilement } from "@/lib/bloquer-defilement";
import { SignatureChef } from "@/components/recensement/signature-chef";

/*
 * Recensement sur le terrain (DG, 21/11/2026). Les équipes partent école par école, avec une tablette
 * ou un téléphone. Elles téléchargent l'école (ses agents, ce qui manque), complètent sur une GRILLE
 * (une ligne par agent, comme Excel : Entrée descend, Tab avance) ou UNE PERSONNE À LA FOIS (sur un
 * téléphone), même SANS CONNEXION : tout est gardé sur l'appareil, puis envoyé au retour du réseau.
 * On part de nos bases : on ne ressaisit pas ce qui est déjà juste.
 */

interface Colonne {
  code: string;
  libelle: string;
  type: string;
  options: { code: string; libelle: string }[];
  /** Les cases d'un tableau (enfants, autres diplômes) ; une case « liste » a ses choix. */
  colonnes: { code: string; libelle: string; type?: string; options?: { code: string; libelle: string }[] }[];
  obligatoirePour: string[];
  /** Demandée sans être exigée (l'adresse e-mail, 18/12/2026). */
  facultatif?: boolean;
  /** La partie de la fiche (IDENTITE, FAMILLE…) : sur téléphone, une partie repliable (18/12/2026). */
  section?: string;
  /** Demandée seulement si cette rubrique a l'une de ces valeurs (le conjoint : marié). */
  si?: { champ: string; valeurs: string[] } | null;
  /** Grade, spécialité, fonction : à choisir dans cette liste, avec une recherche (16/12/2026). */
  choix?: { valeur: string; libelle: string; detail?: string }[];
  /** La fonction : celles que l'on trouve dans chaque type de lieu (« BUREAU », « ETABLISSEMENT:LYCEE », 19/12/2026). */
  parLieu?: Record<string, string[]>;
  /** Le cycle du diplôme : celui de chaque diplôme, d'après la table de la DGRHAS (28/12/2026). */
  parDiplome?: CycleDUnDiplome[];
  /** Sans objet pour celui qui est « à la disposition » : il n'a pas de poste (28/12/2026). */
  posteSeulement?: boolean;
  aide: string;
}
interface Paquet {
  telechargeLe: string;
  /** Empreinte de l'école au téléchargement (elle change dès que l'école ou un agent change). */
  empreinte?: string;
  ecole: Position & {
    id: number;
    /** ETABLISSEMENT, INSPECTION, DDEPPSA, SERVICE, DIRECTION_CENTRALE… (toute structure se recense, DG 14/12/2026). */
    type?: string;
    nom: string;
    sigle?: string | null;
    cycle: string | null;
    localite: string | null;
    departementId: number | null;
    inspection: string | null;
    /** Où la trouver : quartier (ou village) et adresse (rue, numéro, repère). */
    quartier?: string | null;
    adresse?: string | null;
    posteResponsable: string;
    responsable: string | null;
    salles: number;
    classes: number;
    /** Ce qu'une équipe a déjà constaté sur l'école pendant ce recensement (terminée…). */
    constat?: ConstatEcoleServeur | null;
  };
  batiments: (Position & { id: number; nom: string; type?: string | null; etat?: string })[];
  /** Les salles de l'école, et les classes ouvertes cette année. */
  listeSalles?: SalleT[];
  listeClasses?: ClasseT[];
  /** L'organigramme sous une structure administrative (directions, services, bureaux), à confirmer sur place. */
  unites?: UniteT[];
  /** Les unités qui manquent, déjà envoyées et pas encore créées par la DGRHAS (18/12/2026). */
  unitesProposees?: { cle: string; nom: string; sigle: string | null; niveau: string; parent: string }[];
  /** L'emploi du temps à remplir sur place (une école seulement) : horaires et plages déjà notées. */
  edt?: EdtPaquet | null;
  /** Ce que proposent les formulaires de l'école (niveaux par cycle, types, états, année). */
  referentiels?: RefsEcole;
  /** Les pièces qu'on peut photographier sur place (diplôme, acte de naissance…). */
  pieces?: TypePiece[];
  colonnes: Colonne[];
  statuts: { code: string; libelle: string }[];
  /** aControler : ajouté par une équipe, effectif tout de suite, en attente de la décision du DG. */
  /** rang : 0 le responsable, 1 un directeur, 2 un chef de service, 3 un chef de bureau, 4 les collaborateurs (ordre du recensement). */
  agents: { id: number; nomComplet: string; statut: string; matricule: string | null; donnees: Record<string, unknown>; aControler?: boolean; constat?: ConstatAgent | null; rang?: number; piecesPrises?: string[]; /** Son unité (direction, service, bureau) quand il n'est pas dans la structure elle-même. */ unite?: string | null; uniteId?: number | null; /** Rattaché à une autre école, il travaille aussi ici. */ aussi?: boolean; /** Sa dernière nomination signée (« Directeur de CEG »). */ nomination?: { fonction: string; annee: string } | null; /** Celui qu'on fait venir d'ailleurs : les postes de chef qu'il y tient. */ dirige?: PosteTenu[] }[];
}
/** Un poste de chef (« Directeur d'école, EP Exemple ») et sa structure. */
interface PosteTenu {
  id: number;
  poste: string;
}
/** Une unité de l'organigramme sous la structure, et ce que les équipes en ont dit (existe, n'existe pas). */
interface UniteT {
  id: number;
  parentId: number;
  niveau: number;
  type: string;
  nom: string;
  sigle: string | null;
  agents: number;
  etat: string | null;
  /** Le titre de son chef (« Chef de bureau »). */
  poste?: string;
}
/** Une unité qui manque dans l'organigramme, notée sur place ; sous « id:12 » (de la base) ou « cle:u… » (ajoutée ici). */
interface NouvelleUnite {
  cle: string;
  nom: string;
  sigle?: string;
  niveau: string;
  parent: string;
  erreur?: string;
}
interface SalleT {
  id: number;
  nom: string;
  batimentId: number | null;
  type: string | null;
  capacite: number | null;
  etat: string;
}
interface ClasseT {
  id: number;
  niveau: string;
  /** Classe multigrade : les autres niveaux réunis avec le premier (CE1 + CE2). */
  autresNiveaux?: string[];
  nom: string;
  salleId: number | null;
  effectif: number | null;
  effectifFilles: number | null;
}
interface RefsEcole {
  annee: string;
  niveaux: Record<string, { code: string; libelle: string }[]>;
  typesSalle: string[];
  typesBatiment: string[];
  etats: { code: string; libelle: string }[];
  /** « À la disposition de… » (28/12/2026) : la DGRHAS et chaque DDEPPSA. */
  dispositions?: Disposition[];
}
/** Une salle vue sur place, en attente d'envoi ; son bâtiment : « id:12 » (déjà en base) ou « cle:b… » (ajouté ici). */
interface NouvelleSalle {
  cle: string;
  nom: string;
  batiment: string;
  type: string;
  capacite: string;
  etat: string;
  erreur?: string;
}
interface NouvelleClasse {
  cle: string;
  niveau: string;
  autresNiveaux?: string[];
  nom: string;
  salle: string;
  effectif: string;
  effectifFilles: string;
  erreur?: string;
}
/** Le constat déjà envoyé pour un agent dans cette école, pendant ce recensement. */
interface ConstatAgent {
  presence: Presence;
  observation?: string | null;
  par?: string | null;
  le: string;
}
interface ConstatEcoleServeur {
  etat: string | null;
  nomSurPlace: string | null;
  responsable: string | null;
  telephone: string | null;
  observation: string | null;
  termineeLe: string | null;
  par: string | null;
  le: string;
  signataire?: string | null;
  signeeLe?: string | null;
}
/** Ce que l'équipe note sur l'école, en attente d'envoi. */
interface ConstatEcoleSaisi {
  etat?: string;
  nomSurPlace?: string;
  responsable?: string;
  telephone?: string;
  observation?: string;
  /** « J'ai fini cette école » (true), ou rouverte (false). */
  terminee?: boolean;
  /** La signature du chef qui confirme la fin (image PNG) et son nom (17/12/2026). */
  signature?: string;
  signataire?: string;
  /** La base se trompe sur l'école : ce qui est vu sur place (seulement ce qui diffère). */
  correction?: CorrectionEcole;
}
/** Ce que la base a de faux sur une école, vu sur place, avec la position de l'équipe. */
interface CorrectionEcole {
  localite?: string;
  departementId?: number;
  inspectionId?: number;
  /** L'inspection n'est pas dans la liste du département : son nom (le DG la crée, 15/12/2026). */
  inspectionNouvelle?: string;
  cycle?: string;
  /** Une direction, un service… (18/12/2026) : son sigle (vide : plus de sigle) et son type, vus sur place. */
  sigle?: string;
  type?: string;
  latitude?: number;
  longitude?: number;
  precision?: number;
}
/** Un type de pièce du dossier d'un agent. */
interface TypePiece {
  code: string;
  libelle: string;
  /** Seulement si cette rubrique a l'une de ces valeurs (l'acte de mariage : marié). */
  si?: { champ: string; valeurs: string[] } | null;
  /** Une par ligne de cette rubrique (enfants, affectations) : elle se scanne devant sa ligne. */
  nombreSelon?: string | null;
  /** Les statuts qui doivent l'avoir (vide : facultative) : pour les autres, elle reste discrète. */
  exigeePour?: string[];
  /** Sans objet pour celui qui est « à la disposition » (28/12/2026). */
  posteSeulement?: boolean;
}
/**
 * La photo d'une pièce prise sur place, chiffrée sur l'appareil jusqu'à l'envoi. Ici, seulement sa
 * trace : l'image (et le PDF d'un document scanné) est rangée à part dans le coffre, lue au moment de
 * la montrer ou de l'envoyer. Dans la fiche, elle était réécrite à chaque lettre tapée (19/12/2026).
 */
interface PhotoPiece {
  cle: string;
  type: string;
  /** Document scanné : son nombre de pages. */
  pages?: number;
  /** La ligne que la pièce concerne (1 = le premier enfant, la première affectation). */
  ligne?: number;
  le: string;
  /** Reprise d'un papier déjà envoyé : la nouvelle remplace celle prise avant (19/12/2026). */
  remplace?: boolean;
  /** Refusée par le serveur : le motif. */
  erreur?: string;
}
interface Ligne {
  cle: string;
  agentId: number | null;
  /** Son rang dans la structure (0 responsable … 4 collaborateur) : on recense les chefs d'abord. */
  rang?: number;
  /** La date de dernière promotion d'avant les grades successifs (choisie à la main, sinon de la base) : elle revient si la ligne qui la donnait part (22/12/2026). */
  dateGradeSous?: string;
  /** Le temps passé sur lui depuis le dernier envoi (secondes), envoyé avec son constat. */
  duree?: number;
  /** Photos des pièces prises sur place, en attente d'envoi. */
  photos?: PhotoPiece[];
  /** Les papiers déjà photographiés et envoyés (on ne les reprend pas). */
  piecesPrises?: string[];
  statut: string;
  statutOrigine: string;
  valeurs: Record<string, string>;
  origine: Record<string, string>;
  /** Travaillait ailleurs dans la base : il est rattaché à cette école à l'envoi. */
  rattacher?: boolean;
  /** Ajouté par une équipe (déjà envoyé) : effectif, en attente de la décision du DG. */
  aControler?: boolean;
  /** Sa fonction dans la base au téléchargement (« Directeur d'école ») : montrée quand la rubrique n'est pas demandée, ou quand il arrive d'ailleurs. */
  chef?: string;
  /** Sa dernière nomination signée, montrée à côté de sa fonction (19/12/2026). */
  nomination?: { fonction: string; annee: string } | null;
  /** Venu d'ailleurs : les postes de chef qu'il y tient, vacants à l'envoi (29/12/2026). */
  dirige?: PosteTenu[];
  /** Absent de nos bases : il part au contrôle puis à la décision du DG. */
  nouveau?: boolean;
  /** Ce que l'équipe constate (présent, absent ce jour, parti, inconnu ici…). */
  presence?: Presence | "";
  /** Le motif ou la précision du constat (congé, maladie, muté…). */
  observation?: string;
  /** Quand le constat a été fait (heure de l'appareil) : il peut partir bien plus tard. */
  presenceLe?: string;
  /** Décédé : la date du décès, AAAA-MM-JJ (19/12/2026). */
  dateDeces?: string;
  /** Même personne qu'une autre ligne : la fiche gardée (son numéro et son nom) ; celle-ci y est fusionnée. */
  garde?: { id: number; nom: string };
  /** Le constat déjà envoyé (ce recensement) : l'agent a été vu. */
  constat?: ConstatAgent | null;
  /** Vient aussi dans cette école, mais garde la sienne (deux écoles). */
  aussi?: boolean;
  /** À l'envoi : des agents de la base lui ressemblent (on ne le recrée pas sans le dire). */
  semblables?: Semblable[];
  /** « Ce n'est pas lui » : le créer malgré la ressemblance. */
  forcer?: boolean;
  erreur?: string;
  /**
   * Ce que le serveur n'a pas pris (28/12/2026) : par rubrique, la valeur envoyée et la raison. Tout le
   * reste de la fiche est enregistré ; la rubrique reste en rouge, et repart dès qu'elle est corrigée.
   */
  refuses?: Record<string, { valeur: string; erreur: string; /** L'identité d'un autre agent de la base. */ deja?: boolean }>;
  /** Partie d'ici depuis la dernière mise à jour : la base peut l'avoir réécrite un peu autrement, ce n'est pas quelqu'un d'autre. */
  partie?: boolean;
  /** Nouvelle ligne en cours de saisie : ne part pas tant qu'on n'a pas touché « Enregistrer » (15/12/2026). */
  brouillon?: boolean;
  /** « Travaille ici », « C'est lui » : la ligne dont celle-ci a pris la place (la fiche ouverte la suit, 27/12/2026). */
  suiteDe?: string;
  /** Retiré avec « Retirer des agents » : caché de la liste, part à l'envoi (ne travaille plus ici, inconnu ici). */
  retire?: boolean;
  /** Son unité n'est pas sûre : signalée au contrôle avec l'observation (protocole du 17/12/2026). */
  aVerifier?: boolean;
  /** Ce qui n'est pas sûr (ex. « dit être au service de la solde, à confirmer »). */
  noteVerifier?: string;
  /** Le signalement « à vérifier » est déjà parti. */
  aVerifierEnvoye?: boolean;
  /** Son bureau choisi sur place (id d'une unité, ou de la structure elle-même), à envoyer (17/12/2026). */
  bureau?: number;
  /** Le bureau déjà envoyé : il vaut sur l'appareil jusqu'au prochain téléchargement. */
  bureauEnvoye?: number;
  /**
   * « À la disposition de… » (28/12/2026) : choisi sur place, à envoyer. Le numéro de la DGRHAS ou de la
   * DDEPPSA où il attend une affectation ; null : il a un poste ici.
   */
  dispo?: number | null;
  /** … dans la base (ou déjà envoyé) : là où il attend. */
  dispoBase?: number;
  /** Son bureau et sa fonction avant d'être mis à la disposition : remis s'il y revient (29/12/2026). */
  quitte?: { unite: number; fonction: string };
  /** Venu d'une autre structure : le cycle où il travaillait (il ne vaut plus ici, sauf s'il attend une affectation). */
  cycleAilleurs?: string;
  /**
   * Par type de pièce : les lignes du tableau reçues de la base qui restent (leur numéro d'origine),
   * et celles retirées qui avaient leur papier. null : on ne sait plus (retirée pendant un envoi).
   */
  suiviLignes?: Record<string, { restent: number[]; retirees: number[] } | null>;
}
interface Etat {
  paquet: Paquet;
  lignes: Ligne[];
  /** Positions prélevées sans connexion, envoyées avec le reste. */
  positions: { ecole?: Position; batiments: Record<string, Position> };
  /** Quartier et adresse notés sur place, en attente d'envoi. */
  /** `avant` : ce que disait la base (y revenir annule). */
  adresse?: { quartier: string; adresse: string; avant?: { quartier: string; adresse: string } };
  /** Horaires de l'école et plages des enseignants notés sur place, en attente d'envoi. */
  edt?: EdtEnAttente;
  /** Bâtiments ou annexes ajoutés sur place, en attente d'envoi (avec leur position si prélevée). */
  nouveauxBatiments?: { cle: string; nom: string; type?: string; etat?: string; position?: Position; erreur?: string }[];
  nouvellesSalles?: NouvelleSalle[];
  nouvellesClasses?: NouvelleClasse[];
  /**
   * Les bâtiments et salles ajoutés ici et partis : clé de l'appareil → numéro reçu du serveur. Une salle
   * notée pendant que son bâtiment partait le retrouve (27/12/2026 : elle attendait pour toujours).
   */
  clesInfra?: Record<string, number>;
  /** Bâtiments, salles, classes déjà enregistrés, renommés ou supprimés sur place (18/12/2026). */
  infraChangements?: ChangementInfra[];
  /** Les unités de l'organigramme confirmées (FONCTIONNE) ou introuvables (NEXISTE_PAS) sur place, à envoyer. */
  unitesVues?: Record<string, "FONCTIONNE" | "NEXISTE_PAS">;
  /** Les unités renommées sur place (id → nouveau nom), à envoyer. */
  unitesRenommees?: Record<string, string>;
  /** Les sigles changés sur place (id → nouveau sigle ; vide : plus de sigle), à envoyer (18/12/2026). */
  siglesRenommes?: Record<string, string>;
  /** L'ordre des unités changé sur place (« Monter / Descendre ») : id de la structure du dessus → ses unités dans l'ordre. */
  ordreUnites?: Record<string, number[]>;
  /** Les unités qui manquent dans l'organigramme, à envoyer (la DGRHAS les crée). */
  nouvellesUnites?: NouvelleUnite[];
  /** Ce que l'équipe note sur l'école (état, nom sur place, responsable, « terminée »), à envoyer. */
  constatEcole?: ConstatEcoleSaisi;
  /**
   * L'équipe est devant cette école, que la base met dans un autre département : elle la recense
   * dans ce département de sa mission (gardée dans la mission jusqu'à la décision du contrôle).
   */
  ici?: number;
  /** Ce que le serveur a refusé au dernier envoi (hors lignes d'agents) : redit à l'ouverture. */
  refus?: string[];
}
type Presence = "PRESENT" | "ABSENT" | "PARTI" | "INCONNU" | "DECEDE" | "DOUBLON" | "AUSSI_ICI";
interface Semblable {
  id: number;
  nomComplet: string;
  ecole: string | null;
  dateNaissance: string | null;
  matricule: string | null;
}
/**
 * L'annuaire sur l'appareil : [id, nom, école, matricule, naissance, statut, genre, grade, département].
 * La liste NATIONALE très courte (DG, 22/11/2026) : retrouver sans réseau un agent venu d'ailleurs.
 * (Un compte d'école n'a que celui de son département, sans les trois dernières colonnes.)
 */
type LigneAnnuaire = [number, string, string | null, string | null, string | null, string, (string | null)?, (string | null)?, (number | null)?];
interface Annuaire {
  departementId?: number;
  le: string;
  lignes: LigneAnnuaire[];
}
const frais = (le?: string) => !!le && Date.now() - new Date(le).getTime() < 24 * 3600 * 1000;
/** Dernière demande de la liste nationale par la synchronisation : une par heure au plus si le réseau coupe (1,7 Mo). */
let annuaireDemande = 0;
/** L'annuaire : téléchargé une fois par jour, avec l'école ou le département. */
async function garderAnnuaire(dep: number | null) {
  if (frais(lire<Annuaire>("annuaire:national")?.le)) return;
  try {
    ecrire("annuaire:national", await api.get<Annuaire>("/recensement/terrain/annuaire-national"));
    indexAnnuaire = null;
    return;
  } catch (e) {
    // Compte d'école ou DDEPPSA (03/12/2026) : l'annuaire de son département. Une ancienne liste
    // nationale gardée sur l'appareil est retirée (elle serait sinon lue à la place)
    if (e instanceof ErreurApi && e.statut === 403) ecrire("annuaire:national", null);
  }
  if (!dep || frais(lire<Annuaire>(`annuaire:${dep}`)?.le)) return;
  try {
    ecrire(`annuaire:${dep}`, await api.get<Annuaire>(`/recensement/terrain/annuaire/${dep}`));
    indexAnnuaire = null;
  } catch {
    /* l'école reste utilisable sans l'annuaire */
  }
}
/** Index de recherche de l'annuaire, préparé une fois (70 000 noms) puis gardé en mémoire. */
let indexAnnuaire: { cle: string; le: string; lignes: { item: LigneAnnuaire; prepare: Prepare }[]; parLettre: Map<string, number[]> } | null = null;
function rechercherAnnuaire(q: string, dep: number | null, max: number): LigneAnnuaire[] {
  const cle = lire<Annuaire>("annuaire:national") ? "annuaire:national" : `annuaire:${dep}`;
  const a = lire<Annuaire>(cle);
  if (!a) return [];
  if (!indexAnnuaire || indexAnnuaire.cle !== cle || indexAnnuaire.le !== a.le) {
    const lignes = a.lignes.map((l) => ({ item: l, prepare: preparer(l[1]) }));
    const parLettre = new Map<string, number[]>();
    lignes.forEach((l, i) => {
      for (const lettre of new Set(l.prepare.sons.map((m) => m[0]))) {
        const g = parLettre.get(lettre);
        if (g) g.push(i);
        else parLettre.set(lettre, [i]);
      }
    });
    indexAnnuaire = { cle, le: a.le, lignes, parLettre };
  }
  const ix = indexAnnuaire;
  // Seulement les noms qui ont un mot commençant par la même lettre (en son) que le mot tapé le plus rare
  const sons = preparer(q).sons.filter((m) => m.length >= 2 && !/^\d+$/.test(m));
  const listes = sons.map((m) => ix.parLettre.get(m[0]) ?? []).sort((x, y) => x.length - y.length);
  const candidats = listes.length ? listes[0].map((i) => ix.lignes[i]) : ix.lignes.slice(0, 5000);
  return chercher(q, candidats, max).map((x) => x.item);
}
/** La fiche complète d'un agent si son école est sur l'appareil (téléchargée avec le département). */
function ficheLocale(id: number): Paquet["agents"][number] | null {
  for (const k of cles("ecole:")) {
    const p = lire<Etat>(k)?.paquet;
    const a = p?.agents.find((x) => x.id === id);
    if (p && a) return avecSonPoste(p, a);
  }
  // Le reste du pays (base complète, en lecture)
  for (const k of cles("base:")) {
    if (!/^base:\d+$/.test(k)) continue;
    const p = lire<PaquetBase>(k);
    const a = p?.agents.find((x) => x.id === id);
    if (p && a) return avecSonPoste(p, a);
  }
  return null;
}
/** Le chef de l'école où il est (ou de son unité) : le poste qu'il laisse s'il vient ici. */
function avecSonPoste(p: PaquetBase, a: Paquet["agents"][number]): Paquet["agents"][number] {
  if (a.rang !== 0 || a.aussi) return a;
  const u = a.uniteId ? p.unites?.find((x) => x.id === a.uniteId) : undefined;
  const [id, poste, nom] = u ? [u.id, u.poste ?? POSTE_DU_TYPE[u.type] ?? "Chef de son unité", u.sigle || u.nom] : [p.ecole.id, p.ecole.posteResponsable, p.ecole.type && p.ecole.type !== "ETABLISSEMENT" ? p.ecole.sigle || p.ecole.nom : p.ecole.nom];
  return { ...a, dirige: [{ id, poste: `${poste}, ${nom}` }] };
}
const PRESENCES: { code: Presence; libelle: string; ton: string }[] = [
  { code: "PRESENT", libelle: "Présent", ton: "text-marque-700" },
  { code: "ABSENT", libelle: "Absent ce jour", ton: "text-or-700" },
  { code: "PARTI", libelle: "Ne travaille plus ici", ton: "text-rouge-700" },
  { code: "INCONNU", libelle: "Inconnu ici", ton: "text-rouge-700" },
  { code: "DECEDE", libelle: "Décédé", ton: "text-rouge-700" },
  { code: "DOUBLON", libelle: "Même personne qu’une autre ligne", ton: "text-rouge-700" },
];
/** « Travaille aussi ici » : seulement pour un agent d'une autre école ajouté comme tel. */
const AUSSI_ICI = { code: "AUSSI_ICI" as const, libelle: "Travaille aussi ici (2 écoles)", ton: "text-sky-700" };
const libellePresence = (c: string) => (c === "AUSSI_ICI" ? AUSSI_ICI.libelle : (PRESENCES.find((x) => x.code === c)?.libelle ?? c));
/** Les motifs les plus fréquents, en un toucher (on peut aussi écrire autre chose). */
const MOTIFS: Partial<Record<Presence, string[]>> = {
  ABSENT: ["Congé", "Maladie", "Congé de maternité", "Formation ou stage", "Mission", "Sans justification"],
  PARTI: ["Muté", "Relevé de ses fonctions", "Retraité", "Démission", "Abandon de poste", "Parti sans dire où"],
  INCONNU: ["Personne ne le connaît", "Connu, mais jamais venu"],
  AUSSI_ICI: ["Vacations", "Cours dans les deux écoles"],
};
/** Le constat appelle une précision (tout sauf « présent »). */
const avecPrecision = (p: Presence | "" | undefined) => !!p && p !== "PRESENT";
/** L'agent a été vu (constat saisi ici, ou déjà envoyé pendant ce recensement). */
// (ajouté sur place : l'équipe l'a devant elle, il compte comme vu avant même l'envoi)
const vu = (l: Ligne) => !!l.presence || !!l.constat || (!!l.nouveau && !l.brouillon);
/** Refusé par le serveur (la ligne, ou une de ses photos) : à corriger, montré en rouge partout. */
const enRouge = (l: Ligne) => !l.brouillon && (!!l.erreur || !!l.photos?.some((x) => x.erreur) || refusees(l).length > 0);
/** Décédé, parti, inconnu ici ou fiche à fusionner : sa fiche n'est pas à remplir sur place (19/12/2026). */
const ficheSansSuite = (l: Ligne) => ["DECEDE", "DOUBLON", "PARTI", "INCONNU"].includes(l.presence || l.constat?.presence || "");
/** Lettres et chiffres seuls, sans accents ni casse : « Dgrhas » = « DGRHAS ». */
const simple = (t: string) => t.normalize("NFD").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
/** La structure dont le sigle est exactement ce qu'on a tapé vient en tête (sinon ses services, plus nombreux, la cachent). */
const sigleDAbord = <T extends { item: { sigle?: string | null; nom: string } }>(q: string, l: T[]) => {
  const cle = simple(q);
  const rang = (x: T) => (x.item.sigle && simple(x.item.sigle) === cle ? 0 : simple(x.item.nom).startsWith(cle) ? 1 : 2);
  // (puis les noms qui commencent par ce qu'on tape : « Direction général » → les directions générales)
  return l.map((x, i) => ({ x, i })).sort((a, b) => rang(a.x) - rang(b.x) || a.i - b.i).map((y) => y.x);
};

interface EcoleListe {
  id: number;
  parentId?: number | null;
  type: string;
  nom: string;
  /** DGRHAS, DDEPPSA, IEPA… : on cherche aussi par le sigle. */
  sigle?: string | null;
  cycle: string | null;
  localite: string | null;
  departementId: number | null;
  actif: boolean;
}

// Tout ce que la mission garde est dans le coffre chiffré de l'appareil (lib/coffre-terrain)
interface ResumeEcole {
  id: number;
  nom: string;
  enAttente: number;
  le: string;
  terminee: boolean;
  aCorriger: number;
  vus: number;
  agents: number;
}
// (gardé tant que l'école n'a pas changé : une mission a des centaines d'écoles, ce compte revient sans cesse)
const resumes = new WeakMap<Etat, ResumeEcole>();
function resumeEcole(e: Etat): ResumeEcole {
  const deja = resumes.get(e);
  if (deja) return deja;
  const agents = e.lignes.filter((x) => !x.aussi);
  const r = { id: e.paquet.ecole.id, nom: e.paquet.ecole.nom, enAttente: nombreEnAttente(e), le: e.paquet.telechargeLe, terminee: ecoleTerminee(e), aCorriger: e.lignes.filter(enRouge).length + (e.refus?.length ?? 0), vus: agents.filter(vu).length, agents: agents.length };
  resumes.set(e, r);
  return r;
}
const ecolesTelechargees = (): ResumeEcole[] => {
  const l: ResumeEcole[] = [];
  for (const k of cles("ecole:")) {
    const e = lire<Etat>(k);
    if (e) l.push(resumeEcole(e));
  }
  // D'abord celles à corriger ou à envoyer, puis les commencées, puis les autres ; les terminées à la fin
  const rang = (x: (typeof l)[number]) => (x.aCorriger ? 0 : x.enAttente ? 1 : x.terminee ? 4 : x.vus ? 2 : 3);
  return l.sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, "fr"));
};

/** La mission d'un recenseur, gardée sur l'appareil. */
interface MissionT {
  recenseur: boolean;
  code?: string;
  nom?: string;
  departements?: { id: number; nom: string }[];
  fin?: string | null;
  effacerApres?: string | null;
  /** Le jour au serveur (Brazzaville) : la date de l'appareil peut être fausse. */
  aujourdhui?: string;
  /** Le recensement pour lequel il travaille. */
  campagne?: string | null;
}
interface Departement {
  telechargeLe: string;
  departementId: number;
  colonnes: Colonne[];
  statuts: { code: string; libelle: string }[];
  referentiels?: RefsEcole;
  structures: EcoleListe[];
  paquets: Omit<Paquet, "colonnes" | "statuts">[];
}
const jour = (j: string) => j.split("-").reverse().join("/");

/** Une valeur de la base en texte modifiable (dates AAAA-MM-JJ, enfants « nom | date ; … »). */
function enTexte(c: Colonne, v: unknown): string {
  if (v === null || v === undefined) return "";
  if (c.type === "TABLEAU" && Array.isArray(v))
    return v
      .map((ligne) => (c.colonnes.length ? c.colonnes.map((x) => String((ligne as Record<string, unknown>)?.[x.code] ?? "")).join(" | ") : String(ligne)).replace(/(\s\|\s)+$/, ""))
      .join(" ; ");
  if (Array.isArray(v)) return v.join(" ; ");
  if (c.type === "DATE") return String(v).slice(0, 10);
  return String(v);
}

/** À la disposition de la DGRHAS ou d'une DDEPPSA, d'après la base : là où il attend (28/12/2026). */
const dispoDansLaBase = (p: Paquet, a: Paquet["agents"][number]) => (a.donnees.STATUT_ACTIVITE === A_LA_DISPOSITION ? (a.uniteId ?? p.ecole.id) : undefined);
function nouvelleLigne(p: Paquet, a: Paquet["agents"][number], rattacher = false): Ligne {
  const valeurs = Object.fromEntries(p.colonnes.map((c) => [c.code, enTexte(c, c.code === "NOMS_PRENOMS" ? (a.donnees.NOMS_PRENOMS ?? a.nomComplet) : a.donnees[c.code])]));
  // Il arrive ici pour y travailler : il n'est plus « à la disposition »
  if (rattacher && valeurs.STATUT_ACTIVITE === A_LA_DISPOSITION) valeurs.STATUT_ACTIVITE = "";
  // Il arrive d'une autre structure : sa fonction là-bas n'est pas celle d'ici, l'équipe la choisit
  if (rattacher && valeurs.FONCTION_STRUCTURE) valeurs.FONCTION_STRUCTURE = "";
  // … et le cycle de là-bas ne vaut plus : il se remplit avec la fonction choisie
  const cycleAilleurs = rattacher && valeurs.CYCLE && valeurs.CYCLE !== p.ecole.cycle && valeurs.FONCTION_STRUCTURE !== undefined ? valeurs.CYCLE : undefined;
  if (cycleAilleurs) valeurs.CYCLE = "";
  const chef = typeof a.donnees.FONCTION_STRUCTURE === "string" && a.donnees.FONCTION_STRUCTURE.trim() ? a.donnees.FONCTION_STRUCTURE.trim() : undefined;
  // (le chef d'une autre école n'est pas le responsable d'ici)
  return { cle: `a${a.id}`, agentId: a.id, rang: rattacher ? undefined : a.rang, dirige: rattacher && a.dirige?.length ? a.dirige : undefined, statut: a.statut, statutOrigine: a.statut, valeurs, origine: rattacher ? {} : { ...valeurs }, rattacher, aussi: (!rattacher && a.aussi) || undefined, aControler: !!a.aControler, constat: rattacher ? null : (a.constat ?? null), piecesPrises: a.piecesPrises ?? [], chef, nomination: a.nomination ?? undefined, dispoBase: rattacher || a.aussi ? undefined : dispoDansLaBase(p, a), cycleAilleurs };
}
/**
 * « À la disposition de… » (28/12/2026) : le numéro de la DGRHAS ou de la DDEPPSA où il attend une
 * affectation ; null : il a un poste (ou il est décédé, ou sa fiche est fusionnée dans une autre).
 */
const dispoDe = (l: Ligne) => (l.aussi || l.presence === "DECEDE" || l.presence === "DOUBLON" ? null : l.dispo !== undefined ? l.dispo : (l.dispoBase ?? null));
/** Ce qui en part à l'envoi (undefined : rien n'a été dit). */
const dispoAEnvoyer = (l: Ligne) => (l.dispo !== undefined && l.dispo === dispoDe(l) ? l.dispo : undefined);
/** Sans poste, ces rubriques suivent sa disposition : le serveur les écrit. */
const AVEC_LA_DISPOSITION = ["STATUT_ACTIVITE", "FONCTION_STRUCTURE", "PRESENCE_POSTE"];
const dispositionsDe = (p: Paquet) => p.referentiels?.dispositions ?? lire<Commun>("base:colonnes")?.referentiels?.dispositions ?? [];
const nomDispo = (p: Paquet, id: number) => nomDeDisposition(dispositionsDe(p), id);
/** D'habitude : la DDEPPSA du département ; la DGRHAS pour l'administration centrale. */
const dispositionHabituelle = (p: Paquet): Disposition | undefined => dispositionsProches(dispositionsDe(p), p.ecole.departementId)[0];
/** Les rubriques qui suivent : le « Statut d'activité », s'il est demandé (en revenant, celui de la base), et le cycle d'un agent venu d'ailleurs. */
function valeursSelon(l: Ligne, attend: boolean): Record<string, string> {
  let v = l.valeurs;
  const activite = v.STATUT_ACTIVITE;
  if (activite !== undefined && (activite === A_LA_DISPOSITION) !== attend) v = { ...v, STATUT_ACTIVITE: attend ? A_LA_DISPOSITION : l.origine.STATUT_ACTIVITE === A_LA_DISPOSITION ? "" : (l.origine.STATUT_ACTIVITE ?? "") };
  if (l.cycleAilleurs && v.CYCLE === (attend ? "" : l.cycleAilleurs)) v = { ...v, CYCLE: attend ? l.cycleAilleurs : "" };
  return v;
}
/** À la disposition de la DGRHAS ou d'une DDEPPSA : ni bureau, ni fonction ici. */
function aLaDispositionDe(p: Paquet, l: Ligne, id: number): Ligne {
  const quitte = dispoDe(l) === null && l.agentId !== null && !l.rattacher ? { unite: bureauDe(p, l), fonction: l.valeurs.FONCTION_STRUCTURE ?? "" } : l.quitte;
  const suite = { ...l, bureau: undefined, quitte, valeurs: valeursSelon(l, true) };
  if (id !== l.dispoBase) return { ...suite, dispo: id };
  // (il y est déjà dans la base, sans fonction : celle remise ici entre-temps ne part pas)
  return { ...suite, dispo: undefined, valeurs: "FONCTION_STRUCTURE" in l.valeurs ? { ...suite.valeurs, FONCTION_STRUCTURE: l.origine.FONCTION_STRUCTURE ?? "" } : suite.valeurs };
}
/** Il a un poste ici : dans ce bureau, ou dans la structure elle-même. */
function avecPoste(p: Paquet, l: Ligne, unite: number): Ligne {
  const attendait = l.dispoBase !== undefined;
  const avant = l.bureauEnvoye ?? (l.agentId === null ? undefined : unitesDesAgents(p.agents).get(l.agentId)) ?? p.ecole.id;
  const valeurs = valeursSelon(l, false);
  // Remis là où il était : sa fonction d'avant revient, le chef retrouve son poste (29/12/2026)
  const remise = attendait && l.quitte?.unite === unite && valeurs.FONCTION_STRUCTURE === "" ? l.quitte.fonction : "";
  return { ...l, dispo: attendait ? null : undefined, bureau: attendait || unite !== avant ? unite : undefined, valeurs: remise ? { ...valeurs, FONCTION_STRUCTURE: remise } : valeurs };
}
/** Sa fonction ici (aucune pour celui qui est « à la disposition »). */
const fonctionIci = (l: Ligne) => (dispoDe(l) === null ? l.valeurs.FONCTION_STRUCTURE : "") || "";
/** Les responsables d'abord (DG, 14/12/2026) : le chef de la structure, les directeurs, chefs de service et de bureau. */
const RANGS = ["Responsable de la structure", "Direction", "Chef de service", "Chef de bureau"];
/** Son rang : le responsable reste le responsable ; pour les autres, la fonction choisie ici compte tout de suite. */
const rangDe = (l: Ligne) => (dispoDe(l) !== null ? undefined : l.rang === 0 || !l.valeurs.FONCTION_STRUCTURE || l.aussi ? l.rang : rangDeLaFonction(l.valeurs.FONCTION_STRUCTURE));
/**
 * Le chef d'une unité (direction, service, bureau de la structure visitée) n'est pas le responsable de
 * la structure (21/12/2026) : il porte le titre du chef de son unité (« Chef de service »).
 */
function chefDeSonUnite(ligne: Ligne, paquet: Paquet) {
  if (ligne.agentId === null) return undefined;
  const id = unitesDesAgents(paquet.agents).get(ligne.agentId);
  if (id === null || id === undefined || id === paquet.ecole.id) return undefined;
  const u = (paquet.unites ?? []).find((x) => x.id === id);
  return u?.poste ?? (u && POSTE_DU_TYPE[u.type]) ?? "Chef de son unité";
}
/** Le chef s'en va (29/12/2026) : ce que devient son poste, dit avant l'envoi ; vide pour les autres agents. */
function posteVacant(paquet: Paquet, l: Ligne): string {
  if (l.aussi) return "";
  if (!l.rattacher) return l.rang === 0 ? `Son poste (${chefDeSonUnite(l, paquet) ?? paquet.ecole.posteResponsable}) devient vacant.` : "";
  // Il vient d'ailleurs : le poste qu'il y tenait (pas celui d'une unité d'ici, il y est peut-être rangé ensuite)
  const ici = new Set([paquet.ecole.id, ...(paquet.unites ?? []).map((u) => u.id)]);
  const quittes = (l.dirige ?? []).filter((x) => !ici.has(x.id));
  return quittes.length ? `Son ancien poste (${quittes.map((x) => x.poste).join(" ; ")}) devient vacant.` : "";
}
/** Rangé dans un autre bureau (29/12/2026), le chef laisse le sien ; pas s'il va dans une unité de la structure qu'il dirige. */
function changeDePoste(paquet: Paquet, l: Ligne): boolean {
  if (l.rattacher || l.bureau === undefined || l.agentId === null) return false;
  const sien = unitesDesAgents(paquet.agents).get(l.agentId) ?? paquet.ecole.id;
  const parent = new Map((paquet.unites ?? []).map((u) => [u.id, u.parentId]));
  for (let x: number | undefined = l.bureau, i = 0; x !== undefined && i < 8; x = parent.get(x), i++) if (x === sien) return false;
  return true;
}
function BadgeRang({ ligne, paquet }: { ligne: Ligne; paquet: Paquet }) {
  const rang = rangDe(ligne);
  if (rang === undefined || !RANGS[rang]) return null;
  const titre = (rang === 0 && chefDeSonUnite(ligne, paquet)) || RANGS[rang];
  return (
    <Badge ton="vert" titre="À recenser en premier : les responsables, puis leurs collaborateurs">
      {titre}
    </Badge>
  );
}
/**
 * Le temps passé sur chaque agent (DG, 14/12/2026) : chaque geste sur une ligne (toucher, taper)
 * compte le temps écoulé depuis le geste précédent pour la ligne d'avant ; une pause de plus de
 * 2 minutes ne compte que 2 minutes. Mesuré sur l'appareil, envoyé avec le constat de l'agent.
 */
const chrono: { cle: string | null; depuis: number } = { cle: null, depuis: 0 };
/** Les fiches touchées depuis l'ouverture de l'école : une mise à jour ne les retire pas de l'écran. */
const touchees = new Set<string>();
/** On est dans cette fiche (un geste il y a moins de 2 minutes) : ses tableaux ne changent pas sous les doigts. */
const enMain = (l: Ligne) => chrono.cle === l.cle && Date.now() - chrono.depuis < 120_000;
function compterTemps(setEtat: (f: (e: Etat) => Etat) => void, cle: string | null) {
  const t = Date.now();
  if (cle) touchees.add(cle);
  const avant = chrono.cle;
  const ecoule = Math.round((t - chrono.depuis) / 1000);
  // (la même ligne : on ne compte que toutes les 15 secondes, pour ne pas réécrire l'école à chaque touche)
  if (avant === cle && ecoule < 15) return;
  chrono.cle = cle;
  chrono.depuis = t;
  const s = Math.min(120, ecoule);
  if (avant && s > 0) setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === avant ? { ...l, duree: (l.duree ?? 0) + s } : l)) }));
}
/** Le constat change : la date du décès, la fiche gardée et l'acte de décès pas encore parti tombent avec lui. */
const SANS_PRECISION = { dateDeces: undefined, garde: undefined };
const ACTE_DECES = "ACTE_DECES";
const ACTE_DIVORCE = "ACTE_DIVORCE";
/** Le papier qui prouve la date de prise de service (23/12/2026). */
const PRISE_SERVICE = "PRISE_SERVICE";
/** La note d'affectation actuelle : sa référence, et son scan (28/12/2026) ; son rectificatif va avec elle (29/12/2026). */
const NOTE_AFFECTATION = "NOTE_AFFECTATION";
const DE_LA_NOTE = [NOTE_AFFECTATION, "RECTIFICATIF_AFFECTATION"];
/** « Est-ce sa toute première prise de service ? », et sa date si ce n'est pas l'actuelle (30/12/2026). */
const DE_LA_PREMIERE = [PREMIERE_PRISE, DATE_PREMIERE_PRISE];
const sansActeDeces = (l: Ligne) => l.photos?.filter((x) => x.type !== ACTE_DECES);
/** Décédé ou même personne, sans autre saisie : rien ne change avant la confirmation de la DGRHAS. */
const attendConfirmation = (l: Ligne) => l.presence === "DECEDE" || l.presence === "DOUBLON";
/** Une ligne a été changée ici (valeurs, statut, constat) : on peut annuler avant l'envoi. */
const modifiee = (l: Ligne) => !l.nouveau && !l.rattacher && (changees(l).length > 0 || l.statut !== l.statutOrigine || !!l.presence || l.bureau !== undefined || l.dispo !== undefined || (!!l.aVerifier && !l.aVerifierEnvoye));
/** Le tableau dont chaque ligne a ses pièces : son acte, sa prise de service, et son rectificatif s'il y en a un (29/12/2026). */
const TABLEAU_DE: Record<string, string> = {
  ACTE_NAISSANCE_ENFANT: "ENFANTS",
  AUTRE_DIPLOME: "AUTRES_DIPLOMES",
  ARRETE_PROMOTION: "PROMOTIONS",
  RECTIFICATIF_PROMOTION: "PROMOTIONS",
  NOTE_AFFECTATION_ANCIENNE: "AFFECTATIONS_SUCCESSIVES",
  PRISE_SERVICE_ANCIENNE: "AFFECTATIONS_SUCCESSIVES",
  RECTIFICATIF_AFFECTATION_ANCIENNE: "AFFECTATIONS_SUCCESSIVES",
  NOTE_NOMINATION: "NOMINATIONS",
  PRISE_SERVICE_NOMINATION: "NOMINATIONS",
  RECTIFICATIF_NOMINATION: "NOMINATIONS",
};
/** Les lignes d'un tableau telles que la base les a envoyées : 1, 2, 3… */
const lignesRecues = (l: Ligne, type: string) => lignesDuTableau(l.origine[TABLEAU_DE[type]]).map((_, i) => i + 1);
const lignesDuTableau = (t: string | undefined) => (t ?? "").split(" ; ").filter((x) => x.split(" | ").some((y) => y.trim()));
/** Les lignes du tableau reviennent comme dans la base : chacune retrouve son papier ; celui d'une ligne ajoutée s'en va avec elle. */
function papiersRemis(l: Ligne): Ligne {
  const origine = (type: string, n: number) => {
    const s = l.suiviLignes?.[type];
    return s === null ? n : (s?.restent ?? lignesRecues(l, type))[n - 1];
  };
  const prises = (l.piecesPrises ?? []).flatMap((c) => {
    const [type, n] = c.split(":");
    const k = n && TABLEAU_DE[type] ? origine(type, Number(n)) : 0;
    return k === 0 ? [c] : k ? [`${type}:${k}`] : [];
  });
  const rendues = Object.entries(l.suiviLignes ?? {}).flatMap(([type, s]) => (s?.retirees ?? []).map((n) => `${type}:${n}`));
  const photos = l.photos?.flatMap((x) => {
    const k = x.ligne && TABLEAU_DE[x.type] ? origine(x.type, x.ligne) : 0;
    return k === 0 ? [x] : k ? [{ ...x, ligne: k }] : [];
  });
  return { ...l, photos, piecesPrises: [...prises, ...rendues], suiviLignes: undefined };
}
/** Annuler ce qui a été saisi sur la ligne (avant l'envoi) : elle revient comme la base. */
const annulerLigne = (setEtat: (f: (e: Etat) => Etat) => void, cle: string) =>
  setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === cle ? { ...papiersRemis(l), valeurs: { ...l.origine }, refuses: undefined, dateGradeSous: undefined, statut: l.statutOrigine, presence: "", observation: "", ...SANS_PRECISION, bureau: undefined, dispo: undefined, ...(l.aVerifierEnvoye ? {} : { aVerifier: undefined, noteVerifier: undefined }), photos: sansActeDeces(papiersRemis(l)), erreur: undefined } : l)) }));
/** Après un envoi réussi : ce qui était saisi devient l'origine, le constat est gardé comme « vu ». « s » : la ligne telle qu'elle est partie. */
function apresEnvoi(l: Ligne, r: { id?: number; refusees?: RubriqueRefusee[] }, s: Ligne): Ligne {
  const presence = s.presence ?? "";
  const dit = [s.dateDeces ? `le ${s.dateDeces.split("-").reverse().join("/")}` : "", s.garde ? `même personne que ${s.garde.nom}` : "", s.observation].filter(Boolean).join(" · ");
  const constat = presence ? { presence: presence as Presence, observation: dit || null, par: "vous", le: new Date().toISOString() } : s.nouveau ? { presence: "PRESENT" as Presence, par: "vous", le: new Date().toISOString() } : l.constat;
  // (une saisie faite PENDANT l'envoi reste à envoyer)
  const pareille = (l.presence ?? "") === presence && l.dateDeces === s.dateDeces && l.garde?.id === s.garde?.id;
  // Parti « à la disposition » : sa fiche n'a plus de fonction, et dit qu'il attend une affectation
  const dispo = dispoAEnvoyer(s);
  const suivre = (v: Record<string, string>) => (typeof dispo === "number" ? { ...v, ...Object.fromEntries(AVEC_LA_DISPOSITION.filter((k) => k in v).map((k) => [k, k === "STATUT_ACTIVITE" ? A_LA_DISPOSITION : ""])) } : v);
  // Une rubrique que le serveur n'a pas prise garde sa valeur d'avant dans la base : elle reste à corriger
  const refuses = Object.fromEntries([...retenues(s), ...(r.refusees ?? [])].map((x) => [x.code, { valeur: s.valeurs[x.code] ?? "", erreur: x.erreur, deja: x.deja }]));
  return {
    ...l,
    ...(l.dispo === s.dispo ? { valeurs: suivre(l.valeurs) } : {}),
    // (la clé de la ligne ne change pas : la fiche ouverte à l'écran reste ouverte, 19/12/2026)
    agentId: r.id ?? l.agentId,
    origine: suivre({ ...s.valeurs, ...Object.fromEntries(Object.keys(refuses).map((k) => [k, s.origine[k] ?? ""])) }),
    refuses: Object.keys(refuses).length ? refuses : undefined,
    partie: true,
    statutOrigine: s.statut,
    aControler: s.nouveau || l.aControler,
    nouveau: false,
    // (remis dans la liste pendant que son retrait partait : il est rattaché de nouveau)
    rattacher: !!s.retire && !l.retire,
    presence: pareille ? "" : l.presence,
    observation: pareille ? "" : l.observation,
    ...(pareille ? SANS_PRECISION : {}),
    constat,
    // (le temps parti avec le constat ne se compte plus)
    duree: presence || s.nouveau ? Math.max(0, (l.duree ?? 0) - (s.duree ?? 0)) || undefined : l.duree,
    erreur: undefined,
    semblables: undefined,
    forcer: false,
    aVerifierEnvoye: l.aVerifierEnvoye || (!!s.aVerifier && !!(r.id ?? l.agentId)),
    bureau: l.bureau === s.bureau ? undefined : l.bureau,
    bureauEnvoye: typeof dispo === "number" ? undefined : (s.bureau ?? l.bureauEnvoye),
    // (changé d'avis pendant l'envoi : ce qui vient de partir n'est plus ce qu'on voit, cela part ensuite)
    dispo: l.dispo === s.dispo ? undefined : l.dispo !== undefined || dispo === undefined ? l.dispo : (l.dispoBase ?? null),
    dispoBase: dispo === undefined ? l.dispoBase : (dispo ?? undefined),
    // (une ligne retirée pendant l'envoi : on ne sait plus laquelle c'était, le serveur la retrouvera)
    suiviLignes: l.suiviLignes === s.suiviLignes ? undefined : Object.fromEntries(Object.entries(l.suiviLignes ?? {}).map(([k, x]) => [k, x === s.suiviLignes?.[k] ? undefined : null]).filter(([, x]) => x === null)),
  };
}
const changees = (l: Ligne) => Object.keys(l.valeurs).filter((k) => (l.valeurs[k] ?? "") !== (l.origine[k] ?? ""));
/** Une rubrique que le serveur n'a pas prise, et pourquoi. */
interface RubriqueRefusee {
  code: string;
  erreur: string;
  deja?: boolean;
}
/**
 * Une ligne ne change jamais sur place : chaque saisie en fait une nouvelle. Ce qu'on en déduit est donc
 * gardé avec elle, et une lettre tapée dans une fiche ne refait le calcul que pour cette fiche (19/12/2026 :
 * avant, pour les 600 agents d'un lycée, plusieurs fois).
 */
function parObjet<T extends object, R>(f: (x: T) => R): (x: T) => R {
  const m = new WeakMap<T, { r: R }>();
  return (x) => {
    let v = m.get(x);
    if (!v) m.set(x, (v = { r: f(x) }));
    return v.r;
  };
}
/**
 * Les rubriques refusées, tant qu'elles n'ont pas été corrigées (28/12/2026 : une adresse e-mail mal écrite
 * retenait toute la fiche, renvoyée et refusée pendant des heures). Seules, elles ne repartent pas.
 */
const refusees = parObjet((l: Ligne): RubriqueRefusee[] =>
  Object.entries(l.refuses ?? {}).flatMap(([code, r]) => ((l.valeurs[code] ?? "") === r.valeur && r.valeur !== (l.origine[code] ?? "") ? [{ code, erreur: r.erreur, deja: r.deja }] : [])),
);
const refusDe = (l: Ligne, code: string) => refusees(l).find((x) => x.code === code);
/** « C'est une autre personne » dit pour le nom : un matricule encore refusé (celui d'un autre) ne passe pas avec. */
const retenues = (l: Ligne) => (l.forcer ? refusees(l).filter((x) => x.deja) : []);
/** Le tableau de ce papier (les enfants…) est à corriger : le papier d'une ligne attend, son numéro en désignerait une autre. */
const papierRetenu = (l: Ligne, x: PhotoPiece) => !!x.ligne && !!refusDe(l, TABLEAU_DE[x.type] ?? "");
/** Son nom et son matricule, prêts pour la recherche. */
const ligneCherchable = parObjet((l: Ligne) => ({ item: l, prepare: preparer(`${l.valeurs.NOMS_PRENOMS ?? ""} ${l.valeurs.MATRICULE_SOLDE ?? ""}`) }));
const ligneAEnvoyer = parObjet((l: Ligne) => !l.brouillon && (!!l.nouveau || !!l.rattacher || !!l.presence || (!!l.aVerifier && !l.aVerifierEnvoye && !!l.agentId) || ((l.bureau !== undefined || dispoAEnvoyer(l) !== undefined) && !!l.agentId) || l.statut !== l.statutOrigine || changees(l).length > refusees(l).length));
const aEnvoyer = (e: Pick<Etat, "lignes">) => e.lignes.filter(ligneAEnvoyer);
function suiteDesLignes(l: Ligne, donnees: Record<string, unknown>) {
  const r: Record<string, { sur: number; restent: number[] }> = {};
  for (const [type, tableau] of Object.entries(TABLEAU_DE)) {
    const s = l.suiviLignes?.[type];
    const recues = lignesRecues(l, type);
    if (tableau in donnees && s !== null && recues.length) r[type] = { sur: recues.length, restent: s?.restent ?? recues };
  }
  return Object.keys(r).length ? r : undefined;
}
/** Ce que le serveur reçoit pour les lignes d'une école (« Envoyer », et l'envoi avant effacement). */
const modificationsDe = (e: Etat) =>
  aEnvoyer(e).map((l) => {
    const donnees: Record<string, unknown> = {};
    for (const k of l.nouveau || l.rattacher ? Object.keys(l.valeurs).filter((k) => l.valeurs[k]) : changees(l)) donnees[k] = l.valeurs[k] ?? "";
    // (avec un autre diplôme, son cycle part toujours, même pareil à l'ancien : c'est celui que l'équipe a vu ;
    // pas encore choisi, il ne part pas : le bureau l'a peut-être mis depuis, une case vide l'effacerait)
    if ("DIPLOME_PRO" in donnees && "CYCLE_DIPLOME" in l.valeurs) {
      if (l.valeurs.CYCLE_DIPLOME) donnees.CYCLE_DIPLOME = l.valeurs.CYCLE_DIPLOME;
      else delete donnees.CYCLE_DIPLOME;
    }
    for (const x of retenues(l)) delete donnees[x.code];
    // À la disposition de la DGRHAS ou d'une DDEPPSA (28/12/2026) : sa fiche y passe, sans fonction ni bureau
    const dispo = dispoAEnvoyer(l);
    const attend = typeof dispo === "number";
    if (attend) for (const k of AVEC_LA_DISPOSITION) delete donnees[k];
    // (déjà envoyé là-bas, puis « il travaille ici » : il y revient)
    const revient = dispo === null && l.dispoBase !== undefined && l.dispoBase !== e.paquet.ecole.id && !(e.paquet.unites ?? []).some((u) => u.id === l.dispoBase);
    return {
      cle: l.cle,
      agentId: l.agentId,
      statut: l.nouveau || l.statut !== l.statutOrigine ? l.statut : undefined,
      // « Vient aussi ici » : il garde son école (pas de rattachement)
      structureId: l.nouveau || (l.rattacher && !l.aussi && !attend) || revient ? e.paquet.ecole.id : undefined,
      presence: l.presence || undefined,
      observation: l.presence && l.presence !== "PRESENT" ? l.observation?.trim() || undefined : undefined,
      dateDeces: l.presence === "DECEDE" ? l.dateDeces : undefined,
      garderId: l.presence === "DOUBLON" ? l.garde?.id : undefined,
      constateLe: l.presence ? l.presenceLe : undefined,
      dureeSecondes: (l.presence || l.nouveau) && l.duree ? l.duree : undefined,
      forcer: l.forcer || undefined,
      // Son unité n'est pas sûre : un signalement à vérifier (protocole du 17/12/2026)
      aVerifier: (l.aVerifier && !l.aVerifierEnvoye && !!l.agentId) || undefined,
      noteAVerifier: l.aVerifier && !l.aVerifierEnvoye ? l.noteVerifier?.trim() || undefined : undefined,
      // Son bureau choisi sur place : il y est rangé tout de suite (17/12/2026)
      // (un nouvel agent, ou un agent qui arrive : dans le bureau choisi, 19/12/2026)
      uniteId: l.aussi || attend ? undefined : (l.bureau ?? (dispo === null ? e.paquet.ecole.id : undefined)),
      dispositionId: attend ? dispo : undefined,
      ecoleId: e.paquet.ecole.id,
      donnees,
      // Les lignes retirées ici (une promotion, un enfant) : leur papier ne passe pas à celle qui prend leur place
      lignes: l.nouveau || l.rattacher ? undefined : suiteDesLignes(l, donnees),
    };
  });

/**
 * Avant que l'appareil efface tout (effacement demandé, recenseur désactivé) : tout ce qui attend
 * part, comme à la synchronisation (envoyerStructure : constat d'abord, agents, positions, adresse, emploi
 * du temps, bâtiments, photos), plus les positions du suivi et les écoles signalées. Ce qui ne part
 * pas (pas de réseau, ligne refusée) est perdu. (15/12/2026 : avant, ni photos, ni positions du suivi,
 * ni écoles signalées ; et le constat partait après les agents.)
 */
async function envoyerToutAvantEffacement() {
  await envoyerPositions().catch(() => undefined);
  await envoyerPropositions().catch(() => undefined);
  for (const k of cles("ecole:")) {
    const e = lire<Etat>(k);
    if (!e || !enAttenteEcole(e)) continue;
    try {
      await envoyerStructure(e.paquet.ecole.id);
    } catch {
      /* pas de réseau ou refus : on efface quand même */
    }
  }
}
surAvantEffacement(envoyerToutAvantEffacement);

/* ------------------------------ La base du pays sur l'appareil ------------------------------ */
/*
 * Le recenseur travaille D'ABORD sur sa tablette (DG, 22/11/2026) : toute la base du pays y est
 * (écoles et agents avec les colonnes du formulaire), chiffrée. Les écoles de sa mission sont
 * prêtes à compléter (« ecole:<id> », avec leurs lignes) ; les autres sont en lecture (« base:<id> »),
 * pour reconnaître et rattacher sans réseau un agent venu d'ailleurs. Avec le réseau, la
 * synchronisation envoie ce qui attend, puis reprend seulement les écoles qui ont changé (empreinte).
 */
type PaquetBase = Omit<Paquet, "colonnes" | "statuts">;
interface PlanBase {
  le: string;
  mission: number[];
  departements: { id: number; nom: string; ecoles: number; agents: number; ids: number[] }[];
}
interface InfoBase {
  mission: number[];
  /** Écoles déjà téléchargées (le téléchargement reprend là où il s'est arrêté). */
  faites: number[];
  departements: number;
  ecoles: number;
  agents: number;
  complete: boolean;
  synchro: string | null;
}
export interface ResultatSynchro {
  le: string;
  envoyees: number;
  refusees: number;
  majEcoles: number;
}
/** Les photos de pièces qui attendent l'envoi (pas celles refusées par le serveur). */
const photosEnAttente = (e: Etat) => e.lignes.reduce((n, l) => n + (l.photos?.filter((x) => !x.erreur && !papierRetenu(l, x)).length ?? 0), 0);
/** Les lignes à garder à la mise à jour de l'école : à envoyer, à corriger, ou avec des photos. */
const aGarder = (e: Etat) => {
  const partent = new Set(aEnvoyer(e));
  return e.lignes.filter((l) => partent.has(l) || !!l.photos?.length || refusees(l).length > 0 || commence(l));
};
/** Un nouvel agent commencé, pas encore enregistré : gardé aussi (19/12/2026 : une mise à jour de l'école l'effaçait). */
const commence = (l: Ligne) => !!l.brouillon && Object.values(l.valeurs).some((v) => !!v?.trim());
/** Tout ce qui attend l'envoi dans une structure (19/12/2026 : une seule mesure, pour l'écran, la mission, l'effacement). */
const nombreEnAttente = (e: Etat) =>
  aEnvoyer(e).length + (e.positions.ecole ? 1 : 0) + Object.keys(e.positions.batiments).length + infraEnAttente(e) + (e.constatEcole ? 1 : 0) + photosEnAttente(e) + (e.adresse ? 1 : 0) + edtEnAttente(e.edt);
const enAttenteEcole = (e: Etat) => nombreEnAttente(e) > 0;
/** L'école garde quelque chose que le serveur n'a pas : à envoyer, ou à corriger. */
const aConserver = (e: Etat) => enAttenteEcole(e) || e.lignes.some(enRouge);
/** L'école est terminée (par cette équipe, en attente d'envoi, ou par une équipe déjà) . */
/** Rien de noté (tout est revenu comme avant) : rien à envoyer, le compteur ne reste pas à 1 (19/12/2026). */
const constatNet = (c: ConstatEcoleSaisi) => (Object.values(c).some((v) => v !== undefined) ? c : undefined);
const ecoleTerminee = (e: Etat) => (e.constatEcole?.terminee !== undefined ? e.constatEcole.terminee : !!e.paquet.ecole.constat?.termineeLe);

/** « Rouvrir » : la fin pas encore envoyée est simplement retirée ; déjà envoyée, la réouverture part. */
const rouvrir = (e: Etat): Etat => {
  if (e.paquet.ecole.constat?.termineeLe) return { ...e, constatEcole: { ...e.constatEcole, terminee: false, signature: undefined, signataire: undefined } };
  const { terminee: _t, signature: _s, signataire: _n, ...reste } = e.constatEcole ?? {};
  void [_t, _s, _n];
  return { ...e, constatEcole: Object.values(reste).some((v) => v !== undefined) ? reste : undefined };
};
/** Envoyer ce que l'équipe a noté sur l'école : il rejoint le paquet (vu par les autres équipes). */
async function envoyerConstatEcole(e: Etat): Promise<Etat> {
  const c = e.constatEcole;
  if (!c) return e;
  await api.post(`/recensement/terrain/ecole/${e.paquet.ecole.id}/constat`, c);
  const avant = e.paquet.ecole.constat;
  const vide = (v?: string) => v?.trim() || null;
  return {
    ...e,
    constatEcole: undefined,
    paquet: {
      ...e.paquet,
      ecole: {
        ...e.paquet.ecole,
        constat: {
          // (une case vidée reste vide : l'ancien texte ne revient pas, 18/12/2026)
          etat: c.etat !== undefined ? c.etat || null : (avant?.etat ?? null),
          nomSurPlace: c.nomSurPlace !== undefined ? vide(c.nomSurPlace) : (avant?.nomSurPlace ?? null),
          responsable: c.responsable !== undefined ? vide(c.responsable) : (avant?.responsable ?? null),
          telephone: c.telephone !== undefined ? vide(c.telephone) : (avant?.telephone ?? null),
          observation: c.observation !== undefined ? vide(c.observation) : (avant?.observation ?? null),
          termineeLe: c.terminee === undefined ? (avant?.termineeLe ?? null) : c.terminee ? new Date().toISOString() : null,
          par: "vous",
          le: new Date().toISOString(),
          signataire: c.terminee === false ? null : (c.signataire ?? avant?.signataire ?? null),
          signeeLe: c.terminee === false ? null : c.signature ? new Date().toISOString() : (avant?.signeeLe ?? null),
        },
      },
    },
  };
}

/** Une erreur du serveur sur un ajout (valeur refusée) : gardée sur la ligne ; sans réseau : on arrête. */
// (session expirée, trop de demandes, serveur en panne ou qui redémarre : ce n'est pas un refus, on garde
// et on renvoie ; avant le 19/12/2026, un renommage était alors abandonné et une photo restait bloquée)
/** Le message d'une erreur, avec son point (certains l'ont déjà). */
const phrase = (e: unknown) => `${(e as Error).message.replace(/\.$/, "")}.`;
const refusParServeur = (e: unknown) => e instanceof ErreurApi && [400, 403, 404, 409, 413, 415, 422].includes(e.statut);
const nombreOuNull = (v: string) => (v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * Envoyer une liste, 6 à la fois (et non une par une : 25 salles = 25 attentes du réseau). Rend,
 * dans l'ordre, la réponse ou l'erreur de chacune.
 */
async function parSix<T, R>(liste: T[], f: (x: T) => Promise<R>): Promise<({ ok: true; r: R } | { ok: false; erreur: unknown })[]> {
  const res: ({ ok: true; r: R } | { ok: false; erreur: unknown })[] = new Array(liste.length);
  let suivant = 0;
  const ouvrier = async () => {
    while (suivant < liste.length) {
      const k = suivant++;
      try {
        res[k] = { ok: true, r: await f(liste[k]) };
      } catch (erreur) {
        res[k] = { ok: false, erreur };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, liste.length) }, ouvrier));
  return res;
}

type QuoiInfra = "batiment" | "salle" | "classe";
/** Ce qu'on change sur place ; une classe : aussi ses élèves (26/12/2026). */
interface ValeursInfra {
  nom?: string;
  supprimer?: boolean;
  effectif?: number | null;
  effectifFilles?: number | null;
}
interface ChangementInfra extends ValeursInfra {
  quoi: QuoiInfra;
  id: number;
}

/**
 * Renommer, corriger ou supprimer sur place (18/12/2026) : l'appareil change tout de suite (même sans
 * réseau), le serveur à « Envoyer ». Ce qui en dépend suit : les salles d'un bâtiment supprimé restent sans
 * bâtiment, les classes d'une salle supprimée sans salle.
 */
function changerInfra(e: Etat, c: ChangementInfra): Etat {
  const p = e.paquet;
  let paquet = p;
  if (c.supprimer) {
    if (c.quoi === "batiment") paquet = { ...p, batiments: p.batiments.filter((b) => b.id !== c.id), listeSalles: (p.listeSalles ?? []).map((x) => (x.batimentId === c.id ? { ...x, batimentId: null } : x)) };
    else if (c.quoi === "salle") paquet = { ...p, listeSalles: (p.listeSalles ?? []).filter((x) => x.id !== c.id), listeClasses: (p.listeClasses ?? []).map((x) => (x.salleId === c.id ? { ...x, salleId: null } : x)) };
    else paquet = { ...p, listeClasses: (p.listeClasses ?? []).filter((x) => x.id !== c.id) };
  } else {
    const suite = <T extends { id: number; nom: string }>(x: T): T => (x.id === c.id && c.nom ? { ...x, nom: c.nom } : x);
    if (c.quoi === "batiment") paquet = { ...p, batiments: p.batiments.map(suite) };
    else if (c.quoi === "salle") paquet = { ...p, listeSalles: (p.listeSalles ?? []).map(suite) };
    else
      paquet = {
        ...p,
        listeClasses: (p.listeClasses ?? []).map(suite).map((x) =>
          x.id !== c.id ? x : { ...x, ...(c.effectif !== undefined ? { effectif: c.effectif } : {}), ...(c.effectifFilles !== undefined ? { effectifFilles: c.effectifFilles } : {}) },
        ),
      };
  }
  // Ce qui attend l'envoi et le désigne suit aussi (sinon le serveur le refuserait) : une salle notée
  // dans ce bâtiment, une classe notée dans cette salle, les heures de cours dans cette classe
  let suite: Etat = { ...e, paquet };
  if (c.supprimer && c.quoi === "batiment" && e.positions.batiments[c.id]) suite = { ...suite, positions: { ...e.positions, batiments: Object.fromEntries(Object.entries(e.positions.batiments).filter(([k]) => k !== String(c.id))) } };
  if (c.supprimer && c.quoi === "batiment") suite = { ...suite, nouvellesSalles: (e.nouvellesSalles ?? []).map((x) => (x.batiment === `id:${c.id}` ? { ...x, batiment: "" } : x)) };
  if (c.supprimer && c.quoi === "salle") suite = { ...suite, nouvellesClasses: (e.nouvellesClasses ?? []).map((x) => (x.salle === `id:${c.id}` ? { ...x, salle: "" } : x)) };
  if (c.supprimer && c.quoi === "classe") {
    const sans = (pl?: Record<string, Plage[]>) => (pl ? Object.fromEntries(Object.entries(pl).map(([k, l]) => [k, l.filter((x) => x.classeId !== c.id)])) : pl);
    if (paquet.edt) suite = { ...suite, paquet: { ...paquet, edt: { ...paquet.edt, plages: sans(paquet.edt.plages) ?? {} } } };
    if (e.edt?.plages) suite = { ...suite, edt: { ...e.edt, plages: sans(e.edt.plages) } };
  }
  // (un seul changement par élément : le nom et les élèves s'y ajoutent, supprimer efface le reste)
  const lui = (x: ChangementInfra) => x.quoi === c.quoi && x.id === c.id;
  const autres = (e.infraChangements ?? []).filter((x) => !lui(x));
  return { ...suite, infraChangements: [...autres, c.supprimer ? { quoi: c.quoi, id: c.id, supprimer: true } : { ...e.infraChangements?.find(lui), ...c }] };
}

/**
 * Changer une structure gardée sur l'appareil, TOUJOURS à partir de ce qui est gardé maintenant
 * (19/12/2026) : l'écran et l'envoi y passent tous les deux. Avant, l'envoi recopiait à la fin l'état
 * du début : un bâtiment, une unité, une position notés pendant l'envoi disparaissaient.
 */
let relireOuverte: (() => void) | null = null;

/** Ce que toutes les écoles partagent (les rubriques et leurs listes) : gardé une seule fois sur l'appareil. */
type Commun = Pick<Paquet, "colonnes" | "statuts" | "referentiels" | "pieces">;
const COMMUN = ["colonnes", "statuts", "referentiels", "pieces"] as const;
/** Le texte d'une ligne ou d'un paquet inchangé n'est pas refait : une lettre tapée ne coûte que sa ligne. */
const enJson = parObjet((o: object) => JSON.stringify(o));
const sansCommun = (p: object) => Object.fromEntries(Object.entries(p).filter(([k]) => !(COMMUN as readonly string[]).includes(k)));
const paquetLeger = parObjet((p: Paquet) => JSON.stringify(sansCommun(p)));
reglerRangement({
  dAbord: ["base:colonnes"],
  texte: (cle, v) => {
    if (/^base:\d+$/.test(cle)) return JSON.stringify(sansCommun(v as object));
    if (!cle.startsWith("ecole:")) return JSON.stringify(v);
    const { paquet, lignes, ...reste } = v as Etat;
    // (seulement ce qui est bien la copie commune : un paquet plus ancien ou plus récent garde le sien)
    const c = lire<Commun>("base:colonnes");
    const partage = !!c && COMMUN.every((k) => paquet[k] === c[k]);
    const r = JSON.stringify(reste);
    return `{"paquet":${partage ? paquetLeger(paquet) : enJson(paquet)},"lignes":[${lignes.map(enJson).join(",")}]${r === "{}" ? "}" : `,${r.slice(1)}`}`;
  },
  relire: (cle, v) => {
    if (/^base:\d+$/.test(cle)) return COMMUN.some((k) => k in (v as object)) ? { v: sansCommun(v as object), reecrire: true } : { v };
    if (!cle.startsWith("ecole:")) return { v };
    const e = v as Etat;
    const c = lire<Commun>("base:colonnes");
    let reecrire = false;
    if (!e.paquet.colonnes) Object.assign(e.paquet, c ?? { colonnes: [], statuts: [] });
    else if (c && COMMUN.every((k) => JSON.stringify(e.paquet[k]) === enCommun(c, k))) {
      for (const k of COMMUN) Object.assign(e.paquet, { [k]: c[k] });
      reecrire = true;
    }
    // Photos prises avant le 19/12/2026 : l'image était dans la fiche, elle va à part
    for (const l of e.lignes)
      for (const x of (l.photos ?? []) as (PhotoPiece & { image?: string; pdf?: string })[])
        if (x.image) {
          garderImage(x.cle, { image: x.image, pdf: x.pdf });
          delete x.image;
          delete x.pdf;
          reecrire = true;
        }
    return { v: e, reecrire };
  },
});
/** Les rubriques et leurs listes reçues du serveur. Pareilles qu'avant : rien à réécrire (false). */
function poserCommun(c: Commun): boolean {
  const neuf: Commun = { colonnes: c.colonnes, statuts: c.statuts, referentiels: c.referentiels, pieces: c.pieces };
  const avant = lire<Commun>("base:colonnes");
  if (avant && COMMUN.every((k) => JSON.stringify(neuf[k]) === enCommun(avant, k))) return false;
  ecrire("base:colonnes", neuf);
  for (const k of cles("ecole:")) {
    const e = lire<Etat>(k);
    if (e) changerEtat(e.paquet.ecole.id, (x) => ({ ...x, paquet: { ...x.paquet, ...neuf } }));
  }
  return true;
}
/** Le texte de la partie commune, fait une fois (il sert à comparer des centaines d'écoles). */
const textesCommuns = new WeakMap<Commun, Map<string, string | undefined>>();
function enCommun(c: Commun, k: (typeof COMMUN)[number]) {
  let m = textesCommuns.get(c);
  if (!m) textesCommuns.set(c, (m = new Map(COMMUN.map((x) => [x, JSON.stringify(c[x])]))));
  return m.get(k);
}
function changerEtat(id: number, f: (e: Etat) => Etat, geste = false) {
  const k = `ecole:${id}`;
  const e = lire<Etat>(k);
  if (!e) return;
  const n = f(e);
  if (n === e) return;
  ecrire(k, n, geste);
  if (id === ecoleOuverte) relireOuverte?.();
}

/** Renommages, élèves corrigés et suppressions : chacun quitte la file dès qu'il est parti (sauf s'il a encore changé entre-temps). */
async function envoyerChangementsInfra(id: number): Promise<{ faits: number; coupure: unknown; refus: string[] }> {
  let coupure: unknown = null;
  let faits = 0;
  const refus: string[] = [];
  const liste = lire<Etat>(`ecole:${id}`)?.infraChangements ?? [];
  await parSix(liste, async (c) => {
    const sortir = () =>
      changerEtat(id, (e) => {
        const reste = (e.infraChangements ?? []).filter((y) => !(y.quoi === c.quoi && y.id === c.id && y.nom === c.nom && y.effectif === c.effectif && y.effectifFilles === c.effectifFilles && !!y.supprimer === !!c.supprimer));
        return { ...e, infraChangements: reste.length ? reste : undefined };
      });
    try {
      await api.post(`/recensement/terrain/ecole/${id}/${c.quoi}/${c.id}`, c.supprimer ? { supprimer: true } : { nom: c.nom, effectif: c.effectif, effectifFilles: c.effectifFilles });
      faits++;
      sortir();
    } catch (err) {
      // (déjà supprimé par quelqu'un d'autre : rien à refaire)
      if (err instanceof ErreurApi && err.statut === 404) return sortir();
      // Refusé : le renvoyer toutes les 2 minutes n'y changerait rien. Il sort de la file, le motif est
      // dit ; « Recharger » remet l'école comme le serveur la connaît.
      if (refusParServeur(err)) {
        sortir();
        const quoi = { batiment: "Bâtiment", salle: "Salle", classe: "Classe" }[c.quoi];
        refus.push(`${quoi} ${c.supprimer ? "non supprimé(e)" : c.nom ? `non renommé(e) « ${c.nom} »` : "non modifié(e)"} : ${(err as Error).message} (touchez « Recharger » pour revoir l’école)`);
      } else coupure ??= err;
    }
  });
  return { faits, coupure, refus };
}

/** Le bâtiment (la salle) choisi, désigné par sa clé : son numéro s'il est parti depuis, rien s'il n'existe plus. */
const valeurSuivie = (e: Etat, valeur: string, liste: { id: number }[]) => {
  const n = valeur.startsWith("cle:") ? e.clesInfra?.[valeur.slice(4)] : undefined;
  return n === undefined ? valeur : liste.some((x) => x.id === n) ? `id:${n}` : "";
};
/** Les salles et classes notées ici suivent le bâtiment, la salle partis pendant qu'on remplissait la fenêtre (27/12/2026). */
const suivreCles = (e: Etat): Etat => ({
  ...e,
  nouvellesSalles: e.nouvellesSalles?.map((x) => ({ ...x, batiment: valeurSuivie(e, x.batiment, e.paquet.batiments) })),
  nouvellesClasses: e.nouvellesClasses?.map((x) => ({ ...x, salle: valeurSuivie(e, x.salle, e.paquet.listeSalles ?? []) })),
});

/**
 * Envoyer ce qui a été ajouté sur place dans l'école : les changements, puis les bâtiments, les salles
 * (qui peuvent être dans un bâtiment ajouté ici), les classes (dans une salle ajoutée ici). Chaque
 * ajout parti rejoint aussitôt les listes de l'école ; ce que le serveur refuse reste, avec le motif.
 * Renommé ou retiré pendant l'envoi : le renommage ou la suppression repart ensuite.
 */
async function envoyerBatiments(id: number): Promise<{ faits: number; coupure: unknown; refus: string[] }> {
  const ch = await envoyerChangementsInfra(id);
  let coupure: unknown = ch.coupure;
  let faits = ch.faits;
  const refus = ch.refus;
  const maintenant = () => lire<Etat>(`ecole:${id}`);
  const suivre = (e: Etat, quoi: QuoiInfra, n: number, nom: string, actuel: { nom: string } | undefined): Etat =>
    !actuel ? changerInfra(e, { quoi, id: n, supprimer: true }) : actuel.nom !== nom ? changerInfra(e, { quoi, id: n, nom: actuel.nom }) : e;
  const rater = (err: unknown, nom: string, noter: (m: string) => void) => {
    if (!refusParServeur(err)) return void (coupure ??= err);
    refus.push(`${nom} : ${(err as Error).message}`);
    noter((err as Error).message);
  };
  // Ce qui attend un bâtiment, une salle dont l'appareil ne sait plus rien (noté avant le 27/12/2026) :
  // le serveur se souvient de sa clé et rend son numéro ; inconnue (sans nom, il refuse), on part sans lui
  const retrouver = async (chemin: "batiments" | "salles", valeurs: string[], attendent: { cle: string }[]) => {
    const perdues = [...new Set(valeurs)].filter((v) => v.startsWith("cle:")).map((v) => v.slice(4)).filter((cle) => !attendent.some((x) => x.cle === cle));
    for (const cle of perdues) {
      const garder = (n: number) => changerEtat(id, (e) => suivreCles({ ...e, clesInfra: { ...e.clesInfra, [cle]: n } }));
      try {
        garder(maintenant()?.clesInfra?.[cle] ?? (await api.post<{ id: number }>(`/recensement/terrain/ecole/${id}/${chemin}`, { cle, nom: "" })).id);
      } catch (err) {
        if (refusParServeur(err)) garder(0);
        else coupure ??= err;
      }
    }
  };
  await parSix(maintenant()?.nouveauxBatiments ?? [], async (b) => {
    try {
      const r = await api.post<{ id: number }>(`/recensement/terrain/ecole/${id}/batiments`, {
        cle: b.cle,
        nom: b.nom,
        type: b.type || null,
        etat: b.etat || "BON",
        ...(b.position ? { latitude: b.position.latitude, longitude: b.position.longitude, precision: b.position.precisionGps } : {}),
      });
      faits++;
      changerEtat(id, (e) =>
        suivre(
          {
            ...e,
            nouveauxBatiments: (e.nouveauxBatiments ?? []).filter((y) => y.cle !== b.cle),
            clesInfra: { ...e.clesInfra, [b.cle]: r.id },
            // (les salles mises dans ce bâtiment le désignent maintenant par son numéro)
            nouvellesSalles: (e.nouvellesSalles ?? []).map((y) => (y.batiment === `cle:${b.cle}` ? { ...y, batiment: `id:${r.id}` } : y)),
            paquet: { ...e.paquet, batiments: [...e.paquet.batiments.filter((y) => y.id !== r.id), { id: r.id, nom: b.nom, type: b.type || null, etat: b.etat || "BON", latitude: b.position?.latitude ?? null, longitude: b.position?.longitude ?? null, precisionGps: b.position?.precisionGps ?? null, localiseLe: b.position?.localiseLe ?? null }] },
          },
          "batiment",
          r.id,
          b.nom,
          e.nouveauxBatiments?.find((y) => y.cle === b.cle),
        ),
      );
    } catch (err) {
      rater(err, b.nom, (m) => changerEtat(id, (e) => ({ ...e, nouveauxBatiments: (e.nouveauxBatiments ?? []).map((y) => (y.cle === b.cle ? { ...y, erreur: m } : y)) })));
    }
  });
  await retrouver("batiments", (maintenant()?.nouvellesSalles ?? []).map((x) => x.batiment), maintenant()?.nouveauxBatiments ?? []);
  // (dans un bâtiment ajouté ici et pas encore parti : la salle attend avec lui)
  await parSix((maintenant()?.nouvellesSalles ?? []).filter((x) => !x.batiment.startsWith("cle:")), async (x) => {
    try {
      const batimentId = x.batiment ? Number(x.batiment.slice(3)) : null;
      const r = await api.post<{ id: number }>(`/recensement/terrain/ecole/${id}/salles`, { cle: x.cle, nom: x.nom, batimentId, type: x.type || null, capacite: nombreOuNull(x.capacite), etat: x.etat || "BON" });
      faits++;
      changerEtat(id, (e) =>
        suivre(
          {
            ...e,
            nouvellesSalles: (e.nouvellesSalles ?? []).filter((z) => z.cle !== x.cle),
            clesInfra: { ...e.clesInfra, [x.cle]: r.id },
            nouvellesClasses: (e.nouvellesClasses ?? []).map((c) => (c.salle === `cle:${x.cle}` ? { ...c, salle: `id:${r.id}` } : c)),
            paquet: { ...e.paquet, listeSalles: [...(e.paquet.listeSalles ?? []).filter((z) => z.id !== r.id), { id: r.id, nom: x.nom, batimentId, type: x.type || null, capacite: nombreOuNull(x.capacite), etat: x.etat || "BON" }] },
          },
          "salle",
          r.id,
          x.nom,
          e.nouvellesSalles?.find((z) => z.cle === x.cle),
        ),
      );
    } catch (err) {
      rater(err, x.nom, (m) => changerEtat(id, (e) => ({ ...e, nouvellesSalles: (e.nouvellesSalles ?? []).map((z) => (z.cle === x.cle ? { ...z, erreur: m } : z)) })));
    }
  });
  await retrouver("salles", (maintenant()?.nouvellesClasses ?? []).map((c) => c.salle), maintenant()?.nouvellesSalles ?? []);
  await parSix((maintenant()?.nouvellesClasses ?? []).filter((c) => !c.salle.startsWith("cle:")), async (c) => {
    try {
      const salleId = c.salle ? Number(c.salle.slice(3)) : null;
      const suite = { niveau: c.niveau, autresNiveaux: c.autresNiveaux ?? [], nom: c.nom, salleId, effectif: nombreOuNull(c.effectif), effectifFilles: nombreOuNull(c.effectifFilles) };
      const r = await api.post<{ id: number }>(`/recensement/terrain/ecole/${id}/classes`, { cle: c.cle, ...suite });
      faits++;
      changerEtat(id, (e) => {
        const actuel = e.nouvellesClasses?.find((z) => z.cle === c.cle);
        const apres = suivre(
          { ...e, nouvellesClasses: (e.nouvellesClasses ?? []).filter((z) => z.cle !== c.cle), paquet: { ...e.paquet, listeClasses: [...(e.paquet.listeClasses ?? []).filter((z) => z.id !== r.id), { id: r.id, ...suite }] } },
          "classe",
          r.id,
          c.nom,
          actuel,
        );
        // (ses élèves corrigés pendant l'envoi : la correction repart ensuite)
        return actuel && (actuel.effectif !== c.effectif || actuel.effectifFilles !== c.effectifFilles)
          ? changerInfra(apres, { quoi: "classe", id: r.id, effectif: nombreOuNull(actuel.effectif), effectifFilles: nombreOuNull(actuel.effectifFilles) })
          : apres;
      });
    } catch (err) {
      rater(err, c.nom, (m) => changerEtat(id, (e) => ({ ...e, nouvellesClasses: (e.nouvellesClasses ?? []).map((z) => (z.cle === c.cle ? { ...z, erreur: m } : z)) })));
    }
  });
  return { faits, coupure, refus };
}
/** L'image gardée en texte (data:…;base64,…) redevient un fichier (sans fetch : la page l'interdit). */
function enOctets(image: string): Uint8Array<ArrayBuffer> {
  const b = atob(image.slice(image.indexOf(",") + 1));
  const o = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
  return o;
}

/** Réduire une photo (1 600 px au plus, JPEG) : légère pour la mémoire et le forfait. */
async function reduireImage(f: File): Promise<string> {
  const img = await createImageBitmap(f);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL("image/jpeg", 0.72);
}

/**
 * Envoyer les photos des pièces (6 à la fois), une fois l'agent connu du serveur (un nouvel agent :
 * après sa création). Rend ce qui est parti, ce qui est refusé (avec le motif), et une coupure.
 */
async function envoyerPhotos(e: Etat) {
  const travail = e.lignes.flatMap((l) => {
    const id = l.agentId;
    // (le papier d'une ligne de tableau part après elle : sinon son numéro désignerait une autre ligne au serveur)
    const attendre = ligneAEnvoyer(l);
    return id ? (l.photos ?? []).filter((x) => !x.erreur && !(x.ligne && attendre) && !papierRetenu(l, x)).map((ph) => ({ ph, id })) : [];
  });
  const faites = new Set<string>();
  const refus = new Map<string, string>();
  let coupure: unknown = null;
  if (!travail.length) return { faites, refus, coupure };
  const r = await parSix(travail, async ({ ph, id }) => {
    const fd = new FormData();
    fd.append("type", ph.type);
    fd.append("cle", ph.cle);
    fd.append("ecoleId", String(e.paquet.ecole.id));
    if (ph.ligne) fd.append("ligne", String(ph.ligne));
    if (ph.remplace) fd.append("remplace", "1");
    // (l'image est lue à l'instant de partir : six en mémoire au plus, pas toutes)
    const papier = await lireImage(ph.cle);
    if (!papier) throw new ErreurApi("Ce papier n’est plus lisible sur l’appareil : reprenez la photo.", 422);
    fd.append("fichier", papier.pdf ? new File([enOctets(papier.pdf)], `piece-${ph.cle}.pdf`, { type: "application/pdf" }) : new File([enOctets(papier.image)], `piece-${ph.cle}.jpg`, { type: "image/jpeg" }));
    return api.post(`/recensement/terrain/agent/${id}/piece`, fd);
  });
  travail.forEach((t, k) => {
    const x = r[k];
    if (x.ok) faites.add(t.ph.cle);
    else if (refusParServeur(x.erreur)) refus.set(t.ph.cle, (x.erreur as Error).message);
    else coupure ??= x.erreur;
  });
  return { faites, refus, coupure };
}
/** Un papier pris : ses images vont tout de suite dans le coffre, à part ; la fiche n'en garde que la trace. */
function nouveauPapier(type: string, d: { image: string; pdf?: string; pages?: number }, plus: Pick<PhotoPiece, "ligne" | "remplace"> = {}): PhotoPiece {
  const cle = `ph${Date.now()}`;
  garderImage(cle, { image: d.image, pdf: d.pdf });
  return { cle, type, ...plus, pages: d.pages, le: new Date().toISOString() };
}
/** Les papiers encore attachés à une fiche : les images des autres ne servent plus. */
function photosGardees() {
  const s = new Set<string>();
  for (const k of cles("ecole:")) for (const l of lire<Etat>(k)?.lignes ?? []) for (const x of l.photos ?? []) s.add(x.cle);
  return s;
}
/**
 * Ce qui est parti quitte le téléphone sans attendre la prochaine synchronisation (29/12/2026) : la mémoire
 * se remplissait. La fiche reste, avec sa marque « déjà pris ». Deux passages, le temps que la fiche s'écrive.
 */
async function effacerPhotosParties() {
  await nettoyerImages(photosGardees);
  setTimeout(() => void nettoyerImages(photosGardees), 10_000);
}
/** Les vignettes déjà faites : quelques Ko chacune (la page entière, ouverte, en prend six mille). */
const vignettes = new Map<string, string>();
/** L'image d'un papier pris, lue dans le coffre quand elle est à l'écran (petite : sa vignette). */
function ImagePapierPris({ cle, alt, className, petite }: { cle: string; alt: string; className: string; petite?: boolean }) {
  const [image, setImage] = useState<{ cle: string; src: string | null } | null>(null);
  useEffect(() => {
    let fini = false;
    const voir = async () => {
      const deja = petite && vignettes.get(cle);
      if (deja) return deja;
      const x = await lireImage(cle);
      if (!x || !petite) return x?.image ?? null;
      const mini = await vignette(x.image);
      if (vignettes.size > 60) vignettes.clear();
      vignettes.set(cle, mini);
      return mini;
    };
    voir()
      .catch(() => null)
      .then((src) => !fini && setImage({ cle, src }));
    return () => {
      fini = true;
    };
  }, [cle, petite]);
  const src = image?.cle === cle ? image.src : null;
  // (gardée sur l'appareil, pas une image du site : la balise simple suffit)
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={alt} className={className} /> : <span role="img" aria-label={alt} className={cx(className, "block bg-zinc-100")} />;
}
/** Les photos parties quittent l'appareil ; les refusées restent, avec le motif. */
const apresPhotos = (e: Etat, r: { faites: Set<string>; refus: Map<string, string> }): Etat => ({
  ...e,
  lignes: e.lignes.map((l) =>
    l.photos?.length
      ? {
          ...l,
          partie: l.partie || l.photos.some((x) => r.faites.has(x.cle)) || undefined,
          photos: l.photos.filter((x) => !r.faites.has(x.cle)).map((x) => (r.refus.has(x.cle) ? { ...x, erreur: r.refus.get(x.cle) } : x)),
          piecesPrises: [...new Set([...(l.piecesPrises ?? []), ...l.photos.filter((x) => r.faites.has(x.cle)).flatMap((x) => (x.ligne ? [x.type, `${x.type}:${x.ligne}`] : [x.type]))])],
        }
      : l,
  ),
});

/** Ajouts sur l'école (bâtiments, salles, classes) en attente d'envoi. */
const infraEnAttente = (e: Etat) => (e.infraChangements?.length ?? 0) + (e.nouveauxBatiments?.length ?? 0) + (e.nouvellesSalles?.length ?? 0) + (e.nouvellesClasses?.length ?? 0) + Object.keys(e.unitesVues ?? {}).length + Object.keys(e.unitesRenommees ?? {}).length + Object.keys(e.siglesRenommes ?? {}).length + Object.keys(e.ordreUnites ?? {}).length + (e.nouvellesUnites?.filter((u) => !u.erreur).length ?? 0);

/**
 * L'organigramme vu sur place : les unités confirmées ou introuvables (constat sur chacune), puis
 * les unités qui manquent (propositions que la DGRHAS crée), dans l'ordre (le haut d'abord).
 */
async function envoyerOrganigramme(id: number): Promise<{ faits: number; aCreer: number; aRetirer: number; direct: boolean; coupure: unknown; refus: string[] }> {
  const b = { faits: 0, aCreer: 0, aRetirer: 0, direct: false, coupure: null as unknown, refus: [] as string[] };
  const debut = lire<Etat>(`ecole:${id}`);
  if (!debut) return b;
  // Un refus du serveur (une unité retirée entre-temps…) ne bloque plus le reste, ni la
  // synchronisation de l'appareil (18/12/2026) : il est retiré et dit. Une coupure, une session
  // expirée, une panne du serveur gardent tout pour le prochain envoi.
  const essayer = async (quoi: string, envoi: () => Promise<unknown>): Promise<boolean | null> => {
    if (b.coupure) return null;
    try {
      await envoi();
      b.faits++;
      return true;
    } catch (err) {
      if (!refusParServeur(err)) return (b.coupure = err), null;
      b.refus.push(`${quoi} : ${(err as Error).message}`);
      return false;
    }
  };
  const nomDe = (x: string) => {
    const u = String(id) === x ? debut.paquet.ecole : (debut.paquet.unites ?? []).find((y) => String(y.id) === x);
    return u ? u.sigle || u.nom : "Une unité";
  };
  // (ce qui est parti quitte la file, sauf si on l'a encore changé pendant l'envoi)
  const sans = <T,>(r: Record<string, T> | undefined, x: string, parti: T | undefined) => {
    if (!r || !(x in r) || JSON.stringify(r[x]) !== JSON.stringify(parti)) return r;
    const { [x]: _parti, ...reste } = r;
    void _parti;
    return Object.keys(reste).length ? reste : undefined;
  };
  const majUnite = (e: Etat, x: string, v: Partial<UniteT>) => ({ ...e.paquet, unites: (e.paquet.unites ?? []).map((u) => (String(u.id) === x ? { ...u, ...v } : u)) });
  for (const [x, vu] of Object.entries(debut.unitesVues ?? {})) {
    const ok = await essayer(nomDe(x), () => api.post(`/recensement/terrain/ecole/${x}/constat`, { etat: vu }));
    if (ok === null) return b;
    if (ok && vu === "NEXISTE_PAS") b.aRetirer++;
    if (ok && vu === "FONCTIONNE") b.direct = true;
    changerEtat(id, (e) => ({ ...e, unitesVues: sans(e.unitesVues, x, vu), paquet: ok ? majUnite(e, x, { etat: vu }) : e.paquet }));
  }
  // Le nouveau nom et le nouveau sigle valent tout de suite dans la base ; les anciens sont gardés (17-18/12/2026)
  for (const x of new Set([...Object.keys(debut.unitesRenommees ?? {}), ...Object.keys(debut.siglesRenommes ?? {})])) {
    const nom = debut.unitesRenommees?.[x];
    const sigle = debut.siglesRenommes?.[x];
    const ok = await essayer(nomDe(x), () => api.post(`/recensement/terrain/ecole/${x}/constat`, { ...(nom ? { nomSurPlace: nom } : {}), ...(sigle !== undefined ? { sigleSurPlace: sigle } : {}), renommer: true }));
    if (ok === null) return b;
    if (ok) b.direct = true;
    changerEtat(id, (e) => ({
      ...e,
      unitesRenommees: sans(e.unitesRenommees, x, nom),
      siglesRenommes: sans(e.siglesRenommes, x, sigle),
      paquet: ok ? majUnite(e, x, { ...(nom ? { nom } : {}), ...(sigle !== undefined ? { sigle: sigle || null } : {}) }) : e.paquet,
    }));
  }
  // L'ordre des unités (« Monter / Descendre », 18/12/2026) : vaut tout de suite. Seules les unités
  // encore sous cette structure partent (une unité retirée par la DGRHAS depuis est laissée)
  for (const [parent, tous] of Object.entries(debut.ordreUnites ?? {})) {
    const freres = new Set((debut.paquet.unites ?? []).filter((u) => String(u.parentId) === parent).map((u) => u.id));
    const ids = tous.filter((x) => freres.has(x));
    const ok = ids.length > 1 ? await essayer(`L’ordre sous ${nomDe(parent)}`, () => api.post(`/recensement/terrain/ecole/${parent}/ordre-unites`, { ids })) : false;
    if (ok === null) return b;
    if (ok) b.direct = true;
    changerEtat(id, (e) => {
      const suite = { ...e, ordreUnites: sans(e.ordreUnites, parent, tous) };
      if (!ok) return suite;
      const rang = new Map(ids.map((x, k) => [x, k]));
      const unites = [...(e.paquet.unites ?? [])];
      const places = unites.map((u, k) => (rang.has(u.id) ? k : -1)).filter((k) => k >= 0);
      const ranges = places.map((k) => unites[k]).sort((a, c) => rang.get(a.id)! - rang.get(c.id)!);
      places.forEach((k, i) => (unites[k] = ranges[i]));
      return { ...suite, paquet: { ...e.paquet, unites } };
    });
  }
  for (const u of debut.nouvellesUnites ?? []) {
    const avant = b.refus.length;
    const ok = await essayer(u.nom, () =>
      api.post("/recensement/terrain/ecoles-signalees", {
        cle: u.cle,
        nom: u.nom,
        sigle: u.sigle || null,
        departementId: debut.paquet.ecole.departementId,
        unite: { niveau: u.niveau, parentId: u.parent.startsWith("id:") ? Number(u.parent.slice(3)) : null, parentCle: u.parent.startsWith("cle:") ? u.parent.slice(4) : null },
      }),
    );
    if (ok === null) return b;
    if (ok) b.aCreer++;
    // (elle reste dans l'organigramme, « envoyée », jusqu'à ce que la DGRHAS la crée : 18/12/2026)
    changerEtat(id, (e) =>
      ok
        ? {
            ...e,
            nouvellesUnites: (e.nouvellesUnites ?? []).filter((x) => x.cle !== u.cle),
            paquet: { ...e.paquet, unitesProposees: [...(e.paquet.unitesProposees ?? []).filter((x) => x.cle !== u.cle), { cle: u.cle, nom: u.nom, sigle: u.sigle || null, niveau: u.niveau, parent: u.parent }] },
          }
        : { ...e, nouvellesUnites: (e.nouvellesUnites ?? []).map((x) => (x.cle === u.cle ? { ...x, erreur: b.refus[avant]?.slice(u.nom.length + 3) } : x)) },
    );
  }
  return b;
}
/** Une école trouvée sur place mais absente de la liste : gardée sur l'appareil jusqu'à l'envoi. */
interface PropositionEcole {
  cle: string;
  nom: string;
  /** Une école, ou une structure administrative (service, inspection, direction…), 18/12/2026. */
  nature?: string;
  cycle: string;
  localite: string;
  departementId: number | null;
  agentsSurPlace: string;
  responsable: string;
  telephone: string;
  observation: string;
  latitude?: number | null;
  longitude?: number | null;
  precision?: number | null;
  /** Refusée par le serveur (19/12/2026) : le motif ; elle n’arrête plus les autres. */
  erreur?: string;
}
async function envoyerPropositions() {
  for (const x of lirePropositions()) {
    const { erreur: _avant, ...envoi } = x;
    void _avant;
    try {
      await api.post("/recensement/terrain/ecoles-signalees", { ...envoi, agentsSurPlace: x.agentsSurPlace ? Number(x.agentsSurPlace) : null });
    } catch (err) {
      if (!refusParServeur(err)) throw err;
      garderPropositions(lirePropositions().map((y) => (y.cle === x.cle ? { ...y, erreur: (err as Error).message } : y)));
      continue;
    }
    garderPropositions(lirePropositions().filter((y) => y.cle !== x.cle));
  }
}

let compteEnCours: ReturnType<typeof setTimeout> | undefined;
/** Les écoles signalées qui attendent l'envoi : toujours lues dans le coffre, l'écran suit chaque changement. */
const PROPOSITIONS_CHANGEES = "dgrhas:propositions";
const lirePropositions = () => lire<PropositionEcole[]>("propositions") ?? [];
function garderPropositions(l: PropositionEcole[]) {
  ecrire("propositions", l);
  window.dispatchEvent(new Event(PROPOSITIONS_CHANGEES));
}
function usePropositions() {
  const [l, setL] = useState(lirePropositions);
  useEffect(() => {
    const relire = () => setL(lirePropositions());
    window.addEventListener(PROPOSITIONS_CHANGEES, relire);
    return () => window.removeEventListener(PROPOSITIONS_CHANGEES, relire);
  }, []);
  return l;
}

/** Compter ce qui attend l'envoi (peu après chaque saisie) et le garder hors du coffre. */
function compterEnAttente() {
  clearTimeout(compteEnCours);
  compteEnCours = setTimeout(() => {
    const n = ecolesTelechargees().reduce((t, e) => t + e.enAttente, 0) + lirePropositions().length;
    void noterEnAttente(n);
  }, 1500);
}

/** L'école ouverte à l'écran : la synchronisation ne la touche pas (on y travaille). */
let ecoleOuverte: number | null = null;
let synchroEnCours: Promise<ResultatSynchro | null> | null = null;
const idsBase = () => cles("base:").filter((k) => /^base:\d+$/.test(k));

/**
 * Où est passée cette ligne d'un tableau dans celui reçu maintenant : la même, sinon celle qui lui
 * ressemble le plus (complétée ailleurs) ; 0 si elle n'y est plus.
 */
function placeDeLaLigne(ligne: string, apres: string[]) {
  const pareille = apres.indexOf(ligne) + 1;
  if (pareille) return pareille;
  // (« Oui », « Nationale » : des réponses que plusieurs lignes ont en commun ne désignent personne)
  const parle = (x: string) => !!x && !/^(oui|non|nationale|locale)$/i.test(x);
  const cases = ligne.split(" | ").map((x) => x.trim());
  const notes = apres.map((x) => x.split(" | ").filter((y, k) => parle(y.trim()) && y.trim() === cases[k]).length);
  const mieux = Math.max(0, ...notes);
  return mieux && mieux * 2 >= cases.filter(parle).length ? notes.indexOf(mieux) + 1 : 0;
}
/** Le même contenu (l'ordre ne compte pas). */
const memesCodes = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/**
 * Une fiche de l'appareil prend ce que la base sait maintenant (28/12/2026 : un deuxième téléphone redemandait
 * des papiers déjà reçus) : ce que d'autres ont envoyé arrive rubrique par rubrique ; ce qui est saisi ici et
 * attend l'envoi ne bouge pas. « ailleurs » : quelqu'un d'autre l'a complétée. « attend » : on est dans cette
 * fiche, un tableau changé ailleurs viendra à la mise à jour suivante.
 */
function reprendreLigne(p: Paquet, l: Ligne, a: Paquet["agents"][number], dedans = false): { l: Ligne; ailleurs: boolean; attend: boolean } {
  const n = nouvelleLigne(p, a);
  // Le cycle va avec le diplôme, la date de promotion avec les promotions : saisis ici ensemble, ils le restent
  const ici = new Set(changees(l));
  if (ici.has("DIPLOME_PRO")) for (const k of ["CYCLE_DIPLOME", "SPECIALITE_DIPLOME"]) ici.add(k);
  if (ici.has("PROMOTIONS")) ici.add("DATE_GRADE");
  const cycle = ici.has("DIPLOME_PRO") && !("CYCLE_DIPLOME" in l.valeurs) ? p.colonnes.find((c) => c.code === "CYCLE_DIPLOME") : undefined;
  // (rubrique apparue depuis, et diplôme changé ici : le cycle de la base est celui de l'ancien)
  const suivant = cycle && cycleApresDiplome(cycle.parDiplome, l.origine.DIPLOME_PRO, l.valeurs.DIPLOME_PRO, n.valeurs.CYCLE_DIPLOME);
  // Il arrive ici et n'est pas encore envoyé : toute sa fiche partira d'ici
  if (l.rattacher) {
    const ajout = Object.fromEntries(p.colonnes.filter((c) => !(c.code in l.valeurs)).map((c) => [c.code, n.valeurs[c.code]]));
    return { l: { ...l, valeurs: { ...ajout, ...(suivant !== undefined ? { CYCLE_DIPLOME: suivant } : {}), ...l.valeurs }, piecesPrises: n.piecesPrises, constat: n.constat ?? l.constat }, ailleurs: false, attend: false };
  }
  const bouge = (code: string) => code in l.origine && (n.origine[code] ?? "") !== (l.origine[code] ?? "");
  const tenus = dedans ? p.colonnes.filter((c) => c.type === "TABLEAU" && bouge(c.code)).map((c) => c.code) : [];
  const valeurs = { ...n.valeurs };
  const origine = { ...n.origine };
  for (const k of ici) if (k in l.valeurs) valeurs[k] = l.valeurs[k] ?? "";
  if (suivant !== undefined) valeurs.CYCLE_DIPLOME = suivant;
  for (const k of tenus) {
    valeurs[k] = l.valeurs[k] ?? "";
    origine[k] = l.origine[k] ?? "";
  }
  // Les papiers déjà reçus ; celui d'une ligne de tableau porte le numéro de sa ligne, telle qu'on la voit ici
  const recus = n.piecesPrises ?? [];
  const prises = recus.filter((c) => !(c.includes(":") && TABLEAU_DE[c.split(":")[0]]));
  const suivi: NonNullable<Ligne["suiviLignes"]> = {};
  let photos = l.photos;
  for (const [type, tableau] of Object.entries(TABLEAU_DE)) {
    const deType = (x: string[] | undefined) => (x ?? []).filter((c) => c.startsWith(`${type}:`));
    const s = l.suiviLignes?.[type];
    if (tenus.includes(tableau)) {
      prises.push(...deType(l.piecesPrises));
      if (s !== undefined) suivi[type] = s;
    } else if (!ici.has(tableau)) {
      prises.push(...deType(recus));
      // (un papier pas encore parti suit sa ligne)
      if (bouge(tableau)) {
        const [avant, apres] = [lignesDuTableau(l.origine[tableau]), lignesDuTableau(n.origine[tableau])];
        photos = photos?.map((x) => (x.type === type && x.ligne ? { ...x, ligne: placeDeLaLigne(avant[x.ligne - 1] ?? "", apres) || x.ligne } : x));
      }
    } else if (bouge(tableau) || s === null) {
      // (changé ici et ailleurs : on ne sait plus quelle ligne est laquelle, le serveur les retrouvera)
      prises.push(...deType(l.piecesPrises));
      suivi[type] = null;
    } else {
      const restent = s?.restent ?? lignesRecues(l, type);
      const numeros = deType(recus).map((c) => Number(c.slice(type.length + 1)));
      prises.push(...numeros.filter((k) => restent.includes(k)).map((k) => `${type}:${restent.indexOf(k) + 1}`));
      if (s) suivi[type] = { restent: s.restent, retirees: numeros.filter((k) => !restent.includes(k)) };
    }
  }
  const dispo = l.dispo === (n.dispoBase ?? null) ? undefined : l.dispo;
  const suite: Ligne = {
    ...l,
    rang: n.rang,
    aussi: n.aussi,
    aControler: n.aControler,
    constat: n.constat,
    chef: n.chef,
    nomination: n.nomination,
    statut: l.statut !== l.statutOrigine ? l.statut : n.statut,
    statutOrigine: n.statut,
    valeurs,
    origine,
    photos,
    piecesPrises: prises,
    suiviLignes: Object.keys(suivi).length ? suivi : undefined,
    dateGradeSous: ici.has("PROMOTIONS") ? l.dateGradeSous : undefined,
    dispo,
    dispoBase: n.dispoBase,
    cycleAilleurs: undefined,
    bureau: dispo === undefined && l.bureau === (a.uniteId ?? p.ecole.id) ? undefined : l.bureau,
    bureauEnvoye: undefined,
    partie: undefined,
  };
  const ailleurs =
    !l.partie &&
    (l.statutOrigine !== n.statut ||
      p.colonnes.some((c) => bouge(c.code) && !tenus.includes(c.code)) ||
      !memesCodes(l.piecesPrises ?? [], prises) ||
      (!!n.constat && (l.constat?.presence !== n.constat.presence || (l.constat.observation ?? null) !== (n.constat.observation ?? null))));
  // (rien de changé : la même ligne, l'écran ne la redessine pas)
  return { l: JSON.stringify(suite) === enJson(l) ? l : suite, ailleurs, attend: tenus.length > 0 };
}
/**
 * Ce qui attend l'envoi et se voit dans l'école elle-même est remis sur la version reprise (18/12/2026) : les
 * heures notées, la position, l'adresse, les bâtiments, salles, classes renommés ou supprimés.
 */
function remettreAttente(deja: Etat, p: Paquet, lignes: Ligne[]): Etat {
  const heures = deja.edt?.plages;
  const avant = deja.paquet.edt;
  const reglages = deja.edt?.reglages && avant ? { jours: avant.jours, creneaux: avant.creneaux, horaires: avant.horaires, heuresEnseignant: avant.heuresEnseignant, propres: true } : {};
  const a = deja.adresse;
  const paquet: Paquet = {
    ...p,
    ...((heures || deja.edt?.reglages) && p.edt ? { edt: { ...p.edt, ...reglages, plages: { ...p.edt.plages, ...heures } } } : {}),
    ecole: { ...p.ecole, ...deja.positions.ecole, ...(a ? { quartier: a.quartier || null, adresse: a.adresse || null } : {}) },
    batiments: p.batiments.map((b) => ({ ...b, ...deja.positions.batiments[b.id] })),
  };
  let suite: Etat = { ...deja, paquet, lignes, infraChangements: undefined, ...(a ? { adresse: { ...a, avant: { quartier: p.ecole.quartier ?? "", adresse: p.ecole.adresse ?? "" } } } : {}) };
  for (const c of deja.infraChangements ?? []) suite = changerInfra(suite, c);
  return suite;
}
/** Ce qu'une mise à jour a apporté, fait par d'autres (un autre téléphone, le bureau). */
interface Apport {
  completes: number;
  ajoutes: number;
  retires: number;
}
/** L'école ouverte prend ce que la base sait maintenant : chaque ligne reste à sa place, celle où l'on travaille aussi. */
function fusionnerPaquet(deja: Etat, p: Paquet): Apport & { etat: Etat } {
  const parId = new Map(p.agents.map((a) => [a.id, a]));
  const garder = new Set(aGarder(deja));
  const r = { completes: 0, ajoutes: 0, retires: 0 };
  let attend = false;
  const lignes: Ligne[] = [];
  for (const l of deja.lignes) {
    const a = l.agentId === null ? undefined : parId.get(l.agentId);
    if (a) {
      const x = reprendreLigne(p, l, a, enMain(l));
      lignes.push(x.l);
      if (x.ailleurs) r.completes++;
      attend ||= x.attend;
    } else if (l.agentId === null || l.rattacher || garder.has(l) || touchees.has(l.cle)) lignes.push(l);
    // (parti d'ici, « ne travaille plus ici » ou « à la disposition » : on le sait déjà)
    else if (!l.partie) r.retires++;
  }
  // Ceux que d'autres ont ajoutés : à leur place dans l'ordre de la base, après celui qui les précède
  const ici = new Set(lignes.map((l) => l.agentId));
  const apres = new Map<number | null, Ligne[]>();
  let precedent: number | null = null;
  for (const a of p.agents) {
    if (ici.has(a.id)) precedent = a.id;
    else {
      apres.set(precedent, [...(apres.get(precedent) ?? []), nouvelleLigne(p, a)]);
      r.ajoutes++;
    }
  }
  const suite: Ligne[] = [];
  const poser = (k: number | null) => {
    suite.push(...(apres.get(k) ?? []));
    apres.delete(k);
  };
  for (const l of lignes) {
    if (l.agentId !== null) poser(null);
    suite.push(l);
    if (l.agentId !== null) poser(l.agentId);
  }
  poser(null);
  // (un tableau remis à plus tard : sans empreinte, l'école entière revient au passage suivant)
  return { ...r, etat: remettreAttente(deja, attend ? { ...p, empreinte: "" } : p, suite) };
}
/** Combien d'envois de chaque école sont partis d'ici : une lecture commencée avant l'un d'eux ne vaut plus. */
const envoisPartis = new Map<number, number>();
/**
 * L'école ouverte suit ce que les autres envoient (28/12/2026). Le serveur ne renvoie l'école que si elle a
 * changé (son empreinte). null : un envoi est parti d'ici pendant la lecture, elle est à refaire.
 */
async function reprendreEcole(id: number): Promise<Apport | null> {
  await envoisEnCours.get(id);
  const e = lire<Etat>(`ecole:${id}`);
  if (!e) return null;
  const partis = envoisPartis.get(id);
  // (une rubrique apparue depuis le téléchargement : l'école est relue en entier pour la remplir)
  const presents = new Set(e.paquet.agents.map((a) => a.id));
  const entiere = e.lignes.some((l) => l.agentId !== null && presents.has(l.agentId) && e.paquet.colonnes.some((c) => !(c.code in l.valeurs)));
  const r = await api.get<{ inchangee: true } | PaquetBase>(`/recensement/terrain/ecole/${id}?empreinte=${entiere ? "" : encodeURIComponent(e.paquet.empreinte ?? "")}`);
  if (envoisPartis.get(id) !== partis) return null;
  const apport: Apport = { completes: 0, ajoutes: 0, retires: 0 };
  if ("inchangee" in r) return apport;
  changerEtat(id, (x) => {
    const { colonnes, statuts, referentiels, pieces } = x.paquet;
    const { etat, ...bilan } = fusionnerPaquet(x, { ...r, colonnes, statuts, referentiels, pieces });
    Object.assign(apport, bilan);
    return etat;
  });
  return apport;
}
/** « 2 agents complétés, 1 ajouté » : ce que la mise à jour a apporté (null : rien de nouveau chez les agents). */
function direApport(r: Apport): string | null {
  const dit = [
    [r.completes, "complété"],
    [r.ajoutes, "ajouté"],
    [r.retires, "retiré"],
  ].flatMap(([n, quoi], i, l) => (n ? [`${n}${l.slice(0, i).some(([x]) => x) ? "" : ` agent${Number(n) > 1 ? "s" : ""}`} ${quoi}${Number(n) > 1 ? "s" : ""}`] : []));
  return dit.length ? `Mis à jour avec ce que d’autres ont envoyé : ${dit.join(", ")}.` : null;
}

/** Ranger une école reçue : prête à compléter (mission) ou en lecture ; les lignes en attente restent. */
function rangerPaquet(brut: PaquetBase, dansMission: boolean): boolean {
  const id = brut.ecole.id;
  if (id === ecoleOuverte) return false;
  // (l'équipe est devant elle, la base la met ailleurs : elle reste dans la mission)
  const mission = dansMission || !!lire<Etat>(`ecole:${id}`)?.ici;
  if (!mission) {
    // (une école qui quitte la mission mais attend encore l'envoi reste prête à compléter)
    const deja = lire<Etat>(`ecole:${id}`);
    if (deja && aConserver(deja)) return false;
    if (deja) ecrire(`ecole:${id}`, null);
    ecrire(`base:${id}`, brut);
    return true;
  }
  const champs = lire<{ colonnes: Colonne[]; statuts: Paquet["statuts"]; referentiels?: RefsEcole; pieces?: TypePiece[] }>("base:colonnes");
  if (!champs) return false;
  const p: Paquet = { ...brut, colonnes: champs.colonnes, statuts: champs.statuts, referentiels: champs.referentiels, pieces: champs.pieces };
  const deja = lire<Etat>(`ecole:${id}`);
  ecrire(`base:${id}`, null);
  if (!deja) {
    ecrire(`ecole:${id}`, { paquet: p, lignes: p.agents.map((a) => nouvelleLigne(p, a)), positions: { batiments: {} } } satisfies Etat);
    return true;
  }
  // Les lignes en attente gardent ce qu'a saisi l'équipe et prennent le reste ; les autres sont la base à jour
  const parId = new Map(p.agents.map((a) => [a.id, a]));
  const attente = aGarder(deja).map((l) => {
    const a = l.agentId !== null ? parId.get(l.agentId) : undefined;
    return a ? reprendreLigne(p, l, a).l : l;
  });
  const parAgent = new Map(attente.filter((l) => l.agentId !== null).map((l) => [l.agentId as number, l]));
  const presents = new Set(p.agents.map((a) => a.id));
  const lignes = [...attente.filter((l) => l.agentId === null || !presents.has(l.agentId)), ...p.agents.map((a) => parAgent.get(a.id) ?? nouvelleLigne(p, a))];
  // (tout ce qui attend l'envoi est gardé : positions, infrastructure, constat, adresse, emploi du temps…)
  ecrire(`ecole:${id}`, remettreAttente(deja, p, lignes) satisfies Etat);
  return true;
}

/** Ce qui a changé dans la mission, dit une fois au recenseur (jusqu'à « J'ai compris »). */
interface AvisMission {
  ajoutes: { nom: string; structures: number }[];
  retires: { nom: string; aEnvoyer: number }[];
}
/**
 * Les départements de la mission ont changé : les écoles passent d'un rangement à l'autre. Toute la
 * base du pays est déjà sur l'appareil : rien à retélécharger. Une école retirée qui attend encore
 * l'envoi reste telle quelle, avec tout ce qui y a été saisi.
 */
function appliquerMission(departements: { id: number; nom: string }[]) {
  const info = lire<InfoBase>("base:info");
  if (!info) return;
  const mission = departements.map((d) => d.id);
  const nouveaux = departements.filter((d) => !info.mission.includes(d.id));
  const partis = info.mission.filter((d) => !mission.includes(d));
  const nombre = new Map<number, number>();
  if (nouveaux.length)
    for (const k of idsBase()) {
      const p = lire<PaquetBase>(k);
      const d = p?.ecole.departementId ?? 0;
      if (p && mission.includes(d) && rangerPaquet(p, true)) nombre.set(d, (nombre.get(d) ?? 0) + 1);
    }
  const restent = new Map<number, number>();
  for (const k of cles("ecole:")) {
    const e = lire<Etat>(k);
    const d = e?.paquet.ecole.departementId ?? 0;
    if (!e || e.ici || mission.includes(d)) continue;
    const { colonnes: _c, statuts: _s, referentiels: _r, pieces: _p, ...brut } = e.paquet;
    void [_c, _s, _r, _p];
    if (!rangerPaquet(brut, false)) restent.set(d, (restent.get(d) ?? 0) + nombreEnAttente(e));
  }
  if (!nouveaux.length && !partis.length) return;
  ecrire("base:info", { ...info, mission });
  // (au tout premier téléchargement, rien à annoncer)
  if (!info.complete) return;
  const noms = new Map([...tousDepartements(), { id: 0, nom: "Administration centrale" }].map((d) => [d.id, d.nom]));
  const avis: AvisMission = {
    ajoutes: nouveaux.map((d) => ({ nom: d.nom, structures: nombre.get(d.id) ?? 0 })),
    retires: partis.map((d) => ({ nom: noms.get(d) ?? "un département", aEnvoyer: restent.get(d) ?? 0 })),
  };
  ecrire("mission:avis", avis);
  window.dispatchEvent(new CustomEvent(MISSION_CHANGEE));
}
/** La mission reçue du serveur : gardée, et les écoles de l'appareil rangées d'après elle. */
async function recevoirMission(m: MissionT) {
  ecrire("mission", m);
  await fixerEffacement(m.effacerApres ?? null);
  if (m.aujourdhui) await noterServeur(m.aujourdhui);
  appliquerMission(m.departements ?? []);
}
/** Événement : la mission reçue n'est plus la même (la carte et la liste se relisent). */
const MISSION_CHANGEE = "dgrhas:terrain-mission";

/** Les paquets de ces écoles, par lots de 100 (la barre avance, la coupure ne fait rien perdre). */
async function prendreEcoles(ids: number[], mission: number[], apresLot?: (paquets: PaquetBase[]) => void) {
  for (let i = 0; i < ids.length; i += 100) {
    const { paquets } = await api.post<{ paquets: PaquetBase[] }>("/recensement/terrain/base/ecoles", { ids: ids.slice(i, i + 100) });
    for (const p of paquets) rangerPaquet(p, mission.includes(p.ecole.departementId ?? 0));
    apresLot?.(paquets);
  }
}

/**
 * Le premier téléchargement de la base du pays (ou sa reprise) : les départements de la mission
 * d'abord (avec leurs écoles et inspections pour la recherche), puis le reste du pays.
 */
async function telechargerBase(suivre: (p: ProgresBase) => void, toutReprendre = false) {
  const plan = await api.get<PlanBase>("/recensement/terrain/base/plan");
  const avant = lire<InfoBase>("base:info");
  const faites = new Set(toutReprendre ? [] : (avant?.faites ?? []));
  const total = plan.departements.reduce((n, d) => n + d.agents, 0);
  let fait = plan.departements.reduce((n, d) => n + (d.ids.length ? Math.round((d.agents * d.ids.filter((x) => faites.has(x)).length) / d.ids.length) : 0), 0);
  const info: InfoBase = { mission: plan.mission, faites: [...faites], departements: plan.departements.length, ecoles: 0, agents: total, complete: false, synchro: avant?.synchro ?? null };
  ecrire("base:info", info);
  for (const [rang, d] of plan.departements.entries()) {
    const mission = plan.mission.includes(d.id);
    const reste = d.ids.filter((x) => !faites.has(x));
    if (!reste.length) continue;
    suivre({ fait, total, departement: d.nom, rang: rang + 1, nombre: plan.departements.length, etape: `${d.nom}${mission ? " (votre mission)" : ""} : ${d.ids.length - reste.length} structure(s) sur ${d.ids.length}` });
    if (mission) {
      // Les colonnes du formulaire, les écoles et inspections du département (recherche d'une école)
      const r = await api.get<Departement>(`/recensement/terrain/departement/${d.id}`);
      poserCommun({ colonnes: r.colonnes, statuts: r.statuts, referentiels: r.referentiels, pieces: (r as { pieces?: TypePiece[] }).pieces });
      ecrire("ecoles", [...(lire<EcoleListe[]>("ecoles") ?? []).filter((e) => e.departementId !== d.id), ...r.structures]);
      for (const p of r.paquets) rangerPaquet(p, true);
      ecrire(`departement:${d.id}`, { le: r.telechargeLe, ecoles: r.paquets.length, agents: r.paquets.reduce((n, p) => n + p.agents.length, 0), gardees: 0 });
      fait += r.paquets.filter((p) => !faites.has(p.ecole.id)).reduce((n, p) => n + p.agents.length, 0);
      d.ids.forEach((x) => faites.add(x));
    } else {
      // Les colonnes sont nécessaires avant tout. Reprendre l'API si l'ancien cache ne contient pas
      // encore la liste modale du grade (mise à jour arrivée après un téléchargement précédent).
      const anciens = lire<{ colonnes: Colonne[] }>("base:colonnes");
      const gradeModal = anciens?.colonnes.find((x) => x.code === "GRADE")?.choix?.length;
      if (!anciens || !gradeModal) {
        const c = await api.get<{ colonnes: Colonne[]; statuts: Paquet["statuts"]; referentiels?: RefsEcole; pieces?: TypePiece[] }>("/recensement/terrain/colonnes");
        poserCommun(c);
      }
      await prendreEcoles(reste, plan.mission, (paquets) => {
        paquets.forEach((p) => faites.add(p.ecole.id));
        fait += paquets.reduce((n, p) => n + p.agents.length, 0);
        suivre({ fait, total, departement: d.nom, rang: rang + 1, nombre: plan.departements.length, etape: `${d.nom} : ${d.ids.filter((x) => faites.has(x)).length} structure(s) sur ${d.ids.length}` });
        ecrire("base:info", { ...info, faites: [...faites] });
      });
    }
    ecrire("base:info", { ...info, faites: [...faites] });
  }
  suivre({ fait: total, total, departement: "", rang: plan.departements.length, nombre: plan.departements.length, etape: "Liste nationale (recherche rapide d’un agent)…" });
  await garderAnnuaire(null);
  // L'outil du scanner de documents (10 Mo), pris une fois : il marchera sans réseau
  suivre({ fait: total, total, departement: "", rang: plan.departements.length, nombre: plan.departements.length, etape: "Outil pour scanner les documents…" });
  await garderScanner();
  const ecoles = cles("ecole:").length + idsBase().length;
  ecrire("base:info", { ...info, faites: [...faites], ecoles, complete: true, synchro: plan.le });
}

/** Ce qu'un envoi a fait (une structure) : ce qui est parti, ce qui est refusé, ce qui a coupé. */
interface BilanEnvoi {
  agents: number;
  /** Lignes d'agents refusées (en rouge dans la liste). */
  lignesRouges: number;
  /** Rubriques refusées dans des fiches dont tout le reste est parti. */
  cases: number;
  photos: number;
  /** Les autres informations parties (constat, position, adresse, horaires, bâtiments, organigramme). */
  infos: number;
  erreurs: string[];
  correction: boolean;
  autreConstat: boolean;
  organigrammeDirect: boolean;
  unitesACreer: number;
  unitesARetirer: number;
  aVerifier: number;
  deces: number;
  memes: number;
  /** Agents partis dont rien ne change avant la décision de la DGRHAS. */
  enAttenteSeulement: number;
  /** Réseau coupé, session expirée, serveur en panne : le reste est gardé et repartira. */
  coupure: unknown;
}
const envoisEnCours = new Map<number, Promise<BilanEnvoi>>();
/**
 * Envoyer tout ce qui attend dans une structure (19/12/2026 : une seule fonction, pour « Envoyer » et
 * pour la synchronisation). Un seul envoi à la fois par structure. Chaque chose partie est notée
 * aussitôt sur l'appareil : une coupure au milieu ne fait rien refaire, et ce qui est saisi pendant
 * l'envoi reste à envoyer. Un refus est dit et n'empêche pas le reste de partir.
 */
function envoyerStructure(id: number): Promise<BilanEnvoi> {
  const deja = envoisEnCours.get(id);
  if (deja) return deja;
  const p = envoyerTout(id).finally(() => envoisEnCours.delete(id));
  envoisEnCours.set(id, p);
  envoisPartis.set(id, (envoisPartis.get(id) ?? 0) + 1);
  return p;
}
async function envoyerTout(id: number): Promise<BilanEnvoi> {
  const b: BilanEnvoi = { agents: 0, lignesRouges: 0, cases: 0, photos: 0, infos: 0, erreurs: [], correction: false, autreConstat: false, organigrammeDirect: false, unitesACreer: 0, unitesARetirer: 0, aVerifier: 0, deces: 0, memes: 0, enAttenteSeulement: 0, coupure: null };
  const refus: string[] = [];
  const etape = async (quoi: string, faire: (e: Etat) => Promise<void>) => {
    const e = lire<Etat>(`ecole:${id}`);
    if (!e || b.coupure) return;
    try {
      await faire(e);
    } catch (err) {
      if (refusParServeur(err)) refus.push(`${quoi} : ${(err as Error).message}`);
      else b.coupure = err;
    }
  };
  // Ce que l'équipe a noté sur l'école (état, « terminée », ce que la base a de faux) : d'abord
  await etape("Ce que vous constatez", async (e) => {
    const c = e.constatEcole;
    if (!c) return;
    const apres = await envoyerConstatEcole(e);
    b.infos++;
    b.correction = !!c.correction || !!c.nomSurPlace?.trim();
    b.autreConstat = !!c.etat || !!c.responsable || !!c.observation || !!c.telephone || c.terminee !== undefined;
    changerEtat(id, (x) => ({ ...x, constatEcole: x.constatEcole === c ? undefined : x.constatEcole, paquet: { ...x.paquet, ecole: { ...x.paquet.ecole, constat: apres.paquet.ecole.constat } } }));
  });
  // Les agents
  // (par 100 : la limite du serveur est 500 lignes, et un petit envoi passe mieux sur un réseau faible)
  const aPartir = aEnvoyer(lire<Etat>(`ecole:${id}`) ?? { lignes: [] as Ligne[] }).map((l) => l.cle);
  for (let i = 0; i < aPartir.length; i += 100) await etape("Les agents", async (e) => {
    const cesLignes = new Set(aPartir.slice(i, i + 100));
    const parties = aEnvoyer(e).filter((l) => cesLignes.has(l.cle));
    if (!parties.length) return;
    // (« partiel » : une rubrique refusée ne retient plus le reste de la fiche, 28/12/2026)
    const { resultats } = await api.post<{ resultats: { cle: string; ok: boolean; id?: number; erreur?: string; semblables?: Semblable[]; refusees?: RubriqueRefusee[] }[] }>("/recensement/terrain/envoyer", { modifications: modificationsDe(e).filter((m) => cesLignes.has(m.cle)), partiel: true });
    const parCle = new Map(resultats.map((r) => [r.cle, r]));
    const envoyees = new Map(parties.map((l) => [l.cle, l]));
    const bonnes = parties.filter((l) => parCle.get(l.cle)?.ok);
    const rouges = resultats.filter((r) => !r.ok);
    b.agents += bonnes.length;
    b.lignesRouges += rouges.length;
    b.erreurs.push(...rouges.map((r) => `${envoyees.get(r.cle)?.valeurs.NOMS_PRENOMS || "Ligne"} : ${r.erreur}`));
    for (const l of bonnes)
      for (const x of parCle.get(l.cle)?.refusees ?? []) {
        b.cases++;
        b.erreurs.push(`${l.valeurs.NOMS_PRENOMS || l.origine.NOMS_PRENOMS || "Ligne"} : ${x.erreur}`);
      }
    b.aVerifier += bonnes.filter((l) => l.aVerifier && !l.aVerifierEnvoye && !!l.agentId).length;
    b.deces += bonnes.filter((l) => l.presence === "DECEDE").length;
    b.memes += bonnes.filter((l) => l.presence === "DOUBLON").length;
    b.enAttenteSeulement += bonnes.filter((l) => !l.nouveau && !l.rattacher && l.bureau === undefined && dispoAEnvoyer(l) === undefined && l.statut === l.statutOrigine && !changees(l).length && (attendConfirmation(l) || (!l.presence && !!l.aVerifier))).length;
    changerEtat(id, (x) => ({
      ...x,
      lignes: x.lignes
        .map((l) => {
          const r = parCle.get(l.cle);
          const s = envoyees.get(l.cle);
          if (!r || !s) return l;
          return r.ok ? apresEnvoi(l, r, s) : { ...l, erreur: r.erreur, semblables: r.semblables };
        })
        // (retiré et parti au serveur : il n'est plus dans cette structure)
        .filter((l) => !(l.retire && envoyees.get(l.cle)?.retire && parCle.get(l.cle)?.ok)),
    }));
  });
  // Les positions prélevées sans connexion
  await etape("Position", async (e) => {
    const pos = e.positions.ecole;
    if (!pos) return;
    await api.put(`/etablissements/${id}/localisation`, { ...pos, precision: pos.precisionGps });
    b.infos++;
    changerEtat(id, (x) => (x.positions.ecole === pos ? { ...x, positions: { batiments: x.positions.batiments } } : x));
  });
  for (const bat of Object.keys(lire<Etat>(`ecole:${id}`)?.positions.batiments ?? {}))
    await etape("Position d’un bâtiment", async (e) => {
      const pos = e.positions.batiments[bat];
      if (!pos) return;
      const sortir = () => changerEtat(id, (x) => (x.positions.batiments[bat] === pos ? { ...x, positions: { ...x.positions, batiments: Object.fromEntries(Object.entries(x.positions.batiments).filter(([k]) => k !== bat)) } } : x));
      try {
        await api.put(`/etablissements/${id}/batiments/${bat}/localisation`, { ...pos, precision: pos.precisionGps });
      } catch (err) {
        // (bâtiment supprimé entre-temps : sa position ne sert plus)
        if (err instanceof ErreurApi && err.statut === 404) return sortir();
        throw err;
      }
      b.infos++;
      sortir();
    });
  await etape("Adresse", async (e) => {
    const a = e.adresse;
    if (!a) return;
    await api.put(`/etablissements/${id}/adresse`, { quartier: a.quartier, adresse: a.adresse });
    b.infos++;
    changerEtat(id, (x) => ({ ...x, adresse: x.adresse === a ? undefined : x.adresse }));
  });
  await etape("Emploi du temps", async (e) => {
    const envoye = e.edt;
    if (!envoye) return;
    const r = await envoyerEdt(id, envoye);
    b.infos += edtEnAttente(envoye) - edtEnAttente(r.reste);
    refus.push(...r.erreurs);
    changerEtat(id, (x) => ({ ...x, edt: x.edt === envoye ? r.reste : x.edt }));
    if (r.coupure) throw r.coupure;
  });
  await etape("Bâtiments, salles, classes", async () => {
    const r = await envoyerBatiments(id);
    b.infos += r.faits;
    refus.push(...r.refus);
    if (r.coupure) throw r.coupure;
  });
  await etape("Organigramme", async () => {
    const r = await envoyerOrganigramme(id);
    b.infos += r.faits;
    b.unitesACreer = r.aCreer;
    b.unitesARetirer = r.aRetirer;
    b.organigrammeDirect = r.direct;
    refus.push(...r.refus);
    if (r.coupure) throw r.coupure;
  });
  // Les photos des pièces, dans la fiche de chaque agent
  await etape("Photos", async (e) => {
    if (!photosEnAttente(e)) return;
    const r = await envoyerPhotos(e);
    b.photos = r.faites.size;
    b.erreurs.push(...[...r.refus.values()].map((m) => `Photo : ${m}`));
    changerEtat(id, (x) => apresPhotos(x, r));
    if (r.faites.size) void effacerPhotosParties();
    if (r.coupure) throw r.coupure;
  });
  b.erreurs.push(...refus);
  // (ce qui est refusé, hors des lignes d'agents : redit à l'ouverture de la structure)
  if (!b.coupure) changerEtat(id, (x) => (refus.length || x.refus?.length ? { ...x, refus: refus.length ? refus : undefined } : x));
  return b;
}

/**
 * Synchroniser (réseau présent) : 1. envoyer ce qui attend ; 2. reprendre les écoles qui ont changé
 * (y compris par les envois des autres recenseurs) ; 3. retirer celles qui n'existent plus.
 */
function synchroniserBase(): Promise<ResultatSynchro | null> {
  synchroEnCours ??= (async () => {
    const info = lire<InfoBase>("base:info");
    if (!info?.complete) return null;
    // Les positions relevées sans réseau partent d'abord (suivi depuis Brazzaville)
    await envoyerPositions().catch(() => undefined);
    await envoyerPropositions().catch(() => undefined);
    // (base prise avant le scanner : l'outil est pris à la première synchronisation)
    void garderScanner();
    // Une colonne ajoutée à la grille (« Autres diplômes », 25/11/2026) : les écoles déjà sur
    // l'appareil sont reprises, pour avoir la colonne ET ce que la base sait déjà (sinon une saisie
    // écraserait des diplômes déjà connus)
    let colonnesChangees = false;
    try {
      // La mission a pu changer depuis (un département ajouté ou retiré) : sans attendre le retour à la liste
      const m = await api.get<MissionT>("/recensement/terrain/mission");
      if (m.recenseur) await recevoirMission(m);
      const c = await api.get<{ colonnes: Colonne[]; statuts: Paquet["statuts"]; referentiels?: RefsEcole; pieces?: TypePiece[] }>("/recensement/terrain/colonnes");
      const avant = lire<Commun>("base:colonnes");
      // Une colonne ajoutée ou retirée : les écoles sont à reprendre. Un choix de plus dans une liste (un
      // grade, une spécialité) : la liste suffit (19/12/2026 : tout le pays se retéléchargeait)
      colonnesChangees = !!avant && avant.colonnes.map((x) => x.code).join("|") !== c.colonnes.map((x) => x.code).join("|");
      poserCommun(c);
    } catch {
      /* gardées telles quelles */
    }
    let envoyees = 0;
    let refusees = 0;
    for (const k of cles("ecole:")) {
      const e = lire<Etat>(k);
      if (!e || e.paquet.ecole.id === ecoleOuverte || !enAttenteEcole(e)) continue;
      // (une structure refusée n’arrête pas les autres ; le réseau coupé, si)
      const b = await envoyerStructure(e.paquet.ecole.id);
      envoyees += b.agents;
      refusees += b.erreurs.length;
      if (b.coupure) throw b.coupure;
    }
    const srv = await api.get<{ le: string; ecoles: Record<string, string> }>("/recensement/terrain/base/empreintes");
    const locales = new Map<number, string>();
    for (const k of cles("ecole:")) {
      const e = lire<Etat>(k);
      if (e) locales.set(e.paquet.ecole.id, e.paquet.empreinte ?? "");
    }
    for (const k of idsBase()) {
      const p = lire<PaquetBase>(k);
      if (p) locales.set(p.ecole.id, p.empreinte ?? "");
    }
    const changees = Object.entries(srv.ecoles)
      .filter(([id, e]) => colonnesChangees || locales.get(Number(id)) !== e)
      .map(([id]) => Number(id))
      .filter((id) => id !== ecoleOuverte);
    await prendreEcoles(changees, lire<InfoBase>("base:info")?.mission ?? info.mission);
    // Écoles fermées ou retirées de la base : retirées de l'appareil (sauf si des lignes attendent)
    for (const id of locales.keys()) {
      if (id in srv.ecoles || id === ecoleOuverte) continue;
      ecrire(`base:${id}`, null);
      const e = lire<Etat>(`ecole:${id}`);
      if (e && !aConserver(e)) ecrire(`ecole:${id}`, null);
    }
    // La liste où l'on cherche suit la base (27/12/2026) : une école renommée au bureau y gardait son
    // ancien nom, une structure retirée ou réunie avec une autre y restait
    const liste = lire<EcoleListe[]>("ecoles") ?? [];
    const suivie = liste
      .filter((x) => x.id in srv.ecoles)
      .map((x) => {
        const e = (lire<Etat>(`ecole:${x.id}`)?.paquet ?? lire<PaquetBase>(`base:${x.id}`))?.ecole;
        return e ? { ...x, type: e.type ?? x.type, nom: e.nom, sigle: e.sigle ?? null, cycle: e.cycle, localite: e.localite, departementId: e.departementId ?? 0 } : x;
      });
    if (JSON.stringify(suivie) !== JSON.stringify(liste)) ecrire("ecoles", suivie);
    // La liste nationale des agents (« Existe peut-être déjà », sans réseau) : une fois par jour, comme
    // prévu. Elle n'était prise qu'au premier téléchargement (27/12/2026)
    if (Date.now() - annuaireDemande > 3600_000) {
      annuaireDemande = Date.now();
      void garderAnnuaire(null);
    }
    const res = { le: srv.le, envoyees, refusees, majEcoles: changees.length };
    compterEnAttente();
    ecrire("base:info", { ...(lire<InfoBase>("base:info") ?? info), synchro: srv.le, ecoles: Object.keys(srv.ecoles).length });
    void nettoyerImages(photosGardees);
    ecrire("base:derniere", res);
    return res;
  })().finally(() => {
    synchroEnCours = null;
  });
  return synchroEnCours;
}
/** Événement : une synchronisation vient de finir (la liste des écoles se relit). */
const SYNCHRO_FAITE = "dgrhas:terrain-synchro";
/** Événement : synchroniser dès que possible (une école vient d'être quittée). */
const SYNCHRO_DEMANDEE = "dgrhas:terrain-synchro-demandee";
/** Les noms écrits plusieurs fois dans la liste de l'école (souvent un doublon de la base). */
const clesDesNoms = new Map<string, string>();
const nomCle = (n: string | undefined) => {
  if (!n) return "";
  let c = clesDesNoms.get(n);
  if (c === undefined) {
    if (clesDesNoms.size > 20_000) clesDesNoms.clear();
    clesDesNoms.set(n, (c = n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "")));
  }
  return c;
};
function homonymes(lignes: Ligne[]) {
  const n = new Map<string, number>();
  for (const l of lignes) {
    // (déjà dite « même personne » : plus rien à signaler)
    if (l.presence === "DOUBLON" || (!l.presence && l.constat?.presence === "DOUBLON")) continue;
    const k = nomCle(l.valeurs.NOMS_PRENOMS);
    if (k.length >= 6) n.set(k, (n.get(k) ?? 0) + 1);
  }
  return new Set([...n].filter(([, x]) => x > 1).map(([k]) => k));
}
const MARQUE_HOMONYME = "Ce nom est écrit plusieurs fois dans cette école : vérifiez la date de naissance et le matricule. Si c’est la même personne, choisissez « Même personne qu’une autre ligne » dans la fiche à garder.";
/** La condition de la rubrique est remplie (pas de condition : toujours). */
const siRempli = (c: Colonne, l: { valeurs: Record<string, string> }) => !c.si || (!!l.valeurs[c.si.champ] && (!c.si.valeurs.length || c.si.valeurs.includes(l.valeurs[c.si.champ])));
// (statut pas encore choisi : ce que tout le monde doit avoir, nom, date de naissance… est déjà demandé, 19/12/2026)
const pourTous = (c: Colonne) => c.obligatoirePour.length >= (lire<{ statuts?: unknown[] }>("base:colonnes")?.statuts?.length || 1);
/** « Nombre d'enfants » dit 0 : la liste des enfants n'est plus réclamée (28/12/2026). */
const sansEnfant = (l: Ligne) => !!l.valeurs.NOMBRE_ENFANTS?.trim() && Number(l.valeurs.NOMBRE_ENFANTS) === 0;
const obligatoire = (c: Colonne, l: Ligne) => !c.facultatif && !fonctionAilleurs(c, l) && !(c.posteSeulement && dispoDe(l) !== null) && !(c.code === "ENFANTS" && sansEnfant(l)) && (!c.obligatoirePour.length || (l.statut ? c.obligatoirePour.includes(l.statut) : pourTous(c))) && siRempli(c, l);
/** Il vient aussi ici, mais sa fonction est celle de son école : elle ne se change pas d'ici. */
const fonctionAilleurs = (c: Colonne, l: { aussi?: boolean }) => c.code === "FONCTION_STRUCTURE" && !!l.aussi;
/**
 * À la disposition (28/12/2026) : ni fonction, ni prise de service, ni présence au poste. Une date déjà
 * écrite reste visible ; la note aussi, facultative : celle qui l'a mis à la disposition.
 */
const sansPosteIci = (c: Colonne, l: Ligne) => dispoDe(l) !== null && (c.code === "FONCTION_STRUCTURE" || (!!c.posteSeulement && !DE_LA_NOTE.includes(c.code) && !l.valeurs[c.code]));
/** Rubrique sans objet pour cet agent (le conjoint d'un célibataire, la spécialité d'un BEPC) : ni demandée ni montrée. */
const horsSujet = (c: Colonne, l: Ligne) => fonctionAilleurs(c, l) || sansPosteIci(c, l) || (DE_LA_PREMIERE.includes(c.code) && !l.valeurs[c.code] && !avecPremierePrise(l.statut)) || !l.valeurs[c.code] && (!siRempli(c, l) || (c.code === "SPECIALITE_DIPLOME" && !["BAC", "SUPERIEUR"].includes(familleDiplome(l.valeurs.DIPLOME_PRO))));

export default function Page() {
  const { profil } = useSession();
  useServiceHorsLigne();
  const autorise = ["ADMIN", "INFORMATIQUE", "AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES", "DG", "DDEPPSA", "STRUCTURE", "RECENSEUR"].includes(profil.role) || accesDonne(profil);
  if (!autorise) return <Alerte>Accès réservé aux équipes du recensement.</Alerte>;
  // Les données de l'appareil sont chiffrées : le code (ou l'empreinte) d'abord
  return (
    <CoffreTerrain utilisateur={profil.id} identifiant={profil.role === "RECENSEUR" ? profil.email.toUpperCase() : profil.email}>
      <Contenu recenseur={profil.role === "RECENSEUR"} />
    </CoffreTerrain>
  );
}

function Contenu({ recenseur }: { recenseur: boolean }) {
  const [enLigne, setEnLigne] = useState(true);
  // Recenseur : sa position est relevée tant que le formulaire est ouvert (suivi depuis Brazzaville)
  useSuiviPosition(recenseur);
  // Après le téléchargement du département, la liste des écoles se relit
  const [version, setVersion] = useState(0);
  // L'école ouverte reste ouverte après un rechargement ou un changement d'écran (téléphone tourné)
  const [ouverte, setOuverteBrut] = useState<number | null>(() => lire<number>("ouverte"));
  const setOuverte = (id: number | null) => {
    ecrire("ouverte", id);
    setOuverteBrut(id);
  };
  useEffect(() => {
    const maj = () => setEnLigne(navigator.onLine);
    maj();
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => {
      window.removeEventListener("online", maj);
      window.removeEventListener("offline", maj);
    };
  }, []);
  // Recenseur : la tablette se synchronise seule (toutes les 5 minutes, au retour du réseau, en
  // quittant une école), même pendant le travail dans une école
  useEffect(() => {
    if (!recenseur || !enLigne) return;
    const lancer = () => {
      if (!lire<InfoBase>("base:info")?.complete) return;
      void synchroniserBase()
        .then((r) => r && window.dispatchEvent(new CustomEvent(SYNCHRO_FAITE, { detail: r })))
        .catch(() => undefined);
    };
    const t = setInterval(lancer, 5 * 60_000);
    // Le réseau revient : on synchronise tout de suite
    const retour = setTimeout(lancer, 2000);
    window.addEventListener(SYNCHRO_DEMANDEE, lancer);
    window.addEventListener(SESSION_ROUVERTE, lancer);
    return () => {
      clearInterval(t);
      clearTimeout(retour);
      window.removeEventListener(SYNCHRO_DEMANDEE, lancer);
      window.removeEventListener(SESSION_ROUVERTE, lancer);
    };
  }, [recenseur, enLigne]);
  return ouverte ? (
    <TravailEcole id={ouverte} enLigne={enLigne} retour={() => setOuverte(null)} />
  ) : (
    <ChoixEcole key={version} enLigne={enLigne} ouvrir={setOuverte} recenseur={recenseur} mission={recenseur ? <Mission enLigne={enLigne} ouvrir={setOuverte} apres={() => setVersion((v) => v + 1)} /> : null} />
  );
}

/* ------------------------------ La mission du recenseur ------------------------------ */

/**
 * Le recenseur part pour un ou plusieurs départements (DG, 22/11/2026) : à la première connexion,
 * l'appareil prend tout le département (écoles et agents) d'un coup, puis la liste nationale.
 */
function Mission({ enLigne, ouvrir, apres }: { enLigne: boolean; ouvrir: (id: number) => void; apres: () => void }) {
  const [m, setM] = useState<MissionT | null>(() => lire<MissionT>("mission"));
  const [progres, setProgres] = useState<ProgresBase | null>(null);
  const [synchro, setSynchro] = useState<ResultatSynchro | null>(() => lire<ResultatSynchro>("base:derniere"));
  const [enSynchro, setEnSynchro] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [, relire] = useState(0);
  const info = lire<InfoBase>("base:info");

  const charger = useCallback(
    async (toutReprendre: boolean) => {
      setErreur(null);
      try {
        await telechargerBase(setProgres, toutReprendre);
      } catch (e) {
        setErreur(`${(e as Error).message} — le téléchargement reprendra là où il s’est arrêté (bouton ci-dessous, ou à la prochaine connexion).`);
      } finally {
        setProgres(null);
        apres();
      }
    },
    [apres],
  );

  const synchroniser = useCallback(async () => {
    setEnSynchro(true);
    setErreur(null);
    try {
      const r = await synchroniserBase();
      if (r) window.dispatchEvent(new CustomEvent(SYNCHRO_FAITE, { detail: r }));
    } catch (e) {
      setErreur(`Synchronisation : ${phrase(e)} Tout reste sur l’appareil ; elle se refera seule.`);
    } finally {
      setEnSynchro(false);
    }
  }, []);

  // « Actualiser » (22/12/2026) : envoyer ce qui attend, reprendre ce qui a changé, puis recharger
  // l'application dans sa dernière version (installée sur l'écran d'accueil, elle n'a pas le bouton du
  // navigateur). Ce qui est saisi reste sur l'appareil.
  const [actualisation, setActualisation] = useState(false);
  const actualiser = useCallback(async () => {
    setActualisation(true);
    setErreur(null);
    try {
      const r = await synchroniserBase();
      sessionStorage.setItem(ACTUALISE, JSON.stringify({ envoyees: r?.envoyees ?? 0, majEcoles: r?.majEcoles ?? 0 }));
      window.location.reload();
    } catch (e) {
      setErreur(`Actualisation impossible : ${phrase(e)} Tout reste sur l’appareil ; réessayez avec le réseau.`);
      setActualisation(false);
    }
  }, []);

  // La mission (départements, fin) ; au premier usage, la base du pays ; sinon une synchronisation
  useEffect(() => {
    if (!enLigne) return;
    let fini = false;
    api
      .get<MissionT>("/recensement/terrain/mission")
      .then(async (x) => {
        if (!x.recenseur || fini) return;
        setM(x);
        await recevoirMission(x);
        if (!lire<InfoBase>("base:info")?.complete) await charger(false);
        else await synchroniser();
      })
      .catch(() => undefined);
    return () => {
      fini = true;
    };
  }, [enLigne, charger, synchroniser]);

  // Une synchronisation faite ailleurs (automatique) : la carte se met à jour
  useEffect(() => {
    const f = (e: Event) => {
      setSynchro((e as CustomEvent<ResultatSynchro>).detail);
      setM(lire<MissionT>("mission"));
      relire((n) => n + 1);
    };
    const mission = () => {
      setM(lire<MissionT>("mission"));
      relire((n) => n + 1);
    };
    window.addEventListener(SYNCHRO_FAITE, f);
    window.addEventListener(MISSION_CHANGEE, mission);
    return () => {
      window.removeEventListener(SYNCHRO_FAITE, f);
      window.removeEventListener(MISSION_CHANGEE, mission);
    };
  }, []);

  if (!m?.recenseur) return enLigne ? <p className="text-[13px] text-zinc-500">Lecture de votre mission…</p> : <Alerte ton="jaune">Connectez-vous une première fois avec le réseau pour recevoir votre mission.</Alerte>;
  return <CarteMission ouvrir={ouvrir} m={m} info={info} progres={progres} synchro={synchro} enSynchro={enSynchro} erreur={erreur} enLigne={enLigne} synchroniser={synchroniser} charger={charger} actualisation={actualisation} actualiser={actualiser} />;
}
/** Ce que l'actualisation a fait, redit une fois l'application rechargée. */
const ACTUALISE = "dgrhas:terrain-actualise";
/** La place de l'icône « Actualiser » : en haut de l'accueil, après le cadenas (demande du 22/12/2026). */
const PlaceActualiser = createContext<HTMLElement | null>(null);

/** La carte « Ma mission » ; la mission finie et tout envoyé : l'appareil s'efface (date du serveur). */
function CarteMission({
  ouvrir,
  m,
  info,
  progres,
  synchro,
  enSynchro,
  erreur,
  enLigne,
  synchroniser,
  charger,
  actualisation,
  actualiser,
}: {
  ouvrir: (id: number) => void;
  m: MissionT;
  info: InfoBase | null;
  progres: ProgresBase | null;
  synchro: ResultatSynchro | null;
  enSynchro: boolean;
  erreur: string | null;
  enLigne: boolean;
  synchroniser: () => Promise<void>;
  charger: (toutReprendre: boolean) => Promise<void>;
  actualisation: boolean;
  actualiser: () => Promise<void>;
}) {
  // Rechargée par « Actualiser » : ce qui a été fait, dit une fois
  const [actualise] = useState<{ envoyees: number; majEcoles: number } | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(ACTUALISE) ?? "null");
    } catch {
      return null;
    }
  });
  useEffect(() => sessionStorage.removeItem(ACTUALISE), []);
  const place = useContext(PlaceActualiser);
  const finie = !!m.effacerApres && !!m.aujourdhui && m.aujourdhui > m.effacerApres;
  const resteAEnvoyer = ecolesTelechargees().reduce((n, e) => n + e.enAttente, 0) + usePropositions().length;
  useEffect(() => {
    if (!finie || resteAEnvoyer || !enLigne || enSynchro) return;
    // Mission finie (selon le serveur) et plus rien à envoyer : l'appareil s'efface, et le dit
    void (async () => {
      await api.post("/recensement/terrain/mission/efface", {}).catch(() => undefined);
      await effacerTout();
      window.dispatchEvent(new CustomEvent(APPAREIL_EFFACE, { detail: { message: "Votre mission est terminée et tout a été envoyé : les données de cet appareil ont été effacées. Merci pour votre travail.", fermer: true } }));
    })();
  }, [finie, resteAEnvoyer, enLigne, enSynchro]);
  // (le jour du serveur d'abord : la date de l'appareil peut être fausse)
  const aujourdhui = m.aujourdhui ?? new Date().toISOString().slice(0, 10);
  const mesEcoles = ecolesTelechargees();
  const enAttente = resteAEnvoyer;
  const terminees = mesEcoles.filter((e) => e.terminee).length;
  const aCorriger = mesEcoles.reduce((n, e) => n + e.aCorriger, 0);
  const heure = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(" ", " à ");
  const [details, setDetails] = useState(false);
  const nf = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
  const national = lire<Annuaire>("annuaire:national");
  const sansEcole = national?.lignes.filter((l) => !l[2]).length ?? 0;
  const pct = mesEcoles.length ? Math.round((terminees / mesEcoles.length) * 100) : 0;
  return (
    <Carte>
      {progres && <ChargementBase p={progres} />}
      <div className="space-y-2.5 text-[13px]">
        {/* L'essentiel, toujours visible : l'avancement et l'état de l'envoi */}
        <button type="button" onClick={() => setDetails((d) => !d)} aria-expanded={details} className="flex w-full cursor-pointer items-center gap-2 text-left">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-encre">Ma mission · {(m.departements ?? []).map((d) => d.nom).join(", ") || m.code}</span>
            {info?.complete && mesEcoles.length > 0 && (
              <span className="block text-zinc-600">
                <strong>{terminees}</strong> structure(s) terminée(s) sur {mesEcoles.length} · {pct} %
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-marque-700">
            {details ? "Moins" : "Détails"}
            <ChevronDown className={cx("size-4 transition-transform", details && "rotate-180")} />
          </span>
        </button>
        {info?.complete && mesEcoles.length > 0 && (
          <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
            <div className="h-full rounded-full bg-marque-500" style={{ width: `${pct}%` }} />
          </div>
        )}
        {info?.complete && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
            {enSynchro ? (
              <span className="text-marque-700">
                <RefreshCw className="mr-1 inline size-3.5 animate-spin" />
                Synchronisation…
              </span>
            ) : (
              <span className="text-zinc-500">{info.synchro ? `À jour le ${heure(info.synchro)}` : "Pas encore synchronisée"}</span>
            )}
            {enAttente > 0 && <Badge ton="jaune">{enAttente} information(s) à envoyer</Badge>}
          </div>
        )}
        {place &&
          createPortal(
            <button
              type="button"
              className={cx(ICONE_ENTETE, "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white")}
              disabled={!enLigne || !!progres}
              aria-busy={actualisation || undefined}
              aria-label={actualisation ? "Actualisation…" : "Actualiser"}
              title={!enLigne ? "Sans réseau : l’actualisation attend le réseau. Tout reste sur l’appareil." : progres ? "Attendez la fin du téléchargement." : "Actualiser : envoyer ce qui attend, reprendre ce qui a changé et recharger l’application dans sa dernière version"}
              onClick={() => !actualisation && void actualiser()}
            >
              <RefreshCw className={actualisation ? "animate-spin" : undefined} />
            </button>,
            place,
          )}
        {actualise && !actualisation && (
          <p className="text-[12px] font-medium text-marque-700">
            <Check className="mr-1 inline size-3.5" />
            Actualisé : l’application est à sa dernière version
            {[actualise.envoyees && `${actualise.envoyees} ligne(s) envoyée(s)`, actualise.majEcoles && `${actualise.majEcoles} structure(s) mise(s) à jour`]
              .filter(Boolean)
              .map((x) => ` · ${x}`)
              .join("")}
            .
          </p>
        )}
        {!info?.complete && (
          <div className="space-y-2">
            <Badge ton="jaune">Base du pays pas encore sur l’appareil</Badge>
            <div>
              <Bouton variante="principal" disabled={!enLigne || !!progres} onClick={() => void charger(false)}>
                <Globe2 /> {info?.faites.length ? "Reprendre le téléchargement" : "Télécharger la base du pays"}
              </Bouton>
            </div>
          </div>
        )}
        <AvisDeMission />
        <RetoursControle enLigne={enLigne} />
        {/* (la liste des structures n'est pas montrée au recenseur : celles à corriger s'ouvrent d'ici, 19/12/2026) */}
        {aCorriger > 0 && (
          <div className="rounded-xl bg-rouge-50 p-3 ring-1 ring-rouge-200">
            <p className="font-medium text-rouge-800">Refusé à l’envoi : touchez la structure pour corriger.</p>
            <ul className="mt-1.5 space-y-1.5">
              {mesEcoles.filter((e) => e.aCorriger).slice(0, 6).map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => ouvrir(e.id)} className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-left ring-1 ring-rouge-200">
                    <span className="min-w-0 flex-1 text-[14px] font-medium text-encre">{e.nom}</span>
                    <span className="shrink-0 text-[12px] font-medium text-rouge-700">{e.aCorriger} à corriger</span>
                    <ArrowRight className="size-4 shrink-0 text-zinc-400" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {erreur && <Alerte>{erreur}</Alerte>}
        {m.effacerApres && aujourdhui > m.effacerApres && (
          <Alerte>
            Votre mission est terminée.{" "}
            {enAttente ? `${enAttente} information(s) ne sont pas encore envoyées : restez connecté au réseau, elles partent seules ; ensuite l’appareil s’effacera.` : "Tout est envoyé : l’appareil va s’effacer."}
          </Alerte>
        )}

        {/* Le reste, à la demande */}
        {details && (
          <div className="space-y-2.5 border-t border-zinc-100 pt-2.5">
            <div>
              <strong>{m.nom}</strong> · {m.code}
              {m.fin ? ` · jusqu’au ${jour(m.fin)}` : ""}
              {m.campagne && <div className="text-zinc-500">Recensement : {m.campagne}</div>}
            </div>
            {info?.complete && (
              <div className="text-zinc-600">
                <Globe2 className="mr-1 inline size-3.5 text-marque-600" />
                Sur l’appareil : {nf(info.ecoles)} structures, {nf(national?.lignes.length ?? info.agents)} agents (tout le pays)
                {sansEcole ? `, dont ${nf(sansEcole)} sans structure dans la base : on les trouve en tapant leur nom` : ""}
                {synchro && (synchro.envoyees || synchro.majEcoles) ? ` · dernière synchro : ${synchro.envoyees} ligne(s) envoyée(s), ${synchro.majEcoles} structure(s) mise(s) à jour` : ""}
              </div>
            )}
            <p className="text-[12px] text-zinc-500">
              <MapPinned className="mr-1 inline size-3.5" />
              Votre position est relevée toutes les 5 minutes pendant la mission : laissez la localisation activée.
            </p>
            {m.effacerApres && aujourdhui <= m.effacerApres && (
              <p className={cx("text-[12px]", aujourdhui >= (m.fin ?? "") ? "font-medium text-rouge-700" : "text-zinc-500")}>
                Après le {jour(m.effacerApres)}, cet appareil s’effacera de lui-même, une fois tout envoyé.
              </p>
            )}
            {info?.complete && (
              <div className="flex flex-wrap gap-2">
                <Bouton disabled={!enLigne || enSynchro} onClick={() => void synchroniser()} title="Envoyer ce qui attend et reprendre ce qui a changé (cela se fait aussi tout seul toutes les 5 minutes)">
                  <RefreshCw /> Synchroniser maintenant
                </Bouton>
                <Bouton
                  variante="discret"
                  disabled={!enLigne || !!progres || enSynchro}
                  onClick={() => confirm("Tout retélécharger ? Les lignes qui attendent l’envoi sont gardées.") && void charger(true)}
                  title="Si la base de l’appareil semble fausse : tout reprendre (les lignes en attente ne sont pas touchées)"
                >
                  Tout retélécharger
                </Bouton>
              </div>
            )}
          </div>
        )}
      </div>
    </Carte>
  );
}

/** Un département ajouté ou retiré pendant la mission : ce que cela change, dit une fois. */
function AvisDeMission() {
  const avis = lire<AvisMission>("mission:avis");
  const [, relire] = useState(0);
  if (!avis) return null;
  const perdus = avis.retires.filter((d) => d.aEnvoyer);
  return (
    <div className="space-y-2 rounded-xl bg-marque-50 p-3 text-[14px] text-marque-900 ring-1 ring-marque-200">
      <p className="font-semibold">Votre mission a changé</p>
      {avis.ajoutes.map((d) => (
        <p key={d.nom}>
          <strong>{d.nom}</strong> est ajouté : {d.structures} structure(s) prêtes, sans rien télécharger.
        </p>
      ))}
      {avis.retires.map((d) => (
        <p key={d.nom}>
          <strong>{d.nom}</strong> est retiré : ses structures ne sont plus à recenser.
        </p>
      ))}
      {perdus.map((d) => (
        <p key={d.nom} className="rounded-lg bg-or-50 px-2.5 py-2 text-or-900 ring-1 ring-or-300">
          {d.aEnvoyer} information(s) de {d.nom} ne sont pas encore parties. Elles restent sur l’appareil : appelez la DGRHAS pour qu’elle vous rende ce département le temps de l’envoi.
        </p>
      ))}
      <Bouton
        onClick={() => {
          ecrire("mission:avis", null);
          relire((n) => n + 1);
        }}
      >
        <CheckCircle2 /> J’ai compris
      </Bouton>
    </div>
  );
}

interface RetourControle {
  cle: string;
  quoi: string;
  sujet: string;
  ecole: string | null;
  detail: string | null;
  motif: string | null;
  par: string | null;
  le: string | null;
}

/**
 * Ce que le contrôle a refusé ou rejeté du travail de l'équipe, avec le motif (DG, 23/11/2026) :
 * gardé sur l'appareil (lisible sans réseau), les nouveaux d'abord ; « J'ai lu » les range.
 */
function RetoursControle({ enLigne }: { enLigne: boolean }) {
  const [retours, setRetours] = useState<RetourControle[]>(() => lire<{ lignes: RetourControle[] }>("retours")?.lignes ?? []);
  const [vus, setVus] = useState<string[]>(() => lire<string[]>("retours:vus") ?? []);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    if (!enLigne) return;
    const lireRetours = () =>
      api
        .get<{ le: string; lignes: RetourControle[] }>("/recensement/terrain/retours")
        .then((r) => {
          ecrire("retours", r);
          setRetours(r.lignes);
        })
        .catch(() => undefined);
    void lireRetours();
    window.addEventListener(SYNCHRO_FAITE, lireRetours);
    return () => window.removeEventListener(SYNCHRO_FAITE, lireRetours);
  }, [enLigne]);
  if (!retours.length) return null;
  const nouveaux = retours.filter((r) => !vus.includes(r.cle));
  const liste = [...nouveaux, ...retours.filter((r) => vus.includes(r.cle))];
  const lu = () => {
    const tous = retours.map((r) => r.cle);
    ecrire("retours:vus", tous);
    setVus(tous);
    setOuvert(false);
  };
  return (
    <div className={cx("rounded-xl p-3 ring-1", nouveaux.length ? "bg-or-50 ring-or-200" : "bg-zinc-50 ring-zinc-200")}>
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} className="flex w-full cursor-pointer items-center gap-2 text-left">
        <BellRing className={cx("size-4 shrink-0", nouveaux.length ? "text-or-700" : "text-zinc-400")} />
        <span className={cx("min-w-0 flex-1 text-[14px] font-medium", nouveaux.length ? "text-or-900" : "text-zinc-600")}>
          {nouveaux.length ? `${nouveaux.length} retour(s) du contrôle à lire` : `Retours du contrôle (${retours.length})`}
        </span>
        <ChevronDown className={cx("size-4 text-zinc-500 transition-transform", ouvert && "rotate-180")} />
      </button>
      {ouvert && (
        <div className="mt-2 space-y-2">
          <ul className="space-y-2">
            {liste.map((r) => (
              <li key={r.cle} className={cx("rounded-lg bg-white px-3 py-2 text-[13px] ring-1", vus.includes(r.cle) ? "ring-zinc-100" : "ring-or-200")}>
                <div className="font-medium text-rouge-700">{r.quoi}</div>
                <div className="font-medium text-zinc-800">
                  {r.sujet}
                  {r.ecole ? <span className="font-normal text-zinc-500"> · {r.ecole}</span> : null}
                </div>
                {r.detail && <div className="text-zinc-600">Ce qui était corrigé : {r.detail}</div>}
                <div className="text-zinc-700">{r.motif ? `Motif : « ${r.motif} »` : "Sans motif écrit."}</div>
                <div className="text-[12px] text-zinc-400">
                  {[r.par, r.le ? `le ${new Date(r.le).toLocaleDateString("fr-FR")}` : null].filter(Boolean).join(", ")}
                </div>
              </li>
            ))}
          </ul>
          {nouveaux.length > 0 && (
            <Bouton variante="principal" onClick={lu}>
              <CheckCircle2 /> J’ai lu
            </Bouton>
          )}
        </div>
      )}
    </div>
  );
}

function Reseau({ enLigne }: { enLigne: boolean }) {
  return enLigne ? (
    <Badge ton="vert">
      <Wifi className="mr-1 inline size-3" />
      Connecté
    </Badge>
  ) : (
    <Badge ton="jaune">
      <CloudOff className="mr-1 inline size-3" />
      {/* (téléphone : court, pour laisser la place au nom de la structure) */}
      <span className="sm:hidden">Hors connexion</span>
      <span className="hidden sm:inline">Sans connexion : tout est gardé sur l’appareil</span>
    </Badge>
  );
}

/* ------------------------------ 1. Choisir l'école ------------------------------ */

/**
 * Ce qu'un recenseur peut chercher dans sa mission : la liste reçue avec ses départements ET toute
 * structure de la mission déjà sur l'appareil. (15/12/2026 : la liste n'était écrite qu'au premier
 * téléchargement ; les directions et services arrivés ensuite par la synchronisation n'y étaient pas.)
 */
const listeDeLaMission = (): EcoleListe[] => {
  const parId = new Map<number, EcoleListe>();
  // (la liste reçue au téléchargement garde les départements d'alors : celui retiré depuis n'y est plus à faire)
  const mission = lire<InfoBase>("base:info")?.mission;
  for (const e of lire<EcoleListe[]>("ecoles") ?? []) if (!mission || mission.includes(e.departementId ?? 0)) parId.set(e.id, e);
  for (const k of cles("ecole:")) {
    const x = lire<Etat>(k)?.paquet.ecole;
    if (!x || parId.has(x.id)) continue;
    parId.set(x.id, { id: x.id, type: x.type ?? "ETABLISSEMENT", nom: x.nom, sigle: x.sigle ?? null, cycle: x.cycle, localite: x.localite, departementId: x.departementId ?? 0, actif: true });
  }
  return [...parId.values()];
};

function ChoixEcole({ enLigne, ouvrir, recenseur, mission }: { enLigne: boolean; ouvrir: (id: number) => void; recenseur: boolean; mission: React.ReactNode }) {
  const [ecoles, setEcoles] = useState<EcoleListe[]>(() => (recenseur ? listeDeLaMission() : (lire<EcoleListe[]>("ecoles") ?? [])));
  // (relue après chaque synchronisation : les structures nouvellement reçues entrent dans la recherche)
  const [tour, setTour] = useState(0);
  const [q, setQ] = useState("");
  const [cycle, setCycle] = useState("");
  const [locales, setLocales] = useState(ecolesTelechargees);
  // Après une synchronisation (écoles mises à jour, lignes envoyées) : la liste se relit
  useEffect(() => {
    const f = () => {
      setLocales(ecolesTelechargees());
      if (recenseur) setEcoles(listeDeLaMission());
      setTour((t) => t + 1);
    };
    window.addEventListener(SYNCHRO_FAITE, f);
    window.addEventListener(MISSION_CHANGEE, f);
    return () => {
      window.removeEventListener(SYNCHRO_FAITE, f);
      window.removeEventListener(MISSION_CHANGEE, f);
    };
  }, [recenseur]);
  const [charge, setCharge] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    // (un recenseur reçoit les écoles de sa mission avec son département)
    if (!enLigne || recenseur) return;
    api
      .get<EcoleListe[]>("/structures")
      .then((l) => {
        // Toutes les structures (écoles, inspections, DDEPPSA, services, directions : DG, 14/12/2026),
        // gardées sur l'appareil ; la centrale n'a pas de département (0)
        const e = l.filter((s) => s.actif && s.type !== "MINISTERE").map((s) => ({ ...s, departementId: s.departementId ?? 0 }));
        setEcoles(e);
        ecrire("ecoles", e.map(({ id, parentId, type, nom, sigle, cycle, localite, departementId, actif }) => ({ id, parentId, type, nom, sigle, cycle, localite, departementId, actif })));
      })
      .catch(() => undefined);
  }, [enLigne, recenseur]);
  const [toutes, setToutes] = useState(false);
  // Recherche intelligente : on tape comme on entend (fautes, accents, ordre, début des mots)
  const index = useMemo(() => ecoles.map((e) => ({ item: e, prepare: preparer(`${e.nom} ${e.sigle ?? ""} ${e.localite ?? ""}`, true) as Prepare })), [ecoles]);
  // « Services et directions » : tout ce qui n'est pas une école ; un cycle : ses écoles (et les inspections)
  const garde = (e: EcoleListe) => (!cycle ? true : cycle === "ADMIN" ? e.type !== "ETABLISSEMENT" : e.type === "INSPECTION" || e.cycle === cycle);
  // Le sigle tapé tel quel (« DGRHAS », « DEP ») passe avant ses services (SD-DGRHAS…)
  const resultats = q.trim().length >= 2 ? sigleDAbord(q, chercher(q, index.filter((x) => garde(x.item)), 40, true)) : [];
  const trouvees = resultats.slice(0, 25).map((x) => x.item);
  // Recenseur : une école du pays hors de sa mission (base sur l'appareil) ; on dit où elle est
  const indexPays = useMemo(() => {
    if (!recenseur) return [];
    return idsBase()
      .map((k) => lire<PaquetBase>(k)?.ecole)
      .filter((e): e is NonNullable<typeof e> => !!e)
      .map((e) => ({ item: e, prepare: preparer(`${e.nom} ${e.sigle ?? ""} ${e.localite ?? ""}`, true) as Prepare }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relue à chaque synchronisation (tour)
  }, [recenseur, tour]);
  // Hors de la mission : montré quand la mission a peu de réponses, ou quand ailleurs répond mieux
  // (« Direction générale » à Brazzaville : la DGRHAS est à l'administration centrale)
  const meilleure = resultats[0]?.note ?? 0;
  const ailleurs =
    recenseur && q.trim().length >= 3
      ? sigleDAbord(q, chercher(q, indexPays, 200, true))
          .filter((x) => trouvees.length < 3 || x.note > meilleure || (!!x.item.sigle && simple(x.item.sigle) === simple(q)) || simple(x.item.nom).startsWith(simple(q)))
          .slice(0, 8)
          .map((x) => x.item)
      : [];
  // L'équipe est devant une école que la base met dans un autre département
  const [ici, setIci] = useState<{ id: number; nom: string; localite: string | null; departementId: number | null } | null>(null);
  const prendreIci = (id: number, dep: number) => {
    setIci(null);
    const brut = lire<PaquetBase>(`base:${id}`);
    if (!brut || !rangerPaquet(brut, true)) return setErreur("Cette école n’est pas encore sur l’appareil : synchronisez une fois avec le réseau, puis réessayez.");
    const e = lire<Etat>(`ecole:${id}`);
    if (!e) return setErreur("Cette école n’a pas pu être préparée sur l’appareil : synchronisez avec le réseau, puis réessayez.");
    const g = dernierePosition();
    ecrire(`ecole:${id}`, {
      ...e,
      ici: dep,
      constatEcole: {
        ...e.constatEcole,
        correction: { ...e.constatEcole?.correction, departementId: dep, ...(g?.latitude !== undefined && g.longitude !== undefined ? { latitude: g.latitude, longitude: g.longitude, precision: g.precision } : {}) },
      },
    } satisfies Etat);
    setLocales(ecolesTelechargees());
    ouvrir(id);
  };
  // Avant de signaler une école « absente » : est-ce une école déjà dans la base (autre nom, autre lieu) ?
  const semblables = (nom: string) =>
    nom.trim().length < 3
      ? []
      : [...chercher(nom, index.filter((x) => x.item.type === "ETABLISSEMENT"), 4, true).map((x) => x.item), ...(recenseur ? chercher(nom, indexPays, 4, true).map((x) => x.item) : [])].slice(0, 6).map((x) => ({ id: x.id, nom: x.nom, localite: x.localite, departementId: x.departementId }));
  const cestElle = (x: { id: number; nom: string; localite: string | null; departementId: number | null }) => {
    if (lire(`ecole:${x.id}`) || ecoles.some((e) => e.id === x.id)) return void telecharger(x.id);
    setIci(x);
  };
  const inspections = resultats.filter((x) => x.item.type === "INSPECTION").slice(0, 3).map((x) => x.item);
  const ecolesDe = (i: number) => ecoles.filter((e) => e.type === "ETABLISSEMENT" && e.parentId === i);
  const [zone, setZone] = useState<{ fait: number; total: number } | null>(null);
  // Toute une inspection d'un coup (DG : « on travaille par zone »)
  const telechargerZone = async (i: EcoleListe) => {
    const liste = ecolesDe(i.id).filter((e) => !cycle || e.cycle === cycle);
    if (!liste.length) return setErreur("Aucune école sous cette inspection.");
    if (!confirm(`Télécharger les ${liste.length} école(s) de « ${i.nom} » sur cet appareil ?`)) return;
    setErreur(null);
    let fait = 0;
    const ratees: string[] = [];
    for (const e of liste) {
      setZone({ fait, total: liste.length });
      const deja = lire<Etat>(`ecole:${e.id}`);
      if (deja && (aConserver(deja) || aGarder(deja).length)) {
        fait++;
        continue;
      }
      try {
        const p = await api.get<Paquet>(`/recensement/terrain/ecole/${e.id}`);
        ecrire(`ecole:${e.id}`, { paquet: p, lignes: p.agents.map((a) => nouvelleLigne(p, a)), positions: { batiments: {} } } satisfies Etat);
        await garderAnnuaire(p.ecole.departementId);
      } catch {
        ratees.push(e.nom);
      }
      fait++;
    }
    setZone(null);
    setLocales(ecolesTelechargees());
    if (ratees.length) setErreur(`${ratees.length} école(s) non téléchargée(s) : ${ratees.slice(0, 3).join(", ")}${ratees.length > 3 ? "…" : ""}. Réessayez avec une meilleure connexion.`);
  };

  // Déjà sur l'appareil : elle s'ouvre, avec ou sans réseau (15/12/2026 : l'icône « télécharger » sur
  // toutes les lignes faisait croire qu'il fallait le réseau ; la synchronisation la tient à jour)
  const surAppareil = useMemo(() => new Set(locales.map((x) => x.id)), [locales]);
  const telecharger = async (id: number) => {
    if (lire<Etat>(`ecole:${id}`)) return ouvrir(id);
    if (!enLigne) return setErreur("Pas encore sur cet appareil : il faut du réseau pour la télécharger une première fois.");
    setCharge(id);
    setErreur(null);
    try {
      const p = await api.get<Paquet>(`/recensement/terrain/ecole/${id}`);
      ecrire(`ecole:${id}`, { paquet: p, lignes: p.agents.map((a) => nouvelleLigne(p, a)), positions: { batiments: {} } } satisfies Etat);
      await garderAnnuaire(p.ecole.departementId);
      setLocales(ecolesTelechargees());
      ouvrir(id);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setCharge(null);
    }
  };

  // (l'icône « Actualiser » de la mission vient se mettre après le cadenas)
  const [placeActualiser, setPlaceActualiser] = useState<HTMLSpanElement | null>(null);
  // Une ou deux écoles trouvées dans la mission : elles d'abord, les autres départements dessous
  // (27/12/2026 : il fallait descendre sous 8 écoles d'ailleurs) ; au-delà, la liste cacherait ce bloc
  const missionDAbord = trouvees.length > 0 && trouvees.length < 3;
  const horsMission = !!ailleurs.length && (
    <div className="space-y-1.5 rounded-xl bg-or-50 p-3 text-[13px] ring-1 ring-or-200">
      <div className="font-medium text-or-800">Hors de votre mission :</div>
      {ailleurs.some((e) => (e.departementId ?? 0) === 0) && (
        <div className="text-[12px] text-or-800">Administration centrale : pour la recenser, la DGRHAS ajoute « Administration centrale » à votre mission (Agents recenseurs › crayon).</div>
      )}
      {ailleurs.map((e) => (
        <div key={e.id} className="flex flex-col gap-1.5 text-zinc-700 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <strong>{e.nom}</strong> · {[e.localite, nomDepartement(e.departementId ?? 0)].filter(Boolean).join(" · ")}
          </span>
          {/* (l'administration centrale n'a pas de département : « devant elle » la mettrait dans celui
              du recenseur ; c'est sa mission qu'on élargit) */}
          {(e.departementId ?? 0) === 0 ? null : (
            <Bouton onClick={() => setIci(e)}>
              <MapPinned /> {(e.type ?? "ETABLISSEMENT") === "ETABLISSEMENT" ? "Je suis devant cette école" : "Je suis devant cette structure"}
            </Bouton>
          )}
        </div>
      ))}
    </div>
  );
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <EnTete
        titre="Recensement sur le terrain"
        actions={
          <div className="flex items-center gap-2">
            <Reseau enLigne={enLigne} />
            <BoutonsAppareil />
            {recenseur && <span ref={setPlaceActualiser} className="contents" />}
          </div>
        }
      />
      {erreur && <Alerte>{erreur}</Alerte>}
      <PlaceActualiser.Provider value={placeActualiser}>{mission}</PlaceActualiser.Provider>
      <Carte titre="1. Choisir l’école ou la structure">
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-zinc-400" />
            <Saisie autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tapez quelques lettres : « vindou », « moussa eta », « examens »…" className="h-12 w-full pl-11 text-[16px]" aria-label="Chercher une école ou une structure" />
          </div>
          <Segments valeur={cycle} changer={setCycle} options={[{ valeur: "", libelle: "Tout" }, ...Object.entries(CYCLES).map(([valeur, libelle]) => ({ valeur, libelle })), { valeur: "ADMIN", libelle: "Services et directions" }]} />
          {!ecoles.length && <p className="text-[13px] text-zinc-500">{enLigne ? "Chargement des écoles…" : "La liste des écoles n’a pas encore été chargée sur cet appareil : connectez-vous une première fois."}</p>}
          {!!ecoles.length && q.trim().length >= 2 && !trouvees.length && !inspections.length && !ailleurs.length && <Vide>{cycle ? `Rien ne ressemble à « ${q.trim()} » dans « ${cycle === "ADMIN" ? "Services et directions" : CYCLES[cycle as keyof typeof CYCLES]} ». Touchez « Tout » pour chercher partout.` : `Aucune école ni structure ne ressemble à « ${q.trim()} ».`} Essayez un autre mot du nom ou le village. Si elle n’existe vraiment pas dans la liste, signalez-la ci-dessous.</Vide>}
          {!missionDAbord && horsMission}
          {!recenseur && inspections.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-marque-200 bg-marque-50/60 px-3 py-2.5">
              <MapPinned className="size-5 text-marque-600" />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium">{i.nom}</div>
                <div className="text-[12px] text-zinc-500">{ecolesDe(i.id).filter((e) => !cycle || e.cycle === cycle).length} école(s) dans cette inspection</div>
              </div>
              <Bouton disabled={!enLigne || !!zone} onClick={() => void telechargerZone(i)}>
                <Download /> Tout télécharger
              </Bouton>
            </div>
          ))}
          {zone && (
            <p className="text-[13px] text-marque-700">
              Téléchargement : {zone.fait} / {zone.total} école(s)…
            </p>
          )}
          <ul className="divide-y divide-zinc-100">
            {trouvees.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => void telecharger(e.id)}
                  disabled={!surAppareil.has(e.id) && !enLigne}
                  className="flex w-full cursor-pointer items-center gap-3 px-1 py-3 text-left hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-medium">{e.nom}</div>
                    <div className="text-[12px] text-zinc-500">
                      {[e.type !== "ETABLISSEMENT" ? typeStructure(e.type).libelle : null, e.cycle ? CYCLES[e.cycle] : null, e.localite, e.departementId === 0 ? "Administration centrale" : null].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  {charge === e.id ? (
                    <RefreshCw className="size-5 animate-spin text-marque-600" />
                  ) : surAppareil.has(e.id) ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-marque-700">
                      <CheckCircle2 className="size-4" /> Sur l’appareil
                    </span>
                  ) : enLigne ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[12px] text-zinc-500">
                      <Download className="size-4" /> Télécharger
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[12px] text-zinc-500">
                      <CloudOff className="size-4" /> Pas sur l’appareil
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {missionDAbord && horsMission}
        </div>
      </Carte>
      <EcoleAbsente enLigne={enLigne} nom={q.trim().length >= 2 && !trouvees.length ? q.trim() : ""} semblables={semblables} cestElle={cestElle} />
      {!recenseur && (
        <Alerte ton="bleu">
          Ce que les équipes envoient (fiches modifiées, agents signalés, écoles) se contrôle dans la page{" "}
          <Link href="/recensement" className="font-medium underline">
            Recensement
          </Link>
          .
        </Alerte>
      )}
      {ici && <ModaleIci ecole={ici} fermer={() => setIci(null)} oui={(dep) => prendreIci(ici.id, dep)} />}
      {/* Recenseur : tout le département est déjà sur l'appareil, la liste ne lui sert pas (17/12/2026) */}
      {!recenseur && (
      <Carte titre="Écoles et structures sur cet appareil">
        {!locales.length ? (
          <p className="text-[13px] text-zinc-500">Aucune pour l’instant. Avant de partir en zone sans réseau, téléchargez les écoles et structures de votre itinéraire.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {(toutes ? locales : locales.slice(0, 15)).map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => ouvrir(e.id)}>
                  <div className="text-[15px] font-medium">{e.nom}</div>
                  <div className="text-[12px] text-zinc-500">
                    {e.agents ? `${e.vus} agent(s) vu(s) sur ${e.agents}` : "Aucun agent dans la base"} · téléchargée le {new Date(e.le).toLocaleDateString("fr-FR")}
                  </div>
                </button>
                {e.aCorriger > 0 && <Badge ton="rouge">{e.aCorriger} à corriger</Badge>}
                {e.terminee ? <Badge ton="vert">terminée</Badge> : e.vus > 0 ? <Badge ton="bleu">commencée</Badge> : null}
                {e.enAttente ? <Badge ton="jaune">{e.enAttente} à envoyer</Badge> : null}
                <button
                  type="button"
                  title="Retirer de l’appareil"
                  className="cursor-pointer p-2 text-zinc-400 hover:text-rouge-600"
                  onClick={() => {
                    if (e.enAttente && !confirm(`${e.enAttente} information(s) de « ${e.nom} » ne sont pas envoyées : elles seront perdues. Retirer quand même ?`)) return;
                    ecrire(`ecole:${e.id}`, null);
                    setLocales(ecolesTelechargees());
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
            {locales.length > 15 && !toutes && (
              <li className="py-2">
                <button type="button" className="cursor-pointer text-[13px] text-marque-700 hover:underline" onClick={() => setToutes(true)}>
                  Voir les {locales.length} écoles (ou cherchez-en une ci-dessus)
                </button>
              </li>
            )}
          </ul>
        )}
      </Carte>
      )}
    </div>
  );
}

/**
 * Une école que l'équipe trouve sur place mais qui n'est pas dans la liste : elle la signale (nom,
 * cycle, localité, position, nombre d'agents) ; la DGRHAS la crée, elle arrive ensuite sur l'appareil.
 */
type EcoleCourte = { id: number; nom: string; localite: string | null; departementId: number | null };
function EcoleAbsente({ enLigne, nom, semblables, cestElle }: { enLigne: boolean; nom: string; semblables: (nom: string) => EcoleCourte[]; cestElle: (e: EcoleCourte) => void }) {
  // Avant d'envoyer : est-ce une école déjà dans la base (elle serait créée deux fois) ?
  const [verifiees, setVerifiees] = useState<EcoleCourte[] | null>(null);
  const mission = lire<MissionT>("mission");
  const vide = (): PropositionEcole => ({ cle: `p${Date.now()}`, nom, nature: "", cycle: "", localite: "", departementId: mission?.departements?.[0]?.id ?? null, agentsSurPlace: "", responsable: "", telephone: "", observation: "" });
  const [ouvert, setOuvert] = useState(false);
  const [x, setX] = useState<PropositionEcole>(vide);
  // (une école n’est jamais dans l’administration centrale, 19/12/2026)
  const departements = (mission?.departements ?? []).filter((d) => x.nature !== "ECOLE" || d.id !== 0);
  const attente = usePropositions();
  const [gps, setGps] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<"SIGNALEE" | null>(null);
  // (la question arrive sous les boutons, hors de l’écran du téléphone : on y descend, 19/12/2026)
  const montrer = useCallback((x: HTMLDivElement | null) => {
    x?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, []);
  const champ = (k: keyof PropositionEcole) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setX((v) => ({ ...v, [k]: e.target.value }));
  const retirer = (cle: string) => {
    garderPropositions(lirePropositions().filter((y) => y.cle !== cle));
    setMessage(null);
    compterEnAttente();
  };
  const prendrePosition = async () => {
    setGps(true);
    setErreur(null);
    try {
      const g = await preleverPosition();
      setX((v) => ({ ...v, latitude: g.latitude, longitude: g.longitude, precision: g.precision }));
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setGps(false);
    }
  };
  const garder = async (sansVerifier = false) => {
    if (!x.nature) return setErreur("Dites d’abord ce que c’est : une école, ou une structure administrative.");
    if (x.nom.trim().length < 3) return setErreur("Écrivez le nom tel qu’il est écrit sur place.");
    setErreur(null);
    if (!sansVerifier) {
      const s = semblables(x.nom);
      if (s.length) return setVerifiees(s);
    }
    setVerifiees(null);
    garderPropositions([...lirePropositions(), { ...x, nom: x.nom.trim().toUpperCase() }]);
    compterEnAttente();
    setOuvert(false);
    setX(vide());
    if (enLigne) {
      try {
        await envoyerPropositions();
        compterEnAttente();
        return setMessage(lirePropositions().some((y) => y.erreur) ? null : "SIGNALEE");
      } catch {
        /* gardée : elle partira à la synchronisation */
      }
    }
    setMessage("SIGNALEE");
  };
  return (
    <div className="space-y-2">
      {/* (le texte suit l'envoi : gardée, puis reçue par la DGRHAS, sans rien toucher, 19/12/2026) */}
      {message && (
        <Alerte ton="vert">
          {attente.length
            ? "Gardée sur l’appareil : elle partira à la DGRHAS au retour du réseau."
            : "Signalée à la DGRHAS. Elle la crée, puis elle arrive sur votre appareil à une prochaine synchronisation : vous recenserez alors ses agents."}
        </Alerte>
      )}
      {!!attente.length && (
        <div className="rounded-xl bg-or-50 p-3 text-[13px] ring-1 ring-or-200">
          <p className="font-medium text-or-900">Signalée(s), en attente d’envoi :</p>
          <ul className="mt-1 space-y-1">
            {attente.map((a) => (
              <li key={a.cle} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  {a.nom}
                  {a.erreur && <span className="block text-[12px] text-rouge-700">Refusée : {a.erreur}</span>}
                </span>
                <button type="button" className="cursor-pointer rounded-lg px-2 py-1.5 font-medium text-rouge-700 hover:bg-white" aria-label={`Retirer ${a.nom}`} onClick={() => retirer(a.cle)}>
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="cursor-pointer text-left text-[13px] font-medium text-marque-700 hover:underline" onClick={() => (setX(vide()), setErreur(null), setVerifiees(null), setOuvert(true))}>
        + Une école ou une structure existe sur place mais n’est pas dans la liste ? La signaler
      </button>
      {/* Dans une fenêtre, pas dans la page (18/12/2026) */}
      {ouvert && (
        <Modale titre="Signaler ce qui manque dans la liste" ouverte fermer={() => setOuvert(false)}>
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-zinc-600">C’est *</div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { code: "ECOLE", libelle: "Une école" },
                  { code: "ADMINISTRATION", libelle: "Une structure administrative" },
                ].map((n) => (
                  <button key={n.code} type="button" onClick={() => setX((v) => ({ ...v, nature: n.code, cycle: n.code === "ECOLE" ? v.cycle : "", departementId: n.code === "ECOLE" && v.departementId === 0 ? (mission?.departements?.find((d) => d.id !== 0)?.id ?? null) : v.departementId }))} className={cx("min-h-12 cursor-pointer rounded-xl px-2 text-[14px] font-medium ring-1", x.nature === n.code ? "bg-marque-600 text-white ring-marque-600" : "bg-white text-zinc-700 ring-zinc-200")}>
                    {n.libelle}
                  </button>
                ))}
              </div>
              {x.nature === "ADMINISTRATION" && <p className="mt-1.5 text-[12px] text-zinc-500">Service, inspection, direction… Un bureau qui manque DANS une structure se note plutôt dans son organigramme.</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-[12px] font-medium text-zinc-600 sm:col-span-2">
                Nom écrit sur place *
                <Saisie className="mt-1 h-11 w-full text-[15px]" value={x.nom} onChange={champ("nom")} placeholder={x.nature === "ADMINISTRATION" ? "Ex. : Service départemental des examens" : "Ex. : EPP de Kingoué"} />
              </label>
              {x.nature !== "ADMINISTRATION" && (
              <label className="block text-[12px] font-medium text-zinc-600">
                Cycle
                <Liste className="mt-1 h-11 w-full text-[15px]" value={x.cycle} onChange={champ("cycle")} options={[{ valeur: "", libelle: "— Je ne sais pas —" }, ...Object.entries(CYCLES).map(([valeur, libelle]) => ({ valeur, libelle }))]} />
              </label>
              )}
              <label className="block text-[12px] font-medium text-zinc-600">
                Village ou quartier
                <Saisie className="mt-1 h-11 w-full text-[15px]" value={x.localite} onChange={champ("localite")} />
              </label>
              {departements.length > 1 && (
                <label className="block text-[12px] font-medium text-zinc-600">
                  Département
                  <Liste className="mt-1 h-11 w-full text-[15px]" value={String(x.departementId ?? "")} onChange={(e) => setX((v) => ({ ...v, departementId: e.target.value === "" ? null : Number(e.target.value) }))} options={departements.map((d) => ({ valeur: String(d.id), libelle: d.nom }))} />
                </label>
              )}
              <label className="block text-[12px] font-medium text-zinc-600">
                Nombre d’agents sur place
                <Saisie className="mt-1 h-11 w-full text-[15px]" inputMode="numeric" value={x.agentsSurPlace} onChange={champ("agentsSurPlace")} />
              </label>
              <label className="block text-[12px] font-medium text-zinc-600 sm:col-span-2">
                Observation
                <Saisie className="mt-1 h-11 w-full text-[15px]" value={x.observation} onChange={champ("observation")} placeholder={x.nature === "ADMINISTRATION" ? "Ex. : ouvert en 2024, dépend de la DDEPPSA" : "Ex. : école communautaire ouverte en 2024, 3 classes"} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Bouton chargement={gps} onClick={() => void prendrePosition()}>
                <MapPinned /> {x.latitude !== undefined && x.latitude !== null ? "Reprendre la position" : "Prendre la position ici"}
              </Bouton>
              {x.latitude !== undefined && x.latitude !== null && (
                <span className="text-[12px] text-zinc-500">
                  {x.latitude.toFixed(5)}, {x.longitude?.toFixed(5)}
                  {x.precision ? ` (à ${Math.round(x.precision)} m près)` : ""}
                </span>
              )}
            </div>
            {erreur && <Alerte>{erreur}</Alerte>}
            <div className="flex justify-end gap-2">
              <Bouton onClick={() => setOuvert(false)}>Annuler</Bouton>
              <Bouton variante="principal" disabled={x.nom.trim().length < 3 || !x.nature} onClick={() => void garder()}>
                <Send /> La signaler
              </Bouton>
            </div>
            {verifiees && (
              <div ref={montrer} className="space-y-2 rounded-xl bg-or-50 p-3 text-[14px] ring-1 ring-or-200">
                <p className="font-medium text-or-900">Cette école est peut-être déjà dans notre liste. Est-ce l’une de celles-ci ?</p>
                <ul className="space-y-1.5">
                  {verifiees.map((e) => (
                    <li key={e.id} className="flex flex-col gap-1.5 rounded-lg bg-white px-3 py-2 sm:flex-row sm:items-center">
                      <span className="min-w-0 flex-1">
                        <strong>{e.nom}</strong>
                        <span className="block text-[12px] text-zinc-500">{[e.localite, e.departementId ? nomDepartement(e.departementId) : null].filter(Boolean).join(" · ") || "lieu non noté"}</span>
                      </span>
                      <Bouton onClick={() => (setVerifiees(null), setOuvert(false), cestElle(e))}>Oui, c’est elle</Bouton>
                    </li>
                  ))}
                </ul>
                <Bouton variante="principal" onClick={() => void garder(true)}>
                  Non, aucune : la signaler
                </Bouton>
              </div>
            )}
          </div>
        </Modale>
      )}
    </div>
  );
}

/* ------------------------------ 2. Travailler dans l'école ------------------------------ */

/** Un bâtiment ou une annexe découvert sur place : son nom, son type, son état, et sa position prélevée ici. */
/**
 * Un type pris dans la liste de la DGRHAS, ou « Autre (préciser) » : le recenseur écrit ce qu'il
 * voit, rien n'est refusé faute d'être dans la liste.
 */
function TypeAvecAutre({ valeur, changer, types, vide, nom, className }: { valeur: string; changer: (v: string) => void; types: string[]; vide: string; nom: string; className?: string }) {
  const [autre, setAutre] = useState(() => !!valeur && !types.includes(valeur));
  return (
    <div className="space-y-2">
      <Liste
        className={className}
        aria-label={nom}
        value={autre ? "__autre" : valeur}
        onChange={(e) => {
          const v = e.target.value;
          setAutre(v === "__autre");
          changer(v === "__autre" ? "" : v);
        }}
        options={[{ valeur: "", libelle: vide }, ...types.map((t) => ({ valeur: t, libelle: t })), { valeur: "__autre", libelle: "Autre (préciser)…" }]}
      />
      {autre && <Saisie autoFocus className={className} value={valeur} onChange={(e) => changer(e.target.value)} placeholder="Écrivez le type vu sur place" aria-label={`${nom} : préciser`} />}
    </div>
  );
}

/** Le premier nom libre : « Salle 3 », pas un nom déjà pris après une suppression. */
function nomLibre(debut: string, pris: string[], n = 1) {
  const deja = new Set(pris.map((x) => x.trim().toLowerCase()));
  while (deja.has(`${debut} ${n}`.toLowerCase())) n++;
  return `${debut} ${n}`;
}

/**
 * Ajouter un bâtiment, une salle, une classe (20/12/2026) : dans une fenêtre, comme une unité de
 * l'organigramme. L'écran reste la liste de ce qui existe ; on ne remplit que ce qu'on ajoute.
 */
function FenetreAjout({ titre, rempli, fermer, pied, children }: { titre: string; rempli: boolean; fermer: () => void; pied: React.ReactNode; children: React.ReactNode }) {
  return (
    <FeuilleBas titre={titre} demande fermer={() => (!rempli || confirm("Fermer sans ajouter ? Ce que vous venez de remplir sera perdu.")) && fermer()} pied={pied}>
      <div className="space-y-3 pb-1">{children}</div>
    </FeuilleBas>
  );
}
/** Les deux boutons d'une salle ou d'une classe : ajouter, ou ajouter et passer à la suivante. */
function BoutonsAjout({ libelle, ajouter, encore }: { libelle: string; ajouter: () => void; encore?: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Bouton variante="principal" className="h-12 w-full text-[16px]" onClick={ajouter}>
        <Plus /> {libelle}
      </Bouton>
      {encore && (
        <Bouton className="h-11 w-full text-[15px]" onClick={encore}>
          Ajouter, puis en faire une autre
        </Bouton>
      )}
    </div>
  );
}
const CHAMP_AJOUT = "mt-1 h-11 w-full text-[15px]";
const ETIQUETTE_AJOUT = "block text-[13px] font-medium text-zinc-700";

type BatimentAjoute = NonNullable<Etat["nouveauxBatiments"]>[number];
/** Un bâtiment ou une annexe découvert sur place : son nom, son type, son état, et sa position prélevée ici. */
function FenetreBatiment({ refs, etats, pris, ajouter, fermer }: { refs?: RefsEcole; etats: { code: string; libelle: string }[]; pris: string[]; ajouter: (b: BatimentAjoute) => void; fermer: () => void }) {
  const [nom, setNom] = useState("");
  const [type, setType] = useState("");
  const [etatB, setEtatB] = useState("BON");
  const [encours, setEncours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const valider = async (avecPosition: boolean) => {
    const n = nom.replace(/\s+/g, " ").trim();
    if (!n) return setErreur("Donnez un nom au bâtiment (ex. Bâtiment A, Annexe de Kimba).");
    if (pris.some((x) => x.trim().toLowerCase() === n.toLowerCase())) return setErreur(`« ${n} » existe déjà ici : donnez-lui un autre nom.`);
    setErreur(null);
    let position: Position | undefined;
    if (avecPosition) {
      setEncours(true);
      try {
        const g = await preleverPosition();
        position = { latitude: g.latitude, longitude: g.longitude, precisionGps: g.precision, localiseLe: new Date().toISOString() };
      } catch (e) {
        return setErreur(`${(e as Error).message} Ou touchez « Ajouter sans position ».`);
      } finally {
        setEncours(false);
      }
    }
    ajouter({ cle: `b${Date.now()}`, nom: n, type: type || undefined, etat: etatB, position });
    fermer();
  };
  return (
    <FenetreAjout
      titre="Ajouter un bâtiment"
      rempli={!!nom.trim() || !!type}
      fermer={fermer}
      pied={
        <div className="flex flex-col gap-2">
          <Bouton variante="principal" className="h-12 w-full text-[16px]" chargement={encours} onClick={() => void valider(true)} title="Vous êtes devant ce bâtiment : sa position est prise ici">
            <MapPinned /> {encours ? "Recherche de la position…" : "Ajouter, avec la position d’ici"}
          </Bouton>
          <Bouton className="h-11 w-full text-[15px]" disabled={encours} onClick={() => void valider(false)}>
            Ajouter sans position
          </Bouton>
        </div>
      }
    >
      {erreur && <Alerte>{erreur}</Alerte>}
      <label className={ETIQUETTE_AJOUT}>
        Nom
        <Saisie autoFocus className={CHAMP_AJOUT} value={nom} onChange={(e) => (setNom(e.target.value), setErreur(null))} placeholder="Bâtiment B, Annexe de Kimba…" aria-label="Nom du nouveau bâtiment" />
      </label>
      <div className={ETIQUETTE_AJOUT}>
        Type <span className="font-normal text-zinc-400">· facultatif</span>
        <TypeAvecAutre className={CHAMP_AJOUT} valeur={type} changer={setType} types={refs?.typesBatiment ?? []} vide="— Choisir —" nom="Type de bâtiment" />
      </div>
      <label className={ETIQUETTE_AJOUT}>
        État
        <Liste className={CHAMP_AJOUT} value={etatB} onChange={(e) => setEtatB(e.target.value)} aria-label="État du bâtiment" options={etats.map((x) => ({ valeur: x.code, libelle: x.libelle }))} />
      </label>
    </FenetreAjout>
  );
}

/** Une salle, ou plusieurs pareilles d'un coup. */
function FenetreSalle({ refs, etats, debut, batiments, suivre, pris, ajouter, fermer }: { refs?: RefsEcole; etats: { code: string; libelle: string }[]; debut: string; batiments: { valeur: string; libelle: string }[]; suivre: (v: string) => string; pris: string[]; ajouter: (l: NouvelleSalle[]) => void; fermer: () => void }) {
  // (un seul bâtiment : c'est forcément celui-là)
  const [salle, setSalle] = useState<Omit<NouvelleSalle, "cle">>({ nom: "", batiment: batiments.length === 1 ? batiments[0].valeur : "", type: "", capacite: "", etat: "BON" });
  const [combien, setCombien] = useState("");
  const [rempli, setRempli] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [faite, setFaite] = useState<string | null>(null);
  const maj = (c: Partial<Omit<NouvelleSalle, "cle">>) => (setSalle((x) => ({ ...x, ...c })), setRempli(true), setErreur(null), setFaite(null));
  const n = Math.min(50, Math.max(1, Number(combien) || 1));
  const valider = (encore: boolean) => {
    const nom = salle.nom.replace(/\s+/g, " ").trim();
    if (n === 1 && nom && pris.some((x) => x.trim().toLowerCase() === nom.toLowerCase())) return setErreur(`« ${nom} » existe déjà ici : donnez-lui un autre nom (ex. ${nom} B).`);
    const noms = [...pris];
    const liste: NouvelleSalle[] = Array.from({ length: n }, (_, k) => {
      const libre = n === 1 && nom ? nom : nomLibre(debut, noms, pris.length + 1);
      noms.push(libre);
      return { ...salle, type: salle.type || (debut === "Bureau" ? "Bureau" : ""), cle: `s${Date.now()}${k}`, nom: libre };
    });
    ajouter(liste);
    if (!encore) return fermer();
    setSalle((x) => ({ ...x, nom: "" }));
    setRempli(false);
    setFaite(liste[0].nom);
  };
  return (
    <FenetreAjout titre="Ajouter une salle" rempli={rempli} fermer={fermer} pied={<BoutonsAjout libelle={n > 1 ? `Ajouter ${n} salles pareilles` : "Ajouter la salle"} ajouter={() => valider(false)} encore={n > 1 ? undefined : () => valider(true)} />}>
      {erreur && <Alerte>{erreur}</Alerte>}
      {faite && <Alerte ton="vert">« {faite} » ajoutée. Remplissez la suivante.</Alerte>}
      {n === 1 && (
        <label className={ETIQUETTE_AJOUT}>
          Nom
          <Saisie className={CHAMP_AJOUT} value={salle.nom} onChange={(e) => maj({ nom: e.target.value })} placeholder={nomLibre(debut, pris, pris.length + 1)} />
        </label>
      )}
      <label className={ETIQUETTE_AJOUT}>
        Dans le bâtiment
        <Liste className={CHAMP_AJOUT} value={suivre(salle.batiment)} onChange={(e) => maj({ batiment: e.target.value })} options={[{ valeur: "", libelle: batiments.length ? "— Choisir —" : "Aucun bâtiment noté" }, ...batiments]} />
      </label>
      <div className={ETIQUETTE_AJOUT}>
        Type
        <TypeAvecAutre className={CHAMP_AJOUT} valeur={salle.type} changer={(v) => maj({ type: v })} types={(refs?.typesSalle ?? []).filter((t) => t !== "Salle de classe")} vide={debut === "Bureau" ? "Bureau" : "Salle de classe"} nom="Type de salle" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={ETIQUETTE_AJOUT}>
          Places assises
          <Saisie className={CHAMP_AJOUT} inputMode="numeric" value={salle.capacite} onChange={(e) => maj({ capacite: e.target.value.replace(/\D/g, "") })} placeholder="ex. 50" />
        </label>
        <label className={ETIQUETTE_AJOUT}>
          État
          <Liste className={CHAMP_AJOUT} value={salle.etat} onChange={(e) => maj({ etat: e.target.value })} options={etats.map((x) => ({ valeur: x.code, libelle: x.libelle }))} />
        </label>
      </div>
      <label className={ETIQUETTE_AJOUT}>
        Plusieurs salles pareilles ? Combien <span className="font-normal text-zinc-400">· facultatif</span>
        <Saisie className={CHAMP_AJOUT} inputMode="numeric" value={combien} onChange={(e) => (setCombien(e.target.value.replace(/\D/g, "")), setRempli(true), setErreur(null))} placeholder="1" aria-label="Nombre de salles pareilles" />
      </label>
    </FenetreAjout>
  );
}

/** Au-delà, le serveur refuse le nombre : dit dès la saisie, à l'ajout comme au crayon. */
const ELEVES_MAX = 300;
const TROP_D_ELEVES = `${ELEVES_MAX} élèves au plus dans une classe : vérifiez le nombre.`;

/** Une classe de l'année : son niveau (ou ses niveaux), ses effectifs, sa salle. */
function FenetreClasse({ niveaux, salles, suivre, pris, niveauxPris, ajouter, fermer }: { niveaux: { code: string; libelle: string }[]; salles: { valeur: string; libelle: string }[]; suivre: (v: string) => string; pris: string[]; niveauxPris: string[]; ajouter: (c: NouvelleClasse) => void; fermer: () => void }) {
  const VIDE: Omit<NouvelleClasse, "cle"> = { niveau: "", nom: "", salle: "", effectif: "", effectifFilles: "", autresNiveaux: [] };
  const [classe, setClasse] = useState(VIDE);
  // Classe multigrade (17/12/2026) : plusieurs niveaux dans la même classe
  const [multigrade, setMultigrade] = useState(false);
  const [rempli, setRempli] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [faite, setFaite] = useState<string | null>(null);
  const maj = (c: Partial<Omit<NouvelleClasse, "cle">>) => (setClasse((x) => ({ ...x, ...c })), setRempli(true), setErreur(null), setFaite(null));
  const nomPropose = (niveau: string) => {
    if (!niveau) return "";
    const seul = niveaux.find((x) => x.code === niveau)?.libelle ?? niveau;
    return niveauxPris.includes(niveau) || pris.some((x) => x.trim().toLowerCase() === seul.toLowerCase()) ? nomLibre(seul, pris, 2) : seul;
  };
  const valider = (encore: boolean) => {
    if (!classe.niveau) return setErreur("Choisissez le niveau de la classe.");
    if (multigrade && !classe.autresNiveaux?.length) return setErreur("Classe multigrade : touchez les autres niveaux de la classe.");
    const nom = classe.nom.trim() || nomPropose(classe.niveau);
    if (pris.some((x) => x.trim().toUpperCase() === nom.toUpperCase())) return setErreur(`La classe « ${nom} » existe déjà : donnez-lui un autre nom (ex. ${nom} B).`);
    if (Number(classe.effectif) > ELEVES_MAX || Number(classe.effectifFilles) > ELEVES_MAX) return setErreur(TROP_D_ELEVES);
    if (classe.effectif && classe.effectifFilles && Number(classe.effectifFilles) > Number(classe.effectif)) return setErreur("Plus de filles que d’élèves : vérifiez les effectifs.");
    ajouter({ ...classe, nom, cle: `c${Date.now()}` });
    if (!encore) return fermer();
    setClasse(VIDE);
    setMultigrade(false);
    setRempli(false);
    setFaite(nom);
  };
  return (
    <FenetreAjout titre="Ajouter une classe" rempli={rempli} fermer={fermer} pied={<BoutonsAjout libelle="Ajouter la classe" ajouter={() => valider(false)} encore={() => valider(true)} />}>
      {erreur && <Alerte>{erreur}</Alerte>}
      {faite && <Alerte ton="vert">« {faite} » ajoutée. Remplissez la suivante.</Alerte>}
      <label className={ETIQUETTE_AJOUT}>
        Niveau
        <Liste className={CHAMP_AJOUT} value={classe.niveau} onChange={(e) => maj({ niveau: e.target.value, nom: "", autresNiveaux: (classe.autresNiveaux ?? []).filter((n) => n !== e.target.value) })} options={[{ valeur: "", libelle: "— Choisir —" }, ...niveaux.map((n) => ({ valeur: n.code, libelle: n.libelle }))]} />
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-[14px] text-zinc-700">
        <input type="checkbox" className="size-4" checked={multigrade} onChange={(e) => (setMultigrade(e.target.checked), maj(e.target.checked ? {} : { autresNiveaux: [] }))} />
        Classe multigrade (plusieurs niveaux ensemble)
      </label>
      {multigrade && (
        <div className="flex flex-wrap gap-1.5">
          {niveaux
            .filter((n) => n.code !== classe.niveau)
            .map((n) => {
              const oui = classe.autresNiveaux?.includes(n.code);
              return (
                <button key={n.code} type="button" aria-pressed={oui} className={cx("cursor-pointer rounded-lg px-3 py-2 text-[14px] ring-1", oui ? "bg-marque-600 text-white ring-marque-600" : "bg-white ring-zinc-200")} onClick={() => maj({ autresNiveaux: oui ? (classe.autresNiveaux ?? []).filter((y) => y !== n.code) : [...(classe.autresNiveaux ?? []), n.code] })}>
                  {n.libelle}
                </button>
              );
            })}
        </div>
      )}
      <label className={ETIQUETTE_AJOUT}>
        Nom de la classe
        <Saisie className={CHAMP_AJOUT} value={classe.nom} onChange={(e) => maj({ nom: e.target.value })} placeholder={nomPropose(classe.niveau) || "ex. CM1 A"} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={ETIQUETTE_AJOUT}>
          Élèves
          <Saisie className={CHAMP_AJOUT} inputMode="numeric" value={classe.effectif} onChange={(e) => maj({ effectif: e.target.value.replace(/\D/g, "") })} placeholder="ex. 62" />
        </label>
        <label className={ETIQUETTE_AJOUT}>
          dont filles
          <Saisie className={CHAMP_AJOUT} inputMode="numeric" value={classe.effectifFilles} onChange={(e) => maj({ effectifFilles: e.target.value.replace(/\D/g, "") })} placeholder="ex. 30" />
        </label>
      </div>
      {classe.niveau && !classe.effectif && <p className="text-[12px] text-rouge-700">Nombre d’élèves à renseigner : il dit si la classe a trop ou peu d’élèves.</p>}
      <label className={ETIQUETTE_AJOUT}>
        Dans la salle
        <Liste className={CHAMP_AJOUT} value={suivre(classe.salle)} onChange={(e) => maj({ salle: e.target.value })} options={[{ valeur: "", libelle: salles.length ? "— Choisir —" : "Aucune salle notée" }, ...salles]} />
      </label>
    </FenetreAjout>
  );
}

/**
 * L'école comme elle est : ses bâtiments (une annexe est un bâtiment de l'école, même ailleurs),
 * ses salles (dans quel bâtiment, type, capacité, état), et ses classes de l'année (niveau,
 * effectifs, salle). Tout se saisit sur place, même sans réseau, et part avec « Envoyer ».
 */
function Infrastructure({ etat, setEtat, enregistrerPosition, partie }: { etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; partie?: "batiments" | "salles" | "classes"; enregistrerPosition: (batiment: number | null) => (pos: { latitude: number | null; longitude: number | null; precision?: number | null }) => Promise<void> }) {
  const p = etat.paquet;
  const refs = lire<{ referentiels?: RefsEcole }>("base:colonnes")?.referentiels ?? p.referentiels;
  const etats = refs?.etats ?? [{ code: "BON", libelle: "Bon état" }];
  const libelleEtat = (c: string) => etats.find((x) => x.code === c)?.libelle ?? c;
  const salles = p.listeSalles ?? [];
  const classes = p.listeClasses ?? [];
  // (une inspection, un service, une direction : des bureaux, pas de classes)
  const estEcole = (p.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT";
  const nb = etat.nouveauxBatiments ?? [];
  const ns = etat.nouvellesSalles ?? [];
  const nc = etat.nouvellesClasses ?? [];
  const niveaux = refs?.niveaux[p.ecole.cycle ?? ""] ?? [];
  const libelleNiveau = (c: string) => niveaux.find((x) => x.code === c)?.libelle ?? c;
  // Les bâtiments et les salles qu'on peut choisir (ceux de la base, et ceux ajoutés ici)
  const choixBatiments = [...p.batiments.map((b) => ({ valeur: `id:${b.id}`, libelle: b.nom })), ...nb.map((b) => ({ valeur: `cle:${b.cle}`, libelle: `${b.nom} (ajouté ici)` }))];
  const choixSalles = [...salles.map((x) => ({ valeur: `id:${x.id}`, libelle: x.nom })), ...ns.map((x) => ({ valeur: `cle:${x.cle}`, libelle: `${x.nom} (ajoutée ici)` }))];
  const nomBatiment = (id: number | null) => p.batiments.find((b) => b.id === id)?.nom;
  // Les noms déjà pris, par sorte (renommer : pas deux fois le même nom)
  const noms = { batiment: [...p.batiments, ...nb].map((x) => x.nom), salle: [...salles, ...ns].map((x) => x.nom), classe: [...classes, ...nc].map((x) => x.nom) };
  const nomSalle = (id: number | null) => salles.find((x) => x.id === id)?.nom;
  const eleves = classes.reduce((n, c) => n + (c.effectif ?? 0), 0) + nc.reduce((n, c) => n + (Number(c.effectif) || 0), 0);
  const filles = classes.reduce((n, c) => n + (c.effectifFilles ?? 0), 0) + nc.reduce((n, c) => n + (Number(c.effectifFilles) || 0), 0);

  const niveauxDe = (c: { niveau: string; autresNiveaux?: string[] }) => [c.niveau, ...(c.autresNiveaux ?? [])].map(libelleNiveau).join(" + ");
  const [fenetre, setFenetre] = useState<"batiment" | "salle" | "classe" | null>(null);
  const boutonAjout = (quoi: "batiment" | "salle" | "classe", libelle: string) => (
    <Bouton variante="principal" className="h-11 w-full text-[15px] sm:w-auto" onClick={() => setFenetre(quoi)}>
      <Plus /> {libelle}
    </Bouton>
  );
  // Retirer ce qui n'est pas encore parti (18/12/2026) : les salles notées dans ce bâtiment restent,
  // sans bâtiment, les classes notées dans cette salle restent, sans salle (sinon elles attendraient
  // pour toujours un bâtiment, une salle qui ne partira jamais)
  const retirer = (cle: string) =>
    setEtat((e) => ({
      ...e,
      nouveauxBatiments: (e.nouveauxBatiments ?? []).filter((x) => x.cle !== cle),
      nouvellesSalles: (e.nouvellesSalles ?? []).filter((x) => x.cle !== cle).map((x) => (x.batiment === `cle:${cle}` ? { ...x, batiment: "" } : x)),
      nouvellesClasses: (e.nouvellesClasses ?? []).filter((x) => x.cle !== cle).map((x) => (x.salle === `cle:${cle}` ? { ...x, salle: "" } : x)),
    }));
  const changer = (quoi: QuoiInfra, id: number) => (c: ValeursInfra) => setEtat((e) => changerInfra(e, { quoi, id, ...c }));
  const enTexte = (n: number | null | undefined, avant: string) => (n === undefined ? avant : n === null ? "" : String(n));
  // (pas encore envoyé : on change seulement la ligne gardée sur l'appareil)
  const renommerNouveau = (cle: string) => (c: ValeursInfra) =>
    c.supprimer
      ? retirer(cle)
      : setEtat((e) => ({
          ...e,
          nouveauxBatiments: (e.nouveauxBatiments ?? []).map((x) => (x.cle === cle ? { ...x, nom: c.nom ?? x.nom } : x)),
          nouvellesSalles: (e.nouvellesSalles ?? []).map((x) => (x.cle === cle ? { ...x, nom: c.nom ?? x.nom } : x)),
          nouvellesClasses: (e.nouvellesClasses ?? []).map((x) => (x.cle === cle ? { ...x, nom: c.nom ?? x.nom, effectif: enTexte(c.effectif, x.effectif), effectifFilles: enTexte(c.effectifFilles, x.effectifFilles), erreur: undefined } : x)),
        }));
  const elevesManquants = <span className="block text-[12px] text-rouge-700">Nombre d’élèves à renseigner : touchez le crayon.</span>;

  return (
    <>
      {(!partie || partie === "batiments") && (
      <Carte titre={`Bâtiments (${p.batiments.length + nb.length})`}>
        {boutonAjout("batiment", "Ajouter un bâtiment")}
        {!!nb.length && (
          <ul className="mt-2 divide-y divide-zinc-100">
            {nb.map((b) => (
              <li key={b.cle} className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
                <span className="font-medium">{b.nom}</span>
                <Badge ton="jaune">à envoyer</Badge>
                <span className="text-zinc-500">{[b.type, libelleEtat(b.etat ?? "BON"), b.position ? `${b.position.latitude?.toFixed(5)}, ${b.position.longitude?.toFixed(5)}` : "sans position"].filter(Boolean).join(" · ")}</span>
                {b.erreur && <span className="w-full text-[12px] text-rouge-700">{b.erreur}</span>}
                <ChangerElement quoi="batiment" nom={b.nom} autres={noms.batiment} changer={renommerNouveau(b.cle)} />
              </li>
            ))}
          </ul>
        )}
        {!p.batiments.length ? (
          !nb.length && <p className="mt-2 text-[13px] text-zinc-500">Aucun bâtiment enregistré. Une annexe, même ailleurs, en fait partie : ajoutez-la ici, avec sa position.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {p.batiments.map((b) => (
              <li key={b.id} className="space-y-1 py-2.5">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 text-[14px] font-medium">
                    {b.nom}
                    <span className="ml-2 text-[12px] font-normal text-zinc-500">{[b.type, b.etat ? libelleEtat(b.etat) : null].filter(Boolean).join(" · ")}</span>
                  </div>
                  <ChangerElement quoi="batiment" nom={b.nom} autres={noms.batiment} changer={changer("batiment", b.id)} />
                </div>
                <BlocLocalisation compact position={b} enregistrer={enregistrerPosition(b.id)} />
              </li>
            ))}
          </ul>
        )}
      </Carte>
      )}
      {(!partie || partie === "salles") && (
      <Carte titre={`Salles (${salles.length + ns.length})`}>
        {boutonAjout("salle", "Ajouter une salle")}
        {!ns.length && !salles.length && <p className="mt-2 text-[13px] text-zinc-500">Aucune salle enregistrée.</p>}
        {(!!ns.length || !!salles.length) && (
          <ul className="mt-3 divide-y divide-zinc-100 text-[13px]">
            {ns.map((x) => (
              <li key={x.cle} className="flex flex-wrap items-center gap-2 py-2">
                <span className="font-medium">{x.nom}</span>
                <Badge ton="jaune">à envoyer</Badge>
                <span className="text-zinc-500">{[choixBatiments.find((b) => b.valeur === x.batiment)?.libelle, x.type || "Salle de classe", x.capacite ? `${x.capacite} places` : null, libelleEtat(x.etat)].filter(Boolean).join(" · ")}</span>
                {x.erreur && <span className="w-full text-[12px] text-rouge-700">{x.erreur}</span>}
                <ChangerElement quoi="salle" nom={x.nom} autres={noms.salle} changer={renommerNouveau(x.cle)} />
              </li>
            ))}
            {salles.map((x) => (
              <li key={x.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{x.nom}</span> <span className="text-zinc-500">{[nomBatiment(x.batimentId), x.type || "Salle de classe", x.capacite ? `${x.capacite} places` : null, libelleEtat(x.etat)].filter(Boolean).join(" · ")}</span>
                </span>
                <ChangerElement quoi="salle" nom={x.nom} autres={noms.salle} changer={changer("salle", x.id)} />
              </li>
            ))}
          </ul>
        )}
      </Carte>
      )}
      {estEcole && (!partie || partie === "classes") && (
      <Carte titre={`Classes ${refs?.annee ?? ""} (${classes.length + nc.length})${eleves ? ` · ${eleves} élèves dont ${filles} filles` : ""}`}>
        {!niveaux.length ? (
          <Alerte ton="jaune">{!refs?.niveaux || !Object.keys(refs.niveaux).length ? "La liste des niveaux n’est pas encore sur cet appareil : avec le réseau, revenez aux écoles et touchez « Synchroniser maintenant » (dans « Détails »), puis rouvrez l’école." : "Le cycle de cette école n’est pas connu dans la base : les classes ne peuvent pas être ajoutées ici. Dites-le dans « Ce que vous constatez sur l’école » (ex. « c’est un collège ») ; la DGRHAS corrigera."}</Alerte>
        ) : (
          boutonAjout("classe", "Ajouter une classe")
        )}
        {!!niveaux.length && !nc.length && !classes.length && <p className="mt-2 text-[13px] text-zinc-500">Aucune classe enregistrée pour cette année.</p>}
        {(!!nc.length || !!classes.length) && (
          <ul className="mt-3 divide-y divide-zinc-100 text-[13px]">
            {nc.map((c) => (
              <li key={c.cle} className="flex flex-wrap items-center gap-2 py-2">
                <span className="font-medium">{c.nom}</span>
                <Badge ton="jaune">à envoyer</Badge>
                <span className="text-zinc-500">{[niveauxDe(c), c.effectif ? `${c.effectif} élèves${c.effectifFilles ? ` dont ${c.effectifFilles} filles` : ""}` : null, choixSalles.find((x) => x.valeur === c.salle)?.libelle].filter(Boolean).join(" · ")}</span>
                {c.erreur && <span className="w-full text-[12px] text-rouge-700">{c.erreur}</span>}
                <ChangerElement quoi="classe" nom={c.nom} autres={noms.classe} eleves={{ effectif: nombreOuNull(c.effectif), effectifFilles: nombreOuNull(c.effectifFilles) }} changer={renommerNouveau(c.cle)} />
                {!c.effectif && <span className="w-full">{elevesManquants}</span>}
              </li>
            ))}
            {classes.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{c.nom}</span> <span className="text-zinc-500">{[niveauxDe(c), c.effectif !== null ? `${c.effectif} élèves${c.effectifFilles !== null ? ` dont ${c.effectifFilles} filles` : ""}` : null, nomSalle(c.salleId)].filter(Boolean).join(" · ")}</span>
                  {c.effectif === null && elevesManquants}
                </span>
                <ChangerElement quoi="classe" nom={c.nom} autres={noms.classe} eleves={c} changer={changer("classe", c.id)} />
              </li>
            ))}
          </ul>
        )}
      </Carte>
      )}
      {fenetre === "batiment" && <FenetreBatiment refs={refs} etats={etats} pris={noms.batiment} fermer={() => setFenetre(null)} ajouter={(b) => setEtat((e) => ({ ...e, nouveauxBatiments: [...(e.nouveauxBatiments ?? []), b] }))} />}
      {fenetre === "salle" && <FenetreSalle refs={refs} etats={etats} debut={estEcole ? "Salle" : "Bureau"} batiments={choixBatiments} suivre={(v) => valeurSuivie(etat, v, p.batiments)} pris={noms.salle} fermer={() => setFenetre(null)} ajouter={(l) => setEtat((e) => suivreCles({ ...e, nouvellesSalles: [...(e.nouvellesSalles ?? []), ...l] }))} />}
      {fenetre === "classe" && <FenetreClasse niveaux={niveaux} salles={choixSalles} suivre={(v) => valeurSuivie(etat, v, salles)} pris={noms.classe} niveauxPris={[...classes, ...nc].map((c) => c.niveau)} fermer={() => setFenetre(null)} ajouter={(c) => setEtat((e) => suivreCles({ ...e, nouvellesClasses: [...(e.nouvellesClasses ?? []), c] }))} />}
    </>
  );
}

/**
 * Renommer ou supprimer un bâtiment, une salle, une classe : deux petits boutons, une fenêtre chacun.
 * Une classe : le crayon corrige aussi ses élèves (26/12/2026).
 */
function ChangerElement({ quoi, nom, changer, autres = [], eleves }: { quoi: QuoiInfra; nom: string; changer: (c: ValeursInfra) => void; autres?: string[]; eleves?: { effectif: number | null; effectifFilles: number | null } }) {
  const [fenetre, setFenetre] = useState<"renommer" | "supprimer" | null>(null);
  const [nouveau, setNouveau] = useState(nom);
  const [effectif, setEffectif] = useState("");
  const [filles, setFilles] = useState("");
  const ouvrir = () => {
    setNouveau(nom);
    setEffectif(eleves?.effectif?.toString() ?? "");
    setFilles(eleves?.effectifFilles?.toString() ?? "");
    setFenetre("renommer");
  };
  const faux = !eleves ? null : Number(effectif) > ELEVES_MAX || Number(filles) > ELEVES_MAX ? TROP_D_ELEVES : effectif && filles && Number(filles) > Number(effectif) ? "Plus de filles que d’élèves : vérifiez les deux nombres." : null;
  // (deux salles, deux classes du même nom : on ne saurait plus laquelle est laquelle)
  const pris = (n: string) => autres.some((x) => x !== nom && x.trim().toLowerCase() === n.trim().toLowerCase());
  const le = { batiment: "le bâtiment", salle: "la salle", classe: "la classe" }[quoi];
  const suite = { batiment: "Ses salles restent, sans bâtiment.", salle: "Ses classes restent, sans salle.", classe: "Ses heures sortent des emplois du temps des enseignants." }[quoi];
  const bouton = "cursor-pointer rounded-lg p-2 text-zinc-500 hover:bg-zinc-100";
  return (
    <span className="flex shrink-0 items-center">
      <button type="button" className={cx(bouton, "hover:text-marque-700")} aria-label={`${eleves ? "Modifier" : "Renommer"} ${le} ${nom}`} onClick={ouvrir}>
        <PenLine className="size-4" />
      </button>
      <button type="button" className={cx(bouton, "hover:text-rouge-600")} aria-label={`Supprimer ${le} ${nom}`} onClick={() => setFenetre("supprimer")}>
        <Trash2 className="size-4" />
      </button>
      {fenetre === "renommer" && (
        <Modale titre={`${eleves ? "Modifier" : "Renommer"} ${le}`} ouverte fermer={() => setFenetre(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const n = nouveau.replace(/\s+/g, " ").trim();
              if (pris(n) || faux) return;
              const suite: ValeursInfra = {};
              if (n && n !== nom) suite.nom = n;
              if (eleves && nombreOuNull(effectif) !== eleves.effectif) suite.effectif = nombreOuNull(effectif);
              if (eleves && nombreOuNull(filles) !== eleves.effectifFilles) suite.effectifFilles = nombreOuNull(filles);
              if (Object.keys(suite).length) changer(suite);
              setFenetre(null);
            }}
          >
            {eleves ? (
              <>
                <label className={ETIQUETTE_AJOUT}>
                  Nom de la classe
                  <Saisie className={CHAMP_AJOUT} value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className={ETIQUETTE_AJOUT}>
                    Élèves
                    <Saisie autoFocus className={CHAMP_AJOUT} inputMode="numeric" value={effectif} onChange={(e) => setEffectif(e.target.value.replace(/\D/g, ""))} placeholder="ex. 62" />
                  </label>
                  <label className={ETIQUETTE_AJOUT}>
                    dont filles
                    <Saisie className={CHAMP_AJOUT} inputMode="numeric" value={filles} onChange={(e) => setFilles(e.target.value.replace(/\D/g, ""))} placeholder="ex. 30" />
                  </label>
                </div>
              </>
            ) : (
              <Saisie autoFocus className="h-11 w-full text-[15px]" value={nouveau} onChange={(e) => setNouveau(e.target.value)} aria-label="Nouveau nom" />
            )}
            {pris(nouveau) && <p className="text-[13px] text-rouge-700">« {nouveau.trim()} » existe déjà ici : choisissez un autre nom.</p>}
            {faux && <p className="text-[13px] text-rouge-700">{faux}</p>}
            <div className="flex justify-end gap-2">
              {/* (type « button » : sans lui, la touche Entrée du clavier annulait au lieu de renommer) */}
              <Bouton type="button" onClick={() => setFenetre(null)}>
                Annuler
              </Bouton>
              <Bouton type="submit" variante="principal" disabled={!nouveau.trim() || pris(nouveau) || !!faux}>
                {eleves ? "Enregistrer" : "Renommer"}
              </Bouton>
            </div>
          </form>
        </Modale>
      )}
      {fenetre === "supprimer" && (
        <Modale titre={`Supprimer ${le} « ${nom} » ?`} ouverte fermer={() => setFenetre(null)}>
          <div className="space-y-3 text-[14px]">
            <p className="text-zinc-700">{suite}</p>
            <div className="flex justify-end gap-2">
              <Bouton onClick={() => setFenetre(null)}>Annuler</Bouton>
              <Bouton variante="danger" onClick={() => (changer({ supprimer: true }), setFenetre(null))}>
                <Trash2 /> Supprimer
              </Bouton>
            </div>
          </div>
        </Modale>
      )}
    </span>
  );
}

/** Horaires de l'école, puis plages des enseignants (collège, lycée) : par clics, sans réseau. */
function EmploiDuTempsEcole({ etat, setEtat, edt, partie }: { etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; edt: EdtPaquet; partie: "horaires" | "plages" }) {
  const changer = (n: EdtPaquet, attente: EdtEnAttente) => setEtat((e) => ({ ...e, edt: attente, paquet: { ...e.paquet, edt: n } }));
  // Les agents de la base (une fiche créée ici n'a pas encore de numéro : après l'envoi)
  const agents = etat.lignes.filter((l) => l.agentId !== null && !l.nouveau && l.presence !== "PARTI" && l.presence !== "INCONNU" && l.presence !== "DECEDE" && l.presence !== "DOUBLON" && dispoDe(l) === null).map((l) => ({ id: l.agentId as number, nom: l.valeurs.NOMS_PRENOMS || "?", rang: l.rang }));
  return partie === "horaires" ? (
    <HorairesEcole edt={edt} attente={etat.edt} changer={changer} />
  ) : (
    <PlagesEnseignants edt={edt} attente={etat.edt} classes={(etat.paquet.listeClasses ?? []).map((c) => ({ id: c.id, nom: c.nom }))} agents={agents} changer={changer} />
  );
}


const NIVEAUX_UNITE = [
  { code: "DIRECTION", libelle: "Direction" },
  { code: "SERVICE", libelle: "Service" },
  { code: "BUREAU", libelle: "Bureau" },
  { code: "SECRETARIAT", libelle: "Secrétariat" },
];

/**
 * L'organigramme réel de la structure (protocole du 17/12/2026) : du sommet vers le bas, l'équipe
 * confirme chaque unité qui existe vraiment, dit celles qu'on ne trouve pas, et note celles qui
 * manquent. Rien n'est inventé : la DGRHAS vérifie, puis corrige l'organigramme.
 */
function Organigramme({ etat, setEtat, voirAgents }: { etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; voirAgents?: (nom: string, unites: number[] | null) => void }) {
  const p = etat.paquet;
  const unites = p.unites ?? [];
  const nouvelles = etat.nouvellesUnites ?? [];
  const vues = etat.unitesVues ?? {};
  const renommees = etat.unitesRenommees ?? {};
  const sigles = etat.siglesRenommes ?? {};
  // Envoyées, pas encore créées par la DGRHAS : elles restent affichées (18/12/2026)
  const envoyees = (p.unitesProposees ?? []).filter((x) => !nouvelles.some((n) => n.cle === x.cle));
  // L'ordre des unités sous chaque structure, tel qu'on l'a rangé sur place (« Monter / Descendre »)
  const ranger = (ordre: number[] | undefined, liste: UniteT[]) => {
    if (!ordre) return liste;
    const rang = (u: UniteT) => (ordre.includes(u.id) ? ordre.indexOf(u.id) : 1e9);
    return [...liste].sort((a, b) => rang(a) - rang(b));
  };
  // « Renommer » : le nom et le sigle tels qu'on les dit sur place (17-18/12/2026)
  const [renommer, setRenommer] = useState<{ cle: string; nom: string; sigle: string } | null>(null);
  const [erreurNom, setErreurNom] = useState<string | null>(null);
  const validerNom = () => {
    if (!renommer) return;
    const n = renommer.nom.replace(/\s+/g, " ").trim();
    const sg = renommer.sigle.replace(/\s+/g, " ").trim();
    if (n.length < 3) return setErreurNom("Écrivez le nom tel qu’on le dit sur place.");
    if (sg.length > 30) return setErreurNom("Le sigle est trop long : 30 caractères au plus.");
    if (renommer.cle.startsWith("cle:")) setEtat((e) => ({ ...e, nouvellesUnites: (e.nouvellesUnites ?? []).map((u) => (u.cle === renommer.cle.slice(4) ? { ...u, nom: n, sigle: sg || undefined } : u)) }));
    else {
      const id = renommer.cle.slice(3);
      setEtat((e) => {
        const u = (e.paquet.unites ?? []).find((x) => String(x.id) === id);
        const { [id]: _a, ...reste } = e.unitesRenommees ?? {};
        const { [id]: _b, ...resteSigles } = e.siglesRenommes ?? {};
        void _a;
        void _b;
        // (de nouveau ce que dit la base : plus rien à envoyer)
        const noms = (u?.nom ?? "").trim().toUpperCase() === n.toUpperCase() ? reste : { ...reste, [id]: n };
        const sigs = (u?.sigle ?? "").trim().toUpperCase() === sg.toUpperCase() ? resteSigles : { ...resteSigles, [id]: sg };
        return { ...e, unitesRenommees: Object.keys(noms).length ? noms : undefined, siglesRenommes: Object.keys(sigs).length ? sigs : undefined };
      });
    }
    setErreurNom(null);
    setRenommer(null);
  };
  // « Ajouter une unité » s'ouvre dans une fenêtre : ce qu'elle est, son nom, de qui elle dépend (17/12/2026)
  const [ajout, setAjout] = useState(false);
  const [nom, setNom] = useState("");
  const [sigleAjout, setSigleAjout] = useState("");
  const [niveau, setNiveau] = useState("SERVICE");
  const [parent, setParent] = useState(`id:${p.ecole.id}`);
  const [erreur, setErreur] = useState<string | null>(null);
  const ouvrirAjout = (sous?: string) => {
    setNom("");
    setSigleAjout("");
    setErreur(null);
    setParent(sous ?? `id:${p.ecole.id}`);
    setAjout(true);
  };
  const libelleNiveau = (c: string) => NIVEAUX_UNITE.find((x) => x.code === c)?.libelle ?? c;
  // Une unité ajoutée ici sous une unité que la DGRHAS a retirée entre-temps : montrée sous la
  // structure, avec le refus, pour la retirer ou la refaire ailleurs (sinon perdue de vue, 18/12/2026)
  const connues = new Set([`id:${p.ecole.id}`, ...unites.map((u) => `id:${u.id}`), ...nouvelles.map((n) => `cle:${n.cle}`), ...envoyees.map((n) => `cle:${n.cle}`)]);
  const perdues = nouvelles.filter((n) => !connues.has(n.parent));
  // L'arbre : les enfants de chaque unité (de la base, puis ajoutées ici)
  const enfants = (id: number | null, cle: string | null) => ({
    base: id === null ? [] : ranger(etat.ordreUnites?.[String(id)], unites.filter((u) => u.parentId === id)),
    ajoutees: [...nouvelles.filter((n) => n.parent === (cle ? `cle:${cle}` : `id:${id}`)), ...(!cle && id === p.ecole.id ? perdues : [])],
    envoyees: envoyees.filter((n) => n.parent === (cle ? `cle:${cle}` : `id:${id}`)),
  });
  // Monter ou descendre une unité parmi celles du même niveau (18/12/2026)
  const deplacer = (cle: string, sens: -1 | 1) =>
    setEtat((e) => {
      if (cle.startsWith("cle:")) {
        const l = [...(e.nouvellesUnites ?? [])];
        const i = l.findIndex((x) => x.cle === cle.slice(4));
        if (i < 0) return e;
        const freres = l.map((x, k) => (x.parent === l[i].parent ? k : -1)).filter((k) => k >= 0);
        const j = freres[freres.indexOf(i) + sens];
        if (j === undefined) return e;
        [l[i], l[j]] = [l[j], l[i]];
        return { ...e, nouvellesUnites: l };
      }
      const id = Number(cle.slice(3));
      const tout = e.paquet.unites ?? [];
      const u = tout.find((x) => x.id === id);
      if (!u) return e;
      const serveur = tout.filter((x) => x.parentId === u.parentId).map((x) => x.id);
      const ids = ranger(e.ordreUnites?.[String(u.parentId)], tout.filter((x) => x.parentId === u.parentId)).map((x) => x.id);
      const i = ids.indexOf(id);
      const j = i + sens;
      if (j < 0 || j >= ids.length) return e;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      const { [String(u.parentId)]: _avant, ...reste } = e.ordreUnites ?? {};
      void _avant;
      const suite = ids.join() === serveur.join() ? reste : { ...reste, [String(u.parentId)]: ids };
      return { ...e, ordreUnites: Object.keys(suite).length ? suite : undefined };
    });
  // x vide : « Annuler ma réponse »
  const repondre = (id: number, x: "FONCTIONNE" | "NEXISTE_PAS" | null) =>
    setEtat((e) => {
      const deja = (e.paquet.unites ?? []).find((u) => u.id === id)?.etat;
      const { [String(id)]: _avant, ...reste } = e.unitesVues ?? {};
      void _avant;
      // (de nouveau ce qui est déjà envoyé : plus rien à envoyer)
      const suite = !x || deja === x ? reste : { ...reste, [String(id)]: x };
      return { ...e, unitesVues: Object.keys(suite).length ? suite : undefined };
    });
  // La fenêtre se ferme sur la réponse (19/12/2026) : on voit l'unité barrée ou cochée dans l'arbre, et
  // un message le confirme quelques secondes, avec « Annuler »
  const [note, setNote] = useState<{ texte: string; barree: boolean; annuler?: () => void } | null>(null);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);
  const marquer = (u: { id: number; nom: string }, x: "FONCTIONNE" | "NEXISTE_PAS") => {
    const avant = vues[u.id] ?? null;
    repondre(u.id, x);
    setChoisie(null);
    setNote({ texte: x === "NEXISTE_PAS" ? `${u.nom} : n’existe pas ici. C’est noté.` : `${u.nom} : existe ici. C’est noté.`, barree: x === "NEXISTE_PAS", annuler: avant === x ? undefined : () => (repondre(u.id, avant), setNote(null)) });
  };
  const ajouter = () => {
    const n = nom.replace(/\s+/g, " ").trim();
    if (n.length < 3) return setErreur("Écrivez le nom de l’unité tel qu’on le dit sur place.");
    // (avec ou sans accents : « carrieres » et « carrières », c'est la même unité)
    const deja = (x: string) => memeNom(x, n);
    if (unites.some((u) => deja(u.nom) || (u.sigle && deja(u.sigle))) || nouvelles.some((u) => deja(u.nom))) return setErreur(`« ${n} » est déjà dans la liste : confirmez-la au lieu de l’ajouter.`);
    if (envoyees.some((u) => deja(u.nom))) return setErreur(`« ${n} » est déjà envoyée : la DGRHAS la crée au contrôle.`);
    const sg = sigleAjout.replace(/\s+/g, " ").trim();
    if (sg.length > 30) return setErreur("Le sigle est trop long : 30 caractères au plus.");
    setErreur(null);
    setEtat((e) => ({ ...e, nouvellesUnites: [...(e.nouvellesUnites ?? []), { cle: `u${Date.now()}`, nom: n, ...(sg ? { sigle: sg } : {}), niveau, parent }] }));
    // L'unité ajoutée se voit tout de suite : ce qui est au-dessus d'elle se déplie (19/12/2026)
    setOuverts((o) => new Set([...o, ...tous(racine).filter((x) => tous(x).some((y) => y.cle === parent)).map((x) => x.cle)]));
    setNom("");
    setSigleAjout("");
    setAjout(false);
  };
  const retirer = (cle: string) =>
    setEtat((e) => {
      // (une unité ajoutée ici part avec celles qu'on avait mises dessous)
      const parties = new Set([cle]);
      for (let k = 0; k < 5; k++) for (const u of e.nouvellesUnites ?? []) if (parties.has(u.parent.slice(4))) parties.add(u.cle);
      const reste = (e.nouvellesUnites ?? []).filter((u) => !parties.has(u.cle));
      return { ...e, nouvellesUnites: reste.length ? reste : undefined };
    });
  // Une DDEPPSA, un service départemental, une inspection n'ont pas de directions sous eux
  const sansDirection = ["DDEPPSA", "SERVICE_DEPARTEMENTAL", "INSPECTION"].includes(p.ecole.type ?? "");
  const niveauxPossibles = NIVEAUX_UNITE.filter((n) => !sansDirection || n.code !== "DIRECTION");
  // L'arbre dessiné (17/12/2026) : chaque unité avec ses agents (les siens et ceux de dessous)
  type Noeud = { cle: string; id: number | null; nom: string; sigle: string | null; type: string; etat: string | null; aEnvoyer: boolean; nouvelle: boolean; envoyee?: boolean; erreur?: string; enfants: Noeud[]; agents: number; ids: number[] };
  const directs = new Map<number | null, number>();
  const uniteDe = new Map(p.agents.map((a) => [a.id, a.uniteId ?? null]));
  for (const l of etat.lignes) if (!l.retire && !l.aussi && dispoDe(l) === null) {
    const choisi = l.bureau ?? l.bureauEnvoye;
    const u = choisi !== undefined ? (choisi === p.ecole.id ? null : choisi) : l.agentId !== null ? (uniteDe.get(l.agentId) ?? null) : null;
    directs.set(u, (directs.get(u) ?? 0) + 1);
  }
  const construire = (id: number | null, cle: string | null): Noeud[] => {
    const { base, ajoutees, envoyees: parties } = enfants(id, cle);
    return [
      ...base.map((u) => {
        const sous = construire(u.id, null);
        return { cle: `id:${u.id}`, id: u.id, nom: renommees[u.id] ?? u.nom, sigle: sigles[u.id] !== undefined ? sigles[u.id] || null : u.sigle, type: typeStructure(u.type ?? "").libelle, etat: vues[u.id] ?? u.etat ?? null, aEnvoyer: !!vues[u.id] || !!renommees[u.id] || sigles[u.id] !== undefined, nouvelle: false, enfants: sous, agents: (directs.get(u.id) ?? 0) + sous.reduce((t, x) => t + x.agents, 0), ids: [u.id, ...sous.flatMap((x) => x.ids)] };
      }),
      ...ajoutees.map((u) => ({ cle: `cle:${u.cle}`, id: null, nom: u.nom, sigle: u.sigle || null, type: libelleNiveau(u.niveau), etat: null, aEnvoyer: true, nouvelle: true, erreur: u.erreur, enfants: construire(null, u.cle), agents: 0, ids: [] })),
      ...parties.map((u) => ({ cle: `env:${u.cle}`, id: null, nom: u.nom, sigle: u.sigle, type: libelleNiveau(u.niveau), etat: null, aEnvoyer: false, nouvelle: true, envoyee: true, enfants: construire(null, u.cle), agents: 0, ids: [] })),
    ];
  };
  const sousRacine = construire(p.ecole.id, null);
  const racine: Noeud = { cle: `id:${p.ecole.id}`, id: p.ecole.id, nom: p.ecole.nom, sigle: p.ecole.sigle ?? null, type: typeStructure(p.ecole.type ?? "").libelle, etat: "FONCTIONNE", aEnvoyer: false, nouvelle: false, enfants: sousRacine, agents: etat.lignes.filter((l) => !l.retire && !l.aussi).length, ids: [] };
  const tous = (n: Noeud): Noeud[] => [n, ...n.enfants.flatMap(tous)];
  // « Elle dépend de » : dans l'ordre de l'arbre, avec le nom et le sigle tels qu'on les dit ici
  // (18/12/2026) ; ni une unité barrée, ni une unité envoyée que la DGRHAS n'a pas encore créée
  const choixParents: { valeur: string; libelle: string }[] = [{ valeur: `id:${p.ecole.id}`, libelle: `${p.ecole.sigle || p.ecole.nom} (la structure visitée)` }];
  const listerParents = (n: Noeud, k: number) => {
    for (const x of n.enfants) {
      if (x.envoyee) continue;
      if (x.etat !== "NEXISTE_PAS") choixParents.push({ valeur: x.cle, libelle: `${"· ".repeat(k)}${x.sigle ? `${x.sigle} — ` : ""}${x.nom}${x.nouvelle ? " (ajoutée ici)" : ""}` });
      listerParents(x, k + 1);
    }
  };
  listerParents(racine, 1);
  const [choisie, setChoisie] = useState<string | null>(null);
  const noeudChoisi = choisie ? (tous(racine).find((n) => n.cle === choisie) ?? null) : null;
  // Téléphone : les directions d'abord, chacune se déplie (sur grand écran, tout est déplié)
  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set());
  const basculer = (cle: string) => setOuverts((o) => (o.has(cle) ? new Set([...o].filter((x) => x !== cle)) : new Set([...o, cle])));
  const toutDeplie = tous(racine).filter((n) => n.enfants.length && n !== racine).every((n) => ouverts.has(n.cle));
  const boite = (n: Noeud, sommet = false) => (
    <button
      type="button"
      onClick={() => setChoisie(n.cle)}
      className={cx(
        "w-full cursor-pointer rounded-xl border px-3 py-2 text-left shadow-sm transition active:scale-[0.98]",
        sommet ? "border-nuit bg-nuit text-white" : n.nouvelle ? "border-dashed border-or-400 bg-or-50" : n.etat === "NEXISTE_PAS" ? "border-zinc-200 bg-zinc-50" : n.etat === "FONCTIONNE" ? "border-marque-300 bg-white hover:border-marque-500" : "border-dashed border-zinc-300 bg-white hover:border-marque-400",
      )}
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className={cx("block text-[14px] leading-tight font-semibold", sommet ? "text-white" : n.etat === "NEXISTE_PAS" ? "text-zinc-400 line-through" : "text-encre")}>{n.sigle || n.nom}</span>
          {n.sigle && <span className={cx("mt-0.5 line-clamp-2 block text-[12px] leading-snug", sommet ? "text-zinc-300" : "text-zinc-500")}>{n.nom}</span>}
        </span>
        {!sommet && (n.nouvelle ? <Plus className="size-4 shrink-0 text-or-700" /> : n.etat === "FONCTIONNE" ? <CheckCircle2 className="size-4 shrink-0 text-marque-600" /> : n.etat === "NEXISTE_PAS" ? <X className="size-4 shrink-0 text-rouge-600" /> : null)}
      </span>
      <span className={cx("mt-1 flex flex-wrap items-center gap-x-2 text-[12px]", sommet ? "text-zinc-300" : "text-zinc-500")}>
        <span className="inline-flex items-center gap-1">
          <Users className="size-3.5" /> {n.agents}
        </span>
        {n.erreur ? <span className="font-medium text-rouge-700">refusée : touchez pour voir pourquoi</span> : n.aEnvoyer && <span className="font-medium text-or-700">{n.nouvelle ? "nouvelle, à envoyer" : "à envoyer"}</span>}
        {n.envoyee && <span className="font-medium text-or-700">envoyée, la DGRHAS la crée</span>}
        {!sommet && !n.nouvelle && !n.etat && <span>à confirmer</span>}
      </span>
    </button>
  );
  // Une branche en colonne, reliée par des traits (téléphone, et sous chaque direction sur grand écran)
  const colonne = (liste: Noeud[], replier: boolean): React.ReactNode => (
    <ul className="ml-3">
      {liste.map((n) => {
        const ouvert = !replier || ouverts.has(n.cle);
        return (
          <li key={n.cle} className="relative pt-2 pl-5 before:absolute before:top-0 before:left-0 before:h-8 before:w-4 before:rounded-bl-lg before:border-b-[1.5px] before:border-l-[1.5px] before:border-zinc-300 after:absolute after:top-0 after:bottom-0 after:left-0 after:border-l-[1.5px] after:border-zinc-300 last:after:hidden">
            <div className="flex items-start gap-1.5">
              <div className="min-w-0 flex-1">{boite(n)}</div>
              {replier && n.enfants.length > 0 && (
                <button type="button" onClick={() => basculer(n.cle)} aria-label={ouvert ? "Replier" : `Déplier : ${n.enfants.length} unité(s) dessous`} className="mt-1 flex h-10 shrink-0 cursor-pointer items-center gap-0.5 rounded-lg bg-white px-2 text-[13px] font-medium text-marque-700 ring-1 ring-zinc-200 active:bg-zinc-100">
                  {n.enfants.length} <ChevronDown className={cx("size-4 transition", ouvert && "rotate-180")} />
                </button>
              )}
            </div>
            {ouvert && n.enfants.length > 0 && colonne(n.enfants, replier)}
          </li>
        );
      })}
    </ul>
  );
  return (
    <Carte titre={`Organigramme (${unites.length + nouvelles.length + envoyees.length} unité${unites.length + nouvelles.length + envoyees.length > 1 ? "s" : ""})`}>
      <p className="mb-3 text-[13px] text-zinc-600">Avec le responsable : touchez chaque unité pour dire si elle existe vraiment ici, voir ses agents ou ajouter une unité dessous. N’inventez pas de niveau.</p>
      <p className="mb-3 flex items-start gap-1.5 text-[13px] text-zinc-600">
        <Smartphone className="mt-0.5 size-4 shrink-0" /> Chaque changement est gardé aussitôt sur l’appareil, même sans « Enregistrer ». Il part avec « Envoyer », ou tout seul dès qu’il y a du réseau.
      </p>
      {/* Téléphone : l'arbre en colonne, chaque branche se déplie */}
      <div className="md:hidden">
        <div className="max-w-sm">{boite(racine, true)}</div>
        {sousRacine.length > 0 && colonne(sousRacine, true)}
        {sousRacine.some((n) => n.enfants.length) && (
          <button type="button" className="mt-2 cursor-pointer text-[13px] font-medium text-marque-700" onClick={() => setOuverts(toutDeplie ? new Set() : new Set(tous(racine).filter((n) => n.enfants.length).map((n) => n.cle)))}>
            {toutDeplie ? "Tout replier" : "Tout déplier"}
          </button>
        )}
      </div>
      {/* Grand écran : l'organigramme dessiné, les directions côte à côte, leurs unités en dessous */}
      <div className="hidden overflow-x-auto pb-2 md:block">
        <div className="mx-auto flex w-max min-w-full flex-col items-center">
          <div className="w-72">{boite(racine, true)}</div>
          {sousRacine.length > 0 && (
            <>
              <div className="h-5 w-[1.5px] bg-zinc-300" />
              <ul className="organigramme-rang">
                {sousRacine.map((n) => (
                  <li key={n.cle}>
                    <div className="w-56">
                      {boite(n)}
                      {n.enfants.length > 0 && colonne(n.enfants, false)}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
      <div className="mt-3 space-y-1.5 rounded-xl bg-zinc-50 p-3 text-[12px] text-zinc-600">
        <p className="font-medium text-zinc-700">Comment lire l’organigramme</p>
        <p className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-marque-600" /> Vous avez dit qu’elle existe vraiment ici.</p>
        <p className="flex items-start gap-2"><span className="mt-0.5 inline-block size-3.5 shrink-0 rounded border border-dashed border-zinc-400" /> Pas encore vérifiée : demandez au responsable si elle existe.</p>
        <p className="flex items-start gap-2"><X className="mt-0.5 size-3.5 shrink-0 text-rouge-600" /> Vous avez dit qu’on ne la trouve pas ici.</p>
        <p className="flex items-start gap-2"><Users className="mt-0.5 size-3.5 shrink-0" /> Le nombre d’agents de l’unité, en comptant ceux des unités en dessous.</p>
      </div>
      <div className="mt-3">
        <Bouton onClick={() => ouvrirAjout()}>
          <Plus /> Ajouter une unité qui manque
        </Bouton>
      </div>
      {noeudChoisi && (
        <FeuilleBas titre={noeudChoisi.sigle || noeudChoisi.nom} fermer={() => setChoisie(null)}>
          <div className="space-y-3 text-[14px]">
            <p className="text-zinc-600">
              {noeudChoisi.sigle && <><strong className="text-encre">{noeudChoisi.nom}</strong><br /></>}
              {noeudChoisi.type} · {noeudChoisi.agents} agent{noeudChoisi.agents > 1 ? "s" : ""}{noeudChoisi.enfants.length ? ` · ${noeudChoisi.enfants.length} unité(s) dessous` : ""}
            </p>
            {noeudChoisi.erreur && <Alerte>{noeudChoisi.erreur}</Alerte>}
            {noeudChoisi.envoyee && <p className="rounded-xl bg-or-50 p-3 text-[13px] text-or-800">Envoyée : la DGRHAS la crée au contrôle. Ensuite vous pourrez la renommer ou la déplacer.</p>}
            {noeudChoisi !== racine && !noeudChoisi.nouvelle && noeudChoisi.id !== null && (
              <div className="grid grid-cols-2 gap-2">
                {/* (la coche dit laquelle des deux réponses est donnée, 19/12/2026) */}
                {(["FONCTIONNE", "NEXISTE_PAS"] as const).map((x) => {
                  const active = noeudChoisi.etat === x;
                  return (
                    <button
                      key={x}
                      type="button"
                      aria-pressed={active}
                      className={cx("flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[15px] font-semibold ring-1", !active ? "bg-white ring-zinc-200" : x === "FONCTIONNE" ? "bg-emerald-600 text-white ring-emerald-600" : "bg-rouge-600 text-white ring-rouge-600")}
                      onClick={() => marquer({ id: noeudChoisi.id!, nom: noeudChoisi.sigle || noeudChoisi.nom }, x)}
                    >
                      {active && <CheckCircle2 className="size-5 shrink-0" />}
                      {x === "FONCTIONNE" ? "Existe ici" : "N’existe pas ici"}
                    </button>
                  );
                })}
                {noeudChoisi.etat === "NEXISTE_PAS" && (
                  <p className="col-span-2 rounded-xl bg-rouge-50 p-3 text-[13px] text-rouge-700">
                    Barrée ici. Après l’envoi, la DGRHAS la retire de l’organigramme au contrôle, quand plus aucun agent ni aucune unité n’y est rattaché.
                  </p>
                )}
                {vues[noeudChoisi.id!] && (
                  <button type="button" className="col-span-2 min-h-9 cursor-pointer text-[13px] text-zinc-600 underline" onClick={() => (repondre(noeudChoisi.id!, null), setChoisie(null), setNote({ texte: `${noeudChoisi.sigle || noeudChoisi.nom} : réponse annulée.`, barree: false }))}>
                    Annuler ma réponse
                  </button>
                )}
              </div>
            )}
            <div className="grid gap-2">
              {voirAgents && noeudChoisi.agents > 0 && (
                <Bouton variante="principal" onClick={() => (setChoisie(null), voirAgents(noeudChoisi.sigle || noeudChoisi.nom, noeudChoisi === racine ? null : noeudChoisi.ids))}>
                  <Users /> {noeudChoisi === racine ? `Voir les ${noeudChoisi.agents} agents de toute la structure` : noeudChoisi.agents === 1 ? "Voir son agent" : `Voir ses ${noeudChoisi.agents} agents`}
                </Bouton>
              )}
              {noeudChoisi !== racine && !noeudChoisi.envoyee && (() => {
                // (sa place parmi les unités du même niveau)
                const freres = tous(racine).find((x) => x.enfants.some((y) => y.cle === noeudChoisi.cle))?.enfants.filter((y) => !y.envoyee && y.nouvelle === noeudChoisi.nouvelle) ?? [];
                const i = freres.findIndex((y) => y.cle === noeudChoisi.cle);
                if (freres.length < 2) return null;
                return (
                  <div>
                    <p className="mb-1.5 text-[13px] text-zinc-600">Sa place dans l’organigramme : {i + 1}{i ? "e" : "re"} sur {freres.length}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <Bouton disabled={i === 0} onClick={() => deplacer(noeudChoisi.cle, -1)}>
                        <ArrowUp /> Monter
                      </Bouton>
                      <Bouton disabled={i === freres.length - 1} onClick={() => deplacer(noeudChoisi.cle, 1)}>
                        <ArrowDown /> Descendre
                      </Bouton>
                    </div>
                  </div>
                );
              })()}
              {noeudChoisi.etat !== "NEXISTE_PAS" && !noeudChoisi.envoyee && (
                <Bouton onClick={() => (setChoisie(null), ouvrirAjout(noeudChoisi.cle))}>
                  <Plus /> Ajouter une unité dessous
                </Bouton>
              )}
              {noeudChoisi !== racine && noeudChoisi.etat !== "NEXISTE_PAS" && !noeudChoisi.envoyee && (
                <Bouton onClick={() => (setChoisie(null), setErreurNom(null), setRenommer({ cle: noeudChoisi.cle, nom: noeudChoisi.nom, sigle: noeudChoisi.sigle ?? "" }))}>
                  <PenLine /> Renommer ou changer le sigle
                </Bouton>
              )}
              {noeudChoisi.nouvelle && !noeudChoisi.envoyee && (
                <Bouton variante="danger" onClick={() => (setChoisie(null), retirer(noeudChoisi.cle.slice(4)))}>
                  <X /> Retirer (pas encore envoyée)
                </Bouton>
              )}
            </div>
          </div>
        </FeuilleBas>
      )}
      {note &&
        createPortal(
          <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center">
            <div className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl bg-nuit px-4 py-3 text-[15px] text-white shadow-xl">
              {note.barree ? <X className="size-5 shrink-0 text-rouge-300" /> : <CheckCircle2 className="size-5 shrink-0 text-marque-300" />}
              <span className="min-w-0 flex-1">{note.texte}</span>
              {note.annuler && (
                <button type="button" onClick={note.annuler} className="min-h-9 shrink-0 cursor-pointer px-1 font-semibold underline">
                  Annuler
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
      <Modale titre="Renommer l’unité" ouverte={!!renommer} fermer={() => setRenommer(null)}>
        <div className="space-y-4 text-[14px]">
          <label className="block text-[13px] font-medium text-zinc-700">
            Son nom, tel qu’on le dit sur place
            <Saisie autoFocus className="mt-1 h-12 w-full text-[16px]" value={renommer?.nom ?? ""} onChange={(e) => setRenommer((r) => (r ? { ...r, nom: e.target.value } : r))} />
          </label>
          <label className="block text-[13px] font-medium text-zinc-700">
            Son sigle (laissez vide s’il n’en a pas)
            <Saisie className="mt-1 h-12 w-full text-[16px] uppercase" value={renommer?.sigle ?? ""} onChange={(e) => setRenommer((r) => (r ? { ...r, sigle: e.target.value.toUpperCase() } : r))} placeholder="Ex. : SAF" />
          </label>
          <p className="text-[13px] text-zinc-500">Le nouveau nom et le sigle valent dès l’envoi ; les anciens restent connus pour la recherche.</p>
          {erreurNom && <Alerte>{erreurNom}</Alerte>}
          <div className="grid grid-cols-2 gap-2">
            <Bouton onClick={() => setRenommer(null)}>Annuler</Bouton>
            <Bouton variante="principal" onClick={validerNom}>
              <CheckCircle2 /> Renommer
            </Bouton>
          </div>
        </div>
      </Modale>
      <Modale titre="Ajouter une unité" ouverte={ajout} fermer={() => setAjout(false)}>
        <div className="space-y-4 text-[14px]">
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-zinc-700">1. C’est :</div>
            <div className="grid grid-cols-2 gap-2">
              {niveauxPossibles.map((n) => (
                <button key={n.code} type="button" className={cx("h-12 cursor-pointer rounded-xl text-[15px] font-medium ring-1", niveau === n.code ? "bg-marque-600 text-white ring-marque-600" : "bg-white ring-zinc-200")} onClick={() => setNiveau(n.code)}>
                  {n.libelle}
                </button>
              ))}
            </div>
          </div>
          <label className="block text-[13px] font-medium text-zinc-700">
            2. Son nom, tel qu’on le dit sur place
            <Saisie autoFocus className="mt-1 h-12 w-full text-[16px]" value={nom} onChange={(e) => setNom(e.target.value)} placeholder={niveau === "DIRECTION" ? "Ex. : Direction des examens" : niveau === "BUREAU" ? "Ex. : Bureau du courrier" : niveau === "SECRETARIAT" ? "Ex. : Secrétariat du directeur" : "Ex. : Service de la solde"} />
          </label>
          <label className="block text-[13px] font-medium text-zinc-700">
            3. Son sigle (laissez vide s’il n’en a pas)
            <Saisie className="mt-1 h-12 w-full text-[16px] uppercase" value={sigleAjout} onChange={(e) => setSigleAjout(e.target.value.toUpperCase())} placeholder={niveau === "DIRECTION" ? "Ex. : DEC" : niveau === "BUREAU" ? "Ex. : BC" : "Ex. : SS"} />
          </label>
          <label className="block text-[13px] font-medium text-zinc-700">
            4. Elle dépend de
            <Liste className="mt-1 h-12 w-full text-[15px]" value={parent} onChange={(e) => setParent(e.target.value)} options={choixParents} />
          </label>
          <p className="text-[12px] text-zinc-500">Elle part au contrôle : la DGRHAS la crée. En attendant, recensez ses agents dans l’unité au-dessus et cochez « Unité à vérifier ».</p>
          {/* (juste au-dessus des boutons : en haut de la fenêtre, le motif du refus ne se voyait pas, 19/12/2026) */}
          {erreur && <Alerte>{erreur}</Alerte>}
          <div className="grid grid-cols-2 gap-2">
            <Bouton onClick={() => setAjout(false)}>Annuler</Bouton>
            <Bouton variante="principal" onClick={ajouter}>
              <Plus /> Ajouter
            </Bouton>
          </div>
        </div>
      </Modale>
    </Carte>
  );
}

/** Le quartier et l'adresse de la structure (DG, 14/12/2026) : notés sur place, envoyés avec le reste. */
function AdresseStructure({ etat, setEtat }: { etat: Etat; setEtat: (f: (e: Etat) => Etat) => void }) {
  const e = etat.paquet.ecole;
  // Ce que dit la base (avant la saisie d'ici) : y revenir, c'est ne plus rien avoir à envoyer
  const base = etat.adresse?.avant ?? { quartier: e.quartier ?? "", adresse: e.adresse ?? "" };
  const [quartier, setQuartier] = useState(etat.adresse?.quartier ?? e.quartier ?? "");
  const [adresse, setAdresse] = useState(etat.adresse?.adresse ?? e.adresse ?? "");
  const change = quartier.trim() !== (e.quartier ?? "") || adresse.trim() !== (e.adresse ?? "");
  // Gardés sur l'appareil à chaque frappe (17/12/2026) : sur téléphone, « Enregistrer » en bas de
  // l'écran fermait sans les garder, et la saisie était perdue
  useEffect(() => {
    if (!change) return;
    setEtat((x) => ({
      ...x,
      adresse: quartier.trim() === base.quartier && adresse.trim() === base.adresse ? undefined : { quartier: quartier.trim(), adresse: adresse.trim(), avant: base },
      paquet: { ...x.paquet, ecole: { ...x.paquet.ecole, quartier: quartier.trim() || null, adresse: adresse.trim() || null } },
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quartier, adresse]);
  return (
    <Carte titre="Quartier et adresse">
      <div className="grid gap-2 sm:grid-cols-[1fr_2fr]">
        <label className="block text-[12px] font-medium text-zinc-600">
          Quartier ou village
          <Saisie className="mt-1 h-11 w-full text-[15px]" value={quartier} onChange={(x) => setQuartier(x.target.value)} placeholder="ex. Moukondo" />
        </label>
        <label className="block text-[12px] font-medium text-zinc-600">
          Adresse (rue, numéro, repère)
          <Saisie className="mt-1 h-11 w-full text-[15px]" value={adresse} onChange={(x) => setAdresse(x.target.value)} placeholder="ex. 12 rue Mbochi, face au marché" />
        </label>
      </div>
      {etat.adresse && <p className="mt-2 text-[12px] text-or-700">Gardée sur l’appareil : elle partira avec « Envoyer ».</p>}
    </Carte>
  );
}

function TravailEcole({ id, enLigne, retour }: { id: number; enLigne: boolean; retour: () => void }) {
  const [etat, setEtatBrut] = useState<Etat | null>(() => lire<Etat>(`ecole:${id}`));
  // L'école à l'écran n'est pas touchée par la synchronisation ; en la quittant, on synchronise
  useEffect(() => {
    ecoleOuverte = id;
    window.scrollTo({ top: 0 });
    relireOuverte = () => setEtatBrut(lire<Etat>(`ecole:${id}`));
    return () => {
      ecoleOuverte = null;
      relireOuverte = null;
      window.dispatchEvent(new Event(SYNCHRO_DEMANDEE));
    };
  }, [id]);
  const setEtat = useCallback(
    (f: (e: Etat) => Etat) => {
      changerEtat(id, f, true);
      // (l'écran suit toujours ce qui est gardé)
      setEtatBrut(lire<Etat>(`ecole:${id}`));
      compterEnAttente();
    },
    [id],
  );
  // Les étapes (DG, 14/12/2026) : ① la structure, ② le personnel, ③ l'emploi du temps (collège, lycée) ;
  // une structure où l'équipe a déjà vu des agents s'ouvre sur le personnel
  // (sur téléphone : la liste des gens d'abord, DG 15/12/2026)
  const telephone = typeof window !== "undefined" && window.innerWidth < 640;
  const [onglet, setOnglet] = useState<"ecole" | "personnel" | "edt">(() => (telephone || lire<Etat>(`ecole:${id}`)?.lignes.some(vu) ? "personnel" : "ecole"));
  const [actions, setActions] = useState(false);
  // Sortir d'une structure se demande (17/12/2026) : le retour de l'écran comme celui du téléphone
  const [sortir, setSortir] = useState(false);
  useRetourTelephone(true, () => setSortir(true), true);
  // Téléphone : la partie de la structure ouverte en plein écran (null : le menu)
  const [section, setSection] = useState<"etat" | "organigramme" | "batiments" | "salles" | "classes" | "horaires" | "adresse" | "position" | null>(null);
  const [vue, setVue] = useState<"grille" | "fiche">(() => (typeof window !== "undefined" && window.innerWidth < 768 ? "fiche" : "grille"));
  const [manques, setManques] = useState(true);
  const [nonVusSeulement, setNonVusSeulement] = useState(false);
  // Téléphone : en descendant dans la liste, l'en-tête se réduit au nom sur une ligne (18/12/2026)
  const [replie, setReplie] = useState(false);
  useEffect(() => {
    // Deux seuils écartés (18/12/2026) : en se réduisant, l'en-tête fait remonter la page de quelques
    // dizaines de pixels ; avec un seul seuil il repassait dessous, se rouvrait, et tremblait sans fin.
    // On réduit au-delà de 120 px, on rouvre seulement tout en haut ; une page trop courte ne réduit pas.
    const voir = () =>
      setReplie((r) => {
        const y = window.scrollY;
        const marge = document.documentElement.scrollHeight - window.innerHeight;
        if (r) return y > 8;
        return y > 120 && marge > 240;
      });
    voir();
    window.addEventListener("scroll", voir, { passive: true });
    return () => window.removeEventListener("scroll", voir);
  }, []);
  const [fin, setFin] = useState(false);
  // Terminer l'école l'envoie aussitôt (avec le réseau), une fois l'état mis à jour
  const [envoyerApres, setEnvoyerApres] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  // (« fiches » : il ne parle que de fiches en rouge, il s'efface quand il n'y en a plus)
  const [message, setMessage] = useState<{ ton: "vert" | "rouge" | "jaune"; texte: string; fiches?: boolean } | null>(null);
  // « Retirer des agents » : null = pas en cours ; sinon les lignes cochées
  const [aRetirer, setARetirer] = useState<Set<string> | null>(null);
  // La recherche au-dessus de la liste (ici, puis partout sur l'appareil) et l'unité choisie dans l'organigramme
  const [q, setQ] = useState("");
  const [filtreUnite, setFiltreUnite] = useState<{ nom: string; ids: number[] } | null>(null);
  // « Envoyé » s'efface seul (le bandeau reste court) ; un refus ou une erreur reste jusqu'au prochain envoi
  useEffect(() => {
    if (message?.ton !== "vert") return;
    const t = setTimeout(() => setMessage(null), 10_000);
    return () => clearTimeout(t);
  }, [message]);

  // L'école ouverte suit ce que les autres envoient (28/12/2026 : un deuxième téléphone redemandait des papiers
  // déjà reçus) : à l'ouverture, au retour sur l'écran, avec « Actualiser », et toutes les 2 minutes et demie
  // (jamais plus souvent : l'outil de détection prendrait un écran ouvert pour un programme sans pause)
  const [lueLe, setLueLe] = useState<number | null>(null);
  const [lecture, setLecture] = useState(false);
  const derniereLecture = useRef(0);
  const plusRien = useRef(false);
  const actualiser = useCallback(
    async (demandee: boolean) => {
      if (!demandee && (plusRien.current || !navigator.onLine || document.visibilityState !== "visible" || Date.now() - derniereLecture.current < 140_000)) return;
      derniereLecture.current = Date.now();
      setLecture(true);
      try {
        const r = (await reprendreEcole(id)) ?? (await reprendreEcole(id));
        if (!r) return;
        // (un serveur d'avant ne donne pas d'empreinte : il renverrait l'école entière à chaque fois)
        plusRien.current = lire<Etat>(`ecole:${id}`)?.paquet.empreinte === undefined;
        setLueLe(Date.now());
        const dit = direApport(r);
        if (demandee) setMessage({ ton: "vert", texte: dit ?? "Tout est à jour : les autres n’ont rien envoyé de nouveau ici." });
        else if (dit) setMessage((m) => m ?? { ton: "vert", texte: dit });
      } catch (e) {
        // (sans accès, structure fermée au bureau : on ne redemande plus tout seul ; la raison se dit)
        const statut = e instanceof ErreurApi ? e.statut : 0;
        plusRien.current = [400, 401, 403, 404].includes(statut);
        if (demandee || statut === 400) setMessage({ ton: "jaune", texte: (e as Error).message });
      } finally {
        setLecture(false);
      }
    },
    [id],
  );
  useEffect(() => {
    touchees.clear();
    const passer = () => void actualiser(false);
    const debut = setTimeout(passer, 0);
    const t = setInterval(passer, 150_000);
    const rouverte = () => {
      plusRien.current = false;
      derniereLecture.current = 0;
      passer();
    };
    document.addEventListener("visibilitychange", passer);
    window.addEventListener("online", passer);
    window.addEventListener(SESSION_ROUVERTE, rouverte);
    return () => {
      clearTimeout(debut);
      clearInterval(t);
      document.removeEventListener("visibilitychange", passer);
      window.removeEventListener("online", passer);
      window.removeEventListener(SESSION_ROUVERTE, rouverte);
    };
  }, [actualiser]);

  // « Terminer et envoyer » : l'envoi part une fois l'école marquée terminée (état à jour)
  const envoyerDernier = useRef<() => Promise<void>>(async () => undefined);
  // Oublié de toucher « Envoyer » : l'école ouverte part toute seule toutes les 2 minutes
  const envoiAuto = useRef<() => void>(() => undefined);
  // L’état de la structure juste après un envoi refusé (pas renvoyé tout seul tant qu’il n’a pas changé)
  const refuseTel = useRef<Etat | null>(null);
  useEffect(() => {
    const t = setInterval(() => envoiAuto.current(), 2 * 60_000);
    // Reconnecté (compte débloqué, session expirée) : le message rouge tombe et l'envoi repart seul
    const rouverte = () => {
      setMessage((m) => (m?.ton === "rouge" ? null : m));
      setTimeout(() => envoiAuto.current(), 300);
    };
    window.addEventListener(SESSION_ROUVERTE, rouverte);
    // Le réseau revient : l'envoi part quelques secondes après, sans attendre les 2 minutes (21/12/2026)
    let attente: ReturnType<typeof setTimeout> | undefined;
    const revenu = () => {
      clearTimeout(attente);
      attente = setTimeout(() => envoiAuto.current(), 3000);
    };
    window.addEventListener("online", revenu);
    return () => {
      clearInterval(t);
      clearTimeout(attente);
      window.removeEventListener(SESSION_ROUVERTE, rouverte);
      window.removeEventListener("online", revenu);
    };
  }, []);
  useEffect(() => {
    if (!envoyerApres) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnvoyerApres(false);
    void envoyerDernier.current();
  }, [envoyerApres]);
  // École téléchargée avant l'ajout d'une colonne (« Autres diplômes », 25/11/2026) : à l'ouverture,
  // avec le réseau et rien en attente, elle est reprise de la base avec les colonnes du moment
  const colonnesVues = useRef(false);
  useEffect(() => {
    // (rien à perdre : ni ce qui attend l’envoi, ni un agent commencé)
    const libre = (e: Etat | null) => !!e && !enAttenteEcole(e) && !aGarder(e).length;
    if (colonnesVues.current || !navigator.onLine || !libre(etat)) return;
    colonnesVues.current = true;
    const ici = etat!.paquet.colonnes.map((c) => c.code).join("|");
    void api
      .get<{ colonnes: Colonne[] }>("/recensement/terrain/colonnes")
      .then(async (c) => {
        if (c.colonnes.map((x) => x.code).join("|") === ici) return;
        const n = await api.get<Paquet>(`/recensement/terrain/ecole/${id}`);
        // (une saisie a commencé pendant la réponse : l’école reste comme elle est)
        if (!libre(lire<Etat>(`ecole:${id}`))) return;
        setEtat((e) => ({ paquet: n, lignes: n.agents.map((a) => nouvelleLigne(n, a)), positions: { batiments: {} }, ici: e.ici }));
      })
      .catch(() => undefined);
  }, [id, etat, setEtat]);

  if (!etat) return <Alerte>Cette école n’est plus sur l’appareil.</Alerte>;
  const p = etat.paquet;
  // Une école (classes, emploi du temps) ou une autre structure : inspection, DDEPPSA, service…
  const estEcole = (p.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT";
  const laStructure = estEcole ? "cette école" : "cette structure";
  // ③ L'emploi du temps des enseignants : collèges et lycées (un enseignant par matière)
  const etapeEdt = estEcole && !!p.edt?.parMatiere;
  const enAttente = aEnvoyer(etat);
  const positionsEnAttente = nombreEnAttente(etat) - enAttente.length;
  const rouges = etat.lignes.filter(enRouge).length;
  // Les agents de l'école (pas ceux qui viennent seulement « aussi ») : combien ont été vus
  const agentsEcole = etat.lignes.filter((l) => !l.aussi);
  const nVus = agentsEcole.filter(vu).length;
  const terminee = ecoleTerminee(etat);
  // (la ligne d'un agent qu'on ajoute reste en haut ; les agents retirés sont à part, en bas de l'écran)
  const uniteDe = new Map(p.agents.map((a) => [a.id, a.uniteId ?? null]));
  const listeFiltree = (nonVusSeulement ? etat.lignes.filter((l) => l.brouillon || (!vu(l) && !l.nouveau)) : etat.lignes).filter((l) => !l.retire && (!filtreUnite || l.brouillon || (l.agentId !== null && dispoDe(l) === null && filtreUnite.ids.includes(l.bureau ?? l.bureauEnvoye ?? uniteDe.get(l.agentId) ?? -1))));
  // Recherche très tolérante (fautes, sons, mots dans le désordre) ; la ligne qu'on ajoute reste visible
  const cherche = q.trim().length >= 2;
  const listeVue = cherche ? [...listeFiltree.filter((l) => l.brouillon), ...chercher(q, listeFiltree.filter((l) => !l.brouillon).map(ligneCherchable), 500, false, 0.5).map((x) => x.item)] : listeFiltree;
  const voirAgents = (nom: string, ids: number[] | null) => {
    setFiltreUnite(ids ? { nom, ids } : null);
    setQ("");
    setSection(null);
    setOnglet("personnel");
    window.scrollTo({ top: 0 });
  };
  const retires = etat.lignes.filter((l) => l.retire);
  // « Ajouter un agent » : une ligne vide en haut de la liste, le nom tout de suite sous les doigts
  const ajouter = () => {
    setARetirer(null);
    setNonVusSeulement(false);
    // (une ligne déjà commencée se rouvre : avec une nouvelle clé, la liste du téléphone l'ouvre ;
    // avant, « Ajouter un agent » ne faisait plus rien, 19/12/2026)
    setEtat((e) => ({ ...e, lignes: e.lignes.some((l) => l.brouillon) ? e.lignes.map((l) => (l.brouillon ? { ...l, cle: ligneVide(e.paquet).cle } : l)) : [ligneVide(e.paquet), ...e.lignes] }));
    setTimeout(() => document.querySelector<HTMLElement>("[data-brouillon] input, [data-brouillon] textarea")?.focus(), 80);
  };

  // Le chef de la structure n'a pas de fiche (18/12/2026) : on ouvre une fiche d'agent à son nom
  const creerFicheDe = (nom: string) => {
    setARetirer(null);
    setNonVusSeulement(false);
    setQ("");
    setOnglet("personnel");
    setEtat((e) => {
      const avecNom = (l: Ligne): Ligne => ({ ...l, cle: ligneVide(e.paquet).cle, valeurs: { ...l.valeurs, NOMS_PRENOMS: nom } });
      return e.lignes.some((l) => l.brouillon) ? { ...e, lignes: e.lignes.map((l) => (l.brouillon ? avecNom(l) : l)) } : { ...e, lignes: [avecNom(ligneVide(e.paquet)), ...e.lignes] };
    });
    window.scrollTo({ top: 0 });
  };

  const envoyer = async () => {
    setEnvoi(true);
    setMessage(null);
    const b = await envoyerStructure(id);
    setEnvoi(false);
    compterEnAttente();
    refuseTel.current = b.erreurs.length && !b.coupure ? lire<Etat>(`ecole:${id}`) : null;
    if (b.coupure) return setMessage({ ton: "rouge", texte: `${(b.coupure as Error).message} — rien n’est perdu : ce qui n’est pas parti reste sur l’appareil, réessayez plus tard.` });
    const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
    // Ce qui est parti, dit simplement (les photos à part : ce ne sont pas des informations sur l'école)
    const recu = [
      b.agents ? pluriel(b.agents, "agent", "agents") : "",
      b.photos ? pluriel(b.photos, "photo ou document", "photos ou documents") : "",
      b.infos ? `${pluriel(b.infos, "information", "informations")} sur ${estEcole ? "l’école" : "la structure"}` : "",
    ].filter(Boolean);
    // Ce qui vaut tout de suite (le contrôle peut annuler) et ce qui attend la décision de la DGRHAS
    const attend = [
      b.correction ? `la correction ${estEcole ? "de l’école" : "de la structure"}` : "",
      b.unitesACreer ? pluriel(b.unitesACreer, "unité à créer", "unités à créer") : "",
      b.unitesARetirer ? pluriel(b.unitesARetirer, "unité à retirer", "unités à retirer") : "",
      b.aVerifier ? pluriel(b.aVerifier, "agent à vérifier", "agents à vérifier") : "",
      b.deces ? pluriel(b.deces, "décès", "décès") : "",
      b.memes ? pluriel(b.memes, "fiche à fusionner", "fiches à fusionner") : "",
    ].filter(Boolean);
    const constat = b.correction || b.autreConstat ? 1 : 0;
    const direct = b.agents - b.enAttenteSeulement > 0 || b.photos > 0 || b.infos - constat - b.unitesACreer - b.unitesARetirer > 0 || b.autreConstat || b.organigrammeDirect;
    // (la même raison vaut souvent pour deux cases, le nom et la date de naissance : dite une fois)
    const raisons = [...new Set(b.erreurs)].map((x) => x.replace(/\.$/, ""));
    const suite = [direct ? `${attend.length ? "Le reste est" : "C’est"} déjà dans la base ; la DGRHAS contrôle ensuite et peut annuler.` : "", attend.length ? `Attend la décision de la DGRHAS (rien ne change avant) : ${attend.join(", ")}.` : ""].filter(Boolean).join(" ");
    setMessage(
      b.erreurs.length
        ? { ton: "jaune", texte: `${recu.length ? `Envoyé : ${recu.join(", ")}. ` : ""}${b.cases && b.cases === b.erreurs.length ? `${pluriel(b.cases, "case reste", "cases restent")} à corriger (en rouge), tout le reste est parti` : `${b.erreurs.length} à corriger${b.lignesRouges || b.cases ? " (en rouge)" : ""}`} : ${raisons.slice(0, 3).join(" ; ")}${raisons.length > 3 ? "…" : "."}`, fiches: b.cases + b.lignesRouges === b.erreurs.length }
        : { ton: "vert", texte: `Envoyé : ${recu.join(", ") || "rien de nouveau"}.${suite ? ` ${suite}` : ""}` },
    );
  };

  // (la dernière version d'« envoyer », pour l'envoi demandé par « Terminer et envoyer », et
  // pour l'envoi automatique : seulement s'il y a quelque chose à envoyer et pas d'envoi en cours)
  // eslint-disable-next-line react-hooks/refs
  envoyerDernier.current = envoyer;
  // eslint-disable-next-line react-hooks/refs
  envoiAuto.current = () => {
    // (refusé, et rien de changé depuis : le renvoyer toutes les 2 minutes n’y changerait rien)
    if (navigator.onLine && !envoi && (enAttente.length || positionsEnAttente) && refuseTel.current !== etat) void envoyer();
  };

  const recharger = async () => {
    if ((enAttenteEcole(etat) || aGarder(etat).length > 0) && !confirm("Des saisies ne sont pas envoyées (lignes, photos, adresse, emploi du temps…) : elles seront perdues si vous rechargez. Continuer ?")) return;
    try {
      const n = await api.get<Paquet>(`/recensement/terrain/ecole/${id}`);
      setEtat((e) => ({ paquet: n, lignes: n.agents.map((a) => nouvelleLigne(n, a)), positions: { batiments: {} }, ici: e.ici }));
      setMessage({ ton: "vert", texte: "École rechargée depuis la base." });
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    }
  };

  // Position : envoyée tout de suite avec le réseau, gardée sur l'appareil sinon
  const enregistrerPosition = (batiment: number | null) => async (pos: { latitude: number | null; longitude: number | null; precision?: number | null }) => {
    const v: Position = { latitude: pos.latitude, longitude: pos.longitude, precisionGps: pos.precision ?? null, localiseLe: new Date().toISOString() };
    const local = () =>
      setEtat((e) => ({
        ...e,
        paquet: batiment ? { ...e.paquet, batiments: e.paquet.batiments.map((b) => (b.id === batiment ? { ...b, ...v } : b)) } : { ...e.paquet, ecole: { ...e.paquet.ecole, ...v } },
        positions: batiment ? { ...e.positions, batiments: { ...e.positions.batiments, [batiment]: v } } : { ...e.positions, ecole: v },
      }));
    if (!navigator.onLine) {
      local();
      setMessage({ ton: "jaune", texte: "Position gardée sur l’appareil : elle partira avec « Envoyer »." });
      return;
    }
    try {
      await api.put(batiment ? `/etablissements/${p.ecole.id}/batiments/${batiment}/localisation` : `/etablissements/${p.ecole.id}/localisation`, pos);
    } catch (e) {
      // Réseau annoncé mais qui ne passe pas (signal faible, Wi-Fi sans Internet) : gardée, pas perdue
      if (!(e instanceof ErreurApi) || (e.statut !== 0 && e.statut < 500)) throw e;
      local();
      setMessage({ ton: "jaune", texte: "Le réseau ne passe pas : position gardée sur l’appareil, elle partira avec « Envoyer »." });
      return;
    }
    setEtat((e) => ({ ...e, paquet: batiment ? { ...e.paquet, batiments: e.paquet.batiments.map((b) => (b.id === batiment ? { ...b, ...v } : b)) } : { ...e.paquet, ecole: { ...e.paquet.ecole, ...v } } }));
    setMessage({ ton: "vert", texte: "Position enregistrée." });
  };

  return (
    <div className="space-y-3">
      <div className={cx("sticky top-[var(--barre-haut,0px)] z-10 -mx-1 space-y-1 rounded-b-2xl bg-white/95 px-1 pt-1 shadow-sm backdrop-blur sm:space-y-2 sm:pb-2", replie ? "pb-1" : "pb-1.5")}>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Bouton variante="discret" onClick={() => setSortir(true)} aria-label="Retour à la liste" title="Revenir à la liste des écoles et structures">
            <ArrowLeft /> <span className="hidden sm:inline">Liste</span>
          </Bouton>
          <div className="min-w-0 flex-1">
            {/* Téléphone : deux lignes au plus, une seule quand on descend dans la liste */}
            <div className={cx("text-[14.5px] leading-tight font-semibold text-encre sm:truncate sm:text-[17px] sm:leading-snug", replie ? "truncate" : "line-clamp-2")} title={p.ecole.nom}>
              {p.ecole.nom}
            </div>
            <div className="hidden truncate text-[12px] text-zinc-500 sm:block">
              {[estEcole ? null : typeStructure(p.ecole.type ?? "").libelle, p.ecole.inspection, p.ecole.localite, `${p.ecole.posteResponsable} : ${p.ecole.responsable ?? "poste vacant"}`].filter(Boolean).join(" · ")}
            </div>
            {/* Téléphone : l'inspection (ou la structure au-dessus) toujours visible, touchée = la vérifier (17/12/2026) */}
            {!replie && (
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 sm:hidden">
            {/* (vus, sur la même ligne que le rattachement : une ligne de moins) */}
            {onglet === "personnel" && (
              <span className={cx("shrink-0 rounded-full px-1.5 py-px text-[11.5px] font-medium", nVus === agentsEcole.length ? "bg-marque-50 text-marque-700" : "bg-or-50 text-or-800")}>
                Vus {nVus}/{agentsEcole.length}
              </span>
            )}
            {(estEcole || p.ecole.inspection) && (
            <button type="button" className="block min-w-0 cursor-pointer truncate text-left text-[11.5px] text-zinc-500" onClick={() => (setOnglet("ecole"), setSection("etat"))}>
              {estEcole ? "Inspection" : "Rattachée à"} : <span className={cx("font-medium", etat.constatEcole?.correction?.inspectionId || etat.constatEcole?.correction?.inspectionNouvelle ? "text-or-700" : "text-zinc-700")}>{etat.constatEcole?.correction?.inspectionNouvelle ?? (etat.constatEcole?.correction?.inspectionId ? ((lire<EcoleListe[]>("ecoles") ?? []).find((x) => x.id === etat.constatEcole?.correction?.inspectionId)?.nom ?? "changée") : p.ecole.inspection) ?? "non notée"}</span>
              {estEcole && <span className="text-marque-700"> · vérifier</span>}
            </button>
            )}
            </div>
            )}
          </div>
          {/* (sur téléphone : seulement quand il n'y a pas de réseau) */}
          <span className={cx(enLigne && "hidden sm:inline-flex")}>
            <Reseau enLigne={enLigne} />
          </span>
          {/* Ce que les autres ont envoyé (28/12/2026) : la flèche tourne pendant la lecture */}
          <button
            type="button"
            disabled={lecture}
            onClick={() => (enLigne ? void actualiser(true) : setMessage({ ton: "jaune", texte: "Pas de réseau : ce que les autres ont envoyé se verra quand il reviendra." }))}
            aria-label="Actualiser : voir ce que les autres ont envoyé"
            title={`Actualiser : voir ce que les autres ont envoyé${lueLe ? ` (à jour à ${heureDe(lueLe)})` : ""}`}
            className={cx("flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-marque-700 hover:bg-marque-50 active:bg-marque-100 disabled:cursor-wait", !enLigne && "opacity-50")}
          >
            <RefreshCw className={cx("size-5", lecture && "animate-spin")} />
          </button>
          {/* (sans réseau, le bouton répond quand même : il dit que rien n'est perdu, 21/12/2026) */}
          <Bouton
            variante="principal"
            chargement={envoi}
            disabled={!enAttente.length && !positionsEnAttente}
            onClick={enLigne ? envoyer : () => setMessage({ ton: "jaune", texte: "Pas de réseau : rien n’est perdu, tout est gardé sur l’appareil. L’envoi partira tout seul quand le réseau reviendra." })}
            className={cx(!enLigne && "opacity-60")}
            title={enLigne ? "Envoyer ce qui a été complété" : "Envoi possible au retour de la connexion"}
          >
            <Send /> <span className="hidden sm:inline">Envoyer</span>
            {enAttente.length + positionsEnAttente ? ` ${enAttente.length + positionsEnAttente}` : ""}
          </Bouton>
        </div>
        {/* Sur téléphone : une petite ligne (vus, ou l'onglet ouvert), cachée quand on descend */}
        {!replie && onglet !== "personnel" && (
          <div className="px-1 text-[12px] text-zinc-500 sm:hidden">{onglet === "ecole" ? (estEcole ? "L’école" : "La structure") : onglet === "edt" ? "Emploi du temps" : ""}</div>
        )}
        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          <Segments
            valeur={onglet}
            changer={setOnglet}
            options={[
              { valeur: "ecole", libelle: estEcole ? <><span className="sm:hidden">1. L’école</span><span className="hidden sm:inline">1. L’école : bâtiments, salles, classes, horaires</span></> : <><span className="sm:hidden">1. La structure</span><span className="hidden sm:inline">1. La structure : organigramme, horaires, adresse</span></> },
              { valeur: "personnel", libelle: `2. Personnel (${etat.lignes.length})` },
              ...(etapeEdt ? [{ valeur: "edt" as const, libelle: <><span className="sm:hidden">3. Heures</span><span className="hidden sm:inline">3. Emploi du temps des enseignants</span></> }] : []),
            ]}
          />
          {onglet === "personnel" && (
            <>
              <button
                type="button"
                onClick={() => setNonVusSeulement((v) => !v)}
                title="Un agent est « vu » quand vous avez choisi ce que vous constatez (présent, absent…). Touchez pour ne montrer que ceux qui restent."
                className={cx(
                  "cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium ring-1",
                  nonVusSeulement ? "bg-or-400 text-zinc-900 ring-or-400" : nVus === agentsEcole.length ? "bg-marque-50 text-marque-700 ring-marque-200" : "bg-or-50 text-or-800 ring-or-200",
                )}
              >
                {nonVusSeulement ? `Seulement les ${agentsEcole.length - nVus} pas encore vus · tout montrer` : `Vus : ${nVus} / ${agentsEcole.length}`}
              </button>
              {/* (sur téléphone : une personne à la fois, la grille ne tient pas) */}
              <span className="hidden sm:inline-flex">
                <Segments
                  valeur={vue}
                  changer={setVue}
                  options={[
                    { valeur: "grille", libelle: "Grille" },
                    { valeur: "fiche", libelle: "Liste" },
                  ]}
                />
              </span>
              <label className="hidden cursor-pointer items-center gap-1.5 text-[12px] text-zinc-600 sm:flex">
                <input type="checkbox" checked={manques} onChange={(e) => setManques(e.target.checked)} /> Montrer ce qui manque
              </label>
            </>
          )}
        </div>
        {/* Dans le bandeau qui reste en haut : vu même quand on est descendu dans la liste ou la fiche */}
        {message && !(message.fiches && !rouges) && (
          <div role="status" aria-live="polite">
            <Alerte ton={message.ton}>{espacesColles(message.texte)}</Alerte>
          </div>
        )}
        {/* Refusé à un envoi précédent (la synchronisation, ou hier) : redit ici tant que ce n'est pas réglé */}
        {!message && !!etat.refus?.length && (
          <Alerte ton="jaune">
            Refusé au dernier envoi : {etat.refus.slice(0, 3).join(" ; ")}
            {etat.refus.length > 3 ? "…" : ""}
          </Alerte>
        )}
      </div>

      <LoinDeLEcole ecole={p.ecole} />
      {terminee && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-marque-50 px-4 py-2.5 text-[13px] text-marque-800 ring-1 ring-marque-100">
          <CheckCircle2 className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <strong>{estEcole ? "École terminée" : "Structure terminée"}</strong>
            {etat.constatEcole?.terminee ? " : elle partira avec « Envoyer »." : p.ecole.constat?.termineeLe ? ` le ${new Date(p.ecole.constat.termineeLe).toLocaleDateString("fr-FR")}${p.ecole.constat.par ? ` par ${p.ecole.constat.par}` : ""}.` : "."} On peut encore la compléter.
            {(etat.constatEcole?.signataire || p.ecole.constat?.signataire) && <> Signée par {etat.constatEcole?.signataire || p.ecole.constat?.signataire}.</>}
          </span>
          <Bouton variante="discret" onClick={() => setEtat(rouvrir)}>
            Rouvrir
          </Bouton>
        </div>
      )}
      {onglet === "personnel" ? (
        <>
          {/* Les deux gestes du recenseur, en gros, au-dessus de la liste (15/12/2026) */}
          {!aRetirer && (
            <div className="hidden grid-cols-2 gap-2 sm:grid">
              <button type="button" onClick={ajouter} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-marque-600 text-[15px] font-semibold text-white hover:bg-marque-700">
                <UserPlus className="size-5" /> Ajouter un agent
              </button>
              <button
                type="button"
                onClick={() => setARetirer(new Set())}
                disabled={!etat.lignes.some(peutSeRetirer)}
                className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-rouge-300 bg-white text-[15px] font-semibold text-rouge-700 hover:bg-rouge-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <UserMinus className="size-5" /> Retirer des agents
              </button>
            </div>
          )}
          {!aRetirer && etat.lignes.length > 0 && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-zinc-400" />
                <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un nom, ici et ailleurs" className="h-12 w-full pr-10 pl-10 text-[16px]" aria-label="Chercher un agent par son nom" />
                {q && (
                  <button type="button" onClick={() => setQ("")} aria-label="Effacer la recherche" className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-1.5 text-zinc-400 hover:text-zinc-700">
                    <X className="size-5" />
                  </button>
                )}
              </div>
              {filtreUnite && (
                <button type="button" onClick={() => setFiltreUnite(null)} className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-marque-600 px-3 py-1.5 text-[13px] font-medium text-white">
                  <Network className="size-4 shrink-0" /> <span className="truncate">{filtreUnite.nom}</span> <X className="size-4 shrink-0" />
                </button>
              )}
              {/* (sur téléphone, le filtre se voit et se retire : sinon les autres agents semblaient perdus, 19/12/2026) */}
              {nonVusSeulement && (
                <button type="button" onClick={() => setNonVusSeulement(false)} className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-or-400 px-3 py-1.5 text-[13px] font-medium text-zinc-900 sm:hidden">
                  <span className="truncate">Seulement les pas encore vus · tout montrer</span> <X className="size-4 shrink-0" />
                </button>
              )}
            </div>
          )}
          {aRetirer ? (
            <ChoixRetrait lignes={etat.lignes.filter(peutSeRetirer)} choisis={aRetirer} setChoisis={setARetirer} setEtat={setEtat} laStructure={laStructure} paquet={p} />
          ) : !etat.lignes.length ? (
            <Vide>Aucun agent rattaché à {laStructure} dans nos bases : ajoutez-les ci-dessus.</Vide>
          ) : !listeVue.length ? (
            cherche ? <Vide>Personne ici ne ressemble à « {q.trim()} »{filtreUnite ? ` dans ${filtreUnite.nom}` : ""}.</Vide> : filtreUnite ? <Vide>Aucun agent à voir dans {filtreUnite.nom}.</Vide> : <Vide>Tous les agents de {laStructure} ont été vus.</Vide>
          ) : vue === "grille" ? (
            <Grille etat={etat} lignes={listeVue} setEtat={setEtat} manques={manques} enLigne={enLigne} />
          ) : (
            <UnePersonne etat={etat} lignes={listeVue} setEtat={setEtat} manques={manques} enLigne={enLigne} />
          )}
          {!aRetirer && q.trim().length >= 3 && <TrouvesAilleurs q={q} etat={etat} setEtat={setEtat} enLigne={enLigne} apres={(nom) => (setQ(""), setFiltreUnite(null), setMessage({ ton: "vert", texte: `${nom} est ajouté en tête de la liste : touchez sa ligne pour le recenser.` }))} />}
          {!aRetirer && <Retires lignes={retires} setEtat={setEtat} />}
          <div className="hidden flex-wrap items-center justify-end gap-2 pt-1 sm:flex">
            {etapeEdt && (
              <Bouton onClick={() => (setOnglet("edt"), window.scrollTo({ top: 0 }))}>
                Suivant : l’emploi du temps <ArrowRight />
              </Bouton>
            )}
            {!terminee && (
              <Bouton onClick={() => setFin(true)}>
                <CheckCircle2 /> J’ai fini {laStructure}
              </Bouton>
            )}
          </div>
        </>
      ) : onglet === "edt" && etapeEdt && p.edt ? (
        <div className="space-y-3">
          <EmploiDuTempsEcole etat={etat} setEtat={setEtat} edt={p.edt} partie="plages" />
          {!terminee && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Bouton onClick={() => setFin(true)}>
                <CheckCircle2 /> J’ai fini {laStructure}
              </Bouton>
            </div>
          )}
        </div>
      ) : telephone ? (
        // Téléphone : un menu, chaque partie s'ouvre sur son propre écran (DG, 15/12/2026)
        <div className="space-y-3">
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            {[
              { code: "etat" as const, icone: <ClipboardCheck />, libelle: estEcole ? "État de l’école" : "État de la structure", detail: "fonctionne, fermée, a déménagé…" },
              // Une structure administrative : son organigramme, pas ses locaux (protocole du 17/12/2026)
              ...(estEcole
                ? [
                    { code: "batiments" as const, icone: <Building2 />, libelle: "Bâtiments", detail: `${p.batiments.length + (etat.nouveauxBatiments?.length ?? 0)} bâtiment(s)` },
                    { code: "salles" as const, icone: <DoorOpen />, libelle: "Salles", detail: `${(p.listeSalles?.length ?? 0) + (etat.nouvellesSalles?.length ?? 0)} enregistrée(s)` },
                    {
                      code: "classes" as const,
                      icone: <Users />,
                      libelle: "Classes et élèves",
                      detail: `${(p.listeClasses?.length ?? 0) + (etat.nouvellesClasses?.length ?? 0)} classe(s)`,
                      manque: ((n) => (n ? `${n} sans nombre d’élèves` : null))((p.listeClasses ?? []).filter((c) => c.effectif === null).length + (etat.nouvellesClasses ?? []).filter((c) => !c.effectif).length),
                    },
                  ]
                : [{ code: "organigramme" as const, icone: <Network />, libelle: "Organigramme", detail: `${(p.unites?.length ?? 0) + (etat.nouvellesUnites?.length ?? 0) + (p.unitesProposees?.filter((x) => !etat.nouvellesUnites?.some((n) => n.cle === x.cle)).length ?? 0)} unité(s) : directions, services, bureaux` }]),
              ...(p.edt ? [{ code: "horaires" as const, icone: <Clock />, libelle: estEcole ? "Horaires de l’école" : "Jours et horaires de travail", detail: estEcole ? "heures de début et de fin" : "arrivée, départ, pause" }] : []),
              { code: "adresse" as const, icone: <MapPin />, libelle: "Quartier et adresse", detail: "pour la retrouver" },
              { code: "position" as const, icone: <MapPinned />, libelle: "Position sur la carte", detail: p.ecole.latitude !== null && p.ecole.latitude !== undefined ? "déjà prise" : etat.positions.ecole ? "prise, à envoyer" : "pas encore prise" },
            ].map((x) => (
              <li key={x.code}>
                <button type="button" onClick={() => setSection(x.code)} className="flex w-full cursor-pointer items-center gap-3 px-3 py-3.5 text-left active:bg-zinc-100 [&>svg]:size-6 [&>svg]:shrink-0 [&>svg]:text-marque-700">
                  {x.icone}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-medium text-encre">{x.libelle}</span>
                    <span className="block truncate text-[13px] text-zinc-500">
                      {x.detail}
                      {"manque" in x && x.manque && <span className="text-rouge-700"> · {x.manque}</span>}
                    </span>
                  </span>
                  <ArrowRight className="size-4 text-zinc-300" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 px-1 text-[12px] text-zinc-500">
            <span>{lueLe ? `À jour à ${heureDe(lueLe)}.` : `Téléchargée le ${new Date(p.telechargeLe).toLocaleString("fr-FR")}.`}</span>
            {enLigne && (
              <button type="button" className="cursor-pointer text-marque-700 hover:underline" onClick={() => void recharger()}>
                Recharger depuis la base
              </button>
            )}
          </div>
          {section && (
            <EcranFiche
              titre={
                { etat: estEcole ? "État de l’école" : "État de la structure", organigramme: "Organigramme", batiments: "Bâtiments", salles: "Salles", classes: "Classes et élèves", horaires: estEcole ? "Horaires de l’école" : "Jours et horaires de travail", adresse: "Quartier et adresse", position: "Position sur la carte" }[section]
              }
              position={laStructure}
              retour="Retour"
              fermer={() => setSection(null)}
              enregistrer={() => {
                // (la fin avant le début : ces horaires ne sont pas gardés ; on y mène au lieu de dire
                // « enregistré », 27/12/2026)
                const faux = document.querySelector("[data-horaire-faux]");
                if (faux) return faux.scrollIntoView({ behavior: "smooth", block: "center" });
                setSection(null);
                setMessage({ ton: "vert", texte: "Enregistré sur l’appareil." });
              }}
            >
              <div className="space-y-3 p-3">
                {section === "etat" && (
                  <>
                    <BienNotee etat={etat} setEtat={setEtat} />
                    <ConstatSurEcole etat={etat} setEtat={setEtat} creerFiche={creerFicheDe} />
                  </>
                )}
                {(section === "batiments" || section === "salles" || section === "classes") && <Infrastructure etat={etat} setEtat={setEtat} enregistrerPosition={enregistrerPosition} partie={section} />}
                {section === "organigramme" && <Organigramme etat={etat} setEtat={setEtat} voirAgents={voirAgents} />}
                {section === "horaires" && p.edt && <EmploiDuTempsEcole etat={etat} setEtat={setEtat} edt={p.edt} partie="horaires" />}
                {section === "adresse" && <AdresseStructure etat={etat} setEtat={setEtat} />}
                {section === "position" && (
                  <Carte titre={estEcole ? "Localisation de l’école" : "Localisation de la structure"}>
                    <BlocLocalisation position={p.ecole} enregistrer={enregistrerPosition(null)} />
                    {etat.positions.ecole && <p className="mt-1 text-[12px] text-or-700">Prélevée sans connexion : elle partira avec « Envoyer ».</p>}
                  </Carte>
                )}
              </div>
            </EcranFiche>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <BienNotee etat={etat} setEtat={setEtat} />
          <ConstatSurEcole etat={etat} setEtat={setEtat} creerFiche={creerFicheDe} />
          {/* Dans l'ordre du recensement : bâtiments, salles, classes, horaires, puis où la trouver */}
          {estEcole ? <Infrastructure etat={etat} setEtat={setEtat} enregistrerPosition={enregistrerPosition} /> : <Organigramme etat={etat} setEtat={setEtat} voirAgents={voirAgents} />}
          {p.edt && <EmploiDuTempsEcole etat={etat} setEtat={setEtat} edt={p.edt} partie="horaires" />}
          <AdresseStructure etat={etat} setEtat={setEtat} />
          <Carte titre={estEcole ? "Localisation de l’école" : "Localisation de la structure"}>
            <BlocLocalisation position={p.ecole} enregistrer={enregistrerPosition(null)} />
            {etat.positions.ecole && <p className="mt-1 text-[12px] text-or-700">Prélevée sans connexion : elle partira avec « Envoyer ».</p>}
          </Carte>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Bouton variante="principal" onClick={() => (setOnglet("personnel"), window.scrollTo({ top: 0 }))}>
              Suivant : le personnel <ArrowRight />
            </Bouton>
          </div>
          <div className="flex flex-wrap gap-2 text-[12px] text-zinc-500">
            <span>{lueLe ? `À jour à ${heureDe(lueLe)}.` : `Téléchargée le ${new Date(p.telechargeLe).toLocaleString("fr-FR")}.`}</span>
            {enLigne && (
              <button type="button" className="cursor-pointer text-marque-700 hover:underline" onClick={() => void recharger()}>
                Recharger depuis la base
              </button>
            )}
          </div>
        </div>
      )}
      {/* Téléphone : un seul bouton « Actions », les gestes dans une fenêtre du bas (DG, 15/12/2026) */}
      {/* Téléphone (17/12/2026) : les onglets en bas, comme sur WhatsApp ; « Actions » reste pour le reste */}
      {!aRetirer && (
        <>
          <div className="pointer-events-none fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 sm:hidden">
            <button type="button" onClick={() => setActions(true)} className="pointer-events-auto flex h-14 cursor-pointer items-center gap-2 rounded-2xl bg-nuit px-5 text-[16px] font-semibold text-white shadow-xl active:scale-95">
              <Plus className="size-5" /> Actions
              {enAttente.length + positionsEnAttente ? <span className="rounded-full bg-or-400 px-2 text-[13px] text-zinc-900">{enAttente.length + positionsEnAttente}</span> : null}
            </button>
          </div>
          <nav className="fixed inset-x-0 bottom-0 z-20 flex bg-nuit pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Parties de la structure">
            {[
              { code: "personnel" as const, icone: <Users />, libelle: "Personnel", nombre: agentsEcole.length - nVus },
              { code: "ecole" as const, icone: estEcole ? <Building2 /> : <Network />, libelle: estEcole ? "L’école" : "Structures", nombre: 0 },
            ].map((o) => (
              <button
                key={o.code}
                type="button"
                aria-current={onglet === o.code ? "page" : undefined}
                onClick={() => (setOnglet(o.code), setSection(null), window.scrollTo({ top: 0 }))}
                className={cx("flex flex-1 cursor-pointer flex-col items-center gap-0.5 pt-2 pb-1.5 text-[12px] font-semibold", onglet === o.code ? "text-white" : "text-zinc-400")}
              >
                <span className={cx("relative flex h-8 w-16 items-center justify-center rounded-full transition [&>svg]:size-6", onglet === o.code && "bg-white/15")}>
                  {o.icone}
                  {o.nombre > 0 && <span className="absolute -top-1 right-1.5 min-w-5 rounded-full bg-or-400 px-1 text-[11px] leading-5 text-zinc-900">{o.nombre}</span>}
                </span>
                {o.libelle}
              </button>
            ))}
          </nav>
        </>
      )}
      {/* (de la place sous la liste pour les onglets et le bouton) */}
      <div className="h-36 sm:hidden" />
      {actions && (
        <FenetreActions
          fermer={() => setActions(false)}
          gestes={[
            { icone: <UserPlus />, libelle: "Ajouter un agent", aide: "quelqu’un travaille ici mais n’est pas dans la liste", faire: () => (setOnglet("personnel"), setQ(""), ajouter()) },
            { icone: <UserMinus />, libelle: "Retirer des agents", aide: "ils ne travaillent plus ici, ou personne ne les connaît", ton: "rouge", desactive: !etat.lignes.some(peutSeRetirer), faire: () => (setOnglet("personnel"), setARetirer(new Set())) },
            {
              icone: <Send />,
              libelle: `Envoyer${enAttente.length + positionsEnAttente ? ` (${enAttente.length + positionsEnAttente})` : ""}`,
              aide: !enLigne ? "pas de réseau : ce sera envoyé plus tard" : enAttente.length + positionsEnAttente ? "envoyer ce qui a été saisi" : rouges ? `tout est parti, sauf ${rouges > 1 ? `${rouges} fiches` : "une fiche"} à corriger (en rouge dans la liste)` : "rien à envoyer pour l’instant",
              ton: "vert",
              desactive: !enLigne || (!enAttente.length && !positionsEnAttente),
              faire: () => void envoyer(),
            },
            ...(!terminee ? [{ icone: <CheckCircle2 />, libelle: `J’ai fini ${laStructure}`, aide: "quand tout le monde a été vu", faire: () => setFin(true) }] : []),
          ]}
        />
      )}
      {fin && (
        <FinEcole
          etat={etat}
          fermer={() => setFin(false)}
          voirNonVus={() => {
            setFin(false);
            setOnglet("personnel");
            setNonVusSeulement(true);
          }}
          terminer={(etatEcole, signature, signataire) => {
            setFin(false);
            setNonVusSeulement(false);
            setEtat((e) => ({ ...e, constatEcole: { ...e.constatEcole, etat: e.constatEcole?.etat ?? e.paquet.ecole.constat?.etat ?? etatEcole, terminee: true, signature, signataire } }));
            if (enLigne) setEnvoyerApres(true);
            else setMessage({ ton: "jaune", texte: "École terminée et gardée sur l’appareil : elle partira toute seule au retour du réseau (ou avec « Envoyer »)." });
          }}
        />
      )}
      <Modale titre={estEcole ? "Sortir de cette école ?" : "Sortir de cette structure ?"} ouverte={sortir} fermer={() => setSortir(false)}>
        <div className="space-y-3 text-[15px]">
          <p>
            Vous vous apprêtez à sortir de <strong>{p.ecole.nom}</strong>. Voulez-vous continuer ?
          </p>
          {enAttente.length + positionsEnAttente > 0 && (
            <p className="text-[13px] text-or-800">
              {enAttente.length + positionsEnAttente} information(s) pas encore envoyée(s) : elles restent gardées sur l’appareil et partiront avec la prochaine synchronisation.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Bouton variante="principal" onClick={() => setSortir(false)}>
              Rester
            </Bouton>
            <Bouton onClick={() => (setSortir(false), retour())}>
              <ArrowLeft /> Sortir
            </Bouton>
          </div>
        </div>
      </Modale>
    </div>
  );
}

/** « 14 h 05 ». */
const heureDe = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");

/** Distance à vol d'oiseau, en kilomètres. */
function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.latitude - a.latitude) / 2) ** 2 + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(r(b.longitude - a.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/**
 * L'appareil est loin de l'école ouverte (d'après sa dernière position, de moins de 30 minutes) :
 * le recenseur n'est peut-être pas dans la bonne école (deux écoles au même nom), ou l'école a
 * déménagé. On le dit, sans bloquer.
 */
function LoinDeLEcole({ ecole }: { ecole: Paquet["ecole"] }) {
  // (lue une fois à l'ouverture de l'école : une position de plus de 30 minutes ne compte pas)
  const [ici] = useState(() => {
    const r = dernierePosition();
    return r && Date.now() - new Date(r.le).getTime() <= 30 * 60_000 && (r.precision ?? 0) <= 1000 ? r : null;
  });
  if (!ici?.latitude || !ici.longitude || ecole.latitude === null || ecole.latitude === undefined || ecole.longitude === null || ecole.longitude === undefined) return null;
  const d = distanceKm({ latitude: ici.latitude, longitude: ici.longitude }, { latitude: ecole.latitude, longitude: ecole.longitude });
  if (d < 3) return null;
  return (
    <Alerte ton="jaune">
      Vous semblez être à <strong>{d < 20 ? d.toFixed(1) : Math.round(d)} km</strong> de « {ecole.nom} » (position enregistrée de l’école). Vérifiez que vous êtes dans la bonne école. Si l’école a déménagé, dites-le dans l’onglet « L’école » et reprenez sa position.
    </Alerte>
  );
}

const ETATS_ECOLE: { code: string; libelle: string }[] = [
  { code: "FONCTIONNE", libelle: "L’école fonctionne" },
  { code: "FERMEE", libelle: "Fermée (plus de classes)" },
  { code: "INTROUVABLE", libelle: "Introuvable à cet endroit" },
  { code: "DEMENAGEE", libelle: "A déménagé" },
  { code: "AUTRE", libelle: "Autre (dites-le ci-dessous)" },
];
/** La même liste pour une direction, un service, une inspection (18/12/2026 : pas « L’école fonctionne »). */
const ETATS_STRUCTURE: { code: string; libelle: string }[] = [
  { code: "FONCTIONNE", libelle: "La structure fonctionne" },
  { code: "FERMEE", libelle: "Fermée (n’existe plus)" },
  { code: "INTROUVABLE", libelle: "Introuvable à cet endroit" },
  { code: "DEMENAGEE", libelle: "A déménagé" },
  { code: "AUTRE", libelle: "Autre (dites-le ci-dessous)" },
];
const etatsDe = (type: string | null | undefined) => ((type ?? "ETABLISSEMENT") === "ETABLISSEMENT" ? ETATS_ECOLE : ETATS_STRUCTURE);

/** Ce que l'équipe constate sur l'école elle-même : la DGRHAS vérifie et corrige la fiche de l'école. */
/** Les départements du pays (copie des référentiels gardée par la coquille). */
let departementsLus: { texte: string; liste: { id: number; nom: string }[] } | null = null;
function tousDepartements(): { id: number; nom: string }[] {
  try {
    const texte = localStorage.getItem("dgrhas.referentiels") ?? "{}";
    if (departementsLus?.texte !== texte) departementsLus = { texte, liste: (JSON.parse(texte) as { departements?: { id: number; nom: string }[] }).departements ?? [] };
    return departementsLus.liste;
  } catch {
    return [];
  }
}

/** « Vous êtes devant cette école ? » : une école que la base met dans un autre département. */
function ModaleIci({ ecole, fermer, oui }: { ecole: { nom: string; localite: string | null; departementId: number | null }; fermer: () => void; oui: (dep: number) => void }) {
  const deps = lire<MissionT>("mission")?.departements ?? [];
  const [dep, setDep] = useState<number | null>(deps[0]?.id ?? null);
  return (
    <Modale titre={"Vous êtes devant cette école ?"} ouverte fermer={fermer}>
      <div className="space-y-3 text-[15px]">
        <p>
          Notre base place <strong>{ecole.nom}</strong> à {[ecole.localite, ecole.departementId ? nomDepartement(ecole.departementId) : null].filter(Boolean).join(", ") || "un autre endroit"}.
        </p>
        <p>Si elle est ici, devant vous, recensez-la. La DGRHAS corrigera sa place dans la base.</p>
        {deps.length > 1 && (
          <label className="block text-[13px] font-medium text-zinc-600">
            Dans quel département êtes-vous ?
            <Liste className="mt-1 h-11 w-full text-[15px]" value={String(dep ?? "")} onChange={(e) => setDep(Number(e.target.value) || null)} options={deps.map((d) => ({ valeur: String(d.id), libelle: d.nom }))} />
          </label>
        )}
        {!deps.length && <Alerte ton="jaune">Votre mission n’est pas encore sur l’appareil : connectez-vous une fois avec le réseau.</Alerte>}
        <div className="grid grid-cols-2 gap-2">
          <Bouton onClick={fermer}>Non</Bouton>
          <Bouton variante="principal" disabled={!dep} onClick={() => dep && oui(dep)}>
            Oui, je suis devant
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}

/**
 * « Les informations sur l'école sont-elles exactes ? » (DG, 23/11/2026 : la base peut se tromper de localité, de
 * département…) : ce que dit la base, une question simple ; s'il y a une erreur, l'équipe choisit ce
 * qu'elle voit. Rien n'est changé avant le contrôle de la DGRHAS.
 */
function BienNotee({ etat, setEtat }: { etat: Etat; setEtat: (f: (e: Etat) => Etat) => void }) {
  const e = etat.paquet.ecole;
  // (une inspection, un service, une direction : ni cycle ni inspection à vérifier)
  const estEcole = (e.type ?? "ETABLISSEMENT") === "ETABLISSEMENT";
  const corr = etat.constatEcole?.correction;
  const [mode, setMode] = useState<"question" | "juste" | "corriger">(corr || etat.constatEcole?.nomSurPlace ? "corriger" : "question");
  const deps = tousDepartements();
  const depVu = corr?.departementId ?? e.departementId;
  const ecoles = lire<EcoleListe[]>("ecoles") ?? [];
  // (celles de la mission, et celles d'un département ajouté depuis : toute la base est sur l'appareil)
  const inspections = useMemo(() => {
    const l = new Map(ecoles.filter((x) => x.type === "INSPECTION" && x.departementId === depVu).map((x) => [x.id, x]));
    for (const x of [...cles("ecole:").map((k) => lire<Etat>(k)?.paquet.ecole), ...idsBase().map((k) => lire<PaquetBase>(k)?.ecole)])
      if (x?.type === "INSPECTION" && x.departementId === depVu && !l.has(x.id)) l.set(x.id, { id: x.id, type: "INSPECTION", nom: x.nom, sigle: x.sigle, cycle: x.cycle, localite: x.localite, departementId: x.departementId, actif: true });
    return [...l.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depVu]);
  // Les localités connues de ce département (écoles sur l'appareil)
  const localites = useMemo(() => {
    const l = new Set<string>();
    for (const x of ecoles) if (x.departementId === depVu && x.localite) l.add(x.localite);
    for (const k of idsBase()) {
      const b = lire<PaquetBase>(k)?.ecole;
      if (b?.departementId === depVu && b.localite) l.add(b.localite);
    }
    return [...l].sort((a, b) => a.localeCompare(b, "fr"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depVu]);
  const sigleBase = e.sigle && e.sigle !== e.nom ? e.sigle : "";
  const base = { localite: e.localite ?? "", departementId: e.departementId, cycle: e.cycle ?? "", sigle: sigleBase, type: e.type ?? "" };
  const maj = (k: keyof CorrectionEcole, v: string | number | undefined) =>
    setEtat((s) => {
      const c: CorrectionEcole = { ...s.constatEcole?.correction };
      const pareil = v === undefined || v === "" || (k === "localite" && String(v).trim().toUpperCase() === base.localite.trim().toUpperCase()) || (k === "departementId" && v === base.departementId) || (k === "cycle" && v === base.cycle) || (k === "sigle" && String(v).trim().toUpperCase() === base.sigle.trim().toUpperCase()) || (k === "type" && v === base.type);
      // (un sigle effacé : « plus de sigle », seulement s'il y en avait un)
      if (k === "sigle" && v === "" && base.sigle) {
        c.sigle = "";
        return { ...s, constatEcole: { ...s.constatEcole, correction: c } };
      }
      if (pareil) delete c[k];
      else (c as Record<string, unknown>)[k] = v;
      // Le département change : l'inspection choisie n'en est plus forcément
      if (k === "departementId") {
        delete c.inspectionId;
        delete c.inspectionNouvelle;
      }
      // Une inspection de la liste, ou une qui n'y est pas : l'une ou l'autre
      if (k === "inspectionId") delete c.inspectionNouvelle;
      if (k === "inspectionNouvelle") delete c.inspectionId;
      // (une école « ici » garde le département de la mission)
      if (s.ici) c.departementId = c.departementId ?? s.ici;
      const g = dernierePosition();
      if (g?.latitude !== undefined && g.longitude !== undefined) Object.assign(c, { latitude: g.latitude, longitude: g.longitude, precision: g.precision });
      const reste = c.localite !== undefined || c.departementId !== undefined || c.inspectionId !== undefined || c.inspectionNouvelle !== undefined || c.cycle !== undefined || c.sigle !== undefined || c.type !== undefined;
      return { ...s, constatEcole: constatNet({ ...s.constatEcole, correction: reste ? c : undefined }) };
    });
  const nomVu = etat.constatEcole?.nomSurPlace ?? e.constat?.nomSurPlace ?? e.nom;
  const changerNom = (x: string) =>
    setEtat((s) => {
      const c: Record<string, unknown> = { ...s.constatEcole };
      const envoye = s.paquet.ecole.constat?.nomSurPlace ?? "";
      const pareil = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
      // Revenu au nom de la base : plus rien à changer (ce qui était déjà envoyé est effacé)
      if (pareil(x, e.nom)) {
        if (envoye) c.nomSurPlace = "";
        else delete c.nomSurPlace;
      } else if (pareil(x, envoye)) delete c.nomSurPlace;
      else c.nomSurPlace = x;
      return { ...s, constatEcole: Object.keys(c).length ? (c as Etat["constatEcole"]) : undefined };
    });
  // Les types qu'une structure administrative peut avoir (ceux de la DGRHAS seulement pour la DGRHAS)
  const dgrhas = /DGRHAS/.test(e.type ?? "");
  const types = Object.entries(TYPES_STRUCTURE)
    .filter(([k]) => !["ETABLISSEMENT", "GROUPE"].includes(k) && /DGRHAS/.test(k) === dgrhas)
    .map(([valeur, t]) => ({ valeur, libelle: t.libelle }));
  const corrigeNom = !!etat.constatEcole?.nomSurPlace;
  const nomEnvoye = etat.constatEcole?.nomSurPlace === undefined && e.constat?.nomSurPlace !== e.nom ? e.constat?.nomSurPlace : null;
  // Une direction, un service, une inspection (18/12/2026) : son nom, son sigle, son type et ce à quoi
  // elle est rattachée ; ni localité ni département, qui ne disent rien pour la centrale
  const lignes: [string, string][] = estEcole
    ? [
        ["Nom", e.nom],
        ["Localité", e.localite || "non notée"],
        ["Département", e.departementId !== null && e.departementId !== undefined ? nomDepartement(e.departementId) : "non noté"],
        ["Cycle", e.cycle ? (CYCLES[e.cycle as keyof typeof CYCLES] ?? e.cycle) : "non noté"],
      ]
    : [
        ["Nom", e.nom],
        ...(e.sigle && e.sigle !== e.nom ? ([["Sigle", e.sigle]] as [string, string][]) : []),
        ["Type", typeStructure(e.type ?? "").libelle],
        ["Rattachée à", e.inspection || "rien au-dessus dans le système"],
      ];
  return (
    <Carte titre={estEcole ? "Les informations sur l’école sont-elles exactes ?" : "Les informations sur la structure sont-elles exactes ?"}>
      <div className="space-y-3 text-[14px]">
        <div>
          <p className="mb-1 text-[13px] text-zinc-500">Dans le système aujourd’hui :</p>
          <ul className="space-y-0.5">
            {lignes.map(([k, v]) => (
              <li key={k}>
                <span className="text-zinc-500">{k} :</span> <strong>{v}</strong>
              </li>
            ))}
          </ul>
          {/* (déjà envoyé : dit ici, pour ne pas le saisir deux fois, 20/12/2026) */}
          {nomEnvoye && (
            <p className="mt-2 flex items-start gap-1.5 text-[13px] text-marque-700">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>
                Nom déjà signalé à la DGRHAS : <strong>{nomEnvoye}</strong>
              </span>
            </p>
          )}
        </div>
        {/* L'inspection : toujours visible, changée en la cherchant parmi celles du département (17/12/2026) */}
        {estEcole && (
            <ChoixInspection
              inspections={inspections}
              departement={depVu !== null && depVu !== undefined ? nomDepartement(depVu) : null}
              cycleEcole={corr?.cycle ?? e.cycle ?? null}
              actuelle={e.inspection ?? null}
              choisie={corr?.inspectionId ?? null}
              nouvelle={corr?.inspectionNouvelle ?? null}
              choisir={(id) => maj("inspectionId", id ?? undefined)}
              creer={(nom) => maj("inspectionNouvelle", nom || undefined)}
            />
        )}
        {mode === "question" && (
          <div className="grid grid-cols-2 gap-2">
            <Bouton onClick={() => setMode("juste")}>
              <CheckCircle2 /> Oui, c’est exact
            </Bouton>
            <Bouton onClick={() => setMode("corriger")}>Non, il y a une erreur</Bouton>
          </div>
        )}
        {mode === "juste" && (
          <p className="flex items-center gap-2 text-marque-700">
            <CheckCircle2 className="size-4" /> Merci, tout est exact.{" "}
            <button type="button" className="cursor-pointer text-[13px] text-zinc-500 underline" onClick={() => setMode("corriger")}>
              En fait, il y a une erreur
            </button>
          </p>
        )}
        {mode === "corriger" && !estEcole && (
          <div className="space-y-3">
            <p className="text-[13px] text-zinc-600">Changez seulement ce qui est faux. La DGRHAS vérifiera, puis corrigera la base.</p>
            <label className="block text-[13px] font-medium text-zinc-700">
              Nom de la structure
              <Saisie className="mt-1 h-11 w-full text-[15px]" value={nomVu} onChange={(x) => changerNom(x.target.value)} />
            </label>
            <label className="block text-[13px] font-medium text-zinc-700">
              Sigle
              <Saisie className="mt-1 h-11 w-full text-[15px]" value={corr?.sigle ?? sigleBase} onChange={(x) => maj("sigle", x.target.value.toUpperCase())} placeholder="Pas de sigle" />
            </label>
            <label className="block text-[13px] font-medium text-zinc-700">
              Type
              <Liste className="mt-1 h-11 w-full text-[15px]" value={corr?.type ?? e.type ?? ""} onChange={(x) => maj("type", x.target.value)} options={types} />
            </label>
            <p className="text-[12px] text-zinc-500">Rattachée à une autre structure, ou autre chose : écrivez-le dans « Observation », plus bas. Les services et bureaux du dedans se corrigent dans l’organigramme.</p>
            {corr || corrigeNom ? (
              <p className="text-[13px] text-or-800">Correction gardée : elle partira avec « Envoyer ».</p>
            ) : (
              <p className="text-[13px] text-zinc-500">Rien de changé pour l’instant.</p>
            )}
            <button
              type="button"
              className="cursor-pointer text-[13px] text-zinc-500 underline"
              onClick={() => {
                changerNom(e.nom);
                setEtat((s) => ({ ...s, constatEcole: constatNet({ ...s.constatEcole, correction: undefined }) }));
                setMode("juste");
              }}
            >
              Finalement, tout est exact
            </button>
          </div>
        )}
        {mode === "corriger" && estEcole && (
          <div className="space-y-3">
            <p className="text-[13px] text-zinc-600">Changez seulement ce qui est faux. La DGRHAS vérifiera, puis corrigera la base.</p>
            <label className="block text-[13px] font-medium text-zinc-700">
              Nom de l’école
              <Saisie className="mt-1 h-11 w-full text-[15px]" value={nomVu} onChange={(x) => changerNom(x.target.value)} />
            </label>
            <label className="block text-[13px] font-medium text-zinc-700">
              Dans quelle localité est l’école ?
              <TypeAvecAutre className="mt-1 h-11 w-full text-[15px]" valeur={corr?.localite ?? e.localite ?? ""} changer={(v) => maj("localite", v.trim())} types={localites} vide="— Choisir —" nom="Localité" />
            </label>
            <label className="block text-[13px] font-medium text-zinc-700">
              Dans quel département ?
              <Liste className="mt-1 h-11 w-full text-[15px]" disabled={!!etat.ici} value={String(depVu ?? "")} onChange={(x) => maj("departementId", Number(x.target.value) || undefined)} options={[{ valeur: "", libelle: "— Choisir —" }, ...deps.map((d) => ({ valeur: String(d.id), libelle: d.nom }))]} />
            </label>
            {estEcole && (
            <>
            <label className="block text-[13px] font-medium text-zinc-700">
              Quel cycle ?
              <Liste className="mt-1 h-11 w-full text-[15px]" value={corr?.cycle ?? e.cycle ?? ""} onChange={(x) => maj("cycle", x.target.value)} options={[{ valeur: "", libelle: "— Je ne sais pas —" }, ...Object.entries(CYCLES).map(([valeur, libelle]) => ({ valeur, libelle }))]} />
            </label>
            </>
            )}
            {corr || corrigeNom ? (
              <p className="text-[13px] text-or-800">Correction gardée : elle partira avec « Envoyer ».</p>
            ) : (
              <p className="text-[13px] text-zinc-500">Rien de changé pour l’instant.</p>
            )}
            {!etat.ici && (
              <button
                type="button"
                className="cursor-pointer text-[13px] text-zinc-500 underline"
                onClick={() => {
                  changerNom(e.nom);
                  setEtat((s) => ({ ...s, constatEcole: constatNet({ ...s.constatEcole, correction: undefined }) }));
                  setMode("juste");
                }}
              >
                Finalement, tout est exact
              </button>
            )}
          </div>
        )}
      </div>
    </Carte>
  );
}

/** Le nom d'une inspection pour la comparer, comme le serveur : le préfixe compte (l'ICEG et l'IEPA d'une ville sont deux). */
const PREFIXES_EGAUX: Record<string, string> = { IEP: "IEPA", ICGE: "ICEG", IDP: "IP" };
const cleInspection = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/^\s*INSPECTION\s+(DE\s+LA|DE|DU|DES|D['’])?\s*/, "")
    .replace(/^\s*(IEPA|IEP|ICEG|ICGE|ILZ|IP|IDP)(?=[\s.-])/, (m) => PREFIXES_EGAUX[m.trim()] ?? m.trim())
    .replace(/[^A-Z0-9]+/g, "");
/** Inspection qui gère une école de ce cycle : IEPA pour le primaire et l'alphabétisation, ICEG, ILZ, IP. */
const PREFIXE_INSPECTION: Record<string, string> = { PRIMAIRE: "IEPA", ALPHABETISATION: "IEPA", COLLEGE: "ICEG", LYCEE: "ILZ", PRESCOLAIRE: "IP" };
const CYCLE_INSPECTION: Record<string, string> = { ALPHABETISATION: "PRIMAIRE" };

/**
 * L'inspection de l'école, choisie en tapant son nom (15/12/2026) : seulement celles du département
 * de l'école, celles de son cycle d'abord. Pas dans la liste : l'équipe écrit son nom, le DG la crée.
 */
function ChoixInspection({ inspections, departement, cycleEcole, actuelle, choisie, nouvelle, choisir, creer }: { inspections: EcoleListe[]; departement: string | null; cycleEcole: string | null; actuelle: string | null; choisie: number | null; nouvelle: string | null; choisir: (id: number | null) => void; creer: (nom: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const prefixe = cycleEcole ? PREFIXE_INSPECTION[cycleEcole] : undefined;
  const cycleAttendu = cycleEcole ? (CYCLE_INSPECTION[cycleEcole] ?? cycleEcole) : null;
  const bonCycle = (i: EcoleListe) => !cycleAttendu || !i.cycle || i.cycle === cycleAttendu;
  const index = useMemo(() => inspections.map((i) => ({ item: i, prepare: preparer(`${i.nom} ${i.sigle ?? ""} ${i.localite ?? ""}`) })), [inspections]);
  const trouvees = (q.trim().length >= 2 ? chercher(q, index, 30, false, 0.45).map((x) => x.item) : inspections.slice())
    // Celles de son cycle d'abord, puis par nom
    .sort((a, b) => Number(bonCycle(b)) - Number(bonCycle(a)) || (q.trim().length >= 2 ? 0 : a.nom.localeCompare(b.nom, "fr")));
  const nomChoisi = choisie ? inspections.find((i) => i.id === choisie)?.nom : null;
  // Le préfixe se met tout seul à la création (« ICEG » pour un CEG)
  const aCreer = q.replace(/\s+/g, " ").trim();
  const avecPrefixe = prefixe && !new RegExp(`^(${prefixe}|inspection)\\b`, "i").test(aCreer) ? `${prefixe} ${aCreer}` : aCreer;
  // Déjà dans la liste sous ce nom (avec ou sans « Inspection », avec ou sans préfixe) : rien à créer
  const existe = inspections.some((i) => cleInspection(i.nom) === cleInspection(avecPrefixe) || (!!i.sigle && cleInspection(i.sigle) === cleInspection(avecPrefixe)));
  const fermer = () => {
    setOuvert(false);
    setQ("");
  };
  return (
    <div className="space-y-1.5">
      <div className="text-[13px] font-medium text-zinc-700">De quelle inspection dépend-elle ?</div>
      <button type="button" onClick={() => setOuvert(true)} className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-left active:bg-zinc-50">
        <Building2 className="size-5 shrink-0 text-marque-700" />
        <span className="min-w-0 flex-1">
          {nouvelle ? (
            <>
              <span className="block text-[15px] font-medium text-or-800">{nouvelle}</span>
              <span className="block text-[12px] text-or-700">Pas dans la liste : le DG la créera</span>
            </>
          ) : nomChoisi ? (
            <>
              <span className="block text-[15px] font-medium text-encre">{nomChoisi}</span>
              <span className="block text-[12px] text-or-700">Changement proposé (avant : {actuelle || "aucune"})</span>
            </>
          ) : (
            <>
              <span className="block text-[15px] text-encre">{actuelle || "Aucune inspection notée"}</span>
              <span className="block text-[12px] text-zinc-500">Touchez pour en choisir une autre</span>
            </>
          )}
        </span>
        <ChevronDown className="size-5 shrink-0 text-zinc-400" />
      </button>
      {(nomChoisi || nouvelle) && (
        <button type="button" className="cursor-pointer text-[13px] text-zinc-500 underline" onClick={() => (nouvelle ? creer("") : choisir(null))}>
          Garder {actuelle ? `« ${actuelle} »` : "comme avant"}
        </button>
      )}
      {ouvert && (
        <FeuilleBas titre="Choisir l’inspection" fermer={fermer}>
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-zinc-400" />
              <input
                autoFocus
                value={q}
                onChange={(x) => setQ(x.target.value)}
                placeholder="Tapez le nom de l’inspection…"
                aria-label="Nom de l’inspection"
                enterKeyHint="search"
                autoCapitalize="characters"
                className="h-12 w-full rounded-xl border border-zinc-200 bg-zinc-50 pr-10 pl-10 text-[16px] outline-none focus:border-marque-500 focus:bg-white focus:ring-2 focus:ring-marque-200"
              />
              {q && (
                <button type="button" aria-label="Effacer" onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-1.5 text-zinc-400">
                  <X className="size-5" />
                </button>
              )}
            </div>
            <p className="text-[12px] text-zinc-500">
              Seulement les inspections {departement ? `du département ${departement}` : "de ce département"}
              {prefixe ? ` · une école de ce cycle dépend d’une ${prefixe}` : ""}.
            </p>
            <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
              {trouvees.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => {
                      choisir(i.id);
                      fermer();
                    }}
                    className={cx("flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left active:bg-marque-50", choisie === i.id && "bg-marque-50")}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium text-encre">{i.nom}</span>
                      <span className={cx("block text-[12px]", bonCycle(i) ? "text-zinc-500" : "text-or-700")}>
                        {[i.cycle ? (CYCLES[i.cycle as keyof typeof CYCLES] ?? i.cycle) : "cycle non noté", i.localite, !bonCycle(i) && "pas le cycle de l’école"].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {choisie === i.id && <CheckCircle2 className="size-5 shrink-0 text-marque-700" />}
                  </button>
                </li>
              ))}
              {!trouvees.length && <li className="px-3 py-4 text-[14px] text-zinc-500">{q.trim().length >= 2 ? `Aucune inspection du département ne ressemble à « ${q.trim()} ».` : "Aucune inspection connue dans ce département."}</li>}
            </ul>
            {aCreer.length >= 3 && !existe && (
              <button
                type="button"
                onClick={() => {
                  creer(avecPrefixe);
                  fermer();
                }}
                className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-dashed border-or-300 bg-or-50 px-3 py-2 text-left active:bg-or-100"
              >
                <Plus className="size-5 shrink-0 text-or-700" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-or-800">Elle n’est pas dans la liste : « {avecPrefixe} »</span>
                  <span className="block text-[12px] text-or-700">Le nom part avec la correction ; le DG crée l’inspection, puis y rattache l’école.</span>
                </span>
              </button>
            )}
          </div>
        </FeuilleBas>
      )}
    </div>
  );
}

function ConstatSurEcole({ etat, setEtat, creerFiche }: { etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; creerFiche: (nom: string) => void }) {
  const serveur = etat.paquet.ecole.constat;
  const saisi = etat.constatEcole;
  const v = (k: "etat" | "responsable" | "telephone" | "observation") => saisi?.[k] ?? serveur?.[k] ?? "";
  // Revenu au texte déjà envoyé (ou à rien) : plus rien à envoyer pour cette case (18/12/2026)
  const changer = (k: "etat" | "responsable" | "telephone" | "observation", x: string) =>
    setEtat((e) => {
      const c: Record<string, unknown> = { ...e.constatEcole, [k]: x };
      if (x.trim() === (e.paquet.ecole.constat?.[k] ?? "").trim()) delete c[k];
      return { ...e, constatEcole: Object.keys(c).length ? (c as Etat["constatEcole"]) : undefined };
    });
  const ecole = (etat.paquet.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT";
  return (
    <Carte titre={ecole ? "Ce que vous constatez sur l’école" : "Ce que vous constatez sur la structure"} actions={saisi ? <Badge ton="jaune">à envoyer</Badge> : serveur ? <Badge ton="vert">envoyé</Badge> : undefined}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[12px] font-medium text-zinc-600 sm:col-span-2">
          {(etat.paquet.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT" ? "L’école aujourd’hui" : "La structure aujourd’hui"}
          <Liste className="mt-1 h-11 w-full text-[15px]" value={v("etat")} onChange={(e) => changer("etat", e.target.value)} options={[{ valeur: "", libelle: "— Choisir —" }, ...etatsDe(etat.paquet.ecole.type).map((x) => ({ valeur: x.code, libelle: x.libelle }))]} />
        </label>
        {/* (son nom se corrige au-dessus, avec le reste : une école comme une structure, 20/12/2026) */}
        {/* Le chef est un agent : son téléphone est dans sa fiche, plus de case à part (18/12/2026) */}
        <ChoixResponsable etat={etat} poste={etat.paquet.ecole.posteResponsable} valeur={v("responsable")} taper={(x) => changer("responsable", x)} choisir={(nom, tel, cle) =>
            setEtat((e) => ({
              ...e,
              constatEcole: { ...e.constatEcole, responsable: nom, ...(tel ? { telephone: tel } : {}) },
              // Sa fiche n'a pas encore de fonction : elle dit la même chose (19/12/2026)
              lignes: cle ? e.lignes.map((l) => (l.cle === cle && !l.aussi && dispoDe(l) === null && !l.valeurs.FONCTION_STRUCTURE && e.paquet.colonnes.some((c) => c.code === "FONCTION_STRUCTURE") && bureauDe(e.paquet, l) === e.paquet.ecole.id ? { ...l, valeurs: avecFonction(e.paquet, l, e.paquet.ecole.posteResponsable) } : l)) : e.lignes,
            }))
          }
          creerFiche={creerFiche}
        />
        <label className="block text-[12px] font-medium text-zinc-600 sm:col-span-2">
          Observation
          <Saisie className="mt-1 h-11 w-full text-[15px]" value={v("observation")} onChange={(e) => changer("observation", e.target.value)} placeholder={ecole ? "Ex. : les cours ont lieu dans l’église ; deux salles effondrées…" : "Ex. : bureaux déménagés ; toiture à refaire…"} />
        </label>
      </div>
      <p className="mt-2 text-[12px] text-zinc-500">Tout part avec « Envoyer ». La DGRHAS vérifie, puis corrige la fiche {ecole ? "de l’école" : "de la structure"}.</p>
    </Carte>
  );
}

/**
 * Le chef trouvé sur place (18/12/2026) : on tape quelques lettres, la recherche (souple : ordre des
 * noms, accents, fautes) regarde les agents d'ici puis tous ceux que l'appareil connaît. On en touche
 * un. Personne ne ressemble : « Créer sa fiche » ouvre une fiche d'agent à son nom, comme « Ajouter un
 * agent ».
 */
function ChoixResponsable({ etat, poste, valeur, taper, choisir, creerFiche }: { etat: Etat; poste: string; valeur: string; taper: (x: string) => void; choisir: (nom: string, tel: string | null, cle?: string) => void; creerFiche: (nom: string) => void }) {
  const [q, setQ] = useState<string | null>(null);
  const agents = useMemo(
    () => etat.lignes.filter((l) => !l.retire && l.valeurs.NOMS_PRENOMS?.trim()).map((l) => ({ item: l, prepare: preparer(l.valeurs.NOMS_PRENOMS) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [etat.lignes.length],
  );
  const texte = q ?? valeur;
  const assez = !!q && q.trim().length >= 2;
  // Très souple (18/12/2026) : le nom entier d'abord ; rien ne ressemble (une faute, un mot en trop) :
  // ceux qui ont au moins un des mots tapés
  const mots = assez ? q.trim().split(/\s+/).filter((m) => m.length >= 3) : [];
  const parMot = <T,>(trouver: (t: string) => T[], cle: (x: T) => string | number) => {
    const vus = new Set<string | number>();
    return mots.flatMap(trouver).filter((x) => !vus.has(cle(x)) && !!vus.add(cle(x))).slice(0, 5);
  };
  let ici = assez ? chercher(q, agents, 5).map((x) => x.item) : [];
  if (assez && !ici.length) ici = parMot((m) => chercher(m, agents, 5).map((x) => x.item), (l) => l.cle);
  // (ailleurs : la liste nationale gardée sur l'appareil, sans réseau)
  const dep = etat.paquet.ecole.departementId;
  const horsIci = (l: LigneAnnuaire) => !etat.lignes.some((x) => x.agentId === l[0]);
  let ailleurs = assez && q.trim().length >= 3 ? rechercherAnnuaire(q, dep, 25).filter(horsIci) : [];
  if (assez && !ailleurs.length && !ici.length) ailleurs = parMot((m) => rechercherAnnuaire(m, dep, 3).filter(horsIci), (l) => l[0]);
  // (seul le nom est gardé : le même nom dans la même structure ne se montre qu'une fois)
  ailleurs = ailleurs.filter((l, i) => ailleurs.findIndex((x) => x[1] === l[1] && x[2] === l[2]) === i).slice(0, 5);
  const telDe = (l: Ligne) => l.valeurs.TELEPHONE_1 || l.valeurs.TELEPHONE || null;
  const prendre = (nom: string, tel: string | null, cle?: string) => {
    choisir(nom.trim().toUpperCase(), tel, cle);
    setQ(null);
  };
  // Une fiche dit déjà qu'il est le chef ici : un geste suffit (19/12/2026)
  const dApresFiche = !texte.trim() ? etat.lignes.find((l) => !l.retire && !l.aussi && !l.brouillon && !ficheSansSuite(l) && estChef(fonctionIci(l), poste) && bureauDe(etat.paquet, l) === etat.paquet.ecole.id) : undefined;
  const ligneChoix = "flex w-full cursor-pointer items-center gap-2 border-b border-zinc-100 px-3 py-2.5 text-left text-[14px] text-encre last:border-0 active:bg-zinc-100";
  // Le nom choisi est-il celui d'un agent connu ?
  const connu = !!valeur && etat.lignes.some((l) => memeNom(l.valeurs.NOMS_PRENOMS ?? "", valeur));
  return (
    <div className="block min-w-0 text-[12px] font-medium text-zinc-600 sm:col-span-2">
      <label htmlFor="responsable-sur-place">{poste} trouvé sur place</label>
      <Saisie
        id="responsable-sur-place"
        className="mt-1 h-11 w-full text-[15px]"
        value={texte}
        // Ce qui est tapé (ou effacé) est gardé tout de suite : en revenant, la case est comme on l'a laissée (18/12/2026)
        onChange={(e) => (setQ(e.target.value), taper(e.target.value))}
        placeholder={etat.paquet.ecole.responsable ? `Dans la base : ${etat.paquet.ecole.responsable}` : "Poste vacant : tapez son nom"}
      />
      {assez && (
        <ul className="mt-1 overflow-hidden rounded-xl bg-white ring-1 ring-zinc-200">
          {ici.map((l) => (
            <li key={l.cle}>
              <button type="button" onClick={() => prendre(l.valeurs.NOMS_PRENOMS, telDe(l), l.cle)} className={ligneChoix}>
                <UserRound className="size-4 shrink-0 text-marque-600" />
                <span className="min-w-0 flex-1 truncate">{l.valeurs.NOMS_PRENOMS}</span>
                <span className="max-w-[40%] truncate text-[12px] font-normal text-zinc-500">{quiEst(l) || "travaille ici"}</span>
              </button>
            </li>
          ))}
          {ailleurs.map((l) => (
            <li key={`a${l[0]}`}>
              <button type="button" onClick={() => prendre(l[1], null)} className={ligneChoix}>
                <UserRound className="size-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 flex-1 truncate">{l[1]}</span>
                <span className="max-w-[45%] truncate text-[12px] font-normal text-zinc-500">{l[2] ?? "sans structure"}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => (creerFiche(q.trim().toUpperCase()), prendre(q, null))} className={cx(ligneChoix, "font-medium text-marque-700")}>
              <UserPlus className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">{ici.length || ailleurs.length ? "Aucun d’eux : créer sa fiche" : "Personne ne ressemble : créer sa fiche"}</span>
            </button>
          </li>
        </ul>
      )}
      {dApresFiche && (
        <button type="button" onClick={() => prendre(dApresFiche.valeurs.NOMS_PRENOMS, telDe(dApresFiche), dApresFiche.cle)} className="mt-1 flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl bg-marque-50 px-3 py-2 text-left text-[14px] text-marque-800 ring-1 ring-marque-200 active:bg-marque-100">
          <UserRound className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{dApresFiche.valeurs.NOMS_PRENOMS}</span>
            <span className="block text-[12px] font-normal">D’après sa fiche. Touchez si c’est bien lui.</span>
          </span>
        </button>
      )}
      {!q && valeur && !connu && <p className="mt-1 font-normal text-or-800">Pas encore d’agent à ce nom ici : tapez son nom pour le retrouver ou créer sa fiche.</p>}
    </div>
  );
}

/** « J'ai fini cette école » : ce qui reste avant de la déclarer terminée, dit clairement. */
function FinEcole({ etat, fermer, voirNonVus, terminer }: { etat: Etat; fermer: () => void; voirNonVus: () => void; terminer: (etatEcole: string, signature: string, signataire: string) => void }) {
  const p = etat.paquet;
  // « Terminer » ouvre l'écran blanc où le chef de la structure signe au doigt (17/12/2026)
  const [signer, setSigner] = useState(false);
  const nonVus = etat.lignes.filter((l) => !l.aussi && !l.nouveau && !vu(l));
  const localisee = (p.ecole.latitude !== null && p.ecole.latitude !== undefined) || !!etat.positions.ecole;
  const dejaEtat = etat.constatEcole?.etat ?? p.ecole.constat?.etat ?? "";
  const [etatEcole, setEtatEcole] = useState(dejaEtat || "FONCTIONNE");
  const aCorriger = etat.lignes.filter(enRouge).length;
  return (
    <Modale titre={`Terminer « ${p.ecole.nom} » ?`} ouverte fermer={fermer}>
      <div className="space-y-3 text-[14px]">
        {nonVus.length ? (
          <div className="rounded-xl bg-or-50 p-3 ring-1 ring-or-200">
            <p className="font-medium text-or-800">{nonVus.length} agent(s) de la liste n’ont pas de constat.</p>
            <p className="mt-1 text-[13px] text-or-800">
              Dans le bilan, ils compteront comme « non vus » (à vérifier par la DGRHAS). S’ils ne sont pas là, dites-le : absent ce jour, parti, inconnu ici…
            </p>
            <p className="mt-1 text-[12px] text-zinc-600">
              {nonVus
                .slice(0, 8)
                .map((l) => l.valeurs.NOMS_PRENOMS)
                .join(" · ")}
              {nonVus.length > 8 ? ` · et ${nonVus.length - 8} autre(s)` : ""}
            </p>
            <Bouton className="mt-2" onClick={voirNonVus}>
              Les voir et les compléter
            </Bouton>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-marque-700">
            <CheckCircle2 className="size-4" /> Tous les agents de la liste ont été vus.
          </p>
        )}
        {!localisee && <p className="text-[13px] text-or-800">Position pas encore prise : dans « {(p.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT" ? "L’école" : "La structure"} », « Position sur la carte », devant l’entrée.</p>}
        {!!aCorriger && <p className="text-[13px] text-rouge-700">{aCorriger} ligne(s) en rouge sont à corriger.</p>}
        <label className="block text-[12px] font-medium text-zinc-600">
          {(etat.paquet.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT" ? "L’école aujourd’hui" : "La structure aujourd’hui"}
          <Liste className="mt-1 h-11 w-full text-[15px]" value={etatEcole} onChange={(e) => setEtatEcole(e.target.value)} options={etatsDe(etat.paquet.ecole.type).map((x) => ({ valeur: x.code, libelle: x.libelle }))} />
        </label>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Bouton onClick={fermer}>Revenir compléter</Bouton>
          <Bouton variante="principal" onClick={() => setSigner(true)}>
            <CheckCircle2 /> {nonVus.length ? "Terminer quand même : faire signer" : "Terminer : faire signer le chef"}
          </Bouton>
        </div>
        <p className="text-right text-[12px] text-zinc-500">Le {(p.ecole.posteResponsable || "chef de la structure").toLowerCase()} signe sur le téléphone pour confirmer la fin.</p>
      </div>
      {signer && <SignatureChef structure={p.ecole.nom} poste={p.ecole.posteResponsable || "Chef de la structure"} nomPropose={etat.constatEcole?.responsable || p.ecole.constat?.responsable || p.ecole.responsable} fermer={() => setSigner(false)} valider={(sig, nom) => (setSigner(false), terminer(etatEcole, sig, nom))} />}
    </Modale>
  );
}

/* ------------------------------ Ajouter un agent ------------------------------ */

/** Le nom d'un département (copie des référentiels gardée par la coquille). */
function nomDepartement(id: number): string {
  if (id === 0) return "Administration centrale";
  try {
    const r = JSON.parse(localStorage.getItem("dgrhas.referentiels") ?? "{}") as { departements?: { id: number; nom: string }[] };
    return r.departements?.find((d) => d.id === id)?.nom ?? "autre département";
  } catch {
    return "autre département";
  }
}

/** Une ligne vide pour un agent qu'on ajoute (statut à choisir : jamais « fonctionnaire » sans que personne l'ait dit). */
const ligneVide = (p: Paquet): Ligne => ({ cle: `n${Date.now()}`, agentId: null, statut: "", statutOrigine: "", valeurs: Object.fromEntries(p.colonnes.map((c) => [c.code, ""])), origine: {}, nouveau: true, brouillon: true });

/** « Enregistrer » au bout de la ligne : elle partira avec « Envoyer » (il faut au moins le nom et le statut). */
const enregistrerLigne = (setEtat: (f: (e: Etat) => Etat) => void, cle: string) =>
  setEtat((e) => ({
    ...e,
    lignes: e.lignes.map((l) =>
      l.cle !== cle ? l : !l.valeurs.NOMS_PRENOMS?.trim() || !l.statut ? { ...l, erreur: "Écrivez le nom et choisissez le statut, puis « Enregistrer »." } : { ...l, brouillon: false, erreur: undefined },
    ),
  }));

type AgentDeLaBase = { id: number; nomComplet: string; statut: string; structureNom: string | null; matricule: string | null };

const memeNom = (a: string, b: string) => {
  const n = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  return n(a) === n(b);
};

/** Pendant qu'on tape le nom d'un agent à ajouter : déjà dans la liste d'ici, dans la liste nationale de l'appareil, ou dans la base (avec le réseau). */
function useDejaConnus(q: string, etat: Etat, enLigne: boolean, max = 4) {
  const [resultats, setResultats] = useState<AgentDeLaBase[]>([]);
  const [cherche, setCherche] = useState(false);
  const p = etat.paquet;
  const assez = q.trim().length >= 3;
  const dansAnnuaire = useMemo(() => (assez ? rechercherAnnuaire(q, p.ecole.departementId, max).filter((l) => !etat.lignes.some((x) => x.agentId === l[0])) : []), [assez, q, p.ecole.departementId, etat.lignes, max]);
  const ici = useMemo(
    () => (assez ? chercher(q, etat.lignes.filter((l) => !l.brouillon).map(ligneCherchable), 3).map((x) => x.item) : []),
    [assez, q, etat.lignes],
  );
  useEffect(() => {
    if (!enLigne || !assez) return;
    const t = setTimeout(() => {
      setCherche(true);
      api
        .get<{ lignes: AgentDeLaBase[] }>(`/recensement/terrain/agents?q=${encodeURIComponent(q.trim())}`)
        .then((r) => setResultats(r.lignes.filter((x) => !etat.lignes.some((l) => l.agentId === x.id))))
        .catch(() => setResultats([]))
        .finally(() => setCherche(false));
    }, 400);
    return () => clearTimeout(t);
  }, [q, assez, enLigne, etat.lignes]);
  // (« max » au plus en tout, les plus proches : au-delà on ne lit plus)
  const deLaBase = enLigne && assez ? resultats.filter((r) => !dansAnnuaire.some((l) => l[0] === r.id) && !dansAnnuaire.some((l) => memeNom(l[1], r.nomComplet))) : [];
  return { ici, dansAnnuaire, resultats: deLaBase.slice(0, Math.max(0, max - dansAnnuaire.length)), cherche: assez && cherche };
}

/** Où un agent d'ailleurs est mis : ici (« ICI »), aussi ici (« AUSSI »), ou à la disposition de cette structure (son numéro). */
type OuLeMettre = "ICI" | "AUSSI" | number;
/** La fiche d'un agent telle que la base la connaît maintenant, avec ses papiers déjà pris. */
const ficheDuServeur = (id: number) => api.get<{ agent: Parameters<typeof nouvelleLigne>[1] }>(`/recensement/terrain/agent/${id}`).then((r) => r.agent);
/** Le réseau traîne : on n'attend pas plus longtemps quand la fiche est aussi sur l'appareil. */
const ATTENTE_FICHE = 4_000;
/**
 * « C'est lui » : l'agent est déjà dans la base (souvent dans une autre école) ; sa fiche remplace la
 * ligne qu'on était en train de remplir. « Il travaille ici » (il arrive), « aussi ici » (deux écoles),
 * ou « à la disposition de… » : il n'a plus de poste (28/12/2026).
 */
async function rattacherAgent(setEtat: (f: (e: Etat) => Etat) => void, remplacer: string, id: number, hors?: LigneAnnuaire, ou: OuLeMettre = "ICI"): Promise<string | null> {
  const marquer = (p: Paquet, l: Ligne): Ligne => (ou === "AUSSI" ? { ...l, aussi: true, presence: "AUSSI_ICI", presenceLe: new Date().toISOString() } : ou === "ICI" ? l : aLaDispositionDe(p, l, ou));
  const mettre = (agent: Parameters<typeof nouvelleLigne>[1]) => {
    setEtat((e) => ({ ...e, lignes: [{ ...marquer(e.paquet, nouvelleLigne(e.paquet, agent, true)), ...(remplacer ? { suiteDe: remplacer } : {}) }, ...e.lignes.filter((l) => l.cle !== remplacer)] }));
    return null;
  };
  // Avec le réseau, la base d'abord (29/12/2026) : elle dit ses papiers déjà pris par une autre équipe, et ce
  // qui a changé depuis le téléchargement. Sans réseau, ou s'il traîne : la copie de l'appareil, si son école y est
  const locale = ficheLocale(id);
  const demande = !navigator.onLine && (locale || hors) ? null : ficheDuServeur(id);
  try {
    if (!demande) throw new Error("hors ligne");
    return mettre({ ...locale, ...(await (locale ? Promise.race([demande, new Promise<never>((_, non) => setTimeout(() => non(new Error("lent")), ATTENTE_FICHE))]) : demande)) });
  } catch (e) {
    // (fiche fusionnée ou supprimée depuis, ou trouvée avec le réseau et le réseau a coupé : rien
    // n'est ajouté, l'écran dit pourquoi ; toute la fiche se remplissait sinon pour rien)
    if (refusParServeur(e)) return (e as Error).message;
    if (locale) {
      mettre(locale);
      // (la réponse arrive après : les marques « déjà pris » s'ajoutent, rien de ce qui est saisi ne change)
      demande?.then((f) => setEtat((x) => ({ ...x, lignes: x.lignes.map((l) => (l.cle === `a${id}` && l.rattacher ? { ...l, piecesPrises: f.piecesPrises ?? l.piecesPrises } : l)) }))).catch(() => undefined);
      return null;
    }
    if (!hors) return "Le réseau a coupé : réessayez dans un instant.";
    // (tout ce que la liste nationale connaît : naissance, genre, grade, matricule)
    return mettre({
      id: hors[0],
      nomComplet: hors[1],
      statut: hors[5],
      matricule: hors[3],
      donnees: { NOMS_PRENOMS: hors[1], ...(hors[4] ? { DATE_NAISSANCE: hors[4] } : {}), ...(hors[6] ? { GENRE: hors[6] } : {}), ...(hors[7] ? { GRADE: hors[7] } : {}), ...(hors[3] ? { MATRICULE_SOLDE: hors[3] } : {}) },
    });
  }
}

/** Sous le nom d'un agent qu'on ajoute : ceux qui lui ressemblent déjà (on ne crée pas deux fois la même personne). */
function DejaConnus({ ligne, etat, setEtat, enLigne }: { ligne: Ligne; etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; enLigne: boolean }) {
  const q = (ligne.valeurs.NOMS_PRENOMS ?? "").trim() || (ligne.valeurs.MATRICULE_SOLDE ?? "").trim();
  const { ici, dansAnnuaire, resultats, cherche } = useDejaConnus(q, etat, enLigne);
  const p = etat.paquet;
  const [rate, setRate] = useState<string | null>(null);
  const rattacher = (id: number, nom: string, hors?: LigneAnnuaire, ou?: OuLeMettre) => rattacherAgent(setEtat, ligne.cle, id, hors, ou).then((raison) => setRate(raison && `${nom} n’est pas ajouté(e). ${raison}`));
  if (!ici.length && !dansAnnuaire.length && !resultats.length && !cherche) return null;
  return (
    <div className="space-y-1.5 rounded-xl bg-or-50 p-2.5 text-[13px] ring-1 ring-or-300">
      <div className="font-semibold text-or-900">Existe peut-être déjà. Si c’est lui, touchez « Il travaille ici » (ne le créez pas deux fois) :</div>
      {ici.map((l) => (
        <div key={l.cle} className="flex items-center gap-2 rounded-lg bg-marque-50 px-3 py-1.5">
          <CheckCircle2 className="size-4 text-marque-600" /> <strong>{l.valeurs.NOMS_PRENOMS}</strong> est déjà dans la liste d’ici : retirez cette nouvelle ligne et complétez la sienne.
        </div>
      ))}
      {dansAnnuaire.map((l) => (
        <div key={`an${l[0]}`} data-resultat={l[0]} className="flex flex-col gap-2 rounded-lg bg-white px-3 py-2 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <strong>{l[1]}</strong>{" "}
            <span className="text-zinc-500">
              · {l[2] ?? "sans école"}
              {l[8] && l[8] !== p.ecole.departementId ? ` (${nomDepartement(l[8])})` : ""}
              {l[4] ? ` · né(e) le ${l[4].split("-").reverse().join("/")}` : ""}
              {l[3] ? ` · ${l[3]}` : ""}
            </span>
          </span>
          <ChoixRattachement nom={l[1]} ailleurs={[l[2], l[8] ? nomDepartement(l[8]) : null].filter(Boolean).join(" · ") || null} ici={() => rattacher(l[0], l[1], l)} aussi={() => rattacher(l[0], l[1], l, "AUSSI")} attend={(id) => rattacher(l[0], l[1], l, id)} paquet={p} />
        </div>
      ))}
      {resultats.map((r) => (
        <div key={r.id} data-resultat={r.id} className="flex flex-col gap-2 rounded-lg bg-white px-3 py-2 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <strong>{r.nomComplet}</strong> <span className="text-zinc-500">· {r.structureNom ?? "sans école"}{r.matricule ? ` · ${r.matricule}` : ""}</span>
          </span>
          <ChoixRattachement nom={r.nomComplet} ailleurs={r.structureNom} ici={() => rattacher(r.id, r.nomComplet)} aussi={() => rattacher(r.id, r.nomComplet, undefined, "AUSSI")} attend={(id) => rattacher(r.id, r.nomComplet, undefined, id)} paquet={p} />
        </div>
      ))}
      {cherche && <p className="text-zinc-500">Recherche dans la base…</p>}
      {rate && <Alerte>{rate}</Alerte>}
      <p className="text-[12px] text-or-800">Ce n’est aucun d’eux ? Continuez la ligne, puis « Enregistrer ».</p>
    </div>
  );
}

/**
 * Sous la liste, quand on cherche un nom (17/12/2026) : les agents d'ailleurs qui ressemblent, pris
 * dans tout ce que l'appareil connaît (liste nationale) puis dans la base avec le réseau.
 */
function TrouvesAilleurs({ q, etat, setEtat, enLigne, apres }: { q: string; etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; enLigne: boolean; apres: (nom: string) => void }) {
  const { dansAnnuaire, resultats, cherche } = useDejaConnus(q, etat, enLigne, 8);
  const p = etat.paquet;
  const [rate, setRate] = useState<string | null>(null);
  const rattacher = (id: number, nom: string, hors?: LigneAnnuaire, ou?: OuLeMettre) => rattacherAgent(setEtat, "", id, hors, ou).then((raison) => (raison ? setRate(`${nom} n’est pas ajouté(e). ${raison}`) : apres(nom)));
  if (!dansAnnuaire.length && !resultats.length && !cherche) return enLigne ? null : <p className="px-1 text-[12px] text-zinc-500">Ailleurs sur l’appareil : personne ne ressemble à « {q.trim()} ».</p>;
  return (
    <div className="space-y-1.5 rounded-2xl bg-zinc-50 p-2.5 text-[13px] ring-1 ring-zinc-200">
      <div className="px-1 font-semibold text-zinc-700">Ailleurs dans la base</div>
      {dansAnnuaire.map((l) => (
        <div key={`an${l[0]}`} data-resultat={l[0]} className="flex flex-col gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-zinc-100 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <strong className="text-[14px]">{l[1]}</strong>{" "}
            <span className="text-zinc-500">
              · {l[2] ?? "sans école"}
              {l[8] && l[8] !== p.ecole.departementId ? ` (${nomDepartement(l[8])})` : ""}
              {l[3] ? ` · ${l[3]}` : ""}
            </span>
          </span>
          <ChoixRattachement nom={l[1]} ailleurs={[l[2], l[8] ? nomDepartement(l[8]) : null].filter(Boolean).join(" · ") || null} ici={() => rattacher(l[0], l[1], l)} aussi={() => rattacher(l[0], l[1], l, "AUSSI")} attend={(id) => rattacher(l[0], l[1], l, id)} paquet={p} />
        </div>
      ))}
      {resultats.map((r) => (
        <div key={r.id} data-resultat={r.id} className="flex flex-col gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-zinc-100 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <strong className="text-[14px]">{r.nomComplet}</strong> <span className="text-zinc-500">· {r.structureNom ?? "sans école"}{r.matricule ? ` · ${r.matricule}` : ""}</span>
          </span>
          <ChoixRattachement nom={r.nomComplet} ailleurs={r.structureNom} ici={() => rattacher(r.id, r.nomComplet)} aussi={() => rattacher(r.id, r.nomComplet, undefined, "AUSSI")} attend={(id) => rattacher(r.id, r.nomComplet, undefined, id)} paquet={p} />
        </div>
      ))}
      {cherche && <p className="px-1 text-zinc-500">Recherche dans la base…</p>}
      {rate && <Alerte>{rate}</Alerte>}
      <p className="px-1 text-[12px] text-zinc-500">
        « Il travaille ici » le met dans la liste de {(p.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT" ? "cette école" : "cette structure"}.
        {dispositionsDe(p).length > 0 && " « À la disposition de… » : il n’a plus de poste et attend une affectation."}
      </p>
    </div>
  );
}

/** La croix rouge d'une ligne qu'on ajoute : on demande d'abord (ce qui a été saisi serait perdu). */
function RetirerLigne({ ligne, setEtat, grand }: { ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; grand?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button
        type="button"
        title="Retirer cette ligne"
        aria-label="Retirer cette ligne"
        onClick={() => setOuvert(true)}
        className={cx("inline-flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg font-medium text-rouge-600 hover:bg-rouge-50", grand ? "h-10 px-3 text-[14px] ring-1 ring-rouge-200" : "size-8")}
      >
        <X className="size-5" />
        {grand && "Retirer cette ligne"}
      </button>
      {ouvert && (
        <Modale titre="Retirer cette ligne ?" ouverte fermer={() => setOuvert(false)}>
          <p className="text-[14px]">
            Voulez-vous vraiment retirer cette ligne{ligne.valeurs.NOMS_PRENOMS ? ` (« ${ligne.valeurs.NOMS_PRENOMS} »)` : ""} ? Ce qui a été saisi sera perdu.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Bouton onClick={() => setOuvert(false)}>Non, garder</Bouton>
            <Bouton variante="danger" onClick={() => retirer(setEtat, ligne.cle)}>
              Oui, retirer
            </Bouton>
          </div>
        </Modale>
      )}
    </>
  );
}

/** « Annuler ce que j'ai saisi » : on demande d'abord, toute la saisie de la fiche partait d'un doigt (27/12/2026). */
function AnnulerSaisie({ ligne, setEtat, grand }: { ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; grand?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button
        type="button"
        title="Annuler ce que vous avez saisi sur cette ligne (elle revient comme dans la base)"
        onClick={() => setOuvert(true)}
        className={cx("cursor-pointer underline hover:text-rouge-600", grand ? "text-[13px] text-zinc-600" : "ml-2 text-[12px] text-zinc-500")}
      >
        {grand ? "Annuler ce que j’ai saisi pour cet agent" : "annuler"}
      </button>
      {ouvert && (
        <Modale titre="Annuler votre saisie ?" ouverte fermer={() => setOuvert(false)}>
          <p className="text-[14px]">
            {ligne.origine.NOMS_PRENOMS || "Cette fiche"} : tout ce que vous avez saisi et pas encore envoyé sera effacé, la fiche revient comme dans la base.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Bouton onClick={() => setOuvert(false)}>Non, garder</Bouton>
            <Bouton variante="danger" onClick={() => (annulerLigne(setEtat, ligne.cle), setOuvert(false))}>
              Oui, annuler
            </Bouton>
          </div>
        </Modale>
      )}
    </>
  );
}

/** Peut être retiré d'ici : un agent de la liste (pas une ligne qu'on ajoute, ni quelqu'un qui vient seulement « aussi »). */
// (pas encore envoyé : la ligne se retire dans sa fiche)
const peutSeRetirer = (l: Ligne) => l.agentId !== null && !l.nouveau && !l.brouillon && !l.rattacher && !l.retire;

const MOTIFS_RETRAIT: { code: "PARTI" | "INCONNU"; libelle: string; aide: string }[] = [
  { code: "PARTI", libelle: "Ne travaille plus ici", aide: "muté, retraité, parti…" },
  { code: "INCONNU", libelle: "Personne ne le connaît ici", aide: "jamais venu, inconnu" },
];

/** De quoi ne pas confondre deux personnes du même nom : fonction, matricule, naissance. */
const quiEst = (l: Ligne) => {
  const n = l.valeurs.DATE_NAISSANCE ?? "";
  return [fonctionIci(l) || l.valeurs.FONCTION, l.valeurs.MATRICULE_SOLDE, /^\d{4}-\d{2}-\d{2}/.test(n) ? `né(e) le ${n.slice(0, 10).split("-").reverse().join("/")}` : ""].filter(Boolean).join(" · ");
};

/** « Retirer des agents » : on coche (la ligne ou la case), puis le bouton rouge « Retirer ». */
function ChoixRetrait({ lignes, choisis, setChoisis, setEtat, laStructure, paquet }: { lignes: Ligne[]; choisis: Set<string>; setChoisis: (s: Set<string> | null) => void; setEtat: (f: (e: Etat) => Etat) => void; laStructure: string; paquet: Paquet }) {
  const [motif, setMotif] = useState<"PARTI" | "INCONNU" | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [q, setQ] = useState("");
  const basculer = (cle: string) => {
    const n = new Set(choisis);
    if (n.has(cle)) n.delete(cle);
    else n.add(cle);
    setChoisis(n);
  };
  const vues = q.trim().length >= 2 ? chercher(q, lignes.map((l) => ({ item: l, prepare: preparer(l.valeurs.NOMS_PRENOMS ?? "") })), 50).map((x) => x.item) : lignes;
  const chefs = lignes.filter((l) => choisis.has(l.cle) && posteVacant(paquet, l));
  const retirerChoisis = () => {
    if (!motif) return;
    const texte = MOTIFS_RETRAIT.find((m) => m.code === motif)!.libelle;
    setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (choisis.has(l.cle) ? { ...l, retire: true, presence: motif, presenceLe: new Date().toISOString(), observation: l.observation || texte } : l)) }));
    setConfirmer(false);
    setChoisis(null);
  };
  return (
    <div className="space-y-2">
      <div className="rounded-xl bg-rouge-50 px-3 py-2 text-[14px] text-rouge-900 ring-1 ring-rouge-200">
        Touchez les agents qui ne sont <strong>pas</strong> ici, puis le bouton rouge « Retirer ».
      </div>
      {lignes.length > 12 && <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un nom dans la liste" className="h-11 w-full text-[15px]" aria-label="Chercher un nom" />}
      <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        {vues.map((l) => {
          const oui = choisis.has(l.cle);
          return (
            <li key={l.cle}>
              <label className={cx("flex cursor-pointer items-center gap-3 px-3 py-3", oui ? "bg-rouge-50" : "hover:bg-zinc-50")}>
                <input type="checkbox" checked={oui} onChange={() => basculer(l.cle)} className="size-5 shrink-0 accent-rouge-600" />
                <span className="min-w-0 flex-1">
                  <span className={cx("block text-[15px] font-medium", oui && "text-rouge-800 line-through decoration-rouge-400")}>{l.valeurs.NOMS_PRENOMS || "?"}</span>
                  <span className="block text-[12px] text-zinc-500">{quiEst(l)}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {/* (en bas de l'écran, toujours sous le pouce) */}
      <div className="sticky bottom-2 z-10 flex items-center justify-end gap-2 rounded-2xl bg-white/95 p-2 shadow-lg ring-1 ring-zinc-200 backdrop-blur">
        <Bouton onClick={() => setChoisis(null)}>Annuler</Bouton>
        <button type="button" disabled={!choisis.size} onClick={() => setConfirmer(true)} className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-rouge-600 px-5 text-[15px] font-semibold text-white hover:bg-rouge-700 disabled:cursor-not-allowed disabled:bg-zinc-300">
          <UserMinus className="size-5" /> Retirer{choisis.size ? ` (${choisis.size})` : ""}
        </button>
      </div>
      {confirmer && (
        <Modale titre={`Retirer ${choisis.size} agent(s) de ${laStructure} ?`} ouverte fermer={() => setConfirmer(false)}>
          <div className="space-y-3 text-[14px]">
            <p>Pourquoi ?</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {MOTIFS_RETRAIT.map((m) => (
                <button
                  key={m.code}
                  type="button"
                  onClick={() => setMotif(m.code)}
                  className={cx("cursor-pointer rounded-xl border-2 px-3 py-3 text-left", motif === m.code ? "border-rouge-600 bg-rouge-50" : "border-zinc-200 hover:bg-zinc-50")}
                >
                  <span className="block text-[15px] font-semibold">{m.libelle}</span>
                  <span className="block text-[12px] text-zinc-500">{m.aide}</span>
                </button>
              ))}
            </div>
            {lignes.some((l) => choisis.has(l.cle) && !l.aussi) && (
              <p className="text-[12px] text-zinc-500">À l’envoi, ils passent « à la disposition » de la DDEPPSA de leur département (de la DGRHAS pour l’administration centrale). La DGRHAS peut annuler.</p>
            )}
            {chefs.map((l) => (
              <p key={l.cle} className="font-medium text-rouge-700">
                {l.valeurs.NOMS_PRENOMS || "?"} : {posteVacant(paquet, l).replace("Son", "son")}
              </p>
            ))}
            {lignes.some((l) => choisis.has(l.cle) && l.aussi) && <p className="text-[12px] text-zinc-500">Celui qui « travaille aussi ici » garde son école : il quitte seulement cette liste.</p>}
            <div className="flex justify-end gap-2">
              <Bouton onClick={() => setConfirmer(false)}>Non</Bouton>
              <Bouton variante="danger" disabled={!motif} onClick={retirerChoisis}>
                Oui, retirer
              </Bouton>
            </div>
          </div>
        </Modale>
      )}
    </div>
  );
}

/** Les agents retirés, en attente d'envoi : on peut encore les remettre. */
function Retires({ lignes, setEtat }: { lignes: Ligne[]; setEtat: (f: (e: Etat) => Etat) => void }) {
  if (!lignes.length) return null;
  const remettre = (cle: string) => setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === cle ? { ...l, retire: false, presence: "", observation: "", ...SANS_PRECISION, presenceLe: undefined } : l)) }));
  return (
    <div className="space-y-1.5 rounded-2xl bg-rouge-50 p-3 text-[13px] ring-1 ring-rouge-200">
      <div className="font-semibold text-rouge-800">Retirés ({lignes.length}) : ils partent avec « Envoyer ».</div>
      {lignes.map((l) => (
        <div key={l.cle} className="flex items-center gap-2">
          <UserMinus className="size-4 shrink-0 text-rouge-600" />
          <span className="min-w-0 flex-1">
            <strong>{l.valeurs.NOMS_PRENOMS || "?"}</strong> · {libellePresence(l.presence || "").toLowerCase()}
          </span>
          <button type="button" onClick={() => remettre(l.cle)} className="cursor-pointer font-medium text-marque-700 hover:underline">
            Remettre
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Un agent d'ailleurs trouvé dans cette école : il y est passé (sa fiche vient ici), il partage son
 * temps entre son école et celle-ci (sa fiche ne bouge pas), ou il n'a plus de poste et attend une
 * affectation (sa fiche passe à la DGRHAS ou à la DDEPPSA, 28/12/2026).
 */
function ChoixRattachement({ ici, aussi, attend, paquet, nom, ailleurs }: { ici: () => Promise<void>; aussi: () => Promise<void>; attend: (id: number) => Promise<void>; paquet: Paquet; nom: string; ailleurs: string | null }) {
  // « Aussi ici » : on montre d'abord où il travaille déjà, puis Annuler ou Valider (18/12/2026)
  const [voir, setVoir] = useState(false);
  const [sansPoste, setSansPoste] = useState(false);
  // (sa fiche arrive du serveur : le bouton tourne pendant ce temps)
  const [arrive, setArrive] = useState(false);
  const dispositions = dispositionsDe(paquet);
  return (
    <span className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
      <Bouton onClick={ici} title="Il a quitté son ancienne école : sa fiche sera rattachée à celle-ci à l’envoi (pas de nouvelle fiche)">
        <Plus /> Travaille ici
      </Bouton>
      <Bouton variante="discret" onClick={() => setVoir(true)} title="Il travaille dans deux structures (la sienne et celle-ci) : sa structure ne change pas">
        Aussi ici (2 écoles)
      </Bouton>
      {dispositions.length > 0 && (
        <Bouton variante="discret" className="col-span-2" chargement={arrive} onClick={() => setSansPoste(true)} title="Il n’a plus de poste (relevé de ses fonctions…) et attend une affectation">
          À la disposition de…
        </Bouton>
      )}
      {sansPoste && (
        <FeuilleBas titre="À la disposition de…" fermer={() => setSansPoste(false)}>
          <div className="space-y-3 pb-2">
            <div>
              <div className="text-[15px] font-semibold text-encre">{nom}</div>
              <div className="text-[13px] text-zinc-500">{ailleurs ? `Il était à : ${ailleurs}` : "Aucune structure notée jusqu’ici"}</div>
            </div>
            <GroupeDisposition
              liste={dispositions}
              departementId={paquet.ecole.departementId}
              actuel={null}
              choisir={(id) => {
                setSansPoste(false);
                setArrive(true);
                void attend(id).finally(() => setArrive(false));
              }}
            />
          </div>
        </FeuilleBas>
      )}
      {voir && (
        <Modale titre="Il travaille aussi ici ?" ouverte fermer={() => setVoir(false)}>
          <div className="space-y-3 text-[14px]">
            <p className="font-semibold text-encre">{nom}</p>
            <div className="rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
              <div className="text-[12px] text-zinc-500">Il est déjà à</div>
              <div className="mt-0.5 flex items-start gap-2 font-medium text-encre">
                <Building2 className="mt-0.5 size-4 shrink-0 text-marque-600" />
                {ailleurs ?? "aucune structure notée"}
              </div>
            </div>
            <p className="text-[13px] text-zinc-600">Il y reste. Il sera noté ici en plus (vacations, heures de cours…).</p>
            <div className="flex justify-end gap-2">
              <Bouton onClick={() => setVoir(false)}>Annuler</Bouton>
              <Bouton variante="principal" onClick={() => aussi().finally(() => setVoir(false))}>
                <CheckCircle2 /> Valider
              </Bouton>
            </div>
          </div>
        </Modale>
      )}
    </span>
  );
}

/* ------------------------------ Une case ------------------------------ */

const NATURES_RECRUTEMENT: Record<string, string> = { ARRETE: "Arrêté", DECRET: "Décret", NOTE_SERVICE: "Note de service" };
const REFERENCES = ["TEXTE_RECRUTEMENT", "NOTE_AFFECTATION", "REFERENCE_PRESENCE"];
/** La nature déjà écrite si elle se lit (« Note »…), sinon celle d'habitude. */
const natureEcrite = (v: string, habitude: string) => {
  const r = lireReference(v);
  return r.numero ? r.nature || habitude : habitude;
};
/** Ce que l'application écrit elle-même dans cette référence ; les lettres, jamais proposées, se lisent sur le papier (23/12/2026). */
function referenceDe(code: string, l: Ligne): { nature: string; aide?: string } {
  const v = l.valeurs[code] ?? "";
  if (code === "REFERENCE_PRESENCE") return { nature: natureEcrite(v, "") };
  if (code === "NOTE_AFFECTATION") return { nature: natureEcrite(v, "Note de service") };
  const choisie = l.valeurs.NATURE_TEXTE_RECRUTEMENT ?? "";
  const nature = NATURES_RECRUTEMENT[choisie] ?? (choisie || natureEcrite(v, ""));
  return { nature, aide: nature ? undefined : "Choisissez la nature du texte juste au-dessus : elle s’écrit ici toute seule." };
}

/** La nature du texte de recrutement : celle choisie, sinon celle que dit la référence (la DGRHAS la remplit de même à l'envoi). */
function natureDuTexte(l: Ligne): string {
  const lue = lireReference(l.valeurs.TEXTE_RECRUTEMENT ?? "").nature.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  return l.valeurs.NATURE_TEXTE_RECRUTEMENT || (lue.startsWith("ARRETE") ? "ARRETE" : lue.startsWith("DECRET") ? "DECRET" : lue.startsWith("NOTE") ? "NOTE_SERVICE" : "");
}

/** La nature du texte de recrutement choisie commence sa référence (celle des notes s'écrit toute seule : elle ne compte pas). */
const natureChoisie = (c: Colonne, l: Ligne) => c.code === "TEXTE_RECRUTEMENT" && !!l.valeurs.NATURE_TEXTE_RECRUTEMENT;

/** Ce qui est à revoir dans une rubrique : ce que l'appareil voit, sinon ce que le serveur n'a pas pris (28/12/2026). */
const aRevoir = (c: Colonne, l: Ligne, p: Paquet) => fauteDe(c, l, p) ?? refusDe(l, c.code)?.erreur ?? null;
/** Ce qui ne va pas dans une case remplie : dit en rouge, sans empêcher de continuer (19/12/2026). */
function fauteDe(c: Colonne, l: Ligne, p: Paquet): string | null {
  const v = (l.valeurs[c.code] ?? "").trim();
  // Nature, numéro, lettres, date : l'un rempli, ceux qui manquent sont à remplir aussi (23/12/2026)
  if (c.code === "NATURE_TEXTE_RECRUTEMENT") return l.valeurs.TEXTE_RECRUTEMENT?.trim() && !natureDuTexte(l) ? "Choisissez la nature du texte : arrêté, décret ou note de service." : null;
  if (REFERENCES.includes(c.code)) {
    const r = lireReference(v);
    return direManquesReference(manquesReference(r, natureChoisie(c, l)), r.suite) || null;
  }
  if (estRectificatif(c.code)) return manqueAuRectificatif(v) || null;
  if (!v) return null;
  if (DE_LA_PREMIERE.includes(c.code)) return ((c.code === PREMIERE_PRISE) === (l.valeurs[PREMIERE_PRISE] === "OUI") && alertesDesPrises(l, p)[0]?.texte) || null;
  if (c.type === "EMAIL") return emailFaux(v) ? "Respectez le format de l’adresse e-mail : nom@exemple.com" : null;
  // (le serveur le refuse : dit ici, l'agent ne revient plus « à corriger » après l'envoi, 27/12/2026)
  if (c.type === "TELEPHONE") return telephoneFaux(v) ? "Numéro incomplet ou trop long : 9 chiffres au Congo (ex. 06 649 12 52)." : null;
  if (c.code === "MATRICULE_SOLDE") return matriculeFaux(v) ? "Le matricule solde se termine toujours par une lettre." : null;
  if (c.code !== "NOMBRE_ENFANTS" || !p.colonnes.some((x) => x.code === "ENFANTS")) return null;
  const n = Number(v);
  const saisis = lireEnfants(l.valeurs.ENFANTS ?? "").length;
  if (n === saisis || !Number.isFinite(n)) return null;
  if (n < saisis) return `${saisis} enfant${saisis > 1 ? "s sont saisis" : " est saisi"} plus bas : mettez le nombre exact.`;
  return saisis ? `Supérieur aux enfants saisis plus bas (${saisis}) : mettez le nombre exact.` : `Aucun enfant saisi plus bas : ajoutez-${n > 1 ? "les" : "le"}, ou mettez le nombre exact.`;
}

/** Une case à taper ; ce qui ne va pas se dit en petit, dessous, une fois sorti de la case. */
function SaisieSignalee({ message, classe, classeFausse, petit, ...props }: React.ComponentProps<"input"> & { message: string | null; classe: string; classeFausse: string; petit?: boolean }) {
  const [dedans, setDedans] = useState(false);
  const dire = !!message && !dedans;
  return (
    <>
      <input {...props} className={dire ? classeFausse : classe} aria-invalid={dire || undefined} onFocus={() => setDedans(true)} onBlur={() => setDedans(false)} />
      {dire && (
        <span role="alert" className={cx("mt-1 block leading-snug font-normal text-rouge-700", petit ? "text-[11px]" : "text-[12px]")}>
          {message}
        </span>
      )}
    </>
  );
}

/** Ce qu'une case peut faire de plus : scanner la pièce qui va avec, proposer les listes des autres rubriques. */
interface OutilsCase {
  paquet: Paquet;
  /** Son lieu de travail, pour sa fonction ; et celui qui y est déjà responsable. */
  lieu: LieuFonction;
  autreChef: string | null;
  actes: (type: string) => ActesLignes | undefined;
  grades: Proposition[];
  specialites: Proposition[];
  setEtat: (f: (e: Etat) => Etat) => void;
}
const autreChefDe = (p: Paquet, l: Ligne, lignes: Ligne[]) => chefsDesBureaux(p, lignes).get(bureauDe(p, l))?.find((x) => x.cle !== l.cle)?.valeurs.NOMS_PRENOMS ?? null;
function outilsDe(p: Paquet, l: Ligne, setEtat: (f: (e: Etat) => Etat) => void, autreChef: string | null): OutilsCase {
  return {
    paquet: p,
    lieu: lieuDe(p, l),
    autreChef,
    actes: (type) => actesDe(p, l, setEtat, type),
    grades: p.colonnes.find((x) => x.code === "GRADE")?.choix ?? [],
    specialites: p.colonnes.find((x) => x.code === "SPECIALITE")?.choix ?? [],
    setEtat,
  };
}

/** Rubriques à plusieurs boutons : leur titre n'est pas une étiquette (la toucher n'ouvre rien). */
const estComposee = (c: Colonne) => c.type === "TABLEAU" || c.type === "DATE" || REFERENCES.includes(c.code) || estRectificatif(c.code) || c.code === "SITUATION_MATRIMONIALE" || c.code === PREMIERE_PRISE;
/** Ce qu'il faut écrire, dit sous la case, pour les rubriques que l'on confond (19/12/2026) : selon qu'il enseigne ou non, et là où il travaille. */
function aideCase(c: Colonne, l: Ligne, lieu: LieuFonction): string | null {
  if (c.code === "FONCTION") return "Son métier : enseignant, secrétaire, gardien…";
  // À la disposition (28/12/2026) : ce qui se remplit autrement quand on n'a pas de poste
  if (dispoDe(l) !== null) {
    if (c.code === NOTE_AFFECTATION) return "La note qui l’a mis à la disposition, s’il l’a.";
    if (c.code === "CYCLE") return "Le cycle où il travaillait.";
  }
  if (c.code === "CYCLE")
    return lieu.type === "ETABLISSEMENT"
      ? "Le cycle de l’école, pour tous ceux qui y travaillent : enseignant, économe, surveillant…"
      : lieu.type === "INSPECTION" && lieu.cycle
        ? "Le cycle dont s’occupe l’inspection, pour tous ceux qui y travaillent."
        : "« Administration » : il ne travaille pas dans une école.";
  if (c.code === "CYCLE_DIPLOME") {
    const propose = cycleDuDiplome(c.parDiplome, l.valeurs.DIPLOME_PRO);
    const choisi = l.valeurs.CYCLE_DIPLOME;
    if (propose && choisi && choisi !== propose) return `Choisi à la main : d’après la table des diplômes, c’est « ${c.options.find((o) => o.code === propose)?.libelle ?? propose} ».`;
    if (propose && choisi) return "Mis d’après son diplôme : choisissez-en un autre s’il ne convient pas. Ce n’est pas le cycle où il travaille.";
    return !choisi && /^CFEE?N/i.test(l.valeurs.DIPLOME_PRO ?? "") ? "Le CFEEN existe en primaire et en préscolaire : choisissez le sien." : "Le cycle de ce diplôme, pas celui où il travaille.";
  }
  if (c.code === "SPECIALITE") {
    const oui = enseigne(fonctionIci(l));
    if (oui === null) return "Ce qu’il enseigne : maths, français, primaire… S’il n’enseigne pas : son domaine de travail (administration, secrétariat…). Ce n’est pas son diplôme.";
    return oui ? "Ce qu’il enseigne : maths, français, primaire… Ce n’est pas son diplôme." : "Son domaine de travail : administration, secrétariat, surveillance… Ce n’est pas son diplôme.";
  }
  // La date de la dernière promotion et les grades successifs : l'une suit l'autre (22/12/2026)
  const derniere = c.code === "DATE_GRADE" || c.code === "PROMOTIONS" ? dateDeLaDerniereLigne(l.valeurs.PROMOTIONS) : "";
  const suit = !!derniere && jourDe(l.valeurs.DATE_GRADE) === derniere && "DATE_GRADE" in l.valeurs;
  if (c.code === "DATE_GRADE")
    return suit
      ? "Prise de la ligne la plus récente de « Grade et échelon successifs », plus bas. Pour la changer, corrigez cette ligne."
      : "La date d’effet (« pour compter du ») sur l’arrêté de sa dernière promotion ou de son dernier avancement. Elle suit toute seule la ligne la plus récente des grades successifs.";
  if (c.code === "PROMOTIONS" && suit) return `La plus récente (${jour(derniere)}) donne aussi la date de sa dernière promotion, plus haut.`;
  if (c.code === "AFFECTATIONS_SUCCESSIVES") return "Celles d’avant. La note d’affectation actuelle, plus haut, n’est pas à retaper ici.";
  if (c.code === "NOMINATIONS") return "S’il a été nommé à un poste : directeur, économe, chef de bureau… Celui d’aujourd’hui aussi.";
  return null;
}
/** Les rubriques dont le nom seul ne suffit pas (un nom changé par la DGRHAS reste le sien). */
const NOMS_CASES: Record<string, { defaut: string; nom: string }> = {
  SPECIALITE: { defaut: "Spécialité", nom: "Spécialité d’enseignement ou de service" },
  CYCLE: { defaut: "Cycle", nom: "Cycle où il travaille" },
  TEXTE_RECRUTEMENT: { defaut: "Texte de recrutement ou d’affectation (référence)", nom: "Texte de recrutement / d’intégration (référence)" },
  DATE_PRISE_SERVICE: { defaut: "Date de prise de service", nom: "Date de prise de service actuelle" },
  AFFECTATIONS_SUCCESSIVES: { defaut: "Affectations successives (une ligne chacune)", nom: "Affectations successives" },
  NOMINATIONS: { defaut: "Nominations successives (une ligne chacune)", nom: "Nominations successives" },
};
const nomCase = (c: Colonne) => (NOMS_CASES[c.code]?.defaut === c.libelle ? NOMS_CASES[c.code].nom : c.libelle);
/** Le nom de la rubrique, pour cet agent : « Série du baccalauréat » ou « Spécialité du diplôme » ; jamais confondues avec ce qu'il enseigne. */
const libelleCase = (c: Colonne, l: Ligne) =>
  c.code === "SPECIALITE" && c.libelle === NOMS_CASES.SPECIALITE.defaut && enseigne(fonctionIci(l)) !== null ? (enseigne(fonctionIci(l)) ? "Spécialité d’enseignement" : "Spécialité de service") :
  c.code === "SPECIALITE_DIPLOME" ? (familleDiplome(l.valeurs.DIPLOME_PRO) === "BAC" ? "Série du baccalauréat" : "Spécialité du diplôme") :
  // (dans une phrase, « il manque : … » : son nom, pas la question)
  c.code === PREMIERE_PRISE && c.libelle === QUESTION_PREMIERE_PRISE ? "Première prise de service" : nomCase(c);

/** Le titre d'une rubrique à l'écran : la question, pour un rectificatif ; ailleurs (ce qui manque, à corriger), son nom. */
const titreRubrique = (c: Colonne, l: Ligne) => (estRectificatif(c.code) ? QUESTION_RECTIFICATIF : c.code === PREMIERE_PRISE ? c.libelle : libelleCase(c, l));

const SANS_CHOIX: Proposition[] = [];
/** S'il n'enseigne pas, les domaines de travail (administration, secrétariat…) passent avant les matières. */
function specialitesPour(liste: Proposition[], fonction: string | undefined) {
  if (enseigne(fonction) !== false) return liste;
  const service = (x: Proposition) => !!x.detail?.startsWith("administration");
  return [...liste.filter(service), ...liste.filter((x) => !service(x))];
}
interface PropsCase {
  c: Colonne;
  ligne: Ligne;
  maj: (v: string) => void;
  manques: boolean;
  grande?: boolean;
  idCase?: string;
  auClavier?: (e: React.KeyboardEvent<HTMLElement>) => void;
  outils: OutilsCase;
}
/** « C'est une autre personne » : ce nom est aussi celui d'un agent de la base, on le garde quand même (la DGRHAS les voit au contrôle). */
const autrePersonne = (setEtat: (f: (e: Etat) => Etat) => void, cle: string) =>
  setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === cle ? { ...l, forcer: true, refuses: Object.fromEntries(Object.entries(l.refuses ?? {}).filter(([k]) => !["NOMS_PRENOMS", "DATE_NAISSANCE"].includes(k))) } : l)) }));
/**
 * Une case et, dessous, ce que le serveur n'a pas pris (28/12/2026) : la raison, et comment en sortir. Elle
 * disparaît dès que la case change.
 */
function Case(props: PropsCase) {
  const { c, ligne, maj, grande, outils } = props;
  const r = refusDe(ligne, c.code);
  if (!r) return <CaseSeule {...props} />;
  const avant = ligne.origine[c.code] ?? "";
  // (dans une étiquette, toucher le bouton n'ouvre pas la case)
  const geste = (libelle: string, faire: () => void) => (
    <button type="button" className={cx("block cursor-pointer rounded-lg font-medium text-marque-800 underline underline-offset-2", grande ? "py-1.5 text-[14px]" : "py-0.5 text-[11px]")} onClick={(e) => (e.preventDefault(), faire())}>
      {libelle}
    </button>
  );
  return (
    <>
      <CaseSeule {...props} />
      <span className={cx("mt-1 block leading-snug font-normal", grande ? "text-[13px]" : "text-[11px]")}>
        {/* (l'e-mail, le téléphone… : la case le dit déjà elle-même) */}
        {!fauteDe(c, ligne, outils.paquet) && (
          <span role="alert" className="block text-rouge-700">
            {r.erreur}
          </span>
        )}
        {r.deja && c.code !== "MATRICULE_SOLDE" && geste("C’est une autre personne : garder ce que j’ai écrit", () => autrePersonne(outils.setEtat, ligne.cle))}
        {avant && c.type !== "TABLEAU" && geste("Remettre ce qui était dans la base", () => maj(avant))}
      </span>
    </>
  );
}
function CaseSeule({ c, ligne, maj, manques, grande, idCase, auClavier, outils }: PropsCase) {
  const v = ligne.valeurs[c.code] ?? "";
  const change = v !== (ligne.origine[c.code] ?? "");
  const manque = manques && !v && obligatoire(c, ligne);
  const classe = (etat: string) => cx("w-full rounded-md border outline-none focus:border-marque-500 focus:bg-white focus:ring-2 focus:ring-marque-200", grande ? "h-11 px-3 text-[15px]" : "h-8 px-1.5 text-[13px]", etat);
  // (15/12/2026 : le rouge pâle ne se voyait pas sur la tablette)
  const rouge = classe("border-2 border-rouge-500 bg-rouge-50");
  const cls = refusDe(ligne, c.code) ? rouge : classe(change ? "border-or-300 bg-or-50" : manque ? "border-2 border-rouge-500 bg-rouge-50 placeholder:text-rouge-600" : grande ? "border-zinc-200 bg-transparent" : "border-transparent bg-transparent");
  const commun = { id: idCase, "data-case": idCase, onKeyDown: auClavier, "aria-label": c.libelle, title: c.aide || c.libelle };
  const choix = { valeur: v, maj, titre: libelleCase(c, ligne), classe: cls, grande: !!grande, commun, manque };
  // Les enfants : une carte par enfant, saisi dans sa fenêtre avec son acte de naissance
  if (c.code === "ENFANTS" && c.type === "TABLEAU") return <CaseEnfants valeur={v} maj={maj} grande={grande} classe={cls} commun={commun} actes={outils.actes(ACTE_ENFANT)} />;
  // Les autres diplômes : de la même façon (25/11/2026)
  if (c.code === "AUTRES_DIPLOMES" && c.type === "TABLEAU") return <CaseDiplomes c={c} valeur={v} maj={maj} grande={grande} classe={cls} commun={commun} specialites={outils.specialites} actes={outils.actes(AUTRE_DIPLOME)} />;
  // Les autres tableaux (grades successifs, affectations et nominations successives, 18/12/2026)
  if (c.type === "TABLEAU") return <CaseTableau c={c} ligne={ligne} maj={maj} grande={grande} classe={cls} commun={commun} outils={outils} />;
  if (aToucher(c.code)) return <ChoixAToucher code={c.code} {...choix} />;
  if (c.code === "PROMOTION_FORMATION") return <ChoixAnnee {...choix} />;
  if (c.code === "SPECIALITE_DIPLOME") return <ChoixListe {...choix} liste={propositionsDiplome(ligne.valeurs.DIPLOME_PRO)} />;
  if (REFERENCES.includes(c.code)) {
    const reference = <CaseReference c={c} ligne={ligne} maj={maj} grande={grande} classe={fauteDe(c, ligne, outils.paquet) ? rouge : cls} commun={commun} manque={manque} change={change} />;
    const note = c.code === NOTE_AFFECTATION && !grande ? outils.actes(NOTE_AFFECTATION) : undefined;
    return note ? <AvecSonPapier titre="Note d’affectation" actes={note}>{reference}</AvecSonPapier> : reference;
  }
  if (estRectificatif(c.code)) {
    const question = <CaseRectificatif c={c} ligne={ligne} maj={maj} grande={grande} classe={fauteDe(c, ligne, outils.paquet) ? rouge : cls} commun={commun} change={change} />;
    const scan = !grande && reponseRectificatif(v) === "OUI" ? outils.actes(c.code) : undefined;
    return scan ? <AvecSonPapier titre="Rectificatif" actes={scan}>{question}</AvecSonPapier> : question;
  }
  // Ce qu'il fait là où il travaille : sa nomination, son métier, puis les fonctions du lieu (19/12/2026)
  if (c.code === "FONCTION_STRUCTURE") return <CaseFonction {...choix} lieu={outils.lieu} parLieu={c.parLieu} postes={c.choix ?? SANS_CHOIX} metier={ligne.valeurs.FONCTION} nomination={ligne.nomination} avant={ligne.rattacher ? ligne.chef : null} autreChef={outils.autreChef} />;
  // Grade, spécialité, métier : choisis dans une liste qui monte du bas, avec une recherche
  // Nationalité, lieu de naissance : proposés par l'application même si l'école a été téléchargée avant
  // le 18/12/2026 (sa fiche n'a pas ces listes) ; une autre valeur reste possible
  if (c.choix?.length || (PROPOSITIONS_TERRAIN[c.code] && c.type === "TEXTE"))
    return (
      <>
        <ChoixListe {...choix} liste={c.choix?.length ? (c.code === "SPECIALITE" ? specialitesPour(c.choix, fonctionIci(ligne)) : c.choix) : PROPOSITIONS_TERRAIN[c.code]} />
        {/* (la rubrique « Fonction dans la structure » retirée du terrain par le DG : on la lit ici) */}
        {c.code === "FONCTION" && ligne.chef && !("FONCTION_STRUCTURE" in ligne.valeurs) && dispoDe(ligne) === null && <PosteDeChef poste={ligne.chef} />}
      </>
    );
  // Le diplôme actuel : la liste, puis « Autre (à écrire) », comme dans « Autres diplômes » (23/12/2026)
  if (c.code === "DIPLOME_PRO" && c.type === "LISTE") return <CaseDiplomeActuel c={c} valeur={v} maj={maj} grande={!!grande} classe={cls} commun={commun} />;
  if (c.type === "LISTE" && c.code === "NATURE_TEXTE_RECRUTEMENT") {
    const faute = fauteDe(c, ligne, outils.paquet);
    const nature = natureDuTexte(ligne);
    return (
      <>
        <select {...commun} className={faute ? rouge : cls} aria-invalid={!!faute || undefined} value={nature} onChange={(e) => maj(e.target.value)}>
          <option value="">—</option>
          {nature && !c.options.some((o) => o.code === nature) && <option value={nature}>{nature}</option>}
          {c.options.map((o) => (
            <option key={o.code} value={o.code}>
              {o.libelle}
            </option>
          ))}
        </select>
        {faute && (
          <span role="alert" className={cx("mt-1 block leading-snug font-normal text-rouge-700", grande ? "text-[12px]" : "text-[11px]")}>
            {faute}
          </span>
        )}
      </>
    );
  }
  if (c.code === PREMIERE_PRISE && grande) return <QuestionPremierePrise ligne={ligne} outils={outils} commun={commun} manque={manque} />;
  if (c.type === "LISTE") {
    const liste = (
      <select {...commun} className={cls} value={v} onChange={(e) => maj(e.target.value)}>
        <option value="">—</option>
        {/* (une ancienne écriture hors de la liste, « BAC BG » : on la voit, elle est gardée) */}
        {v && !c.options.some((o) => o.code === v) && <option value={v}>{v}</option>}
        {c.options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.libelle}
          </option>
        ))}
      </select>
    );
    return c.code === "SITUATION_MATRIMONIALE" ? <PieceDeSituation ligne={ligne} outils={outils} petite={!grande} liste={liste} /> : liste;
  }
  // Sur le téléphone, une date se choisit jour, mois, année, chacun dans sa fenêtre (18/12/2026) ;
  // elle s'enregistre comme avant (AAAA-MM-JJ)
  if (c.type === "DATE" && grande) {
    const date = <ChoixDate valeur={v} maj={maj} titre={libelleCase(c, ligne)} commun={commun} manque={manque} change={change} faux={!!refusDe(ligne, c.code)} naissance={c.code === "DATE_NAISSANCE"} />;
    if (c.code !== DATE_PREMIERE_PRISE) return date;
    return (
      <>
        {date}
        {v ? <AlertesPremierePrise ligne={ligne} outils={outils} /> : <span className="mt-1 block text-[12px] leading-snug font-normal text-zinc-500">{sansDatePremiere(prisesDe(ligne, outils.paquet))}</span>}
      </>
    );
  }
  const saisie = (
    <SaisieSignalee
      {...commun}
      message={fauteDe(c, ligne, outils.paquet)}
      classe={cls}
      classeFausse={rouge}
      petit={!grande}
      // (un numéro déjà là, « 069456723 », se montre espacé lui aussi)
      value={c.type === "TELEPHONE" ? espacerTelephone(v) : v}
      type={c.type === "DATE" ? "date" : c.type === "EMAIL" ? "email" : "text"}
      placeholder={manque ? "À remplir" : undefined}
      inputMode={c.type === "NOMBRE" ? "numeric" : c.type === "TELEPHONE" ? "tel" : c.type === "EMAIL" ? "email" : undefined}
      autoCapitalize={c.code === "MATRICULE_SOLDE" || c.code === "NOMS_PRENOMS" ? "characters" : undefined}
      // Le nom et le matricule solde s'écrivent en majuscules (matricule : 16/12/2026)
      onChange={(e) => (c.type === "TELEPHONE" ? taperTelephone(e, v, maj) : maj(c.code === "NOMS_PRENOMS" || c.code === "MATRICULE_SOLDE" ? e.target.value.toUpperCase() : e.target.value))}
    />
  );
  const prise = c.code === "DATE_PRISE_SERVICE" ? outils.actes(PRISE_SERVICE) : c.code === DATE_PREMIERE_PRISE ? outils.actes(PREMIERE_PRISE) : undefined;
  return prise ? <AvecSonPapier titre={c.code === DATE_PREMIERE_PRISE ? "Première prise de service" : "Prise de service actuelle"} actes={prise}>{saisie}</AvecSonPapier> : saisie;
}
/** Dans la grille, le papier d'une rubrique se scanne à côté d'elle ; sur la fiche, sa carte est juste dessous. */
function AvecSonPapier({ titre, actes, children }: { titre: string; actes: ActesLignes; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      <IconePiece titre={titre} {...actes.icone(0)} petite />
    </div>
  );
}

/** L'acte qui va avec la situation : divorcé (demandé tout de suite, facultatif), marié. */
const ACTES_SITUATION: Record<string, { type: string; titre: string }> = { DIVORCE: { type: ACTE_DIVORCE, titre: "Acte de divorce" }, MARIE: { type: "ACTE_MARIAGE", titre: "Acte de mariage" } };
/**
 * La situation matrimoniale et son acte (19/12/2026) : choisir « Divorcé(e) » ouvre la question.
 * Dans la grille, l'icône à côté permet de revenir scanner plus tard, et devient verte quand l'acte
 * est là ; sur la fiche, la carte de l'acte est juste dessous (20/12/2026).
 */
function PieceDeSituation({ ligne, outils, liste, petite }: { ligne: Ligne; outils: OutilsCase; liste: React.ReactNode; petite: boolean }) {
  const v = ligne.valeurs.SITUATION_MATRIMONIALE ?? "";
  const [vu, setVu] = useState(v);
  const [demande, setDemande] = useState(false);
  const acte = ACTES_SITUATION[v];
  const actes = acte && outils.actes(acte.type);
  if (v !== vu) {
    setVu(v);
    setDemande(v === "DIVORCE" && !!actes && !actes.etat(0));
  }
  if (!petite)
    return (
      <>
        {liste}
        {demande && acte && <FenetrePapier type={acte.type} titre={acte.titre} ligne={ligne} setEtat={outils.setEtat} fermer={() => setDemande(false)} />}
      </>
    );
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">{liste}</div>
      {acte && actes && <IconePiece key={acte.type} titre={acte.titre} detail="Facultatif : vous pourrez le scanner plus tard avec l’icône à côté de la situation." {...actes.icone(0)} demande={demande} fermerDemande={() => setDemande(false)} petite={petite} />}
    </div>
  );
}

/** Une référence d'acte : sur la fiche, ses cases ; dans la grille, un bouton qui les ouvre. */
function CaseReference({ c, ligne, maj, grande, classe, commun, manque, change }: { c: Colonne; ligne: Ligne; maj: (v: string) => void; grande?: boolean; classe: string; commun: Record<string, unknown>; manque: boolean; change: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const v = ligne.valeurs[c.code] ?? "";
  const { nature, aide } = referenceDe(c.code, ligne);
  const cases = (
    <>
      <SaisieReference valeur={v} maj={maj} nature={nature} titre={nomCase(c)} manque={manque} change={change} faux={!!refusDe(ligne, c.code)} commence={natureChoisie(c, ligne)} />
      {aide && <p className="mt-1 text-[12px] font-normal text-zinc-500">{aide}</p>}
    </>
  );
  if (grande) return <div {...commun}>{cases}</div>;
  return (
    <>
      <CaseOuvrir texte={v} vide={manque ? "À remplir" : "Écrire…"} ouvrir={() => setOuverte(true)} classe={classe} grande={false} commun={commun} />
      {ouverte && (
        <FeuilleBas
          titre={nomCase(c)}
          fermer={() => setOuverte(false)}
          pied={
            <Bouton variante="principal" className="h-12 w-full text-[15px]" onClick={() => setOuverte(false)}>
              Terminé
            </Bouton>
          }
        >
          {cases}
        </FeuilleBas>
      )}
    </>
  );
}

/** La note dont le rectificatif corrige une erreur, à la suite de « une erreur de ». */
const NOTES_RECTIFIEES: Record<string, string> = { RECTIFICATIF_RECRUTEMENT: "la note ou du contrat de recrutement", RECTIFICATIF_AFFECTATION: "la note d’affectation" };
/** « Y a-t-il un rectificatif ? » (29/12/2026) : sur la fiche, la question et sa référence ; dans la grille, un bouton qui les ouvre. */
function CaseRectificatif({ c, ligne, maj, grande, classe, commun, change }: { c: Colonne; ligne: Ligne; maj: (v: string) => void; grande?: boolean; classe: string; commun: Record<string, unknown>; change: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const v = ligne.valeurs[c.code] ?? "";
  const question = <SaisieRectificatif valeur={v} maj={maj} de={NOTES_RECTIFIEES[c.code] ?? "cette note"} change={change} faux={!!refusDe(ligne, c.code)} commun={grande ? commun : undefined} />;
  if (grande) return question;
  return (
    <>
      <CaseOuvrir texte={reponseRectificatif(v) === "NON" ? "Non" : rectificatifLisible(v)} vide="Oui ou non ?" ouvrir={() => setOuverte(true)} classe={classe} grande={false} commun={commun} />
      {ouverte && (
        <FeuilleBas
          titre={QUESTION_RECTIFICATIF}
          fermer={() => setOuverte(false)}
          pied={
            <Bouton variante="principal" className="h-12 w-full text-[15px]" onClick={() => setOuverte(false)}>
              Terminé
            </Bouton>
          }
        >
          {question}
        </FeuilleBas>
      )}
    </>
  );
}

/** Ce que la fiche dit de ses prises de service. */
const prisesDe = (l: Ligne, p: Paquet): FicheDesPrises => {
  const lignes = (code: string) => lignesParCode(p.colonnes.find((c) => c.code === code), l);
  return { statut: l.statut, actuelle: l.valeurs.DATE_PRISE_SERVICE, reponse: l.valeurs[PREMIERE_PRISE], premiere: l.valeurs[DATE_PREMIERE_PRISE], recrutement: l.valeurs.DATE_RECRUTEMENT, affectations: lignes("AFFECTATIONS_SUCCESSIVES"), nominations: lignes("NOMINATIONS") };
};
const alertesDesPrises = (l: Ligne, p: Paquet) => alertesPremierePrise(prisesDe(l, p), { reponse: l.origine[PREMIERE_PRISE], actuelle: l.origine.DATE_PRISE_SERVICE });
/** Répondre : « Oui » enlève l'autre date (elle serait fausse) ; « Non » peut venir avec la sienne. */
function repondrePremiere(setEtat: (f: (e: Etat) => Etat) => void, cle: string, reponse: "OUI" | "NON" | "", date: string) {
  ecrireCase(setEtat, cle, PREMIERE_PRISE, reponse);
  ecrireCase(setEtat, cle, DATE_PREMIERE_PRISE, date);
}
/** Ce qui ne va pas avec sa première prise de service : la phrase, et le bouton qui corrige (30/12/2026). */
function AlertesPremierePrise({ ligne, outils }: { ligne: Ligne; outils: OutilsCase }) {
  return alertesDesPrises(ligne, outils.paquet).map((x) => (
    <div key={x.texte} role="alert" className="mt-2 rounded-xl bg-rouge-50 p-3 text-[13px] leading-snug font-normal text-rouge-800 ring-1 ring-rouge-200">
      {x.texte}
      {x.prendre && (
        <button type="button" onClick={() => repondrePremiere(outils.setEtat, ligne.cle, "NON", x.prendre!)} className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-white px-3 text-[14px] font-semibold text-marque-800 ring-1 ring-marque-400 active:bg-marque-50">
          Sa première est le {enJour(x.prendre)}
        </button>
      )}
    </div>
  ));
}
/** « Est-ce sa toute première prise de service ? » : Oui, la date et le scan d'au-dessus servent ; Non, la sienne se demande dessous. */
function QuestionPremierePrise({ ligne, outils, commun, manque }: { ligne: Ligne; outils: OutilsCase; commun: Record<string, unknown>; manque: boolean }) {
  const { setEtat } = outils;
  const reponse = ligne.valeurs[PREMIERE_PRISE] ?? "";
  const date = ligne.valeurs[DATE_PREMIERE_PRISE] ?? "";
  const actuelle = ligne.valeurs.DATE_PRISE_SERVICE ?? "";
  // (« Oui » touché par erreur : la date écrite revient avec « Non »)
  const [gardee, setGardee] = useState(date);
  if (date && date !== gardee) setGardee(date);
  return (
    <div {...commun} className="mt-1 space-y-2 font-normal">
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={QUESTION_PREMIERE_PRISE}>
        {(["OUI", "NON"] as const).map((x) => (
          <button key={x} type="button" aria-pressed={reponse === x} onClick={() => (reponse === x ? repondrePremiere(setEtat, ligne.cle, "", "") : repondrePremiere(setEtat, ligne.cle, x, x === "NON" ? gardee : ""))} className={cx(TUILE(reponse === x), manque && "border-rouge-500")}>
            {x === "OUI" ? "Oui" : "Non"}
          </button>
        ))}
      </div>
      <p className="text-[12px] leading-snug text-zinc-500">
        {reponse === "OUI"
          ? actuelle && !alertesDesPrises(ligne, outils.paquet).length && `Sa première prise de service est donc le ${jourFr(actuelle)}. Rien d’autre à écrire ni à scanner.`
          : reponse === "NON"
            ? "Écrivez la première juste dessous."
            : "Oui : il n’a jamais changé de poste. Non : il en a eu un autre avant. Le temps de volontaire ou de communautaire ne compte pas."}
      </p>
      {reponse === "OUI" && <AlertesPremierePrise ligne={ligne} outils={outils} />}
    </div>
  );
}

/** Le poste de chef de l'agent, écrit par sa nomination : on le voit, il n'y a rien à remplir. */
function PosteDeChef({ poste }: { poste: string }) {
  return <span className="mt-1 block text-[12px] leading-snug font-normal text-zinc-500">Nommé : {poste} (vient de la nomination, rien à remplir)</span>;
}

/* ------------------------------ Déjà dans la base ? ------------------------------ */

/**
 * Le nouvel agent ressemble à quelqu'un de la base (souvent enregistré dans une autre école) : on ne
 * le recrée pas. « C'est lui » le rattache à cette école ; « Ce n'est pas lui » le crée quand même.
 */
function Semblables({ ligne, setEtat }: { ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void }) {
  const cestLui = async (s: Semblable) => {
    // Ses papiers déjà pris (29/12/2026) : pas ceux d'une ligne (l'acte du 2e enfant), saisie ici autrement
    const connu = await ficheDuServeur(s.id).catch(() => ficheLocale(s.id));
    const prises = (connu?.piecesPrises ?? []).filter((c) => !TABLEAU_DE[c.split(":")[0]]);
    setEtat((e) => ({
      ...e,
      lignes: e.lignes.map((l) =>
        l.cle === ligne.cle
          ? { ...l, cle: `a${s.id}`, suiteDe: l.cle, agentId: s.id, nouveau: false, rattacher: true, dirige: connu?.dirige, piecesPrises: [...new Set([...(l.piecesPrises ?? []), ...prises])], statutOrigine: l.statut, origine: {}, semblables: undefined, erreur: undefined, forcer: false }
          : l,
      ),
    }));
  };
  const pasLui = () => setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === ligne.cle ? { ...l, forcer: true, semblables: undefined, erreur: undefined } : l)) }));
  return (
    <div className="mt-1 w-full space-y-1 rounded-lg bg-or-50 p-2 text-[12px] text-or-800">
      <div className="font-medium">Déjà dans la base ? Ne le recréez pas :</div>
      {ligne.semblables!.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1">
            <strong>{s.nomComplet}</strong> · {s.ecole ?? "sans école"}
            {s.dateNaissance ? ` · né(e) le ${s.dateNaissance.split("-").reverse().join("/")}` : ""}
            {s.matricule ? ` · ${s.matricule}` : ""}
          </span>
          <Bouton onClick={() => cestLui(s)}>{dispoDe(ligne) === null ? "C’est lui : il travaille ici" : "C’est lui"}</Bouton>
        </div>
      ))}
      <button type="button" className="cursor-pointer text-[12px] text-zinc-600 underline" onClick={pasLui}>
        Ce n’est pas lui : créer un nouvel agent
      </button>
    </div>
  );
}

/* ------------------------------ Présence constatée ------------------------------ */

/**
 * « Ne travaille plus ici : relevé de ses fonctions » (28/12/2026) : il attend une affectation, à la
 * disposition de la DDEPPSA du département (de la DGRHAS pour l'administration centrale) ; un autre
 * motif, ou un autre constat, et ce n'est plus vrai. On peut toujours le changer juste en dessous.
 */
const releve = (l: Ligne) => l.presence === "PARTI" && /^\s*relev[ée]e? de ses fonctions/i.test(l.observation ?? "");
function suiteDuMotif(p: Paquet, avant: Ligne, apres: Ligne): Ligne {
  if (releve(avant) === releve(apres)) return apres;
  const d = dispositionHabituelle(p);
  if (releve(apres)) return d && dispoDe(apres) === null ? aLaDispositionDe(p, apres, d.id) : apres;
  return apres.dispo === undefined ? apres : avecPoste(p, apres, bureauDe(p, apres));
}
const ecrirePresence = (setEtat: (f: (e: Etat) => Etat) => void, cle: string, v: Presence | "") =>
  setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === cle ? suiteDuMotif(e.paquet, l, { ...l, presence: v, presenceLe: new Date().toISOString(), ...SANS_PRECISION, photos: sansActeDeces(l), erreur: undefined }) : l)) }));

/** Les lignes que l'équipe a fusionnées dans celle-ci, pas encore envoyées. */
const fusionneesIci = (etat: Etat, l: Ligne) => (l.agentId === null ? [] : etat.lignes.filter((x) => x.presence === "DOUBLON" && x.garde?.id === l.agentId));
/** Toucher « Décédé » ou « Même personne » ouvre une fenêtre ; les autres choix s'écrivent tout de suite. */
const ouvreFenetre = (v: Presence | ""): v is "DECEDE" | "DOUBLON" => v === "DECEDE" || v === "DOUBLON";

/** Ce que veut dire chaque constat, rappelé avant de le noter. */
const SENS_CONSTAT: Partial<Record<Presence, string>> = {
  PRESENT: "L’agent est là aujourd’hui. Vous remplirez ensuite sa fiche.",
  ABSENT: "L’agent travaille ici, mais n’est pas là aujourd’hui. Vous direz ensuite pourquoi (congé, maladie…).",
  PARTI: "L’agent ne travaille plus ici (muté, retraité…). À l’envoi, il sort de la liste de cette structure. La DGRHAS peut annuler.",
  INCONNU: "Personne ici ne connaît cet agent. À l’envoi, il sort de la liste de cette structure. La DGRHAS peut annuler.",
  AUSSI_ICI: "L’agent travaille dans deux structures : il reste aussi noté dans l’autre.",
};

/**
 * Chaque constat se confirme avant d'être noté (21/12/2026, demande de la DGRHAS) : un toucher de
 * travers ne sort personne de la liste. « Décédé » et « Même personne » ont déjà leur propre fenêtre.
 */
function ConfirmerConstat({ ligne, choix, setEtat, fermer, paquet }: { ligne: Ligne; choix: Presence | ""; setEtat: (f: (e: Etat) => Etat) => void; fermer: () => void; paquet?: Paquet }) {
  const libelle = choix ? libellePresence(choix) : "";
  const avant = ligne.presence ? libellePresence(ligne.presence) : "";
  const qui = quiEst(ligne);
  const rouge = !choix || choix === "PARTI" || choix === "INCONNU";
  const poste = choix && rouge && paquet ? posteVacant(paquet, ligne) : "";
  const noter = () => {
    ecrirePresence(setEtat, ligne.cle, choix);
    fermer();
  };
  return (
    <Modale titre={choix ? `${libelle} ?` : "Effacer ce constat ?"} ouverte fermer={fermer}>
      <div className="space-y-3 text-[15px]">
        <div className="rounded-xl bg-zinc-50 px-3 py-2.5 ring-1 ring-zinc-200">
          <div className="text-[16px] font-semibold text-encre">{ligne.valeurs.NOMS_PRENOMS || "Agent sans nom"}</div>
          {qui && <div className="text-[13px] text-zinc-500">{qui}</div>}
        </div>
        <p className={cx(rouge ? "text-rouge-800" : "text-zinc-700")}>{choix ? SENS_CONSTAT[choix] : `« ${avant} » sera effacé : il faudra choisir à nouveau.`}</p>
        {poste && <p className="font-semibold text-rouge-800">{poste}</p>}
        {choix && avant && avant !== libelle && <p className="text-[13px] text-zinc-500">Cela remplace « {avant} ».</p>}
        <div className="grid grid-cols-2 gap-2">
          <Bouton className="h-12 px-2 text-[15px] whitespace-nowrap" onClick={fermer}>
            Non, annuler
          </Bouton>
          {/* (rouge plein quand l'agent sort de la liste, ou qu'on efface) */}
          <Bouton variante="principal" className={cx("h-12 px-2 text-[15px] font-semibold whitespace-nowrap", rouge && "bg-rouge-600 shadow-none hover:bg-rouge-700")} onClick={noter}>
            <Check /> {choix ? "Oui, confirmer" : "Oui, effacer"}
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}

/**
 * « Même personne qu'une autre ligne » (19/12/2026) : on tape le nom, la recherche regarde les autres
 * lignes de cette structure (jamais l'agent ouvert). On en coche une ou plusieurs, puis « Fusionner
 * ici » : la fiche ouverte est gardée, les autres y seront fusionnées quand la DGRHAS confirme.
 */
function FenetreMemePersonne({ ligne, etat, setEtat, fermer }: { ligne: Ligne; etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; fermer: () => void }) {
  const avant = fusionneesIci(etat, ligne).map((x) => x.cle);
  const [q, setQ] = useState("");
  const [choisies, setChoisies] = useState<string[]>(avant);
  const autres = etat.lignes.filter((x) => x.cle !== ligne.cle && x.agentId !== null && !x.nouveau && !x.brouillon && !x.retire && x.constat?.presence !== "DOUBLON");
  const nom = ligne.valeurs.NOMS_PRENOMS || "cet agent";
  const cherche = q.trim().length >= 2;
  const trouvees = cherche
    ? chercher(q, autres.map(ligneCherchable), 20, false, 0.45).map((x) => x.item)
    : // Rien de tapé : ceux qui portent le même nom, s'il y en a
      autres.filter((x) => nomCle(x.valeurs.NOMS_PRENOMS).length >= 6 && nomCle(x.valeurs.NOMS_PRENOMS) === nomCle(ligne.valeurs.NOMS_PRENOMS));
  // (ce qui est coché reste visible quand on cherche un autre nom)
  const liste = [...autres.filter((x) => choisies.includes(x.cle)), ...trouvees.filter((x) => !choisies.includes(x.cle))];
  const valider = () => {
    const garde = { id: ligne.agentId as number, nom };
    setEtat((e) => {
      const prises = new Set(choisies);
      const ids = new Set(e.lignes.filter((x) => prises.has(x.cle)).map((x) => x.agentId));
      return {
        ...e,
        lignes: e.lignes.map((x) => {
          if (prises.has(x.cle)) return { ...x, presence: "DOUBLON" as const, presenceLe: new Date().toISOString(), observation: "", ...SANS_PRECISION, garde, photos: sansActeDeces(x), erreur: undefined };
          // Décochée : elle redevient une ligne comme les autres
          if (avant.includes(x.cle)) return { ...x, presence: "" as const, ...SANS_PRECISION };
          // La fiche ouverte est gardée : elle n'est plus fusionnée ailleurs
          if (x.cle === ligne.cle && x.presence === "DOUBLON") return { ...x, presence: "" as const, ...SANS_PRECISION };
          // Une ligne déjà fusionnée dans une des lignes cochées la suit ici
          if (x.garde && ids.has(x.garde.id)) return { ...x, garde };
          return x;
        }),
      };
    });
    fermer();
  };
  const jour = (v: string | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(v ?? "") ? v!.slice(0, 10).split("-").reverse().join("/") : v);
  return (
    <FeuilleBas titre="Même personne qu’une autre ligne" fermer={fermer}>
      <div className="space-y-3">
        <div className="rounded-xl bg-marque-50 px-3 py-2 text-[14px] text-marque-900">
          Fiche gardée : <strong>{nom}</strong>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tapez le nom de l’autre ligne…" aria-label="Nom de l’autre ligne" enterKeyHint="search" autoComplete="off" className="h-12 w-full rounded-xl border border-zinc-200 bg-zinc-50 pr-10 pl-10 text-[16px] outline-none focus:border-marque-500 focus:bg-white focus:ring-2 focus:ring-marque-200" />
          {q && (
            <button type="button" aria-label="Effacer" onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-1.5 text-zinc-400">
              <X className="size-5" />
            </button>
          )}
        </div>
        {liste.length ? (
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
            {liste.map((x) => {
              const oui = choisies.includes(x.cle);
              return (
                <li key={x.cle}>
                  <button type="button" role="checkbox" aria-checked={oui} onClick={() => setChoisies((c) => (oui ? c.filter((y) => y !== x.cle) : [...c, x.cle]))} className={cx("flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left active:bg-marque-50", oui && "bg-marque-50")}>
                    <span className={cx("flex size-6 shrink-0 items-center justify-center rounded-md border-2", oui ? "border-marque-600 bg-marque-600 text-white" : "border-zinc-300 bg-white")}>{oui && <Check className="size-4" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium text-encre">{x.valeurs.NOMS_PRENOMS || "?"}</span>
                      <span className="block text-[12px] text-zinc-500">
                        {[x.valeurs.DATE_NAISSANCE ? `né(e) le ${jour(x.valeurs.DATE_NAISSANCE)}` : "naissance non notée", x.valeurs.MATRICULE_SOLDE ? `matricule ${x.valeurs.MATRICULE_SOLDE}` : "sans matricule", x.valeurs.FONCTION].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl bg-zinc-50 px-3 py-3 text-[14px] text-zinc-500">{cherche ? `Personne d’autre ici ne ressemble à « ${q.trim()} ».` : "Tapez au moins deux lettres : la recherche regarde seulement les agents d’ici."}</p>
        )}
        <div className="sticky bottom-0 space-y-2 bg-white pt-1">
          <Bouton variante="principal" className="h-12 w-full text-[15px]" disabled={!choisies.length && !avant.length} onClick={valider}>
            <Link2 /> {choisies.length ? `Fusionner ici (${choisies.length})` : avant.length ? "Ne plus fusionner" : "Fusionner ici"}
          </Bouton>
          <p className="text-[12px] text-zinc-500">La fiche gardée prend ce qui lui manque dans l’autre. La DGRHAS confirme la fusion.</p>
        </div>
      </div>
    </FeuilleBas>
  );
}

/** « Décédé » (19/12/2026) : la date du décès, saisie comme une date de naissance, et l'acte de décès à scanner (facultatif). */
function FenetreDeces({ ligne, setEtat, fermer, paquet }: { ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; fermer: () => void; paquet?: Paquet }) {
  const deja = ligne.photos?.find((x) => x.type === ACTE_DECES) ?? null;
  const [date, setDate] = useState(ligne.presence === "DECEDE" ? (ligne.dateDeces ?? "") : "");
  const [acte, setActe] = useState<DocumentScanne | PhotoPiece | null>(deja);
  const [scan, setScan] = useState(false);
  const ne = /^\d{4}-\d{2}-\d{2}/.test(ligne.valeurs.DATE_NAISSANCE ?? "") ? ligne.valeurs.DATE_NAISSANCE.slice(0, 10) : "";
  const faux = date && date > new Date().toISOString().slice(0, 10) ? "Cette date est dans le futur." : date && ne && date < ne ? "Cette date est avant sa date de naissance." : null;
  const envoye = (ligne.piecesPrises ?? []).includes(ACTE_DECES);
  const poste = paquet ? posteVacant(paquet, ligne) : "";
  const valider = () => {
    setEtat((e) => ({
      ...e,
      lignes: e.lignes.map((l) =>
        l.cle === ligne.cle
          ? {
              ...l,
              presence: "DECEDE" as const,
              presenceLe: new Date().toISOString(),
              observation: l.presence === "DECEDE" ? l.observation : "",
              ...SANS_PRECISION,
              dateDeces: date,
              photos: acte ? [...(sansActeDeces(l) ?? []), "cle" in acte ? acte : nouveauPapier(ACTE_DECES, acte)] : sansActeDeces(l),
              erreur: undefined,
            }
          : l,
      ),
    }));
    fermer();
  };
  return (
    <FeuilleBas titre="Décédé" fermer={fermer}>
      <div className="space-y-4">
        <p className="text-[15px] font-semibold text-encre">{ligne.valeurs.NOMS_PRENOMS || "Cet agent"}</p>
        <div>
          <div className="mb-1 text-[13px] font-medium text-zinc-700">Date du décès</div>
          <ChoixDate valeur={date} maj={setDate} titre="Date du décès" manque={false} />
          {faux && <p className="mt-1 text-[13px] text-rouge-700">{faux}</p>}
        </div>
        <div>
          <div className="mb-1 text-[13px] font-medium text-zinc-700">
            Acte de décès <span className="font-normal text-zinc-500">(facultatif)</span>
          </div>
          {acte ? (
            <div className="flex items-center gap-3 rounded-xl border border-zinc-200 p-2">
              {"cle" in acte ? (
                <ImagePapierPris petite cle={acte.cle} alt="Acte de décès scanné" className="h-16 w-12 rounded-md object-cover ring-1 ring-zinc-200" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={acte.image} alt="Acte de décès scanné" className="h-16 w-12 rounded-md object-cover ring-1 ring-zinc-200" />
              )}
              <span className="min-w-0 flex-1 text-[14px] text-encre">Acte scanné{(acte.pages ?? 1) > 1 ? ` (${acte.pages} pages)` : ""}</span>
              <button type="button" onClick={() => setScan(true)} className="cursor-pointer px-2 py-2 text-[13px] font-medium text-marque-700">
                Reprendre
              </button>
              <button type="button" aria-label="Retirer l’acte" onClick={() => setActe(null)} className="cursor-pointer p-2 text-zinc-400 active:text-rouge-600">
                <Trash2 className="size-5" />
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setScan(true)} className={cx("flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-medium active:bg-marque-50", envoye ? "bg-marque-50 text-marque-800 ring-1 ring-marque-200" : "border-2 border-dashed border-zinc-300 text-marque-700")}>
              {envoye ? <CheckCircle2 className="size-5" /> : <Camera className="size-5" />} {envoye ? "Déjà scanné : reprendre" : "Scanner l’acte de décès"}
            </button>
          )}
        </div>
        <Bouton variante="principal" className="h-12 w-full text-[15px]" disabled={!date || !!faux} onClick={valider}>
          <CheckCircle2 /> {date ? "Valider" : "Choisissez d’abord la date"}
        </Bouton>
        <p className="text-[12px] text-zinc-500">
          Sa fiche change quand la DGRHAS confirme le décès.{poste && <span className="block font-medium text-rouge-700">{poste.replace(" devient vacant.", " devient alors vacant.")}</span>}
        </p>
      </div>
      {scan && (
        <Scanner
          titre="Acte de décès"
          fermer={() => setScan(false)}
          termine={(d) => {
            setActe(d);
            setScan(false);
          }}
        />
      )}
    </FeuilleBas>
  );
}

/** Ce qui a été dit dans ces fenêtres, sous les boutons de présence : on peut le revoir ou l'annuler. */
function ResumeConstat({ ligne, etat, setEtat, ouvrir, petit }: { ligne: Ligne; etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; ouvrir: (v: "DECEDE" | "DOUBLON") => void; petit?: boolean }) {
  const ici = fusionneesIci(etat, ligne);
  const boite = cx("rounded-xl bg-or-50 text-or-900 ring-1 ring-or-200", petit ? "mt-1 px-1.5 py-1 text-[11px]" : "px-3 py-2 text-[14px]");
  const lien = "cursor-pointer font-medium underline";
  return (
    <>
      {ligne.presence === "DECEDE" && (
        <div className={boite}>
          {ligne.dateDeces ? `Décédé le ${ligne.dateDeces.split("-").reverse().join("/")}` : "Date du décès non dite"}
          {ligne.photos?.some((x) => x.type === ACTE_DECES) || ligne.piecesPrises?.includes(ACTE_DECES) ? " · acte scanné" : ""} ·{" "}
          <button type="button" className={lien} onClick={() => ouvrir("DECEDE")}>
            Modifier
          </button>
        </div>
      )}
      {ligne.presence === "DOUBLON" && ligne.garde && (
        <div className={boite}>
          Même personne que <strong>{ligne.garde.nom}</strong> : cette ligne sera fusionnée dans la sienne ·{" "}
          <button type="button" className={lien} onClick={() => ecrirePresence(setEtat, ligne.cle, "")}>
            Annuler
          </button>
        </div>
      )}
      {ici.length > 0 && (
        <div className={boite}>
          Fusionné ici : <strong>{ici.map((x) => x.valeurs.NOMS_PRENOMS || "?").join(", ")}</strong> ·{" "}
          <button type="button" className={lien} onClick={() => ouvrir("DOUBLON")}>
            Modifier
          </button>
        </div>
      )}
    </>
  );
}

/** Grille : présent, absent ce jour, parti, inconnu ici (parti et inconnu : un signalement à la DGRHAS). */
function ChoixPresence({ ligne, ecole, setEtat, idCase, auClavier }: { ligne: Ligne; ecole: number; setEtat: (f: (e: Etat) => Etat) => void; idCase: string; auClavier: (e: React.KeyboardEvent<HTMLElement>) => void }) {
  const [fenetre, setFenetre] = useState<"DECEDE" | "DOUBLON" | null>(null);
  const [aConfirmer, setAConfirmer] = useState<Presence | "" | null>(null);
  if (ligne.nouveau) return <span className="px-2 text-[12px] text-zinc-400" title="Ajouté sur place : il est présent">présent</span>;
  // (l'école telle qu'elle est maintenant, lue ici : la donner à chaque ligne les redessinait toutes)
  const etat = lire<Etat>(`ecole:${ecole}`);
  const choix = ligne.aussi ? [AUSSI_ICI, ...PRESENCES.filter((x) => x.code === "ABSENT")] : PRESENCES;
  const p = choix.find((x) => x.code === ligne.presence);
  return (
    <>
    <select
      data-case={idCase}
      onKeyDown={auClavier}
      aria-label="Présence aujourd’hui"
      value={ligne.presence ?? ""}
      onChange={(e) => {
        const v = e.target.value as Presence | "";
        if (ouvreFenetre(v)) setFenetre(v);
        else setAConfirmer(v);
      }}
      className={cx("h-8 w-full rounded-md border bg-transparent px-1 text-[13px] outline-none focus:border-marque-500", ligne.presence ? "border-or-300 bg-or-50" : "border-transparent", p?.ton)}
    >
      <option value="">—</option>
      {choix.map((x) => (
        <option key={x.code} value={x.code}>
          {x.libelle}
        </option>
      ))}
    </select>
    {etat && <ResumeConstat ligne={ligne} etat={etat} setEtat={setEtat} ouvrir={setFenetre} petit />}
    {fenetre === "DECEDE" && <FenetreDeces ligne={ligne} setEtat={setEtat} fermer={() => setFenetre(null)} paquet={etat?.paquet} />}
    {fenetre === "DOUBLON" && etat && <FenetreMemePersonne ligne={ligne} etat={etat} setEtat={setEtat} fermer={() => setFenetre(null)} />}
    {aConfirmer !== null && <ConfirmerConstat ligne={ligne} choix={aConfirmer} setEtat={setEtat} fermer={() => setAConfirmer(null)} paquet={etat?.paquet} />}
    </>
  );
}

/** Pourquoi (absent, parti, décédé…) : les motifs fréquents en un toucher, ou écrits librement. */
function Precision({ ligne, setEtat, grande, paquet }: { ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; grande?: boolean; paquet: Paquet }) {
  // (même personne : l'autre ligne est dite, rien à préciser)
  if (!avecPrecision(ligne.presence) || ligne.garde) return null;
  const motifs = MOTIFS[ligne.presence as Presence] ?? [];
  const ecrire = (v: string) => setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === ligne.cle ? suiteDuMotif(e.paquet, l, { ...l, observation: v }) : l)) }));
  const id = `motifs-${ligne.presence}`;
  const dispo = dispoDe(ligne);
  const poste = posteVacant(paquet, ligne);
  return (
    <div className={cx(grande ? "mt-2 space-y-1.5" : "mt-1")}>
      {grande && !!motifs.length && (
        <div className="flex flex-wrap gap-1.5">
          {motifs.map((m) => (
            <button key={m} type="button" onClick={() => ecrire(m)} className={cx("cursor-pointer rounded-full px-3 py-1.5 text-[13px] ring-1", ligne.observation === m ? "bg-marque-600 text-white ring-marque-600" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50")}>
              {m}
            </button>
          ))}
        </div>
      )}
      <input
        list={id}
        value={ligne.observation ?? ""}
        onChange={(e) => ecrire(e.target.value)}
        placeholder={grande ? "Précision (facultatif) : pourquoi, depuis quand…" : "Pourquoi ? (facultatif)"}
        aria-label="Précision du constat"
        className={cx("w-full rounded-md border border-zinc-200 bg-white outline-none focus:border-marque-500", grande ? "h-11 px-3 text-[15px]" : "h-7 px-1.5 text-[12px]")}
      />
      <datalist id={id}>
        {motifs.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      {/* (15/12/2026 : retiré tout de suite, sans attendre la DGRHAS, qui peut annuler) */}
      {(ligne.presence === "PARTI" || ligne.presence === "INCONNU") && (
        <p className={cx("text-rouge-700", grande ? "text-[13px]" : "text-[11px]")}>
          {!grande
            ? `Retiré d’ici à l’envoi.${poste && " Son poste devient vacant."}`
            : `À l’envoi, il est retiré d’ici : ${
                dispo !== null
                  ? `${nomDispo(paquet, dispo).replace("À la", "à la")}, il attend une affectation.`
                  : "il passe « à la disposition » de la DDEPPSA de son département (de la DGRHAS pour l’administration centrale)."
              }${poste && ` ${poste}`} La DGRHAS peut annuler.`}
        </p>
      )}
    </div>
  );
}


/** Le bureau d'un agent sur l'appareil : choisi ici, sinon celui de la base (la structure elle-même s'il n'en a pas). */
const unitesDesAgents = parObjet((agents: Paquet["agents"]) => new Map(agents.map((a) => [a.id, a.uniteId])));
function bureauDe(paquet: Paquet, l: Ligne): number {
  return l.bureau ?? l.bureauEnvoye ?? (l.agentId === null ? undefined : unitesDesAgents(paquet.agents).get(l.agentId)) ?? paquet.ecole.id;
}
/**
 * Le chef de chaque bureau, d'après les lignes de la liste : les deux premiers suffisent (un chef ne se
 * signale pas lui-même). Fait une fois par liste, pas une fois par agent.
 */
const chefsDesBureaux = (paquet: Paquet, lignes: Ligne[]) => {
  const deja = chefsGardes.get(lignes);
  if (deja?.paquet === paquet) return deja.chefs;
  const chefs = new Map<number, Ligne[]>();
  for (const x of lignes) {
    if (x.retire || x.aussi || ficheSansSuite(x) || dispoDe(x) !== null || (x.rang !== 0 && !x.valeurs.FONCTION_STRUCTURE)) continue;
    const b = bureauDe(paquet, x);
    const la = chefs.get(b) ?? [];
    if (la.length < 2 && (x.rang === 0 || estChef(x.valeurs.FONCTION_STRUCTURE, lieuDe(paquet, x).poste))) chefs.set(b, [...la, x]);
  }
  chefsGardes.set(lignes, { paquet, chefs });
  return chefs;
};
const chefsGardes = new WeakMap<Ligne[], { paquet: Paquet; chefs: Map<number, Ligne[]> }>();
const POSTE_DU_TYPE: Record<string, string> = { BUREAU: "Chef de bureau", BUREAU_DGRHAS: "Chef de bureau", SERVICE: "Chef de service", SERVICE_DGRHAS: "Chef de service" };
/** Là où il travaille, pour choisir sa fonction : son bureau, sinon la structure visitée. */
function lieuDe(paquet: Paquet, l: Ligne): LieuFonction {
  const id = bureauDe(paquet, l);
  const u = id === paquet.ecole.id ? undefined : (paquet.unites ?? []).find((x) => x.id === id);
  if (u) return { nom: u.nom, type: u.type, cycle: null, poste: u.poste ?? POSTE_DU_TYPE[u.type] ?? null, bureauAChoisir: false };
  return { nom: paquet.ecole.nom, type: paquet.ecole.type ?? "ETABLISSEMENT", cycle: paquet.ecole.cycle, poste: paquet.ecole.posteResponsable, bureauAChoisir: !!paquet.unites?.length };
}
/** La fonction choisie ; le cycle encore vide suit : celui de l'école (ou de l'inspection), « Administration » ailleurs. */
function avecFonction(paquet: Paquet, l: Ligne, v: string): Record<string, string> {
  const valeurs: Record<string, string> = { ...l.valeurs, FONCTION_STRUCTURE: v };
  if (!v || valeurs.CYCLE) return valeurs;
  const lieu = lieuDe(paquet, l);
  const cycle = lieu.cycle ?? (lieu.type === "ETABLISSEMENT" || enseigne(v) ? "" : "ADMINISTRATION");
  if (paquet.colonnes.find((c) => c.code === "CYCLE")?.options.some((o) => o.code === cycle)) valeurs.CYCLE = cycle;
  return valeurs;
}
/** Le nom d'un bureau de la structure visitée (ou de la structure elle-même). */
function nomBureau(paquet: Paquet, id: number): string {
  if (id === paquet.ecole.id) return `${paquet.ecole.sigle || paquet.ecole.nom} (sans bureau)`;
  const u = (paquet.unites ?? []).find((x) => x.id === id);
  return u ? (u.sigle ? `${u.sigle} — ${u.nom}` : u.nom) : "Bureau inconnu";
}

/**
 * Son bureau (17/12/2026) : « Son bureau : Secrétariat de direction · Changer ». On touche
 * « Changer », les bureaux de la structure s'ouvrent du haut vers le bas ; on touche le bon et
 * l'agent y est rangé dès l'envoi. Le contrôle voit la modification après coup. Partout, une école
 * aussi (28/12/2026) : « À la disposition de la DGRHAS » ou « de la DDEPPSA … », pour celui qui n'a
 * plus de poste (relevé de ses fonctions…) et attend une affectation.
 */
function UniteAVerifier({ ligne, setEtat, grande, paquet }: { ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; grande?: boolean; paquet: Paquet }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  // (une école n'a ni direction, ni service, ni bureau)
  const unites = (paquet.unites ?? []).filter((u) => u.etat !== "NEXISTE_PAS");
  const dispositions = attendConfirmation(ligne) ? [] : dispositionsDe(paquet);
  if (ligne.aussi || (!unites.length && !dispositions.length)) return null;
  const dispo = dispoDe(ligne);
  const actuel = dispo === null ? bureauDe(paquet, ligne) : null;
  const ranger = (f: (e: Etat, l: Ligne) => Ligne) => {
    setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === ligne.cle ? { ...f(e, l), erreur: undefined } : l)) }));
    setOuvert(false);
    setQ("");
  };
  const choisir = (id: number) => ranger((e, l) => avecPoste(e.paquet, l, id));
  // Du haut vers le bas : chaque direction suivie de ses services et bureaux
  const ordre: { u: UniteT; prof: number }[] = [];
  const descendre = (parent: number, prof: number) => {
    for (const u of unites.filter((x) => x.parentId === parent)) {
      ordre.push({ u, prof });
      if (prof < 6) descendre(u.id, prof + 1);
    }
  };
  descendre(paquet.ecole.id, 0);
  const trouvees = q.trim().length >= 2 ? chercher(q, dispositions.map((x) => ({ item: x, prepare: preparer(`À la disposition de la ${x.nom}`) })), 20).map((x) => x.item) : dispositions;
  const trouves = q.trim().length >= 2 ? new Set(chercher(q, ordre.map((x) => ({ item: x.u.id, prepare: preparer(`${x.u.sigle ?? ""} ${x.u.nom}`) })), 50).map((x) => x.item)) : null;
  const liste = trouves ? ordre.filter((x) => trouves.has(x.u.id)) : ordre;
  const ligneChoix = (id: number, titre: string, detail: string | null, prof: number) => (
    <li key={id}>
      <button
        type="button"
        onClick={() => choisir(id)}
        style={{ paddingLeft: `${16 + (trouves ? 0 : prof) * 16}px` }}
        className={cx("flex min-h-12 w-full cursor-pointer items-center gap-2 border-b border-zinc-100 py-2 pr-3 text-left active:bg-zinc-100", id === actuel && "bg-marque-50")}
      >
        <span className="min-w-0 flex-1">
          <span className={cx("block text-[15px] leading-snug", id === actuel ? "font-semibold text-marque-800" : "text-encre")}>{titre}</span>
          {detail && <span className="block text-[12px] leading-snug text-zinc-500">{detail}</span>}
        </span>
        {id === actuel && <CheckCircle2 className="size-5 shrink-0 text-marque-600" />}
      </button>
    </li>
  );
  const laStructure = paquet.ecole.sigle || paquet.ecole.nom;
  const change = ligne.bureau !== undefined || dispoAEnvoyer(ligne) !== undefined;
  // (il quitte la liste d'ici, sauf à la DGRHAS ou à la DDEPPSA où il attend)
  const ailleurs = dispo !== null && dispo !== paquet.ecole.id;
  // (le constat « ne travaille plus ici » le dit déjà ; venu d'ailleurs, c'est dit en tête de sa fiche)
  const poste = !ligne.rattacher && (dispo !== null ? change : changeDePoste(paquet, ligne)) && ligne.presence !== "PARTI" && ligne.presence !== "INCONNU" ? posteVacant(paquet, ligne) : "";
  return (
    <>
      {!grande && !unites.length && dispo === null ? (
        // La grille d'une école : tous y travaillent, un lien suffit
        <button type="button" onClick={() => setOuvert(true)} className="mt-1 block cursor-pointer px-1 text-left text-[11px] text-zinc-500 underline hover:text-marque-700">
          À la disposition de…
        </button>
      ) : (
      <div className={cx("flex items-center gap-2 rounded-xl ring-1", dispo === null ? "bg-zinc-50 ring-zinc-200" : "bg-or-50 ring-or-300", grande ? "mt-3 px-3 py-2" : "mt-1 px-1.5 py-1")}>
        {dispo !== null ? <Clock className={cx("shrink-0 text-or-700", grande ? "size-5" : "size-3.5")} /> : unites.length ? <Network className={cx("shrink-0 text-marque-600", grande ? "size-5" : "size-3.5")} /> : <Building2 className={cx("shrink-0 text-marque-600", grande ? "size-5" : "size-3.5")} />}
        <span className="min-w-0 flex-1">
          <span className={cx("block text-zinc-500", grande ? "text-[12px]" : "text-[10px]")}>{dispo !== null ? "Sans poste, attend une affectation" : unites.length ? "Son bureau" : "Où il travaille"}</span>
          <span className={cx("line-clamp-2 block leading-snug font-medium", dispo === null ? "text-encre" : "text-or-800", grande ? "text-[15px]" : "text-[12px]")}>{dispo !== null ? nomDispo(paquet, dispo) : unites.length ? nomBureau(paquet, actuel!) : laStructure}</span>
          {change && <span className={cx("block text-or-700", grande ? "text-[12px]" : "text-[10px]")}>changé : part avec « Envoyer »{grande && ailleurs ? ", sa fiche passe alors là-bas" : ""}</span>}
          {poste && <span className={cx("block font-medium text-rouge-700", grande ? "text-[13px]" : "text-[10px]")}>{poste}</span>}
        </span>
        <button type="button" onClick={() => setOuvert(true)} className={cx("shrink-0 cursor-pointer rounded-lg bg-white font-semibold text-marque-700 ring-1 ring-zinc-200 active:bg-zinc-100", grande ? "h-10 px-3 text-[14px]" : "h-7 px-2 text-[12px]")}>
          Changer
        </button>
      </div>
      )}
      {ouvert && (
        <FeuilleBas titre="Où travaille-t-il ?" fermer={() => (setOuvert(false), setQ(""))}>
          <div className={cx("space-y-3", unites.length ? "min-h-[60dvh]" : "pb-2")}>
            <p className="text-[13px] text-zinc-600">Touchez {unites.length ? "le bureau où il travaille vraiment : il y est rangé" : "là où il est vraiment : sa fiche y est rangée"} dès l’envoi.</p>
            {ordre.length > 8 && <Saisie className="h-11 w-full text-[16px]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un bureau : « solde », « courrier »…" aria-label="Chercher un bureau" />}
            {!trouves && <ul className="-mx-4 border-t border-zinc-100">{ligneChoix(paquet.ecole.id, unites.length ? `${laStructure}, sans bureau` : laStructure, unites.length ? "directement à la structure" : "il y travaille", 0)}</ul>}
            {trouvees.length > 0 && <GroupeDisposition key={trouves ? "trouvees" : "toutes"} liste={trouvees} departementId={paquet.ecole.departementId} actuel={dispo} choisir={(id) => ranger((e, l) => aLaDispositionDe(e.paquet, l, id))} deplie={!!trouves} />}
            <ul className={cx("-mx-4", liste.length > 0 && "border-t border-zinc-100")}>
              {liste.map(({ u, prof }) => ligneChoix(u.id, u.sigle || u.nom, u.sigle ? u.nom : typeStructure(u.type ?? "").libelle, prof))}
              {trouves && !liste.length && !trouvees.length && <li className="px-4 py-3 text-[14px] text-zinc-500">Aucun bureau ne ressemble à « {q.trim()} ». Il manque ? Ajoutez-le dans l’organigramme.</li>}
            </ul>
          </div>
        </FeuilleBas>
      )}
    </>
  );
}

/** Le constat déjà envoyé (par vous ou une autre équipe) : l'agent a été vu. */
function BadgeVu({ ligne }: { ligne: Ligne }) {
  if (ligne.presence || !ligne.constat) return null;
  const c = ligne.constat;
  return (
    <Badge ton={c.presence === "PRESENT" || c.presence === "AUSSI_ICI" ? "vert" : "jaune"} titre={`Constat envoyé${c.par ? ` par ${c.par}` : ""} le ${new Date(c.le).toLocaleDateString("fr-FR")}${c.observation ? ` : ${c.observation}` : ""}. Vous pouvez le changer.`}>
      vu : {libellePresence(c.presence).toLowerCase()}
    </Badge>
  );
}

/** À la DGRHAS : ce que les équipes ont signalé (absent, parti, inconnu ici), à vérifier puis traiter. */
/**
 * Le service hors ligne : la page et ses fichiers sont gardés sur l'appareil, l'application
 * s'ouvre ensuite même sans réseau (et s'installe sur l'écran d'accueil).
 */
function useServiceHorsLigne() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        const urls = [location.href, ...performance.getEntriesByType("resource").map((e) => e.name)].filter((u) => u.startsWith(location.origin) && !u.includes("/api/"));
        reg.active?.postMessage({ type: "GARDER", urls });
      })
      .catch(() => undefined);
  }, []);
}

/* ------------------------------ Des lignes saisies dans une fenêtre ------------------------------ */

/**
 * Les pièces d'un agent, rangées par ligne : l'acte du 2e enfant, la note de la 3e affectation
 * (0 : une pièce sans ligne, l'acte de divorce). Où elle en est, la garder, suivre une ligne retirée.
 */
interface ActesLignes {
  etat: (n: number) => EtatPiece;
  garder: (n: number, d: DocumentScanne) => void;
  /** Tout ce qu'il faut à l'icône de cette ligne : où en est la pièce, la garder, l'ôter, la revoir. */
  icone: (n: number) => { etat: EtatPiece; garder: (d: DocumentScanne) => void; oter: () => void; apercu: React.ReactNode };
  retirer: (n: number) => void;
}
const ACTE_ENFANT = "ACTE_NAISSANCE_ENFANT";
/** Le scan de chaque autre diplôme (20/12/2026). */
const AUTRE_DIPLOME = "AUTRE_DIPLOME";
/** Un papier d'une ligne : son acte (note, arrêté), sa prise de service, le rectificatif de l'acte (29/12/2026). */
interface PapierDeLigne {
  quel: "acte" | "prise" | "rectificatif";
  type: string;
  /** Sur son bouton : « Note », « Prise de service ». */
  nom: string;
  /** En tête du scanner. */
  titre: string;
  /** Quelles pages prendre. */
  conseil?: string;
}
const PAPIERS_DES_LIGNES: Record<string, PapierDeLigne[]> = {
  PROMOTIONS: [
    { quel: "acte", type: "ARRETE_PROMOTION", nom: "Acte", titre: "Acte de ce changement" },
    { quel: "rectificatif", type: "RECTIFICATIF_PROMOTION", nom: "Rectificatif", titre: "Rectificatif de cet acte" },
  ],
  AFFECTATIONS_SUCCESSIVES: [
    { quel: "acte", type: "NOTE_AFFECTATION_ANCIENNE", nom: "Note", titre: "Note d’affectation" },
    { quel: "prise", type: "PRISE_SERVICE_ANCIENNE", nom: "Prise de service", titre: "Prise de service" },
    { quel: "rectificatif", type: "RECTIFICATIF_AFFECTATION_ANCIENNE", nom: "Rectificatif", titre: "Rectificatif" },
  ],
  NOMINATIONS: [
    { quel: "acte", type: "NOTE_NOMINATION", nom: "Note", titre: "Note de nomination", conseil: "Une longue note : la première page, la page où est son nom, et la page signée." },
    { quel: "prise", type: "PRISE_SERVICE_NOMINATION", nom: "Prise de service", titre: "Prise de service" },
    { quel: "rectificatif", type: "RECTIFICATIF_NOMINATION", nom: "Rectificatif", titre: "Rectificatif" },
  ],
};
/** « Une erreur de… » */
const NOTE_DE_LA_LIGNE: Record<string, string> = { PROMOTIONS: "cet acte", AFFECTATIONS_SUCCESSIVES: "cette note d’affectation", NOMINATIONS: "cette note de nomination" };
/** La fiche demande-t-elle cette pièce ? (une école téléchargée avant le 19/12/2026 ne connaît pas les nouvelles) */
function avecPiece(p: Paquet, type: string) {
  const l = piecesDe(p);
  if (l.some((x) => x.code === type)) return true;
  return l.length > 0 && !l.some((x) => "nombreSelon" in x) && [ACTE_DIVORCE, "ARRETE_PROMOTION", "NOTE_AFFECTATION_ANCIENNE"].includes(type);
}
/** Les pièces de l'agent, parties ou à envoyer (« ACTE:2 » et « ACTE » : une seule pièce, pas deux). */
function nombrePieces(l: Ligne) {
  const recues = l.piecesPrises ?? [];
  return (l.photos?.length ?? 0) + recues.filter((x) => x.includes(":") || !recues.some((y) => y.startsWith(`${x}:`))).length;
}
/** Une ligne retirée : celles de la base qui restent (les lignes ajoutées ici sont toujours après elles). */
function suiviApresRetrait(x: Ligne, type: string, n: number): Ligne["suiviLignes"] {
  const s = x.suiviLignes?.[type];
  if (s === null || x.nouveau || x.rattacher) return x.suiviLignes;
  const restent = s?.restent ?? lignesRecues(x, type);
  const partie = restent[n - 1];
  if (!partie) return x.suiviLignes;
  const avecPapier = (x.piecesPrises ?? []).includes(`${type}:${n}`);
  return { ...x.suiviLignes, [type]: { restent: restent.filter((k) => k !== partie), retirees: [...(s?.retirees ?? []), ...(avecPapier ? [partie] : [])] } };
}
function actesDe(p: Paquet, l: Ligne, setEtat: (f: (e: Etat) => Etat) => void, type: string): ActesLignes | undefined {
  if (!avecPiece(p, type)) return undefined;
  const celle = (x: PhotoPiece, n: number) => x.type === type && (x.ligne ?? 0) === n;
  const changer = (f: (x: Ligne) => Ligne) => setEtat((e) => ({ ...e, lignes: e.lignes.map((x) => (x.cle === l.cle ? f(x) : x)) }));
  const enAttente = (n: number) => (l.photos ?? []).find((x) => celle(x, n));
  const etat = (n: number): EtatPiece => (enAttente(n) ? (enAttente(n)?.erreur ? "refuse" : "attente") : (l.piecesPrises ?? []).includes(n ? `${type}:${n}` : type) ? "envoye" : null);
  const garder = (n: number, d: DocumentScanne) => {
    const papier = nouveauPapier(type, d, n ? { ligne: n } : {});
    changer((x) => {
      const avant = x.photos ?? [];
      const remplace = !n && ((x.piecesPrises ?? []).includes(type) || avant.some((ph) => celle(ph, n)));
      return { ...x, photos: [...avant.filter((ph) => !celle(ph, n)), remplace ? { ...papier, remplace } : papier] };
    });
  };
  return {
    etat,
    garder,
    icone: (n) => {
      const ph = enAttente(n);
      return {
        etat: etat(n),
        garder: (d) => garder(n, d),
        oter: () => changer((x) => ({ ...x, photos: (x.photos ?? []).filter((y) => !celle(y, n)) })),
        apercu: ph && <ImagePapierPris cle={ph.cle} alt="Le document scanné" className="mx-auto max-h-64 min-h-40 rounded-xl object-contain ring-1 ring-zinc-200" />,
      };
    },
    // La ligne s'en va : sa pièce pas encore partie aussi, et celles d'après remontent d'un rang
    retirer: (n) =>
      changer((x) => ({
        ...x,
        suiviLignes: suiviApresRetrait(x, type, n),
        photos: (x.photos ?? []).filter((ph) => !celle(ph, n)).map((ph) => (ph.type === type && (ph.ligne ?? 0) > n ? { ...ph, ligne: (ph.ligne ?? 0) - 1 } : ph)),
        // (les pièces déjà reçues : le serveur les fait suivre de la même façon)
        piecesPrises: (x.piecesPrises ?? [])
          .filter((c) => c !== `${type}:${n}`)
          .map((c) => {
            const k = c.startsWith(`${type}:`) ? Number(c.slice(type.length + 1)) : 0;
            return k > n ? `${type}:${k - 1}` : c;
          }),
      })),
  };
}

/** Une ligne déjà saisie : on la touche pour la corriger ; à droite, l'icône de sa pièce ; dessous, ses papiers quand elle en a plusieurs. */
function CarteLigne({ n, titre, marque, detail, suite, manque, papiers, ouvrir, children }: { /** Absent : l'ordre des lignes ne dit rien. */ n?: number; titre: string; /** « Poste actuel ». */ marque?: string; detail?: string; /** Son rectificatif. */ suite?: string; /** Ce qui reste à dire, en rouge (n'empêche rien). */ manque?: string; papiers?: React.ReactNode; ouvrir: () => void; children?: React.ReactNode }) {
  return (
    <li className="rounded-xl bg-zinc-50 py-1.5 pr-2 pl-3 ring-1 ring-zinc-200">
      <div className="flex items-center gap-2">
        <button type="button" onClick={ouvrir} aria-label={`Ouvrir : ${titre}`} className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left">
          {n !== undefined && <span className="w-4 shrink-0 text-[12px] font-normal text-zinc-400">{n}.</span>}
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[15px] leading-snug font-medium text-encre">{titre}</span>
            {marque && <span className="mt-0.5 mb-1 block w-fit rounded-full bg-marque-600 px-2 py-0.5 text-[11px] leading-tight font-semibold text-white">{marque}</span>}
            {detail && <span className="block text-[12px] leading-snug font-normal text-zinc-500">{detail}</span>}
            {suite && <span className="block text-[12px] leading-snug font-normal text-zinc-700">{suite}</span>}
            {manque && <span className="block text-[12px] leading-snug font-normal text-rouge-700">{manque}</span>}
          </span>
          <PenLine className="size-4 shrink-0 text-zinc-400" />
        </button>
        {children}
      </div>
      {papiers && <div className={cx("flex flex-wrap gap-2 pt-1 pb-1.5", n !== undefined && "pl-6")}>{papiers}</div>}
    </li>
  );
}
/** « Ajouter… », en pointillés, sous les lignes déjà saisies. */
function BoutonAjouter({ texte, ajouter }: { texte: string; ajouter: () => void }) {
  return (
    <button type="button" onClick={ajouter} className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-300 px-3 py-2 text-[15px] leading-tight font-medium text-marque-700 active:bg-marque-50">
      <Plus className="size-5 shrink-0" /> <span className="min-w-0">{texte}</span>
    </button>
  );
}
/** Les lignes d'une rubrique, puis « Ajouter… » : la saisie se fait dans une fenêtre. */
function Lignes({ children, ajouter, texte }: { children: React.ReactNode; ajouter: () => void; texte: string }) {
  return (
    <div className="mt-1 space-y-2">
      <ul className="space-y-2 empty:hidden">{children}</ul>
      <BoutonAjouter texte={texte} ajouter={ajouter} />
    </div>
  );
}

/** La fenêtre où se saisit une ligne : ses cases, puis « Enregistrer » toujours visible. */
function FenetreLigne({ titre, fermer, enregistrer, attente, retirer, children }: { titre: string; fermer: () => void; enregistrer: () => void; /** Ce qui manque pour enregistrer. */ attente?: string | null; retirer?: () => void; children: React.ReactNode }) {
  return (
    <FeuilleBas
      titre={titre}
      fermer={fermer}
      pied={
        <div className="flex gap-2">
          {retirer && (
            <Bouton variante="danger" className="h-12 shrink-0 text-[15px]" onClick={retirer}>
              <Trash2 /> Retirer
            </Bouton>
          )}
          <Bouton variante="principal" className="h-12 min-w-0 flex-1 text-[15px]" disabled={!!attente} onClick={enregistrer}>
            {!attente && <Check />} {attente ?? "Enregistrer"}
          </Bouton>
        </div>
      }
    >
      <div className="space-y-4">{children}</div>
    </FeuilleBas>
  );
}
function ChampFenetre({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[13px] font-medium text-zinc-700">{titre}</div>
      {children}
    </div>
  );
}
/** Le rectificatif, dans son cadre : ses cases ressemblent à celles de la note, on ne doit pas les confondre. */
const BOITE_RECTIFICATIF = "space-y-3 rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200";
const CASE_FENETRE = "h-11 w-full min-w-0 rounded-md border border-zinc-200 bg-white px-3 text-[15px] text-encre outline-none focus:border-marque-500 focus:ring-2 focus:ring-marque-200";
/** (« | » et « ; » séparent les cases et les lignes à l'envoi) */
const sansSeparateur = (t: string) => t.replace(/[|;]/g, "");

/** La pièce de la ligne, dans sa fenêtre : scannée maintenant, gardée avec « Enregistrer ». */
function PieceDeLigne({ titre, etat, scanne, setScanne, conseil }: { titre: string; etat: EtatPiece; scanne: DocumentScanne | null; setScanne: (d: DocumentScanne | null) => void; /** Quelles pages prendre. */ conseil?: string }) {
  const [scan, setScan] = useState(false);
  return (
    <ChampFenetre titre={`${titre} (facultatif)`}>
      {conseil && !scanne && !etat && <p className="mb-1.5 text-[12px] leading-snug text-zinc-500">{conseil}</p>}
      {scanne ? (
        <div className="flex items-center gap-3 rounded-xl border border-zinc-200 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={scanne.image} alt={titre} className="h-16 w-12 rounded-md object-cover ring-1 ring-zinc-200" />
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[14px] text-marque-800">
            <CheckCircle2 className="size-5 shrink-0" /> Scanné{scanne.pages > 1 ? ` (${scanne.pages} pages)` : ""}
          </span>
          <button type="button" onClick={() => setScan(true)} className="cursor-pointer px-2 py-2 text-[13px] font-medium text-marque-700">
            Reprendre
          </button>
          <button type="button" aria-label="Retirer le document" onClick={() => setScanne(null)} className="cursor-pointer p-2 text-zinc-400 active:text-rouge-600">
            <Trash2 className="size-5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setScan(true)}
          className={cx("flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[15px] font-medium", etat === "refuse" ? "bg-rouge-50 text-rouge-800 ring-1 ring-rouge-300" : etat ? "bg-marque-50 text-marque-800 ring-1 ring-marque-200" : "border-2 border-dashed border-marque-400 bg-marque-50/60 text-marque-700 active:bg-marque-100")}
        >
          {etat && etat !== "refuse" ? <CheckCircle2 className="size-5" /> : <Camera className="size-5" />} {etat === "refuse" ? "Refusé : reprendre" : etat ? "Déjà scanné : reprendre" : "Scanner"}
        </button>
      )}
      {scan && (
        <Scanner
          titre={titre}
          fermer={() => setScan(false)}
          termine={(d) => {
            setScanne(d);
            setScan(false);
          }}
        />
      )}
    </ChampFenetre>
  );
}

const jourFr = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : d);

/* ------------------------------ Les enfants ------------------------------ */

/** Un enfant : son nom, sa date ; le reste de sa ligne en base (père, mère, à charge, sexe, lieu) est gardé tel quel. */
interface Enfant {
  nom: string;
  date: string;
  reste: string[];
}
/** La place, dans « reste », des cases qui se demandent ici (l'ordre de COLONNES_ENFANTS, au serveur). */
const RESTE_ENFANT = { charge: 2, sexe: 3, lieu: 4 };
const resteEnfant = (e: Enfant, quoi: keyof typeof RESTE_ENFANT) => (e.reste[RESTE_ENFANT[quoi]] ?? "").trim();
const avecReste = (e: Enfant, quoi: keyof typeof RESTE_ENFANT, v: string): Enfant => {
  const reste = Array.from({ length: Math.max(e.reste.length, RESTE_ENFANT[quoi] + 1) }, (_, i) => e.reste[i] ?? "");
  reste[RESTE_ENFANT[quoi]] = v;
  return { ...e, reste };
};
// Le format d'échange avec le serveur reste interne : la personne ne tape jamais de symbole
const lireEnfants = (v: string): Enfant[] =>
  v
    .split(" ; ")
    .map((x) => x.split(" | "))
    .filter((x) => x.some((y) => y.trim()))
    .map(([nom = "", date = "", ...reste]) => ({ nom: nom.trim(), date: date.trim(), reste }));
const ecrireEnfants = (l: Enfant[]) =>
  l
    .filter((e) => e.nom.trim() || e.date)
    .map((e) => [e.nom.trim(), e.date, ...e.reste].join(" | ").replace(/(\s\|\s)+$/, ""))
    .join(" ; ");

/** Grille : un bouton « 2 enfants » qui ouvre la liste ; une personne à la fois : la liste directement. */
function CaseEnfants({ valeur, maj, grande, classe, commun, actes }: { valeur: string; maj: (v: string) => void; grande?: boolean; classe: string; commun: Record<string, unknown>; actes?: ActesLignes }) {
  const [ouverte, setOuverte] = useState(false);
  const n = lireEnfants(valeur).length;
  const liste = <ListeEnfants valeur={valeur} maj={maj} actes={actes} />;
  if (grande) return liste;
  return (
    <>
      <button type="button" {...commun} className={cx(classe, "cursor-pointer text-left")} onClick={() => setOuverte(true)}>
        {n ? `${n} enfant${n > 1 ? "s" : ""}` : <span className="text-zinc-400">+ Enfants</span>}
      </button>
      {ouverte && (
        <FeuilleBas titre="Enfants" fermer={() => setOuverte(false)}>
          {liste}
        </FeuilleBas>
      )}
    </>
  );
}

/** Une carte par enfant ; « Ajouter un enfant » ouvre sa fenêtre (nom, sexe, date et lieu de naissance, à charge, acte de naissance). */
function ListeEnfants({ valeur, maj, actes }: { valeur: string; maj: (v: string) => void; actes?: ActesLignes }) {
  const enfants = lireEnfants(valeur);
  const [ouvert, setOuvert] = useState<number | null>(null);
  const dire = (e: Enfant) => {
    const [charge, sexe, lieu] = [resteEnfant(e, "charge").toUpperCase(), resteEnfant(e, "sexe"), resteEnfant(e, "lieu")];
    const ne = sexe === "F" ? "née" : sexe === "M" ? "né" : "né(e)";
    const naissance = [e.date && `le ${jourFr(e.date)}`, lieu && `à ${lieu}`].filter(Boolean).join(" ");
    return [sexe === "F" ? "Fille" : sexe === "M" ? "Garçon" : "", naissance && `${ne} ${naissance}`, charge === "OUI" ? "à charge" : charge === "NON" ? "pas à charge" : ""].filter(Boolean).join(" · ");
  };
  // Le sexe et le lieu de naissance se demandent aussi (23/12/2026) : ce qui manque se voit sur sa carte
  const manque = (e: Enfant) => {
    const l = [!resteEnfant(e, "sexe") && "sexe", !e.date && "date de naissance", !resteEnfant(e, "lieu") && "lieu de naissance"].filter(Boolean);
    return l.length ? `À remplir : ${l.join(", ")}` : undefined;
  };
  return (
    <>
      <Lignes texte="Ajouter un enfant" ajouter={() => setOuvert(enfants.length)}>
        {enfants.map((e, i) => (
          <CarteLigne key={i} n={i + 1} titre={e.nom || "Nom à écrire"} detail={dire(e)} manque={manque(e)} ouvrir={() => setOuvert(i)}>
            {actes && <IconePiece titre={`Acte de naissance : ${e.nom || `enfant ${i + 1}`}`} {...actes.icone(i + 1)} />}
          </CarteLigne>
        ))}
      </Lignes>
      {ouvert !== null && (
        <FenetreEnfant
          enfant={enfants[ouvert]}
          n={ouvert + 1}
          etatActe={actes ? (enfants[ouvert] ? actes.etat(ouvert + 1) : null) : undefined}
          fermer={() => setOuvert(null)}
          retirer={() => {
            maj(ecrireEnfants(enfants.filter((_, k) => k !== ouvert)));
            actes?.retirer(ouvert + 1);
            setOuvert(null);
          }}
          enregistrer={(e, acte) => {
            maj(ecrireEnfants(enfants[ouvert] ? enfants.map((x, k) => (k === ouvert ? e : x)) : [...enfants, e]));
            if (acte) actes?.garder(ouvert + 1, acte);
            setOuvert(null);
          }}
        />
      )}
    </>
  );
}

/** Deux boutons (ou quatre), l'un ou l'autre ; retoucher celui qui est choisi l'efface. */
function DeuxChoix({ valeur, choix, maj }: { valeur: string; choix: [string, string][]; maj: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {choix.map(([code, libelle]) => (
        <button
          key={code}
          type="button"
          aria-pressed={valeur === code}
          onClick={() => maj(valeur === code ? "" : code)}
          className={cx("h-11 cursor-pointer rounded-lg text-[15px] font-medium ring-1", valeur === code ? "bg-marque-600 text-white ring-marque-600" : "bg-white text-zinc-700 ring-zinc-200 active:bg-zinc-100")}
        >
          {libelle}
        </button>
      ))}
    </div>
  );
}

function FenetreEnfant({ enfant, n, etatActe, fermer, enregistrer, retirer }: { enfant?: Enfant; n: number; /** Absent : la fiche ne demande pas l'acte. */ etatActe?: EtatPiece; fermer: () => void; enregistrer: (e: Enfant, acte: DocumentScanne | null) => void; retirer: () => void }) {
  const [e, setE] = useState<Enfant>(enfant ?? { nom: "", date: "", reste: [] });
  const [acte, setActe] = useState<DocumentScanne | null>(null);
  return (
    <FenetreLigne titre={enfant ? `Enfant ${n}` : "Ajouter un enfant"} fermer={fermer} attente={e.nom.trim() ? null : "Écrivez d’abord son nom"} enregistrer={() => enregistrer(e, acte)} retirer={enfant ? retirer : undefined}>
      <ChampFenetre titre="Nom et prénoms">
        <input autoFocus={!enfant} className={CASE_FENETRE} value={e.nom} autoCapitalize="characters" autoComplete="off" aria-label="Nom et prénoms de l’enfant" onChange={(x) => setE({ ...e, nom: sansSeparateur(x.target.value).toUpperCase() })} />
      </ChampFenetre>
      <ChampFenetre titre="Sexe">
        <DeuxChoix valeur={resteEnfant(e, "sexe")} choix={[["M", "Masculin"], ["F", "Féminin"]]} maj={(v) => setE(avecReste(e, "sexe", v))} />
      </ChampFenetre>
      <ChampFenetre titre="Date de naissance">
        <ChoixDate valeur={e.date} maj={(d) => setE({ ...e, date: d })} titre="Naissance de l’enfant" naissance enfant />
      </ChampFenetre>
      {/* Les mêmes lieux que pour l'agent ; un autre s'écrit */}
      <ChampFenetre titre="Lieu de naissance">
        <ChoixListe titre="Lieu de naissance de l’enfant" valeur={resteEnfant(e, "lieu")} maj={(v) => setE(avecReste(e, "lieu", v))} liste={PROPOSITIONS_TERRAIN.LIEU_NAISSANCE} />
      </ChampFenetre>
      {/* Enfant à charge (utile à la solde, 18/12/2026) */}
      <ChampFenetre titre="Enfant à charge ?">
        <DeuxChoix valeur={resteEnfant(e, "charge").toUpperCase()} choix={[["OUI", "Oui"], ["NON", "Non"]]} maj={(v) => setE(avecReste(e, "charge", v))} />
      </ChampFenetre>
      {etatActe !== undefined && <PieceDeLigne titre="Acte de naissance" etat={etatActe} scanne={acte} setScanne={setActe} />}
    </FenetreLigne>
  );
}

/* ------------------------------ Tableaux (une ligne par élément) ------------------------------ */

// Même format d'échange que les enfants : « case | case | case ; ligne suivante »
const lireLignes = (v: string, n: number): string[][] =>
  v
    .split(" ; ")
    .map((x) => x.split(" | ").map((y) => y.trim()))
    .filter((x) => x.some((y) => y))
    .map((x) => [...x, ...Array(Math.max(0, n - x.length)).fill("")]);
const ecrireLignes = (l: string[][]) =>
  l
    .filter((x) => x.some((y) => y.trim()))
    .map((x) =>
      x
        .map((y) => y.trim())
        .join(" | ")
        .replace(/(\s\|\s)+$/, ""),
    )
    .join(" ; ");
/** Une date du tableau : la case date veut 2020-05-12, la fiche peut dire 12/05/2020. */
const versIso = (d: string) => (/^\d{2}\/\d{2}\/\d{4}$/.test(d) ? d.split("/").reverse().join("-") : d);

/** Les cases d'une ligne, chacune par son code. */
const parCode = (c: Colonne, x: string[]): Record<string, string> => Object.fromEntries(c.colonnes.map((k, m) => [k.code, x[m] ?? ""]));
const lignesParCode = (c: Colonne | undefined, l: Ligne) => (c ? lireLignes(l.valeurs[c.code] ?? "", c.colonnes.length).map((x) => parCode(c, x)) : []);
/** Les affectations et les nominations successives (DG, 29/12/2026) : on y demande la même chose, et une nomination a sa fonction en plus. */
const DU_POSTE = ["AFFECTATIONS_SUCCESSIVES", "NOMINATIONS"];
/** Directeur, économe, chef de bureau… et sa nomination n'est pas écrite : sa fonction, pour le rappeler ; sinon vide. */
function nominationAEcrire(c: Colonne, l: Ligne): string {
  const f = c.code === "NOMINATIONS" ? fonctionIci(l) : "";
  return estUnPosteNomme(f) && !lignesParCode(c, l).some((x) => encoreSonPoste(x) || (!plusSonPoste(x) && memeFonction(x.FONCTION, f))) ? f : "";
}

/** Grille : un bouton « 2 lignes » qui ouvre la liste ; une personne à la fois : la liste directement. */
function CaseTableau({ c, ligne, maj, grande, classe, commun, outils }: { c: Colonne; ligne: Ligne; maj: (v: string) => void; grande?: boolean; classe: string; commun: Record<string, unknown>; outils: OutilsCase }) {
  const [ouverte, setOuverte] = useState(false);
  const liste = <ListeTableau c={c} ligne={ligne} maj={maj} outils={outils} />;
  if (grande) return liste;
  const n = lireLignes(ligne.valeurs[c.code] ?? "", c.colonnes.length).length;
  return (
    <>
      <button type="button" {...commun} className={cx(classe, "cursor-pointer text-left")} onClick={() => setOuverte(true)}>
        {n ? `${n} ligne${n > 1 ? "s" : ""}` : <span className="text-zinc-400">+ Ajouter</span>}
      </button>
      {ouverte && (
        <FeuilleBas titre={nomCase(c)} fermer={() => setOuverte(false)}>
          {liste}
        </FeuilleBas>
      )}
    </>
  );
}

/** Une ligne de tableau en clair : « Instituteur principal, échelon 3 », puis son acte et sa date ; en rouge, ce qui lui manque. */
function direLigne(c: Colonne, x: Record<string, string>): { titre: string; marque?: string; detail: string; manque?: string } {
  const dire = (...l: (string | false | undefined)[]) => l.filter(Boolean).join(" · ");
  const rectificatif = manqueAuRectificatif(x.RECTIFICATIF);
  const enRouge = (reste: string[] = []) => dire(reste.length > 0 && `À remplir : ${reste.join(", ")}`, rectificatif && `Rectificatif : ${rectificatif.replace(/^Il/, "il")}`) || undefined;
  if (c.code === "PROMOTIONS") {
    const nature = c.colonnes.find((k) => k.code === "NATURE")?.options?.find((o) => o.code === x.NATURE)?.libelle ?? x.NATURE;
    const le = x.DATE && jourFr(x.DATE);
    const titre = [x.GRADE, x.ECHELON && `échelon ${x.ECHELON}`].filter(Boolean).join(", ");
    return { titre: titre || nature || "Grade à dire", detail: dire(x.TEXTE, titre ? nature : "", le && !x.TEXTE?.includes(le) && `le ${le}`), manque: enRouge() };
  }
  if (DU_POSTE.includes(c.code)) {
    const nomination = c.code === "NOMINATIONS";
    return {
      titre: nomination ? x.FONCTION || "Fonction à dire" : x.LIEU || "Lieu à dire",
      marque: nomination && encoreSonPoste(x) ? "Poste actuel" : undefined,
      detail: direLigneDuPoste(x, nomination),
      manque: enRouge(manqueALaLigne(x, nomination)),
    };
  }
  const dits = c.colonnes.filter((k) => !estRectificatif(k.code)).map((k) => x[k.code]).filter(Boolean).map(jourFr);
  return { titre: dits[0] ?? "—", detail: dits.slice(1).join(" · "), manque: enRouge() };
}
const AJOUTER_LIGNE: Record<string, string> = { PROMOTIONS: "Ajouter un grade ou un échelon", AFFECTATIONS_SUCCESSIVES: "Ajouter une affectation", NOMINATIONS: "Ajouter une nomination" };
const NOMS_LIGNES: Record<string, string> = { PROMOTIONS: "Grade ou échelon", AFFECTATIONS_SUCCESSIVES: "Affectation", NOMINATIONS: "Nomination" };

/** Un papier de la ligne, et où il en est. */
interface PapierPret extends PapierDeLigne {
  actes: ActesLignes;
  /** Le numéro de sa ligne ; 0 pour celui qui est gardé plus haut. */
  place: number;
  etat: EtatPiece;
  /** Le même papier que celui de l'affectation actuelle : c'est là qu'il est gardé. */
  plusHaut: boolean;
}
type DocsDeLigne = Partial<Record<PapierDeLigne["quel"], DocumentScanne | null>>;
/** Les papiers de l'affectation actuelle, en haut de la même étape. */
const PLUS_HAUT: Record<PapierDeLigne["quel"], string> = { acte: NOTE_AFFECTATION, prise: PRISE_SERVICE, rectificatif: "RECTIFICATIF_AFFECTATION" };
const aPlat = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim().toUpperCase();
/** Sa note d'affectation actuelle, si son numéro est écrit. */
const noteActuelle = (l: Ligne) => (lireReference(l.valeurs[NOTE_AFFECTATION] ?? "").numero ? l.valeurs[NOTE_AFFECTATION] : "");
/** Cette ligne vient de la même note que son affectation actuelle : le directeur affecté et nommé par une seule note. */
const memeNote = (l: Ligne, x: Record<string, string>) => !!noteActuelle(l) && aPlat(sansMention(x.NOTE).reference) === aPlat(noteActuelle(l));
/**
 * Les papiers de cette ligne (« n » : 0 tant qu'elle n'est pas enregistrée). La même note que l'affectation
 * actuelle : son scan est celui d'en haut, on ne le redemande pas. Un papier que l'école téléchargée ne
 * connaît pas encore n'y est pas.
 */
function papiersDeLaLigne(c: Colonne, x: Record<string, string>, n: number, l: Ligne, outils: OutilsCase): PapierPret[] {
  const meme = memeNote(l, x);
  const memes: Record<PapierDeLigne["quel"], boolean> = {
    acte: meme,
    prise: meme && !!x.DATE && versIso(x.DATE) === versIso(l.valeurs.DATE_PRISE_SERVICE ?? ""),
    rectificatif: meme && !!referenceRectificatif(x.RECTIFICATIF) && aPlat(x.RECTIFICATIF) === aPlat(l.valeurs.RECTIFICATIF_AFFECTATION),
  };
  return (PAPIERS_DES_LIGNES[c.code] ?? []).flatMap((papier) => {
    const siens = outils.actes(papier.type);
    if (!siens) return [];
    const etat = n ? siens.etat(n) : null;
    const enHaut = !etat && memes[papier.quel] ? outils.actes(PLUS_HAUT[papier.quel]) : undefined;
    return [enHaut ? { ...papier, actes: enHaut, place: 0, etat: enHaut.etat(0), plusHaut: true } : { ...papier, actes: siens, place: n, etat, plusHaut: false }];
  });
}

/** Une ligne de tableau : on la touche pour la corriger. L'icône de son acte est à droite ; une affectation ou une nomination a un bouton par papier. */
function CarteDuTableau({ c, x, n, ligne, outils, ouvrir }: { c: Colonne; x: Record<string, string>; n: number; ligne: Ligne; outils: OutilsCase; ouvrir: () => void }) {
  const dite = direLigne(c, x);
  const papiers = papiersDeLaLigne(c, x, n, ligne, outils);
  const reference = rectificatifLisible(x.RECTIFICATIF);
  if (!DU_POSTE.includes(c.code)) {
    const [acte, scan] = [papiers.find((p) => p.quel === "acte"), papiers.find((p) => p.quel === "rectificatif")];
    const suite = reference && `${reference}${!scan ? "" : scan.etat === "refuse" ? " · scan refusé, à reprendre" : scan.etat ? " · scanné" : " · pas encore scanné"}`;
    return (
      <CarteLigne n={n} {...dite} suite={suite} ouvrir={ouvrir}>
        {acte && <IconePiece titre={`${acte.titre} (${(NOMS_LIGNES[c.code] ?? "ligne").toLowerCase()} n° ${n})`} {...acte.actes.icone(acte.place)} />}
      </CarteLigne>
    );
  }
  const nomination = c.code === "NOMINATIONS";
  const sujet = nomination ? x.FONCTION : x.LIEU;
  const boutons = papiers
    .filter((p) => p.quel !== "rectificatif" || reference || p.etat)
    .map((p) => <IconePiece key={p.quel} libelle={p.nom} titre={sujet ? `${p.titre} : ${sujet}` : p.titre} detail={p.conseil} {...p.actes.icone(p.place)} />);
  return <CarteLigne n={nomination ? undefined : n} {...dite} suite={reference} papiers={boutons.length ? boutons : undefined} ouvrir={ouvrir} />;
}

/** Ce que l'on sait déjà de la nomination à son poste : la fonction, le lieu, et la note si elle a été signée dans le système. */
function departDeLaNomination(ligne: Ligne, outils: OutilsCase, fonction: string): Record<string, string> {
  const signee = lignesParCode(outils.paquet.colonnes.find((k) => k.code === "AFFECTATIONS_SUCCESSIVES"), ligne)
    .map((x) => sansMention(x.NOTE))
    .find((x) => /^nomination\s*:/i.test(x.mention) && memeFonction(x.mention.replace(/^nomination\s*:/i, ""), fonction));
  return { FONCTION: fonction, EN_COURS: "Oui", LIEU: sansSeparateur(outils.lieu.nom), ...(signee ? { NIVEAU: "Nationale", NOTE: signee.reference } : {}) };
}

/**
 * Les lignes d'un tableau, et « Ajouter… ». Les nominations : le poste d'aujourd'hui en premier (à l'écran
 * seulement : l'ordre gardé ne change pas, chaque papier suit sa ligne) ; en rouge, celle qui manque.
 */
function ListeTableau({ c, ligne, maj, outils }: { c: Colonne; ligne: Ligne; maj: (v: string) => void; outils: OutilsCase }) {
  const [ouverte, setOuverte] = useState<{ n: number; depart?: Record<string, string> } | null>(null);
  const lignes = lireLignes(ligne.valeurs[c.code] ?? "", c.colonnes.length);
  const lues = lignes.map((x) => parCode(c, x));
  const nomination = c.code === "NOMINATIONS";
  const ordre = lues.map((_, i) => i);
  if (nomination) ordre.sort((a, b) => Number(encoreSonPoste(lues[b])) - Number(encoreSonPoste(lues[a])));
  const aEcrire = nominationAEcrire(c, ligne);
  // (chef de bureau par une note locale, et nommé par le ministère : les deux se peuvent)
  const deux = nomination && ["Nationale", "Locale", ""].some((k) => lues.filter((x) => encoreSonPoste(x) && niveauDe(x) === k).length > 1);
  // Relevé de ses fonctions, « à la disposition de… » : aucun poste n'est plus le sien
  const sansPoste = nomination && dispoDe(ligne) !== null && lues.some(encoreSonPoste);
  const enregistrer = (n: number, x: string[], docs: DocsDeLigne) => {
    const lue = parCode(c, x);
    const aUnRectificatif = reponseRectificatif(lue.RECTIFICATIF) === "OUI";
    maj(ecrireLignes(lignes[n] ? lignes.map((y, k) => (k === n ? x : y)) : [...lignes, x]));
    for (const p of papiersDeLaLigne(c, lue, n + 1, ligne, outils)) {
      const doc = docs[p.quel];
      if (p.quel === "rectificatif" && !aUnRectificatif) {
        // (« Non », finalement : son scan pas encore parti s'en va avec la réponse)
        if (p.etat === "attente" || p.etat === "refuse") p.actes.icone(p.place).oter();
      } else if (doc) p.actes.garder(p.place, doc);
    }
    setOuverte(null);
  };
  const retirer = (n: number) => {
    maj(ecrireLignes(lignes.filter((_, k) => k !== n)));
    for (const p of PAPIERS_DES_LIGNES[c.code] ?? []) outils.actes(p.type)?.retirer(n + 1);
    setOuverte(null);
  };
  return (
    <div className="mt-1 space-y-2">
      {aEcrire && (
        <button type="button" onClick={() => setOuverte({ n: lignes.length, depart: departDeLaNomination(ligne, outils, aEcrire) })} className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-rouge-300 bg-rouge-50 px-3 py-2 text-left active:bg-rouge-100">
          <Briefcase className="size-5 shrink-0 text-rouge-700" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-snug font-medium text-encre">{aEcrire}</span>
            <span className="mt-0.5 block text-[12px] leading-snug font-normal text-rouge-700">Sa nomination à ce poste n’est pas écrite. Touchez pour l’ajouter.</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-rouge-600" />
        </button>
      )}
      <ul className="space-y-2 empty:hidden">
        {ordre.map((i) => (
          <CarteDuTableau key={i} c={c} x={lues[i]} n={i + 1} ligne={ligne} outils={outils} ouvrir={() => setOuverte({ n: i })} />
        ))}
      </ul>
      {(sansPoste || deux) && <p className="text-[12px] leading-snug font-normal text-rouge-700">{espacesColles(`${sansPoste ? "Il n’a plus de poste" : "Deux postes actuels"} : touchez celui qui a été quitté, puis « Non ».`)}</p>}
      <BoutonAjouter texte={AJOUTER_LIGNE[c.code] ?? "Ajouter une ligne"} ajouter={() => setOuverte({ n: lignes.length })} />
      {ouverte && (
        <FenetreTableau
          c={c}
          n={ouverte.n}
          avant={lignes[ouverte.n]}
          depart={ouverte.depart}
          ligne={ligne}
          outils={outils}
          fermer={() => setOuverte(null)}
          enregistrer={(x, docs) => enregistrer(ouverte.n, x, docs)}
          retirer={() => retirer(ouverte.n)}
        />
      )}
    </div>
  );
}

/** Nationale : la note vient du ministère ; locale : on l'a mis dans un bureau, un service, une division de sa structure. */
const NIVEAUX = [
  { valeur: "Nationale", detail: "note du ministère" },
  { valeur: "Locale", detail: "bureau, service, division" },
];
function ChoixNiveau({ valeur, maj }: { valeur: string; maj: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {NIVEAUX.map((x) => {
        const oui = valeur === x.valeur;
        return (
          <button key={x.valeur} type="button" aria-pressed={oui} onClick={() => maj(oui ? "" : x.valeur)} className={cx("min-h-16 cursor-pointer rounded-xl border px-2 py-2.5 text-center", oui ? "border-marque-600 bg-marque-600 text-white" : "border-zinc-300 bg-white text-encre active:bg-marque-50")}>
            <span className="block text-[15px] leading-tight font-semibold">{x.valeur}</span>
            <span className={cx("mt-1 block text-[12px] leading-snug", oui ? "text-marque-100" : "text-zinc-500")}>{x.detail}</span>
          </button>
        );
      })}
    </div>
  );
}
/**
 * La note d'une affectation ou d'une nomination : son numéro, ses lettres, sa date. C'est une note de service ;
 * une nomination vient parfois d'un arrêté ou d'un décret : on le choisit alors.
 */
function SaisieNote({ valeur, maj, titre, nomination }: { valeur: string; maj: (v: string) => void; titre: string; nomination: boolean }) {
  const { reference, mention } = sansMention(valeur);
  const [autreActe, setAutreActe] = useState(() => nomination && !/^(note|$)/i.test(lireReference(reference).nature));
  const poser = (y: string) => maj(avecMention(y, mention));
  return (
    <div className="space-y-1.5">
      {autreActe ? (
        <SaisieActe valeur={reference} maj={poser} titre={titre} natures={["Note de service", "Arrêté", "Décret"]} habitude="Note de service" />
      ) : (
        <SaisieReference valeur={reference} maj={poser} nature={natureEcrite(reference, "Note de service")} titre={titre} />
      )}
      {mention && <p className="text-[12px] text-zinc-500">{mention.replace(/^./, (x) => x.toUpperCase())}</p>}
      {nomination && !autreActe && (
        <button type="button" onClick={() => setAutreActe(true)} className="cursor-pointer py-1 text-[13px] text-zinc-500 underline underline-offset-2">
          Ce n’est pas une note de service ?
        </button>
      )}
    </div>
  );
}
/** La note et la prise de service d'une ligne, côte à côte dans sa fenêtre : scannées maintenant, gardées avec « Enregistrer ». */
function ScansDeLigne({ papiers, docs, poser }: { papiers: PapierPret[]; docs: DocsDeLigne; poser: (quel: PapierDeLigne["quel"], d: DocumentScanne | null) => void }) {
  const [scan, setScan] = useState<PapierPret | null>(null);
  if (!papiers.length) return null;
  const conseil = papiers.find((p) => p.conseil && !p.etat && !docs[p.quel])?.conseil;
  return (
    <ChampFenetre titre="Papiers à scanner (facultatif)">
      <div className={cx("grid gap-2", papiers.length > 1 && "grid-cols-2")}>
        {papiers.map((p) => {
          const doc = docs[p.quel];
          const refuse = !doc && p.etat === "refuse";
          const fait = !!doc || (!!p.etat && !refuse);
          const nom = p.nom.toLowerCase();
          return (
            <div key={p.quel} className="flex min-w-0 flex-col gap-1">
              <button
                type="button"
                onClick={() => setScan(p)}
                className={cx("flex min-h-16 w-full flex-1 cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[14px] leading-tight font-medium", refuse ? "bg-rouge-50 text-rouge-800 ring-1 ring-rouge-300" : fait ? "bg-marque-50 text-marque-800 ring-1 ring-marque-200" : "border-2 border-dashed border-marque-400 bg-marque-50/60 text-marque-700 active:bg-marque-100")}
              >
                {doc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={doc.image} alt="" className="h-12 w-9 shrink-0 rounded-md object-cover ring-1 ring-zinc-200" />
                ) : fait ? (
                  <CheckCircle2 className="size-5 shrink-0" />
                ) : (
                  <Camera className="size-5 shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  {refuse ? `Refusée : reprendre la ${nom}` : fait ? `${p.nom} scannée` : `Scanner la ${nom}`}
                  {fait && <span className="mt-0.5 block text-[12px] leading-snug font-normal">{[doc && doc.pages > 1 && `${doc.pages} pages`, !doc && p.plusHaut && "plus haut", "toucher pour reprendre"].filter(Boolean).join(" · ")}</span>}
                </span>
              </button>
              {doc && (
                <button type="button" onClick={() => poser(p.quel, null)} className="w-fit cursor-pointer px-1 py-1 text-[13px] text-zinc-500 underline underline-offset-2">
                  Retirer ce scan
                </button>
              )}
            </div>
          );
        })}
      </div>
      {conseil && <p className="mt-1.5 text-[12px] leading-snug text-zinc-500">{conseil}</p>}
      {scan && (
        <Scanner
          titre={scan.titre}
          fermer={() => setScan(null)}
          termine={(d) => {
            poser(scan.quel, d);
            setScan(null);
          }}
        />
      )}
    </ChampFenetre>
  );
}

const CHEFS_LOCAUX = ["Chef de bureau", "Chef de service", "Chef de division"];
/** À quoi on est nommé, là où il travaille : sa fonction d'aujourd'hui, le titre du chef, les autres postes du lieu ; puis toute la liste. */
function fonctionsNommees(outils: OutilsCase, ligne: Ligne, niveau: string): { rapides: Proposition[]; toutes: Proposition[] } {
  const c = outils.paquet.colonnes.find((k) => k.code === "FONCTION_STRUCTURE");
  const { duLieu, toutes } = fonctionsDuLieu(outils.lieu, c?.parLieu, c?.choix ?? SANS_CHOIX);
  const dire = (x: string): Proposition => ({ valeur: x, libelle: x });
  const vues = new Set<string>();
  // (« Enseignant » : on y est affecté, pas nommé)
  const seules = (l: Proposition[]) => l.filter((x) => enseigne(x.valeur) !== true && !vues.has(cleFonction(x.valeur)) && !!vues.add(cleFonction(x.valeur)));
  const chefs = CHEFS_LOCAUX.map(dire);
  const rapides = seules([fonctionIci(ligne), ...(niveau === "Locale" ? CHEFS_LOCAUX : [])].filter(estUnPosteNomme).map(dire).concat(duLieu.filter((x) => estUnPosteNomme(x.valeur))));
  const suite = seules([...toutes, ...chefs]);
  return { rapides: rapides.slice(0, 5), toutes: [...rapides, ...suite.filter((x) => estUnPosteNomme(x.valeur)), ...suite.filter((x) => !estUnPosteNomme(x.valeur))] };
}

/** L'ordre des cases : l'acte d'abord, c'est le papier que l'agent montre. */
const ORDRE_CASES: Record<string, string[]> = { PROMOTIONS: ["TEXTE"], AFFECTATIONS_SUCCESSIVES: ["NIVEAU", "NOTE", "LIEU", "DATE"], NOMINATIONS: ["NIVEAU", "NOTE", "FONCTION", "EN_COURS", "FIN", "LIEU", "DATE"] };
const INTITULES: Record<string, string> = {
  TEXTE: "Acte",
  NATURE: "Nature du changement",
  // (la date d'effet, « pour compter du » : souvent plus ancienne que la signature de l'arrêté, 22/12/2026)
  "PROMOTIONS.DATE": "Date d’effet (« pour compter du »)",
  "AFFECTATIONS_SUCCESSIVES.NOTE": "Note d’affectation",
  "NOMINATIONS.NOTE": "Note de nomination",
};
const INTITULES_DU_POSTE: Record<string, string> = { NIVEAU: "Nationale ou locale ?", FONCTION: "Fonction", EN_COURS: "Est-ce encore son poste aujourd’hui ?", FIN: "Jusqu’au (si on le sait)", LIEU: "Lieu de service", DATE: "Date de prise de service" };

/**
 * Une ligne de tableau dans sa fenêtre : l'acte aidé, la date, le grade et l'échelon choisis. Pour une
 * affectation ou une nomination (29/12/2026) : nationale ou locale, la note, le lieu, la prise de service et
 * leurs scans ; pour une nomination, la fonction aussi, et si c'est encore son poste.
 */
function FenetreTableau({ c, n, avant, depart, ligne, outils, fermer, enregistrer, retirer }: { c: Colonne; /** Sa place dans la liste, à partir de 0. */ n: number; /** La ligne à corriger ; absente : on en ajoute une. */ avant?: string[]; /** Ce que l'on sait déjà d'une ligne à ajouter. */ depart?: Record<string, string>; ligne: Ligne; outils: OutilsCase; fermer: () => void; enregistrer: (x: string[], docs: DocsDeLigne) => void; retirer: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => (avant ? parCode(c, avant) : (depart ?? {})));
  const [docs, setDocs] = useState<DocsDeLigne>({});
  const [reprises, setReprises] = useState(0);
  // (ce que « encore son poste » a rempli, la fonction et le lieu d'en haut, s'en va si l'on répond « non »)
  const [remplies, setRemplies] = useState<string[]>(depart?.LIEU ? ["LIEU"] : []);
  const changer = (x: Record<string, string>) => setV((y) => ({ ...y, ...x }));
  const poser = (quel: PapierDeLigne["quel"], d: DocumentScanne | null) => setDocs((y) => ({ ...y, [quel]: d }));
  // La date du changement est le plus souvent celle de l'acte : elle se remplit avec lui si elle est vide
  const dateDeLActe = (d: string) => setV((y) => (y.DATE ? y : { ...y, DATE: d }));
  const nomination = c.code === "NOMINATIONS";
  const duPoste = DU_POSTE.includes(c.code);
  const niveau = niveauDe(v);
  // Là où on le recense ; à la disposition, il n'est nulle part
  const place = dispoDe(ligne) === null;
  const ici = place ? sansSeparateur(nomination || niveau === "Locale" ? outils.lieu.nom : outils.paquet.ecole.nom) : "";
  const unites = place && niveau === "Locale" ? [...new Map((outils.paquet.unites ?? []).map((u) => [sansSeparateur(u.nom), { valeur: sansSeparateur(u.nom), libelle: sansSeparateur(u.nom), detail: u.sigle ?? undefined }])).values()] : [];
  const occuper = (r: string) => {
    const enHaut: Record<string, string> = { FONCTION: estUnPosteNomme(fonctionIci(ligne)) ? sansSeparateur(fonctionIci(ligne)) : "", LIEU: ici };
    const vides = Object.keys(enHaut).filter((k) => enHaut[k] && !v[k]?.trim());
    changer({ EN_COURS: r, ...(r === "Non" ? {} : { FIN: "" }), ...Object.fromEntries(r === "Oui" ? vides.map((k) => [k, enHaut[k]]) : remplies.map((k) => [k, ""])) });
    setRemplies(r === "Oui" ? [...remplies, ...vides] : []);
  };
  /** Écrit à la main : la case ne se vide plus toute seule. */
  const ecrire = (code: string, y: string) => {
    setRemplies(remplies.filter((k) => k !== code));
    changer({ [code]: y });
  };
  // Nommé et affecté par la même note : on la reprend d'en haut, sans la retaper ni la rescanner
  const aReprendre = nomination && !v.NOTE && !plusSonPoste(v) ? noteActuelle(ligne) : "";
  const reprendre = () => {
    changer({ NOTE: aReprendre, DATE: v.DATE || versIso(ligne.valeurs.DATE_PRISE_SERVICE ?? ""), RECTIFICATIF: v.RECTIFICATIF || (ligne.valeurs.RECTIFICATIF_AFFECTATION ?? "") });
    setReprises((x) => x + 1);
  };
  const papiers = papiersDeLaLigne(c, v, avant ? n + 1 : 0, ligne, outils);
  const [acte, scan] = [papiers.find((p) => p.quel === "acte"), papiers.find((p) => p.quel === "rectificatif")];
  const fonctions = nomination ? fonctionsNommees(outils, ligne, niveau) : null;
  const rang = (code: string) => (ORDRE_CASES[c.code]?.includes(code) ? ORDRE_CASES[c.code].indexOf(code) : 99);
  const cases = c.colonnes.filter((k) => !estRectificatif(k.code) && (!nomination || k.code !== "FIN" || plusSonPoste(v) || !!v.FIN)).sort((a, b) => rang(a.code) - rang(b.code));
  const saisie = (k: Colonne["colonnes"][number], titre: string) => {
    const x = v[k.code] ?? "";
    const maj = (y: string) => ecrire(k.code, y);
    if (duPoste && k.code === "NIVEAU") return <ChoixNiveau valeur={niveau} maj={maj} />;
    if (duPoste && k.code === "NOTE")
      return (
        <div className="space-y-2">
          {aReprendre && (
            <button type="button" onClick={reprendre} className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-marque-400 bg-marque-50/60 px-3 py-2 text-left active:bg-marque-100">
              <Link2 className="size-5 shrink-0 text-marque-700" />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] leading-snug font-medium text-marque-800">C’est la même note que son affectation actuelle</span>
                <span className="block text-[12px] leading-snug text-zinc-600">{aReprendre}</span>
              </span>
            </button>
          )}
          <SaisieNote key={reprises} valeur={x} maj={maj} titre={nomination ? "Note de nomination" : "Note"} nomination={nomination} />
          {acte?.plusHaut && <p className="text-[12px] leading-snug text-marque-800">Même note que l’affectation actuelle, plus haut : un seul scan suffit.</p>}
        </div>
      );
    if (fonctions && k.code === "FONCTION")
      return (
        <div className="space-y-2">
          <ChoixListe titre={titre} valeur={x} maj={maj} liste={fonctions.toutes} />
          {!x && <ChoixRapides choix={fonctions.rapides} prendre={maj} nom="Les postes d’ici" />}
        </div>
      );
    if (nomination && k.code === "EN_COURS") return <DeuxChoix valeur={encoreSonPoste(v) ? "Oui" : plusSonPoste(v) ? "Non" : ""} choix={[["Oui", "Oui"], ["Non", "Non"]]} maj={occuper} />;
    if (duPoste && k.code === "LIEU")
      return (
        <div className="space-y-2">
          {unites.length ? <ChoixListe titre={titre} valeur={x} maj={maj} liste={unites} libre /> : <input className={CASE_FENETRE} aria-label={titre} value={x} onChange={(e) => maj(sansSeparateur(e.target.value))} />}
          {!x.trim() && ici && <ChoixRapides choix={[{ valeur: ici, libelle: `Ici : ${ici}` }]} prendre={maj} nom="Là où on le recense" />}
        </div>
      );
    if (k.code === "TEXTE") return <SaisieActe valeur={x} maj={maj} titre="Acte" dateChoisie={dateDeLActe} />;
    if (k.code === "NOTE") return <SaisieReference valeur={x} maj={maj} nature={natureEcrite(x, "Note de service")} titre="Note" />;
    if (k.type === "DATE")
      return (
        <>
          <ChoixDate valeur={versIso(x)} maj={maj} titre={titre} />
          {c.code === "PROMOTIONS" && <p className="mt-1 text-[12px] leading-snug text-zinc-500">Si l’arrêté dit « pour compter du … », mettez cette date, pas celle de la signature. Prise de l’acte, elle se change ici.</p>}
        </>
      );
    if (k.code === "ECHELON") return <ChoixAToucher code="ECHELON" valeur={x} maj={maj} titre={k.libelle} />;
    if (k.code === "GRADE") return <ChoixListe titre={k.libelle} valeur={x} maj={maj} liste={outils.grades} />;
    if (k.type === "LISTE" && k.options?.length)
      return (
        <select className={cx(CASE_FENETRE, "cursor-pointer px-2")} aria-label={k.libelle} value={k.options.find((o) => o.code === x || o.libelle === x)?.libelle ?? x} onChange={(e) => maj(e.target.value)}>
          <option value="">—</option>
          {x && !k.options.some((o) => o.code === x || o.libelle === x) && <option value={x}>{x}</option>}
          {k.options.map((o) => (
            <option key={o.code} value={o.libelle}>
              {o.libelle}
            </option>
          ))}
        </select>
      );
    return <input className={CASE_FENETRE} aria-label={k.libelle} inputMode={k.type === "NOMBRE" ? "numeric" : undefined} value={x} onChange={(e) => maj(sansSeparateur(e.target.value))} />;
  };
  return (
    <FenetreLigne
      titre={!avant ? (AJOUTER_LIGNE[c.code] ?? "Ajouter une ligne") : nomination ? "Nomination" : `${NOMS_LIGNES[c.code] ?? "Ligne"} n° ${n + 1}`}
      fermer={fermer}
      attente={cases.some((k) => v[k.code]?.trim()) ? null : "Remplissez au moins une case"}
      // (une case de plus, venue d'une version plus récente, est gardée)
      enregistrer={() => enregistrer([...c.colonnes.map((k) => v[k.code] ?? ""), ...(avant?.slice(c.colonnes.length) ?? [])], docs)}
      retirer={avant ? retirer : undefined}
    >
      {cases.map((k) => {
        const titre = INTITULES[`${c.code}.${k.code}`] ?? INTITULES[k.code] ?? (duPoste ? INTITULES_DU_POSTE[k.code] : undefined) ?? k.libelle;
        return (
          <ChampFenetre key={k.code} titre={titre}>
            {saisie(k, titre)}
          </ChampFenetre>
        );
      })}
      {duPoste ? <ScansDeLigne papiers={papiers.filter((p) => p.quel !== "rectificatif")} docs={docs} poser={poser} /> : acte && <PieceDeLigne titre={acte.titre} etat={acte.etat} scanne={docs.acte ?? null} setScanne={(d) => poser("acte", d)} />}
      {c.colonnes.some((k) => estRectificatif(k.code)) && (
        <div className={BOITE_RECTIFICATIF}>
          <ChampFenetre titre={QUESTION_RECTIFICATIF}>
            <SaisieRectificatif valeur={v.RECTIFICATIF ?? ""} maj={(y) => changer({ RECTIFICATIF: y })} de={NOTE_DE_LA_LIGNE[c.code] ?? "cet acte"} />
          </ChampFenetre>
          {scan && (reponseRectificatif(v.RECTIFICATIF) === "OUI" || scan.etat) && <PieceDeLigne titre="Scan du rectificatif" etat={scan.etat} scanne={docs.rectificatif ?? null} setScanne={(d) => poser("rectificatif", d)} />}
        </div>
      )}
    </FenetreLigne>
  );
}

/* ------------------------------ Autres diplômes ------------------------------ */

interface Diplome {
  diplome: string;
  specialite: string;
  ecole: string;
  annee: string;
  reste: string[];
}
const DIPLOME_VIDE: Diplome = { diplome: "", specialite: "", ecole: "", annee: "", reste: [] };
/** Le choix « Autre (à écrire) » de la liste des diplômes : jamais gardé, c'est le nom écrit qui l'est. */
const DIPLOME_AUTRE = "__AUTRE__";
// Même format d'échange que les enfants (« Diplôme | Spécialité | École | Année ; … ») : jamais tapé
const lireDiplomes = (v: string): Diplome[] =>
  v
    .split(" ; ")
    .map((x) => x.split(" | "))
    .filter((x) => x.some((y) => y.trim()))
    .map(([diplome = "", specialite = "", ecole = "", annee = "", ...reste]) => ({ diplome: diplome.trim(), specialite: specialite.trim(), ecole: ecole.trim(), annee: annee.trim(), reste }));
const ecrireDiplomes = (l: Diplome[]) =>
  l
    .filter((d) => d.diplome || d.specialite.trim() || d.ecole.trim() || d.annee)
    .map((d) => [d.diplome, d.specialite.trim(), d.ecole.trim(), d.annee, ...d.reste].join(" | ").replace(/(\s\|\s)+$/, ""))
    .join(" ; ");

/** Grille : un bouton « 2 diplômes » qui ouvre la liste ; une personne à la fois : la liste directement. */
function CaseDiplomes({ c, valeur, maj, grande, classe, commun, specialites, actes }: { c: Colonne; valeur: string; maj: (v: string) => void; grande?: boolean; classe: string; commun: Record<string, unknown>; specialites: Proposition[]; actes?: ActesLignes }) {
  const [ouverte, setOuverte] = useState(false);
  const n = lireDiplomes(valeur).length;
  const liste = <ListeDiplomes c={c} valeur={valeur} maj={maj} specialites={specialites} actes={actes} />;
  if (grande) return liste;
  return (
    <>
      <button type="button" {...commun} className={cx(classe, "cursor-pointer text-left")} onClick={() => setOuverte(true)}>
        {n ? `${n} diplôme${n > 1 ? "s" : ""}` : <span className="text-zinc-400">+ Diplômes</span>}
      </button>
      {ouverte && (
        <FeuilleBas titre="Autres diplômes" fermer={() => setOuverte(false)}>
          {liste}
        </FeuilleBas>
      )}
    </>
  );
}

/** Une carte par diplôme, avec l'icône de son scan (20/12/2026) ; la saisie se fait dans sa fenêtre. */
function ListeDiplomes({ c, valeur, maj, specialites, actes }: { c: Colonne; valeur: string; maj: (v: string) => void; specialites: Proposition[]; actes?: ActesLignes }) {
  const diplomes = lireDiplomes(valeur);
  const [ouvert, setOuvert] = useState<number | null>(null);
  const choix = c.colonnes?.find((x) => x.code === "DIPLOME")?.options ?? [];
  const nom = (code: string) => choix.find((o) => o.code === code)?.libelle ?? (code || "Diplôme à dire");
  return (
    <>
      <Lignes texte="Ajouter un diplôme" ajouter={() => setOuvert(diplomes.length)}>
        {diplomes.map((d, i) => (
          <CarteLigne key={i} n={i + 1} titre={[nom(d.diplome), d.specialite].filter(Boolean).join(" · ")} detail={[d.ecole, d.annee].filter(Boolean).join(" · ")} ouvrir={() => setOuvert(i)}>
            {actes && <IconePiece titre={`Diplôme : ${nom(d.diplome)}`} {...actes.icone(i + 1)} />}
          </CarteLigne>
        ))}
      </Lignes>
      {ouvert !== null && (
        <FenetreDiplome
          choix={choix}
          diplome={diplomes[ouvert]}
          specialites={specialites}
          etatScan={actes ? (diplomes[ouvert] ? actes.etat(ouvert + 1) : null) : undefined}
          fermer={() => setOuvert(null)}
          retirer={() => {
            maj(ecrireDiplomes(diplomes.filter((_, k) => k !== ouvert)));
            actes?.retirer(ouvert + 1);
            setOuvert(null);
          }}
          enregistrer={(d, scan) => {
            maj(ecrireDiplomes(diplomes[ouvert] ? diplomes.map((x, k) => (k === ouvert ? d : x)) : [...diplomes, d]));
            if (scan) actes?.garder(ouvert + 1, scan);
            setOuvert(null);
          }}
        />
      )}
    </>
  );
}

/** Le diplôme, sa série ou sa spécialité (rien pour le CEPE et le BEPC), l'école, et l'année choisie. */
function FenetreDiplome({ choix, diplome, specialites, etatScan, fermer, enregistrer, retirer }: { choix: { code: string; libelle: string }[]; diplome?: Diplome; specialites: Proposition[]; /** Absent : la fiche ne demande pas ce scan. */ etatScan?: EtatPiece; fermer: () => void; enregistrer: (d: Diplome, scan: DocumentScanne | null) => void; retirer: () => void }) {
  const [d, setD] = useState<Diplome>(diplome ?? DIPLOME_VIDE);
  const [scan, setScan] = useState<DocumentScanne | null>(null);
  // « Autre » : un diplôme absent de la liste, écrit en entier (DG, 22/12/2026) ; un diplôme de la base
  // hors de la liste s'y retrouve aussi, écrit dans la case
  const [autre, setAutre] = useState(() => !!d.diplome && !choix.some((o) => o.code === d.diplome));
  const famille = familleDiplome(d.diplome);
  // Changer de diplôme : la série du bac n'est pas une spécialité de licence
  const prendre = (code: string) => setD({ ...d, diplome: code, specialite: familleDiplome(code) === famille ? d.specialite : "" });
  const choisir = (code: string) => {
    setAutre(code === DIPLOME_AUTRE);
    prendre(code === DIPLOME_AUTRE ? "" : code);
  };
  return (
    <FenetreLigne titre={diplome ? "Diplôme" : "Ajouter un diplôme"} fermer={fermer} attente={d.diplome.trim() ? null : autre ? "Écrivez le nom du diplôme" : "Choisissez d’abord le diplôme"} enregistrer={() => enregistrer({ ...d, diplome: d.diplome.trim() }, scan)} retirer={diplome ? retirer : undefined}>
      <ChampFenetre titre="Diplôme">
        <select className={cx(CASE_FENETRE, "cursor-pointer px-2")} aria-label="Diplôme" value={autre ? DIPLOME_AUTRE : d.diplome} onChange={(e) => choisir(e.target.value)}>
          <option value="">— Choisir —</option>
          {choix.map((o) => (
            <option key={o.code} value={o.code}>
              {o.libelle}
            </option>
          ))}
          <option value={DIPLOME_AUTRE}>Autre (à écrire)</option>
        </select>
        {autre && <input className={cx(CASE_FENETRE, "mt-2")} aria-label="Nom du diplôme" placeholder="Écrivez le diplôme, ex. : CAP de menuiserie" autoFocus={!d.diplome} value={d.diplome} onChange={(e) => prendre(sansSeparateur(e.target.value))} />}
      </ChampFenetre>
      {famille !== "AUCUN" && (famille !== "SANS" || d.specialite) && (
        <ChampFenetre titre={famille === "BAC" ? "Série" : "Spécialité"}>
          <ChoixListe titre={famille === "BAC" ? "Série du baccalauréat" : "Spécialité du diplôme"} valeur={d.specialite} maj={(v) => setD({ ...d, specialite: v })} liste={propositionsDiplome(d.diplome, specialites)} />
        </ChampFenetre>
      )}
      <ChampFenetre titre="École ou établissement (facultatif)">
        <input className={CASE_FENETRE} aria-label="École ou établissement" value={d.ecole} onChange={(e) => setD({ ...d, ecole: sansSeparateur(e.target.value) })} />
      </ChampFenetre>
      <ChampFenetre titre="Année d’obtention">
        <ChoixAnnee valeur={d.annee} maj={(v) => setD({ ...d, annee: v })} titre="Année d’obtention" />
      </ChampFenetre>
      {etatScan !== undefined && <PieceDeLigne titre="Scan du diplôme" etat={etatScan} scanne={scan} setScanne={setScan} />}
    </FenetreLigne>
  );
}

/**
 * Le diplôme professionnel actuel : choisi dans la liste ou, en dernier choix, « Autre (à écrire) ».
 * Sur la fiche, le nom s'écrit juste dessous ; dans la grille, dans une fenêtre. Un diplôme de la base
 * hors de la liste (« BAC BG ») se retrouve sous « Autre » et se corrige là.
 */
function CaseDiplomeActuel({ c, valeur, maj, grande, classe, commun }: { c: Colonne; valeur: string; maj: (v: string) => void; grande: boolean; classe: string; commun: Record<string, unknown> }) {
  const horsListe = !!valeur && !c.options.some((o) => o.code === valeur);
  // (« BAC » tapé en entier est aussi un choix de la liste : la case reste ouverte pendant la frappe)
  const [ecrit, setEcrit] = useState(false);
  const [fenetre, setFenetre] = useState<string | null>(null);
  const autre = horsListe || ecrit;
  const choisir = (code: string) => {
    if (code === DIPLOME_AUTRE && !grande) return setFenetre(horsListe ? valeur : "");
    setEcrit(code === DIPLOME_AUTRE);
    maj(code === DIPLOME_AUTRE ? "" : code);
  };
  return (
    <>
      <select {...commun} className={classe} value={autre && grande ? DIPLOME_AUTRE : valeur} onChange={(e) => choisir(e.target.value)}>
        <option value="">—</option>
        {horsListe && !grande && <option value={valeur}>{valeur}</option>}
        {c.options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.libelle}
          </option>
        ))}
        <option value={DIPLOME_AUTRE}>Autre (à écrire)</option>
      </select>
      {autre && grande && (
        <input
          className={cx(classe, "mt-2")}
          aria-label="Nom du diplôme"
          placeholder="Écrivez le diplôme, ex. : CAP de menuiserie"
          maxLength={200}
          autoFocus={ecrit && !valeur}
          value={valeur}
          onChange={(e) => {
            setEcrit(true);
            maj(e.target.value.trimStart());
          }}
        />
      )}
      {fenetre !== null && (
        <FenetreLigne
          titre={c.libelle}
          fermer={() => setFenetre(null)}
          attente={fenetre.trim() ? null : "Écrivez le nom du diplôme"}
          enregistrer={() => {
            maj(fenetre.trim());
            setFenetre(null);
          }}
        >
          <ChampFenetre titre="Nom du diplôme">
            <input className={CASE_FENETRE} aria-label="Nom du diplôme" placeholder="Écrivez le diplôme, ex. : CAP de menuiserie" maxLength={200} autoFocus value={fenetre} onChange={(e) => setFenetre(e.target.value)} />
          </ChampFenetre>
        </FenetreLigne>
      )}
    </>
  );
}

const ecrireCase = (setEtat: (f: (e: Etat) => Etat) => void, cle: string, code: string, v: string) =>
  setEtat((e) => ({
    ...e,
    lignes: e.lignes.map((l) => {
      if (l.cle !== cle) return l;
      const valeurs = code === "FONCTION_STRUCTURE" ? avecFonction(e.paquet, l, v) : { ...l.valeurs, [code]: v };
      // « À la disposition » : à celle de la DDEPPSA du département (ou de la DGRHAS), qu'on peut changer ; toute autre réponse, il a un poste
      if (code === "STATUT_ACTIVITE" && !l.aussi && (v === A_LA_DISPOSITION) !== (dispoDe(l) !== null)) {
        const d = dispositionHabituelle(e.paquet);
        const suite = { ...l, erreur: undefined, valeurs };
        return v !== A_LA_DISPOSITION ? avecPoste(e.paquet, suite, bureauDe(e.paquet, l)) : d ? aLaDispositionDe(e.paquet, suite, d.id) : suite;
      }
      // Le nombre d'enfants suit la liste, sans jamais écraser un nombre tapé plus grand (18/12/2026 :
      // « 5 » tapé, un seul enfant écrit, on voyait 1). Il ne redescend que s'il suivait déjà la liste.
      if (code === "ENFANTS" && "NOMBRE_ENFANTS" in valeurs) {
        const compter = (t: string | undefined) => lireEnfants(t ?? "").filter((x) => x.nom || x.date).length;
        const n = compter(v);
        const tape = Number(l.valeurs.NOMBRE_ENFANTS) || 0;
        if (n && (n > tape || tape === compter(l.valeurs.ENFANTS))) valeurs.NOMBRE_ENFANTS = String(n);
      }
      // La nature choisie s'écrit dans la référence déjà tapée (« Arrêté n° 20464… » → « Décret n° 20464… »)
      if (code === "NATURE_TEXTE_RECRUTEMENT") {
        const r = lireReference(valeurs.TEXTE_RECRUTEMENT ?? "");
        if (r.numero && v) valeurs.TEXTE_RECRUTEMENT = ecrireReference({ ...r, nature: NATURES_RECRUTEMENT[v] ?? v });
      }
      // Un autre diplôme : la série du bac n'est pas la spécialité d'une licence
      if (code === "DIPLOME_PRO" && valeurs.SPECIALITE_DIPLOME && familleDiplome(v) !== familleDiplome(l.valeurs.DIPLOME_PRO)) valeurs.SPECIALITE_DIPLOME = "";
      // … et son cycle change avec lui (28/12/2026) ; revenu au diplôme de la base, celui de la base
      const cycle = code === "DIPLOME_PRO" && e.paquet.colonnes.find((c) => c.code === "CYCLE_DIPLOME");
      if (cycle) valeurs.CYCLE_DIPLOME = (v === l.origine.DIPLOME_PRO && l.origine.CYCLE_DIPLOME) || cycleApresDiplome(cycle.parDiplome, l.valeurs.DIPLOME_PRO, v, l.valeurs.CYCLE_DIPLOME);
      // La date de la dernière promotion suit la ligne la plus récente des grades successifs (DG, 22/12/2026)
      if ((code === "PROMOTIONS" || code === "DATE_GRADE") && "DATE_GRADE" in valeurs) {
        const r = dateDePromotionQuiSuit(
          { date: l.valeurs.DATE_GRADE ?? "", promotions: l.valeurs.PROMOTIONS ?? "", sous: l.dateGradeSous },
          { promotions: valeurs.PROMOTIONS ?? "", tapee: code === "DATE_GRADE" ? v : undefined },
          l.origine.DATE_GRADE ?? "",
        );
        valeurs.DATE_GRADE = r.date;
        return { ...l, erreur: undefined, valeurs, dateGradeSous: r.sous };
      }
      return { ...l, erreur: undefined, valeurs };
    }),
  }));
const ecrireStatut = (setEtat: (f: (e: Etat) => Etat) => void, cle: string, v: string) => setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === cle ? { ...l, statut: v, erreur: undefined } : l)) }));
const retirer = (setEtat: (f: (e: Etat) => Etat) => void, cle: string) => setEtat((e) => ({ ...e, lignes: e.lignes.filter((l) => l.cle !== cle) }));
const manquantsGardes = new WeakMap<Ligne, { c: Colonne[]; codes: string[] }>();
const codesManquants = (p: Paquet, l: Ligne) => {
  const deja = manquantsGardes.get(l);
  if (deja?.c === p.colonnes) return deja.codes;
  const codes = p.colonnes.filter((c) => obligatoire(c, l) && !l.valeurs[c.code]).map((c) => c.code);
  manquantsGardes.set(l, { c: p.colonnes, codes });
  return codes;
};
const manquantes = (p: Paquet, l: Ligne) => codesManquants(p, l).length;
/** Ce qui manque, en mots (« téléphone, diplôme »). */
/** Le nom de chaque partie de la fiche. */
const PARTIES_FICHE: Record<string, string> = {
  IDENTITE: "Identité",
  FAMILLE: "Famille",
  CONTACTS: "Contacts",
  CARRIERE: "Carrière",
  FORMATION: "Formation",
  POSTE: "Poste et affectations",
  RATTACHEMENT: "Rattachement",
  SITUATION: "Position et activité",
};

/** L'icône de chaque étape de la fiche. */
const ICONES_ETAPES: Record<string, React.ReactNode> = {
  PRESENCE: <ClipboardCheck />,
  "S:IDENTITE": <IdCard />,
  "S:FAMILLE": <Users />,
  "S:CONTACTS": <Phone />,
  "S:CARRIERE": <Briefcase />,
  "S:FORMATION": <GraduationCap />,
  "S:POSTE": <Building2 />,
  "S:RATTACHEMENT": <Link2 />,
  "S:SITUATION": <Activity />,
  PIECES: <Camera />,
  FIN: <CheckCircle2 />,
};

/** Le parcours de l'agent : son diplôme, son cycle, sa série ou spécialité, l'école, l'année. */
const ORDRE_FORMATION = ["DIPLOME_PRO", "CYCLE_DIPLOME", "SPECIALITE_DIPLOME", "ECOLE_FORMATION", "PROMOTION_FORMATION", "AUTRES_DIPLOMES"];
/** Sa fonction, puis le cycle et la spécialité : avec son poste, en premier, pas au bout de la formation (19/12/2026). */
const AVEC_LE_POSTE = ["FONCTION_STRUCTURE", "CYCLE", "SPECIALITE"];
type EtapeFiche = { code: string; titre: string; colonnes: Colonne[]; vides: number; /** Cases que le serveur n'a pas prises. */ refus: number; papiers: PapierPlace[] };
/** Ce qui reste dans une étape : « 1 à corriger · 2 à remplir » (null : rien). */
const resteDeLEtape = (e: EtapeFiche) => [e.refus ? `${e.refus} à corriger` : "", e.vides ? `${e.vides} à remplir` : ""].filter(Boolean).join(" · ") || null;

/** Le scan du recrutement a changé de nom (29/12/2026) : le nouveau aussi pour une école téléchargée avant ; la note d'affectation a le sien. */
const ANCIENS_NOMS_PAPIERS: Record<string, { avant: string; nom: string }> = { TEXTE_RECRUTEMENT: { avant: "Note ou contrat de recrutement ou d’affectation", nom: "Note ou contrat de recrutement" }, PRISE_SERVICE: { avant: "Prise de service", nom: "Prise de service actuelle" } };
const piecesAJour = parObjet((l: TypePiece[]) => l.map((x) => (ANCIENS_NOMS_PAPIERS[x.code]?.avant === x.libelle ? { ...x, libelle: ANCIENS_NOMS_PAPIERS[x.code].nom } : x)));
const AUCUNE_PIECE: TypePiece[] = [];
const piecesDe = (p: Paquet) => piecesAJour(p.pieces ?? lire<{ pieces?: TypePiece[] }>("base:colonnes")?.pieces ?? AUCUNE_PIECE);

/**
 * Chaque papier dans son volet (20/12/2026, à la place de l'étape « Photos des papiers » à la fin) :
 * ceux de l'identité en haut de l'étape, les autres juste après la rubrique qu'ils prouvent. La
 * première rubrique à l'écran sert de place ; aucune (retirée par la DGRHAS) : au bas du volet.
 */
const PLACES_PAPIERS: Record<string, { volet: string; apres?: string[] }> = {
  PHOTO: { volet: "IDENTITE" },
  ACTE_NAISSANCE: { volet: "IDENTITE" },
  CNI: { volet: "IDENTITE" },
  ACTE_MARIAGE: { volet: "FAMILLE", apres: ["SITUATION_MATRIMONIALE"] },
  ACTE_DIVORCE: { volet: "FAMILLE", apres: ["SITUATION_MATRIMONIALE"] },
  BULLETIN_SOLDE: { volet: "CARRIERE", apres: ["INDICE_SOLDE", "MATRICULE_SOLDE"] },
  TEXTE_RECRUTEMENT: { volet: "CARRIERE", apres: ["TEXTE_RECRUTEMENT", "NATURE_TEXTE_RECRUTEMENT", "DATE_RECRUTEMENT"] },
  RECTIFICATIF_RECRUTEMENT: { volet: "CARRIERE", apres: ["RECTIFICATIF_RECRUTEMENT"] },
  ARRETE_GRADE: { volet: "CARRIERE", apres: ["PROMOTIONS", "DATE_GRADE", "ECHELON", "GRADE"] },
  DIPLOME: { volet: "FORMATION", apres: ["CYCLE_DIPLOME", "DIPLOME_PRO", "SPECIALITE_DIPLOME"] },
  [NOTE_AFFECTATION]: { volet: "POSTE", apres: [NOTE_AFFECTATION] },
  RECTIFICATIF_AFFECTATION: { volet: "POSTE", apres: ["RECTIFICATIF_AFFECTATION"] },
  [PRISE_SERVICE]: { volet: "POSTE", apres: ["DATE_PRISE_SERVICE"] },
  [PREMIERE_PRISE]: { volet: "POSTE", apres: [DATE_PREMIERE_PRISE, PREMIERE_PRISE] },
  ATTESTATION_PRESENCE: { volet: "POSTE", apres: ["REFERENCE_PRESENCE", "PRESENCE_POSTE"] },
};
/** Un papier et sa place : après quelle rubrique (« haut » : en tête de l'étape ; null : au bas). */
interface PapierPlace {
  piece: TypePiece;
  apres: string | null;
}
/** Les noms courts des papiers, tant que la DGRHAS ne les a pas renommés. */
const NOMS_PAPIERS: Record<string, { defaut: string; nom: string }> = {
  PHOTO: { defaut: "Photo d’identité en couleur", nom: "Photo d’identité" },
  CNI: { defaut: "CNI ou autre pièce d’identité valide", nom: "Carte d’identité" },
  BULLETIN_SOLDE: { defaut: "Bulletin de solde récent (3 mois au plus)", nom: "Bulletin de solde" },
  RECTIFICATIF_RECRUTEMENT: { defaut: "Rectificatif de la note ou du contrat de recrutement", nom: "Rectificatif du recrutement" },
  RECTIFICATIF_AFFECTATION: { defaut: "Rectificatif de la note d’affectation actuelle", nom: "Rectificatif de l’affectation" },
  ARRETE_GRADE: { defaut: "Arrêté de la dernière promotion, de l’avancement ou du reclassement", nom: "Dernier arrêté" },
  [NOTE_AFFECTATION]: { defaut: "Note d’affectation actuelle", nom: "Note d’affectation" },
  ATTESTATION_PRESENCE: { defaut: "Attestation de présence au poste", nom: "Attestation de présence" },
};
const nomPapier = (x: TypePiece) => (NOMS_PAPIERS[x.code]?.defaut === x.libelle ? NOMS_PAPIERS[x.code].nom : x.libelle);

/** Le papier pris sur place, pas encore parti (les pièces des lignes ont leur propre icône). */
const papierPris = (l: Ligne, code: string) => (l.photos ?? []).filter((x) => x.type === code && !x.ligne).at(-1);
const etatPapier = (l: Ligne, code: string): EtatPiece => {
  const x = papierPris(l, code);
  return x ? (x.erreur ? "refuse" : "attente") : (l.piecesPrises ?? []).includes(code) ? "envoye" : null;
};
/** Sa condition est remplie : marié, pour l'acte de mariage ; « oui » à la question, pour un rectificatif. */
const conditionPapier = (x: TypePiece, l: Ligne) => {
  if (!x.si) return true;
  const v = l.valeurs[x.si.champ] ?? "";
  return estRectificatif(x.si.champ) ? reponseRectificatif(v) === "OUI" : x.si.valeurs.length ? x.si.valeurs.includes(v) : !!v;
};
/** Ce papier concerne-t-il cet agent ? (l'acte d'un enfant se prend devant son nom ; l'acte de mariage, pour un marié) */
const papierUtile = (x: TypePiece, l: Ligne) => x.code !== ACTE_ENFANT && !x.nombreSelon && !(x.posteSeulement && !DE_LA_NOTE.includes(x.code) && dispoDe(l) !== null && !etatPapier(l, x.code)) && (conditionPapier(x, l) || !!etatPapier(l, x.code));
/** Son statut en demande un (un volontaire n'a pas de bulletin de solde : la carte reste, plus discrète). */
const papierAttendu = (x: TypePiece, l: Ligne) => !(x.posteSeulement && dispoDe(l) !== null) && (!x.exigeePour?.length || !l.statut || x.exigeePour.includes(l.statut));
/** Les papiers de l'agent, sans ceux des lignes (une école téléchargée avant le 19/12/2026 n'a pas l'acte de divorce dans sa liste). */
function papiersDe(p: Paquet, l: Ligne): TypePiece[] {
  const liste = piecesDe(p);
  const divorce: TypePiece[] = avecPiece(p, ACTE_DIVORCE) && !liste.some((x) => x.code === ACTE_DIVORCE) ? [{ code: ACTE_DIVORCE, libelle: "Acte de divorce", si: { champ: "SITUATION_MATRIMONIALE", valeurs: ["DIVORCE"] } }] : [];
  // Un papier pris, puis retiré de la liste par la DGRHAS : il reste à l'écran, sinon rien ne permettrait de l'ôter
  const connus = new Set([...liste, ...divorce].map((x) => x.code));
  const retires: TypePiece[] = [...new Set((l.photos ?? []).filter((x) => !x.ligne && !connus.has(x.type) && x.type !== ACTE_DECES && !avecPiece(p, x.type)).map((x) => x.type))].map((code) => ({ code, libelle: "Papier qui n’est plus demandé" }));
  return [...[...liste.filter((x) => x.code === "PHOTO"), ...liste.filter((x) => x.code !== "PHOTO"), ...divorce].filter((x) => papierUtile(x, l)), ...retires];
}

/**
 * La fiche sur téléphone, étape par étape (18/12/2026, à la place des parties repliables) : d'abord
 * la présence et le statut, puis une étape par partie (Identité, Famille, Contacts…) avec ses papiers,
 * et « Vérifier et enregistrer ». Chaque étape dit combien de rubriques restent à remplir.
 * Une fiche venue d'une ancienne version (sans parties) tient en une étape « Renseignements ».
 */
function etapesFiche(p: Paquet, l: Ligne): EtapeFiche[] {
  const vide = (c: Colonne) => obligatoire(c, l) && !l.valeurs[c.code];
  const etapes: EtapeFiche[] = [{ code: "PRESENCE", titre: l.nouveau ? "Statut" : "Présence et statut", colonnes: [], papiers: [], refus: 0, vides: (!l.nouveau && !vu(l) ? 1 : 0) + (l.statut ? 0 : 1) }];
  const avecPoste = p.colonnes.some((c) => c.section === "POSTE" && !horsSujet(c, l));
  for (const c of p.colonnes.filter((x) => !horsSujet(x, l))) {
    const section = avecPoste && AVEC_LE_POSTE.includes(c.code) ? "POSTE" : (c.section ?? "");
    const code = `S:${section}`;
    const e = etapes.find((x) => x.code === code);
    if (e) e.colonnes.push(c);
    else etapes.push({ code, titre: PARTIES_FICHE[section] ?? (section || "Renseignements"), colonnes: [c], vides: 0, refus: 0, papiers: [] });
  }
  for (const e of etapes)
    if (e.colonnes.length) {
      e.vides = e.colonnes.filter(vide).length;
      e.refus = e.colonnes.filter((c) => refusDe(l, c.code)).length;
    }
  const rang = (c: Colonne) => (ORDRE_FORMATION.includes(c.code) ? ORDRE_FORMATION.indexOf(c.code) : ORDRE_FORMATION.length);
  etapes.find((e) => e.code === "S:FORMATION")?.colonnes.sort((a, b) => rang(a) - rang(b));
  const rangPoste = (c: Colonne) => (AVEC_LE_POSTE.includes(c.code) ? AVEC_LE_POSTE.indexOf(c.code) : AVEC_LE_POSTE.length);
  etapes.find((e) => e.code === "S:POSTE")?.colonnes.sort((a, b) => rangPoste(a) - rangPoste(b));
  // Chaque papier dans son volet ; un papier ajouté par la DGRHAS, sans volet, garde son étape à la fin
  const ailleurs: PapierPlace[] = [];
  for (const piece of papiersDe(p, l)) {
    const place = PLACES_PAPIERS[piece.code];
    const apres = place?.apres?.find((code) => etapes.some((e) => e.colonnes.some((c) => c.code === code))) ?? null;
    const e = place && etapes.find((x) => (apres ? x.colonnes.some((c) => c.code === apres) : x.code === `S:${place.volet}`));
    if (e) e.papiers.push({ piece, apres: place.apres ? apres : "haut" });
    else ailleurs.push({ piece, apres: null });
  }
  if (ailleurs.length) etapes.push({ code: "PIECES", titre: ailleurs.length < papiersDe(p, l).length ? "Autres papiers" : "Photos des papiers", colonnes: [], vides: 0, refus: 0, papiers: ailleurs });
  etapes.push({ code: "FIN", titre: "Vérifier et enregistrer", colonnes: [], vides: 0, refus: 0, papiers: [] });
  return etapes;
}

/** Les rubriques que le serveur n'a pas prises, par leur nom : « adresse e-mail, téléphone 1 ». */
const casesRefusees = (p: Paquet, l: Ligne) =>
  refusees(l)
    .map((x) => {
      const c = p.colonnes.find((y) => y.code === x.code);
      return c ? libelleCase(c, l).toLowerCase() : x.erreur;
    })
    .join(", ");

const ceQuiManque = (p: Paquet, l: Ligne) =>
  p.colonnes
    .filter((c) => obligatoire(c, l) && !l.valeurs[c.code])
    .map((c) => libelleCase(c, l).toLowerCase())
    .join(", ");

/* ------------------------------ Vue grille (comme Excel) ------------------------------ */

/**
 * Une ligne de la grille, gardée telle quelle tant que rien ne change pour cet agent (19/12/2026) :
 * une lettre tapée ne redessine que sa ligne, pas les cases de toute l'école.
 */
interface PropsLigneGrille {
  l: Ligne;
  r: number;
  p: Paquet;
  setEtat: (f: (e: Etat) => Etat) => void;
  manques: boolean;
  enLigne: boolean;
  /** Seulement pour la ligne qu'on ajoute (elle cherche si l'agent est déjà connu). */
  etat: Etat | null;
  memeNom: boolean;
  autreChef: string | null;
  /** Les lignes fusionnées dans celle-ci : quand elles changent, elle se redessine. */
  fusions: string;
  auClavier: (e: React.KeyboardEvent<HTMLElement>, r: number, k: number) => void;
  setPhotosDe: (cle: string | null) => void;
}
/** Les colonnes de la grille : le nom est la première, fixe. */
const colonnesGrille = (p: Paquet) => p.colonnes.filter((c) => c.code !== "NOMS_PRENOMS");
const LigneGrille = memo(function LigneGrille({ l, r, p, setEtat, manques, enLigne, etat, memeNom, autreChef, auClavier, setPhotosDe }: PropsLigneGrille) {
  const m = manquantes(p, l);
  const pieces = piecesDe(p);
  const cols = colonnesGrille(p);
  const nom = p.colonnes.find((c) => c.code === "NOMS_PRENOMS");
  const outils = outilsDe(p, l, setEtat, autreChef);
  // Une ligne sur deux est teintée (20/12/2026). La même teinte, opaque, sur la case du nom : elle reste en place quand la grille glisse
  const fond = l.brouillon ? "bg-marque-50" : l.erreur ? "bg-rouge-50" : r % 2 ? "bg-zinc-100" : "bg-white";
  const trait = "border-b border-zinc-300 px-1 py-1";
  return (
    <Fragment>
    <tr data-ligne={l.cle} data-agent={l.agentId ?? ""} data-brouillon={l.brouillon || undefined} onPointerDownCapture={() => compterTemps(setEtat, l.cle)} onKeyDownCapture={() => compterTemps(setEtat, l.cle)} className={cx("align-top", fond, (l.presence === "PARTI" || l.presence === "INCONNU" || l.presence === "DOUBLON") && "opacity-60")}>
      <td className={cx("sticky left-0 z-[1] border-r", trait, fond)}>
        {/* Une ligne qu'on ajoute : la croix rouge devant, « Enregistrer » au bout (15/12/2026) */}
        <div className="flex items-start gap-1">
          {l.brouillon && <RetirerLigne ligne={l} setEtat={setEtat} />}
          <div className="min-w-0 flex-1">{nom && <Case c={nom} ligne={l} maj={(v) => ecrireCase(setEtat, l.cle, nom.code, v)} manques={manques} idCase={`${r}-0`} auClavier={(e) => auClavier(e, r, 0)} outils={outils} />}</div>
        </div>
        <div className="flex flex-wrap gap-1 px-1 pt-0.5">
          {l.nouveau && <Badge ton="bleu">nouveau</Badge>}
          {l.aControler && <Badge ton="jaune" titre="Ajouté par une équipe : il est dans la base, en attente de la décision du DG (rejeté, il disparaîtra des tablettes)">ajouté, en contrôle</Badge>}
          {l.rattacher && !l.aussi && dispoDe(l) === null && <Badge ton="bleu">arrive ici</Badge>}
          {l.aussi && <Badge ton="bleu">travaille aussi ici (2 écoles)</Badge>}
          <BadgeRang ligne={l} paquet={p} />
          <BadgeVu ligne={l} />
          {l.rattacher && posteVacant(p, l) && <span className="text-[11px] font-medium text-rouge-700">{posteVacant(p, l).replace(" devient vacant.", " devient vacant à l’envoi.")}</span>}
          {memeNom && (
            <Badge ton="rouge" titre={MARQUE_HOMONYME}>
              même nom qu’une autre ligne
            </Badge>
          )}
          {l.erreur && !l.semblables?.length && <span className="text-[11px] text-rouge-700">{l.erreur}</span>}
          {refusees(l).length > 0 && <span className="text-[11px] font-medium text-rouge-700">À corriger : {casesRefusees(p, l)}</span>}
          {!!l.semblables?.length && <Semblables ligne={l} setEtat={setEtat} />}
        </div>
      </td>
      <td className={trait}>
        <select data-case={`${r}-1`} onKeyDown={(e) => auClavier(e, r, 1)} className={cx("h-8 w-full rounded-md border bg-transparent px-1 text-[13px] outline-none focus:border-marque-500", !l.statut ? "border-2 border-rouge-500 bg-rouge-50" : l.statut !== l.statutOrigine ? "border-or-300 bg-or-50" : "border-transparent")} value={l.statut} onChange={(e) => ecrireStatut(setEtat, l.cle, e.target.value)} aria-label="Statut">
          {!l.statut && <option value="">— Choisir —</option>}
          {p.statuts.map((s) => (
            <option key={s.code} value={s.code}>
              {s.libelle}
            </option>
          ))}
        </select>
      </td>
      <td className={trait}>
        <ChoixPresence ligne={l} ecole={p.ecole.id} setEtat={setEtat} idCase={`${r}-2`} auClavier={(e) => auClavier(e, r, 2)} />
        <Precision ligne={l} setEtat={setEtat} paquet={p} />
        <UniteAVerifier ligne={l} setEtat={setEtat} paquet={p} />
      </td>
      {cols.map((c, k) => (
        <td key={c.code} className={trait}>
          {horsSujet(c, l) ? (
            <span className="block px-1.5 py-1.5 text-[13px] text-zinc-300" title="Sans objet pour cet agent">—</span>
          ) : (
            <Case c={c} ligne={l} maj={(v) => ecrireCase(setEtat, l.cle, c.code, v)} manques={manques} idCase={`${r}-${k + 3}`} auClavier={(e) => auClavier(e, r, k + 3)} outils={outils} />
          )}
        </td>
      ))}
      <td className="border-b border-zinc-300 px-2 py-1.5 text-[12px] whitespace-nowrap">
        {l.brouillon ? (
          <Bouton variante="principal" onClick={() => enregistrerLigne(setEtat, l.cle)}>
            <CheckCircle2 /> Enregistrer
          </Bouton>
        ) : (
          <>
        {m ? <span className="text-rouge-700">manque {m}</span> : <span className="text-marque-700">complet</span>}
        {modifiee(l) && <AnnulerSaisie ligne={l} setEtat={setEtat} />}
        {(l.nouveau || l.rattacher) && (
          <RetirerLigne ligne={l} setEtat={setEtat} />
        )}
        {pieces.length > 0 && (
          <button type="button" title="Photo d’un papier de l’agent (diplôme, acte…), facultatif" aria-label="Photo d’un papier de l’agent" className="ml-2 inline-flex cursor-pointer items-center gap-1 text-zinc-500 hover:text-marque-700" onClick={() => setPhotosDe(l.cle)}>
            <Camera className="inline size-4" /> Photo
            {l.photos?.length ? <span className="ml-0.5 text-[11px] font-medium text-or-700">{l.photos.length}</span> : null}
          </button>
        )}
          </>
        )}
      </td>
    </tr>
    {/* En tapant le nom : est-il déjà dans la base ? */}
    {l.brouillon && etat && (
      <tr>
        <td colSpan={cols.length + 4} className="border-b border-zinc-300 bg-marque-50 px-2 pb-2">
          <div className="sticky left-2 max-w-3xl">
            <DejaConnus ligne={l} etat={etat} setEtat={setEtat} enLigne={enLigne} />
          </div>
        </td>
      </tr>
    )}
    </Fragment>
  );
});

/** Les lignes dessinées d'abord ; la suite vient toute seule en descendant. */
const LIGNES_PAR_FOIS = 40;
function Grille({ etat, lignes, setEtat, manques, enLigne }: { etat: Etat; lignes: Ligne[]; setEtat: (f: (e: Etat) => Etat) => void; manques: boolean; enLigne: boolean }) {
  const p = etat.paquet;
  const table = useRef<HTMLTableElement>(null);
  // Photos des pièces d'une ligne (dans une fenêtre, la grille reste en place)
  const [photosDe, setPhotosDe] = useState<string | null>(null);
  const pieces = piecesDe(p);
  const lignePhotos = photosDe ? etat.lignes.find((x) => x.cle === photosDe) : undefined;
  // Entrée : la même colonne, ligne suivante (Maj+Entrée : au-dessus) ; Tab avance naturellement
  const auClavier = useCallback((e: React.KeyboardEvent<HTMLElement>, r: number, k: number) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const cible = table.current?.querySelector<HTMLElement>(`[data-case="${r + (e.shiftKey ? -1 : 1)}-${k}"]`);
    cible?.focus();
  }, []);
  // Combien d'agents attendent chaque rubrique (écrit dans l'en-tête de la colonne)
  const comptes = new Map<string, number>();
  if (manques) for (const l of etat.lignes) for (const code of codesManquants(p, l)) comptes.set(code, (comptes.get(code) ?? 0) + 1);
  const vides = (code: string) => comptes.get(code) ?? 0;
  const memes = homonymes(etat.lignes);
  const avecFusions = etat.lignes.some((x) => x.presence === "DOUBLON");
  // Une école de 600 agents fait 30 000 cases : on en dessine 40 lignes, la suite en descendant
  const [montrees, setMontrees] = useState(LIGNES_PAR_FOIS);
  const suite = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (!suite.current) return;
    const o = new IntersectionObserver((x) => x.some((y) => y.isIntersecting) && setMontrees((n) => n + LIGNES_PAR_FOIS), { root: table.current?.parentElement, rootMargin: "1500px 0px" });
    o.observe(suite.current);
    return () => o.disconnect();
  }, [montrees, lignes.length]);
  return (
    <div className="overflow-auto rounded-2xl border border-zinc-200 bg-white" style={{ maxHeight: "70vh" }}>
      <table ref={table} className="min-w-full border-separate border-spacing-0 text-left">
        <thead className="sticky top-0 z-[2] bg-zinc-50 text-[11px] font-semibold text-zinc-600">
          <tr>
            <th className="sticky left-0 z-[3] min-w-56 border-b border-zinc-200 bg-zinc-50 px-2 py-2">Noms et prénoms</th>
            <th className="min-w-32 border-b border-zinc-200 px-2 py-2">Statut</th>
            <th className="min-w-36 border-b border-zinc-200 px-2 py-2" title="Ce que vous constatez aujourd’hui dans l’école">
              Présence
            </th>
            {colonnesGrille(p).map((c) => (
                <th key={c.code} className={cx("border-b border-zinc-200 px-2 py-2", c.type === "TABLEAU" ? "min-w-72" : c.code === "DATE_PRISE_SERVICE" || c.code === NOTE_AFFECTATION ? "min-w-46" : c.type === "DATE" ? "min-w-36" : "min-w-32")} title={c.aide}>
                  {nomCase(c)}
                  {manques && vides(c.code) > 0 && <span className="ml-1 rounded-full bg-rouge-100 px-1.5 text-[10px] text-rouge-700">{vides(c.code)}</span>}
                </th>
              ))}
            <th className="border-b border-zinc-200 px-2 py-2">État</th>
          </tr>
        </thead>
        <tbody>
          {lignes.slice(0, montrees).map((l, r) => (
            <LigneGrille
              key={l.cle}
              l={l}
              r={r}
              p={p}
              setEtat={setEtat}
              manques={manques}
              enLigne={enLigne}
              etat={l.brouillon ? etat : null}
              memeNom={memes.has(nomCle(l.valeurs.NOMS_PRENOMS))}
              autreChef={autreChefDe(p, l, etat.lignes)}
              fusions={avecFusions ? fusionneesIci(etat, l).map((x) => x.cle).join(" ") : ""}
              auClavier={auClavier}
              setPhotosDe={setPhotosDe}
            />
          ))}
          {lignes.length > montrees && (
            <tr ref={suite}>
              <td colSpan={p.colonnes.length + 3} className="px-3 py-3 text-[13px] text-zinc-500">
                Encore {lignes.length - montrees} agent(s)…
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {lignePhotos && (
        <Modale titre={`Photo : ${lignePhotos.valeurs.NOMS_PRENOMS || "l’agent"}`} ouverte fermer={() => setPhotosDe(null)}>
          <PhotosPieces ligne={lignePhotos} setEtat={setEtat} pieces={pieces} cacher={(x) => demandeParLaListe(x.code, p, lignePhotos)} />
          <div className="mt-3 flex justify-end">
            <Bouton onClick={() => setPhotosDe(null)}>Fermer</Bouton>
          </div>
        </Modale>
      )}
    </div>
  );
}

/* ------------------------------ Vue « une personne à la fois » (téléphone) ------------------------------ */

/** Les images de ce papier : la photo d'identité telle quelle, un papier scanné avec son PDF. */
const garderPapier = (setEtat: (f: (e: Etat) => Etat) => void, cle: string, type: string, d: { image: string; pdf?: string; pages?: number }) => {
  const papier = nouveauPapier(type, d);
  setEtat((e) => ({
    ...e,
    lignes: e.lignes.map((l) => {
      if (l.cle !== cle) return l;
      const avant = l.photos ?? [];
      // (reprise : elle remplace celle qui attendait ; si celle-ci est partie entre-temps, par l'envoi
      // automatique, le serveur la remplace aussi)
      const remplace = (l.piecesPrises ?? []).includes(type) || avant.some((y) => y.type === type && !y.ligne);
      return { ...l, photos: [...avant.filter((y) => y.type !== type || !!y.ligne), remplace ? { ...papier, remplace } : papier] };
    }),
  }));
};
const oterPhoto = (setEtat: (f: (e: Etat) => Etat) => void, cle: string, photo: string) =>
  setEtat((e) => ({ ...e, lignes: e.lignes.map((l) => (l.cle === cle ? { ...l, photos: (l.photos ?? []).filter((y) => y.cle !== photo) } : l)) }));

/**
 * Un papier touché : une question (« Continuer vers la photo ? »), puis l'appareil photo ou le scanner
 * s'ouvre dans l'application (19/12/2026). Un papier déjà pris se revoit, se reprend (la nouvelle photo
 * remplace l'ancienne, même déjà envoyée) ou se retire tant qu'il n'est pas parti.
 */
function FenetrePapier({ type, titre, ligne, setEtat, fermer }: { type: string; titre: string; ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; fermer: () => void }) {
  const [photo, setPhoto] = useState(false);
  const [encours, setEncours] = useState(false);
  const [illisible, setIllisible] = useState(false);
  const etat = etatPapier(ligne, type);
  const pris = papierPris(ligne, type);
  // Photo d'identité (facultative, 12/12/2026) : une seule par agent, la nouvelle remplace celle qui attendait
  const garderIdentite = async (f: File) => {
    setPhoto(false);
    setEncours(true);
    setIllisible(false);
    try {
      garderPapier(setEtat, ligne.cle, "PHOTO", { image: await reduireImage(f) });
      fermer();
    } catch {
      setIllisible(true);
      setEncours(false);
    }
  };
  if (photo && type === "PHOTO") return <AppareilPhoto titre="Photo d’identité" mode="identite" fermer={fermer} prendre={(f) => void garderIdentite(f)} />;
  if (photo)
    return (
      <Scanner
        titre={titre}
        carte={type === "CNI"}
        fermer={fermer}
        termine={(d) => {
          garderPapier(setEtat, ligne.cle, type, d);
          fermer();
        }}
      />
    );
  return (
    <FeuilleBas titre={titre} fermer={fermer}>
      <div className="space-y-4">
        {pris && <ImagePapierPris cle={pris.cle} alt={titre} className="mx-auto max-h-64 min-h-40 rounded-xl object-contain ring-1 ring-zinc-200" />}
        {encours ? (
          <p role="status" className="flex items-center gap-3 py-2 text-[16px] text-zinc-600">
            <Loader2 className="size-8 animate-spin text-marque-600" /> La photo se prépare…
          </p>
        ) : illisible ? (
          <p className="rounded-xl bg-rouge-50 px-3 py-2 text-[15px] text-rouge-800">Cette photo n’a pas pu être lue : reprenez-la.</p>
        ) : etat === "refuse" ? (
          <p className="rounded-xl bg-rouge-50 px-3 py-2 text-[15px] text-rouge-800">Refusé à l’envoi : {pris?.erreur}</p>
        ) : etat === "attente" ? (
          <p className="text-[16px] text-encre">Déjà pris, pas encore envoyé. Si vous le reprenez, la nouvelle photo remplace celle-ci.</p>
        ) : etat ? (
          <p className="flex items-center gap-2 rounded-xl bg-marque-50 px-3 py-3 text-[15px] text-marque-800">
            <CheckCircle2 className="size-5 shrink-0" /> {type === "PHOTO" ? "Déjà prise : elle est dans la base. À refaire seulement si elle est mauvaise, la nouvelle la remplace." : DEJA_SCANNE}
          </p>
        ) : (
          <p className="text-[17px] font-medium text-encre">Continuer vers la photo ?</p>
        )}
        {!encours && (
          <div className="grid grid-cols-2 gap-2">
            <Bouton className="h-12 w-full text-[16px]" onClick={fermer}>
              {etat === "refuse" || illisible ? "Plus tard" : etat ? "Garder" : "Non"}
            </Bouton>
            <Bouton variante="principal" className="h-12 w-full text-[16px]" onClick={() => setPhoto(true)}>
              <Camera /> {etat || illisible ? "Reprendre" : "Oui"}
            </Bouton>
          </div>
        )}
        {pris && !encours && (
          <button type="button" onClick={() => (oterPhoto(setEtat, ligne.cle, pris.cle), fermer())} className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 text-[14px] font-medium text-rouge-700">
            <Trash2 className="size-4" /> Retirer ce papier
          </button>
        )}
      </div>
    </FeuilleBas>
  );
}

/** L'arrêté de la promotion la plus récente, scanné devant sa ligne, vaut « le dernier arrêté » : une seule fois suffit (20/12/2026). */
const prisSurUneLigne = (code: string, l: Ligne) =>
  code === "ARRETE_GRADE" &&
  !etatPapier(l, code) &&
  dernieresPromotions(l.valeurs.PROMOTIONS, l.valeurs.DATE_GRADE).some((n) => (l.photos ?? []).some((x) => x.type === "ARRETE_PROMOTION" && x.ligne === n && !x.erreur) || (l.piecesPrises ?? []).includes(`ARRETE_PROMOTION:${n}`));
/**
 * La promotion la plus récente est dans la liste : son arrêté se scanne devant sa ligne, la carte
 * « dernier arrêté » ne redemande pas le même papier (DG, 20/12/2026). Elle revient si la liste est vide,
 * si la fiche connaît une promotion plus récente que la liste, ou si l'arrêté a été pris sur la carte
 * (pour pouvoir le reprendre ou l'ôter).
 */
const demandeParLaListe = (code: string, p: Paquet, l: Ligne) =>
  code === "ARRETE_GRADE" && !etatPapier(l, code) && avecPiece(p, "ARRETE_PROMOTION") && p.colonnes.some((c) => c.code === "PROMOTIONS") && dernieresPromotions(l.valeurs.PROMOTIONS, l.valeurs.DATE_GRADE).length > 0;
const ICONES_PAPIERS: Record<string, React.ReactNode> = { PHOTO: <UserRound />, CNI: <IdCard /> };
/**
 * Un papier à prendre, mis en évidence dans son volet (20/12/2026) : en pointillés verts tant qu'il
 * manque, plein dès qu'il est pris, en rouge s'il a été refusé. Déjà dans la base, pris par cette équipe ou
 * une autre : la même marque verte que s'il venait d'être scanné ici (29/12/2026 : il était en gris, on le
 * croyait à refaire) ; l'image, elle, n'est pas téléchargée. « tuile » : l'un à côté de l'autre, en tête de
 * l'identité.
 */
function CartePapier({ piece, ligne, setEtat, tuile }: { piece: TypePiece; ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; tuile?: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const etat = etatPapier(ligne, piece.code);
  const pris = papierPris(ligne, piece.code);
  const attendu = papierAttendu(piece, ligne);
  const photo = piece.code === "PHOTO";
  const surUneLigne = prisSurUneLigne(piece.code, ligne);
  const fait = etat === "attente" || etat === "envoye" || surUneLigne;
  const dire =
    etat === "refuse" ? "Refusé : à reprendre" : etat === "attente" ? (tuile ? "Pris" : `${photo ? "Prise" : "Scanné"}${(pris?.pages ?? 1) > 1 ? ` (${pris?.pages} pages)` : ""} · part avec « Envoyer »`) : etat ? (photo ? "Déjà prise" : "Déjà scanné") : surUneLigne ? "Déjà scanné avec la promotion la plus récente" : !attendu ? "S’il en a un" : photo ? (tuile ? "À prendre" : "Touchez pour prendre la photo") : tuile ? "À scanner" : "Touchez pour scanner";
  const discret = !etat && !attendu && !surUneLigne;
  return (
    <>
      <button
        type="button"
        data-papier={piece.code}
        onClick={() => setOuverte(true)}
        aria-label={`${piece.libelle} : ${dire}`}
        className={cx(
          "flex w-full cursor-pointer items-center rounded-2xl border-2 transition-colors",
          tuile ? "min-h-30 flex-col justify-start gap-1.5 px-1.5 py-2.5 text-center" : "min-h-16 gap-3 px-3 py-2.5 text-left",
          etat === "refuse" ? "border-rouge-400 bg-rouge-50" : fait ? "border-marque-600 bg-white" : discret ? "border-dashed border-zinc-300 bg-white active:bg-zinc-100" : "border-dashed border-marque-500 bg-marque-50 active:bg-marque-100",
        )}
      >
        {fait ? (
          <span className="relative shrink-0">
            {pris ? (
              <ImagePapierPris petite cle={pris.cle} alt="" className="size-12 rounded-xl object-cover ring-1 ring-zinc-200" />
            ) : (
              <span className="flex size-12 items-center justify-center rounded-xl bg-marque-50 text-marque-700 ring-1 ring-marque-200 [&>svg]:size-6">{ICONES_PAPIERS[piece.code] ?? <FileText />}</span>
            )}
            <CheckCircle2 className="absolute -right-2 -bottom-2 size-6 fill-marque-600 text-white" />
          </span>
        ) : (
          <span className={cx("flex size-12 shrink-0 items-center justify-center rounded-xl [&>svg]:size-6", etat === "refuse" ? "bg-rouge-600 text-white" : discret ? "bg-zinc-200/70 text-zinc-600" : "bg-white text-marque-700 ring-1 ring-marque-400")}>
            {etat === "refuse" ? <TriangleAlert /> : (ICONES_PAPIERS[piece.code] ?? <ScanLine />)}
          </span>
        )}
        <span className={cx("min-w-0", !tuile && "flex-1")}>
          <span className={cx("block leading-tight font-semibold text-encre", tuile ? "text-[13px]" : "text-[15px]")}>{tuile ? nomPapier(piece) : piece.libelle}</span>
          <span className={cx("mt-0.5 block leading-snug", tuile ? "text-[12px]" : "text-[13px]", etat === "refuse" ? "text-rouge-700" : discret ? "text-zinc-500" : "font-medium text-marque-700")}>{dire}</span>
        </span>
        {!tuile && <ChevronRight className="size-5 shrink-0 text-zinc-400" />}
      </button>
      {ouverte && <FenetrePapier type={piece.code} titre={piece.libelle} ligne={ligne} setEtat={setEtat} fermer={() => setOuverte(false)} />}
    </>
  );
}

/** Les papiers en tête de l'étape Identité : la photo, l'acte de naissance, la carte d'identité. */
function PapiersEnTete({ pieces, ligne, setEtat }: { pieces: TypePiece[]; ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void }) {
  if (!pieces.length) return null;
  const faits = pieces.filter((x) => etatPapier(ligne, x.code)).length;
  return (
    <section aria-label="Papiers à prendre" className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-marque-200">
      <div className="mb-2.5 flex items-center gap-2">
        <Camera className="size-5 shrink-0 text-marque-700" />
        <h3 className="flex-1 text-[15px] font-semibold text-encre">Papiers à prendre en photo</h3>
        <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium", faits === pieces.length ? "bg-marque-600 text-white" : "bg-marque-100 text-marque-800")}>
          {faits} sur {pieces.length}
        </span>
      </div>
      <div className={cx("grid gap-2", pieces.length === 1 ? "grid-cols-1" : pieces.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
        {pieces.map((x) => (
          <CartePapier key={x.code} piece={x} ligne={ligne} setEtat={setEtat} tuile />
        ))}
      </div>
    </section>
  );
}

/** Où en sont les papiers, à la fin de la fiche : on touche celui qui manque, son volet s'ouvre dessus. */
function RappelPapiers({ etapes, ligne, aller }: { etapes: EtapeFiche[]; ligne: Ligne; aller: (i: number) => void }) {
  const tous = etapes.flatMap((e, i) => e.papiers.map((x) => ({ ...x, i }))).filter((x) => papierAttendu(x.piece, ligne) || etatPapier(ligne, x.piece.code));
  if (!tous.length) return null;
  const fait = (code: string) => !!etatPapier(ligne, code) || prisSurUneLigne(code, ligne);
  const faits = tous.filter((x) => fait(x.piece.code)).length;
  const voir = (i: number, code: string) => {
    aller(i);
    // (le volet s'ouvre d'abord)
    setTimeout(() => {
      // (le dernier arrêté se scanne dans la liste des promotions quand sa carte n'y est pas)
      const place = document.querySelector(`[data-papier="${code}"]`) ?? (code === "ARRETE_GRADE" ? document.querySelector('[data-rubrique="PROMOTIONS"]') : null);
      place?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 350);
  };
  return (
    <section className="rounded-2xl p-3 ring-1 ring-zinc-200">
      <div className="mb-2 flex items-center gap-2">
        <Camera className="size-5 shrink-0 text-zinc-500" />
        <h3 className="flex-1 text-[15px] font-medium text-encre">Papiers</h3>
        <span className="text-[12px] text-zinc-500">
          {faits} sur {tous.length}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tous.map(({ piece, i }) => {
          const etat = etatPapier(ligne, piece.code);
          return (
            <button key={piece.code} type="button" onClick={() => voir(i, piece.code)} className={cx("flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ring-1 [&>svg]:size-4", etat === "refuse" ? "bg-rouge-50 text-rouge-700 ring-rouge-300" : fait(piece.code) ? "bg-marque-50 text-marque-800 ring-marque-200" : "bg-white text-zinc-600 ring-zinc-300 active:bg-zinc-100")}>
              {etat === "refuse" ? <TriangleAlert /> : fait(piece.code) ? <CheckCircle2 /> : <Camera />} {nomPapier(piece)}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Tous les papiers de l'agent en une liste : dans la grille (ordinateur), et sur la fiche pour ceux que
 * la DGRHAS a ajoutés et qui n'ont pas de volet (« seulement »).
 */
function PhotosPieces({ ligne, setEtat, pieces, seulement, cacher }: { ligne: Ligne; setEtat: (f: (e: Etat) => Etat) => void; pieces: TypePiece[]; seulement?: TypePiece[]; cacher?: (x: TypePiece) => boolean }) {
  const choix = seulement ?? [...pieces.filter((x) => x.code === "PHOTO"), ...pieces.filter((x) => x.code !== "PHOTO")].filter((x) => papierUtile(x, ligne) && !cacher?.(x));
  const photos = (ligne.photos ?? []).filter((x) => !seulement || seulement.some((y) => y.code === x.type));
  const libelle = (c: string) => pieces.find((x) => x.code === c)?.libelle ?? c;
  if (!choix.length) return null;
  return (
    <div className="space-y-3">
      <p className="text-[15px] font-semibold text-encre">Touchez le papier à prendre en photo</p>
      <div className="space-y-2">
        {choix.map((x) => (
          <CartePapier key={x.code} piece={x} ligne={ligne} setEtat={setEtat} />
        ))}
      </div>
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {photos.map((x) => (
            <li key={x.cle} className="w-24 space-y-1 text-[11px]">
              <ImagePapierPris petite cle={x.cle} alt={libelle(x.type)} className="h-20 w-24 rounded-lg object-cover ring-1 ring-zinc-200" />
              <div className="leading-tight text-zinc-600">
                {libelle(x.type)}
                {x.ligne ? ` · n° ${x.ligne}` : ""}
                {x.pages ? ` · ${x.pages} page${x.pages > 1 ? "s" : ""}` : ""}
              </div>
              {x.erreur ? <div className="text-rouge-700">{x.erreur}</div> : <div className="text-or-700">à envoyer</div>}
              <button type="button" className="cursor-pointer text-rouge-600 underline" onClick={() => oterPhoto(setEtat, ligne.cle, x.cle)}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * La liste du personnel, façon application de recensement (DG, 15/12/2026 : « sur téléphone, c'est
 * la bouillabaisse ») : d'abord la liste des gens, un état clair sur chaque ligne ; on touche une
 * personne, sa fiche s'ouvre en plein écran avec, en bas, « Précédent · Enregistrer · Suivant ».
 */
const nomsDesUnites = parObjet((agents: Paquet["agents"]) => new Map(agents.map((a) => [a.id, a.unite])));
/**
 * Un agent dans la liste du téléphone. Redessiné seulement quand il change (19/12/2026) ; hors de l'écran,
 * le téléphone ne le met même pas en page (« content-visibility »).
 */
const LigneListe = memo(function LigneListe({ x, p, unite, attend }: { x: Ligne; p: Paquet; unite: string | null; attend: string | null }) {
  const m = ficheSansSuite(x) ? 0 : manquantes(p, x);
  const c = x.presence || x.constat?.presence || "";
  return (
    <li className="[contain-intrinsic-size:auto_66px] [content-visibility:auto]">
      <button type="button" data-ouvrir={x.cle} className="flex w-full cursor-pointer items-center gap-3 px-3 py-3 text-left hover:bg-zinc-50 active:bg-zinc-100">
        <span
          className={cx(
            "flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold",
            x.brouillon ? "bg-marque-100 text-marque-800" : c === "PRESENT" || c === "AUSSI_ICI" ? "bg-marque-600 text-white" : c ? "bg-or-100 text-or-800" : "bg-zinc-100 text-zinc-500",
          )}
        >
          {x.brouillon ? <UserPlus className="size-4" /> : c === "PRESENT" || c === "AUSSI_ICI" ? <CheckCircle2 className="size-5" /> : (x.valeurs.NOMS_PRENOMS || "?").trim().charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-encre">{x.brouillon ? x.valeurs.NOMS_PRENOMS || "Nouvel agent (à enregistrer)" : x.valeurs.NOMS_PRENOMS || "?"}</span>
          {enRouge(x) && <span className="block truncate text-[13px] font-medium text-rouge-700">À corriger : {x.erreur || casesRefusees(p, x) || x.photos?.find((y) => y.erreur)?.erreur}</span>}
          {x.brouillon && <span className="block truncate text-[13px] font-medium text-or-700">Pas enregistré : {!x.valeurs.NOMS_PRENOMS?.trim() ? "écrivez son nom" : !x.statut ? "choisissez son statut" : "touchez pour finir"}</span>}
          <span className="block truncate text-[13px] text-zinc-500">
            {c ? libellePresence(c) : x.nouveau ? "Nouveau" : "Présence à dire"}
            {m > 0 && <span className="text-or-700"> · {m} rubrique{m > 1 ? "s" : ""} vide{m > 1 ? "s" : ""}</span>}
            {fonctionIci(x) || x.valeurs.FONCTION ? ` · ${fonctionIci(x) || x.valeurs.FONCTION}` : ""}
          </span>
          {attend ? <span className="block truncate text-[12px] font-medium text-or-700">{attend}</span> : unite && <span className="block truncate text-[12px] text-marque-700">{unite}</span>}
        </span>
        <ArrowRight className="size-4 shrink-0 text-zinc-300" />
      </button>
    </li>
  );
});

function UnePersonne({ etat, lignes, setEtat, manques, enLigne }: { etat: Etat; lignes: Ligne[]; setEtat: (f: (e: Etat) => Etat) => void; manques: boolean; enLigne: boolean }) {
  const p = etat.paquet;
  // L'unité de chaque agent (un bureau de la DGRHAS…), montrée sous son nom
  const uniteDe = nomsDesUnites(p.agents);
  const [filtre, setFiltre] = useState<"afaire" | "faits" | "tous">("tous");
  const [ouverte, setOuvertePur] = useState<string | null>(null);
  // L'étape de la fiche ouverte (et le sens du glissement) : chaque agent commence à la première
  const [etape, setEtape] = useState(0);
  const [sens, setSens] = useState<"suivante" | "precedente">("suivante");
  const setOuverte = (cle: string | null) => {
    setOuvertePur(cle);
    setEtape(0);
    setSens("suivante");
  };
  const [fait, setFait] = useState<string | null>(null);
  // Ses heures de cours, depuis sa fiche (18/12/2026 : plus d'onglet « Heures » à part)
  const [heuresDe, setHeuresDe] = useState<number | null>(null);
  const avecHeures = (p.ecole.type ?? "ETABLISSEMENT") === "ETABLISSEMENT" && !!p.edt?.parMatiere;
  // Une seule file de travail (17/12/2026) : « à faire » = présence pas encore dite, ou rubriques vides
  const aFaire = (l: Ligne) => !!l.brouillon || enRouge(l) || (!vu(l) && !l.nouveau) || (!ficheSansSuite(l) && manquantes(p, l) > 0);
  const nAFaire = lignes.filter(aFaire).length;
  const filtrees = filtre === "afaire" ? lignes.filter(aFaire) : filtre === "faits" ? lignes.filter((l) => !aFaire(l)) : lignes;
  // (la recherche est au-dessus, dans l'écran de la structure : la liste arrive déjà triée par ressemblance)
  const liste = filtrees;
  // Une ligne qu'on ajoute s'ouvre tout de suite en plein écran
  const brouillon = lignes.find((l) => l.brouillon)?.cle ?? null;
  const dernierBrouillon = useRef<string | null>(null);
  useEffect(() => {
    if (brouillon && brouillon !== dernierBrouillon.current) {
      // Le nouvel agent n'est pas « à voir » : la liste repasse à « Tous » pour qu'on le retrouve en tête
      setFiltre("tous");
      setOuvertePur(brouillon);
      setEtape(0);
      setSens("suivante");
    }
    dernierBrouillon.current = brouillon;
  }, [brouillon]);
  useEffect(() => {
    if (!fait) return;
    const t = setTimeout(() => setFait(null), 2500);
    return () => clearTimeout(t);
  }, [fait]);
  // La liste telle qu'elle était à l'ouverture de la fiche : un agent marqué « Présent » sort du
  // filtre « À voir », mais ◀ ▶ doivent continuer dans le même ordre
  const [figee, setFigee] = useState<string[] | null>(null);
  const ouvrir = (cle: string) => {
    setFigee(liste.map((x) => x.cle));
    setOuverte(cle);
  };
  // (une fiche retirée par une mise à jour n'est plus à ouvrir)
  const presentes = new Set(etat.lignes.map((x) => x.cle));
  const ordre = figee?.filter((x) => presentes.has(x)) ?? liste.map((x) => x.cle);
  const n = ouverte ? ordre.indexOf(ouverte) : -1;
  const l = ouverte ? (etat.lignes.find((x) => x.cle === ouverte) ?? etat.lignes.find((x) => x.suiteDe === ouverte) ?? null) : null;
  // « Travaille ici » dans la fiche d'un nouvel agent : la fiche trouvée prend sa place à l'écran, à la
  // première étape (elle se fermait sans rien dire, et on cherchait la personne dans la liste, 27/12/2026)
  if (l && l.cle !== ouverte) {
    setFigee(figee && figee.map((x) => (x === ouverte ? l.cle : x)));
    setOuverte(l.cle);
  }
  const etapes = l ? etapesFiche(p, l) : [];
  // (une étape peut disparaître en cours de saisie : on reste sur la dernière)
  const nEtape = Math.min(etape, Math.max(etapes.length - 1, 0));
  const allerA = (i: number) => {
    setSens(i >= nEtape ? "suivante" : "precedente");
    setEtape(i);
  };
  const fermer = (texte?: string) => {
    setOuverte(null);
    setFigee(null);
    if (texte) setFait(texte);
  };
  const enregistrer = () => {
    if (!l) return;
    if (l.brouillon) {
      if (!l.valeurs.NOMS_PRENOMS?.trim() || !l.statut) return enregistrerLigne(setEtat, l.cle);
      enregistrerLigne(setEtat, l.cle);
    }
    fermer(`${l.valeurs.NOMS_PRENOMS || "Fiche"} : enregistré sur l’appareil.`);
  };
  // Retour à la liste : le nouvel agent qui a son nom et son statut est enregistré (il restait un
  // brouillon jamais envoyé, sans le dire) ; une ligne où rien n'est écrit disparaît (19/12/2026)
  const revenir = () => {
    if (l?.brouillon) {
      if (l.valeurs.NOMS_PRENOMS?.trim() && l.statut) return enregistrer();
      if (!commence(l) && !l.statut && !l.photos?.length) setEtat((e) => ({ ...e, lignes: e.lignes.filter((x) => x.cle !== l.cle) }));
    }
    fermer();
  };
  const filtres: { code: typeof filtre; libelle: string }[] = [
    { code: "afaire", libelle: `À faire (${nAFaire})` },
    { code: "faits", libelle: `Faits (${lignes.length - nAFaire})` },
    { code: "tous", libelle: `Tous (${lignes.length})` },
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        {filtres.map((f) => (
          <button
            key={f.code}
            type="button"
            onClick={() => setFiltre(f.code)}
            className={cx("min-w-0 cursor-pointer truncate rounded-full px-2 py-2 text-[14px] font-medium ring-1", filtre === f.code ? "bg-nuit text-white ring-nuit" : "bg-white text-zinc-700 ring-zinc-200")}
          >
            {f.libelle}
          </button>
        ))}
      </div>
      {fait && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-marque-50 px-3 py-2 text-[14px] text-marque-800 ring-1 ring-marque-200">
          <CheckCircle2 className="size-4 shrink-0" /> {fait}
        </div>
      )}
      {!liste.length ? (
        <Vide>{filtre === "afaire" ? "Plus rien à faire : chaque agent a sa présence dite et sa fiche remplie." : filtre === "faits" ? "Aucun agent terminé pour l’instant." : "Aucun agent ici."}</Vide>
      ) : (
        <ul
          className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white"
          onClick={(e) => {
            const cle = (e.target as HTMLElement).closest<HTMLElement>("[data-ouvrir]")?.dataset.ouvrir;
            if (cle) ouvrir(cle);
          }}
        >
          {liste.map((x) => (
            <LigneListe key={x.cle} x={x} p={p} attend={dispoDe(x) === null ? null : nomDispo(p, dispoDe(x)!)} unite={x.agentId === null ? null : (x.bureau ?? x.bureauEnvoye) !== undefined ? nomBureau(p, (x.bureau ?? x.bureauEnvoye)!) : (uniteDe.get(x.agentId) ?? null)} />
          ))}
        </ul>
      )}
      <p className="flex items-center gap-1.5 text-[12px] text-zinc-500">
        <Smartphone className="size-3.5" /> Tout est gardé sur l’appareil à chaque frappe, même sans réseau.
      </p>
      {l && (
        <EcranFiche
          titre={l.brouillon ? "Nouvel agent" : l.valeurs.NOMS_PRENOMS || "Agent"}
          position={n >= 0 ? `${n + 1} / ${ordre.length}` : ""}
          fermer={revenir}
          precedent={n > 0 ? () => setOuverte(ordre[n - 1]) : undefined}
          suivant={n >= 0 && n < ordre.length - 1 && !l.brouillon ? () => setOuverte(ordre[n + 1]) : undefined}
          enregistrer={enregistrer}
          heures={avecHeures && l.agentId !== null && !l.nouveau && dispoDe(l) === null ? () => setHeuresDe(l.agentId) : undefined}
          etapes={{ liste: etapes, n: nEtape, aller: allerA }}
        >
          <CorpsFiche l={l} etat={etat} setEtat={setEtat} manques={manques} enLigne={enLigne} etapes={etapes} n={nEtape} aller={allerA} sens={sens} />
        </EcranFiche>
      )}
      {heuresDe !== null && p.edt && <HeuresAgent agentId={heuresDe} etat={etat} setEtat={setEtat} edt={p.edt} fermer={() => setHeuresDe(null)} />}
    </div>
  );
}

/** La fenêtre du bas des actions (téléphone) : de gros boutons, un geste par ligne. */
function FenetreActions({ fermer, gestes }: { fermer: () => void; gestes: { icone: React.ReactNode; libelle: string; aide?: string; ton?: "rouge" | "vert"; desactive?: boolean; faire: () => void }[] }) {
  useRetourTelephone(true, fermer);
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end bg-nuit/40" onClick={fermer} role="dialog" aria-modal="true" aria-label="Actions">
      <div className="w-full space-y-1 rounded-t-3xl bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-zinc-200" />
        {gestes.map((g) => (
          <button
            key={g.libelle}
            type="button"
            disabled={g.desactive}
            onClick={() => {
              fermer();
              g.faire();
            }}
            className={cx(
              "flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-3 text-left active:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 [&>svg]:size-6 [&>svg]:shrink-0",
              g.ton === "rouge" ? "text-rouge-700" : g.ton === "vert" ? "text-marque-700" : "text-encre",
            )}
          >
            {g.icone}
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-semibold">{g.libelle}</span>
              {g.aide && <span className="block text-[13px] text-zinc-500">{g.aide}</span>}
            </span>
          </button>
        ))}
        <button type="button" onClick={fermer} className="mt-1 h-12 w-full cursor-pointer rounded-2xl bg-zinc-100 text-[15px] font-semibold text-zinc-700">
          Fermer
        </button>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Les heures de cours d'un enseignant, ouvertes depuis sa fiche (18/12/2026) : ses classes et sa
 * semaine, d'après les horaires et les classes de l'école notés avant. Gardé sur l'appareil, envoyé
 * avec « Envoyer ».
 */
function HeuresAgent({ agentId, etat, setEtat, edt, fermer }: { agentId: number; etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; edt: EdtPaquet; fermer: () => void }) {
  useRetourTelephone(true, fermer);
  const changer = (n: EdtPaquet, attente: EdtEnAttente) => setEtat((e) => ({ ...e, edt: attente, paquet: { ...e.paquet, edt: n } }));
  const agents = etat.lignes.filter((l) => l.agentId !== null && !l.nouveau).map((l) => ({ id: l.agentId as number, nom: l.valeurs.NOMS_PRENOMS || "?", rang: l.rang }));
  const nom = agents.find((a) => a.id === agentId)?.nom ?? "Enseignant";
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-zinc-50" role="dialog" aria-modal="true" aria-label={`Heures de ${nom}`}>
      <div className="flex items-center gap-2 bg-nuit px-2 py-2 text-white">
        <button type="button" onClick={fermer} aria-label="Revenir à sa fiche" className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-2 text-[14px] hover:bg-white/10">
          <ArrowLeft className="size-5" /> Fiche
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-[15px] font-semibold">{nom}</div>
          <div className="text-[12px] text-zinc-300">Ses heures de cours</div>
        </div>
        <span className="w-16" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mx-auto max-w-3xl">
          <PlagesEnseignants edt={edt} attente={etat.edt} classes={(etat.paquet.listeClasses ?? []).map((c) => ({ id: c.id, nom: c.nom }))} agents={agents} changer={changer} seul={agentId} />
        </div>
      </div>
      <div className="border-t border-zinc-200 bg-white p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={fermer} className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-marque-600 text-[16px] font-semibold text-white active:bg-marque-700">
          <CheckCircle2 className="size-5" /> Terminé
        </button>
      </div>
    </div>,
    document.body,
  );
}

/**
 * La fiche d'un agent en plein écran : barre du haut (retour), la fiche, barre du bas sous le pouce.
 * Avec `etapes` (la fiche d'un agent, 18/12/2026) : une barre d'avancement sous le haut (chaque trait
 * mène à son étape), ◀ ▶ des agents en haut à droite, et en bas « Précédent » / « Suivant », puis
 * « Enregistrer » à la dernière étape.
 */
function EcranFiche({ titre, position, fermer, precedent, suivant, enregistrer, heures, children, retour = "Liste", etapes }: { titre: string; position: string; retour?: string; fermer: () => void; precedent?: () => void; suivant?: () => void; enregistrer: () => void; heures?: () => void; children: React.ReactNode; etapes?: { liste: EtapeFiche[]; n: number; aller: (i: number) => void } }) {
  const corps = useRef<HTMLDivElement>(null);
  // Le retour du téléphone ferme la fiche (il ne quitte plus l'application)
  useRetourTelephone(true, fermer);
  // (la page derrière ne défile plus ; chaque nouvelle fiche, chaque étape, commence en haut)
  useBloquerDefilement();
  const nEtape = etapes?.n;
  useEffect(() => {
    corps.current?.scrollTo({ top: 0 });
  }, [titre, position, nEtape]);
  if (etapes) {
    const { liste, n, aller } = etapes;
    const derniere = n >= liste.length - 1;
    return createPortal(
      <div className="fixed inset-0 z-40 flex flex-col bg-zinc-50" role="dialog" aria-modal="true" aria-label={titre}>
        <div className="bg-nuit text-white">
          <div className="flex items-center gap-1 px-1.5 pt-2 pb-1">
            <button type="button" onClick={fermer} aria-label="Revenir à la liste (tout est gardé)" className="flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[14px] active:bg-white/15">
              <ArrowLeft className="size-5" /> {retour}
            </button>
            <div className="min-w-0 flex-1 text-center">
              <div className="truncate text-[15px] font-semibold">{titre}</div>
              {position && <div className="text-[12px] text-zinc-300">Agent {position}</div>}
            </div>
            <button type="button" disabled={!precedent} onClick={precedent} aria-label="Agent précédent" className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full active:bg-white/15 disabled:cursor-not-allowed disabled:opacity-30">
              <ChevronLeft className="size-6" />
            </button>
            <button type="button" disabled={!suivant} onClick={suivant} aria-label="Agent suivant" className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full active:bg-white/15 disabled:cursor-not-allowed disabled:opacity-30">
              <ChevronRight className="size-6" />
            </button>
          </div>
          {/* L'avancement : un trait par étape (vert = passée, jaune = passée avec des rubriques vides, rouge = une case à corriger) */}
          <div className="flex gap-1 px-3 pb-2.5" role="tablist" aria-label="Étapes de la fiche">
            {liste.map((x, i) => (
              <button key={x.code} type="button" role="tab" aria-selected={i === n} aria-label={`Étape ${i + 1} : ${x.titre}${resteDeLEtape(x) ? `, ${resteDeLEtape(x)}` : ""}`} onClick={() => aller(i)} className="flex h-5 min-w-0 flex-1 cursor-pointer items-center">
                <span className={cx("h-1.5 w-full rounded-full transition-colors", i === n ? "bg-white" : x.refus ? "bg-rouge-400" : i < n ? (x.vides ? "bg-or-400" : "bg-marque-400") : "bg-white/25")} />
              </button>
            ))}
          </div>
        </div>
        <div ref={corps} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div className="mx-auto min-h-full max-w-xl bg-white">{children}</div>
        </div>
        <div className="border-t border-zinc-200 bg-white p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          {heures && (
            <div className="mb-2 flex justify-end">
              <button type="button" onClick={heures} className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-marque-50 px-3 text-[14px] font-semibold text-marque-800 ring-1 ring-marque-200 active:bg-marque-100">
                <CalendarDays className="size-4" /> Les heures de cet enseignant
              </button>
            </div>
          )}
          <div className="grid grid-cols-[2fr_3fr] gap-2">
            <button type="button" disabled={n === 0} onClick={() => aller(n - 1)} className="flex h-13 cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-zinc-100 text-[16px] font-semibold text-zinc-800 active:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40">
              <ChevronLeft className="size-5" /> Précédent
            </button>
            {derniere ? (
              <button type="button" onClick={enregistrer} className="flex h-13 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-marque-600 text-[16px] font-semibold text-white shadow-sm active:bg-marque-700">
                <Check className="size-5" /> Enregistrer
              </button>
            ) : (
              <button type="button" onClick={() => aller(n + 1)} className="flex h-13 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-nuit px-3 text-white shadow-sm active:bg-nuit/90">
                <span className="min-w-0 text-left leading-tight">
                  <span className="block text-[16px] font-semibold">Suivant</span>
                  <span className="block truncate text-[11px] text-zinc-300">{liste[n + 1]?.titre}</span>
                </span>
                <ChevronRight className="size-5 shrink-0" />
              </button>
            )}
          </div>
        </div>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col bg-zinc-50" role="dialog" aria-modal="true" aria-label={titre}>
      <div className="flex items-center gap-2 bg-nuit px-2 py-2 text-white">
        <button type="button" onClick={fermer} aria-label="Revenir en arrière" className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-2 text-[14px] hover:bg-white/10">
          <ArrowLeft className="size-5" /> {retour}
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-[15px] font-semibold">{titre}</div>
          {position && <div className="text-[12px] text-zinc-300">{position}</div>}
        </div>
        <span className="w-16" />
      </div>
      <div ref={corps} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-xl">{children}</div>
      </div>
      {/* Ses heures de cours : juste au-dessus d'« Enregistrer », à droite */}
      {heures && (
        <div className="flex justify-end border-t border-zinc-200 bg-white px-2.5 pt-2">
          <button type="button" onClick={heures} className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-marque-50 px-3 text-[14px] font-semibold text-marque-800 ring-1 ring-marque-200 active:bg-marque-100">
            <CalendarDays className="size-4" /> Les heures de cet enseignant
          </button>
        </div>
      )}
      <div className={cx("grid gap-2 border-t border-zinc-200 bg-white p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]", precedent || suivant ? "grid-cols-[3.5rem_1fr_3.5rem]" : "grid-cols-1")}>
        {(precedent || suivant) && (
        <button type="button" disabled={!precedent} onClick={precedent} aria-label="Agent précédent" className="flex h-12 cursor-pointer items-center justify-center rounded-xl border-2 border-zinc-200 text-zinc-700 disabled:cursor-not-allowed disabled:opacity-30">
          <ArrowLeft className="size-5" />
        </button>
        )}
        <button type="button" onClick={enregistrer} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-marque-600 text-[16px] font-semibold text-white active:bg-marque-700">
          <CheckCircle2 className="size-5" /> Enregistrer
        </button>
        {(precedent || suivant) && (
        <button type="button" disabled={!suivant} onClick={suivant} aria-label="Agent suivant" className="flex h-12 cursor-pointer items-center justify-center rounded-xl border-2 border-zinc-200 text-zinc-700 disabled:cursor-not-allowed disabled:opacity-30">
          <ArrowRight className="size-5" />
        </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Le contenu de la fiche d'un agent, une étape à la fois (18/12/2026) : présence et statut, chaque
 * partie de la fiche avec ses papiers, puis « Vérifier et enregistrer » (ce qui reste vide,
 * annuler la saisie, retirer la ligne).
 */
function CorpsFiche({ l, etat, setEtat, manques, enLigne, etapes, n, aller, sens }: { l: Ligne; etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; manques: boolean; enLigne: boolean; etapes: EtapeFiche[]; n: number; aller: (i: number) => void; sens: "suivante" | "precedente" }) {
  const p = etat.paquet;
  const m = manquantes(p, l);
  const memes = homonymes(etat.lignes);
  const etape = etapes[n];
  if (!etape) return null;
  const outils = outilsDe(p, l, setEtat, autreChefDe(p, l, etat.lignes));
  // Ce qui est rempli mais ne va pas (e-mail, matricule, nombre d'enfants) : rappelé à la fin
  const faux = p.colonnes.filter((c) => fauteDe(c, l, p) && !refusDe(l, c.code) && (l.valeurs[c.code] || !obligatoire(c, l))).map((c) => libelleCase(c, l).toLowerCase());
  const rubrique = (c: Colonne) => {
    const aRemplir = manques && !l.valeurs[c.code] && obligatoire(c, l);
    const aCorriger = !!refusDe(l, c.code);
    const aChoisir = !aRemplir && !aCorriger && !l.valeurs[c.code] && !!aRevoir(c, l, p);
    const Boite = estComposee(c) || c.code === "FONCTION_STRUCTURE" ? "div" : "label";
    const aide = aideCase(c, l, outils.lieu);
    const papiers = etape.papiers.filter((x) => x.apres === c.code && !demandeParLaListe(x.piece.code, p, l));
    const rectificatif = estRectificatif(c.code);
    return (
      <div key={c.code} data-rubrique={c.code} className={rectificatif ? BOITE_RECTIFICATIF : "space-y-2"}>
      <Boite className={cx("block text-[13px] font-medium", aRemplir || aChoisir || aCorriger ? "text-rouge-700" : "text-zinc-700")}>
        {titreRubrique(c, l)}
        {aCorriger ? " · à corriger" : aRemplir && " · à remplir"}
        {aChoisir && (c.type === "LISTE" ? " · à choisir" : " · à remplir")}
        {c.facultatif && !rectificatif && !aChoisir && !aCorriger && !nominationAEcrire(c, l) && <span className="font-normal text-zinc-400"> · facultatif</span>}
        <Case c={c} ligne={l} grande maj={(v) => ecrireCase(setEtat, l.cle, c.code, v)} manques={manques} outils={outils} />
        {aide && <span className="mt-1 block text-[12px] leading-snug font-normal text-zinc-500">{aide}</span>}
        {l.brouillon && c.code === "NOMS_PRENOMS" && (
          <span className="mt-2 block font-normal">
            <DejaConnus ligne={l} etat={etat} setEtat={setEtat} enLigne={enLigne} />
          </span>
        )}
      </Boite>
      {/* Le papier qui prouve cette rubrique, juste dessous (20/12/2026) */}
      {papiers.map((x) => (
        <CartePapier key={x.piece.code} piece={x.piece} ligne={l} setEtat={setEtat} />
      ))}
      </div>
    );
  };
  const sousTitre =
    etape.code === "FIN" ? (m ? `${m} rubrique${m > 1 ? "s" : ""} encore vide${m > 1 ? "s" : ""}` : "Fiche complète") : etape.code === "PIECES" ? "Facultatif : les papiers que l’agent a sur lui" : (resteDeLEtape(etape) ?? "Tout est rempli");
  return (
    <div key={l.cle} data-ligne={l.cle} data-agent={l.agentId ?? ""} data-brouillon={l.brouillon || undefined} onPointerDownCapture={() => compterTemps(setEtat, l.cle)} onKeyDownCapture={() => compterTemps(setEtat, l.cle)} className={cx("min-h-full", l.brouillon && "bg-marque-50/40")}>
      <div key={etape.code} className={cx("space-y-4 p-4 pb-8 motion-reduce:animate-none", sens === "suivante" ? "animate-etape-suivante" : "animate-etape-precedente")}>
        {/* L'en-tête de l'étape : son icône, « Étape 2 sur 9 », son nom, ce qui reste */}
        <div className="flex items-center gap-3">
          <span className={cx("flex size-12 shrink-0 items-center justify-center rounded-2xl [&>svg]:size-6", etape.code === "FIN" && !m ? "bg-marque-600 text-white" : "bg-marque-50 text-marque-700")}>{ICONES_ETAPES[etape.code] ?? <UserRound />}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium tracking-wide text-zinc-500 uppercase">
              Étape {n + 1} sur {etapes.length}
            </div>
            <h2 className="text-[20px] leading-tight font-semibold text-encre">{etape.titre}</h2>
            <div className={cx("text-[13px]", etape.refus ? "font-medium text-rouge-700" : etape.code !== "PIECES" && (etape.code === "FIN" ? m : etape.vides) ? "text-or-700" : "text-marque-700")}>{sousTitre}</div>
          </div>
        </div>
        {etape.code === "PRESENCE" && <EtapePresence l={l} etat={etat} setEtat={setEtat} homonyme={memes.has(nomCle(l.valeurs.NOMS_PRENOMS))} refus={<RefusDeLaFiche l={l} p={p} etapes={etapes} aller={aller} />} />}
        {/* Son bureau, puis ce qu'il y fait : la fonction dépend de l'endroit (19/12/2026) */}
        {etape.code === "S:POSTE" && <UniteAVerifier ligne={l} setEtat={setEtat} grande paquet={p} />}
        <PapiersEnTete pieces={etape.papiers.filter((x) => x.apres === "haut").map((x) => x.piece)} ligne={l} setEtat={setEtat} />
        {etape.colonnes.length > 0 && <div className="space-y-4">{etape.colonnes.map(rubrique)}</div>}
        {etape.code !== "PIECES" && etape.papiers.filter((x) => !x.apres).map((x) => <CartePapier key={x.piece.code} piece={x.piece} ligne={l} setEtat={setEtat} />)}
        {etape.code === "PIECES" && <PhotosPieces ligne={l} setEtat={setEtat} pieces={piecesDe(p)} seulement={etape.papiers.map((x) => x.piece)} />}
        {etape.code === "FIN" && (
          <>
            {l.erreur && !l.semblables?.length && <p className="rounded-xl bg-rouge-50 px-3 py-2 text-[14px] text-rouge-800">{l.erreur}</p>}
            {!!l.semblables?.length && <Semblables ligne={l} setEtat={setEtat} />}
            <RefusDeLaFiche l={l} p={p} etapes={etapes} aller={aller} />
            {/* Chaque étape, ce qui y reste : on y retourne d'un geste */}
            <ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl ring-1 ring-zinc-200">
              {etapes.slice(0, -1).map((x, i) => (
                <li key={x.code}>
                  <button type="button" onClick={() => aller(i)} className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left active:bg-zinc-100 [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-zinc-500">
                    {ICONES_ETAPES[x.code] ?? <UserRound />}
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-encre">{x.titre}</span>
                    {x.code === "PIECES" ? (
                      <span className="shrink-0 text-[12px] text-zinc-500">{nombrePieces(l) ? `${nombrePieces(l)} photo${nombrePieces(l) > 1 ? "s" : ""}` : "aucune"}</span>
                    ) : resteDeLEtape(x) ? (
                      <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium", x.refus ? "bg-rouge-100 text-rouge-700" : "bg-or-100 text-or-800")}>{resteDeLEtape(x)}</span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-marque-700">
                        <CheckCircle2 className="size-4" /> rempli
                      </span>
                    )}
                    <ChevronRight className="size-4 shrink-0 text-zinc-300" />
                  </button>
                </li>
              ))}
            </ul>
            <RappelPapiers etapes={etapes} ligne={l} aller={aller} />
            {m > 0 && m <= 5 && <p className="text-[13px] text-or-800">Il manque : {ceQuiManque(p, l)}.</p>}
            {faux.length > 0 && <p className="text-[13px] text-rouge-700">À revoir : {faux.join(", ")}.</p>}
            <p className="flex items-start gap-1.5 text-[13px] text-zinc-500">
              <Smartphone className="mt-0.5 size-4 shrink-0" /> Tout est déjà gardé sur l’appareil. « Enregistrer » ferme la fiche ; elle partira avec « Envoyer ».
            </p>
            <div className="flex flex-wrap gap-4">
              {modifiee(l) && <AnnulerSaisie ligne={l} setEtat={setEtat} grand />}
              {(l.nouveau || l.rattacher) && (
                <RetirerLigne ligne={l} setEtat={setEtat} grand />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Sur un petit écran, un « ou un : ne reste pas seul en bout de ligne : l'espace qui le suit ou le précède ne coupe plus. */
const espacesColles = (t: string) => t.replace(/« /g, "«\u00a0").replace(/ ([»:;!?])/g, "\u00a0$1");

/** Ce que le serveur n'a pas pris dans cette fiche (28/12/2026) : la raison ; on touche, on arrive sur la rubrique. */
function RefusDeLaFiche({ l, p, etapes, aller }: { l: Ligne; p: Paquet; etapes: EtapeFiche[]; aller: (i: number) => void }) {
  const r = refusees(l);
  if (!r.length) return null;
  return (
    <section role="alert" aria-label="À corriger" className="overflow-hidden rounded-2xl bg-rouge-50 ring-2 ring-rouge-300">
      <p className="px-3 pt-2.5 pb-1 text-[14px] leading-snug text-rouge-800">
        <strong>{r.length > 1 ? `${r.length} cases à corriger.` : "Une case à corriger."}</strong> Tout le reste de sa fiche est envoyé.
      </p>
      <ul>
        {r.map((x) => {
          const c = p.colonnes.find((y) => y.code === x.code);
          const n = etapes.findIndex((e) => e.colonnes.some((y) => y.code === x.code));
          return (
            <li key={x.code} className="border-t border-rouge-100">
              <button
                type="button"
                disabled={n < 0}
                onClick={() => {
                  aller(n);
                  setTimeout(() => document.querySelector(`[data-rubrique="${x.code}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
                }}
                className="flex min-h-12 w-full cursor-pointer items-center gap-2 px-3 py-2 text-left active:bg-rouge-100 disabled:cursor-default"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-encre">{c ? libelleCase(c, l) : "Rubrique"}</span>
                  <span className="block text-[13px] leading-snug text-rouge-700">{espacesColles(x.erreur)}</span>
                </span>
                {n >= 0 && <ChevronRight className="size-5 shrink-0 text-rouge-400" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** La première étape de la fiche : les marques de l'agent, sa présence aujourd'hui, son statut. */
function EtapePresence({ l, etat, setEtat, homonyme, refus }: { l: Ligne; etat: Etat; setEtat: (f: (e: Etat) => Etat) => void; homonyme: boolean; refus: React.ReactNode }) {
  const p = etat.paquet;
  // « Décédé » et « Même personne » ouvrent leur fenêtre (19/12/2026)
  const [fenetre, setFenetre] = useState<"DECEDE" | "DOUBLON" | null>(null);
  const [aConfirmer, setAConfirmer] = useState<Presence | "" | null>(null);
  return (
    <>
        {l.brouillon && (
          <div className="flex items-center gap-2">
            <span className="flex-1 text-[15px] font-semibold text-marque-800">Nouvel agent</span>
            <RetirerLigne ligne={l} setEtat={setEtat} grand />
          </div>
        )}
        {/* (ajouté par erreur, pas encore envoyé : il se retire dès la première étape, 19/12/2026) */}
        {!l.brouillon && (l.nouveau || l.rattacher) && (
          <div className="flex justify-end">
            <RetirerLigne ligne={l} setEtat={setEtat} grand />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {l.nouveau && !l.brouillon && <Badge ton="bleu">nouveau</Badge>}
          {l.aControler && <Badge ton="jaune">ajouté, en attente de la DGRHAS</Badge>}
          {l.rattacher && !l.aussi && dispoDe(l) === null && <Badge ton="bleu">vient d’une autre école</Badge>}
          {l.aussi && <Badge ton="bleu">travaille aussi ici (2 écoles)</Badge>}
          <BadgeRang ligne={l} paquet={p} />
          <BadgeVu ligne={l} />
        </div>
        {l.rattacher && posteVacant(p, l) && <p className="text-[13px] font-medium text-rouge-700">{posteVacant(p, l).replace(" devient vacant.", " devient vacant à l’envoi.")}</p>}
        {homonyme && (
          <p className="rounded-xl bg-rouge-50 px-3 py-2 text-[13px] text-rouge-800">Une autre personne de la liste a le même nom. Si c’est la même, touchez « Même personne qu’une autre ligne » dans la fiche à garder.</p>
        )}
        {l.erreur && !l.semblables?.length && <p className="rounded-xl bg-rouge-50 px-3 py-2 text-[13px] text-rouge-800">{l.erreur}</p>}
        {!!l.semblables?.length && <Semblables ligne={l} setEtat={setEtat} />}
        {refus}
        {!l.nouveau && (
          <div className="space-y-2">
            <div className="text-[13px] font-medium text-zinc-700">Aujourd’hui ici</div>
            <div className="grid grid-cols-2 gap-2">
              {(l.aussi ? [AUSSI_ICI, ...PRESENCES.filter((x) => x.code === "ABSENT")] : PRESENCES).map((x) => (
                <button
                  key={x.code}
                  type="button"
                  aria-pressed={l.presence === x.code}
                  onClick={() => (ouvreFenetre(x.code) && l.presence !== x.code ? setFenetre(x.code) : setAConfirmer(l.presence === x.code ? "" : x.code))}
                  className={cx("flex min-h-14 cursor-pointer items-center justify-center gap-1.5 rounded-2xl px-2 text-[15px] font-semibold transition-colors", l.presence === x.code ? "bg-marque-600 text-white shadow-sm" : "bg-zinc-100 text-zinc-800 active:bg-zinc-200")}
                >
                  {l.presence === x.code && <Check className="size-5 shrink-0" />}
                  {x.libelle}
                </button>
              ))}
            </div>
            <ResumeConstat ligne={l} etat={etat} setEtat={setEtat} ouvrir={setFenetre} />
            <Precision ligne={l} setEtat={setEtat} grande paquet={p} />
            {fenetre === "DECEDE" && <FenetreDeces ligne={l} setEtat={setEtat} fermer={() => setFenetre(null)} paquet={p} />}
            {fenetre === "DOUBLON" && <FenetreMemePersonne ligne={l} etat={etat} setEtat={setEtat} fermer={() => setFenetre(null)} />}
            {aConfirmer !== null && <ConfirmerConstat ligne={l} choix={aConfirmer} setEtat={setEtat} fermer={() => setAConfirmer(null)} paquet={p} />}
            <UniteAVerifier ligne={l} setEtat={setEtat} grande paquet={p} />
          </div>
        )}
        <label className={cx("block text-[13px] font-medium", l.statut ? "text-zinc-700" : "text-rouge-700")}>
          Statut{!l.statut && " · à choisir"}
          <Liste className={cx("mt-1 h-12 w-full text-[15px]", !l.statut && "ring-2 ring-rouge-500")} value={l.statut} onChange={(e) => ecrireStatut(setEtat, l.cle, e.target.value)} options={[...(l.statut ? [] : [{ valeur: "", libelle: "— Choisir le statut —" }]), ...p.statuts.map((s) => ({ valeur: s.code, libelle: s.libelle }))]} />
        </label>
    </>
  );
}
