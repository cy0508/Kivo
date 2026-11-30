import { useEffect, useRef } from "react";

/**
 * 聊天区的极光背景。
 *
 * 为什么是极光，而不是前两版
 * -------------------------
 * 前两版（canvas 粒子、canvas 网格）都要自己管 rAF 生命周期、鼠标坐标、
 * 主题切换时序，每一个都是 bug 温床——实际也确实连栽两次。极光是几个
 * 缓慢漂移的色斑，没有交互、没有 rAF 循环、没有鼠标监听。
 *
 * 和 21st.dev 原版的差异
 * ---------------------
 * 原版是 Tailwind 任意值写法（`[--aurora:...]`、`dark:[background-image:...]`、
 * `after:animate-aurora`），而本项目**没有 Tailwind 运行时**——tailwindcss
 * 只是 lab/ 的构建期依赖，src/renderer 用的是手写 CSS + themes.css 变量。
 * 照搬那些类名会全部静默失效，出来是一块空白。
 *
 * ---------------------------------------------------------------------------
 * 结构：三个独立的色斑层，不是一个背景图
 * ---------------------------------------------------------------------------
 * 这一层返工过五次，前三次栽在同一个地方：**把三团色斑画进同一张
 * background-image，然后用 background-position 去推它**。
 *
 *   - 画布大于容器 + no-repeat：推到边缘就露出空白（"空白期"）。
 *   - 画布等于容器 + repeat：格子边界处渐变对撞，出现硬接缝，看起来
 *     是几个方块在滑动（"色块运动"），不是极光。
 *
 * 只要三团光共用一个画布，就必然在"露底"和"接缝"之间二选一。所以现在
 * 每团光是一个**独立的 DOM 层**，各自有自己的渐变、尺寸和动画轨迹：
 * 因为渐变是圆的、边缘早就收进透明，平移它**永远不会露底，也永远没有接缝**。
 *
 * ---------------------------------------------------------------------------
 * 为什么动画写在 JS 里，而不是 CSS
 * ---------------------------------------------------------------------------
 * 第五次返工的教训。前四版的漂移都写成 CSS `@keyframes`，结果在这台机器上
 * 恒定静止，原因是 src/renderer/src/styles.css:147-152 的全局无障碍重置：
 *
 *     @media (prefers-reduced-motion: reduce) {
 *       *, *::before, *::after {
 *         animation-duration: 0.01ms !important;
 *         transition-duration: 0.01ms !important;
 *       }
 *     }
 *
 * 本机"减少动画"系统偏好恒为真，这条规则把所有 CSS 动画压到 0.01ms。
 * 60fps 下每帧 16ms = 每帧跨越上千个周期，alternate 来回高频平均，画面
 * 绝对静止——但 animationName、playState、currentTime 全都正常，极难反推。
 *
 * 试过给极光层单独加 `animation-duration: 60s !important` 豁免，理论上
 * 特异性 0,1,0 > 0,0,0 能压过通配符，产物里规则也确实在。但它依赖 CSS
 * 层叠的每一个环节都对上，太脆。
 *
 * 现在改用 Web Animations API：`element.animate()` 完全不在 CSS 层叠的
 * 管辖范围内，`prefers-reduced-motion` 拿它没办法。动画对象还留在 JS 里，
 * 出问题时能直接读到 playState 和 currentTime，不用再靠猜。
 *
 * 那个全局规则本身不改：它对应用里 20 多个有起止的 UI 动画（弹窗、按钮
 * 反馈）是正确且必要的。极光是唯一的例外——几十秒走完一个来回的背景
 * 不会引起前庭不适，所以这里只把速度降到 60% 左右，而不是停掉。
 */

