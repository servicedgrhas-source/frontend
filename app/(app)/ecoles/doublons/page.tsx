"use client";

import { ArrowRight, ArrowRightLeft, ChevronDown, GitMerge, Search } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { filtrerSouple } from "@/components/liste-cherchable";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, Carte, Chargement, cx, EnTete, Liste, Saisie, Segments, Tableau, useConfirmation, Vide } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne, niveauPage } from "@/lib/espaces";
import { peut } from "@/lib/libelles";
import { preparer } from "@/lib/recherche-souple";

/*
 * Écoles enregistrées deux fois (26/12/2026), surtout parce que des fichiers suivent encore l'ancien
 * découpage : Gamboma dans les Plateaux et dans la Nkéni-Alima. Dans l'ordre du travail : les paires
 * sûres, cochées d'avance ; celles à vérifier, une par une ; puis les inspections de l'ancien
 * découpage. Rien n'est fondu sans une confirmation qui donne les chiffres exacts.
 */

const API = "/ecoles-doublons";

interface Fiche {
  id: number;
  nom: string;
  departement: string | null;
  inspection: string | null;
  localite: string | null;
  agents: number;
  classes: number;
}
interface Paire {
  fermer: Fiche;
  garder: Fiche;
  sure: boolean;
  pourquoi: string;
}
interface Inspection {
  id: number;
  sigle: string;
  departement: string | null;
  /** Le nouveau département, où sont celles de `choix`. */
  vers: string;
  agents: number;
  dans: number | null;
  choix: { id: number; sigle: string }[];
  sure: boolean;
  /** Écoles qui la suivront. */
  reste: number;
  /** Ses écoles en double, sûres puis à vérifier, pas encore fondues. */
  doubles: number;
  aVerifier: number;
  pourquoi: string;
}
interface Analyse {
  paires: Paire[];
  inspections: Inspection[];
  malRangees: (Fiche & { district: string; attendu: string })[];
  distinctes: { id: number; a: Fiche; b: Fiche; par: string | null; le: string }[];
}
interface Fonte {
  ecoles: number;
  agents: number;
  classes: number;
  restes: Record<string, number>;
}
type Onglet = "SURES" | "VERIFIER" | "INSPECTIONS" | "DISTINCTES";

const nf = new Intl.NumberFormat("fr-FR");
/** « 1 école », « 466 écoles ». */
const compte = (n: number, un: string, plusieurs = `${un}s`) => `${nf.format(n)} ${n > 1 ? plusieurs : un}`;
const somme = <T,>(l: T[], f: (x: T) => number) => l.reduce((n, x) => n + f(x), 0);

export default function Page() {
  const { profil } = useSession();
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;
  // Fondre : le DG, l'administrateur, ou un compte à qui la rubrique est ouverte en « Modifier »
  const agir = profil.role === "DG" || profil.role === "ADMIN" || niveauPage("/ecoles/doublons", profil) === "MODIFICATION";
  return <EcolesEnDouble agir={agir} />;
}

