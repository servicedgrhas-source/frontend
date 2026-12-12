"use client";

import { Camera, ImagePlus, RefreshCw, SwitchCamera, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alerte, Bouton, Modale, cx, useConfirmation } from "@/components/ui";
import { api } from "@/lib/api";

/* ============================ Lecture des images ============================ */

// Une image n'est lue qu'une fois par adresse (et par version) : revenir sur la page ne la recharge pas
const memoire = new Map<string, Promise<string | null>>();

/** Adresse locale d'une image du serveur (lue avec le jeton) ; null : pas d'image ou pas encore lue. */
export function useImage(chemin: string | null) {
  const [url, setUrl] = useState<{ chemin: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!chemin) return;
    let vivant = true;
    if (!memoire.has(chemin))
      memoire.set(
        chemin,
        api
          .image(chemin)
          .then((b) => URL.createObjectURL(b))
          .catch(() => {
            memoire.delete(chemin);
            return null;
          }),
      );
    void memoire.get(chemin)!.then((u) => vivant && setUrl({ chemin, url: u }));
    return () => {
      vivant = false;
    };
  }, [chemin]);
  return chemin && url?.chemin === chemin ? url.url : null;
}

/* ============================ Prise de la photo ============================ */

type Format = "portrait" | "paysage";
const TAILLES: Record<Format, [number, number]> = { portrait: [600, 800], paysage: [1600, 900] };

/** Recadre au centre au bon format (3:4 pour une photo d'identité, 16:9 pour un bandeau) et réduit. */
async function recadrer(source: CanvasImageSource & { width?: number; height?: number }, largeur: number, hauteur: number, format: Format) {
  const [l, h] = TAILLES[format];
  const ratio = l / h;
  let sl = largeur;
  let sh = largeur / ratio;
  if (sh > hauteur) {
    sh = hauteur;
    sl = hauteur * ratio;
  }
  const c = document.createElement("canvas");
  // Une petite image n'est pas agrandie
  const k = Math.min(1, l / sl);
  c.width = Math.round(sl * k);
  c.height = Math.round(sh * k);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, (largeur - sl) / 2, (hauteur - sh) / 2, sl, sh, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("illisible"))), "image/jpeg", 0.86));
}

/**
 * Fenêtre de prise de photo : une image déjà sur l'appareil, ou l'appareil photo (ordinateur ou
 * téléphone). La photo est recadrée et réduite avant l'envoi, puis montrée pour accord.
 */
