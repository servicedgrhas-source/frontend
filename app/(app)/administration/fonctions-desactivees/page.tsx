"use client";

import { Ban } from "lucide-react";
import { useSession } from "@/components/session";
import { Alerte, Chargement, EnTete, Pastille } from "@/components/ui";
import { useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";

interface Fonction {
  page: string;
  libelle: string;
  api: string[];
  depuis: string;
  motif: string;
  cequiReste: string;
}

const date = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/**
 * Les écrans désactivés (DG, 05/12/2026) : gardés dans le code, retirés du menu et fermés sur le
 * serveur. La liste vient du serveur (`FONCTIONS_DESACTIVEES`).
 */
export default function FonctionsDesactivees() {
  const { profil } = useSession();
  const ok = peut.parametrer(profil.role) || accesDonne(profil);
  const { donnees, erreur } = useApi<Fonction[]>(ok ? "/fonctions-desactivees" : null);
  if (!ok) return <Alerte>Page réservée au DG et à l’administrateur.</Alerte>;

  return (
    <div className="space-y-5">
      <EnTete
        titre="Fonctions désactivées"
        sousTitre="Ces écrans ne sont plus dans le menu et le serveur les refuse, pour tout le monde. Leur code est gardé : rien de ce qu’ils ont enregistré n’est perdu. Pour en remettre un en service, demandez-le au développeur : il revient après la mise à jour."
      />
      {erreur && <Alerte ton="rouge">{erreur}</Alerte>}
      {!donnees && !erreur && <Chargement />}
      {donnees && !donnees.length && <Alerte ton="vert">Aucune fonction n’est désactivée.</Alerte>}
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {donnees?.map((f) => (
          <div key={f.page} className="flex flex-col rounded-3xl bg-white p-6 shadow-doux">
            <div className="flex items-start gap-3">
              <Pastille ton="gris">
                <Ban />
              </Pastille>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-zinc-400">Désactivé le {date(f.depuis)}</div>
                <div className="text-[16px] font-semibold text-encre">{f.libelle}</div>
              </div>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-zinc-600">{f.motif}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-zinc-500">
              <span className="font-medium text-zinc-600">Ce qui continue : </span>
              {f.cequiReste}
            </p>
            <div className="mt-3 text-[12px] text-zinc-400">Adresse fermée : {f.page}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
