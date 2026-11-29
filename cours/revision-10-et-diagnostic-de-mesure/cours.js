/* ==========================================================================
   cours/revision-10-et-diagnostic-de-mesure/cours.js
   Révision 10 et diagnostic de mesure : boucle animée avec fuite et partage
   des courants, signatures de défauts face à la bande d'incertitude,
   repliement d'un parasite avec lecteur, dichotomie manipulable sur la
   chaîne de niveau, exercices, quiz, cartes, révision espacée et
   auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* Données de référence de la chaîne de niveau (valeurs supposées du projet). */
const H_ECHELLE = 40000 / (1000 * 9.80665);
const RC40 = (0.0172 * (1 + 0.00393 * 20) * 220) / 0.5;
const RA = 250 + 2 * RC40;
const U_ALIM = 24;
const RL_NOM = 250;
const U_COMB = Math.sqrt(1.1656 * 1.1656 + 1.0 * 1.0);
const POINTS_RELEVES = [
  [0.42, 4.8],
  [1.95, 4.4],
  [3.6, 4.1],
];
const FUITES = [Infinity, 10e6, 1e6, 500e3, 200e3, 120e3, 50e3, 20e3, 10e3];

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

function signe(api, valeur, decimales) {
  const v = Math.abs(valeur) < 0.5 * Math.pow(10, -decimales) ? 0 : valeur;
  return (v > 0 ? "+" : "") + nb(api, v, decimales);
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

function formatFuite(api, r) {
  if (!Number.isFinite(r)) return "aucune";
  if (r >= 1e6) return nb(api, r / 1e6, r >= 1e7 ? 0 : 1) + " MΩ";
  return nb(api, r / 1e3, 0) + " kΩ";
}

function ligneH(c, repere, couleurs, y, libelle, motif = [7, 5], aGauche = false) {
  const py = repere.versY(y);
  if (!Number.isFinite(py) || py < repere.boite.y - 1 || py > repere.boite.y + repere.boite.h + 1) return;
  c.save();
  c.setLineDash(motif);
  c.strokeStyle = couleurs.texte;
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(repere.boite.x, py);
  c.lineTo(repere.boite.x + repere.boite.l, py);
  c.stroke();
  c.setLineDash([]);
  if (libelle) {
    c.fillStyle = couleurs.texte;
    c.font = POLICE;
    c.textAlign = aGauche ? "left" : "right";
    c.fillText(libelle, aGauche ? repere.boite.x + 4 : repere.boite.x + repere.boite.l - 4, py - 6);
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

/** Disque plein au point donné, avec un libellé facultatif. */
function disque(c, repere, couleurs, x, y, libelle, rayon = 4.5) {
  const px = repere.versX(x);
  const py = repere.versY(y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  c.save();
  c.fillStyle = couleurs.texte;
  c.beginPath();
  c.arc(px, py, rayon, 0, Math.PI * 2);
  c.fill();
  if (libelle) {
    c.font = POLICE;
    c.textAlign = px > repere.boite.x + repere.boite.l * 0.65 ? "right" : "left";
    c.fillText(libelle, px + (c.textAlign === "right" ? -9 : 9), py - 9);
  }
  c.restore();
}

function traceCorrection(moteurApi, conteneur, options) {
  const traceur = moteurApi.sim.traceur(conteneur, { genre: "Correction visuelle", ratio: 0.42, echantillons: 400, ...options });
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
function dessinEtapes(lignes, largeur = 660) {
  const hauteur = 30 + lignes.length * 22;
  return (
    TRAITS + ' stroke-width="1.4"><rect x="6" y="6" width="' + (largeur - 12) + '" height="' + (hauteur - 12) + '" rx="8"/></g>' +
    ECRITS + lignes.map((ligne, i) => texte(22, 32 + i * 22, ligne)).join("") + "</g>"
  );
}

function etapes(lignes, legende, largeur = 660) {
  return { viewBox: "0 0 " + largeur + " " + (30 + lignes.length * 22), dessin: dessinEtapes(lignes, largeur), legende };
}

function correctionEtapes(lignes, legende, largeur = 660) {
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

/** Point courant d'un parcours polygonal fermé, abscisse curviligne s. */
function pointSurChemin(points, longueur, s) {
  let reste = ((s % longueur) + longueur) % longueur;
  for (let k = 0; k < points.length - 1; k += 1) {
    const [x0, y0] = points[k];
    const [x1, y1] = points[k + 1];
    const l = Math.abs(x1 - x0) + Math.abs(y1 - y0);
    if (reste <= l) {
      const t = l === 0 ? 0 : reste / l;
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    }
    reste -= l;
  }
  return points[0];
}

/* --------------------------------------------------------------------------
   Modèles
   -------------------------------------------------------------------------- */

/** Courant imposé par le transmetteur pour une hauteur h, en ampères. */
function courantTransmetteur(h) {
  return 4e-3 + (16e-3 * h) / H_ECHELLE;
}

/** Courant lu en présence d'une fuite Rf placée après Ra = RL + 2 Rc. */
function courantLu(iT, rf, ualim = U_ALIM, ra = RA) {
  if (!Number.isFinite(rf)) return iT;
  return (iT + ualim / rf) / (1 + ra / rf);
}

/** Hauteur calculée par la mise à l'échelle à partir d'un courant. */
function hauteurDe(i) {
  return ((i - 4e-3) / 16e-3) * H_ECHELLE;
}

/** Valeur affichée à l'instant t par une lecture périodique, instantanée ou intégrée. */
function lecturePeriodique(t, p) {
  const te = p.te / 1000;
  const k = Math.floor(t / te + 1e-9);
  const tk = k * te;
  const phase = 0.3;
  if (p.mode === 1) {
    const arg = Math.PI * p.fp * te;
    const facteur = Math.abs(arg) < 1e-12 ? 1 : Math.sin(arg) / arg;
    return p.w + p.a * facteur * Math.sin(2 * Math.PI * p.fp * (tk - te / 2) + phase);
  }
  return p.w + p.a * Math.sin(2 * Math.PI * p.fp * tk + phase);
}

function frequenceApparente(fp, fe) {
  const k = Math.round(fp / fe);
  return Math.abs(fp - k * fe);
}

/* --------------------------------------------------------------------------
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  detruire();
  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireFuite(racine, api);
  construireSignatures(racine, api);
  construireRepliement(racine, api);
  construireDichotomie(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #f-comparatif, #e-defauts-tableau, #e-statut-tableau, #h-tableau, #i-tableau, #j-tableau"),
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
    ["#e-modele-figure svg", 2.0],
    ["#e-signatures-figure svg", 2.4],
    ["#f-schema-principal svg", 2.8],
    ["#i-pt100-figure svg", 2.0],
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
      id: "c1-composee",
      titre: "Incertitude élargie de deux composantes",
      niveau: "fondamental",
      enonce:
        "<p>Une mesure comporte deux composantes d'incertitude indépendantes, $u_1 = 0{,}3\\ \\mathrm{cm}$ et $u_2 = 0{,}4\\ \\mathrm{cm}$. Quelle est l'incertitude élargie pour $k = 2$, en centimètres ?</p>",
      valeur: 2 * Math.sqrt(0.09 + 0.16),
      unite: "cm",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Incertitude élargie U",
      etapes: [
        { texte: "Composition quadratique : $u_c = \\sqrt{0{,}3^2 + 0{,}4^2} = \\sqrt{0{,}25} = 0{,}5\\ \\mathrm{cm}$." },
        { texte: "Élargissement : $U = 2 \\times 0{,}5 = 1{,}0\\ \\mathrm{cm}$." },
        { texte: "Piège : additionner les composantes donnerait $0{,}7\\ \\mathrm{cm}$, puis $1{,}4\\ \\mathrm{cm}$, une surestimation.", note: "L'addition simple n'est justifiée que pour des erreurs maximales parfaitement corrélées." },
      ],
      visuelCorrection: correctionEtapes(
        ["uc = racine(0,3² + 0,4²) = racine(0,25) = 0,5 cm", "U = k uc = 2 × 0,5 = 1,0 cm", "et non 2 × (0,3 + 0,4) = 1,4 cm"],
        "Les incertitudes indépendantes se composent comme les côtés d'un triangle rectangle."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-repliement",
      titre: "Fréquence apparente d'un parasite",
      niveau: "fondamental",
      enonce:
        "<p>Un résidu de réseau à $49{,}92\\ \\mathrm{Hz}$ est lu par une tâche de $20\\ \\mathrm{ms}$, sans filtre ni intégration. À quelle fréquence apparente apparaît-il, en hertz ?</p>",
      valeur: 0.08,
      unite: "Hz",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Fréquence apparente",
      etapes: [
        { texte: "$f_e = 1/0{,}020 = 50\\ \\mathrm{Hz}$ ; l'entier le plus proche de $49{,}92/50$ est $k = 1$." },
        { texte: "$f_a = |49{,}92 - 1 \\times 50| = 0{,}08\\ \\mathrm{Hz}$, soit une période de $12{,}5\\ \\mathrm{s}$." },
        { texte: "Une oscillation aussi lente ressemble à un phénomène du procédé : c'est ce qui rend le repliement trompeur.", note: "Le cours Conversion analogique-numérique l'a rencontré sur la station de pesée." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Lectures toutes les 20 ms d'un signal à 49,92 Hz",
          xTitre: "temps",
          xUnite: "s",
          yTitre: "signal lu",
          yUnite: "",
          xMin: 0,
          xMax: 25,
          yMin: -1.4,
          yMax: 1.4,
          echantillons: 1250,
          series: [{ id: "l", nom: "valeur lue, maintenue entre deux lectures", fonction: (t) => Math.sin(2 * Math.PI * 49.92 * Math.floor(t / 0.02 + 1e-9) * 0.02) }],
          surDessin({ c, repere: r, couleurs }) {
            ligneV(c, r, couleurs, 12.5, [1, 3], "12,5 s", true);
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-courant",
      titre: "Courant correspondant à une hauteur",
      niveau: "fondamental",
      enonce:
        "<p>Le transmetteur de niveau couvre $0$ à $4{,}079\\ \\mathrm{m}$ sur $4$-$20\\ \\mathrm{mA}$. Quel courant doit-il imposer pour une hauteur de $3{,}00\\ \\mathrm{m}$, en milliampères ?</p>",
      valeur: 4 + (16 * 3) / H_ECHELLE,
      unite: "mA",
      tolerance: 0.003,
      chiffres: 4,
      libelleChamp: "Courant",
      etapes: [
        { texte: "Fraction de l'étendue : $3{,}00/4{,}079 = 0{,}7355$." },
        { texte: "$I = 4 + 16 \\times 0{,}7355 = 15{,}77\\ \\mathrm{mA}$." },
        { texte: "C'est la valeur attendue au point de test TP1, à comparer au courant mesuré à la pince.", note: "Sur $250\\ \\Omega$, elle donne $3{,}942\\ \\mathrm{V}$ au point TP3." },
      ],
      visuelCorrection: correctionEtapes(
        ["fraction = 3,00 / 4,079 = 0,7355", "I = 4 + 16 × 0,7355 = 15,77 mA", "UL = 250 Ω × 15,77 mA = 3,942 V"],
        "Valeurs attendues aux points de test pour 3,00 m."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   D. Boucle avec fuite : disques animés, lecteur, curseurs, valeurs
   -------------------------------------------------------------------------- */

function construireFuite(racine, api) {
  const conteneur = racine.querySelector("#d-fuite-vivant");
  if (!conteneur) return;
  const etat = { h: 1.95, idx: 5, pince: 1, decalage: 0, dernier: 0 };

  const CHEMIN_A = [
    [70, 60],
    [820, 60],
    [820, 270],
    [70, 270],
    [70, 60],
  ];
  const LONG_A = 1920;
  const CHEMIN_B = [
    [70, 60],
    [530, 60],
    [530, 270],
    [70, 270],
    [70, 60],
  ];
  const LONG_B = 1340;
  const POOL = 150;

  const svg = svgEl("svg", {
    viewBox: "0 0 900 330",
    role: "img",
    "aria-label": "Boucle de niveau animée : alimentation, conducteur aller, boîte de jonction avec fuite entre conducteurs, transmetteur, conducteur retour et résistance de lecture ; des disques représentent le courant et se partagent entre le transmetteur et la fuite",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("d-fu-fl") + "</defs>" + TRAITS + ' stroke-width="1.8">';
  d += '<circle cx="70" cy="165" r="24" stroke-width="2.2"/>';
  d += '<path d="M70 141V60H820V139M820 191V270H230M170 270H70V189"/>';
  d += '<rect x="170" y="262" width="60" height="16" rx="2" stroke-width="2.8"/>';
  d += '<circle cx="820" cy="165" r="26" stroke-width="2.4"/>';
  d += '<path d="M820 149V181" marker-end="url(#d-fu-fl)" stroke-width="1.6"/>';
  d += '<rect x="470" y="28" width="120" height="270" rx="12" stroke-dasharray="7 5" stroke-width="1.2"/>';
  d += '<path d="M530 60V135M530 195V270" stroke-dasharray="2 4"/>';
  d += '<rect x="522" y="135" width="16" height="60" rx="2" stroke-dasharray="3 3" stroke-width="1.6"/>';
  d += '<path d="M70 270V290M58 290H82M62 296H78M66 302H74"/>';
  d += '<path d="M640 60H700" marker-end="url(#d-fu-fl)" stroke-width="2.2"/>';
  d += '<path d="M330 270H270" marker-end="url(#d-fu-fl)" stroke-width="2.2"/>';
  d += "</g>" + ECRITS;
  d += texte(62, 132, "+") + texte(64, 204, "-");
  d += texte(102, 160, "24 V") + texte(102, 176, "alimentation");
  d += texte(828, 132, "+") + texte(828, 204, "-");
  d += texte(752, 222, "transmetteur") + texte(752, 238, "IT imposé");
  d += texte(176, 300, "RL 250 Ω");
  d += texte(478, 48, "boîte de jonction");
  d += texte(544, 160, "Rf") + texte(544, 176, "fuite");
  d += texte(86, 320, "0 V, référence");
  d += texte(662, 50, "I");
  d += "</g>";
  decor.innerHTML = d;
  svg.appendChild(decor);

  const groupeDisques = svgEl("g", { fill: "currentColor", stroke: "none" });
  const disques = [];
  for (let k = 0; k < POOL; k += 1) {
    const c = svgEl("circle", { r: "3.4", opacity: "0.85" });
    groupeDisques.appendChild(c);
    disques.push(c);
  }
  const pinceTrace = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "2" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(groupeDisques, pinceTrace, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function calcul() {
    const rf = FUITES[etat.idx];
    const iT = courantTransmetteur(etat.h);
    const iLu = courantLu(iT, rf);
    const iF = iLu - iT;
    const uF = U_ALIM - RA * iLu;
    const hAff = hauteurDe(iLu);
    return { rf, iT, iLu, iF, uF, hAff, e: hAff - etat.h, residuel: Number.isFinite(rf) ? U_ALIM / (rf + RA) : 0 };
  }

  function nombres(b) {
    const nA = Math.round(b.iT / 0.2e-3);
    const nB = Math.round((b.iF / 0.2e-3) * (LONG_B / LONG_A));
    return { nA: Math.min(nA, POOL), nB: Math.max(0, Math.min(nB, POOL - Math.min(nA, POOL))) };
  }

  function placerDisques() {
    const b = calcul();
    const { nA, nB } = nombres(b);
    for (let k = 0; k < POOL; k += 1) {
      const disqueK = disques[k];
      if (k < nA) {
        const [x, y] = pointSurChemin(CHEMIN_A, LONG_A, etat.decalage + (k * LONG_A) / Math.max(1, nA));
        disqueK.setAttribute("cx", x.toFixed(1));
        disqueK.setAttribute("cy", y.toFixed(1));
        disqueK.setAttribute("visibility", "visible");
      } else if (k < nA + nB) {
        const j = k - nA;
        const [x, y] = pointSurChemin(CHEMIN_B, LONG_B, etat.decalage + 17 + (j * LONG_B) / Math.max(1, nB));
        disqueK.setAttribute("cx", x.toFixed(1));
        disqueK.setAttribute("cy", y.toFixed(1));
        disqueK.setAttribute("visibility", "visible");
      } else {
        disqueK.setAttribute("visibility", "hidden");
      }
    }
  }

  const valeurs = api.sim.valeurs("#d-fuite-valeurs", [
    { id: "it", libelle: "Courant imposé par le transmetteur IT", format: (v) => v },
    { id: "if", libelle: "Courant de fuite If = Uf / Rf", format: (v) => v },
    { id: "ilu", libelle: "Courant dans RL, lu par la carte", format: (v) => v },
    { id: "uf", libelle: "Tension entre conducteurs à la fuite Uf", format: (v) => v },
    { id: "pince", libelle: "Courant mesuré par la pince", format: (v) => v },
    { id: "aff", libelle: "Hauteur affichée et écart", format: (v) => v },
    { id: "res", libelle: "Courant lu transmetteur débranché", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const b = calcul();
    const xPince = etat.pince === 0 ? 740 : 330;
    pinceTrace.innerHTML =
      '<ellipse cx="' + xPince + '" cy="60" rx="16" ry="22"/>' +
      '<path d="M' + xPince + ' 38V18" stroke-width="1.4"/>';
    let l = "";
    l += texte(xPince - 20, 14, "pince");
    l += texte(640, 92, "IT = " + nb(api, b.iT * 1000, 3) + " mA");
    l += texte(544, 214, "If = " + nb(api, b.iF * 1000, 3) + " mA");
    l += texte(250, 250, "Ilu = " + nb(api, b.iLu * 1000, 3) + " mA");
    l += texte(544, 232, "Uf = " + nb(api, b.uF, 2) + " V");
    etiquettes.innerHTML = l;
    placerDisques();
    if (valeurs) {
      valeurs.maj({
        it: nb(api, b.iT * 1000, 3) + " mA pour h = " + nb(api, etat.h, 2) + " m",
        if: nb(api, b.iF * 1e6, 1) + " µA",
        ilu: nb(api, b.iLu * 1000, 3) + " mA = IT + If",
        uf: nb(api, b.uF, 2) + " V",
        pince: (etat.pince === 0 ? nb(api, b.iT * 1000, 3) + " mA, au transmetteur" : nb(api, b.iLu * 1000, 3) + " mA, dans l'armoire"),
        aff: nb(api, b.hAff, 3) + " m, écart " + signe(api, b.e * 100, 2) + " cm",
        res: Number.isFinite(b.rf) ? nb(api, b.residuel * 1000, 3) + " mA, défaut bas mais non nul" : "0 mA",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#d-fuite-curseurs",
    [
      { id: "h", libelle: "Hauteur d'eau vraie h", min: 0, max: 4, pas: 0.05, valeur: etat.h, unite: "m", chiffres: 2 },
      { id: "idx", libelle: "Résistance de fuite R<sub>f</sub>", min: 0, max: FUITES.length - 1, pas: 1, valeur: etat.idx, format: (v) => formatFuite(api, FUITES[Math.round(v)]) },
      { id: "pince", libelle: "Position de la pince", min: 0, max: 1, pas: 1, valeur: etat.pince, format: (v) => (Math.round(v) === 0 ? "au transmetteur" : "dans l'armoire") },
    ],
    (v) => {
      etat.h = v.h;
      etat.idx = Math.round(v.idx);
      etat.pince = Math.round(v.pince);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#d-fuite-lecteur", {
    de: 0,
    a: 1,
    duree: 5,
    boucle: true,
    auto: false,
    libelle: "Circulation des charges dans la boucle et dans la fuite",
    rappel: (t) => {
      let delta = t - etat.dernier;
      if (delta < 0) delta += 1;
      if (delta > 0.5) delta = 0;
      etat.dernier = t;
      etat.decalage += delta * 400;
      placerDisques();
    },
  });
  if (lecteur) ressources.push(lecteur);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.8 }));
}

/* --------------------------------------------------------------------------
   E. Signatures de défauts face à la bande d'incertitude
   -------------------------------------------------------------------------- */

function construireSignatures(racine, api) {
  if (!racine.querySelector("#e-signatures-trace")) return;
  const etat = { dec: 0, gain: 0, idx: 0, nl: 0, bits: 16 };

  /** Écart affiché, en centimètres, pour la hauteur vraie h en mètres. */
  function ecart(h) {
    const hTrans = h * (1 + etat.gain / 100) + etat.dec / 100 + (4 * etat.nl * (h / H_ECHELLE) * (1 - h / H_ECHELLE)) / 100;
    const iT = courantTransmetteur(hTrans);
    const iLu = courantLu(iT, FUITES[etat.idx]);
    const q = 10 / Math.pow(2, etat.bits);
    const code = Math.floor((RL_NOM * iLu) / q);
    const iCarte = ((code + 0.5) * q) / RL_NOM;
    return (hauteurDe(iCarte) - h) * 100;
  }

  const trace = api.sim.traceur("#e-signatures-trace", {
    titre: "Écart de la chaîne de niveau selon la hauteur vraie",
    xTitre: "hauteur vraie",
    xUnite: "m",
    yTitre: "écart",
    yUnite: "cm",
    xMin: 0,
    xMax: H_ECHELLE,
    yMin: -10,
    yMax: 12,
    ratio: 0.45,
    echantillons: 800,
    series: [{ id: "e", nom: "écart total produit par les défauts réglés", epaisseur: 2.6, couleur: "serie-1" }],
    surDessin({ c, repere: r, couleurs }) {
      ligneH(c, r, couleurs, 0, "", [1, 3]);
      ligneH(c, r, couleurs, U_COMB, "+U(e)", [7, 5]);
      ligneH(c, r, couleurs, -U_COMB, "-U(e)", [7, 5]);
      for (const [x, y] of POINTS_RELEVES) disque(c, r, couleurs, x, y, nb(api, y, 1) + " cm", 5);
    },
  });
  if (trace) ressources.push(trace);

  const valeurs = api.sim.valeurs("#e-signatures-valeurs", [
    { id: "e0", libelle: "Écart bâche vide", format: (v) => v },
    { id: "em", libelle: "Écart à mi-hauteur", format: (v) => v },
    { id: "ep", libelle: "Écart bâche pleine", format: (v) => v },
    { id: "pente", libelle: "Pente moyenne de l'écart", format: (v) => v },
    { id: "en", libelle: "Nombre En à 1,95 m, U(e) = 1,54 cm", format: (v) => v },
    { id: "rms", libelle: "Écart quadratique moyen aux trois points relevés", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    if (trace) trace.definirFonction("e", ecart);
    const e0 = ecart(0);
    const em = ecart(H_ECHELLE / 2);
    const ep = ecart(H_ECHELLE);
    const e195 = ecart(1.95);
    let somme = 0;
    for (const [x, y] of POINTS_RELEVES) somme += Math.pow(ecart(x) - y, 2);
    const rms = Math.sqrt(somme / POINTS_RELEVES.length);
    if (valeurs) {
      valeurs.maj({
        e0: signe(api, e0, 2) + " cm",
        em: signe(api, em, 2) + " cm",
        ep: signe(api, ep, 2) + " cm",
        pente: signe(api, (ep - e0) / H_ECHELLE, 3) + " cm/m",
        en: nb(api, e195 / U_COMB, 2) + (Math.abs(e195 / U_COMB) > 1 ? " : écart significatif" : " : écart non démontré"),
        rms: nb(api, rms, 3) + " cm" + (rms < 0.06 ? ", signature reproduite" : ""),
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-signatures-curseurs",
    [
      { id: "dec", libelle: "Décalage du zéro", min: -6, max: 6, pas: 0.1, valeur: etat.dec, unite: "cm", chiffres: 1 },
      { id: "gain", libelle: "Erreur de gain", min: -3, max: 3, pas: 0.05, valeur: etat.gain, unite: "%", chiffres: 2 },
      { id: "idx", libelle: "Fuite entre conducteurs R<sub>f</sub>", min: 0, max: FUITES.length - 1, pas: 1, valeur: etat.idx, format: (v) => formatFuite(api, FUITES[Math.round(v)]) },
      { id: "nl", libelle: "Non-linéarité, écart à mi-étendue", min: -3, max: 3, pas: 0.1, valeur: etat.nl, unite: "cm", chiffres: 1 },
      { id: "bits", libelle: "Résolution de la carte", min: 8, max: 16, pas: 1, valeur: etat.bits, unite: "bits" },
    ],
    (v) => {
      etat.dec = v.dec;
      etat.gain = v.gain;
      etat.idx = Math.round(v.idx);
      etat.nl = v.nl;
      etat.bits = Math.round(v.bits);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Repliement d'un parasite : lecteur, curseurs, tracé, valeurs
   -------------------------------------------------------------------------- */

function construireRepliement(racine, api) {
  if (!racine.querySelector("#e-repliement-trace")) return;
  const etat = { fp: 49.92, a: 0.25, te: 20, mode: 0, t: 0, w: 1250 };

  const trace = api.sim.traceur("#e-repliement-trace", {
    titre: "Masse affichée par la pesée, poids vrai constant",
    xTitre: "temps",
    xUnite: "s",
    yTitre: "masse affichée",
    yUnite: "kg",
    xMin: 0,
    xMax: 20,
    yMin: 1249.5,
    yMax: 1250.5,
    ratio: 0.42,
    echantillons: 2400,
    series: [{ id: "m", nom: "valeur affichée, maintenue entre deux lectures", epaisseur: 2, couleur: "serie-1" }],
    surDessin({ c, repere: r, couleurs }) {
      ligneH(c, r, couleurs, etat.w, "poids vrai 1250 kg", [7, 5], true);
      ligneV(c, r, couleurs, etat.t, [1, 3], nb(api, etat.t, 1) + " s");
    },
  });
  if (trace) ressources.push(trace);

  const valeurs = api.sim.valeurs("#e-repliement-valeurs", [
    { id: "fe", libelle: "Fréquence de lecture fe", format: (v) => v },
    { id: "fa", libelle: "Fréquence apparente fa = |fp - k fe|", format: (v) => v },
    { id: "periode", libelle: "Période apparente", format: (v) => v },
    { id: "amp", libelle: "Amplitude affichée", format: (v) => v },
    { id: "lu", libelle: "Valeur affichée à l'instant courant", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function amplitude() {
    if (etat.mode === 0) return etat.a;
    const arg = Math.PI * etat.fp * (etat.te / 1000);
    return etat.a * Math.abs(Math.sin(arg) / arg);
  }

  function majValeurs() {
    if (!valeurs) return;
    const fe = 1000 / etat.te;
    const fa = frequenceApparente(etat.fp, fe);
    const lu = lecturePeriodique(etat.t, etat);
    valeurs.maj({
      fe: nb(api, fe, 1) + " Hz",
      fa: nb(api, fa, 3) + " Hz",
      periode: fa < 1e-6 ? "infinie : écart constant, déguisé en décalage" : nb(api, 1 / fa, fa < 0.1 ? 1 : 3) + " s",
      amp: "± " + (amplitude() < 0.01 ? nb(api, amplitude() * 1000, 2) + " g" : nb(api, amplitude(), 3) + " kg") + (etat.mode === 1 ? ", après intégration" : ""),
      lu: nb(api, lu, 3) + " kg, écart " + signe(api, lu - etat.w, 3) + " kg",
    });
  }

  function rendre() {
    if (trace) trace.definirFonction("m", (t) => lecturePeriodique(t, etat));
    majValeurs();
  }

  const curseurs = api.sim.curseurs(
    "#e-repliement-curseurs",
    [
      { id: "fp", libelle: "Fréquence du parasite f<sub>p</sub>", min: 49.5, max: 50.5, pas: 0.01, valeur: etat.fp, unite: "Hz", chiffres: 2 },
      { id: "a", libelle: "Amplitude du parasite, en masse équivalente", min: 0, max: 0.4, pas: 0.01, valeur: etat.a, unite: "kg", chiffres: 2 },
      { id: "te", libelle: "Période de lecture T<sub>e</sub>", min: 5, max: 100, pas: 5, valeur: etat.te, unite: "ms" },
      { id: "mode", libelle: "Mode de conversion", min: 0, max: 1, pas: 1, valeur: etat.mode, format: (v) => (Math.round(v) === 0 ? "échantillon instantané" : "intégration sur Te") },
    ],
    (v) => {
      etat.fp = v.fp;
      etat.a = v.a;
      etat.te = v.te;
      etat.mode = Math.round(v.mode);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-repliement-lecteur", {
    de: 0,
    a: 20,
    duree: 20,
    boucle: true,
    auto: false,
    libelle: "Instant courant, de 0 à 20 s",
    rappel: (t) => {
      etat.t = t;
      majValeurs();
      if (trace && typeof trace.demanderRendu === "function") trace.demanderRendu();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Dichotomie sur la chaîne de niveau : poignée, curseur, lecteur
   -------------------------------------------------------------------------- */

const MAILLONS = [
  ["transmetteur", ""],
  ["câble et", "boîte"],
  ["résistance", "de lecture"],
  ["carte", "16 bits"],
  ["mise à", "l'échelle"],
  ["supervision", ""],
];
const DELTA_H = 0.0443;

/** Valeurs aux six points de test pour la hauteur h et un défaut dans le maillon f (0 : aucun). */
function valeursInterfaces(h, f) {
  const q = 10 / 65536;
  const iT0 = courantTransmetteur(h);
  const deltaI = (16e-3 * DELTA_H) / H_ECHELLE;
  const tp1 = f === 1 ? courantTransmetteur(h + DELTA_H) : iT0;
  const tp2 = f === 2 ? courantLu(tp1, 120e3) : tp1;
  const r = f === 3 ? RL_NOM * (1 + deltaI / iT0) : RL_NOM;
  const tp3 = r * tp2;
  const tp4 = Math.round((tp3 + (f === 4 ? RL_NOM * deltaI : 0)) / q);
  const tp5 = hauteurDe((tp4 * q) / RL_NOM) + (f === 5 ? DELTA_H : 0);
  const tp6 = tp5 + (f === 6 ? DELTA_H : 0);
  return [tp1, tp2, tp3, tp4, tp5, tp6];
}

function formatInterface(api, k, v) {
  if (k <= 2) return nb(api, v * 1000, 3) + " mA";
  if (k === 3) return nb(api, v, 4) + " V";
  if (k === 4) return String(v);
  return nb(api, v, 3) + " m";
}

function sequenceDichotomie(f) {
  const attendues = valeursInterfaces(1.95, 0);
  const mesurees = valeursInterfaces(1.95, f);
  const tests = [];
  let bas = 0;
  let haut = 6;
  while (haut - bas > 1) {
    const m = Math.floor((bas + haut) / 2);
    const faux = Math.abs(mesurees[m - 1] - attendues[m - 1]) > Math.abs(attendues[m - 1]) * 1e-3;
    tests.push({ tp: m, faux, bas, haut });
    if (faux) haut = m;
    else bas = m;
  }
  return { tests, coupable: haut };
}

function construireDichotomie(racine, api) {
  const conteneur = racine.querySelector("#e-dichotomie-vivant");
  if (!conteneur) return;
  const etat = { tp: 3, defaut: 2, etape: 0 };
  const XB = (i) => 30 + i * 140;
  const XT = (k) => 30 + (k - 1) * 140 + 125;

  const svg = svgEl("svg", {
    viewBox: "0 0 900 260",
    role: "img",
    "aria-label": "Chaîne de niveau en six maillons alignés, points de test TP1 à TP6 entre les maillons, intervalle suspect encadré et point déplaçable qui choisit l'interface mesurée",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-di-fl") + "</defs>" + TRAITS + ' stroke-width="1.7">';
  for (let i = 0; i < 6; i += 1) {
    d += '<rect x="' + XB(i) + '" y="50" width="110" height="56" rx="8"/>';
    if (i < 5) d += '<path d="M' + (XB(i) + 110) + ' 78H' + (XB(i + 1) - 2) + '" marker-end="url(#e-di-fl)"/>';
  }
  d += '<path d="M6 78H28" marker-end="url(#e-di-fl)"/>';
  for (let k = 1; k <= 6; k += 1) d += '<path d="M' + XT(k) + ' 92V140" stroke-dasharray="2 3" stroke-width="1.2"/><circle cx="' + XT(k) + '" cy="150" r="10"/>';
  d += '<path d="M' + XT(1) + ' 215H' + XT(6) + '" stroke-width="1.2"/>';
  for (let k = 1; k <= 6; k += 1) d += '<path d="M' + XT(k) + ' 209V221" stroke-width="1.2"/>';
  d += "</g>" + ECRITS;
  for (let i = 0; i < 6; i += 1) {
    d += texte(XB(i) + 8, MAILLONS[i][1] ? 74 : 82, MAILLONS[i][0]);
    if (MAILLONS[i][1]) d += texte(XB(i) + 8, 92, MAILLONS[i][1]);
  }
  for (let k = 1; k <= 6; k += 1) d += texte(XT(k) - 4, 154, String(k));
  d += texte(30, 30, "référence : règle à 1,95 m");
  d += texte(XT(1) - 10, 246, "point déplaçable : interface mesurée");
  d += "</g>";
  decor.innerHTML = d;
  const intervalle = svgEl("rect", { fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-dasharray": "8 5", rx: "12" });
  const anneau = svgEl("circle", { r: "16", fill: "none", stroke: "currentColor", "stroke-width": "3" });
  const verdicts = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(intervalle, decor, anneau, verdicts);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const valeurs = api.sim.valeurs("#e-dichotomie-valeurs", [
    { id: "tp", libelle: "Interface mesurée", format: (v) => v },
    { id: "att", libelle: "Valeur attendue, chaîne saine", format: (v) => v },
    { id: "mes", libelle: "Valeur mesurée", format: (v) => v },
    { id: "verdict", libelle: "Verdict", format: (v) => v },
    { id: "etape", libelle: "Dichotomie", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const NOMS_TP = [
    "TP1, courant à la pince au transmetteur",
    "TP2, courant à la pince dans l'armoire",
    "TP3, tension aux bornes de RL",
    "TP4, code brut de la carte",
    "TP5, hauteur calculée par l'automate",
    "TP6, hauteur affichée en supervision",
  ];

  function rendre() {
    const seq = sequenceDichotomie(etat.defaut);
    const n = seq.tests.length;
    const etape = Math.min(etat.etape, n + 1);
    let bas = 0;
    let haut = 6;
    let v = "";
    for (let s = 0; s < Math.min(etape, n); s += 1) {
      const test = seq.tests[s];
      v += texte(XT(test.tp) - 18, 184, test.faux ? "faux" : "juste");
      v += texte(XT(test.tp) - 18, 198, "test " + (s + 1));
      if (test.faux) haut = test.tp;
      else bas = test.tp;
    }
    const x0 = XB(bas) - 8;
    const x1 = XB(haut - 1) + 118;
    intervalle.setAttribute("x", String(x0));
    intervalle.setAttribute("y", "40");
    intervalle.setAttribute("width", String(x1 - x0));
    intervalle.setAttribute("height", "76");
    if (etape > n) v += texte(560, 30, "maillon isolé en " + n + " tests");
    verdicts.innerHTML = v;
    anneau.setAttribute("cx", String(XT(etat.tp)));
    anneau.setAttribute("cy", "150");
    const att = valeursInterfaces(1.95, 0)[etat.tp - 1];
    const mes = valeursInterfaces(1.95, etat.defaut)[etat.tp - 1];
    const faux = Math.abs(mes - att) > Math.abs(att) * 1e-3;
    if (valeurs) {
      valeurs.maj({
        tp: NOMS_TP[etat.tp - 1],
        att: formatInterface(api, etat.tp, att),
        mes: formatInterface(api, etat.tp, mes),
        verdict: faux ? "faux : le défaut est en amont de ce point" : "juste : le défaut est en aval de ce point",
        etape:
          etape === 0
            ? "intervalle suspect : les six maillons ; lancez le lecteur"
            : etape > n
              ? "terminé : maillon " + seq.coupable + ", " + MAILLONS[seq.coupable - 1].join(" ").trim()
              : "test " + etape + " sur " + n + " au plus, intervalle : maillons " + (bas + 1) + " à " + haut,
      });
    }
  }

  let poignee = null;
  let synchro = false;
  function choisir(tp, source) {
    if (synchro) return;
    synchro = true;
    etat.tp = Math.min(6, Math.max(1, Math.round(Number(tp))));
    rendre();
    if (source !== "poignee" && poignee) poignee.set(etat.tp, false);
    synchro = false;
  }

  poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: XT(1), y: 215 },
    a: { x: XT(6), y: 215 },
    min: 1,
    max: 6,
    pas: 1,
    valeur: etat.tp,
    libelle: "Interface mesurée",
    diffuserAuDepart: false,
    format: (m) => "TP" + Math.round(typeof m === "number" ? m : m.valeur),
    rappel(m) {
      choisir(typeof m === "number" ? m : m.valeur, "poignee");
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-dichotomie-curseurs",
    [
      {
        id: "defaut",
        libelle: "Maillon contenant le défaut caché",
        min: 1,
        max: 6,
        pas: 1,
        valeur: etat.defaut,
        format: (v) => String(Math.round(v)) + ", " + MAILLONS[Math.round(v) - 1].join(" ").trim(),
      },
    ],
    (v) => {
      etat.defaut = Math.round(v.defaut);
      etat.etape = 0;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-dichotomie-lecteur", {
    de: 0,
    a: 4.99,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Déroulement de la dichotomie, un test par étape",
    rappel: (valeur) => {
      const etape = Math.floor(valeur);
      if (etape === etat.etape) return;
      etat.etape = etape;
      const seq = sequenceDichotomie(etat.defaut);
      if (etape >= 1 && etape <= seq.tests.length) choisir(seq.tests[etape - 1].tp, "lecteur");
      else rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.8 }));
}

/* --------------------------------------------------------------------------
   K. Exercices
   -------------------------------------------------------------------------- */

/** Chaîne de six maillons, avec un texte facultatif sous chaque point de test. */
function dessinChaine(id, notes) {
  const XB = (i) => 20 + i * 145;
  const XT = (k) => 20 + (k - 1) * 145 + 127;
  let d = "<defs>" + marqueur(id) + "</defs>" + TRAITS + ' stroke-width="1.6">';
  for (let i = 0; i < 6; i += 1) {
    d += '<rect x="' + XB(i) + '" y="30" width="112" height="52" rx="8"/>';
    if (i < 5) d += '<path d="M' + (XB(i) + 112) + ' 56H' + (XB(i + 1) - 2) + '" marker-end="url(#' + id + ')"/>';
  }
  for (let k = 1; k <= 6; k += 1) d += '<path d="M' + XT(k) + ' 68V110" stroke-dasharray="2 3" stroke-width="1.1"/><circle cx="' + XT(k) + '" cy="120" r="10"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  for (let i = 0; i < 6; i += 1) {
    d += texte(XB(i) + 7, MAILLONS[i][1] ? 52 : 60, MAILLONS[i][0]);
    if (MAILLONS[i][1]) d += texte(XB(i) + 7, 68, MAILLONS[i][1]);
  }
  for (let k = 1; k <= 6; k += 1) {
    d += texte(XT(k) - 3, 124, String(k));
    if (notes && notes[k - 1]) {
      d += texte(XT(k) - 52, 150, notes[k - 1][0]);
      if (notes[k - 1][1]) d += texte(XT(k) - 52, 166, notes[k - 1][1]);
    }
  }
  d += "</g>";
  return d;
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  /* Fondamental 1 : étalonnage en deux points */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-deux-points",
      titre: "Correction par étalonnage en deux points",
      niveau: "fondamental",
      enonce:
        "<p>Un transmetteur de pression est comparé à un manomètre étalon. À $0{,}00\\ \\mathrm{bar}$, la chaîne affiche $0{,}12\\ \\mathrm{bar}$ ; à $8{,}00\\ \\mathrm{bar}$, elle affiche $8{,}20\\ \\mathrm{bar}$. En supposant la chaîne affine, quelle pression vraie correspond à un affichage de $4{,}10\\ \\mathrm{bar}$ ?</p>",
      valeur: (4.1 - 0.12) / 1.01,
      unite: "bar",
      tolerance: 0.003,
      chiffres: 4,
      libelleChamp: "Pression vraie",
      etapes: [
        { texte: "Caractéristique $y = a + b\\,x$ : à $x = 0$, $a = 0{,}12\\ \\mathrm{bar}$." },
        { texte: "Pente : $b = (8{,}20 - 0{,}12)/(8{,}00 - 0) = 8{,}08/8 = 1{,}010$, soit une erreur de gain de $+1\\ \\%$." },
        { texte: "Inversion : $x = (y - a)/b = (4{,}10 - 0{,}12)/1{,}010 = 3{,}941\\ \\mathrm{bar}$." },
        { texte: "Contrôle : sans correction, l'erreur serait $+0{,}16\\ \\mathrm{bar}$ à mi-échelle, soit $0{,}12$ de décalage plus $1\\ \\%$ de $3{,}94$.", note: "Un seul point de comparaison n'aurait pas permis de séparer les deux contributions." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Caractéristique mesurée et caractéristique idéale",
          xTitre: "pression vraie",
          xUnite: "bar",
          yTitre: "pression affichée",
          yUnite: "bar",
          xMin: 0,
          xMax: 10,
          yMin: 0,
          yMax: 10.5,
          series: [
            { id: "ideal", nom: "idéale : y = x", fonction: (x) => x, couleur: "serie-6" },
            { id: "reel", nom: "mesurée : y = 0,12 + 1,01 x", fonction: (x) => 0.12 + 1.01 * x, couleur: "serie-1" },
          ],
          surDessin({ c, repere: r, couleurs }) {
            ligneH(c, r, couleurs, 4.1, "affiché 4,10 bar", [7, 5], true);
            ligneV(c, r, couleurs, 3.941, [1, 3], "vrai 3,941 bar", true);
            disque(c, r, couleurs, 3.941, 4.1);
            disque(c, r, couleurs, 0, 0.12);
            disque(c, r, couleurs, 8, 8.2, "8,20 bar");
          },
        });
      },
    })
  );

  /* Fondamental 2 : Pt100 en deux fils */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-deux-fils",
      titre: "Erreur d'une Pt100 câblée en deux fils",
      niveau: "fondamental",
      enonce:
        "<p>Une Pt100 est reliée à son entrée par $25\\ \\mathrm{m}$ de câble en cuivre de $0{,}5\\ \\mathrm{mm^2}$ à $20\\ ^\\circ\\mathrm{C}$ ($\\rho = 0{,}0172\\ \\Omega\\,\\mathrm{mm^2/m}$), raccordée en deux fils. Avec une sensibilité de $0{,}385\\ \\Omega/\\mathrm{K}$, quelle erreur de température en résulte, en kelvins ?</p>",
      valeur: (2 * 0.0172 * 25) / 0.5 / 0.385,
      unite: "K",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Erreur de température",
      etapes: [
        { texte: "Un conducteur : $R_c = 0{,}0172 \\times 25/0{,}5 = 0{,}86\\ \\Omega$." },
        { texte: "En deux fils, l'entrée mesure $R_t + 2R_c$ : l'excès vaut $1{,}72\\ \\Omega$." },
        { texte: "$\\Delta T = 1{,}72/0{,}385 = 4{,}47\\ \\mathrm{K}$, toujours positif : la mesure est trop chaude." },
        { texte: "Signature : décalage presque constant, qui suit la température du câble.", note: "En trois fils équilibrés, l'erreur résiduelle tomberait à quelques centièmes de kelvin." },
      ],
      visuelCorrection: correctionEtapes(
        ["Rc = 0,0172 × 25 / 0,5 = 0,86 Ω", "deux fils : excès 2 Rc = 1,72 Ω", "ΔT = 1,72 / 0,385 = 4,47 K", "trois fils : excès compensé si les conducteurs sont égaux"],
        "Le câble est mesuré avec la sonde."
      ),
    })
  );

  /* Intermédiaire 1 : repliement */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-periode",
      titre: "Oscillation lente d'une mesure lue toutes les 100 ms",
      niveau: "intermédiaire",
      enonce:
        "<p>Une mesure est lue par une tâche de $100\\ \\mathrm{ms}$ sans filtre anti-repliement. Un parasite à $50{,}2\\ \\mathrm{Hz}$, venu d'un groupe électrogène de secours, la perturbe. Quelle est la période de l'oscillation observée sur l'affichage, en secondes ?</p>",
      valeur: 5,
      unite: "s",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Période apparente",
      etapes: [
        { texte: "$f_e = 10\\ \\mathrm{Hz}$ ; l'entier le plus proche de $50{,}2/10$ est $k = 5$." },
        { texte: "$f_a = |50{,}2 - 5 \\times 10| = 0{,}2\\ \\mathrm{Hz}$." },
        { texte: "Période apparente : $1/0{,}2 = 5\\ \\mathrm{s}$." },
        { texte: "Test discriminant : passer la tâche à $90\\ \\mathrm{ms}$ ($f_e = 11{,}11\\ \\mathrm{Hz}$) déplacerait l'oscillation à $|50{,}2 - 5 \\times 11{,}11| = 5{,}36\\ \\mathrm{Hz}$.", note: "Une oscillation réelle du procédé ne changerait pas." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Lectures toutes les 100 ms d'un parasite à 50,2 Hz",
          xTitre: "temps",
          xUnite: "s",
          yTitre: "parasite lu",
          yUnite: "",
          xMin: 0,
          xMax: 12,
          yMin: -1.4,
          yMax: 1.4,
          echantillons: 1200,
          series: [{ id: "l", nom: "valeur lue, maintenue 100 ms", fonction: (t) => Math.sin(2 * Math.PI * 50.2 * Math.floor(t / 0.1 + 1e-9) * 0.1 + 0.5) }],
          surDessin({ c, repere: r, couleurs }) {
            ligneV(c, r, couleurs, 5, [1, 3], "5 s", true);
            ligneV(c, r, couleurs, 10, [1, 3], "10 s", true);
          },
        });
      },
    })
  );

  /* Intermédiaire 2 : nombre En */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-en",
      titre: "Le transmetteur de pression est-il juste ?",
      niveau: "intermédiaire",
      enonce:
        "<p>La chaîne de pression de refoulement affiche $4{,}07\\ \\mathrm{bar}$ quand un manomètre étalon indique $4{,}000\\ \\mathrm{bar}$. L'incertitude élargie de la chaîne vaut $U_{\\text{ch}} = 0{,}043\\ \\mathrm{bar}$, celle de l'étalon $U_{\\text{ref}} = 0{,}020\\ \\mathrm{bar}$, toutes deux pour $k = 2$. Calculez le nombre $E_n$.</p>",
      valeur: 0.07 / Math.sqrt(0.043 * 0.043 + 0.02 * 0.02),
      unite: "",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Nombre En",
      etapes: [
        { texte: "Écart : $e = 4{,}07 - 4{,}000 = 0{,}070\\ \\mathrm{bar}$." },
        { texte: "Incertitude de l'écart : $U(e) = \\sqrt{0{,}043^2 + 0{,}020^2} = 0{,}047\\,4\\ \\mathrm{bar}$." },
        { texte: "$E_n = 0{,}070/0{,}047\\,4 = 1{,}48 > 1$ : l'écart est significatif." },
        { texte: "La régulation maintient la mesure à la consigne, donc la pression vraie $0{,}07\\ \\mathrm{bar}$ trop bas.", note: "Le bilan du cours Métrologie électrique donnait $U = 43\\ \\mathrm{mbar}$ sans étalonnage : un écart de $70\\ \\mathrm{mbar}$ appelle un étalonnage." },
      ],
      visuelCorrection: correctionEtapes(
        ["e = 4,07 - 4,000 = 0,070 bar", "U(e) = racine(0,043² + 0,020²) = 0,0474 bar", "En = 0,070 / 0,0474 = 1,48", "|En| > 1 : écart significatif, étalonner"],
        "L'écart dépasse l'incertitude combinée."
      ),
    })
  );

  /* Avancé : exploitation complète d'un test de fuite */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-fuite",
      titre: "Écart bâche pleine déduit d'un test de fuite",
      niveau: "avancé",
      enonce:
        "<p>Sur la boucle de niveau ($U_{\\text{alim}} = 24{,}0\\ \\mathrm{V}$, $R_a = R_L + 2R_c = 266{,}3\\ \\Omega$, échelle $0$-$4{,}079\\ \\mathrm{m}$), le transmetteur est débranché dans la boîte de jonction et la carte lit $0{,}320\\ \\mathrm{mA}$. Le transmetteur rebranché, quel écart, en centimètres, la fuite produit-elle quand la bâche est pleine ($I_T = 20\\ \\mathrm{mA}$) ?</p>",
      valeur: (() => {
        const rf = 24 / 0.32e-3 - RA;
        return ((courantLu(0.02, rf) - 0.02) / 16e-3) * H_ECHELLE * 100;
      })(),
      unite: "cm",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Écart bâche pleine",
      etapes: [
        { texte: "Transmetteur débranché : $I_{\\text{lu}} = U_{\\text{alim}}/(R_f + R_a)$, d'où $R_f = 24/0{,}320 \\times 10^{-3} - 266{,}3 = 74\\,734\\ \\Omega$." },
        { texte: "Bâche pleine : $I_{\\text{lu}} = (0{,}020 + 24/74\\,734)/(1 + 266{,}3/74\\,734) = 20{,}249\\ \\mathrm{mA}$." },
        { texte: "Courant de fuite : $0{,}249\\ \\mathrm{mA}$ ; écart $0{,}249/16 \\times 407{,}9 = 6{,}35\\ \\mathrm{cm}$." },
        { texte: "Contrôle : bâche vide, $U_f$ plus grande, l'écart monte à $7{,}80\\ \\mathrm{cm}$ ; la pente vaut bien $-R_a/(R_f + R_a) = -0{,}35\\ \\mathrm{cm/m}$.", note: "La fuite fausse aussi la détection de défaut : bâche vide, le courant lu reste supérieur à 4 mA." },
      ],
      visuelCorrection(conteneur, moteur) {
        const rf = 24 / 0.32e-3 - RA;
        traceCorrection(moteur, conteneur, {
          titre: "Écart dû à la fuite selon la hauteur",
          xTitre: "hauteur vraie",
          xUnite: "m",
          yTitre: "écart",
          yUnite: "cm",
          xMin: 0,
          xMax: H_ECHELLE,
          yMin: 0,
          yMax: 10,
          series: [
            { id: "f75", nom: "fuite de 74,7 kΩ", fonction: (h) => ((courantLu(courantTransmetteur(h), rf) - courantTransmetteur(h)) / 16e-3) * H_ECHELLE * 100, couleur: "serie-1" },
            { id: "f120", nom: "fuite de 120 kΩ, pour comparaison", fonction: (h) => ((courantLu(courantTransmetteur(h), 120e3) - courantTransmetteur(h)) / 16e-3) * H_ECHELLE * 100, couleur: "serie-6" },
          ],
          surDessin({ c, repere: r, couleurs }) {
            disque(c, r, couleurs, H_ECHELLE, ((courantLu(0.02, rf) - 0.02) / 16e-3) * H_ECHELLE * 100, "6,35 cm");
          },
        });
      },
    })
  );

  /* Diagnostic industriel : mesures aux interfaces */
  ressources.push(
    api.exercice.schema(cible, {
      id: "k6-interfaces",
      titre: "Niveau affiché trop haut après une modification de l'armoire",
      niveau: "diagnostic",
      consigne: "Cliquez sur le maillon en défaut.",
      enonce:
        "<p>Après le remplacement d'une carte de borniers dans l'armoire, le niveau affiché dépasse la règle d'environ $6\\ \\mathrm{cm}$ à $1{,}95\\ \\mathrm{m}$. Les valeurs attendues sont $11{,}649\\ \\mathrm{mA}$ en TP1 et TP2, $2{,}912\\ \\mathrm{V}$ en TP3, le code $19\\,086$ en TP4, $1{,}950\\ \\mathrm{m}$ en TP5 et TP6. Les valeurs mesurées figurent sous chaque point de test. Quel maillon est en défaut ?</p>",
      viewBox: "0 0 900 180",
      dessin: dessinChaine("k-ch-fl", [
        ["11,65 mA", ""],
        ["11,65 mA", ""],
        ["2,971 V", ""],
        ["19 468", ""],
        ["2,009 m", ""],
        ["2,01 m", ""],
      ]),
      zones: [
        { x: 16, y: 26, largeur: 120, hauteur: 60, etiquette: "transmetteur" },
        { x: 161, y: 26, largeur: 120, hauteur: 60, etiquette: "câble et boîte" },
        { x: 306, y: 26, largeur: 120, hauteur: 60, etiquette: "résistance de lecture", juste: true },
        { x: 451, y: 26, largeur: 120, hauteur: 60, etiquette: "carte" },
        { x: 596, y: 26, largeur: 120, hauteur: 60, etiquette: "mise à l'échelle" },
        { x: 741, y: 26, largeur: 120, hauteur: 60, etiquette: "supervision" },
      ],
      etapes: [
        { texte: "TP1 et TP2 sont justes : le transmetteur impose le bon courant et le câble ne fuit pas." },
        { texte: "TP3 est faux : $2{,}971\\ \\mathrm{V}$ au lieu de $2{,}912\\ \\mathrm{V}$ pour le même courant, donc $R_L = 2{,}971/11{,}649 \\times 10^{-3} = 255{,}0\\ \\Omega$." },
        { texte: "TP4 à TP6 sont cohérents avec TP3 : la carte et le programme transmettent fidèlement une tension déjà fausse ($19\\,468 \\times 152{,}6\\ \\mu\\mathrm{V} = 2{,}971\\ \\mathrm{V}$)." },
        { texte: "Le défaut est entre TP2 et TP3 : la résistance de lecture de la nouvelle carte de borniers vaut $255\\ \\Omega$ au lieu de $250\\ \\Omega$, une erreur de gain de $+2\\ \\%$.", note: "Signature attendue : écart proportionnel au courant, $+2{,}0\\ \\mathrm{cm}$ bâche vide et $+10{,}2\\ \\mathrm{cm}$ bâche pleine, croissant avec le niveau." },
      ],
      visuelCorrection: correctionEtapes(
        ["TP1 = TP2 = 11,65 mA : transmetteur et câble justes", "TP3 = 2,971 V au lieu de 2,912 V", "RL = 2,971 V / 11,649 mA = 255,0 Ω", "TP4 à TP6 suivent TP3 : défaut entre TP2 et TP3"],
        "Le premier point faux après un point juste désigne le maillon."
      ),
    })
  );

  /* Question conceptuelle */
  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-plusieurs-points",
      titre: "Pourquoi un seul point de comparaison ne suffit pas",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi une comparaison en un seul point ne permet pas de diagnostiquer une chaîne de mesure, ce qu'apportent deux points, et ce qu'apporte un troisième point.</p>",
      motsCles: [
        ["decalage", "zero", "offset"],
        ["gain", "pente", "sensibilite", "proportion"],
        ["residu", "non lineaire", "non-lineaire", "linearite", "verifier", "controle", "hysteresis", "forme"],
      ],
      minimum: 2,
      exemple: "Trois phrases : un point confond décalage et gain ; deux points les séparent ; le troisième contrôle le modèle affine.",
      etapes: [
        { texte: "Un écart mesuré en un point peut venir d'un décalage, d'une erreur de gain ou des deux : une seule équation pour deux inconnues." },
        { texte: "Deux points éloignés déterminent exactement le décalage $a$ et la pente $c$ de l'écart, mais sans aucun contrôle : la droite passe toujours par eux." },
        { texte: "Un troisième point donne des résidus : petits, ils confirment le modèle affine ; grands et organisés, ils révèlent une non-linéarité, une hystérésis ou une signature composée comme la fuite.", note: "D'où la pratique des comparaisons en cinq points, à la montée puis à la descente." },
      ],
      visuelCorrection: correctionEtapes(
        ["1 point : e = a + c x, deux inconnues, une équation", "2 points : a et c déterminés, aucun contrôle", "3 points ou plus : résidus, test du modèle affine", "5 points montée et descente : hystérésis"],
        "Chaque point supplémentaire ajoute une possibilité de vérification."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz
   -------------------------------------------------------------------------- */

const VISUELS_QUIZ = [
  etapes(["écart constant sur toute l'étendue", "même valeur à 0 et à pleine échelle", "signature d'un décalage du zéro"], "Forme horizontale."),
  etapes(["écart nul à l'origine, proportionnel à x", "c'est une erreur de gain", "un décalage serait constant"], "Gain contre décalage."),
  etapes(["U(e) = racine(0,04² + 0,03²) = 0,05", "En = 0,03 / 0,05", "= 0,6 : écart non démontré"], "Nombre normalisé."),
  etapes(["débrancher le transmetteur : courant résiduel = fuite", "ou pince au transmetteur et pince dans l'armoire", "différence des deux courants = fuite"], "Test discriminant d'une fuite."),
  etapes(["m = plafond(log2 16)", "= 4 tests", "contre 15 au plus en séquentiel"], "Dichotomie."),
  etapes(["6 maillons : intervalle 0 à 6", "milieu : TP3", "puis TP1 ou TP4 selon le verdict"], "Premier test de la dichotomie."),
  etapes(["décalage constant de +10,8 K", "2 × 2,064 Ω / 0,3816 Ω/K = 10,8 K", "Pt100 raccordée en deux fils"], "Câblage d'une Pt100."),
  etapes(["sans bruit, toutes les lectures donnent le même code", "la moyenne garde le biais de quantification", "il faut un bruit d'au moins un demi-pas environ"], "Moyenne et quantification."),
  etapes(["TRMC 100 dB = 10^5", "2 V / 10^5 = 20 µV", "20 µV / 2,5 µV/kg = 8 kg"], "Mode commun ramené à l'entrée."),
  etapes(["fa = |49,92 - 50| = 0,08 Hz", "période 12,5 s", "repliement d'un parasite du réseau"], "Oscillation lente."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Une chaîne lit $+0{,}3\\ \\mathrm{bar}$ de trop à $1$, $5$ et $9\\ \\mathrm{bar}$. Quel défaut cette forme désigne-t-elle ?</p>",
        options: ["Une erreur de gain", "Un décalage du zéro", "Une non-linéarité", "Un repliement"],
        bonnes: [1],
        explication: "Un écart constant sur toute l'étendue est la signature d'un décalage ; un gain donnerait un écart proportionnel à la valeur.",
        resume: "Signature d'un décalage",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Un écart nul à l'origine et proportionnel à la valeur mesurée est la signature d'un décalage du zéro.</p>",
        reponse: false,
        explication: "C'est la signature d'une erreur de gain ; un décalage donnerait un écart constant.",
        resume: "Gain ou décalage",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Écart $0{,}03\\ \\mathrm{bar}$, $U_{\\text{ch}} = 0{,}04\\ \\mathrm{bar}$, $U_{\\text{ref}} = 0{,}03\\ \\mathrm{bar}$. Que vaut $E_n$ ?</p>",
        valeur: 0.6,
        unite: "",
        tolerance: 0.02,
        explication: "$E_n = 0{,}03/\\sqrt{0{,}04^2 + 0{,}03^2} = 0{,}03/0{,}05 = 0{,}6$ : aucun écart démontré.",
        resume: "Nombre En",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Quel essai simple distingue une fuite entre conducteurs d'un transmetteur décalé, sur une boucle $4$-$20\\ \\mathrm{mA}$ ?</p>",
        motsCles: [["debranch", "deconnect", "retir", "pince", "deux pinces", "comparer"], ["courant", "residuel", "transmetteur", "armoire"]],
        minimum: 2,
        explication: "Débrancher le transmetteur et lire le courant résiduel, qui traverse la fuite ; ou comparer le courant à la pince au transmetteur et dans l'armoire.",
        resume: "Test de fuite",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Combien de tests faut-il au plus pour isoler, par dichotomie, un maillon défectueux dans une chaîne de $16$ maillons ?</p>",
        valeur: 4,
        unite: "tests",
        tolerance: 0.01,
        explication: "$\\lceil\\log_2 16\\rceil = 4$, contre $15$ au plus en parcours séquentiel.",
        resume: "Dichotomie",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur cette chaîne de six maillons dont l'affichage est faux, quel point de test mesurez-vous en premier par dichotomie ?</p>",
        consigne: "Cliquez sur le point de test.",
        viewBox: "0 0 900 140",
        dessin: dessinChaine("l-ch-fl", null),
        zones: [
          { x: 132, y: 104, largeur: 30, hauteur: 32, etiquette: "TP1" },
          { x: 277, y: 104, largeur: 30, hauteur: 32, etiquette: "TP2" },
          { x: 422, y: 104, largeur: 30, hauteur: 32, etiquette: "TP3", juste: true },
          { x: 567, y: 104, largeur: 30, hauteur: 32, etiquette: "TP4" },
          { x: 712, y: 104, largeur: 30, hauteur: 32, etiquette: "TP5" },
          { x: 857, y: 104, largeur: 30, hauteur: 32, etiquette: "TP6" },
        ],
        explication: "L'interface du milieu, TP3, coupe l'intervalle de six maillons en deux moitiés de trois.",
        resume: "Premier test",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Depuis le remplacement du moteur de la pompe, la température de palier lue est trop haute de $10{,}8\\ \\mathrm{K}$, à froid comme à chaud. Cause la plus probable ?</p>",
        options: ["Sonde Pt100 de classe B au lieu de A", "Raccordement en deux fils au lieu de trois", "Repliement du $50\\ \\mathrm{Hz}$", "Soudure froide mal compensée"],
        bonnes: [1],
        explication: "Un décalage constant égal à $2R_c/S = 2 \\times 2{,}064/0{,}3816 = 10{,}8\\ \\mathrm{K}$ ; une classe B ne dépasse pas quelques dixièmes de kelvin, et une Pt100 n'a pas de soudure froide.",
        resume: "Pt100 en deux fils",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Moyenner un grand nombre de lectures supprime toujours le biais de quantification d'une carte.</p>",
        reponse: false,
        explication: "Sans bruit suffisant, toutes les lectures donnent le même code et la moyenne conserve le biais ; il faut un bruit d'au moins un demi-pas environ pour décorréler la quantification.",
        resume: "Moyenne et quantification",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>Un amplificateur d'instrumentation de $\\mathrm{TRMC} = 100\\ \\mathrm{dB}$ voit $2\\ \\mathrm{V}$ de mode commun. Quelle erreur ramenée à l'entrée en résulte, en microvolts ?</p>",
        valeur: 20,
        unite: "µV",
        tolerance: 0.01,
        explication: "$2\\ \\mathrm{V}/10^5 = 20\\ \\mu\\mathrm{V}$, soit $8\\ \\mathrm{kg}$ sur la pesée à $2{,}5\\ \\mu\\mathrm{V/kg}$.",
        resume: "Mode commun",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Une mesure lue toutes les $20\\ \\mathrm{ms}$ oscille lentement avec une période de $12{,}5\\ \\mathrm{s}$, procédé immobile. Explication la plus probable ?</p>",
        options: [
          "Une dérive thermique du capteur",
          "Un parasite proche de $50\\ \\mathrm{Hz}$ replié par l'échantillonnage",
          "Une fuite entre conducteurs",
          "Une erreur de mise à l'échelle",
        ],
        bonnes: [1],
        explication: "$f_a = |49{,}92 - 50| = 0{,}08\\ \\mathrm{Hz}$, période $12{,}5\\ \\mathrm{s}$ ; changer la période de lecture le confirmerait.",
        resume: "Repliement",
      },
    ],
    { titre: "Quiz : dix questions" }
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
      { categorie: "Méthode", question: "Quelles sont les trois questions d'un diagnostic de mesure, dans l'ordre ?", reponse: "L'écart est-il réel ? Quelle est sa forme ? Dans quel maillon naît-il ?" },
      { categorie: "Décision", question: "Comment juger qu'un écart est significatif ?", reponse: "$E_n = e/\\sqrt{U_{\\text{ch}}^2 + U_{\\text{ref}}^2}$ ; écart démontré si $|E_n| > 1$." },
      { categorie: "Modèle", question: "Comment un décalage interne se ramène-t-il à l'entrée d'une chaîne ?", reponse: "Il est divisé par le produit des sensibilités en amont de lui : $o_k/\\prod_{j \\le k} G_j$." },
      { categorie: "Régression", question: "Combien de points de comparaison faut-il au minimum, et pourquoi davantage ?", reponse: "Deux pour séparer décalage et gain ; trois ou plus pour obtenir des résidus et tester le modèle affine." },
      { categorie: "Signature", question: "Quelle est la signature d'une fuite dans une boucle $4$-$20\\ \\mathrm{mA}$ ?", reponse: "Mesure trop haute, écart maximal en bas d'échelle (décalage avec pente négative), sensible à l'humidité, sans défaut signalé." },
      { categorie: "Test", question: "Comment mesurer une fuite de boucle ?", reponse: "Transmetteur débranché, lire le courant résiduel : $R_f = U_{\\text{alim}}/I - R_a$. Ou deux pinces, au transmetteur et dans l'armoire." },
      { categorie: "Capteurs", question: "Erreur d'une Pt100 en deux fils ?", reponse: "$\\Delta T = 2R_c/S$, positive, qui suit la température du câble ; $10{,}8\\ \\mathrm{K}$ pour les paliers du site." },
      { categorie: "Conversion", question: "Comment démasquer un repliement ?", reponse: "Changer la période de lecture : une oscillation repliée change de période, un phénomène réel non." },
      { categorie: "Localisation", question: "Combien de tests exige une dichotomie sur $N$ maillons ?", reponse: "$\\lceil\\log_2 N\\rceil$ au plus : trois pour six maillons." },
      { categorie: "Vigilance", question: "Pourquoi ne pas corriger un écart par un décalage logiciel ?", reponse: "La cause physique demeure et évolue ; la correction devient fausse et masque l'aggravation du défaut." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["b = (10,15 - 0,05) / (10 - 0)", "= 1,010", "erreur de gain + 1 %, décalage 0,05"], "Deux points."),
  etapes(["Uf = Ualim - Ra Ilu, plus grande à faible courant", "If = Uf / Rf plus grand bâche vide", "mesure trop haute, surtout en bas"], "Signature d'une fuite."),
  etapes(["fe = 10 Hz, k = 5", "fa = |50,5 - 50| = 0,5 Hz"], "Repliement."),
  etapes(["Rmax = (24 - 2 - 12) / 0,022", "= 10 / 0,022", "= 454,5 Ω"], "Charge maximale au courant d'alarme."),
  etapes(["21,5 mA ≥ 21 mA", "défaut haut", "rejeter la valeur, repli"], "Seuils de défaut."),
  etapes(["compensation du pôle mécanique", "Ti = τm", "= 0,8 s"], "PI par compensation."),
  etapes(["U/f constant : U = 400 × 30 / 50", "= 240 V"], "Loi U/f."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Une chaîne affiche $0{,}05$ pour une référence nulle et $10{,}15$ pour une référence de $10$. Quelle est sa pente $b$ ?</p>",
        valeur: 1.01,
        unite: "",
        tolerance: 0.002,
        explication: "$b = (10{,}15 - 0{,}05)/10 = 1{,}010$ : erreur de gain de $+1\\ \\%$, décalage de $0{,}05$.",
        resume: "Étalonnage en deux points",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Une fuite entre les conducteurs d'une boucle rend la mesure trop haute, et davantage en bas d'échelle qu'en haut.</p>",
        reponse: true,
        explication: "La tension aux bornes de la fuite est plus grande quand le courant de boucle est faible, donc le courant de fuite aussi.",
        resume: "Signature de fuite",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Cette séance. Un parasite de $50{,}5\\ \\mathrm{Hz}$ est lu toutes les $100\\ \\mathrm{ms}$ sans filtre. Fréquence apparente, en hertz ?</p>",
        valeur: 0.5,
        unite: "Hz",
        tolerance: 0.01,
        explication: "$f_e = 10\\ \\mathrm{Hz}$, $k = 5$ : $f_a = |50{,}5 - 50| = 0{,}5\\ \\mathrm{Hz}$.",
        resume: "Repliement",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Alimentation de boucle $24\\ \\mathrm{V}$, chute série $2\\ \\mathrm{V}$, transmetteur exigeant $12\\ \\mathrm{V}$. Charge maximale au courant d'alarme de $22\\ \\mathrm{mA}$, en ohms ?</p>",
        valeur: 10 / 0.022,
        unite: "Ω",
        tolerance: 0.01,
        explication: "$R_{\\max} = (24 - 2 - 12)/0{,}022 = 454{,}5\\ \\Omega$.",
        resume: "Charge maximale",
      },
      {
        type: "qcm",
        enonce: repere(4) + "<p>Cours précédent. Une voie $4$-$20\\ \\mathrm{mA}$ réglée avec les seuils de $3{,}6$ et $21\\ \\mathrm{mA}$ lit $21{,}5\\ \\mathrm{mA}$. Que doit faire le programme ?</p>",
        options: [
          "Afficher $109{,}4\\ \\%$ de l'étendue",
          "Déclarer un défaut haut, rejeter la valeur et appliquer le repli",
          "Limiter l'affichage à $100\\ \\%$ et continuer la régulation",
          "Rien : la valeur reste sous $22\\ \\mathrm{mA}$",
        ],
        bonnes: [1],
        explication: "Au-delà de $21\\ \\mathrm{mA}$, c'est un défaut, pas une mesure : court-circuit ou alarme haute du transmetteur.",
        resume: "Défaut haut",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Le convoyeur a une constante de temps mécanique $\\tau_m = 0{,}8\\ \\mathrm{s}$. Pour un PI réglé par compensation du pôle, quelle constante de temps d'intégration $T_i$ choisir, en secondes ?</p>",
        valeur: 0.8,
        unite: "s",
        tolerance: 0.01,
        explication: "Compensation : $T_i = \\tau_m = 0{,}8\\ \\mathrm{s}$, le zéro du correcteur annule le pôle du procédé.",
        resume: "PI par compensation",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Un moteur de $400\\ \\mathrm{V}$, $50\\ \\mathrm{Hz}$ est alimenté à $30\\ \\mathrm{Hz}$ par un variateur en loi $U/f$ constante. Quelle tension lui applique-t-il, en volts ?</p>",
        valeur: 240,
        unite: "V",
        tolerance: 0.01,
        explication: "$U = 400 \\times 30/50 = 240\\ \\mathrm{V}$ : le flux, proportionnel à $U/f$, reste constant.",
        resume: "Loi U/f",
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
    titre: "Où en suis-je sur le diagnostic des chaînes de mesure ?",
  });
  if (auto) ressources.push(auto);
}
