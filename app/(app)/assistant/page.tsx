"use client";

import { ArrowLeftRight, ArrowRight, ArrowUp, Banknote, CalendarClock, ClipboardCheck, FileText, HandHeart, KeyRound, ListChecks, Minus, Plus, School, ShieldCheck, SquarePen, UsersRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { VueReponse, type Calcul, type Catalogue, type Reponse } from "@/components/assistant/reponse";
import { PhotoSirhas, SIRHAS, SIRHAS_EN_ENTIER, useEtatAssistant, type EtatAssistant } from "@/components/assistant/icone";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Chargement, Modale, cx } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";

/*
 * SIRHAS, l'assistant (01/12/2026) : la page où l'on pose ses questions avec ses mots, ouverte par l'icône en
 * bas à droite. L'IA traduit la question en un calcul du catalogue, le système calcule. Les noms sont
 * retirés avant l'envoi ; ce qui part est montré. Même éteint, les questions toutes prêtes répondent
 * dans la conversation, sans l'IA. Rien n'est gardé sur l'appareil.
 */

interface ReponseQuestion {
  statut: "COMPRISE" | "PAS_COMPRISE";
  calcul?: string;
  valeurs?: Record<string, string>;
  par?: string | null;
  message?: string;
  proches?: { texte: string; calcul: string; valeurs: Record<string, string> }[];
  lien?: { href: string; libelle: string };
  envoye: string | null;
}
type Prete = Catalogue["questions"][number];
interface Echange {
  id: number;
  question: string;
  /** La question de départ (« La même question, par genre » garde son sens). */
  sujet: string;
  r?: ReponseQuestion;
  erreur?: string;
}

const QUESTIONS = "/administration/questions";
// Neuf thèmes à l'accueil (05/12/2026) ; « Qualité des données » est dans toutes les questions
const ICONES: Record<string, LucideIcon> = {
  Effectifs: UsersRound,
  "Paie et budget": Banknote,
  Retraites: CalendarClock,
  "Volontaires et communautaires": HandHeart,
  "Écoles et structures": School,
  Enrôlement: ClipboardCheck,
  "Mutations et nominations": ArrowLeftRight,
  "Demandes de prestations": ListChecks,
  "Notes de service": FileText,
};

/** Sans accents ni majuscules, mots seulement. */
const aPlat = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** Mots d'une simple salutation ou d'un merci (même liste que le serveur, assistant/interprete.ts). */
const POLITESSE = new Set(
  "bonjour bonsoir salut hello hi coucou bonne journee soiree merci beaucoup bien ok okay daccord d accord super parfait ca va comment tu vous vas allez sirhas monsieur madame cher chere au revoir a plus tard bientot et toi".split(" "),
);
/** « Bonjour », « merci » (05/12/2026) : SIRHAS répond lui-même, rien ne part vers l'IA. */
const politesse = (t: string): "SALUT" | "MERCI" | null => {
  const mots = aPlat(t).split(" ").filter(Boolean);
  if (!mots.length || !mots.every((m) => POLITESSE.has(m))) return null;
  return mots.includes("merci") ? "MERCI" : "SALUT";
};
/** « Les 10 questions du jour sont utilisées », au singulier pour une seule. */
const utilisees = (n: number) => (n === 1 ? "La question du jour est utilisée" : `Les ${n} questions du jour sont utilisées`);
/** Le « ? » ne part jamais seul à la ligne. */
const lisible = (t: string) => t.replace(/ ([?!:;])/g, " $1");
const PETITS = new Set(["combien", "quel", "quelle", "quels", "quelles", "les", "des", "une", "dans", "par", "pour", "est", "sont", "avons", "nous", "chez", "qui"]);

/** Les questions toutes prêtes qui ressemblent à ce qui est écrit, la plus proche d'abord. */
function ressemblantes(texte: string, questions: Prete[], max: number): Prete[] {
  const mots = aPlat(texte)
    .split(" ")
    .filter((m) => m.length >= 3 && !PETITS.has(m));
  if (!mots.length) return [];
  return questions
    .map((q) => {
      const t = aPlat(`${q.theme} ${q.texte}`).split(" ");
      return { q, n: mots.filter((m) => t.some((x) => x.startsWith(m) || (m.length >= 5 && x.length >= 5 && m.startsWith(x)))).length };
    })
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.q);
}

