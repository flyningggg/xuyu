/**
 * 不规则岩体的网格投影。
 * 在单位球经纬网格上施加径向扰动，然后按视角绘制带深度的三角面。
 * 纹理坐标和深度由外部提供缓冲区，与球面着色流程共用。
 * @module rendering/planets/rockMesh
 * @see [archivePortrait.js](./archivePortrait.js) 调用入口 · rockMesh
 * @see [materials.test.js](../../../tests/materials.test.js) 回归用例 · rockMesh
 */
import { rockRadius } from './planetSurface.js'

// 火卫一和小行星的可见轮廓会随旋转而改变。
// 将不规则表面投影到普通星球使用的深度表和纹理查找表。
const columns = 100,
  rows = 60
const meshes = new Map()
/**
 * 为不规则小天体创建经纬顶点网格。
 * 网格按天体缓存，轮廓扰动固定在模型坐标而非屏幕坐标。
 * @param id 天体标识。
 * @returns 负责更新深度和纹理坐标的投影方法。
 */
export function rockMesh(id) {
  if (meshes.has(id)) return meshes.get(id)
  const vertices = []
  for (let j = 0; j <= rows; j++) {
    const latitude = (j / rows - 0.5) * Math.PI
    for (let i = 0; i <= columns; i++) {
      const lon = (i / columns - 0.5) * Math.PI * 2
      const x = Math.sin(lon) * Math.cos(latitude),
        y = Math.sin(latitude),
        z = Math.cos(lon) * Math.cos(latitude)
      const r = rockRadius(id, x, y, z)
      vertices.push({ x: x * r, y: y * r, z: z * r, u: i / columns - 0.5, v: j / rows })
    }
  }
  /**
   * 将旋转后的岩体网格写入目标深度与纹理缓冲。
   * 先变换所有共用顶点，再把相邻网格拆成三角形。
   * @param n 离屏缓冲的边长。
   * @param rotation 自转或视角绕轴旋转的弧度。
   * @param pitch 相机俯仰角，单位弧度。
   * @param depth 保存可见表面深度的缓冲区。
   * @param uv 保存纹理查找位置的缓冲区。
   * @param width 存放表面颜色的纹理表宽度。
   */
  function project(n, rotation, pitch, depth, uv, width) {
    const radius = n / 2.5
    const c = Math.cos(rotation),
      s = Math.sin(rotation),
      p = Math.sin(pitch),
      q = Math.cos(pitch)
    for (const v of vertices) {
      const z = v.z * c - v.x * s
      v.sx = n / 2 + (v.x * c + v.z * s) * radius
      v.sy = n / 2 + (v.y * q - z * p) * radius
      v.sz = z * q + v.y * p
    }
    depth.fill(0)
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const k = j * (columns + 1) + i
        const a = vertices[k],
          b = vertices[k + 1],
          d = vertices[k + columns + 1],
          e = vertices[k + columns + 2]
        triangle(a, b, d)
        triangle(e, d, b)
      }
    }
    /**
     * 对单个三角形覆盖的像素计算重心权重。
     * 只用更靠近观察者的表面改写深度和纹理索引。
     * @param a 第一个顶点。
     * @param b 第二个顶点。
     * @param d 第三个投影顶点。
     */
    function triangle(a, b, d) {
      const bx = b.sx - a.sx,
        by = b.sy - a.sy,
        dx = d.sx - a.sx,
        dy = d.sy - a.sy
      const det = bx * dy - by * dx
      if (det < 0.00001) return
      const left = Math.floor(Math.min(a.sx, b.sx, d.sx)),
        right = Math.ceil(Math.max(a.sx, b.sx, d.sx))
      const top = Math.floor(Math.min(a.sy, b.sy, d.sy)),
        bottom = Math.ceil(Math.max(a.sy, b.sy, d.sy))
      for (let j = top; j < bottom; j++) {
        const y = j + 0.5 - a.sy
        for (let i = left; i < right; i++) {
          const x = i + 0.5 - a.sx
          const u = (x * dy - y * dx) / det,
            v = (y * bx - x * by) / det
          if (u < 0 || v < 0 || u + v > 1) continue
          const k = i + j * n,
            z = a.sz + u * (b.sz - a.sz) + v * (d.sz - a.sz)
          if (z <= depth[k]) continue
          depth[k] = z
          const row = Math.min(width / 2 - 1, Math.floor(((a.v + v * (d.v - a.v)) * width) / 2))
          const col = Math.round((a.u + u * (b.u - a.u)) * width)
          uv[k] = row * width + (col & (width - 1))
        }
      }
    }
  }
  meshes.set(id, project)
  return project
}
