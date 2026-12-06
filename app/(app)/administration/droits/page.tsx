"use client";

import { Eye, EyeOff, KeyRound, LayoutList, Pencil, Plus, RotateCcw, Search, Trash2, Undo2, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { filtrerSouple, ListeCherchable, type ElementCherchable } from "@/components/liste-cherchable";
import { useSession } from "@/components/session";
import { Aide, Alerte, Annonce, Bouton, Carte, Chargement, EnTete, Liste, Saisie, Segments, cx } from "@/components/ui";
import { api, useApi, type NiveauDroit, type Profil, type Role } from "@/lib/api";
import { ApercuMenu, droitsDuRole, PostesDgrhas } from "@/components/droits/postes";
import { ESPACES, PAGES_DESACTIVEES } from "@/lib/espaces";
import { peut, ROLES } from "@/lib/libelles";
import { preparer } from "@/lib/recherche-souple";

interface ConfigDroits {
  /** Rôles du système et rôles créés (« PERSO_… »). */
  roles: Record<string, Record<string, NiveauDroit>>;
  utilisateurs: Record<string, Record<string, NiveauDroit>>;
  /** Rôles créés par le DG : un nom et un rôle de départ (ses boutons, ses actions). */
  rolesPerso: Record<string, { libelle: string; base: Role; vide?: boolean }>;
  /** Rôle créé donné à chaque compte (id du compte → code du rôle). */
  attributions: Record<string, string>;
  /** Administrateurs à qui le compte de départ ou le DG a confié le réglage des droits. */
  gestionnaires: string[];
  rubriques: string[];
  nonOuvrables: string[];
  rolesLibres: Role[];
  /** Ce compte règle les droits (compte de départ, DG, ou administrateur chargé des droits). */
  peutModifier?: boolean;
  /** Ce compte confie ou retire ce réglage (compte de départ et DG). */
  peutConfier?: boolean;
}
type Reglages = Pick<ConfigDroits, "roles" | "utilisateurs" | "rolesPerso" | "attributions" | "gestionnaires">;

/** Rôles qui ne servent pas de départ à un rôle créé (ils voient tout, ou ce sont des écoles). */
const BASES_INTERDITES: Role[] = ["ADMIN", "INFORMATIQUE", "DG", "STRUCTURE", "VISITEUR"];
/** Recherche sans accents ni majuscules (« Ngoma » trouve « NGOMA »). */
const simple = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** « Secrétariat DRSC » → « PERSO_SECRETARIAT_DRSC » (unique). */
function codeDe(libelle: string, pris: string[]) {
  const base = `PERSO_${simple(libelle).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "ROLE"}`;
  let code = base;
  for (let i = 2; pris.includes(code); i++) code = `${base}_${i}`;
  return code;
}
interface Compte {
  id: string;
  nom: string;
  email: string;
  role: Role;
  actif: boolean;
}

/** Ce que l'on choisit pour une rubrique ; « vide » : pas de réglage (on suit l'origine ou le rôle). */
type Choix = NiveauDroit | "";

const CHOIX: { v: NiveauDroit; libelle: string; icone: typeof Eye; ton: string }[] = [
  { v: "MASQUE", libelle: "Masquée", icone: EyeOff, ton: "border-rouge-600 bg-rouge-100 text-rouge-600" },
  { v: "LECTURE", libelle: "Lecture seule", icone: Eye, ton: "border-sky-600 bg-sky-50 text-sky-700" },
  { v: "MODIFICATION", libelle: "Ouverte", icone: Pencil, ton: "border-marque-600 bg-marque-50 text-marque-700" },
];
const LIBELLE: Record<NiveauDroit, string> = { MASQUE: "masquée", LECTURE: "lecture seule", MODIFICATION: "ouverte" };
const ORIGINES_STRUCTURE = ["personnel", "demandes", "structures"];
/** Bouton-lien (raccourcis vers les comptes). */
const LIEN = "inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 py-2 text-[13px] font-medium text-encre hover:border-marque-300 [&>svg]:size-4";
/** « ?personne=<id> » : la page s'ouvre sur cette personne (lien depuis Utilisateurs). */
const personneDemandee = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("personne"));
/**
 * « ?poste=<structure> » ou « ?role=<code> » (lien « Voir ses rubriques » des attributions, dans
 * l'organigramme) : la page s'ouvre déjà sur ce poste ou ce rôle (05/12/2026).
 */
const demande = (cle: "poste" | "role") => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(cle));

/** « MOUKOKO Jean Pierre » → « MJ » */
const initiales = (nom: string) =>
  nom
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join("");
/** Ce que permet une rubrique (bulle « ? ») : son explication du menu, sinon celle de son domaine. */
const explicationDe = (r: { href: string; explication?: string }, e: { description?: string }) =>
  r.href === "/"
    ? "La page d’accueil : les chiffres clés (agents, établissements, structures) et les raccourcis vers chaque rubrique."
    : (r.explication ?? e.description ?? "Rubrique du menu.");

