/**
 * Le parcours académique d'un agent (19/12/2026) : la série de son bac, la spécialité de sa licence ou
 * de son master. Ce ne sont PAS les spécialités d'enseignement (rubrique « Spécialité ») : rien ici ne
 * sert aux besoins des écoles ni aux quotas horaires.
 *
 * Une seule écriture par spécialité ; les autres façons de la dire sont dans le détail et se
 * retrouvent à la recherche (« systèmes et réseaux » → « Réseaux et télécommunications »).
 * Relevé le 19/12/2026 : programmes de l'Université Marien Ngouabi (umng.cg), Université Denis Sassou
 * Nguesso, ESGAE et instituts privés agréés ; séries : enseignement technique du Congo.
 * Dans l'application elle-même, pour marcher sans réseau. Une autre valeur reste possible (« Autre »).
 */
export interface Proposition {
  valeur: string;
  libelle: string;
  detail?: string;
}

/** [domaine, [spécialité, autres façons de la dire]…] */
const SUPERIEUR: [string, [string, string?][]][] = [
  ["Informatique", [
    ["Réseaux et télécommunications", "systèmes et réseaux, réseaux et systèmes, administration réseau, informatique et réseaux"],
    ["Génie logiciel", "analyse et programmation, développement d’applications"],
    ["Informatique", "génie informatique"],
    ["Informatique de gestion", "systèmes d’information de gestion"],
    ["Cybersécurité", "sécurité des systèmes d’information"],
    ["Maintenance informatique", "maintenance de systèmes"],
    ["Multimédia et web", "webmaster, techniques numériques, infographie"],
    ["Intelligence artificielle", "science des données"],
  ]],
  ["Gestion", [
    ["Comptabilité et finance", "gestion comptable et financière, finance et fiscalité"],
    ["Audit et contrôle de gestion", "comptabilité, contrôle et audit"],
    ["Banque, assurance et finance", "banque et microfinance, finance digitale"],
    ["Gestion des ressources humaines", "management des ressources humaines, GRH, MRH"],
    ["Marketing et commerce", "gestion commerciale, action commerciale, marketing digital"],
    ["Commerce international et transit", "import-export"],
    ["Logistique et transport", "transport et logistique, supply chain"],
    ["Administration des entreprises", "gestion, management, sciences de gestion"],
    ["Management des PME et entrepreneuriat", "entrepreneuriat et prospective"],
    ["Secrétariat de direction", "assistanat de direction, assistant manager"],
    ["Tourisme et hôtellerie", "administration du tourisme"],
    ["Qualité, sécurité, environnement", "QHSE, QSE"],
    ["Statistique et planification", "statistique, démographie, informatique décisionnelle"],
  ]],
  ["Économie", [
    ["Sciences économiques", "économie, macroéconomie, sans autre précision"],
    ["Économie du développement", "développement durable"],
    ["Économie internationale", "économie et finance internationales"],
    ["Économie de l’entreprise", "économie et organisation de l’entreprise"],
    ["Économie des ressources naturelles et de l’environnement", "économie de l’environnement"],
    ["Économie publique", "finances publiques, institutions publiques"],
    ["Économie monétaire et financière", "monnaie, finance, banque"],
    ["Économie quantitative", "économétrie, économie appliquée, prévision"],
    ["Économie pétrolière"],
  ]],
  ["Droit et administration", [
    ["Droit public"],
    ["Droit privé"],
    ["Droit des affaires", "droit de l’entreprise"],
    ["Études judiciaires", "magistrature, greffe"],
    ["Relations internationales", "études internationales et communautaires, diplomatie"],
    ["Administration publique", "management des administrations publiques"],
    ["Administration générale", "ENAM"],
    ["Administration de l’éducation nationale", "ENAM, administration scolaire"],
    ["Inspection du travail", "ENAM"],
    ["Budget", "ENAM"],
    ["Trésor", "ENAM"],
    ["Impôts", "ENAM, fiscalité"],
    ["Douanes", "ENAM"],
  ]],
  ["Lettres et langues", [
    ["Langue et littérature françaises", "lettres, lettres modernes, littérature, français"],
    ["Sciences du langage", "linguistique, linguistique africaine"],
    ["Anglais", "langue et civilisation anglaises, LVE"],
    ["Espagnol", "LVE"],
    ["Allemand", "LVE"],
    ["Portugais", "LVE"],
    ["Russe", "LVE"],
    ["Arabe"],
    ["Chinois"],
    ["Interprétariat et traduction"],
    ["Communication", "sciences de l’information et de la communication, publicité"],
    ["Journalisme"],
    ["Métiers du livre", "bibliothèque, archives, documentation"],
    ["Théâtre et cinéma", "études théâtrales et cinématographiques, arts"],
  ]],
  ["Sciences humaines", [
    ["Histoire"],
    ["Géographie"],
    ["Histoire-Géographie", "ENS"],
    ["Aménagement du territoire", "urbanisme, développement local"],
    ["Géomatique", "cartographie"],
    ["Philosophie", "philosophie et éducation civique"],
    ["Sociologie"],
    ["Psychologie"],
    ["Anthropologie"],
    ["Sciences de l’éducation", "psychopédagogie, éducation spécialisée, conseiller principal, inspecteur"],
    ["Travail social", "agent de développement social"],
  ]],
  ["Sciences", [
    ["Mathématiques", "mathématiques appliquées, statistiques"],
    ["Physique"],
    ["Chimie"],
    ["Physique-Chimie", "sciences physiques, ENS"],
    ["Biologie", "biologie cellulaire, biologie animale, physiologie végétale"],
    ["Sciences de la vie et de la terre", "SVT, sciences naturelles, ENS"],
    ["Géologie", "géosciences, sciences de la terre"],
    ["Sciences de l’environnement", "hydrologie, écosystèmes tropicaux"],
    ["Sciences des matériaux"],
    ["Énergies renouvelables"],
    ["Analyse et contrôle qualité", "assurance qualité, mesure scientifique"],
  ]],
  ["Ingénierie", [
    ["Génie civil", "bâtiment et travaux publics, BTP"],
    ["Architecture et urbanisme"],
    ["Génie électrique", "électrotechnique, électricité industrielle, énergétique"],
    ["Électronique", "électronique de puissance, électronique et télécommunications"],
    ["Génie mécanique", "mécanique, énergétique et ingénierie"],
    ["Maintenance industrielle", "électromécanique, génie industriel et maintenance"],
    ["Génie industriel", "procédés industriels"],
    ["Génie minier", "mines"],
    ["Génie pétrolier", "réservoir, production, pétrole"],
    ["Génie hydraulique", "hydraulique, eau"],
    ["Industries alimentaires", "agro-industrie, technologie alimentaire, contrôle qualité des aliments"],
  ]],
  ["Agriculture et forêts", [
    ["Sciences agronomiques", "agronomie, agrobusiness"],
    ["Productions végétales", "agriculture"],
    ["Productions et santé animales", "élevage, zootechnie"],
    ["Sciences et techniques forestières", "foresterie, eaux et forêts"],
    ["Développement rural", "travaux de développement rural, IDR"],
  ]],
  ["Santé", [
    ["Médecine"],
    ["Sciences infirmières", "soins infirmiers"],
    ["Santé publique", "assistance sanitaire"],
    ["Sciences biomédicales", "laboratoire"],
  ]],
  ["Sport et jeunesse", [
    ["Éducation physique et sportive", "EPS, ISEPS"],
    ["Sport", "activités physiques et sportives, physiologie de l’effort"],
    ["Jeunesse et animation", "éducation populaire"],
  ]],
];

