/* ==========================================================================
   cours/revision-11-et-etude-de-cas-installation-bt/cours.js
   Révision 11 et étude de cas installation BT : fenêtre de fonctionnement
   d'une protection avec défaut déplaçable, bilan et charge des sources,
   courbes temps-courant de l'arrivée et de la pompe 2, séquence de passage
   sur groupe électrogène pilotée par un lecteur, exercices, quiz, cartes,
   révision espacée et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Données du site (note de calcul, indice D ; hypothèses d'étude)
   -------------------------------------------------------------------------- */

/* Impédances par phase en milliohms, ramenées à 410 V. */
const ZQ = { r: 0.067, x: 0.669 };
const ZT1 = { r: 29.26, x: 61.49 };
const ZT2 = { r: 15.431, x: 39.089 };
const RHO_CHAUD = 22.5; /* mΩ.mm²/m */
const LAMBDA = 0.08; /* mΩ/m */

function cAdd(a, b) {
  return { r: a.r + b.r, x: a.x + b.x };
}
function cMul(a, b) {
  return { r: a.r * b.r - a.x * b.x, x: a.r * b.x + a.x * b.r };
}
function cDiv(a, b) {
  const d = b.r * b.r + b.x * b.x;
  return { r: (a.r * b.r + a.x * b.x) / d, x: (a.x * b.r - a.r * b.x) / d };
}
function cMod(a) {
  return Math.hypot(a.r, a.x);
}

const ZPAR = cDiv(cMul(ZT1, ZT2), cAdd(ZT1, ZT2));

const SOURCES = [
  { nom: "réseau, T1 seul", court: "T1", zMax: cAdd(ZQ, ZT1), eMax: 236.7, zMin: cAdd(ZQ, ZT1), eMin: 218.5, groupe: false },
  { nom: "réseau, T2 seul", court: "T2", zMax: cAdd(ZQ, ZT2), eMax: 236.7, zMin: cAdd(ZQ, ZT2), eMin: 218.5, groupe: false },
  { nom: "réseau, T1 et T2 en parallèle", court: "T1 // T2", zMax: cAdd(ZQ, ZPAR), eMax: 236.7, zMin: cAdd(ZQ, ZPAR), eMin: 218.5, groupe: false },
  { nom: "groupe électrogène", court: "G1", zMax: { r: 0, x: 192 }, eMax: 230, zMin: { r: 0, x: 320 }, eMin: 230, groupe: true },
];

const DEPARTS = [
  { nom: "compresseur, -Q4, 4G10", rep: "-Q4", recepteur: "-M4", S: 10, Im: 520, L: 55 },
  { nom: "convoyeur, -Q7, 4G2,5", rep: "-Q7", recepteur: "-M7", S: 2.5, Im: 82, L: 70 },
  { nom: "convoyeur, -Q7, 4G1,5", rep: "-Q7", recepteur: "-M7", S: 1.5, Im: 82, L: 70 },
  { nom: "pompe 2, -Q8, 4G16 vers -U8", rep: "-Q8", recepteur: "-U8", S: 16, Im: 630, L: 8 },
];

/** Courant de défaut phase-PE minimal (A) à la distance x (m), PE de même section. */
function defautMin(source, depart, x) {
  const r = RHO_CHAUD / depart.S;
  const z = { r: source.zMin.r + 2 * r * x, x: source.zMin.x + 2 * LAMBDA * x };
  return (source.eMin / cMod(z)) * 1000;
}

