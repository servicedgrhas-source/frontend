"use client";

import { Archive, RotateCcw, Trash2, UserCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, Saisie, Segments, Tableau, Vide } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

/*
 * Base des retraits (DG, 23/11/2026 : « les retraits ne doivent plus apparaître parmi les effectifs ;
 * ils auront leur base, on peut la consulter ; on ne les supprime pas, il y a encore des contrôles à
 * faire »). Volontaires et communautaires non payés en bourse : leur fiche reste (numéro,
 * historique), mais elle ne compte plus nulle part. Réintégrer la remet dans la base.
 */

interface Groupe {
  code: string;
  libelle: string;
  aRetirer: number;
  gardes: number;
}
interface Apercu {
  /** Doublons hors registre d'une fiche du registre (même nom, même naissance) : supprimés. */
  doublons: number;
  groupes: Groupe[];
  aRetirer: number;
  gardes: { total: number; nomination: number; matricule: number; recensement: number };
  dejaRetires: number;
}
interface Ligne {
  id: number;
  nom: string;
  statut: string;
  naissance: string | null;
  motif: string;
  motifLibelle: string;
  le: string | null;
  par: string | null;
  departement: string | null;
  lieu: string | null;
}
interface Reponse {
  total: number;
  page: number;
  lignes: Ligne[];
  parMotif: { code: string; libelle: string; n: number }[];
  parStatut: { statut: string; n: number }[];
  totalRetraits: number;
}

const nf = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const STATUTS: Record<string, string> = { VOLONTAIRE: "Volontaire", COMMUNAUTAIRE: "Communautaire" };

