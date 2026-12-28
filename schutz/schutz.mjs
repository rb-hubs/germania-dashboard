#!/usr/bin/env node
// Verschlüsselt Dashboard und Trainingspläne (AES-256-GCM, Schlüssel aus dem Trainer-Passwort).
//   node schutz/schutz.mjs alles              alle offenen Seiten verschlüsseln
//   node schutz/schutz.mjs pruefen            Fehler, wenn eine Seite offen ist
//   node schutz/schutz.mjs oeffnen EIN AUS    eine Seite lesbar ablegen (nie ins Repo)
// Passwort: Umgebungsvariable GERMANIA_PASSWORT, sonst Mac-Schlüsselbund.
import { webcrypto as c, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = dirname(fileURLToPath(import.meta.url)), WURZEL = dirname(HIER);
const MARKE = '<!-- germania-schutz v1 -->', RUNDEN = 600000, SALZ = '8LVLRYpRsXGFmdXt3vmBwQ==';
// Der alte Login-Schirm in den Seiten war nur Optik und entfällt.
const OHNE_ALTEN_LOGIN = '<style>#login-screen{display:none!important}#app-content{display:block!important}</style>';

const normal = p => p.normalize('NFC').trim().toLowerCase().replace(/[\s\u2010-\u2015-]+/g, '-');
const offen = t => !t.slice(0, 400).includes(MARKE);
const seiten = () => readdirSync(WURZEL).filter(n => n === 'index.html' || /^trainingsplan.*\.html$/i.test(n)).sort();

function passwort() {
  if (process.env.GERMANIA_PASSWORT) return process.env.GERMANIA_PASSWORT;
  try {
    return execFileSync('security', ['find-generic-password', '-a', 'germania', '-s', 'germania-trainer-passwort', '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { console.error('Passwort fehlt (GERMANIA_PASSWORT oder Schlüsselbund germania-trainer-passwort).'); process.exit(2); }
}
async function schluessel() {
  const k = await c.subtle.importKey('raw', new TextEncoder().encode(normal(passwort())), 'PBKDF2', false, ['deriveKey']);
  return c.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(SALZ, 'base64'), iterations: RUNDEN },
    k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function zu(k, html) {
  if (html.includes('id="login-screen"') && !html.includes(OHNE_ALTEN_LOGIN)) html = html.replace('</head>', () => OHNE_ALTEN_LOGIN + '</head>');
  const iv = randomBytes(12);
  const daten = Buffer.concat([iv, Buffer.from(await c.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(html)))]).toString('base64');
  const fertig = readFileSync(join(HIER, 'huelle.html'), 'utf8')
    .replace('__SALZ__', SALZ).replace('__RUNDEN__', String(RUNDEN)).replace('__DATEN__', () => daten);
  if (await auf(k, fertig) !== html) throw new Error('Gegenprobe fehlgeschlagen');
  return fertig;
}
async function auf(k, seite) {
  const d = Buffer.from(seite.match(/id="daten">([^<]+)</)[1], 'base64');
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await c.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, k, d.subarray(12)));
}

const [befehl, ein, aus] = process.argv.slice(2);
if (befehl === 'pruefen') {
  const o = seiten().filter(n => offen(readFileSync(join(WURZEL, n), 'utf8')));
  if (o.length) { console.error('Offen: ' + o.join(', ') + '\nErst: node schutz/schutz.mjs alles'); process.exit(1); }
  console.log(seiten().length + ' Seiten verschlüsselt');
} else if (befehl === 'alles') {
  const k = await schluessel(); let n = 0;
  // Ein falsches Passwort darf keine Seite erzeugen, die sonst niemand öffnen kann.
  const probe = seiten().map(s => readFileSync(join(WURZEL, s), 'utf8')).find(t => !offen(t));
  if (probe) try { await auf(k, probe); } catch { console.error('Passwort passt nicht zu den vorhandenen Seiten.'); process.exit(3); }
  for (const s of seiten()) {
    const p = join(WURZEL, s), t = readFileSync(p, 'utf8');
    if (offen(t)) { writeFileSync(p, await zu(k, t)); console.log('verschlüsselt: ' + s); n++; }
  }
  console.log(n + ' neu verschlüsselt');
} else if (befehl === 'oeffnen' && ein && aus) {
  if (resolve(aus).startsWith(WURZEL + '/')) { console.error('Ziel darf nicht im öffentlichen Repo liegen.'); process.exit(1); }
  const t = readFileSync(ein, 'utf8');
  writeFileSync(aus, offen(t) ? t : await auf(await schluessel(), t), { mode: 0o600 });
} else { console.error('Befehle: alles | pruefen | oeffnen EIN AUS'); process.exit(1); }
