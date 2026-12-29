import Link from "next/link";
import type { DepartDuChef } from "@/lib/structures";

const SUITE: Record<DepartDuChef["motif"], (vers?: string | null) => string> = {
  DISPOSITION: () => " est à la disposition",
  MUTE: (vers) => (vers ? ` est maintenant à ${vers}` : " a changé de poste"),
  RETRAITE: () => " est à la retraite",
  DECEDE: () => " est décédé(e)",
  PARTI: () => " ne travaille plus ici",
  INCONNU: () => " : personne ici ne connaît ce nom",
};

/** Après « poste vacant », quand il l'est devenu tout seul (29/12/2026) : « depuis le 29/12/2026 (X est à la disposition) ». */
export function PourquoiVacant({ depart }: { depart?: DepartDuChef | null }) {
  if (!depart) return null;
  return (
    <>
      {" "}
      depuis le {new Date(depart.le).toLocaleDateString("fr-FR")} (
      <Link href={`/personnel/agents/${depart.id}`} className="font-medium hover:underline">
        {depart.nom}
      </Link>
      {SUITE[depart.motif](depart.vers)})
    </>
  );
}

/** Avant de déplacer un chef, de le nommer ailleurs ou d'écrire sa retraite (29/12/2026) : le poste qu'il laisse. */
export function PosteLaisseVacant({ postes, children }: { postes: string[] | undefined; children?: React.ReactNode }) {
  if (!postes?.length) return null;
  return (
    <p role="status" className="mt-1.5 rounded-lg bg-or-100 px-2.5 py-1.5 text-[12px] text-or-700">
      {postes.length > 1 ? "Ses postes actuels deviennent vacants" : "Son poste actuel devient vacant"} : <strong>{postes.join(" ; ")}</strong>. {children}
    </p>
  );
}
