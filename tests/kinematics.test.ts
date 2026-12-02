import { describe, expect, it } from 'vitest';
import { GAIT_TIMING, HEXAPOD_ACTUATOR, HEXAPOD_DEFAULTS, HEXAPOD_RANGES, type HexapodParams } from '../src/config/robot';
import { TripodGait, footOffset, gaitAmplitude, theoreticalSpeed } from '../src/robot/gait';
import { legFK, legIK, legLayouts, legSegments, neutralFoot } from '../src/robot/kinematics';

const KEYS = ['legLength', 'hipWidth', 'stepFrequency', 'strideLength', 'liftHeight'] as const;

/** 滑条范围的全部 2^5 个极值组合。 */
function cornerParams(): HexapodParams[] {
  const out: HexapodParams[] = [];
  for (let mask = 0; mask < 1 << KEYS.length; mask++) {
    const p = { ...HEXAPOD_DEFAULTS };
    KEYS.forEach((k, i) => (p[k] = (mask >> i) & 1 ? HEXAPOD_RANGES[k].max : HEXAPOD_RANGES[k].min));
    out.push(p);
  }
  return out;
}

describe('腿部运动学', () => {
  it('FK(IK(p)) = p', () => {
    const seg = legSegments(HEXAPOD_DEFAULTS);
    for (const leg of legLayouts(HEXAPOD_DEFAULTS)) {
      const n = neutralFoot(HEXAPOD_DEFAULTS, leg);
      for (const [dx, dy, dz] of [[0, 0, 0], [0.04, 0, 0], [-0.04, 0.01, 0.03], [0.02, -0.02, 0.05]]) {
        const target = [n[0] + dx, n[1] + dy, n[2] + dz];
        const p = legFK(seg, leg.yaw, legIK(seg, leg.yaw, target));
        for (let k = 0; k < 3; k++) expect(p[k]).toBeCloseTo(target[k], 10);
      }
    }
  });

  it('滑条范围内所有极值组合：整个步态周期的关节目标都在关节限位内', () => {
    const deg = Math.PI / 180;
    const lim = HEXAPOD_ACTUATOR.rangeDeg;
    const ranges = [lim.coxa, lim.femur, lim.tibia];
    for (const p of cornerParams()) {
      const gait = new TripodGait(p);
      const T = 1 / p.stepFrequency;
      const t0 = GAIT_TIMING.settleTime + GAIT_TIMING.rampCycles * T;
      for (let k = 0; k <= 100; k++) {
        const q = gait.targets(t0 + (k / 100) * T);
        q.forEach((a, j) => {
          const [lo, hi] = ranges[j % 3];
          expect(a).toBeGreaterThanOrEqual(lo * deg);
          expect(a).toBeLessThanOrEqual(hi * deg);
        });
      }
    }
  });
});

describe('三足步态', () => {
  it('支撑相足端匀速后移一个步幅，摆动相首尾不抬脚', () => {
    const p = HEXAPOD_DEFAULTS;
    const d = GAIT_TIMING.dutyFactor;
    expect(footOffset(p, 0, 1)).toEqual([p.strideLength / 2, 0]);
    expect(footOffset(p, d / 2, 1)[0]).toBeCloseTo(0, 12);
    const end = footOffset(p, d - 1e-9, 1);
    expect(end[0]).toBeCloseTo(-p.strideLength / 2, 8);
    expect(footOffset(p, d, 1)[1]).toBeCloseTo(0, 12);
    expect(footOffset(p, (1 + d) / 2, 1)[1]).toBeCloseTo(p.liftHeight, 12);
  });

  it('站立期步幅为 0，爬坡结束后为 1', () => {
    const p = HEXAPOD_DEFAULTS;
    expect(gaitAmplitude(p, GAIT_TIMING.settleTime)).toBe(0);
    expect(gaitAmplitude(p, GAIT_TIMING.settleTime + GAIT_TIMING.rampCycles / p.stepFrequency)).toBe(1);
  });

  it('理论速度 = 步幅 × 步频 / 支撑占比', () => {
    expect(theoreticalSpeed(HEXAPOD_DEFAULTS)).toBeCloseTo((0.06 * 1.0) / 0.5, 12);
  });
});
