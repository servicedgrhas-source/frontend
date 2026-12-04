"use client";

import { SaisieMotDePasse } from "@/components/mot-de-passe";
import { KeyRound, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useCodesPersonnels } from "@/components/codes-personnels";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, Carte, Champ, Chargement, EnTete, Liste, Modale, Saisie, Tableau } from "@/components/ui";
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

function EditionUtilisateur({ u, fermer, apres }: { u: Utilisateur | null; fermer: () => void; apres: (cree?: { nom: string; code?: string }) => void }) {
  const { refs, profil } = useSession();
  const structures = useApi<StructureCourte[]>("/structures");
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
  const [erreur, setErreur] = useState<string | null>(null);

  async function ok() {
    const corps = {
      ...f,
      departementId: f.departementId ? Number(f.departementId) : null,
      structureId: f.structureId ? Number(f.structureId) : null,
      motDePasse: f.motDePasse || undefined,
      finAcces: f.finAcces || null,
    };
    try {
      if (u) {
        await api.put(`/utilisateurs/${u.id}`, corps);
        apres();
      } else apres(await api.post<{ nom: string; code?: string }>("/utilisateurs", corps));
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  return (
    <Modale titre={u ? `Modifier – ${u.nom}` : "Nouvel utilisateur"} ouverte fermer={fermer}>
      <div className="grid grid-cols-2 gap-3">
        {erreur && <div className="col-span-2"><Alerte>{erreur}</Alerte></div>}
        <Champ libelle="Nom complet">
          <Saisie value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} />
        </Champ>
        <Champ libelle="Initiales" aide="Traçabilité des lignes traitées">
          <Saisie value={f.initiales} onChange={(e) => setF({ ...f, initiales: e.target.value })} />
        </Champ>
        <Champ libelle="E-mail" className="col-span-2">
          <Saisie type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Champ>
        <Champ libelle="Rôle">
          <Liste
            value={f.role}
            onChange={(e) => setF({ ...f, role: e.target.value as Role })}
            options={Object.entries(ROLES)
              .filter(([k]) => (profil.role === "ADMIN" || k !== "ADMIN") && (k !== "RECENSEUR" || f.role === "RECENSEUR"))
              .map(([k, v]) => ({ valeur: k, libelle: v }))}
          />
        </Champ>
        <Champ libelle="Département (DDEPPSA)">
          <Liste value={f.departementId} onChange={(e) => setF({ ...f, departementId: e.target.value })} vide="—" options={refs.departements.map((d) => ({ valeur: d.id, libelle: d.nom }))} />
        </Champ>
        <Champ
          libelle="Structure (organigramme)"
          aide={
            f.role === "STRUCTURE"
              ? "Obligatoire : l’école, l’inspection ou le service de la personne. Sans structure, elle ne voit aucun dossier."
              : ["AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES"].includes(f.role)
                ? "Son bureau, son service ou sa direction. Laissée vide, la personne peut agir à l’étape de tous les bureaux (ou services) de son rôle."
                : "Là où la personne vise et donne son avis dans le circuit des demandes."
          }
          className="col-span-2"
        >
          <Liste
            value={f.structureId}
            onChange={(e) => setF({ ...f, structureId: e.target.value })}
            vide="— Aucune (selon le rôle) —"
            options={(structures.donnees ?? []).map((s) => ({ valeur: s.id, libelle: `${s.sigle}${s.nom !== s.sigle ? ` – ${s.nom}` : ""}` }))}
          />
        </Champ>
        {f.role === "VISITEUR" && (
          <div className="col-span-2">
            <Alerte ton="bleu">
              Un visiteur consulte seulement, sans rien enregistrer, imprimer ni télécharger. Il ne voit aucune rubrique tant que vous ne lui en ouvrez pas en « Lecture seule » dans Administration › Droits par rubrique.
            </Alerte>
          </div>
        )}
        <Champ
          libelle="Fin d’accès (facultatif)"
          aide={f.role === "VISITEUR" ? "Dernier jour où il peut se connecter (fin de mission, d’audit…). Vide : sans fin." : "Dernier jour où ce compte peut se connecter. Vide : sans fin."}
          className="col-span-2"
        >
          <Saisie type="date" value={f.finAcces} onChange={(e) => setF({ ...f, finAcces: e.target.value })} />
        </Champ>
        <Champ libelle={u ? "Nouveau mot de passe (facultatif)" : "Mot de passe"} aide="8 caractères minimum" className="col-span-2">
          <SaisieMotDePasse autoComplete="new-password" value={f.motDePasse} onChange={(e) => setF({ ...f, motDePasse: e.target.value })} />
        </Champ>
        {u && (
          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Compte actif
          </label>
        )}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton variante="principal" onClick={ok}>Enregistrer</Bouton>
      </div>
    </Modale>
  );
}
