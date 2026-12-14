/** Types et petites aides de la présence (le pointage se fait dans la fiche de l'agent : presence-agent.tsx). */

export interface ReglagesPresence {
  toleranceArrivee: number;
  toleranceDepart: number;
  retardGrave: number;
  retardsFrequents: number;
  absencesFrequentes: number;
  debutDefaut: string;
  finDefaut: string;
}
export interface Cours {
  debut: string;
  fin: string;
  libelle: string;
}
export interface AnalyseJour {
  retard: number | null;
  retardGrave: boolean;
  departAnticipe: number;
  coursManques: (Cours & { minutes: number })[];
  minutesCoursPerdues: number;
}
export const SOURCE_HORAIRE = { EDT: "emploi du temps", HORAIRE: "horaire saisi", DEFAUT: "heures par défaut" } as const;

/** 70 → « 1 h 10 », 25 → « 25 min ». */
export const duree = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}` : `${min} min`);
