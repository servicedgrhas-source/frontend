import {
  Archive,
  ArrowLeftRight,
  DatabaseBackup,
  Award,
  Ban,
  FlaskConical,
  Briefcase,
  BookOpen,
  BookCheck,
  Folder,
  Landmark,
  Repeat,
  Route,
  Search,
  Building2,
  Banknote,
  BarChart3,
  CircleHelp,
  MapPinned,
  CalendarCheck,
  CalendarRange,
  Scale,
  Star,
  School,
  ClipboardCheck,
  ClipboardList,
  CopyCheck,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Gauge,
  GitMerge,
  Globe,
  GraduationCap,
  HandHeart,
  History,
  Inbox,
  Layers,
  ListChecks,
  Send,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Stamp,
  Network,
  UserCheck,
  UserPlus,
  Users,
  type LucideIcon,
  ScanSearch,
  Sheet,
} from "lucide-react";
import type { Profil } from "./api";
import { peut } from "./libelles";
import { type ConfigMenu, construireMenu, idRubrique, type OrigineMenu } from "./menu-config";

/** Travail en attente, renvoyé par « /menu/compteurs ». */
export interface Compteurs {
  /** Comptes à vérifier (DG et administrateur seulement). */
  comptesSignales?: number;
  aControler: number;
  aValider: number;
  contentieux: number;
  pretesFP: number;
  textesAttendus: number;
  lotsSansDate: number;
  pasAffectes: number;
  recommandations: number;
  recommandationsEnr?: number;
  recommandationsMut?: number;
  mutationsEnCours: number;
  notesAffASoumettre: number;
  notesAffSoumises: number;
  notesMutASoumettre: number;
  notesMutSoumises: number;
  notesEnrASoumettre?: number;
  notesEnrSoumises?: number;
  notesNomASoumettre?: number;
  notesNomSoumises?: number;
  notesAffASigner?: number;
  notesMutASigner?: number;
  notesEnrASigner?: number;
  notesNomASigner?: number;
}

/**
 * Compteur d'une rubrique de notes (06/11/2026) : les trois étapes du circuit qui attendent quelqu'un,
 * en pastilles de couleur (à soumettre au DG, en attente de validation, validées à faire signer).
 */
const etapesNotes = (aSoumettre = 0, soumises = 0, aSigner = 0) => ({
  n: aSoumettre + soumises,
  texte: parties([aSoumettre, "à soumettre au DG"], [soumises, "en attente de validation"], [aSigner, "validée(s), à faire signer"]),
  etapes: [
    { n: aSoumettre, texte: "à soumettre au DG", ton: "jaune" as const },
    { n: soumises, texte: "en attente de validation", ton: "bleu" as const },
    { n: aSigner, texte: "validée(s), à faire signer", ton: "vert" as const },
  ].filter((x) => x.n > 0),
});

export interface Rubrique {
  /** Sous-section du domaine (ex. « Chaque mois : payer ») : les rubriques qui la suivent en font partie. */
  groupe?: string;
  /** Domaine d'origine (rempli au chargement) : les droits ne changent pas si la rubrique est déplacée. */
  origine?: string;
  href: string;
  libelle: string;
  icone: LucideIcon;
  visible?: (p: Profil) => boolean;
  /** Ce que l'on fait dans cette rubrique (page d'accueil du domaine). */
  explication: string;
  /** Travail en attente : compté dans le menu. */
  compteur?: (c: Compteurs) => { n: number; texte: string; etapes?: { n: number; texte: string; ton: "jaune" | "bleu" | "vert" }[] };
  /** Information seulement (ex. textes attendus de la FP) : pas comptée dans le menu. */
  info?: (c: Compteurs) => { n: number; texte: string };
  /**
   * Rangée DANS une autre rubrique (son adresse) : pas de carte à elle sur la page du domaine, mais
   * un lien dans la carte de sa rubrique (22/11/2026 : « tout ce qui concerne le recensement » dans
   * une seule carte Recensement).
   */
  dans?: string;
  /**
   * Page qu'on n'ouvre que depuis sa rubrique (25/11/2026 : les pages du recensement s'ouvrent depuis
   * chaque recensement) : ni carte ni lien sur la page du domaine, mais ses droits et son chemin.
   */
  interne?: boolean;
}

export interface Espace {
  cle: string;
  titre: string;
  icone: LucideIcon;
  description: string;
  /** Une phrase courte pour sa carte dans la page du Personnel (la description reste dans sa page). */
  resume?: string;
  /** Rappel du circuit, en haut de la page d'accueil. */
  circuit?: string;
  rubriques: Rubrique[];
}

/** « 3 à contrôler · 1 en contentieux » : seulement les nombres non nuls. */
const parties = (...p: [number, string][]) =>
  p
    .filter(([n]) => n > 0)
    .map(([n, t]) => `${n} ${t}`)
    .join(" · ");

const traiter = (p: Profil) => peut.traiter(p.role);
const parametrer = (p: Profil) => peut.parametrer(p.role);
/** Notes de service : la DGRHAS, et le secrétariat du DG qui les imprime pour la signature. */
const lireNotes = (p: Profil) => peut.traiter(p.role) || p.role === "SECRETARIAT";
/** Personnel : DGRHAS, DDEPPSA (leur département), comptes d’établissement (leurs agents). */
const recenser = (p: Profil) => peut.traiter(p.role) || p.role === "DDEPPSA" || p.role === "STRUCTURE";

