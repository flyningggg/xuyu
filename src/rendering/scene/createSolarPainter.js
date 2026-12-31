/**
 * 公转场景的几何与绘制。
 * 轨道中心决定向日光方向，投影深度决定绘制顺序，局部半径决定点击范围。
 * 近景改变观察坐标，档案中的物理数值始终保持原值。
 * @module rendering/scene/createSolarPainter
 * @see [useParticleScene.js](../../composables/useParticleScene.js) 调用入口 · createSolarPainter
 */
import { traceOrbitLabel } from '../../utils/canvasSupport.js'
import { timing, samples } from '../../transitions/tuning.js'
import { solar, satelliteScenes } from '../../data/index.js'
import { drawPlanet } from '../planets/planetMaterial.js'
import { ramp } from '../../transitions/scaleMotion.js'
import { solarSizes } from '../../utils/experiments.js'
import { clamp, lerp, smooth, tau, bodyMap } from './math.js'

/**
 * 统一计算轨道投影、行星与卫星的近景及点击区域。
 * 画面和转场读取相同的布局结果，公转中的天体也能连续移动。
 * @param scene 当前画布独享的场景状态。
 * @param {object} sky 开篇场景绘制接口。
 * @param sky.renderSky 合成日蚀和周围粒子带。
 * @param {object} projection 覆盖层坐标变换。
 * @param projection.screenObjectFrame 将局部姿态转换成屏幕坐标。
 * @returns 总览绘制与两种位置查询方法。
 */
