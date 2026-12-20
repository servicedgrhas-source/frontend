/*
 * Le scanner de documents du recensement (DG, 15/12/2026) : on photographie les pages d'un papier,
 * chaque page est coupée, redressée et nettoyée comme au scanner, et le tout devient UN PDF.
 *
 * - OpenCV (10 Mo) travaille dans /outils/scanner-travailleur.js, à part de la page ;
 * - il est pris une fois, avec la base (« garderScanner »), et gardé sur l'appareil : il marche
 *   ensuite sans réseau ;
 * - sans l'outil (pas encore pris, appareil trop ancien), les pages restent de simples photos,
 *   assemblées quand même en un PDF.
 */

export type Point = { x: number; y: number };

const FICHIERS = ["/outils/scanner-travailleur.js", "/outils/opencv-4.10.0.js"];
// (le même nom que dans sw.js ; changer le numéro reprend les outils)
const CACHE = "sigrhas-outils-6";

/** Prendre l'outil sur l'appareil (avec la base) : rien si déjà là. */
export async function garderScanner(): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    const c = await caches.open(CACHE);
    // (« reload » : jamais une ancienne copie du navigateur)
    for (const f of FICHIERS) if (!(await c.match(f))) await c.add(new Request(f, { cache: "reload" }));
    return true;
  } catch {
    return false;
  }
}

let travailleur: Worker | null = null;
let suivant = 1;
let repos: ReturnType<typeof setTimeout> | undefined;
/** Sans travail depuis une minute et demie, l'outil est fermé : il rend sa mémoire au téléphone (20/12/2026). */
function arreterOutil() {
  clearTimeout(repos);
  travailleur?.terminate();
  travailleur = null;
  pret = null;
  const restants = [...attentes.values()];
  attentes.clear();
  for (const a of restants) a.ko(new Error("Le scanner n’a pas répondu."));
}
const attentes = new Map<number, { ok: (v: Record<string, unknown>) => void; ko: (e: Error) => void }>();

function appeler(type: string, donnees: Record<string, unknown> = {}, transfert: Transferable[] = []): Promise<Record<string, unknown>> {
  if (!travailleur) {
    travailleur = new Worker(FICHIERS[0]);
    travailleur.onmessage = (e: MessageEvent<{ id: number; ok: boolean; erreur?: string }>) => {
      const a = attentes.get(e.data.id);
      attentes.delete(e.data.id);
      if (!a) return;
      if (e.data.ok) a.ok(e.data as unknown as Record<string, unknown>);
      else a.ko(new Error(e.data.erreur || "Le scanner n’a pas pu traiter la page."));
    };
    travailleur.onerror = () => {
      for (const a of attentes.values()) a.ko(new Error("Le scanner ne s’est pas ouvert."));
      attentes.clear();
      travailleur?.terminate();
      travailleur = null;
    };
  }
  const id = suivant++;
  clearTimeout(repos);
  return new Promise<Record<string, unknown>>((ok, ko) => {
    // (un téléphone à court de mémoire arrête l'outil sans prévenir : on n'attend pas sans fin)
    const trop = setTimeout(() => {
      attentes.delete(id);
      ko(new Error("Le scanner n’a pas répondu."));
      arreterOutil();
    }, 60_000);
    const fini = () => {
      clearTimeout(trop);
      clearTimeout(repos);
      if (!attentes.size) repos = setTimeout(arreterOutil, 90_000);
    };
    attentes.set(id, {
      ok: (v) => {
        fini();
        ok(v);
      },
      ko: (e) => {
        fini();
        ko(e);
      },
    });
    travailleur!.postMessage({ id, type, ...donnees }, transfert);
  });
}

let pret: Promise<boolean> | null = null;
/** L'outil est-il utilisable ici ? (une minute au plus : sinon, de simples photos) */
export function scannerPret(): Promise<boolean> {
  pret ??= Promise.race([appeler("pret").then(() => true), new Promise<boolean>((ok) => setTimeout(() => ok(false), 60_000))]).catch(() => false);
  void pret.then((oui) => {
    if (!oui) pret = null;
  });
  return pret;
}

