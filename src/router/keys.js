/**
 * 跨视图动画的注入标识。
 * 根组件和时间轴都使用这个符号找到当前应用的导航状态。
 * 符号本身可以复用，实际运行中的帧引用由路由工厂创建。
 * @module router/keys
 * @see [main.js](../main.js) 调用入口 · motionKey
 * @see [useShell.js](../composables/useShell.js) 调用入口 · motionKey
 * @see [HistoryView.vue](../views/HistoryView.vue) 调用入口 · motionKey
 */
// 每个根应用只注入一次导航状态，路由滚动策略与画布读取同一个对象。
export const motionKey = Symbol('navigationMotion')
