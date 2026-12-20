/* ==========================================================================
   cours/solaire-photovoltaique/cours.js
   Solaire photovoltaïque : courbes I-V et P-V du modèle à une diode selon
   l'irradiance et la température, ombrage partiel et algorithme MPPT par
   perturbation et observation, fenêtre de tension d'une chaîne, journée de
   production avec écrêtage et autoconsommation, exercices, quiz, cartes,
   révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* PHYSIQUE-DEBUT */

/* Module supposé de 108 demi-cellules, équivalent à 54 cellules en série.
   Paramètres du modèle à une diode calés sur la fiche aux conditions standard. */
const KQ = 1.380649e-23 / 1.602176634e-19;
const MODULE = {
  Ns: 54,
  n: 1.045,
  Rs: 0.152,
  Rsh: 1000,
  IphStc: 13.9421,
  Isc: 13.94,
  Voc: 38.9,
  Vmp: 32.4,
  Imp: 13.28,
  Pstc: 430,
  alpha: 0.00046,
  beta: -0.0025,
  gamma: -0.003,
  NOCT: 43,
};

/** Paramètres d'un groupe de Ns cellules à l'irradiance G (W/m²) et à la température Tc (°C).
    I0 est recalculé pour que la tension de circuit ouvert suive le coefficient beta de la fiche. */
function parametres(G, Tc, Ns = MODULE.Ns) {
  const T = Tc + 273.15;
  const aModule = MODULE.n * MODULE.Ns * KQ * T;
  const Iph1000 = MODULE.IphStc * (1 + MODULE.alpha * (Tc - 25));
  const VocT = MODULE.Voc * (1 + MODULE.beta * (Tc - 25));
  const I0 = (Iph1000 - VocT / MODULE.Rsh) / (Math.exp(VocT / aModule) - 1);
  const k = Ns / MODULE.Ns;
  return { a: aModule * k, I0, Iph: (Iph1000 * G) / 1000, Rs: MODULE.Rs * k, Rsh: MODULE.Rsh * k, Ns };
}

/** Courant fourni sous la tension V : résolution de l'équation implicite par la méthode de Newton. */
function courant(p, V) {
  let I = p.Iph;
  for (let i = 0; i < 60; i += 1) {
    const x = (V + I * p.Rs) / p.a;
    const ex = Math.exp(Math.min(x, 200));
    const f = p.Iph - p.I0 * (ex - 1) - (V + I * p.Rs) / p.Rsh - I;
    const d = (-p.I0 * ex * p.Rs) / p.a - p.Rs / p.Rsh - 1;
    const pas = f / d;
    I -= pas;
    if (Math.abs(pas) < 1e-10) break;
  }
  return I;
}

/** Tension de circuit ouvert, par dichotomie. */
function tensionCo(p) {
  let bas = 0;
  let haut = p.Ns * 1.2;
  for (let i = 0; i < 70; i += 1) {
    const milieu = (bas + haut) / 2;
    if (courant(p, milieu) > 0) bas = milieu;
    else haut = milieu;
  }
  return bas;
}

/** Point de puissance maximale, par recherche ternaire sur [0, Voc]. */
function pointMax(p) {
  const voc = tensionCo(p);
  let bas = 0;
  let haut = voc;
  for (let i = 0; i < 70; i += 1) {
    const m1 = bas + (haut - bas) / 3;
    const m2 = haut - (haut - bas) / 3;
    if (m1 * courant(p, m1) < m2 * courant(p, m2)) bas = m1;
    else haut = m2;
  }
  const V = (bas + haut) / 2;
  const I = courant(p, V);
  return { V, I, P: V * I, Voc: voc, Isc: courant(p, 0) };
}

/** Tension d'une sous-chaîne traversée par le courant I, bornée par sa diode de dérivation. */
function tensionSousChaine(p, I, Vf) {
  let bas = -p.Rsh * (I + 1) - 50;
  let haut = p.Ns * 1.2;
  for (let k = 0; k < 64; k += 1) {
    const m = (bas + haut) / 2;
    const f = p.Iph - p.I0 * (Math.exp(Math.min(m / p.a, 200)) - 1) - m / p.Rsh - I;
    if (f > 0) bas = m;
    else haut = m;
  }
  const Vd = (bas + haut) / 2;
  return Math.max(Vd - I * p.Rs, -Vf);
}

/** Courbe d'une chaîne de nMod modules (3 sous-chaînes de 18 cellules chacun), k sous-chaînes ombrées
    recevant la fraction frac de l'irradiance. Points triés par tension croissante, tension positive. */
function courbeChaine(nMod, k, frac, G = 1000, Tc = 25, Vf = 0.5, points = 400) {
  const pu = parametres(G, Tc, 18);
  const ps = parametres(G * frac, Tc, 18);
  const total = 3 * nMod;
  /* Échantillonnage uniforme jusqu'à 99,9 % du photocourant, puis resserré près du court-circuit,
     où la tension tombe à zéro sur quelques milliampères à cause de la résistance parallèle. */
  const courants = [];
  for (let i = 0; i <= points; i += 1) courants.push(pu.Iph * 0.999 * (i / points));
  for (let j = 1; j <= 40; j += 1) courants.push(pu.Iph * (1 - Math.pow(10, -3 - (4 * j) / 40)));
  const brut = [];
  for (const I of courants) {
    const V = (total - k) * tensionSousChaine(pu, I, Vf) + k * tensionSousChaine(ps, I, Vf);
    if (V >= 0) brut.push({ V, I, P: V * I });
  }
  brut.sort((a, b) => a.V - b.V);
  return brut;
}

/** Puissance d'une chaîne à la tension V, par interpolation linéaire sur sa courbe. */
function puissanceA(courbe, V) {
  if (!courbe.length) return 0;
  if (V <= courbe[0].V) return courbe[0].P;
  const dernier = courbe[courbe.length - 1];
  if (V >= dernier.V) return 0;
  let bas = 0;
  let haut = courbe.length - 1;
  while (haut - bas > 1) {
    const m = (bas + haut) >> 1;
    if (courbe[m].V <= V) bas = m;
    else haut = m;
  }
  const a = courbe[bas];
  const b = courbe[haut];
  const t = b.V > a.V ? (V - a.V) / (b.V - a.V) : 0;
  return a.P + t * (b.P - a.P);
}

function maximaLocaux(courbe) {
  const liste = [];
  for (let i = 1; i < courbe.length - 1; i += 1) {
    if (courbe[i].P >= courbe[i - 1].P && courbe[i].P > courbe[i + 1].P && courbe[i].P > 1) liste.push(courbe[i]);
  }
  return liste;
}

function maximumGlobal(courbe) {
  return courbe.reduce((meilleur, point) => (point.P > meilleur.P ? point : meilleur), { V: 0, P: 0, I: 0 });
}

/** Algorithme de perturbation et observation, avec balayage global facultatif toutes les 30 itérations. */
function perturbeObserve(courbe, Vdepart, pas, iterations, balayage) {
  const Vmax = courbe.length ? courbe[courbe.length - 1].V : 0;
  let V = Math.min(Vdepart, Vmax);
  let P = puissanceA(courbe, V);
  let sens = -1;
  const trajet = [{ V, P, balayage: false }];
  for (let k = 1; k <= iterations; k += 1) {
    if (balayage && k % 30 === 0) {
      const g = maximumGlobal(courbe);
      V = g.V;
      P = g.P;
      trajet.push({ V, P, balayage: true });
      continue;
    }
    const Vn = Math.max(0, Math.min(Vmax, V + sens * pas));
    const Pn = puissanceA(courbe, Vn);
    if (Pn < P) sens = -sens;
    V = Vn;
    P = Pn;
    trajet.push({ V, P, balayage: false });
  }
  return trajet;
}

/** Bornes de tension d'une chaîne de N modules par les lois linéaires de la fiche. */
function fenetreChaine(N, Tmin, Tcmax) {
  const vocFroid = MODULE.Voc * (1 + MODULE.beta * (Tmin - 25));
  const vmpFroid = MODULE.Vmp * (1 + MODULE.gamma * (Tmin - 25));
  const vmpChaud = MODULE.Vmp * (1 + MODULE.gamma * (Tcmax - 25));
  const vmpFaible = pointMax(parametres(200, Tcmax)).V;
  return {
    vocFroid: N * vocFroid,
    vmpFroid: N * vmpFroid,
    vmpChaud: N * vmpChaud,
    vmpStc: N * MODULE.Vmp,
    vmpFaible: N * vmpFaible,
    nMaxVoc: Math.floor(1000 / vocFroid),
    nMaxMppt: Math.floor(600 / vmpFroid),
    nMin: Math.ceil(300 / vmpChaud),
    nMinFaible: Math.ceil(300 / vmpFaible),
  };
}

