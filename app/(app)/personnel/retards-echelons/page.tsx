"use client";

import { FileSpreadsheet, FileText, Printer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Badge, Bouton, Carte, Chargement, Chiffre, EnTete, Liste, Saisie, Segments, Tableau, Vide, cx } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

interface Ligne {
  id: number;
  numeroFiche: string | null;
  nomComplet: string;
  matricule: string | null;
  statut: string;
  categorie: string | null;
  echelle: string | null;
  grade: string | null;
  departement: string | null;
  structure: string | null;
  cycle: string | null;
  echelon: number | null;
  echelonLibelle: string;
  depuis: string;
  origine: "DERNIER" | "ENTREE";
  dus: number;
  echelonTheorique: number | null;
  echelonTheoriqueLibelle: string;
  echeances: string[];
  dateManquante: boolean;
}
interface Reponse {
  reference: string;
  total: number;
  echelonsDus: number;
  dateManquante: number;
  parAttendu: { k: string; n: number }[];
  parCategorie: { k: string; n: number }[];
  parDepartement: { k: string; n: number }[];
  lignes: Ligne[];
}

const nf = new Intl.NumberFormat("fr-FR");
const dateFr = (d: string) => d.split("-").reverse().join("/");
const CYCLES = [
  { valeur: "PRESCOLAIRE", libelle: "Préscolaire" },
  { valeur: "PRIMAIRE", libelle: "Primaire" },
  { valeur: "COLLEGE", libelle: "Collège" },
  { valeur: "LYCEE", libelle: "Lycée" },
  { valeur: "ALPHABETISATION", libelle: "Alphabétisation" },
];
const PAGE = 200;

/**
 * Échelons en retard (réunion DG du 27/10/2026) : les fonctionnaires et contractuels qui auraient dû
 * avancer, pour préparer la commission administrative paritaire (révision de carrière) sans demander
 * de dossier aux agents. Classés par échelon attendu (DG, 28/10/2026 : la commission traite ensemble
 * ceux qui passent au même échelon), comptés par année (l'échelon de l'année est acquis au 31/12).
 */
