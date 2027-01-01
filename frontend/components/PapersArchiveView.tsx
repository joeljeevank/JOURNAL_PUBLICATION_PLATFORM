'use client';

import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Calendar, Download, ExternalLink, FileText, Search } from 'lucide-react';
import { BACKEND_URL, SUBMIT_PAPER_URL } from '@/lib/portalConfig';

interface PublishedPaper {
  paper_id: number;
  title: string;
  abstract: string;
  keywords: string | null;
  subject_area: string | null;
  authors: string | null;
  department: string | null;
  affiliations: string | null;
  volume: string | null;
  issue: string | null;
  doi: string | null;
  copyright: string | null;
  published_version: number;
  published_at: string | null;
}

function formatDate(raw: string | null): string {
  if (!raw) return 'Recently Published';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return 'Recently Published';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function splitKeywords(raw: string | null): string[] {
  return String(raw || '')
    .split(/[,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

export function PapersArchiveView() {
  const [papers, setPapers] = useState<PublishedPaper[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>('All');
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    fetch(`${BACKEND_URL}/api/published-papers`, {
      headers: { Accept: 'application/json' },
      credentials: 'include',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load published papers.');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setPapers(Array.isArray(data.papers) ? data.papers : []);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach the journal server to load published papers.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    papers.forEach((p) => {
      if (p.subject_area) set.add(p.subject_area);
    });
    return ['All', ...Array.from(set)];
  }, [papers]);

  const filteredPapers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return papers.filter((p) => {
      if (subjectFilter !== 'All' && p.subject_area !== subjectFilter) return false;
      if (!q) return true;
      return (
        String(p.title || '').toLowerCase().includes(q) ||
        String(p.authors || '').toLowerCase().includes(q) ||
        String(p.department || '').toLowerCase().includes(q) ||
        String(p.affiliations || '').toLowerCase().includes(q) ||
        String(p.subject_area || '').toLowerCase().includes(q) ||
        String(p.keywords || '').toLowerCase().includes(q) ||
        String(p.abstract || '').toLowerCase().includes(q)
      );
    });
  }, [papers, query, subjectFilter]);

  function toggleAbstract(id: number) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <section className="section papers-archive-section" aria-label="Published Papers Archive">
      <div className="container">
        <div className="papers-archive-head">
          <div>
            <span className="section-eyebrow">Published Journal Archive</span>
            <h1 className="section-title papers-archive-title">Published Papers</h1>
            <p className="section-lead">
              Peer-reviewed student manuscripts approved by reviewers and published by the Managing Editor in{' '}
              <em>The Campus Scholar</em>.
            </p>
          </div>
          {!loading && !error && (
            <div className="papers-archive-count" aria-live="polite">
              <strong>{papers.length}</strong>
              <span>{papers.length === 1 ? 'Published Article' : 'Published Articles'}</span>
            </div>
          )}
        </div>

        {/* Filter & Search Bar */}
        <div className="papers-toolbar">
          <div className="papers-search-wrap">
            <Search size={16} strokeWidth={2} className="papers-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="papers-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, author, department, keywords..."
              aria-label="Search published papers"
            />
          </div>

          {subjects.length > 1 && (
            <div className="papers-subject-pills" role="group" aria-label="Filter by subject area">
              {subjects.map((sub) => {
                const isActive = subjectFilter === sub;
                return (
                  <button
                    key={sub}
                    type="button"
                    className={`papers-subject-pill${isActive ? ' is-active' : ''}`}
                    aria-pressed={isActive}
                    onClick={() => setSubjectFilter(sub)}
                  >
                    {sub}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading && (
          <div className="papers-archive-grid" aria-busy="true" aria-label="Loading published papers">
            {[1, 2].map((n) => (
              <div key={n} className="paper-archive-card paper-archive-card--skeleton">
                <div className="paper-skel paper-skel--meta" />
                <div className="paper-skel paper-skel--title" />
                <div className="paper-skel paper-skel--author" />
                <div className="paper-skel paper-skel--body" />
                <div className="paper-skel paper-skel--actions" />
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="papers-empty-card" role="alert">
            <FileText size={38} strokeWidth={1.6} aria-hidden="true" />
            <h2>Unable to Load Published Papers</h2>
            <p>{error}</p>
            <button
              type="button"
              className="btn btn--outline-navy btn--sm"
              onClick={() => window.location.reload()}
            >
              Try Again
            </button>
          </div>
        )}

        {!loading && !error && papers.length === 0 && (
          <div className="papers-empty-card">
            <BookOpen size={40} strokeWidth={1.6} aria-hidden="true" />
            <h2>No Published Papers Yet</h2>
            <p>
              Manuscripts published by the Managing Editor will appear here once finalized. Have research ready to share?
            </p>
            <a href={SUBMIT_PAPER_URL} className="btn btn--gold btn--sm">
              Submit a Paper
            </a>
          </div>
        )}

        {!loading && !error && papers.length > 0 && filteredPapers.length === 0 && (
          <div className="papers-empty-card">
            <Search size={36} strokeWidth={1.6} aria-hidden="true" />
            <h2>No Matching Articles</h2>
            <p>Try a different keyword or clear the subject filter.</p>
            <button
              type="button"
              className="btn btn--outline-navy btn--sm"
              onClick={() => {
                setQuery('');
                setSubjectFilter('All');
              }}
            >
              Reset Filters
            </button>
          </div>
        )}

        {!loading && !error && filteredPapers.length > 0 && (
          <div className="papers-archive-grid">
            {filteredPapers.map((paper) => {
              const articleUrl = `${BACKEND_URL}/published/${encodeURIComponent(String(paper.paper_id))}`;
              const pdfUrl = `${BACKEND_URL}/papers/${encodeURIComponent(String(paper.paper_id))}/published-pdf`;
              const kws = splitKeywords(paper.keywords);
              const isExpanded = Boolean(expandedIds[paper.paper_id]);
              const isLongAbstract = (paper.abstract || '').length > 260;

              return (
                <article key={paper.paper_id} className="paper-archive-card">
                  <div className="paper-archive-card__top">
                    <div className="paper-archive-card__tags">
                      <span className="paper-tag paper-tag--published">Published</span>
                      {paper.subject_area && (
                        <span className="paper-tag paper-tag--subject">{paper.subject_area}</span>
                      )}
                    </div>

                    <span className="paper-archive-card__date">
                      <Calendar size={14} strokeWidth={2} aria-hidden="true" />
                      <span>{formatDate(paper.published_at)}</span>
                    </span>
                  </div>

                  <h2 className="paper-archive-card__title">
                    <a
                      href={articleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {paper.title}
                    </a>
                  </h2>

                  <div className="paper-archive-card__byline">
                    <div className="paper-archive-card__authors">
                      {paper.authors || 'Student Researcher'}
                    </div>
                    {(paper.department || paper.affiliations) && (
                      <div className="paper-archive-card__affil">
                        {[paper.department, paper.affiliations].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>

                  <div className="paper-archive-card__abstract-wrap">
                    <p
                      className={`paper-archive-card__abstract${
                        isExpanded ? ' is-expanded' : ''
                      }`}
                    >
                      {paper.abstract}
                    </p>
                    {isLongAbstract && (
                      <button
                        type="button"
                        className="paper-readmore-btn"
                        onClick={() => toggleAbstract(paper.paper_id)}
                      >
                        {isExpanded ? 'Show less' : 'Read full abstract'}
                      </button>
                    )}
                  </div>

                  {kws.length > 0 && (
                    <div className="paper-archive-card__keywords" aria-label="Keywords">
                      {kws.slice(0, 6).map((kw) => (
                        <span key={kw} className="paper-kw-chip">
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="paper-archive-card__foot">
                    <div className="paper-archive-card__meta">
                      <span>Version {paper.published_version || 1}</span>
                      {paper.doi && <span>DOI: {paper.doi}</span>}
                    </div>
                    <div className="paper-archive-card__actions">
                      <a
                        href={articleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--navy btn--sm"
                      >
                        <ExternalLink size={14} strokeWidth={2.2} aria-hidden="true" />
                        <span>Read Article</span>
                      </a>
                      <a
                        href={pdfUrl}
                        className="btn btn--outline-blue btn--sm"
                      >
                        <Download size={14} strokeWidth={2.2} aria-hidden="true" />
                        <span>Download PDF</span>
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
