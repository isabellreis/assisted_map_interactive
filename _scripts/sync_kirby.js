// Sync Kirby entry text and image files from FTP for the static map build.
// Run: node _scripts/sync_kirby.js  (from the map project root)

'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FTP_ROOT = process.env.ASSISTED_KIRBY_FTP_URL;
const FTP_USER = process.env.ASSISTED_KIRBY_FTP_USER;
const FTP_PASSWORD = process.env.ASSISTED_KIRBY_FTP_PASSWORD;
const CONTENT_TYPES = ['1_textual', '2_visual', '3_audio', '4_performative'];
const OUTPUT_ROOT = path.join(__dirname, '../_data/kirby');
const CONTENT_PATH = path.join(OUTPUT_ROOT, 'content');

if (!FTP_ROOT) {
  throw new Error('Set ASSISTED_KIRBY_FTP_URL before syncing.');
}

const ftpRoot = new URL(FTP_ROOT);
if (!['ftp:', 'ftps:'].includes(ftpRoot.protocol)) {
  throw new Error('ASSISTED_KIRBY_FTP_URL must use ftp:// or ftps://.');
}
if (ftpRoot.username || ftpRoot.password) {
  throw new Error('Do not put FTP credentials in ASSISTED_KIRBY_FTP_URL; use the FTP user/password environment variables.');
}
if (ftpRoot.search || ftpRoot.hash) {
  throw new Error('ASSISTED_KIRBY_FTP_URL must not include a query string or fragment.');
}
if (!FTP_USER || !FTP_PASSWORD) {
  throw new Error('Set ASSISTED_KIRBY_FTP_USER and ASSISTED_KIRBY_FTP_PASSWORD before syncing.');
}

function netrcValue(value) {
  if (/[\r\n]/.test(value)) throw new Error('FTP credentials must not contain newline characters.');
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

const netrcContents =
  `machine ${ftpRoot.hostname}\nlogin ${netrcValue(FTP_USER)}\npassword ${netrcValue(FTP_PASSWORD)}\n`;
const credentialsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'assisted-kirby-'));
const netrcPath = path.join(credentialsDir, 'netrc');
try {
  fs.writeFileSync(netrcPath, netrcContents, { mode: 0o600 });
} catch (error) {
  fs.rmSync(credentialsDir, { recursive: true, force: true });
  throw error;
}

function remoteUrl(parts) {
  const url = new URL(ftpRoot.href);
  const rootPath = url.pathname.replace(/\/+$/, '');
  const encodedParts = parts.map(part => encodeURIComponent(part)).join('/');
  url.pathname = `${rootPath}/content/${encodedParts}/`;
  return url.href;
}

function curl(args) {
  return execFileSync('curl', [
    '--fail', '--silent', '--show-error', '--ftp-pasv', '--globoff',
    '--connect-timeout', '20', '--max-time', '120',
    '--netrc-file', netrcPath,
    ...args,
  ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
}

function safeListingNames(listing) {
  return listing.split(/\r?\n/)
    .map(name => name.trim().replace(/\/+$/, ''))
    .filter(name => name && name !== '.' && name !== '..')
    .map(name => name.split(/[\\/]/).pop())
    .filter(name => name && name !== '.' && name !== '..');
}

function listRemote(parts) {
  return safeListingNames(curl(['--list-only', remoteUrl(parts)]));
}

function download(parts, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  curl(['--output', destination, remoteUrl(parts.slice(0, -1)) + encodeURIComponent(parts[parts.length - 1])]);
}

const stagingPath = path.join(OUTPUT_ROOT, `content.staging-${process.pid}`);
const backupPath = path.join(OUTPUT_ROOT, `content.previous-${process.pid}`);
let movedOldContent = false;

try {
  fs.mkdirSync(OUTPUT_ROOT, { recursive: true });
  fs.mkdirSync(stagingPath);

  let syncedEntries = 0;
  for (const typeFolder of CONTENT_TYPES) {
    const entryFolders = listRemote([typeFolder]);
    for (const entryFolder of entryFolders) {
      if (entryFolder.startsWith('_') || entryFolder.startsWith('.')) continue;

      const remoteFiles = listRemote([typeFolder, entryFolder]);
      if (!remoteFiles.includes('entry.txt')) continue;

      const imageFiles = remoteFiles.filter(file =>
        /\.(jpg|jpeg|png|webp)$/i.test(file) && !file.includes('al-test-image')
      );
      for (const file of ['entry.txt', ...imageFiles]) {
        download(
          [typeFolder, entryFolder, file],
          path.join(stagingPath, typeFolder, entryFolder, file),
        );
      }
      syncedEntries++;
    }
  }

  if (syncedEntries === 0) {
    throw new Error('No Kirby entries were found; refusing to replace the current synced content.');
  }

  if (fs.existsSync(CONTENT_PATH)) {
    fs.renameSync(CONTENT_PATH, backupPath);
    movedOldContent = true;
  }
  fs.renameSync(stagingPath, CONTENT_PATH);
  if (movedOldContent) fs.rmSync(backupPath, { recursive: true, force: true });

  console.log(`synced ${syncedEntries} Kirby entries and their image files to ${CONTENT_PATH}`);
} catch (error) {
  if (fs.existsSync(stagingPath)) fs.rmSync(stagingPath, { recursive: true, force: true });
  if (movedOldContent && !fs.existsSync(CONTENT_PATH) && fs.existsSync(backupPath)) {
    fs.renameSync(backupPath, CONTENT_PATH);
  }
  throw error;
} finally {
  fs.rmSync(credentialsDir, { recursive: true, force: true });
}
