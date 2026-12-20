"use client";

/*
 * L'appareil photo dans l'application (19/12/2026) : on ne sort plus vers l'appareil du téléphone.
 * Une forme à l'écran aide à bien prendre : une silhouette pour la photo d'identité, le cadre d'une
 * feuille pour un document. Si la caméra n'est pas permise (ou absente), l'appareil du téléphone
 * prend le relais, comme avant.
 */
import { Camera, Check, Flashlight, FlashlightOff, Loader2, RectangleHorizontal, RectangleVertical, RefreshCcw, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/components/ui";
import { useRetourTelephone } from "@/lib/retour-telephone";

type Cote = "environment" | "user";
const CLAIRE = "flex size-12 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white active:bg-white/30 [&>svg]:size-6";

const motif = (e: unknown) => {
  const nom = (e as { name?: string } | null)?.name ?? "";
  if (nom === "NotAllowedError" || nom === "SecurityError") return "La caméra n’est pas autorisée pour cette application.";
  if (nom === "NotFoundError" || nom === "OverconstrainedError") return "Aucune caméra trouvée sur cet appareil.";
  if (nom === "NotReadableError" || nom === "AbortError") return "La caméra est déjà utilisée par une autre application.";
  return "La caméra ne s’ouvre pas ici.";
};

/** Ce que le navigateur sait faire avec l'appareil photo (absent de certains téléphones). */
interface PriseDeVue {
  takePhoto: (r?: { imageWidth?: number; imageHeight?: number; fillLightMode?: string }) => Promise<Blob>;
  getPhotoCapabilities: () => Promise<CapacitesPhoto>;
}
interface CapacitesPhoto {
  imageWidth?: { max?: number };
  imageHeight?: { max?: number };
  fillLightMode?: string[];
}
const attendre = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, ko) => setTimeout(() => ko(new Error("trop long")), ms))]);
const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/**
 * Ce que l'on demande à la caméra. Une image filmée assez fine (téléphone récent) se prend d'un coup, sans
 * attendre la photo de l'appareil ; un petit téléphone filme moins fin, pour ne pas ramer.
 */
function finesse(identite: boolean) {
  const go = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (identite || go < 4) return { width: { ideal: 1920 }, height: { ideal: 1080 } };
  return go >= 6 ? { width: { ideal: 3840 }, height: { ideal: 2160 } } : { width: { ideal: 2560 }, height: { ideal: 1440 } };
}
/** Le petit côté, en points, à partir duquel l'image filmée se lit aussi bien que la photo de l'appareil. */
const ASSEZ_FINE = 1400;

let loupe: HTMLCanvasElement | null = null;
/** La netteté au milieu de l'image : des bords francs, donc une écriture qui se lit. Ne sert qu'à comparer la même scène. */
function nettete(source: CanvasImageSource, l: number, h: number, part = 0.45): number {
  if (!loupe) {
    loupe = document.createElement("canvas");
    loupe.width = loupe.height = 480;
  }
  const g = loupe.getContext("2d", { willReadFrequently: true });
  if (!g || !l || !h) return 0;
  const cote = Math.min(l, h) * part;
  g.drawImage(source, (l - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, 480, 480);
  const d = g.getImageData(0, 0, 480, 480).data;
  let s = 0;
  for (let y = 2; y < 478; y += 2)
    for (let i = (y * 480 + 2) * 4 + 1, fin = (y * 480 + 478) * 4; i < fin; i += 8) {
      const a = d[i + 4] - d[i - 4];
      const b = d[i + 1920] - d[i - 1920];
      s += a * a + b * b;
    }
  return s / 56_000;
}
/** La prochaine image de la caméra. */
const imageSuivante = (v: HTMLVideoElement) => Promise.race([pause(120), "requestVideoFrameCallback" in v ? new Promise<void>((ok) => v.requestVideoFrameCallback(() => ok())) : pause(45)]);
// (deux essais manqués de suite : l'image filmée suffit pendant dix minutes, on ne fait pas attendre à
// chaque page ; un seul, sur un téléphone occupé, ne condamne pas la qualité des papiers suivants)
let manques = 0;
let reessayer = 0;

/** L'appareil du téléphone, prêt d'avance : le demander au moment d'appuyer ferait attendre. */
interface Appareil {
  piste: MediaStreamTrack;
  prise: PriseDeVue;
  capacites: Promise<CapacitesPhoto>;
}
function preparerAppareil(piste?: MediaStreamTrack): Appareil | null {
  const Prise = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => PriseDeVue }).ImageCapture;
  if (!Prise || !piste) return null;
  try {
    const prise = new Prise(piste);
    const capacites = attendre(prise.getPhotoCapabilities(), 2500);
    capacites.catch(() => undefined);
    return { piste, prise, capacites };
  } catch {
    return null;
  }
}

