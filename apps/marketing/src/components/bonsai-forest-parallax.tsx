"use client";

import { useRef, type RefObject } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";

export function HeroForestParallax({
  containerRef,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end start"],
  });

  // Distinct depth planes: far horizon drifts slowly down, midground at medium speed,
  // foreground overhanging branches rise upward & subtly scale in for true 3D depth.
  const farY = useTransform(scrollYProgress, [0, 1], [0, prefersReduced ? 0 : 42]);
  const mistY = useTransform(scrollYProgress, [0, 1], [0, prefersReduced ? 0 : 62]);
  const midY = useTransform(scrollYProgress, [0, 1], [0, prefersReduced ? 0 : 96]);
  const fgY = useTransform(scrollYProgress, [0, 1], [0, prefersReduced ? 0 : -76]);
  const fgScale = useTransform(
    scrollYProgress,
    [0, 1],
    [1.06, prefersReduced ? 1.06 : 1.13],
  );

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Layer 0: Distant misty bonsai valley & receding silhouettes */}
      <motion.div
        style={{ y: farY }}
        className="absolute -inset-x-4 -top-12 -bottom-16"
      >
        <img
          src="/images/bonsai-forest-far.jpg"
          alt=""
          className="h-full w-full object-cover object-bottom opacity-90"
        />
      </motion.div>

      {/* Layer 1: Atmospheric pine mist plane drifting between far & midground */}
      <motion.div style={{ y: mistY }} className="absolute inset-0">
        <div
          className="h-full w-full"
          style={{
            background:
              "radial-gradient(64% 48% at 50% 62%, rgba(143, 212, 176, 0.11) 0%, rgba(46, 160, 106, 0.05) 48%, transparent 78%)",
          }}
        />
      </motion.div>

      {/* Layer 2: Midground twin yose-ue larch bonsai forest groves */}
      <motion.div
        style={{ y: midY }}
        className="absolute -inset-x-6 -top-16 -bottom-16"
      >
        <img
          src="/images/bonsai-forest-hero.jpg"
          alt=""
          className="animate-forest-breathe h-full w-full object-cover object-bottom opacity-95 mix-blend-lighten"
        />
      </motion.div>

      {/* Layer 3: Foreground overhanging larch branches & drifting needles */}
      <motion.div
        style={{
          y: fgY,
          scale: fgScale,
          maskImage:
            "linear-gradient(180deg, rgba(0,0,0,0.4) 0%, black 18%, black 78%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(180deg, rgba(0,0,0,0.4) 0%, black 18%, black 78%, transparent 100%)",
        }}
        className="absolute -inset-x-6 -top-10 -bottom-24 hidden sm:block"
      >
        <img
          src="/images/bonsai-forest-fg.jpg"
          alt=""
          className="h-full w-full object-cover object-center opacity-82 mix-blend-lighten"
        />
      </motion.div>

      {/* Layer 4: Center legibility veil + seamless bottom dissolve into --forest */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(40% 48% at 50% 38%, rgba(18, 32, 25, 0.72) 0%, rgba(18, 32, 25, 0.28) 54%, rgba(18, 32, 25, 0.02) 100%), linear-gradient(180deg, rgba(18, 32, 25, 0.4) 0%, rgba(18, 32, 25, 0.1) 36%, rgba(18, 32, 25, 0.36) 80%, var(--forest) 100%)",
        }}
      />
    </div>
  );
}

