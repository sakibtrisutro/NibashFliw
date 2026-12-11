export type DeskLayoutKind = 'home' | 'buildings' | 'tenants' | 'loans' | 'payment' | 'backup';

export interface CardBody {
  id: string;
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  tiltDeg: number;
  baseTiltDeg: number;
  depth: number; // 0..3 for subtle scale/shadow depth
  mass: number; // 1 = normal, 2.2 = heavy backup card
  dragging: boolean;
}

export interface PhysicsStepResult {
  bodies: CardBody[];
  awake: boolean;
  bumped: boolean;
}

const MAX_SPEED = 780; // px/s cap so flicks cannot fling across the desk
const SLEEP_VELOCITY_EPS = 1.6;
const SLEEP_DIST_EPS = 0.6;
const RESTITUTION = 0.2;

export function computeDeskAnchors(
  ids: string[],
  kind: DeskLayoutKind,
  deskWidth: number,
  cardWidth: number,
  cardHeight: number,
): CardBody[] {
  const safeWidth = Math.max(340, deskWidth);
  const gap = 24;
  const cols =
    kind === 'home'
      ? safeWidth >= 960
        ? 4
        : safeWidth >= 640
          ? 2
          : 1
      : kind === 'backup'
        ? safeWidth >= 820
          ? 2
          : 1
        : Math.max(1, Math.min(4, Math.floor((safeWidth - 32) / (cardWidth + gap))));

  const totalRowWidth = cols * cardWidth + (cols - 1) * gap;
  const startX = Math.max(16, (safeWidth - totalRowWidth) / 2);

  return ids.map((id, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);

    let ax = startX + col * (cardWidth + gap);
    let ay = 18 + row * (cardHeight + gap);
    let baseTiltDeg = 0;
    let depth = 1;
    let mass = 1;

    if (kind === 'home') {
      // Four floating cards at slightly varied depths
      depth = idx % 2 === 0 ? 1.5 : 0.8;
      ay += idx % 2 === 1 ? 10 : 0;
      baseTiltDeg = idx % 2 === 0 ? -0.7 : 0.7;
    } else if (kind === 'buildings') {
      // Loose row; slight organic tilt
      baseTiltDeg = ((idx % 3) - 1) * 0.9;
      depth = 1.1;
    } else if (kind === 'tenants') {
      // Loose pile feel with gentle natural scatter
      const scatterX = ((idx * 19) % 18) - 9;
      const scatterY = ((idx * 13) % 14) - 7;
      ax += scatterX;
      ay += scatterY;
      baseTiltDeg = (((idx * 7) % 9) - 4) * 0.55;
      depth = 1 + (idx % 3) * 0.3;
    } else if (kind === 'loans') {
      // Slightly pinned board
      baseTiltDeg = ((idx % 2) === 0 ? -0.4 : 0.4);
      mass = 1.3;
    } else if (kind === 'backup') {
      // Heavy, deliberate card
      mass = 2.4;
      baseTiltDeg = 0;
      depth = 0.6;
    }

    return {
      id,
      x: ax,
      y: ay,
      anchorX: ax,
      anchorY: ay,
      vx: 0,
      vy: 0,
      width: cardWidth,
      height: cardHeight,
      tiltDeg: baseTiltDeg,
      baseTiltDeg,
      depth,
      mass,
      dragging: false,
    };
  });
}

