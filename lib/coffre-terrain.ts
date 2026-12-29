/*
 * Coffre de l'appareil pour le recensement sur le terrain (DG, 22/11/2026).
 *
 * Tout ce que la mission garde sur la tablette ou le téléphone (écoles, agents, enfants, liste
 * nationale) est CHIFFRÉ (AES-GCM 256) dans la grande mémoire du navigateur (IndexedDB) :
 *
 * - une clé des données, tirée au hasard, chiffre chaque enregistrement ;
 * - cette clé est elle-même enfermée avec le CODE de l'appareil choisi par le recenseur : la clé
 *   qui l'ouvre est tirée du code et d'un SEL (16 octets au hasard, propre à cet appareil) par
 *   PBKDF2-SHA256 (310 000 tours). Sans le code, ce qui est gardé est illisible ;
 * - si l'appareil a un lecteur d'empreinte qui sait donner un secret (WebAuthn, extension PRF),
 *   la même clé est aussi enfermée avec ce secret : le doigt ouvre le coffre. L'empreinte ne
 *   quitte jamais l'appareil et le serveur ne la voit jamais. Sinon, le code suffit.
 * - 10 codes faux d'affilée : tout est effacé.
 * - CODE OUBLIÉ : la même clé est enfermée une troisième fois avec une clé de secours que le
 *   serveur garde pour cet appareil ; il ne la rend qu'avec le MOT DE PASSE du compte (pas avec la
 *   seule session). Le recenseur rouvre ainsi ses données, puis choisit un nouveau code.
 * - Fin de mission : l'appareil ne s'efface jamais tout seul tant que des lignes attendent l'envoi
 *   (sauf 30 jours après la fin) ; et pas si sa date semble fausse.
 *
 * Une fois ouvert, le coffre est lu en mémoire : `lire` et `ecrire` sont immédiats ; l'écriture
 * chiffrée suit en arrière-plan. Les images des papiers scannés, lourdes, restent à part sur l'appareil
 * et ne sont lues qu'au moment de les montrer ou de les envoyer (19/12/2026).
 */

const BASE = "dgrhas-terrain";
const DONNEES = "donnees";
const META = "meta";
const TOURS = 310_000;
export const ESSAIS_MAX = 10;
/** Anciennes données en clair (avant le coffre), reprises puis retirées. */
const ANCIEN_PREFIXE = "dgrhas:terrain:";

interface Chiffre {
  iv: Uint8Array;
  data: ArrayBuffer;
}
export interface MetaCoffre {
  sel: Uint8Array;
  tours: number;
  /** La clé des données, enfermée avec la clé tirée du code. */
  parCode: Chiffre;
  /**
   * La même, ouverte par l'empreinte (si activée). Deux façons, selon le téléphone :
   * - « secret » : le lecteur donne un secret tiré du doigt (WebAuthn PRF), qui l'enferme ;
   * - « verrou » : le lecteur ne sait pas donner de secret (beaucoup d'Android) : une clé propre à
   *   l'appareil, impossible à extraire, l'enferme, et ne sert qu'après que le téléphone a vérifié
   *   le doigt.
   */
  parEmpreinte?: Chiffre & { credential: Uint8Array; selPrf: Uint8Array; mode?: "secret" | "verrou"; cleAppareil?: CryptoKey };
  essais: number;
  /** Compte à qui appartient ce coffre (un autre compte ne l'ouvre pas). */
  utilisateur: string;
  /** Identifiant affiché (RG-001-BZ, ou l'adresse). */
  identifiant: string;
  /** Jour (AAAA-MM-JJ) après lequel l'appareil efface tout (fin de mission + 2 jours). */
  effacerApres?: string | null;
  /**
   * La DGRHAS a arrêté la mission alors que le coffre était fermé : à l'ouverture par le code (ou
   * le doigt), ce qui attend est envoyé, puis tout est effacé.
   */
  effacementDemande?: boolean;
  /** Identifiant de cet appareil (pour sa clé de secours). */
  appareil?: string;
  /** La clé des données, enfermée avec la clé de secours (gardée par le serveur). */
  parSecours?: Chiffre;
  /** Lignes qui attendent l'envoi (lu sans ouvrir le coffre : pas d'effacement qui les perdrait). */
  enAttente?: number;
  /** Dernier jour donné par le serveur (une date d'appareil très loin de lui est fausse). */
  dernierServeur?: string;
}

/** Événement : la mémoire de l'appareil est pleine, ce qui est saisi n'est plus gardé. */
export const MEMOIRE_PLEINE = "dgrhas:memoire-pleine";

const enc = new TextEncoder();
const dec = new TextDecoder();

function ouvrirBase(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(DONNEES);
      r.result.createObjectStore(META);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error ?? new Error("Mémoire de l’appareil indisponible."));
  });
}

let base: Promise<IDBDatabase> | null = null;
const db = () => (base ??= ouvrirBase());

