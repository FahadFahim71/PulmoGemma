"use client";

import React, { useEffect, useRef } from "react";

interface KineticGridProps {
  gridSize?: number;
  maxDistance?: number;
  baseColor?: string;
  activeColor?: string;
}

export default function KineticGrid({
  gridSize = 48,
  maxDistance = 240,
  baseColor = "rgba(71, 85, 105, 0.1)", // slate-600 very dim
  activeColor = "rgba(59, 130, 246, 0.65)", // blue-500 glow
}: KineticGridProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mouseRef = useRef({ x: -2000, y: -2000, active: false });
  const targetMouseRef = useRef({ x: -2000, y: -2000 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Track active status and exact mouse coordinates
    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    const handleMouseMove = (e: MouseEvent) => {
      targetMouseRef.current.x = e.clientX;
      targetMouseRef.current.y = e.clientY;
      mouseRef.current.active = true;
    };

    const handleMouseLeave = () => {
      mouseRef.current.active = false;
      targetMouseRef.current.x = -2000;
      targetMouseRef.current.y = -2000;
    };

    window.addEventListener("resize", handleResize);
    window.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseleave", handleMouseLeave);

    // Animation variables with lerped mouse tracking for smooth lag effect
    let currentMx = -2000;
    let currentMy = -2000;

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const tMx = targetMouseRef.current.x;
      const tMy = targetMouseRef.current.y;
      const mActive = mouseRef.current.active;

      // Lerp mouse coordinates to make the kinetic motion feel extremely fluid
      if (mActive) {
        if (currentMx === -2000) {
          currentMx = tMx;
          currentMy = tMy;
        } else {
          currentMx += (tMx - currentMx) * 0.12;
          currentMy += (tMy - currentMy) * 0.12;
        }
      } else {
        currentMx += (-2000 - currentMx) * 0.08;
        currentMy += (-2000 - currentMy) * 0.08;
      }

      // Draw subtle ambient glow under the cursor
      if (mActive && currentMx !== -2000) {
        const glowGrad = ctx.createRadialGradient(
          currentMx,
          currentMy,
          0,
          currentMx,
          currentMy,
          maxDistance * 1.6
        );
        glowGrad.addColorStop(0, "rgba(59, 130, 246, 0.08)"); // blue-500
        glowGrad.addColorStop(0.5, "rgba(6, 182, 212, 0.03)"); // cyan-500
        glowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 0, width, height);
      }

      const cols = Math.ceil(width / gridSize) + 1;
      const rows = Math.ceil(height / gridSize) + 1;

      // Draw the vector tick grid
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const cx = c * gridSize;
          const cy = r * gridSize;

          const dx = currentMx - cx;
          const dy = currentMy - cy;
          const dist = Math.hypot(dx, dy);

          ctx.save();
          ctx.translate(cx, cy);

          let angle = 0;
          let scale = 1;
          let thickness = 1;
          let color = baseColor;

          if (mActive && dist < maxDistance && currentMx !== -2000) {
            // Calculate direction pointing towards cursor
            angle = Math.atan2(dy, dx);
            const ratio = 1 - dist / maxDistance; // 0 to 1 as cursor gets closer

            // Kinetic transformation: scale, weight, and glow intensity based on proximity
            scale = 1 + ratio * 0.55;
            thickness = 1 + ratio * 1.6;

            // Interpolate colors smoothly from slate/gray to vibrant cyan-blue
            const rVal = Math.floor(71 + (6 - 71) * ratio); // transition toward cyan (6)
            const gVal = Math.floor(85 + (182 - 85) * ratio); // transition toward cyan (182)
            const bVal = Math.floor(105 + (212 - 105) * ratio); // transition toward cyan (212)
            const alpha = 0.1 + ratio * 0.7;
            color = `rgba(${rVal}, ${gVal}, ${bVal}, ${alpha})`;
          } else {
            // Elegant default slight angle float for organic idle grid feeling
            const time = Date.now() * 0.0006;
            angle = Math.sin(time + cx * 0.005 + cy * 0.005) * 0.15;
            scale = 0.95;
            color = "rgba(71, 85, 105, 0.06)";
          }

          ctx.rotate(angle);
          ctx.scale(scale, scale);
          ctx.strokeStyle = color;
          ctx.lineWidth = thickness;
          ctx.lineCap = "round";

          // Draw clinical diagnostic crosses (representing a surgical grid)
          ctx.beginPath();
          // Horizontal tick line
          ctx.moveTo(-6, 0);
          ctx.lineTo(6, 0);
          ctx.stroke();

          // Vertical tick line (dimmer and shorter to look like a precise medical crosshairs)
          ctx.beginPath();
          ctx.strokeStyle = color.replace(/[\d.]+\)$/, (m) => `${parseFloat(m) * 0.55})`);
          ctx.moveTo(0, -3);
          ctx.lineTo(0, 3);
          ctx.stroke();

          // Tiny center dot
          ctx.beginPath();
          ctx.arc(0, 0, 1, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();

          ctx.restore();
        }
      }

      animationFrameId = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseleave", handleMouseLeave);
      cancelAnimationFrame(animationFrameId);
    };
  }, [gridSize, maxDistance, baseColor, activeColor]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 -z-50 pointer-events-none w-screen h-screen block bg-transparent"
    />
  );
}