export function PrisePhoto({
  titre,
  format,
  conseil,
  fermer,
  valider,
}: {
  titre: string;
  format: Format;
  /** Phrase sous la vidéo (« le visage de face, sur fond clair »). */
  conseil: string;
  fermer: () => void;
  valider: (photo: Blob) => Promise<void>;
}) {
  const [etape, setEtape] = useState<"choix" | "camera" | "apercu">("choix");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [face, setFace] = useState<"user" | "environment">(format === "portrait" ? "user" : "environment");
  const [plusieurs, setPlusieurs] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const flux = useRef<MediaStream | null>(null);
  const entree = useRef<HTMLInputElement>(null);

  const couper = () => {
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
  };
  useEffect(() => couper, []);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  // La caméra s'allume quand on arrive à l'étape « camera » (et à chaque changement de caméra)
  useEffect(() => {
    if (etape !== "camera") return;
    let vivant = true;
    (async () => {
      setErreur(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setErreur("Ce navigateur ne donne pas accès à l’appareil photo. Choisissez plutôt une image.");
        return;
      }
      try {
        const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (!vivant) return f.getTracks().forEach((t) => t.stop());
        couper();
        flux.current = f;
        if (video.current) {
          video.current.srcObject = f;
          await video.current.play().catch(() => undefined);
        }
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
        setPlusieurs(cams.length > 1);
      } catch (e) {
        const nom = (e as DOMException).name;
        setErreur(
          nom === "NotAllowedError"
            ? "L’accès à l’appareil photo est refusé. Autorisez-le dans le navigateur (le petit cadenas à gauche de l’adresse), ou choisissez une image."
            : nom === "NotFoundError" || nom === "OverconstrainedError"
              ? "Aucun appareil photo n’a été trouvé sur cet appareil. Choisissez plutôt une image."
              : "L’appareil photo ne répond pas (il est peut-être utilisé par une autre application). Fermez-la, ou choisissez une image.",
        );
      }
    })();
    return () => {
      vivant = false;
    };
  }, [etape, face]);

  const garder = (blob: Blob) => {
    setPhoto({ blob, url: URL.createObjectURL(blob) });
    setEtape("apercu");
  };

  const declencher = async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    try {
      garder(await recadrer(v, v.videoWidth, v.videoHeight, format));
      couper();
    } catch {
      setErreur("La photo n’a pas pu être prise : réessayez.");
    }
  };

  const depuisFichier = async (f: File) => {
    setErreur(null);
    try {
      const img = await createImageBitmap(f);
      const b = await recadrer(img, img.width, img.height, format);
      img.close();
      garder(b);
    } catch {
      setErreur("Cette image n’a pas pu être lue. Choisissez une photo en JPG ou PNG.");
    }
  };

  const enregistrer = async () => {
    if (!photo) return;
    setEnCours(true);
    setErreur(null);
    try {
      await valider(photo.blob);
    } catch (e) {
      setErreur((e as Error).message);
      setEnCours(false);
    }
  };

  const cadre = format === "portrait" ? "aspect-[3/4] w-full max-w-[300px]" : "aspect-video w-full";

  return (
    <Modale titre={titre} ouverte fermer={fermer} large>
      <input
        ref={entree}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label="Choisir une image"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void depuisFichier(f);
        }}
      />
      <div className="space-y-4">
        {etape === "choix" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <CarteChoix icone={<Upload className="size-6" />} titre="Choisir une image" texte="Une photo déjà sur l’ordinateur ou le téléphone (JPG, PNG)." onClick={() => entree.current?.click()} />
            <CarteChoix icone={<Camera className="size-6" />} titre="Prendre une photo" texte="Avec l’appareil photo de l’ordinateur ou du téléphone." onClick={() => setEtape("camera")} />
          </div>
        )}

        {etape === "camera" && (
          <div className="flex flex-col items-center gap-3">
            <div className={cx("relative overflow-hidden rounded-3xl bg-nuit", cadre)}>
              {/* Vidéo en direct : en miroir pour la caméra de face, comme dans une glace */}
              <video ref={video} playsInline muted className={cx("absolute inset-0 size-full object-cover", face === "user" && "-scale-x-100")} />
              {format === "portrait" && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-[62%] w-[62%] rounded-[50%] shadow-[0_0_0_999px_rgba(14,24,19,0.45)] ring-2 ring-white/80" />
                </div>
              )}
            </div>
            <p className="text-center text-[13px] text-zinc-600">{conseil}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Bouton variante="secondaire" onClick={() => (couper(), setEtape("choix"))}>
                Retour
              </Bouton>
              {plusieurs && (
                <Bouton variante="secondaire" onClick={() => setFace((f) => (f === "user" ? "environment" : "user"))}>
                  <SwitchCamera /> Changer de caméra
                </Bouton>
              )}
              <Bouton variante="principal" onClick={declencher} disabled={!!erreur}>
                <Camera /> Prendre la photo
              </Bouton>
            </div>
          </div>
        )}

        {etape === "apercu" && photo && (
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="Aperçu de la photo" className={cx("rounded-3xl object-cover shadow-doux", cadre)} />
            <p className="text-center text-[13px] text-zinc-600">Elle vous convient ? Sinon, reprenez-la.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Bouton variante="secondaire" onClick={() => setEtape("choix")}>
                <RefreshCw /> Reprendre
              </Bouton>
              <Bouton variante="principal" chargement={enCours} onClick={enregistrer}>
                Enregistrer la photo
              </Bouton>
            </div>
          </div>
        )}
        {erreur && <Alerte>{erreur}</Alerte>}
      </div>
    </Modale>
  );
}

function CarteChoix({ icone, titre, texte, onClick }: { icone: ReactNode; titre: string; texte: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-3 rounded-3xl bg-zinc-50 p-5 text-left ring-1 ring-zinc-200 transition hover:-translate-y-0.5 hover:bg-white hover:shadow-doux hover:ring-marque-300"
    >
      <span className="flex size-11 items-center justify-center rounded-2xl bg-marque-50 text-marque-700">{icone}</span>
      <span>
        <span className="block text-[15px] font-semibold text-encre">{titre}</span>
        <span className="mt-0.5 block text-[13px] text-zinc-500">{texte}</span>
      </span>
    </button>
  );
}

/* ============================ Photo de profil de l'agent ============================ */