export default function BaseDesRetraits() {
  const { profil } = useSession();
  const dg = profil.role === "DG" || profil.role === "ADMIN";
  const [motif, setMotif] = useState("");
  const [statut, setStatut] = useState("");
  const [texte, setTexte] = useState("");
  const [recherche, setRecherche] = useState("");
  const [page, setPage] = useState(1);
  const [coches, setCoches] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [suppression, setSuppression] = useState(false);
  const [encours, setEncours] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setRecherche(texte.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [texte]);
  const r = useApi<Reponse>(`/recensement/retraits${qs({ motif: motif || undefined, statut: statut || undefined, recherche: recherche || undefined, page })}`);

  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;

  const reintegrer = async () => {
    if (!coches.size || !confirm(`Réintégrer ${coches.size} fiche(s) ? Elles reviennent dans la base du personnel et comptent de nouveau dans les effectifs.`)) return;
    setEncours(true);
    setMessage(null);
    try {
      const x = await api.post<{ reintegres: number }>("/recensement/retraits/reintegrer", { ids: [...coches] });
      setMessage({ ton: "vert", texte: `${nf(x.reintegres)} fiche(s) réintégrée(s) dans la base du personnel.` });
      setCoches(new Set());
      r.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setEncours(false);
    }
  };

  const lignes = r.donnees?.lignes ?? [];
  const pages = Math.max(1, Math.ceil((r.donnees?.total ?? 0) / 100));
  // Supprimer toute la base des retraits (DGRHAS, 02/12/2026) : définitif, en arrière-plan
  const supprimerTout = async () => {
    const n = r.donnees?.totalRetraits ?? 0;
    if (!n || !confirm(`Supprimer définitivement les ${nf(n)} fiches de la base des retraits ?

On ne peut pas revenir en arrière. Faites d’abord une sauvegarde de la base (Administration › Sauvegarde) si vous voulez pouvoir les retrouver.`)) return;
    setSuppression(true);
    setMessage(null);
    try {
      await api.post("/recensement/retraits/supprimer-tout", {});
      const x = await attendreOperation<{ supprimees: number; lignesEtats: number }>();
      setMessage({ ton: "vert", texte: `${nf(x.supprimees)} fiche(s) supprimée(s). La base des retraits est vide.${x.lignesEtats ? ` ${nf(x.lignesEtats)} ligne(s) des états nominatifs ont été rapprochées de nouveau.` : ""}` });
      setCoches(new Set());
      r.recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setSuppression(false);
    }
  };
  return (
    <div className="space-y-6">
      <EnTete
        titre="Base des retraits"
        sousTitre="Volontaires et communautaires qui ne sont pas payés en bourse. Ils ne comptent plus dans les effectifs, les listes ni les statistiques."
        actions={
          dg && !!r.donnees?.totalRetraits && (
            <Bouton variante="danger" chargement={suppression} disabled={suppression} onClick={() => void supprimerTout()}>
              <Trash2 /> Supprimer définitivement ({nf(r.donnees.totalRetraits)})
            </Bouton>
          )
        }
      />
      {message && <Alerte ton={message.ton}>{message.texte}</Alerte>}
      {dg && <MiseEnRetrait apres={(t) => (setMessage({ ton: "vert", texte: t }), r.recharger())} erreur={(t) => setMessage({ ton: "rouge", texte: t })} />}
      {dg && <AlignerStatuts apres={(t) => (setMessage({ ton: "vert", texte: t }), r.recharger())} erreur={(t) => setMessage({ ton: "rouge", texte: t })} />}

      <Carte titre={`Fiches dans la base des retraits${r.donnees ? ` (${nf(r.donnees.totalRetraits)})` : ""}`}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Segments
            valeur={motif}
            changer={(v) => (setMotif(v), setPage(1), setCoches(new Set()))}
            options={[{ valeur: "", libelle: `Tous${r.donnees ? ` (${nf(r.donnees.totalRetraits)})` : ""}` }, ...(r.donnees?.parMotif ?? []).map((m) => ({ valeur: m.code, libelle: `${m.libelle} (${nf(m.n)})` }))]}
          />
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Segments
            valeur={statut}
            changer={(v) => (setStatut(v), setPage(1), setCoches(new Set()))}
            options={[{ valeur: "", libelle: "Volontaires et communautaires" }, ...(r.donnees?.parStatut ?? []).map((s) => ({ valeur: s.statut, libelle: `${STATUTS[s.statut]}s (${nf(s.n)})` }))]}
          />
          <Saisie className="w-72" placeholder="Rechercher un nom ou un matricule…" value={texte} onChange={(e) => setTexte(e.target.value)} />
          {dg && (
            <Bouton disabled={!coches.size || encours} chargement={encours} onClick={() => void reintegrer()}>
              <RotateCcw /> Réintégrer ({coches.size})
            </Bouton>
          )}
        </div>
        {!r.donnees ? (
          <Chargement />
        ) : !lignes.length ? (
          <Vide>{r.donnees.totalRetraits ? "Aucune fiche ne correspond." : "La base des retraits est vide."}</Vide>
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
                  <th>Statut</th>
                  <th>Pourquoi</th>
                  <th>Département · lieu</th>
                  <th>Retiré</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id}>
                    {dg && (
                      <td>
                        <input type="checkbox" aria-label={`Cocher ${l.nom}`} checked={coches.has(l.id)} onChange={() => setCoches((c) => { const n = new Set(c); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} />
                      </td>
                    )}
                    <td>
                      <Link href={`/personnel/agents/${l.id}`} className="font-medium text-marque-700 hover:underline">
                        {l.nom}
                      </Link>
                      {l.naissance && <div className="text-[12px] text-zinc-400">{l.naissance.split("-").reverse().join("/")}</div>}
                    </td>
                    <td>{STATUTS[l.statut] ?? l.statut}</td>
                    <td className="text-zinc-700">{l.motifLibelle}</td>
                    <td className="text-zinc-600">{[l.departement, l.lieu].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="text-[12px] text-zinc-500">{[l.le ? new Date(l.le).toLocaleDateString("fr-FR") : null, l.par].filter(Boolean).join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-zinc-600">
              {nf(r.donnees.total)} fiche(s) · page {page} sur {pages}
              <Bouton disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Précédentes
              </Bouton>
              <Bouton disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Suivantes
              </Bouton>
            </div>
          </>
        )}
      </Carte>
    </div>
  );
}

/** Les doublons d'une fiche du registre : fusionnés dans celle-ci, puis supprimés (DG, 30/11/2026). */
const DOUBLONS = "DOUBLON_FICHE_REGISTRE";

/** Le DG met en retrait, groupe par groupe, après avoir vu combien de fiches partiraient. */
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

function MiseEnRetrait({ apres, erreur }: { apres: (t: string) => void; erreur: (t: string) => void }) {
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [calcul, setCalcul] = useState(false);
  const [choisis, setChoisis] = useState<Set<string>>(new Set());
  const [envoi, setEnvoi] = useState(false);
  const calculer = async () => {
    setCalcul(true);
    try {
      const a = await api.get<Apercu>("/recensement/retraits/apercu");
      setApercu(a);
      setChoisis(new Set([...a.groupes.filter((g) => g.aRetirer).map((g) => g.code), ...(a.doublons ? [DOUBLONS] : [])]));
    } catch (e) {
      erreur((e as Error).message);
    } finally {
      setCalcul(false);
    }
  };
  const total = apercu?.groupes.filter((g) => choisis.has(g.code)).reduce((s, g) => s + g.aRetirer, 0) ?? 0;
  const doublons = apercu && choisis.has(DOUBLONS) ? apercu.doublons : 0;
  const appliquer = async () => {
    const quoi = [
      doublons && `supprimer ${nf(doublons)} doublon(s) d’une fiche du registre (leurs informations rejoignent la fiche du registre)`,
      total && `mettre ${nf(total)} fiche(s) dans la base des retraits (elles ne compteront plus dans les effectifs ; on peut les réintégrer)`,
    ].filter(Boolean);
    if (!quoi.length || !confirm(`${quoi.join(", puis ")} ?`.replace(/^./, (c) => c.toUpperCase()))) return;
    setEnvoi(true);
    try {
      await api.post("/recensement/retraits/appliquer", { motifs: [...choisis] });
      const x = await attendreOperation<{ retires: number; fusionnees?: number }>();
      apres(`${x.fusionnees ? `${nf(x.fusionnees)} doublon(s) supprimé(s), fusionné(s) dans la fiche du registre. ` : ""}${nf(x.retires)} fiche(s) mises dans la base des retraits. Elles ne comptent plus dans les effectifs.`);
      setApercu(null);
    } catch (e) {
      erreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <Carte titre="Mettre en retrait (DG)">
      {!apercu ? (
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-zinc-600">
          <span>Voir d’abord combien de volontaires et communautaires non payés en bourse partiraient, groupe par groupe.</span>
          <Bouton chargement={calcul} onClick={() => void calculer()}>
            <Archive /> Calculer
          </Bouton>
        </div>
      ) : !apercu.aRetirer && !apercu.doublons ? (
        <Vide>Plus aucune fiche à mettre en retrait{apercu.dejaRetires ? ` (${nf(apercu.dejaRetires)} déjà dans la base des retraits)` : ""}.</Vide>
      ) : (
        <div className="space-y-3 text-[13px]">
          <Tableau>
            <thead>
              <tr>
                <th className="w-8" />
                <th>Groupe</th>
                <th>Partent en retrait</th>
                <th>Gardés dans la base</th>
              </tr>
            </thead>
            <tbody>
              {apercu.doublons > 0 && (
                <tr>
                  <td>
                    <input type="checkbox" aria-label="Doublons d’une fiche du registre" checked={choisis.has(DOUBLONS)} onChange={() => setChoisis((c) => { const n = new Set(c); if (n.has(DOUBLONS)) n.delete(DOUBLONS); else n.add(DOUBLONS); return n; })} />
                  </td>
                  <td>
                    Doublon d’une fiche du registre (même nom, même naissance)
                    <div className="text-[11px] text-zinc-500">La fiche hors registre est supprimée ; ce qu’elle avait en plus rejoint la fiche du registre, qui reste intacte.</div>
                  </td>
                  <td className="font-medium">{nf(apercu.doublons)} supprimé(s)</td>
                  <td className="text-zinc-500">—</td>
                </tr>
              )}
              {apercu.groupes.map((g) => (
                <tr key={g.code}>
                  <td>
                    <input type="checkbox" aria-label={g.libelle} disabled={!g.aRetirer} checked={choisis.has(g.code)} onChange={() => setChoisis((c) => { const n = new Set(c); if (n.has(g.code)) n.delete(g.code); else n.add(g.code); return n; })} />
                  </td>
                  <td>{g.libelle}</td>
                  <td className="font-medium">{nf(g.aRetirer)}</td>
                  <td className="text-zinc-500">{nf(g.gardes)}</td>
                </tr>
              ))}
            </tbody>
          </Tableau>
          {apercu.gardes.total > 0 && (
            <p className="text-zinc-600">
              <strong>{nf(apercu.gardes.total)}</strong> fiche(s) restent dans la base malgré tout, parce qu’un signe dit qu’elles sont réelles : {nf(apercu.gardes.nomination)} avec une nomination, {nf(apercu.gardes.matricule)} avec un matricule solde, {nf(apercu.gardes.recensement)} passées par le contrôle du recensement. Elles sont à vérifier.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Bouton variante="principal" chargement={envoi} disabled={!total && !doublons} onClick={() => void appliquer()}>
              <Archive /> {doublons ? `Supprimer ${nf(doublons)} doublon(s) et mettre ${nf(total)} fiche(s) en retrait` : `Mettre ${nf(total)} fiche(s) en retrait`}
            </Bouton>
            <Bouton disabled={envoi} onClick={() => setApercu(null)}>
              Annuler
            </Bouton>
          </div>
          {envoi && <p className="text-zinc-500">En cours : la fusion des doublons peut prendre quelques minutes. Vous pouvez rester sur cette page, elle s’affichera dès que c’est fini.</p>}
        </div>
      )}
    </Carte>
  );
}