export function createSolarPainter(scene, { renderSky }, { screenObjectFrame }) {
  let lastLightView
  // 只对描边插值。资料、焦点和命中范围仍在选择发生时立即更新。
  // 连续点击时从上一个画面已经达到的权重起步，避免轨道突然闪回。
  let tracked = scene.props.selected
  const weights = new Map(solar.map((body) => [body.id, Number(body.id === tracked)]))
  let initial = new Map(weights),
    changed = null
  function updateAccent(animate) {
    if (tracked !== scene.props.selected) {
      initial = new Map(weights)
      tracked = scene.props.selected
      changed = scene.last
    }
    const t = animate && changed != null ? ramp(scene.last, changed, changed + timing.orbitAccent) : 1
    scene.accentMoving = t < 1
    for (const [id, start] of initial) weights.set(id, lerp(start, Number(id === tracked), t))
    if (!scene.accentMoving) changed = null
  }
  /**
   * 按长半轴、压缩比和倾角绘制轨道。
   * 线宽与颜色由外层决定，使选中轨道和背景轨道复用路径。
   * @param cx 画布中主体中心的横坐标。
   * @param cy 画布中主体中心的纵坐标。
   * @param r 局部半径。
   * @param depth 轨道短轴相对长轴的比例。
   * @param tilt 椭圆长轴相对水平轴的夹角。
   */
  function orbit(cx, cy, r, depth = 0.31, tilt = -0.19) {
    scene.context.beginPath()
    scene.context.ellipse(cx, cy, r, r * depth, tilt, 0, tau)
    scene.context.stroke()
  }
  /**
   * 在太阳边缘叠加向外衰减的光晕。
   * 渐变半径跟随太阳大小，拉远时同步缩小。
   * @param x 横向坐标。
   * @param y 纵向坐标。
   * @param radius 投影半径，单位像素。
   */
  function drawSunHalo(x, y, radius) {
    const halo = scene.context.createRadialGradient(x, y, radius * 0.42, x, y, radius * 1.85)
    halo.addColorStop(0, 'rgba(255,190,104,.26)')
    halo.addColorStop(0.44, 'rgba(251,162,78,.13)')
    halo.addColorStop(1, 'rgba(251,162,78,0)')
    scene.context.fillStyle = halo
    scene.context.beginPath()
    scene.context.arc(x, y, radius * 1.85, 0, tau)
    scene.context.fill()
  }
  /**
   * 计算卫星绕当前母星的近景投影。
   * 轨道尺度以母星投影半径为单位，初相和有符号速度由资料表指定。
   * @param host 当前聚焦的母行星投影。
   * @param definition 母星对应的卫星轨道配置。
   * @param hostX 母星投影中心的横坐标。
   * @param hostY 母星投影中心的纵坐标。
   * @param hostRadius 屏幕上的母星半径。
   * @param viewYaw 近景相机的水平转角。
   * @param viewPitch 近景相机的俯仰角。
   * @returns 卫星位置、前后关系与显示尺寸。
   */
  function closeSatellite(host, definition, hostX, hostY, hostRadius, viewYaw, viewPitch) {
    const orbitRadius = hostRadius * definition.distance
    const orbitTilt = host.id === 'saturn' ? -0.25 : host.id === 'uranus' ? -0.9 : -0.2
    const inclination = clamp(0.37 + viewPitch * 0.24, 0.15, 0.62)
    const phase = definition.phase + scene.clock * 0.00032 * definition.rate + viewYaw
    const dx = Math.cos(phase) * orbitRadius,
      dy = Math.sin(phase) * orbitRadius * inclination
    return {
      id: definition.id,
      name: bodyMap[definition.id].name,
      isSatellite: true,
      x: hostX + dx * Math.cos(orbitTilt) - dy * Math.sin(orbitTilt),
      y: hostY + dx * Math.sin(orbitTilt) + dy * Math.cos(orbitTilt),
      depth: Math.sin(phase),
      size: hostRadius * definition.radius,
      orbitRadius,
      inclination,
      orbitTilt,
      rotation: 0.55 + Math.sin(phase) * 0.18,
      sunDirection: host.sunDirection,
    }
  }
  /**
   * 为不同天体选择总览采样密度。
   * 小投影不需要近景级别的点数，保持远景绘制开销可控。
   * @param id 天体标识。
   * @returns 总览使用的粒子数量。
   */
  const overviewCount = (id) => (id === 'sun' ? samples.sun : samples.planet)
  /**
   * 轨道平面投影保留深度，用于遮挡顺序和由太阳指向各行星的光照计算。
   * 计算太阳中心、轨道方向以及各行星投影。
   * 示意比例与实际比例共用时间和朝向，便于连续切换。
   * @param boxWidth 当前容器的逻辑宽度。
   * @param boxHeight 当前容器的逻辑高度。
   * @param zoom 相对基础构图的镜头倍率。
   * @returns 布局参数及本帧的行星集合。
   */
  function solarLayout(boxWidth, boxHeight, zoom = 1) {
    const cx = boxWidth * 0.49,
      cy = boxHeight * 0.53,
      space = Math.min(boxWidth * 0.455, boxHeight * 1.04) * scene.scrollScale * zoom
    const flatten = 0.39 + clamp(scene.pitch * 0.22, -0.19, 0.16),
      tilt = -0.24
    const depthScale = Math.sqrt(1 - flatten ** 2)
    const cosTilt = Math.cos(tilt),
      sinTilt = Math.sin(tilt)
    const rotation = 0.55 + scene.clock * 0.0001
    const fraction = smooth(scene.proportion)
    const foreground = solar.map((body, i) => {
      const actual = solarSizes(body, solar[solar.length - 1].au, space * 0.96)
      const r = lerp(i ? space * (0.224 + (i - 1) * 0.105) : 0, actual.axis, fraction)
      const phase =
        [0, 3.1, 5.5, 5.45, 0.08, 2.7, 0.75, -0.62, -0.49][i] +
        (scene.clock * 0.00022) / [1, 0.55, 0.8, 1, 1.5, 2.9, 3.5, 5, 6][i] +
        scene.angle -
        0.55
      const cosPhase = Math.cos(phase),
        sinPhase = Math.sin(phase)
      const dx = cosPhase * cosTilt - sinPhase * flatten * sinTilt
      const dy = cosPhase * sinTilt + sinPhase * flatten * cosTilt
      // 投影后的纵轴被压扁，被压缩的分量还原为深度。
      // 保留深度可让行星前后关系和向日方向使用同一个几何模型。
      const dz = sinPhase * depthScale
      const base = [36, 7, 11, 13, 9, 27, 24, 16, 15][i] * Math.min(1.25, boxWidth / 820) * Math.sqrt(scene.scrollScale) * zoom
      const size = lerp(base, actual.radius, fraction)
      return {
        id: body.id,
        x: cx + r * dx,
        y: cy + r * dy,
        depth: r * dz,
        size,
        name: body.name,
        ring: r,
        sunDirection: i === 0 ? null : { x: -dx, y: -dy, z: -dz },
      }
    })
    return { cx, cy, flatten, tilt, cosTilt, sinTilt, rotation, foreground }
  }
  /**
   * 按当前画布重新计算总览中的目标位置。
   * 从详情定位时目标可能还没有绘制，先根据布局预测落点。
   * @param id 天体标识。
   * @returns 目标轨道上的屏幕帧或空值。
   */
  function readSolarObjectFrame(id) {
    const el = scene.canvas.value
    if (!el?.clientWidth || !el.clientHeight) return null
    const { rotation, foreground } = solarLayout(el.clientWidth, el.clientHeight)
    const body = foreground.find((item) => item.id === id)
    if (!body) return null
    return screenObjectFrame({
      cx: body.x,
      cy: body.y,
      radius: body.size,
      rotation,
      pitch: scene.pitch,
      sunDirection: body.sunDirection,
      orbitalCount: overviewCount(id),
      orbitalBlend: 1,
    })
  }
  /**
   * 查询上一幅画面实际包含的天体。
   * 在近景中也能保留卫星、环带和正在变化的相机姿态。
   * @param id 天体标识。
   * @returns 屏幕坐标下的现场快照。
   */
  function readVisibleSolarObjectFrame(id) {
    const frame = scene.visibleSolarFrames.get(id)
    return frame ? screenObjectFrame(frame) : null
  }
  /**
   * 按近景权重混合两种精度的天体。
   * 让粒子密度随投影尺寸增长，光照和姿态保持一致。
   * @param id 天体标识。
   * @param frame 这一帧的位置、朝向与绘制参数。
   * @param count 本层的目标粒子数。
   * @param detailCount 近景所需的采样数量。
   * @param detail 高精度图层的混合权重。
   * @param opacity 整体透明度，取值范围为零到一。
   * @param ctx 当前图层的二维绘制上下文。
   */
  function drawOrbitalObject(id, frame, count, detailCount, detail, opacity, ctx = scene.context) {
    drawPlanet(ctx, id, { ...frame, maxSurface: scene.quality.maxSurface, count: detail > 0.5 ? detailCount : count, opacity })
  }
  /**
   * 以行星为第一级局部坐标，再以卫星为第二级。拖动或缩放不改变公转相位。
   * 推进焦点、卫星层级和示意比例的插值。
   * 按照前后关系绘制轨道及天体，并在同一帧登记可点击区域。
   * 镜头拉近或退出时仍保留当帧的可见位置供路由过渡读取。
   * @param elapsed 相邻绘制之间经过的毫秒数。
   */
  function renderSolar(elapsed) {
    const arrival = scene.props.openingArrival?.kind === 'solar' ? scene.props.openingArrival : null
    const stage = arrival?.progress ?? scene.props.formation
    const cloudX = arrival?.x ?? scene.width * 0.5,
      cloudY = arrival?.y ?? scene.height * 0.49
    const cloudRadius = arrival?.radius ?? Math.min(scene.width * 0.34, scene.height * 0.39) * scene.props.zoom
    const cloudRotation = arrival?.rotation ?? scene.angle + scene.clock * 0.000045
    const cloudOpacity = arrival?.opacity ?? 1
    scene.hitTargets = []
    updateAccent(stage === 1 && !scene.props.pullback && !scene.reduceMotion.matches)
    if (stage === 0) {
      const mouse = scene.hovering && !arrival && !scene.reduceMotion.matches ? { x: scene.mouseX, y: scene.mouseY } : null
      renderSky(cloudX, cloudY, cloudRadius, cloudRotation, arrival?.cameraPitch ?? scene.pitch, cloudOpacity, { mouse })
      return
    }

    // 恢复示意尺寸后再进入近景，同一颗行星的公转相位和观察角度始终连续。
    const target = scene.props.actualScale && !scene.props.focusId ? 1 : 0
    scene.proportion =
      scene.reduceMotion.matches || stage < 1
        ? target
        : clamp(scene.proportion + ((target ? 1 : -1) * elapsed) / timing.proportions)
    const cameraZoom = scene.props.orbitArrival ? lerp(1.45, 1, scene.props.orbitArrival.progress) : 1
    const { cx, cy, flatten, tilt, cosTilt, sinTilt, rotation, foreground } = solarLayout(scene.width, scene.height, cameraZoom)
    // 展开前段让日蚀里的光点逐步变成太阳。
    // 最后三分之一才交出完整的轨道与行星。
    const formed = smooth(clamp((stage - 0.66) / 0.34))
    if (stage < 1) {
      // 日蚀与总览共用同一个太阳位置，交接期间只画一个光源。
      const sunrise =
        stage < 0.66
          ? (dx, dy, uncover) => {
              const sun = foreground[0]
              const x = dx + (sun.x - cloudX) * uncover,
                y = dy + (sun.y - cloudY) * uncover
              const size = sun.size * ramp(uncover, 0, 0.74)
              if (size < 0.35) return
              drawSunHalo(x, y, size)
              drawPlanet(scene.context, 'sun', { cx: x, cy: y, radius: size, count: samples.sun, rotation, pitch: scene.pitch })
            }
          : null
      renderSky(
        cloudX,
        cloudY,
        cloudRadius,
        cloudRotation,
        arrival?.cameraPitch ?? scene.pitch,
        cloudOpacity * (1 - ramp(stage, 0.72, 1)),
        { formation: { cx, cy, planets: foreground, flatten, cosTilt, sinTilt, progress: stage, sunrise } },
      )
      if (stage < 0.66) return
    }
    const instant = scene.reduceMotion.matches
    const atSolar = stage === 1 && scene.props.pullback === 0
    const inSolarScene = stage === 1
    scene.focusProgress = instant
      ? Number(inSolarScene && !!scene.props.focusId)
      : clamp(scene.focusProgress + ((inSolarScene && scene.props.focusId ? 1 : -1) * elapsed) / timing.planet)
    scene.satelliteProgress = instant
      ? Number(inSolarScene && !!scene.props.satelliteId)
      : clamp(scene.satelliteProgress + ((inSolarScene && scene.props.satelliteId ? 1 : -1) * elapsed) / timing.satellite)
    const easing = instant ? 1 : 1 - Math.exp(-elapsed / 100)
    scene.focusZoom = lerp(scene.focusZoom, scene.desiredFocusZoom, easing)
    scene.satelliteZoom = lerp(scene.satelliteZoom, scene.desiredSatelliteZoom, easing)

    // 从局部近景进入尺度章节时先减弱局部特写，保留原选择便于逆向滚回。
    const localViewWeight = inSolarScene ? 1 - smooth(clamp(scene.props.pullback / 0.18)) : 0
    const blend = localViewWeight * smooth(scene.focusProgress),
      nearBlend = localViewWeight * smooth(scene.satelliteProgress)
    const focus = blend ? foreground.find((body) => body.id === scene.focusTarget) : null
    if (!scene.focusProgress && !scene.props.focusId) scene.focusTarget = null
    if (!scene.satelliteProgress && !scene.props.satelliteId) scene.satelliteTarget = null
    const definition = focus ? satelliteScenes[focus.id] : null
    const baseFrame =
      focus?.id === 'saturn'
        ? Math.min(scene.width * 0.203, scene.height * 0.265)
        : focus?.id === 'uranus'
          ? Math.min(scene.width * 0.247, scene.height * 0.285)
          : Math.min(scene.width * 0.285, scene.height * 0.378)
    const frameSize = definition
      ? Math.min(baseFrame, Math.min(scene.width * 0.45, scene.height * 0.69) / (definition.distance + definition.radius))
      : baseFrame
    // 在对数域插值放大倍率，让远近相差很大的目标也能匀速接近。
    const mag = focus ? Math.exp(Math.log(Math.max(1, (frameSize * scene.focusZoom) / focus.size)) * blend) : 1
    const hostX = focus ? lerp(focus.x, cx, blend) : cx,
      hostY = focus ? lerp(focus.y, cy, blend) : cy
    const shiftX = focus ? hostX - focus.x * mag : 0,
      shiftY = focus ? hostY - focus.y * mag : 0
    const viewYaw = focus ? scene.focusYaw * blend : 0,
      viewPitch = focus ? scene.focusPitch * blend : 0
    const moon = definition && focus ? closeSatellite(focus, definition, hostX, hostY, focus.size * mag, viewYaw, viewPitch) : null
    const moonFocus = moon?.id === scene.satelliteTarget && nearBlend > 0
    const satelliteFrame = Math.min(scene.width * 0.285, scene.height * 0.378) * scene.satelliteZoom
    // 卫星相机以母星相机的结果为起点，再叠加一次缩放和平移。
    // 退回母星时只需把第二层的权重收回到零。
    const moonMag = moonFocus ? Math.exp(Math.log(Math.max(1, satelliteFrame / moon.size)) * nearBlend) : 1
    const moonShiftX = moonFocus ? lerp(moon.x, cx, nearBlend) - moon.x * moonMag : 0
    const moonShiftY = moonFocus ? lerp(moon.y, cy, nearBlend) - moon.y * moonMag : 0
    const scale = mag * moonMag,
      pixelX = (x) => x * moonMag + moonShiftX,
      pixelY = (y) => y * moonMag + moonShiftY
    const overviewFade = (1 - smooth(clamp(blend / 0.7))) * formed
    const moonReveal = smooth(clamp((blend - 0.38) / 0.54))
    const planetFade = moonFocus ? 1 - smooth(clamp(nearBlend / 0.76)) : 1
    const moonYaw = viewYaw + scene.satelliteYaw * nearBlend,
      moonPitch = viewPitch + scene.satellitePitch * nearBlend
    const departingId = scene.props.orbitDeparture?.id
    // 取绘制时的实际变换矩阵，转场出发帧与当前像素位置才会对齐。
    const camera = scene.context.getTransform()

    /**
     * 记录真正显示出来的天体参数。
     * 把总览和近景各自的采样量与混合权重一起保存，方便接续。
     * @param id 天体标识。
     * @param render 本轮用于绘制的坐标与角度。
     * @param orbitalCount 总览粒子数。
     * @param orbitalDetailCount 拉近时的粒子数。
     * @param orbitalDetail 近景细节的当前占比。
     * @param opacity 整体透明度，取值范围为零到一。
     */
    function rememberFrame(id, render, orbitalCount, orbitalDetailCount, orbitalDetail, opacity) {
      const { cx, cy, radius } = render
      scene.visibleSolarFrames.set(id, {
        ...render,
        cx: (camera.a * cx + camera.c * cy + camera.e) / scene.pixelRatio,
        cy: (camera.b * cx + camera.d * cy + camera.f) / scene.pixelRatio,
        radius: (radius * Math.hypot(camera.a, camera.b)) / scene.pixelRatio,
        orbitalCount,
        orbitalDetailCount,
        orbitalDetail,
        orbitalBlend: 1,
        opacity,
      })
    }

    scene.context.globalAlpha = overviewFade
    scene.context.lineWidth = 0.9
    if (overviewFade > 0.01) {
      for (const body of foreground.slice(1)) {
        const level = weights.get(body.id)
        scene.context.strokeStyle =
          'rgba(' + (65 - 16 * level) + ',' + (85 + 6 * level) + ',' + (121 + 104 * level) + ',' + (0.23 + 0.16 * level) + ')'
        orbit(pixelX(cx * mag + shiftX), pixelY(cy * mag + shiftY), body.ring * scale, flatten, tilt)
      }
    }
    if (stage < 1) scene.context.globalAlpha = 1
    if (foreground[0].size > 0.8 && scene.context.globalAlpha > 0.01)
      drawSunHalo(pixelX(cx * mag + shiftX), pixelY(cy * mag + shiftY), foreground[0].size * scale)
    scene.context.globalAlpha = 1
    if (moon && moonReveal * planetFade > 0.01) {
      scene.context.globalAlpha = moonReveal * planetFade
      scene.context.strokeStyle = 'rgba(53,89,160,.54)'
      scene.context.setLineDash([3, 4])
      orbit(pixelX(hostX), pixelY(hostY), moon.orbitRadius * moonMag, moon.inclination, moon.orbitTilt)
      scene.context.setLineDash([])
      scene.context.globalAlpha = 1
    }

    if (scene.props.syncLighting && atSolar) {
      const selected = scene.props.satelliteId && moon ? moon : foreground.find((body) => body.id === scene.props.selected)
      const localView = selected?.isSatellite
      const yaw = localView ? moonYaw : viewYaw
      const cameraPitch = localView ? moonPitch : viewPitch
      const spin = localView ? moon.rotation : rotation
      const lunarDetails = !!(localView && scene.props.lunarDetails && moonFocus)
      const lunarExposure = localView && moon.id === 'moon' && moonFocus ? ramp(nearBlend, 0.45, 1) : 0
      const previous = lastLightView
      if (
        selected &&
        (!previous ||
          previous.id !== selected.id ||
          Math.abs(previous.pitch - scene.pitch) > 0.015 ||
          Math.abs(previous.angle - scene.angle) > 0.015 ||
          Math.abs(previous.rotation - spin) > 0.012 ||
          Math.abs(previous.yaw - yaw) > 0.009 ||
          Math.abs(previous.viewPitch - cameraPitch) > 0.009 ||
          previous.lunarDetails !== lunarDetails ||
          Math.abs(previous.lunarExposure - lunarExposure) > 0.015)
      ) {
        lastLightView = {
          id: selected.id,
          sunDirection: selected.sunDirection,
          rotation: spin,
          pitch: scene.pitch,
          angle: scene.angle,
          yaw,
          viewPitch: cameraPitch,
          lunarDetails,
          lunarExposure,
        }
        scene.emit('lighting', lastLightView)
      }
    }

    /**
     * 按天体朝向太阳的方向设置明暗。
     * 主体进入近景后增加细节，周围行星随聚焦进度逐渐让出画面。
     * @param body 当前行星投影和朝向太阳的方向。
     */
    function paintPlanet(body) {
      if (body.id === scene.props.orbitArrival?.id || body.id === departingId) return
      const isFocus = body === focus
      const opacity = isFocus ? planetFade : stage < 1 && body.id === 'sun' ? 1 : overviewFade
      if (opacity < 0.01) return
      const x = pixelX(body.x * mag + shiftX),
        y = pixelY(body.y * mag + shiftY),
        size = body.size * scale
      const render = {
        cx: x,
        cy: y,
        radius: size,
        rotation,
        pitch: scene.pitch,
        orbital: true,
        sunDirection: body.sunDirection,
        viewYaw: isFocus ? viewYaw : 0,
        viewPitch: isFocus ? viewPitch : 0,
        focusDepth: isFocus ? blend : 0,
        defocus: isFocus ? nearBlend : blend,
      }
      const detailAmount = isFocus ? smooth(clamp((size - 30) / 68)) * smooth(clamp(blend / 0.35)) : 0
      if (size < 1.8) {
        scene.context.fillStyle = bodyMap[body.id].color
        scene.context.globalAlpha = opacity
        scene.context.beginPath()
        scene.context.arc(x, y, size, 0, tau)
        scene.context.fill()
        scene.context.globalAlpha = 1
      } else drawOrbitalObject(body.id, render, overviewCount(body.id), samples.closePlanet, detailAmount, opacity)
      rememberFrame(body.id, render, overviewCount(body.id), samples.closePlanet, detailAmount, opacity)
      if (atSolar && opacity > 0.35) scene.hitTargets.push({ ...body, x, y, size })
      const emphasis = weights.get(body.id)
      if (emphasis > 0 && scene.props.pullback < 0.06 && stage > 0.9 && overviewFade > 0.05) {
        scene.context.globalAlpha =
          overviewFade *
          emphasis *
          smooth((stage - 0.9) / 0.1) *
          (1 - smooth(scene.props.pullback / 0.06)) *
          (1 - ramp(scene.proportion, 0.38, 0.72))
        scene.context.strokeStyle = 'rgba(49,91,225,.62)'
        scene.context.beginPath()
        scene.context.arc(x, y, size * (body.id === 'saturn' ? 2.28 : body.id === 'uranus' ? 1.75 : 1.26) + 7, 0, tau)
        scene.context.stroke()
        scene.context.fillStyle = '#143379'
        scene.context.font = '14px sans-serif'
        if (body.id === tracked) scene.context.fillText(body.name, x + 9, y - size - 15)
        scene.context.globalAlpha = 1
      }
    }
    /**
     * 将卫星从母星周围的轨道过渡到独立近景。
     * 月球采用单独的近景采样密度，并保留月面细节开关。
     */
    function paintSatellite() {
      if (!moon || moon.id === departingId || moonReveal < 0.01) return
      const x = pixelX(moon.x),
        y = pixelY(moon.y),
        size = moon.size * moonMag
      const hostRadius = focus.size * scale
      const covered = !moonFocus && moon.depth < 0 && Math.hypot(x - pixelX(hostX), y - pixelY(hostY)) < hostRadius + size
      if (covered) {
        scene.context.save()
        scene.context.beginPath()
        scene.context.rect(0, 0, scene.width, scene.height)
        scene.context.ellipse(pixelX(hostX), pixelY(hostY), hostRadius, hostRadius * (focus.id === 'saturn' ? 0.9 : 1), 0, 0, tau)
        scene.context.clip('evenodd')
      }
      const exposure = moon.id === 'moon' && moonFocus ? ramp(nearBlend, 0.45, 1) : 0
      if (exposure) {
        // 遮住远处星光，保留月面的粒子间隙和太阳方向。
        scene.context.save()
        scene.context.globalAlpha = exposure
        scene.context.fillStyle = '#070b13'
        scene.context.beginPath()
        scene.context.arc(x, y, Math.max(0, size - 0.6), 0, tau)
        scene.context.fill()
        scene.context.restore()
      }
      const render = {
        cx: x,
        cy: y,
        radius: size,
        rotation: moon.rotation,
        pitch: scene.pitch,
        orbital: true,
        lunarExposure: exposure,
        sunDirection: moon.sunDirection,
        viewYaw: moonYaw,
        viewPitch: moonPitch,
        lunarDetails: scene.props.lunarDetails && moonFocus,
        focusDepth: nearBlend,
      }
      const detail = moonFocus ? smooth(clamp((size - 34) / 85)) * smooth(clamp(nearBlend / 0.4)) : 0
      const detailCount = moon.id === 'moon' ? samples.closeMoon : samples.closeSatellite
      drawOrbitalObject(moon.id, render, samples.moon, detailCount, detail, moonReveal)
      rememberFrame(moon.id, render, samples.moon, detailCount, detail, moonReveal)
      if (covered) scene.context.restore()
      const peak = moonReveal * planetFade
      if (peak > 0.1 && !covered) {
        scene.context.globalAlpha = peak
        scene.context.strokeStyle = 'rgba(63,93,173,.40)'
        scene.context.beginPath()
        scene.context.arc(x, y, size + 5, 0, tau)
        scene.context.stroke()
        scene.context.fillStyle = '#294684'
        scene.context.font = '13px sans-serif'
        scene.context.textAlign = 'center'
        scene.context.fillText(moon.name, x, y - size - 11)
        scene.context.textAlign = 'start'
        scene.context.globalAlpha = 1
      }
      if (!covered && moonReveal > 0.4) scene.hitTargets.push({ ...moon, x, y, size })
    }

    for (const body of foreground.filter((body) => body !== focus).sort((a, b) => a.depth - b.depth)) paintPlanet(body)
    if (moon?.depth < 0 && !moonFocus) paintSatellite()
    if (focus) paintPlanet(focus)
    if (moon && (moon.depth >= 0 || moonFocus)) paintSatellite()
    const labels = ramp(scene.proportion, 0.5, 0.95) * overviewFade * (1 - ramp(scene.props.pullback, 0, 0.08))
    if (labels > 0 && atSolar && !scene.props.focusId) drawOrbitLabels(foreground, labels)
    // 命中标签时也把提示画在星球本身。光晕不改变半径或原有点击范围。
    if (atSolar && scene.hoveredBody && !scene.props.satelliteId) {
      const hit = scene.hitTargets.find((body) => !body.label && body.id === scene.hoveredBody)
      if (hit) {
        const ctx = scene.context
        const extent = hit.size * (hit.id === 'saturn' ? 1.95 : 1.12)
        const glow = ctx.createRadialGradient(hit.x, hit.y, extent, hit.x, hit.y, extent + 13)
        glow.addColorStop(0, 'rgba(63,102,207,.17)')
        glow.addColorStop(1, 'rgba(63,102,207,0)')
        ctx.save()
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(hit.x, hit.y, extent + 13, 0, tau)
        ctx.arc(hit.x, hit.y, extent, 0, tau, true)
        ctx.fill()
        ctx.restore()
      }
    }
  }

  /**
   * 为轨道中的行星安放文字与命中区。
   * 标签位置跟随投影计算，随公转一起更新。
   * @param planets 已完成位置投影的天体列表。
   * @param alpha 当前图层的不透明度。
   */
  function drawOrbitLabels(planets, alpha) {
    scene.context.save()
    scene.context.textAlign = 'center'
    scene.context.textBaseline = 'middle'
    scene.context.font = (scene.width < 470 ? '13' : '14') + 'px sans-serif'
    const tight = scene.width < 540
    // 内行星的投影重叠，固定标签顺序使目标不会在鼠标下方移动。
    const rows = [
      [4, 2, 0, 1, 3],
      [8, 6, 5, 7],
    ]
    for (const [row, indices] of rows.entries()) {
      indices.forEach((index, col) => {
        const body = planets[index],
          active = body.id === scene.props.selected
        const x = (scene.width * (col + 0.5)) / indices.length,
          y = row ? scene.height - (tight ? 49 : 61) : tight ? 21 : 38
        const tx = clamp(body.x, 2, scene.width - 2),
          ty = clamp(body.y, 2, scene.height - 3)
        scene.context.globalAlpha = alpha * (active ? 0.95 : 0.52)
        scene.context.strokeStyle = active ? '#2d5cd6' : '#8996ad'
        scene.context.lineWidth = active ? 1.25 : 0.75
        scene.context.beginPath()
        scene.context.moveTo(x, y + (row ? -14 : 14))
        scene.context.lineTo(x, y + (row ? -23 : 23))
        scene.context.lineTo(tx, ty)
        scene.context.stroke()
        scene.context.beginPath()
        scene.context.arc(tx, ty, active ? 4 : 2, 0, tau)
        scene.context.stroke()
        scene.context.globalAlpha = alpha
        scene.context.fillStyle = active ? '#e3ebff' : '#faf9f8f2'
        scene.context.beginPath()
        traceOrbitLabel(scene.context, x, y)
        scene.context.fill()
        scene.context.fillStyle = active ? '#1745b2' : '#364766'
        scene.context.fillText(body.name, x, y)
        if (alpha > 0.18) scene.hitTargets.push({ ...body, x, y, size: 13, label: true })
      })
    }
    scene.context.restore()
  }
  return {
    /** 推进近景并更新当帧可点击区域。 */
    renderSolar,
    /** 根据轨道布局预测目标的屏幕位置。 */
    readSolarObjectFrame,
    /** 取实际画面中的位置，包含放大、遮挡和自转。 */
    readVisibleSolarObjectFrame,
  }
}
