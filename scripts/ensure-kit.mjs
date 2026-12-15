// حزمة المكتبة بتتثبت من GitHub كملفات جاهزة بس (مفيش dist ولا مصادر جوه الحزمة)،
// فالسكربت ده بيجيب نسخة من المستودع، يبنيها، وينسخ dist جوه node_modules.
// الهدف إن `npm install && npm run build` يشتغل من غير أي خطوة زيادة على أي جهاز فيه git.
import { existsSync } from 'node:fs';
import { cp, mkdir } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kit = path.join(root, 'node_modules', 'arabic-rtl-ui-kit');
const dist = path.join(kit, 'dist', 'index.js');
const cache = path.join(root, '.kit-cache');
const repo = 'https://github.com/Mariam899776/arabic-rtl-ui-kit.git';

if (!existsSync(kit)) {
  console.log('[ensure-kit] arabic-rtl-ui-kit مش متثبت، شغّل npm install الأول');
  process.exit(0);
}
if (existsSync(dist)) process.exit(0);

function run(command, cwd) {
  execSync(command, { cwd, stdio: 'inherit' });
}

try {
  if (!existsSync(path.join(kit, 'src'))) {
    console.log('[ensure-kit] بجيب نسخة من المستودع وأبنيها...');
    if (!existsSync(cache)) run(`git clone --depth 1 ${repo} "${cache}"`, root);
    else run('git pull --ff-only', cache);
    run('npm install --no-audit --no-fund --ignore-scripts', cache);
    run('npm run build', cache);
    await mkdir(path.join(kit, 'dist'), { recursive: true });
    await cp(path.join(cache, 'dist'), path.join(kit, 'dist'), { recursive: true });
  } else {
    run('npm install --no-audit --no-fund --ignore-scripts', kit);
    run('npm run build', kit);
  }
  console.log('[ensure-kit] تمام، المكتبة اتبنت');
} catch (error) {
  console.error('[ensure-kit] البناء فشل:', error.message);
  process.exit(1);
}
