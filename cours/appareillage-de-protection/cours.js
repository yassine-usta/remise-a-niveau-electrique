/* ==========================================================================
   cours/appareillage-de-protection/cours.js
   Appareillage de protection : courbes temps-courant en échelles
   logarithmiques, déclencheurs thermique et magnétique d'un disjoncteur avec
   mécanisme animé, fusion et limitation d'un fusible, courant résiduel vu par
   le tore d'un différentiel, superposition de deux courbes et sélectivité,
   exercices, quiz, cartes, révision espacée et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Modèles de la séance
   -------------------------------------------------------------------------- */

/* Déclencheur thermique : seuil alpha, constante de temps calée sur 7 s à 7,2 Ir. */
const ALPHA = 1.15;
const A2 = ALPHA * ALPHA;
const TAU = 7 / Math.log((7.2 * 7.2) / (7.2 * 7.2 - A2));
/* Long retard électronique : 8 s à 6 Ir. */
const TAU_EL = 8 / Math.log(36 / (36 - A2));
const BANDE_TH = [4 / 7, 10 / 7];
const BANDE_EL = [0.8, 1.2];
/* Temps propres du magnétique : au plus tôt, au plus tard. */
const T_MAG = [0.005, 0.02];
/* Fusible gG : asymptote, partie à temps inverse, préarc adiabatique I²tp = 2,0 In². */
const F_A = 1.45;
const F_C = 261.9;
const F_K = 2.0;
const OMEGA = 2 * Math.PI * 50;
const PERIODE = 0.02;

function tThermique(x, T, theta0 = 0) {
  const x2 = x * x;
  if (x2 <= A2) return Infinity;
  return T * Math.log((x2 - theta0) / (x2 - A2));
}

function tFusible(x) {
  const inverse = x > F_A ? F_C / (Math.pow(x / F_A, 4) - 1) : Infinity;
  return Math.max(inverse, F_K / (x * x));
}

function thermomagnetique({ ir, imBas, imHaut, theta0 = 0 }) {
  return {
    seuils: [ir * ALPHA, imBas, imHaut],
    bande(i) {
      const x = i / ir;
      let tMin = tThermique(x, TAU * BANDE_TH[0], theta0);
      let tMax = tThermique(x, TAU * BANDE_TH[1], theta0);
      if (i >= imBas) tMin = Math.min(tMin, T_MAG[0]);
      if (i >= imHaut) tMax = Math.min(tMax, T_MAG[1]);
      return { tMin, tMax };
    },
  };
}

function electronique({ ir, isd, tsd, ii }) {
  const seuils = [ir * ALPHA, 0.9 * isd, 1.1 * isd];
  if (ii) seuils.push(0.9 * ii, 1.1 * ii);
  return {
    seuils,
    bande(i) {
      const x = i / ir;
      let tMin = tThermique(x, TAU_EL * BANDE_EL[0]);
      let tMax = tThermique(x, TAU_EL * BANDE_EL[1]);
      if (i >= 0.9 * isd) tMin = Math.min(tMin, tsd - 0.02);
      if (i >= 1.1 * isd) tMax = Math.min(tMax, tsd + 0.04);
      if (ii) {
        if (i >= 0.9 * ii) tMin = Math.min(tMin, 0.01);
        if (i >= 1.1 * ii) tMax = Math.min(tMax, 0.03);
      }
      return { tMin, tMax };
    },
  };
}

function fusible(calibre) {
  return {
    seuils: [(F_A * calibre) / 1.05, F_A * calibre * 1.05],
    bande(i) {
      const x = i / calibre;
      const tMin = tFusible(x * 1.05);
      const haut = tFusible(x / 1.05);
      return { tMin, tMax: haut + Math.min(haut, 0.005) };
    },
  };
}

/** Premier courant, de iDebut à iFin, où la bande aval n'est plus sous la bande amont. */
function limiteSelectivite(aval, amont, iDebut, iFin) {
  const courants = echantillons(iDebut, iFin, 700, [...aval.seuils, ...amont.seuils]);
  const pertes = [];
  let debut = null;
  for (const i of courants) {
    const a = aval.bande(i);
    const b = amont.bande(i);
    const perdu = Number.isFinite(b.tMin) && !(a.tMax < b.tMin);
    if (perdu && debut === null) debut = i;
    if (!perdu && debut !== null) {
      pertes.push([debut, i]);
      debut = null;
    }
  }
  if (debut !== null) pertes.push([debut, iFin]);
  return { limite: pertes.length ? pertes[0][0] : null, pertes };
}

/** Courants répartis en échelle logarithmique, complétés de part et d'autre de chaque seuil. */
function echantillons(iMin, iMax, nombre, seuils = []) {
  const liste = [];
  const lMin = Math.log10(iMin);
  const lMax = Math.log10(iMax);
  for (let k = 0; k <= nombre; k += 1) liste.push(Math.pow(10, lMin + ((lMax - lMin) * k) / nombre));
  for (const s of seuils) {
    if (!Number.isFinite(s)) continue;
    for (const f of [0.9999, 1.0001]) {
      const v = s * f;
      if (v > iMin && v < iMax) liste.push(v);
    }
  }
  return liste.sort((a, b) => a - b);
}

/* --------------------------------------------------------------------------
   Outils généraux
   -------------------------------------------------------------------------- */

function svgEl(nom, attributs = {}) {
  const element = document.createElementNS(SVG_NS, nom);
  for (const [cle, valeur] of Object.entries(attributs)) element.setAttribute(cle, String(valeur));
  return element;
}

function nb(api, valeur, decimales) {
  return api.util.formaterDecimal(valeur, decimales);
}

function marqueur(id) {
  return (
    '<marker id="' + id + '" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse">' +
    '<path d="M0 0 10 5 0 10Z" fill="currentColor"/></marker>'
  );
}

function texte(x, y, contenu, options = "") {
  return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '"' + options + ">" + contenu + "</text>";
}

const TRAITS = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const ECRITS = '<g fill="currentColor" stroke="none" font-family="ui-monospace, monospace" font-size="12">';

function duree(api, t) {
  if (!Number.isFinite(t)) return "jamais";
  if (t < 1) return nb(api, t * 1000, t < 0.01 ? 2 : 1) + " ms";
  if (t < 100) return nb(api, t, 1) + " s";
  return nb(api, t, 0) + " s";
}

function courant(api, i) {
  if (i >= 1000) return nb(api, i / 1000, 2) + " kA";
  return nb(api, i, i < 100 ? 1 : 0) + " A";
}

function traceCorrection(moteurApi, conteneur, options) {
  const traceur = moteurApi.sim.traceur(conteneur, { genre: "Correction visuelle", ratio: 0.42, echantillons: 300, ...options });
  if (traceur) ressources.push(traceur);
  return traceur;
}

function schemaCorrection(moteurApi, conteneur, viewBox, dessin, legende) {
  const figure = document.createElement("figure");
  figure.className = "visuel-correction";
  const svg = svgEl("svg", { viewBox, role: "img", "aria-label": legende });
  svg.innerHTML = dessin;
  figure.appendChild(svg);
  const texteLegende = document.createElement("figcaption");
  texteLegende.textContent = legende;
  figure.appendChild(texteLegende);
  conteneur.appendChild(figure);
  const trace = moteurApi.dessiner(svg, { duree: 1.4 });
  if (trace) ressources.push(trace);
  return figure;
}

function dessinEtapes(lignes, largeur = 700) {
  const hauteur = 30 + lignes.length * 22;
  return (
    TRAITS + ' stroke-width="1.4"><rect x="6" y="6" width="' + (largeur - 12) + '" height="' + (hauteur - 12) + '" rx="8"/></g>' +
    ECRITS + lignes.map((ligne, i) => texte(22, 32 + i * 22, ligne)).join("") + "</g>"
  );
}

function etapes(lignes, legende, largeur = 700) {
  return { viewBox: "0 0 " + largeur + " " + (30 + lignes.length * 22), dessin: dessinEtapes(lignes, largeur), legende };
}

function correctionEtapes(lignes, legende, largeur = 700) {
  return (conteneur, moteurApi) => {
    const v = etapes(lignes, legende, largeur);
    schemaCorrection(moteurApi, conteneur, v.viewBox, v.dessin, v.legende);
  };
}

function repere(index) {
  return '<span hidden data-q="' + index + '"></span>';
}

function brancherVisuelsQuiz(racine, api, selecteur, visuels) {
  const bloc = racine.querySelector(selecteur);
  if (!bloc || typeof MutationObserver !== "function") return;
  const observateur = new MutationObserver(() => {
    const verdict = bloc.querySelector(".m-verdict");
    if (!verdict || verdict.dataset.visuel === "1") return;
    if (verdict.getAttribute("data-etat") === "partiel") return;
    const marque = bloc.querySelector("[data-q]");
    if (!marque) return;
    const visuel = visuels[Number(marque.getAttribute("data-q"))];
    if (!visuel) return;
    verdict.dataset.visuel = "1";
    const conteneur = document.createElement("div");
    conteneur.className = "m-visuel";
    verdict.after(conteneur);
    const v = typeof visuel === "function" ? visuel() : visuel;
    schemaCorrection(api, conteneur, v.viewBox, v.dessin, v.legende);
  });
  observateur.observe(bloc, { childList: true, subtree: true });
  nettoyeurs.push(() => observateur.disconnect());
}

/* --------------------------------------------------------------------------
   Repère temps-courant en échelles logarithmiques (SVG)
   -------------------------------------------------------------------------- */

let compteurRepere = 0;

function repereLog(cadre) {
  compteurRepere += 1;
  const r = { ...cadre, id: "ap-clip-" + compteurRepere };
  const li0 = Math.log10(r.iMin);
  const li1 = Math.log10(r.iMax);
  const lt0 = Math.log10(r.tMin);
  const lt1 = Math.log10(r.tMax);
  r.lx = (i) => r.x + ((Math.log10(i) - li0) / (li1 - li0)) * r.l;
  r.ly = (t) => r.y + r.h - ((Math.log10(t) - lt0) / (lt1 - lt0)) * r.h;
  r.borneT = (t) => Math.min(r.tMax, Math.max(r.tMin, t));
  return r;
}

function libelleCourant(i) {
  if (i >= 1000) return i / 1000 + " kA";
  return i + " A";
}

function libelleTemps(t) {
  if (t < 0.1) return Math.round(t * 1000) + " ms";
  if (t < 1) return String(t).replace(".", ",") + " s";
  if (t >= 10000) return "10 000 s";
  return t + " s";
}

/** Grille, graduations et titres des axes ; renvoie une chaîne SVG. */
function grilleLog(r) {
  let fines = "";
  let fortes = "";
  let ecrits = "";
  for (let d = Math.floor(Math.log10(r.iMin)); d <= Math.ceil(Math.log10(r.iMax)); d += 1) {
    for (let m = 1; m <= 9; m += 1) {
      const i = m * Math.pow(10, d);
      if (i < r.iMin * 0.999 || i > r.iMax * 1.001) continue;
      const x = r.lx(i).toFixed(1);
      if (m === 1) {
        fortes += "M" + x + " " + r.y + "V" + (r.y + r.h);
        ecrits += texte(Number(x) - 14, r.y + r.h + 18, libelleCourant(i));
      } else fines += "M" + x + " " + r.y + "V" + (r.y + r.h);
    }
  }
  for (let d = Math.floor(Math.log10(r.tMin)); d <= Math.ceil(Math.log10(r.tMax)); d += 1) {
    for (let m = 1; m <= 9; m += 1) {
      const t = m * Math.pow(10, d);
      if (t < r.tMin * 0.999 || t > r.tMax * 1.001) continue;
      const y = r.ly(t).toFixed(1);
      if (m === 1) {
        fortes += "M" + r.x + " " + y + "H" + (r.x + r.l);
        ecrits += texte(r.x - 8, Number(y) + 4, libelleTemps(Number(t.toPrecision(3))), ' text-anchor="end"');
      } else fines += "M" + r.x + " " + y + "H" + (r.x + r.l);
    }
  }
  return (
    '<defs><clipPath id="' + r.id + '"><rect x="' + r.x + '" y="' + r.y + '" width="' + r.l + '" height="' + r.h + '"/></clipPath></defs>' +
    TRAITS + ' stroke-width="0.6" stroke-opacity="0.22"><path d="' + fines + '"/></g>' +
    TRAITS + ' stroke-width="0.9" stroke-opacity="0.45"><path d="' + fortes + '"/></g>' +
    TRAITS + ' stroke-width="1.4"><rect x="' + r.x + '" y="' + r.y + '" width="' + r.l + '" height="' + r.h + '"/></g>' +
    ECRITS.replace('font-size="12"', 'font-size="11"') + ecrits +
    texte(r.x + r.l - 150, r.y + r.h + 36, "courant efficace I") +
    texte(r.x - 8, r.y - 8, "temps t", ' text-anchor="start"') +
    "</g>"
  );
}

