// M0 环境探测：记录编辑器升级里程碑所需工具链的可用性与版本。
// 用法：node scripts/m0/env-probe.mjs（仓库根目录）
// 输出：stdout 打印 JSON，并写入 test-results/m0/env-probe.json。
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const run = (cmd, args, timeout = 20000, shell = false) => {
  const result = spawnSync(cmd, args, { encoding: 'utf8', timeout, windowsHide: true, shell });
  if (result.error) return { found: false, error: result.error.code, status: null, version: '' };
  const firstLine = (result.stdout || '').trim().split(/\r?\n/)[0] || '';
  return { found: result.status === 0, error: null, status: result.status, version: firstLine };
};

const studio = JSON.parse(
  await readFile(new URL('../../apps/studio/package.json', import.meta.url), 'utf8'),
);

const probe = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  // Windows 上 npm 只是 .cmd 包装器；Node ≥20.12 起 spawnSync 无 shell 无法直接执行，
  // 否则探测会误报 ENOENT（npm 实际可用）。
  npm: run('npm', ['--version'], 20000, process.platform === 'win32'),
  studio: {
    react: studio.dependencies.react,
    vite: studio.devDependencies.vite,
    katex: studio.dependencies.katex,
    mermaid: studio.dependencies.mermaid,
    pdfjs: studio.dependencies['pdfjs-dist'],
  },
  docker: {
    cli: run('docker', ['--version']),
    serverVersion: run('docker', ['info', '--format', '{{.ServerVersion}}'], 30000),
  },
  latex: Object.fromEntries(
    ['latexmk', 'xelatex', 'pdflatex', 'biber', 'pandoc', 'kpsewhich'].map((tool) => [
      tool,
      run(tool, ['--version']),
    ]),
  ),
};

const outDir = new URL('../../test-results/m0/', import.meta.url);
await mkdir(outDir, { recursive: true });
await writeFile(new URL('env-probe.json', outDir), JSON.stringify(probe, null, 2), 'utf8');
console.log(JSON.stringify(probe, null, 2));
