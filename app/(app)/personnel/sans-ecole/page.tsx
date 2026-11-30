"use client";

import { Building2, CheckCircle2, Landmark, MapPin, School, Sparkles, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, Tableau } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { CYCLES, peut } from "@/lib/libelles";

/*
 * Lieu de service (DG, 30/11/2026) : le placement général. Chaque agent reçoit une structure réelle,
 * école ou administration, par une règle fixe ; les écoles que l'organigramme ne connaît sous aucune
 * forme sont créées sous leur inspection (jamais sous une DDEPPSA). Plus de liste « à confirmer » ni
 * « à contrôler » : une fois fait, la page dit que tout est fait, et les nouvelles fiches sont
 * placées de la même façon.
 */

type Regle = "LIEU" | "PROCHE" | "ECOLE_CREEE" | "DDEPPSA" | "DGRHAS";
type Sous = "INSPECTION_ECRITE" | "INSPECTION_DU_LIEU" | "INSPECTION_DE_LA_LOCALITE" | "INSPECTION_DU_CYCLE";

interface Resume {
  total: number;
  avecStructure: number;
  placees: number;
  parRegle: Partial<Record<Regle, number>>;
  ecolesCreees: number;
  ecolesSous: Partial<Record<Sous, number>>;
  lieuxGardes: number;
  lieuxDeplaces: number;
  parDepartement: Record<string, number>;
  duree: number;
}

interface Apercu {
  parRegle: Partial<Record<Regle, number>>;
  placees: number;
  ecolesCreees: number;
  ecolesSous: Partial<Record<Sous, number>>;
  lieuxDeplaces: number;
  lieuxGardes: number;
  ecoles: { nom: string; fiches: number; cycle: string | null }[];
}

type Etat =
  | { etat: "A_FAIRE"; apercu: Apercu | null; total: number; sans: number; ecrits: number; erreur: string | null }
  | { etat: "EN_COURS"; depuis: number; total: number; sans: number; ecrits: number }
  | { etat: "FAIT"; le: string; par: string | null; resume: Resume; depuis: number; total: number; sans: number; ecrits: number; erreur: string | null };

const nf = new Intl.NumberFormat("fr-FR");

const REGLES: { code: Regle; libelle: string; detail: string; icone: React.ReactNode }[] = [
  { code: "LIEU", libelle: "Lieu écrit reconnu", detail: "le lieu écrit sur la fiche désigne une école ou une administration de l’organigramme", icone: <MapPin className="size-4" /> },
  { code: "PROCHE", libelle: "Nom proche", detail: "le lieu écrit ressemble à une structure : la plus proche", icone: <School className="size-4" /> },
  { code: "ECOLE_CREEE", libelle: "École créée", detail: "école que l’organigramme ne connaissait sous aucune forme : créée sous son inspection", icone: <Sparkles className="size-4" /> },
  { code: "DDEPPSA", libelle: "Direction départementale", detail: "lieu vague (village, quartier) ou absent : la DDEPPSA du département de l’agent", icone: <Building2 className="size-4" /> },
  { code: "DGRHAS", libelle: "DGRHAS", detail: "ni lieu reconnaissable ni département", icone: <Landmark className="size-4" /> },
];

const SOUS: Record<Sous, string> = {
  INSPECTION_ECRITE: "l’inspection écrite sur les fiches",
  INSPECTION_DU_LIEU: "l’inspection dont le lieu est dans le nom de l’école",
  INSPECTION_DE_LA_LOCALITE: "l’inspection des écoles de la même localité",
  INSPECTION_DU_CYCLE: "une inspection du même cycle du département",
};

export default function Page() {
  const { profil } = useSession();
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé aux agents de la DGRHAS.</Alerte>;
  return <LieuDeService peutLancer={peut.modifierConfiguration(profil.role)} />;
}

