import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { PALETTE, color } from './palette';

/**
 * 深色湿润地面（方向 A）。
 *
 * 基于 MeshStandardMaterial（保留阴影、环境光照、雾），通过 onBeforeCompile 注入：
 * - 程序噪声“水渍”：水渍处 roughness 更低、反射更强；
 * - 平面反射：用 three 的 Reflector 作为离屏渲染器，按视角菲涅尔与粗糙度混合；
 * - 细而淡的青绿发光网格（1 m 主线、0.25 m 细线），随距离淡出。
 *
 * 平面反射只对水平地面准确；倾斜地形应关闭反射（setReflection(false)），仅保留环境反射。
 */
export class WetGround {
  readonly mesh: THREE.Mesh;
  private readonly reflector: Reflector;
  private readonly uniforms = {
    uReflection: { value: null as THREE.Texture | null },
    uTexMatrix: { value: new THREE.Matrix4() },
    uReflStrength: { value: 1.0 },
    uGridColor: { value: color(PALETTE.cyan) },
  };
  private reflectionOn = true;

  constructor(halfExtent: number, reflectionScale = 0.5) {
    const geometry = new THREE.PlaneGeometry(2 * halfExtent, 2 * halfExtent);
    // envMapIntensity 低：地面的环境光只保留一点，主要靠平面反射和网格提供细节。
    const material = new THREE.MeshStandardMaterial({ color: '#0a0f14', roughness: 0.6, metalness: 0.0, envMapIntensity: 0.25 });
    material.onBeforeCompile = (shader) => this.inject(shader);
    material.customProgramCacheKey = () => 'chitin-wet-ground';
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'ground';
    this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false;

    const w = Math.max(1, Math.floor(window.innerWidth * reflectionScale * Math.min(window.devicePixelRatio, 2)));
    const h = Math.max(1, Math.floor(window.innerHeight * reflectionScale * Math.min(window.devicePixelRatio, 2)));
    this.reflector = new Reflector(geometry, { textureWidth: w, textureHeight: h, clipBias: 0.002, multisample: 0 });
    this.reflector.matrixAutoUpdate = false;
    this.uniforms.uReflection.value = this.reflector.getRenderTarget().texture;
    this.uniforms.uTexMatrix.value = (this.reflector.material as THREE.ShaderMaterial).uniforms.textureMatrix.value;
  }

  setReflection(on: boolean): void {
    this.reflectionOn = on;
    this.uniforms.uReflStrength.value = on ? 1.0 : 0.0;
  }

  resizeReflection(width: number, height: number, scale = 0.5): void {
    this.reflector.getRenderTarget().setSize(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
  }

  /**
   * 渲染镜像视图。必须在主渲染之前调用；hidden 中的对象（地面自身、调试线框）在镜像中隐藏。
   */
  renderReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, hidden: THREE.Object3D[]): void {
    if (!this.reflectionOn) return;
    this.reflector.matrixWorld.copy(this.mesh.matrixWorld);
    const vis = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    this.mesh.visible = false;
    this.reflector.onBeforeRender(renderer, scene, camera, null as never, null as never, null as never);
    this.mesh.visible = true;
    hidden.forEach((o, i) => (o.visible = vis[i]));
  }

  private inject(shader: THREE.WebGLProgramParametersWithUniforms): void {
    Object.assign(shader.uniforms, this.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform mat4 uTexMatrix;
        varying vec3 vGroundWorld;
        varying vec4 vReflUv;`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        vGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vReflUv = uTexMatrix * vec4(transformed, 1.0);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uReflection;
        uniform float uReflStrength;
        uniform vec3 uGridColor;
        varying vec3 vGroundWorld;
        varying vec4 vReflUv;

        float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), u.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), u.x), u.y);
        }
        float gFbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int k = 0; k < 4; k++) { v += a * gNoise(p); p = p * 2.03 + 17.0; a *= 0.5; }
          return v;
        }
        // 抗锯齿网格线：spacing 为间距（m），width 为线宽（像素）。
        float gLine(vec2 p, float spacing, float width) {
          vec2 q = p / spacing;
          vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q);
          return 1.0 - min(min(g.x, g.y) / width, 1.0);
        }
        float gWet;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        gWet = smoothstep(0.42, 0.68, gFbm(vGroundWorld.xy * 0.7));
        float roughnessFactor = mix(roughness, 0.06, gWet);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          float camDist = distance(cameraPosition.xy, vGroundWorld.xy);
          float fade = exp(-0.12 * camDist);
          float grid = gLine(vGroundWorld.xy, 1.0, 1.0) * 0.18 + gLine(vGroundWorld.xy, 0.25, 0.7) * 0.04;
          totalEmissiveRadiance += uGridColor * grid * fade;

          if (uReflStrength > 0.0) {
            // 微小的噪声扰动模拟水面不平；粗糙处用 5 点模糊。
            vec2 jitter = (vec2(gNoise(vGroundWorld.xy * 9.0), gNoise(vGroundWorld.yx * 9.0 + 3.0)) - 0.5) * 0.012;
            vec4 uv = vReflUv;
            uv.xy += jitter * uv.w;
            float blur = mix(0.010, 0.0015, gWet) * uv.w;
            vec3 refl = textureProj(uReflection, uv).rgb * 0.4;
            refl += textureProj(uReflection, uv + vec4(blur, 0.0, 0.0, 0.0)).rgb * 0.15;
            refl += textureProj(uReflection, uv - vec4(blur, 0.0, 0.0, 0.0)).rgb * 0.15;
            refl += textureProj(uReflection, uv + vec4(0.0, blur, 0.0, 0.0)).rgb * 0.15;
            refl += textureProj(uReflection, uv - vec4(0.0, blur, 0.0, 0.0)).rgb * 0.15;
            float nv = clamp(normalize(cameraPosition - vGroundWorld).z, 0.0, 1.0);
            float fresnel = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
            totalEmissiveRadiance += refl * uReflStrength * mix(0.12, 0.75, gWet) * mix(0.5, 1.0, fresnel);
          }
        }`,
      );
  }
}
