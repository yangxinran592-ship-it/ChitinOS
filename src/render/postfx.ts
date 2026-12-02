import { N8AOPostPass } from 'n8ao';
import {
  EffectComposer,
  EffectPass,
  RenderPass,
  SelectiveBloomEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import * as THREE from 'three';

/**
 * 后期处理（方向 A）：SSAO（N8AO）→ 选择性泛光 + 轻微暗角 + ACES 色调映射。
 * 全程使用半浮点缓冲，发光件的 HDR 亮度在色调映射前保留，由泛光产生光晕。
 * 泛光只作用于 selection 中的对象（发光件），地面高光和网格线不会被带出光晕。
 */
export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: SelectiveBloomEffect;
  private readonly ao: N8AOPostPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    // 色调映射由 ToneMappingEffect 负责，渲染器本身不做。
    renderer.toneMapping = THREE.NoToneMapping;
    const composer = (this.composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 4,
    }));
    composer.addPass(new RenderPass(scene, camera));

    const ao = (this.ao = new N8AOPostPass(scene, camera, 1, 1));
    // 场景尺度约 1 m：AO 半径取 0.08 m，衰减距离 0.4 m。
    ao.configuration.aoRadius = 0.08;
    ao.configuration.distanceFalloff = 0.4;
    ao.configuration.intensity = 2.5;
    ao.configuration.halfRes = true;
    ao.configuration.gammaCorrection = false;
    ao.setQualityMode('Medium');
    composer.addPass(ao);

    this.bloom = new SelectiveBloomEffect(scene, camera, {
      intensity: 1.6,
      luminanceThreshold: 0.0,
      luminanceSmoothing: 0.1,
      mipmapBlur: true,
      radius: 0.6,
    });
    this.bloom.ignoreBackground = true;

    composer.addPass(
      new EffectPass(
        camera,
        this.bloom,
        new VignetteEffect({ offset: 0.32, darkness: 0.55 }),
        new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
      ),
    );
  }

  setGlowObjects(objects: THREE.Object3D[]): void {
    this.bloom.selection.set(objects);
  }

  setAO(on: boolean): void {
    this.ao.enabled = on;
  }

  setSize(w: number, h: number): void {
    this.composer.setSize(w, h, false);
  }

  render(dt: number): void {
    this.composer.render(dt);
  }
}
