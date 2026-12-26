/**
 * Puts one built game, or the start page, into the gh-pages branch of the site.
 * In a workflow: see action.yml. On a PC: GAME=x FROM=dist node publish/publish.mjs --into <folder> only fills a folder, for trying things out.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { GAME: game = '', FROM: from, VERSION, SITE_KEY: key } = process.env, SITE = 'git@github.com:osomoore/machine-shop.git', BRANCH = 'gh-pages';
const into = process.argv.includes('--into') ? path.resolve(process.argv[process.argv.indexOf('--into') + 1]) : null;
const fail = (why) => { console.error(`Not published: ${why}`); process.exit(1); };
if (!from || !fs.existsSync(from)) fail(`there is no build at ${from}`);
if (!/^[a-z0-9-]*$/.test(game)) fail(`${game} is not a folder name`);

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')), built = path.join(temp, 'built');
if (fs.statSync(from).isDirectory()) fs.cpSync(from, built, { recursive: true }); else { fs.mkdirSync(built); fs.copyFileSync(from, path.join(built, 'index.html')); }
if (!fs.existsSync(path.join(built, 'index.html'))) fail('the build has no index.html');
const files = fs.readdirSync(built, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).sort();

// The repositories are private and the site is not: stop when something personal or a source map is in the build.
const PRIVATE = [[/[A-Za-z]:[\\/]+Users[\\/]+\w+/, 'a path on a PC'], [/[\w.+-]+@(gmail|outlook|hotmail|yahoo|icloud)\.com/i, 'a mail address'], [/-----BEGIN [A-Z ]*PRIVATE KEY/, 'a private key'], [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'a GitHub token']];
let size = 0;
const hash = createHash('sha256');
for (const f of files) {
  const data = fs.readFileSync(f), name = path.relative(built, f);
  size += data.length; hash.update(name).update(data);
  if (/\.(map|tsx?|env|pem|hash)$|^\.git/.test(name)) fail(`${name} does not belong in a build`);
  if (/\.(html|js|mjs|css|json|txt|svg|webmanifest)$/.test(name)) for (const [what, says] of PRIVATE) if (!name.includes('LICENSE') && what.test(data.toString('utf8'))) fail(`${name} contains ${says}`);
}
if (size > 100e6) fail(`${Math.round(size / 1e6)} MB is too much`);

if (game) {
  const commit = process.env.GITHUB_SHA ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
  const pkg = fs.existsSync('package.json') ? JSON.parse(fs.readFileSync('package.json', 'utf8')) : {};
  // Licences of everything that is bundled, unless the build brings its own list
  const list = path.join(built, 'THIRD-PARTY-LICENSES.txt'), parts = Object.keys(pkg.dependencies ?? {}).filter((d) => !d.startsWith('@types/'));
  if (parts.length && !fs.existsSync(list)) fs.writeFileSync(list, parts.map((d) => {
    const dir = path.join('node_modules', d), p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')), file = fs.readdirSync(dir).find((x) => /^licen[cs]e/i.test(x));
    return `${d} ${p.version} (${p.license})\n\n${file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : p.homepage ?? ''}`;
  }).join(`\n\n${'-'.repeat(80)}\n\n`));
  for (const f of files) if (f.endsWith('.html')) {
    const html = fs.readFileSync(f, 'utf8'), up = '../'.repeat(path.relative(built, f).split(path.sep).length + 1);
    if (!/<head[^>]*>/i.test(html)) fail(`${path.relative(built, f)} has no head`);
    fs.writeFileSync(f, html.replace(/<head[^>]*>/i, (head) => `${head}\n<script src="${up}pad.js" data-game="${game}"></script>`));
  }
  fs.writeFileSync(path.join(built, 'build.json'), JSON.stringify({ version: (VERSION || pkg.version || '').replace(/^v/, ''), commit: commit.slice(0, 7), time: new Date().toISOString().slice(0, 19) + 'Z', build: hash.digest('hex').slice(0, 12) }));
}

/** Replaces this game, or everything except the games, and leaves the rest of the site alone. */
function place(site) {
  if (game) { const dir = path.join(site, 'games', game); fs.rmSync(dir, { recursive: true, force: true }); fs.cpSync(built, dir, { recursive: true }); return; }
  for (const f of fs.readdirSync(site)) if (f !== '.git' && f !== 'games') fs.rmSync(path.join(site, f), { recursive: true });
  fs.cpSync(built, site, { recursive: true });
  fs.writeFileSync(path.join(site, '.nojekyll'), '');
}
if (into) { fs.mkdirSync(into, { recursive: true }); place(into); console.log(`${game || 'start page'}: ${files.length} files, ${(size / 1e6).toFixed(1)} MB in ${into}`); process.exit(); }

if (!key) fail('the secret with the deploy key is missing');
const keyFile = path.join(temp, 'key'), hosts = path.join(temp, 'hosts');
fs.writeFileSync(keyFile, `${key.trim()}\n`, { mode: 0o600 });
fs.writeFileSync(hosts, 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl\n');
const bot = ['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com'];
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_SSH_COMMAND: `ssh -i ${keyFile} -o IdentitiesOnly=yes -o UserKnownHostsFile=${hosts}` } }).trim();

// The branch is always one commit, so old builds do not pile up. When another game is published at the same moment, start again from its result.
for (let round = 1; ; round++) {
  const site = path.join(temp, `site${round}`);
  fs.mkdirSync(site); git(site, 'init', '-q'); git(site, 'remote', 'add', 'origin', SITE);
  const old = git(site, 'ls-remote', 'origin', `refs/heads/${BRANCH}`).split('\t')[0];
  if (old) { git(site, 'fetch', '-q', '--depth', '1', 'origin', BRANCH); git(site, 'checkout', '-q', 'FETCH_HEAD'); }
  place(site);
  git(site, 'checkout', '-q', '--orphan', 'next'); git(site, 'add', '-A');
  git(site, ...bot, 'commit', '-q', '-m', `Publish ${game || 'the start page'}`);
  try { git(site, 'push', '-q', `--force-with-lease=${BRANCH}:${old}`, 'origin', `next:${BRANCH}`); console.log(`Published ${game || 'the start page'}: ${files.length} files, ${(size / 1e6).toFixed(1)} MB`); break; }
  catch (e) { if (round === 6) fail(String(e.stderr || e)); execFileSync('sleep', [String(round * 2)]); }
}
fs.rmSync(temp, { recursive: true, force: true });
