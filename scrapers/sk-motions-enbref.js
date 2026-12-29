// Robot — « En bref » : une phrase claire par motion mise aux voix (anglais + français), pour le Journal de
// l'accueil (Martin, 28 déc. 2026). Copié de DossierAlberta (ab-motions-enbref.js). La Saskatchewan publie ses
// motions en anglais seulement. Les premières ont été écrites à la main ; ce robot ne fait que les suivantes.
//
// Lit data/votes.json, écrit data/motions-enbref.json : { empreinte du texte officiel : { en, fr } }.
// Nécessite ANTHROPIC_API_KEY (api.env ou l'environnement, jamais écrite dans le code).
// Usage : node scrapers/sk-motions-enbref.js [--dry-run] [--limit 5]
// Dans scripts/refresh.js, en mode doux, après votes.js. Sans nouvelle motion, aucun appel.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { apostropheFr, montantFr, sansVirguleAvantEt } from './sk-texte.js';

const MODEL = 'claude-sonnet-5';   // comme sk-enbref.js
const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const LIMIT = Number(opt('--limit')) || 25;   // plafond par passage : une source cassée ne coûte pas cher
const SEC = args.includes('--dry-run');
const FICHIER = 'data/motions-enbref.json';
const MAX = 215, MAX_EN = 200;

const CONSIGNE = `Tu écris en français du Québec la phrase qui résume une motion de l'Assemblée législative de la Saskatchewan, pour un site citoyen indépendant et non partisan. Elle s'affiche ainsi : « Motion rejetée · 21 pour, 32 contre : <ta phrase> ». Le texte officiel n'existe qu'en anglais.

Règles :
- UNE phrase, ${MAX - 45} caractères au maximum : garde l'essentiel, laisse tomber le secondaire. Elle commence par un verbe à l'infinitif : Demander, Affirmer, Limiter, Recommander… Elle doit rester vraie que la motion soit adoptée, rejetée ou à débattre. Ne dis jamais si elle est adoptée.
- Des mots de tous les jours, comme pour l'expliquer à un voisin. Pas de jargon. Garde le chiffre ou la date clé s'il y en a un.
- Seulement ce que dit le texte. N'ajoute aucun fait, aucun contexte, aucun jugement.
- Si un amendement adopté suit le texte, résume la motion APRÈS l'amendement : ce qu'il retire n'existe plus.
- Si un article du Règlement est modifié sans que le texte dise à quoi il sert, dis seulement ce qui change. Ne devine pas.
- « consider » = envisager. Garde cette nuance.
- Une opinion contenue dans la motion n'est pas un fait. Écris « Affirmer que… », jamais « Reconnaître que… », même si le texte dit « recognize » ou « acknowledge ».
- « call upon the Government of Saskatchewan » = demander au gouvernement. « Government of Canada » = Ottawa. « Speech from the Throne » = discours du Trône. « Speaker » = présidence de l'Assemblée. « Premier » = premier ministre de la province.
- Le texte est parfois coupé à la fin : résume seulement ce qui est là.
- Un amendement se résume par ce qu'il ajoute ou retire, sans dire qu'il est adopté ou rejeté.
- Langage neutre, apostrophe et guillemets français. Jamais de tiret cadratin, jamais de point-virgule, jamais de virgule avant « et ». Termine par un point.

Exemples :
- Demander au gouvernement d'interdire le recours à des médecins virtuels pour les accouchements et les urgences où la vie est en danger.
- Approuver le troisième rapport du comité permanent des sociétés d'État et des organismes centraux.
- Lever la séance de l'Assemblée.

Puis la même phrase en anglais simple, même sens, ${MAX_EN - 40} caractères au maximum, qui commence par un verbe : « Urge the government to… », « Limit… », « Change… ». Jamais de virgule avant « and », jamais de tiret cadratin ni de point-virgule.

Réponds en JSON seulement : {"fr": "...", "en": "..."}.`;

const empreinte = (m) => createHash('sha1').update(m.subject || '').digest('hex').slice(0, 12);

