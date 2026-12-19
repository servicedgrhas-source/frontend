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

export function AppareilPhoto({ titre, mode, fermer, prendre }: { titre: string; mode: "identite" | "document"; fermer: () => void; prendre: (f: File) => void }) {
  const identite = mode === "identite";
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
  useRetourTelephone(true, fermer);

  useEffect(() => {
    let fini = false;
    const arreter = () => {
      flux.current?.getTracks().forEach((t) => t.stop());
      flux.current = null;
    };
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("sans caméra");
        const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: cote }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
        if (fini) return f.getTracks().forEach((t) => t.stop());
        flux.current = f;
        const piste = f.getVideoTracks()[0];
        const capacites = (piste?.getCapabilities?.() ?? {}) as { torch?: boolean };
        setLampe(capacites.torch ? false : null);
        if (video.current) {
          video.current.srcObject = f;
          await video.current.play().catch(() => undefined);
        }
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
  }, [cote, essai]);

  const allumer = () => {
    const piste = flux.current?.getVideoTracks()[0];
    if (!piste || lampe === null) return;
    piste.applyConstraints({ advanced: [{ torch: !lampe } as MediaTrackConstraintSet] }).then(
      () => setLampe(!lampe),
      () => setLampe(null),
    );
  };

  /** Prendre l'image : ce qu'on voit à l'écran ; pour l'identité, seulement l'intérieur du cadre. */
  const declencher = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const boite = v.getBoundingClientRect();
    const zone = identite && cadre.current ? cadre.current.getBoundingClientRect() : boite;
    const k = Math.max(boite.width / v.videoWidth, boite.height / v.videoHeight);
    const x0 = (v.videoWidth - boite.width / k) / 2 + (zone.left - boite.left) / k;
    const y0 = (v.videoHeight - boite.height / k) / 2 + (zone.top - boite.top) / k;
    const c = document.createElement("canvas");
    c.width = Math.round(zone.width / k);
    c.height = Math.round(zone.height / k);
    c.getContext("2d")?.drawImage(v, x0, y0, zone.width / k, zone.height / k, 0, 0, c.width, c.height);
    c.toBlob(
      (b) => {
        if (!b) return;
        const fichier = new File([b], `${mode}.jpg`, { type: "image/jpeg" });
        if (identite) setVue({ image: c.toDataURL("image/jpeg", 0.8), fichier });
        else prendre(fichier);
      },
      "image/jpeg",
      0.92,
    );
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
              <div ref={cadre} className="relative rounded-xl" style={{ ...(couche ? { aspectRatio: "297 / 210", width: "min(92%, calc(70vh * 297 / 210))" } : { aspectRatio: "210 / 297", height: "min(92%, calc(90vw * 297 / 210))" }), boxShadow: "0 0 0 100vmax rgb(0 0 0 / 0.4)" }}>
                {["top-0 left-0 rounded-tl-xl border-t-4 border-l-4", "top-0 right-0 rounded-tr-xl border-t-4 border-r-4", "bottom-0 left-0 rounded-bl-xl border-b-4 border-l-4", "right-0 bottom-0 rounded-br-xl border-r-4 border-b-4"].map((x) => (
                  <span key={x} className={cx("absolute size-9 border-marque-400", x)} />
                ))}
              </div>
            )}
          </div>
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
              <p className="pb-2 text-center text-[14px] text-zinc-200">{identite ? "Le visage dans la forme, de face" : "La feuille entière dans le cadre"}</p>
              <div className="grid grid-cols-3 items-center">
                <div className="flex justify-start gap-2">
                  {lampe !== null && (
                    <button type="button" onClick={allumer} aria-label={lampe ? "Éteindre la lampe" : "Allumer la lampe"} aria-pressed={lampe} className={CLAIRE}>
                      {lampe ? <FlashlightOff /> : <Flashlight />}
                    </button>
                  )}
                </div>
                <div className="flex justify-center">
                  <button type="button" onClick={declencher} disabled={!pret} aria-label="Prendre la photo" className="flex size-18 cursor-pointer items-center justify-center rounded-full border-4 border-white disabled:opacity-40">
                    <span className="size-14 rounded-full bg-white active:bg-zinc-300" />
                  </button>
                </div>
                <div className="flex justify-end">
                  {identite ? (
                    <button type="button" onClick={() => (setPret(false), setCote((c) => (c === "user" ? "environment" : "user")))} aria-label="Changer de caméra" className={CLAIRE}>
                      <RefreshCcw />
                    </button>
                  ) : (
                    <button type="button" onClick={() => setCouche((c) => !c)} aria-label={couche ? "Feuille debout" : "Feuille couchée"} className={CLAIRE}>
                      {couche ? <RectangleVertical /> : <RectangleHorizontal />}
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
