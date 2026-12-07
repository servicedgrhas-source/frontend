"use client";

import { useLayoutEffect } from "react";

/**
 * Apparition des blocs au défilement, sur le site public (07/12/2026) : une seule surveillance
 * (IntersectionObserver) pour toute la page. Chaque bloc marqué data-apparait reçoit « pa-vu » en
 * entrant à l'écran, puis n'est plus surveillé : rien ne tourne pendant qu'on lit.
 * Les blocs ajoutés plus tard (catalogue chargé après coup) sont pris aussi.
 * Styles : app/portail/animations.css.
 */
export function Apparitions() {
  // Avant l'affichage : les blocs sous l'écran sont cachés avant que le lecteur les voie
  useLayoutEffect(() => {
    const racine = document.documentElement;
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    racine.classList.add("pa-anime");

    const surveillance = new IntersectionObserver(
      (entrees) => {
        for (const e of entrees) {
          // À l'écran, ou déjà dépassé (saut par un lien, défilement très rapide) : on le montre
          if (!e.isIntersecting && e.boundingClientRect.top > 0) continue;
          e.target.classList.add("pa-vu");
          surveillance.unobserve(e.target);
        }
      },
      // Dès que le bord du bloc dépasse le bas de l'écran (même une très longue liste sur téléphone)
      { rootMargin: "0px 0px -8% 0px", threshold: 0 },
    );
    const suivre = (dans: ParentNode) =>
      dans.querySelectorAll<HTMLElement>("[data-apparait]:not(.pa-vu)").forEach((el) => surveillance.observe(el));
    suivre(document);

    // Nouveaux blocs (listes chargées après l'affichage)
    const ajouts = new MutationObserver((changements) => {
      for (const c of changements)
        c.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          if (n.matches("[data-apparait]:not(.pa-vu)")) surveillance.observe(n);
          suivre(n);
        });
    });
    const contenu = document.getElementById("contenu") ?? document.body;
    ajouts.observe(contenu, { childList: true, subtree: true });

    // Fin d'un défilement (une fois par geste) : montrer ce qui a été sauté sans être vu
    const rattraper = () =>
      document.querySelectorAll<HTMLElement>("[data-apparait]:not(.pa-vu)").forEach((el) => {
        if (el.getBoundingClientRect().top < window.innerHeight) {
          el.classList.add("pa-vu");
          surveillance.unobserve(el);
        }
      });
    window.addEventListener("scrollend", rattraper, { passive: true });

    return () => {
      window.removeEventListener("scrollend", rattraper);
      surveillance.disconnect();
      ajouts.disconnect();
      racine.classList.remove("pa-anime");
    };
  }, []);
  return null;
}
