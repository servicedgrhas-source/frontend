"use client";

import { MapPin, Plus, Save, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Aide, Alerte, Annonce, Bouton, BoutonIcone, Carte, Champ, Chargement, Modale, Progression, Saisie, Segments, useConfirmation } from "@/components/ui";
import { api, useApi } from "@/lib/api";

interface Planification {
  perimetre: string;
  quotaRecu: { enveloppe: number | null; placesCatI: number | null; placesCatII: number | null; placesCatIII: number | null } | null;
  departements: { id: number; nom: string }[];
  cycles: { cycle: string; libelle: string; categorie: string | null; diplome: string | null; indice: number | null; coutAnnuel: number }[];
  /** Diplômes des règles, rangés par cycle, avec le coût annuel d'une place (13/12/2026). */
  diplomes: { code: string; libelle: string; cycle: string; indice: number | null; coutAnnuel: number }[];
  lignes: {
    id: number;
    nom: string;
    actif: boolean;
    commission: boolean;
    origines: { id: number; libelle: string }[];
    /** Places données par diplôme (sinon par cycle). */
    parDiplome: boolean;
    places: Record<string, number>;
    utilisees: Record<string, number>;
    totalUtilisees: number;
    /** Places et dossiers saisis par département (null : non précisé) ; seulement ceux qui en ont. */
    departements: {
      departementId: number | null;
      places: Record<string, number>;
      utilisees: Record<string, number>;
      /** Par diplôme : places et dossiers saisis. */
      diplomes: Record<string, { places: number; utilisees: number }>;
    }[];
    total: number;
    incidence: number;
  }[];
  originesSansBeneficiaire: { id: number; libelle: string }[];
  fichesSansBeneficiaire: { total: number; parOrigine: { origine: string; n: number }[] };
  fichesSansCycle: number;
  totaux: { places: number; parCycle: Record<string, number>; incidence: number; reste: number | null };
}

const nf = new Intl.NumberFormat("fr-FR");
const francs = (n: number) => `${nf.format(Math.round(n))} F`;

/**
 * Places par bénéficiaire : le quota reçu de la FP (il ne change pas), puis les places que le DG
 * donne à chaque bénéficiaire, par département et par cycle (fenêtre « Places par département »). Le contrôle porte sur la consommation.
 */
