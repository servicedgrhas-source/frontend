/*
 * Le scanner de documents du recensement (15/12/2026 ; repris le 20/12/2026) : OpenCV travaille ici,
 * à part de la page (la page ne se fige pas, et la permission de fabriquer du code reste enfermée
 * dans ce fichier).
 *
 * Messages reçus : { id, type: "pret" } ; { id, type: "detecter", image } ;
 * { id, type: "redresser", image, coins, brut }
 * (image : ImageData ; coins : [{x,y}] haut-gauche, haut-droit, bas-droit, bas-gauche ; brut : sans
 * nettoyage, la page telle que photographiée).
 */
let chargement = null;
// (OpenCV se présente comme une « promesse » : l'attendre directement tournerait sans fin ;
// on le garde donc dans une variable, et les promesses ne portent que « prêt ».)
let CV = null;

function charger() {
  chargement ??= new Promise((ok, ko) => {
    try {
      importScripts("opencv-4.10.0.js");
    } catch (e) {
      ko(e);
      return;
    }
    const c = self.cv;
    const fini = (m) => {
      CV = m;
      ok(true);
    };
    if (c && c.Mat) fini(c);
    else if (c && typeof c.then === "function") c.then((m) => fini(m));
    else if (c) c.onRuntimeInitialized = () => fini(c);
    else ko(new Error("OpenCV absent"));
  });
  return chargement;
}

/* ------------------------------ Trouver la feuille ------------------------------ */

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const ordonner = (p) => {
  // haut-gauche : x+y le plus petit ; bas-droit : le plus grand ; haut-droit : x-y le plus grand
  const somme = p.map((q) => q.x + q.y);
  const diff = p.map((q) => q.x - q.y);
  const i = (t, f) => t.indexOf(f(...t));
  return [p[i(somme, Math.min)], p[i(diff, Math.max)], p[i(somme, Math.max)], p[i(diff, Math.min)]];
};

/** Où se croisent deux droites (chacune : un point et sa direction). */
function croiser(a, da, b, db) {
  const d = da.x * db.y - da.y * db.x;
  if (Math.abs(d) < 1e-6) return null;
  const t = ((b.x - a.x) * db.y - (b.y - a.y) * db.x) / d;
  return { x: a.x + t * da.x, y: a.y + t * da.y };
}
const vers = (a, b) => ({ x: b.x - a.x, y: b.y - a.y });

/**
 * Les quatre côtés d'une forme : on part de son contour et on retire, un à un, le côté qui change le
 * moins la forme. Un coin corné, un doigt sur le bord ne font plus échouer la recherche.
 */
function quatreCotes(points) {
  const p = points.slice();
  while (p.length > 4) {
    const n = p.length;
    let mieux = null;
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n];
      const b = p[i];
      const c = p[(i + 1) % n];
      const d = p[(i + 2) % n];
      const x = croiser(a, vers(a, b), d, vers(d, c));
      if (!x) continue;
      const devant = (q, o, r) => (x.x - q.x) * (q.x - o.x) + (x.y - q.y) * (q.y - o.y) >= -1e-6 && !!r;
      if (!devant(b, a, true) || !devant(c, d, true)) continue;
      const aire = Math.abs((b.x - x.x) * (c.y - x.y) - (b.y - x.y) * (c.x - x.x));
      if (!mieux || aire < mieux.aire) mieux = { aire, i, x };
    }
    if (!mieux) return null;
    p[mieux.i] = mieux.x;
    p.splice((mieux.i + 1) % n, 1);
  }
  return p.length === 4 ? p : null;
}

const aireDe = (q) => Math.abs(q.reduce((s, a, i) => s + a.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * a.y, 0)) / 2;

/** La part d'un segment qui suit un vrai trait de la photo (0 à 1) ; ce qui sort de la photo ne compte pas. */
function suivi(traits, L, H, a, b) {
  const m = Math.max(10, Math.round(distance(a, b) / 4));
  let vus = 0;
  let dedans = 0;
  for (let j = 0; j < m; j++) {
    const t = (j + 0.5) / m;
    const x = Math.round(a.x + (b.x - a.x) * t);
    const y = Math.round(a.y + (b.y - a.y) * t);
    if (x < 2 || x > L - 3 || y < 2 || y > H - 3) continue;
    dedans++;
    if (traits[y * L + x]) vus++;
  }
  // (un côté au bord de la photo : la feuille est coupée là, rien à vérifier)
  return dedans < m * 0.5 ? -1 : vus / dedans;
}