function requete<T>(magasin: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((ok, ko) => {
        const t = d.transaction(magasin, mode);
        const r = f(t.objectStore(magasin));
        t.oncomplete = () => ok(r.result as T);
        t.onerror = () => ko(t.error ?? new Error("Écriture impossible sur l’appareil (mémoire pleine ?)."));
      }),
  );
}

export const lireMeta = () => requete<MetaCoffre | undefined>(META, "readonly", (s) => s.get("coffre")).catch(() => undefined);
const ecrireMeta = (m: MetaCoffre) => requete(META, "readwrite", (s) => s.put(m, "coffre"));
/**
 * Changer une partie du coffre, d'un seul coup (relu et réécrit dans la même opération). L'empreinte
 * s'enregistre pendant que la clé de secours arrive : avec l'ancienne copie réécrite, la clé de
 * secours était perdue, et un code oublié perdait tout (20/12/2026).
 */
const changerMeta = (plus: Partial<MetaCoffre>) =>
  requete(META, "readwrite", (s) => {
    const r = s.get("coffre") as IDBRequest<MetaCoffre | undefined>;
    r.onsuccess = () => {
      if (r.result) s.put({ ...r.result, ...plus }, "coffre");
    };
    return r;
  });

/* ------------------------------ Chiffrement ------------------------------ */

const aleatoire = (n: number) => crypto.getRandomValues(new Uint8Array(n));
/** Un identifiant au hasard (randomUUID manque sur les navigateurs Android anciens). */
const nouvelIdentifiant = () => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Array.from(aleatoire(16), (b) => b.toString(16).padStart(2, "0")).join(""));

async function cleDuCode(code: string, sel: Uint8Array, tours: number) {
  const base = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: sel as BufferSource, iterations: tours, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const cleBrute = (octets: ArrayBuffer | Uint8Array, usages: KeyUsage[] = ["encrypt", "decrypt"]) => crypto.subtle.importKey("raw", octets as BufferSource, { name: "AES-GCM" }, false, usages);

async function chiffrer(cle: CryptoKey, octets: Uint8Array | ArrayBuffer): Promise<Chiffre> {
  const iv = aleatoire(12);
  return { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, cle, octets as BufferSource) };
}
const dechiffrer = (cle: CryptoKey, c: Chiffre) => crypto.subtle.decrypt({ name: "AES-GCM", iv: c.iv as BufferSource }, cle, c.data);

/* ------------------------------ État en mémoire ------------------------------ */

/* ------------------------------ Une seule fenêtre à la fois ------------------------------ */
/*
 * L'application installée et un onglet du navigateur lisent le même coffre, chacun avec sa copie en
 * mémoire : le dernier à écrire effaçait la saisie de l'autre (20/12/2026). La fenêtre qui s'ouvre
 * prend la main ; l'autre écrit tout ce qu'elle a, se ferme, et le dit.
 */
const MAIN = "dgrhas-terrain";
/** Événement : le coffre vient d'être ouvert dans une autre fenêtre. */
export const OUVERT_AILLEURS = "dgrhas:ouvert-ailleurs";
let lacher: (() => void) | null = null;
let prise: Promise<void> | null = null;
let canal: BroadcastChannel | null = null;

/** Tenir le verrou tant que la fenêtre est ouverte (faux : une autre le tient encore). */
const tenir = (options: LockOptions) =>
  new Promise<boolean>((ok) => {
    let tenu = false;
    navigator.locks
      .request(MAIN, options, (v) => {
        ok((tenu = !!v));
        return v ? new Promise<void>((fin) => (lacher = fin)) : undefined;
      })
      // (pris par une autre fenêtre pendant que celle-ci dormait : plus rien ne s'écrit d'ici)
      .catch(() => (tenu ? fermerIci() : ok(false)));
  });
function prendreLaMain(): Promise<void> {
  if (typeof window === "undefined" || !navigator.locks || typeof BroadcastChannel === "undefined") return Promise.resolve();
  prise ??= (async () => {
    if (!canal) {
      canal = new BroadcastChannel(MAIN);
      canal.onmessage = () => void vider().then(fermerIci);
    }
    if (await tenir({ ifAvailable: true })) return;
    canal.postMessage("ouvre");
    const assez = new AbortController();
    const t = setTimeout(() => assez.abort(), 8000);
    const eu = await tenir({ signal: assez.signal });
    clearTimeout(t);
    if (!eu) await tenir({ steal: true });
  })();
  return prise;
}
function laisserLaMain() {
  lacher?.();
  lacher = null;
  prise = null;
}
function fermerIci() {
  const ouvert = !!cleDonnees;
  cleDonnees = null;
  brute = null;
  memoire.clear();
  imagesEnMemoire.clear();
  laisserLaMain();
  if (ouvert) window.dispatchEvent(new Event(OUVERT_AILLEURS));
  prevenir();
}

let cleDonnees: CryptoKey | null = null;
let brute: Uint8Array | null = null;
const memoire = new Map<string, unknown>();
const enAttente = new Map<string, ReturnType<typeof setTimeout>>();
const ecouteurs = new Set<() => void>();

