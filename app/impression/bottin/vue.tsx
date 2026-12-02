"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EnteteOfficielle, SignatureOfficielle, editeLe } from "@/components/impression-officielle";
import { PagesA4, StyleImpressionA4, type Bloc, type Tableau } from "@/components/pages-a4";
import { Alerte, Bouton, Chargement } from "@/components/ui";
import { lireSession, qs, useApi } from "@/lib/api";

interface Bottin {
  /** « Fonctionnaires · département : Niari » */
  portee: string;
  /**
   * Une ligne = une liste de valeurs (et non un objet, plus léger pour 30 000 agents et plus), dans
   * l'ordre : noms et prénoms, genre, type, date de naissance, lieu de naissance, matricule, lieu
   * de service, département.
   */
  lignes: [string, "M" | "F" | null, string, string | null, string | null, string | null, string | null, string | null][];
  signature: { titre: string; nom: string | null; lieu: string };
}

const dateFr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const nf = new Intl.NumberFormat("fr-FR");
const PIED = { gauche: "Bottin du personnel", droite: "MEPPSA · DGRHAS" };

/**
 * Bottin du personnel imprimé (DG, 24/10/2026) : la liste par ordre alphabétique, avec l'en-tête
 * du ministère, des pages numérotées et la signature du Directeur général ; filtrée comme la base
 * (type d'agent, département…), pour répondre à une administration ou faire l'état des effectifs.
 */
export function ImpressionBottin() {
  const params = useSearchParams();
  const filtres = Object.fromEntries([...params.entries()].filter(([k]) => k !== "page"));
  const b = useApi<Bottin>(`/recensement/bottin${qs(filtres)}`);
  useEffect(() => {
    if (!lireSession().jeton) window.location.href = "/connexion";
    document.title = "Bottin du personnel";
  }, []);
  const portee = b.donnees?.portee ?? "";
  // Toutes les pages sont-elles affichées ? (le bottin complet les met en place peu à peu)
  const [pret, setPret] = useState(false);
  const surPret = useCallback(() => setPret(true), []);

  const contenu = useMemo(() => {
    if (!b.donnees) return null;
    const d = b.donnees;
    const tableaux: Record<string, Tableau> = {
      bottin: {
        className: "text-[7.5pt]",
        colonnes: (
          <colgroup>
            <col style={{ width: "5%" }} />
            <col style={{ width: "22%" }} />
            <col style={{ width: "5.5%" }} />
            <col style={{ width: "12.5%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "23%" }} />
            <col style={{ width: "12%" }} />
          </colgroup>
        ),
        entete: (
          <tr>
            <th>N°</th>
            <th>Noms et prénoms</th>
            <th>Genre</th>
            <th>Type</th>
            <th>Né(e) le</th>
            <th>Lieu de naissance</th>
            <th>Lieu de service</th>
            <th>Département</th>
          </tr>
        ),
      },
    };
    const blocs: Bloc[] = [
      {
        cle: "entete",
        type: "libre",
        garderAvecSuivant: true,
        contenu: <EnteteOfficielle titre="BOTTIN DU PERSONNEL" sousTitre={`${portee} — situation au ${new Date().toLocaleDateString("fr-FR")} : ${nf.format(d.lignes.length)} agent(s)`} sousNumero={editeLe()} />,
      },
      ...d.lignes.map(
        ([nomComplet, genre, statut, dateNaissance, lieuNaissance, matricule, lieuService, departement], i): Bloc => ({
          cle: `l${i}`,
          type: "ligne",
          tableau: "bottin",
          // Fabriquée seulement quand elle s'affiche (mesure, puis sa page)
          contenu: () => (
            <tr data-ligne={`l${i}`}>
              <td className="text-center tabular-nums">{i + 1}</td>
              <td>
                <strong>{nomComplet}</strong>
                {matricule && <div className="text-[6.5pt]">Mle {matricule}</div>}
              </td>
              <td className="text-center">{genre ?? "—"}</td>
              <td>{statut}</td>
              <td className="text-center tabular-nums">{dateFr(dateNaissance)}</td>
              <td>{lieuNaissance ?? "—"}</td>
              <td>{lieuService ?? "—"}</td>
              <td>{departement ?? "—"}</td>
            </tr>
          ),
        }),
      ),
      {
        cle: "signature",
        type: "libre",
        // Jamais seule en haut d'une page (DG, 26/10/2026)
        garderAvecPrecedent: true,
        contenu: (
          <>
            <div className="mt-3 text-[9pt]">
              Arrêté la présente liste à <strong>{nf.format(d.lignes.length)}</strong> agent(s).
            </div>
            <SignatureOfficielle titre={d.signature.titre} nom={d.signature.nom} lieu={d.signature.lieu} />
          </>
        ),
      },
    ];
    return { blocs, tableaux };
  }, [b.donnees, portee]);

  if (b.erreur)
    return (
      <div className="p-6">
        <Alerte>{b.erreur}</Alerte>
      </div>
    );
  if (!contenu) return <Chargement texte="Préparation du bottin : avec tout le personnel, comptez une à deux minutes." />;
  return (
    <div className="min-h-screen bg-zinc-200 py-6 print:bg-white print:py-0">
      <StyleImpressionA4 />
      <div className="no-print mx-auto mb-4 flex w-[210mm] flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-zinc-700">
          Bottin du personnel — {portee} ({nf.format(b.donnees!.lignes.length)} agent(s))
        </span>
        <Bouton variante="principal" disabled={!pret} onClick={() => window.print()} title={pret ? undefined : "Disponible dès que toutes les pages sont en place"}>
          {pret ? "Imprimer / Enregistrer en PDF" : "Mise en pages en cours…"}
        </Bouton>
      </div>
      <PagesA4 blocs={contenu.blocs} tableaux={contenu.tableaux} pied={PIED} classeFeuille="feuille-liste" margeCote={10} surPret={surPret} />
    </div>
  );
}
