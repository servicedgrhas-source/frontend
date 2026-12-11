/**
 * Contenu officiel du site public de la DGRHAS (/portail).
 *
 * Ici, ce qui vient des textes officiels (décret, missions, attributions) et ne change pas.
 * La présentation, le mot du DG, les actualités et les coordonnées se saisissent dans le système
 * (Administration › Site public, DG 05/12/2026) : `ContenuPortail`, lu avec `useContenuPortail`.
 * Ce qui est vide s'affiche « À compléter par la DGRHAS ». Pas de chiffres sur le portail.
 */

export const TYPES_ACTUALITE = ["Communiqué", "Note de service", "Actualité", "Avis"] as const;

export interface Actualite {
  id: string;
  /** Date de publication, AAAA-MM-JJ */
  date: string;
  type: (typeof TYPES_ACTUALITE)[number];
  titre: string;
  resume: string;
  /** Texte complet (paragraphes) */
  texte: string[];
  /** Image de l'actualité (nom dans le stockage), facultative (DG, 09/12/2026). */
  image?: string | null;
}

/** Adresse publique de l'image d'une actualité publiée. */
export const imageActualite = (nom: string) => `${process.env.NEXT_PUBLIC_API_URL ?? "/api"}/portail/contenu/image/${encodeURIComponent(nom)}`;

/** Ce que la DGRHAS saisit dans le système (même forme que le serveur, `portail-contenu`). */
export interface ContenuPortail {
  /** Présentation de la DGRHAS par elle-même : un paragraphe par ligne. */
  presentation: string[];
  motDuDirecteur: { nom: string | null; titre: string | null; texte: string[] };
  /** Du plus récent au plus ancien. */
  actualites: Actualite[];
  contact: { adresse: string | null; boitePostale: string | null; telephone: string | null; courriel: string | null; horaires: string | null };
  /** Adresses des directions départementales, par nom de département (ex. « Bouenza »). */
  departements: { departement: string; adresse: string | null; telephone: string | null }[];
  modifieLe?: string;
  modifiePar?: string;
}

export const CONTENU_VIDE: ContenuPortail = {
  presentation: [],
  motDuDirecteur: { nom: null, titre: null, texte: [] },
  actualites: [],
  contact: { adresse: null, boitePostale: null, telephone: null, courriel: null, horaires: null },
  departements: [],
};

