import Link from "next/link";
import type { DepartDuChef } from "@/lib/structures";

const SUITE: Record<DepartDuChef["motif"], string> = {
  DISPOSITION: " est à la disposition",
  PARTI: " ne travaille plus ici",
  INCONNU: " : personne ici ne connaît ce nom",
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
      {SUITE[depart.motif]})
    </>
  );
}
