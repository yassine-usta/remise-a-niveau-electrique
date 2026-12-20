/* ==========================================================================
   cours/evaluation-finale-et-plan-de-consolidation/cours.js
   Évaluation finale et plan de consolidation : oubli et révisions espacées,
   marges des décisions du projet selon leurs hypothèses, carte des quatorze
   modules, registre des risques, examen final avec bilan par module, plan de
   six mois, quiz, cartes, révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* PHYSIQUE-DEBUT */

/* Rétention d'une connaissance sur un horizon en jours selon une stratégie de révision.
   Modèle : R = exp(-t/S), S multiplié par k à chaque révision réussie ; révisions à dates fixes
   (calendrier) ou dès que R atteint le seuil choisi. Calcul par événements, sans pas de temps ;
   points de tracé répartis sur une échelle logarithmique du temps. */
function retention({ S0, k, seuil, strategie, horizon = 182, calendrier = [1, 7, 30, 90] }) {
  const dates = [];
  if (strategie === "seuil") {
    let t = 0;
    let S = S0;
    for (;;) {
      const suivante = t + S * Math.log(1 / seuil);
      if (suivante > horizon) break;
      dates.push(suivante);
      t = suivante;
      S *= k;
    }
  } else if (strategie === "calendrier") {
    for (const d of calendrier) if (d <= horizon) dates.push(d);
  }
  const revisions = [];
  const serie = [];
  let S = S0;
  let debut = 0;
  let integrale = 0;
  const bornes = dates.concat([horizon]);
  for (const fin of bornes) {
    const duree = fin - debut;
    const n = 60;
    const l0 = Math.log(debut + 1);
    const l1 = Math.log(fin + 1);
    for (let i = 0; i <= n; i += 1) {
      const t = Math.exp(l0 + ((l1 - l0) * i) / n) - 1;
      serie.push({ t, R: Math.exp(-(t - debut) / S) });
    }
    integrale += S * (1 - Math.exp(-duree / S));
    if (fin < horizon || dates.includes(fin)) {
      if (dates.includes(fin)) {
        revisions.push({ t: fin, avant: Math.exp(-duree / S) });
        S *= k;
        debut = fin;
      }
    }
  }
  const derniere = dates.length ? dates[dates.length - 1] : 0;
  const Sfin = S0 * Math.pow(k, dates.length);
  return { revisions, serie, Rfin: Math.exp(-(horizon - derniere) / Sfin), Rmoy: integrale / horizon, S: Sfin };
}

/* Revue critique : marges de cinq décisions du projet selon sept hypothèses. Le plancher glissant garde l'énergie de 6,5 kW
   pendant 14,25 h ; soh est l'état de santé réel rapporté à celui qu'a estimé le BMS. */
const HYP_DEFAUT = { k: 1.5, Pv: 6.5, nuit: 14.25, soh: 1, Scc: 250, b: 0.08145, uHTA: 1.02 };
function decisions(h) {
  const In = 100000 / (Math.sqrt(3) * 400);
  const Eplancher = 6.5 * 14.25 * h.soh;
  const ZT = 410 / (Math.sqrt(3) * 5550) - (410 * 410) / 250e6;
  /* Enveloppe pessimiste : réseau, groupe en couplage fugitif (1,20 kA), moteur du compresseur (0,25 kA),
     convertisseur de la batterie (0,22 kA) et onduleurs photovoltaïques (0,15 kA), additionnés. */
  const Icc = 410 / (Math.sqrt(3) * (ZT + (410 * 410) / (h.Scc * 1e6))) / 1000 + 1.2 + 0.25 + 0.22 + 0.15;
  const bN = h.b * 80;
  const eta = Math.sqrt(0.95) * 0.975;
  const partMarche = 1 / ((64 - 23.5) * eta) / (1 / ((64 - 23.5) * eta) + eta / 23.5);
  const cycles = (0.246 * 64 + bN) * partMarche;
  const suivi = 0.246 * 23.5 + bN;
  const Ete = (414.8 * h.uHTA) / 1.02;
  const Hiver = (394.6 * h.uHTA) / 1.02;
  return [
    { id: "pompe", nom: "Pompe 1 protégée en îlot, second jeu", y: h.k * In, ys: 185, marge: (h.k * In) / 185 },
    { id: "reserve", nom: "Plancher glissant : vital tenu la nuit sans groupe", y: Eplancher, ys: h.Pv * h.nuit, marge: Eplancher / (h.Pv * h.nuit) },
    { id: "pdc", nom: "Pouvoirs de coupure de 10 kA au tableau", y: Icc, ys: 10, marge: 10 / Icc },
    { id: "groupe", nom: "Groupe en cycles plutôt qu'en suivi de charge", y: suivi, ys: cycles, marge: suivi / cycles },
    { id: "tension", nom: "Prise de T2 à -2,5 % : tableau entre 392 et 418 V", y: Ete, ys: 418, marge: Math.min(418 / Ete, Hiver / 392), ete: Ete, hiver: Hiver },
  ];
}

/* Plan de consolidation : poids et heures par module. */
function plan(notes, heuresSemaine, semaines = 26) {
  const T = heuresSemaine * semaines;
  const w = notes.map((s) => (4 - s) * (4 - s) + 0.5);
  const W = w.reduce((a, b) => a + b, 0);
  const heures = w.map((x) => (0.55 * T * x) / W);
  const ordre = heures.map((h, i) => i).sort((a, b) => heures[b] - heures[a] || a - b);
  const capacite = 0.55 * heuresSemaine;
  let cumul = 0;
  const blocs = ordre.map((i) => {
    const debut = cumul / capacite;
    cumul += heures[i];
    return { i, heures: heures[i], debut, fin: cumul / capacite };
  });
  return { T, consolidation: 0.55 * T, revision: 0.25 * T, pratique: 0.2 * T, heures, blocs };
}

/* PHYSIQUE-FIN */

/* --------------------------------------------------------------------------
   Données du parcours : modules, dépendances, risques du site
   -------------------------------------------------------------------------- */

const MODULES = [
  { court: "Circuits continus", nom: "Fondements et circuits continus", slug: "revision-1-et-etude-de-cas-continu", cours: "Révision 1 et étude de cas continu", projet: "bus 24 V secouru de l'armoire automate, départ de la pompe" },
  { court: "Transitoires", nom: "Stockage d'énergie et régimes transitoires", slug: "revision-2-et-mini-projet-capteur", cours: "Révision 2 et mini-projet capteur", projet: "bobine de KM1, précharge et bus continu du variateur" },
  { court: "Sinusoïdal", nom: "Régime sinusoïdal monophasé", slug: "revision-3-et-analyse-d-une-charge-ac", cours: "Révision 3 et analyse d'une charge AC", projet: "bilan de Boucherot, compensation du compresseur, résonance" },
  { court: "Triphasé", nom: "Triphasé et qualité de l'énergie", slug: "revision-4-et-mini-projet-qualite-reseau", cours: "Révision 4 et mini-projet qualité réseau", projet: "puissances du tableau, rééquilibrage de l'atelier, bilan harmonique" },
  { court: "Transformateurs", nom: "Magnétisme et transformateurs", slug: "revision-5-et-etude-de-cas-transformateur", cours: "Révision 5 et étude de cas transformateur", projet: "transformateur du poste, couplage Dyn11, transformateurs de courant" },
  { court: "Machines", nom: "Machines électriques", slug: "revision-6-et-selection-d-un-entrainement", cours: "Révision 6 et sélection d'un entraînement", projet: "pompes, compresseur, convoyeur, alternateur du groupe" },
  { court: "Semi-conducteurs", nom: "Semi-conducteurs et conversion", slug: "revision-7-et-mini-projet-alimentation", cours: "Révision 7 et mini-projet alimentation", projet: "pont d'entrée du variateur, chargeur du bus 24 V, choix des IGBT" },
  { court: "Onduleurs", nom: "Onduleurs, variateurs et intégration", slug: "revision-8-et-etude-de-cas-variateur", cours: "Révision 8 et étude de cas variateur", projet: "variateur de la pompe : modulation, freinage, CEM, thermique, protections" },
  { court: "Automatique", nom: "Automatique et régulation", slug: "revision-9-et-mini-projet-regulation", cours: "Révision 9 et mini-projet régulation", projet: "régulation de pression, PI numérique, vitesse du convoyeur" },
  { court: "Mesure", nom: "Mesure et instrumentation", slug: "revision-10-et-diagnostic-de-mesure", cours: "Révision 10 et diagnostic de mesure", projet: "incertitude de la pression, station de pesée, boucles 4-20 mA" },
  { court: "Installations BT", nom: "Installations basse tension", slug: "revision-11-et-etude-de-cas-installation-bt", cours: "Révision 11 et étude de cas installation BT", projet: "TN-S, câbles, protections, courts-circuits, sélectivité, foudre, dossier" },
  { court: "Réseaux", nom: "Réseaux électriques", slug: "reseaux-electriques-et-per-unit", cours: "Réseaux électriques et per unit", projet: "valeurs réduites, plan de tension, défauts dissymétriques, poste HTA" },
  { court: "Automatismes", nom: "Automatismes et supervision", slug: "automates-programmables-industriels", cours: "Automates programmables industriels", projet: "automate +ARM1, Grafcet du convoyeur, Profinet, supervision segmentée" },
  { court: "Renouvelables", nom: "Énergies renouvelables et synthèse", slug: "micro-reseaux-integration-et-projet-final", cours: "Micro-réseaux, intégration et projet final", projet: "toiture photovoltaïque, batterie LFP, micro-réseau" },
];

/* Dépendances : [module amont, module aval, notion transmise], modules numérotés de 1 à 14. */
const LIENS = [
  [1, 2, "lois de Kirchhoff et Thévenin, mises en équations différentielles"],
  [1, 3, "mêmes lois, écrites en nombres complexes"],
  [1, 10, "diviseurs, ponts et charge d'une source de mesure"],
  [1, 11, "résistance des conducteurs, chute de tension"],
  [2, 7, "énergie stockée dans L et C, commutation"],
  [2, 9, "premier et second ordres, constantes de temps"],
  [3, 4, "phaseurs et puissances, étendus au triphasé"],
  [3, 5, "impédances, réactances magnétisante et de fuite"],
  [4, 6, "champ tournant, couplages étoile et triangle"],
  [4, 7, "redresseurs triphasés et harmoniques qu'ils injectent"],
  [4, 11, "bilan de puissance, courants d'emploi"],
  [4, 12, "composantes symétriques, valeurs réduites"],
  [5, 6, "circuit magnétique, induction, schéma équivalent"],
  [5, 12, "impédance de court-circuit, couplage Dyn11"],
  [6, 8, "commande du couple et de la vitesse"],
  [6, 11, "courant de démarrage, protection des moteurs"],
  [7, 8, "cellules de commutation, MLI, pertes"],
  [8, 14, "onduleurs photovoltaïques, convertisseur de batterie"],
  [8, 9, "variateur et moteur, procédé à réguler par boucles de courant et de vitesse"],
  [9, 14, "statisme, réglage secondaire"],
  [9, 10, "filtrage, échantillonnage, réponse dynamique des capteurs"],
  [10, 13, "entrées 4-20 mA, échantillonnage"],
  [11, 12, "courants de court-circuit, sélectivité"],
  [11, 13, "états des disjoncteurs, sécurité câblée"],
  [11, 14, "protections et neutre en îlot"],
  [12, 14, "découplage, plan de tension, raccordement"],
  [13, 14, "modes, délestage, conduite"],
];

/* Registre des risques du site : gravité G et probabilité P de 1 à 4, avant et après mesures. */
const RISQUES = [
  { id: "R1", nom: "Défaut non éliminé en îlot, convertisseur limité plus bas que prévu", avant: [4, 3], apres: [4, 1], mesure: "fiche du constructeur, second jeu vérifié, différentiels, essai" },
  { id: "R2", nom: "Vital perdu la nuit en îlot sans groupe, niveau 1 plus gourmand que prévu", avant: [3, 3], apres: [3, 1], mesure: "comptage du niveau 1 et marge sur le plancher, essai de capacité, groupe essayé chaque mois" },
  { id: "R3", nom: "Tension du tableau hors plage l'été ou l'hiver", avant: [2, 3], apres: [2, 1], mesure: "données du régleur, enregistrements, consigne réactive, compensation" },
  { id: "R4", nom: "Couplage du groupe hors synchronisme", avant: [4, 2], apres: [4, 1], mesure: "synchroniseur et contrôle de synchronisme indépendant, essais" },
  { id: "R5", nom: "Intrusion par la supervision", avant: [4, 2], apres: [4, 1], mesure: "zones et conduits, second facteur, correctifs, journalisation" },
  { id: "R6", nom: "Charpente insuffisante pour les modules", avant: [3, 2], apres: [3, 1], mesure: "étude de structure avant commande" },
  { id: "R7", nom: "Sélectivité de Q1 et Q2 non garantie", avant: [2, 3], apres: [2, 1], mesure: "table de sélectivité du constructeur" },
  { id: "R8", nom: "Emballement thermique de la batterie", avant: [4, 1], apres: [4, 1], mesure: "BMS, détection, compartimentage ; risque résiduel accepté" },
  { id: "R9", nom: "Dérive de l'état de charge estimé par le BMS", avant: [2, 2], apres: [2, 1], mesure: "recalage à pleine charge, essai de capacité annuel" },
];

