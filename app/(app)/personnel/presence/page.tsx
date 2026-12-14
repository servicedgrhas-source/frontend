"use client";

import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AnalysePresence } from "@/components/presence/analyse-presence";
import { ChoixStructure, type StructureCourte } from "@/components/recensement/commun";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, BoutonIcone, Carte, Champ, Chargement, Chiffre, EnTete, Liste, Saisie, SaisieDate, Segments, Tableau, Vide } from "@/components/ui";
import { api, useApi } from "@/lib/api";

interface Semaine {
  structure: { id: number; nom: string };
  lundi: string;
  dates: string[];
  jours: string[];
  aujourdhui: string;
  agents: {
    id: number;
    nomComplet: string;
    fonction: string | null;
    horaire: Record<string, { debut: string | null; fin: string | null }> | null;
    /** Heures attendues chaque jour : emploi du temps, sinon horaire saisi, sinon heures par défaut. */
    prevu: Record<string, { debut: string | null; fin: string | null }>;
    source: "EDT" | "HORAIRE" | "DEFAUT";
    attendus: boolean[];
    saisies: Record<string, { statut: string; motif: string | null; arrivee: string | null; depart: string | null; retard: number | null }>;
    bilan: Bilan;
  }[];
  manquantes: number;
  /** Semaine validée ou terminée : ses alertes sont calculées. */
  finie: boolean;
  alertes: number;
  validee: { par: string | null; le: string } | null;
}
interface AlertePresence {
  code: "JOURS" | "HEURES" | "DEUX_SEMAINES";
  texte: string;
}
interface Bilan {
  joursAttendus: number;
  joursAbsent: number;
  minutesPrevues: number | null;
  minutesFaites: number | null;
  minutesRetard: number;
  alertes: AlertePresence[];
}
interface Rapport {
  du: string;
  au: string;
  semainesDues: string[];
  /** Premier pointage du système : les semaines ne sont dues qu'à partir de là. */
  lancement: string | null;
  taux: number | null;
  journeesAttendues: number;
  journeesPointees: number;
  tauxPointage: number | null;
  sansPointage: number;
  structures: {
    id: number;
    nom: string;
    type: string;
    departement: string | null;
    agents: number;
    presents: number;
    retards: number;
    justifies: number;
    absents: number;
    pointages: number;
    journeesAttendues: number;
    tauxPointage: number | null;
    taux: number | null;
    semainesNonValidees: string[];
  }[];
  absents: { agentId: number; nomComplet: string; structure: string; absences: number }[];
  /** Alertes de fin de semaine (semaines validées de la période). */
  alertes: { agentId: number; nomComplet: string; structure: string; lundi: string; alertes: AlertePresence[] }[];
}

/** 465 → « 7 h 45 ». */
const heures = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
};

const dateFr = (d: string) => d.split("-").reverse().join("/");
const decaler = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/**
 * Gestion des présences (DG, 14/12/2026) : le pointage se fait dans la fiche de chaque agent, par
 * le chef de sa structure ; ici, le traitement de ce qui est remonté : où l'on s'absente, qui
 * arrive en retard, les heures dues (décret : 7 h par jour, ou les heures de cours), les semaines
 * à valider et les structures qui ne pointent pas.
 */