/** Chemins d'une bande : remplissage, caractéristique basse et caractéristique haute. */
function cheminsBande(r, appareil, nombre = 520) {
  const courants = echantillons(r.iMin, r.iMax, nombre, appareil.seuils);
  const pts = courants.map((i) => ({ i, ...appareil.bande(i) }));
  const f = (v) => v.toFixed(1);
  let remplissage = "";
  let run = [];
  const fermer = () => {
    if (run.length > 1) {
      const haut = run.map((p) => f(r.lx(p.i)) + " " + f(r.ly(r.borneT(Number.isFinite(p.tMax) ? p.tMax : r.tMax))));
      const bas = run.map((p) => f(r.lx(p.i)) + " " + f(r.ly(r.borneT(p.tMin)))).reverse();
      remplissage += "M" + haut.join("L") + "L" + bas.join("L") + "Z";
    }
    run = [];
  };
  for (const p of pts) {
    if (Number.isFinite(p.tMin) && p.tMin <= r.tMax) run.push(p);
    else fermer();
  }
  fermer();
  function ligne(cle) {
    let d = "";
    let ouvert = false;
    for (const p of pts) {
      const t = p[cle];
      if (Number.isFinite(t) && t <= r.tMax) {
        d += (ouvert ? "L" : "M") + f(r.lx(p.i)) + " " + f(r.ly(r.borneT(t)));
        ouvert = true;
      } else ouvert = false;
    }
    return d;
  }
  return { remplissage, bas: ligne("tMin"), haut: ligne("tMax") };
}

/** Bande complète en chaîne SVG ; le remplissage est placé dans un groupe à opacité propre. */
function bandeSvg(r, appareil, style = {}) {
  const c = cheminsBande(r, appareil);
  const opacite = style.opacite != null ? style.opacite : 0.18;
  const couleur = style.couleur || "currentColor";
  const tirets = style.tirets ? ' stroke-dasharray="' + style.tirets + '"' : "";
  return (
    '<g clip-path="url(#' + r.id + ')">' +
    '<g opacity="' + opacite + '"><path d="' + c.remplissage + '" fill="' + couleur + '" stroke="none"/></g>' +
    TRAITS + ' stroke-width="' + (style.fin || 1.1) + '"' + tirets + '><path d="' + c.bas + '"/></g>' +
    TRAITS + ' stroke-width="' + (style.epais || 2.2) + '"' + tirets + '><path d="' + c.haut + '"/></g>' +
    "</g>"
  );
}

/** Position d'étiquette : premier courant où la caractéristique haute descend sous tCible. */
function positionEtiquette(r, appareil, tCible) {
  for (const i of echantillons(r.iMin, r.iMax, 400, appareil.seuils)) {
    const b = appareil.bande(i);
    if (b.tMax <= tCible) return { x: r.lx(i) + 6, y: r.ly(tCible) };
  }
  return { x: r.x + r.l - 40, y: r.ly(tCible) };
}

/* --------------------------------------------------------------------------
   Cycle de vie
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];
  compteurRepere = 0;

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireLecture(racine, api);
  construireSuperposition(racine, api);
  construireMinitest(racine, api);
  construireDisjoncteur(racine, api);
  construireFusible(racine, api);
  construireDifferentiel(racine, api);
  construireSelectivite(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(racine.querySelectorAll(".formule-cle, .encadre, #e-courbes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"), {
      decalage: 0.05,
    })
  );
}

export function detruire() {
  for (const nettoyeur of nettoyeurs) {
    try {
      nettoyeur();
    } catch (erreur) {
      /* le nettoyage ne doit jamais empêcher le chargement du cours suivant */
    }
  }
  nettoyeurs = [];
  for (const ressource of ressources) {
    if (ressource && typeof ressource.detruire === "function") {
      try {
        ressource.detruire();
      } catch (erreur) {
        /* le nettoyage ne doit jamais empêcher le chargement du cours suivant */
      }
    }
  }
  ressources = [];
}

/* --------------------------------------------------------------------------
   Renvois et tracés statiques
   -------------------------------------------------------------------------- */

function brancherRenvois(racine, api) {
  const liens = Array.from(racine.querySelectorAll("a[data-renvoi]"));
  if (!liens.length) return;
  function surClic(evenement) {
    const cible = racine.querySelector("#" + evenement.currentTarget.dataset.renvoi);
    if (!cible) return;
    evenement.preventDefault();
    const haut = Math.max(0, cible.getBoundingClientRect().top + window.scrollY - 90);
    if (api.lenis && typeof api.lenis.scrollTo === "function") api.lenis.scrollTo(haut);
    else window.scrollTo({ top: haut, behavior: api.mouvementReduit ? "auto" : "smooth" });
    cible.setAttribute("tabindex", "-1");
    cible.focus({ preventScroll: true });
  }
  for (const lien of liens) lien.addEventListener("click", surClic);
  nettoyeurs.push(() => {
    for (const lien of liens) lien.removeEventListener("click", surClic);
  });
}

function construireDessinsStatiques(racine, api) {
  const schemas = [
    ["#d-detecteurs-figure svg", 2.4],
    ["#f-schema-principal svg", 2.8],
    ["#i-atelier-figure svg", 2.2],
  ];
  for (const [selecteur, d] of schemas) {
    const svg = racine.querySelector(selecteur);
    if (svg) ressources.push(api.dessiner(svg, { duree: d }));
  }
}

/* --------------------------------------------------------------------------
   E. Lecture d'une courbe temps-courant (figure calculée, tracée par api.dessiner)
   -------------------------------------------------------------------------- */

function construireLecture(racine, api) {
  const svg = racine.querySelector("#e-lecture-figure svg");
  if (!svg) return;
  const r = repereLog({ x: 86, y: 30, l: 664, h: 380, iMin: 1, iMax: 10000, tMin: 0.005, tMax: 10000 });
  const disj = thermomagnetique({ ir: 16, imBas: 80, imHaut: 160 });
  let d = "<defs>" + marqueur("e-le-fl") + "</defs>" + grilleLog(r);
  d += bandeSvg(r, disj, { opacite: 0.2, fin: 1.1, epais: 2.6 });
  const xNd = r.lx(1.13 * 16);
  const xD = r.lx(1.45 * 16);
  d += TRAITS + ' stroke-width="1.3" stroke-dasharray="1 3"><path d="M' + xNd.toFixed(1) + " " + r.y + "V" + (r.y + r.h) + "M" + xD.toFixed(1) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
  d += TRAITS + ' stroke-width="1.4">';
  d += '<path d="M' + (r.lx(60)).toFixed(1) + " " + r.ly(30).toFixed(1) + "L" + (r.lx(30)).toFixed(1) + " " + r.ly(100).toFixed(1) + '" marker-end="url(#e-le-fl)"/>';
  d += '<path d="M' + (r.lx(300)).toFixed(1) + " " + r.ly(2).toFixed(1) + "L" + (r.lx(130)).toFixed(1) + " " + r.ly(0.4).toFixed(1) + '" marker-end="url(#e-le-fl)"/>';
  d += '<path d="M' + (r.lx(900)).toFixed(1) + " " + r.ly(0.05).toFixed(1) + "L" + (r.lx(400)).toFixed(1) + " " + r.ly(0.012).toFixed(1) + '" marker-end="url(#e-le-fl)"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(r.lx(1.4), r.ly(0.05), "non-déclenchement");
  d += texte(r.lx(1.4), r.ly(0.03), "assuré");
  d += texte(r.lx(400), r.ly(2000), "déclenchement assuré");
  d += texte(r.lx(62), r.ly(26), "zone thermique");
  d += texte(r.lx(310), r.ly(2.2), "zone magnétique : 80 à 160 A");
  d += texte(r.lx(920), r.ly(0.055), "temps propre d'ouverture");
  d += texte(xNd - 92, r.ly(5000), "1,13 In");
  d += texte(xD + 6, r.ly(5000), "1,45 In");
  d += "</g>";
  svg.innerHTML = d;
  ressources.push(api.dessiner(svg, { duree: 2.4 }));
}

/* --------------------------------------------------------------------------
   F. Superposition des courbes du tableau général (figure calculée)
   -------------------------------------------------------------------------- */

const Q1_DEFAUT = { ir: 144, isd: 864, tsd: 0.1, ii: 2400 };
const ICC_MAX = 3486;

function construireSuperposition(racine, api) {
  const svg = racine.querySelector("#f-superposition svg");
  if (!svg) return;
  const r = repereLog({ x: 86, y: 30, l: 664, h: 380, iMin: 5, iMax: 10000, tMin: 0.005, tMax: 10000 });
  const appareils = [
    { nom: "Q5", dev: thermomagnetique({ ir: 10, imBas: 50, imHaut: 100 }), t: 3000, style: { opacite: 0.14, tirets: "2 3", epais: 1.8 } },
    { nom: "Q4", dev: thermomagnetique({ ir: 34, imBas: 416, imHaut: 624 }), t: 800, style: { opacite: 0.14, tirets: "7 4", epais: 2 } },
    { nom: "Q2", dev: thermomagnetique({ ir: 56, imBas: 504, imHaut: 756 }), t: 200, style: { opacite: 0.14, tirets: "12 4 2 4", epais: 2 } },
    { nom: "Q1", dev: electronique(Q1_DEFAUT), t: 40, style: { opacite: 0.2, epais: 3 } },
  ];
  let d = grilleLog(r);
  for (const a of appareils) d += bandeSvg(r, a.dev, a.style);
  const xCc = r.lx(ICC_MAX);
  const xLim = r.lx(2160);
  d += TRAITS + ' stroke-width="1.6" stroke-dasharray="12 6"><path d="M' + xCc.toFixed(1) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
  d += TRAITS + ' stroke-width="1.4" stroke-dasharray="1 3"><path d="M' + xLim.toFixed(1) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
  d += ECRITS;
  for (const a of appareils) {
    const p = positionEtiquette(r, a.dev, a.t);
    d += texte(p.x, p.y, a.nom, ' font-weight="700"');
  }
  d += texte(xCc + 5, r.y + 16, "Icc max");
  d += texte(xCc + 5, r.y + 32, "3,49 kA");
  d += texte(xLim - 92, r.y + 60, "limite de");
  d += texte(xLim - 92, r.y + 76, "sélectivité");
  d += texte(xLim - 92, r.y + 92, "2,16 kA");
  d += texte(r.lx(1100), r.ly(0.07), "court retard");
  d += texte(r.lx(1100), r.ly(0.05), "Q1 : 0,1 s");
  d += "</g>";
  svg.innerHTML = d;
  ressources.push(api.dessiner(svg, { duree: 2.8 }));
}

/* --------------------------------------------------------------------------
   C. Mini-test des prérequis
   -------------------------------------------------------------------------- */

