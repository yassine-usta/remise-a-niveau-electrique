/* ==========================================================================
   cours/boucles-4-20-ma-et-signaux-industriels/cours.js
   Boucles 4-20 mA et signaux industriels : comparaison tension et courant
   en fonction de la longueur du câble, boucle animée avec budget de tension
   et diagramme de charge, loi de transfert avec point déplaçable, seuils de
   défaut et lecteur de balayage, exercices, quiz, cartes, révision espacée
   et auto-évaluation.
   Le module n'utilise que l'objet api et le DOM de sa racine.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* Constantes physiques et données de référence de la séance. */
const RHO20 = 0.0172;
const ALPHA = 0.00393;
const RHO40 = RHO20 * (1 + ALPHA * 20);
const SECTIONS = [0.5, 0.75, 1, 1.5];
const RS_PARAFOUDRE = 4.4;
const RN_TRANSMETTEUR = 1e6;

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
  return (valeur > 0 ? "+" : "") + nb(api, valeur, decimales);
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

/* --------------------------------------------------------------------------
   Modèles
   -------------------------------------------------------------------------- */

/**
 * Budget de tension d'une boucle deux fils. Courants en ampères.
 * Hors zone de fonctionnement, le transmetteur ne peut plus imposer son
 * courant : le modèle retient alors le courant limité par la tension
 * disponible, (Ualim - Us - UTmin) / Rtot, approximation d'un décrochage.
 */
function budget(p) {
  const rc = (p.rho * p.longueur) / p.section;
  const rtot = p.rl + 2 * rc + p.rs;
  const utDemande = p.ualim - p.us - rtot * p.icons;
  const decroche = utDemande < p.utmin;
  const ilim = Math.max(0, (p.ualim - p.us - p.utmin) / rtot);
  const i = decroche ? Math.min(p.icons, ilim) : p.icons;
  const ut = p.ualim - p.us - rtot * i;
  const rmax = (p.ualim - p.us - p.utmin) / p.icons;
  const lmax = ((rmax - p.rl - p.rs) * p.section) / (2 * p.rho);
  return { rc, rtot, i, ut, utDemande, marge: utDemande - p.utmin, decroche, rmax, lmax };
}

/** Valeur physique correspondant à un courant, loi affine 4-20 mA. */
function versGrandeur(imA, x0, x1) {
  return x0 + ((x1 - x0) * (imA - 4)) / 16;
}

/* --------------------------------------------------------------------------
   Initialisation et nettoyage
   -------------------------------------------------------------------------- */

export async function init(racine, api) {
  detruire();
  brancherRenvois(racine, api);
  construireDessinsStatiques(racine, api);
  construireMinitest(racine, api);
  construireRobustesse(racine, api);
  construireBudget(racine, api);
  construireTransfert(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(racine.querySelectorAll(".formule-cle, .encadre, #f-comparatif, #e-statut-tableau, #h-tableau, #j-tableau"), {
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
    ["#d-comparaison-figure svg", 2.2],
    ["#e-montages-figure svg", 2.4],
    ["#e-defauts-figure svg", 2.4],
    ["#f-schema-principal svg", 2.8],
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
      id: "c1-ligne",
      titre: "Résistance d'une paire de conducteurs",
      niveau: "fondamental",
      enonce:
        "<p>Un transmetteur est relié à l'armoire par $100\\ \\mathrm{m}$ de câble à deux conducteurs de cuivre de $0{,}5\\ \\mathrm{mm^2}$, à $20\\ ^\\circ\\mathrm{C}$ ($\\rho = 0{,}0172\\ \\Omega\\,\\mathrm{mm^2/m}$). Quelle résistance le courant de boucle rencontre-t-il dans le câble, aller et retour, en ohms ?</p>",
      valeur: (2 * RHO20 * 100) / 0.5,
      unite: "Ω",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Résistance aller et retour",
      etapes: [
        { texte: "Un conducteur : $R_c = \\rho L/S = 0{,}0172 \\times 100/0{,}5 = 3{,}44\\ \\Omega$." },
        { texte: "Le courant parcourt l'aller et le retour : $2R_c = 6{,}88\\ \\Omega$." },
        { texte: "C'est faible devant une résistance de lecture de $250\\ \\Omega$.", note: "À $40\\ ^\\circ\\mathrm{C}$, il faudrait multiplier par $1 + 0{,}00393 \\times 20 = 1{,}079$." },
      ],
      visuelCorrection: correctionEtapes(
        ["Rc = ρ L / S = 0,0172 × 100 / 0,5 = 3,44 Ω", "aller + retour : 2 Rc = 6,88 Ω", "à comparer à RL = 250 Ω : 2,8 %"],
        "Le câble compte deux fois."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c2-maille",
      titre: "Tension restante dans une maille",
      niveau: "fondamental",
      enonce:
        "<p>Une source de $24\\ \\mathrm{V}$ alimente, en série, une résistance de $250\\ \\Omega$ et un appareil inconnu. Un courant de $20\\ \\mathrm{mA}$ circule. Quelle tension reste aux bornes de l'appareil inconnu, en volts ?</p>",
      valeur: 24 - 0.02 * 250,
      unite: "V",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Tension aux bornes de l'appareil",
      etapes: [
        { texte: "Chute dans la résistance : $250 \\times 0{,}020 = 5\\ \\mathrm{V}$." },
        { texte: "Loi des mailles : $U = 24 - 5 = 19\\ \\mathrm{V}$." },
        { texte: "C'est exactement le raisonnement du budget de tension d'une boucle, où l'appareil inconnu est le transmetteur.", note: "Le courant est le même dans les deux éléments en série." },
      ],
      visuelCorrection: correctionEtapes(["UR = 250 Ω × 0,020 A = 5 V", "maille : 24 V = 5 V + U", "U = 19 V aux bornes de l'appareil"], "Loi des mailles dans un circuit série."),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "c3-affine",
      titre: "Lecture d'une échelle affine",
      niveau: "fondamental",
      enonce:
        "<p>Une grandeur varie linéairement de $-20\\ ^\\circ\\mathrm{C}$ à $80\\ ^\\circ\\mathrm{C}$ quand un courant varie de $4$ à $20\\ \\mathrm{mA}$. Quelle température correspond à $8\\ \\mathrm{mA}$ ?</p>",
      valeur: -20 + ((8 - 4) / 16) * 100,
      unite: "°C",
      tolerance: 0.01,
      chiffres: 3,
      libelleChamp: "Température",
      etapes: [
        { texte: "Fraction de l'étendue : $(8 - 4)/(20 - 4) = 0{,}25$." },
        { texte: "$T = -20 + 0{,}25 \\times (80 - (-20)) = -20 + 25 = 5\\ ^\\circ\\mathrm{C}$." },
        { texte: "Piège : l'étendue vaut $100\\ ^\\circ\\mathrm{C}$, pas $80$.", note: "Le début d'échelle négatif ne change pas la méthode." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Échelle -20 à 80 °C sur 4-20 mA",
          xTitre: "courant",
          xUnite: "mA",
          yTitre: "température",
          yUnite: "°C",
          xMin: 0,
          xMax: 24,
          yMin: -50,
          yMax: 110,
          series: [{ id: "t", nom: "T = -20 + 100 (I - 4) / 16", fonction: (i) => -20 + ((i - 4) / 16) * 100 }],
          surDessin({ c, repere: r, couleurs }) {
            ligneV(c, r, couleurs, 8, [1, 3], "8 mA", true);
            disque(c, r, couleurs, 8, 5, "5 °C");
          },
        });
      },
    })
  );
}

/* --------------------------------------------------------------------------
   D. Tension contre courant : curseurs, tracé, valeurs
   -------------------------------------------------------------------------- */