export const ESPACES: Espace[] = [
  {
    cle: "recrutement",
    titre: "Recrutement FP",
    icone: UserPlus,
    resume: "Les candidats retenus par la commission, le quota de chaque catégorie et le suivi des dossiers jusqu’au retour des textes de la Fonction Publique.",
    description: "Le recrutement à la Fonction Publique : des candidats retenus par la commission jusqu’au retour des textes, avec la gestion du quota.",
    circuit: "Saisie → contrôle → validation du DG → envoi à la FP → réception des textes",
    rubriques: [
      {
        href: "/candidats",
        libelle: "Saisie des candidats",
        icone: UserPlus,
        visible: traiter,
        explication: "Saisir ou importer les candidats retenus par la commission, puis les contrôler et les faire valider par le DG.",
        compteur: (c) => ({
          n: c.aControler + c.aValider + c.contentieux,
          texte: parties([c.aControler, "à contrôler"], [c.aValider, "à valider par le DG"], [c.contentieux, "en contentieux d’âge"]),
        }),
      },
      {
        href: "/transmission",
        libelle: "Envoi à la FP",
        icone: Send,
        visible: traiter,
        explication: "Regrouper les fiches validées en transmission, quota par quota, et produire le fichier Excel et les listes par lot.",
        compteur: (c) => ({ n: c.pretesFP, texte: `${c.pretesFP} fiche(s) validée(s), prête(s) à partir` }),
      },
      {
        href: "/reception",
        libelle: "Réception des textes",
        icone: Inbox,
        visible: traiter,
        explication: "Enregistrer les arrêtés et décrets renvoyés par la FP (un par un ou par fichier Excel), et les personnes du quota « Autres ».",
        info: (c) => ({ n: c.textesAttendus, texte: `${c.textesAttendus} dossier(s) envoyé(s) attendent leur texte` }),
      },
      {
        href: "/recrutement",
        visible: traiter,
        libelle: "Base des recrutés",
        icone: Users,
        explication: "Toutes les personnes recrutées et leur texte de la FP ; reprise de la fiche de suivi Excel (travail fait hors du système).",
      },
      {
        href: "/pilotage",
        libelle: "Pilotage du recrutement",
        icone: Gauge,
        visible: parametrer,
        explication: "Les campagnes de recrutement : pour chacune, ses dossiers, son enveloppe et la répartition de ses places.",
      },
    ],
  },
  {
    cle: "affectations",
    titre: "Affectations",
    icone: ClipboardCheck,
    resume: "Les textes reçus de la Fonction Publique, les lots à placer par département et par école, jusqu’aux notes d’affectation signées.",
    description: "Des textes reçus de la FP jusqu’aux notes d’affectation.",
    circuit: "Dates de signature du lot → compléter chaque personne → préparer les notes",
    rubriques: [
      {
        href: "/lots",
        visible: traiter,
        libelle: "Lots de textes",
        icone: Layers,
        explication: "Les paquets de textes reçus de la FP : dates de signature et avancement des affectations, lot par lot.",
        compteur: (c) => ({ n: c.lotsSansDate, texte: `${c.lotsSansDate} lot(s) sans date de signature` }),
      },
      {
        href: "/affectations",
        visible: traiter,
        libelle: "Traitement des affectations",
        icone: ClipboardCheck,
        explication: "Vérifier et compléter chaque personne, régler les problèmes en rouge, puis préparer les notes du lot.",
        info: (c) => ({ n: c.pasAffectes, texte: `${c.pasAffectes} personne(s) pas encore affectée(s)` }),
      },
      {
        href: "/recommandations",
        visible: traiter,
        libelle: "Recommandations",
        icone: Stamp,
        explication: "Les changements à la règle (autre département, établissement, note) pour une affectation, une mutation ou un enrôlement : proposés par le chef de service, avis du directeur, décision du DG.",
        compteur: (c) => ({ n: c.recommandations, texte: `${c.recommandations} en attente (avis du directeur ou décision du DG)` }),
      },
      {
        href: "/statistiques",
        visible: traiter,
        libelle: "Statistiques de suivi",
        icone: BarChart3,
        explication: "Par quota : dossiers envoyés, textes reçus, affectés et restes ; textes reçus par cycle et par département.",
      },
    ],
  },
  {
    cle: "enrolement",
    titre: "Volontaires et communautaires",
    icone: HandHeart,
    resume: "L’enrôlement des volontaires chaque année, leur bourse et la liste des communautaires chaque mois, et le pointage du bottin.",
    description: "La gestion des volontaires et des communautaires : chaque année on enrôle les volontaires (campagne, dossiers, notes de service), chaque mois on paie leur bourse. Les communautaires ont aussi leur liste de paiement mensuelle (sans note ni vague). Le guide ci-dessous dit, étape par étape, quoi faire, qui le fait et où.",
    rubriques: [
      {
        groupe: "Chaque année : enrôler",
        href: "/enrolement/campagne",
        libelle: "Campagne, quota et commission",
        icone: Settings,
        visible: traiter,
        explication: "Ouvrir l’enrôlement de l’année, fixer le quota (DG) et les places des membres de la commission.",
      },
      {
        groupe: "Chaque année : enrôler",
        href: "/enrolement/saisie",
        libelle: "Saisie des enrôlements",
        icone: UserPlus,
        visible: traiter,
        explication: "Saisir ou importer les dossiers déposés, les contrôler, puis la DGRHAS retient ou non.",
      },
      {
        groupe: "Chaque année : enrôler",
        href: "/enrolement/base",
        libelle: "Base des enrôlés",
        icone: UserCheck,
        visible: traiter,
        explication: "Les volontaires retenus : département et établissement, export Excel.",
      },
      {
        groupe: "Chaque année : enrôler",
        href: "/enrolement/recommandations",
        libelle: "Recommandations",
        icone: Stamp,
        visible: traiter,
        explication: "Les recommandations pour les volontaires : autre département, établissement ou note (avec la spécialité). Le chef de service propose, le directeur donne son avis, le DG décide.",
        compteur: (c) => ({ n: c.recommandationsEnr ?? 0, texte: `${c.recommandationsEnr ?? 0} en attente (avis du directeur ou décision du DG)` }),
      },
      {
        groupe: "Chaque année : enrôler",
        href: "/enrolement/statistiques",
        libelle: "Statistiques de l’enrôlement",
        icone: BarChart3,
        visible: traiter,
        explication: "Base définitive, coût face à l’enveloppe, puis par cycle et diplôme : base générale, affectés, reste à affecter ; spécialités du collège (DEMA, licence) et du lycée (master, licences de langues et de philosophie).",
      },
      {
        groupe: "Chaque année : enrôler",
        href: "/enrolement/repartition",
        libelle: "Répartition par département",
        icone: MapPinned,
        visible: traiter,
        explication: "La commission fixe les places par département (et par cycle, diplôme ou spécialité), puis place les retenus sur un brouillon ; le DG valide : chacun reçoit son département retenu.",
      },
      {
        groupe: "Chaque année : enrôler",
        href: "/notes/enrolement",
        visible: lireNotes,
        libelle: "Notes d’enrôlement",
        icone: FileText,
        explication: "Préparer les notes de service des volontaires retenus (on choisit l’année), puis validation et signature.",
      },
      {
        groupe: "Chaque mois : payer",
        href: "/enrolement/volontaires",
        libelle: "Volontaires et communautaires",
        icone: Users,
        visible: traiter,
        explication: "Les deux listes payées chaque mois : volontaires (bourse, par vague) et communautaires (par département et cycle). Sorties, réintégrations, reprise des listes existantes.",
      },
      {
        groupe: "Chaque mois : payer",
        href: "/enrolement/bottin",
        libelle: "Pointage du bottin (volontaires)",
        icone: CopyCheck,
        visible: traiter,
        explication: "Volet des volontaires : le fichier de la Solde comparé aux volontaires encore payés par la bourse. Sortir ceux qui ont un matricule (fonctionnaire ou contractuel), retirer, changer de département, réintégrer, ajouter ; listes des ajoutés, des retraits et des payés en Excel ou PDF.",
      },
      {
        groupe: "Chaque mois : payer",
        href: "/enrolement/bottin/communautaires",
        libelle: "Pointage du bottin (communautaires)",
        icone: CopyCheck,
        visible: traiter,
        explication: "Volet des communautaires, avec son propre import du fichier de la Solde : les communautaires retrouvés sortent du registre. Pas d’ajout ici.",
      },
      {
        groupe: "Chaque mois : payer",
        href: "/enrolement/bourse",
        libelle: "Paiement mensuel",
        icone: Banknote,
        visible: traiter,
        explication: "Chaque mois, l’état des volontaires (bourse) et celui des communautaires : contrôles (doublons, sur les deux listes, salariés au bottin), validation par le DG, Excel par département.",
      },
      {
        groupe: "Chaque mois : payer",
        href: "/enrolement/mise-en-route",
        libelle: "Mise en route",
        icone: Send,
        visible: traiter,
        explication: "Fiche de paiement de l’équipement et du transport, par note de service ; reprise des fiches déjà payées ; contrôle des doubles paiements.",
      },
      {
        groupe: "Chaque mois : payer",
        href: "/enrolement/regularisations",
        libelle: "Régularisations",
        icone: Scale,
        visible: traiter,
        explication: "Trop-perçus détectés, compléments et retenues imputés sur la bourse, sommes à recouvrer des sortants.",
      },
      {
        groupe: "Suivi et réglages",
        href: "/enrolement/tableau",
        libelle: "Tableau de bord",
        icone: BarChart3,
        visible: traiter,
        explication: "Volontaires en poste, coût mensuel, bourses des derniers mois, sorties, régularisations et mises en route.",
      },
      {
        groupe: "Suivi et réglages",
        href: "/enrolement/configuration",
        libelle: "Configuration",
        icone: Settings,
        visible: traiter,
        explication: "Barèmes (bourse, mise d’équipement, transport), début et fin de la bourse, motifs de sortie, contrôles.",
      },
    ],
  },
  {
    cle: "personnel",
    titre: "Base du personnel",
    icone: ClipboardList,
    resume: "Une seule fiche par agent (fonctionnaire, contractuel, volontaire, communautaire), avec ses pièces et son parcours, jusqu’à la retraite.",
    description:
      "La base générale du personnel : une seule fiche par personne (fonctionnaire, contractuel, volontaire, communautaire), avec ses pièces et son historique. Les autres modules l’alimentent : chaque volontaire du registre y a sa fiche, et le recensement la complète et la met à jour.",
    circuit: "Recensement (saisie, import, scans) → Contrôles → Fiches complètes",
    rubriques: [
      {
        groupe: "La base du personnel",
        href: "/recensement",
        libelle: "Recensement",
        icone: ClipboardCheck,
        visible: recenser,
        explication: "Les recensements créés : pour chacun, le recensement sur le terrain, les agents recenseurs, leur suivi, le modèle Excel, et le contrôle des données (à contrôler, à décider par le DG, acceptés, rejetés).",
      },
      {
        dans: "/recensement",
        interne: true,
        href: "/recensement/controle",
        libelle: "Contrôle des données",
        icone: ShieldCheck,
        visible: recenser,
        explication: "Les agents ajoutés et les fiches modifiées par un recensement : à contrôler, à décider par le DG, acceptés, rejetés.",
      },
      {
        dans: "/recensement",
        interne: true,
        href: "/recensement/campagnes",
        libelle: "Recensements (ouvrir, clôturer)",
        icone: CalendarRange,
        visible: recenser,
        explication: "Ouvrir un recensement (nom, année, année scolaire, début et fin) : tout ce qu’il produit est rangé sous lui, on sait d’où viennent les données. Un seul ouvert à la fois.",
      },
      {
        dans: "/recensement",
        interne: true,
        href: "/recensement/terrain",
        libelle: "Recensement sur le terrain",
        icone: ClipboardList,
        visible: recenser,
        explication: "Pour les équipes en mission, sur tablette ou téléphone : télécharger une école, compléter ses agents sur une grille rapide (même sans connexion), localiser l’école, puis envoyer.",
      },
      {
        dans: "/recensement",
        interne: true,
        href: "/recensement/recenseurs",
        libelle: "Agents recenseurs",
        icone: UserCheck,
        visible: traiter,
        explication: "Planifier la mission : créer les comptes des recenseurs (identifiant RG-001-BZ, mot de passe à leur remettre), leurs départements et leurs dates ; suivre leurs envois ; effacer l’appareil d’un recenseur (perdu, retiré).",
      },
      {
        dans: "/recensement",
        interne: true,
        href: "/recensement/rubriques",
        libelle: "Rubriques recensées",
        icone: ListChecks,
        visible: traiter,
        explication: "Choisir les rubriques de la fiche que les recenseurs demandent sur place (tout, ou seulement l’essentiel). Les autres se remplissent au bureau.",
      },
      {
        dans: "/recensement",
        interne: true,
        href: "/recensement/recenseurs/suivi",
        libelle: "Suivi des recenseurs",
        icone: MapPinned,
        visible: (p) => p.role === "DG" || p.role === "ADMIN",
        explication: "Depuis Brazzaville : la position de chaque recenseur sur la carte, son trajet du jour, qui a coupé sa position ou n’a plus de signal, ses téléphones ; le bloquer ou effacer sa tablette.",
      },
      {
        groupe: "La base du personnel",
        href: "/personnel/agents",
        libelle: "Base du personnel",
        icone: Users,
        visible: recenser,
        explication: "Une fiche par personne : la créer, la corriger, déposer ses pièces scannées. Les volontaires du registre y sont déjà.",
      },
      {
        groupe: "La base du personnel",
        href: "/personnel/sans-ecole",
        libelle: "Lieu de service",
        icone: MapPinned,
        visible: traiter,
        explication: "Le lieu de service de chaque agent est sa structure de rattachement. Le placement général et son compte rendu.",
      },
      {
        groupe: "La base du personnel",
        href: "/personnel/etats-nominatifs",
        libelle: "États nominatifs (ajouter, mettre à jour, placer)",
        icone: MapPinned,
        visible: traiter,
        explication: "Stabiliser la base avec les états nominatifs des DDEPPSA : ajouter les agents qui manquent, mettre à jour les fiches (sans écraser ce qui est juste), placer chacun dans sa structure ; tout passe par le contrôle des modifications.",
      },
      {
        groupe: "La base du personnel",
        href: "/personnel/retraits",
        libelle: "Personnes mises à l’écart",
        icone: Archive,
        visible: traiter,
        explication: "Les volontaires et communautaires non payés, rangés à part : hors de la base du personnel et de tous les chiffres, consultables, et qu’on peut faire revenir.",
      },
      {
        groupe: "Suivi des agents",
        href: "/personnel/presence",
        libelle: "Gestion des présences",
        icone: CalendarCheck,
        visible: recenser,
        explication: "Le chef de structure pointe ses agents (chaque jour ou en fin de semaine) et valide sa semaine ; le rapport montre les absences et les chefs qui n’ont pas pointé.",
      },
      {
        groupe: "Suivi des agents",
        href: "/personnel/evaluations",
        libelle: "Gestion des évaluations",
        icone: Star,
        visible: recenser,
        explication: "L’évaluation annuelle par le chef immédiat : compétence professionnelle et compétence sociale sur 5, la globale et ce que dit leur écart.",
      },
      {
        groupe: "Suivi des agents",
        href: "/personnel/retards-echelons",
        libelle: "Gestion des carrières",
        icone: Award,
        visible: (p) => peut.traiter(p.role) || p.role === "DDEPPSA",
        explication: "Les agents qui ont des échelons en retard (promotions ou avancements dus), avec des filtres et l’export Excel, Word, PDF : préparer la commission administrative paritaire sans demander de dossier.",
      },
      {
        groupe: "La base du personnel",
        dans: "/recensement",
        interne: true,
        href: "/personnel/import",
        libelle: "Modèle Excel, import et scans",
        icone: FileSpreadsheet,
        visible: recenser,
        explication: "Le modèle Excel à envoyer aux établissements, l’import d’une liste (nouveaux agents ou corrections), les scans en masse.",
      },
    ],
  },
  {
    cle: "nominations",
    titre: "Nominations",
    icone: Award,
    resume: "Les directeurs, proviseurs, économes, inspecteurs… : la DDEPPSA propose, la DGRHAS décide, puis viennent les notes de nomination.",
    description:
      "Les nominations des cadres de gestion des établissements et des inspections : directeurs, directeurs des études, surveillants généraux, économes, proviseurs, intendants, inspecteurs, conseillers pédagogiques… Chaque année, la DDEPPSA propose (reconduire, muter, promouvoir, permuter, relever), la DGRHAS décide, puis les notes de service.",
    circuit: "Reprise de l’année précédente → propositions des DDEPPSA → décision DGRHAS → notes de nomination → signature",
    rubriques: [
      {
        href: "/nominations",
        libelle: "Nominations",
        icone: Award,
        visible: (p) => peut.traiter(p.role) || p.role === "DDEPPSA",
        explication: "La base des nominations de l’année, par département : les propositions des DDEPPSA, les nouveaux, les décisions de la DGRHAS.",
      },
      {
        href: "/nominations/placer",
        libelle: "Placer les nommés",
        icone: UserCheck,
        visible: traiter,
        explication: "Les nominations validées prennent effet : le chef devient le responsable de sa structure (fini le « poste vacant »), la fiche de chaque nommé est rattachée à sa structure avec sa fonction.",
      },
      {
        href: "/notes/nomination",
        libelle: "Notes de nomination",
        icone: FileText,
        visible: traiter,
        explication: "Une note de service par fonction avec les nominations validées, jusqu’à la signature du ministre.",
      },
    ],
  },
  {
    cle: "demandes",
    titre: "Demandes de prestations",
    icone: FilePlus2,
    resume: "Les demandes des agents (mutations, attestations, congés…), suivant le circuit d’approbation de la DGRHAS, du dépôt à l’acte signé.",
    description: "Les demandes des agents (mutations, affectations, nominations…, d’après les circuits d’approbation de la DGRHAS) : de leur dépôt à l’acte signé.",
    circuit: "Dépôt par la structure ou sur le portail → avis → décision → acte",
    rubriques: [
      {
        href: "/demandes/nouvelle",
        libelle: "Déposer une demande de prestation",
        icone: FilePlus2,
        visible: recenser,
        explication: "Affectation, nomination, mutation… pour un agent de la base du personnel : la demande part de sa structure, l’agent la suit sur le portail et y imprime son acte.",
      },
      {
        href: "/prestations",
        libelle: "Suivi des prestations",
        icone: ListChecks,
        visible: recenser,
        explication: "Les demandes de prestations à viser (« à traiter »), à suivre et décidées : où en est chacune, qui doit donner son avis, le formulaire et l’acte.",
      },
      // Les mutations sont des prestations comme les autres (DG, 14/12/2026) : on les dépose dans
      // « Déposer une demande de prestation » ; leur module (avis, décision, notes) reste en place
      {
        href: "/mutations",
        libelle: "Demandes de mutation",
        icone: ArrowLeftRight,
        explication: "Suivre chaque demande de mutation : avis, décision du ministre ; enregistrer un dossier papier reçu.",
        compteur: (c) => ({ n: c.mutationsEnCours, texte: `${c.mutationsEnCours} demande(s) de mutation en cours` }),
      },
      {
        href: "/mutations/recommandations",
        libelle: "Recommandations sur les mutations",
        icone: Stamp,
        visible: traiter,
        explication: "Les recommandations sur les demandes de mutation : autre département, autre lieu ou autre motif. Le chef de service propose, le directeur donne son avis, le DG décide.",
        compteur: (c) => ({ n: c.recommandationsMut ?? 0, texte: `${c.recommandationsMut ?? 0} en attente (avis du directeur ou décision du DG)` }),
      },
      {
        href: "/mutations/statistiques",
        visible: (p) => peut.traiter(p.role) || p.role === "DDEPPSA" || p.role === "CABINET",
        libelle: "Statistiques des mutations",
        icone: BarChart3,
        explication: "Les chiffres des mutations par motif et par département.",
      },
      {
        // Même adresse qu'avant (droits par rubrique et menus enregistrés gardés), rangée ici le 05/12/2026
        href: "/administration/prestations",
        libelle: "Circuits des prestations",
        icone: Route,
        visible: traiter,
        explication: "Pour chaque prestation : par où passe la demande (voie hiérarchique, bureaux de la DGRHAS), qui décide, et si elle est ouverte aux demandes (au bureau et sur le portail).",
      },
    ],
  },
  {
    cle: "structures",
    titre: "Structures et besoins",
    icone: Network,
    description:
      "Les structures du ministère, du cabinet jusqu’à l’école : les structures administratives (directions, services) et les structures scolaires (écoles, avec leurs classes et leurs salles), le personnel de chacune, et les besoins en personnel qui s’en déduisent.",
    circuit: "Structures → classes ouvertes → heures de cours → besoin en enseignants",
    rubriques: [
      {
        groupe: "Les structures",
        href: "/structures",
        libelle: "Structures administratives",
        icone: Building2,
        visible: traiter,
        explication: "Du cabinet aux services : directions générales, directions centrales et départementales, inspections. Pour chacune, son personnel.",
      },
      {
        groupe: "Les structures",
        href: "/ecoles",
        libelle: "Structures scolaires",
        icone: School,
        visible: recenser,
        explication: "Pour chaque école : bâtiments, salles, classes ouvertes de l’année, agents rattachés, et le besoin en enseignants qui s’en déduit.",
      },
      {
        href: "/ecoles/repertoire",
        libelle: "Répertoire officiel des écoles",
        icone: BookCheck,
        visible: traiter,
        explication: "Le répertoire des établissements publics du ministère (Excel) : les écoles prennent son écriture, celles qui manquent sont ajoutées dans leur inspection. Essai d’abord, enregistrement par le DG.",
      },
      {
        href: "/ecoles/classes-du-fichier",
        libelle: "Classes du fichier des allocations",
        icone: Sheet,
        visible: traiter,
        explication: "Le fichier des allocations budgétaires (Excel) donne le nombre de classes de chaque école : il sert au besoin en enseignants tant que les classes ne sont pas saisies une par une. Essai d’abord, enregistrement par le DG.",
      },
      {
        href: "/ecoles/noms",
        libelle: "Noms des écoles",
        icone: School,
        visible: traiter,
        explication: "Le type d’une école vient de son cycle : CEP, EP, CEG, LEG, CA, puis son nom propre (« EP MINANGOU LAURENT »). Mettre toutes les écoles à la règle, voir les doublons et les écoles sans cycle.",
      },
      {
        href: "/ecoles/autre-inspection",
        libelle: "Écoles sous une autre inspection",
        icone: Route,
        visible: traiter,
        explication: "Les écoles rattachées à l’inspection d’un autre cycle (un CEG sous une IEPA…) : les mettre sous l’ICEG, l’ILZ ou l’IP de leur département, ou créer celle qui manque.",
      },
      {
        href: "/ecoles/doublons",
        libelle: "Écoles en double",
        icone: GitMerge,
        visible: traiter,
        explication: "Les écoles qui ont deux fiches, souvent une dans l’ancien département et une dans le nouveau (découpage de 2024) : faire passer les agents et les classes à la vraie école et fermer l’autre, puis fondre les inspections de l’ancien découpage.",
      },
      {
        groupe: "Besoins en personnel",
        href: "/ecoles/besoins",
        libelle: "Besoins en enseignants",
        icone: Scale,
        visible: (p) => peut.traiter(p.role) || p.role === "DDEPPSA",
        explication: "Déficit ou pléthore d’enseignants par école, par cycle, par département et par matière : les heures des classes ouvertes divisées par les heures d’un enseignant.",
      },
      {
        groupe: "Besoins en personnel",
        href: "/structures/besoins-administratifs",
        libelle: "Besoins des administrations",
        icone: Briefcase,
        // Les écoles ont leurs besoins en enseignants : seuls les responsables des structures administratives
        visible: (p) => peut.traiter(p.role) || p.role === "DDEPPSA" || (p.role === "STRUCTURE" && !!p.structureType && p.structureType !== "ETABLISSEMENT"),
        explication: "Chaque structure administrative fixe l’effectif normal de ses postes (directeur, chef de service, collaborateurs…) et exprime ses besoins ; la DGRHAS les compare à l’effectif normal et répond.",
      },
      {
        groupe: "Besoins en personnel",
        href: "/enrolement/besoins",
        libelle: "Besoins par établissement",
        icone: School,
        visible: (p) => peut.traiter(p.role) || p.role === "DDEPPSA",
        explication: "Les besoins en volontaires exprimés par les DDEPPSA, comparés aux volontaires en poste.",
      },
    ],
  },
  {
    cle: "notes",
    titre: "Notes de service",
    icone: FileText,
    description: "Les notes d’affectation, de mutation, d’enrôlement et de nomination, jusqu’à la signature du ministre.",
    circuit: "À soumettre au DG → soumise au DG → validée par le DG → signée",
    rubriques: [
      {
        href: "/notes/affectation",
        visible: lireNotes,
        libelle: "Notes d’affectation",
        icone: FileText,
        explication: "Relire les notes préparées, les soumettre au DG, puis reporter le numéro et la date de signature.",
        compteur: (c) => etapesNotes(c.notesAffASoumettre, c.notesAffSoumises, c.notesAffASigner),
      },
      {
        href: "/notes/mutation",
        visible: lireNotes,
        libelle: "Notes de mutation",
        icone: FileText,
        explication: "Les notes des mutations accordées, préparées automatiquement.",
        compteur: (c) => etapesNotes(c.notesMutASoumettre, c.notesMutSoumises, c.notesMutASigner),
      },
      {
        href: "/notes/enrolement",
        visible: lireNotes,
        libelle: "Notes d’enrôlement",
        icone: FileText,
        explication: "Les notes de service des volontaires retenus à l’enrôlement : une par type (préscolaire, primaire, collège, lycée, administration), additifs et rectificatifs.",
        compteur: (c) => etapesNotes(c.notesEnrASoumettre, c.notesEnrSoumises, c.notesEnrASigner),
      },
      {
        href: "/notes/nomination",
        libelle: "Notes de nomination",
        icone: FileText,
        visible: traiter,
        explication: "Une note par fonction (directeurs, directeurs des études, surveillants généraux, économes, proviseurs, inspecteurs…) avec les nominations validées.",
        compteur: (c) => etapesNotes(c.notesNomASoumettre, c.notesNomSoumises, c.notesNomASigner),
      },
    ],
  },
  {
    cle: "controle",
    titre: "Contrôle et vérification",
    icone: ShieldCheck,
    description: "Retrouver les mêmes personnes d’une liste à l’autre : ne pas recruter deux fois, ne pas enrôler un volontaire déjà payé, ne pas affecter deux fois.",
    circuit: "Comparer des fichiers → listes des années passées → notes déjà signées",
    rubriques: [
      {
        // Ex-« Tableau de bord » du personnel (DG, 14/12/2026) : c'est du contrôle, rangé ici
        href: "/personnel",
        libelle: "Contrôle du personnel",
        icone: BarChart3,
        visible: recenser,
        explication: "Où en est la base du personnel : fiches complètes, rubriques et pièces qui manquent, incohérences à corriger (dont les volontaires payés qui sont aussi fonctionnaires).",
      },
      {
        href: "/doublons",
        libelle: "Doublons probables",
        icone: Users,
        visible: traiter,
        explication: "Recrutés, base du personnel, registre des volontaires, enrôlés : les fiches qui sont probablement la même personne. Garder une fiche et supprimer l’autre, ou dire que ce sont deux personnes.",
      },
      {
        href: "/rapprochement",
        libelle: "Rapprochement de fichiers",
        icone: CopyCheck,
        visible: traiter,
        explication: "Jusqu’à 4 fichiers Excel comparés entre eux et avec la base : doublons, mêmes personnes, homonymes. Une vérification : rien n’est enregistré.",
      },
      {
        href: "/rapprochement?onglet=recrutables",
        libelle: "Qui peut être recruté ?",
        icone: UserCheck,
        visible: traiter,
        explication: "Un fichier Excel vérifié dans toutes les bases : déjà recruté (affecté, en attente de texte), volontaire ou communautaire pas encore recruté, inconnu ; règle d’âge appliquée. La vérification est gardée : on la retrouve en revenant.",
      },
      {
        href: "/rapprochement?onglet=doublons",
        libelle: "Rapprochement et détection des doublons",
        icone: ScanSearch,
        visible: traiter,
        explication: "Fichiers comparés entre eux et avec toutes les bases (sauf les enrôlés) : vous tranchez les cas douteux, puis vous téléchargez le fichier des doublons et le fichier nettoyé. Rien n’est enregistré.",
      },
      {
        href: "/rapprochement?onglet=annees",
        libelle: "Listes des années passées",
        icone: History,
        visible: traiter,
        explication: "Les recrutés des années précédentes, gardés dans le système : la saisie bloque un candidat déjà recruté.",
      },
      {
        href: "/rapprochement?onglet=notes",
        libelle: "Notes déjà signées",
        icone: ClipboardCheck,
        visible: traiter,
        explication: "Les notes signées hors du système, reportées sur chaque personne : personne n’est affecté deux fois ; liste des doubles affectations.",
      },
    ],
  },
  {
    cle: "banque-mondiale",
    // Ex-« Banque mondiale » (DG, 14/12/2026) : tout ce qui touche au programme, puis ses archives
    titre: "Programme Trésor",
    icone: Landmark,
    description:
      "Le travail du programme Trésor (Banque mondiale) : suivi de l’intégration, effectifs par école, rapprochement des rapports des DDEPPSA ; une fois le programme terminé, ses archives. Ce volet LIT nos bases mais n’y écrit JAMAIS : les corrections, décisions et listes faites ici restent ici (DG, 17/11/2026).",
    rubriques: [
      {
        href: "/enrolement/suivi-integration",
        libelle: "Suivi de l’intégration",
        icone: ListChecks,
        visible: traiter,
        explication: "Pour chaque volontaire et communautaire : texte d’intégration, note d’affectation, salaire (matricule solde ou statut) et fin de la bourse ; le parcours en chiffres ; Excel et Word.",
      },
      {
        href: "/enrolement/effectifs-ecoles",
        libelle: "Effectifs par école",
        icone: BarChart3,
        visible: traiter,
        explication: "Volontaires, communautaires, contractuels et fonctionnaires de chaque école, par DEPPSA ; les écoles de 3 fonctionnaires et moins (contractuels compris) en priorité ; Excel.",
      },
      {
        href: "/enrolement/rapprochement-rapports",
        libelle: "Rapprochement des rapports des DDEPPSA",
        icone: ListChecks,
        visible: traiter,
        explication: "Les états nominatifs des rapports de fin d’année des DDEPPSA comparés à nos bases ; corrections et ajouts gardés dans la liste Banque mondiale ; Excel du personnel.",
      },
    ],
  },
  {
    cle: "administration",
    titre: "Administration",
    icone: Settings,
    description: "Les utilisateurs, les paramètres, les règles des diplômes, le menu et le journal des actions.",
    rubriques: [
      {
        href: "/administration",
        libelle: "Utilisateurs",
        icone: Users,
        visible: (p) => peut.administrer(p.role),
        explication: "Créer les comptes, choisir leur rôle et leur structure, gérer les codes personnels, débloquer ou déconnecter un compte.",
      },
      {
        href: "/administration/parametres",
        libelle: "Paramètres",
        icone: Settings,
        visible: parametrer,
        explication: "Régler les notes de service (année scolaire, signataire…), le statut contractuel, les âges et calculs, l’envoi à la FP et la fiche de mutation.",
      },
      {
        href: "/administration/securite",
        libelle: "Sécurité",
        icone: ShieldAlert,
        // Le DG et l'administrateur seulement (jamais le compte Informatique, jamais par délégation)
        visible: (p) => p.role === "DG" || p.role === "ADMIN",
        compteur: (c) => ({ n: c.comptesSignales ?? 0, texte: `${c.comptesSignales ?? 0} compte(s) à vérifier` }),
        explication: "Réservé au DG et à l’administrateur.",
      },
      {
        href: "/administration/sauvegarde",
        libelle: "Sauvegarde",
        icone: DatabaseBackup,
        // Seulement les comptes que le serveur y autorise (DG, compte de départ, comptes exemptés)
        visible: (p) => !!p.sauvegarde,
        explication: "Réservé.",
      },
      {
        href: "/administration/regles",
        libelle: "Règles et grades",
        icone: GraduationCap,
        visible: parametrer,
        explication: "Pour chaque diplôme : cycle, grade, catégorie, échelle et indice. Réservé au DG.",
      },
      {
        // Venue de Personnel › Réglages (13/12/2026) : tout en bas de l'espace, sous un nom vague,
        // personne ne la trouvait. Rangée avec les autres réglages du DG, sous un nom qui dit ce qu'elle règle
        href: "/personnel/configuration",
        libelle: "Règles de la fiche de l’agent",
        icone: ListChecks,
        visible: traiter,
        explication: "Ce qui est obligatoire pour chaque type d’agent, les rubriques de la fiche, les pièces à joindre et les contrôles. Réglées par le DG.",
      },
      {
        href: "/administration/organigramme",
        libelle: "Organigramme",
        icone: Building2,
        visible: traiter,
        explication: "Écoles, inspections, DDEPPSA, services et directions : le chemin que suivent les demandes, et qui les vise.",
      },
      {
        href: "/administration/referentiels",
        libelle: "Référentiels",
        icone: Layers,
        visible: traiter,
        explication: "Les listes où l’on choisit une valeur avec une recherche (localités, matières, postes…) et la carte scolaire : cycles, niveaux, matières et programmes (heures par semaine, coefficient). Reprise de l’ancien système.",
      },
      {
        href: "/administration/origines",
        libelle: "Origines des dossiers",
        icone: ListChecks,
        visible: parametrer,
        explication: "La liste des origines proposées à la saisie d’un candidat (Cabinet du Ministre, Primature, DDEPPSA…).",
      },
      {
        href: "/administration/droits",
        libelle: "Droits par rubrique",
        icone: ShieldCheck,
        visible: parametrer,
        explication: "Qui voit quoi, qui fait quoi : pour chaque rôle, ou pour une personne, choisir les rubriques masquées, en lecture seule ou ouvertes.",
      },
      {
        href: "/administration/menu",
        libelle: "Menu",
        icone: ListChecks,
        visible: parametrer,
        explication: "Renommer et ranger les rubriques du menu, les domaines et leurs volets : les noms choisis valent pour tout le monde.",
      },
      {
        href: "/administration/questions",
        libelle: "Questions et chiffres",
        icone: CircleHelp,
        visible: (p) => p.role === "DG" || p.role === "ADMIN",
        explication: "Choisir une question toute prête sur les effectifs, les retraites, les écoles, l’enrôlement, les mutations… : le système calcule la réponse et ouvre la liste.",
      },
      {
        href: "/administration/portail",
        libelle: "Site public",
        icone: Globe,
        visible: parametrer,
        explication: "Ce qui paraît sur le portail : présentation de la DGRHAS, mot du DG, actualités et communiqués, adresses du siège et des directions départementales. Publié tout de suite.",
      },
      {
        href: "/administration/fonctions-desactivees",
        libelle: "Fonctions désactivées",
        icone: Ban,
        visible: parametrer,
        explication: "Les écrans retirés du menu et fermés sur le serveur, gardés dans le code : lesquels, depuis quand et pourquoi.",
      },
      {
        href: "/administration/comptes-essai",
        libelle: "Comptes d'essai",
        icone: FlaskConical,
        visible: parametrer,
        explication: "Un compte par type de profil (postes de la DGRHAS, DDEPPSA, inspection, école…) pour essayer le système, remis dans un Word et supprimés d’un coup après les essais.",
      },
      {
        href: "/journal",
        libelle: "Journal",
        icone: History,
        visible: (p) => peut.journal(p.role),
        explication: "Qui a fait quoi, et quand : toutes les actions enregistrées dans le système.",
      },
    ],
  },
];

