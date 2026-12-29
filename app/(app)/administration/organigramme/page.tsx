"use client";

import { ArrowLeft, BookOpenText, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, ChevronUp, Download, GitMerge, GripVertical, KeyRound, PencilLine, Plus, Search, Trash2, TriangleAlert, UserPlus, UserRound } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { PropositionsEcoles } from "@/components/banque-mondiale/propositions";
import { CodeDuNouveauCompte, EditionUtilisateur, roleCourt, type CompteImpose, type Utilisateur } from "@/components/comptes/edition-utilisateur";
import type { Poste } from "@/components/droits/postes";
import { filtrerSouple, texteCherchable } from "@/components/liste-cherchable";
import { useSession } from "@/components/session";
import { PosteLaisseVacant, PourquoiVacant } from "@/components/structures/pourquoi-vacant";
import { Aide, Alerte, Annonce, Badge, Bouton, BoutonIcone, Carte, Champ, Chargement, EnTete, Liste, Modale, Saisie, Segments, ZoneFichier, cx, useConfirmation } from "@/components/ui";
import { api, useApi, type Role } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";
import { preparer } from "@/lib/recherche-souple";
import { CATEGORIES_STRUCTURES, categorieStructure, type DepartDuChef, typeStructure } from "@/lib/structures";

interface Structure {
  id: number;
  type: string;
  sigle: string;
  nom: string;
  parentId: number | null;
  departementId: number | null;
  cycle: string | null;
  typeLocalite: string | null;
  localite: string | null;
  /** Quartier (ou village) et adresse : notés sur place par le recensement, ou ici. */
  quartier?: string | null;
  adresse?: string | null;
  actif: boolean;
  /** 0 ministère, 1 cabinet, 2 directions générales, 3 directions centrales, 4 services et DDEPPSA, 5 inspections et bureaux, 6 écoles. */
  niveau: number | null;
  posteResponsable: string;
  responsable: { id: number; nom: string } | null;
  responsableInterim: boolean;
  /** Le poste est vacant : qui l'a laissé. */
  depart?: DepartDuChef | null;
}

const CYCLES: Record<string, string> = {
  PRESCOLAIRE: "Préscolaire",
  PRIMAIRE: "Primaire",
  COLLEGE: "Collège (CEG)",
  LYCEE: "Lycée",
  ALPHABETISATION: "Alphabétisation",
};
const LOCALITES: Record<string, string> = { DISTRICT: "District", COMMUNE: "Commune", ARRONDISSEMENT: "Arrondissement" };

interface RapportImport {
  essai: boolean;
  lues: number;
  inspections: { creees: number; existantes: number; exemples: string[] };
  etablissements: { crees: number; misAJour: number; inchanges: number; exemples: string[] };
  sansInspection: number;
  sansCycle: number;
  ignorees: { raison: string; n: number; exemples: string[] }[];
}

const LIBELLES: Record<string, string> = {
  MINISTERE: "Ministère",
  CABINET: "Cabinet",
  ETABLISSEMENT: "Établissement scolaire",
  INSPECTION: "Inspection (circonscription)",
  DDEPPSA: "Direction départementale (DDEPPSA)",
  SERVICE: "Service (central)",
  SERVICE_DEPARTEMENTAL: "Service départemental (DDEPPSA)",
  BUREAU: "Bureau",
  DIRECTION_CENTRALE: "Direction centrale",
  DIRECTION_GENERALE: "Direction générale",
  INSPECTION_GENERALE: "Inspection générale",
  ORGANISME_TUTELLE: "Organisme sous tutelle",
  BUREAU_DGRHAS: "Bureau de la DGRHAS",
  SERVICE_DGRHAS: "Service de la DGRHAS",
  DIRECTION_DGRHAS: "Direction de la DGRHAS",
  DGRHAS: "DGRHAS",
};
/** Structure supérieure attendue pour chaque type (voie hiérarchique). */
const PARENTS: Record<string, string[]> = {
  ETABLISSEMENT: ["INSPECTION", "DDEPPSA"],
  INSPECTION: ["DDEPPSA"],
  CABINET: ["MINISTERE"],
  DIRECTION_GENERALE: ["MINISTERE", "CABINET"],
  INSPECTION_GENERALE: ["MINISTERE"],
  ORGANISME_TUTELLE: ["MINISTERE", "CABINET"],
  DGRHAS: ["MINISTERE"],
  SERVICE: ["DIRECTION_CENTRALE", "DIRECTION_GENERALE", "INSPECTION_GENERALE", "ORGANISME_TUTELLE", "CABINET"],
  SERVICE_DEPARTEMENTAL: ["DDEPPSA"],
  // (un bureau du secrétariat, BS, est directement sous sa direction, art. 60 de l'arrêté 8271)
  BUREAU: ["SERVICE", "DIRECTION_CENTRALE"],
  DIRECTION_CENTRALE: ["DIRECTION_GENERALE", "INSPECTION_GENERALE", "ORGANISME_TUTELLE", "CABINET"],
  BUREAU_DGRHAS: ["SERVICE_DGRHAS", "DIRECTION_DGRHAS"],
  SERVICE_DGRHAS: ["DIRECTION_DGRHAS", "DGRHAS"],
  DIRECTION_DGRHAS: ["DGRHAS"],
};
/** Ce que l'on peut ajouter sous une structure. */
const ENFANTS: Record<string, string> = {
  MINISTERE: "DIRECTION_GENERALE",
  CABINET: "DIRECTION_CENTRALE",
  INSPECTION_GENERALE: "DIRECTION_CENTRALE",
  ORGANISME_TUTELLE: "DIRECTION_CENTRALE",
  SERVICE: "BUREAU",
  DDEPPSA: "INSPECTION",
  INSPECTION: "ETABLISSEMENT",
  DIRECTION_GENERALE: "DIRECTION_CENTRALE",
  DIRECTION_CENTRALE: "SERVICE",
  DGRHAS: "DIRECTION_DGRHAS",
  DIRECTION_DGRHAS: "SERVICE_DGRHAS",
  SERVICE_DGRHAS: "BUREAU_DGRHAS",
};

type Edition = Partial<Structure> & { type: string };
/** Où l'on dépose la structure glissée : avant ou après une autre du même niveau, ou dessous (rattachement). */
type Zone = "avant" | "apres" | "dans";

const cle = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();

/**
 * Organigramme : les structures par lesquelles passent les demandes. Le circuit d'une demande
 * se calcule en remontant d'une structure à sa structure supérieure. L'ordre réglé ici est celui
 * de toutes les pages (Structures administratives…). Le DG range une structure en la glissant
 * (poignée) avant ou après une autre, ou la rattache à une autre en la déposant dessus ; les
 * flèches restent possibles. Le déplacement s'affiche tout de suite, sans recharger la page.
 */
/**
 * Venu d'une ligne du tableau de bord (« ?liste=DIRECTIONS_GENERALES »…) : une page à part, avec
 * seulement les structures de cette ligne (DG, 05/12/2026 : « uniquement ce que l'on a choisi »).
 * Sinon : l'organigramme complet.
 */
export default function Organigramme() {
  return (
    <Suspense fallback={<Chargement />}>
      <Aiguillage />
    </Suspense>
  );
}

function Aiguillage() {
  const params = useSearchParams();
  const cle = params.get("liste");
  return cle && CATEGORIES_STRUCTURES[cle] ? <StructuresDUneLigne cle={cle} /> : <OrganigrammeComplet />;
}

