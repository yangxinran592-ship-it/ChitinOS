import { describe, expect, it } from 'vitest';
import { HEXAPOD_BODY, HEXAPOD_DEFAULTS, type HexapodParams } from '../src/config/robot';
import { loadMujoco } from '../src/physics/mujoco';
import { Simulation } from '../src/physics/simulation';
import { ROOT_BODY, STAND_KEY } from '../src/robot/hexapod';
import { standHeight } from '../src/robot/kinematics';
import { flatGroundScene } from '../src/scenes/flatGround';

async function makeSim(p: HexapodParams = HEXAPOD_DEFAULTS) {
  const mj = await loadMujoco();
  const scene = flatGroundScene(p);
  return { sim: new Simulation(mj, scene.mjcf, STAND_KEY), scene };
}

describe('六足 MJCF 生成器', () => {
  it('能编译：18 个执行器、6 个触觉传感器', async () => {
    const { sim } = await makeSim();
    expect(sim.model.nu).toBe(18);
    expect(sim.model.nsensor).toBe(6);
    sim.dispose();
  });

  it('外观 geom 不参与碰撞、不计质量：整机质量 = 碰撞 geom 质量之和', async () => {
    const { sim } = await makeSim();
    const b = HEXAPOD_BODY;
    const expected = b.torsoMass + 6 * (b.coxaMass + b.femurMass + b.tibiaMass + 0.005);
    expect(sim.subtreeMass(sim.id('body', ROOT_BODY))).toBeCloseTo(expected, 9);
    for (const g of sim.geoms()) {
      if (g.group === 2) expect(g.collides).toBe(false);
      if (g.group === 3) expect(g.collides).toBe(true);
    }
    sim.dispose();
  });

  it('参数改变会反映到模型：腿长 → 小腿碰撞体长度，髋宽 → 中腿髋位置', async () => {
    const a = await makeSim({ ...HEXAPOD_DEFAULTS, legLength: 0.2, hipWidth: 0.16 });
    const b = await makeSim({ ...HEXAPOD_DEFAULTS, legLength: 0.26, hipWidth: 0.2 });
    const tibiaHalf = (s: Simulation) => s.model.geom_size[3 * s.id('geom', 'LM_tibia_col') + 1];
    // capsule size[1] = 半长 = (tibia − footRadius) / 2，tibia = 0.6 × legLength
    expect(tibiaHalf(a.sim)).toBeCloseTo((0.6 * 0.2 - HEXAPOD_BODY.footRadius) / 2, 9);
    expect(tibiaHalf(b.sim)).toBeCloseTo((0.6 * 0.26 - HEXAPOD_BODY.footRadius) / 2, 9);
    const hipY = (s: Simulation) => s.model.body_pos[3 * s.id('body', 'LM_coxa_link') + 1];
    expect(hipY(a.sim)).toBeCloseTo(0.08, 9);
    expect(hipY(b.sim)).toBeCloseTo(0.1, 9);
    a.sim.dispose();
    b.sim.dispose();
  });

  it('站立关键帧：保持站立控制 1 s 后躯干高度接近设计值、6 足着地', async () => {
    const { sim, scene } = await makeSim();
    sim.step(500, (s) => s.ctrl.set(scene.robot.standCtrl));
    const torso = sim.id('body', ROOT_BODY);
    const z = sim.data.xpos[3 * torso + 2];
    // 舵机有限刚度会让躯干略微下沉，允许 1 cm。
    expect(z).toBeGreaterThan(standHeight(HEXAPOD_DEFAULTS) - 0.01);
    expect(z).toBeLessThan(standHeight(HEXAPOD_DEFAULTS) + 0.002);
    for (let i = 0; i < 6; i++) expect(sim.sensorScalar(i)).toBeGreaterThan(0);
    sim.dispose();
  });
});
