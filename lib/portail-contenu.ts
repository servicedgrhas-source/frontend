/**
 * Contenu officiel du site public de la DGRHAS (/portail).
 *
 * Tout ce qui vaut `null` ou une liste vide s'affiche sur le site avec la mention
 * « À compléter par la DGRHAS ». Pour publier un texte, un nom ou un chiffre fourni
 * par la DGRHAS, il suffit de le remplir ici : rien d'autre à changer.
 * Rien n'est inventé : ne mettre que des textes validés par la DGRHAS.
 */

export interface Actualite {
  /** Date de publication, AAAA-MM-JJ */
  date: string;
  type: "Communiqué" | "Note de service" | "Actualité" | "Avis";
  titre: string;
  resume: string;
  /** Texte complet (paragraphes), facultatif */
  texte?: string[];
}

export interface Chiffre {
  libelle: string;
  /** null : « à compléter » */
  valeur: string | null;
  /** Source ou date du chiffre (ex. « au 1er janvier 2026 ») */
  precision?: string;
}

export const CONTENU = {
  republique: "République du Congo",
  devise: "Unité – Travail – Progrès",
  ministere: "Ministère de l’Enseignement préscolaire, primaire, secondaire et de l’alphabétisation",
  sigleMinistere: "MEPPSA",
  direction: "Direction générale des ressources humaines et de l’administration scolaire",
  sigle: "DGRHAS",

  /** Présentation de la DGRHAS : un paragraphe par ligne. */
  presentation: [] as string[],

  /** Mot du directeur général (paragraphes) ; nom et titre exacts à fournir. */
  motDuDirecteur: {
    nom: null as string | null,
    titre: null as string | null,
    texte: [] as string[],
  },

  /** Missions de la DGRHAS, telles que fixées par les textes (une mission par ligne). */
  missions: [] as string[],

  /** Chiffres clés publiés par la DGRHAS. */
  chiffres: [
    { libelle: "Agents du ministère", valeur: null },
    { libelle: "Établissements scolaires", valeur: null },
    { libelle: "Directions départementales", valeur: null },
  ] as Chiffre[],

  /** Actualités et communiqués, du plus récent au plus ancien. */
  actualites: [] as Actualite[],

  /** Adresse et contacts de la DGRHAS (siège). */
  contact: {
    adresse: null as string | null,
    boitePostale: null as string | null,
    telephone: null as string | null,
    courriel: null as string | null,
    horaires: null as string | null,
  },

  /** Adresses des directions départementales, par nom de département (ex. « Bouenza »). */
  adressesDepartementales: {} as Record<string, { adresse?: string; telephone?: string }>,

  /**
   * Textes qui organisent le ministère et la DGRHAS (Journal officiel de la République du Congo).
   * Relevés dans les Journaux officiels et les textes transmis par le DG ; intitulés résumés.
   */
  textes: [
    { reference: "Décret n° 2017-514", objet: "Organisation du ministère (cabinet, inspection générale, directions générales, organismes sous tutelle)" },
    { reference: "Décret n° 2017-517", objet: "Organisation de la Direction générale des ressources humaines et de l’administration scolaire : directions et services" },
    { reference: "Arrêté n° 8271/MEPSA-CAB", objet: "Services et bureaux de la DGRHAS" },
    { reference: "Arrêté n° 15351 du 11 juillet 2024", objet: "Services des directions départementales (DDEPPSA)" },
  ],
};
