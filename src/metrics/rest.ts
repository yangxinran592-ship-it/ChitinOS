import { REST } from '../config/physics';
import type { FreeBodyState } from '../physics/simulation';

const norm = (a: readonly number[]) => Math.hypot(a[0], a[1], a[2]);

export function isInstantaneouslyAtRest(s: FreeBodyState, th = REST): boolean {
  return norm(s.linearVelocity) < th.linearSpeed && norm(s.angularVelocity) < th.angularSpeed;
}

/**
 * 静止判定：速度需在阈值内连续保持 holdTime 秒。
 * 纯状态机，不依赖仿真对象，便于单测。
 */
export class RestDetector {
  private calmSince: number | null = null;

  constructor(private readonly th = REST) {}

  /** 输入当前时间 t（s）与状态；返回是否已判定为静止。 */
  update(t: number, s: FreeBodyState): boolean {
    if (isInstantaneouslyAtRest(s, this.th)) {
      if (this.calmSince === null) this.calmSince = t;
    } else {
      this.calmSince = null;
    }
    return this.calmSince !== null && t - this.calmSince >= this.th.holdTime;
  }

  /** 静止开始的时间（s），未静止时为 null。 */
  get restStart(): number | null {
    return this.calmSince;
  }

  reset(): void {
    this.calmSince = null;
  }
}
