/**
 * 小组介绍的可发布信息。
 * 每项职责独立保存成员名单与对应轨道颜色。
 * 成员数组为空时页面只展示职责。
 * @module data/team
 * @see [TeamView.vue](../views/TeamView.vue) 调用入口 · roles
 */
/**
 * 小组介绍以分工为单位。每项可单独署名，空数组只展示职责。
 * 小组页用同一份数据生成可读文字和轨道高亮。
 * @typedef {object} TeamRole
 * @property {string} title 分工名称，同时作为列表渲染的键。
 * @property {string} work 展示给读者的职责范围。
 * @property {string[]} members 可选的公开署名，按显示顺序排列。
 * @property {string} color 角色标记和对应轨道共用的色值。
 */
/** @type {TeamRole[]} */
export const roles = [
  { title: '界面与交互', work: '页面布局、滚动叙事与交互设计', members: [], color: '#405fa1' },
  { title: '三维可视化', work: '粒子造型、轨道运动与光照', members: [], color: '#ac7340' },
  { title: '内容与资料', work: '天体参数、任务史料与来源核对', members: [], color: '#535c75' },
]
