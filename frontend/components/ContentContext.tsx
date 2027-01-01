'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  CALL_FOR_PAPERS,
  EDITORIAL_BOARD,
  POLICY_LINKS,
  PROCESS_STEPS,
  QUICK_FACTS,
  SITE_INFO,
  SUBJECT_AREAS,
  type Announcement,
  type BoardMember,
  type ProcessStep,
  type QuickFact,
  type SubjectArea,
} from '@/data/journalContent';

export interface SiteInfoContent {
  logoSrc: string;
  collegeName: string;
  journalName: string;
  shortTagline: string;
  oneLineSubject: string;
  issn: string;
  email: string;
  phone: string;
  officeHours: string;
  addressLine1: string;
  addressLine2: string;
  footerCredit: string;
}

export interface HomePageContent {
  cfpEyebrow: string;
  cfpHeading: string;
  cfpLead: string;
  subjectsEyebrow: string;
  subjectsHeading: string;
  subjectsLead: string;
}

export interface AboutPageContent {
  eyebrow: string;
  heading: string;
  paragraphs: string[];
  standardsTitle: string;
  standards: string[];
  disclaimer: string;
  factsEyebrow: string;
  factsHeading: string;
}

export interface ProcessPageContent {
  eyebrow: string;
  heading: string;
  lead: string;
  checklistTitle: string;
  checklist: string[];
  ctaEyebrow: string;
  ctaHeading: string;
  ctaDesc: string;
}

export interface BoardPageContent {
  eyebrow: string;
  heading: string;
  lead: string;
  disclaimer: string;
}

export interface ContactPageContent {
  eyebrow: string;
  addressLabel: string;
  emailLabel: string;
  phoneLabel: string;
  hoursLabel: string;
  formTitle: string;
  formLead: string;
  note: string;
}

export interface FooterContent {
  quickLinksHeading: string;
  policiesHeading: string;
  contactHeading: string;
  copyrightSuffix: string;
}

export interface HeroSlide {
  id: string;
  src: string;
  alt: string;
}

export type DirectoryUserRole = 'author' | 'reviewer' | 'editor' | 'admin';

export interface DirectoryUser {
  id: string;
  fullName: string;
  email: string;
  role: DirectoryUserRole;
  department: string;
  institution: string;
  phone?: string;
  orcidId?: string;
  isActive: boolean;
  createdAt: string;
}

export interface EmailSettings {
  fromName: string;
  fromAddress: string;
  replyTo: string;
  subjectPrefix: string;
  signature: string;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: 'false' | 'true';
  smtpUser: string;
}

export interface ThemeColors {
  headerBg: string;
  headerText: string;
  footerBg: string;
  footerText: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}

export interface SiteContent {
  siteInfo: SiteInfoContent;
  themeColors: ThemeColors;
  homePage: HomePageContent;
  heroSlides: HeroSlide[];
  quickFacts: QuickFact[];
  callForPapers: Announcement[];
  subjectAreas: SubjectArea[];
  processSteps: ProcessStep[];
  editorialBoard: BoardMember[];
  directoryUsers: DirectoryUser[];
  emailSettings: EmailSettings;
  policies: string[];
  aboutPage: AboutPageContent;
  processPage: ProcessPageContent;
  boardPage: BoardPageContent;
  contactPage: ContactPageContent;
  footer: FooterContent;
}

export type CmsTabId =
  | 'site'
  | 'header-footer'
  | 'home'
  | 'media'
  | 'about'
  | 'process'
  | 'board'
  | 'editorial-team'
  | 'users'
  | 'reviewers'
  | 'email'
  | 'change-password'
  | 'contact';

export const DEFAULT_THEME_COLORS: ThemeColors = {
  headerBg: '#0B2545',
  headerText: '#FFFFFF',
  footerBg: '#0B2545',
  footerText: '#FFFFFF',
  primaryColor: '#0B2545',
  secondaryColor: '#1F5F99',
  accentColor: '#E0A526',
};

