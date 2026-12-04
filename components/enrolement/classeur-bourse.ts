/**
 * Le classeur au modèle de la bourse (« Bourse Octobre 2026 Final.xlsx »), tel que le serveur le
 * donne pour l'Excel (?format=modele) : sert à l'impression et à l'aperçu à l'écran.
 */
export interface LigneListe {
  nom: string;
  cycle: string;
  departement: string;
  etablissement: string;
  vague: string;
  montant: number;
  telephone: string;
  obs: string;
}
export interface FeuilleListe {
  type: "LISTE";
  nom: string;
  entete: "CABINET" | "DGRHAS";
  titre: string;
  periode: string;
  sousTitre: string | null;
  blocs: { titre: string | null; lignes: LigneListe[] }[];
  signature: boolean;
}
export interface LigneRetrait {
  nom: string;
  cycle: string;
  departement: string;
  montant: number;
  mois: number;
  obs: string;
  date: string;
  /** La personne au registre (écran seulement). */
  volontaireId?: string | null;
  /** Écran seulement : qui l'a retiré, et comment. */
  par?: string | null;
  comment?: string | null;
}
export interface FeuilleRetraits {
  type: "RETRAITS";
  nom: string;
  titre: string;
  sousTitre: string | null;
  lignes: LigneRetrait[];
}
export interface FeuilleRecap {
  type: "RECAP";
  nom: string;
  titre: string;
  periode: string;
  departements: { nom: string; cycles: { libelle: string; effectif: number; montant: number }[] }[];
  arrete: string;
}
export interface Classeur {
  nomFichier: string;
  feuilles: (FeuilleListe | FeuilleRetraits | FeuilleRecap)[];
  signature: { titre: string; nom: string };
}

/** Les filtres d'une liste, passés tels quels au serveur (?departement=&cycle=&motif=&etat=&q=). */
export const PARAMS_FILTRE = ["departement", "cycle", "motif", "etat", "q"] as const;
