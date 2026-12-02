import { HEXAPOD_ACTUATOR, HEXAPOD_BODY, HEXAPOD_FOOT, type HexapodParams } from '../config/robot';
import {
  JOINT_KINDS,
  legIK,
  legLayouts,
  legSegments,
  neutralFoot,
  standHeight,
  type LegAngles,
  type LegName,
} from './kinematics';

/**
 * 参数 → 六足机器人 MJCF 片段。
 *
 * 约定（与 MuJoCo Menagerie 一致）：
 * - class "collision"：group 3，参与接触和质量计算，形状简单（box / capsule / sphere）。
 * - class "visual"：group 2，contype = conaffinity = 0、density = 0，只用于显示，不影响物理。
 * - 名称以 glow_ 开头的外观 geom 是发光部件，渲染层据此绑定接触 / 负载信息。
 *
 * 机器人 geom 之间不互相碰撞（contype 2 / conaffinity 1），只与地面（1 / 1）碰撞。
 * 假设：三足步态下各腿工作空间不重叠，忽略腿间碰撞。
 */

export const ROOT_BODY = 'torso';
export const ROOT_JOINT = 'root';
export const STAND_KEY = 'stand';

export const jointName = (leg: LegName, kind: (typeof JOINT_KINDS)[number]) => `${leg}_${kind}`;
export const footGeomName = (leg: LegName) => `foot_${leg}`;
export const touchSensorName = (leg: LegName) => `touch_${leg}`;

export interface HexapodModel {
  /** 拼接进完整 MJCF 文档的各段 XML。 */
  xml: { default: string; asset: string; body: string; actuator: string; sensor: string };
  /** 站立关键帧（freejoint 7 + 18 关节），单位 m / rad。 */
  standQpos: number[];
  /** 站立时的执行器目标，单位 rad。 */
  standCtrl: number[];
  /** 执行器名称，顺序 = data.ctrl 下标。 */
  actuators: string[];
}

const f = (x: number) => (Math.abs(x) < 1e-12 ? '0' : Number(x.toFixed(6)).toString());
const v = (xs: readonly number[]) => xs.map(f).join(' ');

