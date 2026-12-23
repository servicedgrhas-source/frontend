"use client";

import { useCallback, useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { effacerDonnees, envoyerAvantEffacement, estOuvert, lireMeta, marquerEffacement } from "./coffre-terrain";

/**
 * En ligne : NEXT_PUBLIC_API_URL (adresse de l'API sur Render, « …/api »).
 * Sur le poste : « /api », relayé par le serveur Next (voir `rewrites` dans next.config.ts).
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "/api";

export const CLE_JETON = "dgrhas.jeton";
export const CLE_PROFIL = "dgrhas.profil";

export type Role =
  | "ADMIN"
  | "INFORMATIQUE"
  | "AGENT"
  | "CHEF_SERVICE"
  | "DIRECTEUR"
  | "DG"
  | "DDEPPSA"
  | "CABINET"
  | "BUREAU_ETUDES"
  | "SECRETARIAT"
  | "STRUCTURE"
  | "VISITEUR"
  | "RECENSEUR";

export interface Profil {
  id: string;
  email: string;
  nom: string;
  initiales: string | null;
  role: Role;
  departementId: number | null;
  structureId?: number | null;
  /** Type de sa structure (ETABLISSEMENT, SERVICE…), donné par /auth/moi. */
  structureType?: string | null;
  /** A un code personnel de connexion. */
  aCode?: boolean;
  /** Rubriques réglées par le DG pour ce compte (Administration › Droits par rubrique). */
  droits?: Record<string, NiveauDroit>;
  /** Nom du rôle créé par le DG et donné à ce compte (« Secrétariat DRSC »). */
  rolePerso?: string | null;
  /** Compte vide : il ne voit et ne fait que les rubriques ouvertes par l’administrateur (21/11/2026). */
  compteVide?: boolean;
  /** Le serveur ouvre la page de sauvegarde à ce compte (08/11/2026). */
  sauvegarde?: boolean;
  /** Dernier jour d'accès (comptes visiteurs surtout), sinon sans fin. */
  finAcces?: string | null;
}

/** Compte visiteur : consultation seulement, sans impression ni téléchargement (DG, 04/11/2026). */
export const MESSAGE_VISITEUR = "Compte visiteur : la consultation est permise, pas l’impression ni le téléchargement.";

/** Masquée, lecture seule, ou ouverte (même au-delà du rôle). */
export type NiveauDroit = "MASQUE" | "LECTURE" | "MODIFICATION";

export function lireSession(): { jeton: string | null; profil: Profil | null } {
  if (typeof window === "undefined") return { jeton: null, profil: null };
  try {
    const jeton = localStorage.getItem(CLE_JETON);
    const p = localStorage.getItem(CLE_PROFIL);
    return { jeton, profil: p ? (JSON.parse(p) as Profil) : null };
  } catch {
    return { jeton: null, profil: null };
  }
}

/** Le profil de cet onglet a changé (connexion, déconnexion, profil relu). */
export const PROFIL_CHANGE = "dgrhas:profil";
const signalerProfil = () => typeof window !== "undefined" && window.dispatchEvent(new Event(PROFIL_CHANGE));

export function ouvrirSession(jeton: string, profil: Profil) {
  viderMemoire();
  oublierSuspension();
  localStorage.setItem(CLE_JETON, jeton);
  localStorage.setItem(CLE_PROFIL, JSON.stringify(profil));
  signalerProfil();
}

/** Profil relu sur le serveur : gardé à jour pour les autres onglets et les pages d'impression. */
export function memoriserProfil(profil: Profil) {
  try {
    localStorage.setItem(CLE_PROFIL, JSON.stringify(profil));
    signalerProfil();
  } catch {
    /* stockage indisponible */
  }
}

/* ------------------------- Session expirée ------------------------- */

/**
 * Quand la session expire (ou est fermée par l'administrateur), la coquille de l'application
 * propose de se reconnecter dans une fenêtre, sans quitter la page : la saisie en cours reste.
 * Hors de la coquille (pages d'impression…), retour à la page de connexion.
 */
type GestionnaireExpiration = (message: string) => void;
let gestionnaireExpiration: GestionnaireExpiration | null = null;

