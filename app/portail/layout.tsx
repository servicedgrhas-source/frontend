import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { CadrePortail } from "@/components/portail-cadre";

// Montserrat, la police de texte du site free.fr (sa police de titres, « Iliad », appartient à Free et n'est pas libre).
// Hébergée avec l'application, comme Poppins : aucun appel à Google au chargement.
const montserrat = localFont({
  src: "../polices/montserrat-variable.woff2",
  weight: "300 800",
  style: "normal",
  display: "swap",
  variable: "--font-portail",
});

export const metadata: Metadata = {
  // Nom de l'onglet : celui du système, écrit comme le badge de l'en-tête (20/12/2026)
  title: { default: "SIGRHAS-MEPPSA", template: "%s · SIGRHAS-MEPPSA" },
  description:
    "Site de la Direction générale des ressources humaines et de l’administration scolaire (DGRHAS) du MEPPSA : démarches en ligne des agents, suivi des demandes, présentation de la direction, actualités et contacts.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0e1813" };

/** Site public de la DGRHAS : accueil institutionnel et services en ligne, sans compte. */
export default function LayoutPortail({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${montserrat.variable} ${montserrat.className}`}>
      <CadrePortail>{children}</CadrePortail>
    </div>
  );
}