function LieuDeService({ peutLancer }: { peutLancer: boolean }) {
  const e = useApi<Etat>("/recensement/sans-ecole/placement");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const d = e.donnees;
  // Pendant l'opération, ou tant que l'aperçu se calcule : relu toutes les 4 secondes
  const attendre = !!d && (d.etat === "EN_COURS" || (d.etat === "A_FAIRE" && !d.apercu));
  const { recharger } = e;
  useEffect(() => {
    if (!attendre) return;
    const t = setInterval(recharger, 4000);
    return () => clearInterval(t);
  }, [attendre, recharger]);

  if (e.erreur) return <Alerte>{e.erreur}</Alerte>;
  if (!d) return <Chargement />;

  const lancer = async () => {
    if (!confirm("Placer tous les agents maintenant ? Chaque fiche sans structure reçoit une école ou une administration, et les écoles inconnues sont créées sous leur inspection.")) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await api.post("/recensement/sans-ecole/placement", {});
      recharger();
    } catch (x) {
      setErreur((x as Error).message);
    } finally {
      setEnvoi(false);
    }
  };

  if (d.etat === "FAIT") return <Termine d={d} />;
  const echec = erreur ?? (d.etat === "A_FAIRE" ? d.erreur : null);

  return (
    <div className="space-y-4">
      <EnTete
        titre="Lieu de service"
        sousTitre="Le lieu de service d’un agent est sa structure de rattachement. Le placement général donne une structure réelle, école ou administration, à chaque agent qui n’en a pas encore, par des règles fixes : plus aucun agent ne flotte, et le système reste stable ensuite (les nouvelles fiches sont placées de la même façon)."
      />
      {echec && <Alerte>L’opération n’a pas abouti : {echec}. Rien n’a été changé ; vous pouvez la relancer.</Alerte>}

      {d.etat === "EN_COURS" ? (
        <Carte>
          <div className="flex items-center gap-4 py-6">
            <span className="size-10 animate-spin rounded-full border-4 border-marque-200 border-t-marque-600" />
            <div>
              <div className="text-[15px] font-semibold text-encre">Placement de tous les agents en cours…</div>
              <div className="text-[13px] text-zinc-500">Cela prend environ une minute. La page se met à jour seule.</div>
            </div>
          </div>
        </Carte>
      ) : (
        <Carte titre="Ce que fera le placement général">
          {!d.apercu ? (
            <div className="flex items-center gap-3 py-4 text-[13px] text-zinc-500">
              <span className="size-5 animate-spin rounded-full border-2 border-marque-200 border-t-marque-600" /> Calcul de ce qui sera fait, sur les {nf.format(d.sans)} fiches sans structure…
            </div>
          ) : (
            <div className="space-y-4 text-[13px]">
              <p className="text-zinc-600">
                <b>{nf.format(d.apercu.placees)}</b> agent(s) recevront leur lieu de service. Les {nf.format(d.ecrits)} fiche(s) dont un autre lieu avait été écrit gardent leur structure
                {d.apercu.lieuxDeplaces ? <>, sauf {nf.format(d.apercu.lieuxDeplaces)} au rattachement douteux qui passent à la structure que leur lieu écrit désigne sans doute possible</> : null}.
              </p>
              <Tableau>
                <thead>
                  <tr>
                    <th>Règle</th>
                    <th>Ce qu’elle fait</th>
                    <th className="text-right">Agents</th>
                  </tr>
                </thead>
                <tbody>
                  {REGLES.map((r) => (
                    <tr key={r.code}>
                      <td className="font-medium whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 align-middle text-marque-700">{r.icone}</span> {r.libelle}
                      </td>
                      <td className="text-zinc-600">{r.detail}</td>
                      <td className="text-right font-semibold tabular-nums">{nf.format(d.apercu!.parRegle[r.code] ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
              {d.apercu.ecolesCreees > 0 && (
                <div className="rounded-2xl bg-marque-50 p-4">
                  <div className="font-semibold text-marque-800">{nf.format(d.apercu.ecolesCreees)} école(s) à créer dans l’organigramme, chacune sous une inspection (jamais sous une DDEPPSA)</div>
                  <ul className="mt-1 list-disc pl-5 text-zinc-600">
                    {(Object.keys(SOUS) as Sous[])
                      .filter((k) => d.apercu!.ecolesSous[k])
                      .map((k) => (
                        <li key={k}>
                          {nf.format(d.apercu!.ecolesSous[k]!)} sous {SOUS[k]}
                        </li>
                      ))}
                  </ul>
                  <div className="mt-2 text-[12px] text-zinc-500">
                    Les plus nombreuses :{" "}
                    {d.apercu.ecoles
                      .slice(0, 12)
                      .map((x) => `${x.nom}${x.cycle ? ` (${CYCLES[x.cycle]?.toLowerCase() ?? x.cycle})` : ""} · ${x.fiches}`)
                      .join(" ; ")}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                {peutLancer ? (
                  <Bouton variante="principal" chargement={envoi} onClick={() => void lancer()}>
                    <CheckCircle2 /> Placer tous les agents
                  </Bouton>
                ) : (
                  <span className="text-zinc-500">Le placement est lancé par le DG (ou un administrateur).</span>
                )}
              </div>
            </div>
          )}
        </Carte>
      )}
    </div>
  );
}

/** Le compte rendu, une fois l'opération faite. */
function Termine({ d }: { d: Extract<Etat, { etat: "FAIT" }> }) {
  const r = d.resume;
  const le = new Date(d.le);
  const deps = Object.entries(r.parDepartement).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...deps.map(([, n]) => n));
  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-marque-700 via-marque-600 to-marque-500 p-8 text-white shadow-doux">
        <div className="absolute -top-16 -right-16 size-64 rounded-full bg-white/10" />
        <div className="absolute right-40 -bottom-20 size-48 rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-center gap-6">
          <div className="flex size-20 shrink-0 items-center justify-center rounded-full bg-white/15 ring-4 ring-white/20">
            <CheckCircle2 className="size-11" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium tracking-wide text-white/80 uppercase">Opération réalisée</div>
            <h1 className="mt-1 text-[28px] leading-tight font-semibold">Tous les agents ont reçu leur lieu de service</h1>
            <p className="mt-2 max-w-3xl text-[14px] text-white/85">
              Chaque agent de la base du personnel est rattaché à une école ou à une administration réelle de l’organigramme. Le lieu de service et la structure sont une seule
              information, la même partout : fiche, pages des écoles, notes, Excel.
            </p>
            <div className="mt-3 text-[12px] text-white/70">
              Placement général du {le.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })} à {le.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              {d.par ? `, par ${d.par}` : ""}.
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tuile icone={<Users className="size-5" />} libelle="Agents dans la base" valeur={nf.format(d.total)} detail={`${nf.format(d.total - d.sans)} avec leur lieu de service`} />
        <Tuile icone={<MapPin className="size-5" />} libelle="Placés par l’opération" valeur={nf.format(r.placees)} detail={`en ${nf.format(r.duree)} s`} />
        <Tuile icone={<Sparkles className="size-5" />} libelle="Écoles ajoutées à l’organigramme" valeur={nf.format(r.ecolesCreees)} detail="chacune sous son inspection" />
        <Tuile icone={<CheckCircle2 className="size-5" />} libelle="Lieux écrits réglés" valeur={nf.format(r.lieuxGardes + r.lieuxDeplaces)} detail={r.lieuxDeplaces ? `dont ${nf.format(r.lieuxDeplaces)} corrigés` : "structure confirmée"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Carte titre="Comment chaque agent a été placé">
          <ul className="space-y-2.5 text-[13px]">
            {REGLES.filter((x) => r.parRegle[x.code]).map((x) => (
              <li key={x.code} className="flex items-start gap-3">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-marque-50 text-marque-700">{x.icone}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-encre">{x.libelle}</span>
                    <span className="font-semibold tabular-nums">{nf.format(r.parRegle[x.code]!)}</span>
                  </div>
                  <div className="text-[12px] text-zinc-500">{x.detail}</div>
                </div>
              </li>
            ))}
          </ul>
          {d.depuis > 0 && <p className="mt-4 text-[12px] text-zinc-500">Depuis, {nf.format(d.depuis)} nouvelle(s) fiche(s) ont reçu leur lieu de service de la même façon, dès leur enregistrement.</p>}
        </Carte>

        <Carte titre="Agents placés, par département">
          <ul className="space-y-2 text-[13px]">
            {deps.map(([nom, n]) => (
              <li key={nom}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-encre">{nom}</span>
                  <span className="font-semibold tabular-nums">{nf.format(n)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-zinc-100">
                  <div className="h-1.5 rounded-full bg-marque-500" style={{ width: `${(100 * n) / max}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Carte>
      </div>
    </div>
  );
}

function Tuile({ icone, libelle, valeur, detail }: { icone: React.ReactNode; libelle: string; valeur: string; detail: string }) {
  return (
    <div className="rounded-3xl bg-white p-5 shadow-doux">
      <div className="flex size-9 items-center justify-center rounded-full bg-marque-50 text-marque-700">{icone}</div>
      <div className="mt-3 text-xs text-zinc-500">{libelle}</div>
      <div className="mt-0.5 text-2xl font-semibold text-encre tabular-nums">{valeur}</div>
      <div className="mt-1 text-[11px] text-zinc-400">{detail}</div>
    </div>
  );
}
