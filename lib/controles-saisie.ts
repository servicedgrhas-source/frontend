/** Contrôles de saisie partagés par la fiche et le recensement sur le terrain (ils informent, sans bloquer). */

/** Une adresse e-mail écrite, mais pas au format nom@exemple.com. */
export const emailFaux = (v: string) => !!v.trim() && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim());

/** Un matricule solde se termine toujours par une lettre (« 179407Z »). */
export const matriculeFaux = (v: string) => !!v.trim() && !/[A-Z]$/i.test(v.trim());