/** Journée claire : puissances en kW toutes les 0,05 h et bilans en kWh. */
function journee(Pc, Gmax, TaMax, weekend, tanphi) {
  const dt = 0.05;
  const kDC = 0.97 * 0.97 * 0.985 * 0.99;
  const eta = 0.975;
  const Pmax = tanphi ? (6 * 15) / Math.sqrt(1 + 0.33 * 0.33) : 90;
  const serie = [];
  const bilan = { G: 0, pot: 0, inj: 0, ecr: 0, auto: 0, res: 0, pointe: 0, hEcr: 0, Pmax };
  for (let t = dt / 2; t < 24; t += dt) {
    const G = t > 6 && t < 18 ? Gmax * Math.pow(Math.sin((Math.PI * (t - 6)) / 12), 1.2) : 0;
    const Ta = TaMax - 8 + 8 * Math.max(0, Math.sin((Math.PI * (t - 8)) / 12));
    const Tc = Ta + ((MODULE.NOCT - 20) / 800) * G;
    const pot = Math.max(0, ((eta * Pc * G) / 1000) * (1 + MODULE.gamma * (Tc - 25)) * kDC);
    const inj = Math.min(pot, Pmax);
    const conso = !weekend && t >= 7 && t < 17 ? 64.8 : 6;
    serie.push({ t, pot, inj, conso });
    bilan.G += (G * dt) / 1000;
    bilan.pot += pot * dt;
    bilan.inj += inj * dt;
    bilan.ecr += (pot - inj) * dt;
    bilan.auto += Math.min(inj, conso) * dt;
    bilan.res += Math.max(0, inj - conso) * dt;
    bilan.pointe = Math.max(bilan.pointe, inj - conso);
    if (pot > Pmax) bilan.hEcr += dt;
  }
  bilan.PR = bilan.G > 0 ? bilan.inj / (Pc * bilan.G) : 0;
  return { serie, bilan };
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

/* --------------------------------------------------------------------------
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireIV(racine, api);
  construireOmbrage(racine, api);
  construireFenetre(racine, api);
  construireJournee(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #e-nature-tableau, #f-comparatif, #h-pertes-tableau, #h-tableau, #j-tableau"),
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
    ["#d-intuition-figure svg", 1.8],
    ["#e-circuit-figure svg", 1.6],
    ["#e-assemblage-figure svg", 2.0],
    ["#f-schema-principal svg", 2.6],
    ["#i-ombre-figure svg", 2.0],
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
      id: "pv-c1-diode",
      titre: "Sensibilité d'une diode à sa tension",
      niveau: "fondamental",
      enonce:
        "<p>Une diode idéale, $n = 1$, est polarisée en direct à $25\\ \\mathrm{^\\circ C}$, $V_T = 25{,}69\\ \\mathrm{mV}$, bien au-delà du coude. Par quel facteur son courant est-il multiplié quand sa tension augmente de $60\\ \\mathrm{mV}$ ?</p>",
      valeur: Math.exp(60 / 25.69),
      unite: "",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Facteur multiplicatif",
      etapes: [
        { texte: "Loin du coude, $I_D \\approx I_0\\,\\exp(V/V_T)$ : le rapport de deux courants ne dépend que de l'écart de tension." },
        { texte: "$I_2/I_1 = \\exp(\\Delta V/V_T) = \\exp(60/25{,}69) = \\exp(2{,}336) = 10{,}3$.", note: "Environ une décade pour $60\\ \\mathrm{mV}$ : c'est cette raideur qui crée le coude de la courbe d'une cellule." },
      ],
      visuelCorrection: correctionEtapes(["I2 / I1 = exp(ΔV / V_T)", "        = exp(60 / 25,69) = exp(2,336)", "        = 10,3 : une décade pour 60 mV"], "Raideur exponentielle de la diode."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pv-c2-thevenin",
      titre: "Puissance maximale d'une source linéaire",
      niveau: "fondamental",
      enonce:
        "<p>Une source de tension de $40\\ \\mathrm{V}$ a une résistance interne de $2\\ \\mathrm{\\Omega}$. Quelle puissance maximale peut-elle fournir à une charge résistive, en watts ?</p>",
      valeur: 200,
      unite: "W",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Puissance maximale",
      etapes: [
        { texte: "$P = V I$ avec $V = E - R I$ : $P(I) = E I - R I^2$, maximale pour $\\mathrm{d}P/\\mathrm{d}I = E - 2RI = 0$, soit $I = E/(2R) = 10\\ \\mathrm{A}$." },
        { texte: "$V = E/2 = 20\\ \\mathrm{V}$ et $P_{max} = E^2/(4R) = 1600/8 = 200\\ \\mathrm{W}$.", note: "Le facteur de forme de cette source linéaire vaut $200/(40 \\times 20) = 0{,}25$ : une cellule fait trois fois mieux grâce à son coude." },
      ],
      visuelCorrection: correctionEtapes(["P(I) = E I - R I²", "dP/dI = 0  →  I = E / 2R = 10 A,  V = E / 2 = 20 V", "P_max = E² / 4R = 1600 / 8 = 200 W"], "Transfert maximal de puissance."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pv-c3-coefficient",
      titre: "Tension de circuit ouvert par grand froid",
      niveau: "fondamental",
      enonce:
        "<p>Un module a une tension de circuit ouvert de $38{,}9\\ \\mathrm{V}$ à $25\\ \\mathrm{^\\circ C}$ et un coefficient $\\beta = -0{,}25\\ \\%/\\mathrm{K}$. Quelle est sa tension de circuit ouvert à $-5\\ \\mathrm{^\\circ C}$ ?</p>",
      valeur: 38.9 * (1 - 0.0025 * -30),
      unite: "V",
      tolerance: 0.005,
      chiffres: 2,
      libelleChamp: "Tension $V_{oc}(-5\\ \\mathrm{^\\circ C})$",
      etapes: [
        { texte: "$V_{oc}(T) = V_{oc,25}\\,[1 + \\beta\\,(T - 25)]$ avec $T - 25 = -30\\ \\mathrm{K}$." },
        { texte: "$1 + (-0{,}0025) \\times (-30) = 1{,}075$, donc $V_{oc} = 38{,}9 \\times 1{,}075 = 41{,}82\\ \\mathrm{V}$.", note: "Un coefficient négatif fait monter la tension par temps froid : c'est la contrainte qui fixe la longueur maximale des chaînes." },
      ],
      visuelCorrection: correctionEtapes(["V_oc(-5) = 38,9 × [1 + (-0,0025) × (-30)]", "         = 38,9 × 1,075", "         = 41,82 V"], "Correction linéaire en température."),
    })
  );
}

/* --------------------------------------------------------------------------
   E. Courbes I-V et P-V selon l'irradiance et la température
   -------------------------------------------------------------------------- */

function construireIV(racine, api) {
  const conteneur = racine.querySelector("#e-iv-vivant");
  if (!conteneur) return;
  const VMAX = 45;
  const haut = axes(api, { X0: 80, X1: 860, Y0: 30, Y1: 220 }, { xMin: 0, xMax: VMAX, xPas: 5, yMin: 0, yMax: 16, yPas: 4, etiquettesX: false, yTitre: "courant I en A" });
  const bas = axes(api, { X0: 80, X1: 860, Y0: 262, Y1: 452 }, { xMin: 0, xMax: VMAX, xPas: 5, yMin: 0, yMax: 600, yPas: 150, yTitre: "puissance P en W", xTitre: "tension V en volts" });
  const X = haut.X;
  const YI = haut.Y;
  const YP = bas.Y;
  const REGLETTE = 520;

  let reglette = TRAITS + ' stroke-width="1.4"><path d="M' + X(0) + " " + REGLETTE + "H" + X(VMAX) + '"/>';
  let reglEcrits = "";
  for (let v = 0; v <= VMAX; v += 5) {
    reglette += '<path d="M' + f1(X(v)) + " " + (REGLETTE - 5) + "v10" + '"/>';
    reglEcrits += texteC(X(v), REGLETTE + 22, String(v), ' font-size="10"');
  }
  reglette += "</g>";
  reglEcrits += texte(80, REGLETTE - 14, "réglette du point de fonctionnement imposé par le convertisseur", ' font-size="11"');

  const svg = svgEl("svg", {
    viewBox: "0 0 900 560",
    role: "img",
    "aria-label": "Courbes I-V et P-V d'un module photovoltaïque selon l'irradiance et la température, avec le point de puissance maximale et un point de fonctionnement déplaçable",
  });
  svg.innerHTML =
    haut.dessin +
    bas.dessin +
    reglette +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="6 5" opacity="0.7"><path data-role="iStc" d=""/><path data-role="pStc" d=""/></g>' +
    '<path data-role="i" fill="none" stroke-width="3" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    '<path data-role="p" fill="none" stroke-width="3" stroke-linejoin="round" style="stroke: var(--serie-2)" d=""/>' +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="4 4"><path data-role="vertical" d=""/></g>' +
    '<g fill="currentColor" stroke="none"><path data-role="mppI" d=""/><path data-role="mppP" d=""/><circle data-role="opI" r="5.5" cx="0" cy="0"/><circle data-role="opP" r="5.5" cx="0" cy="0"/></g>' +
    ECRITS + reglEcrits + '<g data-role="etiquettes"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  function courbe(G, Tc) {
    const p = parametres(G, Tc);
    const voc = tensionCo(p);
    const pts = [];
    const n = 180;
    for (let i = 0; i <= n; i += 1) {
      const V = (voc * i) / n;
      pts.push({ V, I: Math.max(0, courant(p, V)) });
    }
    return { p, voc, pts, max: pointMax(p) };
  }

  const reference = courbe(1000, 25);
  const etat = { G: 1000, Tc: 25, V: 30, stc: true, actuelle: reference };

  const valeurs = api.sim.valeurs("#e-iv-valeurs", [
    { id: "isc", libelle: "Courant de court-circuit I_sc", unite: "A", decimales: 2 },
    { id: "voc", libelle: "Tension de circuit ouvert V_oc", unite: "V", decimales: 2 },
    { id: "mpp", libelle: "Point de puissance maximale", format: (v) => v },
    { id: "ff", libelle: "Facteur de forme FF", decimales: 3 },
    { id: "eta", libelle: "Rendement du module", unite: "%", decimales: 1 },
    { id: "op", libelle: "Point imposé : V, I, P", format: (v) => v },
    { id: "frac", libelle: "Part de la puissance maximale récupérée", unite: "%", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendreCourbes() {
    const c = courbe(etat.G, etat.Tc);
    etat.actuelle = c;
    role("i").setAttribute("d", chemin(c.pts.map((q) => [X(q.V), YI(q.I)])));
    role("p").setAttribute("d", chemin(c.pts.map((q) => [X(q.V), YP(q.V * q.I)])));
    role("iStc").setAttribute("d", etat.stc ? chemin(reference.pts.map((q) => [X(q.V), YI(q.I)])) : "");
    role("pStc").setAttribute("d", etat.stc ? chemin(reference.pts.map((q) => [X(q.V), YP(q.V * q.I)])) : "");
    role("mppI").setAttribute("d", losange(X(c.max.V), YI(c.max.I)));
    role("mppP").setAttribute("d", losange(X(c.max.V), YP(c.max.P)));
    role("etiquettes").innerHTML =
      texte(X(c.max.V) + 10, YP(c.max.P) - 10, "P_max = " + dec(api, c.max.P, 0) + " W", ' font-size="11"') +
      texte(X(c.voc) + 6, YI(0) - 8, "V_oc", ' font-size="11"');
    if (valeurs) {
      valeurs.maj({
        isc: c.max.Isc,
        voc: c.voc,
        mpp: dec(api, c.max.V, 2) + " V ; " + dec(api, c.max.I, 2) + " A ; " + dec(api, c.max.P, 1) + " W",
        ff: c.max.P / (c.voc * c.max.Isc),
        eta: etat.G > 0 ? (100 * c.max.P) / (etat.G * 1.722 * 1.134) : 0,
      });
    }
    rendrePoint();
  }

  function rendrePoint() {
    const c = etat.actuelle;
    const V = Math.min(etat.V, VMAX);
    const I = Math.max(0, courant(c.p, V));
    const P = V * I;
    role("opI").setAttribute("cx", f1(X(V)));
    role("opI").setAttribute("cy", f1(YI(I)));
    role("opP").setAttribute("cx", f1(X(V)));
    role("opP").setAttribute("cy", f1(YP(P)));
    role("vertical").setAttribute("d", "M" + f1(X(V)) + " 30V" + REGLETTE);
    if (valeurs) {
      valeurs.maj({
        op: dec(api, V, 1) + " V ; " + dec(api, I, 2) + " A ; " + dec(api, P, 1) + " W",
        frac: c.max.P > 0 ? (100 * P) / c.max.P : 0,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-iv-boutons"), [
    { libelle: "Courbes aux conditions standard", bascule: true, actif: true, action: (actif) => { etat.stc = actif; rendreCourbes(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-iv-curseurs",
    [
      { id: "G", libelle: "Irradiance $G$", min: 100, max: 1200, pas: 10, valeur: 1000, format: (v) => dec(api, v, 0) + " W/m²" },
      { id: "Tc", libelle: "Température des cellules $T_c$", min: -10, max: 80, pas: 1, valeur: 25, format: (v) => dec(api, v, 0) + " °C" },
    ],
    (lues) => {
      etat.G = lues.G;
      etat.Tc = lues.Tc;
      rendreCourbes();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: X(0), y: REGLETTE },
    a: { x: X(VMAX), y: REGLETTE },
    min: 0,
    max: VMAX,
    pas: 0.1,
    valeur: etat.V,
    unite: "V",
    libelle: "Tension imposée au module",
    rappel: (mesure) => {
      etat.V = mesure.valeur;
      rendrePoint();
    },
  });
  if (poignee) ressources.push(poignee);
  rendreCourbes();
}

/* --------------------------------------------------------------------------
   E. Ombrage partiel d'une chaîne et algorithme de perturbation et observation
   -------------------------------------------------------------------------- */

function construireOmbrage(racine, api) {
  const conteneur = racine.querySelector("#e-ombrage-vivant");
  if (!conteneur) return;
  const ITER = 60;
  const rep = axes(api, { X0: 90, X1: 860, Y0: 30, Y1: 290 }, { xMin: 0, xMax: 600, xPas: 100, yMin: 0, yMax: 6500, yPas: 1000, yTitre: "puissance P en W", xTitre: "tension de la chaîne V en volts" });
  const X = rep.X;
  const Y = rep.Y;

  const svg = svgEl("svg", {
    viewBox: "0 0 900 340",
    role: "img",
    "aria-label": "Courbe P-V d'une chaîne de quatorze modules partiellement ombrée, maxima locaux et trajectoire de l'algorithme de perturbation et observation",
  });
  svg.innerHTML =
    rep.dessin +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="6 5" opacity="0.7"><path data-role="ref" d=""/></g>' +
    '<path data-role="courbe" fill="none" stroke-width="3" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    '<g data-role="trajet" stroke="none" style="fill: var(--serie-2)"></g>' +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="4 4"><path data-role="vertical" d=""/></g>' +
    '<g fill="currentColor" stroke="none"><path data-role="global" d=""/></g>' +
    '<circle data-role="courant" r="7" cx="-20" cy="-20" fill="none" stroke-width="2.6" style="stroke: var(--serie-2)"/>' +
    ECRITS + '<g data-role="etiquettes"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const reference = courbeChaine(14, 0, 1);
  const pRef = maximumGlobal(reference).P;
  role("ref").setAttribute("d", chemin(reference.map((q) => [X(q.V), Y(q.P)])));

  const etat = { k: 2, frac: 0.3, pas: 5, depart: "voc", balayage: false, iteration: ITER, courbe: [], trajet: [] };

  const valeurs = api.sim.valeurs("#e-ombrage-valeurs", [
    { id: "ref", libelle: "Puissance maximale sans ombre", unite: "W", decimales: 0 },
    { id: "global", libelle: "Maximum global avec ombre", format: (v) => v },
    { id: "maxima", libelle: "Nombre de maxima locaux", decimales: 0 },
    { id: "iter", libelle: "Itération du lecteur : V et P", format: (v) => v },
    { id: "suivi", libelle: "Part du maximum global obtenue", unite: "%", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function recalculer() {
    etat.courbe = courbeChaine(14, etat.k, etat.frac);
    const voc = etat.courbe.length ? etat.courbe[etat.courbe.length - 1].V : 0;
    const depart = etat.depart === "voc" ? voc : 0.8 * voc;
    etat.trajet = perturbeObserve(etat.courbe, depart, etat.pas, ITER, etat.balayage);
    role("courbe").setAttribute("d", chemin(etat.courbe.map((q) => [X(q.V), Y(q.P)])));
    const g = maximumGlobal(etat.courbe);
    role("global").setAttribute("d", losange(X(g.V), Y(g.P), 7));
    const maxima = maximaLocaux(etat.courbe);
    role("etiquettes").innerHTML =
      texte(X(g.V) - 10, Y(g.P) - 14, "maximum global " + dec(api, g.P, 0) + " W", ' font-size="11" text-anchor="end"');
    if (valeurs) {
      valeurs.maj({
        ref: pRef,
        global: dec(api, g.P, 0) + " W sous " + dec(api, g.V, 1) + " V",
        maxima: maxima.length,
      });
    }
    rendreTrajet();
  }

  function rendreTrajet() {
    const n = Math.max(0, Math.min(ITER, Math.round(etat.iteration)));
    const visibles = etat.trajet.slice(0, n + 1);
    role("trajet").innerHTML = visibles
      .map((q, i) => '<circle cx="' + f1(X(q.V)) + '" cy="' + f1(Y(q.P)) + '" r="' + (q.balayage ? 5 : 3) + '" opacity="' + f1(0.25 + (0.75 * (i + 1)) / visibles.length) + '"/>')
      .join("");
    const dernier = visibles[visibles.length - 1];
    if (dernier) {
      role("courant").setAttribute("cx", f1(X(dernier.V)));
      role("courant").setAttribute("cy", f1(Y(dernier.P)));
      role("vertical").setAttribute("d", "M" + f1(X(dernier.V)) + " 30V290");
      const g = maximumGlobal(etat.courbe);
      if (valeurs) {
        valeurs.maj({
          iter: "n° " + n + " : " + dec(api, dernier.V, 1) + " V ; " + dec(api, dernier.P, 0) + " W",
          suivi: g.P > 0 ? (100 * dernier.P) / g.P : 0,
        });
      }
    }
  }

  rangeeBoutons(racine.querySelector("#e-ombrage-boutons"), [
    { libelle: "Départ à V_oc", groupe: "depart", actif: true, action: () => { etat.depart = "voc"; recalculer(); } },
    { libelle: "Départ à 80 % de V_oc", groupe: "depart", actif: false, action: () => { etat.depart = "80"; recalculer(); } },
    { libelle: "Balayage global toutes les 30 itérations", bascule: true, actif: false, action: (actif) => { etat.balayage = actif; recalculer(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-ombrage-curseurs",
    [
      { id: "k", libelle: "Sous-chaînes ombrées $k$, sur 42", min: 0, max: 24, pas: 1, valeur: 2, format: (v) => dec(api, v, 0) },
      { id: "frac", libelle: "Irradiance reçue par les cellules ombrées", min: 10, max: 100, pas: 5, valeur: 30, format: (v) => dec(api, v, 0) + " %" },
      { id: "pas", libelle: "Pas de l'algorithme $\\Delta V$", min: 1, max: 20, pas: 1, valeur: 5, format: (v) => dec(api, v, 0) + " V" },
    ],
    (lues) => {
      etat.k = lues.k;
      etat.frac = lues.frac / 100;
      etat.pas = lues.pas;
      recalculer();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#e-ombrage-lecteur", {
    de: 0,
    a: ITER,
    duree: 12,
    boucle: false,
    auto: false,
    libelle: "Itérations de l'algorithme MPPT",
    rappel: (valeur) => {
      etat.iteration = valeur;
      rendreTrajet();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    if (typeof lecteur.suivre === "function") lecteur.suivre(ITER);
  }
  /* Au chargement, la trajectoire complète est affichée ; le lecteur permet de la rejouer. */
  etat.iteration = ITER;
  recalculer();
}

/* --------------------------------------------------------------------------
   H. Fenêtre de tension d'une chaîne
   -------------------------------------------------------------------------- */

function construireFenetre(racine, api) {
  const conteneur = racine.querySelector("#h-fenetre-vivant");
  if (!conteneur) return;
  const X0 = 60;
  const X1 = 860;
  const VMAX = 1200;
  const X = (v) => X0 + (Math.min(v, VMAX) / VMAX) * (X1 - X0);

  let fond = '<rect x="' + f1(X(300)) + '" y="34" width="' + f1(X(600) - X(300)) + '" height="150" fill="currentColor" opacity="0.12"/>';
  fond += TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " 190H" + X1 + '"/>';
  let ecrits = "";
  for (let v = 0; v <= VMAX; v += 100) {
    fond += '<path d="M' + f1(X(v)) + ' 190v6"/>';
    ecrits += texteC(X(v), 212, String(v), ' font-size="11"');
  }
  fond += "</g>" + TRAITS + ' stroke-width="4"><path d="M' + f1(X(1000)) + ' 30V190"/></g>';
  ecrits +=
    texteC((X(300) + X(600)) / 2, 26, "fenêtre MPPT", ' font-size="11"') +
    texte(X(1000) + 8, 26, "V_max = 1000 V", ' font-size="11"') +
    texte(X1, 236, "tension en volts", ' font-size="11" text-anchor="end"') +
    texte(X0, 62, "V_mpp de la chaîne", ' font-size="11"') +
    texte(X0, 132, "V_oc au plus froid", ' font-size="11"');

  const svg = svgEl("svg", {
    viewBox: "0 0 900 250",
    role: "img",
    "aria-label": "Fenêtre de tension d'un onduleur et tensions d'une chaîne de N modules aux températures extrêmes",
  });
  svg.innerHTML =
    fond +
    '<rect data-role="barre" y="74" height="22" fill-opacity="0.85" style="fill: var(--serie-1)" x="0" width="0"/>' +
    TRAITS + ' stroke-width="2.4"><path data-role="stc" d=""/></g>' +
    TRAITS + ' stroke-width="2" stroke-dasharray="3 3"><path data-role="faible" d=""/></g>' +
    '<circle data-role="voc" cy="150" r="8" style="fill: var(--serie-2)" cx="0"/>' +
    ECRITS + ecrits + '<g data-role="etiquettes"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#h-fenetre-valeurs", [
    { id: "pc", libelle: "Puissance crête de la chaîne", unite: "kWc", decimales: 2 },
    { id: "vmp", libelle: "V_mpp au plus chaud, aux conditions standard, au plus froid", format: (v) => v },
    { id: "faible", libelle: "V_mpp à 200 W/m² au plus chaud, modèle à une diode", unite: "V", decimales: 1 },
    { id: "voc", libelle: "V_oc au plus froid", unite: "V", decimales: 1 },
    { id: "bornes", libelle: "Plage de N admissible", format: (v) => v },
    { id: "verdict", libelle: "Verdict", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(N, Tmin, Tcmax) {
    const f = fenetreChaine(N, Tmin, Tcmax);
    const barre = role("barre");
    barre.setAttribute("x", f1(X(f.vmpChaud)));
    barre.setAttribute("width", f1(Math.max(2, X(f.vmpFroid) - X(f.vmpChaud))));
    role("stc").setAttribute("d", "M" + f1(X(f.vmpStc)) + " 68V102");
    role("faible").setAttribute("d", "M" + f1(X(f.vmpFaible)) + " 66V104");
    role("voc").setAttribute("cx", f1(X(f.vocFroid)));
    role("etiquettes").innerHTML =
      texteC(X(f.vmpStc), 118, "STC", ' font-size="10"') +
      texte(X(f.vocFroid) + 12, 154, dec(api, f.vocFroid, 0) + " V", ' font-size="11"');
    const defauts = [];
    if (f.vocFroid > 1000) defauts.push("V_oc dépasse 1000 V");
    if (f.vmpFroid > 600) defauts.push("V_mpp au froid au-dessus de la fenêtre");
    if (f.vmpChaud < 300) defauts.push("V_mpp au chaud sous la fenêtre");
    else if (f.vmpFaible < 300) defauts.push("sous la fenêtre par faible éclairement");
    const nMax = Math.min(f.nMaxVoc, f.nMaxMppt);
    if (valeurs) {
      valeurs.maj({
        pc: (N * MODULE.Pstc) / 1000,
        vmp: dec(api, f.vmpChaud, 1) + " ; " + dec(api, f.vmpStc, 1) + " ; " + dec(api, f.vmpFroid, 1) + " V",
        faible: f.vmpFaible,
        voc: f.vocFroid,
        bornes: f.nMinFaible <= nMax ? "de " + f.nMinFaible + " à " + nMax + " modules" : "aucune longueur possible",
        verdict: defauts.length ? defauts.join(" ; ") : "chaîne admissible",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#h-fenetre-curseurs",
    [
      { id: "N", libelle: "Modules par chaîne $N$", min: 6, max: 26, pas: 1, valeur: 14, format: (v) => dec(api, v, 0) },
      { id: "Tmin", libelle: "Température minimale de l'air", min: -25, max: 10, pas: 1, valeur: -5, format: (v) => dec(api, v, 0) + " °C" },
      { id: "Tcmax", libelle: "Température maximale des cellules", min: 50, max: 85, pas: 1, valeur: 70, format: (v) => dec(api, v, 0) + " °C" },
    ],
    (lues) => rendre(lues.N, lues.Tmin, lues.Tcmax)
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }
}

/* --------------------------------------------------------------------------
   I. Journée de production, écrêtage et autoconsommation
   -------------------------------------------------------------------------- */

function construireJournee(racine, api) {
  const conteneur = racine.querySelector("#i-journee-vivant");
  if (!conteneur) return;
  const rep = axes(api, { X0: 80, X1: 860, Y0: 30, Y1: 280 }, { xMin: 0, xMax: 24, xPas: 2, yMin: 0, yMax: 140, yPas: 20, yTitre: "puissance en kW", xTitre: "heure solaire" });
  const X = rep.X;
  const Y = rep.Y;

  const svg = svgEl("svg", {
    viewBox: "0 0 900 330",
    role: "img",
    "aria-label": "Puissance disponible, puissance injectée par les onduleurs et consommation du site sur une journée claire",
  });
  svg.innerHTML =
    "<defs>" + hachures("i-jo-h") + "</defs>" +
    rep.dessin +
    '<path data-role="ecrete" fill="currentColor" fill-opacity="0.3" stroke="none" d=""/>' +
    '<path data-role="injecte" fill="url(#i-jo-h)" stroke="none" opacity="0.7" d=""/>' +
    TRAITS + ' stroke-width="1.6"><path data-role="pot" d=""/></g>' +
    '<path data-role="inj" fill="none" stroke-width="3" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    '<path data-role="conso" fill="none" stroke-width="2.2" stroke-dasharray="7 5" style="stroke: var(--serie-3)" d=""/>' +
    TRAITS + ' stroke-width="1" stroke-dasharray="2 4"><path data-role="plafond" d=""/></g>' +
    ECRITS + '<g data-role="etiquettes"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { nmod: 252, Gmax: 1000, TaMax: 25, weekend: false, tanphi: false };

  const valeurs = api.sim.valeurs("#i-journee-valeurs", [
    { id: "pot", libelle: "Énergie disponible en sortie d'onduleur", unite: "kWh", decimales: 0 },
    { id: "ecr", libelle: "Énergie écrêtée, part et durée", format: (v) => v },
    { id: "auto", libelle: "Énergie autoconsommée par le site", format: (v) => v },
    { id: "res", libelle: "Énergie injectée dans le réseau", format: (v) => v },
    { id: "pointe", libelle: "Pointe d'injection dans le réseau", unite: "kW", decimales: 1 },
    { id: "pr", libelle: "Rapport de performance du jour, hors pertes alternatives", decimales: 3 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const Pc = etat.nmod * 0.43;
    const { serie, bilan } = journee(Pc, etat.Gmax, etat.TaMax, etat.weekend, etat.tanphi);
    role("pot").setAttribute("d", chemin(serie.map((q) => [X(q.t), Y(q.pot)])));
    role("inj").setAttribute("d", chemin(serie.map((q) => [X(q.t), Y(q.inj)])));
    role("conso").setAttribute("d", chemin(serie.map((q) => [X(q.t), Y(q.conso)])));
    const hautE = serie.map((q) => [X(q.t), Y(q.pot)]);
    const basE = serie.map((q) => [X(q.t), Y(q.inj)]).reverse();
    role("ecrete").setAttribute("d", bilan.ecr > 0.01 ? chemin(hautE.concat(basE)) + "Z" : "");
    const hautI = serie.map((q) => [X(q.t), Y(Math.max(q.inj, q.conso))]);
    const basI = serie.map((q) => [X(q.t), Y(q.conso)]).reverse();
    role("injecte").setAttribute("d", chemin(hautI.concat(basI)) + "Z");
    role("plafond").setAttribute("d", "M80 " + f1(Y(bilan.Pmax)) + "H860");
    role("etiquettes").innerHTML = texte(84, Y(bilan.Pmax) - 6, "plafond des onduleurs " + dec(api, bilan.Pmax, 1) + " kW", ' font-size="11"');
    const pc = (x) => (bilan.pot > 0 ? dec(api, (100 * x) / bilan.pot, 1) : "0") + " %";
    if (valeurs) {
      valeurs.maj({
        pot: bilan.pot,
        ecr: dec(api, bilan.ecr, 1) + " kWh ; " + pc(bilan.ecr) + " ; " + dec(api, bilan.hEcr, 1) + " h",
        auto: dec(api, bilan.auto, 0) + " kWh ; " + (bilan.inj > 0 ? dec(api, (100 * bilan.auto) / bilan.inj, 0) : "0") + " % de la production",
        res: dec(api, bilan.res, 0) + " kWh ; " + (bilan.inj > 0 ? dec(api, (100 * bilan.res) / bilan.inj, 0) : "0") + " % de la production",
        pointe: bilan.pointe,
        pr: bilan.PR,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#i-journee-boutons"), [
    { libelle: "Jour ouvré", groupe: "jour", actif: true, action: () => { etat.weekend = false; rendre(); } },
    { libelle: "Week-end", groupe: "jour", actif: false, action: () => { etat.weekend = true; rendre(); } },
    { libelle: "Consigne tan φ = -0,33", bascule: true, actif: false, action: (actif) => { etat.tanphi = actif; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#i-journee-curseurs",
    [
      { id: "nmod", libelle: "Champ : nombre de modules de 430 Wc", min: 120, max: 380, pas: 2, valeur: 252, format: (v) => dec(api, v, 0) + " modules, " + dec(api, v * 0.43, 2) + " kWc" },
      { id: "Gmax", libelle: "Irradiance maximale de la journée", min: 400, max: 1100, pas: 10, valeur: 1000, format: (v) => dec(api, v, 0) + " W/m²" },
      { id: "TaMax", libelle: "Température maximale de l'air", min: 0, max: 45, pas: 1, valeur: 25, format: (v) => dec(api, v, 0) + " °C" },
    ],
    (lues) => {
      etat.nmod = lues.nmod;
      etat.Gmax = lues.Gmax;
      etat.TaMax = lues.TaMax;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

/** Correction de K5 : courbe P-V de la chaîne ombrée, deux maxima. */
function visuelK5(conteneur, moteurApi) {
  const rep = axes(moteurApi, { X0: 80, X1: 700, Y0: 30, Y1: 230 }, { xMin: 0, xMax: 600, xPas: 100, yMin: 0, yMax: 6500, yPas: 1000, yTitre: "P en W", xTitre: "V en volts" });
  const courbe = courbeChaine(14, 2, 0.3);
  const ref = courbeChaine(14, 0, 1);
  const maxima = maximaLocaux(courbe);
  let s = rep.dessin;
  s += TRAITS + ' stroke-width="1.3" stroke-dasharray="6 5" opacity="0.7"><path d="' + chemin(ref.map((q) => [rep.X(q.V), rep.Y(q.P)])) + '"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="' + chemin(courbe.map((q) => [rep.X(q.V), rep.Y(q.P)])) + '"/></g>';
  s += '<g fill="currentColor" stroke="none">' + maxima.map((m) => '<path d="' + losange(rep.X(m.V), rep.Y(m.P), 6) + '"/>').join("") + "</g>";
  s += ECRITS;
  for (const m of maxima) {
    const aDroite = m.V < 480;
    s += texte(rep.X(m.V) + (aDroite ? 10 : -12), rep.Y(m.P) - 8, moteurApi.util.formaterDecimal(m.P, 0) + " W sous " + moteurApi.util.formaterDecimal(m.V, 0) + " V", ' font-size="11"' + (aDroite ? "" : ' text-anchor="end"'));
  }
  s += texte(80, 292, "tirets : sans ombre, 6022 W ; trait plein : deux sous-chaînes à 30 % ; losanges : maxima locaux", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 302", s, "Le maximum global reste à plein courant, les sous-chaînes ombrées étant contournées.");
}

/** Correction de K6 : tensions à vide comparées. */
function visuelK6(conteneur, moteurApi) {
  const X = (v) => 60 + ((v - 470) / 70) * 600;
  let s = TRAITS + ' stroke-width="1.4"><path d="M60 150H660"/>';
  let e = ECRITS;
  for (let v = 470; v <= 540; v += 10) {
    s += '<path d="M' + f1(X(v)) + ' 150v6"/>';
    e += texteC(X(v), 172, String(v), ' font-size="11"');
  }
  s += "</g>" + TRAITS + ' stroke-width="2.4"><path d="M' + f1(X(527.6)) + " 40V140M" + f1(X(515.0)) + " 60V140M" + f1(X(489.9)) + ' 80V140"/></g>';
  e += texteC(X(527.6), 32, "14 modules : 527,6 V", ' font-size="11"');
  e += texteC(X(515.0), 52, "41 sous-chaînes : 515,0 V", ' font-size="11"');
  e += texteC(X(489.9), 72, "13 modules : 489,9 V", ' font-size="11"');
  e += texte(60, 200, "écart mesuré : 12,6 V = un tiers de module = une sous-chaîne court-circuitée", ' font-size="11"');
  e += texte(60, 220, "un module manquant donnerait 37,7 V d'écart ; un ombrage partiel ne change presque ni V_oc ni I_sc", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 232", s + e, "Tensions à vide attendues à 850 W/m² et 35 °C, modèle à une diode.");
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pv-k1-puissance",
      titre: "Puissance d'un module en conditions réelles",
      niveau: "fondamental",
      enonce:
        "<p>Le module de $430\\ \\mathrm{Wc}$, de coefficient $\\gamma = -0{,}30\\ \\%/\\mathrm{K}$, reçoit $800\\ \\mathrm{W/m^2}$ et ses cellules sont à $50\\ \\mathrm{^\\circ C}$. Quelle puissance maximale fournit-il, en watts ?</p>",
      valeur: 430 * 0.8 * (1 - 0.003 * 25),
      unite: "W",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Puissance $P_{mpp}$",
      etapes: [
        { texte: "$P_{mpp} \\approx P_{STC}\\,(G/G_{STC})\\,[1 + \\gamma\\,(T_c - 25)]$." },
        { texte: "$430 \\times 0{,}8 \\times [1 - 0{,}003 \\times 25] = 344 \\times 0{,}925 = 318{,}2\\ \\mathrm{W}$.", note: "Le modèle à une diode donne $318{,}4\\ \\mathrm{W}$ : la loi linéaire suffit ici. Contrôle : $74\\ \\%$ de la puissance crête pour $80\\ \\%$ de l'irradiance." },
      ],
      visuelCorrection: correctionEtapes(["P = 430 × (800 / 1000) × [1 - 0,003 × (50 - 25)]", "  = 344 × 0,925", "  = 318,2 W"], "Correction en irradiance puis en température."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pv-k2-temperature",
      titre: "Température des cellules",
      niveau: "fondamental",
      enonce:
        "<p>Un module de $T_{NOCT} = 43\\ \\mathrm{^\\circ C}$ reçoit $900\\ \\mathrm{W/m^2}$ par un air à $30\\ \\mathrm{^\\circ C}$. Estimez la température de ses cellules.</p>",
      valeur: 30 + (23 / 800) * 900,
      unite: "°C",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Température $T_c$",
      etapes: [
        { texte: "$T_c \\approx T_a + (T_{NOCT} - 20)\\,G/800$." },
        { texte: "$T_c = 30 + 23 \\times 900/800 = 30 + 25{,}9 = 55{,}9\\ \\mathrm{^\\circ C}$.", note: "Soit $30{,}9\\ \\mathrm{K}$ au-dessus des conditions standard : $9{,}3\\ \\%$ de puissance perdue avec $\\gamma = -0{,}30\\ \\%/\\mathrm{K}$." },
      ],
      visuelCorrection: correctionEtapes(["T_c = T_a + (T_NOCT - 20) × G / 800", "    = 30 + 23 × 900 / 800", "    = 30 + 25,9 = 55,9 °C"], "Bilan thermique linéaire du module."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pv-k3-chaine",
      titre: "Longueur maximale d'une chaîne",
      niveau: "intermédiaire",
      enonce:
        "<p>Un autre module a $V_{oc} = 49{,}5\\ \\mathrm{V}$ et $\\beta = -0{,}27\\ \\%/\\mathrm{K}$. L'onduleur admet $1100\\ \\mathrm{V}$ en entrée et l'air descend à $-10\\ \\mathrm{^\\circ C}$ au plus froid. Combien de modules au plus peut-on placer en série ?</p>",
      valeur: 20,
      unite: "modules",
      tolerance: 0.001,
      chiffres: 0,
      libelleChamp: "Nombre maximal $N$",
      etapes: [
        { texte: "Au lever du jour, les cellules sont à la température de l'air : $T_c = -10\\ \\mathrm{^\\circ C}$, soit $T_c - 25 = -35\\ \\mathrm{K}$." },
        { texte: "$V_{oc}(-10) = 49{,}5 \\times [1 + 0{,}0027 \\times 35] = 49{,}5 \\times 1{,}0945 = 54{,}18\\ \\mathrm{V}$." },
        { texte: "$N \\leq 1100/54{,}18 = 20{,}3$, on arrondit vers le bas : $N = 20$.", note: "Avec $V_{oc}$ à $25\\ \\mathrm{^\\circ C}$, on aurait trouvé $22$ modules : $1192\\ \\mathrm{V}$ par grand froid, l'onduleur serait détruit." },
      ],
      visuelCorrection: correctionEtapes(["V_oc(-10) = 49,5 × [1 + 0,0027 × 35] = 54,18 V", "N ≤ 1100 / 54,18 = 20,3", "N = 20 : arrondi vers le bas pour une borne supérieure"], "Tension maximale au plus froid."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pv-k4-productible",
      titre: "Productible d'une ombrière",
      niveau: "intermédiaire",
      enonce:
        "<p>Une ombrière de parking de $50\\ \\mathrm{kWc}$ reçoit $1750\\ \\mathrm{kWh/m^2}$ par an dans le plan de ses modules ; le bilan des pertes donne un rapport de performance de $0{,}78$. Quelle énergie produit-elle par an, en kilowattheures ?</p>",
      valeur: 50 * 1750 * 0.78,
      unite: "kWh",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Énergie annuelle $E$",
      etapes: [
        { texte: "$Y_r = H_i/G_{STC} = 1750\\ \\mathrm{h}$." },
        { texte: "$E = P_c\\,Y_r\\,PR = 50 \\times 1750 \\times 0{,}78 = 68\\,250\\ \\mathrm{kWh}$.", note: "Rendement final $Y_f = 1365\\ \\mathrm{kWh/kWc}$ ; un rapport de $0{,}78$, dans le bas de la fourchette usuelle, invite à examiner le bilan des pertes." },
      ],
      visuelCorrection: correctionEtapes(["Y_r = 1750 kWh/m² / 1 kW/m² = 1750 h", "E = 50 kWc × 1750 h × 0,78", "  = 68 250 kWh par an"], "Puissance crête, heures équivalentes, rapport de performance."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pv-k5-ombrage",
      titre: "Meilleur point d'une chaîne ombrée",
      niveau: "avancé",
      enonce:
        "<p>Une chaîne de $14$ modules du site, aux conditions standard, fournit $6022\\ \\mathrm{W}$ sous $453{,}6\\ \\mathrm{V}$ et $13{,}28\\ \\mathrm{A}$. Chaque module comporte trois sous-chaînes protégées par une diode de dérivation dont la tension de conduction vaut $0{,}5\\ \\mathrm{V}$. Deux sous-chaînes, dans deux modules différents, ne reçoivent plus que $30\\ \\%$ de l'irradiance. En raisonnant sur les deux façons de faire fonctionner la chaîne, estimez la puissance au maximum global, en watts.</p>",
      valeur: 6022 * (40 / 42) - 2 * 0.5 * 13.28,
      unite: "W",
      tolerance: 0.02,
      chiffres: 0,
      libelleChamp: "Puissance au maximum global",
      etapes: [
        { texte: "Première façon, à plein courant, $13{,}28\\ \\mathrm{A}$ : les deux sous-chaînes ombrées ne peuvent pas le fournir, leurs diodes conduisent ; restent $40$ sous-chaînes sur $42$, et les deux diodes consomment chacune $0{,}5\\ \\mathrm{V}$." },
        { texte: "$P_A \\approx 6022 \\times 40/42 - 2 \\times 0{,}5 \\times 13{,}28 = 5735 - 13 = 5722\\ \\mathrm{W}$, sous environ $431\\ \\mathrm{V}$." },
        { texte: "Seconde façon, au courant des cellules ombrées, environ $0{,}3 \\times 13{,}94 = 4{,}2\\ \\mathrm{A}$ : toutes les sous-chaînes travaillent, la chaîne monte vers sa tension de circuit ouvert, et l'on obtient environ $2{,}2\\ \\mathrm{kW}$ selon le modèle, sous $522\\ \\mathrm{V}$." },
        { texte: "Le maximum global est donc le premier : $5722\\ \\mathrm{W}$, $95\\ \\%$ de la puissance sans ombre.", note: "Une estimation grossière de la seconde façon par $0{,}3 \\times 6022 = 1807\\ \\mathrm{W}$ la sous-estime : à faible courant, les cellules éclairées travaillent près de leur tension de circuit ouvert, plus haut que $V_{mpp}$." },
      ],
      visuelCorrection: visuelK5,
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "pv-k6-diagnostic",
      titre: "Une chaîne à tension à vide réduite",
      niveau: "diagnostic",
      enonce:
        "<p>À la mise en service, sous $850\\ \\mathrm{W/m^2}$ et des cellules à $35\\ \\mathrm{^\\circ C}$, on mesure la tension à vide des $18$ chaînes de $14$ modules, déconnectées de l'onduleur. Dix-sept chaînes affichent $527$ à $528\\ \\mathrm{V}$ ; la chaîne 11 affiche $515\\ \\mathrm{V}$. Son courant de court-circuit est identique à celui des autres, $11{,}9\\ \\mathrm{A}$. Quelle hypothèse vérifier en premier ?</p>",
      options: [
        { texte: "Une diode de dérivation en court-circuit dans l'un des modules de la chaîne 11", juste: true },
        { texte: "Un module manquant dans la chaîne 11, câblée avec 13 modules" },
        { texte: "Un ombrage partiel de la chaîne 11 au moment de la mesure" },
        { texte: "Un connecteur desserré, donc résistif, dans la chaîne 11" },
      ],
      etapes: [
        { texte: "L'écart vaut $527{,}6 - 515{,}0 = 12{,}6\\ \\mathrm{V}$, soit un tiers de la tension à vide d'un module, $37{,}7/3 = 12{,}6\\ \\mathrm{V}$ : une sous-chaîne entière ne produit plus de tension." },
        { texte: "Un module manquant retirerait $37{,}7\\ \\mathrm{V}$. Un ombrage partiel ne change presque ni la tension à vide, logarithmique en irradiance, ni le courant de court-circuit de la chaîne, les sous-chaînes ombrées étant contournées par leurs diodes : il ne peut pas expliquer $12{,}6\\ \\mathrm{V}$. Un connecteur résistif ne se voit pas à vide, faute de courant." },
        { texte: "Reste la diode de dérivation en court-circuit, souvent détruite par une surtension de foudre ou un point chaud : elle court-circuite en permanence sa sous-chaîne.", note: "Vérification : thermographie en fonctionnement, la diode et la sous-chaîne court-circuitée chauffent ; puis $V_{oc}$ module par module. Le module est à remplacer ou sa boîte de jonction à réparer." },
      ],
      visuelCorrection: visuelK6,
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "pv-k7-concept",
      titre: "Pourquoi un fusible ne protège pas une chaîne",
      niveau: "conceptuel",
      enonce:
        "<p>Sur un départ alternatif, un disjoncteur élimine un court-circuit en quelques millisecondes. Expliquez, sans calcul long, pourquoi aucun fusible ni disjoncteur ne peut éliminer un court-circuit franc entre les bornes d'une chaîne photovoltaïque, et à quoi servent alors les fusibles de chaînes quand on en pose.</p>",
      motsCles: [["source de courant", "courant limite", "limite", "isc", "court-circuit"], ["1,05", "proche", "voisin", "a peine", "nominal", "service"], ["inverse", "autres chaines", "parallele", "retour"]],
      minimum: 2,
      exemple: "Trois phrases : ce que vaut le courant de court-circuit d'une chaîne, ce qu'un fusible sait distinguer, et d'où peut venir un courant dangereux.",
      etapes: [
        { texte: "Une chaîne est une source de courant : son courant de court-circuit ne vaut que $1{,}05$ fois son courant de service, $13{,}94$ contre $13{,}28\\ \\mathrm{A}$." },
        { texte: "Un fusible ou un disjoncteur réagit à un courant nettement supérieur à son calibre : il ne peut distinguer ce court-circuit d'un fonctionnement normal, et le court-circuit d'une chaîne seule n'est d'ailleurs pas dangereux pour ses câbles, dimensionnés pour ce courant." },
        { texte: "Le danger vient des autres chaînes en parallèle, qui peuvent toutes débiter dans la chaîne en défaut, en sens inverse : les fusibles de chaînes limitent ce courant inverse, quand $(N_p - 1)$ fois le courant de court-circuit, majoré, dépasse le courant inverse admissible du module.", note: "La vraie protection contre les défauts d'un champ repose sur le contrôle d'isolement de l'onduleur, la qualité du matériel et de la pose, et la coupure par l'interrupteur-sectionneur continu." },
      ],
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function dessinCourbeQuiz() {
  const X = (v) => 60 + (v / 40) * 560;
  const Y = (i) => 230 - (i / 15) * 190;
  const p = parametres(1000, 25);
  const pts = [];
  for (let k = 0; k <= 120; k += 1) {
    const V = (38.9 * k) / 120;
    pts.push([X(V), Y(Math.max(0, courant(p, V)))]);
  }
  let s = TRAITS + ' stroke-width="1.4"><path d="M60 30V230H640"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="' + chemin(pts) + '"/></g>';
  s += ECRITS + texte(66, 26, "I en A", ' font-size="11"') + texte(640, 252, "V en volts", ' font-size="11" text-anchor="end"');
  s += texte(X(0) - 8, Y(13.94) + 4, "13,9", ' font-size="10" text-anchor="end"') + texteC(X(38.9), 246, "38,9", ' font-size="10"') + "</g>";
  return s;
}

const VISUELS_QUIZ = [
  etapes(["I_sc : +0,046 %/K, le photocourant augmente un peu", "I_0 : multiplié par environ 5 tous les 10 K", "V_oc et P_mpp baissent"], "Effets de la température."),
  etapes(["V_oc ≈ n N_s V_T ln(I_ph / I_0)", "G divisée par 2 : V_oc - 1,450 × ln 2 = V_oc - 1,0 V", "soit environ -2,6 % seulement"], "Dépendance logarithmique de V_oc."),
  etapes(["T_c = 35 + (45 - 20) × 800 / 800", "    = 35 + 25 = 60 °C"], "Température des cellules."),
  etapes(["P = 430 × 0,6 × [1 - 0,003 × 20]", "  = 258 × 0,94 = 242,5 W"], "Irradiance puis température."),
  etapes(["sous-chaîne ombrée : ne fournit plus le courant de la chaîne", "sans diode : tension inverse, point chaud", "avec diode : contournée, une sous-chaîne perdue"], "Rôle de la diode de dérivation."),
  () => ({
    viewBox: "0 0 660 260",
    dessin:
      dessinCourbeQuiz() +
      '<g fill="currentColor" stroke="none"><path d="' + losange(60 + (32.4 / 40) * 560, 230 - (13.28 / 15) * 190, 7) + '"/></g>' +
      ECRITS + texte(60 + (32.4 / 40) * 560 - 12, 230 - (13.28 / 15) * 190 - 12, "P_max dans le coude", ' font-size="11" text-anchor="end"') + "</g>",
    legende: "Le point de puissance maximale se trouve dans le coude, entre le palier de courant et la branche de tension.",
  }),
  etapes(["FF = V_mpp I_mpp / (V_oc I_sc)", "   = 41,5 × 10,6 / (49,5 × 11,2)", "   = 439,9 / 554,4 = 0,793"], "Facteur de forme."),
  etapes(["courant inverse ≈ (N_p - 1) × 1,25 × I_sc", "= 1 × 1,25 × 14,23 = 17,8 A", "inférieur aux 25 A admissibles : pas de fusible"], "Fusibles de chaînes."),
  etapes(["boucle à verrouillage de phase sur la tension du réseau", "courants sinusoïdaux injectés, bus continu régulé", "l'onduleur suit la tension, il ne l'impose pas"], "Onduleur raccordé au réseau."),
  etapes(["E = 36 kWc × 1700 h × 0,80", "  = 48 960 kWh", "  = 48,96 MWh par an"], "Productible."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>À irradiance constante, quelles grandeurs augmentent quand la température des cellules monte ?</p>",
        options: [
          { texte: "Le courant de court-circuit $I_{sc}$", juste: true },
          { texte: "Le courant de saturation $I_0$ de la diode", juste: true },
          { texte: "La tension de circuit ouvert $V_{oc}$" },
          { texte: "La puissance maximale $P_{mpp}$" },
        ],
        multiple: true,
        explication: "$I_{sc}$ gagne environ $0{,}05\\ \\%/\\mathrm{K}$ et $I_0$ croît très vite ; $V_{oc}$ et $P_{mpp}$ baissent d'environ $0{,}25$ à $0{,}30\\ \\%/\\mathrm{K}$.",
        resume: "Effets de la température",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Diviser l'irradiance par deux divise environ par deux la tension de circuit ouvert d'un module.</p>",
        reponse: false,
        explication: "La tension de circuit ouvert ne dépend que du logarithme du photocourant : elle perd $n N_s V_T \\ln 2 \\approx 1{,}0\\ \\mathrm{V}$ sur $38{,}9\\ \\mathrm{V}$. C'est le courant qui est divisé par deux.",
        resume: "V_oc et irradiance",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Module de $T_{NOCT} = 45\\ \\mathrm{^\\circ C}$, air à $35\\ \\mathrm{^\\circ C}$, irradiance de $800\\ \\mathrm{W/m^2}$. Température des cellules, en degrés Celsius ?</p>",
        valeur: 60,
        unite: "°C",
        tolerance: 0.01,
        explication: "$T_c = 35 + (45 - 20) \\times 800/800 = 60\\ \\mathrm{^\\circ C}$.",
        resume: "Température des cellules",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Le module de $430\\ \\mathrm{Wc}$, $\\gamma = -0{,}30\\ \\%/\\mathrm{K}$, reçoit $600\\ \\mathrm{W/m^2}$ avec des cellules à $45\\ \\mathrm{^\\circ C}$. Puissance maximale, en watts ?</p>",
        valeur: 430 * 0.6 * 0.94,
        unite: "W",
        tolerance: 0.01,
        explication: "$430 \\times 0{,}6 \\times [1 - 0{,}003 \\times 20] = 258 \\times 0{,}94 = 242{,}5\\ \\mathrm{W}$.",
        resume: "Puissance corrigée",
      },
      {
        type: "courte",
        enonce: repere(4) + "<p>Pourquoi chaque tiers d'un module est-il protégé par une diode de dérivation ?</p>",
        motsCles: [["ombr", "masqu"], ["point chaud", "chauff", "inverse", "dissip"], ["contourn", "derivation", "court-circuit", "chemin", "evite"]],
        minimum: 2,
        explication: "Une sous-chaîne ombrée ne peut plus fournir le courant de la chaîne ; sans diode, elle serait polarisée en inverse et dissiperait la puissance des autres, jusqu'au point chaud. La diode offre un chemin de contournement : on perd un tiers de module, pas la chaîne.",
        resume: "Diode de dérivation",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur cette courbe I-V d'un module aux conditions standard, où se trouve le point de puissance maximale ?</p>",
        consigne: "Cliquez sur la zone correspondante.",
        viewBox: "0 0 660 260",
        dessin: dessinCourbeQuiz(),
        zones: [
          { x: 70, y: 40, largeur: 300, hauteur: 50, etiquette: "palier de courant" },
          { x: 420, y: 50, largeur: 120, hauteur: 110, etiquette: "coude", juste: true },
          { x: 548, y: 150, largeur: 80, hauteur: 82, etiquette: "branche proche de V_oc" },
        ],
        explication: "Sur le palier, la tension est trop faible ; près de $V_{oc}$, le courant s'effondre. Le produit $VI$ est maximal dans le coude, à $32{,}4\\ \\mathrm{V}$ et $13{,}28\\ \\mathrm{A}$.",
        resume: "Lecture d'une courbe I-V",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Un module a $V_{mpp} = 41{,}5\\ \\mathrm{V}$, $I_{mpp} = 10{,}6\\ \\mathrm{A}$, $V_{oc} = 49{,}5\\ \\mathrm{V}$ et $I_{sc} = 11{,}2\\ \\mathrm{A}$. Facteur de forme ?</p>",
        valeur: (41.5 * 10.6) / (49.5 * 11.2),
        unite: "",
        tolerance: 0.01,
        explication: "$FF = 439{,}9/554{,}4 = 0{,}793$.",
        resume: "Facteur de forme",
      },
      {
        type: "qcm",
        enonce: repere(7) + "<p>Deux chaînes en parallèle sur une même entrée, $I_{sc} = 14{,}23\\ \\mathrm{A}$ au plus chaud, courant inverse admissible du module $25\\ \\mathrm{A}$, majoration usuelle de $25\\ \\%$. Faut-il des fusibles de chaînes ?</p>",
        options: [
          "Non, le courant inverse possible, $17{,}8\\ \\mathrm{A}$, reste sous les $25\\ \\mathrm{A}$ admissibles",
          "Oui, pour éliminer les courts-circuits de chaque chaîne",
          "Oui, car deux chaînes en parallèle doublent le courant",
          "Non, car un champ photovoltaïque ne peut jamais produire de courant inverse",
        ],
        bonnes: [0],
        explication: "Une chaîne en défaut ne peut recevoir que le courant de l'autre : $1 \\times 1{,}25 \\times 14{,}23 = 17{,}8\\ \\mathrm{A}$. Avec trois chaînes ou plus, il faudrait refaire le calcul.",
        resume: "Fusibles de chaînes",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>Un onduleur photovoltaïque raccordé au réseau se comporte comme une source de courant synchronisée sur la tension du réseau.</p>",
        reponse: true,
        explication: "Sa boucle à verrouillage de phase suit la tension mesurée ; sa régulation injecte le courant qui maintient son bus continu. Il n'impose pas la tension.",
        resume: "Nature de l'onduleur",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Une toiture de $36\\ \\mathrm{kWc}$ reçoit $1700\\ \\mathrm{kWh/m^2}$ par an, avec un rapport de performance de $0{,}80$. Production annuelle, en mégawattheures ?</p>",
        valeur: (36 * 1700 * 0.8) / 1000,
        unite: "MWh",
        tolerance: 0.01,
        explication: "$E = 36 \\times 1700 \\times 0{,}80 = 48\\,960\\ \\mathrm{kWh} = 48{,}96\\ \\mathrm{MWh}$.",
        resume: "Productible",
      },
    ],
    { titre: "Dix questions sur le photovoltaïque" }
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
      { categorie: "Physique", question: "D'où vient le courant d'une cellule ?", reponse: "Chaque photon d'énergie supérieure à $1{,}12\\ \\mathrm{eV}$ crée une paire électron-trou que le champ de la jonction sépare : le photocourant est proportionnel au flux de photons." },
      { categorie: "Modèle", question: "Quels sont les éléments du modèle à une diode ?", reponse: "Source de courant $I_{ph}$, diode $I_0$ et $n$ pour la jonction, $R_{sh}$ pour les fuites, $R_s$ pour les contacts et conducteurs." },
      { categorie: "Points", question: "Que valent $I_{sc}$ et $V_{oc}$ ?", reponse: "$I_{sc} \\approx I_{ph}$, proportionnel à $G$ ; $V_{oc} \\approx n N_s V_T \\ln(I_{ph}/I_0)$, presque insensible à $G$, environ $0{,}7\\ \\mathrm{V}$ par cellule." },
      { categorie: "Maximum", question: "Quelle condition définit le point de puissance maximale ?", reponse: "$\\mathrm{d}P/\\mathrm{d}V = 0$, soit $\\mathrm{d}I/\\mathrm{d}V = -I/V$ : la pente de la courbe égale l'opposé de la conductance de la charge." },
      { categorie: "Température", question: "Que fait la chaleur à un module ?", reponse: "Le courant augmente à peine, la tension baisse : environ $-0{,}3\\ \\%/\\mathrm{K}$ sur la puissance, $-13{,}5\\ \\%$ à $70\\ \\mathrm{^\\circ C}$." },
      { categorie: "Convention", question: "Qu'est-ce qu'un watt-crête ?", reponse: "La puissance aux conditions standard : $1000\\ \\mathrm{W/m^2}$, cellules à $25\\ \\mathrm{^\\circ C}$, spectre AM1,5. Une convention de comparaison, pas une puissance de service." },
      { categorie: "Chaîne", question: "Comment encadrer la longueur d'une chaîne ?", reponse: "$V_{oc}$ au plus froid sous la tension maximale ; $V_{mpp}$ au plus froid sous le haut de la fenêtre MPPT ; $V_{mpp}$ au plus chaud et par faible éclairement au-dessus du bas." },
      { categorie: "Ombrage", question: "Que provoque un ombrage partiel ?", reponse: "Des sous-chaînes contournées par leurs diodes et plusieurs maxima sur la courbe P-V ; un MPPT sans balayage global peut rester sur un maximum local." },
      { categorie: "Productible", question: "Comment estimer la production annuelle ?", reponse: "$E = P_c\\,Y_r\\,PR$ : puissance crête, heures équivalentes $H_i/G_{STC}$ et rapport de performance, $0{,}80$ à $0{,}85$ pour une installation récente." },
      { categorie: "Sécurité", question: "Pourquoi le courant continu photovoltaïque est-il traître ?", reponse: "La source ne se coupe pas tant qu'il y a de la lumière, $I_{sc}$ n'excède $I_{mpp}$ que de $5\\ \\%$ et l'arc continu ne s'éteint pas seul : on ouvre le sectionneur avant tout connecteur." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["V_mpp(70) = 32,4 × [1 - 0,003 × 45]", "          = 32,4 × 0,865 = 28,03 V"], "Tension de puissance maximale au plus chaud."),
  etapes(["parti de V_oc, l'algorithme gravit la première bosse", "il s'y arrête : maximum local", "remède : départ plus bas et balayage global"], "Piège des maxima locaux."),
  etapes(["toutes les chaînes ensemble, même proportion", "tension presque inchangée", "signature d'une baisse d'irradiance"], "Lecture des courants de chaînes."),
  etapes(["a_max = Σ T_i + Σ τ_i", "      = 1 + 0,5 + 1 + 1 + 0,02", "      = 3,52 s"], "Âge maximal d'une donnée."),
  etapes(["silence : pas de variation au-delà de d ?", "ou source muette, ou lien coupé ?", "seul le rafraîchissement d'intégrité tranche"], "Ambiguïté du silence."),
  etapes(["ΔU ≈ (R P2 + X Q2) / U2", "   = (0,05 × (-85 000) + 0,04 × 28 000) / 410", "   = -7,63 V : U2 dépasse U1 de 7,63 V"], "Élévation de tension par injection."),
  etapes(["écart restant : e^(-t/τ)", "95 % atteints quand e^(-t/τ) = 0,05, soit t = 3 τ", "t = 3 × 7 min = 21 min"], "Premier ordre."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Le module a $V_{mpp} = 32{,}4\\ \\mathrm{V}$ aux conditions standard ; on prend pour $V_{mpp}$ le coefficient $\\gamma = -0{,}30\\ \\%/\\mathrm{K}$. Tension de puissance maximale à $70\\ \\mathrm{^\\circ C}$, en volts ?</p>",
        valeur: 32.4 * 0.865,
        unite: "V",
        tolerance: 0.005,
        explication: "$32{,}4 \\times (1 - 0{,}003 \\times 45) = 28{,}03\\ \\mathrm{V}$ ; le modèle à une diode donne $27{,}8\\ \\mathrm{V}$.",
        resume: "V_mpp au chaud",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Un algorithme de perturbation et observation trouve toujours le maximum global d'une chaîne partiellement ombrée.</p>",
        reponse: false,
        explication: "Il s'arrête sur le premier maximum qu'il gravit, qui peut être local. Les onduleurs ajoutent un balayage global périodique.",
        resume: "MPPT et maxima locaux",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. À midi, toutes les chaînes d'un onduleur perdent ensemble $20\\ \\%$ de courant en quelques secondes, leur tension restant presque inchangée. Cause la plus probable ?</p>",
        options: ["Un passage nuageux", "Un échauffement des modules", "Une diode de dérivation en court-circuit", "Une chaîne ouverte"],
        bonnes: [0],
        explication: "Le courant suit l'irradiance, et toutes les chaînes réagissent ensemble. Un échauffement ferait baisser la tension, pas le courant ; une diode ou une chaîne ouverte ne toucherait qu'une chaîne.",
        resume: "Signature d'un nuage",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent, <a href=\"#/cours/scada-supervision-et-cybersecurite-industrielle\">SCADA, supervision et cybersécurité industrielle</a>. Un onduleur rafraîchit ses registres chaque seconde ; la passerelle les lit en $0{,}5\\ \\mathrm{s}$ de cycle ; le serveur scrute la passerelle chaque seconde et traite en $20\\ \\mathrm{ms}$ ; l'écran se rafraîchit chaque seconde. Âge maximal d'une puissance affichée, en secondes ?</p>",
        valeur: 3.52,
        unite: "s",
        tolerance: 0.01,
        explication: "$a_{max} = 1 + 0{,}5 + 1 + 1 + 0{,}02 = 3{,}52\\ \\mathrm{s}$ : une période d'attente par maillon échantillonné, plus le traitement.",
        resume: "Âge d'une donnée",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Cours précédent, <a href=\"#/cours/scada-supervision-et-cybersecurite-industrielle\">SCADA, supervision et cybersécurité industrielle</a>. En transmission sur changement, un silence prolongé de l'onduleur prouve que sa puissance n'a pas varié de plus de la bande morte.</p>",
        reponse: false,
        explication: "Le silence peut aussi venir d'une source muette ou d'un lien coupé : seul un rafraîchissement d'intégrité surveillé lève l'ambiguïté.",
        resume: "Silence",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours <a href=\"#/cours/flux-de-puissance\">Flux de puissance</a>. Une liaison de résistance $0{,}05\\ \\mathrm{\\Omega}$ et de réactance $0{,}04\\ \\mathrm{\\Omega}$ relie le réseau, côté 1, au site, côté 2, sous $U_2 = 410\\ \\mathrm{V}$. Le site injecte $85\\ \\mathrm{kW}$, soit $P_2 = -85\\ \\mathrm{kW}$ consommés, et absorbe $Q_2 = 28\\ \\mathrm{kvar}$. De combien de volts la tension côté site dépasse-t-elle celle côté réseau ?</p>",
        valeur: 7.63,
        unite: "V",
        tolerance: 0.01,
        explication: "$\\Delta U = U_1 - U_2 \\approx (R P_2 + X Q_2)/U_2 = (0{,}05 \\times (-85\\,000) + 0{,}04 \\times 28\\,000)/410 = -7{,}63\\ \\mathrm{V}$ : $U_2$ dépasse $U_1$ de $7{,}63\\ \\mathrm{V}$. Sans le réactif, l'élévation serait de $10{,}4\\ \\mathrm{V}$.",
        resume: "Élévation de tension",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours <a href=\"#/cours/modelisation-des-systemes-dynamiques\">Modélisation des systèmes dynamiques</a>. La température d'un module se comporte comme un premier ordre de constante de temps $\\tau = 7\\ \\mathrm{min}$. Après la fin brusque d'un passage nuageux, au bout de combien de minutes a-t-elle parcouru $95\\ \\%$ de son écart final ?</p>",
        valeur: 21,
        unite: "min",
        tolerance: 0.02,
        explication: "Pour un premier ordre, l'écart restant vaut $e^{-t/\\tau}$ ; $95\\ \\%$ sont atteints à $t = \\tau \\ln 20 \\approx 3\\,\\tau = 21\\ \\mathrm{min}$. D'où l'intérêt d'une moyenne sur la même fenêtre pour la température et la puissance.",
        resume: "Premier ordre thermique",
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
    titre: "Où en suis-je sur le photovoltaïque ?",
  });
  if (auto) ressources.push(auto);
}
