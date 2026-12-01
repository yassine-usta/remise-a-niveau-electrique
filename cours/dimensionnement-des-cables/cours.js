/* ==========================================================================
   cours/dimensionnement-des-cables/cours.js
   Dimensionnement des câbles : échauffement d'un câble avec coupe animée,
   diagramme de Fresnel de la chute de tension à poignée déplaçable,
   échauffement adiabatique en court-circuit avec thermomètre animé,
   section minimale de chaque critère selon la longueur, exercices, quiz,
   cartes, révision espacée et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* Données de référence de la séance. */
const RHO = 0.0225;
const X_LIN = 0.08e-3;
const U0 = 230;
const UN = 400;
const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240];
/* Courants admissibles indicatifs, cuivre PR, trois conducteurs chargés, chemin perforé, 30 °C. */
const IZ0 = [23, 32, 42, 54, 75, 100, 127, 158, 192, 246, 298, 346, 399, 456, 538];
/* Facteurs de groupement indicatifs, une couche jointive sur chemin perforé, 1 à 9 circuits. */
const KG = [1, 0.88, 0.82, 0.77, 0.75, 0.73, 0.73, 0.72, 0.72];
/* Cuivre : capacité thermique volumique, constante B et résistivité à 20 °C. */
const CV = 3.45e-3;
const B_CU = 234.5;
const RHO20 = 17.241e-6;
const K2_BRUT = (CV * (B_CU + 20)) / RHO20;
const ISOLANTS = [
  { nom: "PR", thetaI: 90, thetaF: 250 },
  { nom: "PVC", thetaI: 70, thetaF: 160 },
];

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
const POLICE = "500 11px 'JetBrains Mono', ui-monospace, monospace";

function kTheta(thetaA, thetaC = 90) {
  return Math.sqrt(Math.max(0, (thetaC - thetaA) / (thetaC - 30)));
}

function sectionTexte(api, s) {
  return (s < 10 && s % 1 !== 0 ? nb(api, s, 1) : String(s)) + " mm²";
}

/** Plus petite section normalisée supérieure ou égale à s ; null au-delà du tableau. */
function normalisee(s) {
  if (!Number.isFinite(s)) return null;
  for (const section of SECTIONS) if (section >= s - 1e-9) return section;
  return null;
}

/** Plus petite section dont le courant admissible de référence atteint iz0. */
function sectionThermique(iz0) {
  for (let i = 0; i < SECTIONS.length; i += 1) if (IZ0[i] >= iz0 - 1e-9) return SECTIONS[i];
  return null;
}

/** Interpolation logarithmique de la section pour un courant de référence donné, en continu. */
function sectionThermiqueContinue(iz0) {
  if (iz0 <= IZ0[0]) return SECTIONS[0] * Math.pow(iz0 / IZ0[0], 1 / 0.65);
  for (let i = 1; i < IZ0.length; i += 1) {
    if (iz0 <= IZ0[i]) {
      const t = Math.log(iz0 / IZ0[i - 1]) / Math.log(IZ0[i] / IZ0[i - 1]);
      return Math.exp(Math.log(SECTIONS[i - 1]) + t * Math.log(SECTIONS[i] / SECTIONS[i - 1]));
    }
  }
  return NaN;
}

function ligneH(c, repere, couleurs, y, libelle, motif = [7, 5], epaisseur = 1.4, aGauche = false) {
  const py = repere.versY(y);
  if (!Number.isFinite(py) || py < repere.boite.y - 1 || py > repere.boite.y + repere.boite.h + 1) return;
  c.save();
  c.setLineDash(motif);
  c.strokeStyle = couleurs.texte;
  c.lineWidth = epaisseur;
  c.beginPath();
  c.moveTo(repere.boite.x, py);
  c.lineTo(repere.boite.x + repere.boite.l, py);
  c.stroke();
  c.setLineDash([]);
  if (libelle) {
    c.fillStyle = couleurs.texte;
    c.font = POLICE;
    c.textAlign = aGauche ? "left" : "right";
    c.fillText(libelle, aGauche ? repere.boite.x + 4 : repere.boite.x + repere.boite.l - 4, py - 5);
  }
  c.restore();
}

function ligneV(c, repere, couleurs, x, motif = [1, 3], libelle, enBas = false, epaisseur = 1.3) {
  const px = repere.versX(x);
  if (!Number.isFinite(px) || px < repere.boite.x - 1 || px > repere.boite.x + repere.boite.l + 1) return;
  c.save();
  c.setLineDash(motif);
  c.strokeStyle = couleurs.texte;
  c.lineWidth = epaisseur;
  c.beginPath();
  c.moveTo(px, repere.boite.y);
  c.lineTo(px, repere.boite.y + repere.boite.h);
  c.stroke();
  if (libelle) {
    c.setLineDash([]);
    c.fillStyle = couleurs.texte;
    c.font = POLICE;
    c.textAlign = px > repere.boite.x + repere.boite.l * 0.7 ? "right" : "left";
    c.fillText(libelle, px + (c.textAlign === "right" ? -5 : 5), enBas ? repere.boite.y + repere.boite.h - 8 : repere.boite.y + 14);
  }
  c.restore();
}

function traceCorrection(moteurApi, conteneur, options) {
  const traceur = moteurApi.sim.traceur(conteneur, { genre: "Correction visuelle", ratio: 0.42, echantillons: 300, ...options });
  if (traceur) ressources.push(traceur);
  return traceur;
}

/** Schéma annoté inséré dans une correction, tracé progressivement. */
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

/** Lignes de calcul révélées une à une, dans un cadre. */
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

/** Ajoute un visuel animé sous le verdict de chaque question d'un quiz. */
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
   Modèles de calcul
   -------------------------------------------------------------------------- */

function chuteTri(i, l, s, cosPhi) {
  const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  return Math.sqrt(3) * i * l * ((RHO / s) * cosPhi + X_LIN * sinPhi);
}

/** Section minimale pour une chute de tension relative p (en %), NaN si impossible. */
function sectionChute(i, l, cosPhi, p) {
  const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  const disponible = (p / 100) * UN / (Math.sqrt(3) * i * l) - X_LIN * sinPhi;
  if (disponible <= 0) return NaN;
  return (RHO * cosPhi) / disponible;
}

function sectionPersonnes(l, ia, m = 1) {
  return (RHO * (1 + m) * l * ia) / (0.8 * U0);
}

function sectionCc(icc, t, k = 143) {
  return Math.sqrt(icc * icc * t) / k;
}

/* --------------------------------------------------------------------------
   Cycle de vie
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireThermique(racine, api);
  construireFresnel(racine, api);
  construireCourtCircuit(racine, api);
  construireCriteres(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(racine.querySelectorAll(".formule-cle, .encadre, #e-iz-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"), {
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
    ["#d-coupe-figure svg", 2.4],
    ["#e-coordination-figure svg", 1.8],
    ["#e-phase-figure svg", 2],
    ["#f-schema-principal svg", 2.8],
    ["#i-pompe-figure svg", 2.4],
  ];
  for (const [selecteur, duree] of schemas) {
    const svg = racine.querySelector(selecteur);
    if (svg) ressources.push(api.dessiner(svg, { duree }));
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
      id: "c1-resistance",
      titre: "Résistance d'un conducteur de cuivre",
      niveau: "fondamental",
      enonce:
        "<p>Quelle est la résistance, en milliohms, d'un conducteur de cuivre de $55\\ \\mathrm{m}$ et de $10\\ \\mathrm{mm^2}$, avec la résistivité conventionnelle $\\rho = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$ ?</p>",
      valeur: ((RHO * 55) / 10) * 1000,
      unite: "mΩ",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Résistance du conducteur",
      etapes: [
        { texte: "$R = \\rho L/S = 0{,}0225 \\times 55/10$." },
        { texte: "$R = 0{,}12375\\ \\Omega = 123{,}75\\ \\mathrm{m\\Omega}$." },
        { texte: "C'est la résistance d'une phase du départ du compresseur.", note: "La boucle de défaut, phase plus PE de même section, vaut le double : $0{,}2475\\ \\Omega$." },
      ],
      visuelCorrection: correctionEtapes(["R = ρ L / S", "= 0,0225 × 55 / 10", "= 0,12375 Ω = 123,75 mΩ"], "Résistance d'une phase."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-pertes",
      titre: "Pertes Joule d'un départ triphasé",
      niveau: "fondamental",
      enonce:
        "<p>Chaque conducteur de phase d'un départ triphasé a une résistance de $0{,}1\\ \\Omega$ et transporte $40\\ \\mathrm{A}$ efficaces. Quelles sont les pertes Joule totales du câble, en watts ?</p>",
      valeur: 3 * 0.1 * 40 * 40,
      unite: "W",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Pertes Joule",
      etapes: [
        { texte: "Par conducteur : $R I^2 = 0{,}1 \\times 40^2 = 160\\ \\mathrm{W}$." },
        { texte: "Trois conducteurs parcourus : $3 \\times 160 = 480\\ \\mathrm{W}$." },
        { texte: "Le PE ne porte aucun courant en service et n'ajoute aucune perte.", note: "En triphasé équilibré, le neutre non plus." },
      ],
      visuelCorrection: correctionEtapes(["par phase : R I² = 0,1 × 40² = 160 W", "trois phases : 3 × 160 = 480 W"], "Pertes d'un départ triphasé."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-projection",
      titre: "Projection des chutes résistive et réactive",
      niveau: "fondamental",
      enonce:
        "<p>Un conducteur de résistance $R = 0{,}2\\ \\Omega$ et de réactance $X = 0{,}01\\ \\Omega$ transporte $50\\ \\mathrm{A}$ avec $\\cos\\varphi = 0{,}8$ en retard. Que vaut $RI\\cos\\varphi + XI\\sin\\varphi$, en volts ?</p>",
      valeur: 0.2 * 50 * 0.8 + 0.01 * 50 * 0.6,
      unite: "V",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Projection des chutes",
      etapes: [
        { texte: "$\\sin\\varphi = \\sqrt{1 - 0{,}8^2} = 0{,}6$." },
        { texte: "$RI\\cos\\varphi = 0{,}2 \\times 50 \\times 0{,}8 = 8\\ \\mathrm{V}$ ; $XI\\sin\\varphi = 0{,}01 \\times 50 \\times 0{,}6 = 0{,}3\\ \\mathrm{V}$." },
        { texte: "Somme : $8{,}3\\ \\mathrm{V}$.", note: "C'est la chute de tension simple approchée, démontrée en section E." },
      ],
      visuelCorrection: correctionEtapes(["sin φ = √(1 - 0,8²) = 0,6", "R I cos φ = 8 V ; X I sin φ = 0,3 V", "somme = 8,3 V"], "Projection sur la tension."),
    })
  );
}

/* --------------------------------------------------------------------------
   E. Échauffement d'un câble : coupe animée, curseurs, tracé, valeurs
   -------------------------------------------------------------------------- */