export function buildHexapod(p: HexapodParams): HexapodModel {
  const B = HEXAPOD_BODY;
  const A = HEXAPOD_ACTUATOR;
  const seg = legSegments(p);
  const legs = legLayouts(p);
  const H = standHeight(p);
  const halfW = p.hipWidth / 2;
  const halfL = B.length / 2;
  const halfH = B.height / 2;
  const rf = B.footRadius;
  const deg = Math.PI / 180;
  const range = (r: readonly [number, number]) => v([r[0] * deg, r[1] * deg]);

  const defaults = `
    <default class="hexapod">
      <joint type="hinge" armature="${A.armature}" damping="${A.damping}"/>
      <position kp="${A.kp}" kv="${A.kv}" forcerange="${-A.torqueLimit} ${A.torqueLimit}"/>
      <default class="collision">
        <geom group="3" contype="2" conaffinity="1" condim="3" friction="${v(HEXAPOD_FOOT.friction)}"/>
      </default>
      <default class="visual">
        <geom group="2" contype="0" conaffinity="0" density="0"/>
      </default>
    </default>`;

  // MJCF 材质：渲染层按名称映射到 PBR 材质；rgba / emission 让 Python 查看器里颜色大致一致。
  const asset = `
    <material name="chitin_carbon" rgba="0.10 0.11 0.13 1" specular="0.6" shininess="0.6"/>
    <material name="chitin_gunmetal" rgba="0.10 0.11 0.13 1" specular="0.8" shininess="0.7" reflectance="0.2"/>
    <material name="chitin_steel" rgba="0.54 0.56 0.60 1" specular="1" shininess="0.8" reflectance="0.3"/>
    <material name="rubber" rgba="0.05 0.05 0.06 1" specular="0.1" shininess="0.1"/>
    <material name="glow_cyan" rgba="0.10 0.96 0.78 1" emission="1"/>
    <material name="glow_magenta" rgba="1.0 0.24 0.72 1" emission="1"/>`;

  // 一个关节处的舵机外壳 + 外露轴 + 发光环（全部为外观 geom，轴向 = 关节转轴）。
  const servo = (pos: readonly number[], axis: readonly number[], glowName: string, r = 0.016, half = 0.017) => `
        <geom class="visual" type="cylinder" pos="${v(pos)}" zaxis="${v(axis)}" size="${f(r)} ${f(half)}" material="chitin_gunmetal"/>
        <geom class="visual" type="cylinder" pos="${v(pos)}" zaxis="${v(axis)}" size="${f(r * 0.32)} ${f(half + 0.004)}" material="chitin_steel"/>
        <geom class="visual" name="${glowName}" type="cylinder" pos="${v(pos)}" zaxis="${v(axis)}" size="${f(r * 1.08)} 0.0025" material="glow_cyan"/>`;

  const legXml = legs
    .map((leg) => {
      const n = leg.name;
      const { coxa: c, femur: fl, tibia: t } = seg;
      return `
      <body name="${n}_coxa_link" pos="${v(leg.hip)}" euler="0 0 ${f(leg.yaw)}">
        <joint name="${jointName(n, 'coxa')}" axis="0 0 1" range="${range(A.rangeDeg.coxa)}"/>
        <geom class="collision" name="${n}_coxa_col" type="capsule" fromto="0 0 0 ${f(c)} 0 0" size="0.012" mass="${B.coxaMass}"/>
        <geom class="visual" type="box" pos="${f(c / 2)} 0 0" size="${f(c / 2)} 0.011 0.008" material="chitin_gunmetal"/>
        ${servo([c, 0, 0], [0, 1, 0], `glow_${jointName(n, 'femur')}`)}
        <body name="${n}_femur_link" pos="${f(c)} 0 0">
          <joint name="${jointName(n, 'femur')}" axis="0 1 0" range="${range(A.rangeDeg.femur)}"/>
          <geom class="collision" name="${n}_femur_col" type="capsule" fromto="0 0 0 ${f(fl)} 0 0" size="${B.femurRadius}" mass="${B.femurMass}"/>
          <geom class="visual" type="capsule" fromto="0.018 0 0 ${f(fl - 0.018)} 0 0" size="0.0095" material="chitin_carbon"/>
          <geom class="visual" type="cylinder" pos="0.024 0 0" zaxis="1 0 0" size="0.0125 0.005" material="chitin_gunmetal"/>
          <geom class="visual" type="cylinder" pos="${f(fl - 0.024)} 0 0" zaxis="1 0 0" size="0.0125 0.005" material="chitin_gunmetal"/>
          ${servo([fl, 0, 0], [0, 1, 0], `glow_${jointName(n, 'tibia')}`, 0.015, 0.016)}
          <body name="${n}_tibia_link" pos="${f(fl)} 0 0">
            <joint name="${jointName(n, 'tibia')}" axis="0 1 0" range="${range(A.rangeDeg.tibia)}"/>
            <geom class="collision" name="${n}_tibia_col" type="capsule" fromto="0 0 0 ${f(t - rf)} 0 0" size="${B.tibiaRadius}" mass="${B.tibiaMass}"/>
            <geom class="collision" name="${footGeomName(n)}" type="sphere" pos="${f(t)} 0 0" size="${rf}" mass="0.005"/>
            <site name="${touchSensorName(n)}_site" pos="${f(t)} 0 0" size="${f(rf * HEXAPOD_FOOT.touchSiteScale)}" group="4"/>
            <geom class="visual" type="capsule" fromto="0.017 0 0 ${f(t - rf - 0.006)} 0 0" size="0.008" material="chitin_carbon"/>
            <geom class="visual" type="cylinder" pos="${f(t - rf - 0.008)} 0 0" zaxis="1 0 0" size="0.0105 0.004" material="chitin_gunmetal"/>
            <geom class="visual" type="sphere" pos="${f(t)} 0 0" size="${rf}" material="rubber"/>
            <geom class="visual" name="glow_foot_${n}" type="cylinder" pos="${f(t - rf * 0.6)} 0 0" zaxis="1 0 0" size="${f(rf * 0.86)} 0.0016" material="glow_cyan"/>
          </body>
        </body>
      </body>`;
    })
    .join('');

  const hipServos = legs.map((leg) => servo(leg.hip, [0, 0, 1], `glow_${jointName(leg.name, 'coxa')}`, 0.017, 0.018)).join('');

  const body = `
    <body name="${ROOT_BODY}" pos="0 0 ${f(H)}" childclass="hexapod">
      <freejoint name="${ROOT_JOINT}"/>
      <geom class="collision" name="torso_col" type="box" size="${f(halfL)} ${f(halfW - 0.012)} ${f(halfH)}" mass="${B.torsoMass}"/>
      <geom class="visual" type="box" size="${f(halfL - 0.006)} ${f(halfW - 0.018)} ${f(halfH - 0.005)}" material="chitin_gunmetal"/>
      <geom class="visual" type="box" pos="0 0 ${f(halfH - 0.002)}" size="${f(halfL)} ${f(halfW - 0.012)} 0.002" material="chitin_carbon"/>
      <geom class="visual" type="box" pos="0 0 ${f(-halfH + 0.002)}" size="${f(halfL)} ${f(halfW - 0.012)} 0.002" material="chitin_carbon"/>
      <geom class="visual" name="glow_edge_L" type="box" pos="0 ${f(halfW - 0.013)} ${f(halfH + 0.0012)}" size="${f(halfL * 0.72)} 0.0016 0.0012" material="glow_cyan"/>
      <geom class="visual" name="glow_edge_R" type="box" pos="0 ${f(-(halfW - 0.013))} ${f(halfH + 0.0012)}" size="${f(halfL * 0.72)} 0.0016 0.0012" material="glow_cyan"/>
      <geom class="visual" type="cylinder" pos="${f(halfL + 0.004)} 0 0.004" zaxis="1 0 0" size="0.017 0.012" material="chitin_gunmetal"/>
      <geom class="visual" name="glow_sensor" type="cylinder" pos="${f(halfL + 0.0165)} 0 0.004" zaxis="1 0 0" size="0.011 0.0012" material="glow_cyan"/>
      <geom class="visual" name="glow_tail_L" type="box" pos="${f(-halfL - 0.001)} 0.028 0.008" size="0.0015 0.009 0.0025" material="glow_magenta"/>
      <geom class="visual" name="glow_tail_R" type="box" pos="${f(-halfL - 0.001)} -0.028 0.008" size="0.0015 0.009 0.0025" material="glow_magenta"/>
      ${hipServos}
      ${legXml}
    </body>`;

  const actuators: string[] = [];
  const standCtrl: number[] = [];
  const actuatorLines: string[] = [];
  for (const leg of legs) {
    const q: LegAngles = legIK(seg, leg.yaw, neutralFoot(p, leg));
    JOINT_KINDS.forEach((kind, k) => {
      const name = jointName(leg.name, kind);
      actuators.push(name);
      standCtrl.push(q[k]);
      actuatorLines.push(
        `<position class="hexapod" name="${name}" joint="${name}" ctrlrange="${range(A.rangeDeg[kind])}"/>`,
      );
    });
  }

  const sensor = legs
    .map((leg) => `<touch name="${touchSensorName(leg.name)}" site="${touchSensorName(leg.name)}_site"/>`)
    .join('\n    ');

  return {
    xml: { default: defaults, asset, body, actuator: actuatorLines.join('\n    '), sensor },
    standQpos: [0, 0, H, 1, 0, 0, 0, ...standCtrl],
    standCtrl,
    actuators,
  };
}