export const DEFAULT_SITE_CONTENT: SiteContent = {
  siteInfo: {
    logoSrc: '/college-logo.png',
    collegeName: SITE_INFO.collegeName,
    journalName: SITE_INFO.journalName,
    shortTagline: SITE_INFO.shortTagline,
    oneLineSubject: SITE_INFO.oneLineSubject,
    issn: SITE_INFO.issn,
    email: SITE_INFO.email,
    phone: SITE_INFO.phone,
    officeHours: SITE_INFO.officeHours,
    addressLine1: SITE_INFO.addressLine1,
    addressLine2: SITE_INFO.addressLine2,
    footerCredit: 'Website developed by Innoveity Tech Solution',
  },
  themeColors: DEFAULT_THEME_COLORS,
  homePage: {
    cfpEyebrow: 'Announcements',
    cfpHeading: 'Call for Papers',
    cfpLead: 'Upcoming publication schedules and sample submission deadlines.',
    subjectsEyebrow: 'Scope',
    subjectsHeading: 'Subject Areas',
    subjectsLead: 'Core academic disciplines covered by the journal.',
  },
  heroSlides: [
    {
      id: 'slide-1',
      src: '/hero-journal-ai.mp4',
      alt: 'AI-generated journal publication platform video featuring floating peer-reviewed manuscripts, digital tablet review, embossed gold scholarly seal, and sunlit bound journal archive',
    },
  ],
  quickFacts: QUICK_FACTS,
  callForPapers: CALL_FOR_PAPERS,
  subjectAreas: SUBJECT_AREAS,
  processSteps: PROCESS_STEPS,
  editorialBoard: EDITORIAL_BOARD,
  directoryUsers: [],
  emailSettings: {
    fromName: SITE_INFO.journalName,
    fromAddress: SITE_INFO.email,
    replyTo: '',
    subjectPrefix: `[${SITE_INFO.journalName}]`,
    signature: `Editorial Office — ${SITE_INFO.journalName}`,
    smtpHost: 'smtp.gmail.com',
    smtpPort: '587',
    smtpSecure: 'false',
    smtpUser: '',
  },
  policies: POLICY_LINKS,
  aboutPage: {
    eyebrow: 'Overview',
    heading: 'Advancing Rigorous Academic Inquiry',
    paragraphs: [
      'The Campus Scholar is a peer-reviewed academic publication hosted by Madras Christian College. It provides a dependable scholarly forum for faculty members, research scholars, and postgraduate students to share original findings and thoughtful reviews.',
      'The journal welcomes high-quality manuscripts across science, computing, commerce, management, and humanities. Every submission is evaluated for clarity, originality, and ethical integrity through a structured double-blind peer-review process.',
      'By uniting diverse departments under one scholarly roof, the journal encourages interdisciplinary dialogue, reproducible research methods, and accessible publication practices that benefit both academia and the wider community.',
    ],
    standardsTitle: 'Key Standards',
    standards: [
      'Double-blind peer review by qualified academic referees',
      'Originality and plagiarism screening prior to review',
      'Multidisciplinary scope welcoming collaborative studies',
      'Open-access academic visibility (policy details coming soon)',
    ],
    disclaimer:
      'Note: Journal metadata, ISSN, publication fees, and announcements shown across this website are placeholders for preview purposes.',
    factsEyebrow: 'At a Glance',
    factsHeading: 'Journal Details',
  },
  processPage: {
    eyebrow: 'Editorial Workflow',
    heading: 'How Manuscripts Are Reviewed',
    lead: 'Typical review timelines below are sample estimates and may vary by subject area and revision round.',
    checklistTitle: 'Pre-Submission Checklist',
    checklist: [
      'Ensure the manuscript falls within the multidisciplinary scope of the journal.',
      'Include title, structured abstract, keywords, and full author affiliations.',
      'Confirm originality and properly cite all referenced scholarly works.',
      'Remove author identifiers from the main manuscript copy for blind review.',
    ],
    ctaEyebrow: 'Ready to Contribute?',
    ctaHeading: 'Prepare Your Manuscript',
    ctaDesc:
      'Online paper submission will open shortly. You may reach the editorial office anytime with scope or formatting questions.',
  },
  boardPage: {
    eyebrow: 'Governance',
    heading: 'Board Members',
    lead: 'Overview of key editorial leadership roles guiding peer review, ethics, and scholarly publication standards.',
    disclaimer:
      'Placeholder notice: All editorial board member names, designations, and external affiliations shown above will be updated before launch.',
  },
  contactPage: {
    eyebrow: 'Editorial Office',
    addressLabel: 'Postal Address',
    emailLabel: 'Email',
    phoneLabel: 'Phone',
    hoursLabel: 'Office Hours',
    formTitle: 'Send an Inquiry',
    formLead:
      'Reach the editorial office with questions regarding submissions, policies, or upcoming issues.',
    note: 'Contact details above are placeholders to be updated before publication.',
  },
  footer: {
    quickLinksHeading: 'Quick Links',
    policiesHeading: 'Policies',
    contactHeading: 'Contact',
    copyrightSuffix: 'All rights reserved.',
  },
};

