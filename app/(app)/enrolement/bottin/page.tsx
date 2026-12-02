"use client";

import { BadgeCheck, Download, FileSearch, GraduationCap, Loader2, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { fcfa, moisFr, nf, peutGerer } from "@/components/enrolement/volontaires";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Badge, Bouton, Carte, Champ, Chargement, Chiffre, ChoixMois, EnTete, Modale, Segments, Tableau, Vide, Zone, ZoneFichier, cx, useConfirmation } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

interface MoisBottin {
  mois: string;
  n: number;
  sources: string[];
  le: string;
}
interface Rapport {
  essai: boolean;
  mois: string;
  lues: number;
  enDoubleDansLeFichier: number;
  nouvelles: number;
  remplacees: number;
  dejaCeMois: number;
  colonnes: string[];
  sansMatricule: number;
  ignorees: string[];
  /** PDF de la Solde : date d'édition imprimée en tête (AAAA-MM-JJ). */
  editeLe?: string | null;
  /** Personnes encore payées par la bourse retrouvées dans ce fichier, par liste. */
  retrouves?: Record<string, { probables: number; aRegarder: number }>;
}
type Population = "VOLONTAIRE" | "COMMUNAUTAIRE";
const LISTES: { valeur: Population; seul: string; pluriel: string; icone: typeof Users }[] = [
  { valeur: "VOLONTAIRE", seul: "volontaire", pluriel: "Volontaires", icone: GraduationCap },
  { valeur: "COMMUNAUTAIRE", seul: "communautaire", pluriel: "Communautaires", icone: Users },
];
interface Resultat {
  volontaire: { id: string; nomComplet: string; dateNaissance: string | null; departement: string | null; etablissement: string | null; categorie: string | null; vague: string | null; population: string };
  ligne: { id: number; mois: string; matricule: string | null; nomComplet: string; dateNaissance: string | null; departement: string | null; grade: string | null; indice: number | null; brut: number | null };
  certitude: "PROBABLE" | "POSSIBLE";
  memeDepartement: boolean;
  memeNaissance: boolean;
  autres: number;
  /** Statut proposé au premier salaire (âges limites des Paramètres). */
  proposition: { statut: "FONCTIONNAIRE" | "CONTRACTUEL"; categorie: string | null; age: number | null; dateAge: string; ageLimite: number; explication: string };
}

const COLONNES: Record<string, string> = {
  nom: "Nom",
  prenom: "Prénom",
  matricule: "Matricule",
  naissance: "Date de naissance",
  departement: "Département",
  grade: "Grade",
  indice: "Indice",
  brut: "Salaire brut",
  banque: "Banque",
};
/** Chiffre pas encore connu (chargement) : une barre qui bat, jamais un « 0 » trompeur. */
const EnCalcul = () => <span className="inline-block h-7 w-20 animate-pulse rounded-lg bg-zinc-200 align-middle" aria-label="Chargement" />;
const dateFr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const moisPrecedent = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 7);
};

/**
 * Pointage du bottin de la solde : la bourse d'un volontaire s'arrête à son premier salaire (et non au
 * texte de la Fonction Publique). On importe le bottin du mois, le système retrouve les volontaires
 * encore payés qui y figurent, et on les sort du registre à la date de leur premier salaire.
 */
