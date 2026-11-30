import loadMujocoModule, { type MainModule } from '@mujoco/mujoco';

export type MujocoModule = MainModule;

let modulePromise: Promise<MujocoModule> | null = null;

/**
 * 加载 MuJoCo WASM 模块（单例）。
 * @param wasmUrl 浏览器端由打包器提供的 .wasm 地址；Node（测试）中省略，使用包内默认路径。
 */
export function loadMujoco(wasmUrl?: string): Promise<MujocoModule> {
  if (!modulePromise) {
    const options = wasmUrl ? { locateFile: (p: string) => (p.endsWith('.wasm') ? wasmUrl : p) } : undefined;
    modulePromise = loadMujocoModule(options);
  }
  return modulePromise;
}