function EcolesEnDouble({ agir }: { agir: boolean }) {
  const liste = useApi<Analyse>(API);
  const [onglet, setOnglet] = useState<Onglet>("SURES");
  const [recherche, setRecherche] = useState("");
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [confirmation, demander] = useConfirmation();

  const prepares = useMemo(
    () =>
      (liste.donnees?.paires ?? []).map((p) => {
        const texte = [p.fermer, p.garder].flatMap((e) => [e.nom, e.departement, e.localite, e.inspection]).filter(Boolean).join(" ");
        return { item: p, prepare: preparer(texte, true), texte };
      }),
    [liste.donnees],
  );
  if (liste.erreur && !liste.donnees) return <Alerte>{liste.erreur}</Alerte>;
  if (!liste.donnees) return <Chargement texte="Recherche des écoles en double…" />;
  const { paires, inspections, malRangees, distinctes } = liste.donnees;
  const trouvees = filtrerSouple(recherche, prepares, 2000);
  const sures = trouvees.filter((p) => p.sure);
  const aVerifier = trouvees.filter((p) => !p.sure);

  /** L'essai donne les chiffres, la personne confirme, puis c'est fait et la liste est relue. */
  async function faire(action: () => Promise<string | null>) {
    setMessage(null);
    try {
      const texte = await action();
      if (!texte) return;
      await liste.relire();
      setMessage({ ton: "vert", texte });
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
      liste.recharger();
    }
  }
  const passage = (r: Fonte) => {
    const quoi = [r.agents && compte(r.agents, "agent"), r.classes && compte(r.classes, "classe")].filter(Boolean).join(" et ");
    const restes = somme(Object.values(r.restes), (n) => n);
    return `${quoi ? `${quoi} ${r.agents + r.classes > 1 ? "passent" : "passe"} à la vraie école.` : "Aucun agent ni classe à faire passer."}${
      restes ? ` Là où la vraie école a déjà son nombre de classes ou son emploi du temps (${nf.format(restes)} cas), c’est le sien qui est gardé.` : ""
    }`;
  };

  const fondre = (l: { fermer: Fiche; garder: Fiche }[]) =>
    faire(async () => {
      const corps = l.map((p) => ({ fermer: p.fermer.id, garder: p.garder.id }));
      const essai = await api.post<Fonte>(`${API}/fondre`, { paires: corps, essai: true });
      const [p] = l;
      const quoi =
        l.length === 1
          ? `Fondre « ${p.fermer.nom} » (${p.fermer.departement}) dans « ${p.garder.nom} » (${p.garder.departement})`
          : `Fondre ${compte(l.length, "école")} en double dans leur vraie école`;
      if (
        !(await demander(
          `${quoi} ? ${passage(essai)} ${l.length > 1 ? "Les fiches en double sont fermées ; leur nom reste reconnu" : "La fiche en double est fermée ; son nom reste reconnu"}.`,
          "Oui, fondre",
        ))
      )
        return null;
      const r = await api.post<Fonte>(`${API}/fondre`, { paires: corps, essai: false });
      return `${compte(r.ecoles, "école fondue", "écoles fondues")}. ${passage(r)}`;
    });

  const distinguer = (p: Paire) =>
    faire(async () => {
      if (!(await demander(`« ${p.fermer.nom} » (${p.fermer.departement}) et « ${p.garder.nom} » (${p.garder.departement}) sont deux écoles ? La paire ne sera plus proposée.`, "Oui, deux écoles"))) return null;
      await api.post(`${API}/distinctes`, { a: p.fermer.id, b: p.garder.id });
      return "Ce sont deux écoles : la paire est rangée dans l’onglet « Deux écoles », où vous pouvez annuler.";
    });

  const fondreInspections = (l: { i: Inspection; dansId: number }[]) =>
    faire(async () => {
      const choix = l.map((x) => ({ id: x.i.id, dansId: x.dansId }));
      await api.post(`${API}/inspections/fondre`, { choix, essai: true });
      const ecoles = somme(l, (x) => x.i.reste);
      const [{ i, dansId }] = l;
      const quoi =
        l.length === 1
          ? `${i.sigle} (${i.departement}) dans ${i.choix.find((c) => c.id === dansId)?.sigle} (${i.vers})`
          : `les ${nf.format(l.length)} inspections cochées dans celles du nouveau département`;
      if (
        !(await demander(
          `Fondre ${quoi} ? ${ecoles ? `${compte(ecoles, "école")} et ${ecoles > 1 ? "leurs" : "ses"} agents suivent. ` : ""}${l.length > 1 ? "Les anciennes inspections sont supprimées ; leur nom reste reconnu" : "L’ancienne inspection est supprimée ; son nom reste reconnu"}.`,
          "Oui, fondre",
        ))
      )
        return null;
      await api.post(`${API}/inspections/fondre`, { choix, essai: false });
      return `${compte(l.length, "inspection fondue", "inspections fondues")}${ecoles ? ` : ${compte(ecoles, "école")} et ${ecoles > 1 ? "leurs" : "ses"} agents ont suivi` : ""}.`;
    });

  const rien = !paires.length && !inspections.length;
  const onglets: { valeur: Onglet; libelle: ReactNode }[] = [
    { valeur: "SURES", libelle: `1. Sûres (${nf.format(paires.filter((p) => p.sure).length)})` },
    { valeur: "VERIFIER", libelle: `2. À vérifier (${nf.format(paires.filter((p) => !p.sure).length)})` },
    { valeur: "INSPECTIONS", libelle: `3. Inspections (${nf.format(inspections.length)})` },
    ...(distinctes.length ? [{ valeur: "DISTINCTES" as const, libelle: `Deux écoles (${nf.format(distinctes.length)})` }] : []),
  ];
  const actif = onglet === "DISTINCTES" && !distinctes.length ? "VERIFIER" : onglet;

  return (
    <div className="space-y-4">
      {confirmation}
      <Annonce ton={message?.ton} fermer={() => setMessage(null)}>
        {message?.texte}
      </Annonce>
      <EnTete
        titre="Écoles en double"
        sousTitre={
          <>
            La même école a deux fiches, le plus souvent une dans l’ancien département et une dans le nouveau. <strong>Fondre</strong> fait passer les agents et les
            classes à la vraie école, puis ferme l’autre fiche.
          </>
        }
      />
      {!agir && !rien && (
        <Alerte ton="jaune">Votre compte voit la liste ; fondre est réservé au DG (ou à un compte à qui il ouvre cette rubrique en « Modifier », dans Administration › Droits).</Alerte>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Segments valeur={actif} options={onglets} changer={setOnglet} />
        {(actif === "SURES" || actif === "VERIFIER") && !!paires.length && (
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
            <Saisie className="w-full pl-9" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="École, district, département…" aria-label="Rechercher une école" />
          </div>
        )}
      </div>
      {actif === "SURES" && <Sures paires={sures} agir={agir} filtre={!!recherche.trim()} fondre={fondre} distinguer={distinguer} />}
      {actif === "VERIFIER" && <AVerifier paires={aVerifier} agir={agir} filtre={!!recherche.trim()} fondre={fondre} distinguer={distinguer} />}
      {actif === "INSPECTIONS" && (
        <Inspections
          inspections={inspections}
          malRangees={malRangees}
          agir={agir}
          fondre={fondreInspections}
          verifier={(sigle) => {
            setRecherche(sigle);
            setOnglet("VERIFIER");
          }}
        />
      )}
      {actif === "DISTINCTES" && (
        <Carte>
          <Tableau>
            <thead>
              <tr>
                <th>Première école</th>
                <th>Deuxième école</th>
                <th>Décision</th>
                {agir && <th />}
              </tr>
            </thead>
            <tbody>
              {distinctes.map((d) => (
                <tr key={d.id}>
                  <td>
                    <Ecole e={d.a} />
                  </td>
                  <td>
                    <Ecole e={d.b} />
                  </td>
                  <td className="text-zinc-500">
                    {d.par ?? "—"}, le {new Date(d.le).toLocaleDateString("fr-FR")}
                  </td>
                  {agir && (
                    <td className="text-right">
                      <Bouton
                        variante="discret"
                        onClick={() =>
                          faire(async () => {
                            await api.delete(`${API}/distinctes/${d.id}`);
                            return "Décision annulée : la paire est de nouveau proposée.";
                          })
                        }
                      >
                        Annuler
                      </Bouton>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tableau>
        </Carte>
      )}
    </div>
  );
}

/** Une école : son nom (ouvre sa page), son département, son district ou son inspection, ce qu'elle porte. */
function Ecole({ e, chiffres = true }: { e: Fiche; chiffres?: boolean }) {
  return (
    <div className="min-w-0">
      <Link href={`/ecoles/${e.id}`} target="_blank" className="font-medium text-marque-700 hover:underline">
        {e.nom}
      </Link>
      <div className="text-[12px] text-zinc-500">{[e.departement, e.localite ?? e.inspection].filter(Boolean).join(" · ")}</div>
      {chiffres && (
        <div className="text-[12px] text-zinc-500">
          {compte(e.agents, "agent")}
          {e.classes ? ` · ${compte(e.classes, "classe")}` : ""}
        </div>
      )}
    </div>
  );
}

interface ProprietesPaires {
  paires: Paire[];
  agir: boolean;
  /** Une recherche est en cours. */
  filtre: boolean;
  fondre: (l: { fermer: Fiche; garder: Fiche }[]) => Promise<void>;
  distinguer: (p: Paire) => Promise<void>;
}

/** 1. Les paires sûres, par ancien et nouveau département ; toutes cochées, on décoche ce qui ne va pas. */
function Sures({ paires, agir, filtre, fondre, distinguer }: ProprietesPaires) {
  const [decochees, setDecochees] = useState<Set<number>>(new Set());
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  const groupes = useMemo(() => {
    const m = new Map<string, { de: string; vers: string; paires: Paire[] }>();
    for (const p of paires) {
      const de = p.fermer.departement ?? "—";
      const vers = p.garder.departement ?? "—";
      const g = m.get(`${de}|${vers}`) ?? { de, vers, paires: [] };
      g.paires.push(p);
      m.set(`${de}|${vers}`, g);
    }
    return [...m.entries()].sort((a, b) => b[1].paires.length - a[1].paires.length);
  }, [paires]);
  if (!paires.length)
    return (
      <Carte>
        <Vide>{filtre ? "Aucune paire sûre pour cette recherche." : "Plus aucune paire sûre. Passez à « 2. À vérifier »."}</Vide>
      </Carte>
    );
  const cochees = paires.filter((p) => !decochees.has(p.fermer.id));
  const cocher = (l: Paire[], oui: boolean) =>
    setDecochees((d) => {
      const x = new Set(d);
      l.forEach((p) => (oui ? x.delete(p.fermer.id) : x.add(p.fermer.id)));
      return x;
    });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-doux">
        <div className="text-[13px] text-zinc-600">
          <strong className="text-encre">{compte(cochees.length, "école cochée", "écoles cochées")}</strong> sur {nf.format(paires.length)} · {compte(somme(cochees, (p) => p.fermer.agents), "agent")} et{" "}
          {compte(somme(cochees, (p) => p.fermer.classes), "classe")} à faire passer. Ouvrez un groupe pour voir chaque paire.
        </div>
        {agir && (
          <Bouton variante="principal" disabled={!cochees.length} onClick={() => fondre(cochees)}>
            <GitMerge /> Fondre {cochees.length ? compte(cochees.length, "école cochée", "écoles cochées") : "les écoles cochées"}
          </Bouton>
        )}
      </div>
      {groupes.map(([cle, g]) => {
        const ouvert = filtre || ouverts.has(cle);
        const n = g.paires.filter((p) => !decochees.has(p.fermer.id)).length;
        return (
          <Carte key={cle}>
            <div className="flex items-center gap-3">
              {agir && (
                <input
                  type="checkbox"
                  aria-label={`Cocher les écoles ${g.de} vers ${g.vers}`}
                  ref={(x) => {
                    if (x) x.indeterminate = n > 0 && n < g.paires.length;
                  }}
                  checked={n === g.paires.length}
                  onChange={() => cocher(g.paires, n < g.paires.length)}
                />
              )}
              <button
                type="button"
                aria-expanded={ouvert}
                onClick={() =>
                  setOuverts((o) => {
                    const x = new Set(o);
                    if (!x.delete(cle)) x.add(cle);
                    return x;
                  })
                }
                className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-left"
              >
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-encre">
                  {g.de === g.vers ? (
                    `${g.de} (même département)`
                  ) : (
                    <>
                      {g.de} <ArrowRight className="size-4 text-zinc-400" aria-label="vers" /> {g.vers}
                    </>
                  )}
                </span>
                <span className="text-[12px] text-zinc-500">
                  {compte(g.paires.length, "école")} · {compte(somme(g.paires, (p) => p.fermer.agents), "agent")}
                  {n < g.paires.length && ` · ${compte(n, "cochée")}`}
                </span>
                <span className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-marque-700">
                  {ouvert ? "Fermer" : "Voir les paires"}
                  <ChevronDown className={cx("size-4 transition-transform", ouvert && "rotate-180")} aria-hidden />
                </span>
              </button>
            </div>
            {ouvert && (
              <Tableau className="mt-3">
                <thead>
                  <tr>
                    {agir && <th className="w-8" />}
                    <th>Fiche en double (fermée)</th>
                    <th>Vraie école (gardée)</th>
                    <th>Pourquoi</th>
                    {agir && <th />}
                  </tr>
                </thead>
                <tbody>
                  {g.paires.map((p) => (
                    <tr key={p.fermer.id} className="align-top">
                      {agir && (
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Fondre ${p.fermer.nom}`}
                            checked={!decochees.has(p.fermer.id)}
                            onChange={() => cocher([p], decochees.has(p.fermer.id))}
                          />
                        </td>
                      )}
                      <td>
                        <Ecole e={p.fermer} />
                      </td>
                      <td>
                        <Ecole e={p.garder} />
                      </td>
                      <td className="text-zinc-500">{p.pourquoi}</td>
                      {agir && (
                        <td className="text-right whitespace-nowrap">
                          <Bouton variante="discret" onClick={() => distinguer(p)}>
                            Ce sont deux écoles
                          </Bouton>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            )}
          </Carte>
        );
      })}
    </>
  );
}

/** 2. Les paires à vérifier : la même école ou deux écoles ? On peut aussi garder l'autre fiche. */
function AVerifier({ paires, agir, filtre, fondre, distinguer }: ProprietesPaires) {
  const [inversees, setInversees] = useState<Set<number>>(new Set());
  if (!paires.length)
    return (
      <Carte>
        <Vide>{filtre ? "Aucune paire à vérifier pour cette recherche." : "Plus aucune paire à vérifier. Passez à « 3. Inspections »."}</Vide>
      </Carte>
    );
  return (
    <>
      {paires.map((p) => {
        const k = p.fermer.id;
        const [fermer, garder] = inversees.has(k) ? [p.garder, p.fermer] : [p.fermer, p.garder];
        return (
          <Carte key={`${k}-${p.garder.id}`}>
            <div className="grid items-center gap-3 md:grid-cols-[1fr_auto_1fr_auto]">
              <div className="rounded-2xl border border-zinc-200 p-3">
                <Badge ton="gris">Fermée</Badge>
                <div className="mt-1.5">
                  <Ecole e={fermer} />
                </div>
              </div>
              <div className="flex justify-center">
                {agir ? (
                  <Bouton
                    variante="discret"
                    title="Garder l’autre école"
                    onClick={() =>
                      setInversees((s) => {
                        const x = new Set(s);
                        if (!x.delete(k)) x.add(k);
                        return x;
                      })
                    }
                  >
                    <ArrowRightLeft /> Garder l’autre
                  </Bouton>
                ) : (
                  <ArrowRight className="size-4 text-zinc-400" aria-label="dans" />
                )}
              </div>
              <div className="rounded-2xl border border-marque-300 bg-marque-50 p-3">
                <Badge ton="vert">Gardée</Badge>
                <div className="mt-1.5">
                  <Ecole e={garder} />
                </div>
              </div>
              {agir && (
                <div className="flex flex-wrap gap-2 md:flex-col">
                  <Bouton variante="principal" onClick={() => fondre([{ fermer, garder }])}>
                    <GitMerge /> Fondre
                  </Bouton>
                  <Bouton onClick={() => distinguer(p)}>Ce sont deux écoles</Bouton>
                </div>
              )}
            </div>
            <p className="mt-2 text-[12px] text-zinc-500">À vérifier : {p.pourquoi}.</p>
          </Carte>
        );
      })}
    </>
  );
}

/** 3. Les inspections de l'ancien découpage, une fois leurs écoles en double fondues. */
function Inspections({
  inspections,
  malRangees,
  agir,
  fondre,
  verifier,
}: {
  inspections: Inspection[];
  malRangees: Analyse["malRangees"];
  agir: boolean;
  fondre: (l: { i: Inspection; dansId: number }[]) => Promise<void>;
  /** Ouvre l'onglet 2 sur les paires de cette inspection. */
  verifier: (sigle: string) => void;
}) {
  const [choix, setChoix] = useState<Record<number, number>>({});
  const [coches, setCoches] = useState<Record<number, boolean>>({});
  const dansDe = (i: Inspection) => choix[i.id] ?? i.dans;
  const prete = (i: Inspection) => !i.doubles && !!dansDe(i);
  // Pas cochée d'avance tant qu'une de ses écoles est à vérifier : une fois fondue, la paire ne se voit plus
  const cochee = (i: Inspection) => prete(i) && (coches[i.id] ?? (!i.aVerifier && (i.sure || !!choix[i.id])));
  const cochees = inspections.filter(cochee).map((i) => ({ i, dansId: dansDe(i)! }));
  const attente = inspections.filter((i) => i.doubles);
  return (
    <>
      <Carte
        titre="Inspections de l’ancien découpage"
        actions={
          agir && !!inspections.length && (
            <Bouton variante="principal" disabled={!cochees.length} onClick={() => fondre(cochees)}>
              <GitMerge /> Fondre {cochees.length ? compte(cochees.length, "inspection cochée", "inspections cochées") : "les inspections cochées"}
            </Bouton>
          )
        }
      >
        {!inspections.length ? (
          <Vide>Plus aucune inspection en double.</Vide>
        ) : (
          <>
            {!!attente.length && (
              <div className="mb-3">
                <Alerte ton="jaune">
                  Fondez d’abord les écoles sûres (onglet 1) : {compte(attente.length, "inspection en attend encore", "inspections en attendent encore")}. Les écoles sans double suivront
                  leur inspection.
                </Alerte>
              </div>
            )}
            <Tableau>
              <thead>
                <tr>
                  {agir && <th className="w-8" />}
                  <th>Inspection en double</th>
                  <th>Fondre dans</th>
                  <th>Ce qui la suit</th>
                </tr>
              </thead>
              <tbody>
                {inspections.map((i) => (
                  <tr key={i.id} className="align-top">
                    {agir && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Fondre ${i.sigle}`}
                          disabled={!prete(i)}
                          checked={cochee(i)}
                          onChange={(e) => setCoches((c) => ({ ...c, [i.id]: e.target.checked }))}
                        />
                      </td>
                    )}
                    <td>
                      <div className="font-medium text-encre">{i.sigle}</div>
                      <div className="text-[12px] text-zinc-500">
                        {i.departement} · {i.pourquoi}
                      </div>
                    </td>
                    <td>
                      {agir ? (
                        <Liste
                          className="w-full min-w-52"
                          aria-label={`Inspection où fondre ${i.sigle}`}
                          value={dansDe(i) ?? ""}
                          onChange={(e) => setChoix((c) => ({ ...c, [i.id]: Number(e.target.value) }))}
                          vide={i.dans ? undefined : "Choisir l’inspection…"}
                          options={i.choix.map((c) => ({ valeur: c.id, libelle: `${c.sigle} (${i.vers})` }))}
                        />
                      ) : (
                        `${i.choix.find((c) => c.id === i.dans)?.sigle ?? "à choisir"} (${i.vers})`
                      )}
                      {!i.sure && !choix[i.id] && <div className="mt-1 text-[11px] text-or-700">{i.dans ? "Proposée : vérifiez, puis cochez." : "Plusieurs sont possibles : choisissez."}</div>}
                    </td>
                    <td className="text-zinc-500">
                      {i.doubles ? (
                        <span className="text-or-700">{compte(i.doubles, "école en double", "écoles en double")} à fondre d’abord</span>
                      ) : (
                        [i.reste && compte(i.reste, "école"), i.agents && `${compte(i.agents, "agent")} de l’inspection`].filter(Boolean).join(", ") || "rien : elle est vide"
                      )}
                      {!!i.aVerifier && (
                        <button type="button" onClick={() => verifier(i.sigle)} className="block cursor-pointer text-left text-[11px] text-or-700 underline">
                          {compte(i.aVerifier, "paire")} à vérifier d’abord
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          </>
        )}
      </Carte>
      {!!malRangees.length && (
        <Carte titre="Écoles à changer d’inspection">
          <p className="-mt-2 mb-3 text-[12px] text-zinc-500">Sans double, mais rangées hors du département de leur district : ouvrez-les dans l’organigramme et choisissez leur inspection.</p>
          <Tableau>
            <tbody>
              {malRangees.map((e) => (
                <tr key={e.id} className="align-top">
                  <td>
                    <Ecole e={e} />
                  </td>
                  <td className="text-zinc-500">
                    {e.district} est dans {e.attendu}
                  </td>
                  <td className="text-right">
                    <Link href={`/administration/organigramme?structure=${e.id}`} className="text-[12px] font-medium text-marque-700 hover:underline">
                      Ouvrir dans l’organigramme
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </Carte>
      )}
    </>
  );
}
