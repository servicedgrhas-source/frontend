"use client";

import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { decouperPages } from "@/lib/decoupage";

/**
 * Découpage en pages A4 fait par le système (et non par le navigateur) :
 * chaque page porte son propre bas de page « objet | Page x sur y | MEPPSA ».
 * À l'impression, la marge de page est nulle : le navigateur n'ajoute plus
 * l'adresse du site, la date ni l'heure.
 */
export type Bloc =
  /** Bloc insécable (en-tête, paragraphe, signature…). */
  | {
      cle: string;
      type: "libre";
      contenu: ReactNode;
      garderAvecSuivant?: boolean;
      /**
       * Ne reste jamais seul en haut d'une page : s'il ne tient plus, il emmène avec lui la dernière
       * ligne du tableau (et son titre si c'était la seule). La signature d'une note n'est ainsi
       * jamais seule sur sa page (DG, 26/10/2026 : sinon on pourrait la recoller sous un autre texte).
       */
      garderAvecPrecedent?: boolean;
      /** Commence une nouvelle page (l'emploi du temps de chaque enseignant). */
      nouvellePage?: boolean;
      /** Reste sur sa page : la signature qui passe à la page suivante ne l'emmène pas (introduction). */
      ancre?: boolean;
    }
  /**
   * Ligne d'un tableau : le tableau continue sur la page suivante, avec son en-tête. Le contenu peut
   * être une fonction, appelée seulement quand la ligne s'affiche (longues listes : les 30 000 lignes
   * du bottin ne sont pas fabriquées d'un coup).
   */
  | { cle: string; type: "ligne"; tableau: string; contenu: ReactNode | (() => ReactNode) };

export interface Tableau {
  colonnes: ReactNode;
  entete: ReactNode;
  className?: string;
  /**
   * L'en-tête n'est écrit qu'au début du tableau, pas en haut de chaque page où il continue
   * (notes de service, DG 31/10/2026 : le n° 37 suit le n° 36 directement).
   */
  enteteUneFois?: boolean;
}

interface Props {
  blocs: Bloc[];
  tableaux: Record<string, Tableau>;
  /** mention : une ligne en petite police sous le pied (ex. « Généré par le Système d’Information… »). */
  pied: { gauche: string; droite: string; mention?: string; /** La mention sous le texte de gauche plutôt qu'au centre. */ mentionAGauche?: boolean };
  /** Classe de la feuille (police, taille du texte). */
  classeFeuille: string;
  margeHaut?: number;
  margeCote?: number;
  margeBas?: number;
  /** Page A4 couchée (297 × 210 mm) : tableaux larges, emploi du temps affiché à l'école. */
  paysage?: boolean;
  /**
   * Tailles de police à essayer (1 : normale), via la variable CSS --echelle de la feuille. Une taille
   * plus petite ne sert que pour éviter une page presque vide ou tenir sur une seule page (06/11/2026).
   */
  echelles?: number[];
  /** Prévenu de la taille retenue (le Word de la note la reprend). */
  surEchelle?: (echelle: number) => void;
  /** Prévenu quand toutes les pages sont affichées (une longue liste les affiche peu à peu). */
  surPret?: () => void;
}

/**
 * Au-delà de ce nombre de blocs (le bottin de tout le personnel : 30 000 lignes et plus), la liste
 * est une « longue liste », traitée sans jamais surcharger le navigateur (DG, 01/12/2026) :
 * - mesure par tranches : jamais plus de TRANCHE lignes à la fois dans la zone de mesure ;
 * - pages affichées peu à peu (PAGES_PAR_PASSE à chaque passe) : l'écran reste fluide ;
 * - chaque page n'est dessinée qu'une fois (memo) ;
 * - une page hors de l'écran n'est ni mise en forme ni dessinée (content-visibility).
 * Une seule taille de police y est essayée.
 */
const LONGUE_LISTE = 1500;
const TRANCHE = 1500;
const PAGES_PAR_PASSE = 25;

/**
 * Note d'une mise en page (plus petite = meilleure) : une page presque vide avant la dernière coûte
 * le plus ; ensuite, tenir sur une seule page. Une note longue bien remplie ne rapetisse pas juste
 * pour gagner une page.
 */
function noter(pages: string[][], hauteur: Map<string, number>, entete: Map<string, number>, dispo: number) {
  let creuses = 0;
  pages.forEach((p, i) => {
    if (i === pages.length - 1) return;
    const vus = new Set<string>();
    let h = 0;
    for (const c of p) {
      h += hauteur.get(c) ?? 0;
      const t = c.split("-")[0];
      if (entete.has(t) && !vus.has(t)) {
        vus.add(t);
        h += entete.get(t) ?? 0;
      }
    }
    if (h < dispo * 0.55) creuses++;
  });
  return creuses * 100 + (pages.length > 1 ? 50 : 0);
}