export function PlanificationQuota({ quota }: { quota?: string } = {}) {
  // Dans une campagne : son quota seul, sans choix d'année
  const perimetres = useApi<string[]>(quota ? null : "/pilotage/perimetres");
  const [choix, setChoix] = useState<string | null>(null);
  const annees = (perimetres.donnees ?? []).filter((p) => p !== "AUTRES");
  const perimetre = quota ?? choix ?? annees[0] ?? String(new Date().getFullYear());
  const plan = useApi<Planification>(`/pilotage/planification/${perimetre}`);
  // Bénéficiaire dont on saisit les places par département (fenêtre)
  const [ouvert, setOuvert] = useState<number | null>(null);
  // Fenêtre « Ajouter un bénéficiaire » : son nom, et les origines qui compteront pour lui
  const [ajout, setAjout] = useState(false);
  const [nouveau, setNouveau] = useState("");
  const [originesChoisies, setOriginesChoisies] = useState<number[]>([]);
  const [enAjout, setEnAjout] = useState(false);
  const [erreurAjout, setErreurAjout] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [confirmation, demander] = useConfirmation();
  const d = plan.donnees;
  const incidence = d?.totaux.incidence ?? 0;
  const enveloppe = d?.quotaRecu?.enveloppe ?? null;
  const depasse = enveloppe ? incidence > enveloppe : false;

  function ouvrirAjout() {
    setNouveau("");
    setOriginesChoisies([]);
    setErreurAjout(null);
    setAjout(true);
  }

  async function ajouter() {
    setEnAjout(true);
    setErreurAjout(null);
    try {
      const b = await api.post<{ id: number; nom: string }>("/pilotage/beneficiaires", { nom: nouveau });
      for (const o of originesChoisies) await api.put(`/pilotage/origines/${o}/beneficiaire`, { beneficiaireId: b.id });
      setAjout(false);
      setMessage({ ton: "vert", texte: `« ${b.nom} » est ajouté. Donnez-lui maintenant ses places, département par département.` });
      plan.recharger();
      // Étape suivante : ses places (la fenêtre s'ouvre quand la ligne est relue)
      setOuvert(b.id);
    } catch (e) {
      setErreurAjout((e as Error).message);
    } finally {
      setEnAjout(false);
    }
  }

  async function rattacher(origineId: number, beneficiaireId: number | null) {
    try {
      await api.put(`/pilotage/origines/${origineId}/beneficiaire`, { beneficiaireId });
      plan.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    }
  }

  const ligneOuverte = d?.lignes.find((l) => l.id === ouvert) ?? null;

  return (
    <div className="space-y-5">
      {confirmation}
      {!quota && (
      <Segments
        valeur={perimetre}
        changer={(p) => {
          setChoix(p);
          setOuvert(null);
        }}
        options={(annees.length ? annees : [perimetre]).map((p) => ({ valeur: p, libelle: `Quota ${p}` }))}
      />
      )}
      <Annonce ton={message?.ton} fermer={() => setMessage(null)}>
        {message?.texte}
      </Annonce>
      {plan.erreur && <Alerte>{plan.erreur}</Alerte>}
      {!d ? (
        <Chargement />
      ) : (
        <>
          <Carte
            titre={
              <span className="flex items-center gap-1.5">
                1. Quota reçu de la Fonction Publique
                <Aide>Tel que la FP l’a envoyé : il ne change pas. Il se saisit dans l’onglet « Enveloppe et incidences ».</Aide>
              </span>
            }
          >
            {!d.quotaRecu ? (
              <Alerte ton="jaune">Aucune enveloppe saisie pour le quota {perimetre} : saisissez-la dans l’onglet « Enveloppe et incidences ».</Alerte>
            ) : (
              <div className="grid gap-3 text-center md:grid-cols-4">
                {[
                  ["Enveloppe annuelle", d.quotaRecu.enveloppe ? francs(d.quotaRecu.enveloppe) : "—"],
                  ["Places catégorie I", d.quotaRecu.placesCatI ?? "—"],
                  ["Places catégorie II", d.quotaRecu.placesCatII ?? "—"],
                  ["Places catégorie III", d.quotaRecu.placesCatIII ?? "—"],
                ].map(([l, v]) => (
                  <div key={l as string} className="rounded-2xl bg-zinc-50 py-3">
                    <div className="text-lg font-semibold tabular-nums">{typeof v === "number" ? nf.format(v) : v}</div>
                    <div className="text-[11px] text-zinc-500">{l}</div>
                  </div>
                ))}
              </div>
            )}
          </Carte>

          <Carte
            titre={
              <span className="flex items-center gap-1.5">
                2. Places de chaque bénéficiaire
                <Aide>
                  Le DG donne des places à chaque bénéficiaire (ministre, syndicats, commission, directions…), département par département et cycle par cycle. Ce
                  qui compte est la <strong>consommation</strong> : on peut prendre 2 licences au lieu de 3 BAC, tant que l’enveloppe tient. Le coût d’une place est
                  celui du diplôme le plus recruté dans le cycle.
                </Aide>
              </span>
            }
          >
            <p className="mb-3 text-[13px] leading-relaxed text-zinc-600">
              Cliquez sur <strong>« Places par département »</strong> pour donner à un bénéficiaire ses places : combien à Brazzaville au primaire, combien dans la
              Cuvette au préscolaire… Dans cette fenêtre, vous choisissez de répartir <strong>par cycle</strong> ou <strong>par diplôme</strong> (chaque diplôme compte dans son
              cycle). Le tableau ci-dessous fait les totaux par cycle. Sous chaque nombre : les <strong>dossiers déjà saisis</strong> qui comptent pour ce
              bénéficiaire (en rouge s’ils dépassent).
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-[13px]">
                <thead>
                  <tr className="text-left text-[11px] text-zinc-500">
                    <th className="py-2 pr-2">Bénéficiaire</th>
                    {d.cycles.map((c) => (
                      <th key={c.cycle} className="px-1 py-2 text-center">
                        <div className="font-semibold text-zinc-700">{c.libelle}</div>
                        <div>
                          {c.categorie ?? "?"} · {c.coutAnnuel ? `${francs(c.coutAnnuel)}/an` : "indice ?"}
                        </div>
                      </th>
                    ))}
                    <th className="px-2 py-2 text-right">Places prévues / utilisées</th>
                    <th className="px-2 py-2 text-right">Consommation</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.lignes.map((l) => (
                    <tr key={l.id} className="border-t border-zinc-100">
                      <td className="max-w-72 py-2 pr-2 align-top">
                        <div className="flex items-center gap-1.5 font-medium">
                          {l.nom}
                          {l.parDiplome && <span className="rounded-lg bg-marque-50 px-1.5 py-0.5 text-[11px] font-normal text-marque-700">par diplôme</span>}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                            {l.origines.map((o) => (
                              <span key={o.id} className="inline-flex items-center gap-0.5 rounded-lg bg-zinc-100 py-0.5 pr-0.5 pl-2 text-[11px]">
                                {o.libelle}
                                <button type="button" title="Détacher cette origine" className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-rouge-600" onClick={() => rattacher(o.id, null)}>
                                  <X className="size-3" />
                                </button>
                              </span>
                            ))}
                            {d.originesSansBeneficiaire.length > 0 && (
                              <select
                                className="rounded-lg bg-white px-1.5 py-0.5 text-[11px] text-marque-700 ring-1 ring-zinc-200"
                                value=""
                                onChange={(e) => e.target.value && rattacher(Number(e.target.value), l.id)}
                                aria-label={`Rattacher une origine à ${l.nom}`}
                              >
                                <option value="">+ origine…</option>
                                {d.originesSansBeneficiaire.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.libelle}
                                  </option>
                                ))}
                              </select>
                            )}
                            {!l.origines.length && !d.originesSansBeneficiaire.length && <span className="text-[11px] text-zinc-400">aucune origine</span>}
                        </div>
                        <Bouton variante="secondaire" className="mt-2" onClick={() => setOuvert(l.id)}>
                          <MapPin /> Places par département
                        </Bouton>
                      </td>
                      {d.cycles.map((c) => (
                        <td key={c.cycle} className="px-1 py-2 text-center align-top">
                          <div className={`text-[15px] tabular-nums ${l.places[c.cycle] ? "font-semibold text-encre" : "text-zinc-300"}`}>{nf.format(l.places[c.cycle] ?? 0)}</div>
                          <Utilisees u={l.utilisees[c.cycle] ?? 0} prevu={l.places[c.cycle] ?? 0} />
                        </td>
                      ))}
                      <td className={`px-2 py-2 text-right align-top tabular-nums ${l.totalUtilisees > l.total ? "font-semibold text-rouge-600" : ""}`}>
                        {nf.format(l.total)} / {nf.format(l.totalUtilisees)}
                      </td>
                      <td className="px-2 py-2 text-right align-top tabular-nums">{francs(l.incidence)}</td>
                      <td className="py-2 align-top">
                        <BoutonIcone
                          libelle="Retirer ce bénéficiaire"
                          ton="rouge"
                          onClick={async () => {
                            const suites = [
                              l.origines.length ? `ses ${l.origines.length} origine(s) ne compteront plus pour aucun bénéficiaire` : "",
                              "ses places sont retirées, dans toutes les campagnes",
                            ].filter(Boolean);
                            const texte = suites.join(" ; ");
                            if (!(await demander(`Supprimer « ${l.nom} » ? ${texte[0].toUpperCase()}${texte.slice(1)}.`, "Supprimer"))) return;
                            try {
                              await api.delete(`/pilotage/beneficiaires/${l.id}`);
                              setMessage({ ton: "vert", texte: `« ${l.nom} » est supprimé.` });
                              plan.recharger();
                            } catch (e) {
                              setMessage({ ton: "rouge", texte: (e as Error).message });
                            }
                          }}
                        >
                          <Trash2 />
                        </BoutonIcone>
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-zinc-300 font-semibold">
                    <td className="py-2">Total</td>
                    {d.cycles.map((c) => (
                      <td key={c.cycle} className="px-1 text-center tabular-nums">
                        {nf.format(d.totaux.parCycle[c.cycle] ?? 0)}
                      </td>
                    ))}
                    <td className="px-2 text-right tabular-nums">{nf.format(d.totaux.places)}</td>
                    <td className={`px-2 text-right tabular-nums ${depasse ? "text-rouge-600" : ""}`}>{francs(incidence)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
            {d.fichesSansBeneficiaire.total > 0 && (
              <Alerte ton="jaune">
                <strong>{nf.format(d.fichesSansBeneficiaire.total)} fiche(s) du quota {perimetre} ne comptent pour aucun bénéficiaire</strong> : leur origine n’est
                rattachée à personne, ou n’est pas dans la liste des origines. Rattachez les origines ci-dessus (« + origine… ») ; une origine écrite à la main
                (« Autre ») s’ajoute d’abord dans « Administration › Origines des dossiers ».
                <div className="mt-1 text-[12px]">
                  {d.fichesSansBeneficiaire.parOrigine.map((x) => `${x.origine} (${x.n})`).join(" · ")}
                </div>
              </Alerte>
            )}
            <div className="mt-4">
              <Bouton variante="principal" onClick={ouvrirAjout}>
                <Plus /> Ajouter un bénéficiaire
              </Bouton>
            </div>
            <Modale titre="Ajouter un bénéficiaire" ouverte={ajout} fermer={() => setAjout(false)}>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (nouveau.trim()) void ajouter();
                }}
              >
                <Champ libelle="Nom du bénéficiaire *" aide="Celui qui reçoit des places dans le quota : Ministre, Syndicats, Commission, une direction…">
                  <Saisie autoFocus value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Ex. Syndicats" />
                </Champ>
                <div>
                  <div className="text-[13px] font-medium text-encre">Origines des dossiers qui comptent pour lui</div>
                  <p className="mb-2 text-[12px] text-zinc-500">
                    Un dossier saisi avec l’une de ces origines prendra une place de ce bénéficiaire. Vous pourrez en ajouter ou en retirer plus tard, sur sa ligne.
                  </p>
                  {d.originesSansBeneficiaire.length ? (
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {d.originesSansBeneficiaire.map((o) => (
                        <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-[13px] ring-1 ring-zinc-200 hover:bg-zinc-50">
                          <input
                            type="checkbox"
                            className="size-4 accent-marque-700"
                            checked={originesChoisies.includes(o.id)}
                            onChange={(e) => setOriginesChoisies((l) => (e.target.checked ? [...l, o.id] : l.filter((x) => x !== o.id)))}
                          />
                          {o.libelle}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] text-zinc-400">Toutes les origines comptent déjà pour un bénéficiaire. (Les origines se créent dans « Administration › Origines des dossiers ».)</p>
                  )}
                </div>
                {erreurAjout && <Alerte>{erreurAjout}</Alerte>}
                <div className="flex justify-end gap-2">
                  <Bouton type="button" onClick={() => setAjout(false)}>
                    Annuler
                  </Bouton>
                  <Bouton variante="principal" chargement={enAjout} disabled={!nouveau.trim()}>
                    <Plus /> Ajouter, puis donner ses places
                  </Bouton>
                </div>
              </form>
            </Modale>
            {enveloppe ? (
              <div className="mt-5 space-y-1.5">
                <div className="flex justify-between text-[12px]">
                  <span className={depasse ? "font-semibold text-rouge-600" : "text-zinc-600"}>
                    {depasse ? `Dépassement de ${francs(incidence - enveloppe)} : retirez ou échangez des places` : `Reste dans l’enveloppe : ${francs(enveloppe - incidence)}`}
                  </span>
                  <span className="tabular-nums">{Math.round((100 * incidence) / enveloppe)} %</span>
                </div>
                <Progression valeur={Math.min(100, (100 * incidence) / enveloppe)} ton={depasse ? "rouge" : "vert"} />
              </div>
            ) : null}
          </Carte>
          {ligneOuverte && (
            <PlacesParDepartement
              plan={d}
              ligne={ligneOuverte}
              fermer={() => setOuvert(null)}
              apres={(texte) => {
                setOuvert(null);
                setMessage({ ton: "vert", texte });
                plan.recharger();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

/** Dossiers déjà saisis sous un nombre de places : gris, orange s'ils remplissent, rouge s'ils dépassent. */
function Utilisees({ u, prevu }: { u: number; prevu: number }) {
  if (!u) return null;
  const ton = u > prevu ? "font-semibold text-rouge-600" : u === prevu ? "text-or-700" : "text-zinc-500";
  return (
    <div className={`mt-0.5 text-center text-[11px] ${ton}`} title="Dossiers déjà saisis qui comptent ici">
      {u} saisi{u > 1 ? "s" : ""}
      {u > prevu ? ` · +${u - prevu}` : ""}
    </div>
  );
}

/**
 * Places d'un bénéficiaire : une ligne par département, une colonne par cycle (12/12/2026 :
 * « combien de places pour Brazzaville au préscolaire, au primaire, pour la Cuvette… »).
 */
function PlacesParDepartement({
  plan,
  ligne,
  fermer,
  apres,
}: {
  plan: Planification;
  ligne: Planification["lignes"][number];
  fermer: () => void;
  apres: (texte: string) => void;
}) {
  const depuisServeur = (dep: number | null) => ligne.departements.find((x) => x.departementId === dep);
  // Lignes : les 15 départements, puis « non précisé » s'il reste des places ou des dossiers sans département
  const rangs: { id: number | null; nom: string }[] = [
    ...plan.departements.map((x) => ({ id: x.id as number | null, nom: x.nom })),
    ...(depuisServeur(null) ? [{ id: null, nom: "Département non précisé" }] : []),
  ];
  const cleDe = (dep: number | null) => (dep === null ? "" : String(dep));
  // Répartir par cycle (« 10 places au primaire ») ou par diplôme (« 6 CFEEN, 4 BAC ») : le diplôme donne son cycle
  const [mode, setMode] = useState<"cycle" | "diplome">(ligne.parDiplome ? "diplome" : "cycle");
  const groupes = plan.cycles.map((c) => ({ cycle: c, diplomes: plan.diplomes.filter((d) => d.cycle === c.cycle) })).filter((g) => g.diplomes.length);
  const texte = (n: number | undefined) => (n ? String(n) : "");
  const [valeurs, setValeurs] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(rangs.map((r) => [cleDe(r.id), Object.fromEntries(plan.cycles.map((c) => [c.cycle, texte(depuisServeur(r.id)?.places[c.cycle])]))])),
  );
  const [valeursD, setValeursD] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(rangs.map((r) => [cleDe(r.id), Object.fromEntries(plan.diplomes.map((d) => [d.code, texte(depuisServeur(r.id)?.diplomes[d.code]?.places)]))])),
  );
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const nC = (dep: number | null, cycle: string) => Number(valeurs[cleDe(dep)]?.[cycle] || 0);
  const nD = (dep: number | null, code: string) => Number(valeursD[cleDe(dep)]?.[code] || 0);
  // Par diplôme, la case d'un cycle est la somme de ses diplômes : les totaux par cycle suivent
  const n = (dep: number | null, cycle: string) =>
    mode === "cycle" ? nC(dep, cycle) : plan.diplomes.filter((d) => d.cycle === cycle).reduce((t, d) => t + nD(dep, d.code), 0);
  const totalDep = (dep: number | null) => plan.cycles.reduce((t, c) => t + n(dep, c.cycle), 0);
  const totalCycle = (cycle: string) => rangs.reduce((t, r) => t + n(r.id, cycle), 0);
  const totalDiplome = (code: string) => rangs.reduce((t, r) => t + nD(r.id, code), 0);
  const total = rangs.reduce((t, r) => t + totalDep(r.id), 0);
  const coutCycle = (cycle: string) => plan.cycles.find((c) => c.cycle === cycle)?.coutAnnuel ?? 0;
  const incidence =
    mode === "cycle"
      ? plan.cycles.reduce((t, c) => t + totalCycle(c.cycle) * c.coutAnnuel, 0)
      : plan.diplomes.reduce((t, d) => t + totalDiplome(d.code) * (d.coutAnnuel || coutCycle(d.cycle)), 0);
  const enveloppe = plan.quotaRecu?.enveloppe ?? null;
  // Ce que les autres bénéficiaires consomment déjà, plus ces places
  const consommeTout = plan.totaux.incidence - ligne.incidence + incidence;
  const depasse = enveloppe ? consommeTout > enveloppe : false;
  const nombre = (v: string) => v.replace(/\D/g, "").slice(0, 5);
  const changer = (dep: number | null, cycle: string, v: string) => setValeurs((x) => ({ ...x, [cleDe(dep)]: { ...x[cleDe(dep)], [cycle]: nombre(v) } }));
  const changerD = (dep: number | null, code: string, v: string) => setValeursD((x) => ({ ...x, [cleDe(dep)]: { ...x[cleDe(dep)], [code]: nombre(v) } }));
  const aDesDiplomes = rangs.some((r) => plan.diplomes.some((d) => nD(r.id, d.code)));
  const aDesCycles = rangs.some((r) => plan.cycles.some((c) => nC(r.id, c.cycle)));

  function changerMode(m: "cycle" | "diplome") {
    // Des diplômes vers les cycles : chaque cycle reprend la somme de ses diplômes
    if (m === "cycle" && aDesDiplomes)
      setValeurs(
        Object.fromEntries(
          rangs.map((r) => [
            cleDe(r.id),
            Object.fromEntries(plan.cycles.map((c) => [c.cycle, texte(plan.diplomes.filter((d) => d.cycle === c.cycle).reduce((t, d) => t + nD(r.id, d.code), 0))])),
          ]),
        ),
      );
    setMode(m);
  }

  async function enregistrer() {
    setEnCours(true);
    setErreur(null);
    try {
      const lignes =
        mode === "cycle"
          ? rangs.flatMap((r) => plan.cycles.map((c) => ({ departementId: r.id, cycle: c.cycle, places: nC(r.id, c.cycle) })))
          : rangs.flatMap((r) => plan.diplomes.map((d) => ({ departementId: r.id, cycle: d.cycle, diplomeCode: d.code, places: nD(r.id, d.code) })));
      await api.put(`/pilotage/planification/${plan.perimetre}/beneficiaires/${ligne.id}`, { lignes });
      apres(`Places de « ${ligne.nom} » enregistrées ${mode === "cycle" ? "par cycle" : "par diplôme"} : ${nf.format(total)} place(s), ${francs(incidence)} par an.`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modale titre={`Places de « ${ligne.nom} » par département`} ouverte fermer={fermer} ecran>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] font-medium text-encre">Répartir</span>
          <Segments
            valeur={mode}
            changer={(m) => changerMode(m as "cycle" | "diplome")}
            options={[
              { valeur: "cycle", libelle: "Par cycle" },
              { valeur: "diplome", libelle: "Par diplôme" },
            ]}
          />
        </div>
        <p className="text-[13px] text-zinc-600">
          {mode === "cycle"
            ? "Écrivez le nombre de places de chaque département, cycle par cycle. Une case vide vaut 0."
            : "Écrivez le nombre de places de chaque département, diplôme par diplôme : chaque diplôme compte dans son cycle, et la ligne « Total du cycle » suit. Le coût est celui de l’indice du diplôme. Une case vide vaut 0."}{" "}
          Sous une case : les dossiers déjà saisis pour ce bénéficiaire.
        </p>
        {mode === "diplome" && !aDesDiplomes && aDesCycles && (
          <Alerte ton="jaune">
            Ses places sont aujourd’hui données par cycle. En enregistrant par diplôme, elles seront remplacées par les places écrites ci-dessous, diplôme par diplôme.
          </Alerte>
        )}
        <div className="overflow-x-auto">
          {mode === "cycle" ? (
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="text-[11px] text-zinc-500">
                  <th className="py-2 pr-2 text-left">Département</th>
                  {plan.cycles.map((c) => (
                    <th key={c.cycle} className="px-1 py-2 text-center font-semibold text-zinc-700">
                      {c.libelle}
                    </th>
                  ))}
                  <th className="px-2 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {rangs.map((r) => {
                  const serveur = depuisServeur(r.id);
                  return (
                    <tr key={cleDe(r.id)} className="border-t border-zinc-100">
                      <td className={`py-1.5 pr-2 font-medium ${r.id === null ? "text-or-700" : ""}`}>{r.nom}</td>
                      {plan.cycles.map((c) => (
                        <td key={c.cycle} className="px-1 py-1 align-top">
                          <Saisie
                            inputMode="numeric"
                            className="w-full text-center"
                            value={valeurs[cleDe(r.id)]?.[c.cycle] ?? ""}
                            onChange={(e) => changer(r.id, c.cycle, e.target.value)}
                            placeholder="0"
                            aria-label={`${r.nom}, ${c.libelle}`}
                          />
                          <Utilisees u={serveur?.utilisees[c.cycle] ?? 0} prevu={nC(r.id, c.cycle)} />
                        </td>
                      ))}
                      <td className="px-2 text-right font-semibold tabular-nums">{totalDep(r.id) ? nf.format(totalDep(r.id)) : ""}</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-zinc-300 font-semibold">
                  <td className="py-2">Total</td>
                  {plan.cycles.map((c) => (
                    <td key={c.cycle} className="px-1 text-center tabular-nums">
                      {nf.format(totalCycle(c.cycle))}
                    </td>
                  ))}
                  <td className="px-2 text-right tabular-nums">{nf.format(total)}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className="text-[12px]">
              <thead>
                <tr className="text-[11px] text-zinc-700">
                  <th rowSpan={2} className="sticky left-0 bg-white py-2 pr-2 text-left text-zinc-500">
                    Département
                  </th>
                  {groupes.map((g) => (
                    <th key={g.cycle.cycle} colSpan={g.diplomes.length} className="border-l border-zinc-200 px-1 pt-2 text-center font-semibold">
                      {g.cycle.libelle}
                    </th>
                  ))}
                  <th rowSpan={2} className="px-2 py-2 text-right text-zinc-500">
                    Total
                  </th>
                </tr>
                <tr className="text-[11px] text-zinc-500">
                  {groupes.flatMap((g) =>
                    g.diplomes.map((d, i) => (
                      <th key={d.code} className={`px-1 pb-2 text-center font-medium ${i === 0 ? "border-l border-zinc-200" : ""}`} title={d.indice ? `Indice ${d.indice} · ${francs(d.coutAnnuel)} par an` : "Indice non renseigné : coût du cycle"}>
                        {d.libelle}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {rangs.map((r) => {
                  const serveur = depuisServeur(r.id);
                  return (
                    <tr key={cleDe(r.id)} className="border-t border-zinc-100">
                      <td className={`sticky left-0 bg-white py-1.5 pr-2 font-medium whitespace-nowrap ${r.id === null ? "text-or-700" : ""}`}>{r.nom}</td>
                      {groupes.flatMap((g) =>
                        g.diplomes.map((d, i) => (
                          <td key={d.code} className={`px-0.5 py-1 align-top ${i === 0 ? "border-l border-zinc-200" : ""}`}>
                            <Saisie
                              inputMode="numeric"
                              className="w-14 px-1 text-center"
                              value={valeursD[cleDe(r.id)]?.[d.code] ?? ""}
                              onChange={(e) => changerD(r.id, d.code, e.target.value)}
                              placeholder="0"
                              aria-label={`${r.nom}, ${d.libelle}`}
                            />
                            <Utilisees u={serveur?.diplomes[d.code]?.utilisees ?? 0} prevu={nD(r.id, d.code)} />
                          </td>
                        )),
                      )}
                      <td className="px-2 text-right font-semibold tabular-nums">{totalDep(r.id) ? nf.format(totalDep(r.id)) : ""}</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-zinc-300 font-semibold">
                  <td className="sticky left-0 bg-white py-2">Total</td>
                  {groupes.flatMap((g) =>
                    g.diplomes.map((d, i) => (
                      <td key={d.code} className={`px-1 text-center tabular-nums ${i === 0 ? "border-l border-zinc-200" : ""}`}>
                        {nf.format(totalDiplome(d.code))}
                      </td>
                    )),
                  )}
                  <td className="px-2 text-right tabular-nums">{nf.format(total)}</td>
                </tr>
                <tr className="bg-marque-50/60 font-semibold text-marque-800">
                  <td className="sticky left-0 bg-marque-50 py-2 pr-2">Total du cycle</td>
                  {groupes.map((g) => (
                    <td key={g.cycle.cycle} colSpan={g.diplomes.length} className="border-l border-zinc-200 px-1 text-center tabular-nums">
                      {nf.format(totalCycle(g.cycle.cycle))}
                    </td>
                  ))}
                  <td />
                </tr>
              </tbody>
            </table>
          )}
        </div>
        {mode === "diplome" && plan.cycles.length > groupes.length && (
          <p className="text-[12px] text-zinc-500">
            Sans diplôme dans les règles : {plan.cycles.filter((c) => !groupes.some((g) => g.cycle.cycle === c.cycle)).map((c) => c.libelle).join(", ")}. Pour ce cycle, répartissez par cycle.
          </p>
        )}
        <div className="rounded-2xl bg-zinc-50 px-4 py-3 text-[13px]">
          Ces places coûtent <strong>{francs(incidence)}</strong> par an.
          {enveloppe ? (
            depasse ? (
              <span className="font-semibold text-rouge-600"> Avec les autres bénéficiaires, l’enveloppe est dépassée de {francs(consommeTout - enveloppe)} : retirez des places.</span>
            ) : (
              <span> Avec les autres bénéficiaires, il restera {francs(enveloppe - consommeTout)} dans l’enveloppe.</span>
            )
          ) : (
            <span className="text-zinc-500"> L’enveloppe de la campagne n’est pas encore saisie.</span>
          )}
        </div>
        {erreur && <Alerte>{erreur}</Alerte>}
        <div className="flex justify-end gap-2">
          <Bouton variante="secondaire" onClick={fermer}>
            Annuler
          </Bouton>
          <Bouton chargement={enCours} disabled={depasse} onClick={enregistrer}>
            <Save /> Enregistrer les places
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}