export function surSessionExpiree(g: GestionnaireExpiration) {
  gestionnaireExpiration = g;
  return () => {
    if (gestionnaireExpiration === g) gestionnaireExpiration = null;
  };
}

/* Accès suspendu par le serveur (code E423) : un écran s'affiche par-dessus tout, avec le texte que
   le serveur envoie (l'interface n'en contient aucun). */
export const ACCES_SUSPENDU = "dgrhas:e423";
const CLE_E423 = "dgrhas.e423";

export function accesSuspendu(): { titre: string; message: string } | null {
  try {
    const v = sessionStorage.getItem(CLE_E423);
    return v ? (JSON.parse(v) as { titre: string; message: string }) : null;
  } catch {
    return null;
  }
}

function suspendreAcces(corps: { titre?: string; message?: string | string[] }) {
  try {
    sessionStorage.setItem(CLE_E423, JSON.stringify({ titre: corps.titre ?? "", message: Array.isArray(corps.message) ? corps.message.join(" ") : (corps.message ?? "") }));
  } catch {
    /* stockage indisponible */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ACCES_SUSPENDU));
}

export function oublierSuspension() {
  try {
    sessionStorage.removeItem(CLE_E423);
  } catch {
    /* stockage indisponible */
  }
}

/* État de l'application joint à chaque appel : la page ouverte, l'activité depuis l'appel précédent,
   l'onglet au premier plan ou non (aide le serveur à servir la bonne page). */
let activite = 0;
if (typeof window !== "undefined") {
  const compter = () => {
    activite++;
  };
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(ev, compter, { passive: true, capture: true });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && compter());
}
function etatApplication(): string {
  if (typeof window === "undefined") return "";
  const etat = JSON.stringify({ p: window.location.pathname, i: activite, v: document.visibilityState === "visible" ? 1 : 0 });
  activite = 0;
  try {
    return btoa(unescape(encodeURIComponent(etat)));
  } catch {
    return "";
  }
}

/** Événement envoyé après une reconnexion : les données affichées sont relues. */
export const SESSION_ROUVERTE = "dgrhas:session-rouverte";

/** Événement envoyé après chaque enregistrement réussi : les compteurs du menu sont relus. */
export const TRAVAIL_MODIFIE = "dgrhas:travail-modifie";

function sessionExpiree(message: string) {
  if (gestionnaireExpiration) return gestionnaireExpiration(message);
  fermerSession();
  if (typeof window !== "undefined") window.location.href = "/connexion";
}

/** Réponse du serveur : nouveau jeton (son propre code ou mot de passe vient de changer). */
function prendreNouveauJeton(rep: Response) {
  const jeton = rep.headers.get("X-Jeton");
  if (jeton)
    try {
      localStorage.setItem(CLE_JETON, jeton);
    } catch {
      /* stockage indisponible */
    }
}

export function fermerSession() {
  viderMemoire();
  try {
    localStorage.removeItem(CLE_JETON);
    localStorage.removeItem(CLE_PROFIL);
  } catch {
    /* stockage indisponible */
  }
  signalerProfil();
}

/** Message affiché quand le serveur ne répond pas (réseau coupé, serveur arrêté ou en panne). */
export const SERVEUR_INJOIGNABLE =
  "Impossible de joindre le serveur. Vérifiez votre connexion internet et réessayez. Si le problème persiste, contactez le support de la Direction Générale des Ressources Humaines et de l’Administration Scolaire.";

/** Panne du serveur sans explication : jamais l'anglais « Internal server error » à l'écran (19/12/2026). */
const PANNE_SERVEUR = "Le serveur a rencontré un problème et n’a pas pu répondre. Réessayez dans un instant.";
const enFrancais = (m: string) => (/^(internal server error|bad gateway|service unavailable|gateway time-?out)$/i.test(m.trim()) ? PANNE_SERVEUR : m);

export class ErreurApi extends Error {
  constructor(
    message: string,
    public statut: number,
  ) {
    super(message);
  }
}

/**
 * Écritures en cours (enregistrement d'un paramètre, d'une fiche…). Une lecture attend
 * qu'elles soient terminées : la page ouverte juste après une modification la voit toujours.
 */
