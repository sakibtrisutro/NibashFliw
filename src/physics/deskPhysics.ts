export type DeskLayoutKind =
  | 'home'
  | 'buildings'
  | 'tenants'
  | 'loans'
  | 'payment'
  | 'backup'
  | 'utilities'
  | 'staff'
  | 'personal'
  | 'maintenance'
  | 'reports';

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

const MAX_SPEED = 780; // px/s cap so flicks cannot fling across the desk
const SLEEP_VELOCITY_EPS = 1.1;
const SLEEP_DIST_EPS = 0.45;
const RESTITUTION = 0.22;

export function computeResponsiveDeskMetrics(
  kind: DeskLayoutKind,
  deskWidth: number,
  requestedCardWidth: number,
  requestedCardHeight: number,
): {
  cols: number;
  gap: number;
  rowGap: number;
  cardWidth: number;
  cardHeight: number;
} {
  const safeWidth = Math.max(260, deskWidth);
  const gap = safeWidth < 520 ? 12 : 20;

  let cols = 1;
  if (kind === 'home') {
    cols = safeWidth >= 920 ? 4 : 2;
  } else if (kind === 'backup' || kind === 'reports') {
    cols = safeWidth >= 780 ? 2 : 1;
  } else {
    cols = Math.max(1, Math.min(3, Math.floor((safeWidth - 16) / (requestedCardWidth + gap))));
    if (safeWidth >= 600 && safeWidth < 920 && requestedCardWidth > 260) {
      cols = 2;
    }
  }

  const rowGap = safeWidth < 520 ? 12 : 20;
  const availableForCards = safeWidth - 16 - (cols - 1) * gap;
  const maxCardW = Math.floor(availableForCards / cols);
  const cardWidth =
    cols === 1
      ? Math.min(Math.max(requestedCardWidth, 260), safeWidth - 8)
      : kind === 'home'
        ? maxCardW
        : Math.min(requestedCardWidth, maxCardW);

  const cardHeight =
    kind === 'home' && safeWidth < 520
      ? Math.min(requestedCardHeight, 128)
      : requestedCardHeight;

  return { cols, gap, rowGap, cardWidth: Math.max(132, cardWidth), cardHeight };
}

export function computeDeskAnchors(
  ids: string[],
  kind: DeskLayoutKind,
  deskWidth: number,
  requestedCardWidth: number,
  requestedCardHeight: number,
): CardBody[] {
  const safeWidth = Math.max(260, deskWidth);
  const { cols, gap, rowGap, cardWidth, cardHeight } = computeResponsiveDeskMetrics(
    kind,
    safeWidth,
    requestedCardWidth,
    requestedCardHeight,
  );

  const totalRowWidth = cols * cardWidth + (cols - 1) * gap;
  const startX = Math.max(4, (safeWidth - totalRowWidth) / 2);

  return ids.map((id, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);

    let ax = startX + col * (cardWidth + gap);
    let ay = 10 + row * (cardHeight + rowGap);
    let baseTiltZ = 0;
    let depth = 1;
    let mass = 1;

    if (kind === 'home') {
      depth = idx % 2 === 0 ? 1.7 : 1.0;
      ay += cols > 1 && idx % 2 === 1 ? (safeWidth < 520 ? 4 : 7) : 0;
      baseTiltZ = safeWidth < 520 ? (idx % 2 === 0 ? -0.35 : 0.35) : idx % 2 === 0 ? -0.6 : 0.6;
      mass = 0.95;
    } else if (kind === 'buildings') {
      const swayX = cols > 1 ? (idx % 2 === 0 ? -4 : 4) : 0;
      ax = Math.max(4, Math.min(safeWidth - cardWidth - 4, ax + swayX));
      baseTiltZ = ((idx % 3) - 1) * 0.75;
      depth = 1.2;
      mass = 1.15;
    } else if (kind === 'tenants' || kind === 'utilities' || kind === 'maintenance') {
      const sway = cols > 1 ? (idx % 2 === 0 ? -5 : 5) : idx % 2 === 0 ? -2 : 2;
      ax = Math.max(4, Math.min(safeWidth - cardWidth - 4, ax + sway));
      baseTiltZ = (((idx * 5) % 7) - 3) * 0.4;
      depth = 1 + (idx % 3) * 0.3;
    } else if (kind === 'loans' || kind === 'personal' || kind === 'staff') {
      const swayX = cols > 1 ? (idx % 2 === 0 ? -4 : 4) : 0;
      ax = Math.max(4, Math.min(safeWidth - cardWidth - 4, ax + swayX));
      baseTiltZ = idx % 2 === 0 ? -0.55 : 0.55;
      mass = 1.25;
    } else if (kind === 'backup' || kind === 'reports') {
      mass = 2.1;
      baseTiltZ = 0;
      depth = 0.7;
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
      tiltX: 2.2,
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
  const springK = kind === 'backup' || kind === 'reports' ? 30 : kind === 'loans' ? 24 : 20;
  const damping = kind === 'backup' || kind === 'reports' ? 0.74 : 0.84;

  const next = bodies.map((b) => ({ ...b }));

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

    const maxX = Math.max(4, deskWidth - b.width - 4);
    const maxY = Math.max(4, deskHeight - b.height - 6);
    if (b.x < 4) {
      b.x = 4;
      b.vx = Math.abs(b.vx) * RESTITUTION;
    } else if (b.x > maxX) {
      b.x = maxX;
      b.vx = -Math.abs(b.vx) * RESTITUTION;
    }
    if (b.y < 4) {
      b.y = 4;
      b.vy = Math.abs(b.vy) * RESTITUTION;
    } else if (b.y > maxY) {
      b.y = maxY;
      b.vy = -Math.abs(b.vy) * RESTITUTION;
    }

    const targetTiltZ = b.baseTiltZ + Math.max(-6, Math.min(6, b.vx * 0.01));
    const targetTiltY = Math.max(-8, Math.min(8, b.vx * 0.012));
    const targetTiltX = 2.2 + Math.max(-6, Math.min(6, -b.vy * 0.01));
    b.tiltZ += (targetTiltZ - b.tiltZ) * 0.22;
    b.tiltY += (targetTiltY - b.tiltY) * 0.22;
    b.tiltX += (targetTiltX - b.tiltX) * 0.22;
  }

  // Pairwise AABB carrom neighbor push (avoids deadlocking crossed cards)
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
          if ((a.anchorX - b.anchorX) * (cxA - cxB) < 0) continue;
          const dir = cxB >= cxA ? 1 : -1;
          const push = Math.min(overlapX * 0.36, 14);
          if (!a.dragging) {
            a.x -= dir * (push / a.mass);
            a.vx -= dir * (34 / a.mass) * (1 + RESTITUTION);
          }
          if (!b.dragging) {
            b.x += dir * (push / b.mass);
            b.vx += dir * (34 / b.mass) * (1 + RESTITUTION);
          }
        } else {
          if ((a.anchorY - b.anchorY) * (cyA - cyB) < 0) continue;
          const dir = cyB >= cyA ? 1 : -1;
          const push = Math.min(overlapY * 0.36, 14);
          if (!a.dragging) {
            a.y -= dir * (push / a.mass);
            a.vy -= dir * (34 / a.mass) * (1 + RESTITUTION);
          }
          if (!b.dragging) {
            b.y += dir * (push / b.mass);
            b.vy += dir * (34 / b.mass) * (1 + RESTITUTION);
          }
        }
      }
    }
  }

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
      b.tiltX = 2.2;
    }
  }

  return { bodies: next, awake };
}
