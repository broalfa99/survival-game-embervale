// Embervale — the hand-in program (Node 22, standard library only). It copies
// game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json with the vendored make.fun library, exactly as the kit
// asks. Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the others refuse
// an entry the scorer would refuse (more than 4 screenshots or one over 256 KiB;
// more than 993 files in game/ or 48 MiB of game files in all, or a path under
// game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`dossier.json written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; list every problem found so the
  // fix is visible in one local run instead of one at a time.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of findProblems(out, caps)) console.error(`  ${line}`);
  process.exitCode = 1;
}

/** Every cap or shape problem in `out`, in plain words, or [] when none is found. */
function findProblems(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  const countTree = (root: string, rel: string): { files: number; bytes: number; entries: number } => {
    let files = 0;
    let bytes = 0;
    let entries = 0;
    for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      entries += 1;
      if (Buffer.byteLength(path) > GAME_PATH_MAX_BYTES) {
        problems.push(`game/${path} is a path of ${n(Buffer.byteLength(path))} bytes (max ${n(GAME_PATH_MAX_BYTES)})`);
      }
      const full = join(root, path);
      if (entry.isDirectory()) {
        const sub = countTree(root, path);
        files += sub.files;
        bytes += sub.bytes;
        entries += sub.entries;
      } else if (entry.isFile()) {
        files += 1;
        bytes += lstatSync(full).size;
      } else {
        problems.push(`game/${path} is a symbolic link or special file (game/ holds plain files only)`);
      }
    }
    return { files, bytes, entries };
  };

  if (!existsSync(gameDir)) {
    problems.push('game/ is missing');
  } else {
    const tree = countTree(gameDir, '');
    if (tree.entries > caps.game_max_files) {
      problems.push(`game/ has ${n(tree.entries)} files and directories (max ${n(caps.game_max_files)})`);
    }
    if (tree.bytes > caps.game_max_bytes) {
      problems.push(`game/'s files come to ${n(tree.bytes)} bytes (max ${n(caps.game_max_bytes)})`);
    }
    const index = join(gameDir, 'index.html');
    if (!existsSync(index)) problems.push('game/index.html is missing');
    else if (lstatSync(index).size > INDEX_HTML_MAX_BYTES) {
      problems.push(`game/index.html is ${n(lstatSync(index).size)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) problems.push('screenshots/ holds no image');
    if (shots.length > Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES)) {
      problems.push(`screenshots/ has ${shots.length} files (max ${DOSSIER_MAX_IMAGES})`);
    }
    const pngHead = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
      }
      const full = join(shotsDir, name);
      const size = lstatSync(full).size;
      if (size > Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES)) {
        problems.push(`screenshots/${name} is ${n(size)} bytes (max ${n(DOSSIER_MAX_BYTES)})`);
      }
      const head = readFileSync(full).subarray(0, 8);
      if (!head.equals(pngHead) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        problems.push(`screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }
  return problems;
}
