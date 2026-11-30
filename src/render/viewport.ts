import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GeomInfo, Simulation } from '../physics/simulation';
import { PLANE_VISUAL_HALF_EXTENT, geometryForGeom, isPlane } from './geomMeshes';
import { chitinShellMaterial, labFloorMaterial } from './materials';

/**
 * Three.js 视口：只负责显示。每帧从 MuJoCo 的 geom 位姿同步网格，
 * 从不反向写入物理状态。
 *
 * 坐标系：与 MuJoCo 一致使用 Z 轴朝上，避免逐帧坐标转换。
 */
export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private meshes: { geomId: number; mesh: THREE.Mesh }[] = [];
  private followId: number | null = null;
  private readonly tmpTarget = new THREE.Vector3();

  constructor(private readonly host: HTMLElement) {
    THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(r.domElement);

    // 基于图像的环境光照（HDR，PMREM 预滤波）：决定 PBR 材质的反射与漫反射环境项。
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    // 雾与背景同色：远处地面自然消隐，没有硬边地平线。
    const bg = new THREE.Color('#1b2129');
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(bg, 6, 30);

    // 主光源：从相机左后上方照射，使阴影落向观察者可见的一侧。
    // 阴影相机只覆盖测试区域以保证分辨率。
    const sun = new THREE.DirectionalLight('#fff4e5', 2.2);
    sun.position.set(-3, 2.5, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = s.bottom = -4;
    s.right = s.top = 4;
    s.near = 0.5;
    s.far = 20;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);

    this.scene.add(new THREE.HemisphereLight('#c9d8ff', '#3a3430', 0.25));

    const cam = (this.camera = new THREE.PerspectiveCamera(40, 1, 0.02, 200));
    cam.position.set(1.5, -1.9, 0.95);
    this.controls = new OrbitControls(cam, r.domElement);
    this.controls.target.set(0, 0, 0.4);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.4;
    this.controls.maxDistance = 15;
    // 不允许相机钻到地面以下。
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.update();

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  /** 由仿真模型的 geom 列表构建网格。 */
  build(sim: Simulation): void {
    for (const { mesh } of this.meshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.meshes = [];
    const floor = labFloorMaterial(PLANE_VISUAL_HALF_EXTENT, this.renderer.capabilities.getMaxAnisotropy());
    const shell = chitinShellMaterial();

    for (const g of sim.geoms()) {
      const geometry = geometryForGeom(g);
      if (!geometry) {
        console.warn(`渲染层暂不支持 geom 类型 ${g.type}（${g.name || g.id}）`);
        continue;
      }
      const mesh = new THREE.Mesh(geometry, isPlane(g) ? floor : shell);
      mesh.name = g.name;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.castShadow = !isPlane(g);
      this.scene.add(mesh);
      this.meshes.push({ geomId: g.id, mesh });
    }
    this.sync(sim);
  }

  /** 相机跟随指定 geom（null 取消跟随）。 */
  follow(geom: GeomInfo | null): void {
    this.followId = geom?.id ?? null;
  }

  /** 从 MuJoCo 数据同步所有网格的世界位姿。 */
  sync(sim: Simulation): void {
    const p = sim.geomXpos;
    const R = sim.geomXmat;
    for (const { geomId: i, mesh } of this.meshes) {
      const o = 3 * i;
      const m = 9 * i;
      // geom_xmat 为行主序 3×3，Matrix4.set 也按行填写。
      mesh.matrix.set(
        R[m], R[m + 1], R[m + 2], p[o],
        R[m + 3], R[m + 4], R[m + 5], p[o + 1],
        R[m + 6], R[m + 7], R[m + 8], p[o + 2],
        0, 0, 0, 1,
      );
      mesh.matrixWorldNeedsUpdate = true;
    }
    if (this.followId !== null) {
      const o = 3 * this.followId;
      this.tmpTarget.set(p[o], p[o + 1], Math.max(p[o + 2], 0.2));
      const delta = this.tmpTarget.sub(this.controls.target).multiplyScalar(0.1);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
    }
  }

  render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
  }
}
