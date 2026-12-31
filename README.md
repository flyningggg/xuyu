# 须臾

须臾是一个交互式天文科普网站。你可以在太阳系里观察行星和卫星的运动，也可以拉远视角，看看太阳在银河系中的位置。

天体档案收录了 17 个天体的资料，可以选两个并排比较大小、质量和表面重力。航天历史部分按时间顺序介绍了 24 项任务，用动画演示了嫦娥四号如何从月球背面传回信号、韦布望远镜如何展开主镜等过程。

[在线预览](https://flyningggg.github.io/xuyu/)

[![须臾首页](docs/preview.png)](https://flyningggg.github.io/xuyu/)

## 本地运行

项目使用 Vue 3、Canvas 2D 和 Vite，推荐使用 Node.js 24。

```sh
npm ci
npm run dev
```

```sh
npm test         # 测试
npm run build    # 构建到 dist/
npm run preview  # 预览构建结果
```

[源码结构](docs/architecture.md) · [交互测试](docs/regression.md) · [GitHub Pages 部署配置](.github/workflows/pages.yml)

## 数据与素材

- 天体参数参考 [NASA](https://nssdc.gsfc.nasa.gov/planetary/factsheet/) 和 [JPL](https://ssd.jpl.nasa.gov/sats/phys_par/)。
- 天体纹理来自 [Solar System Scope](https://www.solarsystemscope.com/textures/)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），部分贴图调整过配色。
