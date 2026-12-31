/**
 * 档案卡先渲染文字与占位区域，靠近时才创建粒子画布。
 * 观察实际卡片节点，不从滚动距离推测行号，适配筛选、换行和窗口缩放。
 * @module composables/useArchiveCanvases
 * @see [ArchiveView.vue](../views/ArchiveView.vue) 调用入口 · useArchiveCanvases
 */
import { shallowReactive, onUnmounted } from 'vue'

/**
 * 为当前目录实例建立一组观察器和挂载判断。
 * @param bodyMotion 当前跨页动画，回程时包含要重新对齐的卡片。
 * @returns 在同一卡片上配对使用的局部指令与画布显示条件。
 */
export function useArchiveCanvases(bodyMotion) {
  // 用区域加天体编号区分同名的推荐卡与普通卡。
  // 两个入口的构图位置不同，转场时只能锁定其中一个。
  const nearby = shallowReactive(new Set())
  const supported = typeof IntersectionObserver !== 'undefined'
  const observer = supported
    ? new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            if (!target.isConnected) continue
            const key = target.dataset.archiveCard
            if (isIntersecting) nearby.add(key)
            else nearby.delete(key)
          }
        },
        // 纵向预留约一排卡片，让解码与首帧绘制在用户看见前开始。
        // 不扩大左右边界，避免预加载横向滚动区域之外的内容。
        { rootMargin: '420px 0px' },
      )
    : null

  // 让键盘聚焦和详情回程先于异步观察通知拿到目标画布。
  // 占位元素一直留在文档中，卸载离屏画布不会改变目录的滚动高度。
  const reveal = (event) => nearby.add(event.currentTarget.dataset.archiveCard)
  const vNearby = {
    mounted(element) {
      observer?.observe(element)
      element.addEventListener('focus', reveal)
    },
    unmounted(element) {
      observer?.unobserve(element)
      element.removeEventListener('focus', reveal)
      nearby.delete(element.dataset.archiveCard)
    },
  }
  onUnmounted(() => observer?.disconnect())
  function showCanvas(key) {
    // 在缺少相交观察能力的浏览器里，优先保证所有档案可以查看。
    return !supported || nearby.has(key) || bodyMotion.value?.entry?.key === key
  }
  return {
    /** 挂在占位卡片上的局部指令，负责注册和释放观察。 */
    vNearby,
    /** 回程目标即使仍在屏幕之外也需要预先建立画布。 */
    showCanvas,
  }
}
