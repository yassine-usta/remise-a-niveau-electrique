/* ==========================================================================
   cours/automates-programmables-industriels/cours.js
   Automates programmables industriels : chronogramme du cycle de scrutation
   et du temps de réaction, ordre d'exécution et double bobine, chronogrammes
   des temporisations TON, TOF et TP, démarrage sécurisé de la pompe 1 exécuté
   en ligne, exercices, quiz, cartes, révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Données numériques du cours
   -------------------------------------------------------------------------- */

/** Mise à l'échelle du niveau de bâche : 4-20 mA sur 250 ohms, 0-10 V sur 65 536 points. */
const NIVEAU = {
  code: (h) => 6553.6 * 0.25 * (4 + (16 * h) / 4.08),
};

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

/* --------------------------------------------------------------------------
   Éléments Ladder : contacts, bobines, boîtes, avec état passant ou bloquant
   -------------------------------------------------------------------------- */

function ladContact(x, y, genre, adr, nom, role) {
  let d = "M" + x + " " + y + "H" + (x + 13) + "M" + (x + 27) + " " + y + "H" + (x + 40);
  d += "M" + (x + 13) + " " + (y - 11) + "V" + (y + 11) + "M" + (x + 27) + " " + (y - 11) + "V" + (y + 11);
  if (genre === "NF") d += "M" + (x + 9) + " " + (y + 12) + "L" + (x + 31) + " " + (y - 12);
  let s = TRAITS + ' stroke-width="2"' + (role ? ' data-role="' + role + '"' : "") + '><path d="' + d + '"/></g>';
  s += ECRITS.replace('font-size="12"', 'font-size="11"');
  if (genre === "P") s += texteC(x + 20, y + 4, "P");
  s += texteC(x + 20, y - 30, adr) + texteC(x + 20, y - 17, nom) + "</g>";
  return s;
}

function ladBobine(x, y, genre, adr, nom, role) {
  let d = "M" + x + " " + y + "H" + (x + 10) + "M" + (x + 30) + " " + y + "H" + (x + 40);
  d += "M" + (x + 15) + " " + (y - 11) + "A13 13 0 0 0 " + (x + 15) + " " + (y + 11);
  d += "M" + (x + 25) + " " + (y - 11) + "A13 13 0 0 1 " + (x + 25) + " " + (y + 11);
  let s = '<g' + (role ? ' data-role="' + role + '"' : "") + '>';
  s += '<ellipse cx="' + (x + 20) + '" cy="' + y + '" rx="9" ry="10" fill="currentColor" fill-opacity="0" stroke="none" data-fond="1"/>';
  s += TRAITS + ' stroke-width="2"><path d="' + d + '"/></g></g>';
  s += ECRITS.replace('font-size="12"', 'font-size="11"');
  if (genre) s += texteC(x + 20, y + 4, genre);
  s += texteC(x + 20, y - 30, adr) + texteC(x + 20, y - 17, nom) + "</g>";
  return s;
}

function ladFil(points) {
  return '<path d="' + chemin(points) + '"/>';
}

/** Trait épais si passant, fin et pointillé sinon. */
function etatContact(groupe, passant) {
  if (!groupe) return;
  groupe.setAttribute("stroke-width", passant ? "3.4" : "1.3");
  if (passant) groupe.removeAttribute("stroke-dasharray");
  else groupe.setAttribute("stroke-dasharray", "4 3");
}

function etatBobine(groupe, active) {
  if (!groupe) return;
  const fond = groupe.querySelector("[data-fond]");
  if (fond) fond.setAttribute("fill-opacity", active ? "0.35" : "0");
  const trait = groupe.querySelector("g");
  if (trait) trait.setAttribute("stroke-width", active ? "3.2" : "2");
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
    bouton.textContent = def.libelle;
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
    if (def.bascule) bouton.textContent = def.libelle + (def.actif ? " : oui" : " : non");
    bouton.addEventListener("click", surClic);
    nettoyeurs.push(() => bouton.removeEventListener("click", surClic));
    conteneur.appendChild(bouton);
    boutons.push(bouton);
  }
  return boutons;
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
  construireScrutation(racine, api);
  construireOrdre(racine, api);
  construireTempo(racine, api);
  construireDemarrage(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-methodes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #i-es-tableau, #j-tableau"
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
    ["#d-cycle-figure svg", 2.0],
    ["#e-architecture-figure svg", 2.0],
    ["#e-cablage-figure svg", 2.2],
    ["#e-ladder-figure svg", 1.8],
    ["#f-schema-principal svg", 2.8],
    ["#h-echelle-figure svg", 1.8],
    ["#i-securite-figure svg", 2.4],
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
      id: "api-c1-boole",
      titre: "Simplification booléenne",
      niveau: "fondamental",
      enonce: "<p>Que vaut $S = A\\cdot B + A\\cdot\\overline{B}$ ?</p>",
      options: [
        { texte: "$S = A$", juste: true },
        { texte: "$S = B$" },
        { texte: "$S = A \\cdot B$" },
        { texte: "$S = 1$" },
      ],
      etapes: [
        { texte: "Mise en facteur : $S = A\\cdot(B + \\overline{B})$." },
        { texte: "$B + \\overline{B} = 1$, donc $S = A$.", note: "En Ladder : deux branches parallèles qui ne diffèrent que par un contact et son complément se réduisent au contact commun." },
      ],
      visuelCorrection: correctionEtapes(["S = A·B + A·/B", "  = A·(B + /B)", "  = A·1 = A"], "Mise en facteur et complémentarité."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "api-c2-courant",
      titre: "Courant d'une entrée 24 V",
      niveau: "fondamental",
      enonce:
        "<p>Un détecteur PNP passant applique $24\\ \\mathrm{V}$ sur une entrée d'automate assimilée à une résistance de $3{,}3\\ \\mathrm{k\\Omega}$ vers le $0\\ \\mathrm{V}$. Courant d'entrée, en milliampères ?</p>",
      valeur: 24 / 3.3,
      unite: "mA",
      tolerance: 0.02,
      chiffres: 2,
      libelleChamp: "Courant $I_e$",
      etapes: [
        { texte: "Loi d'Ohm : $I_e = U/R_e = 24/3300 = 7{,}27 \\times 10^{-3}\\ \\mathrm{A}$." },
        { texte: "Soit $7{,}27\\ \\mathrm{mA}$ : un détecteur dont la sortie supporte $200\\ \\mathrm{mA}$ en alimente largement une entrée.", note: "Le courant sort du détecteur et entre dans l'automate : entrée dite à logique positive." },
      ],
      visuelCorrection: correctionEtapes(["Ie = U / Re", "   = 24 V / 3 300 Ω", "   = 7,27 mA, du détecteur vers l'entrée"], "Courant d'une entrée tout ou rien."),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "api-c3-nf",
      titre: "Pourquoi un bouton d'arrêt à ouverture ?",
      niveau: "fondamental",
      enonce: "<p>Pourquoi câble-t-on un bouton d'arrêt avec un contact à ouverture, fermé au repos ?</p>",
      options: [
        { texte: "Pour qu'un fil coupé ou un bornier desserré provoque l'arrêt, au lieu d'empêcher l'arrêt", juste: true },
        { texte: "Parce qu'un contact à ouverture consomme moins de courant" },
        { texte: "Parce que l'automate ne sait lire que des contacts fermés" },
        { texte: "Pour que le moteur redémarre seul après une coupure" },
      ],
      etapes: [
        { texte: "Avec un contact à ouverture, l'entrée vaut $1$ au repos et $0$ en cas d'appui." },
        { texte: "La défaillance la plus probable du câblage, la coupure, donne aussi $0$ : elle produit l'arrêt. C'est la sécurité positive.", note: "Avec un contact à fermeture, un fil coupé rendrait l'arrêt impossible sans que personne ne s'en aperçoive." },
      ],
      visuelCorrection: correctionEtapes(["repos : contact fermé, entrée = 1, marche possible", "appui : contact ouvert, entrée = 0, arrêt", "fil coupé : entrée = 0, arrêt aussi"], "Sécurité positive d'un bouton d'arrêt."),
    })
  );
}

/* --------------------------------------------------------------------------
   D. Chronogramme du cycle de scrutation (poignée, curseurs, lecteur)
   -------------------------------------------------------------------------- */

const SC = { x0: 150, px: 90, cycles: 8 };