/**
 * Ce que la page allège avant d'écrire (une liste commune à toutes les écoles n'est gardée qu'une fois)
 * et remet en lisant. Sans cela, chaque école portait sa copie : 170 Mo réécrits à chaque
 * synchronisation et 900 Mo de mémoire à l'ouverture, de quoi arrêter un petit téléphone (19/12/2026).
 */
interface Rangement {
  /** Lus avant tout le reste (ce que les autres partagent). */
  dAbord: string[];
  /** Le texte à écrire pour cette valeur. */
  texte: (cle: string, v: unknown) => string;
  /** La valeur lue, complétée. `reecrire` : l'enregistrement est encore à l'ancienne façon, trop lourd. */
  relire: (cle: string, v: unknown) => { v: unknown; reecrire?: boolean };
}
let rangement: Rangement | null = null;
export const reglerRangement = (r: Rangement) => {
  rangement = r;
};
/**
 * Juste après un effacement demandé par la DGRHAS : plus rien ne s'écrit (une page encore ouverte
 * ne doit pas réécrire ce qui vient d'être effacé), jusqu'à ce que la personne continue.
 */
let gele = false;
export const degeler = () => {
  gele = false;
};

export const estOuvert = () => !!cleDonnees;
export const surChangement = (f: () => void) => {
  ecouteurs.add(f);
  return () => void ecouteurs.delete(f);
};
const prevenir = () => ecouteurs.forEach((f) => f());

/** Lire une valeur du coffre ouvert (immédiat). */
export function lire<T>(cle: string): T | null {
  return (memoire.get(cle) as T | undefined) ?? null;
}

/** Les clés du coffre qui commencent ainsi (« ecole: »…). */
export const cles = (prefixe: string) => [...memoire.keys()].filter((k) => k.startsWith(prefixe));

/** Un texte est en train d'être tapé (pas un bouton, une liste ou une case à cocher). */
const enTrainDeTaper = () => {
  const a = document.activeElement;
  return a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && !["button", "checkbox", "file", "radio"].includes(a.type));
};
/**
 * Écrire (null efface) : la mémoire tout de suite, l'appareil (chiffré) peu après. `geste` : la personne
 * vient d'enregistrer, de toucher, de scanner : écrit aussitôt. Dans un lycée de 600 agents, un enfant
 * ajouté puis la page rechargée dans la seconde était perdu (20/12/2026).
 */
export function ecrire(cle: string, v: unknown, geste = false) {
  if (!cleDonnees || gele) return;
  if (v === null || v === undefined) memoire.delete(cle);
  else memoire.set(cle, v);
  clearTimeout(enAttente.get(cle));
  // (une école de 600 agents pèse plus d'un Mo : réécrite à la fin du mot, pas à chaque pause d'un doigt ;
  // quitter l'application écrit tout de suite)
  enAttente.set(
    cle,
    setTimeout(() => void enregistrer(cle), geste && !enTrainDeTaper() ? 20 : (tailles.get(cle) ?? 0) > 300_000 ? 1000 : 250),
  );
}
/** Le poids du dernier enregistrement de chaque clé, en caractères. */
const tailles = new Map<string, number>();

/** Les écritures d'un même enregistrement se suivent : jamais une ancienne version par-dessus la nouvelle. */
const ecritures = new Map<string, Promise<void>>();
function enregistrer(cle: string): Promise<void> {
  enAttente.delete(cle);
  const p = (ecritures.get(cle) ?? Promise.resolve())
    .then(() => ecrireUn(cle))
    .finally(() => {
      if (ecritures.get(cle) === p) ecritures.delete(cle);
    });
  ecritures.set(cle, p);
  return p;
}
async function ecrireUn(cle: string) {
  const k = cleDonnees;
  if (!k || gele) return;
  const v = memoire.get(cle);
  try {
    if (v === undefined) await requete(DONNEES, "readwrite", (s) => s.delete(cle));
    else {
      const texte = rangement ? rangement.texte(cle, v) : JSON.stringify(v);
      tailles.set(cle, texte.length);
      const c = await chiffrer(k, enc.encode(texte));
      // (tout effacé, ou le coffre fermé, pendant le chiffrement)
      if (gele || cleDonnees !== k) return;
      await requete(DONNEES, "readwrite", (s) => s.put(c, cle));
    }
  } catch {
    // Mémoire pleine : la valeur reste en mémoire tant que la page est ouverte. On le DIT tout de
    // suite (sinon, l'application fermée, la saisie serait perdue sans que personne le sache)
    if (typeof window !== "undefined") window.dispatchEvent(new Event(MEMOIRE_PLEINE));
  }
}

/* ------------------------------ Les images des papiers (à part) ------------------------------ */

const PIECE = "piece:";
/** Juste après « piece: » dans l'ordre des clés : les bornes pour les lire toutes, ou les laisser. */
const APRES_PIECE = "piece;";
/** L'image d'un papier pris sur place (un document scanné : sa première page) et le PDF s'il y en a un. */
export interface ImagePapier {
  image: string;
  pdf?: string;
}
/** Pas encore sur l'appareil (le temps de l'écrire, ou mémoire pleine) : on les lit d'ici. */
const imagesEnMemoire = new Map<string, ImagePapier>();
const imagesEnCours = new Set<Promise<void>>();

