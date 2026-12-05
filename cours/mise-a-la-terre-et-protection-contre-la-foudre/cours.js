/* ==========================================================================
   cours/mise-a-la-terre-et-protection-contre-la-foudre/cours.js
   Mise à la terre et protection contre la foudre : coup de foudre sur le
   bâtiment de l'atelier, profil de potentiel autour d'une électrode, tensions
   de contact et de pas, mesure par la méthode des 62 %, ondes 10/350 et 8/20,
   sphère fictive, limitation par une varistance, exercices, quiz, cartes,
   révision espacée et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Modèles d'onde (temps en microsecondes, crête normalisée à 1)
   -------------------------------------------------------------------------- */

/* Onde 10/350 : fonction de Heidler, n = 10, tau1 = 19 µs, tau2 = 485 µs. */
const ETA_HEIDLER = 0.9311819;
function onde10350(t) {
  if (t <= 0) return 0;
  const x = Math.pow(t / 19, 10);
  return (x / (1 + x)) * Math.exp(-t / 485) / ETA_HEIDLER;
}

/* Onde 8/20 : A t^3 exp(-t/tau), tau = 3,911 µs, A = 0,01243 µs^-3. */
const A820 = 0.01243;
const TAU820 = 3.911;
function onde820(t) {
  if (t <= 0) return 0;
  return A820 * t * t * t * Math.exp(-t / TAU820);
}
function derivee820(t) {
  if (t <= 0) return 0;
  return A820 * Math.exp(-t / TAU820) * (3 * t * t - (t * t * t) / TAU820);
}
function derivee10350(t) {
  const h = 0.01;
  return (onde10350(t + h) - onde10350(Math.max(0, t - h))) / (t > h ? 2 * h : t + h);
}

/* Intégrales cumulées tabulées : charge (µs) et énergie (µs) pour une crête de 1. */
const PAS_TABLE = 0.05;
const T_TABLE = 1000;
function tabler(onde) {
  const n = Math.round(T_TABLE / PAS_TABLE);
  const q = new Float64Array(n + 1);
  const w = new Float64Array(n + 1);
  let precedent = 0;
  for (let k = 1; k <= n; k += 1) {
    const v = onde(k * PAS_TABLE);
    q[k] = q[k - 1] + 0.5 * (v + precedent) * PAS_TABLE;
    w[k] = w[k - 1] + 0.5 * (v * v + precedent * precedent) * PAS_TABLE;
    precedent = v;
  }
  return { q, w };
}
let TABLE_10350 = null;
let TABLE_820 = null;
function lireTable(table, t) {
  const k = Math.max(0, Math.min(table.q.length - 1, Math.round(t / PAS_TABLE)));
  return { q: table.q[k], w: table.w[k] };
}

/* Varistance : u = Up (i/In)^(1/alpha). */
const ALPHA_VAR = 30;
function tensionVaristance(i, up, iN) {
  if (i <= 1e-9) return 0;
  return up * Math.pow(i / iN, 1 / ALPHA_VAR);
}

const TENUES = [1.5, 2.5, 4, 6];
const NIVEAUX = [
  { nom: "I", r: 20, ki: 0.08 },
  { nom: "II", r: 30, ki: 0.06 },
  { nom: "III", r: 45, ki: 0.04 },
  { nom: "IV", r: 60, ki: 0.04 },
];

/* --------------------------------------------------------------------------
   Utilitaires
   -------------------------------------------------------------------------- */

function svgEl(nom, attributs = {}) {
  const element = document.createElementNS(SVG_NS, nom);
  for (const [cle, valeur] of Object.entries(attributs)) element.setAttribute(cle, String(valeur));
  return element;
}

function nb(api, valeur, decimales) {
  return api.util.formaterDecimal(valeur, decimales);
}

function texte(x, y, contenu, options = "") {
  return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '"' + options + ">" + contenu + "</text>";
}

function marqueur(id) {
  return (
    '<marker id="' + id + '" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse">' +
    '<path d="M0 0 10 5 0 10Z" fill="currentColor"/></marker>'
  );
}

const TRAITS = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const ECRITS = '<g fill="currentColor" stroke="none" font-family="ui-monospace, monospace" font-size="12">';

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
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];
  if (!TABLE_10350) TABLE_10350 = tabler(onde10350);
  if (!TABLE_820) TABLE_820 = tabler(onde820);

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireFoudre(racine, api);
  construirePotentiel(racine, api);
  construireMesure(racine, api);
  construireOndes(racine, api);
  construireSphere(racine, api);
  construireParafoudre(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-sols-tableau, #e-niveaux-tableau, #e-types-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"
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
    ["#e-hemi-figure svg", 2.0],
    ["#e-zones-figure svg", 2.2],
    ["#e-boucle-figure svg", 2.0],
    ["#e-raccordement-figure svg", 2.0],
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

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c1-conducteur",
      titre: "Résistance d'un conducteur de terre",
      niveau: "fondamental",
      enonce:
        "<p>Un conducteur de terre en cuivre de $25\\ \\mathrm{mm^2}$ relie la borne principale de terre à la boucle à fond de fouille sur $30\\ \\mathrm{m}$. " +
        "Avec $\\rho_{Cu} = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, quelle est sa résistance, en milliohms ?</p>",
      valeur: (0.0225 * 30) / 25 * 1000,
      unite: "mΩ",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Résistance du conducteur",
      etapes: [
        { texte: "$R = \\rho\\,\\dfrac{L}{S}$, avec $\\rho$ en $\\Omega\\,\\mathrm{mm^2/m}$, $L$ en mètres et $S$ en $\\mathrm{mm^2}$." },
        { texte: "$R = 0{,}0225 \\times 30/25 = 0{,}027\\ \\Omega = 27\\ \\mathrm{m\\Omega}$." },
        {
          texte: "Comparé aux $1{,}6\\ \\Omega$ d'une boucle de bâtiment, ce conducteur est négligeable en continu.",
          note: "En choc de foudre, c'est son inductance, environ $30\\ \\mu\\mathrm{H}$, qui compte : $30\\ \\mu\\mathrm{H} \\times 10\\ \\mathrm{kA/\\mu s} = 300\\ \\mathrm{kV}$.",
        },
      ],
      visuelCorrection: correctionEtapes(["R = ρ L / S", "= 0,0225 × 30 / 25", "= 0,027 Ω = 27 mΩ", "négligeable en continu, pas en choc"], "Résistance du conducteur de terre."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-induction",
      titre: "Tension induite par un courant variable",
      niveau: "fondamental",
      enonce:
        "<p>Une boucle de câbles a une inductance mutuelle $M = 0{,}5\\ \\mu\\mathrm{H}$ avec une descente parcourue par un courant de raideur $10\\ \\mathrm{kA/\\mu s}$. " +
        "Quelle tension est induite dans la boucle, en kilovolts ?</p>",
      valeur: 5,
      unite: "kV",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Tension induite",
      etapes: [
        { texte: "$u = M\\,\\dfrac{\\mathrm{d}i}{\\mathrm{d}t}$." },
        { texte: "$10\\ \\mathrm{kA/\\mu s} = 10^4\\ \\mathrm{A} / 10^{-6}\\ \\mathrm{s} = 10^{10}\\ \\mathrm{A/s}$." },
        { texte: "$u = 0{,}5 \\times 10^{-6} \\times 10^{10} = 5000\\ \\mathrm{V} = 5\\ \\mathrm{kV}$.", note: "Le repère utile : $1\\ \\mu\\mathrm{H}$ sous $1\\ \\mathrm{kA/\\mu s}$ donne $1\\ \\mathrm{kV}$." },
      ],
      visuelCorrection: correctionEtapes(["u = M di/dt", "10 kA/µs = 10¹⁰ A/s", "u = 0,5·10⁻⁶ × 10¹⁰ = 5 kV", "repère : 1 µH × 1 kA/µs = 1 kV"], "Tension induite."),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "c3-tns",
      titre: "Chemin d'un défaut d'isolement en TN-S",
      niveau: "fondamental",
      enonce: "<p>Dans le schéma TN-S du site, par où se referme le courant d'un défaut entre une phase et la masse d'un moteur ?</p>",
      options: [
        { texte: "Par le conducteur de protection PE jusqu'au neutre du transformateur.", juste: true },
        { texte: "Par la prise de terre du bâtiment puis le sol jusqu'à la prise du poste." },
        { texte: "Par le neutre du départ du moteur." },
        { texte: "Il ne se referme pas : le premier défaut n'est pas dangereux." },
      ],
      etapes: [
        { texte: "En TN, les masses sont reliées au neutre de la source par le PE : le défaut est un court-circuit phase-PE." },
        { texte: "Le sol n'intervient pas dans la boucle de défaut : c'est la différence avec le schéma TT." },
        {
          texte: "Le courant de défaut est donc de plusieurs centaines d'ampères et fait agir la protection contre les surintensités.",
          note: "La prise de terre du site sert alors à fixer le potentiel et à écouler les courants qui viennent de l'extérieur, dont la foudre.",
        },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const dessin =
          "<defs>" + marqueur("c3-fl") + "</defs>" +
          TRAITS + ' stroke-width="2"><circle cx="70" cy="80" r="26"/><path d="M96 70H420V110M96 90H140"/><rect x="400" y="110" width="60" height="50" rx="4"/>' +
          '<path d="M460 140H520V200H70V106" stroke-dasharray="7 4"/></g>' +
          TRAITS + ' stroke-width="1.5"><path d="M300 62H360" marker-end="url(#c3-fl)"/><path d="M360 208H300" marker-end="url(#c3-fl)"/></g>' +
          ECRITS + texte(42, 30, "T1, neutre à la terre") + texte(200, 56, "phase") + texte(404, 182, "masse") + texte(200, 226, "PE, retour du défaut") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 560 240", dessin, "Boucle de défaut en TN-S : phase, masse, PE, neutre de la source.");
      },
    })
  );
}

/* --------------------------------------------------------------------------
   D. Animation : coup de foudre sur le bâtiment de l'atelier
   -------------------------------------------------------------------------- */

