"use client";

import { BarChart3, CalendarPlus, Download, Lock, LockOpen, Pencil } from "lucide-react";
import { useState } from "react";
import { jourFr, type Campagne } from "@/components/recensement/recensement-ouvert";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, Carte, Champ, Chargement, EnTete, Modale, Saisie, Tableau, Vide, Zone, useConfirmation } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

/*
 * Les recensements (DG, 22/11/2026) : « on ouvre un recensement, on donne son nom, l'année, l'année
 * scolaire, la date de début et de fin facultative ; ça permet de bien ranger et de savoir que les
 * données proviennent de tel recensement ». Un seul ouvert à la fois : tout ce que le recensement
 * produit pendant qu'il est ouvert (agents ajoutés, fiches modifiées, signalements, recenseurs)
 * porte son nom.
 */

const nf = new Intl.NumberFormat("fr-FR");

export default function PageCampagnes() {
  const { profil } = useSession();
  const r = useApi<{ lignes: Campagne[]; ouverte: { id: number; nom: string } | null }>("/recensement/campagnes");
  const [edition, setEdition] = useState<Campagne | "nouveau" | null>(null);
  const [bilan, setBilan] = useState<Campagne | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  const decider = peut.controler(profil.role);

  if (!peut.traiter(profil.role) && profil.role !== "DDEPPSA" && !accesDonne(profil)) return <Alerte>Accès réservé à la DGRHAS.</Alerte>;

  const ouverte = r.donnees?.ouverte ?? null;

  const basculer = async (c: Campagne) => {
    setErreur(null);
    setMessage(null);
    try {
      if (!c.clotureLe) {
        if (!(await demander(`Clôturer « ${c.nom} » ? Plus rien ne sera rangé sous ce recensement (ce qui y est déjà reste). On peut le rouvrir.`, "Oui, clôturer"))) return;
        await api.post(`/recensement/campagnes/${c.id}/cloturer`, {});
        setMessage(`« ${c.nom} » est clôturé. Vous pouvez ouvrir le recensement suivant.`);
      } else {
        await api.post(`/recensement/campagnes/${c.id}/rouvrir`, {});
        setMessage(`« ${c.nom} » est rouvert : ce qui se fait au recensement est de nouveau rangé sous lui.`);
      }
      r.recharger();
    } catch (e) {
      setErreur((e as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <EnTete
        titre="Recensements"
        sousTitre="Chaque recensement a son nom, son année, son année scolaire et ses dates. Pendant qu’il est ouvert, tout ce que le recensement produit est rangé sous lui : agents ajoutés, fiches modifiées, constats du terrain (absent, parti, inconnu), recenseurs créés. Un seul recensement est ouvert à la fois."
        actions={
          decider && (
            <Bouton variante="principal" disabled={!!ouverte} title={ouverte ? `Clôturez d’abord « ${ouverte.nom} »` : undefined} onClick={() => setEdition("nouveau")}>
              <CalendarPlus /> Ouvrir un recensement
            </Bouton>
          )
        }
      />
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {erreur && <Alerte>{erreur}</Alerte>}
      {decider && ouverte && <p className="text-[13px] text-zinc-500">Pour ouvrir un nouveau recensement, clôturez d’abord « {ouverte.nom} ».</p>}
      {r.erreur ? (
        <Alerte>{r.erreur}</Alerte>
      ) : !r.donnees ? (
        <Chargement />
      ) : !r.donnees.lignes.length ? (
        <Vide>Aucun recensement pour l’instant. {decider ? "« Ouvrir un recensement » : son nom, l’année, l’année scolaire, le début (la fin est facultative)." : ""}</Vide>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {r.donnees.lignes.map((c) => (
            <Carte
              key={c.id}
              titre={c.nom}
              actions={
                <div className="flex items-center gap-2">
                  {c.clotureLe ? <Badge ton="gris">Clôturé le {jourFr(c.clotureLe)}</Badge> : <Badge ton="vert">Ouvert</Badge>}
                </div>
              }
            >
              <div className="space-y-3 text-[13px]">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <dt className="text-zinc-500">Année</dt>
                  <dd className="font-medium">{c.annee}</dd>
                  <dt className="text-zinc-500">Année scolaire</dt>
                  <dd className="font-medium">{c.anneeScolaire ?? "—"}</dd>
                  <dt className="text-zinc-500">Dates</dt>
                  <dd className="font-medium">
                    du {jourFr(c.debut)}
                    {c.fin ? ` au ${jourFr(c.fin)}` : " (fin non fixée)"}
                  </dd>
                </dl>
                {c.observation && <p className="text-zinc-600">{c.observation}</p>}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    [c.ajoutes, "agent(s) ajouté(s)"],
                    [c.modifications, "fiche(s) modifiée(s)"],
                    [c.aControler, "modification(s) encore à contrôler"],
                    [c.signalements, "constat(s) du terrain"],
                    [c.recenseurs, "recenseur(s)"],
                  ].map(([n, t]) => (
                    <span key={t as string} className="rounded-full bg-zinc-100 px-2.5 py-1 text-[12px] text-zinc-700">
                      <strong className="tabular-nums">{nf.format(n as number)}</strong> {t}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Bouton variante={bilan?.id === c.id ? "principal" : "secondaire"} onClick={() => setBilan(bilan?.id === c.id ? null : c)}>
                    <BarChart3 /> {bilan?.id === c.id ? "Fermer le bilan" : "Voir le bilan"}
                  </Bouton>
                  {decider && (
                    <>
                      <Bouton onClick={() => setEdition(c)}>
                        <Pencil /> Corriger
                      </Bouton>
                      <Bouton variante={c.clotureLe ? "secondaire" : "danger"} disabled={!!c.clotureLe && !!ouverte} title={c.clotureLe && ouverte ? `Clôturez d’abord « ${ouverte.nom} »` : undefined} onClick={() => void basculer(c)}>
                        {c.clotureLe ? (
                          <>
                            <LockOpen /> Rouvrir
                          </>
                        ) : (
                          <>
                            <Lock /> Clôturer
                          </>
                        )}
                      </Bouton>
                    </>
                  )}
                </div>
              </div>
            </Carte>
          ))}
        </div>
      )}
      {bilan && <Bilan campagne={bilan} />}
      {edition && (
        <Edition
          campagne={edition === "nouveau" ? null : edition}
          fermer={() => setEdition(null)}
          apres={(t) => {
            setEdition(null);
            setMessage(t);
            r.recharger();
          }}
        />
      )}
      {confirmation}
    </div>
  );
}

interface LigneBilan {
  departementId?: number;
  departement?: string;
  ecoles: number;
  visitees: number;
  /** Le temps passé par agent, mesuré par les tablettes (secondes au total, agents mesurés). */
  tempsMesures?: number;
  tempsTotal?: number;
  terminees: number;
  fermees: number;
  agents: number;
  vus: number;
  presents: number;
  absents: number;
  partis: number;
  inconnus: number;
  decedes: number;
  doublons: number;
  aussi: number;
  nonVus: number;
  nouveaux: number;
}

/**
 * Le bilan d'un recensement (où en est-on, que reste-t-il) : par département, les écoles visitées et
 * terminées, les agents vus et comment, ceux qu'aucune équipe n'a vus (à vérifier : agents
 * fictifs, partis sans le dire…), et les agents ajoutés. L'Excel donne les listes.
 */
function Bilan({ campagne }: { campagne: Campagne }) {
  const r = useApi<{ lignes: LigneBilan[]; total: LigneBilan & { ecolesSignalees: number } }>(`/recensement/campagnes/${campagne.id}/bilan`);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
  const excel = async (dep?: LigneBilan) => {
    setErreur(null);
    setEnCours(dep?.departement ?? "tout");
    try {
      await api.telecharger(`/recensement/campagnes/${campagne.id}/bilan.xlsx${dep && dep.departementId !== undefined ? `?departement=${dep.departementId}` : ""}`, `Bilan ${campagne.nom}${dep?.departement ? ` - ${dep.departement}` : ""}.xlsx`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnCours(null);
    }
  };
  const ligne = (l: LigneBilan, total = false) => (
    <tr key={l.departement ?? "total"} className={total ? "font-semibold" : undefined}>
      <td>{l.departement ?? "Total"}</td>
      <td className="tabular-nums">
        {nf.format(l.visitees)} / {nf.format(l.ecoles)} <span className="text-[11px] text-zinc-400">({pc(l.visitees, l.ecoles)})</span>
      </td>
      <td className="tabular-nums">{nf.format(l.terminees)}</td>
      <td className="tabular-nums">{l.fermees ? <span className="text-rouge-700">{nf.format(l.fermees)}</span> : 0}</td>
      <td className="tabular-nums">
        {nf.format(l.vus)} / {nf.format(l.agents)} <span className="text-[11px] text-zinc-400">({pc(l.vus, l.agents)})</span>
      </td>
      <td className="tabular-nums">{nf.format(l.presents)}</td>
      <td className="tabular-nums">{nf.format(l.absents)}</td>
      <td className="tabular-nums">{nf.format(l.partis + l.inconnus)}</td>
      <td className="tabular-nums">{nf.format(l.decedes)}</td>
      <td className="tabular-nums">{l.nonVus ? <strong className="text-or-700">{nf.format(l.nonVus)}</strong> : 0}</td>
      <td className="tabular-nums">{nf.format(l.nouveaux)}</td>
      <td className="tabular-nums" title={l.tempsMesures ? `${nf.format(l.tempsMesures)} agent(s) mesuré(s)` : "Pas encore mesuré"}>
        {l.tempsMesures ? `${(l.tempsTotal! / l.tempsMesures / 60).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} min` : "—"}
      </td>
      <td>
        <Bouton variante="discret" chargement={enCours === (l.departement ?? "tout")} onClick={() => void excel(total ? undefined : l)} title="Excel : synthèse, agents non vus, tous les constats (avec ceux faits loin de la structure, à vérifier), temps passé par recenseur et par structure">
          <Download /> Excel
        </Bouton>
      </td>
    </tr>
  );
  return (
    <Carte titre={`Bilan : ${campagne.nom}`}>
      {erreur && <Alerte>{erreur}</Alerte>}
      {r.erreur ? (
        <Alerte>{r.erreur}</Alerte>
      ) : !r.donnees ? (
        <Chargement />
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] text-zinc-600">
            <strong>Vus</strong> : les agents pour qui une équipe a dit ce qu’elle constate (présent, absent, parti…). <strong>Non vus</strong> : aucune équipe ne les a vus : à vérifier en priorité (agent fictif, parti sans le dire, structure pas encore
            visitée). {r.donnees.total.ecolesSignalees ? `${r.donnees.total.ecolesSignalees} école(s) absentes de la liste ont été signalées par les équipes.` : ""}
          </p>
          <Tableau>
            <thead>
              <tr>
                <th>Département</th>
                <th title="Écoles, inspections, DDEPPSA, services et directions">Structures visitées</th>
                <th>Terminées</th>
                <th title="Fermées ou introuvables">Fermées</th>
                <th>Agents vus</th>
                <th>Présents</th>
                <th>Absents</th>
                <th title="Partis de l’école, ou inconnus ici">Partis / inconnus</th>
                <th>Décédés</th>
                <th>Non vus</th>
                <th>Ajoutés</th>
                <th title="Temps moyen passé sur un agent, mesuré par les tablettes">Temps / agent</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.donnees.lignes.map((l) => ligne(l))}
              {ligne(r.donnees.total, true)}
            </tbody>
          </Tableau>
        </div>
      )}
    </Carte>
  );
}

/** L'année scolaire qui commence l'année d'une date (rentrée en octobre : avant, l'année d'avant). */
function anneeScolaireDe(jour: string) {
  const [a, m] = jour.split("-").map(Number);
  const debut = m >= 9 ? a : a - 1;
  return `${debut}-${debut + 1}`;
}

function Edition({ campagne, fermer, apres }: { campagne: Campagne | null; fermer: () => void; apres: (message: string) => void }) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [nom, setNom] = useState(campagne?.nom ?? "");
  const [annee, setAnnee] = useState(String(campagne?.annee ?? new Date().getFullYear()));
  const [anneeScolaire, setAnneeScolaire] = useState(campagne ? (campagne.anneeScolaire ?? "") : anneeScolaireDe(aujourdhui));
  const [debut, setDebut] = useState(campagne?.debut?.slice(0, 10) ?? aujourdhui);
  const [fin, setFin] = useState(campagne?.fin?.slice(0, 10) ?? "");
  const [observation, setObservation] = useState(campagne?.observation ?? "");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const enregistrer = async () => {
    setErreur(null);
    setEnvoi(true);
    const corps = { nom, annee: Number(annee), anneeScolaire: anneeScolaire || null, debut, fin: fin || null, observation: observation || null };
    try {
      if (campagne) {
        await api.put(`/recensement/campagnes/${campagne.id}`, corps);
        apres(`« ${nom.trim()} » corrigé.`);
      } else {
        await api.post("/recensement/campagnes", corps);
        apres(`Recensement « ${nom.trim()} » ouvert : ce qui se fait au recensement est maintenant rangé sous lui.`);
      }
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Modale titre={campagne ? `Corriger « ${campagne.nom} »` : "Ouvrir un recensement"} ouverte fermer={fermer} large>
      <div className="space-y-4">
        {erreur && <Alerte>{erreur}</Alerte>}
        <Champ libelle="Nom du recensement *" aide="Comme on le dira dans les rapports : « Recensement général du personnel 2026 », « Recensement des enseignants du Pool »…">
          <Saisie value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Recensement général du personnel 2026" />
        </Champ>
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ libelle="Année *">
            <Saisie type="number" min={2000} max={2100} value={annee} onChange={(e) => setAnnee(e.target.value)} />
          </Champ>
          <Champ libelle="Année scolaire" aide="Sous la forme 2026-2027.">
            <Saisie value={anneeScolaire} onChange={(e) => setAnneeScolaire(e.target.value)} placeholder="2026-2027" />
          </Champ>
          <Champ libelle="Date de début *">
            <Saisie type="date" value={debut} onChange={(e) => setDebut(e.target.value)} />
          </Champ>
          <Champ libelle="Date de fin" aide="Facultative : on peut la fixer plus tard.">
            <Saisie type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
          </Champ>
        </div>
        <Champ libelle="Observation" aide="Facultative : le but, les départements concernés, la note qui l’a lancé…">
          <Zone rows={3} value={observation} onChange={(e) => setObservation(e.target.value)} />
        </Champ>
        <div className="flex justify-end gap-2">
          <Bouton onClick={fermer}>Annuler</Bouton>
          <Bouton variante="principal" chargement={envoi} disabled={envoi || nom.trim().length < 3 || !debut || !annee} onClick={() => void enregistrer()}>
            {campagne ? "Enregistrer" : "Ouvrir ce recensement"}
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}
