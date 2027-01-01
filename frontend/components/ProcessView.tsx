'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { useContent } from '@/components/ContentContext';
import { ProcessCtaButton } from '@/components/ProcessCtaButton';
import { LiveEditText } from '@/components/LiveEditText';
import { ManuscriptPaperSheet } from '@/components/ManuscriptPaperSheet';

export const AUTHOR_ACTION_LINES: string[] = [
  'Upload your blinded PDF along with the title, abstract, and keywords.',
  'Watch your email for any desk formatting or scope notices.',
  'Wait for double-blind reviewer comments; no action is needed yet.',
  'Respond to every reviewer comment and upload v2 with a brief change summary.',
  'Approve your final proof and share your published article link.',
];

export function ProcessView() {
  const { content, previewEditMode } = useContent();
  const { processPage, processSteps } = content;
  const reducedMotion = Boolean(useReducedMotion());

  const totalSteps = processSteps.length || 5;
  const maxStage = Math.max(0, totalSteps - 1);

  const [activeStage, setActiveStage] = useState(0);
  const [approvedBetween, setApprovedBetween] = useState(false);

  const stepRefs = useRef<Array<HTMLLIElement | null>>([]);
  const previewColRef = useRef<HTMLDivElement | null>(null);
  const clickLockUntilRef = useRef<number>(0);

  const getTriggerLine = useCallback(() => {
    if (typeof window === 'undefined') return 320;
    const isMobile = window.innerWidth <= 900;
    if (isMobile && previewColRef.current) {
      return previewColRef.current.getBoundingClientRect().bottom + 48;
    }
    return window.innerHeight * 0.44;
  }, []);

  // Passive scroll listener: updates active stage as step headings pass the reading line,
  // plus triggers the Approved symbol in the scroll band between Revision (index 3) and Publish (index 4).
  const syncActiveStepFromScroll = useCallback(() => {
    if (Date.now() < clickLockUntilRef.current) return;

    const els = stepRefs.current;
    if (!els.length) return;

    const triggerY = getTriggerLine();
    let nextStage = 0;

    for (let i = 0; i < totalSteps; i += 1) {
      const el = els[i];
      if (!el) continue;
      if (el.getBoundingClientRect().top <= triggerY) {
        nextStage = i;
      }
    }

    let nextApprovedBetween = false;
    if (nextStage === 3 && els[3]) {
      const revRect = els[3].getBoundingClientRect();
      // Show Approved seal once the reader scrolls past the midpoint of Revision toward Publish
      if (revRect.top + revRect.height * 0.48 <= triggerY) {
        nextApprovedBetween = true;
      }
    }

    setActiveStage((prev) => (prev === nextStage ? prev : nextStage));
    setApprovedBetween((prev) => (prev === nextApprovedBetween ? prev : nextApprovedBetween));
  }, [getTriggerLine, totalSteps]);

  useEffect(() => {
    let rafId = 0;
    const onScrollOrResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        syncActiveStepFromScroll();
      });
    };

    syncActiveStepFromScroll();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [syncActiveStepFromScroll]);

  function handleSelectStep(idx: number) {
    const clamped = Math.max(0, Math.min(maxStage, idx));
    setActiveStage(clamped);
    setApprovedBetween(false);

    const targetEl = stepRefs.current[clamped];
    if (!targetEl) return;

    clickLockUntilRef.current = Date.now() + (reducedMotion ? 80 : 650);

    const triggerY = getTriggerLine();
    const rect = targetEl.getBoundingClientRect();
    // Place selected step top just above triggerY so scroll-spy stays on the clicked step
    const targetScrollY = Math.max(0, rect.top + window.scrollY - (triggerY - 24));

    window.scrollTo({
      top: targetScrollY,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  }

  function handleStepKeyDown(e: React.KeyboardEvent<HTMLElement>, idx: number) {
    if (previewEditMode) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      handleSelectStep(Math.min(maxStage, idx + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      handleSelectStep(Math.max(0, idx - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      handleSelectStep(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      handleSelectStep(maxStage);
    }
  }

  const effectiveStepProgress =
    activeStage + 1 + (activeStage === 3 && approvedBetween ? 0.5 : 0);
  const progressPct = totalSteps > 0 ? (effectiveStepProgress / totalSteps) * 100 : 100;
  const activeStep = processSteps[activeStage];

  return (
    <>
      <section
        className="section story-section"
        data-cms-section="process"
        data-cms-label="Publication Process"
      >
        <div className="container">
          <div className="section-header story-header">
            <LiveEditText
              as="span"
              path="processPage.eyebrow"
              value={processPage.eyebrow}
              className="section-eyebrow"
            />
            <LiveEditText
              as="h2"
              path="processPage.heading"
              value={processPage.heading}
              className="section-title story-page-title"
            />
            <LiveEditText
              as="p"
              path="processPage.lead"
              value={processPage.lead}
              className="section-lead"
            />
          </div>

          <div
            className={`story-grid${reducedMotion ? ' is-reduced-motion' : ''}`}
          >
            {/* Left Column: Thin Progress Bar + 5 Fixed-Cadence Editorial Steps */}
            <div className="story-steps-col">
              <div className="story-progress-rail" aria-hidden="true">
                <div
                  className="story-progress-fill"
                  style={{ height: `${progressPct}%` }}
                />
              </div>

              <ol className="story-steps" aria-label="Manuscript review stages">
                {processSteps.map((item, idx) => {
                  const isActive = idx === activeStage;
                  const isDone = idx < activeStage;
                  const actionLine =
                    AUTHOR_ACTION_LINES[idx] || item.description;

                  return (
                    <li
                      key={`${item.step}-${idx}`}
                      ref={(el) => {
                        stepRefs.current[idx] = el;
                      }}
                      className={`story-step${isActive ? ' is-active' : ''}${
                        isDone ? ' is-done' : ''
                      }${idx === 3 ? ' story-step--revision' : ''}`}
                    >
                      <button
                        type="button"
                        className="story-step__trigger"
                        aria-expanded={isActive}
                        aria-current={isActive ? 'step' : undefined}
                        onClick={() => handleSelectStep(idx)}
                        onKeyDown={(e) => handleStepKeyDown(e, idx)}
                      >
                        <span className="story-step__num" aria-hidden="true">
                          <LiveEditText
                            as="span"
                            path={`processSteps.${idx}.step`}
                            value={item.step}
                          />
                        </span>
                        <LiveEditText
                          as="span"
                          path={`processSteps.${idx}.title`}
                          value={item.title}
                          className="story-step__title"
                        />
                      </button>

                      {isActive && (
                        <motion.div
                          key={`body-${idx}`}
                          className="story-step__body"
                          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={
                            reducedMotion
                              ? { duration: 0 }
                              : { duration: 0.22, ease: 'easeOut' }
                          }
                        >
                          <div className="story-step__body-inner">
                            <span className="story-step__timeline">
                              <LiveEditText
                                as="span"
                                path={`processSteps.${idx}.timeline`}
                                value={item.timeline}
                              />
                            </span>

                            <LiveEditText
                              as="p"
                              path={`processSteps.${idx}.description`}
                              value={item.description}
                              className="story-step__desc"
                            />

                            <div className="story-step__todo">
                              <span className="story-step__todo-label">
                                What you need to do
                              </span>
                              <p className="story-step__todo-text">
                                {actionLine}
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Right Column (Desktop) / Pinned Top (Mobile): Large Pinned Manuscript Preview */}
            <div ref={previewColRef} className="story-preview-col">
              <div className="story-preview-sticky">
                <ManuscriptPaperSheet
                  stage={activeStage}
                  isApprovedBetween={approvedBetween}
                  reducedMotion={reducedMotion}
                />
                <div className="story-preview-caption" aria-live="polite">
                  <span className="story-preview-caption__count">
                    Stage {String(activeStage + 1).padStart(2, '0')} /{' '}
                    {String(totalSteps).padStart(2, '0')}
                  </span>
                  {activeStep?.title && (
                    <span className="story-preview-caption__name">
                      {activeStep.title}
                      {activeStage === 3 && approvedBetween ? ' · Approved' : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        className="section section--surface"
        data-cms-section="process"
        data-cms-label="Checklist & CTA"
      >
        <div className="container">
          <div className="about-grid">
            <div className="about-highlights" style={{ background: '#FFFFFF' }}>
              <LiveEditText
                as="h2"
                path="processPage.checklistTitle"
                value={processPage.checklistTitle}
                className="about-highlights__title"
                style={{ fontSize: '1.2rem' }}
              />
              <ul className="about-list">
                {processPage.checklist.map((item, idx) => (
                  <li key={idx}>
                    <CheckCircle2 size={18} strokeWidth={2} />
                    <LiveEditText
                      as="span"
                      path={`processPage.checklist.${idx}`}
                      value={item}
                    />
                  </li>
                ))}
              </ul>
            </div>

            <div className="cta-panel">
              <LiveEditText
                as="span"
                path="processPage.ctaEyebrow"
                value={processPage.ctaEyebrow}
                className="section-eyebrow"
              />
              <LiveEditText
                as="h2"
                path="processPage.ctaHeading"
                value={processPage.ctaHeading}
                className="section-title"
                style={{ fontSize: '1.45rem' }}
              />
              <LiveEditText
                as="p"
                path="processPage.ctaDesc"
                value={processPage.ctaDesc}
                className="cta-panel__desc"
              />
              <div className="inline-actions">
                <ProcessCtaButton />
                <Link href="/contact" className="btn btn--outline-blue">
                  Contact Office
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
