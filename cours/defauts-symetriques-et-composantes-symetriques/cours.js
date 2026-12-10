/* ==========================================================================
   cours/defauts-symetriques-et-composantes-symetriques/cours.js
   Défauts symétriques et composantes symétriques : reconstruction d'un
   système déséquilibré, décomposition de Fortescue à poignées, construction
   de l'interconnexion des réseaux de séquence, calculateur de défaut,
   facteur de défaut à la terre, défaut phase-PE derrière un Dyn11,
   exercices, quiz, cartes, révision espacée et auto-évaluation.
   N'utilise que l'objet api et le DOM de la racine du cours.
   ========================================================================== */

let ressources = [];
let nettoyeurs = [];

const SVG_NS = "http://www.w3.org/2000/svg";

/* --------------------------------------------------------------------------
   Nombres complexes et composantes symétriques
   -------------------------------------------------------------------------- */

function C(re, im = 0) {
  return { re, im };
}
function add(...termes) {
  return termes.reduce((s, z) => C(s.re + z.re, s.im + z.im), C(0, 0));
}
function sub(a, b) {
  return C(a.re - b.re, a.im - b.im);
}
function mul(a, b) {
  return C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
}
function div(a, b) {
  const d = b.re * b.re + b.im * b.im;
  return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
}
function ech(k, z) {
  return C(k * z.re, k * z.im);
}
function mod(z) {
  return Math.hypot(z.re, z.im);
}
function argDeg(z) {
  return (Math.atan2(z.im, z.re) * 180) / Math.PI;
}
function polaire(r, deg) {
  const t = (deg * Math.PI) / 180;
  return C(r * Math.cos(t), r * Math.sin(t));
}

const OP_A = polaire(1, 120);
const OP_A2 = polaire(1, -120);

/** Composantes homopolaire, directe et inverse de la phase a. */
function sequences(va, vb, vc) {
  return {
    v0: ech(1 / 3, add(va, vb, vc)),
    v1: ech(1 / 3, add(va, mul(OP_A, vb), mul(OP_A2, vc))),
    v2: ech(1 / 3, add(va, mul(OP_A2, vb), mul(OP_A, vc))),
  };
}

/** Grandeurs de phase à partir des composantes. */
function phases(v0, v1, v2) {
  return {
    a: add(v0, v1, v2),
    b: add(v0, mul(OP_A2, v1), mul(OP_A, v2)),
    c: add(v0, mul(OP_A, v1), mul(OP_A2, v2)),
  };
}

const NOMS_DEFAUTS = ["triphasé", "phase-terre (a)", "biphasé isolé (b-c)", "biphasé-terre (b-c)"];

/**
 * Défaut au point F. type : 0 triphasé, 1 phase-terre sur a, 2 biphasé b-c,
 * 3 biphasé b-c à la terre. Courants comptés du réseau vers le défaut.
 */
function calculerDefaut(type, E, Z1, Z2, Z0, Zf) {
  let I0 = C(0);
  let I1 = C(0);
  let I2 = C(0);
  if (type === 0) {
    I1 = div(E, add(Z1, Zf));
  } else if (type === 1) {
    I0 = div(E, add(Z1, Z2, Z0, ech(3, Zf)));
    I1 = I0;
    I2 = I0;
  } else if (type === 2) {
    I1 = div(E, add(Z1, Z2, Zf));
    I2 = ech(-1, I1);
  } else {
    const Z0f = add(Z0, ech(3, Zf));
    const somme = add(Z2, Z0f);
    I1 = div(E, add(Z1, div(mul(Z2, Z0f), somme)));
    I2 = ech(-1, div(mul(I1, Z0f), somme));
    I0 = ech(-1, div(mul(I1, Z2), somme));
  }
  const V1 = sub(E, mul(Z1, I1));
  const V2 = ech(-1, mul(Z2, I2));
  const V0 = ech(-1, mul(Z0, I0));
  const I = phases(I0, I1, I2);
  const V = phases(V0, V1, V2);
  return { I0, I1, I2, V0, V1, V2, Ia: I.a, Ib: I.b, Ic: I.c, Va: V.a, Vb: V.b, Vc: V.c };
}

/* Départ de la section H, en ohms ramenés à 20 kV. */
const E_H = C(20000 / Math.sqrt(3));
const Z1_H = C(2.2, 0.16 + (0.17 * 400) / 36 + 3.5);
const Z0_PROPRE_H = C(3.7, (0.17 * 400) / 36 + 11.0);
function z0H(Rn) {
  return add(Z0_PROPRE_H, C(3 * Rn));
}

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

function marqueur(id, couleur) {
  const remplissage = couleur ? 'style="fill: ' + couleur + '"' : 'fill="currentColor"';
  return (
    '<marker id="' + id + '" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="9" refY="5" orient="auto-start-reverse">' +
    '<path d="M0 0 10 5 0 10Z" ' + remplissage + "/></marker>"
  );
}

const TRAITS = '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';
const ECRITS = '<g fill="currentColor" stroke="none" font-family="ui-monospace, monospace" font-size="12">';

/* Styles des séquences : couleur, pointillé et marqueur. */
const SEQ = {
  1: { couleur: "var(--serie-1)", tirets: "" },
  2: { couleur: "var(--serie-3)", tirets: "10 5" },
  0: { couleur: "var(--serie-4)", tirets: "3 4" },
};

function seg(a, b) {
  return "M" + f1(a.x) + " " + f1(a.y) + "L" + f1(b.x) + " " + f1(b.y);
}

