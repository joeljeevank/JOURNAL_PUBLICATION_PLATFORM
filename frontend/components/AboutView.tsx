'use client';

import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { useContent } from '@/components/ContentContext';
import { LiveEditText } from '@/components/LiveEditText';

export function AboutView() {
  const { content } = useContent();
  const { aboutPage, quickFacts } = content;

  return (
    <>
      <section
        className="section"
        data-cms-section="about"
        data-cms-label="About Page"
      >
        <div className="container">
          <div className="about-grid">
            <div className="about-copy">
              <div className="section-header" style={{ marginBottom: 20 }}>
                <LiveEditText
                  as="span"
                  path="aboutPage.eyebrow"
                  value={aboutPage.eyebrow}
                  className="section-eyebrow"
                />
                <LiveEditText
                  as="h2"
                  path="aboutPage.heading"
                  value={aboutPage.heading}
                  className="section-title"
                />
              </div>
              {aboutPage.paragraphs.map((paragraph, index) => (
                <LiveEditText
                  key={index}
                  as="p"
                  path={`aboutPage.paragraphs.${index}`}
                  value={paragraph}
                />
              ))}

              <div className="inline-actions">
                <Link href="/publication-process" className="btn btn--blue">
                  Publication Process
                  <ArrowRight size={16} strokeWidth={2} />
                </Link>
                <Link href="/editorial-board" className="btn btn--outline-blue">
                  Editorial Board
                </Link>
              </div>

              {aboutPage.disclaimer && (
                <LiveEditText
                  as="p"
                  path="aboutPage.disclaimer"
                  value={aboutPage.disclaimer}
                  className="placeholder-note"
                />
              )}
            </div>

            <aside className="about-highlights" aria-label="Editorial standards">
              <LiveEditText
                as="h3"
                path="aboutPage.standardsTitle"
                value={aboutPage.standardsTitle}
                className="about-highlights__title"
              />
              <ul className="about-list">
                {aboutPage.standards.map((item, idx) => (
                  <li key={idx}>
                    <CheckCircle2 size={18} strokeWidth={2} />
                    <LiveEditText
                      as="span"
                      path={`aboutPage.standards.${idx}`}
                      value={item}
                    />
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        </div>
      </section>

      <section
        className="section section--surface"
        data-cms-section="about"
        data-cms-label="Journal Details"
      >
        <div className="container">
          <div className="section-header">
            <LiveEditText
              as="span"
              path="aboutPage.factsEyebrow"
              value={aboutPage.factsEyebrow}
              className="section-eyebrow"
            />
            <LiveEditText
              as="h2"
              path="aboutPage.factsHeading"
              value={aboutPage.factsHeading}
              className="section-title"
            />
          </div>
          <div className="facts-grid">
            {quickFacts.map((fact, idx) => (
              <article key={idx} className="fact-card">
                <LiveEditText
                  as="p"
                  path={`quickFacts.${idx}.label`}
                  value={fact.label}
                  className="fact-card__label"
                />
                <LiveEditText
                  as="p"
                  path={`quickFacts.${idx}.value`}
                  value={fact.value}
                  className="fact-card__value"
                />
                <LiveEditText
                  as="p"
                  path={`quickFacts.${idx}.note`}
                  value={fact.note}
                  className="fact-card__note"
                />
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