function construireScrutation(racine, api) {
  const conteneur = racine.querySelector("#d-scrutation-vivant");
  if (!conteneur) return;
  const X = (t, Tc) => SC.x0 + (t / Tc) * SC.px;
  const lignes = { phases: 52, entree: 132, filtre: 202, image: 272, sortie: 342 };
  const haut = 26;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 410",
    role: "img",
    "aria-label": "Chronogramme de cinq à huit cycles : phases, entrée physique, entrée filtrée, mémoire image et sortie",
  });
  const noms = [
    ["phases du cycle", lignes.phases],
    ["entrée physique", lignes.entree],
    ["après filtre", lignes.filtre],
    ["mémoire image", lignes.image],
    ["sortie physique", lignes.sortie],
  ];
  svg.innerHTML =
    "<defs>" + marqueur("d-sc-m") + "</defs>" +
    '<g data-role="grille" fill="none" stroke="currentColor" stroke-width="1" opacity="0.35"></g>' +
    '<g data-role="bandes" fill="currentColor" stroke="none" opacity="0.16"></g>' +
    '<g data-role="traces" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></g>' +
    '<path data-role="curseur" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3"/>' +
    '<g data-role="mesure" fill="none" stroke="currentColor" stroke-width="1.8"></g>' +
    ECRITS +
    noms.map(([n, y]) => texte(12, y - 6, n, ' font-size="11"')).join("") +
    texte(12, 400, "trait vertical fin : lecture des entrées ; bande grisée : programme ; double flèche : temps de réaction tr", ' font-size="11"') +
    '<g data-role="etiquettes"></g>' +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { Tc: 12, tf: 3, tS: 0.5, forme: 0, w: 8, u: 0.4, progres: 1 };

  const valeurs = api.sim.valeurs("#d-scrutation-valeurs", [
    { id: "tau", libelle: "Événement après la lecture", unite: "ms", decimales: 1 },
    { id: "tr", libelle: "Temps de réaction tr", format: (v) => v },
    { id: "bornes", libelle: "Encadrement tf + Tc + tS, tf + 2Tc + tS", format: (v) => v },
    { id: "wmin", libelle: "Impulsion vue avec certitude si w au moins", unite: "ms", decimales: 1 },
    { id: "fmax", libelle: "Fréquence maximale de comptage", unite: "Hz", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function niveau(y, v) {
    return v ? y - haut : y;
  }

  /** Tracé d'un signal logique donné par ses fronts, jusqu'à tFin. */
  function signal(fronts, y, Tc, tFin) {
    const pts = [[X(0, Tc), niveau(y, 0)]];
    let v = 0;
    for (const [t, nv] of fronts) {
      if (t > tFin) break;
      pts.push([X(t, Tc), niveau(y, v)]);
      pts.push([X(t, Tc), niveau(y, nv)]);
      v = nv;
    }
    pts.push([X(tFin, Tc), niveau(y, v)]);
    return '<path d="' + chemin(pts) + '"/>';
  }

  function calculer() {
    const { Tc, tf, tS } = etat;
    const tau = etat.u * Tc;
    const t0 = Tc + tau;
    const impulsion = etat.forme === 1;
    const w = etat.w;
    const entree = impulsion ? [[t0, 1], [t0 + w, 0]] : [[t0, 1]];
    const passe = !impulsion || w >= tf;
    const filtre = passe ? entree.map(([t, v]) => [t + tf, v]) : [];
    const valeurFiltre = (t) => {
      let v = 0;
      for (const [tt, vv] of filtre) if (tt <= t + 1e-9) v = vv;
      return v;
    };
    const image = [];
    const sortie = [];
    let vi = 0;
    for (let k = 0; k <= SC.cycles; k += 1) {
      const lu = valeurFiltre(k * Tc);
      if (lu !== vi) {
        image.push([k * Tc, lu]);
        sortie.push([(k + 1) * Tc + tS, lu]);
        vi = lu;
      }
    }
    const montee = sortie.find(([, v]) => v === 1);
    const tr = montee ? montee[0] - t0 : null;
    return { tau, t0, entree, filtre, image, sortie, tr };
  }

  function rendre() {
    const { Tc, tf, tS } = etat;
    const r = calculer();
    const tMax = SC.cycles * Tc;
    const tFin = Math.max(0.0001, etat.progres * tMax);
    let grille = "";
    let bandes = "";
    for (let k = 0; k < SC.cycles; k += 1) {
      const xa = X(k * Tc, Tc);
      grille += '<path d="M' + f1(xa) + " " + (lignes.phases - haut) + "V" + lignes.sortie + '"/>';
      bandes += '<rect x="' + f1(xa + 0.12 * SC.px) + '" y="' + (lignes.phases - haut) + '" width="' + f1(0.7 * SC.px) + '" height="' + haut + '"/>';
    }
    grille += '<path d="M' + f1(X(tMax, Tc)) + " " + (lignes.phases - haut) + "V" + lignes.sortie + '"/>';
    for (const y of [lignes.entree, lignes.filtre, lignes.image, lignes.sortie]) grille += '<path d="M' + SC.x0 + " " + y + "H" + f1(X(tMax, Tc)) + '"/>';
    role("grille").innerHTML = grille;
    role("bandes").innerHTML = bandes;
    role("traces").innerHTML =
      signal(r.entree, lignes.entree, Tc, tFin) +
      signal(r.filtre, lignes.filtre, Tc, tFin) +
      signal(r.image, lignes.image, Tc, tFin) +
      signal(r.sortie, lignes.sortie, Tc, tFin);
    role("curseur").setAttribute("d", "M" + f1(X(tFin, Tc)) + " 20V" + (lignes.sortie + 10));
    let mesure = "";
    if (r.tr !== null && r.t0 + r.tr <= tFin + 1e-9) {
      const xa = X(r.t0, Tc);
      const xb = X(r.t0 + r.tr, Tc);
      mesure =
        '<path d="M' + f1(xa) + " " + (lignes.entree + 4) + "V378M" + f1(xb) + " " + (lignes.sortie + 4) + 'V378" stroke-dasharray="3 3" stroke-width="1"/>' +
        '<path d="M' + f1(xa + 2) + " 372H" + f1(xb - 2) + '" marker-start="url(#d-sc-m)" marker-end="url(#d-sc-m)"/>';
    }
    role("mesure").innerHTML = mesure;
    let etq = "";
    etq += texteC(X(0.06 * Tc, Tc) + 4, lignes.phases - 6, "L", ' font-size="10"');
    etq += texteC(X(0.47 * Tc, Tc), lignes.phases - 6, "programme", ' font-size="10"');
    etq += texteC(X(0.91 * Tc, Tc), lignes.phases - 6, "É", ' font-size="10"');
    for (let k = 0; k <= SC.cycles; k += 2) etq += texteC(X(k * Tc, Tc), lignes.sortie + 18, String(Math.round(k * Tc)), ' font-size="10"');
    etq += texte(X(tMax, Tc) - 40, lignes.sortie + 30, "t (ms)", ' font-size="10"');
    if (r.tr !== null && r.t0 + r.tr <= tFin + 1e-9) etq += texteC((X(r.t0, Tc) + X(r.t0 + r.tr, Tc)) / 2, 366, "tr = " + dec(api, r.tr, 1) + " ms", ' font-size="11"');
    role("etiquettes").innerHTML = etq;
    const wmin = Math.max(tf, Tc);
    if (valeurs) {
      valeurs.maj({
        tau: r.tau,
        tr: r.tr === null ? "impulsion non vue : aucune réaction" : dec(api, r.tr, 1) + " ms",
        bornes: dec(api, tf + Tc + tS, 1) + " ms à " + dec(api, tf + 2 * Tc + tS, 1) + " ms",
        wmin,
        fmax: 1000 / (2 * wmin),
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#d-scrutation-curseurs",
    [
      { id: "Tc", libelle: "Temps de cycle $T_c$", min: 5, max: 40, pas: 1, valeur: 12, unite: "ms" },
      { id: "tf", libelle: "Filtre d'entrée $t_f$", min: 0, max: 10, pas: 0.5, valeur: 3, unite: "ms", chiffres: 1 },
      { id: "tS", libelle: "Retard de sortie $t_S$", min: 0, max: 12, pas: 0.5, valeur: 0.5, unite: "ms", chiffres: 1 },
      { id: "forme", libelle: "Forme du signal", min: 0, max: 1, pas: 1, valeur: 0, format: (v) => (Math.round(v) ? "impulsion" : "échelon") },
      { id: "w", libelle: "Durée de l'impulsion $w$", min: 1, max: 40, pas: 0.5, valeur: 8, unite: "ms", chiffres: 1 },
    ],
    (lues) => {
      etat.Tc = lues.Tc;
      etat.tf = lues.tf;
      etat.tS = lues.tS;
      etat.forme = Math.round(lues.forme);
      etat.w = lues.w;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: SC.x0 + SC.px, y: lignes.entree },
    a: { x: SC.x0 + 1.995 * SC.px, y: lignes.entree },
    min: 0,
    max: 0.995,
    pas: 0.005,
    valeur: etat.u,
    libelle: "Instant de l'événement dans le cycle",
    format: (v) => dec(api, v * etat.Tc, 1) + " ms après la lecture",
    rappel: (mesure) => {
      etat.u = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);

  const lecteur = api.sim.lecteur("#d-scrutation-lecteur", {
    de: 0,
    a: 1,
    duree: 8,
    boucle: false,
    auto: false,
    libelle: "Déroulement du chronogramme, au ralenti",
    rappel: (valeur) => {
      etat.progres = valeur;
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(1);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Ordre d'exécution et double bobine (boutons et lecteur)
   -------------------------------------------------------------------------- */

const PAS_ORDRE = [
  "pas 0 : lecture des entrées dans l'image",
  "pas 1 : réseau 1, %Q0.0 := %I0.0",
  "pas 2 : réseau 2, %M0.1 := %Q0.0",
  "pas 3 : réseau 3, %Q0.0 := %I0.1",
  "pas 4 : écriture de l'image vers la borne",
];

function construireOrdre(racine, api) {
  const conteneur = racine.querySelector("#e-ordre-vivant");
  if (!conteneur) return;
  const ys = [80, 165, 250];
  const svg = svgEl("svg", {
    viewBox: "0 0 900 310",
    role: "img",
    "aria-label": "Trois réseaux Ladder exécutés pas à pas, et mémoire image correspondante",
  });
  let fils = TRAITS + ' stroke-width="1.6"><path d="M40 30V290M560 30V290"/>';
  for (const y of ys) fils += ladFil([[40, y], [120, y]]) + ladFil([[160, y], [420, y]]) + ladFil([[460, y], [560, y]]);
  fils += "</g>";
  let html = fils;
  html += ladContact(120, ys[0], "NO", "%I0.0", "entrée A", "c1");
  html += ladBobine(420, ys[0], "", "%Q0.0", "sortie", "b1");
  html += ladContact(120, ys[1], "NO", "%Q0.0", "image S", "c2");
  html += ladBobine(420, ys[1], "", "%M0.1", "copie", "b2");
  html += ladContact(120, ys[2], "NO", "%I0.1", "entrée B", "c3");
  html += ladBobine(420, ys[2], "", "%Q0.0", "sortie", "b3");
  html += TRAITS + ' stroke-width="3" data-role="cadre"><rect x="30" y="0" width="540" height="0" rx="8" opacity="0"/></g>';
  html += TRAITS + ' stroke-width="1.6"><rect x="600" y="40" width="270" height="230" rx="8"/><path d="M600 80H870M600 230H870"/></g>';
  html +=
    ECRITS +
    texte(48, ys[0] - 40, "réseau 1", ' font-size="11" font-weight="600"') +
    texte(48, ys[1] - 40, "réseau 2", ' font-size="11" font-weight="600"') +
    texte(48, ys[2] - 40, "réseau 3", ' font-size="11" font-weight="600"') +
    texte(612, 66, "mémoire image", ' font-weight="600"') +
    '<g data-role="table"></g>' +
    texte(612, 256, "borne physique %Q0.0 :", ' font-size="11"') +
    texte(810, 256, "", ' data-role="borne" font-weight="600"') +
    texte(600, 296, "", ' data-role="pas" font-size="11"') +
    "</g>";
  svg.innerHTML = html;
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { i0: 1, i1: 0, pas: 4 };

  const valeurs = api.sim.valeurs("#e-ordre-valeurs", [
    { id: "pas", libelle: "Pas en cours", format: (v) => v },
    { id: "q", libelle: "Image de %Q0.0", format: (v) => v },
    { id: "m", libelle: "%M0.1", format: (v) => v },
    { id: "borne", libelle: "Borne %Q0.0", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const { i0, i1, pas } = etat;
    /* État stable du cycle précédent avec les mêmes entrées. */
    let q = i1;
    let m = i0;
    let borne = i1;
    if (pas >= 1) q = i0;
    if (pas >= 2) m = q;
    if (pas >= 3) q = i1;
    if (pas >= 4) borne = q;
    etatContact(role("c1"), i0 === 1);
    etatContact(role("c2"), pas >= 2 ? i0 === 1 : i1 === 1);
    etatContact(role("c3"), i1 === 1);
    etatBobine(role("b1"), pas >= 1 && pas < 3 ? i0 === 1 : q === 1);
    etatBobine(role("b2"), m === 1);
    etatBobine(role("b3"), q === 1);
    const cadre = role("cadre").querySelector("rect");
    if (pas >= 1 && pas <= 3) {
      const y = ys[pas - 1];
      cadre.setAttribute("y", String(y - 52));
      cadre.setAttribute("height", "78");
      cadre.setAttribute("opacity", "1");
    } else {
      cadre.setAttribute("opacity", "0");
    }
    const lignesTable = [
      ["%I0.0 (image E)", i0],
      ["%I0.1 (image E)", i1],
      ["%Q0.0 (image S)", q],
      ["%M0.1", m],
    ];
    role("table").innerHTML = lignesTable
      .map(([n, v], k) => texte(612, 106 + k * 30, n, ' font-size="11"') + texte(830, 106 + k * 30, String(v), ' font-weight="600"'))
      .join("");
    role("borne").textContent = String(borne);
    role("pas").textContent = PAS_ORDRE[pas];
    if (valeurs) valeurs.maj({ pas: PAS_ORDRE[pas], q: String(q), m: String(m), borne: String(borne) });
  }

  let lecteur = null;
  rangeeBoutons(racine.querySelector("#e-ordre-boutons"), [
    {
      libelle: "Entrée A, %I0.0",
      bascule: true,
      actif: true,
      action: (actif) => {
        etat.i0 = actif ? 1 : 0;
        if (lecteur) lecteur.definir(0);
        else rendre();
      },
    },
    {
      libelle: "Entrée B, %I0.1",
      bascule: true,
      actif: false,
      action: (actif) => {
        etat.i1 = actif ? 1 : 0;
        if (lecteur) lecteur.definir(0);
        else rendre();
      },
    },
  ]);

  lecteur = api.sim.lecteur("#e-ordre-lecteur", {
    de: 0,
    a: 4.999,
    duree: 7,
    boucle: true,
    auto: false,
    libelle: "Exécution pas à pas du cycle",
    rappel: (valeur) => {
      etat.pas = Math.max(0, Math.min(4, Math.floor(valeur)));
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(4.5);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Chronogrammes TON, TOF, TP (curseurs et lecteur)
   -------------------------------------------------------------------------- */

const NOMS_TEMPO = ["TON, retard à la montée", "TOF, retard à la retombée", "TP, impulsion"];

/** Simule une temporisation normalisée ; renvoie les points de IN, Q et ET. */
function simulerTempo(type, PT, d1, pause, tMax = 10, dt = 0.005) {
  const debut2 = 1 + d1 + pause;
  const entree = (t) => (t >= 1 && t < 1 + d1) || (t >= debut2 && t < debut2 + 3);
  const pts = [];
  let et = 0;
  let q = false;
  let enCours = false;
  let precedent = false;
  for (let i = 0; i <= Math.round(tMax / dt); i += 1) {
    const t = i * dt;
    const IN = entree(t);
    if (type === 0) {
      if (IN) {
        et = Math.min(PT, et + (precedent ? dt : 0));
        q = et >= PT - 1e-9;
      } else {
        et = 0;
        q = false;
      }
    } else if (type === 1) {
      if (IN) {
        et = 0;
        q = true;
      } else if (q) {
        et = Math.min(PT, et + dt);
        if (et >= PT - 1e-9) q = false;
      }
    } else {
      if (IN && !precedent && !enCours) {
        enCours = true;
        et = 0;
      } else if (enCours) {
        et = Math.min(PT, et + dt);
        if (et >= PT - 1e-9) enCours = false;
      } else if (!IN) {
        et = 0;
      }
      q = enCours;
    }
    pts.push({ t, IN, q, et });
    precedent = IN;
  }
  return pts;
}

function construireTempo(racine, api) {
  const conteneur = racine.querySelector("#e-tempo-vivant");
  if (!conteneur) return;
  const x0 = 110;
  const x1 = 870;
  const tMax = 10;
  const X = (t) => x0 + (t / tMax) * (x1 - x0);
  const lig = { in: 80, q: 170, et: 320 };
  const h = 34;
  const etHaut = 100;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 370",
    role: "img",
    "aria-label": "Chronogrammes d'une temporisation : entrée IN, sortie Q et temps écoulé ET",
  });
  let grille = TRAITS + ' stroke-width="1" opacity="0.35">';
  for (const y of [lig.in, lig.q, lig.et]) grille += '<path d="M' + x0 + " " + y + "H" + x1 + '"/>';
  for (let t = 0; t <= tMax; t += 1) grille += '<path d="M' + f1(X(t)) + " " + (lig.et + 4) + "V" + (lig.et - 4) + '"/>';
  grille += '<path d="M' + x0 + " " + (lig.et - etHaut - 10) + "V" + lig.et + '"/></g>';
  let etq = ECRITS;
  etq += texte(12, lig.in - 8, "IN") + texte(12, lig.q - 8, "Q") + texte(12, lig.et - 50, "ET");
  etq += texte(12, lig.et - 34, "(s)", ' font-size="10"');
  for (let t = 0; t <= tMax; t += 2) etq += texteC(X(t), lig.et + 18, String(t), ' font-size="10"');
  etq += texte(x1 - 40, lig.et + 34, "t (s)", ' font-size="10"');
  etq += '<text data-role="pt-etq" font-size="10"></text>';
  etq += "</g>";
  svg.innerHTML =
    grille +
    '<path data-role="pt" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="6 4"/>' +
    '<g data-role="traces" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></g>' +
    '<path data-role="curseur" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3"/>' +
    etq;
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { type: 0, PT: 2, d1: 1.2, pause: 1, t: tMax };

  const valeurs = api.sim.valeurs("#e-tempo-valeurs", [
    { id: "t", libelle: "Instant", unite: "s", decimales: 2 },
    { id: "in", libelle: "Entrée IN", format: (v) => v },
    { id: "q", libelle: "Sortie Q", format: (v) => v },
    { id: "et", libelle: "Temps écoulé ET", unite: "s", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const YET = (et) => lig.et - (et / 5) * etHaut;

  function rendre() {
    const pts = simulerTempo(etat.type, etat.PT, etat.d1, etat.pause, tMax);
    const visibles = pts.filter((p) => p.t <= etat.t + 1e-9);
    const pIn = [];
    const pQ = [];
    const pEt = [];
    let prevIn = null;
    let prevQ = null;
    for (const p of visibles) {
      const yIn = p.IN ? lig.in - h : lig.in;
      const yQ = p.q ? lig.q - h : lig.q;
      if (prevIn !== null && yIn !== prevIn) pIn.push([X(p.t), prevIn]);
      if (prevQ !== null && yQ !== prevQ) pQ.push([X(p.t), prevQ]);
      pIn.push([X(p.t), yIn]);
      pQ.push([X(p.t), yQ]);
      pEt.push([X(p.t), YET(p.et)]);
      prevIn = yIn;
      prevQ = yQ;
    }
    const simplifier = (liste) => liste.filter((p, i) => i === 0 || i === liste.length - 1 || !(liste[i - 1][1] === p[1] && liste[i + 1] && liste[i + 1][1] === p[1]));
    role("traces").innerHTML =
      (pIn.length > 1 ? '<path d="' + chemin(simplifier(pIn)) + '"/>' : "") +
      (pQ.length > 1 ? '<path d="' + chemin(simplifier(pQ)) + '"/>' : "") +
      (pEt.length > 1 ? '<path d="' + chemin(pEt) + '" stroke-width="2"/>' : "");
    role("pt").setAttribute("d", "M" + x0 + " " + f1(YET(etat.PT)) + "H" + x1);
    const etiquette = role("pt-etq");
    etiquette.setAttribute("x", String(x1 - 70));
    etiquette.setAttribute("y", f1(YET(etat.PT) - 5));
    etiquette.textContent = "PT = " + dec(api, etat.PT, 1) + " s";
    role("curseur").setAttribute("d", "M" + f1(X(etat.t)) + " 30V" + (lig.et + 6));
    const dernier = visibles[visibles.length - 1] || pts[0];
    if (valeurs) {
      valeurs.maj({ t: dernier.t, in: dernier.IN ? "1" : "0", q: dernier.q ? "1" : "0", et: dernier.et });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-tempo-curseurs",
    [
      { id: "type", libelle: "Bloc", min: 0, max: 2, pas: 1, valeur: 0, format: (v) => NOMS_TEMPO[Math.round(v)] },
      { id: "PT", libelle: "Consigne $PT$", min: 0.5, max: 5, pas: 0.1, valeur: 2, unite: "s", chiffres: 1 },
      { id: "d1", libelle: "Durée de la première impulsion", min: 0.2, max: 4, pas: 0.1, valeur: 1.2, unite: "s", chiffres: 1 },
      { id: "pause", libelle: "Pause entre les impulsions", min: 0.2, max: 3, pas: 0.1, valeur: 1, unite: "s", chiffres: 1 },
    ],
    (lues) => {
      etat.type = Math.round(lues.type);
      etat.PT = lues.PT;
      etat.d1 = lues.d1;
      etat.pause = lues.pause;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#e-tempo-lecteur", {
    de: 0,
    a: tMax,
    duree: 10,
    boucle: false,
    auto: false,
    libelle: "Déroulement du temps de la temporisation",
    rappel: (valeur) => {
      etat.t = valeur;
      rendre();
    },
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(tMax);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   I. Démarrage sécurisé de la pompe 1 (boutons, curseur, lecteur)
   -------------------------------------------------------------------------- */

const PAS_PLC = 0.02;

function etatInitialPompe() {
  return {
    t: 0,
    entrees: { q2: true, pret: true, flotteur: true, k10: true, nivok: true, arret: true, marche: false, acquit: false },
    panne: false,
    mem: { perm: false, dem: false, defaut: false, blocage: false, enMarche: false },
    precedent: { marche: false, acquit: false },
    t1: 0,
    t2: 0,
    t2Actif: false,
    variateur: 0,
  };
}

/** Un cycle d'automate de la pompe 1, programme de la section F (réseaux 2 à 7). */
function scanPompe(s, dt, PT1) {
  const e = s.entrees;
  const m = s.mem;
  /* Modèle du variateur : relais "en marche" 0,3 s après l'ordre, STO et autorisation câblés. */
  const ordre = m.dem;
  const couplePossible = e.k10 && e.flotteur && e.pret && !s.panne;
  if (ordre && couplePossible) s.variateur = Math.min(0.3, s.variateur + dt);
  else if (!couplePossible) s.variateur = 0;
  else s.variateur = Math.max(0, s.variateur - dt);
  const enMarche = ordre && couplePossible ? s.variateur >= 0.3 - 1e-9 : s.variateur > 1e-9 && couplePossible;
  /* Réseau 2 */
  m.perm = e.q2 && e.pret && e.flotteur && e.k10 && e.nivok && !m.defaut && !m.blocage;
  /* Réseau 3 */
  const frontMarche = e.marche && !s.precedent.marche;
  m.dem = (frontMarche || m.dem) && e.arret && m.perm;
  /* Réseau 5 : discordance, sur le retour lu en début de cycle */
  const discord = (m.dem && !m.enMarche) || (!m.dem && m.enMarche);
  if (discord) s.t1 = Math.min(PT1, s.t1 + dt);
  else s.t1 = 0;
  const t1q = discord && s.t1 >= PT1 - 1e-9;
  if (t1q) m.defaut = true;
  /* Réseau 6 */
  const frontAcquit = e.acquit && !s.precedent.acquit;
  if (frontAcquit && !t1q) m.defaut = false;
  /* Réseau 7 : TOF de 60 s sur la demande */
  if (m.dem) {
    s.t2 = 0;
    s.t2Actif = true;
  } else if (s.t2Actif) {
    s.t2 = Math.min(60, s.t2 + dt);
    if (s.t2 >= 60 - 1e-9) s.t2Actif = false;
  }
  m.blocage = s.t2Actif && !m.dem;
  m.enMarche = enMarche;
  s.precedent.marche = e.marche;
  s.precedent.acquit = e.acquit;
  s.t1q = t1q;
  s.t += dt;
}

function construireDemarrage(racine, api) {
  const conteneur = racine.querySelector("#i-demarrage-vivant");
  if (!conteneur) return;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 640",
    role: "img",
    "aria-label": "Programme Ladder de la pompe 1 exécuté en ligne : permission, demande, sorties, discordance, acquittement et blocage",
  });
  const X0 = 40;
  const X1 = 860;
  const y2 = 70;
  const y3 = 160;
  const y3b = 210;
  const y4 = 290;
  const y4b = 340;
  const y5 = 420;
  const y5b = 470;
  const y6 = 550;
  const y7 = 610;
  let fils = TRAITS + ' stroke-width="1.6"><path d="M' + X0 + " 20V630M" + X1 + ' 20V630"/>';
  const elements = [];
  /* Réseau 2 */
  const perm = [
    ["NO", "%I0.2", "Q2", "q2"],
    ["NO", "%I0.3", "prêt", "pret"],
    ["NO", "%I0.5", "flotteur", "flotteur"],
    ["NO", "%I0.6", "K10", "k10"],
    ["NO", "%M0.3", "NivOK", "nivok"],
    ["NF", "%M0.2", "défaut", "nDefaut"],
    ["NF", "%M0.4", "blocage", "nBlocage"],
  ];
  let x = 60;
  fils += ladFil([[X0, y2], [x, y2]]);
  for (const [g, a, n, r] of perm) {
    elements.push(ladContact(x, y2, g, a, n, r));
    fils += ladFil([[x + 40, y2], [x + 95, y2]]);
    x += 95;
  }
  fils += ladFil([[x, y2], [740, y2]]) + ladFil([[780, y2], [X1, y2]]);
  elements.push(ladBobine(740, y2, "", "%M0.0", "Perm", "bPerm"));
  /* Réseau 3 */
  fils += ladFil([[X0, y3], [90, y3]]) + ladFil([[130, y3], [300, y3]]) + ladFil([[340, y3], [480, y3]]) + ladFil([[520, y3], [740, y3]]) + ladFil([[780, y3], [X1, y3]]);
  fils += ladFil([[65, y3], [65, y3b], [90, y3b]]) + ladFil([[130, y3b], [200, y3b], [200, y3]]);
  elements.push(ladContact(90, y3, "P", "%I0.0", "Marche", "marche"));
  elements.push(ladContact(300, y3, "NO", "%I0.1", "Arrêt S0", "arret"));
  elements.push(ladContact(480, y3, "NO", "%M0.0", "Perm", "perm3"));
  elements.push(ladContact(90, y3b, "NO", "%M0.1", "Dem", "dem3"));
  elements.push(ladBobine(740, y3, "", "%M0.1", "Dem", "bDem"));
  /* Réseau 4 */
  fils += ladFil([[X0, y4], [90, y4]]) + ladFil([[130, y4], [740, y4]]) + ladFil([[780, y4], [X1, y4]]);
  fils += ladFil([[X0, y4b], [90, y4b]]) + ladFil([[130, y4b], [740, y4b]]) + ladFil([[780, y4b], [X1, y4b]]);
  elements.push(ladContact(90, y4, "NO", "%M0.1", "Dem", "dem4"));
  elements.push(ladBobine(740, y4, "", "%Q0.0", "marche U2", "bQ"));
  elements.push(ladContact(90, y4b, "NO", "%I0.4", "en marche", "enm4"));
  elements.push(ladBobine(740, y4b, "", "%Q0.2", "voyant H1", "bH1"));
  /* Réseau 5 */
  fils += ladFil([[X0, y5], [90, y5]]) + ladFil([[130, y5], [200, y5]]) + ladFil([[240, y5], [380, y5]]);
  fils += ladFil([[65, y5], [65, y5b], [90, y5b]]) + ladFil([[130, y5b], [200, y5b]]) + ladFil([[240, y5b], [290, y5b], [290, y5]]);
  fils += ladFil([[530, y5], [740, y5]]) + ladFil([[780, y5], [X1, y5]]);
  fils += '<rect x="380" y="' + (y5 - 22) + '" width="150" height="58" rx="2"/>';
  elements.push(ladContact(90, y5, "NO", "%M0.1", "Dem", "dem5a"));
  elements.push(ladContact(200, y5, "NF", "%I0.4", "en marche", "nEnm5"));
  elements.push(ladContact(90, y5b, "NF", "%M0.1", "Dem", "nDem5"));
  elements.push(ladContact(200, y5b, "NO", "%I0.4", "en marche", "enm5"));
  elements.push(ladBobine(740, y5, "S", "%M0.2", "défaut", "bDefS"));
  /* Réseau 6 */
  fils += ladFil([[X0, y6], [90, y6]]) + ladFil([[130, y6], [300, y6]]) + ladFil([[340, y6], [740, y6]]) + ladFil([[780, y6], [X1, y6]]);
  elements.push(ladContact(90, y6, "P", "%I0.7", "Acquit", "acquit"));
  elements.push(ladContact(300, y6, "NF", "T1.Q", "discordance", "nT1"));
  elements.push(ladBobine(740, y6, "R", "%M0.2", "défaut", "bDefR"));
  /* Réseau 7 */
  fils += ladFil([[X0, y7], [90, y7]]) + ladFil([[130, y7], [300, y7]]) + ladFil([[340, y7], [740, y7]]) + ladFil([[780, y7], [X1, y7]]);
  elements.push(ladContact(90, y7, "NO", "T2.Q", "TOF 60 s", "t2q"));
  elements.push(ladContact(300, y7, "NF", "%M0.1", "Dem", "nDem7"));
  elements.push(ladBobine(740, y7, "", "%M0.4", "blocage", "bBloc"));
  fils += "</g>";
  svg.innerHTML =
    fils +
    elements.join("") +
    ECRITS +
    texte(48, y2 - 44, "2", ' font-size="11" font-weight="600"') +
    texte(48, y3 - 44, "3", ' font-size="11" font-weight="600"') +
    texte(48, y4 - 44, "4", ' font-size="11" font-weight="600"') +
    texte(48, y5 - 44, "5", ' font-size="11" font-weight="600"') +
    texte(48, y6 - 44, "6", ' font-size="11" font-weight="600"') +
    texte(48, y7 - 44, "7", ' font-size="11" font-weight="600"') +
    texte(388, y5 - 4, "T1 : TON", ' font-size="11" font-weight="600"') +
    texte(388, y5 + 12, "", ' data-role="t1etq" font-size="11"') +
    texte(388, y5 + 28, "", ' data-role="t1et" font-size="11"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  let s = etatInitialPompe();
  let PT1 = 2;
  let dernierTemps = 0;

  const valeurs = api.sim.valeurs("#i-demarrage-valeurs", [
    { id: "t", libelle: "Horloge simulée", unite: "s", decimales: 1 },
    { id: "perm", libelle: "Permission %M0.0", format: (v) => v },
    { id: "dem", libelle: "Demande %M0.1 et ordre %Q0.0", format: (v) => v },
    { id: "enm", libelle: "Retour en marche %I0.4", format: (v) => v },
    { id: "t1", libelle: "Discordance T1.ET", unite: "s", decimales: 2 },
    { id: "def", libelle: "Défaut mémorisé %M0.2", format: (v) => v },
    { id: "bloc", libelle: "Blocage de redémarrage restant", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const e = s.entrees;
    const m = s.mem;
    const etats = {
      q2: e.q2,
      pret: e.pret,
      flotteur: e.flotteur,
      k10: e.k10,
      nivok: e.nivok,
      nDefaut: !m.defaut,
      nBlocage: !m.blocage,
      marche: e.marche,
      arret: e.arret,
      perm3: m.perm,
      dem3: m.dem,
      dem4: m.dem,
      enm4: m.enMarche,
      dem5a: m.dem,
      nEnm5: !m.enMarche,
      nDem5: !m.dem,
      enm5: m.enMarche,
      acquit: e.acquit,
      nT1: !s.t1q,
      t2q: s.t2Actif,
      nDem7: !m.dem,
    };
    for (const [r, v] of Object.entries(etats)) etatContact(role(r), Boolean(v));
    etatBobine(role("bPerm"), m.perm);
    etatBobine(role("bDem"), m.dem);
    etatBobine(role("bQ"), m.dem);
    etatBobine(role("bH1"), m.enMarche);
    etatBobine(role("bDefS"), m.defaut);
    etatBobine(role("bDefR"), m.defaut);
    etatBobine(role("bBloc"), m.blocage);
    role("t1etq").textContent = "PT = " + dec(api, PT1, 1) + " s";
    role("t1et").textContent = "ET = " + dec(api, s.t1, 2) + " s";
    if (valeurs) {
      valeurs.maj({
        t: s.t,
        perm: m.perm ? "1, démarrage possible" : "0, démarrage refusé",
        dem: m.dem ? "1, pompe commandée" : "0",
        enm: m.enMarche ? "1" : "0",
        t1: s.t1,
        def: m.defaut ? "1, acquittement requis" : "0",
        bloc: m.blocage ? dec(api, 60 - s.t2, 1) + " s" : "aucun",
      });
    }
  }

  function avancer(duree) {
    const n = Math.min(20000, Math.round(duree / PAS_PLC));
    for (let i = 0; i < n; i += 1) scanPompe(s, PAS_PLC, PT1);
  }

  /** Appui bref : un cycle bouton appuyé, puis un cycle relâché, sans avancer l'horloge. */
  function appui(cle, valeurAppui) {
    s.entrees[cle] = valeurAppui;
    scanPompe(s, 0, PT1);
    s.entrees[cle] = !valeurAppui;
    scanPompe(s, 0, PT1);
    rendre();
  }

  function basculer(cle) {
    return (actif) => {
      s.entrees[cle] = actif;
      scanPompe(s, 0, PT1);
      rendre();
    };
  }

  const boutons = rangeeBoutons(racine.querySelector("#i-demarrage-boutons"), [
    { libelle: "Appui sur Marche S1", action: () => appui("marche", true) },
    { libelle: "Appui sur Arrêt S0", action: () => appui("arret", false) },
    { libelle: "Appui sur Acquit S3", action: () => appui("acquit", true) },
    { libelle: "Q2 fermé", bascule: true, actif: true, action: basculer("q2") },
    { libelle: "U2 prêt", bascule: true, actif: true, action: basculer("pret") },
    { libelle: "Flotteur, niveau normal", bascule: true, actif: true, action: basculer("flotteur") },
    { libelle: "K10 armé", bascule: true, actif: true, action: basculer("k10") },
    { libelle: "NivOK", bascule: true, actif: true, action: basculer("nivok") },
    {
      libelle: "Panne du variateur",
      bascule: true,
      actif: false,
      action: (actif) => {
        s.panne = actif;
        rendre();
      },
    },
  ]);

  function remettreBoutons() {
    const actifs = [null, null, null, true, true, true, true, true, false];
    const libelles = [null, null, null, "Q2 fermé", "U2 prêt", "Flotteur, niveau normal", "K10 armé", "NivOK", "Panne du variateur"];
    boutons.forEach((b, i) => {
      if (actifs[i] === null) return;
      b.setAttribute("aria-pressed", actifs[i] ? "true" : "false");
      b.textContent = libelles[i] + (actifs[i] ? " : oui" : " : non");
    });
  }

  const curseurs = api.sim.curseurs(
    "#i-demarrage-curseurs",
    [{ id: "pt", libelle: "Consigne de discordance $PT$ de T1", min: 0.5, max: 5, pas: 0.1, valeur: 2, unite: "s", chiffres: 1 }],
    (lues) => {
      PT1 = lues.pt;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#i-demarrage-lecteur", {
    de: 0,
    a: 180,
    duree: 180,
    boucle: false,
    auto: false,
    libelle: "Horloge simulée de l'automate, en temps réel à la vitesse 1",
    rappel: (valeur) => {
      if (valeur < dernierTemps - 1e-6) {
        /* Retour en arrière : coupure d'alimentation simulée, bits non rémanents à 0. */
        s = etatInitialPompe();
        remettreBoutons();
        dernierTemps = 0;
        scanPompe(s, 0, PT1);
        avancer(valeur);
      } else {
        avancer(valeur - dernierTemps);
      }
      dernierTemps = valeur;
      rendre();
    },
  });
  if (lecteur) ressources.push(lecteur);
  scanPompe(s, 0, PT1);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

function visuelK1(conteneur, moteurApi) {
  const Tc = 20;
  const X = (t) => 60 + t * 9;
  let d = TRAITS + ' stroke-width="1" opacity="0.4">';
  for (let k = 0; k <= 4; k += 1) d += '<path d="M' + f1(X(k * Tc)) + ' 20V170"/>';
  d += "</g>";
  const ev = 1;
  d += TRAITS + ' stroke-width="2.4"><path d="M' + f1(X(0)) + " 60H" + f1(X(ev)) + "V36H" + f1(X(80)) + '"/>';
  d += '<path d="M' + f1(X(0)) + " 110H" + f1(X(ev + 5)) + "V86H" + f1(X(80)) + '"/>';
  d += '<path d="M' + f1(X(0)) + " 160H" + f1(X(2 * Tc + 10)) + "V136H" + f1(X(80)) + '"/></g>';
  d += TRAITS + ' stroke-width="1.6"><path d="M' + f1(X(ev)) + " 186H" + f1(X(2 * Tc + 10)) + '"/></g>';
  d +=
    ECRITS +
    texte(4, 52, "entrée", ' font-size="11"') + texte(4, 102, "filtrée", ' font-size="11"') + texte(4, 152, "sortie", ' font-size="11"') +
    texte(X(ev + 5) + 6, 80, "lue à 20 ms, juste manquée à 0", ' font-size="11"') +
    texte(X(20) + 4, 30, "lecture", ' font-size="10"') +
    texte(X(10), 204, "tr = 5 + 2 × 20 + 10 = 55 ms (pire cas)", ' font-size="11"') +
    "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 820 214", d, "Pire cas : l'événement filtré arrive juste après une lecture.");
}

function visuelK3(conteneur, moteurApi) {
  let d =
    TRAITS + ' stroke-width="2"><path d="M40 40H600M40 200H600"/><rect x="80" y="80" width="80" height="60" rx="6"/>' +
    '<path d="M120 40V80M120 140V170H300M300 170V100M300 100H330l6-8 8 16 8-16 8 16 8-16 6 8H400V200"/>' +
    '<path d="M300 170H480V150l-8-6 16-8-16-8 16-8-16-8 8-6V90M480 90V100"/>' +
    '<path d="M480 150V200"/></g>' +
    ECRITS +
    texte(48, 32, "+24 V") + texte(48, 222, "0 V") + texte(88, 108, "détecteur", ' font-size="11"') + texte(88, 124, "2 fils", ' font-size="11"') +
    texte(130, 162, "Ires = 1,5 mA", ' font-size="11"') + texte(340, 86, "Re = 3,3 kΩ", ' font-size="11"') + texte(492, 126, "Rp ≤ 5,08 kΩ", ' font-size="11"') +
    texte(492, 142, "retenu 4,7 kΩ", ' font-size="11"') +
    texte(60, 250, "bloqué : U = (Re ∥ Rp) Ires ≤ 3 V  donc  Re ∥ Rp ≤ 2 kΩ", ' font-size="11"') +
    "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 620 262", d, "Résistance de charge en parallèle de l'entrée pour absorber le courant résiduel.");
}

function visuelK5(conteneur, moteurApi) {
  const X = (m) => 60 + m * 5;
  let d = TRAITS + ' stroke-width="1.6"><path d="M' + X(0) + " 120H" + X(120) + '"/>';
  for (const m of [0, 60, 120]) d += '<path d="M' + X(m) + ' 70V130"/>';
  d += "</g>" + TRAITS + ' stroke-width="2.4">';
  for (let i = 0; i < 6; i += 1) d += '<path d="M' + f1(X(48 + i * 2)) + " 120V96" + '"/>';
  for (let i = 0; i < 6; i += 1) d += '<path d="M' + f1(X(61 + i * 2)) + " 120V96" + '"/>';
  d += "</g>";
  d += TRAITS + ' stroke-width="1.4" stroke-dasharray="6 4"><rect x="' + X(46) + '" y="84" width="' + (X(74) - X(46)) + '" height="44" rx="6"/></g>';
  d +=
    ECRITS +
    texte(X(0) - 10, 148, "0 min") + texte(X(60) - 16, 148, "60 min") + texte(X(120) - 20, 148, "120 min") +
    texte(X(20), 62, "remise à zéro du CTU toutes les heures pleines", ' font-size="11"') +
    texte(X(40), 178, "12 démarrages en 24 min (cadre en tirets) : quota fixe contourné", ' font-size="11"') +
    "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 700 190", d, "Fenêtre fixe contre fenêtre glissante.");
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "api-k1-reaction",
      titre: "Temps de réaction maximal",
      niveau: "fondamental",
      enonce:
        "<p>Un automate a un temps de cycle maximal $T_c = 20\\ \\mathrm{ms}$, des entrées filtrées à $t_f = 5\\ \\mathrm{ms}$ et une sortie à relais de $t_S = 10\\ \\mathrm{ms}$. Temps de réaction maximal entre l'ouverture d'un capteur et le changement d'état du contact de sortie, en millisecondes ?</p>",
      valeur: 5 + 2 * 20 + 10,
      unite: "ms",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Temps $t_{r,\\max}$",
      etapes: [
        { texte: "Pire cas : l'événement filtré arrive juste après une lecture ; il attend presque $T_c$, puis le cycle complet $T_c$ avant l'écriture." },
        { texte: "$t_{r,\\max} = t_f + 2T_c + t_S = 5 + 40 + 10 = 55\\ \\mathrm{ms}$." },
        { texte: "Le meilleur cas vaut $5 + 20 + 10 = 35\\ \\mathrm{ms}$ : la réaction est un intervalle de largeur $T_c$.", note: "Une sortie à transistor ramènerait $t_S$ sous la milliseconde." },
      ],
      visuelCorrection: visuelK1,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "api-k2-echelle",
      titre: "Mise à l'échelle d'une pression",
      niveau: "fondamental",
      enonce:
        "<p>Un transmetteur de pression $0$ à $10\\ \\mathrm{bar}$ en 4-20 mA est lu par une entrée dont le constructeur annonce le code $0$ pour $4\\ \\mathrm{mA}$ et $27\\,648$ pour $20\\ \\mathrm{mA}$. Le code lu vaut $17\\,280$. Pression, en bars ?</p>",
      valeur: (17280 / 27648) * 10,
      unite: "bar",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Pression $p$",
      etapes: [
        { texte: "$p = p_{\\min} + (N - N_{\\min})(p_{\\max} - p_{\\min})/(N_{\\max} - N_{\\min})$." },
        { texte: "$p = 0 + 17\\,280 \\times 10/27\\,648 = 6{,}25\\ \\mathrm{bar}$." },
        { texte: "Contrôle : le courant vaut $4 + 16 \\times 0{,}625 = 14\\ \\mathrm{mA}$, entre $4$ et $20\\ \\mathrm{mA}$.", note: "Les codes nominaux dépendent du constructeur : les lire dans la documentation du module." },
      ],
      visuelCorrection: correctionEtapes(["fraction = 17 280 / 27 648 = 0,625", "p = 0 + 0,625 × (10 - 0) = 6,25 bar", "courant = 4 + 16 × 0,625 = 14 mA"], "Interpolation linéaire entre deux points connus."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "api-k3-fuite",
      titre: "Détecteur deux fils et résistance de charge",
      niveau: "intermédiaire",
      enonce:
        "<p>Un détecteur deux fils laisse passer un courant résiduel $I_{res} = 1{,}5\\ \\mathrm{mA}$ à l'état bloqué. L'entrée présente $R_e = 3{,}3\\ \\mathrm{k\\Omega}$ et son seuil bas garanti est $5\\ \\mathrm{V}$. On veut au plus $3\\ \\mathrm{V}$ à l'état bloqué. Valeur maximale de la résistance $R_p$ à placer en parallèle de l'entrée, en ohms ? Commencez par vérifier qu'elle est nécessaire.</p>",
      valeur: 1 / (1 / 2000 - 1 / 3300),
      unite: "Ω",
      tolerance: 0.02,
      chiffres: 0,
      libelleChamp: "Résistance $R_p$",
      etapes: [
        { texte: "Sans résistance : $U_0 = R_e I_{res} = 3300 \\times 1{,}5 \\times 10^{-3} = 4{,}95\\ \\mathrm{V}$, au bord du seuil de $5\\ \\mathrm{V}$ : la lecture serait aléatoire." },
        { texte: "Il faut $R_{eq} = R_e \\parallel R_p \\le 3/1{,}5 \\times 10^{-3} = 2000\\ \\Omega$." },
        { texte: "$1/R_p \\ge 1/2000 - 1/3300$, d'où $R_p \\le 5077\\ \\Omega$ ; on retient $4{,}7\\ \\mathrm{k\\Omega}$." },
        { texte: "État passant : si le détecteur chute $8\\ \\mathrm{V}$, il reste $16\\ \\mathrm{V}$ ; $R_p$ dissipe $16^2/4700 = 54\\ \\mathrm{mW}$ et tire $3{,}4\\ \\mathrm{mA}$.", note: "Vérifier aussi que le détecteur supporte ce courant de charge supplémentaire, et que $16\\ \\mathrm{V}$ dépassent le seuil haut." },
      ],
      visuelCorrection: visuelK3,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "api-k4-debordement",
      titre: "Comptage d'impulsions et débordement",
      niveau: "intermédiaire",
      enonce:
        "<p>Un débitmètre délivre des impulsions de $30\\ \\mathrm{ms}$, au plus $8$ par seconde, sur une entrée filtrée à $3\\ \\mathrm{ms}$ d'un automate dont le cycle atteint $25\\ \\mathrm{ms}$. Les impulsions sont comptées dans un entier signé sur $16$ bits. Vérifiez d'abord que le comptage est fiable, puis calculez au bout de combien de minutes, au débit maximal, le compteur atteint sa limite.</p>",
      valeur: 32767 / 8 / 60,
      unite: "min",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Durée avant débordement",
      etapes: [
        { texte: "Méthode : comparer chaque état, haut et bas, à $\\max(t_f, T_c) = 25\\ \\mathrm{ms}$." },
        { texte: "État haut : $30\\ \\mathrm{ms} \\ge 25\\ \\mathrm{ms}$. État bas : $125 - 30 = 95\\ \\mathrm{ms} \\ge 25\\ \\mathrm{ms}$. Le comptage est fiable, de justesse pour l'état haut." },
        { texte: "Limite d'un entier signé sur $16$ bits : $32\\,767$. Durée : $32\\,767/8 = 4096\\ \\mathrm{s} = 68{,}3\\ \\mathrm{min}$." },
        { texte: "Remède : entier sur $32$ bits rémanent, ou cumul en mètres cubes avec remise à zéro du compteur d'impulsions.", note: "Si le cycle dépassait $30\\ \\mathrm{ms}$, des impulsions se perdraient sans aucune alarme : compteur rapide." },
      ],
      visuelCorrection: correctionEtapes(
        ["état haut 30 ms ≥ max(3, 25) = 25 ms : vu", "état bas 125 - 30 = 95 ms ≥ 25 ms : vu", "32 767 / 8 = 4 096 s = 68,3 min", "remède : entier sur 32 bits rémanent"],
        "Fiabilité du comptage, puis capacité de l'entier."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "api-k5-quota",
      titre: "Quota de démarrages : fenêtre fixe ou glissante",
      niveau: "avancé",
      enonce:
        "<p>Un moteur est limité à $6$ démarrages par heure. Un programmeur compte les démarrages avec un CTU de consigne $6$, dont la sortie interdit le démarrage, et le remet à zéro toutes les heures pleines. Le temps d'arrêt minimal est de $60\\ \\mathrm{s}$ et chaque marche dure au moins $60\\ \\mathrm{s}$. Combien de démarrages ce programme peut-il laisser passer, au plus, dans une fenêtre glissante de $60\\ \\mathrm{min}$ ?</p>",
      valeur: 12,
      unite: "démarrages",
      tolerance: 0.001,
      chiffres: 0,
      libelleChamp: "Nombre maximal",
      etapes: [
        { texte: "Le CTU ne connaît que l'heure pleine en cours : il autorise $6$ démarrages avant la remise à zéro, puis $6$ après." },
        { texte: "Avec $2\\ \\mathrm{min}$ au moins par cycle de marche et d'arrêt, $6$ démarrages tiennent en $12\\ \\mathrm{min}$ : on peut les placer de $47$ à $59\\ \\mathrm{min}$, puis de $60$ à $72\\ \\mathrm{min}$." },
        { texte: "Soit $12$ démarrages en moins de $30\\ \\mathrm{min}$ : le double de la limite thermique." },
        { texte: "Correction : mémoriser les instants des $6$ derniers démarrages dans un tableau, en texte structuré, et refuser un démarrage si le plus ancien a moins de $60\\ \\mathrm{min}$.", note: "C'est la différence entre une fenêtre fixe et une fenêtre glissante, analogue à celle des mesures de qualité de l'énergie." },
      ],
      visuelCorrection: visuelK5,
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "api-k6-diagnostic",
      titre: "Diagnostic : le moteur s'arrête au relâchement",
      niveau: "diagnostic industriel",
      enonce:
        "<p>Après une modification du programme, la pompe démarre quand on appuie sur Marche mais s'arrête dès qu'on relâche le bouton. En ligne, on voit la bobine $\\%M0.1$ passer à $1$ dans le réseau 3, alors que la sortie $\\%Q0.0$, qui recopie $\\%M0.1$ au réseau 4, reste à $0$ dès le relâchement. Les références croisées montrent $\\%M0.1$ écrite aussi au réseau 12, ajouté pour la supervision, comme copie du bit $\\%I0.0$. Cause la plus probable ?</p>",
      options: [
        { texte: "Double bobine : le réseau 12, exécuté après, réécrit $\\%M0.1$ avec la valeur de Marche, ce qui annule l'auto-maintien au cycle suivant", juste: true },
        { texte: "Le contact d'arrêt S0 est câblé à fermeture" },
        { texte: "Le temps de cycle est trop long pour voir le bouton" },
        { texte: "Le variateur U2 n'est pas prêt" },
      ],
      etapes: [
        { texte: "Au réseau 3, l'auto-maintien met $\\%M0.1$ à $1$ ; au réseau 12, la copie de $\\%I0.0$ le remet à $0$ dès que le bouton est relâché." },
        { texte: "Au cycle suivant, le contact de maintien lit $0$ : l'auto-maintien est perdu, la sortie retombe." },
        { texte: "Correction : utiliser un autre bit pour la supervision ; une bobine, un seul réseau.", note: "Un arrêt câblé à fermeture empêcherait tout démarrage, et un variateur non prêt aussi : ces symptômes seraient différents." },
      ],
      visuelCorrection: correctionEtapes(
        ["réseau 3 : %M0.1 := (P marche + %M0.1) · arrêt · perm = 1", "réseau 12 : %M0.1 := %I0.0 = 0 au relâchement", "cycle suivant : maintien lu à 0, sortie retombe", "remède : bit distinct pour la supervision"],
        "Double bobine révélée par les références croisées."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "api-k7-concept",
      titre: "Pourquoi l'arrêt d'urgence reste hors de l'automate standard",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul : expliquez en deux ou trois phrases pourquoi l'arrêt d'urgence de la pompe agit par un relais de sécurité sur l'entrée STO du variateur, au lieu de passer par une entrée et une sortie de l'automate standard.</p>",
      motsCles: [
        ["panne", "defaillance", "bug", "erreur", "fige", "logiciel"],
        ["independ", "cable", "relais de securite", "materiel", "sto", "evalue", "certifie"],
        ["surveill", "deux canaux", "redond", "securite positive", "diagnostic"],
      ],
      minimum: 2,
      exemple: "Rédigez en deux ou trois phrases.",
      etapes: [
        { texte: "Un automate standard peut tomber en panne avec ses sorties figées à $1$, et son logiciel peut être modifié, forcé ou erroné : rien ne garantit l'arrêt." },
        { texte: "Un relais de sécurité à deux canaux surveillés, en sécurité positive, et la fonction STO du variateur sont conçus et évalués pour cette seule fonction, indépendamment du programme." },
        { texte: "L'automate lit l'état du circuit de sécurité pour l'afficher et bloquer ses propres ordres, sans être sur le chemin de l'arrêt.", note: "Mots attendus : défaillance ou logiciel ; indépendance, câblage ou équipement évalué ; surveillance, redondance ou sécurité positive." },
      ],
      visuelCorrection: correctionEtapes(
        ["automate standard : panne, sortie figée, logiciel modifiable", "relais de sécurité : 2 canaux surveillés, sécurité positive", "STO : couple supprimé par voie matérielle", "automate : lecture de l'état seulement"],
        "Séparation des fonctions de sécurité."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function dessinQuizLadder() {
  let s = TRAITS + ' stroke-width="1.6"><path d="M30 20V170M770 20V170"/>';
  s += ladFil([[30, 80], [90, 80]]) + ladFil([[130, 80], [300, 80]]) + ladFil([[340, 80], [480, 80]]) + ladFil([[520, 80], [640, 80]]) + ladFil([[680, 80], [770, 80]]);
  s += ladFil([[60, 80], [60, 140], [90, 140]]) + ladFil([[130, 140], [200, 140], [200, 80]]);
  s += "</g>";
  s += ladContact(90, 80, "NO", "%I0.0", "S1");
  s += ladContact(300, 80, "NO", "%I0.1", "S0");
  s += ladContact(480, 80, "NO", "%I0.2", "Q2");
  s += ladContact(90, 140, "NO", "%Q0.0", "KM1");
  s += ladBobine(640, 80, "", "%Q0.0", "KM1");
  return s;
}

const VISUELS_QUIZ = [
  etapes(["lecture des entrées → image E", "programme sur l'image figée", "écriture de l'image S → bornes", "tâches système, puis nouveau tour"], "Ordre des phases du cycle."),
  etapes(["événement juste après une lecture", "attente de près d'un cycle, puis un cycle de calcul", "tr max = tf + 2 Tc + tS"], "Pire cas du temps de réaction."),
  etapes(["tf + 2 Tc + tS = 2 + 2 × 10 + 0,5", "= 22,5 ms"], "Calcul rapide du pire cas."),
  etapes(["bouton NF : entrée = 1 au repos", "contact Ladder --| |-- : passant si 1", "appui : entrée = 0, contact bloquant, arrêt"], "Bouton NF et contact à fermeture."),
  etapes(["impulsion de 1,2 s < PT = 2 s", "ET revient à 0 avant d'atteindre PT", "Q reste à 0"], "TON et impulsion brève."),
  etapes(["max(tf, Tc) = max(4, 8) = 8 ms", "fmax = 1 / (2 × 8 ms)", "= 62,5 Hz"], "Fréquence maximale de comptage."),
  etapes(["contact KM1 en parallèle de S1", "il maintient la bobine après le relâchement", "S0 en série : arrêt prioritaire"], "Rôle du contact de maintien."),
  etapes(["réseau 1 écrit 1, réseau 3 écrit 0", "seule l'image finale est recopiée", "borne à 0 pendant tout le cycle"], "Double bobine."),
  etapes(["IEC 61131-3 : LD, FBD, ST, SFC", "IL déclarée obsolète", "SFC : étapes et transitions"], "Langages normalisés."),
  etapes(["N = 6 553,6 + 6 425,1 × 2,00", "= 19 403,8"], "Code attendu pour 2,00 m de niveau."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Dans quel ordre un automate à exécution cyclique enchaîne-t-il les phases d'un tour ?</p>",
        options: [
          "lecture des entrées, programme, écriture des sorties, tâches système",
          "programme, lecture des entrées, écriture des sorties, tâches système",
          "écriture des sorties, lecture des entrées, tâches système, programme",
          "les phases s'exécutent en parallèle, sans ordre",
        ],
        bonnes: [0],
        explication: "Photo des entrées, calcul sur cette photo, recopie de l'image des sorties, puis communication et diagnostic.",
        resume: "Cycle de scrutation",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Le temps de réaction d'un automate peut atteindre presque deux temps de cycle, en plus des retards des filtres et des sorties.</p>",
        reponse: true,
        explication: "Un événement filtré juste après une lecture attend presque $T_c$, puis le cycle de calcul complet : $t_r &lt; t_f + 2T_c + t_S$.",
        resume: "Pire cas",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>$T_c = 10\\ \\mathrm{ms}$, $t_f = 2\\ \\mathrm{ms}$, $t_S = 0{,}5\\ \\mathrm{ms}$. Temps de réaction maximal, en millisecondes ?</p>",
        valeur: 2 + 20 + 0.5,
        unite: "ms",
        tolerance: 0.02,
        explication: "$2 + 2 \\times 10 + 0{,}5 = 22{,}5\\ \\mathrm{ms}$.",
        resume: "Calcul de tr",
      },
      {
        type: "qcm",
        enonce: repere(3) + "<p>Un bouton d'arrêt est câblé à ouverture sur $\\%I0.1$. Quel contact Ladder faut-il utiliser dans le réseau de marche ?</p>",
        options: ["un contact à fermeture sur $\\%I0.1$", "un contact à ouverture sur $\\%I0.1$", "un contact de front montant sur $\\%I0.1$", "une bobine R sur $\\%I0.1$"],
        bonnes: [0],
        explication: "L'entrée vaut $1$ au repos : le contact à fermeture laisse passer tant qu'on n'appuie pas, et bloque à l'appui ou si le fil est coupé.",
        resume: "Sécurité positive",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Une temporisation TON de consigne $2\\ \\mathrm{s}$ passe à $1$ si son entrée reçoit une impulsion de $1{,}2\\ \\mathrm{s}$.</p>",
        reponse: false,
        explication: "L'entrée doit rester à $1$ pendant toute la consigne ; une impulsion plus courte remet ET à $0$ sans changer Q.",
        resume: "TON",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Entrée filtrée à $4\\ \\mathrm{ms}$, temps de cycle $8\\ \\mathrm{ms}$, impulsions à rapport cyclique $1/2$. Fréquence maximale de comptage par le programme, en hertz ?</p>",
        valeur: 1000 / 16,
        unite: "Hz",
        tolerance: 0.02,
        explication: "$f_{\\max} = 1/(2\\max(t_f, T_c)) = 1/(2 \\times 0{,}008) = 62{,}5\\ \\mathrm{Hz}$.",
        resume: "Comptage",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Dans ce réseau d'auto-maintien, cliquez sur le contact qui maintient la bobine après le relâchement du bouton de marche.</p>",
        consigne: "Cliquez sur le contact de maintien.",
        viewBox: "0 0 800 180",
        dessin: dessinQuizLadder(),
        zones: [
          { x: 84, y: 34, largeur: 52, hauteur: 60, etiquette: "S1" },
          { x: 294, y: 34, largeur: 52, hauteur: 60, etiquette: "S0" },
          { x: 474, y: 34, largeur: 52, hauteur: 60, etiquette: "Q2" },
          { x: 84, y: 98, largeur: 52, hauteur: 60, etiquette: "KM1", juste: true },
        ],
        explication: "Le contact $\\%Q0.0$, en parallèle de S1, garde la continuité tant que la sortie est active. S0 et Q2, en série, peuvent la couper : l'arrêt est prioritaire.",
        resume: "Lecture d'un réseau",
      },
      {
        type: "qcm",
        enonce: repere(7) + "<p>Une même bobine $\\%Q0.0$ est écrite à $1$ au réseau 1 et à $0$ au réseau 3. Que voit la borne physique ?</p>",
        options: ["$0$ pendant tout le cycle", "$1$ pendant la première moitié du cycle", "une impulsion d'un cycle", "$1$, car la première écriture l'emporte"],
        bonnes: [0],
        explication: "Les bornes ne sont écrites qu'en fin de cycle, avec la dernière valeur de l'image : la dernière écriture l'emporte.",
        resume: "Double bobine",
      },
      {
        type: "courte",
        enonce: repere(8) + "<p>Quel langage de la norme IEC 61131-3, désigné par son nom ou son sigle, structure un programme en étapes et transitions ?</p>",
        motsCles: [["sfc", "sequence", "séquence", "grafcet"]],
        minimum: 1,
        explication: "Le diagramme fonctionnel en séquence, SFC, issu du Grafcet, objet du prochain cours.",
        resume: "SFC",
      },
      {
        type: "calcul",
        enonce: repere(9) + "<p>Avec la mise à l'échelle de la section H, $N = 6553{,}6 + 6425{,}1\\,h$, quel code correspond à un niveau de $2{,}00\\ \\mathrm{m}$ ?</p>",
        valeur: NIVEAU.code(2),
        unite: "",
        tolerance: 0.002,
        explication: "$6553{,}6 + 6425{,}1 \\times 2 = 19\\,403{,}8$, soit le code $19\\,404$.",
        resume: "Mise à l'échelle",
      },
    ],
    { titre: "Dix questions sur les automates programmables" }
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
      { categorie: "Cycle", question: "Quelles sont les phases d'un cycle de scrutation ?", reponse: "Lecture des entrées dans l'image, exécution du programme sur cette image, écriture de l'image des sorties vers les bornes, tâches système." },
      { categorie: "Formule", question: "Encadrement du temps de réaction ?", reponse: "$t_f + T_c + t_S \\le t_r &lt; t_f + 2T_c + t_S$, avec le temps de cycle maximal." },
      { categorie: "Impulsions", question: "Durée minimale d'une impulsion vue avec certitude ?", reponse: "$\\max(t_f, T_c)$ ; au-delà de $f_{\\max} = 1/(2\\max(t_f,T_c))$, compteur rapide." },
      { categorie: "Raccordement", question: "Que fait un détecteur PNP ?", reponse: "Il commute le $+24\\ \\mathrm{V}$ vers l'entrée ; le commun du module est au $0\\ \\mathrm{V}$ ; le courant entre dans l'automate." },
      { categorie: "Sorties", question: "Pourquoi une diode de roue libre sur une bobine en continu ?", reponse: "Pour offrir un chemin au courant à l'ouverture et éviter la surtension ; prix : retombée plus lente, de l'ordre de $L/R$." },
      { categorie: "Ladder", question: "Équation d'un auto-maintien à arrêt prioritaire ?", reponse: "$K = (M + K)\\cdot A \\cdot P$ ; si marche et arrêt sont appuyés ensemble, la sortie est à $0$." },
      { categorie: "Sécurité positive", question: "Quel contact Ladder pour un bouton d'arrêt câblé à ouverture ?", reponse: "Un contact à fermeture : l'entrée vaut $1$ au repos, $0$ à l'appui ou si le fil est coupé." },
      { categorie: "Temporisations", question: "Différence entre TON, TOF et TP ?", reponse: "TON retarde la montée et ignore les impulsions courtes ; TOF prolonge la retombée ; TP produit une impulsion de durée fixe sur un front." },
      { categorie: "Démarrage", question: "Les cinq familles de conditions d'un démarrage sécurisé ?", reponse: "Permissions, commande auto-maintenue sur front, retour d'état et discordance, défauts mémorisés avec acquittement, protections d'exploitation." },
      { categorie: "Sécurité", question: "Où placer l'arrêt d'urgence d'un moteur sur variateur ?", reponse: "Hors de l'automate standard : relais de sécurité à deux canaux sur l'entrée STO du variateur ; l'automate lit seulement l'état." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["pire cas : Qe = Qp / 2 = 50 m³/h, T = 4 A Δh / Qp", "Δh ≥ 3 600 Qp / (4 A n) = 900 × 0,02778 / 48", "= 0,521 m"], "Hystérésis pour 4 démarrages par heure au pire apport."),
  etapes(["perte de la permission : auto-maintien perdu", "retour de la permission : pas de front de Marche", "la pompe reste arrêtée"], "Non-redémarrage automatique."),
  etapes(["TOF : Q reste à 1 pendant PT après la retombée", "pause 1 s < PT = 2 s", "les deux impulsions fusionnent"], "TOF et pause courte."),
  etapes(["M = 2 000 / 200 = 10", "M^0,02 - 1 = 0,04713", "t = 0,10 × 0,14 / 0,04713 = 0,297 s"], "Courbe inverse."),
  etapes(["sélectivité logique : liaison directe entre relais", "indépendance vis-à-vis du programme", "temps garanti, sans cycle d'automate"], "Pourquoi la sélectivité logique reste dans les relais."),
  etapes(["une seule terre pour le site", "0 V relié au PE en un point", "pas de boucle de masse par les blindages"], "Référence du 0 V de commande."),
  etapes(["câbles de commande séparés des câbles moteur", "blindage relié à 360° au PE", "diode ou RC sur les bobines"], "Immunité des entrées d'automate."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce:
          repere(0) +
          "<p>Cette séance. Avec la bâche de la section H, $A = 12\\ \\mathrm{m^2}$, $Q_p = 100\\ \\mathrm{m^3/h}$, et un apport qui peut prendre toute valeur entre $30$ et $80\\ \\mathrm{m^3/h}$, quelle hystérésis minimale faudrait-il pour ne jamais dépasser $4$ démarrages par heure, en mètres ?</p>",
        valeur: (900 * (100 / 3600)) / (4 * 12),
        unite: "m",
        tolerance: 0.02,
        explication: "Le cycle est le plus court pour $Q_e = Q_p/2 = 50\\ \\mathrm{m^3/h}$, dans la plage : $T = 4A\\,\\Delta h/Q_p \\ge 900\\ \\mathrm{s}$ donne $\\Delta h \\ge 900 \\times 0{,}02778/(4 \\times 12) = 0{,}521\\ \\mathrm{m}$.",
        resume: "Hystérésis",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Dans le programme de la pompe 1, si Q2 s'ouvre puis se referme pendant la marche, la pompe repart seule.</p>",
        reponse: false,
        explication: "La perte de la permission fait tomber l'auto-maintien ; il faut un nouveau front sur Marche.",
        resume: "Redémarrage",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Une temporisation TOF de consigne $2\\ \\mathrm{s}$ reçoit deux impulsions séparées par $1\\ \\mathrm{s}$. Sa sortie :</p>",
        options: ["reste à $1$ d'un bout à l'autre", "produit deux impulsions séparées", "ne passe jamais à $1$", "produit deux impulsions de $2\\ \\mathrm{s}$"],
        bonnes: [0],
        explication: "La retombée est prolongée de $2\\ \\mathrm{s}$, plus que la pause : la seconde impulsion arrive avant l'échéance.",
        resume: "TOF",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Un relais à courbe inverse, $t = 0{,}14\\,T/(M^{0{,}02} - 1)$, est réglé à $I_s = 200\\ \\mathrm{A}$ et $T = 0{,}10$. Temps de fonctionnement pour $2000\\ \\mathrm{A}$, en secondes ?</p>",
        valeur: (0.1 * 0.14) / (Math.pow(10, 0.02) - 1),
        unite: "s",
        tolerance: 0.02,
        explication: "$M = 10$, $0{,}014/0{,}04713 = 0{,}297\\ \\mathrm{s}$.",
        resume: "Temps inverse",
      },
      {
        type: "qcm",
        enonce: repere(4) + "<p>Cours précédent. Pourquoi la sélectivité logique entre deux relais de protection utilise-t-elle une liaison directe plutôt que l'automate du site ?</p>",
        options: [
          "pour un temps de réaction garanti et une fonction indépendante du programme et de l'état de l'automate",
          "parce que les automates ne savent pas lire un contact de relais",
          "parce que la liaison directe est moins coûteuse que toute autre solution",
          "parce que la norme interdit tout automate dans un poste",
        ],
        bonnes: [0],
        explication: "Le temps de réaction d'un automate varie avec son cycle, et une protection ne doit pas dépendre d'un logiciel modifiable.",
        resume: "Indépendance des protections",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Cours Mise à la terre et protection contre la foudre. Comment référence-t-on le $0\\ \\mathrm{V}$ de commande de l'armoire automate du site ?</p>",
        options: [
          "relié au PE en un seul point, sur la terre unique du site",
          "laissé flottant pour éviter toute boucle",
          "relié au PE à chaque bornier de capteur",
          "relié à une terre séparée, propre à l'automate",
        ],
        bonnes: [0],
        explication: "Une terre unique pour tout le site et une liaison en un point évitent les différences de potentiel et les boucles de masse.",
        resume: "Référence du 0 V",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Cours Compatibilité électromagnétique. Quelle mesure réduit le plus les entrées parasites d'un automate placé près du variateur ?</p>",
        options: [
          "séparer les câbles de commande des câbles moteur et relier les blindages à $360°$ au PE",
          "allonger le filtre de toutes les entrées à $100\\ \\mathrm{ms}$",
          "remplacer les câbles blindés par des câbles non blindés plus fins",
          "alimenter les capteurs par le même câble que le moteur",
        ],
        bonnes: [0],
        explication: "On agit sur le couplage : distance, blindage bien raccordé, suppression des fronts des bobines. Un filtre trop long dégraderait le temps de réaction.",
        resume: "Immunité",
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
    titre: "Où en suis-je sur les automates programmables ?",
  });
  if (auto) ressources.push(auto);
}
