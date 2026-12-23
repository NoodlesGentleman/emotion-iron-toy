# 情绪熨斗铺

一款可以直接部署到 GitHub Pages 的静态解压小游戏。玩家按住熨斗在皱纸上拖动，把“追番破防”和“程序员日常”的小烦恼一点点熨平，最后获得一张原创治愈签。

## 功能

- 鼠标、触屏连续拖动熨烫
- 聚焦画布后按住空格自动熨平
- Web Audio 合成的蒸汽、纸张和解压提示音，无外部音频文件
- 4 张原创 SVG 治愈插画与对应情绪文案
- Three.js 按需加载的 3D 揭晓动画：卡片翻转升空、卡纸厚度、双层投影、彩纸与星屑粒子、3D 印章、柔光与鼠标视差
- 结果弹层采用左右两栏，插画完整不裁切，支持 3D 倾斜、动态反光和分段入场动画
- WebGL 不可用或开启减少动态效果时自动使用静态回退
- 完成结果弹层与 PNG 结果卡下载
- 本地记录今日已熨平数量与声音偏好
- 桌面端、平板和手机响应式布局
- 无框架、无构建步骤、无外部 CDN，直接静态托管

## 本地预览

在项目目录执行任一命令：

```powershell
python -m http.server 4173
```

或者：

```powershell
npx serve .
```

然后访问 `http://localhost:4173`。

## 发布到 GitHub Pages

### 方式一：使用仓库内的自动部署工作流

1. 在 GitHub 新建一个公开仓库，将本目录内容推送为 `main` 分支。
2. 打开仓库的 `Settings -> Pages`。
3. 在 `Build and deployment` 中将 `Source` 选择为 `GitHub Actions`。
4. 推送后，`.github/workflows/pages.yml` 会自动构建并发布。
5. 发布地址通常是 `https://你的用户名.github.io/仓库名/`。

### 方式二：直接从分支发布

1. 推送项目到 GitHub。
2. 打开 `Settings -> Pages`。
3. 在 `Build and deployment` 中选择 `Deploy from a branch`。
4. 选择 `main` 分支和 `/(root)` 目录并保存。

项目内所有资源均使用相对路径，因此部署在账号主页或仓库子路径下都可以直接运行。

## 自定义

- 修改烦恼、文案与插画对应关系：编辑 `app.js` 顶部的 `cards` 数组。
- 替换原创插画：替换 `assets/illustrations/` 中的 SVG 文件，或改成同尺寸 PNG/WebP。
- 调整配色与字体：编辑 `styles.css` 顶部的 CSS 变量。
- 调整熨烫速度与完成阈值：编辑 `app.js` 中的 `FINISH_THRESHOLD`、`ERASER_RADIUS` 和 `AUTO_SPEED`。
- 调整 3D 完成动画：编辑 `reveal-three.js` 中的相机、粒子、悬浮与扫光参数。
- Three.js 使用 MIT 许可证，许可证文本位于 `assets/vendor/THREE-LICENSE.txt`。

## 浏览器支持

建议使用近两年的 Chrome、Edge、Firefox 或 Safari。需要 JavaScript、Canvas 2D 和 Pointer Events；WebGL 用于完成动画增强，不可用时会自动降级。