const ecritures = new Set<Promise<unknown>>();

async function requete<T>(
  chemin: string,
  options: RequestInit = {},
): Promise<T> {
  const lecture = !options.method || options.method === "GET";
  if (lecture && ecritures.size) await Promise.allSettled([...ecritures]);
  if (lecture) return envoyer<T>(chemin, options);
  const p = envoyer<T>(chemin, options);
  ecritures.add(p);
  return p
    .then((r) => {
      // Ce qui a été lu avant l'enregistrement sera relu à son prochain affichage
      perimerMemoire();
      // Le chemin écrit accompagne l'événement (ex. « /configuration/… » : diplômes et grades relus)
      if (typeof window !== "undefined" && !chemin.startsWith("/auth/")) window.dispatchEvent(new CustomEvent(TRAVAIL_MODIFIE, { detail: chemin }));
      return r;
    })
    .finally(() => ecritures.delete(p));
}

async function envoyer<T>(
  chemin: string,
  options: RequestInit = {},
): Promise<T> {
  const { jeton } = lireSession();
  const entetes: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (jeton) entetes.Authorization = `Bearer ${jeton}`;
  const etat = etatApplication();
  if (etat) entetes["X-App-State"] = etat;
  if (options.body && !(options.body instanceof FormData))
    entetes["Content-Type"] = "application/json";

  const injoignable = new ErreurApi(
    SERVEUR_INJOIGNABLE,
    0,
  );
  let rep: Response;
  const partieLe = Date.now();
  try {
    // Jamais une réponse gardée par le navigateur (un vieux « effacez l'appareil » revenait)
    rep = await fetch(`${API_URL}${chemin}`, { cache: "no-store", ...options, headers: entetes });
  } catch {
    throw injoignable;
  }
  prendreNouveauJeton(rep);
  const texte = await rep.text();
  let corps: { message?: string | string[]; code?: string; titre?: string; sansEnvoi?: boolean } | null = null;
  try {
    corps = texte ? JSON.parse(texte) : null;
  } catch {
    // Réponse non JSON : le relais Next n'a pas pu joindre le backend, ou a abandonné (trop long)
    if (rep.status === 504 || rep.status === 408)
      throw new ErreurApi(
        "Le traitement a pris trop de temps et a été interrompu. Réessayez avec moins de fichiers, ou des fichiers plus petits.",
        rep.status,
      );
    if (rep.status >= 500) throw injoignable;
    throw new ErreurApi(`Erreur ${rep.status}`, rep.status);
  }
  if (!rep.ok) {
    if (corps?.code === "E423") suspendreAcces(corps);
    // Mission arrêtée par la DGRHAS (appareil perdu, recenseur retiré) : l'appareil efface tout
    // (une requête partie avant la fin de l'effacement porte l'ancienne demande : déjà faite)
    if (rep.status === 410 && corps?.code === "EFFACER_APPAREIL" && partieLe >= effaceLe) await effacerAppareil(jeton, !!corps.sansEnvoi);
    const m = corps?.message;
    const message = enFrancais(Array.isArray(m) ? m.join(" ; ") : (m ?? (rep.status >= 500 ? PANNE_SERVEUR : `Erreur ${rep.status}`)));
    // (appareil effacé, compte fermé : l'écran « Données effacées » le dit, pas de « Reconnectez-vous »)
    if (rep.status === 401 && !chemin.startsWith("/auth/connexion") && !compteFermeIci) sessionExpiree(message);
    throw new ErreurApi(message, rep.status);
  }
  return corps as T;
}

/** Événement : les données du terrain viennent d'être effacées à la demande de la DGRHAS. */
export const APPAREIL_EFFACE = "dgrhas:appareil-efface";
/** Événement : effacement demandé alors que le coffre est fermé (il se fera à l'ouverture). */
export const APPAREIL_A_EFFACER = "dgrhas:appareil-a-effacer";