/** Ranger tout de suite les images d'un papier, chiffrées, hors de la fiche. */
export function garderImage(cle: string, v: ImagePapier) {
  imagesEnMemoire.set(cle, v);
  const p = ecrireImage(cle, v).finally(() => imagesEnCours.delete(p));
  imagesEnCours.add(p);
}
async function ecrireImage(cle: string, v: ImagePapier) {
  const k = cleDonnees;
  if (!k || gele) return;
  try {
    const c = await chiffrer(k, enc.encode(JSON.stringify(v)));
    if (gele || cleDonnees !== k) return;
    await requete(DONNEES, "readwrite", (s) => s.put(c, PIECE + cle));
    imagesEnMemoire.delete(cle);
  } catch {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(MEMOIRE_PLEINE));
  }
}
/** Lire les images d'un papier (null : introuvables sur l'appareil). */
export async function lireImage(cle: string): Promise<ImagePapier | null> {
  const ici = imagesEnMemoire.get(cle);
  if (ici) return ici;
  const k = cleDonnees;
  if (!k) return null;
  const c = await requete<Chiffre | undefined>(DONNEES, "readonly", (s) => s.get(PIECE + cle));
  return c ? (JSON.parse(dec.decode(await dechiffrer(k, c))) as ImagePapier) : null;
}
/**
 * Effacer les images qui ne servent plus (parties au serveur, retirées) : le téléphone garde la fiche et la
 * marque « déjà pris », pas les scans. Seulement celles qui ne servent plus depuis quelques secondes : jamais
 * celle qu'on vient de prendre, et la fiche a eu le temps de s'écrire sans elles.
 */
const DELAI_EFFACEMENT = 8_000;
let sansFiche = new Map<string, number>();
export async function nettoyerImages(servent: () => Set<string>) {
  const k = cleDonnees;
  if (!k || gele) return;
  try {
    const sur = (await requete<IDBValidKey[]>(DONNEES, "readonly", (s) => s.getAllKeys(IDBKeyRange.bound(PIECE, APRES_PIECE)))).map((k) => String(k).slice(PIECE.length));
    // (fermé entre-temps : les fiches ne sont plus en mémoire, toutes les images sembleraient inutiles)
    if (cleDonnees !== k) return;
    const gardees = servent();
    const t = Date.now();
    sansFiche = new Map([...sur, ...imagesEnMemoire.keys()].filter((k) => !gardees.has(k)).map((k) => [k, sansFiche.get(k) ?? t]));
    for (const [x, depuis] of sansFiche) {
      if (t - depuis < DELAI_EFFACEMENT) continue;
      imagesEnMemoire.delete(x);
      await requete(DONNEES, "readwrite", (s) => s.delete(PIECE + x));
    }
  } catch {
    /* refait à la prochaine synchronisation */
  }
}

/** Demander au navigateur de ne jamais effacer ces données pour faire de la place (Android). */
async function garderDurablement() {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* non disponible */
  }
}
/** Tout écrire maintenant (avant de fermer, d'effacer ou de verrouiller). */
export async function vider() {
  const liste = [...enAttente.keys()];
  liste.forEach((k) => clearTimeout(enAttente.get(k)));
  await Promise.all([...liste.map(enregistrer), ...ecritures.values(), rangerImagesRestantes()]);
}
/** Une image que l'appareil n'a pas pu écrire (mémoire pleine) est réessayée. */
async function rangerImagesRestantes() {
  await Promise.all(imagesEnCours);
  for (const [cle, v] of [...imagesEnMemoire]) await ecrireImage(cle, v);
}

