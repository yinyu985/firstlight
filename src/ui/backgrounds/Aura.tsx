import { useLayoutEffect, useRef } from "react";
import { createFrameGate } from "./frameBudget";
import "./aura.css";

interface AuraProps {
  speed: number;
  from: string;
  to: string;
  thirdColor: string;
  fourthColor: string;
}

function smooth(t: number) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

// Blend squared channels to keep the seams between unlike colors luminous.
function squaredChannels(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) ** 2);
}

// The four drifting lights and tiled glass from yinyu985's portfolio.
function createAura(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const spots = Array.from({ length: 4 }, () => ({ x: 0, y: 0, rx: 0, ry: 0, bend: 0, rowX: 0, rowY: 0 }));
  const currents = Array.from({ length: 64 }, () => Math.random() * 2 - 1);
  const canDraw = createFrameGate();
  let pixels: ImageData;
  let palette: number[][];
  let gutter = 0;
  let speed = 0;
  let time = 0;
  let last = 0;
  let frame = 0;

  function drift(t: number) {
    const step = Math.floor(t);
    const from = currents[step % currents.length];
    const to = currents[(step + 1) % currents.length];
    return from + (to - from) * smooth(t - step);
  }

  function moveSpots(squeeze: number) {
    const travel = (time * 2 * Math.PI) / 26 + 0.16 * Math.sin(0.37 * time) + 0.085 * (Math.cos(0.62 * time) - 1);
    const reach = 0.5 - 0.56 * gutter;
    for (let i = 0; i < spots.length; i++) {
      const spot = spots[i];
      const angle = travel - Math.PI * (0.25 + i / 2) + 0.3 * drift(time / 5.2 + 13.3 * i);
      const dx = Math.sin(angle);
      const dy = Math.cos(angle);
      const radius = 0.97 - 0.09 * squeeze + 0.09 * drift(time / 8 + 13.3 * i + 5);
      spot.x = 0.5 + reach * radius * dx * (1 + 0.46 * dy * dy);
      spot.y = 0.55 + 0.32 * radius * dy + 0.05 * drift(time / 7 + 13.3 * i + 9);
      spot.rx = (0.23 + 0.19 * gutter) * (1 + 0.15 * Math.sin(0.52 * time + i * 1.9));
      spot.ry = 0.32 + 0.05 * Math.cos(0.41 * time - i * 2.3);
      spot.bend = 0.48 * time + i * 1.7;
    }
  }

  function weight(spot: (typeof spots)[number], x: number) {
    const dx = (x - spot.rowX) / spot.rx;
    const falloff = 1 / (1 + dx * dx + spot.rowY);
    return falloff * falloff * falloff;
  }

  function draw() {
    const { width, height, data } = pixels;
    // Four seconds in, six out, independent of the 26-second orbit.
    const cycle = (time + 2) % 10;
    const phase = cycle < 4 ? cycle / 4 : 1 - (cycle - 4) / 6;
    const squeeze = 0.5 + 0.5 * Math.cos(Math.PI * phase);
    moveSpots(squeeze);
    const topFade = 0.43 + 0.13 * squeeze;
    const bottomFade = 0.2 + 0.12 * squeeze;
    const feather = 0.61 * gutter + 0.008;
    const [blue, green, amber, red] = palette;
    let p = 0;
    for (let row = 0; row < height; row++) {
      const y = (row + 0.5) / height;
      const vertical = smooth(y / topFade) * smooth((1 - y) / bottomFade);
      const inset = 0.24 * squeeze + 0.56 * (y - 0.62) ** 2;
      const leftFade = feather + 1.65 * gutter * Math.max(0, inset + 0.065 * Math.sin(7 * y + 0.52 * time));
      const rightFade = feather + 1.65 * gutter * Math.max(0, inset + 0.065 * Math.sin(6 * y - 0.47 * time + 2));
      for (const spot of spots) {
        spot.rowX = spot.x + 0.04 * Math.sin(7 * y + spot.bend) + 0.012 * Math.sin(13 * y - 0.7 * spot.bend);
        spot.rowY = ((y - spot.y) / spot.ry) ** 2;
      }
      for (let col = 0; col < width; col++, p += 4) {
        const x = (col + 0.5) / width;
        const b = weight(spots[0], x);
        const g = weight(spots[1], x);
        const a = weight(spots[2], x);
        const r = weight(spots[3], x);
        const total = b + g + a + r;
        for (let c = 0; c < 3; c++) {
          data[p + c] = Math.sqrt((b * blue[c] + g * green[c] + a * amber[c] + r * red[c]) / total);
        }
        const horizontal = Math.min(x / leftFade, (1 - x) / rightFade);
        const edge = vertical * Math.sqrt(smooth(horizontal));
        data[p + 3] = 255 * edge * (0.56 + 0.44 * smooth(total));
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    // Preserve the portfolio's centered column proportions without measuring bookmarks.
    const column = Math.min(0.86 * w, 0.38 * w + 246, 680);
    gutter = Math.max(0.04, Math.min(0.32, (w - column) / (2 * w)));
    const pitch = Math.max(1, Math.round(Math.min(10, Math.max(5, w / 256)) * dpr));
    const rim = Math.max(1, Math.round(pitch / 10));
    const style = canvas.parentElement!.style;
    style.setProperty("--cell", `${pitch / dpr}px`);
    style.setProperty("--rim", `${rim / dpr}px`);
    style.setProperty("--seam", `rgba(0,0,0,${Math.min(1, pitch / (10 * rim))})`);
    // One color sample per glass tile, not one per display pixel.
    canvas.width = Math.ceil((w * dpr) / pitch);
    canvas.height = Math.ceil((h * dpr) / pitch);
    pixels = ctx.createImageData(canvas.width, canvas.height);
    if (!document.hidden) draw();
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (!canDraw(now)) return;
    if (last) time += Math.min(0.06, (now - last) / 1000) * speed;
    last = now;
    draw();
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = last = 0;
  }

  function sync() {
    if (!pixels) resize();
    else if (!document.hidden) draw();
    if (document.hidden || !speed) stop();
    else if (!frame) frame = requestAnimationFrame(tick);
  }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", sync);
  return {
    update(props: AuraProps) {
      palette = [props.from, props.to, props.thirdColor, props.fourthColor].map(squaredChannels);
      speed = props.speed;
      sync();
    },
    dispose() {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", sync);
    }
  };
}

export default function Aura({ speed, from, to, thirdColor, fourthColor }: AuraProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof createAura> | null>(null);
  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node || typeof CanvasRenderingContext2D === "undefined") return;
    const ctx = node.getContext("2d");
    if (!ctx) return;
    renderer.current = createAura(node, ctx);
    return () => {
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    renderer.current?.update({ speed, from, to, thirdColor, fourthColor });
  }, [speed, from, to, thirdColor, fourthColor]);
  return (
    <div className="dynamic-background aura" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
