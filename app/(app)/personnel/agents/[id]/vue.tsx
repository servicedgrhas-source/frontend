"use client";

import { Archive, ArrowLeft, Camera, CheckCircle2, Eye, GitMerge, Paperclip, Trash2, Upload, UserCheck, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type AgentRecense,
  type ChampFiche,
  ChoixStructure,
  conditionRemplie,
  type ConfigRecensement,
  type EtapeStatut,
  estVide,
  libelleStatut,
  MOTIFS_RETRAIT,
  obligatoire,
  peutControlerAjout,
  peutRecenser,
  piecesAttendues,
  pieceSansObjet,
  SaisiePremierePrise,
  SaisieRubrique,
  type StructureCourte,
  Taux,
  useConfigRecensement,
} from "@/components/recensement/commun";
import { PhotoProfil, PrisePhoto, envoyerPhotoAgent } from "@/components/photo";
import { ProblemesFiche } from "@/components/recensement/anomalies";
import { CarteCarriere } from "@/components/recensement/carriere";
import { CartePresence } from "@/components/presence/presence-agent";
import { CarteEvaluations } from "@/components/recensement/evaluation";
import { PosteLaisseVacant } from "@/components/structures/pourquoi-vacant";
import { ModaleDoublons } from "@/components/doublons";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, BoutonIcone, Bouton, Carte, Champ, Chargement, EnTete, Liste, Modale, Saisie, SaisieDate, Segments, Zone, useConfirmation } from "@/components/ui";
import { api, relireAffiches, useApi } from "@/lib/api";
import { cycleApresDiplome, type CycleDUnDiplome } from "@/lib/cycle-diplome";
import { dernieresPromotions } from "@/lib/dernier-arrete";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";
import { avecPremierePrise, DATE_PREMIERE_PRISE, PREMIERE_PRISE } from "@/lib/premiere-prise";
import { reprendreSaisie } from "@/lib/reprise-saisie";
import { A_LA_DISPOSITION, posteEnClair, type PosteLaisse, type PosteTenu } from "@/lib/structures";

interface Fiche {
  parcours: EtapeStatut[];
  agent: AgentRecense;
  volontaire: { id: string; statut: string; motifSortie: string | null; dateSortie: string | null; categorie: string | null; etablissement: string | null } | null;
  /** aLaDisposition : rattaché à sa DDEPPSA (ou à la DGRHAS) faute d'école connue (15/12/2026). */
  structure: { id: number; nom: string; sigle: string; aLaDisposition?: boolean } | null;
  /** Chef parti : les postes qu'il a laissés vacants (29/12/2026). */
  postesLaisses?: PosteLaisse[];
  /** Chef en poste : ceux qu'il tient. */
  postesTenus?: PosteTenu[];
  /** Type de personnel (DG, 04/12/2026), déduit de la fonction, du grade ou du registre ; source vide : à préciser. */
  typePersonnel?: { code: string; libelle: string; source: string | null };
  pieces: { id: string; type: string; nomOrigine: string; mime: string; taille: number; ligne: number | null; ajoutePar: string | null; creeLe: string }[];
  historique: { date: string; utilisateurNom: string | null; action: string; details: Record<string, unknown> | null }[];
}
interface FicheSemblable {
  id: number;
  numeroFiche: string;
  statut: string;
  nomComplet: string;
  dateNaissance: string | null;
  matricule: string | null;
  lieuService: string | null;
  volontaireId: string | null;
  ressemblance: "PROBABLE" | "POSSIBLE";
  visible: true;
}
/** Hors du périmètre du compte : le serveur dit seulement qu'une fiche semblable existe (audit du 03/12/2026). */
type MemePersonne = FicheSemblable | { visible: false; ressemblance: "PROBABLE" | "POSSIBLE" };

type LigneHistorique = Fiche["historique"][number];
/** Nom d'une rubrique écrit pour un lecteur : libellé de la fiche, sans la précision entre parenthèses. */
function nomRubrique(c: ConfigRecensement, code: string) {
  if (code === "STRUCTURE") return "école ou structure";
  if (code === "TYPE_AGENT") return "type d’agent";
  const l = c.champs.find((x) => x.code === code || x.libelle === code)?.libelle ?? code;
  const net = l.replace(/\s*\([^)]*\)\s*$/, "").trim();
  // Code resté brut (rubrique retirée depuis) : NOMBRE_ENFANTS → Nombre enfants
  return /^[A-Z0-9_]+$/.test(net) ? net.charAt(0) + net.slice(1).toLowerCase().replace(/_/g, " ") : net;
}
const liste = (c: ConfigRecensement, v: unknown) => (Array.isArray(v) ? (v as string[]).map((k) => nomRubrique(c, k)).join(", ") : "");
const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
/** Une ligne du journal racontée en français courant (DG, 12/12/2026 : l'ancien affichage montrait les codes du système). */
function raconter(c: ConfigRecensement, h: LigneHistorique): { quoi: string; precision?: string | null } {
  const d = h.details ?? {};
  const champs = liste(c, d.champs);
  const piece = (v: unknown) => (typeof v === "string" ? (c.pieces.find((p) => p.code === v)?.libelle ?? v) : "une pièce");
  const evaluation = typeof d.annee === "string" || typeof d.annee === "number" ? `l’évaluation ${d.annee}` : "une évaluation";
  switch (h.action) {
    case "RECENSEMENT_CREATION":
      return { quoi: "a créé la fiche", precision: texte(d.numero) && `Numéro ${d.numero as string}` };
    case "RECENSEMENT_MODIFICATION":
      return { quoi: champs ? `a modifié : ${champs}` : "a modifié la fiche" };
    case "RECENSEMENT_PROPOSITION":
      return {
        quoi: champs ? `a proposé de changer : ${champs}` : "a proposé des changements",
        precision: [texte(d.source) && `D’après : ${d.source as string}.`, "Ces changements n’entrent dans la fiche qu’après l’accord du contrôle."].filter(Boolean).join(" "),
      };
    case "RECENSEMENT_MODIFICATION_VALIDEE": {
      // « Valider sans X » : X est écarté, il ne figure pas dans ce qui est accepté
      const sans = Array.isArray(d.sans) ? (d.sans as string[]) : [];
      const pris = Array.isArray(d.champs) ? liste(c, (d.champs as string[]).filter((k) => !sans.includes(k))) : "";
      return {
        quoi: pris ? `a accepté les changements proposés : ${pris}` : "a accepté les changements proposés",
        precision: sans.length ? `Écarté (la fiche garde l’ancienne valeur) : ${liste(c, sans)}` : texte(d.note),
      };
    }
    case "RECENSEMENT_MODIFICATION_REJETEE":
      return { quoi: champs ? `a refusé les changements proposés : ${champs}` : "a refusé les changements proposés", precision: texte(d.note) && `Motif : ${d.note as string}` };
    case "RECENSEMENT_PIECE":
      return { quoi: `a joint la pièce « ${piece(d.piece)} »` };
    case "RECENSEMENT_PIECE_RETIREE":
      return { quoi: `a retiré la pièce « ${piece(d.piece)} »` };
    case "RECENSEMENT_SUPPRESSION":
      return { quoi: "a supprimé la fiche" };
    case "PERSONNEL_STATUT":
      return {
        quoi: `a changé le statut${texte(d.de) ? ` : ${libelleStatut(c, d.de as string)} → ${libelleStatut(c, String(d.vers))}` : texte(d.vers) ? ` : ${libelleStatut(c, d.vers as string)}` : ""}`,
        precision: [texte(d.date) && `À compter du ${dateFr(d.date as string)}`, texte(d.texte) && `Texte : ${d.texte as string}`].filter(Boolean).join(". ") || null,
      };
    case "PERSONNEL_CONTENTIEUX":
      return { quoi: "a ajouté l’agent au personnel sur décision du DG", precision: texte(d.note) };
    case "PERSONNEL_CONTENTIEUX_CONTROLE":
      return { quoi: `a donné l’avis du bureau du contrôle${texte(d.avis) ? ` (${(d.avis as string).toLowerCase()})` : ""} pour ajouter l’agent au personnel`, precision: texte(d.note) };
    case "PERSONNEL_FUSION":
      return { quoi: "a réuni cette fiche avec une autre fiche de la même personne", precision: texte(d.fusionnee) && `Fiche reprise : ${d.fusionnee as string}` };
    case "PERSONNEL_DISTINCTS":
      return { quoi: "a indiqué que cette fiche n’est pas la même personne qu’une fiche qui lui ressemble", precision: texte(d.autre) && `Autre fiche : ${d.autre as string}` };
    case "PERSONNEL_RECRUTE_FP":
      return { quoi: "a noté le recrutement à la Fonction publique", precision: texte(d.motif) };
    case "PERSONNEL_CARRIERE":
      return { quoi: `a ajouté au dossier de carrière : ${texte(d.evenement) ?? "un acte"}`, precision: texte(d.date) && `Date d’effet : ${dateFr(d.date as string)}` };
    case "PERSONNEL_CARRIERE_MODIFIE":
      return { quoi: `a corrigé dans le dossier de carrière : ${texte(d.evenement) ?? "un acte"}` };
    case "PERSONNEL_CARRIERE_ANNULE":
      return { quoi: `a retiré du dossier de carrière : ${texte(d.evenement) ?? "un acte"}`, precision: texte(d.date) && `Date d’effet : ${dateFr(d.date as string)}` };
    case "PERSONNEL_CARRIERE_ACTE":
      return { quoi: `a joint le document de l’acte : ${texte(d.evenement) ?? "acte de carrière"}` };
    case "PERSONNEL_EVALUATION":
      return { quoi: `a saisi ${evaluation}`, precision: typeof d.globale === "number" ? `Note globale : ${String(d.globale).replace(".", ",")}` : null };
    case "PERSONNEL_EVALUATION_VALIDEE":
      return { quoi: `a saisi et validé ${evaluation}`, precision: typeof d.globale === "number" ? `Note globale : ${String(d.globale).replace(".", ",")}` : null };
    case "PERSONNEL_EVALUATION_RETIREE":
      return { quoi: `a retiré ${evaluation}` };
    case "PERSONNEL_EVALUATION_ANNULEE":
      return { quoi: `a annulé ${evaluation}`, precision: texte(d.motif) && `Motif : ${d.motif as string}` };
    case "PERSONNEL_EVALUATION_AVIS_DGRHAS":
      return { quoi: `a donné l’avis de la DGRHAS sur ${evaluation}`, precision: texte(d.avis) && `Avis : ${d.avis as string}` };
    case "ECOLE_PLAGES_ENSEIGNANT":
      return { quoi: "a changé les heures de cours de l’agent dans l’emploi du temps de l’école" };
    case "ECOLE_MATIERE_ENSEIGNANT":
      return { quoi: "a changé la matière enseignée par l’agent à l’école" };
    case "RATTACHEMENT_FICHE_CREEE":
      return { quoi: "a créé la fiche à partir d’une demande (mutation ou nomination) qui ne retrouvait pas l’agent" };
    default:
      return { quoi: `a fait une opération sur la fiche (${h.action.toLowerCase().replace(/_/g, " ")})` };
  }
}
/** Une acceptation écrit aussi « fiche modifiée » à la même minute, par la même personne : une seule ligne suffit. */
function lignesHistorique(h: Fiche["historique"]) {
  return h.filter(
    (x) =>
      x.action !== "RECENSEMENT_MODIFICATION" ||
      !h.some(
        (y) =>
          y.action === "RECENSEMENT_MODIFICATION_VALIDEE" &&
          y.utilisateurNom === x.utilisateurNom &&
          Math.abs(new Date(y.date).getTime() - new Date(x.date).getTime()) < 120_000,
      ),
  );
}
const dateFr = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
/** Contrôles fixes du serveur (pas dans les règles de cohérence réglables). */
const REGLES_FIXES: Record<string, string> = {
  "REGLE:INTEGRATION_PAR_ARRETE": "Fonctionnaire entré par une note de service : son texte d’intégration est un arrêté ou un décret",
};
/** Cases par ligne d'une section (classes écrites en entier pour Tailwind). */
const GRILLES: Record<number, string> = {
  1: "grid gap-4",
  2: "grid gap-4 sm:grid-cols-2",
  3: "grid gap-4 sm:grid-cols-2 xl:grid-cols-3",
  4: "grid gap-4 sm:grid-cols-2 xl:grid-cols-4",
  5: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5",
  6: "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6",
};