/** Longueur maximale protégée par la méthode des impédances (m), ou 0 si aucune. */
function longueurMax(source, depart, ia) {
  const r = RHO_CHAUD / depart.S;
  const a = 4 * (r * r + LAMBDA * LAMBDA);
  const b = 4 * (source.zMin.r * r + source.zMin.x * LAMBDA);
  const zc = (source.eMin / ia) * 1000;
  const c = source.zMin.r * source.zMin.r + source.zMin.x * source.zMin.x - zc * zc;
  if (c >= 0) return 0;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/* Nomenclature du tableau général, indice D. */
const NOMENCLATURE = [
  { rep: "Q2", nom: "pompe 1", P: 30, cos: 0.95, ku: 0.85, groupe: "procede", pompe: true },
  { rep: "Q8", nom: "pompe 2", P: 30, cos: 0.95, ku: 0.85, groupe: "procede", pompe: true, extension: "pompe2" },
  { rep: "Q4", nom: "compresseur", P: 20, cos: 0.86, ku: 0.9, groupe: "procede" },
  { rep: "Q7", nom: "convoyeur", P: 2.6, cos: 0.8, ku: 0.8, groupe: "procede", extension: "convoyeur" },
  { rep: "Q5", nom: "automate", P: 1.5, cos: 0.9, ku: 1, groupe: "procede" },
  { rep: "Q3", nom: "éclairage, prises", P: 7, cos: 0.93, ku: 0.7, groupe: "batiment" },
  { rep: "Q6", nom: "atelier", P: 10, cos: 0.85, ku: 0.6, groupe: "batiment" },
];

function calculerBilan(r) {
  let P = 0;
  let Q = 0;
  for (const d of NOMENCLATURE) {
    if (d.extension === "pompe2" && !r.pompe2) continue;
    if (d.extension === "convoyeur" && !r.convoyeur) continue;
    const ku = d.pompe ? r.kuPompes : d.ku;
    const ks = d.groupe === "procede" ? 1 : r.ksBat;
    const p = ks * ku * d.P;
    P += p;
    Q += p * Math.tan(Math.acos(d.cos));
  }
  const S = Math.hypot(P, Q);
  const IB = S / (Math.sqrt(3) * 0.4);
  const partT1 = cMod(ZT2) / cMod(cAdd(ZT1, ZT2));
  const partT2 = cMod(ZT1) / cMod(cAdd(ZT1, ZT2));
  return {
    P,
    Q,
    S,
    IB,
    cos: S > 0 ? P / S : 1,
    chT1: (100 * r.reserve * S) / 100,
    chT2: (100 * r.reserve * S) / 160,
    chP1: (100 * r.reserve * S * partT1) / 100,
    chP2: (100 * r.reserve * S * partT2) / 160,
  };
}

/* --------------------------------------------------------------------------
   Modèles de déclencheurs (hypothèses d'étude reprises du cours
   Coordination et sélectivité, non tirées d'un catalogue)
   -------------------------------------------------------------------------- */

const ALPHA = 1.15;
const A2 = ALPHA * ALPHA;
const TAU = 7 / Math.log((7.2 * 7.2) / (7.2 * 7.2 - A2));
const BANDE_TH = [4 / 7, 10 / 7];
const TAU_EL = 8 / Math.log(36 / (36 - A2));
const BANDE_EL = [0.8, 1.2];
const T_MAG = [0.005, 0.02];
const OMEGA = 2 * Math.PI * 50;
const LIM_Q8 = { irep: 2600, tm: 0.7e-3, S: 1.5e6 };
const T_I = 20000 / (2400 * 2400);
const ICC_MAX = 5799;
const ICC_GROUPE = 719;

function tThermique(x, T) {
  const x2 = x * x;
  if (x2 <= A2) return Infinity;
  return T * Math.log(x2 / (x2 - A2));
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
  const seuils = [ir * ALPHA, 0.9 * isd, 1.1 * isd, 0.9 * ii, 1.1 * ii];
  return {
    seuils,
    bande(i) {
      const x = i / ir;
      let tMin = tThermique(x, TAU_EL * BANDE_EL[0]);
      let tMax = tThermique(x, TAU_EL * BANDE_EL[1]);
      if (i >= 0.9 * isd) tMin = Math.min(tMin, tsd - 0.02);
      if (i >= 1.1 * isd) tMax = Math.min(tMax, tsd + 0.04);
      if (i >= 0.9 * ii) tMin = Math.min(tMin, 0.01);
      if (i >= 1.1 * ii) tMax = Math.min(tMax, 0.03);
      return { tMin, tMax };
    },
  };
}

/** Énergie traversante (A²s) d'un disjoncteur limiteur sous le courant présumé icc. */
function energieLimitee(icc, p) {
  const ip = Math.SQRT2 * icc;
  if (ip <= p.irep) return icc * icc * 0.01;
  const t1 = Math.asin(p.irep / ip) / OMEGA;
  const to = Math.min(t1 + p.tm, Math.PI / 2 / OMEGA);
  const ic = ip * Math.sin(OMEGA * to);
  const tf = ic / p.S;
  const e1 = icc * icc * (to - Math.sin(2 * OMEGA * to) / (2 * OMEGA));
  return e1 + (ic * ic * tf) / 3;
}

function energieNd(ii) {
  return ii * ii * T_I;
}

function limiteEnergetique(p, ii, iMax = 40000) {
  const end = energieNd(ii);
  const debut = 0.9 * ii;
  const n = 600;
  let precedent = debut;
  for (let k = 0; k <= n; k += 1) {
    const icc = debut * Math.pow(iMax / debut, k / n);
    if (energieLimitee(icc, p) >= end) {
      if (k === 0) return debut;
      let lo = precedent;
      let hi = icc;
      for (let j = 0; j < 40; j += 1) {
        const m = (lo + hi) / 2;
        if (energieLimitee(m, p) < end) lo = m;
        else hi = m;
      }
      return lo;
    }
    precedent = icc;
  }
  return iMax;
}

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

/** Premier courant où la bande aval n'est plus strictement sous la bande amont. */
function limiteCourbes(aval, amont, iDebut, iFin) {
  for (const i of echantillons(iDebut, iFin, 900, [...aval.seuils, ...amont.seuils])) {
    const a = aval.bande(i);
    const b = amont.bande(i);
    if (Number.isFinite(b.tMin) && !(a.tMax < b.tMin)) return i;
  }
  return null;
}

/* --------------------------------------------------------------------------
   Utilitaires de dessin
   -------------------------------------------------------------------------- */

function svgEl(nom, attributs = {}) {
  const element = document.createElementNS(SVG_NS, nom);
  for (const [cle, valeur] of Object.entries(attributs)) element.setAttribute(cle, String(valeur));
  return element;
}

function nb(api, valeur, decimales) {
  return api.util.formaterDecimal(valeur, decimales);
}

function f1(v) {
  return Number(v).toFixed(1);
}

function texte(x, y, contenu, options = "") {
  return '<text x="' + f1(x) + '" y="' + f1(y) + '"' + options + ">" + contenu + "</text>";
}

function marqueur(id) {
  return (
    '<marker id="' + id + '" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse">' +
    '<path d="M0 0 10 5 0 10Z" fill="currentColor"/></marker>'
  );
}

const TRAITS = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const ECRITS = '<g fill="currentColor" stroke="none" font-family="ui-monospace, monospace" font-size="12">';
const MIXTE = ' stroke-dasharray="12 4 2 4"';
const ACTIF = ' style="stroke: var(--serie-1)"';

function courant(api, i) {
  if (i >= 1000) return nb(api, i / 1000, 2) + " kA";
  return nb(api, i, i < 100 ? 1 : 0) + " A";
}

function duree(api, t) {
  if (!Number.isFinite(t)) return "pas de déclenchement";
  if (t < 1) return nb(api, t * 1000, 0) + " ms";
  if (t < 100) return nb(api, t, 1) + " s";
  return nb(api, t, 0) + " s";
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
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireFenetre(racine, api);
  construireBilan(racine, api);
  construireSelectivite(racine, api);
  construireGroupe(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #e-criteres-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"),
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
    ["#e-architecture-figure svg", 1.8],
    ["#e-boucle-figure svg", 1.8],
    ["#f-schema-principal svg", 3.0],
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
  const in2 = 160000 / (Math.sqrt(3) * 410);

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c1-courant-assigne",
      titre: "Courant assigné d'un transformateur",
      niveau: "fondamental",
      enonce:
        "<p>Quel est le courant assigné secondaire d'un transformateur de $160\\ \\mathrm{kVA}$ dont la tension secondaire à vide vaut $410\\ \\mathrm{V}$ ?</p>",
      valeur: in2,
      unite: "A",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Courant assigné $I_{2n}$",
      etapes: [
        { texte: "En triphasé équilibré, $S_n = \\sqrt3\\,U_{20}\\,I_{2n}$." },
        { texte: "$I_{2n} = 160\\,000/(\\sqrt3 \\times 410) = 160\\,000/710{,}1 = 225{,}3\\ \\mathrm{A}$." },
        { texte: "Contrôle : environ $1{,}4\\ \\mathrm{A}$ par kVA, soit $225\\ \\mathrm{A}$.", note: "C'est la borne haute du réglage $I_r$ de l'arrivée qui protège ce transformateur." },
      ],
      visuelCorrection: correctionEtapes(
        ["Sn = √3 × U20 × I2n", "I2n = 160 000 / (√3 × 410)", "= 160 000 / 710,1 = 225,3 A"],
        "Courant assigné du transformateur T2."
      ),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "c2-icu",
      titre: "Pouvoir de coupure et courant de court-circuit",
      niveau: "fondamental",
      enonce: "<p>À quel courant compare-t-on le pouvoir de coupure $I_{cu}$ d'un disjoncteur de départ ?</p>",
      options: [
        { texte: "Au courant de court-circuit maximal présumé à son point d'installation, dans la configuration de source la plus puissante.", juste: true },
        { texte: "Au courant de défaut minimal à l'extrémité du câble qu'il protège." },
        { texte: "Au courant d'emploi du départ multiplié par le facteur de réserve." },
        { texte: "Au seuil de son propre déclencheur magnétique." },
      ],
      etapes: [
        { texte: "Le pouvoir de coupure est la limite de destruction de l'appareil : le plus fort courant qu'il sait couper." },
        { texte: "Le pire cas pour lui est un court-circuit franc juste à ses bornes aval, avec toutes les sources couplables et la contribution des moteurs." },
        { texte: "Le courant minimal sert à autre chose : vérifier que le magnétique agit.", note: "Deux bornes, deux calculs : c'est la fenêtre de la section D." },
      ],
      visuelCorrection: correctionEtapes(
        ["Icu ≥ Icc max au point d'installation : tenue", "Id min en bout ≥ Ia = 1,2 Im : sensibilité", "deux calculs, deux configurations de source"],
        "Les deux bornes de la fenêtre de fonctionnement."
      ),
    })
  );

  const lconv = (0.8 * 230 * 10) / (0.0225 * 2 * 624);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-lmax",
      titre: "Longueur maximale par la méthode conventionnelle",
      niveau: "fondamental",
      enonce:
        "<p>Départ du compresseur : câble 4G10, PE de même section, $\\rho = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, magnétique $I_m = 520\\ \\mathrm{A}$, " +
        "$I_a = 1{,}2\\,I_m$. Longueur maximale protégée par la méthode conventionnelle, en mètres ?</p>",
      valeur: lconv,
      unite: "m",
      tolerance: 0.015,
      chiffres: 1,
      libelleChamp: "Longueur maximale $L_{max}$",
      etapes: [
        { texte: "$I_a = 1{,}2 \\times 520 = 624\\ \\mathrm{A}$ ; $m = S_{ph}/S_{PE} = 1$." },
        { texte: "$L_{max} = \\dfrac{0{,}8 \\times 230 \\times 10}{0{,}0225 \\times 2 \\times 624} = \\dfrac{1840}{28{,}08} = 65{,}5\\ \\mathrm{m}$." },
        { texte: "Le résultat ne dépend pas de la source : le facteur $0{,}8$ la remplace forfaitairement.", note: "La méthode des impédances donne $69{,}6\\ \\mathrm{m}$ avec $T_1$ et $73{,}5\\ \\mathrm{m}$ avec $T_2$." },
      ],
      visuelCorrection: correctionEtapes(
        ["Ia = 1,2 × 520 = 624 A", "Lmax = 0,8 × 230 × 10 / (0,0225 × 2 × 624)", "= 1840 / 28,08 = 65,5 m"],
        "Longueur maximale protégée, méthode conventionnelle."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   D. Fenêtre de fonctionnement d'une protection
   -------------------------------------------------------------------------- */

function construireFenetre(racine, api) {
  const conteneur = racine.querySelector("#d-fenetre-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 400",
    role: "img",
    "aria-label": "Départ du tableau général avec défaut déplaçable sur le câble, boucle de défaut et échelle des courants comparant le courant de défaut à la bande du magnétique",
  });
  svg.innerHTML =
    "<defs>" + marqueur("d-fe-fl") +
    '<pattern id="d-fe-hach" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="currentColor" stroke-width="2"/></pattern></defs>';
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const XA = 240;
  const XB = 680;
  const YP = 90;
  const YE = 150;
  const AX = { x0: 70, x1: 720, iMin: 50, iMax: 20000 };
  const lx = (i) => AX.x0 + ((Math.log10(Math.max(AX.iMin, Math.min(AX.iMax, i))) - Math.log10(AX.iMin)) / (Math.log10(AX.iMax) - Math.log10(AX.iMin))) * (AX.x1 - AX.x0);
  const etat = { s: 1, d: 0, L: 55, f: 1 };

  const valeurs = api.sim.valeurs("#d-fenetre-valeurs", [
    { id: "icc", libelle: "Icc max au tableau", unite: "kA", decimales: 2 },
    { id: "x", libelle: "Position du défaut", unite: "m", decimales: 1 },
    { id: "id", libelle: "Courant de défaut Id", unite: "A", decimales: 0 },
    { id: "ia", libelle: "Courant garanti Ia", unite: "A", decimales: 1 },
    { id: "lmax", libelle: "Lmax, méthode des impédances", unite: "m", decimales: 1 },
    { id: "lconv", libelle: "Lmax, méthode conventionnelle", unite: "m", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const source = SOURCES[etat.s];
    const depart = DEPARTS[etat.d];
    const ia = 1.2 * depart.Im;
    const x = Math.max(0.02, etat.f) * etat.L;
    const id = defautMin(source, depart, x);
    const icc = (source.eMax / cMod(source.zMax)) * 1000;
    const lmax = longueurMax(source, depart, ia);
    const lconv = (0.8 * 230 * depart.S) / (0.0225 * 2 * ia);
    const xf = XA + Math.max(0.02, etat.f) * (XB - XA);
    const protege = id >= ia;

    let d = TRAITS + ' stroke-width="2">';
    let t = ECRITS;
    /* source */
    if (source.groupe) {
      d += '<circle cx="60" cy="120" r="22"/>';
      t += texte(54, 125, "G");
    } else {
      d += '<circle cx="60" cy="108" r="15"/><circle cx="60" cy="130" r="15"/>';
    }
    t += texte(20, 40, "source : " + source.nom, ' font-size="11.5"');
    d += '<path d="M60 ' + (source.groupe ? 98 : 93) + "V" + YP + 'H150"/>';
    d += '<path d="M60 ' + (source.groupe ? 142 : 145) + "V" + YE + 'H150"' + MIXTE + "/>";
    /* jeu de barres et protection */
    d += '<path d="M150 60V176" stroke-width="5"/>';
    t += texte(116, 194, "TGBT, N-PE", ' font-size="10.5"');
    d += '<path d="M150 ' + YP + 'H178"/><rect x="178" y="' + (YP - 13) + '" width="44" height="26" rx="3"/><path d="M222 ' + YP + "H" + XA + '"/>';
    t += texte(180, YP - 20, depart.rep + "  Im " + depart.Im + " A", ' font-size="11"');
    /* câble : phase et PE */
    d += '<path d="M' + XA + " " + YP + "H" + XB + '" stroke-width="2.6"/>';
    d += '<path d="M150 ' + YE + "H" + XB + '"' + MIXTE + "/>";
    d += '<circle cx="' + (XB + 30) + '" cy="120" r="22"/><path d="M' + XB + " " + YP + "H" + (XB + 30) + "V98M" + XB + " " + YE + "H" + (XB + 30) + 'V142"/>';
    t += texte(XB + 23, 125, "M");
    t += texte(XA + 70, YP - 10, "phase, " + nb(api, depart.S, depart.S < 2 ? 1 : depart.S < 10 ? 1 : 0) + " mm², " + nb(api, etat.L, 0) + " m", ' font-size="11"');
    t += texte(XA + 10, YE + 18, "PE, trait mixte", ' font-size="11"');
    /* boucle de défaut */
    d += '<path d="M60 ' + YP + "H" + f1(xf) + "V" + YE + 'H60" stroke-width="4.2"' + ACTIF + ' stroke-opacity="0.55"/>';
    d += '<path d="M' + f1(xf - 8) + " " + (YP + 14) + "l12 12h-10l12 12" + '" stroke-width="2.4"/>';
    d += '<path d="M' + f1(Math.max(160, xf - 70)) + " " + (YP + 22) + "H" + f1(Math.max(196, xf - 30)) + '" stroke-width="1.6" marker-end="url(#d-fe-fl)"/>';
    d += '<path d="M' + f1(Math.max(196, xf - 30)) + " " + (YE - 14) + "H" + f1(Math.max(160, xf - 70)) + '" stroke-width="1.6" marker-end="url(#d-fe-fl)"/>';
    t += texte(Math.max(XA + 10, xf - 210), YP + 34, "Id = " + courant(api, id), ' font-size="12" font-weight="600"');
    /* échelle des courants */
    const yA = 300;
    d += '<path d="M' + AX.x0 + " " + yA + "H" + AX.x1 + '" stroke-width="1.4"/>';
    for (const g of [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
      d += '<path d="M' + f1(lx(g)) + " " + yA + "v6" + '" stroke-width="1.2"/>';
      t += texte(lx(g) - 14, yA + 20, g >= 1000 ? g / 1000 + " kA" : g + " A", ' font-size="10.5"');
    }
    const xb0 = lx(0.8 * depart.Im);
    const xb1 = lx(ia);
    d += '<rect x="' + f1(xb0) + '" y="' + (yA - 40) + '" width="' + f1(Math.max(2, xb1 - xb0)) + '" height="40" fill="url(#d-fe-hach)" stroke-width="1.2"/>';
    t += texte(xb0, yA - 48, "magnétique " + nb(api, 0.8 * depart.Im, 0) + " à " + nb(api, ia, 0) + " A", ' font-size="10.5"');
    const xi = lx(id);
    d += '<path d="M' + f1(xi) + " " + (yA - 2) + "l-7 -14h14z" + '" fill="currentColor"/>';
    const xc = lx(icc);
    d += '<path d="M' + f1(xc) + " " + (yA - 24) + "l7 8 -7 8 -7 -8z" + '" fill="currentColor"/>';
    t += texte(Math.min(xc - 30, 640), yA - 30, "Icc max " + courant(api, icc), ' font-size="10.5"');
    d += '<path d="M' + f1(lx(10000)) + " " + (yA - 70) + "V" + yA + '" stroke-width="1.6" stroke-dasharray="6 5"/>';
    t += texte(lx(10000) - 30, yA - 76, "Icu 10 kA", ' font-size="10.5"');
    /* verdicts */
    t += texte(20, 230, (protege ? "défaut éliminé par le magnétique" : "magnétique non garanti : différentiel ou section plus forte"), ' font-size="12" font-weight="600"');
    t += texte(20, 360, "Icu ≥ Icc max : " + (icc <= 10000 ? "conforme, marge " + nb(api, 10000 / icc, 2) : "non conforme"), ' font-size="11.5"');
    t += texte(20, 380, "Lmax impédances " + nb(api, lmax, 1) + " m ; conventionnelle " + nb(api, lconv, 1) + " m ; posé " + nb(api, etat.L, 0) + " m", ' font-size="11.5"');
    d += "</g>";
    t += "</g>";
    dynamique.innerHTML = d + t;
    if (valeurs) valeurs.maj({ icc: icc / 1000, x, id, ia, lmax, lconv });
  }

  let synchro = false;
  let dPrecedent = 0;
  const curseurs = api.sim.curseurs(
    "#d-fenetre-curseurs",
    [
      { id: "s", libelle: "Source", min: 0, max: 3, pas: 1, valeur: 1, format: (v) => SOURCES[Math.round(v)].nom },
      { id: "d", libelle: "Départ", min: 0, max: 3, pas: 1, valeur: 0, format: (v) => DEPARTS[Math.round(v)].nom },
      { id: "L", libelle: "Longueur du câble L", min: 5, max: 150, pas: 1, valeur: 55, unite: "m" },
    ],
    (lus, controle) => {
      if (synchro) return;
      etat.s = Math.round(lus.s);
      etat.d = Math.round(lus.d);
      etat.L = lus.L;
      if (etat.d !== dPrecedent && controle) {
        dPrecedent = etat.d;
        etat.L = DEPARTS[etat.d].L;
        synchro = true;
        controle.definir("L", etat.L);
        synchro = false;
      }
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: XA + 0.02 * (XB - XA), y: YP },
    a: { x: XB, y: YP },
    min: 0.02,
    max: 1,
    pas: 0.01,
    valeur: 1,
    libelle: "Position du défaut sur le câble, en fraction de la longueur",
    rappel: (mesure) => {
      etat.f = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Bilan et charge des sources
   -------------------------------------------------------------------------- */

function construireBilan(racine, api) {
  const conteneur = racine.querySelector("#e-bilan-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 300",
    role: "img",
    "aria-label": "Taux de charge des sources possibles, réserve comprise, et comparaison du courant d'emploi au réglage de l'arrivée",
  });
  svg.innerHTML =
    '<defs><pattern id="e-bi-hach" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="currentColor" stroke-width="2.2"/></pattern></defs>';
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const X0 = 220;
  const X1 = 720;
  const PMAX = 130;
  const px = (p) => X0 + (Math.min(p, PMAX) / PMAX) * (X1 - X0);
  const r = { pompe2: 1, convoyeur: 1, kuPompes: 0.85, ksBat: 0.7, reserve: 1.2 };

  const valeurs = api.sim.valeurs("#e-bilan-valeurs", [
    { id: "P", libelle: "Puissance active P", unite: "kW", decimales: 2 },
    { id: "Q", libelle: "Puissance réactive Q", unite: "kvar", decimales: 2 },
    { id: "S", libelle: "Puissance apparente S", unite: "kVA", decimales: 2 },
    { id: "cos", libelle: "Facteur de puissance", decimales: 3 },
    { id: "ib", libelle: "Courant d'emploi IB", unite: "A", decimales: 1 },
    { id: "ibr", libelle: "IB avec réserve", unite: "A", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const b = calculerBilan(r);
    let d = TRAITS + ' stroke-width="1.4">';
    let t = ECRITS;
    const lignes = [
      { nom: "T1 seul, 100 kVA", v: b.chT1, hach: false },
      { nom: "T2 seul, 160 kVA", v: b.chT2, hach: false },
      { nom: "T1 en parallèle", v: b.chP1, hach: true },
      { nom: "T2 en parallèle", v: b.chP2, hach: true },
    ];
    lignes.forEach((l, k) => {
      const y = 40 + k * 48;
      t += texte(20, y + 20, l.nom, ' font-size="12"');
      if (l.hach) d += '<rect x="' + X0 + '" y="' + y + '" width="' + f1(px(l.v) - X0) + '" height="28" fill="url(#e-bi-hach)" stroke-width="1.4"/>';
      else d += '<rect x="' + X0 + '" y="' + y + '" width="' + f1(px(l.v) - X0) + '" height="28" style="fill: var(--serie-1); stroke: var(--serie-1)" fill-opacity="0.75"/>';
      t += texte(px(l.v) + 6, y + 19, nb(api, l.v, 1) + " %" + (l.v > PMAX ? " (hors échelle)" : ""), ' font-size="11.5" font-weight="' + (l.v > 100 ? "700" : "400") + '"');
    });
    d += '<path d="M' + f1(px(100)) + ' 28V230" stroke-width="2"/>';
    d += '<path d="M' + f1(px(80)) + ' 28V230" stroke-width="1.4" stroke-dasharray="6 5"/>';
    t += texte(px(100) - 18, 22, "100 %", ' font-size="11"') + texte(px(80) - 14, 244, "80 %", ' font-size="11"');
    for (const g of [0, 50, 100]) {
      d += '<path d="M' + f1(px(g)) + ' 230v6"/>';
    }
    t += texte(X0 - 4, 250, "0 %", ' font-size="11"');
    const ibr = b.IB * r.reserve;
    t += texte(20, 278, "IB = " + nb(api, b.IB, 1) + " A, " + nb(api, ibr, 1) + " A avec réserve ; arrivée : Ir ≤ 140,8 A avec T1, ≤ 225,3 A avec T2", ' font-size="11.5"');
    d += "</g>";
    t += "</g>";
    dynamique.innerHTML = d + t;
    if (valeurs) valeurs.maj({ P: b.P, Q: b.Q, S: b.S, cos: b.cos, ib: b.IB, ibr });
  }

  const curseurs = api.sim.curseurs(
    "#e-bilan-curseurs",
    [
      { id: "pompe2", libelle: "Seconde pompe, 30 kW", min: 0, max: 1, pas: 1, valeur: 1, format: (v) => (v >= 0.5 ? "installée" : "absente") },
      { id: "convoyeur", libelle: "Convoyeur, 2,2 kW", min: 0, max: 1, pas: 1, valeur: 1, format: (v) => (v >= 0.5 ? "installé" : "absent") },
      { id: "kuPompes", libelle: "Utilisation des pompes ku", min: 0.5, max: 1, pas: 0.05, valeur: 0.85, chiffres: 2 },
      { id: "ksBat", libelle: "Simultanéité du groupe bâtiment ks", min: 0.4, max: 1, pas: 0.05, valeur: 0.7, chiffres: 2 },
      { id: "reserve", libelle: "Coefficient de réserve kr", min: 1, max: 1.5, pas: 0.05, valeur: 1.2, chiffres: 2 },
    ],
    (lus) => {
      r.pompe2 = lus.pompe2 >= 0.5;
      r.convoyeur = lus.convoyeur >= 0.5;
      r.kuPompes = lus.kuPompes;
      r.ksBat = lus.ksBat;
      r.reserve = lus.reserve;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Courbes temps-courant de l'arrivée et du départ de la pompe 2
   -------------------------------------------------------------------------- */

function construireSelectivite(racine, api) {
  const conteneur = racine.querySelector("#e-selectivite-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 400",
    role: "img",
    "aria-label": "Courbes temps-courant de l'arrivée Q1 et du départ Q8 de la pompe 2 en coordonnées logarithmiques, avec courant de défaut déplaçable",
  });
  const r = { x: 90, y: 20, l: 630, h: 300, iMin: 20, iMax: 20000, tMin: 0.005, tMax: 10000 };
  const li0 = Math.log10(r.iMin);
  const li1 = Math.log10(r.iMax);
  const lt0 = Math.log10(r.tMin);
  const lt1 = Math.log10(r.tMax);
  const lx = (i) => r.x + ((Math.log10(i) - li0) / (li1 - li0)) * r.l;
  const ly = (t) => r.y + r.h - ((Math.log10(Math.min(r.tMax, Math.max(r.tMin, t))) - lt0) / (lt1 - lt0)) * r.h;

  /* grille fixe */
  let fines = "";
  let fortes = "";
  let ecrits = "";
  for (let dec = 1; dec <= 4; dec += 1) {
    for (let m = 1; m <= 9; m += 1) {
      const i = m * Math.pow(10, dec);
      if (i < r.iMin * 0.999 || i > r.iMax * 1.001) continue;
      const x = f1(lx(i));
      if (m === 1) {
        fortes += "M" + x + " " + r.y + "V" + (r.y + r.h);
        ecrits += texte(Number(x) - 14, r.y + r.h + 18, i >= 1000 ? i / 1000 + " kA" : i + " A", ' font-size="11"');
      } else fines += "M" + x + " " + r.y + "V" + (r.y + r.h);
    }
  }
  for (let dec = -3; dec <= 4; dec += 1) {
    for (let m = 1; m <= 9; m += 1) {
      const tt = m * Math.pow(10, dec);
      if (tt < r.tMin * 0.999 || tt > r.tMax * 1.001) continue;
      const y = f1(ly(tt));
      if (m === 1) {
        fortes += "M" + r.x + " " + y + "H" + (r.x + r.l);
        const lib = tt < 1 ? Math.round(tt * 1000) + " ms" : tt >= 10000 ? "10 000 s" : tt + " s";
        ecrits += texte(r.x - 8, Number(y) + 4, lib, ' font-size="11" text-anchor="end"');
      } else fines += "M" + r.x + " " + y + "H" + (r.x + r.l);
    }
  }
  svg.innerHTML =
    '<defs><clipPath id="e-se-clip"><rect x="' + r.x + '" y="' + r.y + '" width="' + r.l + '" height="' + r.h + '"/></clipPath></defs>' +
    TRAITS + ' stroke-width="0.6" stroke-opacity="0.22"><path d="' + fines + '"/></g>' +
    TRAITS + ' stroke-width="0.9" stroke-opacity="0.45"><path d="' + fortes + '"/></g>' +
    TRAITS + ' stroke-width="1.4"><rect x="' + r.x + '" y="' + r.y + '" width="' + r.l + '" height="' + r.h + '"/></g>' +
    ECRITS + ecrits + texte(r.x + r.l - 150, r.y + r.h + 36, "courant efficace I", ' font-size="11"') + texte(r.x - 80, r.y + 10, "temps", ' font-size="11"') + "</g>";
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const Q8 = thermomagnetique({ ir: 56, imBas: 504, imHaut: 756 });
  const reglage = { ir: 225, isd: 4, tsd: 0.1, ii: 3000, v: (Math.log10(2000) - li0) / (li1 - li0) };

  function cheminsBande(appareil) {
    const courants = echantillons(r.iMin, r.iMax, 520, appareil.seuils);
    const pts = courants.map((i) => ({ i, ...appareil.bande(i) }));
    let remplissage = "";
    let run = [];
    const fermer = () => {
      if (run.length > 1) {
        const haut = run.map((p) => f1(lx(p.i)) + " " + f1(ly(Number.isFinite(p.tMax) ? p.tMax : r.tMax)));
        const bas = run.map((p) => f1(lx(p.i)) + " " + f1(ly(p.tMin))).reverse();
        remplissage += "M" + haut.join("L") + "L" + bas.join("L") + "Z";
      }
      run = [];
    };
    for (const p of pts) {
      if (Number.isFinite(p.tMin) && p.tMin <= r.tMax) run.push(p);
      else fermer();
    }
    fermer();
    const ligne = (cle) => {
      let dd = "";
      let ouvert = false;
      for (const p of pts) {
        const tt = p[cle];
        if (Number.isFinite(tt) && tt <= r.tMax) {
          dd += (ouvert ? "L" : "M") + f1(lx(p.i)) + " " + f1(ly(tt));
          ouvert = true;
        } else ouvert = false;
      }
      return dd;
    };
    return { remplissage, bas: ligne("tMin"), haut: ligne("tMax") };
  }

  function bandeSvg(appareil, tirets) {
    const c = cheminsBande(appareil);
    const pointilles = tirets ? ' stroke-dasharray="7 5"' : "";
    return (
      '<g clip-path="url(#e-se-clip)"><g opacity="0.16"><path d="' + c.remplissage + '" fill="currentColor" stroke="none"/></g>' +
      TRAITS + ' stroke-width="1.1"' + pointilles + '><path d="' + c.bas + '"/></g>' +
      TRAITS + ' stroke-width="2.4"' + pointilles + '><path d="' + c.haut + '"/></g></g>'
    );
  }

  const valeurs = api.sim.valeurs("#e-selectivite-valeurs", [
    { id: "i", libelle: "Courant de défaut", unite: "A", decimales: 0 },
    { id: "t8", libelle: "-Q8 coupe au plus tard", format: (v) => duree(api, v) },
    { id: "t1", libelle: "-Q1 attend au moins", format: (v) => duree(api, v) },
    { id: "bande", libelle: "Bande basse de Isd", unite: "A", decimales: 0 },
    { id: "lim", libelle: "Sélectivité assurée jusqu'à", unite: "kA", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const isd = reglage.isd * reglage.ir;
    const Q1 = electronique({ ir: reglage.ir, isd, tsd: reglage.tsd, ii: reglage.ii });
    const i = Math.pow(10, li0 + reglage.v * (li1 - li0));
    const b8 = Q8.bande(i);
    const b1 = Q1.bande(i);
    const limC = limiteCourbes(Q8, Q1, 30, 30000);
    let limite = limC === null ? 30000 : limC;
    let parEnergie = false;
    if (limC !== null && limC >= 0.9 * reglage.ii * 0.999) {
      limite = limiteEnergetique(LIM_Q8, reglage.ii);
      parEnergie = true;
    }
    let verdictI;
    if (b8.tMax < b1.tMin) verdictI = "sélectif par les courbes";
    else if (i >= 0.9 * reglage.ii && i < limite) verdictI = "sélectif par l'énergie (modèle)";
    else verdictI = "non sélectif : -Q1 peut déclencher";

    let d = bandeSvg(Q1, false) + bandeSvg(Q8, true);
    d += TRAITS + ' stroke-width="1.3" stroke-dasharray="2 4">';
    d += '<path d="M' + f1(lx(ICC_MAX)) + " " + r.y + "V" + (r.y + r.h) + '"/>';
    d += '<path d="M' + f1(lx(ICC_GROUPE)) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
    d += TRAITS + ' stroke-width="1.6"><path d="M' + f1(lx(i)) + " " + r.y + "V" + (r.y + r.h) + '"/></g>';
    let t = ECRITS.replace('font-size="12"', 'font-size="11"');
    t += texte(lx(ICC_MAX) - 78, r.y + 14, "Icc max 5,80 kA");
    t += texte(lx(ICC_GROUPE) + 4, r.y + 14, "barres sur groupe");
    t += texte(lx(70) , ly(3000), "-Q8, tirets");
    t += texte(lx(260), ly(600), "-Q1, trait plein");
    t += texte(r.x + 8, r.y + r.h - 10, verdictI, ' font-weight="600"');
    const alertes = [];
    if (reglage.ir < 150.7) alertes.push("Ir sous IB avec réserve, 150,7 A");
    if (reglage.ir > 225.3) alertes.push("Ir au-dessus de I2n de T2, 225,3 A");
    if (0.9 * isd <= 756) alertes.push("bande de Isd sous le magnétique de -Q8");
    alertes.forEach((a, k) => {
      t += texte(r.x + 8, r.y + 30 + k * 16, "attention : " + a, ' font-weight="600"');
    });
    t += texte(r.x, r.y + r.h + 56, "sélectivité " + (limite >= ICC_MAX ? "totale jusqu'à Icc max" : "partielle, limite " + courant(api, limite)) + (parEnergie ? ", au-delà de 0,9 Ii par l'énergie" : ""));
    t += "</g>";
    dynamique.innerHTML = d + t;
    if (valeurs) valeurs.maj({ i, t8: b8.tMax, t1: b1.tMin, bande: 0.9 * isd, lim: Math.min(limite, 30000) / 1000 });
  }

  const curseurs = api.sim.curseurs(
    "#e-selectivite-curseurs",
    [
      { id: "ir", libelle: "Long retard Ir de -Q1", min: 125, max: 250, pas: 5, valeur: 225, unite: "A" },
      { id: "isd", libelle: "Court retard Isd, en multiple de Ir", min: 2, max: 10, pas: 0.5, valeur: 4, chiffres: 1 },
      { id: "tsd", libelle: "Temporisation tsd", min: 0.05, max: 0.4, pas: 0.05, valeur: 0.1, unite: "s", chiffres: 2 },
      { id: "ii", libelle: "Instantané Ii", min: 1500, max: 3750, pas: 250, valeur: 3000, unite: "A" },
    ],
    (lus) => {
      reglage.ir = lus.ir;
      reglage.isd = lus.isd;
      reglage.tsd = lus.tsd;
      reglage.ii = lus.ii;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: r.x, y: r.y + r.h },
    a: { x: r.x + r.l, y: r.y + r.h },
    min: 0,
    max: 1,
    pas: 0.005,
    valeur: reglage.v,
    libelle: "Courant de défaut sur l'échelle logarithmique",
    rappel: (mesure) => {
      reglage.v = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Séquence de passage sur groupe électrogène
   -------------------------------------------------------------------------- */

const PALIERS = [
  { nom: "automate et auxiliaires", p: 3.72 },
  { nom: "éclairage et prises", p: 10.5 },
  { nom: "compresseur, 2,0 In", p: 17.66 },
  { nom: "pompe 1 à 40 Hz", p: 17.0 },
  { nom: "convoyeur", p: 2.08 },
  { nom: "pompe 2 à 40 Hz", p: 17.0, verrouillable: true },
];

function construireGroupe(racine, api) {
  const conteneur = racine.querySelector("#e-groupe-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 330",
    role: "img",
    "aria-label": "Puissance reprise par le groupe électrogène en fonction du temps après une perte du réseau, et état de l'inverseur et des départs à l'instant courant",
  });
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const G = { x: 60, y: 30, l: 380, h: 240, tMax: 180, pMax: 90 };
  const gx = (t) => G.x + (Math.min(t, G.tMax) / G.tMax) * G.l;
  const gy = (p) => G.y + G.h - (Math.min(p, G.pMax) / G.pMax) * G.h;
  const etat = { t: 0, verrou: true, dt: 20 };
  const T_PRET = 10;
  const T_PREMIER = 12;

  const valeurs = api.sim.valeurs("#e-groupe-valeurs", [
    { id: "t", libelle: "Temps depuis la perte du réseau", unite: "s", decimales: 1 },
    { id: "p", libelle: "Puissance reprise", unite: "kW", decimales: 2 },
    { id: "ch", libelle: "Charge du groupe", unite: "%", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function instants() {
    return PALIERS.map((pal, k) => T_PREMIER + k * etat.dt);
  }

  function puissanceA(t) {
    const ins = instants();
    let p = 0;
    PALIERS.forEach((pal, k) => {
      if (pal.verrouillable && etat.verrou) return;
      if (t >= ins[k]) p += pal.p;
    });
    return p;
  }

  function rendre() {
    const ins = instants();
    let d = TRAITS + ' stroke-width="1.4">';
    let t = ECRITS.replace('font-size="12"', 'font-size="11"');
    d += '<path d="M' + G.x + " " + G.y + "V" + (G.y + G.h) + "H" + (G.x + G.l) + '"/>';
    for (let p = 0; p <= 80; p += 20) {
      d += '<path d="M' + (G.x - 5) + " " + f1(gy(p)) + "H" + G.x + '"/>';
      t += texte(G.x - 30, gy(p) + 4, String(p));
    }
    for (let s = 0; s <= G.tMax; s += 30) {
      d += '<path d="M' + f1(gx(s)) + " " + (G.y + G.h) + "v5" + '"/>';
      t += texte(gx(s) - 8, G.y + G.h + 18, String(s));
    }
    t += texte(G.x - 40, G.y - 12, "P groupe, kW") + texte(G.x + G.l - 50, G.y + G.h + 34, "temps, s");
    d += '<path d="M' + G.x + " " + f1(gy(80)) + "H" + (G.x + G.l) + '" stroke-width="1.8"/>';
    d += '<path d="M' + G.x + " " + f1(gy(64)) + "H" + (G.x + G.l) + '" stroke-width="1.4" stroke-dasharray="7 5"/>';
    t += texte(G.x + G.l - 92, gy(80) - 6, "80 kW, groupe") + texte(G.x + G.l - 118, gy(64) - 6, "64 kW, seuil 80 %");
    /* courbe en escalier jusqu'à l'instant courant */
    let chemin = "M" + G.x + " " + f1(gy(0));
    let pc = 0;
    const evenements = ins.map((x, k) => ({ x, k })).filter((e) => !(PALIERS[e.k].verrouillable && etat.verrou));
    for (const e of evenements) {
      if (e.x > etat.t) break;
      chemin += "H" + f1(gx(e.x));
      pc += PALIERS[e.k].p;
      chemin += "V" + f1(gy(pc));
    }
    chemin += "H" + f1(gx(etat.t));
    d += "</g>" + TRAITS + ' stroke-width="3.2"' + ACTIF + '><path d="' + chemin + '"/></g>';
    d += TRAITS + ' stroke-width="1"><path d="M' + f1(gx(etat.t)) + " " + G.y + "V" + (G.y + G.h) + '"/></g>';
    /* état à droite */
    const q0 = etat.t < T_PRET ? (etat.t < 2 ? "réseau perdu, confirmation" : "ouvert, groupe en démarrage") : "sur groupe";
    t += texte(458, 44, "-Q0 : " + q0, ' font-weight="600"');
    PALIERS.forEach((pal, k) => {
      let st;
      if (pal.verrouillable && etat.verrou) st = "verrouillé";
      else if (etat.t >= ins[k]) st = "alimenté";
      else st = "attente, " + ins[k] + " s";
      t += texte(458, 76 + k * 26, pal.nom + " : " + st, st === "alimenté" ? ' font-weight="600"' : "");
    });
    const p = puissanceA(etat.t);
    if (p > 64) t += texte(458, 250, "seuil de 64 kW dépassé", ' font-weight="700"');
    t += texte(458, 272, "paliers espacés de " + etat.dt + " s");
    t += "</g>";
    dynamique.innerHTML = d + t;
    if (valeurs) valeurs.maj({ t: etat.t, p, ch: (100 * p) / 80 });
  }

  const curseurs = api.sim.curseurs(
    "#e-groupe-curseurs",
    [
      { id: "verrou", libelle: "Verrouillage de la pompe 2 par l'automate", min: 0, max: 1, pas: 1, valeur: 1, format: (v) => (v >= 0.5 ? "actif" : "absent") },
      { id: "dt", libelle: "Intervalle entre paliers", min: 10, max: 30, pas: 5, valeur: 20, unite: "s" },
    ],
    (lus) => {
      etat.verrou = lus.verrou >= 0.5;
      etat.dt = lus.dt;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-groupe-lecteur", {
    de: 0,
    a: G.tMax,
    duree: 30,
    boucle: false,
    auto: false,
    libelle: "Temps depuis la perte du réseau",
    rappel: (valeur) => {
      etat.t = valeur;
      rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

const DESSIN_ARRIVEE =
  TRAITS + ' stroke-width="2"><circle cx="80" cy="40" r="14"/><circle cx="80" cy="60" r="14"/><path d="M80 74V96"/>' +
  '<rect x="66" y="96" width="28" height="34" rx="3"/><path d="M80 130V150"/><path d="M40 150H600" stroke-width="5"/>' +
  '<path d="M170 150V172"/><rect x="156" y="172" width="28" height="30" rx="3"/><path d="M170 202V230"/>' +
  '<path d="M290 150V172"/><rect x="276" y="172" width="28" height="30" rx="3"/><path d="M290 202V230"/>' +
  '<path d="M410 150V172"/><rect x="396" y="172" width="28" height="30" rx="3"/><path d="M410 202V230"/>' +
  '<path d="M530 150V172"/><rect x="516" y="172" width="28" height="30" rx="3"/><path d="M530 202V230"/></g>' +
  ECRITS.replace('font-size="12"', 'font-size="11"') +
  texte(104, 54, "T2 160 kVA, 5,80 kA au tableau") + texte(104, 110, "-Q1 160 A, Ir 144 A") + texte(104, 124, "Ii 2400 A, Icu 10 kA") +
  texte(140, 248, "-Q2 63 A") + texte(140, 262, "pompe 1") + texte(260, 248, "-Q8 63 A") + texte(260, 262, "pompe 2") +
  texte(380, 248, "-Q4 40 A") + texte(380, 262, "compresseur") + texte(500, 248, "-Q7 6,3 A") + texte(500, 262, "convoyeur") + "</g>";

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  const S1 = Math.hypot(80.21, 33.69);
  const I1 = (S1 * 1000) / (Math.sqrt(3) * 400);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-bilan",
      titre: "Courant d'emploi de l'arrivée après l'extension",
      niveau: "fondamental",
      enonce:
        "<p>Le bilan de Boucherot du tableau général étendu donne $P = 80{,}21\\ \\mathrm{kW}$ et $Q = 33{,}69\\ \\mathrm{kvar}$. Quel est le courant d'emploi de l'arrivée " +
        "sous $400\\ \\mathrm{V}$, en ampères ?</p>",
      valeur: I1,
      unite: "A",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Courant d'emploi $I_B$",
      etapes: [
        { texte: "$S = \\sqrt{80{,}21^2 + 33{,}69^2} = \\sqrt{6433{,}6 + 1135{,}0} = 87{,}00\\ \\mathrm{kVA}$." },
        { texte: "$I_B = S/(\\sqrt3\\,U) = 87\\,000/(\\sqrt3 \\times 400) = 125{,}6\\ \\mathrm{A}$." },
        { texte: "Contrôle : $87{,}0 \\times 1{,}44 = 125{,}3\\ \\mathrm{A}$.", note: "Avec la réserve de 20 % : $150{,}7\\ \\mathrm{A}$, ce qui exclut $T_1$, dont le courant assigné vaut $140{,}8\\ \\mathrm{A}$." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const dessin =
          "<defs>" + marqueur("k1-fl") + "</defs>" +
          TRAITS + ' stroke-width="2"><path d="M60 200H560" marker-end="url(#k1-fl)"/><path d="M560 200V90" marker-end="url(#k1-fl)"/>' +
          '<path d="M60 200L560 90" stroke-dasharray="7 4" marker-end="url(#k1-fl)"/></g>' +
          ECRITS + texte(250, 224, "P = 80,21 kW") + texte(572, 150, "Q = 33,69 kvar") + texte(200, 124, "S = 87,00 kVA, IB = 125,6 A") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 720 240", dessin, "Triangle des puissances du tableau étendu ; trait en tirets : puissance apparente.");
      },
    })
  );

  const ik2 = 236.7 / Math.hypot(15.498, 39.758);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-icc",
      titre: "Courant de court-circuit maximal au jeu de barres",
      niveau: "fondamental",
      enonce:
        "<p>Réseau $\\underline{Z}_Q = 0{,}067 + j0{,}669\\ \\mathrm{m\\Omega}$, transformateur $T_2$ : $15{,}43 + j39{,}09\\ \\mathrm{m\\Omega}$ par phase, ramenés à $410\\ \\mathrm{V}$ ; " +
        "tableau aux bornes du transformateur. Courant de court-circuit triphasé maximal au jeu de barres, en kA, avec $E = 236{,}7\\ \\mathrm{V}$ ?</p>",
      valeur: ik2,
      unite: "kA",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Courant $I_{k3}$",
      etapes: [
        { texte: "Somme complexe : $\\underline{Z}_s = 15{,}50 + j39{,}76\\ \\mathrm{m\\Omega}$." },
        { texte: "Module : $|\\underline{Z}_s| = \\sqrt{240{,}2 + 1580{,}7} = 42{,}67\\ \\mathrm{m\\Omega}$." },
        { texte: "$I_{k3} = 236{,}7/0{,}042\\,67 = 5547\\ \\mathrm{A} = 5{,}55\\ \\mathrm{kA}$.", note: "Majorant : $I_{2n}/u_{cc} = 225{,}3/0{,}04 = 5633\\ \\mathrm{A}$ ; le réseau retire $1{,}5\\ \\%$." },
      ],
      visuelCorrection: correctionEtapes(
        ["Zs = (0,067 + 15,43) + j(0,669 + 39,09) = 15,50 + j39,76 mΩ", "|Zs| = 42,67 mΩ", "Ik3 = 236,7 V / 42,67 mΩ = 5547 A", "contrôle : ≤ I2n / ucc = 5633 A"],
        "Méthode des impédances au jeu de barres."
      ),
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "k3-arrivee",
      titre: "Appareil à remplacer pour la sélectivité",
      niveau: "intermédiaire",
      consigne: "Cliquez sur l'appareil dont le remplacement est imposé par la sélectivité.",
      enonce:
        "<p>On remplace $T_1$ par $T_2$ sans toucher au tableau, dont l'état est annoté ci-dessous. Le courant maximal au jeu de barres passe à $5{,}80\\ \\mathrm{kA}$ " +
        "avec le compresseur. Les départs <code>-Q2</code> et <code>-Q8</code> ont un magnétique de $630\\ \\mathrm{A}$ et sont limiteurs.</p>",
      viewBox: "0 0 640 280",
      dessin: DESSIN_ARRIVEE,
      zones: [
        { x: 60, y: 92, largeur: 40, hauteur: 42, etiquette: "-Q1", juste: true },
        { x: 150, y: 168, largeur: 40, hauteur: 38, etiquette: "-Q2" },
        { x: 270, y: 168, largeur: 40, hauteur: 38, etiquette: "-Q8" },
        { x: 390, y: 168, largeur: 40, hauteur: 38, etiquette: "-Q4" },
        { x: 510, y: 168, largeur: 40, hauteur: 38, etiquette: "-Q7" },
      ],
      etapes: [
        { texte: "Les départs ont $10\\ \\mathrm{kA}$ de pouvoir de coupure : $10 \\geq 5{,}80\\ \\mathrm{kA}$, ils tiennent." },
        { texte: "L'arrivée a $I_i = 2400\\ \\mathrm{A}$ : au-delà de $2{,}16\\ \\mathrm{kA}$, la sélectivité avec <code>-Q2</code> et <code>-Q8</code> repose sur l'énergie, et le modèle la perd à $3{,}58\\ \\mathrm{kA}$." },
        { texte: "Il faudrait $I_i = 3000\\ \\mathrm{A}$, hors de portée d'un appareil de $160\\ \\mathrm{A}$ plafonné par hypothèse à $15\\,I_n$ : <code>-Q1</code> est remplacé par un $250\\ \\mathrm{A}$.", note: "Le remplacement permet aussi de régler $I_r = 225\\ \\mathrm{A}$ et d'utiliser toute la puissance de $T_2$." },
      ],
      visuelCorrection: correctionEtapes(
        ["Ii = 2400 A : sélectivité énergétique jusqu'à 3,58 kA < 5,80 kA", "Ii = 3000 A : Ii² × 3,47 ms = 31,3 kA²s", "énergie traversante de -Q8 à 5,80 kA : 27,6 kA²s < 31,3", "limite portée à 6,59 kA : -Q1 de 250 A"],
        "Pourquoi l'arrivée doit changer avec la source."
      ),
    })
  );

  const R4 = (0.0225 * 70) / 2.5;
  const du4 = (100 * Math.sqrt(3) * 32.9 * (R4 * 0.4 + 0.0056 * Math.sqrt(1 - 0.16))) / 400;
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-demarrage",
      titre: "Chute de tension au démarrage du convoyeur",
      niveau: "intermédiaire",
      enonce:
        "<p>Le moteur du convoyeur démarre en direct sous $I_d = 7 \\times 4{,}7 = 32{,}9\\ \\mathrm{A}$, $\\cos\\varphi_d = 0{,}4$. Câble 4G2,5 de $70\\ \\mathrm{m}$, " +
        "$\\rho = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, $\\lambda = 0{,}08\\ \\mathrm{m\\Omega/m}$. Chute de tension dans le câble pendant le démarrage, en pourcentage de $400\\ \\mathrm{V}$ ?</p>",
      valeur: du4,
      unite: "%",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Chute de tension $\\Delta U$",
      etapes: [
        { texte: "$R = 0{,}0225 \\times 70/2{,}5 = 0{,}630\\ \\Omega$ ; $X = 0{,}08 \\times 70 = 5{,}6\\ \\mathrm{m\\Omega}$ ; $\\sin\\varphi_d = 0{,}917$." },
        { texte: "$\\Delta U = \\sqrt3 \\times 32{,}9 \\times (0{,}630 \\times 0{,}4 + 0{,}0056 \\times 0{,}917) = 56{,}98 \\times 0{,}2571 = 14{,}65\\ \\mathrm{V}$." },
        { texte: "$14{,}65/400 = 3{,}66\\ \\%$.", note: "En $1{,}5\\ \\mathrm{mm^2}$, on trouverait $6{,}06\\ \\%$ : acceptable aussi, ce n'est pas le critère dimensionnant." },
      ],
      visuelCorrection: correctionEtapes(
        ["R = 0,630 Ω ; X = 5,6 mΩ", "ΔU = √3 × 32,9 × (0,630 × 0,4 + 0,0056 × 0,917)", "= 14,65 V, soit 3,66 %", "en service : 4,13 V, soit 1,03 %"],
        "Chute de tension du départ du convoyeur."
      ),
    })
  );

  const sT2 = SOURCES[1];
  const lmax5 = longueurMax(sT2, DEPARTS[0], 624);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-lmax",
      titre: "Longueur maximale du compresseur avec la nouvelle source",
      niveau: "avancé",
      enonce:
        "<p>Avec $T_2$, l'impédance de source vaut $15{,}50 + j39{,}76\\ \\mathrm{m\\Omega}$. Câble 4G10 du compresseur, PE de même section, conducteurs chauds " +
        "$\\rho = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, $\\lambda = 0{,}08\\ \\mathrm{m\\Omega/m}$, $E_{min} = 218{,}5\\ \\mathrm{V}$, $I_a = 624\\ \\mathrm{A}$. " +
        "Longueur maximale protégée par la méthode des impédances, en mètres ?</p>",
      valeur: lmax5,
      unite: "m",
      tolerance: 0.015,
      chiffres: 1,
      libelleChamp: "Longueur maximale $L_{max}$",
      etapes: [
        { texte: "Impédance de boucle admise : $E_{min}/I_a = 218{,}5/624 = 350{,}2\\ \\mathrm{m\\Omega}$." },
        { texte: "Par mètre de câble, aller et retour : $2 \\times 0{,}0225/10 = 4{,}5\\ \\mathrm{m\\Omega}$ et $2 \\times 0{,}08 = 0{,}16\\ \\mathrm{m\\Omega}$." },
        { texte: "$(15{,}50 + 4{,}5L)^2 + (39{,}76 + 0{,}16L)^2 = 350{,}2^2$, soit $20{,}28\\,L^2 + 152{,}2\\,L - 120\\,791 = 0$." },
        { texte: "$L_{max} = \\dfrac{-152{,}2 + \\sqrt{152{,}2^2 + 4 \\times 20{,}28 \\times 120\\,791}}{2 \\times 20{,}28} = 73{,}5\\ \\mathrm{m}$.", note: "Avec $T_1$ : $69{,}6\\ \\mathrm{m}$ ; méthode conventionnelle : $65{,}5\\ \\mathrm{m}$ dans les deux cas. Sur groupe, $L_{max} = 38{,}2\\ \\mathrm{m}$ seulement, pour $55\\ \\mathrm{m}$ posés : d'où le différentiel." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const tr = moteurApi.sim.traceur(conteneur, {
          titre: "Courant de défaut minimal en fonction de la longueur",
          genre: "Correction visuelle",
          xTitre: "longueur",
          xUnite: "m",
          yTitre: "courant de défaut",
          yUnite: "A",
          xMin: 10,
          xMax: 120,
          yMin: 0,
          yMax: 2500,
          ratio: 0.45,
          series: [
            { id: "t2", nom: "Id avec T2", fonction: (L) => defautMin(SOURCES[1], DEPARTS[0], L) },
            { id: "t1", nom: "Id avec T1", fonction: (L) => defautMin(SOURCES[0], DEPARTS[0], L) },
            { id: "ia", nom: "Ia = 624 A", fonction: () => 624 },
          ],
          note: "Les courbes coupent le seuil de 624 A à 73,5 m avec T2 et 69,6 m avec T1 ; au-delà, le magnétique n'est plus garanti.",
        });
        if (tr) ressources.push(tr);
      },
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "k6-groupe",
      titre: "Diagnostic : surcharge du groupe en fin de reprise",
      niveau: "diagnostic",
      enonce:
        "<p>Lors du premier essai de coupure réseau après l'extension, la reprise se déroule normalement jusqu'à la pompe 1. Vingt secondes plus tard, la pompe 2 démarre à son " +
        "tour ; la fréquence du groupe chute, puis le groupe déclenche en surcharge et le site est privé d'énergie. L'automate dispose d'une entrée \"absence de tension réseau\". " +
        "Quelles causes et quelles actions retenir ?</p>",
      options: [
        { texte: "Le verrouillage de la pompe 2 est absent ou repose sur l'absence de tension réseau au lieu de la position de l'inverseur ; le câbler sur un contact auxiliaire de -Q0.", juste: true },
        { texte: "La charge finale, 67,96 kW, dépasse le seuil de 64 kW : la pompe 2 doit être interdite sur groupe, ou les pompes alternées.", juste: true },
        { texte: "Le transformateur T2 est trop puissant : il faut revenir à T1." },
        { texte: "Le réglage Ii de l'arrivée est trop haut et provoque la surcharge du groupe." },
        { texte: "Refaire l'essai complet après correction, en vérifiant aussi le redémarrage de la pompe 2 au retour du réseau.", juste: true },
      ],
      etapes: [
        { texte: "Cumul sans verrouillage : $50{,}96 + 17{,}0 = 67{,}96\\ \\mathrm{kW}$, soit $85\\ \\%$ du groupe : le seuil de conception est franchi." },
        { texte: "Une absence de tension réseau ne dit pas quelle source alimente le tableau ; seule la position de l'inverseur le dit." },
        { texte: "La source normale et l'arrivée n'interviennent pas sur groupe : $T_2$ est déconnecté et $I_i$ ne crée aucune charge.", note: "Un verrouillage se vérifie par un essai, pas par une relecture du programme." },
      ],
      visuelCorrection: correctionEtapes(
        ["reprise : 3,72 + 10,5 + 17,66 + 17,0 + 2,08 = 50,96 kW", "+ pompe 2 : 67,96 kW = 85 % > 80 %", "verrou sur contact de -Q0, pas sur absence de tension", "essai complet : coupure, reprise, retour du réseau"],
        "Diagnostic de la surcharge du groupe."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-concept",
      titre: "Renforcer la source : gain et prix",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi le remplacement d'un transformateur par un modèle plus puissant améliore la protection des personnes mais peut dégrader la " +
        "sécurité des appareils et la sélectivité. Que faut-il recalculer ?</p>",
      motsCles: [["minimal", "min", "personnes", "defaut", "lmax"], ["maximal", "max", "pouvoir", "icu", "coupure"], ["selectivite", "instantane", "reglage", "ii"]],
      minimum: 2,
      exemple: "Trois phrases : une pour le courant minimal, une pour le courant maximal, une pour les réglages.",
      etapes: [
        { texte: "Une source moins impédante augmente tous les courants de défaut : le courant minimal en bout de câble monte, le magnétique agit plus sûrement, la longueur maximale protégée s'allonge." },
        { texte: "Le courant maximal monte aussi, davantage en valeur relative : un pouvoir de coupure suffisant hier peut ne plus l'être, ici $6\\ \\mathrm{kA}$ face à $5{,}80\\ \\mathrm{kA}$." },
        { texte: "Les courants de défaut sur les départs se rapprochent des seuils instantanés de l'arrivée : la sélectivité doit être revérifiée, et les réglages ajustés.", note: "À recalculer : $I_{cc,max}$ et crête, pouvoirs de coupure, réglages et sélectivité de l'arrivée, puis $I_{d,min}$ et $L_{max}$ de chaque départ." },
      ],
      visuelCorrection: correctionEtapes(
        ["source plus forte : Zs plus petite", "Icc max : 3,44 → 5,55 kA (+61 %) : Icu, crête, sélectivité", "Id min en bout du compresseur : 765 → 817 A (+7 %)", "les deux bornes de la fenêtre montent"],
        "Effet d'une source plus puissante."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

const DESSIN_BOUCLE =
  TRAITS + ' stroke-width="2"><circle cx="60" cy="90" r="22"/><path d="M60 68V40H420V70"/><rect x="380" y="70" width="80" height="60" rx="6" stroke-dasharray="4 3"/>' +
  '<path d="M420 100l-8 14h12l-8 14" stroke-width="2.2"/><path d="M440 130V160H60V112"' + MIXTE + "/></g>" +
  ECRITS.replace('font-size="12"', 'font-size="11"') + texte(54, 95, "E") + texte(180, 32, "conducteur de phase") + texte(180, 178, "conducteur de protection, trait mixte") +
  texte(384, 62, "masse") + "</g>";

const VISUELS_QUIZ = [
  etapes(["Icu : tenue de l'appareil", "à comparer à Icc max à ses bornes", "source la plus puissante, moteurs compris"], "Pouvoir de coupure."),
  etapes(["T1 : Id = 765 A en bout du compresseur", "T2 : Id = 817 A", "la boucle est dominée par le câble"], "Courant minimal et source."),
  etapes(["kr × S / Sn = 1,2 × 87,0 / 160", "= 104,4 / 160", "= 65,2 %"], "Taux de charge de T2."),
  etapes(["sur groupe : 50,96 kW sans la pompe 2", "avec : 67,96 kW, 85 % du groupe", "verrouillage par l'automate"], "Pompe 2 sur groupe."),
  etapes(["ip = κ × √2 × Ik3", "= 1,324 × 1,414 × 5,547 kA", "= 10,39 kA"], "Crête du courant de court-circuit."),
  etapes(["le courant de défaut revient par le PE", "puis par la liaison N-PE du tableau", "jusqu'au neutre du transformateur"], "Boucle de défaut en TN-S."),
  etapes(["Isd : 810 à 990 A", "magnétique de -Q8 : 504 à 756 A", "810 > 756 : bandes séparées"], "Court retard et magnétique aval."),
  etapes(["S1 / S2 = Z2 / Z1", "même ucc : charge au prorata de Sn", "T1 33,2 %, T2 33,6 %"], "Partage de deux transformateurs."),
  etapes(["I2n / ucc = 225,3 / 0,04", "= 5633 A", "majorant du courant au tableau"], "Majorant du courant de court-circuit."),
  etapes(["-Q5 : Icu 6 kA", "Icc max 5,80 kA : marge 3,5 %", "remplacé par un appareil de 10 kA"], "Pouvoir de coupure insuffisant."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Le pouvoir de coupure d'un disjoncteur de départ se compare :</p>",
        options: [
          "au courant de défaut minimal en bout de câble",
          "au courant de court-circuit maximal présumé à ses bornes, source la plus puissante",
          "au courant d'emploi multiplié par la réserve",
          "au courant de réglage Ir",
        ],
        bonnes: [1],
        explication: "Le pouvoir de coupure est une tenue : on le compare au pire courant que l'appareil puisse voir, à son point d'installation.",
        resume: "Pouvoir de coupure",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Remplacer $T_1$ par $T_2$ augmente le courant de défaut minimal en bout du câble du compresseur.</p>",
        reponse: true,
        explication: "Il passe de $765$ à $817\\ \\mathrm{A}$ : la source est moins impédante. L'augmentation est faible, $7\\ \\%$, car le câble domine la boucle.",
        resume: "Courant minimal et source",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Bilan de $87{,}0\\ \\mathrm{kVA}$, réserve de $20\\ \\%$. Taux de charge de $T_2$, $160\\ \\mathrm{kVA}$, en pourcentage ?</p>",
        valeur: (1.2 * 87.0 * 100) / 160,
        unite: "%",
        tolerance: 0.01,
        explication: "$1{,}2 \\times 87{,}0/160 = 65{,}2\\ \\%$.",
        resume: "Taux de charge",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Pourquoi la pompe 2 est-elle verrouillée par l'automate lorsque le site fonctionne sur groupe électrogène ?</p>",
        motsCles: [["surcharge", "puissance", "charge", "seuil", "80", "64"], ["groupe", "electrogene"]],
        minimum: 2,
        explication: "Avec elle, la reprise atteindrait $67{,}96\\ \\mathrm{kW}$, $85\\ \\%$ du groupe, au-delà du seuil de conception de $64\\ \\mathrm{kW}$.",
        resume: "Verrouillage sur groupe",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>$I_{k3} = 5{,}547\\ \\mathrm{kA}$ et $\\kappa = 1{,}324$. Crête du courant de court-circuit, en kA ?</p>",
        valeur: 1.324 * Math.SQRT2 * 5.547,
        unite: "kA",
        tolerance: 0.01,
        explication: "$i_p = 1{,}324 \\times \\sqrt2 \\times 5{,}547 = 10{,}39\\ \\mathrm{kA}$ ; c'est elle que doit tenir le pouvoir de fermeture.",
        resume: "Crête",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur ce schéma de la boucle de défaut en TN-S, par où le courant de défaut revient-il vers la source ?</p>",
        consigne: "Cliquez sur le conducteur concerné.",
        viewBox: "0 0 500 200",
        dessin: DESSIN_BOUCLE,
        zones: [
          { x: 120, y: 22, largeur: 240, hauteur: 30, etiquette: "phase" },
          { x: 120, y: 146, largeur: 240, hauteur: 40, etiquette: "PE", juste: true },
          { x: 376, y: 66, largeur: 88, hauteur: 68, etiquette: "masse" },
        ],
        explication: "Le courant part par la phase, traverse le défaut vers la masse et revient par le conducteur de protection, puis par la liaison N-PE du tableau.",
        resume: "Boucle de défaut",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>L'arrivée est réglée à $I_{sd} = 900\\ \\mathrm{A}$, tolérance $\\pm 10\\ \\%$ ; le départ <code>-Q8</code> a un magnétique de $630\\ \\mathrm{A}$, tolérance $\\pm 20\\ \\%$. Conclusion ?</p>",
        options: [
          "Les bandes se recouvrent entre 756 et 810 A",
          "Les bandes sont séparées : 810 A au-dessus de 756 A",
          "Il faut comparer 900 à 630 A seulement",
          "La sélectivité n'est possible que si tsd = 0",
        ],
        bonnes: [1],
        explication: "Bande basse de l'arrivée $810\\ \\mathrm{A}$, bande haute du départ $756\\ \\mathrm{A}$ : aucun recouvrement.",
        resume: "Bandes de déclenchement",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Deux transformateurs de même tension de court-circuit $u_{cc}$, couplés en parallèle, se chargent au prorata de leurs puissances assignées.</p>",
        reponse: true,
        explication: "Le partage se fait à l'inverse des impédances, et $|\\underline{Z}_{cc}| = u_{cc}\\,U_{20}^2/S_n$ : à $u_{cc}$ égal, la charge suit $S_n$.",
        resume: "Couplage en parallèle",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>Majorant rapide du courant de court-circuit aux bornes de $T_2$ : $I_{2n} = 225{,}3\\ \\mathrm{A}$, $u_{cc} = 4\\ \\%$. Valeur en ampères ?</p>",
        valeur: 225.3 / 0.04,
        unite: "A",
        tolerance: 0.01,
        explication: "$I_{2n}/u_{cc} = 225{,}3/0{,}04 = 5633\\ \\mathrm{A}$, réseau supposé infini ; le calcul complet donne $5547\\ \\mathrm{A}$.",
        resume: "Majorant In/ucc",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Avec $T_2$, quel appareil du tableau doit être remplacé parce que son pouvoir de coupure n'offre plus qu'environ $3{,}5\\ \\%$ de marge ?</p>",
        options: ["-Q4, 10 kA", "-Q5, 6 kA", "-Q8, 10 kA", "-Q7, disjoncteur moteur"],
        bonnes: [1],
        explication: "$6/5{,}80 = 1{,}035$ : marge de $3{,}5\\ \\%$, inacceptable compte tenu des incertitudes ; les appareils de $10\\ \\mathrm{kA}$ gardent $1{,}72$.",
        resume: "Pouvoir de coupure insuffisant",
      },
    ],
    { titre: "Dix questions sur l'installation basse tension" }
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
      { categorie: "Méthode", question: "Dans quel ordre se propage une extension ?", reponse: "Bilan, source, courants de court-circuit, pouvoirs de coupure et réglages, sélectivité, départs nouveaux et existants, fonctionnement dégradé, documentation." },
      { categorie: "Principe", question: "Qu'appelle-t-on la fenêtre de fonctionnement d'une protection ?", reponse: "L'intervalle entre le courant minimal, auquel elle doit réagir, et le courant maximal, qu'elle doit tenir et couper." },
      { categorie: "Formule", question: "Comment calcule-t-on le taux de charge d'une source ?", reponse: "$\\tau_{ch} = k_r S/S_n$, avec $S$ issu du bilan de Boucherot et $k_r$ le coefficient de réserve." },
      { categorie: "Court-circuit", question: "Quelles hypothèses pour le courant maximal ?", reponse: "Défaut triphasé au plus près, sources couplables en parallèle, moteurs en contribution, conducteurs froids, $E = U_{20}/\\sqrt3$." },
      { categorie: "Court-circuit", question: "Quelles hypothèses pour le courant minimal ?", reponse: "Défaut phase-PE au point le plus éloigné, source la plus faible, groupe compris, conducteurs chauds, $E_{min} = 0{,}95\\,U_0$." },
      { categorie: "Formule", question: "Que vaut la crête du courant de court-circuit ?", reponse: "$i_p = \\kappa\\sqrt2\\,I_{k3}$, $\\kappa = 1{,}02 + 0{,}98\\,e^{-3R/X}$.", rappel: "Tableau avec $T_2$ : $10{,}39\\ \\mathrm{kA}$." },
      { categorie: "Arrivée", question: "Quelles bornes pour le réglage $I_r$ d'une arrivée de transformateur ?", reponse: "$I_B \\leq I_r \\leq I_{2n}$ : au-dessus du courant d'emploi, sous le courant assigné du transformateur." },
      { categorie: "Sélectivité", question: "Pourquoi l'instantané de l'arrivée doit-il suivre la source ?", reponse: "Les défauts sur les départs approchent le courant maximal du tableau ; au-delà de $0{,}9\\,I_i$, seule l'énergie sépare les deux appareils." },
      { categorie: "Départ", question: "Quel critère dimensionne souvent un petit moteur éloigné ?", reponse: "La protection des personnes : le courant de défaut minimal doit dépasser $I_a$ ; c'est le cas du convoyeur, en 2,5 mm²." },
      { categorie: "Groupe", question: "Comment l'automate sait-il que le site est sur groupe ?", reponse: "Par un contact auxiliaire de l'inverseur, pas par l'absence de tension réseau, qui ne dit pas quelle source alimente le tableau." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["IB = S / (√3 U)", "= 104 400 / (√3 × 400)", "= 150,7 A"], "Courant d'emploi avec réserve."),
  etapes(["Lmax = 0,8 U0 S / (ρ (1 + m) Ia)", "aucune impédance de source", "même valeur avec T1 et T2"], "Méthode conventionnelle."),
  etapes(["thermique : 1,5 mm² suffit", "Lmax 1,5 mm² : 62,3 m < 70 m", "2,5 mm² : 103,9 m, critère : personnes"], "Critère dimensionnant du convoyeur."),
  etapes(["m = b - n + 1", "= 9 - 6 + 1", "= 4"], "Mailles indépendantes."),
  etapes(["/10.6 : folio 10", "colonne 6", "où se trouve l'élément associé"], "Renvoi de folio."),
  etapes(["Id = U0 / (RA + RB) = 230 / 40 = 5,75 A", "Uc = RA × Id = 30 × 5,75", "= 172,5 V"], "Défaut en schéma TT."),
  etapes(["ΔI = Ve α (1 - α) / (L f)", "= 48 × 0,4 × 0,6 / (100 µH × 20 kHz)", "= 11,52 / 2 = 5,76 A"], "Ondulation de courant d'un hacheur série."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Courant d'emploi de l'arrivée, sous $400\\ \\mathrm{V}$, pour $104{,}4\\ \\mathrm{kVA}$, réserve comprise ?</p>",
        valeur: 104400 / (Math.sqrt(3) * 400),
        unite: "A",
        tolerance: 0.01,
        explication: "$104\\,400/(\\sqrt3 \\times 400) = 150{,}7\\ \\mathrm{A}$, au-delà des $140{,}8\\ \\mathrm{A}$ de $T_1$.",
        resume: "Courant avec réserve",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. La longueur maximale protégée calculée par la méthode conventionnelle augmente quand on renforce le transformateur.</p>",
        reponse: false,
        explication: "Le facteur forfaitaire $0{,}8$ remplace la source : la méthode donne $65{,}5\\ \\mathrm{m}$ avec $T_1$ comme avec $T_2$ ; seule la méthode des impédances voit la différence.",
        resume: "Méthode conventionnelle",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Quel critère impose le câble 4G2,5 du convoyeur de $70\\ \\mathrm{m}$ ?</p>",
        options: ["L'échauffement en service", "La chute de tension au démarrage", "La protection des personnes, longueur maximale protégée", "La contrainte thermique de court-circuit"],
        bonnes: [2],
        explication: "En $1{,}5\\ \\mathrm{mm^2}$, $L_{max} = 62{,}3\\ \\mathrm{m}$ par la méthode conventionnelle, sous les $70\\ \\mathrm{m}$ posés ; l'échauffement et la chute de tension seraient acceptables.",
        resume: "Critère dimensionnant",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Un schéma connexe compte $6$ nœuds et $9$ branches. Nombre de mailles indépendantes ?</p>",
        valeur: 4,
        unite: "",
        tolerance: 0.001,
        explication: "$m = b - n + 1 = 9 - 6 + 1 = 4$.",
        resume: "Mailles indépendantes",
      },
      {
        type: "qcm",
        enonce: repere(4) + "<p>Cours précédent. Que désigne le renvoi <code>/10.6</code> placé sous un contact ?</p>",
        options: ["Le fil numéro 10, borne 6", "Le folio 10, colonne 6, où figure l'élément associé", "L'indice 10 du folio 6", "La section 10 mm² et le calibre 6 A"],
        bonnes: [1],
        explication: "Un renvoi désigne le folio puis la colonne de la grille où se trouve la bobine ou le contact associé.",
        resume: "Renvoi de folio",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours Sécurité électrique et schémas de liaison à la terre. En schéma TT, $R_A = 30\\ \\Omega$, $R_B = 10\\ \\Omega$, $U_0 = 230\\ \\mathrm{V}$, défaut franc. Tension de contact, en volts ?</p>",
        valeur: 30 * (230 / 40),
        unite: "V",
        tolerance: 0.01,
        explication: "$I_d = 230/40 = 5{,}75\\ \\mathrm{A}$, $U_c = R_A I_d = 172{,}5\\ \\mathrm{V}$ : dangereuse, d'où le différentiel obligatoire en TT.",
        resume: "Tension de contact en TT",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours Hacheurs DC-DC. Hacheur série, $V_e = 48\\ \\mathrm{V}$, rapport cyclique $\\alpha = 0{,}4$, $L = 100\\ \\mu\\mathrm{H}$, $f = 20\\ \\mathrm{kHz}$, conduction continue. Ondulation crête à crête du courant dans l'inductance, en ampères ?</p>",
        valeur: (48 * 0.4 * 0.6) / (100e-6 * 20000),
        unite: "A",
        tolerance: 0.01,
        explication: "$\\Delta I = V_e\\,\\alpha(1 - \\alpha)/(L f) = 48 \\times 0{,}24/2 = 5{,}76\\ \\mathrm{A}$, maximale pour $\\alpha = 0{,}5$.",
        resume: "Ondulation d'un hacheur série",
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
    titre: "Où en suis-je sur le dimensionnement d'une installation basse tension ?",
  });
  if (auto) ressources.push(auto);
}
