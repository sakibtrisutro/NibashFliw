import React, { useEffect, useRef, useState } from 'react';
import {
  computeDeskAnchors,
  stepDeskPhysics,
  type CardBody,
  type DeskLayoutKind,
} from '../physics/deskPhysics';
import { playCardBumpTick } from '../physics/tactileAudio';

export interface DeskCardDescriptor {
  id: string;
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
  const [deskSize, setDeskSize] = useState({ width: 960, height: 420 });
  const bodiesRef = useRef<CardBody[]>([]);
  const [, setTick] = useState(0);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const lastBumpSoundRef = useRef<number>(0);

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

  // Measure desk container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const ids = cards.map((c) => c.id);
        const cols =
          kind === 'home'
            ? rect.width >= 960
              ? 4
              : rect.width >= 640
                ? 2
                : 1
            : kind === 'backup'
              ? rect.width >= 820
                ? 2
                : 1
              : Math.max(1, Math.min(4, Math.floor((rect.width - 32) / (cardWidth + 24))));
        const rows = Math.max(1, Math.ceil(ids.length / cols));
        const neededH = Math.max(260, rows * (cardHeight + 24) + 32);
        setDeskSize({ width: rect.width, height: neededH });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cards.length, cardWidth, cardHeight, kind]);

  const startLoop = () => {
    if (reducedMotion || rafRef.current !== null) return;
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
      if (res.bumped && now - lastBumpSoundRef.current > 180) {
        lastBumpSoundRef.current = now;
        playCardBumpTick();
      }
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
  useEffect(() => {
    const ids = cards.map((c) => c.id);
    const nextAnchors = computeDeskAnchors(ids, kind, deskSize.width, cardWidth, cardHeight);
    const prevMap = new Map(bodiesRef.current.map((b) => [b.id, b]));

    bodiesRef.current = nextAnchors.map((anc) => {
      const prev = prevMap.get(anc.id);
      if (prev && !reducedMotion) {
        const spreadKickX = spreadSeed > 0 ? ((Math.random() - 0.5) * 140) : 0;
        const spreadKickY = spreadSeed > 0 ? ((Math.random() - 0.5) * 90) : 0;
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
      startLoop();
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

  const handlePointerDown = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    // Do not hijack clicks on inner interactive buttons/inputs
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) {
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
      // Ignore if not captured
    }

    const speed = Math.hypot(ds.vx, ds.vy);
    onDragMove?.(null, e.clientX, e.clientY);

    bodiesRef.current = bodiesRef.current.map((b) =>
      b.id === id
        ? {
            ...b,
            dragging: false,
            vx: Math.max(-450, Math.min(450, ds.vx * 0.25)),
            vy: Math.max(-450, Math.min(450, ds.vy * 0.25)),
          }
        : b,
    );

    if (ds.moved) {
      onCardDrop?.(id, e.clientX, e.clientY, speed);
    } else {
      onCardSelect?.(id);
    }
    startLoop();
  };

  if (reducedMotion) {
    // Calm, zero-physics stack/grid preserving 100% of actions and accessibility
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
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) return;
                onCardSelect?.(card.id);
              }}
              className="transition-opacity duration-150 opacity-100"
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
        const tilt = body?.tiltDeg ?? 0;
        const isDragging = body?.dragging ?? false;
        const isSelected = selectedId === card.id;
        const isDimmed = Boolean(anyDragging && !isDragging);
        const scale = isDragging ? 1.04 : isSelected ? 1.02 : 1 + ((body?.depth ?? 1) - 1) * 0.012;

        return (
          <div
            key={card.id}
            onPointerDown={(e) => handlePointerDown(card.id, e)}
            onPointerMove={(e) => handlePointerMove(card.id, e)}
            onPointerUp={(e) => handlePointerUp(card.id, e)}
            onPointerCancel={(e) => handlePointerUp(card.id, e)}
            style={{
              width: `${cardWidth}px`,
              minHeight: `${cardHeight}px`,
              transform: `translate3d(${x}px, ${y}px, 0) rotate(${tilt}deg) scale(${scale})`,
              zIndex: isDragging ? 40 : isSelected ? 30 : 10,
              touchAction: 'none',
            }}
            className={`absolute top-0 left-0 cursor-grab active:cursor-grabbing transition-opacity duration-150 ${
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