/** Lus par petits lots : tout prendre d'un coup doublait la mémoire au moment le plus lourd. */
const LOT = 150;
async function chargerTout(k: CryptoKey) {
  const d = await db();
  const aReecrire: string[] = [];
  const poser = async (cle: string, c: Chiffre) => {
    try {
      const brut: unknown = JSON.parse(dec.decode(await dechiffrer(k, c)));
      const r = rangement ? rangement.relire(cle, brut) : { v: brut };
      memoire.set(cle, r.v);
      if (r.reecrire) aReecrire.push(cle);
    } catch {
      /* enregistrement abîmé : ignoré */
    }
  };
  memoire.clear();
  for (const cle of rangement?.dAbord ?? []) {
    const c = await requete<Chiffre | undefined>(DONNEES, "readonly", (s) => s.get(cle));
    if (c) await poser(cle, c);
  }
  // Tout, sauf les images des papiers (avant, puis après elles dans l'ordre des clés)
  for (const [bas, haut] of [["", PIECE], [APRES_PIECE, "\uffff"]]) {
    for (let dernier = bas; ; ) {
      const plage = IDBKeyRange.bound(dernier, haut, true, true);
      const [ks, vs] = await new Promise<[string[], Chiffre[]]>((ok, ko) => {
        const t = d.transaction(DONNEES, "readonly");
        const s = t.objectStore(DONNEES);
        const a = s.getAllKeys(plage, LOT);
        const b = s.getAll(plage, LOT);
        t.oncomplete = () => ok([a.result as string[], b.result as Chiffre[]]);
        t.onerror = () => ko(t.error);
      });
      await Promise.all(ks.map((cle, i) => (memoire.has(cle) ? null : poser(cle, vs[i]))));
      if (ks.length < LOT) break;
      dernier = ks[ks.length - 1];
    }
  }
  if (aReecrire.length) void alleger(aReecrire);
}
/** Les enregistrements faits à l'ancienne façon sont réécrits, plus légers, sans gêner le travail. */
async function alleger(cles: string[]) {
  const k = cleDonnees;
  // (la base du pays d'abord : elle libère la place dont les images ont besoin, à part)
  const pays = cles.filter((c) => c.startsWith("base:"));
  for (const liste of [pays, cles.filter((c) => !c.startsWith("base:"))]) {
    for (let i = 0; i < liste.length; i += 20) {
      if (!k || cleDonnees !== k || gele) return;
      await Promise.all(liste.slice(i, i + 20).map(enregistrer));
      await new Promise((r) => setTimeout(r, 40));
    }
    if (liste !== pays) continue;
    await rangerImagesRestantes();
    // (une image n'a pas pu être écrite à part : les fiches gardent la leur, on réessaiera)
    if (imagesEnMemoire.size) return;
  }
}

/** Reprendre les données gardées en clair avant le coffre, puis les retirer du navigateur. */
function reprendreAnciennes() {
  try {
    const anciennes: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      if (k.startsWith(ANCIEN_PREFIXE)) anciennes.push(k);
    }
    for (const k of anciennes) {
      try {
        ecrire(k.slice(ANCIEN_PREFIXE.length), JSON.parse(localStorage.getItem(k) ?? "null"));
      } catch {
        /* valeur illisible */
      }
      localStorage.removeItem(k);
    }
  } catch {
    /* stockage indisponible */
  }
}

/* ------------------------------ Créer, ouvrir, fermer ------------------------------ */

/** Code de l'appareil : 6 chiffres au moins (ou un mot de 6 caractères). */
export const codeAcceptable = (c: string) => c.trim().length >= 6;

/** Premier usage : le recenseur choisit son code ; le coffre est créé et ouvert. */
export async function creer(code: string, utilisateur: string, identifiant: string) {
  if (!codeAcceptable(code)) throw new Error("Le code doit avoir au moins 6 chiffres.");
  await prendreLaMain();
  const sel = aleatoire(16);
  brute = aleatoire(32);
  const cleCode = await cleDuCode(code.trim(), sel, TOURS);
  await requete(DONNEES, "readwrite", (s) => s.clear());
  await ecrireMeta({ sel, tours: TOURS, parCode: await chiffrer(cleCode, brute), essais: 0, utilisateur, identifiant, appareil: nouvelIdentifiant() });
  void garderDurablement();
  cleDonnees = await cleBrute(brute);
  gele = false;
  memoire.clear();
  reprendreAnciennes();
  prevenir();
  void preparerReprise();
}

/** Ouvrir avec le code. Un code faux compte un essai ; au 10e, tout est effacé. */
export async function ouvrirAvecCode(code: string): Promise<{ ok: true } | { ok: false; restants: number }> {
  const m = await lireMeta();
  if (!m) throw new Error("Rien n’est gardé sur cet appareil.");
  try {
    const k = await cleDuCode(code.trim(), m.sel, m.tours);
    brute = new Uint8Array(await dechiffrer(k, m.parCode));
  } catch {
    const essais = m.essais + 1;
    if (essais >= ESSAIS_MAX) {
      await effacerTout();
      return { ok: false, restants: 0 };
    }
    await changerMeta({ essais });
    return { ok: false, restants: ESSAIS_MAX - essais };
  }
  if (m.essais) await changerMeta({ essais: 0 });
  await prendreLaMain();
  cleDonnees = await cleBrute(brute);
  gele = false;
  await chargerTout(cleDonnees);
  reprendreAnciennes();
  void garderDurablement();
  prevenir();
  void preparerReprise();
  return { ok: true };
}

/* ------------------------------ Clé de secours (code oublié) ------------------------------ */

const versOctets = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** L'identifiant de l'appareil (créé avec le coffre ; ajouté aux coffres plus anciens). */
export async function identifiantAppareil(): Promise<string | null> {
  const m = await lireMeta();
  if (!m) return null;
  if (m.appareil) return m.appareil;
  const appareil = nouvelIdentifiant();
  await changerMeta({ appareil });
  return appareil;
}

/** Le coffre a-t-il sa clé de secours ? (sinon : la demander au serveur, avec le réseau) */
export const aSecours = async () => !!(await lireMeta())?.parSecours;

/** Enfermer aussi la clé des données avec la clé de secours donnée par le serveur (coffre ouvert). */
export async function enfermerSecours(cleB64: string) {
  const m = await lireMeta();
  if (!m || !brute) return;
  await changerMeta({ parSecours: await chiffrer(await cleBrute(versOctets(cleB64)), brute) });
}

