'use client';

import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { useContent } from '@/components/ContentContext';
import { ContactForm } from '@/components/ContactForm';
import { LiveEditText } from '@/components/LiveEditText';

export function ContactView() {
  const { content } = useContent();
  const { siteInfo, contactPage } = content;

  return (
    <section
      className="section"
      data-cms-section="contact"
      data-cms-label="Contact Page"
    >
      <div className="container">
        <div className="contact-grid">
          <aside className="contact-info-card">
            <LiveEditText
              as="span"
              path="contactPage.eyebrow"
              value={contactPage.eyebrow}
              className="section-eyebrow"
            />
            <LiveEditText
              as="h2"
              path="siteInfo.collegeName"
              value={siteInfo.collegeName}
              className="contact-info-card__title"
            />

            <ul className="contact-details-list">
              <li>
                <span className="contact-details-list__icon">
                  <MapPin size={18} strokeWidth={1.9} />
                </span>
                <div>
                  <LiveEditText
                    as="p"
                    path="contactPage.addressLabel"
                    value={contactPage.addressLabel}
                    className="contact-details-list__label"
                  />
                  <p className="contact-details-list__value">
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
                  </p>
                </div>
              </li>
              <li>
                <span className="contact-details-list__icon">
                  <Mail size={18} strokeWidth={1.9} />
                </span>
                <div>
                  <LiveEditText
                    as="p"
                    path="contactPage.emailLabel"
                    value={contactPage.emailLabel}
                    className="contact-details-list__label"
                  />
                  <LiveEditText
                    as="p"
                    path="siteInfo.email"
                    value={siteInfo.email}
                    className="contact-details-list__value"
                  />
                </div>
              </li>
              <li>
                <span className="contact-details-list__icon">
                  <Phone size={18} strokeWidth={1.9} />
                </span>
                <div>
                  <LiveEditText
                    as="p"
                    path="contactPage.phoneLabel"
                    value={contactPage.phoneLabel}
                    className="contact-details-list__label"
                  />
                  <LiveEditText
                    as="p"
                    path="siteInfo.phone"
                    value={siteInfo.phone}
                    className="contact-details-list__value"
                  />
                </div>
              </li>
              <li>
                <span className="contact-details-list__icon">
                  <Clock size={18} strokeWidth={1.9} />
                </span>
                <div>
                  <LiveEditText
                    as="p"
                    path="contactPage.hoursLabel"
                    value={contactPage.hoursLabel}
                    className="contact-details-list__label"
                  />
                  <LiveEditText
                    as="p"
                    path="siteInfo.officeHours"
                    value={siteInfo.officeHours}
                    className="contact-details-list__value"
                  />
                </div>
              </li>
            </ul>

            {contactPage.note && (
              <p className="placeholder-note">
                ISSN:{' '}
                <LiveEditText as="span" path="siteInfo.issn" value={siteInfo.issn} /> ·{' '}
                <LiveEditText
                  as="span"
                  path="contactPage.note"
                  value={contactPage.note}
                />
              </p>
            )}
          </aside>

          <ContactForm title={contactPage.formTitle} lead={contactPage.formLead} />
        </div>
      </div>
    </section>
  );
}
