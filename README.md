# 须臾

[在线体验](https://flyningggg.github.io/xuyu/) · [近看土卫六](https://flyningggg.github.io/xuyu/#/explore/solar?body=saturn&moon=titan) · [对比土星与火星](https://flyningggg.github.io/xuyu/#/archive/compare?left=saturn&right=mars)

「须臾」是一座交互式天文展馆。滚动页面，从行星轨道出发，逐步拉远到可观测宇宙。你可以浏览 17 个天体的档案，并排比较两颗天体，或沿时间轴回看 24 项航天任务。

[![须臾首页，带有粒子星环的行星与天文单位标尺](docs/preview.png)](https://flyningggg.github.io/xuyu/)

## 本地运行

使用 Node.js 20.19 至 20.x，或 22.12 及以上版本。安装依赖时使用仓库中的锁文件。

```sh
npm ci
npm run dev
```

在浏览器中打开终端显示的本地地址。项目使用 Vue 3、Vue Router 和 Canvas 2D，粒子纹理与音频随站点打包。核心浏览功能不需要后端、账号或密钥。

## 构建与检查

| 命令                   | 用途                                                          |
| ---------------------- | ------------------------------------------------------------- |
| `npm run check`        | 依次检查代码、排版、自动化测试和注释比例                      |
| `npm run lint`         | 检查脚本和 Vue 组件的常见错误                                 |
| `npm run format`       | 使用 Prettier 统一排版，会改写文件                            |
| `npm run format:check` | 只检查排版                                                    |
| `npm test`             | 执行 Node 测试，包含路由匹配、投影、交互与组件编译            |
| `npm run comments`     | 扫描应用源码，含文字或数字的独立注释行占比低于 20% 时返回失败 |
| `npm run build`        | 生成静态站点到 `dist/`                                        |
| `npm run preview`      | 在本地预览已经构建的文件                                      |

推送到 `main` 后，[GitHub Actions](https://github.com/flyningggg/xuyu/actions/workflows/pages.yml) 会运行测试、构建站点，并把 `dist/` 发布到 GitHub Pages。资源采用相对路径，子页面使用哈希路由。请用 HTTP 服务打开页面，直接双击 HTML 文件可能受浏览器的模块加载限制。

## 浏览入口

| 地址片段                                   | 功能                         |
| ------------------------------------------ | ---------------------------- |
| `#/`                                       | 首页与天文单位标尺           |
| `#/explore/solar`                          | 轨道总览、行星及卫星近景     |
| `#/explore/solar?body=saturn&moon=titan`   | 直接恢复土卫六近景           |
| `#/explore/scale`                          | 从地球到可观测宇宙的连续尺度 |
| `#/archive`                                | 天体检索、分类和双选         |
| `#/archive/saturn`                         | 以土星为例的天体详情         |
| `#/archive/compare?left=saturn&right=mars` | 直接比较土星和火星           |
| `#/history`                                | 航天时间轴与任务分镜         |
| `#/about`                                  | 回望与返回首页               |
| `#/team`                                   | 小组分工                     |
| `#/explore/light`                          | 保留原有独立链接的光程演示   |

停留在某章节时，地址栏会记录当前行星、卫星、尺度或历史任务。滚动阅读只替换当前记录，点击导航会增加记录。

普通滚轮用于页面阅读。在主线太阳系与尺度区域按住 Alt 滚动可以缩放，也可以用相应按钮。双击行星进入近景，在有卫星的近景中双击卫星可以再拉近一层。按 Esc 逐层退出，或选择「返回总览」。

## 维护

- [结构与数据流](docs/architecture.md) 说明视图、交互、绘制、数据和过渡如何配合。
- [回归检查](docs/regression.md) 列出改动后需要走查的浏览路径。
- 小组分工在 `src/data/team.js` 中维护。成员名单留空时只显示职责。
- 站点只在当前标签页的会话存储中保留最近的站内浏览编号，用于生成回望。存储受限时改用内存。