/** Code oublié : ouvrir avec la clé de secours (rendue par le serveur contre le mot de passe). */
export async function ouvrirAvecSecours(cleB64: string) {
  const m = await lireMeta();
  if (!m?.parSecours) throw new Error("Cet appareil n’a pas de clé de secours.");
  try {
    brute = new Uint8Array(await dechiffrer(await cleBrute(versOctets(cleB64)), m.parSecours));
  } catch {
    throw new Error("La clé de secours ne correspond pas à cet appareil : appelez la DGRHAS.");
  }
  await changerMeta({ essais: 0 });
  await prendreLaMain();
  cleDonnees = await cleBrute(brute);
  gele = false;
  await chargerTout(cleDonnees);
  void garderDurablement();
  prevenir();
  void preparerReprise();
}

/** Le nombre de lignes qui attendent l'envoi (gardé à part : lu même coffre fermé). */
export async function noterEnAttente(n: number) {
  const m = await lireMeta();
  if (m && m.enAttente !== n) await changerMeta({ enAttente: n });
}

/** Le jour donné par le serveur (pour reconnaître une date d'appareil fausse). */
export async function noterServeur(jour: string) {
  const m = await lireMeta();
  if (m && m.dernierServeur !== jour) await changerMeta({ dernierServeur: jour });
}

/** Changer le code (le coffre doit être ouvert) : l'empreinte reste valable. */
export async function changerCode(code: string) {
  const m = await lireMeta();
  if (!m || !brute) throw new Error("Ouvrez d’abord les données de l’appareil.");
  if (!codeAcceptable(code)) throw new Error("Le code doit avoir au moins 6 chiffres.");
  const sel = aleatoire(16);
  await changerMeta({ sel, tours: TOURS, parCode: await chiffrer(await cleDuCode(code.trim(), sel, TOURS), brute), essais: 0 });
}

/* ------------------------------ Reprise sans code (moins de 5 minutes) ------------------------------ */

/**
 * Page actualisée, application quittée un instant, mauvais geste : pas de code à retaper si l'on
 * revient en moins de 5 minutes. La clé des données est alors enfermée avec une clé propre à
 * l'appareil (impossible à extraire du navigateur), à côté de l'heure où l'appareil a été vu
 * ouvert pour la dernière fois. Plus de 5 minutes dehors, ou « Verrouiller » : la reprise est
 * oubliée, il faut le code ou le doigt.
 */
export const REPRISE_MS = 5 * 60_000;
interface Reprise {
  cle: CryptoKey;
  enferme: Chiffre;
  utilisateur: string;
  vu: number;
}
const lireReprise = () => requete<Reprise | undefined>(META, "readonly", (s) => s.get("reprise")).catch(() => undefined);
const oublierReprise = () => requete(META, "readwrite", (s) => s.delete("reprise")).catch(() => undefined);

async function preparerReprise() {
  try {
    const m = await lireMeta();
    if (!m || !brute) return;
    const cle = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const r: Reprise = { cle, enferme: await chiffrer(cle, brute), utilisateur: m.utilisateur, vu: Date.now() };
    // (verrouillé entre-temps : pas de reprise)
    if (!cleDonnees) return;
    await requete(META, "readwrite", (s) => s.put(r, "reprise"));
  } catch {
    /* pas de reprise : le code sera demandé */
  }
}

/** L'appareil est ouvert et regardé maintenant (appelé régulièrement, et en quittant la page). */
export async function noterVu() {
  if (!cleDonnees) return;
  const r = await lireReprise();
  if (!r) return void preparerReprise();
  if (!cleDonnees) return;
  await requete(META, "readwrite", (s) => s.put({ ...r, vu: Date.now() }, "reprise")).catch(() => undefined);
}

/** Rouvrir sans code si l'appareil a été quitté il y a moins de 5 minutes. */
export async function reprendre(utilisateur: string): Promise<boolean> {
  if (cleDonnees) return true;
  const r = await lireReprise();
  if (!r) return false;
  const ecart = Date.now() - r.vu;
  if (r.utilisateur !== utilisateur || ecart > REPRISE_MS || ecart < -60_000) {
    await oublierReprise();
    return false;
  }
  try {
    brute = new Uint8Array(await dechiffrer(r.cle, r.enferme));
  } catch {
    await oublierReprise();
    return false;
  }
  await prendreLaMain();
  cleDonnees = await cleBrute(brute);
  gele = false;
  await chargerTout(cleDonnees);
  reprendreAnciennes();
  prevenir();
  await noterVu();
  return true;
}

/** Fermer (verrouiller) : la mémoire est vidée, il faudra le code ou le doigt. */
export async function verrouiller() {
  await vider();
  cleDonnees = null;
  brute = null;
  memoire.clear();
  imagesEnMemoire.clear();
  laisserLaMain();
  // (après : plus rien ne peut la recréer, la clé n'est plus en mémoire)
  await oublierReprise();
  prevenir();
}