/** Ce qu'une personne a vraiment sur une rubrique, et d'où ça vient. */
type Acces = { niveau: "MODIFICATION" | "LECTURE" | "AUCUN"; source: "origine" | "role" | "personne" };
const ACCES: Record<Acces["niveau"], { libelle: string; ton: string; bord: string }> = {
  MODIFICATION: { libelle: "La voit et y travaille", ton: "bg-marque-100 text-marque-700", bord: "border-l-marque-600 bg-marque-50/40" },
  LECTURE: { libelle: "La voit, lecture seule", ton: "bg-sky-100 text-sky-700", bord: "border-l-sky-500 bg-sky-50/40" },
  AUCUN: { libelle: "Ne la voit pas", ton: "bg-rouge-100 text-rouge-600", bord: "border-l-rouge-200" },
};
/** Le niveau d'accès vu comme le choix qui le donne. */
const VERS: Record<Acces["niveau"], NiveauDroit> = { AUCUN: "MASQUE", LECTURE: "LECTURE", MODIFICATION: "MODIFICATION" };

/**
 * Administration › Droits par rubrique (réunion DG du 26/10/2026) : qui voit quoi, qui fait quoi.
 * Pour un rôle, ou pour une personne, chaque rubrique du menu peut être masquée, en lecture seule,
 * ou ouverte (même si le rôle ne l'a pas d'origine). Le serveur applique les mêmes règles.
 */
