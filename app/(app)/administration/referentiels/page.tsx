"use client";

import { Download, PencilLine, Plus, Settings2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useState } from "react";
import { SaisieReferentiel } from "@/components/saisie-referentiel";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, BoutonIcone, Carte, Champ, Chargement, Chiffre, EnTete, Liste, Modale, Saisie, Segments, Tableau, Vide, cx, useConfirmation } from "@/components/ui";
import { api, qs, useApi, relireAffiches } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

interface TypeRef {
  code: string;
  libelle: string;
  aide: string;
  parent?: string;
  n: number;
  actifs: number;
}
interface Resume {
  types: TypeRef[];
  organigramme: { ecoles: number; inspections: number; anciens: number };
}
interface Valeur {
  id: number;
  type: string;
  code: string;
  libelle: string;
  parent: string | null;
  departementId: number | null;
  donnees: Record<string, unknown>;
  actif: boolean;
  ordre: number;
  source: string;
}

const LOCALITES: Record<string, string> = { DISTRICT: "District", COMMUNE: "Commune", ARRONDISSEMENT: "Arrondissement" };
const nb = new Intl.NumberFormat("fr-FR");

/**
 * Référentiels : les listes où l'on choisit une valeur dans l'application (localités, matières,
 * postes…) et le référentiel de la carte scolaire (cycles, niveaux, matières, programmes).
 * Les écoles et les inspections sont dans l'Organigramme.
 */
export default function Page() {
  return (
    <Suspense fallback={<Chargement />}>
      <Referentiels />
    </Suspense>
  );
}

function Referentiels() {
  const { profil } = useSession();
  const resume = useApi<Resume>("/referentiels/resume");
  // « ?type=CYCLE » : ouvrir directement un onglet (lien de la fiche d'une école)
  const [type, setType] = useState(useSearchParams().get("type") || "LOCALITE");
  const [q, setQ] = useState("");
  const [cycle, setCycle] = useState("");
  // Quotas horaires et niveaux : rangés par cycle, sans recherche ni filtre (DG, 11/12/2026)
  const sansFiltre = type === "PROGRAMME" || type === "NIVEAU";
  const valeurs = useApi<Valeur[]>(`/referentiels/valeurs${qs({ type, q: sansFiltre ? "" : q, parent: type === "MATIERE" ? cycle : "" })}`);
  const cycles = useApi<Valeur[]>("/referentiels/valeurs?type=CYCLE");
  // Les niveaux (ordre, nom) servent aussi aux quotas horaires ; les séries, aux niveaux du lycée
  const niveaux = useApi<Valeur[]>(["NIVEAU", "PROGRAMME"].includes(type) ? "/referentiels/valeurs?type=NIVEAU" : null);
  const series = useApi<Valeur[]>(["NIVEAU", "PROGRAMME"].includes(type) ? "/referentiels/valeurs?type=SERIE" : null);
  const [niveauEdite, setNiveauEdite] = useState<Partial<Valeur> | null>(null);
  // Saisie du quota horaire d'un niveau : dans une fenêtre (« Ajouter » ou crayon d'un niveau)
  const [saisieQuota, setSaisieQuota] = useState<{ cycle: string; niveau: string } | null>(null);
  // Échelles : la suivante se choisit parmi les autres
  const echelles = useApi<Valeur[]>("/referentiels/valeurs?type=ECHELLE");
  const [edition, setEdition] = useState<Partial<Valeur> | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  if (!peut.traiter(profil.role) && profil.role !== "DDEPPSA" && !accesDonne(profil)) return <Alerte>Accès réservé à la DGRHAS.</Alerte>;
  // Configuration : l'informatique la consulte seulement (DG, 08/11/2026)
  const dg = peut.modifierConfiguration(profil.role);
  const t = resume.donnees?.types.find((x) => x.code === type);
  const parCycle = type === "MATIERE";
  const rechargerTout = () => {
    // Le tableau officiel (alphabétisation, rescolarisation) lit une autre adresse que la liste
    relireAffiches("/referentiels/quota-horaire");
    valeurs.recharger();
    niveaux.recharger();
    resume.recharger();
  };

  return (
    <div className="space-y-5">
      <EnTete
        titre="Référentiels"
        sousTitre="Les listes où l’on choisit une valeur dans l’application, avec une recherche : localités, matières, postes… (une autre valeur reste toujours possible). Et le référentiel de la carte scolaire : cycles, niveaux, séries, matières et quotas horaires (heures par semaine et coefficient), qui sert au calcul du déficit d’enseignants au collège et au lycée. Les écoles et les inspections sont dans l’Organigramme."
        actions={
          dg && (
            <Bouton
              onClick={async () => {
                if (!(await demander("Reprendre les référentiels de l’ancien système (SGRH) ? Seules les valeurs manquantes sont ajoutées : rien de ce qui existe n’est modifié.", "Reprendre"))) return;
                setErreur(null);
                try {
                  const r = await api.post<{
                    valeurs: number;
                    inspections: { creees: number; completees: number };
                    ecoles: { creees: number; completees: number; renommees: number };
                    centrale: { creees: number; completees: number };
                  }>("/referentiels/import-ancien");
                  setMessage(
                    `${nb.format(r.valeurs)} valeur(s) ajoutée(s) ; organigramme : ${nb.format(r.inspections.creees)} inspection(s), ${nb.format(r.ecoles.creees)} école(s) et ${nb.format(r.centrale.creees)} structure(s) de l’administration centrale ajoutées, ${nb.format(r.ecoles.completees + r.inspections.completees + r.centrale.completees)} complétée(s), ${nb.format(r.ecoles.renommees)} nom(s) d’école corrigé(s).`,
                  );
                  resume.recharger();
                  valeurs.recharger();
                } catch (e) {
                  setErreur((e as Error).message);
                }
              }}
            >
              <Download /> Reprendre l’ancien système
            </Bouton>
          )
        }
      />
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {erreur && <Alerte>{erreur}</Alerte>}

      {resume.donnees && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Chiffre libelle="Écoles dans l’organigramme" valeur={nb.format(resume.donnees.organigramme.ecoles)} detail={<Link href="/administration/organigramme" className="text-marque-700 hover:underline">Voir l’organigramme</Link>} />
          <Chiffre libelle="Inspections" valeur={nb.format(resume.donnees.organigramme.inspections)} />
          <Chiffre libelle="Structures reprises de l’ancien système" valeur={nb.format(resume.donnees.organigramme.anciens)} detail="avec leur code d’origine" />
        </div>
      )}

      <Segments
        valeur={type}
        changer={(v) => {
          setType(v);
          setQ("");
          setCycle("");
        }}
        options={(resume.donnees?.types ?? []).map((x) => ({ valeur: x.code, libelle: `${x.libelle} (${x.n})` }))}
      />

      <Carte
        titre={t?.libelle ?? ""}
        actions={
          // Quotas horaires : « Ajouter » ouvre la fenêtre de saisie, qui demande le cycle puis le niveau
          dg && (
            <Bouton
              variante="principal"
              onClick={() =>
                type === "PROGRAMME"
                  ? setSaisieQuota({ cycle: "", niveau: "" })
                  : type === "NIVEAU"
                    ? setNiveauEdite({ type, actif: true, donnees: {}, parent: null })
                    : setEdition({ type, actif: true, donnees: {}, parent: parCycle ? cycle || null : null })
              }
            >
              <Plus /> Ajouter
            </Bouton>
          )
        }
      >
        {t && <p className="-mt-2 mb-4 text-[12px] text-zinc-500">{t.aide}</p>}
        {!sansFiltre && (
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_16rem]">
            <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" />
            {parCycle && <Liste value={cycle} onChange={(e) => setCycle(e.target.value)} vide="Tous les cycles" options={(cycles.donnees ?? []).map((c) => ({ valeur: c.code, libelle: c.libelle }))} />}
          </div>
        )}
        {!valeurs.donnees ? (
          <Chargement />
        ) : !valeurs.donnees.length && type !== "NIVEAU" && type !== "PROGRAMME" ? (
          <Vide>Aucune valeur.</Vide>
        ) : type === "PROGRAMME" ? (
          <Programmes
            valeurs={valeurs.donnees}
            cycles={cycles.donnees ?? []}
            niveaux={niveaux.donnees ?? []}
            choisir={dg ? (cycleCode, niveau) => setSaisieQuota({ cycle: cycleCode, niveau }) : undefined}
            modifierNiveau={dg ? setNiveauEdite : undefined}
            apres={rechargerTout}
          />
        ) : type === "NIVEAU" ? (
          <ListeNiveaux niveaux={valeurs.donnees} cycles={cycles.donnees ?? []} modifier={dg ? setNiveauEdite : undefined} />
        ) : (
          <ListeValeurs type={type} valeurs={valeurs.donnees} modifier={dg ? setEdition : undefined} />
        )}
      </Carte>
      {edition && (
        <Edition
          v={edition}
          cycles={cycles.donnees ?? []}
          echelles={echelles.donnees ?? []}
          fermer={() => setEdition(null)}
          apres={() => {
            setEdition(null);
            rechargerTout();
          }}
        />
      )}
      {saisieQuota && <QuotaHoraire cycles={cycles.donnees ?? []} depart={saisieQuota} dg={dg} fermer={() => setSaisieQuota(null)} apres={rechargerTout} />}
      {niveauEdite && (
        <EditionNiveau
          v={niveauEdite}
          cycles={cycles.donnees ?? []}
          niveaux={niveaux.donnees ?? []}
          series={series.donnees ?? []}
          fermer={() => setNiveauEdite(null)}
          apres={(message) => {
            setNiveauEdite(null);
            if (message) setMessage(message);
            rechargerTout();
          }}
        />
      )}
      {confirmation}
    </div>
  );
}

