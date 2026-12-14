"use client";

import { CircleCheck, CircleHelp, CircleX, Download, FileSpreadsheet, FolderOpen, Hourglass, RefreshCw, Trash2, UserSearch, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Alerte, Badge, Bouton, Carte, Chiffre, Saisie, Segments, Tableau, useConfirmation } from "@/components/ui";
import { api } from "@/lib/api";

type Decision = "NON" | "OUI" | "A_VERIFIER";

interface Ligne {
  feuille: string;
  ligne: number;
  nom: string;
  naissance: string | null;
  age: number | null;
  situation: string;
  groupe: string;
  decision: Decision;
  recrutable: string;
  surete: string;
  bases: string[];
  detail: string[];
  homonymes: string[];
  /** Les autres colonnes du fichier sur cette ligne. */
  valeurs?: Record<string, string>;
}

interface Resultat {
  id: number;
  nomFichier: string;
  creePar: string | null;
  creeLe: string;
  verifieLe: string;
  feuilles: { nom: string; ligneEntete: number; dateDeNaissance: boolean }[];
  bases: { nom: string; fiches: number }[];
  annee: number;
  personnes: number;
  non: number;
  oui: number;
  aVerifier: number;
  plusDe45: number;
  synthese: { decision: Decision; groupe: string; personnes: number }[];
  colonnes?: string[];
  lignes: Ligne[];
}

interface Gardee {
  id: number;
  nomFichier: string;
  personnes: number;
  non: number;
  oui: number;
  aVerifier: number;
  creePar: string | null;
  creeLe: string;
  verifieLe: string;
}

const nf = new Intl.NumberFormat("fr-FR");
const TON: Record<Decision, "rouge" | "vert" | "jaune"> = { NON: "rouge", OUI: "vert", A_VERIFIER: "jaune" };
const LIBELLE: Record<Decision, string> = { NON: "Non", OUI: "Oui", A_VERIFIER: "À vérifier" };
const date = (d: string | null) => (d ? d.split("-").reverse().join("/") : "date ?");
const quand = (d: string) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const PAGE = 100;

/**
 * Qui peut être recruté (14/12/2026) : un fichier Excel, chaque personne cherchée dans toutes les
 * bases (personnel, recrutés, volontaires et communautaires, enrôlés, bourse). Pour chacune : sa
 * situation et si elle peut être recrutée. Aucune base n'est modifiée ; la vérification est gardée :
 * on la retrouve en revenant, on la refait quand les bases ont changé, on la supprime.
 */