export default function Droits() {
  const { profil } = useSession();
  const config = useApi<ConfigDroits>(peut.parametrer(profil.role) ? "/droits" : null);
  const comptes = useApi<Compte[]>(peut.parametrer(profil.role) ? "/utilisateurs" : null);
  const [mode, setMode] = useState<"role" | "personne" | "postes">(() => (personneDemandee() ? "personne" : demande("role") && !demande("poste") ? "role" : "postes"));
  // « Voir ce que voit » : le menu du rôle ou de la personne choisis, calculé comme pour eux
  const [apercu, setApercu] = useState(false);
  // Rôle du système, ou code d'un rôle créé (« PERSO_… »)
  const [role, setRole] = useState<string>(() => demande("role") ?? "AGENT");
  // Poste de la DGRHAS demandé par le lien (id de sa structure)
  const [posteDemande, setPosteDemande] = useState(() => Number(demande("poste")) || null);
  const [nouveauRole, setNouveauRole] = useState<{ libelle: string; base: Role; vide: boolean } | null>(null);
  const [personne, setPersonne] = useState(() => personneDemandee() ?? "");
  const [q, setQ] = useState("");
  // « Ajouter une personne à ce rôle » : la recherche s'ouvre au clic
  const [ajout, setAjout] = useState(false);
  // Changements pas encore enregistrés (vide : le réglage enregistré)
  const [modifs, setModifs] = useState<Reglages | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);

  const enregistre = useMemo(
    () =>
      config.donnees
        ? {
            roles: config.donnees.roles,
            utilisateurs: config.donnees.utilisateurs,
            rolesPerso: config.donnees.rolesPerso ?? {},
            attributions: config.donnees.attributions ?? {},
            gestionnaires: config.donnees.gestionnaires ?? [],
          }
        : null,
    [config.donnees],
  );
  const brouillon = modifs ?? enregistre;
  const setBrouillon = (f: (b: Reglages | null) => Reglages | null) => setModifs((m) => f(m ?? enregistre));
  const modifie = !!brouillon && !!enregistre && JSON.stringify(brouillon) !== JSON.stringify(enregistre);
  useEffect(() => {
    if (!modifie) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [modifie]);

  if (!peut.parametrer(profil.role)) return <Alerte>Réservé à l’administrateur et au DG.</Alerte>;
  if (config.erreur) return <Alerte>{config.erreur}</Alerte>;
  if (!config.donnees || !brouillon) return <Chargement />;
  const c = config.donnees;
  // (04/12/2026) Le compte de départ, le DG, et les administrateurs à qui ils l'ont confié règlent les
  // droits ; les autres les consultent (le serveur refuse tout enregistrement)
  const lecture = !c.peutModifier;

  const rolesReglables = (Object.keys(ROLES) as Role[]).filter((r) => !c.rolesLibres.includes(r));
  const persos = brouillon.rolesPerso;
  const nomRole = (r: string) => persos[r]?.libelle ?? ROLES[r as Role] ?? r;
  // Tous les comptes sont cherchables ; ceux qui voient déjà tout (DG, administrateur) ne se règlent pas
  const tousComptes = comptes.donnees ?? [];
  const libre = (u: Compte) => c.rolesLibres.includes(u.role);
  const compte = tousComptes.find((u) => u.id === personne && !libre(u)) ?? null;
  const persoDuCompte = compte ? brouillon.attributions[compte.id] : undefined;
  // Rôle du système qui donne les droits d'origine : le rôle de départ pour un rôle créé
  const roleCible: Role | null = mode === "role" ? (persos[role]?.base ?? (role as Role)) : compte ? (persoDuCompte ? persos[persoDuCompte]?.base : compte.role) ?? compte.role : null;
  const reglages = mode === "role" ? (brouillon.roles[role] ?? {}) : compte ? (brouillon.utilisateurs[compte.id] ?? {}) : {};
  // Ce qui vient du rôle : son rôle du système, puis son rôle créé par-dessus
  // Compte vide : rien d'origine, rien de son rôle de départ ; seulement ce qu'on lui ouvre
  const videCible = mode === "role" ? !!persos[role]?.vide : !!(persoDuCompte && persos[persoDuCompte]?.vide);
  const reglagesRole =
    mode === "role"
      ? persos[role] && !videCible
        ? (brouillon.roles[persos[role].base] ?? {})
        : {}
      : roleCible
        ? { ...(videCible ? {} : (brouillon.roles[roleCible] ?? {})), ...(persoDuCompte ? (brouillon.roles[persoDuCompte] ?? {}) : {}) }
        : {};
  const membres = (code: string) => tousComptes.filter((u) => brouillon.attributions[u.id] === code);
  /** Comptes actifs d'un rôle : ceux du rôle du système sans rôle créé, ou ceux du rôle créé. */
  const nbComptesRole = (code: string) =>
    persos[code] ? membres(code).filter((u) => u.actif).length : tousComptes.filter((u) => u.actif && u.role === code && !brouillon.attributions[u.id]).length;
  const elementsRoles: ElementCherchable[] = [
    ...rolesReglables.map((k) => ({ cle: k, titre: nomRole(k), groupe: "Rôles du système", fin: nbComptesRole(k) || undefined })),
    ...Object.keys(persos)
      .filter((k) => k.startsWith("PERSO_POSTE_"))
      .map((k) => ({ cle: k, titre: nomRole(k), detail: `à partir de « ${ROLES[persos[k].base]} »`, groupe: "Postes de la DGRHAS (arrêté 8271)", mots: k.replace("PERSO_POSTE_", "").replace(/_/g, " "), fin: nbComptesRole(k) || undefined })),
    ...Object.keys(persos)
      .filter((k) => !k.startsWith("PERSO_POSTE_"))
      .map((k) => ({ cle: k, titre: nomRole(k), detail: `à partir de « ${ROLES[persos[k].base]} »${persos[k].vide ? " · compte vide" : ""}`, groupe: "Rôles créés", fin: nbComptesRole(k) || undefined })),
  ];

  /** Rubriques du menu tel qu'il est rangé, une seule fois chacune, par domaine. */
  const vues = new Set<string>();
  // Le tableau de bord (hors des domaines du menu) se règle aussi, surtout pour les visiteurs
  const accueil = { cle: "accueil", titre: "Accueil", rubriques: [{ href: "/", libelle: "Tableau de bord" }] } as unknown as (typeof ESPACES)[number];
  const domaines = [accueil, ...ESPACES].map((e) => ({
    e,
    rubriques: e.rubriques.filter((r) => {
      const h = r.href.split("?")[0];
      // Écrans désactivés : plus de droits à régler (Administration › Fonctions désactivées)
      if (!c.rubriques.includes(h) || vues.has(h) || PAGES_DESACTIVEES[h]) return false;
      vues.add(h);
      return true;
    }),
  })).filter((d) => d.rubriques.length);

  /** La rubrique est-elle visible pour ce rôle, sans aucun réglage ? */
  const origineVisible = (visible: ((p: Profil) => boolean) | undefined, origine: string) => {
    if (!roleCible) return false;
    // Un visiteur ne voit rien d'origine : seulement ce qu'on lui ouvre en lecture
    if (roleCible === "VISITEUR" || videCible) return false;
    if (roleCible === "STRUCTURE" && !ORIGINES_STRUCTURE.includes(origine)) return false;
    return !visible || visible({ ...profil, role: roleCible, droits: undefined });
  };

  /** L'accès réel à une rubrique : réglage de la personne, sinon de son rôle, sinon l'origine. */
  const acces = (h: string, dOrigine: boolean, fermeOnly: boolean): Acces => {
    const perso = mode === "personne" ? reglages[h] : undefined;
    // Rôle créé : ses réglages par-dessus ceux de son rôle de départ
    const deRole = mode === "personne" ? reglagesRole[h] : (reglages[h] ?? reglagesRole[h]);
    const n = perso ?? deRole;
    const source: Acces["source"] = perso
      ? "personne"
      : mode === "role"
        ? reglages[h]
          ? "personne"
          : "role"
        : "role";
    if (!n) return { niveau: dOrigine ? "MODIFICATION" : "AUCUN", source: "origine" };
    if (n === "MASQUE") return { niveau: "AUCUN", source };
    // Une rubrique non ouvrable ne s'ouvre pas au-delà de l'origine
    if (fermeOnly && !dOrigine) return { niveau: "AUCUN", source: "origine" };
    return { niveau: n === "LECTURE" || roleCible === "VISITEUR" ? "LECTURE" : "MODIFICATION", source };
  };
  /** Ce que la rubrique serait sans le changement fait ici (son rôle, sinon l'origine). */
  const niveauSans = (h: string, dOrigine: boolean, fermeOnly: boolean): Acces["niveau"] => {
    const n = reglagesRole[h];
    if (!n) return dOrigine ? "MODIFICATION" : "AUCUN";
    if (n === "MASQUE" || (fermeOnly && !dOrigine)) return "AUCUN";
    return n === "LECTURE" || roleCible === "VISITEUR" ? "LECTURE" : "MODIFICATION";
  };
  const lignes = domaines.flatMap(({ e, rubriques }) =>
    rubriques.map((r) => {
      const h = r.href.split("?")[0];
      const dOrigine = origineVisible(r.visible, r.origine ?? e.cle);
      const fermeOnly = c.nonOuvrables.includes(h) || roleCible === "STRUCTURE";
      return { r, h, domaine: e.titre, dOrigine, fermeOnly, acces: acces(h, dOrigine, fermeOnly) };
    }),
  );
  const parHref = new Map(lignes.map((l) => [l.h, l]));
  const ouvertes = lignes.filter((l) => l.acces.niveau !== "AUCUN");

  const choisir = (href: string, v: Choix) =>
    setBrouillon((b) => {
      if (!b) return b;
      const n = structuredClone(b);
      const cible = mode === "role" ? (n.roles[role] ??= {}) : compte ? (n.utilisateurs[compte.id] ??= {}) : null;
      if (!cible) return b;
      if (v) cible[href] = v;
      else delete cible[href];
      return n;
    });

  const enregistrer = async () => {
    setEnCours(true);
    setMessage(null);
    try {
      const r = await api.put<ConfigDroits>("/droits", brouillon);
      config.setDonnees(r);
      setModifs(null);
      // Un rôle créé donné à un compte change son rôle : la liste des comptes est relue
      comptes.recharger();
      setMessage({ ton: "vert", texte: "Droits enregistrés. Chaque personne concernée les a dès sa prochaine page ouverte." });
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setEnCours(false);
    }
  };

  const nbReglages = Object.keys(reglages).length;
  // Recherche souple : fautes, accents, ordre des mots, début d'un mot (DG, 05/12/2026)
  const trouves = q.trim()
    ? filtrerSouple(
        q,
        tousComptes.map((u) => {
          const texte = `${u.nom} ${u.email} ${ROLES[u.role] ?? ""} ${nomRole(brouillon.attributions[u.id] ?? "")}`;
          return { item: u, prepare: preparer(texte), texte };
        }),
        50,
      )
    : // Comptes actifs d'abord, puis par nom
      [...tousComptes].sort((a, b) => Number(b.actif) - Number(a.actif) || a.nom.localeCompare(b.nom, "fr")).slice(0, 50);

  const changer = (f: (n: Reglages) => void) =>
    setBrouillon((b) => {
      if (!b) return b;
      const n = structuredClone(b);
      f(n);
      return n;
    });
  const creerRole = () => {
    if (!nouveauRole?.libelle.trim()) return;
    const libelle = nouveauRole.libelle.trim();
    if (Object.values(persos).some((r) => simple(r.libelle) === simple(libelle))) {
      setMessage({ ton: "rouge", texte: `Un rôle « ${libelle} » existe déjà.` });
      return;
    }
    const code = codeDe(libelle, Object.keys(persos));
    changer((n) => {
      n.rolesPerso[code] = { libelle, base: nouveauRole.base, ...(nouveauRole.vide ? { vide: true } : {}) };
    });
    setNouveauRole(null);
    setRole(code);
    setMessage({
      ton: "vert",
      texte: nouveauRole.vide
        ? `Compte vide « ${libelle} » créé : il ne voit rien pour l’instant. Ouvrez ci-dessous les seules rubriques qu’il doit avoir, ajoutez-y des personnes, puis enregistrez.`
        : `Rôle « ${libelle} » créé : choisissez ses rubriques ci-dessous, ajoutez-y des personnes, puis enregistrez.`,
    });
  };
  const supprimerRole = (code: string) => {
    changer((n) => {
      delete n.rolesPerso[code];
      delete n.roles[code];
      for (const [id, x] of Object.entries(n.attributions)) if (x === code) delete n.attributions[id];
    });
    setRole("AGENT");
  };
  const attribuer = (id: string, code: string) =>
    changer((n) => {
      if (code) n.attributions[id] = code;
      else delete n.attributions[id];
    });

  return (
    <div className="space-y-6">
      <Suspense fallback={null}>
        <LireLien
          appliquer={(l) => {
            if (l.personne) {
              setMode("personne");
              setPersonne(l.personne);
            } else if (l.poste) {
              setMode("postes");
              setPosteDemande(l.poste);
            } else if (l.role) {
              setMode("role");
              setRole(l.role);
            }
          }}
        />
      </Suspense>
      <EnTete
        titre="Droits par rubrique"
        sousTitre="Qui voit quoi dans le menu. Choisissez un poste, un rôle ou une personne, puis réglez chaque rubrique : masquée, lecture seule ou ouverte."
        actions={
          // Pas de création de compte ici (DG, 05/12/2026) : elle se fait dans Utilisateurs ou sur l'organigramme
          <div className="flex flex-wrap gap-2">
            <Link href="/administration" className={LIEN}>
              <Users /> Voir les utilisateurs
            </Link>
          </div>
        }
      />
      {message && (
        <Annonce ton={message.ton} fermer={() => setMessage(null)}>
          {message.texte}
        </Annonce>
      )}
      {lecture && (
        <Alerte ton="jaune">
          Consultation seulement : les droits se règlent par le compte administrateur de départ et le DG, ou par un administrateur à qui ils l’ont confié.
        </Alerte>
      )}

      <Carte
        titre="1. Pour qui ?"
        actions={
          <Segments
            valeur={mode}
            changer={(v) => setMode(v)}
            options={[
              { valeur: "postes", libelle: "Un poste de la DGRHAS" },
              { valeur: "role", libelle: "Un rôle" },
              { valeur: "personne", libelle: "Une personne" },
            ]}
          />
        }
      >
        {mode === "postes" ? (
          <PostesDgrhas
            key={posteDemande ?? "aucun"}
            initial={posteDemande}
            brouillon={brouillon}
            enregistre={enregistre!}
            changer={changer}
            lecture={lecture}
            rubriques={c.rubriques}
            nonOuvrables={c.nonOuvrables}
            reglerALaMain={(code) => {
              setRole(code);
              setMode("role");
            }}
          />
        ) : mode === "role" ? (
          // (05/12/2026) Les rôles en liste avec recherche : 50 rôles en pastilles empilées ne se lisaient pas
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <div className="space-y-2">
              <ListeCherchable
                elements={elementsRoles}
                valeur={role}
                choisir={(k) => {
                  setRole(k);
                  setNouveauRole(null);
                }}
                placeholder="Chercher un rôle (carrières, RH, visiteur…)"
                hauteur="max-h-96"
              />
              <Bouton variante="secondaire" disabled={lecture} onClick={() => setNouveauRole({ libelle: "", base: "AGENT", vide: false })}>
                <Plus className="size-4" /> Créer un rôle
              </Bouton>
            </div>
            {nouveauRole ? (
              <div className="rounded-2xl border border-marque-200 bg-marque-50/50 p-4">
                <p className="mb-3 text-[14px] font-semibold text-encre">Nouveau rôle</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-[12px] text-zinc-600">
                    Nom du rôle
                    <Saisie
                      autoFocus
                      value={nouveauRole.libelle}
                      maxLength={60}
                      onChange={(e) => setNouveauRole({ ...nouveauRole, libelle: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && creerRole()}
                      placeholder="Ex. Secrétariat DRSC"
                    />
                  </label>
                  <label className="text-[12px] text-zinc-600">
                    À partir du rôle
                    <Liste
                      value={nouveauRole.base}
                      onChange={(e) => setNouveauRole({ ...nouveauRole, base: e.target.value as Role })}
                      options={rolesReglables.filter((r) => !BASES_INTERDITES.includes(r)).map((r) => ({ valeur: r, libelle: ROLES[r] }))}
                    />
                  </label>
                </div>
                <label className="mt-3 flex cursor-pointer items-start gap-2 text-[13px] text-encre">
                  <input type="checkbox" className="mt-0.5" checked={nouveauRole.vide} onChange={(e) => setNouveauRole({ ...nouveauRole, vide: e.target.checked })} />
                  <span>
                    <b>Compte vide : partir de rien</b>
                    <span className="block text-[12px] text-zinc-500">Il ne voit et ne fait que les rubriques que vous lui ouvrez. Tout le reste lui est fermé, même en lecture.</span>
                  </span>
                </label>
                <p className="mt-2 text-[12px] text-zinc-500">
                  {nouveauRole.vide
                    ? "Le rôle de départ ne sert plus qu’à son niveau dans les circuits (un agent saisit, un chef de service contrôle)."
                    : "Il a d’abord les mêmes rubriques et les mêmes boutons que le rôle de départ ; vous réglez ensuite ses rubriques."}
                </p>
                <div className="mt-3 flex gap-2">
                  <Bouton variante="principal" disabled={!nouveauRole.libelle.trim()} onClick={creerRole}>
                    Créer le rôle
                  </Bouton>
                  <Bouton variante="discret" onClick={() => setNouveauRole(null)}>
                    Annuler
                  </Bouton>
                </div>
              </div>
            ) : (
              // (05/12/2026, DG : « des boutons partout, je ne comprends rien ») : le nom, ses personnes ;
              // le reste (départ, suppression) rangé dans « Autres réglages de ce rôle »
              <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 text-[13px]">
                <div>
                  <p className="text-[16px] font-semibold text-encre">{nomRole(role)}</p>
                  <p className="text-[12px] text-zinc-500">
                    {persos[role] ? (role.startsWith("PERSO_POSTE_") ? "Poste de la DGRHAS" : "Rôle créé ici") : "Rôle du système"}
                    {persos[role]?.vide ? " · ne voit que ce qui est ouvert plus bas" : ""}
                  </p>
                </div>
                {persos[role] ? (
                  <>
                    <div>
                      <p className="mb-1.5 text-[12px] font-medium text-zinc-600">
                        {membres(role).length ? `${membres(role).length} personne(s) ont ce rôle` : "Personne n’a encore ce rôle."}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {membres(role).map((u) => (
                          <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-marque-100 px-3 py-1 text-[12px] font-medium text-marque-700">
                            {u.nom}
                            {!lecture && (
                              <button type="button" aria-label={`Retirer ${u.nom}`} title="Lui retirer ce rôle" onClick={() => attribuer(u.id, "")} className="cursor-pointer text-marque-700/70 hover:text-rouge-600">
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                    {!lecture &&
                      (ajout ? (
                        <div className="space-y-1.5">
                          <ListeCherchable
                            autoFocus
                            elements={tousComptes
                              .filter((u) => u.actif && !BASES_INTERDITES.includes(u.role) && brouillon.attributions[u.id] !== role)
                              .map((u) => ({ cle: u.id, titre: u.nom, detail: `${nomRole(brouillon.attributions[u.id] ?? u.role)} · ${u.email}`, mots: u.email }))}
                            choisir={(id) => {
                              attribuer(id, role);
                              setAjout(false);
                            }}
                            placeholder="Chercher la personne à ajouter…"
                            hauteur="max-h-56"
                          />
                          <button type="button" onClick={() => setAjout(false)} className="cursor-pointer text-[12px] text-zinc-500 hover:underline">
                            Fermer
                          </button>
                        </div>
                      ) : (
                        <Bouton variante="secondaire" onClick={() => setAjout(true)}>
                          <UserPlus className="size-4" /> Ajouter une personne
                        </Bouton>
                      ))}
                    {!lecture && (
                      <details className="rounded-xl bg-white px-3 py-2 ring-1 ring-zinc-200">
                        <summary className="cursor-pointer text-[12px] font-medium text-zinc-600">Autres réglages de ce rôle</summary>
                        <div className="mt-3 space-y-3 text-[12px] text-zinc-600">
                          <p>
                            Ses boutons (saisir, contrôler, valider) sont ceux de « {ROLES[persos[role].base]} ».
                          </p>
                          <div className="space-y-1.5">
                            <p className="font-medium text-encre">Au départ, il voit :</p>
                            <Segments
                              valeur={persos[role].vide ? "rien" : "base"}
                              changer={(v) =>
                                changer((n) => {
                                  if (v === "rien") n.rolesPerso[role].vide = true;
                                  else delete n.rolesPerso[role].vide;
                                })
                              }
                              options={[
                                { valeur: "base", libelle: "Les rubriques de ce rôle de départ" },
                                { valeur: "rien", libelle: "Rien, seulement ce que j’ouvre" },
                              ]}
                            />
                          </div>
                          <button type="button" onClick={() => supprimerRole(role)} className="inline-flex cursor-pointer items-center gap-1.5 text-rouge-600 hover:underline">
                            <Trash2 className="size-3.5" /> Supprimer ce rôle
                          </button>
                        </div>
                      </details>
                    )}
                  </>
                ) : (
                  <p className="text-[12px] text-zinc-500">
                    {nbComptesRole(role)} compte(s). Ce que vous réglez plus bas vaut pour chacun d’eux.
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div>
              <div className="relative w-full">
                <Search className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-zinc-400" />
                <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un nom, un e-mail ou un rôle…" aria-label="Chercher une personne" className="w-full pl-9" />
              </div>
              <div className="mt-2 max-h-80 overflow-y-auto rounded-2xl border border-zinc-200 bg-white">
                {comptes.chargement && <p className="p-3 text-[13px] text-zinc-500">Chargement…</p>}
                {trouves.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => setPersonne(u.id)}
                    className={cx(
                      "flex w-full cursor-pointer items-center gap-3 border-b border-zinc-100 px-3 py-2.5 text-left text-[13px] last:border-0",
                      u.id === personne ? "bg-marque-50" : "hover:bg-zinc-50",
                      !u.actif && "opacity-60",
                    )}
                  >
                    <span className={cx("flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", libre(u) ? "bg-nuit text-white" : "bg-marque-100 text-marque-700")}>
                      {initiales(u.nom)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-encre">
                        {u.nom}
                        {!u.actif && <span className="ml-1.5 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-normal text-zinc-500">désactivé</span>}
                      </span>
                      <span className="block truncate text-[12px] text-zinc-500">{nomRole(brouillon.attributions[u.id] ?? u.role)}</span>
                    </span>
                    {brouillon.utilisateurs[u.id] && (
                      <span className="shrink-0 rounded-full bg-marque-100 px-2 py-0.5 text-[11px] font-semibold text-marque-700" title="Rubriques réglées pour cette personne">
                        {Object.keys(brouillon.utilisateurs[u.id]).length}
                      </span>
                    )}
                    {brouillon.gestionnaires.includes(u.id) && <KeyRound className="size-4 shrink-0 text-or-700" aria-label="Règle les droits" />}
                  </button>
                ))}
                {!comptes.chargement && !trouves.length && <p className="p-3 text-[13px] text-zinc-500">Aucun compte trouvé.</p>}
              </div>
            </div>
            {(() => {
              const choisi = tousComptes.find((u) => u.id === personne);
              if (!choisi) return <div className="flex items-center justify-center rounded-2xl border border-dashed border-zinc-200 p-6 text-[13px] text-zinc-500">Choisissez une personne dans la liste.</div>;
              const estAdmin = choisi.role === "ADMIN";
              const charge = brouillon.gestionnaires.includes(choisi.id);
              return (
                <div className="rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 text-[13px]">
                  <div className="flex items-center gap-3">
                    <span className={cx("flex size-11 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold", libre(choisi) ? "bg-nuit text-white" : "bg-marque-600 text-white")}>
                      {initiales(choisi.nom)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold text-encre">{choisi.nom}</p>
                      <p className="truncate text-[12px] text-zinc-500">{choisi.email}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-medium text-encre ring-1 ring-zinc-200">{ROLES[choisi.role]}</span>
                    {persoDuCompte && <span className="rounded-full bg-marque-100 px-2.5 py-1 text-[12px] font-medium text-marque-700">Rôle créé : {persos[persoDuCompte]?.libelle}</span>}
                    {charge && <span className="rounded-full bg-or-100 px-2.5 py-1 text-[12px] font-medium text-or-700">Règle les droits</span>}
                  </div>
                  {libre(choisi) ? (
                    <p className="mt-3 text-zinc-600">{choisi.role === "DG" ? "Le DG" : "Un administrateur"} voit et fait tout : ses rubriques ne se règlent pas.</p>
                  ) : (
                    <>
                      {!BASES_INTERDITES.includes(choisi.role) && (
                        <label className="mt-3 block text-[12px] font-medium text-zinc-600">
                          Poste ou rôle créé
                          <Liste
                            value={persoDuCompte ?? ""}
                            disabled={lecture}
                            onChange={(e) => attribuer(choisi.id, e.target.value)}
                            vide={`Aucun : son rôle « ${ROLES[choisi.role]} » tel quel`}
                            options={Object.entries(persos).map(([k, r]) => ({ valeur: k, libelle: r.libelle }))}
                          />
                        </label>
                      )}
                      <p className="mt-3 text-[12px] text-zinc-500">Ce que vous réglez plus bas ne vaut que pour cette personne (un intérim, une validation retirée…).</p>
                    </>
                  )}
                  {estAdmin && (
                    <div className="mt-3 rounded-xl bg-white px-3 py-2.5 ring-1 ring-zinc-200">
                      <label className={cx("flex items-start gap-2", c.peutConfier ? "cursor-pointer" : "cursor-not-allowed opacity-70")}>
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 accent-marque-600"
                          checked={charge}
                          disabled={!c.peutConfier}
                          onChange={(e) =>
                            changer((n) => {
                              n.gestionnaires = e.target.checked ? [...n.gestionnaires, choisi.id] : n.gestionnaires.filter((x) => x !== choisi.id);
                            })
                          }
                        />
                        <span>
                          <b className="text-encre">Peut régler les droits des autres</b>
                          {!c.peutConfier && <span className="block text-[12px] text-zinc-500">Seuls le DG et le compte administrateur de départ le confient.</span>}
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </Carte>

      {apercu &&
        mode !== "postes" &&
        (() => {
          if (mode === "role") {
            const d = droitsDuRole(brouillon, role, c.rubriques);
            return <ApercuMenu titre={nomRole(role)} base={d.base} droits={d.droits} vide={d.vide} fermer={() => setApercu(false)} horsDgrhas={["DDEPPSA", "STRUCTURE", "CABINET"].includes(d.base)} />;
          }
          if (!compte || !roleCible) return null;
          const d = persoDuCompte ? droitsDuRole(brouillon, persoDuCompte, c.rubriques) : droitsDuRole(brouillon, compte.role, c.rubriques);
          return (
            <ApercuMenu
              titre={compte.nom}
              base={d.base}
              droits={{ ...d.droits, ...(brouillon.utilisateurs[compte.id] ?? {}) }}
              vide={d.vide}
              fermer={() => setApercu(false)}
              horsDgrhas={["DDEPPSA", "STRUCTURE", "CABINET"].includes(d.base)}
            />
          );
        })()}

      {/* (05/12/2026, DG : « Ce que voit ce rôle : quel rôle ?? ») : une seule carte, nommée, le résumé
          puis le réglage ; chaque rubrique : trois choix, le sien en couleur, « remettre » s'il est changé ici */}
      {mode !== "postes" &&
        roleCible &&
        (mode === "role" || compte) &&
        (() => {
          const qui = mode === "role" ? nomRole(role) : compte!.nom;
          // Deux rubriques du même nom (« Tableau de bord ») : le domaine les distingue
          const doubles = new Set(ouvertes.map((l) => l.r.libelle).filter((x, i, t) => t.indexOf(x) !== i));
          return (
            <Carte
              titre={`2. Ce que voit « ${qui} »`}
              actions={
                <Bouton variante="secondaire" onClick={() => setApercu(true)}>
                  <LayoutList className="size-4" /> Voir son menu
                </Bouton>
              }
            >
              <p className="mb-3 text-[13px] text-zinc-600">
                <b className="text-encre">{ouvertes.length} rubrique(s)</b> sur {lignes.length}. <span className="font-medium text-marque-700">En vert : il y travaille.</span>{" "}
                <span className="font-medium text-sky-700">En bleu : il la lit seulement.</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ouvertes.map((l) => (
                  <a key={l.h} href={`#droit-${l.h}`} title={`${l.domaine} · ${ACCES[l.acces.niveau].libelle}`} className={cx("rounded-full px-3 py-1 text-[12px] font-medium", ACCES[l.acces.niveau].ton)}>
                    {l.acces.niveau === "LECTURE" && <Eye className="mr-1 inline size-3" />}
                    {l.r.libelle}
                    {doubles.has(l.r.libelle) && <span className="font-normal opacity-75"> · {l.domaine}</span>}
                  </a>
                ))}
                {!ouvertes.length && <span className="text-[13px] text-zinc-500">Aucune rubrique pour l’instant.</span>}
              </div>

              <div className="mt-7 mb-4 border-t border-zinc-100 pt-5">
                <h3 className="text-[14px] font-semibold text-encre">Régler rubrique par rubrique</h3>
                <p className="text-[12px] text-zinc-500">
                  {nbReglages
                    ? `${nbReglages} rubrique(s) changée(s) ${mode === "role" ? "pour ce rôle" : "pour cette personne"}.`
                    : "Rien n’est changé : tout est comme au départ."}
                </p>
              </div>
              <div className="space-y-6">
                {roleCible === "VISITEUR" && (
                  <Alerte ton="bleu">Compte visiteur : il ne voit que les rubriques en « Lecture seule ». Il ne peut rien enregistrer, imprimer ni télécharger.</Alerte>
                )}
                {domaines.map(({ e, rubriques }) => (
                  <div key={e.cle}>
                    <h4 className="mb-2 text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">{e.titre}</h4>
                    <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                      {rubriques.map((r) => {
                        const h = r.href.split("?")[0];
                        const choix: Choix = reglages[h] ?? "";
                        const { dOrigine, fermeOnly, acces: a } = parHref.get(h)!;
                        const actuel = VERS[a.niveau];
                        const depart = VERS[niveauSans(h, dOrigine, fermeOnly)];
                        return (
                          <div key={h} id={`droit-${h}`} className={cx("grid scroll-mt-24 items-center gap-3 border-l-4 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_auto]", ACCES[a.niveau].bord)}>
                            <div className="min-w-0">
                              <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-encre">
                                {r.libelle}
                                <Aide>{explicationDe(r, e)}</Aide>
                              </p>
                              {choix && (
                                <p className="text-[12px] text-zinc-500">
                                  Changé ici (au départ : {LIBELLE[depart]}){" "}
                                  {!lecture && (
                                    <button type="button" onClick={() => choisir(h, "")} className="cursor-pointer font-medium text-marque-700 hover:underline">
                                      Remettre
                                    </button>
                                  )}
                                </p>
                              )}
                              {fermeOnly && !dOrigine && <p className="text-[12px] text-zinc-500">Ne peut pas lui être ouverte.</p>}
                            </div>
                            <div className="inline-flex gap-1 justify-self-start rounded-xl bg-zinc-100 p-1 md:justify-self-end">
                              {CHOIX.filter((x) => roleCible !== "VISITEUR" || x.v !== "MODIFICATION").map((x) => {
                                const interdit = lecture || (fermeOnly && !dOrigine && x.v !== "MASQUE");
                                return (
                                  <button
                                    key={x.v}
                                    type="button"
                                    disabled={interdit}
                                    aria-pressed={actuel === x.v}
                                    // Revenir au niveau de départ efface le changement (rien à « remettre » ensuite)
                                    onClick={() => choisir(h, x.v === depart ? "" : x.v)}
                                    className={cx(
                                      "inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-1.5 text-[12px] disabled:cursor-not-allowed disabled:opacity-40",
                                      actuel === x.v ? cx(x.ton, "font-semibold shadow-sm") : "border-transparent text-zinc-500 hover:bg-white hover:text-encre",
                                    )}
                                  >
                                    <x.icone className="size-3.5" /> {x.libelle}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </Carte>
          );
        })()}

      <div className={`no-print sticky bottom-0 z-10 -mx-2 ${lecture ? "hidden" : "flex"} flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur`}>
        <span className="mr-auto text-[13px] text-zinc-600">{modifie ? "Des changements ne sont pas encore enregistrés." : "Tout est enregistré."}</span>
        <Bouton variante="discret" disabled={!modifie || enCours} onClick={() => setModifs(null)}>
          <Undo2 className="size-4" /> Annuler les changements
        </Bouton>
        {nbReglages > 0 && (
          <Bouton
            variante="secondaire"
            disabled={enCours}
            onClick={() =>
              setBrouillon((b) => {
                if (!b) return b;
                const n = structuredClone(b);
                if (mode === "role") delete n.roles[role];
                else if (compte) delete n.utilisateurs[compte.id];
                return n;
              })
            }
          >
            <RotateCcw className="size-4" /> Tout remettre comme au départ
          </Bouton>
        )}
        <Bouton disabled={!modifie} chargement={enCours} onClick={() => void enregistrer()}>
          Enregistrer
        </Bouton>
      </div>
    </div>
  );
}

/**
 * Lien vers cette page (« ?personne= », « ?poste= », « ?role= ») : appliqué à l'arrivée, y compris
 * quand on vient d'une autre page de l'application (l'adresse n'est lue qu'une fois rendue).
 */
function LireLien({ appliquer }: { appliquer: (l: { personne: string | null; poste: number | null; role: string | null }) => void }) {
  const sp = useSearchParams();
  const cle = sp.toString();
  useEffect(() => {
    if (cle) appliquer({ personne: sp.get("personne"), poste: Number(sp.get("poste")) || null, role: sp.get("role") });
    // une fois par adresse
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);
  return null;
}
