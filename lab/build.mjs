/**
 * 组件实验室构建脚本。
 *
 * 用法：node lab/build.mjs
 *
 * 每个候选组件是一个目录 `lab/components/<slug>/`，里面放：
 *
 *   index.html   组件页面（直接用 Tailwind 类名写，跟从 21st.dev / uiverse 复制来的一样）
 *   style.css    可选，组件自己的额外样式
 *   meta.json    可选：{ "title": "...", "source": "...", "note": "..." }
 *
 * 脚本做三件事：
 *   1. 用 Tailwind 3 扫描所有组件的 HTML/CSS，把所有用到的工具类编译成一份 CSS；
 *   2. 把这份 CSS 内联进每个组件页面（不依赖网络、不依赖 dev server）；
 *   3. 在 `lab/out/` 下生成可直接双击打开的 HTML，并生成索引页。
 *
 * 结果是一个自包含的静态文件：双击就能看，没有服务器、没有端口、没有 Vite。
 *
 * 为什么不用 Vite 跑实验室：Vite 8.3.4 的 CSS 链路在这里不触发 PostCSS
 * （`css.postcss` 传字符串、传对象、传内联插件三种写法都试过，均无效），而
 * Tailwind 用 PostCSS 直接跑是完全正常的。见 `lab/README.md`。
 *
 * 为什么不用 `tailwindcss({ config })`：传 `config` 时 Tailwind 会以配置文件
 * 里的 `content` 为准，把调用处传的 `content` 覆盖掉——扫描范围就会漏掉组件页面，
 * 结果只生成 lab.css 里那几个类。所以配置在这里整份内联，配置文件不再参与构建。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";

const here = path.dirname(fileURLToPath(import.meta.url));
const componentsDir = path.join(here, "components");
const outDir = path.join(here, "out");

/**
 * 内联的 Tailwind 主题。
 *
 * 主要是 shadcn/ui 的颜色与圆角约定：从 21st.dev 复制来的组件会直接引用
 * `bg-background`、`text-muted-foreground`、`rounded-lg` 这些，没有这一层
 * 它们会渲染成透明、无样式，看起来像“组件坏了”，其实是主题没接上。
 */
function tailwindConfig(contentGlobs) {
  return {
    content: contentGlobs,
    darkMode: "class",
    theme: {
      extend: {
        colors: {
          background: "hsl(var(--background))",
          foreground: "hsl(var(--foreground))",
          card: {
            DEFAULT: "hsl(var(--card))",
            foreground: "hsl(var(--card-foreground))",
          },
          popover: {
            DEFAULT: "hsl(var(--popover))",
            foreground: "hsl(var(--popover-foreground))",
          },
          primary: {
            DEFAULT: "hsl(var(--primary))",
            foreground: "hsl(var(--primary-foreground))",
          },
          secondary: {
            DEFAULT: "hsl(var(--secondary))",
            foreground: "hsl(var(--secondary-foreground))",
          },
          muted: {
            DEFAULT: "hsl(var(--muted))",
            foreground: "hsl(var(--muted-foreground))",
          },
          accent: {
            DEFAULT: "hsl(var(--accent))",
            foreground: "hsl(var(--accent-foreground))",
          },
          destructive: {
            DEFAULT: "hsl(var(--destructive))",
            foreground: "hsl(var(--destructive-foreground))",
          },
          border: "hsl(var(--border))",
          input: "hsl(var(--input))",
          ring: "hsl(var(--ring))",
        },
        borderRadius: {
          lg: "var(--radius)",
          md: "calc(var(--radius) - 2px)",
          sm: "calc(var(--radius) - 4px)",
        },
        keyframes: {
          "accordion-down": {
            from: { height: "0" },
            to: { height: "var(--radix-accordion-content-height)" },
          },
          "accordion-up": {
            from: { height: "var(--radix-accordion-content-height)" },
            to: { height: "0" },
          },
        },
        animation: {
          "accordion-down": "accordion-down 0.2s ease-out",
          "accordion-up": "accordion-up 0.2s ease-out",
        },
      },
    },
    plugins: [],
  };
}