/** Fiche de renseignements d'un agent : saisie, pièces justificatives et historique. */
export function VueFiche() {
  const { id } = useParams<{ id: string }>();
  const nouveau = id === "nouveau";
  const fiche = useApi<Fiche>(nouveau ? null : `/recensement/agents/${id}`);
  const config = useConfigRecensement();
  const structures = useApi<StructureCourte[]>("/recensement/structures");
  const { profil } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  // « Enregistrer et fiche suivante » : nouveau formulaire vide, avec la fiche enregistrée rappelée
  const precedente = params.get("cree");
  // Ajout depuis la page Recensement : agent absent de la base, qui part au contrôle puis au DG
  const ajout = nouveau && params.get("recensement") === "1";
  // Fiche complétée depuis la page Recensement : ses modifications partent au contrôle
  const viaRecensement = !nouveau && params.get("recensement") === "1";

  const c = config.donnees?.configuration;
  if (!peutRecenser(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS, aux DDEPPSA et aux chefs d’établissement.</Alerte>;
  // Réseau coupé pendant une relecture : la fiche ouverte, et ce qu'on y a tapé, restent à l'écran
  if (fiche.erreur && String(fiche.donnees?.agent.id) !== id) return <Alerte>{fiche.erreur}</Alerte>;
  if (!c || !structures.donnees || (!nouveau && !fiche.donnees)) return <Chargement />;
  return (
    <Formulaire
      c={c}
      cyclesDiplomes={config.donnees?.cyclesDiplomes}
      precedente={nouveau ? precedente : null}
      ajout={ajout}
      viaRecensement={viaRecensement}
      nomPropose={nouveau ? (params.get("nom") ?? "") : ""}
      structurePropose={nouveau ? (params.get("structure") ?? "") : ""}
      corriger={nouveau ? null : params.get("corriger")}
      // (la fiche relue après un enregistrement ne recommence pas l'écran : ce qui est tapé entre-temps reste)
      key={nouveau ? `nouveau-${params.get("t") ?? ""}` : `fiche-${fiche.donnees!.agent.id}`}
      fiche={nouveau ? null : fiche.donnees}
      structures={structures.donnees}
      recharger={fiche.relire}
      nonRelue={!!fiche.erreur}
      apresCreation={(a, suivant) =>
        suivant
          ? router.replace(`/personnel/agents/nouveau?t=${Date.now()}&cree=${encodeURIComponent(`${a.nomComplet} (${a.numeroFiche})`)}`)
          : router.replace(`/personnel/agents/${a.id}`)
      }
      apresSuppression={() => router.push(ajout ? "/recensement" : "/personnel/agents")}
    />
  );
}

function Formulaire({
  c,
  cyclesDiplomes,
  precedente,
  ajout = false,
  viaRecensement = false,
  nomPropose = "",
  structurePropose = "",
  corriger = null,
  fiche,
  structures,
  recharger,
  nonRelue,
  apresCreation,
  apresSuppression,
}: {
  c: ConfigRecensement;
  /** Le cycle de chaque diplôme (table de la DGRHAS) : il suit le diplôme choisi dans la fiche. */
  cyclesDiplomes?: CycleDUnDiplome[];
  precedente?: string | null;
  ajout?: boolean;
  /** Ouverte depuis le Recensement : les modifications partent au contrôle (DG, 30/10/2026). */
  viaRecensement?: boolean;
  nomPropose?: string;
  /** Nouvelle fiche ouverte depuis une structure (Structures administratives › « Enregistrer un agent ici »). */
  structurePropose?: string;
  /** Ouverte depuis « Corriger » (Base du personnel › anomalies) : le problème à corriger. */
  corriger?: string | null;
  fiche: Fiche | null;
  structures: StructureCourte[];
  recharger: () => Promise<void>;
  /** La dernière relecture a échoué (réseau coupé) : la fiche affichée est la précédente. */
  nonRelue: boolean;
  apresCreation: (a: AgentRecense, suivant: boolean) => void;
  apresSuppression: () => void;
}) {
  const { profil, refs } = useSession();
  const router = useRouter();
  const a = fiche?.agent ?? null;
  const statuts = c.statuts.filter((s) => s.actif || s.code === a?.statut);
  const [statut, setStatut] = useState(a?.statut ?? statuts[0]?.code ?? "");
  const [structureId, setStructureId] = useState<string>(String(a?.structureId ?? (profil.role === "STRUCTURE" ? (profil.structureId ?? "") : structurePropose)));
  const [d, setD] = useState<Record<string, unknown>>(() => ({ ...(a?.donnees ?? (nomPropose.trim() ? { NOMS_PRENOMS: nomPropose.trim() } : {})) }));
  const [verifier, setVerifier] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [doublon, setDoublon] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [horsBase, setHorsBase] = useState(ajout);
  // Actes de naissance choisis avant l'enregistrement de la fiche (par n° de ligne d'enfant) : envoyés juste après
  const [actesEnAttente, setActesEnAttente] = useState<Record<number, File>>({});
  const [confirmation, demander] = useConfirmation();
  const central = !["DDEPPSA", "STRUCTURE"].includes(profil.role);
  // Fiche relue (enregistrée, ou modifiée par quelqu'un d'autre) : ce qui a été changé à l'écran depuis
  // l'envoi reste dans sa case, le reste prend la valeur du serveur (23/12/2026)
  const [lue, setLue] = useState(a);
  const [envoye, setEnvoye] = useState<{ sur: string; statut: string; structureId: string; d: Record<string, unknown> } | null>(null);
  if (a && lue && a.modifieLe !== lue.modifieLe) {
    const avant = envoye?.sur === lue.modifieLe ? envoye : { statut: lue.statut, structureId: String(lue.structureId ?? ""), d: lue.donnees };
    setLue(a);
    setEnvoye(null);
    setD(reprendreSaisie(d, avant.d, a.donnees));
    if (statut === avant.statut) setStatut(a.statut);
    if (structureId === avant.structureId) setStructureId(String(a.structureId ?? ""));
    setVerifier(false);
  }
  // Problèmes, carrière, « Même personne ? », évaluations : relus quand la fiche a changé
  const version = useRef(a?.modifieLe);
  useEffect(() => {
    if (!a || version.current === a.modifieLe) return;
    version.current = a.modifieLe;
    relireAffiches(`/recensement/agents/${a.id}/`);
    relireAffiches(`/evaluations/agents/${a.id}`);
  }, [a]);
  /** « Fiche enregistrée à 08 h 52 » : reste écrit à côté du bouton jusqu'à l'enregistrement suivant. */
  const [enregistree, setEnregistree] = useState<string | null>(null);
  const modifie = !a || statut !== a.statut || structureId !== String(a.structureId ?? "") || JSON.stringify(d) !== JSON.stringify(a.donnees);

  // Un chef que l'on déplace, que l'on met à la disposition, à la retraite, ou décédé : le poste qu'il
  // laisse est dit avant d'enregistrer (29/12/2026)
  const postesTenus = fiche?.postesTenus ?? [];
  const devient = (code: string, ...valeurs: string[]) => !!a && d[code] !== a.donnees[code] && valeurs.includes(String(d[code] ?? ""));
  const quitteTout = devient("POSITION", "RETRAITE", "DECEDE") || devient("STATUT_ACTIVITE", A_LA_DISPOSITION);
  const deplace = !!a && !!structureId && structureId !== String(a.structureId ?? "");
  const quittes = useApi<{ postes: string[] }>(a && deplace && !quitteTout && postesTenus.length ? `/recensement/agents/${a.id}/postes-quittes?vers=${structureId}` : null);
  const devientVacant = quitteTout ? postesTenus.map((p) => p.poste) : deplace && postesTenus.length ? quittes.donnees?.postes : undefined;

  const champs = c.champs.filter((x) => x.actif);
  // Le lieu de service EST la structure choisie (29/11/2026) : il n'est écrit à la main que sans structure
  const structureChoisie = structures.find((s) => String(s.id) === structureId) ?? null;
  const lieuDeStructure = structureChoisie ? (structureChoisie.type === "DDEPPSA" ? structureChoisie.sigle?.trim() || structureChoisie.nom : structureChoisie.nom) : null;
  // Agent d'une direction départementale, d'un service départemental, d'une inspection ou d'une école
  // (structure d'un département) : ni « Direction générale » ni « Direction centrale » (DG, 09/12/2026)
  const horsCentrale = !!structureChoisie && structureChoisie.departementId != null;
  // Administration centrale : la direction générale et la direction centrale se lisent dans
  // l'organigramme, au-dessus de la structure choisie ; elles ne s'écrivent plus à la main (DG, 11/12/2026)
  const chaine: StructureCourte[] = [];
  for (let s: StructureCourte | null | undefined = structureChoisie, n = 0; s && n < 12; s = s.parentId ? structures.find((x) => x.id === s!.parentId) : undefined, n++) chaine.push(s);
  const nomDans = (...types: string[]) => chaine.find((s) => types.includes(s.type))?.nom ?? "";
  // Ce que la structure choisie impose (DG, 12/12/2026) : l'inspection de l'école (plus de saisie,
  // plus de contradiction) ; dans l'administration centrale, directions, service et bureau
  const inspectionDeStructure = nomDans("INSPECTION");
  const directions: Record<string, string> | null = !structureChoisie
    ? null
    : horsCentrale
      ? inspectionDeStructure
        ? { INSPECTION: inspectionDeStructure }
        : {}
      : {
          DIRECTION_GENERALE: nomDans("DIRECTION_GENERALE", "INSPECTION_GENERALE", "DGRHAS", "ORGANISME_TUTELLE"),
          DIRECTION_CENTRALE: nomDans("DIRECTION_CENTRALE", "DIRECTION_DGRHAS"),
          SERVICE: nomDans("SERVICE", "SERVICE_DGRHAS"),
          BUREAU: nomDans("BUREAU", "BUREAU_DGRHAS"),
        };
  /** Rubriques sans objet pour la structure choisie : directions, service et bureau hors de la centrale ; inspection dans la centrale. */
  const sansObjet = (code: string) =>
    !!structureChoisie && (horsCentrale ? ["DIRECTION_GENERALE", "DIRECTION_CENTRALE", "SERVICE", "BUREAU"].includes(code) : code === "INSPECTION");
  const AUCUN: Record<string, string> = {
    DIRECTION_GENERALE: "d’aucune direction générale",
    DIRECTION_CENTRALE: "d’aucune direction centrale",
    SERVICE: "d’aucun service",
    BUREAU: "d’aucun bureau",
    INSPECTION: "d’aucune inspection",
  };
  const allerAuRattachement = () => document.getElementById("carte-rattachement")?.scrollIntoView({ behavior: "smooth", block: "center" });
  /** Ce qui explique, sous une rubrique figée, d'où vient sa valeur et où la changer. */
  const noteRattachement = (quoi: string) => (
    <>
      {quoi} : pour le changer, changez la structure en haut de la fiche, dans « Type d’agent et rattachement ».{" "}
      <button type="button" className="font-medium text-marque-700 hover:underline" onClick={allerAuRattachement}>
        Y aller
      </button>
    </>
  );
  const manquants = champs.filter((ch) => obligatoire(ch, statut, d) && estVide(nettoyer(ch, d[ch.code])));

  /** Envoie les actes choisis avant l'enregistrement ; rend le nombre d'envois manqués. */
  async function envoyerActes(id: number) {
    let echecs = 0;
    for (const [ligne, f] of Object.entries(actesEnAttente)) {
      const fd = new FormData();
      fd.append("type", "ACTE_NAISSANCE_ENFANT");
      fd.append("ligne", ligne);
      fd.append("fichier", f);
      try {
        await api.post(`/recensement/agents/${id}/pieces`, fd);
      } catch {
        echecs++;
      }
    }
    setActesEnAttente({});
    return echecs;
  }

  async function enregistrer(suivant = false, forcer = false) {
    setErreur(null);
    setEnregistree(null);
    setVerifier(true);
    if (estVide(nettoyer(champs.find((x) => x.code === "NOMS_PRENOMS")!, d.NOMS_PRENOMS))) {
      setErreur("Écrivez au moins les noms et prénoms de l’agent.");
      return;
    }
    setEnvoi(true);
    try {
      const donnees = Object.fromEntries(champs.map((ch) => [ch.code, nettoyer(ch, d[ch.code]) ?? null]));
      // Directions de l'administration centrale : celles de l'organigramme, au-dessus de la structure
      if (directions) for (const k of Object.keys(directions)) if (k in donnees) donnees[k] = directions[k] || null;
      for (const k of Object.keys(donnees)) if (sansObjet(k)) donnees[k] = null;
      const corps = { statut, structureId: structureId ? Number(structureId) : null, donnees, forcer, ...(a ? { recensement: viaRecensement } : { contentieux: horsBase }) };
      if (a) {
        setEnvoye({ sur: a.modifieLe, statut, structureId, d });
        await api.put(`/recensement/agents/${a.id}`, corps);
        const echecs = await envoyerActes(a.id);
        const suite = viaRecensement && !a.contentieux ? " Les modifications partent au bureau du contrôle." : "";
        setEnregistree(`Fiche enregistrée à ${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ")}.${suite}`);
        // Déjà en train de taper dans une autre case : pas de fenêtre qui prendrait le clavier, le message est à côté du bouton
        if (!document.activeElement?.matches("input, textarea, select")) setMessage(`Fiche enregistrée.${suite}`);
        if (echecs) setErreur(`Fiche enregistrée, mais ${echecs} acte(s) de naissance n’ont pas pu être envoyés : déposez-les de nouveau sur la ligne de l’enfant.`);
        setDoublon(null);
        await recharger();
      } else {
        const cree = await api.post<AgentRecense>("/recensement/agents", corps);
        // Un acte non envoyé : on reste sur la fiche créée, où il apparaît à déposer
        const echecs = await envoyerActes(cree.id);
        apresCreation(cree, suivant && !echecs);
      }
    } catch (x) {
      setEnvoye(null);
      const m = (x as Error).message;
      if (m.startsWith("Déjà recensé")) setDoublon(m);
      else setErreur(m);
    } finally {
      setEnvoi(false);
    }
  }

  // Écoles, inspections, DDEPPSA, mais aussi directions et services (le personnel administratif)
  const structuresProposees = structures.filter((s) => profil.role === "STRUCTURE" || s.type !== "MINISTERE" || String(s.id) === structureId);

  return (
    <div className="space-y-6 pb-24">
      <div>
        <Link href={ajout || viaRecensement || a?.contentieux ? "/recensement" : "/personnel/agents"} className="inline-flex items-center gap-1 text-xs font-medium text-marque-700 hover:underline">
          <ArrowLeft className="size-3.5" /> {ajout || viaRecensement || a?.contentieux ? "Recensement" : "Base du personnel"}
        </Link>
      </div>
      {/* Photo de profil (la photo d'identité déposée), à côté du nom ; 12/12/2026 */}
      <div className="flex items-start gap-5">
        {a && fiche && (
          <PhotoProfil
            agentId={a.id}
            pieceId={fiche.pieces.find((p) => p.type === "PHOTO" && /^image\//.test(p.mime))?.id ?? null}
            modifiable={profil.role !== "VISITEUR"}
            apres={recharger}
          />
        )}
        <div className="min-w-0 flex-1 self-center">
          <EnTete
            titre={a ? a.nomComplet : "Nouvelle fiche de renseignements"}
            sousTitre={
              a
                ? `Fiche ${a.numeroFiche}, créée le ${new Date(a.creeLe).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(" ", " à ")} · ${libelleStatut(c, a.statut)} · saisie par ${a.creePar ?? "—"}${a.source === "IMPORT" ? " (import Excel)" : ""}, modifiée par ${a.modifiePar ?? "—"}`
                : "Les rubriques marquées * sont obligatoires pour ce type d’agent. Vous pouvez enregistrer une fiche incomplète : ce qui manque reste signalé jusqu’à ce qu’il soit fourni."
            }
            actions={
              a && (
                <div className="flex items-center gap-3">
                  {/* Agent ajouté au recensement : il compte tout de suite (17/12/2026) ; seul un rejet bloque */}
                  {a.contentieux?.etat !== "REJETE" ? (
                    <Link href={`/demandes/nouvelle?agent=${a.id}`} className="text-[13px] font-medium text-marque-700 hover:underline">
                      Déposer une demande de prestation
                    </Link>
                  ) : (
                    <span className="text-[12px] text-zinc-400" title="Le DG a rejeté cette fiche au recensement.">
                      Rejeté par le DG : pas de demande
                    </span>
                  )}
                  <Taux taux={a.taux} complet={a.complet} />
                </div>
              )
            }
          />
        </div>
      </div>
      {a && fiche?.typePersonnel && (
        <p className="-mt-3 text-[12px] text-zinc-500">
          Type de personnel : <strong className="text-encre">{fiche.typePersonnel.libelle}</strong>
          {fiche.typePersonnel.source ? `, d’après ${fiche.typePersonnel.source}` : " : remplissez « Profession (métier) » et le type se mettra tout seul"}.
        </p>
      )}
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {precedente && <Alerte ton="vert">Fiche de {precedente} enregistrée. Saisissez l’agent suivant.</Alerte>}
      {a?.retrait && (
        <Alerte ton="jaune">
          <strong>Cette fiche est dans la base des retraits</strong> ({MOTIFS_RETRAIT[a.retrait.motif] ?? a.retrait.motif}) : elle ne compte plus dans les effectifs.{" "}
          <Link href="/personnel/retraits" className="font-medium underline">
            Base des retraits
          </Link>
        </Alerte>
      )}
      {viaRecensement && a && !a.contentieux && (
        <Alerte ton="bleu">
          <strong>Complément au recensement.</strong> Ce que vous changez est appliqué tout de suite et part au <strong>bureau du contrôle</strong>, avec l’ancienne et la nouvelle
          valeur : il valide, ou rejette et la fiche reprend ses anciennes valeurs.
        </Alerte>
      )}
      {ajout && (
        <Alerte ton="bleu">
          <strong>Ajout d’un agent absent de la base.</strong> Remplissez ce que vous savez, puis enregistrez : la fiche part au <strong>bureau du contrôle</strong>, puis au{" "}
          <strong>DG</strong>, qui l’accepte dans la base ou la rejette. Si le système vous dit qu’un agent semblable existe déjà, ouvrez sa fiche pour la compléter au lieu d’en créer une
          deuxième.
        </Alerte>
      )}

      {/* Agent ajouté au recensement : contrôle puis décision du DG, avant tout le reste */}
      {a?.contentieux && fiche && (
        <div id="bloc-contentieux" className="scroll-mt-24 transition-shadow">
          <Contentieux fiche={fiche} recharger={recharger} />
        </div>
      )}
      {/* Les problèmes de la fiche, chacun avec « Corriger » qui mène à l'endroit où il se règle */}
      {a && <ProblemesFiche c={c} agent={a} corriger={corriger} />}
      {a && !a.complet && (
        <Alerte ton="jaune">
          <strong>À compléter :</strong>{" "}
          {[
            ...(a.manques.champs ?? []).map((k) => c.champs.find((x) => x.code === k)?.libelle ?? k),
            ...(a.manques.pieces ?? []).map((p) => `${c.pieces.find((x) => x.code === p.code)?.libelle ?? p.code}${p.manque > 1 ? ` (${p.manque})` : ""} — pièce`),
          ].join(" · ")}
          {/* C'est ici qu'on se demande « pourquoi est-ce obligatoire ? » : le chemin vers la règle */}
          {peut.modifierConfiguration(profil.role) && (
            <Link href="/personnel/configuration" className="ml-2 font-medium whitespace-nowrap underline underline-offset-2">
              Modifier ce qui est obligatoire
            </Link>
          )}
        </Alerte>
      )}
      {a && !!a.manques.aVerifier?.length && (
        <Alerte ton="bleu">
          <strong>À vérifier :</strong>{" "}
          {a.manques.aVerifier
            .map((k) =>
              k.startsWith("REGLE:")
                ? (c.regles.find((r) => `REGLE:${r.code}` === k)?.libelle ?? REGLES_FIXES[k] ?? k)
                : `« ${c.champs.find((x) => x.code === k)?.libelle ?? k} » : valeur hors liste`,
            )
            .join(" · ")}
        </Alerte>
      )}


      {a && fiche?.volontaire && (
        <Alerte ton="bleu">
          <strong>Volontaire du registre de l’enrôlement</strong> ({fiche.volontaire.statut === "EN_POSTE" ? "en poste, payé en bourse" : `sorti du registre${fiche.volontaire.dateSortie ? ` le ${fiche.volontaire.dateSortie.split("-").reverse().join("/")}` : ""}`}). Le département, l’établissement, la note et le téléphone suivent le registre tant que vous ne les corrigez pas ici.{" "}
          <Link href="/enrolement/volontaires" className="font-semibold underline">
            Voir le registre
          </Link>
        </Alerte>
      )}
      {/* Volontaire ou communautaire du personnel que les bourses ne paient pas (DG, 13/11/2026) */}
      {a && fiche && !fiche.volontaire && (a.statut === "VOLONTAIRE" || a.statut === "COMMUNAUTAIRE") && ["CHEF_SERVICE", "DIRECTEUR", "DG"].includes(profil.role) && (
        <Alerte ton="jaune">
          <strong>{a.statut === "COMMUNAUTAIRE" ? "Communautaire" : "Volontaire"} dans la base du personnel, pas pris en charge dans les bourses</strong> (il n’est sur aucune
          des deux listes payées).{" "}
          <Link href={`/enrolement/volontaires?prendre=${a.id}&population=${a.statut}`} className="font-semibold underline">
            Prendre en charge dans la bourse
          </Link>{" "}
          : la fiche du registre s’ouvre déjà remplie, avec sa situation ; il reste à vérifier le cycle et le premier mois payé.
        </Alerte>
      )}
      <div id="carte-rattachement" className="scroll-mt-24">
      <Carte titre="Type d’agent et rattachement">
        <div className="space-y-4">
          <Segments valeur={statut} changer={setStatut} options={statuts.map((s) => ({ valeur: s.code, libelle: s.libelle }))} />
          {a && statut !== a.statut && (
            <p className="text-[12px] text-or-700">
              Le statut passera de « {libelleStatut(c, a.statut)} » à « {libelleStatut(c, statut)} » à l’enregistrement. Pour une intégration (texte de la FP), préférez « Changer de statut » plus bas : la date et le texte
              y sont gardés.
            </p>
          )}
          <div className="max-w-2xl">
            <div className="mb-1.5 text-xs font-medium text-zinc-500">Établissement ou structure de rattachement</div>
            <ChoixStructure
              structures={structuresProposees}
              valeur={structureId}
              changer={setStructureId}
              desactive={profil.role === "STRUCTURE" && structuresProposees.length <= 1}
              vide={profil.role === "STRUCTURE" ? null : "Aucune"}
            />
            {a && !structureId && String(d.LIEU_SERVICE ?? "").trim() && (
              <p className="mt-1.5 rounded-lg bg-or-100 px-2.5 py-1.5 text-[12px] text-or-700">
                Lieu de service écrit : « {String(d.LIEU_SERVICE)} », mais l’agent n’est rattaché à aucune structure : la page de l’école ne le compte pas. Choisissez son
                établissement ci-dessus (ou voir Personnel › Lieu de service).
              </p>
            )}
            {/* Sans poste, il attend une affectation (28/12/2026) ; ou son école n'est pas connue (15/12/2026) */}
            {d.STATUT_ACTIVITE === A_LA_DISPOSITION ? (
              <p className="mt-1.5 rounded-lg bg-or-100 px-2.5 py-1.5 text-[12px] text-or-700">
                {structureChoisie && ["DDEPPSA", "DGRHAS"].includes(structureChoisie.type)
                  ? `À la disposition de la ${structureChoisie.sigle || structureChoisie.nom} : l’agent n’a plus de poste et attend une affectation. Quand il en a une, choisissez sa structure ci-dessus.`
                  : structureChoisie && structureId !== String(a?.structureId ?? "")
                    ? "L’agent a de nouveau un poste : « À la disposition » s’enlève de sa fiche quand vous enregistrez."
                    : "Son statut d’activité dit « À la disposition » : choisissez ci-dessus la DGRHAS ou la DDEPPSA où il attend une affectation."}
              </p>
            ) : (
              fiche?.structure?.aLaDisposition &&
              structureId === String(fiche.structure.id) && (
                <p className="mt-1.5 rounded-lg bg-or-100 px-2.5 py-1.5 text-[12px] text-or-700">
                  À la disposition de la {fiche.structure.sigle || fiche.structure.nom} : son école n’est pas connue. Dès qu’elle l’est, choisissez-la ci-dessus.
                </p>
              )
            )}
            {fiche?.postesLaisses?.map((p) => (
              <p key={p.id} className="mt-1.5 rounded-lg bg-or-100 px-2.5 py-1.5 text-[12px] text-or-700">
                Poste laissé vacant le {new Date(p.le).toLocaleDateString("fr-FR")} : {posteEnClair(p)}. Si c’est une erreur, remettez-le là-bas avec cette fonction : le poste lui revient.
              </p>
            ))}
            {a?.lieuEcrit && structureId === String(a.structureId ?? "") && (
              <p className="mt-1.5 rounded-lg bg-or-100 px-2.5 py-1.5 text-[12px] text-or-700">
                Un autre lieu a été écrit pour cet agent : « {a.lieuEcrit} ». Si c’est là qu’il travaille, choisissez cette structure ci-dessus ; sinon, rien à faire (à trancher aussi dans
                Personnel › Lieu de service).
              </p>
            )}
            <p className="mt-1 text-[11px] text-zinc-400">
              {profil.role === "STRUCTURE"
                ? "Les agents que vous recensez sont rattachés à votre établissement."
                : "Choisie dans l’organigramme : c’est le lieu de service de l’agent (l’inspection, le département et la localité de la fiche en sont repris). Si l’école n’y est pas encore, laissez vide et écrivez le lieu de service plus bas."}
            </p>
          </div>
          {!a && central && (
            <label className="flex items-start gap-2 text-[13px]">
              <input type="checkbox" className="mt-0.5 size-4 accent-marque-600" checked={horsBase} onChange={(e) => setHorsBase(e.target.checked)} />
              <span>
                Agent rencontré au recensement mais <strong>absent de la base</strong> : il compte tout de suite ; le bureau du contrôle vérifie ensuite sa fiche, et seul un rejet du DG le retire.
              </span>
            </label>
          )}
          {!a && !central && c.contentieuxHorsBase !== false && (
            <p className="text-[12px] text-zinc-500">Un agent que vous ajoutez ici compte tout de suite ; le bureau du contrôle vérifie ensuite sa fiche, et seul un rejet du DG le retire.</p>
          )}
        </div>
      </Carte>
      </div>

      {c.sections.map((sec) => {
        // Une rubrique sous condition n'apparaît que si elle sert (le conjoint : marié), ou si elle est déjà remplie
        const liste = champs.filter((ch) => ch.section === sec.code && !sansObjet(ch.code) && (conditionRemplie(ch.si, d) || !estVide(d[ch.code])));
        if (!liste.length) return null;
        return (
          <Carte key={sec.code} titre={sec.libelle}>
            <div className={GRILLES[sec.colonnes ?? 3] ?? GRILLES[3]}>
              {liste.map((ch) => {
                const requis = obligatoire(ch, statut, d);
                // La question et sa date ensemble (30/12/2026) ; ni volontaire, ni communautaire
                if (ch.code === PREMIERE_PRISE)
                  return avecPremierePrise(statut) ? (
                    <SaisiePremierePrise
                      key={ch.code}
                      question={ch}
                      date={champs.find((x) => x.code === DATE_PREMIERE_PRISE)}
                      statut={statut}
                      donnees={d}
                      avant={a?.donnees}
                      pasRecruteAvant={!!fiche?.parcours.some((x) => ["VOLONTAIRE", "COMMUNAUTAIRE"].includes(x.statut))}
                      requis={requis}
                      manquant={verifier && requis && !d[PREMIERE_PRISE]}
                      changer={(v) => setD((x) => ({ ...x, ...v }))}
                    />
                  ) : null;
                if (ch.code === DATE_PREMIERE_PRISE && liste.some((x) => x.code === PREMIERE_PRISE)) return null;
                return (
                  <SaisieRubrique
                    key={ch.code}
                    ch={
                      // Administration centrale (DG, 12/12/2026) : aucune DDEPPSA ne gère l'agent ; la rubrique dit où il travaille
                      ch.code === "DEPARTEMENT" && structureChoisie && !horsCentrale
                        ? { ...ch, aide: "Administration centrale : l’agent n’est géré par aucune DDEPPSA et n’est compté dans aucun département. Indiquez seulement où il travaille : Brazzaville, sauf s’il est en poste à l’intérieur du pays." }
                        : ch
                    }
                    valeur={ch.code === "LIEU_SERVICE" && lieuDeStructure ? lieuDeStructure : directions && ch.code in directions ? directions[ch.code] : d[ch.code]}
                    fige={
                      ch.code === "LIEU_SERVICE" && lieuDeStructure
                        ? noteRattachement("Le lieu de service est la structure de rattachement de l’agent, choisie dans l’organigramme")
                        : directions && ch.code in directions
                          ? noteRattachement(
                              directions[ch.code] === structureChoisie!.nom
                                ? "C’est la structure de rattachement elle-même"
                                : directions[ch.code]
                                ? `Lue dans l’organigramme, au-dessus de « ${structureChoisie!.nom} »`
                                : ch.code === "BUREAU" && ["SERVICE", "SERVICE_DGRHAS"].includes(structureChoisie!.type)
                                  ? "Rattaché au service lui-même : pas de bureau (un chef de service n’en a pas)"
                                  : `« ${structureChoisie!.nom} » ne dépend ${AUCUN[ch.code] ?? "de rien"}`,
                            )
                          : undefined
                    }
                    changer={(v) => {
                      // Une ligne d'enfant supprimée décale les suivantes : les actes choisis sont à rechoisir
                      if (ch.code === "ENFANTS" && (Array.isArray(v) ? v.length : 0) < (Array.isArray(d.ENFANTS) ? d.ENFANTS.length : 0)) setActesEnAttente({});
                      setD((x) => ({
                        ...x,
                        [ch.code]: v,
                        // Le cycle du diplôme suit le diplôme choisi ; revenu à celui de la fiche, le sien (28/12/2026)
                        ...(ch.code === "DIPLOME_PRO" && champs.some((y) => y.code === "CYCLE_DIPLOME")
                          ? { CYCLE_DIPLOME: (v === a?.donnees.DIPLOME_PRO && a?.donnees.CYCLE_DIPLOME) || cycleApresDiplome(cyclesDiplomes, String(x.DIPLOME_PRO ?? ""), String(v ?? ""), String(x.CYCLE_DIPLOME ?? "")) }
                          : {}),
                      }));
                    }}
                    requis={requis}
                    manquant={verifier && requis && estVide(nettoyer(ch, d[ch.code]))}
                    departementId={refs.departements.find((x) => x.code === d.DEPARTEMENT)?.id ?? null}
                    extraLigne={
                      ch.code === "ENFANTS" && c.pieces.some((p) => p.code === "ACTE_NAISSANCE_ENFANT" && p.actif)
                        ? (i) => (
                            <ActeEnfant
                              fiche={fiche}
                              ligne={i + 1}
                              differe={!a || modifie}
                              enAttente={actesEnAttente[i + 1] ?? null}
                              choisir={(f) =>
                                setActesEnAttente((x) => {
                                  const y = { ...x };
                                  if (f) y[i + 1] = f;
                                  else delete y[i + 1];
                                  return y;
                                })
                              }
                              recharger={recharger}
                            />
                          )
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </Carte>
        );
      })}

      {a && <Pieces c={c} fiche={fiche!} statut={statut} donnees={d} recharger={recharger} />}

      {a && <Parcours key={`parcours-${a.statut}`} c={c} fiche={fiche!} recharger={recharger} />}

      {/* Le chef pointe et évalue l'agent depuis sa fiche (DG, 14/12/2026) */}
      {a && <CartePresence key={`presence-${a.id}`} agentId={a.id} structureId={a.structureId ?? null} />}

      {/* Au-dessus du dossier de carrière (DG, 09/12/2026) */}
      {a && (
        <div id="evaluations" className="scroll-mt-24">
          <CarteEvaluations agentId={a.id} nom={a.nomComplet} />
        </div>
      )}

      {a && (
        <div id="bloc-carriere" className="scroll-mt-24 transition-shadow">
          <CarteCarriere
            c={c}
            agentId={a.id}
            peutModifier={peut.traiter(profil.role)}
            departementId={refs.departements.find((x) => x.code === d.DEPARTEMENT)?.id ?? null}
            postesTenus={postesTenus.map((p) => p.poste)}
            attente={modifie ? "Enregistrez d’abord les modifications de la fiche." : null}
            apres={recharger}
          />
        </div>
      )}

      {a && (
        <div id="bloc-memes" className="scroll-mt-24 transition-shadow">
          <MemesPersonnes c={c} agent={a} recharger={recharger} />
        </div>
      )}

      {a && !!fiche!.historique.length && (
        <Carte titre="Historique de la fiche">
          <p className="mb-3 text-[12px] text-zinc-500">Qui a fait quoi sur cette fiche, du plus récent au plus ancien.</p>
          <ul className="divide-y divide-zinc-100 text-[13px] text-zinc-700">
            {lignesHistorique(fiche!.historique).map((h, i) => {
              const r = raconter(c, h);
              const quand = new Date(h.date);
              return (
                <li key={i} className="flex gap-4 py-2">
                  <span className="w-36 shrink-0 text-[12px] text-zinc-400">
                    {quand.toLocaleDateString("fr-FR")} à {quand.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span className="min-w-0">
                    <span className="font-medium text-zinc-800">{h.utilisateurNom ?? "Le système (opération automatique)"}</span> {r.quoi}.
                    {r.precision && <span className="block text-[12px] text-zinc-500">{r.precision}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </Carte>
      )}

      {/* Barre d'enregistrement, toujours visible */}
      <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-white/95 px-5 py-3 shadow-lg ring-1 ring-zinc-200 backdrop-blur">
        <div className="min-w-0 flex-1 basis-full text-[12px] sm:basis-0">
          {enregistree && (
            <div role="status" className="flex items-center gap-1.5 font-medium text-marque-700">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>
                {enregistree}
                {modifie && !envoi && <span className="text-or-700"> Ce que vous avez changé depuis n’est pas encore enregistré.</span>}
              </span>
            </div>
          )}
          <PosteLaisseVacant postes={devientVacant} />
          {nonRelue && (
            <div className="font-medium text-or-700">
              La connexion a été coupée : la fiche n’a pas pu être relue, ce que vous avez tapé reste ici.{" "}
              <button type="button" className="font-semibold underline" onClick={() => void recharger()}>
                Relire la fiche
              </button>
            </div>
          )}
          {erreur ? (
            <span className="font-medium text-rouge-600">{erreur}</span>
          ) : manquants.length ? (
            <span className="text-or-700">
              {manquants.length} rubrique(s) obligatoire(s) vide(s){verifier ? " (en rouge)" : ""} : la fiche peut être enregistrée, elle restera « à compléter ».
            </span>
          ) : (
            <span className="text-marque-700">Toutes les rubriques obligatoires sont remplies.</span>
          )}
          {doublon && (
            <div className="mt-1 text-rouge-600">
              {doublon}{" "}
              <button type="button" className="font-semibold underline" onClick={() => enregistrer(false, true)}>
                C’est une autre personne : enregistrer quand même
              </button>
            </div>
          )}
        </div>
        {a && (profil.role === "DG" || profil.role === "ADMIN") && (
          <BoutonIcone
            libelle="Mettre à l’écart (hors de la base du personnel, on peut la faire revenir)"
            onClick={async () => {
              if (
                !(await demander(
                  `Mettre ${a.nomComplet} (${a.numeroFiche}) à l’écart ? Sa fiche quitte la base du personnel et ne compte plus nulle part ; on peut la faire revenir depuis Personnel › Personnes mises à l’écart.`,
                  "Mettre à l’écart",
                ))
              )
                return;
              try {
                await api.post("/recensement/ecartees", { ids: [a.id] });
                router.push("/personnel/retraits");
              } catch (x) {
                setErreur((x as Error).message);
              }
            }}
          >
            <Archive />
          </BoutonIcone>
        )}
        {a && (
          <BoutonIcone
            libelle="Supprimer la fiche"
            onClick={async () => {
              if (!(await demander(`Supprimer la fiche de ${a.nomComplet} (${a.numeroFiche}) et ses pièces ? Cette suppression est définitive.`, "Supprimer"))) return;
              try {
                await api.delete(`/recensement/agents/${a.id}`);
                apresSuppression();
              } catch (x) {
                setErreur((x as Error).message);
              }
            }}
          >
            <Trash2 />
          </BoutonIcone>
        )}
        {!a && (
          <Bouton disabled={envoi} onClick={() => enregistrer(true)}>
            Enregistrer et fiche suivante
          </Bouton>
        )}
        <Bouton variante="principal" disabled={envoi || (!!a && !modifie)} onClick={() => enregistrer(false)}>
          {a ? "Enregistrer les modifications" : "Enregistrer la fiche"}
        </Bouton>
      </div>
      {confirmation}
    </div>
  );
}

/** Valeur envoyée au serveur : lignes vides retirées, texte nettoyé. */
function nettoyer(ch: ChampFiche, v: unknown): unknown {
  if (ch.type === "TABLEAU" && Array.isArray(v)) {
    // Lignes du tableau : cases vides retirées, lignes vides retirées
    const l = v
      .map((x) =>
        x && typeof x === "object"
          ? Object.fromEntries(
              Object.entries(x as Record<string, unknown>)
                .map(([k, c]) => [k, typeof c === "string" ? c.trim() : c])
                .filter(([, c]) => c !== null && c !== undefined && c !== ""),
            )
          : String(x).trim(),
      )
      .filter((x) => (typeof x === "string" ? !!x : Object.keys(x).length > 0));
    return l.length ? l : null;
  }
  if (Array.isArray(v)) {
    const l = v.map((x) => String(x).trim()).filter(Boolean);
    return l.length ? l : null;
  }
  if (typeof v === "string") return v.trim() || null;
  return v ?? null;
}

/**
 * Acte de naissance d'un enfant, déposé sur sa ligne (DG, 24/10/2026) : il ne bloque pas la fiche,
 * il peut venir plus tard. Un nouveau scan remplace celui de cet enfant.
 */
/**
 * Acte de naissance d'un enfant, sur sa ligne. Fiche pas encore enregistrée (ou modifiée) : le fichier
 * est choisi tout de suite et envoyé à l'enregistrement de la fiche (`differe`).
 */
function ActeEnfant({
  fiche,
  ligne,
  differe,
  enAttente,
  choisir,
  recharger,
}: {
  fiche: Fiche | null;
  ligne: number;
  differe: boolean;
  enAttente: File | null;
  choisir: (f: File | null) => void;
  recharger: () => void;
}) {
  const fichier = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const piece = fiche?.pieces.find((p) => p.type === "ACTE_NAISSANCE_ENFANT" && p.ligne === ligne);
  async function deposer(f: File) {
    if (!fiche) return;
    setErreur(null);
    setEnvoi(true);
    try {
      const fd = new FormData();
      fd.append("type", "ACTE_NAISSANCE_ENFANT");
      fd.append("ligne", String(ligne));
      fd.append("fichier", f);
      await api.post(`/recensement/agents/${fiche.agent.id}/pieces`, fd);
      recharger();
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnvoi(false);
    }
  }
  return (
    <div className="flex items-center gap-1" title={erreur ?? undefined}>
      <input
        ref={fichier}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f && differe) choisir(f);
          else if (f) void deposer(f);
        }}
      />
      {enAttente ? (
        <>
          <span
            title={`${enAttente.name} : envoyé à l’enregistrement de la fiche`}
            className="inline-flex max-w-36 items-center gap-1 rounded-lg bg-or-50 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-or-700"
          >
            <Paperclip className="size-3 shrink-0" /> <span className="truncate">Acte prêt</span>
          </span>
          <button type="button" onClick={() => choisir(null)} title="Retirer ce fichier" aria-label="Retirer ce fichier" className="rounded-lg p-1.5 text-zinc-400 hover:bg-white hover:text-rouge-600">
            <X className="size-3.5" />
          </button>
        </>
      ) : piece ? (
        <>
          <button
            type="button"
            onClick={() => api.ouvrirFichier(`/recensement/agents/${fiche!.agent.id}/pieces/${piece.id}`)}
            title={`Acte de naissance déposé : ${piece.nomOrigine}`}
            className="inline-flex items-center gap-1 rounded-lg bg-marque-50 px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-marque-700 hover:bg-marque-100"
          >
            <Paperclip className="size-3" /> Voir l’acte
          </button>
          <button
            type="button"
            disabled={envoi}
            onClick={() => fichier.current?.click()}
            title={differe ? "Remplacer l’acte par un autre scan (envoyé à l’enregistrement de la fiche)" : "Remplacer l’acte par un autre scan"}
            aria-label="Remplacer l’acte"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white hover:text-marque-700 disabled:opacity-50"
          >
            <Upload className="size-3.5" />
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={envoi}
          onClick={() => fichier.current?.click()}
          title={differe ? "Choisissez le scan : il sera envoyé à l’enregistrement de la fiche" : undefined}
          className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1.5 text-[11px] font-medium whitespace-nowrap text-zinc-600 ring-1 ring-zinc-200 hover:text-marque-700 disabled:opacity-50"
        >
          <Upload className="size-3" /> {envoi ? "Envoi…" : "Déposer l’acte"}
        </button>
      )}
      {erreur && <span className="text-[10px] text-rouge-600">!</span>}
    </div>
  );
}

/** Pièces justificatives : exigées (avec leur nombre), puis facultatives ; dépôt d'un scan par type. */
function Pieces({ c, fiche, statut, donnees, recharger }: { c: ConfigRecensement; fiche: Fiche; statut: string; donnees: Record<string, unknown>; recharger: () => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  const fichier = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<string | null>(null);
  const [priseDePhoto, setPriseDePhoto] = useState(false);
  const attendues = piecesAttendues(c, statut, donnees).filter(({ piece }) => !pieceSansObjet(piece, donnees) || fiche.pieces.some((p) => p.type === piece.code));
  const a = fiche.agent;

  async function deposer(f: File) {
    if (!type) return;
    setErreur(null);
    setEnvoi(type);
    try {
      const fd = new FormData();
      fd.append("type", type);
      fd.append("fichier", f);
      await api.post(`/recensement/agents/${a.id}/pieces`, fd);
      recharger();
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnvoi(null);
    }
  }

  return (
    <Carte titre="Pièces justificatives (scans)">
      <p className="-mt-2 mb-4 text-[12px] text-zinc-500">
        PDF, JPG ou PNG, 15 Mo au plus par fichier. Les pièces exigées dépendent du type d’agent et de la fiche (acte de mariage si marié(e), un acte de naissance par enfant…). Pour déposer beaucoup de scans d’un coup :{" "}
        <Link href="/personnel/import" className="font-medium text-marque-700 hover:underline">
          Recensement › scans en masse
        </Link>{" "}
        (fichiers nommés <code>{a.numeroFiche}_CNI.pdf</code>…).
      </p>
      {erreur && (
        <div className="mb-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      <input
        ref={fichier}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void deposer(f);
        }}
      />
      <ul className="divide-y divide-zinc-100">
        {attendues.map(({ piece, exigee, nombre }) => {
          const fournies = fiche.pieces.filter((p) => p.type === piece.code);
          // L'arrêté de la promotion la plus récente, scanné avec sa ligne, suffit (20/12/2026)
          const surLigne = piece.code === "ARRETE_GRADE" && !fournies.length && dernieresPromotions(donnees.PROMOTIONS, donnees.DATE_GRADE).find((n) => fiche.pieces.some((p) => p.type === "ARRETE_PROMOTION" && p.ligne === n));
          const ok = exigee ? !!surLigne || fournies.length >= nombre : true;
          return (
            <li key={piece.code} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
                  {piece.libelle}
                  {exigee ? (
                    <Badge ton={ok ? "vert" : "rouge"}>{nombre > 1 ? `${Math.min(fournies.length, nombre)} / ${nombre}` : ok ? "fournie" : "manquante"}</Badge>
                  ) : (
                    <Badge ton="gris">facultative</Badge>
                  )}
                  <span className="text-[11px] font-normal text-zinc-400">{piece.code}</span>
                  {!!surLigne && <span className="text-[12px] font-normal text-zinc-500">scanné avec la promotion n° {surLigne}</span>}
                </div>
                {!!fournies.length && (
                  <ul className="mt-1.5 space-y-1">
                    {fournies.map((p) => (
                      <li key={p.id} className="flex items-center gap-2 text-[12px] text-zinc-600">
                        <Paperclip className="size-3.5 text-zinc-400" />
                        {p.ligne && <span className="rounded bg-zinc-100 px-1.5 text-[11px] font-medium">{p.type === "ACTE_NAISSANCE_ENFANT" ? "enfant" : "ligne"} n° {p.ligne}</span>}
                        <span className="truncate">{p.nomOrigine}</span>
                        <span className="text-zinc-400">· {Math.round(p.taille / 1024)} Ko</span>
                        <BoutonIcone libelle="Ouvrir" onClick={() => api.ouvrirFichier(`/recensement/agents/${a.id}/pieces/${p.id}`)}>
                          <Eye />
                        </BoutonIcone>
                        <BoutonIcone
                          libelle="Retirer"
                          onClick={async () => {
                            if (!(await demander(`Retirer « ${p.nomOrigine} » ?`, "Retirer"))) return;
                            try {
                              await api.delete(`/recensement/agents/${a.id}/pieces/${p.id}`);
                              recharger();
                            } catch (x) {
                              setErreur((x as Error).message);
                            }
                          }}
                        >
                          <Trash2 />
                        </BoutonIcone>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {piece.code === "PHOTO" ? (
                <Bouton variante="discret" onClick={() => setPriseDePhoto(true)}>
                  <Camera /> {fournies.length ? "Changer la photo" : "Prendre ou choisir la photo"}
                </Bouton>
              ) : (
                <Bouton
                  variante="discret"
                  disabled={!!envoi}
                  onClick={() => {
                    setType(piece.code);
                    fichier.current?.click();
                  }}
                >
                  <Upload /> {envoi === piece.code ? "Envoi…" : "Déposer un scan"}
                </Bouton>
              )}
            </li>
          );
        })}
      </ul>
      {confirmation}
      {priseDePhoto && (
        <PrisePhoto
          titre="Photo d’identité"
          format="portrait"
          conseil="Le visage de face, dans l’ovale, sur un fond clair et sans lunettes de soleil."
          fermer={() => setPriseDePhoto(false)}
          valider={async (b) => {
            await envoyerPhotoAgent(a.id, b);
            setPriseDePhoto(false);
            recharger();
          }}
        />
      )}
    </Carte>
  );
}

/**
 * Agent ajouté au recensement, absent de la base : le bureau du contrôle vérifie et donne son avis,
 * puis le DG l'accepte dans la base ou le rejette. Tant que ce n'est pas fait, il ne compte nulle part.
 */
function Contentieux({ fiche, recharger }: { fiche: Fiche; recharger: () => void }) {
  const { profil } = useSession();
  const x = fiche.agent.contentieux!;
  const [action, setAction] = useState<"FAVORABLE" | "DEFAVORABLE" | "CONFIRMER" | "REJETER" | null>(null);
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const dg = ["DG", "ADMIN", "INFORMATIQUE"].includes(profil.role);
  const controleur = peutControlerAjout(profil.role);
  if (x.etat === "CONFIRME" || x.etat === "REJETE")
    return (
      <Alerte ton={x.etat === "CONFIRME" ? "vert" : "rouge"}>
        <strong>{x.etat === "CONFIRME" ? "Accepté dans la base par le DG" : "Rejeté par le DG"}</strong>
        {x.decidePar && ` (${x.decidePar}, le ${dateFr(x.decideLe)})`}
        {x.note && ` : ${x.note}`}
        {x.controlePar && (
          <div className="mt-1 text-[12px]">
            Avis du contrôle : {x.avisControle === "FAVORABLE" ? "favorable" : "défavorable"} (le {dateFr(x.controleLe)}){x.noteControle ? ` — ${x.noteControle}` : ""}
          </div>
        )}
      </Alerte>
    );
  const sansControle = x.etat === "EN_COURS";
  const noteObligatoire = action === "DEFAVORABLE" || action === "REJETER" || (action === "CONFIRMER" && sansControle);
  const titres: Record<string, string> = {
    FAVORABLE: "Avis favorable : transmettre au DG",
    DEFAVORABLE: "Avis défavorable : transmettre au DG",
    CONFIRMER: "Accepter l’agent dans la base",
    REJETER: "Rejeter l’agent",
  };
  return (
    <Alerte ton="jaune">
      <div className="space-y-3">
        <div>
          <strong>Agent ajouté au recensement, absent de la base.</strong> {x.motif}. Ajouté par {x.ouvertPar ?? "—"} le {dateFr(x.ouvertLe)}.
        </div>
        {/* Où en est la fiche : 1. contrôle, 2. décision du DG */}
        <ol className="grid gap-2 sm:grid-cols-2">
          <li className={`rounded-xl px-3 py-2 text-[12px] ${sansControle ? "bg-white font-medium" : "bg-white/60"}`}>
            <span className="font-semibold">1. Contrôle</span> (bureau du contrôle) :{" "}
            {sansControle ? "à faire" : `avis ${x.avisControle === "FAVORABLE" ? "favorable" : "défavorable"}, le ${dateFr(x.controleLe)}${x.noteControle ? ` — « ${x.noteControle} »` : ""}`}
          </li>
          <li className={`rounded-xl px-3 py-2 text-[12px] ${!sansControle ? "bg-white font-medium" : "bg-white/60"}`}>
            <span className="font-semibold">2. Décision du DG</span> : {sansControle ? "après le contrôle" : "à prendre"}
          </li>
        </ol>
        <div className="text-[12px]">
          Avant de décider, vérifiez les pièces et que l’agent n’est pas déjà dans la base sous un autre nom (carte « Même personne ? » plus bas : « Fusionner ici » s’il y est déjà). Tant qu’il
          n’est pas accepté, il ne compte ni dans les effectifs ni dans les besoins des écoles.
        </div>
        {sansControle && controleur && (
          <div className="flex flex-wrap gap-2">
            <Bouton variante="principal" onClick={() => setAction("FAVORABLE")}>
              <UserCheck /> Contrôlé : avis favorable
            </Bouton>
            <Bouton variante="danger" onClick={() => setAction("DEFAVORABLE")}>
              Avis défavorable
            </Bouton>
          </div>
        )}
        {dg && (
          <div className="flex flex-wrap items-center gap-2">
            <Bouton variante="principal" onClick={() => setAction("CONFIRMER")}>
              <UserCheck /> Accepter dans la base
            </Bouton>
            <Bouton variante="danger" onClick={() => setAction("REJETER")}>
              Rejeter
            </Bouton>
            {sansControle && <span className="text-[12px]">Pas encore contrôlé : si vous décidez maintenant, écrivez pourquoi.</span>}
          </div>
        )}
        {!dg && !(sansControle && controleur) && (
          <div className="text-[12px]">{sansControle ? "Le contrôle revient au bureau du contrôle (chef de service, directeur, bureau d’études)." : "La décision revient au DG."}</div>
        )}
      </div>
      <Modale titre={action ? titres[action] : ""} ouverte={!!action} fermer={() => setAction(null)}>
        <Champ libelle={noteObligatoire ? "Pourquoi (obligatoire)" : "Observation (facultative)"}>
          <Zone
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              action === "DEFAVORABLE" || action === "REJETER"
                ? "Ex. inconnu de l’établissement, pièces non conformes, déjà dans la base"
                : "Ex. pièces vues, présent à son poste, oublié lors de la constitution de la base"
            }
          />
        </Champ>
        {erreur && (
          <div className="mt-3">
            <Alerte>{erreur}</Alerte>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Bouton onClick={() => setAction(null)}>Annuler</Bouton>
          <Bouton
            variante={action === "DEFAVORABLE" || action === "REJETER" ? "danger" : "principal"}
            chargement={envoi}
            disabled={noteObligatoire && !note.trim()}
            onClick={async () => {
              setErreur(null);
              setEnvoi(true);
              try {
                if (action === "FAVORABLE" || action === "DEFAVORABLE") await api.post(`/recensement/agents/${fiche.agent.id}/controle`, { avis: action, note });
                else await api.post(`/recensement/agents/${fiche.agent.id}/contentieux`, { decision: action, note });
                setAction(null);
                setNote("");
                recharger();
              } catch (e) {
                setErreur((e as Error).message);
              } finally {
                setEnvoi(false);
              }
            }}
          >
            Valider
          </Bouton>
        </div>
      </Modale>
    </Alerte>
  );
}

/** Statuts successifs de la même personne, et le changement de statut (intégration…). */
function Parcours({ c, fiche, recharger }: { c: ConfigRecensement; fiche: Fiche; recharger: () => void }) {
  const a = fiche.agent;
  const [ouvert, setOuvert] = useState(false);
  const autres = c.statuts.filter((s) => s.actif && s.code !== a.statut);
  const [statut, setStatut] = useState(autres.find((s) => s.code === "FONCTIONNAIRE")?.code ?? autres[0]?.code ?? "");
  const [date, setDate] = useState("");
  const [texte, setTexte] = useState("");
  const [matricule, setMatricule] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  // Statut proposé par les règles (âge à la date du texte, catégorie) tant qu'on n'a pas choisi soi-même
  const [touche, setTouche] = useState(false);
  const prevu = useApi<{ statut: string | null; explication: string }>(ouvert ? `/recensement/agents/${a.id}/statut-prevu?date=${date}` : null);
  const proposition = prevu.donnees?.statut && autres.some((s) => s.code === prevu.donnees!.statut) ? prevu.donnees.statut : null;
  const choisi = !touche && proposition && ["FONCTIONNAIRE", "CONTRACTUEL"].includes(statut) ? proposition : statut;
  const etat = ["FONCTIONNAIRE", "CONTRACTUEL"].includes(choisi);
  return (
    <Carte
      titre="Parcours (statuts successifs)"
      actions={
        <Bouton variante="discret" onClick={() => setOuvert(true)}>
          Changer de statut
        </Bouton>
      }
    >
      <p className="-mt-2 mb-3 text-[12px] text-zinc-500">
        C’est la même personne d’un bout à l’autre : un volontaire ou un communautaire qui reçoit son texte d’intégration devient fonctionnaire ou contractuel sur la même fiche. Les informations propres au nouveau statut (matricule, grade…) se complètent ensuite.
      </p>
      <ol className="space-y-1.5 text-[13px]">
        {fiche.parcours.map((e, i) => (
          <li key={i} className="flex flex-wrap items-baseline gap-2">
            <Badge ton={i === fiche.parcours.length - 1 ? "vert" : "gris"}>{libelleStatut(c, e.statut)}</Badge>
            <span className="text-zinc-600">
              {e.depuis ? `depuis le ${dateFr(e.depuis)}` : i === 0 ? "à l’entrée dans la base" : ""}
              {e.texte && ` · ${e.texte}`}
            </span>
            {e.par && <span className="text-[11px] text-zinc-400">({e.par})</span>}
          </li>
        ))}
      </ol>
      <Modale titre={`Changer le statut de ${a.nomComplet}`} ouverte={ouvert} fermer={() => setOuvert(false)}>
        <div className="space-y-3">
          <Champ libelle="Nouveau statut">
            <Liste
              value={choisi}
              onChange={(e) => {
                setStatut(e.target.value);
                setTouche(true);
              }}
              options={autres.map((s) => ({ valeur: s.code, libelle: s.libelle }))}
            />
          </Champ>
          {etat && prevu.donnees && (
            <p className={`text-[12px] ${proposition && choisi !== proposition ? "text-or-700" : "text-zinc-500"}`}>
              Selon les règles des paramètres : {prevu.donnees.explication}
              {proposition && choisi !== proposition && " Vous avez choisi un autre statut : il doit être celui écrit sur l’arrêté."}
            </p>
          )}
          <Champ libelle="Date d’effet" aide="Date du texte d’intégration (ou de la prise d’effet).">
            <SaisieDate aria-label="Date d’effet" value={date} onChange={setDate} />
          </Champ>
          <Champ libelle="Texte" aide={etat ? "Arrêté ou décret d’intégration : il remplace le texte de recrutement de la fiche." : "Note, contrat…"}>
            <Saisie value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ex. Arrêté n° 1234 du 12/09/2026" />
          </Champ>
          {etat && (
            <Champ libelle="Matricule solde (s’il est connu)" aide="Sinon il viendra du pointage du bottin ou du recensement.">
              <Saisie value={matricule} onChange={(e) => setMatricule(e.target.value)} />
            </Champ>
          )}
          {a.statut === "VOLONTAIRE" && etat && (
            <p className="text-[12px] text-or-700">
              La bourse ne s’arrête pas ici : elle continue jusqu’au premier salaire, que le pointage du bottin repère (Enrôlement › Pointage du bottin).
            </p>
          )}
          {erreur && <Alerte>{erreur}</Alerte>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Bouton onClick={() => setOuvert(false)}>Annuler</Bouton>
          <Bouton
            variante="principal"
            onClick={async () => {
              setErreur(null);
              try {
                await api.post(`/recensement/agents/${a.id}/statut`, { statut: choisi, date: date || null, texte: texte || null, matricule: matricule || null });
                setOuvert(false);
                recharger();
              } catch (e) {
                setErreur((e as Error).message);
              }
            }}
          >
            Changer le statut
          </Bouton>
        </div>
      </Modale>
    </Carte>
  );
}

/** Fiches qui sont peut-être la même personne (venue d'une autre base) : fusionner, ou déclarer différente. */
function MemesPersonnes({ c, agent, recharger }: { c: ConfigRecensement; agent: AgentRecense; recharger: () => void }) {
  const { profil } = useSession();
  const liste = useApi<MemePersonne[]>(`/recensement/agents/${agent.id}/memes-personnes`);
  const [confirmation, demander] = useConfirmation();
  const [erreur, setErreur] = useState<string | null>(null);
  // Comparaison côte à côte (la même fenêtre que partout : Contrôle et vérification › Doublons probables)
  const [comparer, setComparer] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const traiter = !["DDEPPSA", "STRUCTURE"].includes(profil.role);
  if (!liste.donnees?.length) return message ? <Alerte ton="vert">{message}</Alerte> : null;
  const visibles = liste.donnees.filter((m): m is FicheSemblable => m.visible);
  const ailleurs = liste.donnees.length - visibles.length;
  return (
    <Carte titre="Même personne ?">
      <p className="-mt-2 mb-3 text-[12px] text-zinc-500">
        Ces fiches ont un nom proche{agent.dateNaissance ? " et une date de naissance égale ou inconnue" : ""}. La même personne peut venir de deux bases (volontaire puis fonctionnaire, nom écrit autrement). Fusionner garde cette fiche et y
        reprend ce qui lui manque, les pièces et le parcours de l’autre ; un statut de fonctionnaire ou de contractuel l’emporte.
      </p>
      {erreur && (
        <div className="mb-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {message && (
        <div className="mb-3">
          <Alerte ton="vert">{message}</Alerte>
        </div>
      )}
      {traiter && liste.donnees.some((m) => m.ressemblance === "PROBABLE") && (
        <div className="mb-3">
          <Bouton variante="secondaire" onClick={() => setComparer(true)}>
            Comparer côte à côte et trancher
          </Bouton>
        </div>
      )}
      {comparer && (
        <ModaleDoublons
          base="PERSONNEL"
          id={String(agent.id)}
          fermer={() => setComparer(false)}
          apres={(texte) => {
            setComparer(false);
            setMessage(texte);
            liste.recharger();
            recharger();
          }}
        />
      )}
      <ul className="divide-y divide-zinc-100">
        {visibles.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 py-2.5 text-[13px]">
            <Badge ton={m.ressemblance === "PROBABLE" ? "rouge" : "jaune"}>{m.ressemblance === "PROBABLE" ? "probable" : "possible"}</Badge>
            <div className="min-w-0 flex-1">
              <Link href={`/personnel/agents/${m.id}`} className="font-medium text-marque-700 hover:underline">
                {m.nomComplet}
              </Link>{" "}
              <span className="text-zinc-500">
                · {m.numeroFiche} · {libelleStatut(c, m.statut)}
                {m.dateNaissance && ` · né(e) le ${dateFr(m.dateNaissance)}`}
                {m.matricule && ` · matricule ${m.matricule}`}
                {m.lieuService && ` · ${m.lieuService}`}
                {m.volontaireId && " · registre des volontaires"}
              </span>
            </div>
            {traiter && (
              <div className="flex gap-2">
                <Bouton
                  variante="discret"
                  onClick={async () => {
                    if (!(await demander(`Fusionner la fiche ${m.numeroFiche} (${m.nomComplet}) dans celle-ci ? L’autre fiche disparaît ; ses informations, ses pièces et son parcours sont repris ici.${m.volontaireId ? " Si la personne est inscrite deux fois au registre, l’inscription en trop sort comme « Doublon »." : ""}`, "Fusionner"))) return;
                    setErreur(null);
                    try {
                      await api.post(`/recensement/agents/${agent.id}/fusionner`, { avec: m.id, doublonRegistre: true });
                      liste.recharger();
                      recharger();
                    } catch (e) {
                      setErreur((e as Error).message);
                    }
                  }}
                >
                  <GitMerge /> Fusionner ici
                </Bouton>
                <Bouton
                  variante="discret"
                  onClick={async () => {
                    setErreur(null);
                    try {
                      await api.post(`/recensement/agents/${agent.id}/distinct`, { de: m.id });
                      liste.recharger();
                    } catch (e) {
                      setErreur((e as Error).message);
                    }
                  }}
                >
                  Autre personne
                </Bouton>
              </div>
            )}
          </li>
        ))}
      </ul>
      {ailleurs > 0 && (
        <p className="mt-2 text-[12px] text-zinc-500">
          {visibles.length ? "Et " : ""}
          {ailleurs} fiche{ailleurs > 1 ? "s" : ""} semblable{ailleurs > 1 ? "s" : ""} hors de votre périmètre (autre département ou autre école) : la DGRHAS les voit et tranche.
        </p>
      )}
      {confirmation}
    </Carte>
  );
}
