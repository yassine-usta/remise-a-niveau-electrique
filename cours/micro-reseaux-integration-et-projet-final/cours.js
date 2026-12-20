/* ==========================================================================
   cours/micro-reseaux-integration-et-projet-final/cours.js
   Micro-réseaux, intégration et projet final : partage de charge par
   statisme, courants de défaut et seuils de protection en îlot, flux de
   puissance du site dans six situations, îlot de deux jours avec batterie,
   photovoltaïque et groupe, exercices, quiz, cartes, révision espacée et
   auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* PHYSIQUE-DEBUT */

/* Partage de charge par statisme entre le convertisseur de la batterie (100 kW) et le groupe (80 kW).
   Statismes en pour cent de 50 Hz pour la puissance assignée ; décalage de consigne du groupe en Hz. */
function statismes(PL, dB, dG, decalageG) {
  const mB = ((dB / 100) * 50) / 100;
  const mG = ((dG / 100) * 50) / 80;
  const fB = 50;
  const fG = 50 + decalageG;
  const f = (fB / mB + fG / mG - PL) / (1 / mB + 1 / mG);
  return { f, PB: (fB - f) / mB, PG: (fG - f) / mG, mB, mG };
}

/* Production photovoltaïque alternative d'une journée claire, en kW, à l'heure solaire h (cours Solaire photovoltaïque). */
function productionPV(h, facteur) {
  const G = h > 6 && h < 18 ? 1000 * Math.pow(Math.sin((Math.PI * (h - 6)) / 12), 1.2) : 0;
  const Ta = 17 + 8 * Math.max(0, Math.sin((Math.PI * (h - 8)) / 12));
  const Tc = Ta + (23 / 800) * G;
  const kDC = 0.97 * 0.97 * 0.985 * 0.99;
  return facteur * Math.min(90, Math.max(0, ((0.975 * 108.36 * G) / 1000) * (1 - 0.003 * (Tc - 25)) * kDC));
}

/* Plancher glissant de réserve : énergie stockée que le seul niveau 1 demandera à la batterie, production prévue comprise,
   jusqu'au prochain matin où le champ le couvrira. Récurrence à rebours sur l'horizon, pas dt ; résultat en état de charge. */
function plancherGlissant({ debut, duree, facteurPV, soh, L1 = 6.5 }) {
  const dt = 1 / 12;
  const Enom = 200.704 * soh;
  const eta = Math.sqrt(0.95) * 0.975;
  const n = Math.round((duree + 24) / dt);
  const besoin = new Array(n + 1).fill(0);
  for (let k = n - 1; k >= 0; k -= 1) {
    const h = (debut + k * dt) % 24;
    const pv = productionPV(h + dt / 2, facteurPV);
    const ecart = L1 > pv ? (L1 - pv) / eta : -(pv - L1) * eta;
    besoin[k] = Math.min(0.9 * Enom, Math.max(0, besoin[k + 1] + ecart * dt));
  }
  return besoin.map((e) => 0.05 + e / Enom);
}

/* Îlot après une coupure du réseau : batterie formant le réseau, photovoltaïque, groupe facultatif.
   Niveaux : 1 vital 6,0 kW et auxiliaires de la batterie 0,5 kW ; 2 pompe 1 à 40 Hz 17 kW ; 3 reste de la reprise 27,96 kW,
   servi seulement groupe couplé. Groupe arrêté, la pompe n'est servie que si l'état de charge reste au-dessus du plancher
   glissant à la fin du pas, soleil compris, avec un écart de 2 points pour la réenclencher ; le groupe démarre quand l'état de charge descend à 2 points du plancher et
   s'arrête à 80 %, ou 15 points au-dessus du plancher si celui-ci est plus haut ; il tourne sans arrêt tant que ce seuil dépasserait
   95 %. Il est plafonné à 64 kW. Si l'énergie manque, la pompe et le niveau 3 tombent d'abord ; tout s'arrête à 5 %. */
function ilot({ debut, duree, niveaux, soc0, groupe, facteurPV, soh }) {
  const dt = 1 / 12;
  const Enom = 200.704 * soh;
  const etaC = Math.sqrt(0.95) * 0.975;
  const etaD = Math.sqrt(0.95) * 0.975;
  const Pmax = 100;
  const PGmax = 64;
  const PGmin = 32;
  const N = [6.5, 17, 27.96];
  const plancher = plancherGlissant({ debut, duree, facteurPV, soh, L1: N[0] });
  let E = soc0 * Enom;
  let marche = false;
  let pompeOK = false;
  const b = { nonServie: 0, vitalPerdu: 0, heuresG: 0, gazole: 0, ecrete: 0, demarrages: 0, autonomie: null, energieG: 0, heurePleine: null, plancher0: plancher[0] };
  const serie = [];
  for (let k = 0; k * dt < duree; k += 1) {
    const t = k * dt;
    const h = (debut + t) % 24;
    const pv = productionPV(h + dt / 2, facteurPV);
    const soc = E / Enom;
    const sp = plancher[k];
    const pPompe = pv - N[0] - N[1];
    const apresPompe = soc + ((pPompe >= 0 ? Math.min(pPompe, Pmax) * etaC : pPompe / etaD) * dt) / Enom;
    if (soc >= sp + 0.02) pompeOK = true;
    if (apresPompe < plancher[k + 1] - 1e-9) pompeOK = false;
    if (groupe && !marche && pv < N[0] + (niveaux >= 2 ? N[1] : 0) && (niveaux >= 2 ? soc <= sp + 0.02 : soc < sp - 1e-9)) {
      marche = true;
      b.demarrages += 1;
    }
    if (marche && sp + 0.15 <= 0.95 && soc >= Math.max(0.8, sp + 0.15)) marche = false;
    const demande = N[0] + (niveaux >= 2 ? N[1] : 0) + (niveaux >= 3 ? N[2] : 0);
    let charge = N[0];
    if (niveaux >= 2 && (marche || pompeOK)) charge += N[1];
    if (niveaux >= 3 && marche) charge += N[2];
    let pg = 0;
    if (marche) {
      const placeCharge = Math.min(Pmax, (0.95 * Enom - E) / (etaC * dt));
      pg = Math.min(PGmax, Math.max(PGmin, charge - pv + placeCharge));
    }
    const dispo = Math.min(Pmax, ((E - 0.05 * Enom) * etaD) / dt);
    if (pv + pg + dispo < charge - 1e-9) charge = N[0];
    const bilan = pv + pg - charge;
    let pb = 0;
    let servie = charge;
    let ecreteIci = 0;
    if (bilan >= 0) {
      const place = Math.min(Pmax, (0.95 * Enom - E) / (etaC * dt));
      pb = Math.min(bilan, place);
      E += pb * etaC * dt;
      ecreteIci = Math.min(pv, bilan - pb);
      b.ecrete += (bilan - pb) * dt;
    } else {
      const fourni = Math.min(-bilan, dispo);
      pb = -fourni;
      E -= (fourni / etaD) * dt;
      if (fourni < -bilan - 1e-9) {
        servie = 0;
        E = 0.05 * Enom;
      }
    }
    if (servie < demande - 1e-9) {
      b.nonServie += (demande - servie) * dt;
      if (b.autonomie === null) b.autonomie = t;
    }
    if (servie < N[0] - 1e-9) b.vitalPerdu += dt;
    if (b.heurePleine === null && E / Enom >= 0.949) b.heurePleine = t;
    if (marche) {
      b.heuresG += dt;
      b.energieG += pg * dt;
      b.gazole += (0.246 * pg + 0.08145 * 80) * dt;
    }
    serie.push({ t, pv: pv - ecreteIci, pg, pb, soc: E / Enom, plancher: sp, servie, charge: demande });
  }
  b.socFin = E / Enom;
  return { b, serie };
}

/* Défaut minimal par départ, en ampères, et seuil haut du déclencheur magnétique ou court retard.
   Réseau par T2 et groupe : notes de calcul du site, sauf lignes supposées ; pompes : défaut au pied du départ.
   Niveau : 1 vital, 2 pompe 1, 3 groupe couplé seulement, 4 réseau seulement. */
const DEPARTS = [
  { nom: "armoire automate Q5", niveau: 1, reseau: 600, groupe: 450, seuil: 100, seuilB: 100, suppose: true },
  { nom: "pompe 1 Q2", niveau: 2, reseau: 5000, groupe: 719, seuil: 756, seuilB: 185 },
  { nom: "compresseur Q4", niveau: 3, reseau: 817, groupe: 559, seuil: 624, seuilB: 624 },
  { nom: "éclairage et prises Q3", niveau: 3, reseau: 400, groupe: 350, seuil: 200, seuilB: 200, suppose: true },
  { nom: "convoyeur", niveau: 3, reseau: 171, groupe: 176, seuil: 98, seuilB: 98 },
  { nom: "pompe 2 Q8", niveau: 4, reseau: 5000, groupe: 719, seuil: 756, seuilB: 756 },
];