/** Silhouette anonyme : l'agent n'a pas encore de photo d'identité. */
export function SilhouetteAnonyme({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 150" className={className} role="img" aria-label="Pas encore de photo">
      <defs>
        <linearGradient id="silhouette-fond" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f1f3f1" />
          <stop offset="1" stopColor="#dfe4e0" />
        </linearGradient>
        <linearGradient id="silhouette-corps" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c3cbc5" />
          <stop offset="1" stopColor="#aeb8b1" />
        </linearGradient>
      </defs>
      <rect width="120" height="150" fill="url(#silhouette-fond)" />
      <circle cx="60" cy="58" r="24" fill="url(#silhouette-corps)" />
      <path d="M14 150c2-30 21-50 46-50s44 20 46 50z" fill="url(#silhouette-corps)" />
    </svg>
  );
}

/**
 * Photo de profil en haut de la fiche : la photo d'identité déposée (pièce PHOTO), sinon une
 * silhouette. Un clic l'ajoute ou la change (fichier ou appareil photo).
 */
export function PhotoProfil({ agentId, pieceId, modifiable, apres }: { agentId: number; pieceId: string | null; modifiable: boolean; apres: () => void }) {
  const url = useImage(pieceId ? `/recensement/agents/${agentId}/photo?v=${pieceId}` : null);
  const [ouverte, setOuverte] = useState(false);
  const cadre = "relative block h-[136px] w-[108px] shrink-0 overflow-hidden rounded-3xl bg-zinc-100 shadow-doux ring-4 ring-white";
  const image = url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="Photo d’identité" className="size-full animate-apparition object-cover" />
  ) : (
    <SilhouetteAnonyme className="size-full" />
  );
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      {modifiable ? (
        <button type="button" onClick={() => setOuverte(true)} className={cx(cadre, "group")} title={pieceId ? "Changer la photo" : "Ajouter une photo d’identité"}>
          {image}
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-nuit/60 py-1.5 text-[11px] font-medium text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100 group-focus-visible:opacity-100">
            <Camera className="size-3.5" /> {pieceId ? "Changer" : "Ajouter"}
          </span>
        </button>
      ) : (
        <span className={cadre}>{image}</span>
      )}
      {modifiable && !pieceId && (
        <button type="button" onClick={() => setOuverte(true)} className="text-[12px] font-medium text-marque-700 hover:underline">
          Ajouter une photo
        </button>
      )}
      {ouverte && (
        <PrisePhoto
          titre="Photo d’identité"
          format="portrait"
          conseil="Le visage de face, dans l’ovale, sur un fond clair et sans lunettes de soleil."
          fermer={() => setOuverte(false)}
          valider={async (b) => {
            await envoyerPhotoAgent(agentId, b);
            setOuverte(false);
            apres();
          }}
        />
      )}
    </div>
  );
}

/** Dépose la photo comme pièce « Photo d'identité » (elle remplace la précédente). */
export async function envoyerPhotoAgent(agentId: number, b: Blob) {
  const fd = new FormData();
  fd.append("type", "PHOTO");
  fd.append("fichier", new File([b], "photo-identite.jpg", { type: "image/jpeg" }));
  await api.post(`/recensement/agents/${agentId}/pieces`, fd);
}

/* ============================ Bandeau des écoles et structures ============================ */

/** Le parent qui défile (la page, ou un conteneur à barre de défilement). */
function parentQuiDefile(el: HTMLElement | null): HTMLElement | Window {
  for (let x = el?.parentElement; x; x = x.parentElement) {
    const o = getComputedStyle(x).overflowY;
    if ((o === "auto" || o === "scroll") && x.scrollHeight > x.clientHeight) return x;
  }
  return window;
}

/** Ciel, nuages qui passent, sol et arbres : le décor commun des deux dessins. */
function Decor({ cadre = "0 0 1600 900", children }: { cadre?: string; children: ReactNode }) {
  return (
    <svg viewBox={cadre} preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true">
      <defs>
        <linearGradient id="bandeau-ciel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7fb8e6" />
          <stop offset="1" stopColor="#cfe6f5" />
        </linearGradient>
        <linearGradient id="bandeau-sol" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a7f62" />
          <stop offset="1" stopColor="#5d553f" />
        </linearGradient>
      </defs>
      <rect width="1600" height="540" fill="url(#bandeau-ciel)" />
      <g fill="#fff" opacity="0.75">
        <g className="bandeau-nuage">
          <ellipse cx="230" cy="130" rx="110" ry="30" />
          <ellipse cx="300" cy="112" rx="70" ry="34" />
        </g>
        <g className="bandeau-nuage" style={{ animationDelay: "-18s" }}>
          <ellipse cx="1250" cy="95" rx="130" ry="28" />
          <ellipse cx="1180" cy="80" rx="70" ry="30" />
        </g>
        <g className="bandeau-nuage" style={{ animationDelay: "-36s" }}>
          <ellipse cx="760" cy="70" rx="90" ry="22" />
        </g>
      </g>
      <rect y="540" width="1600" height="360" fill="url(#bandeau-sol)" />
      {children}
      <g fill="#2f7d32">
        {[80, 270, 460, 650, 840, 1030, 1220, 1410, 1600].map((x) => (
          <circle key={x} cx={x} cy="640" r="60" />
        ))}
      </g>
    </svg>
  );
}

