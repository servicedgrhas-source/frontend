"use client";

import { Building2, ChevronDown, KeyRound, MoreHorizontal, Search, ShieldCheck, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCodesPersonnels } from "@/components/codes-personnels";
import { CodeDuNouveauCompte, EditionUtilisateur, roleCourt, type Utilisateur } from "@/components/comptes/edition-utilisateur";
import { filtrerSouple } from "@/components/liste-cherchable";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Bouton, Chargement, EnTete, Modale, Segments, cx } from "@/components/ui";
import { api, useApi, type Role } from "@/lib/api";
import { peut } from "@/lib/libelles";
import { preparer } from "@/lib/recherche-souple";

const dateFr = (d: string) => d.split("-").reverse().join("/");
/** L'accès s'arrête le soir du dernier jour. */
const accesTermine = (u: Utilisateur) => !!u.finAcces && u.finAcces < new Date().toLocaleDateString("en-CA");
const estBloque = (u: Utilisateur) => !!u.bloqueJusqua && new Date(u.bloqueJusqua).getTime() > Date.now();
/** Rôles de la DGRHAS qui travaillent dans un bureau, un service ou une direction. */
const ROLES_BUREAU: Role[] = ["AGENT", "CHEF_SERVICE", "DIRECTEUR", "BUREAU_ETUDES"];
const sansBureau = (u: Utilisateur) => u.actif && ROLES_BUREAU.includes(u.role) && !u.structureId;

/** Couleur du rond de chaque compte, par famille de rôle. */
const teinte = (r: Role) =>
  ["DG", "ADMIN"].includes(r)
    ? "bg-nuit text-white"
    : ["DDEPPSA", "STRUCTURE"].includes(r)
      ? "bg-sky-100 text-sky-800"
      : ["VISITEUR"].includes(r)
        ? "bg-or-100 text-or-800"
        : ["INFORMATIQUE", "CABINET"].includes(r)
          ? "bg-zinc-200 text-zinc-700"
          : "bg-marque-100 text-marque-800";
const initialesDe = (nom: string) =>
  nom
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join("");

interface StructureCourte {
  id: number;
  type: string;
  sigle: string;
  nom: string;
}

type Filtre = "tous" | "actifs" | "desactives" | "sansCode" | "sansBureau" | "bloques";

/**
 * Administration › Utilisateurs : les comptes en cartes, avec une recherche souple (DG, 05/12/2026 :
 * « au lieu d'afficher les users en ligne, des cards bien stylisées, 3 ou 4 par ligne »). Les comptes
 * des structures se créent depuis l'organigramme ; ici, les autres (visiteur, informatique…).
 */
