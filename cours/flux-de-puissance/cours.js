/* ==========================================================================
   cours/flux-de-puissance/cours.js
   Flux de puissance : construction du diagramme de Fresnel d'une ligne
   courte, plan des puissances manipulable, courbe tension-puissance, profil
   de tension d'un départ et leviers de réglage, convergence du calcul exact,
   journée type du site, exercices, quiz, cartes, révision espacée et
   auto-évaluation. N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Calculs de ligne courte et de départ radial
   -------------------------------------------------------------------------- */

/** Tension composée exacte en bout de ligne courte (équation bicarrée), ou null. */
function tensionBout(U1, R, X, P, Q) {
  const a = R * P + X * Q;
  const b = X * P - R * Q;
  const B = U1 * U1 - 2 * a;
  const D = B * B - 4 * (a * a + b * b);
  if (D < 0 || B <= 0) return null;
  return Math.sqrt((B + Math.sqrt(D)) / 2);
}

/** Racine basse de l'équation bicarrée (branche instable), ou null. */
function tensionBasse(U1, R, X, P, Q) {
  const a = R * P + X * Q;
  const b = X * P - R * Q;
  const B = U1 * U1 - 2 * a;
  const D = B * B - 4 * (a * a + b * b);
  if (D < 0 || B <= 0) return null;
  const u2 = (B - Math.sqrt(D)) / 2;
  return u2 > 0 ? Math.sqrt(u2) : null;
}

/** Angle de transport (radians) pour U2 connu. */
function angleTransport(U2, R, X, P, Q) {
  const a = R * P + X * Q;
  const b = X * P - R * Q;
  return Math.atan2(b / U2, U2 + a / U2);
}

/** Pointe du nez pour une charge Q = P tan(phi) - Qc : puissance et tension. */
function pointeNez(U1, R, X, tanphi, Qc) {
  let bas = 0;
  let haut = 1e9;
  if (tensionBout(U1, R, X, 0, -Qc) === null) return { P: 0, U: 0 };
  for (let n = 0; n < 120; n += 1) {
    const P = (bas + haut) / 2;
    if (tensionBout(U1, R, X, P, P * tanphi - Qc) !== null) bas = P;
    else haut = P;
  }
  const a = R * bas + X * (bas * tanphi - Qc);
  return { P: bas, U: Math.sqrt(Math.max(0, (U1 * U1 - 2 * a) / 2)) };
}

/* Nombres complexes réduits à des objets { r, x }. */
function c(r, x) {
  return { r, x };
}
function cAdd(a, b) {
  return { r: a.r + b.r, x: a.x + b.x };
}
function cSub(a, b) {
  return { r: a.r - b.r, x: a.x - b.x };
}
function cMul(a, b) {
  return { r: a.r * b.r - a.x * b.x, x: a.r * b.x + a.x * b.r };
}
function cDiv(a, b) {
  const d = b.r * b.r + b.x * b.x;
  return { r: (a.r * b.r + a.x * b.x) / d, x: (a.x * b.r - a.r * b.x) / d };
}
function cConj(a) {
  return { r: a.r, x: -a.x };
}
function cMod(a) {
  return Math.hypot(a.r, a.x);
}

/**
 * Départ radial de la section E, valeurs réduites sur 1 MVA et 20 kV.
 * Quatre tronçons de 4 km, charges de 1 + j0,4 pu à pleine charge,
 * production en N4, gradin de condensateurs en N3.
 */
const Z_TRONCON = c((0.22 * 4) / 400, (0.35 * 4) / 400);

function balayageDepart({ v0 = 1.02, charge = 1, pv = 0, tanpv = 0, qc = 0 } = {}) {
  const n = 4;
  const s = [];
  for (let k = 0; k < n; k += 1) s.push(c(1 * charge, 0.4 * charge));
  s[3] = cSub(s[3], c(pv, pv * tanpv));
  s[2] = cSub(s[2], c(0, qc));
  let v = [c(v0, 0), c(v0, 0), c(v0, 0), c(v0, 0), c(v0, 0)];
  let J = [];
  for (let iteration = 0; iteration < 60; iteration += 1) {
    const I = s.map((sk, k) => cConj(cDiv(sk, v[k + 1])));
    J = new Array(n);
    let cumul = c(0, 0);
    for (let k = n - 1; k >= 0; k -= 1) {
      cumul = cAdd(cumul, I[k]);
      J[k] = cumul;
    }
    const nv = [c(v0, 0)];
    for (let k = 0; k < n; k += 1) nv.push(cSub(nv[k], cMul(Z_TRONCON, J[k])));
    v = nv;
  }
  const flux = J.map((j, k) => cMul(v[k], cConj(j)));
  const pertes = J.reduce((somme, j) => somme + Z_TRONCON.r * (j.r * j.r + j.x * j.x), 0);
  return { tensions: v.map(cMod), flux, pertes, source: flux[0] };
}

/** Tension réduite exacte en bout d'une impédance réduite z, source v1, charge s (pu). */
function tensionReduite(v1, z, s) {
  const r = tensionBout(v1, z.r, z.x, s.r, s.x);
  return r === null ? NaN : r;
}

/* Données du site, valeurs réduites sur 1 MVA. */
const Z_CABLE = c(0.625 / 400, 0.55 / 400);
const Z_T2 = c(0.0918, 0.2325);
const TAN_SITE = 0.42;

function formePv(h) {
  if (h <= 6 || h >= 20) return 0;
  return Math.pow(Math.sin((Math.PI * (h - 6)) / 14), 1.3);
}

function plateau(h, debut, fin, rampe) {
  if (h <= debut - rampe || h >= fin + rampe) return 0;
  if (h < debut) return (h - (debut - rampe)) / rampe;
  if (h > fin) return (fin + rampe - h) / rampe;
  return 1;
}

