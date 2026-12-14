"use client";

import { Archive, FileSpreadsheet, RotateCcw, UserCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, Liste, Saisie, Segments, Tableau, Vide } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

/*
 * Personnes mises à l'écart (DG, 14/12/2026 : « une table isolée dans la base de données où on peut les
 * mettre pour qu'ils n'interfèrent pas avec le système, et on pourra en prendre si on veut les faire
 * revenir dans la base du personnel »). Les volontaires et communautaires non payés quittent la base
 * du personnel : les chiffres sont les mêmes partout. « Faire revenir » rend la fiche avec son numéro.
 * (Remplace la base des retraits du 23/11 : une marque sur la fiche, qui restait dans la base.)
 */

interface Ligne {
  id: number;
  agentId: number;
  numeroFiche: string | null;
  nomComplet: string;
  statut: string;
  naissance: string | null;
  departement: string | null;
  lieu: string | null;
  telephone: string | null;
  motif: string;
  note: string | null;
  ecartePar: string | null;
  ecarteLe: string;
}
interface Reponse {
  lignes: Ligne[];
  total: number;
  page: number;
  pages: number;
  parMotif: Record<string, number>;
  tous: number;
}
interface Apercu {
  volontaires: number;
  communautaires: number;
  parDepartement: { k: string; n: number }[];
  gardes: { raison: string; n: number }[];
}

const nf = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const STATUTS: Record<string, string> = { VOLONTAIRE: "Volontaire", COMMUNAUTAIRE: "Communautaire", FONCTIONNAIRE: "Fonctionnaire", CONTRACTUEL: "Contractuel" };
const MOTIF_UN: Record<string, string> = { VOLONTAIRE_NON_PAYE: "Volontaire non payé", COMMUNAUTAIRE_NON_PAYE: "Communautaire non payé", AUTRE: "Autre raison" };
const MOTIFS: Record<string, string> = { VOLONTAIRE_NON_PAYE: "Volontaires non payés", COMMUNAUTAIRE_NON_PAYE: "Communautaires non payés", AUTRE: "Autre raison" };

