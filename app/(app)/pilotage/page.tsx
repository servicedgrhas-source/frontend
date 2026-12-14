"use client";

import { AlertTriangle, ArrowLeft, ChevronRight, CheckCircle2, Coins, Lock, Plus, Shuffle, Undo2, Users, Wallet, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { BilanRepartition } from "@/components/bilan-repartition";
import { PlanificationQuota } from "@/components/planification-quota";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, Carte, Champ, Chargement, EnTete, Liste, Modale, Pastille, Progression, Saisie, Segments, Tableau, useConfirmation, Vide } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";
import { useParametreUrl } from "@/lib/url";
import { ajuster, partsEgales, somme } from "@/lib/repartir";

const nf = new Intl.NumberFormat("fr-FR");
const f = (n: number | null | undefined) => (n === null || n === undefined ? "—" : nf.format(Math.round(n)));
const ROMAINS = ["", "I", "II", "III", "IV", "V"];

interface AlerteP {
  niveau: "rouge" | "jaune";
  perimetre: string;
  texte: string;
}

interface Tableau {
  perimetre: string;
  libelle: string;
  pointIndiciaire: number;
  enveloppe: {
    montantAnnuel: number;
    placesCatI: number | null;
    placesCatII: number | null;
    placesCatIII: number | null;
    placesVolontaires: number | null;
    placesCommunautaires: number | null;
    placesAdministratifs: number | null;
    modifiePar: string | null;
  } | null;
  total: { effectif: number; mensuel: number; annuel: number };
  reste: number | null;
  taux: number | null;
  etapes: { etape: string; libelle: string; effectif: number; annuel: number }[];
  categories: { categorie: string; effectif: number; places: number | null; mensuel: number; annuel: number }[];
  /** Volontaires, communautaires, administratifs (diplôme du cycle Administration). */
  groupes: { groupe: string; libelle: string; effectif: number; places: number | null; annuel: number }[];
  diplomes: { diplome: string; categorie: string | null; echelle: number | null; indice: number | null; effectif: number; contractuels: number; mensuel: number; annuel: number }[];
  sansIndice: number;
  contentieux: number;
  rejetes: number;
  exclus: number;
  alertes: AlerteP[];
}

type OngletQuota = "incidences" | "beneficiaires" | "repartition";

/** Ce que montre l'adresse : la liste des campagnes, ou une campagne (et son onglet). */
/** Les dossiers saisis qui ne comptent pas, et pourquoi (sous « Recrutés comptés »). */
function nonComptes(d: { contentieux: number; rejetes: number; exclus: number }) {
  const raisons = [
    d.contentieux ? `${d.contentieux} en contentieux d’âge` : "",
    d.rejetes ? `${d.rejetes} dérogation(s) d’âge refusée(s)` : "",
    d.exclus ? `${d.exclus} retiré(s)` : "",
  ].filter(Boolean);
  return raisons.length ? `Non comptés : ${raisons.join(", ")}` : "Tous les dossiers saisis sont comptés";
}

function lireAdresse(): { quota: string | null; onglet: OngletQuota | null } {
  const p = new URLSearchParams(window.location.search);
  const onglet = p.get("onglet");
  // Ancien lien de l'écran des affectations : « ?onglet=repartition&lots=… » = quota « Autres »
  if (onglet === "repartition") return { quota: "AUTRES", onglet: "repartition" };
  const quota = p.get("campagne");
  return {
    quota: quota && (quota === "AUTRES" || /^\d{4}$/.test(quota)) ? quota : null,
    onglet: onglet === "incidences" || onglet === "beneficiaires" ? onglet : null,
  };
}

/**
 * Pilotage du recrutement (12/12) : on entre par les campagnes. Chaque campagne a son quota ;
 * c'est en ouvrant une campagne qu'on voit son enveloppe et ses places, rien que les siennes.
 */
export default function Pilotage() {
  const { profil } = useSession();
  const [adresse, setAdresse] = useState<{ quota: string | null; onglet: OngletQuota | null } | null>(null);
  useEffect(() => {
    const lire = () => setAdresse(lireAdresse());
    lire();
    window.addEventListener("popstate", lire);
    return () => window.removeEventListener("popstate", lire);
  }, []);
  const aller = (quota: string | null, onglet: OngletQuota | null = null) => {
    const p = new URLSearchParams();
    if (quota) p.set("campagne", quota);
    if (onglet) p.set("onglet", onglet);
    window.history.pushState(null, "", `/pilotage${p.size ? `?${p}` : ""}`);
    setAdresse({ quota, onglet });
    window.scrollTo({ top: 0 });
  };
  if (!peut.parametrer(profil.role) && !accesDonne(profil)) return <Alerte>Module réservé au DGRHAS.</Alerte>;
  if (!adresse) return <Chargement />;
  if (adresse.quota === "AUTRES") return <VueAutres onglet={adresse.onglet} aller={aller} />;
  if (adresse.quota) return <VueCampagne annee={Number(adresse.quota)} onglet={adresse.onglet} aller={aller} />;
  return <Campagnes ouvrir={(q) => aller(q)} />;
}

/* ===================== Campagnes de recrutement ===================== */

interface Campagne {
  annee: number;
  anneeScolaire: string | null;
  ouverte: boolean;
  creePar: string | null;
  creeLe: string;
  clotureLe: string | null;
  cloturePar: string | null;
  dossiers: number;
  envoyes: number;
  textesRecus: number;
  enveloppe: number | null;
  places: number;
}

const sousTitreCampagne = (c: Campagne) => (c.anneeScolaire ? `Année scolaire ${c.anneeScolaire}` : "Dossiers repris de l’ancien système");

/**
 * Page d'entrée : les campagnes en cartes, la campagne ouverte d'abord. Vocal du DG, 12/12/2026 :
 * « créer le quota 2026, les compteurs vides ».
 */
