/* ==========================================================================
   cours/normes-documentation-et-lecture-de-schemas/cours.js
   Normes, documentation et lecture de schémas : topologie d'un circuit à
   nœuds déplaçables, dépliage d'un unifilaire en multifilaire selon le schéma
   de liaison à la terre, suivi d'un ordre de marche sur trois folios, départ
   annoté et chaîne de cohérence, bilan de puissance du tableau général,
   exercices, quiz, cartes, révision espacée et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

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
const ACTIF = ' style="stroke: var(--serie-1)" stroke-width="3.4"';
const INACTIF = ' stroke-width="1.6"';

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

/* Contact vertical : borne haute en y, borne basse en y + 36.
   genre : "ferm" (à fermeture), "ouv" (à ouverture) ; qualif : "", "croix", "demi". */
function contact(x, y, ferme, genre, qualif, styleHaut, styleBas) {
  let d = '<path d="M' + x + " " + y + "V" + (y + 8) + '"' + styleHaut + "/>";
  d += '<path d="M' + x + " " + (y + 28) + "V" + (y + 36) + '"' + styleBas + "/>";
  if (genre === "ouv") {
    d += '<path d="M' + x + " " + (y + 8) + "H" + (x + 11) + '"' + styleHaut + "/>";
    d += ferme
      ? '<path d="M' + x + " " + (y + 28) + "L" + (x + 11) + " " + (y + 8) + '"' + styleBas + "/>"
      : '<path d="M' + x + " " + (y + 28) + "L" + (x - 11) + " " + (y + 10) + '"' + styleBas + "/>";
  } else {
    d += ferme
      ? '<path d="M' + x + " " + (y + 28) + "L" + x + " " + (y + 8) + '"' + styleBas + "/>"
      : '<path d="M' + x + " " + (y + 28) + "L" + (x - 11) + " " + (y + 10) + '"' + styleBas + "/>";
  }
  if (qualif === "croix") d += '<path d="M' + (x - 4) + " " + (y + 4) + "l8 8M" + (x + 4) + " " + (y + 4) + 'l-8 8" stroke-width="1.4"/>';
  if (qualif === "demi") d += '<path d="M' + (x - 5) + " " + (y + 8) + 'a5 5 0 0 0 10 0" stroke-width="1.4"/>';
  return d;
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
  construireTopologie(racine, api);
  construireMultifilaire(racine, api);
  construireOrdre(racine, api);
  construireDepart(racine, api);
  construireBilan(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-familles-tableau, #e-lettres-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"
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
    ["#e-arbre-figure svg", 1.8],
    ["#e-unimulti-figure svg", 2.0],
    ["#e-symboles-figure svg", 2.2],
    ["#e-repere-figure svg", 1.4],
    ["#e-folio-figure svg", 2.0],
    ["#f-schema-principal svg", 3.0],
    ["#h-herite-figure svg", 2.2],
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
  const q1 = 30 * Math.tan(Math.acos(0.8));
  const s1 = Math.hypot(50, q1);

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c1-boucherot",
      titre: "Puissance apparente de deux récepteurs",
      niveau: "fondamental",
      enonce:
        "<p>Un tableau alimente un moteur de $30\\ \\mathrm{kW}$ à $\\cos\\varphi = 0{,}8$ et un four résistif de $20\\ \\mathrm{kW}$. " +
        "Quelle est la puissance apparente totale, en kVA ?</p>",
      valeur: s1,
      unite: "kVA",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Puissance apparente totale",
      etapes: [
        { texte: "Moteur : $Q_1 = P_1\\tan\\varphi_1 = 30 \\times 0{,}75 = 22{,}5\\ \\mathrm{kvar}$, $S_1 = 37{,}5\\ \\mathrm{kVA}$. Four : $Q_2 = 0$, $S_2 = 20\\ \\mathrm{kVA}$." },
        { texte: "Boucherot : $P = 30 + 20 = 50\\ \\mathrm{kW}$, $Q = 22{,}5\\ \\mathrm{kvar}$." },
        {
          texte: "$S = \\sqrt{50^2 + 22{,}5^2} = 54{,}83\\ \\mathrm{kVA}$.",
          note: "La somme $S_1 + S_2 = 57{,}5\\ \\mathrm{kVA}$ est un majorant : les courants des deux récepteurs ne sont pas en phase.",
        },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const dessin =
          "<defs>" + marqueur("c1-fl") + "</defs>" +
          TRAITS + ' stroke-width="2"><path d="M60 200H360" marker-end="url(#c1-fl)"/><path d="M360 200H560" marker-end="url(#c1-fl)"/>' +
          '<path d="M560 200V110" marker-end="url(#c1-fl)"/><path d="M60 200L560 110" stroke-dasharray="7 4" marker-end="url(#c1-fl)"/></g>' +
          ECRITS + texte(150, 222, "P1 = 30 kW") + texte(420, 222, "P2 = 20 kW") + texte(570, 160, "Q = 22,5 kvar") + texte(200, 130, "S = 54,83 kVA") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 700 240", dessin, "Triangle des puissances : P et Q s'additionnent, S est l'hypoténuse.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-mailles",
      titre: "Mailles indépendantes d'un schéma",
      niveau: "fondamental",
      enonce:
        "<p>Un schéma connexe comporte $5$ nœuds et $7$ branches. Combien d'équations de mailles indépendantes faut-il écrire, " +
        "en plus des lois des nœuds, pour déterminer tous les courants ?</p>",
      valeur: 3,
      unite: "",
      tolerance: 0.001,
      chiffres: 0,
      libelleChamp: "Nombre de mailles indépendantes",
      etapes: [
        { texte: "Lois des nœuds indépendantes : $n - 1 = 4$." },
        { texte: "Inconnues : $b = 7$ courants de branche." },
        { texte: "Mailles indépendantes : $m = b - n + 1 = 7 - 5 + 1 = 3$, et $4 + 3 = 7$ équations pour $7$ inconnues.", note: "Le résultat ne dépend pas de la façon dont le schéma est dessiné." },
      ],
      visuelCorrection: correctionEtapes(["n - 1 = 4 lois des nœuds", "m = b - n + 1 = 7 - 5 + 1 = 3 mailles", "4 + 3 = 7 équations = 7 courants inconnus"], "Comptage des équations d'un schéma."),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "c3-tns",
      titre: "Conducteurs d'un départ en TN-S",
      niveau: "fondamental",
      enonce: "<p>Combien de conducteurs comporte le câble d'un départ triphasé avec neutre dans le schéma TN-S du site ?</p>",
      options: [
        { texte: "Cinq : trois phases, le neutre et le conducteur de protection.", juste: true },
        { texte: "Quatre : trois phases et un PEN." },
        { texte: "Quatre : trois phases et le neutre, le PE passant par le chemin de câbles." },
        { texte: "Trois : le neutre et le PE ne sont pas nécessaires en triphasé." },
      ],
      etapes: [
        { texte: "En TN-S, le neutre N et le conducteur de protection PE sont séparés sur tout le réseau en aval de la liaison N-PE unique du tableau général." },
        { texte: "Un départ triphasé avec neutre transporte donc L1, L2, L3, N et PE : cinq conducteurs, câble de désignation 5G." },
        { texte: "Le PEN, quatre conducteurs, caractérise le TN-C ; un chemin de câbles n'est pas un conducteur de protection.", note: "C'est la question que la simulation du multifilaire de la section E permet de vérifier." },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        let dessin = TRAITS + ' stroke-width="2">';
        const noms = ["L1", "L2", "L3", "N", "PE"];
        noms.forEach((nom, i) => {
          dessin += '<path d="M60 ' + (40 + i * 30) + 'H560"' + (nom === "PE" ? MIXTE : "") + "/>";
        });
        dessin += "</g>" + ECRITS + noms.map((nom, i) => texte(580, 44 + i * 30, nom)).join("") + texte(60, 200, "câble 5G : un vert-jaune (PE), un bleu (N), trois phases") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 700 220", dessin, "Les cinq conducteurs d'un départ triphasé avec neutre en TN-S ; trait mixte : PE.");
      },
    })
  );
}

/* --------------------------------------------------------------------------
   D. Topologie : circuit à nœuds déplaçables
   -------------------------------------------------------------------------- */

const TOPO = { E: 24, R: [1, 2, 1, 3, 2] };

function resoudreTopologie() {
  const [r1, r2, r3, r4, r5] = TOPO.R;
  const a11 = 1 / r1 + 1 / r2 + 1 / r3;
  const a12 = -1 / r3;
  const a22 = 1 / r3 + 1 / r4 + 1 / r5;
  const b1 = TOPO.E / r1;
  const b2 = TOPO.E / r5;
  const det = a11 * a22 - a12 * a12;
  const v2 = (b1 * a22 - a12 * b2) / det;
  const v3 = (a11 * b2 - a12 * b1) / det;
  return { v2, v3 };
}

function seCroisent(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}