function construireMinitest(racine, api) {
  if (!racine.querySelector("#c-minitest")) return;
  const cible = "#c-minitest";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c1-premier-ordre",
      titre: "Échauffement du premier ordre",
      niveau: "fondamental",
      enonce:
        "<p>Une capacité thermique, initialement à l'ambiance, est chauffée à puissance constante à travers une résistance thermique ; sa constante de temps vaut $\\tau = 100\\ \\mathrm{s}$. Quelle fraction de son échauffement final, en pour cent, atteint-elle au bout de $100\\ \\mathrm{s}$ ?</p>",
      valeur: (1 - Math.exp(-1)) * 100,
      unite: "%",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Fraction de l'échauffement final",
      etapes: [
        { texte: "$\\Delta\\theta(t) = \\Delta\\theta_\\infty\\,(1 - e^{-t/\\tau})$, avec $\\Delta\\theta_0 = 0$." },
        { texte: "À $t = \\tau$ : $1 - e^{-1} = 0{,}632$, soit $63{,}2\\ \\%$." },
        { texte: "C'est le mécanisme du bilame : une surcharge brève devant $\\tau$ l'échauffe peu.", note: "À $3\\tau$, on atteint $95\\ \\%$." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Échauffement relatif du premier ordre",
          xTitre: "temps",
          xUnite: "s",
          yTitre: "fraction",
          yUnite: "%",
          xMin: 0,
          xMax: 400,
          yMin: 0,
          yMax: 105,
          series: [{ id: "f", nom: "1 - exp(-t/τ)", couleur: "serie-1", fonction: (t) => 100 * (1 - Math.exp(-t / 100)) }],
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-i2t",
      titre: "Énergie spécifique d'un courant constant",
      niveau: "fondamental",
      enonce: "<p>Un courant constant de $2\\ \\mathrm{kA}$ circule pendant $10\\ \\mathrm{ms}$. Quelle est son énergie spécifique $I^2 t$, en $\\mathrm{A^2\\,s}$ ?</p>",
      valeur: 2000 * 2000 * 0.01,
      unite: "A²s",
      tolerance: 0.01,
      chiffres: 5,
      libelleChamp: "Énergie spécifique",
      etapes: [
        { texte: "$I^2 t = 2000^2 \\times 0{,}01$." },
        { texte: "$= 4 \\times 10^6 \\times 0{,}01 = 40\\,000\\ \\mathrm{A^2\\,s}$." },
        { texte: "Dans une résistance de $1\\ \\mathrm{m\\Omega}$, cela représente $40\\ \\mathrm{J}$.", note: "$I^2 t$ ne dépend pas de la résistance : c'est une propriété du courant." },
      ],
      visuelCorrection: correctionEtapes(["I²t = I² × t", "= 2000² × 0,01", "= 40 000 A²s", "dans 1 mΩ : 40 J"], "Énergie spécifique."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-decades",
      titre: "Lecture d'une échelle logarithmique",
      niveau: "fondamental",
      enonce: "<p>Combien de décades l'axe des temps d'une courbe temps-courant couvre-t-il de $10\\ \\mathrm{ms}$ à $1000\\ \\mathrm{s}$ ?</p>",
      valeur: 5,
      unite: "décades",
      tolerance: 0.001,
      chiffres: 2,
      libelleChamp: "Nombre de décades",
      etapes: [
        { texte: "$\\log_{10}(1000) - \\log_{10}(0{,}01) = 3 - (-2)$." },
        { texte: "$= 5$ décades, chacune de même longueur sur l'axe." },
        { texte: "Une loi $t = K/I^2$ y apparaît comme une droite de pente $-2$.", note: "Doubler le courant divise alors le temps par quatre." },
      ],
      visuelCorrection: correctionEtapes(["log(1000) = 3 ; log(0,01) = -2", "3 - (-2) = 5 décades", "10 ms, 0,1 s, 1 s, 10 s, 100 s, 1000 s"], "Décades de l'axe des temps."),
    })
  );
}

/* --------------------------------------------------------------------------
   E. Disjoncteur : mécanisme animé, courbe, poignée, lecteur, curseurs
   -------------------------------------------------------------------------- */

const CALIBRES = [6, 10, 16, 20, 25, 32, 40, 50, 63];
const COURBES = [
  { nom: "B", bas: 3, haut: 5 },
  { nom: "C", bas: 5, haut: 10 },
  { nom: "D", bas: 10, haut: 20 },
  { nom: "moteur", bas: 10.4, haut: 15.6 },
];

