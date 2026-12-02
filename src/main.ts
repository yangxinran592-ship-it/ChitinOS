import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import { SIM } from './config/physics';
import { GAIT_TIMING, HEXAPOD_DEFAULTS, type HexapodParams } from './config/robot';
import { loadMujoco } from './physics/mujoco';
import { gaitAmplitude, theoreticalSpeed } from './robot/gait';
import { HexapodRun } from './robot/hexapodRun';
import { Viewport, type Quality } from './render/viewport';
import { Hud, showOverlay, type RunStatus } from './ui/hud';
import { ParamPanel } from './ui/paramPanel';
import './ui/style.css';

async function main() {
  const root = document.getElementById('app')!;
  const loading = showOverlay(root, '正在加载 MuJoCo 物理引擎…');

  const mj = await loadMujoco(wasmUrl);
  const viewport = new Viewport(root);

  let run!: HexapodRun;
  let playing = true;
  let following = true;
  let collision = false;
  let quality: Quality = 'high';
  let accumulator = 0;

  const params = new ParamPanel(
    root,
    HEXAPOD_DEFAULTS,
    (p) => load(p),
    () => {
      load(HEXAPOD_DEFAULTS);
      return HEXAPOD_DEFAULTS;
    },
  );

  /** 按参数重新生成 MJCF、仿真与画面。 */
  const load = (p: HexapodParams) => {
    run?.dispose();
    run = new HexapodRun(mj, p);
    viewport.build(run.sim);
    viewport.follow(following ? run.sim.id('geom', 'torso_col') : null);
    accumulator = 0;
    params.setSummary({
      massKg: run.sim.subtreeMass(run.rootBody),
      joints: run.sim.model.nu,
      theoreticalSpeed: theoreticalSpeed(p),
    });
  };

  const hud = new Hud(
    root,
    {
      onTogglePlay: () => hud.setPlaying((playing = !playing)),
      onStep: () => {
        hud.setPlaying((playing = false));
        run.step();
      },
      onReset: () => {
        run.reset();
        accumulator = 0;
      },
      onToggleFollow: () => {
        following = !following;
        viewport.follow(following ? run.sim.id('geom', 'torso_col') : null);
        hud.setFollowing(following);
      },
      onToggleCollision: () => {
        collision = !collision;
        viewport.setCollisionView(collision);
        hud.setCollision(collision);
      },
      onToggleQuality: () => {
        quality = quality === 'high' ? 'low' : 'high';
        viewport.setQuality(quality);
        hud.setQuality(quality);
      },
    },
    mj.mj_versionString(),
  );

  load(HEXAPOD_DEFAULTS);
  hud.setTimestep(run.sim.timestep);
  hud.setPlaying(playing);
  hud.setFollowing(following);
  loading.remove();

  const status = (): RunStatus => {
    const m = run.metrics;
    if (m.fallen) return 'fallen';
    if (run.sim.time < GAIT_TIMING.settleTime) return 'settling';
    return gaitAmplitude(run.params, run.sim.time) < 1 ? 'starting' : 'walking';
  };

  // 固定步长：物理以 timestep 推进，与显示帧率解耦；渲染帧只读取最新状态。
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, SIM.maxCatchUp);
    last = now;
    if (playing) {
      accumulator += dt;
      const n = Math.floor(accumulator / run.sim.timestep);
      accumulator -= n * run.sim.timestep;
      run.step(n);
    }

    viewport.sync(run.sim);
    viewport.render();

    const m = run.metrics;
    hud.update({ ...m, time: run.sim.time, theoreticalSpeed: theoreticalSpeed(run.params), status: status() });
    hud.frame();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // 便于在控制台检查。
  Object.assign(window, { chitin: { get run() { return run; }, mj, viewport } });
}

main().catch((err) => {
  console.error(err);
  showOverlay(document.getElementById('app')!, `初始化失败：\n${err instanceof Error ? err.message : String(err)}`, true);
});
