/* ==========================================================================
   cours/stockage-d-energie-et-batteries/cours.js
   Stockage d'énergie et batteries : courbes de décharge selon la chimie, le
   régime et la température, estimation de l'état de charge par comptage et
   recalage, dispersion et équilibrage des cellules d'un module, semaine de
   stockage sur le site, exercices, quiz, cartes, révision espacée et
   auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* PHYSIQUE-DEBUT */

/* Chimies : tension à vide OCV(SOC) = E0 + a SOC - b exp(-SOC/c) + d exp(-(1 - SOC)/e),
   résistance effective en ohms.Ah à 25 °C, exposant de Peukert, perte de capacité au froid par kelvin. */
const CHIMIES = {
  lfp: { nom: "LFP", Unom: 3.2, Umin: 2.5, Umax: 3.65, R: 0.14, peukert: 1.0, E0: 3.22, a: 0.12, b: 0.7, c: 0.03, d: 0.15, e: 0.02, froid: 0.003, yMin: 2.4, yMax: 3.6 },
  nmc: { nom: "NMC", Unom: 3.65, Umin: 2.8, Umax: 4.2, R: 0.1, peukert: 1.0, E0: 3.45, a: 0.7, b: 0.45, c: 0.04, d: 0.05, e: 0.02, froid: 0.003, yMin: 2.6, yMax: 4.3 },
  plomb: { nom: "plomb", Unom: 2.0, Umin: 1.75, Umax: 2.4, R: 0.06, peukert: 1.15, E0: 1.95, a: 0.17, b: 0.1, c: 0.05, d: 0.0, e: 0.02, froid: 0.008, yMin: 1.6, yMax: 2.2 },
};

function ocv(ch, s) {
  const x = Math.min(1, Math.max(0, s));
  return ch.E0 + ch.a * x - ch.b * Math.exp(-x / ch.c) + ch.d * Math.exp(-(1 - x) / ch.e);
}

/** Décharge à régime constant c (en C) depuis la pleine charge, à la température T (°C).
    Énergie et capacité rapportées à la capacité nominale ; tension par cellule. */
function decharge(ch, c, T) {
  const Rt = ch.R * Math.exp(0.03 * (25 - T));
  const capT = 1 - ch.froid * Math.max(0, 25 - T);
  const capP = ch.peukert > 1 ? Math.min(1, Math.pow(0.05 / c, ch.peukert - 1)) : 1;
  const capDispo = Math.max(0.01, Math.min(1, capT * capP));
  const pts = [];
  const dq = 0.002;
  let q = 0;
  let E = 0;
  let Eocv = 0;
  while (q < 1.2) {
    const s = 1 - q / capDispo;
    const U = ocv(ch, s) - c * Rt;
    if (U < ch.Umin || s <= 0) break;
    pts.push({ q, U });
    E += U * dq;
    Eocv += ocv(ch, 1 - q) * dq;
    q += dq;
  }
  return { pts, q, E, eta: Eocv > 0 ? E / Eocv : 0, Umoy: q > 0 ? E / q : 0, duree: (q / c) * 60 };
}

const ENERGIE_REF = {};
function energieReference(cle) {
  if (ENERGIE_REF[cle] == null) ENERGIE_REF[cle] = decharge(CHIMIES[cle], 0.05, 25).E;
  return ENERGIE_REF[cle];
}

/** Estimation de l'état de charge par comptage sur quatorze jours : cycles de 20 à 85 %,
    charge de 9 h à 14 h, repos, décharge de 17 h à 7 h, repos ; recalages par la tension
    à vide une heure après le début de chaque repos, si la pente de la courbe le permet. */
function estimationSoc({ chimie, offset, gain, recalage, pleineCharge }) {
  const Q = 280;
  const dt = 1 / 60;
  let soc = 0.525;
  let est = 0.525;
  let Idech = (-0.65 * Q) / 14;
  const pts = [];
  const recal = [];
  let errMax = 0;
  for (let k = 0; k < 14 * 24 * 60; k += 1) {
    const t = k * dt;
    const j = Math.floor(t / 24 + 1e-9);
    const h = t - 24 * j;
    const complete = pleineCharge && j % 7 === 5;
    const haut = complete ? 1.0 : 0.85;
    let I = 0;
    if (h >= 9 && h < 14) I = ((haut - 0.2) * Q) / 5;
    else if (h >= 17 || h < 7) {
      if (Math.abs(h - 17) < dt / 2) Idech = (-(soc - 0.2) * Q) / 14;
      I = Idech;
    }
    soc = Math.min(1, Math.max(0, soc + (I * dt) / Q));
    est = Math.min(1, Math.max(0, est + ((I * (1 + gain) + offset) * dt) / Q));
    const uneHeureDeRepos = Math.abs(h - 15) < dt / 2 || Math.abs(h - 8) < dt / 2;
    if (recalage && uneHeureDeRepos && (chimie === "nmc" || soc > 0.95 || soc < 0.12)) {
      est = soc;
      recal.push({ t, soc });
    }
    if (complete && Math.abs(h - 14 + dt) < dt / 2) {
      est = 1;
      recal.push({ t, soc: 1 });
    }
    errMax = Math.max(errMax, Math.abs(est - soc));
    if (k % 10 === 0) pts.push({ t, soc, est });
  }
  return { pts, recal, errMax, errFin: est - soc };
}

/** Générateur pseudo-aléatoire reproductible et tirage gaussien. */
function generateur(graine) {
  let s = graine >>> 0;
  const uniforme = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  return () => {
    const u = Math.max(1e-12, uniforme());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * uniforme());
  };
}

/** Module de 16 cellules : capacités et états de charge dispersés, capacité échangeable entre butées. */
function moduleDisperse(graine, sigmaC, sigmaS) {
  const gauss = generateur(graine);
  const cellules = [];
  for (let i = 0; i < 16; i += 1) {
    const Q = 280 * (1 + sigmaC * Math.max(-2.5, Math.min(2.5, gauss())));
    const soc = Math.min(0.95, Math.max(0.05, 0.5 + sigmaS * Math.max(-2.5, Math.min(2.5, gauss()))));
    cellules.push({ Q, q: soc * Q });
  }
  const marges = cellules.map((c) => c.Q - c.q);
  const ajout = Math.min(...marges);
  const iPleine = marges.indexOf(ajout);
  const charges = cellules.map((c) => c.q);
  const qMin = Math.min(...charges);
  const iVide = charges.indexOf(qMin);
  const utileSans = qMin + ajout;
  const capacites = cellules.map((c) => c.Q);
  const utileAvec = Math.min(...capacites);
  const iFaible = capacites.indexOf(utileAvec);
  const ajoutMax = Math.max(...marges);
  const purge = marges.map((m) => ajoutMax - m);
  return { cellules, ajout, iPleine, iVide, utileSans, utileAvec, iFaible, purgeAh: purge.reduce((a, b) => a + b, 0), dureeH: (ajoutMax - ajout) / 0.1 };
}

/** Semaine claire du samedi au vendredi, en régime établi : production du cours précédent,
    consommation du site, batterie en autoconsommation. Puissances en kW, énergies en kWh. */
function semaine({ Enom, Pmax, eta, socMin, socMax }) {
  const dt = 0.05;
  const kDC = 0.97 * 0.97 * 0.985 * 0.99;
  const etaPcs = 0.975;
  const ec = Math.sqrt(eta);
  const ed = Math.sqrt(eta);
  const avecBatterie = Enom > 0.5;
  let E = Enom * socMin;
  let bilan = null;
  let serie = null;
  for (let tour = 0; tour < 3; tour += 1) {
    bilan = { pv: 0, conso: 0, injSans: 0, impSans: 0, inj: 0, imp: 0, charge: 0, decharge: 0, pertes: 0 };
    serie = [];
    for (let k = 0; k < (7 * 24) / dt; k += 1) {
      const t = k * dt + dt / 2;
      const jour = Math.floor(t / 24);
      const h = t - 24 * jour;
      const G = h > 6 && h < 18 ? 1000 * Math.pow(Math.sin((Math.PI * (h - 6)) / 12), 1.2) : 0;
      const Ta = 17 + 8 * Math.max(0, Math.sin((Math.PI * (h - 8)) / 12));
      const Tc = Ta + (23 / 800) * G;
      const pv = Math.min(90, Math.max(0, ((0.975 * 108.36 * G) / 1000) * (1 - 0.003 * (Tc - 25)) * kDC));
      const conso = jour >= 2 && h >= 7 && h < 17 ? 64.8 : 5;
      const net = pv - conso;
      let pb = 0;
      if (avecBatterie && net > 0) {
        const limite = (Enom * socMax - E) / (etaPcs * ec * dt);
        pb = Math.max(0, Math.min(net, Pmax, limite));
        E += pb * etaPcs * ec * dt;
        bilan.pertes += pb * (1 - etaPcs * ec) * dt;
        bilan.charge += pb * dt;
      } else if (avecBatterie && net < 0) {
        const limite = ((E - Enom * socMin) * etaPcs * ed) / dt;
        const pd = Math.max(0, Math.min(-net, Pmax, limite));
        pb = -pd;
        E -= (pd / (etaPcs * ed)) * dt;
        bilan.pertes += pd * (1 / (etaPcs * ed) - 1) * dt;
        bilan.decharge += pd * dt;
      }
      const reste = net - pb;
      bilan.pv += pv * dt;
      bilan.conso += conso * dt;
      bilan.injSans += Math.max(0, net) * dt;
      bilan.impSans += Math.max(0, -net) * dt;
      bilan.inj += Math.max(0, reste) * dt;
      bilan.imp += Math.max(0, -reste) * dt;
      if (k % 4 === 0) serie.push({ t, pv, conso, pb, soc: avecBatterie ? E / Enom : 0 });
    }
  }
  bilan.cycles = avecBatterie ? bilan.decharge / (etaPcs * ed) / (Enom * (socMax - socMin)) : 0;
  return { bilan, serie };
}

