"use client";

import "@/app/portail/animations.css";
import { FilePlus2, LockKeyhole, Mail, MapPin, Menu, Phone, Search, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ACompleter } from "@/components/portail";
import { CONTENU, CONTENU_VIDE } from "@/lib/portail-contenu";
import { useContenuPortail } from "@/lib/portail";

const MENU = [
  { href: "/portail", libelle: "Accueil" },
  { href: "/portail/direction", libelle: "La Direction" },
  // Une seule entrée pour déposer une demande (DG, 14/12/2026) : le bouton vert, dans le menu
  { href: "/portail/demarches", libelle: "Faire une demande" },
  { href: "/portail/suivi", libelle: "Suivre ma demande" },
  { href: "/portail/actualites", libelle: "Actualités" },
  { href: "/portail/contact", libelle: "Contact" },
];

/** Rubrique du menu allumée pour une adresse : les formulaires relèvent des « Démarches », l'acte du « Suivi ». */
function rubrique(chemin: string) {
  if (/^\/portail\/(demarches|mutation|prestation|demande)/.test(chemin)) return "/portail/demarches";
  if (/^\/portail\/(suivi|acte)/.test(chemin)) return "/portail/suivi";
  const m = MENU.find((x) => x.href !== "/portail" && chemin.startsWith(x.href));
  return m?.href ?? (chemin === "/portail" ? "/portail" : "");
}

/** Pages du site qui gèrent elles-mêmes leur largeur ; les autres (formulaires, suivi, acte) gardent leur colonne étroite. */
const PAGES_DU_SITE = new Set(["/portail", "/portail/direction", "/portail/actualites", "/portail/contact"]);

