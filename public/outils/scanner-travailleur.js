/*
 * Le scanner de documents du recensement (15/12/2026) : OpenCV travaille ici, à part de la page
 * (la page ne se fige pas, et la permission de fabriquer du code reste enfermée dans ce fichier).
 *
 * Messages reçus : { id, type: "pret" } ; { id, type: "detecter", image } ; { id, type: "redresser", image, coins }
 * (image : ImageData ; coins : [{x,y}] haut-gauche, haut-droit, bas-droit, bas-gauche).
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

const ordonner = (p) => {
  // haut-gauche : x+y le plus petit ; bas-droit : le plus grand ; haut-droit : x-y le plus grand
  const somme = p.map((q) => q.x + q.y);
  const diff = p.map((q) => q.x - q.y);
  const i = (t, f) => t.indexOf(f(...t));
  return [p[i(somme, Math.min)], p[i(diff, Math.max)], p[i(somme, Math.max)], p[i(diff, Math.min)]];
};

/** La feuille dans la photo : le plus grand contour à 4 coins (au moins 20 % de l'image). */
function detecter(cv, image) {
  const src = cv.matFromImageData(image);
  const gris = new cv.Mat();
  const bords = new cv.Mat();
  const contours = new cv.MatVector();
  const hierarchie = new cv.Mat();
  const noyau = cv.Mat.ones(3, 3, cv.CV_8U);
  let meilleur = null;
  try {
    cv.cvtColor(src, gris, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gris, gris, new cv.Size(5, 5), 0);
    cv.Canny(gris, bords, 50, 150);
    cv.dilate(bords, bords, noyau);
    cv.findContours(bords, contours, hierarchie, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    let aire = image.width * image.height * 0.2;
    for (let k = 0; k < contours.size(); k++) {
      const c = contours.get(k);
      const a = cv.contourArea(c);
      if (a > aire) {
        const approx = new cv.Mat();
        cv.approxPolyDP(c, approx, 0.02 * cv.arcLength(c, true), true);
        if (approx.rows === 4 && cv.isContourConvex(approx)) {
          const d = approx.data32S;
          meilleur = [0, 1, 2, 3].map((j) => ({ x: d[j * 2], y: d[j * 2 + 1] }));
          aire = a;
        }
        approx.delete();
      }
      c.delete();
    }
  } finally {
    [src, gris, bords, contours, hierarchie, noyau].forEach((m) => m.delete());
  }
  return meilleur ? ordonner(meilleur) : null;
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Couper et redresser la feuille, puis l'effet « scanner » : fond blanc, écriture noire. */
function redresser(cv, image, coins) {
  const [hg, hd, bd, bg] = coins;
  let l = Math.max(distance(hg, hd), distance(bg, bd));
  let h = Math.max(distance(hg, bg), distance(hd, bd));
  const k = Math.min(1, 1700 / Math.max(l, h));
  l = Math.max(10, Math.round(l * k));
  h = Math.max(10, Math.round(h * k));
  const src = cv.matFromImageData(image);
  const de = cv.matFromArray(4, 1, cv.CV_32FC2, [hg.x, hg.y, hd.x, hd.y, bd.x, bd.y, bg.x, bg.y]);
  const vers = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, l, 0, l, h, 0, h]);
  const m = cv.getPerspectiveTransform(de, vers);
  const droite = new cv.Mat();
  const gris = new cv.Mat();
  const fond = new cv.Mat();
  const net = new cv.Mat();
  const rgba = new cv.Mat();
  const noyau = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9));
  try {
    cv.warpPerspective(src, droite, m, new cv.Size(l, h), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
    cv.cvtColor(droite, gris, cv.COLOR_RGBA2GRAY);
    // Le fond (papier, ombre, lumière inégale) estimé en effaçant l'écriture, puis retiré
    cv.dilate(gris, fond, noyau);
    cv.medianBlur(fond, fond, 21);
    cv.divide(gris, fond, net, 255);
    net.convertTo(net, -1, 1.2, -45);
    cv.cvtColor(net, rgba, cv.COLOR_GRAY2RGBA);
    return new ImageData(new Uint8ClampedArray(rgba.data), l, h);
  } finally {
    [src, de, vers, m, droite, gris, fond, net, rgba, noyau].forEach((x) => x.delete());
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
      const r = redresser(cv, e.data.image, e.data.coins);
      self.postMessage({ id, ok: true, image: r }, [r.data.buffer]);
    }
  } catch (err) {
    self.postMessage({ id, ok: false, erreur: String((err && err.message) || err) });
  }
};
