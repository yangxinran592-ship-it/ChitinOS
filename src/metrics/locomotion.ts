/**
 * 行走指标。全部是纯计算，输入为仿真读数，不依赖 MuJoCo 或渲染。
 *
 * 约定：机器人初始朝向世界 +x，“前进”即沿 +x；侧向为 y。
 * 位置使用整机质心（subtree_com），比躯干原点更能代表整体运动。
 */

/** 机体偏航角（绕世界 z），单位 rad。R 为行主序 3×3。 */
export const yawFromXmat = (R: readonly number[]) => Math.atan2(R[3], R[0]);

/** 机体倾角：机体 z 轴与世界 z 轴夹角，单位 rad。 */
export const tiltFromXmat = (R: readonly number[]) => Math.acos(Math.max(-1, Math.min(1, R[8])));

/** 跌倒阈值：机体 z 轴的世界 z 分量低于此值（约倾斜 60°）视为跌倒。 */
export const FALL_UPRIGHTNESS = 0.5;

export interface LocomotionSnapshot {
  /** 一个步态周期窗口内的平均前进速度，单位 m/s（滤掉步态内的周期起伏）。 */
  speed: number;
  /** 从开始迈步到现在的平均前进速度，单位 m/s。 */
  averageSpeed: number;
  /** 开始迈步后沿 +x 的前进距离，单位 m。 */
  distance: number;
  /** 开始迈步后的侧向漂移，单位 m。 */
  lateralDrift: number;
  /** 当前偏航角，单位 rad。 */
  heading: number;
  /** 当前机体倾角，单位 rad。 */
  tilt: number;
  /** 当前是否处于跌倒状态。 */
  fallen: boolean;
  /** 跌倒次数（从直立到跌倒的转变次数）。 */
  falls: number;
}

export class LocomotionTracker {
  private ts: number[] = [];
  private xs: number[] = [];
  private head = 0;
  private origin: { t: number; x: number; y: number } | null = null;
  private wasFallen = false;
  private falls = 0;
  private last: LocomotionSnapshot = {
    speed: 0, averageSpeed: 0, distance: 0, lateralDrift: 0, heading: 0, tilt: 0, fallen: false, falls: 0,
  };

  /**
   * @param window 速度平滑窗口，单位 s（取一个步态周期）。
   * @param startTime 开始迈步的仿真时间，单位 s；之前的数据不计入距离与平均速度。
   */
  constructor(private readonly window: number, private readonly startTime: number) {}

  /** 每个物理步调用一次。com 为整机质心（世界系），R 为躯干旋转矩阵（行主序）。 */
  update(t: number, com: readonly number[], R: readonly number[]): LocomotionSnapshot {
    this.ts.push(t);
    this.xs.push(com[0]);
    while (this.head < this.ts.length - 1 && t - this.ts[this.head + 1] >= this.window) this.head++;
    // 定期压缩，避免数组无限增长。
    if (this.head > 4096) {
      this.ts = this.ts.slice(this.head);
      this.xs = this.xs.slice(this.head);
      this.head = 0;
    }
    const dt = t - this.ts[this.head];
    const speed = dt > 0 ? (com[0] - this.xs[this.head]) / dt : 0;

    if (this.origin === null && t >= this.startTime) this.origin = { t, x: com[0], y: com[1] };
    const o = this.origin;
    const elapsed = o ? t - o.t : 0;

    const fallen = R[8] < FALL_UPRIGHTNESS;
    if (fallen && !this.wasFallen) this.falls++;
    this.wasFallen = fallen;

    this.last = {
      speed,
      averageSpeed: o && elapsed > 0 ? (com[0] - o.x) / elapsed : 0,
      distance: o ? com[0] - o.x : 0,
      lateralDrift: o ? com[1] - o.y : 0,
      heading: yawFromXmat(R),
      tilt: tiltFromXmat(R),
      fallen,
      falls: this.falls,
    };
    return this.last;
  }

  get snapshot(): LocomotionSnapshot {
    return this.last;
  }
}