/**
 * La vraie photo de l'appareil, limitée à 3 264 points : assez pour lire un acte, sans remplir la
 * mémoire d'un petit téléphone. Rien en six secondes : l'image filmée suffira.
 */
async function vraiePhoto(appareil: Appareil | null): Promise<Blob | null> {
  if (Date.now() < reessayer || !appareil || appareil.piste.readyState !== "live") return null;
  try {
    const { imageWidth: l, imageHeight: h, fillLightMode: eclairs } = await appareil.capacites;
    if (!l?.max || !h?.max) throw new Error("taille inconnue");
    const k = Math.min(1, 3264 / Math.max(l.max, h.max));
    // (sans le flash : son essai de lumière prend une seconde, et il fait une tache blanche sur le papier)
    const photo = await attendre(appareil.prise.takePhoto({ imageWidth: Math.round(l.max * k), imageHeight: Math.round(h.max * k), ...(eclairs?.includes("off") ? { fillLightMode: "off" } : {}) }), 6000);
    if (!photo.size) throw new Error("photo vide");
    manques = 0;
    return photo;
  } catch {
    if (++manques >= 2) {
      manques = 0;
      reessayer = Date.now() + 10 * 60_000;
    }
    return null;
  }
}

export function AppareilPhoto({ titre, mode, fermer, prendre }: { titre: string; mode: "identite" | "document" | "carte"; fermer: () => void; prendre: (f: File) => void }) {
  const identite = mode === "identite";
  const carte = mode === "carte";
  const video = useRef<HTMLVideoElement>(null);
  const cadre = useRef<HTMLDivElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const telephone = useRef<HTMLInputElement>(null);
  // (le recenseur tient le téléphone : la caméra arrière d'abord, même pour un visage)
  const [cote, setCote] = useState<Cote>("environment");
  const [essai, setEssai] = useState(0);
  const [pret, setPret] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [lampe, setLampe] = useState<boolean | null>(null);
  const [couche, setCouche] = useState(false);
  // La photo d'identité se regarde avant d'être gardée (un document passe au scanner, qui la montre)
  const [vue, setVue] = useState<{ image: string; fichier: File } | null>(null);
  // « vise » : l'image se prend, il ne faut pas bouger ; « prise » : c'est fait, l'image est figée à l'écran
  const [prise, setPrise] = useState<"vise" | "prise" | null>(null);
  const [eclair, setEclair] = useState(false);
  const enCours = useRef(false);
  const figee = useRef<HTMLCanvasElement>(null);
  const appareil = useRef<Appareil | null>(null);
  // La meilleure netteté vue ces dernières secondes : ce que la caméra sait faire, une fois la main posée
  const repere = useRef(0);
  // Fermé pendant la prise : la photo qui arrive après n'est pas gardée
  const parti = useRef(false);
  useEffect(() => {
    parti.current = false;
    return () => {
      parti.current = true;
    };
  }, []);
  useRetourTelephone(true, fermer);
  useEffect(() => {
    if (!pret) return;
    repere.current = 0;
    const t = setInterval(() => {
      const v = video.current;
      if (v?.videoWidth && !enCours.current && document.visibilityState === "visible") repere.current = Math.max(repere.current * 0.96, nettete(v, v.videoWidth, v.videoHeight));
    }, 400);
    return () => clearInterval(t);
  }, [pret, cote, essai]);

  useEffect(() => {
    let fini = false;
    const arreter = () => {
      flux.current?.getTracks().forEach((t) => t.stop());
      flux.current = null;
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("sans caméra");
        const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: cote }, ...finesse(identite) } });
        if (fini) return f.getTracks().forEach((t) => t.stop());
        flux.current = f;
        const piste = f.getVideoTracks()[0];
        const capacites = (piste?.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
        setLampe(capacites.torch ? false : null);
        // (la netteté suivie en continu, quand l'appareil sait le faire)
        if (capacites.focusMode?.includes("continuous")) void piste.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
        if (video.current) {
          video.current.srcObject = f;
          await video.current.play().catch(() => undefined);
        }
        const v = video.current;
        appareil.current = !identite && v && Math.min(v.videoWidth, v.videoHeight) < ASSEZ_FINE ? preparerAppareil(piste) : null;
        if (!fini) {
          setRefus(null);
          setPret(true);
        }
      } catch (e) {
        if (!fini) setRefus(motif(e));
      }
    })();
    // (l'application passée derrière une autre : la caméra s'arrête, on la rouvre au retour)
    const revenir = () => {
      if (document.visibilityState === "visible" && flux.current?.getVideoTracks()[0]?.readyState === "ended") setEssai((n) => n + 1);
    };
    document.addEventListener("visibilitychange", revenir);
    return () => {
      fini = true;
      document.removeEventListener("visibilitychange", revenir);
      arreter();
    };
  }, [cote, essai, identite]);

  const allumer = () => {
    const piste = flux.current?.getVideoTracks()[0];
    if (!piste || lampe === null) return;
    piste.applyConstraints({ advanced: [{ torch: !lampe } as MediaTrackConstraintSet] }).then(
      () => setLampe(!lampe),
      () => setLampe(null),
    );
  };

  /**
   * Plusieurs images de suite, la plus nette est gardée : appuyer sur le bouton fait bouger le téléphone,
   * et la main tremble toujours un peu. On s'arrête dès que l'image est aussi nette que la caméra sait
   * le faire (un quart de seconde d'habitude, une seconde au plus).
   */
  const rafale = async (v: HTMLVideoElement) => {
    const boite = v.getBoundingClientRect();
    const zone = identite && cadre.current ? cadre.current.getBoundingClientRect() : boite;
    const k = Math.max(boite.width / v.videoWidth, boite.height / v.videoHeight);
    const x0 = (v.videoWidth - boite.width / k) / 2 + (zone.left - boite.left) / k;
    const y0 = (v.videoHeight - boite.height / k) / 2 + (zone.top - boite.top) / k;
    const c = document.createElement("canvas");
    c.width = Math.round(zone.width / k);
    c.height = Math.round(zone.height / k);
    const g = c.getContext("2d");
    const debut = performance.now();
    let note = -1;
    for (let n = 1; v.videoWidth; n++) {
      const x = nettete(v, v.videoWidth, v.videoHeight);
      if (x > note) {
        note = x;
        g?.drawImage(v, x0, y0, zone.width / k, zone.height / k, 0, 0, c.width, c.height);
      }
      if ((n > 2 && note >= repere.current * 0.9) || performance.now() - debut > 900) break;
      await imageSuivante(v);
    }
    return { image: c, note };
  };

  /** Prendre l'image : ce qu'on voit à l'écran ; pour l'identité, seulement l'intérieur du cadre. */
  const declencher = async () => {
    const v = video.current;
    // (gardé à part de l'affichage : un deuxième appui, même aussitôt, ne fait rien)
    if (!v?.videoWidth || enCours.current) return;
    enCours.current = true;
    // L'appui se voit et se sent tout de suite, même si l'image demande encore un instant
    navigator.vibrate?.(30);
    setPrise("vise");
    setEclair(true);
    setTimeout(() => setEclair(false), 90);
    try {
      const { image, note } = await rafale(v);
      // Un papier, et une image filmée trop peu fine ou qui a bougé : la vraie photo de l'appareil
      let photo = identite || (Math.min(image.width, image.height) >= ASSEZ_FINE && note >= repere.current * 0.7) ? null : await vraiePhoto((appareil.current ??= preparerAppareil(flux.current?.getVideoTracks()[0])));
      if (photo) {
        // (elle montre un peu plus large que l'image filmée ; bien moins nette : elle a bougé, on garde l'autre)
        const vraie = await createImageBitmap(photo).catch(() => null);
        if (!vraie || nettete(vraie, vraie.width, vraie.height, 0.34) < note * 0.5) photo = null;
        vraie?.close();
      }
      if (parti.current) return;
      // C'est pris : l'image se fige, on peut bouger
      const f = figee.current;
      if (f) {
        const r = Math.min(1, 1000 / Math.max(image.width, image.height));
        f.width = Math.round(image.width * r);
        f.height = Math.round(image.height * r);
        f.getContext("2d")?.drawImage(image, 0, 0, f.width, f.height);
      }
      setPrise("prise");
      await pause(30);
      const b = photo ?? (await new Promise<Blob | null>((ok) => image.toBlob(ok, "image/jpeg", 0.92)));
      if (!b || parti.current) return;
      const fichier = new File([b], `${mode}.jpg`, { type: b.type || "image/jpeg" });
      if (identite) setVue({ image: image.toDataURL("image/jpeg", 0.8), fichier });
      else prendre(fichier);
    } finally {
      enCours.current = false;
      setPrise(null);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={titre}>
      <div className="flex shrink-0 items-center gap-2 px-3 py-2.5">
        <div className="min-w-0 flex-1 truncate text-[16px] font-semibold">{titre}</div>
        <button type="button" aria-label="Fermer l’appareil photo" onClick={fermer} className="cursor-pointer rounded-full p-2 active:bg-white/15">
          <X className="size-6" />
        </button>
      </div>

      {refus ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <Camera className="size-12 text-zinc-400" />
          <p className="max-w-xs text-[16px]">{refus}</p>
          <button type="button" onClick={() => telephone.current?.click()} className="flex h-13 w-full max-w-xs cursor-pointer items-center justify-center gap-2 rounded-2xl bg-marque-600 text-[16px] font-semibold active:bg-marque-700">
            <Camera className="size-5" /> Appareil du téléphone
          </button>
          <button type="button" onClick={() => (setRefus(null), setEssai((n) => n + 1))} className="cursor-pointer text-[14px] text-zinc-300 underline">
            Réessayer ici
          </button>
        </div>
      ) : (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <video ref={video} playsInline muted autoPlay className={cx("absolute inset-0 size-full object-cover", cote === "user" && "-scale-x-100")} />
          {!pret && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[15px] text-zinc-300">
              <Loader2 className="size-9 animate-spin" /> La caméra s’ouvre…
            </div>
          )}
          {/* Le repère : tout ce qui est autour est assombri */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {identite ? (
              <div ref={cadre} className="relative rounded-3xl ring-2 ring-white/80" style={{ aspectRatio: "35 / 45", height: "min(84%, calc(84vw * 45 / 35))", boxShadow: "0 0 0 100vmax rgb(0 0 0 / 0.55)" }}>
                <svg viewBox="0 0 350 450" className="absolute inset-0 size-full" fill="none" stroke="white" strokeWidth="4" strokeDasharray="12 9" strokeLinecap="round" aria-hidden="true">
                  <ellipse cx="175" cy="175" rx="82" ry="108" />
                  <path d="M143 278 L143 312 C143 330 60 338 34 382 C24 400 20 424 18 448 M207 278 L207 312 C207 330 290 338 316 382 C326 400 330 424 332 448" />
                </svg>
              </div>
            ) : (
              <div ref={cadre} className="relative rounded-xl" style={{ ...(carte ? (couche ? { aspectRatio: "54 / 85.6", height: "min(80%, calc(86vw * 85.6 / 54))" } : { aspectRatio: "85.6 / 54", width: "min(92%, calc(60vh * 85.6 / 54))" }) : couche ? { aspectRatio: "297 / 210", width: "min(92%, calc(70vh * 297 / 210))" } : { aspectRatio: "210 / 297", height: "min(92%, calc(90vw * 297 / 210))" }), boxShadow: "0 0 0 100vmax rgb(0 0 0 / 0.4)" }}>
                {["top-0 left-0 rounded-tl-xl border-t-4 border-l-4", "top-0 right-0 rounded-tr-xl border-t-4 border-r-4", "bottom-0 left-0 rounded-bl-xl border-b-4 border-l-4", "right-0 bottom-0 rounded-br-xl border-r-4 border-b-4"].map((x) => (
                  <span key={x} className={cx("absolute size-9 border-marque-400", x)} />
                ))}
              </div>
            )}
          </div>
          <canvas ref={figee} aria-hidden="true" className={cx("absolute inset-0 size-full object-cover", identite && "opacity-0", prise !== "prise" && "hidden")} />
          <div aria-hidden="true" className={cx("pointer-events-none absolute inset-0 bg-white", eclair ? "opacity-80" : "opacity-0 transition-opacity duration-200")} />
          {/* L'appareil travaille : un rond qui tourne, au milieu, impossible à manquer */}
          {prise && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div role="status" className="flex flex-col items-center gap-3 rounded-3xl bg-black/85 px-8 py-6 text-center">
                {prise === "prise" ? <Check className="size-14 text-marque-400" /> : <Loader2 className="size-14 animate-spin" />}
                <span className="text-[17px] font-semibold">{prise === "prise" ? "C’est pris" : "Photo en cours…"}</span>
                {prise === "vise" && <span className="text-[14px] text-zinc-200">Ne bougez pas</span>}
              </div>
            </div>
          )}
          {vue && (
            <div className="absolute inset-0 flex items-center justify-center bg-black p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={vue.image} alt="Photo prise" className="max-h-full max-w-full rounded-2xl" />
            </div>
          )}
        </div>
      )}

      {!refus && (
        <div className="shrink-0 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {vue ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setVue(null)} className="flex h-13 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-white/15 text-[16px] font-semibold active:bg-white/30">
                <RotateCcw className="size-5" /> Reprendre
              </button>
              <button type="button" onClick={() => prendre(vue.fichier)} className="flex h-13 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-marque-600 text-[16px] font-semibold active:bg-marque-700">
                <Check className="size-5" /> Garder
              </button>
            </div>
          ) : (
            <>
              <p className={cx("pb-2 text-center text-[14px] text-zinc-200", prise && "invisible")}>{identite ? "Le visage dans la forme, de face" : carte ? "La carte entière dans le cadre" : "La feuille entière dans le cadre"}</p>
              <div className="grid grid-cols-3 items-center">
                <div className="flex justify-start gap-2">
                  {lampe !== null && (
                    <button type="button" onClick={allumer} aria-label={lampe ? "Éteindre la lampe" : "Allumer la lampe"} aria-pressed={lampe} className={CLAIRE}>
                      {lampe ? <FlashlightOff /> : <Flashlight />}
                    </button>
                  )}
                </div>
                <div className="flex justify-center">
                  <button type="button" onClick={() => void declencher()} disabled={!pret || !!prise} aria-label="Prendre la photo" className={cx("flex size-18 cursor-pointer items-center justify-center rounded-full border-4 border-white transition-transform active:scale-90", !pret && "opacity-40")}>
                    {prise === "prise" ? <Check className="size-9" /> : prise ? <Loader2 className="size-9 animate-spin" /> : <span className="size-14 rounded-full bg-white active:bg-zinc-300" />}
                  </button>
                </div>
                <div className="flex justify-end">
                  {identite ? (
                    <button type="button" onClick={() => (setPret(false), setCote((c) => (c === "user" ? "environment" : "user")))} aria-label="Changer de caméra" className={CLAIRE}>
                      <RefreshCcw />
                    </button>
                  ) : (
                    <button type="button" onClick={() => setCouche((c) => !c)} aria-label={carte ? (couche ? "Carte couchée" : "Carte debout") : couche ? "Feuille debout" : "Feuille couchée"} className={CLAIRE}>
                      {couche !== carte ? <RectangleVertical /> : <RectangleHorizontal />}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <input
        ref={telephone}
        type="file"
        accept="image/*"
        capture={identite ? "user" : "environment"}
        className="hidden"
        aria-label={titre}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) prendre(f);
        }}
      />
    </div>,
    document.body,
  );
}
