// Writes the public browser config from deployment/local environment secrets.
// The generated config.js is ignored by Git and included in the static build.

'use strict';
const fs = require('fs');
const path = require('path');

const tileApiKey = process.env.CARTO_TILE_API_KEY;
if (!tileApiKey) {
  throw new Error('Set CARTO_TILE_API_KEY before building the site config.');
}

const configPath = path.join(__dirname, '../config.js');
fs.writeFileSync(configPath, `window.CARTO_TILE_API_KEY = ${JSON.stringify(tileApiKey)};\n`);
console.log(`wrote ${configPath}`);