/* Mode : reseau, ilotB (batterie seule, niveaux 1 et 2), ilotBG (batterie et groupe, niveaux 1 à 3).
   En îlot, le courant est borné par le câble, approché par la valeur sur réseau, et par les sources. */
function defauts(mode, k, reglagesB) {
  const limitePCS = k * (100000 / (Math.sqrt(3) * 400));
  return DEPARTS.map((d) => {
    const alimente = mode === "reseau" || (mode === "ilotB" && d.niveau <= 2) || (mode === "ilotBG" && d.niveau <= 3);
    let I = d.reseau;
    if (mode === "ilotB") I = Math.min(d.reseau, limitePCS);
    if (mode === "ilotBG") I = Math.min(d.reseau, d.groupe + limitePCS);
    const seuil = reglagesB && mode !== "reseau" ? d.seuilB : d.seuil;
    return { ...d, alimente, I, seuilApplique: seuil, marge: I / seuil };
  });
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
  construireStatisme(racine, api);
  construireProtection(racine, api);
  construireFlux(racine, api);
  construireIlot(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #e-nature-tableau, #f-comparatif, #h-tableau, #i-integration-tableau, #j-tableau"),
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
    ["#f-schema-principal svg", 2.6],
    ["#h-cycle-figure svg", 1.6],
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
      id: "mr-c1-courant",
      titre: "Courant assigné d'un convertisseur",
      niveau: "fondamental",
      enonce: "<p>Quel est le courant assigné d'un convertisseur triphasé de $100\\ \\mathrm{kVA}$ sous $400\\ \\mathrm{V}$, en ampères ?</p>",
      valeur: 100000 / (Math.sqrt(3) * 400),
      unite: "A",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Courant $I_n$",
      etapes: [
        { texte: "$S = \\sqrt3\\,U\\,I$, donc $I_n = S/(\\sqrt3\\,U)$." },
        { texte: "$I_n = 100\\,000/(1{,}732 \\times 400) = 144{,}3\\ \\mathrm{A}$.", note: "À $1{,}5\\,I_n$, sa limite de courant typique, il ne fournit que $217\\ \\mathrm{A}$ sur un court-circuit." },
      ],
      visuelCorrection: correctionEtapes(["I_n = S / (√3 U) = 100 000 / (1,732 × 400)", "    = 144,3 A", "1,5 I_n = 217 A"], "Courant assigné d'un équipement triphasé."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "mr-c2-inertie",
      titre: "Énergie cinétique d'un groupe",
      niveau: "fondamental",
      enonce: "<p>Un groupe de $100\\ \\mathrm{kVA}$ a une constante d'inertie $H = 1\\ \\mathrm{s}$. Quelle énergie cinétique stocke-t-il à sa vitesse nominale, en kilojoules ?</p>",
      valeur: 100,
      unite: "kJ",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Énergie cinétique",
      etapes: [
        { texte: "Par définition, $H = W/S$, donc $W = H\\,S$." },
        { texte: "$W = 1 \\times 100\\ \\mathrm{kVA} = 100\\ \\mathrm{kJ}$.", note: "Une charge de $20\\ \\mathrm{kW}$ non compensée fait chuter la fréquence de $5\\ \\mathrm{Hz/s}$ : $49\\ \\mathrm{Hz}$ en $0{,}2\\ \\mathrm{s}$. Le régulateur doit agir en quelques dixièmes de seconde." },
      ],
      visuelCorrection: correctionEtapes(["W = H × S = 1 s × 100 kVA", "  = 100 kJ", "20 kW non compensés : df/dt = 5 Hz/s"], "Constante d'inertie."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "mr-c3-autonomie",
      titre: "Autonomie d'une batterie",
      niveau: "fondamental",
      enonce: "<p>Une batterie peut rendre $60\\ \\mathrm{kWh}$ côté tableau. Combien d'heures alimente-t-elle une charge de $15\\ \\mathrm{kW}$ sans autre source ?</p>",
      valeur: 4,
      unite: "h",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Autonomie",
      etapes: [
        { texte: "$t = E/P = 60/15$." },
        { texte: "$t = 4{,}0\\ \\mathrm{h}$.", note: "Avec $10\\ \\mathrm{kW}$ de photovoltaïque pendant ces heures, la puissance nette tomberait à $5\\ \\mathrm{kW}$ et l'autonomie triplerait." },
      ],
      visuelCorrection: correctionEtapes(["t = E / P = 60 kWh / 15 kW", "  = 4,0 h"], "Énergie divisée par puissance."),
    })
  );
}

/* --------------------------------------------------------------------------
   E. Partage de charge par statisme
   -------------------------------------------------------------------------- */