/** Ce que vaut une feuille supposée : pleine, coins à peu près droits, bords sur de vrais traits. */
function valeur(q, plein, traits, L, H, claire) {
  const aire = aireDe(q);
  const part = aire / (L * H);
  if (part < 0.1 || part > 0.97) return 0;
  if (q.some((p) => p.x < -0.1 * L || p.x > 1.1 * L || p.y < -0.1 * H || p.y > 1.1 * H)) return 0;
  let coin = 0;
  for (let i = 0; i < 4; i++) {
    const u = vers(q[i], q[(i + 3) % 4]);
    const v = vers(q[i], q[(i + 1) % 4]);
    coin = Math.max(coin, Math.abs((u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) + 1e-6)));
  }
  if (coin > 0.5) return 0;
  const p = Math.min(1, plein / aire);
  if (p < 0.8) return 0;
  const tous = [0, 1, 2, 3].map((i) => suivi(traits, L, H, q[i], q[(i + 1) % 4]));
  const c = tous.filter((x) => x >= 0);
  // Coupée par le bord de la photo : deux côtés vus au moins, et une feuille plus claire que la table
  if (c.length < 2) return 0;
  const coupee = c.length < 4 ? 0.8 : 1;
  // (de même pour une forme qui prend presque toute la photo : c'est peut-être la table elle-même)
  if ((coupee < 1 || part > 0.8) && !claire(q, tous)) return 0;
  return coupee * p ** 3 * (0.35 + 0.65 * (c.reduce((a, b) => a + b, 0) / c.length)) * (0.4 + 0.6 * Math.min(...c)) * (1 - 0.5 * coin) * part ** 0.3;
}

/**
 * La feuille dans la photo. L'écriture est effacée (filtre médian), puis on cherche la feuille de
 * plusieurs façons : ce qui a la couleur du papier au milieu de la photo, ce qui est entouré de
 * traits, ce qui est clair. La meilleure des feuilles trouvées est gardée, si elle est sûre.
 */
function detecter(cv, image) {
  return chercher(cv, image, 0.022) || chercher(cv, image, 0.011);
}

