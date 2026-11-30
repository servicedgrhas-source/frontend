import { redirect } from "next/navigation";

/*
 * « Écoles à contrôler » n'existe plus (DG, 30/11/2026) : le placement général a donné une école ou
 * une administration à chaque agent, et créé sous leur inspection les écoles inconnues. L'ancienne
 * adresse mène au compte rendu (Personnel › Lieu de service).
 */
export default function Page() {
  redirect("/personnel/sans-ecole");
}
