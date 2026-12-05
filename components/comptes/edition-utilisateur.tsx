"use client";

import { Check, Lock } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ListeCherchable, type ElementCherchable } from "@/components/liste-cherchable";
import { SaisieMotDePasse } from "@/components/mot-de-passe";
import { ChoixStructure, type StructureCourte as StructureOrganigramme } from "@/components/recensement/commun";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Champ, Chargement, Liste, Modale, Saisie, cx } from "@/components/ui";
import { api, useApi, type Role } from "@/lib/api";
import { ROLES } from "@/lib/libelles";

export interface Utilisateur {
  id: string;
  email: string;
  nom: string;
  initiales: string | null;
  role: Role;
  departementId: number | null;
  structureId: number | null;
  actif: boolean;
  /** A un code personnel de connexion (12 caractères). */
  aCode?: boolean;
  codeCreeLe?: string | null;
  /** Trop d'essais de connexion ratés : bloqué jusqu'à cette heure. */
  bloqueJusqua?: string | null;
  /** Dernier jour d'accès (visiteurs surtout), sinon sans fin. */
  finAcces?: string | null;
}

/**
 * Compte créé depuis l'organigramme (DG, 05/12/2026) : le rôle et la structure viennent de la
 * structure cliquée et ne se changent pas dans la fenêtre.
 */
export interface CompteImpose {
  role: Role;
  /** Rôle du poste (PERSO_POSTE_…) s'il est enregistré dans les droits. */
  rolePerso?: string | null;
  /** « Chef de bureau — Bureau de la gestion des carrières » */
  libelle: string;
  structureId?: number | null;
  departementId?: number | null;
  /** « BGC · DGRHAS » */
  lieu: string;
  /** Proposé : le responsable en poste. */
  nom?: string;
  /** Prévenir (rôle du poste pas encore enregistré…). */
  note?: string;
}

/** Les rôles du système, rangés comme on les cherche (04/12/2026). */
const GROUPES_ROLES: { titre: string; roles: Role[] }[] = [
  { titre: "Circuit de la DGRHAS", roles: ["AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES", "DG", "SECRETARIAT"] },
  { titre: "Départements et structures", roles: ["DDEPPSA", "STRUCTURE"] },
  { titre: "Autres comptes", roles: ["CABINET", "VISITEUR", "INFORMATIQUE", "ADMIN"] },
];
/** Ce que fait chaque rôle, en une phrase. */
const AIDE_ROLE: Partial<Record<Role, string>> = {
  AGENT: "Saisit : fiches, candidats, notes. Première étape du circuit.",
  CHEF_SERVICE: "Vérifie ce que les bureaux ont saisi.",
  DIRECTEUR: "DRSC : contrôle le traitement avant le DG.",
  BUREAU_ETUDES: "Contrôle le traitement avant le DG.",
  DG: "Valide ; crée les comptes et règle les droits.",
  SECRETARIAT: "Imprime les dossiers et les notes à signer.",
  DDEPPSA: "Son département seulement.",
  STRUCTURE: "Chef d’école, d’inspection ou de service : sa structure seulement.",
  CABINET: "Suit les dossiers qui montent au Ministre.",
  VISITEUR: "Regarde seulement : ni enregistrer, ni imprimer, ni télécharger.",
  INFORMATIQUE: "Service informatique : technique, sans les comptes ni les droits.",
  ADMIN: "Tout : comptes, configuration, droits.",
};
/** « Chef de bureau (préparation de la base) » → « Chef de bureau » */
export const roleCourt = (r: Role) => (ROLES[r] ?? r).replace(/\s*\(.*\)\s*$/, "");
/** Rôles DGRHAS : rattachés à un bureau, un service ou une direction (pas une école). */
const ROLES_CIRCUIT: Role[] = ["AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES", "DG", "SECRETARIAT", "CABINET"];
const SANS_STRUCTURE: Role[] = ["INFORMATIQUE", "ADMIN", "DDEPPSA", "VISITEUR"];
/** Un mot de passe de 12 caractères, sans caractères qu’on confond (0/O, 1/l). */
function motDePasseAuHasard() {
  const c = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const a = new Uint32Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => c[x % c.length]).join("");
}
const emailValide = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim());

type Etape = "personne" | "role" | "lieu" | "acces";
const TITRES: Record<Etape, string> = { personne: "La personne", role: "Son rôle", lieu: "Où elle travaille", acces: "Accès" };