function chercher(cv, image, effacer) {
  const L = image.width;
  const H = image.height;
  const total = L * H;
  const jetes = [];
  const M = (m) => (jetes.push(m), m);
  try {
    const src = M(cv.matFromImageData(image));
    const lab = M(new cv.Mat());
    cv.cvtColor(src, lab, cv.COLOR_RGBA2RGB);
    cv.medianBlur(lab, lab, Math.max(5, Math.round(Math.max(L, H) * effacer) | 1));
    cv.cvtColor(lab, lab, cv.COLOR_RGB2Lab);
    const plans = M(new cv.MatVector());
    cv.split(lab, plans);
    const plan = [0, 1, 2].map((k) => M(plans.get(k)));
    const n3 = M(cv.Mat.ones(3, 3, cv.CV_8U));
    const n7 = M(cv.Mat.ones(7, 7, cv.CV_8U));
    const bords = (bas, haut) => {
      const tout = M(cv.Mat.zeros(H, L, cv.CV_8U));
      const un = M(new cv.Mat());
      for (const p of plan) {
        cv.Canny(p, un, bas, haut);
        cv.bitwise_or(tout, un, tout);
      }
      return tout;
    };
    const fins = bords(12, 36);
    const larges = M(new cv.Mat());
    cv.dilate(fins, larges, n7);
    cv.dilate(fins, fins, n3);

    // La couleur du papier : celle du milieu de la photo
    // (copié : la mémoire d'OpenCV peut changer de place quand elle grandit)
    const d = lab.data.slice();
    const listes = [[], [], []];
    for (let y = Math.round(H * 0.36); y < H * 0.64; y += 3) for (let x = Math.round(L * 0.3); x < L * 0.7; x += 3) for (let k = 0; k < 3; k++) listes[k].push(d[(y * L + x) * 3 + k]);
    const papier = listes.map((t) => t.sort((a, b) => a - b)[t.length >> 1]);
    const ecart = M(new cv.Mat(H, L, cv.CV_8U));
    const e = ecart.data;
    for (let i = 0, j = 0; i < total; i++, j += 3)
      e[i] = Math.min(255, Math.max(Math.abs(d[j] - papier[0]) * 0.5, Math.abs(d[j + 1] - papier[1]) * 1.6, Math.abs(d[j + 2] - papier[2]) * 1.6));

    let mieux = null;
    let note = 0;
    const vues = [];
    const regarder = (masque) => {
      cv.morphologyEx(masque, masque, cv.MORPH_OPEN, n7);
      const t = masque.data;
      for (let x = 0; x < L; x++) t[x] = t[(H - 1) * L + x] = 0;
      for (let y = 0; y < H; y++) t[y * L] = t[y * L + L - 1] = 0;
      const contours = new cv.MatVector();
      const h = new cv.Mat();
      cv.findContours(masque, contours, h, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
      const formes = [];
      for (let k = 0; k < contours.size(); k++) {
        const c = contours.get(k);
        formes.push({ c, aire: cv.contourArea(c) });
      }
      formes.sort((a, b) => b.aire - a.aire);
      for (const f of formes.slice(0, 4)) {
        if (f.aire < total * 0.05) break;
        essayer(f.c, f.aire);
        // Une bande de table collée à la feuille : on rogne la forme, et on essaie encore
        for (const r of [0.05, 0.11]) {
          if (note > 0.62) break;
          const cote = Math.max(5, Math.round((Math.min(L, H) * r) / 2) | 1);
          const seul = cv.Mat.zeros(H, L, cv.CV_8U);
          const un = new cv.MatVector();
          un.push_back(f.c);
          cv.drawContours(seul, un, -1, new cv.Scalar(255), -1);
          const carre = cv.Mat.ones(cote, cote, cv.CV_8U);
          cv.resize(seul, seul, new cv.Size(L >> 1, H >> 1), 0, 0, cv.INTER_NEAREST);
          cv.morphologyEx(seul, seul, cv.MORPH_OPEN, carre);
          const cs = new cv.MatVector();
          cv.findContours(seul, cs, h, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
          let g = null;
          let ga = 0;
          for (let k = 0; k < cs.size(); k++) {
            const c = cs.get(k);
            const a = cv.contourArea(c);
            if (a > ga) {
              g?.delete();
              g = c;
              ga = a;
            } else c.delete();
          }
          if (g) {
            essayer(g, ga * 4, 2);
            g.delete();
          }
          [seul, un, carre, cs].forEach((m) => m.delete());
        }
      }
      formes.forEach((f) => f.c.delete());
      contours.delete();
      h.delete();
    };
    const claire = (q, cotes) => {
      const cx = (q[0].x + q[2].x) / 2;
      const cy = (q[0].y + q[2].y) / 2;
      let plus = 0;
      let n = 0;
      cotes.forEach((vu, i) => {
        if (vu < 0) return;
        const a = q[i];
        const b = q[(i + 1) % 4];
        for (let j = 1; j < 16; j++) {
          const x = a.x + ((b.x - a.x) * j) / 16;
          const y = a.y + ((b.y - a.y) * j) / 16;
          const k = 9 / Math.hypot(cx - x, cy - y);
          const lu = (f) => {
            const u = Math.round(x + (cx - x) * k * f);
            const v = Math.round(y + (cy - y) * k * f);
            return u < 0 || v < 0 || u >= L || v >= H ? null : d[(v * L + u) * 3];
          };
          const dedans = lu(1);
          const dehors = lu(-1);
          if (dedans === null || dehors === null) continue;
          n++;
          if (dedans > dehors + 12) plus++;
        }
      });
      return n > 8 && plus > n * 0.7;
    };
    const essayer = (contour, aire, fois = 1) => {
      const env = new cv.Mat();
      cv.convexHull(contour, env);
      const p = [];
      for (let k = 0; k < env.rows; k++) p.push({ x: env.data32S[k * 2] * fois, y: env.data32S[k * 2 + 1] * fois });
      env.delete();
      const q0 = p.length >= 4 ? quatreCotes(p) : null;
      if (!q0) return;
      const q = ordonner(q0);
      if (new Set(q).size < 4) return;
      const v = valeur(q, aire, larges.data, L, H, claire);
      if (v > 0.42) vues.push({ q, v });
      if (v > note) {
        note = v;
        mieux = q;
      }
    };

    const masque = M(new cv.Mat());
    const vif = M(new cv.Mat(H, L, cv.CV_8U));
    for (const s of [9, 14, 20, 28, 40]) {
      cv.threshold(ecart, masque, s, 255, cv.THRESH_BINARY_INV);
      regarder(masque);
    }
    for (const [bas, haut] of [
      [10, 30],
      [20, 60],
      [45, 130],
    ]) {
      const b = bords(bas, haut);
      cv.dilate(b, b, n3);
      cv.bitwise_not(b, masque);
      regarder(masque);
    }
    cv.threshold(plan[0], masque, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    regarder(masque);
    // Une carte en couleur sur un fond gris (bureau, clavier)
    const e2 = vif.data;
    for (let i = 0, j = 0; i < total; i++, j += 3) e2[i] = Math.min(255, (Math.abs(d[j + 1] - 128) + Math.abs(d[j + 2] - 128)) * 4);
    cv.threshold(vif, masque, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    regarder(masque);
    if (!mieux || note < 0.42) return null;
    // Deux feuilles l'une dans l'autre, presque aussi sûres : la plus grande (l'autre s'arrête à une ligne du tableau)
    const dans = (p, q) => q.every((a, i) => (q[(i + 1) % 4].x - a.x) * (p.y - a.y) - (q[(i + 1) % 4].y - a.y) * (p.x - a.x) >= -0.03 * L * distance(a, q[(i + 1) % 4]));
    for (const x of vues) if (x.v >= note * 0.82 && aireDe(x.q) > aireDe(mieux) * 1.08 && mieux.every((p) => dans(p, x.q))) mieux = x.q;
    mieux = mieux.slice();

    // La feuille s'arrête-t-elle bien là ? Un bandeau de couleur (carte, bulletin), une ligne grise dans
    // un tableau la coupent parfois en deux : si ses côtés continuent jusqu'à un autre bord, et que ce
    // qu'il y a entre les deux est du même papier (ou une bande unie), on va jusque-là
    const couleur = (p) => {
      const i = (Math.min(H - 1, Math.max(0, Math.round(p.y))) * L + Math.min(L - 1, Math.max(0, Math.round(p.x)))) * 3;
      return [d[i], d[i + 1], d[i + 2]];
    };
    const loin = (a, b) => Math.max(Math.abs(a[0] - b[0]) * 0.6, Math.abs(a[1] - b[1]) * 1.6, Math.abs(a[2] - b[2]) * 1.6);
    const milieu = (t) => [0, 1, 2].map((k) => t.map((c) => c[k]).sort((a, b) => a - b)[t.length >> 1]);
    const points = (a, b, c, z, n, u) => {
      // des points entre le côté a-b et le côté z-c (u : 0 sur le premier, 1 sur le second)
      const t = [];
      for (let j = 1; j <= n; j++) {
        const x = j / (n + 1);
        const p = { x: a.x + (b.x - a.x) * x, y: a.y + (b.y - a.y) * x };
        const q = { x: z.x + (c.x - z.x) * x, y: z.y + (c.y - z.y) * x };
        t.push({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u });
      }
      return t;
    };
    // (deux tours : un bord retrouvé permet de suivre le suivant)
    for (let tour = 0; tour < 8; tour++) {
      const i = tour % 4;
      const [a, b, c, z] = [mieux[i], mieux[(i + 1) % 4], mieux[(i + 2) % 4], mieux[(i + 3) % 4]];
      const feuille = milieu([0.3, 0.5, 0.7].flatMap((u) => points(a, b, c, z, 15, u)).map(couleur));
      let choix = null;
      for (let t = 0.05; t <= 2.5; t += 0.01) {
        const a2 = { x: a.x + (a.x - z.x) * t, y: a.y + (a.y - z.y) * t };
        const b2 = { x: b.x + (b.x - c.x) * t, y: b.y + (b.y - c.y) * t };
        if ([a2, b2].some((p) => p.x < -0.08 * L || p.y < -0.08 * H || p.x > 1.08 * L || p.y > 1.08 * H)) break;
        const bords2 = [suivi(larges.data, L, H, a, a2), suivi(larges.data, L, H, b, b2)];
        if (bords2.some((x) => x >= 0 && x < 0.8) || bords2.every((x) => x < 0)) continue;
        // (le bord de la photo arrête la feuille comme un vrai bord)
        const vu = suivi(fins.data, L, H, a2, b2);
        const s = vu < 0 ? 0.86 : vu;
        if (s < 0.85) continue;
        const entre = [0.2, 0.35, 0.5, 0.65, 0.8].flatMap((u) => points(a2, b2, b, a, 15, u)).map(couleur);
        const m = milieu(entre);
        const unie = entre.filter((x) => loin(x, m) < 14).length > entre.length * 0.85;
        const part = entre.filter((x) => loin(x, feuille) < 24).length / entre.length;
        // (jusqu'au bord de la photo, sans trait pour le confirmer : seulement si c'est bien le même papier)
        if (vu < 0 ? part < 0.7 : !unie && part < 0.6) continue;
        const dehors = milieu(points(a2, b2, b, a, 15, -0.25 * Math.min(1, 0.1 / t)).map(couleur));
        const bord = milieu(points(a2, b2, b, a, 15, 0.25 * Math.min(1, 0.1 / t)).map(couleur));
        if (vu >= 0 && loin(dehors, bord) < 8) continue;
        if (!choix || s >= choix.s - 0.06) choix = { s: Math.max(s, choix ? choix.s : 0), a2, b2 };
      }
      if (choix) {
        mieux[i] = choix.a2;
        mieux[(i + 1) % 4] = choix.b2;
      }
    }
    return mieux.map((p) => ({ x: Math.min(L - 1, Math.max(0, p.x)), y: Math.min(H - 1, Math.max(0, p.y)) }));
  } finally {
    jetes.forEach((m) => m.delete());
  }
}

/* ------------------------------ Nettoyer la page ------------------------------ */

/** La valeur sous laquelle se trouve la part « p » des points (0 à 1). */
function rang(t, p) {
  const h = new Uint32Array(256);
  for (let i = 0; i < t.length; i++) h[t[i]]++;
  let reste = t.length * p;
  for (let v = 0; v < 256; v++) if ((reste -= h[v]) <= 0) return v;
  return 255;
}

/** Les points d'une image, à relire après chaque outil d'OpenCV (sa mémoire peut changer de place). « Clamped » : une valeur trop haute reste à 255. */
const octetsDe = (m) => new Uint8ClampedArray(m.data.buffer, m.data.byteOffset, m.data.length);

/**
 * Couper et redresser la feuille, puis l'effet « scanner » : fond blanc sans ombre, écriture nette,
 * couleurs gardées (cachets, signatures). Une carte, une photo collée ne sont pas blanchies.
 */
function redresser(cv, image, coins, brut) {
  const [hg, hd, bd, bg] = coins;
  let l = Math.max(distance(hg, hd), distance(bg, bd));
  let h = Math.max(distance(hg, bg), distance(hd, bd));
  // (une feuille A4 : environ 170 points par pouce ; une carte n'a pas besoin de plus que sa photo)
  const k = Math.min(1, 2000 / Math.max(l, h));
  l = Math.max(10, Math.round(l * k));
  h = Math.max(10, Math.round(h * k));
  const jetes = [];
  const M = (m) => (jetes.push(m), m);
  try {
    const src = M(cv.matFromImageData(image));
    const de = M(cv.matFromArray(4, 1, cv.CV_32FC2, [hg.x, hg.y, hd.x, hd.y, bd.x, bd.y, bg.x, bg.y]));
    const ou = M(cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, l, 0, l, h, 0, h]));
    const m = M(cv.getPerspectiveTransform(de, ou));
    const page = M(new cv.Mat());
    cv.warpPerspective(src, page, m, new cv.Size(l, h), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
    const r = 420 / Math.max(l, h);
    const pl = Math.max(8, Math.round(l * r));
    const ph = Math.max(8, Math.round(h * r));
    const petit = M(new cv.Mat());
    const ou2 = M(cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, pl, 0, pl, ph, 0, ph]));
    const m2 = M(cv.getPerspectiveTransform(de, ou2));
    cv.warpPerspective(src, petit, m2, new cv.Size(pl, ph), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
    src.delete();
    jetes.splice(jetes.indexOf(src), 1);
    const gris = M(new cv.Mat());
    const flou = M(new cv.Mat());

    // La lumière : le papier lui-même est-il assez clair ?
    cv.cvtColor(petit, gris, cv.COLOR_RGBA2GRAY);
    const clarte = rang(gris.data, 0.85);

    // La netteté : les bords les plus francs de l'écriture, au-dessus du grain, rapportés à son contraste
    cv.cvtColor(page, gris, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gris, flou, new cv.Size(5, 5), 1.2);
    const ecarts = new Uint8Array(Math.floor(l / 4) * Math.floor(h / 4));
    const tons = new Uint8Array(ecarts.length);
    {
      const G = gris.data;
      const F = flou.data;
      let n = 0;
      for (let y = 2; y < h && n < ecarts.length; y += 4) for (let x = 2; x < l && n < ecarts.length; x += 4, n++) (ecarts[n] = Math.min(255, Math.abs(G[y * l + x] - F[y * l + x]) * 4)), (tons[n] = F[y * l + x]);
    }
    const grain = rang(ecarts, 0.5) / 4;
    const nettete = Math.max(0, rang(ecarts, 0.985) / 4 - grain * 2.5) / Math.max(12, rang(tons, 0.9) - rang(tons, 0.01));

    if (!brut) {
      // Le papier (sa couleur, les ombres) : l'écriture est effacée sur une petite copie. Une grande
      // zone foncée (photo, bandeau, carte) n'est pas du papier : le papier y est pris autour
      const fond = M(new cv.Mat());
      cv.cvtColor(petit, fond, cv.COLOR_RGBA2RGB);
      cv.medianBlur(fond, fond, 3);
      const cote = Math.max(9, Math.round(Math.min(pl, ph) * 0.1) | 1);
      const noyau = M(cv.Mat.ones(cote, cote, cv.CV_8U));
      cv.morphologyEx(fond, fond, cv.MORPH_CLOSE, noyau);
      cv.GaussianBlur(fond, fond, new cv.Size((cote >> 1) | 1, (cote >> 1) | 1), 0);
      // Le papier lui-même : les points clairs ; ce qui est bien plus foncé que son voisinage n'en est pas
      const large = M(new cv.Mat());
      const grand = Math.max(31, Math.round(Math.min(pl, ph) * 0.55) | 1);
      const bloc = M(cv.Mat.ones(grand, grand, cv.CV_8U));
      cv.dilate(fond, large, bloc);
      cv.blur(large, large, new cv.Size(grand, grand));
      const f = fond.data;
      const g = large.data;
      let colore = 0;
      for (let i = 0; i < pl * ph; i++) {
        const j = i * 3;
        // ombre : les trois couleurs baissent ensemble, doucement ; photo, bandeau : beaucoup, ou en couleur
        const a = f[j] / (g[j] + 1);
        const b = f[j + 1] / (g[j + 1] + 1);
        const c = f[j + 2] / (g[j + 2] + 1);
        const bas = Math.min(a, b, c);
        const couleur = Math.max(a, b, c) - bas;
        if (bas < 0.42 || couleur > 0.16) {
          colore++;
          f[j] = g[j];
          f[j + 1] = g[j + 1];
          f[j + 2] = g[j + 2];
        }
      }
      const carte = colore > pl * ph * 0.12;
      if (carte) large.copyTo(fond);
      else cv.GaussianBlur(fond, fond, new cv.Size(9, 9), 0);

      // Une photo bougée ou un peu floue : les traits sont aussi resserrés à une plus grande échelle
      const bouge = Math.min(1, Math.max(0, (0.1 - nettete) / 0.06));
      const large2 = M(new cv.Mat());
      if (!carte) cv.GaussianBlur(flou, large2, new cv.Size(0, 0), 3);

      const d = octetsDe(page);
      const papier = fond.data;
      const G = gris.data;
      const F = flou.data;
      const F2 = carte ? F : large2.data;
      // Ce qu'il faut pour ramener le papier au blanc, en chaque endroit de la petite copie
      const P = new Float32Array(pl * ph * 3);
      for (let i = 0; i < P.length; i++) P[i] = 235 / (papier[i] + 1);
      // Le noir de l'écriture, lu sur un point sur seize
      const noirs = new Uint8Array(tons.length);
      let n = 0;
      for (let y = 2; y < h && n < noirs.length; y += 4) for (let x = 2; x < l && n < noirs.length; x += 4, n++) noirs[n] = Math.min(255, G[y * l + x] * P[(Math.min(ph - 1, ((y * ph) / h) | 0) * pl + Math.min(pl - 1, ((x * pl) / l) | 0)) * 3 + 1]);
      const seuil = Math.min(9, Math.max(1.5, grain * 2.6));
      const noir = Math.min(carte ? 45 : 130, Math.max(0, rang(noirs, 0.012) - (carte ? 0 : 8)));
      // (une encre pâle n'est pas du papier : le blanc commence juste au-dessus du grain de la photo)
      const blanc = carte ? 238 : Math.min(228, Math.max(218, 232 - grain * 2));
      const echelle = 255 / (blanc - noir);
      const trait = Math.max(1.8, grain * 1.3);
      // L'encre ressort : les gris moyens sont foncés, le blanc reste blanc
      const encre = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) encre[i] = carte ? i : 255 * (i / 255) ** 1.6;
      const force = carte ? 1.5 : 1.8;

      const px = new Int32Array(l);
      const pf = new Float32Array(l);
      for (let x = 0; x < l; x++) {
        const u = Math.min(pl - 1.001, Math.max(0, ((x + 0.5) * pl) / l - 0.5));
        px[x] = (u | 0) * 3;
        pf[x] = u - (u | 0);
      }
      const ligne = new Float32Array(pl * 3 + 3);
      for (let y = 0, i = 0, j = 0; y < h; y++) {
        const v = Math.min(ph - 1.001, Math.max(0, ((y + 0.5) * ph) / h - 0.5));
        const haut = (v | 0) * pl * 3;
        const fy = v - (v | 0);
        for (let q = 0; q < pl * 3; q++) ligne[q] = P[haut + q] + (P[haut + pl * 3 + q] - P[haut + q]) * fy;
        for (let x = 0; x < l; x++, i++, j += 4) {
          const q = px[x];
          const fx = pf[x];
          const r1 = d[j] * (ligne[q] + (ligne[q + 3] - ligne[q]) * fx);
          const v1 = d[j + 1] * (ligne[q + 1] + (ligne[q + 4] - ligne[q + 1]) * fx);
          const b1 = d[j + 2] * (ligne[q + 2] + (ligne[q + 5] - ligne[q + 2]) * fx);
          // Du papier : blanc, sans autre calcul (c'est presque toute la page)
          if (!carte && r1 >= blanc && v1 >= blanc && b1 >= blanc) {
            d[j] = d[j + 1] = d[j + 2] = 255;
            continue;
          }
          const trace = F[i] - F2[i];
          const gain = ligne[q + 1];
          // Aucun trait ici, et la couleur du papier : c'est son grain, pas de l'encre
          if (!carte && trace > -trait && F2[i] * gain > 212 && Math.max(r1, v1, b1) - Math.min(r1, v1, b1) < 40) {
            d[j] = d[j + 1] = d[j + 2] = 255;
            continue;
          }
          const lum = r1 * 0.3 + v1 * 0.59 + b1 * 0.11;
          // Plus net là où il y a un trait ; là où il n'y a que du grain, il est lissé
          const e = G[i] - F[i];
          const net = lum + ((e > seuil || e < -seuil ? e * (force - 1) : -e * 0.85) + trace * bouge * 1.2) * gain;
          // Les couleurs pâles du papier s'en vont, celles des cachets et des signatures restent
          const cr = r1 - lum;
          const cv1 = v1 - lum;
          const cb = b1 - lum;
          let s = 1;
          if (!carte) {
            const sat = Math.max(cr, -cr, cv1, -cv1, cb, -cb);
            s = sat < 10 ? 0 : sat > 28 ? 1.15 : (sat - 10) * 0.064;
          }
          d[j] = (net + cr * s - noir) * echelle;
          d[j + 1] = (net + cv1 * s - noir) * echelle;
          d[j + 2] = (net + cb * s - noir) * echelle;
          d[j] = encre[d[j]];
          d[j + 1] = encre[d[j + 1]];
          d[j + 2] = encre[d[j + 2]];
        }
      }
    }
    const sortie = new Uint8ClampedArray(octetsDe(page));
    for (let i = 3; i < sortie.length; i += 4) sortie[i] = 255;
    return { image: new ImageData(sortie, l, h), nettete, clarte };
  } finally {
    jetes.forEach((x) => x.delete());
  }
}

self.onmessage = async (e) => {
  const { id, type } = e.data || {};
  try {
    await charger();
    const cv = CV;
    if (type === "pret") self.postMessage({ id, ok: true });
    else if (type === "detecter") self.postMessage({ id, ok: true, coins: detecter(cv, e.data.image) });
    else if (type === "redresser") {
      const r = redresser(cv, e.data.image, e.data.coins, !!e.data.brut);
      self.postMessage({ id, ok: true, ...r }, [r.image.data.buffer]);
    }
  } catch (err) {
    self.postMessage({ id, ok: false, erreur: String((err && err.message) || err) });
  }
};
