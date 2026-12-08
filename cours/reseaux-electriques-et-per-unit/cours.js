/* ==========================================================================
   cours/reseaux-electriques-et-per-unit/cours.js
   Réseaux électriques et per unit : passage d'une impédance à travers un
   transformateur, impédances réduites de la chaîne du site, défaut
   déplaçable, diagramme de Kapp manipulable, réduction pas à pas du réseau,
   exercices, quiz, cartes, révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Données du réseau du site, valeurs réduites sur Sb = 1 MVA
   -------------------------------------------------------------------------- */

const SB = 1; /* MVA */
const UB_HTA = 20000;
const UB_BT = 410;
const IB_HTA = 1e6 / (Math.sqrt(3) * UB_HTA);
const IB_BT = 1e6 / (Math.sqrt(3) * UB_BT);
const R_T2_PROPRE = 2350 / 160000;

function c(r, x) {
  return { r, x };
}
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
function cConj(a) {
  return { r: a.r, x: -a.x };
}
function cMod(a) {
  return Math.hypot(a.r, a.x);
}
function cEch(a, k) {
  return { r: a.r * k, x: a.x * k };
}

/** Impédances réduites de la chaîne, sur la base sb (MVA). */
function chaine({ scc = 2500, km = 5, sn = 160, ucc = 4, sb = SB } = {}) {
  const zq = c(0, sb / scc);
  const ztr = c(0, (0.17 * sb) / 36);
  const zl = c((0.125 * km * sb) / 400, (0.11 * km * sb) / 400);
  const u = ucc / 100;
  const r = Math.min(R_T2_PROPRE, u * 0.95);
  const zt = cEch(c(r, Math.sqrt(u * u - r * r)), sb / (sn / 1000));
  return { zq, ztr, zl, zt };
}

const BASE = chaine();
const Z_LIV = cAdd(cAdd(BASE.zq, BASE.ztr), BASE.zl);
const Z_TGBT = cAdd(Z_LIV, BASE.zt);
const Z_CABLE = c((0.0172 * 55) / 10 / 0.1681, (0.08e-3 * 55) / 0.1681);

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