/**
 * Créer ou modifier un compte, étape par étape (DG, 05/12/2026 : « en suivant les étapes au lieu de
 * tout afficher d'un coup ; arrivé à l'étape du rôle, on peut rechercher »). Depuis l'organigramme,
 * le rôle et la structure sont déjà choisis et verrouillés.
 */
export function EditionUtilisateur({
  u,
  fermer,
  apres,
  impose,
}: {
  u: Utilisateur | null;
  fermer: () => void;
  apres: (cree?: { nom: string; code?: string }) => void;
  impose?: CompteImpose;
}) {
  const { refs, profil } = useSession();
  const structures = useApi<StructureOrganigramme[]>(impose ? null : "/structures");
  // Rôles créés dans Administration › Droits (et celui de ce compte)
  const droits = useApi<{ rolesPerso?: Record<string, { libelle: string; base: Role }>; attributions?: Record<string, string>; peutModifier?: boolean }>("/droits");
  const persos = useMemo(() => droits.donnees?.rolesPerso ?? {}, [droits.donnees]);
  const [f, setF] = useState({
    nom: u?.nom ?? impose?.nom ?? "",
    email: u?.email ?? "",
    initiales: u?.initiales ?? "",
    role: u?.role ?? impose?.role ?? ("AGENT" as Role),
    departementId: (u?.departementId ?? impose?.departementId)?.toString() ?? "",
    structureId: (u?.structureId ?? impose?.structureId)?.toString() ?? "",
    motDePasse: "",
    actif: u?.actif ?? true,
    finAcces: u?.finAcces ?? "",
  });
  // undefined : pas encore touché (le rôle créé actuel vient de la configuration des droits)
  const [rolePerso, setRolePerso] = useState<string | undefined>(impose ? (impose.rolePerso ?? "") : undefined);
  const persoActuel = rolePerso ?? (u ? (droits.donnees?.attributions?.[u.id] ?? "") : "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [montre, setMontre] = useState(false);
  const initialesProposees = f.nom
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((m) => m[0]!.toUpperCase())
    .join("")
    .slice(0, 4);

  const avecStructure = !SANS_STRUCTURE.includes(f.role);
  const avecDepartement = f.role === "DDEPPSA" || f.role === "VISITEUR";
  const etapes: Etape[] = impose ? ["personne", "acces"] : ["personne", "role", ...(avecStructure || avecDepartement ? (["lieu"] as Etape[]) : []), "acces"];
  const [etape, setEtape] = useState<Etape>("personne");
  const [atteinte, setAtteinte] = useState(u ? 99 : 0);
  const i = Math.max(0, etapes.indexOf(etape));
  const derniere = i === etapes.length - 1;

  const choisirRole = (r: Role, code = "") => {
    setF({ ...f, role: r, departementId: r === "DDEPPSA" || r === "VISITEUR" ? f.departementId : "", structureId: SANS_STRUCTURE.includes(r) ? "" : f.structureId });
    setRolePerso(code);
  };
  const roleVisible = (r: Role) => (profil.role === "ADMIN" || r !== "ADMIN") && (r !== "RECENSEUR" || f.role === "RECENSEUR");
  // Structures proposées : les bureaux, services et directions pour la DGRHAS ; tout pour une structure
  const structuresProposees = (structures.donnees ?? []).filter((s) => (ROLES_CIRCUIT.includes(f.role) ? !["ETABLISSEMENT", "INSPECTION"].includes(s.type) : true));
  const nomStructure = (id: string) => structures.donnees?.find((s) => String(s.id) === id);

  const elementsRoles = useMemo<ElementCherchable[]>(() => {
    const l: ElementCherchable[] = [];
    for (const g of GROUPES_ROLES)
      for (const r of g.roles.filter(roleVisible)) l.push({ cle: r, titre: roleCourt(r), detail: AIDE_ROLE[r], groupe: g.titre, mots: ROLES[r] });
    for (const [code, r] of Object.entries(persos))
      l.push({
        cle: code,
        titre: r.libelle,
        detail: `À partir de « ${roleCourt(r.base)} »`,
        mots: code.replace(/^PERSO_(POSTE_)?/, "").replace(/_/g, " "),
        groupe: code.startsWith("PERSO_POSTE_") ? "Postes de la DGRHAS (arrêté 8271)" : "Rôles créés (Administration › Droits)",
        desactive: !droits.donnees?.peutModifier,
        raison: "Un rôle créé se donne par le compte de départ ou le DG.",
      });
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persos, droits.donnees?.peutModifier, profil.role]);
  const libelleRole = impose ? impose.libelle : persoActuel ? (persos[persoActuel]?.libelle ?? "") : roleCourt(f.role);

  /** Ce qui manque pour quitter une étape, sinon null. */
  function manque(e: Etape): string | null {
    if (e === "personne") {
      if (!f.nom.trim()) return "Écrivez le nom et les prénoms.";
      if (!emailValide(f.email)) return "Écrivez une adresse e-mail valable : elle sert d’identifiant.";
    }
    if (e === "lieu" || (e === "acces" && !etapes.includes("lieu"))) {
      if (f.role === "DDEPPSA" && !f.departementId) return "Choisissez le département du directeur départemental.";
      if (f.role === "STRUCTURE" && !f.structureId) return "Choisissez la structure (école, inspection, service…) de ce responsable.";
    }
    if (e === "acces" && !u && f.motDePasse.length < 8) return "Mot de passe : 8 caractères au moins (ou « Créer »).";
    return null;
  }
  const aller = (cible: Etape) => {
    const j = etapes.indexOf(cible);
    // On revient librement ; on avance seulement si les étapes d'avant sont complètes
    if (j > i)
      for (const e of etapes.slice(0, j)) {
        const m = manque(e);
        if (m) {
          setEtape(e);
          return setErreur(m);
        }
      }
    setErreur(null);
    setEtape(cible);
    setAtteinte((a) => Math.max(a, j));
  };

  async function ok() {
    for (const e of etapes) {
      const m = manque(e);
      if (m) {
        setEtape(e);
        return setErreur(m);
      }
    }
    setErreur(null);
    const corps = {
      ...f,
      email: f.email.trim(),
      nom: f.nom.trim(),
      initiales: f.initiales.trim() || initialesProposees || undefined,
      departementId: f.departementId ? Number(f.departementId) : null,
      structureId: f.structureId ? Number(f.structureId) : null,
      motDePasse: f.motDePasse || undefined,
      finAcces: f.finAcces || null,
      // Rôle créé : envoyé seulement s'il a été touché (sinon le serveur n'y touche pas)
      ...(rolePerso !== undefined ? { rolePerso: rolePerso || null } : {}),
    };
    setEnvoi(true);
    try {
      if (u) {
        await api.put(`/utilisateurs/${u.id}`, corps);
        apres();
      } else apres(await api.post<{ nom: string; code?: string }>("/utilisateurs", corps));
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  const lieu = impose
    ? impose.lieu
    : avecDepartement && f.departementId
      ? refs.departements.find((d) => String(d.id) === f.departementId)?.nom
      : f.structureId
        ? nomStructure(f.structureId)?.sigle
        : avecStructure
          ? "aucune structure"
          : "tout le système";

  return (
    <Modale titre={u ? `Modifier le compte – ${u.nom}` : impose ? "Créer le compte de la structure" : "Nouvel utilisateur"} ouverte fermer={fermer} large>
      {/* Les étapes : on voit où l'on est, on revient en arrière d'un clic */}
      <ol className="mb-5 flex items-center gap-1.5">
        {etapes.map((e, k) => {
          const faite = k < i || (u && k !== i);
          const ici = k === i;
          const ouverte = k <= atteinte || !!u;
          return (
            <li key={e} className="flex min-w-0 flex-1 items-center gap-1.5">
              <button
                type="button"
                disabled={!ouverte}
                onClick={() => aller(e)}
                className={cx(
                  "flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition disabled:cursor-default",
                  ici ? "bg-marque-50 ring-1 ring-marque-200" : ouverte ? "hover:bg-zinc-50" : "",
                )}
              >
                <span
                  className={cx(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                    ici ? "bg-marque-600 text-white" : faite && !u ? "bg-marque-100 text-marque-700" : "bg-zinc-100 text-zinc-500",
                  )}
                >
                  {faite && !u ? <Check className="size-3.5" strokeWidth={3} /> : k + 1}
                </span>
                <span className={cx("truncate text-[12px] font-medium", ici ? "text-marque-800" : "text-zinc-500")}>{e === "acces" && !u ? "Accès et vérification" : TITRES[e]}</span>
              </button>
              {k < etapes.length - 1 && <span className="h-px w-3 shrink-0 bg-zinc-200" />}
            </li>
          );
        })}
      </ol>

      {impose && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-zinc-50 px-4 py-3 ring-1 ring-zinc-200">
          <Lock className="mt-0.5 size-4 shrink-0 text-zinc-500" />
          <div className="min-w-0 text-[13px]">
            <p className="font-semibold text-encre">{impose.libelle}</p>
            <p className="text-[12px] text-zinc-500">{impose.lieu} · rôle et structure fixés par l’organigramme</p>
            {impose.note && <p className="mt-1 text-[12px] text-or-700">{impose.note}</p>}
          </div>
        </div>
      )}

      <div className="min-h-64">
        {erreur && (
          <div className="mb-3">
            <Alerte>{erreur}</Alerte>
          </div>
        )}

        {etape === "personne" && (
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <Champ libelle="Nom et prénoms">
              <Saisie autoFocus value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder="Ex. MOUKOKO Jean Pierre" />
            </Champ>
            <Champ libelle="Initiales" aide="Sur les lignes qu’elle traite">
              <Saisie value={f.initiales} onChange={(e) => setF({ ...f, initiales: e.target.value })} placeholder={initialesProposees || "MJP"} maxLength={10} />
            </Champ>
            <Champ libelle="Adresse e-mail (pour se connecter)" className="sm:col-span-2">
              <Saisie
                type="email"
                value={f.email}
                onChange={(e) => setF({ ...f, email: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && !derniere && aller(etapes[i + 1])}
                placeholder="prenom.nom@exemple.cg"
              />
            </Champ>
            {impose?.nom && <p className="text-[12px] text-zinc-500 sm:col-span-2">Nom proposé : le responsable en poste dans l’organigramme. Corrigez-le si le compte est pour quelqu’un d’autre.</p>}
          </div>
        )}

        {etape === "role" && (
          <div className="space-y-2">
            <ListeCherchable
              autoFocus
              elements={elementsRoles}
              valeur={persoActuel || f.role}
              choisir={(cle) => {
                const p = persos[cle];
                if (p) choisirRole(p.base, cle);
                else choisirRole(cle as Role);
              }}
              placeholder="Chercher un rôle : chef de bureau, carrières, DDEPPSA, visiteur…"
              hauteur="max-h-80"
            />
            <p className="text-[12px] text-zinc-500">
              Un chef d’école, d’inspection ou de service se crée plutôt depuis{" "}
              <Link href="/administration/organigramme" className="font-medium text-marque-700 hover:underline">
                l’organigramme
              </Link>{" "}
              (bouton « Créer le compte » sur sa structure) : le rôle y est déjà le bon.{" "}
              <Link href="/administration/droits" className="font-medium text-marque-700 hover:underline">
                Créer un rôle
              </Link>
            </p>
          </div>
        )}

        {etape === "lieu" && (
          <div className="space-y-3">
            {avecDepartement && (
              <Champ libelle={f.role === "DDEPPSA" ? "Département (obligatoire)" : "Département (facultatif : limite ce qu’il voit)"}>
                <Liste value={f.departementId} onChange={(e) => setF({ ...f, departementId: e.target.value })} vide="— Choisir —" options={refs.departements.map((d) => ({ valeur: d.id, libelle: d.nom }))} />
              </Champ>
            )}
            {avecStructure && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-zinc-500">{f.role === "STRUCTURE" ? "Sa structure (obligatoire)" : "Son bureau, son service ou sa direction"}</div>
                {structures.donnees ? (
                  <ChoixStructure structures={structuresProposees} valeur={f.structureId} changer={(id) => setF({ ...f, structureId: id })} vide={f.role === "STRUCTURE" ? null : "Aucune"} />
                ) : (
                  <Chargement />
                )}
                <p className="mt-1 text-[11px] text-zinc-500">
                  {f.role === "STRUCTURE" ? "Sans structure, la personne ne voit aucun dossier." : "Laissée vide, la personne peut agir à l’étape de tous les bureaux (ou services) de son rôle."}
                </p>
              </div>
            )}
            {f.role === "VISITEUR" && <Alerte ton="bleu">Un visiteur ne voit aucune rubrique tant qu’on ne lui en ouvre pas en « Lecture seule » dans Administration › Droits.</Alerte>}
          </div>
        )}

        {etape === "acces" && (
          <div className="space-y-4">
            {!u && (
              <dl className="grid gap-x-4 gap-y-1.5 rounded-2xl bg-zinc-50 px-4 py-3 text-[13px] ring-1 ring-zinc-200 sm:grid-cols-[8rem_1fr]">
                <dt className="text-zinc-500">Personne</dt>
                <dd className="font-medium text-encre">
                  {f.nom} <span className="font-normal text-zinc-500">({f.initiales.trim() || initialesProposees})</span>
                </dd>
                <dt className="text-zinc-500">Identifiant</dt>
                <dd className="text-encre">{f.email}</dd>
                {/* Depuis l'organigramme, le rôle et la structure sont déjà dans le cadre du haut */}
                {!impose && (
                  <>
                    <dt className="text-zinc-500">Rôle</dt>
                    <dd className="font-medium text-encre">{libelleRole}</dd>
                    <dt className="text-zinc-500">Où</dt>
                    <dd className="text-encre">{lieu}</dd>
                  </>
                )}
              </dl>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Champ libelle={u ? "Nouveau mot de passe (facultatif)" : "Mot de passe"} aide="8 caractères au moins">
                <div className="flex gap-2">
                  <div className="flex-1">
                    <SaisieMotDePasse autoFocus={!u} autoComplete="new-password" value={f.motDePasse} onChange={(e) => setF({ ...f, motDePasse: e.target.value })} />
                  </div>
                  <Bouton
                    variante="discret"
                    onClick={() => {
                      setF({ ...f, motDePasse: motDePasseAuHasard() });
                      setMontre(true);
                    }}
                  >
                    Créer
                  </Bouton>
                </div>
                {montre && f.motDePasse && (
                  <p className="mt-1 text-[12px] text-or-700">
                    À remettre à la personne : <b className="font-mono">{f.motDePasse}</b>
                  </p>
                )}
              </Champ>
              <Champ libelle="Dernier jour d’accès (facultatif)" aide={f.role === "VISITEUR" ? "Fin de mission ou d’audit. Vide : sans fin." : "Vide : sans fin."}>
                <Saisie type="date" value={f.finAcces} onChange={(e) => setF({ ...f, finAcces: e.target.value })} />
              </Champ>
              {u && (
                <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
                  <input type="checkbox" className="size-4 accent-marque-600" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Compte actif (décoché : la personne ne
                  peut plus se connecter)
                </label>
              )}
            </div>
            {!u && <p className="text-[12px] text-zinc-500">Son code personnel (12 caractères) est créé avec le compte et s’affiche juste après.</p>}
          </div>
        )}
      </div>

      <div className="mt-5 flex items-center justify-end gap-2 border-t border-zinc-100 pt-4">
        <span className="mr-auto truncate text-[12px] text-zinc-500">
          Rôle : <b className="font-medium text-encre">{libelleRole}</b>
        </span>
        {u ? (
          <>
            <Bouton onClick={fermer}>Annuler</Bouton>
            <Bouton variante="principal" chargement={envoi} onClick={() => void ok()}>
              Enregistrer
            </Bouton>
          </>
        ) : (
          <>
            {i === 0 ? <Bouton onClick={fermer}>Annuler</Bouton> : <Bouton onClick={() => aller(etapes[i - 1])}>Retour</Bouton>}
            {derniere ? (
              <Bouton variante="principal" chargement={envoi} onClick={() => void ok()}>
                Créer le compte
              </Bouton>
            ) : (
              <Bouton variante="principal" onClick={() => aller(etapes[i + 1])}>
                Suivant
              </Bouton>
            )}
          </>
        )}
      </div>
    </Modale>
  );
}

/** Le code personnel d'un compte qui vient d'être créé : montré une fois, à remettre en main propre. */
export function CodeDuNouveauCompte({ compte, fermer }: { compte: { nom: string; code: string } | null; fermer: () => void }) {
  return (
    <Modale titre="Compte créé : son code personnel" ouverte={!!compte} fermer={fermer}>
      {compte && (
        <div className="space-y-3 text-[13px] text-zinc-600">
          <p>
            Remettez à <strong>{compte.nom}</strong> son mot de passe et ce code, en main propre. Il lui faudra les deux, avec son e-mail, pour se connecter.
          </p>
          <div className="rounded-2xl bg-zinc-100 py-4 text-center font-mono text-[22px] tracking-[0.2em] text-encre">{compte.code}</div>
          <p className="text-[12px] text-zinc-500">Vous pourrez le revoir plus tard (« Voir le code » dans Administration › Utilisateurs), après avoir confirmé votre mot de passe et votre code.</p>
          <div className="flex justify-end">
            <Bouton variante="principal" onClick={fermer}>
              C’est noté
            </Bouton>
          </div>
        </div>
      )}
    </Modale>
  );
}
