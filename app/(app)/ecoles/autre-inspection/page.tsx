"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, Champ, EnTete, Liste, Modale, Saisie, Segments, useConfirmation } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne, niveauPage } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

/*
 * Écoles rattachées à l'inspection d'un autre cycle (DG, 14/12/2026 : des CEG sous « IEPA
 * Madingo-Kayes ») : un CEG dépend d'une ICEG, un lycée d'une ILZ, une école préscolaire d'une IP,
 * une école primaire ou d'alphabétisation d'une IEPA. Par département et par cycle, le DG choisit
 * l'inspection du bon cycle (ou la crée si elle manque) et rattache les écoles cochées ; les fiches
 * de leurs agents prennent la nouvelle inspection.
 */

interface Groupe {
  departementId: number | null;
  departement: string | null;
  ddeppsaId: number | null;
  cycle: string;
  cycleLibelle: string;
  prefixe: string | null;
  inspections: { id: number; sigle: string; departement: string | null; memeDepartement: boolean; ecoles: number }[];
  ecoles: { id: number; nom: string; localite: string | null; inspection: string; agents: number; proposee: number | null }[];
}

const nf = new Intl.NumberFormat("fr-FR");
const CYCLES_FILTRE = [
  { valeur: "", libelle: "Tous" },
  { valeur: "PRESCOLAIRE", libelle: "Préscolaire" },
  { valeur: "COLLEGE", libelle: "Collège" },
  { valeur: "LYCEE", libelle: "Lycée" },
  { valeur: "PRIMAIRE", libelle: "Primaire, alpha." },
];
// Cycle de l'inspection qui gère une école de ce cycle
const cycleInspection = (c: string) => (c === "ALPHABETISATION" ? "PRIMAIRE" : c);

export default function Page() {
  const { profil } = useSession();
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;
  // Rattacher et créer : le DG, l'administrateur, ou un compte à qui la rubrique est ouverte en « Modifier »
  const agir = profil.role === "DG" || profil.role === "ADMIN" || niveauPage("/ecoles/autre-inspection", profil) === "MODIFICATION";
  return <EcolesAutreInspection dg={agir} />;
}