function construireRobustesse(racine, api) {
  if (!racine.querySelector("#d-robustesse-trace")) return;
  const etat = { es: 0.5, rin: 100, mesure: 100, sec: 0, longueur: 1000 };
  const UALIM = 21.6;
  const UTMIN = 10.5;
  const RL = 250;

  function erreurs(longueur) {
    const s = SECTIONS[etat.sec];
    const rc = (RHO40 * longueur) / s;
    const v = (10 * etat.mesure) / 100;
    const rin = etat.rin * 1e3;
    const lu = (v * rin) / (rin + 2 * rc) + etat.es;
    const errV = ((lu - v) / 10) * 100;
    const i = (4 + (16 * etat.mesure) / 100) / 1000;
    const r = RL + 2 * rc;
    const ut = UALIM - etat.es - i * r;
    let ilu;
    if (ut >= UTMIN) ilu = i - etat.es / RN_TRANSMETTEUR;
    else ilu = Math.max(0, (UALIM - etat.es - UTMIN) / r);
    const errI = ((ilu - i) / 0.016) * 100;
    return { errV, errI, ut, rc };
  }

  const trace = api.sim.traceur("#d-robustesse-trace", {
    titre: "Erreur de mesure selon la longueur du câble",
    xTitre: "longueur du câble",
    xUnite: "m",
    yTitre: "erreur",
    yUnite: "% EM",
    xMin: 0,
    xMax: 5000,
    yMin: -30,
    yMax: 30,
    ratio: 0.45,
    echantillons: 500,
    series: [
      { id: "v", nom: "transmission en tension 0-10 V", epaisseur: 2.2, couleur: "serie-5" },
      { id: "i", nom: "boucle en courant 4-20 mA", epaisseur: 2.6, couleur: "serie-1" },
    ],
    surDessin({ c, repere: r, couleurs }) {
      ligneH(c, r, couleurs, 0, "", [1, 3]);
      ligneV(c, r, couleurs, etat.longueur, [1, 3], nb(api, etat.longueur, 0) + " m");
    },
  });
  if (trace) ressources.push(trace);

  const valeurs = api.sim.valeurs("#d-robustesse-valeurs", [
    { id: "rc", libelle: "Résistance d'un conducteur Rc", format: (v) => v },
    { id: "ev", libelle: "Erreur en tension", format: (v) => v },
    { id: "ei", libelle: "Erreur en courant", format: (v) => v },
    { id: "ut", libelle: "Tension aux bornes du transmetteur UT", format: (v) => v },
    { id: "etat", libelle: "État de la boucle", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    if (trace) {
      trace.definirFonction("v", (l) => erreurs(l).errV);
      trace.definirFonction("i", (l) => erreurs(l).errI);
    }
    const e = erreurs(etat.longueur);
    if (valeurs) {
      valeurs.maj({
        rc: nb(api, e.rc, 2) + " Ω",
        ev: signe(api, e.errV, 3) + " % de l'étendue",
        ei: signe(api, e.errI, Math.abs(e.errI) < 0.01 ? 5 : 2) + " % de l'étendue",
        ut: nb(api, e.ut, 2) + " V pour UT,min = 10,5 V",
        etat: e.ut >= UTMIN ? "en fonctionnement, marge " + nb(api, e.ut - UTMIN, 2) + " V" : "décroché : le courant n'est plus imposé",
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#d-robustesse-curseurs",
    [
      { id: "es", libelle: "Tension parasite série e<sub>s</sub>", min: 0, max: 2, pas: 0.05, valeur: etat.es, unite: "V", chiffres: 2 },
      { id: "rin", libelle: "Résistance d'entrée de la carte tension", min: 10, max: 1000, pas: 10, valeur: etat.rin, unite: "kΩ" },
      { id: "mesure", libelle: "Valeur transmise", min: 0, max: 100, pas: 1, valeur: etat.mesure, unite: "% EM" },
      { id: "sec", libelle: "Section des conducteurs", min: 0, max: 3, pas: 1, valeur: etat.sec, format: (v) => nb(api, SECTIONS[Math.round(v)], 2) + " mm²" },
      { id: "longueur", libelle: "Longueur détaillée sous le tracé", min: 0, max: 5000, pas: 10, valeur: etat.longueur, unite: "m" },
    ],
    (v) => {
      etat.es = v.es;
      etat.rin = v.rin;
      etat.mesure = v.mesure;
      etat.sec = Math.round(v.sec);
      etat.longueur = v.longueur;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);
  rendre();
}

/* --------------------------------------------------------------------------
   E. Budget de tension : boucle animée, barre, curseurs, diagramme de charge
   -------------------------------------------------------------------------- */

function construireBudget(racine, api) {
  const conteneur = racine.querySelector("#e-budget-vivant");
  if (!conteneur) return;
  const etat = { ualim: 21.6, longueur: 220, sec: 0, rl: 250, us: 2.0, utmin: 10.5, icons: 22, decalage: 0, dernier: 0 };

  /* Boucle : rectangle parcouru dans le sens horaire, sens conventionnel. */
  const BOUCLE = [
    [60, 60],
    [600, 60],
    [600, 240],
    [60, 240],
    [60, 60],
  ];
  const PERIMETRE = 1440;
  const NB_DISQUES = 24;

  function pointSurBoucle(s) {
    let reste = ((s % PERIMETRE) + PERIMETRE) % PERIMETRE;
    for (let k = 0; k < BOUCLE.length - 1; k += 1) {
      const [x0, y0] = BOUCLE[k];
      const [x1, y1] = BOUCLE[k + 1];
      const longueur = Math.abs(x1 - x0) + Math.abs(y1 - y0);
      if (reste <= longueur) {
        const t = reste / longueur;
        return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      }
      reste -= longueur;
    }
    return BOUCLE[0];
  }

  const svg = svgEl("svg", {
    viewBox: "0 0 960 300",
    role: "img",
    "aria-label": "Boucle deux fils animée : alimentation, résistance de câble, appareils en série, transmetteur, résistance de câble retour et résistance de lecture, avec une barre qui décompose la tension d'alimentation",
  });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-bu-fl") + "</defs>" + TRAITS + ' stroke-width="1.8">';
  d += '<circle cx="60" cy="150" r="22" stroke-width="2.2"/>';
  d += '<path d="M60 128V60H200M250 60H360M420 60H600V124M600 176V240H410M360 240H220M170 240H60V172"/>';
  d += '<rect x="200" y="52" width="50" height="16" rx="2"/>';
  d += '<rect x="360" y="46" width="60" height="28" rx="5"/>';
  d += '<rect x="360" y="232" width="50" height="16" rx="2"/>';
  d += '<rect x="170" y="232" width="50" height="16" rx="2" stroke-width="2.6"/>';
  d += '<circle cx="600" cy="150" r="26" stroke-width="2.4"/>';
  d += '<path d="M600 134V164" marker-end="url(#e-bu-fl)" stroke-width="1.6"/>';
  d += '<path d="M60 240V258M48 258H72M53 264H67M58 270H62"/>';
  d += '<path d="M750 270V30" stroke-width="1.2"/>';
  d += "</g>" + ECRITS;
  d += texte(52, 120, "+") + texte(54, 190, "-");
  d += texte(608, 120, "+") + texte(608, 196, "-");
  d += texte(200, 44, "Rc") + texte(364, 36, "Us") + texte(360, 270, "Rc") + texte(170, 270, "RL");
  d += texte(76, 286, "0 V, référence");
  d += texte(632, 154, "transmetteur");
  d += texte(756, 22, "budget de tension");
  d += "</g>";
  decor.innerHTML = d;
  svg.appendChild(decor);

  const groupeDisques = svgEl("g", { fill: "currentColor", stroke: "none" });
  const disques = [];
  for (let k = 0; k < NB_DISQUES; k += 1) {
    const c = svgEl("circle", { r: "3.6", opacity: "0.85" });
    groupeDisques.appendChild(c);
    disques.push(c);
  }
  const barre = svgEl("g", { stroke: "currentColor", "stroke-width": "1" });
  const etiquettes = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(groupeDisques, barre, etiquettes);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function parametres() {
    return {
      ualim: etat.ualim,
      longueur: etat.longueur,
      section: SECTIONS[etat.sec],
      rho: RHO40,
      rl: etat.rl,
      rs: RS_PARAFOUDRE,
      us: etat.us,
      utmin: etat.utmin,
      icons: etat.icons / 1000,
    };
  }

  function placerDisques() {
    for (let k = 0; k < NB_DISQUES; k += 1) {
      const [x, y] = pointSurBoucle(etat.decalage + (k * PERIMETRE) / NB_DISQUES);
      disques[k].setAttribute("cx", x.toFixed(1));
      disques[k].setAttribute("cy", y.toFixed(1));
    }
  }

  const ECHELLE = 240 / 36;
  function rendreBarre(b) {
    const p = parametres();
    const segments = [
      { nom: "RL", v: p.rl * b.i, style: "fill: var(--serie-1)" },
      { nom: "câble", v: (2 * b.rc + p.rs) * b.i, style: "fill: var(--serie-6)" },
      { nom: "Us", v: p.us, style: "fill: var(--serie-4)" },
      { nom: "UT,min", v: p.utmin, style: "fill: var(--serie-2)" },
    ];
    let html = "";
    let labels = "";
    let y = 270;
    for (const seg of segments) {
      const h = Math.max(0, seg.v * ECHELLE);
      const haut = Math.max(30, y - h);
      if (y > 30) {
        html += '<rect x="760" y="' + haut.toFixed(1) + '" width="40" height="' + (y - haut).toFixed(1) + '" style="' + seg.style + '" fill-opacity="0.7"/>';
        if (y - haut >= 11) labels += texte(806, (y + haut) / 2 + 4, seg.nom + " " + nb(api, seg.v, 2) + " V");
      }
      y -= h;
    }
    const marge = b.decroche ? p.ualim - p.us - p.utmin - (p.rl + 2 * b.rc + p.rs) * b.i : b.marge;
    const sommet = 270 - p.ualim * ECHELLE;
    if (!b.decroche && marge > 0) {
      const haut = Math.max(30, sommet);
      html += '<rect x="760" y="' + haut.toFixed(1) + '" width="40" height="' + Math.max(0, y - haut).toFixed(1) + '" fill="none" stroke-dasharray="1 3"/>';
      if (y - haut >= 11) labels += texte(806, (y + haut) / 2 + 4, "marge " + nb(api, marge, 2) + " V");
    }
    if (b.decroche) {
      const manque = (p.rl + 2 * b.rc + p.rs) * p.icons + p.us + p.utmin - p.ualim;
      const haut = Math.max(30, sommet - manque * ECHELLE);
      html += '<rect x="760" y="' + haut.toFixed(1) + '" width="40" height="' + Math.max(0, sommet - haut).toFixed(1) + '" fill="none" stroke-dasharray="6 4" stroke-width="1.6"/>';
      labels += texte(560, 292, "manque " + nb(api, manque, 2) + " V au courant demandé");
    }
    html += '<path d="M754 ' + sommet.toFixed(1) + 'H806" stroke-width="2"/>';
    labels += texte(712, sommet + 4, "Ualim");
    barre.innerHTML = html;
    return labels;
  }

  const valeurs = api.sim.valeurs("#e-budget-valeurs", [
    { id: "rc", libelle: "Résistance d'un conducteur Rc à 40 °C", format: (v) => v },
    { id: "rtot", libelle: "Résistance totale Rtot = RL + 2 Rc + 4,4 Ω de parafoudre", format: (v) => v },
    { id: "i", libelle: "Courant de boucle réel", format: (v) => v },
    { id: "ul", libelle: "Tension lue UL = RL I", format: (v) => v },
    { id: "ut", libelle: "Tension aux bornes du transmetteur UT", format: (v) => v },
    { id: "marge", libelle: "Marge UT - UT,min au courant demandé", format: (v) => v },
    { id: "rmax", libelle: "Charge maximale Rmax au courant demandé", format: (v) => v },
    { id: "lmax", libelle: "Longueur maximale de câble", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  const charge = api.sim.traceur("#e-budget-charge", {
    titre: "Diagramme de charge",
    xTitre: "tension d'alimentation",
    xUnite: "V",
    yTitre: "résistance de boucle",
    yUnite: "Ω",
    xMin: 10,
    xMax: 36,
    yMin: 0,
    yMax: 1200,
    ratio: 0.42,
    series: [
      { id: "r20", nom: "charge maximale à 20 mA", epaisseur: 1.8, couleur: "serie-3" },
      { id: "r22", nom: "charge maximale à 22 mA", epaisseur: 1.8, couleur: "serie-5" },
      { id: "rd", nom: "charge maximale au courant demandé", epaisseur: 2.6, couleur: "serie-1" },
    ],
    surDessin({ c, repere: r, couleurs }) {
      const b = budget(parametres());
      ligneV(c, r, couleurs, etat.ualim, [1, 3]);
      disque(c, r, couleurs, etat.ualim, b.rtot, "Rtot = " + nb(api, b.rtot, 0) + " Ω", 5);
    },
  });
  if (charge) ressources.push(charge);

  function droite(i) {
    return (u) => {
      const r = (u - etat.us - etat.utmin) / i;
      return r >= 0 ? r : NaN;
    };
  }

  function rendre() {
    const p = parametres();
    const b = budget(p);
    let labels = rendreBarre(b);
    labels += texte(200, 90, "2 Rc = " + nb(api, 2 * b.rc, 2) + " Ω");
    labels += texte(160, 222, "UL = " + nb(api, p.rl * b.i, 2) + " V");
    labels += texte(632, 172, "UT = " + nb(api, b.ut, 2) + " V");
    labels += texte(92, 154, nb(api, p.ualim, 1) + " V");
    labels += texte(250, 160, "I = " + nb(api, b.i * 1000, 2) + " mA" + (b.decroche ? ", décroché" : ""));
    etiquettes.innerHTML = labels;
    placerDisques();
    if (valeurs) {
      valeurs.maj({
        rc: nb(api, b.rc, 3) + " Ω",
        rtot: nb(api, b.rtot, 2) + " Ω",
        i: nb(api, b.i * 1000, 3) + " mA" + (b.decroche ? " au lieu de " + nb(api, etat.icons, 2) + " mA demandés" : ", imposé par le transmetteur"),
        ul: nb(api, p.rl * b.i, 3) + " V",
        ut: nb(api, b.ut, 3) + " V",
        marge: signe(api, b.marge, 2) + " V" + (b.marge < 0 ? " : la boucle décroche" : ""),
        rmax: nb(api, b.rmax, 1) + " Ω",
        lmax: b.lmax > 0 ? nb(api, b.lmax, 0) + " m" : "aucune : RL et le parafoudre dépassent déjà Rmax",
      });
    }
    if (charge) {
      charge.definirFonction("r20", droite(0.02));
      charge.definirFonction("r22", droite(0.022));
      charge.definirFonction("rd", droite(p.icons));
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-budget-curseurs",
    [
      { id: "ualim", libelle: "Tension d'alimentation minimale U<sub>alim</sub>", min: 12, max: 36, pas: 0.1, valeur: etat.ualim, unite: "V", chiffres: 1 },
      { id: "icons", libelle: "Courant demandé par le transmetteur", min: 3.6, max: 22, pas: 0.1, valeur: etat.icons, unite: "mA", chiffres: 1 },
      { id: "longueur", libelle: "Longueur du câble", min: 0, max: 3000, pas: 10, valeur: etat.longueur, unite: "m" },
      { id: "sec", libelle: "Section des conducteurs", min: 0, max: 3, pas: 1, valeur: etat.sec, format: (v) => nb(api, SECTIONS[Math.round(v)], 2) + " mm²" },
      { id: "rl", libelle: "Résistance de lecture R<sub>L</sub>", min: 50, max: 600, pas: 1, valeur: etat.rl, unite: "Ω" },
      { id: "us", libelle: "Chutes des appareils en série U<sub>s</sub>", min: 0, max: 6, pas: 0.1, valeur: etat.us, unite: "V", chiffres: 1 },
      { id: "utmin", libelle: "Tension minimale du transmetteur U<sub>T,min</sub>", min: 6, max: 16, pas: 0.1, valeur: etat.utmin, unite: "V", chiffres: 1 },
    ],
    (v) => {
      etat.ualim = v.ualim;
      etat.icons = v.icons;
      etat.longueur = v.longueur;
      etat.sec = Math.round(v.sec);
      etat.rl = v.rl;
      etat.us = v.us;
      etat.utmin = v.utmin;
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  /* Le lecteur fournit le temps ; le déplacement des disques est proportionnel au courant réel. */
  const lecteur = api.sim.lecteur("#e-budget-lecteur", {
    de: 0,
    a: 1,
    duree: 4,
    boucle: true,
    auto: false,
    libelle: "Circulation des charges, vitesse proportionnelle au courant",
    rappel: (t) => {
      let delta = t - etat.dernier;
      if (delta < 0) delta += 1;
      if (delta > 0.5) delta = 0;
      etat.dernier = t;
      const b = budget(parametres());
      etat.decalage += delta * ((b.i * 1000) / 22) * 360;
      placerDisques();
    },
  });
  if (lecteur) ressources.push(lecteur);

  rendre();
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.8 }));
}

/* --------------------------------------------------------------------------
   E. Loi de transfert et diagnostic : point déplaçable, curseurs, lecteur
   -------------------------------------------------------------------------- */

function construireTransfert(racine, api) {
  const conteneur = racine.querySelector("#e-transfert-vivant");
  if (!conteneur) return;
  const etat = { i: 12, x0: 0, x1: 10, sb: 3.6, sh: 21 };
  const X = (i) => 70 + i * 27;
  const Y = (p) => 40 + (130 - p) * 1.5;
  const Q = 10 / 65536;

  const svg = svgEl("svg", {
    viewBox: "0 0 760 340",
    role: "img",
    "aria-label": "Loi de transfert 4-20 mA : valeur en pourcentage de l'étendue en fonction du courant, avec zones de défaut hachurées, zones de garde pointillées et point déplaçable sur l'axe du courant",
  });
  const fond = svgEl("g");
  const zones = svgEl("g", { stroke: "none" });
  const decor = svgEl("g");
  let d = "<defs>" + marqueur("e-tr-fl");
  d += '<pattern id="e-tr-hach" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7" stroke="currentColor" stroke-width="1.4"/></pattern>';
  d += '<pattern id="e-tr-pts" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1" fill="currentColor"/></pattern>';
  d += "</defs>";
  fond.innerHTML = d;
  let t = TRAITS + ' stroke-width="1.7">';
  t += '<path d="M60 280H738" marker-end="url(#e-tr-fl)" stroke-width="1.3"/>';
  t += '<path d="M70 290V26" marker-end="url(#e-tr-fl)" stroke-width="1.3"/>';
  t += '<path d="M70 235H718M70 85H718" stroke-dasharray="1 4" stroke-width="1.1"/>';
  for (let i = 0; i <= 24; i += 4) t += '<path d="M' + X(i) + ' 280V286" stroke-width="1.2"/>';
  t += '<path d="M' + X(0) + " " + Y(-25) + "L" + X(3.8) + " " + Y(-1.25) + 'M' + X(20.5) + " " + Y(103.125) + "L" + X(24) + " " + Y(125) + '" stroke-dasharray="6 4" stroke-width="1.6"/>';
  t += '<path d="M' + X(3.8) + " " + Y(-1.25) + "L" + X(20.5) + " " + Y(103.125) + '" stroke-width="2.6"/>';
  t += '<path d="M' + X(0) + ' 312H' + X(24) + '" stroke-dasharray="2 5" stroke-width="1.1"/>';
  t += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  for (let i = 0; i <= 24; i += 4) t += texte(X(i) - (i < 10 ? 3 : 7), 298, String(i));
  t += texte(724, 276, "I (mA)") + texte(78, 24, "valeur en % de l'étendue de mesure");
  t += texte(30, 239, "0 %") + texte(22, 89, "100 %");
  t += texte(70, 334, "point déplaçable : courant de boucle");
  t += "</g>";
  decor.innerHTML = t;
  svg.append(fond, zones, decor);

  const guides = svgEl("path", { fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-dasharray": "6 4" });
  const point = svgEl("circle", { r: "5.5", fill: "currentColor", stroke: "none" });
  const libelles = svgEl("g", { fill: "currentColor", stroke: "none", "font-family": "ui-monospace, monospace", "font-size": "12" });
  svg.append(guides, point, libelles);
  conteneur.appendChild(svg);
  nettoyeurs.push(() => svg.remove());

  function rendreZones() {
    const h = 'y="40" height="240"';
    let z = "";
    z += '<rect x="' + X(0) + '" width="' + (X(etat.sb) - X(0)).toFixed(1) + '" ' + h + ' fill="url(#e-tr-hach)" opacity="0.35"/>';
    if (etat.sb < 3.8) z += '<rect x="' + X(etat.sb).toFixed(1) + '" width="' + (X(3.8) - X(etat.sb)).toFixed(1) + '" ' + h + ' fill="url(#e-tr-pts)" opacity="0.45"/>';
    if (etat.sh > 20.5) z += '<rect x="' + X(20.5).toFixed(1) + '" width="' + (X(etat.sh) - X(20.5)).toFixed(1) + '" ' + h + ' fill="url(#e-tr-pts)" opacity="0.45"/>';
    z += '<rect x="' + X(etat.sh).toFixed(1) + '" width="' + (X(24) - X(etat.sh)).toFixed(1) + '" ' + h + ' fill="url(#e-tr-hach)" opacity="0.35"/>';
    z +=
      '<g fill="currentColor" font-family="ui-monospace, monospace" font-size="11">' +
      texte(X(0) + 4, 54, "défaut") + texte(X(0) + 4, 68, "bas") +
      texte(X(9), 54, "mesure valide, 3,8 à 20,5 mA") +
      texte(X(etat.sh) + 4, 54, "défaut") + texte(X(etat.sh) + 4, 68, "haut") +
      "</g>";
    zones.innerHTML = z;
  }

  function etatVoie(i) {
    if (i <= etat.sb) return "défaut bas : rupture, polarité ou alarme du transmetteur, valeur rejetée";
    if (i < 3.8) return "zone de garde basse : dernière valeur valide maintenue, temporisation";
    if (i < 4) return "mesure valide sous le début d'échelle";
    if (i <= 20) return "mesure valide";
    if (i <= 20.5) return "mesure valide au-delà de la fin d'échelle";
    if (i < etat.sh) return "zone de garde haute : dernière valeur valide maintenue, temporisation";
    return "défaut haut : court-circuit ou alarme du transmetteur, valeur rejetée";
  }

  const valeurs = api.sim.valeurs("#e-transfert-valeurs", [
    { id: "i", libelle: "Courant de boucle I", format: (v) => v },
    { id: "ul", libelle: "Tension lue sur 250 Ω", format: (v) => v },
    { id: "code", libelle: "Code d'une carte 0-10 V, 16 bits", format: (v) => v },
    { id: "pct", libelle: "Pourcentage de l'étendue (I - 4) / 16", format: (v) => v },
    { id: "naif", libelle: "Valeur d'une mise à l'échelle naïve", format: (v) => v },
    { id: "etat", libelle: "État de la voie", format: (v) => v },
  ]);
  if (valeurs) ressources.push(valeurs);

  let poignee = null;
  let lecteur = null;
  let synchro = false;

  function rendre() {
    const i = etat.i;
    const pct = ((i - 4) / 16) * 100;
    const x = X(i);
    const y = Y(pct);
    guides.setAttribute("d", "M" + x.toFixed(1) + " 312V" + y.toFixed(1) + "H70");
    point.setAttribute("cx", x.toFixed(1));
    point.setAttribute("cy", y.toFixed(1));
    const grandeur = versGrandeur(i, etat.x0, etat.x1);
    libelles.innerHTML =
      texte(76, y - 7, nb(api, pct, 1) + " %") +
      texte(x < 560 ? x + 10 : x - 170, Math.min(272, Math.max(84, y + 20)), nb(api, grandeur, 2) + " bar, " + nb(api, i, 2) + " mA");
    if (valeurs) {
      const ul = 250 * i * 1e-3;
      const code = Math.min(65535, Math.max(0, Math.round(ul / Q)));
      const valide = i > etat.sb && i < etat.sh && i >= 3.8 && i <= 20.5;
      valeurs.maj({
        i: nb(api, i, 2) + " mA",
        ul: nb(api, ul, 4) + " V",
        code: String(code) + " sur 65 535",
        pct: signe(api, pct, 2) + " %",
        naif: nb(api, grandeur, 3) + " bar" + (valide ? "" : ", sans signification physique"),
        etat: etatVoie(i),
      });
    }
  }

  function appliquer(i, source) {
    if (synchro) return;
    synchro = true;
    etat.i = Math.min(24, Math.max(0, Number(i)));
    rendre();
    if (source !== "poignee" && poignee) poignee.set(etat.i, false);
    if (source !== "lecteur" && lecteur && typeof lecteur.suivre === "function") lecteur.suivre(etat.i);
    synchro = false;
  }

  poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: X(0), y: 312 },
    a: { x: X(24), y: 312 },
    min: 0,
    max: 24,
    pas: 0.05,
    valeur: etat.i,
    unite: "mA",
    libelle: "Courant de boucle",
    diffuserAuDepart: false,
    format: (m) => nb(api, typeof m === "number" ? m : m.valeur, 2) + " mA",
    rappel(m) {
      appliquer(typeof m === "number" ? m : m.valeur, "poignee");
    },
  });
  if (poignee) ressources.push(poignee);

  const curseurs = api.sim.curseurs(
    "#e-transfert-curseurs",
    [
      { id: "x0", libelle: "Début d'échelle x<sub>0</sub>, à 4 mA", min: -5, max: 5, pas: 0.5, valeur: etat.x0, unite: "bar", chiffres: 1 },
      { id: "x1", libelle: "Fin d'échelle x<sub>1</sub>, à 20 mA", min: 6, max: 25, pas: 0.5, valeur: etat.x1, unite: "bar", chiffres: 1 },
      { id: "sb", libelle: "Seuil de défaut bas", min: 3, max: 3.8, pas: 0.05, valeur: etat.sb, unite: "mA", chiffres: 2 },
      { id: "sh", libelle: "Seuil de défaut haut", min: 20.5, max: 23, pas: 0.05, valeur: etat.sh, unite: "mA", chiffres: 2 },
    ],
    (v) => {
      etat.x0 = v.x0;
      etat.x1 = v.x1;
      etat.sb = v.sb;
      etat.sh = v.sh;
      rendreZones();
      rendre();
    }
  );
  if (curseurs) ressources.push(curseurs);

  lecteur = api.sim.lecteur("#e-transfert-lecteur", {
    de: 0,
    a: 24,
    duree: 12,
    boucle: true,
    auto: false,
    libelle: "Balayage du courant de 0 à 24 mA",
    rappel: (valeur) => appliquer(valeur, "lecteur"),
  });
  if (lecteur) ressources.push(lecteur);

  rendreZones();
  appliquer(12, null);
  ressources.push(api.dessiner(decor, { declencheur: conteneur, duree: 1.6 }));
}

/* --------------------------------------------------------------------------
   K. Exercices
   -------------------------------------------------------------------------- */

/** Boucle ouverte annotée pour l'exercice de diagnostic. */
function dessinBoucleDiagnostic() {
  let d = "<defs>" + marqueur("k-di-fl") + "</defs>" + TRAITS + ' stroke-width="1.7">';
  d += '<circle cx="60" cy="120" r="20" stroke-width="2.2"/>';
  d += '<path d="M60 100V50H300M360 50H560V98M560 142V190H200M150 190H60V140"/>';
  d += '<rect x="300" y="38" width="60" height="24" rx="4"/>';
  d += '<rect x="150" y="182" width="50" height="16" rx="2" stroke-width="2.4"/>';
  d += '<circle cx="560" cy="120" r="22" stroke-width="2.2"/>';
  d += '<path d="M560 108V130" marker-end="url(#k-di-fl)" stroke-width="1.4"/>';
  d += '<path d="M380 190V190" stroke-width="1"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(52, 96, "+") + texte(84, 124, "24,0 V mesurés");
  d += texte(306, 30, "parafoudre") + texte(296, 84, "24,0 V à ses bornes");
  d += texte(148, 216, "RL : 0,00 V");
  d += texte(500, 162, "transmetteur") + texte(500, 176, "UT = 0,0 V");
  d += texte(330, 210, "câble retour, bornier") + texte(330, 224, "continuité vérifiée");
  d += texte(170, 30, "I = 0,00 mA");
  d += "</g>";
  return d;
}

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  /* Fondamental 1 : mise à l'échelle inverse */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k1-echelle",
      titre: "Température lue sur un transmetteur",
      niveau: "fondamental",
      enonce:
        "<p>Le transmetteur de température des paliers est réglé de $0$ à $150\\ ^\\circ\\mathrm{C}$ sur $4$-$20\\ \\mathrm{mA}$. La carte mesure $15{,}2\\ \\mathrm{mA}$. Quelle température le transmetteur indique-t-il ?</p>",
      valeur: ((15.2 - 4) / 16) * 150,
      unite: "°C",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Température",
      etapes: [
        { texte: "Fraction de l'étendue : $(15{,}2 - 4)/16 = 11{,}2/16 = 0{,}70$." },
        { texte: "$T = 0 + 0{,}70 \\times 150 = 105\\ ^\\circ\\mathrm{C}$." },
        { texte: "Contrôle : $15{,}2\\ \\mathrm{mA}$ est entre $12\\ \\mathrm{mA}$, mi-échelle, et $20\\ \\mathrm{mA}$ : la température est entre $75$ et $150\\ ^\\circ\\mathrm{C}$.", note: "Avec l'alarme à $90\\ ^\\circ\\mathrm{C}$ et l'arrêt à $100\\ ^\\circ\\mathrm{C}$ supposés dans le cours Capteurs industriels, le moteur serait déjà arrêté." },
      ],
      visuelCorrection(conteneur, moteur) {
        traceCorrection(moteur, conteneur, {
          titre: "Loi 0-150 °C sur 4-20 mA",
          xTitre: "courant",
          xUnite: "mA",
          yTitre: "température",
          yUnite: "°C",
          xMin: 0,
          xMax: 24,
          yMin: -40,
          yMax: 190,
          series: [{ id: "t", nom: "T = 150 (I - 4) / 16", fonction: (i) => ((i - 4) / 16) * 150 }],
          surDessin({ c, repere: r, couleurs }) {
            ligneV(c, r, couleurs, 15.2, [1, 3], "15,2 mA", true);
            ligneH(c, r, couleurs, 105, "105 °C", [7, 5], true);
            disque(c, r, couleurs, 15.2, 105);
          },
        });
      },
    })
  );

  /* Fondamental 2 : charge maximale */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k2-charge",
      titre: "Charge maximale d'un transmetteur",
      niveau: "fondamental",
      enonce:
        "<p>Un transmetteur deux fils exige $12\\ \\mathrm{V}$ à ses bornes et peut émettre jusqu'à $22\\ \\mathrm{mA}$ en alarme. Il est alimenté sous $24\\ \\mathrm{V}$, sans autre appareil en série. Quelle résistance totale de boucle, câble et lecture compris, ne faut-il pas dépasser, en ohms ?</p>",
      valeur: (24 - 12) / 0.022,
      unite: "Ω",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Charge maximale",
      etapes: [
        { texte: "Tension disponible pour la charge : $24 - 12 = 12\\ \\mathrm{V}$." },
        { texte: "Au courant maximal : $R_{\\max} = 12/0{,}022 = 545{,}5\\ \\Omega$." },
        { texte: "Calculée à $20\\ \\mathrm{mA}$, on aurait trouvé $600\\ \\Omega$ : une boucle de $580\\ \\Omega$ passerait le test mais perdrait l'alarme haute.", note: "Avec une alimentation à $-10\\ \\%$, soit $21{,}6\\ \\mathrm{V}$, la limite tombe à $436\\ \\Omega$." },
      ],
      visuelCorrection: correctionEtapes(
        ["tension pour la charge : 24 V - 12 V = 12 V", "Rmax = 12 V / 0,022 A = 545,5 Ω", "à 20 mA : 600 Ω, valeur trop optimiste", "à 21,6 V et 22 mA : 436 Ω"],
        "La charge maximale se calcule au courant d'alarme."
      ),
    })
  );

  /* Intermédiaire 1 : longueur maximale avec un isolateur */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k3-longueur",
      titre: "Longueur maximale avec un isolateur",
      niveau: "intermédiaire",
      enonce:
        "<p>Une boucle comprend une alimentation de tension minimale $21{,}6\\ \\mathrm{V}$, un isolateur galvanique qui consomme $1{,}5\\ \\mathrm{V}$, une résistance de lecture de $250\\ \\Omega$ et un transmetteur qui exige $12\\ \\mathrm{V}$ jusqu'à $22\\ \\mathrm{mA}$. Le câble a deux conducteurs de $0{,}75\\ \\mathrm{mm^2}$, de résistivité $0{,}0185\\ \\Omega\\,\\mathrm{mm^2/m}$ à sa température maximale. Quelle longueur de câble ne faut-il pas dépasser, en mètres ?</p>",
      valeur: (((21.6 - 12 - 1.5) / 0.022 - 250) * 0.75) / (2 * 0.0185),
      unite: "m",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Longueur maximale",
      etapes: [
        { texte: "Charge maximale : $R_{\\max} = (21{,}6 - 1{,}5 - 12)/0{,}022 = 8{,}1/0{,}022 = 368{,}2\\ \\Omega$." },
        { texte: "Part disponible pour le câble : $368{,}2 - 250 = 118{,}2\\ \\Omega$, aller et retour." },
        { texte: "$L_{\\max} = 118{,}2 \\times 0{,}75/(2 \\times 0{,}0185) = 2396\\ \\mathrm{m}$." },
        { texte: "La longueur n'est pas le facteur limitant sur un site courant : c'est l'isolateur qui consomme le plus de budget après $R_L$.", note: "Sans isolateur, la longueur maximale passerait à $2396 + 1{,}5/0{,}022 \\times 0{,}75/0{,}037 = 3778\\ \\mathrm{m}$." },
      ],
      visuelCorrection(conteneur, moteur) {
        const ut = (l) => 21.6 - 1.5 - 0.022 * (250 + (2 * 0.0185 * l) / 0.75);
        traceCorrection(moteur, conteneur, {
          titre: "Tension aux bornes du transmetteur à 22 mA",
          xTitre: "longueur du câble",
          xUnite: "m",
          yTitre: "UT",
          yUnite: "V",
          xMin: 0,
          xMax: 4000,
          yMin: 6,
          yMax: 16,
          series: [{ id: "ut", nom: "UT = 21,6 - 1,5 - 0,022 (250 + 2 ρ L / S)", fonction: ut }],
          surDessin({ c, repere: r, couleurs }) {
            ligneH(c, r, couleurs, 12, "UT,min = 12 V", [7, 5], true);
            ligneV(c, r, couleurs, 2395.6, [1, 3], "2396 m", true);
          },
        });
      },
    })
  );

  /* Intermédiaire 2 : fuite entre conducteurs */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k4-fuite",
      titre: "Boîte de jonction humide",
      niveau: "intermédiaire",
      enonce:
        "<p>Dans la boîte de jonction proche d'un transmetteur, l'humidité crée une résistance de fuite de $200\\ \\mathrm{k\\Omega}$ entre les deux conducteurs. La tension aux bornes du transmetteur vaut $15\\ \\mathrm{V}$. Quelle erreur la fuite introduit-elle, en pourcentage de l'étendue de mesure ? Donnez une valeur positive si la mesure est trop forte.</p>",
      valeur: ((15 / 200e3) / 0.016) * 100,
      unite: "%",
      tolerance: 0.02,
      chiffres: 3,
      libelleChamp: "Erreur en % de l'étendue",
      etapes: [
        { texte: "La fuite est en parallèle sur le transmetteur, qui maintient son propre courant : elle ajoute $I_f = U_T/R_f = 15/200\\,000 = 75\\ \\mathrm{\\mu A}$ au courant lu." },
        { texte: "Rapportée à l'étendue de $16\\ \\mathrm{mA}$ : $0{,}075/16 = 0{,}469\\ \\%$, toujours dans le sens d'une mesure trop forte." },
        { texte: "Sur l'échelle de $0$ à $400\\ \\mathrm{mbar}$ : $1{,}9\\ \\mathrm{mbar}$, environ $1{,}9\\ \\mathrm{cm}$ d'eau.", note: "L'erreur augmente quand $U_T$ augmente, c'est-à-dire en bas d'échelle : un bon indice de diagnostic." },
      ],
      visuelCorrection: correctionEtapes(
        ["If = UT / Rf = 15 V / 200 kΩ = 75 µA", "Ilu = Icons + 75 µA : mesure trop forte", "75 µA / 16 mA = 0,469 % de l'étendue", "0-400 mbar : + 1,9 mbar"],
        "Une fuite s'ajoute toujours au courant du transmetteur."
      ),
    })
  );

  /* Avancé : résistance de lecture sous deux contraintes */
  ressources.push(
    api.exercice.numerique(cible, {
      id: "k5-lecture",
      titre: "Résistance de lecture la plus élevée possible",
      niveau: "avancé",
      enonce:
        "<p>On veut exploiter au mieux la carte $0$-$10\\ \\mathrm{V}$ de la boucle de niveau de la section H : tension minimale $21{,}6\\ \\mathrm{V}$, indicateur $2{,}0\\ \\mathrm{V}$, câble $16{,}33\\ \\Omega$ aller et retour, parafoudre $4{,}4\\ \\Omega$, $U_{T,\\min} = 10{,}5\\ \\mathrm{V}$ jusqu'à $22\\ \\mathrm{mA}$. La tension lue ne doit pas dépasser la pleine échelle de $10\\ \\mathrm{V}$, même à $22\\ \\mathrm{mA}$. Quelle valeur maximale de $R_L$ respecte les deux contraintes, en ohms ? La correction discute ensuite la valeur à retenir.</p>",
      valeur: (21.6 - 2.0 - 10.5) / 0.022 - 16.3257 - 4.4,
      unite: "Ω",
      tolerance: 0.01,
      chiffres: 4,
      libelleChamp: "Résistance de lecture maximale",
      etapes: [
        { texte: "Contrainte de budget : $R_L \\leq (21{,}6 - 2{,}0 - 10{,}5)/0{,}022 - 16{,}33 - 4{,}4 = 413{,}6 - 20{,}7 = 392{,}9\\ \\Omega$." },
        { texte: "Contrainte de pleine échelle : $R_L \\times 0{,}022 \\leq 10\\ \\mathrm{V}$, soit $R_L \\leq 454{,}5\\ \\Omega$." },
        { texte: "La plus sévère l'emporte : $R_L \\leq 392{,}9\\ \\Omega$ ; la valeur normalisée immédiatement inférieure de la série E96 est $383\\ \\Omega$." },
        { texte: "Avec $383\\ \\Omega$, la marge tombe à $0{,}22\\ \\mathrm{V}$ : la moindre baisse de l'alimentation ou un afficheur de plus fait décrocher l'alarme. Le pas passe de $0{,}610$ à $0{,}398\\ \\mathrm{\\mu A}$, gain inutile devant l'exactitude du transmetteur. On garde $250\\ \\Omega$.", note: "Optimiser une grandeur qui n'est pas le facteur limitant au prix de la robustesse est un compromis perdant." },
      ],
      visuelCorrection(conteneur, moteur) {
        const ut = (r) => 21.6 - 2.0 - 0.022 * (r + 16.3257 + 4.4);
        traceCorrection(moteur, conteneur, {
          titre: "Les deux contraintes en fonction de RL, à 22 mA",
          xTitre: "résistance de lecture",
          xUnite: "Ω",
          yTitre: "tension",
          yUnite: "V",
          xMin: 100,
          xMax: 600,
          yMin: 0,
          yMax: 18,
          series: [
            { id: "ut", nom: "UT aux bornes du transmetteur", fonction: ut },
            { id: "ul", nom: "UL lue par la carte", fonction: (r) => 0.022 * r },
          ],
          surDessin({ c, repere: r, couleurs }) {
            ligneH(c, r, couleurs, 10.5, "UT,min = 10,5 V", [7, 5], true);
            ligneH(c, r, couleurs, 10, "pleine échelle 10 V", [1, 3]);
            ligneV(c, r, couleurs, 392.9, [1, 3], "392,9 Ω", true);
            ligneV(c, r, couleurs, 454.5, [1, 3], "454,5 Ω");
          },
        });
      },
    })
  );

  /* Diagnostic industriel : lecture des tensions d'une boucle ouverte */
  ressources.push(
    api.exercice.schema(cible, {
      id: "k6-diagnostic",
      titre: "Niveau perdu après un orage",
      niveau: "diagnostic",
      consigne: "Cliquez sur l'élément en défaut.",
      enonce:
        "<p>Après un orage, la mesure de niveau de la bâche est en défaut bas : la carte lit $0\\ \\mathrm{mA}$. Le technicien relève les tensions indiquées sur le schéma, alimentation en service, et vérifie la continuité du câble retour et du bornier. Quel élément est en défaut ?</p>",
      viewBox: "0 0 620 236",
      dessin: dessinBoucleDiagnostic(),
      zones: [
        { x: 36, y: 96, largeur: 48, hauteur: 48, etiquette: "alimentation" },
        { x: 290, y: 30, largeur: 80, hauteur: 40, etiquette: "parafoudre", juste: true },
        { x: 140, y: 172, largeur: 70, hauteur: 36, etiquette: "résistance de lecture" },
        { x: 530, y: 92, largeur: 60, hauteur: 56, etiquette: "transmetteur" },
        { x: 320, y: 176, largeur: 140, hauteur: 26, etiquette: "câble retour" },
      ],
      etapes: [
        { texte: "Courant nul : aucune chute dans les éléments résistifs, $U_L = 0$, et le transmetteur, non alimenté, présente $U_T = 0$." },
        { texte: "Loi des mailles : $24 = U_{\\text{ouverture}} + 0 + 0 + \\dots$ ; toute la tension se retrouve aux bornes de l'élément ouvert." },
        { texte: "Le parafoudre présente $24{,}0\\ \\mathrm{V}$ à ses bornes : son élément série est coupé, typiquement après avoir écoulé une surtension." },
        { texte: "Remède : remplacer la cartouche, vérifier le parafoudre de l'autre extrémité et le transmetteur, puis contrôler le courant à mi-échelle.", note: "Si le transmetteur était ouvert, c'est à ses bornes qu'on lirait $24\\ \\mathrm{V}$." },
      ],
      visuelCorrection: correctionEtapes(
        ["I = 0 : aucune chute dans RL ni dans le câble", "transmetteur non alimenté : UT = 0 V", "maille : 24 V = U(parafoudre) + 0", "toute la tension aux bornes de l'élément ouvert : parafoudre"],
        "Dans une boucle ouverte, la tension se concentre sur l'ouverture."
      ),
    })
  );

  /* Question conceptuelle */
  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "k7-zero-vivant",
      titre: "Pourquoi 4 mA et non 0 mA ?",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul, expliquez les deux raisons pour lesquelles le début d'échelle d'une boucle est fixé à $4\\ \\mathrm{mA}$ plutôt qu'à $0\\ \\mathrm{mA}$, et ce que l'on perd avec un signal $0$-$20\\ \\mathrm{mA}$.</p>",
      motsCles: [
        ["alimente", "alimentation", "energie", "consommation", "consomme", "deux fils", "2 fils"],
        ["rupture", "coupure", "fil coupe", "defaut", "panne", "casse"],
        ["distingu", "differen", "confond", "zero vivant", "zero de mesure", "mesure nulle"],
      ],
      minimum: 2,
      exemple: "Deux ou trois phrases : énergie du transmetteur deux fils, détection de rupture, différence entre zéro de mesure et capteur muet.",
      etapes: [
        { texte: "Un transmetteur deux fils prélève son énergie sur le courant de boucle : il lui faut un courant minimal permanent, de l'ordre de $3{,}5\\ \\mathrm{mA}$, supérieur à sa consommation." },
        { texte: "Un courant nul devient impossible en fonctionnement normal : $0\\ \\mathrm{mA}$ signale une rupture, une polarité inversée ou une alimentation absente, et se distingue d'une mesure en début d'échelle." },
        { texte: "Avec $0$-$20\\ \\mathrm{mA}$, un fil coupé affiche le début d'échelle comme une mesure plausible, et un transmetteur deux fils ne peut pas fonctionner.", note: "C'est le principe du zéro vivant, que l'on retrouve dans le $2$-$10\\ \\mathrm{V}$ des signaux en tension." },
      ],
      visuelCorrection: correctionEtapes(
        ["1. énergie : le transmetteur 2 fils consomme environ 3,5 mA en permanence", "2. diagnostic : 0 mA est impossible en service, donc signe de rupture", "0-20 mA : fil coupé = début d'échelle plausible", "zéro vivant : zéro de mesure distinct du capteur muet"],
        "Les deux raisons du zéro vivant."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz
   -------------------------------------------------------------------------- */

/** Boucle simplifiée pour la question de schéma. */
function dessinBoucleQuiz() {
  let d = "<defs>" + marqueur("l-bo-fl") + "</defs>" + TRAITS + ' stroke-width="1.6">';
  d += '<circle cx="60" cy="100" r="20" stroke-width="2"/>';
  d += '<path d="M60 80V40H220M270 40H480V78M480 122V160H270M220 160H150M110 160H60V120"/>';
  d += '<rect x="220" y="32" width="50" height="16" rx="2"/><rect x="220" y="152" width="50" height="16" rx="2"/>';
  d += '<rect x="110" y="152" width="40" height="16" rx="2" stroke-width="2.4"/>';
  d += '<circle cx="480" cy="100" r="22" stroke-width="2.2"/>';
  d += '<path d="M480 88V110" marker-end="url(#l-bo-fl)" stroke-width="1.4"/>';
  d += "</g>" + ECRITS.replace('font-size="12"', 'font-size="11"');
  d += texte(52, 76, "+") + texte(84, 104, "alimentation 24 V");
  d += texte(226, 26, "câble") + texte(226, 186, "câble");
  d += texte(104, 186, "RL");
  d += texte(510, 104, "transmetteur");
  d += "</g>";
  return d;
}

const VISUELS_QUIZ = [
  etapes(["I = 4 + 16 × 0,5", "= 12 mA"], "Mi-échelle."),
  etapes(["circuit série sans dérivation", "conservation de la charge : même I partout", "une fuite crée une dérivation et rompt l'égalité"], "Loi des nœuds."),
  etapes(["P = 10 × (7,2 - 4) / 16", "= 10 × 0,2", "= 2 bar"], "Mise à l'échelle inverse."),
  etapes(["signal FSK 1200 / 2200 Hz, ± 0,5 mA", "valeur moyenne nulle", "protocole HART"], "Communication superposée."),
  etapes(["UL = RL × I", "= 250 Ω × 0,020 A", "= 5 V"], "Tension lue."),
  etapes(["le transmetteur ajuste UT pour imposer I", "câble, RL et alimentation subissent ce courant", "élément qui fixe I : le transmetteur"], "Qui fixe le courant ?"),
  etapes(["1,2 mA < 3,6 mA", "valeur hors plage : défaut bas", "rejeter la valeur, alarmer, repli"], "Courant hors plage."),
  etapes(["I imposé par le transmetteur", "longueur : chute de tension, pas d'erreur", "tant que UT ≥ UT,min"], "Longueur et mesure."),
  etapes(["Rmax = (24 - 12) / 0,020", "= 12 / 0,020", "= 600 Ω"], "Charge maximale à 20 mA."),
  etapes(["0-20 mA : 0 mA est une mesure valide", "fil coupé = début d'échelle", "aucune détection de rupture"], "Absence de zéro vivant."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Une mesure vaut $50\\ \\%$ de l'étendue. Quel courant circule dans la boucle ?</p>",
        options: ["$10\\ \\mathrm{mA}$", "$12\\ \\mathrm{mA}$", "$8\\ \\mathrm{mA}$", "$16\\ \\mathrm{mA}$"],
        bonnes: [1],
        explication: "$I = 4 + 16 \\times 0{,}5 = 12\\ \\mathrm{mA}$ ; $10\\ \\mathrm{mA}$ serait la mi-échelle d'un $0$-$20\\ \\mathrm{mA}$.",
        resume: "Mi-échelle",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Dans une boucle sans fuite, le courant est le même dans l'alimentation, le câble, la résistance de lecture et le transmetteur.</p>",
        reponse: true,
        explication: "Circuit série sans dérivation : la conservation de la charge impose le même courant partout.",
        resume: "Conservation du courant",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Transmetteur $0$-$10\\ \\mathrm{bar}$, courant lu $7{,}2\\ \\mathrm{mA}$. Pression, en bars ?</p>",
        valeur: 2,
        unite: "bar",
        tolerance: 0.01,
        explication: "$10 \\times (7{,}2 - 4)/16 = 2\\ \\mathrm{bar}$.",
        resume: "Mise à l'échelle",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Quel protocole superpose une communication numérique au courant $4$-$20\\ \\mathrm{mA}$ sans en modifier la valeur moyenne ?</p>",
        motsCles: [["hart"]],
        minimum: 1,
        explication: "Le protocole HART, modulation de fréquence à $1200$ et $2200\\ \\mathrm{Hz}$ d'environ $\\pm 0{,}5\\ \\mathrm{mA}$.",
        resume: "HART",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Tension aux bornes d'une résistance de lecture de $250\\ \\Omega$ à $20\\ \\mathrm{mA}$, en volts ?</p>",
        valeur: 5,
        unite: "V",
        tolerance: 0.01,
        explication: "$250 \\times 0{,}020 = 5\\ \\mathrm{V}$ : $4$-$20\\ \\mathrm{mA}$ devient $1$-$5\\ \\mathrm{V}$.",
        resume: "Résistance de lecture",
      },
      {
        type: "schema",
        enonce: repere(5) + "<p>Sur cette boucle deux fils en fonctionnement normal, quel élément fixe la valeur du courant ?</p>",
        consigne: "Cliquez sur l'élément qui fixe le courant.",
        viewBox: "0 0 620 200",
        dessin: dessinBoucleQuiz(),
        zones: [
          { x: 36, y: 76, largeur: 48, hauteur: 48, etiquette: "alimentation" },
          { x: 214, y: 26, largeur: 62, hauteur: 28, etiquette: "câble aller" },
          { x: 100, y: 146, largeur: 60, hauteur: 28, etiquette: "résistance de lecture" },
          { x: 452, y: 72, largeur: 56, hauteur: 56, etiquette: "transmetteur", juste: true },
        ],
        explication: "Le transmetteur est une source de courant commandée : il ajuste la tension à ses bornes pour imposer le courant ; les autres éléments ne font que consommer de la tension.",
        resume: "Lecture d'une boucle",
      },
      {
        type: "qcm",
        enonce: repere(6) + "<p>La carte lit $1{,}2\\ \\mathrm{mA}$ sur une voie $4$-$20\\ \\mathrm{mA}$. Que doit faire le programme ?</p>",
        options: [
          "Afficher la valeur négative correspondante",
          "Déclarer un défaut bas, rejeter la valeur et appliquer le repli prévu",
          "Afficher le début d'échelle",
          "Ignorer : l'écart est inférieur à $3\\ \\mathrm{mA}$",
        ],
        bonnes: [1],
        explication: "$1{,}2\\ \\mathrm{mA}$ est sous le seuil de $3{,}6\\ \\mathrm{mA}$ : c'est un défaut, pas une mesure.",
        resume: "Défaut bas",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>Doubler la longueur du câble d'une boucle qui garde une marge de tension positive fausse la mesure lue par la carte.</p>",
        reponse: false,
        explication: "Le courant reste imposé par le transmetteur ; seule la tension disponible diminue.",
        resume: "Longueur du câble",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>Alimentation $24\\ \\mathrm{V}$, transmetteur exigeant $12\\ \\mathrm{V}$, aucun autre appareil. Charge maximale calculée à $20\\ \\mathrm{mA}$, en ohms ?</p>",
        valeur: 600,
        unite: "Ω",
        tolerance: 0.01,
        explication: "$(24 - 12)/0{,}020 = 600\\ \\Omega$ ; au courant d'alarme de $22\\ \\mathrm{mA}$, on n'aurait que $545\\ \\Omega$.",
        resume: "Charge maximale",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Pourquoi un signal $0$-$20\\ \\mathrm{mA}$ ne permet-il pas de détecter une rupture de câble ?</p>",
        options: [
          "Parce que son courant maximal est trop faible",
          "Parce que $0\\ \\mathrm{mA}$ y est une mesure valide, le début d'échelle",
          "Parce qu'il exige trois fils",
          "Parce qu'il est incompatible avec une résistance de lecture",
        ],
        bonnes: [1],
        explication: "Sans zéro vivant, un fil coupé affiche le début d'échelle, valeur plausible.",
        resume: "Zéro vivant",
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
      { categorie: "Principe", question: "Pourquoi la résistance du câble ne fausse-t-elle pas une mesure $4$-$20\\ \\mathrm{mA}$ ?", reponse: "Le transmetteur impose le courant, identique dans tout le circuit série ; le câble consomme seulement de la tension." },
      { categorie: "Échelle", question: "Courant pour une mesure $x$ entre $x_0$ et $x_1$ ?", reponse: "$I = 4 + 16\\,(x - x_0)/(x_1 - x_0)$ en milliampères ; $12\\ \\mathrm{mA}$ à mi-échelle." },
      { categorie: "Lecture", question: "Que donne une résistance de $250\\ \\Omega$ ?", reponse: "$1$-$5\\ \\mathrm{V}$ pour $4$-$20\\ \\mathrm{mA}$, $0{,}121\\ \\mathrm{W}$ à $22\\ \\mathrm{mA}$ ; elle satisfait aussi la résistance minimale du protocole HART." },
      { categorie: "Budget", question: "Condition de fonctionnement d'une boucle deux fils ?", reponse: "$U_{\\text{alim,min}} - U_s - R_{\\text{tot}}I_{\\max} \\geq U_{T,\\min}$, au courant d'alarme haut, avec une marge." },
      { categorie: "Charge", question: "Charge maximale admissible ?", reponse: "$R_{\\max} = (U_{\\text{alim,min}} - U_s - U_{T,\\min})/I_{\\max}$ ; c'est la droite du diagramme de charge des fiches." },
      { categorie: "Raccordement", question: "Deux, trois ou quatre fils : qui fournit l'énergie ?", reponse: "Deux fils : la boucle ; trois fils : une alimentation séparée, $0\\ \\mathrm{V}$ commun ; quatre fils : l'alimentation propre du transmetteur, sortie active vers entrée passive." },
      { categorie: "Défauts", question: "Seuils de la recommandation NAMUR NE 43 ?", reponse: "Mesure de $3{,}8$ à $20{,}5\\ \\mathrm{mA}$ ; défaut à $3{,}6\\ \\mathrm{mA}$ ou moins et à $21\\ \\mathrm{mA}$ ou plus." },
      { categorie: "Diagnostic", question: "Où se trouve la tension dans une boucle ouverte ?", reponse: "Toute la tension d'alimentation apparaît aux bornes de l'élément ouvert, les autres ne voient aucune chute." },
      { categorie: "Fuite", question: "Quel est l'effet d'une fuite entre conducteurs ?", reponse: "Elle ajoute $U_T/R_f$ au courant lu : mesure trop forte, surtout en bas d'échelle, sans défaut signalé." },
      { categorie: "Sûreté", question: "Comment choisir le sens d'alarme d'un transmetteur ?", reponse: "Selon la conséquence sur le procédé ; puis l'automate détecte le défaut et fige la régulation ou passe en repli, sans jamais utiliser la valeur hors plage." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["I = 4 + 16 × 0,75", "= 16 mA"], "Trois quarts de l'étendue."),
  etapes(["fuite en parallèle sur le transmetteur", "Ilu = I + UT / Rf", "mesure trop forte, pas trop faible"], "Sens de l'erreur d'une fuite."),
  etapes(["UT = 24 - 300 × 0,020", "= 24 - 6", "= 18 V"], "Tension disponible."),
  etapes(["q = 10 V / 4096", "= 2,441 mV"], "Pas de 12 bits."),
  etapes(["k = arrondi(230 / 200) = 1", "fa = |230 - 200| = 30 Hz"], "Repliement."),
  etapes(["bloqueur d'ordre zéro : retard moyen Te / 2", "= 10 ms / 2", "= 5 ms"], "Retard du bloqueur."),
  etapes(["étoile : courant de ligne divisé par 3", "120 A / 3", "= 40 A"], "Démarrage étoile-triangle."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "calcul",
        enonce: repere(0) + "<p>Cette séance. Courant de boucle pour une mesure à $75\\ \\%$ de l'étendue, en milliampères ?</p>",
        valeur: 16,
        unite: "mA",
        tolerance: 0.01,
        explication: "$4 + 16 \\times 0{,}75 = 16\\ \\mathrm{mA}$.",
        resume: "Loi de transfert",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Cette séance. Une fuite entre les conducteurs d'une boucle rend la mesure trop faible.</p>",
        reponse: false,
        explication: "La fuite, en parallèle sur le transmetteur, ajoute $U_T/R_f$ au courant lu : la mesure est trop forte.",
        resume: "Fuite",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Cette séance. Alimentation $24\\ \\mathrm{V}$, résistance totale de boucle $300\\ \\Omega$, aucun autre appareil. Tension aux bornes du transmetteur à $20\\ \\mathrm{mA}$, en volts ?</p>",
        valeur: 18,
        unite: "V",
        tolerance: 0.01,
        explication: "$24 - 300 \\times 0{,}020 = 18\\ \\mathrm{V}$.",
        resume: "Budget de tension",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Pas de quantification d'une carte $0$-$10\\ \\mathrm{V}$ de $12$ bits, en millivolts ?</p>",
        valeur: (10 / 4096) * 1000,
        unite: "mV",
        tolerance: 0.01,
        explication: "$10/4096 = 2{,}441\\ \\mathrm{mV}$ ; sur $250\\ \\Omega$, cela fait $9{,}77\\ \\mathrm{\\mu A}$ par pas.",
        resume: "Quantification",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Cours précédent. Une composante de $230\\ \\mathrm{Hz}$ est échantillonnée à $200\\ \\mathrm{Hz}$ sans filtre. Fréquence apparente, en hertz ?</p>",
        valeur: 30,
        unite: "Hz",
        tolerance: 0.01,
        explication: "$k = 1$, $f_a = |230 - 200| = 30\\ \\mathrm{Hz}$.",
        resume: "Repliement",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours vieux d'une semaine. Un bloqueur d'ordre zéro cadencé à $T_e = 10\\ \\mathrm{ms}$ équivaut, aux basses fréquences, à un retard pur. Combien vaut ce retard, en millisecondes ?</p>",
        valeur: 5,
        unite: "ms",
        tolerance: 0.01,
        explication: "Le bloqueur maintient chaque échantillon pendant $T_e$ : son retard moyen vaut $T_e/2 = 5\\ \\mathrm{ms}$, qui réduit la marge de phase.",
        resume: "Commande numérique",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours vieux d'un mois. Un moteur couplé en triangle appellerait $120\\ \\mathrm{A}$ en démarrage direct. Courant de ligne au démarrage en étoile, en ampères ?</p>",
        valeur: 40,
        unite: "A",
        tolerance: 0.01,
        explication: "En étoile, chaque enroulement reçoit $U/\\sqrt3$ : le courant de ligne et le couple sont divisés par $3$, soit $40\\ \\mathrm{A}$.",
        resume: "Démarrage étoile-triangle",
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
    titre: "Où en suis-je sur les boucles 4-20 mA ?",
  });
  if (auto) ressources.push(auto);
}
