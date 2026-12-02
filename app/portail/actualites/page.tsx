import { Megaphone } from "lucide-react";
import type { Metadata } from "next";
import { ACompleter, EnTetePage, dateLongue } from "@/components/portail";
import { CONTENU } from "@/lib/portail-contenu";

export const metadata: Metadata = { title: "Actualités et communiqués" };

/** Actualités, communiqués et notes de service publiés par la DGRHAS (lib/portail-contenu.ts). */
export default function PageActualites() {
  const liste = CONTENU.actualites;
  return (
    <>
      <EnTetePage titre="Actualités et communiqués" chapeau="Communiqués, notes de service et avis de la direction à l’attention des agents et des établissements." />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        {liste.length ? (
          <ul className="space-y-4">
            {liste.map((a) => (
              <li key={a.titre + a.date} className="rounded-2xl border border-zinc-200 p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="rounded-full bg-marque-50 px-2.5 py-0.5 font-semibold text-marque-700">{a.type}</span>
                  <time dateTime={a.date} className="text-zinc-500">
                    {dateLongue(a.date)}
                  </time>
                </div>
                <h2 className="mt-3 text-[20px] leading-snug font-bold">{a.titre}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-zinc-600">{a.resume}</p>
                {a.texte?.map((p) => (
                  <p key={p} className="mt-3 text-[15px] leading-relaxed text-zinc-700">
                    {p}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-3xl border border-dashed border-zinc-300 px-6 py-14 text-center">
            <Megaphone className="mx-auto size-10 text-zinc-300" aria-hidden />
            <p className="mt-4 text-[17px] font-bold">Aucun communiqué publié pour le moment</p>
            <p className="mx-auto mt-1 max-w-md text-[14px] leading-relaxed text-zinc-500">Les communiqués, notes de service et avis de la direction paraîtront ici, du plus récent au plus ancien.</p>
            <div className="mt-4">
              <ACompleter quoi="premiers communiqués" />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
