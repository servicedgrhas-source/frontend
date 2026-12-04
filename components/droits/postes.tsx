"use client";

import { BookOpenText, Briefcase, Check, Eye, KeyRound, LayoutList, Pencil, ShieldCheck, TriangleAlert, UserPlus, Wand2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Modale, Saisie, cx } from "@/components/ui";
import { api, useApi, type NiveauDroit, type Profil, type Role } from "@/lib/api";
import { ESPACES, rubriquesVisibles } from "@/lib/espaces";
import { ROLES } from "@/lib/libelles";

/** Réglages des droits (le brouillon de la page Droits). */
export interface ReglagesDroits {
  roles: Record<string, Record<string, NiveauDroit>>;
  utilisateurs: Record<string, Record<string, NiveauDroit>>;
  rolesPerso: Record<string, { libelle: string; base: Role; vide?: boolean }>;
  attributions: Record<string, string>;
  gestionnaires: string[];
}

/** Un poste de la DGRHAS (GET /droits/postes) : sa structure, ses attributions, ses comptes. */
export interface Poste {
  structureId: number;
  parentId: number | null;
  sigle: string | null;
  nom: string;
  type: string;
  niveau: number;
  comptes: { id: string; nom: string; email: string; role: Role; actif: boolean }[];
  attribution: {
    intitule: string;
    chef: string;
    texte: string;
    missions: string[];
    limite: string | null;
    base: Role;
    code: string | null;
    libelle: string;
    travaille: string[];
    consulte: string[];
  } | null;
}

/** Libellé de chaque rubrique (adresse → nom dans le menu). */
const LIBELLES_RUBRIQUES = new Map<string, string>([["/", "Tableau de bord"], ...ESPACES.flatMap((e) => e.rubriques.map((r) => [r.href.split("?")[0], r.libelle] as [string, string]))]);
export const libelleRubrique = (h: string) => LIBELLES_RUBRIQUES.get(h) ?? h;

/** La rubrique est-elle visible pour ce rôle du système, sans aucun réglage ? */
function visibleDOrigine(profil: Profil, base: Role, href: string) {
  for (const e of ESPACES)
    for (const r of e.rubriques)
      if (r.href.split("?")[0] === href) return !r.visible || r.visible({ ...profil, role: base, droits: undefined, compteVide: false, sauvegarde: false, rolePerso: null });
  return true;
}

/**
 * Réglage du rôle d'un poste d'après l'arrêté : là où il travaille, son rôle de départ décide (pas de
 * réglage : il garde ses boutons, sans en recevoir d'autres) ; si son rôle de départ ne voit pas la
 * rubrique, elle s'ouvre en lecture seule (jamais plus que son rôle) ; ce qu'il consulte : lecture
 * seule ; tout le reste : masqué. Le tableau de bord reste comme d'origine.
 */
export function reglageDuPoste(profil: Profil, a: NonNullable<Poste["attribution"]>, rubriques: string[], nonOuvrables: string[]) {
  const r: Record<string, NiveauDroit> = {};
  const lectureSeule: string[] = [];
  for (const h of rubriques) {
    if (h === "/") continue;
    if (a.travaille.includes(h) && !nonOuvrables.includes(h)) {
      if (!visibleDOrigine(profil, a.base, h)) {
        r[h] = "LECTURE";
        lectureSeule.push(h);
      }
    } else if (a.consulte.includes(h) && !nonOuvrables.includes(h)) r[h] = "LECTURE";
    else r[h] = "MASQUE";
  }
  return { reglage: r, lectureSeule };
}

const memes = (a: Record<string, NiveauDroit> = {}, b: Record<string, NiveauDroit> = {}) => {
  const k = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...k].every((x) => a[x] === b[x]);
};

/** Droits qui valent pour un rôle (du système ou créé), comme le serveur les calcule. */
export function droitsDuRole(b: ReglagesDroits, code: string, rubriques: string[]) {
  const perso = b.rolesPerso[code];
  if (!perso) return { base: code as Role, droits: { ...(b.roles[code] ?? {}) }, vide: false };
  const depart = perso.vide ? Object.fromEntries(rubriques.map((r) => [r, "MASQUE" as NiveauDroit])) : (b.roles[perso.base] ?? {});
  return { base: perso.base, droits: { ...depart, ...(b.roles[code] ?? {}) }, vide: !!perso.vide };
}

/**
 * « Voir ce que voit ce poste » (DG, 04/12/2026 : « je veux me mettre dans la peau d'un chef de
 * bureau : ce qu'il voit, ce qu'il peut faire, ce qu'il ne peut pas faire ») : son menu, calculé
 * comme pour lui, domaine par domaine.
 */