/** Tout effacer de l'appareil (fin de mission, effacement à distance, 10 codes faux). */
export async function effacerTout() {
  enAttente.forEach((t) => clearTimeout(t));
  enAttente.clear();
  cleDonnees = null;
  brute = null;
  memoire.clear();
  imagesEnMemoire.clear();
  try {
    await requete(DONNEES, "readwrite", (s) => s.clear());
    await requete(META, "readwrite", (s) => s.clear());
  } catch {
    /* base indisponible */
  }
  try {
    const anciennes: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      if (k.startsWith(ANCIEN_PREFIXE)) anciennes.push(k);
    }
    anciennes.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* stockage indisponible */
  }
  prevenir();
}

/**
 * Effacement demandé par la DGRHAS (25/11/2026) : les DONNÉES de l'appareil sont effacées (base
 * téléchargée, écoles, lignes, photos, positions), mais le compte continue et le code reste le même.
 * À l'ouverture suivante, le coffre est vide : la base se télécharge de nouveau. On vérifie que la
 * mémoire est bien vide ; sinon, tout est effacé (code compris).
 */
export async function effacerDonnees(): Promise<boolean> {
  gele = true;
  enAttente.forEach((t) => clearTimeout(t));
  enAttente.clear();
  memoire.clear();
  imagesEnMemoire.clear();
  let vide = false;
  try {
    await requete(DONNEES, "readwrite", (s) => s.clear());
    vide = (await requete<number>(DONNEES, "readonly", (s) => s.count())) === 0;
    await changerMeta({ effacementDemande: false, enAttente: 0 });
  } catch {
    vide = false;
  }
  try {
    const anciennes: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      if (k.startsWith(ANCIEN_PREFIXE)) anciennes.push(k);
    }
    anciennes.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* stockage indisponible */
  }
  if (!vide) await effacerTout();
  prevenir();
  return vide;
}

/** Nombre d'enregistrements gardés sur l'appareil (0 après un effacement). */
export const nombreEnregistrements = () => requete<number>(DONNEES, "readonly", (s) => s.count()).catch(() => -1);

/* ------------------------------ Effacement demandé par la DGRHAS ------------------------------ */

let avantEffacement: (() => Promise<void>) | null = null;
/** La page du terrain dit comment envoyer ce qui attend, avant que tout soit effacé. */
export const surAvantEffacement = (f: () => Promise<void>) => {
  avantEffacement = f;
};
/** Envoyer ce qui attend (seulement si le coffre est ouvert : sinon rien n'est lisible). */
export async function envoyerAvantEffacement() {
  if (!avantEffacement || !estOuvert()) return;
  try {
    await avantEffacement();
  } catch {
    /* ce qui ne part pas est perdu */
  }
}
/** Coffre fermé : la demande est gardée ; elle s'exécutera à l'ouverture. */
export async function marquerEffacement() {
  const m = await lireMeta();
  if (m && !m.effacementDemande) await changerMeta({ effacementDemande: true });
}

/** Garder le jour de l'effacement automatique (lu sans ouvrir le coffre). */
export async function fixerEffacement(jour: string | null) {
  const m = await lireMeta();
  if (m && m.effacerApres !== jour) await changerMeta({ effacerApres: jour });
}

const plusJours = (jour: string, n: number) => {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * La mission est finie (date d'effacement passée) : on efface, SAUF
 * - si des lignes attendent encore l'envoi (elles partiront d'abord ; au-delà de 30 jours après la
 *   fin, on efface quand même : l'appareil est sans doute perdu) ;
 * - si la date de l'appareil semble fausse (plus de 45 jours après le dernier jour donné par le
 *   serveur : une horloge mal réglée ne doit pas tout effacer).
 */
export async function effacerSiMissionFinie(): Promise<boolean | "a_envoyer"> {
  const m = await lireMeta();
  const aujourdhui = new Date().toISOString().slice(0, 10);
  if (!m?.effacerApres || aujourdhui <= m.effacerApres) return false;
  if (m.dernierServeur && aujourdhui > plusJours(m.dernierServeur, 45)) return false;
  if ((m.enAttente ?? 0) > 0 && aujourdhui <= plusJours(m.effacerApres, 30)) return "a_envoyer";
  await effacerTout();
  return true;
}

/** La mission est-elle finie (date d'effacement passée) ? */
export async function missionFinie() {
  const m = await lireMeta();
  return !!m?.effacerApres && new Date().toISOString().slice(0, 10) > m.effacerApres;
}

/* ------------------------------ Empreinte digitale ------------------------------ */

/** L'appareil a-t-il un lecteur (empreinte, visage, code de l'écran) utilisable ici ? */
export async function lecteurDisponible(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== "undefined" && !!window.isSecureContext && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

interface ResultatPrf {
  prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } };
}