function construireThermique(racine, api) {
  const conteneur = racine.querySelector("#e-thermique-vivant");
  if (!conteneur) return;
  const etat = { i: 40, sec: 4, ta: 30, n: 1, t: 10 };

  function p() {
    const s = SECTIONS[etat.sec];
    const iz0 = IZ0[etat.sec];
    const kg = KG[etat.n - 1];
    const kt = kTheta(etat.ta);
    const dInf = 60 * Math.pow(etat.i / (kg * iz0), 2);
    const tau = 2 * Math.sqrt(s);
    return { s, iz0, kg, kt, iz: kt * kg * iz0, dInf, tau, thetaInf: etat.ta + dInf };
  }

  function theta(tmin) {
    const q = p();
    return etat.ta + q.dInf * (1 - Math.exp(-tmin / q.tau));
  }

  const svg = svgEl("svg", {
    viewBox: "0 0 760 280",
    role: "img",
    "aria-label": "Coupe animée d'un câble : âme dont l'épaisseur croît avec l'échauffement, flèches de chaleur évacuée, barres de puissance produite et évacuée",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-th-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  d += '<circle cx="170" cy="140" r="78" stroke-width="2.4"/>';
  d += '<path d="M440 60V230M440 230H700" stroke-width="1.2"/>';
  d += '<rect x="470" y="60" width="70" height="170" rx="4" stroke-dasharray="4 3" stroke-width="1"/>';
  d += '<rect x="590" y="60" width="70" height="170" rx="4" stroke-dasharray="4 3" stroke-width="1"/>';
  d += "</g>" + ECRITS;
  d += texte(458, 252, "produite R'I²") + texte(586, 252, "évacuée Δθ/R'th");
  d += texte(40, 266, "coupe du câble, flèches : chaleur évacuée");
  d += "</g>";
  decor.innerHTML = d;
  const ames = svgEl("g", { fill: "none", stroke: "currentColor" });
  const centres = [
    [140, 110],
    [200, 110],
    [200, 170],
    [140, 170],
  ];
  const cercles = centres.map(([cx, cy], i) =>
    svgEl("circle", { cx, cy, r: 18, "stroke-width": i === 3 ? 1.4 : 2.4, "stroke-dasharray": i === 3 ? "3 3" : "" })
  );
  ames.append(...cercles);
  const fleches = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" });
  const directions = [0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (deg * Math.PI) / 180);
  const traits = directions.map(() => svgEl("path", { "marker-end": "url(#e-th-fl)" }));
  fleches.append(...traits);
  const barreProduite = svgEl("rect", { x: 476, width: 58, rx: 3, fill: "currentColor", "fill-opacity": "0.35", stroke: "none" });
  const barreEvacuee = svgEl("rect", { x: 596, width: 58, rx: 3, fill: "currentColor", "fill-opacity": "0.7", stroke: "none" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, ames, fleches, barreProduite, barreEvacuee, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function rendreSchema() {
    const q = p();
    const th = theta(etat.t);
    const dth = th - etat.ta;
    const fraction = q.dInf > 0 ? dth / q.dInf : 0;
    const chauffe = Math.min(1, dth / 60);
    cercles.forEach((cercle, i) => {
      if (i < 3) cercle.setAttribute("stroke-width", (2 + 8 * chauffe).toFixed(1));
    });
    directions.forEach((a, i) => {
      const longueur = 6 + 46 * Math.min(1, dth / 60);
      const x0 = 170 + 82 * Math.cos(a);
      const y0 = 140 - 82 * Math.sin(a);
      const x1 = 170 + (82 + longueur) * Math.cos(a);
      const y1 = 140 - (82 + longueur) * Math.sin(a);
      traits[i].setAttribute("d", dth > 0.3 ? "M" + x0.toFixed(1) + " " + y0.toFixed(1) + "L" + x1.toFixed(1) + " " + y1.toFixed(1) : "");
    });
    /* Barres : puissance produite (constante à résistance supposée fixe) et puissance évacuée, échelle commune. */
    const hProd = Math.min(170, 120 * Math.min(1.4, q.dInf / 60));
    const hEvac = hProd * fraction;
    barreProduite.setAttribute("y", (230 - hProd).toFixed(1));
    barreProduite.setAttribute("height", hProd.toFixed(1));
    barreEvacuee.setAttribute("y", (230 - hEvac).toFixed(1));
    barreEvacuee.setAttribute("height", Math.max(0, hEvac).toFixed(1));
    etiquettes.innerHTML =
      texte(118, 24, "θ âme = " + nb(api, th, 1) + " °C") +
      texte(440, 36, "t = " + nb(api, etat.t, 1) + " min, stockage : " + nb(api, (1 - fraction) * 100, 0) + " %");
  }

  const valeurs = api.sim.valeurs("#e-thermique-valeurs", [
    { id: "iz", libelle: "Courant admissible corrigé Iz = kθ kg Iz0", format: (v) => v },
    { id: "final", libelle: "Température finale de l'âme", format: (v) => v },
    { id: "tau", libelle: "Constante de temps supposée", format: (v) => v },
    { id: "verdict", libelle: "Verdict", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const trace = api.sim.traceur("#e-thermique-trace", {
    titre: "Température de l'âme en fonction du temps",
    xTitre: "temps",
    xUnite: "min",
    yTitre: "température",
    yUnite: "°C",
    xMin: 0,
    xMax: 60,
    yMin: 0,
    yMax: 120,
    ratio: 0.42,
    series: [{ id: "theta", nom: "température de l'âme", epaisseur: 2.6, couleur: "serie-1" }],
    surDessin({ c, repere: r, couleurs }) {
      const q = p();
      ligneH(c, r, couleurs, 90, "limite PR : 90 °C", [7, 5], 1.4, true);
      ligneH(c, r, couleurs, q.thetaInf, "finale : " + nb(api, q.thetaInf, 1) + " °C", [1, 3], 1.4, false);
      ligneV(c, r, couleurs, etat.t, [2, 3], "instant affiché", true);
    },
  });
  if (trace) ressources.push(trace);

  function rendre() {
    const q = p();
    if (trace) {
      trace.definirPlage({ yMin: 0, yMax: Math.max(120, Math.ceil((q.thetaInf + 15) / 20) * 20) });
      trace.definirFonction("theta", (tmin) => theta(tmin));
    }
    rendreSchema();
    if (valeurs) {
      let verdict;
      if (q.thetaInf <= 90) verdict = "admissible : " + nb(api, etat.i, 0) + " A ≤ Iz";
      else {
        const tLim = -q.tau * Math.log(1 - (90 - etat.ta) / q.dInf);
        verdict = "surcharge : 90 °C atteints en " + nb(api, tLim, 1) + " min";
      }
      valeurs.maj({
        iz:
          nb(api, q.iz, 1) + " A (Iz0 = " + q.iz0 + " A, kθ = " + nb(api, q.kt, 3) + ", kg = " + nb(api, q.kg, 2) + ")",
        final: nb(api, q.thetaInf, 1) + " °C, échauffement " + nb(api, q.dInf, 1) + " K",
        tau: nb(api, q.tau, 1) + " min, 95 % atteints en " + nb(api, 3 * q.tau, 0) + " min",
        verdict,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-thermique-curseurs",
    [
      { id: "i", libelle: "Courant efficace vrai", min: 5, max: 150, pas: 1, valeur: etat.i, unite: "A" },
      { id: "sec", libelle: "Section", min: 0, max: 10, pas: 1, valeur: etat.sec, format: (v) => SECTIONS[Math.round(v)] + " mm²" },
      { id: "ta", libelle: "Température ambiante θa", min: 10, max: 55, pas: 1, valeur: etat.ta, unite: "°C" },
      { id: "n", libelle: "Nombre de circuits jointifs", min: 1, max: 9, pas: 1, valeur: etat.n },
    ],
    (v) => {
      etat.i = v.i;
      etat.sec = Math.round(v.sec);
      etat.ta = v.ta;
      etat.n = Math.round(v.n);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-thermique-lecteur", {
    de: 0,
    a: 60,
    duree: 12,
    boucle: false,
    auto: false,
    libelle: "Avance du temps, de la mise sous tension à une heure",
    rappel: (t) => {
      etat.t = t;
      rendreSchema();
      if (trace) trace.rafraichir();
    },
  });
  if (lecteur) ressources.push(lecteur);

  etat.t = 10;
  if (lecteur && typeof lecteur.suivre === "function") lecteur.suivre(etat.t);
  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.4 }));
}

/* --------------------------------------------------------------------------
   E. Diagramme de Fresnel de la chute de tension, poignée sur le courant
   -------------------------------------------------------------------------- */

function construireFresnel(racine, api) {
  const conteneur = racine.querySelector("#e-fresnel-vivant");
  if (!conteneur) return;
  const etat = { phi: 30.7, i: 33.6, l: 55, sec: 4 + 0 };
  etat.sec = SECTIONS.indexOf(10);
  const O = { x: 60, y: 210 };
  const LV = 470;
  const RAYON_I = 120;
  const ECH = LV / U0;

  const svg = svgEl("svg", {
    viewBox: "0 0 760 400",
    role: "img",
    "aria-label": "Diagramme de Fresnel : tension d'arrivée horizontale, phaseur du courant réglable par une poignée, triangle de chute agrandi, tension de départ et projection de la chute",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-fr-fl") + "</defs>" + TRAITS + ' stroke-width="1.1" opacity="0.55">';
  d += '<path d="M30 ' + O.y + 'H740M' + O.x + ' 370V40" stroke-dasharray="2 4"/>';
  d += '<circle cx="' + O.x + '" cy="' + O.y + '" r="' + RAYON_I + '" stroke-dasharray="2 5"/>';
  d += "</g>" + TRAITS + ' stroke-width="2.6">';
  d += '<path d="M' + O.x + " " + O.y + "H" + (O.x + LV) + '" marker-end="url(#e-fr-fl)"/>';
  d += "</g>" + ECRITS;
  d += texte(O.x + LV - 30, O.y + 22, "V2");
  d += texte(O.x - 18, O.y + 18, "O");
  d += texte(560, 40, "trait plein : R I");
  d += texte(560, 58, "tirets : jX I");
  d += texte(560, 76, "pointillés : projection");
  d += "</g>";
  decor.innerHTML = d;

  const courant = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2", "marker-end": "url(#e-fr-fl)" });
  const ri = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.4", "marker-end": "url(#e-fr-fl)" });
  const xi = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-dasharray": "7 4", "marker-end": "url(#e-fr-fl)" });
  const v1 = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.6", "marker-end": "url(#e-fr-fl)" });
  const projection = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.3", "stroke-dasharray": "1 3" });
  const arc = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.2" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, arc, courant, v1, ri, xi, projection, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const valeurs = api.sim.valeurs("#e-fresnel-valeurs", [
    { id: "rx", libelle: "Résistance et réactance d'une phase", format: (v) => v },
    { id: "exacte", libelle: "Chute simple exacte |V1| - V2", format: (v) => v },
    { id: "approchee", libelle: "Chute simple approchée R I cos φ + X I sin φ", format: (v) => v },
    { id: "tri", libelle: "Chute entre phases et pourcentage de 400 V", format: (v) => v },
    { id: "agrandi", libelle: "Agrandissement du triangle de chute", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  let poignee = null;
  let lecteur = null;
  let synchro = false;

  function rendre() {
    const s = SECTIONS[etat.sec];
    const R = (RHO * etat.l) / s;
    const X = X_LIN * etat.l;
    const phi = (etat.phi * Math.PI) / 180;
    /* Chute exacte, V2 = 230 V référence réelle, I en retard de phi. */
    const re = U0 + R * etat.i * Math.cos(phi) + X * etat.i * Math.sin(phi);
    const im = X * etat.i * Math.cos(phi) - R * etat.i * Math.sin(phi);
    const exacte = Math.hypot(re, im) - U0;
    const approchee = R * etat.i * Math.cos(phi) + X * etat.i * Math.sin(phi);
    const zi = Math.hypot(R, X) * etat.i;
    const agrandi = Math.max(1, 170 / (zi * ECH));
    const k = ECH * agrandi;
    /* Directions à l'écran : y vers le bas. Courant à l'angle -phi. */
    const ux = Math.cos(phi);
    const uy = Math.sin(phi);
    const pI = { x: O.x + RAYON_I * ux, y: O.y + RAYON_I * uy };
    const A = { x: O.x + LV, y: O.y };
    const Bp = { x: A.x + k * R * etat.i * ux, y: A.y + k * R * etat.i * uy };
    /* jXI : rotation de +90 degrés du courant, soit (sin phi, -cos phi) à l'écran... en coordonnées mathématiques (sin, cos). */
    const Cp = { x: Bp.x + k * X * etat.i * uy, y: Bp.y - k * X * etat.i * ux };
    courant.setAttribute("d", "M" + O.x + " " + O.y + "L" + pI.x.toFixed(1) + " " + pI.y.toFixed(1));
    ri.setAttribute("d", k * R * etat.i > 3 ? "M" + A.x + " " + A.y + "L" + Bp.x.toFixed(1) + " " + Bp.y.toFixed(1) : "");
    xi.setAttribute("d", k * X * etat.i > 3 ? "M" + Bp.x.toFixed(1) + " " + Bp.y.toFixed(1) + "L" + Cp.x.toFixed(1) + " " + Cp.y.toFixed(1) : "");
    v1.setAttribute("d", "M" + O.x + " " + O.y + "L" + Cp.x.toFixed(1) + " " + Cp.y.toFixed(1));
    projection.setAttribute("d", "M" + Cp.x.toFixed(1) + " " + Cp.y.toFixed(1) + "V" + O.y + "M" + A.x + " " + (O.y + 14) + "H" + Cp.x.toFixed(1));
    const rayonArc = 42;
    const fin = { x: O.x + rayonArc * ux, y: O.y + rayonArc * uy };
    arc.setAttribute(
      "d",
      Math.abs(etat.phi) > 1
        ? "M" + (O.x + rayonArc) + " " + O.y + "A" + rayonArc + " " + rayonArc + " 0 0 " + (etat.phi > 0 ? 1 : 0) + " " + fin.x.toFixed(1) + " " + fin.y.toFixed(1)
        : ""
    );
    etiquettes.innerHTML =
      texte(pI.x + 8, pI.y + (etat.phi > 0 ? 16 : -6), "I") +
      texte(O.x + 46, O.y + (etat.phi > 0 ? 26 : -10), "φ = " + nb(api, etat.phi, 1) + "°") +
      texte(Cp.x + 8, Cp.y - 6, "V1") +
      texte(Math.min(A.x, Cp.x), O.y + 32, "ΔV approchée") +
      texte(40, 386, "V2 = 230 V à l'échelle ; triangle de chute agrandi × " + nb(api, agrandi, 0));
    if (valeurs) {
      valeurs.maj({
        rx: "R = " + nb(api, R * 1000, 1) + " mΩ, X = " + nb(api, X * 1000, 2) + " mΩ, X/R = " + nb(api, X / R, 3),
        exacte: nb(api, exacte, 3) + " V",
        approchee: nb(api, approchee, 3) + " V, écart " + nb(api, Math.abs(exacte - approchee) * 1000, 1) + " mV",
        tri: nb(api, Math.sqrt(3) * exacte, 2) + " V, soit " + nb(api, (Math.sqrt(3) * exacte * 100) / UN, 2) + " %",
        agrandi: "× " + nb(api, agrandi, 0),
      });
    }
  }

  function appliquer(phi, source) {
    if (synchro) return;
    synchro = true;
    etat.phi = Math.min(90, Math.max(-30, Number(phi)));
    rendre();
    if (source !== "poignee" && poignee) poignee.set(-etat.phi, false);
    if (source !== "lecteur" && lecteur && typeof lecteur.suivre === "function") lecteur.suivre(etat.phi);
    synchro = false;
  }

  poignee = api.sim.poignee(conteneur, {
    type: "cercle",
    centre: O,
    rayon: RAYON_I,
    min: -90,
    max: 30,
    pas: 1,
    boucle: false,
    valeur: -etat.phi,
    libelle: "Phaseur du courant, réglé par le déphasage",
    diffuserAuDepart: false,
    format: (m) => {
      const angle = typeof m === "number" ? m : m.angle;
      return "φ = " + nb(api, -angle, 0) + " degrés";
    },
    rappel(m) {
      const angle = typeof m === "number" ? m : m.angle;
      appliquer(-angle, "poignee");
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-fresnel-curseurs",
    [
      { id: "i", libelle: "Courant de ligne", min: 5, max: 300, pas: 0.1, valeur: etat.i, unite: "A", chiffres: 1 },
      { id: "l", libelle: "Longueur du câble", min: 5, max: 300, pas: 1, valeur: etat.l, unite: "m" },
      { id: "sec", libelle: "Section", min: 0, max: SECTIONS.length - 1, pas: 1, valeur: etat.sec, format: (v) => SECTIONS[Math.round(v)] + " mm²" },
    ],
    (v) => {
      etat.i = v.i;
      etat.l = v.l;
      etat.sec = Math.round(v.sec);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  lecteur = api.sim.lecteur("#e-fresnel-lecteur", {
    de: -30,
    a: 90,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Balayage du déphasage de -30 à 90 degrés",
    rappel: (phi) => appliquer(phi, "lecteur"),
  });
  if (lecteur) ressources.push(lecteur);

  appliquer(30.7, null);
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.4 }));
}

/* --------------------------------------------------------------------------
   E. Court-circuit adiabatique : thermomètre animé, curseurs, tracé
   -------------------------------------------------------------------------- */

function construireCourtCircuit(racine, api) {
  const conteneur = racine.querySelector("#e-cc-vivant");
  if (!conteneur) return;
  const etat = { icc: 3.49, sec: SECTIONS.indexOf(10), tc: 20, iso: 0, s: 0.6 };

  function p() {
    const iso = ISOLANTS[etat.iso];
    const S = SECTIONS[etat.sec];
    const I = etat.icc * 1000;
    const k = Math.sqrt(K2_BRUT * Math.log((B_CU + iso.thetaF) / (B_CU + iso.thetaI)));
    return { iso, S, I, k, tc: etat.tc / 1000, i2t: I * I * (etat.tc / 1000), smin: (I * Math.sqrt(etat.tc / 1000)) / k };
  }

  function theta(tSec) {
    const q = p();
    const t = Math.min(tSec, q.tc);
    const exposant = (q.I * q.I * t) / (K2_BRUT * q.S * q.S);
    return Math.min(5000, (B_CU + q.iso.thetaI) * Math.exp(Math.min(exposant, 20)) - B_CU);
  }

  const svg = svgEl("svg", {
    viewBox: "0 0 760 260",
    role: "img",
    "aria-label": "Thermomètre de l'âme pendant un court-circuit : colonne qui monte jusqu'à la coupure, repères des températures initiale et limite, état de la protection",
  });
  const decor = svgEl("g");
  let d = TRAITS + ' stroke-width="1.6">';
  d += '<rect x="80" y="20" width="44" height="210" rx="8"/>';
  for (let g = 0; g <= 300; g += 50) {
    const y = 220 - (g / 300) * 190;
    d += '<path d="M124 ' + y.toFixed(1) + 'H136" stroke-width="1.2"/>';
  }
  d += '<path d="M330 120H420M500 120H600" stroke-width="2.4"/>';
  d += '<circle cx="660" cy="120" r="26" stroke-width="2"/>';
  d += "</g>" + ECRITS;
  for (let g = 0; g <= 300; g += 50) d += texte(142, 224 - (g / 300) * 190, g + " °C");
  d += texte(300, 104, "source") + texte(640, 166, "défaut");
  d += texte(20, 252, "colonne : température de l'âme");
  d += "</g>";
  decor.innerHTML = d;
  const colonne = svgEl("rect", { x: 88, width: 28, rx: 5, fill: "currentColor", "fill-opacity": "0.55", stroke: "none" });
  const repereInitial = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-dasharray": "1 3" });
  const repereLimite = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-dasharray": "7 4" });
  const contact = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.6", "stroke-linecap": "round" });
  const flecheCourant = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.2" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, colonne, repereInitial, repereLimite, contact, flecheCourant, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function yDe(th) {
    return 220 - (Math.min(310, Math.max(0, th)) / 300) * 190;
  }

  function tempsCourant() {
    return etat.s * 1.5 * p().tc;
  }

  function rendreSchema() {
    const q = p();
    const t = tempsCourant();
    const th = theta(t);
    const y = yDe(th);
    colonne.setAttribute("y", y.toFixed(1));
    colonne.setAttribute("height", Math.max(0, 222 - y).toFixed(1));
    repereInitial.setAttribute("d", "M70 " + yDe(q.iso.thetaI).toFixed(1) + "H134");
    repereLimite.setAttribute("d", "M70 " + yDe(q.iso.thetaF).toFixed(1) + "H134");
    const ouvert = t >= q.tc;
    contact.setAttribute("d", ouvert ? "M420 120L486 92" : "M420 120L500 120");
    flecheCourant.setAttribute("d", ouvert ? "" : "M530 108H580M572 102 580 108 572 114");
    etiquettes.innerHTML =
      texte(20, 14, "θ = " + (th > 999 ? "plus de 999" : nb(api, th, 1)) + " °C") +
      texte(196, yDe(q.iso.thetaF) + 4, "limite " + q.iso.nom + " : " + q.iso.thetaF + " °C") +
      texte(196, yDe(q.iso.thetaI) + 4, "départ : " + q.iso.thetaI + " °C") +
      texte(400, 76, ouvert ? "protection ouverte" : "court-circuit en cours") +
      texte(330, 160, "t = " + nb(api, t * 1000, 1) + " ms / coupure à " + nb(api, etat.tc, 0) + " ms") +
      texte(330, 180, "I = " + nb(api, etat.icc, 2) + " kA dans " + q.S + " mm²");
  }

  const valeurs = api.sim.valeurs("#e-cc-valeurs", [
    { id: "i2t", libelle: "Énergie spécifique I²t", format: (v) => v },
    { id: "k", libelle: "Coefficient k de l'isolant", format: (v) => v },
    { id: "smin", libelle: "Section minimale √(I²t)/k", format: (v) => v },
    { id: "final", libelle: "Température à la coupure", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const trace = api.sim.traceur("#e-cc-trace", {
    titre: "Température de l'âme pendant le court-circuit",
    xTitre: "temps",
    xUnite: "ms",
    yTitre: "température",
    yUnite: "°C",
    xMin: 0,
    xMax: 30,
    yMin: 0,
    yMax: 320,
    ratio: 0.4,
    series: [{ id: "theta", nom: "température de l'âme", epaisseur: 2.6, couleur: "serie-1" }],
    surDessin({ c, repere: r, couleurs }) {
      const q = p();
      ligneH(c, r, couleurs, q.iso.thetaF, "limite " + q.iso.nom + " : " + q.iso.thetaF + " °C", [7, 5], 1.4, true);
      ligneV(c, r, couleurs, etat.tc, [1, 3], "coupure", true);
    },
  });
  if (trace) ressources.push(trace);

  function rendre() {
    const q = p();
    if (trace) {
      trace.definirPlage({ xMin: 0, xMax: 1.5 * etat.tc, yMin: 0, yMax: 320 });
      trace.definirFonction("theta", (tms) => Math.min(330, theta(tms / 1000)));
    }
    rendreSchema();
    if (valeurs) {
      const thFin = theta(q.tc);
      valeurs.maj({
        i2t: nb(api, q.i2t / 1e6, 3) + " MA²s",
        k: nb(api, q.k, 1) + " (" + q.iso.nom + ", " + q.iso.thetaI + " à " + q.iso.thetaF + " °C)",
        smin: nb(api, q.smin, 2) + " mm², section choisie " + q.S + " mm² : " + (q.S >= q.smin ? "tenue assurée" : "isolant détruit"),
        final: (thFin > 999 ? "plus de 999" : nb(api, thFin, 1)) + " °C",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-cc-curseurs",
    [
      { id: "icc", libelle: "Courant de court-circuit présumé", min: 0.5, max: 25, pas: 0.01, valeur: etat.icc, unite: "kA", chiffres: 2 },
      { id: "sec", libelle: "Section", min: 0, max: 10, pas: 1, valeur: etat.sec, format: (v) => SECTIONS[Math.round(v)] + " mm²" },
      { id: "tc", libelle: "Temps de coupure de la protection", min: 2, max: 500, pas: 1, valeur: etat.tc, unite: "ms" },
      { id: "iso", libelle: "Isolant", min: 0, max: 1, pas: 1, valeur: etat.iso, format: (v) => ISOLANTS[Math.round(v)].nom },
    ],
    (v) => {
      etat.icc = v.icc;
      etat.sec = Math.round(v.sec);
      etat.tc = v.tc;
      etat.iso = Math.round(v.iso);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-cc-lecteur", {
    de: 0,
    a: 1,
    duree: 5,
    boucle: false,
    auto: false,
    libelle: "Déroulement du court-circuit jusqu'à une fois et demie le temps de coupure",
    rappel: (s) => {
      etat.s = s;
      rendreSchema();
    },
  });
  if (lecteur) ressources.push(lecteur);

  etat.s = 1;
  if (lecteur && typeof lecteur.suivre === "function") lecteur.suivre(etat.s);
  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.4 }));
}

/* --------------------------------------------------------------------------
   G. Section minimale de chaque critère selon la longueur
   -------------------------------------------------------------------------- */

function construireCriteres(racine, api) {
  if (!racine.querySelector("#g-criteres-trace")) return;
  const etat = { ir: 34, cos: 0.86, p: 3, ia: 624, ta: 40, n: 4, icc: 3.49, l: 55 };

  function q() {
    const kt = kTheta(etat.ta);
    const kg = KG[etat.n - 1];
    const iz0 = etat.ir / (kt * kg);
    return {
      kt,
      kg,
      iz0,
      sTh: sectionThermique(iz0),
      sThC: sectionThermiqueContinue(iz0),
      sCc: sectionCc(etat.icc * 1000, 0.02),
    };
  }

  function bilan(l) {
    const b = q();
    const criteres = [
      { nom: "échauffement", s: b.sTh || NaN },
      { nom: "chute de tension", s: sectionChute(etat.ir, l, etat.cos, etat.p) },
      { nom: "court-circuit", s: b.sCc },
      { nom: "protection des personnes", s: sectionPersonnes(l, etat.ia) },
    ];
    const finis = criteres.filter((c) => Number.isFinite(c.s));
    const dominant = finis.length < criteres.length ? criteres.find((c) => !Number.isFinite(c.s)) : finis.reduce((a, c) => (c.s > a.s ? c : a));
    let retenue = null;
    if (finis.length === criteres.length) {
      retenue = Math.max(b.sTh || Infinity, normalisee(dominant.s) || Infinity);
      if (!Number.isFinite(retenue)) retenue = null;
    }
    return { criteres, dominant, retenue };
  }

  const trace = api.sim.traceur("#g-criteres-trace", {
    titre: "Section minimale exigée par chaque critère",
    xTitre: "longueur du départ",
    xUnite: "m",
    yTitre: "section",
    yUnite: "mm²",
    xMin: 0,
    xMax: 200,
    yMin: 0,
    yMax: 40,
    ratio: 0.5,
    series: [
      { id: "th", nom: "échauffement", epaisseur: 2.4, couleur: "serie-1" },
      { id: "du", nom: "chute de tension", epaisseur: 2.4, couleur: "serie-2" },
      { id: "cc", nom: "court-circuit", epaisseur: 2, couleur: "serie-3" },
      { id: "pe", nom: "protection des personnes", epaisseur: 2.4, couleur: "serie-4" },
    ],
    surDessin({ c, repere: r, couleurs }) {
      for (const s of SECTIONS) ligneH(c, r, couleurs, s, s + " mm²", [6, 5], 0.8, false);
      ligneV(c, r, couleurs, etat.l, [1, 3], "L = " + etat.l + " m", true, 1.4);
    },
  });
  if (trace) ressources.push(trace);

  const valeurs = api.sim.valeurs("#g-criteres-valeurs", [
    { id: "th", libelle: "Échauffement : Iz0 requis et section", format: (v) => v },
    { id: "du", libelle: "Chute de tension à la longueur choisie", format: (v) => v },
    { id: "cc", libelle: "Court-circuit à l'origine, 20 ms", format: (v) => v },
    { id: "pe", libelle: "Protection des personnes", format: (v) => v },
    { id: "verdict", libelle: "Section retenue et critère dominant", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const b = q();
    const r = bilan(etat.l);
    const sDu = sectionChute(etat.ir, etat.l, etat.cos, etat.p);
    const sPe = sectionPersonnes(etat.l, etat.ia);
    const yMax = Math.min(250, Math.max(20, 1.25 * Math.max(b.sTh || 0, b.sCc, sectionPersonnes(200, etat.ia) * 0.6, Number.isFinite(sDu) ? sDu * 1.6 : 0, r.retenue || 0)));
    if (trace) {
      trace.definirPlage({ xMin: 0, xMax: 200, yMin: 0, yMax });
      trace.definirFonction("th", () => b.sTh || NaN);
      trace.definirFonction("du", (l) => {
        const s = sectionChute(etat.ir, Math.max(l, 0.5), etat.cos, etat.p);
        return Number.isFinite(s) && s < yMax * 1.5 ? s : NaN;
      });
      trace.definirFonction("cc", () => b.sCc);
      trace.definirFonction("pe", (l) => sectionPersonnes(l, etat.ia));
    }
    if (valeurs) {
      const au = (s) => (Number.isFinite(s) ? nb(api, s, 2) + " mm², soit " + (normalisee(s) ? normalisee(s) + " mm²" : "hors tableau") : "impossible à cette longueur");
      valeurs.maj({
        th:
          "Iz0 ≥ " + nb(api, b.iz0, 1) + " A (kθ = " + nb(api, b.kt, 3) + ", kg = " + nb(api, b.kg, 2) + "), soit " + (b.sTh ? b.sTh + " mm²" : "hors tableau"),
        du: au(sDu),
        cc: au(b.sCc),
        pe: au(sPe),
        verdict: r.retenue ? r.retenue + " mm², dicté par : " + r.dominant.nom : "aucune section ne convient : " + r.dominant.nom,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#g-criteres-curseurs",
    [
      { id: "l", libelle: "Longueur choisie", min: 5, max: 200, pas: 1, valeur: etat.l, unite: "m" },
      { id: "ir", libelle: "Réglage de la protection Ir, pris aussi comme courant d'emploi", min: 6, max: 250, pas: 1, valeur: etat.ir, unite: "A" },
      { id: "cos", libelle: "Facteur de puissance en service", min: 0.5, max: 1, pas: 0.01, valeur: etat.cos, chiffres: 2 },
      { id: "p", libelle: "Chute de tension admise sur le départ", min: 1, max: 8, pas: 0.5, valeur: etat.p, unite: "%", chiffres: 1 },
      { id: "ia", libelle: "Courant de déclenchement Ia", min: 50, max: 3000, pas: 1, valeur: etat.ia, unite: "A" },
      { id: "ta", libelle: "Température ambiante", min: 20, max: 55, pas: 1, valeur: etat.ta, unite: "°C" },
      { id: "n", libelle: "Circuits jointifs", min: 1, max: 9, pas: 1, valeur: etat.n },
      { id: "icc", libelle: "Courant de court-circuit à l'origine", min: 0.5, max: 25, pas: 0.01, valeur: etat.icc, unite: "kA", chiffres: 2 },
    ],
    (v) => {
      Object.assign(etat, { l: v.l, ir: v.ir, cos: v.cos, p: v.p, ia: v.ia, ta: v.ta, n: Math.round(v.n), icc: v.icc });
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices
   -------------------------------------------------------------------------- */

/** Départ moteur à diagnostiquer : tableau, disjoncteur, chemin de câbles, câble, moteur. */
function dessinDiagnostic() {
  let d = "<defs>" + marqueur("k-di-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  d += '<path d="M40 30V200" stroke-width="5"/>';
  d += '<path d="M40 110H110"/>';
  d += '<rect x="110" y="84" width="70" height="52" rx="6" stroke-width="2.2"/>';
  d += '<path d="M180 110H260"/>';
  d += '<rect x="260" y="60" width="300" height="100" rx="8" stroke-dasharray="8 5"/>';
  d += '<path d="M270 80H550M270 95H550M270 125H550M270 140H550" stroke-width="1.2" opacity="0.7"/>';
  d += '<path d="M260 110H560" stroke-width="2.6"/>';
  d += '<path d="M560 110H660"/>';
  d += '<circle cx="710" cy="110" r="40" stroke-width="2.4"/>';
  d += '<path d="M400 190V168" marker-end="url(#k-di-fl)" stroke-width="1.4"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(20, 22, "tableau");
  d += texte(112, 76, "Q 40 A") + texte(108, 156, "Ir = 40 A");
  d += texte(272, 52, "chemin de câbles : 5 circuits ajoutés");
  d += texte(330, 106, "câble 6 mm², PR") + texte(330, 210, "local à 45 °C l'été");
  d += texte(694, 106, "M") + texte(670, 176, "36 A mesurés");
  d += "</g>";
  return d;
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-iz",
      titre: "Courant admissible corrigé",
      niveau: "fondamental",
      enonce:
        "<p>Un câble cuivre PR de $10\\ \\mathrm{mm^2}$, $I_{z0} = 75\\ \\mathrm{A}$, est posé sur un chemin perforé avec deux autres circuits ($k_g = 0{,}82$) dans un local à $45\\ ^\\circ\\mathrm{C}$ ($k_\\theta = 0{,}87$). Quel est son courant admissible corrigé, en ampères ?</p>",
      valeur: 75 * 0.87 * 0.82,
      unite: "A",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Courant admissible corrigé",
      etapes: [
        { texte: "$I_z = k_\\theta\\,k_g\\,I_{z0}$." },
        { texte: "$I_z = 0{,}87 \\times 0{,}82 \\times 75 = 0{,}7134 \\times 75 = 53{,}5\\ \\mathrm{A}$." },
        { texte: "Contrôle : $k_\\theta = \\sqrt{(90 - 45)/60} = 0{,}866$, cohérent avec la valeur tabulée.", note: "Le câble perd près de 29 % de sa capacité par rapport aux conditions de référence." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Courant admissible du 10 mm² selon la température ambiante",
          xTitre: "température ambiante",
          xUnite: "°C",
          yTitre: "Iz",
          yUnite: "A",
          xMin: 20,
          xMax: 60,
          yMin: 0,
          yMax: 90,
          series: [
            { id: "seul", nom: "circuit seul", fonction: (t) => 75 * kTheta(t) },
            { id: "trois", nom: "trois circuits, kg = 0,82", fonction: (t) => 75 * 0.82 * kTheta(t) },
          ],
          surDessin({ c, repere: r, couleurs }) {
            ligneV(c, r, couleurs, 45, [1, 3], "45 °C", true);
            ligneH(c, r, couleurs, 53.5, "53,5 A", [7, 5], 1.4, true);
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-chute-mono",
      titre: "Chute de tension d'un circuit monophasé",
      niveau: "fondamental",
      enonce:
        "<p>Un circuit monophasé $230\\ \\mathrm{V}$ en $2{,}5\\ \\mathrm{mm^2}$ cuivre alimente, à $40\\ \\mathrm{m}$, un chauffage de $16\\ \\mathrm{A}$ à $\\cos\\varphi = 1$. Avec $\\rho = 0{,}0225$, quelle est la chute de tension, en pourcentage de $230\\ \\mathrm{V}$ ?</p>",
      valeur: ((2 * RHO * 40 * 16) / 2.5 / 230) * 100,
      unite: "%",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Chute de tension relative",
      etapes: [
        { texte: "Monophasé : aller et retour, facteur $2$ ; charge résistive, $\\cos\\varphi = 1$, la réactance n'intervient pas." },
        { texte: "$\\Delta U = 2\\,\\rho\\,L\\,I/S = 2 \\times 0{,}0225 \\times 40 \\times 16/2{,}5 = 11{,}52\\ \\mathrm{V}$." },
        { texte: "$11{,}52/230 = 5{,}01\\ \\%$ : trop pour un circuit terminal ; le $4\\ \\mathrm{mm^2}$ ramènerait la chute à $3{,}13\\ \\%$.", note: "Le $2{,}5\\ \\mathrm{mm^2}$ suffit pourtant à l'échauffement : c'est la longueur qui pose problème." },
      ],
      visuelCorrection: correctionEtapes(
        ["ΔU = 2 ρ L I / S", "= 2 × 0,0225 × 40 × 16 / 2,5 = 11,52 V", "11,52 / 230 = 5,01 %", "en 4 mm² : 7,2 V, soit 3,13 %"],
        "Le facteur 2 traduit l'aller et le retour du courant."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-cc",
      titre: "Section minimale pour la contrainte de court-circuit",
      niveau: "intermédiaire",
      enonce:
        "<p>Un câble cuivre PR ($k = 143$) est protégé par une protection qui laisse s'établir un courant de court-circuit de $6\\ \\mathrm{kA}$ pendant $0{,}1\\ \\mathrm{s}$. Quelle section minimale continue, en $\\mathrm{mm^2}$, exige la contrainte thermique ?</p>",
      valeur: sectionCc(6000, 0.1),
      unite: "mm²",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Section minimale",
      etapes: [
        { texte: "$I^2 t = 6000^2 \\times 0{,}1 = 3{,}6 \\times 10^6\\ \\mathrm{A^2\\,s}$, d'où $\\sqrt{I^2 t} = 1897\\ \\mathrm{A\\,s^{1/2}}$." },
        { texte: "$S \\geq 1897/143 = 13{,}27\\ \\mathrm{mm^2}$ : il faut au moins $16\\ \\mathrm{mm^2}$." },
        { texte: "Avec un disjoncteur limiteur qui coupe en $10\\ \\mathrm{ms}$ : $S \\geq 4{,}2\\ \\mathrm{mm^2}$.", note: "Diviser le temps par dix divise la section minimale par $\\sqrt{10}$." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Section minimale selon le temps de coupure, 6 kA",
          xTitre: "temps de coupure",
          xUnite: "ms",
          yTitre: "section minimale",
          yUnite: "mm²",
          xMin: 5,
          xMax: 200,
          yMin: 0,
          yMax: 20,
          series: [{ id: "s", nom: "√(I²t) / 143", fonction: (t) => sectionCc(6000, t / 1000) }],
          surDessin({ c, repere: r, couleurs }) {
            ligneV(c, r, couleurs, 100, [1, 3], "100 ms", true);
            ligneH(c, r, couleurs, 13.27, "13,27 mm²", [7, 5], 1.4, true);
            ligneH(c, r, couleurs, 16, "16 mm²", [2, 4], 1.1, false);
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-fusible",
      titre: "Câble protégé par un fusible gG",
      niveau: "intermédiaire",
      enonce:
        "<p>Un départ est protégé par un fusible gG de $50\\ \\mathrm{A}$, dont le courant de fusion conventionnel vaut $I_2 = 1{,}6\\,I_n$. Quel courant admissible corrigé minimal $I_z$, en ampères, doit avoir le câble ? Comparez au cas d'un disjoncteur de $50\\ \\mathrm{A}$.</p>",
      valeur: (1.6 * 50) / 1.45,
      unite: "A",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Courant admissible minimal",
      etapes: [
        { texte: "Condition : $I_2 \\leq 1{,}45\\,I_z$, soit $I_z \\geq 1{,}6 \\times 50/1{,}45$." },
        { texte: "$I_z \\geq 80/1{,}45 = 55{,}2\\ \\mathrm{A}$." },
        { texte: "Avec un disjoncteur, $I_2 \\approx 1{,}3 \\times 50 = 65\\ \\mathrm{A} \\leq 1{,}45 \\times 50$ : il suffit de $I_z \\geq 50\\ \\mathrm{A}$.", note: "Le fusible impose donc environ $10\\ \\%$ de marge supplémentaire sur le câble." },
      ],
      visuelCorrection: correctionEtapes(
        ["fusible gG : I2 = 1,6 × 50 = 80 A", "I2 ≤ 1,45 Iz ⇒ Iz ≥ 80 / 1,45 = 55,2 A", "disjoncteur : I2 = 65 A ≤ 1,45 × 50 = 72,5 A", "⇒ Iz ≥ In = 50 A suffit"],
        "Le courant de fonctionnement fixe la marge."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-depart",
      titre: "Départ moteur complet",
      niveau: "avancé",
      enonce:
        "<p>Départ triphasé $400\\ \\mathrm{V}$ en TN-S vers un moteur de $40\\ \\mathrm{A}$, $\\cos\\varphi = 0{,}85$, à $120\\ \\mathrm{m}$. Câble cuivre PR, PE de même section ($m = 1$), facteur global de correction $k_\\theta k_g = 0{,}80$. Disjoncteur moteur réglé à $I_r = 40\\ \\mathrm{A}$, $I_a = 600\\ \\mathrm{A}$. Chute admise : $3\\ \\%$ en service. Court-circuit sans influence ici. Quelle section normalisée retenez-vous, en $\\mathrm{mm^2}$ ?</p>",
      valeur: 25,
      unite: "mm²",
      tolerance: 0.001,
      chiffres: 3,
      libelleChamp: "Section retenue",
      etapes: [
        { texte: "Échauffement : $I_{z0} \\geq 40/0{,}80 = 50\\ \\mathrm{A}$, soit $6\\ \\mathrm{mm^2}$ ($54\\ \\mathrm{A}$)." },
        { texte: "Chute : $\\sqrt3 \\times 40 \\times 120 = 8314$ ; il faut $0{,}0225 \\times 0{,}85/S + 0{,}08 \\times 10^{-3} \\times 0{,}527 \\leq 12/8314 = 1{,}443 \\times 10^{-3}$, d'où $S \\geq 13{,}6\\ \\mathrm{mm^2}$, soit $16\\ \\mathrm{mm^2}$." },
        { texte: "Protection des personnes : $S \\geq 0{,}0225 \\times 2 \\times 120 \\times 600/184 = 17{,}6\\ \\mathrm{mm^2}$, soit $25\\ \\mathrm{mm^2}$." },
        { texte: "Section retenue : $25\\ \\mathrm{mm^2}$, dictée par la protection des personnes ; chute en $25\\ \\mathrm{mm^2}$ : $1{,}68\\ \\%$.", note: "Levier : un différentiel sur le départ, ou un seuil magnétique plus bas si le démarrage le permet, ramènerait la section à $16\\ \\mathrm{mm^2}$." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Section minimale de chaque critère, départ de l'exercice",
          xTitre: "longueur",
          xUnite: "m",
          yTitre: "section",
          yUnite: "mm²",
          xMin: 0,
          xMax: 160,
          yMin: 0,
          yMax: 30,
          series: [
            { id: "th", nom: "échauffement", fonction: () => sectionThermiqueContinue(50) },
            { id: "du", nom: "chute de 3 %", fonction: (l) => sectionChute(40, Math.max(l, 1), 0.85, 3) },
            { id: "pe", nom: "protection des personnes", fonction: (l) => sectionPersonnes(l, 600) },
          ],
          surDessin({ c, repere: r, couleurs }) {
            ligneV(c, r, couleurs, 120, [1, 3], "120 m", true);
            ligneH(c, r, couleurs, 25, "25 mm²", [7, 5], 1.2, true);
            ligneH(c, r, couleurs, 16, "16 mm²", [2, 4], 1, true);
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "k6-diagnostic",
      titre: "Câble qui chauffe sans déclenchement",
      niveau: "diagnostic",
      consigne: "Cliquez sur l'élément dont l'évolution explique le défaut.",
      enonce:
        "<p>Un câble PR de $6\\ \\mathrm{mm^2}$ ($I_{z0} = 54\\ \\mathrm{A}$) alimente un moteur ; mis en service seul dans un chemin de câbles, local à $30\\ ^\\circ\\mathrm{C}$, il ne chauffait pas. Depuis l'ajout de cinq circuits jointifs dans le même chemin, sa gaine se décolore les jours chauds, à $45\\ ^\\circ\\mathrm{C}$. La pince mesure $36\\ \\mathrm{A}$ ; le disjoncteur, réglé à $40\\ \\mathrm{A}$, n'a jamais déclenché. Quel élément est à l'origine du défaut ?</p>",
      viewBox: "0 0 780 230",
      dessin: dessinDiagnostic(),
      zones: [
        { x: 104, y: 78, largeur: 82, hauteur: 64, etiquette: "disjoncteur" },
        { x: 264, y: 62, largeur: 292, hauteur: 34, etiquette: "chemin de câbles et ambiance", juste: true },
        { x: 560, y: 96, largeur: 96, hauteur: 28, etiquette: "bornes du câble" },
        { x: 670, y: 70, largeur: 80, hauteur: 80, etiquette: "moteur" },
      ],
      etapes: [
        { texte: "À la mise en service : $I_z = 54\\ \\mathrm{A}$, réglage de $40\\ \\mathrm{A}$ cohérent." },
        { texte: "Six circuits jointifs, $k_g = 0{,}73$, et $45\\ ^\\circ\\mathrm{C}$, $k_\\theta = 0{,}87$ : $I_z = 54 \\times 0{,}73 \\times 0{,}87 = 34{,}3\\ \\mathrm{A}$." },
        { texte: "Le courant de $36\\ \\mathrm{A}$ dépasse désormais $I_z$, mais reste sous le réglage de $40\\ \\mathrm{A}$ : le câble chauffe sans déclenchement." },
        { texte: "Remède : passer en $10\\ \\mathrm{mm^2}$ ($I_z = 75 \\times 0{,}635 = 47{,}6\\ \\mathrm{A}$), ou séparer les circuits sur un autre chemin ; ajuster le réglage à $I_z$ ne suffit pas, car il ferait déclencher le moteur en service.", note: "Le disjoncteur n'est pas défaillant : c'est son réglage qui n'est plus coordonné avec le câble après la modification." },
      ],
      visuelCorrection: correctionEtapes(
        ["avant : Iz = 54 A ≥ Ir = 40 A", "après : kg = 0,73 (6 circuits), kθ = 0,87 (45 °C)", "Iz = 54 × 0,73 × 0,87 = 34,3 A < 36 A < Ir = 40 A", "le câble surchauffe sous le seuil du disjoncteur", "remède : 10 mm², Iz = 47,6 A, ou chemin séparé"],
        "Une modification du chemin de câbles défait la coordination."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-conceptuel",
      titre: "Pourquoi les départs longs ne sont pas thermiques",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi la section d'un départ long est souvent dictée par la chute de tension ou par la protection des personnes, et rarement par le courant admissible.</p>",
      motsCles: [
        ["longueur", "long", "proportion", "croit", "augmente"],
        ["resistance", "chute", "tension", "impedance"],
        ["defaut", "declench", "magnetique", "personnes", "courant de defaut"],
        ["admissible", "thermique", "echauffement", "ne depend pas", "independ"],
      ],
      minimum: 3,
      exemple: "Deux ou trois phrases : ce qui dépend de la longueur, ce qui n'en dépend pas.",
      etapes: [
        { texte: "L'échauffement dépend du courant par unité de longueur : chaque mètre produit et évacue sa propre chaleur, la longueur totale n'intervient pas." },
        { texte: "La chute de tension et le courant de défaut dépendent de la résistance totale du câble, proportionnelle à la longueur." },
        { texte: "Au-delà d'une longueur de bascule, ces deux critères exigent plus de cuivre que l'échauffement.", note: "Sur un départ court et chargé, c'est l'inverse : la section est thermique." },
      ],
      visuelCorrection: correctionEtapes(
        ["échauffement : grandeurs par mètre, indépendantes de L", "chute et courant de défaut : R = ρ L / S, proportionnels à L", "S exigée croît avec L : bascule vers les critères électriques"],
        "Deux familles de critères."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz
   -------------------------------------------------------------------------- */

/** Départ simplifié pour la question de schéma. */
function dessinDepartQuiz() {
  let d = "<defs>" + marqueur("l-dq-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  d += '<path d="M40 30V190" stroke-width="5"/>';
  d += '<path d="M40 100H100"/><rect x="100" y="78" width="60" height="44" rx="6" stroke-width="2"/>';
  d += '<path d="M160 100H540"/>';
  d += '<path d="M160 140H540" stroke-dasharray="8 5"/>';
  d += '<circle cx="590" cy="110" r="40" stroke-width="2.4"/>';
  d += '<path d="M260 88H320" marker-end="url(#l-dq-fl)" stroke-width="2"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(20, 22, "tableau") + texte(104, 70, "protection");
  d += texte(270, 80, "phase") + texte(300, 160, "PE") + texte(574, 114, "M");
  d += texte(176, 196, "origine du câble") + texte(420, 196, "milieu") + texte(500, 60, "extrémité");
  d += "</g>";
  return d;
}

const VISUELS_QUIZ = [
  etapes(["IB : courant d'emploi", "In ou Ir : réglage de la protection", "Iz : courant admissible corrigé", "ordre exigé : IB ≤ In ≤ Iz"], "Coordination."),
  etapes(["10 mm² : 75 A ; 16 mm² : 100 A", "S × 1,6 ⇒ Iz × 1,33", "Iz croît comme S puissance 0,6 à 0,7"], "Courant admissible et section."),
  etapes(["Iz = kθ kg Iz0", "= 0,91 × 0,82 × 100", "= 74,6 A"], "Facteurs multiplicatifs."),
  etapes(["monophasé : aller et retour, facteur 2", "triphasé équilibré : pas de retour par le neutre", "chute entre phases = √3 × chute simple"], "Facteur 2 ou √3."),
  etapes(["ΔU = √3 I L ρ / S", "= 1,732 × 40 × 100 × 0,0225 / 16", "= 9,74 V, soit 2,44 %"], "Chute triphasée résistive."),
  etapes(["Iz augmente : isolant PR, ambiance plus froide", "Iz augmente : moins de circuits groupés", "câble enterré dans un sol sec : Iz diminue"], "Leviers sur le courant admissible."),
  etapes(["défaut minimal : impédance de boucle maximale", "donc à l'extrémité du câble", "court-circuit maximal : à l'origine"], "Point de vérification."),
  etapes(["S ≥ √(I²t) / k", "= √(10 000² × 0,01) / 115", "= 1000 / 115 = 8,70 mm²"], "Contrainte thermique."),
  etapes(["gG : I2 = 1,6 In = 51,2 A", "1,45 Iz = 46,4 A < I2", "il faut In ≤ 0,9 Iz = 28,8 A"], "Fusible et câble."),
  etapes(["Lmax = 0,8 U0 S / (ρ (1 + m) Ia)", "= 0,8 × 230 × 16 / (0,0225 × 2 × 800)", "= 2944 / 36 = 81,8 m"], "Longueur maximale protégée."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Quelle relation doit lier le courant d'emploi $I_B$, le courant assigné ou réglé de la protection $I_n$ et le courant admissible corrigé $I_z$ ?</p>",
        options: ["$I_n \\leq I_B \\leq I_z$", "$I_B \\leq I_n \\leq I_z$", "$I_B \\leq I_z \\leq I_n$", "$I_z \\leq I_B \\leq I_n$"],
        bonnes: [1],
        explication: "La protection laisse passer le courant d'emploi et coupe avant que le câble ne dépasse son courant admissible.",
        resume: "Coordination",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Doubler la section d'un câble double son courant admissible.</p>",
        reponse: false,
        explication: "La résistance thermique diminue moins vite que la résistance électrique : $I_{z0}$ croît comme $S^{0{,}6}$ à $S^{0{,}7}$ ; de $10$ à $16\\ \\mathrm{mm^2}$, il passe de $75$ à $100\\ \\mathrm{A}$.",
        resume: "Courant admissible et section",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>$I_{z0} = 100\\ \\mathrm{A}$, $k_\\theta = 0{,}91$, $k_g = 0{,}82$. Courant admissible corrigé, en ampères ?</p>",
        valeur: 100 * 0.91 * 0.82,
        unite: "A",
        tolerance: 0.01,
        explication: "$I_z = 0{,}91 \\times 0{,}82 \\times 100 = 74{,}6\\ \\mathrm{A}$.",
        resume: "Facteurs de correction",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Pourquoi la formule de chute de tension contient-elle un facteur $2$ en monophasé et $\\sqrt3$ en triphasé ?</p>",
        motsCles: [["retour", "aller", "deux conducteurs"], ["neutre", "equilibre", "pas de courant", "nul"], ["compose", "entre phases", "racine", "simple"]],
        minimum: 2,
        explication: "En monophasé le courant parcourt l'aller et le retour ; en triphasé équilibré, aucun courant ne revient par le neutre et la chute entre phases vaut $\\sqrt3$ fois la chute simple d'un seul conducteur.",
        resume: "Facteur 2 ou racine de 3",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Départ triphasé $400\\ \\mathrm{V}$, $40\\ \\mathrm{A}$, $100\\ \\mathrm{m}$, $16\\ \\mathrm{mm^2}$, charge résistive ($\\cos\\varphi = 1$), $\\rho = 0{,}0225$. Chute de tension entre phases, en volts ?</p>",
        valeur: (Math.sqrt(3) * 40 * 100 * RHO) / 16,
        unite: "V",
        tolerance: 0.01,
        explication: "$\\Delta U = \\sqrt3 \\times 40 \\times 100 \\times 0{,}0225/16 = 9{,}74\\ \\mathrm{V}$, soit $2{,}44\\ \\%$.",
        resume: "Chute de tension triphasée",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Quelles modifications augmentent le courant admissible d'un câble de section donnée ?</p>",
        options: [
          { texte: "Remplacer l'isolant PVC par un isolant PR", juste: true },
          { texte: "Retirer trois câbles jointifs du même chemin", juste: true },
          { texte: "Enterrer le câble dans un sol sec" },
          { texte: "Ventiler le local pour abaisser sa température", juste: true },
        ],
        multiple: true,
        explication: "Le PR élève $\\theta_c$, le dégroupement et la ventilation augmentent l'écart disponible ou réduisent la résistance thermique ; un sol sec l'augmente.",
        resume: "Leviers sur Iz",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Où faut-il évaluer le courant de défaut pour vérifier la protection des personnes de ce départ ?</p>",
        consigne: "Cliquez sur le point de calcul.",
        viewBox: "0 0 660 210",
        dessin: dessinDepartQuiz(),
        zones: [
          { x: 164, y: 84, largeur: 80, hauteur: 70, etiquette: "origine du câble" },
          { x: 380, y: 84, largeur: 80, hauteur: 70, etiquette: "milieu du câble" },
          { x: 480, y: 70, largeur: 70, hauteur: 84, etiquette: "extrémité du câble", juste: true },
        ],
        explication: "Le défaut minimal se produit en bout de câble, où l'impédance de boucle est maximale ; le court-circuit maximal, pour la contrainte thermique, à l'origine.",
        resume: "Point de vérification",
      },
      {
        type: "calcul",
        enonce: repere(7) + "<p>Câble cuivre PVC ($k = 115$), court-circuit de $10\\ \\mathrm{kA}$ coupé en $10\\ \\mathrm{ms}$. Section minimale continue, en $\\mathrm{mm^2}$ ?</p>",
        valeur: sectionCc(10000, 0.01, 115),
        unite: "mm²",
        tolerance: 0.01,
        explication: "$\\sqrt{10\\,000^2 \\times 0{,}01} = 1000$, puis $1000/115 = 8{,}70\\ \\mathrm{mm^2}$, soit $10\\ \\mathrm{mm^2}$.",
        resume: "Contrainte de court-circuit",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>Un fusible gG de $32\\ \\mathrm{A}$ protège correctement contre les surcharges un câble dont le courant admissible corrigé vaut $32\\ \\mathrm{A}$.</p>",
        reponse: false,
        explication: "$I_2 = 1{,}6 \\times 32 = 51{,}2\\ \\mathrm{A} > 1{,}45 \\times 32 = 46{,}4\\ \\mathrm{A}$ : il faut $I_n \\leq 0{,}9\\,I_z = 28{,}8\\ \\mathrm{A}$.",
        resume: "Fusible gG",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>TN-S, cuivre $16\\ \\mathrm{mm^2}$, $m = 1$, $I_a = 800\\ \\mathrm{A}$, $U_0 = 230\\ \\mathrm{V}$, $\\rho = 0{,}0225$. Longueur maximale protégée, en mètres ?</p>",
        valeur: (0.8 * 230 * 16) / (RHO * 2 * 800),
        unite: "m",
        tolerance: 0.01,
        explication: "$L_{\\max} = 0{,}8 \\times 230 \\times 16/(0{,}0225 \\times 2 \\times 800) = 2944/36 = 81{,}8\\ \\mathrm{m}$.",
        resume: "Longueur maximale",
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
      { categorie: "Critères", question: "Quels sont les cinq critères de choix d'une section ?", reponse: "Échauffement en service, chute de tension, contrainte de court-circuit, protection des personnes, coût global des pertes." },
      { categorie: "Thermique", question: "D'où vient le courant admissible d'un câble ?", reponse: "D'un bilan thermique : $R'I^2 = (\\theta_c - \\theta_a)/R'_{th}$ ; il dépend de l'isolant, de l'ambiance, de la pose et du groupement." },
      { categorie: "Thermique", question: "Comment corrige-t-on $I_{z0}$ ?", reponse: "$I_z = k_\\theta k_g I_{z0}$, avec $k_\\theta = \\sqrt{(\\theta_c - \\theta_a)/(\\theta_c - 30)}$ et $k_g$ lu selon le nombre de circuits jointifs." },
      { categorie: "Coordination", question: "Quelles conditions entre protection et câble ?", reponse: "$I_B \\leq I_n \\leq I_z$ et $I_2 \\leq 1{,}45\\,I_z$ ; automatique pour un disjoncteur, $I_n \\leq 0{,}9\\,I_z$ pour un fusible gG." },
      { categorie: "Chute", question: "Formule de la chute de tension triphasée ?", reponse: "$\\Delta U = \\sqrt3\\,I L(r\\cos\\varphi + x\\sin\\varphi)$, projection des chutes résistive et réactive sur la tension." },
      { categorie: "Chute", question: "Où et quand vérifier la chute de tension ?", reponse: "Aux bornes du récepteur, en service et au démarrage, en ajoutant la chute amont depuis la source." },
      { categorie: "Court-circuit", question: "Relation adiabatique de tenue au court-circuit ?", reponse: "$S \\geq \\sqrt{I^2 t}/k$, $k = 143$ pour le cuivre PR, $115$ pour le cuivre PVC ; à vérifier au courant maximal, à l'origine." },
      { categorie: "Personnes", question: "Section minimale imposée par la protection des personnes en TN ?", reponse: "$S_{ph} \\geq \\rho(1 + m)L\\,I_a/(0{,}8\\,U_0)$ ; à vérifier au défaut minimal, en bout de câble, pour chaque source." },
      { categorie: "Harmoniques", question: "Que change une charge électronique pour le câble ?", reponse: "Courant efficace vrai supérieur au fondamental ; neutre chargé par les rangs 3, jusqu'à $\\sqrt3$ fois le courant de phase." },
      { categorie: "Méthode", question: "Comment conclure un dimensionnement ?", reponse: "Retenir la plus grande section minimale, identifier le critère dominant, examiner les leviers sur la protection, puis le gain sur les pertes." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["kθ = √((90 - 50) / (90 - 30))", "= √(40 / 60)", "= 0,816"], "Facteur de température."),
  etapes(["chute ∝ L, échauffement indépendant de L", "départ long : critère électrique dominant"], "Départs longs."),
  etapes(["S ≥ ρ (1 + m) L Ia / (0,8 U0)", "= 0,0225 × 2 × 80 × 500 / 184", "= 9,78 mm², soit 10 mm²"], "Section et protection des personnes."),
  etapes(["IΔn ≤ UL / RA", "= 50 / 20", "= 2,5 A"], "Différentiel en TT."),
  etapes(["TT : Id de quelques ampères", "le disjoncteur ne voit rien", "seul le différentiel coupe"], "Protection en TT."),
  etapes(["tr ≈ 0,35 / BP", "= 0,35 / 100 MHz", "= 3,5 ns"], "Temps de montée."),
  etapes(["J ramenée = J charge / r²", "= 2 / 5²", "= 0,08 kg·m²"], "Inertie ramenée."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Facteur de correction de température d'un câble PR ($\\theta_c = 90\\ ^\\circ\\mathrm{C}$) dans un local à $50\\ ^\\circ\\mathrm{C}$, par le bilan thermique ?</p>",
        valeur: kTheta(50),
        unite: "",
        tolerance: 0.01,
        explication: "$k_\\theta = \\sqrt{40/60} = 0{,}816$, valeur tabulée $0{,}82$.",
        resume: "Facteur de température",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Sur un départ de plusieurs dizaines de mètres, la chute de tension ou la protection des personnes impose souvent une section supérieure à celle qu'exige l'échauffement.</p>",
        reponse: true,
        explication: "Ces deux critères croissent avec la longueur, l'échauffement n'en dépend pas.",
        resume: "Départs longs",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Cette séance. TN-S, $m = 1$, $L = 80\\ \\mathrm{m}$, $I_a = 500\\ \\mathrm{A}$, $U_0 = 230\\ \\mathrm{V}$. Section minimale continue imposée par la protection des personnes, en $\\mathrm{mm^2}$ ?</p>",
        valeur: sectionPersonnes(80, 500),
        unite: "mm²",
        tolerance: 0.01,
        explication: "$S \\geq 0{,}0225 \\times 2 \\times 80 \\times 500/184 = 9{,}78\\ \\mathrm{mm^2}$, soit $10\\ \\mathrm{mm^2}$.",
        resume: "Protection des personnes",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. En TT, la prise de terre des masses vaut $R_A = 20\\ \\Omega$ et $U_L = 50\\ \\mathrm{V}$. Sensibilité maximale du différentiel, en ampères ?</p>",
        valeur: 2.5,
        unite: "A",
        tolerance: 0.01,
        explication: "$I_{\\Delta n} \\leq U_L/R_A = 50/20 = 2{,}5\\ \\mathrm{A}$.",
        resume: "Différentiel en TT",
      },
      {
        type: "qcm",
        enonce: repere(4) + "<p>Cours précédent. Dans quel schéma de liaison à la terre la protection contre les contacts indirects repose-t-elle obligatoirement sur un différentiel ?</p>",
        options: ["TT", "TN-S", "TN-C", "IT au premier défaut"],
        bonnes: [0],
        explication: "En TT, le courant de défaut, limité par les prises de terre, est trop faible pour un disjoncteur ou un fusible.",
        resume: "Schéma TT",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Temps de montée propre d'un oscilloscope de $100\\ \\mathrm{MHz}$ de bande passante, en nanosecondes, avec la règle du premier ordre ?</p>",
        valeur: 3.5,
        unite: "ns",
        tolerance: 0.02,
        explication: "$t_r \\approx 0{,}35/BP = 0{,}35/(100 \\times 10^6) = 3{,}5\\ \\mathrm{ns}$.",
        resume: "Oscilloscope",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Une charge d'inertie $2\\ \\mathrm{kg\\,m^2}$ est entraînée par un réducteur de rapport $5$, le moteur tournant cinq fois plus vite que la charge. Inertie ramenée à l'arbre du moteur, en $\\mathrm{kg\\,m^2}$ ?</p>",
        valeur: 0.08,
        unite: "kg·m²",
        tolerance: 0.01,
        explication: "Conservation de l'énergie cinétique : $J' = J/r^2 = 2/25 = 0{,}08\\ \\mathrm{kg\\,m^2}$.",
        resume: "Inertie ramenée",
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
    titre: "Où en suis-je sur le dimensionnement des câbles ?",
  });
  if (auto) ressources.push(auto);
}
