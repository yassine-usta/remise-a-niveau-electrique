/* ==========================================================================
   cours/coordination-et-selectivite/cours.js
   Coordination et sélectivité : bandes temps-courant superposées de l'arrivée
   et des départs du tableau général, escalier chronométrique, limitation d'un
   disjoncteur et énergie vue par l'amont, chronogramme de sélectivité logique,
   filiation, courbes coordonnées d'un départ moteur (types 1 et 2), exercices,
   quiz, cartes, révision espacée et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Modèles de la séance (hypothèses d'étude, non tirées d'un catalogue)
   -------------------------------------------------------------------------- */

/* Thermique du premier ordre : seuil alpha, 7 s médian à 7,2 Ir, bande 4/7 à 10/7. */
const ALPHA = 1.15;
const A2 = ALPHA * ALPHA;
const DEN72 = Math.log((7.2 * 7.2) / (7.2 * 7.2 - A2));
const TAU = 7 / DEN72;
const BANDE_TH = [4 / 7, 10 / 7];
/* Long retard électronique : 8 s à 6 Ir, bande de 0,8 à 1,2. */
const TAU_EL = 8 / Math.log(36 / (36 - A2));
const BANDE_EL = [0.8, 1.2];
/* Magnétique : 5 à 20 ms. */
const T_MAG = [0.005, 0.02];
const OMEGA = 2 * Math.PI * 50;

/* Limitation : seuil de répulsion (A crête), retard mécanique (s), pente d'extinction (A/s). */
const LIM = {
  Q4: { irep: 2000, tm: 0.6e-3, S: 1.5e6 },
  Q2: { irep: 2600, tm: 0.7e-3, S: 1.5e6 },
  Q5: { irep: 700, tm: 0.4e-3, S: 1.5e6 },
};
/* Énergie de non-déclenchement de l'instantané amont : Ii² pendant T_I (20 kA²s à 2400 A). */
const T_I = 20000 / (2400 * 2400);
const ICC_TABLEAU = 3444;
const ICC_FUTUR = 8880;

function tThermique(x, T, theta0 = 0) {
  const x2 = x * x;
  if (x2 <= A2) return Infinity;
  return T * Math.log((x2 - theta0) / (x2 - A2));
}