function defaut(fr, en) {
  if (!fr || !en) return 'Il manque une des deux phrases.';
  if (en.length > MAX_EN) return `Anglais trop long : ${en.length} caractères, le maximum est ${MAX_EN}.`;
  if (fr.length > MAX) return `Trop long : ${fr.length} caractères, le maximum est ${MAX}.`;
  if (/[—;]/.test(fr + en)) return 'Pas de tiret cadratin ni de point-virgule.';
  if (!/^\p{Lu}\p{L}*(?:er|ir|re|oir)(?!\p{L})/u.test(fr) && !/^Ne pas /.test(fr)) return "La phrase doit commencer par un verbe à l'infinitif.";
  return '';
}

async function main() {
  const phrases = existsSync(FICHIER) ? JSON.parse(readFileSync(FICHIER, 'utf8')) : {};
  // Le même filtre que l'accueil (scripts/build-section-pages.js) : les motions qui ne visent pas un projet de loi.
  const toutes = JSON.parse(readFileSync('data/votes.json', 'utf8')).votes
    .filter((v) => !v.billNum && v.subject && /motion/i.test(`${v.stage ?? ''} ${v.subject}`));
  const cle = empreinte;
  const aFaire = [...new Map(toutes.filter((m) => !phrases[cle(m)]).map((m) => [cle(m), m])).values()].slice(0, LIMIT);

  console.log(`« En bref » des motions : ${toutes.length} motions, ${aFaire.length} phrase(s) à écrire${SEC ? ' (essai à sec, rien ne sera dépensé)' : ''}`);
  if (SEC || !aFaire.length) { aFaire.forEach((m) => console.log(`  ${cle(m)}`)); return; }

  const cleApi = process.env.ANTHROPIC_API_KEY || cleDepuisFichier();
  if (!cleApi) throw new Error("ANTHROPIC_API_KEY manque : ni dans l'environnement, ni dans api.env.");
  const client = new Anthropic({ apiKey: cleApi });
  let faits = 0, rates = 0, entree = 0, sortie = 0;
  for (const m of aFaire) {
    try {
      const messages = [{ role: 'user', content: `${m.stage}\n\n${m.subject}` }];
      let fr = '', en = '', probleme = '';
      for (let essai = 0; essai < 3; essai++) {
        const r = await client.messages.create({
          model: MODEL, max_tokens: 700, thinking: { type: 'disabled' }, system: CONSIGNE,
          output_config: { effort: 'low', format: { type: 'json_schema', schema: {
            type: 'object', additionalProperties: false, required: ['fr', 'en'], properties: { fr: { type: 'string' }, en: { type: 'string' } },
          } } },
          messages,
        });
        entree += r.usage.input_tokens; sortie += r.usage.output_tokens;
        const brut = r.content.find((x) => x.type === 'text')?.text || '{}';
        try { const r2 = JSON.parse(brut); fr = r2.fr || ''; en = r2.en || ''; } catch { fr = ''; en = ''; }
        fr = sansVirguleAvantEt(montantFr(apostropheFr(fr.trim())));
        en = sansVirguleAvantEt(en.trim());
        probleme = defaut(fr, en);
        if (!probleme) break;
        messages.push({ role: 'assistant', content: brut }, { role: 'user', content: `${probleme} Réécris la phrase, même sens.` });
      }
      if (probleme) throw new Error(`aucune phrase valable après 3 essais (${probleme})`);
      phrases[cle(m)] = { en, fr };
      faits++;
      console.log(`  ${cle(m)} : ${fr}\n    ${en}`);
    } catch (e) { rates++; console.warn(`  ${cle(m)} : sautée (${String(e.message).slice(0, 200)})`); }
  }
  if (faits) writeFileSync(FICHIER, JSON.stringify(phrases, null, 1));
  console.log(`${faits} phrase(s) écrites${rates ? `, ${rates} sautée(s)` : ''}, ${((entree * 3 + sortie * 15) / 1e6).toFixed(3)} $ US dépensés.`);
}

function cleDepuisFichier() {
  if (!existsSync('api.env')) return null;
  const m = readFileSync('api.env', 'utf8').match(/^ANTHROPIC_API_KEY\s*=\s*(.+)$/m);
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
}

main().catch((e) => { console.error(e); process.exit(1); });