/** La photo, réduite (le grand côté à « max » points), dans un canevas. */
export async function enCanevas(f: Blob, max: number): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(f);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c;
}

/** Une image déjà prête (adresse « data: ») dans un canevas ; la sécurité du site interdit de la lire avec « fetch ». */
export async function canevasDe(image: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = image;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return c;
}

/** Une copie plus petite (le grand côté à « max » points). */
export function reduire(c: HTMLCanvasElement, max: number): HTMLCanvasElement {
  const k = Math.min(1, max / Math.max(c.width, c.height));
  const p = document.createElement("canvas");
  p.width = Math.max(1, Math.round(c.width * k));
  p.height = Math.max(1, Math.round(c.height * k));
  const g = p.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(c, 0, 0, p.width, p.height);
  return p;
}

/** Le détail gardé de la photo : moins sur un téléphone qui a peu de mémoire (20/12/2026). */
export function detailPhoto(): number {
  const go = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return go === undefined ? 2400 : go <= 2 ? 2000 : go <= 3 ? 2400 : 2800;
}

const imageDe = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height);

/** Les coins de la feuille dans la photo (null : pas trouvés, on prend toute la photo). */
export async function trouverFeuille(photo: HTMLCanvasElement): Promise<Point[] | null> {
  const petit = reduire(photo, 600);
  const k = petit.width / photo.width;
  const r = await appeler("detecter", { image: imageDe(petit) });
  const coins = r.coins as Point[] | null;
  return coins ? coins.map((p) => ({ x: p.x / k, y: p.y / k })) : null;
}

/** Les coins par défaut : la photo entière (en retrait, une feuille qui la remplit perdait ses bords). */
export const coinsParDefaut = (c: HTMLCanvasElement): Point[] => [
  { x: 0, y: 0 },
  { x: c.width, y: 0 },
  { x: c.width, y: c.height },
  { x: 0, y: c.height },
];

export interface PageRedressee {
  canevas: HTMLCanvasElement;
  /** La photo paraît floue, ou trop sombre : à vérifier avant de la garder. */
  doute: "floue" | "sombre" | null;
}

/** Couper, redresser, nettoyer : la page « comme scannée » (brut : sans nettoyage, la photo telle quelle). */
export async function redresserPage(photo: HTMLCanvasElement, coins: Point[], brut = false): Promise<PageRedressee> {
  const img = imageDe(photo);
  // Un cheveu à l'intérieur de la feuille (un demi pour cent) : la table ne dessine plus de trait autour.
  // Un coin posé sur le bord de la photo y reste : la feuille continue peut-être au-delà
  const [mx, my] = [coins.reduce((s, p) => s + p.x, 0) / 4, coins.reduce((s, p) => s + p.y, 0) / 4];
  const auBord = (p: Point) => p.x < 3 || p.y < 3 || p.x > photo.width - 3 || p.y > photo.height - 3;
  const dedans = coins.map((p) => (auBord(p) ? p : { x: p.x + (mx - p.x) * 0.01, y: p.y + (my - p.y) * 0.01 }));
  const r = await appeler("redresser", { image: img, coins: dedans, brut }, [img.data.buffer]);
  const sortie = r.image as ImageData;
  const c = document.createElement("canvas");
  c.width = sortie.width;
  c.height = sortie.height;
  c.getContext("2d")!.putImageData(sortie, 0, 0);
  const { nettete, clarte } = r as { nettete?: number; clarte?: number };
  return { canevas: c, doute: (clarte ?? 255) < 60 ? "sombre" : (nettete ?? 1) < 0.028 ? "floue" : null };
}

/** Sans l'outil, ou s'il n'y arrive pas : la photo coupée au plus près des coins. */
export function couperPhoto(photo: HTMLCanvasElement, coins: Point[]): HTMLCanvasElement {
  const xs = coins.map((p) => p.x);
  const ys = coins.map((p) => p.y);
  const [x, y] = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys))];
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(Math.min(photo.width, Math.max(...xs)) - x));
  c.height = Math.max(1, Math.round(Math.min(photo.height, Math.max(...ys)) - y));
  c.getContext("2d")!.drawImage(photo, -x, -y);
  return reduire(c, 1700);
}

