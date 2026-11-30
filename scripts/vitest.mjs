// 以大写盘符的路径启动 Vitest。
// Windows 终端（如 VS Code）可能给出小写盘符 d:\…，Vitest 会因路径大小写不一致把运行器
// 加载两次，报 "Vitest failed to find the current suite"。其他平台上这里等同于直接运行 vitest。
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const upperDrive = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());

const cwd = upperDrive(process.cwd());
const pkg = createRequire(import.meta.url).resolve('vitest/package.json');
const bin = upperDrive(join(dirname(pkg), 'vitest.mjs'));

const r = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(r.status ?? 1);
