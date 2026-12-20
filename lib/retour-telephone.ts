"use client";

import { useEffect, useRef } from "react";

/**
 * Le bouton « retour » du téléphone (17/12/2026) : il doit faire comme le retour de l'écran. Chaque
 * fenêtre ouverte (fiche d'un agent, partie de l'école, fenêtre du bas, l'école elle-même) est une
 * « couche » ; il y a autant d'entrées dans l'historique du navigateur que de couches. « Retour »
 * ferme la couche du dessus au lieu de quitter la page (et l'application).
 *
 * L'historique n'est accordé aux couches qu'une fois l'écran stable (après les effets de React) :
 * une fenêtre fermée puis une autre ouverte dans le même instant ne touchent pas l'historique, et
 * aucun retour en arrière n'est lancé pendant qu'un autre est en route.
 * L'état de Next.js est recopié dans chaque entrée : sans lui, le routeur rechargerait la page.
 */
interface Couche {
  id: number;
  retour: () => void;
  /** L'école : « retour » ne la ferme pas, il demande (la couche reste, l'entrée est remise). */
  garder: boolean;
}

const couches: Couche[] = [];
let suivante = 1;
/** Les entrées que nous avons posées dans l'historique (au-dessus de la page). */
let posees = 0;
/** Un retour en arrière lancé par nous (fenêtre fermée par l'écran) : on attend qu'il arrive. */
let enRoute = false;
let prevu = false;
let ecoute = false;
/** La page où les entrées ont été posées (quittée par un lien : on n'y touche plus). */
let page = "";
/**
 * L'entrée de la page, puis celle de chaque couche. Le navigateur ne garde que 50 entrées : au-delà il
 * en jette d'anciennes, parfois les nôtres, et reculer « d'une de trop » sortait de l'application
 * (20/12/2026). On recule donc vers une entrée précise, si elle existe encore.
 */
let places: string[] = [];
interface Entrees {
  currentEntry: { key: string; index: number } | null;
  entries: () => { key: string }[];
}
/** (absent des navigateurs anciens : on compte alors les entrées, comme avant) */
const entrees = () => (window as unknown as { navigation?: Entrees }).navigation;
const ici = () => entrees()?.currentEntry?.key ?? "";

/** De combien reculer pour retrouver `n` couches : jamais plus loin que nos propres entrées. */
function recul(n: number): number {
  const nav = entrees();
  if (!nav?.currentEntry || places.length !== posees + 1) return n - posees;
  const cles = nav.entries().map((e) => e.key);
  for (const cle of places.slice(n)) {
    const i = cles.indexOf(cle);
    if (i >= 0 && i <= nav.currentEntry.index) return i - nav.currentEntry.index;
  }
  return 0;
}

function accorder() {
  prevu = false;
  if (enRoute) return;
  if (posees && window.location.pathname !== page) posees = 0;
  if (!posees) {
    page = window.location.pathname;
    places = [ici()];
  }
  if (couches.length && window.location.pathname !== page) return;
  const ecart = couches.length - posees;
  if (ecart > 0) {
    for (let i = 0; i < ecart; i++) {
      window.history.pushState({ ...(window.history.state ?? {}), sigrhasCouche: true }, "");
      places.push(ici());
    }
    posees += ecart;
  } else if (ecart < 0) {
    const pas = recul(couches.length);
    posees = couches.length;
    places = places.slice(0, posees + 1);
    // (plus aucune de nos entrées derrière celle-ci : on y reste)
    if (!pas) {
      places[posees] = ici();
      return;
    }
    enRoute = true;
    window.history.go(pas);
  }
}

function plusTard() {
  if (prevu) return;
  prevu = true;
  setTimeout(accorder, 0);
}

function brancher() {
  if (ecoute || typeof window === "undefined") return;
  ecoute = true;
  window.addEventListener("popstate", () => {
    if (enRoute) {
      // (notre propre retour en arrière est arrivé)
      enRoute = false;
      places[posees] = ici();
      plusTard();
      return;
    }
    // Le bouton du téléphone : une entrée de moins ; la couche du dessus se ferme (ou demande)
    // (le navigateur peut en sauter plusieurs : on regarde où il s'est arrêté)
    const k = places.lastIndexOf(ici());
    posees = k >= 0 && k < posees ? k : Math.max(0, posees - 1);
    places = places.slice(0, posees + 1);
    const c = couches[couches.length - 1];
    if (c) {
      if (!c.garder) couches.pop();
      c.retour();
    }
    plusTard();
  });
}

/**
 * Tant que `actif` est vrai, le retour du téléphone appelle `retour` au lieu de quitter la page.
 * `garder` : la couche reste (une question est posée avant de sortir vraiment).
 */
export function useRetourTelephone(actif: boolean, retour: () => void, garder = false) {
  const appel = useRef(retour);
  useEffect(() => {
    appel.current = retour;
  });
  useEffect(() => {
    if (!actif) return;
    brancher();
    const id = suivante++;
    couches.push({ id, retour: () => appel.current(), garder });
    plusTard();
    return () => {
      const i = couches.findIndex((c) => c.id === id);
      if (i >= 0) couches.splice(i, 1);
      plusTard();
    };
  }, [actif, garder]);
}