/** Une vignette légère : montrée à la place de la page entière, elle est nette et ne pèse rien en mémoire. */
export const vignette = async (image: string) => reduire(reduire(await canevasDe(image), 500), 160).toDataURL("image/jpeg", 0.7);

/** Une copie tournée de « tour » quarts de tour (vers la droite). */
export function tourner(c: HTMLCanvasElement, tour: number): HTMLCanvasElement {
  if (!(tour % 4)) return c;
  const t = document.createElement("canvas");
  const debout = tour % 2 === 0;
  t.width = debout ? c.width : c.height;
  t.height = debout ? c.height : c.width;
  const g = t.getContext("2d")!;
  g.translate(t.width / 2, t.height / 2);
  g.rotate((tour * Math.PI) / 2);
  g.drawImage(c, -c.width / 2, -c.height / 2);
  return t;
}

const octets = (dataUrl: string) => {
  const b = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const o = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
  return o;
};

const enBase64 = (o: Uint8Array) => {
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * Le PDF des pages (A4, chaque page posée entière au milieu ; une page couchée donne une feuille
 * couchée). Écrit à la main : des images JPEG telles quelles (DCTDecode), sans bibliothèque. Une page
 * tournée l'est par le PDF, sans refaire son image (« tour » : quarts de tour vers la droite).
 */
export function pdfDesPages(pages: { jpeg: string; largeur: number; hauteur: number; tour?: number }[]): string {
  const morceaux: Uint8Array[] = [];
  const decalages: number[] = [];
  let taille = 0;
  const texte = new TextEncoder();
  const mettre = (x: string | Uint8Array) => {
    const o = typeof x === "string" ? texte.encode(x) : x;
    morceaux.push(o);
    taille += o.length;
  };
  const objet = (n: number, corps: string) => {
    decalages[n] = taille;
    mettre(`${n} 0 obj\n${corps}\nendobj\n`);
  };
  mettre("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length;
  // 1 catalogue, 2 pages, puis par page : feuille, contenu, image
  const feuille = (i: number) => 3 + i * 3;
  objet(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objet(2, `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${feuille(i)} 0 R`).join(" ")}] >>`);
  pages.forEach((p, i) => {
    const tour = (p.tour ?? 0) % 4;
    const [vl, vh] = tour % 2 ? [p.hauteur, p.largeur] : [p.largeur, p.hauteur];
    const [pl, ph] = vl > vh ? [841.89, 595.28] : [595.28, 841.89];
    const k = Math.min(pl / vl, ph / vh);
    const [l, h] = [vl * k, vh * k];
    const [x, y] = [(pl - l) / 2, (ph - h) / 2];
    // (où va l'image : droite, un quart à droite, retournée, un quart à gauche)
    const place = [
      [l, 0, 0, h, x, y],
      [0, -h, l, 0, x, y + h],
      [-l, 0, 0, -h, x + l, y + h],
      [0, h, -l, 0, x + l, y],
    ][tour];
    const dessin = `q ${place.map((v) => v.toFixed(2)).join(" ")} cm /Im0 Do Q`;
    objet(feuille(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pl} ${ph}] /Resources << /XObject << /Im0 ${feuille(i) + 2} 0 R >> >> /Contents ${feuille(i) + 1} 0 R >>`);
    objet(feuille(i) + 1, `<< /Length ${dessin.length} >>\nstream\n${dessin}\nendstream`);
    const img = octets(p.jpeg);
    decalages[feuille(i) + 2] = taille;
    mettre(`${feuille(i) + 2} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.largeur} /Height ${p.hauteur} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`);
    mettre(img);
    mettre("\nendstream\nendobj\n");
  });
  const total = 3 + n * 3;
  const xref = taille;
  mettre(`xref\n0 ${total}\n0000000000 65535 f \n${Array.from({ length: total - 1 }, (_, i) => `${String(decalages[i + 1]).padStart(10, "0")} 00000 n \n`).join("")}`);
  mettre(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const tout = new Uint8Array(taille);
  let o = 0;
  for (const m of morceaux) {
    tout.set(m, o);
    o += m.length;
  }
  return `data:application/pdf;base64,${enBase64(tout)}`;
}