/**
 * Grande rubrique du menu qui regroupe plusieurs domaines (DG, 24/10/2026) : « Personnel » réunit
 * tout ce qui touche aux agents. Sa page montre une case par domaine, avec ce qu'on y fait.
 */
export interface Pole {
  cle: string;
  titre: string;
  icone: LucideIcon;
  description: string;
  espaces: string[];
}

export const POLES: Pole[] = [
  {
    cle: "rh",
    titre: "Personnel",
    icone: Users,
    description:
      "Tout ce qui touche aux agents du ministère : leur base et leur recensement, leur recrutement à la Fonction Publique, leurs affectations et nominations, les volontaires et communautaires, et leurs demandes (mutations comprises).",
    espaces: ["personnel", "recrutement", "affectations", "nominations", "enrolement", "demandes"],
  },
];

/** Ordre du menu, après le tableau de bord, les dossiers à traiter et les alertes. */
// « Structures et besoins » : entrée à part, après Personnel (DG, 26/10/2026)
// Contrôle avant les notes (on contrôle d'abord), Programme Trésor en dernier (DG, 14/12/2026)
export const MENU: { pole?: string; espace?: string }[] = [{ pole: "rh" }, { espace: "structures" }, { espace: "controle" }, { espace: "notes" }, { espace: "administration" }, { espace: "banque-mondiale" }];

