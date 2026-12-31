/**
 * 站点功能的装配入口。
 * 跨路由保留的数据归根实例所有，画布与事件节点仍由各视图负责挂载。
 * 依赖沿参数显式传递，便于定位哪个模块可以修改某一项状态。
 * @module composables/experience
 * @see [App.vue](../App.vue) 调用入口 · provideExperience
 * @see [ArchiveView.vue](../views/ArchiveView.vue) 调用入口 · useExperience
 * @see [CompareView.vue](../views/CompareView.vue) 调用入口 · useExperience
 */
import { inject, provide } from 'vue'
import { useShell } from './useShell.js'
import { useDetail } from './useDetail.js'
import { useJourneyLayout } from './useJourneyLayout.js'
import { useSolarSystem } from './useSolarSystem.js'
import { useScale } from './useScale.js'
import { useHistory } from './useHistory.js'
import { useComparison } from './useComparison.js'
import { useBodyFlights } from '../transitions/useBodyFlights.js'
import { useArchive } from './useArchive.js'
import { useChapterFlights } from '../transitions/useChapterFlights.js'
import { useReadingPosition } from '../router/useReadingPosition.js'
import { useRouteSync } from '../router/useRouteSync.js'

const siteKey = Symbol('xuyu')

/**
 * 依次建立共享状态、交互模块和导航监听。
 * 先接好所有读写端，再运行立即执行的路由观察器。
 * @returns 本次挂载的全部功能模块。
 */
export function provideExperience() {
  const shell = useShell()
  const detail = useDetail({ shell })
  const layout = useJourneyLayout({ shell, detail })
  const solarState = useSolarSystem({ shell, layout })
  const scaleState = useScale({ shell, layout })
  const historyState = useHistory({ shell, layout, solarState })
  const compareState = useComparison({ shell })
  const bodyFlights = useBodyFlights({ shell, detail, layout, solarState, compareState })
  const archive = useArchive({ shell, layout, bodyFlights })
  const chapterFlights = useChapterFlights({ shell, detail, layout, solarState, scaleState, historyState, bodyFlights })
  useRouteSync({ shell, detail, layout, solarState, scaleState, historyState, compareState, chapterFlights })
  const session = {
    shell,
    detail,
    layout,
    solarState,
    scaleState,
    historyState,
    compareState,
    bodyFlights,
    archive,
    chapterFlights,
  }
  useReadingPosition(session)
  provide(siteKey, session)
  return session
}

/**
 * 在子组件的 setup 中取得应用提供的会话。
 * 解构后保留各字段的 ref，避免复制某一帧的快照。
 * @returns 由根组件提供的会话对象。
 */
export function useExperience() {
  return inject(siteKey)
}
