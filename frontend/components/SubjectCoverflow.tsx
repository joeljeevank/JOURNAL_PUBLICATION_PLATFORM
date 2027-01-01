'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useContent } from '@/components/ContentContext';
import { LiveEditText } from '@/components/LiveEditText';
import './subject-coverflow.css';

function getCircularOffset(index: number, position: number, total: number): number {
  let diff = (index - position) % total;
  if (diff > total / 2) diff -= total;
  if (diff < -total / 2) diff += total;
  return diff;
}

export function SubjectCoverflow() {
  const { content, previewEditMode } = useContent();
  const { subjectAreas } = content;
  const total = subjectAreas?.length ?? 0;

  const [activeDot, setActiveDot] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const descRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ruleRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // Continuous GPU-animated position in card units (moves smoothly 0 -> 1 -> 2 -> ... -> 0)
  const posRef = useRef(0);
  const snapTargetRef = useRef<number | null>(null);
  const pauseUntilRef = useRef(0);
  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef<number | null>(null);
  const dragStartPosRef = useRef(0);
  const didDragMoveRef = useRef(false);
  const lastActiveDotRef = useRef(0);

  const applyTransforms = (position: number) => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
    const step1 = isMobile ? 220 : 310;
    const step2 = isMobile ? 140 : 195;

    for (let idx = 0; idx < total; idx += 1) {
      const itemEl = itemRefs.current[idx];
      if (!itemEl) continue;

      const offset = getCircularOffset(idx, position, total);
      const absOffset = Math.abs(offset);
      const isHidden = absOffset > 2.35;
      const sign = offset === 0 ? 0 : offset > 0 ? 1 : -1;

      const translateX =
        absOffset <= 1 ? offset * step1 : sign * (step1 + (absOffset - 1) * step2);
      const translateZ = -Math.min(absOffset, 2.5) * 145;
      const rotateY = -Math.max(-1.35, Math.min(1.35, offset)) * 36;

      // Smooth continuous cosine focus (1 at center, 0 by offset 0.75+)
      const centerMix = Math.max(0, Math.min(1, 1 - absOffset / 0.85));
      const smoothCenter = centerMix * centerMix * (3 - 2 * centerMix);

      const scale =
        absOffset <= 1
          ? 0.88 + smoothCenter * 0.16
          : Math.max(0.7, 0.88 - (absOffset - 1) * 0.12);
      const opacity = isHidden ? 0 : absOffset > 1.95 ? Math.max(0, 1 - (absOffset - 1.95) / 0.4) : 1;
      const brightness =
        absOffset <= 1
          ? 0.78 + smoothCenter * 0.22
          : Math.max(0.56, 0.78 - (absOffset - 1) * 0.16);
      const zIndex = 30 - Math.round(absOffset * 10);

      itemEl.style.transform = `translate3d(${translateX.toFixed(2)}px, 0, ${translateZ.toFixed(2)}px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      itemEl.style.opacity = opacity.toFixed(3);
      itemEl.style.zIndex = String(zIndex);
      itemEl.style.pointerEvents = isHidden ? 'none' : 'auto';
      itemEl.classList.toggle('is-center', absOffset < 0.36);

      const cardEl = cardRefs.current[idx];
      if (cardEl) {
        cardEl.style.filter = `brightness(${brightness.toFixed(3)})`;
      }

      const ruleEl = ruleRefs.current[idx];
      if (ruleEl) {
        ruleEl.style.transform = `scaleX(${smoothCenter.toFixed(3)})`;
      }

      const descEl = descRefs.current[idx];
      if (descEl) {
        descEl.style.opacity = smoothCenter.toFixed(3);
        descEl.style.maxHeight = `${Math.round(smoothCenter * 96)}px`;
      }
    }

    const nearest = ((Math.round(position) % total) + total) % total;
    if (nearest !== lastActiveDotRef.current) {
      lastActiveDotRef.current = nearest;
      setActiveDot(nearest);
    }
  };

  useEffect(() => {
    if (total === 0) return;
    applyTransforms(posRef.current);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let rafId = 0;
    let lastTime = performance.now();
    // Smooth calm continuous flow (right-to-left) ~ 4.4s per card
    const cardsPerSec = 0.22;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!isDraggingRef.current && !previewEditMode) {
        if (snapTargetRef.current !== null) {
          const diff = snapTargetRef.current - posRef.current;
          if (Math.abs(diff) < 0.0025) {
            posRef.current = snapTargetRef.current;
            snapTargetRef.current = null;
          } else {
            // Silky exponential easing toward clicked card / arrow target
            posRef.current += diff * Math.min(dt * 7.2, 0.26);
          }
        } else if (
          !isHoveredRef.current &&
          !isFocusedRef.current &&
          now >= pauseUntilRef.current &&
          !document.hidden
        ) {
          posRef.current += cardsPerSec * dt;
        }
      }

      // Wrap cleanly within [0, total) when not mid-snap
      if (snapTargetRef.current === null) {
        posRef.current = ((posRef.current % total) + total) % total;
      }

      applyTransforms(posRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, previewEditMode]);

  if (total === 0) return null;

  const snapToIndex = (targetIdx: number) => {
    const offset = getCircularOffset(targetIdx, posRef.current, total);
    snapTargetRef.current = posRef.current + offset;
    pauseUntilRef.current = performance.now() + 1800;
  };

  const goPrev = () => {
    const target = Math.round(posRef.current) - 1;
    snapTargetRef.current = target;
    pauseUntilRef.current = performance.now() + 1800;
  };

  const goNext = () => {
    const target = Math.round(posRef.current) + 1;
    snapTargetRef.current = target;
    pauseUntilRef.current = performance.now() + 1800;
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('button') || target.isContentEditable) return;
    dragStartXRef.current = event.clientX;
    dragStartPosRef.current = posRef.current;
    snapTargetRef.current = null;
    didDragMoveRef.current = false;
    isDraggingRef.current = true;
    setIsDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = event.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 5) {
      didDragMoveRef.current = true;
    }
    posRef.current = dragStartPosRef.current - dx / 270;
    applyTransforms(posRef.current);
  };

  const finishDrag = () => {
    if (dragStartXRef.current === null) return;
    dragStartXRef.current = null;
    isDraggingRef.current = false;
    setIsDragging(false);

    if (didDragMoveRef.current) {
      snapTargetRef.current = Math.round(posRef.current);
      pauseUntilRef.current = performance.now() + 1800;
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goPrev();
    }
  };

  return (
    <div
      className="cf-shell"
      role="region"
      aria-label="Subject areas 3D coverflow"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => {
        isHoveredRef.current = true;
      }}
      onMouseLeave={() => {
        isHoveredRef.current = false;
      }}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onBlur={() => {
        isFocusedRef.current = false;
      }}
    >
      <div className="cf-stage-wrap">
        <button
          type="button"
          className="cf-arrow cf-arrow--left"
          aria-label="Previous subject area"
          onClick={goPrev}
        >
          <ChevronLeft size={24} strokeWidth={2.3} />
        </button>

        <div
          ref={stageRef}
          className={`cf-stage${isDragging ? ' is-dragging' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onPointerLeave={finishDrag}
        >
          {subjectAreas.map((area, idx) => (
            <article
              key={area.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              className={`cf-item${idx === activeDot ? ' is-center' : ''}`}
              onClick={() => {
                if (didDragMoveRef.current) return;
                if (idx !== lastActiveDotRef.current) {
                  snapToIndex(idx);
                }
              }}
            >
              {/* Main Card */}
              <div
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                className="cf-card"
              >
                <img
                  src={area.image}
                  alt={area.title}
                  className="cf-card__img"
                  draggable={false}
                />
                <div className="cf-card__scrim" aria-hidden="true" />
                <span className="cf-card__index">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="cf-card__body">
                  <LiveEditText
                    as="h3"
                    path={`subjectAreas.${idx}.title`}
                    value={area.title}
                    className="cf-card__title"
                  />
                  <span
                    ref={(el) => {
                      ruleRefs.current[idx] = el;
                    }}
                    className="cf-card__rule"
                    aria-hidden="true"
                  />
                  <div
                    ref={(el) => {
                      descRefs.current[idx] = el;
                    }}
                    className="cf-card__desc-wrap"
                  >
                    <LiveEditText
                      as="p"
                      path={`subjectAreas.${idx}.description`}
                      value={area.description}
                      className="cf-card__desc"
                    />
                  </div>
                </div>
              </div>

              {/* Soft Mirrored Reflection beneath the card */}
              <div className="cf-reflection" aria-hidden="true">
                <img
                  src={area.image}
                  alt=""
                  className="cf-reflection__img"
                  draggable={false}
                />
                <div className="cf-reflection__fade" />
              </div>
            </article>
          ))}
        </div>

        <button
          type="button"
          className="cf-arrow cf-arrow--right"
          aria-label="Next subject area"
          onClick={goNext}
        >
          <ChevronRight size={24} strokeWidth={2.3} />
        </button>
      </div>

      {/* Pagination Dots */}
      <div className="cf-dots" role="tablist" aria-label="Choose subject area">
        {subjectAreas.map((area, idx) => {
          const active = idx === activeDot;
          return (
            <button
              key={area.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`View ${area.title}`}
              className={`cf-dot${active ? ' is-active' : ''}`}
              onClick={() => snapToIndex(idx)}
            />
          );
        })}
      </div>
    </div>
  );
}