let effacementEnCours = false;
/** Le compte de ce recenseur vient d'être fermé après l'effacement (bloqué, désactivé). */
let compteFermeIci = false;
/** Fin du dernier effacement (les réponses aux requêtes parties avant ne le refont pas). */
let effaceLe = 0;
async function effacerAppareil(jeton: string | null, sansEnvoi = false) {
  // (l'envoi qui précède l'effacement passe aussi par ici : pas d'effacement dans l'effacement)
  if (effacementEnCours) return;
  effacementEnCours = true;
  try {
    // Coffre fermé (code pas encore tapé) : rien n'est lisible, donc rien à envoyer. La demande est
    // gardée : le vrai recenseur tape son code, ce qui attend part, puis tout s'efface. Recenseur
    // bloqué (appareil perdu, volé) : rien ne peut partir, on efface tout de suite, sans le code
    if (!sansEnvoi && !estOuvert() && (await lireMeta())) {
      await marquerEffacement();
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(APPAREIL_A_EFFACER));
      return;
    }
    // Ce qui attend part d'abord (le serveur laisse encore passer l'envoi), sauf recenseur bloqué
    if (!sansEnvoi) await envoyerAvantEffacement();
    // Les données s'effacent ; le compte continue (la base se retélécharge à l'ouverture suivante)
    await effacerDonnees();
    // L'appareil le dit au serveur : la demande est levée, elle ne revient pas. Recenseur bloqué ou
    // désactivé : son compte est fermé, l'écran le dit et la session quitte l'appareil
    let fermer = sansEnvoi;
    if (jeton)
      await fetch(`${API_URL}/recensement/terrain/mission/efface`, { method: "POST", headers: { Authorization: `Bearer ${jeton}`, "X-App-State": etatApplication() } })
        .then(async (r) => {
          if ((r.ok ? ((await r.json()) as { compteFerme?: boolean }) : null)?.compteFerme) fermer = true;
        })
        .catch(() => undefined);
    effaceLe = Date.now();
    compteFermeIci = fermer;
    if (typeof window !== "undefined")
      window.dispatchEvent(
        new CustomEvent(APPAREIL_EFFACE, fermer ? { detail: { message: "À la demande de la DGRHAS, les données de cet appareil ont été effacées et ce compte est fermé.", fermer: true } } : undefined),
      );
  } finally {
    effacementEnCours = false;
  }
}
/** Coffre ouvert après une demande d'effacement gardée : envoyer, effacer, le dire au serveur. */
export const effacerAppareilMaintenant = () => effacerAppareil(lireSession().jeton);

/** Fichier téléchargé avec la session (mêmes règles que les autres appels : 401, nouveau jeton). */
async function fichier(chemin: string, init: RequestInit = {}): Promise<Blob> {
  const { jeton, profil } = lireSession();
  // Le serveur le refuse aussi : ici, le message arrive tout de suite
  if (profil?.role === "VISITEUR") throw new ErreurApi(MESSAGE_VISITEUR, 403);
  let rep: Response;
  try {
    rep = await fetch(`${API_URL}${chemin}`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}), "X-App-State": etatApplication() },
    });
  } catch {
    throw new ErreurApi(SERVEUR_INJOIGNABLE, 0);
  }
  prendreNouveauJeton(rep);
  if (!rep.ok) {
    let message = rep.status === 404 ? "Fichier introuvable" : `Téléchargement impossible (erreur ${rep.status})`;
    try {
      const corps = (await rep.json()) as { message?: string | string[]; code?: string; titre?: string };
      if (corps?.code === "E423") suspendreAcces(corps);
      if (corps?.message) message = Array.isArray(corps.message) ? corps.message.join(" ; ") : corps.message;
    } catch {
      /* réponse non JSON */
    }
    if (rep.status === 401) sessionExpiree(message);
    throw new ErreurApi(message, rep.status);
  }
  return rep.blob();
}

/**
 * Nom de fichier sûr pour tous les navigateurs : certains refusent les accents ou le tiret long
 * dans un téléchargement et enregistrent alors un fichier nommé « download ».
 */
