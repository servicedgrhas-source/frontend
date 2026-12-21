"use client";

import { CheckCircle2, FileText, Printer, Save, Smartphone } from "lucide-react";
import { useState } from "react";
import { AUTOMATIQUES_TERRAIN, EXIGEES_TERRAIN, type ChampFiche, type ConfigRecensement, TYPES_TERRAIN, useConfigRecensement } from "@/components/recensement/commun";
import { useSession } from "@/components/session";
import { Alerte, Badge, Bouton, Carte, Chargement, EnTete, cx } from "@/components/ui";
import { api } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

/*
 * Rubriques recensées sur le terrain (18/12/2026) : la fiche a beaucoup de rubriques ; ici, le DG
 * choisit celles que les recenseurs demandent sur place. Les autres se remplissent au bureau. Celles
 * qui se remplissent toutes seules (lieu, rattachements, position) ne se choisissent pas.
 * Le choix est gardé dans la configuration de la fiche (champ « terrain »).
 */

/** D'où vient une rubrique qui ne se demande pas sur le terrain (18/12/2026) : dit pour chacune. */
const SOURCE_AUTOMATIQUE: Record<string, string> = {
  LIEU_SERVICE: "vient de la structure où l’agent est recensé",
  VILLE: "vient de la structure où l’agent est recensé",
  DEPARTEMENT: "vient de la structure où l’agent est recensé",
  INSPECTION: "vient de la structure où l’agent est recensé",
  DIRECTION_GENERALE: "vient du bureau choisi sur le téléphone (« Son bureau »)",
  DIRECTION_CENTRALE: "vient du bureau choisi sur le téléphone (« Son bureau »)",
  SERVICE: "vient du bureau choisi sur le téléphone (« Son bureau »)",
  BUREAU: "vient du bureau choisi sur le téléphone (« Son bureau »)",
  POSITION: "suit les actes de carrière (détachement, disponibilité, retraite…) ; sans acte : en activité",
};

const possible = (ch: ChampFiche) => !AUTOMATIQUES_TERRAIN.includes(ch.code) && TYPES_TERRAIN.includes(ch.type);
const demandee = (ch: ChampFiche) => ch.actif && possible(ch) && ch.terrain !== false;
// (le nom et le statut font la fiche : toujours demandés)
const TOUJOURS = ["NOMS_PRENOMS"];