/* Profil de l'exemple de la section E : notes de 0 à 4 des quatorze modules. */
const PROFIL_EXEMPLE = [4, 3, 3, 2, 3, 2, 1, 2, 1, 3, 2, 1, 3, 4];

/* --------------------------------------------------------------------------
   Outils de dessin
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

function hachures(id) {
  return (
    '<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">' +
    '<path d="M0 0V6" stroke="currentColor" stroke-width="1.6" fill="none"/></pattern>'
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

function losange(x, y, r = 6) {
  return "M" + f1(x) + " " + f1(y - r) + "L" + f1(x + r) + " " + f1(y) + "L" + f1(x) + " " + f1(y + r) + "L" + f1(x - r) + " " + f1(y) + "Z";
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

/** Repère cartésien dessiné en chaîne SVG : axes, graduations et titres. */
function axes(api, cadre, options) {
  const { X0, X1, Y0, Y1 } = cadre;
  const X = (v) => X0 + ((v - options.xMin) / (options.xMax - options.xMin)) * (X1 - X0);
  const Y = (v) => Y1 - ((v - options.yMin) / (options.yMax - options.yMin)) * (Y1 - Y0);
  let traits = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " " + Y0 + "V" + Y1 + "H" + X1 + '"/>';
  let grille = TRAITS + ' stroke-width="0.8" opacity="0.22">';
  let ecrits = "";
  for (let v = options.xMin; v <= options.xMax + 1e-9; v += options.xPas) {
    traits += '<path d="M' + f1(X(v)) + " " + Y1 + "v6" + '"/>';
    if (options.etiquettesX !== false) ecrits += texteC(X(v), Y1 + 20, dec(api, v, options.xDec || 0), ' font-size="11"');
  }
  for (let v = options.yMin; v <= options.yMax + 1e-9; v += options.yPas) {
    traits += '<path d="M' + X0 + " " + f1(Y(v)) + "h-6" + '"/>';
    if (v > options.yMin) grille += '<path d="M' + X0 + " " + f1(Y(v)) + "H" + X1 + '"/>';
    ecrits += texte(X0 - 10, Y(v) + 4, dec(api, v, options.yDec || 0), ' font-size="11" text-anchor="end"');
  }
  traits += "</g>";
  grille += "</g>";
  if (options.xTitre) ecrits += texte(X1, Y1 + 38, options.xTitre, ' font-size="11" text-anchor="end"');
  if (options.yTitre) ecrits += texte(X0 - 50, Y0 - 12, options.yTitre, ' font-size="11"');
  return { X, Y, dessin: grille + traits + ECRITS + ecrits + "</g>" };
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

/** Rangée de boutons ; un groupe exclusif se comporte comme des boutons radio. */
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
    if (def.bascule || def.groupe) bouton.setAttribute("aria-pressed", def.actif ? "true" : "false");
    const surClic = () => {
      if (def.groupe) {
        for (const autre of boutons) if (autre.dataset.groupe === def.groupe) autre.setAttribute("aria-pressed", "false");
        bouton.setAttribute("aria-pressed", "true");
        def.action();
      } else if (def.bascule) {
        const actif = bouton.getAttribute("aria-pressed") !== "true";
        bouton.setAttribute("aria-pressed", actif ? "true" : "false");
        bouton.textContent = def.libelle + (actif ? " : oui" : " : non");
        def.action(actif);
      } else {
        def.action();
      }
    };
    if (def.groupe) bouton.dataset.groupe = def.groupe;
    bouton.textContent = def.bascule ? def.libelle + (def.actif ? " : oui" : " : non") : def.libelle;
    bouton.addEventListener("click", surClic);
    nettoyeurs.push(() => bouton.removeEventListener("click", surClic));
    conteneur.appendChild(bouton);
    boutons.push(bouton);
  }
  return boutons;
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



/* --------------------------------------------------------------------------
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

let planControle = null;

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];
  planControle = null;

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireOubli(racine, api);
  construireSensibilite(racine, api);
  construireCarte(racine, api);
  construireRisques(racine, api);
  construirePlan(racine, api);
  construireExercices(racine, api);
  construireBilanExamen(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(".formule-cle, .encadre, #e-jalons-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #i-bilan-tableau, #j-tableau"),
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
  planControle = null;
}

/** Première lettre en minuscule, sigles conservés. */
function minuscule(texte) {
  return texte.charAt(0).toLowerCase() + texte.slice(1);
}

function ecouter(element, type, rappel) {
  if (!element) return;
  element.addEventListener(type, rappel);
  nettoyeurs.push(() => element.removeEventListener(type, rappel));
}

function construireDessinsStatiques(racine, api) {
  const schemas = [
    ["#d-bascule-figure svg", 1.6],
    ["#f-schema-principal svg", 2.4],
    ["#h-priorites-figure svg", 1.6],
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
      id: "ev-c1-decharge",
      titre: "Décharge d'un condensateur",
      niveau: "fondamental",
      enonce: "<p>Un condensateur se décharge dans une résistance avec une constante de temps de $2\\ \\mathrm{s}$. Quelle fraction de sa tension initiale reste-t-il au bout de $6\\ \\mathrm{s}$, en pour cent ?</p>",
      valeur: 100 * Math.exp(-3),
      unite: "%",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Fraction restante",
      etapes: [
        { texte: "$u(t) = U_0\\,e^{-t/\\tau}$, donc $u/U_0 = e^{-6/2} = e^{-3}$." },
        { texte: "$e^{-3} = 0{,}0498$, soit $4{,}98\\ \\%$.", note: "C'est la règle des $3\\tau$ : il reste $5\\ \\%$. La courbe d'oubli de la section E a la même forme." },
      ],
      visuelCorrection: correctionEtapes(["u / U0 = exp(-t / τ) = exp(-6 / 2)", "      = exp(-3) = 0,0498", "soit 4,98 %"], "Décharge exponentielle."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-c2-marge",
      titre: "Marge et bascule",
      niveau: "fondamental",
      enonce: "<p>Un résultat $y$ est proportionnel à une hypothèse $h$ et vaut $1{,}25$ fois le minimum exigé. De combien, en pour cent, l'hypothèse peut-elle baisser avant que la décision bascule ?</p>",
      valeur: 20,
      unite: "%",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Baisse admissible",
      etapes: [
        { texte: "La décision bascule quand $y$ atteint $y_s = y/1{,}25$." },
        { texte: "$y \\propto h$ : $h$ peut descendre à $1/1{,}25 = 0{,}80$ fois sa valeur, soit une baisse de $20\\ \\%$.", note: "Une marge de $25\\ \\%$ ne protège que d'une baisse de $20\\ \\%$ : $1 - 1/m$, pas $m - 1$." },
      ],
      visuelCorrection: correctionEtapes(["bascule : y = y_s = y / 1,25", "h minimal = h / 1,25 = 0,80 h", "baisse admissible = 1 - 0,80 = 20 %"], "Marge et point de bascule."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-c3-poids",
      titre: "Part du temps d'un module faible",
      niveau: "fondamental",
      enonce: "<p>Trois modules sont notés $1$, $2$ et $4$ sur $4$. Les heures de consolidation se répartissent selon les poids $w = (4 - s)^2 + 0{,}5$. Quelle part reçoit le module noté $1$, en pour cent ?</p>",
      valeur: (100 * 9.5) / 14.5,
      unite: "%",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Part du module noté 1",
      etapes: [
        { texte: "Poids : $w_1 = 9 + 0{,}5 = 9{,}5$, $w_2 = 4 + 0{,}5 = 4{,}5$, $w_4 = 0 + 0{,}5 = 0{,}5$ ; somme $14{,}5$." },
        { texte: "Part : $9{,}5/14{,}5 = 0{,}655$, soit $65{,}5\\ \\%$.", note: "Le module noté $4$ garde $3{,}4\\ \\%$ : un contact minimal, pas un abandon." },
      ],
      visuelCorrection: correctionEtapes(["w = 9,5 ; 4,5 ; 0,5   somme 14,5", "part = 9,5 / 14,5 = 0,655", "soit 65,5 %"], "Pondération des lacunes."),
    })
  );
}

/* --------------------------------------------------------------------------
   E. Oubli et révisions espacées
   -------------------------------------------------------------------------- */