export const poleDe = (cleEspace: string | null | undefined) => (cleEspace ? (POLES.find((p) => p.espaces.includes(cleEspace)) ?? null) : null);

/** Domaines ouverts aux comptes des écoles, inspections… : leur personnel, leurs demandes, leur école. */
const ORIGINES_STRUCTURE = ["personnel", "demandes", "structures", "controle"];

/**
 * Rubriques d'un espace que ce profil peut voir. Les droits suivent la rubrique (et son domaine
 * d'origine pour les comptes des écoles), pas l'endroit où le menu l'a rangée.
 */
/**
 * Écrans désactivés (DG, vocal du 05/12/2026) : gardés dans le code, retirés du menu pour tout le
 * monde, et refusés par le serveur. Même liste que `FONCTIONS_DESACTIVEES` (backend) ; on les voit
 * dans Administration › Fonctions désactivées. Pour en réactiver un : retirer sa ligne ici et là-bas.
 */
export const PAGES_DESACTIVEES: Record<string, string> = {
  "/ecoles/repertoire": "Répertoire officiel des écoles",
  "/ecoles/classes-du-fichier": "Classes du fichier des allocations",
  "/ecoles/noms": "Noms des écoles",
};
/** Le nom de l'écran désactivé qui contient cette page, ou null. */
export const pageDesactivee = (chemin: string) =>
  Object.entries(PAGES_DESACTIVEES).find(([h]) => chemin === h || chemin.startsWith(`${h}/`))?.[1] ?? null;