export default function PersonnesMisesALEcart() {
  const { profil, refs } = useSession();
  const dg = profil.role === "DG" || profil.role === "ADMIN";
  const [motif, setMotif] = useState("");
  const [departement, setDepartement] = useState("");
  const [texte, setTexte] = useState("");
  const [recherche, setRecherche] = useState("");
  const [page, setPage] = useState(1);
  const [coches, setCoches] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [encours, setEncours] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setRecherche(texte.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [texte]);
  const filtre = { motif: motif || undefined, departement: departement || undefined, recherche: recherche || undefined };
  const r = useApi<Reponse>(`/recensement/ecartees${qs({ ...filtre, page })}`);

  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;

  const revenir = async () => {
    if (!coches.size || !confirm(`Faire revenir ${coches.size} personne(s) dans la base du personnel ? Leur fiche revient avec son numéro et compte de nouveau dans les effectifs.`)) return;
    setEncours(true);
    setMessage(null);
    try {
      const x = await api.post<{ revenues: number }>("/recensement/ecartees/revenir", { ids: [...coches] });
      setMessage({ ton: "vert", texte: `${nf(x.revenues)} personne(s) revenue(s) dans la base du personnel.` });
      setCoches(new Set());
      r.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setEncours(false);
    }
  };

  const lignes = r.donnees?.lignes ?? [];
  const d = r.donnees;
  return (
    <div className="space-y-6">
      <EnTete
        titre="Personnes mises à l’écart"
        sousTitre="Rangées à part, hors de la base du personnel : elles ne comptent dans aucun chiffre, aucune liste, aucun contrôle. On peut les faire revenir à tout moment, avec leur numéro de fiche."
      />
      {message && <Alerte ton={message.ton}>{message.texte}</Alerte>}
      {dg && <MettreALEcart apres={(t) => (setMessage({ ton: "vert", texte: t }), r.recharger())} erreur={(t) => setMessage({ ton: "rouge", texte: t })} />}

      <Carte titre={`Personnes mises à l’écart${d ? ` (${nf(d.tous)})` : ""}`}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segments
            valeur={motif}
            changer={(v) => (setMotif(v), setPage(1), setCoches(new Set()))}
            options={[
              { valeur: "", libelle: `Toutes${d ? ` (${nf(d.tous)})` : ""}` },
              ...Object.entries(MOTIFS)
                .filter(([k]) => d?.parMotif[k])
                .map(([k, t]) => ({ valeur: k, libelle: `${t} (${nf(d!.parMotif[k])})` })),
            ]}
          />
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Saisie className="w-72" placeholder="Nom, n° de fiche ou téléphone…" value={texte} onChange={(e) => setTexte(e.target.value)} />
          <div className="w-56">
            <Liste aria-label="Département" value={departement} onChange={(e) => (setDepartement(e.target.value), setPage(1))} vide="Tous les départements" options={refs.departements.map((x) => ({ valeur: String(x.id), libelle: x.nom }))} />
          </div>
          <Bouton onClick={() => api.telecharger(`/recensement/ecartees/excel${qs(filtre)}`, "Personnes mises à l’écart.xlsx").catch((e: Error) => setMessage({ ton: "rouge", texte: e.message }))}>
            <FileSpreadsheet /> Excel
          </Bouton>
          {dg && (
            <Bouton variante="principal" disabled={!coches.size || encours} chargement={encours} onClick={() => void revenir()}>
              <RotateCcw /> Faire revenir ({coches.size})
            </Bouton>
          )}
        </div>
        {r.erreur ? (
          <Alerte>{r.erreur}</Alerte>
        ) : !d ? (
          <Chargement />
        ) : !lignes.length ? (
          <Vide>{d.tous ? "Aucune personne ne correspond." : "Personne n’est mis à l’écart."}</Vide>
        ) : (
          <>
            <Tableau>
              <thead>
                <tr>
                  {dg && (
                    <th className="w-8">
                      <input type="checkbox" aria-label="Tout cocher sur cette page" checked={lignes.every((l) => coches.has(l.id))} onChange={(e) => setCoches(e.target.checked ? new Set([...coches, ...lignes.map((l) => l.id)]) : new Set([...coches].filter((id) => !lignes.some((l) => l.id === id))))} />
                    </th>
                  )}
                  <th>Nom et prénoms</th>
                  <th>Type d’agent</th>
                  <th>Département · lieu</th>
                  <th>Raison</th>
                  <th>Mis à l’écart</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id}>
                    {dg && (
                      <td>
                        <input type="checkbox" aria-label={`Cocher ${l.nomComplet}`} checked={coches.has(l.id)} onChange={() => setCoches((c) => { const n = new Set(c); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} />
                      </td>
                    )}
                    <td>
                      <div className="font-medium">{l.nomComplet}</div>
                      <div className="text-[12px] text-zinc-400">{[l.numeroFiche, l.naissance && `né(e) le ${l.naissance.split("-").reverse().join("/")}`, l.telephone].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td>{STATUTS[l.statut] ?? l.statut}</td>
                    <td className="text-zinc-600">{[l.departement, l.lieu].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="text-zinc-700">
                      {MOTIF_UN[l.motif] ?? l.motif}
                      {l.note && <div className="text-[11px] text-zinc-500">{l.note}</div>}
                    </td>
                    <td className="text-[12px] text-zinc-500">{[new Date(l.ecarteLe).toLocaleDateString("fr-FR"), l.ecartePar].filter(Boolean).join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-zinc-600">
              {nf(d.total)} personne(s) · page {page} sur {d.pages}
              <Bouton disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Précédentes
              </Bouton>
              <Bouton disabled={page >= d.pages} onClick={() => setPage(page + 1)}>
                Suivantes
              </Bouton>
            </div>
          </>
        )}
      </Carte>
      {dg && <AlignerStatuts apres={(t) => setMessage({ ton: "vert", texte: t })} erreur={(t) => setMessage({ ton: "rouge", texte: t })} />}
    </div>
  );
}

/** Le DG voit d'abord combien partiraient, puis met à l'écart tous les non payés d'un coup. */
function MettreALEcart({ apres, erreur }: { apres: (t: string) => void; erreur: (t: string) => void }) {
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [calcul, setCalcul] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const calculer = async () => {
    setCalcul(true);
    try {
      setApercu(await api.get<Apercu>("/recensement/ecartees/apercu"));
    } catch (e) {
      erreur((e as Error).message);
    } finally {
      setCalcul(false);
    }
  };
  const total = apercu ? apercu.volontaires + apercu.communautaires : 0;
  const appliquer = async () => {
    if (!total || !confirm(`Mettre à l’écart ${nf(total)} personne(s) non payée(s) ?\n\nLeur fiche quitte la base du personnel et ne compte plus nulle part. On peut les faire revenir depuis cette page.`)) return;
    setEnvoi(true);
    try {
      const x = await api.post<{ ecartees: number }>("/recensement/ecartees/non-payes", {});
      apres(`${nf(x.ecartees)} personne(s) mises à l’écart. Les chiffres du personnel ne les comptent plus.`);
      setApercu(null);
    } catch (e) {
      erreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <Carte titre="Mettre à l’écart les non payés (DG)">
      {!apercu ? (
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-zinc-600">
          <span>Les volontaires et communautaires qui ne sont payés par aucune bourse. Voir d’abord combien partiraient.</span>
          <Bouton chargement={calcul} onClick={() => void calculer()}>
            <Archive /> Calculer
          </Bouton>
        </div>
      ) : (
        <div className="space-y-3 text-[13px]">
          {!total ? (
            <Vide>Aucun volontaire ni communautaire non payé dans la base du personnel.</Vide>
          ) : (
            <>
              <p>
                <strong>{nf(total)}</strong> personne(s) partiraient : {nf(apercu.communautaires)} communautaire(s) et {nf(apercu.volontaires)} volontaire(s).
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-zinc-600">
                {apercu.parDepartement.map((x) => (
                  <span key={x.k}>
                    {x.k} <strong className="tabular-nums">{nf(x.n)}</strong>
                  </span>
                ))}
              </div>
            </>
          )}
          {!!apercu.gardes.length && (
            <p className="text-zinc-600">
              Restent dans la base, car leur fiche sert ailleurs : {apercu.gardes.map((g) => `${nf(g.n)} ${g.raison}`).join(", ")}. À vérifier une par une.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!!total && (
              <Bouton variante="principal" chargement={envoi} onClick={() => void appliquer()}>
                <Archive /> Mettre à l’écart {nf(total)} personne(s)
              </Bouton>
            )}
            <Bouton disabled={envoi} onClick={() => setApercu(null)}>
              Fermer
            </Bouton>
          </div>
        </div>
      )}
    </Carte>
  );
}

/**
 * Attend la fin d'une opération lancée en arrière-plan (01/12/2026 : 413 fusions = 3 min 30, au-delà
 * du délai de l'hébergeur) : relue toutes les 3 secondes.
 */
async function attendreOperation<T>(): Promise<T> {
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const e = await api.get<{ enCours: boolean; resultat: T | null; erreur: string | null }>("/recensement/retraits/operation");
    if (!e.enCours) {
      if (e.erreur) throw new Error(e.erreur);
      return e.resultat as T;
    }
  }
}

/**
 * Les statuts alignés sur le registre (DG, 30/11/2026) : la fiche prend le statut du registre
 * (volontaire ou communautaire) ; les gardés qui ne sont pas en poste au registre deviennent fonctionnaires.
 * DG, 02/12/2026 : tous les volontaires hors de la bourse deviennent fonctionnaires.
 */
function AlignerStatuts({ apres, erreur }: { apres: (t: string) => void; erreur: (t: string) => void }) {
  const [n, setN] = useState<{ versVolontaire: number; versCommunautaire: number; versFonctionnaire: number; volontairesHorsBourse?: number } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const calculer = async () => {
    setEnvoi(true);
    try {
      setN(await api.get("/recensement/retraits/statuts"));
    } catch (e) {
      erreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };
  const total = n ? n.versVolontaire + n.versCommunautaire + n.versFonctionnaire : 0;
  const appliquer = async () => {
    if (!n || !total || !confirm(`Changer le statut de ${nf(total)} fiche(s) ?`)) return;
    setEnvoi(true);
    try {
      await api.post("/recensement/retraits/statuts", {});
      const x = await attendreOperation<{ versVolontaire: number; versCommunautaire: number; versFonctionnaire: number }>();
      apres(`${nf(x.versVolontaire + x.versCommunautaire)} statut(s) alignés sur le registre, ${nf(x.versFonctionnaire)} fiche(s) devenues fonctionnaires.`);
      setN(null);
    } catch (e) {
      erreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <Carte titre="Statuts alignés sur le registre (DG)">
      {!n ? (
        <Bouton chargement={envoi} onClick={() => void calculer()}>
          <UserCheck /> Calculer
        </Bouton>
      ) : !total ? (
        <Vide>Tous les statuts correspondent au registre.</Vide>
      ) : (
        <div className="space-y-3 text-[13px]">
          <Tableau>
            <tbody>
              <tr>
                <td>Deviennent volontaires (volontaires au registre)</td>
                <td className="text-right font-medium tabular-nums">{nf(n.versVolontaire)}</td>
              </tr>
              <tr>
                <td>Deviennent communautaires (communautaires au registre)</td>
                <td className="text-right font-medium tabular-nums">{nf(n.versCommunautaire)}</td>
              </tr>
              <tr>
                <td>Deviennent fonctionnaires : volontaires hors de la bourse (DG, 02/12)</td>
                <td className="text-right font-medium tabular-nums">{nf(n.volontairesHorsBourse ?? 0)}</td>
              </tr>
              <tr>
                <td>Deviennent fonctionnaires : communautaires hors de la bourse, gardés pour une nomination, un matricule ou le contrôle</td>
                <td className="text-right font-medium tabular-nums">{nf(n.versFonctionnaire - (n.volontairesHorsBourse ?? 0))}</td>
              </tr>
            </tbody>
          </Tableau>
          <div className="flex flex-wrap gap-2">
            <Bouton variante="principal" chargement={envoi} onClick={() => void appliquer()}>
              <UserCheck /> Changer {nf(total)} statut(s)
            </Bouton>
            <Bouton disabled={envoi} onClick={() => setN(null)}>
              Annuler
            </Bouton>
          </div>
        </div>
      )}
    </Carte>
  );
}