/** 把目录名变成可读标题：`magnetic-button` → `Magnetic button`。 */
function titleFromSlug(slug) {
  const words = slug.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function readIfExists(file) {
  try {
    const text = await fs.readFile(file, "utf8");
    // Windows 上的编辑器（含 PowerShell 的 `-Encoding UTF8`）会写 BOM，
    // 直接 JSON.parse 会失败，所以读进来就先去掉。
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  } catch {
    return null;
  }
}

async function main() {
  let slugs;
  try {
    const entries = await fs.readdir(componentsDir, { withFileTypes: true });
    slugs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch {
    slugs = [];
  }

  if (slugs.length === 0) {
    console.log("lab/components/ 下还没有组件，先放一个再跑。");
    return;
  }

  // 扫描目标必须是「原样源码」，不能是生成后的 HTML：生成后内联了整份 CSS，
  // 再扫一遍会自我膨胀。glob 一律用正斜杠，反斜杠在 glob 里是转义符。
  const contentGlobs = [];
  const collect = async (dir) => {
    for (const name of await fs.readdir(dir)) {
      const full = path.join(dir, name);
      const stat = await fs.stat(full);
      if (stat.isDirectory()) await collect(full);
      else if (/\.(html|css)$/.test(name)) contentGlobs.push(full.replace(/\\/g, "/"));
    }
  };
  await collect(componentsDir);
  contentGlobs.push(path.join(here, "lab.css").replace(/\\/g, "/"));

  const input = `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`;
  const compiled = await postcss([
    tailwindcss(tailwindConfig(contentGlobs)),
    autoprefixer(),
  ]).process(input, { from: undefined });

  for (const warning of compiled.warnings()) console.warn(`  ! ${warning.text}`);

  const tailwindCss = compiled.css;
  const labCss = (await readIfExists(path.join(here, "lab.css"))) ?? "";

  await fs.mkdir(outDir, { recursive: true });

  console.log(`  Tailwind 编译完成：${(tailwindCss.length / 1024).toFixed(1)} KB，扫描 ${contentGlobs.length} 个文件`);

  const index = [];

  for (const slug of slugs) {
    const dir = path.join(componentsDir, slug);
    const pageFile = path.join(dir, "index.html");
    let page = await readIfExists(pageFile);
    if (page === null) {
      console.warn(`  ! ${slug} 缺少 index.html，跳过`);
      continue;
    }

    const ownCss = (await readIfExists(path.join(dir, "style.css"))) ?? "";
    let meta = {};
    const metaRaw = await readIfExists(path.join(dir, "meta.json"));
    if (metaRaw) {
      try {
        meta = JSON.parse(metaRaw);
      } catch {
        console.warn(`  ! ${slug}/meta.json 不是合法 JSON，忽略`);
      }
    }

    const title = meta.title ?? titleFromSlug(slug);
    const styleBlock = [
      `<style>/* ---- Tailwind（内联，离线可用）---- */\n${tailwindCss}</style>`,
      `<style>/* ---- lab 基础与舞台 ---- */\n${labCss}</style>`,
      ownCss ? `<style>/* ---- ${slug}/style.css ---- */\n${ownCss}</style>` : "",
    ]
      .filter(Boolean)
      .join("\n");

    // 约定：组件页面里写 `<!-- LAB_STYLE -->` 作为插入点；没写的，插在 </head> 前。
    if (page.includes("<!-- LAB_STYLE -->")) {
      page = page.replace("<!-- LAB_STYLE -->", styleBlock);
    } else {
      page = page.replace("</head>", `${styleBlock}\n</head>`);
    }

    // 深浅色切换：只在页面外壳上加 class，不动组件自身。
    const toggle = `
<script>
(function () {
  var btn = document.getElementById("lab-theme-toggle");
  if (!btn) return;
  btn.addEventListener("click", function () {
    var dark = document.documentElement.classList.toggle("dark");
    btn.textContent = dark ? "切到浅色" : "切到深色";
  });
})();
</script>`;
    page = page.replace("</body>", `${toggle}\n</body>`);

    await fs.writeFile(path.join(outDir, `${slug}.html`), page, "utf8");
    index.push({ slug, title, source: meta.source ?? "", note: meta.note ?? "" });
    console.log(`  ✓ ${slug} -> lab/out/${slug}.html`);
  }

  await fs.writeFile(path.join(outDir, "index.html"), renderIndex(index, tailwindCss, labCss), "utf8");
  console.log(`\n共 ${index.length} 个组件。打开：lab/out/index.html`);
}

function escapeHtml(text) {
  return String(text).replace(
    /[&<>"]/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch],
  );
}

function renderIndex(entries, tailwindCss, labCss) {
  const rows = entries
    .map(
      (entry) => `      <li>
        <a href="./${entry.slug}.html">${escapeHtml(entry.title)}</a>
        <div class="lab-index-meta">${escapeHtml(entry.slug)}${
          entry.source ? ` · 来源 ${escapeHtml(entry.source)}` : ""
        }</div>
        ${entry.note ? `<div class="lab-index-note">${escapeHtml(entry.note)}</div>` : ""}
      </li>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Kivo · 组件实验室</title>
    <style>${tailwindCss}</style>
    <style>${labCss}</style>
    <style>
      .lab-index { max-width: 780px; margin: 0 auto; padding: 32px 20px 64px; }
      .lab-index h1 { font-size: 20px; margin: 0 0 4px; }
      .lab-index p.lead { color: #6a737d; font-size: 13px; margin: 0 0 28px; }
      .lab-index ul { list-style: none; margin: 0; padding: 0; }
      .lab-index li { padding: 14px 0; border-bottom: 1px solid #e3e6ea; }
      .lab-index a { font-size: 15px; font-weight: 600; color: #1f2328; text-decoration: none; }
      .lab-index a:hover { text-decoration: underline; }
      .lab-index-meta { font-size: 12px; color: #8b949e; margin-top: 3px; }
      .lab-index-note { font-size: 12px; color: #6a737d; margin-top: 3px; }
      .lab-empty { color: #6a737d; font-size: 13px; }
    </style>
  </head>
  <body>
    <div class="lab-index">
      <h1>Kivo · 组件实验室</h1>
      <p class="lead">每个页面都是独立复现的候选组件。看过之后告诉我要不要接进应用。</p>
      ${
        entries.length === 0
          ? `<p class="lab-empty">还没有候选组件。把源码放到 <code>lab/components/&lt;slug&gt;/index.html</code> 后运行 <code>node lab/build.mjs</code>。</p>`
          : `<ul>\n${rows}\n      </ul>`
      }
    </div>
  </body>
</html>`;
}

await main();