const STORAGE_KEY = 'campus-scholar-cms-content-v1';

interface ContentContextValue {
  content: SiteContent;
  hydrated: boolean;
  previewEditMode: boolean;
  updateContent: (next: SiteContent) => void;
  resetContent: () => void;
  notifySelectSection: (tab: CmsTabId) => void;
  notifyInlineEdit: (path: string, value: string) => void;
}

const ContentContext = createContext<ContentContextValue | null>(null);

function isVideoSlideSrc(src: string): boolean {
  const clean = src.trim().toLowerCase().split('?')[0];
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.ogg') ||
    clean.endsWith('.mov') ||
    clean.startsWith('data:video/')
  );
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

function darkenHex(hex: string, amount = 0.2): string {
  const clean = hex.replace('#', '');
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

function mergeContent(parsed: Partial<SiteContent>): SiteContent {
  const parsedSlides = Array.isArray(parsed.heroSlides)
    ? parsed.heroSlides.filter(
        (slide) =>
          slide &&
          typeof slide.src === 'string' &&
          isVideoSlideSrc(slide.src) &&
          !slide.src.startsWith('/hero-video-')
      )
    : [];

  const parsedColors = (parsed.themeColors || {}) as Partial<ThemeColors>;

  return {
    ...DEFAULT_SITE_CONTENT,
    ...parsed,
    themeColors: {
      headerBg: sanitizeHexColor(parsedColors.headerBg, DEFAULT_THEME_COLORS.headerBg),
      headerText: sanitizeHexColor(parsedColors.headerText, DEFAULT_THEME_COLORS.headerText),
      footerBg: sanitizeHexColor(parsedColors.footerBg, DEFAULT_THEME_COLORS.footerBg),
      footerText: sanitizeHexColor(parsedColors.footerText, DEFAULT_THEME_COLORS.footerText),
      primaryColor: sanitizeHexColor(
        parsedColors.primaryColor,
        DEFAULT_THEME_COLORS.primaryColor
      ),
      secondaryColor: sanitizeHexColor(
        parsedColors.secondaryColor,
        DEFAULT_THEME_COLORS.secondaryColor
      ),
      accentColor: sanitizeHexColor(
        parsedColors.accentColor,
        DEFAULT_THEME_COLORS.accentColor
      ),
    },
    heroSlides: parsedSlides.length > 0 ? parsedSlides : DEFAULT_SITE_CONTENT.heroSlides,
    directoryUsers: Array.isArray(parsed.directoryUsers) ? parsed.directoryUsers : [],
    emailSettings: {
      ...DEFAULT_SITE_CONTENT.emailSettings,
      ...parsed.emailSettings,
    },
    siteInfo: { ...DEFAULT_SITE_CONTENT.siteInfo, ...parsed.siteInfo },
    homePage: { ...DEFAULT_SITE_CONTENT.homePage, ...parsed.homePage },
    aboutPage: { ...DEFAULT_SITE_CONTENT.aboutPage, ...parsed.aboutPage },
    processPage: { ...DEFAULT_SITE_CONTENT.processPage, ...parsed.processPage },
    boardPage: { ...DEFAULT_SITE_CONTENT.boardPage, ...parsed.boardPage },
    contactPage: { ...DEFAULT_SITE_CONTENT.contactPage, ...parsed.contactPage },
    footer: { ...DEFAULT_SITE_CONTENT.footer, ...parsed.footer },
  };
}

export function ContentProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<SiteContent>(DEFAULT_SITE_CONTENT);
  const [hydrated, setHydrated] = useState(false);
  const [previewEditMode, setPreviewEditMode] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SiteContent>;
        setContent(mergeContent(parsed));
      }
    } catch {
      // Ignore corrupt local storage entries and stick to defaults.
    }
    setHydrated(true);
  }, []);

  // Apply CMS theme & header/footer colors dynamically on public pages (keeps /console admin readable)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname.startsWith('/console')) return;
    const tc = content.themeColors || DEFAULT_THEME_COLORS;
    const root = document.documentElement.style;
    root.setProperty('--header-bg', tc.headerBg);
    root.setProperty('--header-text', tc.headerText);
    root.setProperty('--footer-bg', tc.footerBg);
    root.setProperty('--footer-text', tc.footerText);
    root.setProperty('--navy', tc.primaryColor);
    root.setProperty('--navy-deep', darkenHex(tc.primaryColor, 0.28));
    root.setProperty('--blue', tc.secondaryColor);
    root.setProperty('--blue-hover', darkenHex(tc.secondaryColor, 0.2));
    root.setProperty('--gold', tc.accentColor);
    root.setProperty('--gold-hover', darkenHex(tc.accentColor, 0.14));
  }, [content.themeColors]);

  // Listen for live draft updates and edit mode toggles when rendered inside /console preview iframe
  useEffect(() => {
    const isInIframe = typeof window !== 'undefined' && window.parent !== window;

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        payload?: Partial<SiteContent>;
        enabled?: boolean;
      };

      if (data?.type === 'CMS_DRAFT_UPDATE' && data.payload) {
        setContent(mergeContent(data.payload));
      } else if (data?.type === 'CMS_SET_EDIT_MODE') {
        const nextEnabled = Boolean(data.enabled);
        setPreviewEditMode(nextEnabled);
        document.documentElement.dataset.cmsEditMode = nextEnabled ? 'true' : 'false';
      }
    };

    window.addEventListener('message', onMessage);

    if (isInIframe) {
      window.parent.postMessage({ type: 'CMS_PREVIEW_READY' }, window.location.origin);
    }

    return () => {
      window.removeEventListener('message', onMessage);
      delete document.documentElement.dataset.cmsEditMode;
    };
  }, []);

  // Notify parent CMS which section was clicked, without interfering with inline text editing or navigation
  useEffect(() => {
    if (!previewEditMode) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const sectionEl = target.closest<HTMLElement>('[data-cms-section]');
      const tab = sectionEl?.dataset.cmsSection as CmsTabId | undefined;
      if (tab && window.parent !== window) {
        window.parent.postMessage(
          { type: 'CMS_SELECT_SECTION', tab },
          window.location.origin
        );
      }
    };

    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [previewEditMode]);

  const updateContent = useCallback((next: SiteContent) => {
    setContent(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage quota or privacy mode fallback.
    }
  }, []);

  const resetContent = useCallback(() => {
    setContent(DEFAULT_SITE_CONTENT);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore.
    }
  }, []);

  const notifySelectSection = useCallback((tab: CmsTabId) => {
    if (typeof window !== 'undefined' && window.parent !== window) {
      window.parent.postMessage(
        { type: 'CMS_SELECT_SECTION', tab },
        window.location.origin
      );
    }
  }, []);

  const notifyInlineEdit = useCallback((path: string, value: string) => {
    if (typeof window !== 'undefined' && window.parent !== window) {
      window.parent.postMessage(
        { type: 'CMS_INLINE_EDIT', path, value },
        window.location.origin
      );
    }
  }, []);

  return (
    <ContentContext.Provider
      value={{
        content,
        hydrated,
        previewEditMode,
        updateContent,
        resetContent,
        notifySelectSection,
        notifyInlineEdit,
      }}
    >
      {children}
    </ContentContext.Provider>
  );
}

export function useContent() {
  const ctx = useContext(ContentContext);
  if (!ctx) {
    throw new Error('useContent must be used within a ContentProvider');
  }
  return ctx;
}
