import * as THREE from 'three';
import { PALETTE, color } from './palette';

/**
 * 暗色霓虹环境（方向 A）：渐变天空穹顶、指数雾、程序生成的 HDR 环境贴图、三盏灯。
 * 坐标系 Z 轴朝上。
 */
export class NeonEnvironment {
  readonly sun: THREE.DirectionalLight;
  /** 主光相对跟随目标的偏移，单位 m。 */
  private readonly sunOffset = new THREE.Vector3(-2.5, 2.0, 5.0);

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    // 天空穹顶：按视线仰角在地平线色与天顶色之间插值；地平线色 = 雾色，地面因此无缝融入背景。
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(150, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: color(PALETTE.skyTop) }, horizon: { value: color(PALETTE.skyHorizon) } },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 top;
          uniform vec3 horizon;
          varying vec3 vDir;
          void main() {
            gl_FragColor = vec4(mix(horizon, top, smoothstep(0.0, 0.55, vDir.z)), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    sky.name = 'sky';
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    sky.onBeforeRender = (_r, _s, camera) => sky.position.copy(camera.position);
    scene.add(sky);
    scene.background = null;

    // 指数雾：密度 0.08 m⁻¹，1.5 m 处几乎无雾，20 m 处只剩约 8% 原色。
    scene.fog = new THREE.FogExp2(color(PALETTE.skyHorizon), 0.08);

    scene.environment = buildNeonEnvMap(renderer);
    // 地面材质自带低 envMapIntensity，这里的强度主要作用于机器人金属。
    scene.environmentIntensity = 1.8;

    // 主光：冷白，投射阴影。位置随跟随目标移动，阴影相机因此始终覆盖机器人。
    const sun = (this.sun = new THREE.DirectionalLight('#dfe8ff', 1.5));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = s.bottom = -1.5;
    s.right = s.top = 1.5;
    s.near = 0.5;
    s.far = 15;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.01;
    sun.shadow.radius = 3;
    scene.add(sun, sun.target);

    // 彩色轮廓不用方向光：低仰角方向光会在湿润地面上产生大片镜面眩光，
    // 而 WebGL 渲染器无法让灯光只照亮机器人。青绿 / 洋红轮廓改由环境贴图里的侧灯条提供，
    // 只出现在金属的镜面反射中。
    scene.add(new THREE.HemisphereLight(color(PALETTE.skyHorizon), '#000000', 0.15));
    this.followTarget(new THREE.Vector3());
  }

  /** 让主光与阴影相机跟随目标点。 */
  followTarget(target: THREE.Vector3): void {
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).add(this.sunOffset);
    this.sun.target.updateMatrixWorld();
  }

  setShadowQuality(size: number): void {
    if (this.sun.shadow.mapSize.x === size) return;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }
}

/**
 * 程序生成的暗色 HDR 环境：近黑房间 + 顶部白色灯条 + 青绿 / 洋红侧灯条，
 * 经 PMREM 预滤波。深色金属因此能看到彩色高光条，而整体不会被打亮。
 */
function buildNeonEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const env = new THREE.Scene();
  env.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(20, 20, 10),
      new THREE.MeshBasicMaterial({ color: color(PALETTE.skyTop), side: THREE.BackSide }),
    ),
  );
  const strip = (hex: string, intensity: number, size: [number, number, number], pos: [number, number, number]) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshBasicMaterial({ color: color(hex).multiplyScalar(intensity) }),
    );
    m.position.set(...pos);
    env.add(m);
  };
  strip('#ffffff', 3.0, [8, 0.8, 0.1], [0, -1.5, 4.9]);
  strip('#ffffff', 3.0, [8, 0.8, 0.1], [0, 1.5, 4.9]);
  strip(PALETTE.cyan, 2.5, [0.1, 8, 0.5], [-9.9, 0, 2.0]);
  strip(PALETTE.magenta, 1.8, [0.1, 8, 0.5], [9.9, 0, 2.0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  env.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return tex;
}