export default function RubriquesRecensees() {
  const { profil } = useSession();
  const rep = useConfigRecensement();
  const [c, setC] = useState<ConfigRecensement | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [envoiWord, setEnvoiWord] = useState(false);
  const modifiable = peut.modifierConfiguration(profil.role) || accesDonne(profil);

  if (rep.donnees && !c) setC(structuredClone(rep.donnees.configuration));
  if (rep.erreur) return <Alerte>{rep.erreur}</Alerte>;
  if (!rep.donnees || !c) return <Chargement />;
  const change = JSON.stringify(c.champs.map((x) => x.terrain ?? null)) !== JSON.stringify(rep.donnees.configuration.champs.map((x) => x.terrain ?? null));
  const actifs = c.champs.filter((x) => x.actif && possible(x));
  const nDemandees = actifs.filter(demandee).length;
  const libelleStatut = (code: string) => c.statuts.find((s) => s.code === code)?.libelle.toLowerCase() ?? code;
  const obligation = (ch: ChampFiche) =>
    !ch.obligatoirePour.length ? (EXIGEES_TERRAIN.includes(ch.code) ? "exigée sur le terrain" : "facultative") : ch.obligatoirePour.length >= c.statuts.filter((s) => s.actif).length ? "obligatoire pour tous" : `obligatoire : ${ch.obligatoirePour.map(libelleStatut).join(", ")}`;

  const poser = (codes: string[], oui: boolean) => {
    setMessage(null);
    setC({ ...c, champs: c.champs.map((x) => (codes.includes(x.code) && !TOUJOURS.includes(x.code) ? { ...x, terrain: oui ? null : false } : x)) });
  };
  // Imprimer les rubriques cochées (DG, 21/12/2026) : pour que les agents sachent ce qu'on leur demandera
  const imprimable = profil.role !== "VISITEUR";
  const word = async () => {
    setEnvoiWord(true);
    setErreur(null);
    try {
      const le = new Date().toLocaleDateString("fr-FR").replaceAll("/", "-");
      await api.telecharger("/recensement/configuration/terrain/word", `Rubriques recensées sur le terrain ${le}.docx`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoiWord(false);
    }
  };
  const enregistrer = async () => {
    setEnvoi(true);
    setErreur(null);
    setMessage(null);
    try {
      // (seulement le choix : rien d'autre ne change dans la fiche, rien à recalculer)
      await api.put<ConfigRecensement>("/recensement/configuration/terrain", { retirees: c.champs.filter((x) => x.terrain === false).map((x) => x.code) });
      await rep.recharger?.();
      setMessage(`Enregistré : ${nDemandees} rubrique(s) demandée(s) sur le terrain. Sur chaque téléphone, touchez « Recharger depuis la base » pour les recevoir.`);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="space-y-4">
      <EnTete
        titre="Rubriques recensées sur le terrain"
        sousTitre="Cochez ce que les recenseurs demandent sur place. Ce qui n’est pas coché reste dans la fiche : il se remplira au bureau."
      />
      <div className="rounded-xl bg-marque-50 px-4 py-3 text-[14px] text-marque-900 ring-1 ring-marque-200">
        <span className="flex items-center gap-2">
          <Smartphone className="size-4 shrink-0" />
          <span>
            <strong>
              {nDemandees} rubrique(s) sur {actifs.length}
            </strong>{" "}
            demandées sur le terrain. Moins il y en a, plus le recensement va vite.
          </span>
        </span>
      </div>
      {erreur && <Alerte>{erreur}</Alerte>}
      {message && <Alerte ton="vert">{message}</Alerte>}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {modifiable && (
          <div className="flex flex-wrap gap-2">
            <Bouton onClick={() => poser(actifs.map((x) => x.code), true)}>Tout demander</Bouton>
            <Bouton
              onClick={() => {
                const obligatoires = actifs.filter((x) => x.obligatoirePour.length).map((x) => x.code);
                setC({ ...c, champs: c.champs.map((x) => (actifs.some((a) => a.code === x.code) && !TOUJOURS.includes(x.code) ? { ...x, terrain: obligatoires.includes(x.code) ? null : false } : x)) });
              }}
            >
              Seulement les obligatoires
            </Bouton>
          </div>
        )}
        {imprimable && (
          <div className="ml-auto flex flex-col items-end gap-1">
            <div className="flex flex-wrap gap-2">
              <Bouton disabled={change} onClick={() => window.open("/impression/rubriques-terrain", "_blank")} title="Les rubriques cochées, en A4 avec l’en-tête du ministère : « Enregistrer en PDF » depuis l’impression">
                <Printer /> Imprimer les rubriques cochées (PDF)
              </Bouton>
              <Bouton disabled={change || envoiWord} chargement={envoiWord} onClick={() => void word()} title="Les rubriques cochées en Word (modifiable)">
                <FileText /> Word
              </Bouton>
            </div>
            {change && <span className="text-[12px] text-zinc-500">Enregistrez d’abord le choix pour l’imprimer.</span>}
          </div>
        )}
      </div>
      {c.sections.map((sec) => {
        const champs = c.champs.filter((x) => x.section === sec.code && x.actif);
        if (!champs.length) return null;
        const choisissables = champs.filter(possible);
        const n = choisissables.filter(demandee).length;
        return (
          <Carte
            key={sec.code}
            titre={sec.libelle}
            actions={
              modifiable && choisissables.length ? (
                <span className="flex items-center gap-2 text-[12px]">
                  <Badge ton={n ? "vert" : "gris"}>
                    {n} / {choisissables.length}
                  </Badge>
                  <button type="button" className="cursor-pointer font-medium text-marque-700 hover:underline" onClick={() => poser(choisissables.map((x) => x.code), n < choisissables.length)}>
                    {n < choisissables.length ? "Tout cocher" : "Tout décocher"}
                  </button>
                </span>
              ) : undefined
            }
          >
            <ul className="divide-y divide-zinc-100">
              {champs.map((ch) => {
                const auto = AUTOMATIQUES_TERRAIN.includes(ch.code);
                const typeNon = !auto && !TYPES_TERRAIN.includes(ch.type);
                const toujours = TOUJOURS.includes(ch.code);
                const oui = demandee(ch);
                return (
                  <li key={ch.code}>
                    <label className={cx("flex min-h-12 items-center gap-3 py-2", auto || typeNon || toujours || !modifiable ? "cursor-default" : "cursor-pointer")}>
                      {auto || typeNon ? (
                        <CheckCircle2 className={cx("size-5 shrink-0", auto ? "text-marque-500" : "text-zinc-300")} />
                      ) : (
                        <input type="checkbox" className="size-5 shrink-0 accent-marque-600" checked={oui} disabled={!modifiable || toujours} onChange={(e) => poser([ch.code], e.target.checked)} />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className={cx("block text-[14px]", oui || auto ? "text-encre" : "text-zinc-500")}>{ch.libelle}</span>
                        <span className="block text-[12px] text-zinc-400">
                          {auto ? (SOURCE_AUTOMATIQUE[ch.code] ?? "ne se demande pas sur le terrain") : typeNon ? "se remplit au bureau (ne se saisit pas sur téléphone)" : toujours ? "toujours demandée" : obligation(ch)}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </Carte>
        );
      })}
      {modifiable && change && (
        <div className="sticky bottom-0 z-20 -mx-1 flex justify-center rounded-t-2xl border-t border-zinc-200 bg-white/95 p-3 backdrop-blur">
          <Bouton variante="principal" chargement={envoi} onClick={() => void enregistrer()}>
            <Save /> Enregistrer le choix ({nDemandees} rubriques)
          </Bouton>
        </div>
      )}
    </div>
  );
}
