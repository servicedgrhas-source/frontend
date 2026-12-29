"use client";

import { CheckCircle2, ChevronDown } from "lucide-react";
import { useState } from "react";
import { cx } from "@/components/ui";

/**
 * « À la disposition de la DGRHAS » ou « de la DDEPPSA … » (28/12/2026) : relevé de ses fonctions, il
 * n'est plus dans son école ni dans son bureau et attend qu'on le réutilise.
 */
export interface Disposition {
  id: number;
  /** DGRHAS ou DDEPPSA. */
  type: string;
  nom: string;
  departementId: number | null;
}

export function nomDeDisposition(liste: Disposition[], id: number) {
  const d = liste.find((x) => x.id === id);
  return d ? `À la disposition de la ${d.nom}` : "À la disposition (attend une affectation)";
}
/** Les plus probables : la DDEPPSA du département puis la DGRHAS ; à l'administration centrale, la DGRHAS seule. */
export const dispositionsProches = (liste: Disposition[], departementId: number | null) => [...liste.filter((x) => x.type !== "DGRHAS" && departementId !== null && x.departementId === departementId), ...liste.filter((x) => x.type === "DGRHAS")];

/** Le choix, dans la liste « Où travaille-t-il ? » : les plus probables, les autres DDEPPSA se déplient. */
export function GroupeDisposition({ liste, departementId, actuel, choisir, deplie = false }: { liste: Disposition[]; departementId: number | null; actuel: number | null; choisir: (id: number) => void; deplie?: boolean }) {
  const [toutes, setToutes] = useState(deplie);
  const proches = dispositionsProches(liste, departementId);
  const reste = liste.filter((x) => !proches.includes(x));
  // (celle déjà choisie se voit toujours)
  const vues = [...proches, ...(toutes ? reste : reste.filter((x) => x.id === actuel))];
  const ligne = "flex min-h-12 w-full cursor-pointer items-center gap-2 border-t border-or-200 px-3 py-2 text-left active:bg-or-100";
  return (
    <section className="overflow-hidden rounded-2xl bg-or-50 ring-1 ring-or-200">
      <p className="px-3 py-2 text-[13px] leading-snug text-or-800">
        <strong>Il n’a plus de poste</strong> (relevé de ses fonctions…) et attend une affectation :
      </p>
      <ul>
        {vues.map((x) => (
          <li key={x.id}>
            <button type="button" data-disposition={x.id} onClick={() => choisir(x.id)} className={cx(ligne, x.id === actuel && "bg-or-100")}>
              <span className={cx("min-w-0 flex-1 text-[15px] leading-snug", x.id === actuel ? "font-semibold text-or-800" : "text-encre")}>À la disposition de la {x.nom}</span>
              {x.id === actuel && <CheckCircle2 className="size-5 shrink-0 text-or-700" />}
            </button>
          </li>
        ))}
        {!toutes && reste.length > 0 && (
          <li>
            <button type="button" onClick={() => setToutes(true)} className={cx(ligne, "text-[14px] font-medium text-or-800")}>
              <span className="min-w-0 flex-1">{proches.some((x) => x.type !== "DGRHAS") ? "D’une autre DDEPPSA…" : "De la DDEPPSA d’un département…"}</span>
              <ChevronDown className="size-5 shrink-0" />
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