const nf = new Intl.NumberFormat("fr-FR");
const HAUTEUR_PAGE = 296; // mm (un peu moins que 297 pour éviter une page blanche)
const HAUTEUR_PAYSAGE = 209;

/** Regroupe les lignes consécutives d'un même tableau dans un <table>. */
function rendre(blocs: Bloc[], tableaux: Record<string, Tableau>, mesure = false, premieres?: Set<string>) {
  const sortie: ReactNode[] = [];
  for (let i = 0; i < blocs.length; ) {
    const b = blocs[i];
    if (b.type === "libre") {
      sortie.push(
        <div key={b.cle} data-bloc={b.cle} className="flow-root">
          {b.contenu}
        </div>,
      );
      i++;
      continue;
    }
    const lignes: Bloc[] = [];
    while (i < blocs.length && blocs[i].type === "ligne" && (blocs[i] as { tableau: string }).tableau === b.tableau) lignes.push(blocs[i++]);
    const t = tableaux[b.tableau];
    sortie.push(
      <table key={`${b.cle}-t`} className={t.className} style={{ tableLayout: "fixed", width: "100%" }}>
        {t.colonnes}
        {(!t.enteteUneFois || mesure || premieres?.has(b.cle)) && <thead data-entete={mesure ? b.tableau : undefined}>{t.entete}</thead>}
        <tbody>
          {lignes.map((l) => (
            <Fragment key={l.cle}>{typeof l.contenu === "function" ? l.contenu() : l.contenu}</Fragment>
          ))}
        </tbody>
      </table>,
    );
  }
  return sortie;
}

/** Hauteurs mesurées dans la zone de mesure (blocs, lignes de tableau, en-têtes de tableau). */
function mesurer(zone: HTMLElement, hauteur: Map<string, number>, entete: Map<string, number>) {
  zone.querySelectorAll<HTMLElement>("[data-bloc]").forEach((el) => hauteur.set(el.dataset.bloc!, el.offsetHeight));
  zone.querySelectorAll<HTMLElement>("tbody > tr[data-ligne]").forEach((el) => hauteur.set(el.dataset.ligne!, el.offsetHeight));
  zone.querySelectorAll<HTMLElement>("thead[data-entete]").forEach((el) => entete.set(el.dataset.entete!, el.offsetHeight));
}

interface PropsPage {
  i: number;
  total: number;
  cles: string[];
  parCle: Map<string, Bloc>;
  tableaux: Record<string, Tableau>;
  premieres: Set<string>;
  pied: Props["pied"];
  classeFeuille: string;
  paysage: boolean;
  margeHaut: number;
  margeCote: number;
  echelle: number;
  longue: boolean;
}

/** Une page : redessinée seulement si elle change (une longue liste en compte des centaines). */
const PageA4 = memo(
  function PageA4({ i, total, cles, parCle, tableaux, premieres, pied, classeFeuille, paysage, margeHaut, margeCote, echelle, longue }: PropsPage) {
    return (
      <div
        className={`page-a4 ${paysage ? "page-a4-paysage " : ""}${classeFeuille}`}
        style={
          {
            "--marge-haut": `${margeHaut}mm`,
            "--marge-cote": `${margeCote}mm`,
            "--echelle": String(echelle),
            // Hors de l'écran, la page n'est ni mise en forme ni dessinée (elle l'est à l'impression)
            ...(longue ? { contentVisibility: "auto", containIntrinsicSize: paysage ? "297mm 209mm" : "210mm 296mm" } : {}),
          } as React.CSSProperties
        }
      >
        {rendre(
          // Les données ont changé (rechargement) avant que le découpage soit refait : une ligne
          // qui n'existe plus est ignorée, au lieu de faire planter la page
          cles.map((c) => parCle.get(c)).filter((b): b is Bloc => !!b),
          tableaux,
          false,
          premieres,
        )}
        <div className="pied-a4" style={{ left: `${margeCote}mm`, right: `${margeCote}mm` }}>
          <span>{pied.gauche}</span>
          {/* En gras (DG, 01/11/2026) */}
          <span className="text-center font-bold">
            Page {i + 1} sur {total}
          </span>
          <span className="text-right">{pied.droite}</span>
          {pied.mention && <span className={`col-span-3 whitespace-normal text-[6.5pt] italic text-zinc-500 ${pied.mentionAGauche ? "text-left" : "text-center"}`}>{pied.mention}</span>}
        </div>
      </div>
    );
  },
  // Le pied est souvent écrit en ligne par la page appelante : comparé par son contenu
  (a, b) =>
    a.i === b.i &&
    a.total === b.total &&
    a.cles === b.cles &&
    a.parCle === b.parCle &&
    a.tableaux === b.tableaux &&
    a.premieres === b.premieres &&
    a.classeFeuille === b.classeFeuille &&
    a.paysage === b.paysage &&
    a.margeHaut === b.margeHaut &&
    a.margeCote === b.margeCote &&
    a.echelle === b.echelle &&
    a.longue === b.longue &&
    a.pied.gauche === b.pied.gauche &&
    a.pied.droite === b.pied.droite &&
    a.pied.mention === b.pied.mention &&
    a.pied.mentionAGauche === b.pied.mentionAGauche,
);

