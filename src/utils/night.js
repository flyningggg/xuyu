/**
 * 全站暗色场景判定。
 * 输入来自章节、近景层级和时间轴阅读位置。
 * 这里只决定目标底色，延迟切换和清理计时器由调用方负责。
 * @module utils/night
 * @see [useHistory.js](../composables/useHistory.js) 调用入口 · nightScene
 * @see [night.test.js](../../tests/night.test.js) 回归用例 · nightScene
 */
/**
 * 只有月球近景和年表中正在阅读的旅行者一号会改变主页面的底色。
 * 卡西尼回望是独立的全屏对话框，自己处理渐入和返回。
 * 根据主线实际位置选择暗场。
 * 月球近景须完成展开且尚未拉远，时间轴须真正读到旅行者一号。
 * @param chapter 要定位的主线章节名称。
 * @param satellite 正在近看的卫星标识。
 * @param formation 首页粒子展开为轨道的进度。
 * @param pullback 从轨道到尺度章节的拉远程度。
 * @param voyage 是否正在阅读旅行者一号。
 * @returns 场景标识，普通背景返回空字符串。
 * @example 月面近景完全就位
 *   nightScene("solar", "moon", 1, 0, false)
 *   // → "moon"
 * @example 刚开始拉远时退出月面配色
 *   nightScene("solar", "moon", 1, 0.05, false)
 *   // → ""
 * @example 历史中的远航场景独立控制色调
 *   nightScene("history", null, 0, 0, true)
 *   // → "voyage"
 * @example 其它卫星保留日间主题
 *   nightScene("solar", "titan", 1, 0, false)
 *   // → ""
 */
export function nightScene(chapter, satellite, formation, pullback, voyage) {
  if (chapter === 'solar' && satellite === 'moon' && formation >= 0.995 && pullback < 0.04) return 'moon'
  if (chapter === 'history' && voyage) return 'voyage'
  return ''
}
