"use client";

import { FilePlus2, Mail, MapPin, Menu, Phone, Search, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ACompleter } from "@/components/portail";
import { CONTENU } from "@/lib/portail-contenu";

const MENU = [
  { href: "/portail", libelle: "Accueil" },
  { href: "/portail/direction", libelle: "La Direction" },
  { href: "/portail/demarches", libelle: "Démarches en ligne" },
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
  // En-tête fixé au défilement : il se resserre, et le menu se cache en descendant puis revient dès qu'on remonte
  const [compact, setCompact] = useState(false);
  const [menuCache, setMenuCache] = useState(false);
  const dernierY = useRef(0);
  useEffect(() => {
    let attente = 0;
    const suivre = () => {
      attente = 0;
      const y = window.scrollY;
      const ecart = y - dernierY.current;
      setCompact(y > 60);
      if (y < 160) setMenuCache(false);
      else if (ecart > 6) setMenuCache(true);
      else if (ecart < -6) setMenuCache(false);
      if (Math.abs(ecart) > 6 || y < 160) dernierY.current = y;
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

  return (
    <div className="flex min-h-screen flex-col bg-white text-encre">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow">
        Aller au contenu
      </a>

      {/* Bandeau officiel : il part avec le défilement */}
      <div className="hidden bg-nuit text-[12px] text-white/75 print:hidden lg:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-1.5">
          <span>
            {CONTENU.republique} <span className="mx-1.5 text-white/30">|</span> {CONTENU.devise}
          </span>
          <span>
            {CONTENU.sigleMinistere} <span className="mx-1.5 text-white/30">·</span> {CONTENU.sigle}
          </span>
        </div>
      </div>

      <header className={`sticky top-0 z-40 bg-white/95 backdrop-blur transition-shadow print:hidden ${compact ? "shadow-[0_2px_12px_rgb(16_24_20/0.08)]" : ""}`}>
        <div className="bandeau-national h-1" aria-hidden />

        <div className="border-b border-zinc-200">
          <div className={`mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 transition-[padding] duration-300 sm:px-6 ${compact ? "lg:py-2.5" : "lg:py-5"}`}>
            <Link href="/portail" className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
              <Image src="/armoiries.png" alt="Armoiries de la République du Congo" width={64} height={64} className={`size-11 shrink-0 object-contain transition-[width,height] duration-300 sm:size-14 ${compact ? "lg:size-12" : "lg:size-16"}`} priority />
              <span className="min-w-0 border-l border-zinc-200 pl-3 leading-tight sm:pl-4">
                <span className="block text-[10px] font-semibold tracking-[0.14em] text-zinc-500 uppercase sm:text-[11px]">{CONTENU.republique}</span>
                <span className={`hidden text-[12px] text-zinc-600 sm:block ${compact ? "lg:hidden" : ""}`}>{CONTENU.ministere}</span>
                <span className="block text-[16px] font-bold tracking-tight sm:hidden">{CONTENU.sigle}</span>
                <span className="mt-0.5 hidden text-[15px] font-bold tracking-tight sm:block lg:text-[17px]">{CONTENU.direction}</span>
                <span className="block truncate text-[11px] text-zinc-500 sm:hidden">{CONTENU.sigleMinistere} · Ressources humaines</span>
              </span>
            </Link>
            <div className="hidden shrink-0 items-center gap-2 lg:flex">
              <Link href="/portail/suivi" className="inline-flex items-center gap-2 rounded-full border border-zinc-300 px-4 py-2.5 text-[14px] font-semibold hover:border-marque-500 hover:text-marque-700">
                <Search className="size-4" /> Suivre ma demande
              </Link>
              <Link href="/portail/demarches" className="inline-flex items-center gap-2 rounded-full bg-marque-600 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-marque-700">
                <FilePlus2 className="size-4" /> Faire une demande
              </Link>
            </div>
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

        {/* Menu principal : sur ordinateur, caché en descendant, de retour dès qu'on remonte */}
        <div className={`grid transition-[grid-template-rows] duration-300 ${menuCache && !ouvert ? "lg:grid-rows-[0fr]" : "lg:grid-rows-[1fr]"}`}>
          <nav id="menu-portail" aria-label="Menu principal" className={`overflow-hidden border-b border-zinc-200 bg-white ${ouvert ? "block" : "hidden"} lg:block`}>
            <ul className="mx-auto flex max-w-6xl flex-col px-4 py-2 sm:px-6 lg:flex-row lg:gap-1 lg:py-0">
              {MENU.map((m) => (
                <li key={m.href}>
                  <Link
                    href={m.href}
                    aria-current={actif === m.href ? "page" : undefined}
                    className={`block border-l-4 px-3 py-3 text-[15px] font-semibold lg:border-b-[3px] lg:border-l-0 lg:px-4 lg:py-4 lg:text-[14px] ${
                      actif === m.href ? "border-marque-500 text-marque-700" : "border-transparent text-zinc-700 hover:text-marque-700"
                    }`}
                  >
                    {m.libelle}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <main id="contenu" className={`flex-1 ${pageDuSite ? "" : "bg-fond"}`}>
        {pageDuSite ? children : <div className={`mx-auto w-full px-4 py-6 sm:py-10 ${chemin === "/portail/demarches" ? "max-w-4xl" : "max-w-2xl"}`}>{children}</div>}
      </main>

      <PiedDePage />
    </div>
  );
}

function PiedDePage() {
  const c = CONTENU.contact;
  const lien = "text-white/70 hover:text-white hover:underline";
  return (
    <footer className="bg-nuit text-[14px] text-white print:hidden">
      <div className="bandeau-national h-1" aria-hidden />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white p-1.5">
              <Image src="/armoiries.png" alt="" width={48} height={48} className="h-full w-full object-contain" />
            </span>
            <span className="leading-tight">
              <span className="block text-[11px] font-semibold tracking-[0.14em] text-white/55 uppercase">{CONTENU.republique}</span>
              <span className="block text-[17px] font-bold">{CONTENU.sigle}</span>
            </span>
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-white/70">
            {CONTENU.direction}
            <br />
            {CONTENU.ministere}
          </p>
          <p className="mt-3 text-[12px] font-semibold tracking-wide text-or-300">{CONTENU.devise}</p>
        </div>

        <div>
          <h2 className="text-[13px] font-semibold tracking-wider text-white/50 uppercase">Services en ligne</h2>
          <ul className="mt-3 space-y-2">
            <li><Link className={lien} href="/portail/demarches">Toutes les démarches</Link></li>
            <li><Link className={lien} href="/portail/mutation">Demande de mutation</Link></li>
            <li><Link className={lien} href="/portail/suivi">Suivre ma demande</Link></li>
            <li><Link className={lien} href="/portail#comment-faire">Comment faire une demande</Link></li>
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
