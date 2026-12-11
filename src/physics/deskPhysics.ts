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
  tiltX: number; // 2.5D pitch (deg)
  tiltY: number; // 2.5D yaw (deg)
  tiltZ: number; // 2.5D roll (deg)
  baseTiltZ: number;
  depth: number; // 0..3 for subtle z-elevation
  mass: number; // 1 = normal, 2.4 = heavy backup card
  dragging: boolean;
}

export interface PhysicsStepResult {
  bodies: CardBody[];
  awake: boolean;
}

const MAX_SPEED = 760; // px/s cap so flicks cannot fling across the desk
const SLEEP_VELOCITY_EPS = 1.2;
const SLEEP_DIST_EPS = 0.5;
const RESTITUTION = 0.18;

export function computeDeskAnchors(
  ids: string[],
  kind: DeskLayoutKind,
  deskWidth: number,
  cardWidth: number,
  cardHeight: number,
): CardBody[] {
  const safeWidth = Math.max(260, deskWidth);
  const gap = 28;
  const cols =
    kind === 'home'
      ? safeWidth >= 1060
        ? 4
        : safeWidth >= 560
          ? 2
          : 1
      : kind === 'backup'
        ? safeWidth >= 820
          ? 2
          : 1
        : Math.max(1, Math.min(4, Math.floor((safeWidth - 32) / (cardWidth + gap))));
  const rowGap = cols === 1 ? 18 : gap;

  const totalRowWidth = cols * cardWidth + (cols - 1) * gap;
  const startX = Math.max(16, (safeWidth - totalRowWidth) / 2);

  return ids.map((id, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);

    let ax = startX + col * (cardWidth + gap);
    let ay = 20 + row * (cardHeight + rowGap);
    let baseTiltZ = 0;
    let depth = 1;
    let mass = 1;

    if (kind === 'home') {
      // Four large floating cards at varied depths
      depth = idx % 2 === 0 ? 1.8 : 0.9;
      ay += cols > 1 && idx % 2 === 1 ? 10 : 0;
      baseTiltZ = idx % 2 === 0 ? -0.65 : 0.65;
    } else if (kind === 'buildings') {
      const swayX = cols > 1 ? (idx % 2 === 0 ? -7 : 7) : 0;
      ax = Math.max(12, Math.min(safeWidth - cardWidth - 12, ax + swayX));
      baseTiltZ = ((idx % 3) - 1) * 1.1;
      depth = 1.2;
    } else if (kind === 'tenants') {
      // Playful left-right staggered pile without overlapping anchors
      const rowSway = row % 2 === 0 ? -12 : 12;
      const itemSway = idx % 2 === 0 ? -6 : 8;
      const scatterX = cols > 1 ? rowSway + itemSway : idx % 2 === 0 ? -10 : 10;
      const scatterY = cols > 1 ? ((idx % 3) - 1) * 7 : 0;
      ax = Math.max(10, Math.min(safeWidth - cardWidth - 10, ax + scatterX));
      ay += scatterY;
      baseTiltZ = (((idx * 7) % 9) - 4) * 0.65;
      depth = 1 + (idx % 3) * 0.4;
    } else if (kind === 'loans') {
      const swayX = idx % 2 === 0 ? -8 : 8;
      ax = Math.max(10, Math.min(safeWidth - cardWidth - 10, ax + swayX));
      baseTiltZ = idx % 2 === 0 ? -0.8 : 0.8;
      mass = 1.3;
    } else if (kind === 'backup') {
      mass = 2.4;
      baseTiltZ = 0;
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
      tiltX: 2.5,
      tiltY: 0,
      tiltZ: baseTiltZ,
      baseTiltZ,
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

  // 1. Spring toward anchor + 2.5D velocity tilt + speed cap
  for (const b of next) {
    if (b.dragging) {
      b.tiltZ = Math.max(-7, Math.min(7, b.vx * 0.012));
      b.tiltY = Math.max(-10, Math.min(10, b.vx * 0.016));
      b.tiltX = Math.max(-8, Math.min(10, 4 - b.vy * 0.014));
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

    const targetTiltZ = b.baseTiltZ + Math.max(-6, Math.min(6, b.vx * 0.01));
    const targetTiltY = Math.max(-8, Math.min(8, b.vx * 0.012));
    const targetTiltX = 2.5 + Math.max(-6, Math.min(6, -b.vy * 0.01));
    b.tiltZ += (targetTiltZ - b.tiltZ) * 0.2;
    b.tiltY += (targetTiltY - b.tiltY) * 0.2;
    b.tiltX += (targetTiltX - b.tiltX) * 0.2;
  }

  // 2. Soft pairwise AABB bump & neighbor push (allows crossed cards to glide back to their anchors)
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
        if (overlapX < overlapY) {
          // If cards are currently crossed relative to their home anchors, don't deadlock them
          if ((a.anchorX - b.anchorX) * (cxA - cxB) < 0) continue;
          const dir = cxB >= cxA ? 1 : -1;
          const push = Math.min(overlapX * 0.35, 14);
          if (!a.dragging) {
            a.x -= dir * (push / a.mass);
            a.vx -= dir * (32 / a.mass) * (1 + RESTITUTION);
          }
          if (!b.dragging) {
            b.x += dir * (push / b.mass);
            b.vx += dir * (32 / b.mass) * (1 + RESTITUTION);
          }
        } else {
          if ((a.anchorY - b.anchorY) * (cyA - cyB) < 0) continue;
          const dir = cyB >= cyA ? 1 : -1;
          const push = Math.min(overlapY * 0.35, 14);
          if (!a.dragging) {
            a.y -= dir * (push / a.mass);
            a.vy -= dir * (32 / a.mass) * (1 + RESTITUTION);
          }
          if (!b.dragging) {
            b.y += dir * (push / b.mass);
            b.vy += dir * (32 / b.mass) * (1 + RESTITUTION);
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
      b.tiltZ = b.baseTiltZ;
      b.tiltY = 0;
      b.tiltX = 2.5;
    }
  }

  return { bodies: next, awake };
}
