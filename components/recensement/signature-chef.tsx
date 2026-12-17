"use client";

import { Check, PenLine, RotateCcw, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bouton } from "@/components/ui";
import { useRetourTelephone } from "@/lib/retour-telephone";

type Point = { x: number; y: number };

/**
 * Le chef de la structure signe au doigt pour confirmer la fin du recensement (17/12/2026) :
 * un écran blanc, des traits noirs, « Annuler le dernier trait » et « Recommencer ».
 * La signature est rendue en PNG (fond blanc), recadrée et réduite pour rester légère.
 */
export function SignatureChef({ structure, poste, nomPropose, fermer, valider }: { structure: string; poste: string; nomPropose?: string | null; fermer: () => void; valider: (signature: string, signataire: string) => void }) {
  const zone = useRef<HTMLCanvasElement>(null);
  const [traits, setTraits] = useState<Point[][]>([]);
  const enCours = useRef<Point[] | null>(null);
  const [nom, setNom] = useState(nomPropose ?? "");
  const [message, setMessage] = useState<string | null>(null);
  useRetourTelephone(true, fermer);

  // (la page derrière ne bouge plus pendant la signature)
  useEffect(() => {
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = avant;
    };
  }, []);

  const dessiner = (liste: Point[][]) => {
    const c = zone.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) {
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
    }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#fff";
    g.fillRect(0, 0, r.width, r.height);
    g.strokeStyle = "#000";
    g.lineWidth = 3;
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const t of liste) {
      if (!t.length) continue;
      g.beginPath();
      g.moveTo(t[0].x, t[0].y);
      if (t.length === 1) g.lineTo(t[0].x + 0.1, t[0].y + 0.1);
      // (des courbes entre les milieux : un trait lisse, pas des segments)
      for (let i = 1; i < t.length - 1; i++) g.quadraticCurveTo(t[i].x, t[i].y, (t[i].x + t[i + 1].x) / 2, (t[i].y + t[i + 1].y) / 2);
      if (t.length > 1) g.lineTo(t[t.length - 1].x, t[t.length - 1].y);
      g.stroke();
    }
  };

  useEffect(() => {
    dessiner(enCours.current ? [...traits, enCours.current] : traits);
  }, [traits]);
  useEffect(() => {
    // (téléphone tourné : la zone change de taille, on redessine)
    const r = () => dessiner(traits);
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  });

  const point = (e: React.PointerEvent): Point => {
    const r = zone.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const commencer = (e: React.PointerEvent) => {
    e.preventDefault();
    zone.current?.setPointerCapture(e.pointerId);
    enCours.current = [point(e)];
    setMessage(null);
    dessiner([...traits, enCours.current]);
  };
  const bouger = (e: React.PointerEvent) => {
    if (!enCours.current) return;
    e.preventDefault();
    enCours.current.push(point(e));
    dessiner([...traits, enCours.current]);
  };
  const finir = () => {
    if (!enCours.current) return;
    const t = enCours.current;
    enCours.current = null;
    setTraits((l) => [...l, t]);
  };

  /** L'image envoyée : seulement la partie signée (avec une marge), au plus 600 px de large. */
  const image = (): string | null => {
    const pts = traits.flat();
    if (!pts.length) return null;
    const m = 12;
    const x0 = Math.max(0, Math.min(...pts.map((p) => p.x)) - m);
    const y0 = Math.max(0, Math.min(...pts.map((p) => p.y)) - m);
    const x1 = Math.max(...pts.map((p) => p.x)) + m;
    const y1 = Math.max(...pts.map((p) => p.y)) + m;
    const echelle = Math.min(1.5, 600 / (x1 - x0));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((x1 - x0) * echelle));
    c.height = Math.max(1, Math.round((y1 - y0) * echelle));
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    const z = zone.current!;
    const k = z.width / z.getBoundingClientRect().width;
    g.drawImage(z, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  };

  const confirmer = () => {
    // (la longueur tracée, en pixels : un point ou un petit trait ne fait pas une signature)
    const longueur = traits.reduce((n, t) => n + t.slice(1).reduce((m, p, i) => m + Math.hypot(p.x - t[i].x, p.y - t[i].y), 0), 0);
    if (longueur < 80) return setMessage("Signature trop courte : le chef signe dans le cadre blanc.");
    if (!nom.trim()) return setMessage("Notez le nom de celui qui signe.");
    const png = image();
    if (png) valider(png, nom.trim());
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Signature du chef de la structure">
      <div className="flex items-center gap-2 border-b border-zinc-200 px-3 py-2">
        <button type="button" onClick={fermer} aria-label="Fermer sans signer" className="cursor-pointer rounded-lg p-2 text-zinc-500">
          <X className="size-6" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">Signature : fin du recensement</div>
          <div className="truncate text-[12px] text-zinc-500">{structure}</div>
        </div>
      </div>
      <div className="space-y-2 px-3 pt-3">
        <p className="text-[13px] text-zinc-600">
          Le <strong>{poste.toLowerCase()}</strong> confirme que l’équipe a fini ici : il signe avec le doigt dans le cadre.
        </p>
        <input
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          placeholder="Nom de celui qui signe"
          aria-label="Nom de celui qui signe"
          autoCapitalize="characters"
          className="h-11 w-full rounded-xl border border-zinc-200 px-3 text-[16px] outline-none focus:border-marque-500 focus:ring-2 focus:ring-marque-200"
        />
      </div>
      <div className="relative m-3 flex-1 overflow-hidden rounded-2xl border-2 border-dashed border-zinc-300">
        <canvas ref={zone} className="absolute inset-0 size-full touch-none" onPointerDown={commencer} onPointerMove={bouger} onPointerUp={finir} onPointerCancel={finir} onPointerLeave={finir} />
        {!traits.length && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-300">
            <PenLine className="size-10" />
            <span className="text-[15px]">Signez ici</span>
          </div>
        )}
        <div className="pointer-events-none absolute right-6 bottom-10 left-6 border-b border-zinc-300" />
      </div>
      {message && <p className="px-3 text-[13px] text-rouge-700">{message}</p>}
      <div className="grid grid-cols-3 gap-2 px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Bouton disabled={!traits.length} onClick={() => setTraits((l) => l.slice(0, -1))}>
          <Undo2 /> Annuler
        </Bouton>
        <Bouton disabled={!traits.length} onClick={() => setTraits([])}>
          <RotateCcw /> Refaire
        </Bouton>
        <Bouton variante="principal" onClick={confirmer}>
          <Check /> Valider
        </Bouton>
      </div>
    </div>,
    document.body,
  );
}
