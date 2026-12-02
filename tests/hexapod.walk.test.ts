import { describe, expect, it } from 'vitest';
import { HEXAPOD_DEFAULTS, type HexapodParams } from '../src/config/robot';
import { loadMujoco } from '../src/physics/mujoco';
import { theoreticalSpeed } from '../src/robot/gait';
import { HexapodRun } from '../src/robot/hexapodRun';

const DURATION = 10; // s

async function walk(p: HexapodParams = HEXAPOD_DEFAULTS) {
  const mj = await loadMujoco();
  const run = new HexapodRun(mj, p);
  run.runUntil(DURATION);
  const result = {
    metrics: { ...run.metrics },
    qpos: Array.from(run.sim.data.qpos),
    qvel: Array.from(run.sim.data.qvel),
  };
  run.dispose();
  return result;
}

describe('六足三足步态：平地 10 s', () => {
  it('确定性：同一配置运行两次，状态与指标逐位一致', async () => {
    const a = await walk();
    const b = await walk();
    expect(b.qpos).toEqual(a.qpos);
    expect(b.qvel).toEqual(a.qvel);
    expect(b.metrics).toEqual(a.metrics);
  });

  it('稳定前进：不跌倒、航向与侧向漂移小、稳态速度接近理论值', async () => {
    const { metrics: m } = await walk();
    expect(m.falls).toBe(0);
    expect(m.distance).toBeGreaterThan(0.5);
    expect(Math.abs(m.heading)).toBeLessThan((10 * Math.PI) / 180);
    expect(Math.abs(m.lateralDrift)).toBeLessThan(0.1 * m.distance);
    // 稳态窗口速度与无打滑理论值相差不超过 15%。
    const vt = theoreticalSpeed(HEXAPOD_DEFAULTS);
    expect(m.speed).toBeGreaterThan(0.85 * vt);
    expect(m.speed).toBeLessThan(1.15 * vt);
  });
});
