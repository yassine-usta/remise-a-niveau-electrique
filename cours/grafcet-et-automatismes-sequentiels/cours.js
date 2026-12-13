/* ==========================================================================
   cours/grafcet-et-automatismes-sequentiels/cours.js
   Grafcet et automatismes séquentiels : règles d'évolution exécutées en
   ligne, perte de jeton et recouvrement selon la traduction, arrêt sur
   détecteur à poignée, convoyeur d'expédition piloté par son Grafcet,
   exercices, quiz, cartes, révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Données numériques du cours
   -------------------------------------------------------------------------- */

/** Durée d'un transfert à rampes trapézoïdales, ou triangulaires si le palier n'est pas atteint. */
function dureeTransfert(L, v, a) {
  if (L >= (v * v) / a) return L / v + v / a;
  return 2 * Math.sqrt(L / a);
}

/* Retards fixes de la chaîne détecteur, automate, variateur : filtre 3 ms,
   sortie 0,5 ms, variateur 8 ms, valeurs du cours précédent. */
const RETARD_FIXE_MS = 11.5;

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

function texteC(x, y, contenu, options = "") {
  return texte(x, y, contenu, ' text-anchor="middle"' + options);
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

/** Rangée de boutons créée dans un conteneur ; les écouteurs sont nettoyés au départ. */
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
    if (def.bascule) bouton.setAttribute("aria-pressed", def.actif ? "true" : "false");
    const surClic = () => {
      if (def.bascule) {
        const actif = bouton.getAttribute("aria-pressed") !== "true";
        bouton.setAttribute("aria-pressed", actif ? "true" : "false");
        bouton.textContent = def.libelle + (actif ? " : oui" : " : non");
        def.action(actif);
      } else {
        def.action();
      }
    };
    bouton.textContent = def.bascule ? def.libelle + (def.actif ? " : oui" : " : non") : def.libelle;
    bouton.addEventListener("click", surClic);
    nettoyeurs.push(() => bouton.removeEventListener("click", surClic));
    conteneur.appendChild(bouton);
    boutons.push(bouton);
  }
  return boutons;
}

function poserBascule(bouton, libelle, actif) {
  if (!bouton) return;
  bouton.setAttribute("aria-pressed", actif ? "true" : "false");
  bouton.textContent = libelle + (actif ? " : oui" : " : non");
}

/* --------------------------------------------------------------------------
   Éléments de Grafcet dessinés par le script
   -------------------------------------------------------------------------- */

const LE = 56;
const HE = 44;

/** Étape centrée en x, haut en y ; role permet de la retrouver pour l'animer. */
function grEtape(x, y, numero, options = {}) {
  let s = "<g" + (options.role ? ' data-role="' + options.role + '"' : "") + ">";
  if (!options.sansFond) s += '<rect data-fond="1" x="' + f1(x - LE / 2) + '" y="' + f1(y) + '" width="' + LE + '" height="' + HE + '" fill="currentColor" fill-opacity="' + (options.active ? "0.16" : "0") + '" stroke="none"/>';
  s += TRAITS + ' stroke-width="' + (options.active ? "3" : "2") + '" data-cadre="1"><rect x="' + f1(x - LE / 2) + '" y="' + f1(y) + '" width="' + LE + '" height="' + HE + '"/>';
  if (options.initiale) s += '<rect x="' + f1(x - LE / 2 + 5) + '" y="' + f1(y + 5) + '" width="' + (LE - 10) + '" height="' + (HE - 10) + '"/>';
  s += "</g>" + ECRITS + texteC(x, y + 26, String(numero), ' font-size="15" font-weight="600"') + "</g>";
  s += '<circle data-jeton="1" cx="' + f1(x) + '" cy="' + f1(y + HE - 8) + '" r="5" fill="currentColor" opacity="' + (options.active ? "1" : "0") + '"/>';
  return s + "</g>";
}

/** Transition horizontale en x, y, réceptivité écrite à droite ou à gauche. */
function grTransition(x, y, recept, options = {}) {
  const gauche = options.gauche;
  let s = "<g" + (options.role ? ' data-role="' + options.role + '"' : "") + ">";
  s += TRAITS + ' stroke-width="' + (options.fin ? "1.4" : "3.4") + '" data-barre="1"><path d="M' + f1(x - 16) + " " + f1(y) + "H" + f1(x + 16) + '"/></g>';
  s += TRAITS + ' stroke-width="2" data-chevron="1" opacity="0"><path d="M' + f1(x - 34) + " " + f1(y - 7) + "L" + f1(x - 24) + " " + f1(y) + "L" + f1(x - 34) + " " + f1(y + 7) + '"/></g>';
  s += ECRITS + (gauche ? texte(x - 46, y + 4, recept, ' text-anchor="end"') : texte(x + 24, y + 4, recept)) + "</g>";
  return s + "</g>";
}

