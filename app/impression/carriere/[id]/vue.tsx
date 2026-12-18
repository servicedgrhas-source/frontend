"use client";

import { useParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { EnteteOfficielle, SignatureOfficielle, editeLe } from "@/components/impression-officielle";
import { PagesA4, StyleImpressionA4, type Bloc, type Tableau } from "@/components/pages-a4";
import { dateEntree, dateFr, type DossierCarriere, GENRES, LIBELLE_ENTREE, retraiteEnClair } from "@/components/recensement/carriere";
import { appreciation } from "@/components/recensement/evaluation";
import { Alerte, Bouton, Chargement } from "@/components/ui";
import { lireSession, useApi } from "@/lib/api";
import { romain } from "@/lib/libelles";

/** « 23/10/2026 à 21:17 » */

/**
 * Dossier de carrière imprimé (A4), tel que le bureau du fichier le tient (DG, 24/10/2026) :
 * identification, situation professionnelle, situation matrimoniale (avec les enfants), puis les
 * étapes de la carrière dans l'ordre (grades et échelons successifs, affectations successives…),
 * chacune avec son acte ; signé par le Directeur général, il peut être remis à l'agent ou à une
 * administration.
 */
export function ImpressionCarriere() {
  const { id } = useParams<{ id: string }>();
  const { donnees: d, erreur } = useApi<DossierCarriere>(`/recensement/agents/${id}/carriere`);
  useEffect(() => {
    if (!lireSession().jeton) window.location.href = "/connexion";
  }, []);
  useEffect(() => {
    if (d) document.title = `Dossier de carrière - ${d.agent.nomComplet}`;
  }, [d]);
  const contenu = useMemo(() => (d ? construire(d) : null), [d]);

  if (erreur)
    return (
      <div className="p-6">
        <Alerte>{erreur}</Alerte>
      </div>
    );
  if (!d || !contenu) return <Chargement />;
  return (
    <div className="min-h-screen bg-zinc-200 py-6 print:bg-white print:py-0">
      <StyleImpressionA4 />
      <div className="no-print mx-auto mb-4 flex w-[210mm] items-center justify-between">
        <span className="text-sm text-zinc-700">
          Dossier de carrière — {d.agent.nomComplet} ({d.elements.length} élément(s))
        </span>
        <Bouton variante="principal" onClick={() => window.print()}>
          Imprimer / Enregistrer en PDF
        </Bouton>
      </div>
      <PagesA4 blocs={contenu.blocs} tableaux={contenu.tableaux} pied={contenu.pied} classeFeuille="feuille-liste" margeCote={14} />
    </div>
  );
}

/**
 * Catégorie, échelle et échelon en chiffres romains sur la fiche imprimée (18/12/2026) : la saisie
 * reste en chiffres partout ; à l'impression, chaque nombre seul devient romain (« 2 » → « II »,
 * « Échelle 3 » → « Échelle III », « HC 2 » → « HC II »).
 */
const enRomains = (t: string) => t.replace(/\b\d{1,2}\b/g, (x) => romain(Number(x)));
/** « échelon III », « échelon II hors classe ». */
const echelonRomain = (k: string, horsClasse = "Hors classe") => (k.startsWith("HC ") ? `échelon ${enRomains(k.slice(3))} ${horsClasse.toLowerCase()}` : `échelon ${enRomains(k)}`);

function construire(d: DossierCarriere) {
  const v = d.situation.valeurs;
  const val = (k: string) => v[k]?.valeur ?? "—";
  const av = d.situation.avancement;
  const f = d.famille;
  const evaluations = d.evaluations ?? [];
  const ligne = (l: string, x: React.ReactNode) => (
    <div className="flex gap-2 py-0.5 text-[10pt]">
      <div className="w-[38%] text-zinc-700">{l}</div>
      <div className="flex-1 font-semibold">{x}</div>
    </div>
  );
  const titre = (t: string) => <div className="mb-1 border-b border-black text-[10.5pt] font-bold">{t}</div>;
  // La position n'apparaît que si elle est renseignée
  const position = [v.POSITION?.valeur, v.STATUT_ACTIVITE?.valeur].filter(Boolean).join(" · ");
  const naissance = [d.agent.dateNaissance && `le ${dateFr(d.agent.dateNaissance)}`, d.agent.lieuNaissance && `à ${d.agent.lieuNaissance}`].filter(Boolean).join(" ");
  const tableaux: Record<string, Tableau> = {
    enfants: {
      className: "text-[9pt]",
      colonnes: (
        <colgroup>
          <col style={{ width: "30%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "28%" }} />
          <col style={{ width: "28%" }} />
        </colgroup>
      ),
      entete: (
        <tr>
          <th>Enfant</th>
          <th>Né(e) le</th>
          <th>Père</th>
          <th>Mère</th>
        </tr>
      ),
    },
    evaluations: {
      className: "text-[8.5pt]",
      colonnes: (
        <colgroup>
          <col style={{ width: "11%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "21%" }} />
          <col style={{ width: "18%" }} />
        </colgroup>
      ),
      entete: (
        <tr>
          <th>Date</th>
          <th>Comp. profes­sionnelle</th>
          <th>Comp. sociale</th>
          <th>Comp. globale</th>
          <th>Décision prise</th>
          <th>Évaluateur (nom, fonction)</th>
          <th>Lieu de l’évaluation</th>
        </tr>
      ),
    },
    frise: {
      className: "text-[9pt]",
      colonnes: (
        <colgroup>
          <col style={{ width: "13%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "40%" }} />
          <col style={{ width: "32%" }} />
        </colgroup>
      ),
      entete: (
        <tr>
          <th>Date d’effet</th>
          <th>Nature</th>
          <th>Événement</th>
          <th>Acte</th>
        </tr>
      ),
    },
  };
  const blocs: Bloc[] = [
    {
      cle: "entete",
      type: "libre",
      garderAvecSuivant: true,
      contenu: (
        <EnteteOfficielle
          titre="DOSSIER DE CARRIÈRE"
          sousTitre={`Situation au ${new Date().toLocaleDateString("fr-FR")}`}
          numero={d.agent.numeroFiche ? `N° de fiche ${d.agent.numeroFiche}` : null}
          // Sous le numéro : quand la fiche a été créée (DG, 26/10/2026), à ne pas confondre avec la date d'édition
          sousNumero={editeLe()}
        />
      ),
    },
    {
      cle: "identite",
      type: "libre",
      contenu: (
        <div className="mb-3">
          {titre("1. Identification")}
          {ligne("Nom et prénoms", d.agent.nomComplet)}
          {d.agent.genre && ligne("Genre", d.agent.genre)}
          {ligne("Né(e)", naissance || "—")}
          {d.agent.nationalite && ligne("Nationalité", d.agent.nationalite)}
          {ligne("Matricule solde", d.agent.matricule ?? "—")}
        </div>
      ),
    },
    {
      cle: "situation",
      type: "libre",
      contenu: (
        <div className="mb-3">
          {titre("2. Situation professionnelle")}
          {ligne("Statut", d.agent.libelleStatut)}
          {ligne("Grade", val("GRADE"))}
          {ligne("Catégorie · échelle · échelon", [val("CATEGORIE"), val("ECHELLE"), val("ECHELON")].map(enRomains).join(" · "))}
          {ligne(`${LIBELLE_ENTREE}/engagement`, dateEntree(d) ?? "—")}
          {av &&
            ligne(
              // Libellés du dossier imprimable (DG, 08/11/2026) : promotion (fonctionnaire) ou avancement (contractuel)
              "Date de dernière promotion/avancement",
              av.origine === "DERNIER"
                ? dateFr(av.depuis)
                : d.situation.dateManquante
                  ? `À renseigner (agent à l’échelon ${enRomains(val("ECHELON"))} : la date de sa dernière promotion manque)`
                  : "Aucune depuis l’entrée",
            )}
          {/* Chaque promotion (ou avancement) attendue depuis la dernière, avec l'échelon attendu */}
          {av &&
            !!d.situation.attendues?.length &&
            ligne(
              "Promotions attendues/avancements attendus",
              d.situation.attendues
                .map((x) => `${dateFr(x.date)}${x.echelon ? ` (${x.echelle ? `${enRomains(x.echelle)}, ` : ""}${x.echelonLibelle ? echelonRomain(x.echelonLibelle, d.situation.echelle?.libelleHorsClasse ?? undefined) : `échelon ${romain(x.echelon)}`})` : ""}`)
                .join(" ; "),
            )}
          {/* Juste sous les promotions attendues (DG, 17/11/2026) */}
          {d.situation.retraite && ligne("Départ à la retraite", retraiteEnClair(d.situation.retraite))}
          {ligne("Profession (métier)", val("FONCTION"))}
          {ligne("Lieu de service", val("LIEU_SERVICE"))}
          {position && ligne("Position", position)}
        </div>
      ),
    },
    {
      cle: "famille",
      type: "libre",
      garderAvecSuivant: f.enfants.length > 0,
      contenu: (
        <div className="mb-3">
          {titre("3. Situation matrimoniale")}
          {ligne("Situation matrimoniale", f.situationMatrimoniale ?? "—")}
          {f.conjoint && ligne("Conjoint (époux ou épouse)", f.conjoint)}
          {ligne("Nombre d’enfants", f.nombreEnfants ?? (f.enfants.length ? String(f.enfants.length) : "—"))}
        </div>
      ),
    },
    ...f.enfants.map((x, i): Bloc => ({
      cle: `enfant${i}`,
      type: "ligne",
      tableau: "enfants",
      contenu: (
        <tr data-ligne={`enfant${i}`}>
          <td>{x.nom ?? "—"}</td>
          <td className="text-center">{x.naissance ? dateFr(x.naissance) : "—"}</td>
          <td>{x.pere ?? "—"}</td>
          <td>{x.mere ?? "—"}</td>
        </tr>
      ),
    })),
    {
      cle: "titre-frise",
      type: "libre",
      garderAvecSuivant: true,
      contenu: <div className="mt-3">{titre("4. Étapes de la carrière")}</div>,
    },
    // Les évaluations ont leur partie (5) : elles ne se répètent pas dans les étapes
    ...d.elements.filter((e) => e.genre !== "EVALUATION").map((e, i): Bloc => ({
      cle: `e${i}`,
      type: "ligne",
      tableau: "frise",
      contenu: (
        <tr data-ligne={`e${i}`}>
          <td className="text-center">{e.date ? dateFr(e.date) : "—"}</td>
          <td>{e.nature || GENRES[e.genre].libelle}</td>
          <td>
            <strong>{e.intitule}</strong>
            {e.lieu && ` · ${e.lieu}`}
            {!!e.changements.length && <div>{e.changements.map((x) => `${x.libelle} : ${x.de && x.de !== x.vers ? `${x.de} → ` : ""}${x.vers}`).join(" ; ")}</div>}
            {e.commentaire && <div className="italic">{e.commentaire}</div>}
          </td>
          <td>{e.acte ?? "—"}</td>
        </tr>
      ),
    })),
    {
      cle: "titre-evaluations",
      type: "libre",
      garderAvecSuivant: true,
      contenu: (
        <div className="mt-3">
          {titre("5. Évaluations successives")}
          <div className="mb-1 text-[9pt] italic text-zinc-700">
            {evaluations.length ? `Les dernières évaluations validées (${evaluations.length} à ce jour), notées de 1 (très faible) à 5 (excellent).` : "Aucune évaluation validée."}
          </div>
        </div>
      ),
    },
    ...evaluations.map((e, i): Bloc => ({
      cle: `ev${i}`,
      type: "ligne",
      tableau: "evaluations",
      contenu: (
        <tr data-ligne={`ev${i}`}>
          <td className="text-center">
            {dateFr(e.date)}
            <div className="text-[7.5pt]">({e.annee})</div>
          </td>
          <td className="text-center">
            {e.professionnelle}/5
            <div className="text-[7.5pt]">{appreciation(Number(e.professionnelle))}</div>
          </td>
          <td className="text-center">
            {e.sociale}/5
            <div className="text-[7.5pt]">{appreciation(Number(e.sociale))}</div>
          </td>
          <td className="text-center">
            <strong>{String(e.globale).replace(".", ",")}/5</strong>
            <div className="text-[7.5pt]">{e.appreciation}</div>
          </td>
          <td>{e.decision ?? "—"}</td>
          <td>{[e.evaluateur, e.fonctionEvaluateur].filter(Boolean).join(", ") || "—"}</td>
          <td>{e.lieu ?? "—"}</td>
        </tr>
      ),
    })),
    {
      cle: "signature",
      type: "libre",
      // Jamais seule en haut d'une page : elle emmène au moins le bloc qui la précède
      garderAvecPrecedent: true,
      contenu: <SignatureOfficielle titre={d.signature.titre} nom={d.signature.nom} lieu={d.signature.lieu} />,
    },
  ];
  return {
    blocs,
    tableaux,
    pied: {
      gauche: `Dossier de carrière — ${d.agent.nomComplet}`,
      droite: "MEPPSA · DGRHAS",
    },
  };
}
