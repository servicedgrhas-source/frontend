"use client";

/**
 * L'emploi du temps d'une école, rempli sur place sans réseau (DG, 14/12/2026) : « par clics », sans
 * rien écrire. D'abord les horaires de l'école (jours, début et fin des cours, durée d'une heure,
 * pause) ; puis, pour un collège ou un lycée, chaque enseignant : on choisit la classe, puis on touche
 * les cases de sa semaine. Tout reste sur l'appareil et part avec « Envoyer ».
 */
import { CheckCircle2, ChevronDown, Eraser, Search, UserRound, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alerte, Badge, Bouton, Carte, Liste, Modale, cx } from "@/components/ui";
import { chercher, preparer } from "@/lib/recherche-souple";
import { api, ErreurApi } from "@/lib/api";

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
/** Les horaires d'un jour : début, fin, et autant de pauses qu'il en faut (17/12/2026). */
export interface HoraireJour {
  debut: string;
  fin: string;
  pauses: Creneau[];
}
/** Ce que le paquet de l'école apporte (réglages de l'école ou généraux, plages déjà notées). */
export interface EdtPaquet {
  jours: number[];
  creneaux: Creneau[];
  heuresEnseignant: number;
  /** Les horaires jour par jour (clé : 1 = lundi) ; absent : les mêmes chaque jour. */
  horaires?: Record<string, HoraireJour> | null;
  propres: boolean;
  /** Une structure administrative : jours et heures de travail, sans cours (protocole du 17/12/2026). */
  administratif?: boolean;
  /** Collège ou lycée : un enseignant par matière, ses plages se notent une à une. */
  parMatiere: boolean;
  plages: Record<string, Plage[]>;
}
/** Ce qui a été noté sur place et attend l'envoi. */
export interface EdtEnAttente {
  reglages?: { jours: number[]; creneaux: string; heuresEnseignant: number; horaires?: Record<string, HoraireJour> };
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

/** Les heures de cours d'un jour : du début à la fin, en sautant les pauses. */
function coursDuJour(h: HoraireJour, duree: number): Creneau[] {
  const l: Creneau[] = [];
  let t = minutes(h.debut);
  const f = minutes(h.fin);
  while (t + duree <= f && l.length < 16) {
    const p = h.pauses.find((x) => t < minutes(x.fin) && t + duree > minutes(x.debut));
    if (p) {
      t = minutes(p.fin);
      continue;
    }
    l.push({ debut: heure(t), fin: heure(t + duree) });
    t += duree;
  }
  return l;
}
/** Le temps de travail d'un jour, morceau par morceau entre les pauses (structure administrative). */
function travailDuJour(h: HoraireJour): Creneau[] {
  const l: Creneau[] = [];
  let t = h.debut;
  for (const p of [...h.pauses].sort((a, b) => minutes(a.debut) - minutes(b.debut))) {
    if (minutes(p.debut) > minutes(t)) l.push({ debut: t, fin: p.debut });
    t = p.fin;
  }
  if (minutes(h.fin) > minutes(t)) l.push({ debut: t, fin: h.fin });
  return l;
}
/** Le temps passé dans la journée, pauses déduites (en heures). */
const dureeDuJour = (h: HoraireJour) => travailDuJour(h).reduce((n, c) => n + minutes(c.fin) - minutes(c.debut), 0) / 60;

/** Les horaires de départ : ceux de chaque jour s'ils sont notés, sinon les mêmes chaque jour (lus dans les créneaux). */
function horairesDepart(edt: EdtPaquet): Record<number, HoraireJour> {
  if (edt.horaires && Object.keys(edt.horaires).length) return Object.fromEntries(edt.jours.filter((j) => edt.horaires![String(j)]).map((j) => [j, edt.horaires![String(j)]]));
  let jour: HoraireJour;
  const c = edt.creneaux;
  if (edt.administratif) {
    // (les horaires généraux sont ceux des cours : seulement le début et la fin de la journée)
    const deux = edt.propres && c.length === 2;
    jour = c.length ? { debut: c[0].debut, fin: c[c.length - 1].fin, pauses: deux ? [{ debut: c[0].fin, fin: c[1].debut }] : [] } : { debut: "07:30", fin: "15:30", pauses: [] };
  } else {
    const r = lireReglages(c);
    jour = { debut: r.debut, fin: r.fin, pauses: r.pause ? [{ debut: r.pause, fin: heure(minutes(r.pause) + r.dureePause) }] : [] };
  }
  return Object.fromEntries(edt.jours.map((j) => [j, { ...jour, pauses: [...jour.pauses] }]));
}
const enTexte = (h: Record<number, HoraireJour>) => JSON.stringify(Object.entries(h).sort());

/**
 * Horaires de l'école ou de la structure, JOUR PAR JOUR (17/12/2026) : un samedi de 9 h à 12 h, un
 * jeudi de 8 h à 15 h ; chaque jour a son début, sa fin et ses pauses (une, deux, trois…).
 */
export function HorairesEcole({ edt, attente, changer }: { edt: EdtPaquet; attente?: EdtEnAttente; changer: (edt: EdtPaquet, attente: EdtEnAttente) => void }) {
  const admin = !!edt.administratif;
  const [jours, setJours] = useState<Record<number, HoraireJour>>(() => horairesDepart(edt));
  const [duree, setDuree] = useState(() => lireReglages(edt.creneaux).duree);
  const travailles = Object.keys(jours)
    .map(Number)
    .sort((a, b) => a - b);
  // Les créneaux gardés : pour une école, toutes les heures de cours de la semaine ; pour une
  // structure, les morceaux de travail du premier jour (les horaires jour par jour sont gardés à côté)
  const creneaux = useMemo(() => {
    if (admin) return travailles.length ? travailDuJour(jours[travailles[0]]) : [];
    const m = new Map<string, Creneau>();
    for (const j of travailles) for (const c of coursDuJour(jours[j], duree)) m.set(`${c.debut}-${c.fin}`, c);
    return [...m.values()].sort((a, b) => minutes(a.debut) - minutes(b.debut));
  }, [admin, jours, duree, travailles]);
  const texte = creneaux.map((c) => `${c.debut}-${c.fin}`).join(", ");
  const choisi = enTexte(jours) + "|" + duree;
  const nomJour = (j: number) => JOURS[j].toLowerCase();
  // Ce qui ne va pas, et le jour concerné : dit dans la case de ce jour (27/12/2026 : tout en bas de
  // l'écran, on ne le voyait pas, et les horaires n'étaient pas gardés)
  const faute = ((): { jour: number | null; texte: string } | null => {
    if (!travailles.length) return { jour: null, texte: admin ? "Choisissez au moins un jour de travail." : "Choisissez au moins un jour de cours." };
    for (const j of travailles) {
      const h = jours[j];
      if (minutes(h.fin) <= minutes(h.debut)) return { jour: j, texte: "la fin doit être après le début." };
      let avant = minutes(h.debut);
      for (const p of [...h.pauses].sort((a, b) => minutes(a.debut) - minutes(b.debut))) {
        if (minutes(p.fin) <= minutes(p.debut)) return { jour: j, texte: "une pause finit avant de commencer." };
        if (minutes(p.debut) < avant || minutes(p.fin) > minutes(h.fin)) return { jour: j, texte: "chaque pause doit être dans la journée, sans en chevaucher une autre." };
        avant = minutes(p.fin);
      }
      if (!admin && !coursDuJour(h, duree).length) return { jour: j, texte: "aucune heure de cours ne tient entre le début et la fin." };
    }
    return null;
  })();
  const probleme = !faute ? null : faute.jour === null ? faute.texte : `Le ${nomJour(faute.jour)} : ${faute.texte}`;
  const garder = () => {
    if (probleme) return;
    const horaires = Object.fromEntries(travailles.map((j) => [String(j), { ...jours[j], pauses: [...jours[j].pauses].sort((a, b) => minutes(a.debut) - minutes(b.debut)) }]));
    changer({ ...edt, jours: travailles, creneaux, horaires, propres: true }, { ...attente, reglages: { jours: travailles, creneaux: texte, heuresEnseignant: edt.heuresEnseignant, horaires } });
  };
  // Gardés sur l'appareil dès qu'ils changent (sur téléphone, « Enregistrer » fermait sans garder).
  // Comparés au dernier choix gardé : 45 min touché par erreur puis 55 min remis, c'est 55 (20/12/2026)
  const garde = useRef<string | null>(null);
  useEffect(() => {
    if (garde.current === null) garde.current = choisi;
    if (garde.current === choisi || probleme) return;
    garde.current = choisi;
    garder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choisi]);
  const majJour = (j: number, f: (h: HoraireJour) => HoraireJour | null) =>
    setJours((x) => {
      const n = { ...x };
      const h = f(x[j] ?? { ...(x[travailles[0]] ?? { debut: admin ? "07:30" : "07:30", fin: admin ? "15:30" : "12:30", pauses: [] }), pauses: [...(x[travailles[0]]?.pauses ?? [])] });
      if (h) n[j] = h;
      else delete n[j];
      return n;
    });
  const copierPartout = (j: number) =>
    setJours((x) => Object.fromEntries(Object.keys(x).map((k) => [Number(k), { ...x[j], pauses: x[j].pauses.map((p) => ({ ...p })) }])));
  const puce = (actif: boolean) => cx("cursor-pointer rounded-xl px-3 py-2 text-[14px] ring-1", actif ? "bg-marque-600 text-white ring-marque-600" : "bg-white ring-zinc-200 hover:bg-zinc-50");
  const choix = (v: string, f: (v: string) => void, nom: string) => <Liste aria-label={nom} className="h-11 w-full text-[15px]" value={v} onChange={(e) => f(e.target.value)} options={choixHeures} />;
  return (
    <Carte titre={admin ? "Jours et horaires de travail" : "Horaires des cours"}>
      <div className="space-y-3 text-[13px]">
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-zinc-600">{admin ? "Jours de travail" : "Jours de cours"}</div>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6].map((j) => (
              <button key={j} type="button" className={puce(!!jours[j])} onClick={() => majJour(j, (h) => (jours[j] ? null : h))}>
                {JOURS[j]}
              </button>
            ))}
          </div>
        </div>
        {!admin && (
          <div>
            <div className="text-[12px] font-medium text-zinc-600">Un cours dure combien de minutes ici ?</div>
            <p className="mb-1.5 text-[12px] text-zinc-500">
              Demandez au chef d’établissement.{" "}
              {travailles.length > 0 && coursDuJour(jours[travailles[0]], duree).length > 1 ? `Avec ${duree} min, les cours vont de ${coursDuJour(jours[travailles[0]], duree).slice(0, 2).map((c) => `${c.debut} à ${c.fin}`).join(", puis de ")}…` : "Cela découpe la journée en cases dans l’emploi du temps."}
            </p>
            <div className="flex flex-wrap gap-2">
              {[45, 50, 55, 60].map((d) => (
                <button key={d} type="button" className={puce(duree === d)} onClick={() => setDuree(d)}>
                  {d} min
                </button>
              ))}
            </div>
          </div>
        )}
        {travailles.map((j) => {
          const h = jours[j];
          return (
            <div key={j} data-horaire-faux={faute?.jour === j || undefined} className={cx("space-y-2 rounded-xl border p-2.5", faute?.jour === j ? "border-rouge-400 bg-rouge-50" : "border-zinc-200")}>
              <div className="flex items-center gap-2">
                <span className="flex-1 text-[15px] font-semibold">{JOURS[j]}</span>
                <span className="text-[12px] text-zinc-500">{admin ? `${enHeures(dureeDuJour(h))} de service` : `${coursDuJour(h, duree).length} heure(s) de cours`}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[12px] font-medium text-zinc-600">
                  {admin ? "Arrivée" : "Début"}
                  {choix(h.debut, (v) => majJour(j, (x) => ({ ...x, debut: v })), `Début du ${nomJour(j)}`)}
                </label>
                <label className="block text-[12px] font-medium text-zinc-600">
                  {admin ? "Départ" : "Fin"}
                  {choix(h.fin, (v) => majJour(j, (x) => ({ ...x, fin: v })), `Fin du ${nomJour(j)}`)}
                </label>
              </div>
              {faute?.jour === j && (
                <p role="alert" className="text-[13px] font-medium text-rouge-700">
                  Pas encore gardé : {faute.texte}
                </p>
              )}
              {h.pauses.map((p, k) => (
                <div key={k} className="flex items-end gap-2">
                  <label className="block flex-1 text-[12px] font-medium text-zinc-600">
                    Pause {h.pauses.length > 1 ? k + 1 : ""} de
                    {choix(p.debut, (v) => majJour(j, (x) => ({ ...x, pauses: x.pauses.map((y, i) => (i === k ? { ...y, debut: v } : y)) })), `Début de la pause ${k + 1}`)}
                  </label>
                  <label className="block flex-1 text-[12px] font-medium text-zinc-600">
                    à
                    {choix(p.fin, (v) => majJour(j, (x) => ({ ...x, pauses: x.pauses.map((y, i) => (i === k ? { ...y, fin: v } : y)) })), `Fin de la pause ${k + 1}`)}
                  </label>
                  <button type="button" aria-label="Retirer cette pause" className="mb-2.5 cursor-pointer p-1 text-zinc-400 hover:text-rouge-600" onClick={() => majJour(j, (x) => ({ ...x, pauses: x.pauses.filter((_, i) => i !== k) }))}>
                    <X className="size-5" />
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="cursor-pointer text-[13px] font-medium text-marque-700"
                  onClick={() =>
                    majJour(j, (x) => {
                      // (la nouvelle pause commence après la dernière, ou au milieu de la journée)
                      const apres = x.pauses.length ? minutes(x.pauses[x.pauses.length - 1].fin) + 60 : Math.round((minutes(x.debut) + minutes(x.fin)) / 2 / 5) * 5;
                      const d = Math.min(apres, minutes(x.fin) - 15);
                      return { ...x, pauses: [...x.pauses, { debut: heure(d), fin: heure(d + (admin ? 60 : 15)) }] };
                    })
                  }
                >
                  + Ajouter une pause
                </button>
                {travailles.length > 1 && (
                  <button type="button" className="cursor-pointer text-[13px] text-zinc-500 underline" onClick={() => copierPartout(j)}>
                    Mêmes horaires les autres jours
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {probleme && (
          <div data-horaire-faux={faute?.jour === null || undefined}>
            <Alerte>{probleme}</Alerte>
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
  seul,
}: {
  edt: EdtPaquet;
  attente?: EdtEnAttente;
  classes: { id: number; nom: string }[];
  agents: { id: number; nom: string; rang?: number }[];
  changer: (edt: EdtPaquet, attente: EdtEnAttente) => void;
  /** Ouvert depuis la fiche d'un enseignant (18/12/2026) : lui seul, pas de choix de l'enseignant. */
  seul?: number;
}) {
  const [choisi, setProf] = useState<number | null>(null);
  const prof = seul ?? choisi;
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
    <Carte titre={seul !== undefined ? "Sa semaine" : "Emploi du temps des enseignants"}>
      <div className="space-y-3 text-[13px]">
        {!classes.length ? (
          <Alerte ton="jaune">Aucune classe enregistrée pour cette année : notez d’abord les classes (et envoyez-les), puis revenez ici.</Alerte>
        ) : (
          <>
            {seul === undefined && (
            <div>
              <div className="mb-1 text-[12px] font-medium text-zinc-600">1. L’enseignant</div>
              <ChoixEnseignant agents={agents} plages={edt.plages} choisi={prof} choisir={(id) => (setProf(id), setMessage(null))} />
            </div>
            )}
            {seul === undefined && !!avecPlages.length && prof === null && (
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
                  <div className="mb-1.5 text-[12px] font-medium text-zinc-600">{seul !== undefined ? "1. La classe, puis 2. touchez ses heures dans la semaine" : "2. La classe, puis 3. touchez ses heures dans la semaine"}</div>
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
                  {/* (les heures restent à gauche quand on glisse vers le samedi, 20/12/2026) */}
                  <table className="w-full min-w-[34rem] table-fixed border-separate border-spacing-0 border-t border-zinc-200 text-[12px]">
                    <thead>
                      <tr>
                        <th className="sticky left-0 z-10 w-16 border-x border-b border-zinc-200 bg-zinc-50 px-1 py-1.5 shadow-[4px_0_6px_-4px_rgba(0,0,0,0.18)]">Heure</th>
                        {edt.jours.map((j) => (
                          <th key={j} className="border-r border-b border-zinc-200 bg-zinc-50 px-1 py-1.5">
                            <span className="sm:hidden">{COURT[j]}</span>
                            <span className="hidden sm:inline">{JOURS[j]}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {edt.creneaux.map((c) => (
                        <tr key={c.debut}>
                          <td className="sticky left-0 z-10 border-x border-b border-zinc-200 bg-white px-1 py-1 text-center leading-tight text-zinc-600 tabular-nums shadow-[4px_0_6px_-4px_rgba(0,0,0,0.18)]">
                            {c.debut}
                            <br />
                            {c.fin}
                          </td>
                          {edt.jours.map((j) => {
                            const p = siennes.find((x) => x.jour === j && chevauchent(x, c));
                            const qui = !p && classe !== null ? occupant(classe, j, c) : null;
                            // Hors des horaires de ce jour (un samedi qui finit à midi) : pas de cours
                            const h = edt.horaires?.[String(j)];
                            if (!p && h && !coursDuJour(h, minutes(c.fin) - minutes(c.debut)).some((x) => x.debut === c.debut))
                              return <td key={j} className="border-r border-b border-zinc-200 bg-zinc-100" title="Pas de cours à cette heure ce jour-là" />;
                            return (
                              <td key={j} className="border-r border-b border-zinc-200 p-0">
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
                  {seul === undefined && <Bouton onClick={() => setProf(null)}>Enseignant suivant</Bouton>}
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
export async function envoyerEdt(ecoleId: number, a: EdtEnAttente): Promise<{ reste: EdtEnAttente | undefined; erreurs: string[]; coupure?: unknown }> {
  const erreurs: string[] = [];
  // (le réseau coupé, une session expirée, un serveur en panne : on arrête et on garde tout le reste)
  const refus = (e: unknown) => e instanceof ErreurApi && [400, 403, 404, 409, 413, 415, 422].includes(e.statut);
  let coupure: unknown;
  let reglages = a.reglages;
  if (reglages) {
    try {
      await api.put(`/etablissements/${ecoleId}/emploi-du-temps/reglages`, reglages);
      reglages = undefined;
    } catch (e) {
      if (!refus(e)) return { reste: a, erreurs, coupure: e };
      erreurs.push(`Horaires : ${(e as Error).message}`);
      // (les plages dépendent des horaires : elles attendent)
      return { reste: a, erreurs };
    }
  }
  const plages: Record<string, Plage[]> = {};
  for (const [agent, l] of Object.entries(a.plages ?? {})) {
    if (coupure) {
      plages[agent] = l;
      continue;
    }
    try {
      await api.put(`/etablissements/${ecoleId}/emploi-du-temps/enseignants/${agent}/plages`, { plages: l });
    } catch (e) {
      plages[agent] = l;
      if (refus(e)) erreurs.push(`Emploi du temps : ${(e as Error).message}`);
      else coupure = e;
    }
  }
  const reste = reglages || Object.keys(plages).length ? { reglages, plages } : undefined;
  return { reste, erreurs, coupure };
}

/**
 * L'enseignant, cherché par son nom dans une fenêtre (17/12/2026) : une liste déroulante de 500 noms
 * est impossible à parcourir. La recherche tolère les fautes de frappe et l'ordre des noms.
 */
function ChoixEnseignant({ agents, plages, choisi, choisir }: { agents: { id: number; nom: string }[]; plages: Record<string, Plage[]>; choisi: number | null; choisir: (id: number) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const index = useMemo(() => agents.map((a) => ({ item: a, prepare: preparer(a.nom) })), [agents]);
  const nb = (id: number) => plages[String(id)]?.length ?? 0;
  const trouves =
    q.trim().length >= 2
      ? chercher(q, index, 40, false, 0.45).map((x) => x.item)
      : // (sans recherche : ceux déjà commencés d'abord, puis par ordre alphabétique)
        agents.slice().sort((a, b) => Number(nb(b.id) > 0) - Number(nb(a.id) > 0) || a.nom.localeCompare(b.nom, "fr")).slice(0, 40);
  const nomChoisi = choisi !== null ? agents.find((a) => a.id === choisi)?.nom : null;
  const fermer = () => (setOuvert(false), setQ(""));
  return (
    <>
      <button type="button" onClick={() => setOuvert(true)} className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-left active:bg-zinc-50">
        <UserRound className="size-5 shrink-0 text-marque-700" />
        <span className="min-w-0 flex-1">
          <span className={cx("block text-[15px]", nomChoisi ? "font-medium text-encre" : "text-zinc-500")}>{nomChoisi ?? "Chercher un enseignant…"}</span>
          {nomChoisi && <span className="block text-[12px] text-zinc-500">{nb(choisi!)} plage(s) · touchez pour en choisir un autre</span>}
        </span>
        <ChevronDown className="size-5 shrink-0 text-zinc-400" />
      </button>
      <Modale titre="Choisir l’enseignant" ouverte={ouvert} fermer={fermer}>
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-zinc-400" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tapez son nom (même mal écrit)…"
              aria-label="Nom de l’enseignant"
              enterKeyHint="search"
              autoCapitalize="characters"
              className="h-12 w-full rounded-xl border border-zinc-200 bg-zinc-50 pr-10 pl-10 text-[16px] outline-none focus:border-marque-500 focus:bg-white focus:ring-2 focus:ring-marque-200"
            />
            {q && (
              <button type="button" aria-label="Effacer" onClick={() => setQ("")} className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-1.5 text-zinc-400">
                <X className="size-5" />
              </button>
            )}
          </div>
          <p className="text-[12px] text-zinc-500">{q.trim().length >= 2 ? `${trouves.length} nom(s) proches de « ${q.trim()} »` : `${agents.length} agent(s) dans l’école : tapez quelques lettres du nom.`}</p>
          <ul className="max-h-[55vh] divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200 bg-white">
            {trouves.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => (choisir(a.id), fermer())} className={cx("flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left active:bg-marque-50", choisi === a.id && "bg-marque-50")}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium text-encre">{a.nom}</span>
                    <span className="block text-[12px] text-zinc-500">{nb(a.id) ? `${nb(a.id)} plage(s) déjà notée(s)` : "aucune plage notée"}</span>
                  </span>
                  {choisi === a.id && <CheckCircle2 className="size-5 shrink-0 text-marque-700" />}
                </button>
              </li>
            ))}
            {!trouves.length && <li className="px-3 py-4 text-[14px] text-zinc-500">Aucun nom ne ressemble à « {q.trim()} ». Vérifiez qu’il est bien dans la liste du personnel de l’école.</li>}
          </ul>
        </div>
      </Modale>
    </>
  );
}
