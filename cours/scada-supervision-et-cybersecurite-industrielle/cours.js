/* ==========================================================================
   cours/scada-supervision-et-cybersecurite-industrielle/cours.js
   SCADA, supervision et cybersécurité industrielle : scrutation et
   transmission sur changement, battement d'une alarme, disponibilité d'une
   redondance, propagation d'une compromission selon la segmentation,
   exercices, quiz, cartes, révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* PHYSIQUE-DEBUT */
const AN = 365 * 24 * 3600;

/* Acquisition : pression de refoulement simulée sur 120 s. */
const ACQ = { duree: 120, pasSource: 0.1, pasFin: 0.01, N: 200, octets: 16 };
function pression(t) {
  const creux = t > 30 && t < 90 ? 0.35 * Math.pow(Math.sin((Math.PI * (t - 30)) / 60), 2) : 0;
  return 4 + 0.02 * Math.sin((2 * Math.PI * t) / 7 + 1) - creux;
}
/** Instants et valeurs transmis selon le mode. */
function transmissions(mode, Ts, d, Tint) {
  const liste = [];
  if (mode === "periodique") {
    const n = Math.floor(ACQ.duree / Ts + 1e-9);
    for (let k = 0; k <= n; k += 1) liste.push({ t: k * Ts, v: pression(k * Ts) });
  } else {
    let derniere = pression(0);
    liste.push({ t: 0, v: derniere });
    const n = Math.round(ACQ.duree / ACQ.pasSource);
    for (let k = 1; k <= n; k += 1) {
      const t = k * ACQ.pasSource;
      const v = pression(t);
      const tDernier = liste[liste.length - 1].t;
      if (Math.abs(v - derniere) >= d || t - tDernier >= Tint - 1e-9) {
        derniere = v;
        liste.push({ t, v });
      }
    }
  }
  return liste;
}
function valeurAffichee(liste, t) {
  let bas = 0;
  let haut = liste.length - 1;
  if (t < liste[0].t) return { v: liste[0].v, t: liste[0].t };
  while (bas < haut) {
    const m = (bas + haut + 1) >> 1;
    if (liste[m].t <= t + 1e-12) bas = m;
    else haut = m - 1;
  }
  return liste[bas];
}
function bilanAcquisition(mode, Ts, d, Tint) {
  const liste = transmissions(mode, Ts, d, Tint);
  let eMax = 0;
  let somme = 0;
  let n = 0;
  let ageMax = 0;
  const pas = ACQ.pasFin;
  const nb = Math.round(ACQ.duree / pas);
  for (let k = 0; k <= nb; k += 1) {
    const t = k * pas;
    const aff = valeurAffichee(liste, t);
    const e = Math.abs(pression(t) - aff.v);
    eMax = Math.max(eMax, e);
    somme += e * e;
    n += 1;
    ageMax = Math.max(ageMax, t - aff.t);
  }
  const envois = liste.length - 1;
  const taux = envois / ACQ.duree;
  return {
    liste,
    eMax,
    eRms: Math.sqrt(somme / n),
    envois,
    parHeure: taux * 3600,
    ageMax,
    volumeGo: (taux * ACQ.N * ACQ.octets * AN) / 1e9,
  };
}

