// ============================================================
// The Handbook · DeMolay — validador de contenido (Node)
// Corre ANTES del build. Falla (exit 1) ante errores que romperían
// el sitio en silencio: quiz.correct fuera de rango, falta de
// paridad ES/EN, ids duplicados, JSON inválido, orden desincronizado.
//
// Uso:  node tools/validate-content.mjs
// ============================================================
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const site = dirname(here);
const modDir = join(site, 'content', 'modules');
const refDir = join(site, 'content', 'reference');

const ORDER = [
  'esencia', 'historia', 'membresia',
  'capitulo', 'oficiales', 'adultos', 'planificacion', 'actividades', 'reclutamiento', 'imagen',
  'seguridad', 'ritual',
  'organizacion', 'cuerpos', 'premios', 'fundar',
];
const REF_FILES = ['glossary', 'awards', 'offices', 'calendar', 'procedures', 'facts', 'flashcards'];
const LANGS = ['es', 'en'];

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

function load(path, label) {
  if (!existsSync(path)) { err(`Falta el archivo: ${label}`); return null; }
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    err(`JSON inválido en ${label}: ${e.message}`);
    return null;
  }
}

function isNonEmptyStr(s) { return typeof s === 'string' && s.trim().length > 0; }

// ---- Módulos ----
const onDisk = existsSync(modDir)
  ? readdirSync(modDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''))
  : [];
for (const id of ORDER) if (!onDisk.includes(id)) err(`ORDER incluye "${id}" pero no existe modules/${id}.json`);
for (const f of onDisk) if (!ORDER.includes(f)) err(`modules/${f}.json existe pero no está en ORDER (build-data lo ignoraría)`);

for (const id of ORDER) {
  const m = load(join(modDir, id + '.json'), `modules/${id}.json`);
  if (!m) continue;
  for (const lang of LANGS) {
    if (m[lang] == null) { err(`modules/${id}.json: falta la clave "${lang}"`); continue; }
    const c = m[lang];
    if (!Array.isArray(c.lessons)) err(`modules/${id}.json [${lang}]: "lessons" no es un array`);
    if (!Array.isArray(c.quiz)) { err(`modules/${id}.json [${lang}]: "quiz" no es un array`); continue; }
    c.quiz.forEach((q, i) => {
      const at = `modules/${id}.json [${lang}] quiz[${i}]`;
      if (!Array.isArray(q.options) || q.options.length < 2) err(`${at}: necesita al menos 2 opciones`);
      else if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length)
        err(`${at}: "correct"=${q.correct} fuera de rango (0..${q.options.length - 1})`);
      if (!isNonEmptyStr(q.q)) err(`${at}: "q" vacío`);
      if (!isNonEmptyStr(q.explain)) err(`${at}: "explain" vacío`);
      (q.options || []).forEach((o, k) => { if (!isNonEmptyStr(o)) err(`${at}: opción ${k} vacía`); });
    });
  }
  // Paridad ES/EN
  if (m.es && m.en) {
    const le = (m.es.lessons || []).length, ln = (m.en.lessons || []).length;
    if (le !== ln) err(`modules/${id}.json: distinta cantidad de lessons ES(${le}) vs EN(${ln})`);
    const qe = (m.es.quiz || []).length, qn = (m.en.quiz || []).length;
    if (qe !== qn) err(`modules/${id}.json: distinta cantidad de preguntas ES(${qe}) vs EN(${qn})`);
  }
}

// ---- Referencia: parsea + paridad de idiomas ----
const ref = {};
for (const name of REF_FILES) {
  const data = load(join(refDir, name + '.json'), `reference/${name}.json`);
  ref[name] = data;
  if (data) for (const lang of LANGS) if (data[lang] == null) err(`reference/${name}.json: falta la clave "${lang}"`);
}

// ---- Ids únicos + paridad: flashcards y procedures ----
function idSet(arr, key) {
  const seen = new Set(), dups = [];
  let missing = 0;
  (arr || []).forEach((x) => {
    const v = x && x[key];
    if (v == null) { missing++; return; }
    if (seen.has(v)) dups.push(v); else seen.add(v);
  });
  return { seen, dups, missing };
}

if (ref.flashcards) {
  for (const lang of LANGS) {
    const decks = (ref.flashcards[lang] && ref.flashcards[lang].decks) || [];
    const { seen, dups, missing } = idSet(decks, 'id');
    dups.forEach((d) => err(`flashcards.json [${lang}]: deck id duplicado "${d}"`));
    if (missing) err(`flashcards.json [${lang}]: ${missing} deck(s) sin "id"`);
    decks.forEach((dk, i) => { if (!Array.isArray(dk.cards) || !dk.cards.length) err(`flashcards.json [${lang}] deck[${i}] (${dk.id}): sin cartas`); });
    if (lang === 'en' && ref.flashcards.es && ref.flashcards.es.decks) {
      const es = new Set((ref.flashcards.es.decks || []).map((x) => x.id));
      [...seen].forEach((id) => { if (!es.has(id)) err(`flashcards.json: deck "${id}" está en EN pero no en ES`); });
      es.forEach((id) => { if (!seen.has(id)) err(`flashcards.json: deck "${id}" está en ES pero no en EN`); });
    }
  }
}

if (ref.procedures) {
  for (const lang of LANGS) {
    const items = (ref.procedures[lang] && ref.procedures[lang].items) || [];
    const { dups, missing } = idSet(items, 'id');
    dups.forEach((d) => err(`procedures.json [${lang}]: id duplicado "${d}"`));
    if (missing) err(`procedures.json [${lang}]: ${missing} item(s) sin "id"`);
  }
}

// ---- Páginas del Handbook (warning, no fatal) ----
function checkPages(obj, label) {
  const re = /^[0-9]{1,3}$/;
  JSON.stringify(obj, (k, v) => {
    if (k === 'page' && v != null && !re.test(String(v))) warn(`${label}: page="${v}" con formato raro (se espera 1-3 dígitos)`);
    return v;
  });
}
for (const id of ORDER) { const p = join(modDir, id + '.json'); if (existsSync(p)) checkPages(load(p, id), `modules/${id}.json`); }
if (ref.procedures) checkPages(ref.procedures, 'procedures.json');

// ---- Reporte ----
warnings.forEach((w) => console.warn('⚠ ' + w));
if (errors.length) {
  errors.forEach((e) => console.error('✗ ' + e));
  console.error(`\nFALLÓ la validación: ${errors.length} error(es).`);
  process.exit(1);
}
console.log(`OK validación: ${ORDER.length} módulos + referencia sin errores${warnings.length ? ` (${warnings.length} warning/s)` : ''}.`);
