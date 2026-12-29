"use client";

import { Check, CheckCircle2, MapPinned, Plus, School, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { peutControlerAjout } from "@/components/recensement/commun";
import { useSession } from "@/components/session";
import { PosteLaisseVacant } from "@/components/structures/pourquoi-vacant";
import { Alerte, Badge, Bouton, Carte, Chargement, Modale, Saisie, Vide, Zone, cx } from "@/components/ui";
import { api, qs, useApi } from "@/lib/api";
import { CYCLES } from "@/lib/ecoles";
import { peut } from "@/lib/libelles";
import { posteEnClair, type PosteLaisse } from "@/lib/structures";

/**
 * Tout ce qui se fait pendant le recensement passe au contrôle, écoles comme personnes (DG,
 * 23/11/2026). Ici : ce que les équipes disent des écoles (la base se trompe de localité, de
 * département, d'inspection, de cycle, de nom ; école fermée ; école absente de la liste), et les
 * agents qu'elles signalent (absent, parti, inconnu, décédé).
 */

interface EcoleVue {
  id: number;
  structureId: number | null;
  ecole: string | null;
  etat: string | null;
  etatLibelle: string | null;
  nomSurPlace: string | null;
  responsable: string | null;
  telephone: string | null;
  observation: string | null;
  proposition: { nom?: string; sigle?: string | null; nature?: string | null; cycle?: string | null; localite?: string | null; departementId?: number | null; agentsSurPlace?: number | null; latitude?: number | null; longitude?: number | null; unite?: { niveau?: string; parentNom?: string } | null } | null;
  corrections: { code: string; libelle: string; avant: string; apres: string }[];
  distanceKm: number | null;
  positionEquipe: { latitude: number; longitude: number } | null;
  par: string | null;
  le: string;
  campagne: string | null;
  /** La fin confirmée par la signature du chef (17/12/2026). */
  signee?: boolean;
  signataire?: string | null;
  signeeLe?: string | null;
  departement?: string | null;
  termineeLe?: string | null;
  decision?: string | null;
  motif?: string | null;
  /** Une école signalée absente, mais créée depuis dans l'organigramme. */
  dejaId?: number | null;
}

const NIVEAUX_UNITE: Record<string, string> = { DIRECTION: "Direction", SERVICE: "Service", BUREAU: "Bureau", SECRETARIAT: "Secrétariat" };
const quand = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(" ", " à ");
const meme = (a?: string | null, b?: string | null) => (a ?? "").trim().toUpperCase() === (b ?? "").trim().toUpperCase();
/** Le cycle que dit le début du nom, quand l'équipe ne l'a pas choisi (CEG… = collège). */
const cycleDuNom = (nom = "") => ([["COLLEGE", /^(CEG|COLLEGE)\b/], ["LYCEE", /^(LEG|LYCEE)\b/], ["PRIMAIRE", /^(EPP?|ECOLE PRIMAIRE)\b/], ["PRESCOLAIRE", /^(CEP|CPP|PRESCOLAIRE)\b/], ["ALPHABETISATION", /^(CA|CENTRE D.ALPHA)/]] as const).find(([, r]) => r.test(net(nom.trim())))?.[0];
/** Un texte en majuscules, sans accents : la recherche ne s'arrête pas à l'écriture. */
const net = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export const cheminEcoles = (campagne?: number, vues?: boolean) => `/recensement/terrain/constats-ecoles${qs({ campagne, traites: vues ? 1 : undefined })}`;
const DECISIONS: Record<string, string> = { APPLIQUEE: "Appliqué", REFUSEE: "Refusé", VUE: "Vu" };

/** Ce que les équipes disent des écoles : appliquer, refuser (avec un motif), ou « vu ». */
export function EcolesAuControle({ campagne }: { campagne?: number } = {}) {
  const { profil } = useSession();
  const controleur = peutControlerAjout(profil.role) || profil.role === "DG";
  // « Terminées et déjà vues » (19/12/2026) : une école finie sans rien à corriger n'attend personne,
  // mais la signature de son chef doit pouvoir se lire, comme les décisions déjà prises
  const [vues, setVues] = useState(false);
  const r = useApi<EcoleVue[]>(cheminEcoles(campagne, vues));
  const [q, setQ] = useState("");
  const mots = net(q).split(/\s+/).filter(Boolean);
  const liste = (r.donnees ?? []).filter((g) => mots.every((m) => net(`${g.ecole ?? g.proposition?.nom ?? ""} ${g.departement ?? ""} ${g.par ?? ""}`).includes(m)));
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [encours, setEncours] = useState<number | null>(null);
  const [refus, setRefus] = useState<EcoleVue | null>(null);
  const [vueSignature, setVueSignature] = useState<{ ecole: string; image: string | null; signataire: string | null; le: string | null } | null>(null);
  const voirSignature = (g: EcoleVue) => {
    setVueSignature({ ecole: g.ecole ?? "", image: null, signataire: g.signataire ?? null, le: g.signeeLe ?? null });
    api
      .get<{ signature: string; signataire: string | null; signeeLe: string | null }>(`/recensement/terrain/constats-ecoles/${g.id}/signature`)
      .then((r) => setVueSignature({ ecole: g.ecole ?? "", image: r.signature, signataire: r.signataire, le: r.signeeLe }))
      .catch((e: Error) => (setVueSignature(null), setErreur(e.message)));
  };
  const [motif, setMotif] = useState("");

  const decider = async (g: EcoleVue, decision: "APPLIQUER" | "REFUSER" | "VU", m?: string) => {
    setEncours(g.id);
    setErreur(null);
    setMessage(null);
    try {
      const x = await api.post<{ ok: boolean; fiches: number }>(`/recensement/terrain/constats-ecoles/${g.id}/decision`, { decision, motif: m });
      setMessage(
        decision === "APPLIQUER" && g.proposition?.unite
          ? `« ${g.proposition.nom} » créée dans l’organigramme, sous ${g.proposition.unite.parentNom ?? "sa structure"}.`
          : decision === "APPLIQUER" && g.etat === "NEXISTE_PAS"
            ? `« ${g.ecole} » retirée de l’organigramme (rien n’est effacé).`
            : decision === "APPLIQUER"
          ? `« ${g.ecole} » corrigée dans l’organigramme${x.fiches ? ` ; ${x.fiches} fiche(s) de ses agents ont suivi` : ""}.`
          : decision === "REFUSER"
            ? `Refusé : rien n’a changé pour « ${g.ecole ?? g.proposition?.nom} ». L’équipe lira le motif.`
            : "Noté comme vu.",
      );
      setRefus(null);
      setMotif("");
    } catch (e) {
      setErreur((e as Error).message);
      // (le message est dans la page : la fenêtre du motif le cachait)
      setRefus(null);
    } finally {
      setEncours(null);
      r.recharger();
    }
  };

  return (
    <Carte titre="Écoles et structures vues par les équipes">
      <p className="mb-3 text-[13px] text-zinc-500">
        <strong>Appliquer</strong> corrige l’organigramme, et les fiches des agents suivent. <strong>Refuser</strong> ne change rien : l’équipe lit votre motif. <strong>Vu</strong> : rien à changer.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {[false, true].map((x) => (
          <button
            key={String(x)}
            type="button"
            aria-pressed={vues === x}
            onClick={() => (setVues(x), setMessage(null), setErreur(null))}
            className={cx("cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium ring-1", vues === x ? "bg-nuit text-white ring-nuit" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50")}
          >
            {x ? "Terminées et déjà vues" : "À contrôler"}
            {vues === x && r.donnees ? ` (${r.donnees.length})` : ""}
          </button>
        ))}
        {(!!q || (r.donnees?.length ?? 0) > 8) && <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher une école, une équipe" aria-label="Chercher une école" className="max-w-72" />}
      </div>
      {(erreur || r.erreur) && <Alerte>{erreur ?? r.erreur}</Alerte>}
      {message && <Alerte ton="vert">{message}</Alerte>}
      {!r.donnees ? !r.erreur && <Chargement /> : !liste.length && <Vide>{q.trim() ? `Aucune école ne correspond à « ${q.trim()} ».` : vues ? "Aucune école terminée ni déjà vue." : "Aucune école ni structure n’attend le contrôle."}</Vide>}
      <ul className="divide-y divide-zinc-100">
        {liste.map((g) => {
          const nomChange = !!g.structureId && !!g.nomSurPlace && !meme(g.nomSurPlace, g.ecole);
          const uniteProposee = !g.structureId && !!g.proposition?.unite;
          const uniteAbsente = !!g.structureId && g.etat === "NEXISTE_PAS" && !g.corrections.length && !nomChange;
          const aAppliquer = (!!g.structureId && (g.corrections.length > 0 || nomChange)) || uniteProposee || uniteAbsente;
          return (
            <li key={g.id} className="flex flex-col gap-2 py-3 text-[13px] sm:flex-row sm:items-start">
              <School className="mt-0.5 hidden size-4 shrink-0 text-marque-600 sm:block" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {g.structureId ? (
                    <Link href={`/ecoles/${g.structureId}`} target="_blank" className="font-medium text-marque-700 hover:underline">
                      {g.ecole}
                    </Link>
                  ) : uniteProposee ? (
                    <span className="font-medium">
                      Unité qui manque : {g.proposition?.sigle ? `${g.proposition.sigle} — ` : ""}{g.proposition?.nom} ({NIVEAUX_UNITE[g.proposition?.unite?.niveau ?? ""] ?? "unité"}), sous {g.proposition?.unite?.parentNom ?? "?"}
                    </span>
                  ) : (
                    <span className="font-medium">
                      Absente de la liste : {g.proposition?.nom}
                      {g.proposition?.nature === "ADMINISTRATION" ? " (structure administrative)" : g.proposition?.cycle ? ` (${CYCLES[g.proposition.cycle as keyof typeof CYCLES] ?? g.proposition.cycle})` : g.proposition?.nature === "ECOLE" ? " (école)" : ""}
                    </span>
                  )}
                  {g.etatLibelle && <Badge ton={g.etat === "FONCTIONNE" ? "vert" : "rouge"}>{g.etatLibelle}</Badge>}
                </div>
                {(g.corrections.length > 0 || nomChange) && (
                  <table className="w-full max-w-xl text-[12px]">
                    <thead>
                      <tr className="text-left text-zinc-500">
                        <th className="py-0.5 pr-3 font-medium" />
                        <th className="py-0.5 pr-3 font-medium">Dans la base</th>
                        <th className="py-0.5 font-medium">Vu sur place</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nomChange && (
                        <tr>
                          <td className="py-0.5 pr-3 text-zinc-500">Nom</td>
                          <td className="py-0.5 pr-3 text-zinc-500 line-through">{g.ecole}</td>
                          <td className="py-0.5 font-medium">{g.nomSurPlace}</td>
                        </tr>
                      )}
                      {g.corrections.map((x) => (
                        <tr key={x.code}>
                          <td className="py-0.5 pr-3 text-zinc-500">{x.libelle}</td>
                          <td className="py-0.5 pr-3 text-zinc-500 line-through">{x.avant || "—"}</td>
                          <td className="py-0.5 font-medium">{x.apres}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {!!g.dejaId && !vues && (
                  <div className="text-marque-700">
                    Déjà dans l’organigramme :{" "}
                    <Link href={`/ecoles/${g.dejaId}`} target="_blank" className="font-medium underline underline-offset-2">
                      ouvrir
                    </Link>
                    . Marquez « Vu ».
                  </div>
                )}
                <div className="text-zinc-600">
                  {[
                    !g.structureId && !uniteProposee ? g.departement : null,
                    g.proposition?.localite ? `à ${g.proposition.localite}` : null,
                    g.proposition?.agentsSurPlace ? `${g.proposition.agentsSurPlace} agent(s) sur place` : null,
                    g.responsable ? `responsable : ${g.responsable}` : null,
                    g.telephone ? `tél. ${g.telephone}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {g.observation && <div className="text-zinc-600">« {g.observation} »</div>}
                {vues && (
                  <div className="text-zinc-600">
                    {[g.termineeLe ? `Terminée le ${quand(g.termineeLe)}` : null, g.decision ? `${DECISIONS[g.decision] ?? g.decision} par le contrôle` : null, g.motif ? `« ${g.motif} »` : null].filter(Boolean).join(" · ")}
                  </div>
                )}
                {g.signee && (
                  <button type="button" className="cursor-pointer text-[12px] font-medium text-marque-700 hover:underline" onClick={() => voirSignature(g)}>
                    Fin signée par {g.signataire ?? "le chef"}
                    {g.signeeLe ? ` le ${quand(g.signeeLe)}` : ""} · voir la signature
                  </button>
                )}
                {(g.distanceKm !== null || g.positionEquipe || g.proposition?.latitude) && (
                  <div className="flex items-center gap-1 text-[12px] text-zinc-500">
                    <MapPinned className="size-3.5" />
                    {g.distanceKm !== null
                      ? `Équipe à ${g.distanceKm < 1 ? `${Math.round(g.distanceKm * 1000)} m` : `${g.distanceKm.toLocaleString("fr-FR")} km`} de la position connue`
                      : g.positionEquipe
                        ? `Position de l’équipe : ${g.positionEquipe.latitude.toFixed(5)}, ${g.positionEquipe.longitude.toFixed(5)}`
                        : `Position : ${g.proposition?.latitude?.toFixed(5)}, ${g.proposition?.longitude?.toFixed(5)}`}
                  </div>
                )}
                <div className="text-[12px] text-zinc-400">
                  {g.par}, le {quand(g.le)}
                  {g.campagne ? ` · ${g.campagne}` : ""}
                </div>
              </div>
              {controleur && !vues && (
                <div className="flex shrink-0 flex-wrap gap-2">
                  {aAppliquer ? (
                    <>
                      <Bouton variante="principal" chargement={encours === g.id} onClick={() => void decider(g, "APPLIQUER")} title={uniteProposee ? "Créer l’unité dans l’organigramme" : uniteAbsente ? "Retirer l’unité de l’organigramme (seulement si personne n’y est rattaché)" : undefined}>
                        <Check /> {uniteProposee ? "Créer l’unité" : uniteAbsente ? "Retirer l’unité" : "Appliquer"}
                      </Bouton>
                      <Bouton disabled={encours === g.id} onClick={() => (setRefus(g), setMotif(""))}>
                        <X /> Refuser
                      </Bouton>
                    </>
                  ) : (
                    <>
                      {/* (absente de la liste : la fenêtre de création s'ouvre remplie, 19/12/2026) */}
                      {!g.structureId && !g.dejaId && peut.modifierConfiguration(profil.role) && (
                        <Link
                          target="_blank"
                          href={`/administration/organigramme${qs({ creer: g.proposition?.nature === "ADMINISTRATION" ? "SERVICE" : "ETABLISSEMENT", nom: g.proposition?.nom, cycle: g.proposition?.cycle ?? (g.proposition?.nature === "ADMINISTRATION" ? undefined : cycleDuNom(g.proposition?.nom)), departement: g.proposition?.departementId, quartier: g.proposition?.localite })}`}
                        >
                          <Bouton variante="principal">
                            <Plus /> {g.proposition?.nature === "ADMINISTRATION" ? "Créer la structure" : "Créer l’école"}
                          </Bouton>
                        </Link>
                      )}
                      <Bouton chargement={encours === g.id} onClick={() => void decider(g, "VU")} title={g.structureId ? "Rien à changer dans l’organigramme" : "Une fois l’école créée dans l’organigramme"}>
                        <CheckCircle2 /> Vu
                      </Bouton>
                      {!g.structureId && (
                        <Bouton disabled={encours === g.id} onClick={() => (setRefus(g), setMotif(""))}>
                          <X /> Refuser
                        </Bouton>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Modale titre={`Signature : ${vueSignature?.ecole ?? ""}`} ouverte={!!vueSignature} fermer={() => setVueSignature(null)}>
        <div className="space-y-2 text-[13px]">
          {vueSignature?.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={vueSignature.image} alt={`Signature de ${vueSignature.signataire ?? "du chef"}`} className="mx-auto max-h-64 rounded-xl border border-zinc-200 bg-white" />
          ) : (
            <p className="text-zinc-500">Chargement de la signature…</p>
          )}
          <p className="text-center text-zinc-600">
            {vueSignature?.signataire ?? "Le chef de la structure"}
            {vueSignature?.le ? `, le ${quand(vueSignature.le)}` : ""}
          </p>
        </div>
      </Modale>
      <Modale titre={`Refuser : ${refus?.ecole ?? refus?.proposition?.nom ?? ""}`} ouverte={!!refus} fermer={() => setRefus(null)}>
        <div className="space-y-3 text-[14px]">
          <p className="text-zinc-600">Rien ne changera dans l’organigramme. Dites pourquoi : l’équipe le lira.</p>
          <Zone value={motif} onChange={(e) => setMotif(e.target.value)} placeholder={refus?.structureId ? "Ex. : l’école est bien à Boko, l’équipe était dans l’annexe" : "Ex. : elle est déjà dans la liste sous un autre nom"} className="w-full" />
          <div className="flex justify-end gap-2">
            <Bouton onClick={() => setRefus(null)}>Annuler</Bouton>
            <Bouton variante="principal" disabled={!motif.trim()} chargement={encours === refus?.id} onClick={() => refus && void decider(refus, "REFUSER", motif.trim())}>
              Refuser
            </Bouton>
          </div>
        </div>
      </Modale>
    </Carte>
  );
}

const LIBELLES_PRESENCE: Record<string, string> = {
  ABSENT: "Absent ce jour",
  PARTI: "Ne travaille plus ici",
  INCONNU: "Inconnu ici",
  DECEDE: "Décédé",
  DOUBLON: "En double",
  AUSSI_ICI: "Travaille aussi ici",
  A_VERIFIER: "Unité à vérifier",
};
interface FicheSignalee {
  id: number;
  nomComplet: string;
  numeroFiche: string | null;
  statut: string;
  matricule: string | null;
  dateNaissance: string | null;
  lieuNaissance: string | null;
  specialite: string | null;
  ecole: string | null;
  statutLibelle?: string;
}
const jourFr = (d: string) => d.split("-").reverse().join("/");
/** De quoi voir si c'est bien la même personne : statut, naissance, spécialité, matricule, fiche. */
const quiEst = (f: FicheSignalee) => [f.statutLibelle, f.dateNaissance ? `né(e) le ${jourFr(f.dateNaissance)}${f.lieuNaissance ? ` à ${f.lieuNaissance}` : ""}` : "naissance non notée", f.specialite, f.matricule ? `matricule ${f.matricule}` : "sans matricule", f.numeroFiche ? `fiche ${f.numeroFiche}` : ""].filter(Boolean).join(" · ");

/** Une des deux fiches d'une fusion : de quoi la reconnaître, et un lien pour l'ouvrir. */
function FicheAComparer({ f }: { f: FicheSignalee }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <strong>{f.nomComplet}</strong>
        <Link href={`/personnel/agents/${f.id}`} target="_blank" className="shrink-0 text-[13px] font-medium underline underline-offset-2">
          Ouvrir la fiche
        </Link>
      </div>
      <div className="text-[13px]">{quiEst(f)}</div>
      {f.ecole && <div className="text-[13px]">{f.ecole}</div>}
    </>
  );
}

interface Signalement {
  id: number;
  agentId: number;
  nomComplet: string;
  ecole: string;
  etat: string;
  observation: string | null;
  par: string | null;
  le: string;
  retireVers: string | null;
  /** Les postes de chef que son départ a rendus vacants (29/12/2026). */
  postes?: PosteLaisse[];
  /** Décédé, à confirmer : les postes de chef qu'il tient encore. */
  dirige?: string[];
  dateDeces: string | null;
  acteDeces: boolean;
  agent: FicheSignalee;
  garder: FicheSignalee | null;
}
/** Ce qui attend une vraie décision d'abord, ce qui est seulement à savoir ensuite. */
const ORDRE_SIGNALES = ["DECEDE", "DOUBLON", "PARTI", "INCONNU", "A_VERIFIER", "ABSENT", "AUSSI_ICI"];
/** Rien à décider : seulement à savoir (on peut les marquer traités d'un coup). */
const SEULEMENT_A_SAVOIR = ["ABSENT", "AUSSI_ICI"];
const AIDE_SIGNALES: Record<string, string> = {
  DECEDE: "La fiche ne change pas avant votre confirmation.",
  DOUBLON: "Regardez les deux fiches avant de fusionner : une fusion ne s’annule pas.",
  PARTI: "Déjà retiré de sa structure, à la disposition de la DDEPPSA ou de la DGRHAS. « Annuler le retrait » le remet.",
  INCONNU: "Déjà retiré de sa structure, à la disposition de la DDEPPSA ou de la DGRHAS. « Annuler le retrait » le remet.",
  A_VERIFIER: "L’équipe n’est pas sûre de son bureau : corrigez la fiche si besoin, puis « Traité ».",
  ABSENT: "Absent le jour du passage : la fiche ne change pas.",
  AUSSI_ICI: "Il garde son école et vient aussi dans celle-ci : la fiche ne change pas.",
};
export const cheminSignales = (campagne?: number) => `/recensement/terrain/signalements${qs({ campagne })}`;

/** Les agents que les équipes signalent (absent, parti, inconnu ici, décédé) : à vérifier, puis « traité ». */
export function AgentsSignales({ campagne }: { campagne?: number } = {}) {
  const { profil } = useSession();
  const controleur = peutControlerAjout(profil.role) || profil.role === "DG";
  const r = useApi<Signalement[]>(cheminSignales(campagne));
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  // Le décès ou la même personne à confirmer (les deux fiches côte à côte avant de fusionner)
  const [aConfirmer, setAConfirmer] = useState<Signalement | null>(null);
  // Une action qui change quelque chose ou fait disparaître la ligne demande d'abord (19/12/2026)
  const [question, setQuestion] = useState<{ titre: string; texte: string; bouton: string; faire: () => Promise<void> } | null>(null);
  const [encours, setEncours] = useState(false);
  const tous = r.donnees ?? [];
  const types = ORDRE_SIGNALES.filter((x) => tous.some((g) => g.etat === x));
  const choisi = types.includes(type) ? type : "";
  const mots = net(q).split(/\s+/).filter(Boolean);
  const liste = tous
    .filter((g) => (!choisi || g.etat === choisi) && mots.every((m) => net(`${g.nomComplet} ${g.ecole} ${g.par ?? ""}`).includes(m)))
    .sort((a, b) => ORDRE_SIGNALES.indexOf(a.etat) - ORDRE_SIGNALES.indexOf(b.etat));

  const agir = async (f: () => Promise<string>) => {
    setEncours(true);
    setErreur(null);
    setFait(null);
    try {
      setFait(await f());
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEncours(false);
      setAConfirmer(null);
      setQuestion(null);
      r.recharger();
    }
  };
  const traiter = (g: Signalement, texte: string) =>
    agir(async () => {
      await api.post(`/recensement/terrain/signalements/${g.id}/traite`, {});
      return texte;
    });
  const traiterTout = (l: Signalement[]) =>
    agir(async () => {
      let n = 0;
      let motif = "";
      for (let i = 0; i < l.length; i += 5)
        await Promise.all(
          l.slice(i, i + 5).map((g) =>
            api
              .post(`/recensement/terrain/signalements/${g.id}/traite`, {})
              .then(() => n++)
              .catch((e: Error) => (motif = e.message)),
          ),
        );
      if (n < l.length) throw new Error(`${n} sur ${l.length} marqués traités : ${motif}`);
      return `${n} signalement(s) marqué(s) traité(s).`;
    });

  return (
    <Carte titre={`Agents signalés par les équipes${r.donnees ? ` (${tous.length})` : ""}`}>
      {fait && (
        <div className="mb-3">
          <Alerte ton="vert">{fait}</Alerte>
        </div>
      )}
      {(erreur || r.erreur) && (
        <div className="mb-3">
          <Alerte>{erreur ?? r.erreur}</Alerte>
        </div>
      )}
      {!r.donnees ? (
        !r.erreur && <Chargement />
      ) : !tous.length ? (
        <Vide>Aucun agent signalé n’attend le contrôle.</Vide>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {types.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {["", ...types].map((x) => (
                  <button
                    key={x || "tous"}
                    type="button"
                    aria-pressed={choisi === x}
                    onClick={() => setType(x)}
                    className={cx("cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium ring-1", choisi === x ? "bg-nuit text-white ring-nuit" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50")}
                  >
                    {x ? LIBELLES_PRESENCE[x] : "Tous"} ({x ? tous.filter((g) => g.etat === x).length : tous.length})
                  </button>
                ))}
              </div>
            )}
            {tous.length > 8 && <Saisie value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un agent, une école, une équipe" aria-label="Chercher" className="max-w-72" />}
            {controleur && SEULEMENT_A_SAVOIR.includes(choisi) && liste.length > 1 && (
              <Bouton
                onClick={() =>
                  setQuestion({
                    titre: `Marquer ${liste.length} signalements traités ?`,
                    texte: `Les ${liste.length} « ${LIBELLES_PRESENCE[choisi].toLowerCase()} » de la liste en sortent. Les fiches ne changent pas.`,
                    bouton: "Marquer traités",
                    faire: () => traiterTout(liste),
                  })
                }
              >
                <CheckCircle2 /> Tout marquer traité ({liste.length})
              </Bouton>
            )}
          </div>
          {choisi && <p className="mb-2 text-[13px] text-zinc-500">{AIDE_SIGNALES[choisi]}</p>}
          {!liste.length && <Vide>Aucun signalement ne correspond à « {q.trim()} ».</Vide>}
          <ul className="divide-y divide-zinc-100">
            {liste.map((g) => {
              const aDecider = (g.etat === "DOUBLON" && !!g.garder) || (g.etat === "DECEDE" && !!g.dateDeces);
              return (
                <li key={g.id} className="flex flex-col gap-2 py-3 text-[13px] sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/personnel/agents/${g.agentId}`} target="_blank" className="text-[14px] font-semibold text-marque-700 hover:underline">
                        {g.nomComplet}
                      </Link>
                      <Badge ton={SEULEMENT_A_SAVOIR.includes(g.etat) || g.etat === "A_VERIFIER" ? "jaune" : "rouge"}>{LIBELLES_PRESENCE[g.etat] ?? g.etat}</Badge>
                    </div>
                    <div className="text-zinc-600">{g.ecole}</div>
                    {g.observation && <div className="text-zinc-600">« {g.observation} »</div>}
                    {g.etat === "DECEDE" && <div className={g.acteDeces ? "text-marque-700" : "text-or-800"}>{g.acteDeces ? "Acte de décès dans sa fiche" : "Sans acte de décès"}</div>}
                    {g.retireVers && <div className="text-rouge-700">Retiré : à la disposition de la {g.retireVers}</div>}
                    {g.postes?.map((p) => (
                      <div key={p.id} className="text-or-700">
                        Poste devenu vacant : <strong>{posteEnClair(p)}</strong>
                      </div>
                    ))}
                    <div className="text-[12px] text-zinc-400">
                      {g.par ?? "auteur inconnu"}, le {quand(g.le)}
                    </div>
                  </div>
                  {controleur && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {aDecider && (
                        <Bouton variante="principal" disabled={encours} onClick={() => setAConfirmer(g)}>
                          <Check /> {g.etat === "DOUBLON" ? "Voir et fusionner" : "Confirmer le décès"}
                        </Bouton>
                      )}
                      {g.retireVers && (
                        <Bouton
                          disabled={encours}
                          onClick={() =>
                            setQuestion({
                              titre: "Annuler le retrait ?",
                              texte: `${g.nomComplet} revient dans « ${g.ecole} »${g.postes?.length ? ` et retrouve son poste (${g.postes.map((p) => p.poste).join(", ")})` : ""}.`,
                              bouton: "Annuler le retrait",
                              faire: () =>
                                agir(async () => {
                                  await api.post(`/recensement/terrain/signalements/${g.id}/annuler-retrait`, {});
                                  return `${g.nomComplet} est de nouveau dans « ${g.ecole} ».`;
                                }),
                            })
                          }
                        >
                          <Undo2 /> Annuler le retrait
                        </Bouton>
                      )}
                      {aDecider ? (
                        <Bouton
                          disabled={encours}
                          onClick={() =>
                            setQuestion({
                              titre: g.etat === "DOUBLON" ? "Ce sont deux personnes ?" : "Ne pas confirmer le décès ?",
                              texte: `Le signalement sort de la liste et ${g.etat === "DOUBLON" ? "les deux fiches restent" : "la fiche reste"} comme avant.`,
                              bouton: g.etat === "DOUBLON" ? "Garder les deux fiches" : "Ne pas confirmer",
                              faire: () => traiter(g, g.etat === "DOUBLON" ? "Les deux fiches sont gardées." : `Décès non confirmé : la fiche de ${g.nomComplet} n’a pas changé.`),
                            })
                          }
                        >
                          <X /> {g.etat === "DOUBLON" ? "Deux personnes" : "Ne pas confirmer"}
                        </Bouton>
                      ) : (
                        <Bouton disabled={encours} onClick={() => void traiter(g, `${g.nomComplet} : traité.`)}>
                          <CheckCircle2 /> Traité
                        </Bouton>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {aConfirmer && (
        <Modale titre={aConfirmer.etat === "DOUBLON" ? "Fusionner les deux fiches" : "Confirmer le décès"} ouverte fermer={() => setAConfirmer(null)}>
          {aConfirmer.etat === "DOUBLON" && aConfirmer.garder ? (
            <div className="space-y-2 text-[14px]">
              <div className="rounded-xl bg-marque-50 px-3 py-2 text-marque-900">
                <div className="text-[12px] text-marque-700">Fiche gardée</div>
                <FicheAComparer f={aConfirmer.garder} />
              </div>
              <div className="rounded-xl bg-rouge-50 px-3 py-2 text-rouge-800">
                <div className="text-[12px]">Fiche fusionnée, puis supprimée</div>
                <FicheAComparer f={aConfirmer.agent} />
              </div>
              <p className="text-[13px] text-zinc-600">La fiche gardée prend ce qui lui manque dans l’autre, avec ses pièces et son parcours. Une fusion ne s’annule pas.</p>
            </div>
          ) : (
            <p className="text-[14px] text-zinc-700">
              <strong>{aConfirmer.nomComplet}</strong>, décédé le {aConfirmer.dateDeces ? jourFr(aConfirmer.dateDeces) : "?"}. Sa position devient « Décédé(e) » et une « Sortie » s’ajoute à son dossier de carrière ; la supprimer remet la fiche comme avant.
              {!aConfirmer.acteDeces && " L’équipe n’a pas scanné l’acte de décès."}
            </p>
          )}
          {aConfirmer.etat === "DECEDE" && <PosteLaisseVacant postes={aConfirmer.dirige} />}
          <div className="mt-4 flex justify-end gap-2">
            <Bouton onClick={() => setAConfirmer(null)}>Annuler</Bouton>
            <Bouton
              variante="principal"
              chargement={encours}
              onClick={() => {
                const g = aConfirmer;
                void agir(async () => `${g.nomComplet} : ${(await api.post<{ message: string }>(`/recensement/terrain/signalements/${g.id}/confirmer`, {})).message}`);
              }}
            >
              <Check /> {aConfirmer.etat === "DOUBLON" ? "Fusionner" : "Confirmer le décès"}
            </Bouton>
          </div>
        </Modale>
      )}
      {question && (
        <Modale titre={question.titre} ouverte fermer={() => setQuestion(null)}>
          <p className="text-[14px] text-zinc-700">{question.texte}</p>
          <div className="mt-4 flex justify-end gap-2">
            <Bouton onClick={() => setQuestion(null)}>Non</Bouton>
            <Bouton variante="principal" chargement={encours} onClick={() => void question.faire()}>
              {question.bouton}
            </Bouton>
          </div>
        </Modale>
      )}
    </Carte>
  );
}
