import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  computeDeskAnchors,
  stepDeskPhysics,
  type CardBody,
  type DeskLayoutKind,
} from '../physics/deskPhysics';

export interface DeskCardDescriptor {
  id: string;
  ariaLabel?: string;
  testId?: string;
  render: (opts: {
    isSelected: boolean;
    isDragging: boolean;
    isDimmed: boolean;
    nudge: (vx: number, vy: number) => void;
  }) => React.ReactNode;
}

interface CardDeskSurfaceProps {
  kind: DeskLayoutKind;
  cards: DeskCardDescriptor[];
  cardWidth?: number;
  cardHeight?: number;
  selectedId?: string | null;
  reducedMotion: boolean;
  spreadSeed?: number;
  onCardSelect?: (id: string) => void;
  onCardDrop?: (id: string, clientX: number, clientY: number, speed: number) => boolean;
  onDragMove?: (id: string | null, clientX: number, clientY: number) => void;
  testId?: string;
}

function computeColsForWidth(kind: DeskLayoutKind, width: number, cardWidth: number): number {
  const safeWidth = Math.max(260, width);
  if (kind === 'home') {
    return safeWidth >= 1060 ? 4 : safeWidth >= 560 ? 2 : 1;
  }
  if (kind === 'backup') {
    return safeWidth >= 820 ? 2 : 1;
  }
  return Math.max(1, Math.min(4, Math.floor((safeWidth - 32) / (cardWidth + 28))));
}

