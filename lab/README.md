# 组件实验室

用来做这样一件事：从 [21st.dev](https://21st.dev/)、[uiverse.io](https://uiverse.io/)、
[aipromptreel.com](https://www.aipromptreel.com/) 这类站点挑到想要的效果后，把源码交给我，
**先在这里单独复现、看效果**，你确认之后我再接进 Kivo 应用。

这样安排的理由：直接改 `App.tsx` / `layout.css` 看效果，改坏了难回退（项目不是 git 仓库），
而且应用的样式体系会干扰你对组件本身的判断。先单独看，成本更低。

## 怎么用

```bash
npm run lab
```

然后打开 `lab/out/index.html`，里面列出全部候选组件；点进去看单个。

每个组件是一个独立 HTML 文件，**CSS 已经内联进去了**：双击就能在浏览器打开，不需要服务器、
不需要端口、不联网。页面右上角有「切到深色」，用来确认组件在深色下的表现。

## 换组件

```text
lab/components/<slug>/
├── index.html   组件页面（把源码放进来，用 Tailwind 类名写）
├── style.css    可选，组件自带的额外样式
└── meta.json    可选，元信息
```

`meta.json` 长这样，除了 `title` 都可以不写：

```json
{
  "title": "磁吸按钮",
  "source": "uiverse.io",
  "note": "悬停时按钮跟随光标轻微吸附"
}
```

改完重新跑 `npm run lab` 即可。约定：页面里写 `<!-- LAB_STYLE -->` 作为样式插入点
（不写就插在 `</head>` 前）。

## 这里的环境做了什么

- **Tailwind 3.4**，工具类在构建时编译成一份 CSS，再内联进每个页面。
- 预置了 shadcn/ui 那套 CSS 变量（`--background`、`--primary`、`--muted-foreground`…）与对应
  主题映射，见 `lab/lab.css`。21st.dev 上大量组件直接引用这些类名，不接这层会渲染成透明、
  看起来像组件坏了。
- `darkMode: "class"`，深色切换靠给 `<html>` 加 `.dark`。
- 页面外壳（标题条、舞台、备注条）样式在 `lab/lab.css`，和组件本身无关。

## 两个坑，别再踩

1. **不要把 `tailwind.config.js` 传给 `tailwindcss({ config })`。** 传了之后 Tailwind 以配置文件里
   的 `content` 为准，会覆盖调用处传入的 `content`，结果只生成 `lab.css` 里那几个类，组件页面的
   类一个都不出。配置已经整份内联在 `build.mjs` 里。
2. **`content` 里的路径要用正斜杠。** Tailwind 把每项当 glob，Windows 的反斜杠在 glob 里是转义符。

## 为什么不跑一个 Vite 版实验室

试过，放弃，原因记在这里免得以后重复走：

- Tailwind v4 + `@tailwindcss/vite`：加载 `tailwindcss-oxide.win32-x64-msvc.node` 时报
  `stream did not contain valid UTF-8`，Vite 起不来。
- Vite dev server 的 `optimizeSafeRealPathSync` 会 `execFile("net use", …)`，在这台机器的沙箱里
  直接 `spawn EPERM`（用 shim 拦掉 `net use` 后能起，但麻烦）。
- **Vite 8.3.4 不执行 PostCSS。** `css.postcss` 传配置文件路径、传 `{ plugins: [...] }` 内联插件、
  自动发现，三种写法产物都是原样 CSS、零工具类；而同一套 PostCSS 流水线在 node 里直接跑完全正常
  （15 KB，类齐全）。所以问题在 Vite 8 的 CSS 链路，不在 Tailwind 配置。

静态 HTML 方案绕开了上面全部问题，且预览体验更好（秒开、离线、可分享）。
