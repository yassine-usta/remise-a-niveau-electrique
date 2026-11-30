/* ==========================================================================
   cours/securite-electrique-et-schemas-de-liaison-a-la-terre/cours.js
   Sécurité électrique et schémas de liaison à la terre : bilan des courants
   dans le tore d'un différentiel, courant de défaut et longueur maximale en
   TN et en IT, déplacement du point de la terre en IT avec point déplaçable,
   schéma vivant comparant TT, TN-S et IT sur un même défaut, exercices,
   quiz, cartes, révision espacée et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* Données de référence de la séance. */
const U0 = 230;
const RHO = 0.0225;
const OMEGA = 2 * Math.PI * 50;
const UL = 50;
const R_CORPS = 1000;
const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95];
const CALIBRES = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125];
const COURBES = [
  { nom: "B", k: 5 },
  { nom: "C", k: 10 },
  { nom: "D", k: 20 },
];
const SCHEMAS_LMAX = [
  { nom: "TN", facteur: 1, texte: "TN, un départ" },
  { nom: "IT sans neutre", facteur: Math.sqrt(3) / 2, texte: "IT, second défaut, neutre non distribué" },
  { nom: "IT avec neutre", facteur: 0.5, texte: "IT, second défaut, neutre distribué" },
];
const SENSIBILITES = [10, 30, 100, 300, 500];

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
function dessinEtapes(lignes, largeur = 680) {
  const hauteur = 30 + lignes.length * 22;
  return (
    TRAITS + ' stroke-width="1.4"><rect x="6" y="6" width="' + (largeur - 12) + '" height="' + (hauteur - 12) + '" rx="8"/></g>' +
    ECRITS + lignes.map((ligne, i) => texte(22, 32 + i * 22, ligne)).join("") + "</g>"
  );
}

function etapes(lignes, legende, largeur = 680) {
  return { viewBox: "0 0 " + largeur + " " + (30 + lignes.length * 22), dessin: dessinEtapes(lignes, largeur), legende };
}