export function DarkBandForestParallax({
  variant,
}: {
  variant: "mcp" | "footer";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  const farY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [-28, 28],
  );
  const midY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [38, -38],
  );
  const fgY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [68, -68],
  );

  const isFooter = variant === "footer";

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {/* Layer 0: Far misty bonsai horizon */}
      <motion.div
        style={{ y: farY }}
        className="absolute -inset-x-4 -inset-y-12"
      >
        <img
          src="/images/bonsai-forest-far.jpg"
          alt=""
          className={`h-full w-full object-cover object-bottom ${
            isFooter ? "opacity-65" : "opacity-55"
          }`}
        />
      </motion.div>

      {/* Layer 1: Midground misty yose-ue grove */}
      <motion.div
        style={{ y: midY }}
        className="absolute -inset-x-4 -inset-y-14"
      >
        <img
          src="/images/bonsai-forest-mist.jpg"
          alt=""
          className={`h-full w-full object-cover object-right-bottom mix-blend-lighten ${
            isFooter ? "opacity-62" : "opacity-56"
          }`}
        />
      </motion.div>

      {/* Layer 2: Foreground overhanging canopy along outer margins */}
      <motion.div
        style={{
          y: fgY,
          maskImage:
            "linear-gradient(180deg, transparent 0%, black 18%, black 80%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(180deg, transparent 0%, black 18%, black 80%, transparent 100%)",
        }}
        className="absolute -inset-x-10 -inset-y-20 hidden lg:block"
      >
        <img
          src="/images/bonsai-forest-fg.jpg"
          alt=""
          className={`h-full w-full object-cover object-center mix-blend-lighten ${
            isFooter ? "opacity-52" : "opacity-36"
          }`}
        />
      </motion.div>

      {/* Layer 3: Band-specific contrast scrim & edge blending */}
      <div
        className="absolute inset-0"
        style={{
          background: isFooter
            ? "radial-gradient(54% 58% at 50% 30%, rgba(18, 32, 25, 0.62) 0%, rgba(18, 32, 25, 0.18) 70%), linear-gradient(180deg, var(--forest) 0%, rgba(18, 32, 25, 0.34) 24%, rgba(11, 21, 16, 0.88) 88%, rgba(11, 21, 16, 1) 100%)"
            : "radial-gradient(50% 55% at 85% 15%, rgba(92, 212, 155, 0.12), transparent 70%), linear-gradient(90deg, rgba(18, 32, 25, 0.88) 0%, rgba(18, 32, 25, 0.52) 55%, rgba(18, 32, 25, 0.24) 100%), linear-gradient(180deg, var(--forest) 0%, transparent 16%, transparent 84%, var(--forest) 100%)",
        }}
      />
    </div>
  );
}

export function WashiForestParallax() {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  const backY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [-32, 32],
  );
  const frontY = useTransform(
    scrollYProgress,
    [0, 1],
    prefersReduced ? [0, 0] : [48, -48],
  );

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      style={{
        maskImage:
          "linear-gradient(180deg, transparent 0%, black 15%, black 85%, transparent 100%)",
        WebkitMaskImage:
          "linear-gradient(180deg, transparent 0%, black 15%, black 85%, transparent 100%)",
      }}
    >
      {/* Back depth plane: distant soft-focus grove moving slowly */}
      <motion.div
        style={{ y: backY }}
        className="absolute -inset-x-6 -inset-y-12"
      >
        <img
          src="/images/bonsai-forest-washi.jpg"
          alt=""
          className="forest-washi-light h-full w-full -scale-x-100 object-cover object-center opacity-32 blur-[1.5px] mix-blend-multiply"
        />
        <img
          src="/images/bonsai-forest-far.jpg"
          alt=""
          className="forest-washi-dark h-full w-full object-cover object-bottom opacity-32 mix-blend-lighten"
        />
      </motion.div>

      {/* Front depth plane: crisp watercolor bonsai forest moving opposite */}
      <motion.div
        style={{ y: frontY }}
        className="absolute -inset-x-4 -inset-y-16"
      >
        <img
          src="/images/bonsai-forest-washi.jpg"
          alt=""
          className="forest-washi-light h-full w-full object-cover object-bottom opacity-68 mix-blend-multiply"
        />
        <img
          src="/images/bonsai-forest-hero.jpg"
          alt=""
          className="forest-washi-dark h-full w-full object-cover object-bottom opacity-24 mix-blend-lighten"
        />
      </motion.div>
    </div>
  );
}