export default function Utilisateurs() {
  const { profil, refs } = useSession();
  const users = useApi<Utilisateur[]>(peut.administrer(profil.role) ? "/utilisateurs" : null);
  const structures = useApi<StructureCourte[]>(peut.administrer(profil.role) ? "/structures" : null);
  // Compte Informatique : les comptes se consultent seulement ; il ne gère que son propre code (DG, 08/11/2026)
  const gere = peut.modifierConfiguration(profil.role);
  const droits = useApi<{ rolesPerso?: Record<string, { libelle: string }>; attributions?: Record<string, string> }>(gere ? "/droits" : null);
  // « ?nouveau=1 » (raccourci de la page des droits) : la fiche de création s’ouvre tout de suite
  const [edition, setEdition] = useState<Utilisateur | "nouveau" | null>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("nouveau") ? "nouveau" : null,
  );
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [codeNouveau, setCodeNouveau] = useState<{ nom: string; code: string } | null>(null);
  const [aDeconnecter, setADeconnecter] = useState<Utilisateur | null>(null);
  // Suppression définitive d'un compte déjà désactivé (12/12/2026)
  const [aSupprimer, setASupprimer] = useState<Utilisateur | null>(null);
  const [suppression, setSuppression] = useState(false);
  async function supprimer(u: Utilisateur) {
    setSuppression(true);
    try {
      await api.delete(`/utilisateurs/${u.id}`);
      setMessage({ ton: "vert", texte: `Le compte de ${u.nom} est supprimé. Le journal garde ce qu’il a fait.` });
      users.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setSuppression(false);
      setASupprimer(null);
    }
  }
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("actifs");
  const [menu, setMenu] = useState<string | null>(null);
  // Un clic ailleurs ferme le petit menu « … » d'une carte
  useEffect(() => {
    if (!menu) return;
    const f = () => setMenu(null);
    window.addEventListener("click", f);
    return () => window.removeEventListener("click", f);
  }, [menu]);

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

  const parStructure = useMemo(() => new Map((structures.donnees ?? []).map((s) => [s.id, s])), [structures.donnees]);
  const nomRole = (u: Utilisateur) => {
    const code = droits.donnees?.attributions?.[u.id];
    return (code && droits.donnees?.rolesPerso?.[code]?.libelle) || roleCourt(u.role);
  };
  const ou = (u: Utilisateur) => {
    const s = u.structureId ? parStructure.get(u.structureId) : undefined;
    const d = refs.departements.find((x) => x.id === u.departementId)?.nom;
    return { sigle: s?.sigle ?? null, nom: s?.nom ?? null, departement: d ?? null };
  };
  const tous = users.donnees ?? [];
  const prepares = useMemo(
    () =>
      tous.map((u) => {
        const o = ou(u);
        const texte = [u.nom, u.email, nomRole(u), o.sigle, o.nom, o.departement].filter(Boolean).join(" ");
        return { item: u, prepare: preparer(texte), texte };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tous, parStructure, droits.donnees],
  );
  const compte = (f: Filtre) => tous.filter(PAR_FILTRE[f]).length;
  const trouves = filtrerSouple(q, prepares)
    .filter(PAR_FILTRE[filtre])
    // Sans recherche : par nom ; avec : du plus ressemblant au moins
    .sort((a, b) => (q.trim() ? 0 : a.nom.localeCompare(b.nom, "fr")));

  if (!peut.administrer(profil.role)) return <Alerte>Accès réservé au DG et à l’administrateur.</Alerte>;

  const nbSansBureau = compte("sansBureau");
  const nbSansCode = compte("sansCode");
  const nbBloques = compte("bloques");

  return (
    <div className="space-y-4">
      <EnTete
        titre="Utilisateurs"
        sousTitre="Un compte par personne : son rôle, sa structure, son code personnel. Le compte d’un chef de bureau, d’école, d’inspection ou de service se crée depuis l’organigramme, sur sa structure."
        actions={
          gere ? (
            <div className="flex flex-wrap gap-2">
              <Link
                href="/administration/droits"
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 py-2 text-[13px] font-medium text-encre hover:border-marque-300 [&>svg]:size-4"
              >
                <ShieldCheck /> Droits par rubrique
              </Link>
              <Link
                href="/administration/organigramme"
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 py-2 text-[13px] font-medium text-encre hover:border-marque-300 [&>svg]:size-4"
              >
                <Building2 /> Comptes des structures
              </Link>
              {/* Les codes de tous les comptes : en haut, sans défiler toute la liste (05/12/2026) */}
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menu === "codes"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenu(menu === "codes" ? null : "codes");
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 py-2 text-[13px] font-medium text-encre hover:border-marque-300 [&>svg]:size-4"
                >
                  <KeyRound /> Codes personnels <ChevronDown className="text-zinc-400" />
                </button>
                {menu === "codes" && (
                  <div role="menu" className="absolute top-11 right-0 z-30 w-72 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-zinc-200" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(null);
                        codes.demander({ action: "voir", libelle: "Les codes de tous les comptes (sauf le vôtre) vont s’afficher." });
                      }}
                      className="block w-full cursor-pointer px-3.5 py-2 text-left hover:bg-zinc-50"
                    >
                      <span className="block text-[13px] font-medium text-encre">Voir tous les codes</span>
                      <span className="block text-[11px] text-zinc-500">Pour les remettre aux personnes</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(null);
                        codes.demander({ action: "regenerer", libelle: "Un nouveau code de 12 caractères sera créé pour tous les comptes, sauf le vôtre." });
                      }}
                      className="block w-full cursor-pointer px-3.5 py-2 text-left hover:bg-zinc-50"
                    >
                      <span className="block text-[13px] font-medium text-rouge-600">Régénérer les codes de tous les comptes</span>
                      <span className="block text-[11px] text-zinc-500">Les anciens codes ne marchent plus</span>
                    </button>
                  </div>
                )}
              </div>
              <Bouton variante="principal" onClick={() => setEdition("nouveau")}>
                <UserPlus /> Ajouter un utilisateur
              </Bouton>
            </div>
          ) : undefined
        }
      />
      <Annonce ton={message?.ton} fermer={() => setMessage(null)}>
        {message?.texte}
      </Annonce>

      {/* Ce qui demande une action : une phrase, et le filtre qui montre les comptes concernés */}
      {gere && (nbSansBureau > 0 || nbSansCode > 0) && (
        <div className="flex flex-wrap gap-2 text-[13px]">
          {nbSansBureau > 0 && (
            <button type="button" onClick={() => setFiltre("sansBureau")} className="cursor-pointer rounded-xl bg-or-50 px-3 py-2 text-left text-or-800 ring-1 ring-or-200 hover:bg-or-100">
              <b>{nbSansBureau} compte(s) de la DGRHAS sans bureau</b> : ils agissent à l’étape de tous les bureaux. Les voir →
            </button>
          )}
          {nbSansCode > 0 && (
            <button type="button" onClick={() => setFiltre("sansCode")} className="cursor-pointer rounded-xl bg-or-50 px-3 py-2 text-left text-or-800 ring-1 ring-or-200 hover:bg-or-100">
              <b>{nbSansCode} compte(s) sans code personnel</b> : créez leur code. Les voir →
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-zinc-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Chercher un nom, un e-mail, un rôle, une structure, un département…"
            aria-label="Chercher un compte"
            className="w-full rounded-2xl border border-zinc-200 bg-white py-2.5 pr-9 pl-10 text-[13px] shadow-doux outline-none placeholder:text-zinc-400 focus:border-marque-400"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Effacer" className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer rounded-full p-0.5 text-zinc-400 hover:bg-zinc-100">
              <X className="size-4" />
            </button>
          )}
        </div>
        <Segments
          valeur={filtre}
          changer={setFiltre}
          options={[
            { valeur: "actifs" as Filtre, libelle: `Actifs (${compte("actifs")})` },
            { valeur: "desactives" as Filtre, libelle: `Désactivés (${compte("desactives")})` },
            ...(nbBloques ? [{ valeur: "bloques" as Filtre, libelle: `Bloqués (${nbBloques})` }] : []),
            ...(nbSansCode ? [{ valeur: "sansCode" as Filtre, libelle: `Sans code (${nbSansCode})` }] : []),
            ...(nbSansBureau ? [{ valeur: "sansBureau" as Filtre, libelle: `Sans bureau (${nbSansBureau})` }] : []),
            { valeur: "tous" as Filtre, libelle: `Tous (${tous.length})` },
          ]}
        />
      </div>

      {!users.donnees ? (
        <Chargement />
      ) : !trouves.length ? (
        <p className="rounded-2xl border border-dashed border-zinc-200 p-6 text-center text-[13px] text-zinc-500">
          Aucun compte{q.trim() ? ` pour « ${q.trim()} »` : ""} dans ce filtre.{" "}
          {filtre !== "tous" && (
            <button type="button" className="cursor-pointer font-medium text-marque-700 hover:underline" onClick={() => setFiltre("tous")}>
              Chercher dans tous les comptes
            </button>
          )}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {trouves.map((u) => {
            const o = ou(u);
            const moi = u.id === profil.id;
            const actions: { libelle: string; faire: () => void; ton?: "rouge" }[] = [];
            if (gere || moi) {
              if (u.aCode) actions.push({ libelle: "Voir le code", faire: () => codes.demander({ action: "voir", ids: [u.id], libelle: `Le code de ${u.nom} va s’afficher.` }) });
              actions.push({
                libelle: u.aCode ? "Nouveau code" : "Créer le code",
                faire: () => codes.demander({ action: "regenerer", ids: [u.id], libelle: u.aCode ? `Un nouveau code va remplacer celui de ${u.nom}.` : `Un code personnel va être créé pour ${u.nom}.` }),
              });
            }
            if (gere) {
              if (estBloque(u)) actions.push({ libelle: "Débloquer", faire: () => void action(`/utilisateurs/${u.id}/debloquer`, `${u.nom} peut de nouveau se connecter.`) });
              if (u.actif) actions.push({ libelle: "Fermer ses sessions", faire: () => setADeconnecter(u) });
              // Désactiver / réactiver (04/12/2026) : un administrateur, seulement par le compte de départ ou le DG (vérifié par le serveur)
              if (!moi)
                actions.push({
                  libelle: u.actif ? "Désactiver le compte" : "Réactiver le compte",
                  ton: u.actif ? "rouge" : undefined,
                  faire: () =>
                    (u.actif ? confirm(`Désactiver le compte de ${u.nom} ? Il ne pourra plus se connecter et ses sessions ouvertes se ferment.`) : true) &&
                    void action(`/utilisateurs/${u.id}/actif`, u.actif ? `Compte de ${u.nom} désactivé.` : `Compte de ${u.nom} réactivé.`, { actif: !u.actif }),
                });
              if (!moi && !u.actif) actions.push({ libelle: "Supprimer définitivement", ton: "rouge", faire: () => setASupprimer(u) });
            }
            return (
              <article
                key={u.id}
                className={cx(
                  "group relative flex flex-col rounded-2xl border bg-white p-4 shadow-doux transition hover:-translate-y-0.5 hover:border-marque-200 hover:shadow-md",
                  u.actif ? "border-zinc-200" : "border-zinc-200 bg-zinc-50/70",
                )}
              >
                <div className="flex items-start gap-3">
                  <span className={cx("relative flex size-11 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold", teinte(u.role), !u.actif && "opacity-50")}>
                    {initialesDe(u.nom)}
                    <span
                      className={cx("absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-white", u.actif && !accesTermine(u) ? "bg-marque-500" : "bg-zinc-300")}
                      title={u.actif ? "Actif" : "Désactivé"}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cx("truncate text-[14px] font-semibold", u.actif ? "text-encre" : "text-zinc-500")} title={u.nom}>
                      {u.nom}
                      {moi && <span className="ml-1.5 text-[11px] font-normal text-zinc-400">(vous)</span>}
                    </p>
                    <p className="truncate text-[12px] text-zinc-500" title={u.email}>
                      {u.email}
                    </p>
                  </div>
                  {actions.length > 0 && (
                    <div className="relative">
                      <button
                        type="button"
                        aria-label={`Autres actions pour ${u.nom}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenu(menu === u.id ? null : u.id);
                        }}
                        className="cursor-pointer rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-encre"
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                      {menu === u.id && (
                        <div className="absolute top-8 right-0 z-20 w-52 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-zinc-200" onClick={(e) => e.stopPropagation()}>
                          {actions.map((a) => (
                            <button
                              key={a.libelle}
                              type="button"
                              onClick={() => {
                                setMenu(null);
                                a.faire();
                              }}
                              className={cx("block w-full cursor-pointer px-3.5 py-2 text-left text-[13px] hover:bg-zinc-50", a.ton === "rouge" ? "text-rouge-600" : "text-encre")}
                            >
                              {a.libelle}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-3 space-y-1.5 text-[12px]">
                  <span className="inline-flex max-w-full rounded-full bg-zinc-100 px-2.5 py-1 font-medium text-encre">
                    <span className="truncate">{nomRole(u)}</span>
                  </span>
                  <p className="flex items-center gap-1.5 text-zinc-600">
                    <Building2 className="size-3.5 shrink-0 text-zinc-400" />
                    <span className="truncate" title={o.nom ?? undefined}>
                      {o.sigle ?? (sansBureau(u) || u.role === "STRUCTURE" ? <span className="text-or-700">sans structure</span> : (o.departement ?? "Tout le système"))}
                      {o.sigle && o.departement ? <span className="text-zinc-400"> · {o.departement}</span> : null}
                    </span>
                  </p>
                </div>

                {/* Seulement ce qui sort de l'ordinaire */}
                {(!u.actif || estBloque(u) || u.finAcces || !u.aCode) && (
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-medium">
                    {!u.actif && <span className="rounded-full bg-rouge-100 px-2 py-0.5 text-rouge-600">Désactivé</span>}
                    {estBloque(u) && (
                      <span className="rounded-full bg-rouge-100 px-2 py-0.5 text-rouge-600">
                        Bloqué jusqu’à {new Date(u.bloqueJusqua!).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    )}
                    {u.finAcces &&
                      (accesTermine(u) ? (
                        <span className="rounded-full bg-rouge-100 px-2 py-0.5 text-rouge-600">Accès terminé le {dateFr(u.finAcces)}</span>
                      ) : (
                        <span className="rounded-full bg-or-100 px-2 py-0.5 text-or-700">Accès jusqu’au {dateFr(u.finAcces)}</span>
                      ))}
                    {!u.aCode && u.actif && <span className="rounded-full bg-or-100 px-2 py-0.5 text-or-700">Sans code personnel</span>}
                  </div>
                )}

                <div className="min-h-4 flex-1" />
                {gere && (
                  <div className="flex items-center gap-1 border-t border-zinc-100 pt-3">
                    <Bouton variante="discret" onClick={() => setEdition(u)}>
                      Modifier
                    </Bouton>
                    {!["ADMIN", "DG"].includes(u.role) && (
                      <Link
                        href={`/administration/droits?personne=${u.id}`}
                        title="Ce que cette personne voit et peut faire, rubrique par rubrique"
                        className="inline-flex items-center rounded-full px-3 py-1.5 text-[13px] font-medium text-marque-700 hover:bg-marque-50"
                      >
                        Droits
                      </Link>
                    )}
                    {!u.actif && !moi && (
                      <Bouton variante="discret" className="text-rouge-600 hover:bg-rouge-100" onClick={() => setASupprimer(u)}>
                        Supprimer
                      </Bouton>
                    )}
                    {u.aCode && <KeyRound className="ml-auto size-3.5 text-marque-600" aria-label="A son code personnel" />}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {codes.modales}
      <Modale titre="Fermer ses sessions ?" ouverte={!!aDeconnecter} fermer={() => setADeconnecter(null)}>
        {aDeconnecter && (
          <div className="space-y-4 text-[13px] leading-relaxed text-zinc-600">
            <p>
              {aDeconnecter.id === profil.id ? (
                <>
                  Vos sessions ouvertes sur les <strong>autres</strong> postes seront fermées ; celle-ci reste ouverte.
                </>
              ) : (
                <>
                  Toutes les sessions ouvertes de <strong>{aDeconnecter.nom}</strong> seront fermées tout de suite, sur tous les postes. Son compte reste actif : il pourra se reconnecter avec
                  son mot de passe et son code.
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
      <Modale titre="Supprimer ce compte ?" ouverte={!!aSupprimer} fermer={() => !suppression && setASupprimer(null)}>
        {aSupprimer && (
          <div className="space-y-4 text-[13px] leading-relaxed text-zinc-600">
            <p>
              Le compte de <strong className="text-encre">{aSupprimer.nom}</strong> ({aSupprimer.email}) sera supprimé <strong>définitivement</strong> : il ne pourra plus être réactivé. Pour
              redonner un accès à cette personne, il faudra lui créer un nouveau compte.
            </p>
            <p className="text-[12px] text-zinc-500">Le journal garde tout ce que ce compte a fait, sous son nom. Ses droits personnels et ses délégations sont retirés.</p>
            <div className="flex justify-end gap-2">
              <Bouton disabled={suppression} onClick={() => setASupprimer(null)}>
                Annuler
              </Bouton>
              <Bouton variante="danger" disabled={suppression} onClick={() => void supprimer(aSupprimer)}>
                {suppression ? "Suppression…" : "Supprimer définitivement"}
              </Bouton>
            </div>
          </div>
        )}
      </Modale>
      <CodeDuNouveauCompte compte={codeNouveau} fermer={() => setCodeNouveau(null)} />
      {edition && (
        <EditionUtilisateur
          u={edition === "nouveau" ? null : edition}
          fermer={() => setEdition(null)}
          apres={(cree) => {
            setEdition(null);
            users.recharger();
            droits.recharger();
            if (cree?.code) setCodeNouveau({ nom: cree.nom, code: cree.code });
          }}
        />
      )}
    </div>
  );
}

const PAR_FILTRE: Record<Filtre, (u: Utilisateur) => boolean> = {
  tous: () => true,
  actifs: (u) => u.actif,
  desactives: (u) => !u.actif,
  sansCode: (u) => u.actif && !u.aCode,
  sansBureau,
  bloques: estBloque,
};