/** Une école sans photo : le bâtiment au toit rouge et ses fenêtres (image choisie par l'utilisateur le 13/12). */
function IllustrationEcole() {
  return (
    <Decor>
      <rect x="250" y="330" width="1100" height="320" fill="#e9e2cf" />
      <rect x="250" y="630" width="1100" height="20" fill="#d6ccb3" />
      <polygon points="200,340 800,180 1400,340" fill="#b5422f" />
      <polygon points="200,340 1400,340 1400,352 200,352" fill="#8f3324" />
      {[0, 1, 2, 3, 4, 5, 6].map((k) => (
        <g key={k}>
          <rect x={300 + k * 150} y="400" width="90" height="110" fill="#3d5a80" stroke="#f6f1e4" strokeWidth="6" />
          <path d={`M${345 + k * 150} 400v110M${300 + k * 150} 455h90`} stroke="#f6f1e4" strokeWidth="4" />
        </g>
      ))}
      <rect x="760" y="520" width="80" height="130" fill="#6b4f2a" />
    </Decor>
  );
}

/** Une structure administrative sans photo : un bâtiment officiel à colonnes, le drapeau du Congo au-dessus. */
function IllustrationAdministration() {
  // Cadré plus serré que l'école : le bandeau est large et bas, le drapeau doit rester visible
  return (
    <Decor cadre="0 115 1600 520">
      {/* Les deux ailes et leurs fenêtres */}
      <rect x="220" y="370" width="1160" height="280" fill="#e9e2cf" />
      <rect x="220" y="356" width="1160" height="18" fill="#c9bfa5" />
      {[0, 1].map((cote) =>
        [0, 1, 2].map((k) =>
          [0, 1].map((r) => <rect key={`${cote}${k}${r}`} x={(cote ? 1100 : 260) + k * 85} y={410 + r * 110} width="55" height="75" fill="#3d5a80" stroke="#f6f1e4" strokeWidth="5" />),
        ),
      )}
      {/* Le corps central : fronton, colonnes, marches */}
      <rect x="540" y="330" width="520" height="320" fill="#f3eee2" />
      <polygon points="520,334 800,220 1080,334" fill="#d9d1bc" stroke="#bdb398" strokeWidth="6" />
      <rect x="520" y="330" width="560" height="26" fill="#cfc6ad" />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <g key={k}>
          <rect x={575 + k * 85} y="372" width="36" height="236" fill="#fbf8f1" />
          <rect x={602 + k * 85} y="372" width="9" height="236" fill="#e2dac6" />
          <rect x={567 + k * 85} y="360" width="52" height="14" fill="#e2dac6" />
        </g>
      ))}
      <rect x="770" y="520" width="60" height="90" fill="#6b4f2a" />
      <rect x="520" y="608" width="560" height="14" fill="#d6ccb3" />
      <rect x="500" y="622" width="600" height="14" fill="#cbc0a4" />
      <rect x="480" y="636" width="640" height="14" fill="#bfb497" />
      {/* Le drapeau sur le fronton : vert, jaune, rouge en diagonale */}
      <rect x="797" y="184" width="5" height="44" fill="#6b6b6b" />
      <g transform="translate(802 186) scale(0.8)">
        <polygon points="0,0 49,0 0,34" fill="#009543" />
        <polygon points="49,0 70,0 21,34 0,34" fill="#fbde4a" />
        <polygon points="70,0 70,34 21,34" fill="#dc241f" />
      </g>
    </Decor>
  );
}

/**
 * Bandeau en haut de la page d'une école ou d'une structure : sa photo, qui se fond dans la page
 * vers le bas et s'efface doucement quand on descend. Sans photo : le dessin d'une école ou d'un bâtiment officiel.
 */
