import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Simulation } from '../physics/simulation';
import { NeonEnvironment } from './environment';
import { GEOM, PLANE_VISUAL_HALF_EXTENT, geometryForGeom } from './geomMeshes';
import { WetGround } from './ground';
import { InfoGlow } from './infoGlow';
import { GlowMaterial, MaterialLibrary } from './materials';
import { PALETTE, color } from './palette';
import { PostFX } from './postfx';

export type Quality = 'high' | 'low';

/** MJCF group 约定：3 = 碰撞体（默认隐藏，只在线框视图中显示）。 */
const COLLISION_GROUP = 3;

interface SyncedMesh {
  geomId: number;
  mesh: THREE.Mesh;
}

/**
 * Three.js 视口：只负责显示。每帧从 MuJoCo 的 geom 位姿同步网格，从不反向写入物理状态。
 * 坐标系与 MuJoCo 一致：Z 轴朝上。
 */
export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private readonly env: NeonEnvironment;
  private readonly ground: WetGround;
  private readonly postfx: PostFX;
  private readonly materials: MaterialLibrary;
  private readonly glow = new InfoGlow();
  private readonly robotRoot = new THREE.Group();
  private readonly collisionRoot = new THREE.Group();
  private meshes: SyncedMesh[] = [];
  private groundGeomId = -1;
  private followId: number | null = null;
  private readonly tmp = new THREE.Vector3();
  private readonly timer = new THREE.Timer();

  constructor(private readonly host: HTMLElement) {
    THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

    const r = (this.renderer = new THREE.WebGLRenderer({
      antialias: false, // 抗锯齿由后期合成器的 MSAA 负责
      powerPreference: 'high-performance',
      stencil: false,
    }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(r.domElement);

    this.materials = new MaterialLibrary(r.capabilities.getMaxAnisotropy());
    this.env = new NeonEnvironment(this.scene, r);
    this.ground = new WetGround(PLANE_VISUAL_HALF_EXTENT);
    this.scene.add(this.ground.mesh, this.robotRoot, this.collisionRoot);
    this.collisionRoot.visible = false;

    const cam = (this.camera = new THREE.PerspectiveCamera(38, 1, 0.02, 200));
    cam.position.set(0.9, -1.15, 0.55);
    this.controls = new OrbitControls(cam, r.domElement);
    this.controls.target.set(0, 0, 0.1);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 12;
    this.controls.maxPolarAngle = Math.PI * 0.49; // 相机不进入地面以下
    this.controls.update();

    this.postfx = new PostFX(r, this.scene, cam);

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  /** 由仿真模型的 geom 列表构建网格：外观 geom 实体显示，碰撞 geom 只建线框。 */
  build(sim: Simulation): void {
    for (const { mesh } of this.meshes) {
      if (mesh === this.ground.mesh) continue; // 地面常驻场景，只更新位姿来源
      mesh.removeFromParent();
      mesh.geometry.dispose();
      if (mesh.material instanceof GlowMaterial) mesh.material.dispose();
    }
    this.meshes = [];
    this.glow.clear();
    this.groundGeomId = -1;

    const glowMeshes: THREE.Object3D[] = [];
    const wire = new THREE.MeshBasicMaterial({
      color: color(PALETTE.twinGold),
      wireframe: true,
      transparent: true,
      opacity: 0.75,
      fog: false,
      toneMapped: false,
    });

    for (const g of sim.geoms()) {
      if (g.type === GEOM.PLANE) {
        // 地面由 WetGround 绘制；只记录位姿来源。
        this.groundGeomId = g.id;
        this.meshes.push({ geomId: g.id, mesh: this.ground.mesh });
        continue;
      }
      const isCollision = g.group === COLLISION_GROUP;
      const geometry = geometryForGeom(g, !isCollision);
      if (!geometry) {
        console.warn(`渲染层暂不支持 geom 类型 ${g.type}（${g.name || g.id}）`);
        continue;
      }
      let mesh: THREE.Mesh;
      if (isCollision) {
        mesh = new THREE.Mesh(geometry, wire);
        this.collisionRoot.add(mesh);
      } else if (this.materials.isGlow(g.material)) {
        const m = this.materials.glow(g.material);
        mesh = new THREE.Mesh(geometry, m);
        this.glow.bind(sim, g.name, m);
        glowMeshes.push(mesh);
        this.robotRoot.add(mesh);
      } else {
        mesh = new THREE.Mesh(geometry, this.materials.get(g.material));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.robotRoot.add(mesh);
      }
      mesh.name = g.name;
      mesh.matrixAutoUpdate = false;
      this.meshes.push({ geomId: g.id, mesh });
    }
    this.ground.mesh.visible = this.groundGeomId >= 0;
    this.postfx.setGlowObjects(glowMeshes);
    this.sync(sim);
  }

  /** 相机跟随指定 geom（null 取消跟随）。 */
  follow(geomId: number | null): void {
    this.followId = geomId;
  }

  setCollisionView(on: boolean): void {
    this.collisionRoot.visible = on;
  }

  setQuality(q: Quality): void {
    this.ground.setReflection(q === 'high');
    this.postfx.setAO(q === 'high');
    this.env.setShadowQuality(q === 'high' ? 2048 : 1024);
  }

  /** 从 MuJoCo 数据同步所有网格的世界位姿与发光信息。 */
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
    this.glow.update(sim);

    if (this.followId !== null) {
      const o = 3 * this.followId;
      this.tmp.set(p[o], p[o + 1], p[o + 2] * 0.6);
      // 指数平滑，时间常数约 0.25 s，与帧率无关。
      const k = 1 - Math.exp(-this.timer.getDelta() / 0.25);
      const delta = this.tmp.sub(this.controls.target).multiplyScalar(k);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
    }
    this.env.followTarget(this.controls.target);
  }

  render(): void {
    this.controls.update();
    this.scene.updateMatrixWorld();
    if (this.groundGeomId >= 0) {
      this.ground.renderReflection(this.renderer, this.scene, this.camera, [this.collisionRoot]);
    }
    this.timer.update();
    this.postfx.render(this.timer.getDelta());
  }

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    this.renderer.setSize(w, h, false);
    this.postfx.setSize(w, h);
    const pr = this.renderer.getPixelRatio();
    this.ground.resizeReflection(w * pr, h * pr);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
  }
}