function construireDisjoncteur(racine, api) {
  const conteneur = racine.querySelector("#e-disjoncteur-vivant");
  if (!conteneur) return;
  const etat = { cal: 2, rapport: 1, courbe: 1, charge: 0, i: 32, s: 0 };
  const r = repereLog({ x: 400, y: 24, l: 470, h: 330, iMin: 1, iMax: 10000, tMin: 0.005, tMax: 10000 });

  const svg = svgEl("svg", {
    viewBox: "0 0 900 420",
    role: "img",
    "aria-label": "Mécanisme d'un disjoncteur avec bilame, bobine et contacts, et courbe temps-courant du réglage choisi avec le point de fonctionnement",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-dj-fl") + "</defs>" + grilleLog(r);
  d += TRAITS + ' stroke-width="1.8">';
  d += '<path d="M80 40V90M80 230V300H150M210 300H260V200M260 150V60H80"/>';
  d += '<path d="M60 40H100" stroke-width="3"/>';
  d += '<rect x="40" y="250" width="200" height="14" rx="3" stroke-width="1.2"/>';
  d += '<path d="M150 300L150 318M210 300L210 318" stroke-width="2.4"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(20, 30, "entrée");
  d += texte(20, 84, "bilame");
  d += texte(272, 140, "bobine");
  d += texte(40, 282, "réserve thermique");
  d += texte(120, 360, "contacts");
  d += "</g>";
  decor.innerHTML = d;

  const bilame = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "6", "stroke-linecap": "round" });
  const jauge = svgEl("rect", { x: 42, y: 252, height: 10, rx: 2, fill: "currentColor", "fill-opacity": "0.55", stroke: "none" });
  const verrou = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round" });
  const bobine = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2", d: "M260 150c-16 0-16 10 0 10c-16 0-16 10 0 10c-16 0-16 10 0 10c-16 0-16 10 0 10M260 190V200" });
  const noyau = svgEl("rect", { x: 230, width: 16, height: 30, rx: 2, fill: "none", stroke: "currentColor", "stroke-width": "2" });
  const contact = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "3", "stroke-linecap": "round" });
  const bandeG = svgEl("g", { "clip-path": "url(#" + r.id + ")" });
  const remplissage = svgEl("path", { fill: "currentColor", stroke: "none" });
  const groupeRemplissage = svgEl("g", { opacity: "0.18" });
  groupeRemplissage.appendChild(remplissage);
  const bas = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.1" });
  const haut = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.4" });
  const mediane = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2", "stroke-dasharray": "6 4" });
  const guide = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2", "stroke-dasharray": "2 3" });
  const point = svgEl("rect", { width: 12, height: 12, fill: "currentColor", stroke: "none" });
  bandeG.append(groupeRemplissage, bas, haut, mediane, guide, point);
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, bandeG, bilame, jauge, verrou, bobine, noyau, contact, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function parametres() {
    const calibre = CALIBRES[etat.cal];
    const ir = calibre * etat.rapport;
    const c = COURBES[etat.courbe];
    const theta0 = Math.pow(etat.charge / 100, 2);
    const dev = thermomagnetique({ ir, imBas: c.bas * calibre, imHaut: c.haut * calibre, theta0 });
    const x = etat.i / ir;
    const tMed = tThermique(x, TAU, theta0);
    const imMed = ((c.bas + c.haut) / 2) * calibre;
    let tDecl = tMed;
    let mode = "thermique";
    if (etat.i >= c.haut * calibre) {
      tDecl = 0.01;
      mode = "magnétique";
    } else if (etat.i >= imMed) {
      tDecl = Math.min(tMed, 0.01);
      mode = "magnétique, zone incertaine";
    } else if (etat.i >= c.bas * calibre) mode = "zone magnétique incertaine, thermique médian";
    return { calibre, ir, c, theta0, dev, x, tMed, tDecl, mode, imMed };
  }

  function rendreCourbe() {
    const p = parametres();
    const ch = cheminsBande(r, p.dev);
    remplissage.setAttribute("d", ch.remplissage);
    bas.setAttribute("d", ch.bas);
    haut.setAttribute("d", ch.haut);
    let dm = "";
    let ouvert = false;
    for (const i of echantillons(r.iMin, r.iMax, 400, [p.ir * ALPHA, p.imMed])) {
      let t = tThermique(i / p.ir, TAU, p.theta0);
      if (i >= p.imMed) t = Math.min(t, 0.01);
      if (Number.isFinite(t) && t <= r.tMax) {
        dm += (ouvert ? "L" : "M") + r.lx(i).toFixed(1) + " " + r.ly(r.borneT(t)).toFixed(1);
        ouvert = true;
      } else ouvert = false;
    }
    mediane.setAttribute("d", dm);
  }

  const valeurs = api.sim.valeurs("#e-disjoncteur-valeurs", [
    { id: "x", libelle: "Courant et rapport x = I/Ir", format: (v) => v },
    { id: "mode", libelle: "Déclencheur concerné", format: (v) => v },
    { id: "th", libelle: "Thermique : borne basse, médian, borne haute", format: (v) => v },
    { id: "mag", libelle: "Seuil magnétique", format: (v) => v },
    { id: "ecoule", libelle: "Temps écoulé et état", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendreInstant() {
    const p = parametres();
    const tFin = Number.isFinite(p.tDecl) ? p.tDecl * 1.25 : 3600;
    const t = etat.s * tFin;
    const theta = p.theta0 + (p.x * p.x - p.theta0) * (1 - Math.exp(-t / TAU));
    const ouvert = Number.isFinite(p.tDecl) && t >= p.tDecl;
    const magnetique = p.mode.startsWith("magnétique") && t >= 0.002;
    const fraction = Math.min(1, theta / A2);
    const flexion = 36 * fraction;
    bilame.setAttribute("d", "M80 90Q" + (80 + flexion * 1.2).toFixed(1) + " 160 " + (80 + flexion).toFixed(1) + " 230");
    jauge.setAttribute("width", (196 * fraction).toFixed(1));
    verrou.setAttribute("d", ouvert ? "M120 230L160 214" : "M120 230H170");
    noyau.setAttribute("y", magnetique ? "196" : "170");
    contact.setAttribute("d", ouvert ? "M150 318L196 340" : "M150 318L210 318");
    const xI = r.lx(etat.i);
    const tAff = r.borneT(Math.max(t, r.tMin));
    point.setAttribute("x", (xI - 6).toFixed(1));
    point.setAttribute("y", (r.ly(tAff) - 6).toFixed(1));
    guide.setAttribute("d", "M" + xI.toFixed(1) + " " + (r.y + r.h) + "V" + r.ly(tAff).toFixed(1));
    etiquettes.innerHTML =
      texte(20, 396, "t = " + duree(api, t) + (ouvert ? " : contacts ouverts" : " : contacts fermés")) +
      texte(20, 414, "θ / α² = " + nb(api, (100 * theta) / A2, 0) + " %");
    if (valeurs) {
      valeurs.maj({
        ecoule: duree(api, t) + ", réserve consommée " + nb(api, Math.min(100, (100 * theta) / A2), 0) + " %, " + (ouvert ? "déclenché" : "fermé"),
      });
    }
  }

  function rendre() {
    const p = parametres();
    rendreCourbe();
    if (valeurs) {
      const b = p.dev.bande(etat.i);
      valeurs.maj({
        x: courant(api, etat.i) + ", x = " + nb(api, p.x, 2) + " (Ir = " + nb(api, p.ir, 1) + " A)",
        mode: p.x <= ALPHA ? "aucun : x ≤ 1,15, pas de déclenchement" : p.mode,
        th:
          p.x <= ALPHA
            ? "jamais"
            : duree(api, tThermique(p.x, TAU * BANDE_TH[0], p.theta0)) + ", " + duree(api, p.tMed) + ", " + duree(api, tThermique(p.x, TAU * BANDE_TH[1], p.theta0)),
        mag:
          "courbe " + p.c.nom + " : " + nb(api, p.c.bas * p.calibre, 0) + " à " + nb(api, p.c.haut * p.calibre, 0) + " A ; bande à ce courant : " +
          duree(api, b.tMin) + " à " + duree(api, b.tMax),
      });
    }
    rendreInstant();
  }

  let poignee = null;
  poignee = api.sim.poignee(svg, {
    type: "segment",
    de: { x: r.lx(2), y: r.y + r.h },
    a: { x: r.lx(5000), y: r.y + r.h },
    min: Math.log10(2),
    max: Math.log10(5000),
    pas: 0.01,
    valeur: Math.log10(etat.i),
    libelle: "Courant de surcharge ou de défaut",
    diffuserAuDepart: false,
    format: (m) => "I = " + courant(api, Math.pow(10, m.valeur)),
    rappel(m) {
      etat.i = Math.pow(10, m.valeur);
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-disjoncteur-curseurs",
    [
      { id: "cal", libelle: "Calibre In", min: 0, max: CALIBRES.length - 1, pas: 1, valeur: etat.cal, format: (v) => CALIBRES[Math.round(v)] + " A" },
      { id: "rapport", libelle: "Réglage thermique Ir / In", min: 0.7, max: 1, pas: 0.01, valeur: etat.rapport, chiffres: 2 },
      { id: "courbe", libelle: "Courbe magnétique", min: 0, max: COURBES.length - 1, pas: 1, valeur: etat.courbe, format: (v) => COURBES[Math.round(v)].nom },
      { id: "charge", libelle: "Charge préalable, en pour cent de Ir", min: 0, max: 100, pas: 1, valeur: etat.charge, unite: "%" },
    ],
    (v) => {
      etat.cal = Math.round(v.cal);
      etat.rapport = v.rapport;
      etat.courbe = Math.round(v.courbe);
      etat.charge = v.charge;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-disjoncteur-lecteur", {
    de: 0,
    a: 1,
    duree: 8,
    boucle: false,
    auto: false,
    libelle: "Avance du temps depuis l'apparition du courant, jusqu'à 1,25 fois le temps de déclenchement médian",
    rappel: (s) => {
      etat.s = s;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.6 }));
}

/* --------------------------------------------------------------------------
   E. Fusible : cartouche animée, courant présumé et coupé
   -------------------------------------------------------------------------- */

const CALIBRES_FUSIBLE = [16, 25, 32, 40, 63, 100, 160];

function modeleFusion(icc, i2tp) {
  const crete = Math.SQRT2 * icc;
  const energie = (t) => ((crete * crete) / 2) * (t - Math.sin(2 * OMEGA * t) / (2 * OMEGA));
  let tf = null;
  if (energie(0.06) >= i2tp) {
    let a = 0;
    let b = 0.06;
    for (let k = 0; k < 80; k += 1) {
      const m = (a + b) / 2;
      if (energie(m) < i2tp) a = m;
      else b = m;
    }
    tf = (a + b) / 2;
  }
  if (tf === null) return { crete, energie, tf: null, limiteur: false, ic: crete, tArc: 0, fin: Infinity };
  const limiteur = tf < PERIODE / 4;
  if (limiteur) {
    const ic = crete * Math.sin(OMEGA * tf);
    const tArc = (3 * i2tp) / (ic * ic);
    return { crete, energie, tf, limiteur, ic, tArc, fin: tf + tArc };
  }
  const fin = Math.ceil(tf / (PERIODE / 2)) * (PERIODE / 2);
  return { crete, energie, tf, limiteur, ic: crete, tArc: fin - tf, fin };
}

function courantCoupe(m, t) {
  const presume = m.crete * Math.sin(OMEGA * t);
  if (m.tf === null || t <= m.tf) return presume;
  if (m.limiteur) return t <= m.fin ? m.ic * (1 - (t - m.tf) / m.tArc) : 0;
  return t <= m.fin ? presume : 0;
}

function construireFusible(racine, api) {
  const conteneur = racine.querySelector("#e-fusible-vivant");
  if (!conteneur) return;
  const etat = { icc: 3.486, cal: 4, s: 0 };

  const svg = svgEl("svg", {
    viewBox: "0 0 900 200",
    role: "img",
    "aria-label": "Cartouche de fusible animée : élément à trois sections réduites qui s'échauffent, fondent, puis arc qui s'allonge dans le sable jusqu'à l'extinction",
  });
  const decor = svgEl("g");
  let d = TRAITS + ' stroke-width="1.8">';
  d += '<rect x="150" y="50" width="460" height="90" rx="14" stroke-width="2.4"/>';
  d += '<path d="M60 95H150M610 95H700" stroke-width="3"/>';
  d += '<rect x="650" y="160" width="220" height="14" rx="3" stroke-width="1.2"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(150, 40, "cartouche et sable de quartz");
  d += texte(650, 152, "énergie reçue / I²tp");
  d += "</g>";
  decor.innerHTML = d;
  const sable = svgEl("g", { fill: "currentColor", stroke: "none", opacity: "0.35" });
  let points = "";
  for (let k = 0; k < 46; k += 1) {
    const x = 165 + ((k * 97) % 430);
    const y = 60 + ((k * 53) % 72);
    points += '<circle cx="' + x + '" cy="' + y + '" r="1.6"/>';
  }
  sable.innerHTML = points;
  const COLS = [270, 380, 490];
  const element = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "3", "stroke-linejoin": "round" });
  const cols = COLS.map((x) => svgEl("rect", { x: x - 8, width: 16, rx: 2, fill: "currentColor", stroke: "none" }));
  const arcs = COLS.map(() => svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-dasharray": "4 3" }));
  const jauge = svgEl("rect", { x: 652, y: 162, height: 10, rx: 2, fill: "currentColor", "fill-opacity": "0.55", stroke: "none" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, sable, element, ...cols, ...arcs, jauge, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function modele() {
    const calibre = CALIBRES_FUSIBLE[etat.cal];
    const i2tp = F_K * calibre * calibre;
    return { calibre, i2tp, m: modeleFusion(etat.icc * 1000, i2tp) };
  }

  function xMaxMs() {
    const q = modele();
    return Math.min(40, Math.max(20, Number.isFinite(q.m.fin) ? Math.ceil((q.m.fin * 1000 + 2) / 5) * 5 : 40));
  }

  const trace = api.sim.traceur("#e-fusible-trace", {
    titre: "Courant présumé et courant coupé",
    xTitre: "temps",
    xUnite: "ms",
    yTitre: "courant",
    yUnite: "kA",
    xMin: 0,
    xMax: 20,
    yMin: -6,
    yMax: 6,
    ratio: 0.42,
    echantillons: 500,
    series: [
      { id: "presume", nom: "courant présumé", epaisseur: 1.6, couleur: "serie-6" },
      { id: "coupe", nom: "courant coupé", epaisseur: 2.8, couleur: "serie-1" },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const q = modele();
      const t = etat.s * xMaxMs();
      const px = rr.versX(t);
      c.save();
      c.strokeStyle = couleurs.texte;
      c.setLineDash([2, 3]);
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(px, rr.boite.y);
      c.lineTo(px, rr.boite.y + rr.boite.h);
      c.stroke();
      if (q.m.tf !== null) {
        const py = rr.versY(q.m.ic / 1000);
        c.setLineDash([7, 5]);
        c.beginPath();
        c.moveTo(rr.boite.x, py);
        c.lineTo(rr.boite.x + rr.boite.l, py);
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = couleurs.texte;
        c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
        c.textAlign = "right";
        c.fillText("Ic = " + nb(api, q.m.ic / 1000, 2) + " kA", rr.boite.x + rr.boite.l - 4, py - 5);
      }
      c.restore();
    },
  });
  if (trace) ressources.push(trace);

  const valeurs = api.sim.valeurs("#e-fusible-valeurs", [
    { id: "i2t", libelle: "Énergie de préarc I²tp (modèle 2,0 In²)", format: (v) => v },
    { id: "tf", libelle: "Instant de fusion", format: (v) => v },
    { id: "ic", libelle: "Crête présumée et crête coupée", format: (v) => v },
    { id: "fin", libelle: "Fin de la coupure et énergie totale", format: (v) => v },
    { id: "seuil", libelle: "Seuil de limitation √(I²tp / 5 ms)", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendreInstant() {
    const q = modele();
    const t = (etat.s * xMaxMs()) / 1000;
    const recu = Math.min(q.m.energie(t), q.i2tp);
    const fraction = recu / q.i2tp;
    const fondu = q.m.tf !== null && t >= q.m.tf;
    const eteint = fondu && t >= q.m.fin;
    const progresArc = fondu ? Math.min(1, (t - q.m.tf) / Math.max(q.m.tArc, 1e-6)) : 0;
    let dEl = "M150 95";
    for (const x of COLS) dEl += "H" + (x - 22) + "M" + (x + 22) + " 95";
    dEl += "H610";
    element.setAttribute("d", dEl);
    cols.forEach((col, k) => {
      const ep = fondu ? 0 : 3 + 7 * fraction;
      col.setAttribute("y", (95 - ep / 2).toFixed(1));
      col.setAttribute("height", ep.toFixed(1));
      col.setAttribute("x", (COLS[k] - 22).toFixed(1));
      col.setAttribute("width", "44");
      col.setAttribute("fill-opacity", (0.35 + 0.65 * fraction).toFixed(2));
      const largeur = 4 + 18 * progresArc;
      arcs[k].setAttribute("d", fondu && !eteint ? "M" + (COLS[k] - largeur) + " 95Q" + COLS[k] + " " + (95 - 10 - 8 * progresArc) + " " + (COLS[k] + largeur) + " 95" : "");
    });
    jauge.setAttribute("width", (216 * fraction).toFixed(1));
    const i = courantCoupe(q.m, t);
    const phase = !fondu ? "préarc" : eteint ? "coupé" : "arc";
    etiquettes.innerHTML =
      texte(20, 30, "t = " + nb(api, t * 1000, 2) + " ms") +
      texte(20, 170, "i = " + nb(api, i / 1000, 2) + " kA") +
      texte(20, 190, "phase : " + phase) +
      texte(400, 190, "énergie : " + nb(api, fraction * 100, 0) + " % de I²tp");
    if (trace) trace.rafraichir();
  }

  function rendre() {
    const q = modele();
    const xMax = xMaxMs();
    const amplitude = Math.max(1, Math.ceil(q.m.crete / 1000 + 0.6));
    if (trace) {
      trace.definirPlage({ xMin: 0, xMax, yMin: -amplitude, yMax: amplitude });
      trace.definirFonction("presume", (tms) => (q.m.crete * Math.sin((OMEGA * tms) / 1000)) / 1000);
      trace.definirFonction("coupe", (tms) => courantCoupe(q.m, tms / 1000) / 1000);
    }
    if (valeurs) {
      const seuil = Math.sqrt(q.i2tp / (PERIODE / 4));
      valeurs.maj({
        i2t: nb(api, q.i2tp, 0) + " A²s pour un gG de " + q.calibre + " A",
        tf: q.m.tf === null ? "pas de fusion en 60 ms" : nb(api, q.m.tf * 1000, 2) + " ms, " + (q.m.limiteur ? "avant la crête : limitation" : "après la crête : pas de limitation"),
        ic: nb(api, q.m.crete / 1000, 2) + " kA présumés, " + nb(api, q.m.ic / 1000, 2) + " kA atteints (" + nb(api, (100 * q.m.ic) / q.m.crete, 0) + " %)",
        fin: Number.isFinite(q.m.fin) ? nb(api, q.m.fin * 1000, 2) + " ms" + (q.m.limiteur ? ", I²t total ≈ " + nb(api, 2 * q.i2tp, 0) + " A²s" : "") : "non atteinte",
        seuil: nb(api, seuil, 0) + " A : " + (etat.icc * 1000 > seuil ? "dépassé" : "non atteint"),
      });
    }
    rendreInstant();
  }

  const curseurs = api.sim.curseurs(
    "#e-fusible-curseurs",
    [
      { id: "icc", libelle: "Courant de court-circuit présumé efficace", min: 0.2, max: 20, pas: 0.01, valeur: etat.icc, unite: "kA", chiffres: 2 },
      { id: "cal", libelle: "Calibre du fusible gG", min: 0, max: CALIBRES_FUSIBLE.length - 1, pas: 1, valeur: etat.cal, format: (v) => CALIBRES_FUSIBLE[Math.round(v)] + " A" },
    ],
    (v) => {
      etat.icc = v.icc;
      etat.cal = Math.round(v.cal);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-fusible-lecteur", {
    de: 0,
    a: 1,
    duree: 8,
    boucle: false,
    auto: false,
    libelle: "Déroulement du court-circuit, de l'apparition du défaut à la fin de la fenêtre",
    rappel: (s) => {
      etat.s = s;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.4 }));
}

/* --------------------------------------------------------------------------
   E. Différentiel : tore, courants instantanés, courant résiduel
   -------------------------------------------------------------------------- */

const SENSIBILITES = [10, 30, 100, 300, 500];

function tempsDifferentiel(multiple, selectif) {
  if (multiple < 0.5) return { min: Infinity, max: Infinity, etat: "non-déclenchement assuré" };
  if (multiple < 1) return { min: selectif ? 0.13 : 0, max: Infinity, etat: "zone incertaine : déclenchement possible" };
  if (selectif) {
    if (multiple < 2) return { min: 0.13, max: 0.5, etat: "déclenchement assuré" };
    if (multiple < 5) return { min: 0.06, max: 0.2, etat: "déclenchement assuré" };
    return { min: 0.05, max: 0.15, etat: "déclenchement assuré" };
  }
  if (multiple < 2) return { min: 0, max: 0.3, etat: "déclenchement assuré" };
  if (multiple < 5) return { min: 0, max: 0.15, etat: "déclenchement assuré" };
  return { min: 0, max: 0.04, etat: "déclenchement assuré" };
}

function construireDifferentiel(racine, api) {
  const conteneur = racine.querySelector("#e-differentiel-vivant");
  if (!conteneur) return;
  const etat = { il: 16, fuite: 20, sens: 1, type: 0, t: 5 };

  const svg = svgEl("svg", {
    viewBox: "0 0 900 240",
    role: "img",
    "aria-label": "Circuit monophasé avec tore différentiel : flèches des courants instantanés de phase, de neutre et de fuite vers le conducteur de protection",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-df-fl") + "</defs>" + TRAITS + ' stroke-width="1.8">';
  d += '<path d="M60 60H700V80M700 140V160H60"/>';
  d += '<rect x="680" y="80" width="40" height="60" rx="4" stroke-width="2.2"/>';
  d += '<ellipse cx="200" cy="110" rx="22" ry="70" stroke-width="3"/>';
  d += '<path d="M720 110H780V210H60" stroke-dasharray="8 5"/>';
  d += '<path d="M222 110H262"/><rect x="262" y="96" width="60" height="28" rx="4"/>';
  d += '<circle cx="60" cy="60" r="4"/><circle cx="60" cy="160" r="4"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(20, 50, "L");
  d += texte(20, 172, "N");
  d += texte(20, 226, "PE, terre");
  d += texte(176, 26, "tore");
  d += texte(268, 142, "relais");
  d += texte(728, 72, "charge");
  d += texte(790, 160, "fuite");
  d += "</g>";
  decor.innerHTML = d;
  const flecheL = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "3", "marker-end": "url(#e-df-fl)" });
  const flecheN = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "3", "marker-end": "url(#e-df-fl)" });
  const flecheF = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-dasharray": "6 3", "marker-end": "url(#e-df-fl)" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, flecheL, flecheN, flecheF, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const valeurs = api.sim.valeurs("#e-differentiel-valeurs", [
    { id: "residuel", libelle: "Courant résiduel vu par le tore", format: (v) => v },
    { id: "rapport", libelle: "Rapport IΔ / IΔn", format: (v) => v },
    { id: "verdict", libelle: "Comportement", format: (v) => v },
    { id: "temps", libelle: "Temps de coupure typique", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const trace = api.sim.traceur("#e-differentiel-trace", {
    titre: "Courant résiduel instantané",
    xTitre: "temps",
    xUnite: "ms",
    yTitre: "iΔ",
    yUnite: "mA",
    xMin: 0,
    xMax: 40,
    yMin: -60,
    yMax: 60,
    ratio: 0.36,
    series: [{ id: "res", nom: "courant résiduel iΔ(t)", epaisseur: 2.6, couleur: "serie-4" }],
    surDessin({ c, repere: rr, couleurs }) {
      const seuil = SENSIBILITES[etat.sens] * Math.SQRT2;
      c.save();
      c.strokeStyle = couleurs.texte;
      c.lineWidth = 1.3;
      for (const [v, motif] of [
        [seuil, [7, 5]],
        [-seuil, [7, 5]],
        [seuil / 2, [1, 3]],
        [-seuil / 2, [1, 3]],
      ]) {
        const py = rr.versY(v);
        if (py < rr.boite.y || py > rr.boite.y + rr.boite.h) continue;
        c.setLineDash(motif);
        c.beginPath();
        c.moveTo(rr.boite.x, py);
        c.lineTo(rr.boite.x + rr.boite.l, py);
        c.stroke();
      }
      const px = rr.versX(etat.t);
      c.setLineDash([2, 3]);
      c.beginPath();
      c.moveTo(px, rr.boite.y);
      c.lineTo(px, rr.boite.y + rr.boite.h);
      c.stroke();
      c.restore();
    },
  });
  if (trace) ressources.push(trace);

  function fleche(el, x, y, longueur) {
    if (Math.abs(longueur) < 3) {
      el.setAttribute("d", "");
      return;
    }
    el.setAttribute("d", "M" + x.toFixed(1) + " " + y + "H" + (x + longueur).toFixed(1));
  }

  function rendreInstant() {
    const w = (OMEGA * etat.t) / 1000;
    const iL = Math.SQRT2 * (etat.il + etat.fuite / 1000) * Math.sin(w);
    const iN = -Math.SQRT2 * etat.il * Math.sin(w);
    const iD = iL + iN;
    const ech = 110 / (Math.SQRT2 * Math.max(etat.il, 1));
    fleche(flecheL, 420, 60, iL * ech);
    fleche(flecheN, 420, 160, iN * ech);
    fleche(flecheF, 560, 210, -iD * 100 * ech);
    etiquettes.innerHTML =
      texte(380, 46, "iL = " + nb(api, iL, 2) + " A") +
      texte(380, 186, "iN = " + nb(api, iN, 2) + " A") +
      texte(470, 234, "iΔ = " + nb(api, iD * 1000, 1) + " mA (flèche × 100)") +
      texte(560, 30, "t = " + nb(api, etat.t, 1) + " ms");
    if (trace) trace.rafraichir();
  }

  function rendre() {
    const sens = SENSIBILITES[etat.sens];
    const multiple = etat.fuite / sens;
    const tps = tempsDifferentiel(multiple, etat.type === 1);
    const crete = Math.SQRT2 * Math.max(etat.fuite, sens) * 1.25;
    if (trace) {
      trace.definirPlage({ xMin: 0, xMax: 40, yMin: -crete, yMax: crete });
      trace.definirFonction("res", (tms) => Math.SQRT2 * etat.fuite * Math.sin((OMEGA * tms) / 1000));
    }
    if (valeurs) {
      valeurs.maj({
        residuel: nb(api, etat.fuite, 0) + " mA efficaces ; la charge de " + nb(api, etat.il, 1) + " A s'annule entre phase et neutre",
        rapport: nb(api, multiple, 2) + " (non-déclenchement sous 0,5, déclenchement à partir de 1)",
        verdict: tps.etat,
        temps: !Number.isFinite(tps.max)
          ? multiple >= 0.5
            ? etat.type === 1
              ? "non garanti ; si déclenchement, pas avant 130 ms"
              : "non garanti"
            : "aucun"
          : (etat.type === 1 ? "entre " + duree(api, tps.min) + " et " : "au plus ") + duree(api, tps.max),
      });
    }
    rendreInstant();
  }

  const curseurs = api.sim.curseurs(
    "#e-differentiel-curseurs",
    [
      { id: "il", libelle: "Courant de charge", min: 0, max: 40, pas: 0.5, valeur: etat.il, unite: "A", chiffres: 1 },
      { id: "fuite", libelle: "Courant de fuite vers le PE", min: 0, max: 600, pas: 1, valeur: etat.fuite, unite: "mA" },
      { id: "sens", libelle: "Sensibilité IΔn", min: 0, max: SENSIBILITES.length - 1, pas: 1, valeur: etat.sens, format: (v) => SENSIBILITES[Math.round(v)] + " mA" },
      { id: "type", libelle: "Temporisation", min: 0, max: 1, pas: 1, valeur: etat.type, format: (v) => (Math.round(v) === 1 ? "sélectif, type S" : "type général") },
    ],
    (v) => {
      etat.il = v.il;
      etat.fuite = v.fuite;
      etat.sens = Math.round(v.sens);
      etat.type = Math.round(v.type);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-differentiel-lecteur", {
    de: 0,
    a: 40,
    duree: 8,
    boucle: true,
    auto: false,
    libelle: "Instant observé sur deux périodes du réseau",
    rappel: (t) => {
      etat.t = t;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);

  etat.t = 5;
  rendre();
  if (lecteur && typeof lecteur.suivre === "function") lecteur.suivre(etat.t);
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.4 }));
}

/* --------------------------------------------------------------------------
   E. Sélectivité : superposition amont et aval, poignée sur le courant de défaut
   -------------------------------------------------------------------------- */

const AVALS = [
  { nom: "Q2 pompe : 63 A, Ir 56 A, Im 630 A", court: "Q2", dev: () => thermomagnetique({ ir: 56, imBas: 504, imHaut: 756 }) },
  { nom: "Q4 compresseur : Ir 34 A, Im 520 A", court: "Q4", dev: () => thermomagnetique({ ir: 34, imBas: 416, imHaut: 624 }) },
  { nom: "Q5 automate : 10 A courbe C", court: "Q5", dev: () => thermomagnetique({ ir: 10, imBas: 50, imHaut: 100 }) },
  { nom: "fusible gG 63 A", court: "gG 63 A", dev: () => fusible(63) },
];

function construireSelectivite(racine, api) {
  const conteneur = racine.querySelector("#e-selectivite-vivant");
  if (!conteneur) return;
  const etat = { aval: 0, amont: 0, ir: 0.9, isd: 6, tsd: 0.1, ii: 15, icc: 3.486, i: 1500 };
  const r = repereLog({ x: 86, y: 24, l: 784, h: 380, iMin: 10, iMax: 20000, tMin: 0.001, tMax: 10000 });

  const svg = svgEl("svg", {
    viewBox: "0 0 900 470",
    role: "img",
    "aria-label": "Superposition des bandes temps-courant de la protection amont et de la protection aval, avec le courant de court-circuit maximal et le courant de défaut choisi",
  });
  const decor = svgEl("g");
  decor.innerHTML =
    '<defs><pattern id="e-se-hachures" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="currentColor" stroke-width="1.4"/></pattern></defs>' +
    grilleLog(r);
  const dynamique = svgEl("g", { "clip-path": "url(#" + r.id + ")" });
  const pertes = svgEl("g", { opacity: "0.3" });
  const amontFond = svgEl("g", { opacity: "0.16" });
  const amontRemp = svgEl("path", { fill: "var(--serie-1)", stroke: "none" });
  amontFond.appendChild(amontRemp);
  const avalFond = svgEl("g", { opacity: "0.3" });
  const avalRemp = svgEl("path", { fill: "var(--serie-4)", stroke: "none" });
  avalFond.appendChild(avalRemp);
  const amontBas = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2" });
  const amontHaut = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.8" });
  const avalBas = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2", "stroke-dasharray": "6 4" });
  const avalHaut = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-dasharray": "6 4" });
  const ligneCc = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-dasharray": "14 6" });
  const guide = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2", "stroke-dasharray": "2 3" });
  const repAval = svgEl("circle", { r: 6, fill: "none", stroke: "currentColor", "stroke-width": "2.4" });
  const repAmont = svgEl("rect", { width: 12, height: 12, fill: "none", stroke: "currentColor", "stroke-width": "2.4" });
  dynamique.append(pertes, amontFond, avalFond, amontBas, amontHaut, avalBas, avalHaut, ligneCc, guide, repAval, repAmont);
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, dynamique, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function appareils() {
    const aval = AVALS[etat.aval];
    const amont =
      etat.amont === 0
        ? {
            nom: "Q1 électronique 160 A",
            court: "Q1",
            dev: electronique({ ir: 160 * etat.ir, isd: etat.isd * 160 * etat.ir, tsd: etat.tsd, ii: etat.ii >= 16 ? null : etat.ii * 160 }),
          }
        : { nom: "fusible gG 160 A", court: "gG 160 A", dev: fusible(160) };
    return { aval: { ...aval, dev: aval.dev() }, amont };
  }

  const valeurs = api.sim.valeurs("#e-selectivite-valeurs", [
    { id: "app", libelle: "Appareils comparés", format: (v) => v },
    { id: "i", libelle: "Courant de défaut choisi", format: (v) => v },
    { id: "aval", libelle: "Aval : coupure au plus tard", format: (v) => v },
    { id: "amont", libelle: "Amont : non-déclenchement au moins jusqu'à", format: (v) => v },
    { id: "verdict", libelle: "Verdict à ce courant", format: (v) => v },
    { id: "limite", libelle: "Sélectivité jusqu'au courant maximal", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendrePoint() {
    const { aval, amont } = appareils();
    const a = aval.dev.bande(etat.i);
    const b = amont.dev.bande(etat.i);
    const x = r.lx(etat.i);
    guide.setAttribute("d", "M" + x.toFixed(1) + " " + r.y + "V" + (r.y + r.h));
    const visible = (t) => Number.isFinite(t) && t <= r.tMax;
    repAval.setAttribute("cx", x.toFixed(1));
    repAval.setAttribute("cy", r.ly(r.borneT(visible(a.tMax) ? a.tMax : r.tMax)).toFixed(1));
    repAval.setAttribute("visibility", visible(a.tMax) ? "visible" : "hidden");
    repAmont.setAttribute("x", (x - 6).toFixed(1));
    repAmont.setAttribute("y", (r.ly(r.borneT(visible(b.tMin) ? b.tMin : r.tMax)) - 6).toFixed(1));
    repAmont.setAttribute("visibility", visible(b.tMin) ? "visible" : "hidden");
    if (valeurs) {
      const perdu = Number.isFinite(b.tMin) && !(a.tMax < b.tMin);
      let verdict;
      if (!Number.isFinite(a.tMax) && !Number.isFinite(b.tMin)) verdict = "aucune des deux protections n'agit à ce courant";
      else if (perdu) verdict = "non sélectif : l'amont peut s'ouvrir avant ou avec l'aval";
      else verdict = "sélectif : seul l'aval s'ouvre";
      valeurs.maj({
        i: courant(api, etat.i) + (etat.i > etat.icc * 1000 ? ", au-delà du courant maximal : cas impossible" : ""),
        aval: duree(api, a.tMax),
        amont: duree(api, b.tMin),
        verdict,
      });
    }
  }

  function rendre() {
    const { aval, amont } = appareils();
    const ca = cheminsBande(r, amont.dev);
    const cv = cheminsBande(r, aval.dev);
    amontRemp.setAttribute("d", ca.remplissage);
    amontBas.setAttribute("d", ca.bas);
    amontHaut.setAttribute("d", ca.haut);
    avalRemp.setAttribute("d", cv.remplissage);
    avalBas.setAttribute("d", cv.bas);
    avalHaut.setAttribute("d", cv.haut);
    const xCc = r.lx(etat.icc * 1000);
    ligneCc.setAttribute("d", "M" + xCc.toFixed(1) + " " + r.y + "V" + (r.y + r.h));
    const sel = limiteSelectivite(aval.dev, amont.dev, 10, etat.icc * 1000);
    pertes.innerHTML = sel.pertes
      .map(([i0, i1]) => '<rect x="' + r.lx(i0).toFixed(1) + '" y="' + r.y + '" width="' + Math.max(2, r.lx(i1) - r.lx(i0)).toFixed(1) + '" height="' + r.h + '" fill="url(#e-se-hachures)" stroke="none"/>')
      .join("");
    const pa = positionEtiquette(r, amont.dev, 2000);
    const pv = positionEtiquette(r, aval.dev, 300);
    etiquettes.innerHTML =
      texte(pa.x, pa.y, "amont : " + amont.court, ' font-weight="700"') +
      texte(pv.x, pv.y, "aval : " + aval.court, ' font-weight="700"') +
      texte(Math.min(xCc + 5, r.x + r.l - 80), r.y + 16, "Icc max") +
      (sel.pertes.length ? texte(Math.min(r.lx(sel.pertes[0][0]) + 4, r.x + r.l - 150), r.y + r.h - 10, "sélectivité perdue") : "");
    if (valeurs) {
      valeurs.maj({
        app: "amont " + amont.nom + (etat.amont === 1 ? " (réglages de Q1 sans effet)" : "") + ", aval " + aval.nom,
        limite: sel.limite === null
          ? "totale jusqu'à " + courant(api, etat.icc * 1000)
          : "partielle : perdue à partir de " + courant(api, sel.limite) + ", pour " + courant(api, etat.icc * 1000) + " présumés",
      });
    }
    rendrePoint();
  }

  const poignee = api.sim.poignee(svg, {
    type: "segment",
    de: { x: r.lx(10), y: r.y + r.h },
    a: { x: r.lx(20000), y: r.y + r.h },
    min: 1,
    max: Math.log10(20000),
    pas: 0.01,
    valeur: Math.log10(etat.i),
    libelle: "Courant de défaut étudié",
    diffuserAuDepart: false,
    format: (m) => "I = " + courant(api, Math.pow(10, m.valeur)),
    rappel(m) {
      etat.i = Math.pow(10, m.valeur);
      rendrePoint();
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-selectivite-curseurs",
    [
      { id: "aval", libelle: "Protection aval", min: 0, max: AVALS.length - 1, pas: 1, valeur: etat.aval, format: (v) => AVALS[Math.round(v)].court },
      { id: "amont", libelle: "Protection amont", min: 0, max: 1, pas: 1, valeur: etat.amont, format: (v) => (Math.round(v) === 0 ? "Q1 électronique" : "fusible gG 160 A") },
      { id: "ir", libelle: "Q1 : réglage Ir / In, In = 160 A", min: 0.4, max: 1, pas: 0.01, valeur: etat.ir, chiffres: 2 },
      { id: "isd", libelle: "Q1 : court retard Isd, multiple de Ir", min: 1.5, max: 10, pas: 0.5, valeur: etat.isd, chiffres: 1 },
      { id: "tsd", libelle: "Q1 : temporisation tsd", min: 0.05, max: 0.4, pas: 0.05, valeur: etat.tsd, unite: "s", chiffres: 2 },
      { id: "ii", libelle: "Q1 : instantané Ii, multiple de In", min: 2, max: 16, pas: 1, valeur: etat.ii, format: (v) => (Math.round(v) >= 16 ? "désactivé" : Math.round(v) + " In") },
      { id: "icc", libelle: "Courant de court-circuit maximal", min: 1, max: 15, pas: 0.01, valeur: etat.icc, unite: "kA", chiffres: 2 },
    ],
    (v) => {
      etat.aval = Math.round(v.aval);
      etat.amont = Math.round(v.amont);
      etat.ir = v.ir;
      etat.isd = v.isd;
      etat.tsd = v.tsd;
      etat.ii = Math.round(v.ii);
      etat.icc = v.icc;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.4 }));
}

/* --------------------------------------------------------------------------
   K. Exercices
   -------------------------------------------------------------------------- */

/** Cascade de l'atelier à diagnostiquer. */
function dessinDiagnostic() {
  let d = "<defs>" + marqueur("k-di-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  d += '<path d="M30 30H750" stroke-width="5"/>';
  d += '<path d="M120 30V60"/><path d="M120 60L136 84" stroke-width="2.2"/><path d="M114 66 126 78M126 66 114 78" stroke-width="1.2"/>';
  d += '<path d="M120 84V130"/><ellipse cx="120" cy="110" rx="16" ry="8"/>';
  d += '<path d="M120 130V150H660"/>';
  d += '<path d="M260 150V176M460 150V176M640 150V176"/>';
  d += '<path d="M260 176L276 200M460 176L476 200M640 176L656 200" stroke-width="2.2"/>';
  d += '<ellipse cx="260" cy="214" rx="12" ry="6"/><ellipse cx="460" cy="214" rx="12" ry="6"/><ellipse cx="640" cy="214" rx="12" ry="6"/>';
  d += '<path d="M260 200V250M460 200V250M640 200V250"/>';
  d += '<rect x="436" y="250" width="48" height="30" rx="4" stroke-width="2"/>';
  d += '<path d="M484 270H530V300" stroke-dasharray="5 3"/><path d="M518 300H542M522 306H538" stroke-width="1.8"/>';
  d += '<path d="M500 262 512 250" marker-end="url(#k-di-fl)" stroke-width="1.6"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(30, 22, "tableau général");
  d += texte(144, 70, "Q6 20 A C : non déclenché");
  d += texte(144, 114, "bloc 300 mA remplacé : déclenché");
  d += texte(196, 240, "prises 30 mA");
  d += texte(380, 240, "30 mA : déclenché");
  d += texte(600, 240, "éclairage 30 mA");
  d += texte(410, 300, "perceuse");
  d += texte(548, 300, "défaut vers le PE");
  d += "</g>";
  return d;
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-courbe-c",
      titre: "Seuil instantané garanti d'un disjoncteur courbe C",
      niveau: "fondamental",
      enonce:
        "<p>Un circuit terminal est protégé par un disjoncteur de $16\\ \\mathrm{A}$, courbe C. Quel est le plus petit courant de défaut, en ampères, qui garantit un déclenchement instantané ? Un défaut de $120\\ \\mathrm{A}$ est-il coupé instantanément à coup sûr ?</p>",
      valeur: 160,
      unite: "A",
      tolerance: 0.001,
      chiffres: 4,
      libelleChamp: "Courant minimal",
      etapes: [
        { texte: "Courbe C : seuil magnétique compris entre $5\\,I_n$ et $10\\,I_n$, soit $80$ à $160\\ \\mathrm{A}$." },
        { texte: "Le déclenchement instantané n'est garanti qu'à partir de la borne haute : $10 \\times 16 = 160\\ \\mathrm{A}$." },
        { texte: "À $120\\ \\mathrm{A}$, dans la bande, l'appareil peut agir instantanément ou seulement par son thermique, en quelques secondes.", note: "Pour la protection des personnes, on compare toujours le courant de défaut minimal à la borne haute." },
      ],
      visuelCorrection: correctionEtapes(["courbe C : Im entre 5 In et 10 In", "5 × 16 = 80 A ; 10 × 16 = 160 A", "instantané garanti dès 160 A", "120 A : dans la bande, coupure non garantie en 20 ms"], "Borne haute du magnétique."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-fusion",
      titre: "Temps de fusion adiabatique d'un fusible",
      niveau: "fondamental",
      enonce:
        "<p>Un fusible a une énergie de préarc $I^2 t_p = 2000\\ \\mathrm{A^2\\,s}$. Un courant de défaut de valeur efficace constante $1{,}2\\ \\mathrm{kA}$ le traverse. Dans l'hypothèse adiabatique, au bout de combien de millisecondes fond-il ?</p>",
      valeur: (2000 / (1200 * 1200)) * 1000,
      unite: "ms",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Temps de fusion",
      etapes: [
        { texte: "Adiabatique : $I^2 t_f = I^2 t_p$, d'où $t_f = I^2 t_p/I^2$." },
        { texte: "$t_f = 2000/1200^2 = 2000/1{,}44 \\times 10^6 = 1{,}39 \\times 10^{-3}\\ \\mathrm{s}$." },
        { texte: "Soit $1{,}39\\ \\mathrm{ms}$, bien avant la crête de $5\\ \\mathrm{ms}$ : ce fusible limitera le courant.", note: "Un courant deux fois plus fort ferait fondre l'élément quatre fois plus vite." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Énergie reçue par l'élément",
          xTitre: "temps",
          xUnite: "ms",
          yTitre: "I²t",
          yUnite: "A²s",
          xMin: 0,
          xMax: 2,
          yMin: 0,
          yMax: 2900,
          series: [{ id: "e", nom: "énergie reçue, 1,2 kA constant", couleur: "serie-1", fonction: (tms) => 1200 * 1200 * (tms / 1000) }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([7, 5]);
            c.beginPath();
            const py = rr.versY(2000);
            c.moveTo(rr.boite.x, py);
            c.lineTo(rr.boite.x + rr.boite.l, py);
            const px = rr.versX(1.389);
            c.moveTo(px, rr.boite.y);
            c.lineTo(px, rr.boite.y + rr.boite.h);
            c.stroke();
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-thermique",
      titre: "Temps de déclenchement thermique à froid",
      niveau: "intermédiaire",
      enonce:
        "<p>Le disjoncteur moteur du compresseur, réglé à $I_r = 34\\ \\mathrm{A}$, est parcouru à froid par $68\\ \\mathrm{A}$. Avec le modèle $t = \\tau\\ln[x^2/(x^2 - \\alpha^2)]$, $\\alpha = 1{,}15$ et $\\tau = 270{,}9\\ \\mathrm{s}$, quel est le temps médian de déclenchement, en secondes ?</p>",
      valeur: tThermique(2, TAU),
      unite: "s",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Temps médian",
      etapes: [
        { texte: "$x = 68/34 = 2$, $x^2 = 4$, $\\alpha^2 = 1{,}3225$." },
        { texte: "$t = 270{,}9 \\times \\ln[4/(4 - 1{,}3225)] = 270{,}9 \\times \\ln 1{,}4939 = 270{,}9 \\times 0{,}4014$." },
        { texte: "$t = 108{,}7\\ \\mathrm{s}$ ; la bande va de $62{,}1$ à $155{,}3\\ \\mathrm{s}$.", note: "L'approximation $\\tau\\alpha^2/x^2 = 89{,}6\\ \\mathrm{s}$ sous-estime ici, car $x = 2$ n'est pas grand devant $\\alpha$." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "État thermique normalisé sous 2 Ir, à froid",
          xTitre: "temps",
          xUnite: "s",
          yTitre: "ϑ",
          yUnite: "",
          xMin: 0,
          xMax: 200,
          yMin: 0,
          yMax: 2.4,
          series: [{ id: "th", nom: "ϑ(t) = 4 (1 - exp(-t/τ))", couleur: "serie-1", fonction: (t) => 4 * (1 - Math.exp(-t / TAU)) }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([7, 5]);
            c.beginPath();
            const py = rr.versY(A2);
            c.moveTo(rr.boite.x, py);
            c.lineTo(rr.boite.x + rr.boite.l, py);
            const px = rr.versX(tThermique(2, TAU));
            c.moveTo(px, rr.boite.y);
            c.lineTo(px, rr.boite.y + rr.boite.h);
            c.stroke();
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-amperemetrique",
      titre: "Réglage magnétique amont pour la sélectivité ampèremétrique",
      niveau: "intermédiaire",
      enonce:
        "<p>Un départ est protégé par un disjoncteur de $32\\ \\mathrm{A}$, courbe C. En amont, un disjoncteur à seuil magnétique réglable, de tolérance $\\pm 20\\ \\%$, doit ne jamais agir instantanément tant que l'aval n'a pas atteint son seuil garanti. Quel réglage minimal de $I_m$ amont, en ampères, faut-il ?</p>",
      valeur: 400,
      unite: "A",
      tolerance: 0.001,
      chiffres: 4,
      libelleChamp: "Réglage minimal",
      etapes: [
        { texte: "Borne haute du magnétique aval : $10 \\times 32 = 320\\ \\mathrm{A}$." },
        { texte: "Borne basse de l'amont : $0{,}8\\,I_m$. Condition : $0{,}8\\,I_m \\gt 320\\ \\mathrm{A}$." },
        { texte: "$I_m \\gt 320/0{,}8 = 400\\ \\mathrm{A}$.", note: "Au-delà de $0{,}8\\,I_m$, les deux appareils peuvent couper ensemble : c'est la limite de cette sélectivité, sauf temporisation de l'amont." },
      ],
      visuelCorrection: correctionEtapes(["aval C 32 A : instantané garanti dès 10 × 32 = 320 A", "amont : borne basse 0,8 Im", "0,8 Im > 320 A ⇒ Im > 400 A", "limite de sélectivité : 0,8 Im, sans temporisation"], "Seuils en cascade."),
    })
  );

  const x2 = Math.pow(100.8 / 34, 2);
  const theta0 = Math.pow(30.3 / 34, 2);
  const tauBas = TAU * BANDE_TH[0];
  const thetaMax = x2 - (x2 - A2) * Math.exp(15 / tauBas);
  const arretMin = TAU * Math.log(theta0 / thetaMax);

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-redemarrage",
      titre: "Arrêt minimal avant redémarrage du compresseur",
      niveau: "avancé",
      enonce:
        "<p>Le compresseur a longtemps tourné à $30{,}3\\ \\mathrm{A}$ ($I_r = 34\\ \\mathrm{A}$), puis s'arrête. Pendant l'arrêt, le bilame refroidit avec la même constante $\\tau = 270{,}9\\ \\mathrm{s}$. Le démarrage suivant impose $100{,}8\\ \\mathrm{A}$ pendant $10\\ \\mathrm{s}$. On exige que la borne basse du temps de déclenchement, calculée avec $\\tau \\times 4/7$, atteigne au moins $15\\ \\mathrm{s}$, soit une marge de $1{,}5$. Quelle durée d'arrêt minimale, en secondes, l'automate doit-il imposer ?</p>",
      valeur: arretMin,
      unite: "s",
      tolerance: 0.02,
      chiffres: 4,
      libelleChamp: "Durée d'arrêt minimale",
      etapes: [
        { texte: "Données : $x^2 = (100{,}8/34)^2 = 8{,}790$, $\\alpha^2 = 1{,}3225$, $\\vartheta_0 = (30{,}3/34)^2 = 0{,}794$, $\\tau_b = 270{,}9 \\times 4/7 = 154{,}8\\ \\mathrm{s}$." },
        { texte: "Condition : $\\tau_b\\ln[(x^2 - \\vartheta)/(x^2 - \\alpha^2)] \\geq 15$, soit $\\vartheta \\leq x^2 - (x^2 - \\alpha^2)\\,e^{15/154{,}8} = 8{,}790 - 7{,}468 \\times 1{,}1018 = 0{,}563$." },
        { texte: "Refroidissement : $\\vartheta(T) = 0{,}794\\,e^{-T/\\tau} \\leq 0{,}563$, d'où $T \\geq 270{,}9 \\times \\ln(0{,}794/0{,}563)$." },
        { texte: "$T \\geq 270{,}9 \\times 0{,}345 = 93{,}4\\ \\mathrm{s}$ : on programme un arrêt minimal de deux minutes.", note: "Hypothèse forte : le bilame refroidit comme il chauffe, alors que le moteur, lui, refroidit plus lentement ; pour le moteur, la limite du nombre de démarrages par heure du constructeur reste à respecter." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Borne basse du temps de déclenchement selon la durée d'arrêt",
          xTitre: "durée d'arrêt",
          xUnite: "s",
          yTitre: "borne basse",
          yUnite: "s",
          xMin: 0,
          xMax: 600,
          yMin: 0,
          yMax: 30,
          series: [{ id: "t", nom: "borne basse à 100,8 A", couleur: "serie-1", fonction: (T) => tThermique(100.8 / 34, tauBas, theta0 * Math.exp(-T / TAU)) }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([7, 5]);
            c.beginPath();
            const py = rr.versY(15);
            c.moveTo(rr.boite.x, py);
            c.lineTo(rr.boite.x + rr.boite.l, py);
            const px = rr.versX(arretMin);
            c.moveTo(px, rr.boite.y);
            c.lineTo(px, rr.boite.y + rr.boite.h);
            c.stroke();
            c.setLineDash([1, 3]);
            c.beginPath();
            const p10 = rr.versY(10);
            c.moveTo(rr.boite.x, p10);
            c.lineTo(rr.boite.x + rr.boite.l, p10);
            c.stroke();
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "k6-diagnostic",
      titre: "Tout l'atelier s'éteint pour un défaut sur une machine",
      niveau: "diagnostic",
      consigne: "Cliquez sur l'élément responsable de la perte de sélectivité.",
      enonce:
        "<p>Depuis une intervention de maintenance sur le départ de l'atelier, chaque défaut d'isolement d'une machine coupe tout l'atelier, éclairage compris. Lors du dernier défaut, sur la perceuse, on relève : le différentiel $30\\ \\mathrm{mA}$ de la perceuse a déclenché, le bloc différentiel $300\\ \\mathrm{mA}$ de $Q_6$, remplacé lors de l'intervention par un modèle sans temporisation, a déclenché, et le disjoncteur $Q_6$ n'a pas déclenché. Quel élément explique que tout l'atelier soit coupé ?</p>",
      viewBox: "0 0 760 320",
      dessin: dessinDiagnostic(),
      zones: [
        { x: 104, y: 56, largeur: 40, hauteur: 34, etiquette: "disjoncteur Q6" },
        { x: 100, y: 96, largeur: 44, hauteur: 30, etiquette: "bloc différentiel 300 mA de Q6", juste: true },
        { x: 444, y: 200, largeur: 34, hauteur: 30, etiquette: "différentiel 30 mA de la perceuse" },
        { x: 430, y: 248, largeur: 60, hauteur: 36, etiquette: "perceuse" },
      ],
      etapes: [
        { texte: "Le défaut d'isolement de la perceuse est réel : son $30\\ \\mathrm{mA}$ a eu raison de déclencher." },
        { texte: "Pour un défaut franc, le courant différentiel dépasse $5\\,I_{\\Delta n}$ des deux appareils : un $300\\ \\mathrm{mA}$ de type général coupe en $40\\ \\mathrm{ms}$ au plus, comme le $30\\ \\mathrm{mA}$." },
        { texte: "La sélectivité différentielle exige un amont temporisé, de type S, dont le temps minimal de non-déclenchement, au moins $50\\ \\mathrm{ms}$, dépasse le temps maximal de l'aval." },
        { texte: "Remède : remettre un bloc $300\\ \\mathrm{mA}$ de type S, et documenter le type exigé sur le schéma pour la prochaine maintenance.", note: "Le rapport des sensibilités, $300/2 = 150 \\gt 30\\ \\mathrm{mA}$, était bon : c'est la temporisation qui manquait." },
      ],
      visuelCorrection: correctionEtapes(
        ["aval : 30 mA type général, coupe en ≤ 40 ms au-delà de 5 IΔn", "amont remplacé : 300 mA type général, ≤ 40 ms aussi", "les deux s'ouvrent : pas de sélectivité", "type S : non-déclenchement ≥ 50 ms > 40 ms : sélectif"],
        "Sélectivité différentielle : sensibilité et temporisation."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-conceptuel",
      titre: "Une personne isolée du sol entre phase et neutre",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi un différentiel de $30\\ \\mathrm{mA}$ ne protège pas une personne parfaitement isolée du sol qui toucherait à la fois la phase et le neutre en aval de lui.</p>",
      motsCles: [
        ["somme", "bilan", "residuel", "difference"],
        ["revient", "retour", "neutre", "ressort"],
        ["terre", "sol", "fuite", "pe"],
        ["charge", "comme une charge", "recepteur", "normal"],
      ],
      minimum: 3,
      exemple: "Deux ou trois phrases : ce que mesure le tore, et par où passe le courant dans ce cas.",
      etapes: [
        { texte: "Le tore mesure la somme des courants de phase et de neutre, c'est-à-dire le courant qui quitte le circuit par un autre chemin." },
        { texte: "Ici, le courant entre par la phase, traverse le corps et revient entièrement par le neutre : la personne est vue comme une charge ordinaire, la somme reste nulle." },
        { texte: "Seule une fuite vers la terre ou le PE crée un résidu ; contre ce contact, seules l'isolation, l'éloignement et la coupure manuelle protègent.", note: "Le même raisonnement explique qu'un différentiel ne détecte pas un court-circuit entre phase et neutre." },
      ],
      visuelCorrection: correctionEtapes(
        ["tore : iΔ = iL + iN", "personne entre L et N, isolée du sol : tout le courant revient par N", "iΔ = 0 : aucun déclenchement", "seule une fuite vers la terre crée iΔ"],
        "Ce que voit un différentiel."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz
   -------------------------------------------------------------------------- */

/** Bande simplifiée et trois points pour la question d'interprétation. */
function dessinQuizBande() {
  let d = TRAITS + ' stroke-width="1.6">';
  d += '<path d="M60 20V260H640"/>';
  d += '<path d="M150 20C170 120 240 170 330 190V250H600" stroke-width="1.2"/>';
  d += '<path d="M210 20C240 120 320 160 420 175V235H600" stroke-width="2.6"/>';
  d += '<rect x="96" y="196" width="14" height="14"/>';
  d += '<rect x="282" y="132" width="14" height="14"/>';
  d += '<rect x="470" y="70" width="14" height="14"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(66, 16, "t (log)") + texte(560, 278, "I (log)");
  d += texte(88, 230, "A") + texte(276, 126, "B") + texte(490, 66, "C");
  d += texte(330, 210, "non-déclenchement");
  d += texte(430, 168, "déclenchement");
  d += "</g>";
  return d;
}

const VISUELS_QUIZ = [
  etapes(["démarrage : courant à tolérer", "il doit rester sous la borne basse", "à chaud, la borne basse descend"], "Borne de non-déclenchement."),
  etapes(["tore : somme iL + iN", "court-circuit L-N : tout revient par N", "somme nulle : rien à détecter"], "Limite du différentiel."),
  etapes(["courbe D : 10 à 20 In", "20 × 20 A = 400 A", "instantané garanti dès 400 A"], "Borne haute du magnétique."),
  etapes(["fusion adiabatique avant la crête", "arc dans le sable : tension d'arc élevée", "le courant est forcé vers zéro : Ic < crête présumée"], "Limitation."),
  etapes(["limitation si fusion avant T/4 = 5 ms", "Icc² × 0,005 > I²tp", "Icc > √(7938 / 0,005) = 1260 A"], "Seuil de limitation."),
  etapes(["court retard temporisé : l'aval coupe d'abord", "Ii relevé ou désactivé : limite repoussée", "aval limiteur : énergie réduite", "Isd sous le magnétique aval : effet inverse"], "Leviers de sélectivité."),
  etapes(["A : sous la bande, jamais de déclenchement", "B : dans la bande, déclenchement possible", "C : au-dessus, déclenchement assuré"], "Lecture d'une bande."),
  etapes(["x = 6, x² = 36", "t = 270,9 × ln(36 / 34,6775)", "= 270,9 × 0,03743 = 10,1 s"], "Thermique à 6 Ir."),
  etapes(["gG / gG : rapport de calibres ≥ 1,6", "énergie totale aval < préarc amont", "modèle : rapport² > 2, soit > 1,41"], "Sélectivité des fusibles."),
  etapes(["déclenchement possible dès IΔn / 2 = 15 mA", "règle : fuite permanente ≤ IΔn / 3", "= 10 mA pour un 30 mA"], "Fuites permanentes."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Sur la bande temps-courant d'un disjoncteur, quelle limite sert à vérifier qu'un démarrage de moteur ne provoque pas de déclenchement ?</p>",
        options: ["La caractéristique de non-déclenchement, borne basse", "La caractéristique de déclenchement, borne haute", "La courbe médiane", "L'asymptote du thermique"],
        bonnes: [0],
        explication: "Le démarrage doit passer même pour l'appareil le plus rapide de la bande, et de préférence à chaud.",
        resume: "Borne basse",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Un différentiel de $30\\ \\mathrm{mA}$ coupe un court-circuit franc entre phase et neutre.</p>",
        reponse: false,
        explication: "Tout le courant de court-circuit revient par le neutre à travers le tore : la somme reste nulle. C'est au disjoncteur ou au fusible de couper.",
        resume: "Différentiel et court-circuit",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Disjoncteur de $20\\ \\mathrm{A}$, courbe D. Plus petit courant garantissant le déclenchement instantané, en ampères ?</p>",
        valeur: 400,
        unite: "A",
        tolerance: 0.01,
        explication: "Courbe D : $10$ à $20\\,I_n$ ; garanti dès $20 \\times 20 = 400\\ \\mathrm{A}$.",
        resume: "Courbe D",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Pourquoi un fusible traversé par un fort courant de court-circuit limite-t-il ce courant ?</p>",
        motsCles: [["fond", "fusion", "avant la crete", "rapide"], ["arc", "sable", "tension d'arc"], ["limite", "zero", "reduit", "crete"]],
        minimum: 2,
        explication: "L'élément fond de façon adiabatique avant la crête, puis l'arc refroidi par le sable développe une tension qui force le courant vers zéro : la crête atteinte reste inférieure à la crête présumée.",
        resume: "Limitation",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Fusible de $I^2 t_p = 7938\\ \\mathrm{A^2\\,s}$ en $50\\ \\mathrm{Hz}$. Courant de court-circuit présumé efficace minimal pour qu'il limite, en ampères ?</p>",
        valeur: Math.sqrt(7938 / 0.005),
        unite: "A",
        tolerance: 0.01,
        explication: "Il faut fondre avant $T/4$ : $I_{cc}^2 \\times 0{,}005 \\gt 7938$, soit $I_{cc} \\gt 1260\\ \\mathrm{A}$.",
        resume: "Seuil de limitation",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Quelles mesures étendent la sélectivité entre une arrivée à déclencheur électronique et un départ ?</p>",
        options: [
          { texte: "Temporiser le court retard de l'arrivée", juste: true },
          { texte: "Relever ou désactiver l'instantané de l'arrivée", juste: true },
          { texte: "Régler le court retard de l'arrivée sous le seuil magnétique du départ" },
          { texte: "Choisir un départ limiteur", juste: true },
        ],
        multiple: true,
        explication: "Temporisation, instantané repoussé et limitation de l'aval étendent la sélectivité ; un court retard amont plus bas que le magnétique aval la détruit.",
        resume: "Leviers de sélectivité",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Sur cette bande temps-courant simplifiée, quel point correspond à un couple courant et durée qui provoque à coup sûr le déclenchement ?</p>",
        consigne: "Cliquez sur le point.",
        viewBox: "0 0 660 290",
        dessin: dessinQuizBande(),
        zones: [
          { x: 80, y: 180, largeur: 46, hauteur: 46, etiquette: "point A" },
          { x: 266, y: 116, largeur: 46, hauteur: 46, etiquette: "point B" },
          { x: 454, y: 54, largeur: 46, hauteur: 46, etiquette: "point C", juste: true },
        ],
        explication: "C est au-dessus et à droite de la caractéristique de déclenchement ; B est dans la bande, A sous la caractéristique de non-déclenchement.",
        resume: "Lecture d'une bande",
      },
      {
        type: "calcul",
        enonce: repere(7) + "<p>Modèle thermique à froid, $\\alpha = 1{,}15$, $\\tau = 270{,}9\\ \\mathrm{s}$, courant égal à $6\\,I_r$. Temps médian de déclenchement, en secondes ?</p>",
        valeur: tThermique(6, TAU),
        unite: "s",
        tolerance: 0.02,
        explication: "$t = 270{,}9 \\times \\ln[36/(36 - 1{,}3225)] = 270{,}9 \\times 0{,}03743 = 10{,}1\\ \\mathrm{s}$.",
        resume: "Thermique à 6 Ir",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>Entre deux fusibles gG en série, un rapport de calibres d'au moins $1{,}6$ est la règle usuelle de sélectivité.</p>",
        reponse: true,
        explication: "L'énergie totale du fusible aval doit rester sous l'énergie de préarc de l'amont ; le rapport $1{,}6$ y pourvoit avec une marge.",
        resume: "Fusibles en série",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Règle de conception du tiers : fuite permanente maximale conseillée sur un circuit protégé par un différentiel de $30\\ \\mathrm{mA}$, en milliampères ?</p>",
        valeur: 10,
        unite: "mA",
        tolerance: 0.01,
        explication: "Le différentiel peut agir dès $I_{\\Delta n}/2 = 15\\ \\mathrm{mA}$ ; la règle du tiers garde une marge : $10\\ \\mathrm{mA}$.",
        resume: "Fuite permanente",
      },
    ],
    { titre: "Quiz de fin de séance : dix questions" }
  );
  if (quiz) ressources.push(quiz);
  brancherVisuelsQuiz(racine, api, "#l-quiz-bloc", VISUELS_QUIZ);
}

/* --------------------------------------------------------------------------
   M. Cartes
   -------------------------------------------------------------------------- */

function construireCartesMemo(racine, api) {
  if (!racine.querySelector("#m-cartes")) return;
  const cartes = api.cartes(
    "#m-cartes",
    [
      { categorie: "Principes", question: "Quel effet physique exploite chaque protection ?", reponse: "Fusible et thermique : effet Joule ; magnétique : force sur un noyau, en $I^2$ ; différentiel : loi des nœuds, somme des courants dans un tore." },
      { categorie: "Courbes", question: "Que représente la bande d'une courbe temps-courant ?", reponse: "Entre la caractéristique de non-déclenchement et celle de déclenchement, l'appareil peut agir ou non ; sous la première jamais, au-dessus de la seconde toujours." },
      { categorie: "Thermique", question: "Temps de déclenchement thermique du modèle de premier ordre ?", reponse: "$t = \\tau\\ln[(x^2 - \\vartheta_0)/(x^2 - \\alpha^2)]$, $x = I/I_r$ ; $I^2 t$ constant à fort courant ; plus court à chaud." },
      { categorie: "Magnétique", question: "Seuils des courbes B, C, D et d'un disjoncteur moteur ?", reponse: "B : $3$ à $5\\,I_n$ ; C : $5$ à $10\\,I_n$ ; D : $10$ à $20\\,I_n$ ; moteur : environ $13\\,I_n$." },
      { categorie: "Électronique", question: "Quels sont les réglages d'un déclencheur électronique ?", reponse: "Long retard $I_r$, court retard $I_{sd}$ temporisé de $t_{sd}$, instantané $I_i$, parfois protection terre." },
      { categorie: "Fusible", question: "Quand un fusible fond-il en court-circuit ?", reponse: "Quand $\\int i^2\\,\\mathrm{d}t$ atteint $I^2 t_p$ ; à courant constant $t_f = I^2 t_p/I^2$. Il limite s'il fond avant la crête : $I_{cc} \\gt \\sqrt{I^2 t_p/(T/4)}$." },
      { categorie: "Coupure", question: "À quoi compare-t-on le pouvoir de coupure ?", reponse: "Au courant de court-circuit maximal au point d'installation, à l'origine du départ, évolutions prévues de la source comprises." },
      { categorie: "Différentiel", question: "Seuils et types d'un différentiel ?", reponse: "Non-déclenchement sous $I_{\\Delta n}/2$, déclenchement à $I_{\\Delta n}$ ; type AC, A, F ou B selon la forme des fuites ; S pour la sélectivité." },
      { categorie: "Sélectivité", question: "Condition de sélectivité entre deux protections ?", reponse: "$t_{max,aval}(I) \\lt t_{min,amont}(I)$ jusqu'au court-circuit maximal ; sinon, donner la limite de sélectivité." },
      { categorie: "Sélectivité", question: "Trois moyens d'obtenir la sélectivité ?", reponse: "Seuils décalés, ampèremétrique ; temporisation amont, chronométrique ; rapport de calibres ou limitation, énergétique ; et pour les différentiels, sensibilité double et type S." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["t = I²tp / I²", "= 512 / 800²", "= 0,8 ms"], "Fusion adiabatique."),
  etapes(["à chaud : ϑ0 > 0", "t = τ ln((x² - ϑ0) / (x² - α²)) diminue", "le démarrage à chaud est le cas critique"], "État thermique."),
  etapes(["pont triphasé : fuite continue lisse", "tore AC ou A : saturé, aveugle", "type B obligatoire"], "Type de différentiel."),
  etapes(["gG : I2 = 1,6 In ≤ 1,45 Iz", "In ≤ 1,45 / 1,6 × 52,6", "= 47,7 A"], "Fusible et câble."),
  etapes(["S ≥ √(I²t) / k", "= √15 000 / 143 = 122,5 / 143", "= 0,86 mm²"], "Énergie limitée et section."),
  etapes(["TC : continu non transmis", "shunt : non isolé", "effet Hall : isolé, continu et alternatif"], "Capteur de courant."),
  etapes(["I²t total du fusible aR", "< I²t admissible de la diode", "en une demi-période"], "Protection d'une diode."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Un fusible de $I^2 t_p = 512\\ \\mathrm{A^2\\,s}$ est traversé par un courant constant de $800\\ \\mathrm{A}$. Temps de fusion adiabatique, en millisecondes ?</p>",
        valeur: (512 / (800 * 800)) * 1000,
        unite: "ms",
        tolerance: 0.01,
        explication: "$t_f = 512/800^2 = 0{,}8 \\times 10^{-3}\\ \\mathrm{s}$.",
        resume: "Fusion adiabatique",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. À chaud, après un fonctionnement prolongé, la partie thermique de la courbe d'un disjoncteur descend : les temps de déclenchement raccourcissent.</p>",
        reponse: true,
        explication: "Le bilame part de $\\vartheta_0 \\gt 0$ : il lui reste moins de chemin jusqu'au seuil $\\alpha^2$.",
        resume: "État thermique",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Quel type de différentiel convient à un variateur triphasé à pont de diodes, dont les fuites peuvent être continues et lisses ?</p>",
        options: ["AC", "A", "F", "B"],
        bonnes: [3],
        explication: "Une fuite continue lisse sature le tore d'un type AC, A ou F ; seul le type B la détecte.",
        resume: "Type B",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Un câble a un courant admissible corrigé $I_z = 52{,}6\\ \\mathrm{A}$. Calibre maximal d'un fusible gG qui le protège contre les surcharges, $I_2 = 1{,}6\\,I_n \\leq 1{,}45\\,I_z$, en ampères ?</p>",
        valeur: (1.45 / 1.6) * 52.6,
        unite: "A",
        tolerance: 0.02,
        explication: "$I_n \\leq 1{,}45 \\times 52{,}6/1{,}6 = 47{,}7\\ \\mathrm{A}$, soit en pratique un calibre normalisé de $40\\ \\mathrm{A}$.",
        resume: "Fusible gG et câble",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent. Un fusible limiteur laisse passer une énergie totale de $15\\,000\\ \\mathrm{A^2\\,s}$. Section minimale continue d'un câble cuivre PR ($k = 143$), en $\\mathrm{mm^2}$ ?</p>",
        valeur: Math.sqrt(15000) / 143,
        unite: "mm²",
        tolerance: 0.02,
        explication: "$S \\geq \\sqrt{15\\,000}/143 = 122{,}5/143 = 0{,}86\\ \\mathrm{mm^2}$ : la limitation protège même un petit câble.",
        resume: "Contrainte de court-circuit",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Quel capteur mesure un courant continu et alternatif avec isolation galvanique ?</p>",
        options: ["Transformateur de courant", "Shunt", "Capteur à effet Hall", "Bobine de Rogowski"],
        bonnes: [2],
        explication: "Le TC et la bobine de Rogowski ne transmettent pas le continu ; le shunt n'est pas isolé ; l'effet Hall mesure les deux, isolé.",
        resume: "Capteur à effet Hall",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Pour qu'un fusible ultrarapide aR protège une diode de puissance en court-circuit, il faut que :</p>",
        options: [
          "le calibre du fusible soit égal au courant moyen de la diode",
          "l'énergie totale $I^2 t$ du fusible soit inférieure à l'$I^2 t$ admissible de la diode",
          "le fusible fonde en moins d'une heure à $1{,}6\\,I_n$",
          "le fusible soit de type gG",
        ],
        bonnes: [1],
        explication: "La diode supporte une énergie $I^2 t$ limitée sur une demi-période ; le fusible doit couper en laissant passer moins.",
        resume: "Fusible aR",
      },
    ],
    { titre: "Révision espacée : sept questions" }
  );
  if (quiz) ressources.push(quiz);
  brancherVisuelsQuiz(racine, api, "#n-revision-bloc", VISUELS_REVISION);
}

/* --------------------------------------------------------------------------
   P. Auto-évaluation
   -------------------------------------------------------------------------- */

function construireAutoEval(racine, api) {
  if (!racine.querySelector("#p-autoevaluation-grille")) return;
  const auto = api.autoEvaluation("#p-autoevaluation-grille", null, {
    titre: "Où en suis-je sur l'appareillage de protection ?",
  });
  if (auto) ressources.push(auto);
}