/** Rubriques que l'on peut fermer, jamais ouvrir au-delà du rôle (comme sur le serveur). */
const NON_OUVRABLES = ["/administration"];

/** Réglage du DG pour cette rubrique (son adresse sans « ?… »), s'il y en a un. */
export const niveauRubrique = (href: string, p: Profil) => p.droits?.[href.split("?")[0]];

/**
 * Rubriques visibles : les droits d'origine du rôle, puis les réglages du DG (Administration ›
 * Droits par rubrique) : masquée, ou ouverte en lecture ou en modification même hors du rôle.
 * Les comptes des écoles et inspections ne voient jamais que leur personnel et leurs demandes.
 */
export const rubriquesVisibles = (e: Espace, p: Profil) =>
  e.rubriques.filter((r) => {
    if (PAGES_DESACTIVEES[r.href.split("?")[0]]) return false;
    // Un visiteur, ou un compte vide, ne voit que ce que le DG lui ouvre
    if (p.role === "VISITEUR" || p.compteVide) {
      const n = niveauRubrique(r.href, p);
      return (n === "LECTURE" || n === "MODIFICATION") && !NON_OUVRABLES.includes(r.href);
    }
    if (p.role === "STRUCTURE" && !ORIGINES_STRUCTURE.includes(r.origine ?? e.cle)) return false;
    const n = niveauRubrique(r.href, p);
    if (n === "MASQUE") return false;
    if (n && p.role !== "STRUCTURE" && !NON_OUVRABLES.includes(r.href)) return true;
    return !r.visible || r.visible(p);
  });

