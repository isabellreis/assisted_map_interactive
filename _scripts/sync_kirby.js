// Sync Kirby entry text files from FTP for the local map-data build.
// Run: node _scripts/sync_kirby.js  (from the map project root)

'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { StringDecoder } = require('string_decoder');

const CONTENT_TYPES = ['1_textual', '2_visual', '3_audio', '4_performative'];
const OUTPUT_ROOT = path.join(__dirname, '../_data/kirby');
const CONTENT_PATH = path.join(OUTPUT_ROOT, 'content');

function promptInput(question, hidden) {
  return new Promise((resolve, reject) => {
    let value = '';
    let finished = false;
    const decoder = new StringDecoder('utf8');

    function finish(error) {
      if (finished) return;
      finished = true;
      process.stdin.removeListener('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    }

    function onData(buffer) {
      for (const character of decoder.write(buffer)) {
        if (character === '\r' || character === '\n') {
          finish();
          return;
        }
        if (character === '\u0003' || character === '\u0004') {
          finish(new Error('FTP credential prompt cancelled.'));
          return;
        }
        if (character === '\u007f' || character === '\b') {
          const characters = [...value];
          if (characters.length) {
            characters.pop();
            value = characters.join('');
            if (!hidden) process.stdout.write('\b \b');
          }
          continue;
        }
        if (character >= ' ') {
          value += character;
          if (!hidden) process.stdout.write(character);
        }
      }
    }

    process.stdout.write(question);
    process.stdin.setRawMode(true);
    process.stdin.on('data', onData);
    process.stdin.resume();
  });
}

async function getCredential(name, question, hidden = false) {
  let value = process.env[name];
  if (!value) {
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
      throw new Error(`Set ${name} to run without an interactive terminal.`);
    }
    value = await promptInput(question, hidden);
  }
  if (!value) throw new Error(`${name} must not be empty.`);
  return value;
}

async function main() {
  const ftpRootValue = await getCredential('ASSISTED_KIRBY_FTP_URL', 'FTP URL: ');
  const ftpUser = await getCredential('ASSISTED_KIRBY_FTP_USER', 'FTP username: ');
  const ftpPassword = await getCredential('ASSISTED_KIRBY_FTP_PASSWORD', 'FTP password (hidden): ', true);
  let ftpRoot;
  try {
    ftpRoot = new URL(ftpRootValue);
  } catch {
    throw new Error('Invalid FTP URL. Use the complete ftp:// or ftps:// URL provided by your host.');
  }

  if (!['ftp:', 'ftps:'].includes(ftpRoot.protocol)) {
    throw new Error('ASSISTED_KIRBY_FTP_URL must use ftp:// or ftps://.');
  }
  if (ftpRoot.username || ftpRoot.password) {
    throw new Error('Do not put FTP credentials in ASSISTED_KIRBY_FTP_URL; use the prompts or environment variables.');
  }
  if (ftpRoot.search || ftpRoot.hash) {
    throw new Error('ASSISTED_KIRBY_FTP_URL must not include a query string or fragment.');
  }

  function netrcValue(value) {
    if (/[\r\n]/.test(value)) throw new Error('FTP credentials must not contain newline characters.');
    return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }

  const netrcContents =
    `machine ${ftpRoot.hostname}\nlogin ${netrcValue(ftpUser)}\npassword ${netrcValue(ftpPassword)}\n`;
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
    try {
      return execFileSync('curl', [
        '--fail', '--silent', '--show-error', '--ftp-pasv', '--globoff',
        '--connect-timeout', '20', '--max-time', '120',
        '--netrc-file', netrcPath,
        ...args,
      ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    } catch (error) {
      const target = args[args.length - 1];
      const detail = error.stderr ? String(error.stderr).trim() : error.message;
      throw new Error(`FTP request failed for ${target}: ${detail}`);
    }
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

        download(
          [typeFolder, entryFolder, 'entry.txt'],
          path.join(stagingPath, typeFolder, entryFolder, 'entry.txt'),
        );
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

    console.log(`synced ${syncedEntries} Kirby entry text files to ${CONTENT_PATH}`);
  } catch (error) {
    if (fs.existsSync(stagingPath)) fs.rmSync(stagingPath, { recursive: true, force: true });
    if (movedOldContent && !fs.existsSync(CONTENT_PATH) && fs.existsSync(backupPath)) {
      fs.renameSync(backupPath, CONTENT_PATH);
    }
    throw error;
  } finally {
    fs.rmSync(credentialsDir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
