/* ==========================================================================
   cours/reseaux-industriels/cours.js
   Réseaux industriels : réflexions sur une paire RS-485 à terminaison
   déplaçable, chronogramme de scrutation Modbus RTU, latence d'une trame
   temps réel à travers une ligne de commutateurs, exercices, quiz, cartes,
   révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* PHYSIQUE-DEBUT */
/* --------------------------------------------------------------------------
   Modèles numériques du cours
   -------------------------------------------------------------------------- */

/* Ligne RS-485 : émetteur de 2,5 V et 40 ohms, terminaison de 120 ohms côté
   émetteur, ligne de 120 ohms sans pertes, fronts de 20 ns. */
const RS = { E: 2.5, Rd: 40, RN: 120, Z0: 120, vp: 2e8, tm: 20e-9, Vcc: 5, Rp: 680 };
const MOTIF = [0, 1, 0, 0, 1, 1, 0, 1];
const DEBITS_RS = [9600, 19200, 38400, 115200, 500000, 1500000, 3000000, 12000000];

function parallele(a, b) {
  if (!Number.isFinite(a)) return b;
  if (!Number.isFinite(b)) return a;
  return (a * b) / (a + b);
}

function ligneRs(RT, longueur) {
  const RS_eq = parallele(RS.Rd, RS.RN);
  const Eeq = (RS.E * RS.RN) / (RS.RN + RS.Rd);
  const GS = (RS_eq - RS.Z0) / (RS_eq + RS.Z0);
  const GL = Number.isFinite(RT) ? (RT - RS.Z0) / (RT + RS.Z0) : 1;
  const Vi = RS.Z0 / (RS_eq + RS.Z0);
  const Vdc = Number.isFinite(RT) ? (Eeq * RT) / (RT + RS_eq) : Eeq;
  const tau = longueur / RS.vp;
  return { RS_eq, Eeq, GS, GL, Vi, Vdc, tau };
}

function rampe(t) {
  if (t <= 0) return 0;
  if (t >= RS.tm) return 1;
  return t / RS.tm;
}

/** Fronts de la source : instant et saut de tension équivalente. */
function frontsRs(L, Tb) {
  const fronts = [];
  let precedent = 1;
  MOTIF.forEach((bit, j) => {
    if (bit !== precedent) fronts.push({ t: j * Tb, dE: L.Eeq * ((bit ? 1 : -1) - (precedent ? 1 : -1)) });
    precedent = bit;
  });
  return fronts;
}

/** Tension reçue à l'instant t. */
function tensionRecue(L, Tb, t) {
  let v = L.Vdc;
  const produit = L.GL * L.GS;
  for (const front of frontsRs(L, Tb)) {
    const dt = t - front.t;
    if (dt <= 0) continue;
    let facteur = 1;
    for (let k = 0; k < 400; k += 1) {
      const retard = (2 * k + 1) * L.tau;
      if (retard > dt || Math.abs(facteur) < 1e-6) break;
      v += front.dE * L.Vi * (1 + L.GL) * facteur * rampe(dt - retard);
      facteur *= produit;
    }
  }
  return v;
}

/** Tension le long de la ligne, z de 0 (émetteur) à 1 (récepteur). */
function tensionLigne(L, Tb, t, z) {
  let v = L.Vdc;
  const produit = L.GL * L.GS;
  for (const front of frontsRs(L, Tb)) {
    const dt = t - front.t;
    if (dt <= 0) continue;
    let facteur = 1;
    for (let k = 0; k < 400; k += 1) {
      const aller = (2 * k + z) * L.tau;
      if (aller > dt || Math.abs(facteur) < 1e-6) break;
      v += front.dE * L.Vi * facteur * rampe(dt - aller);
      const retour = (2 * k + 2 - z) * L.tau;
      if (retour <= dt) v += front.dE * L.Vi * L.GL * facteur * rampe(dt - retour);
      facteur *= produit;
    }
  }
  return v;
}

/** Lecture au milieu de chaque bit, après le retard de propagation. */
function lectureRs(L, Tb) {
  return MOTIF.map((bit, j) => {
    const t = L.tau + (j + 0.5) * Tb;
    const v = tensionRecue(L, Tb, t);
    const s = bit ? 1 : -1;
    let etat = "juste";
    if (s * v <= -0.2) etat = "faux";
    else if (s * v < 0.2) etat = "indetermine";
    return { t, v, etat, bit };
  });
}

function reposRs(RT) {
  const Req = parallele(RS.RN, Number.isFinite(RT) ? RT : Infinity);
  return (RS.Vcc * Req) / (2 * RS.Rp + Req);
}

/* Modbus RTU */
const DEBITS_MB = [9600, 19200, 38400, 57600, 115200];

function tempsModbus(o) {
  const tcar = o.nc / o.D;
  const t35 = o.D > 19200 ? 1.75e-3 : 3.5 * tcar;
  const treq = 8 * tcar;
  const trep = (5 + 2 * o.N) * tcar;
  const Ttr = treq + trep + 2 * t35 + o.trep;
  const Tabs = (1 + o.r) * (treq + o.texp);
  const absents = o.absent && o.M >= 3 ? 1 : 0;
  const Tcyc = (o.M - absents) * Ttr + absents * Tabs;
  const utile = (o.M - absents) * 2 * o.N * tcar;
  return { tcar, t35, treq, trep, Ttr, Tabs, Tcyc, utile, absents };
}

/** Segments du chronogramme : [{esclave, debut, duree, genre}] */
function segmentsModbus(o) {
  const r = tempsModbus(o);
  const liste = [];
  let t = 0;
  for (let i = 1; i <= o.M; i += 1) {
    if (o.absent && o.M >= 3 && i === 3) {
      for (let k = 0; k <= o.r; k += 1) {
        liste.push({ esclave: i, debut: t, duree: r.treq, genre: "requete" });
        t += r.treq;
        liste.push({ esclave: i, debut: t, duree: o.texp, genre: "expiration" });
        t += o.texp;
      }
    } else {
      liste.push({ esclave: i, debut: t, duree: r.treq, genre: "requete" });
      t += r.treq;
      liste.push({ esclave: i, debut: t, duree: r.t35, genre: "silence" });
      t += r.t35;
      liste.push({ esclave: i, debut: t, duree: o.trep, genre: "traitement" });
      t += o.trep;
      liste.push({ esclave: i, debut: t, duree: r.trep, genre: "reponse" });
      t += r.trep;
      liste.push({ esclave: i, debut: t, duree: r.t35, genre: "silence" });
      t += r.t35;
    }
  }
  return { liste, total: t, r };
}

/* Ethernet commuté */
const ETH = { D: 100e6, Lmax: 1518 };

function latence(o) {
  const tf = (8 * (o.L + 20)) / ETH.D;
  const tfmax = (8 * (ETH.Lmax + 20)) / ETH.D;
  const th = (8 * 22) / ETH.D;
  const W = o.fond ? (o.priorite ? 1 : o.Q) * tfmax : 0;
  const Tmin = o.volee ? tf + (o.n - 1) * th + o.n * o.tc : o.n * (tf + o.tc);
  const Tmax = Tmin + o.n * W;
  const U = (o.n * 8 * (o.L + 20)) / (ETH.D * o.Tmaj);
  return { tf, tfmax, th, W, Tmin, Tmax, J: Tmax - Tmin, U };
}

/** Calendrier du trajet : pour chaque bond, attente, émission et traitement. */
function calendrierTrame(o, pire) {
  const r = latence(o);
  const bonds = [];
  let t = 0;
  for (let i = 1; i <= o.n; i += 1) {
    const attente = pire ? r.W : 0;
    const emission = o.volee && i < o.n ? r.th : r.tf;
    bonds.push({ i, debut: t, attente, emission, traitement: o.tc });
    t += attente + emission + o.tc;
  }
  return { bonds, total: t, r };
}
/* PHYSIQUE-FIN */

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

function rect(x, y, w, h, extra = "") {
  return '<rect x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(Math.max(0, w)) + '" height="' + f1(h) + '"' + extra + "/>";
}

/** Pas de graduation lisible pour une étendue donnée. */
function pasGraduation(etendue, cible = 6) {
  const brut = etendue / cible;
  const puissance = Math.pow(10, Math.floor(Math.log10(brut)));
  for (const m of [1, 2, 5, 10]) if (m * puissance >= brut) return m * puissance;
  return 10 * puissance;
}

/** Durée affichée dans l'unité la plus lisible. */
function duree(api, s) {
  const a = Math.abs(s);
  if (a >= 1) return dec(api, s, 3) + " s";
  if (a >= 1e-3) return dec(api, s * 1e3, a >= 0.1 ? 1 : 2) + " ms";
  if (a >= 1e-6) return dec(api, s * 1e6, a >= 1e-4 ? 1 : 2) + " µs";
  return dec(api, s * 1e9, 1) + " ns";
}

