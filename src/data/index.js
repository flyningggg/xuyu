/**
 * 供跨类别查询使用的数据出口。
 * 天体和卫星关系、尺度参照物、航天任务各自保存在独立模块。
 * 这里只转导同一份记录，使不同页面比较对象身份时仍能匹配。
 * @module data/index
 * @see [useArchive.js](../composables/useArchive.js) 调用入口 · bodies、find
 * @see [useComparison.js](../composables/useComparison.js) 调用入口 · find
 * @see [useDetail.js](../composables/useDetail.js) 调用入口 · hosts、missions、find
 * @see [archive.test.js](../../tests/archive.test.js) 回归用例 · bodies、missions、hosts
 * @see [experiments.test.js](../../tests/experiments.test.js) 回归用例 · bodies、scales、solar
 */
export { bodies, solar, hosts, satelliteScenes, find } from './bodies.js'
export { scales } from './scales.js'
export { missions, eras } from './missions.js'
