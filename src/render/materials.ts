import * as THREE from 'three';
import { PALETTE, color } from './palette';

/**
 * 机器人 PBR 材质库（方向 A），按 MJCF 材质名索引。
 * 金属件按 2.1 节取 metalness 0.85、roughness 0.35；碳纤维是电介质，
 * 用低 metalness + 清漆层表现树脂表面，比强行设高 metalness 更符合真实材质。
 */
export class MaterialLibrary {
  private readonly cache = new Map<string, THREE.Material>();
  private carbonMap: THREE.Texture | null = null;

  constructor(private readonly maxAnisotropy: number) {}

  /** 返回 MJCF 材质名对应的共享材质；未知名称回退到深色金属。 */
  get(name: string): THREE.Material {
    let m = this.cache.get(name);
    if (!m) {
      m = this.create(name);
      this.cache.set(name, m);
    }
    return m;
  }

  /** 发光材质（每个发光 geom 一份，便于逐个调节亮度与颜色）。 */
  glow(name: string): GlowMaterial {
    return new GlowMaterial(name === 'glow_magenta' ? PALETTE.magenta : PALETTE.cyan);
  }

  isGlow(name: string): boolean {
    return name.startsWith('glow_');
  }

  private create(name: string): THREE.Material {
    switch (name) {
      case 'chitin_carbon':
        return new THREE.MeshPhysicalMaterial({
          color: '#ffffff',
          map: this.carbon(),
          metalness: 0.3,
          roughness: 0.42,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
        });
      case 'chitin_steel':
        return new THREE.MeshStandardMaterial({ color: '#9aa1aa', metalness: 0.9, roughness: 0.22 });
      case 'rubber':
        return new THREE.MeshStandardMaterial({ color: '#0c0d10', metalness: 0.0, roughness: 0.85 });
      case 'chitin_gunmetal':
      default:
        return new THREE.MeshPhysicalMaterial({
          color: color(PALETTE.robotBase),
          metalness: 0.85,
          roughness: 0.35,
          clearcoat: 0.25,
          clearcoatRoughness: 0.3,
        });
    }
  }

  /** 2×2 斜纹碳纤维贴图：每格丝束方向交替，丝束中间亮、边缘暗。 */
  private carbon(): THREE.Texture {
    if (this.carbonMap) return this.carbonMap;
    const size = 256;
    const cell = 16;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < size / cell; i++) {
      for (let j = 0; j < size / cell; j++) {
        const horizontal = Math.floor((i + j) / 2) % 2 === 0;
        const x = i * cell;
        const y = j * cell;
        const g = horizontal
          ? ctx.createLinearGradient(x, y, x, y + cell)
          : ctx.createLinearGradient(x, y, x + cell, y);
        g.addColorStop(0, '#121418');
        g.addColorStop(0.5, '#2c3038');
        g.addColorStop(1, '#121418');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = this.maxAnisotropy;
    this.carbonMap = tex;
    return tex;
  }
}

/** 自发光材质：intensity > 1 进入 HDR 范围，由选择性泛光产生光晕。 */
export class GlowMaterial extends THREE.MeshStandardMaterial {
  readonly baseColor: THREE.Color;

  constructor(hex: string) {
    super({ color: '#000000', emissive: color(hex), emissiveIntensity: 2.5, roughness: 0.4, metalness: 0 });
    this.baseColor = color(hex);
  }

  /** 设置亮度与颜色（t ∈ [0, 1] 从基础色过渡到 target 色）。 */
  set(intensity: number, target?: THREE.Color, t = 0): void {
    this.emissiveIntensity = intensity;
    if (target) this.emissive.copy(this.baseColor).lerp(target, t);
    else this.emissive.copy(this.baseColor);
  }
}
