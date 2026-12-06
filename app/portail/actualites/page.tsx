import type { Metadata } from "next";
import { EnTetePage } from "@/components/portail";
import { ListeActualites } from "./liste";

export const metadata: Metadata = { title: "Actualités et communiqués" };

/** Actualités, communiqués et notes de service publiés par la DGRHAS (Administration › Site public). */
export default function PageActualites() {
  return (
    <>
      <EnTetePage titre="Actualités et communiqués" chapeau="Communiqués, notes de service et avis de la direction à l’attention des agents et des établissements." />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <ListeActualites />
      </div>
    </>
  );
}