const SPECIALITES_SUPERIEUR: Proposition[] = SUPERIEUR.flatMap(([domaine, l]) => l.map(([valeur, autres]) => ({ valeur, libelle: valeur, detail: autres ? `${domaine} · ${autres}` : domaine })));

/** Les séries du bac : général, puis technique. */
const SERIES: [string, string][] = [
  ["A4", "général · lettres et philosophie, littéraire"],
  ["C", "général · mathématiques et sciences physiques"],
  ["D", "général · mathématiques et sciences de la vie et de la terre"],
  ["A", "général · lettres et philosophie (ancienne série)"],
  ["A1", "général · littéraire (ancienne série)"],
  ["A2", "général · littéraire (ancienne série)"],
  ["A3", "général · littéraire (ancienne série)"],
  ["A5", "général · littéraire (ancienne série)"],
  ["B", "général · économique (ancienne série)"],
  ["E", "technique · génie industriel"],
  ["F1", "technique · construction mécanique"],
  ["F2", "technique · électronique"],
  ["F3", "technique · électrotechnique, électricité"],
  ["F4", "technique · génie civil, bâtiment"],
  ["F5", "technique · architecture et construction"],
  ["F6", "technique · énergie et environnement"],
  ["BG", "technique · gestion"],
  ["BG1", "technique · gestion"],
  ["G1", "technique · administration, secrétariat"],
  ["G2", "technique · comptabilité et gestion"],
  ["G3", "technique · commerce"],
  ["H1", "technique · informatique : secrétariat bureautique, gestion administrative"],
  ["H2", "technique · informatique : programmation de gestion"],
  ["H3", "technique · informatique : programmation, génie logiciel"],
  ["H4", "technique · informatique : maintenance"],
  ["H5", "technique · informatique : réseaux et télécommunications"],
  ["H6", "technique · informatique : infographie"],
  ["R1", "agricole · production végétale"],
  ["R2", "agricole"],
  ["R3", "agricole · production et santé animales"],
  ["R4", "agricole · machinisme agricole"],
  ["R5", "agricole"],
  ["R6", "agricole · génie rural"],
  ["R7", "agricole · transformation agroalimentaire"],
  ["P1", "professionnel · commercialisation et services de restauration"],
  ["P6", "professionnel"],
  ["P7", "professionnel"],
  ["P9", "professionnel · accompagnement et soins à la personne"],
];
const SERIES_BAC: Proposition[] = [...SERIES.map(([x, detail]) => ({ valeur: `Série ${x}`, libelle: `Série ${x}`, detail })), { valeur: "Bac pédagogique", libelle: "Bac pédagogique", detail: "pédagogie, enseignement" }];