function construireTopologie(racine, api) {
  const conteneur = racine.querySelector("#d-topo-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 380",
    role: "img",
    "aria-label": "Circuit de six branches dont les nœuds 2 et 3 sont déplaçables ; les courants et les potentiels restent inchangés",
  });
  svg.innerHTML = "<defs>" + marqueur("d-to-fl") + "</defs>";
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const { v2, v3 } = resoudreTopologie();
  const E = TOPO.E;
  const [r1, r2, r3, r4, r5] = TOPO.R;
  const noeuds = { 0: { x: 90, y: 320 }, 1: { x: 90, y: 70 }, 2: { x: 360, y: 200 }, 3: { x: 610, y: 140 } };
  const branches = [
    { nom: "R1", a: 1, b: 2, i: (E - v2) / r1, pos: 0.3 },
    { nom: "R2", a: 2, b: 0, i: v2 / r2, pos: 0.3, cn: 1 },
    { nom: "R3", a: 2, b: 3, i: (v2 - v3) / r3, pos: 0.22, ca: -1 },
    { nom: "R4", a: 3, b: 0, i: v3 / r4, pos: 0.72, ca: -1, cn: -1 },
    { nom: "R5", a: 1, b: 3, i: (E - v3) / r5, pos: 0.72, ca: -1, cn: -1 },
  ];

  const valeurs = api.sim.valeurs("#d-topo-valeurs", [
    { id: "n", libelle: "Nœuds n", decimales: 0 },
    { id: "b", libelle: "Branches b", decimales: 0 },
    { id: "m", libelle: "Mailles indépendantes m", decimales: 0 },
    { id: "v2", libelle: "Potentiel V2", unite: "V", decimales: 2 },
    { id: "v3", libelle: "Potentiel V3", unite: "V", decimales: 2 },
    { id: "is", libelle: "Courant de la source", unite: "mA", decimales: 2 },
    { id: "x", libelle: "Croisements dessinés", decimales: 0 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    let d = TRAITS + ' stroke-width="2">';
    let t = ECRITS;
    /* source entre 1 et 0, convention générateur */
    d += '<path d="M90 70V170M90 222V320"/><circle cx="90" cy="196" r="24"/>';
    d += '<path d="M78 196h24M90 184v24" stroke-width="1.2"/>';
    d += '<path d="M72 150V112" stroke-width="1.5" marker-end="url(#d-to-fl)"/>';
    t += texte(30, 200, "E") + texte(16, 140, nb(api, branches[0].i + branches[4].i, 2) + " mA", ' font-size="11"');
    t += texte(30, 216, "24 V", ' font-size="11"');
    d += '<path d="M78 340h24M82 346h16M87 352h6M90 320v20"/>';
    let croisements = 0;
    const segments = branches.map((br) => ({ p: noeuds[br.a], q: noeuds[br.b], br }));
    segments.push({ p: noeuds[1], q: noeuds[0], br: { a: 1, b: 0 } });
    for (let i = 0; i < segments.length; i += 1) {
      for (let j = i + 1; j < segments.length; j += 1) {
        const A = segments[i].br;
        const B = segments[j].br;
        if (A.a === B.a || A.a === B.b || A.b === B.a || A.b === B.b) continue;
        if (seCroisent(segments[i].p, segments[i].q, segments[j].p, segments[j].q)) croisements += 1;
      }
    }
    for (const br of branches) {
      const p = noeuds[br.a];
      const q = noeuds[br.b];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const l = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / l;
      const uy = dy / l;
      const mx = (p.x + q.x) / 2;
      const my = (p.y + q.y) / 2;
      const demi = Math.min(20, l / 4);
      d += '<path d="M' + f1(p.x) + " " + f1(p.y) + "L" + f1(mx - ux * demi) + " " + f1(my - uy * demi) + "M" + f1(mx + ux * demi) + " " + f1(my + uy * demi) + "L" + f1(q.x) + " " + f1(q.y) + '"/>';
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      d += '<rect x="' + f1(-demi) + '" y="-6" width="' + f1(2 * demi) + '" height="12" rx="1" transform="translate(' + f1(mx) + " " + f1(my) + ") rotate(" + f1(angle) + ')"/>';
      /* flèche du courant, sens réel */
      const sens = br.i >= 0 ? 1 : -1;
      const nx = -uy;
      const ny = ux;
      const ca = br.ca || 1;
      const cn = br.cn || -1;
      const cx = p.x + dx * br.pos + ca * nx * 12;
      const cy = p.y + dy * br.pos + ca * ny * 12;
      d += '<path d="M' + f1(cx - sens * ux * 14) + " " + f1(cy - sens * uy * 14) + "L" + f1(cx + sens * ux * 14) + " " + f1(cy + sens * uy * 14) + '" stroke-width="1.5" marker-end="url(#d-to-fl)"/>';
      t += texte(cx + ca * nx * 14 - 20, cy + ca * ny * 14 + 4, nb(api, Math.abs(br.i), 2) + " mA", ' font-size="10.5"');
      t += texte(mx + cn * nx * 20 - 8, my + cn * ny * 20 + 4, br.nom, ' font-size="11.5"');
    }
    d += "</g>";
    let points = '<g fill="currentColor" stroke="none">';
    for (const cle of ["0", "1"]) points += '<circle cx="' + noeuds[cle].x + '" cy="' + noeuds[cle].y + '" r="5"/>';
    points += "</g>";
    for (const cle of ["0", "1", "2", "3"]) {
      const n = noeuds[cle];
      t += texte(n.x + 10, n.y - 10, cle, ' font-weight="700"');
    }
    t += texte(110, 362, "0 : référence de potentiel", ' font-size="11"') + "</g>";
    dynamique.innerHTML = d + points + t;
    if (valeurs) valeurs.maj({ n: 4, b: 6, m: 3, v2, v3, is: branches[0].i + branches[4].i, x: croisements });
  }

  const boite = { x: 170, y: 40, largeur: 560, hauteur: 300 };
  for (const cle of ["2", "3"]) {
    const poignee = api.sim.poignee(conteneur, {
      type: "zone",
      boite,
      valeur: { x: noeuds[cle].x, y: noeuds[cle].y },
      pas: 6,
      libelle: "Position du nœud " + cle,
      rappel: (mesure) => {
        noeuds[cle] = { x: mesure.x, y: mesure.y };
        rendre();
      },
    });
    if (poignee) ressources.push(poignee);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Du trait unique au multifilaire
   -------------------------------------------------------------------------- */

const SLT = ["TN-S", "TN-C", "TT", "IT avec neutre", "IT sans neutre"];
const CIRCUITS = ["triphasé sans neutre", "triphasé avec neutre", "monophasé"];
const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35];

function configurer(slt, circuit, section) {
  const L = (nom) => ({ nom, pe: false, coupe: true });
  const N = (coupe) => ({ nom: "N", pe: false, coupe });
  const PE = { nom: "PE", pe: true, coupe: false };
  const PEN = { nom: "PEN", pe: true, coupe: false };
  let conds = [];
  let poles = "";
  let protection = "";
  let ddr = "selon le circuit";
  let remarque = "aucune";
  let conforme = true;
  if (slt === 1) {
    if (circuit === 2) {
      conds = [L("L1"), PEN];
      poles = "1P, PEN jamais coupé";
      protection = "phase";
    } else {
      conds = [L("L1"), L("L2"), L("L3"), PEN];
      poles = "3P, PEN jamais coupé";
      protection = "3 phases";
    }
    ddr = "impossible : le PEN traverserait le tore";
    if (section < 10) {
      conforme = false;
      remarque = "PEN non admis sous 10 mm² cuivre : départ en TN-S (TN-C-S)";
    } else if (circuit === 2) {
      remarque = "monophasé en TN-C : rare, section du PEN d'au moins 10 mm²";
    }
  } else if (slt === 4) {
    if (circuit === 2) {
      conds = [L("L1"), L("L2"), PE];
      poles = "2P";
      protection = "2 phases";
      remarque = "pas de neutre : récepteur entre phases, sous 400 V";
    } else {
      conds = [L("L1"), L("L2"), L("L3"), PE];
      poles = "3P";
      protection = "3 phases";
      if (circuit === 1) {
        conforme = false;
        remarque = "pas de neutre distribué : récepteur sans neutre ou transformateur local";
      }
    }
    ddr = "selon les conditions du second défaut";
  } else {
    if (circuit === 0) {
      conds = [L("L1"), L("L2"), L("L3"), PE];
      poles = "3P";
      protection = "3 phases";
    } else if (circuit === 1) {
      conds = [L("L1"), L("L2"), L("L3"), N(true), PE];
      poles = slt === 3 ? "4P, neutre coupé et protégé" : slt === 2 ? "4P, neutre coupé" : "4P ou 3P + N coupé";
      protection = slt === 3 ? "3 phases et neutre" : "3 phases, neutre si section réduite ou harmoniques";
    } else {
      conds = [L("L1"), N(true), PE];
      poles = slt === 3 ? "2P, phase et neutre protégés" : slt === 2 ? "2P ou 1P + N, neutre coupé" : "1P + N ou 2P";
      protection = slt === 3 ? "phase et neutre" : "phase";
    }
    if (slt === 2) ddr = "obligatoire : protection contre les contacts indirects";
    if (slt === 3) {
      ddr = "selon les conditions du second défaut";
      if (circuit !== 0) remarque = "neutre distribué déconseillé en IT";
    }
  }
  const avecPe = conds.some((c) => c.pe);
  const designation = conds.length + (avecPe ? "G" : "x") + String(section).replace(".", ",");
  return { conds, poles, protection, ddr, remarque, conforme, designation };
}

function construireMultifilaire(racine, api) {
  const conteneur = racine.querySelector("#e-multi-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 340",
    role: "img",
    "aria-label": "Dépliage d'un trait d'unifilaire en conducteurs séparés, avec pôles coupés de l'appareil de protection, selon le schéma de liaison à la terre",
  });
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const etat = { slt: 0, circuit: 1, isec: 5, p: 1 };

  const valeurs = api.sim.valeurs("#e-multi-valeurs", [
    { id: "conds", libelle: "Conducteurs", format: (v) => v },
    { id: "designation", libelle: "Désignation du câble", format: (v) => v },
    { id: "poles", libelle: "Pôles coupés", format: (v) => v },
    { id: "protection", libelle: "Pôles protégés", format: (v) => v },
    { id: "ddr", libelle: "Différentiel", format: (v) => v },
    { id: "remarque", libelle: "Remarque", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const section = SECTIONS[etat.isec];
    const cfg = configurer(etat.slt, etat.circuit, section);
    const n = cfg.conds.length;
    const p = Math.max(0, Math.min(1, etat.p));
    const xc = 400;
    const ecart = 52;
    const xs = cfg.conds.map((c, i) => xc + (i - (n - 1) / 2) * ecart * p);
    let d = TRAITS + ' stroke-width="2">';
    let t = ECRITS;
    d += '<path d="M200 40H600" stroke-width="5"/>';
    t += texte(610, 44, "jeu de barres") + texte(20, 30, SLT[etat.slt] + ", " + CIRCUITS[etat.circuit], ' font-weight="600"');
    cfg.conds.forEach((c, i) => {
      const x = xs[i];
      const style = c.pe ? MIXTE : "";
      if (c.coupe) {
        d += '<path d="M' + f1(x) + " 40V150M" + f1(x) + " 186V262M" + f1(x) + " 186L" + f1(x - 10) + ' 156"' + style + "/>";
        d += '<path d="M' + f1(x - 4) + " 146l8 8M" + f1(x + 4) + ' 146l-8 8" stroke-width="1.4"/>';
      } else {
        d += '<path d="M' + f1(x) + ' 40V262"' + style + "/>";
      }
    });
    const coupes = xs.filter((x, i) => cfg.conds[i].coupe);
    if (p > 0.35 && coupes.length > 1) {
      d += '<path d="M' + f1(Math.min(...coupes) - 14) + " 168H" + f1(Math.max(...coupes) + 4) + '" stroke-width="1.2" stroke-dasharray="4 3" opacity="' + f1((p - 0.35) / 0.65) + '"/>';
    }
    /* traits obliques de l'unifilaire, visibles quand le trait est replié */
    const opaciteObliques = Math.max(0, 1 - 2 * p);
    if (opaciteObliques > 0) {
      for (let i = 0; i < n; i += 1) {
        const y = 108 + i * 8 - (n - 1) * 4;
        d += '<path d="M' + (xc - 10) + " " + f1(y + 5) + "L" + (xc + 10) + " " + f1(y - 5) + '" opacity="' + f1(opaciteObliques) + '"/>';
      }
      t += texte(xc + 18, 112, String(n) + " conducteurs", ' opacity="' + f1(opaciteObliques) + '"');
    }
    /* récepteur */
    if (etat.circuit === 2) {
      d += '<rect x="' + (xc - 60) + '" y="262" width="120" height="44" rx="4"/>';
      t += texte(xc - 46, 289, "récepteur 1~");
    } else {
      d += '<circle cx="' + xc + '" cy="290" r="28"/>';
      t += texte(xc - 6, 289, "M") + texte(xc - 9, 303, "3~", ' font-size="10"');
    }
    const opaciteNoms = Math.max(0, 2 * p - 1);
    cfg.conds.forEach((c, i) => {
      t += texte(xs[i] - 10, 136, c.nom, ' font-size="11.5" opacity="' + f1(opaciteNoms) + '"');
    });
    t += texte(20, 170, "appareil : " + cfg.poles.split(",")[0]);
    t += texte(20, 230, "câble " + cfg.designation);
    if (!cfg.conforme) t += texte(20, 330, "non conforme : " + cfg.remarque, ' font-weight="700"');
    d += "</g>";
    t += "</g>";
    dynamique.innerHTML = d + t;
    if (valeurs) {
      valeurs.maj({
        conds: cfg.conds.map((c) => c.nom).join(", "),
        designation: cfg.designation,
        poles: cfg.poles,
        protection: cfg.protection,
        ddr: cfg.ddr,
        remarque: (cfg.conforme ? "" : "non conforme ; ") + cfg.remarque,
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-multi-curseurs",
    [
      { id: "slt", libelle: "Schéma de liaison à la terre", min: 0, max: 4, pas: 1, valeur: 0, format: (v) => SLT[Math.round(v)] },
      { id: "circuit", libelle: "Nature du circuit", min: 0, max: 2, pas: 1, valeur: 1, format: (v) => CIRCUITS[Math.round(v)] },
      { id: "isec", libelle: "Section des phases", min: 0, max: 7, pas: 1, valeur: 5, format: (v) => String(SECTIONS[Math.round(v)]).replace(".", ",") + " mm²" },
    ],
    (lus) => {
      etat.slt = Math.round(lus.slt);
      etat.circuit = Math.round(lus.circuit);
      etat.isec = Math.round(lus.isec);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-multi-lecteur", {
    de: 0,
    a: 1,
    duree: 4,
    boucle: false,
    auto: false,
    libelle: "Dépliage de l'unifilaire en multifilaire",
    rappel: (valeur) => {
      etat.p = valeur;
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.suivre(1);
  }
  etat.p = 1;
  rendre();
}

/* --------------------------------------------------------------------------
   E. Suivi d'un ordre de marche sur trois folios
   -------------------------------------------------------------------------- */

function construireOrdre(racine, api) {
  const conteneur = racine.querySelector("#e-ordre-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 960 430",
    role: "img",
    "aria-label": "Trois folios : puissance du compresseur, commande du contacteur KM4 avec auto-maintien, entrée de l'automate ; les conducteurs sous tension sont en trait épais",
  });
  /* fond fixe : cadres, colonnes, titres */
  const X0 = [10, 330, 650];
  const LC = 37.5;
  let fond = TRAITS + ' stroke-width="1.2">';
  let ecrits = ECRITS;
  const titres = ["folio 04, puissance", "folio 10, commande", "folio 20, automate"];
  X0.forEach((x0, k) => {
    fond += '<rect x="' + x0 + '" y="20" width="300" height="400" rx="2"/><path d="M' + x0 + " 40H" + (x0 + 300) + '"/>';
    for (let c = 1; c < 8; c += 1) fond += '<path d="M' + (x0 + c * LC) + " 20V40" + '"/>';
    for (let c = 1; c <= 8; c += 1) ecrits += texte(x0 + (c - 0.5) * LC - 4, 35, String(c), ' font-size="11"');
    ecrits += texte(x0 + 8, 412, titres[k], ' font-size="11.5" font-weight="600"');
  });
  fond += "</g>";
  ecrits += texte(108, 62, "L1 L2 L3", ' font-size="10.5"');
  ecrits += texte(345, 56, "24 V", ' font-size="11"') + texte(345, 396, "0 V", ' font-size="11"');
  ecrits += texte(665, 56, "24 V", ' font-size="11"') + texte(665, 396, "0 V", ' font-size="11"');
  ecrits += "</g>";
  svg.innerHTML = fond + ecrits;
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const etat = { t: 0, arret: 0, declenche: 0, memoire: false };

  const valeurs = api.sim.valeurs("#e-ordre-valeurs", [
    { id: "etape", libelle: "Étape", format: (v) => v },
    { id: "s41", libelle: "Bouton -S41", format: (v) => v },
    { id: "bobine", libelle: "Bobine -KM4", format: (v) => v },
    { id: "entree", libelle: "Entrée %I0.5", format: (v) => v },
    { id: "moteur", libelle: "Moteur -M4", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const sty = (on) => (on ? ACTIF : INACTIF);
  const gras = (on) => (on ? ' font-weight="700"' : "");

  function rendre() {
    const t = etat.t;
    const q4 = etat.declenche < 0.5;
    const s40 = etat.arret < 0.5;
    const appui = t >= 1 && t < 3;
    if (t < 1) etat.memoire = false;
    const chaine = q4 && s40;
    if (!chaine) etat.memoire = false;
    else if (appui && t >= 1.2) etat.memoire = true;
    const km = etat.memoire;
    const bobine = chaine && (km || (appui && t >= 1.2));
    const moteur = km && q4;

    let d = TRAITS + ">";
    let e = ECRITS;
    /* folio 04 : puissance */
    const xs = [123, 141, 159];
    for (const x of xs) {
      d += '<path d="M' + x + " 70V90" + '"' + sty(true) + "/>";
      d += contact(x, 90, q4, "ferm", "croix", sty(true), sty(q4));
      d += '<path d="M' + x + " 126V200" + '"' + sty(q4) + "/>";
      d += contact(x, 200, km, "ferm", "demi", sty(q4), sty(q4 && km));
      d += '<path d="M' + x + " 236V270" + '"' + sty(moteur) + "/>";
      d += '<path d="M' + x + " 300V328" + '"' + sty(moteur) + "/>";
    }
    d += '<path d="M112 162H166" stroke-width="1" stroke-dasharray="4 3"/><path d="M112 218H166" stroke-width="1" stroke-dasharray="4 3"/>';
    d += '<rect x="113" y="270" width="56" height="30" rx="3" stroke-width="1.6"/>';
    d += '<circle cx="141" cy="350" r="22" stroke-width="1.8"/>';
    if (moteur) {
      const a = t * 4 * Math.PI;
      d += '<path d="M141 350L' + f1(141 + 16 * Math.cos(a)) + " " + f1(350 + 16 * Math.sin(a)) + '" stroke-width="2"/>';
    }
    e += texte(60, 112, "-Q4") + texte(170, 112, "/10.2", ' font-size="10.5"');
    e += texte(56, 222, "-KM4") + texte(170, 222, "/10.6", ' font-size="10.5"' + gras(km));
    e += texte(176, 290, "-U4", ' font-size="11"') + texte(176, 354, "-M4", ' font-size="11"') + texte(134, 354, "M", ' font-size="11"');

    /* folio 10 : commande */
    const xa = 386;
    const xb = 424;
    const xk = 536;
    d += '<path d="M345 60H615"' + sty(true) + "/>" + '<path d="M345 380H615" stroke-width="1.6"/>';
    d += '<path d="M' + xa + " 60V90" + '"' + sty(true) + "/>";
    d += contact(xa, 90, q4, "ferm", "", sty(true), sty(q4));
    d += '<path d="M' + xa + " 126V140" + '"' + sty(q4) + "/>";
    d += contact(xa, 140, s40, "ouv", "", sty(q4), sty(chaine));
    d += '<path d="M' + xa + " 176V200M" + xa + " 186H" + xb + "V200" + '"' + sty(chaine) + "/>";
    d += contact(xa, 200, appui, "ferm", "", sty(chaine), sty(chaine && appui));
    d += contact(xb, 200, km, "ferm", "", sty(chaine), sty(chaine && km));
    d += '<path d="M' + xa + " 236V250M" + xb + " 236V250" + '"' + sty(bobine) + "/>";
    d += '<path d="M' + xa + " 250H" + xk + "V276" + '"' + sty(bobine) + "/>";
    d += '<rect x="' + (xk - 14) + '" y="276" width="28" height="22" rx="1"' + (bobine ? ' style="stroke: var(--serie-1)" stroke-width="3"' : ' stroke-width="1.6"') + "/>";
    d += '<path d="M' + xk + " 298V380" + '" stroke-width="1.6"/>';
    e += texte(xa + 8, 110, "-Q4 13-14", ' font-size="10"') + texte(xa + 8, 122, "/04.4", ' font-size="10"' + gras(!q4));
    e += texte(xa + 14, 160, "-S40", ' font-size="10"');
    e += texte(xa - 40, 222, "-S41", ' font-size="10"');
    e += texte(xb + 8, 216, "-KM4", ' font-size="10"') + texte(xb + 8, 228, "/10.6", ' font-size="10"' + gras(km));
    e += texte(xk + 18, 292, "-KM4", ' font-size="10.5"');
    const renvois = [["1-2", "/04.4"], ["3-4", "/04.4"], ["5-6", "/04.4"], ["13-14", "/10.3"], ["23-24", "/20.5"]];
    renvois.forEach((r, i) => {
      e += texte(i > 2 ? xk + 8 : xk - 72, 318 + (i % 3) * 13, r[0] + " " + r[1], ' font-size="9.5"' + gras(km));
    });

    /* folio 20 : entrée de l'automate */
    const xe = 819;
    d += '<path d="M665 60H935"' + sty(true) + "/>" + '<path d="M665 380H935" stroke-width="1.6"/>';
    d += '<path d="M' + xe + " 60V110" + '"' + sty(true) + "/>";
    d += contact(xe, 110, km, "ferm", "", sty(true), sty(km));
    d += '<path d="M' + xe + " 146V220" + '"' + sty(km) + "/>";
    d += '<rect x="700" y="220" width="200" height="40" rx="3" stroke-width="1.6"/>';
    d += '<circle cx="' + xe + '" cy="240" r="7" stroke-width="1.6"' + (km ? ' style="fill: var(--serie-1); stroke: var(--serie-1)"' : "") + "/>";
    d += '<path d="M' + xe + " 260V380" + '" stroke-width="1.6"/>';
    e += texte(xe + 8, 128, "-KM4 23-24", ' font-size="10"') + texte(xe + 8, 140, "/10.6", ' font-size="10"' + gras(km));
    e += texte(708, 244, "-A1", ' font-size="11"') + texte(836, 244, "%I0.5", ' font-size="11"');
    e += texte(708, 280, "carte d'entrées 24 V", ' font-size="10"');
    d += "</g>";
    e += "</g>";
    dynamique.innerHTML = d + e;

    let etape = "repos, prêt à démarrer";
    if (!q4) etape = "-Q4 déclenché : chaîne coupée";
    else if (!s40) etape = "arrêt -S40 actionné : chaîne coupée";
    else if (appui && t < 1.2) etape = "appui sur -S41";
    else if (appui) etape = "appui sur -S41 : bobine alimentée";
    else if (t >= 3 && km) etape = "-S41 relâché : auto-maintien par -KM4 13-14";
    else if (t >= 3) etape = "-S41 relâché : arrêt maintenu";
    if (valeurs) {
      valeurs.maj({
        etape,
        s41: appui ? "appuyé" : "relâché",
        bobine: bobine ? "alimentée" : "au repos",
        entree: km ? "1" : "0",
        moteur: moteur ? "en marche" : "arrêté",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-ordre-curseurs",
    [
      { id: "arret", libelle: "Bouton d'arrêt -S40", min: 0, max: 1, pas: 1, valeur: 0, format: (v) => (v >= 0.5 ? "actionné" : "relâché") },
      { id: "declenche", libelle: "Disjoncteur moteur -Q4", min: 0, max: 1, pas: 1, valeur: 0, format: (v) => (v >= 0.5 ? "déclenché" : "fermé") },
    ],
    (lus) => {
      etat.arret = lus.arret;
      etat.declenche = lus.declenche;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-ordre-lecteur", {
    de: 0,
    a: 4,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Séquence de marche du compresseur",
    rappel: (valeur) => {
      etat.t = valeur;
      rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Départ du compresseur annoté et chaîne de cohérence
   -------------------------------------------------------------------------- */

const DEP = { U0: 230, U: 400, rho: 0.0225, lambda: 0.08e-3, cos: 0.86, IB: 33.6, Im: 520, k: 0.7007, dUT1: 1.53 };
const DEP_SECTIONS = [4, 6, 10, 16];
const DEP_IZ0 = { 4: 42, 6: 54, 10: 75, 16: 100 };
const DEP_ICU = [6, 10, 15, 25];
const DEP_ICC = [3.49, 8.88];

function analyseDepart(s, L, ir, icu, icc) {
  const sin = Math.sqrt(1 - DEP.cos * DEP.cos);
  const R = (DEP.rho * L) / s;
  const X = DEP.lambda * L;
  const dU = Math.sqrt(3) * DEP.IB * (R * DEP.cos + X * sin);
  const dUpc = (100 * dU) / DEP.U;
  const iz = DEP_IZ0[s] * DEP.k;
  const ia = 1.2 * DEP.Im;
  const lmax = (0.8 * DEP.U0 * s) / (DEP.rho * 2 * ia);
  return { dUpc, dUtot: dUpc + DEP.dUT1, iz, ia, lmax, okI: DEP.IB <= ir && ir <= iz, okIcu: icu >= icc, okL: L <= lmax, okDU: dUpc <= 3, okDUT: dUpc + DEP.dUT1 <= 5 };
}

function construireDepart(racine, api) {
  const conteneur = racine.querySelector("#e-depart-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 420",
    role: "img",
    "aria-label": "Départ du compresseur en unifilaire avec annotations recalculées, verdicts de la chaîne de cohérence et point de défaut déplaçable sur le câble",
  });
  svg.innerHTML = "<defs>" + marqueur("e-dp-fl") + "</defs>";
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const Y0 = 150;
  const Y1 = 330;
  const XC = 470;
  const etat = { is: 2, L: 55, ir: 34, iicu: 1, icc: 0, f: 1 };

  const valeurs = api.sim.valeurs("#e-depart-valeurs", [
    { id: "iz", libelle: "Courant admissible Iz", unite: "A", decimales: 1 },
    { id: "du", libelle: "Chute de tension du départ", unite: "%", decimales: 2 },
    { id: "dut", libelle: "Chute totale depuis T1", unite: "%", decimales: 2 },
    { id: "lmax", libelle: "Longueur maximale protégée", unite: "m", decimales: 1 },
    { id: "x", libelle: "Position du défaut", unite: "m", decimales: 1 },
    { id: "id", libelle: "Courant de défaut Id", unite: "A", decimales: 0 },
    { id: "icc", libelle: "Icc max au tableau", unite: "kA", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const s = DEP_SECTIONS[etat.is];
    const icu = DEP_ICU[etat.iicu];
    const icc = DEP_ICC[etat.icc];
    const a = analyseDepart(s, etat.L, etat.ir, icu, icc);
    const x = Math.max(0.1, etat.f) * etat.L;
    const id = (0.8 * DEP.U0 * s) / (DEP.rho * 2 * x);
    const yF = Y0 + Math.max(0.1, etat.f) * (Y1 - Y0);
    const fracL = a.lmax / etat.L;
    const yL = Y0 + Math.min(1, fracL) * (Y1 - Y0);
    const verdict = (ok) => (ok ? "conforme" : "non conforme");

    let d = TRAITS + ' stroke-width="2">';
    let t = ECRITS;
    d += '<path d="M330 50H610" stroke-width="5"/>';
    t += texte(330, 36, "TGBT 400 V, TN-S, Icc max " + nb(api, icc, 2) + " kA");
    d += '<path d="M' + XC + " 50V80M" + XC + " 114V" + Y0 + '"/>' + contact(XC, 78, false, "ferm", "croix", "", "");
    t += texte(XC + 16, 92, "-Q4  Ir " + nb(api, etat.ir, 1) + " A  Im 520 A", ' font-size="11"');
    t += texte(XC + 16, 106, "Icu " + icu + " kA", ' font-size="11"');
    if (yL < Y1) {
      d += '<path d="M' + XC + " " + Y0 + "V" + f1(yL) + '" stroke-width="4"/>';
      d += '<path d="M' + XC + " " + f1(yL) + "V" + Y1 + '" stroke-width="4" stroke-dasharray="6 5"/>';
      d += '<path d="M' + (XC - 14) + " " + f1(yL) + "H" + (XC + 14) + '" stroke-width="1.6"/>';
      t += texte(XC + 18, yL + 4, "Lmax = " + nb(api, a.lmax, 1) + " m", ' font-size="11"');
      t += texte(XC + 18, (yL + Y1) / 2 + 16, "au-delà : magnétique non garanti", ' font-size="10.5"');
    } else {
      d += '<path d="M' + XC + " " + Y0 + "V" + Y1 + '" stroke-width="4"/>';
    }
    d += '<path d="M' + (XC + 0) + " " + Y1 + "V348" + '"/><circle cx="' + XC + '" cy="370" r="22"/>';
    t += texte(XC + 18, Y0 + 20, "-W4 4G" + s + ", " + nb(api, etat.L, 0) + " m", ' font-size="11"');
    t += texte(XC + 18, Y0 + 34, "ΔU " + nb(api, a.dUpc, 2) + " %", ' font-size="11"');
    t += texte(XC - 7, 374, "M") + texte(XC + 28, 374, "-M4 18,5 kW, IB 33,6 A", ' font-size="11"');
    /* défaut et retour par le PE, trait mixte */
    d += '<path d="M' + (XC - 40) + " " + f1(yF) + "V60" + '" stroke-width="1.4"' + MIXTE + "/>";
    d += '<path d="M' + XC + " " + f1(yF) + "H" + (XC - 40) + '" stroke-width="1.4"/>';
    d += '<path d="M' + (XC - 52) + " " + f1(yF - 30) + "V" + f1(yF - 70) + '" stroke-width="1.4" marker-end="url(#e-dp-fl)"/>';
    d += '<path d="M' + (XC - 24) + " " + f1(yF - 12) + "l-8 10 8 0 -8 10" + '" stroke-width="1.8"/>';
    t += texte(XC - 72, 74, "PE", ' font-size="11"');
    t += texte(XC - 200, yF + 4, "Id = " + nb(api, id, 0) + " A", ' font-size="11"');
    t += texte(XC - 200, yF + 18, id >= a.ia ? "déclenchement garanti" : "non garanti (Ia 624 A)", ' font-size="10.5"');
    /* verdicts */
    const lignes = [
      ["IB ≤ Ir ≤ Iz", a.okI],
      ["Icu ≥ Icc max", a.okIcu],
      ["L ≤ Lmax", a.okL],
      ["ΔU départ ≤ 3 %", a.okDU],
      ["ΔU total ≤ 5 %", a.okDUT],
    ];
    lignes.forEach((l, i) => {
      t += texte(20, 160 + i * 22, l[0] + " : " + verdict(l[1]), ' font-size="11.5"' + (l[1] ? "" : ' font-weight="700"'));
    });
    t += texte(20, 140, "chaîne de cohérence", ' font-size="11.5" font-weight="600"');
    d += "</g>";
    t += "</g>";
    dynamique.innerHTML = d + t;
    if (valeurs) valeurs.maj({ iz: a.iz, du: a.dUpc, dut: a.dUtot, lmax: a.lmax, x, id, icc });
  }

  const curseurs = api.sim.curseurs(
    "#e-depart-curseurs",
    [
      { id: "is", libelle: "Section des phases et du PE", min: 0, max: 3, pas: 1, valeur: 2, format: (v) => DEP_SECTIONS[Math.round(v)] + " mm²" },
      { id: "L", libelle: "Longueur du câble L", min: 10, max: 120, pas: 1, valeur: 55, unite: "m" },
      { id: "ir", libelle: "Réglage Ir de -Q4", min: 25, max: 40, pas: 0.5, valeur: 34, unite: "A" },
      { id: "iicu", libelle: "Pouvoir de coupure Icu", min: 0, max: 3, pas: 1, valeur: 1, format: (v) => DEP_ICU[Math.round(v)] + " kA" },
      { id: "icc", libelle: "Configuration de la source", min: 0, max: 1, pas: 1, valeur: 0, format: (v) => (v >= 0.5 ? "deux transformateurs, 8,88 kA" : "un transformateur, 3,49 kA") },
    ],
    (lus) => {
      etat.is = Math.round(lus.is);
      etat.L = lus.L;
      etat.ir = lus.ir;
      etat.iicu = Math.round(lus.iicu);
      etat.icc = Math.round(lus.icc);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: XC, y: Y0 + 0.1 * (Y1 - Y0) },
    a: { x: XC, y: Y1 },
    min: 0.1,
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
   E. Bilan de puissance du tableau général
   -------------------------------------------------------------------------- */

const NOMENCLATURE = [
  { rep: "Q2", nom: "pompe", P: 30, cos: 0.95, ku: 0.85, groupe: "procede" },
  { rep: "Q4", nom: "compresseur", P: 20, cos: 0.86, ku: 0.9, groupe: "procede" },
  { rep: "Q7", nom: "convoyeur", P: 2.6, cos: 0.8, ku: 0.8, groupe: "procede" },
  { rep: "Q5", nom: "automate", P: 1.5, cos: 0.9, ku: 1, groupe: "procede" },
  { rep: "Q3", nom: "éclairage, prises", P: 7, cos: 0.93, ku: 0.7, groupe: "batiment" },
  { rep: "Q6", nom: "atelier", P: 10, cos: 0.85, ku: 0.6, groupe: "batiment" },
];

function calculerBilan(r) {
  const U = 0.4;
  let P = 0;
  let Q = 0;
  let P1 = 0;
  let Q1 = 0;
  let somme = 0;
  const courants = NOMENCLATURE.map((d) => {
    const ku = d.rep === "Q2" ? r.kuPompe : d.rep === "Q4" ? r.kuComp : d.ku;
    const p = ku * d.P;
    const q = p * Math.tan(Math.acos(d.cos));
    const ks = d.groupe === "procede" ? r.ksProc : r.ksBat;
    P += ks * p;
    Q += ks * q;
    P1 += p;
    Q1 += q;
    const i = Math.hypot(p, q) / (Math.sqrt(3) * U);
    somme += i;
    return i;
  });
  const S = Math.hypot(P, Q);
  const IB = S / (Math.sqrt(3) * U);
  return { courants, somme, P, Q, S, IB, IB1: Math.hypot(P1, Q1) / (Math.sqrt(3) * U), cos: S > 0 ? P / S : 1, IR: IB * r.reserve };
}

function construireBilan(racine, api) {
  const conteneur = racine.querySelector("#e-bilan-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 760 360",
    role: "img",
    "aria-label": "Diagramme en barres des courants des six départs après facteur d'utilisation et des trois estimations du courant d'arrivée, avec le réglage de l'arrivée",
  });
  svg.innerHTML =
    '<defs><pattern id="e-bi-hach" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="currentColor" stroke-width="2.2"/></pattern></defs>';
  const dynamique = svgEl("g");
  svg.appendChild(dynamique);
  conteneur.appendChild(svg);

  const X0 = 70;
  const Y0 = 300;
  const HAUT = 250;
  const IMAX = 160;
  const py = (i) => Y0 - (Math.min(i, IMAX) / IMAX) * HAUT;
  const r = { kuPompe: 0.85, kuComp: 0.9, ksBat: 0.7, ksProc: 1, reserve: 1.2 };

  const valeurs = api.sim.valeurs("#e-bilan-valeurs", [
    { id: "P", libelle: "Puissance active P", unite: "kW", decimales: 2 },
    { id: "Q", libelle: "Puissance réactive Q", unite: "kvar", decimales: 2 },
    { id: "S", libelle: "Puissance apparente S", unite: "kVA", decimales: 2 },
    { id: "cos", libelle: "Facteur de puissance global", decimales: 3 },
    { id: "ib", libelle: "Courant d'emploi IB", unite: "A", decimales: 1 },
    { id: "ch", libelle: "Charge de T1, 100 kVA", unite: "%", decimales: 1 },
    { id: "ir", libelle: "IB avec réserve", unite: "A", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const b = calculerBilan(r);
    let d = TRAITS + ' stroke-width="1.4">';
    let t = ECRITS;
    d += '<path d="M' + X0 + " " + Y0 + "H740M" + X0 + " " + Y0 + "V" + (Y0 - HAUT - 10) + '"/>';
    for (let i = 0; i <= IMAX; i += 40) {
      d += '<path d="M' + (X0 - 5) + " " + f1(py(i)) + "H" + X0 + '"/>';
      t += texte(X0 - 36, py(i) + 4, String(i), ' font-size="11"');
    }
    t += texte(10, 30, "courant, en A", ' font-size="11"');
    const barres = b.courants.map((i, k) => ({ nom: NOMENCLATURE[k].rep, i, hach: false }));
    barres.push({ nom: "Σ arith.", i: b.somme, hach: true });
    barres.push({ nom: "Boucherot", i: b.IB, hach: true });
    barres.push({ nom: "réserve", i: b.IR, hach: true });
    barres.forEach((barre, k) => {
      const x = X0 + 18 + k * 72;
      const y = py(barre.i);
      if (barre.hach) d += '<rect x="' + x + '" y="' + f1(y) + '" width="46" height="' + f1(Y0 - y) + '" fill="url(#e-bi-hach)" stroke-width="1.6"/>';
      else d += '<rect x="' + x + '" y="' + f1(y) + '" width="46" height="' + f1(Y0 - y) + '" style="fill: var(--serie-1); stroke: var(--serie-1)" fill-opacity="0.75"/>';
      t += texte(x + 2, y - 6, nb(api, barre.i, 1), ' font-size="10.5"');
      t += texte(x + 2, Y0 + 18, barre.nom, ' font-size="10.5"');
    });
    d += '<path d="M' + X0 + " " + f1(py(144)) + 'H740" stroke-width="1.6" stroke-dasharray="7 5"/>';
    t += texte(560, py(144) - 6, "Ir de -Q1 = 144 A", ' font-size="11"');
    t += texte(X0 + 18, Y0 + 40, "départs après facteur d'utilisation : barres pleines ; arrivée : barres hachurées", ' font-size="10.5"');
    d += "</g>";
    t += "</g>";
    dynamique.innerHTML = d + t;
    if (valeurs) valeurs.maj({ P: b.P, Q: b.Q, S: b.S, cos: b.cos, ib: b.IB, ch: b.S, ir: b.IR });
  }

  const curseurs = api.sim.curseurs(
    "#e-bilan-curseurs",
    [
      { id: "kuPompe", libelle: "Utilisation de la pompe ku", min: 0.5, max: 1, pas: 0.05, valeur: 0.85, chiffres: 2 },
      { id: "kuComp", libelle: "Utilisation du compresseur ku", min: 0.5, max: 1, pas: 0.05, valeur: 0.9, chiffres: 2 },
      { id: "ksProc", libelle: "Simultanéité du groupe procédé ks", min: 0.6, max: 1, pas: 0.05, valeur: 1, chiffres: 2 },
      { id: "ksBat", libelle: "Simultanéité du groupe bâtiment ks", min: 0.4, max: 1, pas: 0.05, valeur: 0.7, chiffres: 2 },
      { id: "reserve", libelle: "Réserve d'extension", min: 1, max: 1.5, pas: 0.05, valeur: 1.2, chiffres: 2 },
    ],
    (lus) => {
      Object.assign(r, lus);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

const DESSIN_ANOMALIE =
  TRAITS + ' stroke-width="2"><path d="M40 50H520" stroke-width="4.5"/>' +
  '<path d="M120 50V70M120 104V200M120 104L109 78"/><path d="M116 66l8 8M124 66l-8 8"/>' +
  '<path d="M300 50V70M300 104V200M300 104L289 78"/><path d="M296 66l8 8M304 66l-8 8"/>' +
  '<ellipse cx="300" cy="128" rx="13" ry="5"/><path d="M313 128h10"/><rect x="323" y="121" width="14" height="14" rx="2"/>' +
  '<path d="M300 150H380V164"/><rect x="372" y="164" width="16" height="30" rx="1"/><path d="M368 190L386 168h6M380 194V204M369 204h22M373 209h14M377 214h6"/>' +
  '<path d="M440 50V70M440 104V200M440 104L429 78"/><path d="M436 66l8 8M444 66l-8 8"/><circle cx="440" cy="220" r="18"/></g>' +
  ECRITS + texte(130, 90, "-Q3") + texte(310, 90, "-Q6") + texte(342, 132, "300 mA") + texte(396, 184, "-F1") + texte(450, 90, "-Q4") + texte(432, 224, "M") +
  texte(80, 230, "éclairage") + texte(270, 230, "atelier") + "</g>";

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.qcm(cible, {
      id: "k1-designation",
      titre: "Lecture d'une désignation de référence",
      niveau: "fondamental",
      enonce: "<p>Que désigne la référence <code>=AIR+TGBT-KM4:A1</code> dans le dossier du site ?</p>",
      options: [
        { texte: "La borne A1 de la bobine du contacteur KM4, installé dans le tableau général, au service de la fonction air comprimé.", juste: true },
        { texte: "Le contacteur KM4 de l'armoire de l'air comprimé, alimenté par le tableau général par le câble A1." },
        { texte: "Le folio A1 du dossier de l'air comprimé, où figure le contacteur KM4 du tableau général." },
        { texte: "Le contact auxiliaire A1 du disjoncteur de l'arrivée, renvoyé vers KM4." },
      ],
      etapes: [
        { texte: "Le signe <code>=</code> ouvre l'aspect fonction : <code>AIR</code>, air comprimé." },
        { texte: "Le signe <code>+</code> ouvre l'aspect emplacement : <code>TGBT</code>, le tableau général ; le signe <code>-</code> l'aspect produit : <code>KM4</code>, un contacteur selon la table de lettres du dossier." },
        { texte: "Le signe <code>:</code> désigne une borne de ce produit : <code>A1</code>, borne de bobine.", note: "Un renvoi de folio s'écrit autrement, par exemple <code>/10.6</code> ; il ne fait pas partie de la désignation." },
      ],
      visuelCorrection: correctionEtapes(["=AIR   fonction : air comprimé", "+TGBT  emplacement : tableau général", "-KM4   produit : contacteur", ":A1    borne : A1 de la bobine"], "Décomposition de la désignation par aspects."),
    })
  );

  const p2 = 8 * 0.75;
  const q2 = p2 * Math.tan(Math.acos(0.9));
  const Pk2 = (12 + p2) * 0.9;
  const Qk2 = (9 + q2) * 0.9;
  const Ik2 = Math.hypot(Pk2, Qk2) / (Math.sqrt(3) * 0.4);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-bilan",
      titre: "Courant d'emploi d'un petit tableau",
      niveau: "fondamental",
      enonce:
        "<p>Un tableau divisionnaire à $400\\ \\mathrm{V}$ alimente une machine de $12\\ \\mathrm{kW}$, $\\cos\\varphi = 0{,}8$, $k_u = 1$, et un groupe de chauffage et ventilation " +
        "de $8\\ \\mathrm{kW}$, $\\cos\\varphi = 0{,}9$, $k_u = 0{,}75$. Facteur de simultanéité du tableau : $0{,}9$. Courant d'emploi de son arrivée, en ampères ?</p>",
      valeur: Ik2,
      unite: "A",
      tolerance: 0.015,
      chiffres: 1,
      libelleChamp: "Courant d'emploi $I_B$",
      etapes: [
        { texte: "Machine : $P_1 = 12\\ \\mathrm{kW}$, $Q_1 = 12 \\times 0{,}75 = 9\\ \\mathrm{kvar}$." },
        { texte: "Chauffage : $P_2 = 0{,}75 \\times 8 = 6\\ \\mathrm{kW}$, $\\tan\\varphi_2 = 0{,}4843$, $Q_2 = 2{,}91\\ \\mathrm{kvar}$." },
        { texte: "Simultanéité : $P = 0{,}9 \\times 18 = 16{,}2\\ \\mathrm{kW}$, $Q = 0{,}9 \\times 11{,}91 = 10{,}72\\ \\mathrm{kvar}$, $S = 19{,}42\\ \\mathrm{kVA}$." },
        { texte: "$I_B = 19\\,420/(\\sqrt3 \\times 400) = 28{,}0\\ \\mathrm{A}$.", note: "Contrôle : $19{,}4 \\times 1{,}44 = 28{,}0\\ \\mathrm{A}$." },
      ],
      visuelCorrection: correctionEtapes(
        ["machine : P = 12 kW, Q = 9 kvar", "chauffage : P = 6 kW, Q = 2,91 kvar", "× ks 0,9 : P = 16,2 kW, Q = 10,72 kvar", "S = 19,42 kVA, IB = 28,0 A"],
        "Bilan de Boucherot du tableau divisionnaire."
      ),
    })
  );

  const ia3 = 1.2 * 82;
  const lmax3 = (0.8 * 230 * 1.5) / (0.0225 * 2 * ia3);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-lmax",
      titre: "Longueur maximale du départ du convoyeur",
      niveau: "intermédiaire",
      enonce:
        "<p>Une première étude du départ du convoyeur prévoit un disjoncteur moteur de $6{,}3\\ \\mathrm{A}$, magnétique $I_m = 82\\ \\mathrm{A}$, et un câble 4G1,5 de " +
        "$70\\ \\mathrm{m}$, en TN-S. Avec la méthode conventionnelle et les données du cours, quelle est la longueur maximale protégée, en mètres ? Le câble prévu convient-il ?</p>",
      valeur: lmax3,
      unite: "m",
      tolerance: 0.015,
      chiffres: 1,
      libelleChamp: "Longueur maximale $L_{max}$",
      etapes: [
        { texte: "Courant de fonctionnement garanti : $I_a = 1{,}2 \\times 82 = 98{,}4\\ \\mathrm{A}$. PE de même section : $m = 1$." },
        { texte: "$L_{max} = \\dfrac{0{,}8 \\times 230 \\times 1{,}5}{0{,}0225 \\times 2 \\times 98{,}4} = \\dfrac{276}{4{,}428} = 62{,}3\\ \\mathrm{m}$." },
        {
          texte: "$70\\ \\mathrm{m} &gt; 62{,}3\\ \\mathrm{m}$ : le câble prévu ne convient pas. Passer en 4G2,5, $L_{max} = 103{,}9\\ \\mathrm{m}$, ou ajouter un différentiel.",
          note: "Sur l'unifilaire, on annote $L_{max}$ à côté de la longueur : le lecteur voit la marge sans refaire le calcul.",
        },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const xl = 60 + (lmax3 / 110) * 580;
        const dessin =
          TRAITS + ' stroke-width="2"><path d="M60 80H640" stroke-width="1.2"/><path d="M60 80H' + f1(xl) + '" stroke-width="5"/>' +
          '<path d="M' + f1(xl) + ' 80H' + f1(60 + (70 / 110) * 580) + '" stroke-width="5" stroke-dasharray="6 5"/>' +
          '<path d="M' + f1(xl) + ' 60V100M' + f1(60 + (70 / 110) * 580) + ' 60V100" stroke-width="1.4"/></g>' +
          ECRITS + texte(60, 50, "tableau") + texte(xl - 50, 124, "Lmax = 62,3 m") + texte(60 + (70 / 110) * 580 - 10, 50, "70 m") +
          texte(60, 150, "trait plein : défaut éliminé par le magnétique ; tirets : non garanti") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 700 170", dessin, "Comparaison de la longueur posée et de la longueur maximale protégée.");
      },
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "k4-anomalie",
      titre: "Anomalie sur un extrait d'unifilaire",
      niveau: "intermédiaire",
      consigne: "Cliquez sur l'élément dont le raccordement est erroné.",
      enonce:
        "<p>Extrait d'un unifilaire reçu pour vérification : départs éclairage, atelier avec différentiel de $300\\ \\mathrm{mA}$, compresseur. Un élément est raccordé au mauvais endroit.</p>",
      viewBox: "0 0 560 250",
      dessin: DESSIN_ANOMALIE,
      zones: [
        { x: 96, y: 56, largeur: 50, hauteur: 60, etiquette: "-Q3" },
        { x: 284, y: 112, largeur: 60, hauteur: 30, etiquette: "différentiel" },
        { x: 360, y: 156, largeur: 46, hauteur: 64, etiquette: "parafoudre -F1", juste: true },
        { x: 418, y: 196, largeur: 46, hauteur: 46, etiquette: "moteur" },
      ],
      etapes: [
        { texte: "Le parafoudre <code>-F1</code> est branché en aval du tore du différentiel de <code>-Q6</code>." },
        { texte: "Pendant un choc, son courant quitte les conducteurs actifs par le PE après le tore : le différentiel le voit comme une fuite de plusieurs kiloampères." },
        {
          texte: "Il faut le brancher sur le jeu de barres, en amont de tout différentiel, avec son déconnecteur, comme sur l'unifilaire du tableau général.",
          note: "Il ne protégeait d'ailleurs que le départ atelier.",
        },
      ],
      visuelCorrection: correctionEtapes(["parafoudre derrière le tore : choc vu comme une fuite", "déclenchement intempestif, différentiel exposé", "correction : -F1 et -F11 sur les barres, en amont"], "Position du parafoudre."),
    })
  );

  const S5 = calculerBilan({ kuPompe: 0.85, kuComp: 0.9, ksBat: 0.7, ksProc: 1, reserve: 1 }).S;
  const P5 = 54.71 + 25.5;
  const Q5 = 25.307 + 25.5 * Math.tan(Math.acos(0.95));
  const S5b = Math.hypot(P5, Q5);
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-extension",
      titre: "Seconde pompe et puissance du transformateur",
      niveau: "avancé",
      enonce:
        "<p>On ajoute au tableau général une seconde pompe identique à la première : $30\\ \\mathrm{kW}$, $\\cos\\varphi = 0{,}95$, $k_u = 0{,}85$, dans le groupe procédé " +
        "($k_s = 1$). En partant du bilan de la section E, quelle est la nouvelle puissance apparente appelée, en kVA ? Le transformateur de $100\\ \\mathrm{kVA}$ reste-t-il " +
        "suffisant avec la réserve d'extension de $20\\ \\%$ ?</p>",
      valeur: S5b,
      unite: "kVA",
      tolerance: 0.015,
      chiffres: 1,
      libelleChamp: "Puissance apparente $S$",
      etapes: [
        { texte: "Bilan initial : $P = 54{,}71\\ \\mathrm{kW}$, $Q = 25{,}31\\ \\mathrm{kvar}$, $S = " + nb(api, S5, 2) + "\\ \\mathrm{kVA}$." },
        { texte: "Seconde pompe : $P = 0{,}85 \\times 30 = 25{,}5\\ \\mathrm{kW}$, $Q = 25{,}5 \\times 0{,}3287 = 8{,}38\\ \\mathrm{kvar}$." },
        { texte: "Nouveau total : $P = 80{,}21\\ \\mathrm{kW}$, $Q = 33{,}69\\ \\mathrm{kvar}$, $S = \\sqrt{80{,}21^2 + 33{,}69^2} = 87{,}0\\ \\mathrm{kVA}$, $I_B = 125{,}6\\ \\mathrm{A}$ à $400\\ \\mathrm{V}$." },
        {
          texte: "Avec la réserve : $1{,}2 \\times 87{,}0 = 104{,}4\\ \\mathrm{kVA} &gt; 100\\ \\mathrm{kVA}$ : le transformateur n'a plus de réserve, et l'arrivée réglée à $144\\ \\mathrm{A}$ serait à $87\\ \\%$ de son réglage sans réserve.",
          note: "Décision à documenter : renoncer à la réserve, revoir $k_u$ par une mesure, ou prévoir le second transformateur, avec ses conséquences sur les pouvoirs de coupure.",
        },
      ],
      visuelCorrection: (conteneur, moteurApi) => {
        const px = (s) => 60 + (s / 120) * 560;
        const dessin =
          TRAITS + ' stroke-width="2"><path d="M60 40H' + f1(px(60.28)) + '" stroke-width="16"/><path d="M60 80H' + f1(px(87.0)) + '" stroke-width="16"/>' +
          '<path d="M60 120H' + f1(px(104.4)) + '" stroke-width="16" stroke-dasharray="10 4"/><path d="M' + f1(px(100)) + ' 20V140" stroke-width="1.6" stroke-dasharray="6 4"/></g>' +
          ECRITS + texte(px(60.28) + 8, 44, "actuel : 60,3 kVA") + texte(px(87) + 8, 84, "avec seconde pompe : 87,0 kVA") + texte(px(104.4) + 8, 124, "avec réserve : 104,4 kVA") +
          texte(px(100) - 30, 160, "T1 : 100 kVA") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 760 175", dessin, "Puissance appelée comparée à la puissance du transformateur.");
      },
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "k6-diagnostic",
      titre: "Le compresseur ne démarre plus",
      niveau: "diagnostic",
      enonce:
        "<p>Après le remplacement du démarreur <code>-U4</code>, le compresseur ne démarre pas. Un appui sur <code>-S41</code> ne produit rien. Mesures : $24\\ \\mathrm{V}$ présents en amont du contact " +
        "13-14 de <code>-Q4</code> au folio 10, $0\\ \\mathrm{V}$ en aval. La porte de l'armoire porte une étiquette \"indice D\", le dossier en main est à l'indice C. " +
        "Quelles conclusions et premières actions sont justifiées ?</p>",
      multiple: true,
      options: [
        { texte: "Le contact 13-14 de <code>-Q4</code> est ouvert : <code>-Q4</code> est déclenché ou ouvert, ou son contact auxiliaire a été mal raccordé pendant l'intervention.", juste: true },
        { texte: "Avant de poursuivre, récupérer le dossier à l'indice D : le câblage a peut-être été modifié depuis l'indice C.", juste: true },
        { texte: "La bobine de <code>-KM4</code> est coupée et doit être remplacée." },
        { texte: "Le nouveau démarreur <code>-U4</code> est défectueux, puisque c'est lui qui a été changé." },
      ],
      etapes: [
        { texte: "La tension s'arrête au contact 13-14 de <code>-Q4</code> : la chaîne de commande est interrompue en amont de <code>-S40</code>, de <code>-S41</code> et de la bobine." },
        { texte: "On ne peut rien conclure sur la bobine, qui ne reçoit pas de tension ; et <code>-U4</code> est dans le circuit de puissance, en aval de <code>-KM4</code> : il n'agit pas sur cette chaîne." },
        {
          texte: "Causes plausibles : <code>-Q4</code> ouvert ou déclenché, par exemple sur un défaut apparu à la remise sous tension, ou contact auxiliaire débranché pendant le chantier. La divergence d'indice impose de travailler sur le bon dossier.",
          note: "Si <code>-Q4</code> a déclenché, chercher la cause avant de le réarmer : défaut dans le nouveau démarreur ou dans son raccordement.",
        },
      ],
      visuelCorrection: correctionEtapes(["24 V en amont de -Q4 13-14, 0 V en aval", "chaîne coupée avant -S40, -S41 et la bobine", "vérifier -Q4 et son contact, sur le dossier indice D"], "Localisation de la coupure dans la chaîne de commande."),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-concept",
      titre: "Ce que l'unifilaire permet de calculer",
      niveau: "conceptuel",
      enonce:
        "<p>Expliquez, sans calcul, pourquoi l'unifilaire suffit pour calculer le courant de court-circuit triphasé du tableau général, mais pas le courant d'un défaut entre " +
        "une phase et la masse en bout de départ.</p>",
      motsCles: [["symetr", "equilibr"], ["une phase", "par phase", "monophase equivalent", "monophase"], ["pe", "protection", "neutre", "retour"], ["dissymetr", "desequilibr", "section"]],
      minimum: 3,
      exemple: "Trois ou quatre phrases : la symétrie, le monophasé équivalent, le chemin de retour du défaut.",
      etapes: [
        { texte: "Le court-circuit triphasé est symétrique : les trois phases sont dans le même état, et le calcul sur une phase, le monophasé équivalent, est exact. Le trait unique suffit." },
        { texte: "Un défaut phase-masse est dissymétrique : une seule phase est concernée, et le courant revient par le conducteur de protection, dont la section et la longueur fixent l'impédance de la boucle." },
        { texte: "L'unifilaire ne montre pas le PE : il faut la désignation du câble, par exemple 4G10, ou le multifilaire.", note: "C'est pour cela que la section du PE apparaît dans $m = S_{ph}/S_{PE}$." },
      ],
      visuelCorrection: correctionEtapes(["triphasé : symétrique → monophasé équivalent exact", "phase-masse : une phase + retour par le PE", "il faut la section du PE : désignation du câble ou multifilaire"], "Domaine de validité de l'unifilaire."),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

const DESSIN_TNC =
  TRAITS + ' stroke-width="2"><path d="M60 40H500M60 70H500M60 100H500"/><path d="M60 130H500"' + MIXTE + "/>" +
  '<path d="M180 40V160M180 196V250M180 196L169 166M220 70V160M220 196V250M220 196L209 166M260 100V160M260 196V250M260 196L249 166"/>' +
  '<path d="M330 130V250"' + MIXTE + "/></g>" +
  ECRITS + texte(510, 44, "L1") + texte(510, 74, "L2") + texte(510, 104, "L3") + texte(510, 134, "PEN") + texte(120, 184, "-Q8") + "</g>";

const DESSIN_RENVOIS =
  TRAITS + ' stroke-width="1.8"><rect x="236" y="30" width="28" height="22" rx="1"/><path d="M250 10V30M250 52V70"/><path d="M150 84H350" stroke-width="1"/></g>' +
  ECRITS + texte(276, 46, "-KM4") + texte(150, 104, "1-2 /04.4") + texte(150, 124, "3-4 /04.4") + texte(150, 144, "5-6 /04.4") +
  texte(270, 104, "13-14 /10.3") + texte(270, 124, "23-24 /20.5") + "</g>";

const VISUELS_QUIZ = [
  etapes(["numéro de borne et conducteur : schéma des connexions", "unifilaire : énergie et dimensionnement", "commande : logique"], "Choix du document."),
  etapes(["contacts toujours dessinés au repos", "contact à ouverture : dessiné fermé", "il s'ouvre quand on l'actionne"], "Convention de représentation."),
  etapes(["m = b - n + 1", "= 8 - 5 + 1", "= 4"], "Mailles indépendantes."),
  etapes(["= fonction, + emplacement", "- produit, : borne", "+TGBT : dans le tableau général"], "Aspects de la désignation."),
  etapes(["IB = S / (√3 U)", "= 50 000 / (√3 × 400)", "= 72,2 A"], "Courant d'emploi."),
  etapes(["PEN : neutre et protection confondus", "jamais coupé, câble 4G pour tri + N", "admis seulement à partir de 10 mm² cuivre"], "Schéma TN-C."),
  etapes(["le PEN porte la protection", "le couper isolerait les masses", "appareil tripolaire en TN-C"], "Conducteur à ne jamais couper."),
  etapes(["Σ |I_k| ≥ |Σ I_k| (inégalité triangulaire)", "ks ≤ 1 réduit encore", "somme arithmétique = majorant"], "Somme arithmétique et Boucherot."),
  etapes(["Lmax proportionnelle à la section", "65,5 × 16 / 10", "= 104,8 m"], "Longueur maximale en 16 mm²."),
  etapes(["23-24 /20.5 : folio 20, colonne 5", "folio 20 : entrées de l'automate", "c'est le retour d'état vers l'automate"], "Lecture d'un tableau de renvois."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Pour trouver le numéro de la borne sur laquelle arrive un conducteur d'un câble, quel document ouvrir en premier ?</p>",
        options: ["L'unifilaire", "Le schéma des connexions et borniers", "La note de calcul", "Le synoptique"],
        bonnes: [1],
        explication: "Le schéma des connexions donne le raccordement de chaque conducteur à chaque borne ; l'unifilaire ne montre ni conducteurs individuels ni bornes.",
        resume: "Choix du document",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Sur un schéma de commande, un contact à ouverture dessiné fermé signale que son contacteur est enclenché.</p>",
        reponse: false,
        explication: "Les contacts sont dessinés au repos, appareil hors tension : un contact à ouverture est donc toujours dessiné fermé.",
        resume: "Contacts au repos",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Un schéma connexe comporte $5$ nœuds et $8$ branches. Nombre de mailles indépendantes ?</p>",
        valeur: 4,
        unite: "",
        tolerance: 0.001,
        explication: "$m = b - n + 1 = 8 - 5 + 1 = 4$.",
        resume: "Mailles indépendantes",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Dans la désignation <code>=AIR+TGBT-Q4</code>, que représente la partie introduite par le signe <code>+</code> ?</p>",
        motsCles: [["emplacement", "lieu", "localisation", "ou se trouve", "situe"]],
        minimum: 1,
        explication: "Le signe <code>+</code> ouvre l'aspect emplacement : l'objet se trouve dans le tableau général.",
        resume: "Signe de l'emplacement",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Courant d'emploi, en ampères, d'un tableau qui appelle $50\\ \\mathrm{kVA}$ sous $400\\ \\mathrm{V}$ triphasé ?</p>",
        valeur: 50000 / (Math.sqrt(3) * 400),
        unite: "A",
        tolerance: 0.015,
        explication: "$I_B = 50\\,000/(\\sqrt3 \\times 400) = 72{,}2\\ \\mathrm{A}$.",
        resume: "Courant d'emploi",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Pour un départ triphasé avec neutre en TN-C, quelles affirmations sont exactes ?</p>",
        options: [
          { texte: "Le PEN n'est jamais coupé.", juste: true },
          { texte: "Le câble comporte quatre conducteurs.", juste: true },
          { texte: "L'appareil de protection doit être tétrapolaire." },
          { texte: "Le PEN est admis en $2{,}5\\ \\mathrm{mm^2}$." },
        ],
        multiple: true,
        explication: "Le PEN cumule neutre et protection : il n'est jamais coupé, d'où un appareil tripolaire et un câble 4G ; les règles usuelles l'excluent sous $10\\ \\mathrm{mm^2}$ en cuivre.",
        resume: "Règles du TN-C",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Sur ce multifilaire d'un départ en TN-C, quel conducteur ne doit jamais être coupé ?</p>",
        consigne: "Cliquez sur le conducteur concerné.",
        viewBox: "0 0 560 270",
        dessin: DESSIN_TNC,
        zones: [
          { x: 160, y: 200, largeur: 40, hauteur: 50, etiquette: "L1" },
          { x: 240, y: 200, largeur: 40, hauteur: 50, etiquette: "L3" },
          { x: 310, y: 180, largeur: 40, hauteur: 70, etiquette: "PEN", juste: true },
        ],
        explication: "Le PEN porte la fonction de protection : le couper laisserait les masses sans liaison au neutre de la source.",
        resume: "Conducteur à ne jamais couper",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Avec les mêmes facteurs d'utilisation, la somme arithmétique des courants des départs est toujours supérieure ou égale au courant d'arrivée calculé par Boucherot avec $k_s \\leq 1$.</p>",
        reponse: true,
        explication: "Le module d'une somme de phaseurs est au plus la somme des modules, et $k_s \\leq 1$ ne fait que réduire le résultat.",
        resume: "Somme arithmétique majorante",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>Le départ du compresseur protège $65{,}5\\ \\mathrm{m}$ en 4G10. Quelle serait sa longueur maximale protégée en 4G16, en mètres, toutes choses égales ?</p>",
        valeur: ((0.8 * 230 * 16) / (0.0225 * 2 * 624)),
        unite: "m",
        tolerance: 0.015,
        explication: "$L_{max}$ est proportionnelle à la section : $65{,}5 \\times 16/10 = 104{,}8\\ \\mathrm{m}$.",
        resume: "Longueur maximale et section",
      },
      {
        type: "schema",
        enonce: repere(9) + "<p>Sous la bobine de <code>-KM4</code>, quel renvoi mène au retour d'état vers l'automate ?</p>",
        consigne: "Cliquez sur le renvoi correspondant.",
        viewBox: "0 0 500 160",
        dessin: DESSIN_RENVOIS,
        zones: [
          { x: 144, y: 90, largeur: 90, hauteur: 20, etiquette: "1-2" },
          { x: 264, y: 90, largeur: 100, hauteur: 20, etiquette: "13-14" },
          { x: 264, y: 110, largeur: 100, hauteur: 20, etiquette: "23-24", juste: true },
        ],
        explication: "Le contact 23-24 est renvoyé au folio 20, colonne 5, le folio des entrées de l'automate ; 13-14 est l'auto-maintien du folio 10.",
        resume: "Tableau de renvois",
      },
    ],
    { titre: "Dix questions sur la documentation et la lecture de schémas" }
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
      { categorie: "Principe", question: "Que représente un schéma électrique, au sens mathématique ?", reponse: "Un graphe : les nœuds sont les équipotentielles, les branches les dipôles. Le dessin peut changer sans changer le circuit." },
      { categorie: "Formule", question: "Combien de mailles indépendantes compte un schéma connexe ?", reponse: "$m = b - n + 1$ ; un réseau radial en a zéro." },
      { categorie: "Convention", question: "Dans quel état les contacts sont-ils dessinés ?", reponse: "Au repos : appareil hors tension et sans action. Un contact à ouverture est dessiné fermé." },
      { categorie: "Convention", question: "Comment distingue-t-on un croisement d'une jonction ?", reponse: "La jonction porte un point plein ; deux traits qui se croisent sans point ne sont pas reliés." },
      { categorie: "Repérage", question: "Que signifient les signes <code>=</code>, <code>+</code>, <code>-</code> et <code>:</code> ?", reponse: "Fonction, emplacement, produit et borne : <code>=AIR+TGBT-Q4:2</code>." },
      { categorie: "Repérage", question: "Que désigne le renvoi <code>/10.6</code> ?", reponse: "Le folio 10, colonne 6, où est dessinée la bobine ou le contact correspondant." },
      { categorie: "Unifilaire", question: "Sur quelle hypothèse repose l'unifilaire ?", reponse: "La symétrie du régime triphasé : une phase représente les trois. Neutre, PE et défauts dissymétriques demandent la désignation du câble ou le multifilaire." },
      { categorie: "Câbles", question: "Que signifie 5G16 ?", reponse: "Cinq conducteurs de $16\\ \\mathrm{mm^2}$ dont un vert-jaune : départ triphasé avec neutre en TN-S." },
      { categorie: "Bilan", question: "Pourquoi la somme arithmétique des courants est-elle un majorant ?", reponse: "Les courants ne sont pas en phase et ne sont pas simultanés : $|\\sum I_k| \\leq \\sum |I_k|$, et $k_u$, $k_s$ réduisent encore.", rappel: "Tableau du site : $92{,}9\\ \\mathrm{A}$ en somme, $87{,}0\\ \\mathrm{A}$ par Boucherot." },
      { categorie: "Dossier", question: "Que faire quand le schéma et la note de calcul se contredisent ?", reponse: "Relever sur le terrain, trancher, puis fiche de modification, nouvel indice et visa." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["P = 15 + 25 = 40 kW", "Q = 15 × tan(acos 0,6) = 20 kvar", "S = √(40² + 20²) = 44,7 kVA"], "Boucherot."),
  etapes(["court-circuit triphasé symétrique", "monophasé équivalent exact", "l'unifilaire suffit"], "Validité de l'unifilaire."),
  etapes(["deux documents se contredisent", "l'arbitre est l'installation réelle", "puis fiche, nouvel indice, visa"], "Arbitrage."),
  etapes(["R_T = ρ / (2πa)", "= 100 / (2π × 0,5)", "= 31,8 Ω"], "Électrode hémisphérique."),
  etapes(["U_p,f = U_p + L' ℓ di/dt", "= 1,5 kV + 1 µH/m × 1 m × 1 kA/µs", "= 1,5 + 1,0 = 2,5 kV"], "Niveau de protection effectif."),
  etapes(["En = |écart| / √(U² + U_ref²)", "= 4,4 / √(1,17² + 1,0²) = 4,4 / 1,539", "= 2,86 > 1 : écart significatif"], "Nombre En."),
  etapes(["P = R_DS(on) × I_eff²", "= 0,030 × 12²", "= 4,32 W"], "Pertes par conduction d'un MOSFET."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Un moteur de $15\\ \\mathrm{kW}$ à $\\cos\\varphi = 0{,}6$ et un four résistif de $25\\ \\mathrm{kW}$ sont alimentés par le même tableau. Puissance apparente totale, en kVA ?</p>",
        valeur: Math.hypot(40, 15 * Math.tan(Math.acos(0.6))),
        unite: "kVA",
        tolerance: 0.015,
        explication: "$P = 40\\ \\mathrm{kW}$, $Q = 15 \\times 4/3 = 20\\ \\mathrm{kvar}$, $S = \\sqrt{40^2 + 20^2} = 44{,}7\\ \\mathrm{kVA}$, et non $25 + 25 = 50\\ \\mathrm{kVA}$.",
        resume: "Boucherot",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. L'unifilaire suffit pour calculer le courant de court-circuit triphasé d'un tableau.</p>",
        reponse: true,
        explication: "Le défaut triphasé est symétrique : le monophasé équivalent, donc le trait unique, est exact.",
        resume: "Validité de l'unifilaire",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. L'unifilaire indique 4G6, la note de calcul 4G10, pour le même câble. Que faire ?</p>",
        options: [
          "Retenir la note de calcul, plus récente",
          "Retenir l'unifilaire, document de référence de l'armoire",
          "Relever le marquage du câble sur site, puis corriger le document faux par un nouvel indice",
          "Retenir la section la plus faible par sécurité et ne rien modifier",
        ],
        bonnes: [2],
        explication: "Ni l'un ni l'autre document n'est l'arbitre : c'est l'installation réelle. On relève, on tranche, puis on corrige par une fiche de modification.",
        resume: "Arbitrer une contradiction",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Résistance, en ohms, d'une électrode hémisphérique de rayon $0{,}5\\ \\mathrm{m}$ dans un sol de $100\\ \\Omega\\,\\mathrm{m}$ ?</p>",
        valeur: 100 / (2 * Math.PI * 0.5),
        unite: "Ω",
        tolerance: 0.015,
        explication: "$R_T = \\rho/(2\\pi a) = 100/\\pi = 31{,}8\\ \\Omega$.",
        resume: "Prise de terre hémisphérique",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent. Un parafoudre de $U_p = 1{,}5\\ \\mathrm{kV}$ est raccordé par $1\\ \\mathrm{m}$ de connexions de $1\\ \\mu\\mathrm{H/m}$, sous une raideur de $1\\ \\mathrm{kA/\\mu s}$. Niveau de protection effectif, en kV ?</p>",
        valeur: 2.5,
        unite: "kV",
        tolerance: 0.01,
        explication: "$U_{p,f} = U_p + L'\\ell\\,\\mathrm{d}i/\\mathrm{d}t = 1{,}5 + 1 \\times 10^{-6} \\times 10^{9} \\times 10^{-3}\\ \\mathrm{kV} = 2{,}5\\ \\mathrm{kV}$ : d'où la règle des connexions courtes, qu'un schéma ne montre pas.",
        resume: "Niveau de protection effectif",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours Révision 10 et diagnostic de mesure. La chaîne de niveau lit $4{,}4\\ \\mathrm{cm}$ de plus que la règle de référence ; incertitudes élargies $1{,}17\\ \\mathrm{cm}$ pour la chaîne et $1{,}0\\ \\mathrm{cm}$ pour la règle. Nombre $E_n$ ?</p>",
        valeur: 4.4 / Math.hypot(1.17, 1.0),
        unite: "",
        tolerance: 0.015,
        explication: "$E_n = 4{,}4/\\sqrt{1{,}17^2 + 1{,}0^2} = 2{,}86 &gt; 1$ : l'écart est significatif, la chaîne doit être diagnostiquée.",
        resume: "Nombre En",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours MOSFET et IGBT. Un MOSFET de $R_{DS(on)} = 30\\ \\mathrm{m\\Omega}$ à sa température de fonctionnement conduit un courant efficace de $12\\ \\mathrm{A}$. Pertes par conduction, en watts ?</p>",
        valeur: 0.03 * 144,
        unite: "W",
        tolerance: 0.015,
        explication: "$P = R_{DS(on)}\\,I_{eff}^2 = 0{,}030 \\times 144 = 4{,}32\\ \\mathrm{W}$ ; c'est le courant efficace, et non moyen, qui compte.",
        resume: "Conduction d'un MOSFET",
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
    titre: "Où en suis-je sur la documentation et la lecture de schémas ?",
  });
  if (auto) ressources.push(auto);
}
