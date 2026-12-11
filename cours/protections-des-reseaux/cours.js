/* ==========================================================================
   cours/protections-des-reseaux/cours.js
   Protections des réseaux : courant résiduel au départ en défaut et au
   départ sain, coordination de deux relais à temps inverse, chronogramme
   d'élimination avec secours, plan R-X de la protection de distance,
   trajectoire de pompage, caractéristique différentielle à pourcentage,
   exercices, quiz, cartes, révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Nombres complexes
   -------------------------------------------------------------------------- */

function C(re, im = 0) {
  return { re, im };
}
function add(...termes) {
  return termes.reduce((s, z) => C(s.re + z.re, s.im + z.im), C(0, 0));
}
function sub(a, b) {
  return C(a.re - b.re, a.im - b.im);
}
function mul(a, b) {
  return C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
}
function div(a, b) {
  const d = b.re * b.re + b.im * b.im;
  return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
}
function ech(k, z) {
  return C(k * z.re, k * z.im);
}
function mod(z) {
  return Math.hypot(z.re, z.im);
}
function polaire(r, deg) {
  const t = (deg * Math.PI) / 180;
  return C(r * Math.cos(t), r * Math.sin(t));
}

const OP_A = polaire(1, 120);
const OP_A2 = polaire(1, -120);
const W = 2 * Math.PI * 50;

/* --------------------------------------------------------------------------
   Données du départ de la section H
   -------------------------------------------------------------------------- */

const E = 20000 / Math.sqrt(3);
const Z_LIN1 = C(0.22, 0.35);
const Z_LIN0 = C(0.37, 1.1);
const ZS_MAX = C(0, 0.16 + 1.889);
const ZS_MIN = C(0, 0.4 + 1.889);
const RN = 40;

/** Courbe à temps inverse : temps du relais en secondes, Infinity sous le seuil. */
function tInverse(I, Is, T) {
  const M = I / Is;
  if (M <= 1.0001) return Infinity;
  return (T * 0.14) / (Math.pow(Math.min(M, 20), 0.02) - 1);
}

/** Courant de défaut à x km : triphasé en régime maximal, biphasé en régime minimal. */
function courantDefaut(x, regime) {
  const Z = add(regime === 0 ? ZS_MAX : ZS_MIN, ech(x, Z_LIN1));
  return regime === 0 ? E / mod(Z) : ((Math.sqrt(3) / 2) * E) / mod(Z);
}