export function stepDeskPhysics(
  bodies: CardBody[],
  dtSec: number,
  deskWidth: number,
  deskHeight: number,
  kind: DeskLayoutKind,
): PhysicsStepResult {
  const dt = Math.min(0.032, Math.max(0.004, dtSec));
  const springK = kind === 'backup' ? 28 : kind === 'loans' ? 24 : 18;
  const damping = kind === 'backup' ? 0.72 : 0.84;

  const next = bodies.map((b) => ({ ...b }));
  let bumped = false;

  // 1. Spring toward anchor + damping + speed cap
  for (const b of next) {
    if (b.dragging) {
      b.tiltDeg = Math.max(-8, Math.min(8, b.vx * 0.015));
      continue;
    }
    const dx = b.anchorX - b.x;
    const dy = b.anchorY - b.y;
    const ax = (dx * springK) / b.mass;
    const ay = (dy * springK) / b.mass;

    b.vx = (b.vx + ax * dt) * Math.pow(damping, dt * 60);
    b.vy = (b.vy + ay * dt) * Math.pow(damping, dt * 60);

    const speed = Math.hypot(b.vx, b.vy);
    if (speed > MAX_SPEED) {
      const s = MAX_SPEED / speed;
      b.vx *= s;
      b.vy *= s;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Keep inside desk boundaries
    const maxX = Math.max(16, deskWidth - b.width - 12);
    const maxY = Math.max(16, deskHeight - b.height - 12);
    if (b.x < 8) {
      b.x = 8;
      b.vx = Math.abs(b.vx) * RESTITUTION;
    } else if (b.x > maxX) {
      b.x = maxX;
      b.vx = -Math.abs(b.vx) * RESTITUTION;
    }
    if (b.y < 8) {
      b.y = 8;
      b.vy = Math.abs(b.vy) * RESTITUTION;
    } else if (b.y > maxY) {
      b.y = maxY;
      b.vy = -Math.abs(b.vy) * RESTITUTION;
    }

    const targetTilt = b.baseTiltDeg + Math.max(-6, Math.min(6, b.vx * 0.012));
    b.tiltDeg += (targetTilt - b.tiltDeg) * 0.2;
  }

  // 2. Soft pairwise AABB bump & neighbor lean
  for (let i = 0; i < next.length; i++) {
    for (let j = i + 1; j < next.length; j++) {
      const a = next[i];
      const b = next[j];
      const cxA = a.x + a.width / 2;
      const cyA = a.y + a.height / 2;
      const cxB = b.x + b.width / 2;
      const cyB = b.y + b.height / 2;

      const overlapX = (a.width + b.width) / 2 - Math.abs(cxB - cxA);
      const overlapY = (a.height + b.height) / 2 - Math.abs(cyB - cyA);

      if (overlapX > 0 && overlapY > 0) {
        bumped = true;
        if (overlapX < overlapY) {
          const dir = cxB >= cxA ? 1 : -1;
          const push = Math.min(overlapX * 0.35, 18);
          if (!a.dragging) {
            a.x -= dir * (push / a.mass);
            a.vx -= dir * (45 / a.mass) * (1 + RESTITUTION);
          }
          if (!b.dragging) {
            b.x += dir * (push / b.mass);
            b.vx += dir * (45 / b.mass) * (1 + RESTITUTION);
          }
        } else {
          const dir = cyB >= cyA ? 1 : -1;
          const push = Math.min(overlapY * 0.35, 18);
          if (!a.dragging) {
            a.y -= dir * (push / a.mass);
            a.vy -= dir * (45 / a.mass) * (1 + RESTITUTION);
          }
          if (!b.dragging) {
            b.y += dir * (push / b.mass);
            b.vy += dir * (45 / b.mass) * (1 + RESTITUTION);
          }
        }
      }
    }
  }

  // 3. Sleep check: stop simulating once every card settles
  let awake = false;
  for (const b of next) {
    if (b.dragging) {
      awake = true;
      break;
    }
    const speed = Math.hypot(b.vx, b.vy);
    const dist = Math.hypot(b.anchorX - b.x, b.anchorY - b.y);
    if (speed > SLEEP_VELOCITY_EPS || dist > SLEEP_DIST_EPS) {
      awake = true;
      break;
    }
  }

  if (!awake) {
    for (const b of next) {
      b.x = b.anchorX;
      b.y = b.anchorY;
      b.vx = 0;
      b.vy = 0;
      b.tiltDeg = b.baseTiltDeg;
    }
  }

  return { bodies: next, awake, bumped };
}
