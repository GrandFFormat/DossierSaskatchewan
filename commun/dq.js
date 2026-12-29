// La logique de DossierQuébec, partagée par les sept pages.
//
// Elle vivait en ligne dans index.html, donc recopiée à l'identique dans six pages de 2 Mo.
// Ici, le navigateur la prend une seule fois et la garde.
//
// Script CLASSIQUE, jamais un module : les fonctions appelées depuis les attributs onclick du
// HTML doivent vivre dans la portée globale. Il est posé après tout le HTML, donc le document
// est déjà analysé quand ce code démarre.

/* ---------------- LES DONNÉES DE LA PAGE ---------------- */
//
// Chaque page déclare dans <body data-donnees="…"> ce qu'elle affiche, et ne charge que ça.
// Avant, les six pages de la racine portaient les neuf jeux en ligne, identiques : 500 ko par
// page, dont la quasi-totalité ne servait pas à la vue affichée. Ouvrir /lexique téléchargeait
// les 735 votes nominatifs.
//
// Ce sont des `let`, pas des `const` : ils sont vides jusqu'à l'arrivée des fichiers. Toute
// fonction de rendu tourne APRÈS chargerDonnees(), et celles dont la vue n'est pas sur la page
// sortent immédiatement (voir les gardes en tête de chacune).
let motions = [];
let ministers = [], bills = [], votes = [], presences = {}, historiqueLeg = {}, deputesRaw = [],
    deputeEmails = {}, newsItems = [], petitions = [], promises = [], stats = null, journal = [], lobbyistes = null, lobbyProjets = null;

// Dérivés des précédents, recalculés une fois les fichiers arrivés.
let deputes = [], deputeById = new Map(), voteById = new Map();

// Nom déclaré dans data-donnees → variable à remplir. Trois noms visent `bills` avec des
// contenus différents, et c'est voulu : l'accueil n'a besoin que des 4 projets récents, la page
// des votes que des titres et parrains. Charger les 143 projets complets pour ça, c'était 113 ko.
const _remplir = {
  ministers: (v) => { ministers = v; },
  bills: (v) => { bills = v; },
  apercuBills: (v) => { bills = v; },
  billsTitres: (v) => { bills = v; },
  // Page Ministres : le parrain et son rôle, rien d'autre (« PL parrainés », billsSponsoredBy).
  billsParrains: (v) => { bills = v; },
  votes: (v) => { votes = v; },
  presences: (v) => { presences = v; },
  // Législatures terminées : présence et PL parrainés par personne (pastilles des cartes).
  historiqueLeg: (v) => { historiqueLeg = v; },
  deputesRaw: (v) => { deputesRaw = v; },
  deputeEmails: (v) => { deputeEmails = v; },
  newsItems: (v) => { newsItems = v; },
  motions: (v) => { motions = v; },
  petitions: (v) => { petitions = v; },
  promises: (v) => { promises = v; },
  stats: (v) => { stats = v; },
  journal: (v) => { journal = v; },
  lobbyistes: (v) => { lobbyistes = v; },
  lobbyProjets: (v) => { lobbyProjets = v; },
};

// Presque tout sort de data/site/, que scripts/build-section-pages.js régénère. Le journal des
// mises à jour, lui, est écrit À LA MAIN : il vit à part, pour que personne ne le croie fabriqué.
// Le registre des lobbyistes est servi tel que le scraper l'écrit (data/lobbyistes.json).
const _chemins = { journal: '/data/journal.json', lobbyistes: '/data/lobbyistes.json', lobbyProjets: '/data/lobby-projets.json' };

// Les jeux qui n'ont pas pu arriver. Leur liste écrite dans le HTML par le build (div.prerendu)
// reste alors affichée : c'est justement le cas où elle sert. Voir retirerPrerendus().
const _echecs = new Set();
async function chargerDonnees(){
  const demandes = (document.body.dataset.donnees || '').split(',').map(s => s.trim()).filter(Boolean);
  // En parallèle : ces fichiers ne dépendent pas les uns des autres, les enchaîner coûterait
  // un aller-retour par jeu.
  await Promise.all(demandes.map(async (nom) => {
    const poser = _remplir[nom];
    if(!poser){ console.warn('jeu de données inconnu : ' + nom); return; }
    try {
      const r = await fetch(_chemins[nom] || `/data/site/${nom}.json`);
      if(!r.ok) throw new Error(r.status);
      poser(await r.json());
    } catch (e) {
      // Une page à moitié vide vaut mieux qu'une page blanche : on note et on continue.
      console.error(`données ${nom} non chargées :`, e.message);
      _echecs.add(nom);
    }
  }));
  deputes = deputesRaw.map(d => ({ name: d[0], riding: d[1], region: d[2], party: d[3], assnatId: d[4], wiki: d[6] ?? null }));
  deputeById = new Map(deputes.map(d => [d.assnatId, d]));
  voteById = new Map(votes.map(v => [v.id, v]));
  if(newsItems.length) newsAnchor = newsItems.reduce((max, n) => (n.date > max ? n.date : max), newsItems[0].date);
  // Les trois compteurs de l'accueil étaient posés par renderMinistres, renderBills et
  // renderVotes — des vues qui ne sont plus sur cette page. Ils viennent maintenant de stats.
  if(stats){
    const poser = (id, n) => { const e = document.getElementById(id); if(e) e.textContent = n; };
    poser('statMinistres', stats.ministres);
    poser('statProjets', stats.projets);
    poser('statVotes', stats.votes);
  }
}

// ARCHIVES (d'après DossierQuébec, 30 oct. 2026). La législature est la seule unité d'archive (pas la
// session : scrapers/bills.js marque déjà « mort » les projets d'une session close). Chaque build
// recopie la législature EN DIRECT dans data/archives/<n>/ (scripts/build-bill-pages.js pour les
// projets et leurs résumés, scrapers/build-votes-data.js pour les votes et leur nominatif). Tant que
// l'archive EST la législature en direct (aujourd'hui : la 30e), rien ne change à l'écran. Ensuite,
// /projets-de-loi?archives=30, /projets-de-loi/24-30 et /votes?archives=30 chargent l'archive ; la
// page /archives a une carte par législature terminée.
let archiveLeg = null;      // la législature archivée affichée, sinon null
let archivesDispo = [];     // les législatures archivées, sauf celle en direct
let legEnDirect = 0;        // la législature en direct, selon data/archives/index.json
let votesBase = '/data/votes';   // où vit le nominatif des votes affichés (archive ou direct)
async function chargerArchive(){
  const surProjets = !!document.getElementById('billsList');
  const surVotes = !!document.getElementById('votesList');
  const page = location.pathname.match(/^\/projets-de-loi\/\d+-(\d+)/);
  const demandee = Number(page ? page[1] : new URLSearchParams(location.search).get('archives')) || 0;
  // L'index se lit partout (quelques octets) : la page Ministres en a besoin pour lier les
  // « PL parrainés » d'une législature terminée (lienParrain).
  try {
    const idx = await fetch('/data/archives/index.json').then(r => r.ok ? r.json() : null);
    legEnDirect = (idx && idx.enDirect) || Math.max(0, ...bills.map(b => Number(b.legislature) || 0));
    archivesDispo = ((idx && idx.legislatures) || []).filter(l => l !== legEnDirect);
  } catch (e) { /* sans index : pas d'archives, la page marche comme avant */ }
  if(!demandee || !archivesDispo.includes(demandee) || (!surProjets && !surVotes)) return;
  try {
    // Les projets de l'archive : complets sur /projets-de-loi, pour leurs titres sur /votes.
    const r = await fetch(`/data/archives/${demandee}/bills.json`);
    if(!r.ok) throw new Error(r.status);
    bills = await r.json();
    archiveLeg = demandee;
    if(surVotes){
      const rv = await fetch(`/data/archives/${demandee}/votes.json`);
      if(!rv.ok) throw new Error(rv.status);
      votes = await rv.json();
      voteById = new Map(votes.map(v => [v.id, v]));
      votesBase = `/data/archives/${demandee}/votes`;
    }
  } catch (e) { console.error('archive non chargée :', e.message); }
}
// Une législature terminée : les projets non sanctionnés y sont morts, dissolution en cours ou non.
const legislatureFinie = () => ASSEMBLY.dissolved || archiveLeg !== null;
// « 30e législature » / « 30th Legislature ».
function nomLegislature(l, isEn){
  return isEn ? `${l}${l % 10 === 1 && l % 100 !== 11 ? 'st' : l % 10 === 2 && l % 100 !== 12 ? 'nd' : l % 10 === 3 && l % 100 !== 13 ? 'rd' : 'th'} Legislature` : `${l}<sup>e</sup> législature`;
}
// La bande « vous êtes dans les archives », au-dessus de la liste des projets ou des votes.
function renderArchivesNote(){
  const isEn = currentLang === 'en';
  const lang = paramLangue(true);
  for(const [tete, html] of [
    [document.getElementById('billsResultHead'), isEn
      ? `<b>Archives: ${nomLegislature(archiveLeg, true)}.</b> These bills belong to a legislature that has ended. <a href="/projets-de-loi${lang}">← Current bills</a>`
      : `<b>Archives de la ${nomLegislature(archiveLeg, false)}.</b> Ces projets datent d'une législature terminée. <a href="/projets-de-loi${lang}">← Projets de loi en cours</a>`],
    [document.querySelector('#view-votes .section-head'), isEn
      ? `<b>Archives: ${nomLegislature(archiveLeg, true)}.</b> These votes belong to a legislature that has ended. <a href="/votes${lang}">← Current votes</a>`
      : `<b>Archives de la ${nomLegislature(archiveLeg, false)}.</b> Ces votes datent d'une législature terminée. <a href="/votes${lang}">← Votes en cours</a>`],
  ]){
    if(!tete) continue;
    let note = tete.parentNode.querySelector(':scope > .archives-note.archives-bande');
    if(!archiveLeg){ if(note) note.remove(); continue; }
    if(!note){
      note = document.createElement('p');
      note.className = 'archives-note archives-bande';
      tete.before(note);
    }
    note.innerHTML = html;
  }
}
// La page /archives : une carte par législature terminée, la plus récente d'abord. Avant la première
// archive (la 30e), une ligne dit quand elle arrivera.
function renderArchives(){
  const liste = document.getElementById('archivesListe');
  if(!liste) return;
  const isEn = currentLang === 'en';
  if(!archivesDispo.length){
    const l = legEnDirect || 30;
    liste.innerHTML = `<li class="regle"><p>${isEn
      ? `The ${nomLegislature(l, true)} will be archived here when the ${l + 1}${(l + 1) % 10 === 1 && (l + 1) % 100 !== 11 ? 'st' : (l + 1) % 10 === 2 && (l + 1) % 100 !== 12 ? 'nd' : (l + 1) % 10 === 3 && (l + 1) % 100 !== 13 ? 'rd' : 'th'} opens.`
      : `La ${nomLegislature(l, false)} sera archivée ici à l'ouverture de la ${l + 1}<sup>e</sup>.`}</p></li>`;
    return;
  }
  const q = paramLangue(false);
  liste.innerHTML = archivesDispo.slice().sort((a, b) => b - a).map(l => `
      <li class="regle">
        <h2 class="regle-titre"><span class="regle-no">${l}<sup>${isEn ? '' : 'e'}</sup></span><span>${isEn ? `The ${nomLegislature(l, true)}` : `La ${nomLegislature(l, false)}`}</span></h2>
        <p class="archives-liens"><a href="/projets-de-loi?archives=${l}${q}">${isEn ? `Bills of the ${nomLegislature(l, true)}` : `Projets de loi de la ${nomLegislature(l, false)}`} →</a><br>
        <a href="/votes?archives=${l}${q}">${isEn ? `Votes of the ${nomLegislature(l, true)}` : `Votes de la ${nomLegislature(l, false)}`} →</a></p>
      </li>`).join('');
}

/* ---------------- I18N ---------------- */
const translations = {
  fr: {
    'hero.session':"30<sup>e</sup> législature · 3<sup>e</sup> session",
    'commandite.villes':"Saskatoon, Regina, Prince Albert… encore sans couverture",
    'commandite.cta':"Commanditer →",
    'commandite.p':"Ouvrez le suivi du conseil municipal de votre ville : ordres du jour, votes et résolutions en langage clair. Une commandite locale finance la couverture d'une ville.",
    'commandite.h':"Commanditez votre ville",
    'commandite.sur':"Commandite",
    'apercu.source':"Source officielle : <a href=\"https://www.legassembly.sk.ca/\" target=\"_blank\" rel=\"noopener\">legassembly.sk.ca</a>",
    'apercu.voirtout':"Voir tout →",
    'signales.depute':"écrire à votre député·e",
    'signales.agir':"Pour agir officiellement :",
    'hero.cta2n':"Les député·e·s",
    'footer.coffee':"Offre-moi un café",
    'fil.nouvelleslois':"Nouvelles lois",'nav.nouvelleslois':"Loi +",'sujet.nouvelleslois':"Les nouvelles lois de la Saskatchewan",'nlhero.l1':"Ce qui a changé,",'nlhero.l2':"mois par mois.",'nlhero.sub':"<b>Chaque loi de la Saskatchewan sanctionnée depuis janvier 2026, en quelques phrases.</b> Une loi sanctionnée n’est pas toujours en vigueur : chaque boîte dit ce qui s’applique déjà et ce qui reste à venir.",
    'nav.close':"Fermer",'nav.villes':"Villes",'nav.apercu':"Aperçu",'nav.ministres':"Ministres",'nav.projets':"Projets de loi",
    'projets.tousvotes':"Tous les votes nominaux, motions comprises →",
  'nav.votes':"Votes",'nav.archives':"Archives",'nav.quoideneuf':"Quoi de neuf",'nav.compte':"Compte & à propos",'nav.trouve':"Trouvez votre député·e",
    'nav.lexique':"Lexique",'nav.rtv':"Représentez votre ville",'nav.personnes':"Qui gravite autour",'nav.petitions':"Pétitions",'nav.apropos':"D'où viennent ces données",
    'stat.ministres':"Ministres",'stat.projets':"Projets de loi",'stat.votes':"Votes enregistrés",
    'cal.status':"L'Assemblée siège depuis le 27 octobre 2026 · 3e session de la 30e législature",
    'etape.1':"Dépôt", 'etape.2':"Débat et comité", 'etape.3':"Adoption / Sanction",
    'resume.label':"Résumé", 'resume.h':"L’essentiel en 30 secondes",
    'hero.pill':"Données en direct · 30e législature", 'hero.h1':"Cultiver une démocratie", 'hero.h2':"lisible.",
    'hero.p':"Qui siège, qui légifère, qui vote quoi. L’Assemblée législative de la Saskatchewan, mesurée par personne et traduite en langage clair — sans jugement ni verdict.",
    'hero.cta1':"Explorer les projets", 'hero.cta2':"Voir les votes", 'hero.indice':"Votes nominatifs par mois",
    'sanct.h':"Récolte récente · lois sanctionnées", 'sanct.source':"Source : legassembly.sk.ca · Site citoyen non officiel",
    'h.composition':"Composition — 61 sièges",
    'h.billsrecent':"Projets de loi récemment actifs",
    'h.ministres':"Ministres et député·e·s",
    'h.projets':"Projets de loi",
    'h.votes':"Registre des votes",
    'h.compte':"Compte",
    'h.trouve':"Trouvez votre député·e",
    'h.quoideneuf':"Quoi de neuf",
    'h.quoideneuf.sub':"Dernières activités réelles à l'Assemblée législative",
    'h.motions':"Dernières motions",'h.motions.sub':"Les motions mises aux voix à l'Assemblée législative, de la plus récente à la plus ancienne",
    'h.lexique':"Lexique du jargon parlementaire",
    'h.lexique.sub':"Pour comprendre le reste du site sans avoir fait un cours de science politique",
    'h.personnes':"Qui gravite autour de l'Assemblée",
    'h.petitions':"Pétitions présentées à l'Assemblée législative",
    'h.apropos':"D'où viennent ces données, et comment aller plus loin",
    'ph.searchMinistres':"Nom, circonscription, région ou ministère…",
    'ph.searchBills':"Numéro, titre ou mot-clé…",
    // Voir la note du côté anglais : la bande « C'est quoi, challenger ? » change de deuxième
    // ligne pendant la dissolution. Le français a besoin de SA clé, sinon applyLanguage
    // retombe sur le texte écrit dans le HTML — celui qui promet une pétition.
    'chexp.p2.dissous':"<b>Un compte (courriel) est requis</b> — une demande par personne, aucune demande anonyme. L'Assemblée est dissoute : ces projets sont morts au feuilleton. Les demandes restent enregistrées et comptées — elles diront, à la rentrée du 17 novembre, ce que les gens voulaient voir expliqué.",
    'filter.statuts':"Statuts", 'filter.etapes':"Étapes",
    'ph.searchDeputes':"Nom, circonscription ou région…",
    'ph.searchVotes':"Mot-clé : sujet, numéro de projet de loi…",
    'btn.follow':"+ Suivre",'btn.following':"✓ Suivi",
    'btn.viewSummary':"+ Voir le résumé",'btn.hideSummary':"− Masquer le résumé",
    'btn.viewFull':"Voir le texte complet sur legassembly.sk.ca →",
    'footer.left':"Site non officiel — données publiques de l'Assemblée législative de la Saskatchewan et du gouvernement de la Saskatchewan ·",
    'footer.right':"Une réalisation de",
    'footer.source':"Code source",
    // Le français que les pages portaient en dur avant de passer à l'anglais (site anglophone) :
    // ramené ici pour que « ?lang=fr » affiche encore tout en français.
    'nav.mondossier':"Mon dossier",
    'diss.h':"⚠️ L'Assemblée est dissoute — élections le 5 octobre",
    'diss.p1':"Le <b>27 août 2026</b>, l'Assemblée nationale a été dissoute : la 43<sup>e</sup> législature est terminée. Il n'y a plus de député·e·s en poste — celles et ceux qui siégeaient sont maintenant candidat·e·s ou se retirent. Le gouvernement, lui, reste en place le temps de la campagne.",
    'diss.p2':"Conséquence directe : <b>tous les projets de loi qui n'avaient pas été sanctionnés sont morts avec elle.</b> Ils devront repartir de zéro devant la nouvelle Assemblée, convoquée le <b>17 novembre 2026</b>. Ce qui reste ici, c'est le bilan complet de la 43<sup>e</sup> législature : les lois adoptées, les votes de chaque député·e, et les projets qui n'ont pas abouti.",
    'diss.cta':"Ce que les partis promettent →",
    'sujet.apercu':"L'Assemblée législative de la Saskatchewan en clair",
    'hero.l1':"Qui siège,",
    'hero.l2':"qui légifère,",
    'hero.l3':"qui vote quoi.",
    'hero.manifesto':"L'Assemblée législative de la Saskatchewan, réorganisée <b>par personne</b> et traduite <b>en langage clair</b> — <b>sans jugement ni verdict</b>. Site citoyen indépendant, vraies données publiques.",
    'hero.cta':"Explorer →",
    'ch.more':"Voir plus →",
    'apercu.recent.sub':"Cliquez un projet pour lire son résumé en langage clair et son étape.",
    'promo.sur':"Compte gratuit",
    'promo.h':"Suivez les projets de loi qui vous touchent",
    'promo.p':"Sans mot de passe : un lien arrive par courriel. Jusqu'à 10 projets suivis dans Mon dossier.",
    'promo.diss':"Les projets de loi de la 43e législature sont morts à la dissolution du 27 août : le suivi reprendra avec les premiers projets de loi de la nouvelle législature, convoquée le 17 novembre 2026.",
    'promo.compte.h':"Votre compte",
    'promo.mesdossiers':"Mon dossier →",
    'ch.papier':"<b>✍️ En Saskatchewan, une pétition se signe encore à l’encre.</b> Pas de pétition en ligne : chaque signature doit être originale, écrite sur la pétition même, sans photocopie, télécopie ni version électronique. Et la pétition n’arrive en Chambre que si une ou un député accepte de la présenter. L’<a href=\"https://www.assnat.qc.ca/fr/exprimez-votre-opinion/petition/index.html\" target=\"_blank\" rel=\"noopener\">Assemblée nationale du Québec</a> accepte les pétitions en ligne depuis 2009, la <a href=\"https://www.ourcommons.ca/procedure/procedure-and-practice-3/ch_22_4-f.html\" target=\"_blank\" rel=\"noopener\">Chambre des communes</a> depuis 2015. <a href=\"https://www.legassembly.sk.ca/media/xq4ddcwt/practical-guide-to-petitions-october-2024-v10.pdf\" target=\"_blank\" rel=\"noopener\">Les règles officielles ↗</a>",
    'pet.sub':"Pas de pétition électronique en Saskatchewan : elles se signent sur papier et un·e député·e les dépose en Chambre",
    'mission.eyebrow':"Notre mission",
    'mission.st1':"Le site officiel de l'Assemblée est la source la plus fiable qui existe. Celui-ci la rend juste",
    'mission.st2':"plus facile à suivre.",
    'mission.assnat.tag':"legassembly.sk.ca fait",
    'mission.assnat.1':"Organise tout par document officiel",
    'mission.assnat.2':"La source légale et complète de tout",
    'mission.assnat.3':"Neutre — ne compare et ne résume jamais",
    'mission.site.tag':"Ce site essaie de faire",
    'mission.site.1':"Organise tout par personne : une fiche, tous ses dossiers",
    'mission.site.2':"Traduit le jargon en langage clair (voir le Lexique)",
    'mission.site.3':"Vous laisse suivre ce qui vous touche, sans jugement ni verdict",
    'fil.promesses':"Promesses",
    'fil.bd':"Mises à jour du site",
    'footer.etmoi':"et moi",
    'footer.flaticon':"Icônes : Flaticon",
    'footer.rss':"Flux RSS",
    // La page /regles (5 oct. 2026) : les règles de sources du site, lien dans le pied de page.
    'footer.regles':"Les règles",
    // La page /lobbyisme (6 oct. 2026) : le registre des lobbyistes, lu avec l'accord du registraire.
    'footer.lobby':"Lobbying",
    'avis.reprise':"Ce site pourrait fermer : l'achalandage est faible et je me concentre sur le Québec. <b>Vous voulez le reprendre ?</b> Il resterait dans le réseau des sites provinciaux reliés par <a href=\"https://dossiercanada.ca/\" target=\"_blank\" rel=\"noopener\">dossiercanada.ca</a>. Coût : environ 30 $ par mois pour un abonnement Claude, et c'est à peu près tout. Écrivez à <a href=\"mailto:info@dossierquebec.ca\">info@dossierquebec.ca</a>.",
    'fil.lobby':"Lobbying",
    'sujet.lobby':"Le registre des lobbyistes de la Saskatchewan",
    'lobbyhero.l1':"Qui fait du lobbying,",
    'lobbyhero.l2':"et sur quoi.",
    'lobbyhero.sub':"Toute personne payée pour faire du lobbying auprès du gouvernement doit s'inscrire à un registre public. <b>Voici qui est inscrit, pour parler de quoi, et à qui.</b>",
    'lobby.chercher':"Organisation, sujet, ministère, ministre…",
    'lobby.parsujet':"Par sujet",
    'lobby.h':"Les inscriptions actives",
    'lobby.langue':"Les textes du registre sont en anglais : ils sont montrés tels que publiés, sans traduction.",
    'lobby.lire.h':"Comment lire cette page",
    'lobby.lire.1':"<b>Une inscription n'est pas une faute.</b> Faire du lobbying est légal ; ce que la loi exige, c'est de le déclarer. Ce registre est justement la preuve que c'est fait à visage découvert.",
    'lobby.lire.2':"<b>Une inscription décrit une intention.</b> Elle dit de quoi une organisation compte parler, et à qui. Elle ne dit pas qu'une rencontre a eu lieu, ni ce qui en est sorti.",
    'lobby.lire.3':"<b>Ce que la page ne montre pas.</b> Les noms des lobbyistes, les adresses et le personnel politique nommé restent sur la fiche officielle, à un clic. On montre ici l'organisation, ce qui est demandé et les titulaires de charge publique visés.",
    'lobby.lire.4':"<b>Aucun lien n'est fait avec un projet de loi</b> tant qu'il ne se prouve pas dans les documents officiels.",
    'lobby.voir':"Voir qui est inscrit →",
    'fil.regles':"Les règles",
    'fil.archives':"Archives",
    'sujet.archives':"Archives de l'Assemblée législative",
    'archhero.l1':"Les archives,",
    'archhero.l2':"législature par législature.",
    'archhero.sub':"Les projets de loi et les votes nominatifs des législatures terminées, tels qu'ils étaient à la dernière séance. <b>Rien n'y change après coup.</b>",
    'sujet.regles':"Les règles de sources de DossierSaskatchewan",
    'regleshero.l1':"Les règles,",
    'regleshero.l2':"noir sur blanc.",
    'regleshero.sub':"Le site ne publie que ce que l'Assemblée législative, le gouvernement ou un parti a lui-même publié, tel quel, avec un lien vers l'original. <b>Et il dit clairement ce qui manque.</b>",
    'regles.1.h':"Jamais de donnée inventée",
    'regles.1.p':"C'est la règle numéro un. Si une information manque, la case reste vide ou le site le dit. On ne devine pas et on ne complète pas.",
    'regles.2.h':"Sources primaires seulement",
    'regles.2.p':"On cite l'institution ou le parti lui-même, jamais quelqu'un qui en parle : l'<b>Assemblée législative de la Saskatchewan</b> (ses procès-verbaux officiels, les Votes and Proceedings ; les PDF de ses projets de loi et leurs notes explicatives ; sa page des député·e·s) pour les projets de loi, les votes et les député·e·s ; le <b>gouvernement de la Saskatchewan</b> (la page du Cabinet sur saskatchewan.ca) pour les ministres ; la <b>plateforme officielle du Saskatchewan Party</b>, publiée sur son site, pour les promesses ; le <b>registre des lobbyistes de la Saskatchewan</b> (Office of the Registrar of Lobbyists), lu avec l'accord écrit du Bureau, pour les inscriptions de lobbyisme.",
    'regles.3.h':"Aucun média",
    'regles.3.p':"Rien n'est tiré des médias. Une promesse faite en conférence de presse, mais jamais publiée par le parti, n'apparaît donc pas sur le site.",
    'regles.4.h':"On ne contourne jamais une protection",
    'regles.4.p':"Le programme qui lit les sites officiels se présente pour ce qu'il est, avec l'adresse de ce site. Si un site répond par un CAPTCHA ou un défi contre les robots, il s'arrête au lieu d'insister : rien n'est écrit, et les données de la veille restent en place.",
    'regles.5.h':"Les promesses sont citées mot pour mot",
    'regles.5.p':"Chaque promesse est une citation exacte de la plateforme du parti. Un script vérifie que chaque citation se retrouve telle quelle dans la source ; une citation introuvable n'est pas publiée. Chaque carte porte un lien « Voir la source », qui mène à l'original.",
    'regles.6.h':"Aucun verdict",
    'regles.6.p':"Le site ne dit jamais « promesse tenue » ou « promesse brisée ». Il place la promesse à côté des projets de loi qui la mettent en œuvre, chacun avec sa source. C'est vous qui jugez.",
    'regles.7.h':"Le texte officiel fait toujours foi",
    'regles.7.p':"Les résumés en langage clair sont rédigés par intelligence artificielle à partir du texte officiel de chaque projet de loi, et le texte intégral reste à un clic. Un résumé décrit le projet tel que déposé et n'est pas un document officiel : c'est le texte de l'Assemblée qui compte. Le site est indépendant et non officiel.",
    'regles.8.h':"On explique ce qui manque",
    'regles.8.p':"Quand une source est absente ou incomplète, la page le dit et dit pourquoi. La page des promesses ne suit que le parti au pouvoir, et seulement les 12 engagements qu'il a mis en avant : elle le dit. Un projet de loi amendé en comité porte un avis, parce que son résumé décrit le texte tel que déposé. Une absence ne doit jamais être lue comme un silence d'un parti.",
    'regles.suite':"Ces règles s'appliquent partout sur le site. Voyez-les à l'œuvre sur la page <a href=\"/promesses\">Promesses</a>, et suivez ce qui change dans les <a href=\"/sources\">mises à jour du site</a>.",
    'sujet.ministres':"Ministres et député·e·s de la Saskatchewan",
    'minhero.l1':"Conseil des ministres",
    'minhero.l2':"&amp; toute l'Assemblée.",
    'minhero.sub':"Les ministres, puis les 61 député·e·s de tous les partis (<b>les député·e·s sont plus bas</b>) — <b>une seule recherche pour les deux.</b>",
    'apercu.composition.sub':"30e législature · répartition par caucus",
    'lp.titre':"Lire la présence aux votes",
    'lp.lien':"Définition complète → Lexique",
    'lp.formule':"<b>88 %</b> : sur 100 votes nominatifs tenus depuis son premier vote de la législature, la personne a voté à 88 — pour ou contre, peu importe le sens.",
    'lp.debut':"Les votes nominatifs sont rares en Saskatchewan : la plupart des projets passent de vive voix, sans que les noms soient notés. Avec si peu de votes, un seul jour manqué pèse lourd dans un taux. Le compte part du premier vote de chacun.",
    'lp.pres':"<b>—</b> : le président de l'Assemblée*. Par neutralité, il ne vote que pour départager une égalité (règle 40 du Règlement de l'Assemblée) : pas de vote ne veut pas dire une absence.",
    'lp.nd':"<b>n/d</b> : aucun vote nominatif pour cette personne.",
    'lp.officiel':"Ce n'est pas une mesure officielle : un vote manqué n'en dit pas la raison.",
    'lp.aster':"* Le président de l'Assemblée n'est pas le premier ministre : il dirige les débats et reste neutre, alors que le premier ministre dirige le gouvernement et vote comme les autres élus.",
    'lp.aster2':"** Mis à jour chaque jour : le site relit les procès-verbaux officiels de l'Assemblée (Votes and Proceedings) et recalcule le taux de chacun, puis la médiane, les couleurs et les nombres ci-dessus. Un vote tenu un jour apparaît le soir même ou le lendemain matin.",
    'h.ministres2':"Les ministres",
    'min.sub2b':"ministres — liste officielle saskatchewan.ca",
    'h.comparateur':"Comparateur",
    'comp.sub':"Deux ministres, les mêmes faits, côte à côte — jamais un classement",
    'min.restTitle':"Le reste de l'Assemblée",
    'min.restNote':"Tous les partis — 61 sièges au total",
    'trouve.info':"Ces 61 entrées viennent directement de la liste officielle des député·e·s en fonction à l'Assemblée législative. Certains sièges peuvent changer entre deux mises à jour (démission, élection partielle) — cette liste est un instantané pris à la dernière mise à jour.",
    'dissp.h':"⚠️ Ces projets ne sont jamais devenus des lois",
    'dissp.p':"L'Assemblée a été dissoute le <b>27 août 2026</b>. Tout projet de loi qui n'avait pas été <b>sanctionné</b> est donc <b>mort au feuilleton</b> — c'est le terme officiel de l'Assemblée. Sur les cartes, on l'écrit en clair : <b>« mort dans l'œuf »</b> si le projet n'a jamais dépassé la présentation, <b>« tombé en cours de route »</b> s'il s'était rendu plus loin. Dans les deux cas, il devra repartir de zéro devant la nouvelle Assemblée (17 novembre 2026). Les projets marqués « Sanctionnée » sont, eux, bel et bien devenus des lois.",
    'sujet.projets':"Projets de loi de la Saskatchewan",
    'projhero.l1':"Projets de loi,",
    'projhero.l2':"traduits en clair.",
    'projhero.sub':"Chaque projet résumé en langage courant, avec son étape réelle dans le processus. <b>Le texte intégral reste toujours à un clic sur legassembly.sk.ca.</b>",
    'legend.label':"Le chemin d'un projet de loi :",
    'legend.link':"C'est quoi ces étapes ? → Lexique",
    'chexp.h':"✋ C'est quoi, « challenger » ?",
    'chexp.p1':"Un clic sur « Demander une explication » = une demande citoyenne pour que le parrain du projet l'explique en langage clair, et pour qu'on le garde à l'œil ensemble.",
    'chexp.p2':"<b>Un compte (courriel) est requis</b> — une demande par personne, aucune demande anonyme. Le total de chaque projet est public : il montre quels projets les gens veulent voir expliqués.",
    'sujet.votes':"Votes nominatifs à l'Assemblée législative",
    'votehero.l1':"Qui a voté",
    'votehero.l2':"pour, contre, absent.",
    'votehero.sub':"Le registre des votes nominatifs, tel quel. <b>On n'interprète pas — on montre.</b> Une absence peut être une mission officielle, une maladie, un conflit d'horaire.",
    'votes.sub':"30e législature — décomptes et détail nominatif officiels",
    'votes.info.b':"Sur le détail « qui a voté quoi »",
    'votes.info.text':" — l'Assemblée législative inscrit le nom de chaque député·e pour chaque vote par appel nominal dans ses procès-verbaux officiels (Votes and Proceedings). Le détail nominatif ci-dessus est lu dans ces procès-verbaux, rien d'autre.",
    'lire.h':"Comment lire un vote",
    'lire.1.h':"Vote nominal",
    'lire.1.p':"Le nom de chaque député·e est inscrit au procès-verbal officiel de l'Assemblée (Votes and Proceedings). C'est le seul type de vote qu'on peut attribuer à une personne.",
    'lire.2.h':"Adopté ≠ loi",
    'lire.2.p':"Un vote gagné fait avancer le projet d'une étape. Il ne devient loi qu'après la sanction du lieutenant-gouverneur.",
    'lire.3.h':"Ligne de parti",
    'lire.3.p':"La plupart des votes suivent la consigne du parti. Les votes libres sont rares — et c'est là que le détail nominatif devient intéressant.",
    'sujet.promesses':"Promesses électorales 2024",
    'prom.l1':"Ce qu'ils promettent,",
    'prom.l2':"ce qu'ils en feront.",
    'prom.sub':"Les engagements du parti au pouvoir à l'élection du 28 octobre 2024, chacun avec sa source. <b>Aucun verdict n'est rendu ici</b> : la promesse est citée telle quelle, à côté de ce que l'Assemblée en a fait.",
    'prom.method':"Notre méthode :",
    'prom.m1':"Citation exacte",
    'prom.m2':"Source liée",
    'prom.m3':"Aucun jugement",
    'prom.byparty':"Par parti",
    'prom.bytheme':"Par sujet",
    'prom.caq':"On suit ici les promesses du <b>Saskatchewan Party</b>, qui a remporté l'élection et gouverne avec la majorité des sièges : c'est lui qui a le pouvoir de les réaliser. Une seule source est acceptée : <b>ses documents officiels</b>, cités mot pour mot.",
    'prom.meth.h':"D'où viennent ces promesses",
    'prom.meth.1':"<b>Du parti lui-même.</b> Chaque citation vient de la plateforme 2024 publiée sur le site du Saskatchewan Party, reproduite mot pour mot. Un script vérifie que chaque citation se retrouve telle quelle dans la source ; sinon, elle est retirée. Le lien « Voir la source » de chaque carte mène à l'original.",
    'prom.meth.2':"<b>Ce ne sont pas toutes les promesses.</b> Nous reprenons les 12 engagements que le parti a mis en avant en publiant sa plateforme, tels quels, sans la classer par importance. La plateforme complète en contient davantage.",
    'prom.meth.3':"<b>Pourquoi le gouvernement seulement.</b> Le parti majoritaire dépose la plupart des projets de loi et peut les faire adopter : ses promesses sont celles qu'on peut vérifier dans les faits. L'opposition n'a pas ce pouvoir.",
    'prom.meth.4':"<b>Une absence ne dit rien.</b> Un engagement qui n'est pas dans cette liste peut figurer dans la plateforme complète.",
    'prom.meth.5':"<b>Rien n'est tiré des médias.</b> Un engagement annoncé en conférence de presse mais jamais publié par le parti n'apparaît pas ici.",
    'prom.meth.fin':"Autrement dit : une absence dans cette liste ne dit rien de ce qu'un parti pense. Pour la liste complète, suivez le lien vers la source.",
    'prom.next.h':"Et maintenant ?",
    'prom.next.p':"Chaque promesse est placée à côté des projets de loi qui la mettent en œuvre, avec la phrase des notes explicatives officielles qui le montre. Quand aucun projet n'en parle, la carte le dit. La 3e session est ouverte depuis le <b>27 octobre 2026</b> : chaque nouveau projet de loi est relu de la même façon.",
    'sujet.lexique':"Lexique de l'Assemblée législative",
    'lexhero.l1':"Le jargon,",
    'lexhero.l2':"décodé.",
    'lexhero.sub':"« Sanction royale », « étude détaillée », « bâillon »… Le Parlement a son vocabulaire. <b>Ici, chaque terme est expliqué comme à un·e ami·e.</b>",
    'h.promesses':"Promesses électorales",
    'prom.lex':"Les engagements du parti au pouvoir à l'élection du 28 octobre 2024, chacun avec sa source. Aucun verdict : la promesse, citée mot pour mot.",
    'prom.lex.cta':"Voir les promesses →",
    'quicknav.label':"Aller à :",
    'quicknav.personnes':"Qui gravite autour",
    'quicknav.lobby':"Registre des lobbyistes",
    'quicknav.lexiqueitem':"Lexique",
    'quicknav.apropos':"D'où viennent ces données",
    'pers.sub':"Les rôles publics qu'on n'avait pas encore couverts — vrais noms, vérifiés sur des sites officiels",
    'pers.g1':"À l'intérieur de l'Assemblée",
    'pers.g2':"Représentante de la Couronne",
    'pers.g3':"Officiers indépendants — nommés par l'Assemblée, pas par le gouvernement",
    'pers.1.role':"Président de l'Assemblée législative", 'pers.1.desc':"Préside les séances et applique le Règlement. Député de Melfort (Saskatchewan Party), mais la présidence exige la neutralité : il ne vote que pour départager une égalité.",
    'pers.2.role':"Greffière de l'Assemblée législative", 'pers.2.desc':"Plus haute fonctionnaire non partisane de l'Assemblée depuis le 1er janvier 2023 : conseille la présidence et les députés sur la procédure et tient les archives officielles, dont les procès-verbaux que ce site lit chaque jour.",
    'pers.3.role':"Lieutenante-gouverneure de la Saskatchewan", 'pers.3.desc':"Représente le Roi en Saskatchewan. C'est elle qui donne la sanction royale citée sur chaque fiche de projet de loi de ce site.",
    'pers.4.role':"Vérificatrice provinciale", 'pers.4.desc':"Audite les dépenses et la gestion du gouvernement, et fait rapport directement à l'Assemblée.",
    'pers.5.role':"Ombudsman et commissaire aux divulgations d'intérêt public", 'pers.5.desc':"Traite les plaintes des citoyens contre les services provinciaux et protège les employés publics qui signalent des actes répréhensibles.",
    'pers.6.role':"Directeur général des élections", 'pers.6.desc':"Organise les élections provinciales. En poste depuis le 1er juin 2012, reconduit le 4 novembre 2021.",
    'pers.7.role':"Commissaire aux conflits d'intérêts et registraire des lobbyistes", 'pers.7.desc':"Conseille et enquête sur la conduite des députés, et tient le registre des lobbyistes. Reconduit pour cinq ans le 1er juillet 2025.",
    'pers.8.role':"Commissaire à l'information et à la protection de la vie privée", 'pers.8.desc':"Veille à l'accès aux documents publics et à la protection des renseignements personnels. En poste depuis le 1er mai 2025.",
    'pers.9.role':"Défenseure des enfants et des jeunes", 'pers.9.desc':"Défend les droits des jeunes qui reçoivent des services provinciaux. Reconduite pour cinq ans le 1er avril 2025.",
    'pers.3.badge':"Cérémoniel + sanction des lois",
    'pers.badge.designee':"Officier de l'Assemblée",
    'pers.info':"Ces personnes exercent des fonctions publiques officielles et sont nommées selon un processus prévu par la loi — c'est en cela que l'information ci-dessus est publique. Ça ne veut pas dire que tout ce qui les concerne devient public : je m'en tiens ici à leur fonction officielle, comme pour tout le reste du site.",
    'suggest.h':"Un mot vous échappe ?",
    'suggest.p':"Si vous avez buté sur un terme en lisant un projet de loi ou un vote, d'autres aussi. Suggérez-le sur la page Facebook — il sera ajouté avec une définition en langage clair.",
    'suggest.cta':"✉ Suggérer un terme",
    'h.lobby':"Le registre des lobbyistes",
    'lobby.sub':"Qui est payé pour influencer les décisions publiques — et comment le consulter",
    'lobby.body':"Toute personne payée pour faire du lobbying auprès de <b>titulaires de charge publique</b> de la Saskatchewan (ministres, député·e·s, hauts fonctionnaires…) doit inscrire ses activités dans un <b>registre public</b> en ligne, tenu par le <b>registraire des lobbyistes</b> (Maurice Herauf, K.C., voir plus haut), un officier indépendant de l'Assemblée. Les bénévoles et les citoyens qui défendent leurs propres intérêts n'ont pas à s'inscrire.",
    'lobby.note':"Ce que ce site montre du registre : les inscriptions actives, lues avec l'accord écrit du Bureau du registraire des lobbyistes et montrées telles qu'elles étaient à la date de lecture affichée avec chacune, avec un lien vers la fiche officielle. Les noms et les adresses des lobbyistes ne sont pas recopiés : ils restent sur la fiche officielle. Le registraire et son Bureau n'appuient pas ce site, et le registre officiel reste la référence.",
    'lobby.link1':"Rechercher dans le registre ↗",
    'lobby.link2':"Bureau du registraire des lobbyistes ↗",
    'lex.1.t':"Projet de loi",
    'lexcat.proc':"Processus",
    'lex.1.d':"Le texte qu'un député ou le gouvernement soumet à l'Assemblée pour qu'il devienne une loi. Il devient une vraie loi seulement une fois adopté puis sanctionné.",
    'lex.2.t':"Adoption du principe",
    'lex.2.d':"La première grande étape : l'Assemblée vote pour dire si elle est d'accord avec l'idée générale du projet de loi, avant d'en étudier le détail article par article.",
    'lex.3.t':"Étude détaillée",
    'lex.3.d':"L'étape où un comité (un petit groupe de député·e·s) passe le projet de loi au peigne fin, article par article, et peut y proposer des amendements.",
    'lex.4.t':"Adoption",
    'lex.4.d':"Le vote final en Chambre sur l'ensemble du projet de loi, une fois toutes les étapes précédentes complétées.",
    'lex.5.t':"Sanction",
    'lex.5.d':"La toute dernière étape administrative : la lieutenante-gouverneure donne son assentiment officiel, et le projet de loi devient formellement une loi de la Saskatchewan.",
    'lex.6.t':"Commission parlementaire",
    'lex.6.d':"Un groupe plus restreint de député·e·s qui étudie un sujet ou un projet de loi en profondeur, entend des experts et des citoyens, avant que ça revienne devant l'Assemblée au complet.",
    'lex.7.t':"Vote par appel nominal",
    'lexcat.votes':"Votes",
    'lex.7.d':"Un vote où le nom de chaque député·e et son choix (Pour/Contre) sont officiellement consignés — par opposition à un vote de vive voix, où seul le résultat global est noté.",
    'lex.8.t':"Procès-verbal",
    'lex.8.d':"Le compte rendu officiel, mais résumé, de tout ce qui s'est passé pendant une séance : décisions, votes, dépôts de documents.",
    'lex.9.t':"Journal des débats",
    'lex.9.d':"La transcription complète, mot pour mot, de tout ce qui a été dit en Chambre — contrairement au procès-verbal, qui ne fait que résumer les décisions.",
    'lex.10.t':"Leader parlementaire",
    'lexcat.pers':"Personnes et rôles",
    'lex.10.d':"Le ou la député·e responsable d'organiser les travaux de son caucus à l'Assemblée — un peu le chef d'orchestre du calendrier et des débats pour son parti.",
    'lex.11.t':"Whip",
    'lex.11.d':"Le ou la député·e chargé·e de s'assurer que les membres de son caucus sont présents aux votes et suivent la ligne du parti.",
    'lex.12.t':"Ministre délégué / Ministre responsable de",
    'lex.12.d':"Un ministre qui n'est pas le grand titulaire d'un ministère, mais qui a la charge officielle d'un dossier précis à l'intérieur ou en marge de celui-ci.",
    'lex.13.t':"Présence (%)",
    'lexcat.outils':"Outils citoyens",
    'lex.13.d':"Le chiffre affiché sous chaque ministre (ex. « présence : 88 % (647/735) ») : sur les 735 votes par appel nominal enregistrés dans les 3 sessions de la législature, 647 sont ceux où cette personne apparaît comme Pour, Contre ou Abstention — donc était présente pour voter, peu importe le sens de son vote. Le compte débute à son tout premier vote détecté (une façon d'approximer le début de son mandat actuel sans donnée externe). L'Assemblée ne publie pas d'assiduité officielle ; c'est un indicateur de présence, pas une mesure officielle — même méthode que certains médias (ex. Radio-Canada).",
    'apropos.sources.h':"Sources publiques utilisées ici",
    'apropos.sources.p':"<b style=\"color:var(--ink)\">Projets de loi, étapes et votes</b> — lus chaque jour dans les procès-verbaux officiels (Votes and Proceedings) de l'Assemblée législative de la Saskatchewan, legassembly.sk.ca.<br><b style=\"color:var(--ink)\">Texte des projets de loi</b> — les PDF officiels de l'Assemblée (docs.legassembly.sk.ca), avec leurs notes explicatives.<br><b style=\"color:var(--ink)\">Député·e·s</b> — la page MLAs de l'Assemblée législative, lue chaque jour.<br><b style=\"color:var(--ink)\">Ministres</b> — la page du Conseil des ministres de saskatchewan.ca, en anglais et en français officiels.<br><b style=\"color:var(--ink)\">Résumés en clair</b> — écrits par une intelligence artificielle (Claude) à partir du texte officiel de chaque projet ; chaque fiche renvoie au texte officiel.",
    'sujet.mondossier':"Mon dossier",
    'mdhero.l1':"Vos projets de loi,",
    'mdhero.l2':"vos élus suivis.",
    'mdhero.sub':"Ce que vous suivez à l'Assemblée législative.",
    'maj.h':"Mises à jour du site",
    'maj.sub':"Ce qui a changé sur DossierSaskatchewan, du plus récent au plus ancien",
    'bd.back':"← Retour à l'aperçu",
    'bd.intro1':"Bonjour, moi c'est",
    'bd.intro3':"et dossiersaskatchewan.ca, c'est votre premier pas vers la démocratie !",
    'bd.mot1':"Si on veut que les gens comprennent la politique, il faut la ramener à leur niveau.",
    'bd.mot2':"Quand j'ai voulu m'y intéresser, en plus de ne pas connaître le jargon, les projets de loi tenaient en deux lignes… et cinquante PDF. Le commun des mortels passait son chemin.",
    'bd.mot3':"J'ai eu l'idée de me servir de l'intelligence artificielle pour, d'abord, analyser tout ça, et ensuite le vulgariser. C'est comme ça que DossierQuébec est né, puis DossierSaskatchewan.",
    'bd.mot4':"En plus du récapitulatif écrit par l'IA, j'ai mis à la disposition des gens un lexique qui explique les fondements du jargon politique. Je suis l'Éducaloi de la politique !",
    'bd.linkedin':"Me joindre sur LinkedIn ↗",
    'fil.accueil':"Accueil",
    'fil.lexique':"Lexique",
    'fil.ministres':"Ministres et député·e·s",
    'fil.projets':"Projets de loi",
    'fil.votes':"Votes",
    'fil.mondossier':"Mon dossier",
  },
  en: {
    'hero.session':"30th Legislature · 3rd Session",
    'commandite.villes':"Saskatoon, Regina, Prince Albert… still without coverage",
    'commandite.cta':"Sponsor →",
    'commandite.p':"Open the follow-up of your city's council: agendas, votes and resolutions in plain language. A local sponsorship funds a city's coverage.",
    'commandite.h':"Sponsor your city",
    'commandite.sur':"Sponsorship",
    'apercu.source':"Official source: <a href=\"https://www.legassembly.sk.ca/\" target=\"_blank\" rel=\"noopener\">legassembly.sk.ca</a>",
    'apercu.voirtout':"See all →",
    'signales.depute':"write to your MLA",
    'signales.agir':"To act officially:",
    'hero.cta2n':"The members",
    'fil.nouvelleslois':"New laws",'nav.nouvelleslois':"Law +",'sujet.nouvelleslois':"Saskatchewan's new laws",'nlhero.l1':"What changed,",'nlhero.l2':"month by month.",'nlhero.sub':"<b>Every Saskatchewan law given Royal Assent since January 2026, in a few sentences.</b> A law that has received Royal Assent is not always in force: each box says what already applies and what is still to come.",
    'nav.close':"Close",'nav.villes':"Cities",'nav.apercu':"Overview",'nav.ministres':"Ministers",'nav.projets':"Bills",
    'projets.tousvotes':"All recorded votes, motions included →",
  'nav.votes':"Votes",'nav.archives':"Archives",'nav.quoideneuf':"What's new",'nav.compte':"Account & about",'nav.trouve':"Find your MLA",
    'nav.lexique':"Glossary",'nav.rtv':"Represent your city",'nav.personnes':"Who's involved",'nav.petitions':"Petitions",'nav.apropos':"Where this data comes from",
    'stat.ministres':"Ministers",'stat.projets':"Bills",'stat.votes':"Votes recorded",
    'h.composition':"Composition — 61 seats",
    'h.billsrecent':"Recently active bills",
    'h.ministres':"Ministers and MLAs",
    'h.ministres2':"The ministers",
    'min.merged.sub':"The Cabinet, then all 61 MLAs from every party — one search box for both",
    'min.sub2b':" ministers — official saskatchewan.ca list",
    'min.restTitle':"The rest of the Assembly",
    'min.restNote':"Every party — 61 seats total",
    'h.comparateur':"Comparator",
    'comp.sub':"Two ministers, the same facts, side by side — never a ranking",
    'h.projets':"Bills",
    'h.votes':"Vote registry",
    'h.compte':"Account",
    'h.trouve':"Find your MLA",
    'h.quoideneuf':"What's new",
    'h.quoideneuf.sub':"Real, recent activity from the Legislative Assembly",
    'h.motions':"Latest motions",'h.motions.sub':"Motions put to a recorded vote in the Legislative Assembly, newest first",
    'h.lexique':"Parliamentary glossary",
    'h.lexique.sub':"To understand the rest of the site without a political science degree",
    'h.personnes':"Who's involved around the Assembly",
    'h.petitions':"Petitions presented in the Legislative Assembly",
    'h.apropos':"Where this data comes from, and how to go further",
    'ph.searchMinistres':"Name, constituency, region, or ministry…",
    'ph.searchBills':"Number, title or keyword…",
    // Refonte brutaliste — heroes de vues et bandes explicatives
    'hero.l1':"Who sits,",
    'hero.l2':"who legislates,",
    'hero.l3':"who votes what.",
    'hero.manifesto':"Saskatchewan's Legislative Assembly, reorganized <b>by person</b> and translated into <b>plain language</b> — <b>no judgment, no verdict</b>. Independent citizen site, real public data.",
    'hero.cta':"Explore →",
    'projhero.l1':"Bills,",
    'projhero.l2':"translated plainly.",
    'projhero.sub':"Every bill summarized in everyday language, with its real stage in the process. The full text is always one click away on legassembly.sk.ca.",
    'votehero.l1':"Who voted",
    'votehero.l2':"for, against, absent.",
    'votehero.sub':"The recorded-division registry, as is. We don't interpret — we show. An absence can be an official mission, an illness, a scheduling conflict.",
    'minhero.l1':"The Cabinet",
    'minhero.l2':"& the whole Assembly.",
    'minhero.sub':"The ministers, then all 61 MLAs from every party (<b>the MLAs are further down</b>) — <b>one search for both.</b>",
    'lexhero.l1':"The jargon,",
    'lexhero.l2':"decoded.",
    'lexhero.sub':"“Royal assent”, “clause-by-clause study”, “closure”… Parliament has its own vocabulary. Here, every term is explained like you'd explain it to a friend.",
    'legend.label':"A bill's path:",
    'legend.link':"What are these stages? → Glossary",
    'chexp.h':"✋ What is “challenging”?",
    'chexp.p1':"One click on “Ask for an explanation” = a citizen request for the bill's sponsor to explain it in plain language, and for us to keep an eye on it together.",
    'chexp.p2':"An account (email) is required — one request per person, no anonymous requests. Each bill's total is public: it shows which bills people want explained.",
    // Pendant la dissolution : même geste, promesse différente. Aucune Assemblée ne peut
    // recevoir une pétition avant la rentrée — on dit donc ce qui arrive vraiment aux demandes.
    'chexp.p2.dissous':"<b>An account (email) is required</b> — one request per person, no anonymous requests. The Assembly is dissolved: these bills died on the order paper. Requests are still recorded and counted — when it returns on 17 November, they will show what people wanted explained.",
    'lire.h':"How to read a vote",
    'lire.1.h':"Recorded division",
    'lire.1.p':"Each MLA's name is recorded in the Votes and Proceedings, the Assembly's official minutes. It's the only kind of vote that can be attributed to a person.",
    'lire.2.h':"Passed ≠ law",
    'lire.2.p':"A winning vote moves the bill one stage forward. It only becomes law after assent by the Lieutenant-Governor.",
    'lire.3.h':"Party line",
    'lire.3.p':"Most votes follow the party's instruction. Free votes are rare — and that's where the nominal detail gets interesting.",
    'suggest.h':"Missing a word?",
    'suggest.p':"If a term tripped you up while reading a bill or a vote, it tripped others too. Suggest it on the Facebook page — it will be added with a plain-language definition.",
    'suggest.cta':"✉ Suggest a term",
    'ch.more':"See more →",
    'lexcat.proc':"Process", 'lexcat.votes':"Votes", 'lexcat.pers':"People & roles", 'lexcat.outils':"Citizen tools",
    'mission.eyebrow':"Our mission",
    'mission.st1':"The Assembly's official site is the most reliable source there is. This one just makes it ",
    'mission.st2':"easier to follow.",
    'filter.statuts':"Statuses", 'filter.etapes':"Stages",
    'ph.searchDeputes':"Name, constituency, or region…",
    'ph.searchVotes':"Keyword: subject, bill number…",
    'btn.follow':"+ Follow",'btn.following':"✓ Following",
    'btn.viewSummary':"+ View summary",'btn.hideSummary':"− Hide summary",
    'btn.viewFull':"View full text on legassembly.sk.ca →",
    'footer.left':"Unofficial site — public data from the Legislative Assembly of Saskatchewan and the Government of Saskatchewan ·",
    'footer.right':"A project by",
    'footer.source':"Source code",

    // Ministers
    'min.sub1':"Fréchette Cabinet, sworn in April 21, 2026 — ",
    'min.sub2':" members confirmed out of 29 announced",
    'min.incomplete.b':"Up to date.",
    'min.incomplete.pre':"These ",
    'min.incomplete.post':" ministers come directly from the official Cabinet page on saskatchewan.ca, scraped live — not a hand-maintained list.",
    // Bills
    'proj.sub':"43rd Legislature — real status as of June 12, 2026 (adjournment)",
    // Votes
    'votes.sub':"30th Legislature — official counts and by-MLA breakdown",
    'votes.info.b':"On the \u201cwho voted what\u201d detail",
    'votes.info.text':" — the Legislative Assembly records every MLA's name for each recorded division in its official minutes (Votes and Proceedings). The by-MLA breakdown above (“View names by MLA” button) is read from those official minutes, nothing else.",
    // Find your MNA
    'trouve.sub':"61 constituencies — full list, real Legislative Assembly data",
    'trouve.info':"These 61 entries come directly from the official list of sitting MLAs at the Legislative Assembly. Some seats may change between updates (resignation, by-election) — this list is a snapshot taken at the last update.",
    // What's new / calendar
    'cal.status':"The Assembly has been sitting since October 27, 2026 · third session of the 30th Legislature",
    'etape.1':"First reading", 'etape.2':"Debate and committee", 'etape.3':"Third reading / Assent",
    'resume.label':"Summary", 'resume.h':"The essentials in 30 seconds",
    'hero.pill':"Live data · 30th Legislature", 'hero.h1':"Growing a democracy", 'hero.h2':"you can read.",
    'hero.p':"Who sits, who legislates, who votes what. Saskatchewan's Legislative Assembly, measured person by person and translated into plain language — with no judgment and no verdict.",
    'hero.cta1':"Explore the bills", 'hero.cta2':"See the votes", 'hero.indice':"Recorded divisions by month",
    'sanct.h':"Recent harvest · laws assented", 'sanct.source':"Source: legassembly.sk.ca · Unofficial citizen site",
    'cal.title':"Sitting calendar",
    // Dissolution de la 43e législature (2026-08-27) — à retirer le 17 nov. 2026.
    'diss.h':"⚠️ The Assembly is dissolved — election October 5",
    'diss.p1':"On <b>August 27, 2026</b>, the National Assembly was dissolved: the 43rd legislature is over. There are no sitting members anymore — those who sat are now candidates or are stepping down. The government stays in place for the duration of the campaign.",
    'diss.p2':"Direct consequence: <b>every bill that had not been assented to died with it.</b> They will have to start over before the new Assembly, convened on <b>November 17, 2026</b>. What remains here is the full record of the 43rd legislature: the laws that passed, how each member voted, and the bills that did not make it.",
    'diss.cta':"What the parties are promising →",
    'prom.l1':"What they promise,",
    'prom.l2':"what they'll do with it.",
    'prom.sub':"The governing party's commitments in the October 28, 2024 election, each with its source. <b>No verdict is issued here</b>: each promise is quoted as written, next to what the Assembly has done about it.",
    'h.promesses':"Election promises",
    'prom.lex':"The governing party's commitments in the October 28, 2024 election, each with its source. No verdict: the promise, quoted word for word.",
    'prom.lex.cta':"See the promises →",
    'prom.byparty':"By party",
    'prom.bytheme':"By topic",
    'prom.method':"Our method:",
    'prom.m1':"Exact quote",
    'prom.m2':"Source linked",
    'prom.m3':"No judgment",
    'prom.caq':"This page follows the promises of the <b>Saskatchewan Party</b>, which won the election and governs with a majority of seats: it has the power to deliver them. Only one source is accepted: <b>its official documents</b>, quoted word for word.",
    'prom.meth.h':"Where these promises come from",
    'prom.meth.1':"<b>From the party itself.</b> Every quote comes from the 2024 platform published on the Saskatchewan Party's website, reproduced word for word. A script checks that each quote appears exactly as written in the source; if not, it is removed. The “See the source” link on each card leads to the original.",
    'prom.meth.2':"<b>These are not all the promises.</b> We use the 12 commitments the party highlighted when it released its platform, as published, without ranking it by importance. The full platform contains more.",
    'prom.meth.3':"<b>Why only the government.</b> The majority party introduces most bills and can get them passed: its promises are the ones that can be checked against what actually happens. The opposition doesn't have that power.",
    'prom.meth.4':"<b>An absence says nothing.</b> A commitment missing from this list may still be in the full platform.",
    'prom.meth.5':"<b>Nothing is taken from the news media.</b> A commitment announced at a press conference but never published by the party does not appear here.",
    'prom.meth.fin':"In short: an absence from this list says nothing about what a party thinks. For the full list, follow the link to the source.",
    'prom.next.h':"What's next?",
    'prom.next.p':"Each promise sits next to the bills that carry it out, with the sentence from the official explanatory notes that shows it. When no bill deals with it, the card says so. The third session opened on <b>October 27, 2026</b>: every new bill is checked the same way.",
    'dissp.h':"⚠️ These bills never became law",
    'dissp.p':"The Assembly was dissolved on <b>August 27, 2026</b>. Any bill that had not been <b>assented to</b> therefore <b>died on the Order Paper</b> — that is the Assembly's official term. On the cards we say it plainly: <b>“dead on arrival”</b> if the bill never got past introduction, <b>“died along the way”</b> if it got further. Either way, it must start over before the new Assembly (November 17, 2026). Bills marked “Assented to” did become law.",
    'cal.p1':"The Assembly doesn't sit year-round. Its Standing Orders set two working periods: a spring period starting the 2nd Tuesday of February (16 weeks, plus 2 intensive weeks), and a fall period starting the 3rd Tuesday of September (10 weeks, plus 2 intensive weeks). Outside these periods the Assembly is adjourned — barring a special sitting called by the Premier.",
    'cal.p2':"This page outlines the main working periods, not the daily schedule. For a day-by-day view of upcoming sittings and committees, the Assembly's official calendar remains the reference.",
    // Lexicon
    'lex.1.t':"Bill", 'lex.1.d':"The text a member or the government submits to the Assembly to become a law. It only becomes a real law once passed and then assented to.",
    'lex.2.t':"Passage in principle", 'lex.2.d':"The first big stage: the Assembly votes on whether it agrees with the general idea of the bill, before studying it in clause-by-clause detail.",
    'lex.3.t':"Clause-by-clause review", 'lex.3.d':"The stage where a committee (a small group of MLAs) goes through the bill in detail, clause by clause, and can propose amendments.",
    'lex.4.t':"Passage", 'lex.4.d':"The final vote in the Chamber on the entire bill, once all previous stages are complete.",
    'lex.5.t':"Assent", 'lex.5.d':"The very last administrative step: the Lieutenant Governor gives official assent, and the bill formally becomes a law of Saskatchewan.",
    'lex.6.t':"Parliamentary committee", 'lex.6.d':"A smaller group of MLAs who study a topic or bill in depth, hear experts and citizens, before it comes back before the full Assembly.",
    'lex.7.t':"Recorded vote", 'lex.7.d':"A vote where each MLA's name and choice (Yea/Nay) are officially recorded — as opposed to a voice vote, where only the overall result is noted.",
    'lex.8.t':"Minutes (Procès-verbal)", 'lex.8.d':"The official but summarized record of everything that happened during a sitting: decisions, votes, tabled documents.",
    'lex.9.t':"Debates journal (Journal des débats)", 'lex.9.d':"The complete, word-for-word transcript of everything said in the Chamber — unlike the minutes, which only summarize decisions.",
    'lex.10.t':"House leader", 'lex.10.d':"The MLA responsible for organizing their group's proceedings at the Assembly — a bit like the conductor of the calendar and debates for their party.",
    'lex.11.t':"Whip", 'lex.11.d':"The MLA in charge of making sure members of their caucus are present for votes and follow the party line.",
    'lex.12.t':"Minister Delegate / Minister Responsible for", 'lex.12.d':"A minister who isn't the main head of a department, but who officially holds responsibility for a specific file within or alongside it.",
    'lex.13.t':"Attendance (%)", 'lex.13.d':"The figure shown under each minister (e.g. “attendance: 88% (647/735)”): out of the 735 recorded votes across the legislature's 3 sessions, 647 are ones where this person appears as Yea, Nay, or Abstention — meaning they were present to vote, regardless of which way. The count starts from their very first detected vote (a way to approximate the start of their current term without external data). The Assembly does not publish official attendance; this is a presence proxy, not an official measure — the same method used by some media outlets (e.g. Radio-Canada).",
    // Who's involved
    'pers.sub':"The public roles we hadn't covered yet — real names, verified on official sites",
    'pers.g1':"Inside the Assembly",
    'pers.g2':"The Crown's representative",
    'pers.g3':"Independent officers — appointed by the Assembly, not the government",
    'pers.1.role':"Speaker of the Legislative Assembly", 'pers.1.desc':"Presides over sittings and enforces the Rules. MLA for Melfort (Saskatchewan Party), but the chair requires neutrality: the Speaker only votes to break a tie.",
    'pers.2.role':"Clerk of the Legislative Assembly", 'pers.2.desc':"The Assembly's top non-partisan official since January 1, 2023: advises the Speaker and members on procedure and keeps the official record, including the minutes this site reads every day.",
    'pers.3.role':"Lieutenant Governor of Saskatchewan", 'pers.3.desc':"Represents the King in Saskatchewan. She gives the royal assent cited on every bill card on this site.",
    'pers.4.role':"Provincial Auditor", 'pers.4.desc':"Audits government spending and management, and reports directly to the Assembly.",
    'pers.5.role':"Ombudsman and Public Interest Disclosure Commissioner", 'pers.5.desc':"Handles citizen complaints against provincial services, and protects public employees who report wrongdoing.",
    'pers.6.role':"Chief Electoral Officer", 'pers.6.desc':"Runs provincial elections. In office since June 1, 2012, reappointed November 4, 2021.",
    'pers.7.role':"Conflict of Interest Commissioner and Registrar of Lobbyists", 'pers.7.desc':"Advises on and investigates MLA conduct, and keeps the lobbyist registry. Reappointed for five years as of July 1, 2025.",
    'pers.8.role':"Information and Privacy Commissioner", 'pers.8.desc':"Oversees access to public documents and the protection of personal information. In office since May 1, 2025.",
    'pers.9.role':"Advocate for Children and Youth", 'pers.9.desc':"Protects the rights of young people who receive provincial services. Reappointed for five years as of April 1, 2025.",
    'pers.3.badge':"Ceremonial + assent to laws",
    'pers.badge.designee':"Officer of the Assembly",
    'pers.info':"These people hold official public functions and are appointed through a legally defined process — that's what makes the information above public. That doesn't mean everything about them becomes public: I stick to their official function here, as with the rest of the site.",
    'h.lobby':"The lobbyist registry",
    'lobby.sub':"Who's paid to influence public decisions — and how to look it up",
    'lobby.body':"Anyone paid to lobby Saskatchewan <b>public office holders</b> (ministers, MLAs, senior officials…) must record their activities in an online <b>public registry</b>, kept by the <b>Registrar of Lobbyists</b> (Maurice Herauf, K.C., see above), an independent officer of the Assembly. Volunteers and citizens pursuing their own interests don't have to register.",
    'lobby.note':"What this site shows of the registry: the active registrations, read with the written agreement of the Office of the Registrar of Lobbyists and shown as they stood on the reading date displayed with each one, with a link to the official entry. Lobbyists' names and addresses are not copied: they stay on the official entry. The Registrar and the Office do not endorse this site, and the official registry remains the reference.",
    'lobby.link1':"Search the registry ↗",
    'lobby.link2':"Office of the Registrar of Lobbyists ↗",
    // Petitions
    'ch.papier':"<b>✍️ In Saskatchewan, a petition is still signed in ink.</b> No online petitions: every signature must be original, written on the petition itself, with no photocopies, faxes or electronic versions. And a petition only reaches the House if an MLA agrees to present it. Quebec’s <a href=\"https://www.assnat.qc.ca/fr/exprimez-votre-opinion/petition/index.html\" target=\"_blank\" rel=\"noopener\">National Assembly</a> has accepted online petitions since 2009, the <a href=\"https://www.ourcommons.ca/procedure/procedure-and-practice-3/ch_22_4-e.html\" target=\"_blank\" rel=\"noopener\">House of Commons</a> since 2015. <a href=\"https://www.legassembly.sk.ca/media/xq4ddcwt/practical-guide-to-petitions-october-2024-v10.pdf\" target=\"_blank\" rel=\"noopener\">The official rules ↗</a>",
    'pet.sub':"No electronic petitions in Saskatchewan: they are signed on paper and an MLA presents them in the House",
    'pet.info':"Each petition above is reproduced as-is from the National Assembly's official list, with a link to the official page where you can find and sign it. The signature count shown is the one recorded at the last update — for the exact, current count, or to sign, use the \u201cFind and sign on assnat.qc.ca\u201d link on each card.",
    // Where this data comes from
    'apropos.sources.h':"Public sources used here",
    'apropos.sources.p':"<b style=\"color:var(--ink)\">Bills, stages and votes</b> — read every day from the official minutes (Votes and Proceedings) of the Legislative Assembly of Saskatchewan, legassembly.sk.ca.<br><b style=\"color:var(--ink)\">Bill text</b> — the Assembly's official PDFs (docs.legassembly.sk.ca), with their explanatory notes.<br><b style=\"color:var(--ink)\">MLAs</b> — the Legislative Assembly's MLAs page, read every day.<br><b style=\"color:var(--ink)\">Ministers</b> — the Cabinet page on saskatchewan.ca, in official English and French.<br><b style=\"color:var(--ink)\">Plain-language summaries</b> — written by artificial intelligence (Claude) from each bill's official text; every card links to the official text.",
    'apropos.missing.h':"What's missing for a real production site",
    'apropos.missing.p':"1. <b style=\"color:var(--ink)\">A backend that queries these sources automatically</b> (e.g. a scheduled task that re-reads the vote registry and the bill feed every day) and writes them to a real database.<br>2. <b style=\"color:var(--ink)\">Hosting</b> for this backend and database (e.g. Vercel + Supabase/Postgres, or a classic Node server).<br>3. <b style=\"color:var(--ink)\">The by-MNA vote detail</b>, to be extracted from the official registry — the single biggest missing piece for fully answering \u201cwho voted for what.\u201d<br>4. <b style=\"color:var(--ink)\">An attendance proxy</b>: the Assembly doesn't publish attendance as such; the best public indicator is an MNA's participation rate in recorded votes (the method used by media outlets such as Radio-Canada and The Canadian Press).",
    'apropos.claude.p':"I can write this backend and help you deploy it when you're ready — this is exactly the kind of project where <b style=\"color:var(--ink)\">Claude Code</b> is especially useful, because it can work directly inside a repository, run sync scripts, and iterate on deployment with you.",
    // Overview page
    'apercu.composition.sub':"30th Legislature · breakdown by caucus",
    'apercu.recent.sub':"Click a bill to read its plain-language summary and its stage.",
    'maj.h':"Site updates",
    'sujet.apercu':"Saskatchewan's Legislative Assembly in plain language",
    'sujet.ministres':"Saskatchewan ministers and MLAs",
    'sujet.projets':"Saskatchewan bills",
    'sujet.votes':"Recorded divisions in the Legislative Assembly",
    'sujet.promesses':"2024 election promises",
    'sujet.lexique':"Legislative Assembly glossary",
    'fil.accueil':"Home",
    'fil.ministres':"Ministers and MLAs",
    'fil.projets':"Bills",
    'fil.votes':"Votes",
    'fil.promesses':"Promises",
    'fil.lexique':"Glossary",
    'fil.bd':"Site updates",
    'nav.mondossier':"My file",
    'sujet.mondossier':"My file",
    'fil.mondossier':"My file",
    'mdhero.l1':"Your bills,",
    'mdhero.l2':"the members you follow.",
    'mdhero.sub':"What you follow at the Legislative Assembly.",
    'lp.titre':"How to read vote attendance",
    'lp.lien':"Full definition → Glossary",
    'lp.formule':"<b>88%</b>: out of 100 recorded divisions held since their first vote of the legislature, the person voted in 88 — for or against, whichever way.",
    'lp.debut':"Recorded divisions are rare in Saskatchewan: most bills pass by voice vote, with no names written down. With so few votes, a single missed day weighs heavily on a rate. The count starts at each person's first vote.",
    'lp.pres':"<b>—</b>: the Speaker*. To stay neutral, the Speaker votes only to break a tie (rule 40 of the Assembly's Rules): no vote does not mean an absence.",
    'lp.aster2':"** Updated every day: the site rereads the Assembly's official minutes (Votes and Proceedings) and recalculates each person's rate, then the median, the colours and the numbers above. A vote held one day shows up the same evening or the next morning.",
    'lp.aster':"* The Speaker is not the Premier: the Speaker presides over the debates and stays neutral, while the Premier heads the government and votes like the other members.",
    'lp.nd':"<b>n/a</b>: no recorded vote for this person.",
    'lp.officiel':"This is not an official measure: a missed vote does not tell why.",
    'promo.sur':"Free account",
    'promo.h':"Follow the bills that matter to you",
    'promo.p':"No password: a link arrives by email. Up to 10 bills followed in My file.",
    'promo.diss':"The bills of the 43rd legislature died when the Assembly was dissolved on August 27: following will resume with the first bills of the new legislature, convened on November 17, 2026.",
    'promo.compte.h':"Your account",
    'promo.mesdossiers':"My file →",
    'footer.villes':"Cities:",
    'maj.sub':"What changed on DossierSaskatchewan, newest first",
    'bd.intro1':"Hi! My name is",
    'bd.intro3':"Welcome to dossiersaskatchewan.ca, your first step into democracy!",
    'bd.mot1':"If we want people to understand politics, it has to be brought down to their level.",
    'bd.mot2':"When I first tried to take an interest in it, on top of not knowing the jargon, bills came as two lines… and fifty PDFs. Most people would simply walk away.",
    'bd.mot3':"So I had an idea: use artificial intelligence first to read through all of it, then to put it in plain words. That's how DossierQuébec was born — and now DossierSaskatchewan.",
    'bd.mot4':"Alongside the AI recap, I've given people a lexicon that explains the basics of political jargon. Plain-language law exists — think of this as its equivalent for politics!",
    'bd.linkedin':"Find me on LinkedIn ↗",
    'h.petitionsrecent':"Petitions open right now",
    'apercu.petitions.sub':"Click the \u201cPetitions\u201d tab for the full list",
    'quicknav.label':"Jump to:",
    'footer.rss':"RSS feed",
    // La page /regles (5 oct. 2026) : les règles de sources du site, lien dans le pied de page.
    'footer.coffee':"Buy me a coffee",
    'footer.regles':"The rules",
    // La page /lobbyisme (6 oct. 2026) : le registre des lobbyistes, lu avec l'accord du registraire.
    'footer.lobby':"Lobbying",
    'avis.reprise':"This site may shut down: traffic is low and I'm focusing on Québec. <b>Want to take it over?</b> It would stay part of the network of provincial sites linked through <a href=\"https://dossiercanada.ca/\" target=\"_blank\" rel=\"noopener\">dossiercanada.ca</a>. Cost: about $30 a month for a Claude subscription, and that's pretty much it. Email <a href=\"mailto:info@dossierquebec.ca\">info@dossierquebec.ca</a>.",
    'fil.lobby':"Lobbying",
    'sujet.lobby':"Saskatchewan's Lobbyist Registry",
    'lobbyhero.l1':"Who lobbies,",
    'lobbyhero.l2':"and about what.",
    'lobbyhero.sub':"Anyone paid to lobby the government must register in a public registry. <b>Here is who is registered, to talk about what, and to whom.</b>",
    'lobby.chercher':"Organization, subject, ministry, minister…",
    'lobby.parsujet':"By subject",
    'lobby.h':"Active registrations",
    'lobby.langue':"Registry text is shown exactly as published.",
    'lobby.lire.h':"How to read this page",
    'lobby.lire.1':"<b>A registration is not a wrongdoing.</b> Lobbying is legal; what the law requires is that it be declared. This registry is precisely the proof that it is done in the open.",
    'lobby.lire.2':"<b>A registration describes an intention.</b> It says what an organization plans to talk about, and to whom. It does not say that a meeting took place, nor what came of it.",
    'lobby.lire.3':"<b>What this page does not show.</b> Lobbyists' names, addresses and the political staff named stay on the official entry, one click away. Shown here: the organization, what is being lobbied, and the public office holders targeted.",
    'lobby.lire.4':"<b>No link is made to a bill</b> unless it can be proven in the official documents.",
    'lobby.voir':"See who is registered →",
    'fil.regles':"The rules",
    'fil.archives':"Archives",
    'sujet.archives':"Legislative Assembly archives",
    'archhero.l1':"The archives,",
    'archhero.l2':"legislature by legislature.",
    'archhero.sub':"Bills and recorded votes of past legislatures, as they stood at the last sitting. <b>Nothing changes afterwards.</b>",
    'sujet.regles':"DossierSaskatchewan's sourcing rules",
    'regleshero.l1':"The rules,",
    'regleshero.l2':"in black and white.",
    'regleshero.sub':"The site only publishes what the Legislative Assembly, the government or a party has itself published, as is, with a link to the original. <b>And it says clearly what is missing.</b>",
    'regles.1.h':"No invented data",
    'regles.1.p':"This is rule number one. If a piece of information is missing, the field stays empty or the site says so. We do not guess and we do not fill in.",
    'regles.2.h':"Primary sources only",
    'regles.2.p':"We quote the institution or the party itself, never someone talking about it: the <b>Legislative Assembly of Saskatchewan</b> (its official minutes, the Votes and Proceedings; its bill PDFs and their explanatory notes; its MLAs page) for bills, votes and MLAs; the <b>Government of Saskatchewan</b> (the Cabinet page on saskatchewan.ca) for ministers; the <b>Saskatchewan Party's official platform</b>, published on its website, for promises; the <b>Saskatchewan Lobbyist Registry</b> (Office of the Registrar of Lobbyists), read with the Office's written agreement, for lobbying registrations.",
    'regles.3.h':"No news media",
    'regles.3.p':"Nothing is taken from the news media. A promise made at a press conference but never published by the party therefore does not appear on the site.",
    'regles.4.h':"We never work around a protection",
    'regles.4.p':"The program that reads the official websites identifies itself for what it is, with the address of this site. If a website answers with a CAPTCHA or an anti-bot challenge, it stops instead of insisting: nothing is written, and the previous day's data stays in place.",
    'regles.5.h':"Promises are quoted word for word",
    'regles.5.p':"Every promise is an exact quote from the party's platform. A script checks that each quote appears exactly as written in the source; a quote that cannot be found there is not published. Every card carries a “See the source” link to the original.",
    'regles.6.h':"No verdict",
    'regles.6.p':"The site never says “promise kept” or “promise broken”. It places the promise next to the bills that carry it out, each with its source. You are the judge.",
    'regles.7.h':"The official text always prevails",
    'regles.7.p':"Plain-language summaries are written by artificial intelligence from each bill's official text, and the full text is always one click away. A summary describes the bill as introduced and is not an official document: the Assembly's text is the one that counts. The site is independent and unofficial.",
    'regles.8.h':"We explain what is missing",
    'regles.8.p':"When a source is absent or incomplete, the page says so and says why. The promises page follows only the governing party, and only the 12 commitments it highlighted: it says so. A bill amended in committee carries a notice, because its summary describes the text as introduced. An absence must never be read as silence from a party.",
    'regles.suite':"These rules apply everywhere on the site. See them at work on the <a href=\"/promesses\">Promises</a> page, and follow what changes in the <a href=\"/sources\">site updates</a>.",
    'quicknav.mission':"Our mission",
    'quicknav.composition':"Composition",
    'quicknav.projets':"Bills",
    'quicknav.quoideneuf':"What's new",
    'quicknav.petitions':"Petitions",
    'footer.etmoi':"and me",
    'footer.flaticon':"Icons: Flaticon",
    'bd.back':"← Back to overview",
    'quicknav.personnes':"Who's involved",
    'quicknav.lobby':"Lobbyist registry",
    'quicknav.lexiqueitem':"Glossary",
    'quicknav.apropos':"Where this data comes from",
    'quicknav.ministres':"Cabinet",
    'quicknav.deputes':"Rest of the Assembly",
    'quicknav.comparateur':"Ministers comparator",
    'snooze.label':"😴 Collapse",
    'mission.h':"Our mission — why this isn't just a copy of the Legislative Assembly's website",
    'mission.intro':"<b>This is an independent citizen-run site built with real public data from the Legislative Assembly of Saskatchewan and the Government of Saskatchewan.</b>",
    'mission.p':"The Legislative Assembly's official site is the most reliable source that exists, and this site never tries to replace it — only to make it easier to follow for someone who doesn't have time to dig through parliamentary procedure menus.",
    'mission.assnat.tag':"What legassembly.sk.ca does",
    'mission.assnat.1':"Organizes everything by official document",
    'mission.assnat.2':"The complete, legally authoritative source for everything",
    'mission.assnat.3':"Neutral — never compares or summarizes",
    'mission.site.tag':"What this site tries to do",
    'mission.site.1':"Organizes everything by person: one profile, all their files",
    'mission.site.2':"Translates the jargon into plain language (see the Glossary)",
    'mission.site.3':"Lets you follow what affects you, with no judgment or verdict",
    'intro.compact.text':"Independent citizen-run site · Our mission",
    'intro.show':"😴 Show",
    'intro.hide':"😴 Collapse",
    // Roadmap statuses
    // Roadmap items
  }
};
// La langue du site. Elle ne vit plus seulement en mémoire (Martin, 24 sept. 2026 : « EN et
// français, on ne voit pas de différence dans l'URL ») ; elle est à deux endroits :
//   - dans l'ADRESSE : « ?lang=fr » en français, rien en anglais (la langue par défaut). Une
//     adresse copiée ou partagée ouvre la page dans la même langue ;
//   - dans le NAVIGATEUR : dsk:langue, la même clé que Mes dossiers, Abonnement et le volet de
//     Montréal (commun/langue.js) — un seul choix pour tout le site. Depuis que chaque onglet est
//     une vraie page (21 sept.), sans elle chaque clic ramenait au français.
// L'adresse l'emporte sur le choix gardé, et le remplace — sauf en revenant par Précédent ou
// Suivant : une ANCIENNE adresse « ?lang=en » ne doit pas défaire le français choisi depuis, pour
// tout le site (relecture du 24 sept. 2026). Le <head> de gabarit.html refait la même lecture pour
// cacher la page le temps de la traduire : les deux doivent décider exactement pareil.
const CLE_LANGUE = 'dsk:langue';
const langueValide = (l) => l === 'en' || l === 'fr';
function langueGardee(){ try{ return localStorage.getItem(CLE_LANGUE); }catch(e){ return null; } }
function arriveeParHistorique(){
  try{ const n = performance.getEntriesByType('navigation')[0]; return !!n && n.type === 'back_forward'; }catch(e){ return false; }
}
function langueDeDepart(){
  let demandee = null;
  try{ demandee = new URLSearchParams(location.search).get('lang'); }catch(e){}
  const gardee = langueGardee();
  if(arriveeParHistorique() && langueValide(gardee)) return gardee;
  if(langueValide(demandee)){
    try{ localStorage.setItem(CLE_LANGUE, demandee); }catch(e){}
    return demandee;
  }
  // Site anglophone : l'anglais est la langue par défaut, le français se demande.
  return gardee === 'fr' ? 'fr' : 'en';
}
let currentLang = langueDeDepart();

// Écrit la langue dans l'adresse, sans recharger ni ajouter d'entrée à l'historique.
function langueDansAdresse(){
  try{
    const url = new URL(location.href);
    if(currentLang === 'fr') url.searchParams.set('lang', 'fr'); else url.searchParams.delete('lang');
    const cible = url.pathname + url.search + url.hash;
    if(cible !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', cible);
  }catch(e){}
}
// Ce qu'un lien vers une page du site doit porter pour garder la langue : rien en anglais.
// premier : le lien n'a pas encore de « ? ».
function paramLangue(premier){ return currentLang === 'fr' ? (premier ? '?lang=fr' : '&lang=fr') : ''; }
langueDansAdresse();

// Tout lien vers une page du site emporte la langue — clic, clic du milieu, « copier l'adresse du
// lien » — même quand le navigateur ne garde rien (données de site bloquées). Réécrit au moment du
// geste plutôt qu'au dessin : les listes dessinées plus tard sont couvertes aussi. On ne touche un
// lien que s'il le faut, pour ne pas réencoder ses autres paramètres.
function lienDansLaLangue(e){
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if(!a) return;
  let url;
  try{ url = new URL(a.href); }catch(_){ return; }
  if(url.origin !== location.origin) return;
  if(currentLang === 'fr'){
    if(url.searchParams.get('lang') === 'fr') return;
    url.searchParams.set('lang', 'fr');
  }else{
    if(!url.searchParams.has('lang')) return;
    url.searchParams.delete('lang');
  }
  a.href = url.href;
}
['click', 'auxclick', 'contextmenu'].forEach((type) => document.addEventListener(type, lienDansLaLangue, true));

// Un seul choix pour tout le site, même déjà ouvert : cette page suit le choix gardé quand il
// change dans un autre onglet (storage), ou pendant qu'elle dormait dans le cache aller-retour
// (pageshow). Avant la fin du démarrage, init() dessinera de toute façon dans la bonne langue.
let demarrageFini = false;
function suivreLaLangueGardee(){
  const gardee = langueGardee();
  if(!langueValide(gardee) || gardee === currentLang) return;
  currentLang = gardee;
  langueDansAdresse();
  if(!demarrageFini) return;
  applyLanguage();
  if(typeof renderTicker === 'function') renderTicker();
}
window.addEventListener('storage', (e) => { if(e.key === CLE_LANGUE) suivreLaLangueGardee(); });
window.addEventListener('pageshow', (e) => { if(e.persisted) suivreLaLangueGardee(); });

function t(key){ return (translations[currentLang] && translations[currentLang][key]) || key; }

// Mémorise le HTML français d'origine de chaque élément traduit, une seule fois.
// Sans ça, un aller-retour FR→EN→FR laissait en anglais tout élément qui n'a
// pas d'entrée française explicite (le français venait du HTML inline, écrasé
// par l'anglais et jamais restauré). On restaure maintenant cet original.
const i18nOriginals = new WeakMap();
// Les textes fixes de la page (data-i18n) et ce qui les accompagne. À part du reste
// d'applyLanguage pour pouvoir passer dès le démarrage, avant les données : en anglais, le <head>
// garde la page cachée le temps de la traduire, et ce qui se montre doit déjà être traduit.
function traduireTextesFixes(){
  document.querySelectorAll('[data-i18n]').forEach(el=>{
    const key = el.getAttribute('data-i18n');
    if(!i18nOriginals.has(el)) i18nOriginals.set(el, el.innerHTML);
    const entry = translations[currentLang] && translations[currentLang][key];
    el.innerHTML = (entry !== undefined) ? entry : i18nOriginals.get(el);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el=>{
    const key = el.getAttribute('data-i18n-placeholder');
    const entry = translations[currentLang] && translations[currentLang][key];
    if(entry !== undefined){ el.placeholder = entry; }
  });
  { const _e = document.getElementById('langToggle'); if(_e) poserBasculeLangue(_e); }
  document.body.classList.toggle('lang-en', currentLang === 'en');
  document.documentElement.lang = currentLang === 'en' ? 'en' : 'fr';
  { const _e = document.getElementById('footerLeft'); if(_e) _e.textContent = t('footer.left'); }
  { const _e = document.getElementById('footerRight'); if(_e) _e.textContent = t('footer.right'); }
  if(typeof syncTitle === 'function') syncTitle(viewFromPath());
  if(typeof applyAssemblyState === 'function') applyAssemblyState();
  // Les noms d'onglets changent de longueur avec la langue : l'en-tête se remesure.
  if(typeof majEnteteDeuxRangees === 'function') majEnteteDeuxRangees();
}
function applyLanguage(){
  traduireTextesFixes();
  renderArchives();
  // Re-render dynamic lists so their JS-generated buttons pick up the new language
  renderHemicycle();
  renderLegendePresence();
  renderPartyFilters();
  renderMinistres(document.getElementById('searchMinistres')?.value);
  renderStatusFilters();
  renderStepFilters();
  updateSortToggleLabel();  updateMinistresSortLabel();
  renderAccountBox();
  renderAdminFlagCounts();
  renderComparateurSelects();
  renderComparateurTable();
  renderBills();
  renderDeputes(document.getElementById('searchMinistres')?.value);
  renderVotes();
  renderApercuBills();
  renderApercuPetitions();
  renderNews();
  renderMotions();
  renderChallenged();
  renderPromises();
  renderJournal();
  renderLobbying();
  document.querySelectorAll('.snooze-pill').forEach(pill=>{
    // La pastille de l'intro compacte (#introCompact) n'a pas de <span> imbriqué
    // comme les autres — sans ce repli, ça plantait ici et bloquait tout le
    // reste du chargement de la page (y compris l'authentification).
    const isCollapsed = pill.classList.contains('snoozed');
    const labelSpan = pill.querySelector('span') || pill;
    labelSpan.textContent = isCollapsed ? (currentLang==='en' ? '😴 Show' : '😴 Afficher') : (currentLang==='en' ? '😴 Collapse' : '😴 Réduire');
  });
  // Le <title> suit la langue ET l'onglet courant (déduit de l'URL).
  if(typeof syncTitle === 'function') syncTitle(viewFromPath());
  if(typeof applyAssemblyState === 'function') applyAssemblyState();
  // L'infobulle de la bascule de thème suit la langue elle aussi.
  if(typeof appliquerTheme === 'function') appliquerTheme();
}

/* Corrige les textes statiques qui deviennent FAUX pendant une dissolution —
   les député·e·s ne sont plus en poste. Piloté par ASSEMBLY.dissolved : quand
   la nouvelle législature commencera, ces textes reprennent leur version i18n
   d'origine sans autre intervention. Appelé à la fin d'applyLanguage (donc
   APRÈS le remplacement des data-i18n, sinon il serait écrasé). */
function applyAssemblyState(){
  if(typeof ASSEMBLY === 'undefined' || !ASSEMBLY.dissolved) return;
  const isEn = currentLang === 'en';
  // ENTRE LE SCRUTIN ET LA NOUVELLE LÉGISLATURE : le site ne doit pas annoncer au
  // futur une élection qui a eu lieu. La phase vient de la date locale du
  // visiteur (ASSEMBLY.phase) — rien à faire le matin du 6. Le résultat, lui,
  // n'apparaît que si quelqu'un l'a écrit dans ASSEMBLY.resultat.
  if(ASSEMBLY.phase === 'entre-deux'){
    const cal = document.querySelector('[data-i18n="cal.status"]');
    if(cal) cal.textContent = isEn
      ? '● Assembly dissolved on August 27, 2026 · election held October 5 · new legislature November 17'
      : '● Assemblée dissoute le 27 août 2026 · élection tenue le 5 octobre · nouvelle législature le 17 novembre';
    const h = document.querySelector('[data-i18n="diss.h"]');
    if(h) h.textContent = isEn
      ? '⚠️ The Assembly is dissolved — the election was held on October 5'
      : '⚠️ L\'Assemblée est dissoute — l\'élection a eu lieu le 5 octobre';
    const p1 = document.querySelector('[data-i18n="diss.p1"]');
    if(p1) p1.innerHTML = isEn
      ? 'On <b>August 27, 2026</b>, the National Assembly was dissolved and the 43rd legislature ended. The general election was held on <b>October 5</b>. The new Assembly is convened on <b>November 17, 2026</b>; until then, the government stays in place to handle current business.'
      : 'Le <b>27 août 2026</b>, l\'Assemblée nationale a été dissoute et la 43<sup>e</sup> législature a pris fin. L\'élection générale a eu lieu le <b>5 octobre</b>. La nouvelle Assemblée est convoquée le <b>17 novembre 2026</b> ; d\'ici là, le gouvernement reste en place pour expédier les affaires courantes.';
    const res = document.getElementById('dissResultat');
    const txt = isEn ? (ASSEMBLY.resultatEn || ASSEMBLY.resultat) : ASSEMBLY.resultat;
    if(res){ res.hidden = !txt; res.textContent = txt || ''; }
    if(typeof renderTicker === 'function') renderTicker(); // il lit cal.status
  }
  // Le titre et le sous-titre des pétitions annonçaient des pétitions
  // « actuellement ouvertes pour signature », ce qui contredisait l'avis affiché
  // juste en dessous (aucune ne peut être signée pendant la dissolution).
  const pTitre = document.querySelector('[data-i18n="h.petitions"]');
  if(pTitre) pTitre.textContent = isEn ? 'Petitions at the National Assembly' : 'Pétitions à l\'Assemblée nationale';
  const pSub = document.querySelector('[data-i18n="pet.sub"]');
  if(pSub) pSub.textContent = isEn
    ? 'No petition can be signed while the Assembly is dissolved'
    : 'Aucune pétition ne peut être signée pendant la dissolution de l\'Assemblée';
  const h = document.querySelector('#deputesTitle h2');
  if(h) h.textContent = isEn ? 'The outgoing Assembly' : 'L\'Assemblée sortante';
  const note = document.querySelector('#deputesTitle .head-note');
  if(note) note.textContent = isEn ? 'All parties — 125 seats before dissolution' : 'Tous les partis — 125 sièges avant la dissolution';
  const box = document.getElementById('deputesInfoBox');
  if(box) box.textContent = isEn
    ? 'The Assembly was dissolved on August 27, 2026: these 125 people are no longer members — they are the outgoing members of the 43rd legislature (now candidates, or stepping down). Their voting record below is the record of that legislature.'
    : 'L\'Assemblée a été dissoute le 27 août 2026 : ces 125 personnes ne sont plus députées — ce sont les sortant·e·s de la 43e législature (maintenant candidat·e·s, ou qui se retirent). Leur bilan de votes ci-dessous reste celui de cette législature.';
}

/* La bascule de langue montre le drapeau de l'AUTRE langue, comme DossierNBrunswick (28 déc. 2026) :
   EN = drapeau de la Saskatchewan, FR = drapeau fransaskois. Dessins simplifiés, à cette taille. */
function poserBasculeLangue(b){
  const sk = '<svg class="lg-drapeau" viewBox="0 0 28 14" width="28" height="14" aria-hidden="true"><rect width="28" height="14" fill="#ffcd00"/><rect width="28" height="7" fill="#046a38"/><path d="M2 1h5v3.2q0 1.6-2.5 2.3Q2 5.800 2 4.200z" fill="#fff"/><path d="M2.500 1.500h4v1.400h-4z" fill="#ffcd00"/><path d="M2.500 3h4v1.200q0 1.200-2 1.800-2-.6-2-1.800z" fill="#046a38"/><path d="M21 6v6" stroke="#046a38" stroke-width="1"/><path d="M21 1.500l1.200 2 2.200-.5-1 2 1 2-2.200-.4L21 8.500l-1.200-1.900-2.200.4 1-2-1-2 2.200.5z" fill="#d52b1e"/></svg>';
  const fransask = '<svg class="lg-drapeau" viewBox="0 0 28 14" width="28" height="14" aria-hidden="true"><rect width="28" height="14" fill="#ffcd00"/><path d="M7 0h2.400v14H7zM0 3.600h28V6H0z" fill="#046a38"/><path d="M19 6.800q1.500 1.400.5 3.200 1.700-1.500 2.500.2-.3 1.300-1.800 1l-.3 1.800h-1.800l-.3-1.800q-1.500.3-1.800-1 .8-1.700 2.500-.2-1-1.800.5-3.200z" fill="#c8102e"/></svg>';
  const fr = currentLang !== 'en';
  b.classList.add('lang-drapeaux');
  b.innerHTML = fr ? '<span class="lg" lang="en">' + sk + '<b>EN</b></span>' : '<span class="lg" lang="fr">' + fransask + '<b>FR</b></span>';
  const t = fr ? 'English version' : 'Version française';
  b.setAttribute('aria-label', t); b.setAttribute('title', t);
  // Dans l'encadré sous l'affiche, un lien vers le drapeau que l'affiche reprend.
  const boite = document.querySelector('.calendar-box.nb-etat');
  if(boite){
    boite.querySelector('.nb-drapeau-lien')?.remove();
    boite.insertAdjacentHTML('beforeend', fr
      ? '<a class="nb-drapeau-lien" href="https://fr.wikipedia.org/wiki/Fransaskois#Le_drapeau_fransaskois" target="_blank" rel="noopener">Le drapeau fransaskois ↗</a>'
      : '<a class="nb-drapeau-lien" href="https://en.wikipedia.org/wiki/Flag_of_Saskatchewan" target="_blank" rel="noopener">The flag of Saskatchewan ↗</a>');
  }
  document.querySelectorAll('.lienRtv').forEach((a) => { a.href = 'https://dossierquebec.ca/represente-ta-ville?province=sk' + (fr ? '' : '&lang=en'); });
}

document.getElementById('langToggle')?.addEventListener('click', ()=>{
  currentLang = currentLang === 'fr' ? 'en' : 'fr';
  try{ localStorage.setItem(CLE_LANGUE, currentLang); }catch(e){}
  langueDansAdresse();
  applyLanguage();
  if(typeof renderTicker === 'function') renderTicker(); // le ticker suit la langue
});

/* ---------------- DATA ---------------- */

// Couleurs des partis, et leur source :
//   SKP  Saskatchewan Party          #005941  charte Dossier (provinces.md, 19 sept. 2026)
//   NDP  Nouveau Parti démocratique  #F58220  l'orange du NPD déjà utilisé par DossierCanada
//   IND  indépendant·e               #8B8578  le gris de DQ
// Wikipédia ne donne que « Green » et « Orange », sans code. Le vert du Saskatchewan Party est
// proche de l'accent du site (#046A38) : il ne sert qu'aux pastilles de parti, jamais ailleurs.
const partyColors = { SKP:'#005941', NDP:'#F58220', IND:'#8B8578' };
// Badges de parti à fond PLEIN — couleur de texte lisible par parti
// (blanc sur le vert foncé et le gris, noir sur l'orange).
const partyTextColors = { SKP:'#fff', NDP:'#131313', IND:'#fff' };
function partyText(p){ return partyTextColors[p] || '#fff'; }

// Les groupes de l'Assemblée. Le nombre de sièges n'est PAS écrit ici : il se compte dans
// deputesRaw, la liste des 61 député·e·s lue chaque jour sur le site de l'Assemblée (DQ
// l'écrivait à la main, « approximatif », et il vieillissait à chaque démission).
// « Saskatchewan Party » n'a pas de nom français officiel : on le garde tel quel.
const seats = [
  {party:'SKP', label:'Saskatchewan Party (gouvernement)', labelEn:'Saskatchewan Party (government)'},
  {party:'NDP', label:'Nouveau Parti démocratique (opposition officielle)', labelEn:'New Democratic Party (official opposition)'},
  {party:'IND', label:'Indépendant·e·s', labelEn:'Independents'},
].map((s) => Object.defineProperty(s, 'n', {
  get(){ return deputesRaw.filter((d) => d[3] === s.party).length; },
  enumerable: true,
}));






// Stepper simplifié à 3 étapes pour l'affichage. Les données gardent la pleine
// granularité officielle (b.step de 1 à 5, lue chaque jour dans les procès-verbaux :
// 1 première lecture, 2 deuxième lecture, 3 renvoi en comité, 4 rapport du comité,
// 5 troisième lecture ou sanction) ; displayStep() replie 2 à 4 dans « Débat et comité ».
// Le détail réel reste dans la note de chaque carte (« Reported by committee on … »).
const steps = ['Dépôt','Débat et comité','Adoption / Sanction'];
const stepsEn = ['First reading','Debate and committee','Third reading / Assent'];
function displayStep(step){
  if(step === null || step === undefined) return step;
  return step <= 1 ? 1 : (step >= 5 ? 3 : 2);
}

// Votes réels du registre des votes de l'Assemblée nationale (43e législature,
// sessions 1 à 3) — voir scrapers/votes.js pour le scraper et
// scrapers/build-votes-data.js pour l'injection. Chaque entrée du détail
// nominatif (nominal.pour/contre/abstentions) est une paire [ID assnat, parti
// au moment du vote] ; le nom complet est retrouvé via `deputes` (voir
// DEPUTES_DATA_START plus haut) en joignant sur cet ID.



// (le calcul de `deputes` a rejoint chargerDonnees, en haut : il ne peut plus tourner au
//  chargement du script, puisque deputesRaw arrive par le réseau.)

/* ---------------- STORAGE (favoris) ---------------- */
// `window.storage` était une API propre à l'environnement Claude.ai, pas une vraie
// fonction de navigateur — elle n'existe plus une fois le site hébergé ailleurs.
// Remplacée ici par un vrai stockage local (localStorage), avec la même interface
// (.get(key) -> {value} | null, .set(key, value)) pour ne pas toucher aux appels
// existants plus bas. Préfixe pour éviter les collisions avec d'autres clés.
window.storage = {
  async get(key){
    const value = localStorage.getItem('dossierquebec:' + key);
    return value === null ? null : { value };
  },
  async set(key, value){
    localStorage.setItem('dossierquebec:' + key, value);
  }
};

let followed = {};
async function loadFollowed(){
  try{
    const res = await window.storage.get('followed-ministers');
    followed = res ? JSON.parse(res.value) : {};
  }catch(e){ followed = {}; }
}
async function toggleFollow(name){
  followed[name] = !followed[name];
  if(currentUser){
    await upsertFollow('minister', name, followed[name]);
  } else {
    try{ await window.storage.set('followed-ministers', JSON.stringify(followed)); }catch(e){}
  }
  // En vue combinée (voir toggleMinistresSort), un ministre peut être affiché
  // dans la même grille qu'un·e député·e — les deux fonctions de rendu doivent
  // donc rafraîchir ensemble, peu importe qui a déclenché le suivi.
  const kw = document.getElementById('searchMinistres')?.value;
  renderMinistres(kw);
  renderDeputes(kw);
}

let followedDeputes = {};
async function loadFollowedDeputes(){
  try{
    const res = await window.storage.get('followed-deputes');
    followedDeputes = res ? JSON.parse(res.value) : {};
  }catch(e){ followedDeputes = {}; }
}
async function toggleFollowDepute(id){
  followedDeputes[id] = !followedDeputes[id];
  if(currentUser){
    await upsertFollow('depute', id, followedDeputes[id]);
  } else {
    try{ await window.storage.set('followed-deputes', JSON.stringify(followedDeputes)); }catch(e){}
  }
  const kw = document.getElementById('searchMinistres')?.value;
  renderMinistres(kw);
  renderDeputes(kw);
}

// Suivi des projets de loi. Saskatchewan : table à part, sk_bills_suivis (scripts/
// supabase-saskatchewan.sql), une ligne par projet suivi, 10 au plus (trigger Postgres),
// visible dans Mon dossier. Connexion requise : un suivi anonyme se perdrait. (DQ range les
// siens dans dossiers_suivis, dont le plafond compte AUSSI ce qu'on suit au Québec.)
let followedBills = {};
async function loadFollowedBills(){
  followedBills = {};
  if(!currentUser) return;
  const { data, error } = await supabaseClient.from('sk_bills_suivis')
    .select('bill_id').eq('user_id', currentUser.id);
  if(error){ console.error('loadFollowedBills:', error); return; }
  for(const row of (data || [])) followedBills[row.bill_id] = true;
}
async function toggleFollowBill(billId, btnId){
  if(!currentUser){ goToAccount(); return; }
  const isEn = currentLang === 'en';
  const btn = document.getElementById(btnId);
  const b = bills.find(x => x.id === billId);
  if(!b) return;
  if(btn) btn.disabled = true;
  const { error } = followedBills[billId]
    ? await supabaseClient.from('sk_bills_suivis').delete().eq('user_id', currentUser.id).eq('bill_id', billId)
    : await supabaseClient.from('sk_bills_suivis').upsert(
        { user_id: currentUser.id, bill_id: billId, numero: 'Bill ' + b.num, objet: String(b.titleEn || b.title || '').slice(0, 600) },
        { onConflict: 'user_id,bill_id', ignoreDuplicates: true });
  if(error){
    console.error('toggleFollowBill:', error);
    if(btn) btn.disabled = false;
    // Le plafond vient du trigger : « limite de 10 projets suivis atteinte ».
    const plafond = Number(/limite de (\d+) (?:projets )?suivis/.exec(error.message || '')?.[1]) || 0;
    if(plafond){
      alert(isEn ? `Limit reached: you can follow up to ${plafond} bills. Remove one in My file first.` : `Limite atteinte : on peut suivre jusqu’à ${plafond} projets de loi. Retirez-en un dans Mon dossier d’abord.`);
    } else if(/consultation/i.test(error.message || '')){
      alert(isEn ? 'This is a reading-station account: it cannot change what it follows.' : 'Ce compte est un poste de consultation : il ne peut pas modifier ses suivis.');
    } else {
      alert(isEn ? "Couldn't save. Try again." : 'Impossible d’enregistrer. Réessayez.');
    }
    return;
  }
  followedBills[billId] = !followedBills[billId];
  // Sur place, sans redessiner la liste : la carte ouverte doit le rester, avec le nouvel état.
  for(const bouton of document.querySelectorAll(`button[id^="suivre-"][id$="-${billId}"]`)){
    bouton.textContent = libelleSuivreLoi(followedBills[billId], isEn);
    bouton.classList.toggle('on', !!followedBills[billId]);
    bouton.disabled = false;
  }
}
const libelleSuivreLoi = (suivi, isEn) => suivi
  ? (isEn ? '★ Following — stop' : '★ Suivi — retirer')
  : (isEn ? '☆ Follow this bill' : '☆ Suivre ce projet de loi');
// Un projet de loi « vivant » : pas de dissolution en cours, et ni mort au Feuilleton (sa session
// est finie), ni rejeté, ni retiré. En Saskatchewan, un projet meurt à la fin de SA SESSION :
// scrapers/bills.js le marque « mort » dès que la session suivante a un procès-verbal. (DQ
// comparait la date d'activité à celle de la nouvelle législature, qui n'existe pas ici.)
const loiVivante = (b) => !ASSEMBLY.dissolved && !['mort', 'rejete', 'retire'].includes(b.status);

// Un projet se « challenge » tant qu'il n'est pas devenu loi.
//
// ⚠️ Cette règle passait par loiVivante(), qui est faux pour TOUS les projets pendant la
// dissolution : le bouton « Demander une explication » avait donc disparu de chaque carte du
// site, et plus personne ne pouvait challenger quoi que ce soit — alors que c'est le geste
// central de DossierQuébec, et qu'une campagne électorale est précisément le moment où les
// gens veulent des explications. On laisse donc challenger les projets morts au feuilleton :
// la demande est enregistrée, comptée, et elle dira à la rentrée ce que les gens voulaient
// voir expliqué. Seul un projet SANCTIONNÉ (devenu loi) ne se challenge pas.
const peutEtreChallenge = (b) => archiveLeg !== null ? false : ASSEMBLY.dissolved
  ? b.status !== 'sanctionne'
  : (b.status === 'encours' && loiVivante(b));

/* ---------------- COMPTES (Supabase) ---------------- */
// Auth par lien magique (courriel) — voir scripts/supabase-schema.sql pour la
// table `follows` et ses règles de sécurité (chaque compte ne voit que ses
// propres suivis). Tant que personne n'est connecté, le suivi reste dans
// localStorage comme avant (comportement inchangé pour les visiteurs anonymes).
// ⚠ À RÉGLER AVANT LA MISE EN LIGNE : c'est encore le projet Supabase de DQ, avec SES tables
// (follows, bill_flags…). Un compte ou un suivi créé ici irait chez DQ, mêlé au Québec. Même
// solution que l'Ontario : même projet, mais des tables à part, préfixées sk_.
const supabaseClient = supabase.createClient(
  'https://wfgcqftgtmptfutrbujz.supabase.co',
  'sb_publishable_CutVYEz29QYUV3tCDsAhSQ_RvZUQ3G6'
);
let currentUser = null;

async function upsertFollow(personType, personKey, isFollowed){
  if(!currentUser) return;
  // Supabase ne "throw" pas pour une erreur de requête (RLS refusée, etc.) —
  // elle revient dans `error` sur la réponse normale. Le try/catch seul ne
  // suffit donc pas : il faut vérifier `error` explicitement, sinon un échec
  // silencieux laisse croire que le suivi a été enregistré alors que non.
  try{
    let error;
    if(isFollowed){
      ({ error } = await supabaseClient.from('sk_follows').upsert(
        { user_id: currentUser.id, person_type: personType, person_key: personKey },
        { onConflict: 'user_id,person_type,person_key' }
      ));
    } else {
      ({ error } = await supabaseClient.from('sk_follows').delete()
        .eq('user_id', currentUser.id).eq('person_type', personType).eq('person_key', personKey));
    }
    if(error) console.error('Supabase follow sync error:', error);
  }catch(e){ console.error('Supabase follow sync failed:', e); }
}

async function loadFollowsFromSupabase(){
  if(!currentUser) return;
  const { data, error } = await supabaseClient.from('sk_follows')
    .select('person_type, person_key').eq('user_id', currentUser.id);
  if(error){ console.error(error); return; }
  followed = {};
  followedDeputes = {};
  for(const row of (data || [])){
    if(row.person_type === 'minister') followed[row.person_key] = true;
    else if(row.person_type === 'depute') followedDeputes[row.person_key] = true;
  }
}

// Projets de loi pour lesquels CE compte a demandé une explication (bill_flags).
// La RLS n'autorise chaque personne à voir que ses propres lignes — donc ceci ne
// révèle rien sur les autres. Alimente l'état « déjà demandé » du bouton par carte.
let myFlaggedBills = {};
async function loadMyFlagsFromSupabase(){
  myFlaggedBills = {};
  if(!currentUser) return;
  const { data, error } = await supabaseClient.from('sk_bill_flags')
    .select('bill_id').eq('user_id', currentUser.id);
  if(error){ console.error('loadMyFlagsFromSupabase failed:', error); return; }
  for(const row of (data || [])) myFlaggedBills[row.bill_id] = true;
}

// Demande une explication sur un projet de loi (bouton par carte, 3 états).
// Réutilise la table bill_flags : RLS + limite mensuelle inchangées, l'insert
// reste réservé au rôle authenticated avec auth.uid() = user_id. Un doublon
// (23505 = déjà demandé) est traité comme un succès.
async function requestExplanation(billId, btnId){
  if(!currentUser){ goToAccount(); return; }
  const isEn = currentLang === 'en';
  const btn = document.getElementById(btnId);
  if(btn) btn.disabled = true;

  // 1) Vérifie que la session est ENCORE valide côté serveur (le jeton peut
  //    avoir expiré même si currentUser est encore en mémoire). C'est la cause
  //    la plus fréquente du faux message « limite mensuelle ».
  const { data: fresh, error: authErr } = await supabaseClient.auth.getUser();
  if(authErr || !fresh || !fresh.user){
    if(btn) btn.disabled = false;
    alert(isEn ? 'Your session has expired — please sign in again.' : 'Votre session a expiré — reconnectez-vous.');
    goToAccount();
    return;
  }
  const uid = fresh.user.id;

  const { error } = await supabaseClient.from('sk_bill_flags').insert({ user_id: uid, bill_id: billId });
  if(error && error.code !== '23505'){
    console.error('requestExplanation insert error:', error);
    if(btn) btn.disabled = false;
    // 2) Distingue la VRAIE limite (≥10 en 30 jours) des autres erreurs :
    //    on compte les demandes récentes de la personne (RLS : ne voit que
    //    les siennes) au lieu de supposer que c'est toujours la limite.
    let atLimit = false;
    try{
      const since = new Date(Date.now() - 30*864e5).toISOString();
      const { count } = await supabaseClient.from('sk_bill_flags')
        .select('*', { count: 'exact', head: true }).gte('created_at', since);
      atLimit = (typeof count === 'number' && count >= 10);
    }catch(e){}
    alert(atLimit
      ? (isEn ? "You've reached your monthly limit (10 requests)." : "Vous avez atteint votre limite mensuelle (10 demandes).")
      : (isEn ? ("Couldn't record your request. (" + (error.message || error.code || 'unknown') + ")")
              : ("Impossible d'enregistrer la demande. (" + (error.message || error.code || 'inconnu') + ")")));
    return;
  }
  myFlaggedBills[billId] = true; // succès OU doublon = « challengé »
  if(btn){
    // Bouton réactivé (pas disabled) pour permettre de RETIRER le challenge
    // ensuite. Le libellé indique l'état « challengé + retirer ».
    btn.textContent = isEn ? '✓ Challenged — remove' : '✓ Challengé — retirer';
    btn.title = isEn ? 'Click to remove your challenge' : 'Cliquer pour retirer votre challenge';
    btn.classList.add('on');
    btn.disabled = false;
  }
  challengedCache = null; renderChallenged(); renderApercuBills(); // le compteur a bougé
}

// Bascule : challenge si pas encore fait, retire si déjà fait.
async function toggleChallenge(billId, btnId){
  if(!currentUser){ goToAccount(); return; }
  return myFlaggedBills[billId] ? removeExplanation(billId, btnId) : requestExplanation(billId, btnId);
}

// Retire la demande/challenge de la personne sur ce projet de loi.
async function removeExplanation(billId, btnId){
  const isEn = currentLang === 'en';
  const btn = document.getElementById(btnId);
  if(btn) btn.disabled = true;
  const { error } = await supabaseClient.from('sk_bill_flags')
    .delete().eq('user_id', currentUser.id).eq('bill_id', billId);
  if(error){
    console.error('removeExplanation delete error:', error);
    if(btn) btn.disabled = false;
    alert(isEn ? ("Couldn't remove your challenge. (" + (error.message || error.code || 'unknown') + ")")
               : ("Impossible de retirer votre challenge. (" + (error.message || error.code || 'inconnu') + ")"));
    return;
  }
  myFlaggedBills[billId] = false;
  if(btn){
    btn.textContent = (btn.classList.contains('ch-demand') ? '✋ ' : '') + (isEn ? 'Ask for an explanation' : 'Demander une explication');
    btn.removeAttribute('title');
    btn.classList.remove('on');
    btn.disabled = false;
  }
  challengedCache = null; renderChallenged(); renderApercuBills();
}

async function signInWithMagicLink(email){
  const { error } = await supabaseClient.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + window.location.pathname }
  });
  return error;
}

async function signOutUser(){
  await supabaseClient.auth.signOut();
}

async function handleMagicLinkClick(){
  const input = document.getElementById('accountEmailInput');
  const note = document.getElementById('accountStatusNote');
  const btn = document.getElementById('magicLinkBtn');
  const isEn = currentLang === 'en';
  const email = input ? input.value.trim() : '';
  if(!email || !note || !btn) return;
  // Désactivé tout de suite pour éviter les clics multiples (donc plusieurs
  // courriels envoyés) pendant que la requête est en cours.
  btn.disabled = true;
  note.textContent = isEn ? 'Sending…' : 'Envoi en cours…';
  const error = await signInWithMagicLink(email);
  if(error){
    btn.disabled = false;
    if(error.code === 'over_email_send_rate_limit'){
      note.textContent = isEn
        ? 'A link was already sent recently — check your inbox, or wait a bit before trying again.'
        : 'Un lien a déjà été envoyé récemment — vérifiez votre boîte courriel, ou attendez un peu avant de réessayer.';
    } else {
      note.textContent = isEn ? 'Something went wrong. Try again.' : 'Une erreur est survenue. Réessayez.';
    }
  } else {
    btn.textContent = isEn ? '✓ Link sent' : '✓ Lien envoyé';
    note.textContent = isEn ? `Check your inbox (${email}) for the sign-in link.` : `Vérifiez votre boîte courriel (${email}) pour le lien de connexion.`;
  }
}

// La boîte « Votre compte » de l'encadré du compte gratuit, sur l'accueil (gabarit.html,
// #promoCompte). Même connexion par lien que Lexique (signInWithMagicLink), ses propres ids :
// les deux boîtes ne sont jamais sur la même page, mais le gabarit les porte toutes les deux.
// L'état de l'envoi du lien vit hors de la boîte : un changement de langue la redessine, et
// l'envoi en cours (ou fait) ne doit pas redevenir un bouton qu'on peut recliquer.
let promoEnvoi = null; // null | { etat: 'encours' | 'envoye', email }
function renderPromoCompte(){
  const box = document.getElementById('promoCompte');
  if(!box) return;
  const isEn = currentLang === 'en';
  if(currentUser){
    const nom = (currentUser.email || '').split('@')[0] || currentUser.email;
    const echappe = String(nom).replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    box.innerHTML = `<p class="promo-compte-note" style="margin:0">${isEn ? 'Signed in as' : 'Connecté comme'} <b>${echappe}</b>. ${isEn ? 'Your followed bills are in <a class="promo-lien" href="/mon-dossier">My file</a>.' : 'Vos projets de loi suivis sont dans <a class="promo-lien" href="/mon-dossier">Mon dossier</a>.'}</p>`;
    return;
  }
  const saisie = promoEnvoi?.email || document.getElementById('promoEmail')?.value || '';
  const occupe = !!promoEnvoi;
  const libelle = promoEnvoi?.etat === 'envoye' ? (isEn ? '✓ Link sent' : '✓ Lien envoyé')
    : promoEnvoi?.etat === 'encours' ? (isEn ? 'Sending…' : 'Envoi…')
    : (isEn ? 'Get the link' : 'Recevoir le lien');
  const note = promoEnvoi?.etat === 'envoye'
    ? (isEn ? 'Check your inbox for the sign-in link.' : 'Vérifiez vos courriels : le lien de connexion vous attend.')
    : box.closest('.nb-boite') ? ''   // la boîte de l'accueil le dit déjà
    : (isEn ? 'No password: a sign-in link arrives by email. A free account follows up to 10 bills.' : 'Pas de mot de passe : un lien de connexion arrive par courriel. Le compte gratuit suit jusqu’à 10 projets de loi.');
  box.innerHTML = `<div class="promo-compte-ligne">
      <input type="email" id="promoEmail" placeholder="${isEn ? 'Your email' : 'Votre courriel'}" aria-label="${isEn ? 'Your email' : 'Votre courriel'}"${occupe ? ' readonly' : ''}>
      <button class="account-btn" id="promoLienBtn" onclick="handlePromoLink()"${occupe ? ' disabled' : ''}>${libelle}</button>
    </div>
    <p class="promo-compte-note" id="promoNote">${note}</p>`;
  const champ = document.getElementById('promoEmail');
  if(champ && saisie) champ.value = saisie;
  champ?.addEventListener('keydown', (e)=>{ if(e.key === 'Enter'){ e.preventDefault(); handlePromoLink(); } });
}

async function handlePromoLink(){
  const isEn = currentLang === 'en';
  const input = document.getElementById('promoEmail');
  const email = input ? input.value.trim() : '';
  // Un envoi en cours ou déjà fait : Entrée ou un second clic ne renvoient rien.
  if(promoEnvoi) return;
  if(!email || !input.checkValidity()){ input?.focus(); return; }
  promoEnvoi = { etat: 'encours', email };
  renderPromoCompte();
  const error = await signInWithMagicLink(email);
  if(error){
    promoEnvoi = null;
    renderPromoCompte();
    const note = document.getElementById('promoNote');   // la boîte a pu être refaite entre-temps
    if(note) note.textContent = error.code === 'over_email_send_rate_limit'
      ? (isEn ? 'A link was already sent recently — check your inbox, or wait a bit.' : 'Un lien a déjà été envoyé récemment — vérifiez vos courriels, ou attendez un peu.')
      : (isEn ? 'Something went wrong. Try again.' : 'Une erreur est survenue. Réessayez.');
    return;
  }
  promoEnvoi = { etat: 'envoye', email };
  renderPromoCompte();
}

/* ---------------- /mon-dossier — l'espace de la personne, côté ASSEMBLÉE ----------------
   Les villes ont leur propre page, /mes-dossiers (Martin, 22 sept. 2026 : « complètement
   séparés »). Ici : les projets de loi suivis, les élus suivis, les mots-clés de l'Assemblée et
   l'alerte du matin. Rien de personnel n'est écrit dans le HTML : tout arrive de Supabase, avec
   les règles de sécurité qui font que chaque compte ne voit que ses propres lignes. */
const mdH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
let mdPorteeOk = null;   // la colonne portee existe-t-elle ? (scripts/supabase-schema-mots-cles-portee.sql)

// Saskatchewan : un seul compte de projets suivis, 10 au plus (trigger de sk_bills_suivis,
// scripts/supabase-saskatchewan.sql). Les élus suivis n'en font pas partie. Le compte vient de
// la base, pas de l'écran ; si la lecture échoue, `sur: null` et la page n'affiche aucun total
// plutôt qu'un total faux. (Pas de mots-clés ni d'organismes ici : ce sont des outils de DQ.)
const MD_PLAFOND = 10;
async function mdQuota(){
  const plafond = MD_PLAFOND;
  if(!currentUser) return { total: 0, sur: null, parties: null };
  const { data, error } = await supabaseClient.from('sk_bills_suivis').select('bill_id');
  if(error) return { total: 0, sur: null, parties: null };
  const lois = (data ?? []).length;
  return { total: lois, sur: plafond, parties: { lois, villes: 0, motsAssemblee: 0, motsVilles: 0, organismes: 0 } };
}

async function renderMonDossier(){
  if(!document.getElementById('mdCompte')) return;   // pas sur cette page
  const isEn = currentLang === 'en';
  const quota = await mdQuota();
  mdCompte(isEn, quota);
  mdLois(isEn, quota);
  mdElus(isEn);
}

function mdCompte(isEn, quota){
  const zone = document.getElementById('mdCompte');
  if(!currentUser){
    zone.innerHTML = `<div class="md-carte md-connexion">
      <h2>${isEn ? 'Sign in' : 'Se connecter'}</h2>
      <p>${isEn ? 'One account for every Dossier site (DossierSaskatchewan, DossierQuébec…). No password: a sign-in link arrives by email.' : 'Un seul compte pour tous les sites Dossier (DossierSaskatchewan, DossierQuébec…). Pas de mot de passe : un lien de connexion arrive par courriel.'}</p>
      <div class="md-ligne">
        <input type="email" id="mdEmail" placeholder="${isEn ? 'Your email' : 'Votre courriel'}" aria-label="${isEn ? 'Your email' : 'Votre courriel'}">
        <button class="account-btn" id="mdLienBtn" onclick="mdEnvoyerLien()">${isEn ? 'Get the link' : 'Recevoir le lien'}</button>
      </div>
      <p class="md-note" id="mdNote">${isEn ? `Free. Follow up to ${MD_PLAFOND} Saskatchewan bills.` : `Gratuit. Suivez jusqu’à ${MD_PLAFOND} projets de loi de la Saskatchewan.`}</p>
    </div>`;
    document.getElementById('mdEmail')?.addEventListener('keydown', (e)=>{ if(e.key === 'Enter'){ e.preventDefault(); mdEnvoyerLien(); } });
    return;
  }
  zone.innerHTML = `<div class="md-carte md-compte">
    <div class="md-carte-tete">
      <h2>${isEn ? 'Your account' : 'Votre compte'}</h2>
      <button class="md-bouton-doux" onclick="signOutUser()">${isEn ? 'Sign out' : 'Se déconnecter'}</button>
    </div>
    <p>${mdH(currentUser.email)}</p>
    ${quota?.sur ? `<p class="md-note md-quota"><b>${isEn ? `${quota.total} of ${quota.sur} bills followed` : `${quota.total} projets suivis sur ${quota.sur}`}</b>
      <br>${isEn ? 'Members you follow are not counted.' : 'Les élus suivis ne comptent pas dans ce total.'}</p>` : ''}
  </div>`;
}

async function mdEnvoyerLien(){
  const input = document.getElementById('mdEmail');
  const note = document.getElementById('mdNote');
  const btn = document.getElementById('mdLienBtn');
  const isEn = currentLang === 'en';
  const email = input ? input.value.trim() : '';
  if(!email || !input.checkValidity() || !btn || btn.disabled){ input?.focus(); return; }
  btn.disabled = true;
  note.textContent = isEn ? 'Sending…' : 'Envoi en cours…';
  const error = await signInWithMagicLink(email);
  if(error){
    btn.disabled = false;
    note.textContent = error.code === 'over_email_send_rate_limit'
      ? (isEn ? 'A link was already sent recently — check your inbox, or wait a bit.' : 'Un lien a déjà été envoyé récemment — vérifiez vos courriels, ou attendez un peu.')
      : (isEn ? 'Something went wrong. Try again.' : 'Une erreur est survenue. Réessayez.');
    return;
  }
  btn.textContent = isEn ? '✓ Link sent' : '✓ Lien envoyé';
  note.textContent = isEn ? `Check your inbox (${email}).` : `Vérifiez vos courriels (${email}).`;
}

function mdLois(isEn, quota){
  const zone = document.getElementById('mdLois');
  const ids = Object.keys(followedBills).filter((id) => followedBills[id]);
  // Le plafond est commun à tout ce qu'on suit : il est affiché une seule fois, dans la carte du
  // compte. Ici, juste le nombre de projets de loi.
  const plafond = quota?.sur ?? MD_PLAFOND;
  const suivables = bills.filter((b) => loiVivante(b) && (b.status === 'encours' || b.status === 'laisse_de_cote')).length;
  const vide = !currentUser
    ? (isEn ? 'Sign in to follow bills: what you follow stays with your account, on every device.' : 'Connectez-vous pour suivre des projets de loi : vos suivis restent sur votre compte, sur tous vos appareils.')
    : suivables
      ? `${isEn ? 'No bill followed yet.' : 'Aucun projet de loi suivi.'} <a class="md-lien" href="/projets-de-loi">${isEn ? 'Follow one from the Bills page' : 'Suivez-en un depuis la page Projets de loi'}</a>`
      : (isEn ? 'No bill can be followed right now: the Assembly has no bill under study. The buttons come back with the first bills of the new legislature.' : 'Aucun projet de loi ne peut être suivi pour l’instant : l’Assemblée n’en a aucun à l’étude. Les boutons reviendront avec les premiers projets de la nouvelle législature.');
  const lignes = ids.map((id) => {
    const b = bills.find((x) => String(x.id) === String(id));
    if(!b) return `<li class="md-ligne-loi"><div><b>${isEn ? 'Bill no longer in the current legislature' : 'Projet de loi absent de la législature en cours'}</b>
      <div class="md-note">${isEn ? 'It became law in an earlier session, or its legislature ended.' : 'Il est devenu loi lors d’une session précédente, ou sa législature a pris fin.'}</div></div>
      <button class="md-bouton-doux" onclick="mdRetirerLoi('${mdH(id)}')">${isEn ? 'Stop following' : 'Ne plus suivre'}</button></li>`;
    const note = isEn ? (b.noteEn || b.note) : b.note;
    return `<li class="md-ligne-loi">
      <div>
        <div class="md-loi-tete"><span class="md-pl">PL ${mdH(b.num)}</span> <span class="status-pill ${statusClass(b.status)}">${statusLabel(b.status, b.step)}</span></div>
        <b>${mdH(isEn ? (b.titleEn || b.title) : b.title)}</b>
        <div class="md-note">${mdH(note || '')}</div>
        <div class="md-liens"><a class="md-lien" href="${adresseProjet(b, true)}">${isEn ? 'Its card and summary' : 'Sa fiche et son résumé'}</a>
          <a class="md-lien" href="${mdH(isEn ? (b.urlEn || b.url) : b.url)}" target="_blank" rel="noopener">${isEn ? 'On the Assembly’s website ↗' : 'Sur le site de l’Assemblée ↗'}</a></div>
      </div>
      <button class="md-bouton-doux" onclick="mdRetirerLoi('${mdH(b.id)}')">${isEn ? 'Stop following' : 'Ne plus suivre'}</button>
    </li>`;
  }).join('');
  zone.innerHTML = `<div class="md-carte">
    <div class="md-carte-tete">
      <h2>${isEn ? 'Bills you follow' : 'Projets de loi suivis'}</h2>
      <span class="md-etiquette">${ids.length}</span>
    </div>
    ${ids.length ? `<ul class="md-liste">${lignes}</ul>` : `<p>${vide}</p>`}
    <p class="md-note">${isEn ? `Up to ${plafond} bills followed.` : `Jusqu’à ${plafond} projets de loi suivis.`}</p>
  </div>`;
}

async function mdRetirerLoi(id){
  await toggleFollowBill(Number(id), null);
  renderMonDossier();
}

function mdElus(isEn){
  const zone = document.getElementById('mdElus');
  const ministres = Object.keys(followed).filter((n) => followed[n]);
  const deps = Object.keys(followedDeputes).filter((k) => followedDeputes[k]);
  const ligne = (nom, sous, onclick) => `<li class="md-ligne-elu"><div><b>${mdH(nom)}</b>${sous ? `<div class="md-note">${mdH(sous)}</div>` : ''}</div>
    <button class="md-bouton-doux" onclick="${onclick}">${isEn ? 'Unfollow' : 'Ne plus suivre'}</button></li>`;
  const lignes = [
    ...ministres.map((n) => ligne(n, ministers.find((m) => m.name === n) ? (isEn ? (ministers.find((m) => m.name === n).roleEn || ministers.find((m) => m.name === n).role) : ministers.find((m) => m.name === n).role) : '', `mdRetirerElu('minister', '${mdH(n).replace(/'/g, "\\'")}')`)),
    ...deps.map((k) => ligne(k.split('|')[0], k.split('|')[1] || '', `mdRetirerElu('depute', '${mdH(k).replace(/'/g, "\\'")}')`)),
  ].join('');
  zone.innerHTML = `<div class="md-carte">
    <div class="md-carte-tete">
      <h2>${isEn ? 'Members you follow' : 'Élus suivis'}</h2>
      <span class="md-etiquette">${ministres.length + deps.length}</span>
    </div>
    ${lignes ? `<ul class="md-liste">${lignes}</ul>` : `<p>${isEn ? 'No minister or MLA followed yet.' : 'Aucun ministre ni député suivi.'} <a class="md-lien" href="/ministres">${isEn ? 'Follow someone from the Ministers and MNAs page' : 'Suivez quelqu’un depuis la page Ministres et député·e·s'}</a></p>`}
  </div>`;
}

async function mdRetirerElu(type, cle){
  if(type === 'minister') await toggleFollow(cle); else await toggleFollowDepute(cle);
  renderMonDossier();
}


function renderAccountBox(){
  renderPromoCompte();
  renderMonDossier();   // page /mon-dossier : elle se redessine à la connexion et au changement de langue
  if(!document.getElementById('accountBox')) return;   // vue absente de cette page
  const box = document.getElementById('accountBox');
  if(!box) return;
  const isEn = currentLang === 'en';
  if(currentUser){
    const displayName = (currentUser.email || '').split('@')[0] || currentUser.email;
    box.innerHTML = `
      <div class="account-row">
        <span>${isEn ? 'Signed in as' : 'Connecté·e comme'} <span class="account-email">${displayName}</span></span>
        <button class="account-btn" onclick="signOutUser()">${isEn ? 'Sign out' : 'Se déconnecter'}</button>
      </div>
      <div class="account-note">${isEn ? 'The ministers, MLAs, and bills you follow are now synced to your account, across devices.' : 'Les ministres, député·e·s et projets de loi que vous suivez sont maintenant synchronisés à votre compte, entre tous vos appareils.'}</div>
    `;
  } else {
    const saisie = document.getElementById('accountEmailInput')?.value || '';
    box.innerHTML = `
      <div class="account-row">
        <input type="email" id="accountEmailInput" placeholder="${isEn ? 'Your email' : 'Votre courriel'}">
        <button class="account-btn" id="magicLinkBtn" onclick="handleMagicLinkClick()">${isEn ? 'Send magic link' : 'Envoyer un lien de connexion'}</button>
      </div>
      <div class="account-note" id="accountStatusNote">${isEn ? 'Sign in to sync the ministers, MLAs, and bills you follow across devices.' : 'Connectez-vous pour synchroniser les ministres, député·e·s et projets de loi que vous suivez entre vos appareils.'}</div>
    `;
    const champ = document.getElementById('accountEmailInput');
    if(champ && saisie) champ.value = saisie;
  }
}

async function initAuth(){
  // `renderAccountBox()` est toujours appelé dans un `finally` — si le
  // chargement des suivis échoue (réseau, etc.), la barre de compte doit
  // quand même s'afficher plutôt que de rester vide.
  try{
    const { data: { session } } = await supabaseClient.auth.getSession();
    currentUser = session?.user ?? null;
    if(currentUser) await loadFollowsFromSupabase();
    await loadFollowedBills();
    await loadMyFlagsFromSupabase();
  }catch(e){
    console.error('initAuth failed:', e);
  }finally{
    renderAccountBox();
    renderAdminFlagCounts();
  }

  supabaseClient.auth.onAuthStateChange(async (event, newSession) => {
    // Même personne qu'avant (INITIAL_SESSION juste après initAuth, TOKEN_REFRESHED, SIGNED_IN au
    // retour sur l'onglet) : rien à recharger ni à redessiner. Redessiner refermait la carte qu'un
    // lien ?pl=…&id=… venait d'ouvrir (courriels d'alerte, Mes dossiers).
    if((newSession?.user?.id ?? null) === (currentUser?.id ?? null)){ currentUser = newSession?.user ?? null; return; }
    try{
      currentUser = newSession?.user ?? null;
      if(currentUser) await loadFollowsFromSupabase();
      await loadFollowedBills();
      await loadMyFlagsFromSupabase();
    }catch(e){
      console.error('onAuthStateChange failed:', e);
    }finally{
      renderAccountBox();
      renderAdminFlagCounts();
    }
    const kw = document.getElementById('searchMinistres')?.value || '';
    renderMinistres(kw);
    renderDeputes(kw);
    renderBills();
    renderApercuBills();
  });
}

/* ---------------- DEMANDES D'EXPLICATIONS (bill_flags) ---------------- */
// Voir scripts/supabase-schema-flags.sql. Contrainte unique côté base de
// données : un compte ne peut demander qu'une fois par projet de loi. Le
// numéro entré est toujours vérifié contre les vraies données `bills` avant
// d'accepter la demande — jamais de projet de loi deviné ou inventé.

// Réservé aux comptes listés dans la table `admins` (voir
// scripts/supabase-schema-flags.sql) — les vrais chiffres de demandes par
// projet de loi, rien d'autre que ça. Compté côté navigateur à partir des
// lignes que la politique de sécurité autorise un·e admin à voir en entier
// (tout le monde d'autre ne voit que ses propres demandes).
async function checkIsAdmin(){
  if(!currentUser) return false;
  const { data, error } = await supabaseClient.from('admins').select('user_id').eq('user_id', currentUser.id).maybeSingle();
  if(error){ console.error('checkIsAdmin failed:', error); return false; }
  return !!data;
}

// Paliers de pétition (le seuil monte via le bouton admin « Resend »).
const PETITION_TIERS = [1000, 5000, 25000];

async function renderAdminFlagCounts(){
  if(!document.getElementById('adminFlagCounts')) return;   // vue absente de cette page
  const container = document.getElementById('adminFlagCounts');
  if(!container) return;
  const isAdmin = await checkIsAdmin();
  if(!isAdmin){ container.innerHTML = ''; return; }
  // La page du compte ne charge aucun projet : sans les titres, ce panneau n'affichait que
  // des « #27053 ». Admins seulement, donc jamais payé par un visiteur ordinaire.
  await chargerChallenges();

  const { data, error } = await supabaseClient.from('sk_bill_flags').select('bill_id');
  if(error){ console.error('renderAdminFlagCounts failed:', error); container.innerHTML = ''; return; }
  // État de campagne (seuil courant + escalade en attente) — table bill_campaign.
  const { data: campData } = CAMPAGNE_ACTIVE ? await supabaseClient.from('bill_campaign').select('bill_id, threshold, escalation_pending') : { data: [] };
  const camp = {}; for(const r of (campData || [])) camp[r.bill_id] = r;

  const isEn = currentLang === 'en';
  const counts = {};
  for(const row of (data || [])) counts[row.bill_id] = (counts[row.bill_id] || 0) + 1;
  const entries = Object.entries(counts).sort((a,b) => b[1] - a[1]);

  const rowsHtml = entries.length ? entries.map(([billId, count]) => {
    const bill = projetChallenge(billId);
    const title = bill ? (isEn ? (bill.titleEn || bill.title) : bill.title) : `#${billId}`;
    const c = camp[billId];
    const threshold = c ? c.threshold : PETITION_TIERS[0];
    const pending = c && c.escalation_pending;
    return `<div class="account-row" style="flex-wrap:wrap; gap:8px;">
      <span style="flex:1 1 180px;">${title}</span>
      <b>${count} / ${threshold}</b>
      <button class="account-btn" style="padding:4px 10px; font-size:11px;" onclick="adminResend(${billId})">${pending ? (isEn ? '↑ queued' : '↑ en file') : 'Resend ↑'}</button>
      <button class="account-btn" style="padding:4px 10px; font-size:11px;" onclick="adminReset(${billId})">Reset</button>
    </div>`;
  }).join('') : `<div class="account-note">${isEn ? 'No requests yet.' : 'Aucune demande pour l\'instant.'}</div>`;

  container.innerHTML = `
    <div class="account-box">
      <div class="account-note" style="margin-bottom:10px;"><b>${isEn ? 'Explanation requests (admin only)' : "Demandes d'explications (réservé aux admins)"}</b> — ${isEn ? 'Resend raises the petition threshold and queues an escalation email in the next digest; Reset clears the campaign.' : "Resend monte le seuil de pétition et met un courriel d'escalade dans le prochain digest ; Reset remet la campagne à zéro."}</div>
      ${rowsHtml}
    </div>
  `;
}

// Escalade (bouton admin) : monte le seuil de pétition au palier suivant et pose
// escalation_pending → le prochain digest aux 2 semaines annonce « le parrain a
// répondu mais insuffisant, on continue jusqu'à X ». Mutation via la RLS admin.
// Saskatchewan : la campagne (seuils, escalade par courriel) n'existe pas encore. bill_campaign
// est la table de DQ : ces deux boutons ne doivent JAMAIS y écrire un projet de la Saskatchewan.
const CAMPAGNE_ACTIVE = false;
async function adminResend(billId){
  if(!CAMPAGNE_ACTIVE){ alert('La campagne (courriels aux paliers) n’existe pas encore sur DossierSaskatchewan.'); return; }
  const { data } = await supabaseClient.from('bill_campaign').select('threshold').eq('bill_id', billId).maybeSingle();
  const cur = data ? data.threshold : PETITION_TIERS[0];
  const next = PETITION_TIERS.find(t => t > cur) ?? cur;
  if(next === cur && !confirm('Seuil déjà au maximum. Renvoyer quand même un courriel d\'escalade au prochain digest ?')) return;
  const { error } = await supabaseClient.from('bill_campaign').upsert(
    { bill_id: billId, threshold: next, escalation_pending: true, updated_at: new Date().toISOString() },
    { onConflict: 'bill_id' }
  );
  if(error){ alert('Erreur : ' + error.message); return; }
  alert(`Escalade posée (seuil ${cur} → ${next}). Le prochain digest l'annoncera.`);
  renderAdminFlagCounts();
}

// Reset (bouton admin) : efface la campagne de ce projet — repart à zéro.
async function adminReset(billId){
  if(!CAMPAGNE_ACTIVE){ alert('La campagne n’existe pas encore sur DossierSaskatchewan.'); return; }
  if(!confirm('Réinitialiser la campagne de ce projet (repart à zéro) ?')) return;
  const { error } = await supabaseClient.from('bill_campaign').delete().eq('bill_id', billId);
  if(error){ alert('Erreur : ' + error.message); return; }
  renderAdminFlagCounts();
}

/* Promesses électorales — promesse et action côte à côte, sans verdict.
   La colonne « action » reste vide tant que la nouvelle Assemblée n'a pas
   légiféré (17 nov. 2026) ; elle se remplira à partir des projets de loi
   déjà scrapés. Le vide est lui aussi une information. */
/* Couleurs de sujet. Les thèmes courants ont une couleur fixe ; tout nouveau
   thème ajouté dans data/promises.json reçoit automatiquement une couleur
   stable de la palette de secours (dérivée du nom, donc toujours la même). */
// Les couleurs des sujets : celles du champ de tuiles de l'accueil (design « tuiles », 1er oct. 2026).
const themeColors = {
  'Santé':'#16A34A', 'Logement':'#A16207', 'Éducation':'#4D7C0F', 'Familles':'#84CC16',
  'Sécurité':'#14532D', 'Économie':'#166534', 'Fiscalité':'#A16207', 'Coût de la vie':'#BEF264', 'Aînés':'#65A30D',
};
const themeFallback = ['#8B5CF6','#0891B2','#C2410C','#4D7C0F','#BE185D','#0F766E'];
const THEMES_EN = {'Fiscalité':'Taxes', 'Logement':'Housing', 'Éducation':'Education', 'Familles':'Families', 'Santé':'Health', 'Sécurité':'Public safety', 'Économie':'Economy', 'Coût de la vie':'Cost of living', 'Aînés':'Seniors'};
const themeLabel = (t) => currentLang === 'en' ? (THEMES_EN[t] || t) : t;
function themeColor(t){
  if(themeColors[t]) return themeColors[t];
  let h = 0; for(let i=0; i<String(t).length; i++) h = (h*31 + String(t).charCodeAt(i)) % 9973;
  return themeFallback[h % themeFallback.length];
}
// Noir ou blanc selon la luminance du fond — marche aussi pour les couleurs de secours.
function readableOn(hex){
  const c = String(hex).replace('#','');
  const r = parseInt(c.slice(0,2),16), g = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16);
  return (0.299*r + 0.587*g + 0.114*b) > 150 ? '#131313' : '#fff';
}

let promParty = 'tous';
let promTheme = 'tous';
// Levé par init juste avant son propre renderPromises(). Avant, un clic sur un filtre (écrit dans
// le HTML par le build) redessinait tout avec une liste encore vide : « Tous 0 », des rangées qui
// rétrécissent, « Aucune promesse » au-dessus de la liste du build. Le choix est retenu, et
// appliqué dès que les données sont là.
let promPret = false;
function setPromParty(p){ promParty = p; renderPromises(); }
function setPromTheme(t){ promTheme = t; renderPromises(); }

// Construit les deux rangées de filtres à partir des données elles-mêmes :
// à mesure que des promesses sont ajoutées, les partis et sujets apparaissent
// tout seuls — rien à maintenir à la main.
function renderPromFilters(){
  const isEn = currentLang === 'en';
  const partyEl = document.getElementById('promPartyFilters');
  const themeEl = document.getElementById('promThemeFilters');
  const tous = isEn ? 'All' : 'Tous';
  // Les boutons portent TOUJOURS la couleur (parti ou sujet) : on reconnaît
  // d'un coup d'œil. La sélection se marque par la classe .qf-sel (ombre dure),
  // pas par la couleur — sinon on perdrait le repère visuel.
  // Compteurs CROISÉS : le nombre affiché sur un bouton de parti tient compte du
  // sujet sélectionné, et inversement. Sinon le chiffre ne correspondrait pas aux
  // cartes visibles à l'écran. Un « 0 » est donc possible et il est honnête : ce
  // parti n'a rien dans ce sujet PARMI CE QU'ON PUBLIE — le plafond de 8 par
  // parti est expliqué juste au-dessus, dans l'encadré.
  const nb = (f) => promises.filter(f).length;
  const compteur = (n) => ` <span class="qf-n">${n}</span>`;

  if(partyEl){
    const partis = [...new Set(promises.map(p => p.party))];
    const sousTheme = (p) => promTheme === 'tous' || p.theme === promTheme;
    partyEl.innerHTML = [['tous', tous], ...partis.map(x => [x, x])].map(([k, label]) => {
      const sel = promParty === k;
      const n = k === 'tous' ? nb(sousTheme) : nb(p => p.party === k && sousTheme(p));
      const zero = n === 0 ? ' qf-zero' : '';
      if(k === 'tous') return `<button class="qf-btn ${sel ? 'active' : ''}${zero}" onclick="setPromParty('tous')">${label}${compteur(n)}</button>`;
      const bg = partyColors[k] || '#8B8578';
      return `<button class="qf-btn ${sel ? 'qf-sel' : ''}${zero}" style="background:${bg}; color:${partyText(k)};" onclick="setPromParty('${k}')">${label}${compteur(n)}</button>`;
    }).join('');
  }
  if(themeEl){
    const sujets = [...new Set(promises.map(p => p.theme))].sort();
    const sousParti = (p) => promParty === 'tous' || p.party === promParty;
    themeEl.innerHTML = [['tous', tous], ...sujets.map(x => [x, themeLabel(x)])].map(([k, label]) => {
      const sel = promTheme === k;
      const esc = String(k).replace(/'/g, "\\'");
      const n = k === 'tous' ? nb(sousParti) : nb(p => p.theme === k && sousParti(p));
      const zero = n === 0 ? ' qf-zero' : '';
      if(k === 'tous') return `<button class="qf-btn ${sel ? 'active' : ''}${zero}" onclick="setPromTheme('tous')">${label}${compteur(n)}</button>`;
      const bg = themeColor(k);
      return `<button class="qf-btn ${sel ? 'qf-sel' : ''}${zero}" style="background:${bg}; color:${readableOn(bg)};" onclick="setPromTheme('${esc}')">${label}${compteur(n)}</button>`;
    }).join('');
  }
}

// La colonne « L'action » : les projets de loi qui mettent l'engagement en œuvre, chacun avec la
// phrase des notes explicatives qui le prouve (vérifié à la main dans les textes officiels de
// l'Assemblée, voir data/promises.json). Pas de verdict : on montre ce qui a été déposé.
// L'étiquette d'état : un FAIT sur les textes de loi, jamais un verdict (« tenue », « brisée »).
// Une mesure dans une loi sanctionnée n'est pas forcément appliquée ni chiffrée comme promis.
function etiquettePromesse(p, isEn){
  const E = {
    loi:     ['Dans une loi sanctionnée', 'In an assented law'],
    partiel: ['En partie dans une loi', 'Partly in a law'],
    aucune:  ['Aucun projet de loi', 'No bill'],
  }[p.etat];
  return E ? `<span class="prom-etiq prom-etiq-${p.etat}">${E[isEn ? 1 : 0]}</span>` : '';
}

function actionPromesse(p, isEn){
  const etat = (a) => a.statut === 'sanctionne'
    ? `<span class="prom-etat ok">${isEn ? 'Assented' : 'Sanctionnée'} · ${(String(a.note || '').match(/\d{4}-\d{2}-\d{2}/) || [''])[0]}</span>`
    : `<span class="prom-etat">${echapperTexte(isEn ? (a.noteEn || a.note || '') : (a.note || ''))}</span>`;
  const lois = (p.actions || []).map((a) => `<div class="prom-loi">
      <a href="${adresseProjet({ num: a.num, legislature: LEGISLATURE_SK }, true)}"><b>${isEn ? 'Bill' : 'PL'} ${a.num}</b> — ${echapperTexte(a.titre)}</a> ${etat(a)}
      <p>${echapperTexte(isEn ? a.preuveEn : a.preuve)}</p>
      <a class="prom-loi-src" href="${a.source}" target="_blank" rel="noopener">${isEn ? 'Explanatory notes (legassembly.sk.ca)' : 'Notes explicatives (legassembly.sk.ca)'}</a>
    </div>`).join('');
  const note = (isEn ? p.actionNoteEn : p.actionNote) || (lois ? '' : (isEn ? 'Not yet checked against the bills.' : 'Pas encore vérifiée dans les projets de loi.'));
  return lois + (note ? `<p class="prom-none">${echapperTexte(note)}</p>` : '');
}

function renderPromises(){
  if(!document.getElementById('promisesList')) return;   // vue absente de cette page
  if(!promPret) return;   // données pas encore là : filtres et liste du build restent tels quels
  const el = document.getElementById('promisesList');
  if(!el) return;
  const isEn = currentLang === 'en';
  renderPromFilters();
  const liste = promises.filter(p =>
    (promParty === 'tous' || p.party === promParty) &&
    (promTheme === 'tous' || p.theme === promTheme));
  const titreEl = document.getElementById('promResultTitle');
  const noteEl = document.getElementById('promResultNote');
  if(titreEl) titreEl.textContent = promParty === 'tous' && promTheme === 'tous'
    ? (isEn ? 'All promises' : 'Toutes les promesses')
    : [promParty !== 'tous' ? promParty : null, promTheme !== 'tous' ? themeLabel(promTheme) : null].filter(Boolean).join(' · ');
  if(noteEl) noteEl.textContent = `${liste.length} ${isEn ? (liste.length > 1 ? 'promises' : 'promise') : (liste.length > 1 ? 'promesses' : 'promesse')}`;
  if(!promises.length){
    el.innerHTML = `<div class="no-results">${isEn ? 'No promise recorded yet.' : 'Aucune promesse saisie pour l\'instant.'}</div>`;
    return;
  }
  if(!liste.length){
    el.innerHTML = `<div class="no-results">${isEn ? 'No promise matches these filters.' : 'Aucune promesse ne correspond à ces filtres.'}</div>`;
    return;
  }
  el.innerHTML = liste.map(p => {
    const couleur = partyColors[p.party] || '#8B8578';
    const badge = `<span class="depute-party" style="background:${couleur}; color:${partyText(p.party)}">${p.party}</span>`;
    const brouillon = p.draft ? `<span class="prom-draft">${isEn ? 'To verify' : 'À vérifier'}</span>` : '';
    const typeSrc = p.sourceType === 'primaire'
      ? (isEn ? 'Primary source (party)' : 'Source primaire (parti)')
      : (isEn ? 'Journalistic source' : 'Source journalistique');
    return `<div class="prom-card">
      <div class="prom-top">${badge}<button class="prom-theme-pill" style="background:${themeColor(p.theme)}; color:${readableOn(themeColor(p.theme))};" onclick="setPromTheme('${String(p.theme).replace(/'/g, "\\'")}')" title="${isEn ? 'Filter by this topic' : 'Filtrer par ce sujet'}">${themeLabel(p.theme)}</button>${brouillon}${etiquettePromesse(p, isEn)}</div>
      <p class="prom-quote">« ${p.quote} »</p>
      <div class="prom-grid">
        <div class="prom-col">
          <span class="lbl">${isEn ? 'The promise' : 'La promesse'}</span>
          <p>${isEn ? (p.sourceLabelEn || p.sourceLabel) : p.sourceLabel}</p>
          <p class="prom-srctype">${typeSrc} · ${isEn ? 'captured on' : 'captée le'} ${p.capturedAt}</p>
          <a href="${p.sourceUrl}" target="_blank" rel="noopener">${isEn ? 'See the source' : 'Voir la source'}</a>
        </div>
        <div class="prom-col">
          <span class="lbl att">${isEn ? 'The action' : 'L\'action'}</span>
          ${actionPromesse(p, isEn)}
        </div>
      </div>
    </div>`;
  }).join('');
}

/* ---------------- RENDER ---------------- */
const mailIconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>';
const deputesDirectoryUrl = 'https://www.legassembly.sk.ca/mlas/';



function findDeputeEmail(name){
  if(!name) return null;
  const clean = name.replace(/\s*\([^)]*\)\s*/g,'').trim();
  return deputeEmails[norm(clean)] || null;
}

let partyFilter = '';
const partyOrder = ['SKP','NDP','IND'];

function renderPartyFilters(){
  const el = document.getElementById('partyFilters');
  if(!el) return;
  const allLabel = currentLang==='en' ? 'All' : 'Tous';
  el.innerHTML = `<span class="party-chip ${!partyFilter?'active':''}" style="${!partyFilter ? 'background:var(--ink); border-color:var(--ink);' : 'border-color:var(--line); color:var(--slate);'}" onclick="setPartyFilter('')">${allLabel}</span>` +
    partyOrder.map(p => `
    <span class="party-chip ${partyFilter===p?'active':''}" style="${partyFilter===p ? `background:${partyColors[p]}; border-color:${partyColors[p]};` : `border-color:${partyColors[p]}66; color:${partyColors[p]};`}" onclick="setPartyFilter('${p}')">${p}</span>
  `).join('');
}

function setPartyFilter(p){
  partyFilter = (partyFilter === p) ? '' : p;
  renderPartyFilters();
  renderMinistres(document.getElementById('searchMinistres')?.value);
  renderDeputes(document.getElementById('searchMinistres')?.value);
}

let introCollapsed = false;
async function loadIntroState(){
  try{
    const res = await window.storage.get('apercu-intro-collapsed');
    introCollapsed = res ? JSON.parse(res.value) : false;
  }catch(e){ introCollapsed = false; }
  applyIntroState();
}
function applyIntroState(){
  // Refonte : les boutons « 😴 Réduire » ont été retirés — la mission est
  // toujours affichée, peu importe l'état sauvegardé d'avant.
  const block = document.getElementById('introBlock');
  if(block) block.classList.remove('collapsed');
}

document.querySelectorAll('.quick-nav a').forEach(a=>{
  a.addEventListener('click', ()=>{
    const targetId = a.getAttribute('data-jump');
    const introTargets = ['sec-mission','sec-composition'];
    if(introTargets.includes(targetId) && introCollapsed){
      introCollapsed = false;
      applyIntroState();
      window.storage.set('apercu-intro-collapsed', JSON.stringify(false)).catch(()=>{});
    }
    requestAnimationFrame(()=>{
      const el = document.getElementById(targetId);
      if(el) el.scrollIntoView({behavior:'smooth', block:'start'});
    });
  });
});

let fontZoom = 100;
// Le CSS n'a aucun moyen de connaître la largeur dont dispose RÉELLEMENT la
// mise en page : l'unité vw inclut la barre de défilement, et ni vw ni les
// media queries ne suivent le `zoom` que le bouton A+ applique sur <body>
// (à 150 % sur un téléphone de 412 px, la page se compose comme dans 275 px).
// On la mesure donc ici et on la publie : --vw pour les bandes pleine largeur,
// la classe .etroit pour les réglages qu'un @media ne peut pas déclencher.
function majMetriquesMiseEnPage(){
  // ⚠️ clientWidth peut valoir 0 : onglet caché, rendu en arrière-plan, capture
  // de vignette. Publier « --vw: 0px » cassait toute la mise en page ET ne se
  // corrigeait jamais, car le repli « var(--vw, 100vw) » ne s'applique que si la
  // variable est ABSENTE — pas si elle est présente mais fausse. On ne publie
  // donc rien tant qu'on n'a pas une largeur crédible.
  const largeur = document.documentElement.clientWidth || window.innerWidth || 0;
  if(largeur < 200) return;
  const effective = largeur / (fontZoom / 100);
  document.body.style.setProperty('--vw', effective + 'px');
  document.documentElement.classList.toggle('etroit', effective < 360);
  // La rangée du logo a besoin de 411 px : voir .entete-etroite dans le CSS.
  document.documentElement.classList.toggle('entete-etroite', effective < 420);
  majEnteteDeuxRangees();
}
// L'en-tête tient-il sur UNE rangée ? Logo + onglets + boutons côte à côte demandent environ
// 1 330 px en français et 1 260 en anglais (mesuré le 24 sept. 2026). En dessous, la rangée
// passait à la ligne toute seule et les boutons tombaient seuls sous le logo, à gauche — un
// en-tête cassé en français sur un portable de 1 280 px. On passe alors proprement à deux
// rangées (.entete-deux-rangees dans dq.css) : logo et boutons en haut, onglets dessous.
// Mesuré plutôt que fixé : la largeur dépend de la langue, du zoom A+ et de la police une fois
// chargée — un @media ne voit ni l'une ni l'autre. Toutes les mesures sont des offsetWidth /
// clientWidth : dans le même repère, zoom compris. Sous 640 px, le menu mobile prend le relais.
function majEnteteDeuxRangees(){
  const racine = document.documentElement;
  const entete = document.querySelector('#dq-topbar header.top');
  const onglets = entete && entete.querySelector('nav.tabs');
  const logo = entete && entete.querySelector('.brand');
  const boutons = entete && entete.querySelector('.header-ctrls');
  if(!entete || !onglets || !logo || !boutons) return;
  if(getComputedStyle(onglets).position === 'fixed'){ racine.classList.remove('entete-deux-rangees'); return; }
  const style = getComputedStyle(entete);
  const dispo = entete.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  if(dispo < 200) return;   // onglet caché, vignette : rien de crédible à mesurer
  const liens = [...onglets.querySelectorAll('a[data-view]')];
  const ecart = parseFloat(getComputedStyle(onglets).columnGap) || 0;
  const largeurOnglets = liens.reduce((s, a) => s + a.offsetWidth, 0) + Math.max(0, liens.length - 1) * ecart;
  const besoin = logo.offsetWidth + largeurOnglets + boutons.offsetWidth + 2 * (parseFloat(style.columnGap) || 0);
  // 4 px de marge : les offsetWidth sont arrondis.
  racine.classList.toggle('entete-deux-rangees', besoin + 4 > dispo);
}
majEnteteDeuxRangees();
// La police arrive après le premier dessin (display=swap) et change la largeur des onglets.
if(document.fonts && document.fonts.ready) document.fonts.ready.then(majEnteteDeuxRangees);
window.addEventListener('resize', majMetriquesMiseEnPage);
// Rattrapage : si la page a été construite alors qu'elle n'avait pas encore de
// largeur, on remesure dès qu'elle devient visible.
window.addEventListener('pageshow', majMetriquesMiseEnPage);
document.addEventListener('visibilitychange', () => { if(!document.hidden) majMetriquesMiseEnPage(); });
async function loadFontZoom(){
  try{
    const res = await window.storage.get('font-zoom');
    fontZoom = res ? JSON.parse(res.value) : 100;
  }catch(e){ fontZoom = 100; }
  applyFontZoom();
}
function applyFontZoom(){
  document.body.style.zoom = fontZoom + '%';
  majMetriquesMiseEnPage();
  { const _e = document.getElementById('fontPct'); if(_e) _e.textContent = fontZoom + '%'; }
  { const _e = document.getElementById('fontMinus'); if(_e) _e.disabled = fontZoom <= 80; }
  { const _e = document.getElementById('fontPlus'); if(_e) _e.disabled = fontZoom >= 150; }
}
async function changeFontZoom(delta){
  fontZoom = Math.max(80, Math.min(150, fontZoom + delta));
  applyFontZoom();
  try{ await window.storage.set('font-zoom', JSON.stringify(fontZoom)); }catch(e){}
}

/* ---------------- THÈME SOMBRE ----------------
   Volontairement PAS branché sur prefers-color-scheme : tant que le thème est à
   l'essai, personne ne doit le recevoir sans l'avoir demandé. Le jour où on le
   juge prêt, il suffira de lire la préférence système au premier chargement.
   L'attribut vit sur <html> et non sur <body>, pour que le fond de page soit
   peint avant même que le corps existe. */
let themeSombre = false;
function appliquerTheme(){
  document.documentElement.setAttribute('data-theme', themeSombre ? 'dark' : 'light');
  const b = document.getElementById('themeToggle');
  if(!b) return;
  const isEn = currentLang === 'en';
  b.setAttribute('aria-pressed', themeSombre ? 'true' : 'false');
  const t = themeSombre
    ? (isEn ? 'Switch to light theme' : 'Passer au thème clair')
    : (isEn ? 'Switch to dark theme' : 'Passer au thème sombre');
  b.setAttribute('aria-label', t);
  b.setAttribute('title', t);
}
async function loadTheme(){
  try{
    const res = await window.storage.get('theme');
    themeSombre = res ? JSON.parse(res.value) === 'dark' : false;
  }catch(e){ themeSombre = false; }
  appliquerTheme();
}
async function basculerTheme(){
  themeSombre = !themeSombre;
  appliquerTheme();
  try{ await window.storage.set('theme', JSON.stringify(themeSombre ? 'dark' : 'light')); }catch(e){}
}
document.getElementById('themeToggle')?.addEventListener('click', basculerTheme);
document.getElementById('fontMinus')?.addEventListener('click', ()=> changeFontZoom(-10));
document.getElementById('fontPlus')?.addEventListener('click', ()=> changeFontZoom(10));

let snoozedSections = {};
async function loadSnoozedSections(){
  try{
    const res = await window.storage.get('snoozed-sections');
    snoozedSections = res ? JSON.parse(res.value) : {};
  }catch(e){ snoozedSections = {}; }
  Object.keys(snoozedSections).forEach(key=>{
    if(snoozedSections[key]){
      const body = document.getElementById('body-'+key);
      const pill = document.getElementById('snooze-'+key);
      if(body && pill){
        body.classList.add('collapsed');
        pill.classList.add('snoozed');
        const labelSpan = pill.querySelector('span');
        labelSpan.textContent = currentLang==='en' ? '😴 Show' : '😴 Afficher';
      }
    }
  });
}

async function toggleSnooze(key, persist){
  const body = document.getElementById('body-'+key);
  const pill = document.getElementById('snooze-'+key);
  const isCollapsed = body.classList.toggle('collapsed');
  pill.classList.toggle('snoozed', isCollapsed);
  const labelSpan = pill.querySelector('span');
  const isEn = currentLang === 'en';
  labelSpan.textContent = isCollapsed ? (isEn ? '😴 Show' : '😴 Afficher') : (isEn ? '😴 Collapse' : '😴 Réduire');
  if(persist){
    snoozedSections[key] = isCollapsed;
    try{ await window.storage.set('snoozed-sections', JSON.stringify(snoozedSections)); }catch(e){}
  }
}

function initials(name){
  return name.split(' ').filter(w=>w[0]===w[0].toUpperCase()).slice(0,2).map(w=>w[0]).join('');
}

// Vrais éléments datés, tirés de la page d'accueil assnat.qc.ca (relevés le 12 juin 2026)

// La date la plus récente du fil d'actualité, qui sert de « aujourd'hui » aux barres de
// progression. Calculée dans chargerDonnees : au chargement du script, newsItems est encore
// vide — les données arrivent par le réseau.
let newsAnchor = null;
// Borne le nombre d'ÉVÉNEMENTS, pas de journées : une seule journée de fin de
// session peut en contenir neuf et remplir l'écran à elle seule.
const NEWS_STEP = 8;
let newsShown = NEWS_STEP;

function renderNews(){
  if(!document.getElementById('newsList')) return;   // vue absente de cette page
  const isEn = currentLang === 'en';
  // Pagination par JOURNÉES, pas par fenêtres de 7 jours : une seule semaine de
  // fin de session peut contenir 20 événements et remplir tout l'écran. On
  // affiche un nombre fixe de journées, comme les pétitions affichent 3 cartes.
  const visible = newsItems.slice(0, newsShown);
  const hasMore = newsItems.length > visible.length;
  const moreBtn = isEn ? "+ Show more" : "+ Voir plus";
  const noMore = isEn ? 'Data not yet confirmed beyond this — to be added later.' : 'Donnée manquante au-delà de cette date — à confirmer plus tard.';

  // DISSOLUTION : sans explication, « Quoi de neuf » affichant des entrées de
  // juin donne l'impression d'un site à l'abandon. La vraie raison, c'est qu'il
  // ne s'est rien passé : l'Assemblée a suspendu ses travaux le 12 juin puis a
  // été dissoute le 27 août. On le dit, plutôt que de laisser le doute.
  const avisDissolution = (typeof ASSEMBLY !== 'undefined' && ASSEMBLY.dissolved)
    ? `<div class="info-box" style="margin-bottom:16px;">${isEn
        ? "Nothing new since June 12, 2026 — and that is expected. The Assembly rose that day, then was dissolved on August 27. There will be no new parliamentary activity until the new Assembly convenes on November 17, 2026. What follows is the final record of the 43rd legislature."
        : "Rien de neuf depuis le 12 juin 2026 — et c'est normal. L'Assemblée a suspendu ses travaux ce jour-là, puis a été dissoute le 27 août. Il n'y aura pas de nouvelle activité parlementaire avant la rentrée de la nouvelle Assemblée, le 17 novembre 2026. Ce qui suit est le dernier état des travaux de la 43<sup>e</sup> législature."}</div>`
    : '';

  // Regroupé PAR JOUR : une même date revenait jusqu'à huit fois de suite, ce
  // qui noyait le contenu sous des en-têtes répétés. Un bloc par journée, avec
  // tous ses événements en dessous.
  const parJour = [];
  for(const n of visible){
    const dernier = parJour[parJour.length - 1];
    if(dernier && dernier.date === n.date) dernier.items.push(n);
    else parJour.push({ date: n.date, label: isEn ? (n.labelEn||n.label) : n.label, items: [n] });
  }

  document.getElementById('newsList').innerHTML = avisDissolution + parJour.map(j => `
    <div class="news-item">
      <div class="news-date">${j.label}</div>
      <div class="news-body">${j.items.map(n => `<p>${isEn ? (n.textEn||n.text) : n.text}</p>`).join('')}</div>
    </div>
  `).join('') + (hasMore ? `<button class="bill-more" style="margin-top:14px; border:none; cursor:pointer;" onclick="loadMoreNews()">${moreBtn}</button>` : `<div class="no-results">${noMore}</div>`);
}

/* ---------------- DERNIÈRES MOTIONS (accueil) ----------------
   Copie de DossierOntario et DQ (20 nov. 2026) : 5 motions, puis « 5 de plus ». Texte du registre
   des votes, tel quel (anglais seulement). Le résultat est celui que l'Assemblée publie (result). */
let motionsShown = 5;
function renderMotions(){
  const zone = document.getElementById('motionsList');
  if(!zone || !motions.length) return;
  const isEn = currentLang === 'en';
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const date = (d) => new Date(d + 'T12:00:00').toLocaleDateString(isEn ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long', year: 'numeric' });
  const ligne = (m) => {
    const t = m.totals || {}, p = t.pour ?? 0, c = t.contre ?? 0;
    const ok = m.result === 'adopte', non = m.result === 'rejete';
    const res = ok ? (isEn ? 'Carried' : 'Adoptée') : non ? (isEn ? 'Defeated' : 'Rejetée') : '';
    const etape = isEn ? m.stage : (m.stageFr || m.stage);
    return `<li class="motion-ligne">
      ${etape ? `<span class="motion-etape">${esc(etape)}</span>` : ''}
      <p class="motion-texte">${esc(m.subject)}</p>
      <p class="motion-meta">${res ? `<span class="motion-res ${ok ? 'motion-adoptee' : 'motion-rejetee'}">${res}</span>` : ''}
        ${isEn ? `${p} for, ${c} against` : `${p} pour, ${c} contre`} · ${date(m.date)}
        · <a href="${esc(m.url)}" target="_blank" rel="noopener">${isEn ? 'Official record ↗' : 'Registre officiel ↗'}</a></p></li>`;
  };
  zone.innerHTML = (isEn ? '' : '<p class="motion-langue">Le texte des motions est publié en anglais seulement.</p>') +
    `<ul class="motions-liste">${motions.slice(0, motionsShown).map(ligne).join('')}</ul>` +
    (motionsShown < motions.length ? `<button class="bill-more motions-plus" data-mesure="sk-motions-plus" style="margin-top:14px; border:none; cursor:pointer;" onclick="motionsShown += 5; renderMotions();">${isEn ? '5 more ↓' : '5 de plus ↓'}</button>` : '');
}

function loadMoreNews(){
  newsShown += NEWS_STEP;
  renderNews();
  renderMotions();
}

function toggleRoadmapRecap(id){
  const el = document.getElementById(id);
  const hint = document.getElementById('hint-'+id);
  const isOpen = el.classList.toggle('open');
  hint.textContent = isOpen ? '−' : '+';
}

// Vraies pétitions électroniques ouvertes pour signature — assnat.qc.ca
// Confirmées deux fois : une première fois par un fetch direct, une seconde fois
// indépendamment par l'utilisateur qui les a copiées depuis son propre navigateur.




function daysBetween(a,b){ return Math.round((new Date(b)-new Date(a))/86400000); }

let petitionsShown = 3;

function renderPetitions(targetId){
  targetId = targetId || 'petitionsList';
  const el = document.getElementById(targetId);
  // Son conteneur est passé en paramètre, donc aucune garde automatique ne pouvait le couvrir :
  // sur /ministres ou /votes, il n'existe pas.
  if(!el) return;
  const isEn = currentLang === 'en';
  // DISSOLUTION : le Règlement de l'Assemblée interdit de signer une pétition
  // électronique quand l'Assemblée est dissoute — il n'y a donc AUCUNE pétition
  // ouverte. On n'affiche pas les anciennes : elles ne sont plus signables, et
  // les montrer avec un bouton « signer » enverrait les gens vers un mur.
  // (Le scraper hebdo garde ses données de la veille ; c'est l'affichage qui
  // tranche, comme pour les projets de loi morts au feuilleton.)
  if(typeof ASSEMBLY !== 'undefined' && ASSEMBLY.dissolved){
    const msg = isEn
      ? "No petition can be signed right now. The National Assembly's rules prohibit signing an e-petition while the Assembly is dissolved — which has been the case since August 27, 2026. Petitions reopen once the new Assembly convenes, on November 17, 2026."
      : "Aucune pétition ne peut être signée en ce moment. Le Règlement de l'Assemblée interdit de signer une pétition électronique pendant que l'Assemblée est dissoute — c'est le cas depuis le 27 août 2026. Les pétitions rouvriront à la rentrée de la nouvelle Assemblée, le 17 novembre 2026.";
    const lien = isEn ? "See the official notice on assnat.qc.ca →" : "Voir l'avis officiel sur assnat.qc.ca →";
    const url = isEn
      ? "https://www.assnat.qc.ca/en/exprimez-votre-opinion/petition/signer-petition/index.html"
      : "https://www.assnat.qc.ca/fr/exprimez-votre-opinion/petition/signer-petition/index.html";
    el.innerHTML = `<div class="no-results">${msg}</div>
    <a class="bill-more" href="${url}" target="_blank" rel="noopener" style="display:inline-block; margin-top:12px;">${lien}</a>`;
    return;
  }
  if(petitions.length === 0){
    // Saskatchewan : pas de pétition électronique. Les pétitions se signent sur papier, avec
    // signatures originales, et un·e député·e les dépose ; le procès-verbal en reprend la
    // demande, sans le nombre de signatures (guide pratique de l'Assemblée, oct. 2024).
    const emptyMsg = isEn
      ? "In Saskatchewan, petitions are signed on paper only — the Assembly does not accept electronic petitions. An MLA presents them in the House, and the official minutes record what each petition asks for, but not how many people signed. That is why there is no list of petitions to sign here."
      : "En Saskatchewan, les pétitions se signent sur papier seulement : l'Assemblée n'accepte pas de pétition électronique. Un·e député·e les dépose en Chambre, et le procès-verbal note ce que chacune demande, mais pas combien de personnes l'ont signée. C'est pourquoi il n'y a pas ici de liste de pétitions à signer.";
    const emptyLinkText = isEn ? "The Legislative Assembly's guide to petitions →" : "Le guide des pétitions de l'Assemblée législative →";
    const emptyUrl = "https://www.legassembly.sk.ca/media/xq4ddcwt/practical-guide-to-petitions-october-2024-v10.pdf";
    el.innerHTML = `<div class="no-results">${emptyMsg}</div>
    <a class="bill-more" href="${emptyUrl}" target="_blank" rel="noopener" style="display:inline-block; margin-top:12px;">${emptyLinkText}</a>`;
    return;
  }
  const sponsorLabel = isEn ? "Presenting MLA" : "Député·e qui la dépose";
  const openLabel = isEn ? "Open from" : "Ouverte du";
  const toLabel = isEn ? "to" : "au";
  const signatureLabel = isEn ? "signature" : "signature";
  const viewSignLabel = isEn ? "See it on legassembly.sk.ca →" : "La voir sur legassembly.sk.ca →";
  const moreLabel = isEn ? "+ Show 3 more" : "+ Voir 3 de plus";
  const sorted = petitions.slice().sort((a,b)=>b.count-a.count);
  const list = sorted.slice(0, petitionsShown);
  const hasMore = petitionsShown < sorted.length;
  el.innerHTML = list.map(p=>{
    const total = daysBetween(p.start,p.end);
    const elapsed = Math.min(total, daysBetween(p.start, newsAnchor));
    const pct = Math.max(4, Math.min(100, Math.round(elapsed/total*100)));
    const title = isEn ? (p.titleEn||p.title) : p.title;
    const url = isEn ? (p.urlEn||p.url) : p.url;
    const localeCount = p.count.toLocaleString(isEn ? 'en-CA' : 'fr-CA');
    return `
    <div class="petition-card">
      <h3>${title}</h3>
      <div class="petition-meta">
        <span>${sponsorLabel} : <b>${p.sponsor}</b></span>
        <span>${openLabel} <b>${p.start}</b> ${toLabel} <b>${p.end}</b></span>
      </div>
      <div class="petition-progress"><div class="fill" style="width:${pct}%"></div></div>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="petition-count">${localeCount} ${signatureLabel}${p.count>1?'s':''}</span>
        <a class="bill-more" href="${url}" target="_blank" rel="noopener">${viewSignLabel}</a>
      </div>
    </div>
  `;}).join('') + (hasMore ? `<button class="bill-more" style="margin-top:6px; border:none; cursor:pointer;" onclick="loadMorePetitions('${targetId}')">${moreLabel}</button>` : '');
}

function loadMorePetitions(targetId){
  petitionsShown += 3;
  renderPetitions(targetId);
}

function renderApercuPetitions(){
  renderPetitions('apercuPetitions');
}

function norm(s){
  return (s||'')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[-–—']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Partager la fiche d'un·e élu·e (30 oct. 2026, comme sur DossierQuébec et DossierCanada) : un clic
// copie un court résumé (rôle, circonscription, parti, présence aux votes nominatifs, projets de loi
// parrainés) et le lien lisible (?elu=carla-beck), qui rouvre la page avec ce nom dans la recherche.
const ICONE_PARTAGE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor"><circle cx="18" cy="5" r="3.2"/><circle cx="6" cy="12" r="3.2"/><circle cx="18" cy="19" r="3.2"/><path d="M8.6 10.7l6.8-3.9 1 1.7-6.8 3.9zM8.6 13.3l1-1.7 6.8 3.9-1 1.7z"/></svg>';
const partageBouton = (nom) => `<button class="part-btn" type="button" title="${currentLang === 'en' ? 'Share' : 'Partager'}" aria-label="${currentLang === 'en' ? 'Share the profile of' : 'Partager la fiche de'} ${nom.replace(/"/g, '&quot;')}" onclick="event.stopPropagation(); ouvrirPartageElu(this, '${nom.replace(/'/g, "\\'").replace(/"/g, '&quot;')}')">${ICONE_PARTAGE}</button>`;
// Le « W » : la page Wikipédia de la personne dans la langue de la page (l'autre langue sinon),
// quand une page sûre existe (scrapers/wikipedia.js) ; sinon rien.
const wikiBouton = (nom) => {
  const w = resolveDepute(nom)?.wiki;
  const url = w && (currentLang === 'en' ? (w.en || w.fr) : (w.fr || w.en));
  return url ? `<a class="wiki-btn" href="${url}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Wikipédia" aria-label="${currentLang === 'en' ? 'Wikipedia page of' : 'Page Wikipédia de'} ${nom.replace(/"/g, '&quot;')}">W</a>` : '';
};
function resumeElu(nom, isEn){
  const dep = resolveDepute(nom);
  const ministre = ministers.find((m) => m.name === nom);
  const role = ministre ? (isEn ? (ministre.roleEn || ministre.role) : ministre.role) : '';
  const president = presidingRoleNote(nom, isEn);
  const att = dep && !president ? attendanceForAssnatId(dep.assnatId) : null;
  const parraines = billsSponsoredBy(nom);
  const lois = parraines.filter((b) => b.status === 'sanctionne').length;
  const parti = ministre?.party || dep?.party;
  const tete = [
    role ? `${nom}, ${role},` : `${nom},`,
    dep ? (isEn ? `MLA for ${dep.riding}` : `député·e de ${dep.riding}`) : '',
    parti ? `(${parti})` : '',
  ].filter(Boolean).join(' ');
  const faits = [
    att ? (isEn ? `Recorded-vote attendance: ${att.rate}%` : `Présence aux votes nominatifs : ${att.rate} %`) : '',
    isEn ? `Bills sponsored: ${parraines.length}${lois ? `, ${lois} became law` : ''}` : `Projets de loi parrainés : ${parraines.length}${lois ? `, dont ${lois} devenus lois` : ''}`,
  ].filter(Boolean).join(' · ');
  return `${tete}. ${faits}.`;
}
// « Carla Beck » → « carla-beck ».
const slugElu = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s*\([^)]*\)\s*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// Un clic copie le résumé et le lien, sans menu ; ✓ le confirme 1,5 s.
function ouvrirPartageElu(bouton, nom){
  const isEn = currentLang === 'en';
  const lien = `https://dossiersaskatchewan.ca/ministres?elu=${slugElu(nom)}${isEn ? '&lang=en' : ''}`;
  const texte = `${resumeElu(nom, isEn)} ${lien}`;
  const fait = () => {
    const avant = bouton.innerHTML;
    bouton.textContent = '✓';
    bouton.title = isEn ? 'Copied' : 'Copié';
    setTimeout(() => { bouton.innerHTML = avant; bouton.title = isEn ? 'Share' : 'Partager'; }, 1500);
  };
  (navigator.clipboard ? navigator.clipboard.writeText(texte) : Promise.reject()).then(fait).catch(() => window.prompt(isEn ? 'Copy:' : 'Copiez :', texte));
}
window.ouvrirPartageElu = ouvrirPartageElu;
// Le lien partagé : /ministres?elu=carla-beck remplit la recherche une fois les données arrivées.
document.addEventListener('DOMContentLoaded', () => {
  const demande = new URLSearchParams(location.search).get('elu');
  if(!demande) return;
  let essais = 0;
  const remplir = () => {
    const champ = document.getElementById('searchMinistres');
    if(champ && ministers.length && deputes.length){
      const vrai = [...ministers.map((m) => m.name), ...deputes.map((d) => d.name)].find((n) => slugElu(n) === slugElu(demande));
      const nom = vrai ? vrai.replace(/\s*\([^)]*\)\s*$/, '') : demande;
      champ.value = nom; champ.dispatchEvent(new Event('input', { bubbles: true })); champ.scrollIntoView({ block: 'center' }); return; }
    if(++essais < 40) setTimeout(remplir, 250);
  };
  remplir();
});

function renderDeputes(filter){
  if(!document.getElementById('deputesList')) return;   // vue absente de cette page
  // En mode trié (voir toggleMinistresSort), renderMinistres() affiche tout le
  // monde (ministres + reste de l'Assemblée) fusionné dans une seule liste —
  // cette grille-ci reste donc vide et n'a rien à faire.
  if(ministresSortMode){
    { const _e = document.getElementById('deputesList'); if(_e) _e.innerHTML = ''; }
    return;
  }
  const f = norm(filter);
  const ministerNames = new Set(ministers.map(m => norm(m.name.replace(/\s*\([^)]*\)\s*/g,''))));
  const list = deputes.filter(d => !ministerNames.has(norm(d.name)) && (!partyFilter || d.party===partyFilter) && (!f ||
    norm(d.name).includes(f) ||
    norm(d.riding).includes(f) ||
    norm(d.region).includes(f)
  ));
  const el = document.getElementById('deputesList');
  if(list.length === 0){
    el.innerHTML = `<div class="no-results">${currentLang==='en' ? 'No results for this search.' : 'Aucun résultat pour cette recherche.'}</div>`;
    return;
  }
  const isEn = currentLang === 'en';
  // Refonte brutaliste : tableau GROUPÉ PAR PARTI (bandeau pleine largeur aux
  // couleurs du parti), au lieu de la grille de cartes — mêmes données, mêmes
  // boutons Suivre (followedDeputes), même courriel.
  const partyOrder = seats.map(s=>s.party);
  const groups = partyOrder
    .map(p => ({ party:p, seat: seats.find(s=>s.party===p), members: list.filter(d=>d.party===p)
      // Le ou les chefs en tête de leur parti, comme sur DossierQuébec, puis par ordre alphabétique.
      .sort((a, b) => ((CHEFS_OPPOSITION.indexOf(a.name) + 1 || 99) - (CHEFS_OPPOSITION.indexOf(b.name) + 1 || 99)) || a.name.localeCompare(b.name, 'fr')) }))
    .filter(g => g.members.length);
  const nameLabel = isEn ? 'Name' : 'Nom';
  const ridingLabel = isEn ? 'Riding — region' : 'Circonscription — région';
  const followColLabel = isEn ? 'Follow' : 'Suivre';
  const seatWord = isEn ? 'shown' : 'affiché·e·s';
  el.innerHTML = `<div class="dep-table">
    <div class="dep-table-head"><span>${nameLabel}</span><span>${ridingLabel}</span><span>${followColLabel}</span></div>
    ${groups.map(g => {
      const label = isEn ? (g.seat.labelEn||g.seat.label) : g.seat.label;
      return `
      <div class="dep-group-banner" style="background:${partyColors[g.party]}; color:${partyText(g.party)}">
        <span class="dep-group-name">${label}</span>
        <span class="dep-group-count">${g.members.length} ${seatWord}</span>
      </div>
      ${g.members.map(d => {
        const email = findDeputeEmail(d.name);
        const mailHref = email ? 'mailto:'+email : deputesDirectoryUrl;
        const mailText = email ? email : (isEn ? 'Contact details on legassembly.sk.ca' : 'Coordonnées sur legassembly.sk.ca');
        const followKey = d.name + '|' + d.riding;
        const isFollowed = !!followedDeputes[followKey];
        const att = attendanceForAssnatId(d.assnatId);
        const presidingNote = presidingRoleNote(d.name, isEn);
        const attNote = presidingNote ? presidingNote : att
          ? ligneLegislatures(d.name, d, att, isEn)
          : (isEn ? 'attendance: n/a' : 'présence : n/d');
        return `
        <div class="dep-row">
          <div>
            <div class="dep-name">${CHEFS_OPPOSITION.includes(d.name) ? `<a href="/deputes/${slugMinistre(d.name)}${paramLangue(true)}">${d.name}</a>` : d.name}</div>
            <a class="dep-mail" href="${mailHref}" ${email ? '' : 'target="_blank" rel="noopener"'}>✉ ${mailText}</a>
          </div>
          <div>
            <div class="dep-riding">${d.riding} — ${d.region}</div>
            <div class="dep-att">${attNote}</div>
          </div>
          <div class="dep-actions">${partageBouton(d.name)}${wikiBouton(d.name)}
          <button class="follow-btn dep-follow ${isFollowed?'on':''}" onclick="toggleFollowDepute('${followKey.replace(/'/g,"\\'")}')">${isFollowed ? t('btn.following') : t('btn.follow')}</button></div>
        </div>`;
      }).join('')}`;
    }).join('')}
  </div>`;
}

// Carte unifiée pour la vue combinée (ministres + reste de l'Assemblée sur un
// seul pied d'égalité, voir toggleMinistresSort) — même info qu'avant, juste
// réunie dans un seul type de carte puisque le classement mélange les deux
// groupes plutôt que de garder la priorité "Conseil des ministres" en premier.
function personCard(p){
  const isEn = currentLang === 'en';
  const isMin = p.type === 'minister';
  const name = isMin ? p.m.name : p.d.name;
  // Dans la vue combinée (classement par présence), on affiche circonscription
  // — région pour tout le monde, ministres compris, pour rester cohérent sur
  // un même pied d'égalité plutôt que de garder le titre de portefeuille.
  const minDep = isMin && p.combined ? resolveDepute(name) : null;
  const subtitle = isMin
    ? (p.combined ? (minDep ? `${minDep.riding} — ${minDep.region}` : '') : (isEn ? (p.m.roleEn||p.m.role) : p.m.role))
    : `${p.d.riding} — ${p.d.region}`;
  const party = isMin ? p.m.party : p.d.party;
  const email = findDeputeEmail(name);
  const mailHref = email ? 'mailto:'+email : deputesDirectoryUrl;
  const mailTitle = email ? email : (isEn ? 'Find the contact details on legassembly.sk.ca' : 'Trouver les coordonnées sur legassembly.sk.ca');
  const followKey = isMin ? name : (p.d.name + '|' + p.d.riding);
  const isFollowed = isMin ? !!followed[name] : !!followedDeputes[followKey];
  const followOnclick = isMin
    ? `toggleFollow('${name.replace(/'/g,"\\'")}')`
    : `toggleFollowDepute('${followKey.replace(/'/g,"\\'")}')`;
  const presidingNote = presidingRoleNote(name, isEn);
  const attNote = presidingNote ? presidingNote : p.att
    ? (isEn ? `attendance: ${p.att.rate}% (${p.att.participated}/${p.att.total})` : `présence : ${p.att.rate} % (${p.att.participated}/${p.att.total})`)
    : (isEn ? 'attendance: not available' : 'présence : non disponible');
  const attTitle = presidingNote
    ? (isEn ? 'The Speaker presides over the debates (nothing to do with the Premier). To stay neutral, the Speaker votes only to break a tie — so the absence of votes does not mean the Speaker was absent.' : 'Le président de l\'Assemblée dirige les débats (rien à voir avec le premier ministre). Par neutralité, il ne vote que pour départager une égalité — l\'absence de vote ne veut donc pas dire qu\'il était absent.')
    : isEn
    ? 'Share of the recorded divisions of the 30th Legislature in which this MLA\'s name appears (for or against), counted from their first recorded vote. Recorded divisions are rare: most bills pass by voice vote, with no names. It is an indication, not an attendance record.'
    : "Part des votes nominatifs de la 30e législature où le nom de cette personne figure (pour ou contre), comptée depuis son premier vote. Les votes nominatifs sont rares : la plupart des projets passent de vive voix, sans noms. C'est une indication, pas un registre de présence.";
  // Carte au format de la maquette (Ministres.dc.html) : badge parti + Suivre
  // en tête, nom 800 uppercase, portefeuille bleu, puis les faits en rangées
  // étiquette/valeur (circonscription, présence, PL parrainés) et le courriel.
  const dep = isMin ? resolveDepute(name) : p.d;
  const riding = dep ? dep.riding : (isEn ? 'n/a' : 'n/d');
  const presidingShort = presidingNote ? '—' : null;
  const attShort = presidingShort ? presidingShort : (p.att ? pastillePresence(p.att.rate, isEn) : (isEn ? 'n/a' : 'n/d'));
  const labels = isEn
    ? { riding:'Riding', att:'Vote attendance', bills:'Bills sponsored' }
    : { riding:'Circonscription', att:'Présence votes', bills:'PL parrainés' };
  return `
    <div class="m-card">
      <div class="m-card-top">
        <div class="m-top-row">
          <span class="depute-party" style="background:${partyColors[party]}; color:${partyText(party)}">${party}</span>
          <span class="m-actions">${partageBouton(name)}${wikiBouton(name)}</span>
          <button class="follow-btn ${isFollowed?'on':''}" onclick="${followOnclick}">${isFollowed ? t('btn.following') : t('btn.follow')}</button>
        </div>
        <div class="m-name">${isMin ? `<a href="/ministres/${slugMinistre(name)}${paramLangue(true)}">${name}</a>` : name}</div>
        <div class="m-portfolio">${subtitle}</div>
      </div>
      <div class="m-card-bottom">
        <div class="m-row"><span class="m-label">${labels.riding}</span><span class="m-val">${riding}</span></div>
        <div title="${presidingNote ? attTitle : (isEn ? 'Attendance: share of recorded votes taken part in. Bills: bills sponsored.' : 'Présence : part des votes nominaux où la personne a voté. PL : projets de loi parrainés.')}">${pastillesLegislatures(name, dep, p.att, presidingShort, isEn)}</div>
        <a class="m-mail" href="${mailHref}" ${email ? '' : 'target="_blank" rel="noopener"'} onclick="event.stopPropagation()" title="${mailTitle}">✉ ${email ? email : (isEn ? 'Contact details on legassembly.sk.ca' : 'Coordonnées sur legassembly.sk.ca')}</a>
      </div>
    </div>
  `;
}

function renderHemicycle(){
  if(!document.getElementById('compoBar')) return;   // vue absente de cette page
  // Refonte brutaliste : la composition est une barre empilée bordée (segments
  // proportionnels aux sièges, séparés par des bordures noires) + légende à
  // carrés — mêmes données réelles `seats` que l'ancien hémicycle SVG.
  const bar = document.getElementById('compoBar');
  const legend = document.getElementById('hemicycleLegend');
  if(!bar || !legend) return;
  const total = seats.reduce((a,s)=>a+s.n,0);
  const isEn = currentLang === 'en';
  bar.innerHTML = seats.map((s,i)=>
    `<div class="compo-seg" title="${(isEn ? (s.labelEn||s.label) : s.label)} — ${s.n}" style="width:${(s.n/total*100).toFixed(2)}%; background:${partyColors[s.party] || '#999'};${i>0 ? ' border-left:3px solid var(--ink);' : ''}"></div>`
  ).join('');
  // Légende en ACRONYMES (le nom complet reste au survol des segments).
  legend.innerHTML = seats.map(s=>`
    <div class="compo-row" title="${isEn ? (s.labelEn||s.label) : s.label}"><span class="compo-swatch" style="background:${partyColors[s.party]}"></span>${s.party} — <b>${s.n}</b></div>
  `).join('');
}

let ministresSortMode = null; // null (ordre par défaut) | 'desc' (+ actif) | 'asc' (- actif)
function toggleMinistresSort(){
  ministresSortMode = ministresSortMode === null ? 'desc' : (ministresSortMode === 'desc' ? 'asc' : null);
  updateMinistresSortLabel();
  renderMinistres(document.getElementById('searchMinistres')?.value);
  renderDeputes(document.getElementById('searchMinistres')?.value);
}
function updateMinistresSortLabel(){
  if(!document.getElementById('ministresSortToggle')) return;   // vue absente de cette page
  const btn = document.getElementById('ministresSortToggle');
  if(!btn) return;
  const isEn = currentLang === 'en';
  if(ministresSortMode === 'desc') btn.textContent = isEn ? '↓ Most active first' : '↓ + actif d\'abord';
  else if(ministresSortMode === 'asc') btn.textContent = isEn ? '↑ Least active first' : '↑ - actif d\'abord';
  else btn.textContent = isEn ? 'Sort: default order' : 'Trier : ordre par défaut';
}

function sortByAttendance(list, dir){
  // La présidence et les 3 vice-présidences (voir presidingRoles) ont parfois
  // un vrai pourcentage très bas (ex. un vice-président qui vote rarement en
  // dehors de ses rares remplacements), pas juste `null` — les exclure du
  // classement seulement quand `att` est absent laissait ces personnes-là
  // se glisser dans le tri normal, tandis que celles à 0 vote (att=null)
  // étaient poussées « à la fin » peu importe la direction : en ordre
  // ascendant, ça les faisait atterrir à la position des PLUS actif·ves.
  // Il faut exclure les 4 rôles de présidence du classement au complet, pas
  // seulement selon qu'ils ont ou non une donnée calculable.
  return list.slice().sort((a,b)=>{
    const nameA = a.type === 'minister' ? a.m.name : a.d.name;
    const nameB = b.type === 'minister' ? b.m.name : b.d.name;
    const excludedA = !!presidingRoleNote(nameA, false);
    const excludedB = !!presidingRoleNote(nameB, false);
    if(excludedA && excludedB) return 0;
    if(excludedA) return 1; // toujours en dernier, peu importe la direction
    if(excludedB) return -1;
    const ra = a.att ? a.att.rate : null;
    const rb = b.att ? b.att.rate : null;
    if(ra === null && rb === null) return 0;
    if(ra === null) return 1; // pas de donnée : toujours en dernier, peu importe la direction
    if(rb === null) return -1;
    return dir === 'desc' ? rb - ra : ra - rb;
  });
}

function renderMinistres(filter){
  if(!document.getElementById('ministresGrid')) return;   // vue absente de cette page
  const grid = document.getElementById('ministresGrid');
  const isEn = currentLang === 'en';
  // (le compteur de l accueil vient de stats.json : voir chargerDonnees. Cette vue ne le
  //  porte plus, et l ecrire ici plantait sur /ministres.)

  if(ministresSortMode){
    // Vue combinée : plus de priorité "Conseil des ministres" — tout le monde
    // (ministres + reste de l'Assemblée) sur un même pied d'égalité, classé
    // par présence. Voir toggleMinistresSort().
    { const _e = document.getElementById('ministresTitle'); if(_e) _e.style.display = 'none'; }
    { const _e = document.getElementById('deputesTitle'); if(_e) _e.style.display = 'none'; }
    { const _e = document.getElementById('deputesInfoBox'); if(_e) _e.style.display = 'none'; }
    const combinedTitle = document.getElementById('combinedTitle');
    combinedTitle.style.display = '';

    const f = norm(filter);
    const minList = ministers
      .filter(m => (!partyFilter || m.party===partyFilter) && (!f || norm(m.name).includes(f) || norm(m.role).includes(f) || norm(m.roleEn||'').includes(f)))
      .map(m => ({ type:'minister', m, att: computeAttendance(m.name), combined: true }));
    const ministerNames = new Set(ministers.map(m => norm(m.name.replace(/\s*\([^)]*\)\s*/g,''))));
    const depList = deputes
      .filter(d => !ministerNames.has(norm(d.name)) && (!partyFilter || d.party===partyFilter) && (!f ||
        norm(d.name).includes(f) || norm(d.riding).includes(f) || norm(d.region).includes(f)))
      .map(d => ({ type:'depute', d, att: attendanceForAssnatId(d.assnatId) }));
    const combined = sortByAttendance([...minList, ...depList], ministresSortMode);

    combinedTitle.textContent = isEn
      ? `All elected members — sorted by attendance (${combined.length} shown)`
      : `Tou·te·s les élu·e·s — triés par présence (${combined.length} affiché·e·s)`;
    grid.innerHTML = combined.length
      ? combined.map(personCard).join('')
      : `<div class="no-results">${isEn ? 'No results for this search.' : 'Aucun résultat pour cette recherche.'}</div>`;
    return;
  }

  // Ordre par défaut : Conseil des ministres seulement dans cette grille (rang
  // de cabinet), le reste de l'Assemblée s'affiche séparément via renderDeputes().
  { const _e = document.getElementById('ministresTitle'); if(_e) _e.style.display = ''; }
  { const _e = document.getElementById('deputesTitle'); if(_e) _e.style.display = ''; }
  { const _e = document.getElementById('deputesInfoBox'); if(_e) _e.style.display = ''; }
  { const _e = document.getElementById('combinedTitle'); if(_e) _e.style.display = 'none'; }

  const f = norm(filter);
  const list = ministers.filter(m => (!partyFilter || m.party===partyFilter) && (!f || norm(m.name).includes(f) || norm(m.role).includes(f) || norm(m.roleEn||'').includes(f)));
  grid.innerHTML = list.map(m => personCard({ type:'minister', m, att: computeAttendance(m.name) })).join('');
  { const _e = document.getElementById('ministresCount'); if(_e) _e.textContent = ministers.length; }
}

// Comparateur de deux ministres (voir onglet 5, item réglé une fois la
// présence réelle disponible). Pas de ligne "postes précédents" — cet item a
// été volontairement écarté (LinkedIn et les bios officielles couvrent déjà
// ça), donc pas de donnée inventée ici pour remplir cette case.
function renderComparateurSelects(){
  if(!document.getElementById('compareA')) return;   // vue absente de cette page
  const selA = document.getElementById('compareA');
  const selB = document.getElementById('compareB');
  if(!selA || !selB) return;
  const isEn = currentLang === 'en';
  const placeholder = isEn ? '— Choose a minister —' : '— Choisir un ministre —';
  const options = `<option value="">${placeholder}</option>` + ministers.map(m => `<option value="${m.name.replace(/"/g,'&quot;')}">${m.name}</option>`).join('');
  const prevA = selA.value, prevB = selB.value;
  selA.innerHTML = options;
  selB.innerHTML = options;
  if([...selA.options].some(o=>o.value===prevA)) selA.value = prevA;
  if([...selB.options].some(o=>o.value===prevB)) selB.value = prevB;
}

function billsSponsoredBy(ministerName){
  const bareName = norm(ministerName.replace(/\s*\([^)]*\)\s*/g, ''));
  const memeNom = bills.filter(b => b.sponsor && norm(b.sponsor) === bareName);
  // Homonymes (les deux Eric Girard) : le nom du parrain ne suffit pas, il faut que son rôle
  // (« Ministre des Finances », jeu billsParrains) soit un rôle de CETTE personne. Sans rôle pour
  // trancher, on n'attribue rien plutôt que de prêter les lois de l'un à l'autre.
  const homonymes = deputes.filter(d => norm(d.name) === bareName).length > 1
    || ministers.some(m => m.name !== ministerName && norm(m.name.replace(/\s*\([^)]*\)\s*/g, '')) === bareName);
  if(!homonymes) return memeNom;
  const fiche = ministers.find(m => m.name === ministerName);
  const roles = fiche ? String(fiche.role || '').split('·').map(r => norm(r)).filter(Boolean) : [];
  return memeNom.filter(b => b.role && roles.includes(norm(b.role)));
}

function renderComparateurTable(){
  if(!document.getElementById('comparateurTable')) return;   // vue absente de cette page
  const container = document.getElementById('comparateurTable');
  if(!container) return;
  const isEn = currentLang === 'en';
  const nameA = document.getElementById('compareA')?.value;
  const nameB = document.getElementById('compareB')?.value;
  if(!nameA || !nameB){
    // Placeholder tant que les deux ministres ne sont pas choisis
    container.innerHTML = `<div class="compare-placeholder">
      <div class="cp-cols">
        <div class="cp-col ${nameA ? 'filled' : ''}"><span class="cp-slot">A</span><span class="cp-txt">${nameA ? nameA : (isEn ? 'Pick a first minister' : 'Choisissez un premier ministre')}</span></div>
        <div class="cp-vs">VS</div>
        <div class="cp-col ${nameB ? 'filled' : ''}"><span class="cp-slot">B</span><span class="cp-txt">${nameB ? nameB : (isEn ? 'Pick a second minister' : 'Choisissez un second ministre')}</span></div>
      </div>
      <div class="cp-hint">${isEn ? 'Portfolio · party · riding · vote attendance · bills sponsored — side by side.' : 'Portefeuille · parti · circonscription · présence votes · PL parrainés — côte à côte.'}</div>
    </div>`;
    return;
  }
  const mA = ministers.find(m => m.name === nameA);
  const mB = ministers.find(m => m.name === nameB);
  const depA = resolveDepute(nameA);
  const depB = resolveDepute(nameB);
  const presA = presidingRoleNote(nameA, isEn);
  const presB = presidingRoleNote(nameB, isEn);
  const attA = presA ? null : computeAttendance(nameA);
  const attB = presB ? null : computeAttendance(nameB);
  const billsA = billsSponsoredBy(nameA);
  const billsB = billsSponsoredBy(nameB);

  // Valeurs concises comme la maquette (pas de listes de titres qui débordent).
  const attCell = (att, pres) => pres ? '—' : (att ? pastillePresence(att.rate, isEn) : (isEn ? 'n/a' : 'n/d'));
  const rows = [
    [isEn?'Portfolio':'Portefeuille', isEn?(mA.roleEn||mA.role):mA.role, isEn?(mB.roleEn||mB.role):mB.role],
    [isEn?'Party':'Parti', mA.party, mB.party],
    [isEn?'Riding':'Circonscription', depA?depA.riding:'?', depB?depB.riding:'?'],
    [isEn?'Vote attendance':'Présence votes', attCell(attA,presA), attCell(attB,presB)],
    [isEn?'Bills sponsored':'PL parrainés', String(billsA.length), String(billsB.length)],
  ];

  container.innerHTML = `
    <div class="compare-table-wrap"><table class="compare-table">
      <tr><th></th><th>${mA.name}</th><th>${mB.name}</th></tr>
      ${rows.map(([label,a,b]) => `<tr><td>${label}</td><td>${a}</td><td>${b}</td></tr>`).join('')}
    </table></div>
  `;
}

/* ---------- État de l'Assemblée (source de vérité unique) ----------
   L'Assemblée nationale a été DISSOUTE le 27 août 2026 (fin de la 43e
   législature) : élections générales le 5 octobre 2026, nouvelle Assemblée
   convoquée le 17 novembre 2026.
   Conséquences factuelles, appliquées partout via cet objet :
     - tout projet de loi NON sanctionné meurt au feuilleton ;
     - les député·e·s cessent de l'être (ce sont des sortant·e·s / candidat·e·s) ;
     - on ne peut plus « challenger » un projet mort ni interpeller son parrain.
   ➜ Quand la nouvelle législature commencera (17 nov. 2026), remettre
     `dissolved: false` et mettre à jour la ligne « cal.status ». */
const ASSEMBLY = {
  dissolved: false,
  dissolvedOn: null,
  electionOn: null,
  newLegislatureOn: null,
  // À remplir À LA MAIN le soir du 5 octobre : UNE phrase, factuelle, sans
  // adjectif — p. ex. « Le Parti Québécois forme un gouvernement majoritaire
  // (63 sièges). » Vide tant que ce n'est pas officiel : la bande passe au
  // passé toute seule (voir phase), mais n'invente jamais de résultat.
  resultat: '',
  resultatEn: '',
};
// Phase déduite de la DATE LOCALE du visiteur, pour que le site ne dise pas
// « élections le 5 octobre » le matin du 6 sans que personne n'ait à y toucher —
// c'est le moment de trafic maximal, et un site au futur y aurait l'air
// abandonné. Le jour du vote compte encore comme campagne (on vote jusqu'à
// 20 h). Le retour à « legislature » reste MANUEL : dissolved = false le
// 17 novembre, quand la nouvelle Assemblée siège.
ASSEMBLY.phase = (function(){
  if(!ASSEMBLY.dissolved) return 'legislature';
  const d = new Date();
  const local = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  return local > ASSEMBLY.electionOn ? 'entre-deux' : 'campagne';
})();

function statusLabel(s, step){
  const isEn = currentLang === 'en';
  // À la dissolution, tout ce qui n'est pas sanctionné meurt (« mort au feuilleton »
  // dans le jargon de l'Assemblée — gardé dans la bande d'explication et le Lexique,
  // mais PAS sur la pastille : ici on écrit en langage clair).
  // On distingue selon l'étape atteinte, sinon le libellé contredirait les chips
  // d'étapes affichées juste en dessous : 95 des 102 projets n'ont jamais dépassé
  // la présentation, 7 s'étaient rendus à l'adoption du principe.
  if(legislatureFinie() && s !== 'sanctionne'){
    // Appel sans étape (chips de filtre, qui portent sur un statut, pas un projet).
    if(step === undefined || step === null){
      return isEn ? 'Not passed' : 'Non adopté';
    }
    return (step <= 1)
      ? (isEn ? 'Dead on arrival' : 'Mort dans l\'œuf')
      : (isEn ? 'Died along the way' : 'Tombé en cours de route');
  }
  // Saskatchewan : un projet non sanctionné meurt à la fin de sa SESSION (prorogation), pas
  // seulement à la dissolution. Même langage clair, selon l'étape atteinte.
  if(s === 'mort'){
    if(step === undefined || step === null) return isEn ? 'Not passed' : 'Non adopté';
    return (step <= 1)
      ? (isEn ? 'Dead on arrival' : 'Mort dans l\'œuf')
      : (isEn ? 'Died along the way' : 'Tombé en cours de route');
  }
  // Rejeté par un vote de l'Assemblée ; retiré du Feuilleton par décision du président.
  if(s === 'rejete') return isEn ? 'Defeated' : 'Rejeté';
  if(s === 'retire') return isEn ? 'Removed' : 'Retiré';
  if(isEn){
    return s==='sanctionne' ? 'Assented to' : s==='laisse_de_cote' ? 'On ice' : 'Under review';
  }
  return s==='sanctionne' ? 'Sanctionnée' : s==='laisse_de_cote' ? 'Sur la glace' : 'À l\'étude';
}
function statusClass(s){
  if(legislatureFinie() && s !== 'sanctionne') return 'status-mort';
  if(s === 'mort' || s === 'rejete' || s === 'retire') return 'status-mort';
  return s==='sanctionne' ? 'status-sanctionne' : s==='laisse_de_cote' ? 'status-glace' : 'status-encours';
}

// Fait correspondre le nom du parrain (format "Prénom Nom", voir build-frontend-data.js)
// avec les listes ministers/deputes déjà présentes sur la page, pour afficher son parti.
// Retourne null si aucune correspondance fiable n'est trouvée (jamais de supposition).
function sponsorParty(sponsorName){
  if(!sponsorName) return null;
  const target = norm(sponsorName);
  const minister = ministers.find(m => norm(m.name.replace(/\s*\([^)]*\)\s*/g,'')) === target);
  if(minister) return minister.party;
  const depute = deputes.find(d => norm(d.name) === target);
  return depute ? depute.party : null;
}

// Parti du parrain, calculé UNE SEULE FOIS par projet et mis en cache.
// ⚠️ Ne pas appeler sponsorParty() dans le filtre de recherche : mesuré à 7,1 ms
// pour les 143 projets, soit près de trois fois le coût total d'une frappe
// (2,5 ms). Invisible sur un ordinateur, sensible sur un téléphone lent.
// On stocke le sigle ET le nom complet, pour que « CAQ » comme « coalition
// avenir québec » trouvent la même chose.
let _partiParProjet = null;
function partiDuProjet(b){
  if(!_partiParProjet){
    _partiParProjet = new Map();
    // ⚠️ Le nom complet vient de `seats`, PAS de `deputes` : le champ partyFull
    // existe bien dans data/deputes.json mais l'injection ne le reprend pas, et
    // le chercher là donnait silencieusement une chaîne vide — « CAQ » trouvait,
    // « coalition avenir » ne trouvait rien.
    const nomComplet = new Map();
    for(const s of seats) if(s.party && s.label) nomComplet.set(s.party, s.label);
    for(const x of bills){
      const sigle = sponsorParty(x.sponsor);
      _partiParProjet.set(x.id, sigle ? `${sigle} ${nomComplet.get(sigle) || ''}` : '');
    }
  }
  return _partiParProjet.get(b.id) || '';
}

function billCard(b, ctx){
  ctx = ctx || 'full';
  const domId = 'bill-summary-' + ctx + '-' + b.id;
  const isEn = currentLang === 'en';
  const title = isEn ? (b.titleEn||b.title) : b.title;
  const note = isEn ? (b.noteEn||b.note) : b.note;
  // Le résumé n'est plus dans `b` : il arrive au dépliement (voir resumesProjets).
  const url = isEn ? (b.urlEn||b.url) : b.url;
  const billLabel = isEn ? `Bill ${b.num}` : `PL Nº ${b.num}`;
  const sponsorLabel = isEn ? 'Sponsor' : 'Parrain';
  const pourLabel = isEn ? 'yeas' : 'pour';
  const contreLabel = isEn ? 'nays' : 'contre';
  const abstLabel = isEn ? 'abstentions' : 'abstention';
  const srcNote = isEn ? "Summary written from the official title and public documents — not an excerpt of the bill's text." : "Résumé rédigé à partir du titre officiel et des documents publics — pas un extrait du texte de loi.";
  const lastActivityLabel = isEn ? 'Last activity' : 'Dernière activité';
  const lastActivityValue = b.lastActivity ? b.lastActivity : (isEn ? 'not confirmed' : 'non confirmée');
  const presentedOnLabel = isEn ? 'Tracked since' : 'Suivi depuis le';
  const presentedOnValue = b.presentedOn || (isEn ? 'unknown' : 'inconnu');
  const noSponsorLabel = isEn ? 'Not specified' : 'Non précisé';
  const party = sponsorParty(b.sponsor);
  const partyBadge = party ? `<span class="depute-party" style="background:${partyColors[party]}; color:${partyText(party)}">${party}</span>` : '';
  // Badge « 🔥 N demandes » (maquette) quand le projet est challengé — compte
  // AGRÉGÉ public (challengedCache) ; absent tant que le cache n'est pas chargé
  // (renderChallenged re-rend les listes une fois le cache arrivé).
  const chEntry = (challengedCache || []).find(c => Number(c.bill_id) === b.id);
  const hotBadge = chEntry ? `<span class="hot-badge">🔥 ${Number(chEntry.cnt).toLocaleString(isEn ? 'en-CA' : 'fr-CA')} ${isEn ? (Number(chEntry.cnt) > 1 ? 'requests' : 'request') : (Number(chEntry.cnt) > 1 ? 'demandes' : 'demande')}</span>` : '';
  const isFollowed = !!followedBills[b.id];
  // Le suivi (et les alertes courriel) est caché sur les projets sanctionnés :
  // ils sont finaux, ne changeront plus d'étape, donc rien à suivre. Gardé sur
  // les « sur la glace » (laissés de côté) : un projet dormant pourrait être
  // réactivé, auquel cas la personne qui le suit voudra être avertie. Caché aussi
  // pendant une dissolution : tout projet non sanctionné est mort au feuilleton,
  // le suivre promettrait une alerte qui ne viendra jamais.
  const canFollow = loiVivante(b) && (b.status === 'encours' || b.status === 'laisse_de_cote');
  const followBtnId = 'suivre-' + ctx + '-' + b.id;
  const followRow = !canFollow ? '' : `<div class="bill-follow-row">
      <span class="follow-hint">${!currentUser
        ? (isEn ? 'Sign in to follow it — it goes to My file' : 'Connexion requise — il s’ajoute à Mon dossier')
        : (isEn ? 'It goes to My file' : 'Il s’ajoute à Mon dossier')}</span>
      <button class="follow-btn ${isFollowed?'on':''}" id="${followBtnId}" onclick="event.stopPropagation(); ${currentUser ? `toggleFollowBill(${b.id}, '${followBtnId}')` : 'goToAccount()'}">${!currentUser
        ? (isEn ? '🔒 Sign in to follow' : '🔒 Se connecter pour suivre')
        : libelleSuivreLoi(isFollowed, isEn)}</button>
    </div>`;
  // Bouton « Demander une explication » (remplace l'ancien « Suivre » pour les
  // projets de loi — le suivi des personnes reste intact ailleurs). 3 états :
  // déconnecté (mène au compte), à demander, déjà demandé. Voir peutEtreChallenge().
  const isFlagged = !!myFlaggedBills[b.id];
  const canFlag = peutEtreChallenge(b);
  const flagBtnId = 'demand-' + ctx + '-' + b.id;
  // Pendant la dissolution, on ne promet pas un courriel « si ça devient loi » : ça ne peut
  // pas arriver avant la rentrée. On dit ce qui se passe vraiment — la demande est comptée.
  const mailHint = ASSEMBLY.dissolved
    ? (isEn ? 'Recorded and counted — it waits for the new legislature on 17 November'
            : 'Enregistrée et comptée — elle attend la rentrée du 17 novembre')
    // Saskatchewan : pas encore de courriels de campagne (ils passent par l'envoi automatique de
    // DQ, branché sur ses propres tables). On ne promet que ce qui arrive vraiment.
    : (isEn ? 'Recorded and counted — the total is public'
            : 'Enregistrée et comptée — le total est public');
  let flagRow = '';
  if(canFlag){
    let hint, label, onclick = '', title = '';
    if(!currentUser){
      hint = isEn ? 'Sign in — one request per person, no anonymous requests' : 'Connexion requise — une demande par personne, aucune demande anonyme';
      label = isEn ? '🔒 Sign in to challenge' : '🔒 Se connecter pour challenger';
      onclick = "goToAccount()";
    } else if(isFlagged){
      // Déjà challengé → re-cliquer RETIRE le challenge (bascule).
      hint = mailHint; label = isEn ? '✓ Challenged — remove' : '✓ Challengé — retirer';
      title = isEn ? 'Click to remove your challenge' : 'Cliquer pour retirer votre challenge';
      onclick = `toggleChallenge(${b.id}, '${flagBtnId}')`;
    } else {
      hint = mailHint; label = isEn ? 'Ask for an explanation' : 'Demander une explication';
      onclick = `toggleChallenge(${b.id}, '${flagBtnId}')`;
    }
    flagRow = `<div class="bill-follow-row">
      <span class="follow-hint">${hint}</span>
      <button class="follow-btn ${isFlagged?'on':''}" id="${flagBtnId}"${title?` title="${title}"`:''} onclick="event.stopPropagation(); ${onclick}">${label}</button>
    </div>`;
  }
  // Partage du projet : toujours les trois mêmes boutons, 𝕏 / Facebook / copier.
  // Le lien pointe vers /projets-de-loi?pl=NUM, qui ouvre directement CE projet
  // (voir openBillFromQuery).
  //
  // ⚠️ Ne PAS réintroduire navigator.share ici. On avait un bouton « ↗ Partager »
  // unique quand le navigateur supporte le partage natif — mais Chrome et Brave
  // le supportent AUSSI sur Windows, où il ouvre la fenêtre de partage du
  // système : un gros panneau modal pour copier un lien. Sur téléphone c'est
  // naturel, sur ordinateur c'est disproportionné, et on ne peut pas distinguer
  // les deux de façon fiable. Trois boutons visibles font le travail partout.
  const shareCtrls =
      `<button class="bill-share-btn ic" onclick="event.stopPropagation(); shareBill(${b.id}, 'x', event)" aria-label="${isEn ? 'Share on X' : 'Partager sur X'}" data-reseau="x"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.59l5.24 6.93zm-1.29 19.5h2.04L6.49 3.24H4.3z"/></svg></button>`
    + `<button class="bill-share-btn ic" onclick="event.stopPropagation(); shareBill(${b.id}, 'fb', event)" aria-label="${isEn ? 'Share on Facebook' : 'Partager sur Facebook'}" data-reseau="fb"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.6 24V13.1h3.7l.55-4.3H13.6V6.1c0-1.24.35-2.09 2.13-2.09H18V.17A30 30 0 0 0 14.7 0C11.4 0 9.2 2 9.2 5.66v3.14H5.5v4.3h3.7V24z"/></svg></button>`
    + `<button class="bill-share-btn ic" onclick="event.stopPropagation(); shareBill(${b.id}, 'li', event)" aria-label="${isEn ? 'Share on LinkedIn' : 'Partager sur LinkedIn'}" data-reseau="li"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5.34 7.43a2.47 2.47 0 1 1 0-4.94 2.47 2.47 0 0 1 0 4.94zM7.48 20.45H3.2V9h4.28zM20.45 20.45h-4.26v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H7.94V9h4.1v1.56h.06c.57-1.08 1.96-2.22 4.04-2.22 4.32 0 5.12 2.84 5.12 6.54z"/></svg></button>`
    + `<button class="bill-share-btn ic" onclick="event.stopPropagation(); shareBill(${b.id}, 'reddit', event)" aria-label="${isEn ? 'Share on Reddit' : 'Partager sur Reddit'}" data-reseau="reddit"><svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="11.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="7.6" cy="11" r="1.1" fill="currentColor"/><circle cx="12.4" cy="11" r="1.1" fill="currentColor"/><path d="M7.4 13.7c1.5 1 3.7 1 5.2 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M10 5l1-3.3 3 .8" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="15.3" cy="2.8" r="1.3" fill="currentColor"/></svg></button>`
    + `<button class="bill-share-btn ic" onclick="event.stopPropagation(); shareBill(${b.id}, 'threads', event)" aria-label="${isEn ? 'Share on Threads' : 'Partager sur Threads'}" data-reseau="threads"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.2 11.2c-.4-3-2.3-4.4-5-4.4-2 0-3.5.9-4.3 2.3M16.8 11.3c-2.6-.6-7.3-.5-7.3 2.2 0 2.6 4.6 2.7 6 .3 1-1.6 1.1-4 .6-5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M17 11.4c3.2 1.3 3.6 5 1.2 7.3-2.6 2.5-8.9 2.7-11.7-.9C4 14.7 4.2 7.6 7.3 4.6c2.6-2.6 8.3-2.8 11.2.3 1 1 1.6 2.2 1.9 3.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>`
    + `<button class="bill-share-btn ic" onclick="event.stopPropagation(); shareBill(${b.id}, 'bsky', event)" aria-label="${isEn ? 'Share on Bluesky' : 'Partager sur Bluesky'}" data-reseau="bsky"><svg width="15" height="14" viewBox="0 0 24 22" aria-hidden="true"><path fill="currentColor" d="M12 9.6C10.6 6.9 6.8 1.9 3.6 1.3 1.3.9 1 3 1 4.4c0 1.3.8 6.2 1.3 7.1 1 1.9 3.5 2.4 5.9 2-4 .8-5.6 3-3 5.4 3.6 3.3 5.6-.6 6.8-3.2.1.2 0 0 0 0 1.2 2.6 3.2 6.5 6.8 3.2 2.6-2.4 1-4.6-3-5.4 2.4.4 4.9-.1 5.9-2 .5-.9 1.3-5.8 1.3-7.1 0-1.4-.3-3.5-2.6-3.1-3.2.6-7 5.6-8.4 8.3z"/></svg></button>`
    + `<button class="bill-share-btn ic" onclick="event.stopPropagation(); shareBill(${b.id}, 'copy', event)" aria-label="${isEn ? 'Copy link' : 'Copier le lien'}">⧉</button>`;
  const shareRow = `<div class="bill-share-row">
      <span class="bill-share-label">${isEn ? 'Share:' : 'Partager :'}</span>
      ${shareCtrls}
    </div>${boutonCafe(b, isEn)}`;
  // Les votes ne sont plus affichés sur les cartes de projets de loi — le
  // détail complet (décomptes + qui a voté quoi) vit dans l'onglet Votes.
  return `
    <div class="bill" onclick="toggleBillSummary('${domId}', event)">
      <div class="head">
        <a class="num" href="${adresseProjet(b, true)}" onclick="event.stopPropagation()" title="${isEn ? 'Link to this bill' : 'Lien vers ce projet'}">${billLabel}</a>
        <div class="bill-head-main">
          ${(() => {
            // « En bref » (19 déc. 2026, repris de DossierAlberta) : la phrase claire prend la
            // place du titre sur la carte, le titre officiel passe AU-DESSUS, en petit (23 déc. 2026). Un projet
            // sans phrase garde sa carte d’avant.
            const court = b.enBref && (isEn ? b.enBref.en : b.enBref.fr);
            if (!court) return `<h3>${title}</h3>`;
            // L’Assemblée législative de la Saskatchewan publie en anglais, mais 22 lois ont
            // aussi un titre français officiel : l’étiquette se décide projet par projet.
            // build-frontend-data.js a déjà mis le français officiel dans b.title quand il existe,
            // et dit lequel des deux c’est par le booléen b.titreFrOfficiel.
            const frOff = !isEn && b.titreFrOfficiel;
            const etiq = frOff ? 'Titre officiel :' : (isEn ? 'Official title:' : 'Titre officiel, en anglais :');
            const off = frOff ? b.title : (b.titleEn || b.title);
            return `<p class="sur-titre-officiel"><b>${isEn ? 'Bill' : 'Projet de loi n°'} ${b.num}</b> — ${off}${etiq.includes('en anglais') ? ' <span class="sur-titre-langue">(titre officiel, en anglais)</span>' : ''}</p>`
              + `<h3 class="bill-enbref"><span class="enbref-tag">${isEn ? 'In short' : 'En bref'} · </span>${court}</h3>`;
          })()}
          <div class="meta">${sponsorLabel} : ${b.sponsor || noSponsorLabel} · ${presentedOnLabel} ${presentedOnValue}</div>
          ${(() => {
            // Le RÉSUMÉ EXÉCUTIF (Martin, 30 sept. 2026) : ce que fait le projet, en une phrase,
            // visible sans déplier la carte. Rédigé par IA (scrapers/resumes.js), comme les puces.
            // Avec le « En bref » en tête, ce cadre répéterait la même chose en d’autres mots.
            // Il ne paraît donc que sur les cartes qui n’ont pas de phrase.
            if (b.enBref && (isEn ? b.enBref.en : b.enBref.fr)) return '';
            const r = isEn ? b.resumeExecutifEn : b.resumeExecutif;
            return r ? `<p class="bill-resume-executif">${String(r).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</p>` : '';
          })()}
        </div>
        <div class="bill-head-right">
          ${hotBadge}
          ${aLobby(b) ? `<span class="status-pill lobby-pill" title="${isEn ? 'A registration in the Lobbyist Registry names this law' : 'Une inscription du registre des lobbyistes nomme cette loi'}">Lobbying</span>` : ''}
          ${b.omnibus ? `<span class="status-pill omnibus-pill" title="${isEn ? 'Changes several laws under one title' : 'Modifie plusieurs lois sous un seul titre'}">Omnibus${b.nbLois ? ` · ${b.nbLois} ${isEn ? 'laws' : 'lois'}` : ''}</span>` : ''}
          ${partyBadge}
          <span class="status-pill ${statusClass(b.status)}">${statusLabel(b.status, b.step)}</span>
        </div>
      </div>
      <div class="bstep-row">
        ${(isEn?stepsEn:steps).map((s,i)=>{
          const cur = displayStep(b.step)-1;
          const cls = i < cur ? 'on' : (i === cur ? 'now' : 'off');
          return `<span class="bstep ${cls}">${s}</span>`;
        }).join('')}
      </div>
      <div class="expand-hint" id="hint-${domId}">${t('btn.viewSummary')}</div>
      <div class="bill-summary" id="${domId}" data-bill="${b.id}">
        <div class="bill-open-grid">
          <div>
            <div class="open-label">${isEn ? 'What it does, plainly' : 'Ce que ça fait, en clair'}</div>
            ${b.omnibus ? `<p class="omnibus-avis">${isEn ? `<strong>Omnibus bill:</strong> it changes ${b.nbLois || 'several'} laws and regulations, and its title names only part of them. The summary below covers them all, law by law.` : `<strong>Projet omnibus :</strong> il modifie ${b.nbLois || 'plusieurs'} lois et règlements, et son titre n’en nomme qu’une partie. Le résumé ci-dessous les couvre toutes, loi par loi.`}</p>` : ''}
            <div class="bill-summary-body"></div>
            <p class="src-note">${b.summaryAiGenerated ? (isEn ? '⚙ AI-generated summary of the bill as introduced — may not reflect amendments made since.' : '⚙ Résumé généré par IA à partir du texte tel que présenté — peut ne pas refléter les amendements adoptés depuis.') : srcNote}</p>
            ${b.amende ? `<p class="src-note amende-avis">${isEn
              ? '⚠ This bill was amended in committee. The Assembly does not reprint amended bills: this summary describes the text as introduced.'
              : '⚠ Ce projet a été amendé en comité. L\'Assemblée ne réimprime pas un projet amendé : ce résumé décrit le texte tel que déposé.'}</p>` : ''}
            ${lobbyBoiteProjet(b, isEn)}
          </div>
          <div class="bill-open-side">
            <div class="open-label side">${lastActivityLabel}</div>
            <div class="last-event-box">${lastActivityValue}${note ? ` — ${note}` : ''}</div>
            <a class="bill-more" href="${url}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${t('btn.viewFull')}</a>
            ${followRow}
            ${flagRow}
            ${shareRow}
          </div>
        </div>
      </div>
    </div>
  `;
}

// Les résumés en clair des projets de loi — le cœur de l'onglet, mais aussi 177 ko bruts et
// 55 ko compressés, soit plus du tiers du poids de la page pour du texte qui ne s'affiche que
// dans la carte dépliée. Ils vivent donc dans data/bills-resumes-<langue>.json et arrivent au
// premier besoin : un dépliement de carte, ou une recherche par mot-clé (qui les fouille).
// Un fichier par langue : on n'a jamais besoin des deux à la fois.
const _resumes = new Map();
function resumesProjets(langue){
  const cle = langue === 'en' ? 'en' : 'fr';
  if(_resumes.has(cle)) return _resumes.get(cle);
  const p = fetch(archiveLeg ? `/data/archives/${archiveLeg}/bills-resumes-${cle}.json` : `/data/bills-resumes-${cle}.json`)
    .then(r => r.ok ? r.json() : null)
    // Un échec ne doit pas rester collé : on l'oublie pour que la prochaine tentative réessaie.
    .catch(() => null)
    .then(d => { if(!d) _resumes.delete(cle); return d; });
  _resumes.set(cle, p);
  return p;
}
// Ce qu'on a DÉJÀ sous la main, sans attendre. Sert à la recherche, qui doit rester synchrone.
let _resumesFr = null, _resumesEn = null;
function resumeConnu(b, isEn){
  const m = isEn ? _resumesEn : _resumesFr;
  return (m && m[b.id]) || (isEn && _resumesFr ? _resumesFr[b.id] : null) || null;
}
async function chargerResumes(langue){
  const m = await resumesProjets(langue);
  if(!m) return null;
  if(langue === 'en') _resumesEn = m; else _resumesFr = m;
  return m;
}

async function remplirResume(el){
  if(el.dataset.rempli) return;
  const isEn = currentLang === 'en';
  const corps = el.querySelector('.bill-summary-body');
  if(!corps) return;
  const dejaLa = resumeConnu({ id: el.dataset.bill }, isEn);
  if(!dejaLa) corps.innerHTML = `<p><em>${isEn ? 'Loading the summary…' : 'Chargement du résumé…'}</em></p>`;
  const m = await chargerResumes(isEn ? 'en' : 'fr');
  // L'anglais n'existe pas pour tous les projets : on retombe sur le français, comme avant.
  let texte = m ? m[el.dataset.bill] : null;
  if(!texte && isEn) texte = (await chargerResumes('fr'))?.[el.dataset.bill] || null;
  corps.innerHTML = texte
    || `<p><em>${isEn ? 'Summary not available for this bill.' : 'Résumé non disponible pour ce projet de loi.'}</em></p>`;
  if(texte) el.dataset.rempli = '1';
  remplirVotesProjet(corps);
}

// LES VOTES D'UN PROJET DE LOI (d'après DossierQuébec, 30 oct. 2026). Le résumé apporte la tête de
// chaque carte de vote (scrapers/build-frontend-data.js, caseVotes) ; les noms arrivent à l'ouverture
// de la case « Qui a voté… », depuis data/archives/<législature>/votes/<id>.json, et se dessinent
// comme sur /votes. Sans abstention consignée en Saskatchewan : deux colonnes.
const _nomsLeg = new Map();
function nomsDeLaLegislature(leg){
  if(!_nomsLeg.has(leg)) _nomsLeg.set(leg, fetch(`/data/archives/${leg}/noms.json`).then(r => r.ok ? r.json() : {}).catch(() => ({})));
  return _nomsLeg.get(leg);
}
let _courrielsP = null;
function courrielsDeputes(){
  if(Object.keys(deputeEmails).length) return Promise.resolve(deputeEmails);
  if(!_courrielsP) _courrielsP = fetch('/data/site/deputeEmails.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
  return _courrielsP;
}
function remplirVotesProjet(corps){
  for(const d of corps.querySelectorAll('details.bill-votes[data-objet]')){
    d.addEventListener('toggle', () => { if(d.open) remplirCartesVotes(d); });
    if(d.open) remplirCartesVotes(d);
  }
}
async function remplirCartesVotes(d){
  const isEn = currentLang === 'en';
  const objet = d.dataset.objet || '';
  for(const det of d.querySelectorAll('.vc-detail[data-vote]:not([data-rempli])')){
    det.dataset.rempli = '1';
    const colonnes = det.querySelector('.vc-ncols');
    colonnes.innerHTML = `<div class="vc-empty">${isEn ? 'Loading the names…' : 'Chargement des noms…'}</div>`;
    const leg = det.dataset.leg;
    const [nominal, noms, mails] = await Promise.all([
      fetch(`/data/archives/${leg}/votes/${encodeURIComponent(det.dataset.vote)}.json`).then(r => r.ok ? r.json() : null).catch(() => null),
      nomsDeLaLegislature(leg), courrielsDeputes(),
    ]);
    if(!nominal){
      delete det.dataset.rempli;
      colonnes.innerHTML = `<div class="vc-empty">${isEn ? 'Could not load the names. Open the official record below.' : 'Les noms n\'ont pas pu être chargés. Le procès-verbal officiel est en dessous.'}</div>`;
      continue;
    }
    const totals = { pour: (nominal.pour || []).length, contre: (nominal.contre || []).length, abstentions: null };
    det.querySelector('.vc-pgrid').innerHTML = contenuNominal({ totals }, nominal, isEn).partyBoxes;
    const heads = isEn ? ['Yea', 'Nay'] : ['Pour', 'Contre'];
    colonnes.innerHTML = ['pour', 'contre'].map((g, i) => {
      const lignes = (nominal[g] || []).map(([id, party]) => {
        const dep = deputeById.get(id);
        const nom = dep ? dep.name : (noms[id] || ('#' + id));
        const courriel = dep ? (mails[norm(dep.name)] || null) : null;
        const outils = courriel ? ` <a class="bill-votes-mail" href="mailto:${echapperTexte(courriel)}?subject=${objet}" aria-label="${isEn ? 'Email' : 'Écrire à'} ${echapperTexte(nom)}">✉</a><button type="button" class="bill-votes-copie" onclick="event.stopPropagation(); copierCourriel(this, '${echapperTexte(courriel)}')" title="${isEn ? 'Copy the address' : 'Copier l’adresse'}" aria-label="${isEn ? 'Copy the address of' : 'Copier l’adresse de'} ${echapperTexte(nom)}">⧉</button>` : '';
        return `<div class="vc-nrow${dep ? '' : ' bill-votes-ancien'}"><span class="vc-chip" style="background:${partyColors[party] || '#999'}"></span>${echapperTexte(nom)}${outils}</div>`;
      }).join('');
      return `<div class="vc-ncol"><div class="vc-nhead ${['pour', 'contre'][i]}">${heads[i]} — ${totals[g]}</div><div class="vc-nbody">${lignes || `<div class="vc-empty">${isEn ? 'None' : 'Personne'}</div>`}</div></div>`;
    }).join('');
  }
}
// Le ⧉ à côté du ✉ : copie l'adresse de l'élu·e, à coller dans n'importe quel courriel.
function copierCourriel(bouton, adresse){
  const fait = () => { const avant = bouton.textContent; bouton.textContent = '✓'; setTimeout(() => { bouton.textContent = avant; }, 1500); };
  if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(adresse).then(fait).catch(() => window.prompt('', adresse));
  else window.prompt('', adresse);
}
window.copierCourriel = copierCourriel;

function toggleBillSummary(domId, evt){
  if(evt) evt.stopPropagation();
  // Un clic dans la liste des lois touchées (son + ou la liste dépliée) ne ferme pas la carte.
  // Ailleurs dans son encadré que sur le +, le clic ouvre ou ferme la liste, et seulement elle.
  const lois = evt && evt.target && evt.target.closest ? evt.target.closest('.bill-lois') : null;
  if(lois){
    if(!evt.target.closest('summary') && !evt.target.closest('a')) lois.open = !lois.open;
    return;
  }
  // Même chose pour la case « Qui a voté » : un clic dedans (nom, ✉, liste) ne ferme pas la carte.
  if(evt && evt.target && evt.target.closest && evt.target.closest('.bill-votes')) return;
  const el = document.getElementById(domId);
  const hint = document.getElementById('hint-'+domId);
  const willOpen = !el.classList.contains('open');
  if(willOpen) remplirResume(el);
  if(willOpen){
    // Accordéon (maquette) : un seul résumé ouvert à la fois.
    document.querySelectorAll('.bill-summary.open').forEach(other=>{
      if(other === el) return;
      other.classList.remove('open');
      const h = document.getElementById('hint-'+other.id);
      if(h) h.textContent = t('btn.viewSummary');
    });
  }
  el.classList.toggle('open', willOpen);
  if(hint) hint.textContent = willOpen ? t('btn.hideSummary') : t('btn.viewSummary');
  // À l'ouverture, le titre du projet revient devant les yeux (Martin, 30 oct. 2026) :
  // fermer le résumé du dessus fait remonter la page et laissait le titre hors écran.
  if(willOpen){
    const carte = el.closest('.bill');
    const entete = document.querySelector('header');
    const haut = entete && getComputedStyle(entete).position.match(/sticky|fixed/) ? entete.offsetHeight : 0;
    if(carte) window.scrollTo({ top: carte.getBoundingClientRect().top + scrollY - haut - 12, behavior: 'smooth' });
  }
}

// Bascule la section « votes enregistrés » d'une carte entre la vue compacte
// (une ligne par vote) et la vue détaillée (détail nominatif, les + par ligne).
function toggleBillVotes(id){
  const compact  = document.getElementById(id + '-compact');
  const detailed = document.getElementById(id + '-detailed');
  const plus     = document.getElementById('plus-' + id);
  if(!compact || !detailed) return;
  const opening = detailed.style.display === 'none';
  detailed.style.display = opening ? '' : 'none';
  compact.style.display  = opening ? 'none' : '';
  if(plus) plus.textContent = opening ? '−' : '+';
}

let billsStatusFilter = '';
let billsStepFilter = null;
let billsSortDir = 'desc';
const billsStatusOrder = ['sanctionne','encours','mort','rejete','retire'];

function renderStatusFilters(){
  if(!document.getElementById('statusFilters')) return;   // vue absente de cette page
  const el = document.getElementById('statusFilters');
  if(!el) return;
  const allLabel = currentLang==='en' ? 'All statuses' : 'Tous les statuts';
  el.innerHTML = `<span class="status-chip ${!billsStatusFilter?'active':''}" onclick="setBillsStatusFilter('')">${allLabel}</span>` +
    billsStatusOrder.map(s=>`<span class="status-chip ${billsStatusFilter===s?'active':''}" onclick="setBillsStatusFilter('${s}')">${statusLabel(s)}</span>`).join('');
}
function toggleFilterPanel(which){
  const panelId = which === 'status' ? 'statusFilters' : 'stepFilters';
  const btnId = which === 'status' ? 'statusFilterBtn' : 'stepFilterBtn';
  const panel = document.getElementById(panelId);
  const btn = document.getElementById(btnId);
  const isOpen = panel.classList.toggle('open');
  btn.setAttribute('aria-expanded', isOpen);
}
function closeFilterPanelsOnMobile(){
  if(window.innerWidth > 640) return;
  ['statusFilters','stepFilters'].forEach(id=>{
    document.getElementById(id).classList.remove('open');
  });
  ['statusFilterBtn','stepFilterBtn'].forEach(id=>{
    document.getElementById(id).setAttribute('aria-expanded','false');
  });
}

function setBillsStatusFilter(s){
  billsStatusFilter = (billsStatusFilter===s) ? '' : s;
  renderStatusFilters();
  renderBills();
  closeFilterPanelsOnMobile();
}

function renderStepFilters(){
  if(!document.getElementById('stepFilters')) return;   // vue absente de cette page
  const el = document.getElementById('stepFilters');
  if(!el) return;
  const labels = currentLang==='en' ? stepsEn : steps;
  el.innerHTML = labels.map((s,i)=>`<span class="step-chip ${billsStepFilter===i+1?'active':''}" onclick="setBillsStepFilter(${i+1})">${s}</span>`).join('');
}
function setBillsStepFilter(n){
  billsStepFilter = (billsStepFilter===n) ? null : n;
  renderStepFilters();
  renderBills();
  closeFilterPanelsOnMobile();
}

function updateSortToggleLabel(){
  if(!document.getElementById('sortToggle')) return;   // vue absente de cette page
  const btn = document.getElementById('sortToggle');
  if(!btn) return;
  // Libellés courts : le bouton vit dans la rangée des contrôles, à côté de la
  // recherche. Il annonce l'ORDRE COURANT, pas l'action — c'est ce qu'on lit sur
  // les en-têtes de tri partout ailleurs.
  const asc = currentLang==='en' ? '↑ Oldest activity' : '↑ Activité ancienne';
  const desc = currentLang==='en' ? '↓ Recent activity' : '↓ Activité récente';
  btn.textContent = billsSortDir === 'desc' ? desc : asc;
  btn.setAttribute('title', currentLang==='en'
    ? 'Sort by date of last activity on the bill'
    : "Trier par date de dernière activité sur le projet de loi");
}
function toggleBillsSort(){
  billsSortDir = billsSortDir === 'desc' ? 'asc' : 'desc';
  updateSortToggleLabel();
  billsShown = BILLS_STEP;
  renderBills();
}

// Filtre rapide des votes : Tous / Divisés / Projets de loi / Motions.
//
// Remplace un réglage « afficher les motions » qui n'a JAMAIS fonctionné : son
// état existait, son libellé était traduit, mais aucun bouton ne le posait dans
// la page, ET renderVotes ne le lisait pas. Doublement mort.
//
// « Divisé » = au moins deux partis ont pris des positions majoritaires
// différentes. Mesuré sur les 735 votes de la 43e législature : 52 % sont
// unanimes (motions de condamnation, nominations — lire « 105 pour, 0 contre »
// n'apprend rien), 44 % opposent les partis, et AUCUN n'est serré — avec 79
// sièges, la CAQ gagne chaque affrontement par une cinquantaine de voix.
// L'information n'est donc pas qui gagne : c'est sur quoi on s'oppose.
let votesQuickFilter = 'tous';
function setVotesQuickFilter(k){
  votesQuickFilter = k;
  votesShown = 6;
  renderVotes();
}
// Calculé au build, plus au chargement : c'est scrapers/build-votes-data.js qui parcourt le
// détail nominatif et pose `divise` sur chaque vote. Avant, le navigateur relisait 1 032 ko de
// nominatif à la première frappe dans le champ de recherche — pour en tirer 735 booléens.
function voteDivise(v){
  return v.divise === true;
}
function voteAdmisParFiltre(v, filtre){
  if(filtre === 'divises') return voteDivise(v);
  if(filtre === 'projets') return !!v.billNum;
  if(filtre === 'motions') return !v.billNum;
  return true;
}
// Les compteurs tiennent compte de la recherche en cours (comme sur Promesses) :
// le chiffre d'un bouton doit correspondre à ce qu'on verrait en le pressant.
function renderVotesQuickFilters(correspondRecherche){
  if(!document.getElementById('votesQuickFilters')) return;   // vue absente de cette page
  const el = document.getElementById('votesQuickFilters');
  if(!el) return;
  const isEn = currentLang === 'en';
  const defs = [
    ['tous',    isEn ? 'All' : 'Tous'],
    ['divises', isEn ? 'Divided' : 'Divisés'],
    ['projets', isEn ? 'Bills' : 'Projets de loi'],
    ['motions', 'Motions'],
  ];
  const titres = {
    divises: isEn
      ? 'Votes where at least two parties took opposite positions'
      : 'Votes où au moins deux partis ont pris des positions opposées',
    motions: isEn
      ? 'Motions are not bills: they state a position, they do not make law'
      : 'Une motion n\'est pas un projet de loi : elle exprime une position, elle ne fait pas de loi',
  };
  el.innerHTML = defs.map(([k, label]) => {
    const n = votes.filter(v => correspondRecherche(v) && voteAdmisParFiltre(v, k)).length;
    const sel = votesQuickFilter === k;
    return `<button class="qf-btn ${sel ? 'active' : ''}${n === 0 ? ' qf-zero' : ''}" onclick="setVotesQuickFilter('${k}')"${titres[k] ? ` title="${titres[k]}"` : ''}>${label} <span class="qf-n">${n}</span></button>`;
  }).join('');
}

// Filtre rapide des projets (maquette) : Tous / En cours / Adoptés / 🔥 Challengés
let billsQuickFilter = 'tous';
// Challengés et Omnibus se cumulent avec le statut (Tous / Non adoptés / Adoptés) et entre eux
// (Martin, 25 sept. 2026) : « Adoptés » + « Omnibus » = les omnibus adoptés.
const BILLS_EXTRAS = ['challenges', 'omnibus', 'lobby'];
// Un projet « avec lobbying » : au moins une inscription du registre nomme sa loi (data/lobby-projets.json).
const aLobby = (b) => Boolean(lobbyProjets && lobbyProjets.projets && (lobbyProjets.projets[b.id] || []).length);
const billsExtras = new Set();
// On n'affiche pas les 143 projets d'un coup : 10, puis « + 10 » à la demande.
// ⚠️ Toute action qui change la LISTE (filtre, recherche, tri) doit remettre ce
// compteur à BILLS_STEP — sinon on garde une fenêtre ouverte sur une liste qui
// n'a plus rien à voir, et le lecteur croit voir « tout » ce qui correspond.
const BILLS_STEP = 10;
let billsShown = BILLS_STEP;
// « + 10 » AJOUTE les nouvelles cartes sous les autres (Martin, 19 déc. 2026) : tout redessiner refermait les
// cartes ouvertes plus haut, la page raccourcissait et le téléphone se retrouvait plus bas que la dernière carte lue.
let billsAjoutSeulement = false;
function loadMoreBills(){ billsShown += BILLS_STEP; billsAjoutSeulement = true; try { renderBills(); } finally { billsAjoutSeulement = false; } }
function setBillsQuickFilter(k){
  if(BILLS_EXTRAS.includes(k)){ billsExtras.has(k) ? billsExtras.delete(k) : billsExtras.add(k); }
  else billsQuickFilter = k;
  billsShown = BILLS_STEP;
  renderBills();
}
function renderBillsQuickFilters(){
  if(!document.getElementById('billsQuickFilters')) return;   // vue absente de cette page
  const el = document.getElementById('billsQuickFilters');
  if(!el) return;
  const isEn = currentLang === 'en';
  const defs = [
    ['tous', isEn ? 'All' : 'Tous'],
    ['encours', legislatureFinie() ? (isEn ? 'Not passed' : 'Non adoptés') : (isEn ? 'Active' : 'En cours')],
    ['adoptes', isEn ? 'Passed' : 'Adoptés'],
    ['challenges', isEn ? '🔥 Challenged' : '🔥 Challengés'],
    // Omnibus (25 sept. 2026) : un projet qui touche plusieurs lois sous un seul titre.
    ['omnibus', 'Omnibus'],
    // Lobbying (6 oct. 2026) : les projets dont la loi est nommée dans le registre des lobbyistes.
    ['lobby', 'Lobbying'],
  ];
  el.innerHTML = defs.map(([k, label]) =>
    `<button class="qf-btn ${(billsQuickFilter===k || billsExtras.has(k))?'active':''}"${BILLS_EXTRAS.includes(k) ? ` aria-pressed="${billsExtras.has(k)}"` : ''} onclick="setBillsQuickFilter('${k}')">${label}</button>`
  ).join('');
}

function renderBills(keyword){
  renderArchivesNote();
  _rangCafe = 0;   // les libellés du bouton café repartent du premier (boutonCafe)
  if(!document.getElementById('billsList')) return;   // vue absente de cette page
  keyword = keyword !== undefined ? keyword : (document.getElementById('searchBills')?.value || '');
  const kw = norm(keyword);
  const isEn = currentLang === 'en';
  const ch = challengedCache || [];
  // La recherche fouille les résumés, qui ne sont plus dans la page. Dès qu'on cherche vraiment
  // quelque chose, on va les chercher et on refait le rendu une fois arrivés — plutôt que de
  // faire payer 55 ko à tous ceux qui ne cherchent jamais rien. Entre les deux, la recherche
  // porte déjà sur le titre, la note, le parrain et le numéro.
  if(kw && !_resumesFr) chargerResumes('fr').then(m => { if(m) renderBills(keyword); });
  if(kw && isEn && !_resumesEn) chargerResumes('en').then(m => { if(m) renderBills(keyword); });
  // « 3 », « pl 3 », « PL Nº 3 », « projet de loi n° 3 » désignent tous le PROJET
  // NUMÉRO 3, et rien d'autre. Sans cette règle, « 3 » renvoyait 75 projets (tout
  // résumé ou toute date contenant un 3) et « pl 3 » en renvoyait 14, parce que
  // « pl 30 », « pl 31 »… contiennent « pl 3 » comme sous-chaîne.
  // ?parrain=Nom (lien des cartes) : tant que la recherche contient ce nom tel quel,
  // seuls les projets dont il ou elle est le parrain restent, pas ceux qui le nomment dans leur résumé.
  const parrainDemande = norm(new URLSearchParams(location.search).get('parrain') || '');
  const parParrain = parrainDemande && kw === parrainDemande;
  const numCherche = (kw.match(/^(?:pl|projet de loi|bill)?\s*(?:n[°ºo]?\.?\s*)?(\d+)$/) || [])[1] ?? null;
  const list = bills.filter(b => {
    const quickOk = (billsQuickFilter === 'tous'
      || (billsQuickFilter === 'encours' && (legislatureFinie() ? b.status !== 'sanctionne' : b.status === 'encours'))
      || (billsQuickFilter === 'adoptes' && b.status === 'sanctionne'))
      && (!billsExtras.has('challenges') || ch.some(c => Number(c.bill_id) === b.id))
      && (!billsExtras.has('omnibus') || b.omnibus)
      && (!billsExtras.has('lobby') || aLobby(b));
    const summaryText = [_resumesFr, _resumesEn].map((m) => (m && m[b.id]) || '').join(' ').replace(/<[^>]+>/g, ' ');
    // On cherche dans : le titre, le résumé en clair, la ligne de statut, le nom
    // du parrain, le numéro sous toutes ses écritures, et le PARTI du parrain
    // (sigle + nom complet). Sans le parti, taper « CAQ » ne donnait rien alors
    // que chaque carte affiche une pastille CAQ — le lecteur croit à un bogue.
    // « pl 3 » est ajouté parce que c'est la notation que le site lui-même
    // affiche sur toutes les cartes ; elle ne trouvait rien.
    const haystack = norm([
      b.title, b.titleEn, b.enBref && b.enBref.fr, b.enBref && b.enBref.en, summaryText, b.note, b.sponsor,
      'projet de loi n° ' + b.num, 'pl ' + b.num, 'pl no ' + b.num,
      partiDuProjet(b),
    ].join(' '));
    const kwOk = !kw || (parParrain ? norm(b.sponsor) === parrainDemande : numCherche !== null ? String(b.num) === numCherche : haystack.includes(kw));
    return quickOk && kwOk;
  }).sort((a,b)=>{
    const da = a.lastActivity || '', db = b.lastActivity || '';
    if(!da && !db) return 0;
    if(!da) return 1;
    if(!db) return -1;
    return billsSortDir === 'desc' ? db.localeCompare(da) : da.localeCompare(db);
  });
  // La bande jaune « challenger » s'intercale entre le 2e et le 3e projet :
  // 2 premiers dans #billsList, le reste dans #billsListRest (la bande est
  // le noeud HTML statique entre les deux).
  const el = document.getElementById('billsList');
  const rest = document.getElementById('billsListRest');
  const banner = document.getElementById('band-challenge-explainer');
  const visibles = list.slice(0, billsShown);
  if(list.length){
    if(!billsAjoutSeulement || !rest){
      el.innerHTML = visibles.slice(0, 2).map(b=>billCard(b,'full')).join('');
    }
    if(rest){
      if(billsAjoutSeulement){
        rest.querySelectorAll(':scope > .votes-more, :scope > .votes-more-note').forEach(n => n.remove());
        rest.insertAdjacentHTML('beforeend', visibles.slice(Number(rest.dataset.nb || 2)).map(b=>billCard(b,'full')).join(''));
      } else {
        rest.innerHTML = visibles.slice(2).map(b=>billCard(b,'full')).join('');
      }
      rest.dataset.nb = String(visibles.length);
      // Barre « + 10 », même patron que celle des votes.
      if(list.length > visibles.length){
        const reste = list.length - visibles.length;
        const pas = Math.min(BILLS_STEP, reste);
        rest.insertAdjacentHTML('beforeend', `<button class="votes-more" onclick="loadMoreBills()">${isEn
          ? `Show ${pas} more — ${visibles.length} of ${list.length}`
          : `Voir ${pas} de plus — ${visibles.length} sur ${list.length}`}</button>`);
      } else if(list.length > BILLS_STEP){
        rest.insertAdjacentHTML('beforeend', `<div class="votes-more-note">${isEn
          ? `All ${list.length} shown` : `Les ${list.length} affichés`}</div>`);
      }
    }
    // La bande explicative suit le bouton : tant qu'on peut challenger, on explique ce que
    // ça veut dire. Pendant la dissolution, la deuxième ligne change — on ne promet pas une
    // pétition qu'aucune Assemblée ne peut recevoir avant la rentrée.
    if(banner){
      banner.style.display = '';
      const p2 = banner.querySelector('[data-i18n^="chexp.p2"]');
      if(p2) p2.setAttribute('data-i18n', ASSEMBLY.dissolved ? 'chexp.p2.dissous' : 'chexp.p2');
    }
  } else {
    el.innerHTML = `<div class="no-results">${isEn ? 'No bill matches this search.' : 'Aucun projet de loi ne correspond à cette recherche.'}</div>`;
    if(rest) rest.innerHTML = '';
    if(banner) banner.style.display = 'none'; // pas de bande sur « aucun résultat »
  }
  // (idem : le compteur de l accueil vient de stats.json.)
  // Titre de résultats + note (suivent le filtre actif et la langue)
  renderBillsQuickFilters();
  const titles = {
    tous:       isEn ? 'All bills' : 'Tous les projets',
    encours:    legislatureFinie() ? (isEn ? 'Bills that never passed' : 'Projets non adoptés') : (isEn ? 'Active bills' : 'En cours'),
    adoptes:    isEn ? 'Passed bills' : 'Adoptés',
    challenges: isEn ? 'Challenged bills' : 'Challengés',
    omnibus:    isEn ? 'Omnibus bills — several laws under one title' : 'Projets omnibus — plusieurs lois sous un seul titre',
    lobby:      isEn ? 'Bills named in the Lobbyist Registry' : 'Projets nommés dans le registre des lobbyistes',
  };
  const titleEl = document.getElementById('billsResultTitle');
  const noteEl = document.getElementById('billsResultNote');
  // Le statut, puis les filtres cumulés : « Adoptés · Omnibus ». Seul un filtre cumulé sur « Tous »
  // garde son titre complet.
  const extras = BILLS_EXTRAS.filter(k => billsExtras.has(k));
  const titre = extras.length === 1 && billsQuickFilter === 'tous' ? titles[extras[0]]
    : [billsQuickFilter === 'tous' && extras.length ? null : titles[billsQuickFilter], ...extras.map(k => k === 'omnibus' ? 'Omnibus' : k === 'lobby' ? 'Lobbying' : (isEn ? 'Challenged' : 'Challengés'))].filter(Boolean).join(' · ');
  if(titleEl) titleEl.textContent = titre;
  // La note dit ce qui est À L'ÉCRAN sur le total filtré — sinon annoncer « 143 »
  // au-dessus de 10 cartes laisse croire à un bogue d'affichage.
  if(noteEl){
    const combien = visibles.length < list.length ? `${visibles.length} / ${list.length}` : `${list.length}`;
    noteEl.textContent = `${combien} ${isEn ? 'shown · click a card → plain summary' : 'affiché·s · cliquez une carte → résumé en clair'}`;
  }
}

function ligneProjetAccueil(b, ouvert){
  const isEn = currentLang === 'en';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const etapes = isEn ? ['1st reading', '2nd reading · committee', '3rd reading'] : ['1<sup>re</sup> lecture', '2<sup>e</sup> lecture · comité', '3<sup>e</sup> lecture'];
  const [etiquette, genre] = b.status === 'sanctionne' ? [statusLabel(b.status, b.step), 'sanctionne']
    : b.status === 'laisse_de_cote' ? [statusLabel(b.status, b.step), 'arret']
    : [etapes[Math.min(Math.max(displayStep(b.step) || 1, 1), 3) - 1], 'etape'];
  const jour = (iso) => { const [a, m, j] = String(iso).split('-').map(Number); return new Date(a, m - 1, j).toLocaleDateString(isEn ? 'en-CA' : 'fr-CA', { day:'numeric', month:'short', year:'numeric' }); };
  const fiche = adresseProjet({ num: b.num, legislature: LEGISLATURE_SK }, true);
  const resume = (isEn ? b.resumeExecutifEn : null) || b.resumeExecutif;
  // « En bref » : la phrase claire remplace le titre dans la rangée. Le titre officiel
  // réapparaît dans le corps, sous le résumé. Un projet sans phrase garde son titre.
  const court = b.enBref && (isEn ? b.enBref.en : b.enBref.fr);
  const v = b.dernierVote;
  return `<details class="nb-ligne"${ouvert ? ' open' : ''}>
    <summary><span class="nb-ligne-num">${isEn ? 'No.' : 'N°'} ${esc(String(b.num))}</span><span class="nb-ligne-titre">${court ? `<span class="sur-titre-officiel">${esc(isEn ? (b.titleEn || b.title) : b.title)}</span><span class="enbref-tag">${isEn ? 'In short' : 'En bref'} · </span>${esc(court)}` : esc(isEn ? (b.titleEn || b.title) : b.title)}</span><span class="nb-ligne-etape nb-ligne-${genre}">${etiquette}</span><svg class="nb-ligne-fleche" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></summary>
    <div class="nb-ligne-corps">
      <div><div class="nb-ligne-sur">${isEn ? 'Plain language' : 'En clair'}</div><p>${resume ? esc(resume) : (isEn ? 'No plain-language summary yet: the official text, on legassembly.sk.ca, is the reference.' : 'Pas encore de résumé en langage clair : le texte officiel, sur legassembly.sk.ca, fait foi.')}</p></div>
      <div class="nb-ligne-meta">${b.presentedOn ? `<div>${isEn ? 'Introduced' : 'Dépôt'} · ${jour(b.presentedOn)}</div>` : ''}${v ? `<div>${isEn ? 'Last vote' : 'Dernier vote'} · <b>${v.pour} ${isEn ? 'yea' : 'pour'} · ${v.contre} ${isEn ? 'nay' : 'contre'}</b></div>` : ''}<a href="${fiche}">${isEn ? 'Open the bill →' : 'Ouvrir la fiche →'}</a></div>
    </div>
  </details>`;
}

function renderApercuBills(){
  if(!document.getElementById('apercuBills')) return;   // vue absente de cette page
  // N.-B. (maquette, 7 nov. 2026) : des rangées compactes — numéro, titre, étape — qui se
  // déplient ; la première est ouverte. Le détail complet reste sur la fiche du projet.
  // Une seule ouverte à la fois (Martin) : en ouvrir une referme les autres.
  { const _e = document.getElementById('apercuBills'); if(_e){
    _e.innerHTML = bills.slice(0,4).map((b, i) => ligneProjetAccueil(b, i === 0)).join('');
    for(const d of _e.querySelectorAll('details.nb-ligne')) d.addEventListener('toggle', () => {
      // isConnected : la liste est redessinée au changement de langue, et l'événement d'une
      // ancienne rangée arrive après coup ; il ne doit pas refermer la nouvelle.
      if(d.open && d.isConnected) for(const autre of _e.querySelectorAll('details.nb-ligne[open]')) if(autre !== d) autre.open = false;
    });
  } }
}

/* ---------------- ACCUEIL « LONG LOTS » (Saskatchewan, 30 sept. 2026) ----------------
   Le design de Martin : les terres en lanières, la rivière dessous. Trois morceaux, tous tirés
   des vraies données de stats.json (scripts/build-section-pages.js) — rien n'est écrit à la main. */
const echapperTexte = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dateLisible = (iso, isEn) => {
  if(!iso) return '';
  const [a, m, j] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j)).toLocaleDateString(isEn ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};

// 1. « L'essentiel en 30 secondes » : quatre cases, chacune une phrase vraie.

// 2. Le champ de tuiles : DÉCOR, tiré d'une graine fixe (le même motif à chaque visite : un champ
// qui changerait à chaque chargement aurait l'air d'un bogue). Les barres de l'indice, elles,
// sont les VRAIS votes nominatifs, mois par mois (stats.activite, compté au build).

// 3. La récolte récente : quatre cartes, le numéro, l'état, le titre, et les étapes franchies.


// Projets « challengés » : affiche PUBLIQUEMENT les projets de loi ayant atteint
// le seuil de demandes d'explications, via l'agrégat Supabase flag_counts() qui
// ne renvoie QUE les totaux (jamais qui a demandé quoi). Robuste : si la fonction
// SQL n'existe pas encore, l'appel échoue en douceur -> état vide, pas d'erreur.
// Paliers de « challenge » (montent en continu, le compteur ne se remet jamais à
// zéro). 500 = apparition + momentum ; 1000 = seuil pétition ; au-dessus =
// escalade (déclenchée MANUELLEMENT par l'admin — voir le panneau admin).
// ⚠️ La fonction SQL flag_counts() doit renvoyer les projets >= 500 (le 1er palier).
const CHALLENGE_TIERS = [500, 1000, 2500, 5000, 25000];
const CHALLENGE_THRESHOLD = CHALLENGE_TIERS[0];
const PETITION_THRESHOLD = 1000;
// Un projet apparaît dans « Projets challengés » dès la PREMIÈRE demande (pas
// besoin d'attendre 500) — pour montrer l'élan et laisser les gens « piler »
// dessus directement depuis l'accueil. ⚠️ Nécessite que la fonction SQL
// flag_counts() renvoie aussi les projets sous 500 : voir
// scripts/supabase-schema-campaign.sql (having count(*) >= 1).
const CHALLENGE_DISPLAY_MIN = 1;
const CHALLENGE_DISPLAY_MAX = 9; // cap total (pagine par 3 via « Voir plus »)
// Pagination en carrousel : 3 cartes affichées à la fois. « Voir plus »
// REMPLACE les 3 visibles par les 3 suivantes (slide-in), et reboucle au
// début une fois au bout. La page courante survit aux re-rendus.
let challengedPage = 0;
const nextChallengeTier = cnt => CHALLENGE_TIERS.find(t => cnt < t) ?? null;
let challengedCache = null;

// flag_counts() ne renvoie que des `bill_id` : il faut des titres pour en faire des cartes.
// Jusqu'au 24 septembre 2026 cette jointure se faisait sur la variable `bills` de la page —
// or l'accueil n'en charge que 4 (`apercuBills` remplit la MÊME variable que la liste
// complète, voir _remplir en haut). Tout projet challengé hors de ces quatre-là disparaissait
// en silence, et l'accueil affirmait « Personne n'a encore demandé d'explication » : une
// phrase qu'il n'était pas en mesure de savoir vraie. D'où cette liste maigre (sept champs
// par projet), qui n'est PAS déclarée dans data-donnees et n'arrive que si l'agrégat renvoie
// au moins un projet dont la page n'a pas le titre. Une page où rien n'est challengé ne paie
// rien.
let _challengeBillsP = null, _challengeParId = new Map();
function chargerChallengeBills(){
  if(_challengeBillsP) return _challengeBillsP;
  _challengeBillsP = fetch('/data/site/challengeBills.json')
    .then(r => r.ok ? r.json() : null)
    // Un échec ne doit pas rester collé : on l'oublie pour que la prochaine tentative réessaie.
    .catch(() => null)
    .then(d => { if(!d) _challengeBillsP = null; return d; });
  return _challengeBillsP;
}
// Le projet derrière un bill_id : d'abord ce que la page a chargé (la page des projets a les
// 143 complets, avec parrain et note), sinon la liste maigre.
const projetChallenge = (billId) =>
  bills.find(b => b.id === Number(billId)) || _challengeParId.get(Number(billId)) || null;

// Charge le palmarès public : des TOTAUX par projet, jamais d'identités (la RLS de
// bill_flags protège qui a demandé quoi). Séparée du rendu le 24 septembre 2026 — enfermée
// dans renderChallenged(), elle ne tournait que sur l'accueil, et la page des projets gardait
// donc un filtre « 🔥 Challengés » qui ne renvoyait jamais rien et des cartes sans badge.
async function chargerChallenges(){
  if(challengedCache !== null) return challengedCache;
  try{
    const { data, error } = await supabaseClient.rpc('sk_flag_counts');
    challengedCache = (!error && Array.isArray(data)) ? data : [];
  }catch(e){ challengedCache = []; }
  if(challengedCache.some(c => !bills.some(b => b.id === Number(c.bill_id)))){
    const maigres = await chargerChallengeBills();
    if(maigres) _challengeParId = new Map(maigres.map(b => [Number(b.id), b]));
  }
  // Le cache vient d'arriver : re-rend les listes de projets pour que les badges
  // « 🔥 N demandes » apparaissent (billCard les lit) et que le filtre ait de quoi filtrer.
  renderBills();
  renderApercuBills();
  return challengedCache;
}

// Partage social d'un projet challengé — accès DIRECT en un clic (pas de
// copier-coller). Message : « X personnes contestent le projet de loi n° N —
// [titre]. Connectez-vous pour appuyer cette demande : [lien] ». X et « Copier »
// portent le texte complet ; Facebook n'affiche que l'aperçu du lien (règle FB,
// pas contournable) — le bouton reste direct quand même.
function shareChallenge(billId, count, platform, evt){
  if(evt) evt.stopPropagation();
  const isEn = currentLang === 'en';
  const b = projetChallenge(billId);
  const num = b ? b.num : '';
  const title = b ? (isEn ? (b.titleEn || b.title) : b.title) : '';
  const n = Number(count).toLocaleString(isEn ? 'en-CA' : 'fr-CA');
  const url = 'https://dossiersaskatchewan.ca/' + paramLangue(true);
  const text = isEn
    ? `${n} people are challenging Bill no. ${num} — ${title}. Sign in to support this request:`
    : `${n} personnes contestent le projet de loi n° ${num} — ${title}. Connectez-vous pour appuyer cette demande :`;
  if(platform === 'x'){
    window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url), '_blank', 'noopener,width=600,height=520');
  } else if(platform === 'fb'){
    window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url), '_blank', 'noopener,width=600,height=520');
  } else { // copier
    copierLien(text + ' ' + url, evt, isEn);
  }
}

// Copie dans le presse-papiers, avec accusé de réception SUR le bouton cliqué :
// son libellé devient ✓ pendant une seconde et demie.
//
// ⚠️ Ne pas revenir à une alert(). C'était le comportement d'origine : une
// fenêtre modale à fermer pour apprendre qu'un lien avait été copié — plus
// d'effort que l'action elle-même, et deux clics pour un.
function copierLien(texte, evt, isEn){
  // Capté MAINTENANT : evt.currentTarget devient null dès la fin de la
  // distribution de l'événement, donc inutilisable depuis un .then().
  const bouton = evt && evt.target && evt.target.closest ? evt.target.closest('button') : null;
  const confirmer = () => {
    if(!bouton || bouton.dataset.repos) return;
    bouton.dataset.repos = bouton.textContent;
    bouton.textContent = '✓';
    bouton.classList.add('copie');
    setTimeout(() => {
      bouton.textContent = bouton.dataset.repos;
      delete bouton.dataset.repos;
      bouton.classList.remove('copie');
    }, 1500);
  };
  (navigator.clipboard ? navigator.clipboard.writeText(texte) : Promise.reject())
    .then(confirmer)
    // Repli seulement en cas d'échec réel (presse-papiers refusé) : là une
    // fenêtre se justifie, c'est le seul moyen de laisser copier à la main.
    .catch(() => prompt(isEn ? 'Copy this:' : 'Copiez ceci :', texte));
}

// Partage d'un projet de loi (onglet Projets). Message neutre + lien profond
// /projets-de-loi?pl=NUM qui ouvre directement le projet à l'arrivée.
// Trois destinations : 𝕏, Facebook, copier.
// LE BOUTON CAFÉ sous les boutons de partage (porté de DossierQuébec, 3 nov. 2026).
// Libellés fixes, un par projet, sans répétition ; renderBills remet le compteur à zéro.

function shareBill(billId, platform, evt){
  if(evt) evt.stopPropagation();
  const isEn = currentLang === 'en';
  const b = bills.find(x => x.id === Number(billId));
  if(!b) return;
  const title = isEn ? (b.titleEn || b.title) : b.title;
  // L'adresse de la page du projet (scripts/build-bill-pages.js) : c'est elle que Google indexe.
  const url = 'https://dossiersaskatchewan.ca' + adresseProjet(b, true);
  const text = isEn
    ? `Bill ${b.num} — ${title}`
    : `Projet de loi n° ${b.num} — ${title}`;
  if(platform === 'x'){
    window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url), '_blank', 'noopener,width=600,height=520');
  } else if(platform === 'fb'){
    window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url), '_blank', 'noopener,width=600,height=520');
  } else if(platform === 'threads'){
    window.open('https://www.threads.net/intent/post?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener,width=600,height=640');
  } else if(platform === 'bsky'){
    window.open('https://bsky.app/intent/compose?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener,width=600,height=640');
  } else if(platform === 'reddit'){
    window.open('https://www.reddit.com/submit?url=' + encodeURIComponent(url) + '&title=' + encodeURIComponent(text), '_blank', 'noopener,width=760,height=640');
  } else if(platform === 'li'){
    window.open('https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url), '_blank', 'noopener,width=600,height=560');
  } else { // copier
    copierLien(text + ' ' + url, evt, isEn);
  }
}

// L'adresse d'un projet : sa page à lui, /projets-de-loi/NUM-LÉGISLATURE (scripts/build-bill-pages.js).
// Les anciens liens /projets-de-loi?pl=NUM continuent d'ouvrir le projet (openBillFromQuery).
const LEGISLATURE_SK = 30;
function adresseProjet(b, avecLangue){
  const leg = b.legislature || LEGISLATURE_SK;
  return `/projets-de-loi/${encodeURIComponent(b.num)}-${leg}` + (avecLangue ? paramLangue(true) : '');
}

// Lien profond : /projets-de-loi/NUM-LÉG ou /projets-de-loi?pl=NUM → ouvre directement ce projet.
function openBillFromQuery(){
  const params = new URLSearchParams(location.search);
  // Page d'un projet : /projets-de-loi/NUM-LÉGISLATURE (scripts/build-bill-pages.js).
  const page = location.pathname.match(/^\/projets-de-loi\/(\d+)-(\d+)\/?(?:\.html)?$/);
  const pl = page ? page[1] : params.get('pl');
  if(!pl) return;
  // Le numéro n'est pas unique (PL 1, PL 2… reviennent à chaque session) : quand le lien porte
  // aussi l'id (courriels d'alerte, Mes dossiers), c'est lui qui choisit.
  const id = params.get('id');
  const b = (page && bills.find(x => String(x.num) === page[1] && String(x.legislature) === page[2]))
    || (id && bills.find(x => String(x.id) === id)) || bills.find(x => String(x.num) === String(pl));
  if(!b) return;
  // S'assurer qu'on est bien sur l'onglet Projets (au cas où le lien arrive
  // ailleurs, ex. /?pl=NUM) — sans toucher à l'URL (fromHistory).
  if(viewFromPath() !== 'projets'){ goToTab('projets', { fromHistory: true, noScroll: true }); }
  // Le projet doit passer le filtre courant : on force « tous » + recherche vide.
  billsQuickFilter = 'tous';
  billsExtras.clear();
  // ⚠️ ET il doit être DANS LA FENÊTRE affichée. Depuis que la liste se limite à
  // 10 projets, un lien partagé vers un projet plus bas ne trouvait plus sa carte
  // dans le DOM : le lien semblait simplement ne rien faire. On ouvre donc assez
  // de pages pour l'inclure. (Le tri est le même que dans renderBills.)
  const ordonnes = [...bills].sort((x, y) => {
    const dx = x.lastActivity || '', dy = y.lastActivity || '';
    if(!dx && !dy) return 0;
    if(!dx) return 1;
    if(!dy) return -1;
    return billsSortDir === 'desc' ? dy.localeCompare(dx) : dx.localeCompare(dy);
  });
  const rang = ordonnes.findIndex(x => x.id === b.id);
  if(rang >= 0) billsShown = Math.max(billsShown, Math.ceil((rang + 1) / BILLS_STEP) * BILLS_STEP);
  const sb = document.getElementById('searchBills'); if(sb) sb.value = '';
  renderBills();
  const domId = 'bill-summary-full-' + b.id;
  const summary = document.getElementById(domId);
  if(summary){
    if(!summary.classList.contains('open')) toggleBillSummary(domId);
    const card = summary.closest('.bill');
    if(card) setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
}

async function renderChallenged(){
  const el = document.getElementById('challengedList');
  // Le palmarès se charge MÊME quand la section n'est pas sur cette page : la page des
  // projets en a besoin pour son filtre « 🔥 Challengés » et pour les badges de ses cartes.
  // Les pages qui n'affichent ni l'un ni l'autre (votes, ministres…) n'appellent rien.
  if(el || document.getElementById('billsList')) await chargerChallenges();
  if(!el) return;   // vue absente de cette page
  const isEn = currentLang === 'en';
  const fmt = n => n.toLocaleString(isEn ? 'en-CA' : 'fr-CA');
  const titleEl = document.getElementById('challengedTitle');
  const subEl = document.getElementById('challengedSub');
  if(titleEl) titleEl.textContent = ASSEMBLY.dissolved
    ? (isEn ? 'Bills citizens had challenged' : 'Projets que les citoyen·ne·s avaient challengés')
    : (isEn ? 'Bills challenged by citizens' : 'Projets challengés par les citoyen·ne·s');
  // Pendant la dissolution, on ne promet plus de pétition : ces projets sont morts
  // au feuilleton, on présente donc la section comme une trace de la législature.
  if(subEl) subEl.textContent = ASSEMBLY.dissolved
    ? (isEn
        ? 'Demands made before the Assembly was dissolved — these bills died with it and would have to start over'
        : 'Demandes faites avant la dissolution — ces projets sont morts avec elle et devraient repartir de zéro')
    : (isEn
        ? `The moment one person asks for an explanation, the bill appears here — pile on in one click; at ${fmt(PETITION_THRESHOLD)}, we push for a petition.`
        : `Dès qu'une personne demande une explication, le projet apparaît ici — appuyez en un clic ; à ${fmt(PETITION_THRESHOLD)}, on pousse pour une pétition.`);

  const challenged = (challengedCache || [])
    .map(c => ({ cnt: Number(c.cnt), bill: projetChallenge(c.bill_id) }))
    .filter(c => c.bill && c.cnt >= CHALLENGE_DISPLAY_MIN)
    .sort((a, b) => b.cnt - a.cnt)
    .slice(0, CHALLENGE_DISPLAY_MAX);

  if(challenged.length){
    // Cartes compactes en GRILLE 3 colonnes, fidèles à la maquette
    // (Apercu.dc.html) : nº bleu 900 + badge noir/jaune 🔥 N, titre 700,
    // étape en bas séparée d'une bordure — plus le bouton « Demander »
    // (3 états, projets actifs seulement) et le partage direct.
    el.classList.add('ch-grid');
    // Si la donnée a changé et que la page courante n'existe plus, on recale.
    challengedPage = Math.min(challengedPage, Math.ceil(challenged.length / 3) - 1);
    const pageStart = challengedPage * 3;
    el.innerHTML = challenged.map((c, idx) => {
      const b = c.bill;
      const cnt = c.cnt;
      const title = isEn ? (b.titleEn || b.title) : b.title;
      const numLabel = isEn ? `Bill ${b.num}` : `PL Nº ${b.num}`;
      const flames = '🔥'.repeat(Math.max(1, CHALLENGE_TIERS.filter(t => cnt >= t).length));
      const stepLabels = isEn ? stepsEn : steps;
      const stageIdx = Math.max(0, Math.min(stepLabels.length - 1, displayStep(b.step) - 1));
      const stageLabel = b.status === 'encours' && loiVivante(b) ? stepLabels[stageIdx] : statusLabel(b.status, b.step);
      const petition = cnt >= PETITION_THRESHOLD
        ? `<div class="ch-petition">⚑ ${isEn ? 'Petition threshold reached' : 'Seuil de pétition atteint'}</div>` : '';
      const canFlag = peutEtreChallenge(b);
      const isFlagged = !!myFlaggedBills[b.id];
      const flagBtnId = 'demand-ch-' + b.id;
      let demandBtn = '';
      if(canFlag){
        if(!currentUser){
          demandBtn = `<button class="ch-demand" onclick="event.stopPropagation(); goToAccount()">🔒 ${isEn ? 'Sign in to challenge' : 'Se connecter pour challenger'}</button>`;
        } else if(isFlagged){
          demandBtn = `<button class="ch-demand on" id="${flagBtnId}" title="${isEn ? 'Click to remove your challenge' : 'Cliquer pour retirer votre challenge'}" onclick="event.stopPropagation(); toggleChallenge(${b.id}, '${flagBtnId}')">✓ ${isEn ? 'Challenged — remove' : 'Challengé — retirer'}</button>`;
        } else {
          demandBtn = `<button class="ch-demand" id="${flagBtnId}" onclick="event.stopPropagation(); toggleChallenge(${b.id}, '${flagBtnId}')">✋ ${isEn ? 'Ask for an explanation' : 'Demander une explication'}</button>`;
        }
      }
      return `<div class="ch-card${(idx < pageStart || idx >= pageStart + 3) ? ' ch-hidden' : ''}" onclick="goToTab('projets')">
        <div class="ch-top">
          <span class="ch-num">${numLabel}</span>
          <span class="ch-badge">${flames} ${fmt(cnt)}</span>
        </div>
        ${(() => {
          // « En bref » dans la bande : même phrase, carte plus étroite. Trois lignes au plus.
          const court = b.enBref && (isEn ? b.enBref.en : b.enBref.fr);
          if (!court) return `<div class="ch-title">${title}</div>`;
          const frOff = !isEn && b.titreFrOfficiel;
          const etiq = frOff ? 'Titre officiel :' : (isEn ? 'Official title:' : 'Titre officiel, en anglais :');
          return `<div class="sur-titre-officiel">${frOff ? b.title : (b.titleEn || b.title)}${etiq.includes('en anglais') ? ' <span class="sur-titre-langue">(titre officiel, en anglais)</span>' : ''}</div>`
            + `<div class="ch-title ch-enbref"><span class="enbref-tag">${isEn ? 'In short' : 'En bref'} · </span>${court}</div>`;
        })()}
        ${petition}
        <div class="ch-stage">${stageLabel}</div>
        ${demandBtn}
        <div class="ch-share">
          <span>${isEn ? 'Share:' : 'Partager :'}</span>
          <button onclick="event.stopPropagation(); shareChallenge(${b.id}, ${cnt}, 'x', event)" aria-label="Partager sur X">𝕏</button>
          <button onclick="event.stopPropagation(); shareChallenge(${b.id}, ${cnt}, 'fb', event)" aria-label="Partager sur Facebook">FB</button>
          <button onclick="event.stopPropagation(); shareChallenge(${b.id}, ${cnt}, 'copy', event)" aria-label="Copier">⧉</button>
        </div>
      </div>`;
    }).join('');
    const moreBtn = document.getElementById('chMoreBtn');
    if(moreBtn) moreBtn.style.display = challenged.length > 3 ? '' : 'none';
  } else {
    el.classList.remove('ch-grid');
    const moreBtn = document.getElementById('chMoreBtn');
    if(moreBtn) moreBtn.style.display = 'none';
    el.innerHTML = `<div style="background:var(--card); border:1px dashed var(--line); border-radius:var(--radius); padding:22px 18px; text-align:center; color:var(--slate);">
      <div style="font-size:26px; margin-bottom:8px;">🔎</div>
      <div style="font-size:14px; line-height:1.65; max-width:580px; margin:0 auto;">${isEn
        ? `No one has asked for an explanation yet. The moment someone does, the bill shows up here — ask for an explanation on any active bill to get the ball rolling.`
        : `Personne n'a encore demandé d'explication. Dès qu'une personne le fait, le projet apparaît ici — demandez une explication sur n'importe quel projet actif pour lancer le bal.`}</div>
      <button class="sort-toggle" style="margin-top:14px; cursor:pointer;" onclick="goToTab('projets')">${isEn ? 'Go to bills →' : 'Aller aux projets de loi →'}</button>
    </div>`;
  }
}

// « Voir plus » : REMPLACE les 3 cartes visibles par les 3 suivantes
// (slide-in décalé de 80 ms par carte), et reboucle au début après la
// dernière page.
function showMoreChallenged(){
  const cards = Array.from(document.querySelectorAll('#challengedList .ch-card'));
  if(cards.length <= 3) return;
  const pages = Math.ceil(cards.length / 3);
  challengedPage = (challengedPage + 1) % pages;
  const start = challengedPage * 3;
  cards.forEach((card, i) => {
    const show = i >= start && i < start + 3;
    card.classList.remove('ch-reveal');
    card.classList.toggle('ch-hidden', !show);
    if(show){
      void card.offsetWidth; // force le redémarrage de l'animation
      card.classList.add('ch-reveal');
      card.style.animationDelay = ((i - start) * 0.08) + 's';
    }
  });
}

// (deputeById et voteById sont construits dans chargerDonnees.)


// Proxy de présence : l'Assemblée ne publie pas d'assiduité en tant que telle
// (voir onglet « D'où viennent ces données »). Le meilleur indicateur public est
// le taux de participation aux votes nominaux enregistrés — même méthode que les
// médias (ex. Radio-Canada). Calculé depuis le premier vote où la personne
// apparaît (approximation honnête du début de son mandat actuel, sans donnée
// externe inventée), jusqu'au dernier vote scrapé.
// L'index « qui a participé à quels votes » se reconstruisait ici à chaque chargement de page,
// en parcourant le détail nominatif des 735 votes. Il est maintenant calculé au build et livré
// sous forme de taux déjà faits, dans `presences` (voir scrapers/build-votes-data.js).
// Le président de l'Assemblée (Speaker) ne vote que pour départager une égalité (règle 40 du
// Règlement de l'Assemblée : « In case of an equality of votes, the Speaker shall give a casting
// vote »), pour préserver
// sa neutralité : un taux de présence nul ne veut donc pas dire « absent ». Saskatchewan : SEUL le
// président est mis à part. Vérifié dans les données le 30 sept. 2026 : sur 34 votes nominatifs,
// le président (Todd Goudy) n'apparaît jamais, alors que le vice-président (Blaine McLeod, élu le
// 26 nov. 2024) et les vice-présidents des comités pléniers votent presque toujours.
// Le président n'est pas écrit ici : scrapers/deputes.js le lit chaque jour en tête de la page
// MLAs de l'Assemblée et le marque `speaker` (6e valeur de deputesRaw).
function presidingRoleNote(name, isEn){
  const bareName = norm(name.replace(/\s*\([^)]*\)\s*/g, '').trim());
  const president = (typeof deputesRaw !== 'undefined' ? deputesRaw : []).find((d) => d[5] === 'speaker' && norm(d[0]) === bareName);
  return president ? (isEn ? 'Speaker of the Legislative Assembly' : 'Président de l’Assemblée législative') : null;
}

// La légende de la présence (gabarit.html, #legendePresence), sous la composition de l'Assemblée :
// une échelle 0-100 % avec l'étendue réelle et la médiane, calculées ici à partir de `presences`.
// La présidence et les vice-présidences sont laissées de côté (elles ne votent pas en présidant).
// Pas de couleur de jugement : des faits, pour situer un chiffre, rien de plus.
// Les taux de l'Assemblée, présidence exclue, et leur médiane : calculés une fois, partagés par la
// légende et par la couleur de chaque élu (vert à la médiane ou au-dessus, jaune en dessous —
// Martin, 22 sept. 2026). Le seuil suit donc les données, sans chiffre fixé à la main.
let _tauxPresence = null;
function tauxPresence(){
  if(_tauxPresence) return _tauxPresence;
  const taux = (typeof deputesRaw !== 'undefined' ? deputesRaw : [])
    .filter(d => !presidingRoleNote(d[0], false))
    .map(d => attendanceForAssnatId(d[4])?.rate)
    .filter(r => typeof r === 'number')
    .sort((a, b) => a - b);
  if(!taux.length) return null;   // données pas encore là : on ne garde rien en mémoire
  const medianeDe = (a) => { const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2); };
  const mediane = medianeDe(taux);
  // Le second seuil : la médiane de ceux qui sont sous la médiane de l'Assemblée (Martin : « médiane
  // jaune et plus » en jaune, « médiane jaune et moins » sans couleur).
  const sous = taux.filter(r => r < mediane);
  const medianeJaune = sous.length ? medianeDe(sous) : mediane;
  return (_tauxPresence = { taux, min: taux[0], max: taux[taux.length - 1], mediane, medianeJaune });
}
// Trois groupes, tous calculés à partir des données (Martin, 22 sept. 2026) :
//   vert          à la médiane de l'Assemblée ou au-dessus ;
//   jaune         sous elle, mais à la médiane de ce groupe-là ou au-dessus ;
//   sans couleur  sous la médiane du jaune — une pastille neutre, pas de rouge : un vote manqué
//                 n'en dit pas la raison.
// Sans médiane connue, le chiffre seul.
function groupePresence(rate){
  const t = tauxPresence();
  if(!t || typeof rate !== 'number') return null;
  return rate >= t.mediane ? 'haute' : rate >= t.medianeJaune ? 'moyenne' : 'neutre';
}
function pastillePresence(rate, isEn){
  const texte = isEn ? `${rate}%` : `${rate} %`;
  const groupe = groupePresence(rate);
  if(!groupe) return texte;
  const t = tauxPresence();
  const titre = {
    haute: isEn ? `At or above the Assembly's median (${t.mediane}%)` : `À la médiane de l'Assemblée (${t.mediane} %) ou au-dessus`,
    moyenne: isEn ? `Below the Assembly's median (${t.mediane}%), at or above ${t.medianeJaune}%` : `Sous la médiane de l'Assemblée (${t.mediane} %), à ${t.medianeJaune} % ou plus`,
    neutre: isEn ? `Below ${t.medianeJaune}%` : `Sous ${t.medianeJaune} %`,
  }[groupe];
  return `<span class="presence-pastille presence-${groupe}" title="${titre}">${texte}</span>`;
}

// Une pastille par législature sur les cartes (Martin, 30 oct. 2026, option C) : présence aux votes et
// projets de loi parrainés. Deux pastilles visibles ; au-delà, des flèches font circuler de l'une à l'autre.
const ordinalLeg = (n, isEn) => isEn ? n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th') : n + 'e';
function pastillesLegislatures(name, dep, att, presidingShort, isEn){
  const cour = historiqueLeg.courante || 30;
  const presencesPassees = historiqueLeg.presences || {}, plPasses = historiqueLeg.pl || {};
  const siens = billsSponsoredBy(name);
  const plTxt = (pl, lois, leg) => lienParrain(name, leg, cour, `${pl} ${isEn ? (pl === 1 ? 'bill sponsored' : 'bills sponsored') : (pl > 1 ? 'PL parrainés' : 'PL parrainé')}${lois ? ` · ${lois} ${isEn ? (lois > 1 ? 'laws' : 'law') : (lois > 1 ? 'lois' : 'loi')}` : ''}`, pl, isEn);
  const blocs = [{ leg: cour, pres: presidingShort || (att ? pastillePresence(att.rate, isEn) : (isEn ? 'n/a' : 'n/d')), pl: plTxt(siens.length, siens.filter((b) => b.status === 'sanctionne').length, cour) }];
  const nom = norm(name.replace(/\s*\([^)]*\)\s*/g, ''));
  const legs = new Set([...Object.keys(presencesPassees), ...Object.keys(plPasses)]);
  for (const l of [...legs].map(Number).filter((l) => l !== cour).sort((a, b) => b - a)) {
    const taux = dep ? presencesPassees[l]?.[dep.assnatId] : null;
    const pl = plPasses[l]?.[nom];
    if (taux == null && !pl) continue;   // pas élu·e dans cette législature
    blocs.push({ leg: l, pres: taux != null ? `${taux}${isEn ? '%' : ' %'}` : (isEn ? 'n/a' : 'n/d'), pl: plTxt(pl ? pl[0] : 0, pl ? pl[1] : 0, l), passe: true });
  }
  const fleches = blocs.length > 2;
  return `<div class="leg-ruban" data-debut="0">${fleches ? `<button class="leg-fleche" type="button" aria-label="${isEn ? 'More recent' : 'Plus récente'}" onclick="event.stopPropagation(); defilerLeg(this, -1)">‹</button>` : ''}${blocs.map((b, i) => `<div class="leg-bloc${b.passe ? ' leg-passe' : ''}${i > 1 ? ' leg-cache' : ''}"><div class="leg-num">${ordinalLeg(b.leg, isEn)} ${isEn ? 'Legislature' : 'législature'}</div><div class="leg-pres">${isEn ? 'attendance' : 'présence'} ${b.pres}</div><div>${b.pl}</div></div>`).join('')}${fleches ? `<button class="leg-fleche" type="button" aria-label="${isEn ? 'Earlier' : 'Plus ancienne'}" onclick="event.stopPropagation(); defilerLeg(this, 1)">›</button>` : ''}</div>`;
}
// La même chose sur une ligne pour la liste des député·e·s (Martin, 30 oct. 2026) :
// « 30e · 71 % · 2 PL | 29e · 80 % · 5 PL ». La législature en cours d'abord, les autres en gris.
function ligneLegislatures(name, dep, att, isEn){
  const cour = historiqueLeg.courante || 30;
  const presencesPassees = historiqueLeg.presences || {}, plPasses = historiqueLeg.pl || {};
  const nom = norm(name.replace(/\s*\([^)]*\)\s*/g, ''));
  const morceaux = [`<span class="leg-seg leg-ligne-cour leg-premier">${ordinalLeg(cour, isEn)} · ${att ? pastillePresence(att.rate, isEn) : (isEn ? 'n/a' : 'n/d')} · ${lienParrain(name, cour, cour, `${billsSponsoredBy(name).length} PL`, billsSponsoredBy(name).length, isEn)}</span>`];
  const legs = new Set([...Object.keys(presencesPassees), ...Object.keys(plPasses)]);
  for (const l of [...legs].map(Number).filter((l) => l !== cour).sort((a, b) => b - a)) {
    const taux = dep ? presencesPassees[l]?.[dep.assnatId] : null;
    const pl = plPasses[l]?.[nom];
    if (taux == null && !pl) continue;
    morceaux.push(`<span class="leg-seg leg-ligne-passe${morceaux.length > 1 ? ' leg-cache' : ''}"><span class="leg-ligne-sep"> | </span>${ordinalLeg(l, isEn)} · ${taux != null ? `${taux}${isEn ? '%' : ' %'}` : (isEn ? 'n/a' : 'n/d')} · ${lienParrain(name, l, cour, `${pl ? pl[0] : 0} PL`, pl ? pl[0] : 0, isEn)}</span>`);
  }
  // Plus de deux législatures : une petite flèche fait circuler les plus anciennes (Martin, 30 oct. 2026).
  const fleche = morceaux.length > 2 ? ` <button class="leg-fleche leg-fleche-ligne" type="button" aria-label="${isEn ? 'Other legislatures' : 'Autres législatures'}" onclick="event.stopPropagation(); defilerLeg(this, 1, true)">›</button>` : '';
  return `<span class="leg-ruban leg-ruban-ligne" data-debut="0">${morceaux.join('')}${fleche}</span>`;
}
// « 5 PL parrainés » mène à la liste de ces projets, archives comprises (Martin, 30 oct. 2026) :
// /projets-de-loi?parrain=Nom, ou ?archives=43&parrain=Nom pour une législature terminée.
function lienParrain(name, leg, cour, texte, nombre, isEn){
  if(!nombre || (leg !== cour && !archivesDispo.includes(Number(leg)))) return texte;   // législature sans archive : pas de lien
  const q = new URLSearchParams();
  if(leg !== cour) q.set('archives', leg);
  q.set('parrain', name.replace(/\s*\([^)]*\)\s*/g, ''));
  if(!isEn) q.set('lang', 'fr');
  return `<a class="leg-lien" href="/projets-de-loi?${q}" onclick="event.stopPropagation()">${texte}</a>`;
}
function defilerLeg(bouton, sens, enBoucle){
  const ruban = bouton.closest('.leg-ruban');
  const blocs = [...ruban.querySelectorAll('.leg-bloc, .leg-seg')];
  let debut = Number(ruban.dataset.debut) + sens;
  // Sur la ligne de la liste, une seule flèche : arrivée au bout, elle revient à la législature en cours.
  if(enBoucle && debut > blocs.length - 2) debut = 0;
  debut = Math.max(0, Math.min(blocs.length - 2, debut));
  ruban.dataset.debut = debut;
  blocs.forEach((b, i) => { b.classList.toggle('leg-cache', i < debut || i > debut + 1); b.classList.toggle('leg-premier', i === debut); });
}
window.defilerLeg = defilerLeg;

function renderLegendePresence(){
  const boite = document.getElementById('lpEchelle');
  if(!boite) return;
  const isEn = currentLang === 'en';
  const t = tauxPresence();
  if(!t){ boite.innerHTML = ''; return; }
  const { taux, min, max, mediane, medianeJaune } = t;
  const pct = (n) => isEn ? `${n}%` : `${n} %`;
  // Combien d'élu·e·s dans chaque groupe (même règle que les pastilles : groupePresence).
  const nbVert = taux.filter(r => groupePresence(r) === 'haute').length;
  const nbJaune = taux.filter(r => groupePresence(r) === 'moyenne').length;
  const nbNeutre = taux.length - nbVert - nbJaune;
  // L'étiquette de la médiane, au-dessus de la barre, ancrée du côté où il y a de la place
  // (à 86 %, centrée, elle débordait à droite sur téléphone).
  const ancre = mediane > 60 ? 'droite' : mediane < 40 ? 'gauche' : 'centre';
  boite.innerHTML = `
    <div class="lp-repere-ligne" aria-hidden="true"><span class="lp-repere lp-ancre-${ancre}" style="left:${mediane}%">${isEn ? 'median' : 'médiane'} ${pct(mediane)}</span></div>
    <div class="lp-barre" aria-hidden="true" style="--mediane:${mediane}%; --mediane-jaune:${medianeJaune}%">
      <span class="lp-mediane" style="left:${mediane}%"></span>
      <span class="lp-mediane lp-mediane-jaune" style="left:${medianeJaune}%"></span>
    </div>
    <div class="lp-bornes" aria-hidden="true"><span>${pct(0)}</span><span>${pct(100)}</span></div>
    <ul class="lp-groupes">
      <li><span class="presence-pastille presence-haute">${isEn ? 'Green' : 'Vert'} (${nbVert})</span> ${isEn ? `${pct(mediane)} or more — the Assembly's median` : `${pct(mediane)} et plus — la médiane de l'Assemblée`}</li>
      <li><span class="presence-pastille presence-moyenne">${isEn ? 'Yellow' : 'Jaune'} (${nbJaune})</span> ${isEn ? `${pct(medianeJaune)} to ${pct(mediane - 1)} — ${pct(medianeJaune)} is the median of those below ${pct(mediane)}` : `de ${pct(medianeJaune)} à ${pct(mediane - 1)} — ${pct(medianeJaune)} est la médiane des élu·e·s sous ${pct(mediane)}`}</li>
      <li><span class="presence-pastille presence-neutre">${isEn ? 'No colour' : 'Sans couleur'} (${nbNeutre})</span> ${isEn ? `below ${pct(medianeJaune)}` : `moins de ${pct(medianeJaune)}`}</li>
    </ul>
    <p class="lp-legende-chiffres">${isEn
      ? `Across the ${taux.length} members counted: from ${pct(min)} to ${pct(max)}; half are at ${pct(mediane)} or more.**`
      : `Chez les ${taux.length} élu·e·s comptés : de ${pct(min)} à ${pct(max)} ; la moitié est à ${pct(mediane)} ou plus.**`}</p>`;
}

function attendanceForAssnatId(assnatId){
  if(assnatId == null) return null;
  // Les clés de `presences` viennent d'un JSON : ce sont des chaînes, pas des nombres.
  return (typeof presences !== 'undefined' && presences[assnatId]) || null;
}
function resolveDepute(name){
  // Même convention que sponsorParty()/findDeputeEmail() : un nom peut porter un
  // suffixe "(Circonscription)" quand deux élu·e·s partagent le même nom (ex.
  // les deux "Eric Girard" — un vrai homonyme, pas une erreur). Si le nom est
  // ambigu sans ce suffixe et qu'aucune circonscription ne permet de trancher,
  // on refuse de deviner plutôt que de risquer d'attribuer les votes d'une
  // personne à une autre.
  const ridingMatch = name.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const bareName = ridingMatch ? ridingMatch[1].trim() : name;
  const ridingHint = ridingMatch ? ridingMatch[2].trim() : null;
  const candidates = deputes.filter(d => norm(d.name) === norm(bareName));
  return ridingHint ? candidates.find(d => norm(d.riding) === norm(ridingHint)) : (candidates.length === 1 ? candidates[0] : null);
}
function computeAttendance(name){
  const dep = resolveDepute(name);
  if(!dep) return null;
  return attendanceForAssnatId(dep.assnatId);
}

function partyCounts(pairs){
  const counts = {};
  for(const [, party] of pairs) counts[party] = (counts[party] || 0) + 1;
  return Object.keys(partyColors).filter(p => counts[p]).map(p => [p, counts[p]]);
}
function partyBreakdownHtml(pairs){
  if(!pairs.length) return '';
  return partyCounts(pairs).map(([p, n]) => `<span style="color:${partyColors[p]}">${n} ${p}</span>`).join('');
}

let votesShown = 6; // on montre les 6 plus récents ; « Voir 6 de plus » ajoute 6
function loadMoreVotes(){ votesShown += 6; renderVotes(); }

function renderVotes(keyword){
  renderArchivesNote();
  if(!document.getElementById('votesList')) return;   // vue absente de cette page
  const isEn = currentLang === 'en';
  keyword = keyword !== undefined ? keyword : (document.getElementById('searchVotes')?.value || '');
  const kw = norm(keyword);
  // Votes ET motions, les plus récents d'abord (les gens peuvent chercher un
  // projet de loi précis via la recherche).
  // La recherche est évaluée UNE fois par vote, puis mémorisée dans un Set : les
  // quatre compteurs du filtre rapide et la liste elle-même la consultent, et
  // bills.find() par vote × cinq passes coûterait ~400 000 comparaisons par frappe.
  const correspondants = new Set(votes.filter(v=>{
    if(!kw) return true;
    const bill = v.billId ? bills.find(b=>b.id===v.billId) : null;
    const haystack = norm([v.subject, v.stage, bill?bill.title:'', v.billNum?('projet de loi n° '+v.billNum):''].join(' '));
    return haystack.includes(kw);
  }).map(v=>v.id));
  const correspondRecherche = v => correspondants.has(v.id);
  renderVotesQuickFilters(correspondRecherche);
  const full = votes.filter(v => correspondRecherche(v) && voteAdmisParFiltre(v, votesQuickFilter))
    .sort((a,b)=> (b.date||'').localeCompare(a.date||''));
  const list = full.slice(0, votesShown);

  const billLabel = isEn ? 'BILL NO.' : 'PROJET DE LOI N°';
  const pourLabel = isEn ? 'yeas' : 'pour';
  const contreLabel = isEn ? 'nays' : 'contre';
  const abstLabel = isEn ? 'abstentions' : 'abstention';
  const srcNote = isEn ? 'Official source (vote detail page)' : 'Source officielle (page de détail du vote)';
  const sponsorLabel = isEn ? 'Sponsor' : 'Parrain';

  const el = document.getElementById('votesList');
  el.innerHTML = list.length ? list.map(v=>{
    // La Saskatchewan ne consigne pas d'abstention : totals.abstentions vaut null, et la case
    // disparaît (afficher « 0 abstention » laisserait croire qu'on l'a mesuré).
    const avecAbst = v.totals.abstentions !== null && v.totals.abstentions !== undefined;
    const total = v.totals.pour + v.totals.contre + (v.totals.abstentions || 0);
    const bill = v.billId ? bills.find(b=>b.id===v.billId) : null;
    const stage = isEn ? v.stage : (v.stageFr || v.stage);
    const title = bill ? (isEn ? (bill.titleEn||bill.title) : bill.title) : v.subject;
    const domId = 'nominal-' + v.id;
    const wrapId = `votecard-${v.id}`;
    const whoLabel = isEn ? 'who voted what' : 'qui a voté quoi';
    const numLine = (v.billNum ? `${billLabel} ${v.billNum} — ` : '') + (stage ? stage + ' — ' : '') + v.date;
    const sponsorParty_ = bill && bill.sponsor ? sponsorParty(bill.sponsor) : null;
    const sponsorBadge = sponsorParty_ ? `<span class="depute-party" style="background:${partyColors[sponsorParty_]}; color:${partyText(sponsorParty_)}">${sponsorParty_}</span>` : '';
    const sponsorLine = bill && bill.sponsor ? `<div class="meta">${sponsorLabel} : ${bill.sponsor} ${sponsorBadge}</div>` : '';
    // Le résultat écrit au procès-verbal (« agreed to » / « negatived ») quand on l'a ; sinon
    // les chiffres.
    const isAdopted = v.result ? v.result === 'adopte' : v.totals.pour > v.totals.contre;
    const headTitle = (stage ? stage + ' — ' : '') + (v.billNum ? `${isEn ? 'Bill' : 'PL'} ${v.billNum}, ` : '') + title;
    const metaLine = `${v.date} · ${isEn ? 'Recorded division' : 'Vote nominal'}${stage ? ' · ' + stage : ''}`;
    const seg = (g) => total ? (v.totals[g]/total*100).toFixed(1) : 0;

    return `
      <div class="vote-card">
        <div class="vc-head" onclick="toggleVoteCard('vc-${v.id}', event)">
          <span class="result-badge ${isAdopted ? 'adopte' : 'rejete'}">${isAdopted ? (isEn ? 'Passed' : 'Adopté') : (isEn ? 'Rejected' : 'Rejeté')}</span>
          <div class="vc-head-main">
            <h3>${headTitle}</h3>
            <div class="vc-meta">${metaLine}</div>
          </div>
          <div class="vc-counts">
            <span class="vcc pour"><b>${v.totals.pour}</b> ${isEn?'yea':'pour'}</span>
            <span class="vcc contre"><b>${v.totals.contre}</b> ${isEn?'nay':'contre'}</span>
            ${avecAbst ? `<span class="vcc abst"><b>${v.totals.abstentions}</b> ${isEn?'abst.':'abst.'}</span>` : ''}
          </div>
          <span class="vc-toggle" id="vctog-vc-${v.id}">+</span>
        </div>
        <div class="bar" onclick="toggleVoteCard('vc-${v.id}', event)">
          <div class="seg pour" style="width:${seg('pour')}%"></div>
          <div class="seg contre" style="width:${seg('contre')}%"></div>
          <div class="seg abst" style="width:${seg('abstentions')}%"></div>
        </div>
        <div class="vc-detail" id="vc-${v.id}" data-vote="${v.id}">
          <div class="vc-pgrid"></div>
          <div class="vc-ncols"></div>
          <div class="vc-foot">
            <span class="vc-foot-note">${avecAbst
              ? (isEn ? 'An abstention is not a « no » vote — mission, illness, scheduling.' : 'Une abstention n\'est pas un vote « non » — mission, maladie, horaire.')
              : (isEn ? 'The Assembly does not record abstentions: an MLA who does not vote is simply not listed — which can mean a mission, an illness, a scheduling conflict.' : 'L\'Assemblée ne consigne pas d\'abstention : qui ne vote pas n\'est simplement pas nommé — mission, maladie, horaire.')}</span>
            <a class="bill-more" href="${v.url}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${isEn ? 'Official minutes → legassembly.sk.ca' : 'Procès-verbal officiel → legassembly.sk.ca'}</a>
          </div>
        </div>
      </div>
    `;
  }).join('') : `<div class="no-results">${isEn ? 'No vote matches this search.' : 'Aucun vote ne correspond à cette recherche.'}</div>`;
  // Barre jaune « Voir 6 de plus » (maquette) tant qu'il reste des votes.
  if(full.length > votesShown){
    const remaining = full.length - votesShown;
    const step = Math.min(6, remaining);
    el.innerHTML += `<button class="votes-more" onclick="loadMoreVotes()">${isEn
      ? `Show ${step} more — ${list.length} of ${full.length} shown`
      : `Voir ${step} de plus — ${list.length} sur ${full.length} affichés`}</button>`;
  } else if(full.length > 6){
    el.innerHTML += `<div class="votes-more-note">${isEn ? `All ${full.length} shown` : `Les ${full.length} affichés`}</div>`;
  }
  // (idem : le compteur de l accueil vient de stats.json.)
}

// Onglet Votes : ouvre/ferme le détail d'une carte (un seul ouvert à la fois).
// Le détail nominatif d'un vote — qui a voté quoi — ne voyage plus dans la page. Il pèse
// 1 032 ko pour les 735 votes, soit 61 % du poids de la page, alors qu'il ne s'affiche que
// dans la carte qu'on déplie. Il vit donc dans data/votes/<id>.json (~1,4 ko) et arrive au
// moment où on en a besoin. Une fois chargé, il reste en mémoire.
const _nominalCache = new Map();
async function nominalDuVote(voteId){
  if(_nominalCache.has(voteId)) return _nominalCache.get(voteId);
  const p = fetch(`${votesBase}/${encodeURIComponent(voteId)}.json`)
    .then(r => r.ok ? r.json() : null)
    // Un réseau qui tombe ne doit pas laisser la carte bloquée sur « chargement » pour
    // toujours : on oublie l'échec pour que la prochaine ouverture réessaie.
    .catch(() => null)
    .then(d => { if(!d) _nominalCache.delete(voteId); return d; });
  _nominalCache.set(voteId, p);
  return p;
}

// Les deux moitiés du détail : les boîtes par parti, puis les trois colonnes de noms.
function contenuNominal(v, nominal, isEn){
  // Boîtes par parti : une par parti RÉELLEMENT présent dans ce vote
  // (Pour/Contre/Abstentions comptés sur le détail nominatif officiel).
  // Sans abstentions consignées (Saskatchewan), ni ligne ni colonne « Abstentions ».
  const avecAbst = v.totals.abstentions !== null && v.totals.abstentions !== undefined;
  const camps = avecAbst ? ['pour','contre','abstentions'] : ['pour','contre'];
  // Un parti inconnu ce jour-là (changement de caucus le jour même du vote : voir
  // scrapers/sk-changements-caucus.js) est regroupé sous « non attribué », jamais deviné.
  const SANS = '—';
  const perParty = {};
  camps.forEach(g => (nominal[g]||[]).forEach(([id,party])=>{
    const cle = party || SANS;
    (perParty[cle] = perParty[cle] || {pour:0, contre:0, abstentions:0})[g]++;
  }));
  const partiesPresent = Object.keys(partyColors).filter(p => perParty[p])
    .concat(Object.keys(perParty).filter(p => !(p in partyColors)));
  const etiquette = (p) => p === SANS ? (isEn ? 'Party not assigned' : 'Parti non attribué') : p;
  const partyBoxes = partiesPresent.map(p => `
    <div class="vc-pbox">
      <div class="vc-phead" style="background:${partyColors[p]||'#999'}; color:${partyText(p)}">${etiquette(p)}</div>
      <div class="vc-pbody">
        <div class="vc-prow"><span style="color:var(--green)">${isEn?'Yea':'Pour'}</span><b>${perParty[p].pour}</b></div>
        <div class="vc-prow"><span style="color:var(--red)">${isEn?'Nay':'Contre'}</span><b>${perParty[p].contre}</b></div>
        ${avecAbst ? `<div class="vc-prow"><span style="color:var(--slate)">${isEn?'Abst.':'Abst.'}</span><b>${perParty[p].abstentions}</b></div>` : ''}
      </div>
    </div>`).join('');

  // Les colonnes nominatives défilables (nom + pastille de parti)
  const heads = isEn ? ['Yea','Nay','Abstentions'] : ['Pour','Contre','Abstentions'];
  const nominalCols = camps.map((g,i)=>{
    const pairs = nominal[g] || [];
    const cls = ['pour','contre','abst'][i];
    const body = pairs.length ? pairs.map(([id,party])=>{
      const dep = deputeById.get(id);
      const name = dep ? dep.name : ('#'+id);
      return `<div class="vc-nrow"><span class="vc-chip" style="background:${partyColors[party]||'#999'}"></span>${name}</div>`;
    }).join('') : `<div class="vc-empty">${isEn ? 'None' : 'Personne'}</div>`;
    return `<div class="vc-ncol">
      <div class="vc-nhead ${cls}">${heads[i]} — ${v.totals[g]}</div>
      <div class="vc-nbody">${body}</div>
    </div>`;
  }).join('');
  return { partyBoxes, nominalCols };
}

// Remplit le détail d'une carte, une seule fois. Rendu synchrone si le nominatif est déjà là,
// pour que le cas courant (rouvrir une carte) n'ait aucune latence.
async function remplirDetailVote(el){
  if(el.dataset.rempli) return;
  const voteId = el.dataset.vote;
  const v = votes.find(x => x.id === voteId);
  if(!v) return;
  const isEn = currentLang === 'en';
  const grille = el.querySelector('.vc-pgrid');
  const colonnes = el.querySelector('.vc-ncols');
  if(!_nominalCache.has(voteId)){
    colonnes.innerHTML = `<div class="vc-empty">${isEn ? 'Loading the names…' : 'Chargement des noms…'}</div>`;
  }
  const nominal = await nominalDuVote(voteId);
  if(!nominal){
    colonnes.innerHTML = `<div class="vc-empty">${isEn ? 'Could not load the names. Open the official record below.' : 'Les noms n\'ont pas pu être chargés. Le procès-verbal officiel est en dessous.'}</div>`;
    return;
  }
  const { partyBoxes, nominalCols } = contenuNominal(v, nominal, isEn);
  grille.innerHTML = partyBoxes;
  colonnes.innerHTML = nominalCols;
  el.dataset.rempli = '1';
}

function toggleVoteCard(id, evt){
  if(evt) evt.stopPropagation();
  const el = document.getElementById(id);
  if(!el) return;
  const willOpen = !el.classList.contains('open');
  if(willOpen) remplirDetailVote(el);
  document.querySelectorAll('.vc-detail.open').forEach(other=>{
    if(other === el) return;
    other.classList.remove('open');
    const t = document.getElementById('vctog-' + other.id);
    if(t) t.textContent = '+';
  });
  el.classList.toggle('open', willOpen);
  const tog = document.getElementById('vctog-' + id);
  if(tog) tog.textContent = willOpen ? '−' : '+';
}

// (Ici vivait toggleNominalGroup, qui dépliait un camp d'un vote parti par parti. Plus aucun
//  appelant depuis que la carte de vote affiche ses trois colonnes d'un coup — et c'était le
//  dernier endroit à lire v.nominal, qui ne voyage plus dans la page. Retiré le 21 sept. 2026.)

/* ---------------- NAV ---------------- */
/* ---------- Routage par URL (SEO : chaque onglet a sa propre adresse) ----------
   Les pages /ministres, /projets-de-loi, /votes, /lexique existent aussi en
   HTML pré-rendu (scripts/build-section-pages.js) : contenu visible sans JS et
   <title> propre, pour que Google les indexe séparément. Ici, côté client : on
   synchronise l'URL au clic et on ouvre le bon onglet si on arrive directement
   sur une de ces adresses. */
// /mon-dossier y est aussi : sans lui, la page se prenait pour l'accueil et portait son titre
// anglais (arrivé avec l'anglais qui suit enfin la navigation, 24 sept. 2026).
const VIEW_SLUGS = { apercu:'/', ministres:'/ministres', ministre:'/ministres', projets:'/projets-de-loi', votes:'/votes', 'nouvelles-lois':'/nouvelles-lois', archives:'/archives', lexique:'/lexique', promesses:'/promesses', bd:'/sources', mondossier:'/mon-dossier', regles:'/regles', lobby:'/lobbyisme' };
const SLUG_VIEWS = { '':'apercu', 'ministres':'ministres', 'ministres/':'ministre', 'deputes/':'ministre', 'projets-de-loi':'projets', 'votes':'votes', 'nouvelles-lois':'nouvelles-lois', 'archives':'archives', 'lexique':'lexique', 'promesses':'promesses', 'sources':'bd', 'mon-dossier':'mondossier', 'regles':'regles', 'lobbyisme':'lobby' };
// Titres FRANÇAIS seulement : le site est anglophone, l'anglais vient du <title> de la page
// (voir syncTitle).
const PAGE_META = {
  bd:        { fr:"Mises à jour du site — DossierSaskatchewan" },
  apercu:    { fr:"L'Assemblée législative de la Saskatchewan en clair — DossierSaskatchewan" },
  ministres: { fr:"Ministres et député·e·s de la Saskatchewan — DossierSaskatchewan" },
  // Page d'un ministre (/ministres/<slug>, scripts/build-minister-pages.js) : titre français dans la page.
  ministre:  { fr:'Ministre de la Saskatchewan — DossierSaskatchewan' },
  projets:   { fr:"Projets de loi de la Saskatchewan expliqués en clair — DossierSaskatchewan" },
  votes:     { fr:"Votes nominatifs à l'Assemblée législative — DossierSaskatchewan" },
  lexique:   { fr:"Lexique de l'Assemblée législative en clair — DossierSaskatchewan" },
  promesses: { fr:"Promesses électorales en Saskatchewan — DossierSaskatchewan" },
  mondossier:{ fr:"Mon dossier — DossierSaskatchewan" },
  regles:    { fr:"Les règles de sources du site — DossierSaskatchewan" },
  lobby:     { fr:"Le registre des lobbyistes de la Saskatchewan — DossierSaskatchewan" },
  archives:  { fr:"Archives de l'Assemblée législative de la Saskatchewan — DossierSaskatchewan" },
  'nouvelles-lois': { fr:"Nouvelles lois de la Saskatchewan, mois par mois — DossierSaskatchewan" },
};
function viewFromPath(){
  const seg = location.pathname.replace(/^\/+|\/+$/g, '').replace(/\.html$/, '');
  // Une page de projet de loi (/projets-de-loi/24-30, scripts/build-bill-pages.js) est la vue Projets.
  if(seg.startsWith('projets-de-loi/')) return 'projets';
  if(seg.startsWith('ministres/')) return SLUG_VIEWS['ministres/'];
  if(seg.startsWith('deputes/')) return SLUG_VIEWS['deputes/'];
  return SLUG_VIEWS[seg] || 'apercu';
}
const _titreEn = document.title;
function syncTitle(viewName){
  const m = PAGE_META[viewName]; if(!m) return;
  const fr = typeof currentLang !== 'undefined' && currentLang === 'fr';
  // La page d'un projet garde SON titre (« Bill 24 — … ») : le remplacer par celui de la liste
  // effaçait le titre de la page une seconde après l'arrivée. En français, seul « Bill » change.
  if(/^\/projets-de-loi\/\d+-\d+/.test(location.pathname)){
    document.title = fr ? _titreEn.replace(/^Bill /, 'Projet de loi ') : _titreEn;
    return;
  }
  // Fiche d'un·e ministre : son propre titre français, écrit par son build (meta dvq:titre-fr).
  const propre = document.querySelector('meta[name="dvq:titre-fr"]')?.content || document.getElementById('view-ministre')?.dataset.titreFr;
  if(propre){ document.title = fr ? propre : _titreEn; return; }
  document.title = fr ? m.fr : _titreEn;
}

// Même slug que scripts/build-minister-pages.js (slugMinistre).
// Chef·fe·s de l'opposition qui ont leur fiche (/deputes/<slug>, scripts/build-chefs-opposition.js).
const CHEFS_OPPOSITION = ['Carla Beck'];
function slugMinistre(nom){ return String(nom).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

function goToTab(viewName, opts){
  opts = opts || {};
  const target = document.getElementById('view-'+viewName);
  // Chaque vue a maintenant SA page. Si celle qu'on demande n'est pas ici, on y va pour de
  // vrai — avant, tout vivait dans le même document et il suffisait de basculer une classe.
  if(!target){
    const url = VIEW_SLUGS[viewName];
    if(url && !opts.fromHistory) location.href = url + paramLangue(true);
    return;
  }
  document.querySelectorAll('nav.tabs a[data-view]').forEach(a=>{
    const actif = a.dataset.view === (viewName === 'ministre' ? 'ministres' : viewName);
    a.classList.toggle('active', actif);
    if(actif) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  target.classList.add('active');
  closeMobileMenu();
  if(!opts.noScroll) window.scrollTo({top:0, behavior: opts.fromHistory ? 'auto' : 'smooth'});
  // Met l'URL à jour au clic (mais pas quand on répond à un back/forward).
  if(!opts.fromHistory && VIEW_SLUGS[viewName]){
    const url = VIEW_SLUGS[viewName];
    const here = (location.pathname.replace(/\.html$/, '') || '/');
    if(here !== url){ history.pushState({ view: viewName }, '', url + paramLangue(true)); }
  }
  syncTitle(viewName);
}

// Boutons Précédent/Suivant du navigateur.
window.addEventListener('popstate', ()=>{ goToTab(viewFromPath(), { fromHistory: true }); });

// La connexion vit désormais dans l'onglet Lexique (section « Compte & à
// propos »). Les boutons « Se connecter » y sautent et défilent jusqu'au bloc.
function goToAccount(){
  goToTab('lexique');
  setTimeout(()=>{
    const el = document.getElementById('sec-compte') || document.getElementById('accountBox');
    if(el) el.scrollIntoView({behavior:'smooth', block:'start'});
  }, 80);
}

document.querySelectorAll('nav.tabs a[data-view]').forEach(lien=>{
  lien.addEventListener('click', (e)=>{
    if(e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if(!document.getElementById('view-' + lien.dataset.view)) return;   // une autre page : le lien s'en charge
    e.preventDefault();
    goToTab(lien.dataset.view);
  });
});

document.querySelector('.brand-text')?.addEventListener('keydown', (e)=>{
  if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); goToTab('apercu'); }
});
// (Le logo-dossier qui flippait vers DossierCanada a été retiré — le listener
// et l'animation sont partis avec. À réintroduire ailleurs si souhaité.)

function openMobileMenu(){
  document.querySelector('nav.tabs')?.classList.add('open');
  document.getElementById('hamburgerBtn')?.setAttribute('aria-expanded','true');
}
function closeMobileMenu(){
  document.querySelector('nav.tabs')?.classList.remove('open');
  document.getElementById('hamburgerBtn')?.setAttribute('aria-expanded','false');
}
document.getElementById('hamburgerBtn')?.addEventListener('click', ()=>{
  const isOpen = document.querySelector('nav.tabs')?.classList.contains('open');
  isOpen ? closeMobileMenu() : openMobileMenu();
});
document.getElementById('closeMenuBtn')?.addEventListener('click', closeMobileMenu);

// Téléphone (≤ 640 px) : A− A+, thème, English et S'impliquer passent dans le menu ☰ pour que
// l'en-tête tienne sur une rangée (repris de DQ, audit de Clara du 4 déc. 2026 ; N.-B. le 5 déc.).
// On DÉPLACE les vrais boutons, sans copie : leurs id et leurs écouteurs restent valides.
(function(){
  const ctrls = document.querySelector('.header-ctrls'), nav = document.querySelector('nav.tabs');
  if(!ctrls || !nav) return;
  const sel = ['.lien-benevoles','.font-size-ctrl','.theme-toggle','.lang-toggle'];
  const items = sel.map(s => ctrls.querySelector(':scope > ' + s)).filter(Boolean);
  if(!items.length) return;
  const boite = document.createElement('div');
  boite.className = 'menu-reglages';
  const mq = matchMedia('(max-width:640px)');
  const hamb = document.getElementById('hamburgerBtn');
  function placer(){
    if(mq.matches){ items.forEach(el => boite.appendChild(el)); if(!boite.parentNode) nav.appendChild(boite); }
    else { items.forEach(el => ctrls.insertBefore(el, hamb)); boite.remove(); }
  }
  placer();
  mq.addEventListener ? mq.addEventListener('change', placer) : mq.addListener(placer);
})();

const backToTopBtn = document.getElementById('backToTop');
window.addEventListener('scroll', ()=>{
  backToTopBtn.classList.toggle('visible', window.scrollY > 400);
});

document.getElementById('searchMinistres')?.addEventListener('input', e=> { renderMinistres(e.target.value); renderDeputes(e.target.value); });
try{ const p = new URLSearchParams(location.search).get('parrain'); const sb = document.getElementById('searchBills'); if(p && sb) sb.value = p; }catch(e){}
document.getElementById('searchBills')?.addEventListener('input', ()=> { billsShown = BILLS_STEP; renderBills(); });
document.getElementById('searchVotes')?.addEventListener('input', ()=> { votesShown = 6; renderVotes(); });

/* ---------------- INIT ---------------- */
function sortRoadmapItems(){
  const container = document.getElementById('view-compte');
  if(!container) return;
  const items = [...container.querySelectorAll(':scope > .roadmap-item')];
  const priority = { now: 0, next: 1, later: 2 };
  const getPriority = (item) => {
    const statusEl = item.querySelector('.roadmap-status');
    for(const cls of statusEl.classList){
      if(cls in priority) return priority[cls];
    }
    return 99;
  };
  items
    .map((item, i) => ({ item, i, p: getPriority(item) }))
    .sort((a,b) => a.p - b.p || a.i - b.i)
    .forEach(({item}) => container.appendChild(item));
}

/* Retire les listes que le build a écrites dans le HTML (div.prerendu[data-prerendu="<jeu>"]),
   une fois les vraies cartes dessinées — sauf celles dont le jeu n'a pas pu être chargé. */
function retirerPrerendus(jeux){
  document.querySelectorAll('[data-prerendu]').forEach(e => {
    const jeu = e.dataset.prerendu;
    if(jeux && !jeux.includes(jeu)) return;
    if(_echecs.has(jeu)){
      // Pas .hidden : #deputesList{display:block} et .grid{display:grid} l'emporteraient.
      const c = e.previousElementSibling;
      if(c) c.style.display = 'none';
      return;
    }
    e.remove();
  });
}

/* ---------------- MISES À JOUR DU SITE (/sources) ----------------
   data/journal.json est tenu À LA MAIN : un changement visible du site y ajoute son entrée,
   dans le même commit que le changement. Les premières entrées couvrent la semaine du 14 au
   21 septembre 2026, rédigées à partir de ses commits ; chacune garde les siens dans `commits`,
   pour qu'on puisse toujours remonter à ce qui a vraiment été fait. Rien n'y entre qui ne soit
   en ligne. */
const JOURNAL_VOLETS = {
  assemblee: ['Assemblée législative', 'Legislative Assembly'],
  compte:    ['Compte', 'Account'],
  site:      ['Tout le site', 'Whole site'],
};
const JOURNAL_PREMIERES = 20;   // au-delà, un bouton ouvre le reste
let journalTout = false;

/* ---------------- LOBBYING (/lobbyisme) ----------------
   Le registre des lobbyistes de la Saskatchewan, lu avec l'accord écrit du bureau du registraire
   (6 oct. 2026). Ses conditions sont dans scrapers/lobbyistes.js ; ici, elles se voient :
     - la source est NOMMÉE en tête de page et sur chaque carte, avec le lien vers la fiche ;
     - la DATE DE LECTURE est affichée (celle du registre, et celle de chaque fiche) ;
     - le texte du registre est montré tel quel (en anglais, comme il est publié), jamais réécrit ;
     - la page dit que le registraire n'appuie pas ce site.
   Aucun verdict : on montre qui est inscrit pour parler de quoi, à qui. */
let lobbyRecherche = '', lobbySujet = 'tous', lobbyMontrees = 20;
const LOBBY_PAS = 20;

function setLobbySujet(s){ lobbySujet = (lobbySujet === s) ? 'tous' : s; lobbyMontrees = LOBBY_PAS; renderLobbying(); }
function lobbyPlus(){ lobbyMontrees += LOBBY_PAS; renderLobbying(); }

// Sur la fiche d'un projet de loi : les inscriptions du registre des lobbyistes qui NOMMENT cette
// loi en toutes lettres, pendant qu'elle était devant l'Assemblée (scrapers/lobby-liens.js). La
// phrase du registre est citée telle quelle, avec la source, la date de lecture et la fiche
// officielle. Aucune inscription : aucun encadré (on ne dit pas « personne n'a fait de lobbying »,
// ce que le registre ne permet pas d'affirmer).
function lobbyBoiteProjet(b, isEn){
  const l = lobbyProjets && lobbyProjets.projets && lobbyProjets.projets[b.id];
  if(!l || !l.length) return '';
  const h = echapperTexte;
  const jour = (iso) => iso ? dateLisible(String(iso).slice(0, 10), isEn) : '';
  const quand = jour(lobbyProjets.scrapedAt);
  // Deux cas, jamais confondus : l'inscription était en vigueur PENDANT que le projet était devant
  // l'Assemblée, ou elle a pris effet APRÈS la sanction et parle donc de la loi en vigueur (sa
  // mise en œuvre, par exemple). Dans le second cas, les deux dates sont écrites.
  const item = (x) => `<li><b>${h(x.organisation)}</b>${x.cabinet ? ` (${isEn ? 'through' : 'par'} ${h(x.cabinet)})` : ''} : « ${h(x.phrase)} » <a href="${h(x.url)}" target="_blank" rel="noopener">${isEn ? 'Registry entry' : 'Fiche du registre'} ${h(x.numero || '')} ↗</a>${x.apres
    ? `<span class="lobby-apres">${isEn
        ? `Registration in effect since ${jour(x.effetLe)}, after the bill received Royal Assent on ${jour(x.sanction)}: it concerns the law in force, not the bill's passage.`
        : `Inscription en vigueur depuis le ${jour(x.effetLe)}, après la sanction du projet le ${jour(x.sanction)} : elle porte sur la loi en vigueur, pas sur l'adoption du projet.`}</span>`
    : ''}</li>`;
  const tousApres = l.every((x) => x.apres);
  return `<div class="lobby-boite" onclick="event.stopPropagation()">
    <div class="open-label">${tousApres
      ? (isEn ? 'Registered lobbying that names this law' : 'Lobbying inscrit qui nomme cette loi')
      : (isEn ? 'Registered lobbying that names this bill' : 'Lobbying inscrit qui nomme ce projet')}</div>
    <ul>${l.map(item).join('')}</ul>
    <p class="src-note">${isEn
      ? `Source: Saskatchewan Lobbyist Registry, as read on ${quand}. Listed only when the registration names this law in full, with its dates. A registration states an intention, not a meeting or a result. The Registrar does not endorse this site. <a href="/lobbyisme">All registrations →</a>`
      : `Source : registre des lobbyistes de la Saskatchewan, tel que lu le ${quand}. Listé seulement quand l'inscription nomme cette loi en toutes lettres, avec ses dates. Une inscription dit une intention, pas une rencontre ni un résultat. Le registraire n'appuie pas ce site. <a href="/lobbyisme${paramLangue(true)}">Toutes les inscriptions →</a>`}</p>
  </div>`;
}

function renderLobbying(){
  const el = document.getElementById('lobbyListe');
  if(!el) return;                         // vue absente de cette page
  if(!lobbyistes || !Array.isArray(lobbyistes.inscriptions)) return;   // données pas encore là
  const isEn = currentLang === 'en';
  const h = echapperTexte;
  const toutes = lobbyistes.inscriptions;
  const lues = toutes.filter((i) => i.detail);
  const jour = (iso) => iso ? dateLisible(String(iso).slice(0, 10), isEn) : '';

  // L'en-tête de source : le nom du registre, la date de lecture, et ce que la page n'est pas.
  const src = document.getElementById('lobbySource');
  if(src){
    const quand = jour(lobbyistes.scrapedAt);
    src.innerHTML = (isEn
      ? `<b>Source: the Saskatchewan Lobbyist Registry</b> (Office of the Registrar of Lobbyists). Registry as it read on <b>${quand}</b>: ${toutes.length} active registrations. Entries can be added, amended or removed at any time — the official registry is the authoritative record. This site is independent: <b>the Registrar and the Office do not endorse it</b>, nor anything it shows.`
      : `<b>Source : le registre des lobbyistes de la Saskatchewan</b> (Office of the Registrar of Lobbyists). Registre tel qu'il se lisait le <b>${quand}</b> : ${toutes.length} inscriptions actives. Une inscription peut être ajoutée, modifiée ou retirée à tout moment — le registre officiel fait foi. Ce site est indépendant : <b>le registraire et son bureau ne l'appuient pas</b>, ni rien de ce qu'il affiche.`)
      + (lues.length < toutes.length
        ? ` <span class="lobby-partiel">${isEn ? `${toutes.length - lues.length} entries have not been read in detail yet; they show only their name and date.` : `${toutes.length - lues.length} fiches n'ont pas encore été lues en détail ; elles n'affichent que leur nom et leur date.`}</span>`
        : '');
  }

  // Les sujets (ceux du registre, tels quels) avec leur compte.
  const compte = new Map();
  for(const i of lues) for(const s of new Set(i.detail.activites.flatMap((a) => a.sujets))) compte.set(s, (compte.get(s) || 0) + 1);
  const sujets = [...compte].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const fEl = document.getElementById('lobbySujets');
  if(fEl){
    fEl.innerHTML = `<button class="qf-btn ${lobbySujet === 'tous' ? 'active' : ''}" onclick="setLobbySujet('tous')">${isEn ? 'All' : 'Tous'} <span class="qf-n">${toutes.length}</span></button>`
      + sujets.map(([s, n]) => `<button class="qf-btn ${lobbySujet === s ? 'active' : ''}" onclick="setLobbySujet('${s.replace(/'/g, "\\'")}')">${h(s)} <span class="qf-n">${n}</span></button>`).join('');
  }

  // Le filtre : le sujet choisi, puis les mots tapés (organisation, cabinet, description,
  // ministère, ministre).
  const q = norm(lobbyRecherche);
  const liste = toutes.filter((i) => {
    const d = i.detail;
    if(lobbySujet !== 'tous' && !(d && d.activites.some((a) => a.sujets.includes(lobbySujet)))) return false;
    if(!q) return true;
    const foin = [i.organisation, d && d.cabinet, d && d.numero,
      ...(d ? d.activites.map((a) => a.description + ' ' + a.sujets.join(' ') + ' ' + a.categories.join(' ')) : []),
      ...(d ? d.institutions : []), ...(d ? d.ministres.map((m) => m.nom) : []), ...(d ? d.deputes : [])].filter(Boolean).join(' ');
    return norm(foin).includes(q);
  });

  const note = document.getElementById('lobbyNote');
  if(note) note.textContent = isEn
    ? `${liste.length} of ${toutes.length} registrations`
    : `${liste.length} sur ${toutes.length} inscriptions`;

  if(!liste.length){
    el.innerHTML = `<div class="no-results">${isEn ? 'No registration matches.' : 'Aucune inscription ne correspond.'}</div>`;
    const p = document.getElementById('lobbyPlus'); if(p) p.hidden = true;
    return;
  }
  const typeLibelle = (t) => t === 'Consultant' ? (isEn ? 'Consultant lobbyist' : 'Lobbyiste-conseil')
    : t === 'In-House' || t === 'In-house' ? (isEn ? 'In-house lobbyist' : 'Lobbyiste d’organisation') : t;
  const uniques = (a) => [...new Set(a)];
  el.innerHTML = liste.slice(0, lobbyMontrees).map((i) => {
    const d = i.detail;
    const pied = `<div class="lobby-pied"><span>${isEn ? 'Saskatchewan Lobbyist Registry' : 'Registre des lobbyistes de la Saskatchewan'}${d && d.numero ? ` · ${isEn ? 'registration' : 'inscription'} ${h(d.numero)}` : ''}${i.lu ? ` · ${isEn ? 'read on' : 'lue le'} ${jour(i.lu)}` : ''}</span>
        <a href="${h(i.url)}" target="_blank" rel="noopener">${isEn ? 'Official registry entry ↗' : 'Fiche officielle du registre ↗'}</a></div>`;
    const tete = `<div class="lobby-tete"><h3>${h(i.organisation)}</h3><span class="lobby-type">${h(typeLibelle(i.type))}</span></div>
      <div class="meta">${d && d.cabinet ? `${isEn ? 'Through' : 'Par l’entremise de'} ${h(d.cabinet)} · ` : ''}${isEn ? 'In effect since' : 'En vigueur depuis le'} ${jour(i.effetLe)}${d && d.finPrevue ? ` · ${isEn ? 'projected end' : 'fin prévue le'} ${jour(d.finPrevue)}` : ''}</div>`;
    if(!d) return `<div class="lobby-carte">${tete}<p class="lobby-attente">${isEn ? 'Details not read yet — see the official entry.' : 'Détail pas encore lu — voir la fiche officielle.'}</p>${pied}</div>`;
    const activites = d.activites.map((a) => `<div class="lobby-activite">
        <p>${h(a.description)}</p>
        <div class="lobby-puces">${a.sujets.map((s) => `<button class="lobby-sujet" onclick="setLobbySujet('${s.replace(/'/g, "\\'")}')" title="${isEn ? 'Filter by this subject' : 'Filtrer par ce sujet'}">${h(s)}</button>`).join('')}${a.categories.map((c) => `<span class="lobby-cat">${h(c)}</span>`).join('')}</div>
      </div>`).join('');
    const ministres = uniques(d.ministres.map((m) => m.nom));
    const qui = [
      d.institutions.length ? `<div><span class="lbl">${isEn ? 'Government institutions' : 'Ministères et organismes'}</span><p>${d.institutions.map(h).join(' · ')}</p></div>` : '',
      ministres.length ? `<div><span class="lbl">${isEn ? 'Ministers named' : 'Ministres nommés'}</span><p>${ministres.map(h).join(' · ')}</p></div>` : '',
      d.deputes.length ? `<div><span class="lbl">${isEn ? 'MLAs named' : 'Député·e·s nommés'}</span><p>${d.deputes.map(h).join(' · ')}</p></div>` : '',
    ].join('');
    return `<div class="lobby-carte">${tete}
      <span class="lbl">${isEn ? 'What is being lobbied' : 'Ce qui est demandé'}</span>${activites}
      ${qui ? `<div class="lobby-qui"><span class="lbl lbl-titre">${isEn ? 'Who is being lobbied' : 'Auprès de qui'}</span>${qui}</div>` : ''}
      ${(i.projets || []).map((p) => `<div class="lobby-projet"><span class="lbl">${p.apres ? (isEn ? 'Names the law this bill became' : 'Nomme la loi issue de ce projet') : (isEn ? 'Names this bill' : 'Nomme ce projet de loi')}</span><a href="${adresseProjet(p, true)}"><b>${isEn ? 'Bill' : 'PL'} ${h(p.num)}</b> — ${h(p.titre)}</a></div>`).join('')}
      ${pied}</div>`;
  }).join('');
  const plus = document.getElementById('lobbyPlus');
  if(plus){
    const reste = liste.length - lobbyMontrees;
    plus.hidden = reste <= 0;
    plus.textContent = isEn ? `Show ${Math.min(LOBBY_PAS, reste)} more — ${Math.min(lobbyMontrees, liste.length)} of ${liste.length}` : `Voir ${Math.min(LOBBY_PAS, reste)} de plus — ${Math.min(lobbyMontrees, liste.length)} sur ${liste.length}`;
  }
}
document.getElementById('lobbyRecherche')?.addEventListener('input', (e) => { lobbyRecherche = e.target.value; lobbyMontrees = LOBBY_PAS; renderLobbying(); });
document.getElementById('lobbyPlus')?.addEventListener('click', lobbyPlus);

function renderJournal(){
  const liste = document.getElementById('journalListe');
  if(!liste) return;   // vue absente de cette page
  const en = currentLang === 'en';
  const loc = en ? 'en-CA' : 'fr-CA';
  const h = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
  // AAAA-MM-JJ lu comme une date LOCALE : new Date('2026-09-21') serait minuit UTC, donc le 20
  // au soir au Québec.
  const jour = (iso) => { const [a, m, j] = iso.split('-').map(Number); return new Date(a, m - 1, j); };
  const fmtMois = new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric' });
  const fmtJour = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long' });
  const entrees = journal.filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.fr)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const visibles = journalTout ? entrees : entrees.slice(0, JOURNAL_PREMIERES);
  let html = '', mois = '';
  for(const e of visibles){
    if(e.date.slice(0, 7) !== mois){
      if(mois) html += '</ol></li>';
      mois = e.date.slice(0, 7);
      const t = fmtMois.format(jour(e.date));
      html += `<li class="maj-mois"><h2>${h(t.charAt(0).toUpperCase() + t.slice(1))}</h2><ol>`;
    }
    const txt = (en && e.en) ? e.en : e.fr;
    const volet = JOURNAL_VOLETS[e.volet] || JOURNAL_VOLETS.site;
    html += `<li class="maj-entree"><time datetime="${h(e.date)}">${h(fmtJour.format(jour(e.date)))}</time>`
      + `<div class="maj-corps"><span class="maj-volet maj-volet-${h(e.volet)}">${h(volet[en ? 1 : 0])}</span>`
      + `<h3>${h(txt.titre)}</h3><p>${h(txt.texte)}</p></div></li>`;
  }
  if(mois) html += '</ol></li>';
  liste.innerHTML = html || `<li class="maj-vide">${en ? 'No updates to show yet.' : 'Aucune mise à jour à afficher pour l’instant.'}</li>`;
  const plus = document.getElementById('journalPlus');
  if(plus){
    const reste = entrees.length - visibles.length;
    plus.hidden = reste <= 0;
    plus.textContent = en
      ? `Show ${reste} older update${reste > 1 ? 's' : ''}`
      : `Voir ${reste > 1 ? `les ${reste} mises à jour plus anciennes` : 'la mise à jour plus ancienne'}`;
  }
}
document.getElementById('journalPlus')?.addEventListener('click', () => { journalTout = true; renderJournal(); });

// Ticker brutaliste : compose la bande défilante avec les VRAIES données
// (comptes réels des datasets + statut des travaux déjà affiché dans
// .calendar-box). Le contenu est dupliqué dans deux spans identiques pour
// que l'animation translateX(-50%) boucle sans couture.
function renderTicker(){
  if(!document.getElementById('tickerA')) return;   // vue absente de cette page
  const isEn = currentLang === 'en';
  const parts = [];
  const cal = document.querySelector('.calendar-box .status');
  if(cal) parts.push(cal.textContent.replace(/^●\s*/,'').trim());
  // Les compteurs viennent de stats, que chaque page charge. Compter les jeux eux-mêmes
  // donnait 0 partout depuis le découpage : /votes n'a pas les projets, /sources n'a rien.
  // Sans stats (fichier perdu), on se tait plutôt que d'afficher un faux zéro.
  if(stats){
    parts.push(`${stats.votes} ${isEn ? 'recorded divisions' : 'votes nominatifs enregistrés'}`);
    parts.push(`${stats.projets} ${isEn ? 'bills tracked' : 'projets de loi suivis'}`);
    parts.push(`${stats.ministres} ${isEn ? 'ministers in Cabinet' : 'ministres au Conseil'}`);
  }
  parts.push(isEn ? 'Independent citizen site · real public data' : 'Site citoyen indépendant · vraies données publiques');
  const line = parts.map(p => `● ${p}`).join('   ') + '   ';
  const a = document.getElementById('tickerA'), b = document.getElementById('tickerB');
  if(a && b){ a.textContent = line; b.textContent = line; }
}

// « Ce qui est sur DQ reste sur DQ » (Martin, 21 sept. 2026) : les pages communes (Mes dossiers,
// Abonnement) prennent la marque du DERNIER site visité. Les volets y inscrivent leur ville
// (commun/abonnes.js, memoriserVolet) ; le provincial y inscrit « assemblee » — même clé, lue par
// commun/navigation.js (dernierVolet, vientDuProvincial) et par le <head> de abonnement.html.
try{ localStorage.setItem('dq:dernier-volet', JSON.stringify({ ville: 'assemblee' })); }catch(e){}

(async function init(){
  // Anglais : les textes fixes tout de suite, avant même les données. Le <head> garde la page
  // cachée 1,5 s au plus ; si le réseau traîne plus longtemps, elle se montre déjà traduite.
  if(currentLang === 'en') traduireTextesFixes();
  // D'abord les données : tout ce qui suit en dépend, et elles arrivent maintenant par le
  // réseau plutôt que d'être écrites dans la page.
  await chargerDonnees();
  await chargerArchive();
  // L'encadré de l'abonnement : sa phrase « le suivi commencera avec la nouvelle législature »
  // tombe quand un projet de loi suivable existe VRAIMENT dans les données (loiVivante), pas à une
  // date : le 17 nov., dissolved=false ne suffit pas, il faut le premier projet de la 44e.
  for(const d of document.querySelectorAll('.promo-dissolution')) d.hidden = bills.some(loiVivante);
  await loadFollowed();
  await loadIntroState();
  await loadFontZoom();
  await loadTheme();
  await loadFollowedDeputes();
  await initAuth();   // charge aussi les projets de loi suivis (compte requis)
  renderHemicycle();
  renderLegendePresence();
  sortRoadmapItems();
  renderMinistres();
  renderStatusFilters();
  renderStepFilters();
  updateSortToggleLabel();  updateMinistresSortLabel();
  renderAccountBox();
  renderAdminFlagCounts();
  renderComparateurSelects();
  renderComparateurTable();
  renderBills();
  renderApercuBills();
  renderVotes();
  renderDeputes();
  renderNews();
  renderMotions();
  // Les listes du HTML s'effacent dès que leurs cartes sont là — AVANT l'appel réseau de
  // renderChallenged, sinon l'accueil montrait les deux versions le temps de sa réponse.
  retirerPrerendus(['apercuBills', 'newsItems', 'bills', 'votes', 'ministers', 'deputesRaw']);
  // Textes traduits, listes dessinées : la page anglaise peut se montrer (le <head> la cache).
  // Pas plus tard : la suite attend Supabase, et la page restait cachée jusqu'à 0,9 s de plus.
  // Sur /promesses et /sources, ce qui suit ne fait pas d'appel réseau : leurs listes sont
  // dessinées avant le premier affichage.
  document.documentElement.classList.add('dq-pret');
  // Attendu : renderChallenged charge le cache PUIS re-rend la liste des projets.
  // Sans l'attendre, ce re-rendu tardif referme la carte ouverte par le lien
  // profond (?pl=NUM) — d'où le await avant openBillFromQuery plus bas.
  await renderChallenged();
  promPret = true;
  renderPromises();
  await loadSnoozedSections();
  applyLanguage();
  retirerPrerendus();   // le reste (promesses, journal) : ils viennent d'être dessinés
  // Ouvre l'onglet correspondant à l'adresse d'arrivée (/votes, /ministres…).
  const bootView = viewFromPath();
  history.replaceState({ view: bootView }, '', location.pathname + location.search);
  if(bootView !== 'apercu'){ goToTab(bootView, { fromHistory: true, noScroll: true }); }
  else { syncTitle('apercu'); }
  // Lien profond partagé (/projets-de-loi?pl=NUM) : ouvre le projet ciblé.
  openBillFromQuery();
  renderTicker();
  demarrageFini = true;
})();

// La mesure maison commune à tous les sites Dossier (16 nov. 2026) : pages vues et clics, sans donnée
// personnelle, lus dans dossierquebec.ca/admin. Un seul fichier, servi par DQ.
(function () {
  if (window.__dqMesure) return; window.__dqMesure = true;
  var s = document.createElement("script"); s.src = "https://dossierquebec.ca/commun/mesure.js"; s.defer = true;
  document.head.appendChild(s);
})();

// Bouton café remis le 28 déc. 2026 (Martin), copié de DossierNBrunswick.
// LE BOUTON CAFÉ sous « Partager » (Martin, 18 oct. 2026) : bleu poudre, vers le même lien de don
// que les volets de Québec et de Montréal. Sur tous les projets, ceux de la 43e
// compris (30 oct. 2026) : archivés, ils gardent leur bouton.
// Les libellés défilent un projet après l'autre, sans répétition (« je veux pas que le client voie
// Appuyez-nous, Appuyez-nous, Appuyez-nous à chaque PL ») : renderBills remet le compteur à zéro,
// chaque bouton affiché prend le libellé suivant.
const LIEN_CAFE = 'https://donate.stripe.com/fZu6oH4pt5OY3sY5Fy9fW01';
const LIBELLES_CAFE = [
  ['Soutenez-nous !', 'Support us!'],
  ['Aidez DossierSaskatchewan à rester gratuit !', 'Help keep DossierSaskatchewan free!'],
  ['Gardez DossierSaskatchewan vivant !', 'Keep DossierSaskatchewan alive!'],
  ['Vive DossierSaskatchewan libre !', 'Long live a free DossierSaskatchewan!'],
  ['Contribuez au site !', 'Contribute to the site!'],
  ['Vive l’information publique !', 'Long live public information!'],
  ['Donnez un coup de pouce !', 'Give us a hand!'],
  ['Soutenez la cause !', 'Support the cause!'],
  ['Un café pour l’équipe ?', 'A coffee for the team?'],
  ['Cappuccino ou espresso ?', 'Cappuccino or espresso?'],
  ['Appuyez-nous !', 'Back us!'],
  ['La démocratie, lisible !', 'Democracy, readable!'],
  ['Un petit geste !', 'A small gesture!'],
  ['Appuyez la cause !', 'Back the cause!'],
  ['Croyez au projet !', 'Believe in the project!'],
  ['Allongé ou serré ?', 'Long or short?'],
  ['Latté ou espresso ?', 'Latte or espresso?'],
  ['Un double, peut-être ?', 'A double, maybe?'],
];
// Mélangés une fois par chargement de page (Martin : « un shuffle à chaque fois ») : l'ordre change
// d'une visite à l'autre, mais reste le même quand la liste se redessine, et jamais deux pareils de suite.
const ORDRE_CAFE = LIBELLES_CAFE.map((_, i) => i);
for(let i = ORDRE_CAFE.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [ORDRE_CAFE[i], ORDRE_CAFE[j]] = [ORDRE_CAFE[j], ORDRE_CAFE[i]]; }
const ICONES_CAFE = ['cafe-croissant', 'cafe-carafe', 'cafe-moulin', 'cafe-filtre', 'cafe-coeur',
  'cafe-machine4', 'cafe-terrasse', 'cafe-tasse-or', 'cafe-latte', 'cafe-the', 'cafe-pastille'].map((n) => `/commun/${n}.png`);
// Chaque case ouvre sur une icône différente de ses voisines (Martin, 3 nov. 2026), comme les textes.
const ORDRE_ICONES = ICONES_CAFE.map((_, i) => i);
for(let i = ORDRE_ICONES.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [ORDRE_ICONES[i], ORDRE_ICONES[j]] = [ORDRE_ICONES[j], ORDRE_ICONES[i]]; }
var _rangCafe = 0;
function boutonCafe(b, isEn){
  if(ASSEMBLY.cafe === false) return '';
  const rangIcone = ORDRE_ICONES[_rangCafe % ORDRE_ICONES.length];
  const [fr, en] = LIBELLES_CAFE[ORDRE_CAFE[_rangCafe++ % ORDRE_CAFE.length]];
  return `<div class="bill-cafe-row"><a class="bill-cafe-btn" href="${LIEN_CAFE}" target="_blank" rel="noopener" onclick="event.stopPropagation()" aria-label="${isEn ? 'Buy us a coffee (opens in a new tab)' : 'Offrez-nous un café (s’ouvre dans un nouvel onglet)'}"><img class="icone" src="${ICONES_CAFE[rangIcone]}" data-rang="${rangIcone}" width="24" height="24" alt="">${isEn ? en : fr}<span class="bulle" aria-hidden="true">${'<i class="pt" style="animation:none"></i>'.repeat(5)}</span></a></div>`;
}

const DUREE_CAFE = 8;
const CAFE_tasse = `<svg width="18" height="18" viewBox="0 0 18 18"><g class="couvercle"><rect x="1" y="3" width="12" height="3" fill="#131313"/></g><path d="M2 7h10v7a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#fff" stroke="#131313" stroke-width="1.6"/><path d="M12 9h2a2 2 0 0 1 0 4h-2" fill="none" stroke="#131313" stroke-width="1.6"/></svg>`;
const CAFE_emporter = `<svg width="14" height="18" viewBox="0 0 14 18"><rect x="1" y="1" width="12" height="3" rx="1" fill="#6B4A3A" stroke="#3A2A22" stroke-width="1"/><path d="M2 4h10l-1.3 13H3.3z" fill="#F6D7A7" stroke="#3A2A22" stroke-width="1"/><path d="M2.5 7.5h9l-.5 5h-8z" fill="#C88A55"/><ellipse cx="7" cy="10" rx="1.4" ry="2" fill="#5A3A2A"/></svg>`;
const CAFE_brune = `<svg width="18" height="18" viewBox="0 0 18 18"><path d="M5 4c-1-1.5 1-2 0-3.5M8 4c-1-1.5 1-2 0-3.5" fill="none" stroke="#9A9A9A" stroke-width="1.1"/><path d="M2 6h10v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#8A5A3B" stroke="#3A2A22" stroke-width="1"/><path d="M12 8h1.5a2 2 0 0 1 0 4H12" fill="none" stroke="#8A5A3B" stroke-width="1.8"/><ellipse cx="7" cy="6.3" rx="4.4" ry=".8" fill="#fff"/></svg>`;
const CAFE_glace = `<svg width="14" height="19" viewBox="0 0 14 19"><path d="M8 6l2-5h2" fill="none" stroke="#555" stroke-width="1.4"/><path d="M2 7a5 4 0 0 1 10 0z" fill="#E4E4E4" stroke="#131313" stroke-width="1"/><rect x="1" y="7" width="12" height="2" fill="#D0D0D0" stroke="#131313" stroke-width="1"/><path d="M2 9h10l-1 9H3z" fill="#fff" stroke="#131313" stroke-width="1"/><path d="M2.4 12h9.2l-.7 6H3.1z" fill="#C9A27E"/><rect x="4" y="13" width="2" height="2" fill="#fff" stroke="#131313" stroke-width=".6"/><rect x="7.5" y="14.5" width="2" height="2" fill="#fff" stroke="#131313" stroke-width=".6"/></svg>`;
const CAFES_BULLE = [CAFE_tasse, CAFE_emporter, CAFE_brune, CAFE_glace];
// L'icône de gauche flippe toutes les 8 s, comme la feuille d'érable (Martin, 3 nov. 2026), 4 s après
// le passage des cafés dans la bulle, jamais en même temps :
// croissant et tasse d'abord, puis carafe, moulin, filtre, tasse au cœur, et on recommence.
// Préchargées : sans ça, la première fois, l'icône clignotait le temps que l'image arrive.
let _iconesCafe = false;   // les icônes se chargent au premier passage d'un café, pas à l'ouverture de chaque page
function flipIcone(bouton){
  const i = bouton.querySelector('.icone');
  if(!i) return;
  // Au hasard, jamais la même deux fois de suite (le croissant reste la première).
  const avant = Number(i.dataset.rang || 0);
  const rang = (avant + 1 + Math.floor(Math.random() * (ICONES_CAFE.length - 1))) % ICONES_CAFE.length;
  i.dataset.rang = rang;
  i.classList.add('tourne');
  setTimeout(() => { i.src = ICONES_CAFE[rang]; i.classList.remove('tourne'); }, 300);
}
function passageCafe(bulle){
  if(!_iconesCafe){ _iconesCafe = true; ICONES_CAFE.forEach((u) => { const p = new Image(); p.src = u; }); }
  const file = CAFES_BULLE.slice().sort(() => Math.random() - .5).slice(0, 1 + Math.floor(Math.random() * 3));
  bulle.innerHTML = '<i class="pt"></i>'.repeat(5)
    + file.map((ic, i) => `<span class="passant" style="--suite:${i}">${ic}</span>`).reverse().join('');
}
setInterval(() => {
  if(document.hidden || document.body.classList.contains('abonne') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const maintenant = Date.now();
  document.querySelectorAll('.bill-cafe-btn .bulle').forEach((bulle) => {
    if(!bulle.dataset.prochain) bulle.dataset.prochain = maintenant + Math.random() * DUREE_CAFE * 1000;
    else if(maintenant >= Number(bulle.dataset.prochain)){
      bulle.dataset.prochain = maintenant + DUREE_CAFE * 1000;
      passageCafe(bulle);
      setTimeout(() => flipIcone(bulle.closest('.bill-cafe-btn')), DUREE_CAFE * 500);
    }
  });
}, 400);