export function PagesA4({ blocs, tableaux, pied, classeFeuille, margeHaut = 12, margeCote = 16, margeBas = 20, paysage = false, echelles, surEchelle, surPret }: Props) {
  const mesureur = useRef<HTMLDivElement>(null);
  const sonde = useRef<HTMLDivElement>(null);
  // Le découpage, avec la liste dont il vient
  const [resultat, setResultat] = useState<{ blocs: Bloc[]; pages: string[][] } | null>(null);
  // Les rappels de l'appelant, toujours les derniers (sans relancer le découpage s'ils changent)
  const rappels = useRef({ surEchelle, surPret });
  useEffect(() => {
    rappels.current = { surEchelle, surPret };
  });
  const [echelle, setEchelle] = useState(1);
  const essais = (echelles?.length ? echelles : [1]).join("|");
  const uneFois = Object.keys(tableaux)
    .filter((t) => tableaux[t].enteteUneFois)
    .join("|");
  const longue = blocs.length > LONGUE_LISTE;
  // Une longue liste qui change est remesurée ; une note garde son découpage le temps du nouveau
  const pages = resultat && (!longue || resultat.blocs === blocs) ? resultat.pages : null;
  // Longue liste : la tranche en cours de mesure, les hauteurs déjà mesurées, les pages affichées
  const [mesure, setMesure] = useState<{ blocs: Bloc[]; tranche: number }>({ blocs, tranche: 0 });
  const tranche = mesure.blocs === blocs ? mesure.tranche : 0;
  const hauteurs = useRef<{ blocs: Bloc[] | null; hauteur: Map<string, number>; entete: Map<string, number> }>({ blocs: null, hauteur: new Map(), entete: new Map() });
  const [affichees, setAffichees] = useState(0);

  // Longue liste : une tranche mesurée à chaque passe, la main rendue au navigateur entre deux
  useLayoutEffect(() => {
    if (!longue) return;
    let actif = true;
    void document.fonts.ready.then(() => {
      const zone = mesureur.current;
      if (!actif || !zone || !sonde.current) return;
      if (hauteurs.current.blocs !== blocs) hauteurs.current = { blocs, hauteur: new Map(), entete: new Map() };
      const e = Number(essais.split("|")[0]);
      zone.style.setProperty("--echelle", String(e));
      mesurer(zone, hauteurs.current.hauteur, hauteurs.current.entete);
      if ((tranche + 1) * TRANCHE < blocs.length) {
        setTimeout(() => actif && setMesure({ blocs, tranche: tranche + 1 }), 0);
        return;
      }
      const dispo = sonde.current.offsetHeight * 0.985;
      setEchelle(e);
      rappels.current.surEchelle?.(e);
      setAffichees(0);
      setResultat({ blocs, pages: decouperPages(blocs, hauteurs.current.hauteur, hauteurs.current.entete, dispo, new Set(uneFois ? uneFois.split("|") : [])) });
    });
    return () => {
      actif = false;
    };
  }, [longue, tranche, blocs, essais, uneFois]);

  // Longue liste : les pages arrivent par paquets ; l'appelant est prévenu à la fin
  useEffect(() => {
    if (!pages) return;
    if (!longue || affichees >= pages.length) {
      rappels.current.surPret?.();
      return;
    }
    const t = setTimeout(() => setAffichees((n) => Math.min(pages.length, n + PAGES_PAR_PASSE)), 0);
    return () => clearTimeout(t);
  }, [pages, affichees, longue]);

  useLayoutEffect(() => {
    if (longue) return;
    let actif = true;
    const decouper = () => {
      const zone = mesureur.current;
      if (!zone || !sonde.current || !actif) return;
      const dispo = sonde.current.offsetHeight * 0.985;
      let meilleur: { pages: string[][]; note: number; echelle: number } | null = null;
      for (const e of essais.split("|").map(Number)) {
        // Chaque taille est mesurée pour de vrai : le texte se recoupe autrement en lignes
        zone.style.setProperty("--echelle", String(e));
        const hauteur = new Map<string, number>();
        const entete = new Map<string, number>();
        mesurer(zone, hauteur, entete);
        const p = decouperPages(blocs, hauteur, entete, dispo, new Set(uneFois ? uneFois.split("|") : []));
        const note = noter(p, hauteur, entete, dispo);
        // Une taille plus petite ne sert que si elle fait mieux
        if (!meilleur || note < meilleur.note) meilleur = { pages: p, note, echelle: e };
        if (note === 0) break;
      }
      setEchelle(meilleur!.echelle);
      rappels.current.surEchelle?.(meilleur!.echelle);
      setResultat({ blocs, pages: meilleur!.pages });
    };
    // On attend les polices : leur taille change la hauteur des lignes
    void document.fonts.ready.then(decouper);
    return () => {
      actif = false;
    };
  }, [blocs, paysage, uneFois, essais, longue]);

  const largeur = `${(paysage ? 297 : 210) - 2 * margeCote}mm`;
  // Calculés une fois par liste (et non à chaque passe d'une longue liste)
  const { parCle, premieres } = useMemo(() => {
    const parCle = new Map(blocs.map((b) => [b.cle, b]));
    // Première ligne de chaque tableau : la seule qui porte l'en-tête d'un tableau « enteteUneFois »
    const premieres = new Set<string>();
    const vus = new Set<string>();
    for (const b of blocs)
      if (b.type === "ligne" && !vus.has(b.tableau)) {
        vus.add(b.tableau);
        premieres.add(b.cle);
      }
    return { parCle, premieres };
  }, [blocs]);
  const visibles = pages ? (longue ? pages.slice(0, affichees) : pages) : [];

  return (
    <>
      {/* Mesure invisible : même largeur et même police que la page (une tranche à la fois pour une longue liste) */}
      {!pages && (
        <div aria-hidden className="pointer-events-none fixed top-0 left-[-10000px] opacity-0">
          <div ref={sonde} style={{ height: `${(paysage ? HAUTEUR_PAYSAGE : HAUTEUR_PAGE) - margeHaut - margeBas}mm` }} />
          <div ref={mesureur} className={classeFeuille} style={{ width: largeur }}>
            {rendre(longue ? blocs.slice(tranche * TRANCHE, (tranche + 1) * TRANCHE) : blocs, tableaux, true)}
          </div>
        </div>
      )}
      {/* Longue liste : où en est la mise en pages */}
      {longue && (!pages || affichees < pages.length) && (
        <p role="status" className="no-print sticky top-2 z-10 mx-auto mb-3 w-fit rounded-full bg-white px-4 py-2 text-[13px] text-zinc-700 shadow-sm ring-1 ring-zinc-200">
          {!pages ? `Mesure des lignes : ${nf.format(Math.min(blocs.length, (tranche + 1) * TRANCHE))} sur ${nf.format(blocs.length)}…` : `Mise en pages : ${nf.format(affichees)} pages sur ${nf.format(pages.length)}…`}
        </p>
      )}
      {pages && echelle < 1 && (
        <div className="no-print mx-auto mb-2 w-fit rounded-full bg-sky-50 px-3 py-1 text-[12px] text-sky-800 ring-1 ring-sky-200">
          Police réduite à {Math.round(echelle * 100)} % pour que la note tienne sur {pages.length} page{pages.length > 1 ? "s" : ""} sans page presque vide.
        </div>
      )}
      {visibles.map((cles, i) => (
        <PageA4
          key={i}
          i={i}
          total={pages!.length}
          cles={cles}
          parCle={parCle}
          tableaux={tableaux}
          premieres={premieres}
          pied={pied}
          classeFeuille={classeFeuille}
          paysage={paysage}
          margeHaut={margeHaut}
          margeCote={margeCote}
          echelle={echelle}
          longue={longue}
        />
      ))}
    </>
  );
}

/** À placer dans les pages d'impression : marge nulle, le système gère les marges. */
export function StyleImpressionA4({ paysage = false }: { paysage?: boolean }) {
  return <style>{`@page { size: A4 ${paysage ? "landscape" : "portrait"}; margin: 0; } @media print { html, body { margin: 0 !important; } }`}</style>;
}
