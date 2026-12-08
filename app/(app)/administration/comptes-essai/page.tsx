"use client";

import { FileDown, FlaskConical, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Bouton, Carte, Chargement, EnTete, SaisieDate, useConfirmation } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

interface ProfilEssai {
  cle: string;
  groupe: "DGRHAS" | "HORS_DGRHAS" | "PARTICULIERS";
  niveau: string;
  poste: string;
  lieu: string;
  email: string;
  libelleRole: string;
  note?: string;
}
interface Existant {
  id: string;
  email: string;
  nom: string;
  finAcces: string | null;
  actif: boolean;
  derniereConnexion: string | null;
}
interface Reponse {
  profils: ProfilEssai[];
  existants: Existant[];
  dureeMaxJours: number;
}

const GROUPES: { code: ProfilEssai["groupe"]; titre: string; aide: string }[] = [
  { code: "DGRHAS", titre: "Postes de la DGRHAS", aide: "Un compte par poste, avec les droits du poste (Administration › Droits)." },
  { code: "HORS_DGRHAS", titre: "Hors de la DGRHAS", aide: "DDEPPSA, service départemental, inspection, école, Cabinet et une autre direction générale." },
  { code: "PARTICULIERS", titre: "Comptes particuliers", aide: "Visiteur (lecture seule), Informatique, Pointage du bottin." },
];

const jour = (decalage: number) => {
  const d = new Date();
  d.setDate(d.getDate() + decalage);
  return d.toLocaleDateString("fr-CA", { timeZone: "Africa/Brazzaville" });
};
const dateCourte = (d: string | null) =>
  d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

/**
 * Comptes d'essai (07/12/2026) : un compte par type de profil, pour que les membres de la DGRHAS
 * essaient le système chacun à sa place. Créés d'un coup avec une date de fin, remis dans un Word
 * (adresse, mot de passe, code personnel), supprimés d'un coup après les essais.
 * Réservé au DG et au compte de départ (comme les droits).
 */