/** État du site à l'heure h : puissances en kW et tensions. */
function etatSite(h, { ouvre = 0, prise = 0, barres = 1.03, tanpv = 0 } = {}) {
  const pvToit = 100 * formePv(h);
  const pvCentrale = 2 * formePv(h);
  const pSite = ouvre ? 15 + 65 * plateau(h, 7, 17, 1) : 15;
  const autresP = ouvre ? 0.8 + 0.7 * plateau(h, 8, 18, 1.5) : 0.8;
  const net = c((pSite - pvToit) / 1000, (pSite * TAN_SITE - pvToit * tanpv) / 1000);
  const depart = c(autresP - pvCentrale + net.r, 0.375 * autresP + net.x);
  const vLiv = tensionReduite(barres, Z_CABLE, depart);
  const vTab = tensionReduite(vLiv * (1 + prise / 100), Z_T2, net);
  return { pvToit, pSite, pT2: net.r * 1000, qT2: net.x * 1000, vLiv, uTab: vTab * 410 };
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

function seg(a, b) {
  return "M" + f1(a.x) + " " + f1(a.y) + "L" + f1(b.x) + " " + f1(b.y);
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
  construireConstruction(racine, api);
  construirePlanPQ(racine, api);
  construireNez(racine, api);
  construireDepart(racine, api);
  construireIterations(racine, api);
  construireJournee(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #e-methodes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #i-tableau, #j-tableau"),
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
    ["#d-analogie-figure svg", 1.8],
    ["#e-ligne-figure svg", 2.0],
    ["#e-noeuds-figure svg", 2.0],
    ["#f-schema-principal svg", 2.6],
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
      id: "fp-c1-reactif",
      titre: "Puissance réactive d'une charge triphasée",
      niveau: "fondamental",
      enonce:
        "<p>Une charge triphasée équilibrée absorbe $50\\ \\mathrm{A}$ sous $400\\ \\mathrm{V}$ composés avec $\\cos\\varphi = 0{,}8$ inductif. Puissance réactive absorbée, en kilovars ?</p>",
      valeur: (Math.sqrt(3) * 400 * 50 * 0.6) / 1000,
      unite: "kvar",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Puissance réactive $Q$",
      etapes: [
        { texte: "$Q = \\sqrt3\\,U I\\sin\\varphi$, avec $\\sin\\varphi = \\sqrt{1 - 0{,}8^2} = 0{,}6$." },
        { texte: "$Q = 1{,}732 \\times 400 \\times 50 \\times 0{,}6 = 20\\,785\\ \\mathrm{var}$, soit $20{,}78\\ \\mathrm{kvar}$." },
        { texte: "Inductive en convention récepteur : $Q > 0$.", note: "$P = 27{,}71\\ \\mathrm{kW}$ et $S = 34{,}64\\ \\mathrm{kVA}$ : $P^2 + Q^2 = S^2$." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const d =
          "<defs>" + marqueur("fp-c1-fl") + "</defs>" +
          TRAITS + ' stroke-width="2.4"><path d="M60 180H340" marker-end="url(#fp-c1-fl)" style="stroke: var(--serie-1)"/>' +
          '<path d="M340 180V40" marker-end="url(#fp-c1-fl)" style="stroke: var(--serie-3)"/>' +
          '<path d="M60 180L340 40" stroke-dasharray="8 5" marker-end="url(#fp-c1-fl)"/></g>' +
          ECRITS + texte(150, 202, "P = 27,71 kW") + texte(352, 116, "Q = 20,78 kvar") + texte(120, 96, "S = 34,64 kVA") +
          texte(96, 172, "φ") + texte(420, 60, "sin φ = 0,6") + texte(420, 80, "Q = √3 × 400 × 50 × 0,6") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 640 220", d, "Triangle des puissances : P en bleu, Q en vert, S en tirets.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "fp-c2-pertes",
      titre: "Pertes Joule dans une ligne triphasée",
      niveau: "fondamental",
      enonce: "<p>Une ligne triphasée de résistance $0{,}5\\ \\Omega$ par phase est parcourue par un courant de ligne de $100\\ \\mathrm{A}$. Pertes Joule totales, en kilowatts ?</p>",
      valeur: 15,
      unite: "kW",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Pertes $\\Delta P$",
      etapes: [
        { texte: "Chaque phase dissipe $RI^2 = 0{,}5 \\times 100^2 = 5000\\ \\mathrm{W}$." },
        { texte: "Trois phases : $\\Delta P = 3RI^2 = 15\\ \\mathrm{kW}$.", note: "Oublier le facteur 3 est l'erreur la plus courante ; en valeurs réduites, il disparaît." },
      ],
      visuelCorrection: correctionEtapes(["par phase : R I² = 0,5 × 100² = 5 000 W", "trois phases : ΔP = 3 R I² = 15 000 W", "ΔP = 15 kW"], "Pertes d'une ligne triphasée."),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "fp-c3-signe",
      titre: "Chute de tension en valeurs réduites",
      niveau: "fondamental",
      enonce:
        "<p>Une impédance $r + jx = 0{,}01 + j0{,}02$ pu relie une source à un nœud qui <strong>produit</strong> $1$ pu de puissance active, sans réactif. Que fait la tension du nœud par rapport à la source ?</p>",
      options: [
        { texte: "Elle monte d'environ $1\\ \\%$", juste: true },
        { texte: "Elle baisse d'environ $1\\ \\%$" },
        { texte: "Elle monte d'environ $2\\ \\%$" },
        { texte: "Elle ne change pas, faute de réactif" },
      ],
      etapes: [
        { texte: "Le flux de la source vers le nœud vaut $p = -1$ pu, puisque le nœud produit, et $q = 0$." },
        { texte: "$\\Delta v \\approx rp + xq = 0{,}01 \\times (-1) + 0 = -0{,}01$ pu." },
        { texte: "Une chute négative est une élévation : la tension du nœud dépasse celle de la source d'environ $1\\ \\%$.", note: "C'est le mécanisme des surtensions sur les départs à forte production photovoltaïque." },
      ],
      visuelCorrection: correctionEtapes(["p = -1 pu (production), q = 0", "Δv ≈ r p + x q = 0,01 × (-1) = -0,01 pu", "chute négative : la tension monte de 1 %"], "Signe d'une production dans la chute de tension."),
    })
  );
}

/* --------------------------------------------------------------------------
   D. Construction pas à pas du diagramme de Fresnel (lecteur)
   -------------------------------------------------------------------------- */

const LIGNE_H = { R: 2.64, X: 4.2, U1: 20500, P: 4e6, Q: 2e6 };
const U2_H = tensionBout(LIGNE_H.U1, LIGNE_H.R, LIGNE_H.X, LIGNE_H.P, LIGNE_H.Q);

const ETAPES_CONSTRUCTION = [
  "Étape 1 : tension V2 en bout, référence des phases",
  "Étape 2 : courant I en retard de φ2, composantes Ia et Ir",
  "Étape 3 : chute R I, parallèle au courant",
  "Étape 4 : chute jX I, en avance de 90° sur le courant",
  "Étape 5 : projections longitudinale et transversale de la chute",
  "Étape 6 : tension V1 au départ et angle de transport δ",
];

function construireConstruction(racine, api) {
  const conteneur = racine.querySelector("#d-construction-vivant");
  if (!conteneur) return;
  const V2 = U2_H / Math.sqrt(3);
  const I = Math.hypot(LIGNE_H.P, LIGNE_H.Q) / (Math.sqrt(3) * U2_H);
  const phi = Math.atan2(LIGNE_H.Q, LIGNE_H.P);
  const O = { x: 80, y: 250 };
  const echelle = 440 / V2;
  const k = 8;
  const P2 = { x: O.x + V2 * echelle, y: O.y };
  const ri = { x: LIGNE_H.R * I * Math.cos(-phi), y: LIGNE_H.R * I * Math.sin(-phi) };
  const xi = { x: -LIGNE_H.X * I * Math.sin(-phi), y: LIGNE_H.X * I * Math.cos(-phi) };
  const P3 = { x: P2.x + ri.x * k * echelle, y: P2.y - ri.y * k * echelle };
  const P4 = { x: P3.x + xi.x * k * echelle, y: P3.y - xi.y * k * echelle };
  const longi = ri.x + xi.x;
  const trans = ri.y + xi.y;
  const PL = { x: P2.x + longi * k * echelle, y: O.y };
  const LI = 150;
  const Pi = { x: O.x + LI * Math.cos(phi), y: O.y + LI * Math.sin(phi) };
  const Pia = { x: O.x + LI * Math.cos(phi), y: O.y };

  const svg = svgEl("svg", {
    viewBox: "0 0 800 360",
    role: "img",
    "aria-label": "Construction du diagramme de Fresnel de la ligne courte : V2, courant, chutes R I et jX I, projections, V1 et angle delta",
  });
  svg.innerHTML =
    "<defs>" + marqueur("d-co-fl") + "</defs>" +
    TRAITS + ' stroke-width="1" opacity="0.45"><path d="M40 ' + O.y + 'H740"/></g>' +
    '<path data-role="v2" fill="none" stroke="currentColor" stroke-width="3.2" marker-end="url(#d-co-fl)"/>' +
    '<path data-role="i" fill="none" stroke="currentColor" stroke-width="1.6" marker-end="url(#d-co-fl)"/>' +
    '<path data-role="comp" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="4 4"/>' +
    '<path data-role="ri" fill="none" stroke-width="2.6" marker-end="url(#d-co-fl)" style="stroke: var(--serie-1)"/>' +
    '<path data-role="xi" fill="none" stroke-width="2.6" marker-end="url(#d-co-fl)" style="stroke: var(--serie-3)"/>' +
    '<path data-role="proj" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 4"/>' +
    '<path data-role="v1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="9 5" marker-end="url(#d-co-fl)"/>' +
    '<path data-role="arc" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
    ECRITS +
    '<text data-role="etape" x="40" y="28" font-weight="600"></text>' +
    texte(40, 48, "chutes agrandies 8 fois ; courant tracé à une échelle propre", ' font-size="11"') +
    '<text data-role="tv2">V2</text><text data-role="ti">I</text><text data-role="tia" font-size="11">Ia</text><text data-role="tir" font-size="11">Ir</text>' +
    '<text data-role="tri" font-size="11">R I</text><text data-role="txi" font-size="11">jX I</text>' +
    '<text data-role="tlo" font-size="11">longitudinale</text><text data-role="ttr" font-size="11">transversale</text>' +
    '<text data-role="tv1" font-weight="600">V1</text><text data-role="td" font-size="11">δ</text><text data-role="tphi" font-size="11">φ2</text>' +
    texte(40, 344, "référence : V2 sur l'axe horizontal ; angles comptés positivement dans le sens trigonométrique", ' font-size="10.5"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const pose = (nom, x, y, visible) => {
    const el = role(nom);
    el.setAttribute("x", f1(x));
    el.setAttribute("y", f1(y));
    el.setAttribute("opacity", visible ? "1" : "0");
  };
  const partiel = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const borne = (t) => Math.max(0, Math.min(1, t));

  const valeurs = api.sim.valeurs("#d-construction-valeurs", [
    { id: "etape", libelle: "Étape", decimales: 0 },
    { id: "v2", libelle: "V2 par phase", unite: "V", decimales: 0 },
    { id: "i", libelle: "Courant I", unite: "A", decimales: 1 },
    { id: "ri", libelle: "R I", unite: "V", decimales: 1 },
    { id: "xi", libelle: "X I", unite: "V", decimales: 1 },
    { id: "lo", libelle: "Chute longitudinale", unite: "V", decimales: 1 },
    { id: "tr", libelle: "Chute transversale", unite: "V", decimales: 1 },
    { id: "v1", libelle: "V1 par phase", unite: "V", decimales: 0 },
    { id: "d", libelle: "Angle δ vrai", unite: "°", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(p) {
    const t1 = borne(p);
    const t2 = borne(p - 1);
    const t3 = borne(p - 2);
    const t4 = borne(p - 3);
    const t5 = borne(p - 4);
    const t6 = borne(p - 5);
    const n = Math.min(6, Math.max(1, Math.ceil(p - 1e-9)));
    role("etape").textContent = ETAPES_CONSTRUCTION[n - 1];
    role("v2").setAttribute("d", t1 > 0 ? seg(O, partiel(O, P2, t1)) : "");
    role("i").setAttribute("d", t2 > 0 ? seg(O, partiel(O, Pi, t2)) : "");
    role("comp").setAttribute("d", t2 >= 1 ? seg(O, Pia) + seg(Pia, Pi) : "");
    role("ri").setAttribute("d", t3 > 0 ? seg(P2, partiel(P2, P3, t3)) : "");
    role("xi").setAttribute("d", t4 > 0 ? seg(P3, partiel(P3, P4, t4)) : "");
    role("proj").setAttribute("d", t5 > 0 ? seg(P2, partiel(P2, PL, t5)) + (t5 >= 1 ? seg(PL, P4) : "") : "");
    role("v1").setAttribute("d", t6 > 0 ? seg(O, partiel(O, P4, t6)) : "");
    const angle = Math.atan2(O.y - P4.y, P4.x - O.x);
    const ra = 120;
    role("arc").setAttribute(
      "d",
      t6 >= 1 ? "M" + (O.x + ra) + " " + O.y + "A" + ra + " " + ra + " 0 0 0 " + f1(O.x + ra * Math.cos(angle)) + " " + f1(O.y - ra * Math.sin(angle)) : ""
    );
    pose("tv2", O.x + 200, O.y + 20, t1 >= 1);
    pose("ti", Pi.x + 8, Pi.y + 4, t2 >= 1);
    pose("tia", O.x + 95, O.y + 16, t2 >= 1);
    pose("tir", Pia.x + 6, (Pia.y + Pi.y) / 2 + 4, t2 >= 1);
    pose("tphi", O.x + 50, O.y + 13, t2 >= 1);
    pose("tri", (P2.x + P3.x) / 2 - 8, (P2.y + P3.y) / 2 + 22, t3 >= 1);
    pose("txi", (P3.x + P4.x) / 2 + 10, (P3.y + P4.y) / 2, t4 >= 1);
    pose("tlo", P2.x + 20, O.y - 8, t5 >= 1);
    pose("ttr", PL.x + 6, (PL.y + P4.y) / 2, t5 >= 1);
    pose("tv1", (O.x + P4.x) / 2 - 30, (O.y + P4.y) / 2 - 12, t6 >= 1);
    pose("td", O.x + ra + 8, O.y - 10, t6 >= 1);
    if (valeurs) {
      valeurs.maj({
        etape: n,
        v2: V2,
        i: I,
        ri: LIGNE_H.R * I,
        xi: LIGNE_H.X * I,
        lo: longi,
        tr: trans,
        v1: Math.hypot(V2 + longi, trans),
        d: (Math.atan2(trans, V2 + longi) * 180) / Math.PI,
      });
    }
  }

  const lecteur = api.sim.lecteur("#d-construction-lecteur", {
    de: 0,
    a: 6,
    duree: 14,
    boucle: false,
    auto: false,
    libelle: "Construction du diagramme de Fresnel",
    rappel: (valeur) => rendre(valeur),
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(api.mouvementReduit ? 6 : 1);
  } else {
    rendre(6);
  }
}

/* --------------------------------------------------------------------------
   E. Plan des puissances et diagramme de Fresnel (poignée, curseurs)
   -------------------------------------------------------------------------- */

function construirePlanPQ(racine, api) {
  const conteneur = racine.querySelector("#e-pq-vivant");
  if (!conteneur) return;
  const boite = { x: 30, y: 50, largeur: 300, hauteur: 300 };
  const PMAX = 6;
  const O = { x: 420, y: 230 };
  const LV2 = 340;
  const U2 = 20000;
  const V2 = U2 / Math.sqrt(3);

  const svg = svgEl("svg", {
    viewBox: "0 0 900 380",
    role: "img",
    "aria-label": "Plan des puissances reçues avec un point déplaçable et diagramme de Fresnel de la ligne courte correspondant",
  });
  let grille = "";
  for (let k = -6; k <= 6; k += 2) {
    const x = boite.x + ((k + PMAX) / (2 * PMAX)) * boite.largeur;
    const y = boite.y + ((PMAX - k) / (2 * PMAX)) * boite.hauteur;
    grille += '<path d="M' + f1(x) + " " + boite.y + "V" + (boite.y + boite.hauteur) + '"/>';
    grille += '<path d="M' + boite.x + " " + f1(y) + "H" + (boite.x + boite.largeur) + '"/>';
  }
  const cx = boite.x + boite.largeur / 2;
  const cy = boite.y + boite.hauteur / 2;
  svg.innerHTML =
    "<defs>" + marqueur("e-pq-fl") + "</defs>" +
    TRAITS + ' stroke-width="0.8" opacity="0.25">' + grille + "</g>" +
    TRAITS + ' stroke-width="1.6"><rect x="' + boite.x + '" y="' + boite.y + '" width="' + boite.largeur + '" height="' + boite.hauteur + '" rx="4"/>' +
    '<path d="M' + boite.x + " " + cy + "H" + (boite.x + boite.largeur) + '"/><path d="M' + cx + " " + boite.y + "V" + (boite.y + boite.hauteur) + '"/></g>' +
    TRAITS + ' stroke-width="1" opacity="0.45"><path d="M380 ' + O.y + 'H880"/></g>' +
    '<path data-role="v2" fill="none" stroke="currentColor" stroke-width="3.2" marker-end="url(#e-pq-fl)"/>' +
    '<path data-role="ri" fill="none" stroke-width="2.6" marker-end="url(#e-pq-fl)" style="stroke: var(--serie-1)"/>' +
    '<path data-role="xi" fill="none" stroke-width="2.6" marker-end="url(#e-pq-fl)" style="stroke: var(--serie-3)"/>' +
    '<path data-role="v1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="9 5" marker-end="url(#e-pq-fl)"/>' +
    ECRITS +
    texte(boite.x, 30, "plan des puissances reçues au nœud 2", ' font-weight="600"') +
    texte(boite.x + boite.largeur - 70, cy - 8, "P2 (MW)", ' font-size="11"') +
    texte(cx + 6, boite.y + 14, "Q2 (Mvar)", ' font-size="11"') +
    texte(boite.x + 4, boite.y + boite.hauteur - 8, "-6", ' font-size="10.5"') +
    texte(boite.x + boite.largeur - 14, boite.y + boite.hauteur - 8, "6", ' font-size="10.5"') +
    texte(boite.x + 6, boite.y + 14, "production", ' font-size="10.5"') +
    texte(boite.x + boite.largeur - 82, boite.y + 14, "consommation", ' font-size="10.5"') +
    texte(380, 30, "diagramme de Fresnel par phase, V2 = 20 kV / √3 en référence", ' font-weight="600"') +
    '<text data-role="agr" x="380" y="50" font-size="11"></text>' +
    '<text data-role="tv2">V2</text><text data-role="tri" font-size="11">R I</text><text data-role="txi" font-size="11">jX I</text><text data-role="tv1" font-weight="600">V1</text>' +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-pq-valeurs", [
    { id: "p", libelle: "P2", unite: "MW", decimales: 2 },
    { id: "q", libelle: "Q2", unite: "Mvar", decimales: 2 },
    { id: "u1", libelle: "U1 nécessaire", unite: "kV", decimales: 3 },
    { id: "du", libelle: "U1 - U2 exact", unite: "V", decimales: 0 },
    { id: "dua", libelle: "(RP + XQ)/U2", unite: "V", decimales: 0 },
    { id: "d", libelle: "Angle δ", unite: "°", decimales: 2 },
    { id: "i", libelle: "Courant", unite: "A", decimales: 1 },
    { id: "dp", libelle: "Pertes ΔP", unite: "kW", decimales: 1 },
    { id: "dq", libelle: "Pertes ΔQ", unite: "kvar", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { P: 4, Q: 2, km: 12, rx: 0.63 };

  function rendre() {
    const X = 0.35 * etat.km;
    const R = etat.rx * X;
    const P = etat.P * 1e6;
    const Q = etat.Q * 1e6;
    const Ic = { r: P / (Math.sqrt(3) * U2), x: -Q / (Math.sqrt(3) * U2) };
    const ri = { r: R * Ic.r, x: R * Ic.x };
    const xi = { r: -X * Ic.x, x: X * Ic.r };
    const chute = Math.hypot(ri.r + xi.r, ri.x + xi.x);
    const echelle = LV2 / V2;
    const k = chute > 0 ? Math.max(1, Math.min(8, 170 / (chute * echelle))) : 8;
    const P2 = { x: O.x + LV2, y: O.y };
    const P3 = { x: P2.x + ri.r * k * echelle, y: P2.y - ri.x * k * echelle };
    const P4 = { x: P3.x + xi.r * k * echelle, y: P3.y - xi.x * k * echelle };
    role("v2").setAttribute("d", seg(O, P2));
    role("ri").setAttribute("d", chute > 1 ? seg(P2, P3) : "");
    role("xi").setAttribute("d", chute > 1 ? seg(P3, P4) : "");
    role("v1").setAttribute("d", seg(O, P4));
    role("agr").textContent = "chutes agrandies " + nb(api, k, 1) + " fois ; angle dessiné exagéré d'autant";
    const poser = (nom, x, y, vis = true) => {
      const el = role(nom);
      el.setAttribute("x", f1(x));
      el.setAttribute("y", f1(y));
      el.setAttribute("opacity", vis ? "1" : "0");
    };
    poser("tv2", O.x + 120, O.y + 20);
    poser("tri", (P2.x + P3.x) / 2 + 6, (P2.y + P3.y) / 2 + (P3.y > P2.y ? 18 : -8), chute > 1);
    poser("txi", (P3.x + P4.x) / 2 + 8, (P3.y + P4.y) / 2 + 4, chute > 1);
    poser("tv1", (O.x + P4.x) / 2 - 20, (O.y + P4.y) / 2 + (P4.y < O.y ? -10 : 20));
    const a = R * P + X * Q;
    const b = X * P - R * Q;
    const U1 = Math.hypot(U2 + a / U2, b / U2);
    const pertes = (P * P + Q * Q) / (U2 * U2);
    if (valeurs) {
      valeurs.maj({
        p: etat.P,
        q: etat.Q,
        u1: U1 / 1000,
        du: U1 - U2,
        dua: a / U2,
        d: (Math.atan2(b / U2, U2 + a / U2) * 180) / Math.PI,
        i: Math.hypot(P, Q) / (Math.sqrt(3) * U2),
        dp: (R * pertes) / 1000,
        dq: (X * pertes) / 1000,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-pq-curseurs",
    [
      { id: "km", libelle: "Longueur de la ligne", min: 1, max: 40, pas: 1, valeur: 12, unite: "km" },
      { id: "rx", libelle: "Rapport R/X de la ligne", min: 0.1, max: 1.5, pas: 0.01, valeur: 0.63, unite: "" },
    ],
    (lues) => {
      etat.km = lues.km;
      etat.rx = lues.rx;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "zone",
    boite,
    valeur: {
      x: boite.x + ((etat.P + PMAX) / (2 * PMAX)) * boite.largeur,
      y: boite.y + ((PMAX - etat.Q) / (2 * PMAX)) * boite.hauteur,
    },
    pas: 2.5,
    libelle: "Point de fonctionnement de la charge dans le plan P2, Q2",
    rappel: (mesure) => {
      etat.P = -PMAX + 2 * PMAX * mesure.u;
      etat.Q = PMAX - 2 * PMAX * mesure.v;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Courbe tension-puissance (poignée sur l'axe, curseurs)
   -------------------------------------------------------------------------- */

function construireNez(racine, api) {
  const conteneur = racine.querySelector("#e-nez-vivant");
  if (!conteneur) return;
  const B = { x0: 70, x1: 720, y0: 30, y1: 330 };
  const PMAXA = 30;
  const UMAXA = 24;
  const U1 = 20500;
  const vx = (p) => B.x0 + (p / PMAXA) * (B.x1 - B.x0);
  const vy = (u) => B.y1 - (u / UMAXA) * (B.y1 - B.y0);
  const idClip = api.util.identifiant("nez-clip");

  const svg = svgEl("svg", {
    viewBox: "0 0 760 400",
    role: "img",
    "aria-label": "Courbe tension-puissance d'une ligne HTA : branche stable, branche instable, pointe du nez et point de fonctionnement choisi par une poignée",
  });
  let grad = "";
  let ecr = "";
  for (let p = 0; p <= PMAXA; p += 5) {
    grad += '<path d="M' + f1(vx(p)) + " " + B.y1 + "v6" + '"/>';
    ecr += texte(vx(p) - 6, B.y1 + 20, String(p), ' font-size="10.5"');
  }
  for (let u = 0; u <= UMAXA; u += 4) {
    grad += '<path d="M' + B.x0 + " " + f1(vy(u)) + "h-6" + '"/>';
    ecr += texte(B.x0 - 30, vy(u) + 4, String(u), ' font-size="10.5"');
  }
  svg.innerHTML =
    '<defs><clipPath id="' + idClip + '"><rect x="' + B.x0 + '" y="' + B.y0 + '" width="' + (B.x1 - B.x0) + '" height="' + (B.y1 - B.y0) + '"/></clipPath></defs>' +
    TRAITS + ' stroke-width="1.4"><path d="M' + B.x0 + " " + B.y0 + "V" + B.y1 + "H" + B.x1 + '"/>' + grad + "</g>" +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="2 4"><path d="M' + B.x0 + " " + f1(vy(19)) + "H" + B.x1 + '"/></g>' +
    TRAITS + ' stroke-width="1" opacity="0.5"><path d="M' + B.x0 + " 360H" + B.x1 + '"/></g>' +
    '<g clip-path="url(#' + idClip + ')">' +
    '<path data-role="haut" fill="none" stroke-width="2.6" style="stroke: var(--serie-1)"/>' +
    '<path data-role="bas" fill="none" stroke-width="2" stroke-dasharray="7 5" style="stroke: var(--serie-1)"/>' +
    '<path data-role="guide" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="4 4"/>' +
    "</g>" +
    '<circle data-role="nez" r="6" fill="currentColor"/>' +
    '<circle data-role="point" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
    ECRITS + ecr +
    texte(B.x1 - 120, B.y1 - 8, "P2 (MW)", ' font-size="11"') +
    texte(B.x0 + 6, B.y0 + 12, "U2 (kV)", ' font-size="11"') +
    texte(B.x1 - 150, vy(19) - 6, "19 kV, soit -5 %", ' font-size="10.5"') +
    texte(B.x0, 388, "poignée : puissance demandée par la charge", ' font-size="10.5"') +
    '<text data-role="tnez" font-size="11">pointe du nez</text>' +
    '<text data-role="alerte" x="380" y="60" font-size="12" font-weight="600"></text>' +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-nez-valeurs", [
    { id: "p", libelle: "Puissance demandée", unite: "MW", decimales: 2 },
    { id: "u2", libelle: "U2 au point de fonctionnement", unite: "kV", decimales: 2 },
    { id: "d", libelle: "Angle δ", unite: "°", decimales: 1 },
    { id: "pn", libelle: "Pointe du nez", unite: "MW", decimales: 2 },
    { id: "un", libelle: "Tension à la pointe", unite: "kV", decimales: 2 },
    { id: "p19", libelle: "U2 = 19 kV atteint à", unite: "MW", decimales: 2 },
    { id: "u0", libelle: "U2 à vide", unite: "kV", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { P: 4, km: 30, tan: 0.5, qc: 0 };

  function rendre() {
    const R = 0.22 * etat.km;
    const X = 0.35 * etat.km;
    const Qc = etat.qc * 1e6;
    const nez = pointeNez(U1, R, X, etat.tan, Qc);
    const N = 160;
    let haut = "";
    let bas = "";
    for (let i = 0; i <= N; i += 1) {
      const P = (nez.P * i) / N;
      const Q = P * etat.tan - Qc;
      const uh = tensionBout(U1, R, X, P, Q);
      const ub = tensionBasse(U1, R, X, P, Q);
      if (uh !== null) haut += (haut ? "L" : "M") + f1(vx(P / 1e6)) + " " + f1(vy(uh / 1000));
      if (ub !== null) bas += (bas ? "L" : "M") + f1(vx(P / 1e6)) + " " + f1(vy(ub / 1000));
    }
    role("haut").setAttribute("d", haut);
    role("bas").setAttribute("d", bas);
    const nezVisible = nez.P / 1e6 <= PMAXA;
    role("nez").setAttribute("cx", f1(vx(Math.min(PMAXA, nez.P / 1e6))));
    role("nez").setAttribute("cy", f1(vy(nez.U / 1000)));
    role("nez").setAttribute("opacity", nezVisible ? "1" : "0");
    const tn = role("tnez");
    tn.setAttribute("x", f1(Math.min(B.x1 - 90, vx(nez.P / 1e6) + 10)));
    tn.setAttribute("y", f1(vy(nez.U / 1000) + 4));
    tn.setAttribute("opacity", nezVisible ? "1" : "0");

    const P = etat.P * 1e6;
    const Q = P * etat.tan - Qc;
    const u2 = tensionBout(U1, R, X, P, Q);
    const point = role("point");
    if (u2 !== null) {
      point.setAttribute("cx", f1(vx(etat.P)));
      point.setAttribute("cy", f1(vy(u2 / 1000)));
      point.setAttribute("opacity", "1");
      role("guide").setAttribute("d", "M" + f1(vx(etat.P)) + " " + B.y1 + "V" + f1(vy(u2 / 1000)) + "H" + B.x0);
      role("alerte").textContent = "";
    } else {
      point.setAttribute("opacity", "0");
      role("guide").setAttribute("d", "M" + f1(vx(etat.P)) + " " + B.y1 + "V" + B.y0);
      role("alerte").textContent = "aucun régime permanent : effondrement de tension";
    }
    let p19 = NaN;
    const u0 = tensionBout(U1, R, X, 0, -Qc);
    if (u0 !== null && u0 > 19000) {
      let a = 0;
      let b = nez.P;
      for (let n = 0; n < 80; n += 1) {
        const m = (a + b) / 2;
        const um = tensionBout(U1, R, X, m, m * etat.tan - Qc);
        if (um !== null && um > 19000) a = m;
        else b = m;
      }
      p19 = a / 1e6;
    } else if (u0 !== null) {
      p19 = 0;
    }
    if (valeurs) {
      valeurs.maj({
        p: etat.P,
        u2: u2 === null ? NaN : u2 / 1000,
        d: u2 === null ? NaN : (angleTransport(u2, R, X, P, Q) * 180) / Math.PI,
        pn: nez.P / 1e6,
        un: nez.U / 1000,
        p19,
        u0: u0 === null ? NaN : u0 / 1000,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-nez-curseurs",
    [
      { id: "km", libelle: "Longueur de la ligne", min: 5, max: 60, pas: 1, valeur: 30, unite: "km" },
      { id: "tan", libelle: "Tangente φ de la charge", min: -0.3, max: 0.8, pas: 0.01, valeur: 0.5, unite: "" },
      { id: "qc", libelle: "Compensation réactive en bout", min: 0, max: 10, pas: 0.5, valeur: 0, unite: "Mvar" },
    ],
    (lues) => {
      etat.km = lues.km;
      etat.tan = lues.tan;
      etat.qc = lues.qc;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: B.x0, y: 360 },
    a: { x: B.x1, y: 360 },
    min: 0,
    max: PMAXA,
    pas: 0.1,
    valeur: etat.P,
    unite: "MW",
    libelle: "Puissance active demandée par la charge",
    rappel: (mesure) => {
      etat.P = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Profil de tension d'un départ radial et leviers (curseurs)
   -------------------------------------------------------------------------- */

function construireDepart(racine, api) {
  const conteneur = racine.querySelector("#e-depart-vivant");
  if (!conteneur) return;
  const xs = [80, 240, 400, 560, 720];
  const yL = 80;
  const G = { y0: 170, y1: 380, vmin: 0.93, vmax: 1.07 };
  const vy = (v) => G.y1 - ((v - G.vmin) / (G.vmax - G.vmin)) * (G.y1 - G.y0);

  const svg = svgEl("svg", {
    viewBox: "0 0 820 420",
    role: "img",
    "aria-label": "Départ HTA à quatre tronçons avec production en bout et gradin de condensateurs, flux actifs et profil de tension dans la plage de plus ou moins 5 %",
  });
  let unif = '<path d="M' + xs[0] + " " + (yL - 30) + "V" + (yL + 30) + '" stroke-width="5"/>';
  unif += '<path d="M' + xs[0] + " " + yL + "H" + xs[4] + '"/>';
  for (let k = 1; k <= 4; k += 1) {
    unif += '<circle cx="' + xs[k] + '" cy="' + yL + '" r="4" fill="currentColor"/>';
    unif += '<path d="M' + xs[k] + " " + yL + "V" + (yL + 26) + '"/><path d="M' + (xs[k] - 9) + " " + (yL + 26) + "h18l-9 14Z" + '"/>';
  }
  unif += '<path d="M' + (xs[3] + 30) + " " + yL + "V" + (yL + 22) + '"/><path d="M' + (xs[3] + 20) + " " + (yL + 22) + "h20M" + (xs[3] + 20) + " " + (yL + 28) + "h20" + '" stroke-width="2.6"/>';
  unif += '<path d="M' + xs[4] + " " + yL + "H" + (xs[4] + 50) + "V" + (yL + 14) + '"/><rect x="' + (xs[4] + 36) + '" y="' + (yL + 14) + '" width="28" height="24" rx="2"/><path d="M' + (xs[4] + 38) + " " + (yL + 36) + "l24-20" + '" stroke-width="1.2"/>';
  let grille = "";
  for (const v of [0.95, 1.0, 1.05]) {
    grille += '<path d="M' + xs[0] + " " + f1(vy(v)) + "H" + xs[4] + '"' + (v === 1 ? ' opacity="0.4"' : ' stroke-dasharray="7 5"') + "/>";
  }
  let ecr = "";
  ecr += texte(xs[0] - 50, yL - 38, "poste source", ' font-size="11"');
  for (let k = 1; k <= 4; k += 1) ecr += texte(xs[k] - 10, yL - 14, "N" + k, ' font-size="11"');
  ecr += texte(xs[3] + 44, yL + 30, "C", ' font-size="11"');
  ecr += texte(xs[4] + 70, yL + 30, "PV", ' font-size="11"');
  for (const v of [0.95, 1.0, 1.05]) ecr += texte(14, vy(v) + 4, nb(api, v, 2), ' font-size="10.5"');
  for (let k = 0; k <= 4; k += 1) ecr += texte(xs[k] - 10, G.y1 + 20, String(k * 4), ' font-size="10.5"');
  ecr += texte(xs[4] + 16, G.y1 + 20, "km", ' font-size="10.5"');
  ecr += texte(xs[0], G.y0 - 12, "tension en pu de 20 kV ; plage supposée de ±5 % entre les tirets", ' font-size="11"');
  svg.innerHTML =
    "<defs>" + marqueur("e-de-fl") + "</defs>" +
    TRAITS + ' stroke-width="2">' + unif + "</g>" +
    TRAITS + ' stroke-width="1.2">' + grille + '<path d="M' + xs[0] + " " + G.y0 + "V" + G.y1 + "H" + xs[4] + '"/></g>' +
    '<g data-role="fleches" fill="none" stroke="currentColor" stroke-linecap="round"></g>' +
    '<path data-role="profil" fill="none" stroke-width="2.6" style="stroke: var(--serie-1)"/>' +
    '<g data-role="points"></g>' +
    ECRITS + ecr + '<g data-role="flux-textes" font-size="10.5"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-depart-valeurs", [
    { id: "v4", libelle: "Tension en N4", unite: "pu", decimales: 4 },
    { id: "vmin", libelle: "Tension minimale", unite: "pu", decimales: 4 },
    { id: "vmax", libelle: "Tension maximale", unite: "pu", decimales: 4 },
    { id: "pertes", libelle: "Pertes du départ", unite: "kW", decimales: 1 },
    { id: "ps", libelle: "P fournie par le poste source", unite: "MW", decimales: 3 },
    { id: "qs", libelle: "Q fournie par le poste source", unite: "Mvar", decimales: 3 },
    { id: "hors", libelle: "Nœuds hors plage", decimales: 0 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(lues) {
    const r = balayageDepart({ v0: lues.v0, charge: lues.charge / 100, pv: lues.pv, tanpv: lues.tanpv, qc: lues.qc });
    const pts = r.tensions.map((v, k) => ({ x: xs[k], y: vy(v), v }));
    role("profil").setAttribute("d", pts.map((p, k) => (k ? "L" : "M") + f1(p.x) + " " + f1(Math.max(G.y0 - 10, Math.min(G.y1 + 10, p.y)))).join(""));
    let points = "";
    let hors = 0;
    pts.forEach((p, k) => {
      const y = Math.max(G.y0 - 10, Math.min(G.y1 + 10, p.y));
      const dehors = p.v > 1.05 + 1e-9 || p.v < 0.95 - 1e-9;
      if (dehors && k > 0) hors += 1;
      points += dehors
        ? '<path d="M' + f1(p.x) + " " + f1(y - 8) + "l8 8-8 8-8-8Z" + '" fill="none" stroke="currentColor" stroke-width="2"/>'
        : '<circle cx="' + f1(p.x) + '" cy="' + f1(y) + '" r="4.5" fill="currentColor"/>';
    });
    role("points").innerHTML = points;
    let fleches = "";
    let ft = "";
    r.flux.forEach((s, k) => {
      const largeur = Math.max(1.2, Math.min(7, Math.abs(s.r) * 1.6));
      const xa = xs[k] + 30;
      const xb = xs[k + 1] - 30;
      const y = yL - 26;
      if (Math.abs(s.r) > 0.01) {
        fleches +=
          '<path d="' + (s.r > 0 ? "M" + xa + " " + y + "H" + xb : "M" + xb + " " + y + "H" + xa) + '" stroke-width="' + f1(largeur) + '" marker-end="url(#e-de-fl)"/>';
      }
      ft += texte((xa + xb) / 2 - 24, y - 10, nb(api, s.r, 2) + " MW");
    });
    role("fleches").innerHTML = fleches;
    role("flux-textes").innerHTML = ft;
    if (valeurs) {
      valeurs.maj({
        v4: r.tensions[4],
        vmin: Math.min(...r.tensions),
        vmax: Math.max(...r.tensions),
        pertes: r.pertes * 1000,
        ps: r.source.r,
        qs: r.source.x,
        hors,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-depart-curseurs",
    [
      { id: "charge", libelle: "Charge du départ", min: 0, max: 100, pas: 5, valeur: 100, unite: "%" },
      { id: "pv", libelle: "Production photovoltaïque en N4", min: 0, max: 6, pas: 0.1, valeur: 0, unite: "MW" },
      { id: "tanpv", libelle: "Tangente φ des onduleurs (négative : absorption)", min: -0.45, max: 0.2, pas: 0.01, valeur: 0, unite: "" },
      { id: "v0", libelle: "Consigne du régleur du poste source", min: 0.97, max: 1.05, pas: 0.005, valeur: 1.02, unite: "pu" },
      { id: "qc", libelle: "Gradin de condensateurs en N3", min: 0, max: 2, pas: 0.25, valeur: 0, unite: "Mvar" },
    ],
    (lues) => rendre(lues)
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   H. Convergence du calcul exact (lecteur)
   -------------------------------------------------------------------------- */

function iterationsH(nombre) {
  const a = LIGNE_H.R * LIGNE_H.P + LIGNE_H.X * LIGNE_H.Q;
  const b = LIGNE_H.X * LIGNE_H.P - LIGNE_H.R * LIGNE_H.Q;
  const suite = [LIGNE_H.U1];
  let u = LIGNE_H.U1;
  for (let n = 0; n < nombre; n += 1) {
    u = Math.sqrt(LIGNE_H.U1 * LIGNE_H.U1 - (b / u) * (b / u)) - a / u;
    suite.push(u);
  }
  return suite;
}

function construireIterations(racine, api) {
  const conteneur = racine.querySelector("#h-iterations-vivant");
  if (!conteneur) return;
  const suite = iterationsH(5);
  const approx = LIGNE_H.U1 - (LIGNE_H.R * LIGNE_H.P + LIGNE_H.X * LIGNE_H.Q) / LIGNE_H.U1;
  const B = { x0: 90, x1: 700, y0: 40, y1: 290, umin: 19400, umax: 20600 };
  const vx = (n) => B.x0 + (n / 5) * (B.x1 - B.x0);
  const vy = (u) => B.y1 - ((u - B.umin) / (B.umax - B.umin)) * (B.y1 - B.y0);
  const svg = svgEl("svg", {
    viewBox: "0 0 760 345",
    role: "img",
    "aria-label": "Convergence de l'itération sur la tension en bout de ligne vers la solution exacte de 19 520 volts",
  });
  let grad = "";
  let ecr = "";
  for (let n = 0; n <= 5; n += 1) {
    grad += '<path d="M' + f1(vx(n)) + " " + B.y1 + 'v6"/>';
    ecr += texte(vx(n) - 4, B.y1 + 22, String(n), ' font-size="11"');
  }
  for (const u of [19400, 19700, 20000, 20300, 20600]) {
    grad += '<path d="M' + B.x0 + " " + f1(vy(u)) + 'h-6"/>';
    ecr += texte(B.x0 - 58, vy(u) + 4, nb(api, u / 1000, 1) + " kV", ' font-size="10.5"');
  }
  svg.innerHTML =
    TRAITS + ' stroke-width="1.4"><path d="M' + B.x0 + " " + B.y0 + "V" + B.y1 + "H" + B.x1 + '"/>' + grad + "</g>" +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="8 5"><path d="M' + B.x0 + " " + f1(vy(U2_H)) + "H" + B.x1 + '"/></g>' +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="2 4"><path d="M' + B.x0 + " " + f1(vy(approx)) + "H" + B.x1 + '"/></g>' +
    '<path data-role="trace" fill="none" stroke="currentColor" stroke-width="1.4"/>' +
    '<g data-role="points" fill="currentColor"></g>' +
    ECRITS + ecr +
    texte(B.x1 - 210, vy(U2_H) + 18, "solution exacte 19 520 V", ' font-size="11"') +
    texte(B.x1 - 210, vy(approx) - 8, "estimation U1 - a/U1 = 19 575 V", ' font-size="11"') +
    texte(B.x1 - 70, B.y1 + 40, "itération", ' font-size="11"') +
    texte(B.x0 + 8, B.y0 - 14, "U2 ← √(U1² - (b/U2)²) - a/U2, départ U2 = U1 = 20 500 V", ' font-size="11"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#h-iterations-valeurs", [
    { id: "n", libelle: "Itération", decimales: 0 },
    { id: "u", libelle: "Estimation de U2", unite: "V", decimales: 1 },
    { id: "e", libelle: "Écart à la solution", unite: "V", decimales: 3 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(p) {
    const entier = Math.min(5, Math.floor(p + 1e-9));
    const frac = Math.min(1, p - entier);
    let d = "M" + f1(vx(0)) + " " + f1(vy(suite[0]));
    let pts = '<circle cx="' + f1(vx(0)) + '" cy="' + f1(vy(suite[0])) + '" r="5"/>';
    for (let n = 1; n <= entier; n += 1) {
      d += "L" + f1(vx(n)) + " " + f1(vy(suite[n]));
      pts += '<circle cx="' + f1(vx(n)) + '" cy="' + f1(vy(suite[n])) + '" r="5"/>';
    }
    if (entier < 5 && frac > 0) {
      const xa = vx(entier) + (vx(entier + 1) - vx(entier)) * frac;
      const ya = vy(suite[entier]) + (vy(suite[entier + 1]) - vy(suite[entier])) * frac;
      d += "L" + f1(xa) + " " + f1(ya);
    }
    role("trace").setAttribute("d", d);
    role("points").innerHTML = pts;
    if (valeurs) valeurs.maj({ n: entier, u: suite[entier], e: suite[entier] - U2_H });
  }

  const lecteur = api.sim.lecteur("#h-iterations-lecteur", {
    de: 0,
    a: 5,
    duree: 10,
    boucle: false,
    auto: false,
    libelle: "Itérations du calcul exact",
    rappel: (valeur) => rendre(valeur),
  });
  if (lecteur) {
    ressources.push(lecteur);
    if (api.mouvementReduit) lecteur.definir(5);
  } else {
    rendre(5);
  }
}

/* --------------------------------------------------------------------------
   I. Journée type du site (lecteur et curseurs)
   -------------------------------------------------------------------------- */

function construireJournee(racine, api) {
  const conteneur = racine.querySelector("#i-journee-vivant");
  if (!conteneur) return;
  const G = { x0: 80, x1: 740, y0: 170, y1: 380, umin: 380, umax: 440 };
  const vx = (h) => G.x0 + (h / 24) * (G.x1 - G.x0);
  const vy = (u) => G.y1 - ((u - G.umin) / (G.umax - G.umin)) * (G.y1 - G.y0);
  const idClip = api.util.identifiant("journee-clip");
  const svg = svgEl("svg", {
    viewBox: "0 0 800 420",
    role: "img",
    "aria-label": "Une journée d'été du site : sens du flux actif dans le transformateur T2 et tension du tableau général heure par heure dans la fenêtre de 392 à 418 volts",
  });
  let grad = "";
  let ecr = "";
  for (let h = 0; h <= 24; h += 3) {
    grad += '<path d="M' + f1(vx(h)) + " " + G.y1 + 'v6"/>';
    ecr += texte(vx(h) - 8, G.y1 + 22, h + " h", ' font-size="10.5"');
  }
  for (const u of [380, 392, 400, 418, 440]) {
    grad += '<path d="M' + G.x0 + " " + f1(vy(u)) + 'h-6"/>';
    ecr += texte(G.x0 - 52, vy(u) + 4, u + " V", ' font-size="10.5"');
  }
  svg.innerHTML =
    "<defs>" + marqueur("i-jo-fl") +
    '<clipPath id="' + idClip + '"><rect x="' + G.x0 + '" y="' + G.y0 + '" width="' + (G.x1 - G.x0) + '" height="' + (G.y1 - G.y0) + '"/></clipPath></defs>' +
    TRAITS + ' stroke-width="2">' +
    '<path d="M100 40V110" stroke-width="5"/><path d="M100 75H300"/>' +
    '<circle cx="316" cy="75" r="16"/><circle cx="340" cy="75" r="16"/><path d="M356 75H560"/><path d="M560 40V110" stroke-width="5"/>' +
    '<path d="M560 60H640V48"/><rect x="626" y="22" width="28" height="26" rx="2"/><path d="M628 46l24-22" stroke-width="1.2"/>' +
    '<path d="M560 92H640V104"/><path d="M631 104h18l-9 14Z"/>' +
    "</g>" +
    '<path data-role="fleche" fill="none" stroke-linecap="round" style="stroke: var(--serie-1)" marker-end="url(#i-jo-fl)"/>' +
    TRAITS + ' stroke-width="1.4"><path d="M' + G.x0 + " " + G.y0 + "V" + G.y1 + "H" + G.x1 + '"/>' + grad + "</g>" +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="7 5"><path d="M' + G.x0 + " " + f1(vy(392)) + "H" + G.x1 + "M" + G.x0 + " " + f1(vy(418)) + "H" + G.x1 + '"/></g>' +
    '<g clip-path="url(#' + idClip + ')"><path data-role="courbe" fill="none" stroke-width="2.6" style="stroke: var(--serie-1)"/></g>' +
    '<path data-role="curseur" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
    '<circle data-role="point" r="6" fill="currentColor"/>' +
    ECRITS + ecr +
    texte(70, 128, "point de livraison", ' font-size="11"') +
    texte(300, 112, "T2", ' font-size="11"') +
    texte(520, 128, "tableau général", ' font-size="11"') +
    texte(662, 40, "toiture PV", ' font-size="11"') +
    texte(662, 116, "charges du site", ' font-size="11"') +
    '<text data-role="sens" x="150" y="24" font-size="11.5" font-weight="600"></text>' +
    texte(G.x0, G.y0 - 12, "tension du tableau général sur 24 h ; fenêtre de conception 392 à 418 V entre les tirets", ' font-size="11"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#i-journee-valeurs", [
    { id: "h", libelle: "Heure", unite: "h", decimales: 1 },
    { id: "ps", libelle: "Consommation du site", unite: "kW", decimales: 1 },
    { id: "pv", libelle: "Production de la toiture", unite: "kW", decimales: 1 },
    { id: "pt", libelle: "P dans T2, positive en soutirage", unite: "kW", decimales: 1 },
    { id: "ul", libelle: "Tension au point de livraison", unite: "kV", decimales: 3 },
    { id: "ut", libelle: "Tension du tableau", unite: "V", decimales: 1 },
    { id: "um", libelle: "Maximum de la journée", unite: "V", decimales: 1 },
    { id: "un", libelle: "Minimum de la journée", unite: "V", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const reglages = { ouvre: 0, prise: 0, barres: 1.03, tanpv: 0 };
  let heure = 13;
  let extremes = { max: NaN, min: NaN };

  function tracerCourbe() {
    let d = "";
    let max = -Infinity;
    let min = Infinity;
    for (let i = 0; i <= 96; i += 1) {
      const h = i / 4;
      const e = etatSite(h, reglages);
      max = Math.max(max, e.uTab);
      min = Math.min(min, e.uTab);
      d += (i ? "L" : "M") + f1(vx(h)) + " " + f1(vy(e.uTab));
    }
    role("courbe").setAttribute("d", d);
    extremes = { max, min };
  }

  function rendreHeure() {
    const e = etatSite(heure, reglages);
    const x = vx(heure);
    const y = Math.max(G.y0, Math.min(G.y1, vy(e.uTab)));
    role("curseur").setAttribute("d", "M" + f1(x) + " " + G.y0 + "V" + G.y1);
    role("point").setAttribute("cx", f1(x));
    role("point").setAttribute("cy", f1(y));
    const largeur = Math.max(1.5, Math.min(9, Math.abs(e.pT2) / 10));
    const fleche = role("fleche");
    fleche.setAttribute("stroke-width", f1(largeur));
    if (Math.abs(e.pT2) < 2) {
      fleche.setAttribute("d", "");
      role("sens").textContent = "flux quasi nul dans T2";
    } else if (e.pT2 > 0) {
      fleche.setAttribute("d", "M380 75H520");
      role("sens").textContent = "soutirage : du réseau vers le site";
    } else {
      fleche.setAttribute("d", "M520 75H380");
      role("sens").textContent = "injection : du site vers le réseau";
    }
    if (valeurs) {
      valeurs.maj({
        h: heure,
        ps: e.pSite,
        pv: e.pvToit,
        pt: e.pT2,
        ul: e.vLiv * 20,
        ut: e.uTab,
        um: extremes.max,
        un: extremes.min,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#i-journee-curseurs",
    [
      { id: "ouvre", libelle: "Type de journée : 0 week-end, 1 jour ouvré", min: 0, max: 1, pas: 1, valeur: 0, unite: "" },
      { id: "prise", libelle: "Prise de T2 (variation de la tension à vide)", min: -5, max: 2.5, pas: 2.5, valeur: 0, unite: "%" },
      { id: "barres", libelle: "Tension des barres HTA du poste source", min: 1.0, max: 1.04, pas: 0.005, valeur: 1.03, unite: "pu" },
      { id: "tanpv", libelle: "Tangente φ des onduleurs de toiture (négative : absorption)", min: -0.45, max: 0, pas: 0.01, valeur: 0, unite: "" },
    ],
    (lues) => {
      reglages.ouvre = lues.ouvre;
      reglages.prise = lues.prise;
      reglages.barres = lues.barres;
      reglages.tanpv = lues.tanpv;
      tracerCourbe();
      rendreHeure();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#i-journee-lecteur", {
    de: 0,
    a: 24,
    duree: 18,
    boucle: true,
    auto: false,
    libelle: "Heure de la journée",
    rappel: (valeur) => {
      heure = valeur;
      rendreHeure();
    },
  });
  if (lecteur) ressources.push(lecteur);
  if (lecteur && typeof lecteur.definir === "function") lecteur.definir(13);
  else rendreHeure();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

/* Exercice avancé : compensation pour U2 = 19,6 kV, charge 5 MW à cos phi 0,9. */
const K5 = (() => {
  const R = 2.64;
  const X = 4.2;
  const U1 = 20500;
  const U2 = 19600;
  const P = 5e6;
  const Qcharge = P * Math.tan(Math.acos(0.9));
  const A = U2 * U2 + R * P;
  const a2 = R * R + X * X;
  const b1 = 2 * X * U2 * U2;
  const c0 = A * A + X * X * P * P - U1 * U1 * U2 * U2;
  const Q2 = (-b1 + Math.sqrt(b1 * b1 - 4 * a2 * c0)) / (2 * a2);
  const sansComp = tensionBout(U1, R, X, P, Qcharge);
  return { Qcharge, Q2, Qc: Qcharge - Q2, sansComp, a2, b1, c0 };
})();

const DESSIN_DEPART = (() => {
  const xs = [60, 180, 300, 420, 540];
  let d = TRAITS + ' stroke-width="2"><path d="M60 50V110" stroke-width="5"/><path d="M60 80H540"/>';
  for (let k = 1; k <= 4; k += 1) d += '<circle cx="' + xs[k] + '" cy="80" r="4" fill="currentColor"/><path d="M' + xs[k] + ' 80V104"/><path d="M' + (xs[k] - 8) + ' 104h16l-8 12Z"/>';
  d += '<path d="M540 80H580V96"/><rect x="566" y="96" width="28" height="24" rx="2"/><path d="M568 118l24-20" stroke-width="1.2"/></g>';
  d += ECRITS + texte(22, 40, "poste source") + texte(170, 66, "N1") + texte(290, 66, "N2") + texte(410, 66, "N3") + texte(530, 66, "N4") +
    texte(560, 140, "PV 3 MW") + texte(22, 160, "charges faibles, 20 % ; production maximale à 13 h ; tensions référencées au neutre", ' font-size="11"') + "</g>";
  return d;
})();

const DESSIN_LIGNE_Q = (() => {
  let d = "<defs>" + marqueur("q7-fl") + "</defs>" + TRAITS + ' stroke-width="2"><path d="M100 40V140" stroke-width="5"/><path d="M500 40V140" stroke-width="5"/>' +
    '<path d="M100 90H240"/><path d="M240 90c8-16 20-16 28 0s20 16 28 0 20-16 28 0 20 16 28 0"/><path d="M352 90H500"/>' +
    '<path d="M150 60H450" stroke-width="4" marker-end="url(#q7-fl)" style="stroke: var(--serie-1)"/>' +
    '<path d="M450 122H150" stroke-width="2.4" marker-end="url(#q7-fl)" style="stroke: var(--serie-3)"/></g>';
  d += ECRITS + texte(70, 30, "nœud A") + texte(470, 30, "nœud B") + texte(280, 52, "P") + texte(280, 142, "Q") + texte(250, 82, "jX") +
    texte(60, 170, "ligne inductive, R négligeable ; flèche épaisse : P de A vers B ; flèche fine : Q de B vers A", ' font-size="11"') + "</g>";
  return d;
})();

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "fp-k1-chute",
      titre: "Chute de tension approchée d'un départ",
      niveau: "fondamental",
      enonce:
        "<p>Un départ $20\\ \\mathrm{kV}$ de $R = 1{,}5\\ \\Omega$ et $X = 3\\ \\Omega$ par phase alimente en bout $P = 2\\ \\mathrm{MW}$ et $Q = 1\\ \\mathrm{Mvar}$. Chute de tension approchée, en pour cent de $20\\ \\mathrm{kV}$ ?</p>",
      valeur: 1.5,
      unite: "%",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Chute $\\Delta U/U$",
      etapes: [
        { texte: "$\\Delta U \\approx (RP + XQ)/U$, avec la tension composée et les puissances triphasées." },
        { texte: "$RP + XQ = 1{,}5 \\times 2 \\times 10^6 + 3 \\times 1 \\times 10^6 = 6 \\times 10^6\\ \\mathrm{V^2}$." },
        { texte: "$\\Delta U \\approx 6 \\times 10^6/20\\,000 = 300\\ \\mathrm{V}$, soit $1{,}5\\ \\%$.", note: "Les deux termes sont égaux ici : la chute résistive pèse autant que la chute réactive." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const d =
          TRAITS + ' stroke-width="1.4"><path d="M60 150H600"/></g>' +
          '<rect x="60" y="70" width="135" height="40" style="fill: var(--serie-1)" opacity="0.85"/>' +
          '<rect x="195" y="70" width="135" height="40" style="fill: var(--serie-3)" opacity="0.85"/>' +
          ECRITS + texte(70, 60, "R P = 3 × 10⁶") + texte(205, 60, "X Q = 3 × 10⁶") + texte(60, 136, "somme 6 × 10⁶ V², divisée par U = 20 000 V") +
          texte(60, 176, "ΔU ≈ 300 V, soit 1,5 % ; barres proportionnelles aux deux termes") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 660 200", d, "Les deux termes de la chute, résistif en bleu et réactif en vert.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "fp-k2-transport",
      titre: "Puissance transmise par une ligne de transport",
      niveau: "fondamental",
      enonce:
        "<p>Une ligne $225\\ \\mathrm{kV}$, supposée sans pertes, a une réactance de $40\\ \\Omega$ par phase. Les deux extrémités sont tenues à $225\\ \\mathrm{kV}$ et l'angle de transport vaut $10°$. Puissance active transmise, en mégawatts ?</p>",
      valeur: (225e3 * 225e3 * Math.sin((10 * Math.PI) / 180)) / 40 / 1e6,
      unite: "MW",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Puissance $P$",
      etapes: [
        { texte: "$P = U_1 U_2 \\sin\\delta/X$, tensions composées et puissance triphasée." },
        { texte: "$U_1U_2/X = 225\\,000^2/40 = 1265{,}6\\ \\mathrm{MW}$ : c'est la limite théorique à $90°$." },
        { texte: "$P = 1265{,}6 \\times \\sin 10° = 1265{,}6 \\times 0{,}1736 = 219{,}8\\ \\mathrm{MW}$.", note: "Chaque extrémité fournit en plus $19{,}2\\ \\mathrm{Mvar}$ à la ligne." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const x0 = 60;
        const x1 = 600;
        const y0 = 30;
        const y1 = 200;
        let courbe = "";
        for (let i = 0; i <= 90; i += 1) {
          const d = (i * Math.PI) / 180;
          courbe += (i ? "L" : "M") + f1(x0 + (i / 90) * (x1 - x0)) + " " + f1(y1 - Math.sin(d) * (y1 - y0));
        }
        const xp = x0 + (10 / 90) * (x1 - x0);
        const yp = y1 - Math.sin((10 * Math.PI) / 180) * (y1 - y0);
        const dessin =
          TRAITS + ' stroke-width="1.4"><path d="M' + x0 + " " + y0 + "V" + y1 + "H" + x1 + '"/></g>' +
          '<path d="' + courbe + '" fill="none" stroke-width="2.4" style="stroke: var(--serie-1)"/>' +
          TRAITS + ' stroke-width="1" stroke-dasharray="4 4"><path d="M' + f1(xp) + " " + y1 + "V" + f1(yp) + "H" + x0 + '"/></g>' +
          '<circle cx="' + f1(xp) + '" cy="' + f1(yp) + '" r="5" fill="currentColor"/>' +
          ECRITS + texte(xp + 12, yp + 20, "10° : 219,8 MW") + texte(x1 - 170, y0 + 45, "90° : 1265,6 MW") + texte(x1 - 40, y1 + 18, "δ") + texte(x0 - 40, y0 + 4, "P") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 660 230", dessin, "Courbe P(δ) = (U1 U2 / X) sin δ et point de fonctionnement à 10°.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "fp-k3-dc",
      titre: "Répartition des transits par le flux continu",
      niveau: "intermédiaire",
      enonce:
        "<p>Trois postes $1$, $2$, $3$ sont reliés en triangle par trois lignes de même réactance $x$. Le poste $1$ injecte $30\\ \\mathrm{MW}$, le poste $3$ les consomme, le poste $2$ n'échange rien. En flux continu, quel transit passe par la ligne directe $1$-$3$, en mégawatts ?</p>",
      valeur: 20,
      unite: "MW",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Transit $P_{13}$",
      etapes: [
        { texte: "Choix de la méthode : seule la répartition des transits actifs est demandée, sur un réseau maillé ; le flux continu suffit, $p_{km} = (\\theta_k - \\theta_m)/x_{km}$." },
        { texte: "Comme en courant continu, deux chemins sont en parallèle entre $1$ et $3$ : direct, réactance $x$ ; par $2$, réactance $2x$." },
        { texte: "Le transit se partage en raison inverse des réactances : $P_{13} = 30 \\times 2x/(x + 2x) = 20\\ \\mathrm{MW}$, et $10\\ \\mathrm{MW}$ par le poste $2$.", note: "Angles : $\\theta_1 - \\theta_3 = 20x$ ; le poste $2$ est au milieu, $\\theta_1 - \\theta_2 = 10x$." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const dessin =
          "<defs>" + marqueur("fp-k3-fl") + "</defs>" +
          TRAITS + ' stroke-width="2"><path d="M100 160L320 40L540 160Z"/>' +
          '<path d="M150 178H490" stroke-width="5" marker-end="url(#fp-k3-fl)" style="stroke: var(--serie-1)"/>' +
          '<path d="M150 120L260 60" stroke-width="2.4" marker-end="url(#fp-k3-fl)" style="stroke: var(--serie-1)"/>' +
          '<path d="M380 60L490 120" stroke-width="2.4" marker-end="url(#fp-k3-fl)" style="stroke: var(--serie-1)"/></g>' +
          '<circle cx="100" cy="160" r="6" fill="currentColor"/><circle cx="320" cy="40" r="6" fill="currentColor"/><circle cx="540" cy="160" r="6" fill="currentColor"/>' +
          ECRITS + texte(60, 150, "1") + texte(330, 30, "2") + texte(556, 150, "3") + texte(270, 200, "20 MW, réactance x") + texte(120, 82, "10 MW") + texte(460, 82, "10 MW") +
          texte(20, 226, "+30 MW injectés en 1, -30 MW consommés en 3 ; épaisseur des flèches proportionnelle au transit") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 660 240", dessin, "Partage du transit entre le chemin direct et le chemin par le poste 2.");
      },
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "fp-k4-profil",
      titre: "Tension la plus haute d'un départ producteur",
      niveau: "intermédiaire",
      consigne: "Cliquez sur le nœud où la tension est la plus élevée à 13 h.",
      enonce:
        "<p>Le départ ci-dessous, à quatre tronçons identiques, porte des charges réduites à $20\\ \\%$ et une centrale photovoltaïque de $3\\ \\mathrm{MW}$ en $N_4$, à $\\cos\\varphi = 1$. Le poste source tient ses barres à $1{,}02$ pu.</p>",
      viewBox: "0 0 620 170",
      dessin: DESSIN_DEPART,
      zones: [
        { x: 30, y: 46, largeur: 60, hauteur: 70, etiquette: "poste source" },
        { x: 156, y: 56, largeur: 48, hauteur: 66, etiquette: "N1" },
        { x: 276, y: 56, largeur: 48, hauteur: 66, etiquette: "N2" },
        { x: 396, y: 56, largeur: 48, hauteur: 66, etiquette: "N3" },
        { x: 516, y: 56, largeur: 48, hauteur: 66, etiquette: "N4", juste: true },
      ],
      etapes: [
        { texte: "Bilan : $3\\ \\mathrm{MW}$ produits en $N_4$ contre $0{,}8\\ \\mathrm{MW}$ consommés sur tout le départ ; le flux actif remonte vers le poste source sur chaque tronçon." },
        { texte: "Dans chaque tronçon, $p < 0$ : $\\Delta v \\approx rp + xq$ est négatif, la tension monte en s'éloignant du poste source." },
        { texte: "Le maximum est donc en $N_4$ : $1{,}038$ pu par le calcul exact, contre $1{,}02$ pu aux barres.", note: "À la pointe sans production, c'est aussi en $N_4$ que se trouve le minimum, $0{,}983$ pu : le bout du départ subit les deux extrêmes." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const v = balayageDepart({ charge: 0.2, pv: 3 }).tensions;
        const xs = [60, 180, 300, 420, 540];
        const vy = (u) => 190 - ((u - 1.0) / 0.05) * 150;
        let d = TRAITS + ' stroke-width="1.2" stroke-dasharray="6 4"><path d="M60 ' + f1(vy(1.05)) + 'H560"/></g>' + TRAITS + ' stroke-width="1.2"><path d="M60 ' + f1(vy(1.0)) + 'H560"/></g>';
        d += '<path d="' + v.map((u, k) => (k ? "L" : "M") + xs[k] + " " + f1(vy(u))).join("") + '" fill="none" stroke-width="2.4" style="stroke: var(--serie-1)"/>';
        d += ECRITS;
        v.forEach((u, k) => {
          d += '<circle cx="' + xs[k] + '" cy="' + f1(vy(u)) + '" r="4.5"/>' + texte(xs[k] - 22, vy(u) - 10, nb(api, u, 3));
        });
        d += texte(566, vy(1.05) + 4, "1,05") + texte(566, vy(1.0) + 4, "1,00") + texte(60, 214, "profil exact : la tension croît vers le nœud producteur") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 640 230", d, "Profil de tension du départ à 13 h, en pu.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "fp-k5-compensation",
      titre: "Compensation exacte pour tenir une tension",
      niveau: "avancé",
      enonce:
        "<p>Ligne de la section H, $R = 2{,}64\\ \\Omega$, $X = 4{,}20\\ \\Omega$, $U_1 = 20{,}5\\ \\mathrm{kV}$. La charge passe à $5\\ \\mathrm{MW}$ à $\\cos\\varphi = 0{,}9$ inductif. Quelle puissance réactive de compensation $Q_c$ faut-il installer en bout pour obtenir exactement $U_2 = 19{,}6\\ \\mathrm{kV}$ ? Réponse en mégavars, à $3\\ \\%$ près : l'approximation usuelle ne suffit pas.</p>",
      valeur: K5.Qc / 1e6,
      unite: "Mvar",
      tolerance: 0.03,
      chiffres: 3,
      libelleChamp: "Compensation $Q_c$",
      etapes: [
        { texte: "Sans compensation : $Q_{charge} = 5 \\tan(\\arccos 0{,}9) = 2{,}422\\ \\mathrm{Mvar}$ et l'équation bicarrée donne $U_2 = 19{,}27\\ \\mathrm{kV}$ : trop bas." },
        { texte: "Inconnue : le réactif net $Q_2$ en bout, $U_2$ étant imposé. Le module de l'équation exacte, multiplié par $U_2^2$ : $(U_2^2 + RP + XQ_2)^2 + (XP - RQ_2)^2 = U_1^2U_2^2$." },
        { texte: "Développé, c'est un trinôme en $Q_2$ : $(R^2 + X^2)Q_2^2 + 2XU_2^2\\,Q_2 + (U_2^2 + RP)^2 + X^2P^2 - U_1^2U_2^2 = 0$." },
        { texte: "Coefficients : $24{,}61$ ; $3{,}227 \\times 10^9$ ; $-3{,}107 \\times 10^{15}$. Racine positive : $Q_2 = 0{,}956\\ \\mathrm{Mvar}$." },
        { texte: "Compensation : $Q_c = 2{,}422 - 0{,}956 = 1{,}466\\ \\mathrm{Mvar}$.", note: "L'approximation $(U_1 - U_2)U_2 \\approx RP + XQ_2$ donne $Q_2 = 1{,}057$ et $Q_c = 1{,}36\\ \\mathrm{Mvar}$ : $7\\ \\%$ trop peu, et la tension visée ne serait pas atteinte." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const x0 = 70;
        const x1 = 610;
        const y0 = 30;
        const y1 = 200;
        const vx = (q) => x0 + (q / 3) * (x1 - x0);
        const vy = (u) => y1 - ((u - 19.0) / 1.2) * (y1 - y0);
        let courbe = "";
        for (let i = 0; i <= 60; i += 1) {
          const qc = (3 * i) / 60;
          const u = tensionBout(20500, 2.64, 4.2, 5e6, K5.Qcharge - qc * 1e6) / 1000;
          courbe += (i ? "L" : "M") + f1(vx(qc)) + " " + f1(vy(u));
        }
        const xp = vx(K5.Qc / 1e6);
        const dessin =
          TRAITS + ' stroke-width="1.4"><path d="M' + x0 + " " + y0 + "V" + y1 + "H" + x1 + '"/></g>' +
          '<path d="' + courbe + '" fill="none" stroke-width="2.4" style="stroke: var(--serie-1)"/>' +
          TRAITS + ' stroke-width="1" stroke-dasharray="4 4"><path d="M' + x0 + " " + f1(vy(19.6)) + "H" + f1(xp) + "V" + y1 + '"/></g>' +
          '<circle cx="' + f1(xp) + '" cy="' + f1(vy(19.6)) + '" r="5" fill="currentColor"/>' +
          ECRITS + texte(xp + 8, vy(19.6) + 18, "Qc = 1,466 Mvar, U2 = 19,6 kV") + texte(x0 + 6, vy(K5.sansComp / 1000) - 8, "sans compensation : 19,27 kV") +
          texte(x1 - 80, y1 - 8, "Qc (Mvar)") + texte(x0 - 60, y0 + 4, "U2 (kV)") + texte(x0 - 2, y1 + 18, "0") + texte(vx(3) - 6, y1 + 18, "3") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 660 230", dessin, "Tension en bout en fonction de la compensation installée, calcul exact.");
      },
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "fp-k6-diagnostic",
      titre: "Découplages par surtension d'une centrale en bout de départ",
      niveau: "diagnostic",
      enonce:
        "<p>Une centrale photovoltaïque de $3\\ \\mathrm{MW}$ raccordée en bout d'un départ HTA rural se découple par sa protection de surtension vers $13\\ \\mathrm{h}$ les week-ends ensoleillés ; la tension aux barres du poste source est normale. Quelles affirmations sont exactes ?</p>",
      options: [
        { texte: "L'injection de puissance active dans la résistance du départ élève la tension vers le point de raccordement.", juste: true },
        { texte: "Une consigne d'absorption de réactif par les onduleurs réduirait l'élévation, au prix de pertes et d'un réactif tiré du poste source.", juste: true },
        { texte: "Installer des condensateurs près du point de raccordement corrigerait le défaut." },
        { texte: "Relever la consigne du régleur en charge du poste source corrigerait le défaut." },
        { texte: "Si le départ était souterrain, avec $R/X$ voisin de $1$, une limitation de puissance active serait plus efficace que le réactif.", juste: true },
      ],
      etapes: [
        { texte: "Symptôme lié au soleil et à la faible charge du week-end : l'injection nette est maximale, $p < 0$ dans tout le départ, et $rp$ élève la tension." },
        { texte: "Absorber du réactif rend $q$ positif : $xq$ compense en partie $rp$. Le courant augmente, donc les pertes, et le poste source fournit ce réactif." },
        { texte: "Des condensateurs fournissent du réactif : ils <strong>aggravent</strong> l'élévation. Relever la consigne du régleur l'aggrave aussi, pour tout le départ." },
        { texte: "Sur un câble, $x \\approx r$ : il faudrait autant de réactif que d'actif pour compenser ; réduire $p$ agit directement sur le terme dominant.", note: "Mesure de confirmation : enregistrer $U$, $P$ et $Q$ au point de raccordement et tracer $U$ en fonction de $P$." },
      ],
      visuelCorrection: correctionEtapes(
        ["midi, faible charge : p < 0 sur tout le départ", "Δv ≈ r p + x q < 0 : la tension monte vers la centrale", "absorber Q (q > 0) : compense x q, coûte des pertes", "condensateurs ou régleur relevé : aggravent", "câble, x ≈ r : limiter p est plus efficace"],
        "Diagnostic d'une surtension sur un départ producteur."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "fp-k7-concept",
      titre: "Pourquoi produire le réactif près des consommateurs",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi on ne transporte pas la puissance réactive sur de longues distances, et pourquoi on préfère la produire près des consommateurs.</p>",
      motsCles: [["chute", "tension"], ["perte", "joule", "courant"], ["reactance", "inductive", "inductif"], ["local", "proximite", "pres", "sur place"]],
      minimum: 3,
      exemple: "Trois phrases suffisent : reliez la réactance de la ligne, la chute de tension, les pertes et le lieu de production.",
      etapes: [
        { texte: "Sur une ligne inductive, transporter du réactif crée une chute de tension proportionnelle à $XQ$ : la tension s'écroule côté consommateur." },
        { texte: "Le réactif transporté augmente le courant, donc les pertes $R(P^2 + Q^2)/U^2$, et occupe la capacité thermique de la ligne sans transporter d'énergie." },
        { texte: "La ligne consomme elle-même $XI^2$ de réactif, d'autant plus que le transit est fort : le réactif se perd en route.", note: "D'où la compensation locale : condensateurs chez les consommateurs, réactif des alternateurs et des onduleurs proches des charges." },
      ],
      visuelCorrection: correctionEtapes(
        ["transport de Q : chute X Q / U, la tension baisse", "courant accru : pertes R (P² + Q²) / U², capacité occupée", "la ligne consomme X I² : le réactif se perd en route", "solution : produire Q au plus près des charges"],
        "Pourquoi la puissance réactive voyage mal."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

const VISUELS_QUIZ = [
  etapes(["R ≪ X : P = U1 U2 sin δ / X", "P dépend de l'angle δ", "l'écart des modules pilote Q"], "Découplage sur une ligne de transport."),
  etapes(["production en bout : P2 < 0", "Δv ≈ r p + x q devient négatif", "la tension monte en bout"], "Effet d'une production."),
  etapes(["ΔP = R (P² + Q²) / U²", "= 2 × (9 + 1) × 10¹² / (20 000)²", "= 2 × 10¹³ / 4 × 10⁸ = 50 kW"], "Pertes de la ligne."),
  etapes(["nœud bilan : v et θ imposés", "p et q calculés", "il fournit les pertes, inconnues a priori"], "Types de nœuds."),
  etapes(["Pmax = U1 U2 / X", "= 63 000² / 20", "= 198,45 MW, à δ = 90°"], "Limite théorique à tensions tenues."),
  etapes(["charge passive, cos φ = 1, R = 0", "Pmax = U1² / (2X)", "atteinte pour U2 = U1 / √2"], "Limite de transmission vers une charge."),
  etapes(["sur une ligne inductive, Q va du module haut vers le bas", "flèche Q de B vers A", "donc |UB| > |UA| ; P de A vers B : A est en avance"], "Lecture du schéma des flux."),
  etapes(["câble : x ≈ r", "pour compenser r p, il faut q ≈ -p r / x ≈ -p", "autant de réactif que d'actif : peu efficace"], "Réactif et câbles."),
  etapes(["X Q : condensateurs, onduleurs, excitation des alternateurs", "U1 : régleur ; R P : production active", "R et X : renforcement"], "Leviers et termes de la chute."),
  etapes(["Δv ≈ r p + x q", "= 0,02 × 0,8 + 0,05 × 0,6", "= 0,016 + 0,030 = 0,046 pu, soit 4,6 %"], "Chute en valeurs réduites."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Sur une ligne de transport où $R \\ll X$, la puissance active transitée dépend surtout :</p>",
        options: ["de l'angle de transport entre les deux tensions", "de l'écart des modules des deux tensions", "de la résistance de la ligne", "du facteur de puissance de la charge seulement"],
        bonnes: [0],
        explication: "$P = U_1U_2\\sin\\delta/X$ : à modules voisins, c'est l'angle qui fixe l'actif ; l'écart des modules fixe le réactif.",
        resume: "Puissance active et angle",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Une production raccordée en bout de départ fait toujours baisser la tension en bout de départ.</p>",
        reponse: false,
        explication: "Elle rend $p$ négatif dans le départ : $rp + xq$ diminue et peut devenir négatif, la tension monte.",
        resume: "Production et tension",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Ligne de $R = 2\\ \\Omega$ par phase, $P = 3\\ \\mathrm{MW}$, $Q = 1\\ \\mathrm{Mvar}$ reçus sous $20\\ \\mathrm{kV}$. Pertes actives, en kilowatts ?</p>",
        valeur: 50,
        unite: "kW",
        tolerance: 0.02,
        explication: "$\\Delta P = R(P^2 + Q^2)/U^2 = 2 \\times 10 \\times 10^{12}/4 \\times 10^8 = 50\\ \\mathrm{kW}$.",
        resume: "Pertes d'une ligne",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Comment appelle-t-on le nœud dont la tension et l'angle sont imposés, et qui fournit les pertes du réseau ?</p>",
        motsCles: [["bilan", "reference", "slack", "balancier"]],
        minimum: 1,
        explication: "Le nœud bilan, ou nœud de référence : $v$ et $\\theta = 0$ imposés, $p$ et $q$ calculés.",
        resume: "Nœud bilan",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Ligne $63\\ \\mathrm{kV}$ sans pertes, $X = 20\\ \\Omega$, tensions tenues à $63\\ \\mathrm{kV}$ aux deux extrémités. Puissance maximale théorique, en mégawatts ?</p>",
        valeur: (63e3 * 63e3) / 20 / 1e6,
        unite: "MW",
        tolerance: 0.01,
        explication: "$P_{max} = U_1U_2/X = 63\\,000^2/20 = 198{,}45\\ \\mathrm{MW}$, à $\\delta = 90°$, hors de toute marge de stabilité.",
        resume: "Limite à tensions tenues",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Une charge passive à $\\cos\\varphi = 1$ est alimentée par une ligne sans pertes de réactance $X$ sous $U_1$. Sa puissance maximale vaut :</p>",
        options: ["$U_1^2/(2X)$", "$U_1^2/X$", "$U_1^2/(\\sqrt2\\,X)$", "elle n'est pas bornée"],
        bonnes: [0],
        explication: "La tension en bout n'est pas tenue : le maximum est atteint pour $U_2 = U_1/\\sqrt2$ et vaut $U_1^2/(2X)$.",
        resume: "Pointe du nez",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Sur cette ligne inductive, l'actif va de $A$ vers $B$ et le réactif de $B$ vers $A$. Quel nœud a la tension de plus grand module ?</p>",
        consigne: "Cliquez sur le nœud correspondant.",
        viewBox: "0 0 600 180",
        dessin: DESSIN_LIGNE_Q,
        zones: [
          { x: 70, y: 36, largeur: 60, hauteur: 108, etiquette: "nœud A" },
          { x: 470, y: 36, largeur: 60, hauteur: 108, etiquette: "nœud B", juste: true },
        ],
        explication: "Le réactif va du module le plus élevé vers le plus faible : $|U_B| > |U_A|$. L'actif, lui, indique que $A$ est en avance de phase.",
        resume: "Sens des flux et tensions",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Sur un câble souterrain HTA, avec $R/X$ voisin de $1$, l'absorption de réactif par les onduleurs est un moyen très efficace de limiter l'élévation de tension due à une production.</p>",
        reponse: false,
        explication: "Il faudrait un réactif presque égal à l'actif injecté : $q \\approx -rp/x$. La limitation d'actif ou le renforcement sont plus efficaces.",
        resume: "Réactif sur un câble",
      },
      {
        type: "qcm",
        enonce: repere(8) + "<p>Quels leviers agissent sur le terme $XQ$ de la chute de tension ?</p>",
        options: [
          { texte: "Une batterie de condensateurs", juste: true },
          { texte: "La consigne de réactif des onduleurs", juste: true },
          { texte: "Le régleur en charge du poste source" },
          { texte: "L'excitation d'un alternateur raccordé au nœud", juste: true },
          { texte: "La limitation de la production active" },
        ],
        multiple: true,
        explication: "Condensateurs, onduleurs et excitation modifient $Q$ ; le régleur agit sur $U_1$, la limitation de production sur $RP$.",
        resume: "Leviers sur XQ",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>En valeurs réduites, $r = 0{,}02$, $x = 0{,}05$, $p = 0{,}8$, $q = 0{,}6$. Chute de tension approchée, en pour cent ?</p>",
        valeur: 4.6,
        unite: "%",
        tolerance: 0.02,
        explication: "$\\Delta v \\approx rp + xq = 0{,}016 + 0{,}030 = 0{,}046$ pu, soit $4{,}6\\ \\%$.",
        resume: "Chute en valeurs réduites",
      },
    ],
    { titre: "Dix questions sur les flux de puissance" }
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
      { categorie: "Définition", question: "Que détermine un calcul de flux de puissance ?", reponse: "Le module et l'angle de la tension de chaque nœud, puis les transits actifs et réactifs de chaque branche et les pertes, pour une production et une consommation données." },
      { categorie: "Formule", question: "Quelle est la chute de tension approchée d'une ligne courte ?", reponse: "$\\Delta U \\approx (RP + XQ)/U$, ou $\\Delta v \\approx rp + xq$ en valeurs réduites.", rappel: "Section H : $925\\ \\mathrm{V}$ estimés avec $U_1$, $980\\ \\mathrm{V}$ exacts." },
      { categorie: "Formule", question: "Que vaut l'angle de transport approché ?", reponse: "$\\delta \\approx (XP - RQ)/U^2$, en radians." },
      { categorie: "Transport", question: "Quelle puissance transmet une ligne sans pertes ?", reponse: "$P = U_1U_2\\sin\\delta/X$, au plus $U_1U_2/X$ à $90°$." },
      { categorie: "Sens", question: "Dans quel sens circulent l'actif et le réactif sur une ligne inductive ?", reponse: "L'actif du nœud en avance de phase vers le nœud en retard ; le réactif du module le plus élevé vers le plus faible." },
      { categorie: "Pertes", question: "Que coûte le transport de réactif ?", reponse: "Des pertes actives $R(P^2 + Q^2)/U^2$, une chute $XQ/U$ et une partie de la capacité thermique ; la ligne consomme en plus $XI^2$ par phase." },
      { categorie: "Nœuds", question: "Quels sont les trois types de nœuds d'un calcul de répartition ?", reponse: "Bilan : $v$, $\\theta$ imposés ; PV : $p$, $v$ imposés ; PQ : $p$, $q$ imposés." },
      { categorie: "Méthodes", question: "Quelle méthode pour quel réseau ?", reponse: "Balayage radial en distribution, Newton-Raphson pour un réseau maillé, flux continu pour les seuls transits actifs d'un réseau de transport." },
      { categorie: "Limite", question: "Qu'est-ce que la pointe du nez ?", reponse: "La puissance maximale qu'une ligne peut fournir à une charge ; au-delà, aucun régime permanent, la tension s'effondre. $U_1^2/(2X)$ sans pertes à $\\cos\\varphi = 1$." },
      { categorie: "Site", question: "Quelle prise de $T_2$ retenir avec la toiture photovoltaïque ?", reponse: "$k = -2{,}5\\ \\%$, soit $400\\ \\mathrm{V}$ à vide : $394{,}6$ à $414{,}8\\ \\mathrm{V}$ au tableau, contre $425{,}4\\ \\mathrm{V}$ l'été avec la prise actuelle." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["δ ≈ X P / U²  (R négligé)", "= 10 × 20 × 10⁶ / 63 000²", "= 0,0504 rad = 2,89°"], "Angle de transport."),
  etapes(["ligne inductive : Q suit l'écart des modules", "du module haut vers le module bas", "injecter Q en un nœud relève sa tension"], "Sens du réactif."),
  etapes(["régleur : agit sur U1", "donc sur tous les départs du poste", "ne corrige pas les écarts entre nœuds"], "Portée du régleur en charge."),
  etapes(["Zb = Ub² / Sb = 20 000² / 10⁶ = 400 Ω", "r = 0,625 / 400", "= 0,00156 pu"], "Valeur réduite d'une résistance."),
  etapes(["z = ucc × Sb / Sn", "= 0,17 × 1 / 36", "= 0,00472 pu"], "Changement de base d'un transformateur."),
  etapes(["courbe C : déclenchement magnétique entre 5 et 10 In", "16 A : entre 80 et 160 A", "instantané garanti à partir de 160 A"], "Seuil magnétique d'un disjoncteur."),
  etapes(["pont complet, MLI linéaire : V̂1 = ma × E", "= 0,8 × 400 = 320 V crête", "efficace : 320 / √2 = 226,3 V"], "Fondamental d'un onduleur en pont."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Ligne $63\\ \\mathrm{kV}$, $X = 10\\ \\Omega$, $R$ négligeable, transit de $20\\ \\mathrm{MW}$ sans réactif. Angle de transport approché, en degrés ?</p>",
        valeur: (((10 * 20e6) / (63e3 * 63e3)) * 180) / Math.PI,
        unite: "°",
        tolerance: 0.02,
        explication: "$\\delta \\approx XP/U^2 = 2 \\times 10^8/3{,}969 \\times 10^9 = 0{,}0504\\ \\mathrm{rad}$, soit $2{,}89°$.",
        resume: "Angle de transport",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Sur une ligne inductive, la puissance réactive circule du nœud de plus grand module de tension vers le nœud de plus faible module.</p>",
        reponse: true,
        explication: "À $\\delta$ faible, $Q_2 \\approx U_2(U_1 - U_2)/X$ : positif de $1$ vers $2$ si $U_1 > U_2$.",
        resume: "Sens du réactif",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Le régleur en charge du transformateur d'un poste source :</p>",
        options: [
          "agit sur la tension de tous les départs du poste à la fois",
          "corrige l'écart entre un nœud producteur et un nœud consommateur d'un même départ",
          "agit sur le terme XQ de la chute de tension",
          "se manœuvre hors tension",
        ],
        bonnes: [0],
        explication: "Il règle les barres HTA, donc $U_1$ pour tous les départs ; il ne distingue pas les nœuds d'un départ, et il manœuvre en charge.",
        resume: "Régleur en charge",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Résistance de $0{,}625\\ \\Omega$ par phase dans une zone de $20\\ \\mathrm{kV}$, $S_b = 1\\ \\mathrm{MVA}$. Valeur réduite, en pu ?</p>",
        valeur: 0.625 / 400,
        unite: "pu",
        tolerance: 0.02,
        explication: "$Z_b = 20\\,000^2/10^6 = 400\\ \\Omega$, donc $r = 0{,}625/400 = 0{,}00156$ pu.",
        resume: "Valeur réduite",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent. Transformateur de $36\\ \\mathrm{MVA}$, $u_{cc} = 17\\ \\%$, à tension de base égale à sa tension assignée. Impédance réduite sur $S_b = 1\\ \\mathrm{MVA}$, en pu ?</p>",
        valeur: 0.17 / 36,
        unite: "pu",
        tolerance: 0.02,
        explication: "$z = u_{cc}\\,S_b/S_n = 0{,}17/36 = 0{,}00472$ pu.",
        resume: "Changement de base",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours Appareillage de protection. Disjoncteur courbe C de $16\\ \\mathrm{A}$ : à partir de quel courant, en ampères, son déclenchement magnétique instantané est-il garanti ?</p>",
        valeur: 160,
        unite: "A",
        tolerance: 0.01,
        explication: "La bande magnétique de la courbe C s'étend de $5$ à $10\\,I_n$ : $80$ à $160\\ \\mathrm{A}$ ; le déclenchement n'est garanti qu'au-delà de $160\\ \\mathrm{A}$.",
        resume: "Seuil magnétique",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours Onduleurs monophasés. Pont complet en modulation sinusoïdale linéaire, $E = 400\\ \\mathrm{V}$, $m_a = 0{,}8$. Valeur efficace du fondamental de la tension de sortie, en volts ?</p>",
        valeur: (0.8 * 400) / Math.SQRT2,
        unite: "V",
        tolerance: 0.01,
        explication: "$\\hat V_1 = m_aE = 320\\ \\mathrm{V}$, soit $226{,}3\\ \\mathrm{V}$ efficaces. Raccordé au réseau par une inductance, l'onduleur règle son actif par l'angle et son réactif par l'amplitude de ce fondamental : ce sont les équations de cette séance.",
        resume: "Fondamental d'un onduleur",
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
    titre: "Où en suis-je sur les flux de puissance ?",
  });
  if (auto) ressources.push(auto);
}
