import { GAIT_TIMING, type HexapodParams } from '../config/robot';
import { legIK, legLayouts, legSegments, neutralFoot, type LegLayout, type LegSegments } from './kinematics';

/**
 * 三足步态（开环、足端笛卡尔轨迹 + 解析逆运动学）。
 *
 * 两组腿 {LF, RM, LR} 与 {RF, LM, RR} 相位差半个周期。对每条腿：
 * - 支撑相：足端在躯干坐标系中沿 −x 匀速直线后移 strideLength，高度不变。
 *   直线轨迹使足端相对地面的理想速度为零，减少打滑。
 * - 摆动相：足端以余弦插值从后端回到前端（两端速度为零），同时按 sin 曲线抬起 liftHeight。
 *
 * 控制器只输出关节目标角（写入位置执行器的 ctrl），运动完全由执行器力矩与足地摩擦产生。
 * 输出只依赖仿真时间，因此是确定的。
 */

/** 无打滑时的理论前进速度，单位 m/s：支撑相足端后移 strideLength 用时 duty / f。 */
export function theoreticalSpeed(p: HexapodParams): number {
  return (p.strideLength * p.stepFrequency) / GAIT_TIMING.dutyFactor;
}

/** 步幅缩放系数（0 → 1）：站立稳定期为 0，之后在 rampCycles 个周期内平滑增大。 */
export function gaitAmplitude(p: HexapodParams, t: number): number {
  const tg = t - GAIT_TIMING.settleTime;
  if (tg <= 0) return 0;
  const x = Math.min(1, (tg * p.stepFrequency) / GAIT_TIMING.rampCycles);
  return x * x * (3 - 2 * x);
}

/** 第 legGroup 组在时间 t 的步态相位 ∈ [0, 1)；[0, duty) 为支撑相。 */
export function gaitPhase(p: HexapodParams, t: number, legGroup: 0 | 1): number {
  const tg = Math.max(0, t - GAIT_TIMING.settleTime);
  const ph = tg * p.stepFrequency + (legGroup === 0 ? 0 : 0.5);
  return ph - Math.floor(ph);
}

/** 足端相对站立中性位置的偏移 [dx, dz]（躯干坐标系），单位 m。 */
export function footOffset(p: HexapodParams, phase: number, amplitude: number): [number, number] {
  const duty = GAIT_TIMING.dutyFactor;
  const S = p.strideLength * amplitude;
  if (phase < duty) {
    const s = phase / duty;
    return [S * (0.5 - s), 0];
  }
  const s = (phase - duty) / (1 - duty);
  // −S/2 → +S/2，余弦插值使两端速度为零。
  return [-0.5 * S * Math.cos(Math.PI * s), p.liftHeight * amplitude * Math.sin(Math.PI * s)];
}

export class TripodGait {
  private readonly legs: LegLayout[];
  private readonly seg: LegSegments;
  private readonly neutral: [number, number, number][];
  private readonly out = new Float64Array(18);

  constructor(private readonly p: HexapodParams) {
    this.legs = legLayouts(p);
    this.seg = legSegments(p);
    this.neutral = this.legs.map((l) => neutralFoot(p, l));
  }

  /** 时间 t 的 18 个关节目标角（顺序同执行器：每条腿 coxa、femur、tibia），单位 rad。 */
  targets(t: number): Float64Array {
    const a = gaitAmplitude(this.p, t);
    this.legs.forEach((leg, i) => {
      const [dx, dz] = footOffset(this.p, gaitPhase(this.p, t, leg.tripodGroup), a);
      const n = this.neutral[i];
      const q = legIK(this.seg, leg.yaw, [n[0] + dx, n[1], n[2] + dz]);
      this.out[3 * i] = q[0];
      this.out[3 * i + 1] = q[1];
      this.out[3 * i + 2] = q[2];
    });
    return this.out;
  }
}
