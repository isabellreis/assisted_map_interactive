// Builds _data/archive.json from the local backend extract.
// Run: node _scripts/backend_to_archive.js (from the map project root)

'use strict';
const fs   = require('fs');
const path = require('path');

const CONTENT_DIR = path.join(__dirname, '../../_data/_backend-extract/content');
const GEO_PATH    = path.join(__dirname, '../_data/world_joined.geojson');
const OUT_PATH    = path.join(__dirname, '../_data/archive.json');

const TYPE_SLUG = {
  '1_textual':      'textual',
  '2_visual':       'visual',
  '3_audio':        'audio',
  '4_performative': 'performative',
};

function parseKirby(txt) {
  const fields = {};
  txt.split(/\n----\n/).forEach(section => {
    const colonIdx = section.indexOf(':');
    if (colonIdx === -1) return;
    const key = section.slice(0, colonIdx).trim().toLowerCase();
    const value = section.slice(colonIdx + 1).trim();
    fields[key] = value;
  });
  return fields;
}

function extractOrigins(contextStr) {
  if (!contextStr) return [];
  const matches = [...contextStr.matchAll(/origin:\s*(.+)/g)];
  return [...new Set(
    matches
      .map(match => match[1].trim().replace(/^["']+|["']+$/g, '').trim())
      .filter(value => value && /[a-zA-Z]/.test(value))
  )];
}

const geo = JSON.parse(fs.readFileSync(GEO_PATH, 'utf8'));
const categoryByCountry = {};
geo.features.forEach(feature => {
  if (feature.properties.name && feature.properties.category) {
    categoryByCountry[feature.properties.name] = feature.properties.category;
  }
});

if (!fs.existsSync(CONTENT_DIR)) {
  throw new Error(`Backend extract content not found at ${CONTENT_DIR}.`);
}

const archive = [];

for (const typeFolder of Object.keys(TYPE_SLUG)) {
  const typeDir = path.join(CONTENT_DIR, typeFolder);
  if (!fs.existsSync(typeDir)) continue;
  const typeSlug = TYPE_SLUG[typeFolder];

  for (const entryFolder of fs.readdirSync(typeDir)) {
    if (entryFolder.startsWith('_')) continue;
    const entryDir = path.join(typeDir, entryFolder);
    const txtPath = path.join(entryDir, 'entry.txt');
    if (!fs.existsSync(txtPath)) continue;

    const fields = parseKirby(fs.readFileSync(txtPath, 'utf8'));
    const entrySlug = entryFolder.replace(/^\d+_/, '');
    const countries = extractOrigins(fields.context);
    const statusContext = countries.length
      ? categoryByCountry[countries[0]] || null
      : null;

    archive.push({
      id: entrySlug,
      title: fields.title || entrySlug,
      creator: fields.author || null,
      description: fields.extract || null,
      type: typeSlug,
      year: fields.year ? parseInt(fields.year, 10) : null,
      status_context: statusContext,
      countries,
      thumbnail: null,
      url: `https://assistedlab.ch/${typeSlug}/${entrySlug}`,
    });
  }
}

if (archive.length === 0) {
  throw new Error(`No Kirby entries found in ${CONTENT_DIR}; refusing to write an empty archive.`);
}

archive.sort((a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title || ''));

fs.writeFileSync(OUT_PATH, JSON.stringify(archive, null, 2));
console.log(`wrote ${archive.length} entries to ${OUT_PATH}`);

const distribution = {};
archive.forEach(entry => entry.countries.forEach(country => {
  distribution[country] = (distribution[country] || 0) + 1;
}));
console.log('distribution:', JSON.stringify(distribution, null, 2));
