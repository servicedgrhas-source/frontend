"use client";

import { SaisieMotDePasse } from "@/components/mot-de-passe";
import { KeyRound, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useCodesPersonnels } from "@/components/codes-personnels";
import { useSession } from "@/components/session";
import { ChoixStructure, type StructureCourte as StructureOrganigramme } from "@/components/recensement/commun";
import { Alerte, Annonce, Badge, Bouton, Carte, Champ, Chargement, EnTete, Liste, Modale, Saisie, Tableau, cx } from "@/components/ui";
import { api, useApi, type Role } from "@/lib/api";
import { peut, ROLES } from "@/lib/libelles";

interface Utilisateur {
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

const dateFr = (d: string) => d.split("-").reverse().join("/");
/** L'accès s'arrête le soir du dernier jour. */
const accesTermine = (u: Utilisateur) => !!u.finAcces && u.finAcces < new Date().toLocaleDateString("en-CA");

const estBloque = (u: Utilisateur) => !!u.bloqueJusqua && new Date(u.bloqueJusqua).getTime() > Date.now();

interface StructureCourte {
  id: number;
  type: string;
  sigle: string;
  nom: string;
}

/** Administration › Utilisateurs : les comptes, leurs rôles, leurs codes personnels et leurs sessions. */
export default function Utilisateurs() {
  const { profil, refs } = useSession();
  const users = useApi<Utilisateur[]>(peut.administrer(profil.role) ? "/utilisateurs" : null);
  const structures = useApi<StructureCourte[]>(peut.administrer(profil.role) ? "/structures" : null);
  // « ?nouveau=1 » (raccourci de la page des droits) : la fiche de création s’ouvre tout de suite
  const [edition, setEdition] = useState<Utilisateur | "nouveau" | null>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("nouveau") ? "nouveau" : null,
  );
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [codeNouveau, setCodeNouveau] = useState<{ nom: string; code: string } | null>(null);
  const [aDeconnecter, setADeconnecter] = useState<Utilisateur | null>(null);

  async function action(chemin: string, reussite: string, corps?: unknown) {
    try {
      await api.post(chemin, corps);
      setMessage({ ton: "vert", texte: reussite });
      users.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    }
  }
  const codes = useCodesPersonnels(() => users.recharger());
  // Compte Informatique : les comptes se consultent seulement ; il ne gère que son propre code (DG, 08/11/2026)
  const gere = peut.modifierConfiguration(profil.role);

  if (!peut.administrer(profil.role)) return <Alerte>Accès réservé au DG et à l’administrateur.</Alerte>;

