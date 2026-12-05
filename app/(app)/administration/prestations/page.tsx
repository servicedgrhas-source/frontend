"use client";

import { ArrowLeft, PencilLine, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { filtrerSouple } from "@/components/liste-cherchable";
import { useSession } from "@/components/session";
import { Aide, Alerte, Annonce, Badge, Bouton, BoutonIcone, Carte, Champ, Chargement, EnTete, Liste, Modale, Saisie, Segments, Tableau, Vide, Zone } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";
import { preparer } from "@/lib/recherche-souple";

interface Type {
  code: string;
  numero: number;
  libelle: string;
  acte: string | null;
  pieces: string[];
  circuitExterne: boolean;
  etapesInternes: string[];
  decision: string;
  decisionTexte: string | null;
  motifMutation: string | null;
  actif: boolean;
  /** Prestation du module « Demandes de prestations » : nom et pièces y sont fixés. */
  module: boolean;
  piecesModule?: { libelle: string; obligatoire: boolean }[];
}

const DECISION: Record<string, string> = {
  LIEU_SERVICE: "Lieu de service",
  DDEPPSA: "Directeur départemental (DDEPPSA)",
  DGRHAS: "DGRHAS",
};

type Filtre = "toutes" | "ouvertes" | "fermees";

/**
 * Circuits des prestations : pour chaque demande, par où elle passe (voie hiérarchique, bureaux de la
 * DGRHAS), qui décide, et si elle peut être déposée (« ouverte »). Rangée avec les demandes de
 * prestations (05/12/2026).
 */
export default function CircuitsPrestations() {
  const { profil } = useSession();
  const types = useApi<Type[]>("/prestations");
  const [edition, setEdition] = useState<Type | null>(null);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("toutes");
  const prepares = useMemo(
    () =>
      (types.donnees ?? []).map((t) => {
        const texte = `${t.numero || ""} ${t.libelle} ${t.acte ?? ""} ${t.etapesInternes.join(" ")}`;
        return { item: t, prepare: preparer(texte), texte };
      }),
    [types.donnees],
  );
  if (!peut.traiter(profil.role) && !accesDonne(profil)) return <Alerte>Accès réservé à la DGRHAS.</Alerte>;
  // Informatique : les circuits se consultent seulement (DG, 08/11/2026)
  const dg = peut.modifierConfiguration(profil.role);

  const tous = types.donnees ?? [];
  const nbOuvertes = tous.filter((t) => t.actif).length;
  const trouves = filtrerSouple(q, prepares).filter((t) => (filtre === "ouvertes" ? t.actif : filtre === "fermees" ? !t.actif : true));

  return (
    <div className="space-y-5">
      <EnTete
        titre="Circuits des prestations"
        sousTitre="Pour chaque demande : par où elle passe avant d’être décidée, et qui décide. Une prestation « ouverte » se dépose au bureau et sur le portail des agents ; « fermée », elle n’est proposée nulle part."
        actions={
          <Link href="/prestations">
            <Bouton>
              <ArrowLeft /> Demandes de prestations
            </Bouton>
          </Link>
        }
      />
      <Annonce ton={message?.ton} fermer={() => setMessage(null)}>
        {message?.texte}
      </Annonce>
      {!types.donnees ? (
        <Chargement />
      ) : (
        <Carte>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[260px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
              <Saisie className="w-full pl-9" placeholder="Rechercher une prestation, un acte, un bureau (BMP…)" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Segments
              valeur={filtre}
              changer={setFiltre}
              options={[
                { valeur: "toutes", libelle: `Toutes (${tous.length})` },
                { valeur: "ouvertes", libelle: `Ouvertes (${nbOuvertes})` },
                { valeur: "fermees", libelle: `Fermées (${tous.length - nbOuvertes})` },
              ]}
            />
          </div>
          {trouves.length === 0 ? (
            <Vide>Aucune prestation ne correspond.</Vide>
          ) : (
            <Tableau>
              <thead>
                <tr>
                  <th className="w-10">N°</th>
                  <th>Prestation · acte délivré</th>
                  <th>Circuit</th>
                  <th>
                    <span className="inline-flex items-center gap-1">
                      Décision <Aide>Là où le document dit « DGRHAS-Ministre », le circuit s’arrête au DGRHAS : la décision du Ministre est sa signature.</Aide>
                    </span>
                  </th>
                  <th>Dépôt</th>
                  {dg && <th className="w-10" />}
                </tr>
              </thead>
              <tbody>
                {trouves.map((t) => (
                  <tr key={t.code}>
                    <td className="tabular-nums text-zinc-400">{t.numero || "—"}</td>
                    <td>
                      <div className="font-medium">{t.libelle}</div>
                      <div className="text-[11px] text-zinc-400">
                        {t.acte} · {t.pieces.length} pièce(s){!t.module && " · module des mutations"}
                      </div>
                    </td>
                    <td className="text-[12px]">
                      {t.decision === "LIEU_SERVICE" ? "Sur place" : t.circuitExterne ? "Voie hiérarchique" : "Directement à la DGRHAS"}
                      {t.decision === "DGRHAS" && t.etapesInternes.length > 0 && <div className="text-zinc-500">DGRHAS : {t.etapesInternes.join(" → ")}</div>}
                    </td>
                    <td className="text-[12px]">{t.decisionTexte ?? DECISION[t.decision]}</td>
                    <td>{t.actif ? <Badge ton="vert">ouverte</Badge> : <Badge>fermée</Badge>}</td>
                    {dg && (
                      <td>
                        <BoutonIcone libelle="Régler le circuit" onClick={() => setEdition(t)}>
                          <PencilLine />
                        </BoutonIcone>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Tableau>
          )}
        </Carte>
      )}
      {edition && (
        <EditionType
          t={edition}
          fermer={() => setEdition(null)}
          apres={(t) => {
            setEdition(null);
            setMessage({ ton: "vert", texte: `« ${t.libelle} » : circuit enregistré${t.actif ? ", ouverte aux demandes" : ", fermée aux demandes"}.` });
            types.recharger();
          }}
        />
      )}
    </div>
  );
}

function EditionType({ t, fermer, apres }: { t: Type; fermer: () => void; apres: (t: Type) => void }) {
  const [f, setF] = useState({
    libelle: t.libelle,
    pieces: t.pieces.join("\n"),
    circuitExterne: t.circuitExterne,
    etapesInternes: t.etapesInternes.join(", "),
    decision: t.decision,
    actif: t.actif,
  });
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <Modale titre={t.libelle} ouverte large fermer={fermer}>
      <div className="space-y-4">
        {erreur && <Alerte>{erreur}</Alerte>}

        <section className="space-y-3">
          <h3 className="text-[13px] font-semibold text-zinc-700">Circuit</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <Champ libelle="Décideur final">
              <Liste value={f.decision} onChange={(e) => setF({ ...f, decision: e.target.value })} options={Object.entries(DECISION).map(([k, v]) => ({ valeur: k, libelle: v }))} />
            </Champ>
            <Champ libelle="Étapes à la DGRHAS (sigles, dans l’ordre)" aide="Ex. BMP, SR, DRSC, DGRHAS (le dernier décide)">
              <Saisie value={f.etapesInternes} disabled={f.decision !== "DGRHAS"} onChange={(e) => setF({ ...f, etapesInternes: e.target.value })} />
            </Champ>
          </div>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={f.circuitExterne} onChange={(e) => setF({ ...f, circuitExterne: e.target.checked })} /> Passe par la voie
            hiérarchique (établissement, inspection, DDEPPSA…)
          </label>
        </section>

        <section className="space-y-2 rounded-2xl bg-zinc-50 p-3">
          <label className="flex items-center gap-2 text-[13px] font-medium">
            <input type="checkbox" checked={f.actif} onChange={(e) => setF({ ...f, actif: e.target.checked })} /> Ouverte aux demandes
          </label>
          <p className="text-[12px] text-zinc-500">
            {f.actif
              ? "Proposée au bureau (Déposer une demande de prestation) et sur le portail des agents."
              : "Proposée nulle part : plus aucune nouvelle demande. Les demandes déjà déposées continuent leur circuit."}
          </p>
        </section>

        {t.module ? (
          <section className="space-y-2">
            <h3 className="text-[13px] font-semibold text-zinc-700">
              Pièces demandées <span className="font-normal text-zinc-400">(celles du formulaire de demande ; elles ne se changent pas ici)</span>
            </h3>
            <ul className="space-y-1 text-[13px]">
              {(t.piecesModule ?? []).map((p) => (
                <li key={p.libelle} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-zinc-400" />
                  <span>
                    {p.libelle} {!p.obligatoire && <span className="text-zinc-400">(facultative)</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="space-y-3">
            <h3 className="text-[13px] font-semibold text-zinc-700">Demande de mutation</h3>
            <Champ libelle="Intitulé">
              <Saisie value={f.libelle} onChange={(e) => setF({ ...f, libelle: e.target.value })} />
            </Champ>
            <Champ libelle="Pièces exigées (une par ligne)" aide="Elles s’affichent comme une liste à cocher dans le formulaire de mutation.">
              <Zone rows={6} value={f.pieces} onChange={(e) => setF({ ...f, pieces: e.target.value })} />
            </Champ>
          </section>
        )}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Bouton onClick={fermer}>Annuler</Bouton>
        <Bouton
          variante="principal"
          onClick={async () => {
            try {
              const r = await api.put<Type>(`/prestations/${t.code}`, {
                ...(t.module ? {} : { libelle: f.libelle, pieces: f.pieces.split("\n").map((x) => x.trim()).filter(Boolean) }),
                circuitExterne: f.circuitExterne,
                etapesInternes: f.etapesInternes.split(/[,→>]/).map((x) => x.trim()).filter(Boolean),
                decision: f.decision,
                actif: f.actif,
              });
              apres({ ...t, ...r, libelle: t.module ? t.libelle : r.libelle });
            } catch (e) {
              setErreur((e as Error).message);
            }
          }}
        >
          Enregistrer
        </Bouton>
      </div>
    </Modale>
  );
}
