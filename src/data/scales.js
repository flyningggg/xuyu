/**
 * 宇宙尺度的七个参照点。
 * 指数记录距离以千米表示时的常用对数，数组必须按指数递增。
 * 标尺和远景分层都使用这组顺序，调整参照物时要同时核对二者。
 * @module data/scales
 */
/**
 * 尺度轴上的离散参照点，同一名称也可用于本地检索。
 * @typedef {object} ScaleStop
 * @property {number} exponent 视野跨度折算成千米后取以十为底的对数。
 * @property {string} name 标尺上的中文名称。
 * @property {string} body 参照物的链接标识，不一定存在同名档案。
 * @property {string} description 说明该距离所代表的实际范围。
 */
/** @type {ScaleStop[]} */
export const scales = [
  [4.105, '地球', 'earth', '直径约 12,742 km'],
  [5.585, '地月系统', 'moon', '地月平均距离约 384,400 km'],
  [9.954, '太阳系', 'sun', '海王星轨道直径约 90 亿千米'],
  [13.6, '邻近恒星', 'stars', '以约 4 光年的距离为参照'],
  [17.976, '银河系', 'milky-way', '可见星盘直径约 10 万光年'],
  [19.98, '本星系群', 'group', '跨越约千万光年'],
  [23.94, '可观测宇宙', 'universe', '直径约 930 亿光年'],
].map(([exponent, name, body, description]) => ({ exponent, name, body, description }))
