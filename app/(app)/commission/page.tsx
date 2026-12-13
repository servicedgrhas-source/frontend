// Le 13/12/2026, les membres de la commission ont été retirés : leurs places se règlent
// comme tout bénéficiaire, dans Pilotage du recrutement › la campagne › Places par bénéficiaire.
import { redirect } from "next/navigation";

export default function Commission() {
  redirect("/pilotage");
}
