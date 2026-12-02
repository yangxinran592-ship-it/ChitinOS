import { GROUND, SIM } from '../config/physics';
import type { HexapodParams } from '../config/robot';
import { buildHexapod, STAND_KEY, type HexapodModel } from '../robot/hexapod';

const v = (xs: readonly number[]) => xs.join(' ');

export interface HexapodScene {
  mjcf: string;
  robot: HexapodModel;
}

/**
 * 场景 1：平地基线。地面摩擦取 config/physics.ts 的默认值。
 * MuJoCo 的 plane 在碰撞上是无限大的，size 只影响可视化。
 */
export function flatGroundScene(params: HexapodParams): HexapodScene {
  const robot = buildHexapod(params);
  const mjcf = `<mujoco model="chitin_hexapod_flat">
  <compiler angle="radian" autolimits="true"/>
  <option timestep="${SIM.timestep}" gravity="${v(SIM.gravity)}" integrator="${SIM.integrator}"/>
  <default>${robot.xml.default}
  </default>
  <asset>${robot.xml.asset}
    <material name="ground" rgba="0.04 0.06 0.08 1" reflectance="0.3"/>
  </asset>
  <worldbody>
    <geom name="ground" type="plane" size="${GROUND.halfExtent} ${GROUND.halfExtent} 0.1"
          friction="${v(GROUND.friction)}" material="ground"/>${robot.xml.body}
  </worldbody>
  <actuator>
    ${robot.xml.actuator}
  </actuator>
  <sensor>
    ${robot.xml.sensor}
  </sensor>
  <keyframe>
    <key name="${STAND_KEY}" qpos="${v(robot.standQpos.map((x) => Number(x.toFixed(9))))}" ctrl="${v(robot.standCtrl.map((x) => Number(x.toFixed(9))))}"/>
  </keyframe>
</mujoco>`;
  return { mjcf, robot };
}
