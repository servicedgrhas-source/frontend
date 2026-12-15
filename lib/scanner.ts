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
const CACHE = "sigrhas-outils-4";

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
  return new Promise((ok, ko) => {
    attentes.set(id, { ok, ko });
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

const imageDe = (c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(0, 0, c.width, c.height);

/** Les coins de la feuille dans la photo (null : pas trouvés, on prend presque toute la photo). */
export async function trouverFeuille(photo: HTMLCanvasElement): Promise<Point[] | null> {
  const k = Math.min(1, 600 / Math.max(photo.width, photo.height));
  const petit = document.createElement("canvas");
  petit.width = Math.round(photo.width * k);
  petit.height = Math.round(photo.height * k);
  petit.getContext("2d")!.drawImage(photo, 0, 0, petit.width, petit.height);
  const r = await appeler("detecter", { image: imageDe(petit) });
  const coins = r.coins as Point[] | null;
  return coins ? coins.map((p) => ({ x: p.x / k, y: p.y / k })) : null;
}

/** Les coins par défaut : la photo entière, un peu en retrait. */
export const coinsParDefaut = (c: HTMLCanvasElement): Point[] => {
  const m = Math.round(Math.min(c.width, c.height) * 0.04);
  return [
    { x: m, y: m },
    { x: c.width - m, y: m },
    { x: c.width - m, y: c.height - m },
    { x: m, y: c.height - m },
  ];
};

/** Couper, redresser, nettoyer : la page « comme scannée ». */
export async function redresserPage(photo: HTMLCanvasElement, coins: Point[]): Promise<HTMLCanvasElement> {
  const img = imageDe(photo);
  const r = await appeler("redresser", { image: img, coins }, [img.data.buffer]);
  const sortie = r.image as ImageData;
  const c = document.createElement("canvas");
  c.width = sortie.width;
  c.height = sortie.height;
  c.getContext("2d")!.putImageData(sortie, 0, 0);
  return c;
}

/** Une page tournée d'un quart de tour (à droite). */
export function tourner(c: HTMLCanvasElement): HTMLCanvasElement {
  const t = document.createElement("canvas");
  t.width = c.height;
  t.height = c.width;
  const g = t.getContext("2d")!;
  g.translate(t.width, 0);
  g.rotate(Math.PI / 2);
  g.drawImage(c, 0, 0);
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
 * couchée). Écrit à la main : des images JPEG telles quelles (DCTDecode), sans bibliothèque.
 */
export function pdfDesPages(pages: { jpeg: string; largeur: number; hauteur: number }[]): string {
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
    const couchee = p.largeur > p.hauteur;
    const [pl, ph] = couchee ? [841.89, 595.28] : [595.28, 841.89];
    const k = Math.min(pl / p.largeur, ph / p.hauteur);
    const [l, h] = [p.largeur * k, p.hauteur * k];
    const dessin = `q ${l.toFixed(2)} 0 0 ${h.toFixed(2)} ${((pl - l) / 2).toFixed(2)} ${((ph - h) / 2).toFixed(2)} cm /Im0 Do Q`;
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