function construireOubli(racine, api) {
  const conteneur = racine.querySelector("#e-oubli-vivant");
  if (!conteneur) return;
  const X0 = 80;
  const X1 = 860;
  const X = (t) => X0 + (Math.log(t + 1) / Math.log(183)) * (X1 - X0);
  const Y = (r) => 290 - (r / 100) * 260;
  let traits = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " 30V290H" + X1 + '"/>';
  let grille = TRAITS + ' stroke-width="0.8" opacity="0.22">';
  let ecritsAxes = "";
  for (const t of [0, 1, 3, 7, 14, 30, 60, 90, 180]) {
    traits += '<path d="M' + f1(X(t)) + ' 290v6"/>';
    ecritsAxes += texteC(X(t), 310, String(t), ' font-size="11"');
  }
  for (let r = 0; r <= 100; r += 20) {
    traits += '<path d="M' + X0 + " " + f1(Y(r)) + 'h-6"/>';
    if (r > 0) grille += '<path d="M' + X0 + " " + f1(Y(r)) + "H" + X1 + '"/>';
    ecritsAxes += texte(X0 - 10, Y(r) + 4, String(r), ' font-size="11" text-anchor="end"');
  }
  ecritsAxes += texte(X1, 328, "jours depuis l'apprentissage, échelle logarithmique", ' font-size="11" text-anchor="end"') + texte(X0 - 50, 18, "rétention en %", ' font-size="11"');
  const rep = { Y, dessin: grille + "</g>" + traits + "</g>" + ECRITS + ecritsAxes + "</g>" };
  const svg = svgEl("svg", {
    viewBox: "0 0 900 340",
    role: "img",
    "aria-label": "Rétention d'une connaissance sur six mois sans révision et avec la stratégie choisie",
  });
  svg.innerHTML =
    rep.dessin +
    TRAITS + ' stroke-width="1" stroke-dasharray="2 4"><path data-role="seuil" d=""/></g>' +
    TRAITS + ' stroke-width="1.6" stroke-dasharray="7 5"><path data-role="sans" d=""/></g>' +
    '<path data-role="courbe" fill="none" stroke-width="2.6" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    '<g data-role="points" fill="currentColor"></g>' +
    ECRITS + '<text data-role="etiquette" x="860" y="20" font-size="11" text-anchor="end"></text></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const etat = { strategie: "seuil", S0: 3, k: 2.5, seuil: 0.8 };
  const valeurs = api.sim.valeurs("#e-oubli-valeurs", [
    { id: "n", libelle: "Révisions sur six mois", format: (v) => v },
    { id: "dates", libelle: "Dates des révisions, en jours", format: (v) => v },
    { id: "fin", libelle: "Rétention à six mois", unite: "%", decimales: 1 },
    { id: "moy", libelle: "Rétention moyenne sur six mois", unite: "%", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const r = retention(etat);
    const sans = retention({ ...etat, strategie: "aucune" });
    role("sans").setAttribute("d", chemin(sans.serie.map((p) => [X(p.t), rep.Y(100 * p.R)])));
    role("courbe").setAttribute("d", chemin(r.serie.map((p) => [X(p.t), rep.Y(100 * p.R)])));
    role("seuil").setAttribute("d", etat.strategie === "seuil" ? "M80 " + f1(rep.Y(100 * etat.seuil)) + "H860" : "");
    role("points").innerHTML = r.revisions.map((v) => '<circle cx="' + f1(X(v.t)) + '" cy="' + f1(rep.Y(100 * v.avant)) + '" r="4"/>').join("");
    role("etiquette").textContent =
      etat.strategie === "aucune" ? "sans révision" : etat.strategie === "calendrier" ? "calendrier fixe : 1, 7, 30 et 90 jours" : "révision au seuil de " + dec(api, 100 * etat.seuil, 0) + " %";
    if (valeurs) {
      valeurs.maj({
        n: r.revisions.length === 0 ? "aucune" : String(r.revisions.length),
        dates: r.revisions.length === 0 ? "aucune" : r.revisions.map((v) => dec(api, v.t, v.t < 10 ? 1 : 0)).join(" ; "),
        fin: 100 * r.Rfin,
        moy: 100 * r.Rmoy,
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-oubli-boutons"), [
    { libelle: "Sans révision", groupe: "strategie", actif: false, action: () => { etat.strategie = "aucune"; rendre(); } },
    { libelle: "Calendrier fixe : 1, 7, 30, 90 jours", groupe: "strategie", actif: false, action: () => { etat.strategie = "calendrier"; rendre(); } },
    { libelle: "Révision au seuil choisi", groupe: "strategie", actif: true, action: () => { etat.strategie = "seuil"; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-oubli-curseurs",
    [
      { id: "S0", libelle: "Stabilité initiale $S_0$", min: 1, max: 10, pas: 0.5, valeur: 3, format: (v) => dec(api, v, 1) + " jours" },
      { id: "k", libelle: "Facteur d'allongement $k$", min: 1.5, max: 4, pas: 0.1, valeur: 2.5, format: (v) => dec(api, v, 1) },
      { id: "seuil", libelle: "Seuil de révision $R^*$", min: 50, max: 95, pas: 5, valeur: 80, format: (v) => dec(api, v, 0) + " %" },
    ],
    (lues) => {
      etat.S0 = lues.S0;
      etat.k = lues.k;
      etat.seuil = lues.seuil / 100;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  api.rendreMaths(racine.querySelector("#e-oubli-curseurs"));
  rendre();
}

/* --------------------------------------------------------------------------
   E. Marges des décisions du projet
   -------------------------------------------------------------------------- */

function construireSensibilite(racine, api) {
  const conteneur = racine.querySelector("#e-sensibilite-vivant");
  if (!conteneur) return;
  const X0 = 360;
  const X1 = 860;
  const X = (m) => X0 + (Math.min(2, Math.max(0, m)) / 2) * (X1 - X0);
  const lignes = decisions(HYP_DEFAUT);
  let fond = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " 20V" + (30 + lignes.length * 50) + '"/>';
  let ecrits = "";
  for (const m of [0, 0.5, 1, 1.5, 2]) {
    fond += '<path d="M' + f1(X(m)) + " " + (30 + lignes.length * 50) + 'v6"/>';
    ecrits += texteC(X(m), 52 + lignes.length * 50, dec(api, m, 1), ' font-size="11"');
  }
  fond += "</g>" + TRAITS + ' stroke-width="2.4" stroke-dasharray="5 4"><path d="M' + f1(X(1)) + " 14V" + (30 + lignes.length * 50) + '"/></g>';
  ecrits += texte(X1, 70 + lignes.length * 50, "marge : résultat rapporté au seuil ; la décision tient à droite de 1", ' font-size="11" text-anchor="end"');
  lignes.forEach((l, i) => {
    ecrits += texte(X0 - 12, 30 + i * 50 + 20, l.nom, ' font-size="11" text-anchor="end"');
  });
  const svg = svgEl("svg", {
    viewBox: "0 0 900 " + (80 + lignes.length * 50),
    role: "img",
    "aria-label": "Marges de cinq décisions du projet selon les hypothèses réglées",
  });
  svg.innerHTML = fond + '<g data-role="barres"></g>' + ECRITS + ecrits + "</g>";
  conteneur.appendChild(svg);
  const barres = svg.querySelector('[data-role="barres"]');
  const etat = { ...HYP_DEFAUT };
  const valeurs = api.sim.valeurs("#e-sensibilite-valeurs", [
    { id: "tiennent", libelle: "Décisions qui tiennent", format: (v) => v },
    { id: "pompe", libelle: "Courant de défaut en îlot et seuil", format: (v) => v },
    { id: "reserve", libelle: "Énergie du plancher et besoin réel du niveau 1", format: (v) => v },
    { id: "tension", libelle: "Tableau l'été et l'hiver", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const d = decisions(etat);
    barres.innerHTML = d
      .map((l, i) => {
        const y = 30 + i * 50 + 4;
        const couleur = l.marge >= 1 ? "var(--serie-1)" : "var(--serie-2)";
        return (
          '<rect x="' + X0 + '" y="' + y + '" width="' + f1(X(l.marge) - X0) + '" height="22" fill-opacity="0.8" style="fill: ' + couleur + '"/>' +
          ECRITS + texte(Math.min(Math.max(X(l.marge), X(1) + 4), X1 - 50) + 8, y + 16, dec(api, l.marge, 3), ' font-size="11"') + "</g>"
        );
      })
      .join("");
    if (valeurs) {
      valeurs.maj({
        tiennent: d.filter((l) => l.marge >= 1).length + " sur " + d.length,
        pompe: dec(api, d[0].y, 1) + " A pour " + dec(api, d[0].ys, 0) + " A",
        reserve: dec(api, d[1].y, 1) + " kWh pour " + dec(api, d[1].ys, 1) + " kWh",
        tension: dec(api, d[4].ete, 1) + " V et " + dec(api, (394.6 * etat.uHTA) / 1.02, 1) + " V, pour 392 à 418 V",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-sensibilite-curseurs",
    [
      { id: "k", libelle: "Limite de courant du convertisseur, en multiples de $I_n$", min: 1, max: 2, pas: 0.05, valeur: 1.5, format: (v) => dec(api, v, 2) },
      { id: "Pv", libelle: "Consommation réelle du niveau 1 la nuit, prévue à 6,5 kW", min: 4.5, max: 9, pas: 0.25, valeur: 6.5, format: (v) => dec(api, v, 2) + " kW" },
      { id: "nuit", libelle: "Durée réelle de la nuit utile, prévue à 14,25 h", min: 12.5, max: 16.5, pas: 0.25, valeur: 14.25, format: (v) => dec(api, v, 2) + " h" },
      { id: "soh", libelle: "État de santé réel, en pour cent de l'estimation", min: 85, max: 105, pas: 1, valeur: 100, format: (v) => dec(api, v, 0) + " %" },
      { id: "Scc", libelle: "Puissance de court-circuit du réseau", min: 50, max: 500, pas: 10, valeur: 250, format: (v) => dec(api, v, 0) + " MVA" },
      { id: "b", libelle: "Consommation à vide du groupe $b$, en L/h par kW", min: 0.04, max: 0.12, pas: 0.00005, valeur: 0.08145, format: (v) => dec(api, v, 5) },
      { id: "uHTA", libelle: "Tension des barres HTA du poste source", min: 1, max: 1.04, pas: 0.001, valeur: 1.02, format: (v) => dec(api, v, 3) + " pu" },
    ],
    (lues) => {
      Object.assign(etat, lues, { soh: lues.soh / 100 });
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  api.rendreMaths(racine.querySelector("#e-sensibilite-curseurs"));
  rendre();
}

/* --------------------------------------------------------------------------
   F. Carte des quatorze modules
   -------------------------------------------------------------------------- */

function construireCarte(racine, api) {
  const conteneur = racine.querySelector("#f-carte-vivant");
  const detail = racine.querySelector("#f-carte-detail");
  if (!conteneur) return;
  const C = { x: 450, y: 290 };
  const pos = MODULES.map((m, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / MODULES.length;
    return { x: C.x + 250 * Math.cos(a), y: C.y + 225 * Math.sin(a), c: Math.cos(a), s: Math.sin(a) };
  });
  let courbes = "";
  LIENS.forEach(([a, b], i) => {
    const p = pos[a - 1];
    const q = pos[b - 1];
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    const cx = C.x + 0.3 * (mx - C.x);
    const cy = C.y + 0.3 * (my - C.y);
    courbes += '<path data-lien="' + i + '" d="M' + f1(p.x) + " " + f1(p.y) + "Q" + f1(cx) + " " + f1(cy) + " " + f1(q.x) + " " + f1(q.y) + '" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.35"/>';
  });
  let noeuds = "";
  pos.forEach((p, i) => {
    const ancre = p.c > 0.3 ? "start" : p.c < -0.3 ? "end" : "middle";
    const lx = C.x + 290 * p.c;
    const ly = C.y + 258 * p.s + (Math.abs(p.c) <= 0.3 ? (p.s < 0 ? -2 : 10) : 4);
    noeuds +=
      '<g data-noeud="' + i + '" tabindex="0" role="button" aria-label="Module ' + (i + 1) + ", " + MODULES[i].nom + '" style="cursor: pointer">' +
      '<circle cx="' + f1(p.x) + '" cy="' + f1(p.y) + '" r="21" stroke="currentColor" stroke-width="2" style="fill: var(--serie-1)" fill-opacity="0.25"/>' +
      '<text x="' + f1(p.x) + '" y="' + f1(p.y + 5) + '" text-anchor="middle" font-size="14" font-weight="600" fill="currentColor" font-family="ui-monospace, monospace">' + (i + 1) + "</text>" +
      '<text x="' + f1(lx) + '" y="' + f1(ly) + '" text-anchor="' + ancre + '" font-size="12" fill="currentColor" font-family="ui-monospace, monospace">' + MODULES[i].court + "</text></g>";
  });
  const svg = svgEl("svg", {
    viewBox: "0 0 900 580",
    role: "img",
    "aria-label": "Carte des quatorze modules du parcours et de leurs dépendances",
  });
  svg.innerHTML = '<g data-role="liens">' + courbes + "</g>" + noeuds;
  conteneur.appendChild(svg);
  const chemins = Array.from(svg.querySelectorAll("[data-lien]"));
  const disques = Array.from(svg.querySelectorAll("[data-noeud]"));
  let choisi = -1;

  function lienCours(m) {
    return '<a href="#/cours/' + m.slug + '">' + m.cours + "</a>";
  }

  function rendre() {
    chemins.forEach((chemin, i) => {
      const [a, b] = LIENS[i];
      const amont = choisi >= 0 && b - 1 === choisi;
      const aval = choisi >= 0 && a - 1 === choisi;
      chemin.setAttribute("opacity", choisi < 0 ? "0.35" : amont || aval ? "1" : "0.08");
      chemin.setAttribute("stroke-width", amont || aval ? "2.8" : "1.6");
      chemin.setAttribute("stroke-dasharray", amont ? "7 5" : "none");
      chemin.style.stroke = aval ? "var(--serie-1)" : amont ? "var(--serie-2)" : "";
    });
    disques.forEach((g, i) => {
      const cercle = g.querySelector("circle");
      cercle.setAttribute("fill-opacity", i === choisi ? "0.6" : "0.25");
      g.setAttribute("aria-pressed", i === choisi ? "true" : "false");
    });
    if (!detail) return;
    if (choisi < 0) {
      detail.innerHTML =
        "<p>" + LIENS.length + " dépendances relient les " + MODULES.length + " modules. Sélectionnez un module pour voir ses prérequis, en tirets, les modules qu'il alimente, en trait plein, et son rôle dans le projet.</p>";
      return;
    }
    const m = MODULES[choisi];
    const amont = LIENS.filter(([, b]) => b - 1 === choisi);
    const aval = LIENS.filter(([a]) => a - 1 === choisi);
    const ligne = (n, notion) => "<li>Module " + n + ", " + minuscule(MODULES[n - 1].nom) + " : " + notion + "</li>";
    detail.innerHTML =
      "<p><strong>Module " + (choisi + 1) + ", " + m.nom + ".</strong> Dans le projet : " + m.projet + ".</p>" +
      "<p>S'appuie sur :</p>" + (amont.length ? "<ul>" + amont.map(([a, , n]) => ligne(a, n)).join("") + "</ul>" : "<p>aucun autre module du parcours ; c'est le socle.</p>") +
      "<p>Sert à :</p>" + (aval.length ? "<ul>" + aval.map(([, b, n]) => ligne(b, n)).join("") + "</ul>" : "<p>aucun module de ce parcours ; c'est la destination.</p>") +
      "<p>À revoir en premier : " + lienCours(m) + ".</p>";
  }

  disques.forEach((g, i) => {
    ecouter(g, "click", () => {
      choisi = choisi === i ? -1 : i;
      rendre();
    });
    ecouter(g, "keydown", (evenement) => {
      if (evenement.key === "Enter" || evenement.key === " ") {
        evenement.preventDefault();
        choisi = choisi === i ? -1 : i;
        rendre();
      }
    });
  });
  rangeeBoutons(racine.querySelector("#f-carte-boutons"), [
    { libelle: "Module précédent", action: () => { choisi = choisi <= 0 ? MODULES.length - 1 : choisi - 1; rendre(); } },
    { libelle: "Module suivant", action: () => { choisi = choisi >= MODULES.length - 1 ? 0 : choisi + 1; rendre(); } },
    { libelle: "Toute la carte", action: () => { choisi = -1; rendre(); } },
  ]);
  rendre();
}

/* --------------------------------------------------------------------------
   I. Registre des risques
   -------------------------------------------------------------------------- */

function construireRisques(racine, api) {
  const conteneur = racine.querySelector("#i-risques-vivant");
  if (!conteneur) return;
  const X0 = 150;
  const L = 160;
  const Y1 = 370;
  const H = 85;
  const cx = (p) => X0 + (p - 0.5) * L;
  const cy = (g) => Y1 - (g - 0.5) * H;
  let fond = "<defs>" + hachures("i-rq-h") + "</defs>";
  for (let g = 1; g <= 4; g += 1) {
    for (let p = 1; p <= 4; p += 1) {
      if (g * p >= 8) fond += '<rect x="' + (X0 + (p - 1) * L) + '" y="' + (Y1 - g * H) + '" width="' + L + '" height="' + H + '" fill="url(#i-rq-h)" opacity="0.22"/>';
    }
  }
  fond += TRAITS + ' stroke-width="1.4"><rect x="' + X0 + '" y="' + (Y1 - 4 * H) + '" width="' + 4 * L + '" height="' + 4 * H + '"/>';
  for (let i = 1; i < 4; i += 1) fond += '<path d="M' + (X0 + i * L) + " " + (Y1 - 4 * H) + "V" + Y1 + "M" + X0 + " " + (Y1 - i * H) + "H" + (X0 + 4 * L) + '"/>';
  fond += "</g>";
  let ecrits = "";
  for (let i = 1; i <= 4; i += 1) {
    ecrits += texteC(cx(i), Y1 + 22, String(i), ' font-size="12"') + texte(X0 - 14, cy(i) + 4, String(i), ' font-size="12" text-anchor="end"');
  }
  ecrits += texteC(X0 + 2 * L, Y1 + 44, "probabilité", ' font-size="12"') + texte(X0 - 40, Y1 - 4 * H - 12, "gravité", ' font-size="12"');
  const svg = svgEl("svg", {
    viewBox: "0 0 820 430",
    role: "img",
    "aria-label": "Matrice des risques du site, gravité en fonction de la probabilité, avant ou après les mesures",
  });
  svg.innerHTML = fond + '<g data-role="points"></g>' + ECRITS + ecrits + "</g>";
  conteneur.appendChild(svg);
  const points = svg.querySelector('[data-role="points"]');
  const decalages = [[-40, -20], [40, -20], [-40, 22], [40, 22], [0, 0]];
  const etat = { apres: false };
  const valeurs = api.sim.valeurs("#i-risques-valeurs", [
    { id: "total", libelle: "Criticité totale, somme des produits", format: (v) => v },
    { id: "critiques", libelle: "Risques de criticité 8 et plus", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const cases = new Map();
    let s = "";
    for (const r of RISQUES) {
      const [g, p] = etat.apres ? r.apres : r.avant;
      const cle = g + "-" + p;
      const rang = cases.get(cle) || 0;
      cases.set(cle, rang + 1);
      const [dx, dy] = decalages[Math.min(rang, decalages.length - 1)];
      const x = cx(p) + dx;
      const y = cy(g) + dy;
      s += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="17" stroke="currentColor" stroke-width="1.6" style="fill: ' + (g * p >= 8 ? "var(--serie-2)" : "var(--serie-1)") + '" fill-opacity="0.55"/>';
      s += ECRITS + texteC(x, y + 4, r.id, ' font-size="11" font-weight="600"') + "</g>";
    }
    points.innerHTML = s;
    const produits = RISQUES.map((r) => (etat.apres ? r.apres : r.avant)).map(([g, p]) => g * p);
    if (valeurs) {
      valeurs.maj({
        total: String(produits.reduce((a, b) => a + b, 0)) + (etat.apres ? " après mesures, contre 63 avant" : " avant mesures"),
        critiques: String(produits.filter((c) => c >= 8).length),
      });
    }
  }

  rangeeBoutons(racine.querySelector("#i-risques-boutons"), [
    { libelle: "Avant les mesures", groupe: "risques", actif: true, action: () => { etat.apres = false; rendre(); } },
    { libelle: "Après les mesures", groupe: "risques", actif: false, action: () => { etat.apres = true; rendre(); } },
  ]);

  const liste = racine.querySelector("#i-risques-liste");
  if (liste) {
    liste.innerHTML =
      '<div class="cadre-tableau"><table><thead><tr><th>Repère</th><th>Risque</th><th>Avant, G × P</th><th>Mesure</th><th>Après, G × P</th></tr></thead><tbody>' +
      RISQUES.map(
        (r) =>
          "<tr><td>" + r.id + "</td><td>" + r.nom + "</td><td>" + r.avant[0] + " × " + r.avant[1] + " = " + r.avant[0] * r.avant[1] + "</td><td>" + r.mesure +
          "</td><td>" + r.apres[0] + " × " + r.apres[1] + " = " + r.apres[0] * r.apres[1] + "</td></tr>"
      ).join("") +
      "</tbody></table></div>";
  }
  rendre();
}

/* --------------------------------------------------------------------------
   P. Plan de consolidation
   -------------------------------------------------------------------------- */

function construirePlan(racine, api) {
  const conteneur = racine.querySelector("#p-plan-vivant");
  if (!conteneur) return;
  const memoire = api.stockage.lire("plan", null);
  const notes = Array.isArray(memoire && memoire.notes) && memoire.notes.length === MODULES.length ? memoire.notes.slice() : PROFIL_EXEMPLE.slice();
  let heures = memoire && Number.isFinite(memoire.heures) ? memoire.heures : 6;
  const X0 = 200;
  const X1 = 870;
  const X = (s) => X0 + (s / 26) * (X1 - X0);
  const H = 22;
  const Y0 = 30;
  const n = MODULES.length;
  const yRev = Y0 + n * H + 10;
  const yPra = yRev + H;
  const bas = yPra + H;
  let fond = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " " + (Y0 - 6) + "V" + bas + "H" + X1 + '"/>';
  let ecrits = "";
  for (let s = 0; s <= 26; s += 2) {
    fond += '<path d="M' + f1(X(s)) + " " + bas + 'v6"/>';
    if (s % 4 === 0 || s === 26) ecrits += texteC(X(s), bas + 22, String(s), ' font-size="11"');
  }
  fond += "</g>" + TRAITS + ' stroke-width="1" stroke-dasharray="2 4">';
  for (let mois = 1; mois <= 5; mois += 1) fond += '<path d="M' + f1(X((26 * mois) / 6)) + " " + (Y0 - 6) + "V" + bas + '"/>';
  fond += "</g>";
  ecrits += texte(X1, bas + 40, "semaines ; pointillés : points d'étape mensuels", ' font-size="11" text-anchor="end"');
  ecrits += texte(X0 - 10, yRev + 15, "révision espacée", ' font-size="11" text-anchor="end"') + texte(X0 - 10, yPra + 15, "pratique", ' font-size="11" text-anchor="end"');
  const svg = svgEl("svg", {
    viewBox: "0 0 900 " + (bas + 50),
    role: "img",
    "aria-label": "Plan de consolidation de six mois : modules par ordre de priorité, révision espacée et pratique",
  });
  svg.innerHTML =
    "<defs>" + hachures("p-pl-h") + "</defs>" + fond +
    '<g data-role="blocs"></g>' +
    '<rect x="' + X0 + '" y="' + (yRev + 3) + '" width="' + (X1 - X0) + '" height="' + (H - 6) + '" fill="url(#p-pl-h)" opacity="0.6"/>' +
    '<rect x="' + X0 + '" y="' + (yPra + 3) + '" width="' + (X1 - X0) + '" height="' + (H - 6) + '" fill-opacity="0.35" style="fill: var(--serie-3)"/>' +
    ECRITS + ecrits + '<g data-role="noms"></g></g>';
  conteneur.appendChild(svg);
  const blocs = svg.querySelector('[data-role="blocs"]');
  const noms = svg.querySelector('[data-role="noms"]');
  const valeurs = api.sim.valeurs("#p-plan-valeurs", [
    { id: "budget", libelle: "Budget sur vingt-six semaines", unite: "h", decimales: 0 },
    { id: "repartition", libelle: "Consolidation, révision espacée, pratique", format: (v) => v },
    { id: "priorites", libelle: "Trois priorités", format: (v) => v },
    { id: "deuxMois", libelle: "Modules consolidés les deux premiers mois", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const p = plan(notes, heures);
    let s = "";
    let e = "";
    p.blocs.forEach((b, rang) => {
      const y = Y0 + rang * H;
      s += '<rect x="' + f1(X(b.debut)) + '" y="' + (y + 3) + '" width="' + f1(Math.max(1.5, X(b.fin) - X(b.debut))) + '" height="' + (H - 6) + '" rx="3" fill-opacity="0.8" style="fill: ' + (notes[b.i] <= 1 ? "var(--serie-2)" : "var(--serie-1)") + '"/>';
      e += texte(X0 - 10, y + 15, MODULES[b.i].court + ", " + notes[b.i], ' font-size="11" text-anchor="end"');
    });
    blocs.innerHTML = s;
    noms.innerHTML = e;
    const deuxMois = p.blocs.filter((b) => b.debut < 26 / 3 - 1e-9).map((b) => minuscule(MODULES[b.i].court));
    if (valeurs) {
      valeurs.maj({
        budget: p.T,
        repartition: dec(api, p.consolidation, 1) + " h ; " + dec(api, p.revision, 1) + " h, soit " + dec(api, p.revision / 26, 1) + " h par semaine ; " + dec(api, p.pratique, 1) + " h",
        priorites: p.blocs.slice(0, 3).map((b) => minuscule(MODULES[b.i].court) + " " + dec(api, b.heures, 1) + " h").join(" ; "),
        deuxMois: deuxMois.join(", "),
      });
    }
    api.stockage.ecrire("plan", { notes: notes.slice(), heures });
  }

  const parametres = MODULES.map((m, i) => ({
    id: "n" + i,
    libelle: "Module " + (i + 1) + ", " + minuscule(m.court),
    min: 0,
    max: 4,
    pas: 1,
    valeur: notes[i],
    format: (v) => dec(api, v, 0) + " sur 4",
  }));
  parametres.push({ id: "heures", libelle: "Heures disponibles par semaine", min: 2, max: 12, pas: 0.5, valeur: heures, format: (v) => dec(api, v, 1) + " h" });
  const curseurs = api.sim.curseurs("#p-plan-curseurs", parametres, (lues) => {
    for (let i = 0; i < MODULES.length; i += 1) notes[i] = lues["n" + i];
    heures = lues.heures;
    rendre();
  });
  if (curseurs) ressources.push(curseurs);
  planControle = {
    definirNotes(nouvelles) {
      nouvelles.forEach((v, i) => {
        if (v === null || v === undefined || !curseurs) return;
        curseurs.definir("n" + i, v);
      });
    },
  };
  rendre();
}

/* --------------------------------------------------------------------------
   K. Examen final
   -------------------------------------------------------------------------- */

/** Correction de X2 : établissement du courant dans la bobine de KM1. */
function visuelX2(conteneur, moteurApi) {
  const X = (t) => 80 + (t / 100) * 560;
  const Y = (i) => 200 - (i / 0.5) * 160;
  const points = [];
  for (let t = 0; t <= 100; t += 2) points.push([X(t), Y(0.5 * (1 - Math.exp(-t / 25)))]);
  let s = TRAITS + ' stroke-width="1.4"><path d="M80 30V200H660"/></g>';
  s += TRAITS + ' stroke-width="1" stroke-dasharray="3 4"><path d="M80 ' + f1(Y(0.5)) + "H660M80 " + f1(Y(0.3)) + "H" + f1(X(22.9)) + "V200" + '"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="' + chemin(points) + '"/></g>';
  s += '<circle cx="' + f1(X(22.9)) + '" cy="' + f1(Y(0.3)) + '" r="6" fill="currentColor"/>';
  let e = ECRITS + texte(74, Y(0.5) + 4, "0,5 A", ' font-size="10" text-anchor="end"') + texte(74, Y(0.3) + 4, "0,3 A", ' font-size="10" text-anchor="end"');
  e += texteC(X(22.9), 216, "22,9 ms", ' font-size="10"') + texteC(X(100), 216, "100 ms", ' font-size="10"');
  e += texte(X(30), Y(0.3) + 22, "i = 0,5 (1 - exp(-t / 25 ms))", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 680 230", s + e, "Le courant atteint 0,3 A, 60 % de sa valeur finale, au bout de τ ln 2,5.");
}

/** Correction de X4 : spectre du courant de la pompe. */
function visuelX4(conteneur, moteurApi) {
  const rangs = [[1, 100], [5, 30], [7, 12], [11, 7], [13, 5]];
  const Y = (p) => 200 - (p / 100) * 160;
  let s = TRAITS + ' stroke-width="1.4"><path d="M60 30V200H660"/></g>';
  let e = ECRITS;
  rangs.forEach(([r, p], i) => {
    const x = 110 + i * 110;
    s += '<rect x="' + (x - 18) + '" y="' + f1(Y(p)) + '" width="36" height="' + f1(200 - Y(p)) + '" fill-opacity="0.8" style="fill: var(--serie-1)"/>';
    e += texteC(x, 216, "rang " + r, ' font-size="10"') + texteC(x, Y(p) - 6, p + " %", ' font-size="10"');
  });
  e += texte(330, 60, "I = 47,6 × √(1 + 0,09 + 0,0144 + 0,0049 + 0,0025)", ' font-size="11"') + texte(330, 80, "  = 47,6 × 1,0544 = 50,2 A ; THD 33,4 %", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 700 230", s + e, "Chaque harmonique ajoute son carré : la valeur efficace vraie dépasse le fondamental de 5,4 %.");
}

/** Correction de X14 : réduction de la production en surfréquence. */
function visuelX14(conteneur, moteurApi) {
  const X = (f) => 80 + ((f - 49.8) / 1.6) * 560;
  const Y = (p) => 200 - (p / 100) * 160;
  let s = TRAITS + ' stroke-width="1.4"><path d="M80 30V200H660"/></g>';
  s += TRAITS + ' stroke-width="2.6"><path d="M' + f1(X(49.8)) + " " + f1(Y(85.47)) + "L" + f1(X(50.2)) + " " + f1(Y(85.47)) + "L" + f1(X(51.2)) + " " + f1(Y(0)) + "L" + f1(X(51.4)) + " " + f1(Y(0)) + '"/></g>';
  s += TRAITS + ' stroke-width="1" stroke-dasharray="3 4"><path d="M' + f1(X(50.6)) + " 200V" + f1(Y(51.28)) + "H80" + '"/></g>';
  s += '<circle cx="' + f1(X(50.6)) + '" cy="' + f1(Y(51.28)) + '" r="6" fill="currentColor"/>';
  let e = ECRITS + texteC(X(50.2), 216, "50,2", ' font-size="10"') + texteC(X(50.6), 216, "50,6", ' font-size="10"') + texteC(X(51.2), 216, "51,2 Hz", ' font-size="10"');
  e += texte(74, Y(85.47) + 4, "85,5", ' font-size="10" text-anchor="end"') + texte(74, Y(51.28) + 4, "51,3", ' font-size="10" text-anchor="end"');
  e += texte(X(50.7), Y(51.28) - 10, "P = 85,47 × (1 - 0,4 / 1) = 51,3 kW", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 680 230", s + e, "Pente de 2 % : la production s'annule 1 Hz au-dessus du seuil.");
}

const EXAMEN = [
  { id: "ev-x01-circuits", module: 0 },
  { id: "ev-x02-transitoire", module: 1 },
  { id: "ev-x03-compensation", module: 2 },
  { id: "ev-x04-harmoniques", module: 3 },
  { id: "ev-x05-dyn11", module: 4 },
  { id: "ev-x06-pompe", module: 5 },
  { id: "ev-x07-thermique", module: 6 },
  { id: "ev-x08-modulation", module: 7 },
  { id: "ev-x09-correcteur", module: 8 },
  { id: "ev-x10-boucle", module: 9 },
  { id: "ev-x11-defaut", module: 10 },
  { id: "ev-x12-chute", module: 11 },
  { id: "ev-x13-demarrages", module: 12 },
  { id: "ev-x14-surfrequence", module: 13 },
];

let majBilanExamen = () => {};

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";
  const apres = () => majBilanExamen();

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x01-circuits",
      titre: "Module 1, circuits continus : une bobine au bout d'un câble",
      niveau: "fondamental",
      enonce: "<p>Le bus 24 V secouru a pour équivalent de Thévenin $25{,}5\\ \\mathrm{V}$ et $0{,}25\\ \\Omega$. Il alimente, par un câble aller et retour de $2 \\times 40\\ \\mathrm{m}$ en cuivre de $1{,}5\\ \\mathrm{mm^2}$, de résistivité $0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, une charge résistive de $48\\ \\Omega$. Quelle tension reçoit la charge, en volts ?</p>",
      valeur: (48 * 25.5) / (0.25 + 1.2 + 48),
      unite: "V",
      tolerance: 0.005,
      chiffres: 2,
      libelleChamp: "Tension aux bornes de la charge",
      etapes: [
        { texte: "Câble : $R_c = \\rho\\,L/S = 0{,}0225 \\times 80/1{,}5 = 1{,}20\\ \\Omega$." },
        { texte: "Diviseur de tension : $U = 25{,}5 \\times 48/(0{,}25 + 1{,}20 + 48) = 25{,}5 \\times 48/49{,}45$." },
        { texte: "$U = 24{,}75\\ \\mathrm{V}$.", note: "Contrôle : $I = 0{,}516\\ \\mathrm{A}$, chute de $0{,}75\\ \\mathrm{V}$ dans les résistances en série, soit $2{,}9\\ \\%$ ; l'oubli du retour, $40\\ \\mathrm{m}$ au lieu de $80$, est l'erreur la plus fréquente." },
      ],
      visuelCorrection: correctionEtapes(["R_c = 0,0225 × 80 / 1,5 = 1,20 Ω", "U = 25,5 × 48 / (0,25 + 1,20 + 48)", "  = 24,75 V ; I = 0,516 A"], "Thévenin, câble et charge en série."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x02-transitoire",
      titre: "Module 2, transitoires : appel d'une bobine de contacteur",
      niveau: "fondamental",
      enonce: "<p>La bobine de KM1, $1{,}2\\ \\mathrm{H}$ et $48\\ \\Omega$, est mise sous $24\\ \\mathrm{V}$ continus. Le contacteur colle quand le courant atteint $0{,}3\\ \\mathrm{A}$. Au bout de combien de millisecondes ?</p>",
      valeur: 25 * Math.log(2.5),
      unite: "ms",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Temps d'appel",
      etapes: [
        { texte: "$\\tau = L/R = 1{,}2/48 = 25\\ \\mathrm{ms}$ ; courant final $I_\\infty = 24/48 = 0{,}5\\ \\mathrm{A}$." },
        { texte: "$i(t) = I_\\infty\\,(1 - e^{-t/\\tau})$, donc $t = -\\tau \\ln(1 - 0{,}3/0{,}5) = 25 \\ln 2{,}5$." },
        { texte: "$t = 25 \\times 0{,}916 = 22{,}9\\ \\mathrm{ms}$.", note: "Mêlé à l'automatisme : ces $23\\ \\mathrm{ms}$ s'ajoutent au temps de réaction de la chaîne de commande." },
      ],
      visuelCorrection: visuelX2,
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x03-compensation",
      titre: "Module 3, régime sinusoïdal : compensation",
      niveau: "fondamental",
      enonce: "<p>Une charge absorbe $50\\ \\mathrm{kW}$ avec un facteur de puissance de $0{,}80$. Quelle puissance réactive de condensateurs faut-il installer pour le porter à $0{,}95$, en kilovars ?</p>",
      valeur: 50 * (0.75 - Math.tan(Math.acos(0.95))),
      unite: "kvar",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Puissance des condensateurs",
      etapes: [
        { texte: "$\\tan\\varphi_1 = 0{,}75$ pour $\\cos\\varphi_1 = 0{,}80$ ; $\\tan\\varphi_2 = 0{,}329$ pour $\\cos\\varphi_2 = 0{,}95$." },
        { texte: "$Q_c = P\\,(\\tan\\varphi_1 - \\tan\\varphi_2) = 50 \\times 0{,}421 = 21{,}1\\ \\mathrm{kvar}$.", note: "Mêlé à la qualité de l'énergie : des condensateurs sur un réseau chargé d'harmoniques peuvent résonner ; on vérifie le rang de résonance, et l'on prévoit une self de désaccord si besoin." },
      ],
      visuelCorrection: correctionEtapes(["tan φ1 = 0,750 ; tan φ2 = 0,329", "Q_c = 50 × (0,750 - 0,329)", "    = 21,1 kvar"], "Triangle des puissances avant et après."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x04-harmoniques",
      titre: "Module 4, triphasé et qualité : courant efficace vrai",
      niveau: "intermédiaire",
      enonce: "<p>Une mesure, supposée ici, du courant de ligne de la pompe, alimentée par un variateur à pont de diodes avec self, donne un fondamental de $47{,}6\\ \\mathrm{A}$ et des harmoniques de rangs 5, 7, 11 et 13 valant $30$, $12$, $7$ et $5\\ \\%$ du fondamental. Quel est son courant efficace vrai, en ampères ?</p>",
      valeur: 47.6 * Math.sqrt(1 + 0.09 + 0.0144 + 0.0049 + 0.0025),
      unite: "A",
      tolerance: 0.005,
      chiffres: 1,
      libelleChamp: "Courant efficace vrai",
      etapes: [
        { texte: "$I = I_1\\sqrt{1 + \\sum (I_h/I_1)^2} = 47{,}6\\sqrt{1 + 0{,}09 + 0{,}0144 + 0{,}0049 + 0{,}0025}$." },
        { texte: "$I = 47{,}6 \\times \\sqrt{1{,}1118} = 47{,}6 \\times 1{,}0544 = 50{,}2\\ \\mathrm{A}$.", note: "Taux de distorsion $\\sqrt{0{,}1118} = 33{,}4\\ \\%$. Mêlé à l'installation : le câble s'échauffe avec $50{,}2\\ \\mathrm{A}$, pas $47{,}6$ ; une pince à valeur moyenne sous-estimerait ce courant." },
      ],
      visuelCorrection: visuelX4,
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "ev-x05-dyn11",
      titre: "Module 5, transformateurs : un défaut que la HTA ne voit pas",
      niveau: "conceptuel",
      enonce: "<p>Expliquez pourquoi un défaut franc entre une phase et le conducteur de protection, côté $400\\ \\mathrm{V}$ de T2, couplé Dyn11, ne fait apparaître aucun courant résiduel côté $20\\ \\mathrm{kV}$, et ce que cela implique pour la protection.</p>",
      motsCles: [["triangle", "delta"], ["homopolaire", "residuel", "zero"], ["basse tension", "bt", "400", "aval", "disjoncteur"]],
      minimum: 2,
      exemple: "Trois phrases : où circule la composante homopolaire, ce que voit le tore HTA, qui doit éliminer le défaut.",
      etapes: [
        { texte: "Le défaut côté étoile crée une composante homopolaire ; dans le transformateur, elle est compensée par un courant qui circule en boucle dans l'enroulement HTA en triangle." },
        { texte: "Les trois courants de ligne HTA restent sans composante homopolaire : leur somme est nulle, le tore et la protection 51N du poste ne voient rien. Seules deux lignes HTA portent un courant, réduit d'un facteur $\\sqrt3$ par rapport au triphasé." },
        { texte: "L'élimination revient donc aux protections basse tension, et la protection à maximum de courant HTA ne peut servir que de secours, avec un seuil qui tienne compte de ce facteur.", note: "Voir le cours Défauts symétriques et composantes symétriques : $5536\\ \\mathrm{A}$ au tableau, $65{,}5\\ \\mathrm{A}$ sur deux lignes HTA." },
      ],
      visuelCorrection: correctionEtapes(["défaut phase-PE côté 400 V : composante homopolaire", "enroulement HTA en triangle : elle y circule en boucle", "somme des courants HTA nulle : 51N muette", "élimination par les protections BT, 51 HTA en secours"], "Le triangle piège l'homopolaire."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x06-pompe",
      titre: "Module 6, machines : pompe à vitesse réduite",
      niveau: "intermédiaire",
      enonce: "<p>Une pompe de circulation en circuit fermé, sans hauteur géométrique, absorbe $24\\ \\mathrm{kW}$ à $1470\\ \\mathrm{tr/min}$ sous $50\\ \\mathrm{Hz}$ ; son moteur a quatre pôles. Alimentée à $40\\ \\mathrm{Hz}$ par son variateur, avec le même glissement de $30\\ \\mathrm{tr/min}$, quelle puissance absorbe-t-elle, en kilowatts ?</p>",
      valeur: 24 * Math.pow(1170 / 1470, 3),
      unite: "kW",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Puissance à 40 Hz",
      etapes: [
        { texte: "Vitesse de synchronisme à $40\\ \\mathrm{Hz}$ : $60 \\times 40/2 = 1200\\ \\mathrm{tr/min}$, donc $n = 1200 - 30 = 1170\\ \\mathrm{tr/min}$." },
        { texte: "Lois de similitude, sans hauteur géométrique : $P \\propto n^3$, donc $P = 24 \\times (1170/1470)^3 = 24 \\times 0{,}504$." },
        { texte: "$P = 12{,}1\\ \\mathrm{kW}$ : $20\\ \\%$ de vitesse en moins divisent presque la puissance par deux.", note: "La loi cubique suppose une pompe sans hauteur géométrique, hypothèse retenue pour la pompe du site au cours Variation de vitesse des moteurs asynchrones ; avec une hauteur géométrique, il faudrait croiser la courbe de la pompe et celle du réseau, et la puissance à vitesse réduite serait plus forte." },
      ],
      visuelCorrection: correctionEtapes(["n_s = 60 × 40 / 2 = 1200 tr/min ; n = 1170", "P = 24 × (1170 / 1470)³ = 24 × 0,504", "  = 12,1 kW"], "Similitude des pompes centrifuges."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x07-thermique",
      titre: "Module 7, semi-conducteurs : température de jonction",
      niveau: "fondamental",
      enonce: "<p>Un module IGBT dissipe $120\\ \\mathrm{W}$ sur son propre radiateur. Résistances thermiques : $0{,}25\\ \\mathrm{K/W}$ de la jonction au boîtier, $0{,}10$ du boîtier au radiateur, $0{,}30$ du radiateur à l'air, à $40\\ ^\\circ\\mathrm{C}$ dans l'armoire. Quelle est la température de jonction, en degrés Celsius ?</p>",
      valeur: 40 + 120 * 0.65,
      unite: "°C",
      tolerance: 0.005,
      chiffres: 0,
      libelleChamp: "Température de jonction",
      etapes: [
        { texte: "Résistances en série : $R_{th} = 0{,}25 + 0{,}10 + 0{,}30 = 0{,}65\\ \\mathrm{K/W}$." },
        { texte: "$T_j = T_a + P\\,R_{th} = 40 + 120 \\times 0{,}65 = 118\\ ^\\circ\\mathrm{C}$.", note: "Même loi qu'un circuit : la puissance joue le courant, l'écart de température la tension. Marge de $7\\ \\mathrm{K}$ seulement sous la limite de conception de $125\\ ^\\circ\\mathrm{C}$ retenue pour le variateur de la pompe, $32\\ \\mathrm{K}$ sous les $150\\ ^\\circ\\mathrm{C}$ du catalogue." },
      ],
      visuelCorrection: correctionEtapes(["R_th = 0,25 + 0,10 + 0,30 = 0,65 K/W", "T_j = 40 + 120 × 0,65", "    = 118 °C, pour 125 °C de limite de conception"], "Loi d'Ohm thermique."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x08-modulation",
      titre: "Module 8, onduleurs : tension disponible en sortie",
      niveau: "intermédiaire",
      enonce: "<p>Au point de service, le bus continu du variateur de la pompe vaut $523{,}9\\ \\mathrm{V}$. En modulation sinus-triangle, sans injection d'harmonique ni surmodulation, avec un indice de modulation de $1$, quelle tension composée efficace du fondamental l'onduleur peut-il fournir, en volts ?</p>",
      valeur: (Math.sqrt(3) / (2 * Math.sqrt(2))) * 523.9,
      unite: "V",
      tolerance: 0.005,
      chiffres: 1,
      libelleChamp: "Tension composée efficace",
      etapes: [
        { texte: "Tension simple : amplitude $m\\,U_d/2$, soit une valeur efficace $U_d/(2\\sqrt2)$ à $m = 1$." },
        { texte: "Tension composée : $\\sqrt3\\,U_d/(2\\sqrt2) = 0{,}612 \\times 523{,}9 = 320{,}8\\ \\mathrm{V}$." },
        { texte: "Le point de service demande $339\\ \\mathrm{V}$ à $42{,}25\\ \\mathrm{Hz}$ : inaccessible en sinus-triangle sans surmodulation.", note: "D'où la modulation vectorielle retenue au cours Onduleurs triphasés : elle gagne $2/\\sqrt3$ et fournit jusqu'à $523{,}9/\\sqrt2 = 370{,}5\\ \\mathrm{V}$, soit $m = 0{,}915$ au point de service." },
      ],
      visuelCorrection: correctionEtapes(["U_composée = √3 × U_d / (2 √2)", "            = 0,612 × 523,9 = 320,8 V < 339 V", "vectorielle : 523,9 / √2 = 370,5 V, m = 0,915"], "Tension disponible selon la modulation."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x09-correcteur",
      titre: "Module 9, automatique : réglage d'un PI",
      niveau: "intermédiaire",
      enonce: "<p>Un procédé du premier ordre a un gain statique de $2$ et une constante de temps de $10\\ \\mathrm{s}$. Un correcteur PI de temps intégral $T_i = 10\\ \\mathrm{s}$ compense son pôle. Quel gain proportionnel $K_p$ donne une boucle fermée du premier ordre de constante de temps $2\\ \\mathrm{s}$ ?</p>",
      valeur: 2.5,
      unite: "",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Gain proportionnel",
      etapes: [
        { texte: "Boucle ouverte : $K_p\\,\\frac{1 + T_i s}{T_i s} \\cdot \\frac{2}{1 + 10 s} = \\frac{2K_p}{10 s}$, puisque $T_i = 10\\ \\mathrm{s}$." },
        { texte: "Boucle fermée : $\\frac{1}{1 + \\tau_{bf} s}$ avec $\\tau_{bf} = 10/(2K_p)$." },
        { texte: "$10/(2K_p) = 2$ donne $K_p = 2{,}5$.", note: "Contrôle : erreur statique nulle grâce à l'intégrateur ; temps de réponse à $5\\ \\%$ de $3 \\times 2 = 6\\ \\mathrm{s}$." },
      ],
      visuelCorrection: correctionEtapes(["BO = K_p × 2 / (10 s)", "BF : τ_bf = 10 / (2 K_p) = 2 s", "K_p = 2,5"], "Compensation du pôle."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "ev-x10-boucle",
      titre: "Module 10, mesure : un niveau négatif",
      niveau: "diagnostic",
      enonce: "<p>La supervision affiche $-1{,}02\\ \\mathrm{m}$ pour le niveau de la bâche. Le transmetteur deux fils couvre $0$ à $4{,}08\\ \\mathrm{m}$ en $4$-$20\\ \\mathrm{mA}$ ; l'automate lit la tension d'une résistance de $250\\ \\Omega$. Quelle cause vérifier en premier ?</p>",
      options: [
        { texte: "La carte lit une tension nulle : boucle ouverte, transmetteur non alimenté ou résistance de mesure court-circuitée", juste: true },
        { texte: "La bâche est vide et le transmetteur mesure un niveau négatif" },
        { texte: "Le transmetteur est saturé à $20\\ \\mathrm{mA}$" },
        { texte: "L'échelle confond la plage de $0$ à $10\\ \\mathrm{V}$ et celle de $1$ à $5\\ \\mathrm{V}$" },
      ],
      etapes: [
        { texte: "Mise à l'échelle : $h = 4{,}08\\,(I - 4)/16$ ; $h = -1{,}02\\ \\mathrm{m}$ correspond à $I = 0\\ \\mathrm{mA}$, soit $0\\ \\mathrm{V}$ sur la résistance." },
        { texte: "Un transmetteur en service reste entre $3{,}8$ et $20{,}5\\ \\mathrm{mA}$ ; un zéro vrai signe une boucle coupée ou une mesure court-circuitée." },
        { texte: "Vérifier l'alimentation de boucle, la continuité, puis la résistance.", note: "Mêlé à l'automatisme et à la supervision : selon la recommandation NAMUR NE 43, un courant inférieur ou égal à $3{,}6\\ \\mathrm{mA}$, ou supérieur ou égal à $21\\ \\mathrm{mA}$, signale un défaut ; il devrait déclencher une alarme de capteur plutôt qu'un affichage de niveau." },
      ],
      visuelCorrection: correctionEtapes(["h = 4,08 × (I - 4) / 16 = -1,02 m", "donc I = 0 mA et U = 0 V", "boucle ouverte ou mesure court-circuitée", "NE 43 : défaut si I ≤ 3,6 mA ou I ≥ 21 mA"], "Le zéro vrai trahit la boucle."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x11-defaut",
      titre: "Module 11, installations : défaut en bout de câble",
      niveau: "intermédiaire",
      enonce: "<p>Le départ du compresseur, en TN-S, est un câble 4G10 en cuivre de $55\\ \\mathrm{m}$, de résistivité à chaud $0{,}0225\\ \\Omega\\,\\mathrm{mm^2/m}$, conducteur de protection de même section. Par la méthode conventionnelle, $80\\ \\%$ de $U_0 = 230\\ \\mathrm{V}$ en tête, quel est le courant d'un défaut franc phase-PE en bout, en ampères ?</p>",
      valeur: (0.8 * 230 * 10) / (0.0225 * 2 * 55),
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Courant de défaut",
      etapes: [
        { texte: "Boucle de défaut : phase et PE, $R = \\rho\\,(1 + m)\\,L/S$ avec $m = 1$, soit $0{,}0225 \\times 2 \\times 55/10 = 0{,}2475\\ \\Omega$." },
        { texte: "$I_d = 0{,}8 \\times 230/0{,}2475 = 743\\ \\mathrm{A}$, au-dessus des $624\\ \\mathrm{A}$ de la borne haute du magnétique de Q4 : coupure garantie sur le réseau." },
        { texte: "En îlot sur la batterie seule, le compresseur, au niveau 3, n'est pas alimenté. Groupe couplé, le défaut ne vaut plus qu'environ $559 + 217 = 776\\ \\mathrm{A}$, marge $1{,}24$ : le magnétique déclenche encore, de peu, et le bloc différentiel de $300\\ \\mathrm{mA}$ de Q4 complète la protection des personnes.", note: "Mêlé aux réseaux et au micro-réseau : une protection se vérifie pour chaque source et chaque mode." },
      ],
      visuelCorrection: correctionEtapes(["R = 0,0225 × 2 × 55 / 10 = 0,2475 Ω", "I_d = 0,8 × 230 / 0,2475 = 743 A > 624 A", "îlot sur batterie : compresseur non alimenté", "groupe couplé : 559 + 217 = 776 A, marge 1,24 ; différentiel 300 mA"], "Protection des personnes selon la source."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x12-chute",
      titre: "Module 12, réseaux : chute de tension dans T2",
      niveau: "avancé",
      enonce: "<p>T2, $160\\ \\mathrm{kVA}$, a une tension de court-circuit de $4\\ \\%$ et des pertes en court-circuit de $2350\\ \\mathrm{W}$. Il alimente $80{,}2\\ \\mathrm{kW}$ et $33{,}7\\ \\mathrm{kvar}$. Par la formule approchée $\\Delta U/U \\approx r\\,p + x\\,q$ en valeurs réduites sur sa base, quelle est la chute de tension relative dans T2, en pour cent ?</p>",
      valeur: 100 * ((2350 / 160000) * (80.2 / 160) + Math.sqrt(0.0016 - Math.pow(2350 / 160000, 2)) * (33.7 / 160)),
      unite: "%",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Chute de tension relative",
      etapes: [
        { texte: "$r = P_{cc}/S_n = 2350/160\\,000 = 1{,}47\\ \\%$ ; $x = \\sqrt{4^2 - 1{,}47^2} = 3{,}72\\ \\%$." },
        { texte: "$p = 80{,}2/160 = 0{,}501$ ; $q = 33{,}7/160 = 0{,}211$." },
        { texte: "$\\Delta U/U \\approx 1{,}47 \\times 0{,}501 + 3{,}72 \\times 0{,}211 = 0{,}74 + 0{,}78 = 1{,}52\\ \\%$.", note: "C'est la chute de $1{,}5\\ \\%$ du plan de tension du cours Flux de puissance ; la part réactive y pèse autant que la part active." },
      ],
      visuelCorrection: correctionEtapes(["r = 1,47 % ; x = √(16 - 2,16) = 3,72 %", "p = 0,501 ; q = 0,211", "ΔU/U ≈ 0,74 + 0,78 = 1,52 %"], "Chute de tension en valeurs réduites."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x13-demarrages",
      titre: "Module 13, automatismes : le pire cas des démarrages",
      niveau: "avancé",
      enonce: "<p>La pompe vide une bâche de $12\\ \\mathrm{m^2}$ à $100\\ \\mathrm{m^3/h}$ ; l'automate l'arrête à $0{,}40\\ \\mathrm{m}$ et autorise son redémarrage à $0{,}75\\ \\mathrm{m}$. L'apport varie selon la production entre $30$ et $80\\ \\mathrm{m^3/h}$. Quel est le nombre maximal de démarrages par heure ?</p>",
      valeur: 100 / (4 * 12 * 0.35),
      unite: "par heure",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Démarrages par heure au pire",
      etapes: [
        { texte: "Volume entre les seuils : $V = 12 \\times 0{,}35 = 4{,}2\\ \\mathrm{m^3}$ ; cycle $T = V/Q_e + V/(Q_p - Q_e)$." },
        { texte: "$T$ est minimal pour $Q_e = Q_p/2 = 50\\ \\mathrm{m^3/h}$, dans la plage : $T = 4V/Q_p = 0{,}168\\ \\mathrm{h}$, soit $604{,}8\\ \\mathrm{s}$." },
        { texte: "$N_{max} = 1/0{,}168 = 5{,}95$ démarrages par heure, sous les six admis.", note: "C'est pourquoi le cours Automates programmables industriels retient $0{,}35\\ \\mathrm{m}$ : $\\Delta h \\ge Q_p/(4 A \\times 6) = 0{,}347\\ \\mathrm{m}$. Avec $0{,}25\\ \\mathrm{m}$, on atteindrait $8{,}33$ démarrages par heure au pire apport." },
      ],
      visuelCorrection: correctionEtapes(["V = 12 × 0,35 = 4,2 m³", "T(Q_e) minimal à Q_e = Q_p / 2 : T = 4 V / Q_p = 0,168 h", "N_max = 5,95 par heure < 6", "Δh ≥ 100 / (4 × 12 × 6) = 0,347 m"], "Chercher le pire cas sur la plage."),
      surReponse: apres,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ev-x14-surfrequence",
      titre: "Module 14, renouvelables : écrêtage en îlot",
      niveau: "avancé",
      enonce: "<p>En îlot, batterie pleine, les six onduleurs produisent $85{,}47\\ \\mathrm{kW}$ quand la fréquence franchit $50{,}2\\ \\mathrm{Hz}$. Au-delà, ils réduisent leur puissance de $P_{ref}/(s\\,f_0)$ par hertz, avec un statisme $s = 2\\ \\%$, $f_0 = 50\\ \\mathrm{Hz}$ et $P_{ref}$ la puissance au franchissement. La fréquence s'établit à $50{,}6\\ \\mathrm{Hz}$. Quelle puissance produisent-ils, en kilowatts ?</p>",
      valeur: 85.47 * (1 - 0.4 / (0.02 * 50)),
      unite: "kW",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Production",
      etapes: [
        { texte: "Pente : $P_{ref}/(s\\,f_0) = 85{,}47/(0{,}02 \\times 50) = 85{,}47\\ \\mathrm{kW/Hz}$ : la production s'annule à $51{,}2\\ \\mathrm{Hz}$." },
        { texte: "À $50{,}6\\ \\mathrm{Hz}$, $0{,}4\\ \\mathrm{Hz}$ au-dessus du seuil : $P = 85{,}47 \\times (1 - 0{,}4) = 51{,}3\\ \\mathrm{kW}$." },
        { texte: "Le convertisseur de la batterie a fixé $50{,}6\\ \\mathrm{Hz}$ pour que $51{,}3\\ \\mathrm{kW}$ égalent la consommation de l'îlot.", note: "Mêlé à l'automatique : c'est un statisme, le même mécanisme que le partage entre la batterie et le groupe." },
      ],
      visuelCorrection: visuelX14,
      surReponse: apres,
    })
  );
}

/* Bilan de l'examen : une ligne par problème, nature de l'erreur et module en cause, notes proposées, report dans le plan. */
const NATURES = [
  ["", "à préciser"],
  ["connaissance", "connaissance"],
  ["comprehension", "compréhension"],
  ["methode", "méthode"],
  ["execution", "exécution"],
];
const REMEDES = {
  connaissance: "reprendre le cours du module en cause",
  comprehension: "refaire le raisonnement physique et la carte des liens",
  methode: "refaire des problèmes variés, entrelacés",
  execution: "contrôler systématiquement unités, ordres de grandeur et cas limites",
};

function construireBilanExamen(racine, api) {
  const zone = racine.querySelector("#k-bilan");
  if (!zone) return;
  zone.innerHTML =
    '<div class="cadre-tableau"><table><thead><tr><th>Problème</th><th>Résultat</th><th>Nature de l\'erreur</th><th>Module en cause</th></tr></thead><tbody data-role="lignes"></tbody></table></div>' +
    '<p data-role="resume"></p><p data-role="natures"></p><p data-role="notes"></p><div data-role="actions"></div><p data-role="message" aria-live="polite"></p>';
  const corps = zone.querySelector('[data-role="lignes"]');
  const resume = zone.querySelector('[data-role="resume"]');
  const natures = zone.querySelector('[data-role="natures"]');
  const notesTexte = zone.querySelector('[data-role="notes"]');
  const message = zone.querySelector('[data-role="message"]');
  const choix = api.stockage.lire("bilan", {}) || {};
  let proposees = [];

  function lire() {
    const etats = api.stockage.lire("exercices", {}) || {};
    return EXAMEN.map((q) => {
      const e = etats[q.id];
      if (e && e.etat === "juste") return { texte: "juste", note: 3 };
      if (e && e.etat === "partiel") return { texte: "partiel", note: 2 };
      if (e && e.etat === "faux") return { texte: "faux", note: 1 };
      if (e && e.revelee) return { texte: "correction consultée", note: 1 };
      return { texte: "non tenté", note: null };
    });
  }

  function options(liste, valeur) {
    return liste.map(([v, t]) => '<option value="' + v + '"' + (String(v) === String(valeur) ? " selected" : "") + ">" + t + "</option>").join("");
  }

  majBilanExamen = () => {
    const r = lire();
    const parModule = Array(MODULES.length).fill(null);
    const compte = { "": 0, connaissance: 0, comprehension: 0, methode: 0, execution: 0 };
    corps.innerHTML = r
      .map((x, i) => {
        const q = EXAMEN[i];
        const c = choix[q.id] || {};
        const erreur = x.note !== null && x.note < 3;
        const cause = erreur && Number.isInteger(c.module) ? c.module : q.module;
        if (x.note !== null) {
          const cible = erreur ? cause : q.module;
          parModule[cible] = parModule[cible] === null ? x.note : Math.min(parModule[cible], x.note);
        }
        if (erreur) compte[c.nature || ""] += 1;
        const listeModules = MODULES.map((m, j) => [j, (j + 1) + ", " + minuscule(m.court)]);
        return (
          "<tr><td>" + (i + 1) + ", " + minuscule(MODULES[q.module].court) + "</td><td>" + x.texte + "</td>" +
          "<td>" + (erreur ? '<select data-id="' + q.id + '" data-champ="nature" aria-label="Nature de l\'erreur du problème ' + (i + 1) + '">' + options(NATURES, c.nature || "") + "</select>" : "") + "</td>" +
          "<td>" + (erreur ? '<select data-id="' + q.id + '" data-champ="module" aria-label="Module en cause du problème ' + (i + 1) + '">' + options(listeModules, cause) + "</select>" : "") + "</td></tr>"
        );
      })
      .join("");
    proposees = parModule;
    const tentes = r.filter((x) => x.note !== null).length;
    const justes = r.filter((x) => x.texte === "juste").length;
    const erreurs = tentes - justes;
    resume.textContent =
      tentes === 0 ? "Aucun problème validé pour l'instant : le bilan se remplira à mesure de vos réponses." : justes + " réponses justes sur " + tentes + " problèmes traités, sur 14.";
    if (erreurs > 0) {
      const precisees = ["connaissance", "comprehension", "methode", "execution"].filter((n) => compte[n] > 0).sort((a, b) => compte[b] - compte[a]);
      natures.textContent =
        "Natures des erreurs : connaissance " + compte.connaissance + ", compréhension " + compte.comprehension + ", méthode " + compte.methode + ", exécution " + compte.execution +
        (compte[""] ? ", à préciser " + compte[""] : "") +
        (precisees.length ? ". Nature dominante : " + NATURES.find(([v]) => v === precisees[0])[1] + ", remède : " + REMEDES[precisees[0]] + "." : ".");
    } else {
      natures.textContent = "";
    }
    const notees = parModule.map((n, j) => (n === null ? null : minuscule(MODULES[j].court) + " " + n)).filter(Boolean);
    notesTexte.textContent = notees.length ? "Notes proposées sur 4 : " + notees.join(" ; ") + "." : "";
  };

  ecouter(corps, "change", (evenement) => {
    const champ = evenement.target;
    if (!champ || !champ.dataset || !champ.dataset.id) return;
    const c = choix[champ.dataset.id] || {};
    if (champ.dataset.champ === "module") c.module = Number(champ.value);
    else c.nature = champ.value;
    choix[champ.dataset.id] = c;
    api.stockage.ecrire("bilan", choix);
    majBilanExamen();
  });

  rangeeBoutons(zone.querySelector('[data-role="actions"]'), [
    {
      libelle: "Reporter les notes proposées dans le plan",
      action: () => {
        majBilanExamen();
        const n = proposees.filter((v) => v !== null).length;
        if (!n || !planControle) {
          message.textContent = "Rien à reporter : validez d'abord au moins un problème.";
          return;
        }
        planControle.definirNotes(proposees);
        message.textContent = n + " notes reportées dans le plan de la section P ; les autres modules gardent leur note.";
      },
    },
  ]);

  const blocs = racine.querySelector("#k-exercices-blocs");
  let minuterie = null;
  ecouter(blocs, "click", () => {
    clearTimeout(minuterie);
    minuterie = setTimeout(() => majBilanExamen(), 80);
  });
  nettoyeurs.push(() => clearTimeout(minuterie));
  nettoyeurs.push(() => {
    majBilanExamen = () => {};
  });
  majBilanExamen();
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function dessinPlagesQuiz() {
  const X = (v) => 140 + v * 4.6;
  let s = TRAITS + ' stroke-width="1.4"><path d="M140 50H600M140 130H600M140 210H600"/></g>';
  s += '<g fill="currentColor" fill-opacity="0.25" stroke="none"><rect x="' + X(20) + '" y="38" width="' + (X(70) - X(20)) + '" height="24"/><rect x="' + X(30) + '" y="118" width="' + (X(70) - X(30)) + '" height="24"/><rect x="' + X(25) + '" y="198" width="' + (X(65) - X(25)) + '" height="24"/></g>';
  s += TRAITS + ' stroke-width="4"><path d="M' + X(45) + " 30V70M" + X(92) + " 110V150M" + X(5) + ' 190V230"/></g>';
  s += ECRITS + texte(20, 54, "hypothèse A", ' font-size="11"') + texte(20, 134, "hypothèse B", ' font-size="11"') + texte(20, 214, "hypothèse C", ' font-size="11"');
  s += texte(600, 250, "rectangle : plage plausible ; trait épais : point de bascule", ' font-size="11" text-anchor="end"') + "</g>";
  return s;
}

const VISUELS_QUIZ = [
  etapes(["se tester : utilité élevée", "espacer : utilité élevée", "relire, surligner : utilité faible"], "Synthèse de Dunlosky et collègues, 2013."),
  etapes(["R = exp(-t / S) = 0,8", "t = S ln(1 / 0,8) = 0,223 S"], "Date de révision au seuil."),
  etapes(["R = exp(-10 / 4) = exp(-2,5)", "  = 0,0821 = 8,21 %"], "Oubli sans révision."),
  etapes(["t1 = 3 × ln(1,25) = 0,669 j", "S1 = 2,5 × 3 = 7,5 j", "t2 = 0,669 + 7,5 × 0,223 = 2,34 j"], "Intervalles croissants."),
  etapes(["une décision bascule si la plage contient le seuil", "les autres hypothèses ne changent rien", "effort concentré là où il change une décision"], "Classer avant de vérifier."),
  () => ({ viewBox: "0 0 620 260", dessin: dessinPlagesQuiz(), legende: "Seule la plage de A contient son point de bascule." }),
  etapes(["w(1) = 9 + 0,5 = 9,5", "w(3) = 1 + 0,5 = 1,5", "rapport = 9,5 / 1,5 = 6,33"], "Pondération des lacunes."),
  etapes(["formule juste, méthode juste", "unité mal convertie", "erreur d'exécution : contrôle des unités"], "Nature d'une erreur."),
  etapes(["marge de 1,7 sur toute la plage", "aucune bascule possible", "vérification à loisir"], "Hypothèse sans enjeu."),
  etapes(["414,8 × u / 1,02 = 418", "u = 1,02 × 418 / 414,8", "  = 1,028 pu"], "Point de bascule de la tension."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>D'après la synthèse de Dunlosky et collègues, quelles techniques ont l'utilité la plus élevée pour retenir durablement ?</p>",
        options: [
          { texte: "Se tester sans notes", juste: true },
          { texte: "Espacer les révisions", juste: true },
          { texte: "Relire ses notes" },
          { texte: "Surligner le cours" },
        ],
        multiple: true,
        explication: "La pratique du test et la révision espacée sont classées d'utilité élevée ; la relecture et le surlignage, d'utilité faible.",
        resume: "Techniques efficaces",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Avec $R = e^{-t/S}$, réviser quand la rétention tombe à $80\\ \\%$ revient à réviser au bout de $0{,}22\\,S$.</p>",
        reponse: true,
        explication: "$e^{-t/S} = 0{,}8$ donne $t = S\\ln(1/0{,}8) = 0{,}223\\,S$.",
        resume: "Seuil de révision",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Une notion a une stabilité de $4$ jours. Sans révision, quelle rétention reste-t-il au bout de $10$ jours, en pour cent ?</p>",
        valeur: 100 * Math.exp(-2.5),
        unite: "%",
        tolerance: 0.01,
        explication: "$R = e^{-10/4} = e^{-2{,}5} = 0{,}0821$, soit $8{,}21\\ \\%$.",
        resume: "Oubli",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Avec $S_0 = 3$ jours, $k = 2{,}5$ et une révision au seuil de $80\\ \\%$, à quel jour tombe la deuxième révision ?</p>",
        valeur: 3 * Math.log(1.25) * (1 + 2.5),
        unite: "jours",
        tolerance: 0.01,
        explication: "$t_1 = 3\\ln 1{,}25 = 0{,}669$ ; $S_1 = 7{,}5$ ; $t_2 = 0{,}669 + 7{,}5 \\times 0{,}223 = 2{,}34$ jours.",
        resume: "Intervalles",
      },
      {
        type: "courte",
        enonce: repere(4) + "<p>Pourquoi classer les hypothèses d'un projet par effet et par incertitude plutôt que de chercher à toutes les vérifier ?</p>",
        motsCles: [["decision", "bascule", "seuil"], ["incertitude", "plage", "incertaine"], ["priorite", "effort", "temps", "cout", "d'abord"]],
        minimum: 2,
        explication: "Seules les hypothèses dont la plage plausible contient un point de bascule peuvent changer une décision ; les vérifier d'abord concentre l'effort, limité, là où il compte.",
        resume: "Classer les hypothèses",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur ce schéma, quelle hypothèse faut-il confirmer en premier ?</p>",
        consigne: "Cliquez sur la zone correspondante.",
        viewBox: "0 0 620 260",
        dessin: dessinPlagesQuiz(),
        zones: [
          { x: 140, y: 28, largeur: 460, hauteur: 46, etiquette: "hypothèse A", juste: true },
          { x: 140, y: 108, largeur: 460, hauteur: 46, etiquette: "hypothèse B" },
          { x: 140, y: 188, largeur: 460, hauteur: 46, etiquette: "hypothèse C" },
        ],
        explication: "La plage plausible de A contient son point de bascule : selon sa valeur réelle, la décision peut changer. Pour B et C, le point de bascule est hors de la plage.",
        resume: "Hypothèse critique",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Avec les poids $w = (4 - s)^2 + 0{,}5$, combien de fois plus d'heures reçoit un module noté $1$ qu'un module noté $3$ ?</p>",
        valeur: 9.5 / 1.5,
        unite: "fois",
        tolerance: 0.01,
        explication: "$w(1) = 9{,}5$ et $w(3) = 1{,}5$ : rapport $6{,}33$.",
        resume: "Pondération",
      },
      {
        type: "qcm",
        enonce: repere(7) + "<p>À l'examen, la formule et la méthode sont justes, mais une section en $\\mathrm{mm^2}$ a été prise pour des $\\mathrm{m^2}$. De quelle nature est l'erreur ?</p>",
        options: ["Une erreur d'exécution", "Une lacune de connaissance", "Une erreur de compréhension physique", "Une erreur de méthode"],
        bonnes: [0],
        explication: "Tout le raisonnement est juste ; seule la conversion a échoué : erreur d'exécution, qui se corrige par un contrôle systématique des unités et des ordres de grandeur.",
        resume: "Nature d'une erreur",
      },
      {
        type: "vraiFaux",
        enonce: repere(8) + "<p>Une décision dont la marge reste au-dessus de $1{,}7$ sur toute la plage plausible de son hypothèse doit être vérifiée en priorité.</p>",
        reponse: false,
        explication: "Aucune valeur plausible ne la fait basculer : l'hypothèse est sans enjeu pour cette décision et peut attendre.",
        resume: "Hypothèse sans enjeu",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Le tableau est à $414{,}8\\ \\mathrm{V}$ un midi d'été pour une limite de $418\\ \\mathrm{V}$, et sa tension est proportionnelle à celle des barres HTA, à $1{,}02\\ \\mathrm{pu}$. Quelle tension des barres, en pu, fait basculer la décision ?</p>",
        valeur: (1.02 * 418) / 414.8,
        unite: "pu",
        tolerance: 0.0005,
        explication: "$u = 1{,}02 \\times 418/414{,}8 = 1{,}028\\ \\mathrm{pu}$ : moins de $1\\ \\%$ de marge.",
        resume: "Bascule de la tension",
      },
    ],
    { titre: "Dix questions sur l'évaluation et la revue critique" }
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
      { categorie: "Mémoire", question: "Comment décroît la rétention d'une notion ?", reponse: "À peu près comme $R = e^{-t/S}$ : vite d'abord, puis plus lentement ; la stabilité $S$ s'allonge à chaque révision réussie." },
      { categorie: "Test", question: "Pourquoi se tester plutôt que relire ?", reponse: "Retrouver de mémoire renforce la trace ; relire ne donne qu'une impression de familiarité, l'illusion de compétence." },
      { categorie: "Espacement", question: "Quand réviser ?", reponse: "Quand la rétention estimée tombe vers un seuil, $80\\ \\%$ par exemple : les intervalles s'allongent à chaque révision réussie." },
      { categorie: "Erreurs", question: "Quelles sont les quatre natures d'erreur ?", reponse: "Connaissance, compréhension, méthode, exécution : chacune appelle un remède différent." },
      { categorie: "Marge", question: "Qu'est-ce que la marge d'une décision ?", reponse: "Le rapport du résultat à son seuil, orienté pour que la décision tienne tant qu'il dépasse $1$." },
      { categorie: "Bascule", question: "Quand une hypothèse est-elle critique ?", reponse: "Quand sa plage plausible contient le point de bascule d'une décision qui en dépend." },
      { categorie: "Priorité", question: "Dans quel ordre confirmer les hypothèses ?", reponse: "Par effet sur les décisions et par incertitude : d'abord celles qui peuvent faire basculer une décision et dont la valeur est mal connue." },
      { categorie: "Statut", question: "Quels statuts pour une valeur de projet ?", reponse: "Supposée, confirmée par un document, mesurée ; avec sa source et les décisions qui en dépendent, dans un registre." },
      { categorie: "Plan", question: "Comment répartir six mois de consolidation ?", reponse: "Environ $55\\ \\%$ sur les lacunes, pondérées, $25\\ \\%$ de révision espacée de tout le parcours, $20\\ \\%$ de pratique, avec un point d'étape mensuel." },
      { categorie: "Revue", question: "Que contient une revue critique de projet ?", reponse: "Les hypothèses classées, les limites des méthodes, les risques cotés avant et après mesures, les améliorations et les compétences à renforcer." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["SOC = 0,05 + 6,5 × 14,25 / (200,7 × 0,9503)", "    = 0,05 + 92,6 / 190,7 = 0,536", "    = 53,6 %"], "Plancher glissant à 18 h, nuit d'hiver."),
  etapes(["tester : retrouver de mémoire", "renforce la trace plus que relire", "effet net sur des tests différés"], "Effet de test."),
  etapes(["pouvoirs de coupure : marge de 1,35 à 1,42", "enveloppe pessimiste : moins de 7,5 kA", "aucune bascule possible"], "Hypothèse sans enjeu pour cette décision."),
  etapes(["f = 50 - 42 / (100 + 40) = 49,70 Hz", "P_G = (50 - 49,70) / 0,025", "    = 12 kW"], "Partage par statisme."),
  etapes(["|ΔU| / U = 2 sin(5° / 2)", "       = 2 × 0,0436 = 8,72 %"], "Tension de couplage."),
  etapes(["arrêt d'urgence : relais de sécurité câblé", "coupe le variateur par ses entrées STO", "l'automate standard n'est qu'informé"], "Sécurité câblée."),
  etapes(["s³ + 2 s² + 3 s + K", "stable si a2 a1 > a3 a0 : 2 × 3 > K", "K < 6"], "Critère de Routh au troisième ordre."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Niveau 1 de $6{,}5\\ \\mathrm{kW}$, $14{,}25\\ \\mathrm{h}$ de nuit utile après $18\\ \\mathrm{h}$, batterie de $200{,}7\\ \\mathrm{kWh}$ exploitée jusqu'à $5\\ \\%$, rendement de $0{,}9503$ : quel est le plancher d'état de charge à $18\\ \\mathrm{h}$, en pour cent ?</p>",
        valeur: 100 * (0.05 + (6.5 * 14.25) / (200.704 * 0.9503)),
        unite: "%",
        tolerance: 0.01,
        explication: "$0{,}05 + 6{,}5 \\times 14{,}25/(200{,}7 \\times 0{,}9503) = 0{,}05 + 0{,}486 = 53{,}6\\ \\%$.",
        resume: "Plancher",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. À temps égal, se tester sans notes renforce davantage la mémoire à long terme que relire ses notes.</p>",
        reponse: true,
        explication: "C'est l'effet de test, observé de façon répétée sur des tests différés : retrouver de mémoire renforce la trace. Juste après l'étude, relire peut faire aussi bien.",
        resume: "Effet de test",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Quelle hypothèse du projet ne fait basculer aucune décision dans sa plage plausible ?</p>",
        options: [
          "La puissance de court-circuit du réseau, pour les pouvoirs de coupure du tableau",
          "La limite de courant du convertisseur, pour la protection de la pompe 1 en îlot",
          "La consommation du niveau 1, pour le plancher de nuit",
          "La tension des barres HTA, pour la prise de T2",
        ],
        bonnes: [0],
        explication: "La marge des pouvoirs de coupure reste entre $1{,}35$ et $1{,}42$, même dans l'enveloppe la plus pessimiste, car T2 limite la part du réseau ; les trois autres plages contiennent un point de bascule.",
        resume: "Hypothèse sans enjeu",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent, <a href=\"#/cours/micro-reseaux-integration-et-projet-final\">Micro-réseaux, intégration et projet final</a>. Batterie à $0{,}01\\ \\mathrm{Hz/kW}$, groupe à $0{,}025\\ \\mathrm{Hz/kW}$, consignes à vide de $50\\ \\mathrm{Hz}$, charge de $42\\ \\mathrm{kW}$ : combien de kilowatts fournit le groupe ?</p>",
        valeur: 12,
        unite: "kW",
        tolerance: 0.01,
        explication: "$f = 50 - 42/(100 + 40) = 49{,}70\\ \\mathrm{Hz}$ ; $P_G = 0{,}30/0{,}025 = 12\\ \\mathrm{kW}$, la batterie fournissant $30\\ \\mathrm{kW}$.",
        resume: "Statisme",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent, <a href=\"#/cours/micro-reseaux-integration-et-projet-final\">Micro-réseaux, intégration et projet final</a>. Deux tensions égales sont couplées avec $5^\\circ$ d'écart de phase. Tension différentielle, en pour cent de la tension ?</p>",
        valeur: 200 * Math.sin((2.5 * Math.PI) / 180),
        unite: "%",
        tolerance: 0.01,
        explication: "$2\\sin 2{,}5^\\circ = 0{,}0872$, soit $8{,}72\\ \\%$.",
        resume: "Couplage",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Cours <a href=\"#/cours/automates-programmables-industriels\">Automates programmables industriels</a>. Pourquoi l'arrêt d'urgence de la pompe ne passe-t-il pas par le programme de l'automate ?</p>",
        options: [
          "Un automate standard n'est pas un équipement de sécurité : l'arrêt d'urgence passe par un relais de sécurité câblé qui agit directement sur le variateur",
          "Pour économiser des entrées de l'automate",
          "Parce que le temps de cycle de l'automate serait trop long pour afficher l'alarme",
          "Parce que le variateur ne sait pas lire une entrée de l'automate",
        ],
        bonnes: [0],
        explication: "La fonction de sécurité doit rester disponible même si le programme ou l'automate défaille : relais de sécurité à deux canaux sur les entrées STO du variateur, l'automate n'étant qu'informé.",
        resume: "Sécurité câblée",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours <a href=\"#/cours/criteres-de-stabilite\">Critères de stabilité</a>. Une boucle fermée a pour polynôme caractéristique $s^3 + 2s^2 + 3s + K$. Quelle est la valeur limite de $K$ au-delà de laquelle elle devient instable ?</p>",
        valeur: 6,
        unite: "",
        tolerance: 0.001,
        explication: "Au troisième ordre, stabilité si tous les coefficients sont positifs et $a_2 a_1 &gt; a_3 a_0$ : $2 \\times 3 &gt; K$, donc $K &lt; 6$.",
        resume: "Routh",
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
    titre: "Où en suis-je à la fin du parcours ?",
  });
  if (auto) ressources.push(auto);
}
