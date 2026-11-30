# 手工打包（Windows）

`electron-builder` 在本机跑不通：它的模块收集器要 spawn 一个辅助进程，而这个项目
所处的环境对所有 `spawn` 返回 `EPERM`，任何 config 都绕不过去。下面这套流程用
文件复制 + `resedit`（纯 JS）+ `makensis`（普通控制台 exe，可直接调用）复现
`electron-builder` 本应产出的东西。

```powershell
# 1. 构建应用本体
npm run build

# 2. 装配目录树 -> .dist\Kivo-win64\
node scripts/package/stage.mjs

# 3. 编译安装包 -> .dist\Kivo-0.1.0-setup.exe
powershell -File scripts/package/build-installer.ps1

# 4. 打绿色版 -> .dist\Kivo-0.1.0-win64.zip
powershell -File scripts/package/make-portable.ps1
```

## 各步在做什么

**`stage.mjs`** —— 把 Electron 运行时、`out/` 产物、技能目录和运行时依赖拼成
一个可以直接双击运行的目录。五个容易做错的地方：

- `resources/app/node_modules` 必须是**真实文件**。`externalizeDepsPlugin()` 会把
  `dependencies` 全部外置，`out/main/index.js` 里留着裸 `require("docx")`。
  少了这些包，应用能打开，但第一次导出文档时才抛错。
- 运行时依赖清单**不手写**，由 `out/main/index.js` 里出现的裸模块说明符推导，再沿
  各包自己的 `dependencies` 递归展开。手写清单漏过一次：聊天内核
  `@earendil-works/pi-agent-core` 是用动态 `import()` 加载的，界面照常打开，一发消息
  就报 `Cannot find package ... imported from ...out\main\index.js`。
- 装配末尾会用 Node 的解析器在 `resources/app` 内部逐个解析这些说明符，解析结果
  落在 `resources/app/node_modules` 之外也算失败——否则向上找到工程自己的
  `node_modules` 会造成假通过。
- `resources/skills/` 放在 `app/` 旁边而不是里面，用户可以直接改。
- 启动器是 `electron.exe` 复制改名，它靠 `resources/app` 找代码。

**`embed-icon.cjs`** —— 用 `resedit` 往 `Kivo.exe` 写图标和版本串。`electron.exe`
本身没有产品信息，不写这一遍，Explorer、任务栏和「应用和功能」里都显示成
Electron 默认图标和空白的版本字段。改写只替换资源区字节，PE 结构不动，文件大小
不变。

这一步现在由 `stage.mjs` 自动调用（`embedIcon()`）。在此之前它只是文档里的一步，
没有任何脚本执行它——所以打出来的 exe 一直带着 Electron 的图标。

## 图标资源

| 文件 | 用途 |
|---|---|
| `build/icon.png` | 应用内标志（侧栏、空状态、启动画面）。透明底黑色字形，深色主题靠 CSS `invert(1)` 反白 |
| `build/app-icon.png` | 窗口/任务栏图标。白色圆角底板 + 同一字形，深色任务栏上不会消失 |
| `build/icon.ico` | 安装包和 exe 内嵌图标，16/24/32/48/64/128/256 七个尺寸 |

`app-icon.png` 与 `icon.ico` 都是从 `icon.png` 生成的：裁到字形边界，等比缩到
底板宽度的 60%，居中合成到 22% 圆角的白色底板上，再用 Pillow 存成多尺寸 ico。
换标志时按这个配方重做一遍，不要只替换其中一个。

**`installer.nsi`** —— 安装向导。按用户级安装（无需管理员）、可选安装目录、
开始菜单 + 桌面快捷方式、注册卸载信息、卸载时清理干净。装之前会检查是否已有
实例在运行，避免拷贝到一半锁文件失败。

## 已知限制

- 装出来的 exe **没有数字签名**，首次运行 Windows SmartScreen 会拦一次，点
  「更多信息 → 仍要运行」即可。签名需要商业证书。
- 只支持 64 位 Windows 10 1809 及以上（Electron 44 的下限）。