/* PHYSIQUE-FIN */

/* --------------------------------------------------------------------------
   Outils de dessin
   -------------------------------------------------------------------------- */

function svgEl(nom, attributs = {}) {
  const element = document.createElementNS(SVG_NS, nom);
  for (const [cle, valeur] of Object.entries(attributs)) element.setAttribute(cle, String(valeur));
  return element;
}

function f1(v) {
  return Number(v).toFixed(1);
}

function texte(x, y, contenu, options = "") {
  return '<text x="' + f1(x) + '" y="' + f1(y) + '"' + options + ">" + contenu + "</text>";
}

function texteC(x, y, contenu, options = "") {
  return texte(x, y, contenu, ' text-anchor="middle"' + options);
}

function marqueur(id) {
  return (
    '<marker id="' + id + '" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse">' +
    '<path d="M0 0 10 5 0 10Z" fill="currentColor"/></marker>'
  );
}

function hachures(id) {
  return (
    '<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">' +
    '<path d="M0 0V6" stroke="currentColor" stroke-width="1.6" fill="none"/></pattern>'
  );
}

const TRAITS = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const ECRITS = '<g fill="currentColor" stroke="none" font-family="ui-monospace, monospace" font-size="12">';

function chemin(points) {
  return points.map((p, i) => (i ? "L" : "M") + f1(p[0]) + " " + f1(p[1])).join("");
}

function dec(api, valeur, decimales) {
  return api.util.formaterDecimal(valeur, decimales);
}