export const CONTENU = {
  republique: "République du Congo",
  devise: "Unité – Travail – Progrès",
  ministere: "Ministère de l’Enseignement préscolaire, primaire, secondaire et de l’alphabétisation",
  sigleMinistere: "MEPPSA",
  direction: "Direction générale des ressources humaines et de l’administration scolaire",
  sigle: "DGRHAS",
  /** Coupures voulues dans l'en-tête (DG, 02/12/2026) : « … secondaire / et de l'alphabétisation », « … humaines / et de l'administration scolaire ». */
  ministereLignes: ["Ministère de l’Enseignement préscolaire, primaire, secondaire", "et de l’alphabétisation"],
  directionLignes: ["Direction générale des ressources humaines", "et de l’administration scolaire"],

  /** Rôle de la DGRHAS, tel que l'écrit le texte (citation exacte). */
  role: {
    texte:
      "La direction générale des ressources humaines et de l’administration scolaire est l’organe technique qui assiste le ministre dans l’exercice de ses attributions en matière d’administration scolaire et de gestion des ressources humaines.",
    source: "Décret n° 2017-517 du 29 décembre 2017, article premier",
  },

  /** Missions de la DGRHAS : décret n° 2017-517, article premier, recopié mot pour mot. */
  missions: [
    "Préparer les dossiers de recrutement des personnels du ministère",
    "Gérer le fichier des personnels",
    "Assurer la gestion des carrières administratives des personnels",
    "Gérer le mouvement des personnels en fonction des demandes des directions pédagogiques et des directions techniques",
    "Assurer l’encadrement administratif des personnels du ministère avec la collaboration des directions pédagogiques et techniques",
    "Participer à l’encadrement pédagogique des personnels",
    "Gérer les relations avec les partenaires sociaux",
    "Procéder aux analyses et faire des suggestions en vue de réaliser les objectifs du ministère en matière d’administration scolaire",
    "Mener toutes études relatives à l’amélioration de la gestion administrative des personnels",
    "Assurer la formation continue des personnels",
    "Coordonner les activités des directions départementales",
  ],
  sourceMissions: "Décret n° 2017-517 du 29 décembre 2017, article premier",

  /** Composition de la DGRHAS : décret n° 2017-517, articles 3 à 13 (sigles de l'organigramme). */
  directions: [
    { sigle: "DGRHAS-SD", nom: "Secrétariat de direction" },
    { sigle: "DRSC", nom: "Direction des recrutements et du suivi des carrières" },
    { sigle: "DFC", nom: "Direction de la formation continue" },
    { sigle: "DAAF", nom: "Direction des affaires administratives et financières" },
    { sigle: "DCDD", nom: "Direction de la coordination des directions départementales" },
  ],

  /**
   * Attributions de chaque direction, par sigle de l'organigramme : décret n° 2017-517
   * (articles 4, 5, 7, 9 et 11), recopiées mot pour mot.
   */
  attributions: {
    "DGRHAS-SD": {
      article: "article 4",
      liste: [
        "Réceptionner et expédier le courrier",
        "Analyser sommairement les correspondances et autres documents administratifs",
        "Saisir et reprographier les correspondances et autres documents administratifs",
        "Et, d’une manière générale, exécuter toute autre tâche administrative qui peut lui être confiée",
      ],
    },
    DRSC: {
      article: "article 5",
      liste: [
        "Préparer les dossiers de recrutement des personnels à soumettre à la fonction publique",
        "Suivre les dossiers de recrutement des personnels",
        "Assurer les opérations de suivi des carrières des personnels",
        "Préparer et publier le mouvement des personnels du ministère",
        "Organiser le contrôle et le recensement physique réguliers des personnels",
        "Régler les contentieux des personnels",
        "Participer à la mise à jour des données statistiques pour une maîtrise des effectifs en vue d’une gestion prospective des personnels",
        "Tenir le fichier et les dossiers individuels des personnels",
      ],
    },
    DFC: {
      article: "article 7",
      liste: [
        "Promouvoir la politique de formation et de perfectionnement des personnels du ministère",
        "Suivre le déroulement de la formation et du perfectionnement des personnels",
        "Établir les attestations de mise en stage et de fin de stage des agents",
        "Proposer les plans de formation des personnels",
      ],
    },
    DAAF: {
      article: "article 9",
      liste: [
        "Assurer la gestion administrative de la direction générale",
        "Exprimer les besoins en personnels de la direction générale",
        "Gérer les relations avec les partenaires sociaux",
        "Gérer les finances et le matériel de la direction générale",
        "Gérer les archives et la documentation",
      ],
    },
    DCDD: {
      article: "article 11",
      liste: [
        "Coordonner les activités des directions départementales",
        "Suivre les activités administratives des directions départementales",
        "Analyser et synthétiser les dossiers en provenance des directions départementales ainsi que ceux qui leur sont destinés",
        "Préparer et suggérer toute étude sur le développement du système éducatif à l’échelon départemental",
        "Centraliser les besoins exprimés en matériel et en équipement des directions départementales",
      ],
    },
  } as Record<string, { article: string; liste: string[] }>,

  /**
   * Textes qui organisent le ministère et la DGRHAS (Journal officiel de la République du Congo).
   * Relevés dans les Journaux officiels et les textes transmis par le DG. Intitulés exacts pour les
   * décrets ; résumés pour les arrêtés.
   */
  textes: [
    { reference: "Décret n° 2017-514 du 29 décembre 2017", objet: "Portant organisation du ministère de l’enseignement primaire, secondaire et de l’alphabétisation" },
    { reference: "Décret n° 2017-517 du 29 décembre 2017", objet: "Portant attributions et organisation de la direction générale des ressources humaines et de l’administration scolaire (Journal officiel n° 2-2018 du 11 janvier 2018)" },
    { reference: "Arrêté n° 8271/MEPSA-CAB", objet: "Services et bureaux de la DGRHAS" },
    { reference: "Arrêté n° 15351 du 11 juillet 2024", objet: "Services des directions départementales (DDEPPSA)" },
  ],
};