/**
 * 三条漂移轨迹。
 *
 * 只用 translate + scale + rotate：
 *   translate  光斑在画面里游走
 *   scale      轻微呼吸，避免看起来像一张图在平推
 *   rotate     很小的角度，让平移不显得机械
 *
 * 周期取互质的秒数（22 / 28 / 34 → 最大公约数 2，两两只共享因子 2 和 7、
 * 2 和 17、2 和 7），三层的相对位置几乎永远不会回到同一组合，所以看起来
 * 是有机的流动，而不是三块一起滑。
 *
 * alternate + ease-in-out：到端点原路返回、两端减速，循环点绝对平滑。
 *
 * ---------------------------------------------------------------------------
 * 这组数字是怎么定的（别凭感觉改小）
 * ---------------------------------------------------------------------------
 * 第一版照抄了 21st.dev 的 37/47/59 秒 + 14% 位移，结果用户连着反馈"不动"。
 * 探针读数证明动画**一直在跑**（playState=running，currentTime 正常推进），
 * 只是位移量算下来 1.5 秒走了 2.7 像素 —— 每秒不到 2 像素，肉眼绝对看不出。
 *
 * 关键换算：translate 的百分比是相对**色斑层自身尺寸**，而色斑层是 vmax
 * 撑起来的（实测约 2161 px）。所以 14% ≈ 302 px，摊在 37 秒里 = 8 px/秒。
 *
 * 人眼在低对比度的大面积渐变上，能感知到"在流动"的下限大约是 30~40 px/秒。
 * 所以周期越慢，位移幅度就必须越大，两者是反比补偿关系：
 *
 *   22 秒 × 36% ≈ 780 px  →  约 35 px/秒
 *   28 秒 × 30% ≈ 648 px  →  约 23 px/秒（中层，故意慢一点造纵深）
 *   34 秒 × 26% ≈ 562 px  →  约 17 px/秒（远景，最慢）
 *
 * 用户明确要"慢的"，所以周期没有压到 10 秒级，而是取 22~34 秒；靠把幅度
 * 从 14% 提到 26~36% 把速度补回来。**不要只调周期不调幅度**——那正是上一版
 * "看着完全静止"的原因。
 *
 * 幅度放大不会露底：色斑层是圆形径向渐变、边缘在 62~66% 处已经收进透明，
 * 层本身远大于容器，超出部分被 .chat-aurora 的 overflow: hidden 裁掉，
 * 所以无论怎么平移都没有"画布尽头"或接缝。
 *
 * ---------------------------------------------------------------------------
 * 提速只能改周期，不能加幅度
 * ---------------------------------------------------------------------------
 * 用户反馈"再快两倍"时，直觉做法是把位移也翻倍到 72%。那是错的：
 *
 *   色斑层宽 2161 px，A 层可见半径约 1080 px。右移 72% = 1556 px 后，
 *   圆心跑到 1556，可见左边缘在 1556 - 1080 = 476 px 处 —— 视口左边
 *   0~476 px 这一条就**没有光了**，会露出一条比别处暗的边，也就是之前
 *   返工过三轮的"露底"。
 *
 * 幅度 36%/30%/26% 已经是"光斑依然盖满视口"的上限，所以提速只压周期：
 * 22/28/34 秒 → 11/14/17 秒，位移不变，每秒速度自动翻倍。
 *
 * 用户又说"变化间隔再短一点"，同样只压周期，位移一个数都没动：
 * 11/14/17 秒 → 8.5/11/13.5 秒（约再快 23%）。一次往返是周期的两倍，
 * 也就是从 22/28/34 秒降到 17/22/27 秒。再往下压就不是"慢速背景"了，
 * 会开始抢正文的注意力。
 */
const DRIFTS = [
  {
    className: "chat-aurora-glow-a",
    duration: 8500,
    from: { transform: "translate3d(0%, 0%, 0) scale(1) rotate(0deg)" },
    to: { transform: "translate3d(36%, 24%, 0) scale(1.26) rotate(7deg)" },
  },
  {
    className: "chat-aurora-glow-b",
    duration: 11000,
    from: { transform: "translate3d(0%, 0%, 0) scale(1.1) rotate(0deg)" },
    to: { transform: "translate3d(-30%, 21%, 0) scale(0.84) rotate(-9deg)" },
  },
  {
    className: "chat-aurora-glow-c",
    duration: 13500,
    from: { transform: "translate3d(0%, 0%, 0) scale(0.96) rotate(0deg)" },
    to: { transform: "translate3d(-26%, -22%, 0) scale(1.3) rotate(6deg)" },
  },
] as const;

export default function AuroraBackground() {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    /*
     * 系统开了"减少动画"时放慢到原来的 60%，而不是停掉。极光是几十秒一个
     * 来回的极慢背景，不构成前庭刺激；完全静止反而会让画面看起来是"块坏
     * 掉的色斑"，因为静态下三层渐变的边界更明显。
     */
    const slow = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1.6 : 1;

    const animations: Animation[] = [];
    for (const drift of DRIFTS) {
      const el = root.querySelector<HTMLElement>(`.${drift.className}`);
      if (!el) continue;
      animations.push(
        el.animate([drift.from, drift.to], {
          duration: drift.duration * slow,
          // 端点减速。极光要的是"光在缓缓游移"，匀速平移读起来像机械滚动。
          easing: "ease-in-out",
          iterations: Infinity,
          direction: "alternate",
          // 不占 fill：动画结束后回到 CSS 的静态位置，组件卸载也不留残影。
          fill: "none",
        }),
      );
    }

    return () => {
      // 组件卸载/热更新时停掉，否则动画对象会挂在已经脱离文档的节点上。
      for (const animation of animations) animation.cancel();
    };
  }, []);

  return (
    <div className="chat-aurora" ref={rootRef} aria-hidden="true">
      <div className="chat-aurora-glow chat-aurora-glow-a" />
      <div className="chat-aurora-glow chat-aurora-glow-b" />
      <div className="chat-aurora-glow chat-aurora-glow-c" />
    </div>
  );
}
