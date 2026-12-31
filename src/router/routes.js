/**
 * 站点地址与视图的对应关系。
 * 连续章节共用一个视图，详情、比较、小组和光程演示具有独立的生命周期。
 * 固定的比较地址与天体编号共用前缀，匹配时保留明确的静态路径。
 * @module router/routes
 * @see [index.js](./index.js) 调用入口 · createRoutes
 * @see [navigation.test.js](../../tests/navigation.test.js) 回归用例 · createRoutes
 * @see [polish.test.js](../../tests/polish.test.js) 回归用例 · createRoutes
 */

// 主线用相同的组件身份，不给 RouterView 加路径 key，避免切换章节时重建场景。
const chapters = [
  ['/', 'home'],
  ['/explore/solar', 'solar'],
  ['/explore/scale', 'scale'],
  ['/archive', 'archive'],
  ['/history', 'history'],
  ['/about', 'about'],
]
/**
 * 将浏览地址和渲染组件绑定。路由表不负责构造应用或访问浏览器。
 * 使用显式视图参数，让内存历史测试也能验证共享视图与独立视图的边界。
 * @param {object} views 由浏览器入口提供的页面组件。
 * @returns Vue Router 接受的路由记录。
 */
export function createRoutes({ JourneyView, TeamView, DetailView, CompareView, LightJourney }) {
  return [
    ...chapters.map(([path, name]) => ({ path, name, component: JourneyView, meta: { continuous: true } })),
    { path: '/explore/light', name: 'light', component: LightJourney },
    { path: '/archive/compare', name: 'compare', component: CompareView },
    { path: '/archive/:id', name: 'body', component: DetailView },
    { path: '/team', name: 'team', component: TeamView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ]
}
