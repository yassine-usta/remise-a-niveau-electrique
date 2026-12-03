/* ==========================================================================
   cours/calcul-des-courants-de-court-circuit/cours.js
   Calcul des courants de court-circuit : somme complexe des impédances,
   crête asymétrique, courants maximal et minimal le long d'un départ,
   décroissance du courant d'un alternateur.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Données du site (impédances par phase en ohms, ramenées à 410 V)
   -------------------------------------------------------------------------- */

const U20 = 410;
const E_MAX = U20 / Math.sqrt(3);
const E_MIN = 0.95 * 230;
const E_G = 230;
const RHO_F = 0.0172;
const RHO_C = 0.0225;
const LAMBDA = 0.08e-3;
const T1 = { r: 29.26e-3, x: 61.49e-3 };
const T2 = { r: 15.431e-3, x: 39.089e-3 };
const XDPP = 0.192;
const XD = 3.2;
const IN_G = 100e3 / (Math.sqrt(3) * 400);
const OMEGA = 2 * Math.PI * 50;
const SECTIONS = [6, 10, 16, 25, 35];

function reseau(scc) {
  const z = (U20 * U20) / scc;
  return { r: 0.0995 * z, x: 0.995 * z };
}

function mod(r, x) {
  return Math.sqrt(r * r + x * x);
}