function Campagnes({ ouvrir }: { ouvrir: (quota: string) => void }) {
  const liste = useApi<Campagne[]>("/pilotage/campagnes");
  const [nouvelle, setNouvelle] = useState(false);
  const [annonce, setAnnonce] = useState<string | null>(null);
  const campagnes = liste.donnees ?? [];
  const ouvertes = campagnes.filter((c) => c.ouverte);
  const passees = campagnes.filter((c) => !c.ouverte);

  return (
    <div className="space-y-6">
      <EnTete
        titre="Pilotage du recrutement"
        sousTitre="Chaque campagne de recrutement a son quota : ses dossiers, son enveloppe et ses places. Cliquez sur une campagne pour la suivre."
        actions={
          <Bouton onClick={() => setNouvelle(true)}>
            <Plus className="size-4" /> Nouvelle campagne
          </Bouton>
        }
      />
      {annonce && <Annonce fermer={() => setAnnonce(null)}>{annonce}</Annonce>}
      {liste.erreur && <Alerte>{liste.erreur}</Alerte>}
      {!liste.donnees ? (
        <Chargement />
      ) : !campagnes.length ? (
        <Vide>Aucune campagne. Créez la première avec « Nouvelle campagne ».</Vide>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-[15px] font-semibold text-encre">{ouvertes.length > 1 ? "Campagnes en cours" : "Campagne en cours"}</h2>
            {ouvertes.length > 1 && <Alerte ton="jaune">Plusieurs campagnes sont ouvertes : ouvrez celles qui sont terminées et clôturez-les.</Alerte>}
            {ouvertes.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {ouvertes.map((c) => (
                  <CarteCampagne key={c.annee} c={c} ouvrir={() => ouvrir(String(c.annee))} />
                ))}
              </div>
            ) : (
              <Vide>Aucune campagne en cours. Créez celle de cette année avec « Nouvelle campagne ».</Vide>
            )}
          </section>
          {passees.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-[15px] font-semibold text-encre">Campagnes passées</h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {passees.map((c) => (
                  <CarteCampagne key={c.annee} c={c} ouvrir={() => ouvrir(String(c.annee))} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
      <CarteAutres ouvrir={() => ouvrir("AUTRES")} />
      {nouvelle && (
        <NouvelleCampagne
          campagnes={campagnes}
          fermer={() => setNouvelle(false)}
          apres={(texte) => {
            setNouvelle(false);
            setAnnonce(texte);
            liste.recharger();
          }}
        />
      )}
    </div>
  );
}

/** Une campagne : son nom, ses chiffres, ce qui reste à faire. Toute la carte s'ouvre d'un clic. */
function CarteCampagne({ c, ouvrir }: { c: Campagne; ouvrir: () => void }) {
  // Une campagne clôturée est rangée : plus rien à lui demander
  const aFaire = !c.ouverte ? [] : [!c.enveloppe && "saisir l’enveloppe", !c.places && "répartir les places"].filter(Boolean) as string[];
  return (
    <button
      type="button"
      onClick={ouvrir}
      className={`group w-full rounded-3xl bg-white p-5 text-left shadow-doux transition hover:-translate-y-0.5 hover:shadow-lg ${c.ouverte ? "ring-2 ring-marque-600/40" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[18px] font-semibold text-encre">Campagne {c.annee}</div>
          <div className="text-[13px] text-zinc-500">{sousTitreCampagne(c)}</div>
        </div>
        {c.ouverte ? <Badge ton="vert">En cours</Badge> : <Badge>Clôturée</Badge>}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {[
          { n: c.dossiers, l: "dossiers saisis" },
          { n: c.envoyes, l: "envoyés à la FP" },
          { n: c.textesRecus, l: "textes reçus" },
        ].map((x) => (
          <div key={x.l} className="rounded-2xl bg-zinc-50 px-3 py-2">
            <div className="text-[20px] font-semibold tabular-nums text-encre">{nf.format(x.n)}</div>
            <div className="text-[12px] text-zinc-500">{x.l}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 text-[13px] text-zinc-600">
        Enveloppe : <strong className="text-encre">{c.enveloppe ? `${f(c.enveloppe)} F` : "pas encore saisie"}</strong>
        {" · "}Places réparties : <strong className="text-encre">{c.places ? nf.format(c.places) : "aucune"}</strong>
      </div>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-[13px]">
        <span className="text-or-700">{aFaire.length ? `À faire : ${aFaire.join(", ")}` : ""}</span>
        <span className="inline-flex items-center gap-1 font-semibold text-marque-700 group-hover:underline">
          Ouvrir <ChevronRight className="size-4" />
        </span>
      </div>
    </button>
  );
}

/** Le quota « Autres » n'a pas d'année : il a sa carte à part, sous les campagnes. */
function CarteAutres({ ouvrir }: { ouvrir: () => void }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[15px] font-semibold text-encre">Hors campagne</h2>
      <button type="button" onClick={ouvrir} className="group flex w-full items-center justify-between gap-4 rounded-3xl bg-white p-5 text-left shadow-doux transition hover:shadow-lg">
        <div>
          <div className="text-[16px] font-semibold text-encre">Quota « Autres »</div>
          <div className="text-[13px] text-zinc-500">Personnes recrutées sans département de destination : on les répartit entre les départements.</div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-marque-700 group-hover:underline">
          Ouvrir <ChevronRight className="size-4" />
        </span>
      </button>
    </section>
  );
}

/** Retour à la liste, toujours au même endroit en haut de la page. */
function RetourCampagnes({ aller }: { aller: (quota: string | null) => void }) {
  return (
    <button type="button" onClick={() => aller(null)} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-marque-700 hover:underline">
      <ArrowLeft className="size-4" /> Toutes les campagnes
    </button>
  );
}

/** Une campagne ouverte : ses chiffres, puis son enveloppe et ses places, rien que les siennes. */
function VueCampagne({ annee, onglet, aller }: { annee: number; onglet: OngletQuota | null; aller: (quota: string | null, onglet?: OngletQuota | null) => void }) {
  const liste = useApi<Campagne[]>("/pilotage/campagnes");
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [confirmation, demander] = useConfirmation();
  const c = liste.donnees?.find((x) => x.annee === annee);
  const vue: OngletQuota = onglet === "beneficiaires" ? "beneficiaires" : "incidences";

  const basculer = async (c: Campagne) => {
    const question = c.ouverte
      ? `Clôturer la campagne ${c.annee} ? Elle passe dans les campagnes passées. Ses ${nf.format(c.dossiers)} dossier(s) et ses chiffres restent consultables.`
      : `Rouvrir la campagne ${c.annee} ? Elle repasse dans les campagnes en cours.`;
    if (!(await demander(question, c.ouverte ? "Clôturer" : "Rouvrir"))) return;
    setEnCours(true);
    setErreur(null);
    try {
      await api.put(`/pilotage/campagnes/${c.annee}`, { ouverte: !c.ouverte });
      setAnnonce(c.ouverte ? `Campagne ${c.annee} clôturée : elle est rangée dans les campagnes passées.` : `Campagne ${c.annee} rouverte.`);
      liste.recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(false);
    }
  };

  if (liste.erreur) return <Alerte>{liste.erreur}</Alerte>;
  if (!liste.donnees) return <Chargement />;
  if (!c)
    return (
      <div className="space-y-4">
        <RetourCampagnes aller={aller} />
        <Alerte ton="jaune">La campagne {annee} n’existe pas.</Alerte>
      </div>
    );
  return (
    <div className="space-y-6">
      {confirmation}
      <RetourCampagnes aller={aller} />
      <EnTete
        titre={`Campagne ${c.annee}`}
        sousTitre={
          <span className="inline-flex flex-wrap items-center gap-2">
            {sousTitreCampagne(c)}
            {c.ouverte ? <Badge ton="vert">En cours</Badge> : <Badge titre={c.clotureLe ? `Clôturée le ${new Date(c.clotureLe).toLocaleDateString("fr-FR")}${c.cloturePar ? ` par ${c.cloturePar}` : ""}` : undefined}>Clôturée</Badge>}
          </span>
        }
        actions={
          <Bouton variante={c.ouverte ? "danger" : "secondaire"} chargement={enCours} onClick={() => basculer(c)}>
            {c.ouverte ? "Clôturer la campagne" : "Rouvrir la campagne"}
          </Bouton>
        }
      />
      {annonce && <Annonce fermer={() => setAnnonce(null)}>{annonce}</Annonce>}
      {erreur && <Alerte>{erreur}</Alerte>}
      <Segments
        valeur={vue}
        changer={(o) => aller(String(annee), o)}
        options={[
          { valeur: "incidences", libelle: "1. Enveloppe et incidences" },
          { valeur: "beneficiaires", libelle: "2. Places par bénéficiaire" },
        ]}
      />
      {vue === "incidences" ? <Incidences quota={String(annee)} /> : <PlanificationQuota quota={String(annee)} />}
    </div>
  );
}

/** Quota « Autres » : son enveloppe, et la répartition de ses personnes entre les départements. */
function VueAutres({ onglet, aller }: { onglet: OngletQuota | null; aller: (quota: string | null, onglet?: OngletQuota | null) => void }) {
  const vue: OngletQuota = onglet === "repartition" ? "repartition" : "incidences";
  return (
    <div className="space-y-6">
      <RetourCampagnes aller={aller} />
      <EnTete titre="Quota « Autres »" sousTitre="Personnes recrutées sans département de destination : on les répartit entre les départements." />
      <Segments
        valeur={vue}
        changer={(o) => aller("AUTRES", o)}
        options={[
          { valeur: "incidences", libelle: "Enveloppe et incidences" },
          { valeur: "repartition", libelle: "Répartition par département" },
        ]}
      />
      {vue === "incidences" ? <Incidences quota="AUTRES" /> : <Repartition />}
    </div>
  );
}

function NouvelleCampagne({ campagnes, fermer, apres }: { campagnes: Campagne[]; fermer: () => void; apres: (texte: string) => void }) {
  const suivante = Math.max(new Date().getFullYear(), ...campagnes.map((c) => c.annee + 1));
  const [annee, setAnnee] = useState(String(suivante));
  const [scolaire, setScolaire] = useState(`${suivante}-${suivante + 1}`);
  const [scolaireTouche, setScolaireTouche] = useState(false);
  const ouvertes = campagnes.filter((c) => c.ouverte).map((c) => c.annee);
  const [cloturer, setCloturer] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const n = Number(annee);

  const creer = async () => {
    setEnCours(true);
    setErreur(null);
    try {
      const r = await api.post<{ annee: number; cloturees: number[] }>("/pilotage/campagnes", {
        annee: n,
        anneeScolaire: scolaire,
        cloturerAutres: ouvertes.length > 0 && cloturer,
      });
      apres(
        `Campagne ${r.annee} créée : son quota part de zéro.${r.cloturees.length ? ` Campagne ${r.cloturees.join(", ")} clôturée.` : ""} Ouvrez-la pour saisir son enveloppe, puis répartir ses places.`,
      );
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Modale titre="Nouvelle campagne de recrutement" ouverte fermer={fermer}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Année du quota" aide="Les dossiers de cette campagne seront rangés dans ce quota.">
            <Saisie
              inputMode="numeric"
              maxLength={4}
              value={annee}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "");
                setAnnee(v);
                if (!scolaireTouche && v.length === 4) setScolaire(`${v}-${Number(v) + 1}`);
              }}
            />
          </Champ>
          <Champ libelle="Année scolaire" aide="Écrite sur les listes envoyées à la Fonction publique.">
            <Saisie
              value={scolaire}
              onChange={(e) => {
                setScolaireTouche(true);
                setScolaire(e.target.value);
              }}
            />
          </Champ>
        </div>
        {campagnes.some((c) => c.annee === n) && <Alerte ton="jaune">La campagne {n} existe déjà.</Alerte>}
        {ouvertes.length > 0 && (
          <label className="flex items-start gap-2 text-[13px] text-zinc-700">
            <input type="checkbox" className="mt-0.5" checked={cloturer} onChange={(e) => setCloturer(e.target.checked)} />
            <span>
              Clôturer la campagne {ouvertes.join(", ")} en cours. Ses dossiers et ses chiffres restent consultables.
            </span>
          </label>
        )}
        {erreur && <Alerte>{erreur}</Alerte>}
        <div className="flex justify-end gap-2">
          <Bouton variante="secondaire" onClick={fermer}>
            Annuler
          </Bouton>
          <Bouton chargement={enCours} disabled={annee.length !== 4 || campagnes.some((c) => c.annee === n)} onClick={creer}>
            Créer la campagne {annee.length === 4 ? annee : ""}
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}

/* ============================ Incidences ============================ */

function Incidences({ quota }: { quota: string }) {
  const perimetre = quota;
  const t = useApi<Tableau>(perimetre ? `/pilotage/tableau/${perimetre}` : null);
  const d = t.donnees;

  return (
    <div className="space-y-5">
      {t.erreur && <Alerte>{t.erreur}</Alerte>}
      {!d ? (
        <Chargement />
      ) : (
        <>
          {d.alertes.map((a, i) => (
            <Alerte key={i} ton={a.niveau}>
              <strong>{a.niveau === "rouge" ? "Dépassement" : "Attention"} :</strong> {a.texte}
            </Alerte>
          ))}
          {!d.enveloppe && <Alerte ton="bleu">Renseignez l’enveloppe accordée par la Fonction Publique pour ce quota : le système pourra alors vous alerter en cas de dépassement.</Alerte>}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Indicateur icone={<Wallet />} titre="Enveloppe annuelle autorisée" valeur={d.enveloppe?.montantAnnuel ? `${f(d.enveloppe.montantAnnuel)} F` : "Non renseignée"} ton="gris" />
            <Indicateur
              icone={<Coins />}
              titre="Incidence annuelle"
              valeur={`${f(d.total.annuel)} F`}
              detail={`${f(d.total.mensuel)} F par mois · point indiciaire ${d.pointIndiciaire}`}
              ton={d.taux !== null && d.taux > 1 ? "rouge" : d.taux !== null && d.taux >= 0.9 ? "jaune" : "vert"}
            />
            <Indicateur
              icone={d.reste !== null && d.reste < 0 ? <AlertTriangle /> : <CheckCircle2 />}
              titre={d.reste !== null && d.reste < 0 ? "Dépassement" : "Reste disponible"}
              valeur={d.reste === null ? "—" : `${f(Math.abs(d.reste))} F`}
              ton={d.reste !== null && d.reste < 0 ? "rouge" : "vert"}
            />
            <Indicateur icone={<Users />} titre="Recrutés comptés" valeur={f(d.total.effectif)} detail={nonComptes(d)} ton="bleu" />
          </div>
          {d.taux !== null && (
            <div className="rounded-3xl bg-white p-5 shadow-doux">
              <div className="mb-2 flex justify-between text-[13px]">
                <span className="text-zinc-500">Consommation de l’enveloppe</span>
                <span className="font-semibold tabular-nums">{Math.round(d.taux * 100)} %</span>
              </div>
              <Progression valeur={Math.min(100, d.taux * 100)} ton={d.taux > 1 ? "rouge" : d.taux >= 0.9 ? "jaune" : "vert"} />
            </div>
          )}

          <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
            <div className="space-y-5">
            <Carte titre="Par catégorie : places autorisées et recrutés">
              <Tableau>
                <thead>
                  <tr>
                    <th>Catégorie</th>
                    <th className="text-right">Places autorisées</th>
                    <th className="text-right">Recrutés</th>
                    <th className="text-right">Écart</th>
                    <th className="text-right">Salaire brut / mois</th>
                    <th className="text-right">Incidence annuelle</th>
                  </tr>
                </thead>
                <tbody>
                  {d.categories.map((c) => {
                    const ecart = c.places === null ? null : c.places - c.effectif;
                    return (
                      <tr key={c.categorie}>
                        <td className="font-medium">Catégorie {c.categorie}</td>
                        <td className="text-right tabular-nums">{f(c.places)}</td>
                        <td className="text-right tabular-nums">{f(c.effectif)}</td>
                        <td className="text-right">{ecart === null ? "—" : <Badge ton={ecart < 0 ? "rouge" : "vert"}>{ecart < 0 ? `${-ecart} de trop` : `${ecart} libre(s)`}</Badge>}</td>
                        <td className="text-right tabular-nums">{f(c.mensuel)}</td>
                        <td className="text-right font-medium tabular-nums">{f(c.annuel)}</td>
                      </tr>
                    );
                  })}
                  <tr className="font-semibold">
                    <td>Total</td>
                    <td />
                    <td className="text-right tabular-nums">{f(d.total.effectif)}</td>
                    <td />
                    <td className="text-right tabular-nums">{f(d.total.mensuel)}</td>
                    <td className="text-right tabular-nums">{f(d.total.annuel)}</td>
                  </tr>
                </tbody>
              </Tableau>
            </Carte>
            <Carte titre="Par groupe : volontaires, communautaires, administratifs">
              <Tableau>
                <thead>
                  <tr>
                    <th>Groupe</th>
                    <th className="text-right">Places du quota</th>
                    <th className="text-right">Recrutés</th>
                    <th className="text-right">Écart</th>
                    <th className="text-right">Incidence annuelle</th>
                  </tr>
                </thead>
                <tbody>
                  {d.groupes.map((g) => {
                    const ecart = g.places === null ? null : g.places - g.effectif;
                    return (
                      <tr key={g.groupe}>
                        <td className="font-medium">
                          {g.libelle}
                          {g.groupe === "ADMINISTRATIF" && <div className="text-[11px] font-normal text-zinc-400">Diplôme du cycle Administration</div>}
                        </td>
                        <td className="text-right tabular-nums">{f(g.places)}</td>
                        <td className="text-right tabular-nums">{f(g.effectif)}</td>
                        <td className="text-right">{ecart === null ? "—" : <Badge ton={ecart < 0 ? "rouge" : "vert"}>{ecart < 0 ? `${-ecart} de trop` : `${ecart} libre(s)`}</Badge>}</td>
                        <td className="text-right font-medium tabular-nums">{f(g.annuel)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </Tableau>
            </Carte>
            </div>
            <FormEnveloppe tableau={d} apres={t.recharger} />
          </div>

          <Carte titre="Incidences par diplôme">
            <Tableau>
              <thead>
                <tr>
                  <th>Diplôme</th>
                  <th>Classification</th>
                  <th className="text-right">Indice</th>
                  <th className="text-right">Salaire brut</th>
                  <th className="text-right">Effectif</th>
                  <th className="text-right">dont contractuels</th>
                  <th className="text-right">Incidence mensuelle</th>
                  <th className="text-right">Incidence annuelle</th>
                </tr>
              </thead>
              <tbody>
                {d.diplomes.map((x) => (
                  <tr key={x.diplome}>
                    <td className="font-medium">{x.diplome}</td>
                    <td className="text-zinc-500">{x.categorie ? `Cat. ${x.categorie}, échelle ${ROMAINS[x.echelle ?? 0] ?? x.echelle}` : "—"}</td>
                    <td className="text-right tabular-nums">{x.indice ?? <Badge ton="rouge">sans indice</Badge>}</td>
                    <td className="text-right tabular-nums">{x.indice ? f(x.indice * d.pointIndiciaire) : "—"}</td>
                    <td className="text-right tabular-nums">{f(x.effectif)}</td>
                    <td className="text-right tabular-nums text-zinc-500">{f(x.contractuels)}</td>
                    <td className="text-right tabular-nums">{f(x.mensuel)}</td>
                    <td className="text-right font-medium tabular-nums">{f(x.annuel)}</td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
            {!d.diplomes.length && <Vide>Aucun recruté dans ce quota.</Vide>}
          </Carte>

          <Carte titre="Où en sont ces recrutés ?">
            <div className="grid gap-3 md:grid-cols-3">
              {d.etapes.map((e) => (
                <div key={e.etape} className="rounded-2xl bg-zinc-50 p-4">
                  <div className="text-[12px] text-zinc-500">{e.libelle}</div>
                  <div className="mt-1 text-xl font-semibold tabular-nums">{f(e.effectif)}</div>
                  <div className="text-[12px] text-zinc-500">{f(e.annuel)} F par an</div>
                </div>
              ))}
            </div>
          </Carte>
        </>
      )}
    </div>
  );
}

function Indicateur({ icone, titre, valeur, detail, ton }: { icone: React.ReactNode; titre: string; valeur: string; detail?: string; ton: "vert" | "jaune" | "rouge" | "bleu" | "gris" }) {
  return (
    <div className="flex items-start gap-3 rounded-3xl bg-white p-5 shadow-doux">
      <Pastille ton={ton}>{icone}</Pastille>
      <div className="min-w-0">
        <div className="text-[12px] text-zinc-500">{titre}</div>
        <div className="truncate text-xl font-semibold tabular-nums">{valeur}</div>
        {detail && <div className="text-[11px] text-zinc-400">{detail}</div>}
      </div>
    </div>
  );
}

function FormEnveloppe({ tableau, apres }: { tableau: Tableau; apres: () => void }) {
  const e = tableau.enveloppe;
  const [v, setV] = useState({
    montant: e?.montantAnnuel ? String(e.montantAnnuel) : "",
    i: e?.placesCatI?.toString() ?? "",
    ii: e?.placesCatII?.toString() ?? "",
    iii: e?.placesCatIII?.toString() ?? "",
    vol: e?.placesVolontaires?.toString() ?? "",
    com: e?.placesCommunautaires?.toString() ?? "",
    adm: e?.placesAdministratifs?.toString() ?? "",
  });
  const [msg, setMsg] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const chiffres = (s: string) => s.replace(/\D/g, "");
  const n = (s: string) => (s ? Number(s) : null);
  return (
    <Carte titre={`Enveloppe accordée — ${tableau.libelle}`}>
      <div className="space-y-3">
        <Champ libelle="Incidence annuelle autorisée (FCFA)" aide={v.montant ? `${f(Number(v.montant))} FCFA` : "Masse salariale annuelle accordée par la FP"}>
          <Saisie inputMode="numeric" value={v.montant} onChange={(x) => setV({ ...v, montant: chiffres(x.target.value) })} placeholder="Ex. 2000000000" />
        </Champ>
        <div className="grid grid-cols-3 gap-2">
          {(["i", "ii", "iii"] as const).map((k) => (
            <Champ key={k} libelle={`Places cat. ${k.toUpperCase()}`}>
              <Saisie inputMode="numeric" value={v[k]} onChange={(x) => setV({ ...v, [k]: chiffres(x.target.value) })} />
            </Champ>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["vol", "Places volontaires"],
              ["com", "Places communautaires"],
              ["adm", "Places administratifs"],
            ] as const
          ).map(([k, libelle]) => (
            <Champ key={k} libelle={libelle}>
              <Saisie inputMode="numeric" value={v[k]} onChange={(x) => setV({ ...v, [k]: chiffres(x.target.value) })} />
            </Champ>
          ))}
        </div>
        <p className="text-[11px] text-zinc-400">Administratifs : candidats dont le diplôme est du cycle Administration. Laissez vide : pas de limite pour ce groupe.</p>
        {msg && <Alerte ton={msg.ton}>{msg.texte}</Alerte>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400">{e?.modifiePar ? `Modifiée par ${e.modifiePar}` : ""}</span>
          <Bouton
            variante="principal"
            onClick={async () => {
              try {
                await api.put(`/pilotage/enveloppe/${tableau.perimetre}`, {
                  montantAnnuel: Number(v.montant || 0),
                  placesCatI: n(v.i),
                  placesCatII: n(v.ii),
                  placesCatIII: n(v.iii),
                  placesVolontaires: n(v.vol),
                  placesCommunautaires: n(v.com),
                  placesAdministratifs: n(v.adm),
                });
                setMsg({ ton: "vert", texte: "Enveloppe enregistrée." });
                apres();
              } catch (err) {
                setMsg({ ton: "rouge", texte: (err as Error).message });
              }
            }}
          >
            Enregistrer
          </Bouton>
        </div>
      </div>
    </Carte>
  );
}

/* ============================ Répartition ============================ */

interface EtatRep {
  eligibles: number;
  parType: { type: string; libelle: string; n: number }[];
  quotasPrecedents: Record<string, number> | null;
  historique: { id: string; personnes: number; validePar: string | null; annulee: boolean; creeLe: string }[];
}

interface Proposition {
  eligibles: number;
  places: number;
  restants: number;
  resume: { departementId: number; departement: string; demandes: number; parType: Record<string, number> }[];
  lignes: { agentId: string; nomComplet: string; diplome: string | null; lot: number | null; type: string; departementId: number; departement: string }[];
}

function Repartition() {
  const { refs } = useSession();
  const [texteRecu, setTexteRecu] = useState(true);
  const [lot, setLot] = useState("");
  // Lots choisis à l'écran des affectations (« Arrêtés — lot VIII ») : la répartition s'y limite
  const lotsUrl = useParametreUrl("lots");
  const [lotsAffectation, setLotsAffectation] = useState<string | null>(null);
  const lotsChoisis = lotsAffectation ?? (lotsUrl || "");
  const etat = useApi<EtatRep>(`/pilotage/repartition${qs({ texteRecu: texteRecu ? 1 : "0", ...(lotsChoisis ? { lots: lotsChoisis } : { lot }) })}`);
  const lots = useApi<{ numero: number; libelle?: string }[]>("/lots");
  const libellesChoisis = lotsChoisis
    .split(",")
    .map((n) => lots.donnees?.find((l) => l.numero === Number(n))?.libelle ?? `Lot ${n}`)
    .join(" + ");
  const [quotas, setQuotas] = useState<Record<string, string>>({});
  // Chiffres saisis à la main : « fixés » ; les autres départements se recalculent (DG, 31/10/2026)
  const [fixes, setFixes] = useState<Set<string>>(new Set());
  const [auto, setAuto] = useState(true);
  // Par département et par cycle : « Brazzaville : 30 primaire, 10 préscolaire »
  const [parCycle, setParCycle] = useState(false);
  const [cases, setCases] = useState<Record<string, string>>({});
  const [casesFixees, setCasesFixees] = useState<Set<string>>(new Set());
  const [proposition, setProposition] = useState<Proposition | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [voirListe, setVoirListe] = useState(false);
  // Bilan affiché sous la répartition choisie
  const [bilan, setBilan] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const libType = useMemo(() => Object.fromEntries(refs.typesNote.map((t) => [t.code, t.libelle])), [refs.typesNote]);

  const dispo = etat.donnees?.eligibles ?? 0;
  const depIds = refs.departements.map((d) => String(d.id));
  const cycles = etat.donnees?.parType ?? [];
  const cle = (dep: string, type: string) => `${dep}|${type}`;
  // Par cycle : le chiffre de chaque département est la somme de ses cycles
  const quotasEffectifs = parCycle ? Object.fromEntries(depIds.map((d) => [d, String(somme(cases, cycles.map((c) => cle(d, c.type))))])) : quotas;
  const total = somme(quotasEffectifs);
  const depassements = parCycle ? cycles.filter((c) => somme(cases, depIds.map((d) => cle(d, c.type))) > c.n) : [];

  // Quotas de la dernière répartition proposés par défaut — seulement s'il reste des personnes à placer
  const precedents = etat.donnees?.quotasPrecedents;
  const [prerempli, setPrerempli] = useState(false);
  useEffect(() => {
    // Pas de reprise si elle dépasse les personnes à placer (lots choisis à l'écran des affectations)
    if (!precedents || !dispo || Object.values(precedents).reduce((n, v) => n + Number(v), 0) > dispo) return;
    const t = setTimeout(
      () =>
        setQuotas((q) => {
          if (Object.keys(q).length) return q;
          setPrerempli(true);
          return Object.fromEntries(Object.entries(precedents).map(([k, v]) => [k, String(v)]));
        }),
      0,
    );
    return () => clearTimeout(t);
  }, [precedents, dispo]);

  function equitable() {
    if (parCycle) {
      // Chaque cycle partagé à parts égales entre les départements
      setCases(Object.assign({}, ...cycles.map((c) => {
        const parts = partsEgales(depIds, c.n);
        return Object.fromEntries(depIds.map((d) => [cle(d, c.type), parts[d]]));
      })));
      setCasesFixees(new Set());
    } else {
      setQuotas(partsEgales(depIds, dispo));
      setFixes(new Set());
    }
    setProposition(null);
  }

  /** Chiffre d'un département saisi : il est fixé, les départements libres se partagent le reste. */
  function changerDepartement(dep: string, valeur: string) {
    const v = valeur.replace(/\D/g, "");
    const f = new Set(fixes);
    if (v === "") f.delete(dep);
    else f.add(dep);
    const valeurs = { ...quotas, [dep]: v };
    setFixes(f);
    // Recalcul seulement s'il y a déjà une répartition (parts égales, chiffres repris) à ajuster
    const repartiAilleurs = depIds.some((d) => d !== dep && !f.has(d) && (quotas[d] ?? "") !== "");
    setQuotas(auto && repartiAilleurs ? ajuster(depIds, valeurs, f, dispo) : valeurs);
    setProposition(null);
  }

  /** Case « département × cycle » saisie : fixée, les autres départements de ce cycle se partagent le reste. */
  function changerCase(dep: string, type: string, valeur: string) {
    const v = valeur.replace(/\D/g, "");
    const k = cle(dep, type);
    const f = new Set(casesFixees);
    if (v === "") f.delete(k);
    else f.add(k);
    let valeurs = { ...cases, [k]: v };
    const colonne = depIds.map((d) => cle(d, type));
    const n = cycles.find((c) => c.type === type)?.n ?? 0;
    if (auto && colonne.some((x) => cases[x] !== undefined && x !== k)) valeurs = ajuster(colonne, valeurs, f, n);
    setCasesFixees(f);
    setCases(valeurs);
    setProposition(null);
  }

  /** Un chiffre fixé redevient libre : il reprend sa part. */
  function liberer(dep: string) {
    const f = new Set(fixes);
    f.delete(dep);
    setFixes(f);
    setQuotas(ajuster(depIds, quotas, f, dispo));
    setProposition(null);
  }

  async function proposer() {
    setMessage(null);
    try {
      setProposition(
        await api.post<Proposition>("/pilotage/repartition/proposer", {
          quotas: Object.fromEntries(Object.entries(quotasEffectifs).map(([k, v]) => [k, Number(v) || 0])),
          ...(parCycle
            ? { parCycle: Object.fromEntries(depIds.map((d) => [d, Object.fromEntries(cycles.map((c) => [c.type, Number(cases[cle(d, c.type)]) || 0]))])) }
            : {}),
          texteRecu,
          ...(lotsChoisis ? { lots: lotsChoisis.split(",").map(Number) } : { lot: lot ? Number(lot) : undefined }),
        }),
      );
      setVoirListe(false);
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    }
  }

  async function appliquer() {
    if (!proposition) return;
    try {
      const r = await api.post<{ id: string; personnes: number; ignorees: number }>("/pilotage/repartition/appliquer", {
        quotas: Object.fromEntries(Object.entries(quotasEffectifs).map(([k, v]) => [k, Number(v) || 0]).filter(([, v]) => v)),
        lignes: proposition.lignes.map((l) => ({ agentId: l.agentId, departementId: l.departementId })),
      });
      setConfirmer(false);
      setProposition(null);
      // Les chiffres saisis ont servi : le formulaire repart à zéro
      setQuotas({});
      setFixes(new Set());
      setCases({});
      setCasesFixees(new Set());
      setPrerempli(false);
      setMessage({ ton: "vert", texte: `Répartition validée : ${r.personnes} personne(s) ont reçu un département. Voici le bilan : qui peut entrer dans une note, et ce qui bloque encore les autres.` });
      setBilan(r.id);
      etat.recharger();
    } catch (e) {
      setConfirmer(false);
      setMessage({ ton: "rouge", texte: (e as Error).message });
    }
  }

  async function annuler(id: string) {
    try {
      const r = await api.post<{ annules: number; gardes: number }>(`/pilotage/repartition/${id}/annuler`);
      setMessage({ ton: "vert", texte: `Répartition annulée : ${r.annules} personne(s) de nouveau sans département${r.gardes ? `, ${r.gardes} gardée(s) car déjà dans une note validée` : ""}.` });
      etat.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    }
  }

  return (
    <div className="space-y-5">
      <Alerte ton="bleu">
        Les personnes du quota « Autres » sans département n’entrent dans aucune note. Indiquez combien chaque département doit en recevoir : le système tire au sort les personnes et les répartit en mélangeant les cycles de façon équilibrée. Vous vérifiez la proposition, puis vous la validez.
      </Alerte>
      <Annonce ton={message?.ton} fermer={() => setMessage(null)}>{message?.texte}</Annonce>

      <Carte titre="Personnes à répartir">
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 pb-2 text-[13px]">
            <input type="checkbox" checked={texteRecu} onChange={(e) => { setTexteRecu(e.target.checked); setProposition(null); }} />
            Seulement celles dont le texte de la FP est reçu
          </label>
          {lotsChoisis ? (
            <div className="flex flex-wrap items-center gap-2 pb-2 text-[13px]">
              <span className="text-zinc-500">Lots choisis :</span>
              <Badge ton="bleu">{libellesChoisis}</Badge>
              <button type="button" className="text-[12px] font-semibold text-marque-700 underline" onClick={() => { setLotsAffectation(""); setProposition(null); }}>
                Tous les lots
              </button>
            </div>
          ) : (
            <Champ libelle="Lot" className="w-56">
              <Liste value={lot} onChange={(e) => { setLot(e.target.value); setProposition(null); }} vide="Tous les lots" options={(lots.donnees ?? []).map((l) => ({ valeur: l.numero, libelle: l.libelle ?? `Lot ${l.numero}` }))} />
            </Champ>
          )}
        </div>
        {!etat.donnees ? (
          <Chargement />
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-2xl font-semibold tabular-nums">{dispo}</span>
            <span className="text-zinc-500">personne(s) sans département :</span>
            {etat.donnees.parType.map((t) => (
              <Badge key={t.type}>
                {t.libelle} : {t.n}
              </Badge>
            ))}
          </div>
        )}
      </Carte>

      {etat.donnees && !dispo ? (
        <Carte titre="Combien de personnes par département ?">
          <div className="rounded-2xl bg-marque-50 px-4 py-3 text-[13px] leading-relaxed text-marque-800">
            <strong>Il n’y a personne à répartir.</strong>{" "}
            {texteRecu || lot || lotsChoisis
              ? "Avec les choix ci-dessus (texte reçu, lot), toutes les personnes du quota « Autres » ont déjà un département. Décochez la case ou choisissez « Tous les lots » pour voir les autres."
              : "Toutes les personnes du quota « Autres » ont déjà reçu un département."}{" "}
            Vos répartitions sont dans « Répartitions déjà validées » ci-dessous : « Voir le bilan » montre qui peut entrer dans une note et ce qui bloque encore
            les autres. Quand de nouveaux textes du quota « Autres » arriveront, les personnes sans département apparaîtront ici.
          </div>
        </Carte>
      ) : (
      <Carte
        titre="Combien de personnes par département ?"
        actions={
          <>
            <Bouton onClick={equitable} disabled={!dispo}>
              Répartir à parts égales
            </Bouton>
            <Bouton
              onClick={() => {
                setQuotas({});
                setFixes(new Set());
                setCases({});
                setCasesFixees(new Set());
                setPrerempli(false);
                setProposition(null);
              }}
            >
              Tout effacer
            </Bouton>
          </>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
          <Segments
            valeur={parCycle ? "cycle" : "departement"}
            changer={(v) => {
              setParCycle(v === "cycle");
              setProposition(null);
            }}
            options={[
              { valeur: "departement", libelle: "Par département" },
              { valeur: "cycle", libelle: "Par département et par cycle" },
            ]}
          />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            Recalculer les autres automatiquement
          </label>
          {auto && (
            <span className="flex items-center gap-1 text-[12px] text-zinc-500">
              <Lock className="size-3.5" /> Un chiffre tapé est fixé ; le reste est partagé entre les autres. Cliquez sur ✕ pour le libérer.
            </span>
          )}
        </div>
        {!parCycle ? (
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {refs.departements.map((d) => {
              const k = String(d.id);
              const fixe = auto && fixes.has(k);
              return (
                <Champ key={d.id} libelle={d.nom}>
                  <div className="relative">
                    <Saisie
                      inputMode="numeric"
                      value={quotas[k] ?? ""}
                      onChange={(e) => changerDepartement(k, e.target.value)}
                      placeholder="0"
                      className={fixe ? "pr-14 ring-2 ring-marque-400" : undefined}
                    />
                    {fixe && (
                      <button
                        type="button"
                        title="Libérer : ce département reprend sa part"
                        onClick={() => liberer(k)}
                        className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-0.5 rounded-lg bg-marque-50 px-1.5 py-0.5 text-[11px] text-marque-700 hover:bg-marque-100"
                      >
                        <Lock className="size-3" />
                        <X className="size-3" />
                      </button>
                    )}
                  </div>
                </Champ>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-zinc-500">
                  <th className="py-1.5 pr-3 font-medium">Département</th>
                  {cycles.map((c) => (
                    <th key={c.type} className="px-1.5 py-1.5 font-medium">
                      {c.libelle}
                    </th>
                  ))}
                  <th className="px-1.5 py-1.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {refs.departements.map((d) => {
                  const dep = String(d.id);
                  return (
                    <tr key={d.id} className="border-t border-zinc-100">
                      <td className="py-1 pr-3 font-medium whitespace-nowrap">{d.nom}</td>
                      {cycles.map((c) => {
                        const k = cle(dep, c.type);
                        return (
                          <td key={c.type} className="px-1.5 py-1">
                            <Saisie
                              inputMode="numeric"
                              aria-label={`${d.nom} – ${c.libelle}`}
                              value={cases[k] ?? ""}
                              onChange={(e) => changerCase(dep, c.type, e.target.value)}
                              placeholder="0"
                              className={`h-9 min-w-16 ${auto && casesFixees.has(k) ? "ring-2 ring-marque-400" : ""}`}
                            />
                          </td>
                        );
                      })}
                      <td className="px-1.5 py-1 text-right font-semibold tabular-nums">{quotasEffectifs[dep]}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-zinc-200 text-[12px]">
                  <td className="py-1.5 pr-3 font-medium">Placés / à répartir</td>
                  {cycles.map((c) => {
                    const n = somme(cases, depIds.map((d) => cle(d, c.type)));
                    return (
                      <td key={c.type} className={`px-1.5 py-1.5 tabular-nums ${n > c.n ? "font-semibold text-rouge-600" : "text-zinc-500"}`}>
                        {n} / {c.n}
                      </td>
                    );
                  })}
                  <td className="px-1.5 py-1.5 text-right font-semibold tabular-nums">
                    {total} / {dispo}
                  </td>
                </tr>
              </tfoot>
            </table>
            {casesFixees.size > 0 && auto && (
              <button
                type="button"
                className="mt-2 text-[12px] text-marque-700 underline"
                onClick={() => {
                  // Toutes les cases redeviennent libres : chaque cycle repartagé à parts égales
                  setCasesFixees(new Set());
                  equitable();
                }}
              >
                Libérer toutes les cases (parts égales)
              </button>
            )}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className={`text-[13px] ${total > dispo || depassements.length ? "text-rouge-600" : "text-zinc-500"}`}>
            {depassements.length
              ? `${depassements.map((c) => c.libelle).join(", ")} : plus de places que de personnes de ce cycle.`
              : total > dispo
              ? `${total} place(s) demandée(s), mais seulement ${dispo} personne(s) sans département : diminuez les chiffres (ou « Répartir à parts égales »).`
              : `${total} place(s) demandée(s) sur ${dispo} personne(s) sans département${total < dispo && total > 0 ? ` · ${dispo - total} resteront sans département` : ""}`}
            {prerempli && total > 0 && <span className="block text-[12px] text-zinc-500">Chiffres repris de la dernière répartition : ajustez-les si besoin.</span>}
          </span>
          <Bouton variante="principal" disabled={!total || total > dispo || depassements.length > 0} onClick={proposer}>
            <Shuffle /> {proposition ? "Refaire le tirage" : "Proposer une répartition"}
          </Bouton>
        </div>
      </Carte>
      )}

      {proposition && (
        <Carte
          titre={`Proposition : ${proposition.places} personne(s) placée(s)`}
          actions={
            <>
              <Bouton
                variante="discret"
                onClick={() => {
                  setVoirListe(!voirListe);
                  // La liste s'ouvre sous le tableau : on y descend directement
                  if (!voirListe) setTimeout(() => document.getElementById("liste-noms")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                }}
              >
                {voirListe ? "Masquer les noms" : `Voir les noms (${proposition.lignes.length})`}
              </Bouton>
              <Bouton variante="principal" onClick={() => setConfirmer(true)}>
                <CheckCircle2 /> Valider la répartition
              </Bouton>
            </>
          }
        >
          <Tableau>
            <thead>
              <tr>
                <th>Département</th>
                <th className="text-right">Personnes</th>
                <th>Par note de service</th>
              </tr>
            </thead>
            <tbody>
              {proposition.resume.map((r) => (
                <tr key={r.departementId}>
                  <td className="font-medium">{r.departement}</td>
                  <td className="text-right tabular-nums">{r.demandes}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {Object.entries(r.parType).map(([t, n]) => (
                        <Badge key={t}>
                          {libType[t] ?? "À définir"} : {n}
                        </Badge>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tableau>
          {voirListe && (
            <div id="liste-noms" className="mt-4 max-h-96 scroll-mt-6 overflow-y-auto">
              <Tableau>
                <thead>
                  <tr>
                    <th>Personne</th>
                    <th>Diplôme</th>
                    <th>Lot</th>
                    <th>Département proposé</th>
                  </tr>
                </thead>
                <tbody>
                  {proposition.lignes.map((l) => (
                    <tr key={l.agentId}>
                      <td>{l.nomComplet}</td>
                      <td>{l.diplome}</td>
                      <td>{l.lot ?? "—"}</td>
                      <td>{l.departement}</td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            </div>
          )}
        </Carte>
      )}

      <Carte titre="Répartitions déjà validées">
        {!etat.donnees?.historique.length ? (
          <Vide>Aucune répartition.</Vide>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <th>Date</th>
                <th className="text-right">Personnes</th>
                <th>Validée par</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {etat.donnees.historique.map((h) => (
                <Fragment key={h.id}>
                <tr>
                  <td>{new Date(h.creeLe).toLocaleString("fr-FR")}</td>
                  <td className="text-right tabular-nums">{h.personnes}</td>
                  <td>{h.validePar}</td>
                  <td className="text-right">
                    <span className="inline-flex gap-1">
                      {!h.annulee && (
                        <Bouton variante="discret" onClick={() => setBilan(bilan === h.id ? null : h.id)}>
                          {bilan === h.id ? "Masquer le bilan" : "Voir le bilan"}
                        </Bouton>
                      )}
                      {h.annulee ? (
                        <Badge>Annulée</Badge>
                      ) : (
                        <Bouton variante="discret" onClick={() => annuler(h.id)}>
                          <Undo2 /> Annuler
                        </Bouton>
                      )}
                    </span>
                  </td>
                </tr>
                {bilan === h.id && (
                  <tr>
                    <td colSpan={4} className="bg-white">
                      <BilanRepartition id={h.id} />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </Tableau>
        )}
      </Carte>

      <Modale titre="Valider cette répartition ?" ouverte={confirmer} fermer={() => setConfirmer(false)}>
        <p className="text-[13px] leading-relaxed text-zinc-600">
          <strong>{proposition?.places} personne(s)</strong> vont recevoir le département proposé. Elles entreront dans les notes de service de leur lot. La répartition pourra être annulée tant que les notes ne sont pas validées.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Bouton onClick={() => setConfirmer(false)}>Annuler</Bouton>
          <Bouton variante="principal" onClick={appliquer}>
            Valider
          </Bouton>
        </div>
      </Modale>
    </div>
  );
}