function debitTexte(api, D) {
  if (D >= 1e6) return dec(api, D / 1e6, D % 1e6 ? 1 : 0) + " Mbit/s";
  if (D >= 1e3) return dec(api, D / 1e3, D % 1e3 ? 1 : 0) + " kbit/s";
  return dec(api, D, 0) + " bit/s";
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

/* --------------------------------------------------------------------------
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireRs485(racine, api);
  construireModbus(racine, api);
  construireLatence(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-methodes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #i-echanges-tableau, #j-tableau"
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
    ["#d-partage-figure svg", 1.8],
    ["#e-rs485-figure svg", 2.0],
    ["#e-trame-figure svg", 2.0],
    ["#e-ethernet-figure svg", 1.8],
    ["#e-topologies-figure svg", 1.8],
    ["#f-schema-principal svg", 2.6],
    ["#h-cycle-figure svg", 2.0],
    ["#i-anneau-figure svg", 1.8],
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
      id: "ri-c1-hexa",
      titre: "Adresse en hexadécimal",
      niveau: "fondamental",
      enonce: "<p>Une trame Modbus porte l'adresse de départ $\\mathrm{0x00C8}$. Quelle est sa valeur décimale ?</p>",
      valeur: 0xc8,
      unite: "",
      tolerance: 0.001,
      chiffres: 1,
      libelleChamp: "Valeur décimale",
      etapes: [
        { texte: "$\\mathrm{0x00C8}$ : chiffres $0$, $0$, $C = 12$, $8$, de poids $16^3$, $16^2$, $16^1$, $16^0$." },
        { texte: "$12 \\times 16 + 8 = 192 + 8 = 200$.", note: "Dans une documentation, ce registre peut apparaître sous le numéro $40201$ : la convention $4xxxx$ compte à partir de $1$." },
      ],
      visuelCorrection: correctionEtapes(["0x00C8 = 0·16³ + 0·16² + 12·16 + 8", "      = 192 + 8 = 200"], "Conversion hexadécimal vers décimal."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ri-c2-caractere",
      titre: "Durée d'un caractère",
      niveau: "fondamental",
      enonce:
        "<p>Une liaison série transmet au format 8E1, un bit de départ, huit bits de données, un bit de parité et un bit d'arrêt, à $9600\\ \\mathrm{bit/s}$. Durée d'un caractère, en millisecondes ?</p>",
      valeur: (11 / 9600) * 1000,
      unite: "ms",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Durée $t_{car}$",
      etapes: [
        { texte: "Bits par caractère : $n_c = 1 + 8 + 1 + 1 = 11$." },
        { texte: "$t_{car} = n_c/D = 11/9600 = 1{,}146 \\times 10^{-3}\\ \\mathrm{s} = 1{,}146\\ \\mathrm{ms}$.", note: "On transmet donc environ $873$ octets par seconde, et non $1200$ comme le laisserait croire $9600/8$." },
      ],
      visuelCorrection: visuelCaractere,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ri-c3-impedance",
      titre: "Impédance caractéristique d'un câble",
      niveau: "fondamental",
      enonce:
        "<p>Un câble à paire torsadée a une inductance linéique $L = 0{,}60\\ \\mathrm{\\mu H/m}$ et une capacité linéique $C = 42\\ \\mathrm{pF/m}$. Impédance caractéristique $Z_0 = \\sqrt{L/C}$, en ohms ?</p>",
      valeur: Math.sqrt(0.6e-6 / 42e-12),
      unite: "Ω",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Impédance $Z_0$",
      etapes: [
        { texte: "$L/C = 0{,}60 \\times 10^{-6}/(42 \\times 10^{-12}) = 14\\,286\\ \\mathrm{\\Omega^2}$, car $\\mathrm{H/F} = \\mathrm{\\Omega^2}$." },
        { texte: "$Z_0 = \\sqrt{14\\,286} = 119{,}5\\ \\mathrm{\\Omega}$.", note: "C'est la valeur qui justifie les terminaisons de $120\\ \\mathrm{\\Omega}$. Vitesse : $1/\\sqrt{LC} = 1{,}99 \\times 10^8\\ \\mathrm{m/s}$." },
      ],
      visuelCorrection: correctionEtapes(["L/C = 0,60e-6 / 42e-12 = 14 286 Ω²", "Z0 = √14 286 = 119,5 Ω", "vp = 1/√(LC) = 1,99e8 m/s"], "Impédance caractéristique et vitesse de propagation."),
    })
  );
}

function visuelCaractere(conteneur, moteurApi) {
  const x0 = 60;
  const w = 56;
  const bits = [0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1];
  const pts = [[20, 60]];
  bits.forEach((b, i) => {
    const y = b ? 60 : 110;
    pts.push([x0 + i * w, pts[pts.length - 1][1]]);
    pts.push([x0 + i * w, y]);
    pts.push([x0 + (i + 1) * w, y]);
  });
  pts.push([x0 + 11 * w + 30, 60]);
  const noms = ["dép.", "b0", "b1", "b2", "b3", "b4", "b5", "b6", "b7", "par.", "arr."];
  let s = TRAITS + ' stroke-width="1" opacity="0.5">';
  for (let i = 0; i <= 11; i += 1) s += '<path d="M' + (x0 + i * w) + ' 40V130"/>';
  s += "</g>" + TRAITS + ' stroke-width="2.4"><path d="' + chemin(pts) + '"/></g>';
  s += ECRITS + noms.map((n, i) => texteC(x0 + i * w + w / 2, 150, n, ' font-size="11"')).join("");
  s += texte(20, 30, "repos à 1, bit de départ à 0, puis 8 données, parité, arrêt à 1") + texteC(x0 + 5.5 * w, 176, "11 bits × 104,2 µs = 1,146 ms") + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 190", s, "Un caractère 8E1 : onze bits de 104,2 µs à 9600 bit/s.");
}

/* --------------------------------------------------------------------------
   E. Réflexions sur une paire RS-485
   -------------------------------------------------------------------------- */

function construireRs485(racine, api) {
  const conteneur = racine.querySelector("#e-rs485-vivant");
  if (!conteneur) return;
  const XL0 = 120;
  const XL1 = 760;
  const YP = 86;
  const KP = 10;
  const XT0 = 120;
  const XT1 = 860;
  const YT = 300;
  const KT = 20;

  const svg = svgEl("svg", {
    viewBox: "0 0 900 440",
    role: "img",
    "aria-label": "Ligne RS-485 : tension le long du câble à l'instant affiché, et tension reçue en fonction du temps avec les instants d'échantillonnage",
  });
  svg.innerHTML =
    TRAITS + ' stroke-width="2"><rect x="20" y="138" width="80" height="44" rx="6"/><rect x="790" y="138" width="60" height="44" rx="6"/>' +
    '<path d="M100 150H760M100 170H760"/>' +
    '<path d="M110 150V153M110 167V170"/><rect x="105" y="153" width="10" height="14"/>' +
    '<path d="M' + XT0 + " " + YT + "H" + XT1 + "M" + XT0 + ' 205V395"/></g>' +
    TRAITS + ' stroke-width="1" stroke-dasharray="3 4" opacity="0.7"><path d="M' + XL0 + " " + YP + "H" + XL1 + '"/><path d="M885 30V170"/></g>' +
    rect(XT0, YT - 0.2 * KT, XT1 - XT0, 0.4 * KT, ' fill="currentColor" opacity="0.15" stroke="none"') +
    '<g data-role="terminaison"></g>' +
    TRAITS + ' stroke-width="2.4"><path data-role="profil" d=""/></g>' +
    TRAITS + ' stroke-width="1.6" stroke-dasharray="6 4"><path data-role="ideal" d=""/></g>' +
    TRAITS + ' stroke-width="2.2"><path data-role="recue" d=""/></g>' +
    TRAITS + ' stroke-width="1" opacity="0.6"><path data-role="echant" d=""/></g>' +
    '<g data-role="marques"></g>' +
    TRAITS + ' stroke-width="3"><path data-role="curseur" d=""/></g>' +
    ECRITS +
    texteC(60, 164, "émetteur", ' font-size="11"') + texteC(820, 164, "récepteur", ' font-size="10"') +
    texte(XL0, 24, "tension différentielle le long du câble, à l'instant affiché", ' font-size="11"') +
    texte(XL0 - 8, YP + 4, "0 V", ' font-size="10" text-anchor="end"') +
    texte(870, 22, "R_T", ' font-size="11"') + texte(876, 182, "20", ' font-size="10" text-anchor="end"') + texte(876, 36, "600", ' font-size="10" text-anchor="end"') +
    texte(XT0 - 8, YT - 2 * KT + 4, "+2 V", ' font-size="10" text-anchor="end"') + texte(XT0 - 8, YT + 2 * KT + 4, "-2 V", ' font-size="10" text-anchor="end"') +
    texte(XT0 + 6, 214, "V_D reçue (V)", ' font-size="11"') +
    '<g data-role="axe"></g><g data-role="instant"></g>' +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { RT: 120, termine: true, longueur: 200, iDebit: 1, zoom: false, fraction: 0 };

  const valeurs = api.sim.valeurs("#e-rs485-valeurs", [
    { id: "tau", libelle: "Retard de propagation τ et durée d'un bit", format: (v) => v },
    { id: "rapport", libelle: "Aller et retour rapporté au bit, 2τ/T_b", unite: "", decimales: 3 },
    { id: "gammas", libelle: "Coefficients Γ côté récepteur et côté émetteur", format: (v) => v },
    { id: "palier", libelle: "Premier palier rapporté à la valeur finale", format: (v) => v },
    { id: "lecture", libelle: "Lecture au milieu des huit bits", format: (v) => v },
    { id: "marge", libelle: "Marge minimale à l'échantillonnage", format: (v) => v },
    { id: "repos", libelle: "Tension de repos avec R_p = 680 Ω sous 5 V", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  let cache = null;

  function fenetre(L, Tb) {
    if (etat.zoom) return [Tb, Tb + Math.max(8 * L.tau, 0.6e-6)];
    return [0, 8 * Tb + L.tau];
  }

  function calculer() {
    const RT = etat.termine ? etat.RT : Infinity;
    const L = ligneRs(RT, etat.longueur);
    const D = DEBITS_RS[etat.iDebit];
    const Tb = 1 / D;
    const [a, b] = fenetre(L, Tb);
    cache = { L, Tb, a, b, D, RT };
  }

  function X(t) {
    return XT0 + ((t - cache.a) / (cache.b - cache.a)) * (XT1 - XT0);
  }

  function Y(v) {
    return YT - Math.max(-4.6, Math.min(4.6, v)) * KT;
  }

  function rendreCourbes() {
    calculer();
    const { L, Tb, a, b } = cache;
    const pts = [];
    const N = 700;
    for (let i = 0; i <= N; i += 1) {
      const t = a + ((b - a) * i) / N;
      pts.push([X(t), Y(tensionRecue(L, Tb, t))]);
    }
    role("recue").setAttribute("d", chemin(pts));
    /* Tension idéale : niveau final du bit, retardé de τ. */
    const ideal = [];
    let precedent = null;
    for (let i = 0; i <= N; i += 1) {
      const t = a + ((b - a) * i) / N;
      const j = Math.floor((t - L.tau) / Tb);
      const bit = j < 0 ? 1 : j >= MOTIF.length ? MOTIF[MOTIF.length - 1] : MOTIF[j];
      const v = (bit ? 1 : -1) * L.Vdc;
      if (precedent !== null && v !== precedent) ideal.push([X(t), Y(precedent)]);
      ideal.push([X(t), Y(v)]);
      precedent = v;
    }
    role("ideal").setAttribute("d", chemin(ideal));
    const lecture = lectureRs(L, Tb);
    let ech = "";
    let marques = "";
    for (const m of lecture) {
      if (m.t < a || m.t > b) continue;
      ech += "M" + f1(X(m.t)) + " 205V395";
      const x = X(m.t);
      const y = Y(m.v);
      if (m.etat === "juste") marques += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="5" fill="currentColor"/>';
      else if (m.etat === "faux") marques += TRAITS + ' stroke-width="2.6"><path d="M' + f1(x - 6) + " " + f1(y - 6) + "L" + f1(x + 6) + " " + f1(y + 6) + "M" + f1(x + 6) + " " + f1(y - 6) + "L" + f1(x - 6) + " " + f1(y + 6) + '"/></g>';
      else marques += TRAITS + ' stroke-width="2"><circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="6"/></g>';
    }
    role("echant").setAttribute("d", ech);
    role("marques").innerHTML = marques;
    /* Graduations de temps. */
    const pas = pasGraduation(b - a);
    let axe = TRAITS + ' stroke-width="1.2">';
    let ecrits = "";
    for (let t = Math.ceil(a / pas) * pas; t <= b + 1e-15; t += pas) {
      axe += '<path d="M' + f1(X(t)) + " " + (YT - 4) + "V" + (YT + 4) + '"/>';
      ecrits += texteC(X(t), 412, duree(api, t), ' font-size="10"');
    }
    axe += "</g>";
    role("axe").innerHTML = axe + ecrits + texte(XT1 - 4, 430, "t, depuis le premier bit émis", ' font-size="10" text-anchor="end"');
    /* Terminaison dessinée. */
    role("terminaison").innerHTML = etat.termine
      ? TRAITS + ' stroke-width="2"><path d="M775 150V153M775 167V170"/><rect x="770" y="153" width="10" height="14"/></g>' +
        ECRITS + texteC(775, 196, "R_T = " + dec(api, etat.RT, 0) + " Ω", ' font-size="11"') + "</g>"
      : ECRITS + texteC(775, 196, "ligne ouverte", ' font-size="11"') + "</g>";
    /* Panneau. */
    const juste = lecture.filter((m) => m.etat === "juste").length;
    const faux = lecture.filter((m) => m.etat === "faux").length;
    const marge = Math.min(...lecture.map((m) => ((m.bit ? 1 : -1) * m.v) / L.Vdc));
    const palier = (L.Vi * (1 + L.GL)) / (Number.isFinite(cache.RT) ? cache.RT / (cache.RT + L.RS_eq) : 1);
    if (valeurs) {
      valeurs.maj({
        tau: duree(api, L.tau) + " ; " + duree(api, Tb) + " à " + debitTexte(api, cache.D),
        rapport: (2 * L.tau) / Tb,
        gammas: "Γ_L = " + dec(api, L.GL, 3) + " ; Γ_S = " + dec(api, L.GS, 3),
        palier: dec(api, palier, 2) + " fois",
        lecture:
          juste === 8
            ? "huit bits lus correctement"
            : faux + " bit" + (faux > 1 ? "s" : "") + " faux, " + (8 - juste - faux) + " indéterminé" + (8 - juste - faux > 1 ? "s" : ""),
        marge: dec(api, marge * 100, 0) + " % de la valeur finale",
        repos: dec(api, reposRs(cache.RT) * 1000, 0) + " mV" + (reposRs(cache.RT) >= 0.2 ? ", au-dessus du seuil" : ", sous le seuil de 200 mV"),
      });
    }
    rendreInstant();
  }

  function rendreInstant() {
    if (!cache) return;
    const { L, Tb, a, b } = cache;
    const t = a + etat.fraction * (b - a);
    const pts = [];
    for (let i = 0; i <= 120; i += 1) {
      const z = i / 120;
      pts.push([XL0 + z * (XL1 - XL0), YP - Math.max(-4.6, Math.min(4.6, tensionLigne(L, Tb, t, z))) * KP]);
    }
    role("profil").setAttribute("d", chemin(pts));
    role("curseur").setAttribute("d", "M" + f1(X(t)) + " 205V395");
    role("instant").innerHTML = texte(XL1, 24, "t = " + duree(api, t), ' font-size="11" text-anchor="end"');
  }

  rangeeBoutons(racine.querySelector("#e-rs485-boutons"), [
    {
      libelle: "Terminaison côté récepteur",
      bascule: true,
      actif: true,
      action: (actif) => {
        etat.termine = actif;
        rendreCourbes();
      },
    },
    {
      libelle: "Zoom sur le premier front montant",
      bascule: true,
      actif: false,
      action: (actif) => {
        etat.zoom = actif;
        rendreCourbes();
      },
    },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-rs485-curseurs",
    [
      { id: "longueur", libelle: "Longueur du câble $\\ell$", min: 10, max: 1200, pas: 10, valeur: 200, format: (v) => dec(api, v, 0) + " m" },
      { id: "debit", libelle: "Débit $D$", min: 0, max: DEBITS_RS.length - 1, pas: 1, valeur: 1, format: (v) => debitTexte(api, DEBITS_RS[Math.round(v)]) },
    ],
    (lues) => {
      etat.longueur = lues.longueur;
      etat.iDebit = Math.round(lues.debit);
      rendreCourbes();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#e-rs485-lecteur", {
    de: 0,
    a: 1,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Temps simulé sur la fenêtre affichée",
    rappel: (valeur) => {
      etat.fraction = valeur;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: 885, y: 170 },
    a: { x: 885, y: 30 },
    min: 20,
    max: 600,
    pas: 5,
    valeur: 120,
    libelle: "Résistance de terminaison R_T",
    format: (v) => dec(api, v, 0) + " Ω",
    rappel: (mesure) => {
      etat.RT = mesure.valeur;
      rendreCourbes();
    },
  });
  if (poignee) ressources.push(poignee);
  rendreCourbes();
}

/* --------------------------------------------------------------------------
   E. Chronogramme de scrutation Modbus RTU
   -------------------------------------------------------------------------- */

function construireModbus(racine, api) {
  const conteneur = racine.querySelector("#e-modbus-vivant");
  if (!conteneur) return;
  const X0 = 110;
  const X1 = 880;
  const Y0 = 60;
  const H = 22;

  const svg = svgEl("svg", { viewBox: "0 0 900 300", role: "img", "aria-label": "Chronogramme d'un cycle de scrutation Modbus RTU, une ligne par esclave" });
  svg.innerHTML =
    "<defs>" + hachures("mb-hach") + "</defs>" +
    '<g data-role="segments"></g>' +
    TRAITS + ' stroke-width="3"><path data-role="curseur" d=""/></g>' +
    ECRITS + '<g data-role="ecrits"></g><g data-role="instant"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { iDebit: 1, N: 20, M: 8, trep: 8, texp: 100, r: 1, absent: false, n8: false, fraction: 0 };
  let plan = null;

  const valeurs = api.sim.valeurs("#e-modbus-valeurs", [
    { id: "tcar", libelle: "Caractère t_car et silence t_3,5", format: (v) => v },
    { id: "ttr", libelle: "Transaction d'un esclave présent T_tr", format: (v) => v },
    { id: "tabs", libelle: "Coût d'un esclave absent", format: (v) => v },
    { id: "tcyc", libelle: "Cycle de scrutation T_cyc", format: (v) => v },
    { id: "freq", libelle: "Rafraîchissements de chaque donnée", unite: "par seconde", decimales: 2 },
    { id: "utile", libelle: "Part du cycle occupée par les données utiles", unite: "%", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function options() {
    return {
      nc: etat.n8 ? 10 : 11,
      D: DEBITS_MB[etat.iDebit],
      N: etat.N,
      M: etat.M,
      trep: etat.trep / 1000,
      texp: etat.texp / 1000,
      r: etat.r,
      absent: etat.absent,
    };
  }

  function X(t) {
    return X0 + (t / plan.total) * (X1 - X0);
  }

  function rendre() {
    plan = segmentsModbus(options());
    const hauteur = Y0 + etat.M * H + 46;
    svg.setAttribute("viewBox", "0 0 900 " + hauteur);
    let fonds = "";
    let traits = TRAITS + ' stroke-width="1.4">';
    let tirets = TRAITS + ' stroke-width="1.6" stroke-dasharray="5 4">';
    for (const s of plan.liste) {
      const y = Y0 + (s.esclave - 1) * H;
      const x = X(s.debut);
      const w = Math.max(0.8, X(s.debut + s.duree) - x);
      if (s.genre === "requete") {
        fonds += rect(x, y, w, 16, ' fill="currentColor" opacity="0.6" stroke="none"');
        traits += rect(x, y, w, 16);
      } else if (s.genre === "traitement") {
        fonds += rect(x, y, w, 16, ' fill="url(#mb-hach)" stroke="none"');
        traits += rect(x, y, w, 16);
      } else if (s.genre === "reponse") {
        fonds += rect(x, y, w, 16, ' fill="currentColor" opacity="0.18" stroke="none"');
        traits += rect(x, y, w, 16);
      } else if (s.genre === "expiration") {
        tirets += rect(x, y + 2, w, 12);
      }
    }
    traits += '<path d="M' + X0 + " " + (Y0 + etat.M * H + 2) + "H" + X1 + '"/>';
    const pas = pasGraduation(plan.total, 8);
    let ecrits = "";
    for (let t = 0; t <= plan.total + 1e-12; t += pas) {
      traits += '<path d="M' + f1(X(t)) + " " + (Y0 + etat.M * H - 2) + "V" + (Y0 + etat.M * H + 6) + '"/>';
      ecrits += texteC(X(t), Y0 + etat.M * H + 20, dec(api, t * 1000, pas < 1e-3 ? 1 : 0), ' font-size="10"');
    }
    traits += "</g>";
    tirets += "</g>";
    for (let i = 1; i <= etat.M; i += 1) {
      ecrits += texte(16, Y0 + (i - 1) * H + 12, "esclave " + i + (etat.absent && etat.M >= 3 && i === 3 ? ", absent" : ""), ' font-size="10"');
    }
    ecrits += texte(X1, Y0 + etat.M * H + 38, "t en ms depuis le début du cycle", ' font-size="10" text-anchor="end"');
    role("segments").innerHTML = fonds + traits + tirets;
    role("ecrits").innerHTML = ecrits;
    const r = plan.r;
    if (valeurs) {
      valeurs.maj({
        tcar: duree(api, r.tcar) + " ; " + duree(api, r.t35),
        ttr: duree(api, r.Ttr),
        tabs: duree(api, r.Tabs) + " pour " + (etat.r + 1) + " tentative" + (etat.r ? "s" : ""),
        tcyc: duree(api, plan.total),
        freq: 1 / plan.total,
        utile: (100 * r.utile) / plan.total,
      });
    }
    rendreInstant();
  }

  function rendreInstant() {
    if (!plan) return;
    const t = etat.fraction * plan.total;
    role("curseur").setAttribute("d", "M" + f1(X(t)) + " " + (Y0 - 8) + "V" + (Y0 + etat.M * H + 2));
    const s = plan.liste.find((seg) => t >= seg.debut && t < seg.debut + seg.duree) || plan.liste[plan.liste.length - 1];
    const phrases = {
      requete: "le maître émet sa requête vers l'esclave " + s.esclave,
      silence: "silence sur le bus, délimitation de trame",
      traitement: "bus muet : l'esclave " + s.esclave + " prépare sa réponse",
      reponse: "l'esclave " + s.esclave + " émet sa réponse",
      expiration: "bus muet : le maître attend l'esclave " + s.esclave + " jusqu'à l'expiration",
    };
    role("instant").innerHTML = texte(16, 30, "t = " + dec(api, t * 1000, 1) + " ms : " + phrases[s.genre], ' font-size="12"');
  }

  rangeeBoutons(racine.querySelector("#e-modbus-boutons"), [
    { libelle: "Esclave 3 absent", bascule: true, actif: false, action: (actif) => { etat.absent = actif; rendre(); } },
    { libelle: "Format sans parité, 8N1 sur 10 bits", bascule: true, actif: false, action: (actif) => { etat.n8 = actif; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-modbus-curseurs",
    [
      { id: "debit", libelle: "Débit $D$", min: 0, max: DEBITS_MB.length - 1, pas: 1, valeur: 1, format: (v) => debitTexte(api, DEBITS_MB[Math.round(v)]) },
      { id: "N", libelle: "Registres lus par esclave $N$", min: 1, max: 60, pas: 1, valeur: 20, format: (v) => dec(api, v, 0) },
      { id: "M", libelle: "Nombre d'esclaves $M$", min: 1, max: 16, pas: 1, valeur: 8, format: (v) => dec(api, v, 0) },
      { id: "trep", libelle: "Temps de réponse $t_{rep}$", min: 1, max: 50, pas: 1, valeur: 8, format: (v) => dec(api, v, 0) + " ms" },
      { id: "texp", libelle: "Délai d'expiration $t_{exp}$", min: 20, max: 500, pas: 10, valeur: 100, format: (v) => dec(api, v, 0) + " ms" },
      { id: "r", libelle: "Répétitions $r$", min: 0, max: 3, pas: 1, valeur: 1, format: (v) => dec(api, v, 0) },
    ],
    (lues) => {
      etat.iDebit = Math.round(lues.debit);
      etat.N = Math.round(lues.N);
      etat.M = Math.round(lues.M);
      etat.trep = lues.trep;
      etat.texp = lues.texp;
      etat.r = Math.round(lues.r);
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#e-modbus-lecteur", {
    de: 0,
    a: 1,
    duree: 12,
    boucle: true,
    auto: false,
    libelle: "Instant dans le cycle de scrutation",
    rappel: (valeur) => {
      etat.fraction = valeur;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Latence d'une trame temps réel dans une ligne de commutateurs
   -------------------------------------------------------------------------- */

function construireLatence(racine, api) {
  const conteneur = racine.querySelector("#e-latence-vivant");
  if (!conteneur) return;
  const C = (i) => (i === 0 ? 44 : 110 + (i - 1) * 68);
  const YD = 90;
  const TX0 = 60;
  const TX1 = 880;
  const TY = 220;

  let boites = TRAITS + ' stroke-width="2"><rect x="14" y="' + (YD - 20) + '" width="60" height="40" rx="6"/>';
  let noms = texteC(44, YD + 5, "API", ' font-weight="600"');
  for (let i = 1; i <= 12; i += 1) {
    boites += '<rect data-boite="' + i + '" x="' + f1(C(i) - 22) + '" y="' + (YD - 16) + '" width="44" height="32" rx="5"/>';
    boites += '<path d="M' + f1(C(i - 1) + (i === 1 ? 30 : 22)) + " " + YD + "H" + f1(C(i) - 22) + '"/>';
    noms += texteC(C(i), YD + 5, String(i), ' font-size="11"');
  }
  boites += "</g>";

  const svg = svgEl("svg", { viewBox: "0 0 900 330", role: "img", "aria-label": "Trajet d'une trame temps réel de l'automate vers un équipement d'une ligne, et décomposition de sa latence" });
  svg.innerHTML =
    "<defs>" + hachures("lt-hach") + "</defs>" +
    '<rect data-role="dest" x="0" y="0" width="0" height="0" fill="currentColor" opacity="0.18" stroke="none"/>' +
    boites +
    TRAITS + ' stroke-width="1" stroke-dasharray="3 4" opacity="0.7"><path d="M' + C(1) + " 140H" + C(12) + '"/></g>' +
    TRAITS + ' stroke-width="1.6" stroke-dasharray="6 4"><rect data-role="fond" x="0" y="0" width="0" height="0"/></g>' +
    '<rect data-role="trame" x="0" y="0" width="14" height="12" fill="currentColor" stroke="none"/>' +
    '<g data-role="barre"></g>' +
    TRAITS + ' stroke-width="3"><path data-role="curseur" d=""/></g>' +
    ECRITS + noms + texte(C(1) - 22, 166, "glisser le point sur la ligne pointillée pour choisir le destinataire", ' font-size="11"') +
    '<g data-role="ecrits"></g><g data-role="instant"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { n: 6, L: 68, tc: 3, Q: 4, Tmaj: 2, priorite: true, fond: true, volee: false, pire: true, fraction: 0 };
  let plan = null;

  const valeurs = api.sim.valeurs("#e-latence-valeurs", [
    { id: "tf", libelle: "Occupation d'un lien t_f et trame de fond maximale", format: (v) => v },
    { id: "tmin", libelle: "Latence au mieux T_min", format: (v) => v },
    { id: "tmax", libelle: "Latence au pire T_max", format: (v) => v },
    { id: "gigue", libelle: "Gigue J", format: (v) => v },
    { id: "charge", libelle: "Charge du port de l'automate, une trame par équipement et par période", unite: "%", decimales: 2 },
    { id: "verdict", libelle: "Comparaison à la période et surveillance 3 T_maj", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function options() {
    return { L: etat.L, tc: etat.tc * 1e-6, Q: etat.Q, Tmaj: etat.Tmaj * 1e-3, n: etat.n, fond: etat.fond, priorite: etat.priorite, volee: etat.volee };
  }

  function rendre() {
    const o = options();
    plan = calendrierTrame(o, etat.pire);
    const r = plan.r;
    const echelle = Math.max(latence(o).Tmax, 1e-6);
    const X = (t) => TX0 + (t / echelle) * (TX1 - TX0);
    let fonds = "";
    let traits = TRAITS + ' stroke-width="1.2">';
    for (const b of plan.bonds) {
      let x = X(b.debut);
      if (b.attente > 0) {
        const w = X(b.debut + b.attente) - x;
        fonds += rect(x, TY, w, 22, ' fill="url(#lt-hach)" stroke="none"');
        traits += rect(x, TY, w, 22);
        x += w;
      }
      const we = X(b.debut + b.attente + b.emission) - x;
      fonds += rect(x, TY, we, 22, ' fill="currentColor" opacity="0.6" stroke="none"');
      traits += rect(x, TY, we, 22);
      x += we;
      const wt = X(b.debut + b.attente + b.emission + b.traitement) - x;
      fonds += rect(x, TY, wt, 22, ' fill="currentColor" opacity="0.15" stroke="none"');
      traits += rect(x, TY, wt, 22);
    }
    const pas = pasGraduation(echelle, 8);
    let ecrits = "";
    traits += '<path d="M' + TX0 + " " + (TY + 30) + "H" + TX1 + '"/>';
    for (let t = 0; t <= echelle + 1e-12; t += pas) {
      traits += '<path d="M' + f1(X(t)) + " " + (TY + 26) + "V" + (TY + 34) + '"/>';
      ecrits += texteC(X(t), TY + 48, dec(api, t * 1e6, pas < 1e-6 ? 1 : 0), ' font-size="10"');
    }
    if (o.Tmaj <= echelle) {
      traits += '<path d="M' + f1(X(o.Tmaj)) + " " + (TY - 12) + "V" + (TY + 30) + '" stroke-dasharray="5 4"/>';
      ecrits += texte(X(o.Tmaj) - 4, TY - 16, "période T_maj", ' font-size="10" text-anchor="end"');
    } else {
      ecrits += texte(TX1, TY - 16, "période T_maj = " + dec(api, etat.Tmaj, 2) + " ms, hors d'échelle", ' font-size="10" text-anchor="end"');
    }
    ecrits += texte(TX0, TY - 16, etat.pire ? "trajet au pire cas" : "trajet au mieux", ' font-size="11" font-weight="600"');
    ecrits += texte(TX1, TY + 66, "t en µs depuis l'émission par l'automate", ' font-size="10" text-anchor="end"');
    traits += "</g>";
    role("barre").innerHTML = fonds + traits;
    role("ecrits").innerHTML = ecrits;
    const dest = role("dest");
    dest.setAttribute("x", f1(C(etat.n) - 26));
    dest.setAttribute("y", String(YD - 20));
    dest.setAttribute("width", "52");
    dest.setAttribute("height", "40");
    plan.X = X;
    const l = latence(o);
    if (valeurs) {
      const marge = l.Tmax <= o.Tmaj;
      valeurs.maj({
        tf: duree(api, l.tf) + " ; " + duree(api, l.tfmax),
        tmin: duree(api, l.Tmin),
        tmax: duree(api, l.Tmax),
        gigue: duree(api, l.J),
        charge: 100 * l.U,
        verdict: (marge ? "T_max inférieure à la période" : "T_max dépasse la période : données en retard") + " ; T_wd = " + dec(api, 3 * etat.Tmaj, 2) + " ms",
      });
    }
    rendreInstant();
  }

  function rendreInstant() {
    if (!plan) return;
    const t = etat.fraction * plan.total;
    role("curseur").setAttribute("d", "M" + f1(plan.X(t)) + " " + (TY - 6) + "V" + (TY + 30));
    let x = C(0) + 30;
    let phrase = "trame arrivée à l'équipement " + etat.n;
    const fond = role("fond");
    fond.setAttribute("width", "0");
    fond.setAttribute("height", "0");
    for (const b of plan.bonds) {
      const t1 = b.debut + b.attente;
      const t2 = t1 + b.emission;
      const t3 = t2 + b.traitement;
      const xa = C(b.i - 1) + (b.i === 1 ? 30 : 22);
      const xb = C(b.i) - 22;
      if (t < b.debut) break;
      if (t < t1) {
        x = xa - 14;
        phrase = "bond " + b.i + " : attente, une trame de fond occupe le port de sortie";
        fond.setAttribute("x", f1(xa - 2));
        fond.setAttribute("y", String(YD - 48));
        fond.setAttribute("width", f1(xb - xa + 30));
        fond.setAttribute("height", "12");
        break;
      }
      if (t < t2) {
        x = xa + ((t - t1) / b.emission) * (xb - xa) - 7;
        phrase = "bond " + b.i + " : émission sur le lien";
        break;
      }
      if (t < t3) {
        x = C(b.i) - 7;
        phrase = "bond " + b.i + " : traitement dans le commutateur de l'équipement " + b.i;
        break;
      }
      x = C(b.i) - 7;
    }
    const trame = role("trame");
    trame.setAttribute("x", f1(x));
    trame.setAttribute("y", String(YD - 30));
    role("instant").innerHTML = texte(TX0, 182, "t = " + dec(api, t * 1e6, 2) + " µs : " + phrase, ' font-size="12"');
  }

  rangeeBoutons(racine.querySelector("#e-latence-boutons"), [
    { libelle: "Priorité des trames temps réel", bascule: true, actif: true, action: (actif) => { etat.priorite = actif; rendre(); } },
    { libelle: "Trafic de fond", bascule: true, actif: true, action: (actif) => { etat.fond = actif; rendre(); } },
    { libelle: "Commutation à la volée", bascule: true, actif: false, action: (actif) => { etat.volee = actif; rendre(); } },
    { libelle: "Rejouer le pire cas", bascule: true, actif: true, action: (actif) => { etat.pire = actif; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-latence-curseurs",
    [
      { id: "L", libelle: "Longueur de la trame temps réel $L_t$", min: 64, max: 1518, pas: 2, valeur: 68, format: (v) => dec(api, v, 0) + " octets" },
      { id: "tc", libelle: "Traitement par commutateur $t_c$", min: 1, max: 10, pas: 0.5, valeur: 3, unite: "µs", chiffres: 1 },
      { id: "Q", libelle: "Trames de fond en file sans priorité $Q$", min: 1, max: 8, pas: 1, valeur: 4, format: (v) => dec(api, v, 0) },
      { id: "Tmaj", libelle: "Période de mise à jour $T_{maj}$", min: 0.25, max: 8, pas: 0.25, valeur: 2, unite: "ms", chiffres: 2 },
    ],
    (lues) => {
      etat.L = Math.round(lues.L);
      etat.tc = lues.tc;
      etat.Q = Math.round(lues.Q);
      etat.Tmaj = lues.Tmaj;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#e-latence-lecteur", {
    de: 0,
    a: 1,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Trajet de la trame, temps ralenti",
    rappel: (valeur) => {
      etat.fraction = valeur;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: C(1), y: 140 },
    a: { x: C(12), y: 140 },
    min: 1,
    max: 12,
    pas: 1,
    valeur: 6,
    libelle: "Équipement destinataire",
    format: (v) => "équipement " + Math.round(v),
    rappel: (mesure) => {
      etat.n = Math.round(mesure.valeur);
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

function visuelK1(conteneur, moteurApi) {
  const k = 15;
  const x0 = 40;
  const seg = [
    ["requête", 9.167, "plein"],
    ["silence", 4.01, "vide"],
    ["t_rep", 10, "hach"],
    ["réponse", 14.896, "clair"],
    ["silence", 4.01, "vide"],
  ];
  let fonds = "";
  let traits = TRAITS + ' stroke-width="1.6">';
  let ecrits = ECRITS;
  let x = x0;
  for (const [nom, d, genre] of seg) {
    const w = d * k;
    if (genre === "plein") fonds += rect(x, 50, w, 30, ' fill="currentColor" opacity="0.6" stroke="none"');
    if (genre === "clair") fonds += rect(x, 50, w, 30, ' fill="currentColor" opacity="0.18" stroke="none"');
    if (genre === "hach") fonds += rect(x, 50, w, 30, ' fill="url(#k1-hach)" stroke="none"');
    traits += rect(x, 50, w, 30);
    ecrits += texteC(x + w / 2, 100, nom, ' font-size="10"') + texteC(x + w / 2, 116, dec(moteurApi, d, 2) + " ms", ' font-size="10"');
    x += w;
  }
  traits += '<path d="M' + x0 + " 140H" + f1(x) + '"/><path d="M' + x0 + ' 134V146"/><path d="M' + f1(x) + ' 134V146"/></g>';
  ecrits += texteC((x0 + x) / 2, 162, "T_tr = 9,17 + 14,90 + 2 × 4,01 + 10 = 42,08 ms") + texte(x0, 30, "8 octets de requête, 13 octets de réponse, t_car = 1,146 ms") + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 720 180", "<defs>" + hachures("k1-hach") + "</defs>" + fonds + traits + ecrits, "Transaction Modbus RTU à 9600 bit/s : requête, silence, traitement, réponse, silence.");
}

function visuelK3(conteneur, moteurApi) {
  let s = TRAITS + ' stroke-width="2">';
  s += '<path d="M120 30V50"/><rect x="112" y="50" width="16" height="44"/><path d="M120 94V120H300"/>';
  s += '<path d="M300 120V136"/><rect x="292" y="136" width="16" height="40"/><path d="M300 176V196"/>';
  s += '<path d="M120 196H300M120 196V222"/><rect x="112" y="222" width="16" height="44"/><path d="M120 266V286"/>';
  s += '<path d="M108 286H132M112 292H128M116 298H124"/></g>';
  s += TRAITS + ' stroke-width="1.6"><path d="M330 192V124" marker-end="url(#k3-m)"/></g>';
  s += ECRITS + texte(100, 24, "+5 V") + texte(138, 76, "R_p") + texte(284, 160, "R_eq = 60 Ω", ' text-anchor="end"') + texte(138, 248, "R_p") + texte(340, 162, "V_D");
  s += texte(420, 100, "V_D = 5 × 60 / (2 R_p + 60) ≥ 0,2 V") + texte(420, 126, "2 R_p + 60 ≤ 1500 Ω") + texte(420, 152, "R_p ≤ 720 Ω") + texte(420, 178, "valeur normalisée retenue : 680 Ω ou moins");
  s += texte(420, 214, "R_eq : deux terminaisons de 120 Ω en parallèle") + texte(120, 314, "0 V") + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 760 330", "<defs>" + marqueur("k3-m") + "</defs>" + s, "Pont diviseur de polarisation : R_p, terminaisons équivalentes, R_p.");
}


function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ri-k1-transaction",
      titre: "Durée d'une transaction Modbus RTU",
      niveau: "fondamental",
      enonce:
        "<p>Un maître Modbus RTU lit $4$ registres de maintien dans un régulateur, à $9600\\ \\mathrm{bit/s}$ au format 8E1. Le régulateur répond après $t_{rep} = 10\\ \\mathrm{ms}$. Durée de la transaction complète, silences de $3{,}5$ caractères compris, en millisecondes ?</p>",
      valeur: (8 + 13) * (11 / 9600) * 1000 + 2 * 3.5 * (11 / 9600) * 1000 + 10,
      unite: "ms",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Durée $T_{tr}$",
      etapes: [
        { texte: "$t_{car} = 11/9600 = 1{,}146\\ \\mathrm{ms}$ ; $t_{3,5} = 3{,}5 \\times 1{,}146 = 4{,}010\\ \\mathrm{ms}$, car $D \\le 19\\,200\\ \\mathrm{bit/s}$." },
        { texte: "Requête : $8$ octets, soit $9{,}167\\ \\mathrm{ms}$. Réponse : $5 + 2 \\times 4 = 13$ octets, soit $14{,}896\\ \\mathrm{ms}$." },
        { texte: "$T_{tr} = 9{,}167 + 14{,}896 + 2 \\times 4{,}010 + 10 = 42{,}08\\ \\mathrm{ms}$.", note: "Contrôle : $21$ octets transmis à environ $873$ octets par seconde font $24\\ \\mathrm{ms}$, auxquels s'ajoutent $8\\ \\mathrm{ms}$ de silences et $10\\ \\mathrm{ms}$ de traitement." },
      ],
      visuelCorrection: visuelK1,
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "ri-k2-decodage",
      titre: "Décoder une requête",
      niveau: "fondamental",
      enonce: "<p>Un analyseur relève sur un bus RTU la trame $\\mathrm{0A\\ 04\\ 00\\ 00\\ 00\\ 02\\ 70\\ B0}$. Que demande le maître ?</p>",
      options: [
        { texte: "À l'esclave $10$, de lire $2$ registres d'entrée à partir de l'adresse $0$, par exemple une grandeur réelle sur $32$ bits", juste: true },
        { texte: "À l'esclave $4$, d'écrire la valeur $2$ dans le registre $10$" },
        { texte: "À l'esclave $10$, de lire $4$ bits d'entrée à partir de l'adresse $2$" },
        { texte: "À tous les esclaves, de lire le registre $\\mathrm{0x70B0}$" },
      ],
      etapes: [
        { texte: "Adresse $\\mathrm{0x0A} = 10$ ; fonction $04$ : lecture de registres d'entrée." },
        { texte: "Adresse de départ $\\mathrm{0x0000} = 0$, quantité $\\mathrm{0x0002} = 2$ registres, soit $32$ bits." },
        { texte: "$\\mathrm{70\\ B0}$ : CRC, octet de poids faible en premier.", note: "La réponse attendue compte $5 + 4 = 9$ octets ; l'ordre des deux mots du réel est à vérifier dans la documentation de l'esclave." },
      ],
      visuelCorrection: correctionEtapes(
        ["0A : esclave 10", "04 : lire des registres d'entrée", "00 00 : adresse de départ 0", "00 02 : deux registres, 32 bits", "70 B0 : CRC, poids faible d'abord"],
        "Décodage champ par champ."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ri-k3-polarisation",
      titre: "Dimensionner la polarisation",
      niveau: "intermédiaire",
      enonce:
        "<p>Un bus RS-485 porte deux terminaisons de $120\\ \\mathrm{\\Omega}$. La polarisation est alimentée sous $5\\ \\mathrm{V}$ par deux résistances $R_p$ égales. Valeur maximale de $R_p$ qui garantit $V_{D,\\mathrm{repos}} \\geq 200\\ \\mathrm{mV}$, en ohms ?</p>",
      valeur: 720,
      unite: "Ω",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Résistance $R_{p,max}$",
      etapes: [
        { texte: "$R_{eq} = 120 \\parallel 120 = 60\\ \\mathrm{\\Omega}$." },
        { texte: "$5 \\times 60/(2R_p + 60) \\geq 0{,}2$, donc $2R_p + 60 \\leq 1500$." },
        { texte: "$R_p \\leq 720\\ \\mathrm{\\Omega}$.", note: "Avec $680\\ \\mathrm{\\Omega}$, la marge n'est que de $11\\ \\mathrm{mV}$ ; une troisième terminaison la ferait disparaître. La charge des récepteurs, négligée ici, réduit encore un peu $R_{eq}$." },
      ],
      visuelCorrection: visuelK3,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ri-k4-charge",
      titre: "Charge d'un lien Profinet",
      niveau: "intermédiaire",
      enonce:
        "<p>Un automate échange à $T_{maj} = 2\\ \\mathrm{ms}$ avec $12$ équipements. Chaque trame de sortie mesure $L_t = 80$ octets. Charge du port de l'automate dans le sens des sorties, à $100\\ \\mathrm{Mbit/s}$, en pour cent ?</p>",
      valeur: (12 * 8 * 100 * 100) / (100e6 * 2e-3),
      unite: "%",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Charge $U$",
      etapes: [
        { texte: "Occupation par trame : $L_t + 20 = 100$ octets, soit $800$ bits et $t_f = 8\\ \\mathrm{\\mu s}$." },
        { texte: "Par période : $12 \\times 8 = 96\\ \\mathrm{\\mu s}$ sur $2000\\ \\mathrm{\\mu s}$." },
        { texte: "$U = 96/2000 = 4{,}8\\ \\%$.", note: "La bande passante n'est presque jamais la limite d'un réseau de commande ; ce sont l'attente dans les files et la profondeur de la ligne qui fixent le pire cas." },
      ],
      visuelCorrection: correctionEtapes(["t_f = 8 × (80 + 20) / 100e6 = 8 µs", "12 trames : 96 µs par période de 2000 µs", "U = 96 / 2000 = 4,8 %"], "Charge du port de l'automate."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "ri-k5-latence",
      titre: "Latence au pire d'une ligne profonde",
      niveau: "avancé",
      enonce:
        "<p>Une trame temps réel de $L_t = 80$ octets traverse $8$ liens d'une ligne d'équipements à commutateur intégré, en stockage puis retransmission, à $100\\ \\mathrm{Mbit/s}$, avec $t_c = 3\\ \\mathrm{\\mu s}$ par commutateur. Les trames temps réel sont prioritaires, mais le réseau transporte aussi des trames de $1518$ octets. Latence au pire, en microsecondes ? La période de $1\\ \\mathrm{ms}$ est-elle tenue ?</p>",
      valeur: 8 * (8 + 3 + 123.04),
      unite: "µs",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Latence $T_{max}$",
      etapes: [
        { texte: "$t_f = 8 \\times 100/10^8 = 8\\ \\mathrm{\\mu s}$ ; $W = t_{f,max} = 8 \\times 1538/10^8 = 123{,}04\\ \\mathrm{\\mu s}$." },
        { texte: "Par bond : $8 + 3 + 123{,}04 = 134{,}04\\ \\mathrm{\\mu s}$." },
        { texte: "$T_{max} = 8 \\times 134{,}04 = 1072{,}3\\ \\mathrm{\\mu s}$, au-delà de $1\\ \\mathrm{ms}$ ; au mieux $T_{min} = 88\\ \\mathrm{\\mu s}$." },
        { texte: "Remèdes, du moins coûteux au plus coûteux : limiter le trafic de fond sur ce réseau, raccourcir la ligne en étoile ou en arbre, passer en commutation à la volée, réserver des fenêtres de temps.", note: "Sans trafic de fond, la même ligne tiendrait $0{,}1\\ \\mathrm{ms}$ : c'est l'architecture du trafic, pas le débit, qui fait le pire cas." },
      ],
      visuelCorrection: correctionEtapes(
        ["par bond : t_f 8 + t_c 3 + attente 123,04 = 134,04 µs", "8 bonds : 1072,3 µs > 1000 µs", "au mieux : 8 × 11 = 88 µs ; gigue 984,3 µs"],
        "Latence au pire sur huit bonds."
      ),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "ri-k6-diagnostic",
      titre: "Diagnostic d'un bus de comptage étendu",
      niveau: "diagnostic",
      enonce:
        "<p>Un bus Modbus RTU de cinq centrales fonctionnait sans défaut. On ajoute PM6 à PM8 par un câble de $40\\ \\mathrm{m}$ tiré depuis le bornier de PM5, au milieu du bus, l'ancienne extrémité étant au-delà ; l'installateur monte une terminaison sur PM8. Depuis, PM6 à PM8 et parfois PM4 présentent des erreurs CRC et des expirations, plus fréquentes moteurs en marche, et l'analyseur voit des caractères parasites entre les trames. Quelle est la cause la plus probable, et que faire ?</p>",
      options: [
        { texte: "Une branche en étoile et trois terminaisons : la tension de repos tombe sous le seuil et les échos se multiplient ; recâbler en une seule ligne de proche en proche et ne garder que deux terminaisons aux extrémités physiques", juste: true },
        { texte: "Un débit trop élevé : passer de $19\\,200$ à $9600\\ \\mathrm{bit/s}$ suffit" },
        { texte: "Des adresses en double sur PM6 à PM8 : les renuméroter" },
        { texte: "Un délai d'expiration trop court : le porter à $500\\ \\mathrm{ms}$" },
      ],
      etapes: [
        { texte: "Les caractères parasites entre trames désignent l'état de repos : avec trois terminaisons, $R_{eq} = 40\\ \\mathrm{\\Omega}$ et $V_{D,\\mathrm{repos}} = 0{,}143\\ \\mathrm{V}$ sous le seuil, avec la polarisation de $680\\ \\mathrm{\\Omega}$." },
        { texte: "La branche de $40\\ \\mathrm{m}$ crée une extrémité supplémentaire : les fronts s'y réfléchissent, et le bus a désormais trois bouts." },
        { texte: "Des adresses en double donneraient des collisions de réponses sur une seule adresse, pas des caractères parasites au repos ; un délai plus long masquerait le symptôme en allongeant le cycle.", note: "Vérification : hors tension, la résistance entre D+ et D- vaut environ $40\\ \\mathrm{\\Omega}$ au lieu de $60\\ \\mathrm{\\Omega}$." },
      ],
      visuelCorrection: correctionEtapes(
        ["3 terminaisons : R_eq = 120 ∥ 120 ∥ 120 = 40 Ω", "V_D repos = 5 × 40 / (1360 + 40) = 0,143 V < 0,200 V", "branche de 40 m : extrémité non adaptée", "remède : ligne unique, deux terminaisons, mesure de 60 Ω"],
        "Diagnostic du bus étendu."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "ri-k7-determinisme",
      titre: "Rapide ou déterministe ?",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul : expliquez en deux ou trois phrases pourquoi un réseau Ethernet à $1\\ \\mathrm{Gbit/s}$ partagé avec la bureautique n'est pas forcément plus déterministe qu'un bus Modbus RTU à $19\\,200\\ \\mathrm{bit/s}$, et ce qu'il faut pour qu'il le devienne.</p>",
      motsCles: [
        ["borne", "pire", "garanti", "maximal", "majorant"],
        ["attente", "file", "trafic", "rafale", "retransmission", "imprevisible"],
        ["priorit", "reserv", "planifi", "dedie", "separ", "surveillance", "chien de garde"],
      ],
      minimum: 2,
      exemple: "Rédigez en deux ou trois phrases.",
      etapes: [
        { texte: "Déterministe signifie qu'une borne de latence et de détection de perte est garantie, pas que la moyenne est faible." },
        { texte: "Sur un réseau partagé, une trame peut attendre derrière des rafales de trafic ou une retransmission TCP, sans borne connue ; le bus Modbus, lent, a un cycle calculable au caractère près." },
        { texte: "Pour borner la latence : trafic maîtrisé ou réseau dédié, priorité ou fenêtres réservées, profondeur limitée, et une surveillance qui détecte la perte en un temps fixé.", note: "Mots attendus : borne ou pire cas ; attente, file ou trafic ; priorité, réservation ou surveillance." },
      ],
      visuelCorrection: correctionEtapes(
        ["déterministe = borne garantie de latence et de détection de perte", "Ethernet partagé : attente en file non bornée", "remède : priorité, réservation, réseau dédié, chien de garde"],
        "Rapidité et déterminisme."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function dessinBusQuiz() {
  let s = TRAITS + ' stroke-width="2"><rect x="20" y="50" width="90" height="70" rx="8"/><path d="M110 70H620M110 100H620"/>';
  s += '<path d="M130 70V78M130 92V100"/><rect x="124" y="78" width="12" height="14"/>';
  for (const c of [250, 400, 550]) s += '<rect x="' + (c - 45) + '" y="160" width="90" height="40" rx="6"/><path d="M' + (c - 12) + " 70V160M" + (c + 12) + ' 100V160"/>';
  s += "</g>";
  for (const c of [250, 400, 550]) s += '<circle cx="' + (c - 12) + '" cy="70" r="3.5" fill="currentColor"/><circle cx="' + (c + 12) + '" cy="100" r="3.5" fill="currentColor"/>';
  s += ECRITS + texteC(65, 90, "maître") + texte(140, 60, "R_T", ' font-size="11"') + texteC(250, 185, "esclave 1") + texteC(400, 185, "esclave 2") + texteC(550, 185, "esclave 3");
  s += texte(628, 74, "D+", ' font-size="11"') + texte(628, 104, "D-", ' font-size="11"') + "</g>";
  return s;
}

const VISUELS_QUIZ = [
  etapes(["ligne ouverte : R_T → ∞", "Γ = (R_T - Z0)/(R_T + Z0) → +1", "l'onde revient entière, la tension double"], "Ligne ouverte."),
  etapes(["Modbus TCP : en-tête MBAP de 7 octets + PDU", "ni adresse d'esclave ni CRC Modbus", "contrôle par le FCS Ethernet et par TCP"], "Encapsulation Modbus TCP."),
  etapes(["t_car = 11 / 19 200", "= 0,573 ms"], "Durée d'un caractère."),
  () => ({
    viewBox: "0 0 700 220",
    dessin:
      dessinBusQuiz() +
      TRAITS + ' stroke-width="2"><path d="M600 70V78M600 92V100"/><rect x="594" y="78" width="12" height="14"/></g>' +
      ECRITS + texte(560, 40, "seconde R_T ici, extrémité physique", ' font-size="11"') + "</g>",
    legende: "Les deux terminaisons vont aux deux extrémités physiques du câble principal.",
  }),
  etapes(["anneau : un port bloqué pour éviter la boucle", "gestionnaire d'anneau", "il débloque le port à la rupture"], "Gestionnaire d'anneau."),
  etapes(["P_err ≈ n p = 500 × 1e-6 = 5e-4", "= 0,05 %"], "Probabilité d'erreur de trame."),
  etapes(["T_wd = k T_maj = 3 × 4 ms", "= 12 ms"], "Temps de surveillance."),
  etapes(["une trame commencée n'est pas interrompue", "attente au pire : une trame de fond par bond", "123 µs par bond à 100 Mbit/s"], "Priorité et attente."),
  etapes(["t_f = 8 × (64 + 20) / 100e6", "= 6,72 µs"], "Trame minimale."),
  etapes(["centrales : lecture à la seconde, scrutation série", "variateurs : échange cyclique temps réel", "sécurité : câblée ou protocole certifié"], "Un protocole par famille d'échanges."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Que vaut le coefficient de réflexion $\\Gamma$ à l'extrémité ouverte d'une ligne de $120\\ \\mathrm{\\Omega}$ ?</p>",
        options: ["$+1$", "$0$", "$-1$", "$+1/2$"],
        bonnes: [0],
        explication: "$\\Gamma = (R_T - Z_0)/(R_T + Z_0) \\to +1$ quand $R_T \\to \\infty$ : l'onde revient entière et la tension double au bout.",
        resume: "Ligne ouverte",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Une trame Modbus TCP contient, comme en RTU, l'adresse de l'esclave et un CRC sur $16$ bits.</p>",
        reponse: false,
        explication: "Modbus TCP remplace l'adresse et le CRC par un en-tête MBAP de $7$ octets, avec un identifiant d'unité ; le contrôle d'erreur est fait par Ethernet et TCP.",
        resume: "Modbus TCP",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Durée d'un caractère RTU au format 8E1 à $19\\,200\\ \\mathrm{bit/s}$, en millisecondes ?</p>",
        valeur: (11 / 19200) * 1000,
        unite: "ms",
        tolerance: 0.02,
        explication: "$t_{car} = 11/19\\,200 = 0{,}573\\ \\mathrm{ms}$.",
        resume: "Caractère",
      },
      {
        type: "schema",
        enonce: repere(3) + "<p>Ce bus n'a qu'une terminaison, côté maître. Cliquez sur l'emplacement de la seconde.</p>",
        consigne: "Cliquez sur l'emplacement de la seconde terminaison.",
        viewBox: "0 0 700 220",
        dessin: dessinBusQuiz(),
        zones: [
          { x: 145, y: 64, largeur: 40, hauteur: 44, etiquette: "près du maître" },
          { x: 380, y: 64, largeur: 40, hauteur: 44, etiquette: "au milieu" },
          { x: 505, y: 156, largeur: 90, hauteur: 48, etiquette: "dans l'esclave 3" },
          { x: 585, y: 64, largeur: 40, hauteur: 44, etiquette: "bout du câble", juste: true },
        ],
        explication: "La terminaison se place à l'extrémité physique du câble principal, au-delà de la dernière dérivation. Ici, le câble se prolonge après la dérivation de l'esclave 3 : une terminaison dans l'esclave 3 serait sur une dérivation, pas au bout. Elle conviendrait seulement si le câble principal s'arrêtait sur ses bornes.",
        resume: "Terminaison",
      },
      {
        type: "courte",
        enonce: repere(4) + "<p>Comment s'appelle l'équipement qui bloque un port d'un anneau Ethernet pour éviter qu'une trame n'y tourne indéfiniment ?</p>",
        motsCles: [["gestionnaire", "manager", "maitre d'anneau", "redondance"]],
        minimum: 1,
        explication: "Le gestionnaire d'anneau : il bloque logiquement l'un de ses ports et le débloque quand il détecte une rupture.",
        resume: "Anneau",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Taux d'erreur binaire $p = 10^{-6}$, trame de $500$ bits. Probabilité qu'une trame soit fausse, en pour cent ?</p>",
        valeur: (1 - Math.pow(1 - 1e-6, 500)) * 100,
        unite: "%",
        tolerance: 0.02,
        explication: "$P_{err} \\approx n\\,p = 500 \\times 10^{-6} = 5 \\times 10^{-4} = 0{,}05\\ \\%$.",
        resume: "Erreur de trame",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Période de mise à jour $4\\ \\mathrm{ms}$, facteur de surveillance $3$. Au bout de combien de temps sans trame la communication est-elle déclarée perdue ?</p>",
        options: ["$12\\ \\mathrm{ms}$", "$4\\ \\mathrm{ms}$", "$1{,}33\\ \\mathrm{ms}$", "$7\\ \\mathrm{ms}$"],
        bonnes: [0],
        explication: "$T_{wd} = k\\,T_{maj} = 3 \\times 4 = 12\\ \\mathrm{ms}$ : deux trames consécutives peuvent manquer sans déclenchement.",
        resume: "Surveillance",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Avec la priorité de réseau local virtuel, une trame temps réel n'attend jamais dans un commutateur.</p>",
        reponse: false,
        explication: "Elle double les trames en file, mais n'interrompt pas une trame déjà en cours d'émission : jusqu'à $123\\ \\mathrm{\\mu s}$ par bond à $100\\ \\mathrm{Mbit/s}$.",
        resume: "Priorité",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>Durée d'occupation d'un lien à $100\\ \\mathrm{Mbit/s}$ par une trame minimale de $64$ octets, préambule et silence compris, en microsecondes ?</p>",
        valeur: (8 * (64 + 20)) / 100,
        unite: "µs",
        tolerance: 0.02,
        explication: "$t_f = 8 \\times 84/10^8 = 6{,}72\\ \\mathrm{\\mu s}$.",
        resume: "Trame minimale",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Quelle répartition est la plus cohérente sur un site comme celui du projet ?</p>",
        options: [
          "Centrales de mesure en Modbus RTU, variateurs et îlots en Profinet RT, arrêt d'urgence câblé",
          "Tout en Modbus TCP, arrêt d'urgence compris, pour n'avoir qu'un protocole",
          "Variateurs en Modbus RTU à $9600\\ \\mathrm{bit/s}$, centrales en Profinet IRT",
          "Arrêt d'urgence par Profinet RT standard, centrales câblées fil à fil",
        ],
        bonnes: [0],
        explication: "Chaque famille d'échanges reçoit le protocole adapté à son exigence de temps ; la sécurité reste hors du réseau standard.",
        resume: "Choix de protocole",
      },
    ],
    { titre: "Dix questions sur les réseaux industriels" }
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
      { categorie: "Couches", question: "Dans quel ordre diagnostiquer une communication ?", reponse: "Couche physique, puis liaison, puis application : câble, terminaisons et niveaux ; adresse, débit et parité ; registres, ordre des mots et échelle." },
      { categorie: "RS-485", question: "Seuils de réception RS-485 ?", reponse: "$V_D \\geq +200\\ \\mathrm{mV}$ : $1$ ; $V_D \\leq -200\\ \\mathrm{mV}$ : $0$ ; entre les deux, rien de garanti, d'où la polarisation au repos." },
      { categorie: "RS-485", question: "Où placer les terminaisons ?", reponse: "Une à chaque extrémité physique du câble principal, $R_T \\approx Z_0 \\approx 120\\ \\mathrm{\\Omega}$ ; jamais plus de deux, jamais en étoile." },
      { categorie: "Lignes", question: "Coefficient de réflexion et cas limites ?", reponse: "$\\Gamma = (R_T - Z_0)/(R_T + Z_0)$ : $0$ si adaptée, $+1$ ouverte, $-1$ en court-circuit." },
      { categorie: "Modbus", question: "Structure d'une trame RTU ?", reponse: "Silence de $3{,}5$ caractères, adresse, fonction, données, CRC sur $16$ bits poids faible d'abord, silence." },
      { categorie: "Modbus", question: "Durée d'une transaction ?", reponse: "$T_{tr} = (N_{req} + N_{rep})\\,t_{car} + 2\\,t_{3,5} + t_{rep}$, avec $t_{car} = 11/D$ et $N_{rep} = 5 + 2N$ pour $N$ registres." },
      { categorie: "Modbus", question: "Que coûte un esclave absent ?", reponse: "$(1 + r)(N_{req}\\,t_{car} + t_{exp})$ à chaque cycle, souvent plus que tous les esclaves présents réunis." },
      { categorie: "Ethernet", question: "Latence au pire d'une trame prioritaire ?", reponse: "$T_{max} = n(t_f + t_c) + n\\,t_{f,max}$ : une trame de fond en cours par bond, $123\\ \\mathrm{\\mu s}$ à $100\\ \\mathrm{Mbit/s}$." },
      { categorie: "Déterminisme", question: "Qu'est-ce qu'un réseau déterministe ?", reponse: "Un réseau dont la latence au pire et le temps de détection de perte sont bornés et calculables, quelle que soit sa vitesse moyenne." },
      { categorie: "Surveillance", question: "Comment transmettre un événement bref par un réseau cyclique ?", reponse: "Par un bit de basculement ou un compteur d'événements, jamais par une impulsion plus courte que $T_{maj}$ ; avec $T_{wd} = k\\,T_{maj}$ pour détecter la perte." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["3 présents : 3 × 40 = 120 ms", "absent sans répétition : 4,6 + 150 = 154,6 ms", "T_cyc = 274,6 ms"], "Cycle avec un esclave absent."),
  etapes(["étoile : chaque branche est une extrémité", "extrémités non terminées : échos", "remède : une seule ligne de proche en proche"], "Topologie RS-485."),
  etapes(["impulsion < T_maj : peut tomber entre deux échanges", "bit de basculement : inversé à chaque événement", "le récepteur compare à la valeur précédente"], "Événement par basculement."),
  etapes(["v²/a = 0,25 / 1,0 = 0,25 m ≤ 3,0 m : palier atteint", "t = 3,0 / 0,5 + 0,5 / 1,0 = 6,0 + 0,5", "= 6,5 s"], "Transfert à rampes."),
  etapes(["étape activée et désactivée en même temps", "règle 5 : elle reste active", "traduction : R puis S"], "Activation prioritaire."),
  etapes(["κ = 1,02 + 0,98 e^(-0,9) = 1,418", "i_p = κ √2 I_k3 = 1,418 × 1,414 × 10 kA", "= 20,06 kA"], "Courant de crête."),
  etapes(["v_CE,max = E + L_σ I / t_f", "= 560 + 50e-9 × 200 / 100e-9", "= 560 + 100 = 660 V"], "Surtension à l'ouverture."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Quatre esclaves Modbus RTU ; chaque transaction réussie dure $40\\ \\mathrm{ms}$. L'esclave 2 est hors service ; sa requête dure $4{,}6\\ \\mathrm{ms}$, le délai d'expiration vaut $150\\ \\mathrm{ms}$, sans répétition. Durée du cycle, en millisecondes ?</p>",
        valeur: 3 * 40 + 4.6 + 150,
        unite: "ms",
        tolerance: 0.02,
        explication: "$3 \\times 40 + (4{,}6 + 150) = 274{,}6\\ \\mathrm{ms}$ : l'absent coûte presque autant que les trois présents.",
        resume: "Esclave absent",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Un bus RS-485 peut être câblé en étoile depuis le maître, à condition de terminer chaque branche par $120\\ \\mathrm{\\Omega}$.</p>",
        reponse: false,
        explication: "Les terminaisons en parallèle effondrent la tension de repos et chargent l'émetteur, et chaque branche vue depuis les autres reste une discontinuité. RS-485 se câble en ligne de proche en proche.",
        resume: "Étoile",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. L'étiqueteuse signale chaque étiquette posée par une impulsion de $5\\ \\mathrm{ms}$, transmise par un réseau cyclique de période $8\\ \\mathrm{ms}$. Quelle solution garantit qu'aucune pose n'est perdue ?</p>",
        options: [
          "Un bit inversé à chaque pose, ou un compteur de poses, comparé à sa valeur précédente",
          "Allonger le filtre d'entrée de l'automate",
          "Réduire le facteur de surveillance à $1$",
          "Lire l'impulsion sur front montant dans l'automate",
        ],
        bonnes: [0],
        explication: "Une impulsion plus courte que la période peut tomber entre deux échanges ; un basculement ou un compteur garde la trace de l'événement jusqu'à sa lecture.",
        resume: "Basculement",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Transfert de $L = 3{,}0\\ \\mathrm{m}$ à $v = 0{,}50\\ \\mathrm{m/s}$ avec des rampes $a = 1{,}0\\ \\mathrm{m/s^2}$, départ et arrivée à l'arrêt. Durée, en secondes ?</p>",
        valeur: 3.0 / 0.5 + 0.5 / 1.0,
        unite: "s",
        tolerance: 0.02,
        explication: "$v^2/a = 0{,}25\\ \\mathrm{m} \\leq 3{,}0\\ \\mathrm{m}$, donc $t = L/v + v/a = 6{,}0 + 0{,}5 = 6{,}5\\ \\mathrm{s}$.",
        resume: "Transfert",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Cours précédent. Dans un Grafcet, une étape qui est à la fois activée et désactivée par deux franchissements simultanés reste active.</p>",
        reponse: true,
        explication: "Règle 5 ; en traduction, les bobines S sont écrites après les bobines R.",
        resume: "Règle 5",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours Révision 11 et étude de cas installation BT. Au point de défaut, $R/X = 0{,}3$ et $I_{k3} = 10\\ \\mathrm{kA}$. Avec $\\kappa = 1{,}02 + 0{,}98\\,e^{-3R/X}$, courant de crête $i_p = \\kappa\\sqrt2\\,I_{k3}$, en kiloampères ?</p>",
        valeur: (1.02 + 0.98 * Math.exp(-0.9)) * Math.SQRT2 * 10,
        unite: "kA",
        tolerance: 0.02,
        explication: "$\\kappa = 1{,}02 + 0{,}98\\,e^{-0{,}9} = 1{,}418$ ; $i_p = 1{,}418 \\times 1{,}414 \\times 10 = 20{,}06\\ \\mathrm{kA}$.",
        resume: "Crête de court-circuit",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours Protections des convertisseurs. Un IGBT coupe $I = 200\\ \\mathrm{A}$ en $t_f = 100\\ \\mathrm{ns}$ sous un bus de $E = 560\\ \\mathrm{V}$, avec une inductance de maille $L_\\sigma = 50\\ \\mathrm{nH}$. Tension maximale $v_{CE,max} \\approx E + L_\\sigma I/t_f$, en volts ?</p>",
        valeur: 560 + (50e-9 * 200) / 100e-9,
        unite: "V",
        tolerance: 0.02,
        explication: "$560 + 50 \\times 10^{-9} \\times 200/(100 \\times 10^{-9}) = 560 + 100 = 660\\ \\mathrm{V}$.",
        resume: "Surtension",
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
    titre: "Où en suis-je sur les réseaux industriels ?",
  });
  if (auto) ressources.push(auto);
}
