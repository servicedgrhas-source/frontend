"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, type ReactNode } from "react";
import { PagesA4, StyleImpressionA4, type Bloc, type Tableau } from "@/components/pages-a4";
import { Alerte, Bouton, Chargement } from "@/components/ui";
import { lireSession, useApi } from "@/lib/api";

/** Le classeur au modèle de la bourse, tel que le serveur le donne pour l'Excel. */
interface LigneListe {
  nom: string;
  cycle: string;
  departement: string;
  etablissement: string;
  vague: string;
  montant: number;
  telephone: string;
  obs: string;
}
interface FeuilleListe {
  type: "LISTE";
  nom: string;
  entete: "CABINET" | "DGRHAS";
  titre: string;
  periode: string;
  sousTitre: string | null;
  blocs: { titre: string | null; lignes: LigneListe[] }[];
  signature: boolean;
}
interface LigneRetrait {
  nom: string;
  cycle: string;
  departement: string;
  montant: number;
  mois: number;
  obs: string;
  date: string;
}
interface FeuilleRetraits {
  type: "RETRAITS";
  nom: string;
  titre: string;
  sousTitre: string | null;
  lignes: LigneRetrait[];
}
interface FeuilleRecap {
  type: "RECAP";
  nom: string;
  titre: string;
  periode: string;
  departements: { nom: string; cycles: { libelle: string; effectif: number; montant: number }[] }[];
  arrete: string;
}
interface Classeur {
  nomFichier: string;
  feuilles: (FeuilleListe | FeuilleRetraits | FeuilleRecap)[];
  signature: { titre: string; nom: string };
}

const fcfa = (n: number) => (n ? n.toLocaleString("fr-FR") : "-");
const SEP = <div>-----------</div>;

/** L'en-tête du modèle : le ministère (et la DGRHAS sur les feuilles des départements) à gauche, la République à droite. */
function Entete({ dgrhas, etoiles = false }: { dgrhas: boolean; etoiles?: boolean }) {
  const sep = etoiles ? <div>*************</div> : SEP;
  return (
    <div className="flex items-start justify-between text-[10pt] font-bold leading-tight">
      <div className="w-[45%] text-center">
        <div>MINISTERE DE L’ENSEIGNEMENT PRESCOLAIRE,</div>
        <div>PRIMAIRE, SECONDAIRE ET DE L’ALPHABETISATION</div>
        {sep}
        <div>CABINET</div>
        {sep}
        {dgrhas && (
          <>
            <div>DIRECTION GENERALE DES RESSOURCES HUMAINES</div>
            <div>ET DE L’ADMINISTRATION SCOLAIRE</div>
            {SEP}
          </>
        )}
      </div>
      <div className="w-[30%] text-center">
        <div>REPUBLIQUE DU CONGO</div>
        <div>{etoiles ? "Unité * Travail * Progrès" : "Unité - Travail - Progrès"}</div>
        {SEP}
      </div>
    </div>
  );
}

const Titre = ({ children, petit = false }: { children: ReactNode; petit?: boolean }) => <div className={`mt-2 text-center font-bold ${petit ? "text-[10.5pt]" : "text-[12pt]"}`}>{children}</div>;

/**
 * Listes du pointage du bottin imprimées ou enregistrées en PDF (DGRHAS, 03/12/2026), au modèle de
 * « Bourse Octobre 2026 Final.xlsx » comme l'Excel : liste générale, feuilles des départements par
 * cycle, RECAP, RETRAITS. ?liste= (ajoutes, sortis, payes) ou ?mois= (ce qu'a donné un bottin).
 */
