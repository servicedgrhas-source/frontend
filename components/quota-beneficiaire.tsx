"use client";

import { Alerte, Jauge } from "@/components/ui";
import { qs, useApi } from "@/lib/api";
import { useSession } from "@/components/session";

type Places = { prevues: number; utilisees: number };

interface Consommation {
  beneficiaires: {
    id: number;
    nom: string;
    commission: boolean;
    cycles: Record<string, Places>;
    /** Places et dossiers par département (null : non précisé), par cycle et par diplôme. */
    departements: { departementId: number | null; cycles: Record<string, Places>; diplomes: Record<string, Places> }[];
    prevues: number;
    utilisees: number;
  }[];
  libellesCycles: Record<string, string>;
}

/** Même écriture que le serveur : sans accents, majuscules, espaces simples. */
const cle = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/**
 * À la saisie : le bénéficiaire du quota dont ce dossier consomme une place (d'après l'origine,
 * ou la commission si un membre l'apporte), et ses places là où le Pilotage les a mises : dans le
 * département choisi, au cycle du diplôme, ou au diplôme lui-même si ses places sont par diplôme.
 * N'empêche pas d'enregistrer : un dépassement s'affiche au DG dans Pilotage.
 */
export function QuotaBeneficiaire({
  quota,
  cycle,
  departementId,
  diplomeCode,
  origine,
  viaMembre,
  ficheId,
  version,
}: {
  quota: string;
  cycle: string | null;
  departementId?: string;
  diplomeCode?: string;
  origine: string;
  viaMembre: boolean;
  ficheId?: string;
  /** Change après chaque enregistrement pour relire les compteurs. */
  version?: unknown;
}) {
  const { refs } = useSession();
  const conso = useApi<Consommation>(quota ? `/candidats/quota-beneficiaires${qs({ quota, exclure: ficheId, v: String(version ?? "") })}` : null);
  const origines = useApi<{ id: number; libelle: string; beneficiaireId: number | null }[]>("/origines");
  if (!quota || !conso.donnees || !origines.donnees) return null;
  if (!viaMembre && !origine.trim()) return null;

  const parLibelle = new Map(origines.donnees.filter((o) => o.beneficiaireId).map((o) => [cle(o.libelle), o.beneficiaireId!]));
  const k = cle(origine);
  const idBenef = viaMembre
    ? conso.donnees.beneficiaires.find((b) => b.commission)?.id
    : (parLibelle.get(k) ?? (k.startsWith("DDEPPSA") ? parLibelle.get(cle("DDEPPSA du département")) : undefined));
  const b = conso.donnees.beneficiaires.find((x) => x.id === idBenef);

  if (!b)
    return (
      <p className="text-[12px] text-zinc-500 md:col-span-2 xl:col-span-4">
        Cette origine n’est rattachée à <strong>aucun bénéficiaire du quota</strong> : le dossier ne compte dans aucune place. (Le DG la rattache dans Pilotage du recrutement ›
        la campagne › Places par bénéficiaire.)
      </p>
    );

  const libCycle = cycle ? conso.donnees.libellesCycles[cycle]?.toLowerCase() : null;
  const nomDep = (id: number | null) => refs.departements.find((d) => d.id === id)?.nom ?? "département non précisé";
  const regle = refs.regles.find((r) => r.code === diplomeCode);
  // Places données par diplôme (et non par cycle) : le Pilotage refuse de mélanger les deux
  const parDiplome = b.departements.some((d) => Object.values(d.diplomes).some((x) => x.prevues > 0));
  const depId = departementId ? Number(departementId) : null;
  const dep = depId ? b.departements.find((d) => d.departementId === depId) : undefined;

  // Ce qui compte pour ce dossier : département × diplôme, département × cycle, ou le cycle seul
  let ici: Places;
  let ou: string;
  if (depId && cycle && parDiplome && regle) {
    ici = dep?.diplomes[regle.code] ?? { prevues: 0, utilisees: 0 };
    ou = `${nomDep(depId)}, ${regle.libelle}`;
  } else if (depId && cycle) {
    ici = dep?.cycles[cycle] ?? { prevues: 0, utilisees: 0 };
    ou = `${nomDep(depId)}, ${libCycle}`;
  } else if (cycle) {
    ici = b.cycles[cycle];
    ou = `${libCycle}, tous départements (choisissez le département)`;
  } else {
    ici = { prevues: b.prevues, utilisees: b.utilisees };
    ou = "tous cycles (choisissez le diplôme pour voir le cycle)";
  }
  const { prevues, utilisees } = ici;
  const complet = prevues > 0 && utilisees >= prevues;

  // Aucune place ici : où sont les places de ce bénéficiaire pour ce cycle (ou ce diplôme) ?
  const ailleurs =
    prevues === 0 && depId && cycle
      ? b.departements
          .filter((d) => d.departementId !== depId)
          .map((d) => {
            const x = parDiplome && regle ? d.diplomes[regle.code] : d.cycles[cycle];
            return x && x.prevues > 0 ? `${nomDep(d.departementId)} ${x.utilisees}/${x.prevues}` : null;
          })
          .filter(Boolean)
      : [];
  // Par diplôme : les autres diplômes du même cycle qui ont des places dans ce département
  const autresDiplomes =
    prevues === 0 && parDiplome && dep && cycle
      ? Object.entries(dep.diplomes)
          .filter(([code, x]) => x.prevues > 0 && code !== regle?.code && refs.regles.find((r) => r.code === code)?.cycle === cycle)
          .map(([code, x]) => `${refs.regles.find((r) => r.code === code)?.libelle ?? code} ${x.utilisees}/${x.prevues}`)
      : [];
  return (
    <div className="space-y-2 md:col-span-2 xl:col-span-4">
      <div className="rounded-2xl bg-zinc-50 px-4 py-3 text-[13px]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span>
            Bénéficiaire du quota : <strong>{b.nom}</strong> — {ou}
            {parDiplome && <span className="text-zinc-400"> (places par diplôme)</span>}
          </span>
          <span className={`tabular-nums ${complet ? "font-semibold text-or-700" : "text-zinc-600"}`}>
            {utilisees} / {prevues} place(s) utilisée(s){prevues > utilisees ? ` · ce dossier sera le ${utilisees === 0 ? "1er" : `${utilisees + 1}e`}` : ""}
          </span>
        </div>
        {prevues > 0 && (
          <div className="mt-2">
            <Jauge valeur={utilisees} max={prevues} />
          </div>
        )}
      </div>
      {prevues === 0 && (
        <Alerte ton="jaune">
          Aucune place n’est prévue pour <strong>{b.nom}</strong> ({ou}) dans le quota {quota}.
          {autresDiplomes.length > 0 && ` Dans ce département, ses places du ${libCycle} sont : ${autresDiplomes.join(", ")}.`}
          {ailleurs.length > 0 && ` Ses places ${parDiplome && regle ? regle.libelle : `du ${libCycle}`} sont ailleurs : ${ailleurs.join(", ")}.`} Vous pouvez enregistrer : le DG verra
          ce dossier en plus (Pilotage du recrutement › Campagne {quota} › Places par bénéficiaire).
        </Alerte>
      )}
      {complet && (
        <Alerte ton="jaune">
          Les <strong>{prevues} place(s)</strong> de {b.nom} ({ou}) sont déjà toutes utilisées. Vous pouvez enregistrer quand même : le dépassement apparaîtra en rouge au DG dans
          Pilotage.
        </Alerte>
      )}
    </div>
  );
}