export default function ComptesEssai() {
  const { profil } = useSession();
  const ok = peut.parametrer(profil.role) || accesDonne(profil);
  const { donnees, erreur, recharger } = useApi<Reponse>(ok ? "/comptes-essai" : null);
  const [retires, setRetires] = useState<Set<string>>(new Set());
  const [fin, setFin] = useState(jour(14));
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [confirmation, demander] = useConfirmation();

  const choisis = useMemo(() => (donnees?.profils ?? []).filter((p) => !retires.has(p.cle)), [donnees, retires]);
  if (!ok) return <Alerte>Page réservée au DG.</Alerte>;

  const basculer = (cles: string[], garder: boolean) =>
    setRetires((r) => {
      const n = new Set(r);
      cles.forEach((c) => (garder ? n.delete(c) : n.add(c)));
      return n;
    });

  const creer = async () => {
    setMessage(null);
    if (!choisis.length) return setMessage({ ton: "rouge", texte: "Cochez au moins un compte." });
    if (!fin) return setMessage({ ton: "rouge", texte: "Choisissez la date de fin des essais." });
    setEnCours(true);
    try {
      const fd = new FormData();
      fd.append("donnees", JSON.stringify({ cles: choisis.map((p) => p.cle), finAcces: fin }));
      const [a, m, j] = jour(0).split("-");
      await api.telechargerPost("/comptes-essai", fd, `Comptes d'essai ${j}-${m}-${a}.docx`);
      setMessage({
        ton: "vert",
        texte: `${choisis.length} comptes prêts jusqu’au ${dateCourte(fin)} au soir. Le Word est téléchargé : remettez à chaque testeur sa ligne seulement.`,
      });
      recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    } finally {
      setEnCours(false);
    }
  };

  const supprimer = async () => {
    const n = donnees?.existants.length ?? 0;
    if (!(await demander(`Supprimer les ${n} comptes d’essai ? Ils ne pourront plus se connecter. Ce qu’ils ont fait reste dans le journal.`, "Oui, supprimer")))
      return;
    setMessage(null);
    try {
      const r = await api.delete<{ supprimes: number }>("/comptes-essai");
      setMessage({ ton: "vert", texte: `${r.supprimes} comptes d’essai supprimés.` });
      recharger();
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
    }
  };

  return (
    <div className="space-y-5">
      {confirmation}
      <EnTete
        titre="Comptes d'essai"
        sousTitre="Un compte pour chaque type de profil, pour que les membres de la DGRHAS essaient le système à la place de chacun. Le système les crée d’un coup et remet un Word avec l’adresse, le mot de passe et le code personnel de chaque compte."
      />
      <Alerte ton="jaune">
        Ces comptes travaillent sur les vraies données. Les testeurs ne traitent que des demandes qu’ils ont eux-mêmes créées et marquées « ESSAI » ; ils ne
        modifient aucune fiche réelle.
      </Alerte>
      {erreur && <Alerte ton="rouge">{erreur}</Alerte>}
      {message && <Alerte ton={message.ton}>{message.texte}</Alerte>}
      {!donnees && !erreur && <Chargement />}

      {donnees && (
        <>
          <Carte titre="1. Comptes à créer">
            <div className="space-y-6">
              {GROUPES.map((g) => {
                const liste = donnees.profils.filter((p) => p.groupe === g.code);
                if (!liste.length) return null;
                const tous = liste.every((p) => !retires.has(p.cle));
                return (
                  <div key={g.code}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <div className="text-[15px] font-semibold text-encre">
                          {g.titre} <span className="font-normal text-zinc-400">({liste.length})</span>
                        </div>
                        <div className="text-[12px] text-zinc-500">{g.aide}</div>
                      </div>
                      <Bouton variante="discret" onClick={() => basculer(liste.map((p) => p.cle), !tous)}>
                        {tous ? "Tout décocher" : "Tout cocher"}
                      </Bouton>
                    </div>
                    <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                      {liste.map((p) => {
                        const coche = !retires.has(p.cle);
                        return (
                          <label
                            key={p.cle}
                            className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 transition ${coche ? "bg-marque-50/60 ring-marque-200" : "bg-white ring-zinc-200"}`}
                          >
                            <input
                              type="checkbox"
                              className="mt-1 size-4 accent-marque-600"
                              checked={coche}
                              onChange={(e) => basculer([p.cle], e.target.checked)}
                            />
                            <span className="min-w-0">
                              <span className="block text-[13px] font-medium text-encre">{p.poste}</span>
                              <span className="block text-[12px] text-zinc-500">{p.lieu}</span>
                              <span className="block text-[11px] text-zinc-400">
                                {p.niveau}
                                {p.libelleRole !== p.niveau && ` · ${p.libelleRole}`}
                              </span>
                              {p.note && <span className="mt-1 block text-[11px] text-or-700">{p.note}</span>}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </Carte>

          <Carte titre="2. Fin des essais et Word">
            <div className="flex flex-wrap items-end gap-4">
              <label className="block">
                <span className="mb-1 block text-[12px] text-zinc-500">Les comptes s’arrêtent le soir du</span>
                <SaisieDate value={fin} onChange={setFin} aria-label="Fin des essais" />
              </label>
              <Bouton variante="principal" chargement={enCours} onClick={creer}>
                <FileDown className="size-4" /> Créer les {choisis.length} comptes et télécharger le Word
              </Bouton>
            </div>
            <p className="mt-3 text-[12px] text-zinc-500">
              Au plus {donnees.dureeMaxJours} jours. Chaque compte reçoit un testeur fictif (Testeur ALPHA, Testeur BRAVO…) : c’est le nom qui apparaît dans les historiques et les visas. Un compte qui existe déjà garde son testeur, mais reçoit un nouveau mot de passe et un nouveau code : l’ancien Word ne sert plus.
            </p>
          </Carte>

          <Carte
            titre={`Comptes d'essai existants (${donnees.existants.length})`}
            actions={
              donnees.existants.length > 0 && (
                <Bouton variante="danger" onClick={supprimer}>
                  <Trash2 className="size-4" /> Supprimer tous les comptes d’essai
                </Bouton>
              )
            }
          >
            {!donnees.existants.length ? (
              <p className="text-[13px] text-zinc-500">Aucun compte d’essai pour le moment.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase text-zinc-400">
                      <th className="py-2 pr-3 font-medium">Testeur</th>
                      <th className="py-2 pr-3 font-medium">Poste</th>
                      <th className="py-2 pr-3 font-medium">Adresse de connexion</th>
                      <th className="py-2 pr-3 font-medium">Fin d’accès</th>
                      <th className="py-2 font-medium">Dernière connexion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {donnees.existants.map((e) => {
                      const termine = !e.actif || (e.finAcces != null && e.finAcces < jour(0));
                      return (
                        <tr key={e.id} className="border-t border-zinc-100">
                          <td className="py-2 pr-3 text-encre">
                            <FlaskConical className="mr-1.5 inline size-3.5 text-or-600" aria-hidden />
                            {e.nom}
                          </td>
                          <td className="py-2 pr-3 text-zinc-600">
                            {donnees.profils.find((p) => p.email === e.email.toLowerCase())?.poste ?? e.nom.replace(/^Essai – /, "")}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[12px] text-zinc-600">{e.email}</td>
                          <td className={`py-2 pr-3 ${termine ? "text-rouge-600" : "text-zinc-600"}`}>
                            {dateCourte(e.finAcces)}
                            {termine && " (terminé)"}
                          </td>
                          <td className="py-2 text-zinc-500">{e.derniereConnexion ? dateCourte(e.derniereConnexion) : "Jamais"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Carte>
        </>
      )}
    </div>
  );
}
