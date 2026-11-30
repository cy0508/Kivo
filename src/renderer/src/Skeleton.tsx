import { useEffect, useState } from "react";
import LoaderMorphing from "./LoaderMorphing";

/**
 * Launch screen.
 *
 * A centred mark, compact loader and a line of live status. This replaces the
 * previous block skeleton.
 *
 * Why a launch screen and not a skeleton: the first IPC round-trip here is short
 * (local files, no network), so a skeleton of the real layout would flash its
 * grey blocks for a couple of hundred milliseconds and then snap away — the eye
 * reads that as a rendering fault. A brand frame that resolves calmly reads as
 * "starting", which is what is actually happening.
 *
 * The status line advances on a timer rather than tracking real work: the steps
 * are short and unequal, so a concise activity animation is more honest than a
 * percentage the app cannot measure.
 */

const STEPS = ["正在启动本地服务…", "正在读取会话…", "正在准备工作区…"] as const;

export default function LaunchScreen() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    // Advance to the last step and stop. Cycling past it would promise progress
    // that is not happening; holding the final line is honest while it waits.
    const timer = setInterval(() => {
      setStep((s) => (s < STEPS.length - 1 ? s + 1 : s));
    }, 420);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="launch">
      <div className="launch-center">
        {/* The product mark. Same asset as the window icon, so the screen the user
            stares at while waiting is the same identity as the one on the taskbar. */}
        <img className="launch-mark" src="./icon.png" alt="" aria-hidden="true" />
        <LoaderMorphing
          className="launch-loader"
          aria-hidden="true"
          size={22}
          color="currentColor"
          duration={1.6}
        />
        <div className="launch-name">Kivo</div>
        <div className="launch-step-row" role="status" aria-live="polite" aria-atomic="true">
          <div className="launch-step">{STEPS[step]}</div>
        </div>
      </div>
    </div>
  );
}
