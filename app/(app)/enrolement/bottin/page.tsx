"use client";

import { PointageBottin } from "@/components/enrolement/pointage-bottin";

/**
 * Pointage du bottin de la solde, volet des volontaires : la bourse d'un volontaire s'arrête à son
 * premier salaire. Sorties et ajouts passent par la validation du contrôle (DG, 03/12/2026).
 */
export default function PointageBottinVolontaires() {
  return <PointageBottin population="VOLONTAIRE" />;
}
