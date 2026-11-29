// FALLWARD's hand-in for make.fun's "Make Minecraft (with a twist!)" bounty.
//
// The game is the plain static site in game/: one index.html, its classic scripts and a stylesheet,
// no build step and no network request. This program copies game/ and screenshots/ beside it to
// /output and writes /output/dossier.json, the entry summary the judge reads, with the vendored
// make.fun library (vendor/makefun-game.ts, the kit's copy, unchanged).
//
//   node main.ts                                  # writes /output
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Node 22.18 or later runs this file directly: no install, no flags, no build.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the dossier's bytes; the
// rest refuse an entry the gate would refuse, so this program checks them first and stops loudly.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const SHOT_MAX_BYTES = 262144;

function refusals(): string[] {
  const found: string[] = [];
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');

  if (!existsSync(join(gameDir, 'index.html'))) found.push('game/index.html is missing');
  if (statSync(join(gameDir, 'index.html')).size > 1024 * 1024) found.push('game/index.html is over 1 MiB');

  if (!existsSync(shotsDir)) {
    found.push('screenshots/ is missing');
    return found;
  }
  const shots = readdirSync(shotsDir)
    .filter((name) => !name.startsWith('.') && statSync(join(shotsDir, name)).isFile())
    .sort();
  if (shots.length < 3 || shots.length > 4) {
    found.push(`screenshots/ holds ${shots.length} files, and the entry needs 3 or 4`);
  }
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`screenshots/${name} has a name the gate refuses`);
    if (!/\.(png|jpe?g)$/i.test(name)) found.push(`screenshots/${name} is not a PNG or JPEG`);
    if (statSync(join(shotsDir, name)).size > SHOT_MAX_BYTES) found.push(`screenshots/${name} is over 256 KiB`);
  }
  return found;
}

const problems = refusals();
if (problems.length > 0) {
  for (const p of problems) console.error(`FALLWARD not handed in: ${p}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

let dossierBytes = 0;
try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  dossierBytes = Buffer.byteLength(dossier as unknown as string);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`FALLWARD not handed in: the dossier library refused the tree: ${err.message}`);
  process.exit(1);
}

// A short receipt. The grader keeps a run's output from you, so this is where a hand-in is read.
function countTree(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countTree(path);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += statSync(path).size;
    }
  }
  return { files, bytes };
}

const tree = countTree(join(out, 'game'));
const shots = readdirSync(join(out, 'screenshots')).sort();
console.log(`FALLWARD handed in: ${out}`);
console.log(`  game/         ${tree.files} files, ${(tree.bytes / 1024).toFixed(1)} KiB`);
console.log(`  screenshots/  ${shots.length} (${shots.join(', ')})`);
console.log(`  dossier.json  ${(dossierBytes / 1024).toFixed(1)} KiB`);