export function BandeauPhoto({
  structureId,
  photoLe,
  nature,
  modifiable,
  apres,
  children,
}: {
  structureId: number;
  photoLe: string | null;
  nature: "ecole" | "administration";
  modifiable: boolean;
  apres: () => void;
  /** Le titre et ce qui l'accompagne, posés en bas du bandeau. */
  children: ReactNode;
}) {
  const url = useImage(photoLe ? `/etablissements/${structureId}/photo?v=${encodeURIComponent(photoLe)}` : null);
  const bloc = useRef<HTMLDivElement>(null);
  const [ouverte, setOuverte] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, demander] = useConfirmation();

  // En descendant : l'image monte moins vite que la page, grossit un peu et s'efface
  useEffect(() => {
    const el = bloc.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cible = parentQuiDefile(el);
    let image = 0;
    const suivre = () => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(() => {
        // Part de 0 en haut de la page et arrive à 1 quand le bandeau est sorti de l'écran
        const defile = cible instanceof Window ? cible.scrollY : cible.scrollTop;
        const haut = el.getBoundingClientRect().top + defile - (cible instanceof Window ? 0 : cible.getBoundingClientRect().top);
        const p = Math.min(1, Math.max(0, defile / (haut + el.offsetHeight)));
        el.style.setProperty("--defile", String(p));
      });
    };
    suivre();
    cible.addEventListener("scroll", suivre, { passive: true });
    return () => {
      cible.removeEventListener("scroll", suivre);
      cancelAnimationFrame(image);
    };
  }, []);

  const retirer = async () => {
    if (!(await demander("Retirer la photo ? Le bandeau reprend son dessin.", "Retirer"))) return;
    setErreur(null);
    try {
      await api.delete(`/etablissements/${structureId}/photo`);
      apres();
    } catch (e) {
      setErreur((e as Error).message);
    }
  };

  return (
    <>
      {confirmation}
      <div ref={bloc} className="relative -mx-1 overflow-hidden rounded-[28px] [--defile:0]" style={{ height: "clamp(220px, 30vw, 300px)" }}>
        {/* Fond : la photo, ou le dessin */}
        <div
          className="absolute inset-0 will-change-transform"
          style={{
            transform: "translateY(calc(var(--defile) * 22%)) scale(calc(1.04 + var(--defile) * 0.08))",
            opacity: "calc(1 - var(--defile) * 0.55)",
            filter: "blur(calc(var(--defile) * 6px))",
          }}
        >
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" className="size-full animate-apparition object-cover" />
          ) : (
            // Pas de photo : le dessin d'une école, ou d'un bâtiment officiel
            nature === "ecole" ? <IllustrationEcole /> : <IllustrationAdministration />
          )}
        </div>
        {/* Fondu vers la page, en bas et à gauche, pour que le titre se lise */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,var(--color-fond)_0%,color-mix(in_srgb,var(--color-fond)_88%,transparent)_24%,transparent_66%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,color-mix(in_srgb,var(--color-fond)_70%,transparent)_0%,transparent_45%)]" />

        {modifiable && (
          <div className="absolute top-3 right-3 flex gap-2">
            <button
              type="button"
              onClick={() => setOuverte(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-[12px] font-semibold text-encre shadow-sm backdrop-blur transition hover:bg-white"
            >
              <ImagePlus className="size-4" /> {photoLe ? "Changer la photo" : "Ajouter une photo"}
            </button>
            {photoLe && (
              <button type="button" onClick={retirer} title="Retirer la photo" aria-label="Retirer la photo" className="inline-flex size-8 items-center justify-center rounded-full bg-white/80 text-zinc-600 shadow-sm backdrop-blur transition hover:bg-white hover:text-rouge-600">
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 px-6 pb-4">{children}</div>
      </div>
      {erreur && <Alerte>{erreur}</Alerte>}
      {ouverte && (
        <PrisePhoto
          titre={nature === "ecole" ? "Photo de l’école" : "Photo de la structure"}
          format="paysage"
          conseil="Le bâtiment en entier, de face, en plein jour."
          fermer={() => setOuverte(false)}
          valider={async (b) => {
            const fd = new FormData();
            fd.append("fichier", new File([b], "photo.jpg", { type: "image/jpeg" }));
            await api.post(`/etablissements/${structureId}/photo`, fd);
            setOuverte(false);
            apres();
          }}
        />
      )}
    </>
  );
}
