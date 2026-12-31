import {
  NodeIdx,
  type AnchorState,
  type BumperState,
  type HazardState,
  type InputState,
  type PlatformDef,
  type Ragdoll,
  type RopeState,
  type VerletNode,
  type WindZoneDef,
} from './types';

export const GRAVITY = 1280; // px/s^2
export const AIR_DRAG = 0.9985;
export const GROUND_FRICTION = 0.86;
export const SUBSTEP_DT = 1 / 120;
export const CONSTRAINT_ITERS = 10;

function makeNode(x: number, y: number, radius: number, invMass = 1): VerletNode {
  return { x, y, oldX: x, oldY: y, radius, invMass };
}

export function createRagdoll(spawnX: number, spawnY: number): Ragdoll {
  // Spawn standing slightly above launch pad surface (spawnY is feet level)
  const footY = spawnY - 7;
  const nodes: VerletNode[] = [
    makeNode(spawnX, footY - 64, 11, 1.05), // 0 Head
    makeNode(spawnX, footY - 43, 9, 0.72), // 1 Chest (core anchor)
    makeNode(spawnX, footY - 24, 9, 0.78), // 2 Pelvis
    makeNode(spawnX - 13, footY - 36, 5, 1.35), // 3 ElbowL
    makeNode(spawnX - 22, footY - 26, 5, 1.35), // 4 HandL
    makeNode(spawnX + 13, footY - 36, 5, 1.35), // 5 ElbowR
    makeNode(spawnX + 22, footY - 26, 5, 1.35), // 6 HandR
    makeNode(spawnX - 7, footY - 12, 5.5, 1.15), // 7 KneeL
    makeNode(spawnX - 8, footY, 6, 1.1), // 8 FootL
    makeNode(spawnX + 7, footY - 12, 5.5, 1.15), // 9 KneeR
    makeNode(spawnX + 8, footY, 6, 1.1), // 10 FootR
  ];

  const dist = (a: number, b: number) =>
    Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);

  const sticks = [
    // Primary skeleton
    { a: NodeIdx.Head, b: NodeIdx.Chest, length: dist(NodeIdx.Head, NodeIdx.Chest), stiffness: 1.0 },
    { a: NodeIdx.Chest, b: NodeIdx.Pelvis, length: dist(NodeIdx.Chest, NodeIdx.Pelvis), stiffness: 1.0 },
    // Arms
    { a: NodeIdx.Chest, b: NodeIdx.ElbowL, length: 16, stiffness: 0.96 },
    { a: NodeIdx.ElbowL, b: NodeIdx.HandL, length: 15, stiffness: 0.96 },
    { a: NodeIdx.Chest, b: NodeIdx.ElbowR, length: 16, stiffness: 0.96 },
    { a: NodeIdx.ElbowR, b: NodeIdx.HandR, length: 15, stiffness: 0.96 },
    // Legs
    { a: NodeIdx.Pelvis, b: NodeIdx.KneeL, length: 17, stiffness: 0.98 },
    { a: NodeIdx.KneeL, b: NodeIdx.FootL, length: 16, stiffness: 0.98 },
    { a: NodeIdx.Pelvis, b: NodeIdx.KneeR, length: 17, stiffness: 0.98 },
    { a: NodeIdx.KneeR, b: NodeIdx.FootR, length: 16, stiffness: 0.98 },
    // Soft structural spine brace so head stays springy without folding into hips
    { a: NodeIdx.Head, b: NodeIdx.Pelvis, length: dist(NodeIdx.Head, NodeIdx.Pelvis), stiffness: 0.28 },
  ];

  // Flowing 7-node scarf anchored to Chest
  const scarf: VerletNode[] = [];
  for (let i = 0; i < 7; i++) {
    scarf.push(makeNode(spawnX - i * 8, footY - 46 + i * 1.2, 3, 1.4));
  }
  scarf[0].pinned = true;

  return {
    nodes,
    sticks,
    scarf,
    facing: 1,
    grounded: false,
    dead: false,
    stunTimer: 0,
    blinkTimer: 2.2,
    lastSpeed: 0,
  };
}

