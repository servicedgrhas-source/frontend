"use client";

import { ArrowRight, Building2, HandHeart, Network, School, UserRound, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { type TableauBord } from "@/components/accueil/blocs-rubriques";
import { RechercheGlobale } from "@/components/recherche-globale";
import { TableauDeBordCircuit } from "@/components/tableau-circuit";
import { useSession } from "@/components/session";
import { SqueletteAccueil } from "@/components/squelette";
import { Alerte, Carte, Chiffre } from "@/components/ui";
import { useApi } from "@/lib/api";
import { ESPACES, rubriquesVisibles } from "@/lib/espaces";
import { TYPES_PERSONNEL } from "@/lib/criteres-agents";
import { peut } from "@/lib/libelles";

const nf = new Intl.NumberFormat("fr-FR");
const pc = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const pc2 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
/**
 * Un pourcentage avec deux décimales (DG, 05/12/2026 : 5 personnes sur 37 000 ne font pas « 0 % ») :
 * 0 seulement quand le nombre est vraiment 0 ; plus petit que 0,01 : « < 0,01 ».
 */
function pourcent(p: number) {
  if (!p) return "0";
  if (p < 0.005) return "< 0,01";
  return pc2.format(p);
}

/** Comptes du circuit (DDEPPSA, cabinet, secrétariat) : leur propre tableau de bord. */
const ROLES_CIRCUIT_SEUL = ["DDEPPSA", "CABINET", "SECRETARIAT"];

export default function TableauDeBord() {
  const { profil } = useSession();
  // Visiteur sans le tableau de bord : un accueil qui mène à ses rubriques
  if (profil.role === "VISITEUR" && profil.droits?.["/"] !== "LECTURE") return <AccueilVisiteur />;
  // Compte vide : ses seules fonctions, sans le tableau de bord s'il ne lui est pas ouvert
  if (profil.compteVide && profil.droits?.["/"] !== "LECTURE" && profil.droits?.["/"] !== "MODIFICATION") return <AccueilVisiteur />;
  return ROLES_CIRCUIT_SEUL.includes(profil.role) ? <TableauDeBordCircuit /> : <TableauDeBordDgrhas />;
}

/** Une ligne d'une répartition : son nom, son nom court (sous la colonne), son nombre, son lien. */
interface Part {
  cle: string;
  libelle: string;
  court: string;
  n: number;
  href?: string;
}

const CYCLES_ORDRE: [string, string, string][] = [
  ["PRESCOLAIRE", "Préscolaire", "Présco."],
  ["PRIMAIRE", "Primaire", "Primaire"],
  ["COLLEGE", "Collège", "Collège"],
  ["LYCEE", "Lycée", "Lycée"],
  ["ALPHABETISATION", "Alphabétisation", "Alpha."],
  ["SANS_CYCLE", "Sans cycle", "Sans cycle"],
];
// Ordre de préséance (DG, 04/12/2026) : ministère, cabinet, inspection générale, directions générales,
// organismes sous tutelle (à part, réunion du 26/10), directions centrales, directions départementales
// (rang de chef de service), inspections, services, bureaux
const TYPES_ORDRE: [string, string, string][] = [
  ["MINISTERE", "Ministère", "Min."],
  ["CABINET", "Cabinet", "Cab."],
  ["INSPECTION_GENERALE", "Inspection générale", "IG"],
  ["DIRECTIONS_GENERALES", "Directions générales", "Dir. gén."],
  ["ORGANISMES", "Organismes sous tutelle", "Organ."],
  ["DIRECTIONS_CENTRALES", "Directions centrales", "Dir. c."],
  ["DDEPPSA", "Directions départementales (DDEPPSA)", "DD"],
  ["INSPECTIONS", "Inspections", "Insp."],
  ["SERVICES", "Services centraux", "Serv. c."],
  ["SERVICES_DEPARTEMENTAUX", "Services départementaux", "Serv. d."],
  ["BUREAUX", "Bureaux", "Bur."],
  ["AUTRES", "Autres structures", "Autres"],
];

/**
 * Tableau de bord de la DGRHAS (DG, 01/12/2026) : en priorité le nombre total des agents, des
 * volontaires et des communautaires avec leur pourcentage ; les établissements, en tout et par cycle,
 * avec les pourcentages ; les structures, avec les pourcentages ; et les histogrammes de ces
 * pourcentages. Les autres informations sont sur la page de leur rubrique.
 */
function TableauDeBordDgrhas() {
  const { profil } = useSession();
  const { donnees: t, erreur } = useApi<TableauBord>("/tableau-de-bord");
  // Alertes de dépassement d'enveloppe : visibles du DG seulement
  const alertes = useApi<{ niveau: "rouge" | "jaune"; texte: string }[]>(peut.parametrer(profil.role) ? "/pilotage/alertes" : null);
  const aujourdhui = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const haut = (
    <>
      {peut.traiter(profil.role) && <RechercheGlobale />}
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight">Bonjour, {profil.nom.split(" ")[0]}</h1>
        <p className="mt-0.5 text-sm text-zinc-400 first-letter:uppercase">{aujourdhui}</p>
      </div>
    </>
  );
  if (erreur) return <Alerte>{erreur}</Alerte>;
  if (!t)
    return (
      <div className="space-y-6">
        {haut}
        <SqueletteAccueil />
      </div>
    );

  const ps = t.personnel.parStatut;
  // Seulement les personnes contrôlées (DG, 04/12/2026 : « le miroir ») : fonctionnaires, contractuels,
  // volontaires et communautaires payés en bourse. Les non payés sont dans Personnel › Tableau de bord,
  // et le total est la somme des quatre cartes.
  const b = t.personnel.bourse;
  // « admis=1 » : la liste compte alors les mêmes fiches que la carte (sans les ajouts rejetés), 20/12/2026
  const statuts: Part[] = [
    { cle: "FONCTIONNAIRE", libelle: "Fonctionnaires", court: "Fonct.", n: ps.FONCTIONNAIRE ?? 0, href: "/personnel/agents?statut=FONCTIONNAIRE&admis=1" },
    { cle: "CONTRACTUEL", libelle: "Contractuels", court: "Contract.", n: ps.CONTRACTUEL ?? 0, href: "/personnel/agents?statut=CONTRACTUEL&admis=1" },
    // « Boursiers » plutôt que « payés en bourse » (DG, 20/12/2026)
    b
      ? { cle: "VOLONTAIRE", libelle: "Volontaires boursiers", court: "Volont.", n: b.volontaires, href: "/personnel/agents?bourse=VOLONTAIRE&admis=1" }
      : { cle: "VOLONTAIRE", libelle: "Volontaires", court: "Volont.", n: ps.VOLONTAIRE ?? 0, href: "/personnel/agents?statut=VOLONTAIRE&admis=1" },
    b
      ? { cle: "COMMUNAUTAIRE", libelle: "Communautaires boursiers", court: "Commun.", n: b.communautaires, href: "/personnel/agents?bourse=COMMUNAUTAIRE&admis=1" }
      : { cle: "COMMUNAUTAIRE", libelle: "Communautaires", court: "Commun.", n: ps.COMMUNAUTAIRE ?? 0, href: "/personnel/agents?statut=COMMUNAUTAIRE&admis=1" },
  ];
  // Le personnel enseignant, rangé comme les cartes du haut (DG, 20/12/2026) : chaque ligne ouvre la
  // liste avec exactement les mêmes filtres que ceux du comptage
  const es = t.enseignantsParStatut;
  const filtreEnseignant = "typePersonnel=ENSEIGNANT&admis=1";
  const enseignants: Part[] = es
    ? [
        { cle: "FONCTIONNAIRE", libelle: "Fonctionnaires", court: "Fonct.", n: es.FONCTIONNAIRE ?? 0, href: `/personnel/agents?statut=FONCTIONNAIRE&${filtreEnseignant}&bourse=CONTROLES` },
        { cle: "CONTRACTUEL", libelle: "Contractuels", court: "Contract.", n: es.CONTRACTUEL ?? 0, href: `/personnel/agents?statut=CONTRACTUEL&${filtreEnseignant}&bourse=CONTROLES` },
        { cle: "VOLONTAIRE", libelle: "Volontaires boursiers", court: "Volont.", n: es.VOLONTAIRE ?? 0, href: `/personnel/agents?bourse=VOLONTAIRE&${filtreEnseignant}` },
        { cle: "COMMUNAUTAIRE", libelle: "Communautaires boursiers", court: "Commun.", n: es.COMMUNAUTAIRE ?? 0, href: `/personnel/agents?bourse=COMMUNAUTAIRE&${filtreEnseignant}` },
      ]
    : [];
  const totalEnseignants = enseignants.reduce((n, x) => n + x.n, 0);
  const totalAgents = statuts.reduce((n, x) => n + x.n, 0);
  const cycles = CYCLES_ORDRE.map(([cle, libelle, court]) => ({ cle, libelle, court, n: t.etablissementsParCycle?.[cle] ?? 0, href: "/ecoles" })).filter((x) => x.n || x.cle !== "SANS_CYCLE");
  const totalEcoles = cycles.reduce((n, x) => n + x.n, 0);
  // Les structures sans les écoles (DG, 01/12/2026 : les écoles ont leur carte, celle-ci compte les administrations)
  const types = TYPES_ORDRE.map(([cle, libelle, court]) => ({ cle, libelle, court, n: t.structuresParType?.[cle] ?? 0, href: `/administration/organigramme?liste=${cle}` })).filter((x) => x.n || !["AUTRES", "MINISTERE", "ORGANISMES"].includes(x.cle));
  // Types de personnel (DG, 04/12/2026) : les mêmes agents que les cartes, chacun dans le type de sa fonction
  const typesPersonnel: Part[] = t.typesPersonnel
    ? TYPES_PERSONNEL.map((x) => ({ cle: x.valeur, libelle: x.libelle, court: x.court, n: t.typesPersonnel?.[x.valeur] ?? 0, href: `/personnel/agents?typePersonnel=${x.valeur}&bourse=CONTROLES&admis=1` }))
    : [];
  const totalTypes = typesPersonnel.reduce((n, x) => n + x.n, 0);
  const totalStructures = types.reduce((n, x) => n + x.n, 0);
  const part = (n: number, total: number) => `${pourcent(total ? (100 * n) / total : 0)} %`;

  return (
    <div className="space-y-6">
      {haut}
      {alertes.donnees?.map((a, i) => (
        <Alerte key={i} ton={a.niveau}>
          {a.texte}{" "}
          <Link href="/pilotage" className="font-semibold underline">
            Voir le pilotage
          </Link>
        </Alerte>
      ))}

      {/* En priorité (DG, 01/12/2026) : le total de la base du personnel, puis une carte par statut avec son pourcentage */}
      <CarteVerte
        href="/personnel"
        icone={<UserRound className="size-7" />}
        libelle="Agents contrôlés dans la base du personnel"
        nombre={totalAgents}
        detail={b ? "Fonctionnaires, contractuels, volontaires et communautaires payés en bourse" : undefined}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statuts.map((x) => (
          <Chiffre
            key={x.cle}
            href={x.href}
            icone={x.cle === "VOLONTAIRE" ? <HandHeart /> : x.cle === "COMMUNAUTAIRE" ? <UsersRound /> : <UserRound />}
            ton={x.cle === "FONCTIONNAIRE" || x.cle === "CONTRACTUEL" ? "bleu" : "vert"}
            libelle={x.libelle.replace(" boursiers", "")}
            valeur={nf.format(x.n)}
            detail={`${x.href?.includes("bourse=") ? "Payés en bourse · " : ""}${part(x.n, totalAgents)} des agents`}
          />
        ))}
      </div>
      <Repartition titre="Répartition par type d’agent" icone={<UserRound className="size-4" />} total={totalAgents} unite="agents" parts={statuts} />
      {totalTypes > 0 && <Repartition titre="Répartition par type de personnel" icone={<UserRound className="size-4" />} total={totalTypes} unite="agents" parts={typesPersonnel} />}
      {/* Les enseignants par type d'agent ; une accolade réunit fonctionnaires et contractuels, les enseignants salariés (DG, 20/12 et 26/12/2026) */}
      {totalEnseignants > 0 && (
        <Repartition
          titre="Répartition du personnel enseignant"
          icone={<UserRound className="size-4" />}
          total={totalEnseignants}
          unite="enseignants"
          parts={enseignants}
          groupe={{ cles: ["FONCTIONNAIRE", "CONTRACTUEL"], libelle: "Enseignants salariés", href: `/personnel/agents?statut=FONCTIONNAIRE,CONTRACTUEL&${filtreEnseignant}&bourse=CONTROLES` }}
        />
      )}

      {/* Chaque carte verte suivie de son histogramme (chef, 01/12/2026) */}
      <CarteVerte href="/ecoles" icone={<School className="size-7" />} libelle="Établissements scolaires" nombre={totalEcoles} detail={cycles.filter((c) => c.n).map((c) => `${c.libelle.toLowerCase()} ${part(c.n, totalEcoles)}`).join(" · ")} />
      <Repartition titre="Les établissements, par cycle" icone={<School className="size-4" />} total={totalEcoles} unite="établissements" parts={cycles} />

      <CarteVerte
        href="/administration/organigramme"
        icone={<Network className="size-7" />}
        libelle="Structures administratives (hors écoles)"
        nombre={totalStructures}
        detail={types.filter((x) => x.n).map((x) => `${x.cle === "DDEPPSA" ? "DDEPPSA" : x.cle === "AUTRES" ? "autres" : x.libelle.toLowerCase()} ${part(x.n, totalStructures)}`).join(" · ")}
      />
      <Repartition titre="Les structures administratives, par type" icone={<Building2 className="size-4" />} total={totalStructures} unite="structures" parts={types} />

      <p className="text-[12px] text-zinc-500">
        Les autres chiffres sont sur la page de leur rubrique : recrutement, affectations, volontaires et communautaires (bourse), mutations, notes de service, contrôle et vérification.
      </p>
    </div>
  );
}