/** Rubrique d'une page : celle dont l'adresse est la plus précise. */
function rubriquePage(chemin: string) {
  let meilleur: string | null = null;
  for (const e of ESPACES)
    for (const r of e.rubriques) {
      const h = r.href.split("?")[0];
      if ((chemin === h || chemin.startsWith(`${h}/`)) && (!meilleur || h.length > meilleur.length)) meilleur = h;
    }
  return meilleur;
}

/** Réglage du DG qui vaut pour une page. */
export function niveauPage(chemin: string, p: Profil) {
  if (p.role === "VISITEUR") {
    // Visiteur : une rubrique qu'on ne lui a pas ouverte est fermée
    const h = rubriquePage(chemin);
    if (!h) return undefined;
    const n = p.droits?.[h];
    return (n === "LECTURE" || n === "MODIFICATION") && !NON_OUVRABLES.includes(h) ? "LECTURE" : "MASQUE";
  }
  // Compte vide : une rubrique qu'on ne lui a pas ouverte est fermée
  if (p.compteVide) {
    const h = rubriquePage(chemin);
    if (!h) return undefined;
    // Le recensement complète et ajoute des fiches : la fiche s'ouvre, pas la liste du personnel
    if (h === "/personnel/agents" && chemin !== h && p.droits?.["/recensement"] === "MODIFICATION") return "MODIFICATION";
    const n = p.droits?.[h];
    return n === "LECTURE" || n === "MODIFICATION" ? n : "MASQUE";
  }
  const h = p.droits ? rubriquePage(chemin) : null;
  return h ? p.droits?.[h] : undefined;
}