export function createInitialRope(): RopeState {
  return {
    active: false,
    anchorId: null,
    anchorX: 0,
    anchorY: 0,
    length: 0,
    minLength: 62,
    maxLength: 420,
    shootProgress: 0,
    tension: 0,
    handIdx: NodeIdx.HandR,
    creakCooldown: 0,
  };
}

export function getRagdollCenter(r: Ragdoll): { x: number; y: number; vx: number; vy: number } {
  const chest = r.nodes[NodeIdx.Chest];
  const pelvis = r.nodes[NodeIdx.Pelvis];
  const x = (chest.x + pelvis.x) * 0.5;
  const y = (chest.y + pelvis.y) * 0.5;
  const vx = ((chest.x - chest.oldX) + (pelvis.x - pelvis.oldX)) * 0.5 / SUBSTEP_DT;
  const vy = ((chest.y - chest.oldY) + (pelvis.y - pelvis.oldY)) * 0.5 / SUBSTEP_DT;
  return { x, y, vx, vy };
}

export function applyImpulseToRagdoll(r: Ragdoll, ix: number, iy: number): void {
  const scale = SUBSTEP_DT;
  for (const n of r.nodes) {
    n.oldX -= ix * scale;
    n.oldY -= iy * scale;
  }
}

export function selectBestAnchor(
  ragdoll: Ragdoll,
  anchors: AnchorState[],
  input: InputState
): AnchorState | null {
  const chest = ragdoll.nodes[NodeIdx.Chest];
  const center = getRagdollCenter(ragdoll);

  let best: AnchorState | null = null;
  let bestScore = Infinity;

  for (const a of anchors) {
    if (a.broken) continue;
    const dx = a.x - chest.x;
    const dy = a.y - chest.y;
    const dist = Math.hypot(dx, dy);
    if (dist > a.range || dist < 18) continue;

    // Default forward-biased score (rewards anchors slightly ahead & above)
    const velBias = center.vx > 80 ? -Math.min(dx, 240) * 0.48 : center.vx < -80 ? Math.min(dx, -240) * 0.3 : -Math.min(dx, 180) * 0.32;
    const aboveBias = dy < 0 ? -42 : dy * 0.35;
    let score = dist + velBias + aboveBias;

    // If user is actively aiming with the mouse cursor, gently favor anchor closest to cursor
    if (input.pointerActive) {
      const pDist = Math.hypot(a.x - input.pointerWorldX, a.y - input.pointerWorldY);
      if (pDist < 190) {
        score -= (190 - pDist) * 2.1;
      }
    }

    if (score < bestScore) {
      bestScore = score;
      best = a;
    }
  }

  return best;
}

export interface PhysicsCallbacks {
  onBumperHit: (b: BumperState, impactSpeed: number) => void;
  onHazardHit: (h: HazardState) => void;
  onRopeSnapTight: (tension: number) => void;
  onAnchorBreak: (a: AnchorState) => void;
  onPlatformLand: (x: number, y: number, impactSpeed: number) => void;
}