// Les échanges de la personne connectée, gardés en mémoire quand on change de page
let fil: { compte: string; echanges: Echange[] } = { compte: "", echanges: [] };
const VIDE: Echange[] = [];
const ecouteurs = new Set<() => void>();
const poserFil = (compte: string, echanges: Echange[]) => {
  fil = { compte, echanges };
  ecouteurs.forEach((f) => f());
};
let prochain = 1;

export default function Page() {
  const { profil } = useSession();
  if (profil.role !== "DG" && profil.role !== "ADMIN") return <Alerte>SIRHAS est ouvert au DG pendant l’essai.</Alerte>;
  return <Assistant compte={profil.id} prenom={profil.nom.split(" ")[0]} />;
}

function Assistant({ compte, prenom }: { compte: string; prenom: string }) {
  const etat = useEtatAssistant();
  const cat = useApi<Catalogue>("/assistant/catalogue");
  const echanges = useSyncExternalStore(
    (f) => (ecouteurs.add(f), () => void ecouteurs.delete(f)),
    () => (fil.compte === compte ? fil.echanges : VIDE),
    () => VIDE,
  );
  const [texte, setTexte] = useState("");
  const [encours, setEncours] = useState(false);
  const dernier = useRef<HTMLDivElement>(null);
  const saisie = useRef<HTMLTextAreaElement>(null);
  const nombre = echanges.length;
  useEffect(() => {
    if (nombre) dernier.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [nombre]);
  const e = etat.donnees;
  const questions = cat.donnees?.questions ?? [];

  const ajouter = (x: Omit<Echange, "id">) => {
    const id = prochain++;
    poserFil(compte, [...(fil.compte === compte ? fil.echanges : []), { id, ...x }]);
    return id;
  };
  /** Une réponse du catalogue, sans l'IA : question toute prête, ou la même présentée autrement. */
  const repondre = (question: string, sujet: string, calcul: string, valeurs: Record<string, string>) => {
    const { par, ...criteres } = valeurs;
    setTexte("");
    ajouter({ question, sujet, r: { statut: "COMPRISE", calcul, valeurs: criteres, par: par ?? null, envoye: null } });
  };
  const choisir = (q: { texte: string; calcul: string; valeurs?: Record<string, string> }) => repondre(q.texte, q.texte, q.calcul, q.valeurs ?? {});

  const demander = async () => {
    const question = texte.trim();
    if (question.length < 5 || encours || !e) return;
    // Une question toute prête écrite telle quelle : pas besoin de l'IA
    const exacte = questions.find((q) => aPlat(q.texte) === aPlat(question));
    if (exacte) return choisir(exacte);
    setTexte("");
    const poli = politesse(question);
    if (poli) {
      const exemples = ["Paie et budget", "Effectifs", "Retraites"].map((t) => questions.find((q) => q.theme === t)).filter((q): q is Prete => !!q);
      ajouter({
        question,
        sujet: question,
        r: {
          statut: "PAS_COMPRISE",
          envoye: null,
          message:
            poli === "MERCI"
              ? "Avec plaisir. Une autre question ?"
              : `Bonjour ${prenom} ! Je suis ${SIRHAS}. ${e.prete ? "Posez-moi une question avec vos mots" : "Choisissez une question toute prête"} sur le personnel, la paie, les écoles, les retraites… Par exemple :`,
          proches: poli === "MERCI" ? [] : exemples.map((q) => ({ texte: q.texte, calcul: q.calcul, valeurs: q.valeurs ?? {} })),
        },
      });
      return;
    }
    if (!e.prete) {
      const proches = ressemblantes(question, questions, 3);
      ajouter({
        question,
        sujet: question,
        r: {
          statut: "PAS_COMPRISE",
          envoye: null,
          message: `${e.enPause ? `${utilisees(e.limite)} : SIRHAS reprend demain. D’ici là, je réponds` : "SIRHAS est éteint : je réponds"} seulement aux questions toutes prêtes.${proches.length ? " Peut-être l’une de celles-ci ?" : ""}`,
          proches: proches.map((q) => ({ texte: q.texte, calcul: q.calcul, valeurs: q.valeurs ?? {} })),
          lien: proches.length ? undefined : { href: QUESTIONS, libelle: "Voir toutes les questions" },
        },
      });
      return;
    }
    const id = ajouter({ question, sujet: question });
    setEncours(true);
    const finir = (x: Partial<Echange>) =>
      poserFil(
        compte,
        fil.echanges.map((y) => (y.id === id ? { ...y, ...x } : y)),
      );
    try {
      // La dernière réponse comprise (calcul et critères, aucun chiffre) : « fais ça par département » en est la suite
      const avant = [...(fil.compte === compte ? fil.echanges : [])].reverse().find((x) => x.r?.statut === "COMPRISE" && x.r.calcul)?.r;
      const suite = avant ? { calcul: avant.calcul, valeurs: avant.valeurs ?? {}, par: avant.par ?? null } : undefined;
      finir({ r: await api.post<ReponseQuestion>("/assistant/question", { texte: question, suite }) });
      etat.recharger();
    } catch (x) {
      finir({ erreur: (x as Error).message });
      // Limite atteinte entre-temps : l'en-tête passe « en pause »
      etat.recharger();
    } finally {
      setEncours(false);
    }
  };

  /** Repartir de zéro : le fil s'efface, le champ est vide et prêt. */
  const recommencer = () => {
    poserFil(compte, []);
    setTexte("");
    window.scrollTo({ top: 0 });
    setTimeout(() => saisie.current?.focus(), 50);
  };

  if (etat.erreur || cat.erreur) return <Alerte>{etat.erreur ?? cat.erreur}</Alerte>;
  if (!e || !cat.donnees) return <Chargement />;

  const zone = (
    <ZoneSaisie
      saisie={saisie}
      texte={texte}
      changer={setTexte}
      envoyer={() => void demander()}
      encours={encours}
      suggestions={ressemblantes(texte, questions, 4)}
      choisir={choisir}
      recommencer={recommencer}
      enHaut={!echanges.length}
      jour={e.active && e.cle ? { envoyees: e.envoyees, limite: e.limite } : null}
    />
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      {!echanges.length ? (
        <>
          <section className="relative rounded-[28px] bg-gradient-to-br from-nuit via-marque-700 to-marque-500 p-6 text-white shadow-doux sm:p-9">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <PhotoSirhas taille={60} />
                <div>
                  <div className="text-[20px] leading-tight font-bold tracking-wide">{SIRHAS}</div>
                  <div className="text-[12px] text-white/75">{SIRHAS_EN_ENTIER}</div>
                </div>
              </div>
              <Interrupteur e={e} change={etat.setDonnees} surFonce />
            </div>
            <h1 className="mt-5 text-[26px] leading-tight font-semibold tracking-tight sm:text-[32px]">Bonjour {prenom}, que voulez-vous savoir ?</h1>
            <p className="mt-1.5 max-w-2xl text-[14px] text-white/75">
              {e.prete
                ? "Écrivez votre question avec vos mots : le système calcule la réponse dans nos bases."
                : e.enPause
                  ? `${utilisees(e.limite)} : l’IA reprend demain. D’ici là, choisissez une question ci-dessous.`
                  : "Choisissez une question ci-dessous : le système y répond tout de suite, sans l’IA."}
            </p>
            <div className="mt-6">{zone}</div>
          </section>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(ICONES).map(([theme, Icone]) => (
              <section key={theme} className="rounded-3xl bg-white p-5 shadow-doux">
                <div className="mb-2 flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-marque-50 text-marque-700">
                    <Icone className="size-5" />
                  </span>
                  <span className="flex-1 text-[14px] font-semibold">{theme}</span>
                  <Link href={`${QUESTIONS}${qs({ theme })}`} className="text-[12px] whitespace-nowrap text-marque-700 hover:underline">
                    {questions.filter((q) => q.theme === theme).length} questions
                  </Link>
                </div>
                <ul>
                  {questions
                    .filter((q) => q.theme === theme)
                    .slice(0, 3)
                    .map((q) => (
                      <li key={q.texte}>
                        <button type="button" onClick={() => choisir(q)} className="group -mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-left text-[13px] text-zinc-600 transition hover:bg-marque-50 hover:text-marque-700">
                          <span className="flex-1">{lisible(q.texte)}</span>
                          <ArrowRight className="size-3.5 shrink-0 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-marque-600" />
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
          <Link href={QUESTIONS} className="inline-flex items-center gap-1 self-center text-[13px] font-medium text-marque-700 hover:underline">
            Toutes les questions ({questions.length}), avec leurs critères <ArrowRight className="size-3.5" />
          </Link>
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <PhotoSirhas taille={44} />
              <div>
                <h1 className="text-[18px] leading-tight font-semibold" title={SIRHAS_EN_ENTIER}>
                  {SIRHAS}
                </h1>
                <div className="text-[12px] text-zinc-500">{e.prete || e.enPause ? `${e.envoyees} question(s) sur ${e.limite} envoyée(s) aujourd’hui` : "Questions toutes prêtes"}</div>
              </div>
            </div>
            <Interrupteur e={e} change={etat.setDonnees} />
          </header>
          <div className="space-y-7">
            {echanges.map((x, i) => (
              <div key={x.id} ref={i === echanges.length - 1 ? dernier : undefined} className={cx("animate-apparition scroll-mt-4 space-y-3", i === echanges.length - 1 && "min-h-[60vh]")}>
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-3xl rounded-br-md bg-marque-600 px-5 py-3 text-[14px] text-white shadow-doux">{lisible(x.question)}</div>
                </div>
                <div className="flex gap-3">
                  <div className="hidden sm:block">
                    <PhotoSirhas taille={44} />
                  </div>
                  <div className="min-w-0 flex-1 rounded-3xl bg-white p-5 shadow-doux sm:rounded-tl-md">
                    {x.erreur ? <Alerte>{x.erreur}</Alerte> : !x.r ? <Reflechit texte="Je lis votre question" /> : <UneReponse r={x.r} sujet={x.sujet} cat={cat.donnees!} choisir={choisir} repondre={repondre} />}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="sticky bottom-0 z-20 -mx-1 bg-gradient-to-t from-fond from-75% to-transparent px-1 pt-6 pb-3">{zone}</div>
        </>
      )}
    </div>
  );
}

/** Le champ : Entrée envoie ; pendant qu'on écrit, les questions toutes prêtes qui ressemblent ; « + » : le menu. */
function ZoneSaisie({
  saisie,
  texte,
  changer,
  envoyer,
  encours,
  suggestions,
  choisir,
  recommencer,
  enHaut,
  jour,
}: {
  saisie: RefObject<HTMLTextAreaElement | null>;
  texte: string;
  changer: (t: string) => void;
  envoyer: () => void;
  encours: boolean;
  suggestions: Prete[];
  choisir: (q: Prete) => void;
  recommencer: () => void;
  /** Au début : les propositions s'ouvrent sous le champ ; dans la conversation, au-dessus. */
  enHaut: boolean;
  /** Questions envoyées à l'IA aujourd'hui (tous comptes) ; null : IA éteinte, pas d'anneau. */
  jour: { envoyees: number; limite: number } | null;
}) {
  const [actif, setActif] = useState(false);
  const [menu, setMenu] = useState(false);
  const plus = useRef<HTMLDivElement>(null);
  // Un clic ailleurs, ou Échap, ferme le petit menu
  useEffect(() => {
    if (!menu) return;
    const dehors = (x: PointerEvent) => !plus.current?.contains(x.target as Node) && setMenu(false);
    const echap = (x: KeyboardEvent) => x.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", dehors);
    document.addEventListener("keydown", echap);
    return () => {
      document.removeEventListener("pointerdown", dehors);
      document.removeEventListener("keydown", echap);
    };
  }, [menu]);
  const pret = texte.trim().length >= 5 && !encours;
  return (
    <div className="relative" onFocus={() => setActif(true)} onBlur={(x) => !x.currentTarget.contains(x.relatedTarget) && setActif(false)}>
      {actif && !menu && !!suggestions.length && texte.trim().length >= 4 && (
        <ul className={cx("absolute inset-x-0 z-30 overflow-hidden rounded-2xl bg-white py-1.5 text-encre shadow-2xl ring-1 ring-zinc-200", enHaut ? "top-16 mt-2" : "bottom-full mb-2")}>
          {suggestions.map((q) => (
            <li key={q.texte}>
              <button type="button" onClick={() => choisir(q)} className="flex w-full cursor-pointer items-center gap-2 px-4 py-2 text-left text-[13px] hover:bg-marque-50 hover:text-marque-700">
                <span className="flex-1">{lisible(q.texte)}</span>
                <span className="hidden text-[11px] text-zinc-400 sm:inline">{q.theme}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex items-end gap-2 rounded-3xl bg-white p-2 pl-5 shadow-xl ring-1 ring-zinc-200 focus-within:ring-2 focus-within:ring-marque-300"
        onSubmit={(x) => {
          x.preventDefault();
          envoyer();
        }}
      >
        <textarea
          ref={saisie}
          rows={1}
          maxLength={300}
          value={texte}
          onChange={(x) => changer(x.target.value.replace(/\n/g, " "))}
          onKeyDown={(x) => {
            if (x.key === "Enter" && !x.shiftKey) {
              x.preventDefault();
              envoyer();
            }
          }}
          placeholder="Votre question…"
          aria-label="Votre question"
          className="field-sizing-content max-h-32 min-h-11 w-full min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[15px] text-encre outline-none placeholder:text-zinc-400"
        />
        {jour && <AnneauDuJour {...jour} />}
        <div ref={plus} className="relative shrink-0">
          {menu && (
            <div role="menu" className="animate-apparition absolute right-0 bottom-full z-40 mb-3 w-60 rounded-2xl bg-white p-1.5 text-encre shadow-2xl ring-1 ring-zinc-200">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  recommencer();
                }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium transition hover:bg-marque-50 hover:text-marque-700"
              >
                <SquarePen className="size-4.5 text-marque-600" /> Nouvelle conversation
              </button>
            </div>
          )}
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label="Plus d’actions"
            title="Plus d’actions"
            onClick={() => setMenu((v) => !v)}
            className={cx("flex size-11 cursor-pointer items-center justify-center rounded-2xl transition", menu ? "bg-marque-50 text-marque-700" : "bg-zinc-100 text-zinc-600 hover:bg-marque-50 hover:text-marque-700")}
          >
            <Plus className={cx("size-5 transition-transform", menu && "rotate-45")} />
          </button>
        </div>
        <button type="submit" disabled={!pret} aria-label="Demander" title="Demander (Entrée)" className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-marque-600 text-white transition hover:bg-marque-700 disabled:cursor-default disabled:bg-zinc-200 disabled:text-zinc-400">
          <ArrowUp className="size-5" />
        </button>
      </form>
      <p className={cx("mt-2.5 px-3 text-center text-[11px] leading-snug", enHaut ? "text-white/65" : "text-zinc-500")}>Alimenté par le Système d’Information de Gestion des Ressources Humaines et de l’Administration Scolaire (SIGRHAS-MEPPSA)</p>
    </div>
  );
}

/**
 * (05/12/2026) Un anneau qui se remplit au fil des questions envoyées à l'IA aujourd'hui, jusqu'à la
 * limite : un simple repère (vert, puis or vers la fin, rouge quand tout est utilisé).
 */
function AnneauDuJour({ envoyees, limite }: { envoyees: number; limite: number }) {
  const part = limite > 0 ? Math.min(1, envoyees / limite) : 0;
  const r = 15;
  const tour = 2 * Math.PI * r;
  const reste = Math.max(0, limite - envoyees);
  const couleur = part >= 1 ? "text-rouge-500" : part >= 0.8 ? "text-or-500" : "text-marque-500";
  const titre = reste
    ? `${envoyees} question${envoyees > 1 ? "s" : ""} sur ${limite} aujourd’hui : encore ${reste}`
    : `${limite === 1 ? "La question du jour est utilisée" : `Les ${limite} questions du jour sont utilisées`} : reprise demain`;
  return (
    <div role="img" aria-label={titre} title={titre} className="relative flex size-11 shrink-0 items-center justify-center">
      <svg viewBox="0 0 40 40" className="size-9 -rotate-90">
        <circle cx="20" cy="20" r={r} fill="none" strokeWidth="3.5" className="stroke-zinc-200" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          stroke="currentColor"
          strokeDasharray={tour}
          strokeDashoffset={tour * (1 - part)}
          className={cx("transition-[stroke-dashoffset] duration-700 ease-out", couleur, !envoyees && "opacity-0")}
        />
      </svg>
      <span className="absolute text-[10px] font-semibold text-zinc-500 tabular-nums">{reste}</span>
    </div>
  );
}

function Reflechit({ texte }: { texte: string }) {
  return (
    <div className="flex items-center gap-3 text-[14px] text-zinc-500" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-2 animate-bounce rounded-full bg-marque-500 motion-reduce:animate-none" style={{ animationDelay: `${i * 140}ms` }} />
        ))}
      </span>
      {texte}…
    </div>
  );
}

function UneReponse({
  r,
  sujet,
  cat,
  choisir,
  repondre,
}: {
  r: ReponseQuestion;
  sujet: string;
  cat: Catalogue;
  choisir: (q: { texte: string; calcul: string; valeurs?: Record<string, string> }) => void;
  repondre: (question: string, sujet: string, calcul: string, valeurs: Record<string, string>) => void;
}) {
  const calcul: Calcul | undefined = r.statut === "COMPRISE" ? cat.calculs.find((c) => c.code === r.calcul) : undefined;
  const criteres = { ...r.valeurs, par: r.par ?? undefined };
  const reponse = useApi<Reponse>(calcul ? `/assistant/calculs/${calcul.code}${qs(criteres)}` : null);
  const d = reponse.donnees;
  // Les autres présentations de la même réponse (pas celle d'un critère déjà choisi)
  const autres = calcul && d ? calcul.par.filter((p) => p.code !== d.par && !(p.code in d.valeurs && p.code !== "retraite")) : [];
  return (
    <div className="space-y-4">
      {!calcul ? (
        <div className="text-[14px]">
          <p>{r.message}</p>
          {!!r.proches?.length && (
            <div className="mt-3 flex flex-wrap gap-2">
              {r.proches.map((p) => (
                <button key={p.texte} type="button" onClick={() => choisir(p)} className="cursor-pointer rounded-2xl bg-marque-50 px-3.5 py-2 text-left text-[13px] font-medium text-marque-700 transition hover:bg-marque-100">
                  {lisible(p.texte)}
                </button>
              ))}
            </div>
          )}
          {r.lien && (
            <Link href={r.lien.href} className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-marque-700 hover:underline">
              {r.lien.libelle} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
      ) : reponse.erreur ? (
        <Alerte>{reponse.erreur}</Alerte>
      ) : !d ? (
        <Reflechit texte="Le système calcule" />
      ) : (
        <>
          <VueReponse r={d} calcul={calcul} />
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
            {autres.map((p) => (
              <button
                key={p.code}
                type="button"
                onClick={() => repondre(`${sujet} — présenté par : ${p.libelle.toLowerCase()}`, sujet, calcul.code, { ...d.valeurs, par: p.code })}
                className="cursor-pointer rounded-full bg-zinc-100 px-3 py-1.5 text-[12px] font-medium text-zinc-600 transition hover:bg-marque-50 hover:text-marque-700"
              >
                Par {p.libelle.toLowerCase()}
              </button>
            ))}
            <Link href={`${QUESTIONS}${qs({ calcul: calcul.code, ...d.valeurs, par: d.par ?? undefined })}`} className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-marque-700 hover:underline">
              Changer un critère <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </>
      )}
      <p className="flex items-start gap-1.5 text-[11px] text-zinc-400">
        <ShieldCheck className="mt-px size-3.5 shrink-0 text-marque-500" />
        <span>{r.envoye ? <>Envoyé à l’IA : « {r.envoye} »</> : "Rien n’a été envoyé à l’IA."}</span>
      </p>
    </div>
  );
}

/** L'état, et l'interrupteur pour les deux comptes qui peuvent l'utiliser (DG, compte créateur). */
function Interrupteur({ e, change, surFonce }: { e: EtatAssistant; change: (e: EtatAssistant) => void; surFonce?: boolean }) {
  const [encours, setEncours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const basculer = async () => {
    if (
      !e.active &&
      !confirm(
        "Allumer SIRHAS ?\n\nLes questions seront envoyées à un service étranger (Anthropic, aux États-Unis) pour être comprises. Les noms, matricules, téléphones et dates de naissance sont retirés avant l’envoi ; aucune fiche et aucun chiffre ne partent.\n\nIl sera ouvert au DG et aux administrateurs. Ce choix est noté au journal.",
      )
    )
      return;
    setEncours(true);
    setErreur(null);
    try {
      change(await api.post<EtatAssistant>("/assistant/ia", { active: !e.active }));
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEncours(false);
    }
  };
  const texte = e.prete ? "Allumé" : e.enPause ? "En pause jusqu’à demain" : e.active ? "Attend sa clé" : "Éteint";
  return (
    <div className="flex flex-col items-end gap-1">
      <div className={cx("flex items-center gap-2.5 rounded-full px-3.5 py-2 text-[13px] font-medium", surFonce ? "bg-white/15 ring-1 ring-white/20" : "bg-white shadow-doux")}>
        {e.active && !e.cle ? <KeyRound className="size-4" /> : <span className={cx("size-2.5 rounded-full", e.prete ? "bg-or-400" : e.enPause ? "bg-or-100 ring-2 ring-or-400" : surFonce ? "bg-white/40" : "bg-zinc-300")} />}
        {texte}
        {e.peutActiver && (
          <button
            type="button"
            role="switch"
            aria-checked={e.active}
            aria-label={e.active ? "Éteindre SIRHAS" : "Allumer SIRHAS"}
            title={e.active ? "Éteindre SIRHAS" : "Allumer SIRHAS"}
            disabled={encours}
            onClick={() => void basculer()}
            className={cx("relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition disabled:opacity-50", e.active ? "bg-or-400" : surFonce ? "bg-white/30" : "bg-zinc-300")}
          >
            <span className={cx("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform", e.active && "translate-x-5")} />
          </button>
        )}
      </div>
      {e.active && !e.cle && <span className={cx("text-[11px]", surFonce ? "text-white/70" : "text-zinc-500")}>Ajoutez ANTHROPIC_API_KEY sur Render</span>}
      {e.peutActiver && <LimiteDuJour e={e} change={change} surFonce={surFonce} />}
      {erreur && <span className={cx("text-[11px]", surFonce ? "text-white" : "text-rouge-600")}>{erreur}</span>}
    </div>
  );
}

/**
 * Questions envoyées à l'IA par jour, tous comptes ensemble (05/12/2026) : réglée ici par le DG et
 * le compte créateur. Atteinte, l'IA est en pause jusqu'au lendemain.
 */
function LimiteDuJour({ e, change, surFonce }: { e: EtatAssistant; change: (e: EtatAssistant) => void; surFonce?: boolean }) {
  const [valeur, setValeur] = useState<number | null>(null);
  const [encours, setEncours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const discret = surFonce ? "text-white/80" : "text-zinc-500";
  const fermer = () => {
    setValeur(null);
    setErreur(null);
  };
  const enregistrer = async () => {
    if (valeur === null) return;
    setEncours(true);
    setErreur(null);
    try {
      change(await api.post<EtatAssistant>("/assistant/ia/limite", { limite: valeur }));
      setValeur(null);
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEncours(false);
    }
  };
  const n = valeur ?? e.limite;
  const valide = Number.isInteger(n) && n >= 1 && n <= 500;
  const sens = n > e.limite ? "hausse" : n < e.limite ? "baisse" : null;
  return (
    <>
      <span className={cx("text-[12px]", discret)}>
        {e.active ? `${e.envoyees} sur ${e.limite} questions aujourd’hui` : `Limite : ${e.limite} questions par jour`} ·{" "}
        <button type="button" onClick={() => setValeur(e.limite)} className={cx("cursor-pointer font-medium underline-offset-2 hover:underline", surFonce ? "text-white" : "text-marque-700")}>
          Changer la limite
        </button>
      </span>
      {/* (05/12/2026) Une fenêtre qui prévient : la limite décide de la dépense possible */}
      <Modale titre="Limite de questions de SIRHAS" ouverte={valeur !== null} fermer={fermer}>
        <div className="space-y-5 text-[13px] text-zinc-600">
          <p>
            Questions écrites avec vos mots et envoyées à l’IA, <b className="text-encre">tous comptes ensemble</b>. Aujourd’hui : {e.envoyees} sur {e.limite}.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              aria-label="Une de moins"
              disabled={n <= 1}
              onClick={() => setValeur(Math.max(1, n - 1))}
              className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-zinc-100 text-encre transition hover:bg-zinc-200 disabled:opacity-40"
            >
              <Minus className="size-5" />
            </button>
            <div className="text-center">
              <input
                type="number"
                min={1}
                max={500}
                value={Number.isFinite(n) ? n : ""}
                onChange={(x) => setValeur(Math.floor(Number(x.target.value)))}
                onKeyDown={(x) => x.key === "Enter" && valide && sens && void enregistrer()}
                aria-label="Questions par jour"
                className="w-28 [appearance:textfield] rounded-2xl border border-zinc-200 bg-white py-2 text-center text-[32px] font-semibold text-encre outline-none focus:border-marque-400 [&::-webkit-inner-spin-button]:appearance-none"
              />
              <div className="mt-1 text-[12px] text-zinc-500">questions par jour</div>
            </div>
            <button
              type="button"
              aria-label="Une de plus"
              disabled={n >= 500}
              onClick={() => setValeur(Math.min(500, n + 1))}
              className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-zinc-100 text-encre transition hover:bg-zinc-200 disabled:opacity-40"
            >
              <Plus className="size-5" />
            </button>
          </div>
          <div className={cx("flex gap-3 rounded-2xl p-4", sens === "hausse" ? "bg-or-100 text-or-700" : sens === "baisse" ? "bg-marque-50 text-marque-700" : "bg-zinc-50 text-zinc-600")}>
            <Banknote className="mt-0.5 size-5 shrink-0" />
            <div className="space-y-1.5">
              <p className="font-semibold">
                {sens === "hausse"
                  ? `La dépense possible augmente : de ${e.limite} à ${n} questions par jour.`
                  : sens === "baisse"
                    ? `La dépense possible diminue : de ${e.limite} à ${n} questions par jour.`
                    : "Chaque question envoyée à l’IA est payée."}
              </p>
              <p>
                Elle est facturée sur le compte de la DGRHAS (console Claude). Avec {valide ? n : "…"} par jour, jusqu’à {valide ? (n * 30).toLocaleString("fr-FR") : "…"} questions par mois.
              </p>
              <p className="text-[12px] opacity-80">Gratuites : les questions toutes prêtes, les salutations, une même question reposée le même jour. Le plafond mensuel du compte reste la dernière protection.</p>
            </div>
          </div>
          {erreur && <Alerte>{erreur}</Alerte>}
          <div className="flex justify-end gap-2">
            <Bouton variante="discret" onClick={fermer}>
              Annuler
            </Bouton>
            <Bouton variante="principal" disabled={!valide || !sens} chargement={encours} onClick={() => void enregistrer()}>
              {sens ? `Confirmer : ${n} par jour` : "Rien n’a changé"}
            </Bouton>
          </div>
        </div>
      </Modale>
    </>
  );
}