/**
 * La page est ouverte à ce compte par le DG (lecture ou modification), même si son rôle ne l'a pas
 * d'origine : les pages en tiennent compte en plus de leur contrôle de rôle.
 */
/**
 * Page affichée, notée par la coquille pendant son rendu (avant la page) : pendant une navigation
 * dans l'application, window.location garde encore l'adresse d'avant au premier rendu de la page,
 * et un compte vide se voyait refuser une page ouverte (04/12/2026, retour depuis un bottin).
 */
let cheminAffiche: string | null = null;
export function noterCheminAffiche(chemin: string | null) {
  cheminAffiche = chemin;
}

export function accesDonne(p: Profil) {
  if (typeof window === "undefined" || !p.droits || p.role === "STRUCTURE") return false;
  const h = rubriquePage(cheminAffiche ?? window.location.pathname);
  return !!h && !NON_OUVRABLES.includes(h) && (p.droits[h] === "LECTURE" || p.droits[h] === "MODIFICATION");
}

/** Où mène la case ou l'entrée d'un domaine : sa seule page s'il n'en a qu'une, sinon sa page d'accueil. */
export function lienEspace(e: Espace, p: Profil) {
  const r = rubriquesVisibles(e, p);
  return r.length === 1 ? r[0].href : `/espace/${e.cle}`;
}

/** Le domaine où se trouvent aujourd'hui les rubriques d'un domaine d'origine (pages de détail). */
const espaceAvecOrigine = (origine: string) => ESPACES.find((e) => e.rubriques.some((r) => r.origine === origine)) ?? null;

/** Espace auquel appartient une page (le plus long préfixe d'URL l'emporte). */
export function espaceDe(chemin: string): Espace | null {
  if (chemin.startsWith("/espace/")) return ESPACES.find((e) => chemin === `/espace/${e.cle}`) ?? null;
  let meilleur: { e: Espace; long: number } | null = null;
  for (const e of ESPACES)
    for (const r of e.rubriques)
      if ((chemin === r.href || chemin.startsWith(`${r.href}/`)) && (!meilleur || r.href.length > meilleur.long)) meilleur = { e, long: r.href.length };
  // Pages de détail rattachées à un domaine
  if (!meilleur) {
    if (chemin === "/pilotage") return espaceAvecOrigine("recrutement");
    if (chemin.startsWith("/structures")) return espaceAvecOrigine("structures");
    if (chemin.startsWith("/note/")) return espaceAvecOrigine("notes");
    if (chemin.startsWith("/mutation/")) return espaceAvecOrigine("demandes");
  }
  return meilleur?.e ?? null;
}

