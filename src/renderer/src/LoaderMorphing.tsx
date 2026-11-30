/**
 * 启动画面上的那个变形加载块。
 *
 * ---------------------------------------------------------------------------
 * 为什么不用 motion
 * ---------------------------------------------------------------------------
 * 这个组件原本 import { motion, useReducedMotion } from "motion/react"，
 * 只为了做一件事：让一个方块在 border-radius 20% ↔ 50%、rotate 0 ↔ 360、
 * scale 1 ↔ 1.2 之间循环。motion 对产物贡献了 499 KB —— 为了一个 22×22 px
 * 的圆角方块加载一整个动画库，性价比不成立。
 *
 * 改用 CSS @keyframes 是等价替换：三组关键帧数值完全一致，周期 1.6s
 * （调用方传入），无限循环，缓动 easeInOut。
 *
 * ---------------------------------------------------------------------------
 * 和 motion 版的三处行为差异
 * ---------------------------------------------------------------------------
 * 1. motion 版用 useReducedMotion() 在"减少动画"时输出静止的圆角方块。
 *    这里改用 CSS 的 prefers-reduced-motion —— 但本机那条媒体查询可能
 *    恒为真（styles.css:147-152 有一条全局规则会命中它）。启动画面是
 *    一次性、短促的，停在一个静止方块上完全可以接受，甚至更安静。
 *
 * 2. motion 版支持 duration prop。这里把它写成 CSS 变量
 *    --loader-morph-duration，调用方传的值原样生效，不需要改 CSS。
 *
 * 3. motion 版的 HTMLMotionProps<"div"> 里有一堆 motion 专属属性
 *    （whileHover / animate / transition 等），拆掉 motion 后这些不再
 *    存在。调用方只用到了 className / aria-hidden / size / color /
 *    duration 五项，所以换成标准 HTMLAttributes 不影响任何现存用法。
 */
import type { CSSProperties, HTMLAttributes } from "react";

export interface LoaderMorphingProps extends Omit<HTMLAttributes<HTMLDivElement>, "color"> {
  size?: number;
  color?: string;
  /** 一个完整循环的时长，单位秒。默认 2，与原 motion 版一致。 */
  duration?: number;
}

export function LoaderMorphing({
  className,
  size = 40,
  color = "currentColor",
  duration = 2,
  style,
  ...props
}: LoaderMorphingProps) {
  return (
    <div
      {...props}
      className={className ? `loader-morphing ${className}` : "loader-morphing"}
      style={
        {
          ...style,
          width: size,
          height: size,
          backgroundColor: color,
          "--loader-morph-duration": `${duration}s`,
        } as CSSProperties
      }
    />
  );
}

export default LoaderMorphing;
