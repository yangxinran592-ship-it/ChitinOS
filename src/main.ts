import wasmUrl from '@mujoco/mujoco/mujoco.wasm?url';
import { DROP_BOX, GROUND, SIM } from './config/physics';
import { RestDetector } from './metrics/rest';
import { loadMujoco } from './physics/mujoco';
import { Simulation } from './physics/simulation';
import { Viewport } from './render/viewport';
import { DROP_BOX_JOINT, dropBoxMjcf } from './scenes/dropBox';
import { Hud, showOverlay } from './ui/hud';
import './ui/style.css';

async function main() {
  const root = document.getElementById('app')!;
  const loading = showOverlay(root, '正在加载 MuJoCo 物理引擎…');

  const mj = await loadMujoco(wasmUrl);
  const sim = new Simulation(mj, dropBoxMjcf());
  const boxGeom = sim.geoms().find((g) => g.name === 'drop_box_geom') ?? null;

  const viewport = new Viewport(root);
  viewport.build(sim);

  const rest = new RestDetector();
  let playing = true;
  let following = false;
  let accumulator = 0;
  let atRest = false;

  const stepOnce = () => {
    sim.step();
    atRest = rest.update(sim.time, sim.freeBodyState(DROP_BOX_JOINT));
  };

  const hud = new Hud(
    root,
    {
      onTogglePlay: () => hud.setPlaying((playing = !playing)),
      onStep: () => {
        hud.setPlaying((playing = false));
        stepOnce();
      },
      onReset: () => {
        sim.reset();
        rest.reset();
        atRest = false;
        accumulator = 0;
      },
      onToggleFollow: () => {
        following = !following;
        viewport.follow(following ? boxGeom : null);
        hud.setFollowing(following);
      },
    },
    mj.mj_versionString(),
  );
  hud.setTimestep(sim.timestep);
  hud.setPlaying(playing);

  loading.remove();

  // 固定步长：物理以 timestep 推进，与显示帧率解耦；渲染帧只读取最新状态。
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, SIM.maxCatchUp);
    last = now;
    if (playing) {
      accumulator += dt;
      const ts = sim.timestep;
      while (accumulator >= ts) {
        stepOnce();
        accumulator -= ts;
      }
    }

    viewport.sync(sim);
    viewport.render();

    const s = sim.freeBodyState(DROP_BOX_JOINT);
    hud.update({
      time: sim.time,
      height: s.position[2],
      speed: Math.hypot(...s.linearVelocity),
      contacts: sim.contactCount,
      status: atRest ? 'rest' : sim.contactCount > 0 ? 'contact' : 'falling',
      restAt: rest.restStart,
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // 便于在控制台检查。
  Object.assign(window, { chitin: { sim, mj, config: { DROP_BOX, GROUND, SIM } } });
}

main().catch((err) => {
  console.error(err);
  showOverlay(document.getElementById('app')!, `初始化失败：\n${err instanceof Error ? err.message : String(err)}`, true);
});
