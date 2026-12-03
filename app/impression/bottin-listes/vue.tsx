"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { EnteteOfficielle, editeLe } from "@/components/impression-officielle";
import { PagesA4, StyleImpressionA4, type Bloc, type Tableau } from "@/components/pages-a4";
import { Alerte, Bouton, Chargement } from "@/components/ui";
import { lireSession, useApi } from "@/lib/api";
import { GENERE_PAR } from "@/lib/prestations";

interface ListeImprimable {
  titre: string;
  colonnes: { titre: string; largeur: number }[];
  lignes: string[][];
}

/**
 * Listes du pointage du bottin imprimées ou enregistrées en PDF (DG, 03/12/2026) : volontaires
 * ajoutés, sortis par le bottin, payés aujourd'hui ; les mêmes colonnes que l'écran et l'Excel.
 */
export function ImpressionListeBottin() {
  const params = useSearchParams();
  const liste = ["ajoutes", "sortis", "payes"].includes(params.get("liste") ?? "") ? params.get("liste") : "sortis";
  const base = params.get("population") === "COMMUNAUTAIRE" ? "/enrolement/bottin/communautaires" : "/enrolement/bottin";
  const r = useApi<ListeImprimable>(`${base}/listes/${liste}`);
  const titre = r.donnees?.titre ?? "Pointage du bottin";
  useEffect(() => {
    if (!lireSession().jeton) window.location.href = "/connexion";
    document.title = titre;
  }, [titre]);

  const contenu = useMemo(() => {
    if (!r.donnees) return null;
    const total = r.donnees.colonnes.reduce((s, c) => s + c.largeur, 0) || 1;
    const tableaux: Record<string, Tableau> = {
      liste: {
        className: "text-[7pt]",
        colonnes: (
          <colgroup>
            <col style={{ width: "3%" }} />
            {r.donnees.colonnes.map((c) => (
              <col key={c.titre} style={{ width: `${(c.largeur / total) * 97}%` }} />
            ))}
          </colgroup>
        ),
        entete: (
          <tr>
            <th>N°</th>
            {r.donnees.colonnes.map((c) => (
              <th key={c.titre}>{c.titre}</th>
            ))}
          </tr>
        ),
      },
    };
    const blocs: Bloc[] = [
      {
        cle: "entete",
        type: "libre",
        garderAvecSuivant: true,
        contenu: <EnteteOfficielle titre={r.donnees.titre.toUpperCase()} sousTitre={`${r.donnees.lignes.length} personne(s)`} sousNumero={editeLe()} />,
      },
      ...r.donnees.lignes.map(
        (x, i): Bloc => ({
          cle: `l${i}`,
          type: "ligne",
          tableau: "liste",
          contenu: (
            <tr data-ligne={`l${i}`}>
              <td className="whitespace-nowrap text-center tabular-nums">{i + 1}</td>
              {x.map((v, j) => (
                <td key={j} className={j === 0 ? "" : "text-center"}>
                  {v || "—"}
                </td>
              ))}
            </tr>
          ),
        }),
      ),
      {
        cle: "fin",
        type: "libre",
        garderAvecPrecedent: true,
        contenu: (
          <div className="mt-3 text-[9pt]">
            Arrêtée la présente liste à <strong>{r.donnees.lignes.length}</strong> personne(s).
          </div>
        ),
      },
    ];
    return { blocs, tableaux };
  }, [r.donnees]);

  if (r.erreur)
    return (
      <div className="p-6">
        <Alerte>{r.erreur}</Alerte>
      </div>
    );
  if (!contenu || !r.donnees) return <Chargement texte="Préparation de la liste…" />;
  return (
    <div className="min-h-screen bg-zinc-200 py-6 print:bg-white print:py-0">
      <StyleImpressionA4 paysage />
      <div className="no-print mx-auto mb-4 flex w-[297mm] flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-zinc-700">
          {titre} ({r.donnees.lignes.length} personne(s))
        </span>
        <Bouton variante="principal" onClick={() => window.print()}>
          Imprimer / Enregistrer en PDF
        </Bouton>
      </div>
      <PagesA4
        paysage
        blocs={contenu.blocs}
        tableaux={contenu.tableaux}
        pied={{ gauche: titre, droite: "MEPPSA · DGRHAS", mention: GENERE_PAR }}
        classeFeuille="feuille-liste"
        margeHaut={10}
        margeCote={10}
        margeBas={20}
      />
    </div>
  );
}
