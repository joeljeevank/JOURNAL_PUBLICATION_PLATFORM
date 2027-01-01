'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Send,
} from 'lucide-react';
import { useContent } from '@/components/ContentContext';
import { SUBMIT_PAPER_URL } from '@/lib/portalConfig';
import { LiveEditText } from '@/components/LiveEditText';
import { JournalStack3D } from '@/components/JournalStack3D';
import { SubjectCoverflow } from '@/components/SubjectCoverflow';

export default function HomePage() {
  const { content } = useContent();
  const { siteInfo, homePage, callForPapers } = content;
  const cfpRef = useRef<HTMLElement | null>(null);
  const [cfpVisible, setCfpVisible] = useState(false);

  useEffect(() => {
    const el = cfpRef.current;
    if (!el) return;

    const prefersReduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || !('IntersectionObserver' in window)) {
      setCfpVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setCfpVisible(true);
          } else if (entry.boundingClientRect.top > window.innerHeight * 0.9) {
            // Reset only once scrolled well back above the section so it replays smoothly when revisiting.
            setCfpVisible(false);
          }
        });
      },
      { threshold: 0.38, rootMargin: '0px 0px -70px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      {/* Shared seamless canvas flowing Hero into Call for Papers */}
      <div className="hero-cfp-flow">
        {/* 1. Original Hero Banner + 3D Floating Journal Stack */}
        <section
          id="home"
          className="hero"
          data-cms-section="site"
          data-cms-label="Hero & Site Branding"
        >
        {/* Subtle ambient radial glows only (no watermark logo or strokes) */}
        <div className="hero-backdrop" aria-hidden="true">
          <span className="hero-backdrop__glow hero-backdrop__glow--blue" />
          <span className="hero-backdrop__glow hero-backdrop__glow--gold" />
        </div>

        <div className="container hero__content hero__content--split">
          <div className="hero__text">
            <LiveEditText
              as="span"
              path="siteInfo.shortTagline"
              value={siteInfo.shortTagline}
              className="hero__eyebrow hero-enter hero-enter--1"
            />
            <LiveEditText
              as="h1"
              path="siteInfo.journalName"
              value={siteInfo.journalName}
              className="hero__title hero-enter hero-enter--2"
            />
            <LiveEditText
              as="p"
              path="siteInfo.oneLineSubject"
              value={siteInfo.oneLineSubject}
              className="hero__desc hero-enter hero-enter--3"
            />
            <div className="hero__actions hero-enter hero-enter--4">
              <a href={SUBMIT_PAPER_URL} className="btn btn--gold">
                <Send size={16} strokeWidth={2} />
                Submit Your Paper
              </a>
              <Link href="/papers" className="btn btn--blue">
                <BookOpen size={16} strokeWidth={2} />
                Read Published Papers
              </Link>
            </div>
          </div>

          <JournalStack3D />
        </div>
      </section>

      {/* 2. Call for Papers Announcements */}
      <section
        ref={cfpRef}
        className={`section cfp-section ${cfpVisible ? 'is-landed' : ''}`}
        aria-labelledby="cfp-heading"
        data-cms-section="home"
        data-cms-label="Call for Papers"
      >
        <div className="container">
          <div className="section-header">
            <LiveEditText
              as="span"
              path="homePage.cfpEyebrow"
              value={homePage.cfpEyebrow}
              className="section-eyebrow"
            />
            <h2 id="cfp-heading" className="section-title">
              <LiveEditText
                as="span"
                path="homePage.cfpHeading"
                value={homePage.cfpHeading}
              />
            </h2>
            <LiveEditText
              as="p"
              path="homePage.cfpLead"
              value={homePage.cfpLead}
              className="section-lead"
            />
          </div>

          <div className="cfp-grid">
            {callForPapers.map((item, idx) => (
              <div
                key={item.id}
                className={`cfp-paper-wrap ${idx % 2 === 0 ? 'cfp-paper-wrap--left' : 'cfp-paper-wrap--right'}`}
                style={{ '--paper-delay': `${idx * 0.22}s` } as CSSProperties}
              >
                <article className="cfp-paper">
                  <div className="cfp-paper__letterhead">
                    <LiveEditText
                      as="span"
                      path="siteInfo.journalName"
                      value={siteInfo.journalName}
                    />
                    <LiveEditText
                      as="span"
                      path={`callForPapers.${idx}.issueLabel`}
                      value={item.issueLabel}
                    />
                  </div>

                  <div className="cfp-paper__meta">
                    <LiveEditText
                      as="span"
                      path={`callForPapers.${idx}.badge`}
                      value={item.badge}
                      className="cfp-stamp"
                    />
                  </div>

                  <LiveEditText
                    as="h3"
                    path={`callForPapers.${idx}.title`}
                    value={item.title}
                    className="cfp-paper__title"
                  />
                  <LiveEditText
                    as="p"
                    path={`callForPapers.${idx}.summary`}
                    value={item.summary}
                    className="cfp-paper__summary"
                  />

                  <div className="cfp-paper__footer">
                    <span className="cfp-deadline">
                      <Calendar size={16} strokeWidth={2} />
                      <span>
                        Last Date:{' '}
                        <LiveEditText
                          as="span"
                          path={`callForPapers.${idx}.lastDate`}
                          value={item.lastDate}
                        />
                      </span>
                    </span>
                    <Link
                      href="/publication-process"
                      className="btn btn--outline-blue btn--sm"
                    >
                      Publication Process
                      <ArrowRight size={14} strokeWidth={2} />
                    </Link>
                  </div>
                </article>
              </div>
            ))}
          </div>
        </div>
      </section>
      </div>

      {/* 3. Subject Areas */}
      <section
        className="section section--surface"
        aria-labelledby="subjects-heading"
        data-cms-section="home"
        data-cms-label="Subject Areas"
      >
        <div className="container">
          <div className="section-header">
            <LiveEditText
              as="span"
              path="homePage.subjectsEyebrow"
              value={homePage.subjectsEyebrow}
              className="section-eyebrow"
            />
            <h2 id="subjects-heading" className="section-title">
              <LiveEditText
                as="span"
                path="homePage.subjectsHeading"
                value={homePage.subjectsHeading}
              />
            </h2>
            <LiveEditText
              as="p"
              path="homePage.subjectsLead"
              value={homePage.subjectsLead}
              className="section-lead"
            />
          </div>

          <SubjectCoverflow />
        </div>
      </section>
    </>
  );
}
