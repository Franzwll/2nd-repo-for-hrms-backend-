import { useEffect, useRef, useState } from "react";
import oxfordMarkWhite from "@/assets/oxford-mark-white.png";
import { cn } from "@/lib/utils";

export function Preloader({ onComplete }: { onComplete?: () => void }) {
  const [progress, setProgress] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [unmounted, setUnmounted] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const duration = 1350; // Total draw + load duration in ms
    let startTime: number | null = null;
    let rafId: number;

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);

      // Smooth ease-in-out curve (no stepped timer jumps)
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      setProgress(eased * 100);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (progress < 100) return;
    const fade = window.setTimeout(() => setLeaving(true), 180);
    const complete = window.setTimeout(() => {
      setUnmounted(true);
      onCompleteRef.current?.();
    }, 430);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(complete);
    };
  }, [progress]);

  if (unmounted) return null;

  const strokeOffset = Math.max(0, 1 - progress / 100);
  const isComplete = progress >= 100;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[9999] flex items-center justify-center bg-[#520c19] text-white transition-opacity duration-250 ease-out",
        leaving && "opacity-0 pointer-events-none"
      )}
    >
      <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8 px-6">
        {/* Logo Mark Driven at Native 60/120fps via requestAnimationFrame */}
        <div
          className={cn(
            "relative h-24 w-24 sm:h-28 sm:w-28 md:h-32 md:w-32 shrink-0 will-change-transform transition-transform duration-200",
            isComplete && "drop-shadow-[0_0_14px_rgba(212,175,55,0.45)] scale-[1.02]"
          )}
        >
          <svg
            viewBox="0 0 1000 1000"
            className="h-full w-full overflow-visible"
            role="img"
            aria-label="Oxford Suites Makati"
          >
            <defs>
              <mask id="oxford-0-to-15-mask" maskUnits="userSpaceOnUse">
                <rect x="0" y="0" width="1000" height="1000" fill="black" />
                <path
                  d="M 945 595
                     C 865 735, 725 815, 615 835
                     C 495 855, 415 850, 360 835
                     C 255 805, 235 695, 255 585
                     C 275 470, 310 385, 350 310
                     C 395 225, 445 175, 500 140
                     C 620 60, 775 20, 855 115
                     C 925 200, 910 335, 870 450
                     C 830 565, 785 625, 735 680
                     C 685 735, 640 775, 600 805
                     C 550 845, 505 880, 460 905
                     C 365 955, 255 955, 190 915
                     C 110 865, 75 775, 85 680
                     C 95 590, 120 515, 160 450
                     C 200 375, 240 310, 290 250
                     C 395 130, 515 55, 640 22"
                  fill="none"
                  stroke="white"
                  strokeWidth="50"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pathLength={1}
                  strokeDasharray={1}
                  strokeDashoffset={strokeOffset}
                />
              </mask>
            </defs>

            <image
              href={oxfordMarkWhite}
              x="0"
              y="0"
              width="1000"
              height="1000"
              preserveAspectRatio="xMidYMid meet"
              mask="url(#oxford-0-to-15-mask)"
            />
          </svg>
        </div>

        {/* Text and Progress on Right */}
        <div className="flex flex-col items-center sm:items-start text-center sm:text-left space-y-2">
          <div className="flex flex-col leading-tight font-display font-semibold uppercase tracking-[0.15em] text-2xl sm:text-3xl text-white">
            <span>Oxford Suites</span>
            <span>Makati</span>
          </div>

          <div className="h-px w-full max-w-[220px] bg-white/25 my-1" />

          <p className="text-[11px] sm:text-xs tracking-[0.22em] font-semibold text-gold uppercase">
            Preparing your workspace
          </p>

          {/* Clean Gold Progress Bar (No CSS transition conflict) */}
          <div className="mt-1 h-1.5 w-52 sm:w-60 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full bg-gold"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}