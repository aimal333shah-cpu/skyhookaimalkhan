import {
  NodeIdx,
  type AnchorState,
  type BumperState,
  type CheckpointState,
  type HazardState,
  type LevelDef,
  type Particle,
  type PlatformDef,
  type Ragdoll,
  type RopeState,
  type StarState,
  type TrailPoint,
  type WindZoneDef,
} from './types';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  shakeX: number;
  shakeY: number;
}

export interface RenderContextData {
  width: number;
  height: number;
  time: number;
  level: LevelDef;
  camera: CameraState;
  ragdoll: Ragdoll;
  rope: RopeState;
  anchors: AnchorState[];
  targetAnchor: AnchorState | null;
  bumpers: BumperState[];
  hazards: HazardState[];
  windZones: WindZoneDef[];
  checkpoints: CheckpointState[];
  stars: StarState[];
  particles: Particle[];
  trail: TrailPoint[];
  showAimHint: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawRidgeLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  camX: number,
  parallax: number,
  baseY: number,
  amp: number,
  period: number,
  seed: number,
  color: string,
  highlightColor?: string
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-20, h + 20);
  const step = 44;
  const pts: Array<{ x: number; y: number }> = [];
  for (let sx = -20; sx <= w + step + 20; sx += step) {
    const wx = sx + camX * parallax;
    const p1 = Math.sin(wx / period + seed) * amp;
    const p2 = Math.sin(wx / (period * 0.48) + seed * 2.3) * (amp * 0.42);
    const p3 = Math.abs(Math.sin(wx / (period * 0.27) + seed * 4.1)) * (amp * 0.25);
    // Sharper alpine crest shaping
    const ridgeY = baseY - (p1 + p2 - p3);
    pts.push({ x: sx, y: ridgeY });
    ctx.lineTo(sx, ridgeY);
  }
  ctx.lineTo(w + 20, h + 20);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  if (highlightColor) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.16;
    ctx.stroke();
  }
  ctx.restore();
}

function drawCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  tint: string,
  shadow: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Soft bottom shadow
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(0, 12, 62, 16, 0, 0, Math.PI * 2);
  ctx.ellipse(-34, 14, 34, 13, 0, 0, Math.PI * 2);
  ctx.ellipse(38, 13, 36, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bright puffs
  ctx.fillStyle = tint;
  ctx.beginPath();
  ctx.ellipse(-38, 6, 32, 18, 0, 0, Math.PI * 2);
  ctx.ellipse(-10, -8, 34, 24, 0, 0, Math.PI * 2);
  ctx.ellipse(22, -2, 30, 21, 0, 0, Math.PI * 2);
  ctx.ellipse(46, 8, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPine(ctx: CanvasRenderingContext2D, x: number, baseY: number, scale: number, tint: string): void {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);

  // Trunk
  ctx.fillStyle = '#3E2E22';
  ctx.fillRect(-3, -10, 6, 12);

  // Layered triangular boughs
  ctx.fillStyle = tint;
  for (let i = 0; i < 3; i++) {
    const ty = -10 - i * 16;
    const hw = 18 - i * 4.2;
    ctx.beginPath();
    ctx.moveTo(0, ty - 24);
    ctx.lineTo(-hw, ty);
    ctx.lineTo(hw, ty);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawBackground(ctx: CanvasRenderingContext2D, d: RenderContextData): void {
  const { width: w, height: h, level, camera, time } = d;
  const sky = level.sky;

  // Sky vertical gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sky.zenith);
  grad.addColorStop(0.55, sky.mid);
  grad.addColorStop(1, sky.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Sun disc + soft atmospheric bloom
  const sx = w * sky.sunX - camera.x * 0.015;
  const sy = h * sky.sunY - camera.y * 0.01;
  const halo = ctx.createRadialGradient(sx, sy, 14, sx, sy, Math.max(w, h) * 0.28);
  halo.addColorStop(0, sky.sunGlow);
  halo.addColorStop(0.35, 'rgba(255, 240, 210, 0.16)');
  halo.addColorStop(1, 'rgba(255, 240, 210, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  ctx.arc(sx, sy, Math.min(w, h) * 0.042, 0, Math.PI * 2);
  ctx.fillStyle = sky.sunColor;
  ctx.fill();

  // Drifting parallax clouds
  const cloudWrap = w + 380;
  for (let i = 0; i < 6; i++) {
    const baseSpeed = 6 + (i % 3) * 4;
    const rawX = i * 290 - camera.x * (0.045 + (i % 2) * 0.03) + time * baseSpeed;
    const cx = ((rawX % cloudWrap) + cloudWrap) % cloudWrap - 180;
    const cy = h * (0.14 + (i % 4) * 0.085) + Math.sin(time * 0.25 + i) * 5;
    drawCloud(ctx, cx, cy, 0.72 + (i % 3) * 0.28, sky.cloudTint, sky.cloudShadow);
  }

  // Three atmospheric alpine mountain layers
  drawRidgeLayer(ctx, w, h, camera.x, 0.08, h * 0.72, 75, 230, 1.3 + level.id * 0.7, sky.ridgeFar, sky.ambientLight);
  drawRidgeLayer(ctx, w, h, camera.x, 0.16, h * 0.81, 68, 195, 3.1 + level.id * 1.2, sky.ridgeMid, sky.ambientLight);

  // Subtle valley mist band separating mid & near peaks
  const mistGrad = ctx.createLinearGradient(0, h * 0.65, 0, h);
  mistGrad.addColorStop(0, 'rgba(255,255,255,0)');
  mistGrad.addColorStop(1, sky.mist);
  ctx.fillStyle = mistGrad;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  drawRidgeLayer(ctx, w, h, camera.x, 0.28, h * 0.91, 56, 155, 5.4 + level.id * 0.9, sky.ridgeNear);

  // Subtle distant floating sun motes
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 18; i++) {
    const mx = (((i * 197 - camera.x * 0.2 + time * (8 + (i % 4) * 3)) % (w + 40)) + (w + 40)) % (w + 40) - 20;
    const my = (((i * 113 - camera.y * 0.1 + Math.sin(time * 0.7 + i) * 20) % h) + h) % h;
    const mr = 1.1 + (i % 3) * 0.6;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlatform(ctx: CanvasRenderingContext2D, p: PlatformDef, time: number): void {
  ctx.save();

  // Main stone body
  const rockGrad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + Math.min(p.h, 280));
  rockGrad.addColorStop(0, '#5A6B78');
  rockGrad.addColorStop(0.28, '#3B4A57');
  rockGrad.addColorStop(1, '#222F3A');
  ctx.fillStyle = rockGrad;
  drawRoundedRect(ctx, p.x, p.y, p.w, p.h, 12);
  ctx.fill();

  // Subtle cliff facet shading stripes
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let fx = p.x + 18; fx < p.x + p.w; fx += 58) {
    ctx.beginPath();
    ctx.moveTo(fx, p.y);
    ctx.lineTo(fx + 26, p.y);
    ctx.lineTo(fx + 10, p.y + p.h);
    ctx.lineTo(fx - 12, p.y + p.h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(p.x + p.w - 18, p.y, 18, p.h);
  ctx.restore();

  // Dark crisp rock outline
  ctx.strokeStyle = '#18242E';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, p.x, p.y, p.w, p.h, 12);
  ctx.stroke();

  // Background pines resting behind top cap
  if (p.hasPines) {
    if (p.style === 'launch') {
      drawPine(ctx, p.x + 36, p.y + 4, 0.92, '#2B5342');
      drawPine(ctx, p.x + 68, p.y + 4, 0.68, '#386853');
    } else if (p.style === 'finish') {
      drawPine(ctx, p.x + p.w - 42, p.y + 4, 1.0, '#2B5342');
      drawPine(ctx, p.x + p.w - 78, p.y + 4, 0.72, '#386853');
    } else {
      drawPine(ctx, p.x + 28, p.y + 4, 0.76, '#2B5342');
    }
  }

  // Sunlit grass / timber top cap
  if (p.style === 'launch' || p.style === 'finish') {
    const capColor = p.style === 'finish' ? '#D6D3CB' : '#7D573A';
    const topHighlight = p.style === 'finish' ? '#F3F1EC' : '#A67853';
    ctx.fillStyle = capColor;
    drawRoundedRect(ctx, p.x - 4, p.y - 4, p.w + 8, 18, 5);
    ctx.fill();
    ctx.fillStyle = topHighlight;
    ctx.fillRect(p.x, p.y - 3, p.w, 6);
    ctx.strokeStyle = '#18242E';
    ctx.lineWidth = 2.2;
    drawRoundedRect(ctx, p.x - 4, p.y - 4, p.w + 8, 18, 5);
    ctx.stroke();

    // Subtle wooden deck planks on launch platform
    if (p.style === 'launch') {
      ctx.strokeStyle = 'rgba(24, 36, 46, 0.35)';
      ctx.lineWidth = 1.5;
      for (let px = p.x + 26; px < p.x + p.w; px += 28) {
        ctx.beginPath();
        ctx.moveTo(px, p.y - 4);
        ctx.lineTo(px, p.y + 14);
        ctx.stroke();
      }
      // Subtle painted takeoff arrow
      ctx.fillStyle = 'rgba(255, 244, 214, 0.65)';
      const arrowX = p.x + p.w - 36;
      const arrowY = p.y - 16 + Math.sin(time * 3.2) * 2.5;
      ctx.beginPath();
      ctx.moveTo(arrowX - 10, arrowY - 4);
      ctx.lineTo(arrowX + 2, arrowY - 4);
      ctx.lineTo(arrowX + 2, arrowY - 9);
      ctx.lineTo(arrowX + 12, arrowY);
      ctx.lineTo(arrowX + 2, arrowY + 9);
      ctx.lineTo(arrowX + 2, arrowY + 4);
      ctx.lineTo(arrowX - 10, arrowY + 4);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Natural alpine mossy cap
    ctx.fillStyle = '#4B775C';
    drawRoundedRect(ctx, p.x - 3, p.y - 4, p.w + 6, 16, 6);
    ctx.fill();
    ctx.fillStyle = '#6EA07E';
    ctx.fillRect(p.x + 4, p.y - 3, p.w - 8, 5);
    ctx.strokeStyle = '#18242E';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, p.x - 3, p.y - 4, p.w + 6, 16, 6);
    ctx.stroke();
  }

  ctx.restore();
}

function drawWindZone(ctx: CanvasRenderingContext2D, w: WindZoneDef, time: number): void {
  ctx.save();
  // Faint translucent air column
  const grad = ctx.createLinearGradient(w.x, w.y + w.h, w.x, w.y);
  grad.addColorStop(0, 'rgba(235, 248, 255, 0.02)');
  grad.addColorStop(0.5, 'rgba(235, 248, 255, 0.12)');
  grad.addColorStop(1, 'rgba(235, 248, 255, 0.02)');
  ctx.fillStyle = grad;
  drawRoundedRect(ctx, w.x, w.y, w.w, w.h, 18);
  ctx.fill();

  // Animated sweeping airflow ribbons
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  const dirLen = Math.hypot(w.forceX, w.forceY) || 1;
  const nx = w.forceX / dirLen;
  const ny = w.forceY / dirLen;

  const ribbonCount = 7;
  for (let i = 0; i < ribbonCount; i++) {
    const phase = (time * 1.45 + i * 0.37) % 1;
    const rx = w.x + 28 + ((i * 53) % (w.w - 56)) + nx * phase * 24;
    const ry = w.y + w.h - phase * w.h;
    const alpha = Math.sin(phase * Math.PI) * 0.65;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(rx - nx * 28, ry - ny * 28);
    ctx.quadraticCurveTo(
      rx + Math.sin(time * 5 + i) * 10,
      ry - ny * 60,
      rx + nx * 38,
      ry + ny * 38
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawAnchor(
  ctx: CanvasRenderingContext2D,
  a: AnchorState,
  isTarget: boolean,
  isActive: boolean,
  time: number,
  showAimHint: boolean
): void {
  ctx.save();

  // Moving steel rail track drawn behind carriage
  if (a.kind === 'moving') {
    const x1 = a.baseX - a.moveDx;
    const y1 = a.baseY - a.moveDy;
    const x2 = a.baseX + a.moveDx;
    const y2 = a.baseY + a.moveDy;

    ctx.strokeStyle = 'rgba(26, 38, 50, 0.42)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(220, 232, 242, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // End rail stoppers
    ctx.fillStyle = '#2A3744';
    for (const [ex, ey] of [
      [x1, y1],
      [x2, y2],
    ]) {
      ctx.beginPath();
      ctx.arc(ex, ey, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // Subtle target lock halo when reachable
  if (showAimHint && !a.broken && (isTarget || isActive)) {
    const ringRadius = isActive ? 30 + a.pulse * 8 : 30 + Math.sin(time * 7) * 3.5;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(time * (isActive ? 1.8 : 0.9));
    ctx.strokeStyle = isActive ? '#E04A32' : 'rgba(255, 248, 224, 0.92)';
    ctx.lineWidth = isActive ? 2.6 : 2.2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Subtle range ring when targeted (very faint so screen stays airy)
  if (showAimHint && isTarget && !isActive && !a.broken) {
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.range, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.translate(a.x, a.y);
  const scale = 1 + a.pulse * 0.22;
  ctx.scale(scale, scale);

  if (a.broken) {
    // Respawning ghostly dashed outline
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  // Soft shadow disc for crisp separation against bright sky
  ctx.fillStyle = 'rgba(18, 28, 38, 0.24)';
  ctx.beginPath();
  ctx.arc(0, 4, 21, 0, Math.PI * 2);
  ctx.fill();

  // Outer brass/iron ring
  const outerFill =
    a.kind === 'timed' ? '#D97706' : a.kind === 'moving' ? '#4B6478' : '#2C3B48';
  ctx.fillStyle = outerFill;
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Sunlit inner brass collar
  const brass = isActive ? '#F59E0B' : a.kind === 'timed' ? '#FCD34D' : '#DFA83B';
  ctx.strokeStyle = brass;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
  ctx.stroke();

  // Inner clear hole showing sky or active pin
  ctx.fillStyle = isActive ? '#E04A32' : '#1E2A36';
  ctx.beginPath();
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();

  // Crisp top glint dot
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(-6, -7, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Timed anchor countdown depletion arc
  if (a.kind === 'timed' && a.attachedTimer > 0) {
    const frac = Math.max(0, 1 - a.attachedTimer / a.breakTime);
    ctx.strokeStyle = frac < 0.35 ? '#EF4444' : '#FEF3C7';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBumper(ctx: CanvasRenderingContext2D, b: BumperState): void {
  ctx.save();
  ctx.translate(b.x, b.y);
  const scale = 1 + b.hitFlash * 0.28;
  ctx.scale(scale, 1 / (1 + b.hitFlash * 0.12));

  // Expanding shock ring on hit
  if (b.hitFlash > 0.05) {
    ctx.strokeStyle = `rgba(34, 197, 94, ${b.hitFlash * 0.7})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, b.r + (1 - b.hitFlash) * 28, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Soft outer rim
  ctx.fillStyle = '#1E2A36';
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.fill();

  // Spring emerald cushion
  ctx.fillStyle = b.hitFlash > 0.2 ? '#4ADE80' : '#16A34A';
  ctx.beginPath();
  ctx.arc(0, 0, b.r - 4, 0, Math.PI * 2);
  ctx.fill();

  // Crisp inner ring
  ctx.strokeStyle = '#ECFDF5';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, b.r - 11, 0, Math.PI * 2);
  ctx.stroke();

  // Directional bounce chevron
  const dirX = b.dirX ?? 0;
  const dirY = b.dirY ?? -1;
  const ang = Math.atan2(dirY, dirX);
  ctx.rotate(ang);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, -7);
  ctx.lineTo(5, 0);
  ctx.lineTo(-4, 7);
  ctx.stroke();

  ctx.restore();
}

function drawHazard(ctx: CanvasRenderingContext2D, h: HazardState): void {
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(h.angle);

  const spikes = 8;
  const innerR = h.r * 0.62;
  const outerR = h.r * 1.04;

  // Spinning iron sawblade / pinwheel silhouette
  ctx.beginPath();
  for (let i = 0; i < spikes; i++) {
    const a1 = (i / spikes) * Math.PI * 2;
    const a2 = ((i + 0.35) / spikes) * Math.PI * 2;
    const a3 = ((i + 0.72) / spikes) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a1) * innerR, Math.sin(a1) * innerR);
    else ctx.lineTo(Math.cos(a1) * innerR, Math.sin(a1) * innerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  ctx.closePath();
  ctx.fillStyle = '#313E4B';
  ctx.fill();
  ctx.strokeStyle = '#141D26';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Vermilion warning ring on hub
  ctx.fillStyle = '#C83E2B';
  ctx.beginPath();
  ctx.arc(0, 0, h.r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#141D26';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Steel axle bolt
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.arc(0, 0, h.r * 0.16, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCheckpoint(ctx: CanvasRenderingContext2D, cp: CheckpointState, time: number): void {
  ctx.save();
  ctx.translate(cp.x, cp.y);

  // Pole
  ctx.strokeStyle = '#2A3642';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -64);
  ctx.stroke();

  // Waving pennant flag
  const wave = Math.sin(time * (cp.activated ? 8 : 3.5) + cp.x) * 4;
  ctx.fillStyle = cp.activated ? '#16A34A' : '#64748B';
  ctx.beginPath();
  ctx.moveTo(0, -62);
  ctx.quadraticCurveTo(18, -58 + wave * 0.6, 36, -52 + wave);
  ctx.lineTo(0, -40);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brass top ball
  ctx.fillStyle = cp.activated ? '#86EFAC' : '#CBD5E1';
  ctx.beginPath();
  ctx.arc(0, -66, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.restore();
}

function drawFinishFlag(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);

  // Subtle vertical luminous finish plane so player spots goal from far away
  const gateGrad = ctx.createLinearGradient(0, -320, 0, 0);
  gateGrad.addColorStop(0, 'rgba(224, 74, 50, 0)');
  gateGrad.addColorStop(0.55, 'rgba(224, 74, 50, 0.14)');
  gateGrad.addColorStop(1, 'rgba(255, 245, 225, 0.28)');
  ctx.fillStyle = gateGrad;
  ctx.fillRect(-16, -320, 32, 320);

  // Timber flagpole base plinth
  ctx.fillStyle = '#334155';
  drawRoundedRect(ctx, -16, -12, 32, 12, 3);
  ctx.fill();
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Tall sturdy flagpole
  ctx.strokeStyle = '#2B3946';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(0, -152);
  ctx.stroke();

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-1.5, -14);
  ctx.lineTo(-1.5, -148);
  ctx.stroke();

  // Waving checkered flag using segmented ribbons
  const fw = 74;
  const fh = 42;
  const cols = 4;
  const rows = 2;
  const cw = fw / cols;
  const ch = fh / rows;

  for (let c = 0; c < cols; c++) {
    const x0 = c * cw;
    const x1 = (c + 1) * cw;
    const yOff0 = Math.sin(time * 7.2 - c * 0.9) * (c * 2.1);
    const yOff1 = Math.sin(time * 7.2 - (c + 1) * 0.9) * ((c + 1) * 2.1);
    for (let r = 0; r < rows; r++) {
      const yTop0 = -148 + r * ch + yOff0;
      const yTop1 = -148 + r * ch + yOff1;
      const isDark = (c + r) % 2 === 0;
      ctx.fillStyle = isDark ? '#E04A32' : '#FFFDF8';
      ctx.beginPath();
      ctx.moveTo(x0, yTop0);
      ctx.lineTo(x1, yTop1);
      ctx.lineTo(x1, yTop1 + ch);
      ctx.lineTo(x0, yTop0 + ch);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Flag border outline
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -148);
  for (let c = 1; c <= cols; c++) {
    ctx.lineTo(c * cw, -148 + Math.sin(time * 7.2 - c * 0.9) * (c * 2.1));
  }
  for (let c = cols; c >= 0; c--) {
    ctx.lineTo(c * cw, -148 + fh + Math.sin(time * 7.2 - c * 0.9) * (c * 2.1));
  }
  ctx.closePath();
  ctx.stroke();

  // Golden finial sphere
  ctx.fillStyle = '#F2B84B';
  ctx.beginPath();
  ctx.arc(0, -156, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, s: StarState, time: number): void {
  if (s.collected && s.collectAnim <= 0) return;

  ctx.save();
  const bob = Math.sin(time * 3.1 + s.x * 0.02) * 5;
  ctx.translate(s.x, s.y + bob);

  if (s.collected) {
    const t = 1 - s.collectAnim;
    ctx.scale(1 + t * 1.1, 1 + t * 1.1);
    ctx.globalAlpha = Math.max(0, s.collectAnim);
  } else {
    // Soft golden sun aura
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
    glow.addColorStop(0, 'rgba(255, 224, 128, 0.55)');
    glow.addColorStop(1, 'rgba(255, 224, 128, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.rotate(Math.sin(time * 1.8 + s.x * 0.01) * 0.14);

  const spikes = 5;
  const outerR = 16;
  const innerR = 7.2;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = (i * Math.PI) / spikes - Math.PI / 2;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  ctx.fillStyle = '#F2B84B';
  ctx.fill();
  ctx.strokeStyle = '#6B430C';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Inner bright highlight facet
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.arc(-2.5, -3.5, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawLimb(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
  color: string
): void {
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = width + 3.6;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}

function drawRope(
  ctx: CanvasRenderingContext2D,
  rope: RopeState,
  ragdoll: Ragdoll,
  targetAnchor: AnchorState | null,
  showAimHint: boolean
): void {
  const hand = ragdoll.nodes[rope.handIdx];

  // Subtle aiming dotted sightline to candidate anchor before latching
  if (showAimHint && !rope.active && targetAnchor && !ragdoll.dead) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 250, 232, 0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.lineTo(targetAnchor.x, targetAnchor.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  if (!rope.active) return;

  // Interpolated zip endpoint for snappy launch feel
  const tipX = hand.x + (rope.anchorX - hand.x) * rope.shootProgress;
  const tipY = hand.y + (rope.anchorY - hand.y) * rope.shootProgress;

  // Slight organic slack curve when not taut
  const dist = Math.hypot(tipX - hand.x, tipY - hand.y);
  const slack = Math.max(0, (rope.length - dist) * 0.25);

  ctx.save();
  const midX = (hand.x + tipX) * 0.5;
  const midY = (hand.y + tipY) * 0.5 + slack;

  // Outer shadow outline so rope pops vividly against bright clouds & dark peaks
  ctx.strokeStyle = 'rgba(18, 28, 38, 0.85)';
  ctx.lineWidth = 5.6 - rope.tension * 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hand.x, hand.y);
  ctx.quadraticCurveTo(midX, midY, tipX, tipY);
  ctx.stroke();

  // Woven hemp cord shifting toward warm ember under peak tension
  const r = Math.round(234 + rope.tension * 21);
  const g = Math.round(215 - rope.tension * 95);
  const b = Math.round(176 - rope.tension * 115);
  ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.lineWidth = 2.8 - rope.tension * 0.4;
  ctx.beginPath();
  ctx.moveTo(hand.x, hand.y);
  ctx.quadraticCurveTo(midX, midY, tipX, tipY);
  ctx.stroke();

  // Metallic grappling claw locked at anchor
  const ang = Math.atan2(tipY - hand.y, tipX - hand.x);
  ctx.translate(tipX, tipY);
  ctx.rotate(ang);
  ctx.fillStyle = '#E2E8F0';
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(5, 0);
  ctx.lineTo(-9, -7);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-9, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawRagdoll(ctx: CanvasRenderingContext2D, r: Ragdoll): void {
  const n = r.nodes;

  // Flowing physics scarf drawn behind torso & head
  if (r.scarf.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#7E2013';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(r.scarf[0].x, r.scarf[0].y);
    for (let i = 1; i < r.scarf.length; i++) {
      ctx.lineTo(r.scarf[i].x, r.scarf[i].y);
    }
    ctx.stroke();

    ctx.strokeStyle = '#E04A32';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(r.scarf[0].x, r.scarf[0].y);
    for (let i = 1; i < r.scarf.length; i++) {
      ctx.lineTo(r.scarf[i].x, r.scarf[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Back arm & back leg (slightly darker for silhouette clarity)
  drawLimb(ctx, n[NodeIdx.Chest].x, n[NodeIdx.Chest].y, n[NodeIdx.ElbowL].x, n[NodeIdx.ElbowL].y, 6.2, '#225E66');
  drawLimb(ctx, n[NodeIdx.ElbowL].x, n[NodeIdx.ElbowL].y, n[NodeIdx.HandL].x, n[NodeIdx.HandL].y, 5.4, '#225E66');
  drawLimb(ctx, n[NodeIdx.Pelvis].x, n[NodeIdx.Pelvis].y, n[NodeIdx.KneeL].x, n[NodeIdx.KneeL].y, 7.2, '#273440');
  drawLimb(ctx, n[NodeIdx.KneeL].x, n[NodeIdx.KneeL].y, n[NodeIdx.FootL].x, n[NodeIdx.FootL].y, 6.4, '#273440');

  // Compact climber backpack
  const chest = n[NodeIdx.Chest];
  const pelvis = n[NodeIdx.Pelvis];
  const torsoAngle = Math.atan2(pelvis.y - chest.y, pelvis.x - chest.x);
  ctx.save();
  ctx.translate(chest.x, chest.y);
  ctx.rotate(torsoAngle - Math.PI / 2);
  ctx.fillStyle = '#9E6234';
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -r.facing * 12 - 4, -2, 10, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Torso (climber jacket)
  drawLimb(ctx, chest.x, chest.y, pelvis.x, pelvis.y, 14.5, '#2E7D87');

  // Front leg
  drawLimb(ctx, n[NodeIdx.Pelvis].x, n[NodeIdx.Pelvis].y, n[NodeIdx.KneeR].x, n[NodeIdx.KneeR].y, 7.6, '#364654');
  drawLimb(ctx, n[NodeIdx.KneeR].x, n[NodeIdx.KneeR].y, n[NodeIdx.FootR].x, n[NodeIdx.FootR].y, 6.8, '#364654');

  // Boots
  for (const fi of [NodeIdx.FootL, NodeIdx.FootR]) {
    ctx.fillStyle = '#6E472B';
    ctx.strokeStyle = '#15202B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(n[fi].x, n[fi].y, 5.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Front arm
  drawLimb(ctx, n[NodeIdx.Chest].x, n[NodeIdx.Chest].y, n[NodeIdx.ElbowR].x, n[NodeIdx.ElbowR].y, 6.8, '#38939E');
  drawLimb(ctx, n[NodeIdx.ElbowR].x, n[NodeIdx.ElbowR].y, n[NodeIdx.HandR].x, n[NodeIdx.HandR].y, 5.8, '#38939E');

  // Leather gloves
  for (const hi of [NodeIdx.HandL, NodeIdx.HandR]) {
    ctx.fillStyle = '#F5DEB3';
    ctx.strokeStyle = '#15202B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(n[hi].x, n[hi].y, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Head & climber helmet
  const head = n[NodeIdx.Head];
  const headAngle = Math.atan2(head.y - chest.y, head.x - chest.x) + Math.PI / 2;
  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(headAngle * 0.65);

  // Face
  ctx.fillStyle = '#F6D3B3';
  ctx.strokeStyle = '#15202B';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 11.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Warm cream alpine helmet dome
  ctx.fillStyle = '#F4EFE6';
  ctx.beginPath();
  ctx.arc(0, -1, 11.8, Math.PI * 1.04, Math.PI * 1.98);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Vermilion helmet stripe
  ctx.fillStyle = '#E04A32';
  ctx.fillRect(-10.5, -4, 21, 3.6);

  // Expressive eye facing velocity direction
  const ex = r.facing * 4.5;
  const ey = 2;
  if (r.dead) {
    ctx.strokeStyle = '#15202B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(ex - 2.5, ey - 2.5);
    ctx.lineTo(ex + 2.5, ey + 2.5);
    ctx.moveTo(ex + 2.5, ey - 2.5);
    ctx.lineTo(ex - 2.5, ey + 2.5);
    ctx.stroke();
  } else if (r.blinkTimer < 0) {
    ctx.strokeStyle = '#15202B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(ex - 2.5, ey);
    ctx.lineTo(ex + 2.5, ey);
    ctx.stroke();
  } else {
    const eyeR = r.lastSpeed > 650 ? 2.8 : 2.1;
    ctx.fillStyle = '#15202B';
    ctx.beginPath();
    ctx.arc(ex, ey, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex - 0.6, ey - 0.8, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    if (p.shape === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6 * alpha;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1.8 - alpha * 0.8), 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.shape === 'confetti') {
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
    } else if (p.shape === 'spark') {
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size * 1.4, -1.2, p.size * 2.8, 2.4);
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawTrail(ctx: CanvasRenderingContext2D, trail: TrailPoint[]): void {
  if (trail.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 1; i < trail.length; i++) {
    const prev = trail[i - 1];
    const curr = trail[i];
    const alpha = Math.max(0, curr.life) * Math.min(0.45, Math.max(0, (curr.speed - 360) / 800));
    if (alpha <= 0.01) continue;
    ctx.strokeStyle = `rgba(255, 250, 238, ${alpha})`;
    ctx.lineWidth = 4.5 * (curr.life);
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderFrame(ctx: CanvasRenderingContext2D, d: RenderContextData): void {
  const { width: w, height: h, camera, level, time } = d;

  // 1. Background parallax sky & alpine ridges
  drawBackground(ctx, d);

  // 2. World-space camera transform
  ctx.save();
  ctx.translate(w * 0.5 + camera.shakeX, h * 0.5 + camera.shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // Wind zones behind terrain/actors
  for (const wz of d.windZones) {
    drawWindZone(ctx, wz, time);
  }

  // Platforms
  for (const p of level.platforms) {
    drawPlatform(ctx, p, time);
  }

  // Checkpoints
  for (const cp of d.checkpoints) {
    drawCheckpoint(ctx, cp, time);
  }

  // Finish flag
  drawFinishFlag(ctx, level.finishX, level.finishY, time);

  // Bumpers
  for (const b of d.bumpers) {
    drawBumper(ctx, b);
  }

  // Hazards
  for (const hz of d.hazards) {
    drawHazard(ctx, hz);
  }

  // Stars
  for (const s of d.stars) {
    drawStar(ctx, s, time);
  }

  // Motion trail behind scarf during fast swings
  drawTrail(ctx, d.trail);

  // Anchors (with active/target feedback)
  for (const a of d.anchors) {
    const isActive = d.rope.active && d.rope.anchorId === a.id;
    const isTarget = !d.rope.active && d.targetAnchor?.id === a.id;
    drawAnchor(ctx, a, isTarget, isActive, time, d.showAimHint);
  }

  // Rope & aiming guide
  drawRope(ctx, d.rope, d.ragdoll, d.targetAnchor, d.showAimHint);

  // Articulated climber ragdoll
  drawRagdoll(ctx, d.ragdoll);

  // Particles & confetti
  drawParticles(ctx, d.particles);

  ctx.restore();

  // Subtle radial edge speed streaks when flying at blistering speed
  if (d.ragdoll.lastSpeed > 780) {
    const intensity = Math.min(1, (d.ragdoll.lastSpeed - 780) / 520);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 252, 242, ${intensity * 0.28})`;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + Math.sin(time * 9 + i) * 0.08;
      const r1 = Math.max(w, h) * (0.38 + ((i * 19 + time * 120) % 10) * 0.012);
      const r2 = r1 + 48 + intensity * 40;
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + Math.cos(ang) * r1, h * 0.5 + Math.sin(ang) * r1);
      ctx.lineTo(w * 0.5 + Math.cos(ang) * r2, h * 0.5 + Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }
}
