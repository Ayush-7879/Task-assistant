import { useEffect, useRef } from "react";

// A warp-drive tunnel: stars fly out of the centre and stretch into streaks as they speed up.
// Plain canvas, no libraries. It fills its parent box, so give the parent a size and "position: relative".
//   speed    - how fast the stars travel (1 is calm, 3 is hyperspace)
//   density  - number of stars
//   color    - streak colour (any CSS colour)
//   background - fill behind the streaks; the faint repaint of it each frame makes the trails
//   trail    - 0 to 1, how long the streaks linger (higher is longer)
export function LightSpeed({
  className = "",
  speed = 1.6,
  density = 700,
  color = "#7ff0dc",
  background = "#04100d",
  trail = 0.35,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const DEPTH = 1000;

    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let stars = [];

    const spawn = (star, fresh) => {
      star.angle = Math.random() * Math.PI * 2;
      // Keep a small hole in the middle so the tunnel has an opening.
      star.radius = 0.04 + Math.random() * 1.1;
      star.z = fresh ? Math.random() * DEPTH : DEPTH;
      star.prevX = null;
      star.prevY = null;
      return star;
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const box = canvas.getBoundingClientRect();
      w = Math.max(1, box.width);
      h = Math.max(1, box.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
      stars = Array.from({ length: density }, () => spawn({}, true));
    };

    const draw = (t) => {
      const dt = Math.min(48, t - last || 16) / 16; // normalised to 60 fps
      last = t;
      const reach = Math.hypot(w, h) / 2;

      // Fading the old frame instead of clearing it leaves the trails.
      ctx.globalAlpha = 1 - trail * 0.9;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = color;
      ctx.lineCap = "round";
      const cx = w / 2;
      const cy = h / 2;

      for (const s of stars) {
        s.z -= speed * 9 * dt;
        if (s.z <= 1) {
          spawn(s, false);
          continue;
        }
        const scale = DEPTH / s.z; // 1 far away, large when close
        const x = cx + Math.cos(s.angle) * s.radius * reach * (scale - 0.9);
        const y = cy + Math.sin(s.angle) * s.radius * reach * (scale - 0.9);

        if (s.prevX !== null) {
          const near = 1 - s.z / DEPTH;
          ctx.globalAlpha = Math.min(1, 0.15 + near * 1.1);
          ctx.lineWidth = 0.4 + near * 2.2;
          ctx.beginPath();
          ctx.moveTo(s.prevX, s.prevY);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        s.prevX = x;
        s.prevY = y;

        if (x < -50 || x > w + 50 || y < -50 || y > h + 50) spawn(s, false);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    // Someone who prefers less motion gets one still frame of the tunnel instead of the animation.
    if (reduced) {
      for (let i = 0; i < 40; i++) draw(i * 16);
      cancelAnimationFrame(raf);
    } else {
      raf = requestAnimationFrame(draw);
    }

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [speed, density, color, background, trail]);

  return <canvas ref={canvasRef} className={`block h-full w-full ${className}`} aria-hidden="true" />;
}

export default LightSpeed;
