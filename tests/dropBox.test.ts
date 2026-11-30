import { describe, expect, it } from 'vitest';
import { DROP_BOX } from '../src/config/physics';
import { RestDetector } from '../src/metrics/rest';
import { loadMujoco } from '../src/physics/mujoco';
import { Simulation } from '../src/physics/simulation';
import { DROP_BOX_JOINT, dropBoxMjcf } from '../src/scenes/dropBox';

const SIM_SECONDS = 5;

async function runDrop() {
  const mj = await loadMujoco();
  const sim = new Simulation(mj, dropBoxMjcf());
  const detector = new RestDetector();
  let restAt: number | null = null;
  const steps = Math.round(SIM_SECONDS / sim.timestep);
  for (let i = 0; i < steps; i++) {
    sim.step();
    if (detector.update(sim.time, sim.freeBodyState(DROP_BOX_JOINT)) && restAt === null) {
      restAt = detector.restStart;
    }
  }
  const final = sim.freeBodyState(DROP_BOX_JOINT);
  const qpos = Array.from(sim.data.qpos);
  const qvel = Array.from(sim.data.qvel);
  sim.dispose();
  return { final, restAt, qpos, qvel };
}

describe('M1 落体方块', () => {
  it('落到地面并静止', async () => {
    const { final, restAt } = await runDrop();
    // 平躺时质心高度 ≈ 半边长；MuJoCo 软接触允许毫米级穿透。
    expect(final.position[2]).toBeGreaterThan(DROP_BOX.halfSize - 0.002);
    expect(final.position[2]).toBeLessThan(DROP_BOX.halfSize + 0.002);
    expect(restAt).not.toBeNull();
    // 从 1 m 自由落体约 0.45 s 着地，翻滚后应在数秒内静止。
    expect(restAt!).toBeLessThan(SIM_SECONDS - 0.5);
  });

  it('确定性：同一配置运行两次，状态逐位一致', async () => {
    const a = await runDrop();
    const b = await runDrop();
    expect(b.qpos).toEqual(a.qpos);
    expect(b.qvel).toEqual(a.qvel);
    expect(b.restAt).toBe(a.restAt);
  });
});
