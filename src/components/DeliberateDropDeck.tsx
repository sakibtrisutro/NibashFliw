import React, { useRef, useState } from 'react';
import { isDropClearlyInsideZone } from '../core/accounting';
import { playCardCommitTick } from '../physics/tactileAudio';

interface DeliberateDropDeckProps {
  sentence: string;
  cardTitle: string;
  cardSubtitle: string;
  cardAmountText?: string;
  zoneLabel: string;
  missedMessage: string;
  waitingMessage: string;
  keyboardButtonLabel: string;
  reducedMotion: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onCommit: (idempotencyKey: string) => Promise<void> | void;
  testId?: string;
}

/**
 * Tactile draggable acting card + pre-drawn drop zone.
 * - Collision/flick/miss outside zone springs back and saves nothing.
 * - Release clearly inside zone commits once per gesture idempotencyKey.
 * - In reducedMotion mode (or via keyboard), offers direct accessible placement.
 */
export const DeliberateDropDeck: React.FC<DeliberateDropDeckProps> = ({
  sentence,
  cardTitle,
  cardSubtitle,
  cardAmountText,
  zoneLabel,
  missedMessage,
  waitingMessage,
  keyboardButtonLabel,
  reducedMotion,
  disabled = false,
  disabledReason,
  onCommit,
  testId,
}) => {
  const zoneRef = useRef<HTMLDivElement>(null);
  const gestureKeyRef = useRef<string>(`gest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [overZone, setOverZone] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [missedError, setMissedError] = useState<string | null>(null);

  const dragStartRef = useRef<{
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    vx: number;
    vy: number;
  } | null>(null);

  const getZoneRect = () => {
    const el = zoneRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };

  const executeCommit = async () => {
    if (disabled || waiting) return;
    const key = gestureKeyRef.current;
    setWaiting(true);
    setMissedError(null);
    try {
      await onCommit(key);
      playCardCommitTick();
      // Rotate idempotency key only after a completed commit cycle
      gestureKeyRef.current = `gest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    } catch (err) {
      setMissedError(err instanceof Error ? err.message : missedMessage);
    } finally {
      setWaiting(false);
      setOffset({ x: 0, y: 0 });
      setOverZone(false);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || waiting || reducedMotion) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    setMissedError(null);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: performance.now(),
      vx: 0,
      vy: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStartRef.current;
    if (!ds || !dragging) return;
    const dx = e.clientX - ds.x;
    const dy = e.clientY - ds.y;
    const now = performance.now();
    const dt = Math.max(0.008, (now - ds.lastTs) / 1000);
    ds.vx = (e.clientX - ds.lastX) / dt;
    ds.vy = (e.clientY - ds.lastY) / dt;
    ds.lastX = e.clientX;
    ds.lastY = e.clientY;
    ds.lastTs = now;

    setOffset({ x: dx, y: dy });
    const zone = getZoneRect();
    setOverZone(isDropClearlyInsideZone(e.clientX, e.clientY, zone, 0, 99999));
  };

  const handlePointerUp = async (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStartRef.current;
    if (!ds || !dragging) return;
    dragStartRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const speed = Math.hypot(ds.vx, ds.vy);
    const zone = getZoneRect();
    const inside = isDropClearlyInsideZone(e.clientX, e.clientY, zone, speed, 950);

    if (inside && !disabled) {
      await executeCommit();
    } else {
      setOffset({ x: 0, y: 0 });
      setOverZone(false);
      if (Math.hypot(e.clientX - ds.x, e.clientY - ds.y) > 16) {
        setMissedError(missedMessage);
      }
    }
  };

  const tilt = dragging ? Math.max(-7, Math.min(7, offset.x * 0.04)) : 0;

  return (
    <div
      data-testid={testId}
      className="desk-mat-25d rounded-2xl p-5 space-y-4"
    >
      {/* Clear Bengali sentence above the desk */}
      <p className="text-base font-medium text-[#252A28]" data-testid={testId ? `${testId}-sentence` : undefined}>
        {sentence}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
        {/* Acting Card in Hand */}
        <div className="relative flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            data-testid={testId ? `${testId}-card` : undefined}
            style={
              reducedMotion
                ? undefined
                : {
                    transform: `perspective(900px) translate3d(${offset.x}px, ${offset.y}px, 0) rotateX(${
                      dragging ? 6 : 2.5
                    }deg) rotateZ(${tilt}deg) scale(${
                      waiting ? 0.97 : dragging ? 1.04 : 1
                    })`,
                    transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                    touchAction: 'none',
                    zIndex: dragging ? 50 : 10,
                  }
            }
            className={`w-full max-w-[300px] rounded-2xl p-5 select-none card-block-emerald ${
              dragging ? 'ring-2 ring-[#234C46] shadow-2xl cursor-grabbing' : 'cursor-grab'
            } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#144732]">{cardTitle}</p>
                <p className="text-base text-[#252A28] mt-1">{cardSubtitle}</p>
              </div>
              {cardAmountText && (
                <p className="text-xl font-bold text-[#0F3827] tabular-nums shrink-0">
                  {cardAmountText}
                </p>
              )}
            </div>

            {!reducedMotion && !disabled && (
              <p className="mt-3 text-xs text-[#2E5445]">
                কার্ডটি টেনে পাশের ঘরে ছেড়ে দিন
              </p>
            )}
          </div>
        </div>

        {/* Pre-drawn Target Drop Zone (larger than card for shaky hands) */}
        <div
          ref={zoneRef}
          data-testid={testId ? `${testId}-zone` : undefined}
          className={`min-h-[144px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-5 text-center transition-colors duration-150 ${
            overZone
              ? 'border-[#234C46] bg-[#234C46]/15'
              : 'border-[#234C46]/45 bg-[#FAF3E3]/75'
          }`}
        >
          <p className="text-sm font-medium text-[#525B57]">
            {waiting
              ? waitingMessage
              : reducedMotion
                ? zoneLabel
                : 'এখানে কার্ডটি ছেড়ে দিন'}
          </p>
          {disabled && disabledReason && (
            <p className="mt-1 text-sm text-[#525B57]">{disabledReason}</p>
          )}

          {/* Accessible & Reduced-Motion commit button (min 48px touch target) */}
          <button
            type="button"
            disabled={disabled || waiting}
            onClick={executeCommit}
            className="mt-3 min-h-[48px] px-5 py-2.5 rounded-xl bg-[#234C46] text-white text-sm font-semibold hover:bg-[#1B3C37] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {waiting ? waitingMessage : keyboardButtonLabel}
          </button>
        </div>
      </div>

      {missedError && (
        <p
          role="status"
          data-testid={testId ? `${testId}-missed` : undefined}
          className="text-sm font-medium text-[#252A28] bg-[#FAF4E6]/90 border border-[#234C46]/20 rounded-xl px-4 py-2.5"
        >
          {missedError}
        </p>
      )}
    </div>
  );
};