function parallele(a, b) {
  /* (a b) / (a + b) en complexes */
  const nr = a.r * b.r - a.x * b.x;
  const ni = a.r * b.x + a.x * b.r;
  const dr = a.r + b.r;
  const di = a.x + b.x;
  const d2 = dr * dr + di * di;
  return { r: (nr * dr + ni * di) / d2, x: (ni * dr - nr * di) / d2 };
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

function texte(x, y, contenu, options = "") {
  return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '"' + options + ">" + contenu + "</text>";
}

const TRAITS = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const ECRITS = '<g fill="currentColor" stroke="none" font-family="ui-monospace, monospace" font-size="12">';

function courant(api, i) {
  if (i >= 1000) return nb(api, i / 1000, 2) + " kA";
  return nb(api, i, 0) + " A";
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

/** Plan des impédances pour une correction : vecteurs tête à queue. */
let compteurPlan = 0;

function dessinPlan(elements, echelle, origine, titre) {
  compteurPlan += 1;
  const idFleche = "cc-fl-" + compteurPlan;
  let d = '<defs><marker id="' + idFleche + '" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="currentColor"/></marker></defs>';
  d += TRAITS + ' stroke-width="1.2" opacity="0.6"><path d="M' + origine.x + " " + origine.y + "H" + (origine.x + 600) + "M" + origine.x + " " + origine.y + "V20" + '"/></g>';
  let x = origine.x;
  let y = origine.y;
  let sr = 0;
  let sx = 0;
  d += TRAITS + ' stroke-width="2.4">';
  const etiquettes = [];
  for (const el of elements) {
    const x2 = x + el.r * echelle;
    const y2 = y - el.x * echelle;
    d += '<path d="M' + x.toFixed(1) + " " + y.toFixed(1) + "L" + x2.toFixed(1) + " " + y2.toFixed(1) + '" marker-end="url(#' + idFleche + ')"/>';
    etiquettes.push(texte((x + x2) / 2 + 6, (y + y2) / 2 - 6, el.nom));
    x = x2;
    y = y2;
    sr += el.r;
    sx += el.x;
  }
  d += '<path d="M' + origine.x + " " + origine.y + "L" + x.toFixed(1) + " " + y.toFixed(1) + '" stroke-dasharray="7 5" stroke-width="1.8"/>';
  d += "</g>" + ECRITS + etiquettes.join("") + texte(origine.x + 560, origine.y + 18, "R") + texte(origine.x - 18, 30, "X");
  d += texte((origine.x + x) / 2 - 40, (origine.y + y) / 2 + 22, "somme, " + titre) + "</g>";
  return { dessin: d, r: sr, x: sx };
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
  construirePlan(racine, api);
  construireAsymetrie(racine, api);
  construireDepart(racine, api);
  construireGroupe(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(racine.querySelectorAll(".formule-cle, .encadre, #e-minmax-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"), {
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
    ["#d-profil-figure svg", 2.4],
    ["#e-types-figure svg", 2.2],
    ["#f-schema-principal svg", 2.8],
    ["#f-fenetres svg", 2.2],
    ["#i-decision-figure svg", 2.0],
  ];
  for (const [selecteur, d] of schemas) {
    const svg = racine.querySelector(selecteur);
    if (svg) ressources.push(api.dessiner(svg, { duree: d }));
  }
}

/* --------------------------------------------------------------------------
   C. Mini-test
   -------------------------------------------------------------------------- */

function construireMinitest(racine, api) {
  if (!racine.querySelector("#c-minitest")) return;
  const cible = "#c-minitest";

  const somme = dessinPlan(
    [
      { nom: "Z1", r: 20, x: 40 },
      { nom: "Z2", r: 60, x: 5 },
    ],
    5,
    { x: 60, y: 260 },
    "80 + j45"
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c1-somme",
      titre: "Module d'une somme d'impédances",
      niveau: "fondamental",
      enonce:
        "<p>Deux impédances en série valent $\\underline{Z}_1 = 20 + j40\\ \\mathrm{m\\Omega}$ et $\\underline{Z}_2 = 60 + j5\\ \\mathrm{m\\Omega}$. Quel est le module de leur somme, en $\\mathrm{m\\Omega}$ ?</p>",
      valeur: Math.sqrt(80 * 80 + 45 * 45),
      unite: "mΩ",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Module de la somme",
      etapes: [
        { texte: "Somme des parties réelles : $20 + 60 = 80\\ \\mathrm{m\\Omega}$ ; des parties imaginaires : $40 + 5 = 45\\ \\mathrm{m\\Omega}$." },
        { texte: "Module : $\\sqrt{80^2 + 45^2} = \\sqrt{6400 + 2025} = \\sqrt{8425} = 91{,}8\\ \\mathrm{m\\Omega}$." },
        { texte: "La somme des modules, $44{,}7 + 60{,}2 = 104{,}9\\ \\mathrm{m\\Omega}$, serait fausse de $14\\ \\%$.", note: "Les deux vecteurs n'ont pas la même direction : le module de la somme est plus petit que la somme des modules." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        schemaCorrection(moteurApi, conteneur, "0 0 520 290", somme.dessin, "Somme tête à queue dans le plan des impédances, échelle commune sur les deux axes.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-transfert",
      titre: "Impédance ramenée au secondaire",
      niveau: "fondamental",
      enonce:
        "<p>La réactance de fuite d'un transformateur, mesurée côté haute tension, vaut $146{,}3\\ \\Omega$. Le rapport de transformation est $m = U_{20}/U_1 = 0{,}0205$. Que vaut cette réactance vue du côté basse tension, en $\\mathrm{m\\Omega}$ ?</p>",
      valeur: 146.3 * 0.0205 * 0.0205 * 1000,
      unite: "mΩ",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Réactance côté basse tension",
      etapes: [
        { texte: "Une impédance se transfère par le carré du rapport : $X_2 = m^2 X_1$." },
        { texte: "$m^2 = 0{,}0205^2 = 4{,}2025 \\times 10^{-4}$." },
        { texte: "$X_2 = 146{,}3 \\times 4{,}2025 \\times 10^{-4} = 0{,}061\\,48\\ \\Omega = 61{,}5\\ \\mathrm{m\\Omega}$.", note: "C'est le $X_T$ du transformateur du poste : le calcul de court-circuit côté basse tension l'utilise directement." },
      ],
      visuelCorrection: correctionEtapes(["X1 = 146,3 ohms côté 20 kV", "m = 410 / 20 000 = 0,0205 ; m² = 4,2025 × 10⁻⁴", "X2 = m² X1 = 0,06148 ohm = 61,5 mohms côté 410 V"], "Transfert d'une impédance par le carré du rapport."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-tau",
      titre: "Constante de temps d'un réseau inductif",
      niveau: "fondamental",
      enonce:
        "<p>Un réseau de court-circuit a un rapport $X/R = 2$ à $50\\ \\mathrm{Hz}$. Quelle est sa constante de temps $\\tau = L/R$, en millisecondes ?</p>",
      valeur: (2 / OMEGA) * 1000,
      unite: "ms",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Constante de temps",
      etapes: [
        { texte: "$X = L\\omega$, donc $L/R = (X/R)/\\omega$." },
        { texte: "$\\omega = 2\\pi \\times 50 = 314{,}16\\ \\mathrm{rad/s}$." },
        { texte: "$\\tau = 2/314{,}16 = 6{,}37 \\times 10^{-3}\\ \\mathrm{s} = 6{,}37\\ \\mathrm{ms}$.", note: "Le terme libre d'un court-circuit s'éteint donc en quelques périodes." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Décroissance du terme libre",
          xTitre: "temps",
          xUnite: "ms",
          yTitre: "fraction",
          xMin: 0,
          xMax: 40,
          yMin: 0,
          yMax: 1.05,
          series: [{ id: "e", nom: "exp(-t / tau), tau = 6,37 ms", couleur: "serie-1", fonction: (t) => Math.exp(-t / 6.366) }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([6, 4]);
            c.beginPath();
            const px = rr.versX(6.366);
            c.moveTo(px, rr.boite.y + rr.boite.h);
            c.lineTo(px, rr.versY(0.368));
            c.lineTo(rr.boite.x, rr.versY(0.368));
            c.stroke();
            c.restore();
          },
        });
      },
    })
  );
}

/* --------------------------------------------------------------------------
   E. Somme complexe dans le plan des impédances (animation pilotée)
   -------------------------------------------------------------------------- */

function construirePlan(racine, api) {
  const conteneur = racine.querySelector("#e-plan-vivant");
  if (!conteneur) return;
  const etat = { l: 55, p: 3 };
  const zq = reseau(250e6);
  const O = { x: 70, y: 250 };
  const K = 2.0; /* pixels par milliohm, identique sur les deux axes */

  const svg = svgEl("svg", {
    viewBox: "0 0 760 330",
    role: "img",
    "aria-label": "Plan des impédances : vecteurs du réseau amont, du transformateur et du câble ajoutés tête à queue, somme complexe et comparaison avec la somme des modules",
  });
  const decor = svgEl("g");
  let grille = TRAITS + ' stroke-width="1.2">';
  grille += '<path d="M' + O.x + " " + O.y + "H" + (O.x + 640) + "M" + O.x + " " + O.y + "V" + (O.y - 230) + '"/>';
  for (let v = 50; v <= 300; v += 50) grille += '<path d="M' + (O.x + v * K) + " " + O.y + "v6" + '"/>';
  for (let v = 50; v <= 100; v += 50) grille += '<path d="M' + O.x + " " + (O.y - v * K) + "h-6" + '"/>';
  grille += '<path d="M' + O.x + " 290H" + (O.x + 640) + '" opacity="0.4"/></g>';
  grille += ECRITS.replace('font-size="12"', 'font-size="11"');
  for (let v = 50; v <= 300; v += 50) grille += texte(O.x + v * K - 10, O.y + 20, String(v));
  for (let v = 50; v <= 100; v += 50) grille += texte(O.x - 34, O.y - v * K + 4, String(v));
  grille += texte(O.x + 560, O.y - 8, "R, mΩ") + texte(O.x + 8, O.y - 214, "X, mΩ") + "</g>";
  grille +=
    '<defs><marker id="e-pl-fl" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="currentColor"/></marker></defs>';
  decor.innerHTML = grille;
  const vecteurs = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "2.6", "stroke-linecap": "round" });
  const vq = svgEl("path", { "marker-end": "url(#e-pl-fl)" });
  const vt = svgEl("path", { "marker-end": "url(#e-pl-fl)" });
  const vc = svgEl("path", { "marker-end": "url(#e-pl-fl)" });
  const somme = svgEl("path", { "stroke-dasharray": "8 5", "stroke-width": "2" });
  const barreJuste = svgEl("path", { "stroke-width": "6" });
  const barreFaux = svgEl("path", { "stroke-width": "6", "stroke-dasharray": "2 5" });
  vecteurs.append(vq, vt, vc, somme, barreJuste, barreFaux);
  const ecrits = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, vecteurs, ecrits);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const valeurs = api.sim.valeurs("#e-plan-valeurs", [
    { id: "sr", libelle: "Somme des résistances", format: (v) => v },
    { id: "sx", libelle: "Somme des réactances", format: (v) => v },
    { id: "zj", libelle: "Module de la somme complexe", format: (v) => v },
    { id: "zf", libelle: "Somme des modules, fausse", format: (v) => v },
    { id: "ij", libelle: "Courant triphasé juste", format: (v) => v },
    { id: "if", libelle: "Courant avec la somme des modules", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const zc = { r: (RHO_F * etat.l) / 10, x: LAMBDA * etat.l };
    const elements = [
      { nom: "ZQ", z: zq, chemin: vq },
      { nom: "ZT", z: T1, chemin: vt },
      { nom: "Zc", z: zc, chemin: vc },
    ];
    let x = O.x;
    let y = O.y;
    let sr = 0;
    let sx = 0;
    let txt = "";
    elements.forEach((el, k) => {
      const f = Math.max(0, Math.min(1, etat.p - k));
      const x2 = x + el.z.r * 1000 * K * f;
      const y2 = y - el.z.x * 1000 * K * f;
      el.chemin.setAttribute("d", f > 0.001 ? "M" + x.toFixed(1) + " " + y.toFixed(1) + "L" + x2.toFixed(1) + " " + y2.toFixed(1) : "");
      if (f > 0.5) txt += texte((x + x2) / 2 + 8, (y + y2) / 2 - 8, el.nom);
      x = x2;
      y = y2;
      sr += el.z.r * f;
      sx += el.z.x * f;
    });
    somme.setAttribute("d", etat.p >= 2.999 ? "M" + O.x + " " + O.y + "L" + x.toFixed(1) + " " + y.toFixed(1) : "");
    const zj = mod(sr, sx);
    let zf = 0;
    elements.forEach((el, k) => {
      zf += mod(el.z.r, el.z.x) * Math.max(0, Math.min(1, etat.p - k));
    });
    const echelleBarre = 1.0;
    barreJuste.setAttribute("d", zj > 0 ? "M" + O.x + " 300H" + (O.x + zj * 1000 * echelleBarre).toFixed(1) : "");
    barreFaux.setAttribute("d", zf > 0 ? "M" + O.x + " 316H" + (O.x + zf * 1000 * echelleBarre).toFixed(1) : "");
    if (etat.p >= 2.999) txt += texte(O.x + 200, O.y - 30 - (sx * 1000 * K) / 2, "somme complexe, tirets");
    txt += texte(O.x + zj * 1000 * echelleBarre + 10, 304, "module de la somme, trait plein");
    txt += texte(O.x + zf * 1000 * echelleBarre + 10, 320, "somme des modules, pointillés");
    ecrits.innerHTML = txt;
    if (valeurs) {
      valeurs.maj({
        sr: nb(api, sr * 1000, 2) + " mΩ",
        sx: nb(api, sx * 1000, 2) + " mΩ",
        zj: nb(api, zj * 1000, 2) + " mΩ",
        zf: nb(api, zf * 1000, 2) + " mΩ",
        ij: zj > 0 ? courant(api, E_MAX / zj) : "sans objet",
        if: zf > 0 ? courant(api, E_MAX / zf) + " (écart " + nb(api, (1 - zj / zf) * 100, 1) + " %)" : "sans objet",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-plan-curseurs",
    [{ id: "l", libelle: "Longueur du câble, 10 mm², cuivre à 20 °C", min: 0, max: 150, pas: 1, valeur: etat.l, format: (v) => Math.round(v) + " m" }],
    (v) => {
      etat.l = v.l;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-plan-lecteur", {
    de: 0,
    a: 3,
    duree: 6,
    boucle: false,
    auto: false,
    libelle: "Ajout successif des impédances",
    rappel: (valeur) => {
      etat.p = valeur;
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.suivre(3);
  }
  etat.p = 3;
  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.2 }));
}

/* --------------------------------------------------------------------------
   E. Courant asymétrique et crête
   -------------------------------------------------------------------------- */

function courantAsym(tms, ikA, alphaDeg, rx) {
  const t = tms / 1000;
  const phi = Math.atan2(1, rx);
  const tau = 1 / (OMEGA * rx);
  const a = (alphaDeg * Math.PI) / 180;
  const ip = Math.SQRT2 * ikA;
  return {
    total: ip * (Math.sin(OMEGA * t + a - phi) - Math.sin(a - phi) * Math.exp(-t / tau)),
    alternatif: ip * Math.sin(OMEGA * t + a - phi),
    continu: -ip * Math.sin(a - phi) * Math.exp(-t / tau),
  };
}

function creteMax(ikA, alphaDeg, rx, tmaxMs = 80) {
  let m = 0;
  let tm = 0;
  for (let i = 1; i <= 1600; i += 1) {
    const t = (i * tmaxMs) / 1600;
    const v = Math.abs(courantAsym(t, ikA, alphaDeg, rx).total);
    if (v > m) {
      m = v;
      tm = t;
    }
  }
  return { valeur: m, instant: tm };
}

function construireAsymetrie(racine, api) {
  if (!racine.querySelector("#e-asym-trace")) return;
  const etat = { alpha: 0, rx: 0.472, ik: 3.444, t: 80 };

  const traceur = api.sim.traceur("#e-asym-trace", {
    titre: "Courant de court-circuit après l'instant du défaut",
    genre: "Simulation",
    xTitre: "temps",
    xUnite: "ms",
    yTitre: "courant",
    yUnite: "kA",
    xMin: 0,
    xMax: 80,
    yMin: -10,
    yMax: 10,
    echantillons: 480,
    series: [
      { id: "total", nom: "courant total i(t)", couleur: "serie-1", epaisseur: 2.6, fonction: (t) => (t <= etat.t ? courantAsym(t, etat.ik, etat.alpha, etat.rx).total : NaN) },
      { id: "alt", nom: "composante alternative", couleur: "serie-3", epaisseur: 1.4, fonction: (t) => courantAsym(t, etat.ik, etat.alpha, etat.rx).alternatif },
      { id: "cont", nom: "composante continue", couleur: "serie-5", epaisseur: 1.8, fonction: (t) => courantAsym(t, etat.ik, etat.alpha, etat.rx).continu },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const v = courantAsym(etat.t, etat.ik, etat.alpha, etat.rx).total;
      const x = rr.versX(etat.t);
      const y = rr.versY(v);
      c.save();
      c.fillStyle = couleurs.texte;
      c.beginPath();
      c.arc(x, y, 5, 0, Math.PI * 2);
      c.fill();
      c.setLineDash([3, 4]);
      c.strokeStyle = couleurs.texte;
      const yp = rr.versY(Math.SQRT2 * etat.ik);
      c.beginPath();
      c.moveTo(rr.boite.x, yp);
      c.lineTo(rr.boite.x + rr.boite.l, yp);
      c.stroke();
      c.setLineDash([]);
      c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
      c.fillText("crête du régime établi, pointillés", rr.boite.x + 8, yp - 6);
      c.restore();
    },
  });
  if (traceur) ressources.push(traceur);

  const valeurs = api.sim.valeurs("#e-asym-valeurs", [
    { id: "t", libelle: "Temps depuis le défaut", format: (v) => v },
    { id: "i", libelle: "Courant instantané", format: (v) => v },
    { id: "pk", libelle: "Plus forte crête sur 80 ms, à cet angle", format: (v) => v },
    { id: "kap", libelle: "Rapport crête sur crête établie, à cet angle", format: (v) => v },
    { id: "kf", libelle: "Kappa par la formule 1,02 + 0,98 exp(-3 R/X)", format: (v) => v },
    { id: "tau", libelle: "Constante de temps L/R", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(complet) {
    if (complet) {
      const lim = Math.SQRT2 * etat.ik * 2.05;
      if (traceur) traceur.definirPlage({ yMin: -lim, yMax: lim });
    } else if (traceur) traceur.rafraichir();
    if (!valeurs) return;
    const cm = creteMax(etat.ik, etat.alpha, etat.rx);
    const v = courantAsym(etat.t, etat.ik, etat.alpha, etat.rx).total;
    valeurs.maj({
      t: nb(api, etat.t, 1) + " ms",
      i: nb(api, v, 2) + " kA",
      pk: nb(api, cm.valeur, 2) + " kA à " + nb(api, cm.instant, 1) + " ms",
      kap: nb(api, cm.valeur / (Math.SQRT2 * etat.ik), 3),
      kf: nb(api, 1.02 + 0.98 * Math.exp(-3 * etat.rx), 3) + ", soit ip = " + nb(api, (1.02 + 0.98 * Math.exp(-3 * etat.rx)) * Math.SQRT2 * etat.ik, 2) + " kA",
      tau: nb(api, (1 / (OMEGA * etat.rx)) * 1000, 2) + " ms",
    });
  }

  const curseurs = api.sim.curseurs(
    "#e-asym-curseurs",
    [
      { id: "alpha", libelle: "Angle de la tension à l'instant du défaut", min: 0, max: 180, pas: 1, valeur: etat.alpha, format: (v) => Math.round(v) + " °" },
      { id: "rx", libelle: "Rapport R/X du réseau de court-circuit", min: 0.05, max: 2, pas: 0.01, valeur: etat.rx, chiffres: 2 },
      { id: "ik", libelle: "Courant efficace Ik3", min: 0.5, max: 10, pas: 0.01, valeur: etat.ik, unite: "kA", chiffres: 2 },
    ],
    (v) => {
      etat.alpha = v.alpha;
      etat.rx = v.rx;
      etat.ik = v.ik;
      rendre(true);
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-asym-lecteur", {
    de: 0,
    a: 80,
    duree: 8,
    boucle: false,
    auto: false,
    libelle: "Temps écoulé depuis le défaut",
    rappel: (valeur) => {
      etat.t = valeur;
      rendre(false);
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.suivre(80);
  }
  etat.t = 80;
  rendre(true);
}

/* --------------------------------------------------------------------------
   E. Courants maximal et minimal le long d'un départ
   -------------------------------------------------------------------------- */

const SOURCES = ["réseau, T1 seul", "réseau, T1 et T2 en parallèle", "groupe électrogène"];

function modeleDepart(source, section) {
  const zq = reseau(250e6);
  const t = source === 1 ? parallele(T1, T2) : T1;
  const sMax = source === 2 ? { r: 0, x: XDPP } : { r: zq.r + t.r, x: zq.x + t.x };
  const sMin = source === 2 ? { r: 0, x: 0.32 } : { r: zq.r + T1.r, x: zq.x + T1.x };
  const eMax = source === 2 ? E_G : E_MAX;
  const eMin = source === 2 ? E_G : E_MIN;
  return {
    max: (l) => eMax / mod(sMax.r + (RHO_F * l) / section, sMax.x + LAMBDA * l),
    min: (l) => eMin / mod(sMin.r + (2 * RHO_C * l) / section, sMin.x + 2 * LAMBDA * l),
  };
}

function longueurMax(fn, seuil, lMax = 400) {
  if (fn(0) < seuil) return 0;
  if (fn(lMax) >= seuil) return Infinity;
  let a = 0;
  let b = lMax;
  for (let i = 0; i < 50; i += 1) {
    const m = (a + b) / 2;
    if (fn(m) >= seuil) a = m;
    else b = m;
  }
  return a;
}

function construireDepart(racine, api) {
  const conteneur = racine.querySelector("#e-depart-vivant");
  if (!conteneur) return;
  const etat = { source: 0, s: 1, im: 520, l: 55 };
  const X0 = 120;
  const X1 = 640;
  const LMAX = 150;

  const svg = svgEl("svg", {
    viewBox: "0 0 760 150",
    role: "img",
    "aria-label": "Départ du compresseur : tableau général, câble de 0 à 150 mètres, moteur ; un point déplaçable place le défaut le long du câble",
  });
  const decor = svgEl("g");
  let d = TRAITS + ' stroke-width="1.8">';
  d += '<path d="M' + X0 + ' 30V120" stroke-width="6"/>';
  d += '<path d="M' + X0 + " 75H" + X1 + '"/>';
  d += '<circle cx="' + (X1 + 26) + '" cy="75" r="22"/>';
  d += '<path d="M' + X1 + ' 75h4"/>';
  for (let l = 0; l <= LMAX; l += 25) {
    const x = X0 + ((X1 - X0) * l) / LMAX;
    d += '<path d="M' + x.toFixed(1) + " 84v" + (l % 50 === 0 ? 10 : 6) + '"/>';
  }
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(X0 - 100, 24, "tableau, Q4") + texte(X1 + 18, 79, "M") + texte(X1 - 40, 124, "moteur");
  for (let l = 0; l <= LMAX; l += 50) d += texte(l === 0 ? X0 + 8 : X0 + ((X1 - X0) * l) / LMAX - 8, 110, l + " m");
  d += "</g>";
  decor.innerHTML = d;
  const ecrit = svgEl("text", { y: "50", "font-family": "ui-monospace, monospace", "font-size": "12", fill: "currentColor", "text-anchor": "middle" });
  const eclair = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "2.2", "stroke-linejoin": "round" });
  svg.append(decor, eclair, ecrit);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  let modele = modeleDepart(etat.source, SECTIONS[etat.s]);

  const traceur = api.sim.traceur("#e-depart-trace", {
    titre: "Courants de court-circuit en fonction de la distance au tableau",
    genre: "Simulation",
    xTitre: "distance",
    xUnite: "m",
    yTitre: "courant",
    yUnite: "kA",
    xMin: 0,
    xMax: LMAX,
    yMin: 0,
    yMax: 4,
    echantillons: 300,
    series: [
      { id: "max", nom: "triphasé maximal, câble froid", couleur: "serie-1", epaisseur: 2.6, fonction: (l) => modele.max(l) / 1000 },
      { id: "min", nom: "phase et PE minimal, câble chaud", couleur: "serie-5", epaisseur: 2.6, fonction: (l) => modele.min(l) / 1000 },
      { id: "haut", nom: "borne haute du magnétique", couleur: "serie-6", epaisseur: 1.6, fonction: () => (etat.im * 1.2) / 1000 },
      { id: "bas", nom: "borne basse du magnétique", couleur: "serie-4", epaisseur: 1.2, fonction: () => (etat.im * 0.8) / 1000 },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const x = rr.versX(etat.l);
      c.save();
      c.strokeStyle = couleurs.texte;
      c.setLineDash([7, 5]);
      c.beginPath();
      c.moveTo(x, rr.boite.y);
      c.lineTo(x, rr.boite.y + rr.boite.h);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = couleurs.texte;
      for (const v of [modele.max(etat.l), modele.min(etat.l)]) {
        c.beginPath();
        c.arc(x, rr.versY(v / 1000), 4.5, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    },
  });
  if (traceur) ressources.push(traceur);

  const valeurs = api.sim.valeurs("#e-depart-valeurs", [
    { id: "pos", libelle: "Position du défaut", format: (v) => v },
    { id: "max", libelle: "Courant triphasé maximal", format: (v) => v },
    { id: "min", libelle: "Courant de défaut minimal, phase et PE", format: (v) => v },
    { id: "lmax", libelle: "Longueur maximale protégée par le magnétique", format: (v) => v },
    { id: "verdict", libelle: "Verdict à cette position", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendrePosition() {
    const x = X0 + ((X1 - X0) * etat.l) / LMAX;
    ecrit.setAttribute("x", x.toFixed(1));
    ecrit.textContent = "défaut à " + nb(api, etat.l, 0) + " m";
    eclair.setAttribute("d", "M" + (x + 4).toFixed(1) + " 54l-8 10h10l-8 10");
    if (traceur) traceur.rafraichir();
    if (!valeurs) return;
    const imax = modele.max(etat.l);
    const imin = modele.min(etat.l);
    const haut = etat.im * 1.2;
    const bas = etat.im * 0.8;
    let verdict;
    if (imin >= haut) verdict = "protégé : le défaut minimal dépasse la borne haute";
    else if (imin >= bas) verdict = "non garanti : le défaut minimal tombe dans la bande";
    else verdict = "non protégé : le défaut minimal reste sous la borne basse";
    valeurs.maj({
      pos: nb(api, etat.l, 0) + " m du tableau",
      max: courant(api, imax),
      min: courant(api, imin) + ", soit " + nb(api, imin / haut, 2) + " fois la borne haute",
      verdict,
    });
  }

  function rendre() {
    modele = modeleDepart(etat.source, SECTIONS[etat.s]);
    const yMax = etat.source === 1 ? 10 : etat.source === 2 ? 1.6 : 4;
    if (traceur) traceur.definirPlage({ yMin: 0, yMax });
    if (valeurs) {
      const lm = longueurMax(modele.min, etat.im * 1.2);
      valeurs.maj({
        lmax:
          lm === 0
            ? "aucune : même au pied du tableau, le défaut minimal reste sous la borne haute"
            : lm === Infinity
              ? "plus de 400 m"
              : nb(api, lm, 1) + " m, en " + SECTIONS[etat.s] + " mm², sur " + SOURCES[etat.source],
      });
    }
    rendrePosition();
  }

  const poignee = api.sim.poignee(svg, {
    type: "segment",
    de: { x: X0, y: 75 },
    a: { x: X1, y: 75 },
    min: 0,
    max: LMAX,
    pas: 1,
    valeur: etat.l,
    unite: "m",
    libelle: "Position du défaut le long du câble",
    diffuserAuDepart: false,
    rappel(m) {
      etat.l = m.valeur;
      rendrePosition();
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-depart-curseurs",
    [
      { id: "source", libelle: "Source", min: 0, max: 2, pas: 1, valeur: etat.source, format: (v) => SOURCES[Math.round(v)] },
      { id: "s", libelle: "Section du câble, PE de même section", min: 0, max: SECTIONS.length - 1, pas: 1, valeur: etat.s, format: (v) => SECTIONS[Math.round(v)] + " mm²" },
      { id: "im", libelle: "Seuil magnétique Im, bande à plus ou moins 20 %", min: 100, max: 1500, pas: 10, valeur: etat.im, format: (v) => Math.round(v) + " A" },
    ],
    (v) => {
      etat.source = Math.round(v.source);
      etat.s = Math.round(v.s);
      etat.im = v.im;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.2 }));
}

/* --------------------------------------------------------------------------
   E. Décroissance du courant d'un alternateur
   -------------------------------------------------------------------------- */

const DEFAUTS_GROUPE = [
  { nom: "triphasé au tableau", r: 0, x: 0 },
  { nom: "phase et PE en bout du compresseur", r: (2 * RHO_C * 55) / 10, x: 2 * LAMBDA * 55 },
];

function modeleGroupe(etat) {
  const def = DEFAUTS_GROUPE[etat.defaut];
  const xdp = etat.xdp * 1.6;
  const i2 = E_G / mod(def.r, def.x + XDPP);
  const i1 = E_G / mod(def.r, def.x + xdp);
  const sansSoutien = E_G / mod(def.r, def.x + XD);
  const iInf = etat.excitation === 1 ? Math.min(3 * IN_G, i1) : sansSoutien;
  const td2 = 0.015;
  const td1 = etat.td;
  return {
    i2,
    i1,
    iInf,
    fn: (t) => (i2 - i1) * Math.exp(-t / td2) + (i1 - iInf) * Math.exp(-t / td1) + iInf,
  };
}

function construireGroupe(racine, api) {
  if (!racine.querySelector("#e-groupe-trace")) return;
  const etat = { defaut: 1, excitation: 0, xdp: 0.2, td: 0.1, t: 1 };
  const IM_HAUT = 624;
  const IM_BAS = 416;
  let modele = modeleGroupe(etat);

  const traceur = api.sim.traceur("#e-groupe-trace", {
    titre: "Courant de défaut fourni par le groupe électrogène",
    genre: "Simulation",
    xTitre: "temps",
    xUnite: "s",
    yTitre: "courant efficace",
    yUnite: "A",
    xMin: 0,
    xMax: 1,
    yMin: 0,
    yMax: 1300,
    echantillons: 500,
    series: [
      { id: "i", nom: "courant de défaut, valeur efficace", couleur: "serie-1", epaisseur: 2.6, fonction: (t) => (t <= etat.t ? modele.fn(t) : NaN) },
      { id: "h", nom: "borne haute du magnétique de Q4, 624 A", couleur: "serie-6", epaisseur: 1.6, fonction: () => IM_HAUT },
      { id: "b", nom: "borne basse du magnétique de Q4, 416 A", couleur: "serie-4", epaisseur: 1.2, fonction: () => IM_BAS },
    ],
    surDessin({ c, repere: rr, couleurs }) {
      const x = rr.versX(etat.t);
      c.save();
      c.fillStyle = couleurs.texte;
      c.beginPath();
      c.arc(x, rr.versY(modele.fn(etat.t)), 5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    },
  });
  if (traceur) ressources.push(traceur);

  const valeurs = api.sim.valeurs("#e-groupe-valeurs", [
    { id: "t", libelle: "Temps depuis le défaut", format: (v) => v },
    { id: "i", libelle: "Courant à cet instant", format: (v) => v },
    { id: "i2", libelle: "Subtransitoire I''", format: (v) => v },
    { id: "i1", libelle: "Transitoire I'", format: (v) => v },
    { id: "inf", libelle: "Courant entretenu", format: (v) => v },
    { id: "duree", libelle: "Durée au-dessus de la borne haute", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function dureeAuDessus() {
    if (modele.fn(0) < IM_HAUT) return 0;
    if (modele.iInf >= IM_HAUT) return Infinity;
    let a = 0;
    let b = 5;
    for (let i = 0; i < 50; i += 1) {
      const m = (a + b) / 2;
      if (modele.fn(m) >= IM_HAUT) a = m;
      else b = m;
    }
    return a;
  }

  function rendre(complet) {
    if (complet) {
      modele = modeleGroupe(etat);
      if (traceur) traceur.definirPlage({ yMin: 0, yMax: Math.max(800, modele.i2 * 1.1) });
    } else if (traceur) traceur.rafraichir();
    if (!valeurs) return;
    const d = dureeAuDessus();
    valeurs.maj({
      t: nb(api, etat.t * 1000, 0) + " ms",
      i: courant(api, modele.fn(etat.t)),
      i2: courant(api, modele.i2),
      i1: courant(api, modele.i1),
      inf: courant(api, modele.iInf) + (etat.excitation === 1 ? ", soutien à 3 In au plus" : ", excitation sans soutien"),
      duree:
        d === 0
          ? "jamais : magnétique non atteint"
          : d === Infinity
            ? "permanente : magnétique garanti"
            : nb(api, d * 1000, 1) + " ms" + (d < 0.01 ? ", moins d'une demi-période : non garanti" : ""),
    });
  }

  const curseurs = api.sim.curseurs(
    "#e-groupe-curseurs",
    [
      { id: "defaut", libelle: "Défaut", min: 0, max: 1, pas: 1, valeur: etat.defaut, format: (v) => DEFAUTS_GROUPE[Math.round(v)].nom },
      { id: "excitation", libelle: "Excitation", min: 0, max: 1, pas: 1, valeur: etat.excitation, format: (v) => (Math.round(v) === 1 ? "avec soutien, 3 In" : "sans soutien") },
      { id: "xdp", libelle: "Réactance transitoire x'd, valeur réduite", min: 0.13, max: 0.35, pas: 0.01, valeur: etat.xdp, chiffres: 2 },
      { id: "td", libelle: "Constante de temps transitoire T'd", min: 0.03, max: 0.3, pas: 0.01, valeur: etat.td, unite: "s", chiffres: 2 },
    ],
    (v) => {
      etat.defaut = Math.round(v.defaut);
      etat.excitation = Math.round(v.excitation);
      etat.xdp = v.xdp;
      etat.td = v.td;
      rendre(true);
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-groupe-lecteur", {
    de: 0,
    a: 1,
    duree: 8,
    boucle: false,
    auto: false,
    libelle: "Temps écoulé depuis le défaut",
    rappel: (valeur) => {
      etat.t = valeur;
      rendre(false);
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.suivre(1);
  }
  etat.t = 1;
  rendre(true);
}

/* --------------------------------------------------------------------------
   K. Exercices
   -------------------------------------------------------------------------- */

function dessinDiagnostic() {
  let d = TRAITS + ' stroke-width="1.8">';
  d += '<circle cx="70" cy="70" r="24"/><circle cx="70" cy="210" r="24"/>';
  d += '<path d="M94 70H160L180 60M180 70H200V140M94 210H160L180 200M180 210H200V140"/>';
  d += '<path d="M200 140H260" />';
  d += '<path d="M260 100V180" stroke-width="6"/>';
  d += '<path d="M260 140H320L346 124M346 140H360"/>';
  d += '<rect x="360" y="128" width="200" height="24" rx="3"/>';
  d += '<path d="M560 140H620"/><circle cx="644" cy="140" r="24"/>';
  d += '<path d="M596 140l-8 12h10l-8 12" stroke-width="2.2"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(62, 74, "T1") + texte(62, 214, "G");
  d += texte(20, 30, "transformateur") + texte(20, 260, "groupe 100 kVA");
  d += texte(140, 128, "inverseur");
  d += texte(230, 92, "tableau");
  d += texte(306, 116, "Q4, Im = 520 A");
  d += texte(380, 120, "câble 55 m, 4G10");
  d += texte(636, 144, "M") + texte(604, 186, "défaut");
  d += "</g>";
  return d;
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-in-ucc",
      titre: "Majorant aux bornes d'un transformateur",
      niveau: "fondamental",
      enonce:
        "<p>Le second transformateur envisagé a pour caractéristiques $160\\ \\mathrm{kVA}$, $410\\ \\mathrm{V}$ à vide, $u_{cc} = 4\\ \\%$. Sur réseau amont infini, quel courant de court-circuit triphasé débite-t-il à ses bornes, en ampères ?</p>",
      valeur: 160e3 / (Math.sqrt(3) * 410) / 0.04,
      unite: "A",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Courant triphasé",
      etapes: [
        { texte: "Courant assigné secondaire : $I_{2n} = S_n/(\\sqrt3\\,U_{20}) = 160\\,000/(1{,}732 \\times 410) = 225{,}3\\ \\mathrm{A}$." },
        { texte: "Réseau infini : seule l'impédance du transformateur limite le courant, $|\\underline{Z}_T| = u_{cc}\\,U_{20}^2/S_n$." },
        { texte: "$I_{k3} = E/|\\underline{Z}_T| = I_{2n}/u_{cc} = 225{,}3/0{,}04 = 5633\\ \\mathrm{A}$.", note: "C'est un majorant : le réseau amont réel le réduit d'un ou deux pour cent." },
      ],
      visuelCorrection: correctionEtapes(["I2n = 160 000 / (√3 × 410) = 225,3 A", "réseau infini : Z = ZT = ucc U20² / Sn", "Ik3 = I2n / ucc = 225,3 / 0,04 = 5633 A"], "Majorant du courant aux bornes du transformateur."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-biphase",
      titre: "Courant biphasé au tableau général",
      niveau: "fondamental",
      enonce:
        "<p>Le courant de court-circuit triphasé maximal au tableau général vaut $3444\\ \\mathrm{A}$. Que vaut le courant de court-circuit biphasé au même point, en ampères ?</p>",
      valeur: 3444 * Math.sqrt(3) / 2,
      unite: "A",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Courant biphasé",
      etapes: [
        { texte: "Maille formée par deux phases : tension composée $\\sqrt3\\,E$, impédance $2\\,\\underline{Z}_s$." },
        { texte: "$I_{k2} = \\sqrt3\\,E/(2|\\underline{Z}_s|) = (\\sqrt3/2)\\,I_{k3}$." },
        { texte: "$I_{k2} = 0{,}866 \\times 3444 = 2983\\ \\mathrm{A}$.", note: "Le biphasé est toujours le plus faible des deux : il sert de courant minimal sur un départ sans neutre." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const d =
          TRAITS + ' stroke-width="1.8"><circle cx="70" cy="60" r="18"/><circle cx="70" cy="140" r="18"/><path d="M88 60H300V140H88"/><rect x="150" y="48" width="70" height="24" rx="3"/><rect x="150" y="128" width="70" height="24" rx="3"/></g>' +
          ECRITS + texte(20, 64, "L1") + texte(20, 144, "L2") + texte(160, 40, "Zs") + texte(160, 120, "Zs") + texte(310, 104, "défaut") + texte(360, 60, "tension : √3 E = 410 V") + texte(360, 84, "impédance : 2 Zs") + texte(360, 108, "Ik2 = 410 / (2 × 0,06873)") + texte(360, 132, "= 2983 A = 0,866 Ik3") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 620 180", d, "Défaut biphasé : la tension composée appliquée à deux impédances de phase en série.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-variateur",
      titre: "Courant maximal à l'entrée du variateur de la pompe",
      niveau: "intermédiaire",
      enonce:
        "<p>La source vue du tableau général vaut $29{,}33 + j62{,}16\\ \\mathrm{m\\Omega}$ par phase, avec $E = 236{,}7\\ \\mathrm{V}$. Le variateur de la pompe est relié au tableau par $8\\ \\mathrm{m}$ de câble 4G16, $\\rho = 0{,}0172\\ \\Omega\\,\\mathrm{mm^2/m}$, $\\lambda = 0{,}08\\ \\mathrm{m\\Omega/m}$. Courant triphasé maximal à l'entrée du variateur, en ampères ?</p>",
      valeur: E_MAX / mod(29.3269e-3 + (0.0172 * 8) / 16, 62.159e-3 + 0.64e-3),
      unite: "A",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Courant triphasé",
      etapes: [
        { texte: "Câble, un conducteur : $R_c = 0{,}0172 \\times 8/16 = 8{,}6\\ \\mathrm{m\\Omega}$ ; $X_c = 0{,}08 \\times 8 = 0{,}64\\ \\mathrm{m\\Omega}$." },
        { texte: "Somme : $R = 29{,}33 + 8{,}6 = 37{,}93\\ \\mathrm{m\\Omega}$ ; $X = 62{,}16 + 0{,}64 = 62{,}80\\ \\mathrm{m\\Omega}$." },
        { texte: "$|\\underline{Z}| = \\sqrt{37{,}93^2 + 62{,}80^2} = 73{,}36\\ \\mathrm{m\\Omega}$." },
        { texte: "$I_{k3} = 236{,}7/0{,}073\\,36 = 3227\\ \\mathrm{A}$.", note: "Huit mètres en $16\\ \\mathrm{mm^2}$ ne retirent que $6\\ \\%$ : le pouvoir de coupure se choisit comme au tableau." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const p = dessinPlan(
          [
            { nom: "source", r: 29.33, x: 62.16 },
            { nom: "câble", r: 8.6, x: 0.64 },
          ],
          3.2,
          { x: 60, y: 250 },
          "73,36 mΩ"
        );
        schemaCorrection(moteurApi, conteneur, "0 0 520 290", p.dessin, "Somme complexe de la source et du câble de 8 m, en milliohms.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-crete",
      titre: "Crête asymétrique au tableau général",
      niveau: "intermédiaire",
      enonce:
        "<p>Au tableau général, $\\sum R = 29{,}33\\ \\mathrm{m\\Omega}$, $\\sum X = 62{,}16\\ \\mathrm{m\\Omega}$ et $I_{k3} = 3444\\ \\mathrm{A}$. Avec $\\kappa = 1{,}02 + 0{,}98\\,e^{-3R/X}$, quelle est la crête $i_p$, en kiloampères ?</p>",
      valeur: (1.02 + 0.98 * Math.exp((-3 * 29.33) / 62.16)) * Math.SQRT2 * 3.444,
      unite: "kA",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Crête ip",
      etapes: [
        { texte: "$R/X = 29{,}33/62{,}16 = 0{,}472$." },
        { texte: "$\\kappa = 1{,}02 + 0{,}98\\,e^{-1{,}416} = 1{,}02 + 0{,}98 \\times 0{,}243 = 1{,}258$." },
        { texte: "$i_p = 1{,}258 \\times \\sqrt2 \\times 3{,}444 = 6{,}13\\ \\mathrm{kA}$.", note: "La résolution exacte de l'équation du circuit RL donne $6{,}14\\ \\mathrm{kA}$ pour l'angle le plus défavorable." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Courant le plus asymétrique au tableau",
          xTitre: "temps",
          xUnite: "ms",
          yTitre: "courant",
          yUnite: "kA",
          xMin: 0,
          xMax: 60,
          yMin: -7,
          yMax: 7,
          series: [{ id: "i", nom: "i(t), défaut au zéro de tension", couleur: "serie-1", fonction: (t) => courantAsym(t, 3.444, 0, 0.472).total }],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([6, 4]);
            const y = rr.versY(6.13);
            c.beginPath();
            c.moveTo(rr.boite.x, y);
            c.lineTo(rr.boite.x + rr.boite.l, y);
            c.stroke();
            c.fillStyle = couleurs.texte;
            c.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
            c.fillText("ip = 6,13 kA, tirets", rr.boite.x + rr.boite.l - 150, y - 6);
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-section",
      titre: "Section qui rendrait le magnétique efficace sur groupe",
      niveau: "avancé",
      enonce:
        "<p>Sur groupe électrogène, on modélise la source par $jx'_d = j0{,}32\\ \\Omega$ et la force électromotrice par $230\\ \\mathrm{V}$. Le départ du compresseur fait $55\\ \\mathrm{m}$, PE de même section que les phases, $\\rho = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, réactance $0{,}08\\ \\mathrm{m\\Omega/m}$ par conducteur, indépendante de la section. Quelle section minimale continue, en $\\mathrm{mm^2}$, porterait le défaut entre phase et PE en bout de câble à la borne haute de $624\\ \\mathrm{A}$ ? Quelle section normalisée faudrait-il, et est-ce raisonnable ?</p>",
      valeur: (2 * 0.0225 * 55) / Math.sqrt(Math.pow(230 / 624, 2) - Math.pow(0.32 + 0.0088, 2)),
      unite: "mm²",
      tolerance: 0.015,
      chiffres: 4,
      libelleChamp: "Section minimale",
      etapes: [
        { texte: "Impédance de boucle admissible : $|\\underline{Z}| \\leq 230/624 = 0{,}3686\\ \\Omega$." },
        { texte: "Réactance de la boucle : $X = 0{,}32 + 2 \\times 0{,}0044 = 0{,}3288\\ \\Omega$, fixée." },
        { texte: "Résistance admissible : $R \\leq \\sqrt{0{,}3686^2 - 0{,}3288^2} = \\sqrt{0{,}1359 - 0{,}1081} = 0{,}1666\\ \\Omega$." },
        { texte: "$R = 2\\rho L/S$ donne $S \\geq 2 \\times 0{,}0225 \\times 55/0{,}1666 = 14{,}86\\ \\mathrm{mm^2}$." },
        { texte: "Section normalisée : $16\\ \\mathrm{mm^2}$, pour $633\\ \\mathrm{A}$, soit $1{,}4\\ \\%$ de marge seulement : une incertitude de quelques pour cent sur $x'_d$ suffit à la perdre. Solution déraisonnable, d'où le différentiel retenu en section I.", note: "La réactance de l'alternateur domine : augmenter la section agit sur la seule partie qui pèse peu." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        traceCorrection(moteurApi, conteneur, {
          titre: "Défaut minimal sur groupe en fonction de la section",
          xTitre: "section",
          xUnite: "mm²",
          yTitre: "courant",
          yUnite: "A",
          xMin: 6,
          xMax: 50,
          yMin: 300,
          yMax: 720,
          series: [
            { id: "i", nom: "courant de défaut en bout, 55 m", couleur: "serie-1", fonction: (s) => 230 / mod((2 * 0.0225 * 55) / s, 0.3288) },
            { id: "h", nom: "borne haute du magnétique, 624 A", couleur: "serie-6", fonction: () => 624 },
          ],
          surDessin({ c, repere: rr, couleurs }) {
            c.save();
            c.strokeStyle = couleurs.texte;
            c.setLineDash([5, 4]);
            const x = rr.versX(14.86);
            c.beginPath();
            c.moveTo(x, rr.boite.y + rr.boite.h);
            c.lineTo(x, rr.versY(624));
            c.stroke();
            c.restore();
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "k6-diagnostic",
      titre: "Un défaut sur groupe qui n'a pas été coupé instantanément",
      niveau: "diagnostic",
      consigne: "Cliquez sur l'élément dont la caractéristique explique le mieux le comportement observé.",
      enonce:
        "<p>Pendant une coupure du réseau, le site tourne sur groupe électrogène. Un défaut d'isolement franc survient dans la boîte à bornes du compresseur. Le disjoncteur moteur $Q_4$ n'a pas déclenché sur son magnétique : il a déclenché sur son thermique après environ deux secondes. Le même type de défaut, l'an passé sur le réseau, avait été coupé instantanément. Le réglage de $Q_4$ n'a pas changé et le câble est intact. Quel élément explique la différence ?</p>",
      viewBox: "0 0 700 280",
      dessin: dessinDiagnostic(),
      zones: [
        { x: 40, y: 180, largeur: 60, hauteur: 60, etiquette: "groupe électrogène", juste: true },
        { x: 40, y: 40, largeur: 60, hauteur: 60, etiquette: "transformateur" },
        { x: 300, y: 112, largeur: 60, hauteur: 40, etiquette: "Q4" },
        { x: 360, y: 124, largeur: 200, hauteur: 32, etiquette: "câble" },
        { x: 616, y: 112, largeur: 56, hauteur: 56, etiquette: "moteur" },
      ],
      etapes: [
        { texte: "Sur réseau, le défaut minimal en bout vaut $765\\ \\mathrm{A}$, au-dessus de la borne haute de $624\\ \\mathrm{A}$ : coupure instantanée, comme l'an passé." },
        { texte: "Sur groupe, la source présente $x'_d = 0{,}32\\ \\Omega$, cinq fois l'impédance du transformateur : le courant tombe à $559\\ \\mathrm{A}$ après quelques millisecondes." },
        { texte: "$559\\ \\mathrm{A}$ est dans la bande du magnétique, sous la borne haute : le déclenchement instantané n'est pas garanti, et ici il n'a pas eu lieu." },
        { texte: "Avec un soutien d'excitation à $3\\,I_n = 433\\ \\mathrm{A}$, le thermique voit $12{,}7\\,I_r$ et coupe en environ $2\\ \\mathrm{s}$ : c'est le comportement observé.", note: "Remède : bloc différentiel sur $Q_4$, indépendant de la source, et vérification de tous les départs sur groupe." },
      ],
      visuelCorrection: correctionEtapes(
        ["réseau : Id = 765 A > 624 A : magnétique garanti", "groupe : Id = 230 / 0,4115 = 559 A < 624 A", "soutien 3 In = 433 A = 12,7 Ir : thermique en 2,2 s", "cause : impédance de la source, pas le réglage ni le câble"],
        "Même défaut, deux sources."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-conceptuel",
      titre: "Pourquoi deux calculs opposés ?",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi on calcule le courant maximal avec des conducteurs froids et une tension haute, et le courant minimal avec des conducteurs chauds et une tension basse, au lieu d'un seul calcul aux valeurs nominales.</p>",
      motsCles: [
        ["pouvoir de coupure", "couper", "tenue", "contrainte", "materiel"],
        ["magnetique", "seuil", "personnes", "declench", "protection"],
        ["defavorable", "pire", "securite", "prudent", "marge"],
        ["resistance", "temperature", "chaud", "froid", "tension"],
      ],
      minimum: 3,
      exemple: "Trois phrases : à quoi sert chaque courant, et dans quel sens chaque hypothèse le fait varier.",
      etapes: [
        { texte: "Le maximal sert à vérifier que le matériel supporte et coupe le défaut : il faut le cas où le courant est le plus fort, donc résistances faibles, conducteurs froids, et tension haute." },
        { texte: "Le minimal sert à vérifier que la protection détecte encore le défaut : il faut le cas où le courant est le plus faible, conducteurs chauds, tension basse, source la plus faible." },
        { texte: "Un calcul unique aux valeurs nominales serait optimiste pour l'une des deux vérifications : chaque contrôle doit être fait dans le cas qui lui est défavorable.", note: "La même logique conduit à prendre la borne haute du magnétique pour le minimal et la borne basse pour les démarrages." },
      ],
      visuelCorrection: correctionEtapes(
        ["maximal : PdC, tenue, I²t : on veut le courant le plus fort", "froid et tension haute : R faible, E fort", "minimal : seuils magnétiques, personnes : le plus faible", "chaud, tension basse, source faible : R fort, E faible"],
        "Chaque vérification dans son cas défavorable."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz
   -------------------------------------------------------------------------- */

function dessinQuizBoucle() {
  let d = TRAITS + ' stroke-width="1.8">';
  d += '<circle cx="60" cy="90" r="22"/>';
  d += '<path d="M82 90H150"/><rect x="150" y="78" width="80" height="24" rx="3"/><path d="M230 90H320"/><rect x="320" y="78" width="120" height="24" rx="3"/>';
  d += '<path d="M440 90H520V170"/><path d="M520 120l-8 12h10l-8 12" stroke-width="2.2"/>';
  d += '<path d="M520 170H440"/><rect x="320" y="158" width="120" height="24" rx="3"/><path d="M320 170H60V112"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(54, 94, "E") + texte(160, 70, "source") + texte(330, 70, "phase, 55 m") + texte(330, 200, "PE, 55 m") + texte(532, 150, "défaut masse");
  d += "</g>";
  return d;
}

const VISUELS_QUIZ = [
  etapes(["ZT dominant : 68,1 sur 68,7 mΩ", "réseau : 0,67 mΩ, 1 %", "le transformateur limite le courant"], "Élément dominant au tableau."),
  etapes(["somme des modules ≥ module de la somme", "égalité seulement si arguments égaux", "erreur : impédance majorée, courant minoré"], "Somme complexe."),
  etapes(["In = 630 000 / (√3 × 410) = 887,2 A", "Ik3 ≈ In / ucc = 887,2 / 0,06", "= 14,8 kA"], "Majorant In / ucc."),
  etapes(["Ik2 = 0,866 Ik3 < Ik3", "le biphasé n'est jamais le maximal", "il sert de minimal sans neutre"], "Biphasé et triphasé."),
  etapes(["ZQ = U20² / Scc = 410² / 500 × 10⁶", "= 168 100 / 500 × 10⁶", "= 0,336 mΩ"], "Réseau ramené côté basse tension."),
  etapes(["boucle : source + phase + PE", "la phase et le PE sont parcourus", "câble compté deux fois, source une fois"], "Boucle de défaut."),
  etapes(["maximal : PdC, crête, I²t", "minimal : seuil magnétique, Lmax", "chaque source et configuration"], "Usage des deux courants."),
  etapes(["R/X → 0 : κ → 2", "R/X grand : κ → 1", "R/X = 0,47 : κ = 1,26"], "Facteur de crête."),
  etapes(["variateur à pont de diodes", "l'énergie ne revient pas vers le réseau", "pas de contribution au court-circuit"], "Contribution des moteurs."),
  etapes(["x''d puis x'd puis xd", "réactance croissante", "courant décroissant : minimal à calculer avec x'd ou plus"], "Alternateur."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Au tableau général du site, quel élément limite principalement le courant de court-circuit ?</p>",
        options: ["Le réseau amont de 250 MVA", "Le transformateur T1", "Le jeu de barres", "Le disjoncteur d'arrivée"],
        bonnes: [1],
        explication: "$|\\underline{Z}_T| = 68{,}1\\ \\mathrm{m\\Omega}$ sur $68{,}7$ au total ; le réseau amont n'en représente qu'un pour cent.",
        resume: "Transformateur dominant",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Additionner les modules des impédances en série donne toujours une impédance supérieure ou égale au module de leur somme complexe.</p>",
        reponse: true,
        explication: "Inégalité triangulaire : l'égalité n'a lieu que si tous les arguments sont égaux. Le courant ainsi calculé est donc minoré.",
        resume: "Somme des modules",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Transformateur de $630\\ \\mathrm{kVA}$, $410\\ \\mathrm{V}$ à vide, $u_{cc} = 6\\ \\%$, réseau infini. Courant de court-circuit triphasé à ses bornes, en kiloampères ?</p>",
        valeur: 630e3 / (Math.sqrt(3) * 410) / 0.06 / 1000,
        unite: "kA",
        tolerance: 0.02,
        explication: "$I_{2n} = 630\\,000/(\\sqrt3 \\times 410) = 887{,}2\\ \\mathrm{A}$, $I_{k3} = 887{,}2/0{,}06 = 14{,}8\\ \\mathrm{kA}$.",
        resume: "In / ucc",
      },
      {
        type: "vraiFaux",
        enonce: repere(3) + "<p>Le courant de court-circuit biphasé est le courant maximal à retenir pour le pouvoir de coupure.</p>",
        reponse: false,
        explication: "$I_{k2} = 0{,}866\\,I_{k3}$ : il est plus faible que le triphasé. Il sert au contraire de courant minimal.",
        resume: "Biphasé",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Le distributeur annonce désormais $S_{cc} = 500\\ \\mathrm{MVA}$. Module de l'impédance du réseau amont ramenée à $410\\ \\mathrm{V}$, en $\\mathrm{m\\Omega}$ ?</p>",
        valeur: (410 * 410) / 500e6 * 1000,
        unite: "mΩ",
        tolerance: 0.02,
        explication: "$410^2/(500 \\times 10^6) = 0{,}336\\ \\mathrm{m\\Omega}$, moitié de la valeur précédente : le courant au tableau ne gagne que $0{,}5\\ \\%$.",
        resume: "Impédance du réseau",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur ce schéma de boucle de défaut entre phase et masse, quels éléments sont parcourus par le courant de défaut et doivent figurer dans l'impédance de boucle ? Cliquez sur l'élément qu'on oublie le plus souvent.</p>",
        consigne: "Cliquez sur la zone correspondante.",
        viewBox: "0 0 620 220",
        dessin: dessinQuizBoucle(),
        zones: [
          { x: 146, y: 72, largeur: 88, hauteur: 36, etiquette: "source" },
          { x: 316, y: 72, largeur: 128, hauteur: 36, etiquette: "conducteur de phase" },
          { x: 316, y: 152, largeur: 128, hauteur: 36, etiquette: "conducteur de protection", juste: true },
        ],
        explication: "Le courant revient par le PE : sa résistance s'ajoute à celle de la phase. L'oublier surestime le courant de défaut d'un facteur proche de deux sur un départ long.",
        resume: "Retour par le PE",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Quelles vérifications utilisent le courant de court-circuit maximal ?</p>",
        options: [
          { texte: "Le pouvoir de coupure des disjoncteurs", juste: true },
          { texte: "La tenue électrodynamique du jeu de barres", juste: true },
          { texte: "Le réglage du seuil magnétique pour la protection des personnes" },
          { texte: "La contrainte thermique $S \\geq \\sqrt{I^2 t}/k$ des câbles", juste: true },
        ],
        multiple: true,
        explication: "Le seuil magnétique se vérifie sur le minimal ; les trois autres vérifications portent sur le maximal.",
        resume: "Usages du maximal",
      },
      {
        type: "courte",
        enonce: repere(7) + "<p>Entre quelles valeurs le facteur de crête $\\kappa$ est-il compris, et de quel paramètre du réseau dépend-il ?</p>",
        motsCles: [["1"], ["2", "deux"], ["r/x", "rapport", "resistance", "x/r"]],
        minimum: 3,
        explication: "$\\kappa$ va de $1$, réseau résistif, à $2$, réseau purement inductif ; il dépend du rapport $R/X$ de l'impédance de court-circuit.",
        resume: "Facteur de crête",
      },
      {
        type: "qcm",
        enonce: repere(8) + "<p>Lequel de ces moteurs ne contribue pas au courant de court-circuit d'un défaut proche ?</p>",
        options: ["Un moteur asynchrone en démarrage direct", "Un moteur asynchrone sur démarreur progressif en régime établi", "Un moteur sur variateur à pont de diodes", "Un moteur synchrone"],
        bonnes: [2],
        explication: "Le pont de diodes interdit le retour d'énergie vers le réseau ; les machines raccordées directement renvoient du courant pendant quelques périodes.",
        resume: "Contribution des moteurs",
      },
      {
        type: "vraiFaux",
        enonce: repere(9) + "<p>Pour vérifier le seuil magnétique sur groupe électrogène, il est prudent de calculer le courant de défaut avec la réactance subtransitoire $x''_d$.</p>",
        reponse: false,
        explication: "$x''_d$ est la plus petite réactance : elle donne le courant le plus fort, qui ne dure que quelques dizaines de millisecondes. Pour le minimal, on prend au moins $x'_d$.",
        resume: "Réactance de l'alternateur",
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
      { categorie: "Modèle", question: "Que voit-on depuis le point de défaut ?", reponse: "Une source de Thévenin : la tension à vide au point, derrière la somme complexe des impédances de la source jusqu'au défaut." },
      { categorie: "Formule", question: "Courant triphasé et courant biphasé ?", reponse: "$I_{k3} = U_{20}/(\\sqrt3\\,|\\underline{Z}_s|)$ ; $I_{k2} = 0{,}866\\,I_{k3}$." },
      { categorie: "Réseau", question: "Impédance du réseau amont vue côté basse tension ?", reponse: "$|\\underline{Z}_Q| = U_{20}^2/S_{cc}$, $X_Q \\approx 0{,}995\\,|\\underline{Z}_Q|$ ; $0{,}672\\ \\mathrm{m\\Omega}$ pour $250\\ \\mathrm{MVA}$." },
      { categorie: "Transformateur", question: "Impédance d'un transformateur à partir de sa plaque ?", reponse: "$|\\underline{Z}_T| = u_{cc}\\,U_{20}^2/S_n$, $R_T = P_{cc}/(3 I_{2n}^2)$ ; majorant $I_{k3} \\leq I_{2n}/u_{cc}$." },
      { categorie: "Câble", question: "Impédance d'un câble et choix de la résistivité ?", reponse: "$\\rho L/S + j\\lambda L$, $\\lambda \\approx 0{,}08\\ \\mathrm{m\\Omega/m}$ ; $\\rho = 0{,}0172$ froid pour le maximal, $0{,}0225$ chaud pour le minimal." },
      { categorie: "Méthode", question: "Comment additionner des impédances en série ?", reponse: "Sommer les résistances, sommer les réactances, puis prendre le module. Jamais la somme des modules." },
      { categorie: "Crête", question: "Que vaut la crête asymétrique ?", reponse: "$i_p = \\kappa\\sqrt2\\,I_{k3}$, $\\kappa \\approx 1{,}02 + 0{,}98\\,e^{-3R/X}$, de $1$ à $2$ ; $6{,}13\\ \\mathrm{kA}$ au tableau du site." },
      { categorie: "Hypothèses", question: "Conditions du courant maximal et du minimal ?", reponse: "Maximal : origine, triphasé, tension haute, froid, sources en parallèle, moteurs. Minimal : extrémité, biphasé ou phase et PE, tension basse, chaud, source la plus faible." },
      { categorie: "Alternateur", question: "Comment évolue le courant de court-circuit d'un alternateur ?", reponse: "De $E/x''_d$ à $E/x'_d$ en quelques dizaines de millisecondes, puis vers le courant entretenu par l'excitation, quelques dizaines d'ampères sans soutien, environ $3\\,I_n$ avec." },
      { categorie: "Diagnostic", question: "Défaut sur groupe non coupé par le magnétique : que faire ?", reponse: "Vérifier $I_d$ avec $x'_d$ face à la borne haute ; remède : différentiel sur le départ, réglages commutés selon la source, ou section accrue si la marge est réelle." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["minimal : extrémité, conditions basses", "comparé à la borne haute du magnétique", "sert à la protection des personnes"], "Usage du minimal."),
  etapes(["I2n = 100 000 / (√3 × 410) = 140,8 A", "Ik3 ≤ I2n / ucc = 140,8 / 0,0405", "= 3477 A"], "Majorant du transformateur."),
  etapes(["κ croît quand R/X diminue", "R/X → 0 : κ → 2", "un réseau plus inductif donne une crête plus forte"], "Rapport R/X et crête."),
  etapes(["courbe C : 5 à 10 In", "10 × 16 = 160 A", "instantané garanti dès 160 A"], "Borne haute d'un courbe C."),
  etapes(["t = I²tp / I²", "= 7938 / 3000²", "= 0,882 ms"], "Fusion adiabatique."),
  etapes(["G = 1 + 49,4 kΩ / RG", "= 1 + 49,4 / 1", "= 50,4"], "Gain d'un amplificateur d'instrumentation."),
  etapes(["ΔV = I / (2 f C)", "= 2 / (2 × 50 × 4,7 × 10⁻³)", "= 4,26 V"], "Ondulation d'un pont de Graetz."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Cette séance. À quoi compare-t-on le courant de court-circuit minimal en bout de départ ?</p>",
        options: ["Au pouvoir de coupure du disjoncteur", "À la borne haute du déclencheur magnétique", "Au courant admissible du câble", "Au courant assigné du transformateur"],
        bonnes: [1],
        explication: "Le minimal doit dépasser la borne haute pour que le déclenchement instantané soit garanti ; le pouvoir de coupure se compare au maximal.",
        resume: "Usage du minimal",
      },
      {
        type: "calcul",
        enonce: repere(1) + "<p>Cette séance. Transformateur $T_1$ : $100\\ \\mathrm{kVA}$, $410\\ \\mathrm{V}$, $u_{cc} = 4{,}05\\ \\%$. Majorant du courant triphasé à ses bornes, en ampères ?</p>",
        valeur: 100e3 / (Math.sqrt(3) * 410) / 0.0405,
        unite: "A",
        tolerance: 0.01,
        explication: "$I_{2n} = 140{,}8\\ \\mathrm{A}$ ; $140{,}8/0{,}0405 = 3477\\ \\mathrm{A}$, contre $3444\\ \\mathrm{A}$ avec le réseau amont.",
        resume: "In / ucc",
      },
      {
        type: "vraiFaux",
        enonce: repere(2) + "<p>Cette séance. À courant efficace égal, un réseau de court-circuit plus inductif, de rapport $R/X$ plus faible, donne une crête asymétrique plus forte.</p>",
        reponse: true,
        explication: "La composante continue s'amortit plus lentement, $\\tau = X/(\\omega R)$, et $\\kappa$ tend vers $2$.",
        resume: "R/X et crête",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Plus petit courant de défaut, en ampères, qui garantit le déclenchement instantané d'un disjoncteur de $16\\ \\mathrm{A}$, courbe C ?</p>",
        valeur: 160,
        unite: "A",
        tolerance: 0.01,
        explication: "Courbe C : seuil entre $5$ et $10\\,I_n$ ; garanti à partir de $10 \\times 16 = 160\\ \\mathrm{A}$.",
        resume: "Borne haute",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent. Un fusible a une énergie de préarc de $7938\\ \\mathrm{A^2\\,s}$. Traversé par un courant constant de $3\\ \\mathrm{kA}$, au bout de combien de millisecondes fond-il, dans l'hypothèse adiabatique ?</p>",
        valeur: (7938 / 9e6) * 1000,
        unite: "ms",
        tolerance: 0.02,
        explication: "$t_f = 7938/3000^2 = 0{,}882 \\times 10^{-3}\\ \\mathrm{s}$.",
        resume: "Fusion adiabatique",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Un amplificateur d'instrumentation a un gain $G = 1 + 49{,}4\\ \\mathrm{k\\Omega}/R_G$. Gain obtenu avec $R_G = 1\\ \\mathrm{k\\Omega}$ ?</p>",
        valeur: 50.4,
        unite: "",
        tolerance: 0.01,
        explication: "$G = 1 + 49{,}4/1 = 50{,}4$.",
        resume: "Gain d'instrumentation",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Un pont de Graetz alimente $2\\ \\mathrm{A}$ continus, filtré par $4700\\ \\mu\\mathrm{F}$ sur un réseau à $50\\ \\mathrm{Hz}$. Ondulation crête à crête approchée $\\Delta V = I/(2fC)$, en volts ?</p>",
        valeur: 2 / (2 * 50 * 4.7e-3),
        unite: "V",
        tolerance: 0.02,
        explication: "$\\Delta V = 2/(2 \\times 50 \\times 4{,}7 \\times 10^{-3}) = 4{,}26\\ \\mathrm{V}$.",
        resume: "Ondulation",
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
    titre: "Où en suis-je sur le calcul des courants de court-circuit ?",
  });
  if (auto) ressources.push(auto);
}