/**
 * Ce que demande un diplôme : rien (CEPE, BEPC), la série (bac), une spécialité universitaire (licence,
 * master…), ou une spécialité d'enseignement (CFEEN, CAPES… : déjà dans « Spécialité »).
 */
export type FamilleDiplome = "AUCUN" | "SANS" | "BAC" | "SUPERIEUR" | "ENSEIGNEMENT";
export function familleDiplome(diplome: string | undefined): FamilleDiplome {
  const t = (diplome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  if (!t) return "AUCUN";
  if (/^(CEPE|CEP|BEPC|BEMG|SANS)\b/.test(t)) return "SANS";
  if (/(LICENCE|MASTER|MAITRISE|DOCTORAT|BTS|DUT|DEUG|\bDEA\b|DESS|INGENIEUR|BACHELOR)/.test(t)) return "SUPERIEUR";
  if (/^BAC/.test(t) || /BACHELIER/.test(t)) return "BAC";
  return "ENSEIGNEMENT";
}

/** Les propositions pour ce diplôme ; `enseignement` : la liste des spécialités d'enseignement du paquet. */
export function propositionsDiplome(diplome: string | undefined, enseignement: Proposition[] = []): Proposition[] {
  const f = familleDiplome(diplome);
  return f === "BAC" ? SERIES_BAC : f === "SUPERIEUR" ? SPECIALITES_SUPERIEUR : f === "ENSEIGNEMENT" ? enseignement : [];
}
