"use client";

import { useEffect, useRef } from "react";
import { ECG_COLORS, ecgBpm, ecgSample, type EcgMode } from "@/lib/ecg";
import { useReducedMotion } from "@/lib/ui/motion";

interface Props {
  mode: EcgMode;
  /** CSS height in px. */
  height?: number;
  className?: string;
}

/**
 * Sweep-style ECG monitor. Decoration only: the state is always written in words next to it,
 * so the canvas is hidden from screen readers. Under reduced motion it draws one still trace.
 */
export function Ecg({ mode, height = 120, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  const reduced = useReducedMotion();

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let w = 0;
    let h = 0;
    let x = 0;
    let lastY: number | null = null;
    let phase = 0;
    let raf = 0;
    let last = 0;
    let visible = true;

    const style = () => {
      const color = ECG_COLORS[modeRef.current] ?? ECG_COLORS.ALIVE;
      ctx.lineWidth = 2;
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
    };
    const yOf = (v: number) => h * 0.62 - v * h * 0.5;
    const pxPerSec = () => Math.max(120, w / 4.5);

    // one finished trace, for reduced motion
    const drawStill = () => {
      ctx.clearRect(0, 0, w, h);
      style();
      const m = modeRef.current;
      const perPx = ecgBpm(m) / 60 / pxPerSec();
      let p = 0;
      ctx.beginPath();
      for (let i = 0; i <= w; i++) {
        p = (p + perPx) % 1;
        const y = yOf(ecgSample(m, p, () => 0.5));
        if (i === 0) ctx.moveTo(i, y);
        else ctx.lineTo(i, y);
      }
      ctx.stroke();
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      x = 0;
      lastY = null;
      if (reduced) drawStill();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const io = new IntersectionObserver(([e]) => {
      visible = e?.isIntersecting ?? true;
    });
    io.observe(canvas);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(100, now - (last || now));
      last = now;
      if (!w || !visible || document.hidden) return;
      const m = modeRef.current;
      const pps = pxPerSec();
      const steps = Math.max(1, Math.round((dt / 1000) * pps));
      style();
      for (let i = 0; i < steps; i++) {
        phase = (phase + ecgBpm(m) / 60 / pps) % 1;
        const y = yOf(ecgSample(m, phase));
        ctx.save();
        ctx.shadowBlur = 0;
        ctx.clearRect(x + 1, 0, 18, h); // erase a gap ahead of the sweep
        ctx.restore();
        if (lastY !== null) {
          ctx.beginPath();
          ctx.moveTo(x - 1, lastY);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        lastY = y;
        x += 1;
        if (x > w) {
          x = 0;
          lastY = null;
        }
      }
    };
    if (!reduced) raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [reduced, mode]);

  return (
    <canvas
      ref={ref}
      className={className}
      style={{ width: "100%", height, display: "block" }}
      aria-hidden="true"
    />
  );
}