/** Cadre du site public : bandeau officiel, menu, pied de page. */
export function CadrePortail({ children }: { children: React.ReactNode }) {
  const chemin = usePathname() ?? "/portail";
  const actif = rubrique(chemin);
  // Menu du téléphone : ouvert pour une page donnée, il se referme tout seul en changeant de page
  const [ouvertSur, setOuvertSur] = useState<string | null>(null);
  const ouvert = ouvertSur === chemin;
  const pageDuSite = PAGES_DU_SITE.has(chemin);
  // Le portail a été vu dans ce navigateur : « Espace agents » mène ensuite droit au système
  useEffect(() => {
    try {
      sessionStorage.setItem("dgrhas.portailVu", "1");
    } catch {
      /* stockage fermé */
    }
  }, []);

  // En-tête fixé au défilement. Il garde toujours la même place dans la page (la cale ci-dessous) :
  // en défilant, seuls des glissements (transform) le font bouger, sans jamais déplacer la page.
  // Avant, la page sautait, le navigateur réajustait le défilement et le menu « dansait » sans fin.
  const enTete = useRef<HTMLElement>(null);
  const bande = useRef<HTMLDivElement>(null);
  const [hauteur, setHauteur] = useState<number | null>(null);
  const [hauteurBande, setHauteurBande] = useState(0);
  // Bande noire partie (dès qu'on a un peu défilé) ; menu caché en descendant, revenu en remontant
  const [defile, setDefile] = useState(false);
  const [menuCache, setMenuCache] = useState(false);
  const suivi = useRef({ y: 0, cumul: 0, hauteur: 200 });

  useEffect(() => {
    const e = enTete.current;
    if (!e) return;
    const mesurer = () => {
      setHauteur(e.offsetHeight);
      setHauteurBande(bande.current?.offsetHeight ?? 0);
      suivi.current.hauteur = e.offsetHeight;
    };
    const ro = new ResizeObserver(mesurer);
    ro.observe(e);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let attente = 0;
    const s = suivi.current;
    s.y = window.scrollY;
    const suivre = () => {
      attente = 0;
      const y = Math.max(0, window.scrollY);
      const d = y - s.y;
      s.y = y;
      // Écarts cumulés dans un même sens : un petit rebond du pavé tactile ne fait rien bouger
      if (d && Math.sign(d) !== Math.sign(s.cumul)) s.cumul = 0;
      s.cumul += d;
      setDefile((v) => (v ? y > 4 : y > 40));
      if (y < s.hauteur) setMenuCache(false);
      else if (s.cumul > 40) setMenuCache(true);
      else if (s.cumul < -40) setMenuCache(false);
    };
    const auDefilement = () => {
      if (!attente) attente = requestAnimationFrame(suivre);
    };
    window.addEventListener("scroll", auDefilement, { passive: true });
    return () => {
      window.removeEventListener("scroll", auDefilement);
      if (attente) cancelAnimationFrame(attente);
    };
  }, []);

  const cache = menuCache && !ouvert;
  const glisse = "transition-transform duration-300 ease-out motion-reduce:transition-none";

  return (
    <div className="flex min-h-screen flex-col bg-white text-encre">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow">
        Aller au contenu
      </a>

      <header
        ref={enTete}
        className={`pointer-events-none fixed inset-x-0 top-0 z-40 print:hidden ${glisse}`}
        style={{ transform: defile && hauteurBande ? `translateY(-${hauteurBande}px)` : undefined }}
      >
        {/* Bandeau officiel : il glisse hors de l'écran dès qu'on défile */}
        <div ref={bande} className="pointer-events-auto hidden bg-nuit text-[12px] text-white/75 lg:block">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-1.5">
            {/* Demande du DG (20/12/2026) : à la place de « République du Congo | Unité – Travail – Progrès » */}
            <span className="font-semibold tracking-[0.12em]">PORTAIL OFFICIEL DE LA DGRHAS</span>
            <Link href="/connexion" className="inline-flex items-center gap-1.5 font-semibold text-white hover:underline">
              <LockKeyhole className="size-3.5" /> Espace agents
            </Link>
          </div>
        </div>

        {/* Identité : toujours visible, au-dessus du menu qui glisse dessous */}
        <div className={`pointer-events-auto relative z-10 bg-white transition-shadow duration-300 ${defile && cache ? "shadow-[0_2px_12px_rgb(16_24_20/0.08)]" : ""}`}>
          <div className="bandeau-national h-1" aria-hidden />
          <div className="border-b border-zinc-200">
            <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6 lg:py-4">
              <Link href="/portail" className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                <Image src="/armoiries.png" alt="Armoiries de la République du Congo" width={64} height={64} className="size-11 shrink-0 object-contain sm:size-14" priority />
                {/* Centrée, comme les en-têtes officiels (DG, 14/12/2026) */}
                <span className="min-w-0 border-l border-zinc-200 pl-3 leading-tight sm:pl-4 sm:text-center">
                  <span className="block text-[10px] font-semibold tracking-[0.14em] text-zinc-500 uppercase sm:text-[11px]">{CONTENU.republique}</span>
                  {/* Deux lignes, coupées là où la DGRHAS l'a demandé */}
                  <span className="hidden text-[12px] text-zinc-600 sm:block">
                    {CONTENU.ministereLignes.map((l) => (
                      <span key={l} className="block">
                        {l}
                      </span>
                    ))}
                  </span>
                  {/* Téléphone (DG, 21/12/2026) : République du Congo, MEPPSA, Portail officiel de la DGRHAS */}
                  <span className="block text-[16px] font-bold tracking-tight sm:hidden">{CONTENU.sigleMinistere}</span>
                  <span className="mt-0.5 hidden text-[15px] font-bold tracking-tight sm:block lg:text-[17px]">
                    {CONTENU.directionLignes.map((l) => (
                      <span key={l} className="block">
                        {l}
                      </span>
                    ))}
                  </span>
                  {/* Le système de gestion de la DGRHAS, nommé sur le site (DG, 14/12/2026) : un seul ensemble */}
                  <span className="mt-1 hidden items-center gap-1.5 text-[11px] text-zinc-500 sm:flex sm:justify-center" title="Système d’Information de Gestion des Ressources Humaines et de l’Administration Scolaire du MEPPSA">
                    <span className="rounded-md bg-nuit px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-or-400">SIGRHAS-MEPPSA</span>
                    Système d’information de la DGRHAS
                  </span>
                  <span className="block truncate text-[11px] text-zinc-500 sm:hidden">Portail officiel de la {CONTENU.sigle}</span>
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setOuvertSur(ouvert ? null : chemin)}
                aria-expanded={ouvert}
                aria-controls="menu-portail"
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-zinc-300 px-3 py-2 text-[13px] font-semibold lg:hidden"
              >
                {ouvert ? <X className="size-5" /> : <Menu className="size-5" />}
                Menu
              </button>
            </div>
          </div>
        </div>

        {/* Menu principal. Ordinateur : il glisse sous l'identité en descendant, revient en remontant.
            Téléphone : il s'ouvre par-dessus la page, sans la pousser. */}
        <nav
          id="menu-portail"
          aria-label="Menu principal"
          className={`pointer-events-auto border-b border-zinc-200 bg-white max-lg:absolute max-lg:inset-x-0 max-lg:top-full max-lg:max-h-[calc(100dvh-80px)] max-lg:overflow-y-auto max-lg:shadow-[0_16px_32px_-12px_rgb(16_24_20/0.25)] ${ouvert ? "block" : "hidden"} lg:block ${glisse} ${
            cache ? "lg:-translate-y-full" : defile ? "shadow-[0_2px_12px_rgb(16_24_20/0.08)]" : ""
          }`}
        >
          <ul className="mx-auto flex max-w-6xl flex-col px-4 py-2 sm:px-6 lg:flex-row lg:items-center lg:gap-1 lg:py-0">
            {MENU.map((m) => (
              <li key={m.href}>
                <Link
                  href={m.href}
                  tabIndex={cache ? -1 : undefined}
                  aria-current={actif === m.href ? "page" : undefined}
                  className={
                    m.href === "/portail/demarches"
                      ? `my-1.5 flex items-center gap-2 rounded-full bg-marque-600 px-4 py-2.5 text-[15px] font-semibold text-white hover:bg-marque-700 lg:mx-1 lg:my-1.5 lg:text-[14px] ${actif === m.href ? "ring-2 ring-marque-300 ring-offset-1" : ""}`
                      : `block border-l-4 px-3 py-3 text-[15px] font-semibold lg:border-b-[3px] lg:border-l-0 lg:px-4 lg:py-3.5 lg:text-[14px] ${
                          actif === m.href ? "border-marque-500 text-marque-700" : "border-transparent text-zinc-700 hover:text-marque-700"
                        }`
                  }
                >
                  {m.href === "/portail/demarches" && <FilePlus2 className="size-4" />}
                  {m.href === "/portail/suivi" && <Search className="mr-1.5 inline size-4 align-[-3px]" />}
                  {m.libelle}
                </Link>
              </li>
            ))}
            <li className="mt-1 border-t border-zinc-100 pt-1 lg:hidden">
              <Link href="/connexion" className="flex items-center gap-2 border-l-4 border-transparent px-3 py-3 text-[15px] font-semibold text-zinc-700">
                <LockKeyhole className="size-4" /> Espace agents
              </Link>
            </li>
          </ul>
        </nav>
      </header>
      {/* Cale : la place de l'en-tête dans la page, toujours la même (avant la mesure : valeurs approchées) */}
      <div aria-hidden className={`shrink-0 print:hidden ${hauteur === null ? "h-[72px] sm:h-[85px] lg:h-[168px]" : ""}`} style={hauteur === null ? undefined : { height: hauteur }} />

      <main id="contenu" className={`flex-1 ${pageDuSite ? "" : "bg-fond"}`}>
        {pageDuSite ? children : <div className={`mx-auto w-full px-4 py-6 sm:py-10 ${chemin === "/portail/demarches" ? "max-w-4xl" : "max-w-2xl"}`}>{children}</div>}
      </main>

      <PiedDePage />
    </div>
  );
}

