"use client";

/**
 * L'emploi du temps d'une école, rempli sur place sans réseau (DG, 14/12/2026) : « par clics », sans
 * rien écrire. D'abord les horaires de l'école (jours, début et fin des cours, durée d'une heure,
 * pause) ; puis, pour un collège ou un lycée, chaque enseignant : on choisit la classe, puis on touche
 * les cases de sa semaine. Tout reste sur l'appareil et part avec « Envoyer ».
 */
import { CheckCircle2, Eraser } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Alerte, Badge, Bouton, Carte, Liste, cx } from "@/components/ui";
import { api } from "@/lib/api";

export interface Creneau {
  debut: string;
  fin: string;
}
export interface Plage {
  classeId: number;
  jour: number;
  debut: string;
  fin: string;
}
/** Ce que le paquet de l'école apporte (réglages de l'école ou généraux, plages déjà notées). */
export interface EdtPaquet {
  jours: number[];
  creneaux: Creneau[];
  heuresEnseignant: number;
  propres: boolean;
  /** Une structure administrative : jours et heures de travail, sans cours (protocole du 17/12/2026). */
  administratif?: boolean;
  /** Collège ou lycée : un enseignant par matière, ses plages se notent une à une. */
  parMatiere: boolean;
  plages: Record<string, Plage[]>;
}
/** Ce qui a été noté sur place et attend l'envoi. */
export interface EdtEnAttente {
  reglages?: { jours: number[]; creneaux: string; heuresEnseignant: number };
  plages?: Record<string, Plage[]>;
}

const JOURS = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const COURT = ["", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const heure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Les heures proposées : de 06:00 à 19:00, de 5 en 5 minutes. */
const HEURES = Array.from({ length: (19 - 6) * 12 + 1 }, (_, i) => heure(6 * 60 + i * 5));
/** « 6 h 25 » (des heures décimales lues comme sur un emploi du temps). */
const enHeures = (h: number) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
};
const choixHeures = HEURES.map((h) => ({ valeur: h, libelle: h.replace(":", " h ") }));

/** Les créneaux de la journée, du début à la fin des cours, avec une pause (récréation) facultative. */
export function genererCreneaux(debut: string, fin: string, duree: number, pause: string, dureePause: number): Creneau[] {
  const l: Creneau[] = [];
  let t = minutes(debut);
  const f = minutes(fin);
  const p = pause ? minutes(pause) : null;
  let pauseFaite = false;
  while (t + duree <= f && l.length < 16) {
    // La pause tombe pendant ce cours : le cours commence après elle
    if (p !== null && !pauseFaite && t + duree > p) {
      t = Math.max(t, p) + dureePause;
      pauseFaite = true;
      continue;
    }
    l.push({ debut: heure(t), fin: heure(t + duree) });
    t += duree;
  }
  return l;
}

/** Les réglages qu'on lit dans des créneaux : début, fin, durée d'un cours, pause. */
function lireReglages(c: Creneau[]) {
  if (!c.length) return { debut: "07:30", fin: "12:30", duree: 55, pause: "", dureePause: 15 };
  const duree = minutes(c[0].fin) - minutes(c[0].debut);
  const trou = c.findIndex((x, i) => i > 0 && minutes(x.debut) > minutes(c[i - 1].fin));
  return {
    debut: c[0].debut,
    fin: c[c.length - 1].fin,
    duree: duree > 0 ? duree : 55,
    pause: trou > 0 ? c[trou - 1].fin : "",
    dureePause: trou > 0 ? minutes(c[trou].debut) - minutes(c[trou - 1].fin) : 15,
  };
}

/**
 * Les horaires d'une structure administrative : arrivée, départ et pause de midi facultative. Gardés
 * comme une ou deux plages (« 07:30-12:00, 13:00-15:30 »).
 */