function correctionEtapes(lignes, legende, largeur = 680) {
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
   Modèles
   -------------------------------------------------------------------------- */

/** Courant de défaut en TN par la méthode conventionnelle, en ampères. */
function idTN(section, m, longueur, facteur = 1) {
  return (facteur * 0.8 * U0 * section) / (RHO * (1 + m) * Math.max(longueur, 1e-6));
}

/** Longueur maximale protégée, en mètres. */
function lmax(section, m, ia, facteur = 1) {
  return (facteur * 0.8 * U0 * section) / (RHO * (1 + m) * ia);
}

/** Courant de premier défaut franc en IT, en ampères, capacité par phase en farads. */
function idIT(c) {
  return 3 * c * OMEGA * U0;
}

/**
 * Défaut sur une masse selon le schéma : 0 TT, 1 TN-S, 2 IT premier défaut.
 * En IT, la prise RA est en série avec la capacité équivalente 3C.
 */
function defaut(p) {
  const rph = (RHO * p.longueur) / p.section;
  const rpe = rph * p.m;
  if (p.schema === 0) {
    const id = U0 / (p.ra + p.rb + rph + rpe);
    return { rph, rpe, id, uc: p.ra * id };
  }
  if (p.schema === 1) {
    const id = (0.8 * U0) / (rph + rpe);
    return { rph, rpe, id, uc: rpe * id };
  }
  const xc = 1 / (3 * p.c * OMEGA);
  const id = U0 / Math.hypot(p.ra, xc);
  return { rph, rpe, id, uc: p.ra * id };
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
  construireDdr(racine, api);
  construireLmax(racine, api);
  construireIt(racine, api);
  construireBoucle(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(racine.querySelectorAll(".formule-cle, .encadre, #d-effets-tableau, #f-comparatif, #h-tableau, #j-tableau"), {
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
    ["#d-corps-figure svg", 2.4],
    ["#e-contacts-figure svg", 2],
    ["#e-tt-figure svg", 2.2],
    ["#e-tn-figure svg", 2.4],
    ["#e-it-figure svg", 2.4],
    ["#f-schema-principal svg", 2.8],
    ["#i-site-figure svg", 2.8],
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
      id: "c1-diviseur",
      titre: "Partage d'une tension entre deux conducteurs",
      niveau: "fondamental",
      enonce:
        "<p>Une source de $230\\ \\mathrm{V}$ alimente, en série, un conducteur aller de $0{,}1\\ \\Omega$ et un conducteur retour de $0{,}1\\ \\Omega$, reliés au bout par un court-circuit. Quelle tension, en volts, mesure-t-on entre le point milieu, au bout de la ligne, et la borne de retour de la source ?</p>",
      valeur: (230 * 0.1) / 0.2,
      unite: "V",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Tension aux bornes du conducteur retour",
      etapes: [
        { texte: "Courant : $I = 230/(0{,}1 + 0{,}1) = 1150\\ \\mathrm{A}$." },
        { texte: "Tension aux bornes du conducteur retour : $0{,}1 \\times 1150 = 115\\ \\mathrm{V}$, soit la moitié de la source." },
        { texte: "C'est le diviseur de tension : $U_2 = U\\,R_2/(R_1 + R_2)$.", note: "Ce raisonnement donne directement la tension de contact en TN : la masse est au point milieu quand phase et PE ont la même section." },
      ],
      visuelCorrection: correctionEtapes(
        ["I = 230 / (0,1 + 0,1) = 1150 A", "U(retour) = 0,1 × 1150 = 115 V", "diviseur : U2 = U × R2 / (R1 + R2) = U / 2"],
        "Deux résistances égales se partagent la tension à parts égales."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-corps",
      titre: "Courant dans un corps sous une tension de contact",
      niveau: "fondamental",
      enonce:
        "<p>On modélise le corps, entre une main et les pieds, par une résistance de $1000\\ \\Omega$. Quel courant le traverse sous une tension de contact de $50\\ \\mathrm{V}$, en milliampères ?</p>",
      valeur: 50,
      unite: "mA",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Courant dans le corps",
      etapes: [
        { texte: "Loi d'Ohm : $I = U/R = 50/1000 = 0{,}05\\ \\mathrm{A}$." },
        { texte: "Soit $50\\ \\mathrm{mA}$, au-delà du seuil de non-lâcher, d'environ $10\\ \\mathrm{mA}$." },
        { texte: "La résistance du corps diminue avec la tension et sur peau mouillée : la valeur réelle peut être plus forte.", note: "C'est pourquoi la tension limite conventionnelle tombe à $25\\ \\mathrm{V}$ dans certains locaux mouillés." },
      ],
      visuelCorrection: correctionEtapes(["I = Uc / Rcorps = 50 V / 1000 Ω", "= 0,050 A = 50 mA", "seuil de non-lâcher : environ 10 mA"], "Loi d'Ohm appliquée au corps."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-simple",
      titre: "Tension simple d'un réseau triphasé",
      niveau: "fondamental",
      enonce: "<p>La tension composée d'un réseau triphasé équilibré vaut $400\\ \\mathrm{V}$. Quelle est la tension simple, entre une phase et le neutre, en volts ?</p>",
      valeur: 400 / Math.sqrt(3),
      unite: "V",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Tension simple",
      etapes: [
        { texte: "Les tensions composées sont $\\sqrt3$ fois plus grandes que les tensions simples : $V = U/\\sqrt3$." },
        { texte: "$V = 400/1{,}732 = 230{,}9\\ \\mathrm{V}$, arrondi à la valeur nominale de $230\\ \\mathrm{V}$." },
        { texte: "Inversement, une phase saine d'un réseau IT en premier défaut franc se trouve à $\\sqrt3 \\times 230 = 398\\ \\mathrm{V}$ de la terre.", note: "Cette remarque reviendra dans l'étude du schéma IT." },
      ],
      visuelCorrection: correctionEtapes(["V = U / √3", "= 400 / 1,732", "= 230,9 V"], "Tension simple et tension composée."),
    })
  );
}

/* --------------------------------------------------------------------------
   E. Différentiel : tore animé, curseurs, tracé et valeurs
   -------------------------------------------------------------------------- */

function construireDdr(racine, api) {
  const conteneur = racine.querySelector("#e-ddr-vivant");
  if (!conteneur) return;
  const etat = { charge: 10, fuite: 20, personne: 0, sens: 1, t: 0.005 };

  const svg = svgEl("svg", {
    viewBox: "0 0 760 300",
    role: "img",
    "aria-label": "Différentiel : phase et neutre traversent un tore ; charge à droite ; fuite vers la terre et personne entre phase et neutre en aval du tore ; flèches proportionnelles aux courants instantanés",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-dd-fl") + "</defs>" + TRAITS + ' stroke-width="1.7">';
  d += '<rect x="20" y="60" width="90" height="120" rx="8"/>';
  d += '<path d="M110 90H680V118M110 150H680V142"/>';
  d += '<rect x="660" y="118" width="40" height="24" rx="4"/>';
  d += '<path d="M500 90V200M488 200H512M492 206H508M496 212H504"/>';
  d += '<rect x="492" y="150" width="16" height="32" rx="2" fill="none"/>';
  d += '<path d="M590 90V108M590 132V150" stroke-dasharray="4 3"/>';
  d += '<path d="M240 214H300" stroke-width="1.2"/>';
  d += "</g>" + ECRITS;
  d += texte(30, 52, "source") + texte(36, 118, "230 V") + texte(118, 84, "phase L") + texte(118, 170, "neutre N");
  d += texte(656, 110, "charge");
  d += texte(516, 172, "fuite") + texte(516, 186, "vers la terre");
  d += texte(598, 124, "personne");
  d += texte(196, 240, "tore et relais");
  d += "</g>";
  decor.innerHTML = d;
  const tore = svgEl("ellipse", { cx: "270", cy: "120", rx: "26", ry: "62", fill: "none", stroke: "currentColor", "stroke-width": "3" });
  const relais = svgEl("rect", { x: "240", y: "200", width: "60", height: "28", rx: "5", fill: "none", stroke: "currentColor", "stroke-width": "1.6" });
  const fleches = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "2.6", "stroke-linecap": "round" });
  const flPhase = svgEl("path", { "marker-end": "url(#e-dd-fl)" });
  const flNeutre = svgEl("path", { "marker-end": "url(#e-dd-fl)" });
  const flFuite = svgEl("path", { "marker-end": "url(#e-dd-fl)", "stroke-width": "2" });
  const flPers = svgEl("path", { "marker-end": "url(#e-dd-fl)", "stroke-width": "2", "stroke-dasharray": "4 3" });
  fleches.append(flPhase, flNeutre, flFuite, flPers);
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, tore, relais, fleches, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function instantanes(t) {
    const s = Math.sin(OMEGA * t);
    const ic = Math.SQRT2 * etat.charge * s;
    const ifu = Math.SQRT2 * (etat.fuite / 1000) * s;
    const ip = Math.SQRT2 * (etat.personne / 1000) * s;
    return { iph: ic + ifu + ip, iretour: ic + ip, ifu, ip, somme: ifu };
  }

  function idn() {
    return SENSIBILITES[etat.sens];
  }

  function verdict() {
    const seuil = idn();
    if (etat.fuite >= seuil) return "déclenchement certain : la fuite atteint IΔn";
    if (etat.fuite >= seuil / 2) return "zone d'incertitude : déclenchement possible entre IΔn/2 et IΔn";
    return "pas de déclenchement : fuite inférieure à IΔn/2";
  }

  function fleche(element, x, y, longueur, vertical = false) {
    if (Math.abs(longueur) < 2) {
      element.setAttribute("d", "");
      return;
    }
    element.setAttribute("d", vertical ? "M" + x + " " + y + "V" + (y + longueur).toFixed(1) : "M" + x + " " + y + "H" + (x + longueur).toFixed(1));
  }

  function rendreSchema() {
    const v = instantanes(etat.t);
    const echelle = 90 / (Math.SQRT2 * Math.max(etat.charge + etat.personne / 1000, 1));
    fleche(flPhase, 380, 90, v.iph * echelle);
    fleche(flNeutre, 380, 150, -v.iretour * echelle);
    const echelleFuite = 40 / (Math.SQRT2 * 500 / 1000);
    fleche(flFuite, 486, 104, Math.max(-40, Math.min(40, v.ifu * echelleFuite)), true);
    fleche(flPers, 576, 98, etat.personne > 0 ? Math.max(-30, Math.min(30, (v.ip / (Math.SQRT2 * 0.5)) * 30)) : 0, true);
    const crete = Math.SQRT2 * idn() / 1000;
    const aimantation = Math.min(1, Math.abs(v.somme) / crete);
    tore.setAttribute("stroke-width", (3 + 5 * aimantation).toFixed(1));
    const declenche = etat.fuite >= idn();
    relais.setAttribute("stroke-dasharray", declenche ? "" : "4 3");
    etiquettes.innerHTML =
      texte(330, 76, "iL = " + nb(api, v.iph, 2) + " A") +
      texte(330, 176, "iN = " + nb(api, v.iretour, 2) + " A") +
      texte(196, 264, "somme = " + nb(api, v.somme * 1000, 1) + " mA") +
      texte(196, 282, declenche ? "relais : déclenché" : "relais : repos") +
      texte(360, 230, "t = " + nb(api, etat.t * 1000, 1) + " ms");
  }

  const valeurs = api.sim.valeurs("#e-ddr-valeurs", [
    { id: "somme", libelle: "Somme efficace vue par le tore", format: (v) => v },
    { id: "seuil", libelle: "Sensibilité IΔn", format: (v) => v },
    { id: "personne", libelle: "Courant dans la personne entre phase et neutre", format: (v) => v },
    { id: "verdict", libelle: "Comportement du différentiel", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const trace = api.sim.traceur("#e-ddr-trace", {
    titre: "Courants de ligne et somme vue par le tore",
    xTitre: "temps",
    xUnite: "ms",
    yTitre: "courant de ligne en A, somme en mA",
    xMin: 0,
    xMax: 40,
    yMin: -20,
    yMax: 20,
    ratio: 0.42,
    series: [
      { id: "iph", nom: "courant de phase, en A", epaisseur: 2.4, couleur: "serie-1" },
      { id: "iret", nom: "courant de retour par le neutre, en A", epaisseur: 1.4, couleur: "serie-3" },
      { id: "somme", nom: "somme vue par le tore, en mA", epaisseur: 2.2, couleur: "serie-5" },
    ],
    surDessin({ c, repere: r, couleurs }) {
      const crete = Math.SQRT2 * idn();
      ligneH(c, r, couleurs, crete, "+ crête de IΔn", [7, 5]);
      ligneH(c, r, couleurs, -crete, "- crête de IΔn", [7, 5]);
      ligneV(c, r, couleurs, etat.t * 1000, [2, 3], "instant affiché", true);
    },
  });
  if (trace) ressources.push(trace);

  function rendre() {
    const crete = Math.max(Math.SQRT2 * (etat.charge + etat.personne / 1000), Math.SQRT2 * Math.max(etat.fuite, idn())) * 1.15;
    if (trace) {
      trace.definirPlage({ yMin: -crete, yMax: crete });
      trace.definirFonction("iph", (tms) => instantanes(tms / 1000).iph);
      trace.definirFonction("iret", (tms) => instantanes(tms / 1000).iretour);
      trace.definirFonction("somme", (tms) => instantanes(tms / 1000).somme * 1000);
    }
    rendreSchema();
    if (valeurs) {
      valeurs.maj({
        somme: nb(api, etat.fuite, 1) + " mA, indépendante de la charge de " + nb(api, etat.charge, 1) + " A",
        seuil: idn() + " mA",
        personne: etat.personne > 0 ? nb(api, etat.personne, 0) + " mA, entre et sort par le tore : invisible" : "aucune",
        verdict: verdict(),
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-ddr-curseurs",
    [
      { id: "charge", libelle: "Courant de la charge", min: 0, max: 32, pas: 0.5, valeur: etat.charge, unite: "A", chiffres: 1 },
      { id: "fuite", libelle: "Fuite vers la terre", min: 0, max: 500, pas: 1, valeur: etat.fuite, unite: "mA" },
      { id: "personne", libelle: "Personne entre phase et neutre, isolée du sol", min: 0, max: 200, pas: 1, valeur: etat.personne, unite: "mA" },
      { id: "sens", libelle: "Sensibilité IΔn", min: 0, max: SENSIBILITES.length - 1, pas: 1, valeur: etat.sens, format: (v) => SENSIBILITES[Math.round(v)] + " mA" },
    ],
    (v) => {
      etat.charge = v.charge;
      etat.fuite = v.fuite;
      etat.personne = v.personne;
      etat.sens = Math.round(v.sens);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-ddr-lecteur", {
    de: 0,
    a: 0.04,
    duree: 8,
    boucle: true,
    auto: false,
    libelle: "Avance du temps sur deux périodes",
    rappel: (t) => {
      etat.t = t;
      rendreSchema();
      if (trace) trace.rafraichir();
    },
  });
  if (lecteur) ressources.push(lecteur);

  /* Instant de départ choisi près d'une crête, pour que les flèches soient visibles avant toute lecture. */
  etat.t = 0.005;
  if (lecteur && typeof lecteur.suivre === "function") lecteur.suivre(etat.t);
  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.6 }));
}

/* --------------------------------------------------------------------------
   E. Longueur maximale en TN et au second défaut IT
   -------------------------------------------------------------------------- */

function construireLmax(racine, api) {
  if (!racine.querySelector("#e-lmax-trace")) return;
  const etat = { sec: 1, cal: 2, m: 1, courbe: 1, schema: 0 };

  function p() {
    const section = SECTIONS[etat.sec];
    const calibre = CALIBRES[etat.cal];
    const sch = SCHEMAS_LMAX[etat.schema];
    return { section, calibre, sch, facteur: sch.facteur };
  }

  const trace = api.sim.traceur("#e-lmax-trace", {
    titre: "Courant de défaut et seuils de déclenchement",
    xTitre: "longueur du départ",
    xUnite: "m",
    yTitre: "courant de défaut",
    yUnite: "A",
    xMin: 1,
    xMax: 150,
    yMin: 0,
    yMax: 500,
    ratio: 0.45,
    series: [{ id: "id", nom: "courant de défaut, méthode conventionnelle", epaisseur: 2.8, couleur: "serie-1" }],
    surDessin({ c, repere: r, couleurs }) {
      const q = p();
      COURBES.forEach((courbe, i) => {
        const ia = courbe.k * q.calibre;
        const choisie = i === etat.courbe;
        ligneH(c, r, couleurs, ia, "courbe " + courbe.nom + " : " + ia + " A", choisie ? [] : [7, 5], choisie ? 1.8 : 1.2, true);
        const l = lmax(q.section, etat.m, ia, q.facteur);
        ligneV(c, r, couleurs, l, [1, 3], choisie ? "Lmax " + courbe.nom + " = " + nb(api, l, 1) + " m" : null, false);
      });
    },
  });
  if (trace) ressources.push(trace);

  const valeurs = api.sim.valeurs("#e-lmax-valeurs", [
    { id: "schema", libelle: "Schéma étudié", format: (v) => v },
    { id: "lb", libelle: "Longueur maximale en courbe B, Ia = 5 In", format: (v) => v },
    { id: "lc", libelle: "Longueur maximale en courbe C, Ia = 10 In", format: (v) => v },
    { id: "ld", libelle: "Longueur maximale en courbe D, Ia = 20 In", format: (v) => v },
    { id: "uc", libelle: "Tension de contact sur la masse en défaut", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const q = p();
    const lB = lmax(q.section, etat.m, 5 * q.calibre, q.facteur);
    const xMax = Math.max(20, Math.ceil((lB * 1.35) / 10) * 10);
    if (trace) {
      trace.definirPlage({ xMin: 1, xMax, yMin: 0, yMax: 20 * q.calibre * 1.5 });
      trace.definirFonction("id", (l) => idTN(q.section, etat.m, l, q.facteur));
    }
    const ucTN = (0.8 * U0 * etat.m) / (1 + etat.m);
    const uc = etat.schema === 0 ? ucTN : etat.schema === 1 ? (ucTN * Math.sqrt(3)) / 2 : ucTN / 2;
    if (valeurs) {
      valeurs.maj({
        schema: q.sch.texte + ", " + nb(api, q.section, 1) + " mm², m = " + nb(api, etat.m, 2) + ", " + q.calibre + " A",
        lb: nb(api, lB, 1) + " m",
        lc: nb(api, lmax(q.section, etat.m, 10 * q.calibre, q.facteur), 1) + " m",
        ld: nb(api, lmax(q.section, etat.m, 20 * q.calibre, q.facteur), 1) + " m",
        uc: nb(api, uc, 1) + " V, indépendante de la longueur",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-lmax-curseurs",
    [
      { id: "sec", libelle: "Section de phase S<sub>ph</sub>", min: 0, max: SECTIONS.length - 1, pas: 1, valeur: etat.sec, format: (v) => nb(api, SECTIONS[Math.round(v)], 1) + " mm²" },
      { id: "cal", libelle: "Calibre du disjoncteur I<sub>n</sub>", min: 0, max: CALIBRES.length - 1, pas: 1, valeur: etat.cal, format: (v) => CALIBRES[Math.round(v)] + " A" },
      { id: "m", libelle: "Rapport m = S<sub>ph</sub>/S<sub>PE</sub>", min: 1, max: 4, pas: 0.05, valeur: etat.m, chiffres: 2 },
      { id: "courbe", libelle: "Courbe du disjoncteur", min: 0, max: 2, pas: 1, valeur: etat.courbe, format: (v) => "courbe " + COURBES[Math.round(v)].nom },
      { id: "schema", libelle: "Schéma", min: 0, max: 2, pas: 1, valeur: etat.schema, format: (v) => SCHEMAS_LMAX[Math.round(v)].nom },
    ],
    (v) => {
      etat.sec = Math.round(v.sec);
      etat.cal = Math.round(v.cal);
      etat.m = v.m;
      etat.courbe = Math.round(v.courbe);
      etat.schema = Math.round(v.schema);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  rendre();
}

/* --------------------------------------------------------------------------
   E. IT : déplacement du point de la terre, point déplaçable et lecteur
   -------------------------------------------------------------------------- */

function construireIt(racine, api) {
  const conteneur = racine.querySelector("#e-it-vivant");
  if (!conteneur) return;
  const etat = { u: 3, c: 1.2, ra: 30 };
  const N = { x: 250, y: 215 };
  const K = 150 / 230;

  /* Point du plan de Fresnel, en volts, vers l'écran ; axe imaginaire vers le haut. */
  const P = (re, im) => ({ x: N.x + K * re, y: N.y - K * im });
  const PHASES = [90, -30, 210].map((deg) => ({ re: 230 * Math.cos((deg * Math.PI) / 180), im: 230 * Math.sin((deg * Math.PI) / 180) }));

  function rf(u) {
    return Math.pow(10, 6 - u);
  }

  /* VT / V1 = 1 / (1 + j x), x = 3 C omega Rf. */
  function pointTerre(u) {
    const x = 3 * etat.c * 1e-6 * OMEGA * rf(u);
    const den = 1 + x * x;
    const a = 1 / den;
    const b = -x / den;
    const v1 = PHASES[0];
    return { re: a * v1.re - b * v1.im, im: a * v1.im + b * v1.re, x };
  }

  const svg = svgEl("svg", {
    viewBox: "0 0 760 400",
    role: "img",
    "aria-label": "Plan de Fresnel d'un réseau IT : tensions simples issues du neutre, point de la terre déplaçable sur un demi-cercle, tensions des phases par rapport à la terre",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-it-v") + "</defs>" + TRAITS + ' stroke-width="1.2" opacity="0.5">';
  d += '<path d="M60 ' + N.y + 'H470M' + N.x + ' 380V40" stroke-dasharray="2 4"/>';
  d += '<circle cx="' + N.x + '" cy="' + N.y + '" r="150" stroke-dasharray="2 5"/>';
  d += "</g>" + TRAITS + ' stroke-width="1.6">';
  for (const ph of PHASES) {
    const q = P(ph.re, ph.im);
    d += '<path d="M' + N.x + " " + N.y + "L" + q.x.toFixed(1) + " " + q.y.toFixed(1) + '" marker-end="url(#e-it-v)"/>';
  }
  const pts = [];
  for (let i = 0; i <= 60; i += 1) {
    const ang = Math.PI / 2 - (Math.PI * i) / 60;
    const q = P(115 * Math.cos(ang), 115 + 115 * Math.sin(ang));
    pts.push(q.x.toFixed(1) + "," + q.y.toFixed(1));
  }
  d += '<polyline points="' + pts.join(" ") + '" stroke-dasharray="3 4" stroke-width="1.4"/>';
  d += "</g>" + ECRITS;
  const q1 = P(PHASES[0].re, PHASES[0].im);
  const q2 = P(PHASES[1].re, PHASES[1].im);
  const q3 = P(PHASES[2].re, PHASES[2].im);
  d += texte(q1.x - 30, q1.y - 8, "V1") + texte(q2.x + 8, q2.y + 16, "V2") + texte(q3.x - 30, q3.y + 16, "V3");
  d += texte(N.x - 22, N.y + 18, "N");
  d += texte(N.x + 82, N.y - 168, "lieu du point T");
  d += texte(500, 60, "flèches minces : V1, V2, V3");
  d += texte(500, 78, "depuis le neutre N");
  d += texte(500, 104, "flèches épaisses : tensions");
  d += texte(500, 122, "des phases par rapport");
  d += texte(500, 140, "à la terre, depuis T");
  d += "</g>";
  decor.innerHTML = d;
  const vecteurs = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "3.2", "stroke-linecap": "round" });
  const vt = [0, 1, 2].map(() => svgEl("path", { "marker-end": "url(#e-it-v)" }));
  vecteurs.append(...vt);
  const deplacement = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-dasharray": "6 4" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(decor, deplacement, vecteurs, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  const valeurs = api.sim.valeurs("#e-it-valeurs", [
    { id: "rf", libelle: "Résistance du défaut Rf", format: (v) => v },
    { id: "x", libelle: "Rapport 3 C ω Rf", format: (v) => v },
    { id: "vt", libelle: "Déplacement du point de la terre |VT|", format: (v) => v },
    { id: "v", libelle: "Tensions des phases par rapport à la terre", format: (v) => v },
    { id: "id", libelle: "Courant de défaut", format: (v) => v },
    { id: "uc", libelle: "Tension de contact RA × Id", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  let poignee = null;
  let lecteur = null;
  let synchro = false;

  function texteRf(r) {
    if (r >= 1e6) return nb(api, r / 1e6, 2) + " MΩ";
    if (r >= 1e3) return nb(api, r / 1e3, r >= 1e5 ? 0 : 2) + " kΩ";
    return nb(api, r, r >= 100 ? 0 : 2) + " Ω";
  }

  function rendre() {
    const t = pointTerre(etat.u);
    const qT = P(t.re, t.im);
    const mods = [];
    PHASES.forEach((ph, i) => {
      const q = P(ph.re, ph.im);
      vt[i].setAttribute("d", "M" + qT.x.toFixed(1) + " " + qT.y.toFixed(1) + "L" + q.x.toFixed(1) + " " + q.y.toFixed(1));
      mods.push(Math.hypot(ph.re - t.re, ph.im - t.im));
    });
    deplacement.setAttribute("d", "M" + N.x + " " + N.y + "L" + qT.x.toFixed(1) + " " + qT.y.toFixed(1));
    const vtMod = Math.hypot(t.re, t.im);
    const id = 3 * etat.c * 1e-6 * OMEGA * vtMod;
    etiquettes.innerHTML =
      texte(qT.x + 10, qT.y + 4, "T") +
      texte(40, 372, "Rf = " + texteRf(rf(etat.u)) + "   Id = " + nb(api, id * 1000, 1) + " mA   |V2T| = " + nb(api, mods[1], 0) + " V");
    if (valeurs) {
      valeurs.maj({
        rf: texteRf(rf(etat.u)),
        x: nb(api, t.x, t.x < 10 ? 3 : 1),
        vt: nb(api, vtMod, 1) + " V",
        v: "V1T = " + nb(api, mods[0], 1) + " V, V2T = " + nb(api, mods[1], 1) + " V, V3T = " + nb(api, mods[2], 1) + " V",
        id: nb(api, id * 1000, 1) + " mA, plafond 3CωV = " + nb(api, idIT(etat.c * 1e-6) * 1000, 1) + " mA",
        uc: nb(api, etat.ra * id, 2) + " V" + (etat.ra * id <= UL ? ", sous UL : pas de coupure, alarme du CPI" : ", au-dessus de UL"),
      });
    }
  }

  function appliquer(u, source) {
    if (synchro) return;
    synchro = true;
    etat.u = Math.min(6, Math.max(0, Number(u)));
    rendre();
    if (source !== "poignee" && poignee) poignee.set(etat.u, false);
    if (source !== "lecteur" && lecteur && typeof lecteur.suivre === "function") lecteur.suivre(etat.u);
    synchro = false;
  }

  function creerPoignee() {
    if (poignee) {
      poignee.detruire();
      const i = ressources.indexOf(poignee);
      if (i >= 0) ressources.splice(i, 1);
    }
    poignee = api.sim.poignee(conteneur, {
      type: "courbe",
      courbe: (s) => {
        const t = pointTerre(s * 6);
        return P(t.re, t.im);
      },
      min: 0,
      max: 6,
      pas: 0.02,
      valeur: etat.u,
      echantillons: 360,
      libelle: "Point de la terre T, réglé par la résistance du défaut",
      diffuserAuDepart: false,
      format: (m) => "Rf = " + texteRf(rf(typeof m === "number" ? m : m.valeur)),
      rappel(m) {
        appliquer(typeof m === "number" ? m : m.valeur, "poignee");
      },
    });
    if (poignee) ressources.push(poignee);
  }

  const curseurs = api.sim.curseurs(
    "#e-it-curseurs",
    [
      { id: "c", libelle: "Capacité de chaque phase par rapport à la terre", min: 0.1, max: 10, pas: 0.1, valeur: etat.c, unite: "µF", chiffres: 1 },
      { id: "ra", libelle: "Résistance de la prise de terre des masses R<sub>A</sub>", min: 1, max: 200, pas: 1, valeur: etat.ra, unite: "Ω" },
    ],
    (v) => {
      const changeC = v.c !== etat.c;
      etat.c = v.c;
      etat.ra = v.ra;
      rendre();
      if (changeC && poignee) poignee.set(etat.u, false);
    }
  );
  if (curseurs) ressources.push(curseurs);

  creerPoignee();

  lecteur = api.sim.lecteur("#e-it-lecteur", {
    de: 0,
    a: 6,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Balayage de la résistance de défaut de 1 MΩ à 1 Ω",
    rappel: (u) => appliquer(u, "lecteur"),
  });
  if (lecteur) ressources.push(lecteur);

  /* Le lecteur diffuse sa valeur de départ : on rétablit ensuite le point initial, Rf = 1 kΩ. */
  appliquer(3, null);
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.6 }));
}

/* --------------------------------------------------------------------------
   E. Schéma vivant : TT, TN-S et IT sur un même défaut
   -------------------------------------------------------------------------- */

function construireBoucle(racine, api) {
  const conteneur = racine.querySelector("#e-boucle-vivant");
  if (!conteneur) return;
  const etat = { schema: 1, longueur: 55, ra: 30, rb: 10, sec: 4, m: 1, c: 1.2, ia: 624, decalage: 0, dernier: 0 };
  const NOMS = ["TT", "TN-S", "IT, premier défaut"];
  const X0 = 150;
  const X1 = 590;
  const LMAXG = 200;

  const CHEMINS = [
    [[120, 60], [700, 60], [700, 180], [700, 215], [765, 215], [765, 360], [90, 360], [90, 200]],
    [[120, 60], [700, 60], [700, 180], [700, 250], [700, 270], [90, 270], [90, 200]],
    [[120, 60], [700, 60], [700, 180], [700, 215], [765, 215], [765, 360], [450, 360], [450, 90], [120, 90]],
  ];

  const svg = svgEl("svg", {
    viewBox: "0 0 790 400",
    role: "img",
    "aria-label": "Schéma vivant : source, phases L1 L2 L3 et neutre, masse en défaut sur L1 touchée par une personne, prises de terre RA et RB, conducteur de protection vers le neutre, CPI et capacités du réseau ; chemin du courant de défaut surligné selon le schéma choisi",
  });
  const fond = svgEl("g");
  let f = "<defs>" + marqueur("e-bo-fl") + "</defs>";
  f += TRAITS + ' stroke-width="1.6">';
  f += '<rect x="20" y="40" width="100" height="160" rx="8"/>';
  f += '<path d="M120 60H700M120 90H620V180M120 120H640V180M120 150H660V180"/>';
  f += '<path d="M700 60V170l-8 5 16 5-16 5 8 5" stroke-width="1.5"/>';
  f += '<rect x="600" y="180" width="140" height="70" rx="6" stroke-width="2.6"/>';
  f += '<circle cx="545" cy="236" r="11"/><path d="M545 247V300M545 300L532 358M545 300L558 358M545 262L600 226"/>';
  f += '<path d="M14 360H776" stroke-width="2"/>';
  let h = "";
  for (let x = 24; x < 776; x += 34) h += "M" + x + " 360l-9 11";
  f += '<path d="' + h + '" stroke-width="1"/>';
  f += '<path d="M' + X0 + ' 22H' + X1 + '" stroke-width="1.2"/>';
  for (let l = 0; l <= LMAXG; l += 25) {
    const x = X0 + ((X1 - X0) * l) / LMAXG;
    f += '<path d="M' + x.toFixed(1) + " " + (l % 50 === 0 ? 16 : 19) + 'V22" stroke-width="1.1"/>';
  }
  f += "</g>" + ECRITS;
  f += texte(28, 34, "source") + texte(30, 112, "230/400 V") + texte(30, 128, "Dyn11");
  f += texte(126, 54, "L1") + texte(126, 84, "L2") + texte(126, 114, "L3") + texte(126, 144, "N");
  f += texte(708, 120, "défaut") + texte(708, 136, "sur L1");
  f += texte(612, 222, "masse");
  f += texte(500, 384, "personne, Rcorps 1000 Ω");
  f += texte(20, 392, "terre lointaine : 0 V");
  f += texte(X1 + 8, 26, "200 m") + texte(X0 - 18, 26, "0");
  f += "</g>";
  fond.innerHTML = f;

  const grpRB = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "1.6" });
  grpRB.innerHTML = '<path d="M90 200V300M90 336V360"/><rect x="82" y="300" width="16" height="36" rx="2"/>' + ECRITS + texte(102, 324, "RB") + "</g>";
  const grpCPI = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "1.6" });
  grpCPI.innerHTML = '<path d="M60 200V240M60 272V360"/><rect x="38" y="240" width="44" height="32" rx="5"/>' + ECRITS + texte(43, 261, "CPI") + "</g>";
  const grpPE = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-dasharray": "9 4" });
  grpPE.innerHTML = '<path d="M700 250V270H90V200"/>' + ECRITS.replace('font-size="12"', 'font-size="12" stroke-dasharray="none"') + texte(300, 264, "PE vers le point neutre") + "</g>";
  const grpRA = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "1.6" });
  grpRA.innerHTML = '<path d="M740 215H765V290M765 326V360"/><rect x="757" y="290" width="16" height="36" rx="2"/>' + ECRITS + texte(733, 346, "RA") + "</g>";
  const grpC = svgEl("g", { fill: "none", stroke: "currentColor", "stroke-width": "1.5" });
  let cc = "";
  [[420, 60], [450, 90], [480, 120]].forEach(([x, y]) => {
    cc += '<path d="M' + x + " " + y + "V306M" + (x - 9) + " 306H" + (x + 9) + "M" + (x - 9) + " 314H" + (x + 9) + "M" + x + ' 314V360"/>';
  });
  grpC.innerHTML = cc + ECRITS + texte(492, 314, "C") + "</g>";

  const chemin = svgEl("polyline", { fill: "none", stroke: "currentColor", "stroke-width": "7", "stroke-linejoin": "round", "stroke-linecap": "round", opacity: "0.22" });
  const points = svgEl("g", { fill: "currentColor", stroke: "none" });
  const NB = 14;
  const disques = [];
  for (let i = 0; i < NB; i += 1) {
    const cercle = svgEl("circle", { r: "4" });
    disques.push(cercle);
    points.appendChild(cercle);
  }
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(fond, grpC, grpRB, grpCPI, grpPE, grpRA, chemin, points, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function segments(liste) {
    const segs = [];
    let total = 0;
    for (let i = 1; i < liste.length; i += 1) {
      const l = Math.hypot(liste[i][0] - liste[i - 1][0], liste[i][1] - liste[i - 1][1]);
      segs.push({ a: liste[i - 1], b: liste[i], l, debut: total });
      total += l;
    }
    return { segs, total };
  }

  function pointA(geo, s) {
    let d = ((s % geo.total) + geo.total) % geo.total;
    for (const seg of geo.segs) {
      if (d <= seg.l) {
        const r = seg.l ? d / seg.l : 0;
        return [seg.a[0] + (seg.b[0] - seg.a[0]) * r, seg.a[1] + (seg.b[1] - seg.a[1]) * r];
      }
      d -= seg.l;
    }
    return geo.segs[geo.segs.length - 1].b;
  }

  function parametres() {
    return { schema: etat.schema, longueur: etat.longueur, section: SECTIONS[etat.sec], m: etat.m, ra: etat.ra, rb: etat.rb, c: etat.c * 1e-6 };
  }

  function placerDisques() {
    const geo = segments(CHEMINS[etat.schema]);
    for (let k = 0; k < NB; k += 1) {
      const [x, y] = pointA(geo, etat.decalage + (k * geo.total) / NB);
      disques[k].setAttribute("cx", x.toFixed(1));
      disques[k].setAttribute("cy", y.toFixed(1));
    }
  }

  const valeurs = api.sim.valeurs("#e-boucle-valeurs", [
    { id: "schema", libelle: "Schéma", format: (v) => v },
    { id: "boucle", libelle: "Résistances du départ Rph et RPE", format: (v) => v },
    { id: "id", libelle: "Courant de défaut", format: (v) => v },
    { id: "uc", libelle: "Tension de contact", format: (v) => v },
    { id: "ib", libelle: "Courant dans le corps, environ Uc / 1000 Ω", format: (v) => v },
    { id: "verdict", libelle: "Protection", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function texteCourant(i) {
    return i >= 1 ? nb(api, i, i >= 100 ? 0 : 2) + " A" : nb(api, i * 1000, 1) + " mA";
  }

  function verdict(r) {
    const q = parametres();
    if (etat.schema === 0) {
      return "le disjoncteur ne voit que " + texteCourant(r.id) + " ; différentiel exigé, IΔn ≤ UL/RA = " + texteCourant(UL / etat.ra);
    }
    if (etat.schema === 1) {
      const l = lmax(q.section, q.m, etat.ia);
      return r.id >= etat.ia
        ? "Id ≥ Ia = " + etat.ia + " A : coupure par le magnétique ; Lmax = " + nb(api, l, 1) + " m"
        : "Id < Ia = " + etat.ia + " A : coupure non garantie, longueur au-delà de Lmax = " + nb(api, l, 1) + " m";
    }
    return r.uc <= UL ? "Uc ≤ UL : pas de coupure, alarme du CPI, défaut à rechercher" : "Uc > UL : capacité trop forte, coupure ou réduction nécessaire";
  }

  function rendre() {
    const q = parametres();
    const r = defaut(q);
    const actif = (el, oui) => el.setAttribute("opacity", oui ? "1" : "0.16");
    actif(grpRB, etat.schema !== 2);
    actif(grpCPI, etat.schema === 2);
    actif(grpPE, etat.schema === 1);
    actif(grpRA, etat.schema !== 1);
    actif(grpC, etat.schema === 2);
    chemin.setAttribute("points", CHEMINS[etat.schema].map((pt) => pt.join(",")).join(" "));
    placerDisques();
    etiquettes.innerHTML =
      texte(250, 44, "longueur du départ : " + nb(api, etat.longueur, 0) + " m") +
      texte(200, 212, NOMS[etat.schema]) +
      texte(200, 230, "Id = " + texteCourant(r.id)) +
      texte(612, 242, "Uc = " + nb(api, r.uc, 1) + " V");
    if (valeurs) {
      valeurs.maj({
        schema: NOMS[etat.schema],
        boucle: nb(api, r.rph * 1000, 1) + " mΩ et " + nb(api, r.rpe * 1000, 1) + " mΩ",
        id: texteCourant(r.id),
        uc: nb(api, r.uc, 1) + " V" + (r.uc > UL ? ", au-dessus de UL = 50 V" : ", sous UL = 50 V"),
        ib: nb(api, (r.uc / R_CORPS) * 1000, 1) + " mA",
        verdict: verdict(r),
      });
    }
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: X0 + ((X1 - X0) * 5) / LMAXG, y: 22 },
    a: { x: X1, y: 22 },
    min: 5,
    max: LMAXG,
    pas: 1,
    valeur: etat.longueur,
    unite: "m",
    libelle: "Longueur du départ",
    diffuserAuDepart: false,
    format: (m) => nb(api, typeof m === "number" ? m : m.valeur, 0) + " m",
    rappel(m) {
      etat.longueur = typeof m === "number" ? m : m.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-boucle-curseurs",
    [
      { id: "schema", libelle: "Schéma de liaison à la terre", min: 0, max: 2, pas: 1, valeur: etat.schema, format: (v) => NOMS[Math.round(v)] },
      { id: "ra", libelle: "Prise de terre des masses R<sub>A</sub>", min: 1, max: 200, pas: 1, valeur: etat.ra, unite: "Ω" },
      { id: "rb", libelle: "Prise de terre du neutre R<sub>B</sub>", min: 1, max: 50, pas: 0.5, valeur: etat.rb, unite: "Ω", chiffres: 1 },
      { id: "sec", libelle: "Section de phase", min: 0, max: SECTIONS.length - 1, pas: 1, valeur: etat.sec, format: (v) => nb(api, SECTIONS[Math.round(v)], 1) + " mm²" },
      { id: "m", libelle: "Rapport m = S<sub>ph</sub>/S<sub>PE</sub>", min: 1, max: 3, pas: 0.05, valeur: etat.m, chiffres: 2 },
      { id: "c", libelle: "Capacité de chaque phase par rapport à la terre", min: 0.1, max: 10, pas: 0.1, valeur: etat.c, unite: "µF", chiffres: 1 },
      { id: "ia", libelle: "Seuil Ia de la protection, en TN", min: 50, max: 2000, pas: 1, valeur: etat.ia, unite: "A" },
    ],
    (v) => {
      etat.schema = Math.round(v.schema);
      etat.ra = v.ra;
      etat.rb = v.rb;
      etat.sec = Math.round(v.sec);
      etat.m = v.m;
      etat.c = v.c;
      etat.ia = v.ia;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-boucle-lecteur", {
    de: 0,
    a: 1,
    duree: 4,
    boucle: true,
    auto: false,
    libelle: "Circulation du courant de défaut",
    rappel: (t) => {
      let delta = t - etat.dernier;
      if (delta < 0) delta += 1;
      if (delta > 0.5) delta = 0;
      etat.dernier = t;
      const r = defaut(parametres());
      const vitesse = 0.25 + 0.75 * Math.min(1, Math.max(0, Math.log10(r.id / 0.01) / 5));
      etat.decalage += delta * vitesse * 900;
      placerDisques();
    },
  });
  if (lecteur) ressources.push(lecteur);

  rendre();
  ressources.push(api.dessiner(fond, { declencheur: conteneur, duree: 1.8 }));
}

/* --------------------------------------------------------------------------
   K. Exercices
   -------------------------------------------------------------------------- */

/** Installation TN-C-S avec deux tableaux, pour le diagnostic. */
function dessinDiagnostic() {
  let d = "<defs>" + marqueur("k-di-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  d += '<rect x="20" y="30" width="80" height="120" rx="8"/>';
  d += '<path d="M100 50H200M100 70H200M100 90H200"/>';
  d += '<path d="M100 120H180" stroke-width="2.6"/>';
  d += '<rect x="200" y="20" width="150" height="160" rx="8" stroke-dasharray="8 5"/>';
  d += '<path d="M180 120H230V105M230 120V140"/>';
  d += '<path d="M230 105H350M230 140H350" stroke-width="1.4"/>';
  d += '<path d="M200 50H350M200 70H350M200 90H350"/>';
  d += '<ellipse cx="300" cy="90" rx="10" ry="40" stroke-width="2.2"/>';
  d += '<path d="M350 50H500M350 70H500M350 90H500M350 105H500M350 140H500" />';
  d += '<rect x="500" y="20" width="150" height="160" rx="8" stroke-dasharray="8 5"/>';
  d += '<path d="M500 50H700M500 70H700M500 90H700M500 105H700M500 140H700"/>';
  d += '<path d="M580 105V140" stroke-width="2.4"/>';
  d += '<rect x="700" y="40" width="110" height="120" rx="6" stroke-width="2.2"/>';
  d += '<path d="M230 140V210M218 210H242M222 216H238M226 222H234"/>';
  d += '<path d="M420 156H380" marker-end="url(#k-di-fl)" stroke-width="1.6"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(28, 22, "transformateur") + texte(110, 114, "PEN");
  d += texte(206, 196, "tableau général") + texte(240, 236, "liaison N-PE et terre");
  d += texte(264, 16, "différentiel 300 mA");
  d += texte(356, 100, "N") + texte(356, 135, "PE");
  d += texte(506, 196, "tableau divisionnaire");
  d += texte(586, 126, "pont N-PE");
  d += texte(712, 70, "machines") + texte(712, 86, "de l'atelier");
  d += texte(366, 172, "4 A mesurés dans le PE");
  d += "</g>";
  return d;
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-tt",
      titre: "Tension de contact en TT",
      niveau: "fondamental",
      enonce:
        "<p>Installation en TT, $U_0 = 230\\ \\mathrm{V}$. La prise de terre du neutre vaut $R_B = 5\\ \\Omega$, celle des masses $R_A = 20\\ \\Omega$. Un défaut franc met une phase en contact avec une masse. En négligeant les conducteurs, quelle tension de contact apparaît sur la masse, en volts ?</p>",
      valeur: (230 * 20) / 25,
      unite: "V",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Tension de contact",
      etapes: [
        { texte: "Boucle : phase, défaut, masse, $R_A$, sol, $R_B$, neutre. Courant : $I_d = 230/(20 + 5) = 9{,}2\\ \\mathrm{A}$." },
        { texte: "Tension de la masse : $U_c = R_A I_d = 20 \\times 9{,}2 = 184\\ \\mathrm{V}$." },
        { texte: "Contrôle par le diviseur : $230 \\times 20/25 = 184\\ \\mathrm{V}$, bien au-dessus de $U_L = 50\\ \\mathrm{V}$.", note: "Un disjoncteur de calibre supérieur à $9{,}2\\ \\mathrm{A}$ ne déclencherait pas : différentiel indispensable." },
      ],
      visuelCorrection: correctionEtapes(
        ["Id = U0 / (RA + RB) = 230 / 25 = 9,2 A", "Uc = RA × Id = 20 × 9,2 = 184 V", "diviseur : 230 × 20 / 25 = 184 V > UL = 50 V"],
        "Boucle de défaut en TT : la masse porte la plus grande part de la tension."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-idn",
      titre: "Sensibilité maximale d'un différentiel",
      niveau: "fondamental",
      enonce:
        "<p>En TT, la prise de terre des masses d'un bâtiment annexe mesure $R_A = 100\\ \\Omega$, et la tension limite conventionnelle vaut $U_L = 50\\ \\mathrm{V}$. Quelle valeur maximale de $I_{\\Delta n}$ peut-on retenir pour le différentiel de tête, en milliampères ?</p>",
      valeur: 500,
      unite: "mA",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Sensibilité maximale",
      etapes: [
        { texte: "Condition : $R_A I_{\\Delta n} \\leq U_L$." },
        { texte: "$I_{\\Delta n} \\leq 50/100 = 0{,}5\\ \\mathrm{A} = 500\\ \\mathrm{mA}$." },
        { texte: "Un appareil de $300\\ \\mathrm{mA}$ convient avec marge ; si la prise de terre se dégrade à $200\\ \\Omega$, la limite tombe à $250\\ \\mathrm{mA}$.", note: "D'où la mesure périodique de la prise de terre en TT." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Tension de la masse au seuil du différentiel",
          xTitre: "sensibilité IΔn",
          xUnite: "mA",
          yTitre: "RA × IΔn",
          yUnite: "V",
          xMin: 0,
          xMax: 1000,
          yMin: 0,
          yMax: 110,
          series: [{ id: "u", nom: "Uc = 100 Ω × IΔn", fonction: (i) => (100 * i) / 1000 }],
          surDessin({ c, repere: r, couleurs }) {
            ligneH(c, r, couleurs, 50, "UL = 50 V", [7, 5], 1.4, true);
            ligneV(c, r, couleurs, 500, [1, 3], "500 mA", true);
            disque(c, r, couleurs, 500, 50, "limite");
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-lmax",
      titre: "Longueur maximale d'un circuit de prises en TN",
      niveau: "intermédiaire",
      enonce:
        "<p>Circuit de prises de courant en TN-S, câble cuivre $3 \\times 2{,}5\\ \\mathrm{mm^2}$ avec PE de même section, protégé par un disjoncteur $16\\ \\mathrm{A}$ courbe C. Par la méthode conventionnelle ($0{,}8\\,U_0$, $\\rho = 0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$), quelle est la longueur maximale protégée contre les contacts indirects, en mètres ?</p>",
      valeur: lmax(2.5, 1, 160),
      unite: "m",
      tolerance: 0.015,
      chiffres: 3,
      libelleChamp: "Longueur maximale",
      etapes: [
        { texte: "Courbe C : déclenchement magnétique garanti à $I_a = 10\\,I_n = 160\\ \\mathrm{A}$. Sections égales : $m = 1$." },
        { texte: "$L_{\\max} = \\dfrac{0{,}8\\,U_0\\,S_{ph}}{\\rho\\,(1 + m)\\,I_a} = \\dfrac{0{,}8 \\times 230 \\times 2{,}5}{0{,}0225 \\times 2 \\times 160} = \\dfrac{460}{7{,}2}$." },
        { texte: "$L_{\\max} = 63{,}9\\ \\mathrm{m}$. En courbe B, $I_a = 80\\ \\mathrm{A}$ et $L_{\\max}$ double, $127{,}8\\ \\mathrm{m}$.", note: "Au-delà de $63{,}9\\ \\mathrm{m}$ en courbe C : différentiel, ou section plus forte." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Courant de défaut le long du circuit de prises",
          xTitre: "longueur",
          xUnite: "m",
          yTitre: "courant de défaut",
          yUnite: "A",
          xMin: 5,
          xMax: 150,
          yMin: 0,
          yMax: 600,
          series: [{ id: "id", nom: "Id = 0,8 U0 S / (ρ (1 + m) L)", fonction: (l) => idTN(2.5, 1, l) }],
          surDessin({ c, repere: r, couleurs }) {
            ligneH(c, r, couleurs, 160, "Ia = 160 A, courbe C", [7, 5], 1.4, false);
            ligneV(c, r, couleurs, lmax(2.5, 1, 160), [1, 3], "Lmax = 63,9 m", true);
            disque(c, r, couleurs, lmax(2.5, 1, 160), 160, null);
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-it",
      titre: "Premier défaut dans un réseau IT",
      niveau: "intermédiaire",
      enonce:
        "<p>Un réseau IT $230/400\\ \\mathrm{V}$, $50\\ \\mathrm{Hz}$, présente une capacité de $2\\ \\mathrm{\\mu F}$ entre chaque phase et la terre. Un défaut franc relie une phase à une masse dont la prise de terre vaut $10\\ \\Omega$. Quel est le courant de défaut, en milliampères, en négligeant la prise de terre devant l'impédance des capacités ?</p>",
      valeur: idIT(2e-6) * 1000,
      unite: "mA",
      tolerance: 0.015,
      chiffres: 4,
      libelleChamp: "Courant de premier défaut",
      etapes: [
        { texte: "Le point de la terre se confond avec la phase en défaut ; les deux phases saines débitent dans leurs capacités sous $\\sqrt3\\,V = 398\\ \\mathrm{V}$." },
        { texte: "Somme des deux courants déphasés de $60^\\circ$ : $I_{d1} = 3C\\omega V = 3 \\times 2 \\times 10^{-6} \\times 314{,}16 \\times 230$." },
        { texte: "$I_{d1} = 0{,}4335\\ \\mathrm{A} = 433{,}5\\ \\mathrm{mA}$ ; $U_c = 10 \\times 0{,}4335 = 4{,}3\\ \\mathrm{V}$, sous $U_L$ : pas de coupure.", note: "L'impédance des capacités, $1/(3C\\omega) = 531\\ \\Omega$, justifie de négliger les $10\\ \\Omega$ de la prise." },
      ],
      visuelCorrection: correctionEtapes(
        ["phases saines à √3 × 230 = 398 V de la terre", "Id1 = 3 C ω V = 3 × 2 µF × 314,16 × 230", "= 0,4335 A = 433,5 mA", "Uc = 10 Ω × 0,4335 A = 4,3 V < 50 V : alarme du CPI"],
        "Le premier défaut en IT : un courant capacitif, signalé mais non coupé."
      ),
    })
  );

  const idK5 = idTN(35, 35 / 16, 120);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-avance",
      titre: "Départ de forte section avec PE réduit",
      niveau: "avancé",
      enonce:
        "<p>Un départ en TN-S alimente un tableau divisionnaire à $120\\ \\mathrm{m}$ par un câble cuivre de phase $35\\ \\mathrm{mm^2}$ et un PE de $16\\ \\mathrm{mm^2}$. Il est protégé par un disjoncteur de $125\\ \\mathrm{A}$ dont le magnétique est réglé à $10\\,I_n$. Calculez le courant de défaut par la méthode conventionnelle, en ampères, puis concluez sur la protection et proposez deux remèdes.</p>",
      valeur: idK5,
      unite: "A",
      tolerance: 0.015,
      chiffres: 4,
      libelleChamp: "Courant de défaut",
      etapes: [
        { texte: "$m = 35/16 = 2{,}1875$ ; $R_{ph} = 0{,}0225 \\times 120/35 = 77{,}1\\ \\mathrm{m\\Omega}$ ; $R_{PE} = 0{,}0225 \\times 120/16 = 168{,}75\\ \\mathrm{m\\Omega}$." },
        { texte: "$I_d = 0{,}8 \\times 230/(0{,}0771 + 0{,}16875) = 184/0{,}2459 = 748{,}3\\ \\mathrm{A}$." },
        { texte: "Seuil : $I_a = 10 \\times 125 = 1250\\ \\mathrm{A} > 748{,}3\\ \\mathrm{A}$ : le magnétique ne déclenche pas ; $L_{\\max} = 71{,}8\\ \\mathrm{m}$. La masse reste à $U_c = 0{,}16875 \\times 748{,}3 = 126{,}3\\ \\mathrm{V}$." },
        { texte: "Remèdes : régler le magnétique à $5\\,I_n = 625\\ \\mathrm{A}$, ce qui porte $L_{\\max}$ à $143{,}7\\ \\mathrm{m}$, si la sélectivité et les appels de courant le permettent ; ajouter un différentiel ; porter le PE à $35\\ \\mathrm{mm^2}$, ce qui ne suffit pas seul ($1192{,}6\\ \\mathrm{A}$) ; liaison équipotentielle supplémentaire au tableau divisionnaire.", note: "Le PE réduit coûte deux fois : moins de courant de défaut, et une tension de contact plus forte." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Courant de défaut du départ de 35 mm², PE de 16 mm²",
          xTitre: "longueur",
          xUnite: "m",
          yTitre: "courant de défaut",
          yUnite: "A",
          xMin: 20,
          xMax: 200,
          yMin: 0,
          yMax: 2500,
          series: [{ id: "id", nom: "Id, m = 2,19", fonction: (l) => idTN(35, 35 / 16, l) }],
          surDessin({ c, repere: r, couleurs }) {
            ligneH(c, r, couleurs, 1250, "Ia = 10 In = 1250 A", [7, 5], 1.4, false);
            ligneH(c, r, couleurs, 625, "Ia = 5 In = 625 A", [3, 4], 1.4, false);
            ligneV(c, r, couleurs, 120, [1, 3], "120 m", true);
            disque(c, r, couleurs, 120, idK5, "748 A");
          },
        });
      },
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "k6-diagnostic",
      titre: "Différentiel de l'atelier qui déclenche en charge",
      niveau: "diagnostic",
      consigne: "Cliquez sur l'élément responsable.",
      enonce:
        "<p>Le différentiel de $300\\ \\mathrm{mA}$ qui protège, depuis le tableau général, le départ du tableau divisionnaire de l'atelier déclenche dès que plusieurs machines tournent, jamais à vide. Aucun défaut d'isolement n'est trouvé sur les machines. Une pince mesure $4\\ \\mathrm{A}$ dans le PE entre les deux tableaux. Quel élément est en cause ?</p>",
      viewBox: "0 0 820 240",
      dessin: dessinDiagnostic(),
      zones: [
        { x: 214, y: 100, largeur: 34, hauteur: 48, etiquette: "liaison N-PE du tableau général" },
        { x: 284, y: 46, largeur: 34, hauteur: 88, etiquette: "différentiel 300 mA" },
        { x: 564, y: 96, largeur: 34, hauteur: 52, etiquette: "pont N-PE du tableau divisionnaire", juste: true },
        { x: 700, y: 40, largeur: 110, hauteur: 120, etiquette: "machines" },
        { x: 214, y: 190, largeur: 34, hauteur: 36, etiquette: "prise de terre" },
      ],
      etapes: [
        { texte: "Un courant permanent dans le PE, proportionnel à la charge, signifie que le courant de neutre emprunte le PE : il existe une liaison entre N et PE en aval de leur séparation." },
        { texte: "Le pont N-PE du tableau divisionnaire met les deux conducteurs en parallèle : une partie du courant de neutre revient par le PE, qui ne traverse pas le tore." },
        { texte: "Le tore voit alors une somme non nulle, égale au courant dévié, de l'ordre de l'ampère : il déclenche dès que la charge dépasse quelques machines." },
        { texte: "Remède : supprimer le pont, la liaison N-PE restant unique au tableau général ; vérifier ensuite que le courant dans le PE est voisin de zéro.", note: "Le même défaut, sans différentiel, ferait circuler le courant de neutre dans les masses et les blindages : perturbations des mesures et risque d'incendie." },
      ],
      visuelCorrection: correctionEtapes(
        ["4 A dans le PE, proportionnels à la charge : courant de neutre dévié", "pont N-PE en aval : N et PE en parallèle", "le courant dévié contourne le tore : somme non nulle", "supprimer le pont : une seule liaison N-PE"],
        "Un pont N-PE en aval fait voir au différentiel une partie du courant de neutre."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-conceptuel",
      titre: "Tension de contact et longueur en TN",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez pourquoi, en TN, la tension de contact présumée sur une masse en défaut ne dépend pas de la longueur du départ, alors que la sécurité des personnes, elle, en dépend.</p>",
      motsCles: [
        ["rapport", "section", "m ", "proportion", "diviseur", "partage"],
        ["courant", "id ", "intensite", "diminue", "baisse", "decroit"],
        ["coupure", "declench", "magnetique", "temps", "duree", "rapide"],
      ],
      minimum: 2,
      exemple: "Deux ou trois phrases : partage de la tension entre phase et PE, courant qui décroît avec la longueur, temps de coupure.",
      etapes: [
        { texte: "Phase et PE ont la même longueur : leurs résistances sont dans le rapport $m$ quelle que soit $L$, et la masse prend la fraction $m/(1 + m)$ de $0{,}8\\,U_0$, soit $92\\ \\mathrm{V}$ pour $m = 1$." },
        { texte: "Le courant de défaut, lui, est inversement proportionnel à $L$ : au-delà de $L_{\\max}$, il passe sous le seuil magnétique de la protection." },
        { texte: "La tension reste alors appliquée pendant le temps du déclencheur thermique, plusieurs secondes ou davantage, au lieu de quelques millisecondes : c'est la durée, donc la longueur, qui décide du danger.", note: "Une liaison équipotentielle supplémentaire agit sur la tension, un réglage magnétique plus bas sur la durée." },
      ],
      visuelCorrection: correctionEtapes(
        ["Uc = 0,8 U0 × m / (1 + m) : L s'élimine", "Id = 0,8 U0 S / (ρ (1 + m) L) : décroît en 1 / L", "L > Lmax : Id < Ia, coupure lente", "le danger dépend de la durée d'exposition"],
        "La longueur agit sur la durée, pas sur la tension."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz
   -------------------------------------------------------------------------- */

/** Départ TN-S simplifié pour la question de schéma. */
function dessinTnQuiz() {
  let d = "<defs>" + marqueur("l-tn-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  d += '<rect x="20" y="30" width="80" height="130" rx="8"/>';
  d += '<path d="M100 50H460V96M100 80H440V110M100 110H420V110M100 140H400V110"/>';
  d += '<path d="M60 160V200H500V150" stroke-dasharray="8 4" stroke-width="2"/>';
  d += '<path d="M60 200V230M48 230H72M52 236H68M56 242H64"/>';
  d += '<rect x="390" y="110" width="140" height="40" rx="6" stroke-width="2.4"/>';
  d += '<path d="M540 130H570V230M558 230H582M562 236H578M566 242H574" stroke-width="1.2" opacity="0.6"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(108, 44, "L1") + texte(108, 74, "L2") + texte(108, 104, "L3") + texte(108, 134, "N") + texte(240, 194, "PE");
  d += texte(470, 90, "défaut L1") + texte(400, 136, "masse");
  d += texte(582, 220, "piquet local");
  d += texte(20, 260, "sol");
  d += "</g>";
  return d;
}

const VISUELS_QUIZ = [
  etapes(["neutre relié à la terre : T", "masses reliées au neutre : N", "N et PE séparés : S", "schéma TN-S"], "Lecture des lettres."),
  etapes(["TT : Id ≈ 230 / (RA + RB) : quelques ampères", "disjoncteur 16 A : ne déclenche pas", "seul un différentiel coupe"], "Disjoncteur aveugle en TT."),
  etapes(["IΔn ≤ UL / RA", "= 50 / 25", "= 2 A"], "Sensibilité maximale."),
  etapes(["I : neutre isolé de la terre", "ou relié par une impédance élevée"], "Première lettre I."),
  etapes(["Uc = 0,8 U0 × m / (1 + m)", "= 0,8 × 230 × 2 / 3", "= 122,7 V"], "PE de section moitié."),
  etapes(["Lmax = 0,8 U0 S / (ρ (1 + m) Ia)", "S plus forte, Ia plus faible, m plus faible : Lmax augmente", "calibre plus fort : Ia plus fort, Lmax diminue"], "Leviers sur la longueur maximale."),
  etapes(["TN-S : retour métallique", "phase, défaut, masse, PE, point neutre", "le sol ne fait pas partie de la boucle"], "Chemin du courant en TN."),
  etapes(["Id1 = 3 C ω V", "= 3 × 0,8 µF × 314,16 × 230", "= 0,1734 A = 173,4 mA"], "Premier défaut en IT."),
  etapes(["défaut franc : terre au potentiel de L1", "V2T = V3T = √3 × 230", "≈ 398 V"], "Phases saines en IT."),
  etapes(["PEN : neutre et protection confondus", "dans le tore, le courant de défaut revient par le tore", "somme toujours nulle : appareil aveugle"], "PEN et différentiel."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Le neutre du transformateur est relié à la terre ; les masses sont reliées à ce neutre par un conducteur de protection distinct du neutre sur toute la longueur. Quel est le schéma ?</p>",
        options: ["TT", "TN-C", "TN-S", "IT"],
        bonnes: [2],
        explication: "T pour le neutre à la terre, N pour les masses reliées au neutre, S pour N et PE séparés.",
        resume: "Notation des SLT",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>En TT, un disjoncteur de $16\\ \\mathrm{A}$ suffit à protéger les personnes contre les contacts indirects sur un circuit de prises.</p>",
        reponse: false,
        explication: "Le courant de défaut, limité par les prises de terre, vaut quelques ampères : le disjoncteur ne déclenche pas. Un différentiel est indispensable.",
        resume: "Protection en TT",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>En TT, $R_A = 25\\ \\Omega$ et $U_L = 50\\ \\mathrm{V}$. Sensibilité maximale du différentiel, en ampères ?</p>",
        valeur: 2,
        unite: "A",
        tolerance: 0.01,
        explication: "$I_{\\Delta n} \\leq U_L/R_A = 50/25 = 2\\ \\mathrm{A}$.",
        resume: "Condition du TT",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Que signifie la lettre I en première position dans la désignation d'un schéma de liaison à la terre ?</p>",
        motsCles: [["isol", "impedance", "non relie", "pas relie"], ["neutre", "source", "point neutre"]],
        minimum: 1,
        explication: "Le point neutre de la source est isolé de la terre, ou relié à elle par une impédance élevée.",
        resume: "Lettre I",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>En TN, le PE a une section moitié de celle de la phase ($m = 2$). Tension de contact présumée par la méthode conventionnelle, en volts, pour $U_0 = 230\\ \\mathrm{V}$ ?</p>",
        valeur: (0.8 * 230 * 2) / 3,
        unite: "V",
        tolerance: 0.01,
        explication: "$U_c = 0{,}8 \\times 230 \\times 2/3 = 122{,}7\\ \\mathrm{V}$, contre $92\\ \\mathrm{V}$ à sections égales.",
        resume: "Tension de contact en TN",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>En TN, quelles modifications augmentent la longueur maximale protégée d'un départ ?</p>",
        options: [
          { texte: "Augmenter la section de phase et de PE", juste: true },
          { texte: "Passer d'une courbe C à une courbe B", juste: true },
          { texte: "Augmenter le calibre du disjoncteur" },
          { texte: "Augmenter la section du PE seule", juste: true },
        ],
        multiple: true,
        explication: "$L_{\\max}$ croît avec $S_{ph}$, décroît avec $1 + m$ et avec $I_a$ : un calibre plus fort augmente $I_a$ et réduit $L_{\\max}$.",
        resume: "Leviers sur Lmax",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Sur ce départ en TN-S, par où le courant de défaut revient-il à la source ?</p>",
        consigne: "Cliquez sur le conducteur ou l'élément de retour.",
        viewBox: "0 0 620 270",
        dessin: dessinTnQuiz(),
        zones: [
          { x: 200, y: 186, largeur: 120, hauteur: 26, etiquette: "PE", juste: true },
          { x: 200, y: 126, largeur: 120, hauteur: 24, etiquette: "neutre" },
          { x: 540, y: 200, largeur: 70, hauteur: 50, etiquette: "piquet local" },
          { x: 10, y: 246, largeur: 120, hauteur: 22, etiquette: "sol" },
        ],
        explication: "En TN-S, la boucle est métallique : phase, défaut, masse, PE, point neutre. Le neutre ne transporte que le courant de service.",
        resume: "Boucle en TN-S",
      },
      {
        type: "calcul",
        enonce: repere(7) + "<p>Réseau IT, capacité de $0{,}8\\ \\mathrm{\\mu F}$ par phase, $230\\ \\mathrm{V}$, $50\\ \\mathrm{Hz}$. Courant de premier défaut franc, en milliampères ?</p>",
        valeur: idIT(0.8e-6) * 1000,
        unite: "mA",
        tolerance: 0.015,
        explication: "$3C\\omega V = 3 \\times 0{,}8 \\times 10^{-6} \\times 314{,}16 \\times 230 = 0{,}1734\\ \\mathrm{A}$.",
        resume: "Premier défaut IT",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>En IT, lors d'un premier défaut franc sur une phase, les deux autres phases se trouvent à environ $400\\ \\mathrm{V}$ par rapport à la terre.</p>",
        reponse: true,
        explication: "La terre prend le potentiel de la phase en défaut : les phases saines sont à la tension composée, $\\sqrt3 \\times 230 = 398\\ \\mathrm{V}$.",
        resume: "Surtension des phases saines",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Pourquoi un conducteur PEN ne doit-il jamais traverser le tore d'un différentiel ?</p>",
        options: [
          "Parce que le PEN est de trop forte section pour le tore",
          "Parce que le courant de défaut, revenant par le PEN, traverserait le tore et la somme resterait nulle",
          "Parce que le tore saturerait sous le courant de neutre",
          "Parce que le PEN ne transporte aucun courant",
        ],
        bonnes: [1],
        explication: "Le différentiel mesure ce qui ne revient pas par le tore. Si le conducteur de retour du défaut traverse le tore, il ne voit rien.",
        resume: "PEN et différentiel",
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
      { categorie: "Physiologie", question: "Quelle grandeur fait le danger électrique ?", reponse: "Le courant qui traverse le corps, et sa durée ; la tension n'agit qu'à travers lui." },
      { categorie: "Définitions", question: "Contact direct, contact indirect ?", reponse: "Direct : partie active nue. Indirect : masse mise sous tension par un défaut d'isolement, seul cas que le SLT conditionne." },
      { categorie: "Convention", question: "Que vaut la tension limite conventionnelle ?", reponse: "$U_L = 50\\ \\mathrm{V}$ en alternatif en local sec, $25\\ \\mathrm{V}$ dans certains locaux mouillés : en dessous, pas de limite de temps." },
      { categorie: "Notation", question: "Que signifient les deux lettres d'un SLT ?", reponse: "Première : neutre de la source à la terre (T) ou isolé (I). Seconde : masses à une terre propre (T) ou au neutre (N)." },
      { categorie: "TT", question: "Courant et tension de contact en TT ?", reponse: "$I_d = U_0/(R_A + R_B)$, quelques ampères ; $U_c = R_A I_d$ ; protection par différentiel, $I_{\\Delta n} \\leq U_L/R_A$." },
      { categorie: "TN", question: "Courant de défaut en TN, méthode conventionnelle ?", reponse: "$I_d = 0{,}8\\,U_0\\,S_{ph}/[\\rho(1 + m)L]$ ; tension de contact $0{,}8\\,U_0\\,m/(1 + m)$, $92\\ \\mathrm{V}$ pour $m = 1$." },
      { categorie: "TN", question: "Condition de protection en TN ?", reponse: "$I_d \\geq I_a$, soit $L \\leq L_{\\max} = 0{,}8\\,U_0 S_{ph}/[\\rho(1 + m)I_a]$, avec $I_a = 5$, $10$ ou $20\\,I_n$ en courbes B, C, D." },
      { categorie: "IT", question: "Que se passe-t-il au premier défaut en IT ?", reponse: "Courant capacitif $3C\\omega U_0$, tension de contact faible, signalisation par le CPI ; les phases saines passent à la tension composée." },
      { categorie: "IT", question: "Comment est coupé le second défaut en IT ?", reponse: "Comme en TN si les masses sont interconnectées, sur une boucle de deux départs : $L_{\\max}$ multipliée par $\\sqrt3/2$ sans neutre, divisée par deux avec neutre." },
      { categorie: "Différentiel", question: "Que mesure un différentiel, et que ne voit-il pas ?", reponse: "La somme des courants des conducteurs actifs, soit ce qui fuit vers la terre ; il ignore un contact entre phase et neutre et ne coupe ni surcharge ni court-circuit." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["Uc = U0 × RA / (RA + RB)", "= 230 × 50 / 55", "= 209,1 V"], "TT avec une mauvaise prise de terre."),
  etapes(["le courant de la personne entre par la phase", "et ressort par le neutre, dans le tore", "somme nulle : aucun déclenchement"], "Limite du différentiel."),
  etapes(["Id1 = 3 C ω V", "= 3 × 0,5 µF × 314,16 × 230", "= 108,4 mA"], "Premier défaut IT."),
  etapes(["En = écart / √(U² + Uref²)", "= 4,4 / √(1,17² + 1,0²)", "= 4,4 / 1,539 = 2,86 > 1 : non conforme"], "Nombre En."),
  etapes(["chaque mesure divise la zone suspecte par deux", "16 → 8 → 4 → 2 → 1", "4 mesures = log2(16)"], "Recherche par dichotomie."),
  etapes(["loi rectangulaire : u = a / √3", "= 0,6 / 1,732", "= 0,346 V"], "Incertitude-type d'une erreur maximale."),
  etapes(["n = 60 f / p", "= 60 × 50 / 4", "= 750 tr/min"], "Vitesse de synchronisme."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. En TT, $R_A = 50\\ \\Omega$, $R_B = 5\\ \\Omega$, $U_0 = 230\\ \\mathrm{V}$. Tension de contact lors d'un défaut franc, en volts ?</p>",
        valeur: (230 * 50) / 55,
        unite: "V",
        tolerance: 0.01,
        explication: "$U_c = 230 \\times 50/55 = 209{,}1\\ \\mathrm{V}$ : une mauvaise prise de terre des masses rapproche $U_c$ de $U_0$.",
        resume: "Tension de contact en TT",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Un différentiel de $30\\ \\mathrm{mA}$ protège une personne isolée du sol qui touche simultanément la phase et le neutre en aval de l'appareil.</p>",
        reponse: false,
        explication: "Le courant entre par la phase et ressort par le neutre, tous deux dans le tore : la somme reste nulle.",
        resume: "Limite du différentiel",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Cette séance. Réseau IT, capacité de $0{,}5\\ \\mathrm{\\mu F}$ par phase, $230\\ \\mathrm{V}$, $50\\ \\mathrm{Hz}$. Courant de premier défaut franc, en milliampères ?</p>",
        valeur: idIT(0.5e-6) * 1000,
        unite: "mA",
        tolerance: 0.015,
        explication: "$3 \\times 0{,}5 \\times 10^{-6} \\times 314{,}16 \\times 230 = 0{,}1084\\ \\mathrm{A}$.",
        resume: "Premier défaut IT",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Une chaîne de niveau d'incertitude élargie $U = 1{,}17\\ \\mathrm{cm}$ est comparée à une règle d'incertitude $U_{\\text{ref}} = 1{,}0\\ \\mathrm{cm}$ ; l'écart vaut $4{,}4\\ \\mathrm{cm}$. Que vaut le nombre $E_n$ ?</p>",
        valeur: 4.4 / Math.hypot(1.17, 1.0),
        unite: "",
        tolerance: 0.015,
        explication: "$E_n = 4{,}4/\\sqrt{1{,}17^2 + 1{,}0^2} = 2{,}86$, supérieur à $1$ : la chaîne n'est pas conforme.",
        resume: "Nombre En",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent. Une chaîne de mesure comporte $16$ interfaces où le défaut peut se trouver. Combien de mesures faut-il au plus pour le localiser par dichotomie ?</p>",
        valeur: 4,
        unite: "mesures",
        tolerance: 0.001,
        explication: "Chaque mesure divise la zone suspecte par deux : $\\log_2 16 = 4$.",
        resume: "Dichotomie",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Un appareil a une erreur maximale tolérée de $\\pm 0{,}6\\ \\mathrm{V}$, sans autre information. Incertitude-type associée, en volts, avec une loi rectangulaire ?</p>",
        valeur: 0.6 / Math.sqrt(3),
        unite: "V",
        tolerance: 0.015,
        explication: "$u = a/\\sqrt3 = 0{,}6/1{,}732 = 0{,}346\\ \\mathrm{V}$.",
        resume: "Métrologie",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Un alternateur à $4$ paires de pôles fournit du $50\\ \\mathrm{Hz}$. Vitesse de rotation, en tours par minute ?</p>",
        valeur: 750,
        unite: "tr/min",
        tolerance: 0.001,
        explication: "$n = 60 f/p = 60 \\times 50/4 = 750\\ \\mathrm{tr/min}$.",
        resume: "Machine synchrone",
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
    titre: "Où en suis-je sur la sécurité électrique et les SLT ?",
  });
  if (auto) ressources.push(auto);
}