  return (
    <div className="space-y-4">
      <EnTete
        titre="Utilisateurs"
        sousTitre="Un compte par personne : son rôle, son département ou sa structure, son code personnel. Les réglages des notes et des calculs sont dans « Administration › Paramètres »."
      />
      <Annonce ton={message?.ton} fermer={() => setMessage(null)}>{message?.texte}</Annonce>

      {gere &&
        (() => {
          const sansBureau = (users.donnees ?? []).filter((u) => u.actif && ["AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES"].includes(u.role) && !u.structureId);
          return sansBureau.length ? (
            <Alerte ton="jaune">
              <strong>{sansBureau.length} compte(s) de la DGRHAS ne sont rattachés à aucun bureau</strong> : {sansBureau.map((u) => u.nom).join(", ")}. Pour les
              demandes de mutation, un compte sans structure peut agir à l’étape de <strong>tous</strong> les bureaux (chef de bureau), de tous les services (chef
              de service) ou de la DRSC, selon son rôle. Ouvrez chaque compte (« Modifier ») et choisissez sa structure : ensuite, chacun n’agit qu’à sa propre
              étape.
            </Alerte>
          ) : null;
        })()}
      {peut.administrer(profil.role) && (
      <Carte
        titre="Utilisateurs"
        actions={
          !gere ? undefined : (
          <div className="flex flex-wrap gap-2">
            <Bouton onClick={() => codes.demander({ action: "regenerer", libelle: "Un nouveau code de 12 caractères sera créé pour tous les comptes, sauf le vôtre." })}>
              <KeyRound /> Régénérer les codes de tous les comptes
            </Bouton>
            <Bouton onClick={() => codes.demander({ action: "voir", libelle: "Les codes de tous les comptes (sauf le vôtre) vont s’afficher." })}>Voir tous les codes</Bouton>
            <Link
              href="/administration/droits"
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 py-2 text-[13px] font-medium text-encre hover:border-marque-300 [&>svg]:size-4"
            >
              <ShieldCheck /> Droits par rubrique
            </Link>
            <Bouton variante="principal" onClick={() => setEdition("nouveau")}>Ajouter un utilisateur</Bouton>
          </div>
          )
        }
      >
        {gere && (users.donnees ?? []).some((u) => u.actif && !u.aCode) && (
          <div className="mb-3">
            <Alerte ton="jaune">
              <strong>{(users.donnees ?? []).filter((u) => u.actif && !u.aCode).length} compte(s) sans code personnel</strong> : ils se connectent encore avec l’e-mail et
              le mot de passe seulement. Générez leur code (bouton « Code » de la ligne, ou « Régénérer les codes de tous les comptes ») et remettez-le leur.
            </Alerte>
          </div>
        )}
        {!users.donnees ? (
          <Chargement />
        ) : (
          <Tableau>
            <thead>
              <tr>
                <th>Nom</th>
                <th>E-mail</th>
                <th>Initiales</th>
                <th>Rôle</th>
                <th>Département · structure</th>
                <th>État</th>
                <th>Code personnel</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.donnees.map((u) => (
                <tr key={u.id}>
                  <td className="font-medium">{u.nom}</td>
                  <td>{u.email}</td>
                  <td>{u.initiales}</td>
                  <td>{ROLES[u.role]}</td>
                  <td>
                    {refs.departements.find((d) => d.id === u.departementId)?.nom ?? "—"}
                    {u.structureId ? (
                      <div className="text-[11px] text-zinc-500">{structures.donnees?.find((s) => s.id === u.structureId)?.sigle ?? "…"}</div>
                    ) : ["AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES", "STRUCTURE"].includes(u.role) ? (
                      <div className="text-[11px] text-or-700">sans structure</div>
                    ) : null}
                  </td>
                  <td>
                    {u.actif ? <Badge ton="vert">Actif</Badge> : <Badge ton="rouge">Désactivé</Badge>}
                    {u.finAcces && (
                      <div className="mt-1">
                        {accesTermine(u) ? <Badge ton="rouge">Accès terminé le {dateFr(u.finAcces)}</Badge> : <Badge ton="jaune">Accès jusqu’au {dateFr(u.finAcces)}</Badge>}
                      </div>
                    )}
                    {estBloque(u) && (
                      <div className="mt-1">
                        <Badge ton="rouge">
                          Bloqué jusqu’à {new Date(u.bloqueJusqua!).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                        </Badge>
                      </div>
                    )}
                  </td>
                  <td>
                    {u.aCode ? <Badge ton="vert">Oui</Badge> : <Badge ton="jaune">Pas encore</Badge>}
                    {u.codeCreeLe && <div className="text-[11px] text-zinc-400">depuis le {new Date(u.codeCreeLe).toLocaleDateString("fr-FR")}</div>}
                  </td>
                  <td>
                    <div className="flex flex-wrap justify-end gap-1">
                      {(gere || u.id === profil.id) && <>
                      {u.aCode && (
                        <Bouton variante="discret" onClick={() => codes.demander({ action: "voir", ids: [u.id], libelle: `Le code de ${u.nom} va s’afficher.` })}>
                          Voir le code
                        </Bouton>
                      )}
                      <Bouton
                        variante="discret"
                        onClick={() =>
                          codes.demander({
                            action: "regenerer",
                            ids: [u.id],
                            libelle: u.aCode ? `Un nouveau code va remplacer celui de ${u.nom}.` : `Un code personnel va être créé pour ${u.nom}.`,
                          })
                        }
                      >
                        {u.aCode ? "Nouveau code" : "Créer le code"}
                      </Bouton>
                      </>}
                      {gere && <>
                      {estBloque(u) && (
                        <Bouton variante="discret" onClick={() => action(`/utilisateurs/${u.id}/debloquer`, `${u.nom} peut de nouveau se connecter.`)}>
                          Débloquer
                        </Bouton>
                      )}
                      {u.actif && (
                        <Bouton variante="discret" onClick={() => setADeconnecter(u)} title="Ferme toutes ses sessions ouvertes (poste perdu, départ…)">
                          Déconnecter
                        </Bouton>
                      )}
                      {/* Désactiver / réactiver (04/12/2026) : un administrateur, seulement par le compte de départ ou le DG (vérifié par le serveur) */}
                      {u.id !== profil.id && (
                        <Bouton
                          variante="discret"
                          onClick={() =>
                            (u.actif ? confirm(`Désactiver le compte de ${u.nom} ? Il ne pourra plus se connecter et ses sessions ouvertes se ferment.`) : true) &&
                            void action(`/utilisateurs/${u.id}/actif`, u.actif ? `Compte de ${u.nom} désactivé.` : `Compte de ${u.nom} réactivé.`, { actif: !u.actif })
                          }
                        >
                          {u.actif ? "Désactiver" : "Réactiver"}
                        </Bouton>
                      )}
                      {!["ADMIN", "DG"].includes(u.role) && (
                        <Link
                          href={`/administration/droits?personne=${u.id}`}
                          title="Ce que cette personne voit et peut faire, rubrique par rubrique"
                          className="inline-flex items-center rounded-full px-3 py-1.5 text-[13px] font-medium text-marque-700 hover:bg-marque-50"
                        >
                          Droits
                        </Link>
                      )}
                      <Bouton variante="discret" onClick={() => setEdition(u)}>Modifier</Bouton>
                      </>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </Carte>
      )}

      {codes.modales}
      <Modale titre="Fermer ses sessions ?" ouverte={!!aDeconnecter} fermer={() => setADeconnecter(null)}>
        {aDeconnecter && (
          <div className="space-y-4 text-[13px] leading-relaxed text-zinc-600">
            <p>
              {aDeconnecter.id === profil.id ? (
                <>Vos sessions ouvertes sur les <strong>autres</strong> postes seront fermées ; celle-ci reste ouverte.</>
              ) : (
                <>
                  Toutes les sessions ouvertes de <strong>{aDeconnecter.nom}</strong> seront fermées tout de suite, sur tous les postes. Son compte reste actif : il
                  pourra se reconnecter avec son mot de passe et son code.
                </>
              )}
            </p>
            <p className="text-[12px] text-zinc-500">Poste perdu ou volé : changez aussi son mot de passe ou son code (« Nouveau code »).</p>
            <div className="flex justify-end gap-2">
              <Bouton onClick={() => setADeconnecter(null)}>Annuler</Bouton>
              <Bouton
                variante="sombre"
                onClick={() => {
                  const u = aDeconnecter;
                  setADeconnecter(null);
                  void action(`/utilisateurs/${u.id}/deconnecter`, u.id === profil.id ? "Vos autres sessions sont fermées." : `Les sessions de ${u.nom} sont fermées.`);
                }}
              >
                Fermer les sessions
              </Bouton>
            </div>
          </div>
        )}
      </Modale>
      <Modale titre="Compte créé : son code personnel" ouverte={!!codeNouveau} fermer={() => setCodeNouveau(null)}>
        {codeNouveau && (
          <div className="space-y-3 text-[13px] text-zinc-600">
            <p>
              Remettez à <strong>{codeNouveau.nom}</strong> son mot de passe et ce code, en main propre. Il lui faudra les deux, avec son e-mail, pour se connecter.
            </p>
            <div className="rounded-2xl bg-zinc-100 py-4 text-center font-mono text-[22px] tracking-[0.2em] text-encre">{codeNouveau.code}</div>
            <p className="text-[12px] text-zinc-500">Vous pourrez le revoir plus tard (bouton « Voir le code »), après avoir confirmé votre mot de passe et votre code.</p>
            <div className="flex justify-end">
              <Bouton variante="principal" onClick={() => setCodeNouveau(null)}>
                C’est noté
              </Bouton>
            </div>
          </div>
        )}
      </Modale>
      {edition && (
        <EditionUtilisateur
          u={edition === "nouveau" ? null : edition}
          fermer={() => setEdition(null)}
          apres={(cree) => {
            setEdition(null);
            users.recharger();
            if (cree?.code) setCodeNouveau({ nom: cree.nom, code: cree.code });
          }}
        />
      )}
    </div>
  );
}

/** Les rôles de la fenêtre « Nouvel utilisateur », rangés comme on les cherche (04/12/2026). */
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
const court = (r: Role) => ROLES[r].replace(/\s*\(.*\)\s*$/, "");
/** Rôles DGRHAS : rattachés à un bureau, un service ou une direction (pas une école). */
const ROLES_CIRCUIT: Role[] = ["AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES", "DG", "SECRETARIAT", "CABINET"];
/** Un mot de passe de 12 caractères, sans caractères qu’on confond (0/O, 1/l). */
function motDePasseAuHasard() {
  const c = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const a = new Uint32Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => c[x % c.length]).join("");
}

function EditionUtilisateur({ u, fermer, apres }: { u: Utilisateur | null; fermer: () => void; apres: (cree?: { nom: string; code?: string }) => void }) {
  const { refs, profil } = useSession();
  const structures = useApi<StructureOrganigramme[]>("/structures");
  // Rôles créés dans Administration › Droits (et celui de ce compte)
  const droits = useApi<{ rolesPerso?: Record<string, { libelle: string; base: Role }>; attributions?: Record<string, string>; peutModifier?: boolean }>("/droits");
  const persos = droits.donnees?.rolesPerso ?? {};
  const [f, setF] = useState({
    nom: u?.nom ?? "",
    email: u?.email ?? "",
    initiales: u?.initiales ?? "",
    role: u?.role ?? ("AGENT" as Role),
    departementId: u?.departementId?.toString() ?? "",
    structureId: u?.structureId?.toString() ?? "",
    motDePasse: "",
    actif: u?.actif ?? true,
    finAcces: u?.finAcces ?? "",
  });
  // undefined : pas encore lu (le rôle créé actuel vient de la configuration des droits)
  const [rolePerso, setRolePerso] = useState<string | undefined>(undefined);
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

  const choisirRole = (r: Role, code = "") => {
    setF({ ...f, role: r, departementId: r === "DDEPPSA" || r === "VISITEUR" ? f.departementId : "", structureId: ["INFORMATIQUE", "ADMIN", "DDEPPSA", "VISITEUR"].includes(r) ? "" : f.structureId });
    setRolePerso(code);
  };
  const roleVisible = (r: Role) => (profil.role === "ADMIN" || r !== "ADMIN") && (r !== "RECENSEUR" || f.role === "RECENSEUR");
  // Structures proposées : les bureaux, services et directions pour la DGRHAS ; tout pour une structure
  const structuresProposees = (structures.donnees ?? []).filter((s) => (ROLES_CIRCUIT.includes(f.role) ? !["ETABLISSEMENT", "INSPECTION"].includes(s.type) : true));
  const avecStructure = !["INFORMATIQUE", "ADMIN", "DDEPPSA", "VISITEUR"].includes(f.role);
  const avecDepartement = f.role === "DDEPPSA" || f.role === "VISITEUR";

  async function ok() {
    setErreur(null);
    if (!f.nom.trim() || !f.email.trim()) return setErreur("Écrivez le nom et l’adresse e-mail.");
    if (f.role === "DDEPPSA" && !f.departementId) return setErreur("Choisissez le département du directeur départemental.");
    if (f.role === "STRUCTURE" && !f.structureId) return setErreur("Choisissez la structure (école, inspection, service…) de ce responsable.");
    if (!u && f.motDePasse.length < 8) return setErreur("Mot de passe : 8 caractères au moins (ou « Créer un mot de passe »).");
    const corps = {
      ...f,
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

  const carte = (actif: boolean) =>
    cx(
      "flex w-full flex-col items-start rounded-xl border px-3 py-2 text-left transition",
      actif ? "border-marque-600 bg-marque-50 ring-1 ring-marque-600" : "border-zinc-200 bg-white hover:border-marque-300",
    );
  const titre = (n: string, t: string) => (
    <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">
      <span className="flex size-5 items-center justify-center rounded-full bg-marque-600 text-[11px] text-white">{n}</span>
      {t}
    </div>
  );

  return (
    <Modale titre={u ? `Modifier le compte – ${u.nom}` : "Nouvel utilisateur"} ouverte fermer={fermer} large>
      <div className="space-y-5">
        {erreur && <Alerte>{erreur}</Alerte>}

        <section>
          {titre("1", "La personne")}
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <Champ libelle="Nom et prénoms">
              <Saisie autoFocus value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder="Ex. MOUKOKO Jean Pierre" />
            </Champ>
            <Champ libelle="Initiales" aide="Sur les lignes qu’elle traite">
              <Saisie value={f.initiales} onChange={(e) => setF({ ...f, initiales: e.target.value })} placeholder={initialesProposees || "MJP"} maxLength={10} />
            </Champ>
            <Champ libelle="Adresse e-mail (pour se connecter)" className="sm:col-span-2">
              <Saisie type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="prenom.nom@exemple.cg" />
            </Champ>
          </div>
        </section>

        <section>
          {titre("2", "Son rôle")}
          <div className="space-y-3">
            {GROUPES_ROLES.map((g) => {
              const roles = g.roles.filter(roleVisible);
              return roles.length ? (
                <div key={g.titre}>
                  <div className="mb-1.5 text-[11px] font-medium text-zinc-400">{g.titre}</div>
                  <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                    {roles.map((r) => (
                      <button key={r} type="button" className={carte(f.role === r && !persoActuel)} onClick={() => choisirRole(r)}>
                        <span className="text-[13px] font-semibold text-encre">{court(r)}</span>
                        <span className="text-[11px] leading-snug text-zinc-500">{AIDE_ROLE[r]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null;
            })}
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-zinc-400">Rôles créés (Administration › Droits)</div>
              {Object.keys(persos).length ? (
                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries(persos).map(([code, r]) => (
                    <button
                      key={code}
                      type="button"
                      disabled={!droits.donnees?.peutModifier}
                      title={droits.donnees?.peutModifier ? undefined : "Un rôle créé se donne par le compte de départ ou le DG."}
                      className={cx(carte(persoActuel === code), "disabled:cursor-not-allowed disabled:opacity-50")}
                      onClick={() => choisirRole(r.base, code)}
                    >
                      <span className="text-[13px] font-semibold text-encre">{r.libelle}</span>
                      <span className="text-[11px] leading-snug text-zinc-500">À partir de « {court(r.base)} »</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-zinc-500">
                  Aucun pour l’instant.{" "}
                  <Link href="/administration/droits" className="font-medium text-marque-700 hover:underline">
                    Créer un rôle
                  </Link>
                </p>
              )}
            </div>
          </div>
        </section>

        {(avecStructure || avecDepartement) && (
          <section>
            {titre("3", "Où elle travaille")}
            <div className="space-y-3">
              {avecDepartement && (
                <Champ libelle={f.role === "DDEPPSA" ? "Département (obligatoire)" : "Département (facultatif : limite ce qu’il voit)"}>
                  <Liste value={f.departementId} onChange={(e) => setF({ ...f, departementId: e.target.value })} vide="— Choisir —" options={refs.departements.map((d) => ({ valeur: d.id, libelle: d.nom }))} />
                </Champ>
              )}
              {avecStructure && (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-zinc-500">
                    {f.role === "STRUCTURE" ? "Sa structure (obligatoire)" : "Son bureau, son service ou sa direction"}
                  </div>
                  {structures.donnees ? (
                    <ChoixStructure structures={structuresProposees} valeur={f.structureId} changer={(id) => setF({ ...f, structureId: id })} vide={f.role === "STRUCTURE" ? null : "Aucune"} />
                  ) : (
                    <Chargement />
                  )}
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {f.role === "STRUCTURE"
                      ? "Sans structure, la personne ne voit aucun dossier."
                      : "Laissée vide, la personne peut agir à l’étape de tous les bureaux (ou services) de son rôle."}
                  </p>
                </div>
              )}
              {f.role === "VISITEUR" && (
                <Alerte ton="bleu">Un visiteur ne voit aucune rubrique tant qu’on ne lui en ouvre pas en « Lecture seule » dans Administration › Droits.</Alerte>
              )}
            </div>
          </section>
        )}

        <section>
          {titre(avecStructure || avecDepartement ? "4" : "3", "Accès")}
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ libelle={u ? "Nouveau mot de passe (facultatif)" : "Mot de passe"} aide="8 caractères au moins">
              <div className="flex gap-2">
                <div className="flex-1">
                  <SaisieMotDePasse autoComplete="new-password" value={f.motDePasse} onChange={(e) => setF({ ...f, motDePasse: e.target.value })} />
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
              {montre && f.motDePasse && <p className="mt-1 text-[12px] text-or-700">À remettre à la personne : <b className="font-mono">{f.motDePasse}</b></p>}
            </Champ>
            <Champ libelle="Dernier jour d’accès (facultatif)" aide={f.role === "VISITEUR" ? "Fin de mission ou d’audit. Vide : sans fin." : "Vide : sans fin."}>
              <Saisie type="date" value={f.finAcces} onChange={(e) => setF({ ...f, finAcces: e.target.value })} />
            </Champ>
            {u && (
              <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
                <input type="checkbox" className="size-4 accent-marque-600" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Compte actif (décoché : la personne ne peut plus se connecter)
              </label>
            )}
          </div>
        </section>
      </div>
      <div className="mt-5 flex items-center justify-end gap-2 border-t border-zinc-100 pt-4">
        <span className="mr-auto text-[12px] text-zinc-500">
          {persoActuel ? `Rôle : ${persos[persoActuel]?.libelle ?? ""}` : `Rôle : ${court(f.role)}`}
        </span>
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton variante="principal" chargement={envoi} onClick={() => void ok()}>
          {u ? "Enregistrer" : "Créer le compte"}
        </Bouton>
      </div>
    </Modale>
  );
}
