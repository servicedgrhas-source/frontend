"use client";

import { ExternalLink, ImagePlus, Megaphone, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSession } from "@/components/session";
import { Alerte, Annonce, Bouton, BoutonIcone, Carte, Champ, Chargement, EnTete, Liste, Modale, Saisie, SaisieDate, Segments, useConfirmation, Zone } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { accesDonne } from "@/lib/espaces";
import { peut } from "@/lib/libelles";
import { appelPublic, oublierContenuPortail, type ReferencesPortail } from "@/lib/portail";
import { CONTENU_VIDE, TYPES_ACTUALITE, imageActualite, type Actualite, type ContenuPortail } from "@/lib/portail-contenu";

type Volet = "presentation" | "mot" | "actualites" | "contact" | "departements";

const VOLETS: { valeur: Volet; libelle: string }[] = [
  { valeur: "presentation", libelle: "Présentation" },
  { valeur: "mot", libelle: "Mot du DG" },
  { valeur: "actualites", libelle: "Actualités" },
  { valeur: "contact", libelle: "Siège" },
  { valeur: "departements", libelle: "Directions départementales" },
];

/** Paragraphes ↔ texte : une ligne vide sépare deux paragraphes. */
const enTexte = (p: string[]) => p.join("\n\n");
const enParagraphes = (t: string) =>
  t
    .split(/\n\s*\n/)
    .map((x) => x.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);

const quand = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null;
const dateCourte = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const aujourdHui = () => new Date().toISOString().slice(0, 10);

const champsMot = (c: ContenuPortail) => ({ nom: c.motDuDirecteur.nom ?? "", titre: c.motDuDirecteur.titre ?? "", texte: enTexte(c.motDuDirecteur.texte) });
const champsContact = (c: ContenuPortail) => ({
  adresse: c.contact.adresse ?? "",
  boitePostale: c.contact.boitePostale ?? "",
  telephone: c.contact.telephone ?? "",
  courriel: c.contact.courriel ?? "",
  horaires: c.contact.horaires ?? "",
});
const champsDeps = (c: ContenuPortail): Record<string, { adresse: string; telephone: string }> =>
  Object.fromEntries(c.departements.map((d) => [d.departement, { adresse: d.adresse ?? "", telephone: d.telephone ?? "" }]));

/**
 * Administration › Site public (DG, vocal du 05/12/2026) : ce qui était « à compléter » sur le
 * portail se saisit ici et paraît tout de suite sur le site, sans toucher au code. Pas de chiffres :
 * le DG préfère les garder dans le système.
 */
export default function SitePublic() {
  const { profil } = useSession();
  const ok = peut.parametrer(profil.role) || accesDonne(profil);
  const lu = useApi<ContenuPortail>(ok ? "/portail-contenu" : null);
  if (!ok) return <Alerte>Page réservée au DG et à l’administrateur.</Alerte>;
  if (lu.erreur) return <Alerte ton="rouge">{lu.erreur}</Alerte>;
  if (!lu.donnees) return <Chargement />;
  return <Edition initial={{ ...CONTENU_VIDE, ...lu.donnees }} />;
}