export function nomDeFichier(nom: string) {
  return nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[’']/g, " ")
    .replace(/°/g, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Un fichier reçu peut-il s'afficher dans un onglet ou dans la page ? Seulement un PDF ou une photo
 * (audit du 03/12/2026) : une page web déguisée en « demande.pdf », ouverte depuis le site, agissait
 * dans la session de l'agent. Tout le reste est enregistré, jamais affiché.
 */
export function typeAffichable(type: string) {
  return /^(application\/pdf|image\/(jpeg|png|webp))$/.test(type.split(";")[0].trim().toLowerCase());
}

function enregistrerSous(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nomDeFichier(nom);
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* ------------------------- Fichiers en cours d'envoi ou de réception ------------------------- */

/**
 * Envois et téléchargements de fichiers en cours (DG, 29/10/2026) : la fenêtre « chargement » les
 * suit pour dire, pendant qu'on attend, que le travail avance.
 */
export interface Transfert {
  id: number;
  sens: "envoi" | "reception";
  debut: number;
  /** Nom du fichier envoyé ou attendu, s'il est connu. */
  nom?: string;
}
let transferts: Transfert[] = [];
let prochainTransfert = 1;
const suiveursTransferts = new Set<() => void>();
const prevenirTransferts = () => suiveursTransferts.forEach((f) => f());

function suivre<T>(sens: Transfert["sens"], travail: Promise<T>, nom?: string): Promise<T> {
  const t: Transfert = { id: prochainTransfert++, sens, debut: Date.now(), nom };
  transferts = [...transferts, t];
  prevenirTransferts();
  return travail.finally(() => {
    transferts = transferts.filter((x) => x.id !== t.id);
    prevenirTransferts();
  });
}

/** Les transferts en cours (pour la fenêtre de chargement). */
export function useTransferts() {
  return useSyncExternalStore(
    (f) => {
      suiveursTransferts.add(f);
      return () => suiveursTransferts.delete(f);
    },
    () => transferts,
    () => transferts,
  );
}

const nomEnvoye = (fd: FormData) => {
  const f = [...fd.values()].filter((v): v is File => v instanceof File);
  return f.length > 1 ? `${f.length} fichiers` : f[0]?.name;
};

/* ------------------------- Fichiers Excel envoyés une fois ------------------------- */

/** Fichiers Excel déjà reçus par le serveur (empreinte → dernier envoi) : il les garde 10 min. */
const excelEnvoyes = new Map<string, number>();
const EXCEL_GARDE_MS = 9 * 60_000;

async function empreinteDe(f: File) {
  const h = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
  return Array.from(new Uint8Array(h), (o) => o.toString(16).padStart(2, "0")).join("");
}

/**
 * Envoi d'un formulaire avec fichier. Un classeur Excel seul (« Lire le fichier », « Essai »,
 * « Importer ») ne part qu'une fois : les envois suivants ne joignent que son empreinte, et le
 * serveur reprend le fichier qu'il a gardé. S'il ne l'a plus (412), le fichier est renvoyé.
 */
async function envoyerFichier<T>(c: string, fd: FormData): Promise<T> {
  const f = fd.get("fichier");
  const seul = [...fd.keys()].length === 1;
  if (!seul || !(f instanceof File) || !/\.xlsx$/i.test(f.name) || typeof crypto === "undefined" || !crypto.subtle) return requete<T>(c, { method: "POST", body: fd });
  const empreinte = await empreinteDe(f);
  const dernier = excelEnvoyes.get(empreinte);
  if (dernier && Date.now() - dernier < EXCEL_GARDE_MS) {
    try {
      const r = await requete<T>(c, { method: "POST", headers: { "X-Fichier": empreinte } });
      excelEnvoyes.set(empreinte, Date.now());
      return r;
    } catch (e) {
      if (!(e instanceof ErreurApi && e.statut === 412)) throw e;
    }
  }
  const r = await requete<T>(c, { method: "POST", body: fd, headers: { "X-Fichier": empreinte } });
  excelEnvoyes.set(empreinte, Date.now());
  return r;
}

export const api = {
  get: <T>(c: string) => requete<T>(c),
  post: <T>(c: string, corps?: unknown) =>
    corps instanceof FormData
      ? suivre("envoi", envoyerFichier<T>(c, corps), nomEnvoye(corps))
      : requete<T>(c, {
          method: "POST",
          body: JSON.stringify(corps ?? {}),
        }),
  put: <T>(c: string, corps: unknown) =>
    requete<T>(c, { method: "PUT", body: JSON.stringify(corps) }),
  patch: <T>(c: string, corps: unknown) =>
    requete<T>(c, { method: "PATCH", body: JSON.stringify(corps) }),
  delete: <T>(c: string) => requete<T>(c, { method: "DELETE" }),
  /** Image affichée dans la page (photo de profil, bandeau) : lue avec le jeton, sans barre de progression. */
  image: (c: string) => fichier(c),
  /** Téléchargement authentifié d'un fichier (ouvert dans un nouvel onglet). */
  async ouvrirFichier(c: string) {
    const b = await suivre("reception", fichier(c));
    // Ni PDF ni photo : enregistré, jamais ouvert dans un onglet du site
    if (!typeAffichable(b.type)) return enregistrerSous(b, "fichier");
    const url = URL.createObjectURL(b);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  /** Téléchargement authentifié d'un fichier enregistré sous `nom`. */
  async telecharger(c: string, nom: string) {
    enregistrerSous(await suivre("reception", fichier(c), nom), nom);
  },
  /** Fichier produit par le serveur à partir de données envoyées (POST), enregistré sous `nom`. */
  async telechargerPost(c: string, corps: FormData, nom: string) {
    enregistrerSous(await suivre("envoi", fichier(c, { method: "POST", body: corps }), nomEnvoye(corps) ?? nom), nom);
  },
};

/* ------------------------- Mémoire des lectures ------------------------- */

/**
 * Données déjà lues, partagées par toutes les pages : revenir sur une page l'affiche tout de
 * suite, puis la relit en silence si elle date (« afficher, puis vérifier »). Deux composants qui
 * demandent la même chose au même moment ne font qu'un appel. Après chaque enregistrement, tout
 * est marqué à relire ; à la connexion et à la déconnexion, tout est oublié.
 */
interface Entree {
  donnees: unknown;
  /** Une réponse est déjà arrivée (les données peuvent valoir null). */
  lue: boolean;
  erreur: string | null;
  lueLe: number;
  /** Marquée à relire (enregistrement, reconnexion). */
  perimee: boolean;
  /** Numéro du dernier appel lancé : une réponse plus ancienne n'écrase pas une plus récente. */
  appel: number;
  enCours: Promise<void> | null;
}

/** En deçà, une donnée revue n'est pas relue (navigation d'une page à l'autre). */
const FRAICHEUR_MS = 15_000;
/** Nombre de lectures gardées (les plus anciennes sont oubliées d'abord). */
const MEMOIRE_MAX = 150;

const memoire = new Map<string, Entree>();
const abonnes = new Map<string, Set<() => void>>();
let appels = 0;

function prevenir(chemin: string) {
  abonnes.get(chemin)?.forEach((f) => f());
}

function garder(chemin: string, e: Entree) {
  memoire.delete(chemin);
  memoire.set(chemin, e);
  if (memoire.size > MEMOIRE_MAX) {
    // Oublie la plus ancienne qu'aucune page affichée n'utilise
    for (const k of memoire.keys())
      if (!abonnes.get(k)?.size) {
        memoire.delete(k);
        break;
      }
  }
}

/** Tout oublier (changement de compte) : aucune donnée d'un compte n'est montrée à un autre. */
export function viderMemoire() {
  memoire.clear();
}

/** Après un enregistrement : chaque donnée sera relue à son prochain affichage. */
function perimerMemoire() {
  for (const e of memoire.values()) e.perimee = true;
}

/** Lecture partagée : réutilise l'appel en cours, sauf si `forcer` (rechargement demandé). */
function lire(chemin: string, forcer = false): Promise<void> {
  const e = memoire.get(chemin);
  if (e?.enCours && !forcer) return e.enCours;
  if (!forcer && e?.lue && !e.perimee && !e.erreur && Date.now() - e.lueLe < FRAICHEUR_MS) return Promise.resolve();
  const n = ++appels;
  const base: Entree = e ?? { donnees: null, lue: false, erreur: null, lueLe: 0, perimee: false, appel: n, enCours: null };
  const p = requete<unknown>(chemin)
    .then(
      (d) => {
        const x = memoire.get(chemin) ?? base;
        if (x.appel !== n) return;
        garder(chemin, { ...x, donnees: d, lue: true, erreur: null, lueLe: Date.now(), perimee: false, enCours: null });
      },
      (err: Error) => {
        const x = memoire.get(chemin) ?? base;
        if (x.appel !== n) return;
        garder(chemin, { ...x, erreur: err.message, enCours: null });
      },
    )
    .finally(() => prevenir(chemin));
  garder(chemin, { ...base, appel: n, enCours: p });
  prevenir(chemin);
  return p;
}

/** Relire en silence ce qui est affiché et qui dépend de ce qu'on vient d'enregistrer (adresses commençant par `debut`). */
export function relireAffiches(debut: string) {
  for (const [chemin, liste] of abonnes) if (liste.size && chemin.startsWith(debut)) void lire(chemin, true);
}

/**
 * Lecture lancée d'avance (survol d'un nom…) : à l'ouverture, la donnée est déjà là ou en route,
 * et le même appel est réutilisé.
 */
export function prelire(chemin: string) {
  void lire(chemin);
}

/**
 * Chargement d'une ressource avec rechargement manuel. Une donnée déjà lue s'affiche tout de
 * suite ; en changeant de ressource (filtre…), les données précédentes restent affichées
 * jusqu'à l'arrivée des nouvelles.
 */
export function useApi<T>(chemin: string | null) {
  const [, rafraichir] = useReducer((x: number) => x + 1, 0);
  // Dernières données affichées : gardées à l'écran pendant qu'une autre ressource se charge
  const [precedentes, setPrecedentes] = useState<unknown>(null);

  useEffect(() => {
    if (!chemin) return;
    const liste = abonnes.get(chemin) ?? new Set<() => void>();
    liste.add(rafraichir);
    abonnes.set(chemin, liste);
    void lire(chemin);
    // Retour sur l'onglet : relu en silence s'il date, pour voir ce qui a été modifié ailleurs
    const auRetour = () => {
      if (document.visibilityState === "visible") void lire(chemin);
    };
    // Après une reconnexion (session expirée), la donnée restée en erreur est relue
    const apresReconnexion = () => void lire(chemin, true);
    window.addEventListener("focus", auRetour);
    document.addEventListener("visibilitychange", auRetour);
    window.addEventListener(SESSION_ROUVERTE, apresReconnexion);
    return () => {
      liste.delete(rafraichir);
      window.removeEventListener("focus", auRetour);
      document.removeEventListener("visibilitychange", auRetour);
      window.removeEventListener(SESSION_ROUVERTE, apresReconnexion);
    };
  }, [chemin]);

  const recharger = useCallback(() => {
    if (chemin) void lire(chemin, true);
  }, [chemin]);
  // Comme `recharger`, en rendant la main une fois la donnée relue
  const relire = useCallback(async () => {
    if (chemin) await lire(chemin, true);
  }, [chemin]);
  const setDonnees = useCallback(
    (d: T) => {
      if (!chemin) return;
      const e = memoire.get(chemin);
      garder(chemin, { ...(e ?? { lue: true, erreur: null, lueLe: Date.now(), perimee: false, appel: ++appels, enCours: null }), donnees: d, lue: true });
      prevenir(chemin);
    },
    [chemin],
  );

  const e = chemin ? memoire.get(chemin) : undefined;
  const lue = !!e?.lue;
  if (lue && precedentes !== e.donnees) setPrecedentes(e.donnees);
  return {
    donnees: (lue ? e.donnees : chemin ? precedentes : null) as T | null,
    erreur: e?.erreur ?? null,
    chargement: !!chemin && !lue && !e?.erreur,
    recharger,
    relire,
    setDonnees,
  };
}

/** Construit une chaîne de requête en ignorant les valeurs vides. */
export function qs(params: Record<string, string | number | undefined | null | boolean>) {
  const p = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== "" && v !== false,
  );
  return p.length
    ? "?" + p.map(([k, v]) => `${k}=${encodeURIComponent(String(v === true ? 1 : v))}`).join("&")
    : "";
}
