import { describe, expect, it } from 'vitest';
import { LocomotionTracker, tiltFromXmat, yawFromXmat } from '../src/metrics/locomotion';

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rotZ = (a: number) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const rotX = (a: number) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];

describe('行走指标', () => {
  it('偏航角与倾角', () => {
    expect(yawFromXmat(rotZ(0.3))).toBeCloseTo(0.3, 12);
    expect(tiltFromXmat(rotX(0.2))).toBeCloseTo(0.2, 12);
    expect(tiltFromXmat(I)).toBe(0);
  });

  it('匀速运动：窗口速度、平均速度、距离都正确，起步前不计入', () => {
    const tr = new LocomotionTracker(1, 0.5);
    const dt = 0.002;
    for (let k = 1; k <= 2000; k++) {
      const t = k * dt;
      const x = t < 0.5 ? 0 : 0.1 * (t - 0.5);
      tr.update(t, [x, 0.01 * x, 0.1], I);
    }
    const s = tr.snapshot;
    expect(s.speed).toBeCloseTo(0.1, 9);
    expect(s.averageSpeed).toBeCloseTo(0.1, 9);
    expect(s.distance).toBeCloseTo(0.35, 9);
    expect(s.lateralDrift).toBeCloseTo(0.0035, 9);
    expect(s.falls).toBe(0);
  });

  it('跌倒计数：直立 → 倾倒算一次，持续倾倒不重复计数', () => {
    const tr = new LocomotionTracker(1, 0);
    tr.update(0.1, [0, 0, 0], I);
    tr.update(0.2, [0, 0, 0], rotX(1.2));
    tr.update(0.3, [0, 0, 0], rotX(1.3));
    expect(tr.snapshot.fallen).toBe(true);
    tr.update(0.4, [0, 0, 0], I);
    tr.update(0.5, [0, 0, 0], rotX(1.5));
    expect(tr.snapshot.falls).toBe(2);
  });
});
