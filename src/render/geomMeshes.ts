import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { GeomInfo } from '../physics/simulation';

/** MuJoCo mjtGeom 枚举值（与 @mujoco/mujoco 的 mjtGeom 一致）。 */
export const GEOM = { PLANE: 0, SPHERE: 2, CAPSULE: 3, ELLIPSOID: 4, CYLINDER: 5, BOX: 6 } as const;

/** 平面的可视化半尺寸，单位 m（MuJoCo plane 碰撞上无限大，size 只影响显示）。 */
export const PLANE_VISUAL_HALF_EXTENT = 60;

/**
 * 按 MuJoCo geom 的类型与尺寸生成几何体，局部坐标系与 MuJoCo 一致（圆柱 / 胶囊沿局部 z）。
 *
 * bevel = true 时（外观 geom）：box 用圆角盒、圆柱加倒角，外轮廓尺寸不变，
 * 只把棱边磨圆几毫米。bevel = false（碰撞线框）时严格使用 MuJoCo 原始形状。
 * 不支持的类型返回 null。
 */
export function geometryForGeom(g: GeomInfo, bevel: boolean): THREE.BufferGeometry | null {
  const [a, b, c] = g.size;
  switch (g.type) {
    case GEOM.PLANE:
      return new THREE.PlaneGeometry(2 * PLANE_VISUAL_HALF_EXTENT, 2 * PLANE_VISUAL_HALF_EXTENT);
    case GEOM.BOX: {
      if (!bevel) return new THREE.BoxGeometry(2 * a, 2 * b, 2 * c);
      const r = Math.min(0.006, 0.45 * Math.min(a, b, c));
      return new RoundedBoxGeometry(2 * a, 2 * b, 2 * c, 3, r);
    }
    case GEOM.SPHERE:
      return new THREE.SphereGeometry(a, bevel ? 32 : 12, bevel ? 16 : 8);
    case GEOM.ELLIPSOID:
      return new THREE.SphereGeometry(1, 32, 16).scale(a, b, c);
    case GEOM.CAPSULE:
      // MuJoCo：半径 a、圆柱段半长 b。
      return new THREE.CapsuleGeometry(a, 2 * b, bevel ? 8 : 4, bevel ? 24 : 10).rotateX(Math.PI / 2);
    case GEOM.CYLINDER:
      return bevel ? chamferedCylinder(a, b) : new THREE.CylinderGeometry(a, a, 2 * b, 12).rotateX(Math.PI / 2);
    default:
      return null;
  }
}

/** 两端带 45° 倒角的圆柱（车削体），半径 r、半长 h，沿局部 z。 */
function chamferedCylinder(r: number, h: number): THREE.BufferGeometry {
  const ch = Math.min(0.003, 0.18 * r, 0.35 * h);
  const pts = [
    new THREE.Vector2(0, -h),
    new THREE.Vector2(r - ch, -h),
    new THREE.Vector2(r, -h + ch),
    new THREE.Vector2(r, h - ch),
    new THREE.Vector2(r - ch, h),
    new THREE.Vector2(0, h),
  ];
  const geo = new THREE.LatheGeometry(pts, 40);
  geo.rotateX(Math.PI / 2);
  return geo;
}