export const CardDeskSurface: React.FC<CardDeskSurfaceProps> = ({
  kind,
  cards,
  cardWidth = 264,
  cardHeight = 164,
  selectedId = null,
  reducedMotion,
  spreadSeed = 0,
  onCardSelect,
  onCardDrop,
  onDragMove,
  testId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [deskSize, setDeskSize] = useState({ width: 0, height: 220 });
  const bodiesRef = useRef<CardBody[]>([]);
  const prevColsRef = useRef<number | null>(null);
  const [, setTick] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    moved: boolean;
    vx: number;
    vy: number;
  } | null>(null);

  // Measure desk container synchronously before paint so cards spawn at exact anchors
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const ids = cards.map((c) => c.id);
        const cols = computeColsForWidth(kind, rect.width, cardWidth);
        const rows = Math.max(1, Math.ceil(ids.length / cols));
        const rowGap = cols === 1 ? 18 : 28;
        const neededH = Math.max(200, rows * (cardHeight + rowGap) + 28);
        setDeskSize((prev) =>
          Math.abs(prev.width - rect.width) < 1 && prev.height === neededH
            ? prev
            : { width: rect.width, height: neededH },
        );
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cards.length, cardWidth, cardHeight, kind]);

  const startLoop = () => {
    if (reducedMotion || rafRef.current !== null || deskSize.width <= 0) return;
    lastTimeRef.current = performance.now();
    const step = (now: number) => {
      const dt = (now - lastTimeRef.current) / 1000;
      lastTimeRef.current = now;
      const res = stepDeskPhysics(
        bodiesRef.current,
        dt,
        deskSize.width,
        deskSize.height,
        kind,
      );
      bodiesRef.current = res.bodies;
      setTick((t) => (t + 1) % 1000000);
      if (res.awake) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  // Recompute rest anchors when cards, size, or spreadSeed changes
  useLayoutEffect(() => {
    if (deskSize.width <= 0) return;
    const ids = cards.map((c) => c.id);
    const cols = computeColsForWidth(kind, deskSize.width, cardWidth);
    const colsChanged = prevColsRef.current === null || prevColsRef.current !== cols;
    prevColsRef.current = cols;

    const nextAnchors = computeDeskAnchors(ids, kind, deskSize.width, cardWidth, cardHeight);
    const prevMap = new Map(bodiesRef.current.map((b) => [b.id, b]));
    const countChanged = prevMap.size > 0 && prevMap.size !== nextAnchors.length;

    bodiesRef.current = nextAnchors.map((anc) => {
      const prev = prevMap.get(anc.id);
      if (countChanged && !reducedMotion) {
        return {
          ...anc,
          vy: prev ? -26 : -42,
        };
      }
      if (prev && !reducedMotion && !colsChanged) {
        const spreadKickX = spreadSeed > 0 ? (Math.random() - 0.5) * 140 : 0;
        const spreadKickY = spreadSeed > 0 ? (Math.random() - 0.5) * 90 : 0;
        return {
          ...anc,
          x: prev.x,
          y: prev.y,
          vx: prev.vx + spreadKickX,
          vy: prev.vy + spreadKickY,
        };
      }
      return anc;
    });

    if (!reducedMotion) {
      const needsSettle = bodiesRef.current.some(
        (b) => Math.hypot(b.anchorX - b.x, b.anchorY - b.y) > 1 || Math.hypot(b.vx, b.vy) > 1,
      );
      if (spreadSeed > 0 || needsSettle) {
        startLoop();
      } else {
        setTick((t) => t + 1);
      }
    } else {
      setTick((t) => t + 1);
    }
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.map((c) => c.id).join('|'), deskSize.width, deskSize.height, kind, reducedMotion, spreadSeed]);

  const nudgeCard = (id: string, vx: number, vy: number) => {
    if (reducedMotion) return;
    bodiesRef.current = bodiesRef.current.map((b) =>
      b.id === id ? { ...b, vx: b.vx + vx, vy: b.vy + vy } : b,
    );
    startLoop();
  };

  const nudgeNeighborsAway = (sourceId: string, impulse = 45) => {
    if (reducedMotion) return;
    const src = bodiesRef.current.find((b) => b.id === sourceId);
    if (!src) return;
    const cx = src.x + src.width / 2;
    const cy = src.y + src.height / 2;
    bodiesRef.current = bodiesRef.current.map((b) => {
      if (b.id === sourceId || b.dragging) return b;
      const bx = b.x + b.width / 2;
      const by = b.y + b.height / 2;
      const dx = bx - cx;
      const dy = by - cy;
      const dist = Math.max(40, Math.hypot(dx, dy));
      if (dist > 380) return b;
      const strength = (impulse * 180) / (dist * b.mass);
      return {
        ...b,
        vx: b.vx + (dx / dist) * strength,
        vy: b.vy + (dy / dist) * strength,
      };
    });
    startLoop();
  };

  const handlePointerDown = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    // Only skip interactive inputs/nested explicit sub-buttons
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea, a, [data-nested-action="true"]')) {
      return;
    }

    const body = bodiesRef.current.find((b) => b.id === id);
    if (!body) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX: body.x,
      origY: body.y,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: performance.now(),
      moved: false,
      vx: 0,
      vy: 0,
    };

    bodiesRef.current = bodiesRef.current.map((b) =>
      b.id === id ? { ...b, dragging: true, vx: 0, vy: 0 } : b,
    );
    // Slight push to neighbors when grabbing a card
    nudgeNeighborsAway(id, 20);
    startLoop();
  };

  const handlePointerMove = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.id !== id) return;
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;
    if (Math.hypot(dx, dy) > 6) {
      ds.moved = true;
    }

    const now = performance.now();
    const dt = Math.max(0.008, (now - ds.lastTs) / 1000);
    ds.vx = (e.clientX - ds.lastX) / dt;
    ds.vy = (e.clientY - ds.lastY) / dt;
    ds.lastX = e.clientX;
    ds.lastY = e.clientY;
    ds.lastTs = now;

    bodiesRef.current = bodiesRef.current.map((b) =>
      b.id === id ? { ...b, x: ds.origX + dx, y: ds.origY + dy, vx: ds.vx, vy: ds.vy } : b,
    );
    onDragMove?.(id, e.clientX, e.clientY);
    setTick((t) => t + 1);
  };

  const handlePointerUp = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.id !== id) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const speed = Math.hypot(ds.vx, ds.vy);
    onDragMove?.(null, e.clientX, e.clientY);

    bodiesRef.current = bodiesRef.current.map((b) =>
      b.id === id
        ? {
            ...b,
            dragging: false,
            vx: Math.max(-380, Math.min(380, ds.vx * 0.25)),
            vy: Math.max(-380, Math.min(380, ds.vy * 0.25)),
          }
        : b,
    );

    if (ds.moved) {
      onCardDrop?.(id, e.clientX, e.clientY, speed);
    } else {
      // Small tactile tap push + open/select
      nudgeCard(id, 0, -22);
      nudgeNeighborsAway(id, 22);
      onCardSelect?.(id);
    }
    startLoop();
  };

  if (reducedMotion) {
    return (
      <div
        ref={containerRef}
        data-testid={testId}
        data-physics="off"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 py-3"
      >
        {cards.map((card) => {
          const isSelected = selectedId === card.id;
          return (
            <div
              key={card.id}
              role="button"
              tabIndex={0}
              aria-label={card.ariaLabel}
              data-testid={card.testId}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('input, select, textarea, a, [data-nested-action="true"]')) return;
                onCardSelect?.(card.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onCardSelect?.(card.id);
                }
              }}
              className="transition-opacity duration-150 opacity-100 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#234C46] rounded-2xl"
            >
              {card.render({
                isSelected,
                isDragging: false,
                isDimmed: false,
                nudge: () => {},
              })}
            </div>
          );
        })}
      </div>
    );
  }

  const anyDragging = bodiesRef.current.some((b) => b.dragging);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-physics="on"
      className="relative w-full select-none"
      style={{ height: `${deskSize.height}px` }}
    >
      {cards.map((card) => {
        const body = bodiesRef.current.find((b) => b.id === card.id);
        const x = body?.x ?? 16;
        const y = body?.y ?? 16;
        const tiltZ = body?.tiltZ ?? 0;
        const tiltY = body?.tiltY ?? 0;
        const tiltX = body?.tiltX ?? 2.5;
        const isDragging = body?.dragging ?? false;
        const isHovered = hoveredId === card.id;
        const isSelected = selectedId === card.id;
        const isDimmed = Boolean(anyDragging && !isDragging);
        const scale = isDragging
          ? 1.05
          : isHovered
            ? 1.025
            : isSelected
              ? 1.015
              : 1 + ((body?.depth ?? 1) - 1) * 0.012;
        const liftY = isHovered && !isDragging ? -4 : 0;

        return (
          <div
            key={card.id}
            role="button"
            tabIndex={0}
            aria-label={card.ariaLabel}
            data-testid={card.testId}
            onPointerEnter={() => setHoveredId(card.id)}
            onPointerLeave={() => setHoveredId((prev) => (prev === card.id ? null : prev))}
            onPointerDown={(e) => handlePointerDown(card.id, e)}
            onPointerMove={(e) => handlePointerMove(card.id, e)}
            onPointerUp={(e) => handlePointerUp(card.id, e)}
            onPointerCancel={(e) => handlePointerUp(card.id, e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                nudgeCard(card.id, 0, -32);
                onCardSelect?.(card.id);
              }
            }}
            style={{
              width: `${cardWidth}px`,
              minHeight: `${cardHeight}px`,
              transform: `perspective(950px) translate3d(${x}px, ${y + liftY}px, 0) rotateX(${
                isHovered && !isDragging ? 5 : tiltX
              }deg) rotateY(${tiltY}deg) rotateZ(${tiltZ}deg) scale(${scale})`,
              zIndex: isDragging ? 40 : isHovered ? 35 : isSelected ? 30 : 10,
              touchAction: 'none',
            }}
            className={`absolute top-0 left-0 cursor-grab active:cursor-grabbing transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-[#234C46] rounded-2xl ${
              isDimmed ? 'opacity-55' : 'opacity-100'
            }`}
          >
            {card.render({
              isSelected,
              isDragging,
              isDimmed,
              nudge: (vx, vy) => nudgeCard(card.id, vx, vy),
            })}
          </div>
        );
      })}
    </div>
  );
};
