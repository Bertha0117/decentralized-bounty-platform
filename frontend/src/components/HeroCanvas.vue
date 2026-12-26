<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

const canvas = ref<HTMLCanvasElement | null>(null);
let raf = 0;
let ro: ResizeObserver | null = null;
let stop = false;
let particles: { x: number; y: number; vx: number; vy: number; r: number }[] = [];
let pointer = { x: -9999, y: -9999 };
let ctx: CanvasRenderingContext2D | null = null;
let width = 0;
let height = 0;
let dpr = 1;

function resize() {
  const el = canvas.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  width = Math.max(1, rect.width);
  height = Math.max(1, rect.height);
  el.width = Math.floor(width * dpr);
  el.height = Math.floor(height * dpr);
  ctx = el.getContext("2d");
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  seed();
}

function seed() {
  const count = Math.max(24, Math.min(64, Math.floor((width * height) / 24000)));
  particles = Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.28,
    vy: (Math.random() - 0.5) * 0.28,
    r: Math.random() * 1.5 + 0.7,
  }));
}

function draw() {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  for (const p of particles) {
    if (!stop) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < -20) p.x = width + 20;
      if (p.x > width + 20) p.x = -20;
      if (p.y < -20) p.y = height + 20;
      if (p.y > height + 20) p.y = -20;
    }
    const dx = p.x - pointer.x;
    const dy = p.y - pointer.y;
    const dist = Math.hypot(dx, dy);
    if (!stop && dist < 130 && dist > 0.01) {
      p.x += (dx / dist) * 0.25;
      p.y += (dy / dist) * 0.25;
    }
  }
  for (let i = 0; i < particles.length; i += 1) {
    const a = particles[i];
    for (let j = i + 1; j < particles.length; j += 1) {
      const b = particles[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 128) {
        const alpha = (1 - d / 128) * 0.24;
        ctx.strokeStyle = "rgba(163, 230, 53, " + alpha.toFixed(3) + ")";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    const near = Math.hypot(a.x - pointer.x, a.y - pointer.y) < 170;
    ctx.beginPath();
    ctx.fillStyle = near ? "rgba(163, 230, 53, 0.95)" : "rgba(255, 255, 255, 0.55)";
    ctx.arc(a.x, a.y, near ? a.r + 0.8 : a.r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!stop) raf = requestAnimationFrame(draw);
}

function onMove(e: PointerEvent) {
  const rect = canvas.value?.getBoundingClientRect();
  if (!rect) return;
  pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

onMounted(() => {
  const el = canvas.value;
  if (!el) return;
  resize();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  stop = reduced;
  draw();
  const host = el.parentElement;
  host?.addEventListener("pointermove", onMove);
  host?.addEventListener("pointerleave", () => (pointer = { x: -9999, y: -9999 }));
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(resize);
    ro.observe(el);
  } else {
    window.addEventListener("resize", resize);
  }
});

onBeforeUnmount(() => {
  stop = true;
  cancelAnimationFrame(raf);
  ro?.disconnect();
  window.removeEventListener("resize", resize);
});
</script>

<template>
  <canvas ref="canvas" class="hero-canvas" aria-hidden="true" />
</template>

<style scoped>
.hero-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.9;
  pointer-events: none;
}
</style>
