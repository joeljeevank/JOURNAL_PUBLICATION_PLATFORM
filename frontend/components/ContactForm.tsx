'use client';

import { useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { useToast } from '@/components/ToastContext';
import { LiveEditText } from '@/components/LiveEditText';

export function ContactForm({
  title = 'Send an Inquiry',
  lead = 'Reach the editorial office with questions regarding submissions, policies, or upcoming issues.',
}: {
  title?: string;
  lead?: string;
}) {
  const { showComingSoon } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    showComingSoon('Online inquiry form submission will be activated soon.');
  };

  return (
    <form className="contact-form-card" onSubmit={handleSubmit}>
      <LiveEditText
        as="h2"
        path="contactPage.formTitle"
        value={title}
        className="contact-form-card__title"
      />
      <LiveEditText
        as="p"
        path="contactPage.formLead"
        value={lead}
        className="contact-form-card__lead"
      />

      <div className="form-grid">
        <label className="form-field">
          <span>Full Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            required
          />
        </label>
        <label className="form-field">
          <span>Email Address</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.edu"
            required
          />
        </label>
      </div>

      <label className="form-field">
        <span>Subject</span>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="e.g., Manuscript submission inquiry"
          required
        />
      </label>

      <label className="form-field">
        <span>Message</span>
        <textarea
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write your message here..."
          required
        />
      </label>

      <button type="submit" className="btn btn--blue">
        <Send size={16} strokeWidth={2} />
        Send Message
      </button>

      <p className="placeholder-note">
        Note: This static preview does not send emails yet; submitting displays a
        &ldquo;Coming soon&rdquo; notice.
      </p>
    </form>
  );
}
