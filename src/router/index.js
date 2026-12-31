/**
 * 路由实例和滚动策略。
 * 使用哈希历史兼容直接部署的静态文件，刷新子页面仍从同一个入口加载。
 * 章节和天体过渡由不同引用接管，常规返回则优先采用历史位置。
 * @module router/index
 * @see [main.js](../main.js) 调用入口 · createNavigation
 */
import { shallowRef } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { isReadingUpdate, readingChannel } from './reading.js'
import { createRoutes } from './routes.js'
import JourneyView from '../views/JourneyView.vue'
import TeamView from '../views/TeamView.vue'
import DetailView from '../views/DetailView.vue'
import CompareView from '../views/CompareView.vue'
import LightJourney from '../views/LightJourney.vue'
import { archiveTop, missionTop } from '../utils/landing.js'
import { missions } from '../data/index.js'

/**
 * 创建带有共享过渡标记的路由实例。
 * 导航钩子和页面读写同一组浅引用，避免重复触发滚动。
 * @param history 提供路由记录的历史实现。
 * @returns 路由和供根组件注入的运动状态。
 */
export function createNavigation(history = createWebHashHistory()) {
  const chapterJump = shallowRef(null)
  const bodyMotion = shallowRef(null)
  const router = createRouter({
    history,
    routes: createRoutes({ JourneyView, TeamView, DetailView, CompareView, LightJourney }),
    /**
     * 在自动定位、手工动画和浏览器历史之间选择滚动策略。
     * 独立飞行接管视口时跳过默认滚动，同一任务列表的筛选可能使旧高度失效。
     * @param to 此次导航准备进入的位置。
     * @param from 导航前的路由位置。
     * @param savedPosition 浏览器保存的返回位置。
     * @returns 滚动目标，由动画接管时返回 false。
     */
    scrollBehavior(to, from, savedPosition) {
      if (isReadingUpdate(to)) return false
      if (bodyMotion.value?.path === to.fullPath) return false
      // 同章切换链接时，筛选会改变整页长度，旧滚动高度可能已在「回望」中。
      const changingMission =
        to.name === 'history' && from.name === 'history' && to.fullPath !== from.fullPath && to.query.mission != null
      if (savedPosition && !changingMission) return savedPosition
      if (chapterJump.value?.path === to.fullPath) return false
      // 分享链接和刷新页面也能准确定位；返回时优先恢复浏览器记录的视口。
      if (to.name === 'history' && missions.some((m) => String(m.id) === to.query.mission)) {
        const story = document.querySelector('[data-story-entry="' + to.query.mission + '"]')
        const dock = document.querySelector('.timeline')
        if (story && dock) return { top: missionTop(story, dock) }
      }
      if (to.name === from.name && to.fullPath !== from.fullPath && to.params.id === from.params.id) return false
      if (to.name === 'home') return { top: 0 }
      const chapter = document.getElementById('chapter-' + to.name)
      if (!chapter) return { top: 0 }
      const offset = document.querySelector('.header').offsetHeight
      if (to.name === 'archive') return { top: archiveTop(chapter, offset) }
      const distance = chapter.getBoundingClientRect().top - offset
      const smooth =
        from.name &&
        document.getElementById('chapter-' + from.name) &&
        Math.abs(distance) < window.innerHeight * 1.5 &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      return { el: chapter, top: offset, behavior: smooth ? 'smooth' : 'instant' }
    },
  })

  return { router, motion: { chapterJump, bodyMotion, replaceReading: readingChannel(router) } }
}
