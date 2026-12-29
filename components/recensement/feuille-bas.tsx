"use client";

/*
 * La fenêtre du bas du recensement (sortie de la page du terrain le 19/12/2026) : elle monte du bas
 * de l'écran, comme dans une application de téléphone. Quand le clavier s'ouvre, elle tient dans la
 * partie encore visible : la recherche reste en haut, les propositions juste en dessous, rien n'est
 * caché par le clavier.
 */
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/components/ui";
import { useBloquerDefilement } from "@/lib/bloquer-defilement";
import { useRetourTelephone } from "@/lib/retour-telephone";

/** La partie de l'écran que le clavier ne couvre pas. */
function useZoneVisible() {
  const [zone, setZone] = useState<{ haut: number; hauteur: number; clavier: boolean } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const lire = () => setZone({ haut: v.offsetTop, hauteur: v.height, clavier: window.innerHeight - v.height > 120 });
    lire();
    v.addEventListener("resize", lire);
    v.addEventListener("scroll", lire);
    return () => {
      v.removeEventListener("resize", lire);
      v.removeEventListener("scroll", lire);
    };
  }, []);
  return zone;
}

/**
 * Centrée sur un grand écran. `haut` et `pied` ne défilent pas (la recherche, le bouton principal) ;
 * `pleine` : toujours la même hauteur (une liste qui se filtre ne fait pas sauter la fenêtre) ;
 * `demande` : `fermer` peut poser une question et laisser la fenêtre ouverte (le retour du téléphone aussi).
 */
export function FeuilleBas({ titre, fermer, children, haut, pied, pleine, demande }: { titre: string; fermer: () => void; children: React.ReactNode; haut?: React.ReactNode; pied?: React.ReactNode; pleine?: boolean; demande?: boolean }) {
  useRetourTelephone(true, fermer, demande);
  useBloquerDefilement();
  const zone = useZoneVisible();
  useEffect(() => {
    const echap = (e: KeyboardEvent) => e.key === "Escape" && fermer();
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [fermer]);
  const clavier = !!zone?.clavier;
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/40" onClick={fermer}>
      <div className="absolute inset-x-0 flex items-end justify-center sm:items-center sm:p-6" style={zone ? { top: zone.haut, height: zone.hauteur } : { top: 0, bottom: 0 }}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={titre}
          onClick={(e) => e.stopPropagation()}
          className={cx("flex w-full flex-col bg-white shadow-xl sm:max-w-lg sm:rounded-3xl", clavier ? "max-h-full rounded-t-2xl" : "max-h-[92%] rounded-t-3xl", pleine && (clavier ? "h-full" : "h-[85%]"))}
        >
          {!clavier && <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-300 sm:hidden" />}
          <div className={cx("flex shrink-0 items-center gap-2 border-b border-zinc-100 px-4", clavier ? "py-0.5" : "pt-1 pb-2")}>
            <h2 className="min-w-0 flex-1 text-[17px] leading-tight font-semibold text-encre">{titre}</h2>
            <button type="button" onClick={fermer} aria-label="Fermer" className="cursor-pointer rounded-full p-2 text-zinc-500 active:bg-zinc-100">
              <X className="size-5" />
            </button>
          </div>
          {haut && <div className={cx("shrink-0 px-4", clavier ? "py-2" : "pt-3 pb-2")}>{haut}</div>}
          <div className={cx("min-h-0 overflow-y-auto overscroll-contain px-4", pleine && "flex-1", haut ? "pt-1" : "pt-3", pied ? "pb-3" : "pb-[max(1rem,env(safe-area-inset-bottom))]")}>{children}</div>
          {pied && <div className={cx("shrink-0 border-t border-zinc-100 bg-white px-4 sm:rounded-b-3xl", clavier ? "py-2" : "pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]")}>{pied}</div>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
