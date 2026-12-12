"use client";

import { MapPin, Plus, Save, Trash2, Users, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Aide, Alerte, Annonce, Badge, Bouton, BoutonIcone, Carte, Chargement, Modale, Progression, Saisie, Segments } from "@/components/ui";
import { api, useApi } from "@/lib/api";

interface Planification {
  perimetre: string;
  quotaRecu: { enveloppe: number | null; placesCatI: number | null; placesCatII: number | null; placesCatIII: number | null } | null;
  departements: { id: number; nom: string }[];
  cycles: { cycle: string; libelle: string; categorie: string | null; diplome: string | null; indice: number | null; coutAnnuel: number }[];
  lignes: {
    id: number;
    nom: string;
    actif: boolean;
    commission: boolean;
    origines: { id: number; libelle: string }[];
    membres: number | null;
    placesMembres: number | null;
    places: Record<string, number>;
    utilisees: Record<string, number>;
    totalUtilisees: number;
    /** Places et dossiers saisis par département (null : non précisé) ; seulement ceux qui en ont. */
    departements: { departementId: number | null; places: Record<string, number>; utilisees: Record<string, number> }[];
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
  const [nouveau, setNouveau] = useState("");
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const d = plan.donnees;
  const incidence = d?.totaux.incidence ?? 0;
  const enveloppe = d?.quotaRecu?.enveloppe ?? null;
  const depasse = enveloppe ? incidence > enveloppe : false;

  async function ajouter() {
    try {
      await api.post("/pilotage/beneficiaires", { nom: nouveau });
      setNouveau("");
      plan.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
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
              Cuvette au préscolaire… Le tableau ci-dessous fait les totaux. Sous chaque nombre : les <strong>dossiers déjà saisis</strong> qui comptent pour ce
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
                          {l.commission && <Badge ton="bleu">Commission</Badge>}
                        </div>
                        {l.commission ? (
                          <Link href="/commission" className="mt-1 flex items-center gap-1 text-[11px] text-marque-700 hover:underline">
                            <Users className="size-3" /> {l.membres ?? 0} membre(s) · {nf.format(l.placesMembres ?? 0)} place(s) données aux membres
                            {l.total ? ` sur ${nf.format(l.total)}` : ""}
                          </Link>
                        ) : (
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
                        )}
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
                        {!l.commission && (
                        <BoutonIcone
                          libelle="Retirer ce bénéficiaire"
                          ton="rouge"
                          onClick={async () => {
                            try {
                              await api.delete(`/pilotage/beneficiaires/${l.id}`);
                              plan.recharger();
                            } catch (e) {
                              setMessage({ ton: "rouge", texte: (e as Error).message });
                            }
                          }}
                        >
                          <Trash2 />
                        </BoutonIcone>
                        )}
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
            <form
              className="mt-4 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (nouveau.trim()) void ajouter();
              }}
            >
              <Saisie className="min-w-64 flex-1" value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Nouveau bénéficiaire (ex. Ministre, Syndicats, Commission…)" />
              <Bouton disabled={!nouveau.trim()}>
                <Plus /> Ajouter un bénéficiaire
              </Bouton>
            </form>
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
  const [valeurs, setValeurs] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(
      rangs.map((r) => [cleDe(r.id), Object.fromEntries(plan.cycles.map((c) => [c.cycle, depuisServeur(r.id)?.places[c.cycle] ? String(depuisServeur(r.id)!.places[c.cycle]) : ""]))]),
    ),
  );
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const n = (dep: number | null, cycle: string) => Number(valeurs[cleDe(dep)]?.[cycle] || 0);
  const totalDep = (dep: number | null) => plan.cycles.reduce((t, c) => t + n(dep, c.cycle), 0);
  const totalCycle = (cycle: string) => rangs.reduce((t, r) => t + n(r.id, cycle), 0);
  const total = rangs.reduce((t, r) => t + totalDep(r.id), 0);
  const incidence = plan.cycles.reduce((t, c) => t + totalCycle(c.cycle) * c.coutAnnuel, 0);
  const enveloppe = plan.quotaRecu?.enveloppe ?? null;
  // Ce que les autres bénéficiaires consomment déjà, plus ces places
  const consommeTout = plan.totaux.incidence - ligne.incidence + incidence;
  const depasse = enveloppe ? consommeTout > enveloppe : false;

  const changer = (dep: number | null, cycle: string, v: string) =>
    setValeurs((x) => ({ ...x, [cleDe(dep)]: { ...x[cleDe(dep)], [cycle]: v.replace(/\D/g, "").slice(0, 5) } }));

  async function enregistrer() {
    setEnCours(true);
    setErreur(null);
    try {
      const lignes = rangs.flatMap((r) => plan.cycles.map((c) => ({ departementId: r.id, cycle: c.cycle, places: n(r.id, c.cycle) })));
      await api.put(`/pilotage/planification/${plan.perimetre}/beneficiaires/${ligne.id}`, { lignes });
      apres(`Places de « ${ligne.nom} » enregistrées : ${nf.format(total)} place(s), ${francs(incidence)} par an.`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Modale titre={`Places de « ${ligne.nom} » par département`} ouverte fermer={fermer} ecran>
      <div className="space-y-4">
        <p className="text-[13px] text-zinc-600">
          Écrivez le nombre de places de chaque département, cycle par cycle. Une case vide vaut 0. Sous une case : les dossiers déjà saisis pour ce
          bénéficiaire dans ce département et ce cycle.
        </p>
        <div className="overflow-x-auto">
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
                        <Utilisees u={serveur?.utilisees[c.cycle] ?? 0} prevu={n(r.id, c.cycle)} />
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
        </div>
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
