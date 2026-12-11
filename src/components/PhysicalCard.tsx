import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  computeDeskAnchors,
  computeResponsiveDeskMetrics,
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

export const CardDeskSurface: React.FC<CardDeskSurfaceProps> = ({
  kind,
  cards,
  cardWidth = 260,
  cardHeight = 148,
  selectedId = null,
  reducedMotion,
  spreadSeed = 0,
  onCardSelect,
  onCardDrop,
  onDragMove,
  testId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [deskSize, setDeskSize] = useState({ width: 0, height: 180 });
  const bodiesRef = useRef<CardBody[]>([]);
  const prevColsRef = useRef<number | null>(null);
  const [, setTick] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pressedId, setPressedId] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  // Supports both immediate mouse drag and scroll-safe touch hold/horizontal drag
  const dragStateRef = useRef<{
    id: string;
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    downTs: number;
    engaged: boolean;
    moved: boolean;
    cancelledForScroll: boolean;
    vx: number;
    vy: number;
  } | null>(null);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const metrics = computeResponsiveDeskMetrics(
          kind,
          rect.width,
          cardWidth,
          cardHeight,
        );
        const rows = Math.max(1, Math.ceil(cards.length / metrics.cols));
        const neededH = Math.max(
          150,
          rows * (metrics.cardHeight + metrics.rowGap) + 16,
        );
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
      if (document.hidden) {
        rafRef.current = null;
        return;
      }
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

  useEffect(() => {
    const handleVisibility = () => {
      if (!document.hidden && !reducedMotion) {
        const needsSettle = bodiesRef.current.some(
          (b) => Math.hypot(b.anchorX - b.x, b.anchorY - b.y) > 1,
        );
        if (needsSettle) startLoop();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, deskSize.width]);

  useLayoutEffect(() => {
    if (deskSize.width <= 0) return;
    const ids = cards.map((c) => c.id);
    const { cols } = computeResponsiveDeskMetrics(
      kind,
      deskSize.width,
      cardWidth,
      cardHeight,
    );
    const colsChanged = prevColsRef.current === null || prevColsRef.current !== cols;
    prevColsRef.current = cols;

    const nextAnchors = computeDeskAnchors(
      ids,
      kind,
      deskSize.width,
      cardWidth,
      cardHeight,
    );
    const prevMap = new Map(bodiesRef.current.map((b) => [b.id, b]));
    const countChanged = prevMap.size > 0 && prevMap.size !== nextAnchors.length;

    bodiesRef.current = nextAnchors.map((anc) => {
      const prev = prevMap.get(anc.id);
      if (countChanged && !reducedMotion) {
        return {
          ...anc,
          vy: prev ? -22 : -36,
        };
      }
      if (prev && !reducedMotion && !colsChanged) {
        const spreadKickX = spreadSeed > 0 ? (Math.random() - 0.5) * 120 : 0;
        const spreadKickY = spreadSeed > 0 ? (Math.random() - 0.5) * 80 : 0;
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
        (b) =>
          Math.hypot(b.anchorX - b.x, b.anchorY - b.y) > 1 ||
          Math.hypot(b.vx, b.vy) > 1,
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
  }, [
    cards.map((c) => c.id).join('|'),
    deskSize.width,
    deskSize.height,
    kind,
    reducedMotion,
    spreadSeed,
  ]);

  const nudgeCard = (id: string, vx: number, vy: number) => {
    if (reducedMotion) return;
    bodiesRef.current = bodiesRef.current.map((b) =>
      b.id === id ? { ...b, vx: b.vx + vx, vy: b.vy + vy } : b,
    );
    startLoop();
  };

  const nudgeNeighborsAway = (sourceId: string, impulse = 42) => {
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
      const strength = (impulse * 170) / (dist * b.mass);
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
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea, a, [data-nested-action="true"]')) {
      return;
    }

    const body = bodiesRef.current.find((b) => b.id === id);
    if (!body) return;

    setPressedId(id);
    const isMouseLike = e.pointerType !== 'touch';
    if (isMouseLike) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      origX: body.x,
      origY: body.y,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: performance.now(),
      downTs: performance.now(),
      engaged: isMouseLike,
      moved: false,
      cancelledForScroll: false,
      vx: 0,
      vy: 0,
    };

    if (isMouseLike) {
      bodiesRef.current = bodiesRef.current.map((b) =>
        b.id === id ? { ...b, dragging: true, vx: 0, vy: 0 } : b,
      );
      nudgeNeighborsAway(id, 18);
      startLoop();
    }
  };

  const handlePointerMove = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.id !== id || ds.cancelledForScroll) return;
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;
    const dist = Math.hypot(dx, dy);

    // On touch screens, vertical swipe scrolls page cleanly unless horizontal or held > 150ms
    if (!ds.engaged) {
      const heldMs = performance.now() - ds.downTs;
      if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx) * 1.1 && heldMs < 150) {
        ds.cancelledForScroll = true;
        setPressedId(null);
        return;
      }
      if ((Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) || heldMs >= 150) {
        ds.engaged = true;
        try {
          e.currentTarget.setPointerCapture(ds.pointerId);
        } catch {
          // ignore
        }
        bodiesRef.current = bodiesRef.current.map((b) =>
          b.id === id ? { ...b, dragging: true, vx: 0, vy: 0 } : b,
        );
        nudgeNeighborsAway(id, 18);
        startLoop();
      } else {
        return;
      }
    }

    if (dist > 6) {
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
      b.id === id
        ? { ...b, x: ds.origX + dx, y: ds.origY + dy, vx: ds.vx, vy: ds.vy }
        : b,
    );
    onDragMove?.(id, e.clientX, e.clientY);
    setTick((t) => t + 1);
  };

  const handlePointerUp = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    setPressedId((prev) => (prev === id ? null : prev));
    const ds = dragStateRef.current;
    if (!ds || ds.id !== id) return;
    dragStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (ds.cancelledForScroll) return;

    const speed = Math.hypot(ds.vx, ds.vy);
    onDragMove?.(null, e.clientX, e.clientY);

    const flickMultiplier = 1.9;
    const finalVx = ds.engaged ? Math.max(-1100, Math.min(1100, ds.vx * flickMultiplier)) : 0;
    const finalVy = ds.engaged ? Math.max(-1100, Math.min(1100, ds.vy * flickMultiplier)) : 0;

    bodiesRef.current = bodiesRef.current.map((b) =>
      b.id === id
        ? {
            ...b,
            dragging: false,
            vx: finalVx,
            vy: finalVy,
          }
        : b,
    );

    if (ds.moved) {
      onCardDrop?.(id, e.clientX, e.clientY, speed);
    } else {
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
        className={`grid ${
          kind === 'home'
            ? 'grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
        } py-2`}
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
                if (
                  (e.target as HTMLElement).closest(
                    'input, select, textarea, a, [data-nested-action="true"]',
                  )
                ) {
                  return;
                }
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
      {cards.map((card, idx) => {
        const body = bodiesRef.current.find((b) => b.id === card.id);
        const x = body?.x ?? 4;
        const y = body?.y ?? 8;
        const w = body?.width ?? cardWidth;
        const h = body?.height ?? cardHeight;
        const tiltZ = body?.tiltZ ?? 0;
        const tiltY = body?.tiltY ?? 0;
        const tiltX = body?.tiltX ?? 2.2;
        const isDragging = body?.dragging ?? false;
        const isPressed = pressedId === card.id && !isDragging;
        const isHovered = hoveredId === card.id;
        const isSelected = selectedId === card.id;
        const isDimmed = Boolean(anyDragging && !isDragging);
        const scale = isDragging
          ? 1.045
          : isPressed
            ? 0.978
            : isHovered
              ? 1.022
              : isSelected
                ? 1.014
                : 1 + ((body?.depth ?? 1) - 1) * 0.01;
        const liftY = isPressed ? 2 : isHovered && !isDragging ? -4 : 0;

        return (
          <div
            key={card.id}
            role="button"
            tabIndex={0}
            aria-label={card.ariaLabel}
            data-testid={card.testId}
            onPointerEnter={() => setHoveredId(card.id)}
            onPointerLeave={() => {
              setHoveredId((prev) => (prev === card.id ? null : prev));
              setPressedId((prev) => (prev === card.id ? null : prev));
            }}
            onPointerDown={(e) => handlePointerDown(card.id, e)}
            onPointerMove={(e) => handlePointerMove(card.id, e)}
            onPointerUp={(e) => handlePointerUp(card.id, e)}
            onPointerCancel={(e) => handlePointerUp(card.id, e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                nudgeCard(card.id, 0, -28);
                onCardSelect?.(card.id);
              }
            }}
            style={{
              width: `${w}px`,
              minHeight: `${h}px`,
              transform: `perspective(950px) translate3d(${x}px, ${y + liftY}px, 0) rotateX(${
                isHovered && !isDragging ? 5 : tiltX
              }deg) rotateY(${tiltY}deg) rotateZ(${tiltZ}deg) scale(${scale})`,
              zIndex: isDragging ? 40 : isHovered ? 35 : isSelected ? 30 : 10,
              // CRITICAL: allow vertical touch scrolling on mobile while keeping drag physics interactive
              touchAction: 'pan-y',
            }}
            className={`absolute top-0 left-0 cursor-grab active:cursor-grabbing transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-[#234C46] rounded-2xl ${
              isDimmed ? 'opacity-60' : 'opacity-100'
            } ${!isDragging && !isPressed ? 'card-idle-breath' : ''}`}
            data-breath-delay={idx % 4}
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