function construireStatisme(racine, api) {
  const conteneur = racine.querySelector("#e-statisme-vivant");
  if (!conteneur) return;
  const rep = axes(api, { X0: 90, X1: 860, Y0: 30, Y1: 280 }, { xMin: -100, xMax: 150, xPas: 25, yMin: 48.5, yMax: 51.5, yPas: 0.5, yDec: 1, yTitre: "fréquence en Hz", xTitre: "puissance fournie en kW" });
  const svg = svgEl("svg", {
    viewBox: "0 0 900 330",
    role: "img",
    "aria-label": "Droites de statisme de la batterie et du groupe, fréquence commune et points de fonctionnement",
  });
  conteneur.appendChild(svg);
  const etat = { PL: 50, dB: 2, dG: 4, dec: 0 };
  const valeurs = api.sim.valeurs("#e-statisme-valeurs", [
    { id: "f", libelle: "Fréquence de l'îlot", unite: "Hz", decimales: 3 },
    { id: "pb", libelle: "Puissance de la batterie, négative en charge", unite: "kW", decimales: 1 },
    { id: "pg", libelle: "Puissance du groupe", unite: "kW", decimales: 1 },
    { id: "taux", libelle: "Charge du groupe", unite: "%", decimales: 0 },
    { id: "verdict", libelle: "Verdict", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const s = statismes(etat.PL, etat.dB, etat.dG, etat.dec);
    const Y = (f) => rep.Y(Math.max(48.5, Math.min(51.5, f)));
    /* Segment de droite de statisme découpé à la fenêtre de 48,5 à 51,5 Hz, sans fausser sa pente. */
    const segment = (p1, fa, p2, fb) => {
      const borne = (f) => (f < 48.5 ? 48.5 : f > 51.5 ? 51.5 : null);
      const ecart = fb - fa;
      const ta = borne(fa) === null || Math.abs(ecart) < 1e-12 ? 0 : (borne(fa) - fa) / ecart;
      const tb = borne(fb) === null || Math.abs(ecart) < 1e-12 ? 1 : (borne(fb) - fa) / ecart;
      const t0 = Math.max(0, Math.min(1, ta));
      const t1 = Math.max(t0, Math.min(1, tb));
      const pt = (t) => [rep.X(p1 + (p2 - p1) * t), rep.Y(fa + ecart * t)];
      const [xa, ya] = pt(t0);
      const [xb, yb] = pt(t1);
      return "M" + f1(xa) + " " + f1(ya) + "L" + f1(xb) + " " + f1(yb);
    };
    let d = rep.dessin;
    d += TRAITS + ' stroke-width="1" stroke-dasharray="2 4"><path d="M90 ' + f1(Y(s.f)) + 'H860"/></g>';
    d += '<path fill="none" stroke-width="3" style="stroke: var(--serie-1)" d="' + segment(-100, 50 + s.mB * 100, 100, 50 - s.mB * 100) + '"/>';
    d += '<path fill="none" stroke-width="2.4" stroke-dasharray="7 5" style="stroke: var(--serie-2)" d="' + segment(0, 50 + etat.dec, 80, 50 + etat.dec - s.mG * 80) + '"/>';
    d += '<g fill="currentColor" stroke="none"><circle cx="' + f1(rep.X(Math.max(-100, Math.min(150, s.PB)))) + '" cy="' + f1(Y(s.f)) + '" r="6"/><circle cx="' + f1(rep.X(Math.max(-100, Math.min(150, s.PG)))) + '" cy="' + f1(Y(s.f)) + '" r="6"/></g>';
    d += ECRITS + texte(rep.X(-95), Y(50 + s.mB * 100) - 8, "batterie, " + dec(api, etat.dB, 1) + " %", ' font-size="11"');
    d += texte(rep.X(2), Y(50 + etat.dec) - 8, "groupe, " + dec(api, etat.dG, 1) + " %", ' font-size="11"');
    d += texte(856, Y(s.f) - 6, "f = " + dec(api, s.f, 3) + " Hz", ' font-size="11" text-anchor="end"') + "</g>";
    svg.innerHTML = d;
    const alertes = [];
    if (s.PG < 0) alertes.push("groupe en puissance inverse, il déclencherait");
    else if (s.PG < 32) alertes.push("groupe sous 40 % de sa puissance");
    if (s.PG > 80) alertes.push("groupe surchargé");
    else if (s.PG > 64) alertes.push("groupe au-dessus du seuil de conception de 64 kW");
    if (Math.abs(s.PB) > 100) alertes.push("convertisseur saturé");
    if (s.f < 49 || s.f > 51) alertes.push("fréquence hors de 49 à 51 Hz");
    if (valeurs) {
      valeurs.maj({ f: s.f, pb: s.PB, pg: s.PG, taux: (100 * s.PG) / 80, verdict: alertes.length ? alertes.join(" ; ") : "partage acceptable" });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-statisme-curseurs",
    [
      { id: "PL", libelle: "Charge de l'îlot", min: 0, max: 150, pas: 1, valeur: 50, format: (v) => dec(api, v, 0) + " kW" },
      { id: "dB", libelle: "Statisme de la batterie", min: 1, max: 5, pas: 0.5, valeur: 2, format: (v) => dec(api, v, 1) + " %" },
      { id: "dG", libelle: "Statisme du groupe", min: 2, max: 6, pas: 0.5, valeur: 4, format: (v) => dec(api, v, 1) + " %" },
      { id: "dec", libelle: "Décalage de la consigne à vide du groupe", min: -1, max: 3, pas: 0.05, valeur: 0, format: (v) => (v >= 0 ? "+" : "") + dec(api, v, 2) + " Hz" },
    ],
    (lues) => {
      Object.assign(etat, lues);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   E. Courants de défaut et seuils de protection
   -------------------------------------------------------------------------- */

function construireProtection(racine, api) {
  const conteneur = racine.querySelector("#e-protection-vivant");
  if (!conteneur) return;
  const X0 = 220;
  const X1 = 860;
  const L0 = Math.log10(50);
  const L1 = Math.log10(5000);
  const X = (I) => X0 + ((Math.log10(Math.max(50, Math.min(5000, I))) - L0) / (L1 - L0)) * (X1 - X0);
  const svg = svgEl("svg", {
    viewBox: "0 0 900 300",
    role: "img",
    "aria-label": "Courant de défaut minimal de six départs comparé au seuil haut de leur déclencheur, selon le mode",
  });
  conteneur.appendChild(svg);
  const etat = { source: "ilotB", k: 1.5, reglagesB: false };
  const valeurs = api.sim.valeurs("#e-protection-valeurs", [
    { id: "limite", libelle: "Courant de défaut du convertisseur", unite: "A", decimales: 0 },
    { id: "proteges", libelle: "Départs protégés", format: (v) => v },
    { id: "detail", libelle: "Rapport défaut sur seuil, départ par départ", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const lignes = defauts(etat.source, etat.k, etat.reglagesB);
    let s = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " 250H" + X1 + '"/>';
    let e = ECRITS;
    for (const I of [50, 100, 200, 500, 1000, 2000, 5000]) {
      s += '<path d="M' + f1(X(I)) + ' 250v6"/>';
      e += texteC(X(I), 272, String(I), ' font-size="11"');
    }
    s += "</g>";
    e += texte(X1, 292, "courant en ampères, échelle logarithmique", ' font-size="11" text-anchor="end"');
    lignes.forEach((l, i) => {
      const y = 20 + i * 37;
      e += texte(X0 - 10, y + 15, l.nom + (l.suppose ? ", supposé" : ""), ' font-size="11" text-anchor="end"' + (l.alimente ? "" : ' opacity="0.45"'));
      if (!l.alimente) {
        e += texte(X0 + 6, y + 15, "non alimenté dans ce mode", ' font-size="10" opacity="0.6"');
        return;
      }
      s += '<rect x="' + X0 + '" y="' + y + '" width="' + f1(X(l.I) - X0) + '" height="20" fill-opacity="0.75" style="fill: ' + (l.marge >= 1 ? "var(--serie-1)" : "var(--serie-2)") + '"/>';
      s += TRAITS + ' stroke-width="4"><path d="M' + f1(X(l.seuilApplique)) + " " + (y - 4) + "V" + (y + 24) + '"/></g>';
      e += texte(Math.min(X(l.I), X1 - 60) + 6, y + 14, dec(api, l.I, 0) + " A", ' font-size="10"');
    });
    svg.innerHTML = s + e + "</g>";
    const alimentes = lignes.filter((l) => l.alimente);
    const n = alimentes.filter((l) => l.marge >= 1).length;
    if (valeurs) {
      valeurs.maj({
        limite: etat.k * (100000 / (Math.sqrt(3) * 400)),
        proteges: n + " sur " + alimentes.length + " départs alimentés",
        detail: alimentes.map((l) => l.nom + " " + dec(api, l.marge, 2)).join(" ; "),
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-protection-boutons"), [
    { libelle: "Sur réseau", groupe: "source", actif: false, action: () => { etat.source = "reseau"; rendre(); } },
    { libelle: "Îlot sur batterie", groupe: "source", actif: true, action: () => { etat.source = "ilotB"; rendre(); } },
    { libelle: "Îlot batterie et groupe", groupe: "source", actif: false, action: () => { etat.source = "ilotBG"; rendre(); } },
    { libelle: "Second jeu de réglages en îlot", bascule: true, actif: false, action: (actif) => { etat.reglagesB = actif; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-protection-curseurs",
    [{ id: "k", libelle: "Limite de courant du convertisseur, en multiples de I_n", min: 1, max: 3, pas: 0.1, valeur: 1.5, format: (v) => dec(api, v, 1) + " I_n" }],
    (lues) => {
      etat.k = lues.k;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   F. Flux de puissance du site
   -------------------------------------------------------------------------- */

const SCENARIOS = [
  { nom: "Jour ouvré, midi", reseau: 0, groupe: null, pv: 88.9, batterie: 24.1, charges: 64.8, forme: "le réseau" },
  { nom: "Jour ouvré, 8 h", reseau: 0, groupe: null, pv: 41.6, batterie: -23.2, charges: 64.8, forme: "le réseau" },
  { nom: "Soir sombre, recharge au plancher", reseau: 26, groupe: null, pv: 0, batterie: 20, charges: 6, forme: "le réseau" },
  { nom: "Samedi midi, batterie pleine", reseau: -82.9, groupe: null, pv: 88.9, batterie: 0, charges: 6, forme: "le réseau" },
  { nom: "Îlot, midi", reseau: null, groupe: null, pv: 88.9, batterie: 65.4, charges: 23.5, forme: "le convertisseur de la batterie" },
  { nom: "Îlot, nuit, groupe couplé", reseau: null, groupe: 64, pv: 0, batterie: 40.5, charges: 23.5, forme: "le convertisseur et le groupe, par statisme" },
];

function construireFlux(racine, api) {
  const conteneur = racine.querySelector("#f-flux-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 330",
    role: "img",
    "aria-label": "Flux de puissance entre le réseau, le groupe, le photovoltaïque, la batterie, les charges et le tableau général",
  });
  conteneur.appendChild(svg);
  const valeurs = api.sim.valeurs("#f-flux-valeurs", [
    { id: "forme", libelle: "Source qui forme le réseau", format: (v) => v },
    { id: "bilan", libelle: "Bilan au tableau, sources moins consommations", unite: "kW", decimales: 1 },
    { id: "detail", libelle: "Réseau ; groupe ; photovoltaïque ; batterie ; charges", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);
  const C = { x: 370, y: 140, w: 160, h: 60 };
  const noeuds = {
    reseau: { x: 40, y: 30, nom: "réseau, T2" },
    groupe: { x: 40, y: 240, nom: "groupe G1" },
    pv: { x: 365, y: 0, nom: "photovoltaïque" },
    batterie: { x: 690, y: 30, nom: "batterie et PCS" },
    charges: { x: 690, y: 240, nom: "charges du site" },
  };

  function fleche(n, P, versTableau, horsService, idm, libelleHS) {
    const cx = n.x + 85;
    const cy = n.y + 28;
    const tx = C.x + C.w / 2 + (cx < C.x ? -C.w / 2 : cx > C.x + C.w ? C.w / 2 : 0);
    const ty = C.y + C.h / 2 + (cy < C.y ? -C.h / 2 : C.h / 2);
    const ax = cx < C.x ? n.x + 170 : cx > C.x + C.w ? n.x : cx;
    const ay = cy < C.y ? n.y + 56 : n.y;
    let s = TRAITS + ' stroke-width="2"><rect x="' + n.x + '" y="' + n.y + '" width="170" height="56" rx="6"' + (horsService ? ' stroke-dasharray="5 4" opacity="0.45"' : "") + "/></g>";
    let e = texteC(cx, n.y + 24, n.nom, ' font-weight="600"');
    if (horsService) {
      s += TRAITS + ' stroke-width="1.4" stroke-dasharray="4 4" opacity="0.45"><path d="M' + ax + " " + ay + "L" + tx + " " + ty + '"/></g>';
      e += texteC(cx, n.y + 42, libelleHS || "hors service", ' font-size="11"');
      return { s, e };
    }
    const absP = Math.abs(P);
    const largeur = absP < 0.05 ? 1.2 : 2 + absP / 7;
    const versT = (P >= 0) === versTableau;
    const [x1, y1, x2, y2] = versT ? [ax, ay, tx, ty] : [tx, ty, ax, ay];
    s += '<path fill="none" stroke-width="' + f1(largeur) + '" stroke-linecap="round" style="stroke: var(--serie-1)" opacity="' + (absP < 0.05 ? "0.35" : "0.85") + '" d="M' + f1(x1) + " " + f1(y1) + "L" + f1(x2) + " " + f1(y2) + '"' + (absP < 0.05 ? "" : ' marker-end="url(#' + idm + ')"') + "/>";
    e += texteC(cx, n.y + 42, dec(api, absP, 1) + " kW", ' font-size="11"');
    return { s, e };
  }

  function rendre(sc) {
    let s = "<defs>" + marqueur("f-fl-m") + "</defs>";
    let e = ECRITS;
    s += TRAITS + ' stroke-width="5"><rect x="' + C.x + '" y="' + C.y + '" width="' + C.w + '" height="' + C.h + '" rx="6"/></g>';
    e += texteC(C.x + C.w / 2, C.y + 28, "tableau général", ' font-weight="600"') + texteC(C.x + C.w / 2, C.y + 46, sc.reseau === null ? "îlot, Q10 ouvert" : "raccordé", ' font-size="11"');
    const parties = [
      fleche(noeuds.reseau, sc.reseau || 0, true, sc.reseau === null, "f-fl-m", "Q10 ouvert"),
      fleche(noeuds.groupe, sc.groupe || 0, true, sc.groupe === null, "f-fl-m", "arrêté"),
      fleche(noeuds.pv, sc.pv, true, false, "f-fl-m"),
      fleche(noeuds.batterie, sc.batterie, false, false, "f-fl-m"),
      fleche(noeuds.charges, sc.charges, false, false, "f-fl-m"),
    ];
    for (const p of parties) {
      s += p.s;
      e += p.e;
    }
    e += texte(20, 322, sc.nom + " ; flèches de la source vers la consommation, épaisseur proportionnelle à la puissance", ' font-size="11"') + "</g>";
    svg.innerHTML = s + e;
    const bilan = (sc.reseau || 0) + (sc.groupe || 0) + sc.pv - sc.batterie - sc.charges;
    const txt = (v, n, hs) => (v === null ? hs : dec(api, Math.abs(v), 1) + " kW" + n);
    if (valeurs) {
      valeurs.maj({
        forme: sc.forme,
        bilan,
        detail: [
          txt(sc.reseau, sc.reseau > 0 ? " importés" : sc.reseau < 0 ? " injectés" : "", "Q10 ouvert"),
          txt(sc.groupe, "", "groupe arrêté"),
          txt(sc.pv, "", ""),
          txt(sc.batterie, sc.batterie > 0 ? " en charge" : sc.batterie < 0 ? " en décharge" : "", ""),
          txt(sc.charges, "", ""),
        ].join(" ; "),
      });
    }
  }

  rangeeBoutons(
    racine.querySelector("#f-flux-boutons"),
    SCENARIOS.map((sc, i) => ({ libelle: sc.nom, groupe: "scenario", actif: i === 0, action: () => rendre(sc) }))
  );
  rendre(SCENARIOS[0]);
}

/* --------------------------------------------------------------------------
   I. Îlot de deux jours
   -------------------------------------------------------------------------- */

function construireIlot(racine, api) {
  const conteneur = racine.querySelector("#i-ilot-vivant");
  if (!conteneur) return;
  const DUREE = 48;
  const X0 = 80;
  const X1 = 860;
  const X = (t) => X0 + (t / DUREE) * (X1 - X0);
  const YP = (p) => 210 - (p / 100) * 180;
  const YS = (s) => 360 - s * 100;
  let fond = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " 30V210H" + X1 + "M" + X0 + " 260V360H" + X1 + '"/>';
  let ecrits = "";
  for (let p = 0; p <= 100; p += 25) {
    fond += '<path d="M' + X0 + " " + f1(YP(p)) + 'h-6"/>';
    ecrits += texte(X0 - 10, YP(p) + 4, String(p), ' font-size="11" text-anchor="end"');
  }
  for (const s of [0, 0.5, 1]) {
    fond += '<path d="M' + X0 + " " + f1(YS(s)) + 'h-6"/>';
    ecrits += texte(X0 - 10, YS(s) + 4, String(Math.round(100 * s)), ' font-size="11" text-anchor="end"');
  }
  for (let t = 0; t <= DUREE; t += 6) {
    fond += '<path d="M' + f1(X(t)) + ' 360v6"/>';
    ecrits += texteC(X(t), 380, String(t), ' font-size="11"');
  }
  fond += "</g>" + TRAITS + ' stroke-width="1" stroke-dasharray="2 4"><path d="M' + X0 + " " + YS(0.8) + "H" + X1 + '"/></g>';
  ecrits += texte(X0 - 60, 20, "puissance en kW", ' font-size="11"') + texte(X0 - 60, 252, "SOC en %", ' font-size="11"') + texte(X1, 396, "heures depuis la coupure", ' font-size="11" text-anchor="end"');
  const svg = svgEl("svg", {
    viewBox: "0 0 900 400",
    role: "img",
    "aria-label": "Îlot de deux jours après une coupure : production photovoltaïque, groupe, charge demandée et servie, état de charge de la batterie et plancher glissant de réserve",
  });
  svg.innerHTML =
    fond +
    '<path data-role="groupe" fill-opacity="0.35" stroke="none" style="fill: var(--serie-2)" d=""/>' +
    TRAITS + ' stroke-width="1.6"><path data-role="pv" d=""/></g>' +
    '<path data-role="demande" fill="none" stroke-width="1.8" stroke-dasharray="7 5" style="stroke: var(--serie-3)" d=""/>' +
    '<path data-role="servie" fill="none" stroke-width="2.6" style="stroke: var(--serie-3)" d=""/>' +
    TRAITS + ' stroke-width="1.6" stroke-dasharray="6 4"><path data-role="plancher" d=""/></g>' +
    '<path data-role="soc" fill="none" stroke-width="2.6" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    ECRITS + ecrits + "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const etat = { debut: 18, duree: DUREE, niveaux: 2, soc0: 0.47, groupe: true, facteurPV: 1, soh: 1 };
  const valeurs = api.sim.valeurs("#i-ilot-valeurs", [
    { id: "plancher", libelle: "Plancher de réserve à l'heure de la coupure", unite: "%", decimales: 1 },
    { id: "autonomie", libelle: "Délai avant le premier délestage", format: (v) => v },
    { id: "vital", libelle: "Durée sans alimentation du vital", unite: "h", decimales: 2 },
    { id: "ns", libelle: "Énergie non servie sur deux jours", unite: "kWh", decimales: 1 },
    { id: "groupe", libelle: "Groupe : heures de marche et démarrages", format: (v) => v },
    { id: "gazole", libelle: "Gazole consommé", unite: "L", decimales: 0 },
    { id: "ecrete", libelle: "Production photovoltaïque écrêtée", unite: "kWh", decimales: 0 },
    { id: "soc", libelle: "État de charge à la fin", unite: "%", decimales: 0 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const { b, serie } = ilot(etat);
    role("pv").setAttribute("d", chemin(serie.map((p) => [X(p.t), YP(Math.min(100, p.pv))])));
    role("groupe").setAttribute("d", "M" + X0 + " " + YP(0) + chemin(serie.map((p) => [X(p.t), YP(p.pg)])).replace(/^M/, "L") + "L" + X(serie[serie.length - 1].t) + " " + YP(0) + "Z");
    role("demande").setAttribute("d", chemin(serie.map((p) => [X(p.t), YP(Math.min(100, p.charge))])));
    role("servie").setAttribute("d", chemin(serie.map((p) => [X(p.t), YP(Math.min(100, p.servie))])));
    role("soc").setAttribute("d", chemin(serie.map((p) => [X(p.t), YS(p.soc)])));
    role("plancher").setAttribute("d", chemin(serie.map((p) => [X(p.t), YS(Math.min(1, p.plancher))])));
    if (valeurs) {
      valeurs.maj({
        plancher: 100 * b.plancher0,
        autonomie: b.autonomie === null ? "aucun délestage sur deux jours" : dec(api, b.autonomie, 2) + " h",
        vital: b.vitalPerdu,
        ns: b.nonServie,
        groupe: dec(api, b.heuresG, 1) + " h ; " + b.demarrages + " démarrage" + (b.demarrages > 1 ? "s" : ""),
        gazole: b.gazole,
        ecrete: b.ecrete,
        soc: 100 * b.socFin,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#i-ilot-boutons"), [
    { libelle: "Niveau 1, 6,5 kW", groupe: "niveau", actif: false, action: () => { etat.niveaux = 1; rendre(); } },
    { libelle: "Niveaux 1 et 2, 23,5 kW", groupe: "niveau", actif: true, action: () => { etat.niveaux = 2; rendre(); } },
    { libelle: "Niveaux 1 à 3, 51,46 kW", groupe: "niveau", actif: false, action: () => { etat.niveaux = 3; rendre(); } },
    { libelle: "Groupe disponible", bascule: true, actif: true, action: (actif) => { etat.groupe = actif; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#i-ilot-curseurs",
    [
      { id: "debut", libelle: "Heure de la coupure", min: 0, max: 23, pas: 1, valeur: 18, format: (v) => dec(api, v, 0) + " h" },
      { id: "soc0", libelle: "État de charge au moment de la coupure", min: 5, max: 95, pas: 1, valeur: 47, format: (v) => dec(api, v, 0) + " %" },
      { id: "pv", libelle: "Ensoleillement, en pour cent d'une journée claire", min: 0, max: 100, pas: 5, valeur: 100, format: (v) => dec(api, v, 0) + " %" },
      { id: "soh", libelle: "État de santé de la batterie", min: 70, max: 100, pas: 1, valeur: 100, format: (v) => dec(api, v, 0) + " %" },
    ],
    (lues) => {
      etat.debut = lues.debut;
      etat.soc0 = lues.soc0 / 100;
      etat.facteurPV = lues.pv / 100;
      etat.soh = lues.soh / 100;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

/** Correction de K1 : deux droites de statisme identiques. */
function visuelK1(conteneur, moteurApi) {
  const X = (p) => 80 + (p / 60) * 560;
  const Y = (f) => 200 - ((f - 48.5) / 1.5) * 170;
  let s = TRAITS + ' stroke-width="1.4"><path d="M80 30V200H660"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="M' + X(0) + " " + f1(Y(50)) + "L" + X(50) + " " + f1(Y(48)) + '"/></g>';
  s += TRAITS + ' stroke-width="1" stroke-dasharray="3 4"><path d="M80 ' + f1(Y(48.8)) + "H660M" + f1(X(30)) + " 200V" + f1(Y(48.8)) + '"/></g>';
  s += '<circle cx="' + f1(X(30)) + '" cy="' + f1(Y(48.8)) + '" r="6" fill="currentColor"/>';
  let e = ECRITS + texte(74, Y(50) + 4, "50", ' font-size="10" text-anchor="end"') + texte(74, Y(48.8) + 4, "48,8", ' font-size="10" text-anchor="end"');
  e += texteC(X(30), 216, "30 kW", ' font-size="10"') + texte(X(30) + 10, Y(48.8) - 8, "chaque source : 30 kW à 48,8 Hz", ' font-size="11"');
  e += texte(80, 236, "m = 0,04 × 50 / 50 = 0,04 Hz/kW ; f = 50 - 0,04 × 30 = 48,8 Hz", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 680 246", s + e, "Deux sources identiques : même droite, même point, la charge se partage en deux.");
}

/** Correction de K4 : tensions déphasées au couplage. */
function visuelK4(conteneur, moteurApi) {
  const O = { x: 140, y: 190 };
  const r = 150;
  const a1 = 0;
  const a2 = (20 * Math.PI) / 180;
  const p1 = { x: O.x + r * Math.cos(a1), y: O.y - r * Math.sin(a1) };
  const p2 = { x: O.x + r * Math.cos(a2), y: O.y - r * Math.sin(a2) };
  let s = "<defs>" + marqueur("k4-m") + "</defs>" + TRAITS + ' stroke-width="2.4">';
  s += '<path d="M' + O.x + " " + O.y + "L" + f1(p1.x) + " " + f1(p1.y) + '" marker-end="url(#k4-m)"/><path d="M' + O.x + " " + O.y + "L" + f1(p2.x) + " " + f1(p2.y) + '" marker-end="url(#k4-m)"/></g>';
  s += TRAITS + ' stroke-width="2" stroke-dasharray="4 3"><path d="M' + f1(p1.x) + " " + f1(p1.y) + "L" + f1(p2.x) + " " + f1(p2.y) + '"/></g>';
  let e = ECRITS + texte(p1.x + 8, p1.y + 4, "U îlot", ' font-size="11"') + texte(p2.x + 8, p2.y, "U groupe", ' font-size="11"') + texte(O.x + 46, O.y - 6, "20°", ' font-size="11"');
  e += texte(p1.x + 20, (p1.y + p2.y) / 2 + 4, "ΔU", ' font-size="11"');
  e += texte(360, 70, "ΔU = 2 × 400 × sin 10° = 138,9 V", ' font-size="11"') + texte(360, 92, "X''d = 0,12 × 400² / 100 000 = 0,192 Ω", ' font-size="11"');
  e += texte(360, 114, "I = 138,9 / (√3 × 0,192) = 418 A, soit 2,9 I_n", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 700 210", s + e, "La tension appliquée au disjoncteur est la différence des deux vecteurs.");
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "mr-k1-statisme",
      titre: "Deux groupes identiques en parallèle",
      niveau: "fondamental",
      enonce: "<p>Deux groupes identiques de $50\\ \\mathrm{kW}$, réglés à $4\\ \\%$ de statisme et à $50\\ \\mathrm{Hz}$ à vide, alimentent ensemble $60\\ \\mathrm{kW}$. Quelle est la fréquence de l'îlot, en hertz ?</p>",
      valeur: 48.8,
      unite: "Hz",
      tolerance: 0.001,
      chiffres: 2,
      libelleChamp: "Fréquence $f$",
      etapes: [
        { texte: "Pente : $m = d\\,f_0/P_n = 0{,}04 \\times 50/50 = 0{,}04\\ \\mathrm{Hz/kW}$." },
        { texte: "Sources identiques : chacune fournit $30\\ \\mathrm{kW}$." },
        { texte: "$f = 50 - 0{,}04 \\times 30 = 48{,}8\\ \\mathrm{Hz}$.", note: "Hors de la plage de $49$ à $51\\ \\mathrm{Hz}$ : le réglage secondaire doit relever les deux consignes de $1{,}2\\ \\mathrm{Hz}$." },
      ],
      visuelCorrection: visuelK1,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "mr-k2-defaut",
      titre: "Courant de défaut en îlot",
      niveau: "fondamental",
      enonce: "<p>Le convertisseur de la batterie, $100\\ \\mathrm{kVA}$ sous $400\\ \\mathrm{V}$, limite son courant à $1{,}5$ fois son courant assigné. Quel courant fournit-il sur un court-circuit franc en îlot, en ampères ?</p>",
      valeur: 1.5 * (100000 / (Math.sqrt(3) * 400)),
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Courant de défaut",
      etapes: [
        { texte: "$I_n = 100\\,000/(\\sqrt3 \\times 400) = 144{,}3\\ \\mathrm{A}$." },
        { texte: "$I_k = 1{,}5 \\times 144{,}3 = 217\\ \\mathrm{A}$ au plus, pour un défaut triphasé proche ; moins en bout d'un départ impédant.", note: "Sur le réseau, le même défaut au tableau appellerait plus de $5\\ \\mathrm{kA}$ : vingt-cinq fois plus." },
      ],
      visuelCorrection: correctionEtapes(["I_n = 100 000 / (√3 × 400) = 144,3 A", "I_k = 1,5 × 144,3 = 217 A", "réseau : plus de 5 kA au tableau"], "Courant limité par la commande."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "mr-k3-autonomie",
      titre: "Autonomie du seul niveau vital",
      niveau: "intermédiaire",
      enonce: "<p>Une coupure survient la nuit ; la batterie de $200{,}7\\ \\mathrm{kWh}$ est à $60\\ \\%$ et s'exploite jusqu'à $5\\ \\%$, avec un rendement de décharge et de conversion de $0{,}9503$. Combien d'heures tient-elle le seul niveau 1, vital et auxiliaires de la batterie, $6{,}5\\ \\mathrm{kW}$ ?</p>",
      valeur: (0.55 * 200.704 * 0.9503) / 6.5,
      unite: "h",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Autonomie",
      etapes: [
        { texte: "Énergie rendue côté tableau : $(0{,}60 - 0{,}05) \\times 200{,}7 \\times 0{,}9503 = 104{,}9\\ \\mathrm{kWh}$." },
        { texte: "$t = 104{,}9/6{,}5 = 16{,}1\\ \\mathrm{h}$.", note: "Pour les niveaux 1 et 2, $23{,}5\\ \\mathrm{kW}$, il ne resterait que $4{,}5\\ \\mathrm{h}$ : c'est pourquoi la pompe n'est servie par la batterie qu'au-dessus du plancher de réserve." },
      ],
      visuelCorrection: correctionEtapes(["E = 0,55 × 200,7 × 0,9503 = 104,9 kWh", "t = 104,9 / 6,5 = 16,1 h", "à 23,5 kW : 4,5 h"], "Autonomie sur batterie."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "mr-k4-couplage",
      titre: "Couplage hors phase",
      niveau: "intermédiaire",
      enonce: "<p>Le groupe, de réactance subtransitoire $0{,}12\\ \\mathrm{pu}$ sur $100\\ \\mathrm{kVA}$ et $400\\ \\mathrm{V}$, est couplé sur l'îlot avec $20^\\circ$ d'écart de phase et des tensions égales. Estimez le courant d'appel, en ampères, en négligeant l'impédance de l'îlot.</p>",
      valeur: (2 * 400 * Math.sin((10 * Math.PI) / 180)) / (Math.sqrt(3) * 0.192),
      unite: "A",
      tolerance: 0.02,
      chiffres: 0,
      libelleChamp: "Courant de couplage",
      etapes: [
        { texte: "$|\\Delta U| = 2U\\sin(\\Delta\\varphi/2) = 2 \\times 400 \\times \\sin 10^\\circ = 138{,}9\\ \\mathrm{V}$." },
        { texte: "$X''_d = 0{,}12 \\times 400^2/100\\,000 = 0{,}192\\ \\mathrm{\\Omega}$." },
        { texte: "$I = 138{,}9/(\\sqrt3 \\times 0{,}192) = 418\\ \\mathrm{A}$, soit $2{,}9$ fois le courant assigné du groupe.", note: "À $10^\\circ$, deux fois moins : c'est pourquoi un synchroniseur limite l'écart de phase autorisé à quelques degrés." },
      ],
      visuelCorrection: visuelK4,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "mr-k5-secondaire",
      titre: "Réglage secondaire pour charger le groupe",
      niveau: "avancé",
      enonce: "<p>En îlot de nuit, la charge vaut $40\\ \\mathrm{kW}$. La batterie a une pente de $0{,}01\\ \\mathrm{Hz/kW}$, le groupe de $0{,}025\\ \\mathrm{Hz/kW}$. On veut que le groupe fournisse $64\\ \\mathrm{kW}$, $80\\ \\%$ de sa puissance, l'excédent rechargeant la batterie, à $50\\ \\mathrm{Hz}$ exactement. Quelle consigne de fréquence à vide faut-il donner au groupe, en hertz ? Et à la batterie ?</p>",
      valeur: 51.6,
      unite: "Hz",
      tolerance: 0.001,
      chiffres: 2,
      libelleChamp: "Consigne à vide du groupe $f_{v,G}$",
      etapes: [
        { texte: "Bilan : la batterie absorbe $64 - 40 = 24\\ \\mathrm{kW}$, donc $P_B = -24\\ \\mathrm{kW}$." },
        { texte: "Groupe : $f = f_{v,G} - m_G P_G$, d'où $f_{v,G} = 50 + 0{,}025 \\times 64 = 51{,}6\\ \\mathrm{Hz}$." },
        { texte: "Batterie : $f_{v,B} = 50 + 0{,}01 \\times (-24) = 49{,}76\\ \\mathrm{Hz}$.", note: "Contrôle par la formule de partage : $f = (49{,}76/0{,}01 + 51{,}6/0{,}025 - 40)/(100 + 40) = 50{,}00\\ \\mathrm{Hz}$." },
      ],
      visuelCorrection: correctionEtapes(["P_B = 40 - 64 = -24 kW (charge)", "f_vG = 50 + 0,025 × 64 = 51,60 Hz", "f_vB = 50 + 0,01 × (-24) = 49,76 Hz", "contrôle : f = (4976 + 2064 - 40) / 140 = 50,00 Hz"], "Deux consignes pour un partage et une fréquence."),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "mr-k6-diagnostic",
      titre: "Déclenchement de l'îlot à midi",
      niveau: "diagnostic",
      enonce: "<p>Premier essai de coupure, un samedi clair : l'îlot se forme à $10\\ \\mathrm{h}$, les onduleurs photovoltaïques reviennent au bout d'une minute, les charges sont faibles. Vers $13\\ \\mathrm{h}$, la batterie atteint $95\\ \\%$, la fréquence monte à $51{,}5\\ \\mathrm{Hz}$ et l'îlot déclenche. Quelle hypothèse vérifier en premier ?</p>",
      options: [
        { texte: "Les onduleurs photovoltaïques ne réduisent pas leur puissance quand la fréquence monte : la réduction en surfréquence est absente ou mal réglée", juste: true },
        { texte: "La batterie est défaillante et ne délivre plus sa puissance" },
        { texte: "Le groupe s'est couplé hors synchronisme" },
        { texte: "Les protections des départs ont déclenché faute de courant de défaut" },
      ],
      etapes: [
        { texte: "Batterie pleine, soleil fort, charges faibles : la production excède la consommation et le convertisseur ne peut plus absorber." },
        { texte: "Il élève alors la fréquence pour demander aux onduleurs de réduire leur puissance ; si leur courbe puissance-fréquence n'est pas active, ils continuent et la fréquence monte jusqu'au seuil de protection." },
        { texte: "Le groupe n'a pas démarré, la batterie n'est pas en cause, et aucun défaut n'est signalé.", note: "Vérification : paramètres de réduction en surfréquence des six onduleurs, essai à batterie pleine avant la mise en service définitive." },
      ],
      visuelCorrection: correctionEtapes(["batterie à 95 % : plus de place pour l'excédent", "convertisseur : f monte pour faire écrêter le photovoltaïque", "onduleurs sans réduction en surfréquence : f atteint 51,5 Hz, déclenchement"], "Écrêtage absent en îlot."),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "mr-k7-concept",
      titre: "Pourquoi revoir les protections en îlot",
      niveau: "conceptuel",
      enonce: "<p>Expliquez, sans calcul, pourquoi un plan de protection sélectif et validé sur le réseau peut ne plus protéger les départs quand le site fonctionne en îlot sur la batterie, et quelles mesures le rétablissent.</p>",
      motsCles: [["limite", "convertisseur", "electronique", "1,5"], ["magnetique", "seuil", "declencheur", "court retard"], ["reglage", "differentiel", "second jeu", "groupe b"]],
      minimum: 2,
      exemple: "Trois phrases : d'où vient le courant de défaut, ce que voient les déclencheurs, et ce qu'on change.",
      etapes: [
        { texte: "Sur le réseau, le courant de défaut est fixé par des impédances faibles et atteint des kiloampères ; en îlot sur convertisseur, il est fixé par sa commande, une à deux fois son courant assigné." },
        { texte: "Les déclencheurs magnétiques réglés pour le réseau ne voient plus ces deux cents ampères : le défaut persiste jusqu'à l'arrêt du convertisseur, qui éteint tout l'îlot." },
        { texte: "On rétablit la protection par un second jeu de réglages activé en îlot, par les différentiels pour les défauts à la terre, et en vérifiant chaque départ avec le courant limité.", note: "Le neutre doit aussi rester relié à la terre dans chaque mode, sinon les différentiels eux-mêmes deviennent incertains." },
      ],
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function dessinStatismeQuiz() {
  const X = (p) => 60 + (p / 100) * 520;
  const Y = (f) => 220 - ((f - 49) / 2) * 190;
  let s = TRAITS + ' stroke-width="1.4"><path d="M60 20V220H600"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="M' + X(0) + " " + f1(Y(50.5)) + "L" + X(100) + " " + f1(Y(49.5)) + '"/></g>';
  s += TRAITS + ' stroke-width="2.4" stroke-dasharray="7 5"><path d="M' + X(0) + " " + f1(Y(50)) + "L" + X(80) + " " + f1(Y(49)) + '"/></g>';
  s += TRAITS + ' stroke-width="1" stroke-dasharray="2 4"><path d="M60 ' + f1(Y(49.8)) + 'H600"/></g>';
  s += '<g fill="currentColor"><circle cx="' + f1(X(70)) + '" cy="' + f1(Y(49.8)) + '" r="6"/><circle cx="' + f1(X(16)) + '" cy="' + f1(Y(49.8)) + '" r="6"/></g>';
  s += ECRITS + texte(66, 16, "f en Hz", ' font-size="11"') + texte(600, 240, "P en kW", ' font-size="11" text-anchor="end"') + texte(X(100) - 4, Y(49.5) - 10, "batterie", ' font-size="11" text-anchor="end"') + texte(X(80) + 6, Y(49) + 4, "groupe", ' font-size="11"') + "</g>";
  return s;
}

const VISUELS_QUIZ = [
  etapes(["machine synchrone : forme le réseau par nature", "convertisseur formant le réseau : source de tension commandée", "onduleur suiveur, variateur : ont besoin d'une tension existante"], "Qui peut former un îlot."),
  etapes(["P_i = (f_v - f) / m_i, m_i = d f0 / P_n,i", "à d égal : P_i proportionnelle à P_n,i", "partage au prorata des puissances assignées"], "Statismes égaux."),
  etapes(["df/dt = f0 ΔP / (2 H S)", "      = 50 × 20 / (2 × 2 × 100)", "      = 2,5 Hz/s"], "Vitesse de variation de la fréquence."),
  etapes(["F = 0,246 × 40 + 0,0815 × 80", "  = 9,84 + 6,52 = 16,36 L/h", "soit 0,41 L/kWh"], "Consommation du groupe."),
  etapes(["3P avec une liaison N-PE par source : plusieurs liaisons", "courant de neutre partagé avec le PE, différentiels perturbés", "4P et liaison N-PE unique au tableau, côté îlot"], "Neutre et quatre pôles."),
  () => ({
    viewBox: "0 0 620 250",
    dessin: dessinStatismeQuiz() + TRAITS + ' stroke-width="2"><path d="M' + f1(60 + 0) + ' 125L' + f1(60) + ' 100"/></g>' + ECRITS + texte(70, 104, "déplacer cette origine : consigne à vide", ' font-size="11"') + "</g>",
    legende: "La consigne à vide translate la droite du groupe sans changer sa pente.",
  }),
  etapes(["1 : vital, déjà secouru par l'ASI et le bus 24 V", "2 : pompe 1 en rampe à 40 Hz", "3 : compresseur en progressif, éclairage, une fois le groupe couplé"], "Ordre de reprise."),
  etapes(["t = 50 kWh / 12,5 kW", "  = 4,0 h"], "Autonomie."),
  etapes(["en îlot : courant limité à 1,5 à 2 I_n", "magnétiques réglés pour des kiloampères : rien", "le convertisseur s'arrête en sous-tension"], "Défaut en îlot."),
  etapes(["|ΔU| / U = 2 sin(Δφ / 2) = 2 sin 3°", "       = 0,1047 = 10,47 %"], "Tension de couplage."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Quelles sources peuvent former seules le réseau d'un îlot ?</p>",
        options: [
          { texte: "Un groupe électrogène à machine synchrone", juste: true },
          { texte: "Un convertisseur de batterie spécifié formant le réseau", juste: true },
          { texte: "Un onduleur photovoltaïque standard" },
          { texte: "Le variateur de la pompe" },
        ],
        multiple: true,
        explication: "La machine synchrone et le convertisseur formant le réseau imposent une tension ; l'onduleur photovoltaïque et le variateur ont besoin d'une tension existante.",
        resume: "Sources formantes",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Deux sources réglées au même statisme en pour cent et à la même fréquence à vide se partagent la charge au prorata de leurs puissances assignées.</p>",
        reponse: true,
        explication: "$P_i = (f_v - f)/m_i$ avec $m_i = d f_0/P_{n,i}$ : à $d$ et $f_v$ égaux, $P_i$ est proportionnelle à $P_{n,i}$.",
        resume: "Partage",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Un îlot de machines de $100\\ \\mathrm{kVA}$ et de constante d'inertie $H = 2\\ \\mathrm{s}$ subit un déséquilibre soudain de $20\\ \\mathrm{kW}$. Vitesse initiale de variation de la fréquence, en $\\mathrm{Hz/s}$ ?</p>",
        valeur: 2.5,
        unite: "Hz/s",
        tolerance: 0.01,
        explication: "$\\mathrm{d}f/\\mathrm{d}t = 50 \\times 20/(2 \\times 2 \\times 100) = 2{,}5\\ \\mathrm{Hz/s}$.",
        resume: "Inertie",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Le groupe de $80\\ \\mathrm{kW}$ fournit $40\\ \\mathrm{kW}$. Avec $F = 0{,}246\\,P_G + 0{,}0815\\,P_{n,G}$, quelle est sa consommation, en litres par heure ?</p>",
        valeur: 0.246 * 40 + 0.0815 * 80,
        unite: "L/h",
        tolerance: 0.01,
        explication: "$0{,}246 \\times 40 + 0{,}0815 \\times 80 = 9{,}84 + 6{,}52 = 16{,}36\\ \\mathrm{L/h}$, soit $0{,}41\\ \\mathrm{L/kWh}$.",
        resume: "Gazole",
      },
      {
        type: "courte",
        enonce: repere(4) + "<p>Pourquoi les disjoncteurs de couplage d'un site en TN-S à plusieurs sources sont-ils à quatre pôles ?</p>",
        motsCles: [["neutre"], ["terre", "pe", "protection"], ["unique", "liaison", "chaque mode", "source"]],
        minimum: 2,
        explication: "Pour que la liaison entre neutre et conducteur de protection reste unique : avec plusieurs liaisons, une partie du courant de neutre passe dans le conducteur de protection et perturbe les différentiels. Placée au tableau, côté îlot, elle reste en service quelle que soit la source.",
        resume: "Quatre pôles",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur ce diagramme de statisme, quel élément faut-il déplacer pour que le groupe, en tirets, prenne plus de charge sans changer son statisme ?</p>",
        consigne: "Cliquez sur la zone correspondante.",
        viewBox: "0 0 620 250",
        dessin: dessinStatismeQuiz(),
        zones: [
          { x: 40, y: 100, largeur: 50, hauteur: 40, etiquette: "origine de la droite du groupe, sa fréquence à vide", juste: true },
          { x: 170, y: 150, largeur: 130, hauteur: 45, etiquette: "pente de la droite du groupe" },
          { x: 400, y: 124, largeur: 50, hauteur: 40, etiquette: "point de la batterie" },
        ],
        explication: "La consigne à vide, réglée par le réglage secondaire, translate la droite vers le haut : à fréquence commune égale, le groupe fournit davantage. Changer la pente changerait le statisme.",
        resume: "Réglage secondaire",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Après la formation de l'îlot sur la batterie, dans quel ordre reprendre les charges ?</p>",
        options: [
          "Vital, puis pompe 1 en rampe à 40 Hz, puis compresseur en progressif quand le groupe est couplé",
          "Compresseur d'abord, puisqu'il appelle le plus au démarrage",
          "Toutes les charges ensemble pour gagner du temps",
          "Pompe 2 d'abord, puis le reste",
        ],
        bonnes: [0],
        explication: "On reprend par priorité et par paliers que la source formante peut fournir, appels de démarrage compris ; la pompe 2 reste verrouillée hors réseau. Sur groupe seul, le site démarrait le compresseur avant la pompe pour ménager le bus de son variateur ; ici le convertisseur, source de tension raide, limite le creux, à vérifier par essai.",
        resume: "Reprise",
      },
      {
        type: "calcul",
        enonce: repere(7) + "<p>Une batterie peut encore rendre $50\\ \\mathrm{kWh}$ côté tableau ; la charge nette vaut $12{,}5\\ \\mathrm{kW}$. Autonomie, en heures ?</p>",
        valeur: 4,
        unite: "h",
        tolerance: 0.01,
        explication: "$50/12{,}5 = 4{,}0\\ \\mathrm{h}$.",
        resume: "Autonomie",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>En îlot sur un convertisseur limité à $1{,}5\\,I_n$, un court-circuit franc fait toujours déclencher le magnétique du départ en défaut.</p>",
        reponse: false,
        explication: "Le courant de défaut, environ $217\\ \\mathrm{A}$ pour $100\\ \\mathrm{kVA}$, reste sous les seuils magnétiques des gros départs ; il faut un second jeu de réglages ou des différentiels.",
        resume: "Défaut en îlot",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Un synchroniseur autorise la fermeture avec $6^\\circ$ d'écart de phase entre deux tensions égales. Quelle tension différentielle cela représente-t-il, en pour cent de la tension ?</p>",
        valeur: 200 * Math.sin((3 * Math.PI) / 180),
        unite: "%",
        tolerance: 0.01,
        explication: "$2\\sin 3^\\circ = 0{,}1047$, soit $10{,}47\\ \\%$.",
        resume: "Couplage",
      },
    ],
    { titre: "Dix questions sur les micro-réseaux" }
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
      { categorie: "Définition", question: "Qu'est-ce qu'un micro-réseau ?", reponse: "Un ensemble de sources, de stockages et de charges piloté comme un tout, capable de fonctionner raccordé ou en îlot." },
      { categorie: "Rôles", question: "Suivre ou former le réseau ?", reponse: "Suivre : source de courant accrochée à une tension existante. Former : source de tension qui impose amplitude et fréquence. Un îlot exige au moins une source formante." },
      { categorie: "Statisme", question: "Comment des sources formantes se partagent-elles la charge ?", reponse: "Par statisme, $f = f_{v,i} - m_i P_i$ : à statismes égaux en pour cent, au prorata des puissances assignées." },
      { categorie: "Secondaire", question: "À quoi sert le réglage secondaire ?", reponse: "À décaler les consignes à vide pour obtenir le partage voulu et ramener la fréquence à $50\\ \\mathrm{Hz}$, lentement." },
      { categorie: "Inertie", question: "Pourquoi un îlot de convertisseurs n'a-t-il pas d'inertie ?", reponse: "Aucun rotor ne stocke d'énergie cinétique : la commande doit fournir l'appel immédiatement, dans sa limite de courant ; d'où l'inertie virtuelle." },
      { categorie: "Couplage", question: "Que faut-il pour coupler le groupe sur l'îlot ?", reponse: "Un disjoncteur de couplage et un synchroniseur : écarts de fréquence, de tension et de phase faibles, $|\\Delta U| = 2U\\sin(\\Delta\\varphi/2)$." },
      { categorie: "Protections", question: "Que devient un court-circuit en îlot sur batterie ?", reponse: "Environ $1{,}5\\,I_n$ du convertisseur, $217\\ \\mathrm{A}$ pour $100\\ \\mathrm{kVA}$ : second jeu de réglages et différentiels nécessaires." },
      { categorie: "Neutre", question: "Comment garder le neutre relié à la terre dans chaque mode ?", reponse: "Couplages à quatre pôles, liaison N-PE unique du côté de l'îlot, neutre fourni par la source formante." },
      { categorie: "Énergie", question: "Comment faire tourner le groupe en îlot ?", reponse: "Près de sa pleine charge, $64\\ \\mathrm{kW}$ ici, en rechargeant la batterie, puis arrêté : $0{,}35$ au lieu de $0{,}52\\ \\mathrm{L/kWh}$ dans l'exemple du site." },
      { categorie: "Résilience", question: "De quoi dépend l'autonomie d'un îlot ?", reponse: "De l'heure de la coupure, de la réserve d'état de charge, des niveaux alimentés, du soleil et du carburant ; elle se chiffre et s'essaie." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["m_B = 0,01, m_G = 0,025 Hz/kW ; f_v = 50 Hz", "f = 50 - 70 / (100 + 40)", "  = 49,50 Hz"], "Partage par statisme."),
  etapes(["onduleurs photovoltaïques : suiveurs", "sans source formante, rien à suivre", "ils s'arrêtent avec le réseau"], "Photovoltaïque et îlot."),
  etapes(["4P : chaque source peut être séparée, neutre compris", "liaison N-PE unique au tableau, côté îlot", "en service dans chaque mode"], "Neutre en îlot."),
  etapes(["η_AA = 0,97² × 0,94", "     = 0,9409 × 0,94 = 0,884", "     = 88,4 %"], "Aller-retour."),
  etapes(["I = P / U = 50 000 / 700 = 71,4 A", "c = 71,4 / 142,9 Ah = 0,50 C"], "Régime."),
  etapes(["51 : maximum de courant temporisé", "N : sur le courant résiduel, de terre", "51N : défaut à la terre temporisé"], "Code ANSI."),
  etapes(["à f = 10 f_c : |H| = 1 / √(1 + 100)", "20 log(1 / √101) = -20,04 dB"], "Premier ordre une décade après la coupure."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Batterie à $0{,}01\\ \\mathrm{Hz/kW}$ et groupe à $0{,}025\\ \\mathrm{Hz/kW}$, tous deux réglés à $50\\ \\mathrm{Hz}$ à vide, alimentent $70\\ \\mathrm{kW}$. Fréquence de l'îlot, en hertz ?</p>",
        valeur: 50 - 70 / 140,
        unite: "Hz",
        tolerance: 0.001,
        explication: "$f = 50 - 70/(1/0{,}01 + 1/0{,}025) = 50 - 70/140 = 49{,}50\\ \\mathrm{Hz}$.",
        resume: "Fréquence de l'îlot",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Une toiture photovoltaïque à onduleurs standard suffit à secourir les charges vitales pendant une coupure de jour.</p>",
        reponse: false,
        explication: "Les onduleurs standard suivent le réseau : sans source formante, ils s'arrêtent avec lui, même en plein soleil.",
        resume: "Photovoltaïque en coupure",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Avec des couplages à quatre pôles sur toutes les sources, où placer la liaison entre neutre et conducteur de protection ?</p>",
        options: [
          "Une liaison unique, au tableau, du côté de l'îlot",
          "Une liaison unique, au neutre du transformateur T2",
          "Une liaison à chaque source, fermées en permanence",
          "Aucune : les quatre pôles suffisent",
        ],
        bonnes: [0],
        explication: "Au neutre de T2, la liaison disparaît avec Q10 ouvert ; une liaison par source en crée plusieurs ; sans liaison, le neutre flotte. Au tableau, côté îlot, elle reste unique et en service dans chaque mode.",
        resume: "Neutre en îlot",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent, <a href=\"#/cours/stockage-d-energie-et-batteries\">Stockage d'énergie et batteries</a>. Convertisseur à $97\\ \\%$ dans chaque sens, batterie à $94\\ \\%$ aller-retour : rendement aller-retour côté réseau, en pour cent ?</p>",
        valeur: 97 * 0.97 * 0.94,
        unite: "%",
        tolerance: 0.005,
        explication: "$0{,}97^2 \\times 0{,}94 = 0{,}884$, soit $88{,}4\\ \\%$.",
        resume: "Aller-retour",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent, <a href=\"#/cours/stockage-d-energie-et-batteries\">Stockage d'énergie et batteries</a>. Un rack de $700\\ \\mathrm{V}$ et $142{,}9\\ \\mathrm{Ah}$ fournit $50\\ \\mathrm{kW}$. À quel régime, en multiples de $C$ ?</p>",
        valeur: 50000 / 700 / 142.9,
        unite: "C",
        tolerance: 0.01,
        explication: "$I = 50\\,000/700 = 71{,}4\\ \\mathrm{A}$ et $c = 71{,}4/142{,}9 = 0{,}50\\,C$.",
        resume: "Régime",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Cours <a href=\"#/cours/protections-des-reseaux\">Protections des réseaux</a>. Que désigne le code ANSI 51N ?</p>",
        options: [
          "Une protection à maximum de courant de terre, temporisée",
          "Une protection différentielle de transformateur",
          "Une protection de distance",
          "Une protection à minimum de tension",
        ],
        bonnes: [0],
        explication: "51 désigne le maximum de courant temporisé ; le suffixe N indique qu'il porte sur le courant résiduel, c'est-à-dire les défauts à la terre.",
        resume: "Code 51N",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours <a href=\"#/cours/diagrammes-de-bode\">Diagrammes de Bode</a>. Gain d'un passe-bas du premier ordre à une fréquence dix fois supérieure à sa fréquence de coupure, en décibels ?</p>",
        valeur: 20 * Math.log10(1 / Math.sqrt(101)),
        unite: "dB",
        tolerance: 0.005,
        explication: "$|H| = 1/\\sqrt{1 + 10^2}$, soit $20\\log_{10}(1/\\sqrt{101}) = -20{,}04\\ \\mathrm{dB}$ ; l'asymptote donne $-20\\ \\mathrm{dB}$.",
        resume: "Premier ordre",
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
    titre: "Où en suis-je sur les micro-réseaux et l'intégration ?",
  });
  if (auto) ressources.push(auto);
}