export default function Presence() {
  const { profil } = useSession();
  const chef = profil.role === "STRUCTURE";
  const [vue, setVue] = useState<"analyse" | "heures" | "rapport">(() => (parametre("vue") === "heures" ? "heures" : parametre("vue") === "rapport" ? "rapport" : "analyse"));
  // Une seule structure pour les trois onglets : choisie une fois, elle suit partout (vide : toutes)
  const structures = useApi<StructureCourte[]>(chef ? null : "/recensement/structures");
  const [structure, setStructureBrute] = useState(() => (chef ? String(profil.structureId ?? "") : (parametre("structure") ?? "")));
  const setStructure = (x: string) => {
    setStructureBrute(x);
    // Gardée dans l'adresse : un rechargement ou un lien copié retrouve la même structure
    const u = new URL(window.location.href);
    if (x) u.searchParams.set("structure", x);
    else u.searchParams.delete("structure");
    window.history.replaceState(null, "", u);
  };
  /** Depuis le rapport : la semaine et les retards d'une structure. */
  const ouvrir = (id: number) => {
    setStructure(String(id));
    setVue("analyse");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="space-y-5">
      <EnTete
        titre="Gestion des présences"
        sousTitre="Le chef de la structure pointe chaque agent dans sa fiche (Personnel › Base du personnel › l’agent › Présence), chaque jour ou en fin de semaine. Ici, le traitement : où l’on s’absente, qui arrive en retard, les heures dues et les semaines à valider."
      />
      {!chef && (
        <Carte titre="Structure">
          {!structures.donnees ? (
            <Chargement texte="Chargement de l’organigramme…" />
          ) : (
            <ChoixStructure structures={structures.donnees} valeur={structure} changer={setStructure} vide="Toutes les structures" titre="Choisir la structure" />
          )}
        </Carte>
      )}
      {structure && <SemaineAValider key={structure} structure={structure} />}
      <Segments
        valeur={vue}
        changer={setVue}
        options={[
          { valeur: "analyse", libelle: "Retards et absences" },
          { valeur: "heures", libelle: "Heures dues" },
          { valeur: "rapport", libelle: chef ? "Bilan de ma structure" : "Structures qui pointent" },
        ]}
      />
      {vue === "analyse" ? <AnalysePresence structure={structure} /> : vue === "heures" ? <HeuresDues structure={structure} /> : <RapportPresence structure={structure} ouvrir={ouvrir} />}
    </div>
  );
}

const parametre = (k: string) => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(k));

/**
 * La semaine d'une structure : qui n'est pas encore pointé (lien vers sa fiche) et la validation
 * par le chef, qui clôt la semaine et fait tomber les alertes.
 */