function detailDe(type: string, v: Valeur) {
  const d = v.donnees ?? {};
  switch (type) {
    case "LOCALITE":
      return LOCALITES[String(d.typeLocalite)] ?? "";
    case "MATIERE":
      return [d.type, d.groupe && `partie de ${d.groupe}`, d.specialiste ? "enseignant spécialisé" : ""].filter(Boolean).join(" · ");
    case "CATEGORIE_AGENT":
      return d.ageRetraite ? `retraite à ${d.ageRetraite} ans` : "";
    case "ECHELLE":
      return [
        d.nombreEchelons && `${d.nombreEchelons} échelons`,
        d.dureeEchelonMois && `${d.dureeEchelonMois} mois par échelon`,
        // Rien de réglé : 4 échelons hors classe (DG, 29/10/2026)
        Number(d.echelonsHorsClasse ?? 4) > 0 ? `puis ${String(d.libelleHorsClasse || "hors classe").toLowerCase()} HC 1 à HC ${d.echelonsHorsClasse ?? 4}` : "pas de hors classe",
        d.echelleSuivante && `puis échelle ${d.echelleSuivante}`,
      ]
        .filter(Boolean)
        .join(" · ");
    case "CYCLE":
      return [d.description, d.quotaDefaut !== undefined && `quota par défaut ${d.quotaDefaut}`, d.avecSeries === true && "avec séries", d.elevesMax && `${d.elevesMax} élèves au plus par classe`, d.elevesPeu && `peu d’élèves en dessous de ${d.elevesPeu}`].filter(Boolean).join(" · ");
    case "NIVEAU":
    case "TYPE_MATIERE":
    case "SERIE":
      return String(d.description ?? "");
    default:
      return "";
  }
}