/* Alarme de niveau bas de la bâche sur une heure, pas de 1 s. */
const ALA = { duree: 3600, tauBruit: 5, graine: 20261215 };
function aleatoire(graine) {
  let a = graine >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const BRUIT_NORMAL = (() => {
  const tirage = aleatoire(ALA.graine);
  const w = [];
  for (let k = 0; k <= ALA.duree; k += 2) {
    const u1 = Math.max(1e-12, tirage());
    const u2 = tirage();
    const r = Math.sqrt(-2 * Math.log(u1));
    w.push(r * Math.cos(2 * Math.PI * u2), r * Math.sin(2 * Math.PI * u2));
  }
  const a = Math.exp(-1 / ALA.tauBruit);
  const b = Math.sqrt(1 - a * a);
  const n = [w[0]];
  for (let k = 1; k <= ALA.duree; k += 1) n.push(a * n[k - 1] + b * w[k]);
  return n;
})();
function niveau(k, sigma) {
  return 0.52 + 0.03 * Math.sin((2 * Math.PI * k) / 900) + sigma * BRUIT_NORMAL[k];
}
function simulerAlarme(S, h, td, sigma) {
  const etat = new Array(ALA.duree + 1).fill(0);
  let actif = false;
  let sous = 0;
  let activations = 0;
  let enAlarme = 0;
  let maxPar10 = 0;
  const debuts = [];
  for (let k = 0; k <= ALA.duree; k += 1) {
    const L = niveau(k, sigma);
    if (!actif) {
      sous = L < S ? sous + 1 : 0;
      if (L < S && sous > td) {
        actif = true;
        activations += 1;
        debuts.push(k);
      }
    } else if (L > S + h) {
      actif = false;
      sous = 0;
    }
    etat[k] = actif ? 1 : 0;
    if (actif) enAlarme += 1;
  }
  for (let i = 0; i < debuts.length; i += 1) {
    let j = i;
    while (j < debuts.length && debuts[j] - debuts[i] < 600) j += 1;
    maxPar10 = Math.max(maxPar10, j - i);
  }
  return { etat, activations, enAlarme, maxPar10, debuts };
}

/* Disponibilité d'un serveur seul ou d'une paire redondante, modèle bêta. */
function disponibilite(mtbf, mttr, beta, redondant) {
  const U = mttr / (mtbf + mttr);
  const Us = redondant ? Math.pow((1 - beta) * U, 2) + beta * U : U;
  return { U, Us, A: 1 - Us, heures: Us * 8760 };
}
/* PHYSIQUE-FIN */

/* Propagation d'une compromission : équipements et flux. */
const NOEUDS = [
  { id: "EXT", nom: "prestataire distant", x: 660, y: 40, ip: false },
  { id: "PB", nom: "poste bureautique", x: 220, y: 40, ip: true },
  { id: "HR", nom: "réplique historique", x: 220, y: 130, ip: true },
  { id: "SR", nom: "serveur de rebond", x: 660, y: 130, ip: true },
  { id: "SCA", nom: "serveurs SCADA", x: 220, y: 230, ip: true },
  { id: "SI", nom: "station d'ingénierie", x: 450, y: 205, ip: true },
  { id: "PO", nom: "poste opérateur", x: 700, y: 255, ip: true },
  { id: "API", nom: "automate +ARM1", x: 220, y: 330, ip: true },
  { id: "GW", nom: "passerelle", x: 660, y: 330, ip: true },
  { id: "VAR", nom: "variateurs U2, U8, U9", x: 220, y: 420, ip: true },
  { id: "PM", nom: "centrales PM1 à PM8", x: 660, y: 420, ip: false },
];
const LARGEUR_NOEUD = 170;
const HAUTEUR_NOEUD = 38;

/** Flux autorisés selon l'architecture et les réglages d'exploitation. */
function fluxAutorises(reglages) {
  const flux = [];
  if (!reglages.segmentation) {
    const ip = NOEUDS.filter((n) => n.ip);
    for (const a of ip) for (const b of ip) if (a !== b) flux.push({ de: a.id, vers: b.id, prise: true, plat: true });
    flux.push({ de: "GW", vers: "PM", prise: true });
    flux.push({ de: "EXT", vers: "SR", prise: reglages.accesOuvert });
    return flux;
  }
  flux.push({ de: "PB", vers: "HR", prise: false });
  flux.push({ de: "EXT", vers: "SR", prise: reglages.accesOuvert });
  if (reglages.session) flux.push({ de: "SR", vers: "SI", prise: true });
  flux.push({ de: "SI", vers: "API", prise: true });
  flux.push({ de: "SI", vers: "SCA", prise: true });
  flux.push({ de: "PO", vers: "SCA", prise: false });
  flux.push({ de: "SCA", vers: "API", prise: true });
  flux.push({ de: "SCA", vers: "GW", prise: !reglages.filtrage });
  flux.push({ de: "SCA", vers: "HR", prise: false });
  flux.push({ de: "API", vers: "VAR", prise: true });
  flux.push({ de: "GW", vers: "PM", prise: true });
  return flux;
}

/** Parcours en largeur : étape de compromission de chaque équipement. */
function propager(depart, flux) {
  const etapes = { [depart]: 0 };
  let front = [depart];
  let rang = 0;
  while (front.length) {
    rang += 1;
    const suivant = [];
    for (const source of front) {
      for (const f of flux) {
        if (f.de === source && f.prise && etapes[f.vers] == null) {
          etapes[f.vers] = rang;
          suivant.push(f.vers);
        }
      }
    }
    front = suivant;
  }
  return etapes;
}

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

function rect(x, y, w, h, extra = "") {
  return '<rect x="' + f1(x) + '" y="' + f1(y) + '" width="' + f1(Math.max(0, w)) + '" height="' + f1(h) + '"' + extra + "/>";
}

/** Durée lisible : secondes, minutes, heures ou jours. */
function dureeLisible(api, secondes) {
  const s = Math.abs(secondes);
  if (s < 60) return dec(api, secondes, s < 10 ? 1 : 0) + " s";
  if (s < 3600) return dec(api, secondes / 60, 1) + " min";
  if (s < 86400 * 2) return dec(api, secondes / 3600, 2) + " h";
  return dec(api, secondes / 86400, 1) + " j";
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

/* --------------------------------------------------------------------------
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  ressources = [];
  nettoyeurs = [];

  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireAcquisition(racine, api);
  construireAlarme(racine, api);
  construireDisponibilite(racine, api);
  construirePropagation(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-modes-tableau, #e-menaces-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"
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
    ["#d-intuition-figure svg", 1.8],
    ["#e-chaine-figure svg", 2.0],
    ["#e-purdue-figure svg", 2.4],
    ["#f-schema-principal svg", 2.6],
    ["#h-bilan-figure svg", 1.6],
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
      id: "sc-c1-independance",
      titre: "Deux pannes simultanées",
      niveau: "fondamental",
      enonce:
        "<p>Deux serveurs indépendants sont chacun indisponibles $1\\ \\%$ du temps. Quelle est la probabilité qu'ils soient indisponibles en même temps, en pour cent ?</p>",
      valeur: 0.01,
      unite: "%",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Probabilité",
      etapes: [
        { texte: "Événements indépendants : $P(A \\cap B) = P(A)\\,P(B)$." },
        { texte: "$0{,}01 \\times 0{,}01 = 10^{-4} = 0{,}01\\ \\%$.", note: "Cent fois moins que pour un seul serveur ; la section E montre pourquoi l'indépendance est rarement vraie." },
      ],
      visuelCorrection: correctionEtapes(["P(A ∩ B) = P(A) × P(B)", "        = 0,01 × 0,01 = 1e-4", "        = 0,01 %"], "Produit de deux probabilités indépendantes."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "sc-c2-volume",
      titre: "Volume d'un flux de données",
      niveau: "fondamental",
      enonce: "<p>Un collecteur reçoit en moyenne $1\\ \\mathrm{ko/s}$, soit $1000$ octets par seconde. Quel volume reçoit-il en une journée, en mégaoctets ?</p>",
      valeur: 86.4,
      unite: "Mo",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Volume",
      etapes: [
        { texte: "Une journée compte $24 \\times 3600 = 86\\,400\\ \\mathrm{s}$." },
        { texte: "$1000 \\times 86\\,400 = 8{,}64 \\times 10^7$ octets $= 86{,}4\\ \\mathrm{Mo}$.", note: "Sur une année : $31{,}5\\ \\mathrm{Go}$. Le même raisonnement dimensionne un historique." },
      ],
      visuelCorrection: correctionEtapes(["24 h × 3600 s = 86 400 s", "1000 octets/s × 86 400 s = 86 400 000 octets", "= 86,4 Mo"], "Débit multiplié par la durée."),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "sc-c3-modbus",
      titre: "Ce que vérifie un serveur Modbus TCP",
      niveau: "fondamental",
      enonce: "<p>Un serveur Modbus TCP reçoit sur le port $502$ une requête bien formée d'écriture d'un registre. Que vérifie-t-il avant de l'exécuter ?</p>",
      options: [
        { texte: "Que la requête est bien formée et que le registre existe, rien sur l'identité de l'émetteur", juste: true },
        { texte: "Le nom d'utilisateur et le mot de passe de l'émetteur" },
        { texte: "Un certificat signé par l'autorité du site" },
        { texte: "Que l'émetteur est le maître déclaré à la mise en service" },
      ],
      etapes: [
        { texte: "Le protocole ne transporte ni identifiant ni signature : l'en-tête ne contient qu'un numéro de transaction, un identifiant d'unité et une longueur." },
        { texte: "Toute requête valide est exécutée, d'où l'importance de filtrer qui peut atteindre le port $502$, et quelles fonctions.", note: "Des variantes sécurisées existent, comme Modbus sur TLS ; elles doivent être supportées par les deux extrémités." },
      ],
      visuelCorrection: correctionEtapes(["en-tête MBAP : transaction, protocole, longueur, unité", "puis code de fonction et données", "aucun champ d'identité : toute requête valide est exécutée"], "Contenu d'une requête Modbus TCP."),
    })
  );
}


/* --------------------------------------------------------------------------
   E. Scrutation et transmission sur changement
   -------------------------------------------------------------------------- */

function construireAcquisition(racine, api) {
  const conteneur = racine.querySelector("#e-acquisition-vivant");
  if (!conteneur) return;
  const X0 = 80;
  const X1 = 870;
  const Y0 = 30;
  const Y1 = 250;
  const PMIN = 3.55;
  const PMAX = 4.1;
  const X = (t) => X0 + (t / ACQ.duree) * (X1 - X0);
  const Y = (p) => Y1 - ((p - PMIN) / (PMAX - PMIN)) * (Y1 - Y0);

  let axes = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " " + Y0 + "V" + Y1 + "H" + X1 + '"/>';
  let ecrits = "";
  for (let t = 0; t <= 120; t += 20) {
    axes += '<path d="M' + f1(X(t)) + " " + Y1 + "v6" + '"/>';
    ecrits += texteC(X(t), Y1 + 20, String(t), ' font-size="11"');
  }
  for (let p = 3.6; p <= 4.1001; p += 0.1) {
    axes += '<path d="M' + X0 + " " + f1(Y(p)) + "h-6" + '"/>';
    ecrits += texte(X0 - 10, Y(p) + 4, dec(api, p, 1), ' font-size="11" text-anchor="end"');
  }
  axes += "</g>";
  ecrits += texte(X1, Y1 + 40, "temps t en secondes", ' font-size="11" text-anchor="end"') + texte(X0 - 60, Y0 - 12, "pression en bar", ' font-size="11"');

  let vraie = [];
  for (let k = 0; k <= 1200; k += 1) vraie.push([X(k * 0.1), Y(pression(k * 0.1))]);

  const svg = svgEl("svg", {
    viewBox: "0 0 900 300",
    role: "img",
    "aria-label": "Pression vraie et pression reconstruite par le serveur de supervision sur deux minutes, selon le mode d'acquisition",
  });
  svg.innerHTML =
    '<path data-role="ecart" fill="currentColor" fill-opacity="0.16" stroke="none" d=""/>' +
    axes +
    TRAITS + ' stroke-width="1.3" opacity="0.85"><path d="' + chemin(vraie) + '"/></g>' +
    '<path data-role="recon" fill="none" stroke-width="3" stroke-linejoin="round" style="stroke: var(--serie-1)" d=""/>' +
    '<g data-role="points" fill="currentColor" stroke="none"></g>' +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="5 4"><path data-role="curseur" d=""/></g>' +
    ECRITS + ecrits + '<g data-role="instant"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { mode: "periodique", Ts: 1, d: 0.03, Tint: 60, t: 0 };
  let bilan = null;

  const valeurs = api.sim.valeurs("#e-acquisition-valeurs", [
    { id: "mode", libelle: "Mode", format: (v) => v },
    { id: "emax", libelle: "Erreur maximale e_max", unite: "bar", decimales: 3 },
    { id: "heure", libelle: "Transmissions par heure et par grandeur", decimales: 0 },
    { id: "agemax", libelle: "Âge maximal de la dernière valeur reçue", unite: "s", decimales: 1 },
    { id: "volume", libelle: "Volume annuel pour 200 grandeurs de 16 octets", unite: "Go", decimales: 1 },
    { id: "instant", libelle: "À l'instant du lecteur : vraie, affichée, âge", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    bilan = bilanAcquisition(etat.mode, etat.Ts, etat.d, etat.Tint);
    const liste = bilan.liste;
    const marches = [];
    for (let i = 0; i < liste.length; i += 1) {
      const t2 = i + 1 < liste.length ? liste[i + 1].t : ACQ.duree;
      marches.push([X(liste[i].t), Y(liste[i].v)], [X(t2), Y(liste[i].v)]);
    }
    role("recon").setAttribute("d", chemin(marches));
    const haut = [];
    const bas = [];
    for (let k = 0; k <= 1200; k += 1) {
      const t = k * 0.1;
      haut.push([X(t), Y(pression(t))]);
      bas.push([X(t), Y(valeurAffichee(liste, t).v)]);
    }
    role("ecart").setAttribute("d", chemin(haut.concat(bas.reverse())) + "Z");
    role("points").innerHTML =
      liste.length <= 320 ? liste.map((p) => '<circle cx="' + f1(X(p.t)) + '" cy="' + f1(Y(p.v)) + '" r="2.8"/>').join("") : "";
    if (valeurs) {
      valeurs.maj({
        mode: etat.mode === "periodique" ? "scrutation toutes les " + dec(api, etat.Ts, 1) + " s" : "sur changement, d = " + dec(api, etat.d, 3) + " bar, intégrité " + dec(api, etat.Tint, 0) + " s",
        emax: bilan.eMax,
        heure: bilan.parHeure,
        agemax: bilan.ageMax,
        volume: bilan.volumeGo,
      });
    }
    rendreInstant();
  }

  function rendreInstant() {
    if (!bilan) return;
    const t = etat.t;
    const aff = valeurAffichee(bilan.liste, t);
    role("curseur").setAttribute("d", "M" + f1(X(t)) + " " + Y0 + "V" + Y1);
    role("instant").innerHTML = texte(X0 + 10, Y0 + 4, "t = " + dec(api, t, 1) + " s", ' font-size="11"');
    if (valeurs) {
      valeurs.maj({
        instant: dec(api, pression(t), 3) + " bar ; " + dec(api, aff.v, 3) + " bar ; " + dec(api, Math.max(0, t - aff.t), 1) + " s",
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-acquisition-boutons"), [
    { libelle: "Scrutation périodique", groupe: "mode", actif: true, action: () => { etat.mode = "periodique"; rendre(); } },
    { libelle: "Transmission sur changement", groupe: "mode", actif: false, action: () => { etat.mode = "changement"; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-acquisition-curseurs",
    [
      { id: "Ts", libelle: "Période de scrutation $T_s$", min: 0.1, max: 10, pas: 0.1, valeur: 1, format: (v) => dec(api, v, 1) + " s" },
      { id: "d", libelle: "Bande morte $d$", min: 0.005, max: 0.2, pas: 0.005, valeur: 0.03, format: (v) => dec(api, v, 3) + " bar" },
      { id: "Tint", libelle: "Période d'intégrité $T_{int}$", min: 5, max: 120, pas: 5, valeur: 60, format: (v) => dec(api, v, 0) + " s" },
    ],
    (lues) => {
      etat.Ts = lues.Ts;
      etat.d = lues.d;
      etat.Tint = lues.Tint;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#e-acquisition-lecteur", {
    de: 0,
    a: ACQ.duree,
    duree: 16,
    boucle: true,
    auto: false,
    libelle: "Instant observé sur la fenêtre de deux minutes",
    rappel: (valeur) => {
      etat.t = valeur;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Battement d'une alarme de niveau bas
   -------------------------------------------------------------------------- */

function construireAlarme(racine, api) {
  const conteneur = racine.querySelector("#e-alarme-vivant");
  if (!conteneur) return;
  const X0 = 90;
  const X1 = 870;
  const Y0 = 24;
  const Y1 = 214;
  const LMIN = 0.44;
  const LMAX = 0.6;
  const YA = 300;
  const YI = 270;
  const X = (k) => X0 + (k / ALA.duree) * (X1 - X0);
  const Y = (l) => Y1 - ((l - LMIN) / (LMAX - LMIN)) * (Y1 - Y0);

  let axes = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " " + Y0 + "V" + Y1 + "H" + X1 + '"/><path d="M' + X0 + " " + YA + "H" + X1 + '"/>';
  let ecrits = "";
  for (let m = 0; m <= 60; m += 10) {
    axes += '<path d="M' + f1(X(m * 60)) + " " + YA + "v6" + '"/>';
    ecrits += texteC(X(m * 60), YA + 20, String(m), ' font-size="11"');
  }
  for (let l = 0.44; l <= 0.6001; l += 0.04) {
    axes += '<path d="M' + X0 + " " + f1(Y(l)) + "h-6" + '"/>';
    ecrits += texte(X0 - 10, Y(l) + 4, dec(api, l, 2), ' font-size="11" text-anchor="end"');
  }
  axes += "</g>";
  ecrits +=
    texte(X1, YA + 38, "temps en minutes", ' font-size="11" text-anchor="end"') +
    texte(10, Y0 - 8, "niveau en m", ' font-size="11"') +
    texte(10, YA - 6, "alarme", ' font-size="11"');

  const svg = svgEl("svg", {
    viewBox: "0 0 900 350",
    role: "img",
    "aria-label": "Niveau de la bâche sur une heure avec seuil d'alarme réglable, niveau de retour et chronogramme de l'état de l'alarme",
  });
  svg.innerHTML =
    axes +
    '<path data-role="niveau" fill="none" stroke-width="1.2" style="stroke: var(--serie-1)" d=""/>' +
    TRAITS + ' stroke-width="2"><path data-role="seuil" d=""/></g>' +
    TRAITS + ' stroke-width="1.6" stroke-dasharray="6 4"><path data-role="retour" d=""/></g>' +
    TRAITS + ' stroke-width="2.2"><path data-role="etat" d=""/></g>' +
    TRAITS + ' stroke-width="1.4"><path data-role="debuts" d=""/></g>' +
    TRAITS + ' stroke-width="1.4" stroke-dasharray="2 4"><path data-role="curseur" d=""/></g>' +
    TRAITS + ' stroke-width="1" opacity="0.5"><path d="M50 ' + f1(Y(0.46)) + "V" + f1(Y(0.58)) + '"/></g>' +
    ECRITS + ecrits + '<g data-role="ecrits"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { S: 0.5, h: 0, td: 0, sigma: 0.008, k: 0 };
  let resultat = null;
  let sigmaTrace = -1;

  const valeurs = api.sim.valeurs("#e-alarme-valeurs", [
    { id: "act", libelle: "Apparitions sur l'heure", decimales: 0 },
    { id: "pire", libelle: "Pire période de 10 min", decimales: 0 },
    { id: "duree", libelle: "Temps cumulé en alarme", unite: "min", decimales: 1 },
    { id: "verdict", libelle: "Lecture", format: (v) => v },
    { id: "instant", libelle: "À l'instant du lecteur", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    if (sigmaTrace !== etat.sigma) {
      const pts = [];
      for (let k = 0; k <= ALA.duree; k += 1) pts.push([X(k), Y(Math.min(LMAX, Math.max(LMIN, niveau(k, etat.sigma))))]);
      role("niveau").setAttribute("d", chemin(pts));
      sigmaTrace = etat.sigma;
    }
    resultat = simulerAlarme(etat.S, etat.h, etat.td, etat.sigma);
    role("seuil").setAttribute("d", "M" + X0 + " " + f1(Y(etat.S)) + "H" + X1);
    const yRetour = Y(Math.min(LMAX, etat.S + etat.h));
    role("retour").setAttribute("d", etat.h > 0 ? "M" + X0 + " " + f1(yRetour) + "H" + X1 : "");
    const pts = [[X(0), resultat.etat[0] ? YI : YA]];
    for (let k = 1; k <= ALA.duree; k += 1) {
      if (resultat.etat[k] !== resultat.etat[k - 1]) {
        pts.push([X(k), resultat.etat[k - 1] ? YI : YA], [X(k), resultat.etat[k] ? YI : YA]);
      }
    }
    pts.push([X(ALA.duree), resultat.etat[ALA.duree] ? YI : YA]);
    role("etat").setAttribute("d", chemin(pts));
    role("debuts").setAttribute("d", resultat.debuts.map((k) => "M" + f1(X(k)) + " " + (YI - 14) + "V" + (YI - 4)).join(""));
    role("ecrits").innerHTML =
      texte(X1 + 4, Y(etat.S) + 4, "S", ' font-size="11"') +
      (etat.h > 0 ? texte(X1 + 4, yRetour + 4, "S+h", ' font-size="10"') : "");
    if (valeurs) {
      const lambda = resultat.activations / 6;
      valeurs.maj({
        act: resultat.activations,
        pire: resultat.maxPar10,
        duree: resultat.enAlarme / 60,
        verdict:
          resultat.maxPar10 > 10
            ? "avalanche : plus de 10 alarmes en 10 min"
            : lambda > 2
              ? "charge excessive : " + dec(api, lambda, 1) + " par 10 min en moyenne"
              : "charge acceptable : " + dec(api, lambda, 2) + " par 10 min en moyenne",
      });
    }
    rendreInstant();
  }

  function rendreInstant() {
    if (!resultat) return;
    const k = Math.max(0, Math.min(ALA.duree, Math.round(etat.k)));
    role("curseur").setAttribute("d", "M" + f1(X(k)) + " " + Y0 + "V" + (YA + 4));
    if (valeurs) {
      valeurs.maj({
        instant:
          dec(api, k / 60, 1) + " min ; niveau " + dec(api, niveau(k, etat.sigma), 3) + " m ; " + (resultat.etat[k] ? "alarme active" : "normal"),
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-alarme-curseurs",
    [
      { id: "h", libelle: "Hystérésis $h$", min: 0, max: 0.06, pas: 0.0025, valeur: 0, format: (v) => dec(api, v * 100, 2) + " cm" },
      { id: "td", libelle: "Temporisation d'apparition $t_d$", min: 0, max: 30, pas: 1, valeur: 0, format: (v) => dec(api, v, 0) + " s" },
      { id: "sigma", libelle: "Écart type du bruit $\\sigma$", min: 0, max: 0.02, pas: 0.001, valeur: 0.008, format: (v) => dec(api, v * 1000, 0) + " mm" },
    ],
    (lues) => {
      etat.h = lues.h;
      etat.td = Math.round(lues.td);
      etat.sigma = lues.sigma;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const lecteur = api.sim.lecteur("#e-alarme-lecteur", {
    de: 0,
    a: ALA.duree,
    duree: 24,
    boucle: true,
    auto: false,
    libelle: "Parcours de l'heure enregistrée",
    rappel: (valeur) => {
      etat.k = valeur;
      rendreInstant();
    },
  });
  if (lecteur) ressources.push(lecteur);

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: 50, y: Y(0.46) },
    a: { x: 50, y: Y(0.58) },
    min: 0.46,
    max: 0.58,
    pas: 0.005,
    valeur: 0.5,
    libelle: "Seuil d'alarme bas S",
    format: (v) => "seuil " + dec(api, v, 3) + " m",
    rappel: (mesure) => {
      etat.S = Math.round(mesure.valeur * 1000) / 1000;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Disponibilité d'un serveur, d'une paire et d'une chaîne
   -------------------------------------------------------------------------- */

function construireDisponibilite(racine, api) {
  const conteneur = racine.querySelector("#e-dispo-vivant");
  if (!conteneur) return;
  const X0 = 230;
  const X1 = 870;
  const LMIN = 0;
  const LMAX = Math.log10(604800);
  const X = (s) => X0 + ((Math.log10(Math.max(1, s)) - LMIN) / (LMAX - LMIN)) * (X1 - X0);
  const GRAD = [
    [1, "1 s"],
    [10, "10 s"],
    [60, "1 min"],
    [600, "10 min"],
    [3600, "1 h"],
    [36000, "10 h"],
    [86400, "24 h"],
    [604800, "1 sem."],
  ];
  let axes = TRAITS + ' stroke-width="1.4"><path d="M' + X0 + " 24V206H" + X1 + '"/>';
  let ecrits = "";
  for (const [s, nom] of GRAD) {
    axes += '<path d="M' + f1(X(s)) + ' 206v6"/>';
    ecrits += texteC(X(s), 228, nom, ' font-size="11"');
  }
  axes += '</g>' + TRAITS + ' stroke-width="1.4" stroke-dasharray="6 4"><path d="M' + f1(X(7200)) + ' 24V206"/></g>';
  ecrits +=
    texte(X(7200) + 6, 36, "exigence 2 h", ' font-size="11"') +
    texte(X0 - 12, 66, "serveur seul", ' font-size="12" text-anchor="end"') +
    texte(X0 - 12, 126, "paire redondante", ' font-size="12" text-anchor="end"') +
    texte(X0 - 12, 186, "chaîne complète", ' font-size="12" text-anchor="end"') +
    texte(X1, 248, "indisponibilité par an, échelle logarithmique", ' font-size="11" text-anchor="end"');

  const svg = svgEl("svg", {
    viewBox: "0 0 900 256",
    role: "img",
    "aria-label": "Indisponibilité annuelle d'un serveur seul, d'une paire redondante et de la chaîne complète, sur une échelle logarithmique de durées",
  });
  svg.innerHTML = "<defs>" + hachures("e-di-h") + "</defs>" + axes + '<g data-role="barres"></g>' + ECRITS + ecrits + '<g data-role="ecrits"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { mtbf: 25000, mttr: 48, beta: 0.05, commutateur: true };
  const valeurs = api.sim.valeurs("#e-dispo-valeurs", [
    { id: "seul", libelle: "Serveur seul : A et durée par an", format: (v) => v },
    { id: "paire", libelle: "Paire : U_red et durée par an", format: (v) => v },
    { id: "commune", libelle: "Part de cause commune dans la paire", unite: "%", decimales: 1 },
    { id: "chaine", libelle: "Chaîne : durée par an et verdict", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const seul = disponibilite(etat.mtbf, etat.mttr, etat.beta, false);
    const paire = disponibilite(etat.mtbf, etat.mttr, etat.beta, true);
    const U = seul.U;
    const indep = Math.pow((1 - etat.beta) * U, 2);
    const commune = etat.beta * U;
    const Usw = 4 / 200004;
    const Uch = etat.commutateur ? 1 - (1 - paire.Us) * (1 - Usw) : paire.Us;
    const an = 8760 * 3600;
    const sSeul = U * an;
    const sPaire = paire.Us * an;
    const sChaine = Uch * an;
    const largeur = (s) => Math.max(0, X(s) - X0);
    let barres = rect(X0, 52, largeur(sSeul), 22, ' fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.4"');
    const lp = largeur(sPaire);
    const fi = sPaire > 0 ? indep / paire.Us : 0;
    barres += rect(X0, 112, lp * fi, 22, ' fill="url(#e-di-h)" stroke="currentColor" stroke-width="1.4"');
    barres += rect(X0 + lp * fi, 112, lp * (1 - fi), 22, ' fill="currentColor" fill-opacity="0.6" stroke="currentColor" stroke-width="1.4"');
    const lc = largeur(sChaine);
    const fp = sChaine > 0 ? paire.Us / Uch : 1;
    barres += rect(X0, 172, lc * fp, 22, ' fill="currentColor" fill-opacity="0.6" stroke="currentColor" stroke-width="1.4"');
    if (etat.commutateur) barres += rect(X0 + lc * fp, 172, lc * (1 - fp), 22, ' fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.4"');
    role("barres").innerHTML = barres;
    role("ecrits").innerHTML =
      texte(Math.min(X0 + largeur(sSeul) + 8, X1 - 70), 48, dureeLisible(api, sSeul), ' font-size="11"') +
      texte(Math.min(X0 + lp + 8, X1 - 70), 108, dureeLisible(api, sPaire), ' font-size="11"') +
      texte(Math.min(X0 + lc + 8, X1 - 70), 168, dureeLisible(api, sChaine), ' font-size="11"');
    if (valeurs) {
      valeurs.maj({
        seul: dec(api, seul.A, 5) + " ; " + dureeLisible(api, sSeul),
        paire: dec(api, paire.Us * 1e5, 2) + " × 10⁻⁵ ; " + dureeLisible(api, sPaire),
        commune: paire.Us > 0 ? (100 * commune) / paire.Us : 0,
        chaine: dureeLisible(api, sChaine) + (sChaine <= 7200 ? " : exigence tenue" : " : exigence non tenue"),
      });
    }
  }

  rangeeBoutons(racine.querySelector("#e-dispo-boutons"), [
    { libelle: "Commutateur unique en série", bascule: true, actif: true, action: (actif) => { etat.commutateur = actif; rendre(); } },
  ]);

  const curseurs = api.sim.curseurs(
    "#e-dispo-curseurs",
    [
      { id: "mtbf", libelle: "$\\mathrm{MTBF}$ d'un serveur", min: 1000, max: 100000, pas: 1000, valeur: 25000, format: (v) => dec(api, v, 0) + " h" },
      { id: "mttr", libelle: "$\\mathrm{MTTR}$ d'un serveur", min: 1, max: 200, pas: 1, valeur: 48, format: (v) => dec(api, v, 0) + " h" },
      { id: "beta", libelle: "Facteur de cause commune $\\beta$", min: 0, max: 0.2, pas: 0.005, valeur: 0.05, format: (v) => dec(api, v * 100, 1) + " %" },
    ],
    (lues) => {
      etat.mtbf = lues.mtbf;
      etat.mttr = lues.mttr;
      etat.beta = lues.beta;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Propagation d'une compromission
   -------------------------------------------------------------------------- */

function bordure(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ex = LARGEUR_NOEUD / 2 + 4;
  const ey = HAUTEUR_NOEUD / 2 + 4;
  const k = Math.min(dx !== 0 ? ex / Math.abs(dx) : Infinity, dy !== 0 ? ey / Math.abs(dy) : Infinity);
  return { x: a.x + dx * k, y: a.y + dy * k };
}

function construirePropagation(racine, api) {
  const conteneur = racine.querySelector("#e-propagation-vivant");
  if (!conteneur) return;
  const parId = Object.fromEntries(NOEUDS.map((n) => [n.id, n]));

  const svg = svgEl("svg", {
    viewBox: "0 0 900 460",
    role: "group",
    "aria-label": "Équipements du site rangés par niveau, flux autorisés et propagation d'une compromission depuis l'équipement choisi",
  });
  let fond = TRAITS + ' stroke-width="1" stroke-dasharray="3 5" opacity="0.6">';
  for (const y of [85, 180, 280, 375]) fond += '<path d="M10 ' + y + 'H890"/>';
  fond += "</g>" + ECRITS;
  fond += texte(10, 20, "extérieur, entreprise", ' font-size="10"') + texte(10, 112, "démilitarisée", ' font-size="10"');
  fond += texte(10, 206, "supervision", ' font-size="10"') + texte(10, 306, "commande, comptage", ' font-size="10"') + texte(10, 400, "terrain", ' font-size="10"');
  fond += "</g>";
  svg.innerHTML =
    "<defs>" + marqueur("e-pr-m") + "</defs>" + fond +
    '<g data-role="plats" fill="none" stroke="currentColor" stroke-width="1" opacity="0.28"></g>' +
    '<g data-role="flux" fill="none" stroke="currentColor" stroke-linecap="round"></g>' +
    '<g data-role="noeuds"></g>' +
    ECRITS + '<g data-role="ecrits"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const groupes = new Map();
  for (const n of NOEUDS) {
    const g = svgEl("g", { tabindex: "0", role: "button", "aria-label": "Choisir comme point de départ : " + n.nom, style: "cursor: pointer" });
    const dessous = svgEl("rect", {
      x: f1(n.x - LARGEUR_NOEUD / 2),
      y: f1(n.y - HAUTEUR_NOEUD / 2),
      width: LARGEUR_NOEUD,
      height: HAUTEUR_NOEUD,
      rx: 6,
      stroke: "none",
      style: "fill: var(--fond-2, #ffffff)",
    });
    const r = svgEl("rect", {
      x: f1(n.x - LARGEUR_NOEUD / 2),
      y: f1(n.y - HAUTEUR_NOEUD / 2),
      width: LARGEUR_NOEUD,
      height: HAUTEUR_NOEUD,
      rx: 6,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 2,
    });
    const t = svgEl("text", {
      x: f1(n.x),
      y: f1(n.y + 4),
      "text-anchor": "middle",
      fill: "currentColor",
      "font-family": "ui-monospace, monospace",
      "font-size": "12",
    });
    t.textContent = n.nom;
    const marque = svgEl("text", {
      x: f1(n.x + LARGEUR_NOEUD / 2 - 8),
      y: f1(n.y - HAUTEUR_NOEUD / 2 + 12),
      "text-anchor": "end",
      fill: "currentColor",
      "font-family": "ui-monospace, monospace",
      "font-size": "10",
      "font-weight": "700",
    });
    g.append(dessous, r, t, marque);
    role("noeuds").appendChild(g);
    groupes.set(n.id, { g, r, marque });
    const choisir = () => {
      etat.depart = n.id;
      rendre();
    };
    const clavier = (evenement) => {
      if (evenement.key === "Enter" || evenement.key === " ") {
        evenement.preventDefault();
        choisir();
      }
    };
    g.addEventListener("click", choisir);
    g.addEventListener("keydown", clavier);
    nettoyeurs.push(() => {
      g.removeEventListener("click", choisir);
      g.removeEventListener("keydown", clavier);
    });
  }

  const etat = { depart: "PB", segmentation: false, accesOuvert: false, session: false, filtrage: true, etape: 99 };
  let resultat = null;

  const valeurs = api.sim.valeurs("#e-propagation-valeurs", [
    { id: "archi", libelle: "Architecture et départ", format: (v) => v },
    { id: "flux", libelle: "Flux possibles ou autorisés", decimales: 0 },
    { id: "compromis", libelle: "Équipements compromis à la fin", format: (v) => v },
    { id: "variateurs", libelle: "Écriture dans les variateurs", format: (v) => v },
    { id: "comptage", libelle: "Falsification du comptage", format: (v) => v },
    { id: "etape", libelle: "Étape affichée par le lecteur", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const flux = fluxAutorises(etat);
    const etapesNoeuds = propager(etat.depart, flux);
    const maxEtape = Math.max(...Object.values(etapesNoeuds));
    resultat = { flux, etapesNoeuds, maxEtape };

    let plats = "";
    let dessin = "";
    for (const f of flux) {
      const a = parId[f.de];
      const b = parId[f.vers];
      if (f.plat) {
        if (a.id < b.id) plats += '<path d="M' + f1(a.x) + " " + f1(a.y) + "L" + f1(b.x) + " " + f1(b.y) + '"/>';
        continue;
      }
      const p = bordure(a, b);
      const q = bordure(b, a);
      dessin +=
        '<path d="M' + f1(p.x) + " " + f1(p.y) + "L" + f1(q.x) + " " + f1(q.y) + '" stroke-width="' + (f.prise ? 2 : 1.6) + '"' +
        (f.prise ? "" : ' stroke-dasharray="6 4"') + ' marker-end="url(#e-pr-m)"/>';
    }
    role("plats").innerHTML = plats;
    role("flux").innerHTML = dessin;
    rendreEtape();

    if (valeurs) {
      const nb = Object.keys(etapesNoeuds).length;
      const v = etapesNoeuds.VAR;
      const c = etapesNoeuds.PM != null || etapesNoeuds.GW != null;
      valeurs.maj({
        archi: (etat.segmentation ? "segmentée" : "plate") + ", départ : " + parId[etat.depart].nom,
        flux: flux.length,
        compromis: nb + " sur " + NOEUDS.length,
        variateurs: v == null ? "impossible" : v === 0 ? "oui, point de départ" : "oui, à l'étape " + v,
        comptage: c ? "possible" : "impossible",
      });
    }
  }

  function rendreEtape() {
    if (!resultat) return;
    const visible = Math.min(etat.etape, resultat.maxEtape);
    for (const n of NOEUDS) {
      const { r, marque } = groupes.get(n.id);
      const e = resultat.etapesNoeuds[n.id];
      const touche = e != null && e <= visible;
      r.style.fill = touche ? "var(--serie-5)" : "none";
      r.style.fillOpacity = touche ? "0.35" : "1";
      r.setAttribute("stroke-width", n.id === etat.depart ? "4" : "2");
      marque.textContent = touche ? String(e) : "";
    }
    role("ecrits").innerHTML = texte(890, 452, "étape " + visible + " sur " + resultat.maxEtape, ' font-size="11" text-anchor="end"');
    if (valeurs) valeurs.maj({ etape: visible + " sur " + resultat.maxEtape });
  }

  rangeeBoutons(racine.querySelector("#e-propagation-boutons"), [
    { libelle: "Segmentation par zones et conduits", bascule: true, actif: false, action: (actif) => { etat.segmentation = actif; rendre(); } },
    { libelle: "Accès distant permanent sans second facteur", bascule: true, actif: false, action: (actif) => { etat.accesOuvert = actif; rendre(); } },
    { libelle: "Session de maintenance C5 ouverte", bascule: true, actif: false, action: (actif) => { etat.session = actif; rendre(); } },
    { libelle: "Filtrage Modbus en lecture seule", bascule: true, actif: true, action: (actif) => { etat.filtrage = actif; rendre(); } },
  ]);

  const lecteur = api.sim.lecteur("#e-propagation-lecteur", {
    de: 0,
    a: 5.99,
    duree: 9,
    boucle: false,
    auto: false,
    libelle: "Propagation étape par étape",
    rappel: (valeur) => {
      etat.etape = Math.floor(valeur);
      rendreEtape();
    },
  });
  if (lecteur) ressources.push(lecteur);
  rendre();
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

/** Correction de K3 : blocs d'attente et de traitement sur un axe de temps. */
function visuelK3(conteneur, moteurApi) {
  const X0 = 40;
  const echelle = 400;
  const blocs = [
    { nom: "capteur 0,1", d: 0.1, plein: false },
    { nom: "cycle 0,02", d: 0.02, plein: false },
    { nom: "scrutation 0,5", d: 0.5, plein: false },
    { nom: "écran 1,0", d: 1.0, plein: false },
    { nom: "0,03", d: 0.03, plein: true },
  ];
  let x = X0;
  let s = "<defs>" + hachures("k3-h") + "</defs>" + TRAITS + ' stroke-width="1.4">';
  let e = ECRITS;
  blocs.forEach((b, i) => {
    const w = b.d * echelle;
    s += rect(x, 60, w, 30, b.plein ? ' fill="currentColor" opacity="0.6"' : ' fill="url(#k3-h)"');
    e += texteC(x + w / 2, i % 2 ? 112 : 50, b.nom, ' font-size="10"');
    x += w;
  });
  s += '<path d="M' + X0 + " 100H" + f1(x + 10) + '"/></g>';
  e += texte(X0, 140, "a_max = 0,1 + 0,02 + 0,5 + 1,0 + 0,03 = 1,65 s", ' font-size="12"');
  e += texte(X0, 160, "hachures : attentes d'échantillonnage ; aplat : traitement du serveur", ' font-size="10"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 760 172", s + e, "Pire cas de l'âge : une période entière d'attente par maillon, plus le traitement.");
}

/** Correction de K6 : chaîne annotée de la passerelle. */
function visuelK6(conteneur, moteurApi) {
  let s = "<defs>" + marqueur("k6-m") + "</defs>" + TRAITS + ' stroke-width="2">';
  s += rect(20, 40, 150, 46, ' rx="6"') + rect(250, 40, 170, 46, ' rx="6"') + rect(500, 40, 170, 46, ' rx="6"');
  s += '<path d="M170 63H246" marker-end="url(#k6-m)"/><path d="M420 63H496" marker-end="url(#k6-m)"/></g>';
  s += TRAITS + ' stroke-width="3"><path d="M455 50L465 76M465 50L455 76"/></g>';
  s += ECRITS + texteC(95, 68, "serveur SCADA") + texteC(335, 60, "passerelle") + texteC(335, 76, "cache des registres", ' font-size="10"');
  s += texteC(585, 68, "centrales PM") + texte(176, 110, "Modbus TCP : répond, depuis le cache", ' font-size="11"');
  s += texte(430, 110, "RS-485 : plus de réponse", ' font-size="11"');
  s += texte(20, 140, "valeurs figées en qualité bonne : la panne est en aval de la passerelle", ' font-size="11"');
  s += texte(20, 158, "remède : réponse d'exception 0B, ou bit d'état par esclave, et compteur d'énergie surveillé", ' font-size="11"') + "</g>";
  schemaCorrection(moteurApi, conteneur, "0 0 700 170", s, "La passerelle sert son cache alors que le bus série est muet.");
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "sc-k1-historique",
      titre: "Volume d'un historique périodique",
      niveau: "fondamental",
      enonce:
        "<p>Un historique archive $350$ grandeurs toutes les $2\\ \\mathrm{s}$, à raison de $16$ octets par enregistrement. Quel volume produit-il en un an, en gigaoctets ?</p>",
      valeur: (350 * 0.5 * 16 * 31536000) / 1e9,
      unite: "Go",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Volume $V$",
      etapes: [
        { texte: "Taux par grandeur : $r = 1/T_s = 0{,}5\\ \\mathrm{s^{-1}}$ ; durée : $\\Delta t = 31\\,536\\,000\\ \\mathrm{s}$." },
        { texte: "$V = N\\,r\\,B\\,\\Delta t = 350 \\times 0{,}5 \\times 16 \\times 31\\,536\\,000 = 8{,}83 \\times 10^{10}$ octets." },
        { texte: "$V = 88{,}3\\ \\mathrm{Go}$.", note: "Contrôle : $2800$ octets par seconde, soit environ $242\\ \\mathrm{Mo}$ par jour ; une bande morte qui divise $r$ par dix divise le volume par dix." },
      ],
      visuelCorrection: correctionEtapes(
        ["r = 1 / 2 s = 0,5 /s", "N r B = 350 × 0,5 × 16 = 2800 octets/s", "V = 2800 × 31 536 000 = 8,83e10 octets", "  = 88,3 Go par an"],
        "Volume d'historique : nombre, taux, taille et durée."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "sc-k2-disponibilite",
      titre: "Indisponibilité d'un serveur",
      niveau: "fondamental",
      enonce:
        "<p>Un serveur a un $\\mathrm{MTBF}$ de $40\\,000\\ \\mathrm{h}$ et un $\\mathrm{MTTR}$ de $8\\ \\mathrm{h}$. Combien d'heures d'indisponibilité par an faut-il en attendre ?</p>",
      valeur: (8 / 40008) * 8760,
      unite: "h",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Indisponibilité annuelle",
      etapes: [
        { texte: "$U = \\mathrm{MTTR}/(\\mathrm{MTBF} + \\mathrm{MTTR}) = 8/40\\,008 = 2{,}000 \\times 10^{-4}$." },
        { texte: "$U \\times 8760 = 1{,}75\\ \\mathrm{h}$ par an, soit $A = 0{,}99980$.", note: "Cas limite : avec un $\\mathrm{MTTR}$ de $48\\ \\mathrm{h}$, le même serveur serait indisponible $10{,}5\\ \\mathrm{h}$ par an. Le délai de réparation pèse autant que la fiabilité." },
      ],
      visuelCorrection: correctionEtapes(
        ["U = MTTR / (MTBF + MTTR) = 8 / 40 008", "  = 2,000e-4", "U × 8760 h = 1,75 h par an"],
        "Indisponibilité d'un équipement réparable."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "sc-k3-age",
      titre: "Âge maximal d'une mesure affichée",
      niveau: "intermédiaire",
      enonce:
        "<p>Un capteur numérique met à jour sa mesure toutes les $100\\ \\mathrm{ms}$ ; l'automate la lit à chaque cycle de $20\\ \\mathrm{ms}$ ; le serveur scrute l'automate toutes les $500\\ \\mathrm{ms}$ et met $30\\ \\mathrm{ms}$ à traiter et transmettre ; l'écran se rafraîchit chaque seconde. Âge maximal de la valeur affichée, en secondes ?</p>",
      valeur: 1.65,
      unite: "s",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Âge $a_{max}$",
      etapes: [
        { texte: "Maillons échantillonnés : capteur, automate, serveur, écran. Pire cas : une période entière d'attente à chacun." },
        { texte: "$\\sum T_i = 0{,}1 + 0{,}02 + 0{,}5 + 1{,}0 = 1{,}62\\ \\mathrm{s}$ ; $\\sum \\tau_i = 0{,}03\\ \\mathrm{s}$." },
        { texte: "$a_{max} = 1{,}65\\ \\mathrm{s}$, et $a_{min} = 0{,}03\\ \\mathrm{s}$.", note: "L'écran contribue pour plus de la moitié : accélérer le réseau ne servirait à rien ici." },
      ],
      visuelCorrection: visuelK3,
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "sc-k4-cause-commune",
      titre: "Paire redondante et cause commune",
      niveau: "intermédiaire",
      enonce:
        "<p>Deux serveurs de $\\mathrm{MTBF} = 25\\,000\\ \\mathrm{h}$ et $\\mathrm{MTTR} = 48\\ \\mathrm{h}$ fonctionnent en redondance chaude. On a séparé leurs armoires et leurs onduleurs et décalé leurs mises à jour, ce qui ramène $\\beta$ à $2\\ \\%$. Indisponibilité de la paire, en minutes par an ?</p>",
      valeur: (Math.pow(0.98 * (48 / 25048), 2) + 0.02 * (48 / 25048)) * 8760 * 60,
      unite: "min",
      tolerance: 0.02,
      chiffres: 1,
      libelleChamp: "Indisponibilité de la paire",
      etapes: [
        { texte: "$U = 48/25\\,048 = 1{,}916 \\times 10^{-3}$." },
        { texte: "Part indépendante : $(0{,}98 \\times 1{,}916 \\times 10^{-3})^2 = 3{,}53 \\times 10^{-6}$ ; part commune : $0{,}02 \\times 1{,}916 \\times 10^{-3} = 3{,}83 \\times 10^{-5}$." },
        { texte: "$U_{red} = 4{,}19 \\times 10^{-5}$, soit $4{,}19 \\times 10^{-5} \\times 525\\,600 = 22{,}0\\ \\mathrm{min}$ par an.", note: "Contre $52{,}1\\ \\mathrm{min}$ avec $\\beta = 5\\ \\%$ : la diversification a plus que divisé l'indisponibilité par deux, sans changer de matériel." },
      ],
      visuelCorrection: correctionEtapes(
        ["U = 48 / 25 048 = 1,916e-3", "((1 - β) U)² = (0,98 × 1,916e-3)² = 3,53e-6", "β U = 0,02 × 1,916e-3 = 3,83e-5", "U_red = 4,19e-5 × 525 600 min = 22,0 min par an"],
        "Le terme de cause commune reste dominant, mais il a été réduit."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "sc-k5-rattrapage",
      titre: "Tampon et rattrapage après coupure",
      niveau: "avancé",
      enonce:
        "<p>Un collecteur archive $N = 200$ grandeurs au taux moyen $r = 0{,}1\\ \\mathrm{s^{-1}}$, avec $B = 16$ octets par enregistrement. Le lien vers l'historique central est coupé $72\\ \\mathrm{h}$. Au retour du lien, le collecteur doit vider son tampon en $2\\ \\mathrm{h}$ tout en continuant à transmettre les nouvelles données. Quel débit utile minimal faut-il, en kilobits par seconde ?</p>",
      valeur: ((200 * 0.1 * 16 * 72 * 3600 + 320 * 7200) / 7200) * 8 / 1000,
      unite: "kbit/s",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Débit utile",
      etapes: [
        { texte: "Flux courant : $N\\,r\\,B = 200 \\times 0{,}1 \\times 16 = 320\\ \\mathrm{octets/s}$." },
        { texte: "Tampon accumulé : $320 \\times 72 \\times 3600 = 82{,}94\\ \\mathrm{Mo}$." },
        { texte: "Pendant les $2\\ \\mathrm{h}$ de rattrapage, il faut transmettre le tampon plus $320 \\times 7200 = 2{,}30\\ \\mathrm{Mo}$ de données nouvelles : $85{,}25\\ \\mathrm{Mo}$ en $7200\\ \\mathrm{s}$." },
        { texte: "Débit : $85{,}25 \\times 10^6/7200 = 11\\,840\\ \\mathrm{octets/s}$, soit $94{,}7\\ \\mathrm{kbit/s}$.", note: "Contrôle : $(72 + 2)/2 = 37$ fois le flux courant, $37 \\times 320 = 11\\,840$. Sur une liaison radio à $64\\ \\mathrm{kbit/s}$, le rattrapage durerait plus de trois heures : il faut le prévoir." },
      ],
      visuelCorrection: correctionEtapes(
        ["flux courant : 200 × 0,1 × 16 = 320 octets/s", "tampon : 320 × 72 × 3600 = 82,94 Mo", "à envoyer en 2 h : 82,94 + 2,30 = 85,25 Mo", "débit : 85,25e6 / 7200 = 11 840 octets/s = 94,7 kbit/s"],
        "Rattrapage : tampon plus flux courant, divisés par la durée allouée."
      ),
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "sc-k6-diagnostic",
      titre: "Valeurs figées en qualité bonne",
      niveau: "diagnostic",
      enonce:
        "<p>Depuis trois heures, toutes les puissances des centrales PM1 à PM8 restent rigoureusement constantes à l'écran, en qualité bonne. Les variables de l'automate, lues par le même serveur à travers le même pare-feu, évoluent normalement. Le compteur d'énergie active de PM1 n'a pas bougé. Quelle hypothèse vérifier en premier ?</p>",
      options: [
        { texte: "Le bus RS-485 en aval de la passerelle ne répond plus, et la passerelle sert les dernières valeurs de son cache sans signaler l'échec", juste: true },
        { texte: "Le pare-feu FW3 bloque le port $502$" },
        { texte: "Le disque de l'historique est plein" },
        { texte: "La consommation de l'usine est réellement constante depuis trois heures" },
      ],
      etapes: [
        { texte: "Si FW3 bloquait le port $502$, le serveur ne recevrait aucune réponse : les variables passeraient en qualité mauvaise, pas en valeurs figées." },
        { texte: "Un historique plein n'empêcherait pas l'affichage temps réel ; une consommation constante au watt près pendant trois heures est physiquement invraisemblable, et un compteur d'énergie qui ne s'incrémente pas l'exclut." },
        { texte: "Reste la passerelle : elle répond au serveur depuis son cache, alors que ses requêtes vers les centrales échouent. On lit ses compteurs d'expirations et l'état du bus.", note: "Remède durable : configurer la réponse d'exception $\\mathrm{0B}$, cible sans réponse, ou exploiter un bit d'état par esclave, et surveiller un compteur qui doit évoluer." },
      ],
      visuelCorrection: visuelK6,
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "sc-k7-concept",
      titre: "Un serveur qui a le droit d'écrire",
      niveau: "conceptuel",
      enonce:
        "<p>Les serveurs SCADA ont légitimement le droit d'écrire des consignes dans l'automate. Expliquez, sans calcul, pourquoi la compromission de ces serveurs ne doit pas pouvoir provoquer d'accident, et ce qui le garantit.</p>",
      motsCles: [["automate", "api"], ["borne", "limite", "plage"], ["securite", "cable", "independ"], ["repli", "local", "verrouill"]],
      minimum: 3,
      exemple: "Trois ou quatre phrases : où sont les limites, où est la sécurité, que se passe-t-il si le serveur se tait.",
      etapes: [
        { texte: "Le serveur ne commande pas les actionneurs : il propose des consignes que l'automate vérifie et borne en valeur et en vitesse de variation." },
        { texte: "Les verrouillages et les permissions résident dans l'automate ; les sécurités des personnes et des biens sont câblées ou confiées à un équipement de sécurité, hors réseau." },
        { texte: "Un serveur compromis ne peut donc imposer qu'une valeur tolérée par le procédé ; s'il se tait, le battement de cœur déclenche le repli local.", note: "C'est la défense en profondeur : la segmentation réduit la probabilité de compromission, l'architecture de commande borne sa gravité." },
      ],
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function dessinZonesQuiz() {
  let s = TRAITS + ' stroke-width="1.6" stroke-dasharray="7 5">';
  s += '<rect x="20" y="14" width="660" height="56" rx="8"/><rect x="20" y="86" width="660" height="56" rx="8"/><rect x="20" y="158" width="660" height="56" rx="8"/><rect x="20" y="230" width="660" height="56" rx="8"/></g>';
  s += TRAITS + ' stroke-width="2">';
  s += '<rect x="250" y="24" width="180" height="36" rx="6"/>';
  s += '<rect x="120" y="96" width="180" height="36" rx="6"/><rect x="400" y="96" width="180" height="36" rx="6"/>';
  s += '<rect x="120" y="168" width="180" height="36" rx="6"/><rect x="400" y="168" width="180" height="36" rx="6"/>';
  s += '<rect x="250" y="240" width="180" height="36" rx="6"/></g>';
  s += ECRITS;
  s += texteC(340, 47, "poste bureautique", ' font-size="11"');
  s += texteC(210, 119, "réplique historique", ' font-size="11"') + texteC(490, 119, "serveur de rebond", ' font-size="11"');
  s += texteC(210, 191, "serveurs SCADA", ' font-size="11"') + texteC(490, 191, "station d'ingénierie", ' font-size="11"');
  s += texteC(340, 263, "automate", ' font-size="11"');
  s += texte(670, 30, "entreprise", ' font-size="10" text-anchor="end"') + texte(670, 102, "démilitarisée", ' font-size="10" text-anchor="end"');
  s += texte(670, 174, "supervision", ' font-size="10" text-anchor="end"') + texte(670, 246, "commande", ' font-size="10" text-anchor="end"');
  s += "</g>";
  return s;
}

const VISUELS_QUIZ = [
  etapes(["valeur : ce qui est mesuré", "horodatage : quand, de préférence à la source", "qualité : bonne, douteuse ou mauvaise"], "Les trois attributs d'une variable."),
  etapes(["même armoire, même onduleur, même mise à jour : β élevé", "U_red ≈ ((1 - β) U)² + β U", "la part β U domine dès que β > U"], "Cause commune."),
  etapes(["a_max = 0,5 + 1 + 1 + 0,05", "= 2,55 s"], "Somme des périodes et du traitement."),
  etapes(["entre l'entreprise et la supervision", "zone démilitarisée industrielle", "les flux s'y terminent, aucun ne la traverse"], "Zone démilitarisée."),
  etapes(["3 h = 18 périodes de 10 min", "54 / 18 = 3 alarmes par 10 min", "au-delà du repère de 1, et même de 2"], "Taux d'alarmes."),
  () => ({
    viewBox: "0 0 700 300",
    dessin:
      dessinZonesQuiz() +
      "<defs>" + marqueur("q6-m") + "</defs>" + TRAITS + ' stroke-width="2"><path d="M300 60L240 94" marker-end="url(#q6-m)"/></g>' +
      ECRITS + texte(330, 82, "seul flux autorisé depuis le bureau", ' font-size="11"') + "</g>",
    legende: "Le bureau ne lit que la réplique placée en zone démilitarisée.",
  }),
  etapes(["σ = 5 mm", "h ≈ 4 σ à 6 σ = 2 à 3 cm", "2 mm ou 5 mm : battement ; 20 cm : alarme qui ne retombe plus"], "Hystérésis et bruit."),
  etapes(["Modbus TCP : aucun champ d'identité", "toute requête bien formée est exécutée", "d'où le filtrage par pare-feu"], "Absence d'authentification."),
  etapes(["A = 9990 / 10 000 = 0,999", "U × 8760 = 0,001 × 8760", "= 8,76 h par an"], "Indisponibilité annuelle."),
  etapes(["délestage : 1 s exigée, fonction de conduite", "serveur : 2,5 s d'âge au pire et peut disparaître", "donc dans l'automate"], "Place du délestage."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Quels attributs une variable de supervision doit-elle porter pour être exploitable ?</p>",
        options: [
          { texte: "Sa valeur", juste: true },
          { texte: "Son horodatage", juste: true },
          { texte: "Sa qualité", juste: true },
          { texte: "L'adresse IP du poste qui l'affiche" },
        ],
        multiple: true,
        explication: "Valeur, horodatage et qualité sont indissociables : sans eux, on ignore si la valeur est vraie et récente.",
        resume: "Attributs d'une variable",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Deux serveurs identiques, dans la même armoire et sur le même onduleur, ont une indisponibilité commune égale au carré de celle d'un serveur.</p>",
        reponse: false,
        explication: "Les causes communes, alimentation, armoire, mise à jour, les arrêtent ensemble : $U_{red} \\approx ((1 - \\beta)U)^2 + \\beta U$, dominé par $\\beta U$.",
        resume: "Cause commune",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Une chaîne compte trois échantillonnages de périodes $0{,}5$, $1$ et $1\\ \\mathrm{s}$, et $50\\ \\mathrm{ms}$ de traitements. Âge maximal de la valeur affichée, en secondes ?</p>",
        valeur: 2.55,
        unite: "s",
        tolerance: 0.01,
        explication: "$a_{max} = 0{,}5 + 1 + 1 + 0{,}05 = 2{,}55\\ \\mathrm{s}$.",
        resume: "Âge maximal",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Comment appelle-t-on la zone, placée entre le réseau d'entreprise et la supervision, où se trouvent les seuls serveurs que l'entreprise peut joindre ?</p>",
        motsCles: [["demilitarisee", "dmz"]],
        minimum: 1,
        explication: "La zone démilitarisée industrielle : réplique d'historique, serveur de rebond, relais de mises à jour. Aucun flux ne la traverse directement.",
        resume: "Zone démilitarisée",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Un poste a reçu $54$ alarmes en $3\\ \\mathrm{h}$. Taux moyen par période de dix minutes ?</p>",
        valeur: 3,
        unite: "",
        tolerance: 0.01,
        explication: "$3\\ \\mathrm{h}$ font $18$ périodes de dix minutes : $54/18 = 3$, au-delà du repère d'une alarme par dizaine de minutes.",
        resume: "Taux d'alarmes",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Le poste bureautique doit consulter les courbes d'énergie. Sur quel équipement doit-il se connecter ?</p>",
        consigne: "Cliquez sur l'équipement autorisé.",
        viewBox: "0 0 700 300",
        dessin: dessinZonesQuiz(),
        zones: [
          { x: 116, y: 92, largeur: 188, hauteur: 44, etiquette: "réplique historique", juste: true },
          { x: 396, y: 92, largeur: 188, hauteur: 44, etiquette: "serveur de rebond" },
          { x: 116, y: 164, largeur: 188, hauteur: 44, etiquette: "serveurs SCADA" },
          { x: 246, y: 236, largeur: 188, hauteur: 44, etiquette: "automate" },
        ],
        explication: "La réplique d'historique en zone démilitarisée, en lecture seule. Le bureau n'a aucun flux vers la supervision ni vers la commande ; le serveur de rebond est réservé aux accès distants de maintenance.",
        resume: "Conduit du bureau",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>Le bruit d'une mesure de niveau a un écart type de $5\\ \\mathrm{mm}$. Quelle hystérésis choisir pour une alarme de seuil bas ?</p>",
        options: ["$2\\ \\mathrm{mm}$", "$5\\ \\mathrm{mm}$", "$2\\ \\mathrm{cm}$", "$20\\ \\mathrm{cm}$"],
        bonnes: [2],
        explication: "Environ $4$ à $6\\,\\sigma$, soit $2$ à $3\\ \\mathrm{cm}$. Moins, l'alarme bat ; beaucoup plus, elle ne retombe plus dans la plage de fonctionnement.",
        resume: "Hystérésis",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Un serveur Modbus TCP refuse les requêtes d'écriture venant d'un client qu'il ne connaît pas.</p>",
        reponse: false,
        explication: "Le protocole ne transporte aucune identité : toute requête bien formée est exécutée. Le contrôle se fait en amont, par le pare-feu.",
        resume: "Modbus TCP",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>$\\mathrm{MTBF} = 9990\\ \\mathrm{h}$, $\\mathrm{MTTR} = 10\\ \\mathrm{h}$. Indisponibilité en heures par an ?</p>",
        valeur: 8.76,
        unite: "h",
        tolerance: 0.01,
        explication: "$U = 10/10\\,000 = 10^{-3}$, soit $8{,}76\\ \\mathrm{h}$ par an.",
        resume: "Disponibilité",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Où placer la logique de délestage du site, qui doit agir en moins de $1\\ \\mathrm{s}$ ?</p>",
        options: ["Dans l'automate", "Dans un script du serveur SCADA", "Dans le poste opérateur", "Dans la réplique d'historique"],
        bonnes: [0],
        explication: "C'est une fonction de conduite : le serveur affiche des données vieilles de $2{,}5\\ \\mathrm{s}$ au pire et peut disparaître.",
        resume: "Délestage",
      },
    ],
    { titre: "Dix questions sur la supervision et sa sécurité" }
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
      { categorie: "Rôle", question: "Que fait un système de supervision, et que ne fait-il pas ?", reponse: "Il acquiert, affiche, alarme, archive et transmet des consignes ; il ne porte ni la conduite temps réel ni la sécurité, qui restent dans l'automate ou câblées." },
      { categorie: "Données", question: "Quels sont les trois attributs d'une variable ?", reponse: "Valeur, horodatage, de préférence à la source, et qualité : bonne, douteuse ou mauvaise." },
      { categorie: "Âge", question: "Comment calculer l'âge maximal d'une valeur affichée ?", reponse: "$a_{max} = \\sum T_i + \\sum \\tau_i$ : une période entière d'attente par maillon échantillonné, plus les traitements." },
      { categorie: "Acquisition", question: "Scrutation ou transmission sur changement ?", reponse: "Scrutation : débit constant, erreur $\\approx \\max|\\dot{x}|\\,T_s$. Changement : débit $\\approx \\overline{|\\dot{x}|}/d$, erreur $\\approx d$, plus une intégrité $T_{int}$ pour lever l'ambiguïté du silence." },
      { categorie: "Historique", question: "Comment dimensionner un historique ?", reponse: "$V = N\\,r\\,B\\,\\Delta t$ ; tampon local $N\\,r\\,B\\,t_{coupure}$ ; la bande morte d'archivage pilote $r$." },
      { categorie: "Alarmes", question: "Comment supprimer le battement d'une alarme ?", reponse: "Hystérésis d'environ $4$ à $6\\,\\sigma$ et temporisation de quelques temps de corrélation du bruit ; déplacer le seuil ne sert à rien." },
      { categorie: "Alarmes", question: "Comment traiter une avalanche ?", reponse: "Masquage par état, premier défaut horodaté à la source, regroupement, rationalisation : une alarme appelle une action." },
      { categorie: "Disponibilité", question: "Disponibilité d'une paire redondante ?", reponse: "$U_{red} \\approx ((1 - \\beta)U)^2 + \\beta U$, avec $U = \\mathrm{MTTR}/(\\mathrm{MTBF} + \\mathrm{MTTR})$ ; la cause commune domine dès que $\\beta > U$." },
      { categorie: "Segmentation", question: "Zone et conduit ?", reponse: "Zone : ensemble d'équipements de mêmes exigences de sécurité. Conduit : seul chemin autorisé entre deux zones, avec ses flux, sens, protocoles et protections ; tout le reste interdit." },
      { categorie: "Repli", question: "Que doit-il se passer si la supervision disparaît ?", reponse: "Une perte de visibilité seulement : battement de cœur surveillé par l'automate, consignes de repli, pupitre local ; conduite et sécurité continuent." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["N B / T_s = 100 × 16 = 1600 octets/s", "× 86 400 s = 138 240 000 octets", "= 138,24 Mo par journée"], "Volume journalier."),
  etapes(["silence : rien n'a changé de plus de d ?", "ou source morte, ou lien coupé ?", "d'où l'intégrité T_int et la qualité"], "Ambiguïté du silence."),
  etapes(["C4 : bureau vers réplique historique", "initié par le bureau, lecture seule", "aucun flux de la réplique vers le bureau"], "Sens d'un conduit."),
  etapes(["t_f = 8 × (68 + 20) / 100e6", "= 7,04 µs"], "Occupation d'un lien."),
  etapes(["esclave absent : requête + délai d'expiration", "à chaque cycle, et (1 + r) fois avec r répétitions", "souvent plus que les esclaves présents"], "Coût d'un absent."),
  etapes(["Z_b = U_b² / S_b = 410² / 1e6", "= 0,1681 Ω = 168,1 mΩ"], "Impédance de base."),
  etapes(["W = ½ C (V2² - V1²)", "= 0,5 × 2,2e-3 × (750² - 540²)", "= 0,0011 × 270 900 = 298,0 J"], "Énergie absorbable par le bus."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. $100$ grandeurs archivées chaque seconde, $16$ octets par enregistrement. Volume produit en une journée, en mégaoctets ?</p>",
        valeur: 138.24,
        unite: "Mo",
        tolerance: 0.01,
        explication: "$100 \\times 16 \\times 86\\,400 = 1{,}3824 \\times 10^8$ octets $= 138{,}24\\ \\mathrm{Mo}$.",
        resume: "Volume journalier",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. En transmission sur changement, l'absence de message prouve que la grandeur n'a pas varié de plus de la bande morte.</p>",
        reponse: false,
        explication: "Elle peut aussi signifier que la source ou le lien est en panne : seul un rafraîchissement d'intégrité, surveillé, lève l'ambiguïté.",
        resume: "Silence",
      },
      {
        type: "qcm",
        enonce: repere(2) + "<p>Cette séance. Quel est le sens d'initiative correct du conduit qui permet au bureau de consulter l'historique ?</p>",
        options: [
          "Du poste bureautique vers la réplique en zone démilitarisée, en lecture seule",
          "Du poste bureautique vers le serveur SCADA, en lecture seule",
          "De la réplique vers le poste bureautique, qui reçoit les données",
          "Du serveur SCADA vers le poste bureautique",
        ],
        bonnes: [0],
        explication: "Le bureau initie une lecture vers la réplique ; la réplique est alimentée par une poussée depuis la supervision, si bien qu'aucun flux ne relie directement bureau et supervision.",
        resume: "Conduit C4",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent, <a href=\"#/cours/reseaux-industriels\">Réseaux industriels</a>. Durée d'occupation d'un lien à $100\\ \\mathrm{Mbit/s}$ par une trame de $68$ octets, en ajoutant $20$ octets de préambule et de silence, en microsecondes ?</p>",
        valeur: 7.04,
        unite: "µs",
        tolerance: 0.01,
        explication: "$t_f = 8 \\times (68 + 20)/10^8 = 7{,}04\\ \\mathrm{\\mu s}$.",
        resume: "Trame Ethernet",
      },
      {
        type: "vraiFaux",
        enonce: repere(4) + "<p>Cours précédent, <a href=\"#/cours/reseaux-industriels\">Réseaux industriels</a>. Dans un cycle Modbus RTU, un esclave hors service ne coûte que la durée de la requête qui lui est adressée.</p>",
        reponse: false,
        explication: "Il coûte la requête plus le délai d'expiration, multipliés par $1 + r$ avec $r$ répétitions, à chaque cycle.",
        resume: "Esclave absent",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours <a href=\"#/cours/reseaux-electriques-et-per-unit\">Réseaux électriques et per unit</a>. Impédance de base au tableau général pour $S_b = 1\\ \\mathrm{MVA}$ et $U_b = 410\\ \\mathrm{V}$, en milliohms ?</p>",
        valeur: 168.1,
        unite: "mΩ",
        tolerance: 0.01,
        explication: "$Z_b = U_b^2/S_b = 410^2/10^6 = 0{,}1681\\ \\mathrm{\\Omega} = 168{,}1\\ \\mathrm{m\\Omega}$.",
        resume: "Impédance de base",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours <a href=\"#/cours/revision-8-et-etude-de-cas-variateur\">Révision 8 et étude de cas variateur</a>. Le bus continu d'un variateur a une capacité de $2{,}2\\ \\mathrm{mF}$. Énergie qu'il absorbe pendant un freinage qui fait monter sa tension de $540$ à $750\\ \\mathrm{V}$, en joules ?</p>",
        valeur: 0.5 * 2.2e-3 * (750 * 750 - 540 * 540),
        unite: "J",
        tolerance: 0.01,
        explication: "$W = \\tfrac12 C\\,(V_2^2 - V_1^2) = 0{,}5 \\times 2{,}2 \\times 10^{-3} \\times (562\\,500 - 291\\,600) = 298{,}0\\ \\mathrm{J}$.",
        resume: "Énergie du bus",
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
    titre: "Où en suis-je sur la supervision et sa sécurité ?",
  });
  if (auto) ressources.push(auto);
}