function construireFoudre(racine, api) {
  const conteneur = racine.querySelector("#d-foudre-vivant");
  if (!conteneur) return;

  const svg = svgEl("svg", {
    viewBox: "0 0 760 360",
    role: "img",
    "aria-label": "Coupe du bâtiment de l'atelier frappé par la foudre, avec le partage du courant entre la prise de terre et la ligne d'énergie, et la tension entre le PE et les conducteurs actifs du tableau général",
  });
  svg.innerHTML =
    "<defs>" + marqueur("d-fo-fl") + "</defs>" +
    TRAITS + ' stroke-width="2">' +
    '<path d="M20 280H740"/>' +
    '<path d="M260 280V110H560V280" stroke-width="2.4"/>' +
    '<path d="M410 110V78" stroke-width="2.6"/>' +
    '<rect x="40" y="200" width="80" height="60" rx="4"/><circle cx="70" cy="230" r="13"/><circle cx="90" cy="230" r="13"/>' +
    '<path d="M80 260V300M66 300H94" stroke-width="1.6"/>' +
    '<rect x="290" y="200" width="70" height="60" rx="3"/>' +
    '<rect x="300" y="176" width="22" height="18" rx="3" stroke-width="1.5"/>' +
    '<path d="M311 194V200M311 176V166H350V200" stroke-width="1.3"/>' +
    '<rect x="380" y="130" width="16" height="140" rx="3" stroke-width="1.4"/>' +
    "</g>" +
    ECRITS +
    texte(24, 196, "poste T1") + texte(286, 274, "tableau général") + texte(296, 160, "type 1", ' font-size="11"') +
    texte(402, 136, "U PE-actifs", ' font-size="11"') + texte(402, 152, "tenue 4 kV", ' font-size="11"') +
    texte(580, 120, "descentes") + texte(580, 318, "boucle de terre") + texte(24, 344, "terre lointaine, 0 V") +
    texte(440, 60, "point d'impact") +
    "</g>";
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const valeurs = api.sim.valeurs("#d-foudre-valeurs", [
    { id: "t", libelle: "Temps depuis le début du coup", unite: "µs", decimales: 0 },
    { id: "i", libelle: "Courant de foudre", unite: "kA", decimales: 1 },
    { id: "it", libelle: "Courant dans la prise de terre", unite: "kA", decimales: 1 },
    { id: "ic", libelle: "Courant par conducteur entrant", unite: "kA", decimales: 2 },
    { id: "ue", libelle: "Élévation du potentiel de terre", unite: "kV", decimales: 1 },
    { id: "u", libelle: "Tension PE-actifs au tableau", unite: "kV", decimales: 2 },
    { id: "etat", libelle: "État du tableau", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const reglages = { ip: 100, rt: 1.6, n: 1, spd: 1 };
  let instant = 0;
  let amorce = false;
  let precedent = 0;

  function fleche(x1, y1, x2, y2, epaisseur) {
    return '<path d="M' + x1 + " " + y1 + "L" + x2 + " " + y2 + '" stroke-width="' + epaisseur.toFixed(2) + '" marker-end="url(#d-fo-fl)"/>';
  }

  function rendre() {
    const t = instant;
    if (t < precedent) amorce = false;
    precedent = t;
    const forme = onde10350(t);
    const i = reglages.ip * forme;
    const it = 0.5 * i;
    const ic = (0.5 * i) / (reglages.n * 4);
    const ue = reglages.rt * it;
    const dic = ((0.5 * reglages.ip) / (reglages.n * 4)) * derivee10350(t);
    let u = ue;
    let etat = "repos";
    if (reglages.spd) {
      const uLim = tensionVaristance(ic, 1.5, 12.5) + 0.5 * Math.max(0, dic);
      if (ue > uLim && ic > 0.001) {
        u = uLim;
        etat = "parafoudre en conduction";
      } else if (ue > 0.05) etat = "tension sous le seuil du parafoudre";
    } else {
      if (ue >= 4) amorce = true;
      if (amorce) {
        u = Math.min(ue, 4);
        etat = "amorçage dans le tableau";
      } else if (ue > 0.05) etat = "isolation sollicitée";
    }
    const rel = Math.min(1, forme);
    const e = (base) => 1 + base * rel;
    let d = TRAITS + ">";
    d += '<path d="M440 4L418 44L432 44L412 76" stroke-width="' + (1 + 2.4 * rel).toFixed(2) + '" opacity="' + (0.25 + 0.75 * rel).toFixed(2) + '"/>';
    d += '<path d="M256 112V276M564 112V276" stroke-width="' + e(4).toFixed(2) + '"/>';
    d += fleche(244, 140, 244, 230, e(2.5)) + fleche(576, 140, 576, 230, e(2.5));
    d += '<path d="M250 298H570" stroke-dasharray="9 5" stroke-width="' + e(2.5).toFixed(2) + '"/><path d="M260 280V298M560 280V298" stroke-width="2"/>';
    d += fleche(330, 304, 330, 336, e(2)) + fleche(410, 304, 410, 344, e(2)) + fleche(490, 304, 490, 336, e(2));
    d += '<path d="M290 236H200V242H120" stroke-width="' + e(3 / reglages.n).toFixed(2) + '"/>';
    d += fleche(190, 254, 140, 254, e(2.5 / reglages.n));
    const yBas = 268;
    const hauteur = 136;
    const echelle = 10;
    const yU = yBas - Math.min(1, u / echelle) * hauteur;
    const y4 = yBas - (4 / echelle) * hauteur;
    d += '<path d="M374 ' + y4.toFixed(1) + 'H402" stroke-width="1.8"/>';
    d += "</g>";
    d += '<rect x="382" y="' + yU.toFixed(1) + '" width="12" height="' + (yBas - yU).toFixed(1) + '" fill="currentColor" opacity="0.55"/>';
    if (amorce && !reglages.spd) {
      d += TRAITS + ' stroke-width="2.4"><path d="M336 206L322 228L334 228L318 254"/></g>';
    }
    d += ECRITS + texte(128, 272, "ligne vers le poste", ' font-size="11"') + texte(404, y4 + 4, "4 kV", ' font-size="11"') + "</g>";
    dynamique.innerHTML = d;
    if (valeurs) valeurs.maj({ t, i, it, ic, ue, u, etat });
  }

  const curseurs = api.sim.curseurs(
    "#d-foudre-curseurs",
    [
      { id: "ip", libelle: "Crête du courant de foudre", min: 25, max: 200, pas: 5, valeur: 100, unite: "kA" },
      { id: "rt", libelle: "Résistance de la prise de terre", min: 0.4, max: 10, pas: 0.1, valeur: 1.6, unite: "Ω" },
      { id: "n", libelle: "Canalisations entrantes", min: 1, max: 3, pas: 1, valeur: 1 },
      { id: "spd", libelle: "Parafoudre de type 1", min: 0, max: 1, pas: 1, valeur: 1, format: (v) => (v ? "présent" : "absent") },
    ],
    (lus) => {
      Object.assign(reglages, lus);
      amorce = false;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#d-foudre-lecteur", {
    de: 0,
    a: 600,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Déroulement du coup de foudre",
    rappel: (valeur) => {
      instant = valeur;
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(31);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Profil de potentiel, tension de contact et tension de pas
   -------------------------------------------------------------------------- */

function construirePotentiel(racine, api) {
  const conteneur = racine.querySelector("#e-potentiel-vivant");
  if (!conteneur) return;
  const X0 = 80;
  const X1 = 720;
  const XMAX = 20;
  const px = (x) => X0 + (x / XMAX) * (X1 - X0);
  const GY0 = 200;
  const GY1 = 40;
  const py = (v) => GY0 - v * (GY0 - GY1);
  const SOL = 300;

  const svg = svgEl("svg", {
    viewBox: "0 0 760 400",
    role: "img",
    "aria-label": "Profil de potentiel du sol autour d'une électrode hémisphérique et personne touchant une masse reliée à l'électrode, avec tension de contact et tension de pas",
  });
  let fond = "<defs>" + marqueur("e-po-fl") + "</defs>" + TRAITS + ' stroke-width="1.3">';
  fond += '<path d="M' + X0 + " " + GY0 + "H" + (X1 + 10) + '"/><path d="M' + X0 + " " + GY0 + "V" + (GY1 - 10) + '"/>';
  for (let x = 0; x <= XMAX; x += 2) fond += '<path d="M' + px(x).toFixed(1) + " " + GY0 + "v5" + '"/>';
  fond += '<path d="M20 ' + SOL + 'H740" stroke-width="2"/>';
  fond += "</g>" + ECRITS;
  for (let x = 0; x <= XMAX; x += 4) fond += texte(px(x) - 4, GY0 + 18, String(x));
  fond += texte(X1 - 120, GY0 + 34, "distance x, en m") + texte(10, GY1 - 2, "V / U_E") + texte(56, py(1) + 4, "1") + texte(56, GY0 + 4, "0");
  fond += texte(500, SOL + 40, "masse reliée à l'électrode") + texte(24, SOL + 70, "sol homogène, terre lointaine à 0 V");
  fond += "</g>";
  svg.innerHTML = fond;
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const valeurs = api.sim.valeurs("#e-potentiel-valeurs", [
    { id: "x", libelle: "Position des pieds", unite: "m", decimales: 2 },
    { id: "rt", libelle: "Résistance de terre R_T", unite: "Ω", decimales: 2 },
    { id: "ue", libelle: "Potentiel de l'électrode U_E", unite: "V", decimales: 1 },
    { id: "vx", libelle: "Potentiel du sol aux pieds", unite: "V", decimales: 1 },
    { id: "ut", libelle: "Tension de contact U_T", unite: "V", decimales: 1 },
    { id: "us", libelle: "Tension de pas U_S", unite: "V", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const p = { rho: 100, a: 0.5, i: 5, x: 1.5 };
  const relatif = (x) => (x <= p.a ? 1 : p.a / x);

  function rendre() {
    const k = (p.rho * p.i) / (2 * Math.PI);
    const ue = k / p.a;
    const vx = ue * relatif(p.x);
    const vx1 = ue * relatif(p.x + 1);
    let d = TRAITS + ">";
    const pts = [];
    for (let j = 0; j <= 400; j += 1) {
      const x = (j / 400) * XMAX;
      pts.push(px(x).toFixed(1) + "," + py(relatif(x)).toFixed(1));
    }
    d += '<polyline points="' + pts.join(" ") + '" stroke-width="2.6" style="stroke: var(--serie-1)"/>';
    d += '<path d="M' + X0 + " " + py(1) + "H" + X1 + '" stroke-width="1" stroke-dasharray="4 4"/>';
    const xp = px(Math.min(p.x, XMAX));
    const xp1 = px(Math.min(p.x + 1, XMAX));
    d += '<path d="M' + xp.toFixed(1) + " " + (py(relatif(p.x)) - 2).toFixed(1) + "V" + (py(1) + 2).toFixed(1) + '" stroke-width="1.6" marker-start="url(#e-po-fl)" marker-end="url(#e-po-fl)"/>';
    if (p.x + 1 <= XMAX) {
      d += '<path d="M' + (xp1 + 8).toFixed(1) + " " + py(relatif(p.x + 1)).toFixed(1) + "V" + py(relatif(p.x)).toFixed(1) + '" stroke-width="1.4" marker-start="url(#e-po-fl)" marker-end="url(#e-po-fl)"/>';
      d += '<path d="M' + xp.toFixed(1) + " " + py(relatif(p.x)).toFixed(1) + "H" + (xp1 + 12).toFixed(1) + '" stroke-width="1" stroke-dasharray="2 3"/>';
    }
    const ra = Math.max(4, (p.a / XMAX) * (X1 - X0));
    d += '<path d="M' + (X0 - ra).toFixed(1) + " " + SOL + "A" + ra.toFixed(1) + " " + ra.toFixed(1) + " 0 0 0 " + (X0 + ra).toFixed(1) + " " + SOL + 'Z" stroke-width="2.2"/>';
    d += '<path d="M' + X0 + " " + SOL + "V250H" + X1 + '" stroke-width="2.4"/>';
    for (let x = 2; x <= XMAX; x += 3) d += '<path d="M' + px(x).toFixed(1) + " 250V" + SOL + '" stroke-width="1" stroke-dasharray="3 3"/>';
    const hx = xp;
    d += '<circle cx="' + hx.toFixed(1) + '" cy="262" r="5" stroke-width="1.6"/>';
    d += '<path d="M' + hx.toFixed(1) + " 267V284M" + hx.toFixed(1) + " 284L" + (hx - 6).toFixed(1) + " " + SOL + "M" + hx.toFixed(1) + " 284L" + (hx + 6).toFixed(1) + " " + SOL +
      "M" + hx.toFixed(1) + " 272L" + (hx + 8).toFixed(1) + ' 251" stroke-width="1.6"/>';
    d += "</g>";
    d += ECRITS + texte(xp + 6, (py(1) + py(relatif(p.x))) / 2 + 4, "U_T", ' font-size="11"');
    if (p.x + 1 <= XMAX) d += texte(xp1 + 12, (py(relatif(p.x)) + py(relatif(p.x + 1))) / 2 + 4, "U_S", ' font-size="11"');
    d += texte(X0 + 8, py(1) - 6, "U_E = " + nb(api, ue, 1) + " V", ' font-size="11"');
    d += "</g>";
    dynamique.innerHTML = d;
    if (valeurs) valeurs.maj({ x: p.x, rt: p.rho / (2 * Math.PI * p.a), ue, vx, ut: ue - vx, us: vx - vx1 });
  }

  const curseurs = api.sim.curseurs(
    "#e-potentiel-curseurs",
    [
      { id: "rho", libelle: "Résistivité du sol ρ", min: 10, max: 1000, pas: 10, valeur: 100, unite: "Ω·m" },
      { id: "a", libelle: "Rayon de l'électrode a", min: 0.2, max: 2, pas: 0.1, valeur: 0.5, unite: "m" },
      { id: "i", libelle: "Courant écoulé I", min: 1, max: 100, pas: 1, valeur: 5, unite: "A" },
    ],
    (lus) => {
      Object.assign(p, lus);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: px(0.2), y: SOL },
    a: { x: px(XMAX - 1), y: SOL },
    min: 0.2,
    max: XMAX - 1,
    pas: 0.1,
    valeur: 1.5,
    unite: "m",
    libelle: "Position des pieds de la personne",
    rappel: (mesure) => {
      p.x = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Mesure de la résistance de terre par la méthode des 62 %
   -------------------------------------------------------------------------- */

function rMesRelatif(x, D, a) {
  const xx = Math.min(Math.max(x, a), D - a);
  return (1 / a - 1 / D - 1 / xx + 1 / (D - xx)) / (1 / a) - 1;
}

function construireMesure(racine, api) {
  const conteneur = racine.querySelector("#e-mesure-vivant");
  if (!conteneur) return;
  const XE = 80;
  const XH = 680;
  const fx = (f) => XE + f * (XH - XE);
  const SOL = 120;
  const GC = 320;
  const GH = 100;
  const gy = (e) => GC - Math.max(-0.3, Math.min(0.3, e)) * (GH / 0.3);

  const svg = svgEl("svg", {
    viewBox: "0 0 760 470",
    role: "img",
    "aria-label": "Méthode des 62 % : prise mesurée E, sonde de potentiel P déplaçable et électrode de courant H, et courbe de l'écart de mesure en fonction de la position de la sonde",
  });
  let fond = "<defs>" + marqueur("e-me-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  fond += '<path d="M20 ' + SOL + 'H740" stroke-width="2"/>';
  fond += '<rect x="330" y="14" width="100" height="36" rx="4"/>';
  fond += '<path d="M330 32H' + XE + "V" + SOL + '"/><path d="M430 32H' + XH + "V" + SOL + '"/>';
  fond += '<path d="M' + XH + " " + (SOL + 4) + "V" + (SOL + 40) + '" stroke-width="3"/>';
  fond += '<path d="M' + (XE + 20) + " " + (SOL + 30) + "Q380 " + (SOL + 110) + " " + (XH - 20) + " " + (SOL + 30) + '" stroke-width="1.2" stroke-dasharray="5 4" marker-end="url(#e-me-fl)"/>';
  fond += '<path d="M200 22H260" stroke-width="1.3" marker-end="url(#e-me-fl)"/>';
  fond += '<path d="M' + XE + " " + GC + "H" + XH + '" stroke-width="1"/>';
  fond += '<path d="M' + XE + " " + (GC - GH) + "V" + (GC + GH) + '" stroke-width="1.2"/>';
  for (const f of [0.52, 0.62, 0.72]) fond += '<path d="M' + fx(f).toFixed(1) + " " + (GC - GH) + "V" + (GC + GH) + '" stroke-width="1" stroke-dasharray="1.5 3.5"/>';
  for (let f = 0; f <= 1.001; f += 0.1) fond += '<path d="M' + fx(f).toFixed(1) + " " + (GC + GH) + "v5" + '"/>';
  fond += "</g>";
  fond += '<rect x="' + XE + '" y="' + gy(0.02).toFixed(1) + '" width="' + (XH - XE) + '" height="' + (gy(-0.02) - gy(0.02)).toFixed(1) + '" fill="currentColor" opacity="0.12"/>';
  fond += ECRITS + texte(346, 37, "appareil") + texte(196, 16, "courant I", ' font-size="11"') + texte(XE - 8, SOL - 8, "E") + texte(XH - 6, SOL - 8, "H");
  fond += texte(300, SOL + 50, "lignes de courant dans le sol", ' font-size="11"');
  fond += texte(XE + 4, GC - GH - 8, "écart R_mes / R_T - 1") + texte(20, gy(0.3) + 4, "+30 %") + texte(20, GC + 4, "0") + texte(20, gy(-0.3) + 4, "-30 %");
  for (let f = 0; f <= 1.001; f += 0.2) fond += texte(fx(f) - 8, GC + GH + 20, String(Math.round(f * 100)));
  fond += texte(XH - 200, GC + GH + 36, "position de P, en % de D") + texte(fx(0.52) - 14, GC - GH - 8, "52", ' font-size="10"') + texte(fx(0.62) - 6, GC - GH - 8, "62", ' font-size="10"') + texte(fx(0.72) + 2, GC - GH - 8, "72", ' font-size="10"');
  fond += "</g>";
  svg.innerHTML = fond;
  const dynamique = svgEl("g");
  svg.insertBefore(dynamique, svg.firstChild.nextSibling);
  conteneur.appendChild(svg);

  const valeurs = api.sim.valeurs("#e-mesure-valeurs", [
    { id: "x", libelle: "Distance E-P", unite: "m", decimales: 2 },
    { id: "rt", libelle: "Résistance vraie R_T", unite: "Ω", decimales: 2 },
    { id: "rm", libelle: "Résistance mesurée", unite: "Ω", decimales: 2 },
    { id: "ecart", libelle: "Écart", unite: "%", decimales: 2 },
    { id: "trois", libelle: "Écarts à 52, 62 et 72 %", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const p = { D: 40, a: 0.5, rho: 100, f: 0.618 };

  function rendre() {
    const rt = p.rho / (2 * Math.PI * p.a);
    const pts = [];
    for (let j = 0; j <= 300; j += 1) {
      const f = 0.02 + (j / 300) * 0.96;
      pts.push(fx(f).toFixed(1) + "," + gy(rMesRelatif(f * p.D, p.D, p.a)).toFixed(1));
    }
    const e = rMesRelatif(p.f * p.D, p.D, p.a);
    const ra = Math.max(3, Math.min(60, (p.a / p.D) * (XH - XE)));
    let d = TRAITS + ">";
    d += '<polyline points="' + pts.join(" ") + '" stroke-width="2.4" style="stroke: var(--serie-1)"/>';
    d += '<path d="M' + (XE - ra).toFixed(1) + " " + SOL + "A" + ra.toFixed(1) + " " + ra.toFixed(1) + " 0 0 0 " + (XE + ra).toFixed(1) + " " + SOL + 'Z" stroke-width="2"/>';
    d += '<path d="M380 50V66H' + fx(p.f).toFixed(1) + "V" + (SOL - 14).toFixed(1) + '" stroke-width="1.2" stroke-dasharray="3 3"/>';
    d += '<path d="M' + fx(p.f).toFixed(1) + " " + SOL + "V" + (GC - GH) + '" stroke-width="0.8" stroke-dasharray="2 4"/>';
    d += '<circle cx="' + fx(p.f).toFixed(1) + '" cy="' + gy(e).toFixed(1) + '" r="5" stroke-width="2"/>';
    d += "</g>" + ECRITS + texte(fx(p.f) + 10, SOL - 18, "P") + "</g>";
    dynamique.innerHTML = d;
    const trois = [0.52, 0.62, 0.72].map((f) => nb(api, rMesRelatif(f * p.D, p.D, p.a) * 100, 2)).join(" ; ") + " %";
    if (valeurs) valeurs.maj({ x: p.f * p.D, rt, rm: rt * (1 + e), ecart: e * 100, trois });
  }

  const curseurs = api.sim.curseurs(
    "#e-mesure-curseurs",
    [
      { id: "D", libelle: "Distance E-H, D", min: 5, max: 100, pas: 1, valeur: 40, unite: "m" },
      { id: "a", libelle: "Rayon de l'électrode mesurée", min: 0.2, max: 3, pas: 0.1, valeur: 0.5, unite: "m" },
      { id: "rho", libelle: "Résistivité du sol", min: 10, max: 1000, pas: 10, valeur: 100, unite: "Ω·m" },
    ],
    (lus) => {
      Object.assign(p, lus);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: fx(0.02), y: SOL },
    a: { x: fx(0.98), y: SOL },
    min: 2,
    max: 98,
    pas: 0.5,
    valeur: 61.8,
    unite: "% de D",
    libelle: "Position de la sonde de potentiel P",
    rappel: (mesure) => {
      p.f = mesure.valeur / 100;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Ondes 10/350 et 8/20 : charge et énergie cumulées
   -------------------------------------------------------------------------- */

function construireOndes(racine, api) {
  if (!racine.querySelector("#e-ondes-traceur")) return;
  const p = { i1: 100, i2: 20, fenetre: 100 };
  let instant = 0;

  const traceur = api.sim.traceur("#e-ondes-traceur", {
    titre: "Ondes normalisées de courant de foudre",
    xTitre: "temps",
    xUnite: "µs",
    yTitre: "courant",
    yUnite: "kA",
    xMin: 0,
    xMax: 100,
    yMin: 0,
    yMax: 110,
    echantillons: 500,
    series: [
      { id: "o1", nom: "onde 10/350, coup direct", couleur: "serie-1", fonction: (t) => p.i1 * onde10350(t) },
      { id: "o2", nom: "onde 8/20, effet indirect", couleur: "serie-5", fonction: (t) => p.i2 * onde820(t) },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const x = rr.versX(instant);
      c.save();
      c.strokeStyle = couleurs.texte;
      c.setLineDash([5, 4]);
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(x, rr.boite.y);
      c.lineTo(x, rr.boite.y + rr.boite.h);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = couleurs.series[0];
      c.beginPath();
      c.arc(x, rr.versY(p.i1 * onde10350(instant)), 4.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = couleurs.series[4];
      c.beginPath();
      c.arc(x, rr.versY(p.i2 * onde820(instant)), 4.5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    },
  });
  if (!traceur) return;
  ressources.push(traceur);

  const valeurs = api.sim.valeurs("#e-ondes-valeurs", [
    { id: "t", libelle: "Instant", unite: "µs", decimales: 1 },
    { id: "i1", libelle: "Courant 10/350", unite: "kA", decimales: 1 },
    { id: "i2", libelle: "Courant 8/20", unite: "kA", decimales: 2 },
    { id: "q1", libelle: "Charge cumulée 10/350", unite: "C", decimales: 2 },
    { id: "q2", libelle: "Charge cumulée 8/20", unite: "C", decimales: 3 },
    { id: "w1", libelle: "Énergie cumulée 10/350", unite: "kA²s", decimales: 2 },
    { id: "w2", libelle: "Énergie cumulée 8/20", unite: "kA²s", decimales: 3 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function maj() {
    const a = lireTable(TABLE_10350, instant);
    const b = lireTable(TABLE_820, instant);
    if (valeurs) {
      valeurs.maj({
        t: instant,
        i1: p.i1 * onde10350(instant),
        i2: p.i2 * onde820(instant),
        q1: p.i1 * a.q * 1e-3,
        q2: p.i2 * b.q * 1e-3,
        w1: (p.i1 * p.i1 * a.w) / 1000,
        w2: (p.i2 * p.i2 * b.w) / 1000,
      });
    }
    traceur.demanderRendu();
  }

  let lecteur = null;
  const curseurs = api.sim.curseurs(
    "#e-ondes-curseurs",
    [
      { id: "i1", libelle: "Crête de l'onde 10/350", min: 5, max: 200, pas: 5, valeur: 100, unite: "kA" },
      { id: "i2", libelle: "Crête de l'onde 8/20", min: 5, max: 200, pas: 5, valeur: 20, unite: "kA" },
      { id: "fenetre", libelle: "Fenêtre de temps affichée", min: 20, max: 1000, pas: 10, valeur: 100, unite: "µs" },
    ],
    (lus) => {
      Object.assign(p, lus);
      instant = Math.min(instant, p.fenetre);
      traceur.definirPlage({ xMin: 0, xMax: p.fenetre, yMin: 0, yMax: Math.max(p.i1, p.i2) * 1.1 });
      if (lecteur) lecteur.suivre(instant / p.fenetre);
      maj();
    }
  );
  if (curseurs) ressources.push(curseurs);

  lecteur = api.sim.lecteur("#e-ondes-lecteur", {
    de: 0,
    a: 1,
    duree: 8,
    boucle: true,
    auto: false,
    libelle: "Avance de l'instant d'observation",
    rappel: (valeur) => {
      instant = valeur * p.fenetre;
      maj();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(0.2);
  }
}

/* --------------------------------------------------------------------------
   E. Sphère fictive autour d'un mât et du bâtiment
   -------------------------------------------------------------------------- */

function construireSphere(racine, api) {
  const conteneur = racine.querySelector("#e-sphere-vivant");
  if (!conteneur) return;
  const ECH = 4;
  const XMIN = -60;
  const XMAX = 120;
  const SOL = 330;
  const wx = (x) => 20 + (x - XMIN) * ECH;
  const wy = (y) => SOL - y * ECH;
  const RAIL = 22;
  const BAT = { x1: 20, x2: 40, h: 8 };

  const svg = svgEl("svg", {
    viewBox: "0 0 760 350",
    role: "img",
    "aria-label": "Sphère fictive roulant sur le sol, un mât de captage et le bâtiment de l'atelier, avec le volume protégé hachuré",
  });
  let fond =
    '<defs><pattern id="e-sp-hach" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)"><path d="M0 0V8" stroke="currentColor" stroke-width="1.2" opacity="0.55"/></pattern>' +
    '<clipPath id="e-sp-clip"><rect x="0" y="0" width="760" height="' + SOL + '"/></clipPath></defs>';
  fond += TRAITS + ' stroke-width="1.2"><path d="M' + wx(XMIN) + " " + RAIL + "H" + wx(XMAX) + '" stroke-dasharray="2 4"/></g>';
  fond += ECRITS + texte(wx(XMIN) + 4, RAIL - 8, "rail de la poignée : position horizontale du centre de la sphère", ' font-size="11"');
  for (let x = -60; x <= 120; x += 20) fond += texte(wx(x) - 8, SOL + 16, String(x), ' font-size="10"');
  fond += texte(wx(90), SOL - 6, "sol", ' font-size="11"') + texte(wx(BAT.x1) + 2, wy(BAT.h) + 16, "atelier", ' font-size="11"') + "</g>";
  svg.innerHTML = fond;
  const dynamique = svgEl("g", { "clip-path": "url(#e-sp-clip)" });
  svg.appendChild(dynamique);
  const objets = svgEl("g");
  svg.appendChild(objets);
  conteneur.appendChild(svg);

  const valeurs = api.sim.valeurs("#e-sphere-valeurs", [
    { id: "r", libelle: "Rayon de la sphère", unite: "m", decimales: 0 },
    { id: "rp0", libelle: "Rayon protégé au sol par le mât", unite: "m", decimales: 1 },
    { id: "rp8", libelle: "Rayon protégé à 8 m", unite: "m", decimales: 1 },
    { id: "contact", libelle: "Point touché par la sphère", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const p = { niveau: 3, h: 10, cx: 75 };

  function hauteurCentre(cx, r) {
    const candidats = [{ y: r, nom: "sol", px: cx, py: 0 }];
    const pointes = [
      { x: 0, y: p.h, nom: "pointe du mât" },
      { x: BAT.x1, y: BAT.h, nom: "arête de l'atelier, côté mât" },
      { x: BAT.x2, y: BAT.h, nom: "arête de l'atelier, côté opposé" },
    ];
    for (const q of pointes) {
      const dx = cx - q.x;
      if (Math.abs(dx) <= r) candidats.push({ y: q.y + Math.sqrt(r * r - dx * dx), nom: q.nom, px: q.x, py: q.y });
    }
    if (p.h > r && Math.abs(cx) <= r + 1e-9) candidats.push({ y: r, nom: "flanc du mât", px: 0, py: r });
    if (cx >= BAT.x1 && cx <= BAT.x2) candidats.push({ y: BAT.h + r, nom: "toiture de l'atelier", px: cx, py: BAT.h });
    let meilleur = candidats[0];
    for (const c of candidats) if (c.y > meilleur.y + 1e-9) meilleur = c;
    return meilleur;
  }

  function rendre() {
    const r = NIVEAUX[p.niveau - 1].r;
    const pas = 0.5;
    const centres = [];
    for (let cx = XMIN - r; cx <= XMAX + r; cx += pas) centres.push([cx, hauteurCentre(cx, r).y]);
    const bord = [];
    for (let x = XMIN; x <= XMAX + 1e-9; x += pas) {
      let b = Infinity;
      for (const [cx, cy] of centres) {
        const dx = x - cx;
        if (Math.abs(dx) <= r) {
          const v = cy - Math.sqrt(r * r - dx * dx);
          if (v < b) b = v;
        }
      }
      bord.push([x, Math.max(0, b)]);
    }
    let zone = "M" + wx(XMIN) + " " + SOL;
    for (const [x, b] of bord) zone += "L" + wx(x).toFixed(1) + " " + wy(b).toFixed(1);
    zone += "L" + wx(XMAX) + " " + SOL + "Z";
    let frontiere = "";
    bord.forEach(([x, b], k) => {
      frontiere += (k ? "L" : "M") + wx(x).toFixed(1) + " " + wy(b).toFixed(1);
    });
    const actif = hauteurCentre(p.cx, r);
    let d = '<path d="' + zone + '" fill="url(#e-sp-hach)" stroke="none"/>';
    d += TRAITS + ">";
    d += '<path d="' + frontiere + '" stroke-width="2.6"/>';
    d += '<circle cx="' + wx(p.cx).toFixed(1) + '" cy="' + wy(actif.y).toFixed(1) + '" r="' + (r * ECH).toFixed(1) + '" stroke-width="2" style="stroke: var(--serie-1)"/>';
    d += '<path d="M' + wx(p.cx).toFixed(1) + " " + RAIL + "V" + wy(actif.y).toFixed(1) + '" stroke-width="1" stroke-dasharray="3 3"/>';
    d += "</g>";
    d += '<circle cx="' + wx(actif.px).toFixed(1) + '" cy="' + wy(actif.py).toFixed(1) + '" r="5.5" fill="currentColor"/>';
    dynamique.innerHTML = d;
    objets.innerHTML =
      TRAITS + ' stroke-width="2.2"><path d="M10 ' + SOL + 'H750"/>' +
      '<path d="M' + wx(0) + " " + SOL + "V" + wy(p.h).toFixed(1) + '" stroke-width="3"/>' +
      '<rect x="' + wx(BAT.x1) + '" y="' + wy(BAT.h) + '" width="' + (BAT.x2 - BAT.x1) * ECH + '" height="' + BAT.h * ECH + '"/></g>' +
      ECRITS + texte(wx(0) + 6, Math.max(14, wy(p.h) - 4), "mât " + nb(api, p.h, 0) + " m", ' font-size="11"') + "</g>";
    const rp0 = p.h <= r ? Math.sqrt(p.h * (2 * r - p.h)) : r;
    const rp8 = p.h > 8 ? rp0 - Math.sqrt(8 * (2 * r - 8)) : 0;
    if (valeurs) valeurs.maj({ r, rp0, rp8: Math.max(0, rp8), contact: actif.nom });
  }

  const curseurs = api.sim.curseurs(
    "#e-sphere-curseurs",
    [
      { id: "niveau", libelle: "Niveau de protection", min: 1, max: 4, pas: 1, valeur: 3, format: (v) => NIVEAUX[v - 1].nom + ", r = " + NIVEAUX[v - 1].r + " m" },
      { id: "h", libelle: "Hauteur du mât h", min: 2, max: 60, pas: 1, valeur: 10, unite: "m" },
    ],
    (lus) => {
      Object.assign(p, lus);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: wx(XMIN), y: RAIL },
    a: { x: wx(XMAX), y: RAIL },
    min: XMIN,
    max: XMAX,
    pas: 0.5,
    valeur: 75,
    unite: "m",
    libelle: "Position horizontale du centre de la sphère fictive",
    rappel: (mesure) => {
      p.cx = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Limitation d'une onde 8/20 par une varistance raccordée
   -------------------------------------------------------------------------- */

function analyseSpd(ip, up, l) {
  let uMax = 0;
  let tMax = 0;
  let uvMax = 0;
  let dMax = 0;
  for (let t = 0; t <= 40; t += 0.02) {
    const i = ip * onde820(t);
    const uv = tensionVaristance(i, up, 5);
    const di = ip * derivee820(t);
    const u = uv + l * di;
    if (u > uMax) {
      uMax = u;
      tMax = t;
    }
    if (uv > uvMax) uvMax = uv;
    if (di > dMax) dMax = di;
  }
  return { uMax, tMax, uvMax, dMax };
}

function construireParafoudre(racine, api) {
  if (!racine.querySelector("#e-spd-traceur")) return;
  const p = { ip: 10, up: 1.5, l: 0.5, cat: 2 };
  let instant = 6;

  const traceur = api.sim.traceur("#e-spd-traceur", {
    titre: "Onde 8/20 écoulée par une varistance",
    xTitre: "temps",
    xUnite: "µs",
    yTitre: "kV, ou dizaines de kA",
    xMin: 0,
    xMax: 40,
    yMin: 0,
    yMax: 3.5,
    echantillons: 500,
    series: [
      { id: "i", nom: "courant de choc, dizaines de kA", couleur: "serie-6", fonction: (t) => (p.ip * onde820(t)) / 10 },
      { id: "uv", nom: "tension de la varistance seule, kV", couleur: "serie-3", fonction: (t) => tensionVaristance(p.ip * onde820(t), p.up, 5) },
      {
        id: "u",
        nom: "tension aux bornes de l'appareil, kV",
        couleur: "serie-5",
        epaisseur: 2.6,
        fonction: (t) => tensionVaristance(p.ip * onde820(t), p.up, 5) + p.l * p.ip * derivee820(t),
      },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const limite = 0.8 * TENUES[p.cat - 1];
      c.save();
      c.strokeStyle = couleurs.texte;
      c.lineWidth = 1.6;
      c.setLineDash([12, 6]);
      const y = rr.versY(limite);
      c.beginPath();
      c.moveTo(rr.boite.x, y);
      c.lineTo(rr.boite.x + rr.boite.w, y);
      c.stroke();
      c.setLineDash([4, 4]);
      const x = rr.versX(instant);
      c.beginPath();
      c.moveTo(x, rr.boite.y);
      c.lineTo(x, rr.boite.y + rr.boite.h);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = couleurs.texte;
      c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
      c.textAlign = "right";
      c.fillText("0,8 Uw = " + nb(api, limite, 2) + " kV", rr.boite.x + rr.boite.w - 6, y - 6);
      c.restore();
    },
  });
  if (!traceur) return;
  ressources.push(traceur);

  const valeurs = api.sim.valeurs("#e-spd-valeurs", [
    { id: "t", libelle: "Instant", unite: "µs", decimales: 1 },
    { id: "i", libelle: "Courant à l'instant", unite: "kA", decimales: 2 },
    { id: "u", libelle: "Tension appareil à l'instant", unite: "kV", decimales: 2 },
    { id: "upf", libelle: "Maximum réel U_p,f", unite: "kV", decimales: 2 },
    { id: "maj", libelle: "Majoration U_p + L'ℓ (di/dt)max", unite: "kV", decimales: 2 },
    { id: "lim", libelle: "Limite 0,8 U_w", unite: "kV", decimales: 2 },
    { id: "verdict", libelle: "Verdict", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  let analyse = analyseSpd(p.ip, p.up, p.l);

  function maj() {
    const i = p.ip * onde820(instant);
    const u = tensionVaristance(i, p.up, 5) + p.l * p.ip * derivee820(instant);
    const lim = 0.8 * TENUES[p.cat - 1];
    const verdict = analyse.uMax <= lim ? "appareil protégé" : "protection insuffisante";
    if (valeurs) {
      valeurs.maj({
        t: instant,
        i,
        u,
        upf: analyse.uMax,
        maj: analyse.uvMax + p.l * analyse.dMax,
        lim,
        verdict,
      });
    }
    traceur.demanderRendu();
  }

  const curseurs = api.sim.curseurs(
    "#e-spd-curseurs",
    [
      { id: "ip", libelle: "Crête du courant 8/20", min: 1, max: 40, pas: 1, valeur: 10, unite: "kA" },
      { id: "up", libelle: "Niveau de protection U_p à 5 kA", min: 0.8, max: 2.5, pas: 0.1, valeur: 1.5, unite: "kV" },
      { id: "l", libelle: "Longueur totale des connexions ℓ", min: 0, max: 3, pas: 0.05, valeur: 0.5, unite: "m" },
      { id: "cat", libelle: "Tenue U_w de l'appareil", min: 1, max: 4, pas: 1, valeur: 2, format: (v) => nb(api, TENUES[v - 1], 1) + " kV" },
    ],
    (lus) => {
      Object.assign(p, lus);
      analyse = analyseSpd(p.ip, p.up, p.l);
      const haut = Math.max(analyse.uMax, p.ip / 10, 0.8 * TENUES[p.cat - 1]) * 1.15;
      traceur.definirPlage({ xMin: 0, xMax: 40, yMin: 0, yMax: haut });
      maj();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-spd-lecteur", {
    de: 0,
    a: 40,
    duree: 8,
    boucle: true,
    auto: false,
    libelle: "Avance du temps pendant le choc",
    rappel: (valeur) => {
      instant = valeur;
      maj();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(5.1);
  }
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";
  const r1 = (200 / (2 * Math.PI * 3)) * (Math.log(12 / 0.01) - 1);

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-piquet",
      titre: "Résistance d'un piquet de terre",
      niveau: "fondamental",
      enonce:
        "<p>Un piquet vertical de $3\\ \\mathrm{m}$ et de diamètre $20\\ \\mathrm{mm}$ est battu dans un sol de résistivité $200\\ \\Omega\\,\\mathrm{m}$. " +
        "Avec la formule de Dwight, quelle est sa résistance de terre ?</p>",
      valeur: r1,
      unite: "Ω",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Résistance R_T",
      etapes: [
        { texte: "$R_T = \\dfrac{\\rho}{2\\pi L}\\left[\\ln\\dfrac{4L}{r_0} - 1\\right]$ avec le rayon $r_0 = 10\\ \\mathrm{mm}$, et non le diamètre." },
        { texte: "$\\dfrac{4L}{r_0} = \\dfrac{12}{0{,}01} = 1200$, $\\ln 1200 = 7{,}09$, donc le crochet vaut $6{,}09$." },
        { texte: "$\\dfrac{\\rho}{2\\pi L} = \\dfrac{200}{6\\pi} = 10{,}61\\ \\Omega$, d'où $R_T = 10{,}61 \\times 6{,}09 = 64{,}6\\ \\Omega$." },
        { texte: "Contrôle : la règle $\\rho/L = 66{,}7\\ \\Omega$ concorde à $3\\ \\%$ près.", note: "Un tel piquet seul ne suffit pas à une installation : il faut une boucle ou plusieurs piquets espacés." },
      ],
      visuelCorrection: correctionEtapes(["4L / r0 = 12 / 0,01 = 1200 ; ln 1200 = 7,09", "ρ / (2πL) = 200 / (6π) = 10,61 Ω", "R_T = 10,61 × (7,09 - 1) = 64,6 Ω", "contrôle : ρ / L = 66,7 Ω"], "Formule de Dwight pour un piquet."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-62",
      titre: "Position de la sonde de potentiel",
      niveau: "fondamental",
      enonce:
        "<p>On mesure la terre d'un poste avec l'électrode de courant à $50\\ \\mathrm{m}$ de la prise. À quelle distance de la prise planter la sonde de potentiel pour la mesure principale, en mètres ?</p>",
      valeur: 0.618 * 50,
      unite: "m",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Distance E-P",
      etapes: [
        { texte: "Dans un sol homogène, $R_{mes} = R_T$ pour $x = \\frac{\\sqrt5 - 1}{2}\\,D \\approx 0{,}618\\,D$." },
        { texte: "$x = 0{,}618 \\times 50 = 30{,}9\\ \\mathrm{m}$." },
        { texte: "On complète par deux mesures à $0{,}52\\,D = 26\\ \\mathrm{m}$ et $0{,}72\\,D = 36\\ \\mathrm{m}$ ; leur concordance valide le palier.", note: "Si elles divergent, éloigner $H$ et recommencer." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Écart de mesure selon la position de la sonde, D = 50 m, a = 0,5 m",
          xTitre: "x",
          xUnite: "m",
          yTitre: "écart",
          yUnite: "%",
          xMin: 5,
          xMax: 45,
          yMin: -10,
          yMax: 10,
          series: [{ id: "e", nom: "R_mes / R_T - 1", couleur: "serie-1", fonction: (x) => rMesRelatif(x, 50, 0.5) * 100 }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([5, 4]);
            for (const x of [26, 30.9, 36]) {
              c.beginPath();
              c.moveTo(rr.versX(x), rr.boite.y);
              c.lineTo(rr.versX(x), rr.boite.y + rr.boite.h);
              c.stroke();
            }
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-pas",
      titre: "Tension de pas près d'un piquet foudroyé",
      niveau: "intermédiaire",
      enonce:
        "<p>Un piquet assimilé à une électrode hémisphérique écoule $20\\ \\mathrm{kA}$ de foudre dans un sol de $300\\ \\Omega\\,\\mathrm{m}$. Une personne marche à $5\\ \\mathrm{m}$ " +
        "du piquet, pas de $1\\ \\mathrm{m}$ dans la direction radiale. Quelle tension de pas présumée, en kilovolts, à la crête ?</p>",
      valeur: ((300 * 20000) / (2 * Math.PI)) * (1 / 5 - 1 / 6) / 1000,
      unite: "kV",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Tension de pas",
      etapes: [
        { texte: "$U_S = \\dfrac{\\rho I}{2\\pi}\\left(\\dfrac1x - \\dfrac1{x + 1}\\right)$, indépendante du rayon de l'électrode." },
        { texte: "$\\dfrac{\\rho I}{2\\pi} = \\dfrac{300 \\times 20\\,000}{2\\pi} = 954{,}9\\ \\mathrm{kV\\,m}$." },
        { texte: "$\\dfrac15 - \\dfrac16 = 0{,}0333\\ \\mathrm{m^{-1}}$, donc $U_S = 31{,}8\\ \\mathrm{kV}$." },
        { texte: "Interprétation : des dizaines de kilovolts entre les pieds, pendant quelques centaines de microsecondes : danger réel près d'un point d'impact.", note: "D'où l'interdiction de stationner près des descentes et des mâts par temps d'orage, et les revêtements isolants autour des descentes accessibles." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Potentiel du sol autour du piquet, 20 kA dans 300 Ω·m",
          xTitre: "distance",
          xUnite: "m",
          yTitre: "potentiel",
          yUnite: "kV",
          xMin: 1,
          xMax: 12,
          yMin: 0,
          yMax: 1000,
          series: [{ id: "v", nom: "V(x)", couleur: "serie-1", fonction: (x) => 954.93 / x }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([5, 4]);
            for (const x of [5, 6]) {
              c.beginPath();
              c.moveTo(rr.versX(x), rr.boite.y + rr.boite.h);
              c.lineTo(rr.versX(x), rr.versY(954.93 / x));
              c.lineTo(rr.boite.x, rr.versY(954.93 / x));
              c.stroke();
            }
            c.setLineDash([]);
            c.fillStyle = couleurs.texte;
            c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
            c.fillText("191,0 - 159,2 = 31,8 kV", rr.versX(6.4), rr.versY(200));
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-raccordement",
      titre: "Longueur de raccordement admissible",
      niveau: "intermédiaire",
      enonce:
        "<p>Un parafoudre de type 2 a $U_p = 1{,}3\\ \\mathrm{kV}$ et doit protéger un appareil de tenue $U_w = 2{,}5\\ \\mathrm{kV}$ contre une onde $8/20$ de $10\\ \\mathrm{kA}$. " +
        "Avec $L' = 1\\ \\mu\\mathrm{H/m}$, la raideur maximale de l'onde et la règle $U_{p,f} \\leq 0{,}8\\,U_w$, quelle longueur totale de connexions ne faut-il pas dépasser, en mètres ? " +
        "Le monteur a prévu $0{,}4\\ \\mathrm{m}$ côté phase et $0{,}6\\ \\mathrm{m}$ côté terre : est-ce acceptable ?</p>",
      valeur: (2.0 - 1.3) / 1.49,
      unite: "m",
      tolerance: 0.03,
      chiffres: 3,
      libelleChamp: "Longueur maximale ℓ",
      etapes: [
        { texte: "Limite : $0{,}8 \\times 2{,}5 = 2{,}0\\ \\mathrm{kV}$. Marge disponible pour les connexions : $2{,}0 - 1{,}3 = 0{,}7\\ \\mathrm{kV}$." },
        { texte: "Raideur maximale de l'onde $8/20$ : $0{,}149 \\times 10 = 1{,}49\\ \\mathrm{kA/\\mu s}$, soit $1{,}49\\ \\mathrm{kV}$ par mètre de connexion." },
        { texte: "$\\ell_{max} = 0{,}7/1{,}49 = 0{,}47\\ \\mathrm{m}$." },
        { texte: "Le montage prévu fait $1{,}0\\ \\mathrm{m}$ : $U_{p,f} \\approx 1{,}3 + 1{,}49 = 2{,}79\\ \\mathrm{kV}$, au-dessus de la limite et même de $U_w$. Refusé.", note: "Remède : raccordement en V sur les bornes du parafoudre, ou parafoudre placé contre la barre de terre." },
      ],
      visuelCorrection: correctionEtapes(["limite 0,8 × 2,5 = 2,0 kV ; marge 2,0 - 1,3 = 0,7 kV", "(di/dt)max = 0,149 × 10 = 1,49 kA/µs → 1,49 kV/m", "ℓmax = 0,7 / 1,49 = 0,47 m", "montage prévu 1,0 m → 2,79 kV : refusé"], "Niveau de protection effectif et longueur de raccordement."),
    })
  );

  const besoin = 8 + Math.sqrt(3 * 87);
  const hMat = (90 - Math.sqrt(8100 - 4 * besoin * besoin)) / 2;
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-mat",
      titre: "Hauteur du mât de la bâche",
      niveau: "avancé",
      enonce:
        "<p>La bâche du site est un réservoir cylindrique de $3\\ \\mathrm{m}$ de haut ; son point le plus éloigné du futur mât, transmetteur compris, est à $8\\ \\mathrm{m}$ du pied du mât. " +
        "Niveau de protection III. Quelle hauteur minimale de mât, en mètres, protège entièrement la bâche selon la sphère fictive ?</p>",
      valeur: hMat,
      unite: "m",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Hauteur minimale h",
      etapes: [
        { texte: "Niveau III : $r_s = 45\\ \\mathrm{m}$. Condition : $r_p(3\\ \\mathrm{m}) = \\sqrt{h(90 - h)} - \\sqrt{3 \\times 87} \\geq 8\\ \\mathrm{m}$." },
        { texte: "$\\sqrt{261} = 16{,}16\\ \\mathrm{m}$, donc $\\sqrt{h(90 - h)} \\geq 24{,}16\\ \\mathrm{m}$, soit $h(90 - h) \\geq 583{,}5\\ \\mathrm{m^2}$." },
        { texte: "$h^2 - 90h + 583{,}5 \\leq 0$ : plus petite racine $h = \\dfrac{90 - \\sqrt{8100 - 2334}}{2} = \\dfrac{90 - 75{,}93}{2} = 7{,}03\\ \\mathrm{m}$." },
        { texte: "On retient un mât de $8\\ \\mathrm{m}$, avec sa descente vers la prise locale, elle-même reliée à la boucle du bâtiment par le conducteur d'accompagnement.", note: "Contrôle : $h \\leq r_s$, la formule s'applique ; à $8\\ \\mathrm{m}$, $r_p(3) = 25{,}6 - 16{,}2 = 9{,}5\\ \\mathrm{m}$." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Rayon protégé à 3 m de hauteur selon la hauteur du mât, r = 45 m",
          xTitre: "hauteur du mât",
          xUnite: "m",
          yTitre: "rayon protégé à 3 m",
          yUnite: "m",
          xMin: 3,
          xMax: 20,
          yMin: 0,
          yMax: 25,
          series: [{ id: "rp", nom: "r_p(3 m)", couleur: "serie-1", fonction: (h) => Math.sqrt(h * (90 - h)) - Math.sqrt(261) }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([5, 4]);
            c.beginPath();
            c.moveTo(rr.boite.x, rr.versY(8));
            c.lineTo(rr.versX(hMat), rr.versY(8));
            c.lineTo(rr.versX(hMat), rr.boite.y + rr.boite.h);
            c.stroke();
            c.setLineDash([]);
            c.fillStyle = couleurs.texte;
            c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
            c.fillText("h = 7,03 m pour 8 m", rr.versX(hMat) + 8, rr.versY(8) + 16);
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "k6-diagnostic",
      titre: "Variateur détruit après un orage",
      niveau: "diagnostic",
      enonce:
        "<p>Après un orage, le variateur de la pompe, à $85\\ \\mathrm{m}$ de câble du tableau général, est détruit : pont d'entrée claqué. Le tableau général est intact, le voyant " +
        "du parafoudre de type 1 est vert, aucun parafoudre n'est installé dans le local de la pompe, et le câble de commande du variateur arrive dans le local par le mur opposé au " +
        "câble de puissance. Quelles causes sont plausibles ?</p>",
      multiple: true,
      options: [
        { texte: "La distance de protection du type 1 est dépassée : à 85 m, la surtension à l'extrémité du câble peut approcher le double de $U_{p,f}$.", juste: true },
        { texte: "Une surtension induite dans le câble de 85 m ou dans la boucle formée par les câbles de puissance et de commande, en aval du type 1.", juste: true },
        { texte: "La résistance de la prise de terre est trop élevée : il faut la diviser par deux." },
        { texte: "Le parafoudre de type 1 est sous-dimensionné en courant de choc." },
      ],
      etapes: [
        { texte: "Le tableau est intact et le type 1 n'a pas atteint sa fin de vie : la part de foudre arrivée par la ligne a été écoulée correctement à l'entrée." },
        { texte: "Mais le type 1 ne limite la tension qu'à ses bornes. À $85\\ \\mathrm{m}$, les réflexions et l'induction le long du câble s'ajoutent : c'est le cas typique du second parafoudre manquant." },
        { texte: "La boucle entre câble de puissance et câble de commande, entrés par deux murs opposés, ajoute une tension induite entre les deux bornes du variateur." },
        {
          texte: "La résistance de terre ne change presque rien aux tensions entre conducteurs du variateur ; la diviser par deux ne corrige pas la cause.",
          note: "Correctif : type 2 au local de la pompe raccordé en moins de $0{,}5\\ \\mathrm{m}$, câbles de puissance et de commande sur le même chemin, voyant du parafoudre remonté à l'automate.",
        },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const dessin =
          "<defs>" + marqueur("k6-fl") + "</defs>" +
          TRAITS + ' stroke-width="2"><rect x="30" y="60" width="90" height="70" rx="4"/><rect x="560" y="60" width="100" height="70" rx="4"/>' +
          '<path d="M120 80H560"/><path d="M120 150H500V200H610V130" stroke-dasharray="6 4"/>' +
          '<rect x="44" y="30" width="24" height="20" rx="3" stroke-width="1.5"/><rect x="574" y="30" width="24" height="20" rx="3" stroke-width="1.5" stroke-dasharray="3 3"/></g>' +
          TRAITS + ' stroke-width="1.3"><path d="M200 66H300" marker-start="url(#k6-fl)" marker-end="url(#k6-fl)"/></g>' +
          ECRITS + texte(36, 100, "tableau") + texte(570, 100, "variateur") + texte(36, 24, "type 1") + texte(560, 24, "type 2 à ajouter") +
          texte(190, 56, "85 m : réflexions") + texte(250, 176, "câble de commande, autre mur : boucle") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 700 220", dessin, "Deux causes : distance de protection dépassée et boucle entre câbles.");
      },
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-conceptuel",
      titre: "Pourquoi une terre très faible ne suffit pas",
      niveau: "conceptuel",
      enonce:
        "<p>Un exploitant propose de remplacer tous les parafoudres par une prise de terre de $0{,}5\\ \\Omega$, en affirmant qu'ainsi la foudre ira dans le sol sans toucher aux équipements. " +
        "Expliquez en quelques phrases, sans calcul long, pourquoi ce raisonnement est faux.</p>",
      motsCles: [["source de courant", "courant impose", "impose son courant", "kiloampere", "ka"], ["equipotenti", "meme potentiel", "ensemble", "monte"], ["difference", "ecart", "entre"], ["parafoudre", "liaison", "canalisation", "ligne", "cable"]],
      minimum: 2,
      exemple: "Trois phrases : ce que la foudre impose, ce qui arrive au potentiel du bâtiment, et ce qui se passe pour les conducteurs qui sortent du bâtiment.",
      etapes: [
        { texte: "La foudre est une source de courant : $50\\ \\mathrm{kA}$ dans $0{,}5\\ \\Omega$ élèvent encore la prise de $25\\ \\mathrm{kV}$ par rapport à la terre lointaine." },
        { texte: "Les équipements ne souffrent pas du potentiel absolu, mais de la différence entre leurs conducteurs : PE monté à $25\\ \\mathrm{kV}$, conducteurs actifs restés au potentiel du poste ou de la bâche." },
        { texte: "Seule l'équipotentialité de tout ce qui entre, directement ou par parafoudre, ramène ces différences sous la tenue des appareils.", note: "Une terre basse reste utile : elle réduit la part de courant qui part par les canalisations et les tensions de pas, mais elle ne remplace ni les liaisons ni les parafoudres." },
      ],
      visuelCorrection: correctionEtapes(["foudre = source de courant : 50 kA × 0,5 Ω = 25 kV", "PE à 25 kV, conducteurs actifs au potentiel lointain", "seules liaisons et parafoudres limitent l'écart", "terre basse utile, mais insuffisante"], "Différences de potentiel et équipotentialité."),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

const DESSIN_SITE =
  TRAITS + ' stroke-width="2"><path d="M20 190H540"/><path d="M120 190V70H440V190"/><path d="M280 70V40"/>' +
  '<rect x="150" y="120" width="70" height="50" rx="3"/><rect x="300" y="110" width="80" height="60" rx="3" stroke-dasharray="8 4"/>' +
  '<rect x="460" y="140" width="50" height="40" rx="3"/><path d="M20 150H150M380 150H460"/></g>' +
  ECRITS + texte(20, 140, "ligne entrante") + texte(152, 186, "tableau") + texte(306, 104, "armoire") + texte(456, 134, "transmetteur") + "</g>";

const DESSIN_ZONES =
  TRAITS + ' stroke-width="2"><path d="M20 200H540"/><path d="M150 200V100H410V200"/><path d="M150 100L280 60L410 100" stroke-dasharray="6 4" stroke-width="1.3"/><path d="M280 60V30"/></g>' +
  ECRITS + texte(30, 40, "A") + texte(460, 150, "B") + texte(270, 160, "C") + "</g>";

const VISUELS_QUIZ = [
  etapes(["type 1 : courant de foudre direct partiel", "essai en onde 10/350, paramètre I_imp", "type 2 : onde 8/20, I_n"], "Onde d'essai du type 1."),
  etapes(["U_S = ρI/(2π) (1/x - 1/(x+1))", "indépendante du rayon a", "agrandir l'électrode réduit R_T, pas U_S lointaine"], "Tension de pas et taille de l'électrode."),
  etapes(["R_T = ρ / (2πa)", "= 200 / (2π × 1)", "= 31,8 Ω"], "Électrode hémisphérique."),
  etapes(["en amont : choc de L vers PE avant le tore", "aucun courant différentiel vu", "en aval : fuite apparente de plusieurs kA"], "Parafoudre et différentiel."),
  etapes(["r_s = 10 I^0,65", "= 10 × 10^0,65 = 10 × 4,467", "= 44,7 m, arrondi à 45 m en niveau III"], "Distance d'amorçage."),
  etapes(["frontière LPZ 0 vers LPZ 1 : origine de l'installation", "type 1 au tableau général, à l'entrée de la ligne", "type 2 à l'armoire, frontière LPZ 1 vers LPZ 2"], "Emplacement du type 1."),
  etapes(["u = M di/dt", "Q : fusion au pied de l'arc", "W/R : échauffement et efforts"], "Grandeur responsable de l'induction."),
  etapes(["0,5 × 150 kA = 75 kA vers les canalisations", "une canalisation, 4 conducteurs", "75 / 4 = 18,75 kA par pôle"], "Partage simplifié du courant."),
  etapes(["sol réel non homogène : le point à 61,8 % n'est pas garanti", "trois mesures concordantes = palier", "sinon éloigner H"], "Validation de la mesure."),
  etapes(["A : au-dessus du captage, coups directs : LPZ 0A", "B : hors du bâtiment, sous le captage : LPZ 0B", "C : intérieur du bâtiment : LPZ 1"], "Lecture des zones."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Avec quelle onde de courant un parafoudre de type 1 est-il essayé ?</p>",
        options: ["$8/20\\ \\mu\\mathrm{s}$", "$10/350\\ \\mu\\mathrm{s}$", "$1{,}2/50\\ \\mu\\mathrm{s}$ en tension", "Un courant sinusoïdal à $50\\ \\mathrm{Hz}$"],
        bonnes: [1],
        explication: "Le type 1 doit écouler une part du courant de foudre direct, représentée par l'onde $10/350$ ; son paramètre est $I_{imp}$.",
        resume: "Onde du type 1",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>En agrandissant une électrode pour diviser sa résistance par deux, à courant écoulé égal, on divise par deux la tension de pas à $10\\ \\mathrm{m}$.</p>",
        reponse: false,
        explication: "Loin d'une électrode compacte, $U_S = \\frac{\\rho I}{2\\pi}\\left(\\frac1x - \\frac1{x+1}\\right)$ ne dépend pas de son rayon : seule $U_E$ est divisée par deux.",
        resume: "Tension de pas lointaine",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Électrode hémisphérique de rayon $1\\ \\mathrm{m}$ dans un sol de $200\\ \\Omega\\,\\mathrm{m}$. Résistance de terre, en ohms ?</p>",
        valeur: 200 / (2 * Math.PI),
        unite: "Ω",
        tolerance: 0.02,
        explication: "$R_T = \\rho/(2\\pi a) = 200/(2\\pi) = 31{,}8\\ \\Omega$.",
        resume: "Électrode hémisphérique",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Pourquoi place-t-on le parafoudre en amont du différentiel d'arrivée ?</p>",
        motsCles: [["tore", "differentiel", "detect"], ["fuite", "courant differentiel", "desequilibre", "ne voit pas", "traverse pas"], ["declench", "intempestif", "endommag", "detrui"]],
        minimum: 2,
        explication:
          "En amont, le courant de choc passe d'un conducteur actif au PE avant le tore : le différentiel ne voit aucun déséquilibre. En aval, il le verrait comme une fuite de plusieurs kiloampères : déclenchement intempestif, voire destruction.",
        resume: "Parafoudre et différentiel",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Distance d'amorçage $r_s = 10\\,I^{0{,}65}$ pour un coup de $10\\ \\mathrm{kA}$, en mètres ?</p>",
        valeur: 10 * Math.pow(10, 0.65),
        unite: "m",
        tolerance: 0.02,
        explication: "$10^{0{,}65} = 4{,}467$, donc $r_s = 44{,}7\\ \\mathrm{m}$ : c'est le rayon de $45\\ \\mathrm{m}$ du niveau III.",
        resume: "Sphère fictive",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur ce site, où placer le parafoudre de type 1 ?</p>",
        consigne: "Cliquez sur la zone correspondante.",
        viewBox: "0 0 560 210",
        dessin: DESSIN_SITE,
        zones: [
          { x: 144, y: 114, largeur: 82, hauteur: 62, etiquette: "tableau général", juste: true },
          { x: 294, y: 104, largeur: 92, hauteur: 72, etiquette: "armoire" },
          { x: 454, y: 134, largeur: 62, hauteur: 52, etiquette: "transmetteur" },
        ],
        explication: "À l'origine de l'installation, là où la ligne franchit la frontière LPZ 0 vers LPZ 1 : le tableau général.",
        resume: "Emplacement du type 1",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Quelle grandeur de l'onde de foudre commande la tension induite dans une boucle de câbles ?</p>",
        options: ["La charge $Q$", "L'énergie spécifique $W/R$", "La raideur $\\mathrm{d}i/\\mathrm{d}t$", "Le temps de mi-valeur $T_2$"],
        bonnes: [2],
        explication: "$u = M\\,\\mathrm{d}i/\\mathrm{d}t$. La charge commande la fusion au pied de l'arc, l'énergie spécifique l'échauffement et les efforts.",
        resume: "Induction",
      },
      {
        type: "calcul",
        enonce: repere(7) + "<p>Niveau II, $150\\ \\mathrm{kA}$. Méthode simplifiée, une seule canalisation d'énergie à quatre conducteurs actifs : courant de choc par pôle, en kiloampères ?</p>",
        valeur: (0.5 * 150) / 4,
        unite: "kA",
        tolerance: 0.01,
        explication: "$0{,}5 \\times 150/(1 \\times 4) = 18{,}75\\ \\mathrm{kA}$ en $10/350$ par pôle.",
        resume: "Partage du courant",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>Une mesure par la méthode des 62 % n'est validée que si les mesures à $52$, $62$ et $72\\ \\%$ de $D$ concordent.</p>",
        reponse: true,
        explication: "Le point à $61{,}8\\ \\%$ n'est exact que dans un sol homogène ; la concordance prouve l'existence du palier.",
        resume: "Méthode des 62 %",
      },
      {
        type: "schema",
        enonce: repere(9) + "<p>Laquelle des trois zones repérées est la zone LPZ 0B ?</p>",
        consigne: "Cliquez sur la lettre correspondante.",
        viewBox: "0 0 560 220",
        dessin: DESSIN_ZONES,
        zones: [
          { x: 14, y: 20, largeur: 50, hauteur: 34, etiquette: "A" },
          { x: 444, y: 130, largeur: 50, hauteur: 34, etiquette: "B", juste: true },
          { x: 254, y: 140, largeur: 50, hauteur: 34, etiquette: "C" },
        ],
        explication: "LPZ 0B : à l'extérieur, mais sous la protection du captage contre les coups directs, toujours exposée au champ complet.",
        resume: "Zones de protection",
      },
    ],
    { titre: "Quiz : dix questions mélangées" }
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
      { categorie: "Prise de terre", question: "Où est concentrée la résistance d'une prise de terre ?", reponse: "Près de l'électrode : $90\\ \\%$ de la chute de potentiel à moins de $10\\,a$ pour une hémisphère, $V(r) = \\rho I/(2\\pi r)$." },
      { categorie: "Prise de terre", question: "Ordres de grandeur d'un piquet et d'une boucle ?", reponse: "Piquet : $R_T \\approx \\rho/L$ ; boucle à fond de fouille : $R_T \\approx 2\\rho/L$ ; surface étendue : $\\rho/(4 r_e)$." },
      { categorie: "Sécurité", question: "Tension de contact et tension de pas ?", reponse: "$U_T$ : entre une masse touchée et les pieds, tend vers $U_E$ loin de la prise ; $U_S$ : entre deux points du sol à $1\\ \\mathrm{m}$, maximale près de la prise." },
      { categorie: "Mesure", question: "Principe et validation de la méthode des 62 % ?", reponse: "Courant de $E$ vers $H$, tension entre $E$ et $P$ ; $R_{mes} = R_T$ à $0{,}618\\,D$ en sol homogène ; validée si $52$, $62$ et $72\\ \\%$ concordent." },
      { categorie: "Mesure", question: "Méthode de Wenner ?", reponse: "Quatre piquets alignés à l'espacement $e$ : $\\rho = 2\\pi e\\,R_{mes}$, profondeur explorée de l'ordre de $e$." },
      { categorie: "Foudre", question: "Que représentent les ondes $10/350$ et $8/20$ ?", reponse: "$10/350$ : première décharge d'un coup direct, forte charge et forte énergie ; $8/20$ : courants induits ou transmis, brefs." },
      { categorie: "Foudre", question: "Quelle grandeur pour quel effet ?", reponse: "$Q$ : fusion au pied de l'arc ; $W/R$ : échauffement et efforts ; $\\mathrm{d}i/\\mathrm{d}t$ : tensions induites et chutes inductives." },
      { categorie: "Captage", question: "Sphère fictive : rayon et lecture ?", reponse: "$r_s = 10\\,I^{0{,}65}$ : $20$, $30$, $45$, $60\\ \\mathrm{m}$ pour les niveaux I à IV ; les points touchés peuvent être frappés, le reste est protégé." },
      { categorie: "Parafoudre", question: "Les quatre paramètres d'un parafoudre d'énergie ?", reponse: "$U_c \\geq 1{,}1\\,U_0$ en TN-S ; $I_{imp}$ ou $I_n$ ; $U_p$ ; et la longueur de raccordement, qui fixe $U_{p,f} = U_p + L'\\ell\\,\\mathrm{d}i/\\mathrm{d}t$." },
      { categorie: "Parafoudre", question: "Quand faut-il un second parafoudre ?", reponse: "Quand l'appareil est à plus d'une dizaine de mètres de câble, quand $U_{p,f}$ dépasse $0{,}8\\,U_w$, ou pour un appareil sensible : type 2 ou 3 près de lui." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["U_E = R_T × I_terre", "= 2 Ω × 20 kA", "= 40 kV par rapport à la terre lointaine"], "Élévation du potentiel de terre."),
  etapes(["type 1 en tête : U_p,f à ses bornes seulement", "à 50 m : réflexions et induction", "second parafoudre près de l'appareil"], "Distance de protection."),
  etapes(["U_p,f = U_p + L' ℓ (di/dt)max", "U_p : tension du composant", "L' ℓ di/dt : chute des connexions"], "Niveau de protection effectif."),
  etapes(["aval : t_max = 0,14 s", "amont : t_sd - 0,02 > 0,14 → t_sd > 0,16 s", "premier cran affichable : 0,2 s"], "Escalier chronométrique."),
  etapes(["zone instantanée : comparer les énergies", "I²t traversant aval < I²t de non-déclenchement amont", "limite donnée par les tables du constructeur"], "Sélectivité énergétique."),
  etapes(["U_T = U_alim - I (R_L + R_câble)", "= 24 - 0,020 × (250 + 16,33)", "= 18,67 V"], "Tension disponible au transmetteur."),
  etapes(["U_d = (2√2/π) U cos α", "= 207,1 × cos 60°", "= 103,5 V"], "Pont PD2 tout thyristor."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Une prise de terre de $2\\ \\Omega$ écoule $20\\ \\mathrm{kA}$ de foudre. Élévation de son potentiel par rapport à la terre lointaine, en kilovolts, en négligeant l'inductance ?</p>",
        valeur: 40,
        unite: "kV",
        tolerance: 0.01,
        explication: "$U_E = R_T\\,I = 2 \\times 20\\,000 = 40\\ \\mathrm{kV}$.",
        resume: "Élévation de potentiel",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Un parafoudre de type 1 en tête du tableau général suffit à protéger un variateur situé à $50\\ \\mathrm{m}$ de câble.</p>",
        reponse: false,
        explication: "Au-delà d'une dizaine de mètres, réflexions et induction peuvent approcher $2\\,U_{p,f}$ : un type 2 près du variateur est nécessaire.",
        resume: "Distance de protection",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. De quoi se compose le niveau de protection effectif $U_{p,f}$ vu par l'appareil ?</p>",
        options: [
          "De $U_c$ seulement",
          "De $U_p$ et de la chute inductive des connexions du parafoudre",
          "De la résistance de la prise de terre multipliée par le courant",
          "De $U_w$ diminuée de $U_p$",
        ],
        bonnes: [1],
        explication: "$U_{p,f} = U_p + L'\\ell\\,(\\mathrm{d}i/\\mathrm{d}t)_{max}$, majoration prudente.",
        resume: "Niveau effectif",
      },
      {
        type: "qcm",
        enonce: repere(3) + "<p>Cours précédent. Un départ coupe au plus tard en $0{,}14\\ \\mathrm{s}$. L'amont électronique a une fenêtre $[t_{sd} - 0{,}02\\ ;\\ t_{sd} + 0{,}04]$. Quel est le plus petit réglage sélectif parmi les crans proposés ?</p>",
        options: ["$0{,}1\\ \\mathrm{s}$", "$0{,}15\\ \\mathrm{s}$", "$0{,}2\\ \\mathrm{s}$", "$0{,}3\\ \\mathrm{s}$"],
        bonnes: [2],
        explication: "Il faut $t_{sd} - 0{,}02 \\gt 0{,}14$, soit $t_{sd} \\gt 0{,}16\\ \\mathrm{s}$ : le premier cran qui convient est $0{,}2\\ \\mathrm{s}$.",
        resume: "Escalier chronométrique",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Cours précédent. Dans la zone où amont et aval sont tous deux instantanés, la sélectivité se juge en comparant l'énergie traversante de l'aval à l'énergie de non-déclenchement de l'amont.</p>",
        reponse: true,
        explication: "Sous $10\\ \\mathrm{ms}$, les courbes ne départagent plus ; la comparaison porte sur les $I^2 t$, d'après les tables du constructeur.",
        resume: "Sélectivité énergétique",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Boucle 4-20 mA alimentée sous $24\\ \\mathrm{V}$, résistance de lecture $250\\ \\Omega$, câble de $16{,}33\\ \\Omega$ aller et retour. Tension disponible aux bornes du transmetteur à $20\\ \\mathrm{mA}$, en volts ?</p>",
        valeur: 24 - 0.02 * 266.33,
        unite: "V",
        tolerance: 0.01,
        explication: "$U_T = 24 - 0{,}020 \\times 266{,}33 = 18{,}67\\ \\mathrm{V}$.",
        resume: "Budget de boucle",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Pont PD2 tout thyristor alimenté sous $230\\ \\mathrm{V}$ efficaces, angle de retard $60^\\circ$, conduction continue. Tension moyenne redressée, en volts ?</p>",
        valeur: ((2 * Math.SQRT2) / Math.PI) * 230 * 0.5,
        unite: "V",
        tolerance: 0.01,
        explication: "$U_d = \\frac{2\\sqrt2}{\\pi}\\,U\\cos\\alpha = 207{,}1 \\times 0{,}5 = 103{,}5\\ \\mathrm{V}$.",
        resume: "Redresseur commandé",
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
    titre: "Où en suis-je sur la mise à la terre et la protection contre la foudre ?",
  });
  if (auto) ressources.push(auto);
}
