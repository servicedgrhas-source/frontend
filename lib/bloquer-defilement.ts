"use client";

import { useEffect } from "react";

/**
 * La page derrière une fenêtre ne défile plus tant que la fenêtre est ouverte (18/12/2026).
 * Un seul compteur pour toutes les fenêtres : fermées dans n'importe quel ordre, la page défile de
 * nouveau. Avant, chaque fenêtre remettait en se fermant ce qu'elle avait trouvé en s'ouvrant :
 * « Voir ses agents » ferme d'un coup l'organigramme et la fenêtre du bas, et la page restait figée.
 */
let ouvertes = 0;
let avant = "";

export function useBloquerDefilement(actif = true) {
  useEffect(() => {
    if (!actif) return;
    if (ouvertes++ === 0) {
      avant = document.body.style.overflow === "hidden" ? "" : document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    return () => {
      ouvertes = Math.max(0, ouvertes - 1);
      if (!ouvertes) document.body.style.overflow = avant;
    };
  }, [actif]);
}