export default function PointageBottin() {
  const { profil } = useSession();
  const mois = useApi<MoisBottin[]>("/enrolement/bottin");
  const pointage = useApi<{ resultats: Resultat[]; enPoste: number; enPosteParPopulation?: Record<string, number>; lignes: number }>("/enrolement/bottin/pointage");
  const [population, setPopulation] = useState<Population>("VOLONTAIRE");
  const [moisImport, setMoisImport] = useState(moisPrecedent());
  const [rapport, setRapport] = useState<Rapport | null>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [filtre, setFiltre] = useState<"PROBABLE" | "POSSIBLE" | "TOUS">("PROBABLE");
  const [coches, setCoches] = useState<Set<string>>(new Set());
  // Statut choisi pour chaque volontaire coché (sinon : la proposition du système)
  const [statuts, setStatuts] = useState<Record<string, "FONCTIONNAIRE" | "CONTRACTUEL">>({});
  const [ecart, setEcart] = useState<Resultat | null>(null);
  // « Retirer ce bottin » : fenêtre qui dit ce qui est effacé et ce qui ne l'est pas
  const [retrait, setRetrait] = useState<MoisBottin | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();
  // Recalcul après un import ou une décision : les chiffres affichés ne sont plus à jour
  const [recalcul, setRecalcul] = useState(false);
  // Enregistrement en cours (passage en fonctionnaire, « pas la même personne ») : bouton bloqué, pas de double clic
  const [occupe, setOccupe] = useState<string | null>(null);
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;
  const gerer = peutGerer(profil.role);

  async function recalculer() {
    setRecalcul(true);
    try {
      pointage.setDonnees(await api.get<NonNullable<typeof pointage.donnees>>("/enrolement/bottin/pointage"));
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setRecalcul(false);
    }
  }

  async function importer(f: File, essai: boolean, m = moisImport) {
    setErreur(null);
    setEnvoi(true);
    try {
      const fd = new FormData();
      fd.append("fichier", f);
      const r = await api.post<Rapport>(`/enrolement/bottin/import?mois=${m}&essai=${essai ? 1 : 0}`, fd);
      setRapport(r);
      setFichier(essai ? f : null);
      if (!essai) {
        const t = (p: Population) => (r.retrouves?.[p]?.probables ?? 0) + (r.retrouves?.[p]?.aRegarder ?? 0);
        setMessage(
          `Bottin de ${moisFr(r.mois)} enregistré (${nf.format(r.nouvelles)} nouvelle(s) ligne(s)${r.remplacees ? `, ${nf.format(r.remplacees)} remplacée(s)` : ""}). Retrouvés dans ce fichier : ${nf.format(t("VOLONTAIRE"))} volontaire(s) et ${nf.format(t("COMMUNAUTAIRE"))} communautaire(s). Traitez-les ci-dessous, onglet par onglet.`,
        );
        if (!t("VOLONTAIRE") && t("COMMUNAUTAIRE")) setPopulation("COMMUNAUTAIRE");
        setRapport(null);
        mois.recharger();
        void recalculer();
      }
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  const tous = pointage.donnees?.resultats ?? [];
  const parListe = (p: Population) => tous.filter((r) => (r.volontaire.population === "COMMUNAUTAIRE" ? "COMMUNAUTAIRE" : "VOLONTAIRE") === p);
  const resultats = parListe(population);
  const visibles = resultats.filter((r) => filtre === "TOUS" || r.certitude === filtre);
  const probables = resultats.filter((r) => r.certitude === "PROBABLE").length;
  const liste = LISTES.find((l) => l.valeur === population)!;
  const enPoste = (p: Population) => pointage.donnees?.enPosteParPopulation?.[p] ?? 0;
  // Premier chargement ou recalcul après un import ou une décision : jamais de « 0 » trompeur
  const enCours = recalcul || (!pointage.donnees && !pointage.erreur);

  return (
    <div className="space-y-6">
      <EnTete
        titre="Pointage du bottin de la solde"
        sousTitre="La Solde envoie un seul fichier pour tout le monde. Le système y cherche nos volontaires et nos communautaires encore payés par la bourse : ceux qui ont reçu un matricule passent fonctionnaires (ou contractuels) et leur bourse s’arrête au mois précédant leur premier salaire."
      />
      <ol className="grid gap-3 sm:grid-cols-3">
        {[
          { n: 1, icone: <FileSearch />, titre: "Déposer le fichier de la Solde", texte: "PDF « Liste des agents pris en charge » ou Excel." },
          { n: 2, icone: <Users />, titre: "Vérifier les personnes retrouvées", texte: "Un onglet pour les volontaires, un pour les communautaires." },
          { n: 3, icone: <BadgeCheck />, titre: "Passer en fonctionnaire", texte: "Cocher puis valider : matricule, statut et fin de la bourse." },
        ].map((e) => (
          <li key={e.n} className="flex items-start gap-3 rounded-2xl bg-white p-4 shadow-doux">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-marque-50 text-marque-700 [&_svg]:size-4">{e.icone}</span>
            <div>
              <div className="text-[13px] font-semibold text-encre">
                {e.n}. {e.titre}
              </div>
              <div className="text-[12px] text-zinc-500">{e.texte}</div>
            </div>
          </li>
        ))}
      </ol>
      <Annonce fermer={() => setMessage(null)}>{message}</Annonce>
      {erreur && <Alerte>{erreur}</Alerte>}
      {pointage.erreur && !pointage.donnees && (
        <Alerte>
          Le pointage n’a pas pu être chargé : {pointage.erreur}{" "}
          <button type="button" className="font-semibold underline" onClick={() => pointage.recharger()}>
            Réessayer
          </button>
        </Alerte>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Chiffre icone={<GraduationCap />} libelle="Volontaires encore payés par la bourse" valeur={enCours ? <EnCalcul /> : nf.format(enPoste("VOLONTAIRE"))} detail={enCours ? "Recherche dans le bottin…" : `${nf.format(parListe("VOLONTAIRE").length)} retrouvé(s) dans le bottin`} />
        <Chiffre icone={<Users />} ton="jaune" libelle="Communautaires encore payés par la bourse" valeur={enCours ? <EnCalcul /> : nf.format(enPoste("COMMUNAUTAIRE"))} detail={enCours ? "Recherche dans le bottin…" : `${nf.format(parListe("COMMUNAUTAIRE").length)} retrouvé(s) dans le bottin`} />
        <Chiffre icone={<FileSearch />} ton="bleu" libelle="Personnes dans les bottins importés" valeur={enCours ? <EnCalcul /> : nf.format(pointage.donnees?.lignes ?? 0)} detail={!mois.donnees ? "Chargement…" : mois.donnees.length ? `${mois.donnees.length} mois importé(s)` : "Aucun bottin importé"} />
      </div>
      {enCours && (
        <div className="flex items-center gap-2 rounded-2xl bg-marque-50 px-4 py-3 text-[13px] text-marque-800" role="status">
          <Loader2 className="size-4 animate-spin" /> Comparaison du bottin avec les volontaires et les communautaires en cours… Les chiffres s’affichent dans quelques secondes.
        </div>
      )}

      <Carte titre="1. Déposer le fichier de la Solde">
        <p className="-mt-2 mb-4 text-[12px] text-zinc-500">
          Le PDF <strong>« Liste des agents pris en charge »</strong> se dépose tel quel. Un Excel convient aussi (nom, et matricule ou date de naissance). Plusieurs fichiers peuvent compléter le même mois.
        </p>
        <div className="mb-4 max-w-xs">
          <Champ libelle="Mois du premier salaire (mois payé par ce bottin)" aide="La bourse s’arrête à la fin du mois précédent. Pour le PDF de la Solde, le système lit sa date d’édition et vous prévient si elle ne correspond pas.">
            <ChoixMois value={moisImport} onChange={setMoisImport} />
          </Champ>
        </div>
        <ZoneFichier accept=".pdf,.xlsx" envoi={envoi} envoyer={(f) => importer(f, true)} libelleBouton="Vérifier le fichier" aide="PDF « Liste des agents pris en charge » de la Solde, ou fichier Excel (.xlsx)" />
        {rapport && (
          <div className="mt-4 space-y-3 rounded-2xl bg-zinc-50 p-4 text-[13px]">
            <div>
              <strong>{nf.format(rapport.lues)}</strong> personne(s) lue(s) pour {moisFr(rapport.mois)} : {nf.format(rapport.nouvelles)} nouvelle(s)
              {rapport.remplacees ? `, ${nf.format(rapport.remplacees)} déjà importée(s) ce mois (remplacée(s))` : ""}
              {rapport.enDoubleDansLeFichier ? `, ${nf.format(rapport.enDoubleDansLeFichier)} en double dans le fichier` : ""}
              {rapport.sansMatricule ? `, ${nf.format(rapport.sansMatricule)} sans matricule` : ""}.
            </div>
            <div className="text-[12px] text-zinc-600">Colonnes reconnues : {rapport.colonnes.map((c) => COLONNES[c] ?? c).join(", ")}.</div>
            {rapport.editeLe && (
              <div className="text-[12px] text-zinc-600">
                Le PDF a été <strong>édité le {dateFr(rapport.editeLe)}</strong> par la Solde.
              </div>
            )}
            {rapport.editeLe && rapport.editeLe.slice(0, 7) !== rapport.mois && (
              <Alerte ton="jaune">
                <div className="space-y-2">
                  <p>
                    Vous avez choisi <strong>{moisFr(rapport.mois)}</strong>, mais ce PDF a été édité en <strong>{moisFr(rapport.editeLe.slice(0, 7))}</strong>. Le mois choisi est celui du premier salaire : la bourse
                    s’arrêtera à la fin du mois précédent. Vérifiez le bon mois avant d’enregistrer.
                  </p>
                  <Bouton
                    disabled={!fichier || envoi}
                    onClick={() => {
                      const m = rapport.editeLe!.slice(0, 7);
                      setMoisImport(m);
                      if (fichier) void importer(fichier, true, m);
                    }}
                  >
                    Prendre {moisFr(rapport.editeLe.slice(0, 7))}
                  </Bouton>
                </div>
              </Alerte>
            )}
            {rapport.retrouves && (
              <div className="grid gap-2 sm:grid-cols-2">
                {LISTES.map((l) => {
                  const r = rapport.retrouves?.[l.valeur] ?? { probables: 0, aRegarder: 0 };
                  const Icone = l.icone;
                  return (
                    <div key={l.valeur} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-doux">
                      <Icone className={cx("size-5 shrink-0", l.valeur === "COMMUNAUTAIRE" ? "text-or-700" : "text-marque-700")} />
                      <div>
                        <div className="text-[13px]">
                          <strong className="text-base tabular-nums">{nf.format(r.probables + r.aRegarder)}</strong> {l.pluriel.toLowerCase()} encore payé(s) par la bourse
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {nf.format(r.probables)} probable(s) · {nf.format(r.aRegarder)} à regarder
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {!!rapport.ignorees.length && <div className="text-[12px] text-zinc-500">Lignes ignorées (titres, totaux) : {rapport.ignorees.join(" · ")}</div>}
            <Bouton variante="principal" disabled={!fichier || envoi} onClick={() => fichier && importer(fichier, false)}>
              <Download /> Enregistrer ce bottin
            </Bouton>
          </div>
        )}
        {!!mois.donnees?.length && (
          <div className="mt-5">
            <div className="mb-2 text-xs font-medium text-zinc-500">Bottins déjà importés</div>
            <ul className="divide-y divide-zinc-100 text-[13px]">
              {mois.donnees.map((m) => (
                <li key={m.mois} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="w-36 font-medium">{moisFr(m.mois)}</span>
                  <span className="text-zinc-600">{nf.format(m.n)} personne(s)</span>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-400">{m.sources.join(", ")}</span>
                  {gerer && (
                    <Bouton variante="discret" onClick={() => setRetrait(m)} title="Efface ce fichier importé (pour le remplacer par un fichier corrigé)">
                      <Trash2 /> Retirer ce bottin
                    </Bouton>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Carte>

      <Carte titre="2. Personnes retrouvées dans le bottin">
        <div className="-mt-1 mb-4 grid gap-3 sm:grid-cols-2" role="tablist">
          {LISTES.map((l) => {
            const n = parListe(l.valeur);
            const actif = population === l.valeur;
            const Icone = l.icone;
            return (
              <button
                key={l.valeur}
                type="button"
                role="tab"
                aria-selected={actif}
                onClick={() => {
                  setPopulation(l.valeur);
                  setCoches(new Set());
                }}
                className={cx(
                  "flex items-center gap-3 rounded-2xl border-2 p-4 text-left transition-all",
                  actif ? "border-marque-500 bg-marque-50/60 shadow-doux" : "border-zinc-100 bg-white hover:border-marque-200",
                )}
              >
                <span className={cx("flex size-11 shrink-0 items-center justify-center rounded-full [&_svg]:size-5", l.valeur === "COMMUNAUTAIRE" ? "bg-or-50 text-or-700" : "bg-marque-100 text-marque-700")}>
                  <Icone />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-encre">{l.pluriel}</span>
                  <span className="block text-[12px] text-zinc-500">
                    {enCours ? "Recherche en cours…" : `${nf.format(n.length)} retrouvé(s) · ${nf.format(n.filter((r) => r.certitude === "PROBABLE").length)} probable(s)`}
                  </span>
                </span>
                <span className={cx("rounded-full px-3 py-1 text-lg font-semibold tabular-nums", actif ? "bg-marque-600 text-white" : "bg-zinc-100 text-zinc-600")}>
                  {enCours ? <Loader2 className="my-1 size-5 animate-spin" /> : nf.format(n.length)}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Segments
            valeur={filtre}
            changer={(v) => {
              setFiltre(v);
              setCoches(new Set());
            }}
            options={[
              { valeur: "PROBABLE", libelle: `Probables (${probables})` },
              { valeur: "POSSIBLE", libelle: `À regarder (${resultats.length - probables})` },
              { valeur: "TOUS", libelle: `Tous (${resultats.length})` },
            ]}
          />
          <span className="text-[12px] text-zinc-500">
            <Badge ton="vert">probable</Badge> même nom + même date ou même département · <Badge ton="jaune">à regarder</Badge> nom proche seulement
          </span>
        </div>
        {enCours ? (
          <Chargement texte="Recherche des volontaires et des communautaires dans le bottin…" />
        ) : !visibles.length ? (
          <Vide>
            {!mois.donnees?.length
              ? "Déposez d’abord un fichier de la Solde (étape 1)."
              : resultats.length
                ? "Aucune personne dans ce filtre : regardez « À regarder » ou « Tous »."
                : `Aucun ${liste.seul} encore payé par la bourse n’est retrouvé dans les bottins importés.`}
          </Vide>
        ) : (
          <>
            <Tableau>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      className="size-4 accent-marque-600"
                      checked={visibles.every((r) => coches.has(r.volontaire.id))}
                      onChange={(e) => setCoches(new Set(e.target.checked ? visibles.map((r) => r.volontaire.id) : []))}
                    />
                  </th>
                  <th>{liste.pluriel.slice(0, -1)} (notre registre)</th>
                  <th>Dans le fichier de la Solde</th>
                  <th>Premier salaire</th>
                  <th>Devient</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibles.map((r) => (
                  <tr key={r.volontaire.id}>
                    <td>
                      <input
                        type="checkbox"
                        className="size-4 accent-marque-600"
                        checked={coches.has(r.volontaire.id)}
                        onChange={(e) => {
                          const n = new Set(coches);
                          if (e.target.checked) n.add(r.volontaire.id);
                          else n.delete(r.volontaire.id);
                          setCoches(n);
                        }}
                      />
                    </td>
                    <td>
                      <div className="font-medium">{r.volontaire.nomComplet}</div>
                      <div className="text-[11px] text-zinc-500">
                        {dateFr(r.volontaire.dateNaissance)} · {r.volontaire.departement ?? "—"}
                        {r.volontaire.etablissement && ` · ${r.volontaire.etablissement}`}
                        {r.volontaire.vague && ` · ${r.volontaire.vague}`}
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{r.ligne.nomComplet}</span>
                        <Badge ton={r.certitude === "PROBABLE" ? "vert" : "jaune"}>{r.certitude === "PROBABLE" ? "probable" : "à regarder"}</Badge>
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {r.ligne.matricule ? `Matricule ${r.ligne.matricule}` : "Sans matricule"} · {dateFr(r.ligne.dateNaissance)}
                        {r.memeNaissance && " (même date)"} · {r.ligne.departement ?? "—"}
                        {r.memeDepartement && " (même département)"}
                        {r.ligne.indice && ` · indice ${r.ligne.indice}`}
                        {r.ligne.brut && ` · ${fcfa(r.ligne.brut)}`}
                        {r.autres > 0 && ` · ${r.autres} autre(s) homonyme(s) dans le bottin`}
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      {moisFr(r.ligne.mois)}
                      <div className="text-[11px] text-zinc-500">bourse jusqu’au mois d’avant</div>
                    </td>
                    <td className="min-w-48">
                      <select
                        aria-label="Statut dans la base du personnel"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-[12px] font-medium"
                        value={statuts[r.volontaire.id] ?? r.proposition.statut}
                        onChange={(e) => setStatuts({ ...statuts, [r.volontaire.id]: e.target.value as "FONCTIONNAIRE" | "CONTRACTUEL" })}
                      >
                        <option value="FONCTIONNAIRE">Fonctionnaire</option>
                        <option value="CONTRACTUEL">Contractuel</option>
                      </select>
                      <div className="mt-1 text-[11px] leading-snug text-zinc-500">
                        {statuts[r.volontaire.id] && statuts[r.volontaire.id] !== r.proposition.statut ? "Changé à la main. " : "Proposé : "}
                        {r.proposition.explication}
                      </div>
                    </td>
                    <td>
                      <Bouton variante="discret" onClick={() => setEcart(r)}>
                        Pas la même personne
                      </Bouton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
            {gerer ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Bouton
                  variante="principal"
                  disabled={!coches.size || !!occupe}
                  onClick={async () => {
                    const choix = visibles
                      .filter((r) => coches.has(r.volontaire.id))
                      .map((r) => ({ volontaireId: r.volontaire.id, ligneId: r.ligne.id, statut: statuts[r.volontaire.id] ?? r.proposition.statut }));
                    const contractuels = choix.filter((c) => c.statut === "CONTRACTUEL").length;
                    if (
                      !(await demander(
                        `${choix.length} ${liste.seul}(s) : ${choix.length - contractuels} deviennent fonctionnaires et ${contractuels} contractuels, avec leur matricule. Ils sortent du registre et leur bourse s’arrête au mois précédant leur premier salaire. Confirmer ?`,
                        "Valider",
                      ))
                    )
                      return;
                    setErreur(null);
                    setOccupe(`Enregistrement de ${choix.length} ${liste.seul}(s)…`);
                    try {
                      const res = await api.post<{ sortis: number; erreurs: string[] }>("/enrolement/bottin/sortie", { choix });
                      setMessage(`${res.sortis} ${liste.seul}(s) passé(s) en fonctionnaire ou contractuel et sorti(s) du registre.${res.erreurs.length ? ` Problèmes : ${res.erreurs.join(" · ")}` : ""}`);
                      setCoches(new Set());
                      void recalculer();
                    } catch (e) {
                      setErreur((e as Error).message);
                    } finally {
                      setOccupe(null);
                    }
                  }}
                >
                  {occupe ? <Loader2 className="animate-spin" /> : <BadgeCheck />} {occupe ?? `Passer en fonctionnaire ou contractuel (${coches.size})`}
                </Bouton>
                {!profil.compteVide && (
                  <span className="text-[12px] text-zinc-500">
                    Ensuite, préparez la bourse du mois (
                    <Link href="/enrolement/bourse" className="font-medium text-marque-700 hover:underline">
                      Bourse mensuelle
                    </Link>
                    ).
                  </span>
                )}
              </div>
            ) : (
              <p className="mt-4 text-[12px] text-zinc-500">Le passage en fonctionnaire est fait par le chef de service, le directeur, le DG ou le profil « Pointage du bottin ».</p>
            )}
          </>
        )}
      </Carte>

      <Modale titre={retrait ? `Retirer le bottin de ${moisFr(retrait.mois)} ?` : ""} ouverte={!!retrait} fermer={() => setRetrait(null)}>
        {retrait && (
          <div className="space-y-3 text-[13px] leading-relaxed text-zinc-600">
            <p>
              <strong>À quoi ça sert :</strong> effacer un fichier importé par erreur (mauvais mois, mauvais fichier, fichier incomplet), pour importer ensuite le bon.
            </p>
            <p>Ce qui est effacé :</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                les <strong>{nf.format(retrait.n)} personne(s)</strong> lues dans le bottin de {moisFr(retrait.mois)} ({retrait.sources.join(", ")}) ;
              </li>
              <li>elles ne seront plus proposées dans « Personnes retrouvées dans le bottin ».</li>
            </ul>
            <p>Ce qui ne change pas :</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>les volontaires et communautaires déjà <strong>sortis du registre</strong> restent sortis, et leur fiche du personnel garde son statut et son matricule ;</li>
              <li>le registre, les bourses déjà préparées ou payées et les autres mois du bottin.</li>
            </ul>
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Bouton onClick={() => setRetrait(null)}>Garder ce bottin</Bouton>
          <Bouton
            variante="danger"
            onClick={async () => {
              if (!retrait) return;
              try {
                await api.delete(`/enrolement/bottin/${retrait.mois}`);
                setMessage(`Bottin de ${moisFr(retrait.mois)} retiré.`);
              } catch (e) {
                setErreur((e as Error).message);
              }
              setRetrait(null);
              mois.recharger();
              void recalculer();
            }}
          >
            <Trash2 /> Retirer ce bottin
          </Bouton>
        </div>
      </Modale>
      <Modale titre="Pas la même personne" ouverte={!!ecart} fermer={() => setEcart(null)}>
        <p className="mb-3 text-[13px] text-zinc-600">
          {ecart?.volontaire.nomComplet} ne sera plus proposé, sauf s’il est retrouvé dans un bottin importé plus tard. Dites ce que vous avez vérifié.
        </p>
        <Zone value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. dates de naissance différentes, homonyme d’un autre département" />
        <div className="mt-5 flex justify-end gap-2">
          <Bouton onClick={() => setEcart(null)}>Annuler</Bouton>
          <Bouton
            variante="principal"
            disabled={!!occupe || note.trim().length < 5}
            onClick={async () => {
              setErreur(null);
              setOccupe("Enregistrement…");
              try {
                await api.post(`/enrolement/bottin/ecart/${ecart!.volontaire.id}`, { note });
                setEcart(null);
                setNote("");
                void recalculer();
              } catch (e) {
                setErreur((e as Error).message);
                setEcart(null);
              } finally {
                setOccupe(null);
              }
            }}
          >
            {occupe ? (
              <>
                <Loader2 className="animate-spin" /> {occupe}
              </>
            ) : (
              "Confirmer"
            )}
          </Bouton>
        </div>
      </Modale>
      {confirmation}
    </div>
  );
}