export function ApercuMenu({ titre, base, droits, vide, fermer, horsDgrhas }: { titre: string; base: Role; droits: Record<string, NiveauDroit>; vide: boolean; fermer: () => void; horsDgrhas?: boolean }) {
  const { profil } = useSession();
  // Rien du compte qui regarde (sa sauvegarde, son rôle créé) : seulement le rôle et les réglages du poste
  const p: Profil = { ...profil, role: base, droits, compteVide: vide, sauvegarde: false, rolePerso: null };
  const domaines = ESPACES.map((e) => ({ e, rubriques: rubriquesVisibles(e, p).filter((r) => !r.interne) })).filter((d) => d.rubriques.length);
  const nb = domaines.reduce((s, d) => s + d.rubriques.length, 0);
  const sansAction = base === "VISITEUR" || horsDgrhas;
  return (
    <Modale titre={`Ce que voit : ${titre}`} ouverte fermer={fermer} large>
      <div className="space-y-4 text-[13px]">
        <p className="text-zinc-600">
          Son menu, tel qu’il l’aura en se connectant : <b>{nb} rubrique(s)</b>. En vert, il y travaille avec les boutons de son rôle de départ (« {ROLES[base]} ») ; en bleu, il lit seulement. Ce qui n’est pas
          ici ne lui apparaît pas, et le serveur le lui refuse.
        </p>
        <div className="flex flex-wrap gap-2 text-[12px]">
          <span className="rounded-full bg-zinc-100 px-3 py-1">{vide || base === "VISITEUR" ? "Accueil" : "Tableau de bord"}</span>
          {!vide && base !== "VISITEUR" && <span className="rounded-full bg-zinc-100 px-3 py-1">Dossiers à traiter (les demandes de son étape)</span>}
          <span className={cx("rounded-full px-3 py-1", sansAction ? "bg-rouge-100 text-rouge-600" : "bg-marque-100 text-marque-700")}>{sansAction ? "N’imprime pas, n’exporte pas" : "Imprime et exporte (DGRHAS)"}</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {domaines.map(({ e, rubriques }) => (
            <div key={e.cle} className="rounded-2xl border border-zinc-200 bg-white p-3">
              <p className="mb-2 flex items-center gap-2 text-[12px] font-semibold tracking-wide text-zinc-500 uppercase">
                <e.icone className="size-4" /> {e.titre}
              </p>
              <ul className="space-y-1">
                {rubriques.map((r) => {
                  const lecture = droits[r.href.split("?")[0]] === "LECTURE" || base === "VISITEUR";
                  return (
                    <li key={r.href} className={cx("flex items-center gap-2 rounded-lg px-2 py-1.5", lecture ? "bg-sky-50 text-sky-800" : "bg-marque-50 text-marque-800")}>
                      {lecture ? <Eye className="size-3.5 shrink-0" /> : <Pencil className="size-3.5 shrink-0" />}
                      <span className="min-w-0 flex-1">{r.libelle}</span>
                      <span className="shrink-0 text-[11px] opacity-80">{lecture ? "lecture seule" : "y travaille"}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {!domaines.length && <p className="text-zinc-500">Aucune rubrique : ce compte ne voit que son accueil.</p>}
        </div>
      </div>
    </Modale>
  );
}

/**
 * Les postes de la DGRHAS (DG, 04/12/2026) : chaque direction, service et bureau de l'arrêté
 * n° 8271, ses attributions, le rôle proposé d'après elles, et le compte du poste.
 */
export function PostesDgrhas({
  brouillon,
  enregistre,
  changer,
  lecture,
  rubriques,
  nonOuvrables,
  reglerALaMain,
  apresCompte,
}: {
  brouillon: ReglagesDroits;
  enregistre: ReglagesDroits;
  changer: (f: (n: ReglagesDroits) => void) => void;
  lecture: boolean;
  rubriques: string[];
  nonOuvrables: string[];
  reglerALaMain: (code: string) => void;
  apresCompte: () => void;
}) {
  const { profil } = useSession();
  const postes = useApi<Poste[]>("/droits/postes");
  const [choisi, setChoisi] = useState<number | null>(null);
  const [apercu, setApercu] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);

  const liste = useMemo(() => postes.donnees ?? [], [postes.donnees]);
  const avecRole = liste.filter((p) => p.attribution?.code);
  if (postes.erreur) return <Alerte>{postes.erreur}</Alerte>;
  if (!postes.donnees) return <p className="text-[13px] text-zinc-500">Chargement des postes…</p>;
  const poste = liste.find((p) => p.structureId === choisi) ?? liste.find((p) => p.attribution?.code) ?? null;

  const etat = (p: Poste) => {
    const a = p.attribution;
    if (!a?.code) return a ? "dg" : "hors";
    if (!brouillon.rolesPerso[a.code]) return "absent";
    const { reglage } = reglageDuPoste(profil, a, rubriques, nonOuvrables);
    const conforme = memes(brouillon.roles[a.code], reglage) && brouillon.rolesPerso[a.code].base === a.base;
    const sauve = !!enregistre.rolesPerso[a.code];
    return !sauve ? "a-enregistrer" : conforme ? "conforme" : "modifie";
  };
  const appliquer = (ps: Poste[]) => {
    const pris = new Map(Object.entries(brouillon.rolesPerso).map(([k, r]) => [r.libelle.toLowerCase(), k]));
    const conflits: string[] = [];
    changer((n) => {
      for (const p of ps) {
        const a = p.attribution;
        if (!a?.code) continue;
        const autre = pris.get(a.libelle.toLowerCase());
        if (autre && autre !== a.code) {
          conflits.push(a.libelle);
          continue;
        }
        n.rolesPerso[a.code] = { libelle: a.libelle, base: a.base };
        n.roles[a.code] = reglageDuPoste(profil, a, rubriques, nonOuvrables).reglage;
      }
    });
    setMessage(
      conflits.length
        ? { ton: "rouge", texte: `Un autre rôle porte déjà ce nom : ${conflits.join(", ")}. Renommez-le, puis recommencez.` }
        : { ton: "vert", texte: `${ps.length > 1 ? `${ps.length} rôles de postes préparés` : "Rôle du poste préparé"} d’après l’arrêté. Cliquez sur « Enregistrer » en bas de la page pour qu’il vaille.` },
    );
  };
  const aEnregistrer = avecRole.filter((p) => etat(p) !== "conforme").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-marque-50/60 px-4 py-3 text-[13px] ring-1 ring-marque-100">
        <BookOpenText className="size-5 shrink-0 text-marque-700" />
        <p className="min-w-60 flex-1 text-zinc-700">
          <b>Arrêté n° 8271/MEPSA-CAB du 21 septembre 2018</b> : {avecRole.length} postes (directions, services, bureaux). Chacun reçoit un rôle à son nom : il travaille dans les rubriques de ses attributions,
          consulte celles qui l’aident, et ne voit pas le reste. Un chef de service a tout ce que font ses bureaux, un directeur tout ce que font ses services.
        </p>
        <Bouton disabled={lecture || !aEnregistrer} onClick={() => appliquer(avecRole.filter((p) => etat(p) !== "conforme"))}>
          <Wand2 className="size-4" /> {aEnregistrer ? `Préparer les ${aEnregistrer} rôle(s) d’après l’arrêté` : "Tous les rôles suivent l’arrêté"}
        </Bouton>
      </div>
      {message && (
        <Alerte ton={message.ton === "vert" ? "vert" : "rouge"}>
          {message.texte}
        </Alerte>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
        <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-zinc-200 bg-white">
          {liste.map((p) => {
            const e = etat(p);
            return (
              <button
                key={p.structureId}
                type="button"
                onClick={() => setChoisi(p.structureId)}
                className={cx(
                  "flex w-full cursor-pointer items-center gap-2 border-b border-zinc-100 py-2 pr-3 text-left text-[13px] last:border-0",
                  poste?.structureId === p.structureId ? "bg-marque-50" : "hover:bg-zinc-50",
                )}
                style={{ paddingLeft: `${12 + p.niveau * 18}px` }}
              >
                <span className={cx("min-w-0 flex-1", p.niveau < 2 && "font-semibold")}>
                  <span className="block truncate text-encre">{p.attribution?.intitule ?? p.nom}</span>
                  <span className="block truncate text-[11px] text-zinc-500">
                    {p.sigle} · {p.attribution ? p.attribution.chef : "hors de l’arrêté"}
                    {p.comptes.length ? ` · ${p.comptes.length} compte(s)` : ""}
                  </span>
                </span>
                {e === "conforme" && <Check className="size-4 shrink-0 text-marque-600" aria-label="Rôle enregistré, conforme à l’arrêté" />}
                {e === "modifie" && <span className="shrink-0 rounded-full bg-or-100 px-2 py-0.5 text-[10px] font-medium text-or-700">réglé à la main</span>}
                {e === "a-enregistrer" && <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-medium text-sky-700">à enregistrer</span>}
                {e === "absent" && <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-500">pas de rôle</span>}
                {e === "hors" && <TriangleAlert className="size-4 shrink-0 text-or-700" aria-label="Pas dans l’arrêté" />}
              </button>
            );
          })}
        </div>
        {poste && (
          <FichePoste
            key={poste.structureId}
            p={poste}
            etat={etat(poste)}
            brouillon={brouillon}
            enregistre={enregistre}
            lecture={lecture}
            appliquer={() => appliquer([poste])}
            reglerALaMain={reglerALaMain}
            voir={(code) => setApercu(code)}
            apresCompte={() => {
              postes.recharger();
              apresCompte();
            }}
            lectureSeule={poste.attribution ? reglageDuPoste(profil, poste.attribution, rubriques, nonOuvrables).lectureSeule : []}
          />
        )}
      </div>
      {apercu &&
        (() => {
          const d = droitsDuRole(brouillon, apercu, rubriques);
          return <ApercuMenu titre={brouillon.rolesPerso[apercu]?.libelle ?? apercu} base={d.base} droits={d.droits} vide={d.vide} fermer={() => setApercu(null)} />;
        })()}
    </div>
  );
}

function FichePoste({
  p,
  etat,
  brouillon,
  enregistre,
  lecture,
  appliquer,
  reglerALaMain,
  voir,
  apresCompte,
  lectureSeule,
}: {
  p: Poste;
  etat: string;
  brouillon: ReglagesDroits;
  enregistre: ReglagesDroits;
  lecture: boolean;
  appliquer: () => void;
  reglerALaMain: (code: string) => void;
  voir: (code: string) => void;
  apresCompte: () => void;
  lectureSeule: string[];
}) {
  const a = p.attribution;
  const [email, setEmail] = useState("");
  const [nom, setNom] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [cree, setCree] = useState<{ email: string; nom: string; motDePasse: string; code: string; avecRole: boolean } | null>(null);
  if (!a)
    return (
      <div className="rounded-2xl border border-dashed border-or-300 bg-or-50/40 p-4 text-[13px] text-zinc-700">
        <p className="font-semibold text-encre">{p.nom}</p>
        <p className="mt-1">Cette structure n’est pas dans l’arrêté des services et bureaux de la DGRHAS : pas d’attributions officielles, pas de rôle proposé. Ses comptes se règlent à la main.</p>
      </div>
    );
  const code = a.code;
  const roleSauve = !!code && !!enregistre.rolesPerso[code];
  const creer = async () => {
    setErreur(null);
    setEnCours(true);
    try {
      setCree(await api.post(`/droits/postes/${p.structureId}/compte`, { email: email.trim(), nom: nom.trim() || undefined }));
      setEmail("");
      setNom("");
      apresCompte();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(false);
    }
  };
  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 text-[13px]">
      <div>
        <p className="text-[16px] font-semibold text-encre">{a.intitule}</p>
        <p className="text-zinc-500">
          {a.chef} · {p.sigle}
        </p>
      </div>
      <div className="rounded-xl bg-white p-3 ring-1 ring-zinc-200">
        <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-zinc-600">
          <BookOpenText className="size-4" /> Attributions — {a.texte}
        </p>
        <p className="mb-1 text-zinc-600">Il est chargé, notamment, de :</p>
        <ul className="list-disc space-y-0.5 pl-5 text-encre">
          {a.missions.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        {a.limite && (
          <p className="mt-2 flex gap-1.5 rounded-lg bg-or-50 px-2.5 py-1.5 text-[12px] text-or-800">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {a.limite}
          </p>
        )}
      </div>
      {code ? (
        <div className="rounded-xl bg-white p-3 ring-1 ring-zinc-200">
          <p className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px] font-semibold text-zinc-600">
            <ShieldCheck className="size-4" /> Rôle du poste : « {a.libelle} » · à partir de « {ROLES[a.base]} »
            {etat === "conforme" && <span className="rounded-full bg-marque-100 px-2 py-0.5 text-[11px] font-medium text-marque-700">enregistré, suit l’arrêté</span>}
            {etat === "modifie" && <span className="rounded-full bg-or-100 px-2 py-0.5 text-[11px] font-medium text-or-700">réglé à la main</span>}
            {etat === "a-enregistrer" && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700">préparé : cliquez sur Enregistrer</span>}
            {etat === "absent" && <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-500">pas encore créé</span>}
          </p>
          <p className="mb-1 text-[12px] text-zinc-500">Y travaille ({a.travaille.length})</p>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {a.travaille.map((h) => (
              <span key={h} className={cx("rounded-full px-2.5 py-0.5 text-[12px]", lectureSeule.includes(h) ? "bg-sky-100 text-sky-700" : "bg-marque-100 text-marque-700")} title={lectureSeule.includes(h) ? "Son rôle de départ ne permet pas d’y travailler : lecture seule" : undefined}>
                {libelleRubrique(h)}
                {lectureSeule.includes(h) ? " (lecture)" : ""}
              </span>
            ))}
          </div>
          <p className="mb-1 text-[12px] text-zinc-500">Consulte ({a.consulte.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {a.consulte.map((h) => (
              <span key={h} className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[12px] text-sky-700">
                <Eye className="mr-1 inline size-3" />
                {libelleRubrique(h)}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[12px] text-zinc-500">Tout le reste lui est masqué. Il imprime et exporte ce qu’il voit (DGRHAS).</p>
          {lectureSeule.length > 0 && (
            <p className="mt-1 text-[12px] text-sky-800">
              En lecture seulement : {lectureSeule.map(libelleRubrique).join(", ")} (son rôle de départ ne permet pas d’y enregistrer ; ouvrez-les à la main si besoin).
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {etat !== "conforme" && (
              <Bouton disabled={lecture} onClick={appliquer}>
                <Wand2 className="size-4" /> {etat === "absent" ? "Créer le rôle d’après l’arrêté" : "Remettre d’après l’arrêté"}
              </Bouton>
            )}
            {brouillon.rolesPerso[code] && (
              <>
                <Bouton variante="secondaire" onClick={() => voir(code)}>
                  <LayoutList className="size-4" /> Voir ce que voit ce poste
                </Bouton>
                <Bouton variante="discret" onClick={() => reglerALaMain(code)}>
                  <Pencil className="size-4" /> Régler à la main
                </Bouton>
              </>
            )}
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-white p-3 text-zinc-600 ring-1 ring-zinc-200">Le directeur général voit et fait tout : son rôle ne se règle pas.</p>
      )}
      {code && (
        <div className="rounded-xl bg-white p-3 ring-1 ring-zinc-200">
          <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-zinc-600">
            <Briefcase className="size-4" /> Compte du poste ({p.comptes.length})
          </p>
          {p.comptes.map((u) => (
            <p key={u.id} className={cx("flex items-center gap-2", !u.actif && "opacity-60")}>
              <KeyRound className="size-3.5 text-zinc-400" />
              <b>{u.nom}</b> <span className="text-zinc-500">{u.email}</span>
              <span className="text-[11px] text-zinc-500">· {brouillon.attributions[u.id] === code ? `rôle « ${a.libelle} »` : ROLES[u.role]}</span>
              {!u.actif && <span className="text-[11px]">(désactivé)</span>}
            </p>
          ))}
          {cree ? (
            <div className="mt-2 space-y-1 rounded-xl bg-marque-50 p-3">
              <p className="font-semibold text-marque-700">Compte créé : {cree.nom}</p>
              <p>
                Identifiant : <b>{cree.email}</b>
              </p>
              <p>
                Mot de passe provisoire : <b className="font-mono">{cree.motDePasse}</b>
              </p>
              <p>
                Code personnel : <b className="font-mono tracking-wider">{cree.code}</b>
              </p>
              <p className="text-[12px] text-or-700">Notez-les maintenant et remettez-les à la personne du poste : ils ne seront plus affichés. Elle changera son mot de passe dans « Mon compte ».</p>
              {!cree.avecRole && <p className="text-[12px] text-rouge-600">Le rôle du poste n’était pas enregistré : le compte a seulement le rôle « {ROLES[a.base]} ».</p>}
            </div>
          ) : (
            <div className="mt-2 space-y-2">
              {!roleSauve && <p className="text-[12px] text-or-700">Enregistrez d’abord le rôle du poste : le compte le recevra à sa création.</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                <Saisie type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Adresse e-mail (identifiant)" aria-label="Adresse e-mail du compte" />
                <Saisie value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom de la personne (facultatif)" aria-label="Nom de la personne du poste" />
              </div>
              <p className="text-[12px] text-zinc-500">
                Sans nom, le compte prend celui du responsable désigné dans l’organigramme, sinon « {a.chef} — {a.libelle} ». Il est rattaché à ce poste : les demandes de son étape du circuit arrivent dans ses
                « Dossiers à traiter ».
              </p>
              <Bouton disabled={lecture || !roleSauve || !email.trim()} chargement={enCours} onClick={() => void creer()}>
                <UserPlus className="size-4" /> Créer le compte de ce poste
              </Bouton>
              {erreur && <Alerte>{erreur}</Alerte>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