function thermomagnetique({ ir, imBas, imHaut }) {
  return {
    seuils: [ir * ALPHA, imBas, imHaut],
    bande(i) {
      const x = i / ir;
      let tMin = tThermique(x, TAU * BANDE_TH[0]);
      let tMax = tThermique(x, TAU * BANDE_TH[1]);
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

/** Limitation d'un disjoncteur : instants, crête coupée et énergie traversante. */
function limitation(icc, p) {
  const ip = Math.SQRT2 * icc;
  if (ip <= p.irep) {
    return { limiteur: false, ip, to: 0.01, ic: ip, tc: 0.01, e: icc * icc * 0.01 };
  }
  const t1 = Math.asin(p.irep / ip) / OMEGA;
  const to = Math.min(t1 + p.tm, Math.PI / 2 / OMEGA);
  const ic = ip * Math.sin(OMEGA * to);
  const tf = ic / p.S;
  const e1 = icc * icc * (to - Math.sin(2 * OMEGA * to) / (2 * OMEGA));
  const e2 = (ic * ic * tf) / 3;
  return { limiteur: true, ip, t1, to, ic, tc: to + tf, e: e1 + e2 };
}

/** Courant instantané traversant (A) à l'instant t (s). */
function courantLimite(t, icc, p) {
  const r = limitation(icc, p);
  if (!r.limiteur) return t <= 0.01 ? Math.SQRT2 * icc * Math.sin(OMEGA * t) : 0;
  if (t <= r.to) return Math.SQRT2 * icc * Math.sin(OMEGA * t);
  if (t <= r.tc) return r.ic - p.S * (t - r.to);
  return 0;
}

/** Énergie cumulée (A²s) jusqu'à l'instant t. */
function energieCumulee(t, icc, p) {
  const r = limitation(icc, p);
  const montee = (u) => icc * icc * (u - Math.sin(2 * OMEGA * u) / (2 * OMEGA));
  if (!r.limiteur) return montee(Math.min(t, 0.01));
  if (t <= r.to) return montee(t);
  const e1 = montee(r.to);
  if (t <= r.tc) {
    const reste = r.ic - p.S * (t - r.to);
    return e1 + (Math.pow(r.ic, 3) - Math.pow(reste, 3)) / (3 * p.S);
  }
  return r.e;
}

function energieNd(ii) {
  return ii * ii * T_I;
}

/** Premier courant présumé, au-dessus de 0,9 Ii, où l'énergie traversante atteint l'énergie de non-déclenchement. */
function limiteEnergetique(p, ii, iMax = 30000) {
  const end = energieNd(ii);
  const debut = 0.9 * ii;
  const n = 600;
  let precedent = debut;
  for (let k = 0; k <= n; k += 1) {
    const icc = debut * Math.pow(iMax / debut, k / n);
    if (limitation(icc, p).e >= end) {
      if (k === 0) return debut;
      let lo = precedent;
      let hi = icc;
      for (let j = 0; j < 40; j += 1) {
        const m = (lo + hi) / 2;
        if (limitation(m, p).e < end) lo = m;
        else hi = m;
      }
      return lo;
    }
    precedent = icc;
  }
  return null;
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

function energie(api, e) {
  if (e >= 1e6) return nb(api, e / 1e6, 2) + " MA²s";
  return nb(api, e / 1000, 1) + " kA²s";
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

/** Ajoute une correction visuelle tracée sous le verdict d'une question de quiz. */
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
  const r = { ...cadre, id: "cs-clip-" + compteurRepere };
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

/* Appareils du tableau général. */
const Q1_DEFAUT = { ir: 144, isd: 864, tsd: 0.1, ii: 2400 };
const APP_Q4 = () => thermomagnetique({ ir: 34, imBas: 416, imHaut: 624 });
const APP_Q2 = () => thermomagnetique({ ir: 56, imBas: 504, imHaut: 756 });
const APP_Q5 = () => thermomagnetique({ ir: 10, imBas: 50, imHaut: 100 });

/* --------------------------------------------------------------------------
   Cycle de vie
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];
  compteurRepere = 0;

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construirePrincipal(racine, api);
  construireMinitest(racine, api);
  construireCascade(racine, api);
  construireChrono(racine, api);
  construireEnergie(racine, api);
  construireLogique(racine, api);
  construireCoordination(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(racine.querySelectorAll(".formule-cle, .encadre, #e-types-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"), {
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
    ["#e-escalier-figure svg", 2.0],
    ["#e-logique-figure svg", 2.2],
    ["#e-filiation-figure svg", 2.0],
    ["#i-depart-figure svg", 2.2],
  ];
  for (const [selecteur, d] of schemas) {
    const svg = racine.querySelector(selecteur);
    if (svg) ressources.push(api.dessiner(svg, { duree: d }));
  }
}

/* --------------------------------------------------------------------------
   F. Schéma principal : courbes coordonnées de Q1 et Q4 (figure calculée)
   -------------------------------------------------------------------------- */

function construirePrincipal(racine, api) {
  const svg = racine.querySelector("#f-schema-principal svg");
  if (!svg) return;
  const r = repereLog({ x: 86, y: 24, l: 784, h: 360, iMin: 10, iMax: 20000, tMin: 0.001, tMax: 10000 });
  const q1 = electronique(Q1_DEFAUT);
  const q4 = APP_Q4();
  const iLim = limiteEnergetique(LIM.Q4, Q1_DEFAUT.ii) || 30000;
  let d = grilleLog(r);
  d += bandeSvg(r, q1, { opacite: 0.16, epais: 3 });
  d += bandeSvg(r, q4, { opacite: 0.26, tirets: "7 4", epais: 2.2 });
  const x216 = r.lx(2160);
  const xCc = r.lx(ICC_TABLEAU);
  const xLim = r.lx(iLim);
  d += TRAITS + ' stroke-width="1.5" stroke-dasharray="1.5 3.5"><path d="M' + x216.toFixed(1) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
  d += TRAITS + ' stroke-width="1.6" stroke-dasharray="14 6"><path d="M' + xCc.toFixed(1) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
  d += TRAITS + ' stroke-width="1.5" stroke-dasharray="10 4 2 4"><path d="M' + xLim.toFixed(1) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
  /* Domaines de la coordination, sous l'axe des courants. */
  const yDom = r.y + r.h + 58;
  d += TRAITS + ' stroke-width="1.3"><path d="M' + r.lx(34 * ALPHA).toFixed(1) + " " + (yDom - 14) + "H" + (x216 - 3).toFixed(1) +
    "M" + (x216 + 3).toFixed(1) + " " + (yDom - 14) + "H" + (xLim - 3).toFixed(1) + '"/></g>';
  d += ECRITS.replace('font-size="12"', 'font-size="11"');
  const pq1 = positionEtiquette(r, q1, 3000);
  const pq4 = positionEtiquette(r, q4, 300);
  d += texte(pq1.x, pq1.y, "Q1 arrivée, trait plein", ' font-weight="700"');
  d += texte(pq4.x, pq4.y, "Q4 compresseur, tirets", ' font-weight="700"');
  d += texte(x216 - 6, r.y + 16, "2,16 kA", ' text-anchor="end"');
  d += texte(xCc + 5, r.y + 16, "Icc max");
  d += texte(xCc + 5, r.y + 30, "3,44 kA");
  d += texte(xLim + 5, r.y + 60, "limite du");
  d += texte(xLim + 5, r.y + 74, "modèle");
  d += texte(xLim + 5, r.y + 88, nb(api, iLim / 1000, 2) + " kA");
  d += texte(r.lx(1000), r.ly(0.45), "Q1 court retard");
  d += texte(r.lx(1000), r.ly(0.3), "0,08 à 0,14 s");
  d += texte(r.lx(60), yDom, "sélectivité par les temps");
  d += texte(x216 + 8, yDom, "énergétique");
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
      id: "c1-magnetique",
      titre: "Seuil de déclenchement instantané garanti",
      niveau: "fondamental",
      enonce:
        "<p>Le disjoncteur moteur $Q_4$ a un seuil magnétique $I_m = 520\\ \\mathrm{A}$ à $\\pm 20\\ \\%$. À partir de quel courant le déclenchement instantané est-il garanti ?</p>",
      valeur: 624,
      unite: "A",
      tolerance: 0.005,
      chiffres: 4,
      libelleChamp: "Courant minimal garanti",
      etapes: [
        { texte: "La bande du magnétique s'étend de $0{,}8\\,I_m$ à $1{,}2\\,I_m$." },
        { texte: "$0{,}8 \\times 520 = 416\\ \\mathrm{A}$ : en dessous, jamais d'instantané ; $1{,}2 \\times 520 = 624\\ \\mathrm{A}$ : au-dessus, toujours." },
        { texte: "Le déclenchement instantané est garanti dès $624\\ \\mathrm{A}$.", note: "C'est cette borne haute qui se compare à la borne basse du seuil amont en sélectivité ampèremétrique." },
      ],
      visuelCorrection: correctionEtapes(["bande : 0,8 Im à 1,2 Im", "0,8 × 520 = 416 A", "1,2 × 520 = 624 A", "instantané garanti dès 624 A"], "Bande du magnétique de Q4."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-energie",
      titre: "Énergie d'un courant constant",
      niveau: "fondamental",
      enonce: "<p>Un courant de défaut de valeur efficace constante $3\\ \\mathrm{kA}$ dure $0{,}1\\ \\mathrm{s}$. Quelle énergie spécifique $I^2 t$ apporte-t-il, en $\\mathrm{kA^2\\,s}$ ?</p>",
      valeur: 900,
      unite: "kA²s",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Énergie spécifique",
      etapes: [
        { texte: "À courant constant, $\\int i^2\\,\\mathrm{d}t = I^2 t$." },
        { texte: "$I^2 t = 3000^2 \\times 0{,}1 = 9 \\times 10^6 \\times 0{,}1 = 9 \\times 10^5\\ \\mathrm{A^2\\,s}$." },
        { texte: "Soit $900\\ \\mathrm{kA^2\\,s}$, ou $0{,}9\\ \\mathrm{MA^2\\,s}$.", note: "Un câble cuivre PR de $6\\ \\mathrm{mm^2}$ supporte $143^2 \\times 6^2 = 736\\ \\mathrm{kA^2\\,s}$ : il serait dépassé." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Énergie cumulée à courant constant",
          xTitre: "temps",
          xUnite: "ms",
          yTitre: "I²t",
          yUnite: "kA²s",
          xMin: 0,
          xMax: 120,
          yMin: 0,
          yMax: 1100,
          series: [{ id: "e", nom: "I²t pour 3 kA constants", couleur: "serie-1", fonction: (tms) => 9 * tms }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([6, 4]);
            c.beginPath();
            c.moveTo(rr.versX(100), rr.boite.y + rr.boite.h);
            c.lineTo(rr.versX(100), rr.versY(900));
            c.lineTo(rr.boite.x, rr.versY(900));
            c.stroke();
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-crete",
      titre: "Crête symétrique d'un courant de court-circuit",
      niveau: "fondamental",
      enonce: "<p>Le courant de court-circuit présumé au tableau vaut $3444\\ \\mathrm{A}$ efficaces. Quelle est sa crête en régime symétrique, en ampères ?</p>",
      valeur: Math.SQRT2 * 3444,
      unite: "A",
      tolerance: 0.005,
      chiffres: 4,
      libelleChamp: "Crête symétrique",
      etapes: [
        { texte: "En régime sinusoïdal établi, la crête vaut $\\sqrt2$ fois la valeur efficace." },
        { texte: "$\\sqrt2 \\times 3444 = 4871\\ \\mathrm{A}$." },
        { texte: "En pleine asymétrie, la première crête peut approcher le double, $9742\\ \\mathrm{A}$ ; avec $\\kappa = 1{,}258$, $6{,}13\\ \\mathrm{kA}$.", note: "Un limiteur coupe avant cette crête : c'est la clé de la sélectivité énergétique." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Courant présumé symétrique",
          xTitre: "temps",
          xUnite: "ms",
          yTitre: "courant",
          yUnite: "kA",
          xMin: 0,
          xMax: 20,
          yMin: -5.5,
          yMax: 5.5,
          series: [{ id: "i", nom: "i(t), 3444 A efficaces", couleur: "serie-1", fonction: (tms) => 4.871 * Math.sin(OMEGA * tms / 1000) }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([6, 4]);
            c.beginPath();
            c.moveTo(rr.boite.x, rr.versY(4.871));
            c.lineTo(rr.versX(5), rr.versY(4.871));
            c.stroke();
            c.restore();
          },
        });
      },
    })
  );
}

/* --------------------------------------------------------------------------
   D. Animation : défaut en trois points et trois modes de coordination
   -------------------------------------------------------------------------- */

const LIEUX_CASCADE = ["bout du départ du compresseur, 1,68 kA", "origine du départ du compresseur, 3,44 kA", "jeu de barres, 3,44 kA"];
const MODES_CASCADE = ["lecture des courbes, instantané de Q1 actif", "instantané de Q1 désactivé", "Q4 limiteur, sélectivité énergétique"];

function scenarioCascade(lieu, mode) {
  const I = lieu === 0 ? 1683 : ICC_TABLEAU;
  const passeQ4 = lieu !== 2;
  const end = energieNd(Q1_DEFAUT.ii);
  const s = { I, passeQ4, tQ1: null, tQ4: null, j1: null, j4: null, limite: null };
  if (lieu === 2) {
    if (mode === 1) {
      s.tQ1 = 0.14;
      s.j1 = { seuil: 0.14, texte: "court retard : ouverture au plus tard à 140 ms" };
    } else {
      s.tQ1 = 0.03;
      s.j1 = { seuil: 0.03, texte: "instantané : ouverture au plus tard à 30 ms" };
    }
  } else if (mode === 2) {
    const r = limitation(I, LIM.Q4);
    s.limite = r;
    s.tQ4 = r.tc;
    s.j4 = { seuil: r.tc, texte: "limitation : extinction en " + (r.tc * 1000).toFixed(2).replace(".", ",") + " ms" };
    s.j1 = { energie: true, seuil: end, texte: "énergie vue par Q1, seuil de non-déclenchement 20 kA²s" };
  } else if (lieu === 1 && mode === 0) {
    s.tQ1 = 0.01;
    s.tQ4 = 0.01;
    s.j1 = { seuil: 0.01, texte: "instantané : peut agir dès 10 ms" };
    s.j4 = { seuil: 0.01, texte: "magnétique : peut agir à 10 ms aussi" };
  } else {
    s.tQ4 = 0.02;
    s.j4 = { seuil: 0.02, texte: "magnétique : coupure au plus tard à 20 ms" };
    s.j1 = { seuil: 0.08, texte: "court retard : attend au moins 80 ms" };
  }
  const fins = [s.tQ1, s.tQ4].filter((t) => t !== null);
  s.tFin = Math.min(...fins);
  s.energieQ1 = (t) => {
    const u = Math.min(t, s.tFin);
    if (s.limite) return energieCumulee(u, I, LIM.Q4);
    return I * I * u;
  };
  return s;
}

function construireCascade(racine, api) {
  const conteneur = racine.querySelector("#d-cascade-vivant");
  if (!conteneur) return;
  const etat = { lieu: 1, mode: 0, t: 0 };

  const svg = svgEl("svg", {
    viewBox: "0 0 900 440",
    role: "img",
    "aria-label": "Unifilaire du tableau général avec un défaut, jauges de temporisation ou d'énergie de Q1 et Q4, et frise du temps",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("d-ca-fl") + "</defs>";
  d += TRAITS + ' stroke-width="2">';
  d += '<circle cx="150" cy="36" r="16"/><circle cx="150" cy="58" r="16"/>';
  d += '<path d="M150 74V100"/><rect x="130" y="100" width="40" height="44" rx="4"/><path d="M150 144V180"/>';
  d += '<path d="M70 180H430" stroke-width="5"/>';
  d += '<path d="M320 180V210"/><rect x="300" y="210" width="40" height="44" rx="4"/><path d="M320 254V332"/>';
  d += '<circle cx="320" cy="354" r="20"/>';
  d += '<path d="M470 79H850M470 169H850" stroke-width="1" stroke-opacity="0.35"/>';
  d += '<rect x="470" y="70" width="380" height="18" rx="3" stroke-width="1.4"/><rect x="470" y="160" width="380" height="18" rx="3" stroke-width="1.4"/>';
  d += '<path d="M850 64V94M850 154V184" stroke-width="2.4"/>';
  d += '<path d="M470 360H850"/>';
  for (let k = 0; k <= 8; k += 1) d += '<path d="M' + (470 + k * 47.5) + ' 360v6"/>';
  d += "</g>" + ECRITS;
  d += texte(176, 52, "T1 100 kVA") + texte(178, 126, "Q1") + texte(348, 236, "Q4") + texte(313, 359, "M");
  d += texte(74, 170, "barres") + texte(470, 58, "Q1 arrivée", ' font-weight="700"') + texte(470, 148, "Q4 départ compresseur", ' font-weight="700"');
  d += texte(856, 84, "seuil") + texte(856, 174, "seuil");
  for (let k = 0; k <= 8; k += 2) d += texte(470 + k * 47.5 - 8, 382, String(k * 20));
  d += texte(700, 400, "temps depuis le défaut, ms");
  d += "</g>";
  decor.innerHTML = d;

  const chemin = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "7", "stroke-linecap": "round", "stroke-linejoin": "round", opacity: "0.3" });
  const flecheQ1 = svgEl("path", { d: "M164 150V172", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "marker-end": "url(#d-ca-fl)" });
  const flecheQ4 = svgEl("path", { d: "M334 186V204", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "marker-end": "url(#d-ca-fl)" });
  const contactQ1 = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "3", "stroke-linecap": "round" });
  const contactQ4 = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "3", "stroke-linecap": "round" });
  const eclair = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.6", "stroke-linejoin": "round" });
  const jauge1 = svgEl("rect", { x: 470, y: 70, height: 18, rx: 3, fill: "var(--serie-1)", opacity: "0.75" });
  const jauge4 = svgEl("rect", { x: 470, y: 160, height: 18, rx: 3, fill: "var(--serie-4)", opacity: "0.75" });
  const curseurT = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2" });
  const evenements = svgEl("g", { fill: "currentColor", stroke: "none" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, chemin, flecheQ1, flecheQ4, contactQ1, contactQ4, eclair, jauge1, jauge4, curseurT, evenements, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const POINTS = [
    { x: 320, y: 318, chemin: "M150 74V180H320V318" },
    { x: 320, y: 268, chemin: "M150 74V180H320V268" },
    { x: 230, y: 180, chemin: "M150 74V180H230" },
  ];

  const valeurs = api.sim.valeurs("#d-cascade-valeurs", [
    { id: "t", libelle: "Temps depuis le défaut", format: (v) => v },
    { id: "i", libelle: "Courant de défaut présumé", format: (v) => v },
    { id: "e", libelle: "Énergie vue par Q1", format: (v) => v },
    { id: "etat", libelle: "État des disjoncteurs", format: (v) => v },
    { id: "verdict", libelle: "Bilan", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const s = scenarioCascade(etat.lieu, etat.mode);
    const t = etat.t;
    const p = POINTS[etat.lieu];
    const passe = t < s.tFin;
    chemin.setAttribute("d", p.chemin);
    chemin.setAttribute("opacity", passe ? "0.32" : "0.06");
    flecheQ1.setAttribute("visibility", passe ? "visible" : "hidden");
    flecheQ4.setAttribute("visibility", passe && s.passeQ4 ? "visible" : "hidden");
    eclair.setAttribute("d", "M" + (p.x + 14) + " " + (p.y - 16) + "l-10 12 8 4 -10 14");
    const ouvertQ1 = s.tQ1 !== null && t >= s.tQ1;
    const ouvertQ4 = s.tQ4 !== null && t >= s.tQ4;
    contactQ1.setAttribute("d", ouvertQ1 ? "M150 138L166 110" : "M150 106V138");
    contactQ4.setAttribute("d", ouvertQ4 ? "M320 248L336 220" : "M320 216V248");
    const u = Math.min(t, s.tFin);
    const f1 = s.j1.energie ? s.energieQ1(t) / s.j1.seuil : u / s.j1.seuil;
    const f4 = s.passeQ4 ? u / s.j4.seuil : 0;
    jauge1.setAttribute("width", (380 * Math.min(1, f1)).toFixed(1));
    jauge4.setAttribute("width", (380 * Math.min(1, f4)).toFixed(1));
    const xt = (v) => 470 + (v * 1000 / 160) * 380;
    curseurT.setAttribute("d", "M" + Math.min(850, xt(t)).toFixed(1) + " 344V368");
    let ev = "";
    if (s.tQ4 !== null && t >= s.tQ4) ev += '<path d="M' + xt(s.tQ4).toFixed(1) + ' 352l-6 -10h12z"/>';
    if (s.tQ1 !== null && t >= s.tQ1) ev += '<path d="M' + xt(s.tQ1).toFixed(1) + ' 352l-6 -10h12z"/>';
    evenements.innerHTML = ev;
    let et = texte(470, 108, s.j1.texte) + texte(470, 198, s.passeQ4 ? s.j4.texte : "non traversé par le courant de défaut");
    if (ouvertQ1) et += texte(180, 96, "ouvert", ' font-weight="700"');
    if (ouvertQ4) et += texte(348, 206, "ouvert", ' font-weight="700"');
    et += texte(470, 236, "défaut : " + LIEUX_CASCADE[etat.lieu]);
    et += texte(470, 254, "mode : " + MODES_CASCADE[etat.mode]);
    if (!passe) {
      const sel = s.passeQ4 ? s.tQ1 === null : false;
      et += texte(470, 290, s.passeQ4 ? (sel ? "sélectif : seul Q4 s'est ouvert" : "non sélectif : Q1 et Q4 ouverts, site arrêté") : "défaut de barres : Q1 seul peut couper", ' font-weight="700"');
    }
    etiquettes.innerHTML = et;
    if (valeurs) {
      const eQ1 = s.energieQ1(t);
      valeurs.maj({
        t: nb(api, t * 1000, 2) + " ms" + (passe ? ", courant établi" : ", courant interrompu à " + nb(api, s.tFin * 1000, 2) + " ms"),
        i: courant(api, s.I) + (s.limite ? ", crête coupée " + courant(api, s.limite.ic) : ""),
        e: energie(api, eQ1) + (s.j1.energie ? " sur 20 kA²s de non-déclenchement" : ""),
        etat: "Q1 " + (ouvertQ1 ? "ouvert" : "fermé") + ", Q4 " + (s.passeQ4 ? (ouvertQ4 ? "ouvert" : "fermé") : "non concerné"),
        verdict: passe
          ? "défaut en cours"
          : s.passeQ4
            ? s.tQ1 === null
              ? "sélectif, énergie finale vue par Q1 : " + energie(api, s.energieQ1(1))
              : "non sélectif dans le cas défavorable des bandes"
            : "défaut coupé en " + nb(api, s.tFin * 1000, 0) + " ms, " + energie(api, s.energieQ1(1)) + " sur les barres",
      });
    }
  }

  const lecteur = api.sim.lecteur("#d-cascade-lecteur", {
    de: 0,
    a: 0.16,
    duree: 8,
    boucle: false,
    auto: false,
    libelle: "Temps écoulé depuis l'apparition du défaut, de 0 à 160 ms",
    rappel: (v) => {
      etat.t = v;
      rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);

  const curseurs = api.sim.curseurs(
    "#d-cascade-curseurs",
    [
      { id: "lieu", libelle: "Lieu du défaut", min: 0, max: 2, pas: 1, valeur: etat.lieu, format: (v) => LIEUX_CASCADE[Math.round(v)] },
      { id: "mode", libelle: "Mode de coordination", min: 0, max: 2, pas: 1, valeur: etat.mode, format: (v) => MODES_CASCADE[Math.round(v)] },
    ],
    (v) => {
      etat.lieu = Math.round(v.lieu);
      etat.mode = Math.round(v.mode);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.6 }));
}

/* --------------------------------------------------------------------------
   E. Simulation : bandes de l'arrivée et d'un départ, sélectivité par les temps
   -------------------------------------------------------------------------- */

const AVALS = [
  { nom: "Q4 compresseur : Ir 34 A, Im 520 A", court: "Q4", dev: APP_Q4, lim: LIM.Q4 },
  { nom: "Q2 pompe : Ir 56 A, Im 630 A", court: "Q2", dev: APP_Q2, lim: LIM.Q2 },
  { nom: "Q5 automate : 10 A courbe C", court: "Q5", dev: APP_Q5, lim: LIM.Q5 },
];

function construireChrono(racine, api) {
  const conteneur = racine.querySelector("#e-chrono-vivant");
  if (!conteneur) return;
  const etat = { aval: 0, isd: 6, tsd: 0.1, ii: 15, icc: 3.444, i: 1500 };
  const r = repereLog({ x: 86, y: 24, l: 784, h: 380, iMin: 10, iMax: 20000, tMin: 0.001, tMax: 10000 });

  const svg = svgEl("svg", {
    viewBox: "0 0 900 470",
    role: "img",
    "aria-label": "Superposition des bandes temps-courant de l'arrivée Q1 et d'un départ, avec le courant de court-circuit maximal, la limite de sélectivité lue sur les courbes et le courant de défaut choisi",
  });
  const decor = svgEl("g");
  decor.innerHTML =
    '<defs><pattern id="cs-ch-hachures" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="currentColor" stroke-width="1.4"/></pattern></defs>' +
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
  const ligneLim = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-dasharray": "1.5 3.5" });
  const guide = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2", "stroke-dasharray": "2 3" });
  const repAval = svgEl("circle", { r: 6, fill: "none", stroke: "currentColor", "stroke-width": "2.4" });
  const repAmont = svgEl("rect", { width: 12, height: 12, fill: "none", stroke: "currentColor", "stroke-width": "2.4" });
  dynamique.append(pertes, amontFond, avalFond, amontBas, amontHaut, avalBas, avalHaut, ligneCc, ligneLim, guide, repAval, repAmont);
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, dynamique, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function appareils() {
    const aval = AVALS[etat.aval];
    const ii = etat.ii >= 16 ? null : etat.ii * 160;
    const amont = electronique({ ir: 144, isd: etat.isd * 144, tsd: etat.tsd, ii });
    return { aval, avalDev: aval.dev(), amont, ii };
  }

  const valeurs = api.sim.valeurs("#e-chrono-valeurs", [
    { id: "app", libelle: "Réglages de Q1", format: (v) => v },
    { id: "i", libelle: "Courant de défaut choisi", format: (v) => v },
    { id: "aval", libelle: "Aval : coupure au plus tard", format: (v) => v },
    { id: "amont", libelle: "Amont : non-déclenchement au moins jusqu'à", format: (v) => v },
    { id: "verdict", libelle: "Verdict à ce courant", format: (v) => v },
    { id: "limite", libelle: "Sélectivité lue sur les courbes", format: (v) => v },
    { id: "energ", libelle: "Au-delà de l'instantané : modèle énergétique", format: (v) => v },
    { id: "barres", libelle: "Défaut sur les barres à Icc max", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendrePoint() {
    const { avalDev, amont } = appareils();
    const a = avalDev.bande(etat.i);
    const b = amont.bande(etat.i);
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
      else if (perdu) verdict = b.tMin <= 0.011 ? "zones instantanées superposées : les temps ne suffisent plus" : "non sélectif : l'amont peut s'ouvrir avant ou avec l'aval";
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
    const { aval, avalDev, amont, ii } = appareils();
    const ca = cheminsBande(r, amont);
    const cv = cheminsBande(r, avalDev);
    amontRemp.setAttribute("d", ca.remplissage);
    amontBas.setAttribute("d", ca.bas);
    amontHaut.setAttribute("d", ca.haut);
    avalRemp.setAttribute("d", cv.remplissage);
    avalBas.setAttribute("d", cv.bas);
    avalHaut.setAttribute("d", cv.haut);
    const iccA = etat.icc * 1000;
    const xCc = r.lx(iccA);
    ligneCc.setAttribute("d", "M" + xCc.toFixed(1) + " " + r.y + "V" + (r.y + r.h));
    const sel = limiteSelectivite(avalDev, amont, 10, iccA);
    if (sel.limite !== null) ligneLim.setAttribute("d", "M" + r.lx(sel.limite).toFixed(1) + " " + r.y + "V" + (r.y + r.h));
    else ligneLim.setAttribute("d", "");
    pertes.innerHTML = sel.pertes
      .map(([i0, i1]) => '<rect x="' + r.lx(i0).toFixed(1) + '" y="' + r.y + '" width="' + Math.max(2, r.lx(i1) - r.lx(i0)).toFixed(1) + '" height="' + r.h + '" fill="url(#cs-ch-hachures)" stroke="none"/>')
      .join("");
    const pa = positionEtiquette(r, amont, 2000);
    const pv = positionEtiquette(r, avalDev, 200);
    etiquettes.innerHTML =
      texte(pa.x, pa.y, "amont : Q1", ' font-weight="700"') +
      texte(pv.x, pv.y, "aval : " + aval.court, ' font-weight="700"') +
      texte(Math.min(xCc + 5, r.x + r.l - 80), r.y + 16, "Icc max") +
      (sel.limite !== null ? texte(Math.max(r.x + 4, r.lx(sel.limite) - 6), r.y + 34, "limite " + courant(api, sel.limite), ' text-anchor="end"') : "");
    if (valeurs) {
      let energ;
      if (!ii) energ = "sans objet : instantané de Q1 désactivé";
      else {
        const lim = limiteEnergetique(aval.lim, ii);
        const eIcc = limitation(iccA, aval.lim).e;
        energ =
          "I²t traversant de " + aval.court + " à Icc max : " + energie(api, eIcc) + " pour " + energie(api, energieNd(ii)) +
          " ; limite " + (lim === null ? "au-delà de 30 kA" : courant(api, lim)) + (lim !== null && lim < iccA ? ", sélectivité partielle" : ", sélectivité totale");
      }
      const tBarres = ii && iccA >= 0.9 * ii ? 0.03 : iccA >= 0.9 * etat.isd * 144 ? etat.tsd + 0.04 : null;
      valeurs.maj({
        app: "Ir 144 A, Isd " + nb(api, etat.isd * 144, 0) + " A, tsd " + nb(api, etat.tsd, 2) + " s, Ii " + (ii ? nb(api, ii, 0) + " A" : "désactivé"),
        limite:
          sel.limite === null
            ? "totale jusqu'à " + courant(api, iccA)
            : "garantie jusqu'à " + courant(api, sel.limite) + " pour " + courant(api, iccA) + " présumés",
        energ,
        barres: tBarres === null ? "coupé par le long retard seulement : réglages à revoir" : "coupure au plus tard en " + duree(api, tBarres) + ", " + energie(api, iccA * iccA * tBarres),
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
    "#e-chrono-curseurs",
    [
      { id: "aval", libelle: "Protection aval", min: 0, max: AVALS.length - 1, pas: 1, valeur: etat.aval, format: (v) => AVALS[Math.round(v)].nom },
      { id: "isd", libelle: "Q1 : court retard Isd, multiple de Ir = 144 A", min: 1.5, max: 10, pas: 0.5, valeur: etat.isd, chiffres: 1 },
      { id: "tsd", libelle: "Q1 : temporisation tsd", min: 0.05, max: 0.4, pas: 0.05, valeur: etat.tsd, unite: "s", chiffres: 2 },
      { id: "ii", libelle: "Q1 : instantané Ii, multiple de In = 160 A", min: 2, max: 16, pas: 1, valeur: etat.ii, format: (v) => (Math.round(v) >= 16 ? "désactivé" : Math.round(v) + " In") },
      { id: "icc", libelle: "Courant de court-circuit maximal au point de l'aval", min: 1, max: 12, pas: 0.01, valeur: etat.icc, unite: "kA", chiffres: 2 },
    ],
    (v) => {
      etat.aval = Math.round(v.aval);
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
   E. Animation et simulation : courant limité et énergie vue par l'amont
   -------------------------------------------------------------------------- */

function construireEnergie(racine, api) {
  if (!racine.querySelector("#e-energie-courant")) return;
  const etat = { aval: 0, icc: 3.444, ftm: 1, ii: 2400, t: 0.01 };

  function parametres() {
    const base = AVALS[etat.aval].lim;
    return { irep: base.irep, tm: base.tm * etat.ftm, S: base.S };
  }

  const courbe = api.sim.traceur("#e-energie-courant", {
    titre: "Courant présumé et courant limité",
    genre: "Animation",
    xTitre: "temps",
    xUnite: "ms",
    yTitre: "courant",
    yUnite: "kA",
    xMin: 0,
    xMax: 10,
    yMin: -6,
    yMax: 6,
    ratio: 0.42,
    series: [
      { id: "presume", nom: "courant présumé, sans protection", couleur: "serie-6" },
      { id: "limite", nom: "courant limité par l'aval", couleur: "serie-1", epaisseur: 2.6 },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const x = rr.versX(etat.t * 1000);
      c.save();
      c.strokeStyle = couleurs.texte;
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(x, rr.boite.y);
      c.lineTo(x, rr.boite.y + rr.boite.h);
      c.stroke();
      const p = parametres();
      const lim = limitation(etat.icc * 1000, p);
      if (lim.limiteur) {
        c.setLineDash([5, 4]);
        c.beginPath();
        c.moveTo(rr.boite.x, rr.versY(lim.ic / 1000));
        c.lineTo(rr.versX(lim.to * 1000), rr.versY(lim.ic / 1000));
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = couleurs.texte;
        c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
        c.fillText("Ic = " + nb(api, lim.ic / 1000, 2) + " kA", rr.versX(lim.to * 1000) + 8, rr.versY(lim.ic / 1000) - 6);
      }
      c.restore();
    },
  });
  if (courbe) ressources.push(courbe);

  const integrale = api.sim.traceur("#e-energie-integrale", {
    titre: "Énergie cumulée vue par l'amont",
    genre: "Simulation",
    xTitre: "temps",
    xUnite: "ms",
    yTitre: "I²t",
    yUnite: "kA²s",
    xMin: 0,
    xMax: 10,
    yMin: 0,
    yMax: 40,
    ratio: 0.42,
    series: [
      { id: "lim", nom: "énergie avec limitation", couleur: "serie-1", epaisseur: 2.6 },
      { id: "sans", nom: "énergie sans limitation, pour comparaison", couleur: "serie-6" },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const end = energieNd(etat.ii) / 1000;
      c.save();
      c.strokeStyle = couleurs.texte;
      c.lineWidth = 1.6;
      c.setLineDash([8, 5]);
      c.beginPath();
      c.moveTo(rr.boite.x, rr.versY(end));
      c.lineTo(rr.boite.x + rr.boite.l, rr.versY(end));
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = couleurs.texte;
      c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
      c.fillText("seuil de non-déclenchement de l'amont : " + nb(api, end, 1) + " kA²s", rr.boite.x + 8, rr.versY(end) - 6);
      const x = rr.versX(etat.t * 1000);
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(x, rr.boite.y);
      c.lineTo(x, rr.boite.y + rr.boite.h);
      c.stroke();
      c.restore();
    },
  });
  if (integrale) ressources.push(integrale);

  const valeurs = api.sim.valeurs("#e-energie-valeurs", [
    { id: "cretes", libelle: "Crête présumée et crête coupée", format: (v) => v },
    { id: "temps", libelle: "Début de décroissance et extinction", format: (v) => v },
    { id: "instant", libelle: "À l'instant du lecteur", format: (v) => v },
    { id: "total", libelle: "Énergie traversante totale", format: (v) => v },
    { id: "verdict", libelle: "Amont", format: (v) => v },
    { id: "limite", libelle: "Limite de sélectivité énergétique", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendreInstant() {
    const p = parametres();
    const icc = etat.icc * 1000;
    if (valeurs) {
      valeurs.maj({
        instant:
          "t = " + nb(api, etat.t * 1000, 2) + " ms, i = " + nb(api, courantLimite(etat.t, icc, p) / 1000, 2) + " kA, I²t = " +
          nb(api, energieCumulee(etat.t, icc, p) / 1000, 2) + " kA²s",
      });
    }
    if (courbe) courbe.demanderRendu();
    if (integrale) integrale.demanderRendu();
  }

  function rendre() {
    const p = parametres();
    const icc = etat.icc * 1000;
    const ip = Math.SQRT2 * icc;
    const lim = limitation(icc, p);
    const end = energieNd(etat.ii);
    if (courbe) {
      courbe.definirPlage({ xMin: 0, xMax: 10, yMin: (-1.15 * ip) / 1000, yMax: (1.15 * ip) / 1000 });
      courbe.definirFonction("presume", (tms) => (ip * Math.sin((OMEGA * tms) / 1000)) / 1000);
      courbe.definirFonction("limite", (tms) => courantLimite(tms / 1000, icc, p) / 1000);
    }
    if (integrale) {
      const yMax = Math.max(1.6 * end, 1.3 * lim.e) / 1000;
      integrale.definirPlage({ xMin: 0, xMax: 10, yMin: 0, yMax });
      integrale.definirFonction("lim", (tms) => energieCumulee(tms / 1000, icc, p) / 1000);
      integrale.definirFonction("sans", (tms) => {
        const u = tms / 1000;
        return (icc * icc * (u - Math.sin(2 * OMEGA * u) / (2 * OMEGA))) / 1000;
      });
    }
    if (valeurs) {
      const limE = limiteEnergetique(p, etat.ii);
      valeurs.maj({
        cretes: courant(api, ip) + " présumée, " + (lim.limiteur ? courant(api, lim.ic) + " coupée, soit " + nb(api, (100 * lim.ic) / ip, 0) + " %" : "pas de répulsion : appareil non limiteur à ce courant"),
        temps: lim.limiteur ? nb(api, lim.to * 1000, 2) + " ms et " + nb(api, lim.tc * 1000, 2) + " ms" : "ouverture par le magnétique, vers 10 ms",
        total: energie(api, lim.e) + (lim.limiteur ? "" : ", appareil non limiteur"),
        verdict:
          icc < 0.9 * etat.ii
            ? "courant sous la borne basse de l'instantané amont : comparaison par les temps"
            : lim.e < end
              ? "ne déclenche pas : " + energie(api, lim.e) + " sous " + energie(api, end) + ", sélectif"
              : "peut déclencher : " + energie(api, lim.e) + " au-dessus de " + energie(api, end) + ", non sélectif",
        limite: limE === null ? "au-delà de 30 kA" : courant(api, limE),
      });
    }
    rendreInstant();
  }

  const lecteur = api.sim.lecteur("#e-energie-lecteur", {
    de: 0,
    a: 0.01,
    duree: 6,
    boucle: false,
    auto: false,
    libelle: "Instant étudié depuis l'apparition du défaut, de 0 à 10 ms",
    rappel: (v) => {
      etat.t = v;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);

  const curseurs = api.sim.curseurs(
    "#e-energie-curseurs",
    [
      { id: "aval", libelle: "Disjoncteur aval", min: 0, max: AVALS.length - 1, pas: 1, valeur: etat.aval, format: (v) => AVALS[Math.round(v)].court + " : répulsion à " + nb(api, AVALS[Math.round(v)].lim.irep, 0) + " A crête" },
      { id: "icc", libelle: "Courant présumé efficace", min: 2.2, max: 12, pas: 0.01, valeur: etat.icc, unite: "kA", chiffres: 2 },
      { id: "ftm", libelle: "Retard mécanique, multiple de la valeur de base", min: 0.5, max: 2, pas: 0.05, valeur: etat.ftm, format: (v) => "× " + nb(api, v, 2) + ", tm = " + nb(api, AVALS[etat.aval].lim.tm * v * 1000, 2) + " ms" },
      { id: "ii", libelle: "Instantané de l'amont Ii", min: 1200, max: 3600, pas: 50, valeur: etat.ii, format: (v) => nb(api, v, 0) + " A, " + nb(api, energieNd(v) / 1000, 1) + " kA²s" },
    ],
    (v) => {
      etat.aval = Math.round(v.aval);
      etat.icc = v.icc;
      etat.ftm = v.ftm;
      etat.ii = v.ii;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  rendre();
}

/* --------------------------------------------------------------------------
   E. Chronogramme de sélectivité logique
   -------------------------------------------------------------------------- */

const LIEUX_LOGIQUE = ["en aval de QC", "barres du tableau divisionnaire", "jeu de barres principal"];
const ICC_LOGIQUE = [1500, 2800, ICC_TABLEAU];

function scenarioLogique(lieu, zsi, filCoupe, tl) {
  const voit = { QC: lieu === 0, QB: lieu <= 1, QA: true };
  const ordreQA = zsi && voit.QB && !filCoupe;
  const fen = {};
  fen.QC = voit.QC ? [0.005, 0.02] : null;
  fen.QB = voit.QB ? (zsi ? [tl - 0.02, tl + 0.04] : [0.08, 0.14]) : null;
  fen.QA = zsi && !ordreQA ? [tl - 0.02, tl + 0.04] : [0.18, 0.24];
  const ordre = ["QC", "QB", "QA"];
  const proche = ordre[lieu];
  const tProche = fen[proche][1];
  const ouvertures = { [proche]: tProche };
  for (let k = lieu + 1; k < 3; k += 1) {
    const nom = ordre[k];
    if (fen[nom][0] <= tProche) ouvertures[nom] = fen[nom][0];
  }
  const tStop = Math.min(...Object.values(ouvertures));
  const selectif = Object.keys(ouvertures).length === 1;
  return { voit, ordreQA, fen, ouvertures, tStop, selectif, proche, icc: ICC_LOGIQUE[lieu] };
}

function construireLogique(racine, api) {
  const conteneur = racine.querySelector("#e-logique-vivant");
  if (!conteneur) return;
  const etat = { lieu: 1, zsi: 1, fil: 0, tl: 0.05, t: 0.3 };
  const X0 = 200;
  const X1 = 870;
  const xt = (t) => X0 + (Math.min(t, 0.3) / 0.3) * (X1 - X0);
  const LIGNES = { courant: 50, QC: 110, QB: 170, ordre: 230, QA: 290 };

  const svg = svgEl("svg", {
    viewBox: "0 0 900 380",
    role: "img",
    "aria-label": "Chronogramme de sélectivité logique : courant de défaut, détection, ordre d'attente, fenêtres et ouvertures de QC, QB et QA",
  });
  const decor = svgEl("g");
  let d = TRAITS + ' stroke-width="1.2">';
  for (const y of Object.values(LIGNES)) d += '<path d="M' + X0 + " " + (y + 12) + "H" + X1 + '" stroke-opacity="0.35"/>';
  d += '<path d="M' + X0 + " 330H" + X1 + '"/>';
  for (let k = 0; k <= 6; k += 1) d += '<path d="M' + xt(k * 0.05).toFixed(1) + ' 330v6"/>';
  d += "</g>" + ECRITS;
  d += texte(20, LIGNES.courant + 8, "courant de défaut");
  d += texte(20, LIGNES.QC + 8, "QC terminal");
  d += texte(20, LIGNES.QB + 8, "QB départ");
  d += texte(20, LIGNES.ordre + 8, "ordre QB vers QA");
  d += texte(20, LIGNES.QA + 8, "QA arrivée");
  for (let k = 0; k <= 6; k += 1) d += texte(xt(k * 0.05) - 10, 352, String(k * 50));
  d += texte(640, 372, "temps depuis le défaut, ms");
  d += "</g>";
  decor.innerHTML = d;
  const fenetres = svgEl("g", { fill: "currentColor", stroke: "none", opacity: "0.18" });
  const traces = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "3", "stroke-linecap": "round" });
  const ouvertures = svgEl("g", { fill: "currentColor", stroke: "none" });
  const curseurT = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-dasharray": "3 3" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "11" });
  svg.append(decor, fenetres, traces, ouvertures, curseurT, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const valeurs = api.sim.valeurs("#e-logique-valeurs", [
    { id: "config", libelle: "Configuration", format: (v) => v },
    { id: "fen", libelle: "Fenêtres de déclenchement", format: (v) => v },
    { id: "ouv", libelle: "Ouvertures, cas défavorable", format: (v) => v },
    { id: "verdict", libelle: "Bilan", format: (v) => v },
    { id: "energie", libelle: "Durée et énergie du défaut, courant supposé", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const s = scenarioLogique(etat.lieu, etat.zsi === 1, etat.fil === 1, etat.tl);
    const t = etat.t;
    const fin = Math.min(t, s.tStop);
    let f = "";
    for (const nom of ["QC", "QB", "QA"]) {
      const w = s.fen[nom];
      if (!w || (nom !== "QA" && !s.voit[nom])) continue;
      f += '<rect x="' + xt(w[0]).toFixed(1) + '" y="' + (LIGNES[nom] - 2) + '" width="' + Math.max(2, xt(w[1]) - xt(w[0])).toFixed(1) + '" height="14"/>';
    }
    fenetres.innerHTML = f;
    let tr = "";
    if (fin > 0) {
      tr += '<path d="M' + X0 + " " + LIGNES.courant + "H" + xt(fin).toFixed(1) + '"/>';
      for (const nom of ["QC", "QB", "QA"]) {
        if (s.voit[nom]) tr += '<path d="M' + X0 + " " + (LIGNES[nom] - 8) + "H" + xt(fin).toFixed(1) + '" stroke-width="1.6"/>';
      }
      if (s.ordreQA) tr += '<path d="M' + xt(0.003).toFixed(1) + " " + LIGNES.ordre + "H" + xt(fin).toFixed(1) + '" stroke-dasharray="6 4"/>';
    }
    traces.innerHTML = tr;
    let o = "";
    let et = "";
    for (const [nom, tO] of Object.entries(s.ouvertures)) {
      if (t >= tO) {
        o += '<path d="M' + xt(tO).toFixed(1) + " " + (LIGNES[nom] + 14) + 'l-7 -12h14z"/>';
        et += texte(xt(tO) + 9, LIGNES[nom] + 4, nom + " s'ouvre à " + nb(api, tO * 1000, 0) + " ms");
      }
    }
    ouvertures.innerHTML = o;
    if (!s.voit.QC) et += texte(X0 + 6, LIGNES.QC + 4, "ne voit pas le défaut");
    if (!s.voit.QB) et += texte(X0 + 6, LIGNES.QB + 4, "ne voit pas le défaut");
    if (!s.ordreQA) et += texte(X0 + 6, LIGNES.ordre + 4, etat.zsi === 0 ? "sélectivité logique inactive" : etat.fil === 1 && s.voit.QB ? "fil pilote coupé : aucun ordre" : "aucun ordre");
    etiquettes.innerHTML = et;
    curseurT.setAttribute("d", "M" + xt(t).toFixed(1) + " 30V330");
    if (valeurs) {
      const fmt = (w) => (w ? nb(api, w[0] * 1000, 0) + " à " + nb(api, w[1] * 1000, 0) + " ms" : "ne voit pas le défaut");
      valeurs.maj({
        config: "défaut " + LIEUX_LOGIQUE[etat.lieu] + ", " + (etat.zsi ? "sélectivité logique active, tl = " + nb(api, etat.tl * 1000, 0) + " ms" : "escalier chronométrique seul") + (etat.fil ? ", fil QB vers QA coupé" : ""),
        fen: "QC " + fmt(s.fen.QC) + " ; QB " + fmt(s.voit.QB ? s.fen.QB : null) + " ; QA " + fmt(s.fen.QA),
        ouv: Object.entries(s.ouvertures).map(([n, v]) => n + " à " + nb(api, v * 1000, 0) + " ms").join(", "),
        verdict: s.selectif ? "sélectif : seul " + s.proche + " s'ouvre" : "non sélectif : plusieurs niveaux peuvent s'ouvrir",
        energie: nb(api, s.tStop * 1000, 0) + " ms, " + energie(api, s.icc * s.icc * s.tStop) + " pour " + courant(api, s.icc),
      });
    }
  }

  const lecteur = api.sim.lecteur("#e-logique-lecteur", {
    de: 0,
    a: 0.3,
    duree: 9,
    boucle: false,
    auto: false,
    libelle: "Temps écoulé depuis l'apparition du défaut, de 0 à 300 ms",
    rappel: (v) => {
      etat.t = v;
      rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);

  const curseurs = api.sim.curseurs(
    "#e-logique-curseurs",
    [
      { id: "lieu", libelle: "Lieu du défaut", min: 0, max: 2, pas: 1, valeur: etat.lieu, format: (v) => LIEUX_LOGIQUE[Math.round(v)] },
      { id: "zsi", libelle: "Sélectivité logique", min: 0, max: 1, pas: 1, valeur: etat.zsi, format: (v) => (Math.round(v) ? "active" : "inactive, escalier seul") },
      { id: "fil", libelle: "Fil pilote de QB vers QA", min: 0, max: 1, pas: 1, valeur: etat.fil, format: (v) => (Math.round(v) ? "coupé" : "intact") },
      { id: "tl", libelle: "Temps d'attente logique tl", min: 0.03, max: 0.1, pas: 0.01, valeur: etat.tl, format: (v) => nb(api, v * 1000, 0) + " ms" },
    ],
    (v) => {
      etat.lieu = Math.round(v.lieu);
      etat.zsi = Math.round(v.zsi);
      etat.fil = Math.round(v.fil);
      etat.tl = Math.round(v.tl * 100) / 100;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.2 }));
}

/* --------------------------------------------------------------------------
   E. Courbes coordonnées d'un départ moteur : relais, magnétique, contacteur
   -------------------------------------------------------------------------- */

const CLASSES = [
  { nom: "classe 10", haut: 10, bas: 4 },
  { nom: "classe 20", haut: 20, bas: 6 },
  { nom: "classe 30", haut: 30, bas: 9 },
];
const CONTACTEURS = [32, 40, 50, 65, 80];
const DEMARRAGES = [
  { nom: "direct : 252 A pendant 3 s", id: 252, td: 3, k: 2 },
  { nom: "progressif : 100,8 A pendant 10 s", id: 100.8, td: 10, k: 1 },
];

function relais(ir, classe) {
  const tauH = classe.haut / DEN72;
  const tauB = classe.bas / DEN72;
  return {
    seuils: [ir * ALPHA],
    bande(i) {
      return { tMin: tThermique(i / ir, tauB), tMax: tThermique(i / ir, tauH) };
    },
  };
}

function construireCoordination(racine, api) {
  const conteneur = racine.querySelector("#e-coord-vivant");
  if (!conteneur) return;
  const etat = { mode: 0, classe: 0, ir: 34, im: 520, km: 1, dem: 0, iq: 3.444, i: 500 };
  const r = repereLog({ x: 86, y: 24, l: 784, h: 380, iMin: 10, iMax: 20000, tMin: 0.001, tMax: 10000 });

  const svg = svgEl("svg", {
    viewBox: "0 0 900 470",
    role: "img",
    "aria-label": "Courbes coordonnées d'un départ moteur : bande du relais de surcharge, bande du magnétique, pouvoir de coupure du contacteur et point de démarrage",
  });
  const decor = svgEl("g");
  decor.innerHTML =
    '<defs><pattern id="cs-co-hachures" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="currentColor" stroke-width="1.4"/></pattern></defs>' +
    grilleLog(r);
  const dynamique = svgEl("g", { "clip-path": "url(#" + r.id + ")" });
  const zone = svgEl("g", { opacity: "0.35" });
  const relFond = svgEl("g", { opacity: "0.2" });
  const relRemp = svgEl("path", { fill: "var(--serie-1)", stroke: "none" });
  relFond.appendChild(relRemp);
  const relBas = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2" });
  const relHaut = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.6" });
  const mag = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-dasharray": "6 4" });
  const magFond = svgEl("rect", { fill: "var(--serie-4)", stroke: "none", opacity: "0.3" });
  const contacteur = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-dasharray": "10 4 2 4" });
  const losange = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.2" });
  const croix = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.2" });
  const guide = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2", "stroke-dasharray": "2 3" });
  dynamique.append(zone, relFond, magFond, relBas, relHaut, mag, contacteur, losange, croix, guide);
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, dynamique, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const valeurs = api.sim.valeurs("#e-coord-valeurs", [
    { id: "lecture", libelle: "Au courant de la poignée", format: (v) => v },
    { id: "co", libelle: "Courant d'intersection", format: (v) => v },
    { id: "km", libelle: "Pouvoir de coupure du contacteur", format: (v) => v },
    { id: "dem", libelle: "Tenue au démarrage", format: (v) => v },
    { id: "t2", libelle: "Coordination de type 2 au courant Iq", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function lecture() {
    const rel = relais(etat.ir, CLASSES[etat.classe]);
    const b = rel.bande(etat.i);
    const x = r.lx(etat.i);
    guide.setAttribute("d", "M" + x.toFixed(1) + " " + r.y + "V" + (r.y + r.h));
    if (valeurs) {
      const magTxt = etat.i >= 1.2 * etat.im ? "magnétique : coupe en 20 ms au plus" : etat.i >= 0.8 * etat.im ? "magnétique : peut agir ou non" : "magnétique : n'agit pas";
      valeurs.maj({
        lecture: courant(api, etat.i) + " ; " + (etat.mode === 0 ? "relais" : "thermique du disjoncteur") + " : " + duree(api, b.tMin) + " à " + duree(api, b.tMax) + " ; " + magTxt,
      });
    }
  }

  function rendre() {
    const classe = CLASSES[etat.classe];
    const rel = relais(etat.ir, classe);
    const ch = cheminsBande(r, rel);
    relRemp.setAttribute("d", ch.remplissage);
    relBas.setAttribute("d", ch.bas);
    relHaut.setAttribute("d", ch.haut);
    const xb = r.lx(0.8 * etat.im);
    const xh = r.lx(1.2 * etat.im);
    mag.setAttribute("d", "M" + xb.toFixed(1) + " " + r.y + "V" + r.ly(0.005).toFixed(1) + "M" + xh.toFixed(1) + " " + r.y + "V" + r.ly(0.02).toFixed(1) + "H" + (r.x + r.l));
    magFond.setAttribute("x", xb.toFixed(1));
    magFond.setAttribute("y", r.ly(0.02).toFixed(1));
    magFond.setAttribute("width", (xh - xb).toFixed(1));
    magFond.setAttribute("height", (r.ly(0.005) - r.ly(0.02)).toFixed(1));
    const ie = CONTACTEURS[etat.km];
    const ic = 10 * ie;
    const xc = r.lx(ic);
    contacteur.setAttribute("d", "M" + xc.toFixed(1) + " " + r.y + "V" + (r.y + r.h));
    const dem = DEMARRAGES[etat.dem];
    const xd = r.lx(dem.id);
    const yd = r.ly(dem.td);
    losange.setAttribute("d", "M" + xd.toFixed(1) + " " + (yd - 8).toFixed(1) + "l8 8 -8 8 -8 -8z");
    const xk = r.lx(dem.k * dem.id);
    const yk = r.ly(0.01);
    croix.setAttribute("d", "M" + (xk - 7).toFixed(1) + " " + (yk - 7).toFixed(1) + "l14 14M" + (xk + 7).toFixed(1) + " " + (yk - 7).toFixed(1) + "l-14 14");
    const conflit = etat.mode === 0 && ic < 1.2 * etat.im;
    zone.innerHTML = conflit
      ? '<rect x="' + xc.toFixed(1) + '" y="' + r.y + '" width="' + Math.max(2, xh - xc).toFixed(1) + '" height="' + r.h + '" fill="url(#cs-co-hachures)"/>'
      : "";
    const pr = positionEtiquette(r, rel, 400);
    etiquettes.innerHTML =
      texte(pr.x, pr.y, (etat.mode === 0 ? "relais, " : "thermique, ") + classe.nom, ' font-weight="700"') +
      texte(xh + 6, r.ly(0.012), "magnétique") +
      texte(Math.min(xc + 5, r.x + r.l - 110), r.y + 16, "contacteur " + ie + " A") +
      texte(Math.min(xc + 5, r.x + r.l - 110), r.y + 30, "coupe " + ic + " A") +
      texte(xd + 10, yd - 8, "démarrage");
    if (valeurs) {
      const bD = rel.bande(dem.id);
      const okRel = dem.td < bD.tMin;
      const okMag = dem.k * dem.id < 0.8 * etat.im;
      const eq = limitation(etat.iq * 1000, LIM.Q4).e;
      const kc = 10000 * Math.pow(ie / 40, 2);
      valeurs.maj({
        co: "entre " + courant(api, 0.8 * etat.im) + " et " + courant(api, 1.2 * etat.im) + ", où la courbe " + (etat.mode === 0 ? "du relais" : "du thermique") + " rencontre la bande du magnétique",
        km:
          etat.mode === 1
            ? "sans objet : le disjoncteur moteur coupe lui-même les surcharges, le contacteur ne coupe que des courants de service"
            : conflit
              ? "insuffisant : " + ic + " A pour " + courant(api, 1.2 * etat.im) + " à couper au plus, zone hachurée"
              : "suffisant : " + ic + " A au moins égal à " + courant(api, 1.2 * etat.im),
        dem:
          (okRel ? "relais : passe, " : "relais : déclenche, ") + nb(api, dem.td, 0) + " s pour " + duree(api, bD.tMin) + " au plus tôt ; " +
          (okMag ? "magnétique : passe, " : "magnétique : risque, ") + "première crête " + nb(api, dem.k * dem.id, 0) + " A équivalents pour " + nb(api, 0.8 * etat.im, 0) + " A",
        t2: energie(api, eq) + " traversants pour " + energie(api, kc) + " de soudure légère supposée : " + (eq <= kc ? "type 2 possible, à confirmer par table" : "type 2 non atteint, contacteur plus gros ou protection plus limitante"),
      });
    }
    lecture();
  }

  const poignee = api.sim.poignee(svg, {
    type: "segment",
    de: { x: r.lx(10), y: r.y + r.h },
    a: { x: r.lx(20000), y: r.y + r.h },
    min: 1,
    max: Math.log10(20000),
    pas: 0.01,
    valeur: Math.log10(etat.i),
    libelle: "Courant lu sur les courbes",
    diffuserAuDepart: false,
    format: (m) => "I = " + courant(api, Math.pow(10, m.valeur)),
    rappel(m) {
      etat.i = Math.pow(10, m.valeur);
      lecture();
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-coord-curseurs",
    [
      { id: "mode", libelle: "Protection contre les surcharges", min: 0, max: 1, pas: 1, valeur: etat.mode, format: (v) => (Math.round(v) ? "thermique du disjoncteur moteur" : "relais séparé agissant sur le contacteur") },
      { id: "classe", libelle: "Classe de déclenchement", min: 0, max: 2, pas: 1, valeur: etat.classe, format: (v) => CLASSES[Math.round(v)].nom },
      { id: "ir", libelle: "Réglage Ir", min: 25, max: 45, pas: 0.5, valeur: etat.ir, unite: "A", chiffres: 1 },
      { id: "im", libelle: "Seuil magnétique Im", min: 200, max: 900, pas: 10, valeur: etat.im, format: (v) => Math.round(v) + " A" },
      { id: "km", libelle: "Calibre du contacteur Ie", min: 0, max: CONTACTEURS.length - 1, pas: 1, valeur: etat.km, format: (v) => CONTACTEURS[Math.round(v)] + " A" },
      { id: "dem", libelle: "Démarrage", min: 0, max: 1, pas: 1, valeur: etat.dem, format: (v) => DEMARRAGES[Math.round(v)].nom },
      { id: "iq", libelle: "Courant de court-circuit Iq", min: 1, max: 12, pas: 0.01, valeur: etat.iq, unite: "kA", chiffres: 2 },
    ],
    (v) => {
      etat.mode = Math.round(v.mode);
      etat.classe = Math.round(v.classe);
      etat.ir = v.ir;
      etat.im = v.im;
      etat.km = Math.round(v.km);
      etat.dem = Math.round(v.dem);
      etat.iq = v.iq;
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

/** Fenêtres de temps de deux ou trois niveaux, pour les corrections visuelles. */
function dessinFenetres(lignes) {
  const x = (t) => 140 + t * 2.2;
  let d = TRAITS + ' stroke-width="1.3"><path d="M140 ' + (40 + lignes.length * 50) + 'H700"/>';
  for (let k = 0; k <= 250; k += 50) d += '<path d="M' + x(k) + " " + (40 + lignes.length * 50) + 'v6"/>';
  lignes.forEach((l, i) => {
    const y = 40 + i * 50;
    d += '<rect x="' + x(l.de) + '" y="' + (y - 8) + '" width="' + (x(l.a) - x(l.de)) + '" height="16" rx="3" stroke-width="2"' + (l.tirets ? ' stroke-dasharray="5 3"' : "") + "/>";
  });
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  lignes.forEach((l, i) => {
    const y = 40 + i * 50;
    d += texte(16, y + 4, l.nom) + texte(x(l.a) + 8, y + 4, l.de + " à " + l.a + " ms" + (l.note ? " : " + l.note : ""));
  });
  for (let k = 0; k <= 250; k += 50) d += texte(x(k) - 8, 60 + lignes.length * 50, String(k));
  d += texte(520, 78 + lignes.length * 50, "temps depuis le défaut, ms");
  d += "</g>";
  return { viewBox: "0 0 760 " + (90 + lignes.length * 50), dessin: d };
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-energie-temporisation",
      titre: "Énergie imposée par une temporisation",
      niveau: "fondamental",
      enonce:
        "<p>L'arrivée d'un tableau est réglée en court retard à $t_{sd} = 0{,}2\\ \\mathrm{s}$, fenêtre $[t_{sd} - 0{,}02\\ ;\\ t_{sd} + 0{,}04]$, instantané désactivé. Un défaut franc de $3444\\ \\mathrm{A}$ apparaît sur le jeu de barres. Quelle énergie $I^2 t$ les barres et l'arrivée supportent-elles au plus, en $\\mathrm{MA^2\\,s}$ ? Quelle section minimale de câble cuivre PR, $k = 143$, supporterait cette énergie ?</p>",
      valeur: (3444 * 3444 * 0.24) / 1e6,
      unite: "MA²s",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Énergie maximale",
      etapes: [
        { texte: "Le défaut dure au plus $t_{sd} + 0{,}04 = 0{,}24\\ \\mathrm{s}$." },
        { texte: "$I^2 t = 3444^2 \\times 0{,}24 = 11{,}86 \\times 10^6 \\times 0{,}24 = 2{,}85 \\times 10^6\\ \\mathrm{A^2\\,s}$." },
        { texte: "Section : $S \\geq \\sqrt{2{,}85 \\times 10^6}/143 = 1687/143 = 11{,}8\\ \\mathrm{mm^2}$." },
        { texte: "Avec l'instantané actif, $30\\ \\mathrm{ms}$ au plus : $0{,}36\\ \\mathrm{MA^2\\,s}$, huit fois moins.", note: "C'est le prix de la sélectivité chronométrique totale." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Énergie cumulée d'un défaut de barres",
          xTitre: "temps",
          xUnite: "s",
          yTitre: "I²t",
          yUnite: "MA²s",
          xMin: 0,
          xMax: 0.3,
          yMin: 0,
          yMax: 3.6,
          series: [{ id: "e", nom: "I²t pour 3444 A", couleur: "serie-1", fonction: (t) => (3444 * 3444 * t) / 1e6 }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([6, 4]);
            c.beginPath();
            c.moveTo(rr.versX(0.24), rr.boite.y + rr.boite.h);
            c.lineTo(rr.versX(0.24), rr.versY(2.847));
            c.lineTo(rr.boite.x, rr.versY(2.847));
            c.moveTo(rr.versX(0.03), rr.boite.y + rr.boite.h);
            c.lineTo(rr.versX(0.03), rr.versY(0.356));
            c.stroke();
            c.fillStyle = couleurs.texte;
            c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
            c.fillText("0,24 s : 2,85 MA²s", rr.versX(0.24) - 130, rr.versY(2.847) - 8);
            c.fillText("instantané, 30 ms : 0,36 MA²s", rr.versX(0.03) + 6, rr.versY(0.356) - 8);
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-escalier",
      titre: "Temporisation minimale d'un niveau supérieur",
      niveau: "fondamental",
      enonce:
        "<p>Un départ est réglé à $t_{sd} = 0{,}1\\ \\mathrm{s}$. L'arrivée en amont a la même fenêtre de tolérance, $[t_{sd} - 0{,}02\\ ;\\ t_{sd} + 0{,}04]$, et des crans de réglage de $0{,}05\\ \\mathrm{s}$. Quelle est la plus petite temporisation affichable sur l'arrivée qui garantisse la sélectivité chronométrique, en secondes ?</p>",
      valeur: 0.2,
      unite: "s",
      tolerance: 0.001,
      chiffres: 2,
      libelleChamp: "Temporisation de l'arrivée",
      etapes: [
        { texte: "Fenêtre du départ : $0{,}08$ à $0{,}14\\ \\mathrm{s}$ ; il a coupé au plus tard à $0{,}14\\ \\mathrm{s}$." },
        { texte: "Condition : $t_{sd,amont} - 0{,}02 \\gt 0{,}14$, soit $t_{sd,amont} \\gt 0{,}16\\ \\mathrm{s}$." },
        { texte: "Le cran $0{,}15\\ \\mathrm{s}$ donnerait une fenêtre commençant à $0{,}13\\ \\mathrm{s}$ : chevauchement. Le premier cran valable est $0{,}2\\ \\mathrm{s}$.", note: "Marge obtenue : $0{,}18 - 0{,}14 = 40\\ \\mathrm{ms}$." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const v = dessinFenetres([
          { nom: "arrivée 0,2 s", de: 180, a: 240, note: "valable" },
          { nom: "arrivée 0,15 s", de: 130, a: 190, tirets: true, note: "chevauche" },
          { nom: "départ 0,1 s", de: 80, a: 140 },
        ]);
        schemaCorrection(moteurApi, conteneur, v.viewBox, v.dessin, "Fenêtres de déclenchement : le cran 0,15 s chevauche la fenêtre du départ, le cran 0,2 s la laisse derrière lui.");
      },
    })
  );

  const TABLE = [
    [3.444, 10.2],
    [5, 13.0],
    [7, 18.1],
    [8.88, 24.4],
  ];
  const interp = 7 + ((20 - 18.1) / (24.4 - 18.1)) * (8.88 - 7);

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-limite-energetique",
      titre: "Limite de sélectivité énergétique tirée d'une table",
      niveau: "intermédiaire",
      enonce:
        "<p>Énergie traversante de $Q_4$ en fonction du courant présumé, valeurs supposées : $10{,}2\\ \\mathrm{kA^2\\,s}$ à $3{,}44\\ \\mathrm{kA}$, $13{,}0$ à $5\\ \\mathrm{kA}$, $18{,}1$ à $7\\ \\mathrm{kA}$, $24{,}4$ à $8{,}88\\ \\mathrm{kA}$. L'instantané de $Q_1$ ne réagit pas sous $20\\ \\mathrm{kA^2\\,s}$. Par interpolation linéaire, jusqu'à quel courant présumé la sélectivité énergétique est-elle assurée, en $\\mathrm{kA}$ ? Est-elle assurée aujourd'hui, et dans le cas futur de $8{,}88\\ \\mathrm{kA}$ ?</p>",
      valeur: interp,
      unite: "kA",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Limite de sélectivité",
      etapes: [
        { texte: "Le seuil de $20\\ \\mathrm{kA^2\\,s}$ est franchi entre $7\\ \\mathrm{kA}$, $18{,}1$, et $8{,}88\\ \\mathrm{kA}$, $24{,}4$." },
        { texte: "$I_s = 7 + \\dfrac{20 - 18{,}1}{24{,}4 - 18{,}1} \\times (8{,}88 - 7) = 7 + 0{,}3016 \\times 1{,}88 = 7{,}57\\ \\mathrm{kA}$." },
        { texte: "Aujourd'hui, $3{,}44\\ \\mathrm{kA} \\lt 7{,}57\\ \\mathrm{kA}$ : sélectivité totale. Demain, $8{,}88\\ \\mathrm{kA} \\gt 7{,}57\\ \\mathrm{kA}$ : partielle, si toute l'énergie traverse l'arrivée.", note: "Le modèle continu de la séance donne $7{,}62\\ \\mathrm{kA}$ : l'interpolation linéaire entre deux points de table est légèrement prudente ici." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Énergie traversante et seuil de l'amont",
          xTitre: "courant présumé",
          xUnite: "kA",
          yTitre: "I²t",
          yUnite: "kA²s",
          xMin: 3,
          xMax: 9.5,
          yMin: 0,
          yMax: 30,
          series: [
            {
              id: "t",
              nom: "table interpolée",
              couleur: "serie-1",
              fonction: (x) => {
                if (x < TABLE[0][0] || x > TABLE[TABLE.length - 1][0]) return NaN;
                for (let k = 0; k < TABLE.length - 1; k += 1) {
                  const [x0, y0] = TABLE[k];
                  const [x1, y1] = TABLE[k + 1];
                  if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
                }
                return NaN;
              },
            },
          ],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([7, 4]);
            c.beginPath();
            c.moveTo(rr.boite.x, rr.versY(20));
            c.lineTo(rr.boite.x + rr.boite.l, rr.versY(20));
            c.moveTo(rr.versX(interp), rr.boite.y + rr.boite.h);
            c.lineTo(rr.versX(interp), rr.versY(20));
            c.stroke();
            c.setLineDash([]);
            c.fillStyle = couleurs.texte;
            for (const [x, y] of TABLE) {
              c.beginPath();
              c.arc(rr.versX(x), rr.versY(y), 4, 0, Math.PI * 2);
              c.fill();
            }
            c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
            c.fillText("seuil 20 kA²s", rr.boite.x + 8, rr.versY(20) - 6);
            c.fillText("Is = 7,57 kA", rr.versX(interp) + 6, rr.versY(4));
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-logique",
      titre: "Gain de la sélectivité logique sur un défaut de barres",
      niveau: "intermédiaire",
      enonce:
        "<p>Trois niveaux : départ terminal instantané, départ temporisé à $0{,}1\\ \\mathrm{s}$, arrivée à $0{,}2\\ \\mathrm{s}$, fenêtres $[t - 0{,}02\\ ;\\ t + 0{,}04]$. On câble une sélectivité logique entre l'arrivée et le départ, avec $t_l = 0{,}05\\ \\mathrm{s}$. Pour un défaut de $3444\\ \\mathrm{A}$ sur le jeu de barres principal, quelle énergie traverse l'arrivée au plus avec la sélectivité logique, en $\\mathrm{MA^2\\,s}$ ? Dans quel rapport l'énergie est-elle réduite ?</p>",
      valeur: (3444 * 3444 * 0.09) / 1e6,
      unite: "MA²s",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Énergie avec sélectivité logique",
      etapes: [
        { texte: "Défaut sur les barres principales : le départ ne voit rien, n'envoie aucun ordre ; l'arrivée déclenche après $t_l$, au plus tard à $0{,}05 + 0{,}04 = 0{,}09\\ \\mathrm{s}$." },
        { texte: "$I^2 t = 3444^2 \\times 0{,}09 = 1{,}07\\ \\mathrm{MA^2\\,s}$." },
        { texte: "Sans sélectivité logique : $0{,}24\\ \\mathrm{s}$ et $2{,}85\\ \\mathrm{MA^2\\,s}$ ; rapport $0{,}24/0{,}09 = 2{,}67$.", note: "Pour un défaut en aval du départ, l'arrivée reçoit l'ordre et garde sa temporisation de $0{,}2\\ \\mathrm{s}$ en secours : la sélectivité est conservée." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const v = dessinFenetres([
          { nom: "arrivée, escalier", de: 180, a: 240, tirets: true, note: "2,85 MA²s" },
          { nom: "arrivée, logique", de: 30, a: 90, note: "1,07 MA²s" },
        ]);
        schemaCorrection(moteurApi, conteneur, v.viewBox, v.dessin, "Défaut sur le jeu de barres principal : la fenêtre de l'arrivée passe de 180 à 240 ms à 30 à 90 ms.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-depart-moteur",
      titre: "Seuil magnétique compatible avec le contacteur et le démarrage",
      niveau: "avancé",
      enonce:
        "<p>Variante du départ du compresseur : disjoncteur magnétique seul, à seuil $I_m$ réglable à $\\pm 20\\ \\%$, contacteur de $40\\ \\mathrm{A}$ capable de couper sans dommage $10\\,I_e = 400\\ \\mathrm{A}$, relais thermique séparé. Quel est le plus grand réglage $I_m$, en ampères, qui ne confie jamais au contacteur un courant qu'il ne sait pas couper ? Ce réglage est-il compatible avec un démarrage direct de $252\\ \\mathrm{A}$, première crête pleinement asymétrique, et avec le démarreur progressif à $100{,}8\\ \\mathrm{A}$ ?</p>",
      valeur: 400 / 1.2,
      unite: "A",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Réglage Im maximal",
      etapes: [
        { texte: "Sous la borne haute $1{,}2\\,I_m$, le magnétique peut ne pas agir et le relais ouvre alors le contacteur : il faut $1{,}2\\,I_m \\leq 400\\ \\mathrm{A}$." },
        { texte: "$I_m \\leq 400/1{,}2 = 333\\ \\mathrm{A}$, borne basse $0{,}8 \\times 333 = 267\\ \\mathrm{A}$." },
        { texte: "Démarrage direct : première crête $2\\sqrt2 \\times 252 = 713\\ \\mathrm{A}$, soit $504\\ \\mathrm{A}$ en efficace équivalent, au-dessus de $267\\ \\mathrm{A}$ : déclenchement intempestif probable. Il faudrait $0{,}8\\,I_m \\gt 504$, soit $I_m \\gt 630\\ \\mathrm{A}$ : incompatible." },
        { texte: "Démarreur progressif : $100{,}8\\ \\mathrm{A}$ sans asymétrie notable, très au-dessous de $267\\ \\mathrm{A}$ : compatible.", note: "Autre issue : un contacteur de $65\\ \\mathrm{A}$, qui coupe $650\\ \\mathrm{A}$, autorise $I_m = 520\\ \\mathrm{A}$." },
      ],
      visuelCorrection: correctionEtapes(
        ["contacteur : 1,2 Im ≤ 400 A  →  Im ≤ 333 A", "borne basse : 0,8 × 333 = 267 A", "direct : 2 × 252 = 504 A équivalents > 267 A : refusé", "progressif : 100,8 A < 267 A : accepté", "ou contacteur 65 A : 650 A ≥ 1,2 × 520 = 624 A"],
        "Trois contraintes sur le même seuil magnétique."
      ),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "k6-diagnostic",
      titre: "Coupure générale après l'extension",
      niveau: "diagnostic",
      enonce:
        "<p>Après la mise en parallèle d'un second transformateur, un court-circuit franc aux bornes aval de $Q_4$ ouvre à la fois $Q_4$ et l'arrivée $Q_1$. Le journal du déclencheur de $Q_1$ indique \"instantané\" et un courant de $8{,}2\\ \\mathrm{kA}$ ; $Q_4$ a un pouvoir de coupure de $10\\ \\mathrm{kA}$ et coupe bien. Quelles affirmations sont exactes ?</p>",
      options: [
        { texte: "Le défaut dépasse la limite de sélectivité énergétique de l'association, de l'ordre de $7{,}6\\ \\mathrm{kA}$ : l'énergie traversante de $Q_4$ a dépassé le seuil de l'instantané de $Q_1$.", juste: true },
        { texte: "La temporisation de court retard de $Q_1$ est trop courte et doit être allongée." },
        { texte: "Désactiver l'instantané de $Q_1$ rétablirait la sélectivité, à condition que $Q_1$ et les barres supportent $8{,}2\\ \\mathrm{kA}$ pendant $0{,}14\\ \\mathrm{s}$, soit $I_{cw} \\geq 3{,}07\\ \\mathrm{kA}$ sur $1\\ \\mathrm{s}$.", juste: true },
        { texte: "Câbler une sélectivité logique entre $Q_1$ et $Q_4$ suffit." },
        { texte: "$Q_1$ a agi en filiation parce que le pouvoir de coupure de $Q_4$ était dépassé." },
      ],
      etapes: [
        { texte: "Le journal dit \"instantané\" : la temporisation de court retard n'a pas joué, l'allonger ne changerait rien." },
        { texte: "À $8{,}2\\ \\mathrm{kA}$, le modèle donne $I^2 t_{Q4} \\approx 22\\ \\mathrm{kA^2\\,s} \\gt 20$ : au-delà de la limite énergétique." },
        { texte: "Instantané désactivé : $Q_1$ attend $t_{sd}$, sélectivité par les temps ; énergie $8200^2 \\times 0{,}14 = 9{,}41\\ \\mathrm{MA^2\\,s}$, équivalente à $3{,}07\\ \\mathrm{kA}$ pendant $1\\ \\mathrm{s}$." },
        { texte: "Une sélectivité logique exige un déclencheur électronique en aval, capable d'émettre l'ordre : $Q_4$, disjoncteur moteur thermomagnétique, ne le peut pas. Et $10\\ \\mathrm{kA} \\gt 8{,}2\\ \\mathrm{kA}$ : pas de filiation.", note: "Autre correctif : une association plus limitante, choisie dans la table de sélectivité du constructeur." },
      ],
      visuelCorrection: correctionEtapes(
        ["journal : instantané  →  zone énergétique", "I²t(Q4, 8,2 kA) ≈ 22 kA²s > 20 kA²s", "correctif 1 : Ii désactivé si Icw ≥ 8,2 × √0,14 = 3,07 kA", "correctif 2 : association plus limitante, par table", "écarté : logique (Q4 non électronique), filiation (Icu 10 kA > 8,2 kA)"],
        "Diagnostic d'une perte de sélectivité dans la zone instantanée."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-filiation",
      titre: "Filiation et sélectivité",
      niveau: "conceptuel",
      enonce: "<p>Expliquez, sans calcul, pourquoi la filiation et la sélectivité sont partiellement antagonistes, et dans quelle plage de courants elles s'excluent.</p>",
      motsCles: [["limit", "aide", "accompagn"], ["amont s'ouvre", "les deux", "deux appareils", "ouvre aussi", "simultan"], ["pouvoir de coupure", "icu"], ["selectivite perdue", "perte", "plus selectif", "pas selectif"]],
      minimum: 3,
      exemple: "Deux ou trois phrases : rôle de l'amont, plage concernée, conséquence.",
      etapes: [
        { texte: "En filiation, l'amont limite le courant pour aider l'aval à couper un courant supérieur à son pouvoir de coupure : il participe à la coupure." },
        { texte: "La sélectivité exige au contraire que l'amont reste fermé pour un défaut en aval de l'aval." },
        { texte: "Pour les courants supérieurs au pouvoir de coupure de l'aval, l'amont s'ouvre forcément : la sélectivité est perdue dans cette plage, sauf association garantie en sélectivité renforcée par le constructeur.", note: "C'est pourquoi le projet fil rouge choisit des pouvoirs de coupure de $10\\ \\mathrm{kA}$ partout et n'utilise pas la filiation." },
      ],
      visuelCorrection: correctionEtapes(
        ["filiation : l'amont limite et coupe avec l'aval", "sélectivité : l'amont reste fermé", "I > Icu aval : l'amont doit s'ouvrir", "donc sélectivité perdue au-delà de Icu aval"],
        "Deux exigences opposées sur le rôle de l'amont."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz
   -------------------------------------------------------------------------- */

function dessinQuizFenetres() {
  const x = (t) => 120 + t * 2;
  let d = TRAITS + ' stroke-width="1.4"><path d="M120 236H640"/>';
  for (let k = 0; k <= 250; k += 50) d += '<path d="M' + x(k) + ' 236v6"/>';
  d += '<rect x="' + x(0) + '" y="192" width="' + (x(20) - x(0)) + '" height="16" rx="3" stroke-width="2"/>';
  d += '<rect x="' + x(80) + '" y="132" width="' + (x(140) - x(80)) + '" height="16" rx="3" stroke-width="2"/>';
  d += '<rect x="' + x(130) + '" y="72" width="' + (x(190) - x(130)) + '" height="16" rx="3" stroke-width="2"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(16, 204, "QC 0 à 20 ms") + texte(16, 144, "QB 80 à 140 ms") + texte(16, 84, "QA 130 à 190 ms");
  for (let k = 0; k <= 250; k += 50) d += texte(x(k) - 8, 256, String(k));
  d += texte(470, 276, "temps, ms") + "</g>";
  return d;
}

const VISUELS_QUIZ = [
  etapes(["chronométrique : l'amont attend plus longtemps", "logique : chaque niveau sans ordre coupe après tl", "défaut proche de la source coupé vite"], "Sélectivité logique."),
  etapes(["bande du 20 A courbe C : 100 à 200 A", "court-circuit franc : plusieurs centaines d'ampères", "au-delà de 100 A : les deux peuvent couper"], "Sélectivité ampèremétrique partielle."),
  etapes(["aval : fenêtre 0,18 à 0,24 s", "amont : tsd - 0,02 > 0,24  →  tsd > 0,26 s", "premier cran : 0,3 s"], "Escalier chronométrique."),
  etapes(["répulsion des contacts avant la crête", "arc : courant forcé vers zéro en quelques ms", "énergie traversante < seuil de l'amont"], "Sélectivité énergétique."),
  etapes(["durée maximale : 0,3 + 0,04 = 0,34 s", "I²t = 5000² × 0,34", "= 8,5 MA²s"], "Énergie de barres."),
  etapes(["amont limiteur, association essayée", "aval de Icu inférieur à Icc", "sélectivité perdue au-delà de Icu aval"], "Filiation."),
  () => {
    const v = dessinFenetres([
      { nom: "QA", de: 130, a: 190, note: "commence trop tôt" },
      { nom: "QB", de: 80, a: 140 },
      { nom: "QC", de: 0, a: 20 },
    ]);
    return { ...v, legende: "QA peut déclencher dès 130 ms, avant la fin de la fenêtre de QB à 140 ms." };
  },
  etapes(["Ie ≥ 40 × √(24,4 / 10)", "= 40 × 1,562 = 62,5 A", "calibre normalisé : 65 A"], "Contacteur pour le type 2."),
  etapes(["fil coupé : l'amont ne reçoit plus d'ordre", "il déclenche après tl pour tout défaut aval", "sécurité conservée, sélectivité perdue"], "Fil pilote coupé."),
  etapes(["tl - 0,02 > 0,025 s", "tl > 45 ms", "cran de 10 ms : tl = 50 ms"], "Temps d'attente logique."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Quelle technique permet de couper rapidement un défaut proche de la source à chaque niveau d'une cascade, sans perdre la sélectivité ?</p>",
        options: ["Sélectivité chronométrique", "Sélectivité ampèremétrique", "Sélectivité logique", "Filiation"],
        bonnes: [2],
        explication: "En sélectivité logique, un déclencheur qui ne reçoit pas d'ordre d'attente coupe après $t_l$, le même court temps à tous les niveaux.",
        resume: "Sélectivité logique",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Deux disjoncteurs modulaires de $20\\ \\mathrm{A}$ et $16\\ \\mathrm{A}$, courbe C, en cascade, sont sélectifs pour tout court-circuit.</p>",
        reponse: false,
        explication: "Au-delà de $5 \\times 20 = 100\\ \\mathrm{A}$, le $20\\ \\mathrm{A}$ peut agir instantanément lui aussi.",
        resume: "Calibres différents",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Un départ est temporisé à $0{,}2\\ \\mathrm{s}$, fenêtre $[t - 0{,}02\\ ;\\ t + 0{,}04]$. Temporisation minimale de l'amont, crans de $0{,}05\\ \\mathrm{s}$, en secondes ?</p>",
        valeur: 0.3,
        unite: "s",
        tolerance: 0.001,
        explication: "Il faut $t_{sd} - 0{,}02 \\gt 0{,}24$, soit $t_{sd} \\gt 0{,}26\\ \\mathrm{s}$ : premier cran $0{,}3\\ \\mathrm{s}$.",
        resume: "Escalier",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Pourquoi un disjoncteur aval limiteur peut-il être sélectif avec un amont dont le seuil instantané est dépassé ?</p>",
        motsCles: [["limit", "repulsion", "avant la crete"], ["energie", "i2t", "i²t"], ["seuil", "non-declenchement", "inferieur", "sous"]],
        minimum: 2,
        explication: "Il coupe avant la crête : l'énergie qu'il laisse passer reste sous l'énergie de non-déclenchement de l'amont, qui ne réagit pas à une impulsion trop brève.",
        resume: "Limitation",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Défaut de $5\\ \\mathrm{kA}$ sur des barres protégées par un court retard à $t_{sd} = 0{,}3\\ \\mathrm{s}$, tolérance haute $+0{,}04\\ \\mathrm{s}$. Énergie maximale, en $\\mathrm{MA^2\\,s}$ ?</p>",
        valeur: 8.5,
        unite: "MA²s",
        tolerance: 0.01,
        explication: "$5000^2 \\times 0{,}34 = 8{,}5 \\times 10^6\\ \\mathrm{A^2\\,s}$.",
        resume: "Énergie de barres",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Quelles affirmations sur la filiation sont exactes ?</p>",
        options: [
          { texte: "Elle doit figurer dans une table du constructeur", juste: true },
          { texte: "L'amont doit être limiteur", juste: true },
          { texte: "Elle préserve toujours la sélectivité" },
          { texte: "Elle autorise un aval de pouvoir de coupure inférieur au courant présumé", juste: true },
        ],
        multiple: true,
        explication: "La filiation repose sur la limitation de l'amont, prouvée par essai ; elle fait perdre la sélectivité au-delà du pouvoir de coupure de l'aval.",
        resume: "Filiation",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Sur ce chronogramme de fenêtres de déclenchement, où la sélectivité chronométrique est-elle compromise ?</p>",
        consigne: "Cliquez sur la zone.",
        viewBox: "0 0 660 290",
        dessin: dessinQuizFenetres(),
        zones: [
          { x: 112, y: 182, largeur: 56, hauteur: 36, etiquette: "fenêtre de QC" },
          { x: 168, y: 140, largeur: 110, hauteur: 70, etiquette: "entre QC et QB" },
          { x: 372, y: 64, largeur: 36, hauteur: 92, etiquette: "entre QB et QA", juste: true },
        ],
        explication: "La fenêtre de QA commence à $130\\ \\mathrm{ms}$, avant la fin de celle de QB, $140\\ \\mathrm{ms}$ : chevauchement de $10\\ \\mathrm{ms}$.",
        resume: "Chevauchement",
      },
      {
        type: "qcm",
        enonce: repere(7) + "<p>Modèle de la séance : soudure légère à $10\\ \\mathrm{kA^2\\,s} \\times (I_e/40\\ \\mathrm{A})^2$. L'énergie traversante au courant $I_q$ vaut $24{,}4\\ \\mathrm{kA^2\\,s}$. Plus petit contacteur parmi ceux-ci pour un type 2 ?</p>",
        options: ["40 A", "50 A", "65 A", "80 A"],
        bonnes: [2],
        explication: "$I_e \\geq 40\\sqrt{24{,}4/10} = 62{,}5\\ \\mathrm{A}$ : le $65\\ \\mathrm{A}$, avec $26{,}4\\ \\mathrm{kA^2\\,s}$.",
        resume: "Type 2",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>Si le fil pilote d'une sélectivité logique est coupé, l'amont ne déclenche plus pour les défauts en aval.</p>",
        reponse: false,
        explication: "Sans ordre d'attente, l'amont déclenche après $t_l$ : la sécurité est conservée, c'est la sélectivité qui est perdue.",
        resume: "Fil pilote",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Un départ sans sortie logique coupe en $25\\ \\mathrm{ms}$ au plus. Tolérance basse de l'amont $0{,}02\\ \\mathrm{s}$, crans de $10\\ \\mathrm{ms}$. Plus petit $t_l$, en millisecondes ?</p>",
        valeur: 50,
        unite: "ms",
        tolerance: 0.001,
        explication: "$t_l - 20 \\gt 25$, soit $t_l \\gt 45\\ \\mathrm{ms}$ : cran $50\\ \\mathrm{ms}$.",
        resume: "Temps d'attente",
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
      { categorie: "Définition", question: "Qu'est-ce que la sélectivité entre deux protections en série ?", reponse: "Pour un défaut en aval de l'aval, seule l'aval s'ouvre : $t_{max,aval}(I) \\lt t_{min,amont}(I)$ jusqu'au court-circuit maximal au point de l'aval." },
      { categorie: "Définition", question: "Totale ou partielle ?", reponse: "Totale si la condition tient jusqu'à $I_{cc,max}$ au point de l'aval ; partielle sinon, jusqu'à la limite de sélectivité $I_s$." },
      { categorie: "Ampèremétrique", question: "Sur quoi repose-t-elle et quand marche-t-elle ?", reponse: "Sur les seuils ; totale si le défaut maximal en aval reste sous la borne basse du seuil amont, typiquement au bout d'un câble long." },
      { categorie: "Chronométrique", question: "Condition et coût ?", reponse: "$t_{sd,amont} - \\delta_- \\gt t_{max,aval}$ ; coût : $I_{cc}^2(t_{sd} + \\delta_+)$ sur barres et câbles, et tenue $I_{cw}$ de l'amont." },
      { categorie: "Énergétique", question: "Principe ?", reponse: "L'aval limiteur coupe avant la crête ; son énergie traversante reste sous l'énergie de non-déclenchement de l'instantané amont. Limite donnée par les tables du constructeur." },
      { categorie: "Logique", question: "Comment fonctionne la sélectivité logique ?", reponse: "Chaque déclencheur qui voit le défaut envoie un ordre d'attente à l'amont ; sans ordre reçu, il coupe après $t_l$ ; avec ordre, il garde sa temporisation de secours." },
      { categorie: "Logique", question: "Fil pilote coupé ?", reponse: "L'amont ne reçoit plus l'ordre et coupe après $t_l$ : sécurité conservée, sélectivité perdue. D'où la surveillance du fil." },
      { categorie: "Filiation", question: "Qu'autorise la filiation, et à quel prix ?", reponse: "Un aval de $I_{cu}$ inférieur au courant présumé, grâce à la limitation de l'amont, par association essayée ; perte de sélectivité au-delà du $I_{cu}$ aval." },
      { categorie: "Départ moteur", question: "Types 1 et 2 ?", reponse: "Type 1 : pas de danger après $I_q$, détérioration du démarreur admise. Type 2 : aucun dommage sauf légère soudure séparable, redémarrage après inspection." },
      { categorie: "Départ moteur", question: "Qu'est-ce que le courant d'intersection ?", reponse: "Le courant où la courbe du relais croise celle de la protection contre les courts-circuits ; le contacteur doit couper tous les courants que le relais peut lui confier, jusqu'à $1{,}2\\,I_m$ avec un magnétique seul." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["logique : coupure au plus tard tl + 0,04 = 0,09 s", "I²t = 4000² × 0,09", "= 1,44 MA²s"], "Énergie avec sélectivité logique."),
  etapes(["type 2 : aucun dommage", "sauf légère soudure facilement séparable", "redémarrage après inspection"], "Coordination de type 2."),
  etapes(["zone instantanée : temps < 10 ms", "les courbes ne départagent plus", "comparer les énergies I²t"], "Zone instantanée."),
  etapes(["|Z| = √(30² + 40²) = 50 mΩ", "Icc = 236,7 / 0,050", "= 4734 A"], "Somme complexe des impédances."),
  etapes(["pouvoir de coupure : courant maximal", "à l'origine du départ, bornes aval de l'appareil", "évolutions prévues de la source comprises"], "Courant maximal."),
  etapes(["q = PE / 2^N", "= 10 V / 65 536", "= 152,6 µV"], "Pas de quantification."),
  etapes(["Ud0 = 3√2 / π × U", "= 1,3505 × 400 V", "= 540,2 V"], "Pont PD3 à diodes."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Défaut de $4\\ \\mathrm{kA}$ sur un jeu de barres, sélectivité logique avec $t_l = 0{,}05\\ \\mathrm{s}$ et tolérance haute $+0{,}04\\ \\mathrm{s}$. Énergie maximale, en $\\mathrm{MA^2\\,s}$ ?</p>",
        valeur: (4000 * 4000 * 0.09) / 1e6,
        unite: "MA²s",
        tolerance: 0.01,
        explication: "$4000^2 \\times 0{,}09 = 1{,}44 \\times 10^6\\ \\mathrm{A^2\\,s}$.",
        resume: "Énergie en logique",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. En coordination de type 2, une légère soudure des contacts du contacteur, facilement séparable, est admise après le court-circuit d'essai.</p>",
        reponse: true,
        explication: "C'est la seule détérioration admise en type 2 ; le départ repart après inspection.",
        resume: "Type 2",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Dans la zone où l'aval et l'amont sont tous deux instantanés, que faut-il comparer pour conclure sur la sélectivité ?</p>",
        options: ["Les calibres", "Les temps de déclenchement lus sur les courbes", "L'énergie traversante de l'aval et l'énergie de non-déclenchement de l'amont", "Les pouvoirs de coupure"],
        bonnes: [2],
        explication: "Sous $10\\ \\mathrm{ms}$, les courbes ne départagent plus ; la décision se fait sur les énergies, d'après les tables du constructeur.",
        resume: "Zone instantanée",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Au point de défaut, $\\sum R = 30\\ \\mathrm{m\\Omega}$ et $\\sum X = 40\\ \\mathrm{m\\Omega}$ par phase, $E = 236{,}7\\ \\mathrm{V}$. Courant de court-circuit triphasé, en ampères ?</p>",
        valeur: 236.7 / 0.05,
        unite: "A",
        tolerance: 0.01,
        explication: "$|\\underline{Z}| = \\sqrt{30^2 + 40^2} = 50\\ \\mathrm{m\\Omega}$ ; $I_{k3} = 236{,}7/0{,}050 = 4734\\ \\mathrm{A}$.",
        resume: "Méthode des impédances",
      },
      {
        type: "qcm",
        enonce: repere(4) + "<p>Cours précédent. À quel courant compare-t-on le pouvoir de coupure d'un appareil de départ ?</p>",
        options: [
          "Au courant de défaut minimal en bout de câble",
          "Au courant de court-circuit maximal à l'origine du départ, évolutions de la source comprises",
          "Au courant d'emploi multiplié par dix",
          "Au courant de court-circuit sur groupe électrogène",
        ],
        bonnes: [1],
        explication: "Le pouvoir de coupure doit couvrir le pire défaut que l'appareil puisse avoir à interrompre : juste en aval de ses bornes, source la plus forte.",
        resume: "Courant maximal",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Un convertisseur de $16$ bits a une pleine échelle de $10\\ \\mathrm{V}$. Pas de quantification, en microvolts ?</p>",
        valeur: (10 / 65536) * 1e6,
        unite: "µV",
        tolerance: 0.01,
        explication: "$q = PE/2^N = 10/65\\,536 = 152{,}6\\ \\mu\\mathrm{V}$.",
        resume: "Quantification",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Tension continue moyenne à vide d'un pont PD3 à diodes alimenté sous $400\\ \\mathrm{V}$ entre phases, en volts ?</p>",
        valeur: ((3 * Math.SQRT2) / Math.PI) * 400,
        unite: "V",
        tolerance: 0.01,
        explication: "$U_{d0} = \\dfrac{3\\sqrt2}{\\pi}\\,U = 1{,}3505 \\times 400 = 540{,}2\\ \\mathrm{V}$.",
        resume: "Pont PD3",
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
    titre: "Où en suis-je sur la coordination et la sélectivité ?",
  });
  if (auto) ressources.push(auto);
}
