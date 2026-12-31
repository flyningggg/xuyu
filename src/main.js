/**
 * 启动入口。
 * 先创建路由和过渡引用，再将它们交给同一个 Vue 应用。
 * 全局样式只在此导入一次，覆盖顺序由样式入口决定。
 * @module main
 */
import { createApp } from 'vue'
import App from './App.vue'
import { createNavigation } from './router/index.js'
import { motionKey } from './router/keys.js'
import './styles/App.css'

const { router, motion } = createNavigation()
createApp(App).provide(motionKey, motion).use(router).mount('#app')
