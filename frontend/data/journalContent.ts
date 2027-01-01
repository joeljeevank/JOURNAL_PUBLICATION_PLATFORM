export interface Announcement {
  id: string;
  badge: string;
  title: string;
  summary: string;
  lastDate: string;
  issueLabel: string;
}

export interface QuickFact {
  label: string;
  value: string;
  note: string;
}

export interface ProcessStep {
  step: string;
  title: string;
  description: string;
  timeline: string;
}

export interface SubjectArea {
  id: string;
  image: string;
  title: string;
  description: string;
}

export interface BoardMember {
  id: string;
  role: string;
  name: string;
  department: string;
  institution: string;
  initials: string;
  email?: string;
  phone?: string;
}

export const SITE_INFO = {
  collegeName: 'Madras Christian College',
  journalName: 'The Campus Scholar',
  shortTagline: 'Official Peer-Reviewed Scholarly Publication',
  oneLineSubject:
    'Peer-reviewed research across computer science, sciences, commerce, management, and humanities.',
  issn: 'XXXX-XXXX (Placeholder)',
  email: 'journal@college-placeholder.edu',
  phone: '+91 00000 00000 (Placeholder)',
  officeHours: 'Mon – Fri, 9:30 AM – 4:30 PM',
  addressLine1: 'Office of the Editorial Board, Madras Christian College',
  addressLine2: '[Street Address, Chennai, Tamil Nadu — PIN Code (Placeholder)]',
};

export const NAV_LINKS = [
  { label: 'Home', href: '/' },
  { label: 'About', href: '/about' },
  { label: 'Publication Process', href: '/publication-process' },
  { label: 'Papers', href: '/papers' },
  { label: 'Contact', href: '/contact' },
];

export const QUICK_FACTS: QuickFact[] = [
  {
    label: 'Frequency',
    value: 'Bi-Annual',
    note: 'June & December (Placeholder)',
  },
  {
    label: 'Review Type',
    value: 'Double-Blind',
    note: 'Independent peer review',
  },
  {
    label: 'ISSN',
    value: 'XXXX-XXXX',
    note: 'Online ISSN (Placeholder)',
  },
  {
    label: 'Publication Fee',
    value: '₹0 / Free',
    note: 'Placeholder — subject to revision',
  },
];

export const CALL_FOR_PAPERS: Announcement[] = [
  {
    id: 'cfp-1',
    badge: 'Open Call',
    title: 'General Multidisciplinary Call — 2027',
    summary:
      'Original research articles, review papers, and scholarly case studies are invited from faculty members, researchers, and postgraduate scholars.',
    lastDate: '30 April 2027 (Sample Date)',
    issueLabel: 'Scheduled: June 2027',
  },
  {
    id: 'cfp-2',
    badge: 'Special Theme',
    title: 'Sustainable Innovation & Digital Transformation',
    summary:
      'Interdisciplinary contributions examining responsible computing, green finance, public policy, and community resilience.',
    lastDate: '31 October 2027 (Sample Date)',
    issueLabel: 'Scheduled: December 2027',
  },
];

export const PROCESS_STEPS: ProcessStep[] = [
  {
    step: '01',
    title: 'Submit',
    description:
      'Authors submit their formatted manuscript along with title, abstract, and author details.',
    timeline: 'Day 0',
  },
  {
    step: '02',
    title: 'Initial Check',
    description:
      'Editorial desk checks scope alignment, formatting guidelines, and originality standards.',
    timeline: 'Days 1–7',
  },
  {
    step: '03',
    title: 'Peer Review',
    description:
      'Qualified subject experts review the paper through a double-blind evaluation process.',
    timeline: 'Weeks 2–5',
  },
  {
    step: '04',
    title: 'Revision',
    description:
      'Authors address reviewer feedback and submit the revised manuscript for final approval.',
    timeline: 'Weeks 6–7',
  },
  {
    step: '05',
    title: 'Publish',
    description:
      'Accepted papers are copyedited, typeset, and published online.',
    timeline: 'Final Release',
  },
];

export const SUBJECT_AREAS: SubjectArea[] = [
  {
    id: 'cs',
    image: '/subject-cs.jpg',
    title: 'Computer Science & IT',
    description:
      'Algorithms, software engineering, data science, artificial intelligence, and information security.',
  },
  {
    id: 'sci',
    image: '/subject-sciences.jpg',
    title: 'Pure & Applied Sciences',
    description:
      'Physics, chemistry, mathematics, life sciences, biotechnology, and environmental studies.',
  },
  {
    id: 'com',
    image: '/subject-commerce.jpg',
    title: 'Commerce & Finance',
    description:
      'Accounting, banking, taxation, capital markets, entrepreneurship, and financial literacy.',
  },
  {
    id: 'mgt',
    image: '/subject-management.jpg',
    title: 'Management & Economics',
    description:
      'Organizational behavior, marketing, public policy, supply chains, and development economics.',
  },
  {
    id: 'hum',
    image: '/subject-humanities.jpg',
    title: 'Humanities & Social Sciences',
    description:
      'Literature, history, sociology, psychology, education, media studies, and linguistics.',
  },
  {
    id: 'int',
    image: '/subject-interdisciplinary.jpg',
    title: 'Interdisciplinary Studies',
    description:
      'Sustainability, digital humanities, science communication, ethics, and community research.',
  },
];

export const EDITORIAL_BOARD: BoardMember[] = [
  {
    id: 'ed-1',
    role: 'Editor-in-Chief',
    name: 'Dr. [Name Placeholder 1]',
    department: 'Professor, Department of [Discipline]',
    institution: 'Madras Christian College',
    initials: 'E1',
  },
  {
    id: 'ed-2',
    role: 'Managing Editor',
    name: 'Dr. [Name Placeholder 2]',
    department: 'Associate Professor, Department of [Discipline]',
    institution: 'Madras Christian College',
    initials: 'E2',
  },
  {
    id: 'ed-3',
    role: 'Associate Editor',
    name: 'Prof. [Name Placeholder 3]',
    department: 'Department of Computer Science & Applications',
    institution: 'Madras Christian College',
    initials: 'E3',
  },
  {
    id: 'ed-4',
    role: 'Associate Editor',
    name: 'Dr. [Name Placeholder 4]',
    department: 'Department of Commerce & Management',
    institution: 'Madras Christian College',
    initials: 'E4',
  },
  {
    id: 'ed-5',
    role: 'Advisory Board Member',
    name: 'Dr. [Name Placeholder 5]',
    department: 'External Academic Advisor',
    institution: '[University Name — Placeholder]',
    initials: 'E5',
  },
  {
    id: 'ed-6',
    role: 'Review Board Member',
    name: 'Dr. [Name Placeholder 6]',
    department: 'Department of Humanities & Sciences',
    institution: '[Institution Name — Placeholder]',
    initials: 'E6',
  },
];

export const POLICY_LINKS = [
  'Peer Review Policy',
  'Plagiarism Policy',
  'Open Access Policy',
  'Publication Ethics',
  'Copyright & Licensing',
  'Author Guidelines',
];