function PiedDePage() {
  const c = (useContenuPortail() ?? CONTENU_VIDE).contact;
  const lien = "pa-lien text-white/70 hover:text-white";
  return (
    <footer className="bg-nuit text-[14px] text-white print:hidden">
      <div className="bandeau-national h-1" aria-hidden />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        {/* Logo à gauche, tous les textes dans une même colonne à sa droite : ils commencent au même bord (20/12/2026) */}
        <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] content-start gap-x-3">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-white p-1.5">
            <Image src="/armoiries.png" alt="" width={48} height={48} className="h-full w-full object-contain" />
          </span>
          {/* République, puis le ministère, avant la DGRHAS (07/12/2026) */}
          <span className="leading-tight">
            <span className="block text-[11px] font-semibold tracking-[0.14em] text-white/55 uppercase">{CONTENU.republique}</span>
            <span className="mt-0.5 block text-[12px] leading-snug text-white/70">{CONTENU.ministere}</span>
            <span className="mt-1 block text-[17px] font-bold">{CONTENU.sigle}</span>
          </span>
          <p className="col-start-2 mt-4 text-[13px] leading-relaxed text-white/70">{CONTENU.direction}</p>
          <p className="col-start-2 mt-3 text-[12px] font-semibold tracking-wide text-or-300">{CONTENU.devise}</p>
        </div>

        <div>
          <h2 className="text-[13px] font-semibold tracking-wider text-white/50 uppercase">Services en ligne</h2>
          <ul className="mt-3 space-y-2">
            <li><Link className={lien} href="/portail/demarches">Faire une demande</Link></li>
            <li><Link className={lien} href="/portail/suivi">Suivre ma demande</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="text-[13px] font-semibold tracking-wider text-white/50 uppercase">La Direction</h2>
          <ul className="mt-3 space-y-2">
            <li><Link className={lien} href="/portail/direction#presentation">Présentation</Link></li>
            <li><Link className={lien} href="/portail/direction#missions">Missions</Link></li>
            <li><Link className={lien} href="/portail/direction#organisation">Organisation</Link></li>
            <li><Link className={lien} href="/portail/direction#textes">Textes de référence</Link></li>
            <li><Link className={lien} href="/portail/actualites">Actualités et communiqués</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="text-[13px] font-semibold tracking-wider text-white/50 uppercase">Nous contacter</h2>
          <ul className="mt-3 space-y-3 text-white/75">
            <li className="flex gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-white/45" />
              {c.adresse ? <span>{c.adresse}</span> : <ACompleter quoi="adresse" sombre />}
            </li>
            <li className="flex gap-2.5">
              <Phone className="mt-0.5 size-4 shrink-0 text-white/45" />
              {c.telephone ? <span>{c.telephone}</span> : <ACompleter quoi="téléphone" sombre />}
            </li>
            <li className="flex gap-2.5">
              <Mail className="mt-0.5 size-4 shrink-0 text-white/45" />
              {c.courriel ? <span className="break-all">{c.courriel}</span> : <ACompleter quoi="courriel" sombre />}
            </li>
          </ul>
          <Link href="/portail/contact" className="mt-4 inline-block font-semibold text-white hover:underline">
            Tous les contacts →
          </Link>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-[12px] text-white/50 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            © {CONTENU.republique} · {CONTENU.sigleMinistere} · {CONTENU.sigle}
          </span>
          <Link href="/connexion" className="hover:text-white hover:underline">
            Accès réservé aux agents de la DGRHAS
          </Link>
        </div>
      </div>
    </footer>
  );
}