function grLien(points) {
  return '<path d="' + chemin(points) + '"/>';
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
  construireRegles(racine, api);
  construireTraduction(racine, api);
  construireArret(racine, api);
  construireConvoyeur(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-methodes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #i-es-tableau, #j-tableau, #i-code"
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
    ["#d-convoyeur-figure svg", 2.0],
    ["#e-elements-figure svg", 1.8],
    ["#e-structures-figure svg", 2.0],
    ["#e-ladder-figure svg", 2.2],
    ["#f-schema-principal svg", 2.8],
    ["#h-cycle-figure svg", 1.8],
    ["#i-architecture-figure svg", 2.0],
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
    api.exercice.qcm(cible, {
      id: "gr-c1-bascule",
      titre: "Bascule à enclenchement prioritaire",
      niveau: "fondamental",
      enonce: "<p>Une mémoire obéit à $Q^{+} = S + \\overline{R}\\cdot Q$. Que vaut $Q^{+}$ si $S = 1$ et $R = 1$ en même temps, avec $Q = 0$ ?</p>",
      options: [
        { texte: "$Q^{+} = 1$ : l'activation l'emporte", juste: true },
        { texte: "$Q^{+} = 0$ : la remise à zéro l'emporte" },
        { texte: "$Q^{+}$ garde sa valeur, $0$" },
        { texte: "La valeur est indéterminée" },
      ],
      etapes: [
        { texte: "$Q^{+} = 1 + \\overline{1}\\cdot 0 = 1 + 0 = 1$." },
        { texte: "Le terme $S$ n'est pas multiplié par $\\overline{R}$ : c'est l'enclenchement qui est prioritaire.", note: "C'est exactement la règle 5 du Grafcet : une étape à la fois activée et désactivée reste active." },
      ],
      visuelCorrection: correctionEtapes(["Q+ = S + /R · Q", "   = 1 + 0 · 0", "   = 1 : enclenchement prioritaire"], "Bascule à enclenchement prioritaire."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "gr-c2-freinage",
      titre: "Distance de freinage d'un convoyeur",
      niveau: "fondamental",
      enonce:
        "<p>Un convoyeur roule à $v = 0{,}40\\ \\mathrm{m/s}$ et freine avec une décélération constante $a = 0{,}80\\ \\mathrm{m/s^2}$. Distance parcourue pendant le freinage, en millimètres ?</p>",
      valeur: (0.4 * 0.4) / (2 * 0.8) * 1000,
      unite: "mm",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Distance $d_f$",
      etapes: [
        { texte: "Durée du freinage : $v/a = 0{,}40/0{,}80 = 0{,}5\\ \\mathrm{s}$." },
        { texte: "Distance : $d_f = v^2/(2a) = 0{,}16/1{,}6 = 0{,}100\\ \\mathrm{m} = 100\\ \\mathrm{mm}$.", note: "Contrôle : vitesse moyenne $0{,}20\\ \\mathrm{m/s}$ pendant $0{,}5\\ \\mathrm{s}$, soit $0{,}10\\ \\mathrm{m}$." },
      ],
      visuelCorrection: visuelFreinage,
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "gr-c3-front",
      titre: "Durée d'un front montant",
      niveau: "fondamental",
      enonce: "<p>Dans un automate, pendant combien de temps la variable $\\uparrow B1$, front montant de B1, vaut-elle $1$ ?</p>",
      options: [
        { texte: "Pendant un seul cycle de scrutation, celui où B1 passe de $0$ à $1$", juste: true },
        { texte: "Tant que B1 vaut $1$" },
        { texte: "Pendant une durée fixe de $100\\ \\mathrm{ms}$" },
        { texte: "Jusqu'à ce que B1 retombe" },
      ],
      etapes: [
        { texte: "Le front compare la valeur lue au cycle courant et celle du cycle précédent : $\\uparrow B1 = B1_n \\cdot \\overline{B1_{n-1}}$." },
        { texte: "Au cycle suivant, $B1_{n-1} = 1$ et le front retombe : il dure $T_c$.", note: "Une réceptivité sur front ne peut donc être franchie qu'une fois par changement d'état, ce qui rompt les boucles d'évolution." },
      ],
      visuelCorrection: visuelFront,
    })
  );
}

function visuelFreinage(conteneur, moteurApi) {
  const X = (t) => 80 + t * 900;
  const Y = (v) => 200 - v * 380;
  let s = TRAITS + ' stroke-width="1.4"><path d="M80 200H700M80 210V30"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="' + chemin([[X(0), Y(0.4)], [X(0.1), Y(0.4)], [X(0.6), Y(0)], [X(0.65), Y(0)]]) + '"/></g>';
  s += '<path d="M' + f1(X(0.1)) + " " + f1(Y(0.4)) + "L" + f1(X(0.6)) + " " + f1(Y(0)) + "L" + f1(X(0.1)) + " " + f1(Y(0)) + 'Z" fill="currentColor" fill-opacity="0.15" stroke="none"/>';
  s += ECRITS + texte(30, 30, "v (m/s)") + texte(660, 222, "t (s)") + texte(X(0) - 40, Y(0.4) + 4, "0,40") + texteC(X(0.1), 222, "0") + texteC(X(0.6), 222, "0,5");
  s += texte(X(0.2), Y(0.1), "aire = v²/(2a) = 0,100 m") + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 240", s, "La distance de freinage est l'aire du triangle sous la courbe de vitesse.");
}

function visuelFront(conteneur, moteurApi) {
  const x0 = 120;
  const pas = 70;
  let grille = "";
  for (let k = 0; k <= 8; k += 1) grille += '<path d="M' + (x0 + k * pas) + ' 30V190"/>';
  let s = TRAITS + ' stroke-width="1" opacity="0.4">' + grille + "</g>";
  s += TRAITS + ' stroke-width="2.6"><path d="' + chemin([[x0, 90], [x0 + 2.4 * pas, 90], [x0 + 2.4 * pas, 50], [x0 + 8 * pas, 50]]) + '"/>';
  s += '<path d="' + chemin([[x0, 170], [x0 + 3 * pas, 170], [x0 + 3 * pas, 130], [x0 + 4 * pas, 130], [x0 + 4 * pas, 170], [x0 + 8 * pas, 170]]) + '"/></g>';
  s += ECRITS + texte(20, 76, "B1 réel") + texte(20, 156, "↑B1 lu") + texte(x0, 210, "un trait vertical par lecture des entrées : le front dure un cycle Tc") + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 220", s, "Front montant : vrai au seul cycle qui voit le passage de 0 à 1.");
}

/* --------------------------------------------------------------------------
   E. Règles d'évolution : Grafcet exact, sélection et parallélisme
   -------------------------------------------------------------------------- */

const REG_TRANSITIONS = [
  { id: "a", amont: [0], aval: [1, 2] },
  { id: "e", amont: [0], aval: [5] },
  { id: "b", amont: [1], aval: [3] },
  { id: "c", amont: [2], aval: [4] },
  { id: "d", amont: [3, 4], aval: [0] },
  { id: "f", amont: [5], aval: [0] },
];

/** Évolue jusqu'à stabilité ; renvoie la suite des situations et les diagnostics. */
function evoluerGrafcet(situation, entrees) {
  const suite = [Array.from(situation).sort((p, q) => p - q)];
  const franchies = new Set();
  const instables = new Set();
  let courante = new Set(situation);
  let doublons = false;
  let conflit = false;
  let boucle = false;
  const vues = new Set([suite[0].join(",")]);
  const activees = new Set();
  for (let iteration = 0; iteration < 12; iteration += 1) {
    const franchissables = REG_TRANSITIONS.filter((t) => t.amont.every((k) => courante.has(k)) && entrees[t.id]);
    if (!franchissables.length) break;
    if (franchissables.some((t) => t.id === "a") && franchissables.some((t) => t.id === "e")) conflit = true;
    const desactiver = new Set();
    const activer = new Set();
    for (const t of franchissables) {
      franchies.add(t.id);
      for (const k of t.amont) desactiver.add(k);
      for (const k of t.aval) {
        if (activer.has(k)) doublons = true;
        activer.add(k);
      }
    }
    const suivante = new Set(courante);
    for (const k of desactiver) suivante.delete(k);
    for (const k of activer) {
      if (suivante.has(k)) doublons = true;
      suivante.add(k);
    }
    for (const k of desactiver) if (activees.has(k)) instables.add(k);
    for (const k of activer) activees.add(k);
    courante = suivante;
    const cle = Array.from(courante).sort((p, q) => p - q).join(",");
    suite.push(Array.from(courante).sort((p, q) => p - q));
    if (vues.has(cle)) {
      boucle = true;
      break;
    }
    vues.add(cle);
  }
  if (!boucle) {
    const encore = REG_TRANSITIONS.some((t) => t.amont.every((k) => courante.has(k)) && entrees[t.id]);
    if (encore) boucle = true;
  }
  return { situation: courante, suite, franchies, instables, doublons, conflit, boucle };
}

function construireRegles(racine, api) {
  const conteneur = racine.querySelector("#e-regles-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 440",
    role: "img",
    "aria-label": "Grafcet à sélection et parallélisme dont la situation évolue selon les réceptivités choisies",
  });
  const pos = { 0: [300, 30], 1: [210, 160], 2: [390, 160], 3: [210, 270], 4: [390, 270], 5: [640, 160] };
  let liens = TRAITS + ' stroke-width="2">';
  liens += grLien([[300, 74], [300, 96]]) + grLien([[300, 96], [640, 96]]);
  liens += grLien([[300, 96], [300, 132]]) + '<path d="M180 132H420M180 138H420"/>';
  liens += grLien([[210, 138], [210, 160]]) + grLien([[390, 138], [390, 160]]);
  liens += grLien([[210, 204], [210, 270]]) + grLien([[390, 204], [390, 270]]);
  liens += grLien([[210, 314], [210, 340]]) + grLien([[390, 314], [390, 340]]) + '<path d="M180 340H420M180 346H420"/>';
  liens += grLien([[300, 346], [300, 400], [70, 400], [70, 12], [300, 12], [300, 30]]);
  liens += grLien([[640, 96], [640, 160]]) + grLien([[640, 204], [640, 270], [780, 270], [780, 12], [300, 12]]);
  liens += '<path d="M70 230V200" marker-end="url(#e-rg-m)"/><path d="M780 170V140" marker-end="url(#e-rg-m)"/>';
  liens += "</g>";
  let html = "<defs>" + marqueur("e-rg-m") + "</defs>" + liens;
  for (const [n, [x, y]] of Object.entries(pos)) html += grEtape(x, y, n, { initiale: n === "0", role: "x" + n });
  html += grTransition(300, 116, "a", { role: "ta" });
  html += grTransition(640, 128, "e", { role: "te" });
  html += grTransition(210, 237, "b", { role: "tb" });
  html += grTransition(390, 237, "c", { role: "tc" });
  html += grTransition(300, 372, "d", { role: "td" });
  html += grTransition(640, 237, "f", { role: "tf" });
  html += ECRITS + texte(470, 120, "trait simple : sélection", ' font-size="11"') + texte(440, 345, "double trait : synchronisation", ' font-size="11"') + texte(20, 432, "jeton et fond grisé : étape active ; trait épais : transition validée ; chevron : franchie à la dernière évolution", ' font-size="11"') + "</g>";
  svg.innerHTML = html;
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const entrees = { a: false, b: false, c: false, d: false, e: false, f: false };
  let situation = new Set([0]);
  let dernier = { suite: [[0]], franchies: new Set(), instables: new Set(), doublons: false, conflit: false, boucle: false };

  const valeurs = api.sim.valeurs("#e-regles-valeurs", [
    { id: "situation", libelle: "Situation stable", format: (v) => v },
    { id: "suite", libelle: "Situations traversées", format: (v) => v },
    { id: "remarque", libelle: "Diagnostic", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function nomSituation(liste) {
    return "{" + liste.join(", ") + "}";
  }

  function rendre() {
    for (let n = 0; n <= 5; n += 1) {
      const g = role("x" + n);
      if (!g) continue;
      const active = situation.has(n);
      g.querySelector("[data-fond]").setAttribute("fill-opacity", active ? "0.16" : "0");
      g.querySelector("[data-cadre]").setAttribute("stroke-width", active ? "3" : "2");
      g.querySelector("[data-jeton]").setAttribute("opacity", active ? "1" : "0");
    }
    for (const t of REG_TRANSITIONS) {
      const g = role("t" + t.id);
      if (!g) continue;
      const validee = t.amont.every((k) => situation.has(k));
      g.querySelector("[data-barre]").setAttribute("stroke-width", validee ? "3.4" : "1.4");
      g.querySelector("[data-chevron]").setAttribute("opacity", dernier.franchies.has(t.id) ? "1" : "0");
    }
    const remarques = [];
    if (dernier.conflit) remarques.push("a et e franchies ensemble depuis l'étape 0 : sélection non exclusive, jeton dupliqué");
    if (dernier.instables.size) remarques.push("étapes instables traversées : " + Array.from(dernier.instables).sort().join(", "));
    if (dernier.doublons && !dernier.conflit) remarques.push("une étape déjà active est réactivée : jetons fusionnés");
    if (dernier.boucle) remarques.push("aucune situation stable : boucle sans fin, recherche arrêtée");
    if (!remarques.length) remarques.push(dernier.franchies.size ? "évolution normale" : "aucune transition franchissable");
    if (valeurs) {
      valeurs.maj({
        situation: nomSituation(Array.from(situation).sort((p, q) => p - q)) + (dernier.boucle ? ", instable" : ""),
        suite: dernier.suite.map(nomSituation).join(" → "),
        remarque: remarques.join(" ; "),
      });
    }
  }

  function evoluer() {
    dernier = evoluerGrafcet(situation, entrees);
    situation = dernier.situation;
    rendre();
  }

  const definitions = ["a", "b", "c", "d", "e", "f"].map((id) => ({
    libelle: "Réceptivité " + id,
    bascule: true,
    actif: false,
    action: (actif) => {
      entrees[id] = actif;
      evoluer();
    },
  }));
  definitions.push({
    libelle: "Initialiser, situation {0}",
    action: () => {
      situation = new Set([0]);
      dernier = { suite: [[0]], franchies: new Set(), instables: new Set(), doublons: false, conflit: false, boucle: false };
      evoluer();
    },
  });
  rangeeBoutons(racine.querySelector("#e-regles-boutons"), definitions);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Traduction : perte de jeton, recouvrement, deux temps
   -------------------------------------------------------------------------- */

const NOMS_METHODES = [
  "équations, désactivation par la transition, ordre croissant",
  "équations, désactivation par l'étape suivante, ordre croissant",
  "deux temps : transitions, puis R, puis S",
];
const NB_CYCLES = 16;

/** Exécute un cycle d'automate selon la méthode ; renvoie le nouvel état et le nombre d'activations. */
function cycleTraduction(methode, X, r) {
  const n = X.length;
  const avant = X.slice();
  const Y = X.slice();
  if (methode === 0) {
    for (let i = 0; i < n; i += 1) {
      const p = (i + n - 1) % n;
      Y[i] = (Y[p] && r[p]) || (Y[i] && !r[i]) ? 1 : 0;
    }
  } else if (methode === 1) {
    for (let i = 0; i < n; i += 1) {
      const p = (i + n - 1) % n;
      const s = (i + 1) % n;
      Y[i] = (Y[p] && r[p]) || (Y[i] && !Y[s]) ? 1 : 0;
    }
  } else {
    const T = avant.map((x, i) => (x && r[i] ? 1 : 0));
    for (let i = 0; i < n; i += 1) if (T[i]) Y[i] = 0;
    for (let i = 0; i < n; i += 1) if (T[i]) Y[(i + 1) % n] = 1;
  }
  let activations = 0;
  for (let i = 0; i < n; i += 1) if (Y[i] && !avant[i]) activations += 1;
  return { X: Y, activations };
}

function construireTraduction(racine, api) {
  const conteneur = racine.querySelector("#e-traduction-vivant");
  if (!conteneur) return;
  const x0 = 130;
  const larg = 45;
  const lignes = [50, 95, 140, 185];
  const svg = svgEl("svg", {
    viewBox: "0 0 900 300",
    role: "img",
    "aria-label": "Chronogramme des variables d'étapes X0 à X3 sur seize cycles d'automate, selon la méthode de traduction",
  });
  let grille = "";
  for (let k = 0; k <= NB_CYCLES + 1; k += 1) grille += '<path d="M' + (x0 + k * larg) + ' 22V250"/>';
  for (const y of lignes.concat([230])) grille += '<path d="M' + x0 + " " + (y + 8) + "H" + (x0 + (NB_CYCLES + 1) * larg) + '"/>';
  svg.innerHTML =
    TRAITS + ' stroke-width="1" opacity="0.35">' + grille + "</g>" +
    '<g data-role="cases" fill="currentColor" stroke="none" fill-opacity="0.55"></g>' +
    TRAITS + ' stroke-width="2.4" data-role="cadre"><rect x="0" y="16" width="' + larg + '" height="240" rx="4"/></g>' +
    ECRITS +
    ["X0", "X1", "X2", "X3"].map((n, i) => texte(20, lignes[i] + 2, n + " étape " + i, ' font-size="11"')).join("") +
    texte(20, 240, "actives", ' font-size="11"') +
    '<g data-role="nombres"></g>' +
    texte(x0, 290, "cycle de scrutation n, de 0 à 16 ; case pleine : étape active à la fin du cycle", ' font-size="11"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { methode: 0, r: [1, 0, 0, 0], k: NB_CYCLES };

  const valeurs = api.sim.valeurs("#e-traduction-valeurs", [
    { id: "methode", libelle: "Traduction", format: (v) => v },
    { id: "cycle", libelle: "Cycle affiché", format: (v) => v },
    { id: "actives", libelle: "Étapes actives à ce cycle", format: (v) => v },
    { id: "anomalie", libelle: "Anomalies sur les cycles affichés", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function historique() {
    let X = [1, 0, 0, 0];
    const etats = [{ X: X.slice(), activations: 0 }];
    for (let k = 1; k <= NB_CYCLES; k += 1) {
      const res = cycleTraduction(etat.methode, X, etat.r);
      X = res.X;
      etats.push({ X: X.slice(), activations: res.activations });
    }
    return etats;
  }

  function rendre() {
    const etats = historique();
    const kMax = etat.k;
    let cases = "";
    let nombres = "";
    const anomalies = [];
    for (let k = 0; k <= kMax; k += 1) {
      const { X, activations } = etats[k];
      X.forEach((x, i) => {
        if (x) cases += '<rect x="' + (x0 + k * larg + 5) + '" y="' + (lignes[i] - 14) + '" width="' + (larg - 10) + '" height="22" rx="3"/>';
      });
      const nb = X.reduce((s, x) => s + x, 0);
      nombres += texteC(x0 + k * larg + larg / 2, 242, String(nb), nb === 1 ? "" : ' font-weight="700"');
      if (nb === 0 && !anomalies.some((m) => m.startsWith("perte"))) anomalies.push("perte de jeton au cycle " + k);
      if (nb > 1 && !anomalies.some((m) => m.startsWith("recouvrement"))) anomalies.push("recouvrement au cycle " + k + ", " + nb + " étapes actives");
      if (activations > 1 && !anomalies.some((m) => m.startsWith("cascade"))) anomalies.push("cascade au cycle " + k + ", " + activations + " étapes activées");
    }
    role("cases").innerHTML = cases;
    role("nombres").innerHTML = nombres;
    role("cadre").querySelector("rect").setAttribute("x", String(x0 + kMax * larg));
    const X = etats[kMax].X;
    if (valeurs) {
      valeurs.maj({
        methode: NOMS_METHODES[etat.methode],
        cycle: String(kMax),
        actives: X.map((x, i) => (x ? "X" + i : null)).filter(Boolean).join(", ") || "aucune",
        anomalie: anomalies.length ? anomalies.join(" ; ") : "aucune : une étape active à chaque cycle",
      });
    }
  }

  rangeeBoutons(
    racine.querySelector("#e-traduction-boutons"),
    [0, 1, 2, 3].map((i) => ({
      libelle: "r" + i,
      bascule: true,
      actif: i === 0,
      action: (actif) => {
        etat.r[i] = actif ? 1 : 0;
        rendre();
      },
    }))
  );

  const curseurs = api.sim.curseurs(
    "#e-traduction-curseurs",
    [{ id: "methode", libelle: "Méthode de traduction", min: 0, max: 2, pas: 1, valeur: 0, format: (v) => NOMS_METHODES[Math.round(v)] }],
    (lues) => {
      etat.methode = Math.round(lues.methode);
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  const lecteur = api.sim.lecteur("#e-traduction-lecteur", {
    de: 0,
    a: NB_CYCLES + 0.999,
    duree: 12,
    boucle: false,
    auto: false,
    libelle: "Déroulement des cycles de scrutation, un par colonne",
    rappel: (valeur) => {
      etat.k = Math.max(0, Math.min(NB_CYCLES, Math.floor(valeur)));
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(NB_CYCLES + 0.5);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   H. Arrêt sur détecteur : poignée et curseurs
   -------------------------------------------------------------------------- */

function construireArret(racine, api) {
  const conteneur = racine.querySelector("#h-arret-vivant");
  if (!conteneur) return;
  const pMin = -250;
  const pMax = 80;
  const X = (p) => 110 + (p - pMin) * 2.2;
  const yBande = 150;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 260",
    role: "img",
    "aria-label": "Arrêt d'une palette sur le tablier : position du détecteur, distance d'arrêt et dispersion",
  });
  svg.innerHTML =
    TRAITS + ' stroke-width="2"><rect x="40" y="' + yBande + '" width="830" height="20" rx="6"/>' +
    '<path d="M' + f1(X(0)) + ' 40V214"/></g>' +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="5 4"><rect x="' + f1(X(-20)) + '" y="46" width="' + f1(X(20) - X(-20)) + '" height="164"/>' +
    '<path data-role="faisceau" d="M0 118V148"/></g>' +
    '<rect data-role="bandeau" x="0" y="96" width="0" height="50" fill="currentColor" fill-opacity="0.22" stroke="none"/>' +
    TRAITS + ' stroke-width="2.4"><path data-role="palette" d="M40 100H0V146H40"/></g>' +
    TRAITS + ' stroke-width="1.6"><path data-role="cote" d=""/></g>' +
    TRAITS + ' stroke-width="1.6"><path d="M' + f1(X(pMin)) + " 112H" + f1(X(0)) + '" stroke-dasharray="2 4"/></g>' +
    ECRITS +
    texteC(X(0), 32, "position visée", ' font-size="11"') +
    texteC(X(0), 230, "fenêtre ±20 mm en tirets", ' font-size="11"') +
    texte(X(pMin), 250, "glisser le détecteur B2 sur la ligne pointillée, à gauche de la position visée", ' font-size="11"') +
    '<g data-role="etiquettes"></g>' +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { b2: -99, v: 0.3, a: 0.5, Tc: 12 };

  const valeurs = api.sim.valeurs("#h-arret-valeurs", [
    { id: "tr", libelle: "Temps de réaction tr", format: (v) => v },
    { id: "d", libelle: "Distance d'arrêt après B2", format: (v) => v },
    { id: "disp", libelle: "Dispersion v Tc", unite: "mm", decimales: 1 },
    { id: "pos", libelle: "Bord avant de la palette par rapport à la position visée", format: (v) => v },
    { id: "verdict", libelle: "Verdict", format: (v) => v },
    { id: "conseil", libelle: "B2 conseillé à", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const trMin = (RETARD_FIXE_MS + etat.Tc) / 1000;
    const trMax = (RETARD_FIXE_MS + 2 * etat.Tc) / 1000;
    const frein = (etat.v * etat.v) / (2 * etat.a);
    const dMin = (etat.v * trMin + frein) * 1000;
    const dMax = (etat.v * trMax + frein) * 1000;
    const pA = etat.b2 + dMin;
    const pB = etat.b2 + dMax;
    const xa = X(Math.min(pA, pMax));
    const xb = X(Math.min(pB, pMax));
    const bandeau = role("bandeau");
    bandeau.setAttribute("x", f1(xa));
    bandeau.setAttribute("width", f1(Math.max(2, xb - xa)));
    const xm = X(Math.min((pA + pB) / 2, pMax));
    role("palette").setAttribute("d", "M40 100H" + f1(xm) + "V146H40");
    role("faisceau").setAttribute("d", "M" + f1(X(etat.b2)) + " 118V148");
    const xb2 = X(etat.b2);
    role("cote").setAttribute("d", "M" + f1(xb2) + " 186V200M" + f1(xb2) + " 193H" + f1(xm) + "M" + f1(xm) + " 186V200");
    role("etiquettes").innerHTML =
      texteC((xb2 + xm) / 2, 214, "d = " + dec(api, (dMin + dMax) / 2, 2) + " mm", ' font-size="11"') +
      texteC(xb2, 94, "B2", ' font-weight="600"') +
      (pB > pMax ? texte(X(pMax) - 160, 90, "palette au-delà du cadre", ' font-size="11"') : "");
    const dedans = pA >= -20 && pB <= 20;
    if (valeurs) {
      valeurs.maj({
        tr: dec(api, trMin * 1000, 1) + " à " + dec(api, trMax * 1000, 1) + " ms",
        d: dec(api, dMin, 2) + " à " + dec(api, dMax, 2) + " mm, dont freinage " + dec(api, frein * 1000, 2) + " mm",
        disp: dMax - dMin,
        pos: dec(api, pA, 2) + " à " + dec(api, pB, 2) + " mm",
        verdict: dedans ? "arrêt dans la fenêtre de ±20 mm" : "arrêt hors tolérance : déplacer B2 ou changer la rampe",
        conseil: dec(api, (dMin + dMax) / 2, 2) + " mm en amont de la position visée",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#h-arret-curseurs",
    [
      { id: "v", libelle: "Vitesse de palier $v$", min: 0.1, max: 0.6, pas: 0.01, valeur: 0.3, unite: "m/s", chiffres: 2 },
      { id: "a", libelle: "Rampe de décélération $a$", min: 0.2, max: 1.5, pas: 0.05, valeur: 0.5, unite: "m/s²", chiffres: 2 },
      { id: "Tc", libelle: "Temps de cycle $T_c$", min: 2, max: 40, pas: 1, valeur: 12, unite: "ms" },
    ],
    (lues) => {
      etat.v = lues.v;
      etat.a = lues.a;
      etat.Tc = lues.Tc;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: X(pMin), y: 112 },
    a: { x: X(0), y: 112 },
    min: pMin,
    max: 0,
    pas: 1,
    valeur: etat.b2,
    libelle: "Position du détecteur B2",
    format: (v) => dec(api, v, 0) + " mm",
    rappel: (mesure) => {
      etat.b2 = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   I. Convoyeur d'expédition piloté par son Grafcet
   -------------------------------------------------------------------------- */

const CV = {
  h: 0.01,
  a: 0.5,
  longueur: 0.6,
  stopPesee: 3.0,
  stopEtiq: 4.2,
  sortie: 5.1,
  entree: 0.6,
  b1: 0.3,
  gardes: { 1: 12, 3: 6, 8: 8 },
};

function etatInitialConvoyeur() {
  const X = {};
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 20, 21, 22]) X[n] = false;
  X[0] = true;
  X[20] = true;
  return {
    t: 0,
    X,
    depuis: {},
    u: 0,
    palette: null,
    finEtq: 0,
    ack: false,
    b4Avant: false,
    avAvant: false,
    tm2Depuis: null,
    etqDepuis: null,
    acqAvant: false,
    acqImpulsion: 0,
    dernierT0: null,
    cycle: null,
    expediees: 0,
    rejetees: 0,
    tampon: 0,
    sorties: { AV: false, ETQ: false, ENR: false, H3: false, H4: false },
  };
}

function capteursConvoyeur(s, v) {
  const frein = (v * v) / (2 * CV.a);
  const q = {
    b1: CV.b1,
    b2: CV.stopPesee - frein,
    b3: CV.stopEtiq - frein,
    b4: CV.sortie - frein,
  };
  const p = s.palette;
  const voit = (x) => Boolean(p) && p.f - CV.longueur <= x && x <= p.f;
  return { B1: voit(q.b1), B2: voit(q.b2), B3: voit(q.b3), B4: voit(q.b4), q };
}

/** Un cycle d'automate : transitions sur la situation figée, R, S, actions. */
function scanConvoyeur(s, reg) {
  const X = s.X;
  const c = capteursConvoyeur(s, reg.v);
  const duree = (n) => (X[n] ? s.t - (s.depuis[n] || 0) : 0);
  const pret = !reg.urgence;
  const fb4 = s.b4Avant && !c.B4;
  const acq = s.acqImpulsion > 0;
  const facq = acq && !s.acqAvant;
  const gel = X[21];
  const MOK = !reg.horsTolerance;
  const VN = s.u === 0;
  if (X[2] && VN) {
    if (s.tm2Depuis === null) s.tm2Depuis = s.t;
  } else s.tm2Depuis = null;
  const tm2 = s.tm2Depuis === null ? 0 : s.t - s.tm2Depuis;
  const vide = !(c.B1 || c.B2 || c.B3 || c.B4);
  if (X[22]) {
    for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) X[n] = false;
    X[0] = true;
    s.depuis[0] = s.t;
  }
  const T = {
    0: X[0] && c.B1 && reg.auto && !gel,
    1: X[1] && c.B2 && !gel,
    "2a": X[2] && tm2 >= 1.0 && MOK && !gel,
    "2b": X[2] && tm2 >= 1.0 && !MOK && !gel,
    3: X[3] && c.B3 && !gel,
    4: X[4] && s.finEtq > 0 && !gel,
    6: X[6] && (s.ack || duree(6) >= 5.0) && !gel,
    7: X[5] && X[7] && !gel,
    8: X[8] && fb4 && !gel,
    9: X[9] && facq && !c.B2 && !gel,
    20: X[20] && (duree(1) >= CV.gardes[1] || duree(3) >= CV.gardes[3] || duree(8) >= CV.gardes[8] || !pret),
    21: X[21] && facq && vide,
    22: X[22] && X[0],
  };
  const R = (n) => {
    X[n] = false;
  };
  const S = (n) => {
    if (!X[n]) s.depuis[n] = s.t;
    X[n] = true;
  };
  if (T[0]) R(0);
  if (T[1]) R(1);
  if (T["2a"] || T["2b"]) R(2);
  if (T[3]) R(3);
  if (T[4]) R(4);
  if (T[6]) R(6);
  if (T[7]) {
    R(5);
    R(7);
  }
  if (T[8]) R(8);
  if (T[9]) R(9);
  if (T[20]) R(20);
  if (T[21]) R(21);
  if (T[22]) R(22);
  if (T[0]) S(1);
  if (T[1]) S(2);
  if (T["2a"]) S(3);
  if (T["2b"]) S(9);
  if (T[3]) {
    S(4);
    S(6);
  }
  if (T[4]) S(5);
  if (T[6]) S(7);
  if (T[7]) S(8);
  if (T[8] || T[9]) S(0);
  if (T[20]) S(21);
  if (T[21]) S(22);
  if (T[22]) S(20);

  if (T[0]) {
    if (s.dernierT0 !== null) s.cycle = s.t - s.dernierT0;
    s.dernierT0 = s.t;
  }
  if (T[6] && !s.ack) s.tampon += 1;
  if (T[8]) s.expediees += 1;
  if (T["2b"]) s.rejetees += 1;

  const AV = (X[1] || X[3] || X[8]) && !X[21] && pret;
  s.sorties = { AV, ETQ: X[4] && VN && !AV, ENR: X[6], H3: X[21], H4: X[9] };
  s.b4Avant = c.B4;
  s.acqAvant = acq;
}

/** Évolution physique pendant h : bande, palette, étiqueteuse, supervision. */
function physiqueConvoyeur(s, reg, h) {
  const depart = s.sorties.AV && !s.avAvant;
  s.avAvant = s.sorties.AV;
  const cible = s.sorties.AV ? reg.v : 0;
  if (s.u < cible) s.u = Math.min(cible, s.u + CV.a * h);
  else s.u = Math.max(cible, s.u - CV.a * h);
  if (s.palette) {
    if (depart && reg.blocage && !s.palette.bloquee) {
      s.palette.bloquee = true;
      if (reg.consommerBlocage) reg.consommerBlocage();
    }
    if (!s.palette.bloquee) s.palette.f += s.u * h;
    /* Palette remise au quai : arrière au bout du convoyeur, bande arrêtée. */
    if (s.palette.f - CV.longueur >= CV.sortie - 0.05 && s.u === 0 && s.X[0]) s.palette = null;
  }
  /* Une nouvelle palette attend en entrée dès que la bande est libre et la séquence au repos. */
  if (!s.palette && s.X[0] && !s.X[21] && !s.X[22] && s.u === 0) s.palette = { f: CV.entree, bloquee: false };
  /* L'étiqueteuse travaille tant que l'ordre ETQ est présent, puis signale la fin. */
  if (s.sorties.ETQ) {
    if (s.etqDepuis === null) s.etqDepuis = s.t;
    s.finEtq = s.t - s.etqDepuis >= reg.etiq ? 0.05 : 0;
  } else {
    s.etqDepuis = null;
    s.finEtq = 0;
  }
  s.ack = s.X[6] && !reg.muette && s.t - (s.depuis[6] || 0) >= 0.8;
  if (s.acqImpulsion > 0) s.acqImpulsion = Math.max(0, s.acqImpulsion - h);
  s.t += h;
}

function construireConvoyeur(racine, api) {
  const conteneur = racine.querySelector("#i-convoyeur-vivant");
  if (!conteneur) return;
  const X = (x) => 70 + x * 132;
  const yb = 140;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 400",
    role: "img",
    "aria-label": "Convoyeur d'expédition commandé par son Grafcet : palette, détecteurs, étiqueteuse et étapes actives",
  });
  const etapesG1 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const etapesG2 = [20, 21, 22];
  let cases = "";
  etapesG1.forEach((n, i) => {
    cases += grEtape(80 + i * 66, 270, n, { initiale: n === 0, role: "s" + n });
  });
  etapesG2.forEach((n, i) => {
    cases += grEtape(730 + i * 62, 270, n, { initiale: n === 20, role: "s" + n });
  });
  svg.innerHTML =
    TRAITS + ' stroke-width="2"><rect x="40" y="' + yb + '" width="' + f1(X(CV.sortie + 0.6) - 40) + '" height="18" rx="6"/>' +
    '<rect x="' + f1(X(CV.stopPesee - 0.3) - 40) + '" y="' + (yb + 24) + '" width="80" height="16"/>' +
    '<rect data-role="tete" x="' + f1(X(CV.stopEtiq - 0.3) - 24) + '" y="44" width="48" height="30" rx="5"/></g>' +
    '<g data-role="capteurs"></g>' +
    '<g data-role="palette"></g>' +
    TRAITS + ' stroke-width="2.4"><path data-role="fleche" d="" marker-end="url(#i-cv-m)"/></g>' +
    "<defs>" + marqueur("i-cv-m") + "</defs>" +
    cases +
    ECRITS +
    texteC(X(CV.stopPesee - 0.3), yb + 56, "pesée", ' font-size="11"') +
    texte(X(CV.stopEtiq - 0.3) + 30, 62, "étiqueteuse", ' font-size="11"') +
    texte(40, 252, "G1 : production", ' font-size="11" font-weight="600"') +
    texte(700, 252, "G2 : surveillance", ' font-size="11" font-weight="600"') +
    '<g data-role="etat"></g>' +
    texte(40, 390, "détecteur plein : palette vue ; fond grisé, cadre épais et jeton : étape active ; flèche : bande en marche", ' font-size="11"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const reg = {
    v: 0.3,
    etiq: 3.0,
    auto: true,
    horsTolerance: false,
    blocage: false,
    muette: false,
    urgence: false,
    consommerBlocage: null,
  };
  let s = etatInitialConvoyeur();
  let dernierTemps = 0;

  const valeurs = api.sim.valeurs("#i-convoyeur-valeurs", [
    { id: "t", libelle: "Temps simulé", unite: "s", decimales: 1 },
    { id: "g1", libelle: "Situation de G1", format: (v) => v },
    { id: "g2", libelle: "Situation de G2", format: (v) => v },
    { id: "u", libelle: "Vitesse de la bande", unite: "m/s", decimales: 2 },
    { id: "cycle", libelle: "Durée du dernier cycle", format: (v) => v },
    { id: "cadence", libelle: "Cadence correspondante", format: (v) => v },
    { id: "compte", libelle: "Palettes expédiées, rejetées, enregistrements en tampon", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function situationTexte(liste) {
    const actives = liste.filter((n) => s.X[n]);
    return "{" + actives.join(", ") + "}";
  }

  function rendre() {
    const c = capteursConvoyeur(s, reg.v);
    let capteurs = "";
    for (const [nom, cle] of [["B1", "b1"], ["B2", "b2"], ["B3", "b3"], ["B4", "b4"]]) {
      const x = X(c.q[cle]);
      const vu = c[nom];
      capteurs +=
        '<circle cx="' + f1(x) + '" cy="96" r="7" fill="currentColor" fill-opacity="' + (vu ? "1" : "0") + '" stroke="currentColor" stroke-width="2"/>' +
        '<path d="M' + f1(x) + ' 104V' + (yb - 2) + '" stroke="currentColor" stroke-width="1.3" stroke-dasharray="4 3" fill="none"/>' +
        '<text x="' + f1(x - 30) + '" y="100" fill="currentColor" font-family="ui-monospace, monospace" font-size="12" font-weight="600">' + nom + "</text>";
    }
    role("capteurs").innerHTML = capteurs;
    let palette = "";
    if (s.palette) {
      const xa = X(s.palette.f - CV.longueur);
      const xb = X(s.palette.f);
      palette =
        '<rect x="' + f1(xa) + '" y="' + (yb - 30) + '" width="' + f1(xb - xa) + '" height="30" rx="3" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="2"/>' +
        '<text x="' + f1((xa + xb) / 2) + '" y="' + (yb - 11) + '" text-anchor="middle" fill="currentColor" font-family="ui-monospace, monospace" font-size="11">' +
        (s.palette.bloquee ? "bloquée" : s.X[9] ? "rejet" : "palette") + "</text>";
    }
    role("palette").innerHTML = palette;
    role("fleche").setAttribute("d", s.u > 0.005 ? "M60 196H160" : "");
    const tete = role("tete");
    if (tete) tete.setAttribute("y", s.sorties.ETQ ? "76" : "44");
    for (const n of etapesG1.concat(etapesG2)) {
      const g = role("s" + n);
      if (!g) continue;
      const active = s.X[n];
      g.querySelector("[data-fond]").setAttribute("fill-opacity", active ? "0.16" : "0");
      g.querySelector("[data-cadre]").setAttribute("stroke-width", active ? "3" : "2");
      g.querySelector("[data-jeton]").setAttribute("opacity", active ? "1" : "0");
    }
    const sorties = Object.entries(s.sorties)
      .filter(([, v]) => v)
      .map(([k]) => k)
      .join(", ");
    role("etat").innerHTML = texte(40, 345, "sorties à 1 : " + (sorties || "aucune"), ' font-size="11"');
    if (valeurs) {
      valeurs.maj({
        t: s.t,
        g1: situationTexte(etapesG1) + (s.X[21] ? ", figé" : ""),
        g2: situationTexte(etapesG2),
        u: s.u,
        cycle: s.cycle === null ? "pas encore mesurée" : dec(api, s.cycle, 2) + " s",
        cadence: s.cycle === null ? "pas encore mesurée" : dec(api, 3600 / s.cycle, 1) + " palettes par heure",
        compte: s.expediees + ", " + s.rejetees + ", " + s.tampon,
      });
    }
  }

  function avancer(delta) {
    let reste = delta;
    while (reste > 1e-9) {
      const h = Math.min(CV.h, reste);
      scanConvoyeur(s, reg);
      physiqueConvoyeur(s, reg, h);
      reste -= h;
    }
  }

  const boutons = rangeeBoutons(racine.querySelector("#i-convoyeur-boutons"), [
    { libelle: "Mode automatique", bascule: true, actif: true, action: (actif) => { reg.auto = actif; rendre(); } },
    { libelle: "Palettes hors tolérance", bascule: true, actif: false, action: (actif) => { reg.horsTolerance = actif; rendre(); } },
    { libelle: "Bloquer la palette au prochain départ", bascule: true, actif: false, action: (actif) => { reg.blocage = actif; rendre(); } },
    { libelle: "Supervision muette", bascule: true, actif: false, action: (actif) => { reg.muette = actif; rendre(); } },
    { libelle: "Arrêt d'urgence S20 enfoncé", bascule: true, actif: false, action: (actif) => { reg.urgence = actif; rendre(); } },
    { libelle: "Retirer la palette", action: () => { s.palette = null; rendre(); } },
    { libelle: "Acquittement ACQ", action: () => { s.acqImpulsion = 0.3; rendre(); } },
  ]);
  reg.consommerBlocage = () => {
    reg.blocage = false;
    poserBascule(boutons[2], "Bloquer la palette au prochain départ", false);
  };

  const curseurs = api.sim.curseurs(
    "#i-convoyeur-curseurs",
    [
      { id: "v", libelle: "Vitesse de palier $v$", min: 0.15, max: 0.5, pas: 0.01, valeur: 0.3, unite: "m/s", chiffres: 2 },
      { id: "etiq", libelle: "Durée d'étiquetage", min: 1, max: 6, pas: 0.1, valeur: 3, unite: "s", chiffres: 1 },
    ],
    (lues) => {
      reg.v = lues.v;
      reg.etiq = lues.etiq;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#i-convoyeur-lecteur", {
    de: 0,
    a: 1800,
    duree: 1800,
    boucle: false,
    auto: false,
    libelle: "Horloge simulée du convoyeur, en temps réel à la vitesse 1",
    rappel: (valeur) => {
      if (valeur < dernierTemps - 1e-6) {
        /* Retour en arrière : remise sous tension, situation initiale. */
        s = etatInitialConvoyeur();
        dernierTemps = 0;
        avancer(valeur);
      } else {
        avancer(valeur - dernierTemps);
      }
      dernierTemps = valeur;
      rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

/** Grafcet de l'exercice : parallélisme 10, 11-12 et 13-14, synchronisation vers 15. */
function dessinGrafcetK(actives, options = {}) {
  let s = TRAITS + ' stroke-width="2">';
  s += grLien([[350, 64], [350, 104]]) + '<path d="M200 104H500M200 110H500"/>';
  s += grLien([[250, 110], [250, 130]]) + grLien([[450, 110], [450, 130]]);
  s += grLien([[250, 174], [250, 225]]) + grLien([[450, 174], [450, 225]]);
  s += grLien([[250, 269], [250, 290]]) + grLien([[450, 269], [450, 290]]) + '<path d="M200 290H500M200 296H500"/>';
  s += grLien([[350, 296], [350, 340]]) + "</g>";
  const pos = { 10: [350, 20], 11: [250, 130], 13: [450, 130], 12: [250, 225], 14: [450, 225], 15: [350, 340] };
  for (const [n, [x, y]] of Object.entries(pos)) s += grEtape(x, y, n, { initiale: n === "10", active: actives.includes(Number(n)), sansFond: true });
  s += grTransition(350, 84, options.recept ? options.recept.a : "a");
  s += grTransition(250, 200, options.recept ? options.recept.b : "b", { gauche: true });
  s += grTransition(450, 200, options.recept ? options.recept.c : "c");
  s += grTransition(350, 318, options.recept ? options.recept.d : "d");
  s += ECRITS + texte(560, 30, "cadre épais et jeton :", ' font-size="11"') + texte(560, 44, "étape active", ' font-size="11"') + "</g>";
  if (options.note) s += ECRITS + texte(20, 408, options.note, ' font-size="11"') + "</g>";
  return s;
}

const ZONES_K2 = [
  { x: 314, y: 70, largeur: 72, hauteur: 28, etiquette: "transition a" },
  { x: 214, y: 186, largeur: 72, hauteur: 28, etiquette: "transition b", juste: true },
  { x: 414, y: 186, largeur: 72, hauteur: 28, etiquette: "transition c" },
  { x: 314, y: 304, largeur: 72, hauteur: 28, etiquette: "transition d" },
];

function visuelK1(conteneur, moteurApi) {
  const X = (t) => 80 + t * 72;
  const Y = (v) => 190 - v * 350;
  let s = TRAITS + ' stroke-width="1.4"><path d="M80 190H700M80 200V30"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="' + chemin([[X(0), Y(0)], [X(0.5), Y(0.4)], [X(7.5), Y(0.4)], [X(8), Y(0)]]) + '"/></g>';
  s += TRAITS + ' stroke-width="1" stroke-dasharray="4 3"><path d="M' + f1(X(0.5)) + " " + f1(Y(0.4)) + "V190M" + f1(X(7.5)) + " " + f1(Y(0.4)) + 'V190"/></g>';
  s += ECRITS + texte(30, 30, "v (m/s)") + texte(660, 212, "t (s)") + texte(X(0) - 40, Y(0.4) + 4, "0,40");
  s += texteC(X(0.25), 212, "0,5") + texteC(X(4), Y(0.4) - 10, "palier : (3,0 - 0,2) / 0,40 = 7,0 s") + texteC(X(7.75), 212, "0,5") + texteC(X(4), 150, "aire totale = L = 3,0 m ; durée 8,0 s") + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 225", s, "Profil trapézoïdal : rampe, palier, rampe ; la distance est l'aire sous la courbe.");
}

function visuelK2(conteneur, moteurApi) {
  schemaCorrection(
    moteurApi,
    conteneur,
    "0 0 700 420",
    dessinGrafcetK([12, 14], {
      recept: { a: "a = 1", b: "b = 1, franchie", c: "c = 1, non validée", d: "d = 1, attend 12 et 14" },
      note: "situation {12, 14} : la synchronisation devient validée, d = 1 la franchit ensuite",
    }),
    "Seule la transition b est validée et franchissable dans la situation {11, 14}."
  );
}

function visuelK3(conteneur, moteurApi) {
  const X = (t) => 60 + t * 40;
  let s = "";
  const barres = [
    [0, 6.2, 40, "transfert 6,2"],
    [6.2, 4.0, 40, "op. A 4,0"],
    [6.2, 2.5, 90, "B1 2,5"],
    [8.7, 1.8, 90, "B2 1,8"],
    [10.5, 5.0, 40, "évacuation 5,0"],
  ];
  s += TRAITS + ' stroke-width="1.6">';
  for (const [t, d, y] of barres) s += '<rect x="' + f1(X(t)) + '" y="' + y + '" width="' + f1(d * 40) + '" height="34"/>';
  s += '<path d="M' + f1(X(0)) + " 160H" + f1(X(16)) + '"/></g>';
  s += ECRITS;
  for (const [t, d, y, n] of barres) s += texteC(X(t + d / 2), y + 22, n, ' font-size="11"');
  s += texte(X(6.2), 148, "la branche B, 4,3 s, impose la durée du parallélisme", ' font-size="11"');
  s += texte(X(0), 182, "T = 6,2 + max(4,0 ; 4,3) + 5,0 = 15,5 s ; N = 3600 / 15,5 = 232,3 par heure", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 195", s, "Diagramme des durées : la synchronisation attend la branche la plus longue.");
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "gr-k1-transfert",
      titre: "Durée d'un transfert à rampes",
      niveau: "fondamental",
      enonce:
        "<p>Un convoyeur doit déplacer une palette de $L = 3{,}0\\ \\mathrm{m}$, départ et arrivée à l'arrêt, avec une vitesse de palier $v = 0{,}40\\ \\mathrm{m/s}$ et des rampes $a = 0{,}80\\ \\mathrm{m/s^2}$. Durée du transfert, en secondes ?</p>",
      valeur: dureeTransfert(3.0, 0.4, 0.8),
      unite: "s",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Durée $t_{\\mathrm{tr}}$",
      etapes: [
        { texte: "Validité : $v^2/a = 0{,}16/0{,}80 = 0{,}20\\ \\mathrm{m} \\le 3{,}0\\ \\mathrm{m}$, le palier est atteint." },
        { texte: "$t_{\\mathrm{tr}} = L/v + v/a = 3{,}0/0{,}40 + 0{,}40/0{,}80 = 7{,}5 + 0{,}5 = 8{,}0\\ \\mathrm{s}$." },
        { texte: "Détail : deux rampes de $0{,}5\\ \\mathrm{s}$ et $0{,}10\\ \\mathrm{m}$ chacune, palier de $2{,}8\\ \\mathrm{m}$ en $7{,}0\\ \\mathrm{s}$.", note: "Les rampes coûtent $v/a = 0{,}5\\ \\mathrm{s}$ de plus qu'un transfert à vitesse constante." },
      ],
      visuelCorrection: visuelK1,
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "gr-k2-franchissable",
      titre: "Transitions franchissables",
      niveau: "fondamental",
      enonce:
        "<p>Dans le Grafcet ci-dessous, la situation est $\\{11, 14\\}$ et les quatre réceptivités $a$, $b$, $c$, $d$ valent toutes $1$. Sélectionnez toutes les transitions franchissables dans cette situation, puis validez.</p>",
      consigne: "Cliquez sur chaque transition franchissable, puis validez.",
      viewBox: "0 0 700 420",
      dessin: dessinGrafcetK([11, 14]),
      multiple: true,
      zones: ZONES_K2,
      etapes: [
        { texte: "$a$ : étape amont 10 inactive, transition non validée." },
        { texte: "$b$ : étape amont 11 active et $b = 1$ : franchissable." },
        { texte: "$c$ : étape amont 13 inactive : non validée, même si $c = 1$." },
        { texte: "$d$ : étapes amont 12 et 14 ; 12 est inactive, la synchronisation n'est pas validée.", note: "Après le franchissement de $b$, la situation devient $\\{12, 14\\}$ : $d$ devient alors franchissable, ce qui conduit à $\\{15\\}$ par évolution fugace si $d$ reste vraie." },
      ],
      visuelCorrection: visuelK2,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "gr-k3-cadence",
      titre: "Cadence avec parallélisme",
      niveau: "intermédiaire",
      enonce:
        "<p>Un poste enchaîne un transfert de $6{,}2\\ \\mathrm{s}$, puis un parallélisme : branche A, une opération de $4{,}0\\ \\mathrm{s}$ ; branche B, deux étapes de $2{,}5$ et $1{,}8\\ \\mathrm{s}$. Après la synchronisation, une évacuation de $5{,}0\\ \\mathrm{s}$. Cadence maximale, en cycles par heure ?</p>",
      valeur: 3600 / (6.2 + Math.max(4.0, 2.5 + 1.8) + 5.0),
      unite: "/h",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Cadence $N$",
      etapes: [
        { texte: "Branche B : $2{,}5 + 1{,}8 = 4{,}3\\ \\mathrm{s}$, plus longue que la branche A, $4{,}0\\ \\mathrm{s}$." },
        { texte: "$T_{\\mathrm{cyc}} = 6{,}2 + \\max(4{,}0\\,;\\,4{,}3) + 5{,}0 = 15{,}5\\ \\mathrm{s}$." },
        { texte: "$N = 3600/15{,}5 = 232{,}3$ cycles par heure.", note: "Erreur classique : prendre la branche A parce qu'elle contient l'opération principale, ou additionner les deux branches, $19{,}5\\ \\mathrm{s}$." },
      ],
      visuelCorrection: visuelK3,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "gr-k4-detecteur",
      titre: "Placement d'un détecteur d'arrêt",
      niveau: "intermédiaire",
      enonce:
        "<p>Une navette roule à $v = 0{,}50\\ \\mathrm{m/s}$ et freine à $a = 1{,}0\\ \\mathrm{m/s^2}$. Le temps de réaction de la chaîne détecteur, automate, variateur est compris entre $20$ et $32\\ \\mathrm{ms}$. À quelle distance en amont de la position d'arrêt visée faut-il placer le détecteur, en visant le milieu de la plage, en millimètres ?</p>",
      valeur: (0.5 * 0.026 + 0.25 / 2) * 1000,
      unite: "mm",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Distance $d_{\\mathrm{arr}}$",
      etapes: [
        { texte: "Freinage : $v^2/(2a) = 0{,}25/2{,}0 = 0{,}125\\ \\mathrm{m}$." },
        { texte: "Temps de réaction moyen : $(20 + 32)/2 = 26\\ \\mathrm{ms}$, soit $0{,}50 \\times 0{,}026 = 0{,}013\\ \\mathrm{m}$." },
        { texte: "$d_{\\mathrm{arr}} = 0{,}013 + 0{,}125 = 0{,}138\\ \\mathrm{m} = 138\\ \\mathrm{mm}$ ; dispersion $0{,}50 \\times 0{,}012 = 6\\ \\mathrm{mm}$, soit $\\pm 3\\ \\mathrm{mm}$.", note: "Le freinage pèse ici dix fois plus que la réaction : c'est la rampe qu'il faut documenter avec la position du détecteur." },
      ],
      visuelCorrection: correctionEtapes(["freinage v²/(2a) = 0,25 / 2,0 = 125 mm", "réaction moyenne 0,50 × 26 ms = 13 mm", "d = 138 mm ; dispersion 0,50 × 12 ms = 6 mm"], "Distance d'arrêt après détection."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "gr-k5-vitesse",
      titre: "Vitesse minimale pour tenir une cadence",
      niveau: "avancé",
      enonce:
        "<p>On veut porter le convoyeur d'expédition à $180$ palettes par heure, toujours une palette à la fois. Les trois transferts couvrent $2{,}4$, $1{,}2$ et $1{,}5\\ \\mathrm{m}$ avec des rampes $a = 0{,}50\\ \\mathrm{m/s^2}$ ; la pesée dure $1{,}0\\ \\mathrm{s}$ et le parallélisme $3{,}0\\ \\mathrm{s}$. Vitesse de palier minimale, en mètres par seconde ? Vérifiez la validité du modèle trapézoïdal.</p>",
      valeur: (16 - Math.sqrt(16 * 16 - 4 * 6 * 5.1)) / 12,
      unite: "m/s",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Vitesse $v_{\\min}$",
      etapes: [
        { texte: "Budget : $T_{\\mathrm{cyc}} \\le 3600/180 = 20\\ \\mathrm{s}$." },
        { texte: "$T = 5{,}1/v + 3\\,v/0{,}50 + 4{,}0 \\le 20$, soit $5{,}1/v + 6v \\le 16$." },
        { texte: "En multipliant par $v &gt; 0$ : $6v^2 - 16v + 5{,}1 \\le 0$ ; racines $v = (16 \\pm \\sqrt{256 - 122{,}4})/12 = (16 \\pm 11{,}558)/12$." },
        { texte: "$v \\ge 0{,}370\\ \\mathrm{m/s}$ ; la seconde racine, $2{,}30\\ \\mathrm{m/s}$, sort du domaine du modèle." },
        { texte: "Validité : $v^2/a = 0{,}137/0{,}50 = 0{,}274\\ \\mathrm{m} \\le 1{,}2\\ \\mathrm{m}$, le palier est atteint sur les trois transferts.", note: "Il faudrait aussi recalculer les gardes, la position des détecteurs d'arrêt, et vérifier que la pesée reste stable avec un freinage plus énergique." },
      ],
      visuelCorrection: correctionEtapes(
        ["T(v) = 5,1/v + 3 v/a + 4,0 ≤ 20 s", "6 v² - 16 v + 5,1 ≤ 0", "v = (16 - √133,6) / 12 = 0,370 m/s", "contrôle : v²/a = 0,274 m ≤ 1,2 m"],
        "Dimensionnement de la vitesse sous contrainte de cadence."
      ),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "gr-k6-diagnostic",
      titre: "Diagnostic : palettes rejetées dès leur arrivée",
      niveau: "diagnostic industriel",
      enonce:
        "<p>Après une modification du programme de la pesée, environ une palette conforme sur trois est rejetée. Le voyant de rejet s'allume moins d'une seconde après l'arrêt de la palette sur le tablier. Les réceptivités de la sélection sous l'étape 2 sont désormais écrites \"1 s/VN · MOK\" pour la suite normale et \"/MOK\" pour le rejet. Cause la plus probable ?</p>",
      options: [
        { texte: "La branche de rejet n'attend plus la stabilisation : elle est franchie sur une mesure non établie, dès l'activation de l'étape 2", juste: true },
        { texte: "Le détecteur B2 est mal placé et la palette dépasse le tablier" },
        { texte: "La supervision ne renvoie plus l'accusé de réception" },
        { texte: "La temporisation de $1\\ \\mathrm{s}$ est trop longue" },
      ],
      etapes: [
        { texte: "Pendant l'oscillation de la palette, MOK peut valoir $0$ : la réceptivité \"/MOK\" est vraie sans attendre." },
        { texte: "Les deux réceptivités ne portent plus la même condition de temps : la sélection est franchie avant la mesure valide, d'où le rejet en moins d'une seconde." },
        { texte: "Correction : \"1 s/VN · MOK\" et \"1 s/VN · /MOK\", une même condition et son complément.", note: "Un B2 mal placé fausserait toutes les pesées ; une supervision muette ralentirait le cycle sans provoquer de rejet." },
      ],
      visuelCorrection: correctionEtapes(
        ["avant : 1 s/VN · MOK  |  /MOK", "/MOK vrai dès l'activation si la mesure oscille", "après : 1 s/VN · MOK  |  1 s/VN · /MOK", "exclusives, et toutes deux après stabilisation"],
        "Sélection corrigée."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "gr-k7-exclusivite",
      titre: "Pourquoi des réceptivités exclusives ?",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul : expliquez en deux ou trois phrases pourquoi les réceptivités d'une sélection de séquences doivent être exclusives, et ce qui se passe dans un Grafcet si elles ne le sont pas.</p>",
      motsCles: [
        ["exclusi", "incompatible", "jamais vraies ensemble", "complement", "simultan"],
        ["deux branches", "les deux", "plusieurs branches", "deux etapes", "jeton", "dupli"],
        ["regle 4", "franchies", "contradictoire", "conflit", "incoher", "deux actions"],
      ],
      minimum: 2,
      exemple: "Rédigez en deux ou trois phrases.",
      etapes: [
        { texte: "Par la règle 4, toutes les transitions franchissables sont franchies ensemble : le Grafcet ne choisit jamais." },
        { texte: "Si deux réceptivités issues de la même étape sont vraies en même temps, les deux branches s'activent : le jeton est dupliqué et des actions contradictoires peuvent être commandées." },
        { texte: "On les rend exclusives en écrivant une même condition et son complément, avec les mêmes conditions de temps.", note: "Mots attendus : exclusivité ou simultanéité ; deux branches ou jeton dupliqué ; règle 4, conflit ou actions contradictoires." },
      ],
      visuelCorrection: correctionEtapes(
        ["règle 4 : toutes les transitions franchissables sont franchies", "Ra · Rb = 1 : deux branches actives, jeton dupliqué", "remède : Rb = /Ra · c, mêmes conditions de temps"],
        "Exclusivité d'une sélection."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

const VISUELS_QUIZ = [
  etapes(["validée : toutes les étapes amont actives", "franchissable : validée et réceptivité vraie"], "Validation et franchissement."),
  etapes(["règle 4 : franchissements simultanés", "les deux branches sont activées", "le Grafcet ne choisit pas"], "Sélection non exclusive."),
  etapes(["v²/a = 0,0625/0,5 = 0,125 m ≤ 2,0 m", "t = 2,0/0,25 + 0,25/0,5 = 8,0 + 0,5", "= 8,5 s"], "Transfert à rampes."),
  () => ({
    viewBox: "0 0 700 420",
    dessin: dessinGrafcetK([15], { recept: { a: "a", b: "b", c: "c", d: "d = 1, franchie" }, note: "{12, 14} et d = 1 : la synchronisation est franchie, seule l'étape 15 reste active" }),
    legende: "Synchronisation franchie : situation {15}.",
  }),
  etapes(["étape activée et désactivée en même temps", "règle 5 : elle reste active", "traduction : R puis S"], "Activation prioritaire."),
  etapes(["réceptivité aval déjà vraie à l'activation", "étape traversée : évolution fugace", "actions continues non émises"], "Étape instable."),
  etapes(["T = 5 + max(3 ; 2) + 4 = 12 s", "N = 3600 / 12 = 300 par heure"], "Cadence avec parallélisme."),
  etapes(["assignation : AV = X1", "X1 = 0 donc AV = 0", "aucune remise à zéro à écrire"], "Action continue."),
  etapes(["temps 1 : tous les F calculés sur la même situation", "temps 2 : R des étapes amont, puis S des étapes aval", "ni perte de jeton ni cascade"], "Méthode en deux temps."),
  etapes(["Δd = v Tc = 0,40 m/s × 0,015 s", "= 0,006 m = 6 mm"], "Dispersion de l'arrêt."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Quand dit-on qu'une transition est validée ?</p>",
        options: [
          "quand toutes les étapes immédiatement en amont sont actives",
          "quand sa réceptivité est vraie",
          "quand au moins une étape en aval est active",
          "quand elle vient d'être franchie",
        ],
        bonnes: [0],
        explication: "La validation ne dépend que des étapes amont ; la transition devient franchissable si, en plus, sa réceptivité est vraie.",
        resume: "Validation",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Si deux transitions issues de la même étape sont franchissables en même temps, le Grafcet ne franchit que celle de gauche.</p>",
        reponse: false,
        explication: "Règle 4 : toutes les transitions franchissables sont franchies simultanément. La priorité à gauche est un choix de certains automates en SFC, pas une règle du Grafcet.",
        resume: "Règle 4",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Transfert de $L = 2{,}0\\ \\mathrm{m}$ à $v = 0{,}25\\ \\mathrm{m/s}$ avec des rampes $a = 0{,}50\\ \\mathrm{m/s^2}$, départ et arrivée à l'arrêt. Durée, en secondes ?</p>",
        valeur: dureeTransfert(2.0, 0.25, 0.5),
        unite: "s",
        tolerance: 0.02,
        explication: "$2{,}0/0{,}25 + 0{,}25/0{,}50 = 8{,}0 + 0{,}5 = 8{,}5\\ \\mathrm{s}$.",
        resume: "Transfert",
      },
      {
        type: "schema",
        enonce: repere(3) + "<p>Situation $\\{12, 14\\}$, $d = 1$. Cliquez sur l'étape qui sera active après l'évolution.</p>",
        consigne: "Cliquez sur l'étape active après l'évolution.",
        viewBox: "0 0 700 420",
        dessin: dessinGrafcetK([12, 14]),
        zones: [
          { x: 318, y: 16, largeur: 64, hauteur: 52, etiquette: "étape 10" },
          { x: 218, y: 221, largeur: 64, hauteur: 52, etiquette: "étape 12" },
          { x: 418, y: 221, largeur: 64, hauteur: 52, etiquette: "étape 14" },
          { x: 318, y: 336, largeur: 64, hauteur: 52, etiquette: "étape 15", juste: true },
        ],
        explication: "La synchronisation a pour étapes amont 12 et 14, toutes deux actives : avec $d = 1$, elle est franchie, désactive 12 et 14 et active 15.",
        resume: "Synchronisation",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Une étape qui est à la fois activée et désactivée par deux franchissements simultanés reste active.</p>",
        reponse: true,
        explication: "Règle 5. En traduction, on l'obtient en écrivant les bobines S après les bobines R.",
        resume: "Règle 5",
      },
      {
        type: "courte",
        enonce: repere(5) + "<p>Comment qualifie-t-on l'évolution qui traverse une étape sans s'y arrêter, parce que la réceptivité suivante est déjà vraie à son activation ?</p>",
        motsCles: [["fugace", "instable"]],
        minimum: 1,
        explication: "Une évolution fugace ; l'étape traversée est dite instable, et ses actions continues ne sont pas émises.",
        resume: "Évolution fugace",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Transfert de $5\\ \\mathrm{s}$, puis parallélisme de deux branches de $3$ et $2\\ \\mathrm{s}$, puis évacuation de $4\\ \\mathrm{s}$. Cadence maximale, en cycles par heure ?</p>",
        valeur: 3600 / (5 + Math.max(3, 2) + 4),
        unite: "/h",
        tolerance: 0.02,
        explication: "$T = 5 + 3 + 4 = 12\\ \\mathrm{s}$, $N = 3600/12 = 300$ par heure.",
        resume: "Cadence",
      },
      {
        type: "qcm",
        enonce: repere(7) + "<p>La sortie AV est une action continue de l'étape 1. Que vaut AV quand l'étape 1 se désactive ?</p>",
        options: ["$0$, sans rien écrire de plus", "$1$, jusqu'à une remise à zéro explicite", "sa valeur au cycle précédent", "$1$ pendant un cycle, puis $0$"],
        bonnes: [0],
        explication: "Une assignation vaut $X_1$ : elle retombe d'elle-même. Seule une affectation exigerait une remise à zéro explicite.",
        resume: "Assignation",
      },
      {
        type: "qcm",
        enonce: repere(8) + "<p>Pourquoi la méthode en deux temps calcule-t-elle toutes les transitions avant de modifier une seule étape ?</p>",
        options: [
          "pour que tous les franchissements soient évalués sur la même situation, comme l'exige le Grafcet",
          "pour réduire le temps de cycle de l'automate",
          "parce que les bobines S et R ne peuvent pas être dans le même réseau",
          "pour donner la priorité à la branche de gauche",
        ],
        bonnes: [0],
        explication: "Sinon un réseau lit une étape déjà modifiée dans le même cycle : perte de jeton ou franchissements en cascade selon l'ordre des réseaux.",
        resume: "Deux temps",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Une palette roule à $0{,}40\\ \\mathrm{m/s}$ vers un détecteur d'arrêt lu par un automate de temps de cycle $15\\ \\mathrm{ms}$. Dispersion de la position d'arrêt due à la scrutation, en millimètres ?</p>",
        valeur: 0.4 * 0.015 * 1000,
        unite: "mm",
        tolerance: 0.02,
        explication: "$\\Delta d = v\\,T_c = 0{,}40 \\times 0{,}015 = 0{,}006\\ \\mathrm{m} = 6\\ \\mathrm{mm}$.",
        resume: "Dispersion",
      },
    ],
    { titre: "Dix questions sur le Grafcet" }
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
      { categorie: "Définitions", question: "Qu'est-ce qu'une étape ?", reponse: "Un état stable de la commande, active ou inactive, représenté par une variable $X_i$ ; les étapes actives forment la situation." },
      { categorie: "Règles", question: "Quand une transition est-elle franchie ?", reponse: "Quand elle est validée, toutes ses étapes amont actives, et que sa réceptivité est vraie : $F_j = \\prod X_{\\mathrm{amont}}\\cdot R_j$." },
      { categorie: "Règles", question: "Que dit la règle 4 ?", reponse: "Plusieurs transitions simultanément franchissables sont simultanément franchies : le Grafcet ne choisit jamais." },
      { categorie: "Règles", question: "Que dit la règle 5 ?", reponse: "Une étape à la fois activée et désactivée reste active ; en traduction, les bobines S sont écrites après les R." },
      { categorie: "Structures", question: "Sélection ou parallélisme : comment les distinguer au dessin ?", reponse: "Sélection : trait simple, une transition par branche. Parallélisme : une transition puis un double trait, toutes les branches actives." },
      { categorie: "Évolution", question: "Qu'est-ce qu'une étape instable ?", reponse: "Une étape traversée par une évolution fugace, car sa réceptivité aval est déjà vraie ; ses actions continues ne sont pas émises." },
      { categorie: "Actions", question: "Pourquoi préférer l'assignation à l'affectation ?", reponse: "L'assignation retombe d'elle-même à la désactivation de l'étape ; une affectation doit être remise à zéro sur tous les chemins." },
      { categorie: "Hiérarchie", question: "Que signifient $F/G1:\\{*\\}$ et $F/G1:\\{0\\}$ ?", reponse: "Figeage de $G1$ dans sa situation courante ; forçage de $G1$ dans la situation où seule l'étape 0 est active." },
      { categorie: "Traduction", question: "Quels défauts guettent une traduction naïve ?", reponse: "Perte de jeton, recouvrement d'un cycle, franchissements en cascade dépendant de l'ordre des réseaux ; remède : la méthode en deux temps." },
      { categorie: "Durées", question: "Durée d'un transfert à rampes et dispersion d'un arrêt ?", reponse: "$L/v + v/a$ si $L \\ge v^2/a$ ; arrêt à $v\\,t_r + v^2/(2a)$ du détecteur, dispersé de $v\\,T_c$." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["parallélisme depuis B3 : max(0,6 + 3,0 ; 5,0) = 5,0 s", "T = 8,0 + 1,6 + 4,0 + 5,0 + 5,0 + 0,6 = 24,2 s", "N = 3600 / 24,2 = 148,8 par heure"], "Pire cas de la communication."),
  etapes(["règle 4 : les deux transitions sont franchies", "deux branches actives", "aucune priorité à gauche dans le Grafcet"], "Sélection non exclusive."),
  etapes(["X0 := X3·r3 + X0·/r0 = 0", "X1 := X0·r0 + ... lit X0 = 0", "plus aucune étape active"], "Perte de jeton."),
  etapes(["tr max = tf + 2 Tc + tS", "= 2 + 2 × 15 + 1", "= 33 ms"], "Temps de réaction maximal."),
  etapes(["impulsion vue avec certitude si w ≥ max(tf, Tc)", "max(3 ; 8) = 8 ms > 5 ms", "détection non garantie"], "Impulsion brève."),
  etapes(["= aspect fonction : CVY", "+ aspect emplacement : ARM1", "- aspect produit : KM5"], "Repérage par aspects."),
  etapes(["Tj = Ta + P (Rjc + Rch + Rha)", "= 40 + 25 × (0,5 + 0,2 + 1,1)", "= 40 + 45 = 85 °C"], "Température de jonction."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Si la supervision ne répond plus, la branche d'enregistrement du convoyeur dure $5{,}0\\ \\mathrm{s}$ depuis la détection par B3, au lieu de $0{,}8\\ \\mathrm{s}$ ; la branche d'étiquetage dure $0{,}6 + 3{,}0 = 3{,}6\\ \\mathrm{s}$ et le cycle nominal $22{,}8\\ \\mathrm{s}$. Cadence, en palettes par heure ?</p>",
        valeur: 3600 / (22.8 - 3.6 + 5.0),
        unite: "/h",
        tolerance: 0.02,
        explication: "$T = 22{,}8 - 3{,}6 + 5{,}0 = 24{,}2\\ \\mathrm{s}$ ; $N = 148{,}8$ par heure : la branche courte devient la plus longue.",
        resume: "Pire cas",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Dans un Grafcet, une sélection dont les deux réceptivités sont vraies n'active que la branche de gauche.</p>",
        reponse: false,
        explication: "Les deux branches sont activées, par la règle 4 ; d'où l'exigence de réceptivités exclusives.",
        resume: "Exclusivité",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Une traduction écrit $X_i := X_{i-1}\\cdot r_{i-1} + X_i\\cdot\\overline{r_i}$, réseaux dans l'ordre croissant, mis à jour au fil de l'eau. Avec $r_0 = 1$ et la situation $\\{0\\}$, que se passe-t-il ?</p>",
        options: ["le jeton est perdu : aucune étape n'est active", "l'étape 1 s'active normalement", "les étapes 0 et 1 restent actives", "l'automate passe en défaut de chien de garde"],
        bonnes: [0],
        explication: "Le réseau de l'étape 0 la désactive ; le réseau suivant lit $X_0 = 0$ et n'active pas l'étape 1.",
        resume: "Perte de jeton",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Filtre d'entrée $2\\ \\mathrm{ms}$, temps de cycle $15\\ \\mathrm{ms}$, retard de sortie $1\\ \\mathrm{ms}$. Temps de réaction maximal, en millisecondes ?</p>",
        valeur: 2 + 2 * 15 + 1,
        unite: "ms",
        tolerance: 0.02,
        explication: "$t_f + 2T_c + t_S = 2 + 30 + 1 = 33\\ \\mathrm{ms}$.",
        resume: "Temps de réaction",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Cours précédent. Avec un filtre de $3\\ \\mathrm{ms}$ et un temps de cycle de $8\\ \\mathrm{ms}$, une impulsion de $5\\ \\mathrm{ms}$ est toujours vue par le programme.</p>",
        reponse: false,
        explication: "Il faut $w \\ge \\max(t_f, T_c) = 8\\ \\mathrm{ms}$ pour une détection certaine ; une impulsion de $5\\ \\mathrm{ms}$ peut tomber entre deux lectures.",
        resume: "Impulsion brève",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Cours Normes, documentation et lecture de schémas. Dans le repère $=\\mathrm{CVY}+\\mathrm{ARM1}-\\mathrm{KM5}$, que désigne $+\\mathrm{ARM1}$ ?</p>",
        options: ["l'emplacement : l'armoire où se trouve le produit", "la fonction : le convoyeur", "le produit : le contacteur", "la borne de raccordement"],
        bonnes: [0],
        explication: "Le signe $=$ introduit l'aspect fonction, $+$ l'aspect emplacement, $-$ l'aspect produit.",
        resume: "Repérage",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours Thermique des composants de puissance. Un IGBT dissipe $25\\ \\mathrm{W}$ ; $R_{jc} = 0{,}5$, $R_{ch} = 0{,}2$ et $R_{ha} = 1{,}1\\ \\mathrm{K/W}$ ; air ambiant à $40\\ \\mathrm{°C}$. Température de jonction, en degrés Celsius ?</p>",
        valeur: 40 + 25 * (0.5 + 0.2 + 1.1),
        unite: "°C",
        tolerance: 0.02,
        explication: "$T_j = T_a + P(R_{jc} + R_{ch} + R_{ha}) = 40 + 25 \\times 1{,}8 = 85\\ \\mathrm{°C}$.",
        resume: "Thermique",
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
    titre: "Où en suis-je sur le Grafcet et les automatismes séquentiels ?",
  });
  if (auto) ressources.push(auto);
}