function SemaineAValider({ structure }: { structure: string }) {
  const [date, setDate] = useState(() => parametre("date") ?? "");
  const s = useApi<Semaine>(`/presence/semaine?structure=${structure}${date ? `&date=${date}` : ""}`);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const g = s.donnees;
  // Agents avec des journées attendues, passées et vides
  const aPointer = (g?.agents ?? [])
    .map((a) => ({ a, jours: g!.dates.map((d, i) => (a.attendus[i] && d <= g!.aujourdhui && !a.saisies[d] ? i : -1)).filter((i) => i >= 0) }))
    .filter((x) => x.jours.length);
  return (
    <>
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {s.erreur && <Alerte>{s.erreur}</Alerte>}
      {erreur && <Alerte>{erreur}</Alerte>}
      {g && (
        <Carte
          titre={`${g.structure.nom} — semaine du ${dateFr(g.lundi)}`}
          actions={
            <div className="flex items-center gap-1">
              <BoutonIcone libelle="Semaine précédente" onClick={() => setDate(decaler(g.lundi, -7))}>
                <ChevronLeft />
              </BoutonIcone>
              <BoutonIcone libelle="Semaine suivante" disabled={decaler(g.lundi, 7) > g.aujourdhui} onClick={() => setDate(decaler(g.lundi, 7))}>
                <ChevronRight />
              </BoutonIcone>
            </div>
          }
        >
          <div className="-mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            <Badge ton="gris">{g.agents.length} agent(s) en poste</Badge>
            {g.validee ? (
              <Badge ton="vert">
                Validée par {g.validee.par} le {new Date(g.validee.le).toLocaleDateString("fr-FR")}
              </Badge>
            ) : g.manquantes ? (
              <Badge ton="jaune">{g.manquantes} journée(s) attendue(s) pas encore pointée(s)</Badge>
            ) : (
              <Badge ton="vert">Tout est pointé</Badge>
            )}
            {!!g.alertes && <Badge ton="rouge">{g.alertes} alerte(s)</Badge>}
            {!g.validee && !!g.agents.length && (
              <Bouton
                variante="principal"
                className="ml-auto"
                onClick={async () => {
                  setErreur(null);
                  try {
                    const r = await api.post<{ alertes: { agent: string; alertes: AlertePresence[] }[] }>("/presence/semaine/valider", { structureId: Number(structure), date: g.lundi });
                    setMessage(
                      r.alertes.length
                        ? `Semaine validée. ${r.alertes.length} agent(s) en alerte : ${r.alertes.map((x) => `${x.agent} (${x.alertes.map((a) => a.texte.toLowerCase()).join(" ; ")})`).join(" · ")}.`
                        : "Semaine validée. Aucune alerte.",
                    );
                    s.recharger();
                  } catch (e) {
                    setErreur((e as Error).message);
                  }
                }}
              >
                Valider la semaine
              </Bouton>
            )}
          </div>
          {!g.validee && !!aPointer.length && (
            <details className="mt-3">
              <summary className="cursor-pointer text-[12px] font-medium text-zinc-600">À pointer dans leur fiche ({aPointer.length} agent(s))</summary>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {aPointer.map(({ a, jours }) => (
                  <li key={a.id} className="text-[12px]">
                    <Link href={`/personnel/agents/${a.id}?semaine=${g.lundi}#presence`} className="font-medium text-marque-700 hover:underline">
                      {a.nomComplet}
                    </Link>{" "}
                    <span className="text-zinc-500">{jours.map((i) => g.jours[i].slice(0, 3).toLowerCase()).join(", ")}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Carte>
      )}
    </>
  );
}

interface LigneHeures {
  agentId: number;
  nomComplet: string;
  fonction: string | null;
  enseignant: boolean;
  structureId: number;
  structure: string;
  attendus: number;
  pointes: number;
  nonPointes: number;
  retards: number;
  absencesNonJustifiees: number;
  absencesJustifiees: number;
  coursManques: number;
  minutesPrevues: number;
  minutesDues: number;
  minutesJustifiees: number;
}

/**
 * Heures dues (décret) : pour chaque agent, les heures prévues et non faites sur la période
 * (retards, départs avant l'heure, cours manqués, absences non justifiées), par structure ou par agent.
 */
function HeuresDues({ structure }: { structure: string }) {
  const { profil, refs } = useSession();
  const central = !["STRUCTURE", "DDEPPSA"].includes(profil.role);
  const [du, setDu] = useState(`${AUJOURDHUI.slice(0, 8)}01`);
  const [au, setAu] = useState(AUJOURDHUI);
  const [departement, setDepartement] = useState("");
  const [par, setPar] = useState<"structure" | "agent">(structure ? "agent" : "structure");
  const [recherche, setRecherche] = useState("");
  const r = useApi<{ du: string; au: string; reglages: { debutDefaut: string; finDefaut: string }; agents: LigneHeures[] }>(
    `/presence/analyse?du=${du}&au=${au}${structure ? `&structure=${structure}` : departement ? `&departement=${departement}` : ""}`,
  );
  const mots = plat(recherche).split(/\s+/).filter(Boolean);
  const agents = (r.donnees?.agents ?? []).filter((l) => !mots.length || mots.every((m) => plat(`${l.nomComplet} ${l.structure} ${l.fonction ?? ""}`).includes(m)));
  const total = (k: keyof LigneHeures) => agents.reduce((n, l) => n + (Number(l[k]) || 0), 0);
  const taux = (dues: number, prevues: number) => (prevues ? `${((100 * dues) / prevues).toFixed(2).replace(".", ",")} %` : "—");
  const parStructure = [...agents.reduce((m, l) => {
    const x = m.get(l.structureId) ?? { id: l.structureId, nom: l.structure, agents: 0, avecDues: 0, prevues: 0, dues: 0, absences: 0, nonPointes: 0 };
    x.agents++;
    if (l.minutesDues) x.avecDues++;
    x.prevues += l.minutesPrevues;
    x.dues += l.minutesDues;
    x.absences += l.absencesNonJustifiees;
    x.nonPointes += l.nonPointes;
    m.set(l.structureId, x);
    return m;
  }, new Map<number, { id: number; nom: string; agents: number; avecDues: number; prevues: number; dues: number; absences: number; nonPointes: number }>()).values()].sort((a, b) => b.dues - a.dues || a.nom.localeCompare(b.nom));
  const parAgent = [...agents].sort((a, b) => b.minutesDues - a.minutesDues || a.nomComplet.localeCompare(b.nomComplet));
  return (
    <div className="space-y-5">
      <Carte titre="Période">
        <div className="grid gap-3 md:grid-cols-4">
          <Champ libelle="Du">
            <SaisieDate aria-label="Début de la période" value={du} onChange={(v) => v && setDu(v)} />
          </Champ>
          <Champ libelle="Au">
            <SaisieDate aria-label="Fin de la période" value={au} onChange={(v) => v && setAu(v > AUJOURDHUI ? AUJOURDHUI : v)} />
          </Champ>
          {central && !structure && (
            <Champ libelle="Département">
              <Liste value={departement} onChange={(e) => setDepartement(e.target.value)} vide="Tous" options={refs.departements.map((x) => ({ valeur: String(x.id), libelle: x.nom }))} />
            </Champ>
          )}
        </div>
        <p className="mt-3 text-[12px] text-zinc-500">
          Heures dues : les heures prévues et non faites, d’après le décret. Prévues : 7 h par jour pour l’administration
          {r.donnees ? ` (${r.donnees.reglages.debutDefaut}–${r.donnees.reglages.finDefaut} sans horaire saisi)` : ""}, ses heures de cours pour un enseignant. Dues : retards, départs avant l’heure,
          cours manqués et absences non justifiées. Une absence justifiée ne se doit pas ; une journée non pointée ne compte pas.
        </p>
      </Carte>
      {r.erreur ? (
        <Alerte>{r.erreur}</Alerte>
      ) : !r.donnees ? (
        <Chargement texte="Calcul des heures prévues et des heures faites…" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Chiffre libelle="Heures dues" valeur={heures(total("minutesDues"))} ton={total("minutesDues") ? "rouge" : undefined} detail={`${taux(total("minutesDues"), total("minutesPrevues"))} des heures prévues`} />
            <Chiffre libelle="Heures prévues (journées pointées)" valeur={heures(total("minutesPrevues"))} detail={`${agents.length} agent(s)`} />
            <Chiffre libelle="Agents qui doivent des heures" valeur={agents.filter((l) => l.minutesDues).length} detail={`sur ${agents.length}`} />
            <Chiffre libelle="Journées non pointées" valeur={total("nonPointes")} ton={total("nonPointes") ? "jaune" : undefined} detail="pas comptées : à pointer dans les fiches" />
          </div>
          <Carte titre={par === "structure" ? "Par structure" : "Par agent"}>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <Segments
                valeur={par}
                changer={setPar}
                options={[
                  { valeur: "structure", libelle: "Par structure" },
                  { valeur: "agent", libelle: "Par agent" },
                ]}
              />
              <div className="relative min-w-64 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
                <Saisie value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un agent, une structure…" className="pl-9" />
              </div>
            </div>
            {!agents.length ? (
              <Vide>Aucun pointage dans la période : les chefs pointent leurs agents dans leur fiche.</Vide>
            ) : par === "structure" ? (
              <Tableau>
                <thead>
                  <tr>
                    <th>Structure</th>
                    <th className="text-right">Agents</th>
                    <th className="text-right">Qui doivent des heures</th>
                    <th className="text-right">Heures dues</th>
                    <th className="text-right">Part des heures prévues</th>
                    <th className="text-right">Absences non justifiées</th>
                    <th className="text-right">Journées non pointées</th>
                  </tr>
                </thead>
                <tbody>
                  {parStructure.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <button
                          type="button"
                          className="text-left font-medium text-marque-700 hover:underline"
                          onClick={() => {
                            setRecherche(x.nom);
                            setPar("agent");
                          }}
                        >
                          {x.nom}
                        </button>
                      </td>
                      <td className="text-right tabular-nums">{x.agents}</td>
                      <td className="text-right tabular-nums">{x.avecDues}</td>
                      <td className={`text-right font-semibold tabular-nums ${x.dues ? "text-rouge-600" : ""}`}>{heures(x.dues)}</td>
                      <td className="text-right tabular-nums">{taux(x.dues, x.prevues)}</td>
                      <td className="text-right tabular-nums">{x.absences}</td>
                      <td className="text-right tabular-nums">{x.nonPointes}</td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            ) : (
              <Tableau>
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th className="text-right">Heures dues</th>
                    <th className="text-right">Prévues</th>
                    <th className="text-right">Retards</th>
                    <th className="text-right">Absences non justifiées</th>
                    <th className="text-right">Cours manqués</th>
                  </tr>
                </thead>
                <tbody>
                  {parAgent.slice(0, 500).map((l) => (
                    <tr key={`${l.structureId}-${l.agentId}`}>
                      <td>
                        <Link href={`/personnel/agents/${l.agentId}#presence`} className="font-medium text-marque-700 hover:underline">
                          {l.nomComplet}
                        </Link>
                        <div className="text-[11px] text-zinc-400">{[l.fonction, l.structure].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className={`text-right font-semibold tabular-nums ${l.minutesDues ? "text-rouge-600" : ""}`}>{heures(l.minutesDues)}</td>
                      <td className="text-right tabular-nums">{heures(l.minutesPrevues)}</td>
                      <td className="text-right tabular-nums">{l.retards}</td>
                      <td className="text-right tabular-nums">{l.absencesNonJustifiees}</td>
                      <td className="text-right tabular-nums">{l.enseignant ? l.coursManques : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            )}
          </Carte>
        </>
      )}
    </div>
  );
}

/** Aujourd'hui à Brazzaville (UTC+1), comme le serveur. */
const AUJOURDHUI = new Date(Date.now() + 3600_000).toISOString().slice(0, 10);

/** Texte sans accents ni majuscules : « ecole » trouve « École ». */
const plat = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

type TriRapport = "nom" | "pointage" | "absents" | "semaines" | "agents";
const PAR_PAGE = 100;

function RapportPresence({ structure, ouvrir }: { structure: string; ouvrir: (id: number) => void }) {
  const { profil, refs } = useSession();
  const aujourdhui = AUJOURDHUI;
  const chef = profil.role === "STRUCTURE";
  const [du, setDu] = useState(decaler(aujourdhui, -27));
  const [au, setAu] = useState(aujourdhui);
  const [departement, setDepartement] = useState("");
  const [recherche, setRecherche] = useState("");
  const [genre, setGenre] = useState<"" | "scolaire" | "administration">("");
  const [etat, setEtat] = useState<"" | "retard" | "ajour">("");
  const [tri, setTri] = useState<TriRapport>("nom");
  const [nb, setNb] = useState(PAR_PAGE);
  // Une structure choisie en haut de la page : le département ne s'applique plus
  const r = useApi<Rapport>(`/presence/rapport?du=${du}&au=${au}${structure ? `&structure=${structure}` : `&departement=${departement}`}`);
  // Recherche (sans accents, sur le nom et le département), type de structure, état, puis tri
  const mots = plat(recherche).split(/\s+/).filter(Boolean);
  const lignes = (r.donnees?.structures ?? [])
    .filter((x) => !genre || (x.type === "ETABLISSEMENT") === (genre === "scolaire"))
    .filter((x) => !etat || (x.semainesNonValidees.length > 0) === (etat === "retard"))
    .filter((x) => {
      if (!mots.length) return true;
      const t = plat(`${x.nom} ${x.departement ?? ""}`);
      return mots.every((m) => t.includes(m));
    })
    .sort((a, b) =>
      tri === "pointage"
        ? (a.tauxPointage ?? 101) - (b.tauxPointage ?? 101) || a.nom.localeCompare(b.nom)
        : tri === "absents"
          ? b.absents - a.absents || a.nom.localeCompare(b.nom)
          : tri === "semaines"
            ? b.semainesNonValidees.length - a.semainesNonValidees.length || a.nom.localeCompare(b.nom)
            : tri === "agents"
              ? b.agents - a.agents || a.nom.localeCompare(b.nom)
              : a.nom.localeCompare(b.nom, "fr"),
    );
  const central = !["DDEPPSA", "STRUCTURE"].includes(profil.role);
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Champ libelle="Du">
          <SaisieDate aria-label="Début de la période" value={du} onChange={(v) => v && setDu(v)} />
        </Champ>
        <Champ libelle="Au">
          <SaisieDate aria-label="Fin de la période" value={au} onChange={(v) => v && setAu(v > aujourdhui ? aujourdhui : v)} />
        </Champ>
        {central && !structure && (
          <Champ libelle="Département">
            <Liste className="w-56" value={departement} onChange={(e) => setDepartement(e.target.value)} vide="Tous" options={refs.departements.map((x) => ({ valeur: x.id, libelle: x.nom }))} />
          </Champ>
        )}
      </div>
      {r.erreur && <Alerte>{r.erreur}</Alerte>}
      {!r.donnees ? (
        <Chargement texte="Calcul du rapport : journées attendues et pointées de chaque structure…" />
      ) : (
        <>
          {!r.donnees.lancement && <Alerte ton="bleu">Aucun pointage n’a encore été fait dans le système : rien n’est dû pour l’instant.</Alerte>}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Chiffre
              libelle="Taux de pointage"
              ton={r.donnees.tauxPointage !== null && r.donnees.tauxPointage < 80 ? "rouge" : "vert"}
              valeur={r.donnees.tauxPointage === null ? "—" : `${r.donnees.tauxPointage} %`}
              detail={`${r.donnees.journeesPointees} journée(s) pointée(s) sur ${r.donnees.journeesAttendues} attendue(s)`}
            />
            <Chiffre libelle="Taux de présence" valeur={r.donnees.taux === null ? "—" : `${r.donnees.taux} %`} detail="présents (à l’heure ou en retard) sur les journées pointées" />
            <Chiffre libelle={chef ? "Agents en poste" : "Structures qui doivent pointer"} valeur={chef ? r.donnees.structures.reduce((n, s) => n + s.agents, 0) : r.donnees.structures.length} detail={chef ? "ceux que l’on pointe" : "celles qui ont des agents en poste"} />
            <Chiffre
              libelle={chef ? "Semaines à valider" : "Structures en retard de pointage"}
              valeur={chef ? r.donnees.structures.reduce((n, s) => n + s.semainesNonValidees.length, 0) : r.donnees.sansPointage}
              ton={r.donnees.sansPointage ? "rouge" : "vert"}
              detail={`${r.donnees.semainesDues.length} semaine(s) terminée(s) à valider dans la période${r.donnees.lancement ? ` (présence suivie depuis le ${dateFr(r.donnees.lancement)})` : ""}`}
            />
          </div>
          <Carte titre="Par structure">
            <p className="-mt-2 mb-3 text-[12px] leading-relaxed text-zinc-500">
              Chaque semaine, le chef de la structure pointe ses agents puis <strong>valide la semaine</strong> (dans la fiche de chaque agent). Agents : ceux en poste (les seuls que l’on
              pointe). Journées attendues : les jours de travail de chaque agent (son emploi du temps, sinon son horaire, sinon du lundi au vendredi), depuis la mise en service de la présence.
              Le pointage dit si le chef pointe vraiment ; la présence ne compte que les journées pointées. La dernière colonne donne les semaines terminées qu’il n’a pas encore validées. Les
              retards en minutes, les départs avant l’heure et les cours manqués sont dans « Retards et absences ».
            </p>
            {!chef && r.donnees.structures.length > 1 && (
              <div className="mb-3 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative min-w-64 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
                    <Saisie
                      aria-label="Rechercher une structure"
                      placeholder="Rechercher une structure ou un département…"
                      className="pl-9"
                      value={recherche}
                      onChange={(e) => {
                        setRecherche(e.target.value);
                        setNb(PAR_PAGE);
                      }}
                    />
                  </div>
                  <Liste
                    aria-label="Trier par"
                    className="w-72"
                    value={tri}
                    onChange={(e) => setTri(e.target.value as TriRapport)}
                    options={[
                      { valeur: "nom", libelle: "Trier : nom" },
                      { valeur: "pointage", libelle: "Trier : les moins pointées d’abord" },
                      { valeur: "semaines", libelle: "Trier : le plus de semaines non validées" },
                      { valeur: "absents", libelle: "Trier : le plus d’absences non justifiées" },
                      { valeur: "agents", libelle: "Trier : le plus d’agents" },
                    ]}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Segments
                    valeur={genre}
                    changer={(v) => {
                      setGenre(v);
                      setNb(PAR_PAGE);
                    }}
                    options={[
                      { valeur: "", libelle: "Toutes les structures" },
                      { valeur: "scolaire", libelle: "Scolaires" },
                      { valeur: "administration", libelle: "Administratives" },
                    ]}
                  />
                  <Segments
                    valeur={etat}
                    changer={(v) => {
                      setEtat(v);
                      setNb(PAR_PAGE);
                    }}
                    options={[
                      { valeur: "", libelle: "Toutes" },
                      { valeur: "retard", libelle: "En retard de pointage" },
                      { valeur: "ajour", libelle: "À jour" },
                    ]}
                  />
                  <span className="text-[12px] text-zinc-500">{lignes.length} structure(s)</span>
                </div>
              </div>
            )}
            {!r.donnees.structures.length ? (
              <Vide>Aucune structure avec des agents rattachés dans votre périmètre.</Vide>
            ) : !lignes.length ? (
              <Vide>Aucune structure ne correspond à la recherche ou aux filtres choisis.</Vide>
            ) : (
              <Tableau>
                <thead>
                  <tr>
                    <th>Structure</th>
                    <th className="text-right">Agents en poste</th>
                    <th className="text-right">Journées pointées / attendues</th>
                    <th className="text-right">Retards</th>
                    <th className="text-right">Absences justifiées</th>
                    <th className="text-right">Absences non justifiées</th>
                    <th className="text-right">Présence</th>
                    <th title="Semaines terminées que le chef de la structure n’a pas encore pointées et validées">Semaines pas encore validées par le chef</th>
                  </tr>
                </thead>
                <tbody>
                  {lignes.slice(0, nb).map((s) => (
                    <tr key={s.id}>
                      <td>
                        <button type="button" onClick={() => ouvrir(s.id)} className="text-left font-medium text-marque-700 hover:underline" title="Voir sa semaine et ses retards">
                          {s.nom}
                        </button>
                        <div className="text-[11px] text-zinc-400">{s.departement ?? ""}</div>
                      </td>
                      <td className="text-right tabular-nums">{s.agents}</td>
                      <td className="text-right tabular-nums">
                        {s.pointages} / {s.journeesAttendues}
                        {s.tauxPointage !== null && <div className={`text-[11px] ${s.tauxPointage < 80 ? "font-semibold text-rouge-600" : "text-zinc-400"}`}>{s.tauxPointage} % pointé</div>}
                      </td>
                      <td className="text-right tabular-nums">{s.retards}</td>
                      <td className="text-right tabular-nums">{s.justifies}</td>
                      <td className={`text-right tabular-nums ${s.absents ? "font-semibold text-rouge-600" : ""}`}>{s.absents}</td>
                      <td className="text-right tabular-nums">{s.taux === null ? "—" : `${s.taux} %`}</td>
                      <td className="text-[12px]">
                        {s.semainesNonValidees.length ? (
                          <span className="text-rouge-600">
                            <strong>{s.semainesNonValidees.length} semaine(s)</strong>
                            <span className="block text-[11px]">{s.semainesNonValidees.map((l) => `du ${dateFr(l).slice(0, 5)} au ${dateFr(decaler(l, 5)).slice(0, 5)}`).join(" · ")}</span>
                          </span>
                        ) : (
                          <span className="text-marque-700">à jour</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            )}
            {lignes.length > nb && (
              <div className="mt-3 flex items-center justify-center gap-3 text-[12px] text-zinc-500">
                {nb} affichée(s) sur {lignes.length}
                <Bouton variante="secondaire" onClick={() => setNb(nb + PAR_PAGE)}>
                  Afficher {Math.min(PAR_PAGE, lignes.length - nb)} de plus
                </Bouton>
              </div>
            )}
          </Carte>
          <Carte titre={`Alertes de fin de semaine (${r.donnees.alertes.length})`}>
            <p className="-mt-2 mb-3 text-[12px] text-zinc-500">
              Pour chaque semaine validée : absent plus de la moitié des jours attendus, moins de la moitié des heures prévues, ou deux semaines d’affilée sans travailler.
            </p>
            {!r.donnees.alertes.length ? (
              <Vide>Aucune alerte sur les semaines validées de la période.</Vide>
            ) : (
              <Tableau>
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Structure</th>
                    <th>Semaine</th>
                    <th>Alerte</th>
                  </tr>
                </thead>
                <tbody>
                  {r.donnees.alertes.map((a) => (
                    <tr key={`${a.agentId}-${a.lundi}`}>
                      <td>
                        <Link href={`/personnel/agents/${a.agentId}`} className="font-medium text-marque-700 hover:underline">
                          {a.nomComplet}
                        </Link>
                      </td>
                      <td className="text-[12px] text-zinc-600">{a.structure}</td>
                      <td className="text-[12px] whitespace-nowrap">du {dateFr(a.lundi)}</td>
                      <td className="text-[12px] text-rouge-600">
                        {a.alertes.map((x) => (
                          <div key={x.code}>{x.texte}</div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            )}
          </Carte>
          {!!r.donnees.absents.length && (
            <Carte titre="Absences non justifiées les plus nombreuses">
              <Tableau>
                <tbody>
                  {r.donnees.absents.map((a) => (
                    <tr key={a.agentId}>
                      <td>
                        <Link href={`/personnel/agents/${a.agentId}`} className="font-medium text-marque-700 hover:underline">
                          {a.nomComplet}
                        </Link>
                      </td>
                      <td className="text-[12px] text-zinc-600">{a.structure}</td>
                      <td className="text-right font-semibold text-rouge-600 tabular-nums">{a.absences} jour(s)</td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            </Carte>
          )}
        </>
      )}
    </>
  );
}