function plagesTravail(debut: string, fin: string, pause: string, dureePause: number): Creneau[] {
  if (minutes(fin) <= minutes(debut)) return [];
  const p = pause ? minutes(pause) : null;
  if (p === null || p <= minutes(debut) || p + dureePause >= minutes(fin)) return [{ debut, fin }];
  return [
    { debut, fin: heure(p) },
    { debut: heure(p + dureePause), fin },
  ];
}
function lireTravail(c: Creneau[], propres: boolean) {
  if (!c.length) return { debut: "07:30", fin: "15:30", duree: 55, pause: "", dureePause: 60 };
  // (les horaires généraux sont ceux des cours : seulement le début et la fin de la journée)
  const deux = propres && c.length === 2;
  return { debut: c[0].debut, fin: c[c.length - 1].fin, duree: 55, pause: deux ? c[0].fin : "", dureePause: deux ? minutes(c[1].debut) - minutes(c[0].fin) : 60 };
}

/** Horaires de l'école : jours de cours, début et fin, durée d'une heure de cours, pause. */
export function HorairesEcole({ edt, attente, changer }: { edt: EdtPaquet; attente?: EdtEnAttente; changer: (edt: EdtPaquet, attente: EdtEnAttente) => void }) {
  const admin = !!edt.administratif;
  const depart = admin ? lireTravail(edt.creneaux, edt.propres) : lireReglages(edt.creneaux);
  const [jours, setJours] = useState<number[]>(edt.jours);
  const [debut, setDebut] = useState(depart.debut);
  const [fin, setFin] = useState(depart.fin);
  const [duree, setDuree] = useState(depart.duree);
  const [pause, setPause] = useState(depart.pause);
  const [dureePause, setDureePause] = useState(depart.dureePause);
  const creneaux = useMemo(() => (admin ? plagesTravail(debut, fin, pause, dureePause) : genererCreneaux(debut, fin, duree, pause, dureePause)), [admin, debut, fin, duree, pause, dureePause]);
  const texte = creneaux.map((c) => `${c.debut}-${c.fin}`).join(", ");
  // (structure administrative : comparé à ce qui a été lu à l'ouverture, pas aux créneaux des cours)
  const [texteDepart] = useState(() => (admin ? plagesTravail(depart.debut, depart.fin, depart.pause, depart.dureePause) : edt.creneaux).map((c) => `${c.debut}-${c.fin}`).join(", "));
  const change = texte !== texteDepart || jours.join() !== edt.jours.join();
  const service = creneaux.reduce((n, c) => n + minutes(c.fin) - minutes(c.debut), 0) / 60;
  const probleme = minutes(fin) <= minutes(debut) ? (admin ? "Le départ doit être après l’arrivée." : "La fin des cours doit être après le début.") : !creneaux.length ? "Aucun cours ne tient entre le début et la fin : vérifiez les heures." : !jours.length ? (admin ? "Choisissez au moins un jour de travail." : "Choisissez au moins un jour de cours.") : null;
  const garder = () => {
    if (probleme) return;
    changer({ ...edt, jours, creneaux, propres: true }, { ...attente, reglages: { jours, creneaux: texte, heuresEnseignant: edt.heuresEnseignant } });
  };
  // Gardés sur l'appareil dès qu'ils changent (17/12/2026) : sur téléphone, « Enregistrer » en bas de
  // l'écran fermait sans les garder, et la saisie était perdue
  useEffect(() => {
    if (change && !probleme) garder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texte, jours.join()]);
  const puce = (actif: boolean) => cx("cursor-pointer rounded-xl px-3 py-2 text-[14px] ring-1", actif ? "bg-marque-600 text-white ring-marque-600" : "bg-white ring-zinc-200 hover:bg-zinc-50");
  return (
    <Carte titre={admin ? "Jours et horaires de travail" : "Horaires des cours"}>
      <div className="space-y-3 text-[13px]">
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-zinc-600">{admin ? "Jours de travail" : "Jours de cours"}</div>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6].map((j) => (
              <button key={j} type="button" className={puce(jours.includes(j))} onClick={() => setJours(jours.includes(j) ? jours.filter((x) => x !== j) : [...jours, j].sort())}>
                {JOURS[j]}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-[12px] font-medium text-zinc-600">
            {admin ? "Arrivée" : "Début des cours"}
            <Liste className="mt-1 h-11 w-full text-[15px]" value={debut} onChange={(e) => setDebut(e.target.value)} options={choixHeures} />
          </label>
          <label className="block text-[12px] font-medium text-zinc-600">
            {admin ? "Départ" : "Fin des cours"}
            <Liste className="mt-1 h-11 w-full text-[15px]" value={fin} onChange={(e) => setFin(e.target.value)} options={choixHeures} />
          </label>
        </div>
        {!admin && (
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-zinc-600">Durée d’une heure de cours</div>
          <div className="flex flex-wrap gap-2">
            {[45, 50, 55, 60].map((d) => (
              <button key={d} type="button" className={puce(duree === d)} onClick={() => setDuree(d)}>
                {d} min
              </button>
            ))}
          </div>
        </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-[12px] font-medium text-zinc-600">
            {admin ? "Pause de midi à" : "Pause (récréation) à"}
            <Liste className="mt-1 h-11 w-full text-[15px]" value={pause} onChange={(e) => setPause(e.target.value)} options={[{ valeur: "", libelle: "Pas de pause" }, ...choixHeures]} />
          </label>
          {pause && (
            <div>
              <div className="mb-1.5 text-[12px] font-medium text-zinc-600">Durée de la pause</div>
              <div className="flex flex-wrap gap-2">
                {(admin ? [30, 60, 90, 120] : [10, 15, 20, 30]).map((d) => (
                  <button key={d} type="button" className={puce(dureePause === d)} onClick={() => setDureePause(d)}>
                    {d} min
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {probleme ? (
          <Alerte>{probleme}</Alerte>
        ) : (
          <div>
            <div className="mb-1 text-[12px] font-medium text-zinc-600">{admin ? `${enHeures(service)} de service par jour` : `${creneaux.length} heure(s) de cours par jour`}</div>
            <div className="flex flex-wrap gap-1.5">
              {creneaux.map((c) => (
                <span key={c.debut} className="rounded-lg bg-zinc-100 px-2 py-1 text-[12px] tabular-nums">
                  {c.debut}–{c.fin}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {!edt.propres && !attente?.reglages && (
            <Bouton variante="principal" disabled={!!probleme} onClick={garder}>
              <CheckCircle2 /> {admin ? "Ce sont bien les horaires de la structure" : "Ce sont bien les horaires de l’école"}
            </Bouton>
          )}
          {attente?.reglages ? <span className="text-[12px] text-or-700">Gardés sur l’appareil : ils partiront avec « Envoyer ».</span> : !edt.propres ? <span className="text-[12px] text-zinc-500">Ce sont les horaires généraux : changez-les ou confirmez-les.</span> : null}
        </div>
      </div>
    </Carte>
  );
}

/**
 * Les plages de chaque enseignant (collège, lycée) : on choisit l'enseignant, puis la classe, puis on
 * touche les cases de sa semaine. Une classe n'a qu'un cours à la fois : une case déjà prise par un
 * collègue ne se choisit pas.
 */
export function PlagesEnseignants({
  edt,
  attente,
  classes,
  agents,
  changer,
}: {
  edt: EdtPaquet;
  attente?: EdtEnAttente;
  classes: { id: number; nom: string }[];
  agents: { id: number; nom: string; rang?: number }[];
  changer: (edt: EdtPaquet, attente: EdtEnAttente) => void;
}) {
  const [prof, setProf] = useState<number | null>(null);
  const [classe, setClasse] = useState<number | null>(classes[0]?.id ?? null);
  const [message, setMessage] = useState<string | null>(null);
  const nomClasse = (id: number) => classes.find((c) => c.id === id)?.nom ?? "classe fermée";
  const nomAgent = (id: number) => agents.find((a) => a.id === id)?.nom ?? "un collègue";
  const siennes = prof !== null ? (edt.plages[String(prof)] ?? []) : [];
  const chevauchent = (a: { debut: string; fin: string }, b: { debut: string; fin: string }) => minutes(a.debut) < minutes(b.fin) && minutes(b.debut) < minutes(a.fin);
  /** Le collègue qui a déjà cette classe à cette heure. */
  const occupant = (classeId: number, jour: number, c: Creneau) => {
    for (const [id, l] of Object.entries(edt.plages)) if (Number(id) !== prof && l.some((p) => p.classeId === classeId && p.jour === jour && chevauchent(p, c))) return Number(id);
    return null;
  };
  const poser = (jour: number, c: Creneau) => {
    if (prof === null) return;
    setMessage(null);
    const ici = siennes.find((p) => p.jour === jour && chevauchent(p, c));
    let liste: Plage[];
    if (ici && (ici.classeId === classe || classe === null)) liste = siennes.filter((p) => p !== ici);
    else {
      if (classe === null) return setMessage("Choisissez d’abord la classe.");
      const qui = occupant(classe, jour, c);
      if (qui !== null) return setMessage(`${nomClasse(classe)} a déjà cours avec ${nomAgent(qui)} le ${JOURS[jour].toLowerCase()} à ${c.debut}.`);
      liste = [...siennes.filter((p) => p !== ici), { classeId: classe, jour, debut: c.debut, fin: c.fin }];
    }
    const plages = { ...edt.plages, [String(prof)]: liste };
    changer({ ...edt, plages }, { ...attente, plages: { ...attente?.plages, [String(prof)]: liste } });
  };
  const effacer = () => {
    if (prof === null || !siennes.length || !confirm("Effacer toutes les plages de cet enseignant ?")) return;
    changer({ ...edt, plages: { ...edt.plages, [String(prof)]: [] } }, { ...attente, plages: { ...attente?.plages, [String(prof)]: [] } });
  };
  // Les plages qui ne tombent plus sur un créneau (horaires changés depuis) : listées à part
  const horsGrille = siennes.filter((p) => !edt.creneaux.some((c) => c.debut === p.debut) || !edt.jours.includes(p.jour));
  const heuresParClasse = new Map<number, number>();
  for (const p of siennes) heuresParClasse.set(p.classeId, (heuresParClasse.get(p.classeId) ?? 0) + (minutes(p.fin) - minutes(p.debut)) / 60);
  const total = [...heuresParClasse.values()].reduce((a, b) => a + b, 0);
  const avecPlages = agents.filter((a) => edt.plages[String(a.id)]?.length);
  const enAttente = (id: number) => attente?.plages && String(id) in attente.plages;
  return (
    <Carte titre="Emploi du temps des enseignants">
      <div className="space-y-3 text-[13px]">
        {!classes.length ? (
          <Alerte ton="jaune">Aucune classe enregistrée pour cette année : notez d’abord les classes (et envoyez-les), puis revenez ici.</Alerte>
        ) : (
          <>
            <label className="block text-[12px] font-medium text-zinc-600">
              1. L’enseignant
              <Liste
                className="mt-1 h-11 w-full text-[15px]"
                value={prof === null ? "" : String(prof)}
                onChange={(e) => (setProf(e.target.value ? Number(e.target.value) : null), setMessage(null))}
                options={[{ valeur: "", libelle: "— Choisir —" }, ...agents.map((a) => ({ valeur: String(a.id), libelle: `${a.nom}${edt.plages[String(a.id)]?.length ? ` (${edt.plages[String(a.id)].length} plage(s))` : ""}` }))]}
              />
            </label>
            {!!avecPlages.length && prof === null && (
              <div className="flex flex-wrap gap-1.5">
                {avecPlages.map((a) => (
                  <button key={a.id} type="button" onClick={() => setProf(a.id)} className="cursor-pointer rounded-full bg-marque-50 px-3 py-1 text-[12px] text-marque-800 ring-1 ring-marque-100 hover:bg-marque-100">
                    {a.nom} · {edt.plages[String(a.id)].length}
                    {enAttente(a.id) ? " · à envoyer" : ""}
                  </button>
                ))}
              </div>
            )}
            {prof !== null && (
              <>
                <div>
                  <div className="mb-1.5 text-[12px] font-medium text-zinc-600">2. La classe, puis 3. touchez ses heures dans la semaine</div>
                  <div className="flex flex-wrap gap-1.5">
                    {classes.map((c) => (
                      <button key={c.id} type="button" onClick={() => setClasse(c.id)} className={cx("cursor-pointer rounded-xl px-3 py-2 text-[14px] ring-1", classe === c.id ? "bg-marque-600 text-white ring-marque-600" : "bg-white ring-zinc-200 hover:bg-zinc-50")}>
                        {c.nom}
                        {heuresParClasse.get(c.id) ? <span className="ml-1 text-[11px] opacity-80">({enHeures(heuresParClasse.get(c.id)!)})</span> : null}
                      </button>
                    ))}
                  </div>
                </div>
                {message && <Alerte ton="jaune">{message}</Alerte>}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[34rem] table-fixed border-collapse text-[12px]">
                    <thead>
                      <tr>
                        <th className="w-16 border border-zinc-200 bg-zinc-50 px-1 py-1.5">Heure</th>
                        {edt.jours.map((j) => (
                          <th key={j} className="border border-zinc-200 bg-zinc-50 px-1 py-1.5">
                            <span className="sm:hidden">{COURT[j]}</span>
                            <span className="hidden sm:inline">{JOURS[j]}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {edt.creneaux.map((c) => (
                        <tr key={c.debut}>
                          <td className="border border-zinc-200 px-1 py-1 text-center leading-tight text-zinc-600 tabular-nums">
                            {c.debut}
                            <br />
                            {c.fin}
                          </td>
                          {edt.jours.map((j) => {
                            const p = siennes.find((x) => x.jour === j && chevauchent(x, c));
                            const qui = !p && classe !== null ? occupant(classe, j, c) : null;
                            return (
                              <td key={j} className="border border-zinc-200 p-0">
                                <button
                                  type="button"
                                  onClick={() => poser(j, c)}
                                  title={qui !== null ? `${nomClasse(classe!)} : déjà cours avec ${nomAgent(qui)}` : undefined}
                                  className={cx(
                                    "h-12 w-full cursor-pointer px-1 text-[12px] leading-tight",
                                    p ? "bg-marque-100 font-semibold text-marque-900 hover:bg-marque-200" : qui !== null ? "cursor-not-allowed bg-zinc-100 text-zinc-400" : "hover:bg-marque-50",
                                  )}
                                >
                                  {p ? nomClasse(p.classeId) : qui !== null ? "pris" : ""}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!!horsGrille.length && (
                  <p className="text-[12px] text-or-700">
                    Hors des horaires de l’école : {horsGrille.map((p) => `${JOURS[p.jour]} ${p.debut}-${p.fin} (${nomClasse(p.classeId)})`).join(" ; ")}. Touchez « Effacer ses plages » puis replacez-les.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge ton={total > edt.heuresEnseignant ? "rouge" : "bleu"} titre="Heures de cours par semaine, au plus celles d’un enseignant de l’école">
                    {enHeures(total)} par semaine (au plus {edt.heuresEnseignant} h)
                  </Badge>
                  {enAttente(prof) && <span className="text-[12px] text-or-700">Gardé sur l’appareil : partira avec « Envoyer ».</span>}
                  <Bouton variante="discret" disabled={!siennes.length} onClick={effacer}>
                    <Eraser /> Effacer ses plages
                  </Bouton>
                  <Bouton onClick={() => setProf(null)}>Enseignant suivant</Bouton>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Carte>
  );
}

/** Ce qui attend dans l'emploi du temps (pour le compteur « Envoyer »). */
export const edtEnAttente = (a?: EdtEnAttente) => (a?.reglages ? 1 : 0) + Object.keys(a?.plages ?? {}).length;

/**
 * Envoyer les horaires puis les plages de chaque enseignant. Ce qui est refusé reste sur l'appareil
 * avec la raison ; le reste est retiré de l'attente.
 */
export async function envoyerEdt(ecoleId: number, a: EdtEnAttente): Promise<{ reste: EdtEnAttente | undefined; erreurs: string[] }> {
  const erreurs: string[] = [];
  let reglages = a.reglages;
  if (reglages) {
    try {
      await api.put(`/etablissements/${ecoleId}/emploi-du-temps/reglages`, reglages);
      reglages = undefined;
    } catch (e) {
      erreurs.push(`Horaires : ${(e as Error).message}`);
      // (les plages dépendent des horaires : elles attendent)
      return { reste: a, erreurs };
    }
  }
  const plages: Record<string, Plage[]> = {};
  for (const [agent, l] of Object.entries(a.plages ?? {})) {
    try {
      await api.put(`/etablissements/${ecoleId}/emploi-du-temps/enseignants/${agent}/plages`, { plages: l });
    } catch (e) {
      plages[agent] = l;
      erreurs.push(`Emploi du temps : ${(e as Error).message}`);
    }
  }
  const reste = reglages || Object.keys(plages).length ? { reglages, plages } : undefined;
  return { reste, erreurs };
}