/** Les refus du lecteur (doigt annulé, délai dépassé…) : en français, jamais le message du navigateur. */
function enFrancais(e: unknown): Error {
  const nom = (e as DOMException)?.name;
  if (nom === "NotAllowedError" || nom === "AbortError") return new Error("Empreinte annulée ou non reconnue : réessayez, ou tapez votre code.");
  if (nom === "InvalidStateError") return new Error("Cette empreinte est déjà enregistrée pour ce site : retirez-la, puis réactivez-la.");
  if (nom === "NotSupportedError" || nom === "SecurityError") return new Error("Ce téléphone ne permet pas l’empreinte pour ce site : le code suffit.");
  return e instanceof Error && /[éèàù’]/.test(e.message) ? e : new Error("L’empreinte n’a pas fonctionné : tapez votre code.");
}

/** Le téléphone vérifie le doigt (et donne le secret, s'il sait). */
async function verifierDoigt(credential: Uint8Array, selPrf: Uint8Array): Promise<ArrayBuffer | null> {
  const a = (await navigator.credentials.get({
    publicKey: {
      challenge: aleatoire(32),
      rpId: location.hostname,
      allowCredentials: [{ type: "public-key", id: credential as BufferSource }],
      userVerification: "required",
      timeout: 60_000,
      extensions: { prf: { eval: { first: selPrf as BufferSource } } } as AuthenticationExtensionsClientInputs,
    },
  }).catch((e: unknown) => {
    throw enFrancais(e);
  })) as PublicKeyCredential | null;
  if (!a) throw new Error("Empreinte non reconnue : réessayez, ou tapez votre code.");
  const r = a.getClientExtensionResults() as ResultatPrf | undefined;
  return r?.prf?.results?.first ?? null;
}

/**
 * Activer l'empreinte (coffre ouvert). L'appareil crée une clé d'accès liée au doigt. S'il sait en
 * tirer un secret, ce secret enferme la clé des données ; sinon, une clé propre à l'appareil
 * (impossible à extraire) l'enferme, et ne sert qu'après la vérification du doigt. Rien ne part
 * au serveur.
 */
export async function activerEmpreinte() {
  const m = await lireMeta();
  if (!m || !brute) throw new Error("Ouvrez d’abord les données de l’appareil.");
  if (!(await lecteurDisponible())) throw new Error("Cet appareil n’a pas de lecteur d’empreinte utilisable : le code suffit.");
  const selPrf = aleatoire(32);
  const c = (await navigator.credentials.create({
    publicKey: {
      challenge: aleatoire(32),
      rp: { name: "SIGRHAS-MEPPSA", id: location.hostname },
      user: { id: aleatoire(16) as BufferSource, name: m.identifiant, displayName: m.identifiant },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      // (une « clé d'accès » : c'est elle qui sait donner un secret sur la plupart des téléphones)
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      timeout: 60_000,
      extensions: { prf: { eval: { first: selPrf as BufferSource } } } as AuthenticationExtensionsClientInputs,
    },
  }).catch((e: unknown) => {
    throw enFrancais(e);
  })) as PublicKeyCredential | null;
  if (!c) throw new Error("Empreinte non enregistrée.");
  const credential = new Uint8Array(c.rawId);
  const r = c.getClientExtensionResults() as ResultatPrf;
  // Le secret tout de suite (certains téléphones), sinon en demandant le doigt une fois
  let secret: ArrayBuffer | null = r.prf?.results?.first ?? null;
  if (!secret && r.prf?.enabled !== false) {
    try {
      secret = await verifierDoigt(credential, selPrf);
    } catch {
      secret = null;
    }
  }
  if (secret) {
    await changerMeta({ parEmpreinte: { ...(await chiffrer(await cleBrute(secret), brute)), credential, selPrf, mode: "secret" } });
    return;
  }
  // Pas de secret : le verrou de l'appareil
  const cleAppareil = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await changerMeta({ parEmpreinte: { ...(await chiffrer(cleAppareil, brute)), credential, selPrf, mode: "verrou", cleAppareil } });
}

export async function retirerEmpreinte() {
  const m = await lireMeta();
  if (m?.parEmpreinte) await changerMeta({ parEmpreinte: undefined });
}

/** Ouvrir avec le doigt. */
export async function ouvrirAvecEmpreinte() {
  const m = await lireMeta();
  if (!m?.parEmpreinte) throw new Error("L’empreinte n’est pas activée sur cet appareil.");
  const e = m.parEmpreinte;
  const secret = await verifierDoigt(e.credential, e.selPrf);
  if (e.mode === "verrou") {
    if (!e.cleAppareil) throw new Error("L’empreinte doit être activée de nouveau : tapez votre code.");
    brute = new Uint8Array(await dechiffrer(e.cleAppareil, e));
  } else {
    if (!secret) throw new Error("Ce téléphone n’a pas donné le secret de l’empreinte : tapez votre code, puis réactivez l’empreinte.");
    brute = new Uint8Array(await dechiffrer(await cleBrute(secret), e));
  }
  if (m.essais) await changerMeta({ essais: 0 });
  await prendreLaMain();
  cleDonnees = await cleBrute(brute);
  gele = false;
  await chargerTout(cleDonnees);
  reprendreAnciennes();
  prevenir();
  void preparerReprise();
}
