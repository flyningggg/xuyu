/**
 * 场景层常量与标量运算。
 * lerp 直接复用通用线性插值，smooth 接收已限定范围的值。
 * 天体索引只在模块载入时构建，避免逐点扫描目录。
 * @module rendering/scene/math
 * @see [useSceneControls.js](../../composables/useSceneControls.js) 调用入口 · clamp
 * @see [createCloudPainter.js](./createCloudPainter.js) 调用入口 · clamp、lerp、smooth、tau 等
 * @see [createObjectPainter.js](./createObjectPainter.js) 调用入口 · clamp、smooth
 */
import { bodies } from '../../data/index.js'
export { clamp, smooth, mix as lerp } from '../../utils/interpolation.js'
export const tau = Math.PI * 2
export const bodyMap = Object.fromEntries(bodies.map((b) => [b.id, b]))