export function stepPhysics(
  ragdoll: Ragdoll,
  rope: RopeState,
  anchors: AnchorState[],
  platforms: PlatformDef[],
  bumpers: BumperState[],
  hazards: HazardState[],
  windZones: WindZoneDef[],
  input: InputState,
  simTime: number,
  dt: number,
  gravityScale: number,
  callbacks: PhysicsCallbacks
): void {
  const dt2 = dt * dt;

  // Update moving anchors
  for (const a of anchors) {
    const prevX = a.x;
    const prevY = a.y;
    if (a.kind === 'moving') {
      const t = Math.sin(simTime * a.moveSpeed + a.movePhase);
      a.x = a.baseX + a.moveDx * t;
      a.y = a.baseY + a.moveDy * t;
    }
    a.vx = (a.x - prevX) / dt;
    a.vy = (a.y - prevY) / dt;
    a.pulse = Math.max(0, a.pulse - dt * 5.2);

    if (a.broken) {
      a.respawnTimer -= dt;
      if (a.respawnTimer <= 0) {
        a.broken = false;
        a.attachedTimer = 0;
      }
    } else if (a.kind === 'timed' && (!rope.active || rope.anchorId !== a.id) && a.attachedTimer > 0) {
      a.attachedTimer = Math.max(0, a.attachedTimer - dt * 0.65);
    }
  }

  // Update moving/spinning hazards
  for (const h of hazards) {
    h.angle += h.spinSpeed * dt;
    if (h.moveDx !== 0 || h.moveDy !== 0) {
      const t = Math.sin(simTime * h.moveSpeed + h.movePhase);
      h.x = h.baseX + h.moveDx * t;
      h.y = h.baseY + h.moveDy * t;
    }
  }

  // Decay bumper flashes
  for (const b of bumpers) {
    b.hitFlash = Math.max(0, b.hitFlash - dt * 4.5);
  }

  // Follow active anchor if moving or break if timed
  let activeAnchor: AnchorState | null = null;
  if (rope.active && rope.anchorId) {
    activeAnchor = anchors.find((a) => a.id === rope.anchorId) ?? null;
    if (!activeAnchor || activeAnchor.broken) {
      rope.active = false;
      rope.anchorId = null;
      rope.tension = 0;
    } else {
      rope.anchorX = activeAnchor.x;
      rope.anchorY = activeAnchor.y;
      rope.shootProgress = Math.min(1, rope.shootProgress + dt * 22);

      if (activeAnchor.kind === 'timed') {
        activeAnchor.attachedTimer += dt;
        if (activeAnchor.attachedTimer >= activeAnchor.breakTime) {
          activeAnchor.broken = true;
          activeAnchor.respawnTimer = 2.8;
          rope.active = false;
          rope.anchorId = null;
          rope.tension = 0;
          callbacks.onAnchorBreak(activeAnchor);
          activeAnchor = null;
        }
      }
    }
  }

  // Determine facing direction & blink
  const chestNode = ragdoll.nodes[NodeIdx.Chest];
  const chestVx = (chestNode.x - chestNode.oldX) / dt;
  const chestVy = (chestNode.y - chestNode.oldY) / dt;
  const currentSpeed = Math.hypot(chestVx, chestVy);
  ragdoll.lastSpeed = currentSpeed;

  if (chestVx > 45) ragdoll.facing = 1;
  else if (chestVx < -45) ragdoll.facing = -1;

  ragdoll.blinkTimer -= dt;
  if (ragdoll.blinkTimer <= -0.14) {
    ragdoll.blinkTimer = 2.4 + Math.random() * 2.5;
  }

  // Determine wind force acting on center
  let windFx = 0;
  let windFy = 0;
  for (const w of windZones) {
    if (
      chestNode.x >= w.x &&
      chestNode.x <= w.x + w.w &&
      chestNode.y >= w.y &&
      chestNode.y <= w.y + w.h
    ) {
      windFx += w.forceX;
      windFy += w.forceY;
    }
  }

  // Player pump / air control forces
  const moveLeft = input.left || input.touchLeft;
  const moveRight = input.right || input.touchRight;
  const horiz = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

  let pumpAx = 0;
  let pumpAy = 0;

  if (!ragdoll.dead) {
    if (rope.active && activeAnchor) {
      // Reel in / slacken rope length smoothly
      if (input.up) {
        rope.length = Math.max(rope.minLength, rope.length - 250 * dt);
      } else if (input.down) {
        rope.length = Math.min(rope.maxLength, rope.length + 250 * dt);
      }

      // Tangential swing pump (incredibly satisfying pendulum energy control!)
      const dx = chestNode.x - rope.anchorX;
      const dy = chestNode.y - rope.anchorY;
      const dist = Math.hypot(dx, dy) || 1;
      // Tangent vector pointing roughly rightward when below anchor
      let tx = -dy / dist;
      let ty = dx / dist;
      if (tx < 0) {
        tx = -tx;
        ty = -ty;
      }

      if (horiz !== 0) {
        const pumpStrength = 980;
        pumpAx = tx * horiz * pumpStrength;
        pumpAy = ty * horiz * pumpStrength * 0.72;
      }
    } else if (!ragdoll.grounded) {
      // Gentle mid-air steering
      if (horiz !== 0) {
        pumpAx = horiz * 340;
      }
    } else {
      // Grounded walk nudge so player can hop or step off the launch ledge comfortably
      if (horiz !== 0) {
        pumpAx = horiz * 720;
      }
    }
  }

  // Integrate ragdoll Verlet nodes
  for (let i = 0; i < ragdoll.nodes.length; i++) {
    const n = ragdoll.nodes[i];
    if (n.pinned) continue;

    let vx = (n.x - n.oldX) * AIR_DRAG;
    let vy = (n.y - n.oldY) * AIR_DRAG;

    // Velocity cap prevents extreme physics blowups
    const maxStep = 28;
    const stepLen = Math.hypot(vx, vy);
    if (stepLen > maxStep) {
      const s = maxStep / stepLen;
      vx *= s;
      vy *= s;
    }

    n.oldX = n.x;
    n.oldY = n.y;

    let ax = windFx;
    let ay = GRAVITY * gravityScale + windFy;

    // Apply player control mostly to core torso nodes so limbs trail organically
    if (i === NodeIdx.Chest || i === NodeIdx.Pelvis) {
      ax += pumpAx;
      ay += pumpAy;
    } else if (i === NodeIdx.Head) {
      ax += pumpAx * 0.45;
      ay += pumpAy * 0.45;
    }

    // Subtle self-righting posture while standing on launch/finish deck or lightly alive
    if (ragdoll.grounded && !ragdoll.dead) {
      if (i === NodeIdx.Head) ay -= 520;
      if (i === NodeIdx.Chest) ay -= 210;
    }

    // While swinging, pull the free hand gently outward/forward for expressive athletic pose
    if (rope.active && !ragdoll.dead && i !== rope.handIdx) {
      if (i === NodeIdx.HandL || i === NodeIdx.HandR) {
        ax += ragdoll.facing * 260;
        ay -= 140;
      }
      if (i === NodeIdx.FootL || i === NodeIdx.FootR) {
        ax -= chestVx * 0.14;
      }
    }

    n.x += vx + ax * dt2;
    n.y += vy + ay * dt2;
  }

  // Integrate scarf physics (lightweight fluttering silk)
  const neckX = ragdoll.nodes[NodeIdx.Chest].x - ragdoll.facing * 3;
  const neckY = ragdoll.nodes[NodeIdx.Chest].y - 7;
  ragdoll.scarf[0].x = neckX;
  ragdoll.scarf[0].y = neckY;
  ragdoll.scarf[0].oldX = neckX;
  ragdoll.scarf[0].oldY = neckY;

  for (let i = 1; i < ragdoll.scarf.length; i++) {
    const s = ragdoll.scarf[i];
    const vx = (s.x - s.oldX) * 0.965;
    const vy = (s.y - s.oldY) * 0.965;
    s.oldX = s.x;
    s.oldY = s.y;
    const flutter = Math.sin(simTime * 16 + i * 1.4) * (140 + currentSpeed * 0.55);
    const breezeX = -ragdoll.facing * 95 + windFx * 0.65 + Math.cos(simTime * 9 + i) * 70;
    s.x += vx + breezeX * dt2;
    s.y += vy + (GRAVITY * 0.18 + windFy * 0.55 + flutter) * dt2;
  }

  // Constraint solver loop
  const wasGrounded = ragdoll.grounded;
  let nowGrounded = false;
  let maxImpact = 0;
  let peakTension = 0;
  let prevTension = rope.tension;

  const ropeHand = ragdoll.nodes[rope.handIdx];
  const chest = ragdoll.nodes[NodeIdx.Chest];

  for (let iter = 0; iter < CONSTRAINT_ITERS; iter++) {
    // 1. Grapple Rope constraint (unilateral: only pulls when taut!)
    if (rope.active && activeAnchor) {
      // Primary connection to gripping hand
      const hx = ropeHand.x - rope.anchorX;
      const hy = ropeHand.y - rope.anchorY;
      const hDist = Math.hypot(hx, hy) || 0.0001;
      if (hDist > rope.length) {
        const diff = (hDist - rope.length) / hDist;
        const stiffness = 0.85;
        ropeHand.x -= hx * diff * stiffness;
        ropeHand.y -= hy * diff * stiffness;
        peakTension = Math.max(peakTension, Math.min(1, (hDist - rope.length) / 6));
      }

      // Stabilizing core constraint to chest so high-G swings transfer crisp momentum into the whole ragdoll
      const chestMaxLen = rope.length + 24;
      const cx = chest.x - rope.anchorX;
      const cy = chest.y - rope.anchorY;
      const cDist = Math.hypot(cx, cy) || 0.0001;
      if (cDist > chestMaxLen) {
        const diff = (cDist - chestMaxLen) / cDist;
        chest.x -= cx * diff * 0.92;
        chest.y -= cy * diff * 0.92;
        // Slightly align hand directly along taut line toward anchor
        const nx = (chest.x - rope.anchorX) / cDist;
        const ny = (chest.y - rope.anchorY) / cDist;
        ropeHand.x = rope.anchorX + nx * Math.min(rope.length, cDist - 22);
        ropeHand.y = rope.anchorY + ny * Math.min(rope.length, cDist - 22);
        peakTension = Math.max(peakTension, Math.min(1, (cDist - chestMaxLen) / 3.5));
      }
    }

    // 2. Ragdoll bone constraints
    for (const stick of ragdoll.sticks) {
      const a = ragdoll.nodes[stick.a];
      const b = ragdoll.nodes[stick.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const invSum = a.invMass + b.invMass;
      if (invSum === 0) continue;
      const diff = ((d - stick.length) / d) * stick.stiffness;
      const corrX = dx * diff;
      const corrY = dy * diff;
      a.x += corrX * (a.invMass / invSum);
      a.y += corrY * (a.invMass / invSum);
      b.x -= corrX * (b.invMass / invSum);
      b.y -= corrY * (b.invMass / invSum);
    }

    // 3. Soft standing posture helper when grounded on start/finish deck
    if (wasGrounded && !rope.active && !ragdoll.dead && iter === 0) {
      const pelvis = ragdoll.nodes[NodeIdx.Pelvis];
      const head = ragdoll.nodes[NodeIdx.Head];
      const midFootX = (ragdoll.nodes[NodeIdx.FootL].x + ragdoll.nodes[NodeIdx.FootR].x) * 0.5;
      chest.x += (midFootX - chest.x) * 0.03;
      head.x += (chest.x - head.x) * 0.08;
      if (pelvis.y > chest.y + 8) {
        chest.y -= 0.08;
        head.y -= 0.14;
      }
    }

    // 4. Platform collision (solid AABB with circle radius)
    for (const p of platforms) {
      for (const n of ragdoll.nodes) {
        const closestX = Math.max(p.x, Math.min(n.x, p.x + p.w));
        const closestY = Math.max(p.y, Math.min(n.y, p.y + p.h));
        const dx = n.x - closestX;
        const dy = n.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < n.radius * n.radius) {
          let nx = 0;
          let ny = -1;
          let overlap = 0;

          if (distSq > 0.0001) {
            const dist = Math.sqrt(distSq);
            nx = dx / dist;
            ny = dy / dist;
            overlap = n.radius - dist;
          } else {
            // Inside rect — push out shortest axis
            const leftPen = n.x - p.x;
            const rightPen = p.x + p.w - n.x;
            const topPen = n.y - p.y;
            const botPen = p.y + p.h - n.y;
            const minPen = Math.min(leftPen, rightPen, topPen, botPen);
            if (minPen === topPen) {
              nx = 0;
              ny = -1;
              overlap = topPen + n.radius;
            } else if (minPen === botPen) {
              nx = 0;
              ny = 1;
              overlap = botPen + n.radius;
            } else if (minPen === leftPen) {
              nx = -1;
              ny = 0;
              overlap = leftPen + n.radius;
            } else {
              nx = 1;
              ny = 0;
              overlap = rightPen + n.radius;
            }
          }

          n.x += nx * overlap;
          n.y += ny * overlap;

          // Surface friction + bounce suppression
          const vx = n.x - n.oldX;
          const vy = n.y - n.oldY;
          const vn = vx * nx + vy * ny;
          if (vn < 0) {
            const impact = -vn / dt;
            if (impact > maxImpact) maxImpact = impact;
            // Tangential velocity damp
            const tx = -ny;
            const ty = nx;
            const vt = (vx * tx + vy * ty) * (ny < -0.5 ? GROUND_FRICTION : 0.92);
            const bounce = impact > 260 ? 0.22 : 0.0;
            const newVn = -vn * bounce;
            n.oldX = n.x - (tx * vt + nx * newVn);
            n.oldY = n.y - (ty * vt + ny * newVn);
          }

          if (ny < -0.65) {
            nowGrounded = true;
          }
        }
      }
    }

    // 5. Scarf chain constraints (fast, always keeps scarf attached cleanly)
    const scarfSegLen = 8.2;
    for (let i = 0; i < ragdoll.scarf.length - 1; i++) {
      const a = ragdoll.scarf[i];
      const b = ragdoll.scarf[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = (d - scarfSegLen) / d;
      if (a.pinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else {
        a.x += dx * diff * 0.35;
        a.y += dy * diff * 0.35;
        b.x -= dx * diff * 0.65;
        b.y -= dy * diff * 0.65;
      }
    }
  }

  ragdoll.grounded = nowGrounded;
  rope.tension = rope.active ? rope.tension * 0.72 + peakTension * 0.28 : 0;
  rope.creakCooldown = Math.max(0, rope.creakCooldown - dt);

  if (rope.active && peakTension > 0.62 && prevTension < 0.35 && rope.creakCooldown <= 0) {
    rope.creakCooldown = 0.26;
    callbacks.onRopeSnapTight(peakTension);
  }

  if (!wasGrounded && nowGrounded && maxImpact > 190) {
    callbacks.onPlatformLand(chest.x, ragdoll.nodes[NodeIdx.FootL].y, maxImpact);
  }

  // Bumper checks (whole body circle test against chest/pelvis/feet)
  if (!ragdoll.dead) {
    for (const b of bumpers) {
      if (b.hitFlash > 0.55) continue;
      let hitNode: VerletNode | null = null;
      let minDist = Infinity;
      for (const n of ragdoll.nodes) {
        const d = Math.hypot(n.x - b.x, n.y - b.y);
        if (d < b.r + n.radius + 4 && d < minDist) {
          minDist = d;
          hitNode = n;
        }
      }
      if (hitNode) {
        let dirX = b.dirX ?? 0;
        let dirY = b.dirY ?? 0;
        if (dirX === 0 && dirY === 0) {
          dirX = chest.x - b.x;
          dirY = chest.y - b.y;
          const len = Math.hypot(dirX, dirY) || 1;
          dirX /= len;
          dirY /= len;
          // Ensure bumpers always offer an upward kick feel
          if (dirY > -0.25) {
            dirY = -0.82;
            const norm = Math.hypot(dirX, dirY);
            dirX /= norm;
            dirY /= norm;
          }
        } else {
          const len = Math.hypot(dirX, dirY) || 1;
          dirX /= len;
          dirY /= len;
        }

        const speed = b.power;
        for (const n of ragdoll.nodes) {
          n.x += dirX * 8;
          n.y += dirY * 8;
          n.oldX = n.x - dirX * speed * dt;
          n.oldY = n.y - dirY * speed * dt;
        }
        // Release grapple smoothly if slammed into a bumper from underneath
        if (rope.active && rope.tension < 0.2) {
          // Keep rope if swinging intentionally, otherwise let them soar
        }
        b.hitFlash = 1;
        callbacks.onBumperHit(b, speed);
      }
    }

    // Hazard checks (spinning iron pinwheels)
    for (const h of hazards) {
      let struck = false;
      const hitRadius = h.r * 0.82;
      for (let i = 0; i < 3; i++) {
        const n = ragdoll.nodes[i]; // Head, Chest, Pelvis fair hitbox
        if (Math.hypot(n.x - h.x, n.y - h.y) < hitRadius + n.radius) {
          struck = true;
          break;
        }
      }
      if (struck) {
        ragdoll.dead = true;
        rope.active = false;
        rope.anchorId = null;
        rope.tension = 0;
        const dx = chest.x - h.x;
        const dy = chest.y - h.y;
        const len = Math.hypot(dx, dy) || 1;
        applyImpulseToRagdoll(ragdoll, (dx / len) * 580, (dy / len) * 460 - 260);
        callbacks.onHazardHit(h);
        break;
      }
    }
  }
}
