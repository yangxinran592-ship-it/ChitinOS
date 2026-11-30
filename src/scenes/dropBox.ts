import { DROP_BOX, GROUND, SIM } from '../config/physics';

/** M1 场景中方块的 MJCF 名称，供物理层和测试按名查找。 */
export const DROP_BOX_BODY = 'drop_box';
export const DROP_BOX_JOINT = 'drop_box_free';

const v = (xs: readonly number[]) => xs.join(' ');

/**
 * 生成 M1 落体场景的 MJCF：一块平面地面 + 一个自由下落的方块。
 * 所有数值来自 config/physics.ts，不在此硬编码。
 */
export function dropBoxMjcf(): string {
  const b = DROP_BOX;
  return `<mujoco model="m1_drop_box">
  <compiler angle="degree" eulerseq="xyz"/>
  <option timestep="${SIM.timestep}" gravity="${v(SIM.gravity)}" integrator="${SIM.integrator}"/>
  <worldbody>
    <geom name="ground" type="plane" size="${GROUND.halfExtent} ${GROUND.halfExtent} 0.1"
          friction="${v(GROUND.friction)}"/>
    <body name="${DROP_BOX_BODY}" pos="0 0 ${b.dropHeight}" euler="${v(b.initialEulerDeg)}">
      <freejoint name="${DROP_BOX_JOINT}"/>
      <geom name="drop_box_geom" type="box" size="${b.halfSize} ${b.halfSize} ${b.halfSize}"
            mass="${b.mass}" friction="${v(b.friction)}"/>
    </body>
  </worldbody>
</mujoco>`;
}