export function ImpressionListeBottin() {
  const params = useSearchParams();
  const base = params.get("population") === "COMMUNAUTAIRE" ? "/enrolement/bottin/communautaires" : "/enrolement/bottin";
  const mois = /^\d{4}-\d{2}$/.test(params.get("mois") ?? "") ? params.get("mois") : null;
  const liste = ["ajoutes", "sortis", "payes"].includes(params.get("liste") ?? "") ? params.get("liste") : "sortis";
  const r = useApi<Classeur>(mois ? `${base}/mois/${mois}?format=modele` : `${base}/listes/${liste}?format=modele`);
  const titre = r.donnees?.nomFichier ?? "Pointage du bottin";
  useEffect(() => {
    if (!lireSession().jeton) window.location.href = "/connexion";
    document.title = titre;
  }, [titre]);

  const contenu = useMemo(() => {
    if (!r.donnees) return null;
    const doc = r.donnees;
    const blocs: Bloc[] = [];
    const tableaux: Record<string, Tableau> = {
      liste: {
        className: "text-[8pt]",
        colonnes: (
          <colgroup>
            {[4, 21, 8, 7, 12, 7, 8, 9, 9, 8, 9].map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
        ),
        entete: (
          <tr>
            {["N°", "Noms et prénoms", "Cycle", "Départ.", "Etablissement (à compléter)", "Vague", "Montant", "CNI", "Emargement", "Téléphone", "Obs."].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        ),
      },
      retraits: {
        className: "text-[8pt]",
        colonnes: (
          <colgroup>
            {[5, 26, 10, 10, 9, 8, 10, 13, 9].map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
        ),
        entete: (
          <tr>
            {["N°", "Noms et prénoms", "Cycle", "Départ.", "Montant par mois", "Nombre de mois", "Total", "Obs", "Date Prise en charge"].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        ),
      },
      recap: {
        className: "text-[8.5pt]",
        colonnes: (
          <colgroup>
            {[5, 15, 26, 9, 11, 9, 12, 13].map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
        ),
        entete: (
          <tr>
            {["N°", "Département", "Cycle", "Effectif", "Montant/mois", "Nbre de mois", "Total Cycle", "Total Département"].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        ),
      },
    };
    const signature = (cle: string) =>
      blocs.push({
        cle,
        type: "libre",
        garderAvecPrecedent: true,
        contenu: (
          <div className="mt-4 ml-[58%] text-[10.5pt]">
            <div>Fait à Brazzaville, le</div>
            <div className="mt-3">{doc.signature.titre}</div>
            <div className="mt-14 font-bold">{doc.signature.nom}</div>
          </div>
        ),
      });
    doc.feuilles.forEach((f, fi) => {
      const p = `f${fi}`;
      if (f.type === "LISTE") {
        blocs.push({
          cle: `${p}-entete`,
          type: "libre",
          nouvellePage: fi > 0,
          garderAvecSuivant: true,
          contenu: (
            <div className="mb-2">
              <Entete dgrhas={f.entete === "DGRHAS"} />
              <Titre>{f.titre}</Titre>
              <Titre>{f.periode.trim()}</Titre>
              {f.sousTitre && <Titre>{f.sousTitre}</Titre>}
            </div>
          ),
        });
        f.blocs.forEach((b, bi) => {
          if (b.titre)
            blocs.push({
              cle: `${p}-b${bi}`,
              type: "libre",
              garderAvecSuivant: true,
              contenu: (
                <div className="mt-3 mb-1">
                  <Titre petit>{b.titre}</Titre>
                </div>
              ),
            });
          b.lignes.forEach((l, i) =>
            blocs.push({
              cle: `${p}-b${bi}-${i}`,
              type: "ligne",
              tableau: "liste",
              contenu: () => (
                <tr data-ligne={`${p}-b${bi}-${i}`}>
                  <td className="text-center tabular-nums">{i + 1}</td>
                  <td>{l.nom}</td>
                  <td>{l.cycle}</td>
                  <td>{l.departement}</td>
                  <td>{l.etablissement}</td>
                  <td className="text-center">{l.vague}</td>
                  <td className="text-right tabular-nums">{fcfa(l.montant)}</td>
                  <td />
                  <td />
                  <td>{l.telephone}</td>
                  <td>{l.obs}</td>
                </tr>
              ),
            }),
          );
          blocs.push({
            cle: `${p}-b${bi}-total`,
            type: "ligne",
            tableau: "liste",
            contenu: (
              <tr data-ligne={`${p}-b${bi}-total`} className="font-bold">
                <td />
                <td>TOTAL</td>
                <td colSpan={4} />
                <td className="text-right tabular-nums">{fcfa(b.lignes.reduce((s, l) => s + l.montant, 0))}</td>
                <td colSpan={4} />
              </tr>
            ),
          });
        });
        if (f.signature) signature(`${p}-signature`);
      } else if (f.type === "RETRAITS") {
        blocs.push({
          cle: `${p}-entete`,
          type: "libre",
          nouvellePage: fi > 0,
          garderAvecSuivant: true,
          contenu: (
            <div className="mb-3">
              <Entete dgrhas={false} etoiles />
              <Titre>{f.titre}</Titre>
              {f.sousTitre && <Titre petit>{f.sousTitre}</Titre>}
            </div>
          ),
        });
        if (!f.lignes.length) blocs.push({ cle: `${p}-vide`, type: "libre", contenu: <div className="mt-2 text-center text-[10pt] italic">Personne.</div> });
        f.lignes.forEach((l, i) =>
          blocs.push({
            cle: `${p}-${i}`,
            type: "ligne",
            tableau: "retraits",
            contenu: () => (
              <tr data-ligne={`${p}-${i}`}>
                <td className="text-center tabular-nums">{i + 1}</td>
                <td>{l.nom}</td>
                <td>{l.cycle}</td>
                <td>{l.departement}</td>
                <td className="text-right tabular-nums">{fcfa(l.montant)}</td>
                <td className="text-center tabular-nums">{l.mois}</td>
                <td className="text-right tabular-nums">{fcfa(l.montant * l.mois)}</td>
                <td className="text-center">{l.obs}</td>
                <td className="text-center">{l.date}</td>
              </tr>
            ),
          }),
        );
      } else {
        blocs.push({
          cle: `${p}-entete`,
          type: "libre",
          nouvellePage: fi > 0,
          garderAvecSuivant: true,
          contenu: (
            <div className="mb-3">
              <Entete dgrhas />
              <Titre>{f.titre}</Titre>
              <Titre>{f.periode.trim()}</Titre>
              <Titre>RECAPITULATIF</Titre>
            </div>
          ),
        });
        // Un département par ligne, ses cycles empilés (une ligne du tableau ne se coupe pas)
        f.departements.forEach((d, i) => {
          const pile = (v: (c: FeuilleRecap["departements"][number]["cycles"][number]) => ReactNode, cls = "") => (
            <td className="!p-0">
              {d.cycles.map((c, k) => (
                <div key={k} className={`px-1 ${cls} ${k ? "border-t border-black" : ""}`}>
                  {v(c) || " "}
                </div>
              ))}
            </td>
          );
          blocs.push({
            cle: `${p}-${i}`,
            type: "ligne",
            tableau: "recap",
            contenu: (
              <tr data-ligne={`${p}-${i}`}>
                <td className="text-center">{i + 1}</td>
                <td>{d.nom.toUpperCase()}</td>
                {pile((c) => c.libelle)}
                {pile((c) => (c.effectif ? c.effectif : ""), "text-center tabular-nums")}
                {pile((c) => (c.effectif ? fcfa(c.montant) : ""), "text-center tabular-nums")}
                {pile((c) => (c.effectif ? 1 : ""), "text-center")}
                {pile((c) => fcfa(c.effectif * c.montant), "text-right tabular-nums")}
                <td className="text-right tabular-nums">{fcfa(d.cycles.reduce((s, c) => s + c.effectif * c.montant, 0))}</td>
              </tr>
            ),
          });
        });
        const tous = f.departements.flatMap((d) => d.cycles);
        const total = tous.reduce((s, c) => s + c.effectif * c.montant, 0);
        blocs.push({
          cle: `${p}-total`,
          type: "ligne",
          tableau: "recap",
          contenu: (
            <tr data-ligne={`${p}-total`} className="font-bold">
              <td colSpan={3} className="text-center">
                TOTAL GENERAL
              </td>
              <td className="text-center tabular-nums">{tous.reduce((s, c) => s + c.effectif, 0)}</td>
              <td />
              <td />
              <td className="text-right tabular-nums">{fcfa(total)}</td>
              <td className="text-right tabular-nums">{fcfa(total)}</td>
            </tr>
          ),
        });
        blocs.push({ cle: `${p}-arrete`, type: "libre", garderAvecPrecedent: true, contenu: <div className="mt-3 text-[10pt]">{f.arrete}</div> });
        signature(`${p}-signature`);
      }
    });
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
    <div className="police-gill-condensee min-h-screen bg-zinc-200 py-6 print:bg-white print:py-0">
      <StyleImpressionA4 paysage />
      <div className="no-print mx-auto mb-4 flex w-[297mm] flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-zinc-700">{titre}</span>
        <Bouton variante="principal" onClick={() => window.print()}>
          Imprimer / Enregistrer en PDF
        </Bouton>
      </div>
      <PagesA4 paysage blocs={contenu.blocs} tableaux={contenu.tableaux} pied={{ gauche: titre, droite: `MEPPSA ${new Date().getFullYear()}` }} classeFeuille="feuille-liste" margeHaut={10} margeCote={10} margeBas={18} />
    </div>
  );
}