function ListeValeurs({ type, valeurs, modifier }: { type: string; valeurs: Valeur[]; modifier?: (v: Valeur) => void }) {
  const { refs } = useSession();
  return (
    <Tableau>
      <thead>
        <tr>
          <th>Libellé</th>
          <th>Code</th>
          <th>Rattachement</th>
          <th>Détail</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {valeurs.map((v) => (
          <tr key={v.id} className={v.actif ? "" : "text-zinc-400"}>
            <td className="font-medium">
              {v.libelle} {!v.actif && <Badge ton="gris">désactivé</Badge>}
            </td>
            <td className="text-[12px] text-zinc-500">{v.code}</td>
            <td className="text-[12px]">{v.departementId ? refs.departements.find((d) => d.id === v.departementId)?.nom : (v.parent ?? "—")}</td>
            <td className="text-[12px] text-zinc-600">{detailDe(type, v)}</td>
            <td className="text-right">
              {modifier && (
                <BoutonIcone libelle="Modifier" onClick={() => modifier(v)}>
                  <PencilLine />
                </BoutonIcone>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </Tableau>
  );
}

/** Programmes : un tableau par cycle, niveaux en lignes, matières en colonnes, « heures (coefficient) ». */
interface Discipline {
  code: string;
  libelle: string;
  /** « Français », « Mathématiques » : la discipline dont elle fait partie. */
  groupe: string | null;
  heures: number | null;
}
interface NiveauQuota {
  code: string;
  libelle: string;
  description: string | null;
  matieres: number;
  heures: number;
  masseHoraire: number | null;
  horaire: string | null;
  disciplines?: Discipline[];
}
interface Quota {
  cycle: string;
  niveau: string | null;
  niveaux: NiveauQuota[];
  matieres: { code: string; libelle: string; groupe: string | null; enseignee: boolean; heures: number | null; coefficient: number | null }[];
}

/** Cycles où un maître tient toute sa classe : le quota horaire n'y change aucun chiffre. */
const POLYVALENTS = ["PRESCOLAIRE", "PRIMAIRE", "ALPHABETISATION", "RESCOLARISATION"];
/**
 * Cycles dont le texte officiel (DGAENF, 21/08/2026) donne une masse horaire pour tout le niveau et
 * la liste de ses disciplines, sans heures par discipline : affichés comme dans le texte (26/12/2026).
 */
const A_MASSE_HORAIRE = ["ALPHABETISATION", "RESCOLARISATION"];

/**
 * Saisie du quota horaire d'un niveau en un seul tableau (09/12/2026) : on choisit le cycle et le
 * niveau, puis on écrit les heures et le coefficient de chaque matière du cycle. Une case vide
 * retire la matière de ce niveau. Plus aucun code à taper.
 */
/**
 * Saisie du quota horaire d'un niveau, dans une fenêtre (DG, 11/12/2026) : ouverte par « Ajouter »
 * (on choisit le cycle, puis le niveau) ou par le crayon d'un niveau de la vue d'ensemble.
 */
function QuotaHoraire({ cycles, depart, dg, fermer, apres }: { cycles: Valeur[]; depart: { cycle: string; niveau: string }; dg: boolean; fermer: () => void; apres: () => void }) {
  const [cycle, setCycle] = useState(depart.cycle);
  const [niveau, setNiveau] = useState(depart.niveau);
  // Seules les cases changées depuis le dernier enregistrement ; les autres montrent la base
  // Durée en minutes (null : matière retirée) et coefficient (« » : aucun), choisis dans des listes (12/12/2026)
  const [saisie, setSaisie] = useState<Record<string, { minutes?: number | null; coefficient?: string; enseignee?: boolean }>>({});
  // Masse horaire et jours de cours de tout le niveau (alphabétisation, rescolarisation) ; absent : inchangé
  const [tout, setTout] = useState<{ minutes?: number | null; horaire?: string }>({});
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const q = useApi<Quota>(cycle ? `/referentiels/quota-horaire${qs({ cycle, niveau })}` : null);
  const d = q.donnees && q.donnees.cycle === cycle && (q.donnees.niveau ?? "") === niveau ? q.donnees : null;
  const parMasse = A_MASSE_HORAIRE.includes(cycle);
  const modifie = Object.keys(saisie).length > 0 || Object.keys(tout).length > 0;
  const minutesDe = (m: Quota["matieres"][number]) => {
    const x = saisie[m.code]?.minutes;
    return x !== undefined ? x : m.heures === null ? null : Math.round(Number(m.heures) * 60);
  };
  const coefDe = (m: Quota["matieres"][number]) => saisie[m.code]?.coefficient ?? (m.coefficient ? String(Math.round(Number(m.coefficient))) : "");
  const enseigneeDe = (m: Quota["matieres"][number]) => saisie[m.code]?.enseignee ?? m.enseignee;
  const total = (d?.matieres ?? []).reduce((t, m) => t + (minutesDe(m) ?? 0), 0) / 60;
  const tropLong = total > MAX_NIVEAU;
  // Coefficients : au collège et au lycée (et partout où il y en a déjà)
  const avecCoef = !POLYVALENTS.includes(cycle) || (d?.matieres ?? []).some((m) => m.coefficient);
  const choisi = d?.niveaux.find((n) => n.code === niveau);
  const masse = tout.minutes !== undefined ? tout.minutes : choisi?.masseHoraire ? Math.round(choisi.masseHoraire * 60) : null;
  const horaire = tout.horaire ?? choisi?.horaire ?? "";
  const changer = (m: string, v: { minutes?: number | null; coefficient?: string; enseignee?: boolean }) => {
    setSaisie({ ...saisie, [m]: { ...saisie[m], ...v } });
    setMessage(null);
  };
  const changerTout = (v: { minutes?: number | null; horaire?: string }) => {
    setTout({ ...tout, ...v });
    setMessage(null);
  };
  const vider = () => {
    setSaisie({});
    setTout({});
  };
  /** Heures choisies : « — » retire la matière ; les minutes déjà choisies sont gardées (sauf à 12 h). */
  const changerHeures = (m: Quota["matieres"][number], v: string) => {
    if (v === "") return changer(m.code, { minutes: null });
    const h = Number(v);
    const mn = h >= MAX_MATIERE ? 0 : (minutesDe(m) ?? 0) % 60;
    // (des heures écrites : la discipline est enseignée)
    changer(m.code, { minutes: h * 60 + mn || null, ...(parMasse ? { enseignee: true } : {}) });
  };
  const changerMinutes = (m: Quota["matieres"][number], v: string) => {
    const h = Math.floor((minutesDe(m) ?? 0) / 60);
    changer(m.code, { minutes: h * 60 + Number(v) || null });
  };
  const quitter = () => {
    if (modifie && !window.confirm("Les heures écrites ne sont pas enregistrées. Fermer quand même ?")) return;
    fermer();
  };
  const enregistrer = async () => {
    setErreur(null);
    setEnvoi(true);
    try {
      const r = await api.put<Quota & { changements: number }>("/referentiels/quota-horaire", {
        cycle,
        niveau,
        ...(tout.minutes !== undefined ? { masseHoraire: masse ? Math.round((masse / 60) * 10000) / 10000 : null } : {}),
        ...(tout.horaire !== undefined ? { horaire } : {}),
        lignes: (d?.matieres ?? []).map((m) => {
          const mn = parMasse && !enseigneeDe(m) ? null : minutesDe(m);
          return {
            matiere: m.code,
            ...(parMasse ? { enseignee: enseigneeDe(m) } : {}),
            heures: mn ? Math.round((mn / 60) * 10000) / 10000 : null,
            coefficient: avecCoef && coefDe(m) ? Number(coefDe(m)) : null,
          };
        }),
      });
      setMessage(r.changements ? `${choisi?.libelle ?? niveau} : ${r.changements} ${parMasse ? "changement(s) enregistré(s)" : "matière(s) enregistrée(s)"}.` : "Rien n’a changé.");
      vider();
      q.recharger();
      apres();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <Modale titre={choisi ? `Quota horaire : ${choisi.libelle}` : "Quota horaire d’un niveau"} ouverte fermer={quitter} large>
      <div className="space-y-3 text-[13px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ libelle="1. Cycle">
            <Liste
              value={cycle}
              onChange={(e) => {
                if (modifie && !window.confirm("Les heures écrites ne sont pas enregistrées. Changer de cycle quand même ?")) return;
                setCycle(e.target.value);
                setNiveau("");
                vider();
                setMessage(null);
              }}
              vide="— Choisir un cycle —"
              options={cycles.map((c) => ({ valeur: c.code, libelle: c.libelle }))}
            />
          </Champ>
          <Champ libelle="2. Niveau">
            <Liste
              value={niveau}
              disabled={!cycle}
              onChange={(e) => {
                if (modifie && !window.confirm("Les heures écrites ne sont pas enregistrées. Changer de niveau quand même ?")) return;
                setNiveau(e.target.value);
                vider();
                setMessage(null);
              }}
              vide="— Choisir un niveau —"
              options={(q.donnees?.cycle === cycle ? q.donnees.niveaux : []).map((n) => ({ valeur: n.code, libelle: `${n.libelle} · ${n.matieres ? `${n.matieres} matière(s), ${heures(n.heures)}` : "rien de saisi"}` }))}
            />
          </Champ>
        </div>
        {POLYVALENTS.includes(cycle) && (
          <p className="rounded bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
            Dans ce cycle, un maître tient toute sa classe : le besoin en enseignants se compte en classes. Le quota horaire y est gardé comme référence, il ne change aucun chiffre.
          </p>
        )}
        {q.donnees?.cycle === cycle && !q.donnees.niveaux.length && <Vide>Aucun niveau dans ce cycle : ajoutez-les d’abord dans l’onglet « Niveaux ».</Vide>}
        {niveau && !d && <Chargement />}
        {niveau && d && !d.matieres.length && <Vide>Aucune matière dans ce cycle : ajoutez-les d’abord dans l’onglet « Matières ».</Vide>}
        {niveau && d && d.matieres.length > 0 && (
          <>
            {parMasse ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Champ libelle="3. Masse horaire du niveau, par semaine">
                    <div className="flex items-center gap-1.5">
                      <Liste
                        aria-label="Heures par semaine de tout le niveau"
                        disabled={!dg}
                        value={masse === null ? "" : String(Math.floor(masse / 60))}
                        onChange={(e) => changerTout({ minutes: e.target.value === "" ? null : Number(e.target.value) * 60 + (Number(e.target.value) >= MAX_NIVEAU ? 0 : (masse ?? 0) % 60) })}
                        vide="—"
                        options={Array.from({ length: MAX_NIVEAU }, (_, i) => ({ valeur: String(i + 1), libelle: String(i + 1) }))}
                      />
                      <span className="text-zinc-400">h</span>
                      <Liste
                        aria-label="Minutes par semaine de tout le niveau"
                        disabled={!dg || masse === null || masse >= MAX_NIVEAU * 60}
                        value={String((masse ?? 0) % 60)}
                        onChange={(e) => changerTout({ minutes: Math.floor((masse ?? 0) / 60) * 60 + Number(e.target.value) })}
                        options={Array.from({ length: 12 }, (_, i) => ({ valeur: String(i * 5), libelle: String(i * 5).padStart(2, "0") }))}
                      />
                      <span className="text-zinc-400">min</span>
                    </div>
                  </Champ>
                  <Champ libelle="4. Jours de cours">
                    <Saisie disabled={!dg} maxLength={120} value={horaire} onChange={(e) => changerTout({ horaire: e.target.value })} placeholder="ex. 4 jours de cours, de 17 heures à 20 heures" />
                  </Champ>
                </div>
                <p className="text-[12px] text-zinc-500">5. Cochez les disciplines enseignées à ce niveau. Leurs heures sont facultatives : le texte officiel ne donne que la masse horaire du niveau.</p>
              </>
            ) : (
              <p className="text-[12px] text-zinc-500">
                Choisissez pour chaque matière les heures et les minutes par semaine{avecCoef ? ", puis le coefficient" : ""}. « — » dans les heures retire la matière de ce niveau. Au plus {MAX_MATIERE} h par matière et {MAX_NIVEAU} h pour tout le niveau.
              </p>
            )}
            <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
            {erreur && <Alerte>{erreur}</Alerte>}
            <Tableau>
              <thead>
                <tr>
                  <th>{parMasse ? "Discipline" : "Matière"}</th>
                  <th className="w-56 text-center">Par semaine{parMasse ? " (facultatif)" : ""}</th>
                  {avecCoef && <th className="w-28 text-center">Coefficient</th>}
                </tr>
              </thead>
              <tbody>
                {d.matieres.map((m) => (
                  <tr key={m.code}>
                    <td>
                      {parMasse ? (
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            className="size-4 accent-marque-600"
                            disabled={!dg}
                            checked={enseigneeDe(m)}
                            onChange={(e) => changer(m.code, { enseignee: e.target.checked, ...(e.target.checked ? {} : { minutes: null }) })}
                          />
                          <span>
                            {m.libelle}
                            {m.groupe && <span className="ml-1.5 text-[11px] text-zinc-400">{m.groupe}</span>}
                          </span>
                        </label>
                      ) : (
                        m.libelle
                      )}
                    </td>
                    <td>
                      {(() => {
                        const mn = minutesDe(m);
                        const h = mn === null ? "" : String(Math.floor(mn / 60));
                        const reste = mn === null ? 0 : mn % 60;
                        return (
                          <div className="flex items-center justify-center gap-1.5">
                            <Liste
                              aria-label={`Heures de ${m.libelle}`}
                              disabled={!dg}
                              value={h}
                              onChange={(e) => changerHeures(m, e.target.value)}
                              vide="—"
                              options={Array.from({ length: MAX_MATIERE + 1 }, (_, i) => ({ valeur: String(i), libelle: String(i) }))}
                            />
                            <span className="text-zinc-400">h</span>
                            <Liste
                              aria-label={`Minutes de ${m.libelle}`}
                              disabled={!dg || h === "" || h === String(MAX_MATIERE)}
                              value={String(reste)}
                              onChange={(e) => changerMinutes(m, e.target.value)}
                              options={Array.from({ length: 12 }, (_, i) => i * 5)
                                .concat(reste % 5 ? [reste] : [])
                                .sort((a, b) => a - b)
                                .map((x) => ({ valeur: String(x), libelle: String(x).padStart(2, "0") }))}
                            />
                            <span className="text-zinc-400">min</span>
                          </div>
                        );
                      })()}
                    </td>
                    {avecCoef && (
                      <td>
                        <Liste
                          aria-label={`Coefficient de ${m.libelle}`}
                          disabled={!dg || minutesDe(m) === null}
                          value={coefDe(m)}
                          onChange={(e) => changer(m.code, { coefficient: e.target.value })}
                          vide="—"
                          options={Array.from({ length: 10 }, (_, i) => ({ valeur: String(i + 1), libelle: String(i + 1) }))}
                        />
                      </td>
                    )}
                  </tr>
                ))}
                <tr>
                  <td className="font-semibold">{parMasse ? "Masse horaire du niveau" : "Total par semaine"}</td>
                  <td className={cx("text-center font-semibold tabular-nums", tropLong && "text-rouge-600")}>{parMasse && masse ? heures(masse / 60) : heures(total)}</td>
                  {avecCoef && <td />}
                </tr>
              </tbody>
            </Tableau>
            {parMasse && masse !== null && total * 60 > masse + 0.5 && (
              <Alerte ton="jaune">
                Les heures écrites par discipline font {heures(total)}, plus que les {heures(masse / 60)} du niveau : vérifiez-les.
              </Alerte>
            )}
            {tropLong && <Alerte>Le niveau dépasse {MAX_NIVEAU} h par semaine : réduisez des matières avant d’enregistrer.</Alerte>}
          </>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Bouton onClick={quitter}>Fermer</Bouton>
          {dg && niveau && d && d.matieres.length > 0 && (
            <Bouton variante="principal" disabled={!modifie || envoi || tropLong} onClick={enregistrer}>
              {envoi ? "Enregistrement…" : `Enregistrer ${choisi?.libelle ?? niveau}`}
            </Bouton>
          )}
        </div>
      </div>
    </Modale>
  );
}

/** Rang d'un niveau : son année d'études (6e avant 5e…), puis sa série, puis son nom. */
const rangNiveau = (a: Valeur, b: Valeur) =>
  (anneeDe(a) ?? 99) - (anneeDe(b) ?? 99) ||
  String(a.donnees.serie ?? "").localeCompare(String(b.donnees.serie ?? "")) ||
  a.ordre - b.ordre ||
  a.libelle.localeCompare(b.libelle, "fr");
/** Année d'études d'un niveau ; 0 est une vraie valeur (CPP, classe pré-primaire : DG, 12/12/2026). */
const anneeDe = (v: Partial<Valeur>): number | null => {
  const a = v.donnees?.annee;
  return a == null || a === "" || !Number.isFinite(Number(a)) ? null : Number(a);
};
/** « Niveau 0 », « 1re année », « 2e année »… */
const annee = (n: number) => (n === 0 ? "Niveau 0 (avant la 1re année)" : n === 1 ? "1re année" : `${n}e année`);
/** Heures par semaine en heures et minutes (12/12/2026, le primaire compte en minutes) : « 1 h 20 », « 40 min », « 5 h ». */
const heures = (x: unknown) => {
  const t = Math.round(Number(x ?? 0) * 60);
  const h = Math.floor(t / 60);
  const mn = t % 60;
  return h && mn ? `${h} h ${String(mn).padStart(2, "0")}` : h ? `${h} h` : `${mn} min`;
};
/**
 * Quotas horaires en consultation (DG, 11/12/2026) : on choisit un cycle, seul ce cycle s'affiche
 * (ses niveaux en lignes, ses matières en colonnes) ; on choisit un niveau, seul son détail
 * s'affiche (matière, heures par semaine, coefficient). La saisie se fait dans une fenêtre.
 */
function Programmes({
  valeurs,
  cycles,
  niveaux,
  choisir,
  modifierNiveau,
  apres,
}: {
  valeurs: Valeur[];
  cycles: Valeur[];
  niveaux: Valeur[];
  choisir?: (cycle: string, niveau: string) => void;
  modifierNiveau?: (v: Valeur) => void;
  apres?: () => void;
}) {
  // Cycle montré au départ : le premier qui a des heures saisies matière par matière
  const defaut = cycles.find((c) => valeurs.some((v) => v.parent === c.code && v.donnees.heures))?.code ?? cycles[0]?.code ?? "";
  const [choixCycle, setChoixCycle] = useState("");
  // Niveau ouvert en fenêtre (la page garde le tableau du cycle)
  const [niveau, setNiveau] = useState("");
  const cycle = choixCycle || defaut;
  const liste = valeurs.filter((v) => (v.parent ?? "") === cycle);
  const duCycle = niveaux.filter((n) => n.parent === cycle).sort(rangNiveau);
  const codes = [...new Set(liste.map((v) => String(v.donnees.niveau)))];
  // Les niveaux connus dans leur ordre, puis ceux qui ne sont plus dans la liste des niveaux
  const ordonnes = [...duCycle.filter((n) => codes.includes(n.code)), ...codes.filter((c) => !duCycle.some((n) => n.code === c)).map((c) => ({ code: c, libelle: c }) as Valeur)];
  const matieres = [...new Set(liste.map((v) => v.libelle.split(" · ")[1] ?? String(v.donnees.matiere)))];
  const cellule = (n: string, m: string) => liste.find((v) => String(v.donnees.niveau) === n && (v.libelle.split(" · ")[1] ?? "") === m);
  const choisiNiveau = [...duCycle, ...ordonnes].find((n) => n.code === niveau);
  // Une case du tableau ouverte pour être saisie (DG, 12/12/2026)
  const [caseOuverte, setCaseOuverte] = useState<{ niveau: Valeur; matiere: string } | null>(null);
  const codeMatiere = new Map(liste.map((v) => [v.libelle.split(" · ")[1] ?? "", String(v.donnees.matiere)]));
  const avecCoefficient = liste.some((v) => v.donnees.coefficient);
  const lignesNiveau = liste.filter((v) => String(v.donnees.niveau) === niveau);
  // Alphabétisation, rescolarisation : le tableau du texte officiel (niveau, disciplines, masse horaire)
  const parMasse = A_MASSE_HORAIRE.includes(cycle);
  const masses = useApi<Quota>(parMasse ? `/referentiels/quota-horaire${qs({ cycle })}` : null);
  const quotaDe = (code: string) => (masses.donnees?.cycle === cycle ? masses.donnees.niveaux.find((n) => n.code === code) : undefined);
  const crayon = (n: Valeur) =>
    choisir && (
      <BoutonIcone libelle={`Saisir les heures de « ${n.libelle} »`} onClick={() => choisir(cycle, n.code)}>
        <PencilLine />
      </BoutonIcone>
    );
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Cycle">
          <Liste
            value={cycle}
            onChange={(e) => {
              setChoixCycle(e.target.value);
            }}
            options={cycles.map((c) => ({ valeur: c.code, libelle: c.libelle }))}
          />
        </Champ>
        <Champ libelle="Niveau">
          <Liste
            value=""
            onChange={(e) => setNiveau(e.target.value)}
            vide="Tous les niveaux du cycle"
            options={duCycle.map((n) => ({ valeur: n.code, libelle: `${n.libelle}${codes.includes(n.code) ? "" : " · rien de saisi"}` }))}
          />
        </Champ>
      </div>

      {niveau && (
        <Modale titre={`Quota horaire : ${choisiNiveau?.libelle ?? niveau}`} ouverte fermer={() => setNiveau("")}>
          <div className="space-y-3 text-[13px]">
            <p className="text-zinc-500">
              {cycles.find((c) => c.code === cycle)?.libelle ?? cycle} : {parMasse ? "disciplines et masse horaire du niveau." : "heures par semaine et coefficient de chaque matière."}
            </p>
            {parMasse && quotaDe(niveau)?.disciplines?.length ? (
              <div className="space-y-3 rounded-xl bg-zinc-50 p-4 leading-relaxed">
                <p>
                  <Disciplines liste={quotaDe(niveau)?.disciplines ?? []} />
                </p>
                <p>
                  <MasseHoraire niveau={quotaDe(niveau)!} />
                </p>
              </div>
            ) : !lignesNiveau.length ? (
              <Vide>Rien de saisi pour ce niveau.{choisir ? " « Saisir les heures » ouvre la saisie." : ""}</Vide>
            ) : (
              <Tableau>
                <thead>
                  <tr>
                    <th>Matière</th>
                    <th className="w-40 text-center">Heures par semaine</th>
                    <th className="w-28 text-center">Coefficient</th>
                  </tr>
                </thead>
                <tbody>
                  {lignesNiveau.map((v) => (
                    <tr key={v.id}>
                      <td>{v.libelle.split(" · ")[1] ?? String(v.donnees.matiere)}</td>
                      <td className="text-center tabular-nums">{heures(v.donnees.heures)}</td>
                      <td className="text-center tabular-nums">{v.donnees.coefficient ? String(v.donnees.coefficient) : "—"}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold">Total par semaine</td>
                    <td className="text-center font-semibold tabular-nums">{heures(lignesNiveau.reduce((s, v) => s + Number(v.donnees.heures ?? 0), 0))}</td>
                    <td />
                  </tr>
                </tbody>
              </Tableau>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Bouton onClick={() => setNiveau("")}>Fermer</Bouton>
              {choisir && choisiNiveau && (
                <Bouton
                  variante="principal"
                  onClick={() => {
                    setNiveau("");
                    choisir(cycle, choisiNiveau.code);
                  }}
                >
                  <PencilLine className="h-4 w-4" /> Saisir les heures
                </Bouton>
              )}
            </div>
          </div>
        </Modale>
      )}
      {parMasse && duCycle.length ? (
        <Tableau>
          <thead>
            <tr>
              <th>Niveau</th>
              <th>Disciplines</th>
              <th className="w-44">Masse horaire</th>
            </tr>
          </thead>
          <tbody>
            {duCycle.map((n) => {
              const x = quotaDe(n.code);
              return (
                <tr key={n.code} className="align-top">
                  <td className="whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => setNiveau(n.code)} title="Ouvrir le détail de ce niveau dans une fenêtre" className="rounded px-1 text-left font-medium text-marque-700 hover:bg-marque-50 hover:underline">
                        {n.libelle}
                      </button>
                      {crayon(n)}
                      {modifierNiveau && (
                        <BoutonIcone libelle={`Renommer ou supprimer le niveau « ${n.libelle} »`} onClick={() => modifierNiveau(n)}>
                          <Settings2 />
                        </BoutonIcone>
                      )}
                    </span>
                    {n.donnees.description ? <span className="block max-w-52 px-1 text-[12px] whitespace-normal text-zinc-500">{String(n.donnees.description)}</span> : null}
                  </td>
                  <td className="min-w-60 leading-relaxed">{x ? x.disciplines?.length ? <Disciplines liste={x.disciplines} /> : <span className="text-zinc-400">Rien de saisi</span> : <span className="text-zinc-300">…</span>}</td>
                  <td>{x && <MasseHoraire niveau={x} />}</td>
                </tr>
              );
            })}
          </tbody>
        </Tableau>
      ) : !ordonnes.length ? (
        <Vide>Rien de saisi pour ce cycle.{choisir ? " Le bouton « Ajouter » ouvre la saisie d’un niveau." : ""}</Vide>
      ) : (
        // Tout le cycle : niveaux en lignes, matières en colonnes. La colonne des niveaux reste
        // en place quand on fait défiler les matières ; matières en gras, séparées par un trait ;
        // la ligne sous la souris se colore ; un trait sous l'en-tête marque où il s'arrête (DG, 12/12/2026)
        <Tableau>
          <thead>
            <tr>
              <th className="sticky left-0 z-10 border-r border-b-2 border-r-zinc-200! border-b-zinc-300 bg-white">Niveau</th>
              {matieres.map((m) => (
                <th key={m} className="border-b-2 border-l border-b-zinc-300 border-l-zinc-200! text-center text-[12px]! font-bold! tracking-normal! text-zinc-800! normal-case!">
                  {m}
                </th>
              ))}
              <th className="border-b-2 border-l border-b-zinc-300 border-l-zinc-200! text-center">Total / semaine</th>
            </tr>
          </thead>
          <tbody>
            {ordonnes.map((n) => {
              const total = liste.filter((v) => String(v.donnees.niveau) === n.code).reduce((s, v) => s + Number(v.donnees.heures ?? 0), 0);
              return (
                <tr key={n.code} className="group hover:bg-marque-50!">
                  <td className="sticky left-0 z-10 border-r border-r-zinc-200! bg-white whitespace-nowrap transition-colors duration-200 group-hover:bg-marque-50">
                    <span className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => setNiveau(n.code)} title="Ouvrir le détail de ce niveau dans une fenêtre" className="rounded px-1 text-left font-medium text-marque-700 hover:bg-marque-50 hover:underline">
                        {n.libelle}
                      </button>
                      {anneeDe(n) !== null && <span className="text-[11px] text-zinc-400">niveau {anneeDe(n)}</span>}
                      {crayon(n)}
                      {modifierNiveau && n.id && (
                        <BoutonIcone libelle={`Renommer ou supprimer le niveau « ${n.libelle} »`} onClick={() => modifierNiveau(n)}>
                          <Settings2 />
                        </BoutonIcone>
                      )}
                    </span>
                  </td>
                  {matieres.map((m) => {
                    const c = cellule(n.code, m);
                    return (
                      <td key={m} className="border-l border-l-zinc-200! text-center text-[12px] whitespace-nowrap tabular-nums">
                        {(() => {
                          const contenu = c ? (
                            <>
                              {heures(c.donnees.heures)} {c.donnees.coefficient ? <span className="text-zinc-400">(c{String(c.donnees.coefficient)})</span> : null}
                            </>
                          ) : (
                            <span className="text-zinc-300">—</span>
                          );
                          return choisir ? (
                            <button
                              type="button"
                              title={`${n.libelle} · ${m} : cliquer pour saisir les heures`}
                              onClick={() => setCaseOuverte({ niveau: n, matiere: m })}
                              className="rounded-lg px-2 py-1 hover:bg-marque-50 hover:ring-1 hover:ring-marque-200"
                            >
                              {contenu}
                            </button>
                          ) : (
                            contenu
                          );
                        })()}
                      </td>
                    );
                  })}
                  <td className="border-l border-l-zinc-200! text-center font-medium tabular-nums">{heures(total)}</td>
                </tr>
              );
            })}
          </tbody>
        </Tableau>
      )}
      {parMasse ? (
        <p className="text-[11px] text-zinc-400">
          Texte officiel : cadre indicatif de la DGAENF du 21 août 2026. Il donne la masse horaire de tout le niveau, sans heures par discipline.
          {choisir ? " Le crayon modifie la masse horaire, les jours de cours et les disciplines ; la roue renomme ou supprime le niveau." : ""}
        </p>
      ) : (
        <p className="text-[11px] text-zinc-400">
          Heures par semaine et coefficient (« c ») de chaque matière. Cliquez sur un niveau pour ouvrir son détail dans une fenêtre
          {choisir ? " ; cliquez sur une case pour saisir ses heures ; le crayon ouvre tout le niveau, la roue renomme ou supprime le niveau" : ""}.
        </p>
      )}
      {caseOuverte && (
        <CaseQuota
          cycle={cycle}
          niveau={caseOuverte.niveau}
          matiere={{ code: codeMatiere.get(caseOuverte.matiere) ?? "", libelle: caseOuverte.matiere }}
          actuelle={cellule(caseOuverte.niveau.code, caseOuverte.matiere)}
          totalNiveau={liste.filter((v) => String(v.donnees.niveau) === caseOuverte.niveau.code).reduce((t, v) => t + Number(v.donnees.heures ?? 0), 0)}
          avecCoefficient={avecCoefficient}
          fermer={() => setCaseOuverte(null)}
          apres={() => {
            setCaseOuverte(null);
            apres?.();
          }}
        />
      )}
    </div>
  );
}

/** Les disciplines d'un niveau, écrites comme dans le texte : « Français (Lecture, Écriture…), Éducation civique… ». */
function Disciplines({ liste }: { liste: Discipline[] }) {
  const blocs: { nom: string; membres: Discipline[]; groupe: boolean }[] = [];
  for (const d of liste) {
    // Les parties d'une même discipline se suivent, à la place de la première
    const deja = d.groupe ? blocs.find((b) => b.groupe && b.nom === d.groupe) : undefined;
    if (deja) deja.membres.push(d);
    else blocs.push({ nom: d.groupe ?? d.libelle, membres: [d], groupe: !!d.groupe });
  }
  const nom = (d: Discipline) => `${d.libelle}${d.heures ? ` ${heures(d.heures)}` : ""}`;
  return (
    <>
      {blocs.map((b, i) => (
        <Fragment key={b.nom}>
          {i > 0 && ", "}
          <strong className="font-semibold">{b.groupe ? b.nom : nom(b.membres[0])}</strong>
          {b.groupe && ` (${b.membres.map(nom).join(", ")})`}
        </Fragment>
      ))}
    </>
  );
}

/** « 16 h par semaine », puis les jours de cours. */
function MasseHoraire({ niveau }: { niveau: NiveauQuota }) {
  if (!niveau.heures) return <span className="text-zinc-300">—</span>;
  return (
    <>
      <strong className="font-semibold whitespace-nowrap tabular-nums">{heures(niveau.heures)} par semaine</strong>
      {niveau.horaire && <span className="block text-[12px] text-zinc-500">{niveau.horaire}</span>}
    </>
  );
}

/** Règles d'une case du quota horaire (12/12/2026) : le serveur vérifie les mêmes. */
const MAX_MATIERE = 12; // heures par semaine pour une matière
const MAX_NIVEAU = 40; // heures par semaine pour tout un niveau
const REPERE_NIVEAU = 30; // semaine scolaire du programme (récréation comprise)

/**
 * Saisie d'une case du tableau des quotas horaires (DG, 12/12/2026) : la durée par semaine en heures
 * (avec minutes) ou en minutes seulement, et le coefficient au collège et au lycée. Les règles
 * empêchent une valeur absurde ; le total du niveau après le changement est montré.
 */
function CaseQuota({
  cycle,
  niveau,
  matiere,
  actuelle,
  totalNiveau,
  avecCoefficient,
  fermer,
  apres,
}: {
  cycle: string;
  niveau: Valeur;
  matiere: { code: string; libelle: string };
  actuelle: Valeur | undefined;
  totalNiveau: number;
  avecCoefficient: boolean;
  fermer: () => void;
  apres: () => void;
}) {
  const minutesActuelles = actuelle ? Math.round(Number(actuelle.donnees.heures ?? 0) * 60) : 0;
  const [unite, setUnite] = useState<"HEURES" | "MINUTES">(minutesActuelles && minutesActuelles < 60 ? "MINUTES" : "HEURES");
  const [h, setH] = useState(minutesActuelles ? String(Math.floor(minutesActuelles / 60)) : "");
  const [mn, setMn] = useState(minutesActuelles ? String(minutesActuelles % 60) : "0");
  const [seules, setSeules] = useState(minutesActuelles ? String(minutesActuelles) : "");
  const [coef, setCoef] = useState(actuelle?.donnees.coefficient ? String(actuelle.donnees.coefficient) : "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const entier = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : NaN);
  const minutes = unite === "HEURES" ? (h.trim() === "" ? NaN : entier(h) * 60 + (entier(mn) || 0)) : entier(seules);
  const nouveauTotal = totalNiveau - minutesActuelles / 60 + (Number.isFinite(minutes) ? minutes / 60 : 0);
  const probleme =
    unite === "HEURES" && h.trim() !== "" && !Number.isFinite(entier(h))
      ? "Les heures s’écrivent en chiffres entiers (pour une demi-heure : 0 h et 30 min)."
      : unite === "MINUTES" && seules.trim() !== "" && !Number.isFinite(entier(seules))
        ? "Les minutes s’écrivent en chiffres entiers."
        : !Number.isFinite(minutes)
          ? null
          : minutes <= 0
            ? "Au moins 1 minute par semaine. Pour retirer la matière de ce niveau, utilisez « Retirer »."
            : minutes > MAX_MATIERE * 60
              ? `Une matière ne dépasse pas ${MAX_MATIERE} h par semaine.`
              : nouveauTotal > MAX_NIVEAU
                ? `Le niveau passerait à ${heures(nouveauTotal)} par semaine : pas plus de ${MAX_NIVEAU} h.`
                : avecCoefficient && coef.trim() !== "" && !(entier(coef) >= 1 && entier(coef) <= 10)
                  ? "Le coefficient est un nombre entier de 1 à 10 (ou vide)."
                  : null;
  const pret = Number.isFinite(minutes) && minutes > 0 && !probleme;

  const envoyer = async (heuresParSemaine: number | null) => {
    setErreur(null);
    setEnvoi(true);
    try {
      await api.put("/referentiels/quota-horaire", {
        cycle,
        niveau: niveau.code,
        lignes: [{ matiere: matiere.code, heures: heuresParSemaine, coefficient: avecCoefficient && coef.trim() ? entier(coef) : null }],
      });
      apres();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Modale titre={`${niveau.libelle} · ${matiere.libelle}`} ouverte fermer={fermer}>
      <div className="space-y-4 text-[13px]">
        <p className="text-zinc-500">
          Heures de « {matiere.libelle} » par semaine en {niveau.libelle}.{" "}
          {actuelle ? <>Actuellement : <strong className="text-encre">{heures(actuelle.donnees.heures)}</strong>.</> : "Rien de saisi pour l’instant."}
        </p>
        <Champ libelle="Compter en">
          <Segments
            valeur={unite}
            changer={(u) => {
              // La durée déjà écrite passe d'un cadran à l'autre
              if (Number.isFinite(minutes) && minutes > 0) {
                setH(String(Math.floor(minutes / 60)));
                setMn(String(minutes % 60));
                setSeules(String(minutes));
              }
              setUnite(u);
            }}
            options={[
              { valeur: "HEURES" as const, libelle: "Heures et minutes" },
              { valeur: "MINUTES" as const, libelle: "Minutes seulement" },
            ]}
          />
        </Champ>
        {unite === "HEURES" ? (
          <div className="flex items-end gap-3">
            <Champ libelle="Heures">
              <Saisie autoFocus inputMode="numeric" value={h} onChange={(e) => setH(e.target.value)} placeholder="0" className="w-24 text-center tabular-nums" />
            </Champ>
            <Champ libelle="Minutes">
              <Liste value={mn} onChange={(e) => setMn(e.target.value)} options={Array.from({ length: 12 }, (_, i) => ({ valeur: String(i * 5), libelle: String(i * 5).padStart(2, "0") })).concat(Number(mn) % 5 ? [{ valeur: mn, libelle: mn.padStart(2, "0") }] : [])} />
            </Champ>
          </div>
        ) : (
          <Champ libelle="Minutes par semaine">
            <Saisie autoFocus inputMode="numeric" value={seules} onChange={(e) => setSeules(e.target.value)} placeholder="ex. 40" className="w-32 text-center tabular-nums" />
          </Champ>
        )}
        {avecCoefficient && (
          <Champ libelle="Coefficient">
            <Liste value={coef} onChange={(e) => setCoef(e.target.value)} vide="—" options={Array.from({ length: 10 }, (_, i) => ({ valeur: String(i + 1), libelle: String(i + 1) }))} />
          </Champ>
        )}
        {Number.isFinite(minutes) && minutes > 0 && (
          <p className={cx("rounded-lg px-3 py-2 text-[12px]", nouveauTotal > REPERE_NIVEAU ? "bg-or-100 text-or-700" : "bg-zinc-50 text-zinc-600")}>
            {matiere.libelle} : <strong>{heures(minutes / 60)}</strong> par semaine. Total de {niveau.libelle} : {heures(totalNiveau)} → <strong>{heures(nouveauTotal)}</strong>
            {nouveauTotal > REPERE_NIVEAU ? ` : plus que les ${REPERE_NIVEAU} h de la semaine du programme, vérifiez.` : "."}
          </p>
        )}
        {probleme && <Alerte>{probleme}</Alerte>}
        {erreur && <Alerte>{erreur}</Alerte>}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {actuelle && (
            <Bouton className="mr-auto" variante="danger" disabled={envoi} onClick={() => envoyer(null)}>
              Retirer de ce niveau
            </Bouton>
          )}
          <Bouton onClick={fermer}>Annuler</Bouton>
          <Bouton variante="principal" disabled={!pret || envoi} onClick={() => envoyer(Math.round((minutes / 60) * 10000) / 10000)}>
            {envoi ? "Enregistrement…" : "Enregistrer"}
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}

/** Noms usuels des années d'études : proposés comme nom du niveau. */
const NOMS_ANNEES: Record<string, string[]> = {
  COLLEGE: ["Sixième", "Cinquième", "Quatrième", "Troisième"],
  LYCEE: ["Seconde", "Première", "Terminale"],
  PRIMAIRE: ["CPU", "CE1", "CE2", "CM1", "CM2"],
};
/** Classe d'avant la 1re année, au niveau 0 (DG, 12/12/2026) : le CPP accueille avant le primaire les enfants sans maternelle. */
const NOM_NIVEAU_ZERO: Record<string, string> = { PRIMAIRE: "CPP (classe pré-primaire)" };
/** Nombre d'années d'études d'un cycle (sa numérotation, sinon ses noms usuels, sinon 6). */
const anneesDuCycle = (c: Valeur | undefined) => {
  const min = Number(c?.donnees.niveauMin);
  const max = Number(c?.donnees.niveauMax);
  if (min > 0 && max >= min) return max - min + 1;
  return NOMS_ANNEES[c?.code ?? ""]?.length ?? 6;
};

/**
 * Niveaux par cycle, dans l'ordre des années d'études (DG, 11/12/2026). Chaque ligne s'ouvre pour
 * être renommée ou supprimée. Les doublons (deux niveaux pour une même année et une même série) et
 * les niveaux sans année sont signalés en tête du cycle.
 */
function ListeNiveaux({ niveaux, cycles, modifier }: { niveaux: Valeur[]; cycles: Valeur[]; modifier?: (v: Partial<Valeur>) => void }) {
  return (
    <div className="space-y-6">
      <p className="rounded-xl bg-zinc-50 px-3 py-2 text-[12px] text-zinc-600 ring-1 ring-zinc-200">
        Un niveau est une <strong>année d’études</strong> de son cycle : au collège, la 6e est la 1re année, la 5e la 2e, la 4e la 3e et la 3e la 4e ; au lycée, la seconde est la 1re année, la première la
        2e, la terminale la 3e, et chaque année se décline par <strong>série</strong> (Seconde C, Terminale A4…). Au primaire, le CPU est la 1re année ; le CPP, classe
        pré-primaire pour les enfants qui n’ont pas fait la maternelle, est au <strong>niveau 0</strong>. Un seul niveau par année d’études (et par série) : « 5e » et « Cinquième » ne font qu’un.
        {modifier && " Cliquez sur un niveau pour le renommer, le désactiver ou le supprimer."}
      </p>
      {cycles.map((c) => {
        const liste = niveaux.filter((n) => n.parent === c.code).sort(rangNiveau);
        if (!liste.length && !modifier) return null;
        const actifs = liste.filter((n) => n.actif);
        const cle = (n: Valeur) => `${n.donnees.annee}|${n.donnees.serie ?? ""}`;
        const doublons = actifs.filter((n) => anneeDe(n) !== null && actifs.some((x) => x.id !== n.id && cle(x) === cle(n)));
        const sansAnnee = actifs.filter((n) => anneeDe(n) === null);
        const sansSerie = c.donnees.avecSeries === true ? actifs.filter((n) => anneeDe(n) !== null && !n.donnees.serie) : [];
        return (
          <div key={c.code}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold">{c.libelle}</span>
              <span className="text-[12px] text-zinc-500">
                {liste.length} niveau(x){c.donnees.avecSeries === true ? " · avec séries" : ""}
              </span>
              {modifier && (
                <button type="button" className="ml-auto text-[12px] font-medium text-marque-700 hover:underline" onClick={() => modifier({ type: "NIVEAU", actif: true, donnees: {}, parent: c.code })}>
                  + Ajouter un niveau ({c.libelle.toLowerCase()})
                </button>
              )}
            </div>
            {(doublons.length > 0 || sansAnnee.length > 0 || sansSerie.length > 0) && (
              <div className="mb-2 space-y-1 rounded-lg bg-or-50 px-3 py-2 text-[12px] text-or-800 ring-1 ring-or-200">
                {doublons.length > 0 && (
                  <div>
                    <strong>En double :</strong> {doublons.map((n) => `« ${n.libelle} » (${n.code})`).join(", ")}. Gardez-en un par année{c.donnees.avecSeries === true ? " et par série" : ""} : ouvrez
                    l’autre et supprimez-le, ses classes passeront au niveau gardé.
                  </div>
                )}
                {sansAnnee.length > 0 && (
                  <div>
                    <strong>Année d’études à préciser :</strong> {sansAnnee.map((n) => `« ${n.libelle} »`).join(", ")}.
                  </div>
                )}
                {sansSerie.length > 0 && (
                  <div>
                    <strong>Série à préciser :</strong> {sansSerie.map((n) => `« ${n.libelle} »`).join(", ")}.
                  </div>
                )}
              </div>
            )}
            {!liste.length ? (
              <p className="text-[12px] text-zinc-400">Aucun niveau dans ce cycle.</p>
            ) : (
              <Tableau>
                <thead>
                  <tr>
                    <th className="w-32">Année d’études</th>
                    <th>Niveau</th>
                    {c.donnees.avecSeries === true && <th className="w-20">Série</th>}
                    <th>Description</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {liste.map((n) => (
                    <tr
                      key={n.id}
                      onClick={modifier ? () => modifier(n) : undefined}
                      className={cx(!n.actif && "text-zinc-400", modifier && "cursor-pointer hover:bg-marque-50/60", doublons.includes(n) && "bg-or-50/60")}
                    >
                      <td className="text-[12px] text-zinc-600">{anneeDe(n) !== null ? annee(anneeDe(n)!) : <span className="text-or-700">à préciser</span>}</td>
                      <td className="font-medium">
                        {n.libelle} <span className="text-[11px] font-normal text-zinc-400">{n.code}</span> {!n.actif && <Badge ton="gris">désactivé</Badge>}
                      </td>
                      {c.donnees.avecSeries === true && <td className="text-[12px]">{String(n.donnees.serie ?? "—")}</td>}
                      <td className="text-[12px] text-zinc-600">{String(n.donnees.description ?? "")}</td>
                      <td className="text-right">{modifier && <PencilLine className="ml-auto size-4 text-zinc-400" />}</td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Fenêtre d'un niveau (DG, 11/12/2026) : son cycle, son année d'études et, au lycée, sa série ; le
 * nom est proposé d'après eux (« Terminale A4 »). Supprimer : les classes des écoles qui portent ce
 * niveau passent au niveau choisi pour le remplacer, avec ses heures au quota horaire.
 */
function EditionNiveau({
  v,
  cycles,
  niveaux,
  series,
  fermer,
  apres,
}: {
  v: Partial<Valeur>;
  cycles: Valeur[];
  niveaux: Valeur[];
  series: Valeur[];
  fermer: () => void;
  apres: (message?: string) => void;
}) {
  const [cycle, setCycle] = useState(v.parent ?? "");
  const [an, setAn] = useState(anneeDe(v) !== null ? String(anneeDe(v)) : "");
  const [serie, setSerie] = useState(String(v.donnees?.serie ?? ""));
  const [libelle, setLibelle] = useState(v.libelle ?? "");
  // Le nom suit l'année et la série tant qu'on ne l'a pas écrit soi-même
  const [libelleEcrit, setLibelleEcrit] = useState(!!v.id);
  const [description, setDescription] = useState(String(v.donnees?.description ?? ""));
  const [actif, setActif] = useState(v.actif ?? true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [remplacant, setRemplacant] = useState("");
  const usage = useApi<{ classes: number; ecoles: number; matieres: number }>(v.id && suppression ? `/referentiels/niveaux/${v.id}/usage` : null);
  const c = cycles.find((x) => x.code === cycle);
  const avecSeries = c?.donnees.avecSeries === true;
  const noms = NOMS_ANNEES[cycle] ?? [];
  const nbAnnees = Math.max(anneesDuCycle(c), ...niveaux.filter((n) => n.parent === cycle).map((n) => anneeDe(n) ?? 0));
  const propose = (a: string, s: string, cy = cycle) => {
    const nom = a === "0" ? NOM_NIVEAU_ZERO[cy] : (NOMS_ANNEES[cy] ?? [])[Number(a) - 1];
    return nom ? `${nom}${s ? ` ${s}` : ""}` : "";
  };
  const changer = (a: string, s: string, cy = cycle) => {
    if (!libelleEcrit) setLibelle(propose(a, s, cy));
  };
  // Ce qui occupe déjà cette année (et cette série) : dit avant d'enregistrer
  const occupe = an ? niveaux.find((n) => n.id !== v.id && n.actif && n.parent === cycle && anneeDe(n) === Number(an) && String(n.donnees.serie ?? "") === (avecSeries ? serie : "")) : undefined;
  const autres = niveaux.filter((n) => n.id !== v.id && n.parent === v.parent && n.actif).sort(rangNiveau);

  async function enregistrer() {
    setErreur(null);
    setEnvoi(true);
    try {
      const corps = {
        type: "NIVEAU",
        code: v.code || undefined,
        libelle,
        parent: cycle || null,
        donnees: { ...(v.donnees ?? {}), annee: an === "" ? null : Number(an), serie: avecSeries ? serie || null : null, description: description.trim() },
        actif,
        ordre: v.ordre ?? 0,
      };
      if (v.id) await api.put(`/referentiels/valeurs/${v.id}`, corps);
      else await api.post("/referentiels/valeurs", corps);
      apres(`Niveau « ${libelle} » enregistré.`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  async function supprimer() {
    setErreur(null);
    setEnvoi(true);
    try {
      const r = await api.delete<{ remplacePar: string | null; classes: number; heuresReportees: number; heuresRetirees: number }>(
        `/referentiels/valeurs/${v.id}${remplacant ? `?remplacerPar=${remplacant}` : ""}`,
      );
      apres(
        [
          `Niveau « ${v.libelle} » supprimé.`,
          r.classes ? `${r.classes} classe(s) passée(s) en « ${r.remplacePar} ».` : "",
          r.heuresReportees ? `${r.heuresReportees} matière(s) du quota horaire reportée(s) sur « ${r.remplacePar} ».` : "",
          r.heuresRetirees ? `${r.heuresRetirees} matière(s) du quota horaire retirée(s).` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Modale titre={v.id ? `Niveau « ${v.libelle} »` : "Nouveau niveau"} ouverte fermer={fermer}>
      {suppression && v.id ? (
        <div className="space-y-3">
          {erreur && <Alerte>{erreur}</Alerte>}
          {!usage.donnees ? (
            <Chargement />
          ) : (
            <>
              <p className="text-[13px]">
                {usage.donnees.classes
                  ? `${usage.donnees.classes} classe(s) de ${usage.donnees.ecoles} école(s) portent le niveau « ${v.libelle} ». Choisissez le niveau qui le remplace : ces classes y passeront.`
                  : `Aucune classe d’école ne porte le niveau « ${v.libelle} ».`}
                {usage.donnees.matieres
                  ? ` Ses heures au quota horaire (${usage.donnees.matieres} matière(s)) passent au niveau choisi quand il n’en a pas encore ; sinon elles sont retirées.`
                  : ""}
              </p>
              <Champ libelle={usage.donnees.classes ? "Remplacé par *" : "Remplacé par (facultatif)"} aide="Un autre niveau du même cycle, par exemple celui qui s’écrit autrement pour la même année.">
                <Liste
                  value={remplacant}
                  onChange={(e) => setRemplacant(e.target.value)}
                  vide={usage.donnees.classes ? "— Choisir le niveau —" : "Aucun : supprimer seulement"}
                  options={autres.map((n) => ({ valeur: n.id, libelle: `${n.libelle} (${n.code})${anneeDe(n) !== null ? ` · ${annee(anneeDe(n)!)}` : ""}` }))}
                />
              </Champ>
              <p className="text-[12px] text-zinc-500">La suppression est notée au journal, avec ce qui a été reporté.</p>
            </>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Bouton onClick={() => setSuppression(false)}>Retour</Bouton>
            <Bouton variante="danger" disabled={envoi || !usage.donnees || (!!usage.donnees.classes && !remplacant)} onClick={supprimer}>
              <Trash2 /> {envoi ? "Suppression…" : "Supprimer le niveau"}
            </Bouton>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {erreur && <Alerte>{erreur}</Alerte>}
          <Champ libelle="Cycle *">
            <Liste
              value={cycle}
              disabled={!!v.id}
              onChange={(e) => {
                setCycle(e.target.value);
                setSerie("");
                changer(an, "", e.target.value);
              }}
              vide="— Choisir le cycle —"
              options={cycles.map((x) => ({ valeur: x.code, libelle: x.libelle }))}
            />
          </Champ>
          <div className={avecSeries ? "grid gap-3 sm:grid-cols-2" : ""}>
            <Champ libelle="Année d’études dans le cycle *" aide={cycle === "COLLEGE" ? "Au collège : 6e = 1re année, 5e = 2e, 4e = 3e, 3e = 4e." : cycle === "LYCEE" ? "Au lycée : seconde = 1re année, première = 2e, terminale = 3e." : "Elle range les niveaux dans l’ordre et évite les doublons."}>
              <Liste
                value={an}
                disabled={!cycle}
                onChange={(e) => {
                  setAn(e.target.value);
                  changer(e.target.value, serie);
                }}
                vide="— Choisir l’année —"
                options={[
                  // Niveau 0 : classe d'avant la 1re année (au primaire, le CPP)
                  { valeur: "0", libelle: NOM_NIVEAU_ZERO[cycle] ? `Niveau 0 : ${NOM_NIVEAU_ZERO[cycle]}` : annee(0) },
                  ...Array.from({ length: nbAnnees }, (_, i) => ({ valeur: String(i + 1), libelle: `${annee(i + 1)}${noms[i] ? ` (${noms[i]})` : ""}` })),
                ]}
              />
            </Champ>
            {avecSeries && (
              <Champ libelle="Série" aide="Les séries se gèrent dans l’onglet « Séries ».">
                <Liste
                  value={serie}
                  onChange={(e) => {
                    setSerie(e.target.value);
                    changer(an, e.target.value);
                  }}
                  vide="— Sans série —"
                  options={series.filter((s) => s.actif || s.code === serie).map((s) => ({ valeur: s.code, libelle: `${s.libelle}${s.donnees.description ? ` — ${String(s.donnees.description)}` : ""}` }))}
                />
              </Champ>
            )}
          </div>
          {occupe && (
            <p className="rounded-lg bg-or-50 px-3 py-2 text-[12px] text-or-800 ring-1 ring-or-200">
              Cette année{avecSeries && serie ? ` en série ${serie}` : ""} est déjà le niveau « {occupe.libelle} » ({occupe.code}). Un seul niveau par année : ouvrez plutôt « {occupe.libelle} »
              pour le renommer.
            </p>
          )}
          <Champ libelle="Nom du niveau *" aide={libelleEcrit ? undefined : "Proposé d’après l’année et la série ; vous pouvez l’écrire autrement."}>
            <Saisie
              value={libelle}
              onChange={(e) => {
                setLibelle(e.target.value);
                setLibelleEcrit(true);
              }}
              placeholder={propose(an, serie) || "Ex. Sixième"}
            />
          </Champ>
          <Champ libelle="Description">
            <Saisie value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex. Première année du collège" />
          </Champ>
          {v.code && <p className="text-[12px] text-zinc-500">Code : {v.code} (il ne change pas : les classes des écoles le portent).</p>}
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="size-4 accent-marque-600" checked={actif} onChange={(e) => setActif(e.target.checked)} />
            Actif (proposé dans les écoles et le quota horaire)
          </label>
          <div className="mt-5 flex justify-end gap-2">
            {v.id && (
              <Bouton className="mr-auto" variante="danger" onClick={() => setSuppression(true)}>
                <Trash2 /> Supprimer…
              </Bouton>
            )}
            <Bouton onClick={fermer}>Annuler</Bouton>
            <Bouton variante="principal" disabled={envoi || !cycle || !an || !libelle.trim() || !!occupe} onClick={enregistrer}>
              {envoi ? "Enregistrement…" : "Enregistrer"}
            </Bouton>
          </div>
        </div>
      )}
    </Modale>
  );
}

function Edition({ v, cycles, echelles, fermer, apres }: { v: Partial<Valeur>; cycles: Valeur[]; echelles: Valeur[]; fermer: () => void; apres: () => void }) {
  const { refs } = useSession();
  const [f, setF] = useState({
    libelle: v.libelle ?? "",
    code: v.code ?? "",
    parent: v.parent ?? "",
    departementId: v.departementId ? String(v.departementId) : "",
    actif: v.actif ?? true,
    ordre: String(v.ordre ?? 0),
    donnees: { ...(v.donnees ?? {}) } as Record<string, unknown>,
  });
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  const type = v.type!;
  const d = (k: string) => String(f.donnees[k] ?? "");
  const setD = (k: string, val: unknown) => setF({ ...f, donnees: { ...f.donnees, [k]: val } });
  const parCycle = ["NIVEAU", "MATIERE", "PROGRAMME"].includes(type);
  const parDepartement = ["LOCALITE", "VILLE"].includes(type);
  return (
    <Modale titre={v.id ? `Modifier « ${v.libelle} »` : "Nouvelle valeur"} ouverte fermer={fermer}>
      <div className="space-y-3">
        {erreur && <Alerte>{erreur}</Alerte>}
        <Champ libelle="Libellé *">
          <Saisie autoFocus value={f.libelle} onChange={(e) => setF({ ...f, libelle: e.target.value })} placeholder={type === "PROGRAMME" ? "Ex. Sixième · Anglais" : ""} />
        </Champ>
        <Champ libelle="Code" aide={v.id ? "Le code ne change pas." : "Laissé vide : tiré du libellé."}>
          <Saisie value={f.code} disabled={!!v.id} onChange={(e) => setF({ ...f, code: e.target.value })} />
        </Champ>
        {parCycle && (
          <Champ libelle="Cycle">
            <Liste value={f.parent} onChange={(e) => setF({ ...f, parent: e.target.value })} vide="—" options={cycles.map((c) => ({ valeur: c.code, libelle: c.libelle }))} />
          </Champ>
        )}
        {parDepartement && (
          <Champ libelle="Département">
            <Liste
              value={f.departementId}
              onChange={(e) => {
                const dep = refs.departements.find((x) => String(x.id) === e.target.value);
                setF({ ...f, departementId: e.target.value, parent: dep?.code ?? "" });
              }}
              vide="—"
              options={refs.departements.map((x) => ({ valeur: x.id, libelle: x.nom }))}
            />
          </Champ>
        )}
        {type === "LOCALITE" && (
          <Champ libelle="Type de localité">
            <Liste value={d("typeLocalite")} onChange={(e) => setD("typeLocalite", e.target.value)} vide="—" options={Object.entries(LOCALITES).map(([k, l]) => ({ valeur: k, libelle: l }))} />
          </Champ>
        )}
        {type === "PROGRAMME" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ libelle="Code du niveau">
              <Saisie value={d("niveau")} onChange={(e) => setD("niveau", e.target.value)} placeholder="6EME" />
            </Champ>
            <Champ libelle="Code de la matière">
              <Saisie value={d("matiere")} onChange={(e) => setD("matiere", e.target.value)} placeholder="ANG_COL" />
            </Champ>
            <Champ libelle="Heures par semaine">
              <Saisie inputMode="decimal" value={d("heures")} onChange={(e) => setD("heures", Number(e.target.value.replace(",", ".")) || 0)} />
            </Champ>
            <Champ libelle="Coefficient">
              <Saisie inputMode="numeric" value={d("coefficient")} onChange={(e) => setD("coefficient", Number(e.target.value) || 0)} />
            </Champ>
          </div>
        )}
        {type === "MATIERE" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ libelle="Type de matière">
              <SaisieReferentiel liste="TYPE_MATIERE" valeur={d("type")} changer={(x) => setD("type", x)} placeholder="Scientifique" />
            </Champ>
            <Champ libelle="Fait partie de (facultatif)" aide="Ex. « Français » pour la lecture et la grammaire : elles s’écrivent alors ensemble dans les quotas horaires.">
              <Saisie value={d("groupe")} onChange={(e) => setD("groupe", e.target.value || null)} placeholder="Ex. Français" />
            </Champ>
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" className="size-4 accent-marque-600" checked={f.donnees.specialiste === true} onChange={(e) => setD("specialiste", e.target.checked)} />
              Enseignant spécialisé exigé
            </label>
          </div>
        )}
        {(type === "SERIE" || type === "CYCLE") && (
          <Champ libelle="Description">
            <Saisie value={d("description")} onChange={(e) => setD("description", e.target.value)} placeholder={type === "SERIE" ? "Ex. Scientifique, dominante mathématiques" : ""} />
          </Champ>
        )}
        {type === "CYCLE" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ libelle="Élèves au plus par classe" aide="Au-delà, la page de l’école dit « pléthore ». Vide : pas de limite.">
              <Saisie inputMode="numeric" value={d("elevesMax")} onChange={(e) => setD("elevesMax", Number(e.target.value) || null)} placeholder="Ex. 50" />
            </Champ>
            <Champ libelle="Peu d’élèves en dessous de" aide="Vide : la page de l’école ne le dit pas.">
              <Saisie inputMode="numeric" value={d("elevesPeu")} onChange={(e) => setD("elevesPeu", Number(e.target.value) || null)} placeholder="Ex. 25" />
            </Champ>
          </div>
        )}
        {type === "CYCLE" && (
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="size-4 accent-marque-600" checked={f.donnees.avecSeries === true} onChange={(e) => setD("avecSeries", e.target.checked)} />
            Ce cycle a des séries (comme le lycée : Seconde C, Terminale A4…)
          </label>
        )}
        {type === "CATEGORIE_AGENT" && (
          <Champ libelle="Âge de la retraite">
            <Saisie inputMode="numeric" value={d("ageRetraite")} onChange={(e) => setD("ageRetraite", Number(e.target.value) || null)} />
          </Champ>
        )}
        {type === "ECHELLE" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ libelle="Nombre d’échelons">
              <Saisie inputMode="numeric" value={d("nombreEchelons")} onChange={(e) => setD("nombreEchelons", Number(e.target.value) || null)} />
            </Champ>
            <Champ libelle="Durée d’un échelon (mois)" aide="Vide : le délai général des promotions (configuration du personnel).">
              <Saisie inputMode="numeric" value={d("dureeEchelonMois")} onChange={(e) => setD("dureeEchelonMois", Number(e.target.value) || null)} />
            </Champ>
            <Champ libelle="Échelons hors classe" aide="Après le dernier échelon (16), l’agent passe hors classe : HC 1, HC 2… Vide : 4 ; 0 : pas de hors classe.">
              <Saisie
                inputMode="numeric"
                value={d("echelonsHorsClasse")}
                placeholder="4"
                onChange={(e) => setD("echelonsHorsClasse", e.target.value.trim() === "" ? null : Number(e.target.value.replace(/\D/g, "")) || 0)}
              />
            </Champ>
            <Champ libelle="Nom du hors classe" aide="Le nom affiché (« Hors classe », « Hors catégorie »…) ; dans la fiche on écrit « HC 1 », « HC 2 »…">
              <Saisie value={d("libelleHorsClasse")} placeholder="Hors classe" onChange={(e) => setD("libelleHorsClasse", e.target.value || null)} />
            </Champ>
            <Champ libelle="Après le dernier échelon hors classe" aide="L’agent passe au 1er échelon de l’échelle choisie ; « aucune » : le dernier échelon hors classe est le dernier." className="sm:col-span-2">
              <Liste
                value={d("echelleSuivante")}
                onChange={(e) => setD("echelleSuivante", e.target.value || null)}
                vide="Aucune : pas de promotion d’échelon après le dernier"
                options={echelles.filter((x) => x.code !== f.code).map((x) => ({ valeur: x.code, libelle: `Passage à : ${x.libelle}` }))}
              />
            </Champ>
          </div>
        )}
        <Champ libelle="Ordre d’affichage">
          <Saisie inputMode="numeric" value={f.ordre} onChange={(e) => setF({ ...f, ordre: e.target.value.replace(/[^\d-]/g, "") })} />
        </Champ>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" className="size-4 accent-marque-600" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} />
          Active (proposée dans les listes)
        </label>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        {/* Supprimer (DG, 09/12/2026) : refusé par le serveur quand autre chose en dépend */}
        {v.id && (
          <Bouton
            className="mr-auto"
            variante="danger"
            onClick={async () => {
              if (!(await demander(`Supprimer « ${v.libelle} » ? Les fiches gardent ce qui y est écrit ; la valeur ne sera plus proposée dans les listes. Ce qui en dépend encore empêche la suppression.`, "Supprimer"))) return;
              setErreur(null);
              try {
                await api.delete(`/referentiels/valeurs/${v.id}`);
                apres();
              } catch (e) {
                setErreur((e as Error).message);
              }
            }}
          >
            <Trash2 /> Supprimer
          </Bouton>
        )}
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton
          variante="principal"
          disabled={!f.libelle.trim()}
          onClick={async () => {
            setErreur(null);
            const corps = {
              type,
              code: f.code || undefined,
              libelle: f.libelle,
              parent: f.parent || null,
              departementId: f.departementId ? Number(f.departementId) : null,
              donnees: f.donnees,
              actif: f.actif,
              ordre: Number(f.ordre) || 0,
            };
            try {
              if (v.id) await api.put(`/referentiels/valeurs/${v.id}`, corps);
              else await api.post("/referentiels/valeurs", corps);
              apres();
            } catch (e) {
              setErreur((e as Error).message);
            }
          }}
        >
          Enregistrer
        </Bouton>
      </div>
      {confirmation}
    </Modale>
  );
}
