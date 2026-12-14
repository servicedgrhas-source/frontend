"use client";

import { CalendarClock, ChevronLeft, ChevronRight, Clock, LogIn, LogOut, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { duree, SOURCE_HORAIRE, type AnalyseJour, type Cours, type ReglagesPresence } from "@/components/presence/pointage-jour";
import { useSession } from "@/components/session";
import { Alerte, Badge, Bouton, BoutonIcone, Carte, Champ, Chargement, Modale, Saisie, Vide } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { CYCLE_PRESENCE, STATUTS_PRESENCE } from "@/lib/ecoles";

type Prevu = Record<string, { debut: string | null; fin: string | null }>;
interface Saisie {
  statut: string;
  motif: string | null;
  arrivee: string | null;
  depart: string | null;
  retard: number | null;
  analyse?: AnalyseJour;
}
export interface AgentSemaine {
  id: number;
  nomComplet: string;
  fonction: string | null;
  horaire: Prevu | null;
  prevu: Prevu;
  source: "EDT" | "HORAIRE" | "DEFAUT";
  cours: Record<string, Cours[]>;
  attendus: boolean[];
  saisies: Record<string, Saisie>;
  bilan: {
    joursAttendus: number;
    joursAbsent: number;
    minutesPrevues: number | null;
    minutesFaites: number | null;
    minutesRetard: number;
    alertes: { code: string; texte: string }[];
  };
}
interface Semaine {
  structure: { id: number; nom: string };
  lundi: string;
  dates: string[];
  jours: string[];
  aujourdhui: string;
  agents: AgentSemaine[];
  validee: { par: string | null; le: string } | null;
  reglages: ReglagesPresence;
}
interface BilanPeriode {
  du: string;
  au: string;
  agents: {
    attendus: number;
    pointes: number;
    retards: number;
    minutesRetard: number;
    departsAnticipes: number;
    coursManques: number;
    absencesJustifiees: number;
    absencesNonJustifiees: number;
    nonPointes: number;
    minutesPrevues: number;
    minutesDues: number;
  }[];
}

const jourCourt = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const decaler = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const maintenant = () => new Date().toTimeString().slice(0, 5);
/** Durée lisible ; zéro s’écrit « 0 h ». */
const duree0 = (m: number) => (m ? duree(m) : "0 h");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/**
 * Présence d'un agent, dans sa fiche (DG, 14/12/2026) : le chef pointe chaque agent depuis sa fiche,
 * comme il l'évalue. Aujourd'hui (arrivée, départ, absence), la semaine jour par jour, ses heures de
 * travail, et ce qu'il doit : les heures prévues et non faites (décret), du mois en cours.
 * « Gestion des présences » ne fait plus que le traitement : où l'on s'absente, qui doit des heures.
 */
export function CartePresence({ agentId, structureId }: { agentId: number; structureId: number | null }) {
  const { profil } = useSession();
  const ecrire = profil.role !== "VISITEUR";
  // Ouverte depuis une alerte de présence (« ?semaine=… ») : cette semaine-là
  const [date, setDate] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("semaine") ?? "")));
  const s = useApi<Semaine>(structureId ? `/presence/semaine?structure=${structureId}&agent=${agentId}${date ? `&date=${date}` : ""}` : null);
  const g = s.donnees;
  const a = g?.agents[0];
  // Bilan du mois en cours (jusqu'à aujourd'hui)
  const auj = g?.aujourdhui ?? "";
  const debutMois = auj ? `${auj.slice(0, 8)}01` : "";
  const m = useApi<BilanPeriode>(structureId && auj ? `/presence/analyse?structure=${structureId}&agent=${agentId}&du=${debutMois}&au=${auj}` : null);
  const b = m.donnees?.agents[0];
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [absence, setAbsence] = useState<{ date: string; justifiee: boolean } | null>(null);
  const [motif, setMotif] = useState("");
  const [heuresOuvertes, setHeuresOuvertes] = useState(false);
  const [horaireOuvert, setHoraireOuvert] = useState(false);
  const [heure, setHeure] = useState<{ arrivee?: string; depart?: string }>({});

  // Arrivé par un lien « #presence » ou « #evaluations » (alertes, Gestion des présences ou des
  // évaluations) : la fiche se charge après l'ouverture, on descend une fois qu'elle est là
  const descendu = useRef(false);
  useEffect(() => {
    if (!g || descendu.current) return;
    descendu.current = true;
    const cible = window.location.hash.slice(1);
    if (cible === "presence" || cible === "evaluations") setTimeout(() => document.getElementById(cible)?.scrollIntoView({ behavior: "smooth", block: "start" }), 200);
  }, [g]);

  const recharger = () => {
    s.recharger();
    m.recharger();
  };
  async function noter(d: string, x: { statut: string | null; arrivee?: string | null; depart?: string | null; motif?: string | null }) {
    if (!a || !structureId) return;
    setErreur(null);
    setEnvoi(true);
    const avant = a.saisies[d];
    try {
      await api.put("/presence/semaine", {
        structureId,
        saisies: [
          {
            agentId: a.id,
            date: d,
            statut: x.statut,
            motif: x.motif !== undefined ? x.motif : (avant?.motif ?? null),
            arrivee: x.arrivee !== undefined ? x.arrivee : (avant?.arrivee ?? null),
            depart: x.depart !== undefined ? x.depart : (avant?.depart ?? null),
          },
        ],
      });
      setHeure({});
      recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  if (!structureId)
    return (
      <Carte titre="Présence">
        <p className="text-[13px] text-zinc-500">Sans lieu de service, la présence ne se suit pas : rattachez d’abord l’agent à sa structure (en haut de la fiche).</p>
      </Carte>
    );

  const i = g ? g.dates.indexOf(auj) : -1;
  const p = a && i >= 0 ? a.saisies[auj] : undefined;
  const absent = !!p?.statut.startsWith("ABSENT");
  const ferme = !!g?.validee;
  const prevuAuj = a && i >= 0 ? a.prevu[String(i + 1)] : undefined;
  const x = p?.analyse;
  const arrivee = heure.arrivee ?? p?.arrivee ?? "";
  const depart = heure.depart ?? p?.depart ?? "";

  return (
    <div id="presence" className="scroll-mt-24">
      <Carte
        titre="Présence"
        actions={
          g && (
            <div className="flex items-center gap-1">
              {a && ecrire && (
                <BoutonIcone libelle="Jours et heures de travail" onClick={() => setHoraireOuvert(true)}>
                  <CalendarClock />
                </BoutonIcone>
              )}
              <BoutonIcone libelle="Semaine précédente" onClick={() => setDate(decaler(g.lundi, -7))}>
                <ChevronLeft />
              </BoutonIcone>
              <BoutonIcone libelle="Semaine suivante" disabled={decaler(g.lundi, 7) > g.aujourdhui} onClick={() => setDate(decaler(g.lundi, 7))}>
                <ChevronRight />
              </BoutonIcone>
            </div>
          )
        }
      >
        {s.erreur && <Alerte>{s.erreur}</Alerte>}
        {erreur && <Alerte>{erreur}</Alerte>}
        {!g ? (
          !s.erreur && <Chargement texte="Chargement de sa semaine…" />
        ) : !a ? (
          <Vide>L’agent n’est pas en poste dans {g.structure.nom} : il n’y a rien à pointer.</Vide>
        ) : (
          <div className="space-y-4">
            <p className="-mt-2 text-[12px] text-zinc-500">
              Le chef de la structure pointe l’agent ici, chaque jour ou en fin de semaine, puis valide la semaine (Gestion des présences). Heures prévues : {SOURCE_HORAIRE[a.source]}
              {a.source === "EDT" ? " (du premier au dernier cours)" : ""}.
            </p>

            {/* Aujourd'hui */}
            {i >= 0 && (
              <div className="rounded-2xl bg-zinc-50 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13px]">
                    <span className="font-semibold">
                      Aujourd’hui, {g.jours[i].toLowerCase()} {jourCourt(auj)}
                    </span>
                    <span className="ml-2 text-zinc-500">{a.attendus[i] && prevuAuj?.debut ? `prévu ${prevuAuj.debut}–${prevuAuj.fin}` : "pas attendu aujourd’hui"}</span>
                  </div>
                  {x && p?.arrivee && (
                    <div className="text-[12px]">
                      {x.retard ? (
                        <span className={`font-semibold ${x.retardGrave ? "text-rouge-600" : "text-or-700"}`}>
                          {x.retardGrave && <TriangleAlert className="mr-1 inline size-3.5" />}
                          {duree(x.retard)} de retard
                        </span>
                      ) : (
                        <span className="font-medium text-marque-700">À l’heure</span>
                      )}
                      {!!x.departAnticipe && <span className="ml-2 font-medium text-or-700">parti {duree(x.departAnticipe)} avant la fin</span>}
                      {!!x.coursManques.length && <span className="ml-2 text-rouge-600">{x.coursManques.length} cours manqué(s)</span>}
                    </div>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {absent ? (
                    <Badge ton={p!.statut === "ABSENT" ? "rouge" : "bleu"}>
                      {STATUTS_PRESENCE[p!.statut].libelle}
                      {p!.motif ? ` : ${p!.motif}` : ""}
                    </Badge>
                  ) : (
                    <>
                      <Saisie
                        type="time"
                        aria-label="Heure d’arrivée"
                        value={arrivee}
                        disabled={ferme || !ecrire}
                        onChange={(e) => setHeure((h) => ({ ...h, arrivee: e.target.value }))}
                        onBlur={() => arrivee && arrivee !== (p?.arrivee ?? "") && void noter(auj, { statut: "PRESENT", arrivee })}
                        className="w-24"
                      />
                      {!p?.arrivee && ecrire && (
                        <Bouton variante="principal" disabled={ferme || envoi} onClick={() => void noter(auj, { statut: "PRESENT", arrivee: maintenant() })}>
                          <LogIn /> Arrivé
                        </Bouton>
                      )}
                      {p?.arrivee && (
                        <>
                          <Saisie
                            type="time"
                            aria-label="Heure de départ"
                            value={depart}
                            disabled={ferme || !ecrire}
                            onChange={(e) => setHeure((h) => ({ ...h, depart: e.target.value }))}
                            onBlur={() => depart !== (p?.depart ?? "") && void noter(auj, { statut: "PRESENT", depart: depart || null })}
                            className="w-24"
                          />
                          {!p.depart && ecrire && (
                            <Bouton disabled={ferme || envoi} onClick={() => void noter(auj, { statut: "PRESENT", depart: maintenant() })}>
                              <LogOut /> Parti
                            </Bouton>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {!ferme && ecrire && !absent && !p?.arrivee && (
                    <>
                      <Bouton variante="danger" disabled={envoi} onClick={() => setAbsence({ date: auj, justifiee: false })}>
                        Absent
                      </Bouton>
                      <Bouton disabled={envoi} onClick={() => setAbsence({ date: auj, justifiee: true })}>
                        Absent justifié
                      </Bouton>
                    </>
                  )}
                  {!ferme && ecrire && (absent || p?.arrivee) && (
                    <button type="button" className="text-[11px] text-zinc-400 hover:text-rouge-600 hover:underline" onClick={() => void noter(auj, { statut: null, arrivee: null, depart: null, motif: null })}>
                      annuler
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* La semaine */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="font-medium text-zinc-700">Semaine du {g.lundi.split("-").reverse().join("/")}</span>
                {g.validee ? <Badge ton="vert">Validée par {g.validee.par} : plus modifiable</Badge> : <Badge ton="gris">Pas encore validée</Badge>}
                {!ferme && ecrire && (
                  <button type="button" className="ml-auto flex items-center gap-1 text-[12px] font-medium text-marque-700 hover:underline" onClick={() => setHeuresOuvertes(true)}>
                    <Clock className="size-3.5" /> Heures d’arrivée et de départ de la semaine
                  </button>
                )}
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {g.dates.map((d, k) => {
                  const v = a.saisies[d]?.statut ?? "";
                  const futur = d > auj;
                  return (
                    <div key={d} className="text-center">
                      <div className={`text-[11px] font-medium ${d === auj ? "text-marque-700" : "text-zinc-500"}`}>
                        {g.jours[k].slice(0, 3)} {jourCourt(d)}
                      </div>
                      <button
                        type="button"
                        disabled={futur || ferme || !ecrire || envoi}
                        title={v ? STATUTS_PRESENCE[v].libelle : a.attendus[k] ? "À pointer : touchez pour changer" : "Pas un jour de travail"}
                        onClick={() => void noter(d, { statut: CYCLE_PRESENCE[(CYCLE_PRESENCE.indexOf(v) + 1) % CYCLE_PRESENCE.length] || null })}
                        className={`mt-0.5 h-9 w-full rounded-lg text-[12px] font-semibold transition ${
                          v ? STATUTS_PRESENCE[v].classe : a.attendus[k] ? (futur ? "bg-zinc-50" : "bg-white ring-1 ring-zinc-300") : "bg-zinc-100 text-zinc-300"
                        } disabled:cursor-not-allowed`}
                      >
                        {v ? STATUTS_PRESENCE[v].court : a.attendus[k] && !futur ? "·" : ""}
                      </button>
                      {a.saisies[d]?.arrivee && (
                        <div className="mt-0.5 text-[10px] leading-tight text-zinc-500 tabular-nums">
                          {a.saisies[d].arrivee}
                          {a.saisies[d].depart ? `–${a.saisies[d].depart}` : ""}
                          {!!a.saisies[d].retard && <div className="text-or-700">+{a.saisies[d].retard} min</div>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {!Object.keys(a.saisies).length ? (
                <div className="mt-2 text-[12px] text-zinc-500">Semaine pas encore pointée : rien ne se calcule tant qu’aucun jour n’est noté.</div>
              ) : (
              <div className="mt-2 text-[12px] text-zinc-600">
                {a.bilan.joursAbsent ? <span className="font-medium text-rouge-600">{a.bilan.joursAbsent} absence(s)</span> : "Aucune absence"} sur {a.bilan.joursAttendus} jour(s) attendu(s)
                {a.bilan.minutesPrevues !== null && (
                  <>
                    {" "}
                    · {duree0(a.bilan.minutesFaites ?? 0)} faites sur {duree0(a.bilan.minutesPrevues)} prévues
                  </>
                )}
                {a.bilan.alertes.map((y) => (
                  <div key={y.code} className="mt-0.5 flex items-start gap-1 font-medium text-rouge-600">
                    <TriangleAlert className="mt-px size-3 shrink-0" /> {y.texte}
                  </div>
                ))}
              </div>
              )}
            </div>

            {/* Ce qu'il doit ce mois-ci */}
            {b && (
              <div className="grid gap-2 rounded-2xl border border-zinc-200 p-3 text-[12px] sm:grid-cols-4">
                <div className="sm:col-span-4 text-[12px] font-medium text-zinc-700">Depuis le 1er {MOIS[Number(auj.slice(5, 7)) - 1]}</div>
                <div>
                  <div className={`text-lg font-semibold tabular-nums ${b.minutesDues ? "text-rouge-600" : ""}`}>{duree0(b.minutesDues)}</div>
                  <div className="text-zinc-500">heures dues sur {duree0(b.minutesPrevues)} prévues</div>
                </div>
                <div>
                  <div className="text-lg font-semibold tabular-nums">{b.retards}</div>
                  <div className="text-zinc-500">retard(s){b.minutesRetard ? `, ${duree(b.minutesRetard)} en tout` : ""}</div>
                </div>
                <div>
                  <div className="text-lg font-semibold tabular-nums">{b.absencesNonJustifiees}</div>
                  <div className="text-zinc-500">absence(s) non justifiée(s){b.absencesJustifiees ? ` · ${b.absencesJustifiees} justifiée(s)` : ""}</div>
                </div>
                <div>
                  <div className={`text-lg font-semibold tabular-nums ${b.nonPointes ? "text-or-700" : ""}`}>{b.nonPointes}</div>
                  <div className="text-zinc-500">journée(s) pas encore pointée(s)</div>
                </div>
              </div>
            )}
          </div>
        )}
      </Carte>

      {absence && a && (
        <Modale titre={`${absence.justifiee ? "Absence justifiée" : "Absence"} — ${a.nomComplet}`} ouverte fermer={() => setAbsence(null)}>
          <div className="space-y-3">
            <Champ libelle={absence.justifiee ? "Motif (certificat médical, mission, permission…) *" : "Motif connu (facultatif)"}>
              <Saisie value={motif} onChange={(e) => setMotif(e.target.value)} placeholder={absence.justifiee ? "Ex. certificat médical" : ""} />
            </Champ>
            <div className="flex justify-end gap-2">
              <Bouton onClick={() => setAbsence(null)}>Annuler</Bouton>
              <Bouton
                variante={absence.justifiee ? "principal" : "danger"}
                disabled={absence.justifiee && !motif.trim()}
                onClick={async () => {
                  await noter(absence.date, { statut: absence.justifiee ? "ABSENT_JUSTIFIE" : "ABSENT", arrivee: null, depart: null, motif: motif.trim() || null });
                  setAbsence(null);
                  setMotif("");
                }}
              >
                Noter l’absence
              </Bouton>
            </div>
          </div>
        </Modale>
      )}
      {heuresOuvertes && a && g && structureId && (
        <HeuresSemaine
          agent={a}
          semaine={g}
          structureId={structureId}
          fermer={() => setHeuresOuvertes(false)}
          apres={() => {
            setHeuresOuvertes(false);
            recharger();
          }}
        />
      )}
      {horaireOuvert && a && g && structureId && (
        <Horaire
          agent={a}
          structureId={structureId}
          jours={g.jours}
          fermer={() => setHoraireOuvert(false)}
          apres={() => {
            setHoraireOuvert(false);
            recharger();
          }}
        />
      )}
    </div>
  );
}

/**
 * Heures d'arrivée et de départ de l'agent pour chaque jour où il est venu (facultatives) : elles
 * donnent ses retards et ses heures faites dans la semaine.
 */
function HeuresSemaine({ agent, semaine, structureId, fermer, apres }: { agent: AgentSemaine; semaine: Semaine; structureId: number; fermer: () => void; apres: () => void }) {
  const venus = semaine.dates.filter((d) => ["PRESENT", "RETARD"].includes(agent.saisies[d]?.statut ?? "") && d <= semaine.aujourdhui);
  const [h, setH] = useState<Record<string, { arrivee: string; depart: string }>>(() =>
    Object.fromEntries(venus.map((d) => [d, { arrivee: agent.saisies[d]?.arrivee ?? "", depart: agent.saisies[d]?.depart ?? "" }])),
  );
  const [erreur, setErreur] = useState<string | null>(null);
  const prevu = (d: string) => agent.prevu?.[String(semaine.dates.indexOf(d) + 1)];
  return (
    <Modale titre={`Heures de la semaine — ${agent.nomComplet}`} ouverte fermer={fermer}>
      <p className="mb-3 text-[12px] text-zinc-500">
        Pour chaque jour où l’agent est venu : son heure d’arrivée et son heure de départ. Arrivé après l’heure prévue, il est en retard ; parti avant, il doit les heures manquantes.
      </p>
      {!venus.length ? (
        <Vide>Aucun jour pointé « présent » ou « en retard » cette semaine : pointez d’abord ses jours de présence.</Vide>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-[8rem_1fr_1fr] gap-2 text-[11px] font-medium text-zinc-400">
            <span />
            <span>Arrivée</span>
            <span>Départ</span>
          </div>
          {venus.map((d) => (
            <div key={d} className="grid grid-cols-[8rem_1fr_1fr] items-center gap-2">
              <div className="text-[13px]">
                {semaine.jours[semaine.dates.indexOf(d)]} {jourCourt(d)}
                {prevu(d)?.debut && (
                  <div className="text-[11px] text-zinc-400">
                    prévu {prevu(d)!.debut}–{prevu(d)!.fin}
                  </div>
                )}
              </div>
              <Saisie type="time" aria-label="Heure d’arrivée" value={h[d]?.arrivee ?? ""} onChange={(e) => setH((x) => ({ ...x, [d]: { ...x[d], arrivee: e.target.value } }))} />
              <Saisie type="time" aria-label="Heure de départ" value={h[d]?.depart ?? ""} onChange={(e) => setH((x) => ({ ...x, [d]: { ...x[d], depart: e.target.value } }))} />
            </div>
          ))}
          {erreur && <Alerte>{erreur}</Alerte>}
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        {!!venus.length && (
          <Bouton
            variante="principal"
            onClick={async () => {
              setErreur(null);
              try {
                await api.put("/presence/semaine", {
                  structureId,
                  saisies: venus.map((d) => ({
                    agentId: agent.id,
                    date: d,
                    statut: agent.saisies[d].statut,
                    motif: agent.saisies[d]?.motif ?? null,
                    arrivee: h[d]?.arrivee || null,
                    depart: h[d]?.depart || null,
                  })),
                });
                apres();
              } catch (e) {
                setErreur((e as Error).message);
              }
            }}
          >
            Enregistrer les heures
          </Bouton>
        )}
      </div>
    </Modale>
  );
}

/** Jours et heures de travail d'un agent (un professeur ne vient pas tous les jours). */
function Horaire({ agent, structureId, jours, fermer, apres }: { agent: AgentSemaine; structureId: number; jours: string[]; fermer: () => void; apres: () => void }) {
  const [h, setH] = useState<Prevu>(
    agent.horaire && Object.keys(agent.horaire).length ? agent.horaire : Object.fromEntries([1, 2, 3, 4, 5].map((j) => [String(j), { debut: "07:30", fin: "14:30" }])),
  );
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <Modale titre={`Jours et heures de travail — ${agent.nomComplet}`} ouverte fermer={fermer}>
      <p className="mb-3 text-[12px] text-zinc-500">
        Cochez les jours où l’agent est attendu et ses heures. Pour un enseignant qui a des cours dans l’emploi du temps, ce sont ses cours qui comptent. Sans emploi du temps ni horaire saisi, il est
        attendu aux heures par défaut, du lundi au vendredi.
      </p>
      <div className="space-y-2">
        {jours.map((j, i) => {
          const k = String(i + 1);
          const x = h[k];
          return (
            <div key={k} className="grid grid-cols-[7rem_1fr_1fr] items-center gap-2">
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={!!x}
                  onChange={(e) =>
                    setH((y) => {
                      const n = { ...y };
                      if (e.target.checked) n[k] = { debut: "07:30", fin: "14:30" };
                      else delete n[k];
                      return n;
                    })
                  }
                />
                {j}
              </label>
              <Saisie type="time" disabled={!x} value={x?.debut ?? ""} onChange={(e) => setH((y) => ({ ...y, [k]: { ...y[k], debut: e.target.value } }))} />
              <Saisie type="time" disabled={!x} value={x?.fin ?? ""} onChange={(e) => setH((y) => ({ ...y, [k]: { ...y[k], fin: e.target.value } }))} />
            </div>
          );
        })}
        {erreur && <Alerte>{erreur}</Alerte>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton
          variante="principal"
          onClick={async () => {
            setErreur(null);
            try {
              await api.put(`/presence/horaires/${agent.id}`, { structureId, jours: h });
              apres();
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