/** Un total mis en évidence : la grande carte verte (agents, établissements, structures). */
function CarteVerte({ href, icone, libelle, nombre, detail }: { href: string; icone: React.ReactNode; libelle: string; nombre: number; detail?: string }) {
  return (
    <Link href={href} className="group block rounded-3xl bg-gradient-to-br from-marque-700 to-marque-500 p-6 text-white shadow-doux transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex flex-wrap items-center gap-5">
        <span className="flex size-14 items-center justify-center rounded-full bg-white/15">{icone}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-white/80">{libelle}</div>
          <div className="text-[40px] leading-tight font-semibold tabular-nums">{nf.format(nombre)}</div>
          {detail ? <div className="text-[12px] text-white/70">{detail}</div> : null}
        </div>
        <ArrowRight className="size-5 text-white/70 transition group-hover:translate-x-0.5" />
      </div>
    </Link>
  );
}

/** Le curseur est sur l'accolade (la somme de ses lignes), pas sur une ligne. */
const SURVOL_GROUPE = "GROUPE";

/**
 * Une répartition : à gauche les nombres et les pourcentages, à droite l'histogramme des pourcentages
 * (une seule série, une couleur ; le pourcentage écrit au-dessus de chaque colonne, le détail au survol).
 */
function Repartition({
  titre,
  icone,
  total,
  unite,
  parts,
  groupe,
}: {
  titre: string;
  icone: React.ReactNode;
  total: number;
  unite: string;
  parts: Part[];
  /** Des lignes qui se suivent, réunies par une accolade avec leur somme (« Enseignants salariés »). */
  groupe?: { cles: string[]; libelle: string; href?: string };
}) {
  const [survol, setSurvol] = useState<string | null>(null);
  const pct = (n: number) => (total ? (100 * n) / total : 0);
  // L'échelle : le plus grand pourcentage arrondi à la dizaine au-dessus (graduations lisibles)
  const haut = Math.max(10, Math.ceil(Math.max(...parts.map((x) => pct(x.n))) / 10) * 10);
  // Beaucoup de colonnes (les types de structures) : écriture plus petite, jamais coupée
  const serre = parts.length > 7;
  const ecart = serre ? "0.375rem" : "0.5rem";
  const premier = groupe ? parts.findIndex((x) => groupe.cles.includes(x.cle)) : -1;
  const nbGroupe = groupe ? parts.filter((x) => groupe.cles.includes(x.cle)).length : 0;
  const nGroupe = groupe ? parts.filter((x) => groupe.cles.includes(x.cle)).reduce((n, x) => n + x.n, 0) : 0;
  // Sur l'accolade (DG, 26/12/2026) : le cadre noir dit la somme, et toutes ses lignes s'allument
  const surGroupe = survol === SURVOL_GROUPE;
  const allumee = (cle: string) => survol === cle || (surGroupe && !!groupe?.cles.includes(cle));
  const hauteur = (n: number) => (pct(n) / haut) * 100;
  // La place des colonnes réunies : la même pour leur cadre noir et pour l'accolade en dessous
  const placeGroupe = {
    left: `calc(${premier} * (100% + ${ecart}) / ${parts.length})`,
    width: `calc(${nbGroupe} * (100% + ${ecart}) / ${parts.length} - ${ecart})`,
  };
  // Court, sur trois ou quatre lignes : la colonne du tableau reste étroite, sans entrer dans l'histogramme
  const libelleGroupe = groupe && (
    <>
      <span className="block text-[11px] font-semibold text-marque-700 sm:text-[12px]">{groupe.libelle}</span>
      <span className="block whitespace-nowrap tabular-nums">{nf.format(nGroupe)}</span>
      <span className="block font-semibold whitespace-nowrap tabular-nums">{pourcent(pct(nGroupe))} %</span>
    </>
  );
  return (
    <Carte
      titre={
        <span className="inline-flex items-center gap-2">
          {icone} {titre}
        </span>
      }
      actions={
        <span className="text-xs text-zinc-400">
          {nf.format(total)} {unite}
        </span>
      }
    >
      {/* Le tableau garde au moins la place de ses mots : l'accolade et son libellé n'entrent pas dans l'histogramme */}
      <div className="grid gap-6 lg:grid-cols-[minmax(min-content,1fr)_minmax(0,1.2fr)]">
        <table className={`w-full ${groupe ? "text-[12px] sm:text-[13px]" : "text-[13px]"}`}>
          <thead>
            <tr className="text-left text-[11px] tracking-wide text-zinc-400 uppercase">
              <th className="pb-2 font-medium" />
              <th className="pb-2 text-right font-medium">Nombre</th>
              <th className="pb-2 text-right font-medium">%</th>
              {groupe && <th className="pb-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {parts.map((x, i) => (
              <tr key={x.cle} className={allumee(x.cle) ? "bg-zinc-50" : undefined} onMouseEnter={() => setSurvol(x.cle)} onMouseLeave={() => setSurvol(null)}>
                <td className="py-2 pr-2">
                  {x.href ? (
                    <Link href={x.href} className="hover:text-marque-700 hover:underline">
                      {x.libelle}
                    </Link>
                  ) : (
                    x.libelle
                  )}
                </td>
                <td className="py-2 pl-2 text-right whitespace-nowrap tabular-nums sm:pl-3">{nf.format(x.n)}</td>
                <td className="py-2 pl-2 text-right font-semibold whitespace-nowrap tabular-nums sm:pl-3">{pourcent(pct(x.n))} %</td>
                {/* L'accolade, à droite des lignes qu'elle réunit, avec leur somme */}
                {groupe &&
                  (i === premier ? (
                    // L'accolade en fond de la cellule : elle prend toujours la hauteur des lignes réunies.
                    // Cette cellule est dans la première ligne : elle a son propre survol, sinon le cadre
                    // noir disait « Fonctionnaires »
                    <td
                      rowSpan={nbGroupe}
                      onMouseEnter={() => setSurvol(SURVOL_GROUPE)}
                      onMouseLeave={() => setSurvol(x.cle)}
                      className={`${surGroupe ? "bg-zinc-50" : "bg-white"} py-1 pl-6 align-middle sm:pr-1 sm:pl-7`}
                      style={{ backgroundImage: ACCOLADE_FOND, backgroundRepeat: "no-repeat", backgroundSize: "14px calc(100% - 12px)", backgroundPosition: "8px center" }}
                    >
                      {groupe.href ? (
                        <Link href={groupe.href} className="block leading-tight hover:underline">
                          {libelleGroupe}
                        </Link>
                      ) : (
                        <span className="block leading-tight">{libelleGroupe}</span>
                      )}
                    </td>
                  ) : groupe.cles.includes(x.cle) ? null : (
                    <td />
                  ))}
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="pt-2">Total</td>
              <td className="pt-2 pl-3 text-right whitespace-nowrap tabular-nums">{nf.format(total)}</td>
              <td className="pt-2 pl-3 text-right whitespace-nowrap tabular-nums">100 %</td>
              {groupe && <td />}
            </tr>
          </tbody>
        </table>

        <div className={`relative ${groupe ? "h-72" : "h-64"}`} role="img" aria-label={`Histogramme des pourcentages : ${parts.map((x) => `${x.libelle} ${pourcent(pct(x.n))} %`).join(", ")}`}>
          {/* La zone des colonnes : la même pour les graduations et les colonnes (la ligne 0 % est leur base) */}
          <div className={`absolute top-10 right-0 left-10 ${groupe ? "bottom-16" : serre ? "bottom-10" : "bottom-7"}`}>
            {[0, haut / 2, haut].map((g) => (
              <div key={g} className="pointer-events-none absolute inset-x-0 flex items-center" style={{ bottom: `${(g / haut) * 100}%` }}>
                <span className="absolute -left-10 w-8 -translate-y-px text-right text-[10px] text-zinc-300 tabular-nums">{pc.format(g)} %</span>
                <span className="h-px flex-1 bg-zinc-100" />
              </div>
            ))}
            <div className={`absolute inset-0 flex ${serre ? "gap-1.5" : "gap-2"}`}>
              {parts.map((x) => {
                const h = hauteur(x.n);
                return (
                  <div key={x.cle} className="relative h-full min-w-0 flex-1" onMouseEnter={() => setSurvol(x.cle)} onMouseLeave={() => setSurvol(null)}>
                    {/* (le cadre noir ne retient pas le curseur : il couvre le libellé de l'accolade, à gauche) */}
                    {survol === x.cle && (
                      <div className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-xl bg-nuit px-3 py-2 text-[11px] whitespace-nowrap text-white shadow-lg" style={{ bottom: `calc(${h}% + 2.4rem)` }}>
                        <div className="font-semibold">{x.libelle}</div>
                        <div className="text-white/70">
                          {nf.format(x.n)} {unite} · {pourcent(pct(x.n))} %
                        </div>
                      </div>
                    )}
                    {/* Au-dessus du bâton : le pourcentage, et juste en dessous le nombre (DG, 01/12/2026) */}
                    <span className="absolute left-1/2 -translate-x-1/2 text-center leading-tight whitespace-nowrap tabular-nums" style={{ bottom: `calc(${h}% + 0.25rem)` }}>
                      <span className={`block font-semibold text-zinc-700 ${serre ? "text-[10px]" : "text-[11px]"}`}>{pourcent(pct(x.n))}&nbsp;%</span>
                      <span className="block text-[10px] text-zinc-500">{nf.format(x.n)}</span>
                    </span>
                    <div className={`absolute bottom-0 left-1/2 w-full max-w-12 -translate-x-1/2 rounded-t-[4px] transition-colors ${allumee(x.cle) ? "bg-marque-600" : "bg-marque-500"}`} style={{ height: `${x.n ? Math.max(h, 0.8) : 0}%` }} />
                    <span className={`absolute inset-x-0 top-full mt-1.5 text-center leading-tight ${serre ? "-mx-0.5 text-[10px]" : "-mx-1.5 text-[11px] whitespace-nowrap"} ${allumee(x.cle) ? "font-medium text-encre" : "text-zinc-500"}`}>{x.court}</span>
                  </div>
                );
              })}
            </div>
            {/* Le cadre noir de l'accolade, au-dessus des colonnes réunies */}
            {groupe && surGroupe && (
              <div className="pointer-events-none absolute z-10 flex justify-center" style={{ ...placeGroupe, bottom: `calc(${Math.max(...parts.filter((x) => groupe.cles.includes(x.cle)).map((x) => hauteur(x.n)))}% + 2.4rem)` }}>
                <div className="rounded-xl bg-nuit px-3 py-2 text-[11px] whitespace-nowrap text-white shadow-lg">
                  <div className="font-semibold">{groupe.libelle}</div>
                  <div className="text-white/70">
                    {nf.format(nGroupe)} {unite} · {pourcent(pct(nGroupe))} %
                  </div>
                </div>
              </div>
            )}
            {/* Sous les colonnes réunies : la même accolade, avec leur somme */}
            {groupe && premier >= 0 && (
              <div className="absolute top-full mt-6 text-center text-[11px] text-zinc-600" style={placeGroupe} onMouseEnter={() => setSurvol(SURVOL_GROUPE)} onMouseLeave={() => setSurvol(null)}>
                <Accolade className="block h-2.5 w-full text-marque-600" />
                {/* (centré même quand les colonnes sont plus étroites que le libellé) */}
                <div className="mt-0.5 flex justify-center leading-tight whitespace-nowrap">
                  {groupe.href ? (
                    <Link href={groupe.href} className="shrink-0 hover:underline">
                      {groupe.libelle}
                      <span className="block font-semibold tabular-nums">{nf.format(nGroupe)}</span>
                    </Link>
                  ) : (
                    <span className="shrink-0">
                      {groupe.libelle}
                      <span className="block font-semibold tabular-nums">{nf.format(nGroupe)}</span>
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Carte>
  );
}

/** Le tracé d'une accolade qui s'étire sur toute sa boîte. */
const TRACE_ACCOLADE = {
  /** « } », ouverte vers les lignes à sa gauche. */
  verticale: "M1 1 Q5 1 5 6 L5 44 Q5 50 9.5 50 Q5 50 5 56 L5 94 Q5 99 1 99",
  /** Ouverte vers les colonnes au-dessus, la pointe vers le texte en dessous. */
  horizontale: "M1 1 Q1 5 6 5 L44 5 Q50 5 50 9.5 Q50 5 56 5 L94 5 Q99 5 99 1",
};

/**
 * L'accolade du tableau, en image de fond (vert marque-600) : dans une cellule qui couvre plusieurs
 * lignes, un dessin placé dedans ne prend pas la hauteur de la cellule, un fond la prend toujours.
 */
const ACCOLADE_FOND = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 100" preserveAspectRatio="none"><path d="${TRACE_ACCOLADE.verticale}" fill="none" stroke="#007f39" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`,
)}")`;

/** L'accolade sous les colonnes de l'histogramme. */
function Accolade({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 100 10" preserveAspectRatio="none" className={className}>
      <path d={TRACE_ACCOLADE.horizontale} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Accueil d'un compte visiteur : les rubriques que le DG lui a ouvertes, en lecture seule. */
function AccueilVisiteur() {
  const { profil } = useSession();
  const vues = new Set<string>();
  const domaines = ESPACES.map((e) => ({
    e,
    rubriques: rubriquesVisibles(e, profil).filter((r) => !vues.has(r.href) && !!vues.add(r.href)),
  })).filter((d) => d.rubriques.length);
  // Un compte vide qui n'a qu'une rubrique et les pages qui la suivent (« Contrôleur du recensement »,
  // 18/12/2026) commence sur cette rubrique : rien à choisir
  const toutes = domaines.flatMap((d) => d.rubriques);
  const depart = profil.compteVide ? toutes.find((r) => !r.dans && toutes.every((x) => x === r || x.dans === r.href)) : undefined;
  const router = useRouter();
  useEffect(() => {
    if (depart) router.replace(depart.href);
  }, [depart, router]);
  if (depart) return null;
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight">Bonjour, {profil.nom.split(" ")[0]}</h1>
        <p className="mt-0.5 text-sm text-zinc-500">{profil.compteVide ? "Voici les fonctions qui vous sont ouvertes. Pour une autre fonction, adressez-vous à l’administrateur." : "Voici les rubriques que la DGRHAS vous a ouvertes en consultation."}</p>
      </div>
      {domaines.length ? (
        domaines.map(({ e, rubriques }) => (
          <Carte key={e.cle} titre={e.titre}>
            <div className="divide-y divide-zinc-100">
              {rubriques.map((r) => (
                <Link key={r.href} href={r.href} className="flex items-center gap-3 py-3 hover:text-marque-700">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium">{r.libelle}</p>
                    {r.explication && <p className="text-[12px] text-zinc-500">{r.explication}</p>}
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-zinc-400" />
                </Link>
              ))}
            </div>
          </Carte>
        ))
      ) : (
        <Alerte ton="jaune">Aucune rubrique ne vous est encore ouverte. Demandez à la DGRHAS de vous en ouvrir.</Alerte>
      )}
    </div>
  );
}
