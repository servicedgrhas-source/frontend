/**
 * Critères de la base du personnel venus des « Questions et chiffres » (01/12/2026), les mêmes que
 * sur le serveur (recensement/criteres-agents.ts) : noms affichés au-dessus de la liste des agents.
 */
export const CRITERES_LISTE = ["genre", "categorie", "cycle", "lieu", "ageMin", "ageMax", "age", "matricule", "retraite", "specialite", "typePersonnel"] as const;
export type CritereListe = (typeof CRITERES_LISTE)[number];

/**
 * Types de personnel du projet de loi (DG, 04/12/2026), dans l'ordre de la loi : déduits de la fiche
 * (fonction, fonction dans la structure, grade, catégorie du registre) par le serveur
 * (recensement/types-personnel.ts). « À préciser » : rien d'écrit qui permette de le dire.
 */
export const TYPES_PERSONNEL: { valeur: string; libelle: string; court: string }[] = [
  { valeur: "ENSEIGNANT", libelle: "Personnel enseignant", court: "Enseign." },
  { valeur: "ADMINISTRATIF", libelle: "Personnel administratif et économique", court: "Admin." },
  { valeur: "CURRICULA", libelle: "Personnel de développement des curricula", court: "Curricula" },
  { valeur: "INSPECTION", libelle: "Personnel d’inspection", court: "Inspect." },
  { valeur: "ORIENTATION", libelle: "Personnel d’orientation scolaire et professionnelle", court: "Orient." },
  { valeur: "SANTE_SOCIAL", libelle: "Personnel de santé et social en milieu scolaire", court: "Santé" },
  { valeur: "TECHNIQUE", libelle: "Personnel technique", court: "Techn." },
  { valeur: "A_PRECISER", libelle: "Type à préciser", court: "À préc." },
];

export const CHOIX_CRITERES: Record<"genre" | "categorie" | "cycle" | "lieu" | "matricule" | "typePersonnel", { valeur: string; libelle: string }[]> = {
  typePersonnel: TYPES_PERSONNEL,
  genre: [
    { valeur: "M", libelle: "Hommes" },
    { valeur: "F", libelle: "Femmes" },
    { valeur: "INCONNU", libelle: "Genre pas écrit" },
  ],
  categorie: [
    { valeur: "I", libelle: "Catégorie I" },
    { valeur: "II", libelle: "Catégorie II" },
    { valeur: "III", libelle: "Catégorie III" },
    { valeur: "HORS_CATEGORIE", libelle: "Hors catégorie" },
    { valeur: "INCONNU", libelle: "Catégorie pas écrite" },
  ],
  cycle: [
    { valeur: "PRESCOLAIRE", libelle: "École du préscolaire" },
    { valeur: "PRIMAIRE", libelle: "École primaire" },
    { valeur: "COLLEGE", libelle: "Collège" },
    { valeur: "LYCEE", libelle: "Lycée" },
    { valeur: "ALPHABETISATION", libelle: "Alphabétisation" },
    { valeur: "INCONNU", libelle: "École sans cycle" },
  ],
  lieu: [
    { valeur: "ECOLE", libelle: "Dans une école" },
    { valeur: "INSPECTION", libelle: "Dans une inspection" },
    { valeur: "DDEPPSA", libelle: "À la DDEPPSA" },
    { valeur: "ADMINISTRATION", libelle: "Direction, service ou bureau" },
    { valeur: "INCONNU", libelle: "Sans structure" },
  ],
  matricule: [
    { valeur: "SANS", libelle: "Fonctionnaires et contractuels sans matricule" },
    { valeur: "AVEC", libelle: "Fonctionnaires et contractuels avec matricule" },
  ],
};

/** Le nom d'un critère choisi, tel qu'on le lit au-dessus de la liste. */
export function libelleCritere(critere: CritereListe, v: string): string {
  if (critere === "ageMin") return `${v} ans et plus`;
  if (critere === "ageMax") return `${v} ans au plus`;
  if (critere === "age") return "Date de naissance pas écrite ou impossible";
  if (critere === "specialite") return v === "INCONNU" ? "Spécialité pas écrite" : "Spécialité écrite";
  if (critere === "retraite") {
    if (v === "DEPASSE") return "Âge de la retraite dépassé";
    if (v === "INCONNU") return "Date de retraite inconnue";
    const [a, b] = v.split("-");
    return b && b !== a ? `Retraite de ${a} à ${b}` : `Retraite en ${a}`;
  }
  return CHOIX_CRITERES[critere].find((x) => x.valeur === v)?.libelle ?? v;
}