/* --------------------------------------------------------------------------
   Utilitaires de dessin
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

function marqueur(id) {
  return (
    '<marker id="' + id + '" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse">' +
    '<path d="M0 0 10 5 0 10Z" fill="currentColor"/></marker>'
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

/** Repère logarithmique : graduations et étiquettes. */
function repereLog(box, xDec, yDec, etiquettesX, etiquettesY) {
  const X = (v) => box.x0 + ((Math.log10(v) - xDec[0]) / (xDec[1] - xDec[0])) * (box.x1 - box.x0);
  const Y = (v) => box.y1 - ((Math.log10(v) - yDec[0]) / (yDec[1] - yDec[0])) * (box.y1 - box.y0);
  let grille = "";
  for (let d = xDec[0]; d < xDec[1]; d += 1) {
    for (let m = 1; m < 10; m += 1) grille += '<path d="M' + f1(X(m * 10 ** d)) + " " + box.y0 + "V" + box.y1 + '"/>';
  }
  for (let d = yDec[0]; d < yDec[1]; d += 1) {
    for (let m = 1; m < 10; m += 1) grille += '<path d="M' + box.x0 + " " + f1(Y(m * 10 ** d)) + "H" + box.x1 + '"/>';
  }
  let etq = "";
  for (const [v, s] of etiquettesX) etq += texte(X(v) - 4 * s.length, box.y1 + 16, s, ' font-size="11"');
  for (const [v, s] of etiquettesY) etq += texte(box.x0 - 8 - 7 * s.length, Y(v) + 4, s, ' font-size="11"');
  const cadre =
    TRAITS + ' stroke-width="0.7" opacity="0.22">' + grille + "</g>" +
    TRAITS + ' stroke-width="1.5"><path d="M' + box.x0 + " " + box.y0 + "V" + box.y1 + "H" + box.x1 + '"/></g>' +
    ECRITS + etq + "</g>";
  return { X, Y, cadre };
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
  construireResiduel(racine, api);
  construireCoordination(racine, api);
  construireSequence(racine, api);
  construireDistance(racine, api);
  construirePompage(racine, api);
  construireDifferentiel(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-methodes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #i-options-tableau, #j-tableau"
      ),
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
    ["#d-chaine-figure svg", 2.0],
    ["#e-recouvrement-figure svg", 1.6],
    ["#e-differentiel-figure svg", 2.0],
    ["#f-schema-principal svg", 2.6],
    ["#h-reseau-figure svg", 1.8],
    ["#i-site-figure svg", 2.0],
    ["#i-coordination-figure svg", 2.4],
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
      id: "pr-c1-ik3",
      titre: "Courant de court-circuit triphasé",
      niveau: "fondamental",
      enonce:
        "<p>Vu d'un point de défaut d'un réseau $20\\ \\mathrm{kV}$, l'impédance par phase vaut $2{,}20 + j5{,}549\\ \\Omega$. Courant de défaut triphasé, avec $c = 1$, en ampères ?</p>",
      valeur: E / Math.hypot(2.2, 5.549),
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Courant $I_{k3}$",
      etapes: [
        { texte: "Module de l'impédance : $\\sqrt{2{,}20^2 + 5{,}549^2} = 5{,}969\\ \\Omega$." },
        { texte: "$I_{k3} = E/|\\underline{Z}| = 11\\,547/5{,}969 = 1934\\ \\mathrm{A}$.", note: "Tension simple sur impédance par phase ; la tension composée donnerait un résultat trop fort de $\\sqrt3$." },
      ],
      visuelCorrection: correctionEtapes(
        ["|Z| = √(2,20² + 5,549²) = 5,969 Ω", "E = 20 000 / √3 = 11 547 V", "Ik3 = 11 547 / 5,969 = 1 934 A"],
        "Courant triphasé : tension simple sur module de l'impédance."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pr-c2-tc",
      titre: "Courant secondaire d'un TC",
      niveau: "fondamental",
      enonce: "<p>Un TC $400/1\\ \\mathrm{A}$, non saturé, est traversé par un courant de défaut de $2920\\ \\mathrm{A}$. Courant secondaire vu par le relais, en ampères ?</p>",
      valeur: 2920 / 400,
      unite: "A",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Courant secondaire $i_2$",
      etapes: [
        { texte: "$i_2 = I_1/n_{TC} = 2920/400 = 7{,}30\\ \\mathrm{A}$." },
        { texte: "Soit $7{,}3$ fois le courant nominal secondaire : un TC 5P20 reste dans sa classe jusqu'à $20\\ \\mathrm{A}$ secondaires.", note: "Un relais réglé à $1{,}0\\ \\mathrm{A}$ secondaire voit donc $M = 7{,}3$." },
      ],
      visuelCorrection: correctionEtapes(["i2 = I1 / nTC = 2 920 / 400", "i2 = 7,30 A", "M = 7,30 / 1,0 = 7,3 pour un seuil de 1,0 A secondaire"], "Image secondaire d'un courant de défaut."),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "pr-c3-dyn",
      titre: "Défaut basse tension vu à travers un Dyn11",
      niveau: "fondamental",
      enonce: "<p>Un défaut phase-PE franc survient au tableau basse tension d'un transformateur Dyn11. Côté HTA, on observe :</p>",
      options: [
        { texte: "un courant sur deux lignes seulement, environ $1/\\sqrt3$ du triphasé équivalent ramené, et aucun courant résiduel", juste: true },
        { texte: "un courant sur une seule ligne, égal au courant basse tension ramené" },
        { texte: "trois courants égaux et un fort courant résiduel" },
        { texte: "aucun courant, le triangle bloquant tout" },
      ],
      etapes: [
        { texte: "L'enroulement de la colonne en défaut est raccordé, côté HTA, entre deux lignes : le courant entre par l'une et ressort par l'autre." },
        { texte: "Ce courant vaut $I_{BT}/(n\\sqrt3)$ : $5536/(48{,}8 \\times 1{,}732) = 65{,}5\\ \\mathrm{A}$ au site." },
        { texte: "La composante homopolaire circule dans le triangle : somme des courants de ligne nulle, aucune protection de terre HTA ne voit ce défaut.", note: "Rappel du cours précédent, utilisé en section I pour régler le relais du poste." },
      ],
      visuelCorrection: correctionEtapes(
        ["BT : défaut d'une seule phase, retour par le neutre", "HTA : colonne en défaut entre deux lignes, I = IBT / (n √3)", "5 536 / (48,8 × 1,732) = 65,5 A sur deux lignes ; résiduel nul"],
        "Report d'un défaut phase-PE à travers un Dyn11."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   D. Courant résiduel au départ en défaut et au départ sain (lecteur)
   -------------------------------------------------------------------------- */

const Z1_C = add(ZS_MAX, ech(10, Z_LIN1));
const Z0_C = add(C(3 * RN, 1.889), ech(10, Z_LIN0));
const PHI_CHARGE = Math.acos(0.9);
const I_CHARGE = polaire(150, (-PHI_CHARGE * 180) / Math.PI);
const T_DEFAUT = 0.04;

function etatResiduel(rf, longueur) {
  const I0 = div(C(E), add(ech(2, Z1_C), Z0_C, C(3 * rf)));
  const If = ech(3, I0);
  const V0 = ech(-1, mul(Z0_C, I0));
  const jwc = C(0, W * 0.3e-6 * longueur);
  const sources = [C(E), mul(OP_A2, C(E)), mul(OP_A, C(E))];
  const charges = [I_CHARGE, mul(OP_A2, I_CHARGE), mul(OP_A, I_CHARGE)];
  const sainAvant = charges.map((ic, k) => add(ic, mul(jwc, sources[k])));
  const sainApres = charges.map((ic, k) => add(ic, mul(jwc, add(sources[k], V0))));
  const defautAvant = charges;
  const defautApres = [add(charges[0], If), charges[1], charges[2]];
  return { If, V0, sainAvant, sainApres, defautAvant, defautApres, residuelSain: mod(add(...sainApres)) };
}

function instantane(z, t) {
  return Math.sqrt(2) * (z.re * Math.cos(W * t) - z.im * Math.sin(W * t));
}

function construireResiduel(racine, api) {
  const conteneur = racine.querySelector("#d-residuel-vivant");
  if (!conteneur) return;
  const x0 = 90;
  const x1 = 860;
  const tMax = 0.1;
  const X = (t) => x0 + (t / tMax) * (x1 - x0);
  const panneaux = [
    { yc: 120, k: 80 / 600, titre: "départ en défaut : courants en A, échelle ±600 A" },
    { yc: 330, k: 80 / 250, titre: "départ sain : courants en A, échelle ±250 A" },
  ];
  const svg = svgEl("svg", {
    viewBox: "0 0 900 440",
    role: "img",
    "aria-label": "Courants de phase et courant résiduel au départ en défaut et au départ sain, avant et après un défaut phase-terre",
  });
  let fond = TRAITS + ' stroke-width="1" opacity="0.4">';
  for (const p of panneaux) {
    fond += '<path d="M' + x0 + " " + p.yc + "H" + x1 + '"/><path d="M' + x0 + " " + (p.yc - 85) + "V" + (p.yc + 85) + '"/>';
  }
  fond += "</g>";
  let graduations = "";
  for (let t = 0; t <= 0.1001; t += 0.02) graduations += texte(X(t) - 8, 432, String(Math.round(t * 1000)), ' font-size="11"');
  svg.innerHTML =
    fond +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="6 5"><path d="M' + f1(X(T_DEFAUT)) + " 30V420" + '"/></g>' +
    '<g data-role="traces" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"></g>' +
    '<path data-role="curseur-temps" fill="none" stroke="currentColor" stroke-width="1" opacity="0.6"/>' +
    ECRITS +
    panneaux.map((p) => texte(x0 + 6, p.yc - 90, p.titre, ' font-weight="600"')).join("") +
    texte(X(T_DEFAUT) + 6, 44, "apparition du défaut", ' font-size="11"') +
    graduations +
    texte(x1 - 80, 418, "temps (ms)", ' font-size="11"') +
    texte(x0 + 6, 418, "traits fins : ia, ib, ic ; trait épais : courant résiduel 3 i0", ' font-size="11"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#d-residuel-valeurs", [
    { id: "temps", libelle: "Temps", unite: "ms", decimales: 1 },
    { id: "if", libelle: "Courant de défaut", unite: "A", decimales: 1 },
    { id: "ia", libelle: "Phase a du départ en défaut, après", unite: "A", decimales: 1 },
    { id: "phase", libelle: "Protection de phase à 400 A", format: (v) => v },
    { id: "v0", libelle: "Tension homopolaire |V0|", unite: "kV", decimales: 2 },
    { id: "rs", libelle: "Résiduel du départ sain, après", unite: "A", decimales: 1 },
    { id: "sain", libelle: "Protection de terre du départ sain", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { rf: 20, longueur: 12, is0: 20, t: 0.06 };

  function trace(liste, avant, apres, p, tFin) {
    const n = 240;
    const html = [];
    const series = [0, 1, 2].map(() => []);
    const somme = [];
    for (let i = 0; i <= n; i += 1) {
      const t = (i / n) * tFin;
      const jeu = t < T_DEFAUT ? avant : apres;
      let s = 0;
      for (let k = 0; k < 3; k += 1) {
        const v = instantane(jeu[k], t);
        s += v;
        series[k].push([X(t), p.yc - v * p.k]);
      }
      somme.push([X(t), p.yc - s * p.k]);
    }
    const tirets = ["", "6 4", "2 3"];
    series.forEach((pts, k) => {
      if (pts.length > 1) html.push('<path d="' + chemin(pts) + '" stroke-width="1.2" opacity="0.75"' + (tirets[k] ? ' stroke-dasharray="' + tirets[k] + '"' : "") + "/>");
    });
    if (somme.length > 1) html.push('<path d="' + chemin(somme) + '" stroke-width="3.2"/>');
    return html.join("");
  }

  function rendre() {
    const r = etatResiduel(etat.rf, etat.longueur);
    const tFin = Math.max(0.0005, etat.t);
    role("traces").innerHTML =
      trace(null, r.defautAvant, r.defautApres, panneaux[0], tFin) + trace(null, r.sainAvant, r.sainApres, panneaux[1], tFin);
    role("curseur-temps").setAttribute("d", "M" + f1(X(tFin)) + " 30V420");
    const ia = mod(r.defautApres[0]);
    if (valeurs) {
      valeurs.maj({
        temps: etat.t * 1000,
        if: mod(r.If),
        ia,
        phase: ia > 400 ? "seuil dépassé" : "aveugle, sous 400 A",
        v0: mod(r.V0) / 1000,
        rs: r.residuelSain,
        sain: r.residuelSain > etat.is0 ? "déclenchement intempestif" : "stable",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#d-residuel-curseurs",
    [
      { id: "rf", libelle: "Résistance du défaut $R_f$", min: 0, max: 200, pas: 1, valeur: 20, unite: "Ω" },
      { id: "longueur", libelle: "Câble du départ sain", min: 0, max: 20, pas: 0.5, valeur: 12, unite: "km" },
      { id: "is0", libelle: "Seuil de terre du départ sain $I_{s0}$", min: 5, max: 80, pas: 1, valeur: 20, unite: "A" },
    ],
    (lues) => {
      etat.rf = lues.rf;
      etat.longueur = lues.longueur;
      etat.is0 = lues.is0;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#d-residuel-lecteur", {
    de: 0,
    a: tMax,
    duree: 8,
    boucle: true,
    auto: false,
    libelle: "Déroulement temporel des courants, au ralenti",
    rappel: (valeur) => {
      etat.t = valeur;
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(0.06);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Coordination de deux relais à temps inverse (poignée et curseurs)
   -------------------------------------------------------------------------- */

const NOMS_REGIMES = ["maximal, triphasé", "minimal, biphasé"];

function construireCoordination(racine, api) {
  const conteneur = racine.querySelector("#e-coordination-vivant");
  if (!conteneur) return;
  const ligne = { xS: 110, xC: 830, y: 62 };
  const XL = (km) => ligne.xS + (km / 10) * (ligne.xC - ligne.xS);
  const box = { x0: 90, x1: 860, y0: 130, y1: 440 };
  const rep = repereLog(
    box,
    [2, 4],
    [-2, 1],
    [[100, "100"], [1000, "1 000"], [10000, "10 000"]],
    [[0.01, "0,01"], [0.1, "0,1"], [1, "1"], [10, "10"]]
  );
  const svg = svgEl("svg", {
    viewBox: "0 0 900 480",
    role: "img",
    "aria-label": "Départ radial avec défaut déplaçable et diagramme temps-courant des relais R1 et R2",
  });
  svg.innerHTML =
    TRAITS + ' stroke-width="3"><path d="M' + ligne.xS + " " + ligne.y + "H" + (XL(5) - 12) + "M" + (XL(5) + 12) + " " + ligne.y + "H" + ligne.xC + '"/></g>' +
    TRAITS + ' stroke-width="6"><path d="M' + (ligne.xS - 10) + " " + (ligne.y - 26) + "V" + (ligne.y + 26) + '"/></g>' +
    TRAITS + ' stroke-width="2"><rect x="' + (ligne.xS + 6) + '" y="' + (ligne.y - 12) + '" width="24" height="24" rx="2"/><rect x="' + (XL(5) - 12) + '" y="' + (ligne.y - 12) + '" width="24" height="24" rx="2"/></g>' +
    ECRITS +
    texte(ligne.xS - 30, 22, "S") + texte(ligne.xS + 4, 98, "D1, R1") + texte(XL(5) - 22, 98, "B : D2, R2") + texte(ligne.xC - 6, 22, "C") +
    texte(ligne.xS + 60, 22, "0 km", ' font-size="11"') + texte(XL(5) - 16, 22, "5 km", ' font-size="11"') + texte(ligne.xC - 50, 22, "10 km", ' font-size="11"') +
    "</g>" +
    rep.cadre +
    '<path data-role="r2" fill="none" stroke="currentColor" stroke-width="3"/>' +
    '<path data-role="r1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="10 6"/>' +
    '<path data-role="verticale" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 4"/>' +
    '<circle data-role="p2" r="6" fill="currentColor"/><circle data-role="p1" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
    '<path data-role="croix" fill="none" stroke="currentColor" stroke-width="2.6"/>' +
    ECRITS + texte(box.x1 - 190, box.y1 + 34, "courant primaire (A)", ' font-size="11"') + texte(box.x0 - 70, box.y0 - 10, "temps (s)", ' font-size="11"') +
    texte(box.x0 + 10, box.y0 + 16, "trait plein : R2 ; tirets : R1 ; disque : temps de R2 ; cercle : temps de R1", ' font-size="11"') + "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-coordination-valeurs", [
    { id: "x", libelle: "Position du défaut", unite: "km", decimales: 1 },
    { id: "ik", libelle: "Courant de défaut", unite: "A", decimales: 0 },
    { id: "t2", libelle: "Temps de R2", format: (v) => v },
    { id: "t1", libelle: "Temps de R1", format: (v) => v },
    { id: "marge", libelle: "Marge t1 - t2", format: (v) => v },
    { id: "verdict", libelle: "Verdict", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { x: 7.5, is2: 200, t2: 0.1, is1: 400, t1: 0.17, i50: 3650, regime: 0 };
  const tMinAff = 0.01;
  const tMaxAff = 10;

  function courbe(Is, T, i50) {
    const pts = [];
    const debut = Math.log10(Math.max(100, Is * 1.03));
    for (let i = 0; i <= 160; i += 1) {
      const I = 10 ** (debut + ((4 - debut) * i) / 160);
      let t = tInverse(I, Is, T);
      if (i50 && I >= i50) t = 0.04;
      if (!Number.isFinite(t) || t > tMaxAff) continue;
      pts.push([rep.X(I), rep.Y(Math.max(tMinAff, t))]);
      if (i50 && I >= i50) break;
    }
    if (i50 && i50 < 10000) pts.push([rep.X(10000), rep.Y(0.04)]);
    return chemin(pts);
  }

  function texteTemps(t) {
    return Number.isFinite(t) ? dec(api, t, 3) + " s" : "ne déclenche pas";
  }

  function rendre() {
    role("r2").setAttribute("d", courbe(etat.is2, etat.t2, null));
    role("r1").setAttribute("d", courbe(etat.is1, etat.t1, etat.i50));
    const ik = courantDefaut(etat.x, etat.regime);
    const voitR2 = etat.x > 5.0001;
    const t2 = voitR2 ? tInverse(ik, etat.is2, etat.t2) : Infinity;
    let t1 = tInverse(ik, etat.is1, etat.t1);
    if (ik >= etat.i50) t1 = 0.04;
    const xI = rep.X(Math.min(10000, Math.max(100, ik)));
    role("verticale").setAttribute("d", "M" + f1(xI) + " " + box.y0 + "V" + box.y1);
    const y2 = Number.isFinite(t2) ? rep.Y(Math.min(tMaxAff, Math.max(tMinAff, t2))) : -50;
    const y1 = Number.isFinite(t1) ? rep.Y(Math.min(tMaxAff, Math.max(tMinAff, t1))) : -50;
    role("p2").setAttribute("cx", f1(xI));
    role("p2").setAttribute("cy", f1(y2));
    role("p1").setAttribute("cx", f1(xI));
    role("p1").setAttribute("cy", f1(y1));
    const xf = XL(etat.x);
    role("croix").setAttribute("d", "M" + f1(xf - 7) + " " + (ligne.y + 18) + "l14 14M" + f1(xf + 7) + " " + (ligne.y + 18) + "l-14 14");
    let marge = "sans objet";
    let verdict;
    if (!voitR2) {
      verdict = Number.isFinite(t1) ? "défaut en amont de B : seul R1 agit, en " + dec(api, t1, 3) + " s" : "R1 ne voit pas le défaut";
    } else if (!Number.isFinite(t2)) {
      verdict = "R2 ne voit pas le défaut : seuil trop haut";
    } else {
      const m = t1 - t2;
      marge = Number.isFinite(m) ? dec(api, m, 3) + " s" : "R1 ne déclenche pas";
      if (!Number.isFinite(m) || m >= 0.3) verdict = "sélectif, D2 ouvre seul";
      else if (m > 0) verdict = "marge insuffisante, sous 0,3 s";
      else verdict = "non sélectif : D1 ouvre avant D2";
    }
    if (valeurs) valeurs.maj({ x: etat.x, ik, t2: voitR2 ? texteTemps(t2) : "ne voit pas", t1: texteTemps(t1), marge, verdict });
  }

  const curseurs = api.sim.curseurs(
    "#e-coordination-curseurs",
    [
      { id: "is2", libelle: "Seuil de R2 $I_{s2}$", min: 100, max: 400, pas: 10, valeur: 200, unite: "A" },
      { id: "t2", libelle: "Multiplicateur de R2 $T_2$", min: 0.05, max: 0.5, pas: 0.01, valeur: 0.1, chiffres: 2 },
      { id: "is1", libelle: "Seuil de R1 $I_{s1}$", min: 200, max: 800, pas: 10, valeur: 400, unite: "A" },
      { id: "t1", libelle: "Multiplicateur de R1 $T_1$", min: 0.05, max: 0.6, pas: 0.01, valeur: 0.17, chiffres: 2 },
      { id: "i50", libelle: "Instantané de R1 $I_{50}$", min: 2000, max: 8000, pas: 50, valeur: 3650, unite: "A" },
      { id: "regime", libelle: "Régime et type de défaut", min: 0, max: 1, pas: 1, valeur: 0, format: (v) => NOMS_REGIMES[Math.round(v)] },
    ],
    (lues) => {
      etat.is2 = lues.is2;
      etat.t2 = lues.t2;
      etat.is1 = lues.is1;
      etat.t1 = lues.t1;
      etat.i50 = lues.i50;
      etat.regime = Math.round(lues.regime);
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: ligne.xS, y: ligne.y },
    a: { x: ligne.xC, y: ligne.y },
    min: 0,
    max: 10,
    pas: 0.1,
    valeur: etat.x,
    unite: "km",
    libelle: "Position du défaut sur le départ",
    rappel: (mesure) => {
      etat.x = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Chronogramme d'élimination avec secours (lecteur)
   -------------------------------------------------------------------------- */

const SCENARIOS = ["tout fonctionne", "D2 défaillant", "D2 défaillant, avec 50BF"];
const SEQ = (() => {
  const ik = E / mod(Z1_C);
  return { ik, t0: 0.05, t2: tInverse(ik, 200, 0.1), t1: tInverse(ik, 400, 0.17), ouverture: 0.06, bf: 0.15 };
})();

function deroulement(scenario) {
  const s = SEQ;
  const decisionR2 = s.t0 + s.t2;
  if (scenario === 0) {
    const fin = decisionR2 + s.ouverture;
    return { decisionR2, ouvreD2: fin, decisionR1: Infinity, ouvreD1: Infinity, fin };
  }
  if (scenario === 1) {
    const decisionR1 = s.t0 + s.t1;
    const fin = decisionR1 + s.ouverture;
    return { decisionR2, ouvreD2: Infinity, decisionR1, ouvreD1: fin, fin };
  }
  const ordreBF = decisionR2 + s.bf;
  const fin = ordreBF + s.ouverture;
  return { decisionR2, ouvreD2: Infinity, decisionR1: ordreBF, ouvreD1: fin, fin, bf: true };
}

function construireSequence(racine, api) {
  const conteneur = racine.querySelector("#e-sequence-vivant");
  if (!conteneur) return;
  const x0 = 140;
  const x1 = 860;
  const tMax = 1.2;
  const X = (t) => x0 + (t / tMax) * (x1 - x0);
  const lignes = { courant: 80, r2: 150, r1: 215, d2: 270, d1: 315 };
  const svg = svgEl("svg", {
    viewBox: "0 0 900 360",
    role: "img",
    "aria-label": "Chronogramme : courant de défaut, temporisations de R2 et R1, état des disjoncteurs D2 et D1",
  });
  let graduations = "";
  for (let t = 0; t <= 1.2001; t += 0.2) {
    graduations += texte(X(t) - 10, 352, dec(api, t, 1), ' font-size="11"');
  }
  let fond = TRAITS + ' stroke-width="0.8" opacity="0.3">';
  for (let t = 0; t <= 1.2001; t += 0.1) fond += '<path d="M' + f1(X(t)) + " 30V330" + '"/>';
  fond += "</g>";
  svg.innerHTML =
    fond +
    TRAITS + ' stroke-width="1" stroke-dasharray="3 4" opacity="0.7"><path d="M' + x0 + " " + (lignes.r2 - 30) + "H" + x1 + "M" + x0 + " " + (lignes.r1 - 30) + "H" + x1 + '"/></g>' +
    '<g data-role="traces" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"></g>' +
    '<path data-role="instant" fill="none" stroke="currentColor" stroke-width="1" opacity="0.7"/>' +
    ECRITS +
    texte(10, lignes.courant - 10, "courant") + texte(10, lignes.courant + 6, "de défaut", ' font-size="11"') +
    texte(10, lignes.r2 - 8, "R2, 0,302 s") + texte(10, lignes.r1 - 8, "R1, 0,743 s") +
    texte(10, lignes.d2 - 4, "D2") + texte(10, lignes.d1 - 4, "D1") +
    texte(x1 - 60, lignes.r2 - 34, "100 %", ' font-size="11"') + texte(x1 - 60, lignes.r1 - 34, "100 %", ' font-size="11"') +
    texte(x1 - 160, 20, "temps (s)", ' font-size="11"') +
    texte(x0 + 4, lignes.d2 + 16, "trait haut : fermé ; trait bas : ouvert", ' font-size="11"') +
    graduations + "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-sequence-valeurs", [
    { id: "t", libelle: "Temps", unite: "s", decimales: 3 },
    { id: "i", libelle: "Courant de défaut", unite: "A", decimales: 0 },
    { id: "p2", libelle: "Temporisation R2", unite: "%", decimales: 0 },
    { id: "p1", libelle: "Temporisation R1", unite: "%", decimales: 0 },
    { id: "evt", libelle: "Dernier événement", format: (v) => v },
    { id: "perte", libelle: "Partie du réseau perdue", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { t: 0.3, scenario: 0 };

  function progression(t, debut, duree, finCourant, decision) {
    if (t < debut) return 0;
    const fin = Math.min(t, finCourant, decision);
    let p = (fin - debut) / duree;
    if (t > finCourant + 0.03 && decision > finCourant) p = 0;
    return Math.max(0, Math.min(1, p));
  }

  function rendre() {
    const d = deroulement(etat.scenario);
    const s = SEQ;
    const t = etat.t;
    const n = 300;
    const pc = [];
    const p2 = [];
    const p1 = [];
    const e2 = [];
    const e1 = [];
    for (let i = 0; i <= n; i += 1) {
      const u = (i / n) * t;
      const actif = u >= s.t0 && u < d.fin;
      pc.push([X(u), lignes.courant - (actif ? 30 : 0)]);
      p2.push([X(u), lignes.r2 - 30 * progression(u, s.t0, s.t2, d.fin, d.decisionR2)]);
      p1.push([X(u), lignes.r1 - 30 * progression(u, s.t0, s.t1, d.fin, s.t0 + s.t1)]);
      e2.push([X(u), lignes.d2 - (u < d.ouvreD2 ? 14 : 0)]);
      e1.push([X(u), lignes.d1 - (u < d.ouvreD1 ? 14 : 0)]);
    }
    role("traces").innerHTML =
      '<path d="' + chemin(pc) + '" stroke-width="3"/>' +
      '<path d="' + chemin(p2) + '" stroke-width="2.6"/>' +
      '<path d="' + chemin(p1) + '" stroke-width="2.2" stroke-dasharray="8 5"/>' +
      '<path d="' + chemin(e2) + '" stroke-width="2.4"/>' +
      '<path d="' + chemin(e1) + '" stroke-width="2.4"/>';
    role("instant").setAttribute("d", "M" + f1(X(t)) + " 30V330");
    let evt = "service normal";
    if (t >= s.t0) evt = "défaut en C, 1 934 A";
    if (t >= d.decisionR2) evt = "R2 donne l'ordre à D2";
    if (d.bf && t >= d.decisionR1) evt = "50BF : ordre direct à D1";
    if (!d.bf && t >= d.decisionR1) evt = "R1 donne l'ordre à D1";
    if (t >= d.ouvreD2) evt = "D2 ouvert, R1 retombe";
    if (t >= d.ouvreD1) evt = "D1 ouvert : tout le départ hors tension";
    const actif = t >= s.t0 && t < d.fin;
    const perte = t < d.fin ? "aucune pour l'instant" : etat.scenario === 0 ? "tronçon B-C seulement" : "tout le départ";
    if (valeurs) {
      valeurs.maj({
        t,
        i: actif ? s.ik : 0,
        p2: 100 * progression(t, s.t0, s.t2, d.fin, d.decisionR2),
        p1: 100 * progression(t, s.t0, s.t1, d.fin, s.t0 + s.t1),
        evt,
        perte,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-sequence-curseurs",
    [{ id: "scenario", libelle: "Scénario", min: 0, max: 2, pas: 1, valeur: 0, format: (v) => SCENARIOS[Math.round(v)] }],
    (lues) => {
      etat.scenario = Math.round(lues.scenario);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-sequence-lecteur", {
    de: 0,
    a: tMax,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Déroulement de l'élimination du défaut",
    rappel: (valeur) => {
      etat.t = valeur;
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(0.3);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Plan R-X : protection de distance et pompage
   -------------------------------------------------------------------------- */

const ZL = C(3.6, 12);
const ANGLE_L = Math.atan2(ZL.im, ZL.re);
const ZA = C(1, 6);
const ZT = add(ZA, ZL, C(1, 6));

function dansMho(z, portee) {
  const Zr = polaire(portee * mod(ZL), (ANGLE_L * 180) / Math.PI);
  return mod(sub(z, ech(0.5, Zr))) <= mod(Zr) / 2;
}

function zoneAtteinte(z, p1) {
  if (dansMho(z, p1)) return { zone: "zone 1", temps: "instantané" };
  if (dansMho(z, 1.2)) return { zone: "zone 2", temps: "0,35 s" };
  if (dansMho(z, 1.8)) return { zone: "zone 3", temps: "1 s" };
  return { zone: "hors zones", temps: "pas de déclenchement" };
}

/** Plan R-X commun : renvoie le dessin de fond et la conversion ohms vers points. */
function planRX(O, k, borne) {
  const P = (z) => ({ x: O.x + z.re * k, y: O.y - z.im * k });
  let grille = "";
  let etq = "";
  for (let r = -15; r <= 40; r += 5) {
    const x = O.x + r * k;
    if (x < borne.x0 || x > borne.x1) continue;
    grille += '<path d="M' + f1(x) + " " + borne.y0 + "V" + borne.y1 + '"/>';
    if (r !== 0) etq += texte(x - 6, O.y + 16, String(r), ' font-size="10"');
  }
  for (let xv = -10; xv <= 30; xv += 5) {
    const y = O.y - xv * k;
    if (y < borne.y0 || y > borne.y1) continue;
    grille += '<path d="M' + borne.x0 + " " + f1(y) + "H" + borne.x1 + '"/>';
    if (xv !== 0) etq += texte(O.x - 24, y + 4, String(xv), ' font-size="10"');
  }
  const fond =
    TRAITS + ' stroke-width="0.7" opacity="0.2">' + grille + "</g>" +
    TRAITS + ' stroke-width="1.4"><path d="M' + borne.x0 + " " + O.y + "H" + borne.x1 + "M" + O.x + " " + borne.y0 + "V" + borne.y1 + '"/></g>' +
    ECRITS + etq + texte(borne.x1 - 50, O.y - 6, "R (Ω)", ' font-size="11"') + texte(O.x + 6, borne.y0 + 12, "X (Ω)", ' font-size="11"') + "</g>";
  return { P, fond };
}

function cercleMho(P, portee, k, style) {
  const Zr = polaire(portee * mod(ZL), (ANGLE_L * 180) / Math.PI);
  const c = P(ech(0.5, Zr));
  return '<circle cx="' + f1(c.x) + '" cy="' + f1(c.y) + '" r="' + f1((mod(Zr) / 2) * k) + '" fill="none" stroke="currentColor" ' + style + "/>";
}

function construireDistance(racine, api) {
  const conteneur = racine.querySelector("#e-distance-vivant");
  if (!conteneur) return;
  const ligne = { x0: 90, x1: 830, y: 52 };
  const XL = (pc) => ligne.x0 + (pc / 160) * (ligne.x1 - ligne.x0);
  const O = { x: 330, y: 420 };
  const k = 12;
  const borne = { x0: 80, x1: 870, y0: 110, y1: 455 };
  const plan = planRX(O, k, borne);
  const svg = svgEl("svg", {
    viewBox: "0 0 900 470",
    role: "img",
    "aria-label": "Ligne avec défaut déplaçable et plan R-X avec les trois zones mho et l'impédance apparente",
  });
  const finLigne = plan.P(ech(1.6, ZL));
  const bout = plan.P(ZL);
  svg.innerHTML =
    TRAITS + ' stroke-width="3"><path d="M' + ligne.x0 + " " + ligne.y + "H" + ligne.x1 + '"/></g>' +
    TRAITS + ' stroke-width="6"><path d="M' + ligne.x0 + " " + (ligne.y - 22) + "V" + (ligne.y + 22) + "M" + f1(XL(100)) + " " + (ligne.y - 22) + "V" + (ligne.y + 22) + '"/></g>' +
    ECRITS + texte(ligne.x0 - 10, 18, "poste A, relais 21") + texte(XL(100) - 30, 18, "poste B, 100 %") + texte(ligne.x1 - 110, 18, "ligne suivante") + "</g>" +
    plan.fond +
    cercleMho(plan.P, 1.8, k, 'stroke-width="1.6" stroke-dasharray="2 4"') +
    cercleMho(plan.P, 1.2, k, 'stroke-width="1.8" stroke-dasharray="9 5"') +
    '<circle data-role="z1" fill="none" stroke="currentColor" stroke-width="2.6"/>' +
    TRAITS + ' stroke-width="1.2"><path d="M' + O.x + " " + O.y + "L" + f1(bout.x) + " " + f1(bout.y) + '"/><path d="M' + f1(bout.x) + " " + f1(bout.y) + "L" + f1(finLigne.x) + " " + f1(finLigne.y) + '" stroke-dasharray="3 3"/></g>' +
    '<path data-role="rf" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<circle data-role="point" r="6" fill="currentColor"/>' +
    '<path data-role="croix" fill="none" stroke="currentColor" stroke-width="2.6"/>' +
    ECRITS + texte(f1(bout.x + 8), f1(bout.y + 4), "ZL", ' font-size="11"') +
    texte(borne.x0 + 4, borne.y1 - 2, "zone 1 : trait plein ; zone 2 : tirets ; zone 3 : pointillés", ' font-size="11"') + "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-distance-valeurs", [
    { id: "x", libelle: "Position du défaut", unite: "%", decimales: 0 },
    { id: "r", libelle: "R apparente", unite: "Ω", decimales: 2 },
    { id: "xx", libelle: "X apparente", unite: "Ω", decimales: 2 },
    { id: "z", libelle: "|Z| apparente", unite: "Ω", decimales: 2 },
    { id: "zone", libelle: "Zone atteinte", format: (v) => v },
    { id: "temps", libelle: "Déclenchement", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { x: 70, rf: 0, apport: 0, p1: 0.8 };

  function rendre() {
    const Zr1 = polaire(etat.p1 * mod(ZL), (ANGLE_L * 180) / Math.PI);
    const c1 = plan.P(ech(0.5, Zr1));
    const cercle = role("z1");
    cercle.setAttribute("cx", f1(c1.x));
    cercle.setAttribute("cy", f1(c1.y));
    cercle.setAttribute("r", f1((mod(Zr1) / 2) * k));
    const zLigne = ech(etat.x / 100, ZL);
    const z = add(zLigne, C(etat.rf * (1 + etat.apport)));
    const pL = plan.P(zLigne);
    const p = plan.P(z);
    role("rf").setAttribute("d", "M" + f1(pL.x) + " " + f1(pL.y) + "L" + f1(p.x) + " " + f1(p.y));
    role("point").setAttribute("cx", f1(Math.min(borne.x1, p.x)));
    role("point").setAttribute("cy", f1(p.y));
    const xf = XL(etat.x);
    role("croix").setAttribute("d", "M" + f1(xf - 7) + " " + (ligne.y + 16) + "l14 14M" + f1(xf + 7) + " " + (ligne.y + 16) + "l-14 14");
    const res = zoneAtteinte(z, etat.p1);
    if (valeurs) valeurs.maj({ x: etat.x, r: z.re, xx: z.im, z: mod(z), zone: res.zone, temps: res.temps });
  }

  const curseurs = api.sim.curseurs(
    "#e-distance-curseurs",
    [
      { id: "rf", libelle: "Résistance de défaut $R_f$", min: 0, max: 15, pas: 0.5, valeur: 0, unite: "Ω" },
      { id: "apport", libelle: "Rapport d'apport $I_B/I_A$", min: 0, max: 2, pas: 0.1, valeur: 0, chiffres: 1 },
      { id: "p1", libelle: "Portée de la zone 1", min: 70, max: 90, pas: 1, valeur: 80, unite: "%" },
    ],
    (lues) => {
      etat.rf = lues.rf;
      etat.apport = lues.apport;
      etat.p1 = lues.p1 / 100;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: ligne.x0, y: ligne.y },
    a: { x: ligne.x1, y: ligne.y },
    min: 0,
    max: 160,
    pas: 1,
    valeur: etat.x,
    unite: "%",
    libelle: "Position du défaut en pour cent de la ligne",
    rappel: (mesure) => {
      etat.x = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

function impedancePompage(deltaDeg) {
  const d = (deltaDeg * Math.PI) / 180;
  const denominateur = C(1 - Math.cos(d), Math.sin(d));
  return sub(div(ZT, denominateur), ZA);
}

function construirePompage(racine, api) {
  const conteneur = racine.querySelector("#e-pompage-vivant");
  if (!conteneur) return;
  const O = { x: 330, y: 340 };
  const k = 12;
  const borne = { x0: 80, x1: 870, y0: 30, y1: 430 };
  const plan = planRX(O, k, borne);
  const centre = plan.P(sub(ech(0.5, ZT), ZA));
  const a = impedancePompage(60);
  const b = impedancePompage(300);
  const pa = plan.P(a);
  const pb = plan.P(b);
  const svg = svgEl("svg", {
    viewBox: "0 0 900 440",
    role: "img",
    "aria-label": "Trajectoire de l'impédance apparente pendant un pompage, à travers les zones mho",
  });
  svg.innerHTML =
    "<defs><clipPath id=\"e-po-clip\"><rect x=\"" + borne.x0 + "\" y=\"" + borne.y0 + "\" width=\"" + (borne.x1 - borne.x0) + "\" height=\"" + (borne.y1 - borne.y0) + "\"/></clipPath></defs>" +
    plan.fond +
    cercleMho(plan.P, 1.8, k, 'stroke-width="1.6" stroke-dasharray="2 4"') +
    cercleMho(plan.P, 1.2, k, 'stroke-width="1.8" stroke-dasharray="9 5"') +
    cercleMho(plan.P, 0.8, k, 'stroke-width="2.6"') +
    '<g clip-path="url(#e-po-clip)">' +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="5 4"><path d="M' + f1(pa.x) + " " + f1(pa.y) + "L" + f1(pb.x) + " " + f1(pb.y) + '"/></g>' +
    '<path data-role="trace" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
    '<circle data-role="point" r="6" fill="currentColor"/></g>' +
    TRAITS + ' stroke-width="2"><path d="M' + f1(centre.x - 6) + " " + f1(centre.y - 6) + "l12 12M" + f1(centre.x + 6) + " " + f1(centre.y - 6) + 'l-12 12"/></g>' +
    ECRITS +
    texte(borne.x0 + 4, borne.y1 - 6, "zone 1 : trait plein ; zone 2 : tirets ; zone 3 : pointillés ; tirets fins : lieu du pompage ; croix : centre électrique", ' font-size="11"') + "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-pompage-valeurs", [
    { id: "delta", libelle: "Angle δ", unite: "°", decimales: 0 },
    { id: "z", libelle: "|Z| apparente", unite: "Ω", decimales: 2 },
    { id: "zone", libelle: "Zone atteinte", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(delta) {
    const pts = [];
    for (let d = 10; d <= delta; d += 2) {
      const p = plan.P(impedancePompage(d));
      pts.push([Math.max(-2000, Math.min(3000, p.x)), Math.max(-2000, Math.min(3000, p.y))]);
    }
    role("trace").setAttribute("d", pts.length > 1 ? chemin(pts) : "");
    const z = impedancePompage(delta);
    const p = plan.P(z);
    role("point").setAttribute("cx", f1(Math.max(-50, Math.min(950, p.x))));
    role("point").setAttribute("cy", f1(Math.max(-50, Math.min(500, p.y))));
    if (valeurs) valeurs.maj({ delta, z: mod(z), zone: zoneAtteinte(z, 0.8).zone });
  }

  const lecteur = api.sim.lecteur("#e-pompage-lecteur", {
    de: 10,
    a: 350,
    duree: 12,
    boucle: true,
    auto: false,
    libelle: "Variation de l'angle entre les deux réseaux",
    rappel: (valeur) => rendre(valeur),
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(90);
  } else {
    rendre(90);
  }
}

/* --------------------------------------------------------------------------
   E. Caractéristique différentielle à pourcentage (curseurs)
   -------------------------------------------------------------------------- */

function seuilDifferentiel(ir) {
  if (ir <= 2) return Math.max(0.3, 0.3 * ir);
  return 0.6 + 0.6 * (ir - 2);
}

function pointDifferentiel(traversant, erreur, interieur) {
  const i1 = traversant + interieur;
  const i2 = traversant * (1 - erreur);
  return { id: Math.abs(i1 - i2), ir: (Math.abs(i1) + Math.abs(i2)) / 2 };
}

function construireDifferentiel(racine, api) {
  const conteneur = racine.querySelector("#e-differentiel-vivant");
  if (!conteneur) return;
  const box = { x0: 80, x1: 860, y0: 40, y1: 380 };
  const X = (ir) => box.x0 + (ir / 10) * (box.x1 - box.x0);
  const Y = (id) => box.y1 - (id / 6) * (box.y1 - box.y0);
  let grille = "";
  let etq = "";
  for (let i = 0; i <= 10; i += 1) {
    grille += '<path d="M' + f1(X(i)) + " " + box.y0 + "V" + box.y1 + '"/>';
    etq += texte(X(i) - 4, box.y1 + 16, String(i), ' font-size="11"');
  }
  for (let j = 0; j <= 6; j += 1) {
    grille += '<path d="M' + box.x0 + " " + f1(Y(j)) + "H" + box.x1 + '"/>';
    etq += texte(box.x0 - 18, Y(j) + 4, String(j), ' font-size="11"');
  }
  const carac = [];
  for (let i = 0; i <= 100; i += 1) {
    const ir = i / 10;
    carac.push([X(ir), Y(Math.min(6, seuilDifferentiel(ir)))]);
  }
  const zone = chemin(carac) + "L" + box.x1 + " " + box.y0 + "L" + box.x0 + " " + box.y0 + "Z";
  const svg = svgEl("svg", {
    viewBox: "0 0 900 420",
    role: "img",
    "aria-label": "Plan courant de retenue, courant différentiel avec la caractéristique de déclenchement et le point de fonctionnement",
  });
  svg.innerHTML =
    '<path d="' + zone + '" fill="currentColor" fill-opacity="0.08" stroke="none"/>' +
    TRAITS + ' stroke-width="0.7" opacity="0.22">' + grille + "</g>" +
    TRAITS + ' stroke-width="1.5"><path d="M' + box.x0 + " " + box.y0 + "V" + box.y1 + "H" + box.x1 + '"/></g>' +
    '<path d="' + chemin(carac) + '" fill="none" stroke="currentColor" stroke-width="3"/>' +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="2 4"><path d="M' + X(0) + " " + Y(0) + "L" + f1(X(3)) + " " + f1(Y(6)) + '"/></g>' +
    '<circle data-role="point" r="7" fill="currentColor"/>' +
    ECRITS + etq +
    texte(box.x1 - 150, box.y1 + 34, "Ir, en multiples de In", ' font-size="11"') +
    texte(box.x0 + 6, box.y0 - 12, "Id, en multiples de In", ' font-size="11"') +
    texte(X(1.2), Y(5.2), "zone de déclenchement (grisée)", ' font-size="11"') +
    texte(X(5), Y(1.2), "zone de stabilité", ' font-size="11"') +
    texte(X(3.1), Y(5.6), "défaut intérieur alimenté d'un côté : Id = 2 Ir", ' font-size="11"') + "</g>";
  conteneur.appendChild(svg);
  const point = svg.querySelector('[data-role="point"]');

  const valeurs = api.sim.valeurs("#e-differentiel-valeurs", [
    { id: "id", libelle: "Courant différentiel Id", unite: "In", decimales: 2 },
    { id: "ir", libelle: "Courant de retenue Ir", unite: "In", decimales: 2 },
    { id: "seuil", libelle: "Seuil à cette retenue", unite: "In", decimales: 2 },
    { id: "verdict", libelle: "Décision", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { traversant: 8, erreur: 0.2, interieur: 0 };

  function rendre() {
    const p = pointDifferentiel(etat.traversant, etat.erreur, etat.interieur);
    const s = seuilDifferentiel(p.ir);
    point.setAttribute("cx", f1(X(Math.min(10, p.ir))));
    point.setAttribute("cy", f1(Y(Math.min(6, p.id))));
    if (valeurs) valeurs.maj({ id: p.id, ir: p.ir, seuil: s, verdict: p.id > s ? "déclenchement" : "stable" });
  }

  const curseurs = api.sim.curseurs(
    "#e-differentiel-curseurs",
    [
      { id: "traversant", libelle: "Courant traversant, défaut extérieur", min: 0, max: 10, pas: 0.1, valeur: 8, unite: "In" },
      { id: "erreur", libelle: "Erreur du TC de sortie", min: 0, max: 60, pas: 1, valeur: 20, unite: "%" },
      { id: "interieur", libelle: "Courant de défaut intérieur", min: 0, max: 3, pas: 0.05, valeur: 0, unite: "In" },
    ],
    (lues) => {
      etat.traversant = lues.traversant;
      etat.erreur = lues.erreur / 100;
      etat.interieur = lues.interieur;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

function visuelCourbesK3(conteneur, moteurApi) {
  const box = { x0: 90, x1: 690, y0: 30, y1: 250 };
  const rep = repereLog(box, [2, 4], [-1, 1], [[100, "100"], [1000, "1 000"], [10000, "10 000"]], [[0.1, "0,1"], [1, "1"], [10, "10"]]);
  const pts = (Is, T) => {
    const liste = [];
    for (let i = 0; i <= 120; i += 1) {
      const I = 10 ** (Math.log10(Is * 1.05) + ((4 - Math.log10(Is * 1.05)) * i) / 120);
      const t = tInverse(I, Is, T);
      if (t <= 10 && t >= 0.1) liste.push([rep.X(I), rep.Y(t)]);
    }
    return chemin(liste);
  };
  const xB = rep.X(2920);
  const d =
    rep.cadre +
    '<path d="' + pts(200, 0.1) + '" fill="none" stroke="currentColor" stroke-width="2.8"/>' +
    '<path d="' + pts(400, 0.17) + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="9 5"/>' +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="2 4"><path d="M' + f1(xB) + " " + box.y0 + "V" + box.y1 + '"/></g>' +
    '<circle cx="' + f1(xB) + '" cy="' + f1(rep.Y(0.254)) + '" r="5" fill="currentColor"/>' +
    '<circle cx="' + f1(xB) + '" cy="' + f1(rep.Y(0.587)) + '" r="5" fill="none" stroke="currentColor" stroke-width="2"/>' +
    ECRITS + texte(xB + 8, rep.Y(0.254) + 4, "R2 : 0,254 s") + texte(xB + 8, rep.Y(0.587) + 4, "R1 : 0,587 s (T1 = 0,17)") +
    texte(xB + 8, (rep.Y(0.254) + rep.Y(0.587)) / 2 + 4, "marge 0,333 s", ' font-size="11"') + texte(xB - 60, box.y0 + 14, "2 920 A", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 280", d, "Courbes de R2, trait plein, et de R1, tirets, et marge au point de coordination.");
}

function visuelRXK4(conteneur, moteurApi) {
  const O = { x: 200, y: 250 };
  const k = 14;
  const plan = planRX(O, k, { x0: 60, x1: 700, y0: 20, y1: 270 });
  const bout = plan.P(ZL);
  const z1 = plan.P(ech(0.8, ZL));
  const d =
    plan.fond +
    cercleMho(plan.P, 0.8, k, 'stroke-width="2.6"') +
    TRAITS + ' stroke-width="1.4"><path d="M' + O.x + " " + O.y + "L" + f1(bout.x) + " " + f1(bout.y) + '"/></g>' +
    '<circle cx="' + f1(z1.x) + '" cy="' + f1(z1.y) + '" r="5" fill="currentColor"/>' +
    ECRITS + texte(bout.x + 8, bout.y + 4, "ZL = 12,53 Ω à 73,3°") + texte(z1.x + 10, z1.y + 14, "80 % : 10,02 Ω primaires") +
    texte(420, 200, "secondaire : 10,02 × 600 / 630", ' font-size="11"') + texte(420, 218, "= 9,55 Ω", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 290", d, "Portée de la zone 1 dans le plan R-X, puis conversion au secondaire.");
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pr-k1-temps",
      titre: "Temps d'un relais à temps inverse",
      niveau: "fondamental",
      enonce: "<p>Un relais à courbe inverse est réglé à $I_s = 200\\ \\mathrm{A}$, $T = 0{,}10$. Un défaut de $2000\\ \\mathrm{A}$ le traverse. Temps de fonctionnement du relais, en secondes ?</p>",
      valeur: tInverse(2000, 200, 0.1),
      unite: "s",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Temps $t$",
      etapes: [
        { texte: "$M = 2000/200 = 10$ ; $M^{0{,}02} = e^{0{,}02\\ln 10} = 1{,}04713$." },
        { texte: "$t = 0{,}10 \\times 0{,}14/0{,}04713 = 0{,}297\\ \\mathrm{s}$." },
        { texte: "Contrôle par l'approximation $t \\approx 7T/\\ln M = 0{,}7/2{,}303 = 0{,}304\\ \\mathrm{s}$.", note: "Le temps d'élimination ajoute l'ouverture du disjoncteur, environ $0{,}06\\ \\mathrm{s}$." },
      ],
      visuelCorrection: correctionEtapes(["M = I / Is = 2 000 / 200 = 10", "M^0,02 - 1 = 0,04713", "t = 0,10 × 0,14 / 0,04713 = 0,297 s"], "Lecture d'une courbe inverse par le calcul."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pr-k2-sensibilite",
      titre: "Seuil maximal pour la sensibilité",
      niveau: "fondamental",
      enonce:
        "<p>Le courant de défaut minimal en bout de zone, biphasé avec la source la plus faible, vaut $1615\\ \\mathrm{A}$. Avec une marge de sensibilité de $1{,}5$, quel est le seuil de phase maximal admissible, en ampères ?</p>",
      valeur: 1615 / 1.5,
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Seuil maximal $I_{s,\\max}$",
      etapes: [
        { texte: "$I_s \\le I_{k,\\min}/k_{sens} = 1615/1{,}5 = 1077\\ \\mathrm{A}$." },
        { texte: "La borne basse vient de la charge : $1{,}2 \\times 300/0{,}95 = 379\\ \\mathrm{A}$ pour R1. La fenêtre $[379\\ ;\\ 1077]\\ \\mathrm{A}$ est large : $400\\ \\mathrm{A}$ convient.", note: "Si la fenêtre se fermait, il faudrait une autre protection : retenue de tension, distance ou différentielle." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const X = (I) => 60 + (I / 1800) * 600;
        const d =
          TRAITS + ' stroke-width="1.6"><path d="M60 80H660"/></g>' +
          '<rect x="' + f1(X(379)) + '" y="66" width="' + f1(X(1077) - X(379)) + '" height="28" fill="currentColor" fill-opacity="0.15" stroke="none"/>' +
          TRAITS + ' stroke-width="2.4"><path d="M' + f1(X(300)) + " 60V100M" + f1(X(379)) + " 56V104M" + f1(X(1077)) + " 56V104M" + f1(X(1615)) + ' 60V100"/></g>' +
          ECRITS + texte(X(300) - 30, 124, "IB 300") + texte(X(379) - 16, 48, "379") + texte(X(1077) - 20, 48, "1 077") + texte(X(1615) - 40, 124, "Ik,min 1 615") +
          texte(X(430), 140, "fenêtre du seuil (grisée) : 400 A retenus") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 720 160", d, "Fenêtre du seuil entre charge et défaut minimal.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pr-k3-multiplicateur",
      titre: "Multiplicateur du relais amont",
      niveau: "intermédiaire",
      enonce:
        "<p>Au point de coordination, $2920\\ \\mathrm{A}$, le relais aval R2 fonctionne en $0{,}254\\ \\mathrm{s}$. Le relais amont R1, courbe inverse, a un seuil de $400\\ \\mathrm{A}$. Avec $\\Delta t = 0{,}3\\ \\mathrm{s}$, quel multiplicateur minimal $T_1$ faut-il, avant arrondi au pas de réglage ? Choisissez d'abord le bon courant.</p>",
      valeur: (0.254 + 0.3) / (0.14 / (Math.pow(2920 / 400, 0.02) - 1)),
      unite: "",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Multiplicateur $T_1$",
      etapes: [
        { texte: "Méthode : la marge se vérifie au courant maximal commun aux deux relais, ici $2920\\ \\mathrm{A}$, pas au bout du départ." },
        { texte: "Exigence : $t_1 \\ge 0{,}254 + 0{,}3 = 0{,}554\\ \\mathrm{s}$." },
        { texte: "$M = 2920/400 = 7{,}30$, $0{,}14/(7{,}30^{0{,}02} - 1) = 0{,}14/0{,}04056 = 3{,}452\\ \\mathrm{s}$." },
        { texte: "$T_1 \\ge 0{,}554/3{,}452 = 0{,}1605$ ; au pas de $0{,}01$, $T_1 = 0{,}17$, qui donne $0{,}587\\ \\mathrm{s}$ et une marge de $0{,}333\\ \\mathrm{s}$.", note: "Arrondir toujours vers le haut : arrondir à $0{,}16$ laisserait une marge de $0{,}298\\ \\mathrm{s}$." },
      ],
      visuelCorrection: visuelCourbesK3,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pr-k4-distance",
      titre: "Portée de zone 1 au secondaire",
      niveau: "intermédiaire",
      enonce:
        "<p>Ligne $63\\ \\mathrm{kV}$ de $30\\ \\mathrm{km}$, $\\underline{z}_1 = 0{,}12 + j0{,}40\\ \\Omega/\\mathrm{km}$. TC $600/1\\ \\mathrm{A}$, TT $63\\,000/100\\ \\mathrm{V}$. Portée de la zone 1 réglée à $80\\ \\%$, exprimée en ohms secondaires (module) ?</p>",
      valeur: 0.8 * Math.hypot(3.6, 12) * (600 / 630),
      unite: "Ω",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Portée $Z_{1,sec}$",
      etapes: [
        { texte: "$\\underline{Z}_L = 30(0{,}12 + j0{,}40) = 3{,}6 + j12\\ \\Omega$, module $12{,}53\\ \\Omega$ à $73{,}3°$." },
        { texte: "Zone 1 : $0{,}8 \\times 12{,}53 = 10{,}02\\ \\Omega$ primaires." },
        { texte: "$Z_{sec} = Z_{prim}\\,n_{TC}/n_{TT} = 10{,}02 \\times 600/630 = 9{,}55\\ \\Omega$.", note: "Erreur classique : inverser le rapport, ce qui donnerait $10{,}52\\ \\Omega$ et une zone 1 qui dépasse le poste d'en face." },
      ],
      visuelCorrection: visuelRXK4,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pr-k5-terre",
      titre: "Réglage de terre et défaut résistant",
      niveau: "avancé",
      enonce:
        "<p>Départ de la section H : $3\\ \\mathrm{km}$ de câble à $0{,}3\\ \\mu\\mathrm{F/km}$ et $10\\ \\mathrm{km}$ d'aérien à $0{,}006\\ \\mu\\mathrm{F/km}$ ; vu du bout du départ, $2\\underline{Z}_1 + \\underline{Z}_0 = 128{,}10 + j23{,}99\\ \\Omega$. Vérifiez qu'un seuil de terre de $20\\ \\mathrm{A}$ est compatible avec le courant capacitif propre, puis calculez la plus grande résistance de défaut détectée en bout de départ, en ohms.</p>",
      valeur: (Math.sqrt((3 * E / 20) ** 2 - 23.99 ** 2) - 128.1) / 3,
      unite: "Ω",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Résistance $R_{f,\\max}$",
      etapes: [
        { texte: "Courant capacitif propre au plus : $3\\omega E(3 \\times 0{,}3 + 10 \\times 0{,}006) \\times 10^{-6} = 3 \\times 314{,}16 \\times 11\\,547 \\times 0{,}96 \\times 10^{-6} = 10{,}4\\ \\mathrm{A}$." },
        { texte: "Condition : $20 \\ge 1{,}2 \\times 10{,}4 = 12{,}5\\ \\mathrm{A}$, vérifiée." },
        { texte: "Défaut détecté si $3E/|2\\underline{Z}_1 + \\underline{Z}_0 + 3R_f| \\ge 20$ : $|128{,}10 + 3R_f + j23{,}99| \\le 34\\,641/20 = 1732{,}1\\ \\Omega$." },
        { texte: "$128{,}10 + 3R_f \\le \\sqrt{1732{,}1^2 - 23{,}99^2} = 1731{,}9$, d'où $R_f \\le 534{,}6\\ \\Omega$.", note: "Avec un seuil relevé à $50\\ \\mathrm{A}$ pour un départ très câblé, on ne détecterait plus que $188\\ \\Omega$ : c'est là que la directionnelle de terre devient utile." },
      ],
      visuelCorrection: correctionEtapes(
        ["IC propre = 3 ω E (3 × 0,3 + 10 × 0,006) µF = 10,4 A → 1,2 × 10,4 = 12,5 A ≤ 20 A", "3 E / Is0 = 34 641 / 20 = 1 732,1 Ω", "128,10 + 3 Rf ≤ √(1 732,1² - 23,99²) = 1 731,9 Ω", "Rf,max = (1 731,9 - 128,1) / 3 = 534,6 Ω"],
        "Encadrement du seuil de terre et défaut résistant détecté."
      ),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "pr-k6-diagnostic",
      titre: "Déclenchement à la mise sous tension",
      niveau: "diagnostic",
      enonce:
        "<p>Après remplacement de son relais, un transformateur $20/0{,}4\\ \\mathrm{kV}$ de $1\\ \\mathrm{MVA}$ déclenche par sa protection différentielle à chaque mise sous tension à vide, environ $20\\ \\mathrm{ms}$ après la fermeture. Les essais d'isolement et de rapport sont bons. L'enregistrement montre un courant très déformé, présent d'un seul côté. Cause la plus probable ?</p>",
      options: [
        { texte: "Courant d'appel non reconnu : blocage par l'harmonique 2 désactivé ou mal réglé dans le nouveau relais", juste: true },
        { texte: "Défaut entre spires du transformateur" },
        { texte: "Couplage Dyn11 non compensé dans le relais" },
        { texte: "Pente de la caractéristique trop forte" },
      ],
      etapes: [
        { texte: "À vide, aucun courant ne sort côté basse tension : tout courant entrant est différentiel. Le courant d'appel, plusieurs fois le nominal, dépasse donc le seuil." },
        { texte: "Sa forme très déformée et unidirectionnelle contient une forte harmonique 2, souvent plus de $20\\ \\%$ ; le relais doit se bloquer sur ce critère." },
        { texte: "Un défaut entre spires est peu probable vu les essais et se produirait aussi en charge ; une compensation de couplage fausse ferait déclencher en charge, pas seulement à la mise sous tension.", note: "Vérification : lire le taux d'harmonique 2 dans l'enregistrement et le réglage de blocage, typiquement $15\\ \\%$." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const pts = [];
        for (let i = 0; i <= 300; i += 1) {
          const t = i / 300;
          const s = Math.sin(2 * Math.PI * 5 * t);
          const v = Math.max(0, s - 0.35) * Math.exp(-t * 1.2);
          pts.push([60 + t * 620, 130 - v * 150]);
        }
        const d =
          TRAITS + ' stroke-width="1.2" opacity="0.6"><path d="M60 130H690M60 20V140"/></g>' +
          '<path d="' + chemin(pts) + '" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
          ECRITS + texte(250, 40, "appel : impulsions unidirectionnelles, H2 souvent supérieure à 20 %") + texte(250, 60, "blocage si H2 / H1 > 15 % : pas de déclenchement") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 720 160", d, "Allure d'un courant d'appel de transformateur, riche en harmonique 2.");
      },
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "pr-k7-conceptuel",
      titre: "Sélectivité absolue et relative",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul : pourquoi une protection différentielle peut-elle déclencher sans temporisation tout en restant sélective, alors qu'une protection à maximum de courant a besoin d'une temporisation pour l'être ?</p>",
      motsCles: [["zone", "limite", "delimite", "tc"], ["exterieur", "aval", "hors", "dehors", "traversant"], ["temps", "temporisation", "attendre", "retard"]],
      minimum: 2,
      etapes: [
        { texte: "La différentielle compare ce qui entre et ce qui sort d'une zone limitée par ses TC : un défaut extérieur donne un courant différentiel nul. Elle ne voit que sa zone : sélectivité absolue." },
        { texte: "Le maximum de courant ne mesure qu'une amplitude : un défaut en aval, dans une autre zone, donne le même courant qu'un défaut chez lui. Il ne peut pas localiser." },
        { texte: "Seule une temporisation plus longue que celle de la protection aval lui permet de laisser agir celle-ci : sélectivité relative.", note: "Contrepartie : la différentielle n'assure aucun secours hors de sa zone." },
      ],
      visuelCorrection: correctionEtapes(
        ["différentielle : Id = I entrant + I sortant, nul pour un défaut extérieur", "sa zone est fixée par les TC : elle ne voit rien au-dehors, d'où aucune attente", "maximum de courant : même courant pour un défaut chez lui ou en aval", "il doit attendre que la protection aval agisse : sélectivité par le temps"],
        "Sélectivité absolue et sélectivité relative."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

const DESSIN_RESEAU = (() => {
  return (
    TRAITS + ' stroke-width="3"><path d="M60 70H112M136 70H392M416 70H740"/><path d="M60 170H112M136 170H520"/></g>' +
    TRAITS + ' stroke-width="6"><path d="M60 40V200"/></g>' +
    TRAITS + ' stroke-width="2"><rect x="112" y="58" width="24" height="24" rx="2"/><rect x="392" y="58" width="24" height="24" rx="2"/><rect x="112" y="158" width="24" height="24" rx="2"/></g>' +
    TRAITS + ' stroke-width="2.6"><path d="M555 82L569 96M569 82L555 96"/></g>' +
    '<g fill="currentColor" stroke="none" font-family="ui-monospace, monospace" font-size="13">' +
    '<text x="20" y="30">jeu de barres</text><text x="104" y="52">D1</text><text x="384" y="52">D2</text><text x="104" y="152">D3</text>' +
    '<text x="560" y="120">défaut</text><text x="560" y="58">tronçon B-C</text><text x="200" y="58">tronçon S-B</text><text x="200" y="158">départ 2</text></g>'
  );
})();

const VISUELS_QUIZ = [
  etapes(["fidélité : déclencher chaque fois qu'il le faut", "sécurité : ne pas déclencher quand il ne le faut pas", "seuil bas : fidélité meilleure, sécurité moindre"], "Fidélité et sécurité."),
  etapes(["t = T k / (M^α - 1) décroît quand M augmente", "plus le courant est fort, plus le relais est rapide", "d'où le nom de temps inverse"], "Temps inverse."),
  etapes(["M = 10, M^0,02 - 1 = 0,04713", "t = 0,2 × 0,14 / 0,04713", "= 0,594 s"], "Calcul d'un temps inverse."),
  etapes(["somme des trois courants de phase = 3 I0", "protection à maximum de courant résiduel", "codes 50N et 51N"], "Protection de terre."),
  etapes(["zone 1 = 80 % de |ZL|", "= 0,8 × 15", "= 12 Ω"], "Portée de zone 1."),
  etapes(["erreurs TC, TT et paramètres de ligne : 10 à 15 %", "à 100 %, la zone 1 atteindrait la ligne suivante", "80 à 85 % : jamais de dépassement du poste d'en face"], "Pourquoi la zone 1 sous-atteint volontairement."),
  etapes(["défaut sur le tronçon B-C", "D2 est le disjoncteur le plus proche en amont", "D1 secourt, D3 n'est pas concerné"], "Disjoncteur qui doit éliminer le défaut."),
  etapes(["zone différentielle limitée par ses TC", "défaut extérieur : Id nul", "aucune temporisation nécessaire"], "Sélectivité absolue."),
  etapes(["mise sous tension : courant d'appel", "riche en harmonique 2", "blocage par H2 / H1 > 15 à 20 %"], "Stabilité à la mise sous tension."),
  etapes(["IC propre = 8 × 3,26 = 26,1 A", "seuil ≥ 1,2 × 26,1", "= 31,3 A"], "Seuil de terre d'un départ câblé."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Une protection qui déclenche à tort pour l'appel de courant d'un transformateur manque de :</p>",
        options: ["sécurité", "fidélité", "sensibilité", "rapidité"],
        bonnes: [0],
        explication: "La sécurité est l'aptitude à ne pas déclencher quand il ne le faut pas ; la fidélité, à déclencher quand il le faut.",
        resume: "Fidélité et sécurité",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Un relais à temps inverse déclenche d'autant plus vite que le courant est élevé.</p>",
        reponse: true,
        explication: "$t = Tk/(M^\\alpha - 1)$ décroît quand $M = I/I_s$ augmente.",
        resume: "Temps inverse",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Courbe inverse, $T = 0{,}2$, courant égal à $10$ fois le seuil. Temps du relais, en secondes ?</p>",
        valeur: tInverse(10, 1, 0.2),
        unite: "s",
        tolerance: 0.02,
        explication: "$t = 0{,}2 \\times 0{,}14/(10^{0{,}02} - 1) = 0{,}028/0{,}04713 = 0{,}594\\ \\mathrm{s}$.",
        resume: "Calcul de temps",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Quelle protection, désignée par son principe, mesure la somme $\\underline{I}_a + \\underline{I}_b + \\underline{I}_c$ pour détecter un défaut phase-terre ?</p>",
        motsCles: [["terre", "residuel", "homopolaire", "51n", "50n"]],
        minimum: 1,
        explication: "La protection de terre à maximum de courant résiduel, $50N$ ou $51N$ ; la somme vaut $3\\underline{I}_0$.",
        resume: "Protection de terre",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Une ligne a une impédance directe de module $15\\ \\Omega$. Portée de la zone 1 réglée à $80\\ \\%$, en ohms primaires ?</p>",
        valeur: 12,
        unite: "Ω",
        tolerance: 0.02,
        explication: "$0{,}8 \\times 15 = 12\\ \\Omega$.",
        resume: "Zone 1",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Pourquoi la zone 1 d'une protection de distance ne couvre-t-elle pas $100\\ \\%$ de la ligne ?</p>",
        options: [
          "Pour qu'avec les erreurs des TC, des TT et des paramètres de ligne, elle n'atteigne jamais un défaut situé au-delà du poste d'en face",
          "Parce que l'impédance de la ligne n'est pas connue au-delà de $80\\ \\%$",
          "Pour économiser le temps de calcul du relais",
          "Parce que le dernier cinquième de la ligne est protégé par des fusibles",
        ],
        bonnes: [0],
        explication: "Une zone 1 instantanée qui dépasserait le poste d'en face déclencherait sans sélectivité pour un défaut de la ligne suivante.",
        resume: "Sous-portée de zone 1",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Le défaut est marqué d'une croix sur le tronçon B-C du départ 1. Quel disjoncteur doit l'éliminer si tout fonctionne ?</p>",
        consigne: "Cliquez sur le disjoncteur qui doit ouvrir.",
        viewBox: "0 0 800 220",
        dessin: DESSIN_RESEAU,
        zones: [
          { x: 92, y: 30, largeur: 64, hauteur: 70, etiquette: "D1" },
          { x: 372, y: 30, largeur: 64, hauteur: 70, etiquette: "D2", juste: true },
          { x: 92, y: 130, largeur: 64, hauteur: 70, etiquette: "D3" },
        ],
        explication: "D2 est le disjoncteur le plus proche en amont du défaut : il isole le seul tronçon B-C. D1 n'agit qu'en secours ; D3 est sur un autre départ.",
        resume: "Interprétation d'un schéma de zones",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Une protection différentielle doit être temporisée pour rester sélective vis-à-vis des protections voisines.</p>",
        reponse: false,
        explication: "Elle ne voit que sa zone, limitée par ses TC : un défaut extérieur donne un courant différentiel nul. Sélectivité absolue, sans temporisation.",
        resume: "Différentielle",
      },
      {
        type: "qcm",
        enonce: repere(8) + "<p>Quel critère empêche une différentielle de transformateur de déclencher à la mise sous tension ?</p>",
        options: ["Le blocage par l'harmonique 2", "Le blocage par l'harmonique 3", "Une temporisation de $1\\ \\mathrm{s}$", "La compensation du couplage"],
        bonnes: [0],
        explication: "Le courant d'appel est riche en harmonique 2 ; le relais se bloque quand $H_2/H_1$ dépasse $15$ à $20\\ \\%$.",
        resume: "Courant d'appel",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Départ $20\\ \\mathrm{kV}$ de $8\\ \\mathrm{km}$ de câble, $3{,}26\\ \\mathrm{A}$ de courant capacitif par kilomètre. Seuil de terre minimal avec une marge de $1{,}2$, en ampères ?</p>",
        valeur: 1.2 * 8 * 3.26,
        unite: "A",
        tolerance: 0.02,
        explication: "$1{,}2 \\times 8 \\times 3{,}26 = 31{,}3\\ \\mathrm{A}$ ; en dessous, le départ déclencherait pendant les défauts des autres départs.",
        resume: "Seuil de terre",
      },
    ],
    { titre: "Dix questions sur les protections des réseaux" }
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
      { categorie: "Chaîne", question: "Quels sont les maillons d'une chaîne de protection HTA ?", reponse: "TC et TT, relais, source auxiliaire ou énergie propre du relais, bobine de déclenchement, disjoncteur." },
      { categorie: "Qualités", question: "Différence entre fidélité et sécurité ?", reponse: "Fidélité : déclencher chaque fois qu'il le faut. Sécurité : ne jamais déclencher quand il ne le faut pas. Un seuil bas favorise la première au détriment de la seconde." },
      { categorie: "Zones", question: "Pourquoi les zones doivent-elles se recouvrir ?", reponse: "Pour qu'un défaut entre un TC et un disjoncteur soit vu par au moins une protection principale ; on place les TC de part et d'autre du disjoncteur." },
      { categorie: "Formule", question: "Courbe inverse normalisée ?", reponse: "$t = 0{,}14\\,T/(M^{0{,}02} - 1)$, $M = I/I_s$ ; pour $M$ grand, $t \\approx 7T/\\ln M$." },
      { categorie: "Coordination", question: "Où vérifier la marge entre deux relais en cascade ?", reponse: "Au courant maximal vu par les deux : défaut juste en aval du disjoncteur aval. Marge usuelle $0{,}3\\ \\mathrm{s}$." },
      { categorie: "Instantané", question: "Comment régler l'instantané d'un relais amont ?", reponse: "Au-dessus de $1{,}2$ à $1{,}3$ fois le défaut maximal au poste aval ; sa portée diminue quand la source faiblit." },
      { categorie: "Terre", question: "Borne basse du seuil de terre d'un départ ?", reponse: "$1{,}2$ fois son courant capacitif propre, $3\\omega C_0 L E$, environ $3{,}26\\ \\mathrm{A/km}$ de câble à $20\\ \\mathrm{kV}$ ; sinon, directionnelle $67N$." },
      { categorie: "Distance", question: "Que mesure une protection de distance pour un défaut phase-terre ?", reponse: "$\\underline{V}_a/(\\underline{I}_a + \\underline{k}_0\\,3\\underline{I}_0) = x\\,\\underline{z}_1$, avec $\\underline{k}_0 = (\\underline{z}_0 - \\underline{z}_1)/(3\\underline{z}_1)$." },
      { categorie: "Distance", question: "Zones usuelles d'une protection de distance ?", reponse: "Zone 1 : $80$ à $85\\ \\%$, instantanée ; zone 2 : au moins $120\\ \\%$, $0{,}3$ à $0{,}4\\ \\mathrm{s}$ ; zone 3 : secours éloigné, vers $1\\ \\mathrm{s}$. Pompage à bloquer." },
      { categorie: "Différentielle", question: "Pourquoi une caractéristique à pourcentage ?", reponse: "Le faux courant différentiel croît avec le courant traversant, erreurs et saturation des TC ; le seuil croît donc avec le courant de retenue." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["Is ≥ 1,2 × 250 / 0,95 = 315,8 A", "seuil retenu au pas supérieur", "vérifier ensuite Ik,min / Is ≥ 1,5"], "Borne basse du seuil de phase."),
  etapes(["défaut franc, Rf = 0 : point sur la droite de ligne", "Rf (1 + IB / IA) : déplacement horizontal vers les R positifs", "le point peut sortir de la zone 1 : sous-portée"], "Effet de la résistance de défaut."),
  etapes(["défaut extérieur : I2 = -I1", "Id = |I1 + I2| = 0", "aucune temporisation nécessaire"], "Courant différentiel d'un défaut extérieur."),
  etapes(["3 Rn = 120 Ω domine", "Ik1 ≈ 3 E / 3 Rn = E / Rn = 11 547 / 60", "= 192,5 A"], "Courant de défaut à la terre limité par la résistance de neutre."),
  etapes(["Rn fini : V0 grand, la terre se déplace", "phases saines vers √3 fois la tension simple", "isolement et parafoudres pour la tension composée"], "Surtension des phases saines."),
  etapes(["défaut aval : le disjoncteur aval émet l'ordre d'attente", "l'amont, bloqué, attend sa temporisation longue", "sans ordre reçu, l'amont déclenche après son temps court"], "Sélectivité logique."),
  etapes(["ω = 1 480 × 2π / 60 = 155,0 rad/s", "Ec = J ω² / 2 = 2 × 155,0² / 2", "= 24,0 kJ"], "Énergie cinétique d'un entraînement."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Un départ transporte au plus $250\\ \\mathrm{A}$. Avec $k_s = 1{,}2$ et $k_r = 0{,}95$, borne basse du seuil de phase, en ampères ?</p>",
        valeur: (1.2 * 250) / 0.95,
        unite: "A",
        tolerance: 0.02,
        explication: "$1{,}2 \\times 250/0{,}95 = 315{,}8\\ \\mathrm{A}$ ; on retient le pas de réglage supérieur, puis on vérifie la sensibilité.",
        resume: "Seuil de phase",
      },
      {
        type: "qcm",
        enonce: repere(1) + "<p>Cette séance. Une résistance de défaut, amplifiée par l'apport de l'autre extrémité, déplace l'impédance apparente :</p>",
        options: ["horizontalement, vers les $R$ positifs : la zone 1 sous-atteint", "verticalement, vers les $X$ négatifs", "vers l'origine : la zone 1 dépasse", "nulle part, la distance est mesurée exactement"],
        bonnes: [0],
        explication: "$\\underline{Z} = x\\underline{z}_1 + R_f(1 + I_B/I_A)$ : terme résistif ajouté, d'où sous-portée.",
        resume: "Résistance de défaut",
      },
      {
        type: "vraiFaux",
        enonce: repere(2) + "<p>Cette séance. Pour un défaut extérieur franc sans saturation des TC, le courant différentiel d'une protection $87$ est nul.</p>",
        reponse: true,
        explication: "Ce qui entre ressort : $\\underline{I}_1 + \\underline{I}_2 = 0$.",
        resume: "Défaut extérieur",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Réseau $20\\ \\mathrm{kV}$, neutre à la terre par $R_n = 60\\ \\Omega$, défaut phase-terre franc près du poste, autres impédances négligées. Courant de défaut, en ampères ?</p>",
        valeur: E / 60,
        unite: "A",
        tolerance: 0.03,
        explication: "$I_{k1} \\approx 3E/(3R_n) = 11\\,547/60 = 192{,}5\\ \\mathrm{A}$.",
        resume: "Résistance de neutre",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Cours précédent. Plus la résistance de neutre est grande, plus la tension des phases saines s'approche de la tension composée pendant un défaut à la terre.</p>",
        reponse: true,
        explication: "Avec $\\underline{Z}_0$ grand, $\\underline{V}_0$ tend vers $-\\underline{E}$ et les phases saines vers $\\sqrt3$ fois la tension simple.",
        resume: "Phases saines",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Cours Coordination et sélectivité. En sélectivité logique, un disjoncteur amont qui ne reçoit aucun ordre d'attente pendant un défaut :</p>",
        options: [
          "déclenche après sa temporisation courte, car le défaut est dans sa propre zone",
          "attend sa temporisation longue de secours",
          "ne déclenche jamais",
          "envoie un ordre d'attente à l'aval",
        ],
        bonnes: [0],
        explication: "L'absence d'ordre d'attente signifie qu'aucun appareil aval ne voit le défaut : il est entre l'amont et l'aval, et l'amont l'élimine vite.",
        resume: "Sélectivité logique",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours Convertisseurs et moteurs. Un entraînement a une inertie totale $J = 2\\ \\mathrm{kg \\cdot m^2}$ et tourne à $1480\\ \\mathrm{tr/min}$. Énergie cinétique à évacuer pour l'arrêter, en kilojoules ?</p>",
        valeur: (2 * (1480 * 2 * Math.PI / 60) ** 2) / 2 / 1000,
        unite: "kJ",
        tolerance: 0.02,
        explication: "$\\omega = 155{,}0\\ \\mathrm{rad/s}$, $E_c = J\\omega^2/2 = 24{,}0\\ \\mathrm{kJ}$, renvoyés au bus continu quand la machine fonctionne en génératrice.",
        resume: "Énergie de freinage",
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
    titre: "Où en suis-je sur les protections des réseaux ?",
  });
  if (auto) ressources.push(auto);
}
