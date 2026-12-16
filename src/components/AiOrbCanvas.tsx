import React, { useEffect, useRef } from 'react';

export const AiOrbCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animationId = 0;
    let width = 360;
    let height = 360;
    let mouseX = 0;
    let mouseY = 0;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width || 360;
      height = rect.height || 360;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Generate spherical Fibonacci lattice points
    const nodeCount = 84;
    const nodes: { theta: number; phi: number; rFactor: number }[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nodeCount; i++) {
      const y = 1 - (i / (nodeCount - 1)) * 2;
      const phi = Math.acos(y);
      const theta = goldenAngle * i;
      nodes.push({ theta, phi, rFactor: 0.94 + (i % 5) * 0.025 });
    }

    const handleMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.6;
      mouseY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.6;
    };

    window.addEventListener('resize', resize);
    canvas.addEventListener('mousemove', handleMove);

    let angle = 0;
    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.34;

      // Ambient radial glow behind orb
      const grad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 1.45);
      grad.addColorStop(0, 'rgba(99, 102, 241, 0.35)');
      grad.addColorStop(0.5, 'rgba(139, 92, 246, 0.14)');
      grad.addColorStop(1, 'rgba(6, 9, 24, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Subtle orbital rings
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.24, radius * 0.42, -0.35 + mouseX * 0.3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(129, 140, 248, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.18, radius * 0.38, 0.55 + mouseY * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const rotY = angle + mouseX;
      const rotX = 0.25 + mouseY;
      const projected: { x: number; y: number; z: number }[] = [];

      for (const n of nodes) {
        const r = radius * n.rFactor;
        const x0 = r * Math.sin(n.phi) * Math.cos(n.theta);
        const y0 = r * Math.cos(n.phi);
        const z0 = r * Math.sin(n.phi) * Math.sin(n.theta);

        // Rotate Y
        const x1 = x0 * Math.cos(rotY) - z0 * Math.sin(rotY);
        const z1 = x0 * Math.sin(rotY) + z0 * Math.cos(rotY);
        // Rotate X
        const y2 = y0 * Math.cos(rotX) - z1 * Math.sin(rotX);
        const z2 = y0 * Math.sin(rotX) + z1 * Math.cos(rotX);

        projected.push({ x: cx + x1, y: cy + y2, z: z2 });
      }

      // Connect nearby neural nodes
      ctx.lineWidth = 0.8;
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dx = projected[i].x - projected[j].x;
          const dy = projected[i].y - projected[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius * 0.52) {
            const depth = (projected[i].z + projected[j].z) / (2 * radius);
            const alpha = Math.max(0.04, (0.28 + depth * 0.2) * (1 - dist / (radius * 0.52)));
            ctx.strokeStyle = `rgba(129, 140, 248, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(projected[i].x, projected[i].y);
            ctx.lineTo(projected[j].x, projected[j].y);
            ctx.stroke();
          }
        }
      }

      // Draw nodes sorted by depth
      const sorted = [...projected].sort((a, b) => a.z - b.z);
      for (const p of sorted) {
        const normZ = (p.z / radius + 1) / 2;
        const size = 1.6 + normZ * 2.4;
        ctx.fillStyle = normZ > 0.62 ? `rgba(34, 211, 238, ${0.4 + normZ * 0.55})` : `rgba(167, 139, 250, ${0.25 + normZ * 0.55})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReduced) {
        angle += 0.005;
        animationId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousemove', handleMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Interactive 3D neural startup intelligence orb"
      className="w-full h-full cursor-grab active:cursor-grabbing"
    />
  );
};
