import * as THREE from 'three';
import type { GeomInfo } from '../physics/simulation';

/** MuJoCo mjtGeom 枚举值（与 @mujoco/mujoco 的 mjtGeom 一致）。 */
const GEOM = { PLANE: 0, SPHERE: 2, CAPSULE: 3, ELLIPSOID: 4, CYLINDER: 5, BOX: 6 } as const;

/** 平面的可视化半尺寸，单位 m（仅渲染用，见 geometryForGeom）。 */
export const PLANE_VISUAL_HALF_EXTENT = 60;

/**
 * 按 MuJoCo geom 的类型与尺寸生成 Three.js 几何体，局部坐标系与 MuJoCo 一致。
 * 渲染形状必须与碰撞形状一致，避免“看起来接触但物理上没有”。
 * 不支持的类型返回 null（由调用方决定是否跳过）。
 */
export function geometryForGeom(g: GeomInfo): THREE.BufferGeometry | null {
  const [a, b, c] = g.size;
  switch (g.type) {
    case GEOM.PLANE:
      // MuJoCo 的 plane 在碰撞上是无限大的，size 只影响可视化，因此这里按固定的大范围绘制，
      // 由雾效淡出边缘。位于局部 XY 平面，法向 +Z，与 PlaneGeometry 一致。
      return new THREE.PlaneGeometry(2 * PLANE_VISUAL_HALF_EXTENT, 2 * PLANE_VISUAL_HALF_EXTENT);
    case GEOM.BOX:
      return new THREE.BoxGeometry(2 * a, 2 * b, 2 * c);
    case GEOM.SPHERE:
      return new THREE.SphereGeometry(a, 48, 24);
    case GEOM.ELLIPSOID:
      return new THREE.SphereGeometry(1, 48, 24).scale(a, b, c);
    case GEOM.CAPSULE:
      // MuJoCo：半径 a、圆柱段半长 b，沿局部 Z；Three 沿 Y，需要旋转。
      return new THREE.CapsuleGeometry(a, 2 * b, 12, 32).rotateX(Math.PI / 2);
    case GEOM.CYLINDER:
      return new THREE.CylinderGeometry(a, a, 2 * b, 48).rotateX(Math.PI / 2);
    default:
      return null;
  }
}

export const isPlane = (g: GeomInfo) => g.type === GEOM.PLANE;
