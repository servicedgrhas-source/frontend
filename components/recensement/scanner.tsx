"use client";

/*
 * L'écran du scanner de documents (DG, 15/12/2026) : page après page, la feuille est trouvée dans
 * la photo (ronds verts sur ses coins, à déplacer au doigt), redressée, nettoyée ; « Page suivante »
 * ou « Terminer », et le tout part en un seul PDF.
 */
import { Camera, Check, Crop, ImageIcon, Loader2, Plus, RotateCw, Sparkles, Trash2, TriangleAlert, X } from "lucide-react";
import { useRef, useState } from "react";
import { useRetourTelephone } from "@/lib/retour-telephone";
import { createPortal } from "react-dom";
import { AppareilPhoto } from "@/components/recensement/appareil-photo";
import { cx } from "@/components/ui";
import { canevasDe, coinsParDefaut, couperPhoto, detailPhoto, enCanevas, pdfDesPages, redresserPage, reduire, scannerPret, tourner, trouverFeuille, type Point } from "@/lib/scanner";

export interface DocumentScanne {
  /** La première page (JPEG), pour la vignette. */
  image: string;
  /** Le PDF de toutes les pages, en texte. */
  pdf: string;
  pages: number;
}

/**
 * Une page prête : son image déjà compressée (une page ouverte en mémoire pèse vingt fois plus), et sa
 * photo d'origine pour la recadrer ou revenir aux couleurs de départ (20/12/2026).
 */
interface Page {
  jpeg: string;
  largeur: number;
  hauteur: number;
  /** Quarts de tour vers la droite. */
  tour: number;
  /** Ce qu'on montre : petite, déjà tournée. */
  apercu: string;
  /** Sa vignette, dans la bande des pages. */
  mini: string;
  source: Blob;
  coins: Point[];
  brut: boolean;
  doute: "floue" | "sombre" | null;
}
/** Les boutons d'une page, sous le pouce : une icône et un mot. */
const OUTIL = "flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl bg-white text-[12px] font-medium text-zinc-700 ring-1 ring-zinc-200 active:bg-zinc-100 [&>svg]:size-5";

const DETAIL_APERCU = 1100;
const enMini = (c: HTMLCanvasElement) => reduire(reduire(c, 500), 160).toDataURL("image/jpeg", 0.7);
const enPage = (c: HTMLCanvasElement, tour: number) => {
  const petit = tourner(reduire(c, DETAIL_APERCU), tour);
  return { jpeg: c.toDataURL("image/jpeg", 0.62), largeur: c.width, hauteur: c.height, tour, apercu: petit.toDataURL("image/jpeg", 0.6), mini: enMini(petit) };
};

