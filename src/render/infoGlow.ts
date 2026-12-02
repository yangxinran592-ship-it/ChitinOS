import * as THREE from 'three';
import type { Simulation } from '../physics/simulation';
import type { GlowMaterial } from './materials';
import { PALETTE, color } from './palette';

/**
 * 发光承载信息（AGENTS.md 2.1 节 A）：发光件亮度 / 颜色直接来自 MuJoCo 读数。
 *
 * 命名约定（与 MJCF 生成器一致，但这里不依赖 robot/ 代码）：
 * - glow_foot_<X>：若存在触觉传感器 touch_<X>，亮度 ∝ 足端法向力 / (整机重量 / 3)。
 *   三足步态单组支撑时每足约承担 1/3 体重，因此满亮度 ≈ 正常支撑。
 * - glow_<J>：若存在同名执行器 <J>，亮度 ∝ |力矩| / 力矩上限；超过 75% 起渐变为琥珀色警示。
 * - 其余 glow_*：恒定亮度装饰光（躯干边线、传感器、尾灯）。
 */

const AMBER = color(PALETTE.amber);
const WARN_START = 0.75;

interface Binding {
  material: GlowMaterial;
  update(sim: Simulation): void;
}

export class InfoGlow {
  private bindings: Binding[] = [];

  /** 为一个发光 geom 建立绑定。 */
  bind(sim: Simulation, geomName: string, material: GlowMaterial): void {
    const key = geomName.slice('glow_'.length);
    const tryId = (kind: 'sensor' | 'actuator', n: string) => {
      try {
        return sim.id(kind, n);
      } catch {
        return -1;
      }
    };

    if (key.startsWith('foot_')) {
      const sensor = tryId('sensor', `touch_${key.slice('foot_'.length)}`);
      if (sensor >= 0) {
        const g = Math.hypot(...Array.from(sim.model.opt.gravity as Float64Array));
        const ref = (sim.subtreeMass(0) * g) / 3;
        this.bindings.push({
          material,
          update: (s) => {
            const load = Math.min(1.5, s.sensorScalar(sensor) / ref);
            material.set(0.35 + 4.5 * load);
          },
        });
        return;
      }
    }

    const act = tryId('actuator', key);
    if (act >= 0) {
      const limit = Math.max(Math.abs(sim.actuatorForceRange[2 * act]), Math.abs(sim.actuatorForceRange[2 * act + 1])) || 1;
      this.bindings.push({
        material,
        update: (s) => {
          const load = Math.min(1, Math.abs(s.actuatorForce[act]) / limit);
          const warn = THREE.MathUtils.smoothstep(load, WARN_START, 1.0);
          material.set(1.0 + 4.0 * load, AMBER, warn);
        },
      });
      return;
    }
    material.set(key.startsWith('tail') ? 2.2 : 3.0);
  }

  update(sim: Simulation): void {
    for (const b of this.bindings) b.update(sim);
  }

  clear(): void {
    this.bindings = [];
  }
}
