'use client';

import type { MouseEvent as ReactMouseEvent } from 'react';
import {
  MotionConfig,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { useContent } from '@/components/ContentContext';
import './journal-stack-3d.css';

export function JournalStack3D() {
  const { content } = useContent();
  const prefersReduced = useReducedMotion();
  const { siteInfo, callForPapers, quickFacts } = content;

  const primaryCfp = callForPapers[0];
  const secondaryCfp = callForPapers[1] ?? callForPapers[0];

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 120, damping: 20, mass: 0.6 });
  const smoothY = useSpring(pointerY, { stiffness: 120, damping: 20, mass: 0.6 });

  const coverRotateY = useTransform(smoothX, [-0.5, 0.5], [-12, 12]);
  const coverRotateX = useTransform(smoothY, [-0.5, 0.5], [10, -10]);
  const coverShiftX = useTransform(smoothX, [-0.5, 0.5], [-10, 10]);
  const coverShiftY = useTransform(smoothY, [-0.5, 0.5], [-8, 8]);

  const backLeftX = useTransform(smoothX, [-0.5, 0.5], [-26, 26]);
  const backLeftY = useTransform(smoothY, [-0.5, 0.5], [-20, 20]);
  const backRightX = useTransform(smoothX, [-0.5, 0.5], [22, -22]);
  const backRightY = useTransform(smoothY, [-0.5, 0.5], [16, -16]);

  const sheenX = useTransform(smoothX, [-0.5, 0.5], ['15%', '85%']);
  const sheenY = useTransform(smoothY, [-0.5, 0.5], ['15%', '85%']);
  const sheenBg = useMotionTemplate`radial-gradient(circle 250px at ${sheenX} ${sheenY}, rgba(255, 226, 138, 0.24), transparent 65%)`;

  const handleMove = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (prefersReduced) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(Math.max(-0.5, Math.min(0.5, x)));
    pointerY.set(Math.max(-0.5, Math.min(0.5, y)));
  };

  const handleLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="jstack-stage"
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        aria-label="3D preview of journal publications"
      >
        <div className="jstack-wrap">
          {secondaryCfp && (
            <motion.div
              className="jstack-sheet jstack-sheet--left"
              style={
                prefersReduced
                  ? { rotate: -13, z: -60 }
                  : { x: backLeftX, y: backLeftY, rotate: -13, z: -60 }
              }
              animate={prefersReduced ? undefined : { y: [0, -10, 0] }}
              transition={
                prefersReduced
                  ? undefined
                  : { duration: 6.4, repeat: Infinity, ease: 'easeInOut' }
              }
              aria-hidden="true"
            >
              <div className="jstack-sheet__texture" />
              <span className="jstack-sheet__kicker">{secondaryCfp.badge}</span>
              <h3 className="jstack-sheet__title">{secondaryCfp.title}</h3>
              <p className="jstack-sheet__meta">{secondaryCfp.issueLabel}</p>
              <div className="jstack-sheet__lines">
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
            </motion.div>
          )}

          {primaryCfp && (
            <motion.div
              className="jstack-sheet jstack-sheet--right"
              style={
                prefersReduced
                  ? { rotate: 11, z: -30 }
                  : { x: backRightX, y: backRightY, rotate: 11, z: -30 }
              }
              animate={prefersReduced ? undefined : { y: [0, 12, 0] }}
              transition={
                prefersReduced
                  ? undefined
                  : { duration: 7.2, repeat: Infinity, ease: 'easeInOut' }
              }
              aria-hidden="true"
            >
              <div className="jstack-sheet__texture" />
              <span className="jstack-sheet__kicker">{primaryCfp.badge}</span>
              <h3 className="jstack-sheet__title">{primaryCfp.title}</h3>
              <p className="jstack-sheet__meta">
                {primaryCfp.issueLabel}
                <br />
                Last Date: {primaryCfp.lastDate}
              </p>
              <div className="jstack-sheet__lines">
                <span />
                <span />
                <span />
                <span />
              </div>
            </motion.div>
          )}

          <motion.div
            className="jstack-cover"
            style={
              prefersReduced
                ? { z: 40 }
                : {
                    rotateX: coverRotateX,
                    rotateY: coverRotateY,
                    x: coverShiftX,
                    y: coverShiftY,
                    z: 40,
                  }
            }
            initial={prefersReduced ? false : { opacity: 1, scale: 0.96, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="jstack-cover__spine" aria-hidden="true" />
            {!prefersReduced && (
              <motion.div
                className="jstack-cover__sheen"
                style={{ background: sheenBg }}
                aria-hidden="true"
              />
            )}
            <div className="jstack-cover__frame">
              <span className="jstack-cover__top">{siteInfo.collegeName}</span>
              <div className="jstack-cover__crest">
                <img
                  src={siteInfo.logoSrc || '/college-logo.png'}
                  alt={`${siteInfo.collegeName} crest logo`}
                  width={62}
                  height={62}
                />
              </div>
              <div>
                <h2 className="jstack-cover__title">{siteInfo.journalName}</h2>
                <div className="jstack-cover__rule" />
                <p className="jstack-cover__issue">
                  {primaryCfp ? primaryCfp.issueLabel : siteInfo.shortTagline}
                </p>
              </div>
              <div className="jstack-cover__bottom">
                <span>{quickFacts[0]?.value || 'Bi-Annual'}</span>
                <span>{quickFacts[1]?.value || 'Double-Blind'}</span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </MotionConfig>
  );
}
