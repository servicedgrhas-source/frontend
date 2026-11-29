"use client";

import { CheckCheck, FileSpreadsheet, Link2, Save, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Badge, Bouton, Carte, Chargement, Chiffre, EnTete, Liste, Modale, Saisie, Segments, Tableau, Vide } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { CYCLES, peut } from "@/lib/libelles";

/*
 * Lieu de service (29/11/2026, d'abord « Agents sans école », 21/11) : le lieu de service d'un agent
 * EST sa structure de rattachement. Les fiches sans structure dont le lieu est seulement écrit se
 * rattachent ici, d'un coup par lieu écrit ; un lieu écrit qui contredit la structure (ancien texte,
 * import, état nominatif : gardé à part sur la fiche) se tranche ici. Ce qui est sûr se fait d'un bouton.
 */

type Etat = "SUR" | "PROBABLE" | "INTROUVABLE";

interface StructureCourte {
  id: number;
  nom: string;
  type: string;
  cycle: string | null;
  localite: string | null;
}

interface Lieu {
  cle: string;
  lieu: string;
  departementId: number | null;
  departement: string | null;
  cycle: string | null;
  fiches: number;
  statuts: Record<string, number>;
  etat: Etat;
  ressemblance: number | null;
  proposee: StructureCourte | null;
  autres: StructureCourte[];
  cochee: boolean;
}

interface Ecart {
  cle: string;
  lieu: string;
  fiches: number;
  cycle: string | null;
  departementId: number | null;
  departement: string | null;
  rattachee: StructureCourte | null;
  /** La structure que le lieu écrit désigne plutôt (sûre, ou à confirmer). */
  autre: StructureCourte | null;
  autreSure: boolean;
  autres: StructureCourte[];
  /** Pourquoi le rattachement est sans doute faux (cycle différent, nom de lieu…), ou null. */
  douteux: string | null;
}

/** Décision sur un écart : garder (corriger le texte), détacher, ou rattacher ailleurs (« VERS:id »). */
type DecisionEcart = "" | "GARDER" | "DETACHER" | `VERS:${number}`;

interface Analyse {
  compteurs: { sansEcole: number; sansLieu: number; sur: number; surLieux: number; memes: number; probable: number; introuvable: number; ecarts: number; douteux: number };
  lieux: Lieu[];
  ecarts: Ecart[];
}

interface StructureListe {
  id: number;
  type: string;
  nom: string;
  departementId: number | null;
  cycle: string | null;
  localite: string | null;
  actif: boolean;
}

type Onglet = "ECARTS" | "PROBABLE" | "INTROUVABLE";
const RANG_CENTRALE = ["DGRHAS", "MINISTERE", "CABINET", "DIRECTION_GENERALE", "INSPECTION_GENERALE", "DIRECTION_DGRHAS", "DIRECTION_CENTRALE", "ORGANISME_TUTELLE", "SERVICE_DGRHAS", "SERVICE", "BUREAU_DGRHAS"];

const ONGLETS: Record<Onglet, { libelle: string; aide: string }> = {
  ECARTS: {
    libelle: "À trancher",
    aide: "Ces fiches sont rattachées à une structure (c’est leur lieu de service), mais un autre lieu a été écrit pour elles (ancienne fiche, import, état nominatif). Pour chaque ligne, choisissez : garder la structure (le lieu écrit est oublié), rattacher à la structure du lieu écrit, ou détacher (rattachement faux : les fiches repassent « sans structure » avec leur lieu écrit). Les cas douteux (cycle différent, simple nom de lieu…) sont en tête. Le nombre de fiches ouvre la liste.",
  },
  PROBABLE: {
    libelle: "À confirmer",
    aide: "Fiches sans structure : une structure au nom proche, ou plusieurs possibles. Choisissez la bonne dans la liste, puis cochez. Dans le doute, laissez décoché : rien ne change.",
  },
  INTROUVABLE: {
    libelle: "Introuvables",
    aide: "Fiches sans structure : aucune structure de l’organigramme ne ressemble au lieu écrit (souvent un village, ou une école absente de l’organigramme). Choisissez la structure dans la liste si vous la connaissez ; sinon l’école est à ajouter (Structures › Répertoire officiel ou Écoles à contrôler), ou la personne se retrouvera au recensement.",
  },
};