function courantTexte(api, i) {
  if (i >= 1000) return nb(api, i / 1000, 2) + " kA";
  return nb(api, i, i < 100 ? 1 : 0) + " A";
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
  construireTransfert(racine, api);
  construireChaine(racine, api);
  construireDefaut(racine, api);
  construireKapp(racine, api);
  construireReduction(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #e-methodes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"),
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
    ["#e-reseau-figure svg", 2.2],
    ["#e-equivalents-figure svg", 2.0],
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
      id: "pu-c1-zcc",
      titre: "Impédance de court-circuit d'un transformateur",
      niveau: "fondamental",
      enonce:
        "<p>Transformateur de $160\\ \\mathrm{kVA}$, $20\\ \\mathrm{kV}/410\\ \\mathrm{V}$, $u_{cc} = 4\\ \\%$. Module de son impédance de court-circuit par phase, vue du côté basse tension, en milliohms ?</p>",
      valeur: (0.04 * 410 * 410) / 160000 * 1000,
      unite: "mΩ",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Impédance $|\\underline{Z}_{cc}|$",
      etapes: [
        { texte: "$|\\underline{Z}_{cc}| = u_{cc}\\,U_n^2/S_n$, avec la tension du côté où l'on veut l'impédance." },
        { texte: "$|\\underline{Z}_{cc}| = 0{,}04 \\times 410^2/160\\,000 = 0{,}04 \\times 1{,}0506 = 0{,}04203\\ \\Omega$." },
        { texte: "Soit $42{,}0\\ \\mathrm{m\\Omega}$.", note: "Vue du côté $20\\ \\mathrm{kV}$, la même impédance vaut $0{,}04 \\times 20\\,000^2/160\\,000 = 100\\ \\Omega$." },
      ],
      visuelCorrection: correctionEtapes(
        ["|Zcc| = ucc × Un² / Sn", "= 0,04 × 410² / 160 000", "= 0,04203 Ω = 42,0 mΩ (côté BT)", "côté 20 kV : 0,04 × 20 000² / 160 000 = 100 Ω"],
        "Impédance de court-circuit de T2 vue de chaque côté."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pu-c2-courant",
      titre: "Courant assigné d'un transformateur de poste source",
      niveau: "fondamental",
      enonce: "<p>Courant assigné côté $20\\ \\mathrm{kV}$ d'un transformateur de $36\\ \\mathrm{MVA}$, en ampères ?</p>",
      valeur: 36e6 / (Math.sqrt(3) * 20000),
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Courant $I_n$",
      etapes: [
        { texte: "Triphasé équilibré : $S = \\sqrt3\\,U I$, avec $U$ tension composée." },
        { texte: "$I_n = 36 \\times 10^6/(\\sqrt3 \\times 20\\,000) = 36 \\times 10^6/34\\,641 = 1039\\ \\mathrm{A}$." },
        { texte: "Contrôle : environ $28{,}9\\ \\mathrm{A}$ par MVA à $20\\ \\mathrm{kV}$, soit $36 \\times 28{,}9 = 1040\\ \\mathrm{A}$.", note: "Ces $28{,}87\\ \\mathrm{A}$ par MVA seront le courant de base de la zone HTA." },
      ],
      visuelCorrection: correctionEtapes(
        ["S = √3 × U × I", "I = 36 000 000 / (√3 × 20 000)", "= 36 000 000 / 34 641 = 1039 A"],
        "Courant assigné du transformateur du poste source."
      ),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "pu-c3-ramener",
      titre: "Ramener une impédance à travers un transformateur",
      niveau: "fondamental",
      enonce:
        "<p>Une impédance $Z_2$ est placée au secondaire d'un transformateur $U_{1n}/U_{2n}$. Quelle impédance voit-on depuis le primaire ?</p>",
      options: [
        { texte: "$Z_2\\,(U_{1n}/U_{2n})^2$", juste: true },
        { texte: "$Z_2\\,U_{1n}/U_{2n}$" },
        { texte: "$Z_2\\,(U_{2n}/U_{1n})^2$" },
        { texte: "$Z_2$, le transformateur ne modifie pas les impédances" },
      ],
      etapes: [
        { texte: "Vue du primaire, la tension est multipliée par $U_{1n}/U_{2n}$ et le courant divisé par le même rapport." },
        { texte: "L'impédance, quotient de la tension par le courant, est donc multipliée par le carré du rapport." },
        { texte: "Pour $T_2$ : $(20\\,000/410)^2 = 2380$.", note: "C'est ce facteur que les bases du per unit absorbent : l'impédance de base est multipliée par le même carré." },
      ],
      visuelCorrection: correctionEtapes(
        ["V1 = V2 × (U1n/U2n)  ;  I1 = I2 × (U2n/U1n)", "Z1' = V1 / I1 = Z2 × (U1n/U2n)²", "T2 : × (20 000/410)² = × 2380"],
        "Impédance ramenée au primaire."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   D. Passage d'une impédance à travers le transformateur (lecteur et curseurs)
   -------------------------------------------------------------------------- */

const ETAPES_TRANSFERT = [
  "Étape 1 : impédance de court-circuit vue du côté BT, en milliohms",
  "Étape 2 : passage de la frontière, multiplication par (U1/U2)²",
  "Étape 3 : division par l'impédance de base de chaque zone",
  "Étape 4 : le transformateur idéal devient un fil, seule reste z",
];

function construireTransfert(racine, api) {
  const conteneur = racine.querySelector("#d-transfert-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 300",
    role: "img",
    "aria-label": "Transformateur T2 entre zone HTA et zone BT ; l'impédance de court-circuit passe du côté BT au côté HTA, puis est divisée par l'impédance de base de chaque zone ; le transformateur idéal disparaît",
  });
  svg.innerHTML =
    "<defs>" + marqueur("d-tr-fl") + "</defs>" +
    TRAITS + ' stroke-width="2"><path d="M30 120H350"/><path d="M410 120H730"/>' +
    '<path d="M30 250H730" stroke-width="1.2"' + MIXTE + "/>" +
    '<path d="M60 102H96" stroke-width="1.5" marker-end="url(#d-tr-fl)"/>' +
    '<path d="M380 46V270" stroke-width="1" stroke-dasharray="5 5"/></g>' +
    '<g data-role="transfo" fill="none" stroke="currentColor" stroke-width="2"><circle cx="368" cy="120" r="18"/><circle cx="392" cy="120" r="18"/></g>' +
    '<g data-role="fil" fill="none" stroke="currentColor" stroke-width="2.6" opacity="0"><path d="M350 120H410"/></g>' +
    '<g data-role="boite"><rect x="0" y="105" width="120" height="30" rx="4" stroke="currentColor" stroke-width="2.4" style="fill: var(--fond-2)"/></g>' +
    ECRITS +
    texte(70, 62, "zone HTA", ' font-weight="600"') +
    texte(560, 62, "zone BT", ' font-weight="600"') +
    texte(330, 160, "T2", ' data-role="nomT2"') +
    texte(66, 96, "I") +
    texte(40, 274, "neutre de l'étoile équivalente, référence commune", ' font-size="11"') +
    '<text data-role="etape" x="30" y="28" font-weight="600"></text>' +
    '<text data-role="ubHTA" x="70" y="80" font-size="11"></text>' +
    '<text data-role="ubBT" x="560" y="80" font-size="11"></text>' +
    '<text data-role="valeur" x="0" y="124" text-anchor="middle" font-size="11.5"></text>' +
    '<text data-role="facteur" x="380" y="200" text-anchor="middle" font-size="11.5"></text>' +
    '<text data-role="puHTA" x="140" y="200" text-anchor="middle" font-size="11.5"></text>' +
    '<text data-role="puBT" x="620" y="200" text-anchor="middle" font-size="11.5"></text>' +
    '<text data-role="final" x="380" y="232" text-anchor="middle" font-size="12.5" font-weight="600"></text>' +
    "</g>";
  conteneur.appendChild(svg);

  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const boite = role("boite");
  const rect = boite.querySelector("rect");

  const valeurs = api.sim.valeurs("#d-transfert-valeurs", [
    { id: "zbt", libelle: "Z côté BT", unite: "mΩ", decimales: 2 },
    { id: "zhta", libelle: "Z ramenée côté HTA", unite: "Ω", decimales: 2 },
    { id: "rapport", libelle: "(U1/U2)²", decimales: 0 },
    { id: "zbbt", libelle: "Zb BT", unite: "mΩ", decimales: 1 },
    { id: "zbhta", libelle: "Zb HTA", unite: "Ω", decimales: 1 },
    { id: "pu", libelle: "z réduite, les deux côtés", unite: "pu", decimales: 4 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { ucc: 4, sn: 160, u1: 20, p: 0 };

  function rendre() {
    const u1 = etat.u1 * 1000;
    const zbt = (etat.ucc / 100) * (UB_BT * UB_BT) / (etat.sn * 1000);
    const rapport = (u1 / UB_BT) ** 2;
    const zhta = zbt * rapport;
    const zbbt = (UB_BT * UB_BT) / 1e6;
    const zbhta = (u1 * u1) / 1e6;
    const pu = zbt / zbbt;
    const p = etat.p;
    const n = Math.min(3, Math.floor(p));
    const fr = p - Math.floor(p);
    role("etape").textContent = ETAPES_TRANSFERT[p >= 4 ? 3 : n];
    role("ubHTA").textContent = "Ub = " + nb(api, etat.u1, 1) + " kV, Zb = " + nb(api, zbhta, 1) + " Ω";
    role("ubBT").textContent = "Ub = 410 V, Zb = " + nb(api, zbbt * 1000, 1) + " mΩ";

    /* Position de la boîte : côté BT, puis glissement vers le côté HTA. */
    const xBT = 560;
    const xHTA = 140;
    let t = 0;
    if (p >= 1 && p < 2) t = fr;
    else if (p >= 2) t = 1;
    const lisse = t * t * (3 - 2 * t);
    const cx = xBT + (xHTA - xBT) * lisse;
    rect.setAttribute("x", f1(cx - 60));
    const lib = role("valeur");
    lib.setAttribute("x", f1(cx));
    if (p < 1) lib.textContent = nb(api, zbt * 1000, 2) + " mΩ";
    else if (p < 2) {
      const intermediaire = zbt * Math.pow(rapport, lisse);
      lib.textContent = intermediaire < 1 ? nb(api, intermediaire * 1000, 1) + " mΩ" : nb(api, intermediaire, 2) + " Ω";
    } else lib.textContent = nb(api, zhta, 2) + " Ω";

    role("facteur").textContent = p >= 1 ? "× (" + nb(api, etat.u1, 1) + " kV / 410 V)² = × " + nb(api, rapport, 0) : "";
    if (p >= 2) {
      const a = p >= 3 ? 1 : fr;
      role("puHTA").textContent = nb(api, zhta, 2) + " / " + nb(api, zbhta, 1) + " = " + nb(api, pu, 4) + " pu";
      role("puBT").textContent = nb(api, zbt * 1000, 2) + " / " + nb(api, zbbt * 1000, 1) + " = " + nb(api, pu, 4) + " pu";
      role("puHTA").setAttribute("opacity", f1(a));
      role("puBT").setAttribute("opacity", f1(a));
    } else {
      role("puHTA").textContent = "";
      role("puBT").textContent = "";
    }
    const disparition = p >= 3 ? Math.min(1, p - 3) : 0;
    role("transfo").setAttribute("opacity", (1 - disparition).toFixed(2));
    role("nomT2").setAttribute("opacity", (1 - disparition).toFixed(2));
    role("fil").setAttribute("opacity", disparition.toFixed(2));
    role("final").textContent =
      p >= 3 ? "z = ucc × Sb / Sn = " + nb(api, etat.ucc / 100, 3) + " × 1 / " + nb(api, etat.sn / 1000, 3) + " = " + nb(api, pu, 4) + " pu" : "";

    if (valeurs) valeurs.maj({ zbt: zbt * 1000, zhta, rapport, zbbt: zbbt * 1000, zbhta, pu });
  }

  const curseurs = api.sim.curseurs(
    "#d-transfert-curseurs",
    [
      { id: "ucc", libelle: "Tension de court-circuit $u_{cc}$", min: 3, max: 8, pas: 0.1, valeur: 4, unite: "%" },
      { id: "sn", libelle: "Puissance assignée $S_n$", min: 100, max: 1000, pas: 10, valeur: 160, unite: "kVA" },
      { id: "u1", libelle: "Tension du réseau HTA $U_1$", min: 10, max: 33, pas: 0.5, valeur: 20, unite: "kV" },
    ],
    (lues) => {
      etat.ucc = lues.ucc;
      etat.sn = lues.sn;
      etat.u1 = lues.u1;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#d-transfert-lecteur", {
    de: 0,
    a: 4,
    duree: 12,
    boucle: false,
    auto: false,
    libelle: "Passage de la frontière, étape par étape",
    rappel: (valeur) => {
      etat.p = valeur;
      rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Impédances réduites de la chaîne du site (curseurs)
   -------------------------------------------------------------------------- */

function construireChaine(racine, api) {
  const conteneur = racine.querySelector("#e-chaine-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 290",
    role: "img",
    "aria-label": "Barres proportionnelles aux impédances réduites du réseau 63 kV, du poste source, du départ HTA et du transformateur du site, et impédance totale vue du tableau",
  });
  const lignes = [
    { id: "zq", nom: "réseau 63 kV" },
    { id: "ztr", nom: "poste source" },
    { id: "zl", nom: "départ HTA" },
    { id: "zt", nom: "transformateur site" },
    { id: "tot", nom: "total au tableau" },
  ];
  let contenu =
    '<defs><pattern id="e-ch-hach" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="currentColor" stroke-width="2"/></pattern></defs>' +
    TRAITS + ' stroke-width="1"><path d="M188 22V262" opacity="0.6"/><path d="M16 208H744" stroke-dasharray="4 4" opacity="0.5"/></g>' +
    ECRITS + texte(16, 16, "élément", ' font-size="11" opacity="0.75"') + texte(196, 16, "module de l'impédance réduite", ' font-size="11" opacity="0.75"') +
    texte(590, 16, "valeur (pu)", ' font-size="11" opacity="0.75"') + texte(690, 16, "part", ' font-size="11" opacity="0.75"') + "</g>";
  lignes.forEach((ligne, i) => {
    const y = 48 + i * 44 + (ligne.id === "tot" ? 8 : 0);
    contenu +=
      '<g data-ligne="' + ligne.id + '">' +
      '<rect x="190" y="' + (y - 13) + '" width="2" height="22" rx="2" fill="' + (ligne.id === "tot" ? "url(#e-ch-hach)" : "currentColor") +
      '" fill-opacity="' + (ligne.id === "tot" ? "1" : "0.28") + '" stroke="currentColor" stroke-width="1.6"/>' +
      ECRITS + texte(16, y + 3, ligne.nom) + '<text data-v x="590" y="' + (y + 3) + '"></text><text data-p x="690" y="' + (y + 3) + '"></text></g></g>';
  });
  contenu += ECRITS + '<text data-role="base" x="16" y="282" font-size="11"></text></g>';
  svg.innerHTML = contenu;
  conteneur.appendChild(svg);

  const valeurs = api.sim.valeurs("#e-chaine-valeurs", [
    { id: "ztot", libelle: "|z| au tableau", unite: "pu", decimales: 4 },
    { id: "icc", libelle: "Icc au tableau", unite: "kA", decimales: 2 },
    { id: "major", libelle: "Majorant In / ucc", unite: "kA", decimales: 2 },
    { id: "scc", libelle: "Scc au point de livraison", unite: "MVA", decimales: 1 },
    { id: "iliv", libelle: "Icc au point de livraison", unite: "kA", decimales: 2 },
    { id: "part", libelle: "Part du transformateur", unite: "%", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function format(v) {
    if (v >= 100) return nb(api, v, 1);
    if (v >= 1) return nb(api, v, 3);
    if (v >= 0.01) return nb(api, v, 4);
    return nb(api, v, 6);
  }

  const curseurs = api.sim.curseurs(
    "#e-chaine-curseurs",
    [
      { id: "scc", libelle: "Puissance de court-circuit du réseau 63 kV", min: 200, max: 10000, pas: 100, valeur: 2500, unite: "MVA" },
      { id: "km", libelle: "Longueur du départ HTA", min: 0, max: 30, pas: 0.5, valeur: 5, unite: "km" },
      { id: "sn", libelle: "Puissance du transformateur du site", min: 100, max: 1000, pas: 10, valeur: 160, unite: "kVA" },
      { id: "ucc", libelle: "Tension de court-circuit du transformateur", min: 3, max: 8, pas: 0.1, valeur: 4, unite: "%" },
      {
        id: "sb",
        libelle: "Puissance de base $S_b$ (exposant de 10)",
        min: -1,
        max: 2,
        pas: 1,
        valeur: 0,
        format: (v) => nb(api, Math.pow(10, v), v < 0 ? 1 : 0) + " MVA",
      },
    ],
    (lues) => {
      const sb = Math.pow(10, lues.sb);
      const z = chaine({ scc: lues.scc, km: lues.km, sn: lues.sn, ucc: lues.ucc, sb });
      const tot = cAdd(cAdd(cAdd(z.zq, z.ztr), z.zl), z.zt);
      const modules = { zq: cMod(z.zq), ztr: cMod(z.ztr), zl: cMod(z.zl), zt: cMod(z.zt), tot: cMod(tot) };
      const maxi = Math.max(modules.zq, modules.ztr, modules.zl, modules.zt, 1e-12);
      for (const id of Object.keys(modules)) {
        const groupe = svg.querySelector('[data-ligne="' + id + '"]');
        if (!groupe) continue;
        const largeur = id === "tot" ? 380 * (modules.tot / Math.max(maxi, modules.tot)) : 380 * (modules[id] / Math.max(maxi, modules.tot));
        groupe.querySelector("rect").setAttribute("width", f1(Math.max(2, largeur)));
        groupe.querySelector("[data-v]").textContent = format(modules[id]);
        groupe.querySelector("[data-p]").textContent = id === "tot" ? "100 %" : nb(api, (100 * modules[id]) / modules.tot, 1) + " %";
      }
      svg.querySelector('[data-role="base"]').textContent =
        "base : Sb = " + nb(api, sb, sb < 1 ? 1 : 0) + " MVA ; les barres sont rapportées au total ; la base ne change ni les proportions ni les ampères";
      const ib = (sb * 1e6) / (Math.sqrt(3) * UB_BT);
      const zliv = cAdd(cAdd(z.zq, z.ztr), z.zl);
      const sccLiv = sb / cMod(zliv);
      const inT = (lues.sn * 1000) / (Math.sqrt(3) * UB_BT);
      if (valeurs) {
        valeurs.maj({
          ztot: modules.tot,
          icc: ib / modules.tot / 1000,
          major: inT / (lues.ucc / 100) / 1000,
          scc: sccLiv,
          iliv: (sccLiv * 1e6) / (Math.sqrt(3) * UB_HTA) / 1000,
          part: (100 * modules.zt) / modules.tot,
        });
      }
    }
  );
  if (curseurs) ressources.push(curseurs);
}

/* --------------------------------------------------------------------------
   E. Défaut déplaçable le long de la chaîne (poignée)
   -------------------------------------------------------------------------- */

const X0 = 60;
const X_LIV = 330;
const X_TGBT = 440;
const X_FIN = 700;

function construireDefaut(racine, api) {
  const conteneur = racine.querySelector("#e-defaut-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 340",
    role: "img",
    "aria-label": "Chaîne du poste source au départ du compresseur avec un défaut triphasé déplaçable, et échelle logarithmique du courant réduit et du courant en ampères",
  });
  const yL = 120;
  const yA = 270;
  const xLog = (v) => X0 + ((Math.log10(Math.max(1, v)) - 0) / 4) * (X_FIN - X0);
  let graduations = "";
  let etiquettes = "";
  for (let d = 0; d <= 4; d += 1) {
    const x = xLog(Math.pow(10, d));
    graduations += '<path d="M' + f1(x) + " " + (yA - 6) + "V" + (yA + 6) + '"/>';
    etiquettes += texte(x - 8, yA + 22, ["1", "10", "100", "1000", "10 000"][d], ' font-size="10.5"');
  }
  svg.innerHTML =
    "<defs>" + marqueur("e-df-fl") + "</defs>" +
    TRAITS + ' stroke-width="2">' +
    '<path d="M' + X0 + " " + (yL - 34) + "V" + (yL + 34) + '" stroke-width="5"/>' +
    '<path d="M' + X0 + " " + yL + "H" + X_LIV + '"/>' +
    '<path d="M' + X_LIV + " " + (yL - 10) + "v20" + '" stroke-width="1.4"/>' +
    '<path d="M' + X_LIV + " " + yL + "H368" + '"/>' +
    '<circle cx="382" cy="' + yL + '" r="14"/><circle cx="402" cy="' + yL + '" r="14"/>' +
    '<path d="M416 ' + yL + "H" + X_TGBT + '"/>' +
    '<path d="M' + X_TGBT + " " + (yL - 34) + "V" + (yL + 34) + '" stroke-width="5"/>' +
    '<path d="M' + X_TGBT + " " + yL + "H" + X_FIN + '"/>' +
    '<circle cx="' + (X_FIN + 18) + '" cy="' + yL + '" r="16"/>' +
    '<path d="M392 52V196" stroke-width="1" stroke-dasharray="6 5"/>' +
    '<path d="M' + X0 + " " + yA + "H" + X_FIN + '" stroke-width="1.4"/>' + graduations +
    "</g>" +
    '<path data-role="chemin" d="" fill="none" stroke-width="5" stroke-linecap="round" opacity="0.55" style="stroke: var(--serie-1)"/>' +
    '<path data-role="fleche" d="" fill="none" stroke="currentColor" stroke-width="1.6" marker-end="url(#e-df-fl)"/>' +
    '<path data-role="eclair" d="" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>' +
    '<path data-role="losange" d="" fill="currentColor"/>' +
    '<path data-role="triangle" d="" fill="none" stroke="currentColor" stroke-width="2"/>' +
    ECRITS +
    texte(70, 30, "zone HTA : Ub 20 kV, Ib 28,87 A", ' font-size="11"') +
    texte(430, 30, "zone BT : Ub 410 V, Ib 1408 A", ' font-size="11"') +
    texte(30, yL + 54, "barres HTA", ' font-size="10.5"') +
    texte(30, yL + 66, "poste source", ' font-size="10.5"') +
    texte(130, yL - 14, "départ souterrain 5 km", ' font-size="10.5"') +
    texte(X_LIV - 28, yL - 22, "livraison", ' font-size="10.5"') +
    texte(370, yL + 34, "T2", ' font-size="10.5"') +
    texte(X_TGBT - 14, yL + 54, "TGBT", ' font-size="10.5"') +
    texte(500, yL - 14, "câble 4G10, 55 m", ' font-size="10.5"') +
    texte(X_FIN + 13, yL + 4, "M") +
    texte(X0, yA - 16, "échelle logarithmique : losange plein = courant réduit (pu) ; triangle = courant en centaines d'ampères", ' font-size="10.5"') +
    etiquettes +
    '<text data-role="lieu" x="' + X0 + '" y="' + (yL + 88) + '" font-size="11.5" font-weight="600"></text>' +
    '<text data-role="calcul" x="' + X0 + '" y="' + (yL + 106) + '" font-size="11.5"></text>' +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-defaut-valeurs", [
    { id: "ub", libelle: "Tension de base de la zone", unite: "V", decimales: 0 },
    { id: "ib", libelle: "Courant de base de la zone", unite: "A", decimales: 2 },
    { id: "z", libelle: "|zF| cumulée", unite: "pu", decimales: 5 },
    { id: "i", libelle: "Courant réduit", unite: "pu", decimales: 2 },
    { id: "icc", libelle: "Courant de court-circuit", unite: "kA", decimales: 2 },
    { id: "scc", libelle: "Puissance de court-circuit", unite: "MVA", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function calculer(x) {
    const zBarres = cAdd(BASE.zq, BASE.ztr);
    if (x <= X_LIV) {
      const d = ((x - X0) / (X_LIV - X0)) * 5;
      const z = cAdd(zBarres, cEch(BASE.zl, d / 5));
      return { z, zone: "HTA", ub: UB_HTA, ib: IB_HTA, lieu: d < 0.05 ? "défaut aux barres HTA du poste source" : "défaut sur le départ HTA, à " + nb(api, d, 2) + " km du poste source", xf: x };
    }
    if (x < 392) return { z: Z_LIV, zone: "HTA", ub: UB_HTA, ib: IB_HTA, lieu: "défaut au point de livraison, bornes HTA de T2", xf: X_LIV };
    if (x <= X_TGBT) return { z: Z_TGBT, zone: "BT", ub: UB_BT, ib: IB_BT, lieu: "défaut au tableau général, juste après T2", xf: X_TGBT };
    const l = ((x - X_TGBT) / (X_FIN - X_TGBT)) * 55;
    return { z: cAdd(Z_TGBT, cEch(Z_CABLE, l / 55)), zone: "BT", ub: UB_BT, ib: IB_BT, lieu: "défaut sur le câble du compresseur, à " + nb(api, l, 1) + " m du tableau", xf: x };
  }

  function rendre(x) {
    const r = calculer(x);
    const zm = cMod(r.z);
    const i = 1 / zm;
    const icc = i * r.ib;
    const xf = r.xf;
    role("chemin").setAttribute("d", "M" + X0 + " " + yL + "H" + f1(xf));
    const xa = Math.max(X0 + 8, Math.min(xf - 30, X0 + 60));
    role("fleche").setAttribute("d", "M" + f1(xa - 28) + " " + (yL - 22) + "H" + f1(xa));
    role("eclair").setAttribute("d", "M" + f1(xf) + " " + (yL + 8) + "l-8 14h12l-8 14");
    const xi = xLog(i);
    role("losange").setAttribute("d", "M" + f1(xi) + " " + (yA - 9) + "l7 9-7 9-7-9Z");
    const xa2 = xLog(icc / 100);
    role("triangle").setAttribute("d", "M" + f1(xa2) + " " + (yA + 30) + "l7 12h-14Z");
    role("lieu").textContent = r.lieu + ", zone " + r.zone;
    role("calcul").textContent = "i = 1/|zF| = " + nb(api, i, 2) + " pu ; Icc = " + nb(api, i, 2) + " × " + nb(api, r.ib, 2) + " A = " + courantTexte(api, icc);
    if (valeurs) valeurs.maj({ ub: r.ub, ib: r.ib, z: zm, i, icc: icc / 1000, scc: SB / zm });
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: X0, y: yL },
    a: { x: X_FIN, y: yL },
    min: X0,
    max: X_FIN,
    pas: 2,
    valeur: 380,
    libelle: "Position du défaut le long de la chaîne",
    rappel: (mesure) => rendre(mesure.valeur),
  });
  if (poignee) ressources.push(poignee);
  else rendre(380);
}

/* --------------------------------------------------------------------------
   E. Diagramme de Kapp en valeurs réduites (poignée et curseurs)
   -------------------------------------------------------------------------- */

function construireKapp(racine, api) {
  const conteneur = racine.querySelector("#e-kapp-vivant");
  if (!conteneur) return;
  const O = { x: 160, y: 190 };
  const L = 420;
  const RI = 120;
  const z = cAdd(BASE.zl, BASE.zt);
  const svg = svgEl("svg", {
    viewBox: "0 0 760 380",
    role: "img",
    "aria-label": "Diagramme de Kapp : tension du tableau en référence, courant orientable par une poignée, chutes résistive et réactive, tension du point de livraison",
  });
  svg.innerHTML =
    "<defs>" + marqueur("e-kp-fl") + "</defs>" +
    TRAITS + ' stroke-width="1" opacity="0.5"><path d="M40 ' + O.y + 'H740"/><circle cx="' + O.x + '" cy="' + O.y + '" r="' + RI + '" stroke-dasharray="3 5"/></g>' +
    '<path data-role="v2" fill="none" stroke="currentColor" stroke-width="3.2" marker-end="url(#e-kp-fl)"/>' +
    '<path data-role="i" fill="none" stroke="currentColor" stroke-width="1.6" marker-end="url(#e-kp-fl)"/>' +
    '<path data-role="ri" fill="none" stroke-width="2.4" marker-end="url(#e-kp-fl)" style="stroke: var(--serie-1)"/>' +
    '<path data-role="xi" fill="none" stroke-width="2.4" marker-end="url(#e-kp-fl)" style="stroke: var(--serie-3)"/>' +
    '<path data-role="v1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="7 5" marker-end="url(#e-kp-fl)"/>' +
    '<path data-role="arc" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
    ECRITS +
    '<text data-role="tv2" font-weight="600">v2</text>' +
    '<text data-role="ti">i</text>' +
    '<text data-role="tri" font-size="11">r i</text>' +
    '<text data-role="txi" font-size="11">jx i</text>' +
    '<text data-role="tv1" font-weight="600">v1</text>' +
    '<text data-role="tphi" font-size="11">φ</text>' +
    texte(40, 22, "point de livraison maintenu à 1 pu ; chaîne départ HTA et T2 : z = 0,0934 + j0,2339 pu", ' font-size="11"') +
    texte(40, 366, "au-dessous de l'axe : courant en retard, charge inductive ; au-dessus : courant en avance, charge capacitive", ' font-size="10.5"') +
    '<text data-role="agr" x="40" y="40" font-size="11"></text>' +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-kapp-valeurs", [
    { id: "phi", libelle: "Angle φ de la charge", unite: "°", decimales: 1 },
    { id: "cos", libelle: "cos φ", decimales: 3 },
    { id: "p", libelle: "P", unite: "kW", decimales: 1 },
    { id: "q", libelle: "Q", unite: "kvar", decimales: 1 },
    { id: "v2", libelle: "|v2| au tableau", unite: "pu", decimales: 4 },
    { id: "u2", libelle: "Tension composée au tableau", unite: "V", decimales: 1 },
    { id: "dv", libelle: "Chute exacte", unite: "%", decimales: 2 },
    { id: "dva", libelle: "Chute approchée rp + xq", unite: "%", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { angle: -22.8, s: 87, k: 10 };

  function point(base, vec, echelle) {
    return { x: base.x + vec.r * echelle, y: base.y - vec.x * echelle };
  }
  function seg(a, b) {
    return "M" + f1(a.x) + " " + f1(a.y) + "L" + f1(b.x) + " " + f1(b.y);
  }

  function rendre() {
    const phi = -etat.angle;
    const sMod = etat.s / 1000;
    const s = c(sMod * Math.cos((phi * Math.PI) / 180), sMod * Math.sin((phi * Math.PI) / 180));
    let v2 = c(1, 0);
    for (let n = 0; n < 60; n += 1) v2 = cAdd(c(1, 0), cEch(cMul(z, cConj(cDiv(s, v2))), -1));
    const m2 = cMod(v2);
    const ir = cEch(cConj(s), 1 / m2);
    const ri = cEch(ir, z.r);
    const xi = cMul(c(0, z.x), ir);
    const chute = cMod(cAdd(ri, xi));
    const kMax = chute > 0 ? 150 / (chute * L) : etat.k;
    const k = Math.max(1, Math.min(etat.k, kMax));
    const P2 = { x: O.x + m2 * L, y: O.y };
    const P3 = point(P2, ri, k * L);
    const P4 = point(P3, xi, k * L);
    role("v2").setAttribute("d", seg(O, P2));
    const rad = (etat.angle * Math.PI) / 180;
    const Pi = { x: O.x + RI * Math.cos(rad), y: O.y - RI * Math.sin(rad) };
    role("i").setAttribute("d", seg(O, Pi));
    role("ri").setAttribute("d", sMod > 0 ? seg(P2, P3) : "");
    role("xi").setAttribute("d", sMod > 0 ? seg(P3, P4) : "");
    role("v1").setAttribute("d", seg(O, P4));
    const ra = 46;
    const fin = { x: O.x + ra * Math.cos(rad), y: O.y - ra * Math.sin(rad) };
    role("arc").setAttribute("d", "M" + (O.x + ra) + " " + O.y + "A" + ra + " " + ra + " 0 0 " + (etat.angle < 0 ? 1 : 0) + " " + f1(fin.x) + " " + f1(fin.y));
    const pose = (nom, x, y) => {
      const el = role(nom);
      el.setAttribute("x", f1(x));
      el.setAttribute("y", f1(y));
    };
    pose("tv2", O.x + (m2 * L) / 2 - 10, O.y + 20);
    pose("ti", Pi.x + 8, Pi.y + (etat.angle < 0 ? 14 : -6));
    pose("tri", (P2.x + P3.x) / 2 + 6, (P2.y + P3.y) / 2 + (ri.x < 0 ? 16 : -8));
    pose("txi", (P3.x + P4.x) / 2 + 8, (P3.y + P4.y) / 2);
    pose("tv1", (O.x + P4.x) / 2, (O.y + P4.y) / 2 + (P4.y < O.y ? -10 : 18));
    pose("tphi", O.x + ra + 6, O.y + (etat.angle < 0 ? 18 : -8));
    role("tri").setAttribute("opacity", sMod > 0.005 ? "1" : "0");
    role("txi").setAttribute("opacity", sMod > 0.005 ? "1" : "0");
    role("agr").textContent = "chutes agrandies " + nb(api, k, 1) + " fois pour être visibles";
    const dva = z.r * s.r + z.x * s.x;
    if (valeurs) {
      valeurs.maj({
        phi,
        cos: Math.cos((phi * Math.PI) / 180),
        p: s.r * 1000,
        q: s.x * 1000,
        v2: m2,
        u2: m2 * UB_BT,
        dv: (1 - m2) * 100,
        dva: dva * 100,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-kapp-curseurs",
    [
      { id: "s", libelle: "Puissance apparente de la charge", min: 0, max: 200, pas: 1, valeur: 87, unite: "kVA" },
      { id: "k", libelle: "Agrandissement des chutes sur le dessin", min: 1, max: 20, pas: 1, valeur: 10, unite: "fois" },
    ],
    (lues) => {
      etat.s = lues.s;
      etat.k = lues.k;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "cercle",
    centre: O,
    rayon: RI,
    min: -90,
    max: 90,
    boucle: false,
    pas: 1,
    valeur: -22.8,
    libelle: "Angle du courant par rapport à la tension du tableau",
    rappel: (mesure) => {
      etat.angle = mesure.angle;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   H. Réduction pas à pas du réseau de l'exemple (lecteur)
   -------------------------------------------------------------------------- */

const ELEMENTS_H = [
  { nom: "réseau", val: "j0,0004", z: BASE.zq },
  { nom: "poste source", val: "j0,00472", z: BASE.ztr },
  { nom: "départ HTA", val: "0,00156 + j0,00138", z: BASE.zl },
  { nom: "T2", val: "0,0918 + j0,2325", z: BASE.zt },
];
const FUSIONS_H = [
  { texte: "j0,00512", point: "barres HTA du poste source", zone: "HTA" },
  { texte: "0,00156 + j0,00650", point: "point de livraison", zone: "HTA" },
  { texte: "0,0934 + j0,2390", point: "tableau général", zone: "BT" },
];
const ETAPES_H = [
  "Schéma réduit complet : quatre impédances en série",
  "Étape 1 : réseau et poste source, barres HTA à 195,2 MVA",
  "Étape 2 : départ HTA ajouté, point de livraison à 149,6 MVA",
  "Étape 3 : T2 ajouté, impédance vue du tableau",
  "Étape 4 : icc = 1/|zF| = 3,897 pu, soit 3,897 × 1408 A = 5,49 kA",
];

function construireReduction(racine, api) {
  const conteneur = racine.querySelector("#h-reduction-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 250",
    role: "img",
    "aria-label": "Réduction du schéma équivalent réduit par sommes successives, jusqu'au courant de court-circuit au tableau",
  });
  const xs = [120, 250, 390, 560];
  const larg = [100, 110, 150, 150];
  let boites = "";
  ELEMENTS_H.forEach((el, i) => {
    boites +=
      '<g data-el="' + i + '">' + TRAITS + ' stroke-width="2"><rect x="' + xs[i] + '" y="88" width="' + larg[i] + '" height="26" rx="3"/></g>' +
      ECRITS + texte(xs[i] + 6, 105, el.val, ' font-size="10.5"') + texte(xs[i] + 4, 134, el.nom, ' font-size="10.5"') + "</g></g>";
  });
  svg.innerHTML =
    TRAITS + ' stroke-width="2"><circle cx="50" cy="150" r="18"/><path d="M41 150c3-8 6-8 9 0s6 8 9 0" stroke-width="1.6"/>' +
    '<path d="M50 132V101H120"/><path d="M710 101H730V140"/><path d="M730 140l-8 12h12l-8 12" stroke-width="2.2"/><path d="M730 164V200"/>' +
    '<path d="M50 168V200H730"/><path d="M30 214H750" stroke-width="1.2"' + MIXTE + "/></g>" +
    '<path data-role="fils" fill="none" stroke="currentColor" stroke-width="2"/>' +
    boites +
    '<g data-role="fusion" opacity="0"><rect data-role="frect" x="120" y="84" width="100" height="34" rx="4" stroke="currentColor" stroke-width="3.2" style="fill: var(--fond-2)"/>' +
    ECRITS + '<text data-role="ftexte" x="0" y="105" font-size="11" font-weight="600"></text><text data-role="fpoint" x="0" y="134" font-size="10.5"></text></g></g>' +
    ECRITS + texte(62, 184, "e = 1") + texte(30, 238, "neutre, référence (trait mixte) ; défaut triphasé franc au tableau à droite", ' font-size="10.5"') +
    '<text data-role="etape" x="16" y="30" font-weight="600"></text>' +
    '<text data-role="resultat" x="200" y="186" font-size="13" font-weight="600"></text></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#h-reduction-valeurs", [
    { id: "z", libelle: "|z| cumulée", unite: "pu", decimales: 5 },
    { id: "scc", libelle: "Scc au point atteint", unite: "MVA", decimales: 2 },
    { id: "i", libelle: "Courant réduit", unite: "pu", decimales: 3 },
    { id: "icc", libelle: "Courant de court-circuit", unite: "kA", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function etatFusion(n) {
    /* n éléments fusionnés (2, 3 ou 4) */
    let z = c(0, 0);
    for (let i = 0; i < n; i += 1) z = cAdd(z, ELEMENTS_H[i].z);
    return z;
  }

  function rendre(p) {
    const n = Math.min(4, Math.floor(p + 1e-9));
    const fr = p - Math.floor(p);
    role("etape").textContent = ETAPES_H[n];
    /* À l'étape n (1 à 3), les n + 1 premiers éléments sont fusionnés.
       Transition vers l'étape suivante : l'élément absorbé s'efface pendant
       la première moitié, la nouvelle somme apparaît pendant la seconde. */
    const fusionnes = n >= 1 ? Math.min(4, n + 1) : 0;
    const transition = n < 3 && fr > 0;
    const premiereMoitie = transition && fr < 0.5;
    for (let i = 0; i < 4; i += 1) {
      const g = svg.querySelector('[data-el="' + i + '"]');
      let op = i < fusionnes ? 0 : 1;
      if (transition) {
        const absorbes = n === 0 ? [0, 1] : [n + 1];
        if (absorbes.includes(i)) op = premiereMoitie ? 1 - 2 * fr : 0;
      }
      g.setAttribute("opacity", op.toFixed(2));
    }
    const fusion = role("fusion");
    let indice = n >= 1 ? Math.min(3, n) : 0;
    let opacite = n >= 1 ? 1 : 0;
    if (transition && !premiereMoitie) {
      indice = n + 1;
      opacite = n === 0 ? (fr - 0.5) * 2 : 1;
    }
    if (indice > 0) {
      const dernier = indice;
      const x0 = xs[0];
      const x1 = xs[dernier] + larg[dernier];
      role("frect").setAttribute("x", f1(x0 - 4));
      role("frect").setAttribute("width", f1(x1 - x0 + 8));
      const f = FUSIONS_H[indice - 1];
      role("ftexte").textContent = f.texte;
      role("ftexte").setAttribute("x", f1(x0 + 6));
      role("fpoint").textContent = f.point;
      role("fpoint").setAttribute("x", f1(x0 + 4));
    }
    fusion.setAttribute("opacity", opacite.toFixed(2));
    /* fils entre les boîtes encore visibles */
    let d = "";
    for (let i = 0; i < 3; i += 1) d += "M" + (xs[i] + larg[i]) + " 101H" + xs[i + 1];
    d += "M" + (xs[3] + larg[3]) + " 101H710";
    role("fils").setAttribute("d", d);
    role("resultat").textContent = n >= 4 ? "icc = 1 / 0,25662 = 3,897 pu  ;  Icc = 3,897 × 1408,2 A = 5487 A" : "";

    const nbFus = n === 0 ? 1 : Math.min(4, n + 1);
    const z = etatFusion(nbFus);
    const zm = cMod(z);
    const ib = nbFus >= 4 ? IB_BT : nbFus === 1 ? 1e6 / (Math.sqrt(3) * 63000) : IB_HTA;
    if (valeurs) valeurs.maj({ z: zm, scc: SB / zm, i: 1 / zm, icc: ib / zm / 1000 });
  }

  const lecteur = api.sim.lecteur("#h-reduction-lecteur", {
    de: 0,
    a: 4,
    duree: 10,
    boucle: false,
    auto: false,
    libelle: "Réduction du schéma, étape par étape",
    rappel: (valeur) => rendre(valeur),
  });
  if (lecteur) ressources.push(lecteur);
  rendre(0);
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

const DESSIN_PU =
  TRAITS + ' stroke-width="2"><circle cx="40" cy="120" r="16"/><path d="M40 104V60H70"/><rect x="70" y="48" width="70" height="24" rx="3"/>' +
  '<path d="M140 60H170"/><rect x="170" y="48" width="80" height="24" rx="3"/><path d="M250 60H280"/><rect x="280" y="48" width="100" height="24" rx="3"/>' +
  '<path d="M380 60H410"/><rect x="410" y="48" width="110" height="24" rx="3"/><path d="M520 60H560V100"/><path d="M560 100l-7 11h11l-7 11" stroke-width="2"/>' +
  '<path d="M560 122V160H40V136"/><path d="M20 176H580" stroke-width="1.1"' + MIXTE + "/></g>" +
  ECRITS.replace('font-size="12"', 'font-size="10.5"') +
  texte(74, 64, "j0,0004") + texte(174, 64, "j0,00472") + texte(284, 64, "0,0016+j0,0014") + texte(414, 64, "0,0918+j0,2325") +
  texte(78, 92, "réseau") + texte(174, 92, "poste source") + texte(290, 92, "départ HTA") + texte(450, 92, "T2") + texte(10, 124, "e") + texte(568, 116, "TGBT") + "</g>";

const DESSIN_ZONES =
  TRAITS + ' stroke-width="2"><path d="M30 70V130" stroke-width="5"/><path d="M30 100H150"/><circle cx="164" cy="100" r="14"/><circle cx="184" cy="100" r="14"/>' +
  '<path d="M198 100H330"/><circle cx="344" cy="100" r="14"/><circle cx="364" cy="100" r="14"/><path d="M378 100H480"/><path d="M480 70V130" stroke-width="5"/>' +
  '<path d="M174 40V170M354 40V170" stroke-width="1" stroke-dasharray="5 5"/></g>' +
  ECRITS.replace('font-size="12"', 'font-size="11"') + texte(40, 160, "zone 63 kV") + texte(220, 160, "zone 20 kV") + texte(390, 160, "zone 410 V") +
  texte(130, 30, "63/20 kV") + texte(318, 30, "20 kV/410 V") + "</g>";

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pu-k1-base",
      titre: "Grandeurs de base de la zone HTA",
      niveau: "fondamental",
      enonce:
        "<p>Zone HTA du site : $U_b = 20\\ \\mathrm{kV}$, $S_b = 1\\ \\mathrm{MVA}$. Calculez l'impédance de base, puis donnez le courant de base de la zone, en ampères.</p>",
      valeur: IB_HTA,
      unite: "A",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Courant de base $I_b$",
      etapes: [
        { texte: "$Z_b = U_b^2/S_b = 20\\,000^2/10^6 = 400\\ \\Omega$." },
        { texte: "$I_b = S_b/(\\sqrt3\\,U_b) = 10^6/(\\sqrt3 \\times 20\\,000) = 10^6/34\\,641 = 28{,}87\\ \\mathrm{A}$." },
        { texte: "Contrôle : $Z_b I_b \\sqrt3 = 400 \\times 28{,}87 \\times 1{,}732 = 20\\,000\\ \\mathrm{V} = U_b$.", note: "La tension simple de base vaut $Z_b I_b = 11{,}55\\ \\mathrm{kV}$." },
      ],
      visuelCorrection: correctionEtapes(
        ["Zb = Ub² / Sb = 20 000² / 1 000 000 = 400 Ω", "Ib = Sb / (√3 × Ub) = 1 000 000 / 34 641 = 28,87 A", "contrôle : √3 × Zb × Ib = 20 000 V"],
        "Grandeurs de base de la zone HTA."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pu-k2-ligne",
      titre: "Impédance réduite du départ souterrain",
      niveau: "fondamental",
      enonce:
        "<p>Le départ HTA mesure $5\\ \\mathrm{km}$, avec $0{,}125 + j0{,}11\\ \\Omega/\\mathrm{km}$ sous $20\\ \\mathrm{kV}$. Module de son impédance réduite sur $1\\ \\mathrm{MVA}$, exprimé en pour cent ?</p>",
      valeur: (Math.hypot(0.625, 0.55) / 400) * 100,
      unite: "%",
      tolerance: 0.015,
      chiffres: 3,
      libelleChamp: "Module $|\\underline{z}_L|$",
      etapes: [
        { texte: "$\\underline{Z}_L = 5 \\times (0{,}125 + j0{,}11) = 0{,}625 + j0{,}55\\ \\Omega$, module $\\sqrt{0{,}625^2 + 0{,}55^2} = 0{,}8326\\ \\Omega$." },
        { texte: "$|\\underline{z}_L| = 0{,}8326/400 = 0{,}002081$ pu, soit $0{,}208\\ \\%$." },
        { texte: "À comparer aux $25\\ \\%$ de $T_2$ sur la même base : le départ est cent vingt fois moins impédant.", note: "Sous $410\\ \\mathrm{V}$, les mêmes $0{,}83\\ \\Omega$ vaudraient $4{,}95$ pu : la tension fait tout." },
      ],
      visuelCorrection: correctionEtapes(
        ["ZL = 5 × (0,125 + j0,11) = 0,625 + j0,55 Ω", "|ZL| = 0,8326 Ω", "|zL| = 0,8326 / 400 = 0,00208 pu = 0,208 %"],
        "Conversion d'une impédance en ohms."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "pu-k3-groupe",
      titre: "Changement de base de l'alternateur du groupe",
      niveau: "intermédiaire",
      enonce:
        "<p>L'alternateur du groupe électrogène a une réactance subtransitoire $x''_d = 12\\ \\%$ sur sa base propre, $100\\ \\mathrm{kVA}$ et $400\\ \\mathrm{V}$. Valeur réduite sur la base de l'étude, $1\\ \\mathrm{MVA}$ et $410\\ \\mathrm{V}$ ?</p>",
      valeur: 0.12 * 10 * Math.pow(400 / 410, 2),
      unite: "pu",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Réactance $x''_d$ sur la base de l'étude",
      etapes: [
        { texte: "Formule : $x_{nouv} = x_{anc}\\,(S_{b,nouv}/S_{b,anc})(U_{b,anc}/U_{b,nouv})^2$." },
        { texte: "Facteur de puissance : $1/0{,}1 = 10$ ; facteur de tension : $(400/410)^2 = 0{,}9518$." },
        { texte: "$x''_d = 0{,}12 \\times 10 \\times 0{,}9518 = 1{,}142$ pu.", note: "Contrôle en ohms : $0{,}12 \\times 400^2/100\\,000 = 0{,}192\\ \\Omega$, et $0{,}192/0{,}1681 = 1{,}142$." },
      ],
      visuelCorrection: correctionEtapes(
        ["x = 0,12 × (1 / 0,1) × (400 / 410)²", "= 0,12 × 10 × 0,9518 = 1,142 pu", "contrôle : 0,192 Ω / 0,1681 Ω = 1,142"],
        "Changement de base avec facteur de tension."
      ),
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "pu-k4-dominant",
      titre: "Lecture du schéma réduit",
      niveau: "intermédiaire",
      consigne: "Cliquez sur l'élément qui limite le plus le courant de court-circuit au tableau.",
      enonce: "<p>Schéma équivalent réduit de la chaîne du site, sur $1\\ \\mathrm{MVA}$, défaut triphasé au tableau.</p>",
      viewBox: "0 0 600 190",
      dessin: DESSIN_PU,
      zones: [
        { x: 66, y: 40, largeur: 78, hauteur: 60, etiquette: "réseau" },
        { x: 166, y: 40, largeur: 88, hauteur: 60, etiquette: "poste source" },
        { x: 276, y: 40, largeur: 108, hauteur: 60, etiquette: "départ HTA" },
        { x: 406, y: 40, largeur: 118, hauteur: 60, etiquette: "T2", juste: true },
      ],
      etapes: [
        { texte: "En valeurs réduites sur une même base, les impédances se comparent directement." },
        { texte: "$|\\underline{z}_{T2}| = 0{,}25$ pu contre $0{,}0067$ pu pour tout l'amont : $T_2$ représente $97\\ \\%$ du module total." },
        { texte: "C'est donc lui qui fixe le courant au tableau, à $1/0{,}2566 = 3{,}90$ pu.", note: "En ohms, il aurait fallu ramener toutes les impédances à la même tension pour s'en apercevoir." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const barres = [
          ["réseau", 0.0004],
          ["poste source", 0.00472],
          ["départ HTA", 0.00208],
          ["T2", 0.25],
        ];
        let d = TRAITS + ' stroke-width="1.4">';
        let t = ECRITS.replace('font-size="12"', 'font-size="11"');
        barres.forEach(([nom, v], i) => {
          const y = 30 + i * 34;
          d += '<rect x="150" y="' + (y - 12) + '" width="' + f1(Math.max(2, (v / 0.25) * 420)) + '" height="20" rx="2"/>';
          t += texte(16, y + 3, nom) + texte(150 + Math.max(2, (v / 0.25) * 420) + 8, y + 3, nb(api, v, v < 0.01 ? 5 : 2) + " pu");
        });
        d += "</g>";
        t += texte(16, 168, "longueurs proportionnelles aux modules réduits : T2 domine (97 %)") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 700 180", d + t, "Modules des impédances réduites de la chaîne.");
      },
    })
  );

  const i1 = cDiv(c(1, 0), Z_TGBT);
  const xg = 0.12 * 10 * Math.pow(400 / 410, 2);
  const i2 = cDiv(c(1, 0), c(0, xg));
  const isomme = cAdd(i1, i2);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "pu-k5-couplage",
      titre: "Couplage fugitif du groupe et du réseau",
      niveau: "avancé",
      enonce:
        "<p>Pour un retour sur réseau sans coupure, le groupe électrogène ($j1{,}142$ pu) et le réseau ($\\underline{z}_F = 0{,}09335 + j0{,}23904$ pu vu du tableau) sont couplés quelques secondes sur le tableau général. " +
        "Les deux forces électromotrices réduites valent $1$ et sont en phase. Un défaut triphasé franc survient au tableau. Courant de court-circuit total, en kiloampères ? Les appareils de $10\\ \\mathrm{kA}$ conviennent-ils ?</p>",
      valeur: (cMod(isomme) * IB_BT) / 1000,
      unite: "kA",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Courant total $I_{cc}$",
      etapes: [
        { texte: "Les deux sources débitent en parallèle dans le défaut : les courants réduits s'ajoutent en complexes." },
        { texte: "Réseau : $\\underline{i}_1 = 1/(0{,}09335 + j0{,}23904) = 1{,}4175 - j3{,}6297$ pu, module $3{,}897$." },
        { texte: "Groupe : $\\underline{i}_2 = 1/(j1{,}142) = -j0{,}8755$ pu." },
        { texte: "Somme : $1{,}4175 - j4{,}5052$, module $4{,}723$ pu ; $I_{cc} = 4{,}723 \\times 1408{,}2 = 6651\\ \\mathrm{A}$, soit $6{,}65\\ \\mathrm{kA}$." },
        { texte: "Marge sur $10\\ \\mathrm{kA}$ : $1{,}50$. La tenue est acquise, mais la sélectivité énergétique de l'arrivée n'avait été établie que jusqu'à $6{,}59\\ \\mathrm{kA}$ : à vérifier par les tables.", note: "L'addition des modules donnerait $4{,}773$ pu : $1\\ \\%$ de trop, car les angles diffèrent de $21^\\circ$." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const O = { x: 60, y: 30 };
        const k = 50;
        const p1 = { x: O.x + i1.r * k, y: O.y - i1.x * k };
        const p2 = { x: p1.x + i2.r * k, y: p1.y - i2.x * k };
        const d =
          "<defs>" + marqueur("k5-fl") + "</defs>" +
          TRAITS + ' stroke-width="1" opacity="0.5"><path d="M20 30H400"/><path d="M60 10V270"/></g>' +
          TRAITS + ' stroke-width="2.2"><path d="M' + O.x + " " + O.y + "L" + f1(p1.x) + " " + f1(p1.y) + '" marker-end="url(#k5-fl)"/>' +
          '<path d="M' + f1(p1.x) + " " + f1(p1.y) + "L" + f1(p2.x) + " " + f1(p2.y) + '" marker-end="url(#k5-fl)"/>' +
          '<path d="M' + O.x + " " + O.y + "L" + f1(p2.x) + " " + f1(p2.y) + '" stroke-dasharray="7 5" marker-end="url(#k5-fl)"/></g>' +
          ECRITS.replace('font-size="12"', 'font-size="11"') +
          texte((O.x + p1.x) / 2 + 10, (O.y + p1.y) / 2, "i1 réseau 3,897 pu, -68,7°") +
          texte(p1.x + 10, (p1.y + p2.y) / 2, "i2 groupe 0,876 pu, -90°") +
          texte((O.x + p2.x) / 2 - 150, (O.y + p2.y) / 2 + 20, "somme, tirets : 4,723 pu, -72,5°") +
          texte(200, 22, "axe réel : référence e = 1") +
          texte(200, 262, "Icc = 4,723 × 1408,2 A = 6,65 kA") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 520 280", d, "Somme complexe des courants des deux sources.");
      },
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "pu-k6-diagnostic",
      titre: "Note de calcul suspecte",
      niveau: "diagnostic",
      enonce:
        "<p>Une note de calcul reçue d'un sous-traitant annonce, pour le tableau général du site, un courant de court-circuit de $30{,}2\\ \\mathrm{kA}$, calculé en per unit sur $1\\ \\mathrm{MVA}$ avec $|\\underline{z}_F| = 0{,}0466$ pu. " +
        "Le transformateur est bien $T_2$, $160\\ \\mathrm{kVA}$, $4\\ \\%$. Quelle est la cause la plus probable ?</p>",
      options: [
        { texte: "La tension de court-circuit $0{,}04$ a été utilisée telle quelle, sans conversion de la base propre de $160\\ \\mathrm{kVA}$ à la base de $1\\ \\mathrm{MVA}$.", juste: true },
        { texte: "Le courant de base de la zone HTA a été utilisé au lieu de celui de la zone BT." },
        { texte: "La puissance de court-circuit du réseau amont a été surestimée." },
        { texte: "La résistance du transformateur a été négligée." },
      ],
      etapes: [
        { texte: "Premier contrôle : le majorant $I_{2n}/u_{cc} = 225{,}3/0{,}04 = 5{,}63\\ \\mathrm{kA}$. Annoncer $30{,}2\\ \\mathrm{kA}$, plus de cinq fois ce majorant, est impossible." },
        { texte: "Ce majorant ne dépend que du transformateur : l'erreur porte donc sur lui, pas sur le réseau amont, dont l'effet est de quelques pour cent." },
        { texte: "$0{,}0466 - 0{,}0067 \\approx 0{,}040$ : on reconnaît $u_{cc}$ non converti. Converti, $z_{T2} = 0{,}04 \\times 1/0{,}16 = 0{,}25$ pu, et l'on retrouve $5{,}49\\ \\mathrm{kA}$." },
        { texte: "Avec le courant de base HTA, l'erreur irait dans l'autre sens : $112\\ \\mathrm{A}$.", note: "Négliger la résistance changerait le résultat de quelques pour cent, pas d'un facteur cinq." },
      ],
      visuelCorrection: correctionEtapes(
        ["majorant : I2n / ucc = 225,3 / 0,04 = 5,63 kA  <  30,2 kA annoncés", "zF note = 0,0466 ≈ 0,0067 (amont) + 0,040 (ucc brut)", "correct : zT2 = 0,04 × 1 / 0,16 = 0,25 pu", "Icc = 1408 / 0,2566 = 5,49 kA"],
        "Diagnostic de la note de calcul."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "pu-k7-concept",
      titre: "Pourquoi le transformateur disparaît",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi, en valeurs réduites, un transformateur idéal n'apparaît plus dans le schéma équivalent, et à quelle condition sur le choix des bases.</p>",
      motsCles: [["rapport", "ratio"], ["base"], ["carre", "impedance"], ["meme", "identique", "egal", "inchange"]],
      minimum: 3,
      exemple: "Trois phrases : ce que fait le transformateur aux ohms, ce que font les bases, la condition.",
      etapes: [
        { texte: "Le transformateur multiplie les tensions par son rapport, divise les courants par ce rapport, donc multiplie les impédances par son carré." },
        { texte: "Si les tensions de base des deux zones sont dans le même rapport que les tensions assignées, les grandeurs de base subissent exactement les mêmes multiplications." },
        { texte: "Les quotients sont donc identiques des deux côtés : en valeurs réduites, le transformateur idéal est un rapport $1:1$, un simple fil.", note: "Avec une prise de réglage, le rapport réel s'écarte de celui des bases : un rapport $t:1$ réapparaît." },
      ],
      visuelCorrection: correctionEtapes(
        ["côté 2 → côté 1 : Z × (U1n/U2n)²  et  Zb × (Ub1/Ub2)²", "si Ub1/Ub2 = U1n/U2n : z identique des deux côtés", "transformateur idéal = fil ; reste zcc = ucc sur base propre"],
        "Condition de cohérence des bases."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

const VISUELS_QUIZ = [
  etapes(["Zb = Vb / Ib = (Ub/√3) / (Sb/(√3 Ub))", "= Ub² / Sb", "20 kV, 1 MVA : 400 Ω"], "Impédance de base."),
  etapes(["Z ramenée : × (U1n/U2n)²", "Zb : × (Ub1/Ub2)², même rapport", "z identique des deux côtés"], "Transformateur en per unit."),
  etapes(["z = ucc × Sb / Sn", "= 0,04 × 100 / 0,16", "= 25 pu"], "Changement de base vers 100 MVA."),
  etapes(["I = P / (√3 U cos φ)", "PJ = 3 R I² = R P² / (U² cos² φ)", "U × 10  →  pertes / 100"], "Pertes de transport."),
  etapes(["Scc = Sb / |z|", "= 1 / 0,00668", "= 149,6 MVA"], "Puissance de court-circuit."),
  etapes(["Ib = Sb / (√3 Ub)", "63 kV : 9,16 A ; 20 kV : 28,87 A", "410 V : 1408 A, le plus grand"], "Courant de base par zone."),
  etapes(["Δv ≈ r p + x q", "HTB : x ≫ r", "la tension dépend surtout de q"], "Chute de tension en HTB."),
  etapes(["Sb × 100 : toutes les z × 100", "Ib × 100 aussi", "Icc = Ib / |z| inchangé"], "Indépendance vis-à-vis de la base."),
  etapes(["Icc = icc × Ib (zone BT)", "= 3,897 × 1408,2 A", "= 5487 A"], "Retour aux ampères."),
  etapes(["zQ = Sb / Scc", "= 1 / 2500", "= 0,0004 pu"], "Réseau amont en per unit."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Avec $S_b$ triphasée et $U_b$ tension composée, l'impédance de base par phase vaut :</p>",
        options: ["$U_b^2/S_b$", "$U_b^2/(3S_b)$", "$\\sqrt3\\,U_b^2/S_b$", "$U_b/(\\sqrt3\\,S_b)$"],
        bonnes: [0],
        explication: "$Z_b = V_b/I_b$ avec $V_b = U_b/\\sqrt3$ et $I_b = S_b/(\\sqrt3\\,U_b)$, d'où $U_b^2/S_b$.",
        resume: "Impédance de base",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Si les tensions de base suivent le rapport assigné d'un transformateur, l'impédance réduite d'un élément est la même vue de part et d'autre de ce transformateur.</p>",
        reponse: true,
        explication: "L'impédance ramenée et l'impédance de base sont multipliées par le même carré du rapport : leur quotient ne change pas.",
        resume: "Cohérence des bases",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>$T_2$ : $160\\ \\mathrm{kVA}$, $u_{cc} = 4\\ \\%$. Module de son impédance réduite sur une base de $100\\ \\mathrm{MVA}$, même tension ?</p>",
        valeur: 25,
        unite: "pu",
        tolerance: 0.01,
        explication: "$0{,}04 \\times 100/0{,}16 = 25$ pu : une grande base donne de grandes valeurs réduites aux petits appareils.",
        resume: "Changement de base",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Pourquoi transporte-t-on l'énergie sous très haute tension ?</p>",
        motsCles: [["perte", "joule", "echauffement"], ["courant", "intensite"], ["carre", "100", "inverse"]],
        minimum: 2,
        explication: "À puissance donnée, le courant varie comme $1/U$ et les pertes Joule comme $1/U^2$ : dix fois plus de tension, cent fois moins de pertes.",
        resume: "Haute tension et pertes",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>L'impédance réduite cumulée jusqu'au point de livraison vaut $0{,}00668$ pu sur $1\\ \\mathrm{MVA}$. Puissance de court-circuit en ce point, en MVA ?</p>",
        valeur: 1 / 0.00668,
        unite: "MVA",
        tolerance: 0.01,
        explication: "$S_{cc} = S_b/|\\underline{z}| = 1/0{,}00668 = 149{,}7\\ \\mathrm{MVA}$.",
        resume: "Puissance de court-circuit",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur ce réseau à trois zones, avec $S_b = 1\\ \\mathrm{MVA}$ commune, dans quelle zone le courant de base est-il le plus grand ?</p>",
        consigne: "Cliquez sur la zone concernée.",
        viewBox: "0 0 520 180",
        dessin: DESSIN_ZONES,
        zones: [
          { x: 20, y: 60, largeur: 140, hauteur: 110, etiquette: "63 kV" },
          { x: 190, y: 60, largeur: 150, hauteur: 110, etiquette: "20 kV" },
          { x: 370, y: 60, largeur: 140, hauteur: 110, etiquette: "410 V", juste: true },
        ],
        explication: "$I_b = S_b/(\\sqrt3\\,U_b)$ est inversement proportionnel à la tension : $1408\\ \\mathrm{A}$ à $410\\ \\mathrm{V}$.",
        resume: "Courant de base par zone",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Sur un réseau HTB, où $x \\gg r$, la chute de tension le long d'une ligne dépend surtout :</p>",
        options: ["de la puissance active transportée", "de la puissance réactive transportée", "de la fréquence", "de la longueur seule"],
        bonnes: [1],
        explication: "$\\Delta v \\approx rp + xq$ : avec $r$ faible, le terme $xq$ domine. La puissance active agit surtout sur l'angle.",
        resume: "Chute en HTB",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Passer de $S_b = 1\\ \\mathrm{MVA}$ à $S_b = 100\\ \\mathrm{MVA}$ divise par cent le courant de court-circuit calculé en ampères.</p>",
        reponse: false,
        explication: "Les impédances réduites sont multipliées par cent, mais le courant de base aussi : le résultat physique ne dépend pas de la base.",
        resume: "Indépendance de la base",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>Au tableau général, $i_{cc} = 3{,}897$ pu sur $1\\ \\mathrm{MVA}$, base de tension $410\\ \\mathrm{V}$. Courant de court-circuit en ampères ?</p>",
        valeur: 3.897 * IB_BT,
        unite: "A",
        tolerance: 0.01,
        explication: "$I_b = 10^6/(\\sqrt3 \\times 410) = 1408{,}2\\ \\mathrm{A}$, donc $3{,}897 \\times 1408{,}2 = 5488\\ \\mathrm{A}$.",
        resume: "Retour aux ampères",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Un réseau de $2500\\ \\mathrm{MVA}$ de puissance de court-circuit, sur une base de $1\\ \\mathrm{MVA}$ à sa tension nominale, a pour impédance réduite :</p>",
        options: ["$2500$ pu", "$0{,}04$ pu", "$0{,}0004$ pu", "$0{,}4$ pu"],
        bonnes: [2],
        explication: "$z_Q = S_b/S_{cc} = 1/2500 = 0{,}0004$ pu ; sur $100\\ \\mathrm{MVA}$, ce serait $0{,}04$ pu.",
        resume: "Réseau amont",
      },
    ],
    { titre: "Dix questions sur les réseaux et le per unit" }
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
      { categorie: "Définition", question: "Qu'est-ce qu'une valeur réduite ?", reponse: "Le quotient d'une grandeur par une grandeur de base de même unité ; elle est sans dimension et notée pu." },
      { categorie: "Bases", question: "Quelles bases choisit-on, et lesquelles en déduit-on ?", reponse: "On choisit $S_b$, commune, et $U_b$ par zone ; on en déduit $I_b = S_b/(\\sqrt3\\,U_b)$ et $Z_b = U_b^2/S_b$." },
      { categorie: "Condition", question: "À quelle condition un transformateur idéal disparaît-il ?", reponse: "Quand les tensions de base des deux zones sont dans le rapport de ses tensions assignées." },
      { categorie: "Formule", question: "Comment change-t-on de base ?", reponse: "$\\underline{z}_{nouv} = \\underline{z}_{anc}(S_{b,nouv}/S_{b,anc})(U_{b,anc}/U_{b,nouv})^2$.", rappel: "Alternateur $12\\ \\%$, $100\\ \\mathrm{kVA}$, $400\\ \\mathrm{V}$ : $1{,}142$ pu sur $1\\ \\mathrm{MVA}$ et $410\\ \\mathrm{V}$." },
      { categorie: "Transformateur", question: "Que vaut l'impédance réduite d'un transformateur sur sa base propre ?", reponse: "Sa tension de court-circuit $u_{cc}$ ; la résistance réduite vaut $P_{cc}/S_n$." },
      { categorie: "Réseau amont", question: "Comment représenter un réseau de puissance de court-circuit $S_{cc}$ ?", reponse: "Par une source de $1$ pu derrière $z_Q = S_b/S_{cc}$, avec un rapport $R/X$ s'il est connu." },
      { categorie: "Court-circuit", question: "Comment obtient-on le courant de court-circuit en ampères ?", reponse: "$i_{cc} = e/|\\underline{z}_F|$, puis multiplication par le courant de base de la zone du défaut." },
      { categorie: "Convention", question: "La puissance de court-circuit est-elle une puissance fournie ?", reponse: "Non : c'est le produit conventionnel $\\sqrt3\\,U_n I_{cc}$, mesure de la raideur du réseau ; la tension au défaut est nulle." },
      { categorie: "Tension", question: "Que vaut la chute de tension en valeurs réduites ?", reponse: "$\\Delta v \\approx rp + xq$ ; une charge capacitive peut élever la tension." },
      { categorie: "Site", question: "Quel élément fixe le courant au tableau du site ?", reponse: "$T_2$, $0{,}25$ pu sur $0{,}2566$ : $97\\ \\%$ ; le réseau amont ne change le courant que de quelques pour cent." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["Zb = Ub² / Sb = 410² / 1 000 000", "= 0,1681 Ω", "= 168,1 mΩ"], "Impédance de base de la zone BT."),
  etapes(["S = 3 V I*  et  Sb = 3 Vb Ib", "s = S / Sb = v i*", "ni √3 ni facteur 3"], "Puissance en valeurs réduites."),
  etapes(["zT2 = 0,25 pu ; amont 0,0067 pu (149,6 MVA)", "250 MVA : amont 0,0040 pu", "écart au tableau : 1,1 %"], "Effet du réseau amont."),
  etapes(["taux = kr × S / Sn", "= 1,2 × 87,0 / 160", "= 65,25 %"], "Taux de charge de T2."),
  etapes(["bilan → source → Icc → pouvoirs de coupure", "→ réglages → sélectivité → départs", "→ fonctionnement dégradé → documentation"], "Ordre d'une extension."),
  etapes(["ΔU = √3 I L (ρ cos φ / S + λ sin φ)", "= √3 × 33,6 × 55 × (0,0225 × 0,86 / 10 + 0,00008 × 0,510)", "= 6,32 V, soit 1,58 %"], "Chute de tension du départ du compresseur."),
  etapes(["énergie : P t = ½ C (V1² - V2²)", "C = 2 × 150 × 0,02 / (320² - 250²)", "= 6 / 39 900 = 150 µF"], "Condensateur de maintien."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Impédance de base de la zone BT, $U_b = 410\\ \\mathrm{V}$, $S_b = 1\\ \\mathrm{MVA}$, en milliohms ?</p>",
        valeur: 168.1,
        unite: "mΩ",
        tolerance: 0.01,
        explication: "$Z_b = 410^2/10^6 = 0{,}1681\\ \\Omega = 168{,}1\\ \\mathrm{m\\Omega}$.",
        resume: "Impédance de base BT",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. En valeurs réduites, la puissance apparente complexe d'un système triphasé équilibré s'écrit $\\underline{s} = \\underline{v}\\,\\underline{i}^*$, sans facteur $\\sqrt3$.</p>",
        reponse: true,
        explication: "$\\underline{S} = 3\\underline{V}\\,\\underline{I}^*$ et $S_b = 3V_bI_b$ : le facteur $3$ se simplifie.",
        resume: "Puissance réduite",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Passer de $250$ à $149{,}6\\ \\mathrm{MVA}$ au point de livraison ne réduit le courant au tableau que de $1{,}1\\ \\%$. Pourquoi ?</p>",
        options: [
          "Parce que $T_2$ représente l'essentiel de l'impédance vue du tableau",
          "Parce que la puissance de court-circuit n'intervient pas en basse tension",
          "Parce que le per unit compense automatiquement l'écart",
          "Parce que le départ HTA est capacitif",
        ],
        bonnes: [0],
        explication: "$0{,}25$ pu pour $T_2$ contre $0{,}004$ à $0{,}007$ pu pour l'amont : le maillon le plus impédant commande.",
        resume: "Maillon dominant",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Bilan de $87{,}0\\ \\mathrm{kVA}$, réserve de $20\\ \\%$ : taux de charge de $T_2$, $160\\ \\mathrm{kVA}$, en pour cent ?</p>",
        valeur: (1.2 * 87 * 100) / 160,
        unite: "%",
        tolerance: 0.01,
        explication: "$1{,}2 \\times 87{,}0/160 = 65{,}25\\ \\%$.",
        resume: "Taux de charge",
      },
      {
        type: "qcm",
        enonce: repere(4) + "<p>Cours précédent. Après l'ajout d'un départ, quelle grandeur faut-il recalculer en premier ?</p>",
        options: ["Le bilan de puissance", "La sélectivité de l'arrivée", "La longueur maximale protégée du nouveau départ", "Le pouvoir de coupure des départs existants"],
        bonnes: [0],
        explication: "Le bilan fixe la source, qui fixe les courants de court-circuit, dont dépendent pouvoirs de coupure, réglages et sélectivité.",
        resume: "Ordre d'une extension",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours Dimensionnement des câbles. Départ triphasé $400\\ \\mathrm{V}$, $I = 33{,}6\\ \\mathrm{A}$, $\\cos\\varphi = 0{,}86$, câble de $10\\ \\mathrm{mm^2}$ sur $55\\ \\mathrm{m}$, $\\rho = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, $\\lambda = 0{,}08\\ \\mathrm{m\\Omega/m}$. Chute de tension en pour cent ?</p>",
        valeur: (Math.sqrt(3) * 33.6 * 55 * ((0.0225 * 0.86) / 10 + 0.00008 * Math.sqrt(1 - 0.86 * 0.86)) / 400) * 100,
        unite: "%",
        tolerance: 0.02,
        explication: "$\\Delta U = \\sqrt3 \\times 33{,}6 \\times 55 \\times (0{,}001935 + 0{,}0000408) = 6{,}32\\ \\mathrm{V}$, soit $1{,}58\\ \\%$ ; en valeurs réduites, c'est $rp + xq$.",
        resume: "Chute de tension d'un câble",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours Révision 7 et mini-projet alimentation. Un bus continu doit fournir $150\\ \\mathrm{W}$ pendant une microcoupure de $20\\ \\mathrm{ms}$, sa tension pouvant descendre de $320$ à $250\\ \\mathrm{V}$. Capacité minimale, en microfarads ?</p>",
        valeur: ((2 * 150 * 0.02) / (320 * 320 - 250 * 250)) * 1e6,
        unite: "µF",
        tolerance: 0.02,
        explication: "$P\\,t = \\tfrac12 C(V_1^2 - V_2^2)$, donc $C = 2 \\times 150 \\times 0{,}02/(320^2 - 250^2) = 6/39\\,900 = 150\\ \\mathrm{\\mu F}$.",
        resume: "Condensateur de maintien",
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
    titre: "Où en suis-je sur les réseaux et le per unit ?",
  });
  if (auto) ressources.push(auto);
}
