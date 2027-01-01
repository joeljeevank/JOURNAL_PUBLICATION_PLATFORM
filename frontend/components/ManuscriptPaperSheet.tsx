'use client';

import { AnimatePresence, motion } from 'framer-motion';

interface ManuscriptPaperSheetProps {
  stage: number; // 0..4
  isApprovedBetween?: boolean;
  reducedMotion: boolean;
}

const CHECK_ITEMS = [
  { label: 'Format & layout', delay: 0.25 },
  { label: 'Journal scope', delay: 0.45 },
  { label: 'Originality scan', delay: 0.65 },
];

export function ManuscriptPaperSheet({
  stage,
  isApprovedBetween = false,
  reducedMotion,
}: ManuscriptPaperSheetProps) {
  const spring = reducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 220, damping: 26, mass: 0.9 };

  const easeTransition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const };

  const isCheck = stage === 1;
  const isReview = stage === 2;
  const isRevision = stage === 3;
  const isPublished = stage === 4;
  const showApprovedSeal = isRevision && isApprovedBetween;

  const isBlinded = stage === 2 || stage === 3;
  const versionLabel = stage >= 3 ? 'v2' : 'v1';

  return (
    <div className="story-preview-stage" aria-hidden="true">
      {/* Stages 0..3: Scholarly Manuscript Page */}
      <motion.div
        className={`story-sheet${isPublished ? ' is-hidden' : ''}`}
        initial={false}
        animate={{
          opacity: isPublished ? 0 : 1,
          scale: isPublished ? 0.9 : 1,
          y: isPublished ? 12 : 0,
          rotateY: isPublished ? -14 : 0,
        }}
        transition={spring}
      >
        {/* Top editorial running head & flipping version badge */}
        <div className="story-sheet__head">
          <span className="story-sheet__journal">THE CAMPUS SCHOLAR · MANUSCRIPT</span>
          <div className="story-sheet__ver-slot">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={versionLabel}
                className={`story-sheet__ver${
                  isRevision ? ' story-sheet__ver--v2' : ''
                }`}
                initial={
                  reducedMotion ? false : { rotateX: -85, opacity: 0, y: -3 }
                }
                animate={{ rotateX: 0, opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { rotateX: 85, opacity: 0, y: 3 }}
                transition={
                  reducedMotion ? { duration: 0 } : { duration: 0.28, ease: 'easeOut' }
                }
              >
                {versionLabel}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>

        {/* Stage 1: Downward scan line across the manuscript */}
        {isCheck && !reducedMotion && (
          <motion.div
            key={`scan-${stage}`}
            className="story-sheet__scan"
            initial={{ y: 42, opacity: 0 }}
            animate={{
              y: [42, 316, 170],
              opacity: [0, 1, 0.95, 0],
            }}
            transition={{ duration: 1.55, ease: 'easeInOut' }}
          />
        )}

        {/* Paper Title */}
        <div className="story-sheet__title-block">
          <p className="story-sheet__doc-title">
            Predictive Models for Sustainable Urban Water Systems
          </p>
        </div>

        {/* Author Byline (visible in Submit / Check; blacked out in Peer Review / Revision) */}
        <div className="story-sheet__byline">
          <motion.span
            className="story-sheet__byline-text"
            animate={{ opacity: isBlinded ? 0.14 : 1 }}
            transition={easeTransition}
          >
            By R. Meenakshi · Dept. of Applied Sciences
          </motion.span>

          <motion.span
            className="story-sheet__redact"
            initial={false}
            animate={{
              scaleX: isBlinded ? 1 : 0,
              opacity: isBlinded ? 1 : 0,
            }}
            transition={easeTransition}
          />

          <motion.span
            className="story-sheet__blind-pill"
            initial={false}
            animate={{
              opacity: isBlinded ? 1 : 0,
              x: isBlinded ? 0 : 6,
            }}
            transition={easeTransition}
          >
            Double-blind
          </motion.span>
        </div>

        <div className="story-sheet__divider" />

        {/* Body Abstract & Methods */}
        <div className="story-sheet__section">
          <span className="story-sheet__subhead">ABSTRACT</span>
          <p className="story-sheet__excerpt">
            This study evaluates forecasting accuracy across municipal reservoirs
            using regional climate telemetry.
          </p>

          {/* Highlighted lines during Peer Review */}
          <div
            className={`story-sheet__passage${
              isReview ? ' is-highlighted' : ''
            }`}
          >
            <span className="story-sheet__line story-sheet__line--full" />
            <span className="story-sheet__line story-sheet__line--mid" />
          </div>
        </div>

        {/* Section 2: Revision target sentence + replacement */}
        <div className="story-sheet__section">
          <span className="story-sheet__subhead">2. METHODOLOGY</span>

          <div
            className={`story-sheet__revision-row${
              isReview ? ' is-highlighted-blue' : ''
            }`}
          >
            <div className="story-sheet__old-line">
              <span
                className={`story-sheet__old-text${
                  isRevision ? ' is-dimmed' : ''
                }`}
              >
                Analysis uses archival 2019 sensor readings from three zones.
              </span>
              <motion.span
                className="story-sheet__strike"
                initial={false}
                animate={{
                  scaleX: isRevision ? 1 : 0,
                  opacity: isRevision ? 1 : 0,
                }}
                transition={easeTransition}
              />
            </div>

            <motion.div
              className="story-sheet__new-line"
              initial={false}
              animate={{
                opacity: isRevision ? 1 : 0,
                y: isRevision ? 0 : 6,
                height: isRevision ? 'auto' : 0,
              }}
              transition={easeTransition}
            >
              <span className="story-sheet__new-tag">v2 edit</span>
              <span className="story-sheet__new-text">
                Updated with 2024–25 continuous telemetry (n = 412 stations).
              </span>
            </motion.div>
          </div>

          <div className="story-sheet__line-group">
            <span className="story-sheet__line story-sheet__line--long" />
            <span className="story-sheet__line story-sheet__line--short" />
          </div>
        </div>

        {/* Stage 1 (Initial Check): Verification Ticks */}
        <motion.div
          className="story-sheet__checks"
          initial={false}
          animate={{
            opacity: isCheck ? 1 : 0,
            y: isCheck ? 0 : 6,
          }}
          transition={easeTransition}
        >
          {CHECK_ITEMS.map((item) => (
            <motion.div
              key={item.label}
              className="story-check-chip"
              initial={false}
              animate={{
                opacity: isCheck ? 1 : 0,
                scale: isCheck ? 1 : 0.9,
              }}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { duration: 0.25, delay: isCheck ? item.delay : 0 }
              }
            >
              <svg
                viewBox="0 0 16 16"
                width="14"
                height="14"
                className="story-check-chip__icon"
              >
                <circle cx="8" cy="8" r="7" fill="#15803D" />
                <path
                  d="M4.6 8.2L6.9 10.5L11.5 5.6"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{item.label}</span>
            </motion.div>
          ))}
        </motion.div>

        {/* Stage 2 (Peer Review): Margin Comments Popping In */}
        <motion.div
          className="story-margin-note story-margin-note--top"
          initial={false}
          animate={{
            opacity: isReview ? 1 : 0,
            x: isReview ? 0 : 12,
            scale: isReview ? 1 : 0.92,
          }}
          transition={spring}
        >
          <span className="story-margin-note__who">Reviewer 1</span>
          <span className="story-margin-note__msg">Clarify sample size</span>
        </motion.div>

        <motion.div
          className="story-margin-note story-margin-note--bottom"
          initial={false}
          animate={{
            opacity: isReview ? 1 : 0,
            x: isReview ? 0 : 12,
            scale: isReview ? 1 : 0.92,
          }}
          transition={{
            ...spring,
            delay: reducedMotion || !isReview ? 0 : 0.14,
          }}
        >
          <span className="story-margin-note__who">Reviewer 2</span>
          <span className="story-margin-note__msg">Update 2024 dataset</span>
        </motion.div>

        {/* Between Revision & Publish scroll zone: Approved Symbol on right-side animation */}
        <motion.div
          className="story-approved-seal"
          initial={false}
          animate={
            showApprovedSeal
              ? { opacity: 1, scale: 1, rotate: -6, y: 0 }
              : { opacity: 0, scale: 1.24, rotate: -12, y: 6 }
          }
          transition={
            reducedMotion
              ? { duration: 0 }
              : {
                  type: 'spring',
                  stiffness: 320,
                  damping: 22,
                }
          }
        >
          <svg
            viewBox="0 0 20 20"
            width="16"
            height="16"
            className="story-approved-seal__icon"
          >
            <circle cx="10" cy="10" r="9" fill="#15803D" />
            <path
              d="M5.8 10.3L8.6 13.1L14.4 7.1"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>APPROVED</span>
        </motion.div>
      </motion.div>

      {/* Stage 4: Navy Journal Cover + Gold "PUBLISHED" Stamp */}
      <motion.div
        className={`story-cover${isPublished ? ' is-visible' : ''}`}
        initial={false}
        animate={{
          opacity: isPublished ? 1 : 0,
          scale: isPublished ? 1 : 0.9,
          rotateY: isPublished ? 0 : 16,
        }}
        transition={spring}
      >
        <div className="story-cover__spine" />
        <div className="story-cover__frame">
          <div className="story-cover__top">
            <span className="story-cover__kicker">
              MADRAS CHRISTIAN COLLEGE
            </span>
            {/* Minimal inline SVG scholarly open-book emblem */}
            <svg
              className="story-cover__emblem"
              viewBox="0 0 48 36"
              width="42"
              height="32"
              fill="none"
            >
              <path
                d="M24 8C19 5.5 11.5 5.5 5 7.5V29.5C11.5 27.5 19 27.5 24 30C29 27.5 36.5 27.5 43 29.5V7.5C36.5 5.5 29 5.5 24 8Z"
                stroke="#E0A526"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <line
                x1="24"
                y1="8"
                x2="24"
                y2="30"
                stroke="#E0A526"
                strokeWidth="1.4"
              />
            </svg>
          </div>

          <div className="story-cover__title-wrap">
            <span className="story-cover__title">The Campus Scholar</span>
            <span className="story-cover__subtitle">
              Peer-Reviewed Multidisciplinary Journal
            </span>
          </div>

          <div className="story-cover__bottom">
            <span className="story-cover__issue">OPEN ACCESS · PEER-REVIEWED</span>
            <motion.span
              className="story-cover__stamp"
              initial={false}
              animate={
                isPublished
                  ? { opacity: 1, scale: 1, rotate: -8 }
                  : { opacity: 0, scale: 1.35, rotate: -14 }
              }
              transition={{
                ...spring,
                delay: reducedMotion || !isPublished ? 0 : 0.16,
              }}
            >
              PUBLISHED
            </motion.span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