/** L'appareil photo s'ouvre tout de suite, puis chaque page passe par le cadrage (carte : un cadre de carte). */
export function Scanner({ titre, carte, fermer, termine }: { titre: string; carte?: boolean; fermer: () => void; termine: (d: DocumentScanne) => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [vue, setVue] = useState(0);
  const [zoom, setZoom] = useState(false);
  // La photo en cours de cadrage (« page » : celle qu'on recadre)
  const [cadre, setCadre] = useState<{ photo: HTMLCanvasElement; apercu: string; coins: Point[]; source: Blob; trouvee: boolean; page?: number } | null>(null);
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
      const photo = await enCanevas(f, detailPhoto());
      const ok = await scannerPret();
      setOutil(ok);
      if (!ok) {
        // Sans l'outil : la photo telle quelle devient la page
        const coins = coinsParDefaut(photo);
        setPages((p) => [...p, { ...enPage(reduire(photo, 1700), 0), source: f, coins, brut: true, doute: null }]);
        setVue(pages.length);
        return;
      }
      setOccupe(carte ? "Recherche de la carte…" : "Recherche de la feuille…");
      const coins = await trouverFeuille(photo).catch(() => null);
      setCadre({ photo, apercu: reduire(photo, 1000).toDataURL("image/jpeg", 0.75), coins: coins ?? coinsParDefaut(photo), source: f, trouvee: !!coins });
    } catch {
      setErreur("Cette photo n’a pas pu être lue : reprenez-la.");
    } finally {
      setOccupe(null);
    }
  };

  const validerPage = async () => {
    if (!cadre) return;
    setOccupe("La page se prépare comme au scanner…");
    setErreur(null);
    try {
      const i = cadre.page;
      const avant = i === undefined ? null : pages[i];
      // (l'outil n'y arrive pas, téléphone trop chargé : la page est gardée, simplement coupée)
      const r = await redresserPage(cadre.photo, cadre.coins, avant?.brut).catch(() => ({ canevas: couperPhoto(cadre.photo, cadre.coins), doute: null }));
      const page: Page = { ...enPage(r.canevas, avant?.tour ?? 0), source: cadre.source, coins: cadre.coins, brut: !!avant?.brut, doute: r.doute };
      setPages((p) => (i === undefined ? [...p, page] : p.map((x, j) => (j === i ? page : x))));
      setVue(i ?? pages.length);
      setCadre(null);
    } catch {
      setErreur("La page n’a pas pu être préparée : reprenez la photo.");
    } finally {
      setOccupe(null);
    }
  };

  const tournerPage = async (i: number) => {
    const x = pages[i];
    const tour = (x.tour + 1) % 4;
    const avant = await canevasDe(x.apercu).catch(() => null);
    const droite = avant && tourner(avant, 1);
    setPages((p) => p.map((y, j) => (j === i ? { ...y, tour, ...(droite ? { apercu: droite.toDataURL("image/jpeg", 0.6), mini: enMini(droite) } : {}) } : y)));
  };

  /** Revenir au cadrage d'une page déjà prête. */
  const recadrer = async (i: number) => {
    setErreur(null);
    setOccupe("Ouverture de la photo…");
    try {
      const photo = await enCanevas(pages[i].source, detailPhoto());
      setCadre({ photo, apercu: reduire(photo, 1000).toDataURL("image/jpeg", 0.75), coins: pages[i].coins, source: pages[i].source, trouvee: true, page: i });
    } catch {
      setErreur("Cette photo n’a pas pu être rouverte.");
    } finally {
      setOccupe(null);
    }
  };

  /** La page nettoyée, ou la photo telle quelle (un papier très abîmé se lit parfois mieux ainsi). */
  const changerRendu = async (i: number) => {
    const x = pages[i];
    setErreur(null);
    setOccupe(x.brut ? "La page se prépare comme au scanner…" : "Retour à la photo…");
    try {
      const r = await redresserPage(await enCanevas(x.source, detailPhoto()), x.coins, !x.brut);
      setPages((p) => p.map((y, j) => (j === i ? { ...y, ...enPage(r.canevas, y.tour), brut: !x.brut } : y)));
    } catch {
      setErreur("La page n’a pas pu être refaite : elle reste comme elle est.");
    } finally {
      setOccupe(null);
    }
  };

  const retirerPage = (i: number) => {
    setZoom(false);
    setPages((p) => p.filter((_, j) => j !== i));
    setVue((v) => Math.max(0, Math.min(v, pages.length - 2)));
  };

  const terminer = () => {
    setOccupe("Le document se prépare…");
    // (laisser l'écran afficher le message avant le calcul)
    setTimeout(() => {
      termine({ image: pages[0].apercu, pdf: pdfDesPages(pages), pages: pages.length });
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
          <div className="text-[12px] text-zinc-300">{cadre ? `Page ${(cadre.page ?? pages.length) + 1}` : `${pages.length} page(s)`}</div>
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
            <p className={cx("rounded-xl px-3 py-2 text-[14px] ring-1", cadre.trouvee ? "bg-white ring-zinc-200" : "bg-or-50 text-or-900 ring-or-200")}>
              {cadre.trouvee ? (
                <>Les <strong className="text-marque-700">ronds verts</strong> sont-ils sur les 4 coins ? Sinon, déplacez-les.</>
              ) : (
                <>Les bords n’ont pas été trouvés : mettez les <strong>ronds verts</strong> sur les 4 coins.</>
              )}
            </p>
            <Cadrage cadre={cadre} setCoins={(coins) => setCadre((c) => (c ? { ...c, coins } : c))} />
          </div>
        ) : page ? (
          <div className="mx-auto max-w-xl space-y-2">
            {page.doute && (
              <p className="flex items-start gap-2 rounded-xl bg-or-50 px-3 py-2 text-[14px] text-or-900 ring-1 ring-or-200">
                <TriangleAlert className="mt-0.5 size-5 shrink-0" />
                {page.doute === "floue" ? "Cette page paraît floue. Touchez-la pour l’agrandir ; si elle ne se lit pas, retirez-la et reprenez-la." : "Cette page est très sombre. Si elle ne se lit pas, reprenez-la avec la lampe."}
              </p>
            )}
            <div className={cx("mx-auto rounded-lg", zoom ? "max-h-[55vh] overflow-auto ring-1 ring-zinc-300" : "w-fit")}>
              <button type="button" onClick={() => setZoom((z) => !z)} aria-label={zoom ? "Réduire la page" : "Agrandir la page"} className={cx("block", zoom ? "w-[230%] cursor-zoom-out" : "cursor-zoom-in")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={page.apercu} alt={`Page ${vue + 1}`} className={cx("rounded-lg bg-white shadow ring-1 ring-zinc-200", zoom ? "w-full" : "max-h-[50vh]")} />
              </button>
            </div>
            <div className={cx("grid gap-2", outil === false ? "grid-cols-2" : "grid-cols-4")}>
              <button type="button" onClick={() => void tournerPage(vue)} className={OUTIL}>
                <RotateCw /> Tourner
              </button>
              {outil !== false && (
                <>
                  <button type="button" onClick={() => void recadrer(vue)} className={OUTIL}>
                    <Crop /> Recadrer
                  </button>
                  <button type="button" onClick={() => void changerRendu(vue)} className={OUTIL}>
                    {page.brut ? <Sparkles /> : <ImageIcon />} {page.brut ? "Nettoyer" : "Photo"}
                  </button>
                </>
              )}
              <button type="button" onClick={() => retirerPage(vue)} aria-label="Retirer cette page" className={cx(OUTIL, "text-rouge-700")}>
                <Trash2 /> Retirer
              </button>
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
            <button key={i} type="button" onClick={() => (setVue(i), setZoom(false))} className={`relative shrink-0 cursor-pointer rounded-md ring-2 ${i === vue ? "ring-marque-600" : "ring-transparent"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.mini} alt={`Page ${i + 1}`} className="h-16 w-12 rounded-md object-cover" />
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
              <button type="button" onClick={() => (setCadre(null), cadre.page === undefined && prendre())} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-zinc-300 text-[15px] font-semibold text-zinc-700">
                {cadre.page === undefined ? (
                  <>
                    <Camera className="size-5" /> Reprendre
                  </>
                ) : (
                  <>
                    <X className="size-5" /> Annuler
                  </>
                )}
              </button>
              <button type="button" onClick={() => void validerPage()} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-marque-600 text-[15px] font-semibold text-white">
                <Check className="size-5" /> Valider la page
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={prendre} className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-marque-600 text-[15px] font-semibold text-marque-700">
                <Plus className="size-5" /> {pages.length ? (carte && pages.length === 1 ? "Le verso" : "Page suivante") : "Prendre une page"}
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
          titre={pages.length ? `${titre} · ${carte && pages.length === 1 ? "verso" : `page ${pages.length + 1}`}` : titre}
          mode={carte ? "carte" : "document"}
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
  const coin = tenu === null ? null : cadre.coins[tenu];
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
          className={cx("absolute size-10 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-4 border-white shadow-lg active:cursor-grabbing", tenu === i ? "bg-marque-600/20" : "bg-marque-600/80")}
          style={{ left: `${(p.x / L) * 100}%`, top: `${(p.y / H) * 100}%` }}
        />
      ))}
      {/* La loupe : le doigt cache le coin qu'on déplace, on le voit donc de l'autre côté */}
      {coin && (
        <span
          aria-hidden="true"
          className={cx("pointer-events-none absolute top-2 size-28 overflow-hidden rounded-full border-4 border-white bg-zinc-200 shadow-xl", coin.x < L / 2 ? "right-2" : "left-2")}
          style={{
            backgroundImage: `url(${cadre.apercu})`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${Math.round((104 * L) / (Math.max(L, H) / 7))}px ${Math.round((104 * H) / (Math.max(L, H) / 7))}px`,
            backgroundPosition: `${52 - (104 * coin.x) / (Math.max(L, H) / 7)}px ${52 - (104 * coin.y) / (Math.max(L, H) / 7)}px`,
          }}
        >
          <span className="absolute top-1/2 left-1/2 h-px w-8 -translate-x-1/2 bg-marque-600" />
          <span className="absolute top-1/2 left-1/2 h-8 w-px -translate-y-1/2 bg-marque-600" />
        </span>
      )}
    </div>
  );
}
