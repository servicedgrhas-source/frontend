/**
 * Propositions du terrain pour des rubriques à écrire (18/12/2026) : la nationalité (« Congolaise »
 * d'abord) et le lieu de naissance (les lieux du Congo, dans l'écriture unique décidée le 08/12/2026,
 * copiée de backend/src/enrolement/lieux-naissance.ts). Elles sont dans l'application elle-même, pour
 * marcher sans réseau et avec une école téléchargée avant cette date. Une autre valeur reste possible.
 */
type Proposition = { valeur: string; libelle: string; detail?: string };

const NATIONALITES = [
  "Congolaise", "Congolaise (RDC)", "Camerounaise", "Gabonaise", "Centrafricaine", "Angolaise", "Tchadienne",
  "Rwandaise", "Béninoise", "Togolaise", "Sénégalaise", "Malienne", "Ivoirienne", "Française",
];

const DEPARTEMENTS = new Set([
  "Bouenza", "Brazzaville", "Cuvette", "Cuvette-Ouest", "Kouilou", "Lékoumou", "Likouala", "Niari",
  "Plateaux", "Pointe-Noire", "Pool", "Sangha",
]);

const LIEUX_DU_CONGO = [
  "Abala", "Allembé", "Bambama", "Banda", "Bétou", "Boko", "Boko-Songho", "Bouanéla", "Bouansa", "Bouenza",
  "Boundji", "Brazzaville", "Cuvette", "Cuvette-Ouest", "Divénié", "Djambala", "Dolisie", "Dongou",
  "écriture accentuée de la base s", "Enyellé", "Epana", "Épéna", "Etoumbi", "Ewo", "Gamboma",
  "Goma Tsé-Tsé", "Hidi", "Hinda", "Ignié", "Impfondo", "Inkouélé", "Kabo", "Kakamoéka", "Kayes", "Kellé",
  "Kémouami", "Kengué", "Kibangou", "Kibossi", "Kibouendé", "Kibounda", "Kimba", "Kimbédi", "Kimongo",
  "Kimongo-Poste", "Kimpambou-Kayes", "Kimvembe", "Kindamba", "Kingoué", "Kingoye", "Kinkala", "Kinkembo",
  "Kinsaka", "Kintélé", "Kolo", "Komono", "Konga", "Kouilou", "La Mat Kinkala", "Lékana", "Lékoumou",
  "Likouala", "Linzolo", "Liranga", "Loango", "Londéla-Kayes", "Loubétsi", "Loubomo", "Loudima",
  "Loudima-Gare", "Loudima-Poste", "Louingui", "Loukolela", "Loulombo", "Loumo", "Loutété", "Louvakou",
  "Mabombo", "Madingo-Kayes", "Madingou", "Madzia", "Makabana", "Makotimpoko", "Makoua", "Massembo Loubaki",
  "Matoumbou", "Mayama", "Mayéyé", "Mayoko", "Mbama", "Mbandza-Ndounga", "Mbanza Nganga", "Mbinda", "Mbomo",
  "Mbon", "Mbounou", "Mfila", "Mfouati", "Midimba", "Mindouli", "Missafou", "Mokéko", "Mont-Bélo", "Mossaka",
  "Mossendjo", "Moulandou", "Moungoundou Nord", "Moungoundou Sud", "Moussanda", "Moutamba", "Moutéla",
  "Moutélé", "Mouyondzi", "Mpouya", "Mvouti", "Ngabé", "Nganga-Lingolo", "Ngbala", "Ngo", "Ngoko", "Ngouédi",
  "Nianga", "Niari", "Nkayi", "Ntokou", "Nzambi", "Nzangui", "Nzassi", "Okouessé", "Okoyo", "Ollombo",
  "Ongogni", "Osselé", "Ouesso", "Owando", "Oyo", "Pikounda", "Plateaux", "Pointe-Noire", "Pokola", "Pool",
  "Sangha", "Sembé", "Sibiti", "Souanké", "Tchiamba-Nzassi", "Tchikapika", "Tsiaki", "Tsimba", "Vindza",
  "Yamba", "Yangui", "Yaya", "Zanaga",
];

export const PROPOSITIONS_TERRAIN: Record<string, Proposition[]> = {
  NATIONALITE: NATIONALITES.map((x, i) => ({ valeur: x, libelle: x, detail: i ? undefined : "la plupart des agents" })),
  LIEU_NAISSANCE: LIEUX_DU_CONGO.map((x) => ({ valeur: x, libelle: x, detail: DEPARTEMENTS.has(x) ? "département" : undefined })),
};
