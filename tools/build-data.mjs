// ============================================================
// The Handbook · DeMolay — ensamblador de contenido (Node)
// Equivalente cross-platform de build-data.ps1: une los JSON de
// content/{modules,reference} en content/data.es.js y data.en.js
//
// Uso:  node tools/build-data.mjs   (desde la carpeta site/ o cualquier lado)
// Sin dependencias: solo stdlib de Node.
// ============================================================
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url)); // .../site/tools
const site = dirname(here);                            // .../site
const modDir = join(site, 'content', 'modules');
const refDir = join(site, 'content', 'reference');
const outDir = join(site, 'content');

// Orden oficial de los módulos (debe coincidir con js/app.js)
const ORDER = [
  'esencia', 'historia', 'membresia',
  'capitulo', 'oficiales', 'adultos', 'planificacion', 'actividades', 'reclutamiento', 'imagen',
  'seguridad', 'ritual',
  'organizacion', 'cuerpos', 'premios', 'fundar',
];

function readJson(path) {
  if (!existsSync(path)) { console.warn('Falta: ' + path); return null; }
  const text = readFileSync(path, 'utf8').replace(/^﻿/, ''); // quita BOM si lo hubiera
  return JSON.parse(text);
}

const refFiles = {
  glossary: join(refDir, 'glossary.json'),
  awards: join(refDir, 'awards.json'),
  offices: join(refDir, 'offices.json'),
  calendar: join(refDir, 'calendar.json'),
  procedures: join(refDir, 'procedures.json'),
  facts: join(refDir, 'facts.json'),
};
const refOrder = ['glossary', 'awards', 'offices', 'calendar', 'procedures', 'facts'];

const refs = {};
for (const k of refOrder) refs[k] = readJson(refFiles[k]);
const flash = readJson(join(refDir, 'flashcards.json'));

for (const lang of ['es', 'en']) {
  const modules = {};
  for (const id of ORDER) {
    const m = readJson(join(modDir, id + '.json'));
    if (m && m[lang] != null) modules[id] = m[lang];
  }

  const reference = {};
  for (const k of refOrder) {
    if (refs[k] && refs[k][lang] != null) reference[k] = refs[k][lang];
  }

  let decks = [];
  if (flash && flash[lang] && flash[lang].decks != null) decks = flash[lang].decks;

  const payload = { modules, reference, flashcards: decks };

  // Escapar '</' para que un '</script>' en el contenido no corte el <script> que carga estos datos.
  const json = JSON.stringify(payload).replace(/<\//g, '<\\/');
  const js = 'window.HB_DATA = window.HB_DATA || {}; window.HB_DATA.' + lang + ' = ' + json + ';';
  const out = join(outDir, 'data.' + lang + '.js');
  writeFileSync(out, js, { encoding: 'utf8' }); // sin BOM
  const kb = Math.round(Buffer.byteLength(js) / 1024);
  console.log('OK  data.' + lang + '.js  (' + Object.keys(modules).length + ' modulos, ' + kb + ' KB)');
}
console.log('Listo. Abri index.html para ver el sitio actualizado.');
