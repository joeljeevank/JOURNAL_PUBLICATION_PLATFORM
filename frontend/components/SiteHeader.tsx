'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search, X } from 'lucide-react';
import { NAV_LINKS } from '@/data/journalContent';
import { useContent } from '@/components/ContentContext';
import { SUBMIT_PAPER_URL } from '@/lib/portalConfig';
import { LiveEditText } from '@/components/LiveEditText';

export function SiteHeader() {
  const pathname = usePathname();
  const { content } = useContent();
  const { siteInfo, callForPapers, subjectAreas, processSteps, quickFacts } =
    content;
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const mobileSearchWrapRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!searchOpen) return;
    searchInputRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchOpen(false);
      }
    };

    const onClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inDesktop = searchWrapRef.current?.contains(target);
      const inMobile = mobileSearchWrapRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setSearchOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [searchOpen]);

  const searchableItems = [
    ...callForPapers.map((item) => ({
      id: item.id,
      type: 'Announcement',
      title: item.title,
      detail: `Last Date: ${item.lastDate}`,
      href: '/#cfp-heading',
    })),
    ...subjectAreas.map((area) => ({
      id: area.id,
      type: 'Subject Area',
      title: area.title,
      detail: area.description,
      href: '/#subjects-heading',
    })),
    ...processSteps.map((step) => ({
      id: `step-${step.step}`,
      type: 'Publication Process',
      title: `${step.step}. ${step.title}`,
      detail: step.description,
      href: '/publication-process',
    })),
    {
      id: 'published-papers-archive',
      type: 'Papers',
      title: 'Published Papers Archive',
      detail: 'Browse peer-reviewed articles published in The Campus Scholar.',
      href: '/papers',
    },
    ...quickFacts.map((fact) => ({
      id: `fact-${fact.label}`,
      type: 'About / Quick Fact',
      title: `${fact.label}: ${fact.value}`,
      detail: fact.note,
      href: '/about',
    })),
  ];

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredResults = normalizedQuery
    ? searchableItems.filter(
        (entry) =>
          entry.title.toLowerCase().includes(normalizedQuery) ||
          entry.detail.toLowerCase().includes(normalizedQuery) ||
          entry.type.toLowerCase().includes(normalizedQuery)
      )
    : [];

  return (
    <>
      {/* Sticky Header */}
      <header
        className="site-header"
        data-cms-section="site"
        data-cms-label="Header & Branding"
      >
        <div className="container header__inner">
          <Link href="/" className="brand" onClick={() => setMenuOpen(false)}>
            <span className="logo-frame">
              <img
                src={siteInfo.logoSrc || '/college-logo.png'}
                alt="Madras Christian College crest logo"
                width={48}
                height={48}
              />
            </span>
            <span className="brand__text">
              <LiveEditText
                as="span"
                path="siteInfo.journalName"
                value={siteInfo.journalName}
                className="brand__title"
              />
              <LiveEditText
                as="span"
                path="siteInfo.collegeName"
                value={siteInfo.collegeName}
                className="brand__sub"
              />
            </span>
          </Link>

          <nav className="nav-desktop" aria-label="Primary navigation">
            <ul className="nav-list">
              {NAV_LINKS.map((link) => {
                const isActive =
                  link.href === '/'
                    ? pathname === '/'
                    : pathname === link.href || pathname.startsWith(`${link.href}/`);
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className={`nav-link ${isActive ? 'is-active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      {link.label}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="header-actions">
              <a href={SUBMIT_PAPER_URL} className="btn btn--gold btn--sm">
                Submit Paper
              </a>

              <div className="inline-search" ref={searchWrapRef}>
                <div className={`inline-search__box ${searchOpen ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="inline-search__trigger"
                    aria-label={searchOpen ? 'Search' : 'Open search'}
                    aria-expanded={searchOpen}
                    onClick={() => {
                      if (!searchOpen) {
                        setSearchOpen(true);
                      } else {
                        searchInputRef.current?.focus();
                      }
                    }}
                  >
                    <Search size={18} strokeWidth={2.1} />
                  </button>
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search..."
                    className="inline-search__input"
                    aria-label="Search journal"
                    tabIndex={searchOpen ? 0 : -1}
                  />
                  <button
                    type="button"
                    className="inline-search__close"
                    aria-label="Close search"
                    tabIndex={searchOpen ? 0 : -1}
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>

                {searchOpen && searchQuery.trim().length > 0 && (
                  <div className="inline-search__dropdown">
                    {filteredResults.length > 0 ? (
                      filteredResults.map((item) => (
                        <Link
                          key={item.id}
                          href={item.href}
                          className="search-result"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                        >
                          <span className="search-result__type">{item.type}</span>
                          <span className="search-result__title">{item.title}</span>
                          <span className="search-result__detail">{item.detail}</span>
                        </Link>
                      ))
                    ) : (
                      <p className="search-modal__empty">
                        No matches for &ldquo;{searchQuery}&rdquo;. Full archive
                        search is coming soon.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </nav>

          <div className="mobile-controls">
            <button
              type="button"
              className="search-icon-btn"
              aria-label={searchOpen ? 'Close search' : 'Search journal'}
              onClick={() => {
                setMenuOpen(false);
                setSearchOpen((prev) => !prev);
              }}
            >
              {searchOpen ? (
                <X size={18} strokeWidth={2.1} />
              ) : (
                <Search size={18} strokeWidth={2.1} />
              )}
            </button>
            <button
              type="button"
              className="menu-toggle"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              onClick={() => {
                setSearchOpen(false);
                setMenuOpen((prev) => !prev);
              }}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {/* Mobile Inline Search Row */}
        {searchOpen && (
          <div className="mobile-search-bar" ref={mobileSearchWrapRef}>
            <div className="inline-search__box inline-search__box--mobile">
              <Search size={16} className="inline-search__icon" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search subjects, announcements, editorial roles..."
                className="inline-search__input"
                aria-label="Search journal"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  className="inline-search__close"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            {searchQuery.trim().length > 0 && (
              <div className="mobile-search-results">
                {filteredResults.length > 0 ? (
                  filteredResults.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="search-result"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                      }}
                    >
                      <span className="search-result__type">{item.type}</span>
                      <span className="search-result__title">{item.title}</span>
                      <span className="search-result__detail">{item.detail}</span>
                    </Link>
                  ))
                ) : (
                  <p className="search-modal__empty">
                    No matches for &ldquo;{searchQuery}&rdquo;. Full archive search is
                    coming soon.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Mobile Drawer Menu */}
        <nav
          className={`nav-mobile ${menuOpen ? 'is-open' : ''}`}
          aria-label="Mobile navigation"
        >
          <ul className="nav-mobile__list">
            {NAV_LINKS.map((link) => {
              const isActive =
                link.href === '/'
                  ? pathname === '/'
                  : pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className={`nav-mobile__link ${isActive ? 'is-active' : ''}`}
                    onClick={() => setMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <a
            href={SUBMIT_PAPER_URL}
            className="btn btn--gold btn--full"
            onClick={() => setMenuOpen(false)}
          >
            Submit Paper
          </a>
        </nav>
      </header>
    </>
  );
}
