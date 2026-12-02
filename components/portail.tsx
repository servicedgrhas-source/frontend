import { ArrowRightLeft, BadgeCheck, CalendarClock, CalendarDays, ChevronRight, Coins, FilePen, HeartHandshake, History, LogOut, MapPinned, PenLine, ScrollText, Stamp, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";

/** Icône de chaque famille de démarches (catalogue des prestations). */
export const ICONE_FAMILLE = {
  AFFECTATION: MapPinned,
  NOMINATION: BadgeCheck,
  CERTIFICAT: Stamp,
  ATTESTATION: ScrollText,
  AUTORISATION: CalendarClock,
  CONGE: CalendarDays,
  CESSATION: LogOut,
  POSITION: ArrowRightLeft,
  CARRIERE: TrendingUp,
  SOLDE: Wallet,
  PRIME: Coins,
  RAPPEL: History,
  SOCIAL: HeartHandshake,
  RECTIFICATIF: FilePen,
};

/** Emplacement d'un texte, d'un nom ou d'un chiffre que la DGRHAS doit fournir (lib/portail-contenu.ts). */
export function ACompleter({ quoi, sombre = false }: { quoi?: string; sombre?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border border-dashed px-2 py-0.5 text-[12px] leading-snug font-medium ${
        sombre ? "border-white/30 bg-white/5 text-white/70" : "border-or-500/50 bg-or-50 text-or-700"
      }`}
    >
      <PenLine className="size-3.5 shrink-0" aria-hidden />
      <span>À compléter par la DGRHAS{quoi ? ` : ${quoi}` : ""}</span>
    </span>
  );
}

/** Bloc de texte encore vide : ce qui est attendu, en clair. */
export function BlocACompleter({ titre, attendu }: { titre: string; attendu: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-or-500/40 bg-or-50/60 p-5">
      <div className="flex items-center gap-2 text-[13px] font-semibold text-or-700">
        <PenLine className="size-4" aria-hidden /> À compléter par la DGRHAS
      </div>
      <p className="mt-1 text-[14px] font-semibold text-encre">{titre}</p>
      <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-600">{attendu}</p>
    </div>
  );
}

/** Haut d'une page intérieure : fil d'Ariane, titre et chapeau. */
export function EnTetePage({ titre, chapeau, fil }: { titre: string; chapeau?: string; fil?: { href: string; libelle: string }[] }) {
  return (
    <div className="border-b border-zinc-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <nav aria-label="Fil d’Ariane" className="flex flex-wrap items-center gap-1 text-[13px] text-zinc-500">
          <Link href="/portail" className="hover:text-marque-700 hover:underline">
            Accueil
          </Link>
          {(fil ?? []).map((f) => (
            <span key={f.href} className="flex items-center gap-1">
              <ChevronRight className="size-3.5" aria-hidden />
              <Link href={f.href} className="hover:text-marque-700 hover:underline">
                {f.libelle}
              </Link>
            </span>
          ))}
          <ChevronRight className="size-3.5" aria-hidden />
          <span className="text-encre">{titre}</span>
        </nav>
        <h1 className="mt-3 text-[28px] leading-tight font-bold tracking-tight text-encre sm:text-[38px]">{titre}</h1>
        {chapeau && <p className="mt-3 max-w-3xl text-[16px] leading-relaxed text-zinc-600 sm:text-[17px]">{chapeau}</p>}
      </div>
    </div>
  );
}

/** Titre de section du site : petit surtitre vert, titre, phrase d'introduction. */
export function TitreSection({ surtitre, titre, intro, id }: { surtitre?: string; titre: string; intro?: string; id?: string }) {
  return (
    <div className="max-w-3xl">
      {surtitre && <p className="text-[13px] font-semibold tracking-wider text-marque-700 uppercase">{surtitre}</p>}
      <h2 id={id} className="mt-1 scroll-mt-24 text-[24px] lg:scroll-mt-44 leading-tight font-bold tracking-tight text-encre sm:text-[30px]">
        {titre}
      </h2>
      {intro && <p className="mt-2 text-[15px] leading-relaxed text-zinc-600 sm:text-[16px]">{intro}</p>}
    </div>
  );
}

/** Date lisible : « 12 novembre 2026 ». */
export const dateLongue = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
