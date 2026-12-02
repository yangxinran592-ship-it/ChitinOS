import { HEXAPOD_BODY, type HexapodParams } from '../config/robot';

/** 腿的命名：L/R = 左 / 右，F/M/R = 前 / 中 / 后。 */
export type LegName = 'LF' | 'LM' | 'LR' | 'RF' | 'RM' | 'RR';
export const LEG_NAMES: readonly LegName[] = ['LF', 'LM', 'LR', 'RF', 'RM', 'RR'];

/** 每条腿的 3 个关节，顺序即执行器顺序。 */
export const JOINT_KINDS = ['coxa', 'femur', 'tibia'] as const;
export type JointKind = (typeof JOINT_KINDS)[number];

export interface LegSegments {
  /** 髋部连杆长度，单位 m。 */
  coxa: number;
  /** 大腿长度，单位 m。 */
  femur: number;
  /** 小腿长度（膝关节到足端球心），单位 m。 */
  tibia: number;
}

export interface LegLayout {
  name: LegName;
  /** 髋关节在躯干坐标系中的位置，单位 m。 */
  hip: [number, number, number];
  /** 腿的中性朝向（绕 z 的偏航角），单位 rad。 */
  yaw: number;
  /** 三足步态分组：0 = {LF, RM, LR}，1 = {RF, LM, RR}。 */
  tripodGroup: 0 | 1;
}

export function legSegments(p: HexapodParams): LegSegments {
  const b = HEXAPOD_BODY;
  return { coxa: b.coxaLength, femur: p.legLength * b.femurRatio, tibia: p.legLength * (1 - b.femurRatio) };
}

export function legLayouts(p: HexapodParams): LegLayout[] {
  const b = HEXAPOD_BODY;
  const deg = Math.PI / 180;
  const halfW = p.hipWidth / 2;
  const rows = [
    { key: 'F', x: b.hipOffsetX, y: halfW * b.hipTaper, yaw: b.legYawDeg.front },
    { key: 'M', x: 0, y: halfW, yaw: b.legYawDeg.middle },
    { key: 'R', x: -b.hipOffsetX, y: halfW * b.hipTaper, yaw: b.legYawDeg.rear },
  ] as const;
  const out: LegLayout[] = [];
  for (const side of [1, -1] as const) {
    for (const r of rows) {
      const name = `${side > 0 ? 'L' : 'R'}${r.key}` as LegName;
      out.push({
        name,
        hip: [r.x, side * r.y, 0],
        yaw: side * r.yaw * deg,
        tripodGroup: name === 'LF' || name === 'RM' || name === 'LR' ? 0 : 1,
      });
    }
  }
  return out;
}

/** 站立时躯干中心离地高度，单位 m。 */
export function standHeight(p: HexapodParams): number {
  return p.legLength * HEXAPOD_BODY.standHeightRatio;
}

/**
 * 站立时足端球心在“髋坐标系”中的位置（髋坐标系 = 躯干坐标系平移到髋关节，不旋转）。
 */
export function neutralFoot(p: HexapodParams, leg: LegLayout): [number, number, number] {
  const reach = HEXAPOD_BODY.coxaLength + HEXAPOD_BODY.footReachRatio * p.legLength;
  const z = -(standHeight(p) - HEXAPOD_BODY.footRadius);
  return [reach * Math.cos(leg.yaw), reach * Math.sin(leg.yaw), z];
}

/** 关节角，单位 rad。femur / tibia 以正值为向下转（绕腿坐标系 +y 轴）。 */
export type LegAngles = [coxa: number, femur: number, tibia: number];

/**
 * 正运动学：关节角 → 足端球心在髋坐标系中的位置。
 * coxa 角相对腿的中性朝向 yaw 测量。
 */
export function legFK(seg: LegSegments, yaw: number, q: LegAngles): [number, number, number] {
  const [q1, q2, q3] = q;
  const r = seg.coxa + seg.femur * Math.cos(q2) + seg.tibia * Math.cos(q2 + q3);
  const z = -(seg.femur * Math.sin(q2) + seg.tibia * Math.sin(q2 + q3));
  const a = yaw + q1;
  return [r * Math.cos(a), r * Math.sin(a), z];
}

/**
 * 解析逆运动学（膝关节朝上的解）。目标超出可达范围时抛出异常，
 * 调用方应保证参数范围内总是可达（见 tests/kinematics.test.ts）。
 */
export function legIK(seg: LegSegments, yaw: number, foot: readonly number[]): LegAngles {
  const [x, y, z] = foot;
  const q1 = wrapAngle(Math.atan2(y, x) - yaw);
  const r = Math.hypot(x, y) - seg.coxa;
  const d2 = r * r + z * z;
  const { femur: f, tibia: t } = seg;
  const c3 = (d2 - f * f - t * t) / (2 * f * t);
  if (c3 < -1 || c3 > 1) throw new Error(`足端目标不可达：距离 ${Math.sqrt(d2).toFixed(4)} m`);
  const q3 = Math.acos(c3);
  const q2 = Math.atan2(-z, r) - Math.atan2(t * Math.sin(q3), f + t * Math.cos(q3));
  return [q1, q2, q3];
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
