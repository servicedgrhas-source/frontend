/** Contrôles de saisie partagés par la fiche et le recensement sur le terrain (ils informent, sans bloquer). */

/** Une adresse e-mail écrite, mais pas au format nom@exemple.com. */
export const emailFaux = (v: string) => !!v.trim() && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim());

/** Un matricule solde se termine toujours par une lettre (« 179407Z »). */
export const matriculeFaux = (v: string) => !!v.trim() && !/[A-Z]$/i.test(v.trim());

/** Même règle que le serveur : un ou deux numéros (séparés par « / »), 8 à 15 chiffres sans le +242. */
export function telephoneFaux(v: string) {
  const numeros = v
    .split(/\s*[/;|]\s*|\s+(?:ou|et)\s+/i)
    .map((t) => t.replace(/[^\d+]/g, "").replace(/^\+?242/, "").replace(/\D/g, ""))
    .filter(Boolean);
  return !!v.trim() && (!numeros.length || numeros.some((n) => n.length < 8 || n.length > 15));
}

/**
 * Le numéro espacé pendant la frappe, comme la DGRHAS l'écrit : « 06 945 67 23 » (2, 3, 2 et 2 chiffres,
 * « +242 » gardé devant). Deux numéros (« / »), des lettres ou plus de 9 chiffres : laissé tel quel,
 * le serveur le lit comme avant (terrain et fiche, 22/12/2026).
 */
export const espacerTelephone = (t: string) => {
  if (/[^\d\s+]/.test(t) || t.trimStart().slice(1).includes("+")) return t;
  let d = t.replace(/\D/g, "");
  let devant = "";
  if (t.trimStart().startsWith("+")) {
    if (!d.startsWith("242") || d.length === 3) return `+${d}`;
    devant = "+242 ";
    d = d.slice(3);
  }
  if (d.length > 9) return devant + d;
  return devant + [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
};

/**
 * Une frappe dans une case de téléphone : le numéro est espacé (« 06 945 67 23 ») et le curseur
 * reste après le même chiffre, même au milieu du numéro. Effacer une espace efface le chiffre
 * d'avant : sinon la touche semblait ne rien faire. `filtre` ôte ce que la case refuse (22/12/2026).
 */
export function taperTelephone(e: { target: HTMLInputElement; nativeEvent: Event }, avant: string, maj: (v: string) => void, filtre: (t: string) => string = (t) => t) {
  const el = e.target;
  let brut = el.value;
  let pos = el.selectionStart ?? brut.length;
  const chiffres = (t: string) => t.replace(/\D/g, "");
  if ((e.nativeEvent as InputEvent).inputType === "deleteContentBackward" && pos > 0 && chiffres(brut) === chiffres(avant)) {
    brut = brut.slice(0, pos - 1) + brut.slice(pos);
    pos -= 1;
  }
  const apres = chiffres(brut.slice(0, pos)).length;
  const net = espacerTelephone(filtre(brut));
  maj(net);
  if (net === el.value) return;
  requestAnimationFrame(() => {
    if (document.activeElement !== el) return;
    let i = 0;
    for (let n = 0; i < net.length && n < apres; i++) if (/\d/.test(net[i])) n++;
    el.setSelectionRange(i, i);
  });
}
