"use client";

/*
 * L'écran du scanner de documents (DG, 15/12/2026) : page après page, la feuille est trouvée dans
 * la photo (ronds verts sur ses coins, à déplacer au doigt), redressée, nettoyée ; « Page suivante »
 * ou « Terminer », et le tout part en un seul PDF.
 */
import { Camera, Check, Loader2, Plus, RotateCw, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { useRetourTelephone } from "@/lib/retour-telephone";
import { createPortal } from "react-dom";
import { AppareilPhoto } from "@/components/recensement/appareil-photo";
import { Bouton } from "@/components/ui";
import { coinsParDefaut, enCanevas, pdfDesPages, redresserPage, scannerPret, tourner, trouverFeuille, type Point } from "@/lib/scanner";

export interface DocumentScanne {
  /** La première page (JPEG), pour la vignette. */
  image: string;
  /** Le PDF de toutes les pages, en texte. */
  pdf: string;
  pages: number;
}

type Page = { canevas: HTMLCanvasElement; apercu: string };

const apercuDe = (c: HTMLCanvasElement) => c.toDataURL("image/jpeg", 0.6);

/** L'appareil photo s'ouvre tout de suite, puis chaque page passe par le cadrage. */
export function Scanner({ titre, fermer, termine }: { titre: string; fermer: () => void; termine: (d: DocumentScanne) => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [vue, setVue] = useState(0);
  // La photo en cours de cadrage
  const [cadre, setCadre] = useState<{ photo: HTMLCanvasElement; apercu: string; coins: Point[] } | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [outil, setOutil] = useState<boolean | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [abandon, setAbandon] = useState(false);
  // L'appareil photo, dans l'application (19/12/2026)
  const [appareil, setAppareil] = useState(true);

  const ajouterPhoto = async (f: File) => {
    setErreur(null);
    setOccupe("Préparation de la page…");
    try {
      const photo = await enCanevas(f, 2000);
      const ok = await scannerPret();
      setOutil(ok);
      if (!ok) {
        // Sans l'outil : la photo telle quelle devient la page
        const page = await enCanevas(f, 1600);
        setPages((p) => [...p, { canevas: page, apercu: apercuDe(page) }]);
        setVue(pages.length);
        return;
      }
      setOccupe("Recherche de la feuille…");
      const coins = (await trouverFeuille(photo).catch(() => null)) ?? coinsParDefaut(photo);
      const petit = await enCanevas(await new Promise<Blob>((ok2) => photo.toBlob((b) => ok2(b!), "image/jpeg", 0.8)), 1000);
      setCadre({ photo, apercu: petit.toDataURL("image/jpeg", 0.8), coins });
    } catch {
      setErreur("Cette photo n’a pas pu être lue : reprenez-la.");
    } finally {
      setOccupe(null);
    }
  };

  const validerPage = async () => {
    if (!cadre) return;
    setOccupe("La page se prépare comme au scanner…");
    try {
      const page = await redresserPage(cadre.photo, cadre.coins);
      setPages((p) => [...p, { canevas: page, apercu: apercuDe(page) }]);
      setVue(pages.length);
      setCadre(null);
    } catch {
      setErreur("La page n’a pas pu être préparée : reprenez la photo.");
    } finally {
      setOccupe(null);
    }
  };

  const tournerPage = (i: number) =>
    setPages((p) =>
      p.map((x, j) => {
        if (j !== i) return x;
        const c = tourner(x.canevas);
        return { canevas: c, apercu: apercuDe(c) };
      }),
    );

  const retirerPage = (i: number) => {
    setPages((p) => p.filter((_, j) => j !== i));
    setVue((v) => Math.max(0, Math.min(v, pages.length - 2)));
  };

  const terminer = () => {
    setOccupe("Le document se prépare…");
    // (laisser l'écran afficher le message avant le calcul)
    setTimeout(() => {
      const jpegs = pages.map((p) => ({ jpeg: p.canevas.toDataURL("image/jpeg", 0.62), largeur: p.canevas.width, hauteur: p.canevas.height }));
      termine({ image: pages[0].apercu, pdf: pdfDesPages(jpegs), pages: pages.length });
    }, 30);
  };

  const prendre = () => setAppareil(true);
  // Le retour du téléphone fait comme la croix ; pendant la photo, c'est l'appareil qui se ferme
  const quitter = () => (pages.length || cadre ? setAbandon(true) : fermer());
  useRetourTelephone(!appareil, quitter, true);
  const page = pages[vue];

  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-zinc-100">
      <div className="flex items-center gap-2 bg-nuit px-3 py-2.5 text-white">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{titre}</div>
          <div className="text-[12px] text-zinc-300">{cadre ? `Page ${pages.length + 1}` : `${pages.length} page(s)`}</div>
        </div>
        <button type="button" aria-label="Fermer le scanner" onClick={quitter} className="cursor-pointer rounded-full p-2 hover:bg-white/10">
          <X className="size-6" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3">
        {occupe ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-[15px] text-zinc-700">
            <Loader2 className="size-10 animate-spin text-marque-600" />
            {occupe}
            {outil === null && <span className="max-w-xs text-center text-[12px] text-zinc-500">La première fois, l’outil met quelques secondes à s’ouvrir.</span>}
          </div>
        ) : cadre ? (
          <div className="mx-auto max-w-xl space-y-2">
            <p className="rounded-xl bg-white px-3 py-2 text-[14px] ring-1 ring-zinc-200">
              Mettez les <strong className="text-marque-700">ronds verts</strong> sur les 4 coins de la feuille, puis « Valider la page ».
            </p>
            <Cadrage cadre={cadre} setCoins={(coins) => setCadre((c) => (c ? { ...c, coins } : c))} />
          </div>
        ) : page ? (
          <div className="mx-auto max-w-xl space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={page.apercu} alt={`Page ${vue + 1}`} className="mx-auto max-h-[55vh] rounded-lg bg-white shadow ring-1 ring-zinc-200" />
            <div className="flex justify-center gap-2">
              <Bouton onClick={() => tournerPage(vue)}>
                <RotateCw /> Tourner
              </Bouton>
              <Bouton variante="danger" onClick={() => retirerPage(vue)}>
                <Trash2 /> Retirer cette page
              </Bouton>
            </div>
            {outil === false && <p className="text-center text-[12px] text-or-800">L’outil du scanner n’est pas sur cet appareil : la page reste une photo (il se prend avec la base).</p>}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-[15px] text-zinc-700">Aucune page.</div>
        )}
        {erreur && <p className="mx-auto mt-2 max-w-xl rounded-xl bg-rouge-50 px-3 py-2 text-[14px] text-rouge-800">{erreur}</p>}
      </div>

      {/* Les pages déjà prises */}
      {pages.length > 0 && !cadre && !occupe && (
        <div className="flex gap-2 overflow-x-auto bg-white px-3 py-2 ring-1 ring-zinc-200">
          {pages.map((p, i) => (
            <button key={i} type="button" onClick={() => setVue(i)} className={`relative shrink-0 cursor-pointer rounded-md ring-2 ${i === vue ? "ring-marque-600" : "ring-transparent"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.apercu} alt={`Page ${i + 1}`} className="h-16 w-12 rounded-md object-cover" />
              <span className="absolute right-0.5 bottom-0.5 rounded bg-nuit/80 px-1 text-[10px] text-white">{i + 1}</span>
            </button>
          ))}
        </div>
      )}

      {/* Les gros boutons, sous le pouce */}
      {!occupe && (
        <div className="grid grid-cols-2 gap-2 bg-white p-3 ring-1 ring-zinc-200">
          {cadre ? (
            <>
              <button type="button" onClick={() => { setCadre(null); prendre(); }} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-zinc-300 text-[15px] font-semibold text-zinc-700">
                <Camera className="size-5" /> Reprendre
              </button>
              <button type="button" onClick={() => void validerPage()} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-marque-600 text-[15px] font-semibold text-white">
                <Check className="size-5" /> Valider la page
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={prendre} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-marque-600 text-[15px] font-semibold text-marque-700">
                <Plus className="size-5" /> {pages.length ? "Page suivante" : "Prendre une page"}
              </button>
              <button type="button" disabled={!pages.length} onClick={terminer} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-marque-600 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:bg-zinc-300">
                <Check className="size-5" /> Terminer{pages.length ? ` (${pages.length})` : ""}
              </button>
            </>
          )}
        </div>
      )}

      {appareil && (
        <AppareilPhoto
          titre={pages.length ? `${titre} · page ${pages.length + 1}` : titre}
          mode="document"
          // (fermé sans aucune page : on quitte aussi le scanner)
          fermer={() => (pages.length ? setAppareil(false) : fermer())}
          prendre={(f) => {
            setAppareil(false);
            void ajouterPhoto(f);
          }}
        />
      )}

      {/* (dessinée dans l'écran du scanner : une fenêtre ordinaire passerait derrière lui) */}
      {abandon && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-nuit/50 p-4" role="dialog" aria-modal="true" aria-label="Abandonner ce document ?">
          <div className="w-full max-w-sm space-y-3 rounded-3xl bg-white p-5 shadow-2xl">
            <h3 className="text-lg font-semibold text-encre">Abandonner ce document ?</h3>
            <p className="text-[15px] text-zinc-700">{pages.length ? `Les ${pages.length} page(s) déjà prises seront perdues.` : "La photo prise sera perdue."}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setAbandon(false)} className="h-12 cursor-pointer rounded-xl border-2 border-zinc-300 text-[15px] font-semibold text-zinc-700">
                Non, continuer
              </button>
              <button type="button" onClick={fermer} className="h-12 cursor-pointer rounded-xl bg-rouge-600 text-[15px] font-semibold text-white">
                Oui, abandonner
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/** La photo avec ses 4 ronds verts, à déplacer au doigt (ou à la souris). */
function Cadrage({ cadre, setCoins }: { cadre: { photo: HTMLCanvasElement; apercu: string; coins: Point[] }; setCoins: (c: Point[]) => void }) {
  const boite = useRef<HTMLDivElement>(null);
  const [tenu, setTenu] = useState<number | null>(null);
  const { width: L, height: H } = cadre.photo;
  const bouger = (e: React.PointerEvent) => {
    if (tenu === null || !boite.current) return;
    const r = boite.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(L, ((e.clientX - r.left) / r.width) * L));
    const y = Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H));
    setCoins(cadre.coins.map((p, i) => (i === tenu ? { x, y } : p)));
  };
  return (
    <div ref={boite} className="relative mx-auto w-full touch-none select-none" style={{ aspectRatio: `${L} / ${H}`, maxHeight: "60vh", maxWidth: `calc(60vh * ${L / H})` }} onPointerMove={bouger} onPointerUp={() => setTenu(null)} onPointerCancel={() => setTenu(null)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cadre.apercu} alt="Photo de la page" className="absolute inset-0 size-full rounded-lg object-fill" draggable={false} />
      <svg viewBox={`0 0 ${L} ${H}`} className="pointer-events-none absolute inset-0 size-full">
        <polygon points={cadre.coins.map((p) => `${p.x},${p.y}`).join(" ")} fill="rgba(22,163,74,0.12)" stroke="#16a34a" strokeWidth={Math.max(L, H) / 250} />
      </svg>
      {cadre.coins.map((p, i) => (
        <span
          key={i}
          role="button"
          aria-label={`Coin ${i + 1}`}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            setTenu(i);
          }}
          onPointerMove={bouger}
          className="absolute size-9 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-4 border-white bg-marque-600/80 shadow-lg active:cursor-grabbing"
          style={{ left: `${(p.x / L) * 100}%`, top: `${(p.y / H) * 100}%` }}
        />
      ))}
    </div>
  );
}
