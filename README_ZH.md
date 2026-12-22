# Force Light Mode

<p align="center">
  <a href="./README.md">English</a> | <strong>简体中文</strong>
</p>

一款轻量的 Chrome Manifest V3 扩展：在开启 Chrome 强制夜间模式（`chrome://flags/#enable-force-dark`）的情况下，随时将指定网站或当前标签页切回浅色模式，可选同时关闭网站自带的暗色主题。

## 效果预览

| 扩展弹窗（支持按站点记忆 / 双模式切换） | Chrome 扩展管理页 |
| :---: | :---: |
| ![Force Light Mode Popup](docs/images/popup-preview.png) | ![Chrome Extensions Card](docs/images/extensions-card.png) |

## 核心功能

- **仅关强制反色（角标 `L`）**：在页面加载最早期（`document_start`）注入 `<meta name="color-scheme" content="only light">` 与 `:root, html { color-scheme: only light !important; }`，让 Chrome 的 Auto Dark Mode 跳过该页面，避免反色闪烁并还原原本的浅色样式；关闭时无损还原页面原有的 `meta`。
- **深度浅色（角标 `L+`）**：在关闭 Chrome 强制反色的同时，自动改写同源样式表及 `<link>/<style>` 中的 `@media (prefers-color-scheme: dark / light)` 规则，并对已记忆站点在页面脚本执行前拦截 `window.matchMedia`，让自带暗色模式的网站也切回浅色（无需 `debugger` 权限，无浏览器顶部调试提示条）。
- **按域名记忆 + 单页临时开关**：支持按域名或本地 HTML 文件路径持久化记住浅色设置，也支持仅对当前标签页临时切换（关闭标签页后自动恢复）。
- **快捷键一键切换**：默认 `Alt+Shift+L` 切换当前站点，可在 `chrome://extensions/shortcuts` 自定义。
- **零外部依赖 & 中英双语界面**：纯原生 JS / CSS / HTML，内置英文与简体中文界面（跟随 Chrome 语言自动切换）。

## 安装方法

### 方式一：下载 Release 安装包（推荐）
1. 前往 [Releases](../../releases) 页面下载 `chrome-force-light-ext-v1.0.0.zip` 并解压。
2. 打开 Chrome 地址栏，访问 `chrome://extensions/`，开启右上角的 **开发者模式**。
3. 点击左上角 **加载已解压的扩展程序**，选择解压后的文件夹。

### 方式二：从源码加载
1. 克隆本仓库到本地目录。
2. 打开 `chrome://extensions/`，开启 **开发者模式**，点击 **加载已解压的扩展程序** 并选择本仓库根目录。

> **本地 HTML 文件（`file://`）提示**：如需对本地打开的 HTML 页面生效，点击本扩展的 **详情**，开启 **允许访问文件网址**。

## 工作原理

| 模式 | 适用场景 | 实现机制 |
| :--- | :--- | :--- |
| **仅关强制反色 (`bypass`)** | 网页本身为浅色，但被 Chrome `enable-force-dark` 粗暴反色导致图片/SVG/配色异常 | 动态注册 `document_start` 脚本写入 `color-scheme: only light`，并由 `MutationObserver` 防止 SPA 覆盖 `meta[name="color-scheme"]` |
| **深度浅色 (`deep`)** | 网页自身实现了 `@media (prefers-color-scheme: dark)` 或通过 `window.matchMedia` 切换暗色 | 在 `bypass` 基础上，改写同源样式表中的 `prefers-color-scheme` 媒体查询，并在 `MAIN` world 提前拦截 `window.matchMedia` |

> 说明：`chrome://` 内置页面与 Chrome 应用商店受浏览器安全策略限制，不支持扩展注入；部分跨域托管且无 CORS 头的外部样式表无法通过 `CSSOM` 读取，此时主要依赖 `color-scheme` 与 `matchMedia` 拦截。

## 目录结构

```text
.
├── manifest.json       # Chrome Manifest V3 清单
├── _locales/           # 内置中英文国际化语言包 (en / zh_CN)
├── shared.js           # 站点 key 归一化与公共常量
├── background.js       # 状态持久化、动态脚本注册、角标与快捷键处理
├── bypass-early.js     # 已记忆站点的 document_start 防闪烁注入脚本
├── matchmedia-hook.js  # 深度浅色模式的 MAIN world matchMedia 拦截脚本
├── content.js          # 实时开关、meta 备份还原、CSS 媒体查询改写
├── popup.html/css/js   # 双主题自适应控制弹窗
├── icons/              # 扩展图标 (16/32/48/128px)
└── docs/images/        # 效果图
```

## License

[MIT](./LICENSE)