export function QuiPeutEtreRecrute() {
  const [fichier, setFichier] = useState<File | null>(null);
  const [masquees, setMasquees] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [prepare, setPrepare] = useState(false);
  const [refait, setRefait] = useState(false);
  const [ouverture, setOuverture] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [gardees, setGardees] = useState<Gardee[] | null>(null);
  const [r, setR] = useState<Resultat | null>(null);
  const [filtre, setFiltre] = useState<Decision | "TOUS" | "PLUS45">("TOUS");
  const [groupe, setGroupe] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [page, setPage] = useState(1);
  const champ = useRef<HTMLInputElement>(null);
  const [fenetre, confirmer] = useConfirmation();

  const remettre = () => {
    setFiltre("TOUS");
    setGroupe(null);
    setRecherche("");
    setPage(1);
  };

  async function ouvrir(id: number) {
    setOuverture(true);
    setErreur(null);
    try {
      setR(await api.get<Resultat>(`/rapprochement/recrutables/${id}`));
      remettre();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOuverture(false);
    }
  }

  // En revenant sur la page : la liste des vérifications gardées, la plus récente ouverte
  useEffect(() => {
    let actif = true;
    api
      .get<Gardee[]>("/rapprochement/recrutables")
      .then((l) => {
        if (!actif) return;
        setGardees(l);
        if (l[0]) void ouvrir(l[0].id);
      })
      .catch((e: Error) => actif && setErreur(e.message));
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recharger = () => api.get<Gardee[]>("/rapprochement/recrutables").then(setGardees);

  async function verifier() {
    if (!fichier) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const fd = new FormData();
      fd.append("fichiers", fichier);
      fd.append("masquees", masquees ? "1" : "0");
      setR(await api.post<Resultat>("/rapprochement/recrutables", fd));
      remettre();
      setFichier(null);
      await recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }

  async function reverifier() {
    if (!r) return;
    setRefait(true);
    setErreur(null);
    try {
      setR(await api.post<Resultat>(`/rapprochement/recrutables/${r.id}/reverifier`));
      await recharger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setRefait(false);
    }
  }

  async function excel() {
    if (!r) return;
    setPrepare(true);
    try {
      const nom = r.nomFichier.replace(/\.xlsx$/i, "");
      await api.telecharger(`/rapprochement/recrutables/${r.id}/excel`, `${nom} - vérification ${new Date(r.verifieLe).toLocaleDateString("fr-FR").replaceAll("/", "-")}.xlsx`);
    } catch (e) {
      setErreur(`Le fichier n’a pas pu être préparé : ${(e as Error).message}`);
    } finally {
      setPrepare(false);
    }
  }

  async function supprimer(g: { id: number; nomFichier: string }) {
    if (!(await confirmer(`Supprimer la vérification de « ${g.nomFichier} » ? Le fichier gardé et son résultat sont effacés ; aucune base n’est touchée.`, "Oui, supprimer"))) return;
    try {
      await api.delete(`/rapprochement/recrutables/${g.id}`);
      if (r?.id === g.id) setR(null);
      await recharger();
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  const colonnes = r?.colonnes ?? [];
  const q = recherche.trim().toUpperCase();
  const lignes = (r?.lignes ?? []).filter(
    (l) =>
      (filtre === "TOUS" || (filtre === "PLUS45" ? l.decision !== "NON" && (l.age ?? 0) > 45 : l.decision === filtre)) &&
      (!groupe || l.groupe === groupe) &&
      (!q || l.nom.toUpperCase().includes(q) || Object.values(l.valeurs ?? {}).some((v) => v.toUpperCase().includes(q))),
  );
  const pages = Math.max(1, Math.ceil(lignes.length / PAGE));
  const choisir = (f: Decision | "TOUS" | "PLUS45", g: string | null = null) => {
    setFiltre(f);
    setGroupe(g);
    setPage(1);
  };

  return (
    <div className="space-y-5">
      {fenetre}
      <Carte titre="Qui peut être recruté ?">
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-zinc-600">
            Déposez <strong>un fichier Excel</strong> avec une colonne « Noms et prénoms » (et de préférence « Date de naissance »). Chaque personne est cherchée dans{" "}
            <strong>toutes les bases</strong> : personnel, recrutés, volontaires et communautaires, enrôlés, bourse. Vous voyez qui est <strong>déjà recruté</strong>{" "}
            (affecté, en attente de texte), qui est <strong>volontaire ou communautaire pas encore recruté</strong>, et qui est <strong>inconnu</strong>. La règle
            d’âge est appliquée. Aucune base n’est modifiée ; <strong>la vérification est gardée</strong> : vous la retrouvez ci-dessous en revenant.
          </p>
          <input
            ref={champ}
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={(e) => {
              setFichier(e.target.files?.[0] ?? null);
              setErreur(null);
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            {fichier ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 py-1.5 pr-1.5 pl-3 text-[12px]">
                <FileSpreadsheet className="size-3.5 text-marque-600" />
                {fichier.name}
                <button type="button" title="Retirer ce fichier" className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-rouge-600" onClick={() => setFichier(null)}>
                  <X className="size-3.5" />
                </button>
              </span>
            ) : (
              <Bouton onClick={() => champ.current?.click()}>
                <FileSpreadsheet /> Choisir un nouveau fichier
              </Bouton>
            )}
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" className="size-4 accent-marque-600" checked={masquees} onChange={(e) => setMasquees(e.target.checked)} />
              Lire aussi les feuilles masquées
            </label>
            <div className="ml-auto">
              <Bouton variante="principal" chargement={envoi} disabled={!fichier} onClick={verifier}>
                <UserSearch /> {envoi ? "Vérification dans toutes les bases…" : "Vérifier"}
              </Bouton>
            </div>
          </div>
          {erreur && <Alerte>{erreur}</Alerte>}
        </div>
      </Carte>

      {gardees && gardees.length > 0 && (
        <Carte titre={`Vérifications gardées (${gardees.length})`}>
          <Tableau>
            <thead>
              <tr>
                <th>Fichier</th>
                <th>Vérifié le</th>
                <th className="text-right">Personnes</th>
                <th className="text-right">Non</th>
                <th className="text-right">Oui</th>
                <th className="text-right">À vérifier</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {gardees.map((g) => (
                <tr key={g.id} className={g.id === r?.id ? "bg-marque-50/60" : "cursor-pointer"} onClick={() => g.id !== r?.id && void ouvrir(g.id)}>
                  <td>
                    <div className="font-medium text-encre">{g.nomFichier}</div>
                    {g.creePar && <div className="text-[12px] text-zinc-500">par {g.creePar}</div>}
                  </td>
                  <td className="text-[12px]">{quand(g.verifieLe)}</td>
                  <td className="text-right tabular-nums">{nf.format(g.personnes)}</td>
                  <td className="text-right text-rouge-700 tabular-nums">{nf.format(g.non)}</td>
                  <td className="text-right text-vert-700 tabular-nums">{nf.format(g.oui)}</td>
                  <td className="text-right text-or-700 tabular-nums">{nf.format(g.aVerifier)}</td>
                  <td className="text-right whitespace-nowrap">
                    {g.id === r?.id ? (
                      <span className="text-[12px] font-medium text-marque-700">Ouverte</span>
                    ) : (
                      <Bouton variante="discret" chargement={ouverture} onClick={() => void ouvrir(g.id)}>
                        <FolderOpen /> Ouvrir
                      </Bouton>
                    )}
                    <button
                      type="button"
                      title="Supprimer cette vérification"
                      className="ml-1 rounded p-1.5 text-zinc-400 hover:bg-rouge-50 hover:text-rouge-600"
                      onClick={(e) => {
                        e.stopPropagation();
                        void supprimer(g);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </Carte>
      )}

      {r && (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3">
            <FileSpreadsheet className="size-5 text-marque-600" />
            <div className="min-w-64 flex-1">
              <div className="font-semibold text-encre">{r.nomFichier}</div>
              <div className="text-[12px] text-zinc-500">
                Vérifié le {quand(r.verifieLe)}
                {r.creePar ? ` · importé par ${r.creePar}` : ""} · {nf.format(r.personnes)} personne(s) lue(s) dans{" "}
                {r.feuilles.map((f) => `« ${f.nom} » (en-tête ligne ${f.ligneEntete}${f.dateDeNaissance ? "" : ", sans date de naissance"})`).join(", ")}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
            <Bouton chargement={refait} onClick={reverifier} title="Refaire la vérification du même fichier avec les bases d’aujourd’hui">
              <RefreshCw /> {refait ? "Vérification…" : "Revérifier avec les bases d’aujourd’hui"}
            </Bouton>
            <Bouton chargement={prepare} onClick={excel}>
              <Download /> Télécharger l’Excel
            </Bouton>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Chiffre libelle="Ne peuvent pas être recrutés" valeur={nf.format(r.non)} ton="rouge" icone={<CircleX />} detail="déjà recrutés ou agents de l’État" onClick={() => choisir("NON")} />
            <Chiffre libelle="Peuvent être recrutés" valeur={nf.format(r.oui)} ton="vert" icone={<CircleCheck />} detail="volontaires, communautaires, inconnus" onClick={() => choisir("OUI")} />
            <Chiffre libelle="À vérifier" valeur={nf.format(r.aVerifier)} ton="jaune" icone={<CircleHelp />} detail="nom écrit autrement" onClick={() => choisir("A_VERIFIER")} />
            <Chiffre libelle="Plus de 45 ans" valeur={nf.format(r.plusDe45)} ton="jaune" icone={<Hourglass />} detail={`au 31/12/${r.annee} : contentieux`} onClick={() => choisir("PLUS45")} />
          </div>

          <Carte titre="Situation dans le système">
            <Tableau>
              <thead>
                <tr>
                  <th>Peut être recruté ?</th>
                  <th>Situation</th>
                  <th className="text-right">Personnes</th>
                </tr>
              </thead>
              <tbody>
                {r.synthese.map((s) => (
                  <tr key={`${s.decision}|${s.groupe}`} className="cursor-pointer" onClick={() => choisir(s.decision, s.groupe)}>
                    <td>
                      <Badge ton={TON[s.decision]}>{LIBELLE[s.decision]}</Badge>
                    </td>
                    <td>{s.groupe}</td>
                    <td className="text-right font-semibold tabular-nums">{nf.format(s.personnes)}</td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
            <p className="mt-2 text-[12px] text-zinc-500">
              Bases consultées : {r.bases.filter((b) => b.fiches).map((b) => `${b.nom} ${nf.format(b.fiches)}`).join(" · ")}.
            </p>
          </Carte>

          <Carte titre={groupe ?? (filtre === "TOUS" ? "Toutes les personnes" : filtre === "PLUS45" ? "Plus de 45 ans" : `Peut être recruté : ${LIBELLE[filtre]}`)}>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <Segments
                valeur={filtre}
                options={[
                  { valeur: "TOUS", libelle: `Tous (${nf.format(r.personnes)})` },
                  { valeur: "NON", libelle: `Non (${nf.format(r.non)})` },
                  { valeur: "OUI", libelle: `Oui (${nf.format(r.oui)})` },
                  { valeur: "A_VERIFIER", libelle: `À vérifier (${nf.format(r.aVerifier)})` },
                ]}
                changer={(v) => choisir(v)}
              />
              <Saisie className="w-64" placeholder="Rechercher (nom, école, diplôme…)" value={recherche} onChange={(e) => { setRecherche(e.target.value); setPage(1); }} />
              <span className="text-[12px] text-zinc-500">{nf.format(lignes.length)} personne(s)</span>
            </div>
            <Tableau>
              <thead>
                <tr>
                  <th>Ligne</th>
                  <th>Nom et naissance</th>
                  <th>Peut être recruté ?</th>
                  <th className="min-w-72">Situation dans le système</th>
                  {colonnes.map((c) => (
                    <th key={c} className="whitespace-nowrap">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lignes.slice((page - 1) * PAGE, page * PAGE).map((l) => (
                  <tr key={`${l.feuille}-${l.ligne}`} className="align-top">
                    <td className="text-[12px] text-zinc-400">
                      {r.feuilles.length > 1 ? `${l.feuille} · ` : ""}
                      {l.ligne}
                    </td>
                    <td className="min-w-48">
                      <div className="font-medium text-encre">{l.nom}</div>
                      <div className="text-[12px] text-zinc-500">
                        {date(l.naissance)}
                        {l.age !== null ? ` · ${l.age} ans` : ""}
                      </div>
                    </td>
                    <td>
                      <Badge ton={TON[l.decision]}>{l.recrutable}</Badge>
                    </td>
                    <td className="text-[12px]">
                      <div className="text-[13px] text-encre">{l.situation}</div>
                      {l.surete && <div className="text-zinc-500">{l.surete}</div>}
                      {l.detail.map((d, k) => (
                        <div key={k} className="text-zinc-400">
                          {d}
                        </div>
                      ))}
                      {l.homonymes.length > 0 && <div className="text-or-700">Homonymes (autre date) : {l.homonymes.join(" ; ")}</div>}
                    </td>
                    {colonnes.map((c) => (
                      <td key={c} className="text-[12px] whitespace-nowrap">
                        {l.valeurs?.[c] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Tableau>
            {colonnes.length > 0 && <p className="mt-2 text-[12px] text-zinc-500">Les colonnes du fichier sont à droite : faites défiler le tableau vers la droite.</p>}
            {pages > 1 && (
              <div className="mt-3 flex items-center justify-end gap-2 text-[12px]">
                <Bouton variante="discret" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Précédent
                </Bouton>
                <span>
                  Page {page} / {pages}
                </span>
                <Bouton variante="discret" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                  Suivant
                </Bouton>
              </div>
            )}
          </Carte>
        </>
      )}
    </div>
  );
}