const nf = new Intl.NumberFormat("fr-FR");
const TAILLE = 50;
const STATUTS: Record<string, string> = { FONCTIONNAIRE: "fonct.", CONTRACTUEL: "contr.", VOLONTAIRE: "vol.", COMMUNAUTAIRE: "comm." };

export default function Page() {
  const { profil } = useSession();
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;
  return <SansEcole peutEnregistrer={peut.modifierConfiguration(profil.role)} />;
}

function SansEcole({ peutEnregistrer }: { peutEnregistrer: boolean }) {
  const a = useApi<Analyse>("/recensement/sans-ecole");
  const structures = useApi<StructureListe[]>("/structures");
  const [onglet, setOnglet] = useState<Onglet>("ECARTS");
  const [dep, setDep] = useState("");
  // Les fiches d'un groupe, ouvertes dans une fenêtre (DG, 23/11/2026 : « il doit afficher les 11 »)
  const [groupe, setGroupe] = useState<{ sorte: "lieu" | "ecart"; cle: string; titre: string } | null>(null);
  const [recherche, setRecherche] = useState("");
  const [page, setPage] = useState(1);
  // Choix : lieu → école choisie (cochée) ; écarts cochés
  const [choix, setChoix] = useState<Record<string, number> | null>(null);
  const [ecoleDe, setEcoleDe] = useState<Record<string, number>>({});
  const [decisions, setDecisions] = useState<Record<string, DecisionEcart>>({});
  const [douteuxSeuls, setDouteuxSeuls] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);

  const r = a.donnees;
  // (les lieux trouvés à coup sûr ne sont pas listés : « Appliquer ce qui est sûr » les rattache)
  const coches = choix ?? {};
  const ecolesParDep = useMemo(() => {
    const m = new Map<number, StructureListe[]>();
    for (const s of structures.donnees ?? [])
      if (s.actif && s.departementId && (s.type === "ETABLISSEMENT" || s.type === "INSPECTION" || s.type === "DDEPPSA")) m.set(s.departementId, [...(m.get(s.departementId) ?? []), s]);
    for (const l of m.values()) l.sort((x, y) => x.nom.localeCompare(y.nom, "fr"));
    return m;
  }, [structures.donnees]);
  // Les administrations centrales (DGRHAS, directions, INRAP…) : sans département, proposées partout
  // (29/11/2026 : le personnel travaille dans une école ou dans une administration)
  const centrales = useMemo(
    () =>
      (structures.donnees ?? [])
        .filter((s) => s.actif && !s.departementId && s.type !== "ETABLISSEMENT")
        // Les grandes structures d'abord (DGRHAS, directions générales…), les bureaux à la fin
        .sort((x, y) => RANG_CENTRALE.indexOf(x.type) - RANG_CENTRALE.indexOf(y.type) || x.nom.localeCompare(y.nom, "fr")),
    [structures.donnees],
  );

  if (a.erreur) return <Alerte>{a.erreur}</Alerte>;
  if (!r) return <Chargement />;

  const departements = [...new Set([...r.lieux.map((l) => l.departement), ...r.ecarts.map((e) => e.departement)].filter((x): x is string => !!x))].sort((x, y) => x.localeCompare(y, "fr"));
  const q = recherche.trim().toUpperCase();
  const lieux = onglet === "ECARTS" ? [] : r.lieux.filter((l) => l.etat === onglet && (!dep || l.departement === dep) && (!q || `${l.lieu} ${l.proposee?.nom ?? ""}`.toUpperCase().includes(q)));
  const ecarts = onglet !== "ECARTS" ? [] : r.ecarts.filter((e) => (!dep || e.departement === dep) && (!douteuxSeuls || !!e.douteux) && (!q || `${e.lieu} ${e.rattachee?.nom ?? ""}`.toUpperCase().includes(q)));
  const total = onglet === "ECARTS" ? ecarts.length : lieux.length;
  const pages = Math.max(1, Math.ceil(total / TAILLE));
  const p0 = Math.min(page, pages);
  const tranche = <T,>(l: T[]) => l.slice((p0 - 1) * TAILLE, p0 * TAILLE);

  const ecoleChoisie = (l: Lieu) => ecoleDe[l.cle] ?? coches[l.cle] ?? l.proposee?.id ?? null;
  const cocher = (l: Lieu, oui: boolean) => {
    const id = ecoleChoisie(l);
    const n = { ...coches };
    if (oui && id) n[l.cle] = id;
    else delete n[l.cle];
    setChoix(n);
  };
  const choisirEcole = (l: Lieu, id: number) => {
    setEcoleDe((x) => ({ ...x, [l.cle]: id }));
    const n = { ...coches };
    if (id) n[l.cle] = id;
    else delete n[l.cle];
    setChoix(n);
  };
  const toutCocher = (oui: boolean) => {
    if (onglet === "ECARTS") {
      // « Tout cocher » garde les rattachements qui ne sont pas douteux ; les douteux se décident un à un
      const n = { ...decisions };
      for (const e of ecarts)
        if (!oui) delete n[e.cle];
        else if (!e.douteux) n[e.cle] = "GARDER";
      setDecisions(n);
      return;
    }
    const n = { ...coches };
    for (const l of lieux) {
      const id = ecoleChoisie(l);
      if (oui && id) n[l.cle] = id;
      else delete n[l.cle];
    }
    setChoix(n);
  };
  const optionsEcoles = (l: Lieu) => {
    const vus = new Set<number>();
    const premiers = [l.proposee, ...l.autres].filter((s): s is StructureCourte => !!s && !vus.has(s.id) && !!vus.add(s.id));
    const duDep = (l.departementId ? (ecolesParDep.get(l.departementId) ?? []) : []).filter((s) => !vus.has(s.id) && (!l.cycle || !s.cycle || s.cycle === l.cycle || s.type !== "ETABLISSEMENT"));
    return [
      ...premiers.map((s) => ({ valeur: s.id, libelle: `${s.nom}${s.localite ? ` (${s.localite})` : ""}` })),
      ...duDep.map((s) => ({ valeur: s.id, libelle: `${s.nom}${s.localite ? ` (${s.localite})` : ""}` })),
      ...centrales.filter((s) => !vus.has(s.id)).map((s) => ({ valeur: s.id, libelle: `${s.nom} — administration centrale` })),
    ];
  };

  const aRattacher = Object.entries(coches);
  const fichesARattacher = aRattacher.reduce((n, [cle]) => n + (r.lieux.find((l) => l.cle === cle)?.fiches ?? 0), 0);
  const fichesDe = (d: (x: DecisionEcart) => boolean) => Object.entries(decisions).filter(([, x]) => d(x)).reduce((n, [cle]) => n + (r.ecarts.find((e) => e.cle === cle)?.fiches ?? 0), 0);
  const fichesAAligner = fichesDe((x) => x === "GARDER");
  const fichesADetacher = fichesDe((x) => x === "DETACHER");
  const fichesADeplacer = fichesDe((x) => x.startsWith("VERS:"));
  const nDecisions = Object.values(decisions).filter(Boolean).length;
  const optionsEcart = (e: Ecart) => {
    const vus = new Set<number>(e.rattachee ? [e.rattachee.id] : []);
    const ailleurs = [e.autre, ...e.autres].filter((x): x is StructureCourte => !!x && !vus.has(x.id) && !!vus.add(x.id));
    const duDep = (e.departementId ? (ecolesParDep.get(e.departementId) ?? []) : []).filter((x) => !vus.has(x.id) && (!e.cycle || !x.cycle || x.cycle === e.cycle || x.type !== "ETABLISSEMENT"));
    return [
      { valeur: "GARDER", libelle: `Garder : ${e.rattachee?.nom ?? "?"} (oublier le lieu écrit)` },
      { valeur: "DETACHER", libelle: "Détacher : rattachement faux (repasse « sans structure »)" },
      ...ailleurs.map((x) => ({ valeur: `VERS:${x.id}`, libelle: `Rattacher à : ${x.nom}${x.id === e.autre?.id ? (e.autreSure ? " (proposé)" : " (à confirmer)") : ""}` })),
      ...duDep.map((x) => ({ valeur: `VERS:${x.id}`, libelle: `Rattacher à : ${x.nom}${x.localite ? ` (${x.localite})` : ""}` })),
      ...centrales.filter((x) => !vus.has(x.id)).map((x) => ({ valeur: `VERS:${x.id}`, libelle: `Rattacher à : ${x.nom} — administration centrale` })),
    ];
  };

  const enregistrer = async () => {
    const quoi = [
      fichesARattacher && `rattacher ${nf.format(fichesARattacher)} fiche(s) à leur structure`,
      fichesAAligner && `garder la structure de ${nf.format(fichesAAligner)} fiche(s)`,
      fichesADetacher && `détacher ${nf.format(fichesADetacher)} fiche(s) mal rattachée(s)`,
      fichesADeplacer && `rattacher ailleurs ${nf.format(fichesADeplacer)} fiche(s) mal rattachée(s)`,
    ].filter(Boolean);
    if (!confirm(`Confirmer : ${quoi.join(", ")} ?`)) return;
    setEnvoi(true);
    setMessage(null);
    try {
      const d = Object.entries(decisions);
      const x = await api.post<{ rattachees: number; alignees: number; detachees: number; deplacees: number; refus: string[] }>("/recensement/sans-ecole/appliquer", {
        rattacher: aRattacher.map(([cle, structureId]) => ({ cle, structureId })),
        aligner: d.filter(([, v]) => v === "GARDER").map(([cle]) => cle),
        detacher: d.filter(([, v]) => v === "DETACHER").map(([cle]) => cle),
        deplacer: d.filter(([, v]) => v.startsWith("VERS:")).map(([cle, v]) => ({ cle, structureId: Number(v.slice(5)) })),
      });
      setMessage({
        ton: "vert",
        texte: `Enregistré : ${nf.format(x.rattachees)} fiche(s) rattachée(s), ${nf.format(x.alignees)} fiche(s) gardée(s) dans leur structure, ${nf.format(x.detachees)} fiche(s) détachée(s), ${nf.format(x.deplacees)} fiche(s) rattachée(s) ailleurs.${x.refus.length ? ` Non fait (${x.refus.length}) : ${x.refus.slice(0, 3).join(" ; ")}` : ""} Leur lieu de service est maintenant le nom de leur structure.${x.detachees ? " Les fiches détachées sont dans « À confirmer » ou « Introuvables », avec leur lieu écrit." : ""}`,
      });
      setChoix(null);
      setEcoleDe({});
      setDecisions({});
      a.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setEnvoi(false);
    }
  };

  const c = r.compteurs;
  const compte = (o: Onglet) => (o === "ECARTS" ? c.ecarts : o === "PROBABLE" ? c.probable : c.introuvable);
  const appliquerSur = async () => {
    if (!confirm(`Appliquer ce qui est sûr : rattacher ${nf.format(c.sur)} fiche(s) à la structure que leur lieu écrit désigne sans doute possible, et confirmer la structure de ${nf.format(c.memes)} fiche(s) dont le lieu écrit la désigne, écrite autrement ?`)) return;
    setEnvoi(true);
    setMessage(null);
    try {
      const x = await api.post<{ confirmees: number; rattachees: number; refus: string[] }>("/recensement/sans-ecole/appliquer", { sur: true, rattacher: [], aligner: [], detacher: [], deplacer: [] });
      setMessage({ ton: "vert", texte: `Fait : ${nf.format(x.rattachees)} fiche(s) rattachée(s), ${nf.format(x.confirmees)} structure(s) confirmée(s). Leur lieu de service est le nom de leur structure.${x.refus.length ? ` Non fait (${x.refus.length}) : ${x.refus.slice(0, 3).join(" ; ")}` : ""}` });
      a.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <div className="space-y-4">
      <EnTete
        titre="Lieu de service"
        sousTitre="Le lieu de service d’un agent est sa structure de rattachement : une seule information, la même sur la fiche, dans les pages des écoles, les notes et les Excel. Ici : rattacher les agents dont le lieu est seulement écrit, et trancher quand un lieu écrit contredit la structure. Une décision vaut pour toutes les fiches qui écrivent le même lieu."
      />
      {message && <Alerte ton={message.ton}>{message.texte}</Alerte>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Chiffre libelle="Sans structure" valeur={nf.format(c.sansEcole + c.sansLieu)} ton="rouge" detail={`dont ${nf.format(c.sansLieu)} sans aucun lieu écrit (recensement)`} />
        <Chiffre libelle="À trancher" valeur={nf.format(c.ecarts)} ton="bleu" detail={c.douteux ? `dont ${nf.format(c.douteux)} fiche(s) au rattachement douteux` : "lieu écrit ≠ structure"} />
        <Chiffre libelle="À confirmer" valeur={nf.format(c.probable)} ton="jaune" detail="sans structure, nom proche" />
        <Chiffre libelle="Introuvables" valeur={nf.format(c.introuvable)} ton="rouge" detail="sans structure, lieu inconnu" />
      </div>

      {(c.sur > 0 || c.memes > 0) && (
        <Carte titre="Ce qui est sûr">
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <CheckCheck className="size-5 text-marque-600" />
            <span className="min-w-0 flex-1">
              <b>{nf.format(c.sur)}</b> fiche(s) sans structure dont le lieu écrit désigne une structure sans doute possible ({nf.format(c.surLieux)} lieu(x)) : elles y seront rattachées.{" "}
              <b>{nf.format(c.memes)}</b> fiche(s) dont le lieu écrit est leur structure, écrite autrement : la structure est confirmée. Aucun choix à faire.
            </span>
            {peutEnregistrer ? (
              <Bouton variante="principal" chargement={envoi} onClick={() => void appliquerSur()}>
                <CheckCheck /> Appliquer ce qui est sûr
              </Bouton>
            ) : (
              <span className="text-zinc-500">Réservé au DG (et aux administrateurs).</span>
            )}
          </div>
        </Carte>
      )}

      <Carte titre="Trancher et confirmer">
        <div className="space-y-3 text-[13px]">
          <Segments valeur={onglet} changer={(o) => (setOnglet(o), setPage(1))} options={(Object.keys(ONGLETS) as Onglet[]).map((o) => ({ valeur: o, libelle: `${ONGLETS[o].libelle} (${nf.format(compte(o))} fiches)` }))} />
          <p className="text-zinc-600">{ONGLETS[onglet].aide}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Liste value={dep} onChange={(e) => (setDep(e.target.value), setPage(1))} vide="Tous les départements" options={departements.map((d) => ({ valeur: d, libelle: d }))} />
            <Saisie placeholder="Chercher un lieu, une structure…" value={recherche} onChange={(e) => (setRecherche(e.target.value), setPage(1))} className="w-64" />
            <Bouton variante="discret" onClick={() => toutCocher(true)} title="Les lignes affichées (filtre compris) qui ont une école choisie">
              Tout cocher
            </Bouton>
            <Bouton variante="discret" onClick={() => toutCocher(false)}>
              Tout décocher
            </Bouton>
            {onglet === "ECARTS" && (
              <label className="flex cursor-pointer items-center gap-1.5 text-zinc-600">
                <input type="checkbox" checked={douteuxSeuls} onChange={(e) => (setDouteuxSeuls(e.target.checked), setPage(1))} /> Seulement les rattachements douteux ({nf.format(c.douteux)} fiches)
              </label>
            )}
            <span className="ml-auto text-zinc-500">{nf.format(total)} lieu(x)</span>
          </div>

          {!total ? (
            <Vide>Rien dans cette liste.</Vide>
          ) : onglet === "ECARTS" ? (
            <Tableau>
              <thead>
                <tr>
                  <th>Lieu de service écrit</th>
                  <th>Rattachée à (lieu de service)</th>
                  <th className="text-right">Fiches</th>
                  <th className="w-80">Que faire ?</th>
                </tr>
              </thead>
              <tbody>
                {tranche(ecarts).map((e) => (
                  <tr key={e.cle}>
                    <td>
                      <div className="font-medium">« {e.lieu} »</div>
                      {e.cycle && <div className="text-[11px] text-zinc-500">fiches du {CYCLES[e.cycle]?.toLowerCase() ?? e.cycle}</div>}
                      {e.douteux && (
                        <div className="mt-0.5 flex items-start gap-1 text-[11px] font-medium text-rouge-600">
                          <TriangleAlert className="mt-px size-3.5 shrink-0" /> Rattachement douteux : {e.douteux}
                        </div>
                      )}
                      {e.autre && <div className="text-[11px] text-or-700">Le lieu écrit désigne {e.autreSure ? "plutôt" : "peut-être"} « {e.autre.nom} »{e.autreSure ? "" : " (à confirmer)"}.</div>}
                    </td>
                    <td>
                      <div>{e.rattachee?.nom ?? "—"}</div>
                      <div className="text-[11px] text-zinc-500">{e.departement ?? ""}</div>
                    </td>
                    <td className="text-right tabular-nums">
                      <button type="button" className="cursor-pointer font-medium text-marque-700 hover:underline" title="Voir ces fiches" onClick={() => setGroupe({ sorte: "ecart", cle: e.cle, titre: `« ${e.lieu} » · rattachées à ${e.rattachee?.nom ?? "?"}` })}>
                        {nf.format(e.fiches)}
                      </button>
                    </td>
                    <td>
                      <Liste
                        className={`w-80 max-w-full ${decisions[e.cle] === "DETACHER" ? "ring-2 ring-rouge-200" : ""}`}
                        title={optionsEcart(e).find((o) => o.valeur === decisions[e.cle])?.libelle}
                        value={decisions[e.cle] ?? ""}
                        vide="Ne rien changer"
                        onChange={(x) => setDecisions((d) => ({ ...d, [e.cle]: x.target.value as DecisionEcart }))}
                        options={optionsEcart(e)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          ) : (
            <Tableau>
              <thead>
                <tr>
                  <th className="w-10"></th>
                  <th>Lieu de service écrit</th>
                  <th>Structure où rattacher</th>
                  <th className="text-right">Fiches</th>
                </tr>
              </thead>
              <tbody>
                {tranche(lieux).map((l) => (
                  <tr key={l.cle}>
                    <td>
                      <input type="checkbox" checked={!!coches[l.cle]} disabled={!ecoleChoisie(l)} title={ecoleChoisie(l) ? undefined : "Choisissez d’abord l’école"} onChange={(x) => cocher(l, x.target.checked)} />
                    </td>
                    <td>
                      <div className="font-medium">« {l.lieu} »</div>
                      <div className="text-[11px] text-zinc-500">
                        {l.departement ?? "département non renseigné"}
                        {l.cycle ? ` · ${CYCLES[l.cycle] ?? l.cycle}` : ""}
                      </div>
                    </td>
                    <td className="min-w-72">
                      <Liste
                        value={ecoleChoisie(l) ?? ""}
                        vide={l.etat === "INTROUVABLE" ? "Choisir l’école ou l’administration…" : undefined}
                        onChange={(e) => choisirEcole(l, Number(e.target.value))}
                        options={optionsEcoles(l)}
                      />
                      {l.ressemblance !== null && l.etat !== "INTROUVABLE" && (
                        <div className="mt-0.5">
                          <Badge ton={l.ressemblance >= 95 ? "vert" : "jaune"} titre="Ressemblance du lieu écrit et du nom de l’école">
                            noms à {l.ressemblance} %
                          </Badge>
                        </div>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <button type="button" className="cursor-pointer font-medium text-marque-700 tabular-nums hover:underline" title="Voir ces fiches" onClick={() => setGroupe({ sorte: "lieu", cle: l.cle, titre: `« ${l.lieu} »${l.departement ? ` · ${l.departement}` : ""}` })}>
                        {nf.format(l.fiches)}
                      </button>
                      <div className="text-[11px] text-zinc-500">
                        {Object.entries(l.statuts)
                          .map(([s, n]) => `${n} ${STATUTS[s] ?? s.toLowerCase()}`)
                          .join(", ")}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between">
              <Bouton variante="discret" disabled={p0 <= 1} onClick={() => setPage(p0 - 1)}>
                ← Précédent
              </Bouton>
              <span className="text-zinc-500">
                Page {p0} sur {pages}
              </span>
              <Bouton variante="discret" disabled={p0 >= pages} onClick={() => setPage(p0 + 1)}>
                Suivant →
              </Bouton>
            </div>
          )}
        </div>
      </Carte>

      <ExcelDDEPPSA departements={[...new Map([...r.lieux, ...r.ecarts].filter((x) => x.departementId && x.departement).map((x) => [x.departementId as number, x.departement as string])).entries()].sort((x, y) => x[1].localeCompare(y[1], "fr"))} />
      {groupe && <FichesDuGroupe groupe={groupe} fermer={() => setGroupe(null)} />}

      <Carte titre="Enregistrer">
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <Link2 className="size-5 text-marque-600" />
          <span>
            <b>{nf.format(fichesARattacher)}</b> fiche(s) seront rattachées ({nf.format(aRattacher.length)} lieu(x)) ; à trancher : <b>{nf.format(fichesAAligner)}</b> gardée(s) dans leur structure,{" "}
            <b>{nf.format(fichesADetacher)}</b> détachée(s), <b>{nf.format(fichesADeplacer)}</b> rattachée(s) ailleurs. Le lieu de service suit toujours la structure.
          </span>
          {peutEnregistrer ? (
            <Bouton variante="principal" className="ml-auto" chargement={envoi} disabled={!aRattacher.length && !nDecisions} onClick={enregistrer}>
              <Save /> Enregistrer
            </Bouton>
          ) : (
            <span className="ml-auto text-zinc-500">L’enregistrement est réservé au DG (et aux administrateurs).</span>
          )}
        </div>
      </Carte>
    </div>
  );
}

/** Exactement les fiches d'un groupe : nom (vers la fiche), naissance, statut, matricule, inspection écrite. */
function FichesDuGroupe({ groupe, fermer }: { groupe: { sorte: "lieu" | "ecart"; cle: string; titre: string }; fermer: () => void }) {
  const f = useApi<{ id: number; nom: string; statut: string; naissance: string | null; matricule: string | null; telephone: string | null; inspection: string | null; ecole: string | null; cycle: string | null; source: string | null }[]>(`/recensement/sans-ecole/fiches?sorte=${groupe.sorte}&cle=${encodeURIComponent(groupe.cle)}`);
  return (
    <Modale titre={`Fiches : ${groupe.titre}`} ouverte fermer={fermer} large>
      {f.erreur ? (
        <Alerte>{f.erreur}</Alerte>
      ) : !f.donnees ? (
        <Chargement />
      ) : (
        <div className="space-y-2 text-[13px]">
          <p className="text-zinc-600">{nf.format(f.donnees.length)} fiche(s). Ouvrez une fiche pour la corriger une à une.</p>
          <Tableau>
            <thead>
              <tr>
                <th>Nom et prénoms</th>
                <th>Naissance</th>
                <th>Statut</th>
                <th>Matricule</th>
                <th>Cycle</th>
                <th>Inspection écrite</th>
                {f.donnees.some((x) => x.source) && <th title="Le lieu écrit dans le registre des volontaires ou des communautaires, d’où vient la fiche">Lieu dans le registre d’origine</th>}
              </tr>
            </thead>
            <tbody>
              {f.donnees.map((x) => (
                <tr key={x.id}>
                  <td>
                    <Link href={`/personnel/agents/${x.id}`} target="_blank" className="font-medium text-marque-700 hover:underline">
                      {x.nom}
                    </Link>
                  </td>
                  <td>{x.naissance ?? "—"}</td>
                  <td>{STATUTS[x.statut] ?? x.statut.toLowerCase()}</td>
                  <td>{x.matricule ?? "—"}</td>
                  <td>{x.cycle ? (CYCLES[x.cycle] ?? x.cycle) : "—"}</td>
                  <td>{x.inspection ?? "—"}</td>
                  {f.donnees!.some((y) => y.source) && <td>{x.source ?? "—"}</td>}
                </tr>
              ))}
            </tbody>
          </Tableau>
        </div>
      )}
    </Modale>
  );
}

/**
 * L'Excel à envoyer aux DDEPPSA (DG, 23/11/2026) : une ligne par personne dont l'école est douteuse,
 * ce que le système propose, et deux colonnes jaunes pour leur réponse.
 */
function ExcelDDEPPSA({ departements }: { departements: [number, string][] }) {
  const [dep, setDep] = useState("");
  const [tout, setTout] = useState(false);
  const [parLieu, setParLieu] = useState(true);
  const [encours, setEncours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const telecharger = async () => {
    setEncours(true);
    setErreur(null);
    try {
      const nom = departements.find(([id]) => String(id) === dep)?.[1] ?? "toutes les DDEPPSA";
      await api.telecharger(`/recensement/sans-ecole/excel?${dep ? `departement=${dep}&` : ""}${tout ? "tout=1&" : ""}${parLieu ? "par=lieu" : ""}`, parLieu ? `Lieux écrits à reconnaître - ${nom}.xlsx` : `Agents sans école à vérifier - ${nom}.xlsx`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEncours(false);
    }
  };
  return (
    <Carte titre="Faire vérifier par les DDEPPSA">
      <div className="space-y-3 text-[13px]">
        <Segments
          valeur={parLieu ? "LIEU" : "PERSONNE"}
          changer={(v) => setParLieu(v === "LIEU")}
          options={[
            { valeur: "LIEU", libelle: "Une ligne par lieu écrit" },
            { valeur: "PERSONNE", libelle: "Une ligne par personne" },
          ]}
        />
        <p className="text-zinc-600">
          {parLieu
            ? "Les écoles et structures écrites sur les fiches sans rattachement, une seule fois chacune : ce que c’est (école, inspection, direction, administration ou simple nom de lieu), le nombre de fiches, la structure proposée par le système ou « introuvable ». Trois colonnes jaunes pour la réponse : le nom exact dans l’organigramme, ou la structure à créer. Une réponse corrige d’un coup toutes les fiches de ce lieu."
            : "Pour chaque personne dont l’école est douteuse (école probable, introuvable, ou lieu écrit différent de l’école) : son lieu écrit, l’école proposée par le système, son nom, sa naissance, son statut, son matricule, son téléphone. Deux colonnes jaunes pour la réponse de la DDEPPSA : l’école où l’agent travaille réellement, et une observation."}
        </p>
        {erreur && <Alerte>{erreur}</Alerte>}
        <div className="flex flex-wrap items-center gap-3">
          <Liste value={dep} onChange={(e) => setDep(e.target.value)} vide="Toutes les DDEPPSA (une synthèse en tête)" options={departements.map(([id, nom]) => ({ valeur: String(id), libelle: `DDEPPSA ${nom}` }))} />
          <label className="flex cursor-pointer items-center gap-1.5 text-zinc-600">
            <input type="checkbox" checked={tout} onChange={(e) => setTout(e.target.checked)} /> Inclure aussi les écoles trouvées (sûres)
          </label>
          <Bouton variante="principal" chargement={encours} onClick={() => void telecharger()}>
            <FileSpreadsheet /> Télécharger l’Excel
          </Bouton>
        </div>
      </div>
    </Carte>
  );
}
