'use client';

import Link from 'next/link';
import { ChevronRight, Mail, MapPin, Phone } from 'lucide-react';
import { NAV_LINKS } from '@/data/journalContent';
import { useContent } from '@/components/ContentContext';
import { useToast } from '@/components/ToastContext';
import { LiveEditText } from '@/components/LiveEditText';

export function SiteFooter() {
  const { content } = useContent();
  const { showComingSoon } = useToast();
  const { siteInfo, policies, footer } = content;

  return (
    <footer
      className="site-footer"
      data-cms-section="site"
      data-cms-label="Footer & Contact Info"
    >
      <div className="container">
        <div className="footer__grid">
          {/* Column 1: Logo, Description & Address */}
          <div>
            <div className="footer__brand">
              <span className="logo-frame">
                <img
                  src={siteInfo.logoSrc || '/college-logo.png'}
                  alt="Madras Christian College crest logo"
                  width={48}
                  height={48}
                />
              </span>
              <LiveEditText
                as="p"
                path="siteInfo.journalName"
                value={siteInfo.journalName}
                className="footer__journal-name"
              />
            </div>
            <div className="footer__address">
              <MapPin size={16} strokeWidth={2} />
              <span>
                <LiveEditText
                  as="span"
                  path="siteInfo.addressLine1"
                  value={siteInfo.addressLine1}
                />
                <br />
                <LiveEditText
                  as="span"
                  path="siteInfo.addressLine2"
                  value={siteInfo.addressLine2}
                />
              </span>
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div>
            <LiveEditText
              as="h3"
              path="footer.quickLinksHeading"
              value={footer.quickLinksHeading}
              className="footer__heading"
            />
            <ul className="footer__list">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="footer__link">
                    <ChevronRight size={14} strokeWidth={2.4} className="footer__arrow" aria-hidden="true" />
                    <span>{link.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Policies */}
          <div>
            <LiveEditText
              as="h3"
              path="footer.policiesHeading"
              value={footer.policiesHeading}
              className="footer__heading"
            />
            <ul className="footer__list">
              {policies.map((policy) => (
                <li key={policy}>
                  <button
                    type="button"
                    className="footer__btn-link"
                    onClick={() =>
                      showComingSoon(`${policy} document will be published soon.`)
                    }
                  >
                    <ChevronRight size={14} strokeWidth={2.4} className="footer__arrow" aria-hidden="true" />
                    <span>{policy}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Contact Details & Social Icons */}
          <div>
            <LiveEditText
              as="h3"
              path="footer.contactHeading"
              value={footer.contactHeading}
              className="footer__heading"
            />
            <ul className="footer__contact-list">
              <li>
                <Mail size={15} strokeWidth={2} />
                <LiveEditText as="span" path="siteInfo.email" value={siteInfo.email} />
              </li>
              <li>
                <Phone size={15} strokeWidth={2} />
                <LiveEditText as="span" path="siteInfo.phone" value={siteInfo.phone} />
              </li>
            </ul>

            <div className="social-row" aria-label="Social media links">
              <button
                type="button"
                className="social-btn social-btn--brand"
                aria-label="Facebook"
                onClick={() => showComingSoon('Facebook page is coming soon.')}
              >
                <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
                  <circle cx="18" cy="18" r="18" fill="#1877F2" />
                  <path
                    d="M23.1 23.2l.8-5.1h-4.9v-3.3c0-1.4.7-2.8 2.9-2.8h2.2V7.6s-2-.3-4-.3c-4 0-6.7 2.4-6.7 6.9v3.9H8.9v5.1h4.5V35.6c.9.1 1.8.2 2.8.2s1.9-.1 2.8-.2V23.2h4.1z"
                    fill="#FFFFFF"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="social-btn social-btn--brand"
                aria-label="Instagram"
                onClick={() => showComingSoon('Instagram page is coming soon.')}
              >
                <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
                  <defs>
                    <radialGradient id="igGrad" cx="30%" cy="107%" r="150%">
                      <stop offset="0%" stopColor="#FDF497" />
                      <stop offset="5%" stopColor="#FDF497" />
                      <stop offset="45%" stopColor="#FD5949" />
                      <stop offset="60%" stopColor="#D6249F" />
                      <stop offset="90%" stopColor="#285AEB" />
                    </radialGradient>
                  </defs>
                  <circle cx="18" cy="18" r="18" fill="url(#igGrad)" />
                  <rect
                    x="9.5"
                    y="9.5"
                    width="17"
                    height="17"
                    rx="5"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="4.1"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  <circle cx="22.8" cy="13.2" r="1.2" fill="#FFFFFF" />
                </svg>
              </button>
              <button
                type="button"
                className="social-btn social-btn--brand"
                aria-label="LinkedIn"
                onClick={() => showComingSoon('LinkedIn page is coming soon.')}
              >
                <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
                  <circle cx="18" cy="18" r="18" fill="#0A66C2" />
                  <path
                    d="M13.2 25.4h-3.1v-10h3.1v10zM11.6 14.1c-1 0-1.8-.8-1.8-1.8s.8-1.8 1.8-1.8 1.8.8 1.8 1.8-.8 1.8-1.8 1.8zm14.6 11.3h-3.1v-4.9c0-1.2 0-2.7-1.6-2.7-1.6 0-1.9 1.3-1.9 2.6v5h-3.1v-10h3v1.4h.1c.4-.8 1.4-1.6 2.9-1.6 3.1 0 3.7 2.1 3.7 4.7v5.5z"
                    fill="#FFFFFF"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="social-btn social-btn--brand"
                aria-label="YouTube"
                onClick={() => showComingSoon('YouTube channel is coming soon.')}
              >
                <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
                  <circle cx="18" cy="18" r="18" fill="#FF0000" />
                  <path
                    d="M27.4 13.7a2.5 2.5 0 0 0-1.8-1.8C24 11.5 18 11.5 18 11.5s-6 0-7.6.4a2.5 2.5 0 0 0-1.8 1.8C8.2 15.3 8.2 18 8.2 18s0 2.7.4 4.3a2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.6.4 7.6.4s6 0 7.6-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.3.4-4.3s0-2.7-.4-4.3zM16 20.9v-5.8l5 2.9-5 2.9z"
                    fill="#FFFFFF"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div className="footer__bottom">
          <span>
            © 2026{' '}
            <LiveEditText
              as="span"
              path="siteInfo.collegeName"
              value={siteInfo.collegeName}
            />
            .{' '}
            <LiveEditText
              as="span"
              path="footer.copyrightSuffix"
              value={footer.copyrightSuffix}
            />
          </span>
          <span>
            ISSN:{' '}
            <LiveEditText as="span" path="siteInfo.issn" value={siteInfo.issn} /> ·{' '}
            <LiveEditText
              as="span"
              path="siteInfo.footerCredit"
              value={siteInfo.footerCredit}
            />
          </span>
        </div>
      </div>
    </footer>
  );
}