/** Nombre de choses à faire dans un espace (somme de ses rubriques visibles). */
export function travailEspace(e: Espace, p: Profil, c: Compteurs | null) {
  if (!c) return 0;
  return rubriquesVisibles(e, p).reduce((n, r) => n + (r.compteur?.(c).n ?? 0), 0);
}

/** Pages de détail : ce qui s'affiche au bout du chemin (après la rubrique). */
const DETAILS: [RegExp, string][] = [
  [/^\/personnel\/agents\/nouveau$/, "Nouvelle fiche"],
  [/^\/personnel\/agents\/\d+$/, "Fiche de l’agent"],
  [/^\/ecoles\/\d+$/, "Fiche de l’école"],
  [/^\/structures\/\d+$/, "Fiche de la structure"],
  [/^\/mutations\/nouvelle$/, "Nouvelle demande"],
  [/^\/mutation\//, "Demande"],
  [/^\/note\//, "Note de service"],
  [/^\/enrolement\/volontaires\/ecarts$/, "Écarts avec la base du personnel"],
];

/**
 * Chemin de la page affiché en haut (fil d'Ariane) : grande rubrique (Personnel), domaine, rubrique,
 * puis la page de détail. Vide pour le tableau de bord et les dossiers à traiter.
 */
export function cheminDe(chemin: string, p: Profil): { libelle: string; href?: string }[] {
  const poleDirect = POLES.find((x) => chemin === `/espace/${x.cle}`);
  if (poleDirect) return [{ libelle: poleDirect.titre, href: `/espace/${poleDirect.cle}` }];
  const e = espaceDe(chemin);
  if (!e) return [];
  const etapes: { libelle: string; href?: string }[] = [];
  const pole = poleDe(e.cle);
  if (pole) etapes.push({ libelle: pole.titre, href: `/espace/${pole.cle}` });
  etapes.push({ libelle: e.titre, href: `/espace/${e.cle}` });
  if (chemin === `/espace/${e.cle}`) return etapes;
  // La rubrique dont l'adresse correspond le mieux à la page
  const r = rubriquesVisibles(e, p)
    .filter((x) => {
      const base = x.href.split("?")[0];
      return chemin === base || chemin.startsWith(`${base}/`);
    })
    .sort((a, b) => b.href.length - a.href.length)[0];
  // Rangée dans une autre rubrique (Recensement › Recenseurs de la mission) : celle-ci d'abord
  const parent = r?.dans ? rubriquesVisibles(e, p).find((x) => x.href === r.dans) : undefined;
  if (parent) etapes.push({ libelle: parent.libelle, href: parent.href });
  // Même nom que le domaine (« Base du personnel ») : une seule étape
  if (r && r.libelle !== e.titre) etapes.push({ libelle: r.libelle, href: r.href });
  const detail = DETAILS.find(([re]) => re.test(chemin));
  if (detail && (!r || chemin !== r.href.split("?")[0])) etapes.push({ libelle: detail[1] });
  return etapes;
}

/* ------------------------------ Menu réglé par l'administrateur ou le DG ------------------------------ */

export type { ConfigMenu } from "./menu-config";
export const MENU_MODIFIE = "dgrhas:menu-modifie";

/** Icônes proposées pour les domaines et grandes rubriques créés dans Administration › Menu. */
export const ICONES_MENU: Record<string, LucideIcon> = {
  Folder,
  Users,
  Briefcase,
  ClipboardList,
  FileText,
  BookOpen,
  Building2,
  School,
  Landmark,
  Repeat,
  Search,
  Settings,
};

// Le menu d'origine (celui du programme), gardé tel quel : chaque réglage repart de lui
for (const e of ESPACES) for (const r of e.rubriques) r.origine = e.cle;
const ESPACES_ORIGINE = new Map(ESPACES.map((e) => [e.cle, { ...e, rubriques: [...e.rubriques] }]));
const POLES_ORIGINE = new Map(POLES.map((x) => [x.cle, { ...x, espaces: [...x.espaces] }]));
const RUBRIQUES_ORIGINE = new Map(ESPACES.flatMap((e) => e.rubriques.map((r) => [idRubrique(e.cle, r.href), { ...r }] as const)));
const RUBRIQUES = new Map(ESPACES.flatMap((e) => e.rubriques.map((r) => [idRubrique(e.cle, r.href), r] as const)));

/** Le menu d'origine, sous la forme que lit le réglage (noms, places, sous-sections). */
export const ORIGINE_MENU: OrigineMenu = {
  menu: MENU.map((m) => (m.pole ? `pole:${m.pole}` : `espace:${m.espace}`)),
  poles: POLES.map((x) => ({ cle: x.cle, titre: x.titre, description: x.description, espaces: [...x.espaces] })),
  espaces: ESPACES.map((e) => ({
    cle: e.cle,
    titre: e.titre,
    description: e.description,
    rubriques: e.rubriques.map((r) => ({ id: idRubrique(e.cle, r.href), href: r.href, libelle: r.libelle, ...(r.groupe ? { groupe: r.groupe } : {}) })),
  })),
};

/** Icône d'origine de chaque domaine et grande rubrique (« espace:personnel », « pole:rh »). */
export const ICONES_ORIGINE: Record<string, LucideIcon> = Object.fromEntries([
  ...[...ESPACES_ORIGINE.values()].map((e) => [`espace:${e.cle}`, e.icone] as const),
  ...[...POLES_ORIGINE.values()].map((x) => [`pole:${x.cle}`, x.icone] as const),
]);

/** La rubrique (page) d'un identifiant : son adresse, son icône, son explication. */
export const rubriqueDe = (id: string) => RUBRIQUES_ORIGINE.get(id) ?? null;

/**
 * Applique le menu réglé (Administration › Menu), en repartant toujours du menu d'origine : noms,
 * places des rubriques, sous-sections, domaines et grandes rubriques créés. Rien ne peut se perdre.
 */
export function appliquerMenu(c: ConfigMenu | null | undefined) {
  const m = construireMenu(ORIGINE_MENU, c);
  const espaces: Espace[] = m.espaces.map((x) => {
    const o = ESPACES_ORIGINE.get(x.cle);
    const rubriques = x.rubriques.map((y) => {
      const r = RUBRIQUES.get(y.id)!;
      r.libelle = y.libelle;
      r.groupe = y.groupe;
      return r;
    });
    return o
      ? { ...o, titre: x.titre, description: x.description, rubriques }
      : { cle: x.cle, titre: x.titre, description: x.description, icone: ICONES_MENU[x.icone ?? ""] ?? Folder, rubriques };
  });
  const poles: Pole[] = m.poles.map((x) => {
    const o = POLES_ORIGINE.get(x.cle);
    return o
      ? { ...o, titre: x.titre, description: x.description, espaces: x.espaces }
      : { cle: x.cle, titre: x.titre, description: x.description, icone: ICONES_MENU[x.icone ?? ""] ?? Folder, espaces: x.espaces };
  });
  ESPACES.splice(0, ESPACES.length, ...espaces);
  POLES.splice(0, POLES.length, ...poles);
  MENU.splice(0, MENU.length, ...m.menu.map((k) => (k.startsWith("pole:") ? { pole: k.slice(5) } : { espace: k.slice(7) })));
}