/** Les champs, remplis avec ce qui est publié. */
function Edition({ initial }: { initial: ContenuPortail }) {
  const [volet, setVolet] = useState<Volet>("presentation");
  const [message, setMessage] = useState<{ ton: "vert" | "rouge"; texte: string } | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Ce qui est publié (dernier enregistrement) et ce qui est en cours de saisie
  const [publie, setPublie] = useState<ContenuPortail>(initial);
  const [presentation, setPresentation] = useState(() => enTexte(initial.presentation));
  const [mot, setMot] = useState(() => champsMot(initial));
  const [contact, setContact] = useState(() => champsContact(initial));
  const [deps, setDeps] = useState(() => champsDeps(initial));
  const [refs, setRefs] = useState<ReferencesPortail | null>(null);
  const [actu, setActu] = useState<Actualite | null>(null);
  const [confirmation, confirmer] = useConfirmation();

  // Le contenu lu remplit les champs (une fois, puis après chaque publication)
  const remplir = (c: ContenuPortail) => {
    setPublie(c);
    setPresentation(enTexte(c.presentation));
    setMot(champsMot(c));
    setContact(champsContact(c));
    setDeps(champsDeps(c));
  };
  // Les départements du site public (comme la page Contact), lus une fois
  useEffect(() => {
    let fini = false;
    appelPublic<ReferencesPortail>("/references")
      .then((r) => !fini && setRefs(r))
      .catch(() => undefined);
    return () => {
      fini = true;
    };
  }, []);

  // Les départements qui ont une direction départementale (comme la page Contact du site)
  const departements = useMemo(() => {
    if (!refs) return null;
    const avec = new Set(refs.structures.filter((s) => s.type === "DDEPPSA").map((s) => s.departementId));
    return refs.departements.filter((d) => avec.has(d.id)).map((d) => d.nom).sort((a, b) => a.localeCompare(b, "fr"));
  }, [refs]);

  // Ce qui partirait pour chaque volet (les autres volets restent tels qu'ils sont publiés)
  const brouillon: Record<Exclude<Volet, "actualites">, Partial<ContenuPortail>> = {
    presentation: { presentation: enParagraphes(presentation) },
    mot: { motDuDirecteur: { nom: mot.nom.trim() || null, titre: mot.titre.trim() || null, texte: enParagraphes(mot.texte) } },
    contact: {
      contact: {
        adresse: contact.adresse.trim() || null,
        boitePostale: contact.boitePostale.trim() || null,
        telephone: contact.telephone.trim() || null,
        courriel: contact.courriel.trim() || null,
        horaires: contact.horaires.trim() || null,
      },
    },
    departements: {
      departements: Object.entries(deps)
        .map(([departement, x]) => ({ departement, adresse: x.adresse.trim() || null, telephone: x.telephone.trim() || null }))
        .filter((x) => x.adresse || x.telephone),
    },
  };
  const memeChose = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const modifie = (v: Volet) =>
    v !== "actualites" && Object.entries(brouillon[v]).some(([k, val]) => !memeChose(val, publie[k as keyof ContenuPortail] ?? (k === "departements" ? [] : null)));

  const publier = async (partie: Partial<ContenuPortail>, texte: string) => {
    setEnCours(true);
    try {
      const base: ContenuPortail = { ...publie };
      delete base.modifieLe;
      delete base.modifiePar;
      const c = await api.put<ContenuPortail>("/portail-contenu", { ...base, ...partie });
      oublierContenuPortail();
      remplir(c);
      setMessage({ ton: "vert", texte });
      return true;
    } catch (e) {
      setMessage({ ton: "rouge", texte: (e as Error).message });
      return false;
    } finally {
      setEnCours(false);
    }
  };

  const pageDuSite: Record<Volet, string> = {
    presentation: "/portail/direction",
    mot: "/portail/direction#mot",
    actualites: "/portail/actualites",
    contact: "/portail/contact",
    departements: "/portail/contact",
  };

  const boutonPublier = (v: Exclude<Volet, "actualites">) => (
    <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
      <Bouton variante="principal" chargement={enCours} disabled={!modifie(v)} onClick={() => publier(brouillon[v], "Publié : le site public montre déjà le nouveau texte.")}>
        Publier sur le site
      </Bouton>
      {modifie(v) ? <span className="text-[13px] font-medium text-or-700">Modifié, pas encore publié</span> : <span className="text-[13px] text-zinc-400">Le site montre ce texte</span>}
    </div>
  );

  return (
    <div className="space-y-5">
      <EnTete
        titre="Site public"
        sousTitre="Ce que vous saisissez ici paraît sur le portail dès que vous cliquez « Publier sur le site ». Ce qui reste vide s’affiche « À compléter par la DGRHAS ». Pas de chiffres sur le portail : ils restent dans le système."
        actions={
          <a href={pageDuSite[volet]} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-[13px] font-semibold text-marque-700 shadow-doux hover:bg-marque-50">
            Voir sur le site <ExternalLink className="size-4" />
          </a>
        }
      />
      <Annonce ton={message?.ton ?? "vert"} fermer={() => setMessage(null)}>
        {message?.texte}
      </Annonce>
      {confirmation}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segments
          valeur={volet}
          options={VOLETS.map((v) => ({ valeur: v.valeur, libelle: modifie(v.valeur) ? `${v.libelle} •` : v.libelle }))}
          changer={setVolet}
        />
        {publie.modifieLe && (
          <span className="text-[12px] text-zinc-400">
            Dernière publication le {quand(publie.modifieLe)}
            {publie.modifiePar ? `, par ${publie.modifiePar}` : ""}
          </span>
        )}
      </div>

      {volet === "presentation" && (
        <Carte titre="La DGRHAS par elle-même" className="space-y-4">
          <Champ libelle="Présentation" aide="Sur la page « La Direction ». Laissez une ligne vide entre deux paragraphes.">
            <Zone rows={12} value={presentation} onChange={(e) => setPresentation(e.target.value)} placeholder="La direction générale des ressources humaines et de l’administration scolaire…" />
          </Champ>
          {boutonPublier("presentation")}
        </Carte>
      )}

      {volet === "mot" && (
        <Carte titre="Mot du directeur général" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Champ libelle="Nom">
              <Saisie value={mot.nom} onChange={(e) => setMot({ ...mot, nom: e.target.value })} maxLength={150} />
            </Champ>
            <Champ libelle="Titre exact" aide="Tel qu’il doit paraître sous la signature.">
              <Saisie value={mot.titre} onChange={(e) => setMot({ ...mot, titre: e.target.value })} maxLength={200} placeholder="Directeur général des ressources humaines et de l’administration scolaire" />
            </Champ>
          </div>
          <Champ libelle="Message" aide="Laissez une ligne vide entre deux paragraphes.">
            <Zone rows={12} value={mot.texte} onChange={(e) => setMot({ ...mot, texte: e.target.value })} />
          </Champ>
          {boutonPublier("mot")}
        </Carte>
      )}

      {volet === "actualites" && (
        <Carte
          titre={`Actualités et communiqués (${publie.actualites.length})`}
          actions={
            <Bouton variante="principal" onClick={() => setActu({ id: "", date: aujourdHui(), type: "Communiqué", titre: "", resume: "", texte: [] })}>
              <Plus className="size-4" /> Ajouter
            </Bouton>
          }
        >
          {!publie.actualites.length ? (
            <div className="py-10 text-center text-[13px] text-zinc-500">
              <Megaphone className="mx-auto mb-2 size-8 text-zinc-300" />
              Aucune actualité publiée. Les trois plus récentes paraissent sur l’accueil du site.
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {publie.actualites.map((a, i) => (
                <li key={a.id} className="flex items-start gap-3 py-3">
                  {a.image && (
                    // eslint-disable-next-line @next/next/no-img-element -- image publiée, servie par l'API
                    <img src={imageActualite(a.image)} alt="" className="h-16 w-24 shrink-0 rounded-lg bg-zinc-100 object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="rounded-full bg-marque-50 px-2 py-0.5 font-semibold text-marque-700">{a.type}</span>
                      <span className="text-zinc-500">{dateCourte(a.date)}</span>
                      {i < 3 && <span className="text-zinc-400">· sur l’accueil</span>}
                    </div>
                    <div className="mt-1 text-[14px] font-semibold text-encre">{a.titre}</div>
                    <p className="line-clamp-2 text-[13px] text-zinc-500">{a.resume}</p>
                  </div>
                  <BoutonIcone libelle="Modifier" onClick={() => setActu(a)}>
                    <Pencil className="size-4" />
                  </BoutonIcone>
                  <BoutonIcone
                    libelle="Retirer du site"
                    ton="rouge"
                    onClick={async () => {
                      if (await confirmer(`Retirer « ${a.titre} » du site public ?`, "Oui, retirer"))
                        await publier({ actualites: publie.actualites.filter((x) => x.id !== a.id) }, "Actualité retirée du site.");
                    }}
                  >
                    <Trash2 className="size-4" />
                  </BoutonIcone>
                </li>
              ))}
            </ul>
          )}
        </Carte>
      )}

      {volet === "contact" && (
        <Carte titre="Le siège de la DGRHAS" className="space-y-4">
          <p className="text-[13px] text-zinc-500">Sur la page Contact, l’accueil et le bas de toutes les pages du site.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <Champ libelle="Adresse">
              <Saisie value={contact.adresse} onChange={(e) => setContact({ ...contact, adresse: e.target.value })} maxLength={300} />
            </Champ>
            <Champ libelle="Boîte postale">
              <Saisie value={contact.boitePostale} onChange={(e) => setContact({ ...contact, boitePostale: e.target.value })} maxLength={100} />
            </Champ>
            <Champ libelle="Téléphone">
              <Saisie value={contact.telephone} onChange={(e) => setContact({ ...contact, telephone: e.target.value })} maxLength={100} placeholder="+242 …" />
            </Champ>
            <Champ libelle="Courriel">
              <Saisie type="email" value={contact.courriel} onChange={(e) => setContact({ ...contact, courriel: e.target.value })} maxLength={150} />
            </Champ>
            <Champ libelle="Horaires d’accueil" className="md:col-span-2">
              <Saisie value={contact.horaires} onChange={(e) => setContact({ ...contact, horaires: e.target.value })} maxLength={200} placeholder="Du lundi au vendredi, de 8 h à 14 h" />
            </Champ>
          </div>
          {boutonPublier("contact")}
        </Carte>
      )}

      {volet === "departements" && (
        <Carte titre="Les directions départementales" className="space-y-4">
          <p className="text-[13px] text-zinc-500">Une ligne par direction départementale de l’organigramme, sur la page Contact du site. Une ligne vide reste « à compléter ».</p>
          {!departements ? (
            <Chargement />
          ) : (
            <div className="divide-y divide-zinc-100">
              {departements.map((d) => {
                const x = deps[d] ?? { adresse: "", telephone: "" };
                const changer = (k: "adresse" | "telephone", v: string) => setDeps({ ...deps, [d]: { ...x, [k]: v } });
                return (
                  <div key={d} className="grid gap-2 py-3 md:grid-cols-[180px_1fr_220px] md:items-center">
                    <div className="text-[14px] font-semibold text-encre">{d}</div>
                    <Saisie aria-label={`Adresse, ${d}`} placeholder="Adresse" value={x.adresse} onChange={(e) => changer("adresse", e.target.value)} maxLength={300} />
                    <Saisie aria-label={`Téléphone, ${d}`} placeholder="Téléphone" value={x.telephone} onChange={(e) => changer("telephone", e.target.value)} maxLength={100} />
                  </div>
                );
              })}
            </div>
          )}
          {boutonPublier("departements")}
        </Carte>
      )}

      {actu && (
        <FenetreActualite
          key={actu.id || "nouvelle"}
          actu={actu}
          fermer={() => setActu(null)}
          enCours={enCours}
          enregistrer={async (a) => {
            const nouvelle = !a.id;
            const avec = nouvelle ? { ...a, id: `a${Date.now().toString(36)}` } : a;
            const liste = nouvelle ? [avec, ...publie.actualites] : publie.actualites.map((x) => (x.id === a.id ? avec : x));
            if (await publier({ actualites: liste }, nouvelle ? "Actualité publiée sur le site." : "Actualité modifiée sur le site.")) setActu(null);
          }}
        />
      )}
    </div>
  );
}

/** Ajouter ou modifier une actualité : type, date, titre, résumé, image, texte complet. */
function FenetreActualite({ actu, fermer, enCours, enregistrer }: { actu: Actualite; fermer: () => void; enCours: boolean; enregistrer: (a: Actualite) => void }) {
  const [a, setA] = useState<Actualite>(actu);
  const [texte, setTexte] = useState(() => enTexte(actu.texte));
  const manque = !a.titre.trim() ? "le titre" : !a.resume.trim() ? "le résumé" : null;
  // Image choisie dans cette fenêtre : montrée depuis l'ordinateur (elle n'est publiée qu'avec l'actualité)
  const [apercu, setApercu] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreurImage, setErreurImage] = useState<string | null>(null);
  async function choisirImage(f: File | undefined) {
    if (!f) return;
    setErreurImage(null);
    if (f.size > 5 * 1024 * 1024) {
      setErreurImage(`Image trop lourde (${(f.size / 1024 / 1024).toFixed(1).replace(".", ",")} Mo) : 5 Mo au plus. Réduisez-la avant de l’envoyer.`);
      return;
    }
    setEnvoi(true);
    try {
      const fd = new FormData();
      fd.append("image", f);
      const r = await api.post<{ image: string }>("/portail-contenu/image", fd);
      setA((x) => ({ ...x, image: r.image }));
      setApercu(URL.createObjectURL(f));
    } catch (e) {
      setErreurImage((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  }
  const imageMontree = apercu ?? (a.image ? imageActualite(a.image) : null);
  return (
    <Modale titre={a.id ? "Modifier l’actualité" : "Nouvelle actualité"} ouverte fermer={fermer} large>
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Champ libelle="Type">
            <Liste value={a.type} onChange={(e) => setA({ ...a, type: e.target.value as Actualite["type"] })} options={TYPES_ACTUALITE.map((t) => ({ valeur: t, libelle: t }))} />
          </Champ>
          <Champ libelle="Date de publication">
            <SaisieDate value={a.date} onChange={(d) => setA({ ...a, date: d })} />
          </Champ>
        </div>
        <Champ libelle="Titre">
          <Saisie value={a.titre} onChange={(e) => setA({ ...a, titre: e.target.value })} maxLength={250} autoFocus />
        </Champ>
        <Champ libelle="Résumé" aide="Deux ou trois phrases : c’est ce qui paraît sur l’accueil du site.">
          <Zone rows={3} value={a.resume} onChange={(e) => setA({ ...a, resume: e.target.value })} maxLength={800} />
        </Champ>
        <Champ libelle="Image (facultative)" aide="Photo JPEG, PNG ou WebP, 5 Mo au plus. Elle paraît en haut de la carte sur l’accueil du site et sous le titre dans la page Actualités.">
          <div className="flex flex-wrap items-center gap-3">
            {imageMontree && (
              // eslint-disable-next-line @next/next/no-img-element -- aperçu de l'image choisie
              <img src={imageMontree} alt="" className="h-24 w-40 rounded-lg bg-zinc-100 object-cover ring-1 ring-zinc-200" />
            )}
            <label className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[13px] font-medium hover:border-marque-400 ${envoi ? "pointer-events-none opacity-60" : ""}`}>
              <ImagePlus className="size-4" />
              {envoi ? "Envoi de l’image…" : imageMontree ? "Changer l’image" : "Choisir une image"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  void choisirImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {imageMontree && !envoi && (
              <button
                type="button"
                className="text-[13px] text-zinc-500 hover:text-rouge-600 hover:underline"
                onClick={() => {
                  setA((x) => ({ ...x, image: null }));
                  setApercu(null);
                }}
              >
                Retirer l’image
              </button>
            )}
          </div>
          {erreurImage && <p className="mt-2 text-[12px] text-rouge-600">{erreurImage}</p>}
        </Champ>
        <Champ libelle="Texte complet (facultatif)" aide="Sur la page Actualités, sous le résumé. Laissez une ligne vide entre deux paragraphes.">
          <Zone rows={8} value={texte} onChange={(e) => setTexte(e.target.value)} />
        </Champ>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {manque && <span className="text-[13px] text-zinc-500">Écrivez {manque} pour publier.</span>}
          <Bouton onClick={fermer}>Annuler</Bouton>
          <Bouton variante="principal" chargement={enCours} disabled={!!manque || !a.date || envoi} onClick={() => enregistrer({ ...a, texte: enParagraphes(texte) })}>
            Publier sur le site
          </Bouton>
        </div>
      </div>
    </Modale>
  );
}