function EcolesAutreInspection({ dg }: { dg: boolean }) {
  const liste = useApi<Groupe[]>("/structures/ecoles/autre-inspection");
  const [dep, setDep] = useState("");
  const [cycle, setCycle] = useState("");
  const [choix, setChoix] = useState<Record<string, number>>({});
  const [coches, setCoches] = useState<Record<string, number[]>>({});
  const [envoi, setEnvoi] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [creer, setCreer] = useState<Groupe | null>(null);
  const [confirmation, demander] = useConfirmation();

  if (liste.erreur) return <Alerte>{liste.erreur}</Alerte>;
  const groupes = liste.donnees;
  if (!groupes) return <Chargement />;

  const cle = (g: Groupe) => `${g.departementId ?? ""}|${g.cycle}`;
  // Inspection proposée au groupe : celle que proposent le plus d'écoles
  const proposee = (g: Groupe) => {
    const n = new Map<number, number>();
    for (const e of g.ecoles) if (e.proposee) n.set(e.proposee, (n.get(e.proposee) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  const inspectionDe = (g: Groupe) => choix[cle(g)] ?? proposee(g);
  // Cochées d'office : les écoles pour qui l'inspection choisie est la proposée
  const cocheesDe = (g: Groupe) => coches[cle(g)] ?? g.ecoles.filter((e) => e.proposee !== null && e.proposee === inspectionDe(g)).map((e) => e.id);

  const total = groupes.reduce((n, g) => n + g.ecoles.length, 0);
  const parCycle = (c: string) => groupes.filter((g) => cycleInspection(g.cycle) === c).reduce((n, g) => n + g.ecoles.length, 0);
  const sansInspection = groupes.filter((g) => !g.inspections.some((i) => i.memeDepartement));
  const departements = [...new Set(groupes.map((g) => g.departement ?? "Sans département"))].sort((a, b) => a.localeCompare(b, "fr"));
  const visibles = groupes.filter((g) => (!dep || (g.departement ?? "Sans département") === dep) && (!cycle || cycleInspection(g.cycle) === cycle));

  async function rattacher(g: Groupe) {
    const inspectionId = inspectionDe(g);
    const insp = g.inspections.find((i) => i.id === inspectionId);
    const ids = cocheesDe(g);
    if (!insp || !ids.length) return;
    setMessage(null);
    const agents = g.ecoles.filter((e) => ids.includes(e.id)).reduce((n, e) => n + e.agents, 0);
    if (!(await demander(`Rattacher ${ids.length} école(s) à ${insp.sigle} ? Les fiches de leurs ${agents} agent(s) prendront cette inspection.`, "Oui, rattacher"))) return;
    setEnvoi(cle(g));
    try {
      const r = await api.post<{ ecoles: number; fiches: number; inspection: string }>("/structures/ecoles/rattacher", { ids, inspectionId });
      setMessage({ ton: "vert", texte: `${r.ecoles} école(s) rattachée(s) à ${r.inspection} ; ${r.fiches} fiche(s) d’agent mise(s) à jour.` });
      setCoches((c) => {
        const x = { ...c };
        delete x[cle(g)];
        return x;
      });
      liste.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setEnvoi(null);
    }
  }

  return (
    <div className="space-y-4">
      {confirmation}
      <EnTete
        titre="Écoles sous l’inspection d’un autre cycle"
        sousTitre={
          <>
            Un CEG dépend d’une <strong>ICEG</strong>, un lycée d’une <strong>ILZ</strong>, une école préscolaire d’une <strong>IP</strong> ; l’<strong>IEPA</strong> gère le
            primaire et l’alphabétisation. Choisissez l’inspection, gardez les écoles cochées, puis <strong>Rattacher</strong>. Les fiches de leurs agents suivent.
          </>
        }
      />
      {message && <Alerte ton={message.ton}>{message.texte}</Alerte>}
      {!dg && total > 0 && (
        <Alerte ton="jaune">
          Votre compte voit la liste sans pouvoir la corriger : rattacher les écoles et créer les inspections sont réservés au DG (ou à un compte à qui il ouvre cette
          rubrique en « Modifier », dans Administration › Droits).
        </Alerte>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { t: "À rattacher", n: total, c: "" },
          { t: "Préscolaire (→ IP)", n: parCycle("PRESCOLAIRE"), c: "PRESCOLAIRE" },
          { t: "Collège (→ ICEG)", n: parCycle("COLLEGE"), c: "COLLEGE" },
          { t: "Lycée (→ ILZ)", n: parCycle("LYCEE"), c: "LYCEE" },
        ].map((x) => (
          <button
            key={x.t}
            type="button"
            onClick={() => setCycle(x.c)}
            className={`rounded-2xl bg-white p-4 text-left shadow-doux ring-1 transition-colors hover:ring-marque-300 ${cycle === x.c ? "ring-marque-500" : "ring-transparent"}`}
          >
            <div className="text-[12px] text-zinc-500">{x.t}</div>
            <div className="text-[24px] font-semibold text-encre">{nf.format(x.n)}</div>
          </button>
        ))}
      </div>

      {sansInspection.length > 0 && (
        <Alerte ton="jaune">
          {sansInspection.length} cas sans inspection du bon cycle dans le département ({sansInspection.map((g) => `${g.departement ?? "?"} : ${g.prefixe ?? "?"}`).join(", ")}).{" "}
          {dg ? "Créez-la avec « Créer l’inspection » dans le cadre du département." : "Le DG doit d’abord la créer."}
        </Alerte>
      )}

      {total === 0 ? (
        <Carte>
          <p className="text-[13px] text-zinc-500">Toutes les écoles sont sous une inspection de leur cycle.</p>
        </Carte>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Liste className="w-56" aria-label="Département" value={dep} onChange={(e) => setDep(e.target.value)} vide="Tous les départements" options={departements.map((d) => ({ valeur: d, libelle: d }))} />
          <Segments valeur={cycle} options={CYCLES_FILTRE} changer={setCycle} />
        </div>
      )}

      {visibles.map((g) => {
        const k = cle(g);
        const inspectionId = inspectionDe(g);
        const cochees = cocheesDe(g);
        const basculer = (id: number) => setCoches((c) => ({ ...c, [k]: cochees.includes(id) ? cochees.filter((x) => x !== id) : [...cochees, id] }));
        const manque = !g.inspections.some((i) => i.memeDepartement);
        return (
          <Carte key={k}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[14px]">
                <strong>{g.departement ?? "Sans département"}</strong> — {g.cycleLibelle} : {g.ecoles.length} école(s) à mettre sous une {g.prefixe ?? "inspection de leur cycle"}
              </div>
              {dg && (
                <div className="flex flex-wrap items-center gap-2">
                  {manque && g.ddeppsaId && (
                    <Bouton onClick={() => setCreer(g)}>
                      <Plus /> Créer l’{g.prefixe ?? "inspection"}
                    </Bouton>
                  )}
                  {g.inspections.length > 0 && (
                    <>
                      <Liste
                        className="w-72"
                        aria-label={`Inspection pour les écoles ${g.cycleLibelle} de ${g.departement ?? ""}`}
                        value={inspectionId ?? ""}
                        onChange={(e) => {
                          const id = Number(e.target.value);
                          setChoix((c) => ({ ...c, [k]: id }));
                          setCoches((c) => ({ ...c, [k]: g.ecoles.filter((x) => x.proposee === id || x.proposee === null).map((x) => x.id) }));
                        }}
                        vide={`Choisir l’${g.prefixe ?? "inspection"}…`}
                        options={g.inspections.map((i) => ({
                          valeur: i.id,
                          libelle: `${i.sigle}${i.memeDepartement ? "" : ` (${i.departement ?? "?"})`} · ${i.ecoles} école(s)`,
                        }))}
                      />
                      <Bouton variante="principal" chargement={envoi === k} disabled={envoi !== null || !inspectionId || !cochees.length} onClick={() => rattacher(g)}>
                        Rattacher {cochees.length} école(s)
                      </Bouton>
                    </>
                  )}
                </div>
              )}
            </div>
            {manque && (
              <p className="mb-2 text-[12px] text-or-700">
                Aucune {g.prefixe ?? "inspection de ce cycle"} en {g.departement ?? "?"}
                {g.cycle === "LYCEE" && g.inspections.length > 0 ? " : choisissez une ILZ d’un autre département de la zone, ou créez-la." : g.ddeppsaId ? " : créez-la d’abord." : " (et pas de DDEPPSA pour l’y ranger)."}
              </p>
            )}
            <table className="w-full text-[12px]">
              <tbody>
                {g.ecoles.map((e) => (
                  <tr key={e.id} className="border-t border-zinc-100 transition-colors hover:bg-marque-50">
                    {dg && g.inspections.length > 0 && (
                      <td className="w-8 py-1.5 pl-1">
                        <input type="checkbox" aria-label={`Rattacher ${e.nom}`} checked={cochees.includes(e.id)} onChange={() => basculer(e.id)} />
                      </td>
                    )}
                    <td className="py-1.5">
                      <Link href={`/ecoles/${e.id}`} className="font-medium text-marque-700 hover:underline">
                        {e.nom}
                      </Link>
                      {e.localite && <span className="text-zinc-400"> · {e.localite}</span>}
                    </td>
                    <td className="py-1.5 text-rouge-600">sous {e.inspection}</td>
                    <td className="py-1.5 text-zinc-500">{e.agents} agent(s)</td>
                    <td className="py-1.5 pr-1 text-zinc-500">{e.proposee ? `proposée : ${g.inspections.find((i) => i.id === e.proposee)?.sigle ?? "?"}` : g.inspections.length ? "à choisir" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Carte>
        );
      })}

      {creer && (
        <CreerInspection
          g={creer}
          fermer={() => setCreer(null)}
          apres={(t) => {
            setCreer(null);
            setMessage({ ton: "vert", texte: t });
            liste.recharger();
          }}
        />
      )}
    </div>
  );
}

/** Crée l'inspection qui manque, sous la DDEPPSA du département ; son préfixe se met tout seul. */
function CreerInspection({ g, fermer, apres }: { g: Groupe; fermer: () => void; apres: (t: string) => void }) {
  const [nom, setNom] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function enregistrer() {
    setEnvoi(true);
    setErreur(null);
    try {
      const s = await api.post<{ sigle: string }>("/structures", {
        type: "INSPECTION",
        nom: nom.trim(),
        cycle: cycleInspection(g.cycle),
        departementId: g.departementId,
        parentId: g.ddeppsaId,
      });
      apres(`${s.sigle} est créée sous la DDEPPSA ${g.departement ?? ""} : choisissez-la pour rattacher les écoles.`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }
  return (
    <Modale titre={`Créer l’${g.prefixe ?? "inspection"} — ${g.departement ?? ""}`} ouverte fermer={fermer}>
      <div className="space-y-3">
        <p className="text-[13px] text-zinc-600">
          Elle sera rangée sous la DDEPPSA {g.departement}. Écrivez seulement son nom (souvent la ville ou le district) : le préfixe <strong>{g.prefixe}</strong> se met tout seul.
        </p>
        <Champ libelle="Nom de l’inspection">
          <Saisie autoFocus value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. : Madingo-Kayes" />
        </Champ>
        {erreur && <Alerte>{erreur}</Alerte>}
        <div className="flex justify-end gap-2">
          <Bouton variante="discret" onClick={fermer}>
            Annuler
          </Bouton>
          <Bouton variante="principal" chargement={envoi} disabled={!nom.trim()} onClick={enregistrer}>
            Créer
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}
