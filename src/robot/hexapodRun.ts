import { GAIT_TIMING, type HexapodParams } from '../config/robot';
import { LocomotionTracker, type LocomotionSnapshot } from '../metrics/locomotion';
import type { MujocoModule } from '../physics/mujoco';
import { Simulation } from '../physics/simulation';
import { flatGroundScene, type HexapodScene } from '../scenes/flatGround';
import { TripodGait } from './gait';
import { ROOT_BODY, STAND_KEY } from './hexapod';

/**
 * 一次六足行走运行：MuJoCo 仿真 + 三足步态控制 + 行走指标。
 * 无界面，可直接在 Node 测试中使用；界面层只读取它的状态。
 */
export class HexapodRun {
  readonly sim: Simulation;
  readonly scene: HexapodScene;
  readonly rootBody: number;
  private readonly gait: TripodGait;
  private tracker!: LocomotionTracker;
  private readonly control = (s: Simulation) => {
    s.ctrl.set(this.gait.targets(s.time));
  };

  constructor(mj: MujocoModule, readonly params: HexapodParams) {
    this.scene = flatGroundScene(params);
    this.sim = new Simulation(mj, this.scene.mjcf, STAND_KEY);
    this.rootBody = this.sim.id('body', ROOT_BODY);
    this.gait = new TripodGait(params);
    this.resetTracker();
  }

  /** 前进 n 个物理步；每步先写入步态控制量，步后更新指标。 */
  step(n = 1): void {
    for (let i = 0; i < n; i++) {
      this.sim.step(1, this.control);
      this.tracker.update(this.sim.time, this.sim.subtreeCom(this.rootBody), this.sim.bodyXmat(this.rootBody));
    }
  }

  /** 运行到仿真时间 t（s）。 */
  runUntil(t: number): void {
    const n = Math.round((t - this.sim.time) / this.sim.timestep);
    if (n > 0) this.step(n);
  }

  reset(): void {
    this.sim.reset();
    this.resetTracker();
  }

  get metrics(): LocomotionSnapshot {
    return this.tracker.snapshot;
  }

  dispose(): void {
    this.sim.dispose();
  }

  private resetTracker(): void {
    this.tracker = new LocomotionTracker(1 / this.params.stepFrequency, GAIT_TIMING.settleTime);
  }
}