function OrganigrammeComplet() {
  const { profil, refs } = useSession();
  const structures = useApi<Structure[]>("/structures");
  const comptes = useApi<Utilisateur[]>(peut.modifierConfiguration(profil.role) ? "/utilisateurs" : null);
  const [vue, setVue] = useState<"departements" | "centrale" | "dgrhas">("departements");
  // Postes de la DGRHAS (arrêté 8271) et rôles enregistrés : le compte d'un poste reçoit le rôle du poste
  const postes = useApi<Poste[]>(peut.modifierConfiguration(profil.role) && vue === "dgrhas" ? "/droits/postes" : null);
  const droits = useApi<{ rolesPerso?: Record<string, { libelle: string; base: Role }> }>(peut.modifierConfiguration(profil.role) ? "/droits" : null);
  // Postes vacants dont une fiche porte déjà la fonction du chef (05/12/2026)
  const proposes = useApi<Propose[]>(profil.role === "DG" ? "/structures/responsables-proposes" : null);
  const proposeDe = useMemo(() => new Map((proposes.donnees ?? []).map((p) => [p.structureId, p])), [proposes.donnees]);
  // Création d'un compte depuis une structure (id), modification d'un compte, code du compte créé
  const [aCreer, setACreer] = useState<number | null>(null);
  const [compteEdite, setCompteEdite] = useState<Utilisateur | null>(null);
  const [codeNouveau, setCodeNouveau] = useState<{ nom: string; code: string } | null>(null);
  const [departement, setDepartement] = useState(String(refs.departements[0]?.id ?? ""));
  // « ?creer=ETABLISSEMENT&nom=… » (école signalée au recensement) : la création s'ouvre déjà remplie
  const demandee = useSearchParams();
  const [edition, setEdition] = useState<Edition | null>(() => {
    const type = demandee.get("creer") ?? "";
    if (!LIBELLES[type] || !peut.modifierConfiguration(profil.role)) return null;
    return { type, nom: demandee.get("nom") ?? "", cycle: demandee.get("cycle"), quartier: demandee.get("quartier"), departementId: Number(demandee.get("departement")) || null, parentId: null };
  });
  const [nomination, setNomination] = useState<Structure | null>(null);
  // Attributions officielles d'une structure (arrêtés), DG 04/12/2026
  const [attributions, setAttributions] = useState<Structure | null>(null);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [confirmation, demander] = useConfirmation();
  // Ordre affiché tout de suite après un déplacement, en attendant la liste relue du serveur
  const [local, setLocal] = useState<{ base: Structure[]; liste: Structure[] } | null>(null);
  // Dépliées ou repliées à la main ; sinon : tout déplié, sauf les écoles des inspections
  const [bascules, setBascules] = useState<Map<number, boolean>>(new Map());
  const [defaut, setDefaut] = useState<"auto" | "tout" | "rien">("auto");
  const [q, setQ] = useState("");
  const [glisse, setGlisse] = useState<number | null>(null);
  const [cible, setCible] = useState<{ id: number; zone: Zone } | null>(null);
  const [eclaire, setEclaire] = useState<number | null>(null);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (minuterie.current && clearTimeout(minuterie.current)), []);
  // Informatique : l'organigramme se consulte seulement (DG, 08/11/2026)
  const dg = peut.modifierConfiguration(profil.role);

  const liste = useMemo(() => (local && local.base === structures.donnees ? local.liste : (structures.donnees ?? [])), [local, structures.donnees]);
  const { parParent, parId } = useMemo(() => {
    const parParent = new Map<number | null, Structure[]>();
    for (const s of liste) parParent.set(s.parentId, [...(parParent.get(s.parentId) ?? []), s]);
    return { parParent, parId: new Map(liste.map((s) => [s.id, s])) };
  }, [liste]);

  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé à la DGRHAS.</Alerte>;

  const enfants = (id: number) => parParent.get(id) ?? [];
  /** Comptes actifs d'une structure ; pour une DDEPPSA, aussi les comptes « DDEPPSA » de son département. */
  const comptesDe = (s: Pick<Structure, "id" | "type" | "departementId">) =>
    (comptes.donnees ?? []).filter((c) => c.actif && (c.structureId === s.id || (s.type === "DDEPPSA" && c.role === "DDEPPSA" && !c.structureId && c.departementId === s.departementId)));
  const nbComptes = (id: number) => {
    const s = parId.get(id);
    return s ? comptesDe(s).length : 0;
  };

  /**
   * Le compte que l'on crée depuis une structure (DG, 05/12/2026 : « un bouton pour ajouter un chef
   * de bureau… ça ouvre la modale de création, côté rôle c'est déjà prérempli, on ne peut plus le
   * modifier ») : rôle du poste pour la DGRHAS, DDEPPSA pour une direction départementale, Cabinet,
   * sinon responsable de structure. null : pas de compte à créer ici (DG), ou postes pas encore lus.
   */
  function imposeDe(s: Structure): CompteImpose | null {
    if (s.type === "DGRHAS") return null;
    const lieu = s.nom !== s.sigle ? `${s.sigle} · ${s.nom}` : s.sigle;
    const nom = s.responsable?.nom;
    if (["DIRECTION_DGRHAS", "SERVICE_DGRHAS", "BUREAU_DGRHAS"].includes(s.type)) {
      if (!postes.donnees || !droits.donnees) return null;
      const a = postes.donnees.find((p) => p.structureId === s.id)?.attribution;
      if (a && !a.code) return null;
      if (a?.code) {
        const enregistre = droits.donnees.rolesPerso?.[a.code];
        return {
          role: a.base,
          rolePerso: enregistre ? a.code : null,
          libelle: enregistre ? enregistre.libelle : roleCourt(a.base),
          structureId: s.id,
          lieu,
          nom,
          note: enregistre
            ? undefined
            : `Le rôle du poste « ${a.libelle} » n’est pas encore enregistré (Droits par rubrique › Un poste de la DGRHAS) : le compte a le rôle « ${roleCourt(a.base)} » en attendant.`,
        };
      }
      const r: Role = s.type === "DIRECTION_DGRHAS" ? "DIRECTEUR" : s.type === "SERVICE_DGRHAS" ? "CHEF_SERVICE" : "AGENT";
      return { role: r, libelle: roleCourt(r), structureId: s.id, lieu, nom };
    }
    if (s.type === "DDEPPSA") return { role: "DDEPPSA", libelle: roleCourt("DDEPPSA"), structureId: null, departementId: s.departementId, lieu, nom };
    if (s.type === "CABINET") return { role: "CABINET", libelle: roleCourt("CABINET"), structureId: s.id, lieu, nom };
    return { role: "STRUCTURE", libelle: `${s.posteResponsable} · responsable de structure`, structureId: s.id, departementId: s.departementId, lieu, nom };
  }
  const racines =
    vue === "departements"
      ? liste.filter((s) => s.type === "DDEPPSA" && String(s.departementId) === departement)
      : vue === "centrale"
        ? // Du ministère jusqu'aux bureaux ; à défaut, les directions générales sans supérieure
          liste.filter((s) => s.type === "MINISTERE" || (["DIRECTION_GENERALE", "INSPECTION_GENERALE", "ORGANISME_TUTELLE", "CABINET"].includes(s.type) && !s.parentId))
        : liste.filter((s) => s.type === "DGRHAS");
  // Structures de la voie hiérarchique sans aucun compte : leurs dossiers resteraient bloqués
  const sansCompte = comptes.donnees
    ? liste.filter((s) => s.actif && ["ETABLISSEMENT", "INSPECTION", "SERVICE", "SERVICE_DEPARTEMENTAL", "DIRECTION_CENTRALE", "DIRECTION_GENERALE", "ORGANISME_TUTELLE", "BUREAU_DGRHAS", "SERVICE_DGRHAS", "DIRECTION_DGRHAS"].includes(s.type) && !nbComptes(s.id))
    : [];
  // Écoles et inspections rattachées directement au département (sans structure supérieure)
  const orphelines = vue === "departements" ? liste.filter((s) => ["INSPECTION", "ETABLISSEMENT"].includes(s.type) && !s.parentId && String(s.departementId) === departement) : [];

  /** Structures rangées ensemble (même supérieure ; sans supérieure : même type et même département). */
  const freresDe = (s: Structure) => (s.parentId ? enfants(s.parentId) : liste.filter((x) => !x.parentId && x.type === s.type && x.departementId === s.departementId));
  const memeRang = (a: Structure, b: Structure) => (a.parentId ? a.parentId === b.parentId : !b.parentId && a.type === b.type && a.departementId === b.departementId);
  const dependDe = (s: Structure, de: Structure) => {
    for (let x: Structure | undefined = s, k = 0; x && k < 20; k++, x = x.parentId ? parId.get(x.parentId) : undefined) if (x.id === de.id) return true;
    return false;
  };
  const peutRattacher = (s: Structure, sous: Structure) => (PARENTS[s.type] ?? []).includes(sous.type) && sous.id !== s.parentId && !dependDe(sous, s);

  // Recherche : les structures trouvées et celles au-dessus d'elles (dépliées)
  const mots = cle(q).split(/\s+/).filter(Boolean);
  const visibles = mots.length ? new Set<number>() : null;
  const trouvees = new Set<number>();
  if (visibles)
    for (const s of liste)
      if (mots.every((m) => cle(`${s.sigle} ${s.nom} ${s.localite ?? ""}`).includes(m))) {
        trouvees.add(s.id);
        for (let x: Structure | undefined = s, k = 0; x && k < 20 && !visibles.has(x.id); k++, x = x.parentId ? parId.get(x.parentId) : undefined) visibles.add(x.id);
      }
  const estOuvert = (s: Structure, profondeur: number) =>
    !!visibles || (bascules.get(s.id) ?? (defaut === "tout" ? true : defaut === "rien" ? false : vue !== "departements" || profondeur < 1));
  const basculer = (s: Structure, profondeur: number) => setBascules((m) => new Map(m).set(s.id, !estOuvert(s, profondeur)));

  /**
   * Montre une structure à sa place dans l'organigramme (DG, 05/12/2026) : la bonne vue, ses
   * supérieures et elle-même dépliées (on voit ce qui lui est rattaché), surlignée.
   */
  function voir(s: Structure) {
    const departemental = ["ETABLISSEMENT", "INSPECTION", "DDEPPSA", "SERVICE_DEPARTEMENTAL"].includes(s.type);
    setVue(departemental ? "departements" : s.type.endsWith("_DGRHAS") || s.type === "DGRHAS" ? "dgrhas" : "centrale");
    if (departemental && s.departementId) setDepartement(String(s.departementId));
    setQ("");
    const ouvertes = new Map<number, boolean>();
    for (let x: Structure | undefined = s, k = 0; x && k < 20; k++, x = x.parentId ? parId.get(x.parentId) : undefined) ouvertes.set(x.id, true);
    setBascules(ouvertes);
    setTimeout(() => {
      document.querySelector(`[data-structure="${s.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      eclairer(s.id);
    }, 200);
  }

  function eclairer(id: number) {
    setEclaire(id);
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => setEclaire(null), 1800);
  }
  const erreur = (e: unknown) => {
    setLocal(null);
    setMessage({ ton: "rouge", texte: (e as Error).message });
    structures.recharger();
  };

  /** Range une structure à une position parmi celles du même niveau (affiché tout de suite). */
  async function ranger(s: Structure, position: number) {
    const freres = freresDe(s);
    const i = freres.findIndex((x) => x.id === s.id);
    if (i < 0 || position === i || !structures.donnees) return;
    const nouveau = [...freres];
    nouveau.splice(position, 0, ...nouveau.splice(i, 1));
    // Les mêmes places dans la liste, occupées dans le nouvel ordre
    const ids = new Set(freres.map((x) => x.id));
    const l = [...liste];
    let k = 0;
    for (let j = 0; j < l.length; j++) if (ids.has(l[j].id)) l[j] = nouveau[k++];
    setLocal({ base: structures.donnees, liste: l });
    eclairer(s.id);
    try {
      await api.post(`/structures/${s.id}/deplacer`, { position });
    } catch (e) {
      erreur(e);
    }
  }

  /** Rattache une structure sous une autre (sa demande montera ensuite vers elle), après confirmation. */
  async function rattacher(s: Structure, sous: Structure) {
    const ancien = s.parentId ? parId.get(s.parentId) : undefined;
    const ok = await demander(
      `Rattacher « ${s.sigle} » sous « ${sous.sigle} »${ancien ? ` (au lieu de « ${ancien.sigle} »)` : ""} ? Ses demandes monteront ensuite vers ${sous.sigle}.`,
      "Oui, rattacher",
    );
    if (!ok || !structures.donnees) return;
    const deplacee = { ...s, parentId: sous.id, departementId: sous.departementId ?? s.departementId };
    setLocal({ base: structures.donnees, liste: [...liste.filter((x) => x.id !== s.id), deplacee] });
    setBascules((m) => new Map(m).set(sous.id, true));
    eclairer(s.id);
    try {
      await api.put(`/structures/${s.id}`, {
        type: s.type,
        nom: s.nom,
        sigle: s.sigle,
        parentId: sous.id,
        departementId: deplacee.departementId,
        cycle: s.cycle,
        typeLocalite: s.typeLocalite,
        localite: s.localite,
        actif: s.actif,
      });
      setMessage({ ton: "vert", texte: `« ${s.sigle} » est maintenant rattachée à « ${sous.sigle} ».` });
    } catch (e) {
      erreur(e);
    }
  }

  /** Zone de dépôt sous le pointeur, ou rien si ce dépôt n'est pas permis. */
  function zoneSous(e: React.DragEvent, t: Structure): Zone | null {
    const s = glisse ? parId.get(glisse) : undefined;
    if (!s || s.id === t.id) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    const voisin = memeRang(s, t);
    const dans = peutRattacher(s, t);
    if (voisin && (!dans || y < 0.3 || y > 0.7)) return y < 0.5 ? "avant" : "apres";
    return dans ? "dans" : null;
  }
  function deposer(t: Structure, zone: Zone) {
    const s = glisse ? parId.get(glisse) : undefined;
    setGlisse(null);
    setCible(null);
    if (!s) return;
    if (zone === "dans") return void rattacher(s, t);
    const autres = freresDe(s).filter((x) => x.id !== s.id);
    const j = autres.findIndex((x) => x.id === t.id);
    void ranger(s, zone === "avant" ? j : j + 1);
  }

  const branche = (s: Structure, profondeur: number): React.ReactNode => {
    if (visibles && !visibles.has(s.id)) return null;
    const sous = enfants(s.id);
    const ouvert = !!sous.length && estOuvert(s, profondeur);
    const t = typeStructure(s.type);
    const Icone = t.icone;
    const freres = freresDe(s);
    const i = freres.findIndex((x) => x.id === s.id);
    const ici = cible?.id === s.id ? cible.zone : null;
    return (
      <li key={s.id} className={cx("relative", profondeur > 0 && "before:absolute before:top-7 before:-left-5 before:w-5 before:border-t-2 before:border-zinc-200")}>
        {ici === "avant" && <span className="pointer-events-none absolute -top-1.5 right-0 left-0 z-10 h-1 rounded-full bg-marque-500" />}
        <div
          onDragOver={(e) => {
            const z = zoneSous(e, s);
            if (!z) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (cible?.id !== s.id || cible.zone !== z) setCible({ id: s.id, zone: z });
          }}
          onDrop={(e) => {
            const z = zoneSous(e, s);
            if (!z) return;
            e.preventDefault();
            deposer(s, z);
          }}
          data-structure={s.id}
          className={cx(
            "group relative flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-3 py-2 transition-[background-color,box-shadow,opacity] duration-300",
            s.actif ? "border-zinc-200 bg-white" : "border-zinc-200 bg-zinc-50 text-zinc-400",
            glisse === s.id && "opacity-40",
            ici === "dans" && "border-marque-500 bg-marque-50 ring-2 ring-marque-500",
            eclaire === s.id && "bg-or-100 ring-2 ring-or-400",
          )}
        >
          {dg && (
            <span
              draggable
              onDragStart={(e) => {
                setGlisse(s.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(s.id));
                const ligne = e.currentTarget.parentElement;
                if (ligne) e.dataTransfer.setDragImage(ligne, 24, 24);
              }}
              onDragEnd={() => {
                setGlisse(null);
                setCible(null);
              }}
              title="Glisser pour ranger avant ou après une autre, ou déposer sur une structure pour l’y rattacher"
              className="flex h-9 w-5 shrink-0 cursor-grab items-center justify-center rounded text-zinc-300 hover:bg-zinc-100 hover:text-zinc-600 active:cursor-grabbing"
            >
              <GripVertical className="size-4" />
            </span>
          )}
          <button
            type="button"
            onClick={() => sous.length && basculer(s, profondeur)}
            disabled={!sous.length}
            aria-label={ouvert ? "Replier" : "Déplier"}
            title={sous.length ? (ouvert ? "Replier" : `Déplier : ${sous.length} en dessous`) : undefined}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-encre disabled:cursor-default disabled:opacity-0"
          >
            {ouvert ? <ChevronDown className="size-5" /> : <ChevronRight className="size-5" />}
          </button>
          <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-xl", t.pastille)}>
            <Icone className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1 basis-60">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <strong className={cx("text-[14px]", trouvees.has(s.id) && "rounded bg-or-100 px-1")}>{s.sigle}</strong>
              {s.nom !== s.sigle && <span className="min-w-0 truncate text-[12px] text-zinc-500">{s.nom}</span>}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
              <span>
                {s.posteResponsable} :{" "}
                {s.responsable ? (
                  <Link href={`/personnel/agents/${s.responsable.id}`} className="font-medium text-encre hover:underline">
                    {s.responsable.nom}
                    {s.responsableInterim ? " (intérim)" : ""}
                  </Link>
                ) : (
                  <span className="text-or-700">
                    poste vacant
                    <PourquoiVacant depart={s.depart} />
                  </span>
                )}
                {/* La fiche d'une personne de la structure porte déjà la fonction : la proposer */}
                {!s.responsable && proposeDe.get(s.id) && (
                  <button
                    type="button"
                    onClick={() => setNomination(s)}
                    title="Sa fiche du personnel porte déjà la fonction de ce poste : cliquer pour la nommer"
                    className="ml-1.5 inline-flex cursor-pointer items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-800 ring-1 ring-sky-200 hover:bg-sky-100"
                  >
                    <UserRound className="size-3" />
                    {proposeDe.get(s.id)!.candidats.length === 1 ? `proposé : ${proposeDe.get(s.id)!.candidats[0].nom}` : `${proposeDe.get(s.id)!.candidats.length} fiches proposées`}
                  </button>
                )}
              </span>
              {comptes.donnees &&
                (() => {
                  const cs = comptesDe(s);
                  const creable = dg && s.actif && s.type !== "DGRHAS";
                  return (
                    <span className="inline-flex flex-wrap items-center gap-1">
                      {cs.slice(0, 2).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setCompteEdite(c)}
                          title={`Compte : ${c.nom} — ${c.email} (cliquer pour le modifier)`}
                          className="inline-flex max-w-56 cursor-pointer items-center gap-1 rounded-full bg-marque-50 px-2 py-0.5 font-medium text-marque-700 ring-1 ring-marque-100 hover:bg-marque-100"
                        >
                          <KeyRound className="size-3 shrink-0" />
                          <span className="truncate">{c.nom}</span>
                        </button>
                      ))}
                      {cs.length > 2 && <span className="text-marque-700">+{cs.length - 2}</span>}
                      {!cs.length && s.type !== "DGRHAS" && <span className="text-or-700">aucun compte</span>}
                      {creable && (
                        <button
                          type="button"
                          onClick={() => setACreer(s.id)}
                          title={`Créer un compte pour « ${s.sigle} » (le rôle est déjà choisi)`}
                          className={cx(
                            "inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                            cs.length ? "text-zinc-500 hover:bg-zinc-100 hover:text-encre" : "bg-or-50 text-or-800 ring-1 ring-or-200 hover:bg-or-100",
                          )}
                        >
                          <UserPlus className="size-3" /> {cs.length ? "un autre" : "Créer le compte"}
                        </button>
                      )}
                    </span>
                  );
                })()}
              {s.cycle && <span>{CYCLES[s.cycle] ?? s.cycle}</span>}
              {s.localite && (
                <span>
                  {s.typeLocalite ? `${LOCALITES[s.typeLocalite]} : ` : ""}
                  {s.localite}
                </span>
              )}
              {(s.quartier || s.adresse) && <span>{[s.quartier, s.adresse].filter(Boolean).join(", ")}</span>}
              {!!sous.length && !ouvert && <span>{sous.length} en dessous</span>}
            </div>
          </div>
          <span className={cx("hidden shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium md:inline", t.etiquette)}>{LIBELLES[s.type] ?? t.libelle}</span>
          {!s.actif && <Badge ton="rouge">désactivée</Badge>}
          {s.type !== "ETABLISSEMENT" && (
            <BoutonIcone libelle="Attributions (texte officiel)" onClick={() => setAttributions(s)}>
              <BookOpenText />
            </BoutonIcone>
          )}
          {dg && (
            <span className="flex shrink-0 gap-0.5">
              <BoutonIcone libelle={`Responsable : ${s.posteResponsable}`} onClick={() => setNomination(s)}>
                <UserRound />
              </BoutonIcone>
              {freres.length > 1 && (
                <>
                  <BoutonIcone libelle="Monter (avant la précédente)" disabled={i <= 0} onClick={() => ranger(s, i - 1)}>
                    <ChevronUp />
                  </BoutonIcone>
                  <BoutonIcone libelle="Descendre (après la suivante)" disabled={i >= freres.length - 1} onClick={() => ranger(s, i + 1)}>
                    <ChevronDown />
                  </BoutonIcone>
                </>
              )}
              {ENFANTS[s.type] && (
                <BoutonIcone libelle={`Ajouter : ${LIBELLES[ENFANTS[s.type]]}`} onClick={() => setEdition({ type: ENFANTS[s.type], parentId: s.id, departementId: s.departementId })}>
                  <Plus />
                </BoutonIcone>
              )}
              <BoutonIcone libelle="Modifier" onClick={() => setEdition({ ...s })}>
                <PencilLine />
              </BoutonIcone>
              {!["DGRHAS", "DDEPPSA"].includes(s.type) && (
                <BoutonIcone
                  libelle="Supprimer"
                  ton="rouge"
                  onClick={async () => {
                    if (!(await demander(`Supprimer « ${s.sigle} » de l’organigramme ?`, "Oui, supprimer"))) return;
                    try {
                      await api.delete(`/structures/${s.id}`);
                      setMessage({ ton: "vert", texte: `« ${s.sigle} » supprimée.` });
                      structures.recharger();
                    } catch (e) {
                      setMessage({ ton: "rouge", texte: (e as Error).message });
                    }
                  }}
                >
                  <Trash2 />
                </BoutonIcone>
              )}
            </span>
          )}
          {ici === "dans" && (
            <span className="pointer-events-none absolute -top-3 right-4 rounded-full bg-marque-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow">
              Rattacher sous {s.sigle}
            </span>
          )}
        </div>
        {ici === "apres" && <span className="pointer-events-none absolute right-0 -bottom-1.5 left-0 z-10 h-1 rounded-full bg-marque-500" />}
        {ouvert && <ul className="mt-2 ml-7 space-y-2 border-l-2 border-zinc-200 pl-5">{sous.map((x) => branche(x, profondeur + 1))}</ul>}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {confirmation}
      <EnTete
        titre="Organigramme"
        sousTitre="Les structures par lesquelles passent les demandes : établissements, inspections et DDEPPSA dans les départements ; services et directions de l’administration centrale ; bureaux, services et directions de la DGRHAS. L’ordre réglé ici est celui de toutes les pages."
      />
      <Annonce ton={message?.ton} fermer={() => setMessage(null)}>
        {message?.texte}
      </Annonce>
      <div className="flex flex-wrap items-center gap-3">
        <Segments
          valeur={vue}
          changer={(v) => {
            setVue(v);
            setBascules(new Map());
            setDefaut("auto");
          }}
          options={[
            { valeur: "departements", libelle: "Départements scolaires" },
            { valeur: "centrale", libelle: "Administration centrale" },
            { valeur: "dgrhas", libelle: "DGRHAS (circuit interne)" },
          ]}
        />
        <Aide>
          Le circuit d’une demande <strong>remonte</strong> de la structure de l’agent à sa structure supérieure : école → inspection → DDEPPSA, ou service →
          direction centrale → direction générale. Rattachez chaque école à son inspection. Les personnes qui visent les dossiers ont un compte rattaché à leur
          structure (« Administration › Utilisateurs »).
        </Aide>
      </div>
      {/* Le département (DG, 05/12/2026 : « la combo est trop cachée ») : sous les onglets, d'un clic */}
      {vue === "departements" && (
        <div className="rounded-2xl bg-white p-3 shadow-doux">
          <p className="mb-2 px-1 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">Département</p>
          <div className="flex flex-wrap gap-1.5">
            {refs.departements.map((d) => (
              <button
                key={d.id}
                type="button"
                aria-pressed={String(d.id) === departement}
                onClick={() => {
                  setDepartement(String(d.id));
                  setBascules(new Map());
                }}
                className={cx(
                  "cursor-pointer rounded-xl px-3.5 py-2 text-[13px] font-medium transition",
                  String(d.id) === departement ? "bg-marque-600 text-white shadow-sm" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-encre",
                )}
              >
                {d.nom}
              </button>
            ))}
          </div>
        </div>
      )}
      {sansCompte.length > 0 && (
        <Alerte ton="jaune">
          <strong>
            {sansCompte.length} structure(s) n’ont encore aucun compte
          </strong>{" "}
          (signalées « aucun compte » ci-dessous). Une demande qui arrive chez elles <strong>reste bloquée</strong> : personne ne peut la viser. Créez au moins un
          compte par structure avec le bouton « Créer le compte » de sa ligne. En attendant, la DGRHAS peut recopier l’avis porté sur le formulaire papier, et le DG peut
          franchir l’étape en écrivant pourquoi.
        </Alerte>
      )}
      {vue === "centrale" && dg && (
        <Bouton variante="principal" onClick={() => setEdition({ type: "DIRECTION_GENERALE" })}>
          <Plus /> Ajouter une direction générale
        </Bouton>
      )}
      <PropositionsEcoles apres={() => structures.recharger()} />
      {vue === "departements" && dg && <ImportEtablissements apres={() => structures.recharger()} />}
      {vue === "departements" && dg && <PrefixesInspections apres={() => structures.recharger()} />}
      {vue === "departements" && dg && <InspectionsAFondre apres={() => structures.recharger()} />}
      {vue === "departements" && dg && (
        <div className="flex flex-wrap gap-2">
          <Bouton onClick={() => setEdition({ type: "INSPECTION", parentId: racines[0]?.id ?? null, departementId: Number(departement) })}>
            <Plus /> Ajouter une inspection
          </Bouton>
          <Bouton onClick={() => setEdition({ type: "ETABLISSEMENT", parentId: null, departementId: Number(departement) })}>
            <Plus /> Ajouter un établissement
          </Bouton>
        </div>
      )}
      {profil.role === "DG" && !!proposes.donnees?.length && (
        <ResponsablesProposes
          proposes={proposes.donnees}
          voir={(id) => {
            const s = parId.get(id);
            if (s) setNomination(s);
          }}
          apres={(texte) => {
            setMessage({ ton: "vert", texte });
            structures.recharger();
            proposes.recharger();
          }}
        />
      )}
      {dg && (
        <Suspense fallback={null}>
          <StructuresACompleter
            completer={(id) => {
              const s = parId.get(id);
              if (s) setEdition({ ...s });
            }}
          />
        </Suspense>
      )}
      <Carte titre={vue === "departements" ? `Département : ${refs.departements.find((d) => String(d.id) === departement)?.nom ?? ""}` : vue === "centrale" ? "Administration centrale" : "DGRHAS"}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
            <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher (sigle, nom, localité)…" className="pl-9" />
          </div>
          <Bouton
            disabled={!!visibles}
            onClick={() => {
              setBascules(new Map());
              setDefaut("tout");
            }}
          >
            <ChevronsUpDown /> Tout déplier
          </Bouton>
          <Bouton
            disabled={!!visibles}
            onClick={() => {
              setBascules(new Map());
              setDefaut("rien");
            }}
          >
            <ChevronsDownUp /> Tout replier
          </Bouton>
        </div>
        {dg && (
          <p className="mb-3 rounded-xl bg-zinc-50 px-3 py-2 text-[12px] text-zinc-600">
            <GripVertical className="mr-1 inline size-3.5 align-[-2px]" />
            <strong>Pour ranger</strong>, saisissez la poignée et glissez la structure au-dessus ou au-dessous d’une autre du même niveau (un trait vert montre où elle ira).{" "}
            <strong>Pour la rattacher</strong> à une autre structure, déposez-la sur celle-ci (elle s’encadre en vert). Les flèches ↑ ↓ font la même chose pas à pas.
          </p>
        )}
        {!structures.donnees ? (
          <Chargement />
        ) : !racines.length && !orphelines.length ? (
          <p className="text-[13px] text-zinc-500">Rien pour l’instant.{dg ? " Utilisez les boutons « Ajouter »." : ""}</p>
        ) : visibles && !visibles.size ? (
          <p className="text-[13px] text-zinc-500">Aucune structure ne correspond à « {q} ».</p>
        ) : (
          <div className="space-y-2">
            <ul className="space-y-2">{racines.map((s) => branche(s, 0))}</ul>
            {orphelines.length > 0 && (!visibles || orphelines.some((s) => visibles.has(s.id))) && (
              <div className="pt-2">
                <div className="mb-2 text-[12px] text-or-700">Rattachées au département sans structure supérieure (le circuit passera directement au DDEPPSA) :</div>
                <ul className="space-y-2">{orphelines.map((s) => branche(s, 0))}</ul>
              </div>
            )}
          </div>
        )}
      </Carte>
      {dg && (
        <p className="text-[12px] text-zinc-500">
          Le compte d’une structure se crée sur sa ligne (« Créer le compte ») : le rôle et la structure y sont déjà choisis. Les autres comptes (visiteur,
          informatique…) :{" "}
          <Link href="/administration" className="font-medium text-marque-700 underline">
            Administration › Utilisateurs
          </Link>
          .
        </p>
      )}
      {aCreer &&
        (() => {
          const s = parId.get(aCreer);
          const impose = s ? imposeDe(s) : null;
          return impose ? (
            <EditionUtilisateur
              u={null}
              impose={impose}
              fermer={() => setACreer(null)}
              apres={(cree) => {
                setACreer(null);
                comptes.recharger();
                // La fenêtre du code dit déjà que le compte est créé : pas d'autre message
                if (cree?.code) setCodeNouveau({ nom: cree.nom, code: cree.code });
              }}
            />
          ) : null;
        })()}
      {compteEdite && (
        <EditionUtilisateur
          u={compteEdite}
          fermer={() => setCompteEdite(null)}
          apres={() => {
            setCompteEdite(null);
            comptes.recharger();
          }}
        />
      )}
      <CodeDuNouveauCompte compte={codeNouveau} fermer={() => setCodeNouveau(null)} />
      <Suspense fallback={null}>
        <AllerALaStructure
          pret={!!structures.donnees}
          trouver={(id) => parId.get(id)}
          aller={(s, creer) => {
            voir(s);
            if (creer && dg) setACreer(s.id);
          }}
        />
      </Suspense>
      {attributions && <Attributions s={attributions} fermer={() => setAttributions(null)} />}
      {nomination && (
        <Responsable
          s={nomination}
          propose={proposeDe.get(nomination.id)}
          fermer={() => setNomination(null)}
          apres={(texte) => {
            setNomination(null);
            setMessage({ ton: "vert", texte });
            structures.recharger();
            proposes.recharger();
          }}
        />
      )}
      {edition && (
        <EditionStructure
          s={edition}
          liste={liste}
          fermer={() => setEdition(null)}
          apres={(texte) => {
            setEdition(null);
            setMessage({ ton: "vert", texte });
            structures.recharger();
          }}
        />
      )}
    </div>
  );
}

/**
 * « ?structure=<id> » (depuis Droits › Les postes de la DGRHAS) : la structure à sa place dans
 * l'organigramme ; avec « &compte=1 », la création de son compte s'ouvre, rôle déjà choisi.
 */
function AllerALaStructure({ pret, trouver, aller }: { pret: boolean; trouver: (id: number) => Structure | undefined; aller: (s: Structure, creer: boolean) => void }) {
  const params = useSearchParams();
  const fait = useRef(false);
  const id = Number(params.get("structure"));
  useEffect(() => {
    if (fait.current || !pret || !id) return;
    const s = trouver(id);
    if (!s) return;
    fait.current = true;
    aller(s, params.get("compte") === "1");
  }, [pret, id, trouver, aller, params]);
  return null;
}

/**
 * Attributions officielles d'une structure (DG, 04/12/2026 : « quand on clique sur un bureau, qu'il
 * affiche ses attributions et ce qu'il fait dans le système ») : arrêté 8271 (DGRHAS), arrêté 15351
 * (services des DDEPPSA), inspections scolaires.
 */
function Attributions({ s, fermer }: { s: Structure; fermer: () => void }) {
  const { profil } = useSession();
  const a = useApi<{ intitule: string; chef: string; texte: string; missions: string[]; limite: string | null; code: string | null; libelle: string | null; circuit?: string } | null>(`/droits/attributions/${s.id}`);
  return (
    <Modale titre={`Attributions — ${s.sigle}`} ouverte fermer={fermer}>
      {a.chargement && <Chargement />}
      {a.erreur && <Alerte>{a.erreur}</Alerte>}
      {!a.chargement && !a.erreur && !a.donnees && (
        <p className="text-[13px] text-zinc-600">Pas d’attributions pour « {s.nom} » dans les arrêtés reçus (DGRHAS, DGES, DGAENF, services des directions départementales, inspections).</p>
      )}
      {a.donnees && (
        <div className="space-y-3 text-[13px]">
          <div>
            <p className="text-[15px] font-semibold text-encre">{a.donnees.intitule}</p>
            <p className="text-zinc-500">
              Dirigé par : {a.donnees.chef} · {a.donnees.texte}
            </p>
          </div>
          <div>
            <p className="mb-1 text-zinc-600">Il est chargé, notamment, de :</p>
            <ul className="list-disc space-y-0.5 pl-5 text-encre">
              {a.donnees.missions.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
          {a.donnees.limite && <Alerte ton="jaune">{a.donnees.limite}</Alerte>}
          {a.donnees.circuit && (
            <p className="rounded-xl bg-zinc-50 px-3 py-2 text-zinc-700 ring-1 ring-zinc-200">
              <b>Dans le circuit des demandes :</b> {a.donnees.circuit}
            </p>
          )}
          {a.donnees.code && peut.parametrer(profil.role) && (
            <p className="rounded-xl bg-marque-50 px-3 py-2 text-marque-800">
              Ce qu’il fait dans le système : rôle « {a.donnees.libelle} ».{" "}
              {/* La page des droits s'ouvre déjà sur ce poste (ou ce rôle), pas à chercher de nouveau */}
              <Link
                href={
                  ["DIRECTION_DGRHAS", "SERVICE_DGRHAS", "BUREAU_DGRHAS"].includes(s.type)
                    ? `/administration/droits?poste=${s.id}`
                    : `/administration/droits?role=${encodeURIComponent(a.donnees.code)}`
                }
                className="font-medium underline"
              >
                Voir ses rubriques
              </Link>
            </p>
          )}
        </div>
      )}
    </Modale>
  );
}

/** Responsable en poste d'une structure (agent de la base du personnel), ou intérim ; vide : vacant. */
function Responsable({ s, propose, fermer, apres }: { s: Structure; propose?: Propose; fermer: () => void; apres: (t: string) => void }) {
  const [q, setQ] = useState("");
  const [recherche, setRecherche] = useState("");
  // Une seule fiche porte la fonction du poste : déjà choisie
  const [choisi, setChoisi] = useState<{ id: number; nom: string } | null>(
    () => s.responsable ?? (propose?.candidats.length === 1 ? { id: propose.candidats[0].agentId, nom: propose.candidats[0].nom } : null),
  );
  const [interim, setInterim] = useState(s.responsableInterim);
  const [erreur, setErreur] = useState<string | null>(null);
  // Il dirige déjà une autre structure : son poste y devient vacant (29/12/2026)
  const quittes = useApi<{ postes: string[] }>(choisi && !interim && choisi.id !== s.responsable?.id ? `/recensement/agents/${choisi.id}/postes-quittes?vers=${s.id}` : null);
  const agents = useApi<{ lignes: { id: number; nomComplet: string; numeroFiche: string; structureNom: string | null; lieuService: string | null }[] }>(
    recherche.length >= 2 ? `/recensement/agents?recherche=${encodeURIComponent(recherche)}${s.type === "ETABLISSEMENT" ? `&structure=${s.id}` : ""}` : null,
  );
  useEffect(() => {
    const t = setTimeout(() => setRecherche(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const enregistrer = async (agentId: number | null) => {
    setErreur(null);
    try {
      const r = await api.put<{ poste?: string; fiche?: { fonction?: string; rattachee?: boolean; retiree?: string; laisses?: string[] } }>(`/structures/${s.id}/responsable`, { agentId, interim });
      const f = r?.fiche ?? {};
      // Ce que la fiche du personnel a reçu, en une phrase
      const suite = [
        f.fonction && `sa fiche porte maintenant « ${f.fonction} »`,
        f.rattachee && `elle est rattachée à « ${s.sigle} »`,
        f.retiree && `la fiche de ${f.retiree} ne porte plus cette fonction`,
        f.laisses?.length && `${f.laisses.length > 1 ? "postes laissés vacants" : "poste laissé vacant"} : ${f.laisses.join(" ; ")}`,
      ].filter(Boolean);
      apres(
        (agentId ? `${r?.poste ?? s.posteResponsable} de « ${s.sigle} » : ${choisi?.nom}${interim ? " (intérim)" : ""}.` : `« ${s.sigle} » : poste de ${s.posteResponsable.toLowerCase()} vacant.`) +
          (suite.length ? ` ${suite.join(" ; ").replace(/^./, (c) => c.toUpperCase())}.` : ""),
      );
    } catch (e) {
      setErreur((e as Error).message);
    }
  };
  return (
    <Modale titre={`${s.posteResponsable} — ${s.sigle}`} ouverte fermer={fermer}>
      <div className="space-y-3">
        <p className="text-[12px] text-zinc-500">Choisissez l’agent qui occupe le poste, dans la base du personnel.{s.type === "ETABLISSEMENT" ? " La recherche se limite aux agents rattachés à cette école." : ""}</p>
        {s.depart && (
          <p className="text-[12px] text-or-700">
            Vacant
            <PourquoiVacant depart={s.depart} />.
          </p>
        )}
        {/* Fiches de la structure qui portent déjà la fonction du poste */}
        {!s.responsable && !!propose?.candidats.length && (
          <div className="rounded-xl bg-sky-50 px-3 py-2 text-[12px] text-sky-900 ring-1 ring-sky-100">
            <p className="mb-1 font-medium">{propose.candidats.length === 1 ? "Sa fiche du personnel porte déjà cette fonction :" : `${propose.candidats.length} fiches de « ${s.sigle} » portent cette fonction, choisissez :`}</p>
            <div className="flex flex-wrap gap-1.5">
              {propose.candidats.map((c) => (
                <button
                  key={c.agentId}
                  type="button"
                  onClick={() => setChoisi({ id: c.agentId, nom: c.nom })}
                  className={cx(
                    "cursor-pointer rounded-full px-2.5 py-1 text-left ring-1",
                    choisi?.id === c.agentId ? "bg-marque-600 text-white ring-marque-600" : "bg-white text-encre ring-sky-200 hover:ring-sky-400",
                  )}
                >
                  <span className="font-medium">{c.nom}</span>
                  <span className={cx("ml-1.5", choisi?.id === c.agentId ? "text-marque-100" : "text-zinc-500")}>« {c.fonction} »</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {choisi && (
          <div className="flex items-center gap-2 rounded-xl bg-marque-50 px-3 py-2 text-[13px]">
            <UserRound className="size-4 text-marque-700" />
            <strong>{choisi.nom}</strong>
            <button type="button" className="ml-auto text-[12px] text-zinc-500 underline" onClick={() => setChoisi(null)}>
              changer
            </button>
          </div>
        )}
        {!choisi && (
          <>
            <Saisie autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom de l’agent (2 lettres au moins)…" />
            <ul className="max-h-60 divide-y divide-zinc-100 overflow-y-auto rounded-xl ring-1 ring-zinc-200">
              {(agents.donnees?.lignes ?? []).map((a) => (
                <li key={a.id}>
                  <button type="button" className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-zinc-50" onClick={() => setChoisi({ id: a.id, nom: a.nomComplet })}>
                    <span className="font-medium">{a.nomComplet}</span>
                    <span className="ml-2 text-[11px] text-zinc-400">{[a.numeroFiche, a.structureNom ?? a.lieuService].filter(Boolean).join(" · ")}</span>
                  </button>
                </li>
              ))}
              {recherche.length >= 2 && agents.donnees && !agents.donnees.lignes.length && <li className="px-3 py-2 text-[12px] text-zinc-500">Aucun agent trouvé.</li>}
            </ul>
          </>
        )}
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={interim} onChange={(e) => setInterim(e.target.checked)} /> Il n’assure qu’un intérim
        </label>
        {!interim && <PosteLaisseVacant postes={quittes.donnees?.postes}>S’il garde les deux, cochez « Il n’assure qu’un intérim ».</PosteLaisseVacant>}
        <p className="text-[12px] text-zinc-500">
          {interim
            ? "Un intérim garde sa fiche telle quelle : il a son propre poste."
            : propose?.candidats.some((c) => c.agentId === choisi?.id)
              ? "Sa fiche porte déjà cette fonction : elle est gardée telle quelle."
              : `Sa fiche du personnel suit : « ${s.posteResponsable} » dans « Fonction dans la structure », rattachée à « ${s.sigle} ».`}{" "}
          Son compte se crée avec le bouton « Créer le compte » de la ligne de la structure.
        </p>
        {erreur && <Alerte>{erreur}</Alerte>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        {s.responsable && (
          <Bouton variante="danger" onClick={() => enregistrer(null)}>
            Déclarer le poste vacant
          </Bouton>
        )}
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton variante="principal" disabled={!choisi} onClick={() => choisi && enregistrer(choisi.id)}>
          Enregistrer
        </Bouton>
      </div>
    </Modale>
  );
}

function EditionStructure({ s, liste, fermer, apres }: { s: Edition; liste: Structure[]; fermer: () => void; apres: (t: string) => void }) {
  const { refs } = useSession();
  const [f, setF] = useState({
    type: s.type,
    nom: s.nom ?? "",
    sigle: s.sigle ?? "",
    parentId: s.parentId ? String(s.parentId) : "",
    departementId: s.departementId ? String(s.departementId) : "",
    cycle: s.cycle ?? "",
    typeLocalite: s.typeLocalite ?? "",
    localite: s.localite ?? "",
    quartier: s.quartier ?? "",
    adresse: s.adresse ?? "",
    actif: s.actif ?? true,
  });
  const [erreur, setErreur] = useState<string | null>(null);
  const parents = liste.filter((x) => (PARENTS[f.type] ?? []).includes(x.type) && x.id !== s.id && (!f.departementId || !x.departementId || String(x.departementId) === f.departementId));
  const departemental = ["ETABLISSEMENT", "INSPECTION", "DDEPPSA"].includes(f.type);
  return (
    <Modale titre={s.id ? `Modifier ${s.sigle}` : `Ajouter : ${LIBELLES[f.type]}`} ouverte fermer={fermer}>
      <div className="space-y-3">
        {erreur && <Alerte>{erreur}</Alerte>}
        <Champ libelle="Type">
          <Liste
            value={f.type}
            disabled={!!s.id && ["DGRHAS", "DDEPPSA"].includes(s.type)}
            onChange={(e) => setF({ ...f, type: e.target.value, parentId: "" })}
            options={Object.entries(LIBELLES)
              .filter(([k]) => !["DGRHAS", "DDEPPSA"].includes(k) || k === s.type)
              .map(([k, v]) => ({ valeur: k, libelle: v }))}
          />
        </Champ>
        <Champ libelle="Nom complet *">
          <Saisie autoFocus value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder={f.type === "ETABLISSEMENT" ? "Ex. CEG de Madingou" : f.type === "INSPECTION" ? "Ex. Inspection de l’enseignement primaire de Nkayi" : ""} />
        </Champ>
        <Champ libelle="Sigle" aide="Court, il s’affiche dans le circuit (ex. IEP Nkayi). Laissé vide : le nom.">
          <Saisie value={f.sigle} onChange={(e) => setF({ ...f, sigle: e.target.value })} />
        </Champ>
        {departemental && (
          <Champ libelle="Département">
            <Liste value={f.departementId} onChange={(e) => setF({ ...f, departementId: e.target.value })} vide="—" options={refs.departements.map((d) => ({ valeur: d.id, libelle: d.nom }))} />
          </Champ>
        )}
        {["ETABLISSEMENT", "INSPECTION"].includes(f.type) && (
          <Champ libelle="Cycle" aide="Une inspection par cycle (préscolaire, primaire, CEG, lycée) dans chaque département.">
            <Liste value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value })} vide="—" options={Object.entries(CYCLES).map(([k, v]) => ({ valeur: k, libelle: v }))} />
          </Champ>
        )}
        {/* Une inspection a aussi sa localité (son district) : le répertoire des écoles s'en sert */}
        {["ETABLISSEMENT", "INSPECTION"].includes(f.type) && (
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <Champ libelle="Localisation">
              <Liste value={f.typeLocalite} onChange={(e) => setF({ ...f, typeLocalite: e.target.value })} vide="—" options={Object.entries(LOCALITES).map(([k, v]) => ({ valeur: k, libelle: v }))} />
            </Champ>
            <Champ libelle="Nom" aide="District en zone rurale, commune ou arrondissement en ville (pas de village ni de quartier).">
              <Saisie value={f.localite} onChange={(e) => setF({ ...f, localite: e.target.value })} placeholder="Ex. Loudima, Moungali" />
            </Champ>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <Champ libelle="Quartier ou village">
            <Saisie value={f.quartier} onChange={(e) => setF({ ...f, quartier: e.target.value })} placeholder="Ex. Moukondo" />
          </Champ>
          <Champ libelle="Adresse" aide="Rue, numéro, repère : pour la trouver sur place.">
            <Saisie value={f.adresse} onChange={(e) => setF({ ...f, adresse: e.target.value })} placeholder="Ex. 12 rue Mbochi, face au marché" />
          </Champ>
        </div>
        {PARENTS[f.type] && (
          <Champ libelle="Structure supérieure" aide="Le dossier montera ensuite vers elle.">
            <Liste value={f.parentId} onChange={(e) => setF({ ...f, parentId: e.target.value })} vide="— Aucune —" options={parents.map((x) => ({ valeur: x.id, libelle: `${x.sigle} (${LIBELLES[x.type]})` }))} />
          </Champ>
        )}
        {s.id && (
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Structure active (proposée sur le portail)
          </label>
        )}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton
          variante="principal"
          disabled={!f.nom.trim()}
          onClick={async () => {
            const corps = {
              ...f,
              parentId: f.parentId ? Number(f.parentId) : null,
              departementId: f.departementId ? Number(f.departementId) : null,
              cycle: f.cycle || null,
              typeLocalite: f.typeLocalite || null,
              localite: f.localite.trim() || null,
              quartier: f.quartier.trim() || null,
              adresse: f.adresse.trim() || null,
            };
            try {
              if (s.id) await api.put(`/structures/${s.id}`, corps);
              else await api.post("/structures", corps);
              apres(`« ${f.sigle || f.nom} » enregistrée.`);
            } catch (e) {
              setErreur((e as Error).message);
            }
          }}
        >
          Enregistrer
        </Bouton>
      </div>
    </Modale>
  );
}

/**
 * Import des établissements et des inspections (fichier remis par le DG) : chaque école est rangée
 * dans son inspection et son département. Ensuite, on choisit l'école dans une liste au lieu de la taper.
 */
/** Poste vacant dont des fiches de la structure portent déjà la fonction du chef. */
interface Propose {
  structureId: number;
  type: string;
  sigle: string;
  nom: string;
  departementId: number | null;
  poste: string;
  candidats: { agentId: number; nom: string; matricule: string | null; fonction: string }[];
}

/**
 * La fiche du personnel dit déjà qui tient le poste (« Directrice de cabinet » au Cabinet) alors que
 * l'organigramme le dit vacant (utilisateur, 05/12/2026) : une ligne, et la liste pour les nommer,
 * un par un ou les sûrs (une seule fiche) en une fois.
 */
function ResponsablesProposes({ proposes, voir, apres }: { proposes: Propose[]; voir: (id: number) => void; apres: (t: string) => void }) {
  const { refs } = useSession();
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  const surs = proposes.filter((p) => p.candidats.length === 1);
  const dep = (id: number | null) => refs.departements.find((d) => d.id === id)?.nom ?? "";
  const prepares = useMemo(
    () =>
      proposes.map((p) => {
        const texte = texteCherchable([p.sigle, p.nom, p.poste, dep(p.departementId), ...p.candidats.map((c) => `${c.nom} ${c.fonction}`)].join(" "));
        return { item: p, prepare: preparer(texte), texte };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [proposes, refs.departements],
  );
  const trouves = filtrerSouple(q, prepares, 300);
  const nommer = async (structures: number[] | null, n: number) => {
    if (!(await demander(`Nommer ${n} responsable(s) ? Chacun reçoit la fonction du poste sur sa fiche et y est rattaché.`, "Oui, nommer"))) return;
    setEnCours(true);
    setErreur(null);
    try {
      const r = await api.post<{ nommes: number; aChoisir: number }>("/structures/responsables-proposes/nommer", { structures });
      apres(`${r.nommes} responsable(s) nommé(s).${r.aChoisir ? ` ${r.aChoisir} poste(s) ont plusieurs fiches : à choisir un par un.` : ""}`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className="flex w-full cursor-pointer flex-wrap items-center gap-2 rounded-2xl bg-sky-50 px-4 py-3 text-left text-[13px] text-sky-900 ring-1 ring-sky-100 hover:bg-sky-100"
      >
        <UserRound className="size-4 shrink-0" />
        <span>
          <b>{proposes.length} poste(s) vacant(s)</b> ont déjà leur titulaire dans les fiches du personnel (sa fonction y est écrite). Les nommer →
        </span>
      </button>
      {ouvert && (
        <Modale titre="Responsables trouvés dans les fiches" ouverte fermer={() => setOuvert(false)} large>
          <div className="space-y-3 text-[13px]">
            <p className="text-zinc-600">
              La fiche de ces personnes porte la fonction du chef de leur structure, mais l’organigramme dit le poste vacant. Nommez-les : la structure aura son
              responsable, et la fiche gardera sa fonction.
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
              <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher une structure, un nom, un département…" className="w-full pl-9" />
            </div>
            <ul className="max-h-[55vh] divide-y divide-zinc-100 overflow-y-auto rounded-xl ring-1 ring-zinc-200">
              {trouves.map((p) => (
                <li key={p.structureId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate font-medium text-encre">
                      {p.sigle}
                      {p.nom !== p.sigle && <span className="ml-1.5 font-normal text-zinc-500">{p.nom}</span>}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {p.poste}
                      {p.departementId ? ` · ${dep(p.departementId)}` : ""}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1 basis-56 text-[12px]">
                    {p.candidats.map((c) => (
                      <p key={c.agentId} className="truncate">
                        <span className="font-medium">{c.nom}</span> <span className="text-zinc-500">« {c.fonction} »</span>
                      </p>
                    ))}
                  </div>
                  {p.candidats.length === 1 ? (
                    <Bouton disabled={enCours} onClick={() => void nommer([p.structureId], 1)}>
                      Nommer
                    </Bouton>
                  ) : (
                    <Bouton
                      onClick={() => {
                        setOuvert(false);
                        voir(p.structureId);
                      }}
                    >
                      Choisir
                    </Bouton>
                  )}
                </li>
              ))}
              {!trouves.length && <li className="px-3 py-3 text-zinc-500">Rien ne correspond à « {q} ».</li>}
            </ul>
            {erreur && <Alerte>{erreur}</Alerte>}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-[12px] text-zinc-500">
              {surs.length} sans hésitation (une seule fiche) · {proposes.length - surs.length} à choisir
            </span>
            <Bouton onClick={() => setOuvert(false)}>Fermer</Bouton>
            {surs.length > 0 && (
              <Bouton variante="principal" disabled={enCours} onClick={() => void nommer(null, surs.length)}>
                {surs.length === 1 ? "Nommer sans hésitation" : `Nommer les ${surs.length} sans hésitation`}
              </Bouton>
            )}
          </div>
          {confirmation}
        </Modale>
      )}
    </>
  );
}

interface GroupeACompleter {
  code: string;
  libelle: string;
  aide: string;
  total: number;
  structures: { id: number; sigle: string; type: string; departement: string | null; superieure: string | null }[];
}

/**
 * Structures à compléter (DG, 26/10/2026) : le système prévient au lieu de laisser chercher. Une ligne
 * par problème (sans cycle, sans inspection, sans structure supérieure…) ; « Compléter » ouvre la fiche.
 */
function StructuresACompleter({ completer }: { completer: (id: number) => void }) {
  const groupes = useApi<GroupeACompleter[]>("/structures/a-completer");
  // Venu du tableau de bord (« ?completer=1 ») : la liste s'ouvre tout de suite
  const demande = useSearchParams().has("completer");
  const [choix, setOuvert] = useState<boolean | null>(null);
  const ouvert = choix ?? demande;
  const [groupe, setGroupe] = useState<string | null>(null);
  const [voirTout, setVoirTout] = useState(false);
  const l = groupes.donnees ?? [];
  const total = l.reduce((n, g) => n + g.total, 0);
  if (!total) return null;
  const choisi = l.find((g) => g.code === groupe) ?? l[0];
  return (
    <section className="rounded-3xl border border-or-400/60 bg-or-100/60 p-5">
      <button type="button" onClick={() => setOuvert(!ouvert)} className="flex w-full cursor-pointer items-center gap-3 text-left">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-or-400 text-zinc-900">
          <TriangleAlert className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-encre">{total.toLocaleString("fr-FR")} structure(s) à compléter</span>
          <span className="block text-[12.5px] text-zinc-600">{l.map((g) => `${g.total.toLocaleString("fr-FR")} ${g.libelle.toLowerCase()}`).join(" · ")}</span>
        </span>
        <span className="text-[13px] font-medium text-or-700">{ouvert ? "Masquer" : "Voir et compléter"}</span>
      </button>
      {ouvert && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {l.map((g) => (
              <button
                key={g.code}
                type="button"
                onClick={() => {
                  setGroupe(g.code);
                  setVoirTout(false);
                }}
                className={cx(
                  "cursor-pointer rounded-full px-3 py-1 text-[12.5px] font-medium ring-1",
                  choisi?.code === g.code ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white text-zinc-700 ring-zinc-200 hover:ring-or-400",
                )}
              >
                {g.libelle} <span className="tabular-nums opacity-70">({g.total})</span>
              </button>
            ))}
          </div>
          {choisi && (
            <div className="rounded-2xl bg-white p-4">
              <p className="mb-3 text-[12.5px] text-zinc-600">{choisi.aide}</p>
              <ul className="divide-y divide-zinc-100">
                {(voirTout ? choisi.structures : choisi.structures.slice(0, 15)).map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[13px]">
                    <strong className="min-w-0 flex-1 truncate">{s.sigle}</strong>
                    <span className="text-[12px] text-zinc-500">{LIBELLES[s.type] ?? s.type}</span>
                    <span className="w-32 truncate text-[12px] text-zinc-500">{s.departement ?? "sans département"}</span>
                    <span className="w-40 truncate text-[12px] text-zinc-500">{s.superieure ? `sous ${s.superieure}` : "sans supérieure"}</span>
                    <Bouton variante="discret" onClick={() => completer(s.id)}>
                      <PencilLine /> Compléter
                    </Bouton>
                  </li>
                ))}
              </ul>
              {choisi.structures.length > 15 && !voirTout && (
                <button type="button" onClick={() => setVoirTout(true)} className="mt-2 text-[12.5px] font-medium text-marque-700 hover:underline">
                  Voir les {choisi.structures.length} {choisi.total > choisi.structures.length ? `premières (sur ${choisi.total})` : ""}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

interface RapportPrefixes {
  essai: boolean;
  changees: { id: number; departement: string | null; cycle: string; avant: string; apres: string; nomAvant: string; nomApres: string }[];
  aVerifier: { id: number; departement: string | null; cycle: string; sigle: string; raison: string }[];
  deja: number;
  enAttente: { alphabetisation: number; sansCycle: number };
}
const PREFIXES: [string, string][] = [
  ["IEPA", "inspections du primaire (enseignement primaire et alphabétisation)"],
  ["ICEG", "inspections des collèges"],
  ["ILZ", "inspections des lycées, par zone"],
  ["IP", "inspections du préscolaire"],
];

/**
 * Préfixe du cycle devant le nom de chaque inspection (DG, 26/10/2026) : essai d'abord (la liste
 * « avant → après »), puis correction. Ni le rattachement ni le personnel ne changent.
 */
function PrefixesInspections({ apres }: { apres: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [rapport, setRapport] = useState<RapportPrefixes | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();

  async function lancer(essai: boolean) {
    setErreur(null);
    if (!essai && !(await demander(`Renommer ${rapport?.changees.length ?? 0} inspection(s) avec le préfixe de leur cycle ?`, "Oui, renommer"))) return;
    setEnvoi(true);
    try {
      const r = await api.post<RapportPrefixes>(`/structures/inspections/prefixes?essai=${essai ? 1 : 0}`, {});
      if (essai) setRapport(r);
      else {
        setRapport(null);
        setFait(`${r.changees.length} inspection(s) renommée(s).`);
        apres();
      }
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  if (!ouvert)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Bouton onClick={() => setOuvert(true)}>
          <PencilLine /> Préfixes des inspections (IEPA, ICEG, ILZ, IP)
        </Bouton>
        {fait && <span className="text-[12px] text-marque-700">{fait}</span>}
      </div>
    );
  return (
    <Carte titre="Préfixes des inspections" actions={<Bouton variante="discret" onClick={() => setOuvert(false)}>Fermer</Bouton>}>
      {confirmation}
      <div className="-mt-2 mb-3 space-y-2 text-[12px] text-zinc-600">
        <p>Le préfixe de son cycle se met devant le nom de chaque inspection, dans tous les départements :</p>
        <ul className="flex flex-wrap gap-2">
          {PREFIXES.map(([p, l]) => (
            <li key={p} className="rounded-full bg-zinc-100 px-2.5 py-0.5">
              <strong className="text-encre">{p}</strong> : {l}
            </li>
          ))}
        </ul>
        <p>
          Exemples : « Boko-Songho 10 » devient « IEPA Boko-Songho 10 », « IDP NKENI-ALIMA » devient « IP NKENI-ALIMA ». Le rattachement, le personnel et les écoles ne
          changent pas, et un agent dont la fiche porte l’ancien nom reste reconnu. <strong>Faites l’essai d’abord</strong> : rien n’est enregistré.
        </p>
      </div>
      <Bouton variante="principal" chargement={envoi && !rapport} disabled={envoi} onClick={() => lancer(true)}>
        Faire l’essai
      </Bouton>
      {erreur && (
        <div className="mt-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {rapport && (
        <div className="mt-4 space-y-3 text-[13px]">
          <div className="rounded-2xl bg-zinc-50 p-4">
            <strong>{rapport.changees.length}</strong> inspection(s) à renommer · {rapport.deja} déjà correcte(s)
            {!!rapport.aVerifier.length && (
              <>
                {" "}
                · <strong className="text-or-700">{rapport.aVerifier.length} à vérifier</strong> (laissées telles quelles)
              </>
            )}
            {(rapport.enAttente.alphabetisation > 0 || rapport.enAttente.sansCycle > 0) && (
              <div className="mt-1 text-[12px] text-zinc-500">
                Non traitées : {rapport.enAttente.alphabetisation} inspection(s) d’alphabétisation et {rapport.enAttente.sansCycle} sans cycle. Fondez-les dans leur IEPA
                avec « Inspections à fondre ».
              </div>
            )}
          </div>
          {!!rapport.aVerifier.length && (
            <Alerte ton="jaune">
              <strong>À vérifier</strong> : leur nom porte le préfixe d’un autre cycle. Corrigez le cycle ou le nom avec « Modifier ».
              <ul className="mt-1 list-disc pl-5">
                {rapport.aVerifier.map((x) => (
                  <li key={x.id}>
                    {x.sigle} ({CYCLES[x.cycle] ?? x.cycle}
                    {x.departement ? `, ${x.departement}` : ""}) : {x.raison}
                  </li>
                ))}
              </ul>
            </Alerte>
          )}
          {!!rapport.changees.length && (
            <>
              <div className="max-h-96 overflow-y-auto rounded-2xl ring-1 ring-zinc-200">
                <table className="w-full text-[12px]">
                  <thead className="sticky top-0 bg-white text-left text-zinc-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Département</th>
                      <th className="px-3 py-2 font-medium">Cycle</th>
                      <th className="px-3 py-2 font-medium">Avant</th>
                      <th className="px-3 py-2 font-medium">Après</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rapport.changees.map((x) => (
                      <tr key={x.id} className="border-t border-zinc-100">
                        <td className="px-3 py-1.5">{x.departement ?? "—"}</td>
                        <td className="px-3 py-1.5">{CYCLES[x.cycle] ?? x.cycle}</td>
                        {/* Même sigle : seul le nom complet est corrigé */}
                        <td className="px-3 py-1.5 text-zinc-500">{x.avant === x.apres ? x.nomAvant : x.avant}</td>
                        <td className="px-3 py-1.5 font-semibold text-marque-700">{x.avant === x.apres ? x.nomApres : x.apres}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <Bouton variante="principal" chargement={envoi} disabled={envoi} onClick={() => lancer(false)}>
                  Renommer ces {rapport.changees.length} inspection(s)
                </Bouton>
                <Bouton variante="discret" onClick={() => setRapport(null)}>
                  Annuler
                </Bouton>
              </div>
            </>
          )}
        </div>
      )}
    </Carte>
  );
}

interface InspectionFusion {
  id: number;
  sigle: string;
  nom: string;
  cycle: string | null;
  ecoles: number;
  agents: number;
  comptes: number;
}
interface AFondre extends InspectionFusion {
  departement: string | null;
  cycleVise: string;
  proposee: number | null;
  candidates: (InspectionFusion & { ressemblance: "MEME_NOM" | "PROCHE" | null })[];
}
interface RapportFusion {
  essai: boolean;
  de: { id: number; sigle: string };
  dans: { id: number; sigle: string };
  deplaces: { table: string; libelle: string; n: number }[];
}

/**
 * Inspections sans cycle et de l'alphabétisation (DG, 04/12/2026) : « Abala doit se fondre avec
 * IEPA Abala, parce que c'est forcément la même chose ». Fondre déplace tout (écoles, agents,
 * comptes, demandes) dans l'autre inspection et supprime le doublon ; sans jumelle, elle devient
 * l'IEPA de son nom.
 */
function InspectionsAFondre({ apres }: { apres: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const liste = useApi<AFondre[]>(ouvert ? "/structures/inspections/a-fondre" : null);
  const [choix, setChoix] = useState<Record<number, number>>({});
  const [envoi, setEnvoi] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  const lignes = useMemo(
    () => [...(liste.donnees ?? [])].sort((a, b) => Number(!!b.proposee) - Number(!!a.proposee) || (a.departement ?? "").localeCompare(b.departement ?? "", "fr")),
    [liste.donnees],
  );
  const chiffres = (x: InspectionFusion) => `${x.ecoles} école(s), ${x.agents} agent(s)${x.comptes ? `, ${x.comptes} compte(s)` : ""}`;

  async function fondre(a: AFondre) {
    const dansId = choix[a.id] ?? a.proposee;
    const dans = a.candidates.find((c) => c.id === dansId);
    if (!dans) return;
    setErreur(null);
    setFait(null);
    setEnvoi(a.id);
    try {
      const essai = await api.post<RapportFusion>(`/structures/${a.id}/fondre`, { dansId, essai: true });
      const quoi = essai.deplaces.length ? essai.deplaces.map((d) => `${d.n} ${d.libelle}`).join(", ") : "rien à déplacer";
      if (!(await demander(`Fondre ${a.sigle} dans ${dans.sigle} ? Passent dans ${dans.sigle} : ${quoi}. Puis ${a.sigle} est supprimée (son nom reste reconnu).`, "Oui, fondre"))) return;
      await api.post<RapportFusion>(`/structures/${a.id}/fondre`, { dansId, essai: false });
      setFait(`${a.sigle} est fondue dans ${dans.sigle} (${quoi}).`);
      liste.recharger();
      apres();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(null);
    }
  }

  async function enIepa(a: AFondre) {
    setErreur(null);
    setFait(null);
    if (!(await demander(`${a.sigle} n’a pas de jumelle : en faire une inspection du primaire (IEPA) ?`, "Oui, en faire une IEPA"))) return;
    setEnvoi(a.id);
    try {
      const r = await api.post<{ sigle: string }>(`/structures/${a.id}/en-iepa`, {});
      setFait(`${a.sigle} devient ${r.sigle}.`);
      liste.recharger();
      apres();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(null);
    }
  }

  if (!ouvert)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Bouton onClick={() => setOuvert(true)}>
          <GitMerge /> Inspections à fondre (sans cycle, alphabétisation)
        </Bouton>
        {fait && <span className="text-[12px] text-marque-700">{fait}</span>}
      </div>
    );
  return (
    <Carte titre="Inspections à fondre" actions={<Bouton variante="discret" onClick={() => setOuvert(false)}>Fermer</Bouton>}>
      {confirmation}
      <p className="-mt-2 mb-3 text-[12px] text-zinc-600">
        Une inspection sans cycle ou de l’alphabétisation est la même que l’inspection du même nom (« Abala » = « IEPA Abala », DG, 04/12/2026).{" "}
        <strong>Fondre</strong> fait passer ses écoles, ses agents, ses comptes et ses demandes dans l’autre, puis la supprime ; son nom reste reconnu. Sans
        jumelle : <strong>En faire une IEPA</strong>.
      </p>
      {erreur && (
        <div className="mb-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {fait && (
        <div className="mb-3">
          <Alerte ton="vert">{fait}</Alerte>
        </div>
      )}
      {liste.erreur && <Alerte>{liste.erreur}</Alerte>}
      {!liste.donnees && !liste.erreur && <Chargement />}
      {liste.donnees && !lignes.length && <p className="text-[13px] text-zinc-500">Plus aucune inspection sans cycle ni d’alphabétisation.</p>}
      {!!lignes.length && (
        <div className="max-h-[32rem] overflow-y-auto rounded-2xl ring-1 ring-zinc-200">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 z-10 bg-white text-left text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">Département</th>
                <th className="px-3 py-2 font-medium">Inspection</th>
                <th className="px-3 py-2 font-medium">Fondre dans</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((a) => {
                const dansId = choix[a.id] ?? a.proposee;
                const jumelle = a.candidates.some((c) => c.ressemblance === "MEME_NOM");
                return (
                  <tr key={a.id} className="border-t border-zinc-100 align-top">
                    <td className="px-3 py-2">{a.departement ?? "—"}</td>
                    <td className="min-w-40 px-3 py-2">
                      <div className="font-semibold text-encre">{a.sigle}</div>
                      <div className="text-zinc-500">
                        {a.cycle ? (CYCLES[a.cycle] ?? a.cycle) : "Sans cycle"} · {chiffres(a)}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <Liste
                        className="w-full max-w-sm"
                        aria-label={`Inspection où fondre ${a.sigle}`}
                        value={dansId ?? ""}
                        onChange={(e) => setChoix((c) => ({ ...c, [a.id]: Number(e.target.value) }))}
                        vide={a.candidates.length ? "Choisir l’inspection…" : "Aucune inspection dans ce département"}
                        options={a.candidates.map((c) => ({
                          valeur: c.id,
                          libelle: `${c.sigle}${c.ressemblance === "MEME_NOM" ? " (même nom)" : c.ressemblance === "PROCHE" ? " (nom proche)" : ""} · ${c.ecoles} école(s)`,
                        }))}
                      />
                      {a.proposee === null && a.candidates.length > 0 && (
                        <div className="mt-1 text-[11px] text-or-700">{jumelle ? "Plusieurs inspections portent ce nom : choisissez." : "Aucune inspection du même nom : choisissez-la, ou faites-en une IEPA."}</div>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Bouton variante="principal" chargement={envoi === a.id} disabled={envoi !== null || !dansId} onClick={() => fondre(a)}>
                          Fondre
                        </Bouton>
                        {!jumelle && (
                          <Bouton disabled={envoi !== null} onClick={() => enIepa(a)}>
                            En faire une IEPA
                          </Bouton>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Carte>
  );
}

function ImportEtablissements({ apres }: { apres: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [rapport, setRapport] = useState<RapportImport | null>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);

  async function envoyer(f: File, essai: boolean) {
    setErreur(null);
    setEnvoi(true);
    try {
      const fd = new FormData();
      fd.append("fichier", f);
      const r = await api.post<RapportImport>(`/structures/import?essai=${essai ? 1 : 0}`, fd);
      if (essai) {
        setRapport(r);
        setFichier(f);
      } else {
        setRapport(null);
        setFichier(null);
        setFait(`${r.inspections.creees} inspection(s) et ${r.etablissements.crees} établissement(s) ajoutés, ${r.etablissements.misAJour} mis à jour.`);
        apres();
      }
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  if (!ouvert)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Bouton variante="principal" onClick={() => setOuvert(true)}>
          <Download /> Importer les établissements et inspections (Excel)
        </Bouton>
        {fait && <span className="text-[12px] text-marque-700">{fait}</span>}
      </div>
    );
  return (
    <Carte titre="Importer les établissements et les inspections" actions={<Bouton variante="discret" onClick={() => setOuvert(false)}>Fermer</Bouton>}>
      <p className="-mt-2 mb-3 text-[12px] text-zinc-500">
        Une ligne par école : département, inspection, cycle, établissement, type de localité et localité. Les inspections manquantes sont créées sous la DDEPPSA du département ; une école déjà connue n’est pas créée deux
        fois (son cycle, sa localisation et son inspection sont mis à jour).{" "}
        <button type="button" className="font-medium text-marque-700 hover:underline" onClick={() => api.telecharger("/structures/modele", "Etablissements et inspections.xlsx")}>
          Télécharger le modèle
        </button>
      </p>
      <ZoneFichier accept=".xlsx" envoi={envoi} envoyer={(f) => envoyer(f, true)} libelleBouton="Vérifier le fichier" />
      {erreur && (
        <div className="mt-3">
          <Alerte>{erreur}</Alerte>
        </div>
      )}
      {rapport && (
        <div className="mt-4 space-y-2 rounded-2xl bg-zinc-50 p-4 text-[13px]">
          <div>
            {rapport.lues} ligne(s) lue(s) : <strong>{rapport.inspections.creees}</strong> inspection(s) à créer ({rapport.inspections.existantes} déjà connue(s)), <strong>{rapport.etablissements.crees}</strong> établissement(s)
            à créer, {rapport.etablissements.misAJour} à mettre à jour, {rapport.etablissements.inchanges} inchangé(s).
          </div>
          {!!rapport.inspections.exemples.length && <div className="text-[12px] text-zinc-600">Inspections : {rapport.inspections.exemples.join(" · ")}</div>}
          {!!rapport.etablissements.exemples.length && <div className="text-[12px] text-zinc-600">Établissements : {rapport.etablissements.exemples.join(" · ")}</div>}
          {rapport.sansInspection > 0 && <div className="text-[12px] text-or-700">{rapport.sansInspection} école(s) sans inspection : rattachées directement à la DDEPPSA (à compléter).</div>}
          {rapport.sansCycle > 0 && <div className="text-[12px] text-or-700">{rapport.sansCycle} ligne(s) sans cycle reconnu.</div>}
          {rapport.ignorees.map((x) => (
            <div key={x.raison} className="text-[12px] text-rouge-600">
              {x.n} ligne(s) ignorée(s) : {x.raison} ({x.exemples.join(" · ")})
            </div>
          ))}
          <Bouton variante="principal" disabled={!fichier || envoi} onClick={() => fichier && envoyer(fichier, false)}>
            Enregistrer dans l’organigramme
          </Bouton>
        </div>
      )}
    </Carte>
  );
}


/**
 * Une ligne du tableau de bord (« Directions générales », « Ministère »…), sur sa propre page
 * (DG, 05/12/2026) : seulement ces structures, repliées ; un clic sur la flèche montre ce qui leur
 * est rattaché (repliés aussi). Comptées comme le tableau de bord les compte.
 */
function StructuresDUneLigne({ cle }: { cle: string }) {
  const { profil, refs } = useSession();
  const structures = useApi<Structure[]>("/structures");
  const [ouvertes, setOuvertes] = useState<Set<number>>(new Set());
  const categorie = CATEGORIES_STRUCTURES[cle];
  const { parId, parParent } = useMemo(() => {
    const l = structures.donnees ?? [];
    const pp = new Map<number, Structure[]>();
    for (const s of l) if (s.parentId && s.actif) pp.set(s.parentId, [...(pp.get(s.parentId) ?? []), s]);
    return { parId: new Map(l.map((s) => [s.id, s])), parParent: pp };
  }, [structures.donnees]);
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé à la DGRHAS.</Alerte>;
  const lignes = (structures.donnees ?? []).filter((s) => s.actif && categorieStructure(s, (id) => parId.get(id)?.type) === cle);
  // Une structure dont la supérieure est aussi dans la ligne (ce qui est rattaché au Cabinet) se voit dans celle-ci
  const ids = new Set(lignes.map((s) => s.id));
  const racines = lignes.filter((s) => !s.parentId || !ids.has(s.parentId));
  const basculer = (id: number) =>
    setOuvertes((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const nomDep = (id: number | null) => refs.departements.find((d) => d.id === id)?.nom;
  // Services centraux et bureaux : rangés sous leur supérieure, avec son chemin (« IGEPSA › IPA »),
  // pour retrouver ceux de chaque direction ou de l'inspection générale (DG, 14/12/2026)
  const parSuperieure =
    cle === "SERVICES" || cle === "BUREAUX"
      ? (() => {
          const groupes = new Map<string, { cle: string; chemin: string; nom: string; structures: Structure[] }>();
          for (const s of racines) {
            const sup = s.parentId ? parId.get(s.parentId) : undefined;
            const chemin: string[] = [];
            for (let x = sup; x && chemin.length < 4; x = x.parentId ? parId.get(x.parentId) : undefined) if (x.type !== "MINISTERE") chemin.unshift(x.sigle);
            const k = sup ? String(sup.id) : "aucune";
            const g = groupes.get(k) ?? { cle: k, chemin: chemin.join(" › ") || "Sans supérieure", nom: sup?.nom ?? "à rattacher dans l’organigramme", structures: [] };
            g.structures.push(s);
            groupes.set(k, g);
          }
          return [...groupes.values()].sort((a, b) => a.chemin.localeCompare(b.chemin, "fr"));
        })()
      : null;

  const branche = (s: Structure, profondeur: number): React.ReactNode => {
    const sous = parParent.get(s.id) ?? [];
    const ouvert = ouvertes.has(s.id);
    const t = typeStructure(s.type);
    const Icone = t.icone;
    return (
      <li key={s.id}>
        <div className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 shadow-doux">
          <button
            type="button"
            onClick={() => sous.length && basculer(s.id)}
            disabled={!sous.length}
            aria-label={ouvert ? "Replier" : "Déplier"}
            title={sous.length ? (ouvert ? "Replier" : `Voir ce qui lui est rattaché : ${sous.length}`) : undefined}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-encre disabled:cursor-default disabled:opacity-0"
          >
            {ouvert ? <ChevronDown className="size-5" /> : <ChevronRight className="size-5" />}
          </button>
          <span className={cx("flex size-9 shrink-0 items-center justify-center rounded-xl", t.pastille)}>
            <Icone className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <strong className="text-[14px]">{s.sigle}</strong>
              {s.nom !== s.sigle && <span className="min-w-0 text-[12px] text-zinc-500">{s.nom}</span>}
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-zinc-500">
              <span>{t.libelle}</span>
              {profondeur === 0 && nomDep(s.departementId) && <span>{nomDep(s.departementId)}</span>}
              <span>
                {s.posteResponsable} :{" "}
                {s.responsable ? (
                  <Link href={`/personnel/agents/${s.responsable.id}`} className="font-medium text-encre hover:underline">
                    {s.responsable.nom}
                    {s.responsableInterim ? " (intérim)" : ""}
                  </Link>
                ) : (
                  <span className="text-or-700">
                    poste vacant
                    <PourquoiVacant depart={s.depart} />
                  </span>
                )}
              </span>
              {sous.length > 0 && <span>{sous.length} rattachée(s)</span>}
            </div>
          </div>
          <Link href={`/administration/organigramme?structure=${s.id}`} className="shrink-0 text-[12px] font-medium text-marque-700 hover:underline">
            Dans l’organigramme
          </Link>
        </div>
        {ouvert && <ul className="mt-2 ml-7 space-y-2 border-l-2 border-zinc-200 pl-5">{sous.map((x) => branche(x, profondeur + 1))}</ul>}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <Link href="/" className="inline-flex items-center gap-1 text-xs font-medium text-marque-700 hover:underline">
          <ArrowLeft className="size-3.5" /> Tableau de bord
        </Link>
      </div>
      <EnTete
        titre={structures.donnees ? `${categorie.libelle} (${lignes.length})` : categorie.libelle}
        sousTitre="Seulement les structures de cette ligne du tableau de bord. La flèche montre ce qui est rattaché à chacune."
        actions={
          <Link href="/administration/organigramme">
            <Bouton>Tout l’organigramme</Bouton>
          </Link>
        }
      />
      {structures.erreur && <Alerte>{structures.erreur}</Alerte>}
      {!structures.donnees && !structures.erreur && <Chargement />}
      {structures.donnees && !lignes.length && (
        <Carte>
          <p className="text-[13px] text-zinc-500">Aucune structure de ce type dans l’organigramme.</p>
        </Carte>
      )}
      {racines.length > 0 && !parSuperieure && <ul className="space-y-2">{racines.map((s) => branche(s, 0))}</ul>}
      {parSuperieure?.map((g) => (
        <section key={g.cle} className="space-y-2">
          <h2 className="flex flex-wrap items-baseline gap-x-2 px-1 pt-2 text-[13px] font-semibold text-encre">
            {g.chemin}
            <span className="text-[12px] font-normal text-zinc-500">
              {g.nom} · {g.structures.length}
            </span>
          </h2>
          <ul className="space-y-2">{g.structures.map((s) => branche(s, 0))}</ul>
        </section>
      ))}
    </div>
  );
}