const eme = (n: number | string) => (String(n) === "1" ? "1er" : `${n}e`);
/** « 5 » → « 5e échelon » ; « HC 2 » → « 2e échelon hors classe » (après le 16e, DG 29/10/2026) */
const echelonEnClair = (k: string) => (k.startsWith("HC ") ? `${eme(k.slice(3))} échelon hors classe` : `${eme(k)} échelon`);
function RetardsEchelons() {
  const { profil, refs } = useSession();
  const annee = new Date().getFullYear();
  const [f, setF] = useState({ annee: "", departement: "", categorie: "", cycle: "", attendu: "", statut: "", recherche: "" });
  const [page, setPage] = useState(1);
  const ouvert = peut.traiter(profil.role) || profil.role === "DDEPPSA" || accesDonne(profil);
  const filtre = qs(f);
  const r = useApi<Reponse>(ouvert ? `/recensement/retards-echelons${filtre}` : null);
  const [erreur, setErreur] = useState<string | null>(null);
  const maj = (k: keyof typeof f, v: string) => {
    setF({ ...f, [k]: v });
    setPage(1);
  };
  const exporter = (format: "excel" | "word") =>
    api.telecharger(`/recensement/retards-echelons/${format}${filtre}`, `Échelons en retard.${format === "excel" ? "xlsx" : "docx"}`).catch((e: Error) => setErreur(e.message));

  if (!ouvert) return <Alerte>Accès réservé à la DGRHAS et aux DDEPPSA.</Alerte>;
  const d = r.donnees;
  const visibles = d?.lignes.slice(0, page * PAGE) ?? [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-[13px] text-zinc-500">
          Les fonctionnaires (une promotion tous les 2 ans) et les contractuels (un avancement tous les 2 ans et 4 mois) qui auraient dû avancer, d’après la date de leur dernière promotion, leur échelon
          et leur échelle : la révision de carrière en commission administrative paritaire, sans demander de dossier aux agents.
        </p>
          <div className="no-print flex flex-wrap gap-2">
            <Bouton onClick={() => exporter("excel")}>
              <FileSpreadsheet /> Excel
            </Bouton>
            <Bouton onClick={() => exporter("word")}>
              <FileText /> Word
            </Bouton>
            <Bouton onClick={() => window.open(`/impression/retards-echelons${filtre}`, "_blank")} title="Liste imprimable : en-tête du ministère, pages numérotées, signature du Directeur général">
              <Printer /> Imprimer / PDF
            </Bouton>
          </div>
      </div>
      {erreur && <Alerte>{erreur}</Alerte>}

      <Carte className="no-print">
        <div className="grid gap-3 md:grid-cols-4">
          <Liste
            aria-label="Situation au"
            value={f.annee}
            onChange={(e) => maj("annee", e.target.value)}
            vide="Situation aujourd’hui"
            options={[annee, annee + 1, annee + 2].map((a) => ({ valeur: String(a), libelle: `Situation au 31/12/${a}` }))}
          />
          <Liste aria-label="Département" value={f.departement} onChange={(e) => maj("departement", e.target.value)} vide="Tous les départements" options={refs.departements.map((x) => ({ valeur: String(x.id), libelle: x.nom }))} />
          <Liste
            aria-label="Catégorie"
            value={f.categorie}
            onChange={(e) => maj("categorie", e.target.value)}
            vide="Toutes les catégories"
            options={["I", "II", "III", "HORS_CATEGORIE"].map((x) => ({ valeur: x, libelle: x === "HORS_CATEGORIE" ? "Hors catégorie" : `Catégorie ${x}` }))}
          />
          <Liste aria-label="Cycle" value={f.cycle} onChange={(e) => maj("cycle", e.target.value)} vide="Tous les cycles" options={CYCLES} />
          <Liste
            aria-label="Statut"
            value={f.statut}
            onChange={(e) => maj("statut", e.target.value)}
            vide="Fonctionnaires et contractuels"
            options={[
              { valeur: "FONCTIONNAIRE", libelle: "Fonctionnaires" },
              { valeur: "CONTRACTUEL", libelle: "Contractuels" },
            ]}
          />
          <Liste
            aria-label="Échelon attendu"
            value={f.attendu}
            onChange={(e) => maj("attendu", e.target.value)}
            vide="Tous les échelons attendus"
            options={[
              ...[...Array.from({ length: 15 }, (_, i) => String(i + 2)), ...Array.from({ length: 4 }, (_, i) => `HC ${i + 1}`)].map((k) => ({ valeur: k, libelle: `Attendus au ${echelonEnClair(k)}` })),
              { valeur: "date", libelle: "Date de dernière promotion à renseigner" },
            ]}
          />
          <div className="md:col-span-2">
            <Saisie value={f.recherche} onChange={(e) => maj("recherche", e.target.value)} placeholder="Nom, matricule ou n° de fiche…" aria-label="Recherche" />
          </div>
        </div>
      </Carte>

      {r.erreur ? (
        <Alerte>{r.erreur}</Alerte>
      ) : !d ? (
        <Chargement texte="Calcul de l’échelon attendu pour chaque agent…" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Chiffre libelle={`Agents en retard au ${dateFr(d.reference)}`} valeur={nf.format(d.total)} />
            <Chiffre libelle="Échelons de retard au total" valeur={nf.format(d.echelonsDus)} detail="Pour chiffrer les moyens de la commission" />
            <Chiffre libelle="Date de dernière promotion à renseigner" valeur={nf.format(d.dateManquante)} detail="Échelon au-delà du 1er sans date : rien ne peut être calculé" />
          </div>
          <Carte titre="Répartition (pour préparer la commission)" className="no-print">
            <div className="flex flex-wrap gap-1.5">
              {d.parAttendu.map((x) => (
                <button
                  key={x.k}
                  type="button"
                  onClick={() => maj("attendu", f.attendu === x.k ? "" : x.k)}
                  className={cx("rounded-xl px-3 py-1.5 text-[12px] ring-1", f.attendu === x.k ? "bg-marque-500 text-white ring-marque-500" : "bg-white ring-zinc-200 hover:bg-zinc-50")}
                >
                  {x.k === "date" ? "Date à renseigner" : `Attendus au ${echelonEnClair(x.k)}`} · <strong>{nf.format(x.n)}</strong>
                </button>
              ))}
            </div>
            <p className="mt-3 text-[12px] text-zinc-500">
              Par catégorie : {d.parCategorie.map((x) => `${x.k === "HORS_CATEGORIE" ? "Hors catégorie" : x.k} ${nf.format(x.n)}`).join(" · ")}. Par département : {d.parDepartement.slice(0, 15).map((x) => `${x.k} ${nf.format(x.n)}`).join(" · ")}.
            </p>
          </Carte>
          <Carte titre={`${nf.format(d.total)} agent(s)`}>
            {!d.lignes.length ? (
              <Vide>Aucun agent en retard pour ces filtres.</Vide>
            ) : (
              <>
                <Tableau>
                  <thead>
                    <tr>
                      <th>Agent</th>
                      <th>Catégorie · échelle</th>
                      <th>Département · structure</th>
                      <th className="text-right">Échelon actuel</th>
                      <th>Dernière promotion</th>
                      <th className="text-right">Échelon attendu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <Link href={`/personnel/agents/${l.id}`} className="font-medium text-marque-700 hover:underline">
                            {l.nomComplet}
                          </Link>
                          <div className="text-[11px] text-zinc-500">
                            {l.statut === "CONTRACTUEL" ? "Contractuel" : "Fonctionnaire"}
                            {l.matricule ? ` · matricule ${l.matricule}` : ""}
                            {l.grade ? ` · ${l.grade}` : ""}
                          </div>
                        </td>
                        <td className="text-[12px]">{[l.categorie === "HORS_CATEGORIE" ? "Hors cat." : l.categorie, l.echelle && `éch. ${l.echelle}`].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="text-[12px]">
                          {l.departement ?? "—"}
                          <div className="text-[11px] text-zinc-500">{[l.structure, l.cycle].filter(Boolean).join(" · ")}</div>
                        </td>
                        <td className="text-right tabular-nums">{l.echelonLibelle || "—"}</td>
                        <td className="text-[12px]">
                          {l.dateManquante ? <Badge ton="rouge">à renseigner</Badge> : `${dateFr(l.depuis)}${l.origine === "ENTREE" ? " (entrée)" : ""}`}
                        </td>
                        <td className="text-right font-semibold tabular-nums" title={l.echeances.length ? `Échéances : ${l.echeances.map((x) => x.slice(0, 4)).join(", ")}` : undefined}>
                          {l.dateManquante ? "—" : l.echelonTheoriqueLibelle || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Tableau>
                {d.lignes.length > visibles.length && (
                  <div className="no-print mt-3 text-center">
                    <Bouton onClick={() => setPage(page + 1)}>Voir les {Math.min(PAGE, d.lignes.length - visibles.length)} suivants</Bouton>
                  </div>
                )}
              </>
            )}
            <p className="mt-3 text-[11px] text-zinc-400">
              Échelon actuel : celui de la fiche (dernier arrêté). Échelon attendu : celui qu’il aurait en avançant normalement jusqu’au {dateFr(d.reference)}, compté par année (l’échelon d’une année est acquis au 31 décembre ; choisissez « Situation au 31/12 » pour compter celui de l’année). Les promotions exceptionnelles se saisissent sur la fiche (bouton « Exception » du dossier de carrière).
            </p>
          </Carte>
        </>
      )}
    </div>
  );
}

type Vue = "retraites" | "echeances" | "retards";

/**
 * Gestion des carrières (DG, 14/12/2026) : dès le début de l'année, savoir pour l'année suivante qui
 * part à la retraite, qui a droit à sa promotion (fonctionnaires) ou à son avancement (contractuels),
 * et qui est en retard : de quoi préparer la commission administrative paritaire (CAP).
 */
export default function GestionDesCarrieres() {
  const { profil } = useSession();
  const ouvert = peut.traiter(profil.role) || profil.role === "DDEPPSA" || accesDonne(profil);
  const [vue, setVueBrute] = useState<Vue>(() => {
    const v = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("vue");
    return v === "echeances" || v === "retards" ? v : "retraites";
  });
  const setVue = (v: Vue) => {
    setVueBrute(v);
    const u = new URL(window.location.href);
    u.searchParams.set("vue", v);
    window.history.replaceState(null, "", u);
  };
  if (!ouvert) return <Alerte>Accès réservé à la DGRHAS et aux DDEPPSA.</Alerte>;
  return (
    <div className="space-y-5">
      <EnTete
        titre="Gestion des carrières"
        sousTitre="Les prévisions d’une année pour les fonctionnaires et les contractuels en activité : départs à la retraite, promotions (fonctionnaires) et avancements (contractuels) auxquels ils ont droit, échelons en retard. De quoi préparer la commission administrative paritaire (CAP) dès le début de l’année."
      />
      <Segments
        valeur={vue}
        changer={setVue}
        options={[
          { valeur: "retraites", libelle: "Départs à la retraite" },
          { valeur: "echeances", libelle: "Promotions et avancements" },
          { valeur: "retards", libelle: "Échelons en retard (CAP)" },
        ]}
      />
      {vue === "retards" ? <RetardsEchelons /> : <Prevision vue={vue} />}
    </div>
  );
}

interface Prev {
  annee: number;
  retraites: {
    id: number;
    nomComplet: string;
    matricule: string | null;
    statut: string;
    categorie: string | null;
    grade: string | null;
    departement: string | null;
    structure: string | null;
    dateNaissance: string;
    dateRetraite: string;
    age: number;
  }[];
  echeances: {
    id: number;
    nomComplet: string;
    matricule: string | null;
    statut: string;
    nature: "PROMOTION" | "AVANCEMENT";
    categorie: string | null;
    echelle: string | null;
    grade: string | null;
    departement: string | null;
    structure: string | null;
    echelonLibelle: string;
    date: string;
    echelonVise: string;
    changement: string | null;
    enRetard: number;
    retraiteAvant: string | null;
  }[];
  chiffres: { retraites: number; promotions: number; avancements: number; changements: number; retraiteAvant: number; enRetard: number; sansNaissance: number; dateManquante: number };
  retraitesParCategorie: { k: string; n: number }[];
  retraitesParDepartement: { k: string; n: number }[];
  retraitesParMois: { k: string; n: number }[];
}
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const libCategorie = (c: string | null) => (c === "HORS_CATEGORIE" ? "Hors catégorie" : c ? `Catégorie ${c}` : "Catégorie inconnue");

/** Départs à la retraite, ou promotions et avancements, d'une année. */
function Prevision({ vue }: { vue: "retraites" | "echeances" }) {
  const { refs } = useSession();
  const courante = new Date().getFullYear();
  const [f, setF] = useState({ annee: String(courante + 1), departement: "", categorie: "", cycle: "", statut: "", recherche: "" });
  const [nature, setNature] = useState<"" | "PROMOTION" | "AVANCEMENT" | "CHANGEMENT">("");
  const [nb, setNb] = useState(PAGE);
  const [erreur, setErreur] = useState<string | null>(null);
  const filtre = qs(f);
  const r = useApi<Prev>(`/recensement/carrieres/prevision${filtre}`);
  const d = r.donnees;
  const maj = (k: keyof typeof f, v: string) => {
    setF({ ...f, [k]: v });
    setNb(PAGE);
  };
  const echeances = (d?.echeances ?? []).filter((x) => (nature === "CHANGEMENT" ? !!x.changement : !nature || x.nature === nature));
  return (
    <>
      <Carte className="no-print">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="mb-1 text-xs font-medium text-zinc-500">Année</div>
            <Segments valeur={f.annee} changer={(v) => maj("annee", v)} options={[courante, courante + 1, courante + 2].map((a) => ({ valeur: String(a), libelle: String(a) }))} />
          </div>
          <Bouton onClick={() => api.telecharger(`/recensement/carrieres/prevision/excel${filtre}`, `Gestion des carrières ${f.annee}.xlsx`).catch((e: Error) => setErreur(e.message))}>
            <FileSpreadsheet /> Excel (retraites, promotions et avancements)
          </Bouton>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Liste aria-label="Département" value={f.departement} onChange={(e) => maj("departement", e.target.value)} vide="Tous les départements" options={refs.departements.map((x) => ({ valeur: String(x.id), libelle: x.nom }))} />
          <Liste
            aria-label="Catégorie"
            value={f.categorie}
            onChange={(e) => maj("categorie", e.target.value)}
            vide="Toutes les catégories"
            options={["I", "II", "III", "HORS_CATEGORIE"].map((x) => ({ valeur: x, libelle: libCategorie(x) }))}
          />
          <Liste
            aria-label="Statut"
            value={f.statut}
            onChange={(e) => maj("statut", e.target.value)}
            vide="Fonctionnaires et contractuels"
            options={[
              { valeur: "FONCTIONNAIRE", libelle: "Fonctionnaires" },
              { valeur: "CONTRACTUEL", libelle: "Contractuels" },
            ]}
          />
          <Saisie value={f.recherche} onChange={(e) => maj("recherche", e.target.value)} placeholder="Nom, matricule ou n° de fiche…" aria-label="Recherche" />
        </div>
      </Carte>
      {erreur && <Alerte>{erreur}</Alerte>}
      {r.erreur ? (
        <Alerte>{r.erreur}</Alerte>
      ) : !d ? (
        <Chargement texte="Calcul des retraites, promotions et avancements de l’année…" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Chiffre libelle={`Départs à la retraite en ${d.annee}`} valeur={nf.format(d.chiffres.retraites)} detail="à l’âge de leur catégorie" />
            <Chiffre libelle={`Promotions dues en ${d.annee}`} valeur={nf.format(d.chiffres.promotions)} detail="fonctionnaires" />
            <Chiffre libelle={`Avancements dus en ${d.annee}`} valeur={nf.format(d.chiffres.avancements)} detail="contractuels" />
            <Chiffre
              libelle="Fiches à compléter"
              valeur={nf.format(d.chiffres.sansNaissance + d.chiffres.dateManquante)}
              ton={d.chiffres.sansNaissance + d.chiffres.dateManquante ? "jaune" : undefined}
              detail={`${nf.format(d.chiffres.sansNaissance)} sans date de naissance · ${nf.format(d.chiffres.dateManquante)} sans date de dernière promotion : rien n’est prévu pour eux`}
            />
          </div>

          {vue === "retraites" ? (
            <>
              {!!d.retraites.length && (
                <Carte titre="Répartition">
                  <div className="grid gap-4 text-[12px] md:grid-cols-3">
                    <div>
                      <div className="mb-1 font-medium text-zinc-700">Par mois</div>
                      {d.retraitesParMois.map((x) => (
                        <div key={x.k} className="flex justify-between border-b border-zinc-100 py-0.5">
                          <span>{MOIS[Number(x.k) - 1]}</span>
                          <strong className="tabular-nums">{nf.format(x.n)}</strong>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="mb-1 font-medium text-zinc-700">Par catégorie</div>
                      {d.retraitesParCategorie.map((x) => (
                        <div key={x.k} className="flex justify-between border-b border-zinc-100 py-0.5">
                          <span>{libCategorie(x.k === "Inconnue" ? null : x.k)}</span>
                          <strong className="tabular-nums">{nf.format(x.n)}</strong>
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="mb-1 font-medium text-zinc-700">Par département</div>
                      {d.retraitesParDepartement.map((x) => (
                        <div key={x.k} className="flex justify-between border-b border-zinc-100 py-0.5">
                          <span>{x.k}</span>
                          <strong className="tabular-nums">{nf.format(x.n)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </Carte>
              )}
              <Carte titre={`${nf.format(d.retraites.length)} départ(s) à la retraite en ${d.annee}`}>
                {!d.retraites.length ? (
                  <Vide>Aucun départ à la retraite en {d.annee} pour ces filtres.</Vide>
                ) : (
                  <>
                    <Tableau>
                      <thead>
                        <tr>
                          <th>Agent</th>
                          <th>Catégorie · grade</th>
                          <th>Département · structure</th>
                          <th>Né(e) le</th>
                          <th>Retraite le</th>
                          <th className="text-right">Âge</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.retraites.slice(0, nb).map((x) => (
                          <tr key={x.id}>
                            <td>
                              <Link href={`/personnel/agents/${x.id}`} className="font-medium text-marque-700 hover:underline">
                                {x.nomComplet}
                              </Link>
                              <div className="text-[11px] text-zinc-500">
                                {x.statut === "CONTRACTUEL" ? "Contractuel" : "Fonctionnaire"}
                                {x.matricule ? ` · matricule ${x.matricule}` : ""}
                              </div>
                            </td>
                            <td className="text-[12px]">{[libCategorie(x.categorie), x.grade].filter(Boolean).join(" · ")}</td>
                            <td className="text-[12px]">
                              {x.departement ?? "—"}
                              <div className="text-[11px] text-zinc-500">{x.structure ?? ""}</div>
                            </td>
                            <td className="tabular-nums">{dateFr(x.dateNaissance)}</td>
                            <td className="font-semibold tabular-nums">{dateFr(x.dateRetraite)}</td>
                            <td className="text-right tabular-nums">{x.age} ans</td>
                          </tr>
                        ))}
                      </tbody>
                    </Tableau>
                    {d.retraites.length > nb && (
                      <div className="mt-3 text-center">
                        <Bouton onClick={() => setNb(nb + PAGE)}>Voir les {Math.min(PAGE, d.retraites.length - nb)} suivants</Bouton>
                      </div>
                    )}
                  </>
                )}
                <p className="mt-3 text-[11px] text-zinc-400">
                  Âge de la retraite de chaque catégorie : Administration › Référentiels › Catégories d’agents. Un agent sans date de naissance n’apparaît pas : complétez sa fiche.
                </p>
              </Carte>
            </>
          ) : (
            <Carte titre={`${nf.format(echeances.length)} promotion(s) et avancement(s) dus en ${d.annee}`}>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {(
                  [
                    ["", `Tous (${nf.format(d.echeances.length)})`],
                    ["PROMOTION", `Promotions (${nf.format(d.chiffres.promotions)})`],
                    ["AVANCEMENT", `Avancements (${nf.format(d.chiffres.avancements)})`],
                    ["CHANGEMENT", `Hors classe ou échelle suivante (${nf.format(d.chiffres.changements)})`],
                  ] as const
                ).map(([k, t]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setNature(k);
                      setNb(PAGE);
                    }}
                    className={cx("rounded-xl px-3 py-1.5 text-[12px] ring-1", nature === k ? "bg-marque-500 text-white ring-marque-500" : "bg-white ring-zinc-200 hover:bg-zinc-50")}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {!!d.chiffres.retraiteAvant && (
                <Alerte ton="jaune">{nf.format(d.chiffres.retraiteAvant)} agent(s) partent à la retraite avant leur échéance : marqués « retraite avant », leur promotion ne viendra pas.</Alerte>
              )}
              {!echeances.length ? (
                <Vide>Aucune promotion ni aucun avancement dû en {d.annee} pour ces filtres.</Vide>
              ) : (
                <>
                  <Tableau>
                    <thead>
                      <tr>
                        <th>Agent</th>
                        <th>Catégorie · échelle</th>
                        <th>Département · structure</th>
                        <th className="text-right">Échelon actuel</th>
                        <th>Dû le</th>
                        <th className="text-right">Échelon visé</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {echeances.slice(0, nb).map((x) => (
                        <tr key={x.id}>
                          <td>
                            <Link href={`/personnel/agents/${x.id}`} className="font-medium text-marque-700 hover:underline">
                              {x.nomComplet}
                            </Link>
                            <div className="text-[11px] text-zinc-500">
                              {x.nature === "PROMOTION" ? "Promotion" : "Avancement"} · {x.statut === "CONTRACTUEL" ? "contractuel" : "fonctionnaire"}
                              {x.matricule ? ` · matricule ${x.matricule}` : ""}
                            </div>
                          </td>
                          <td className="text-[12px]">{[libCategorie(x.categorie), x.echelle && `éch. ${x.echelle}`].filter(Boolean).join(" · ")}</td>
                          <td className="text-[12px]">
                            {x.departement ?? "—"}
                            <div className="text-[11px] text-zinc-500">{x.structure ?? ""}</div>
                          </td>
                          <td className="text-right tabular-nums">{x.echelonLibelle || "—"}</td>
                          <td className="tabular-nums">{dateFr(x.date)}</td>
                          <td className="text-right font-semibold tabular-nums">{x.echelonVise}</td>
                          <td className="space-x-1 text-right whitespace-nowrap">
                            {x.changement && <Badge ton="bleu">{x.changement}</Badge>}
                            {x.enRetard > 0 && <Badge ton="jaune">{x.enRetard} en retard avant</Badge>}
                            {x.retraiteAvant && <Badge ton="rouge">retraite avant ({dateFr(x.retraiteAvant)})</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Tableau>
                  {echeances.length > nb && (
                    <div className="mt-3 text-center">
                      <Bouton onClick={() => setNb(nb + PAGE)}>Voir les {Math.min(PAGE, echeances.length - nb)} suivants</Bouton>
                    </div>
                  )}
                </>
              )}
              <p className="mt-3 text-[11px] text-zinc-400">
                D’après la date de la dernière promotion (ou de l’entrée), l’échelon et l’échelle de la fiche : une promotion tous les 2 ans pour un fonctionnaire (ou la durée d’échelon de son échelle), un
                avancement tous les 2 ans et 4 mois pour un contractuel ; après le dernier échelon, le hors classe puis l’échelle suivante (Administration › Référentiels › Échelles). « En retard avant » : des
                échelons des années passées pas encore accordés (onglet « Échelons en retard »).
              </p>
            </Carte>
          )}
        </>
      )}
    </>
  );
}