function losange(x, y, r = 6) {
  return "M" + f1(x) + " " + f1(y - r) + "L" + f1(x + r) + " " + f1(y) + "L" + f1(x) + " " + f1(y + r) + "L" + f1(x - r) + " " + f1(y) + "Z";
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

function dessinEtapes(lignes, largeur = 720) {
  const hauteur = 30 + lignes.length * 22;
  return (
    TRAITS + ' stroke-width="1.4"><rect x="6" y="6" width="' + (largeur - 12) + '" height="' + (hauteur - 12) + '" rx="8"/></g>' +
    ECRITS + lignes.map((ligne, i) => texte(22, 32 + i * 22, ligne)).join("") + "</g>"
  );
}

function etapes(lignes, legende, largeur = 720) {
  return { viewBox: "0 0 " + largeur + " " + (30 + lignes.length * 22), dessin: dessinEtapes(lignes, largeur), legende };
}

function correctionEtapes(lignes, legende, largeur = 720) {
  return (conteneur, moteurApi) => {
    const v = etapes(lignes, legende, largeur);
    schemaCorrection(moteurApi, conteneur, v.viewBox, v.dessin, v.legende);
  };
}

function repere(index) {
  return '<span hidden data-q="' + index + '"></span>';
}

/** Repère cartésien dessiné en chaîne SVG : axes, graduations et titres. */
function axes(api, cadre, options) {
  const { X0, X1, Y0, Y1 } = cadre;
  const X = (v) => X0 + ((v - options.xMin) / (options.xMax - options.xMin)) * (X1 - X0);
  const Y = (v) => Y1 - ((v - options.yMin) / (options.yMax - options.yMin)) * (Y1 - Y0);
  let traits = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " " + Y0 + "V" + Y1 + "H" + X1 + '"/>';
  let grille = TRAITS + ' stroke-width="0.8" opacity="0.22">';
  let ecrits = "";
  for (let v = options.xMin; v <= options.xMax + 1e-9; v += options.xPas) {
    traits += '<path d="M' + f1(X(v)) + " " + Y1 + "v6" + '"/>';
    if (options.etiquettesX !== false) ecrits += texteC(X(v), Y1 + 20, dec(api, v, options.xDec || 0), ' font-size="11"');
  }
  for (let v = options.yMin; v <= options.yMax + 1e-9; v += options.yPas) {
    traits += '<path d="M' + X0 + " " + f1(Y(v)) + "h-6" + '"/>';
    if (v > options.yMin) grille += '<path d="M' + X0 + " " + f1(Y(v)) + "H" + X1 + '"/>';
    ecrits += texte(X0 - 10, Y(v) + 4, dec(api, v, options.yDec || 0), ' font-size="11" text-anchor="end"');
  }
  traits += "</g>";
  grille += "</g>";
  if (options.xTitre) ecrits += texte(X1, Y1 + 38, options.xTitre, ' font-size="11" text-anchor="end"');
  if (options.yTitre) ecrits += texte(X0 - 50, Y0 - 12, options.yTitre, ' font-size="11"');
  return { X, Y, dessin: grille + traits + ECRITS + ecrits + "</g>" };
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

/** Rangée de boutons ; un groupe exclusif se comporte comme des boutons radio. */
function rangeeBoutons(conteneur, definitions) {
  if (!conteneur) return [];
  conteneur.style.display = "flex";
  conteneur.style.flexWrap = "wrap";
  conteneur.style.gap = "0.5rem";
  conteneur.style.margin = "0.8rem 0";
  const boutons = [];
  for (const def of definitions) {
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "m-bouton secondaire";
    if (def.bascule || def.groupe) bouton.setAttribute("aria-pressed", def.actif ? "true" : "false");
    const surClic = () => {
      if (def.groupe) {
        for (const autre of boutons) if (autre.dataset.groupe === def.groupe) autre.setAttribute("aria-pressed", "false");
        bouton.setAttribute("aria-pressed", "true");
        def.action();
      } else if (def.bascule) {
        const actif = bouton.getAttribute("aria-pressed") !== "true";
        bouton.setAttribute("aria-pressed", actif ? "true" : "false");
        bouton.textContent = def.libelle + (actif ? " : oui" : " : non");
        def.action(actif);
      } else {
        def.action();
      }
    };
    if (def.groupe) bouton.dataset.groupe = def.groupe;
    bouton.textContent = def.bascule ? def.libelle + (def.actif ? " : oui" : " : non") : def.libelle;
    bouton.addEventListener("click", surClic);
    nettoyeurs.push(() => bouton.removeEventListener("click", surClic));
    conteneur.appendChild(bouton);
    boutons.push(bouton);
  }
  return boutons;
}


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


/* --------------------------------------------------------------------------
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireDecharge(racine, api);
  construireSoc(racine, api);
  construireEquilibrage(racine, api);
  construireSemaine(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #e-chimies-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"),
      { decalage: 0.05 }
    )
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

function construireDessinsStatiques(racine, api) {
  const schemas = [
    ["#d-intuition-figure svg", 1.8],
    ["#e-circuit-figure svg", 1.6],
    ["#e-architecture-figure svg", 2.2],
    ["#f-schema-principal svg", 2.6],
    ["#h-chaine-figure svg", 1.8],
  ];
  for (const [selecteur, d] of schemas) {
    const svg = racine.querySelector(selecteur);
    if (svg) ressources.push(api.dessiner(svg, { duree: d }));
  }
}

/* --------------------------------------------------------------------------
   C. Mini-test des prérequis
   -------------------------------------------------------------------------- */

function construireMinitest(racine, api) {
  if (!racine.querySelector("#c-minitest")) return;
  const cible = "#c-minitest";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-c1-energie",
      titre: "Énergie d'une cellule",
      niveau: "fondamental",
      enonce: "<p>Une cellule LFP de tension nominale $3{,}2\\ \\mathrm{V}$ a une capacité de $280\\ \\mathrm{Ah}$. Quelle énergie stocke-t-elle, en wattheures ?</p>",
      valeur: 896,
      unite: "Wh",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Énergie",
      etapes: [
        { texte: "Sous une tension presque constante, $W \\approx U\\,Q$ ; en volts et ampères-heures, le résultat est en wattheures." },
        { texte: "$W = 3{,}2 \\times 280 = 896\\ \\mathrm{Wh}$, soit $3{,}2\\ \\mathrm{MJ}$.", note: "La charge vaut $280 \\times 3600 = 1{,}008 \\times 10^6\\ \\mathrm{C}$ : le wattheure évite ces grands nombres." },
      ],
      visuelCorrection: correctionEtapes(["W = U × Q = 3,2 V × 280 Ah", "  = 896 Wh", "  = 896 × 3600 J = 3,23 MJ"], "Énergie d'une cellule."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-c2-cascade",
      titre: "Rendements en cascade",
      niveau: "fondamental",
      enonce: "<p>L'énergie traverse un convertisseur de rendement $98\\ \\%$, une batterie de rendement aller-retour $96\\ \\%$, puis à nouveau le convertisseur. Quel est le rendement global, en pour cent ?</p>",
      valeur: 98 * 0.96 * 0.98,
      unite: "%",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Rendement global",
      etapes: [
        { texte: "Étages successifs : $\\eta = \\prod_i \\eta_i = 0{,}98 \\times 0{,}96 \\times 0{,}98$." },
        { texte: "$\\eta = 0{,}922$, soit $92{,}2\\ \\%$.", note: "Le convertisseur, traversé deux fois, pèse ici autant que la batterie : $3{,}96\\ \\%$ de pertes contre $4\\ \\%$." },
      ],
      visuelCorrection: correctionEtapes(["η = 0,98 × 0,96 × 0,98", "  = 0,9220", "  = 92,2 %"], "Produit des rendements."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-c3-joule",
      titre: "Pertes Joule dans une cellule",
      niveau: "fondamental",
      enonce: "<p>Une cellule de résistance interne $0{,}5\\ \\mathrm{m\\Omega}$ débite $140\\ \\mathrm{A}$. Quelle puissance dissipe-t-elle, en watts ?</p>",
      valeur: 0.5e-3 * 140 * 140,
      unite: "W",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Puissance dissipée",
      etapes: [
        { texte: "$P = R\\,I^2 = 0{,}5 \\times 10^{-3} \\times 140^2$." },
        { texte: "$P = 0{,}5 \\times 10^{-3} \\times 19\\,600 = 9{,}8\\ \\mathrm{W}$.", note: "Pour $224$ cellules, $2{,}2\\ \\mathrm{kW}$ à évacuer : la climatisation d'une armoire de batteries en découle." },
      ],
      visuelCorrection: correctionEtapes(["P = R I² = 0,5e-3 × 140²", "  = 0,5e-3 × 19 600", "  = 9,8 W par cellule"], "Effet Joule."),
    })
  );
}

/* --------------------------------------------------------------------------
   E. Courbes de décharge
   -------------------------------------------------------------------------- */

function construireDecharge(racine, api) {
  const conteneur = racine.querySelector("#e-decharge-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 340",
    role: "img",
    "aria-label": "Tension d'une cellule en fonction de la charge restituée, pour la chimie, le régime et la température choisis",
  });
  conteneur.appendChild(svg);
  const etat = { cle: "lfp", c: 0.5, T: 25 };

  const valeurs = api.sim.valeurs("#e-decharge-valeurs", [
    { id: "capa", libelle: "Capacité restituée", unite: "%", decimales: 1 },
    { id: "energie", libelle: "Énergie restituée, rapportée à C/20 et 25 °C", unite: "%", decimales: 1 },
    { id: "eta", libelle: "Rendement de la décharge", unite: "%", decimales: 1 },
    { id: "umoy", libelle: "Tension moyenne", unite: "V", decimales: 3 },
    { id: "duree", libelle: "Durée de la décharge", unite: "min", decimales: 0 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const ch = CHIMIES[etat.cle];
    const pas = etat.cle === "plomb" ? 0.1 : 0.2;
    const rep = axes(api, { X0: 80, X1: 860, Y0: 30, Y1: 280 }, { xMin: 0, xMax: 100, xPas: 10, yMin: ch.yMin, yMax: ch.yMax, yPas: pas, yDec: 1, yTitre: "tension de cellule en V", xTitre: "charge restituée, % de la capacité nominale" });
    const d = decharge(ch, etat.c, etat.T);
    const ocvPts = [];
    for (let k = 0; k <= 200; k += 1) ocvPts.push([rep.X(k / 2), rep.Y(Math.max(ch.yMin, Math.min(ch.yMax, ocv(ch, 1 - k / 200))))]);
    const courbe = d.pts.map((p) => [rep.X(100 * p.q), rep.Y(Math.max(ch.yMin, Math.min(ch.yMax, p.U)))]);
    let s = rep.dessin;
    s += TRAITS + ' stroke-width="1.4" stroke-dasharray="6 5" opacity="0.75"><path d="' + chemin(ocvPts) + '"/></g>';
    s += TRAITS + ' stroke-width="1.2" stroke-dasharray="2 4"><path d="M80 ' + f1(rep.Y(ch.Umin)) + 'H860"/></g>';
    if (courbe.length > 1) s += '<path fill="none" stroke-width="3" stroke-linejoin="round" style="stroke: var(--serie-1)" d="' + chemin(courbe) + '"/>';
    s += ECRITS + texte(84, rep.Y(ch.Umin) - 6, "fin de décharge " + dec(api, ch.Umin, 2) + " V", ' font-size="11"');
    s += texte(856, 48, "chimie " + ch.nom + ", " + dec(api, etat.c, 2) + " C, " + dec(api, etat.T, 0) + " °C", ' font-size="11" text-anchor="end"') + "</g>";
    svg.innerHTML = s;
    if (valeurs) {
      valeurs.maj({
        capa: 100 * d.q,
        energie: (100 * d.E) / energieReference(etat.cle),
        eta: 100 * d.eta,
        umoy: d.Umoy,
        duree: d.duree,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-decharge-boutons"), [
    { libelle: "LFP", groupe: "chimie", actif: true, action: () => { etat.cle = "lfp"; rendre(); } },
    { libelle: "NMC", groupe: "chimie", actif: false, action: () => { etat.cle = "nmc"; rendre(); } },
    { libelle: "Plomb", groupe: "chimie", actif: false, action: () => { etat.cle = "plomb"; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-decharge-curseurs",
    [
      { id: "c", libelle: "Régime de décharge", min: 0.05, max: 3, pas: 0.05, valeur: 0.5, format: (v) => dec(api, v, 2) + " C" },
      { id: "T", libelle: "Température de la cellule", min: -20, max: 45, pas: 1, valeur: 25, format: (v) => dec(api, v, 0) + " °C" },
    ],
    (lues) => {
      etat.c = lues.c;
      etat.T = lues.T;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   E. Estimation de l'état de charge
   -------------------------------------------------------------------------- */

function construireSoc(racine, api) {
  const conteneur = racine.querySelector("#e-soc-vivant");
  if (!conteneur) return;
  const rep = axes(api, { X0: 80, X1: 860, Y0: 30, Y1: 270 }, { xMin: 0, xMax: 14, xPas: 1, yMin: 0, yMax: 100, yPas: 20, yTitre: "état de charge en %", xTitre: "temps en jours" });
  const svg = svgEl("svg", {
    viewBox: "0 0 900 320",
    role: "img",
    "aria-label": "État de charge réel et état de charge estimé par le BMS sur quatorze jours, avec les recalages",
  });
  svg.innerHTML =
    rep.dessin +
    TRAITS + ' stroke-width="1.4" opacity="0.85"><path data-role="reel" d=""/></g>' +
    '<path data-role="estime" fill="none" stroke-width="2.8" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    '<g data-role="recal" stroke="none" style="fill: var(--serie-2)"></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const etat = { chimie: "lfp", offset: 0.5, gain: 0, recalage: true, pleineCharge: false };

  const valeurs = api.sim.valeurs("#e-soc-valeurs", [
    { id: "derive", libelle: "Dérive due au décalage, par jour", unite: "%", decimales: 2 },
    { id: "errmax", libelle: "Erreur maximale sur quatorze jours", unite: "%", decimales: 1 },
    { id: "errfin", libelle: "Erreur au quatorzième jour", unite: "%", decimales: 1 },
    { id: "recal", libelle: "Nombre de recalages", decimales: 0 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const r = estimationSoc(etat);
    const X = (t) => rep.X(t / 24);
    role("reel").setAttribute("d", chemin(r.pts.map((p) => [X(p.t), rep.Y(100 * p.soc)])));
    role("estime").setAttribute("d", chemin(r.pts.map((p) => [X(p.t), rep.Y(100 * p.est)])));
    role("recal").innerHTML = r.recal.map((p) => '<circle cx="' + f1(X(p.t)) + '" cy="' + f1(rep.Y(100 * p.soc)) + '" r="4"/>').join("");
    if (valeurs) {
      valeurs.maj({
        derive: (100 * etat.offset * 24) / 280,
        errmax: 100 * r.errMax,
        errfin: 100 * r.errFin,
        recal: r.recal.length,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-soc-boutons"), [
    { libelle: "LFP", groupe: "chimie", actif: true, action: () => { etat.chimie = "lfp"; rendre(); } },
    { libelle: "NMC", groupe: "chimie", actif: false, action: () => { etat.chimie = "nmc"; rendre(); } },
    { libelle: "Recalage par la tension à vide", bascule: true, actif: true, action: (actif) => { etat.recalage = actif; rendre(); } },
    { libelle: "Pleine charge chaque semaine", bascule: true, actif: false, action: (actif) => { etat.pleineCharge = actif; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-soc-curseurs",
    [
      { id: "offset", libelle: "Décalage du capteur de courant", min: -1, max: 1, pas: 0.05, valeur: 0.5, format: (v) => dec(api, v, 2) + " A" },
      { id: "gain", libelle: "Erreur de gain du capteur", min: -2, max: 2, pas: 0.1, valeur: 0, format: (v) => dec(api, v, 1) + " %" },
    ],
    (lues) => {
      etat.offset = lues.offset;
      etat.gain = lues.gain / 100;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   E. Dispersion et équilibrage d'un module de 16 cellules
   -------------------------------------------------------------------------- */

function construireEquilibrage(racine, api) {
  const conteneur = racine.querySelector("#e-equilibrage-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 330",
    role: "img",
    "aria-label": "Capacité et charge des seize cellules d'un module, cellules limitantes et effet de l'équilibrage",
  });
  conteneur.appendChild(svg);
  const etat = { graine: 20261219, sigmaC: 0.01, sigmaS: 0.05, equilibre: false };
  const Y0 = 40;
  const Y1 = 270;
  const VMAX = 320;
  const Y = (v) => Y1 - (v / VMAX) * (Y1 - Y0);

  const valeurs = api.sim.valeurs("#e-equilibrage-valeurs", [
    { id: "utile", libelle: "Capacité échangeable du module", format: (v) => v },
    { id: "perte", libelle: "Perte par rapport à 280 Ah", unite: "%", decimales: 1 },
    { id: "butees", libelle: "Cellules limitantes", format: (v) => v },
    { id: "purge", libelle: "Énergie dissipée par l'équilibrage", unite: "Wh", decimales: 0 },
    { id: "duree", libelle: "Durée de l'équilibrage à 0,1 A", unite: "h", decimales: 0 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const m = moduleDisperse(etat.graine, etat.sigmaC, etat.sigmaS);
    let s = TRAITS + ' stroke-width="1.4"><path d="M60 ' + Y0 + "V" + Y1 + 'H870"/>';
    let e = ECRITS;
    for (let v = 0; v <= 300; v += 50) {
      s += '<path d="M60 ' + f1(Y(v)) + 'h-6"/>';
      e += texte(50, Y(v) + 4, String(v), ' font-size="11" text-anchor="end"');
    }
    s += "</g>";
    e += texte(20, 26, "Ah", ' font-size="11"');
    s += TRAITS + ' stroke-width="1" stroke-dasharray="4 4" opacity="0.6"><path d="M60 ' + f1(Y(280)) + 'H870"/></g>';
    e += texte(866, Y(280) - 6, "280 Ah nominaux", ' font-size="10" text-anchor="end"');
    m.cellules.forEach((cel, i) => {
      const x = 84 + i * 49;
      const remplissage = etat.equilibre ? cel.Q : cel.q;
      s += '<rect x="' + x + '" y="' + f1(Y(remplissage)) + '" width="30" height="' + f1(Y1 - Y(remplissage)) + '" fill-opacity="0.75" style="fill: var(--serie-1)" stroke="none"/>';
      s += TRAITS + ' stroke-width="1.6"><rect x="' + x + '" y="' + f1(Y(cel.Q)) + '" width="30" height="' + f1(Y1 - Y(cel.Q)) + '"/></g>';
      if (!etat.equilibre) {
        s += TRAITS + ' stroke-width="1.6" stroke-dasharray="3 3"><path d="M' + (x - 4) + " " + f1(Y(cel.q + m.ajout)) + "h38" + '"/></g>';
      }
      e += texteC(x + 15, Y1 + 16, String(i + 1), ' font-size="10"');
    });
    const marque = (i, txt, haut) => texteC(84 + i * 49 + 15, haut ? Y(m.cellules[i].Q) - 8 : Y(m.cellules[i].Q) - 22, txt, ' font-size="10"');
    if (etat.equilibre) e += marque(m.iFaible, "plus faible", true);
    else e += marque(m.iPleine, "pleine d'abord", true) + marque(m.iVide, "vide d'abord", m.iVide !== m.iPleine);
    e += texte(60, 316, etat.equilibre ? "après équilibrage en haut de charge : toutes les cellules pleines ensemble" : "barres pleines : charge au départ ; tirets : niveau quand la première cellule est pleine", ' font-size="11"') + "</g>";
    svg.innerHTML = s + e;
    const utile = etat.equilibre ? m.utileAvec : m.utileSans;
    if (valeurs) {
      valeurs.maj({
        utile: dec(api, utile, 1) + " Ah, " + dec(api, (utile * 51.2) / 1000, 2) + " kWh",
        perte: 100 * (1 - utile / 280),
        butees: etat.equilibre ? "cellule " + (m.iFaible + 1) + ", la plus faible" : "pleine : " + (m.iPleine + 1) + " ; vide : " + (m.iVide + 1),
        purge: etat.equilibre ? m.purgeAh * 3.35 : 0,
        duree: etat.equilibre ? m.dureeH : 0,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-equilibrage-boutons"), [
    { libelle: "Équilibrage passif en haut de charge", bascule: true, actif: false, action: (actif) => { etat.equilibre = actif; rendre(); } },
    { libelle: "Nouveau tirage", action: () => { etat.graine += 1; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-equilibrage-curseurs",
    [
      { id: "sigmaC", libelle: "Dispersion des capacités, écart type", min: 0, max: 5, pas: 0.1, valeur: 1, format: (v) => dec(api, v, 1) + " %" },
      { id: "sigmaS", libelle: "Dispersion des états de charge, écart type", min: 0, max: 10, pas: 0.5, valeur: 5, format: (v) => dec(api, v, 1) + " %" },
    ],
    (lues) => {
      etat.sigmaC = lues.sigmaC / 100;
      etat.sigmaS = lues.sigmaS / 100;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   I. Semaine de stockage sur le site
   -------------------------------------------------------------------------- */

function construireSemaine(racine, api) {
  const conteneur = racine.querySelector("#i-semaine-vivant");
  if (!conteneur) return;
  const X0 = 80;
  const X1 = 860;
  const X = (t) => X0 + (t / 168) * (X1 - X0);
  const YP = (p) => 130 - (p / 100) * 100;
  const YS = (s) => 360 - s * 100;
  const jours = ["samedi", "dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi"];

  let fond = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " 30V230M" + X0 + " " + YP(0) + "H" + X1 + '"/><path d="M' + X0 + " 260V360H" + X1 + '"/>';
  let ecrits = "";
  for (let p = -100; p <= 100; p += 50) {
    fond += '<path d="M' + X0 + " " + f1(YP(p)) + 'h-6"/>';
    ecrits += texte(X0 - 10, YP(p) + 4, String(p), ' font-size="11" text-anchor="end"');
  }
  for (let s = 0; s <= 1.0001; s += 0.5) {
    fond += '<path d="M' + X0 + " " + f1(YS(s)) + 'h-6"/>';
    ecrits += texte(X0 - 10, YS(s) + 4, String(Math.round(s * 100)), ' font-size="11" text-anchor="end"');
  }
  for (let j = 0; j <= 7; j += 1) fond += '<path d="M' + f1(X(24 * j)) + ' 360v6"/>';
  fond += "</g>" + TRAITS + ' stroke-width="0.8" opacity="0.25">';
  for (let j = 1; j < 7; j += 1) fond += '<path d="M' + f1(X(24 * j)) + " 30V360" + '"/>';
  fond += "</g>";
  jours.forEach((nom, j) => {
    ecrits += texteC(X(24 * j + 12), 380, nom, ' font-size="11"');
  });
  ecrits += texte(X0 - 60, 20, "puissance en kW", ' font-size="11"') + texte(X0 - 60, 252, "SOC en %", ' font-size="11"');
  ecrits += texte(X1, 20, "charge de la batterie au-dessus de l'axe, décharge en dessous", ' font-size="10" text-anchor="end"');

  const svg = svgEl("svg", {
    viewBox: "0 0 900 390",
    role: "img",
    "aria-label": "Semaine claire du samedi au vendredi : production photovoltaïque, consommation du site, puissance et état de charge de la batterie",
  });
  svg.innerHTML =
    fond +
    '<path data-role="batterie" fill-opacity="0.35" stroke="none" style="fill: var(--serie-2)" d=""/>' +
    TRAITS + ' stroke-width="1.6"><path data-role="pv" d=""/></g>' +
    '<path data-role="conso" fill="none" stroke-width="2" stroke-dasharray="7 5" style="stroke: var(--serie-3)" d=""/>' +
    TRAITS + ' stroke-width="1" stroke-dasharray="2 4"><path data-role="fenetre" d=""/></g>' +
    '<path data-role="soc" fill="none" stroke-width="2.6" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    ECRITS + ecrits + "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const etat = { Enom: 200, Pmax: 100, eta: 0.95, socMin: 0.05, socMax: 0.95 };

  const valeurs = api.sim.valeurs("#i-semaine-valeurs", [
    { id: "imp", libelle: "Énergie importée, avec et sans batterie", format: (v) => v },
    { id: "inj", libelle: "Énergie injectée, avec et sans batterie", format: (v) => v },
    { id: "auto", libelle: "Autoconsommation de la production", format: (v) => v },
    { id: "autoprod", libelle: "Autoproduction de la consommation", format: (v) => v },
    { id: "cycles", libelle: "Cycles équivalents par semaine", decimales: 2 },
    { id: "pertes", libelle: "Pertes de stockage sur la semaine", unite: "kWh", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const { bilan, serie } = semaine(etat);
    const haut = serie.map((p) => [X(p.t), YP(Math.max(-100, Math.min(100, p.pb)))]);
    role("batterie").setAttribute("d", "M" + X0 + " " + YP(0) + chemin(haut).replace(/^M/, "L") + "L" + X1 + " " + YP(0) + "Z");
    role("pv").setAttribute("d", chemin(serie.map((p) => [X(p.t), YP(p.pv)])));
    role("conso").setAttribute("d", chemin(serie.map((p) => [X(p.t), YP(p.conso)])));
    role("soc").setAttribute("d", etat.Enom > 0.5 ? chemin(serie.map((p) => [X(p.t), YS(p.soc)])) : "");
    role("fenetre").setAttribute("d", "M" + X0 + " " + f1(YS(etat.socMin)) + "H" + X1 + "M" + X0 + " " + f1(YS(etat.socMax)) + "H" + X1);
    const pc = (x) => dec(api, (100 * x) / bilan.pv, 1) + " %";
    const pcc = (x) => dec(api, (100 * x) / bilan.conso, 1) + " %";
    if (valeurs) {
      valeurs.maj({
        imp: dec(api, bilan.imp, 0) + " kWh ; " + dec(api, bilan.impSans, 0) + " kWh",
        inj: dec(api, bilan.inj, 0) + " kWh ; " + dec(api, bilan.injSans, 0) + " kWh",
        auto: pc(bilan.pv - bilan.inj) + " ; " + pc(bilan.pv - bilan.injSans),
        autoprod: pcc(bilan.conso - bilan.imp) + " ; " + pcc(bilan.conso - bilan.impSans),
        cycles: bilan.cycles,
        pertes: bilan.pertes,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#i-semaine-boutons"), [
    { libelle: "Fenêtre de 5 à 95 %", groupe: "fenetre", actif: true, action: () => { etat.socMin = 0.05; etat.socMax = 0.95; rendre(); } },
    { libelle: "Fenêtre de 20 à 80 %", groupe: "fenetre", actif: false, action: () => { etat.socMin = 0.2; etat.socMax = 0.8; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#i-semaine-curseurs",
    [
      { id: "Enom", libelle: "Énergie nominale de la batterie", min: 0, max: 1000, pas: 10, valeur: 200, format: (v) => dec(api, v, 0) + " kWh" },
      { id: "Pmax", libelle: "Puissance du convertisseur", min: 10, max: 150, pas: 5, valeur: 100, format: (v) => dec(api, v, 0) + " kW" },
      { id: "eta", libelle: "Rendement aller-retour de la batterie", min: 85, max: 98, pas: 0.5, valeur: 95, format: (v) => dec(api, v, 1) + " %" },
    ],
    (lues) => {
      etat.Enom = lues.Enom;
      etat.Pmax = lues.Pmax;
      etat.eta = lues.eta / 100;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

/** Correction de K5 : de l'énergie nominale à l'autonomie. */
function visuelK5(conteneur, moteurApi) {
  const etages = [
    { nom: "nominale", v: 200.7 },
    { nom: "fenêtre 90 %", v: 180.6 },
    { nom: "fin de vie 80 %", v: 144.5 },
    { nom: "décharge 97,47 %", v: 140.8 },
    { nom: "PCS 97,5 %", v: 137.3 },
  ];
  const X = (v) => 200 + (v / 210) * 480;
  let s = TRAITS + ' stroke-width="1.4"><path d="M200 20V200"/></g>';
  let e = ECRITS;
  etages.forEach((et, i) => {
    const y = 30 + i * 32;
    s += '<rect x="200" y="' + y + '" width="' + f1(X(et.v) - 200) + '" height="20" fill-opacity="0.7" style="fill: var(--serie-1)"/>';
    e += texte(190, y + 15, et.nom, ' font-size="11" text-anchor="end"') + texte(X(et.v) + 8, y + 15, moteurApi.util.formaterDecimal(et.v, 1) + " kWh", ' font-size="11"');
  });
  e += texte(20, 214, "autonomie = 137,3 kWh / (20 + 0,5) kW = 6,70 h", ' font-size="12"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 760 226", s + e, "De l'énergie nominale à l'énergie rendue côté réseau, puis à l'autonomie.");
}

/** Correction de K6 : tensions des cellules au moment de l'arrêt. */
function visuelK6(conteneur, moteurApi) {
  const Y = (u) => 180 - ((u - 2.4) / 1.0) * 150;
  let s = TRAITS + ' stroke-width="1.4"><path d="M60 30V180H700"/></g>' + TRAITS + ' stroke-width="1" stroke-dasharray="3 3"><path d="M60 ' + f1(Y(2.5)) + 'H700"/></g>';
  let e = ECRITS + texte(54, Y(3.2) + 4, "3,2", ' font-size="10" text-anchor="end"') + texte(54, Y(2.5) + 4, "2,5", ' font-size="10" text-anchor="end"');
  for (let i = 0; i < 28; i += 1) {
    const u = i === 14 ? 2.5 : 3.22 + 0.01 * ((i * 7) % 3) / 2;
    const x = 70 + i * 22;
    s += '<rect x="' + x + '" y="' + f1(Y(u)) + '" width="14" height="' + f1(180 - Y(u)) + '" fill-opacity="' + (i === 14 ? "0.95" : "0.55") + '" style="fill: var(--serie-1)"/>';
  }
  s += TRAITS + ' stroke-width="1.2"><path d="M' + (70 + 14 * 22 + 7) + ' 44V' + f1(Y(2.5) - 6) + '"/></g>';
  e += texte(70 + 14 * 22 + 7, 38, "cellule 117", ' font-size="11" text-anchor="middle"');
  e += texte(60, 206, "une seule cellule en butée basse, les autres au milieu du plateau : capacité réduite ou déséquilibre,", ' font-size="11"');
  e += texte(60, 222, "pas une dérive du comptage, qui ferait arriver toutes les cellules ensemble en bas", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 740 232", s + e, "Tensions des cellules d'un rack, extrait autour de la cellule 117, au moment de l'arrêt.");
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-k1-module",
      titre: "Énergie d'un module",
      niveau: "fondamental",
      enonce: "<p>Un module associe $16$ cellules LFP de $3{,}2\\ \\mathrm{V}$ et $280\\ \\mathrm{Ah}$ en série. Quelle est son énergie nominale, en kilowattheures ?</p>",
      valeur: (16 * 3.2 * 280) / 1000,
      unite: "kWh",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Énergie $E_{nom}$",
      etapes: [
        { texte: "En série, $U = N_s U_{nom} = 16 \\times 3{,}2 = 51{,}2\\ \\mathrm{V}$, et la capacité reste $280\\ \\mathrm{Ah}$." },
        { texte: "$E_{nom} = 51{,}2 \\times 280 = 14\\,336\\ \\mathrm{Wh} = 14{,}34\\ \\mathrm{kWh}$.", note: "Contrôle : $16$ fois l'énergie d'une cellule, $16 \\times 0{,}896 = 14{,}34\\ \\mathrm{kWh}$." },
      ],
      visuelCorrection: correctionEtapes(["U = 16 × 3,2 = 51,2 V ; Q = 280 Ah", "E = 51,2 × 280 = 14 336 Wh", "  = 14,34 kWh"], "Série : tensions additionnées, capacité commune."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-k2-regime",
      titre: "Régime d'un rack",
      niveau: "fondamental",
      enonce: "<p>Un rack de $224$ cellules de $280\\ \\mathrm{Ah}$ en série, de tension nominale $716{,}8\\ \\mathrm{V}$, fournit $100\\ \\mathrm{kW}$ à son convertisseur. À quel régime travaille-t-il, en multiples de $C$ ?</p>",
      valeur: 100000 / 716.8 / 280,
      unite: "C",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Régime $c$",
      etapes: [
        { texte: "Courant : $I = P/U = 100\\,000/716{,}8 = 139{,}5\\ \\mathrm{A}$." },
        { texte: "Régime : $c = I/Q = 139{,}5/280 = 0{,}50\\ \\mathrm{h^{-1}}$, soit $0{,}50\\,C$.", note: "En fin de décharge, sous $627{,}2\\ \\mathrm{V}$, le même $100\\ \\mathrm{kW}$ exige $159{,}4\\ \\mathrm{A}$ et $0{,}57\\,C$ : on vérifie toujours la limite au bas de la plage de tension." },
      ],
      visuelCorrection: correctionEtapes(["I = 100 000 W / 716,8 V = 139,5 A", "c = 139,5 A / 280 Ah = 0,50 C", "à 627,2 V : 159,4 A, soit 0,57 C"], "Courant et régime."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-k3-utile",
      titre: "Énergie utile en fin de vie",
      niveau: "intermédiaire",
      enonce: "<p>Le rack de $200{,}7\\ \\mathrm{kWh}$ est exploité entre $5$ et $95\\ \\%$ d'état de charge. Quelle énergie utile, stockée dans ses cellules, offre-t-il quand son état de santé atteint $80\\ \\%$, en kilowattheures ?</p>",
      valeur: 200.704 * 0.9 * 0.8,
      unite: "kWh",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Énergie utile",
      etapes: [
        { texte: "$E_{utile} = E_{nom}\\,(SOC_{max} - SOC_{min})\\,SOH$." },
        { texte: "$E_{utile} = 200{,}7 \\times 0{,}90 \\times 0{,}80 = 144{,}5\\ \\mathrm{kWh}$.", note: "Neuve, $180{,}6\\ \\mathrm{kWh}$ : un dimensionnement fait sur l'énergie neuve ne tiendrait plus son objectif après quelques années." },
      ],
      visuelCorrection: correctionEtapes(["E_utile = 200,7 × (0,95 - 0,05) × 0,80", "       = 200,7 × 0,90 × 0,80", "       = 144,5 kWh"], "Fenêtre et vieillissement."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-k4-allerretour",
      titre: "Énergie rendue côté réseau",
      niveau: "intermédiaire",
      enonce: "<p>Le convertisseur a un rendement de $97{,}5\\ \\%$ dans chaque sens, la batterie un rendement aller-retour de $95\\ \\%$. La batterie absorbe $100\\ \\mathrm{kWh}$ côté réseau à midi. Combien en rend-elle côté réseau le soir, en kilowattheures, auxiliaires exclus ?</p>",
      valeur: 100 * 0.975 * 0.975 * 0.95,
      unite: "kWh",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Énergie rendue",
      etapes: [
        { texte: "$\\eta_{AA} = \\eta_{conv}^2\\,\\eta_{bat} = 0{,}975^2 \\times 0{,}95 = 0{,}903$." },
        { texte: "$E_{rendue} = 100 \\times 0{,}903 = 90{,}3\\ \\mathrm{kWh}$ ; $9{,}7\\ \\mathrm{kWh}$ sont partis en chaleur.", note: "Avec $0{,}5\\ \\mathrm{kW}$ d'auxiliaires pendant les six heures d'attente, il faudrait encore retirer $3\\ \\mathrm{kWh}$." },
      ],
      visuelCorrection: correctionEtapes(["η_AA = 0,975 × 0,95 × 0,975 = 0,903", "E_rendue = 100 × 0,903 = 90,3 kWh", "pertes : 9,7 kWh"], "Aller-retour côté réseau."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "bat-k5-autonomie",
      titre: "Autonomie de secours en fin de vie",
      niveau: "avancé",
      enonce: "<p>Le rack de $200{,}7\\ \\mathrm{kWh}$, en fin de vie à $SOH = 80\\ \\%$ et pleinement chargé à $95\\ \\%$, doit alimenter $20\\ \\mathrm{kW}$ de charges critiques pendant une coupure du réseau, plus $0{,}5\\ \\mathrm{kW}$ d'auxiliaires, climatisation et BMS, pris sur le tableau. Rendement de décharge de la batterie $97{,}47\\ \\%$, du convertisseur $97{,}5\\ \\%$, décharge jusqu'à $5\\ \\%$. Quelle autonomie, en heures ?</p>",
      valeur: (200.704 * 0.9 * 0.8 * Math.sqrt(0.95) * 0.975) / 20.5,
      unite: "h",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Autonomie",
      etapes: [
        { texte: "Énergie utile stockée dans les cellules : $200{,}7 \\times 0{,}90 \\times 0{,}80 = 144{,}5\\ \\mathrm{kWh}$." },
        { texte: "Énergie rendue côté tableau : $144{,}5 \\times 0{,}9747 \\times 0{,}975 = 137{,}3\\ \\mathrm{kWh}$." },
        { texte: "La puissance à fournir comprend les auxiliaires : $20 + 0{,}5 = 20{,}5\\ \\mathrm{kW}$." },
        { texte: "Autonomie : $137{,}3/20{,}5 = 6{,}70\\ \\mathrm{h}$, soit $6\\ \\mathrm{h}\\ 42\\ \\mathrm{min}$.", note: "Neuve, la même batterie tiendrait $8{,}37\\ \\mathrm{h}$. Si elle sert aussi à l'autoconsommation, elle n'est pas pleine au moment de la coupure : il faut une réserve d'état de charge, que le cours suivant fixera." },
      ],
      visuelCorrection: visuelK5,
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "bat-k6-diagnostic",
      titre: "Arrêt sur tension basse à SOC 38 %",
      niveau: "diagnostic",
      enonce: "<p>Un matin, le rack s'arrête sur une alarme de tension basse de la cellule 117 alors que le BMS affiche un état de charge de $38\\ \\%$. À l'instant de l'arrêt, sous $0{,}3\\,C$, toutes les autres cellules sont entre $3{,}22$ et $3{,}23\\ \\mathrm{V}$, la cellule 117 à $2{,}50\\ \\mathrm{V}$. Quelle hypothèse vérifier en premier ?</p>",
      options: [
        { texte: "La cellule 117 a une capacité réduite ou un état de charge très inférieur aux autres : déséquilibre ou cellule dégradée", juste: true },
        { texte: "Le comptage coulométrique a dérivé et l'état de charge réel du rack est proche de $5\\ \\%$" },
        { texte: "La température du rack est trop élevée" },
        { texte: "Le convertisseur a demandé un courant supérieur à la limite du BMS" },
      ],
      etapes: [
        { texte: "Une dérive du comptage laisserait toutes les cellules arriver ensemble en bas de leur courbe : elles seraient toutes basses, sous $3{,}0\\ \\mathrm{V}$. Ici, $223$ cellules sont au milieu du plateau." },
        { texte: "Une surintensité ou une surchauffe déclencheraient d'autres alarmes ; elles ne feraient pas plonger une seule cellule de $0{,}7\\ \\mathrm{V}$ sous les autres." },
        { texte: "Reste une cellule qui se vide avant les autres : capacité réduite, autodécharge anormale ou équilibrage défaillant. En série, elle limite tout le rack.", note: "Vérifications : écart des tensions en fin de charge, historique de l'équilibrage de son module, essai de capacité ; remplacement du module si la cellule s'écarte durablement." },
      ],
      visuelCorrection: visuelK6,
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "bat-k7-concept",
      titre: "L'état de charge d'une LFP",
      niveau: "conceptuel",
      enonce: "<p>Expliquez, sans calcul, pourquoi le BMS d'une batterie LFP ne peut pas estimer l'état de charge par la tension au milieu de sa plage, et comment il s'y prend alors.</p>",
      motsCles: [["plateau", "plat", "constante", "varie peu"], ["comptage", "coulomb", "integr", "courant"], ["recal", "pleine charge", "charge complete", "100"]],
      minimum: 2,
      exemple: "Trois phrases : la forme de la courbe, la méthode d'estimation, et ce qui l'empêche de dériver.",
      etapes: [
        { texte: "Entre $10$ et $90\\ \\%$ environ, la tension à vide d'une LFP ne varie que d'une centaine de millivolts, et d'environ $70\\ \\mathrm{mV}$ entre $20$ et $80\\ \\%$, l'ordre de grandeur de l'effet du courant, de la polarisation et de la température." },
        { texte: "Le BMS intègre donc le courant mesuré : c'est le comptage coulométrique, précis à court terme." },
        { texte: "Mais toute erreur de décalage s'accumule : il faut recaler, en pleine charge, où la tension monte nettement, ou plus rarement en fin de décharge.", note: "Conséquence d'exploitation : prévoir des charges complètes périodiques, d'autant plus fréquentes que le capteur de courant dérive, même si la stratégie d'autoconsommation ne les exige pas." },
      ],
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function dessinOcvQuiz() {
  const ch = CHIMIES.lfp;
  const X = (s) => 60 + s * 560;
  const Y = (u) => 230 - ((u - 2.4) / 1.2) * 200;
  const pts = [];
  for (let k = 0; k <= 200; k += 1) pts.push([X(k / 200), Y(ocv(ch, k / 200))]);
  let s = TRAITS + ' stroke-width="1.4"><path d="M60 30V230H640"/></g>' + TRAITS + ' stroke-width="2.6"><path d="' + chemin(pts) + '"/></g>';
  s += ECRITS + texte(66, 26, "OCV en V", ' font-size="11"') + texte(640, 252, "état de charge", ' font-size="11" text-anchor="end"');
  s += texte(54, Y(3.2) + 4, "3,2", ' font-size="10" text-anchor="end"') + texte(54, Y(2.6) + 4, "2,6", ' font-size="10" text-anchor="end"') + texteC(60, 246, "0", ' font-size="10"') + texteC(620, 246, "100 %", ' font-size="10"') + "</g>";
  return s;
}

const VISUELS_QUIZ = [
  etapes(["régime élevé : chute R I, fin de décharge atteinte plus tôt", "froid : résistance multipliée, capacité réduite", "fenêtre de SOC réduite : moins d'énergie exploitable"], "Ce qui réduit l'énergie restituée."),
  etapes(["énergie : kWh ; puissance : kW", "P_max = c_max × E_nom, c_max fixé par le fabricant", "200 kWh à 0,5 C : 100 kW"], "Énergie et puissance."),
  etapes(["P = c × Q × U = 0,5 × 280 × 51,2", "  = 7168 W = 7,17 kW"], "Puissance d'un module."),
  etapes(["E_utile = 100 × (0,90 - 0,10) × 0,85", "       = 68 kWh"], "Énergie utile."),
  etapes(["sous 0 °C, le lithium se dépose en métal sur le graphite", "perte de capacité, dendrites, court-circuit interne", "d'où l'interdiction ou la limitation par le BMS"], "Charge par le froid."),
  () => ({
    viewBox: "0 0 660 260",
    dessin: dessinOcvQuiz() + TRAITS + ' stroke-width="1.6" stroke-dasharray="5 4"><rect x="130" y="80" width="400" height="60" rx="6"/></g>' + ECRITS + texte(330, 72, "plateau : une centaine de mV entre 10 et 90 % de SOC", ' font-size="11" text-anchor="middle"') + "</g>",
    legende: "Sur le plateau, la tension ne renseigne presque pas sur l'état de charge.",
  }),
  etapes(["η_AA = 0,96² × 0,94", "     = 0,9216 × 0,94 = 0,866", "     = 86,6 %"], "Aller-retour."),
  etapes(["I_cc ≈ U / R = 700 V / 0,1 Ω", "     = 7000 A, en continu", "pouvoir de coupure continu adapté"], "Court-circuit d'un rack."),
  etapes(["erreur = décalage × temps / Q", "aucune compensation sans recalage", "elle grandit sans limite"], "Décalage et comptage."),
  etapes(["N_eq = 50 000 kWh / (200 kWh × 0,90)", "     = 50 000 / 180 = 277,8 cycles"], "Cycles équivalents."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Quels facteurs réduisent l'énergie qu'une batterie lithium rend sur une décharge ?</p>",
        options: [
          { texte: "Un régime de décharge élevé", juste: true },
          { texte: "Une température basse", juste: true },
          { texte: "Une fenêtre d'état de charge plus étroite", juste: true },
          { texte: "Un rendement faradique de $99{,}9\\ \\%$" },
        ],
        multiple: true,
        explication: "Le régime et le froid augmentent la chute $RI$ et avancent la fin de décharge ; une fenêtre plus étroite réduit l'énergie exploitable. Un rendement faradique de $99{,}9\\ \\%$ est négligeable.",
        resume: "Énergie restituée",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>L'énergie nominale d'une batterie, en kilowattheures, fixe à elle seule la puissance qu'elle peut fournir.</p>",
        reponse: false,
        explication: "La puissance dépend du régime admissible donné par le fabricant et du convertisseur : $200\\ \\mathrm{kWh}$ à $0{,}5\\,C$ donnent $100\\ \\mathrm{kW}$, à $2\\,C$ ils en donneraient $400$.",
        resume: "kW et kWh",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Un module de $51{,}2\\ \\mathrm{V}$ et $280\\ \\mathrm{Ah}$ décharge à $0{,}5\\,C$. Quelle puissance fournit-il, en kilowatts ?</p>",
        valeur: (0.5 * 280 * 51.2) / 1000,
        unite: "kW",
        tolerance: 0.01,
        explication: "$P = c\\,Q\\,U = 0{,}5 \\times 280 \\times 51{,}2 = 7168\\ \\mathrm{W} = 7{,}17\\ \\mathrm{kW}$.",
        resume: "Puissance d'un module",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Une batterie de $100\\ \\mathrm{kWh}$ nominaux est exploitée entre $10$ et $90\\ \\%$, avec un état de santé de $85\\ \\%$. Énergie utile, en kilowattheures ?</p>",
        valeur: 68,
        unite: "kWh",
        tolerance: 0.01,
        explication: "$100 \\times 0{,}80 \\times 0{,}85 = 68\\ \\mathrm{kWh}$.",
        resume: "Énergie utile",
      },
      {
        type: "courte",
        enonce: repere(4) + "<p>Pourquoi limite-t-on, ou interdit-on, la charge d'une batterie lithium sous $0\\ \\mathrm{^\\circ C}$ ?</p>",
        motsCles: [["lithium metal", "depot", "metallique", "plating"], ["dendrite", "court-circuit", "capacite", "vieilliss", "degrad"]],
        minimum: 1,
        explication: "Par le froid, les ions ne s'insèrent plus assez vite dans le graphite : le lithium se dépose en métal à sa surface. La capacité baisse et des dendrites peuvent percer le séparateur, d'où un court-circuit interne.",
        resume: "Charge par le froid",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur cette courbe de tension à vide d'une cellule LFP, où la tension varie-t-elle le moins avec l'état de charge ?</p>",
        consigne: "Cliquez sur la zone correspondante.",
        viewBox: "0 0 660 260",
        dessin: dessinOcvQuiz(),
        zones: [
          { x: 62, y: 70, largeur: 40, hauteur: 160, etiquette: "début, près de 0 %" },
          { x: 130, y: 80, largeur: 400, hauteur: 60, etiquette: "plateau central", juste: true },
          { x: 560, y: 30, largeur: 60, hauteur: 110, etiquette: "fin, près de 100 %" },
        ],
        explication: "Entre $10$ et $90\\ \\%$ environ, la tension reste à $3{,}2$ à $3{,}3\\ \\mathrm{V}$ : c'est le plateau des deux phases du phosphate de fer. Les deux extrémités, plus raides, servent au recalage.",
        resume: "Plateau LFP",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Convertisseur à $96\\ \\%$ dans chaque sens, batterie à $94\\ \\%$ aller-retour. Rendement aller-retour côté réseau, en pour cent ?</p>",
        valeur: 96 * 0.96 * 0.94,
        unite: "%",
        tolerance: 0.005,
        explication: "$0{,}96^2 \\times 0{,}94 = 0{,}866$, soit $86{,}6\\ \\%$.",
        resume: "Aller-retour",
      },
      {
        type: "qcm",
        enonce: repere(7) + "<p>Un rack de $700\\ \\mathrm{V}$ a une résistance interne de $0{,}1\\ \\mathrm{\\Omega}$. Quel courant appellerait un court-circuit franc à ses bornes ?</p>",
        options: ["Environ $7\\ \\mathrm{kA}$, en continu", "Environ $70\\ \\mathrm{A}$", "Le courant nominal, puisque la batterie se limite elle-même", "Environ $700\\ \\mathrm{A}$, limité par le BMS"],
        bonnes: [0],
        explication: "$I_{cc} \\approx 700/0{,}1 = 7000\\ \\mathrm{A}$. Le BMS ouvre ses contacteurs, mais c'est le fusible, à pouvoir de coupure continu adapté, qui interrompt ce courant.",
        resume: "Court-circuit",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>Sans recalage, l'erreur due à un décalage du capteur de courant s'accumule sans limite dans un comptage coulométrique.</p>",
        reponse: true,
        explication: "Le décalage s'intègre comme un courant fictif permanent : $0{,}5\\ \\mathrm{A}$ font $12\\ \\mathrm{Ah}$ par jour. Une erreur de gain, au contraire, se compense en grande partie sur un cycle de charge et de décharge.",
        resume: "Décalage",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Une batterie de $200\\ \\mathrm{kWh}$ exploitée sur $90\\ \\%$ de sa capacité décharge $50\\ \\mathrm{MWh}$ par an. Combien de cycles équivalents complets fait-elle par an ?</p>",
        valeur: 50000 / 180,
        unite: "cycles",
        tolerance: 0.01,
        explication: "$N_{eq} = 50\\,000/(200 \\times 0{,}90) = 277{,}8$ cycles par an.",
        resume: "Cycles équivalents",
      },
    ],
    { titre: "Dix questions sur le stockage et les batteries" }
  );
  if (quiz) ressources.push(quiz);
  brancherVisuelsQuiz(racine, api, "#l-quiz-bloc", VISUELS_QUIZ);
}

/* --------------------------------------------------------------------------
   M. Cartes de mémorisation
   -------------------------------------------------------------------------- */

function construireCartesMemo(racine, api) {
  if (!racine.querySelector("#m-cartes")) return;
  const cartes = api.cartes(
    "#m-cartes",
    [
      { categorie: "Grandeurs", question: "Que mesurent la capacité, l'énergie et le régime ?", reponse: "La capacité en $\\mathrm{Ah}$, l'énergie $E = U_{nom} Q$ en $\\mathrm{Wh}$, le régime $c = I/Q$ en multiples de $C$ : à $0{,}5\\,C$, une décharge dure environ deux heures." },
      { categorie: "États", question: "Que sont SOC, DoD et SOH ?", reponse: "L'état de charge, charge restante sur capacité actuelle ; la profondeur de décharge, $1 - SOC$ ; l'état de santé, capacité actuelle sur capacité nominale, $0{,}8$ en fin de vie typique." },
      { categorie: "Modèle", question: "Quel est le modèle électrique d'une cellule ?", reponse: "$U = OCV(SOC) - R_0 I_d - u_1$, avec $I_d$ courant de décharge et une branche $R_1 C_1$ de polarisation, de constante de temps de quelques dizaines de secondes à quelques minutes." },
      { categorie: "Chimies", question: "LFP ou NMC pour un stockage stationnaire ?", reponse: "LFP le plus souvent : durée de vie, stabilité thermique, coût ; au prix d'une énergie massique plus faible et d'un plateau qui gêne l'estimation du SOC." },
      { categorie: "Rendement", question: "Que vaut le rendement aller-retour côté réseau ?", reponse: "$\\eta_{AA} = \\eta_{conv}^2\\,\\eta_{bat}$, environ $0{,}975^2 \\times 0{,}95 = 0{,}90$, hors auxiliaires." },
      { categorie: "Énergie utile", question: "Comment passer de l'énergie nominale à l'énergie utile ?", reponse: "$E_{utile} = E_{nom}\\,(SOC_{max} - SOC_{min})\\,SOH$, puis les rendements de décharge et de conversion pour l'énergie rendue au réseau." },
      { categorie: "BMS", question: "Quelles sont les fonctions d'un BMS ?", reponse: "Mesurer chaque cellule, protéger par les contacteurs et les limites de courant, estimer SOC et SOH, équilibrer, communiquer avec le convertisseur et la supervision." },
      { categorie: "Estimation", question: "Pourquoi le comptage coulométrique dérive-t-il ?", reponse: "Il intègre aussi l'erreur du capteur : un décalage s'accumule sans limite. On le recale par la tension à vide au repos, ou en pleine charge pour une LFP." },
      { categorie: "Équilibrage", question: "Que fait l'équilibrage, et que ne fait-il pas ?", reponse: "Il aligne les états de charge des cellules en série, en général en haut de charge. Passif, il ne rend jamais la capacité de la cellule la plus faible ; actif en décharge, il n'en compense qu'une partie, selon son courant." },
      { categorie: "Sécurité", question: "Quels risques propres impose une batterie ?", reponse: "Emballement thermique et propagation, kiloampères de court-circuit en continu, défauts d'isolement du circuit continu, gaz ; d'où BMS, fusibles, précharge, contrôle d'isolement, détection et implantation." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["E_utile = 2 × 200,7 × (0,90 - 0,10) × 0,90", "       = 401,4 × 0,80 × 0,90 = 289,0 kWh"], "Énergie utile de deux racks."),
  etapes(["équilibrage passif : aligne les états de charge en haut de charge", "capacité de la série ≤ min Q_i", "la cellule la plus faible reste la limite"], "Limite de l'équilibrage passif."),
  etapes(["toutes les cellules basses ensemble", "SOC affiché trop haut : le comptage a dérivé", "recalage par une pleine charge"], "Dérive du comptage."),
  etapes(["V_oc(-10) = 38,9 × [1 + 0,0025 × 35] = 42,30 V", "chaîne : 14 × 42,30 = 592,3 V"], "Tension maximale de chaîne."),
  etapes(["I_sc ≈ 1,05 I_mpp : aucun fusible ne voit le court-circuit", "le fusible n'interrompt qu'un courant inverse", "venu des autres chaînes, à partir de trois en parallèle"], "Rôle du fusible de chaîne."),
  etapes(["I_a = 3 E / (Z1 + Z2 + Z0)", "    = 3 × 230 / (0,05 + 0,05 + 0,15)", "    = 690 / 0,25 = 2760 A"], "Défaut monophasé franc."),
  etapes(["D = exp(-π ζ / √(1 - ζ²))", "  = exp(-π × 0,5 / 0,866) = exp(-1,814)", "  = 0,163, soit 16,3 %"], "Dépassement d'un second ordre."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Deux racks de $200{,}7\\ \\mathrm{kWh}$ sont exploités entre $10$ et $90\\ \\%$ et ont un état de santé de $90\\ \\%$. Énergie utile à leurs bornes, en kilowattheures ?</p>",
        valeur: 2 * 200.704 * 0.8 * 0.9,
        unite: "kWh",
        tolerance: 0.01,
        explication: "$2 \\times 200{,}7 \\times 0{,}80 \\times 0{,}90 = 289{,}0\\ \\mathrm{kWh}$.",
        resume: "Énergie utile",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Un équilibrage passif en haut de charge rend à un module la capacité de sa cellule la plus faible.</p>",
        reponse: false,
        explication: "L'équilibrage passif aligne les états de charge en haut de charge ; la capacité de la série reste bornée par sa cellule la plus faible. Seul un équilibrage actif pendant la décharge en compense une partie, et le remplacement la rétablit.",
        resume: "Limite de l'équilibrage",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Le rack s'arrête sur tension basse alors que le BMS affiche $35\\ \\%$ ; toutes les cellules sont basses ensemble, entre $2{,}9$ et $3{,}0\\ \\mathrm{V}$. Cause la plus probable ?</p>",
        options: ["Une dérive du comptage coulométrique faute de recalage", "Une cellule de capacité réduite", "Un défaut d'isolement", "Une climatisation trop froide"],
        bonnes: [0],
        explication: "Toutes les cellules sont réellement vides alors que le BMS croit le rack à $35\\ \\%$ : l'estimation a dérivé. Une cellule faible serait seule en butée.",
        resume: "Dérive du SOC",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent, <a href=\"#/cours/solaire-photovoltaique\">Solaire photovoltaïque</a>. Une chaîne de $14$ modules de $V_{oc} = 38{,}9\\ \\mathrm{V}$ et $\\beta = -0{,}25\\ \\%/\\mathrm{K}$ est exposée à $-10\\ \\mathrm{^\\circ C}$. Tension de circuit ouvert de la chaîne, en volts ?</p>",
        valeur: 14 * 38.9 * (1 + 0.0025 * 35),
        unite: "V",
        tolerance: 0.005,
        explication: "$14 \\times 38{,}9 \\times (1 + 0{,}0025 \\times 35) = 14 \\times 42{,}30 = 592{,}3\\ \\mathrm{V}$.",
        resume: "V_oc par grand froid",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Cours précédent, <a href=\"#/cours/solaire-photovoltaique\">Solaire photovoltaïque</a>. Un fusible de chaîne protège une chaîne photovoltaïque contre son propre court-circuit.</p>",
        reponse: false,
        explication: "Le courant de court-circuit d'une chaîne ne vaut que $1{,}05$ fois son courant de service : le fusible ne sert qu'à interrompre un courant inverse venu des autres chaînes en parallèle, et il n'est en général nécessaire qu'à partir de trois chaînes.",
        resume: "Fusible de chaîne",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours <a href=\"#/cours/defauts-symetriques-et-composantes-symetriques\">Défauts symétriques et composantes symétriques</a>. Sous $E = 230\\ \\mathrm{V}$, avec $Z_1 = Z_2 = 0{,}05\\ \\mathrm{\\Omega}$ et $Z_0 = 0{,}15\\ \\mathrm{\\Omega}$, supposées résistives, quel est le courant d'un défaut monophasé franc, en ampères ?</p>",
        valeur: 2760,
        unite: "A",
        tolerance: 0.01,
        explication: "$I_a = 3E/(Z_1 + Z_2 + Z_0) = 690/0{,}25 = 2760\\ \\mathrm{A}$.",
        resume: "Défaut monophasé",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours <a href=\"#/cours/reponse-temporelle-et-performances\">Réponse temporelle et performances</a>. Dépassement indiciel d'un second ordre d'amortissement $\\zeta = 0{,}5$, en pour cent ?</p>",
        valeur: 100 * Math.exp((-Math.PI * 0.5) / Math.sqrt(0.75)),
        unite: "%",
        tolerance: 0.01,
        explication: "$D = \\exp(-\\pi\\zeta/\\sqrt{1 - \\zeta^2}) = \\exp(-1{,}814) = 0{,}163$, soit $16{,}3\\ \\%$.",
        resume: "Dépassement",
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
    titre: "Où en suis-je sur le stockage et les batteries ?",
  });
  if (auto) ressources.push(auto);
}