/** Point du dessin correspondant à un phaseur, origine o, échelle k pixels par unité. */
function pt(o, z, k) {
  return { x: o.x + z.re * k, y: o.y - z.im * k };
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

/** Trois phaseurs d'un même système dessinés depuis o. */
function etoile(o, liste, k, seq, idMarqueur, epaisseur = 2.6) {
  const style = SEQ[seq];
  return liste
    .map(
      (z) =>
        '<path d="' + seg(o, pt(o, z, k)) + '" fill="none" stroke-width="' + epaisseur + '" stroke-linecap="round" style="stroke: ' + style.couleur + '"' +
        (style.tirets ? ' stroke-dasharray="' + style.tirets + '"' : "") +
        (mod(z) * k > 6 ? ' marker-end="url(#' + idMarqueur + ')"' : "") +
        "/>"
    )
    .join("");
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
  construireReconstruction(racine, api);
  construireFortescue(racine, api);
  construireInterconnexion(racine, api);
  construireCalculateur(racine, api);
  construireFacteur(racine, api);
  construireDyn(racine, api);
  construireExercices(racine, api);
  construireQuiz(racine, api);
  construireCartesMemo(racine, api);
  construireRevision(racine, api);
  construireAutoEval(racine, api);

  ressources.push(
    api.reveler(
      racine.querySelectorAll(
        ".formule-cle, .encadre, #e-sequences-tableau, #e-neutre-tableau, #e-methodes-tableau, #e-nature-tableau, #f-comparatif, #h-tableau, #j-tableau"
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
    ["#d-systemes-figure svg", 2.0],
    ["#e-ligne-figure svg", 2.0],
    ["#e-transfo-figure svg", 2.2],
    ["#f-schema-principal svg", 2.8],
    ["#h-phaseurs-figure svg", 1.8],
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
      id: "cs-c1-operateur",
      titre: "Opérateur de rotation",
      niveau: "fondamental",
      enonce: "<p>Avec $\\underline{a} = e^{j2\\pi/3}$, que vaut $1 + \\underline{a} + \\underline{a}^2$ ?</p>",
      options: [
        { texte: "$0$", juste: true },
        { texte: "$3$" },
        { texte: "$-1$" },
        { texte: "$j\\sqrt3$" },
      ],
      etapes: [
        { texte: "$\\underline{a} = -0{,}5 + j0{,}866$ et $\\underline{a}^2 = -0{,}5 - j0{,}866$." },
        { texte: "$1 + \\underline{a} + \\underline{a}^2 = 1 - 0{,}5 - 0{,}5 + j(0{,}866 - 0{,}866) = 0$." },
        { texte: "Géométriquement : trois vecteurs unitaires à $120°$ se referment en triangle.", note: "C'est la propriété qui fait disparaître les termes croisés dans toute la transformation de Fortescue." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const o = { x: 200, y: 130 };
        const k = 90;
        const d =
          "<defs>" + marqueur("cs-c1-m") + "</defs>" +
          TRAITS + ' stroke-width="2.4">' +
          '<path d="' + seg(o, pt(o, C(1), k)) + '" marker-end="url(#cs-c1-m)"/>' +
          '<path d="' + seg(pt(o, C(1), k), pt(o, add(C(1), OP_A), k)) + '" marker-end="url(#cs-c1-m)"/>' +
          '<path d="' + seg(pt(o, add(C(1), OP_A), k), pt(o, add(C(1), OP_A, OP_A2), k)) + '" marker-end="url(#cs-c1-m)"/></g>' +
          ECRITS + texte(236, 150, "1") + texte(300, 80, "a") + texte(190, 92, "a²") + texte(380, 60, "somme bout à bout : retour à l'origine, 0") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 700 180", d, "1, a et a² placés bout à bout forment un triangle fermé.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "cs-c2-triphase",
      titre: "Courant de court-circuit triphasé",
      niveau: "fondamental",
      enonce:
        "<p>Un réseau $20\\ \\mathrm{kV}$ présente, vu d'un point de défaut, une impédance de $4\\ \\Omega$ par phase. Courant de court-circuit triphasé, avec $c = 1$, en ampères ?</p>",
      valeur: 20000 / (Math.sqrt(3) * 4),
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Courant $I_{k3}$",
      etapes: [
        { texte: "Tension simple : $E = 20\\,000/\\sqrt3 = 11\\,547\\ \\mathrm{V}$." },
        { texte: "$I_{k3} = E/|\\underline{Z}| = 11\\,547/4 = 2887\\ \\mathrm{A}$." },
        { texte: "Contrôle : la tension composée divisée par l'impédance donnerait $5000\\ \\mathrm{A}$, trop fort d'un facteur $\\sqrt3$.", note: "Toujours la tension simple sur l'impédance par phase." },
      ],
      visuelCorrection: correctionEtapes(
        ["E = U / √3 = 20 000 / 1,732 = 11 547 V", "Ik3 = E / |Z| = 11 547 / 4", "Ik3 = 2 887 A"],
        "Courant triphasé : tension simple sur impédance par phase."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "cs-c3-reduite",
      titre: "Impédance en valeur réduite",
      niveau: "fondamental",
      enonce: "<p>Une impédance de $2\\ \\Omega$ se trouve dans une zone de $20\\ \\mathrm{kV}$. Valeur réduite sur $S_b = 100\\ \\mathrm{MVA}$, en pu ?</p>",
      valeur: 0.5,
      unite: "pu",
      tolerance: 0.01,
      chiffres: 2,
      libelleChamp: "Valeur réduite $z$",
      etapes: [
        { texte: "$Z_b = U_b^2/S_b = 20\\,000^2/10^8 = 4\\ \\Omega$." },
        { texte: "$z = 2/4 = 0{,}5$ pu.", note: "Les impédances de séquence se ramènent en valeurs réduites exactement comme les impédances directes." },
      ],
      visuelCorrection: correctionEtapes(["Zb = Ub² / Sb = 20 000² / 100 × 10⁶ = 4 Ω", "z = Z / Zb = 2 / 4 = 0,5 pu"], "Valeur réduite d'une impédance."),
    })
  );
}

/* --------------------------------------------------------------------------
   D. Reconstruction d'un système déséquilibré (lecteur)
   -------------------------------------------------------------------------- */

const SEQ_D = { v1: C(1), v2: polaire(0.35, 40), v0: polaire(0.25, -60) };

function construireReconstruction(racine, api) {
  const conteneur = racine.querySelector("#d-reconstruction-vivant");
  if (!conteneur) return;
  const centres = [{ x: 120, y: 160 }, { x: 360, y: 160 }, { x: 600, y: 160 }, { x: 840, y: 160 }];
  const K = 85;
  const K4 = 62;
  const svg = svgEl("svg", {
    viewBox: "0 0 960 300",
    role: "img",
    "aria-label": "Trois systèmes de séquence qui tournent et leur somme, un système déséquilibré qui tourne sans se déformer",
  });
  const titres = ["direct", "inverse", "homopolaire", "somme : Va, Vb, Vc"];
  let fond = TRAITS + ' stroke-width="1" opacity="0.45">';
  for (const c of centres) fond += '<path d="M' + (c.x - 112) + " " + c.y + "H" + (c.x + 112) + '" stroke-dasharray="2 5"/>';
  fond += "</g>";
  svg.innerHTML =
    "<defs>" + marqueur("d-re-m1", SEQ[1].couleur) + marqueur("d-re-m2", SEQ[2].couleur) + marqueur("d-re-m0", SEQ[0].couleur) + marqueur("d-re-m") + "</defs>" +
    fond +
    '<g data-role="s1"></g><g data-role="s2"></g><g data-role="s0"></g><g data-role="s4"></g>' +
    ECRITS +
    titres.map((t, i) => texte(centres[i].x - 110, 26, t, ' font-weight="600"')).join("") +
    texte(centres[0].x - 110, 290, "axe fixe : pointillés horizontaux", ' font-size="11"') +
    texte(centres[1].x - 110, 290, "cadrans 2 et 3 agrandis deux fois", ' font-size="11"') +
    texte(centres[3].x - 110, 290, "trait épais : tension de phase", ' font-size="11"') +
    '<g data-role="etiquettes"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#d-reconstruction-valeurs", [
    { id: "angle", libelle: "Angle ωt", unite: "°", decimales: 0 },
    { id: "p1", libelle: "Dernière phase passée, direct", format: (v) => v },
    { id: "p2", libelle: "Dernière phase passée, inverse", format: (v) => v },
    { id: "va", libelle: "|Va|", unite: "pu", decimales: 2 },
    { id: "vb", libelle: "|Vb|", unite: "pu", decimales: 2 },
    { id: "vc", libelle: "|Vc|", unite: "pu", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function dernierePassee(angles) {
    let meilleur = 0;
    let ecart = 1e9;
    angles.forEach((a, i) => {
      const e = ((a % 360) + 360) % 360;
      if (e < ecart) {
        ecart = e;
        meilleur = i;
      }
    });
    return "abc"[meilleur];
  }

  function rendre(theta) {
    const r = polaire(1, theta);
    const v1 = mul(SEQ_D.v1, r);
    const v2 = mul(SEQ_D.v2, r);
    const v0 = mul(SEQ_D.v0, r);
    const d1 = [v1, mul(OP_A2, v1), mul(OP_A, v1)];
    const d2 = [v2, mul(OP_A, v2), mul(OP_A2, v2)];
    const d0 = [v0, v0, v0];
    role("s1").innerHTML = etoile(centres[0], d1, K, 1, "d-re-m1");
    role("s2").innerHTML = etoile(centres[1], d2, K * 2, 2, "d-re-m2");
    role("s0").innerHTML = etoile(centres[2], d0, K * 2, 0, "d-re-m0");
    let html = "";
    const o = centres[3];
    const res = [];
    for (let i = 0; i < 3; i += 1) {
      const p0 = o;
      const p1 = pt(o, d0[i], K4);
      const p2 = pt(o, add(d0[i], d1[i]), K4);
      const z = add(d0[i], d1[i], d2[i]);
      const p3 = pt(o, z, K4);
      res.push(z);
      html +=
        '<path d="' + seg(p0, p1) + '" fill="none" stroke-width="1.6" stroke-dasharray="3 4" style="stroke: ' + SEQ[0].couleur + '"/>' +
        '<path d="' + seg(p1, p2) + '" fill="none" stroke-width="1.6" style="stroke: ' + SEQ[1].couleur + '"/>' +
        '<path d="' + seg(p2, p3) + '" fill="none" stroke-width="1.6" stroke-dasharray="10 5" style="stroke: ' + SEQ[2].couleur + '"/>' +
        '<path d="' + seg(o, p3) + '" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" marker-end="url(#d-re-m)"/>';
    }
    role("s4").innerHTML = html;
    let etq = "";
    const lettres = ["a", "b", "c"];
    d1.forEach((z, i) => {
      const p = pt(centres[0], ech(1.18, z), K);
      etq += texte(p.x - 4, p.y + 4, lettres[i]);
    });
    d2.forEach((z, i) => {
      const p = pt(centres[1], ech(1 + 14 / (mod(z) * K * 2), z), K * 2);
      etq += texte(p.x - 4, p.y + 4, lettres[i]);
    });
    const p0 = pt(centres[2], ech(1 + 18 / (mod(d0[0]) * K * 2), d0[0]), K * 2);
    etq += texte(p0.x - 10, p0.y + 4, "a b c", ' font-size="11"');
    res.forEach((z, i) => {
      const p = pt(o, ech(1 + 14 / (mod(z) * K4 + 1e-9), z), K4);
      etq += texte(p.x - 4, p.y + 4, lettres[i], ' font-weight="600"');
    });
    role("etiquettes").innerHTML = etq;
    if (valeurs) {
      valeurs.maj({
        angle: ((theta % 360) + 360) % 360,
        p1: dernierePassee(d1.map(argDeg)),
        p2: dernierePassee(d2.map(argDeg)),
        va: mod(res[0]),
        vb: mod(res[1]),
        vc: mod(res[2]),
      });
    }
  }

  const lecteur = api.sim.lecteur("#d-reconstruction-lecteur", {
    de: 0,
    a: 360,
    duree: 10,
    boucle: true,
    auto: false,
    libelle: "Rotation des trois systèmes de séquence",
    rappel: (valeur) => rendre(valeur),
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(30);
  } else {
    rendre(30);
  }
}

/* --------------------------------------------------------------------------
   E. Décomposition de Fortescue à poignées
   -------------------------------------------------------------------------- */

function construireFortescue(racine, api) {
  const conteneur = racine.querySelector("#e-fortescue-vivant");
  if (!conteneur) return;
  const O = { x: 180, y: 190 };
  const K = 100;
  const boite = { x: 40, y: 50, largeur: 280, hauteur: 280 };
  const panneaux = [
    { o: { x: 470, y: 190 }, seq: 0, titre: "homopolaire V0" },
    { o: { x: 630, y: 190 }, seq: 1, titre: "directe V1" },
    { o: { x: 790, y: 190 }, seq: 2, titre: "inverse V2" },
  ];
  const KS = 62;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 360",
    role: "img",
    "aria-label": "Trois tensions de phase déplaçables et leurs composantes homopolaire, directe et inverse calculées en direct",
  });
  let reference = "";
  for (const z of [C(1), OP_A2, OP_A]) reference += '<path d="' + seg(O, pt(O, z, K)) + '"/>';
  svg.innerHTML =
    "<defs>" + marqueur("e-fo-m") + marqueur("e-fo-m1", SEQ[1].couleur) + marqueur("e-fo-m2", SEQ[2].couleur) + marqueur("e-fo-m0", SEQ[0].couleur) + "</defs>" +
    TRAITS + ' stroke-width="1" opacity="0.35"><rect x="' + boite.x + '" y="' + boite.y + '" width="' + boite.largeur + '" height="' + boite.hauteur + '" rx="6"/>' +
    '<path d="M' + boite.x + " " + O.y + "H" + (boite.x + boite.largeur) + '"/><path d="M' + O.x + " " + boite.y + "V" + (boite.y + boite.hauteur) + '"/></g>' +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="2 5" opacity="0.7">' + reference + "</g>" +
    '<g data-role="phases"></g>' +
    panneaux.map((p, i) => TRAITS + ' stroke-width="1" opacity="0.35"><circle cx="' + p.o.x + '" cy="' + p.o.y + '" r="' + KS + '"/></g><g data-role="seq' + i + '"></g>').join("") +
    ECRITS +
    texte(boite.x, 32, "tensions de phase, en pu", ' font-weight="600"') +
    panneaux.map((p) => texte(p.o.x - 70, 32, p.titre, ' font-weight="600"')).join("") +
    texte(340, 296, "cercles : 1 pu ; échelle du cadran de gauche divisée par 1,6", ' font-size="11"') +
    texte(340, 314, "bleu plein : directe ; vert tirets : inverse ; violet pointillés : homopolaire", ' font-size="11"') +
    '<g data-role="etq"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const etat = { a: C(1), b: OP_A2, c: OP_A };

  const valeurs = api.sim.valeurs("#e-fortescue-valeurs", [
    { id: "v0", libelle: "|V0|", unite: "pu", decimales: 3 },
    { id: "v1", libelle: "|V1|", unite: "pu", decimales: 3 },
    { id: "v2", libelle: "|V2|", unite: "pu", decimales: 3 },
    { id: "t2", libelle: "Taux inverse V2/V1", unite: "%", decimales: 1 },
    { id: "t0", libelle: "Taux homopolaire V0/V1", unite: "%", decimales: 1 },
    { id: "uab", libelle: "|Uab|", unite: "pu", decimales: 3 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre() {
    const s = sequences(etat.a, etat.b, etat.c);
    let ph = "";
    for (const z of [etat.a, etat.b, etat.c]) {
      ph += '<path d="' + seg(O, pt(O, z, K)) + '" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"' + (mod(z) * K > 8 ? ' marker-end="url(#e-fo-m)"' : "") + "/>";
    }
    role("phases").innerHTML = ph;
    const listes = [
      [s.v0, s.v0, s.v0],
      [s.v1, mul(OP_A2, s.v1), mul(OP_A, s.v1)],
      [s.v2, mul(OP_A, s.v2), mul(OP_A2, s.v2)],
    ];
    const ids = ["e-fo-m0", "e-fo-m1", "e-fo-m2"];
    let etq = "";
    panneaux.forEach((p, i) => {
      role("seq" + i).innerHTML = etoile(p.o, listes[i], KS, p.seq, ids[i]);
      if (i > 0) {
        listes[i].forEach((z, j) => {
          if (mod(z) < 0.05) return;
          const q = pt(p.o, ech(1 + 14 / (mod(z) * KS), z), KS);
          etq += texte(q.x - 4, q.y + 4, "abc"[j], ' font-size="11"');
        });
      } else if (mod(s.v0) > 0.05) {
        const q = pt(p.o, ech(1 + 16 / (mod(s.v0) * KS), s.v0), KS);
        etq += texte(q.x - 10, q.y + 4, "a b c", ' font-size="11"');
      }
    });
    [etat.a, etat.b, etat.c].forEach((z, j) => {
      const q = pt(O, ech(1 + 28 / (mod(z) * K + 1e-9), z), K);
      etq += texte(q.x - 9, q.y + 4, "V" + "abc"[j], ' font-weight="600"');
    });
    role("etq").innerHTML = etq;
    if (valeurs) {
      const v1 = mod(s.v1);
      valeurs.maj({
        v0: mod(s.v0),
        v1,
        v2: mod(s.v2),
        t2: v1 > 1e-6 ? (100 * mod(s.v2)) / v1 : 0,
        t0: v1 > 1e-6 ? (100 * mod(s.v0)) / v1 : 0,
        uab: mod(sub(etat.a, etat.b)),
      });
    }
  }

  const libelles = { a: "Extrémité de la tension Va", b: "Extrémité de la tension Vb", c: "Extrémité de la tension Vc" };
  for (const phase of ["a", "b", "c"]) {
    const depart = pt(O, etat[phase], K);
    const poignee = api.sim.poignee(conteneur, {
      type: "zone",
      boite,
      valeur: { x: depart.x, y: depart.y },
      pas: 5,
      libelle: libelles[phase],
      rappel: (mesure) => {
        etat[phase] = C((mesure.x - O.x) / K, (O.y - mesure.y) / K);
        rendre();
      },
    });
    if (poignee) ressources.push(poignee);
  }
  rendre();
}

/* --------------------------------------------------------------------------
   E. Construction de l'interconnexion pour un défaut phase-terre (lecteur)
   -------------------------------------------------------------------------- */

/** Bloc de réseau de séquence : borne F en haut, référence N en bas. */
function blocSequence(x, y, k, avecSource, idMarqueur) {
  const style = SEQ[k];
  const cx = x + 60;
  const H = 190;
  let traits =
    '<rect x="' + x + '" y="' + (y + 18) + '" width="120" height="' + (H - 40) + '" rx="10" stroke-width="1.6" style="stroke: ' + style.couleur + '"' +
    (style.tirets ? ' stroke-dasharray="' + style.tirets + '"' : "") + "/>" +
    '<path d="M' + (x + 15) + " " + (y + H) + "H" + (x + 105) + '" stroke-width="4"/>';
  let ecrits = "";
  if (avecSource) {
    traits +=
      '<path d="M' + cx + " " + (y + H) + "V" + (y + H - 32) + '"/><circle cx="' + cx + '" cy="' + (y + H - 50) + '" r="18"/>' +
      '<path d="M' + cx + " " + (y + H - 68) + "V" + (y + H - 80) + '"/>';
    ecrits += texte(cx - 4, y + H - 55, "+") + texte(cx - 3, y + H - 36, "-") + texte(cx + 24, y + H - 46, "E");
  } else {
    traits += '<path d="M' + cx + " " + (y + H) + "V" + (y + H - 80) + '"/>';
  }
  const zt = y + H - 80;
  traits += '<rect x="' + (cx - 12) + '" y="' + (zt - 50) + '" width="24" height="50" rx="3"/><path d="M' + cx + " " + (zt - 50) + "V" + y + '"/>';
  traits +=
    '<path d="M' + (cx - 14) + " " + (y + 60) + "V" + (y + 30) + '" stroke-width="2.2" style="stroke: ' + style.couleur + '" marker-end="url(#' + idMarqueur + ')"/>';
  ecrits += texte(cx + 18, zt - 20, "Z" + k) + texte(cx + 8, y - 6, "F" + k, ' font-weight="600"') + texte(x + 106, y + H + 16, "N" + k) + texte(cx - 42, y + 50, "I" + k);
  return { traits, ecrits };
}

const ETAPES_INTERCONNEXION = [
  "Étape 1 : trois réseaux de séquence séparés, vus du point F",
  "Étape 2 : I1 = I2 = I0, donc mise en série : F1 vers N2, F2 vers N0",
  "Étape 3 : V0 + V1 + V2 = 3 Zf I0, la boucle se referme sur 3 Zf",
  "Étape 4 : un même courant parcourt les trois réseaux",
  "Étape 5 : lecture des tensions de séquence et retour aux phases",
];

function construireInterconnexion(racine, api) {
  const conteneur = racine.querySelector("#e-interconnexion-vivant");
  if (!conteneur) return;
  const xs = [110, 370, 630];
  const ys = 110;
  const H = 190;
  const blocs = [blocSequence(xs[0], ys, 1, true, "e-in-m1"), blocSequence(xs[1], ys, 2, false, "e-in-m2"), blocSequence(xs[2], ys, 0, false, "e-in-m0")];
  const boucle =
    "M170 300V" + ys + "V" + (ys - 22) + "H300V" + (ys + H + 30) + "H430V" + ys + "V" + (ys - 22) + "H560V" + (ys + H + 30) + "H690V" + ys + "V" + (ys - 22) +
    "H900V" + (ys + H + 50) + "H170Z";
  const svg = svgEl("svg", {
    viewBox: "0 0 1000 420",
    role: "img",
    "aria-label": "Construction pas à pas de la mise en série des réseaux direct, inverse et homopolaire pour un défaut phase-terre",
  });
  svg.innerHTML =
    "<defs>" + marqueur("e-in-m1", SEQ[1].couleur) + marqueur("e-in-m2", SEQ[2].couleur) + marqueur("e-in-m0", SEQ[0].couleur) + marqueur("e-in-m") + "</defs>" +
    TRAITS + ' stroke-width="2">' + blocs.map((b) => b.traits).join("") + "</g>" +
    '<g data-role="serie" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M170 ' + ys + "V" + (ys - 22) + "H300V" + (ys + H + 30) + "H430V" + (ys + H) + '"/>' +
    '<path d="M430 ' + ys + "V" + (ys - 22) + "H560V" + (ys + H + 30) + "H690V" + (ys + H) + '"/></g>' +
    '<g data-role="ferme" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M690 ' + ys + "V" + (ys - 22) + "H900V" + (ys + 70) + '"/><rect x="888" y="' + (ys + 70) + '" width="24" height="50" rx="3"/>' +
    '<path d="M900 ' + (ys + 120) + "V" + (ys + H + 50) + "H170V" + (ys + H) + '"/></g>' +
    '<path data-role="boucle" d="' + boucle + '" fill="none" stroke="none"/>' +
    '<g data-role="points"></g>' +
    ECRITS + blocs.map((b) => b.ecrits).join("") +
    '<text data-role="etape" x="20" y="28" font-weight="600"></text>' +
    '<g data-role="tferme">' + texte(920, ys + 100, "3 Zf") + texte(920, ys + 116, "= 0 ici", ' font-size="11"') + "</g>" +
    '<g data-role="lecture" font-size="11.5">' +
    texte(20, 392, "I1 = I2 = I0 = 88,60 A ; Ia = 3 I0 = 265,8 A ; Ib = Ic = 0") +
    texte(20, 410, "V1 = 11 274 V ; V2 = 529 V ; V0 = 11 019 V ; Va = 0 ; Vb = 18,61 kV ; Vc = 20,00 kV") +
    "</g></g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const chemin = role("boucle");
  let longueur = 0;
  try {
    longueur = chemin.getTotalLength();
  } catch (erreur) {
    longueur = 0;
  }

  const res = calculerDefaut(1, E_H, Z1_H, Z1_H, z0H(40), C(0));
  const valeurs = api.sim.valeurs("#e-interconnexion-valeurs", [
    { id: "etape", libelle: "Étape", decimales: 0 },
    { id: "i0", libelle: "I1 = I2 = I0", unite: "A", decimales: 2 },
    { id: "ia", libelle: "Ia = 3 I0", unite: "A", decimales: 1 },
    { id: "v1", libelle: "|V1|", unite: "V", decimales: 0 },
    { id: "v2", libelle: "|V2|", unite: "V", decimales: 0 },
    { id: "v0", libelle: "|V0|", unite: "V", decimales: 0 },
    { id: "vb", libelle: "|Vb|", unite: "kV", decimales: 2 },
    { id: "vc", libelle: "|Vc|", unite: "kV", decimales: 2 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(p) {
    const n = Math.min(5, Math.max(1, Math.floor(p) + 1));
    role("etape").textContent = ETAPES_INTERCONNEXION[n - 1];
    role("serie").setAttribute("opacity", n >= 2 ? "1" : "0");
    role("ferme").setAttribute("opacity", n >= 3 ? "1" : "0");
    role("tferme").setAttribute("opacity", n >= 3 ? "1" : "0");
    role("lecture").setAttribute("opacity", n >= 5 ? "1" : "0");
    let points = "";
    if (n >= 4 && longueur > 0) {
      const phase = (p * 0.6) % 1;
      for (let i = 0; i < 14; i += 1) {
        const l = ((i + phase) / 14) * longueur;
        const q = chemin.getPointAtLength(l);
        points += '<circle cx="' + f1(q.x) + '" cy="' + f1(q.y) + '" r="4.5" fill="currentColor"/>';
      }
    }
    role("points").innerHTML = points;
    if (valeurs) {
      valeurs.maj({
        etape: n,
        i0: n >= 4 ? mod(res.I0) : 0,
        ia: n >= 4 ? mod(res.Ia) : 0,
        v1: n >= 5 ? mod(res.V1) : 0,
        v2: n >= 5 ? mod(res.V2) : 0,
        v0: n >= 5 ? mod(res.V0) : 0,
        vb: n >= 5 ? mod(res.Vb) / 1000 : 0,
        vc: n >= 5 ? mod(res.Vc) / 1000 : 0,
      });
    }
  }

  const lecteur = api.sim.lecteur("#e-interconnexion-lecteur", {
    de: 0,
    a: 4.999,
    duree: 16,
    boucle: false,
    auto: false,
    libelle: "Construction de l'interconnexion des réseaux de séquence",
    rappel: (valeur) => rendre(valeur),
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(api.mouvementReduit ? 4.999 : 0);
  } else {
    rendre(4.999);
  }
}

/* --------------------------------------------------------------------------
   E. Calculateur de défaut (curseurs)
   -------------------------------------------------------------------------- */

const SCHEMAS_TYPES = [
  "réseau direct seul : I1 = E / (Z1 + Zf)",
  "réseaux 1, 2 et 0 en série avec 3 Zf",
  "réseaux 1 et 2 en parallèle par Zf, homopolaire ouvert",
  "réseaux 1, 2 et 0 en parallèle, 3 Zf dans la branche homopolaire",
];

function construireCalculateur(racine, api) {
  const conteneur = racine.querySelector("#e-calculateur-vivant");
  if (!conteneur) return;
  const OI = { x: 220, y: 230 };
  const OV = { x: 660, y: 230 };
  const KI = 150 / 2000;
  const KV = 150 / 20000;
  const svg = svgEl("svg", {
    viewBox: "0 0 900 410",
    role: "img",
    "aria-label": "Courants de phase et tensions par rapport à la terre au point de défaut pour le type de défaut choisi",
  });
  let etoileAvant = "";
  for (const z of [E_H, mul(OP_A2, E_H), mul(OP_A, E_H)]) etoileAvant += '<path d="' + seg(OV, pt(OV, z, KV)) + '"/>';
  svg.innerHTML =
    "<defs>" + marqueur("e-ca-m") + "</defs>" +
    TRAITS + ' stroke-width="1" opacity="0.35"><circle cx="' + OI.x + '" cy="' + OI.y + '" r="150"/><circle cx="' + OV.x + '" cy="' + OV.y + '" r="150"/>' +
    '<path d="M' + (OI.x - 160) + " " + OI.y + "H" + (OI.x + 160) + '"/><path d="M' + (OV.x - 160) + " " + OV.y + "H" + (OV.x + 160) + '"/></g>' +
    TRAITS + ' stroke-width="1.2" stroke-dasharray="5 4" opacity="0.7">' + etoileAvant + "</g>" +
    '<g data-role="courants" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"></g>' +
    '<g data-role="tensions" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"></g>' +
    ECRITS +
    '<text data-role="schema" x="20" y="28" font-weight="600"></text>' +
    texte(OI.x - 150, 60, "courants de phase, cercle : 2 000 A") +
    texte(OV.x - 150, 60, "tensions phase-terre, cercle : 20 kV") +
    texte(OV.x - 150, 400, "tirets : étoile avant défaut, 11,55 kV", ' font-size="11"') +
    '<g data-role="etq"></g></g>';
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-calculateur-valeurs", [
    { id: "ia", libelle: "|Ia|", unite: "A", decimales: 1 },
    { id: "ib", libelle: "|Ib|", unite: "A", decimales: 1 },
    { id: "ic", libelle: "|Ic|", unite: "A", decimales: 1 },
    { id: "it", libelle: "Courant de terre |3 I0|", unite: "A", decimales: 1 },
    { id: "va", libelle: "|Va|", unite: "kV", decimales: 2 },
    { id: "vb", libelle: "|Vb|", unite: "kV", decimales: 2 },
    { id: "vc", libelle: "|Vc|", unite: "kV", decimales: 2 },
    { id: "z0", libelle: "Z0 vu du défaut", unite: "Ω", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { type: 1, rn: 40, rf: 0 };

  function fleches(o, liste, k, noms) {
    let traits = "";
    let etq = "";
    liste.forEach((z, i) => {
      const longueur = mod(z) * k;
      if (longueur < 2) return;
      const bout = pt(o, z, Math.min(k, 160 / mod(z)));
      traits += '<path d="' + seg(o, bout) + '"' + (longueur > 8 ? ' marker-end="url(#e-ca-m)"' : "") + "/>";
      const q = pt(o, ech(1 + 16 / Math.max(1, Math.min(longueur, 160)), z), Math.min(k, 160 / mod(z)));
      etq += texte(q.x - 8, q.y + 4, noms[i], ' font-weight="600"');
    });
    return { traits, etq };
  }

  function rendre() {
    const Z0 = z0H(etat.rn);
    const r = calculerDefaut(etat.type, E_H, Z1_H, Z1_H, Z0, C(etat.rf));
    role("schema").textContent = NOMS_DEFAUTS[etat.type] + " : " + SCHEMAS_TYPES[etat.type];
    const fi = fleches(OI, [r.Ia, r.Ib, r.Ic], KI, ["Ia", "Ib", "Ic"]);
    const fv = fleches(OV, [r.Va, r.Vb, r.Vc], KV, ["Va", "Vb", "Vc"]);
    role("courants").innerHTML = fi.traits;
    role("tensions").innerHTML = fv.traits;
    role("etq").innerHTML = fi.etq + fv.etq;
    if (valeurs) {
      valeurs.maj({
        ia: mod(r.Ia),
        ib: mod(r.Ib),
        ic: mod(r.Ic),
        it: 3 * mod(r.I0),
        va: mod(r.Va) / 1000,
        vb: mod(r.Vb) / 1000,
        vc: mod(r.Vc) / 1000,
        z0: mod(Z0),
      });
    }
  }

  const curseurs = api.sim.curseurs(
    "#e-calculateur-curseurs",
    [
      { id: "type", libelle: "Type de défaut", min: 0, max: 3, pas: 1, valeur: 1, format: (v) => NOMS_DEFAUTS[Math.round(v)] },
      { id: "rn", libelle: "Résistance de neutre $R_n$", min: 0, max: 80, pas: 1, valeur: 40, unite: "Ω" },
      { id: "rf", libelle: "Résistance du défaut $R_f$", min: 0, max: 50, pas: 1, valeur: 0, unite: "Ω" },
    ],
    (lues) => {
      etat.type = Math.round(lues.type);
      etat.rn = lues.rn;
      etat.rf = lues.rf;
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
   E. Facteur de défaut à la terre (poignée sur l'axe, curseur)
   -------------------------------------------------------------------------- */

function facteurs(k, rho) {
  const Z1 = C(0, 1);
  const Z0 = C(rho, k);
  const m = div(sub(Z0, Z1), add(ech(2, Z1), Z0));
  const vb = mod(sub(OP_A2, m));
  const vc = mod(sub(OP_A, m));
  return { facteur: Math.max(vb, vc), vb, vc, rapport: mod(div(ech(3, Z1), add(ech(2, Z1), Z0))) };
}

function construireFacteur(racine, api) {
  const conteneur = racine.querySelector("#e-facteur-vivant");
  if (!conteneur) return;
  const g = { x0: 70, x1: 810, y0: 320, y1: 50, kMax: 10, yMax: 2 };
  const X = (k) => g.x0 + (k / g.kMax) * (g.x1 - g.x0);
  const Y = (v) => g.y0 - (v / g.yMax) * (g.y0 - g.y1);
  const svg = svgEl("svg", {
    viewBox: "0 0 860 380",
    role: "img",
    "aria-label": "Facteur de défaut à la terre et rapport Ik1 sur Ik3 en fonction de X0 sur X1",
  });
  let graduations = "";
  let etiquettes = "";
  for (let k = 0; k <= 10; k += 1) {
    graduations += '<path d="M' + f1(X(k)) + " " + g.y0 + "V" + g.y1 + '"/>';
    etiquettes += texte(X(k) - 4, g.y0 + 18, String(k), ' font-size="11"');
  }
  for (let v = 0; v <= 2.001; v += 0.5) {
    graduations += '<path d="M' + g.x0 + " " + f1(Y(v)) + "H" + g.x1 + '"/>';
    etiquettes += texte(g.x0 - 34, Y(v) + 4, nb(api, v, 1), ' font-size="11"');
  }
  svg.innerHTML =
    '<rect x="' + g.x0 + '" y="' + f1(Y(1.4)) + '" width="' + (g.x1 - g.x0) + '" height="' + f1(g.y0 - Y(1.4)) + '" fill="currentColor" fill-opacity="0.07" stroke="none"/>' +
    TRAITS + ' stroke-width="0.8" opacity="0.25">' + graduations + "</g>" +
    TRAITS + ' stroke-width="1.6"><path d="M' + g.x0 + " " + g.y1 + "V" + g.y0 + "H" + g.x1 + '"/></g>' +
    TRAITS + ' stroke-width="1" stroke-dasharray="2 4"><path d="M' + g.x0 + " " + f1(Y(Math.sqrt(3))) + "H" + g.x1 + '"/></g>' +
    '<path data-role="facteur" fill="none" stroke="currentColor" stroke-width="3"/>' +
    '<path data-role="rapport" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="8 5"/>' +
    '<path data-role="repere" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3"/>' +
    '<circle data-role="pf" r="5" fill="currentColor"/><circle data-role="pr" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/>' +
    ECRITS + etiquettes +
    texte(g.x1 - 70, g.y0 + 40, "X0 / X1") +
    texte(g.x1 - 30, Y(Math.sqrt(3)) - 6, "√3", ' font-size="11"') +
    texte(g.x0 + 8, Y(1.4) + 16, "facteur sous 1,4", ' font-size="11"') +
    texte(g.x0, 30, "trait plein épais : facteur de défaut à la terre ; tirets : Ik1 / Ik3", ' font-weight="600"') +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');

  const valeurs = api.sim.valeurs("#e-facteur-valeurs", [
    { id: "k", libelle: "X0/X1", decimales: 2 },
    { id: "rho", libelle: "R0/X1", decimales: 1 },
    { id: "f", libelle: "Facteur de défaut à la terre", decimales: 3 },
    { id: "vb", libelle: "|Vb|/E", decimales: 3 },
    { id: "vc", libelle: "|Vc|/E", decimales: 3 },
    { id: "r", libelle: "Ik1/Ik3", decimales: 3 },
  ]);
  if (valeurs) ressources.push(valeurs);

  const etat = { k: 3, rho: 0 };

  function courbe(fonction) {
    let d = "";
    for (let i = 0; i <= 200; i += 1) {
      const k = (i / 200) * g.kMax;
      const v = Math.min(g.yMax, fonction(k));
      d += (i ? "L" : "M") + f1(X(k)) + " " + f1(Y(v));
    }
    return d;
  }

  function rendre() {
    role("facteur").setAttribute("d", courbe((k) => facteurs(k, etat.rho).facteur));
    role("rapport").setAttribute("d", courbe((k) => facteurs(k, etat.rho).rapport));
    const r = facteurs(etat.k, etat.rho);
    role("repere").setAttribute("d", "M" + f1(X(etat.k)) + " " + g.y0 + "V" + g.y1);
    role("pf").setAttribute("cx", f1(X(etat.k)));
    role("pf").setAttribute("cy", f1(Y(Math.min(g.yMax, r.facteur))));
    role("pr").setAttribute("cx", f1(X(etat.k)));
    role("pr").setAttribute("cy", f1(Y(Math.min(g.yMax, r.rapport))));
    if (valeurs) valeurs.maj({ k: etat.k, rho: etat.rho, f: r.facteur, vb: r.vb, vc: r.vc, r: r.rapport });
  }

  const curseurs = api.sim.curseurs(
    "#e-facteur-curseurs",
    [{ id: "rho", libelle: "Rapport $R_0/X_1$", min: 0, max: 20, pas: 0.1, valeur: 0 }],
    (lues) => {
      etat.rho = lues.rho;
      rendre();
    }
  );
  if (curseurs) {
    ressources.push(curseurs);
    api.rendreMaths(curseurs.grille);
  }

  const poignee = api.sim.poignee(conteneur, {
    type: "segment",
    de: { x: g.x0, y: g.y0 },
    a: { x: g.x1, y: g.y0 },
    min: 0,
    max: 10,
    pas: 0.05,
    valeur: etat.k,
    libelle: "Rapport X0 sur X1",
    rappel: (mesure) => {
      etat.k = mesure.valeur;
      rendre();
    },
  });
  if (poignee) ressources.push(poignee);
  rendre();
}

/* --------------------------------------------------------------------------
   I. Défaut phase-PE derrière un Dyn11 (lecteur)
   -------------------------------------------------------------------------- */

const SITE = (() => {
  const ib = 1e6 / (Math.sqrt(3) * 410);
  const zup = C(0.625 / 400, 1 / 2500 + 0.17 / 36 + 0.55 / 400);
  const zt = C(0.0918, 0.2325);
  const z1 = add(zup, zt);
  const ik3 = ib / mod(z1);
  const ik1 = (3 * ib) / mod(add(ech(2, z1), zt));
  const rapport = 410 / Math.sqrt(3) / 20000;
  return { ik3, ik1, hta1: ik1 * rapport, hta3: (ik3 * 410) / 20000 };
})();

const ETAPES_DYN = [
  "Étape 1 : défaut entre la phase a et le PE au tableau",
  "Étape 2 : courant de défaut dans l'enroulement a, retour par le PE au neutre",
  "Étape 3 : l'enroulement HTA de la même colonne compense les ampères-tours",
  "Étape 4 : courant sur les lignes A et B seulement, somme nulle",
  "Étape 5 : comparaison avec un défaut triphasé au même point",
];

function construireDyn(racine, api) {
  const conteneur = racine.querySelector("#i-dyn-vivant");
  if (!conteneur) return;
  const yl = [100, 200, 300];
  const svg = svgEl("svg", {
    viewBox: "0 0 900 420",
    role: "img",
    "aria-label": "Transformateur Dyn11 : chemin du courant d'un défaut phase-PE basse tension et courants des lignes HTA",
  });
  let traits = "";
  let ecrits = "";
  ["A", "B", "C"].forEach((nom, i) => {
    traits += '<path d="M20 ' + yl[i] + 'H260"/>';
    ecrits += texte(20, yl[i] - 8, nom, ' font-weight="600"');
    traits += '<rect x="260" y="' + (yl[i] - 14) + '" width="140" height="28" rx="14"/>';
    traits += '<rect x="500" y="' + (yl[i] - 14) + '" width="140" height="28" rx="14"/>';
    ecrits += texte(300, yl[i] + 34, "colonne " + (i + 1), ' font-size="11"');
    traits += '<path d="M640 ' + yl[i] + 'H860"/>';
    ecrits += texte(866, yl[i] + 4, "abc"[i], ' font-weight="600"');
  });
  traits +=
    '<path d="M400 100H420V150H230V200"/>' +
    '<path d="M400 200H420V250H230V300"/>' +
    '<path d="M400 300H420V350H215V100"/>' +
    '<path d="M500 100H470M500 200H470M500 300H470M470 100V300"/>' +
    '<path d="M470 300V380M456 380H484M461 388H479M466 396H474"/>' +
    '<path d="M470 100V50H780V60"/>' +
    '<path d="M780 100V92L772 86 788 78 772 70 788 62 780 60"/>';
  ecrits +=
    '<circle cx="230" cy="200" r="3.5"/><circle cx="230" cy="300" r="3.5"/><circle cx="215" cy="100" r="3.5"/>' +
    '<circle cx="470" cy="100" r="3.5"/><circle cx="470" cy="200" r="3.5"/><circle cx="470" cy="300" r="3.5"/><circle cx="780" cy="100" r="3.5"/>' +
    texte(250, 30, "triangle HTA, 20 kV", ' font-weight="600"') +
    texte(500, 30, "étoile BT, 410 V", ' font-weight="600"') +
    texte(488, 392, "n, neutre à la terre", ' font-size="11"') +
    texte(600, 44, "PE", ' font-size="11"') +
    texte(796, 80, "défaut", ' font-size="11"');
  svg.innerHTML =
    TRAITS + ' stroke-width="1.8">' + traits + "</g>" +
    '<path data-role="bt" d="M640 100H780V60V50H470V100H500" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" opacity="0"/>' +
    '<path data-role="enr" d="M260 100H400" fill="none" stroke="currentColor" stroke-width="5" opacity="0"/>' +
    '<path data-role="hta" d="M20 100H260M400 100H420V150H230V200H20" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" opacity="0"/>' +
    '<path data-role="cheminBt" d="M500 100H640H780V60V50H470V100Z" fill="none" stroke="none"/>' +
    '<path data-role="cheminHta" d="M20 100H400H420V150H230V200H20" fill="none" stroke="none"/>' +
    '<g data-role="points"></g>' +
    ECRITS + ecrits +
    '<text data-role="etape" x="20" y="414" font-weight="600" font-size="11.5"></text>' +
    '<g data-role="t2">' + texte(660, 124, nb(api, SITE.ik1, 0) + " A") + "</g>" +
    '<g data-role="t3">' + texte(268, 76, nb(api, SITE.hta1, 1) + " A") + "</g>" +
    '<g data-role="t4">' + texte(60, 92, nb(api, SITE.hta1, 1) + " A") + texte(60, 192, nb(api, SITE.hta1, 1) + " A") + texte(60, 292, "0 A") +
    texte(60, 360, "somme des trois : 0", ' font-size="11"') + "</g>" +
    '<g data-role="t5">' + texte(600, 350, "triphasé BT : " + nb(api, SITE.ik3, 0) + " A", ' font-size="11"') +
    texte(600, 366, "lignes A, B, C : " + nb(api, SITE.hta3, 1) + " A chacune", ' font-size="11"') + "</g>" +
    "</g>";
  conteneur.appendChild(svg);
  const role = (nom) => svg.querySelector('[data-role="' + nom + '"]');
  const cBt = role("cheminBt");
  const cHta = role("cheminHta");
  let lBt = 0;
  let lHta = 0;
  try {
    lBt = cBt.getTotalLength();
    lHta = cHta.getTotalLength();
  } catch (erreur) {
    lBt = 0;
  }

  const valeurs = api.sim.valeurs("#i-dyn-valeurs", [
    { id: "etape", libelle: "Étape", decimales: 0 },
    { id: "ik1", libelle: "Défaut phase-PE BT", unite: "A", decimales: 0 },
    { id: "ia", libelle: "Ligne A", unite: "A", decimales: 1 },
    { id: "ib", libelle: "Ligne B", unite: "A", decimales: 1 },
    { id: "ic", libelle: "Ligne C", unite: "A", decimales: 1 },
    { id: "res", libelle: "Courant résiduel HTA", unite: "A", decimales: 1 },
    { id: "tri", libelle: "Lignes HTA en triphasé BT", unite: "A", decimales: 1 },
  ]);
  if (valeurs) ressources.push(valeurs);

  function rendre(p) {
    const n = Math.min(5, Math.max(1, Math.floor(p) + 1));
    role("etape").textContent = ETAPES_DYN[n - 1];
    role("bt").setAttribute("opacity", n >= 2 ? "0.35" : "0");
    role("enr").setAttribute("opacity", n >= 3 ? "0.35" : "0");
    role("hta").setAttribute("opacity", n >= 4 ? "0.35" : "0");
    role("t2").setAttribute("opacity", n >= 2 ? "1" : "0");
    role("t3").setAttribute("opacity", n >= 3 ? "1" : "0");
    role("t4").setAttribute("opacity", n >= 4 ? "1" : "0");
    role("t5").setAttribute("opacity", n >= 5 ? "1" : "0");
    let points = "";
    const phase = (p * 0.8) % 1;
    if (n >= 2 && lBt > 0) {
      for (let i = 0; i < 12; i += 1) {
        const q = cBt.getPointAtLength(((i + phase) / 12) * lBt);
        points += '<circle cx="' + f1(q.x) + '" cy="' + f1(q.y) + '" r="4" fill="currentColor"/>';
      }
    }
    if (n >= 4 && lHta > 0) {
      for (let i = 0; i < 10; i += 1) {
        const q = cHta.getPointAtLength(((i + phase) / 10) * lHta);
        points += '<circle cx="' + f1(q.x) + '" cy="' + f1(q.y) + '" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/>';
      }
    }
    role("points").innerHTML = points;
    if (valeurs) {
      valeurs.maj({
        etape: n,
        ik1: n >= 2 ? SITE.ik1 : 0,
        ia: n >= 4 ? SITE.hta1 : 0,
        ib: n >= 4 ? SITE.hta1 : 0,
        ic: 0,
        res: 0,
        tri: n >= 5 ? SITE.hta3 : 0,
      });
    }
  }

  const lecteur = api.sim.lecteur("#i-dyn-lecteur", {
    de: 0,
    a: 4.999,
    duree: 18,
    boucle: false,
    auto: false,
    libelle: "Défaut phase-PE derrière un transformateur Dyn11",
    rappel: (valeur) => rendre(valeur),
  });
  if (lecteur) {
    ressources.push(lecteur);
    lecteur.definir(api.mouvementReduit ? 4.999 : 0);
  } else {
    rendre(4.999);
  }
}

/* --------------------------------------------------------------------------
   K. Exercices progressifs
   -------------------------------------------------------------------------- */

/** Trois petits schémas d'interconnexion : série, parallèle à deux, parallèle à trois. */
const DESSIN_INTERCONNEXIONS = (() => {
  const bloc = (x, y, k) =>
    '<rect x="' + x + '" y="' + y + '" width="44" height="60" rx="6"/>' + '<path d="M' + (x + 10) + " " + (y + 70) + "H" + (x + 34) + '" stroke-width="3.5"/>' +
    '<path d="M' + (x + 22) + " " + (y + 60) + "V" + (y + 70) + '"/>';
  const lettres = (x, y, k) => texte(x + 17, y + 36, k);
  let t = "";
  let e = "";
  t += bloc(30, 60, "1") + bloc(100, 60, "2") + bloc(170, 60, "0");
  e += lettres(30, 60, "1") + lettres(100, 60, "2") + lettres(170, 60, "0");
  t += '<path d="M52 60V44H86V146H122V130"/><path d="M122 60V44H156V146H192V130"/><path d="M192 60V44H236V156H52V130"/>';
  t += bloc(300, 60, "1") + bloc(400, 60, "2") + bloc(500, 60, "0");
  e += lettres(300, 60, "1") + lettres(400, 60, "2") + lettres(500, 60, "0");
  t += '<path d="M322 60V40H422V60"/><path d="M322 130V146H422V130"/>';
  t += bloc(620, 60, "1") + bloc(700, 60, "2") + bloc(780, 60, "0");
  e += lettres(620, 60, "1") + lettres(700, 60, "2") + lettres(780, 60, "0");
  t += '<path d="M642 60V40H802V60M722 40V60"/><path d="M642 130V146H802V130M722 146V130"/>';
  e += texte(40, 186, "schéma A") + texte(380, 186, "schéma B") + texte(690, 186, "schéma C");
  e += texte(20, 22, "blocs : réseaux de séquence 1, 2, 0 ; barre épaisse : référence N ; haut du bloc : borne F", ' font-size="11"');
  return TRAITS + ' stroke-width="2">' + t + "</g>" + ECRITS + e + "</g>";
})();

function construireExercices(racine, api) {
  if (!racine.querySelector("#k-exercices-blocs")) return;
  const cible = "#k-exercices-blocs";

  ressources.push(
    api.exercice.numerique(cible, {
      id: "cs-k1-decomposition",
      titre: "Composante directe d'un système à phase manquante",
      niveau: "fondamental",
      enonce:
        "<p>Un récepteur triphasé voit $\\underline{V}_a = 230\\angle 0°$, $\\underline{V}_b = 230\\angle -120°$ et $\\underline{V}_c = 0$, la phase c étant coupée en amont et sa borne mise à la terre. Module de la composante directe $\\underline{V}_1$, en volts ?</p>",
      valeur: 460 / 3,
      unite: "V",
      tolerance: 0.01,
      chiffres: 1,
      libelleChamp: "Module $|\\underline{V}_1|$",
      etapes: [
        { texte: "$\\underline{V}_1 = (\\underline{V}_a + \\underline{a}\\underline{V}_b + \\underline{a}^2\\underline{V}_c)/3$." },
        { texte: "$\\underline{a}\\underline{V}_b = 230\\angle(-120° + 120°) = 230\\angle 0°$ : la phase b est \"remise en phase\" avec a." },
        { texte: "$\\underline{V}_1 = (230 + 230 + 0)/3 = 153{,}3\\ \\mathrm{V}$." },
        { texte: "De même $\\underline{V}_2 = 230(1 + \\underline{a})/3 = -230\\,\\underline{a}^2/3$ et $\\underline{V}_0 = 230(1 + \\underline{a}^2)/3 = -230\\,\\underline{a}/3$ : modules $76{,}7\\ \\mathrm{V}$ chacun.", note: "Contrôle : $\\underline{V}_0 + \\underline{V}_1 + \\underline{V}_2 = 230$ rend bien $\\underline{V}_a$." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const s = sequences(C(230), polaire(230, -120), C(0));
        const o = { x: 140, y: 120 };
        const k = 0.42;
        const d =
          "<defs>" + marqueur("cs-k1-m") + marqueur("cs-k1-m1", SEQ[1].couleur) + marqueur("cs-k1-m2", SEQ[2].couleur) + marqueur("cs-k1-m0", SEQ[0].couleur) + "</defs>" +
          TRAITS + ' stroke-width="2.6"><path d="' + seg(o, pt(o, C(230), k)) + '" marker-end="url(#cs-k1-m)"/><path d="' + seg(o, pt(o, polaire(230, -120), k)) + '" marker-end="url(#cs-k1-m)"/></g>' +
          etoile({ x: 380, y: 120 }, [s.v0], k * 1.3, 0, "cs-k1-m0") +
          etoile({ x: 520, y: 120 }, [s.v1], k * 1.3, 1, "cs-k1-m1") +
          etoile({ x: 660, y: 120 }, [s.v2], k * 1.3, 2, "cs-k1-m2") +
          ECRITS + texte(40, 24, "Va et Vb ; Vc = 0") + texte(330, 24, "V0 = 76,7 V") + texte(480, 24, "V1 = 153,3 V") + texte(620, 24, "V2 = 76,7 V") +
          texte(250, 120, "Va") + texte(70, 230, "Vb") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 760 250", d, "Composantes de la phase a : homopolaire en violet pointillé, directe en bleu, inverse en vert tireté.");
      },
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "cs-k2-phase-terre",
      titre: "Défaut phase-terre franc",
      niveau: "fondamental",
      enonce:
        "<p>Vu d'un point de défaut d'un réseau $20\\ \\mathrm{kV}$ : $\\underline{Z}_1 = \\underline{Z}_2 = j2\\ \\Omega$ et $\\underline{Z}_0 = j6\\ \\Omega$. Courant d'un défaut phase-terre franc, en ampères ?</p>",
      valeur: (3 * 20000) / Math.sqrt(3) / 10,
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Courant $I_{k1}$",
      etapes: [
        { texte: "Interconnexion en série : $\\underline{I}_0 = \\underline{E}/(\\underline{Z}_1 + \\underline{Z}_2 + \\underline{Z}_0) = 11\\,547/j10$, module $1154{,}7\\ \\mathrm{A}$." },
        { texte: "$I_{k1} = 3I_0 = 3464\\ \\mathrm{A}$." },
        { texte: "Comparaison : $I_{k3} = 11\\,547/2 = 5774\\ \\mathrm{A}$ ; rapport $3 \\times 2/10 = 0{,}6$, cohérent avec $\\underline{Z}_0 = 3\\underline{Z}_1$.", note: "Le piège : donner $1155\\ \\mathrm{A}$, c'est-à-dire $I_0$ au lieu de $3I_0$." },
      ],
      visuelCorrection: correctionEtapes(
        ["E = 11 547 V ; Z1 + Z2 + Z0 = j2 + j2 + j6 = j10 Ω", "I0 = 11 547 / 10 = 1 154,7 A", "Ik1 = 3 I0 = 3 464 A ; Ik3 = 5 774 A"],
        "Défaut phase-terre : trois réseaux en série."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "cs-k3-desequilibre",
      titre: "Courant inverse d'un moteur",
      niveau: "intermédiaire",
      enonce:
        "<p>Un moteur asynchrone de courant de démarrage $I_d = 6{,}5\\,I_n$ est alimenté par un réseau dont le taux de déséquilibre inverse vaut $2\\ \\%$. Estimez son courant inverse en pour cent de $I_n$. Choisissez d'abord la bonne impédance du moteur.</p>",
      valeur: 13,
      unite: "%",
      tolerance: 0.02,
      chiffres: 1,
      libelleChamp: "$I_2/I_n$",
      etapes: [
        { texte: "Méthode : le champ inverse défile à $(2 - s)$ fois le synchronisme ; vu de la séquence inverse, le moteur est presque à l'arrêt, rotor bloqué." },
        { texte: "$z_2 \\approx 1/(I_d/I_n) = 1/6{,}5 = 0{,}154$ pu sur la base du moteur." },
        { texte: "$I_2/I_n \\approx v_2/z_2 = 0{,}02 \\times 6{,}5 = 0{,}13$, soit $13\\ \\%$." },
        { texte: "Fréquence rotorique de ce courant : $(2 - s)f = 1{,}97 \\times 50 = 98{,}5\\ \\mathrm{Hz}$ pour $s = 3\\ \\%$ ; l'effet de peau en augmente les pertes.", note: "Erreur fréquente : utiliser l'impédance nominale, $1$ pu, qui donnerait $2\\ \\%$ seulement." },
      ],
      visuelCorrection: correctionEtapes(
        ["séquence inverse : glissement 2 - s ≈ 2, moteur vu comme rotor bloqué", "z2 ≈ In / Id = 1 / 6,5 = 0,154 pu", "I2 / In ≈ v2 / z2 = 0,02 × 6,5 = 13 %"],
        "Un faible déséquilibre de tension donne un courant inverse fort."
      ),
    })
  );

  ressources.push(
    api.exercice.schema(cible, {
      id: "cs-k4-interconnexion",
      titre: "Reconnaître une interconnexion",
      niveau: "intermédiaire",
      consigne: "Cliquez sur le schéma qui correspond à un défaut biphasé à la terre.",
      enonce:
        "<p>Les trois schémas ci-dessous relient les réseaux de séquence directe 1, inverse 2 et homopolaire 0 de trois façons. Un seul représente un défaut franc entre les phases b et c et la terre.</p>",
      viewBox: "0 0 860 200",
      dessin: DESSIN_INTERCONNEXIONS,
      zones: [
        { x: 20, y: 30, largeur: 240, hauteur: 140, etiquette: "schéma A" },
        { x: 290, y: 30, largeur: 270, hauteur: 140, etiquette: "schéma B" },
        { x: 610, y: 30, largeur: 230, hauteur: 140, etiquette: "schéma C", juste: true },
      ],
      etapes: [
        { texte: "Conditions : $\\underline{I}_a = 0$, $\\underline{V}_b = \\underline{V}_c = 0$." },
        { texte: "Elles donnent $\\underline{V}_0 = \\underline{V}_1 = \\underline{V}_2 = \\underline{V}_a/3$ et $\\underline{I}_0 + \\underline{I}_1 + \\underline{I}_2 = 0$ : bornes reliées, références reliées, les trois réseaux en parallèle." },
        { texte: "Schéma A : série, défaut phase-terre. Schéma B : directe et inverse en parallèle, homopolaire isolé, défaut biphasé isolé. Schéma C : biphasé-terre." },
      ],
      visuelCorrection: correctionEtapes(
        ["A : série → phase-terre (I1 = I2 = I0)", "B : 1 // 2, 0 ouvert → biphasé isolé (I0 = 0)", "C : 1 // 2 // 0 → biphasé-terre (V1 = V2 = V0)"],
        "Chaque interconnexion traduit les conditions du défaut."
      ),
    })
  );

  ressources.push(
    api.exercice.numerique(cible, {
      id: "cs-k5-biphase-terre",
      titre: "Courant de terre d'un défaut biphasé-terre",
      niveau: "avancé",
      enonce:
        "<p>Même réseau que l'exercice du défaut phase-terre franc : $E = 11\\,547\\ \\mathrm{V}$, $\\underline{Z}_1 = \\underline{Z}_2 = j2\\ \\Omega$, $\\underline{Z}_0 = j6\\ \\Omega$. Les phases b et c touchent ensemble la terre, défaut franc. Courant dans la terre, $|3\\underline{I}_0|$, en ampères ? Calculez aussi, pour la correction, $|\\underline{I}_b|$ et $|\\underline{I}_c|$.</p>",
      valeur: (3 * 2 * (20000 / Math.sqrt(3))) / 3.5 / 8,
      unite: "A",
      tolerance: 0.01,
      chiffres: 0,
      libelleChamp: "Courant de terre $|3\\underline{I}_0|$",
      etapes: [
        { texte: "Réseaux en parallèle : $\\underline{Z}_2 /\\!/ \\underline{Z}_0 = j(2 \\times 6)/8 = j1{,}5\\ \\Omega$." },
        { texte: "$\\underline{I}_1 = 11\\,547/(j2 + j1{,}5) = -j3299\\ \\mathrm{A}$." },
        { texte: "Diviseur : $\\underline{I}_2 = -\\underline{I}_1 \\times 6/8 = j2474\\ \\mathrm{A}$ ; $\\underline{I}_0 = -\\underline{I}_1 \\times 2/8 = j824{,}8\\ \\mathrm{A}$." },
        { texte: "Courant de terre : $3\\underline{I}_0 = j2474\\ \\mathrm{A}$, module $2474\\ \\mathrm{A}$." },
        { texte: "Retour aux phases : $|\\underline{I}_b| = |\\underline{I}_c| = 5151\\ \\mathrm{A}$, à $166{,}1°$ et $13{,}9°$ ; $\\underline{I}_b + \\underline{I}_c = 3\\underline{I}_0$.", note: "Contrôle : $\\underline{V}_1 = \\underline{E} - \\underline{Z}_1\\underline{I}_1 = 4949\\ \\mathrm{V}$, égal à $\\underline{V}_2$ et $\\underline{V}_0$ ; $\\underline{V}_a = 3 \\times 4949 = 14\\,846\\ \\mathrm{V}$, la phase saine monte de $29\\ \\%$." },
      ],
      visuelCorrection(conteneur, moteurApi) {
        const r = calculerDefaut(3, E_H, C(0, 2), C(0, 2), C(0, 6), C(0));
        const o = { x: 380, y: 140 };
        const k = 110 / 5200;
        const d =
          "<defs>" + marqueur("cs-k5-m") + marqueur("cs-k5-m0", SEQ[0].couleur) + "</defs>" +
          TRAITS + ' stroke-width="1" opacity="0.4"><path d="M120 140H640"/></g>' +
          TRAITS + ' stroke-width="2.6"><path d="' + seg(o, pt(o, r.Ib, k)) + '" marker-end="url(#cs-k5-m)"/><path d="' + seg(o, pt(o, r.Ic, k)) + '" marker-end="url(#cs-k5-m)"/></g>' +
          etoile(o, [ech(3, r.I0)], k, 0, "cs-k5-m0") +
          ECRITS + texte(pt(o, r.Ib, k).x - 70, pt(o, r.Ib, k).y - 6, "Ib = 5 151 A") + texte(pt(o, r.Ic, k).x - 40, pt(o, r.Ic, k).y - 8, "Ic = 5 151 A") +
          texte(o.x + 8, pt(o, ech(3, r.I0), k).y - 4, "3 I0 = Ib + Ic = 2 474 A") + "</g>";
        schemaCorrection(moteurApi, conteneur, "0 0 760 180", d, "Courants de phase et courant de terre, en violet pointillé, pour le défaut biphasé-terre.");
      },
    })
  );

  ressources.push(
    api.exercice.qcm(cible, {
      id: "cs-k6-diagnostic",
      titre: "Déclenchement d'un départ sain",
      niveau: "diagnostic",
      enonce:
        "<p>Sur un réseau HTA souterrain à neutre mis à la terre par une résistance, un défaut à la terre sur le départ 3 fait déclencher le départ 3, mais aussi le départ 5, sain, très long et entièrement en câble. Les protections de terre des deux départs sont des relais à maximum de courant résiduel non directionnels réglés à $20\\ \\mathrm{A}$. Quelle est la cause la plus probable ?</p>",
      options: [
        { texte: "Le courant capacitif des phases saines du départ 5 dépasse le seuil de $20\\ \\mathrm{A}$", juste: true },
        { texte: "La résistance de neutre est coupée" },
        { texte: "Un défaut biphasé simultané sur le départ 5" },
        { texte: "Le courant de charge du départ 5 dépasse son réglage de phase" },
      ],
      etapes: [
        { texte: "Pendant le défaut, la terre monte vers le potentiel de la phase en défaut ; les phases saines de tous les départs voient près de la tension composée par rapport à la terre." },
        { texte: "Chaque départ sain renvoie alors son courant capacitif, $3\\omega C_0V$ pour sa propre capacité, vers le défaut, et son relais voit ce courant comme un courant résiduel." },
        { texte: "Pour $0{,}3\\ \\mu\\mathrm{F/km}$ et $20\\ \\mathrm{kV}$ : $3\\omega C_0V = 3{,}3\\ \\mathrm{A}$ par kilomètre ; au-delà de $6\\ \\mathrm{km}$ de câble, le seuil de $20\\ \\mathrm{A}$ est dépassé.", note: "Remèdes : seuil supérieur à environ $1{,}2$ fois le courant capacitif propre du départ, ou protection directionnelle de terre. Une résistance de neutre coupée réduirait au contraire le courant de défaut." },
      ],
      visuelCorrection: correctionEtapes(
        ["défaut sur le départ 3 : phases saines à environ √3 V par rapport à la terre", "départ 5 sain : il renvoie 3 ω C0 V vers le défaut", "3 × 314 × 0,3 µF × 11 547 V = 3,3 A par km de câble", "plus de 6 km : seuil de 20 A dépassé → déclenchement intempestif"],
        "Courant capacitif d'un départ sain pendant un défaut à la terre."
      ),
    })
  );

  ressources.push(
    api.exercice.reponseCourte(cible, {
      id: "cs-k7-conceptuel",
      titre: "Le triangle et le courant homopolaire",
      niveau: "conceptuel",
      enonce:
        "<p>Sans calcul : pourquoi un défaut phase-PE côté basse tension d'un transformateur Dyn11 ne fait-il apparaître aucun courant résiduel sur le réseau HTA, alors que deux lignes HTA sont parcourues par un courant ?</p>",
      motsCles: [["triangle", "delta"], ["homopolaire", "residuel", "somme"], ["referme", "circule", "boucle", "tourne", "compense", "nulle"]],
      minimum: 2,
      etapes: [
        { texte: "Côté basse tension, le courant de défaut est un courant d'une seule phase : il contient une composante homopolaire, refermée par le neutre relié à la terre." },
        { texte: "Côté HTA, les ampères-tours de la colonne en défaut sont compensés par l'enroulement de la même colonne ; dans un triangle, cet enroulement est raccordé entre deux lignes." },
        { texte: "Le courant entre par une ligne et ressort par l'autre : la somme des trois courants de ligne est nulle. La composante homopolaire circule dans le triangle, elle ne sort pas sur les lignes.", note: "Conséquence : une protection de terre HTA ne voit jamais un défaut basse tension derrière un Dyn ; il faut l'éliminer côté basse tension." },
      ],
      visuelCorrection: correctionEtapes(
        ["BT : courant d'une seule phase, retour par le neutre : contient I0", "HTA : enroulement de la colonne relié entre deux lignes", "courant entrant par A, sortant par B : somme des lignes nulle", "I0 reste piégé dans le triangle"],
        "Le triangle referme le courant homopolaire."
      ),
    })
  );
}

/* --------------------------------------------------------------------------
   L. Quiz de fin de séance
   -------------------------------------------------------------------------- */

function panneauPhaseurs(cx, cy, angles) {
  const o = { x: cx, y: cy };
  let d = "";
  let e = "";
  angles.forEach((a, i) => {
    const decal = angles[0] === angles[1] ? (i - 1) * 14 : 0;
    const depart = { x: o.x + decal, y: o.y };
    const bout = { x: depart.x + 70 * Math.cos((a * Math.PI) / 180), y: depart.y - 70 * Math.sin((a * Math.PI) / 180) };
    d += '<path d="' + seg(depart, bout) + '" marker-end="url(#cs-q-m)"/>';
    const lbl = { x: depart.x + 86 * Math.cos((a * Math.PI) / 180), y: depart.y - 86 * Math.sin((a * Math.PI) / 180) };
    e += texte(lbl.x - 4, lbl.y + 4, "abc"[i]);
  });
  return { d, e };
}

const DESSIN_ORDRES = (() => {
  const p1 = panneauPhaseurs(130, 110, [90, -30, 210]);
  const p2 = panneauPhaseurs(400, 110, [90, 90, 90]);
  const p3 = panneauPhaseurs(670, 110, [90, 210, -30]);
  return (
    "<defs>" + marqueur("cs-q-m") + "</defs>" +
    TRAITS + ' stroke-width="2.4">' + p1.d + p2.d + p3.d + "</g>" +
    ECRITS + p1.e + p2.e + p3.e + texte(90, 210, "système 1") + texte(360, 210, "système 2") + texte(630, 210, "système 3") +
    texte(20, 18, "rotation commune dans le sens trigonométrique", ' font-size="11"') + "</g>"
  );
})();

const VISUELS_QUIZ = [
  etapes(["courants inverses : ordre a, c, b", "champ tournant en sens contraire du rotor", "couple de freinage et courants rotoriques à près de 100 Hz"], "Effet de la séquence inverse."),
  etapes(["système direct parfait : Vb = a² Va, Vc = a Va", "V0 = Va (1 + a² + a) / 3 = 0", "V2 = Va (1 + a⁴ + a²) / 3 = 0"], "Un système équilibré direct n'a ni inverse ni homopolaire."),
  etapes(["Ia = 100 A, Ib = Ic = 0", "I0 = I1 = I2 = Ia / 3", "= 33,33 A chacun"], "Courant d'une seule phase."),
  etapes(["somme des trois courants de phase = 3 I0", "mesurée par un tore ou trois TC en parallèle", "nom : courant résiduel"], "Courant résiduel."),
  etapes(["Ik2 = (√3 / 2) Ik3 si Z2 = Z1", "= 0,866 × 10 kA", "= 8,66 kA"], "Biphasé et triphasé."),
  etapes(["Ib = Ic = 0 : I0 = I1 = I2", "Va = Zf Ia : V0 + V1 + V2 = 3 Zf I0", "trois réseaux en série, refermés sur 3 Zf"], "Interconnexion du défaut phase-terre."),
  etapes(["système 1 : a, b, c dans l'ordre direct", "système 2 : trois phaseurs égaux, homopolaire", "système 3 : b en avance de 120° sur a, inverse"], "Ordre de passage des phases."),
  etapes(["ligne aérienne : Z0 = Zs + 2 Zm", "mutuelles qui s'ajoutent, retour par la terre", "Z0 ≈ 2 à 4 Z1"], "Impédance homopolaire d'une ligne."),
  etapes(["3 Rn = 120 Ω domine Z1 + Z2 + Z0", "Ik1 ≈ 3 E / 3 Rn = E / Rn", "= 11 547 / 40 ≈ 289 A"], "Courant limité par la résistance de neutre."),
  etapes(["neutre isolé : Z0 → ∞", "Vb / E → |a² - 1| = √3", "phases saines à la tension composée"], "Phases saines en neutre isolé."),
];

function construireQuiz(racine, api) {
  if (!racine.querySelector("#l-quiz-bloc")) return;
  const quiz = api.quiz(
    "#l-quiz-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Des courants inverses dans le stator d'un moteur asynchrone qui tourne près du synchronisme produisent :</p>",
        options: [
          "un champ tournant en sens contraire, un couple de freinage et des courants rotoriques à près de deux fois la fréquence du réseau",
          "un champ fixe, sans effet sur le couple",
          "un champ tournant dans le même sens, qui s'ajoute au couple utile",
          "aucun champ, comme les courants homopolaires",
        ],
        bonnes: [0],
        explication: "Le champ inverse défile à $(2 - s)$ fois le synchronisme par rapport au rotor : couple de freinage, pertes rotoriques accrues.",
        resume: "Séquence inverse dans un moteur",
      },
      {
        type: "vraiFaux",
        enonce: repere(1) + "<p>Un système triphasé équilibré dans l'ordre direct a des composantes inverse et homopolaire nulles.</p>",
        reponse: true,
        explication: "Avec $\\underline{V}_b = \\underline{a}^2\\underline{V}_a$ et $\\underline{V}_c = \\underline{a}\\underline{V}_a$, les coefficients de $\\underline{V}_0$ et $\\underline{V}_2$ valent $1 + \\underline{a} + \\underline{a}^2 = 0$.",
        resume: "Système équilibré",
      },
      {
        type: "calcul",
        enonce: repere(2) + "<p>Une seule phase est parcourue par un courant : $\\underline{I}_a = 100\\ \\mathrm{A}$, $\\underline{I}_b = \\underline{I}_c = 0$. Module de la composante directe, en ampères ?</p>",
        valeur: 100 / 3,
        unite: "A",
        tolerance: 0.02,
        explication: "$\\underline{I}_0 = \\underline{I}_1 = \\underline{I}_2 = \\underline{I}_a/3 = 33{,}3\\ \\mathrm{A}$.",
        resume: "Composantes d'un courant monophasé",
      },
      {
        type: "courte",
        enonce: repere(3) + "<p>Comment appelle-t-on la somme $\\underline{I}_a + \\underline{I}_b + \\underline{I}_c = 3\\underline{I}_0$, mesurée par un tore qui entoure les trois phases ?</p>",
        motsCles: [["residuel", "homopolaire"]],
        minimum: 1,
        explication: "Le courant résiduel ; c'est trois fois la composante homopolaire, grandeur de base des protections de terre.",
        resume: "Courant résiduel",
      },
      {
        type: "calcul",
        enonce: repere(4) + "<p>Loin des machines tournantes, $\\underline{Z}_2 = \\underline{Z}_1$. Le courant de défaut triphasé vaut $10\\ \\mathrm{kA}$. Courant de défaut biphasé isolé franc, en kiloampères ?</p>",
        valeur: 5 * Math.sqrt(3),
        unite: "kA",
        tolerance: 0.02,
        explication: "$|\\underline{I}_b| = \\sqrt3\\,E/|2\\underline{Z}_1| = (\\sqrt3/2)\\,I_{k3} = 8{,}66\\ \\mathrm{kA}$.",
        resume: "Biphasé et triphasé",
      },
      {
        type: "qcm",
        enonce: repere(5) + "<p>Pour un défaut phase-terre à travers $\\underline{Z}_f$, les réseaux de séquence sont reliés :</p>",
        options: [
          "en série, la boucle étant refermée sur $3\\underline{Z}_f$",
          "en parallèle, avec $\\underline{Z}_f$ dans la branche homopolaire",
          "direct et inverse en parallèle, homopolaire ouvert",
          "direct seul, à travers $\\underline{Z}_f$",
        ],
        bonnes: [0],
        explication: "$\\underline{I}_0 = \\underline{I}_1 = \\underline{I}_2$ impose la série ; $\\underline{V}_a = \\underline{Z}_f \\cdot 3\\underline{I}_0$ fait apparaître $3\\underline{Z}_f$.",
        resume: "Interconnexion phase-terre",
      },
      {
        type: "schema",
        enonce: repere(6) + "<p>Les trois systèmes ci-dessous tournent tous dans le sens trigonométrique. Lequel est un système inverse ?</p>",
        consigne: "Cliquez sur le système inverse.",
        viewBox: "0 0 800 220",
        dessin: DESSIN_ORDRES,
        zones: [
          { x: 30, y: 20, largeur: 200, hauteur: 175, etiquette: "système 1" },
          { x: 300, y: 20, largeur: 200, hauteur: 175, etiquette: "système 2" },
          { x: 570, y: 20, largeur: 200, hauteur: 175, etiquette: "système 3", juste: true },
        ],
        explication: "Dans le système 3, b est en avance de $120°$ sur a : l'ordre de passage devant un axe fixe est a, c, b. Le système 1 est direct, le système 2 homopolaire.",
        resume: "Reconnaître une séquence",
      },
      {
        type: "vraiFaux",
        enonce: repere(7) + "<p>L'impédance homopolaire d'une ligne aérienne est en général plus faible que son impédance directe.</p>",
        reponse: false,
        explication: "$\\underline{Z}_0 = \\underline{Z}_s + 2\\underline{Z}_m$ : les mutuelles s'ajoutent et le retour se fait par la terre ; $\\underline{Z}_0$ vaut typiquement deux à quatre fois $\\underline{Z}_1$.",
        resume: "Impédance homopolaire d'une ligne",
      },
      {
        type: "calcul",
        enonce: repere(8) + "<p>Réseau $20\\ \\mathrm{kV}$, neutre relié à la terre par $R_n = 40\\ \\Omega$, défaut phase-terre franc près du poste. Ordre de grandeur du courant de défaut, en ampères, en négligeant toutes les autres impédances ?</p>",
        valeur: 20000 / Math.sqrt(3) / 40,
        unite: "A",
        tolerance: 0.03,
        explication: "$3R_n$ domine : $I_{k1} \\approx 3E/(3R_n) = 11\\,547/40 = 289\\ \\mathrm{A}$ ; le calcul complet de la section H donne $288{,}3\\ \\mathrm{A}$ aux barres.",
        resume: "Résistance de neutre",
      },
      {
        type: "qcm",
        enonce: repere(9) + "<p>Réseau à neutre isolé, capacités négligées, défaut phase-terre franc sur a. Tension des phases saines par rapport à la terre :</p>",
        options: ["$\\sqrt3$ fois la tension simple", "la tension simple, inchangée", "deux fois la tension simple", "nulle"],
        bonnes: [0],
        explication: "$\\underline{Z}_0 \\to \\infty$ : $\\underline{V}_b/\\underline{E} \\to \\underline{a}^2 - 1$, de module $\\sqrt3$ ; la terre prend le potentiel de la phase a.",
        resume: "Neutre isolé",
      },
    ],
    { titre: "Dix questions sur les composantes symétriques et les défauts" }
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
      { categorie: "Définition", question: "Quels sont les trois systèmes de séquence ?", reponse: "Direct : ordre a, b, c ; inverse : ordre a, c, b ; homopolaire : trois phaseurs égaux. Tous tournent dans le même sens." },
      { categorie: "Formule", question: "Comment calcule-t-on la composante directe ?", reponse: "$\\underline{V}_1 = (\\underline{V}_a + \\underline{a}\\underline{V}_b + \\underline{a}^2\\underline{V}_c)/3$." },
      { categorie: "Formule", question: "Que vaut la composante homopolaire ?", reponse: "La moyenne $(\\underline{V}_a + \\underline{V}_b + \\underline{V}_c)/3$ : le déplacement du point neutre." },
      { categorie: "Impédances", question: "Impédances de séquence d'une ligne transposée ?", reponse: "$\\underline{Z}_1 = \\underline{Z}_2 = \\underline{Z}_s - \\underline{Z}_m$ ; $\\underline{Z}_0 = \\underline{Z}_s + 2\\underline{Z}_m$, deux à quatre fois $\\underline{Z}_1$ en aérien." },
      { categorie: "Neutre", question: "Comment compte une impédance de neutre ?", reponse: "$3\\underline{Z}_n$, et seulement dans le réseau homopolaire, car elle est traversée par $3\\underline{I}_0$." },
      { categorie: "Transformateur", question: "Que voit-on en homopolaire à travers un Dyn ?", reponse: "Vu de l'étoile yn : $\\underline{Z}_{cc}$, refermé dans le triangle ; vu du triangle : circuit ouvert. Le réseau amont n'entre pas dans $\\underline{Z}_0$ côté basse tension." },
      { categorie: "Défauts", question: "Interconnexion pour un phase-terre, un biphasé, un biphasé-terre ?", reponse: "Série avec $3\\underline{Z}_f$ ; direct et inverse en parallèle par $\\underline{Z}_f$ ; les trois en parallèle." },
      { categorie: "Rapport", question: "Quand le monophasé dépasse-t-il le triphasé ?", reponse: "Quand $\\underline{Z}_0 < \\underline{Z}_1$ : $I_{k1}/I_{k3} = 3|\\underline{Z}_1|/|2\\underline{Z}_1 + \\underline{Z}_0| > 1$. Exemple : bornes basse tension d'un Dyn." },
      { categorie: "Surtension", question: "Qu'est-ce que le facteur de défaut à la terre ?", reponse: "Le rapport entre la tension la plus élevée d'une phase saine pendant un défaut à la terre et la tension simple ; de $1$ à $\\sqrt3$, sous $1{,}4$ si le neutre est effectivement à la terre." },
      { categorie: "Site", question: "Défaut phase-PE au tableau du site : valeur et vu côté HTA ?", reponse: "$5536\\ \\mathrm{A}$, un peu plus que le triphasé, $5488\\ \\mathrm{A}$ ; côté HTA, $65{,}5\\ \\mathrm{A}$ sur deux lignes seulement, contre $112{,}5\\ \\mathrm{A}$ sur trois en triphasé." },
    ],
    { titre: "Dix cartes à retourner" }
  );
  if (cartes) ressources.push(cartes);
}

/* --------------------------------------------------------------------------
   N. Révision espacée
   -------------------------------------------------------------------------- */

const VISUELS_REVISION = [
  etapes(["Va = Vb = Vc = 100 V, en phase", "V0 = 300 / 3 = 100 V", "V1 = 100 (1 + a + a²) / 3 = 0 ; V2 = 0"], "Trois tensions égales : homopolaire pur."),
  etapes(["Ik1 / Ik3 = 3 |Z1| / |2 Z1 + Z0|", "= 3 / (2 + 0,5)", "= 1,2"], "Monophasé plus fort que le triphasé."),
  etapes(["défaut BT : I0 refermé par le neutre", "côté HTA en triangle : I0 tourne dans le triangle", "aucun courant résiduel HTA"], "Le triangle bloque l'homopolaire."),
  etapes(["ΔU ≈ (R P + X Q) / U", "= (2 × 3 × 10⁶ + 4 × 1 × 10⁶) / 20 000", "= 500 V"], "Chute de tension approchée."),
  etapes(["ligne inductive : P suit l'angle", "l'actif va du nœud en avance de phase", "vers le nœud en retard"], "Sens de la puissance active."),
  etapes(["ZT = ucc U² / Sn", "= 0,04 × 410² / 160 000", "= 0,04203 Ω = 42,03 mΩ"], "Impédance d'un transformateur."),
  etapes(["état (1, 0, 0) : vAO = +270 V, vBO = vCO = -270 V", "vnO = (270 - 270 - 270) / 3", "= -90 V : la composante homopolaire du triplet"], "Tension de mode commun d'un onduleur."),
];

function construireRevision(racine, api) {
  if (!racine.querySelector("#n-revision-bloc")) return;
  const quiz = api.quiz(
    "#n-revision-bloc",
    [
      {
        type: "qcm",
        enonce: repere(0) + "<p>Cette séance. Trois tensions de phase identiques, $\\underline{V}_a = \\underline{V}_b = \\underline{V}_c = 100\\angle 0°\\ \\mathrm{V}$. Leurs composantes valent :</p>",
        options: [
          "$\\underline{V}_0 = 100\\ \\mathrm{V}$, $\\underline{V}_1 = \\underline{V}_2 = 0$",
          "$\\underline{V}_1 = 100\\ \\mathrm{V}$, $\\underline{V}_0 = \\underline{V}_2 = 0$",
          "$\\underline{V}_0 = \\underline{V}_1 = \\underline{V}_2 = 33{,}3\\ \\mathrm{V}$",
          "$\\underline{V}_0 = 300\\ \\mathrm{V}$, $\\underline{V}_1 = \\underline{V}_2 = 0$",
        ],
        bonnes: [0],
        explication: "Trois phaseurs égaux forment un système homopolaire pur : $\\underline{V}_0 = 100\\ \\mathrm{V}$.",
        resume: "Système homopolaire",
      },
      {
        type: "calcul",
        enonce: repere(1) + "<p>Cette séance. Impédances purement réactives, $\\underline{Z}_2 = \\underline{Z}_1$ et $\\underline{Z}_0 = 0{,}5\\,\\underline{Z}_1$. Rapport $I_{k1}/I_{k3}$ pour un défaut franc ?</p>",
        valeur: 1.2,
        unite: "",
        tolerance: 0.02,
        explication: "$I_{k1}/I_{k3} = 3/(2 + 0{,}5) = 1{,}2$ : le monophasé dépasse le triphasé de $20\\ \\%$.",
        resume: "Monophasé et triphasé",
      },
      {
        type: "vraiFaux",
        enonce: repere(2) + "<p>Cette séance. Le courant homopolaire d'un défaut phase-PE côté basse tension d'un Dyn11 se retrouve sous forme de courant résiduel sur le réseau HTA.</p>",
        reponse: false,
        explication: "Il circule dans le triangle : les courants de ligne HTA, présents sur deux lignes, ont une somme nulle.",
        resume: "Dyn11 et homopolaire",
      },
      {
        type: "calcul",
        enonce: repere(3) + "<p>Cours précédent. Ligne $20\\ \\mathrm{kV}$, $R = 2\\ \\Omega$, $X = 4\\ \\Omega$ par phase, charge $P = 3\\ \\mathrm{MW}$, $Q = 1\\ \\mathrm{Mvar}$. Chute de tension approchée, en volts ?</p>",
        valeur: 500,
        unite: "V",
        tolerance: 0.02,
        explication: "$\\Delta U \\approx (RP + XQ)/U = (6 + 4) \\times 10^6/20\\,000 = 500\\ \\mathrm{V}$, soit $2{,}5\\ \\%$.",
        resume: "Chute de tension",
      },
      {
        type: "qcm",
        enonce: repere(4) + "<p>Cours précédent. Sur une ligne inductive, la puissance active circule :</p>",
        options: [
          "du nœud dont la tension est en avance de phase vers celui dont la tension est en retard",
          "du nœud de plus grand module de tension vers le plus faible",
          "toujours du poste source vers la charge",
          "dans le sens du réactif",
        ],
        bonnes: [0],
        explication: "$P = U_1U_2\\sin\\delta/X$ : l'actif suit l'angle ; c'est le réactif qui suit l'écart des modules.",
        resume: "Sens de l'actif",
      },
      {
        type: "calcul",
        enonce: repere(5) + "<p>Cours Calcul des courants de court-circuit. Transformateur de $160\\ \\mathrm{kVA}$, $u_{cc} = 4\\ \\%$, $410\\ \\mathrm{V}$ à vide. Module de son impédance par phase ramenée à $410\\ \\mathrm{V}$, en milliohms ?</p>",
        valeur: (0.04 * 410 * 410 * 1000) / 160000,
        unite: "mΩ",
        tolerance: 0.02,
        explication: "$Z_T = u_{cc}U^2/S_n = 0{,}04 \\times 410^2/160\\,000 = 42{,}03\\ \\mathrm{m\\Omega}$ ; c'est aussi, à peu près, son impédance homopolaire vue de l'étoile.",
        resume: "Impédance de transformateur",
      },
      {
        type: "calcul",
        enonce: repere(6) + "<p>Cours Onduleurs triphasés. Bus de $540\\ \\mathrm{V}$, point milieu O ; état de commutation $(1, 0, 0)$, donc $v_{AO} = +270\\ \\mathrm{V}$ et $v_{BO} = v_{CO} = -270\\ \\mathrm{V}$. Tension de mode commun $v_{nO}$, en volts ?</p>",
        valeur: -90,
        unite: "V",
        tolerance: 0.02,
        explication: "$v_{nO} = (v_{AO} + v_{BO} + v_{CO})/3 = -90\\ \\mathrm{V}$ : c'est exactement la composante homopolaire du triplet, invisible sur une charge en étoile à neutre isolé.",
        resume: "Mode commun",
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
    titre: "Où en suis-je sur les défauts et les composantes symétriques ?",
  });
  if (auto) ressources.push(auto);
}
