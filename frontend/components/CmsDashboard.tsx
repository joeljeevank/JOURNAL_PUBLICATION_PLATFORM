'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  Globe,
  Home,
  ImagePlus,
  Lock,
  LogOut,
  Mail,
  Menu,
  Monitor,
  MousePointerClick,
  Palette,
  PenSquare,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import {
  getAdminSession,
  logoutAdmin,
  type AdminSession,
} from '@/lib/adminAuth';
import {
  DEFAULT_THEME_COLORS,
  useContent,
  type CmsTabId,
  type DirectoryUser,
  type DirectoryUserRole,
  type SiteContent,
  type ThemeColors,
} from '@/components/ContentContext';
import { BACKEND_URL } from '@/lib/portalConfig';
import { useToast } from '@/components/ToastContext';

type ViewMode = 'split' | 'editor' | 'preview';
type DeviceMode = 'desktop' | 'mobile';

type TabMeta = { id: CmsTabId; label: string; route: string; icon: typeof Home };

const CMS_SUB_TABS: TabMeta[] = [
  { id: 'site', label: 'Site & Header/Footer', route: '/', icon: Globe },
  { id: 'header-footer', label: 'Header & Footer', route: '/', icon: Palette },
  { id: 'home', label: 'Home Page', route: '/', icon: Home },
  { id: 'media', label: 'Photos & Media', route: '/', icon: ImagePlus },
  { id: 'about', label: 'About Page', route: '/about', icon: BookOpen },
  {
    id: 'process',
    label: 'Publication Process',
    route: '/publication-process',
    icon: Workflow,
  },
  { id: 'board', label: 'Editorial Board', route: '/editorial-board', icon: Users },
  { id: 'contact', label: 'Contact & Policies', route: '/contact', icon: Phone },
];

const MANAGEMENT_TABS: TabMeta[] = [
  {
    id: 'editorial-team',
    label: 'Editorial Team',
    route: '/editorial-board',
    icon: ShieldCheck,
  },
  { id: 'users', label: 'Users', route: '/', icon: UserPlus },
  { id: 'reviewers', label: 'Reviewers', route: '/', icon: UserCheck },
  { id: 'email', label: 'Email & SMTP Settings', route: '/', icon: Mail },
  { id: 'change-password', label: 'Change Password', route: '/', icon: Lock },
];

const THEME_COLOR_PRESETS: { label: string; colors: ThemeColors }[] = [
  {
    label: 'MCC Navy & Gold (Default)',
    colors: DEFAULT_THEME_COLORS,
  },
  {
    label: 'Royal Maroon & Gold',
    colors: {
      headerBg: '#5A1424',
      headerText: '#FFFFFF',
      footerBg: '#460E1B',
      footerText: '#FFFFFF',
      primaryColor: '#5A1424',
      secondaryColor: '#8B2635',
      accentColor: '#E0A526',
    },
  },
  {
    label: 'Forest Green & Gold',
    colors: {
      headerBg: '#123B2B',
      headerText: '#FFFFFF',
      footerBg: '#0C291E',
      footerText: '#FFFFFF',
      primaryColor: '#123B2B',
      secondaryColor: '#1E6B52',
      accentColor: '#E0A526',
    },
  },
  {
    label: 'Deep Slate & Blue',
    colors: {
      headerBg: '#1E293B',
      headerText: '#FFFFFF',
      footerBg: '#0F172A',
      footerText: '#FFFFFF',
      primaryColor: '#1E293B',
      secondaryColor: '#2563EB',
      accentColor: '#F59E0B',
    },
  },
];

const SMTP_PRESETS = [
  { label: 'Gmail', host: 'smtp.gmail.com', port: '587', secure: 'false' as const },
  { label: 'Outlook / 365', host: 'smtp.office365.com', port: '587', secure: 'false' as const },
  { label: 'Zoho', host: 'smtp.zoho.com', port: '465', secure: 'true' as const },
  { label: 'Custom', host: '', port: '587', secure: 'false' as const },
];

const TABS: TabMeta[] = [...CMS_SUB_TABS, ...MANAGEMENT_TABS];

const EDITORIAL_ROLES = ['Managing Editor', 'Associate Editor'];

const DEPARTMENT_GROUPS: { label: string; options: string[] }[] = [
  {
    label: 'Computing & Data',
    options: [
      'Computer Science',
      'Computer Applications (MCA)',
      'Information Technology',
      'Data Science & Analytics',
    ],
  },
  {
    label: 'Pure & Applied Sciences',
    options: [
      'Mathematics',
      'Statistics',
      'Physics',
      'Chemistry',
      'Botany',
      'Zoology',
      'Microbiology',
      'Biotechnology',
      'Environmental Science',
      'Geography',
    ],
  },
  {
    label: 'Commerce & Management',
    options: [
      'Commerce',
      'Economics',
      'Business Administration (BBA/MBA)',
      'Management Studies',
    ],
  },
  {
    label: 'Humanities & Social Sciences',
    options: [
      'English',
      'Tamil',
      'History',
      'Political Science',
      'Public Administration',
      'Social Work',
      'Psychology',
      'Philosophy',
      'Journalism & Mass Communication',
      'Visual Communication',
      'Library & Information Science',
    ],
  },
];

interface MysqlUserRow {
  user_id: number;
  full_name: string;
  email: string;
  role: DirectoryUserRole;
  phone: string | null;
  department: string | null;
  institution: string | null;
  orcid_id: string | null;
  is_active: number | boolean;
  email_verified: number | boolean;
  created_at: string;
}

interface EditorialInviteRow {
  invite_id: number;
  full_name: string;
  email: string;
  role: string;
  department: string;
  institution: string;
  phone: string;
  status: 'pending' | 'accepted' | 'declined';
  user_id: number | null;
  expires_at: string | null;
  responded_at: string | null;
  created_at: string;
}

function getNameInitials(name: string): string {
  const parts = name
    .replace(/\b(Dr|Prof|Mr|Ms|Mrs)\.?\b/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ET';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const PREVIEW_PAGES = [
  { label: 'Home', route: '/' },
  { label: 'About', route: '/about' },
  { label: 'Process', route: '/publication-process' },
  { label: 'Board', route: '/editorial-board' },
  { label: 'Contact', route: '/contact' },
];

function applyPathPatch(
  prev: SiteContent,
  path: string,
  value: string
): SiteContent {
  const parts = path.split('.');
  const root = structuredClone(prev) as unknown as Record<string, unknown>;
  let cursor: unknown = root;

  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (Array.isArray(cursor)) {
      const idx = Number(key);
      if (Number.isNaN(idx) || cursor[idx] === undefined) return prev;
      cursor = cursor[idx];
    } else if (cursor && typeof cursor === 'object') {
      const obj = cursor as Record<string, unknown>;
      if (obj[key] === undefined) return prev;
      cursor = obj[key];
    } else {
      return prev;
    }
  }

  const lastKey = parts[parts.length - 1];
  if (Array.isArray(cursor)) {
    const idx = Number(lastKey);
    if (Number.isNaN(idx) || idx < 0 || idx >= cursor.length) return prev;
    cursor[idx] = value;
  } else if (cursor && typeof cursor === 'object') {
    (cursor as Record<string, unknown>)[lastKey] = value;
  } else {
    return prev;
  }

  return root as unknown as SiteContent;
}

function readAndCompressImage(
  file: File,
  maxWidth: number,
  quality = 0.82,
  preserveTransparency = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const mime =
          preserveTransparency && (file.type === 'image/png' || file.type === 'image/webp')
            ? 'image/png'
            : 'image/jpeg';
        resolve(mime === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function CmsDashboard() {
  const router = useRouter();
  const { content, hydrated, updateContent, resetContent } = useContent();
  const { showComingSoon } = useToast();
  const [session, setSession] = useState<AdminSession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<CmsTabId>('site');
  const [cmsFolderOpen, setCmsFolderOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [draft, setDraft] = useState<SiteContent>(content);
  const [dirty, setDirty] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [showSavedModal, setShowSavedModal] = useState(false);

  // Editorial Team add form & search state
  const [teamSearch, setTeamSearch] = useState('');
  const [teamForm, setTeamForm] = useState({
    name: '',
    role: EDITORIAL_ROLES[0],
    department: '',
    departmentOther: '',
    institution: 'Madras Christian College',
    email: '',
    phone: '',
  });
  const [teamFormError, setTeamFormError] = useState('');
  const [teamSending, setTeamSending] = useState(false);
  const [invites, setInvites] = useState<EditorialInviteRow[]>([]);
  const [acceptedEditorialUsers, setAcceptedEditorialUsers] = useState<MysqlUserRow[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [invitesError, setInvitesError] = useState<string | null>(null);

  // Live MySQL Users & Reviewers state
  const [mysqlUsers, setMysqlUsers] = useState<MysqlUserRow[]>([]);
  const [mysqlUsersLoading, setMysqlUsersLoading] = useState(false);
  const [mysqlUsersError, setMysqlUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | DirectoryUserRole>('all');
  const [reviewerSearch, setReviewerSearch] = useState('');

  // Email & SMTP settings (saved directly to backend/.env — password never stored in localStorage)
  const [smtpPassword, setSmtpPassword] = useState('');
  const [showSmtpPassword, setShowSmtpPassword] = useState(false);
  const [emailHasPassword, setEmailHasPassword] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailTesting, setEmailTesting] = useState(false);
  const [emailResetting, setEmailResetting] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [emailErrorMsg, setEmailErrorMsg] = useState<string | null>(null);

  // Admin Change Password state (updated directly in MySQL users table)
  const [adminPwForm, setAdminPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [adminPwSaving, setAdminPwSaving] = useState(false);
  const [adminPwError, setAdminPwError] = useState<string | null>(null);
  const [showAdminPw, setShowAdminPw] = useState(false);
  const [modalContent, setModalContent] = useState<{ title: string; text: string }>({
    title: 'Content changed',
    text: 'Your updates have been saved and applied to the website.',
  });
  const [viewMode, setViewMode] = useState<ViewMode>('preview');
  const [previewRoute, setPreviewRoute] = useState<string>('/');
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('desktop');
  const [directEdit, setDirectEdit] = useState<boolean>(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const draftRef = useRef<SiteContent>(draft);
  const directEditRef = useRef<boolean>(directEdit);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    directEditRef.current = directEdit;
  }, [directEdit]);

  const pushToPreview = (nextDraft?: SiteContent, nextEdit?: boolean) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      { type: 'CMS_DRAFT_UPDATE', payload: nextDraft ?? draftRef.current },
      window.location.origin
    );
    win.postMessage(
      { type: 'CMS_SET_EDIT_MODE', enabled: nextEdit ?? directEditRef.current },
      window.location.origin
    );
  };

  useEffect(() => {
    const active = getAdminSession();
    if (!active) {
      router.replace('/console/login');
      return;
    }
    setSession(active);
    setAuthChecked(true);
  }, [router]);

  useEffect(() => {
    if (hydrated && !dirty) {
      setDraft(content);
    }
  }, [content, hydrated, dirty]);

  // Sync live draft into embedded preview iframe on every edit
  useEffect(() => {
    if (viewMode === 'editor') return;
    pushToPreview(draft, directEdit);
  }, [draft, directEdit, viewMode, previewRoute]);

  // Listen for messages from the embedded live preview iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        tab?: CmsTabId;
        path?: string;
        value?: string;
      };

      if (data?.type === 'CMS_PREVIEW_READY') {
        pushToPreview();
      } else if (data?.type === 'CMS_SELECT_SECTION' && data.tab) {
        setActiveTab(data.tab);
      } else if (data?.type === 'CMS_INLINE_EDIT' && data.path && typeof data.value === 'string') {
        setDraft((prev) => applyPathPatch(prev, data.path!, data.value!));
        setDirty(true);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!savedNotice) return;
    const t = window.setTimeout(() => setSavedNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [savedNotice]);

  const mutate = (updater: (prev: SiteContent) => SiteContent) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
  };

  // Auto-save helper for management tabs where the CMS topbar Save button is hidden
  const mutateAndSave = (updater: (prev: SiteContent) => SiteContent) => {
    const next = updater(draftRef.current);
    draftRef.current = next;
    setDraft(next);
    updateContent(next);
    setDirty(false);
  };

  // Load live editorial team invitations from MySQL
  const fetchInvitations = async () => {
    setInvitesLoading(true);
    setInvitesError(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/editorial-invitations`, {
        headers: { Accept: 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load invitations.');
      setInvites(Array.isArray(data.invitations) ? data.invitations : []);
      setAcceptedEditorialUsers(
        Array.isArray(data.acceptedMembers) ? data.acceptedMembers : []
      );
    } catch (err) {
      setInvitesError(
        err instanceof Error && err.message !== 'Failed to fetch'
          ? err.message
          : 'Backend server is not reachable on http://localhost:5000. Start it with "npm start" inside backend/.'
      );
    } finally {
      setInvitesLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'editorial-team') {
      fetchInvitations();
    }
  }, [activeTab]);

  const handleDeleteInvitation = async (inviteId: number) => {
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/admin/editorial-invitations/${inviteId}`,
        { method: 'DELETE', headers: { Accept: 'application/json' } }
      );
      if (res.ok) {
        setInvites((prev) => prev.filter((inv) => inv.invite_id !== inviteId));
      }
    } catch {
      setInvitesError('Could not delete invitation.');
    }
  };

  // Load live registered users & reviewers directly from MySQL via backend API
  const fetchMysqlUsers = async () => {
    setMysqlUsersLoading(true);
    setMysqlUsersError(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/users`, {
        headers: { Accept: 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load users.');
      setMysqlUsers(Array.isArray(data.users) ? data.users : []);
    } catch (err) {
      setMysqlUsersError(
        err instanceof Error && err.message !== 'Failed to fetch'
          ? err.message
          : 'Backend server is not reachable on http://localhost:5000. Start it with "npm start" inside backend/ to load MySQL users.'
      );
    } finally {
      setMysqlUsersLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'users' || activeTab === 'reviewers') {
      fetchMysqlUsers();
    }
  }, [activeTab]);

  const handleToggleMysqlUserStatus = async (user: MysqlUserRow) => {
    const nextActive = !Boolean(user.is_active);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/users/${user.user_id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status.');
      setMysqlUsers((prev) =>
        prev.map((u) =>
          u.user_id === user.user_id ? { ...u, is_active: nextActive ? 1 : 0 } : u
        )
      );
    } catch (err) {
      setMysqlUsersError(
        err instanceof Error ? err.message : 'Unable to update user status.'
      );
    }
  };

  const handleChangeMysqlUserRole = async (
    userId: number,
    nextRole: DirectoryUserRole
  ) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update role.');
      setMysqlUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, role: nextRole } : u))
      );
    } catch (err) {
      setMysqlUsersError(
        err instanceof Error ? err.message : 'Unable to update user role.'
      );
    }
  };

  // Load current MAIL_* / SMTP_* values directly from backend/.env when opening Email & SMTP Settings
  useEffect(() => {
    if (activeTab !== 'email') return;
    let cancelled = false;
    setEmailLoading(true);
    setEmailErrorMsg(null);

    fetch(`${BACKEND_URL}/api/settings/email`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load email settings.');
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        setEmailHasPassword(Boolean(data.hasPassword));
        setDraft((prev) => ({
          ...prev,
          emailSettings: {
            fromName: data.fromName || prev.emailSettings.fromName,
            fromAddress: data.fromAddress || prev.emailSettings.fromAddress,
            replyTo: data.replyTo || '',
            subjectPrefix: data.subjectPrefix || prev.emailSettings.subjectPrefix,
            signature: data.signature || prev.emailSettings.signature,
            smtpHost: data.smtpHost || prev.emailSettings.smtpHost,
            smtpPort: data.smtpPort || '587',
            smtpSecure: data.smtpSecure === 'true' ? 'true' : 'false',
            smtpUser: data.smtpUser || '',
          },
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        setEmailErrorMsg(
          err instanceof Error && err.message !== 'Failed to fetch'
            ? err.message
            : 'Backend server is not reachable on http://localhost:5000. Start it with "npm start" inside backend/ to load and save .env directly.'
        );
      })
      .finally(() => {
        if (!cancelled) setEmailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  useEffect(() => {
    if (!showSavedModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setShowSavedModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSavedModal]);

  const handleSave = () => {
    updateContent(draft);
    setDirty(false);
    setSavedNotice(null);
    setModalContent({
      title: 'Content changed',
      text: 'Your updates have been saved and applied to the website.',
    });
    setShowSavedModal(true);
  };

  const isManagementTab =
    activeTab === 'editorial-team' ||
    activeTab === 'users' ||
    activeTab === 'reviewers' ||
    activeTab === 'email' ||
    activeTab === 'change-password';

  const handleReset = () => {
    if (
      !window.confirm(
        'Reset all CMS content back to the original defaults? This clears saved browser edits.'
      )
    ) {
      return;
    }
    resetContent();
    setDirty(false);
    setSavedNotice('All content reset to default values.');
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campus-scholar-content.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogout = () => {
    logoutAdmin();
    router.replace('/?logged_out=1');
  };

  if (!authChecked || !session) {
    return (
      <div className="cms-auth-screen">
        <p className="cms-auth-loading">Redirecting to admin login…</p>
      </div>
    );
  }

  const currentTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0];

  return (
    <div className="cms-shell">
      {/* Sidebar */}
      <aside className={`cms-sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="cms-sidebar__brand">
          <span className="logo-frame">
            <img
              src={draft.siteInfo.logoSrc || '/college-logo.png'}
              alt="College crest logo"
              width={48}
              height={48}
            />
          </span>
          <div className="cms-sidebar__brand-text">
            <p className="cms-sidebar__title">{draft.siteInfo.journalName}</p>
            <p className="cms-sidebar__sub">Admin CMS</p>
          </div>
          <button
            type="button"
            className="cms-sidebar__close"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="cms-nav" aria-label="Admin sections">
          {/* Collapsible CMS Folder */}
          <div className="cms-nav-group">
            <button
              type="button"
              className={`cms-nav__folder ${
                CMS_SUB_TABS.some((t) => t.id === activeTab) ? 'has-active' : ''
              }`}
              aria-expanded={cmsFolderOpen}
              onClick={() => setCmsFolderOpen((prev) => !prev)}
            >
              <span className="cms-nav__folder-label">
                <FolderOpen size={17} />
                <span>CMS</span>
              </span>
              <ChevronDown
                size={16}
                className={`cms-nav__chevron ${cmsFolderOpen ? 'is-open' : ''}`}
                aria-hidden="true"
              />
            </button>

            {cmsFolderOpen && (
              <div className="cms-nav__sublist">
                {CMS_SUB_TABS.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`cms-nav__item cms-nav__subitem ${
                        activeTab === tab.id ? 'is-active' : ''
                      }`}
                      onClick={() => {
                        setActiveTab(tab.id);
                        setPreviewRoute(tab.route);
                        if (tab.id === 'media') {
                          setViewMode('editor');
                        }
                        setSidebarOpen(false);
                      }}
                    >
                      <Icon size={16} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="cms-nav__divider" aria-hidden="true" />

          {/* Management Menus */}
          {MANAGEMENT_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`cms-nav__item ${activeTab === tab.id ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab(tab.id);
                  setPreviewRoute(tab.route);
                  setViewMode('editor');
                  setSidebarOpen(false);
                }}
              >
                <Icon size={17} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="cms-sidebar__footer">
          <p className="cms-sidebar__admin">
            Signed in as <strong>{session.email}</strong>
          </p>
          <Link href="/" target="_blank" className="cms-sidebar__action">
            <ExternalLink size={15} />
            View Live Site
          </Link>
          <button
            type="button"
            className="cms-sidebar__action cms-sidebar__logout"
            onClick={handleLogout}
          >
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="cms-main">
        <header className="cms-topbar">
          <div className="cms-topbar__left">
            <button
              type="button"
              className="cms-menu-btn"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div>
              <h1 className="cms-topbar__title">{currentTabMeta.label}</h1>
              {!isManagementTab && (
                <p className="cms-topbar__status">
                  {dirty ? 'Unsaved changes' : 'All changes saved locally'}
                </p>
              )}
            </div>
          </div>

          {!isManagementTab && (
            <div className="cms-topbar__actions">
            <div className="cms-view-toggle" role="group" aria-label="Workspace view">
              <button
                type="button"
                className={`cms-view-btn ${viewMode === 'preview' ? 'is-active' : ''}`}
                onClick={() => setViewMode('preview')}
                title="Full live website preview"
              >
                <Eye size={14} />
                <span>Live Site</span>
              </button>
              <button
                type="button"
                className={`cms-view-btn ${viewMode === 'editor' ? 'is-active' : ''}`}
                onClick={() => setViewMode('editor')}
                title="Form editor only"
              >
                <PenSquare size={14} />
                <span>Editor</span>
              </button>
            </div>
            <button
              type="button"
              className="btn btn--outline-blue btn--sm"
              onClick={handleExport}
            >
              <Download size={14} />
              Export
            </button>
            <button
              type="button"
              className="btn btn--outline-blue btn--sm"
              onClick={handleReset}
            >
              <RotateCcw size={14} />
              Default
            </button>
            <button
              type="button"
              className="btn btn--gold btn--sm"
              onClick={handleSave}
            >
              <Save size={14} />
              Save Changes
            </button>
          </div>
          )}
        </header>

        {savedNotice && (
          <div className="cms-saved-banner" role="status">
            <FileText size={15} />
            <span>{savedNotice}</span>
          </div>
        )}

        <div className={`cms-workspace cms-workspace--${viewMode}`}>
          {viewMode !== 'preview' && (
            <div className="cms-content">
          {/* 1. Site & Header/Footer */}
          {activeTab === 'site' && (
            <div className="cms-panel">
              <div className="cms-panel__head">
                <h2>Global Branding, Header &amp; Footer</h2>
                <p>
                  These details appear across every page in the top strip, header, hero,
                  contact page, and footer.
                </p>
              </div>
              <div className="cms-form-grid">
                <label className="form-field">
                  <span>College Name</span>
                  <input
                    type="text"
                    value={draft.siteInfo.collegeName}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, collegeName: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Journal Name</span>
                  <input
                    type="text"
                    value={draft.siteInfo.journalName}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, journalName: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Hero Eyebrow / Tagline</span>
                  <input
                    type="text"
                    value={draft.siteInfo.shortTagline}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, shortTagline: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>ISSN</span>
                  <input
                    type="text"
                    value={draft.siteInfo.issn}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, issn: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field cms-span-2">
                  <span>Hero One-Line Subject Description</span>
                  <textarea
                    rows={2}
                    value={draft.siteInfo.oneLineSubject}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, oneLineSubject: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Contact Email</span>
                  <input
                    type="email"
                    value={draft.siteInfo.email}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, email: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Phone Number</span>
                  <input
                    type="text"
                    value={draft.siteInfo.phone}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, phone: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Address Line 1</span>
                  <input
                    type="text"
                    value={draft.siteInfo.addressLine1}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, addressLine1: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Address Line 2</span>
                  <input
                    type="text"
                    value={draft.siteInfo.addressLine2}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, addressLine2: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Office Hours (Contact Page)</span>
                  <input
                    type="text"
                    value={draft.siteInfo.officeHours}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, officeHours: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="form-field">
                  <span>Footer Credit Line</span>
                  <input
                    type="text"
                    value={draft.siteInfo.footerCredit}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        siteInfo: { ...p.siteInfo, footerCredit: e.target.value },
                      }))
                    }
                  />
                </label>
              </div>
              <p className="cms-note">
                Storage note: Edits persist in your browser via <code>localStorage</code>.
                Use <strong>Export JSON</strong> to download a backup, or connect to a
                Node.js API inside <code>backend/</code> for multi-user persistence.
              </p>
            </div>
          )}

          {/* 1b. Header & Footer + Primary/Secondary Colors */}
          {activeTab === 'header-footer' && (() => {
            const tc = draft.themeColors || DEFAULT_THEME_COLORS;

            const updateColor = (key: keyof ThemeColors, rawValue: string) => {
              const normalized = rawValue.startsWith('#') ? rawValue : `#${rawValue}`;
              mutate((p) => ({
                ...p,
                themeColors: {
                  ...(p.themeColors || DEFAULT_THEME_COLORS),
                  [key]: normalized.toUpperCase(),
                },
              }));
            };

            const renderColorControl = (
              key: keyof ThemeColors,
              label: string,
              hint: string
            ) => {
              const val = tc[key] || DEFAULT_THEME_COLORS[key];
              const safePickerVal = /^#[0-9a-fA-F]{6}$/.test(val)
                ? val
                : DEFAULT_THEME_COLORS[key];

              return (
                <div className="cms-color-field">
                  <label htmlFor={`color-${key}`}>{label}</label>
                  <div className="cms-color-control">
                    <input
                      id={`color-${key}`}
                      type="color"
                      className="cms-color-picker"
                      value={safePickerVal}
                      onChange={(e) => updateColor(key, e.target.value)}
                    />
                    <input
                      type="text"
                      className="cms-color-hex"
                      maxLength={7}
                      aria-label={`${label} hex code`}
                      value={val}
                      onChange={(e) => updateColor(key, e.target.value)}
                    />
                  </div>
                  <span className="cms-table-muted">{hint}</span>
                </div>
              );
            };

            return (
              <div className="cms-stack">
                <div className="cms-panel">
                  <div className="cms-panel__head cms-panel__head--split">
                    <div>
                      <h2>Header, Footer &amp; Brand Colors</h2>
                      <p>
                        Customize the header, footer, primary, secondary, and accent colors
                        across the entire website. Click <strong>Save Changes</strong> to
                        publish.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline-blue btn--sm"
                      onClick={() =>
                        mutate((p) => ({
                          ...p,
                          themeColors: { ...DEFAULT_THEME_COLORS },
                        }))
                      }
                    >
                      <RotateCcw size={14} />
                      Reset Colors
                    </button>
                  </div>

                  <div className="cms-preset-row" role="group" aria-label="Color theme presets">
                    <span className="cms-preset-label">Quick Presets:</span>
                    {THEME_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className={`cms-preset-btn ${
                          tc.headerBg === preset.colors.headerBg &&
                          tc.primaryColor === preset.colors.primaryColor &&
                          tc.secondaryColor === preset.colors.secondaryColor
                            ? 'is-active'
                            : ''
                        }`}
                        onClick={() =>
                          mutate((p) => ({
                            ...p,
                            themeColors: { ...preset.colors },
                          }))
                        }
                      >
                        <span
                          className="cms-swatch-dot"
                          style={{ background: preset.colors.primaryColor, marginRight: 6 }}
                        />
                        <span
                          className="cms-swatch-dot"
                          style={{ background: preset.colors.secondaryColor, marginRight: 6 }}
                        />
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {/* Mini Live Preview */}
                  <div className="cms-color-preview" aria-label="Color scheme preview">
                    <div
                      className="cms-color-preview__header"
                      style={{ backgroundColor: tc.headerBg, color: tc.headerText }}
                    >
                      <span className="cms-color-preview__brand">
                        {draft.siteInfo.journalName}
                      </span>
                      <div className="cms-color-preview__links">
                        <span>Home</span>
                        <span>About</span>
                        <span>Process</span>
                        <span
                          className="cms-color-preview__btn"
                          style={{
                            backgroundColor: tc.accentColor,
                            color: tc.primaryColor,
                          }}
                        >
                          Submit Paper
                        </span>
                      </div>
                    </div>
                    <div className="cms-color-preview__body">
                      <span
                        className="cms-color-preview__heading"
                        style={{ color: tc.primaryColor }}
                      >
                        Primary Heading Sample
                      </span>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          className="cms-color-preview__btn"
                          style={{
                            backgroundColor: tc.secondaryColor,
                            color: '#FFFFFF',
                          }}
                        >
                          Secondary Button
                        </span>
                        <span
                          className="cms-color-preview__btn"
                          style={{
                            backgroundColor: tc.accentColor,
                            color: tc.primaryColor,
                          }}
                        >
                          Accent Button
                        </span>
                      </div>
                    </div>
                    <div
                      className="cms-color-preview__footer"
                      style={{ backgroundColor: tc.footerBg, color: tc.footerText }}
                    >
                      <span>{draft.siteInfo.collegeName}</span>
                      <span style={{ opacity: 0.8 }}>{draft.siteInfo.footerCredit}</span>
                    </div>
                  </div>
                </div>

                {/* Header Colors */}
                <div className="cms-panel">
                  <div className="cms-panel__head">
                    <h2>Header Colors</h2>
                    <p>Controls the sticky top navigation bar across every page.</p>
                  </div>
                  <div className="cms-color-grid">
                    {renderColorControl(
                      'headerBg',
                      'Header Background Color',
                      'Top navigation bar background'
                    )}
                    {renderColorControl(
                      'headerText',
                      'Header Text & Link Color',
                      'Journal title, subtitle, and menu links'
                    )}
                  </div>
                </div>

                {/* Footer Colors */}
                <div className="cms-panel">
                  <div className="cms-panel__head">
                    <h2>Footer Colors</h2>
                    <p>Controls the four-column footer across every page.</p>
                  </div>
                  <div className="cms-color-grid">
                    {renderColorControl(
                      'footerBg',
                      'Footer Background Color',
                      'Bottom footer background'
                    )}
                    {renderColorControl(
                      'footerText',
                      'Footer Text & Link Color',
                      'Headings, links, contact details, and copyright'
                    )}
                  </div>
                </div>

                {/* Primary & Secondary Colors */}
                <div className="cms-panel">
                  <div className="cms-panel__head">
                    <h2>Primary, Secondary &amp; Accent Colors</h2>
                    <p>Controls headings, links, buttons, and highlights across the site.</p>
                  </div>
                  <div className="cms-color-grid cms-color-grid--3">
                    {renderColorControl(
                      'primaryColor',
                      'Primary Color',
                      'Headings, key surfaces & contrast text'
                    )}
                    {renderColorControl(
                      'secondaryColor',
                      'Secondary Color',
                      'Links, eyebrows & secondary buttons'
                    )}
                    {renderColorControl(
                      'accentColor',
                      'Accent / Button Color',
                      'Submit buttons, active underlines & highlights'
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 2. Home Page */}
          {activeTab === 'home' && (
            <div className="cms-stack">
              {/* Hero Reel Slides */}
              <div className="cms-panel">
                <div className="cms-panel__head">
                  <h2>Hero Reel Images (3 Slides)</h2>
                  <p>Image paths under <code>frontend/public/</code> shown in the home banner reel.</p>
                </div>
                <div className="cms-item-list">
                  {draft.heroSlides.map((slide, idx) => (
                    <div key={slide.id} className="cms-item-card">
                      <div className="cms-item-card__head">
                        <span className="cms-badge">Slide 0{idx + 1}</span>
                      </div>
                      <div className="cms-form-grid">
                        <label className="form-field">
                          <span>Image Path</span>
                          <input
                            type="text"
                            value={slide.src}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                heroSlides: p.heroSlides.map((s, i) =>
                                  i === idx ? { ...s, src: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Description (Alt Text)</span>
                          <input
                            type="text"
                            value={slide.alt}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                heroSlides: p.heroSlides.map((s, i) =>
                                  i === idx ? { ...s, alt: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Call for Papers */}
              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Call for Papers Announcements</h2>
                    <p>Displayed as folded paper sheets on the home page.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        callForPapers: [
                          ...p.callForPapers,
                          {
                            id: `cfp-${Date.now()}`,
                            badge: 'Open Call',
                            title: 'New Announcement Title',
                            summary: 'Enter call-for-papers summary here.',
                            lastDate: 'DD Month YYYY',
                            issueLabel: 'Scheduled: Upcoming Edition',
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Announcement
                  </button>
                </div>

                <div className="cms-item-list">
                  {draft.callForPapers.map((item, idx) => (
                    <div key={item.id} className="cms-item-card">
                      <div className="cms-item-card__head">
                        <span className="cms-badge">Announcement {idx + 1}</span>
                        <button
                          type="button"
                          className="cms-icon-danger"
                          aria-label="Delete announcement"
                          onClick={() =>
                            mutate((p) => ({
                              ...p,
                              callForPapers: p.callForPapers.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="cms-form-grid">
                        <label className="form-field">
                          <span>Badge Label</span>
                          <input
                            type="text"
                            value={item.badge}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                callForPapers: p.callForPapers.map((c, i) =>
                                  i === idx ? { ...c, badge: e.target.value } : c
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Schedule Label</span>
                          <input
                            type="text"
                            value={item.issueLabel}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                callForPapers: p.callForPapers.map((c, i) =>
                                  i === idx ? { ...c, issueLabel: e.target.value } : c
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field cms-span-2">
                          <span>Title</span>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                callForPapers: p.callForPapers.map((c, i) =>
                                  i === idx ? { ...c, title: e.target.value } : c
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field cms-span-2">
                          <span>Summary</span>
                          <textarea
                            rows={2}
                            value={item.summary}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                callForPapers: p.callForPapers.map((c, i) =>
                                  i === idx ? { ...c, summary: e.target.value } : c
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Last Date for Submission</span>
                          <input
                            type="text"
                            value={item.lastDate}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                callForPapers: p.callForPapers.map((c, i) =>
                                  i === idx ? { ...c, lastDate: e.target.value } : c
                                ),
                              }))
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Subject Areas */}
              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Subject Areas Carousel</h2>
                    <p>Vertical photo cards scrolling right to left on the home page.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        subjectAreas: [
                          ...p.subjectAreas,
                          {
                            id: `sub-${Date.now()}`,
                            title: 'New Subject Area',
                            image: '/subject-cs.jpg',
                            description: 'Brief scope summary for search.',
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Subject
                  </button>
                </div>

                <div className="cms-item-list">
                  {draft.subjectAreas.map((area, idx) => (
                    <div key={area.id} className="cms-item-card">
                      <div className="cms-item-card__head">
                        <span className="cms-badge">Subject {idx + 1}</span>
                        <button
                          type="button"
                          className="cms-icon-danger"
                          aria-label="Delete subject"
                          onClick={() =>
                            mutate((p) => ({
                              ...p,
                              subjectAreas: p.subjectAreas.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="cms-form-grid">
                        <label className="form-field">
                          <span>Title</span>
                          <input
                            type="text"
                            value={area.title}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                subjectAreas: p.subjectAreas.map((a, i) =>
                                  i === idx ? { ...a, title: e.target.value } : a
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Image Path</span>
                          <input
                            type="text"
                            value={area.image}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                subjectAreas: p.subjectAreas.map((a, i) =>
                                  i === idx ? { ...a, image: e.target.value } : a
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field cms-span-2">
                          <span>Search Description</span>
                          <input
                            type="text"
                            value={area.description}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                subjectAreas: p.subjectAreas.map((a, i) =>
                                  i === idx ? { ...a, description: e.target.value } : a
                                ),
                              }))
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. About Page */}
          {activeTab === 'about' && (
            <div className="cms-stack">
              <div className="cms-panel">
                <div className="cms-panel__head">
                  <h2>About Page Content</h2>
                  <p>Manage the narrative text and disclaimer on <code>/about</code>.</p>
                </div>
                <div className="cms-form-grid">
                  <label className="form-field">
                    <span>Section Eyebrow</span>
                    <input
                      type="text"
                      value={draft.aboutPage.eyebrow}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          aboutPage: { ...p.aboutPage, eyebrow: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field">
                    <span>Main Heading</span>
                    <input
                      type="text"
                      value={draft.aboutPage.heading}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          aboutPage: { ...p.aboutPage, heading: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="cms-item-list" style={{ marginTop: 12 }}>
                  {draft.aboutPage.paragraphs.map((para, idx) => (
                    <div key={idx} className="cms-inline-row">
                      <label className="form-field" style={{ flex: 1, marginBottom: 0 }}>
                        <span>Paragraph {idx + 1}</span>
                        <textarea
                          rows={3}
                          value={para}
                          onChange={(e) =>
                            mutate((p) => ({
                              ...p,
                              aboutPage: {
                                ...p.aboutPage,
                                paragraphs: p.aboutPage.paragraphs.map((x, i) =>
                                  i === idx ? e.target.value : x
                                ),
                              },
                            }))
                          }
                        />
                      </label>
                      <button
                        type="button"
                        className="cms-icon-danger"
                        aria-label="Remove paragraph"
                        onClick={() =>
                          mutate((p) => ({
                            ...p,
                            aboutPage: {
                              ...p.aboutPage,
                              paragraphs: p.aboutPage.paragraphs.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn btn--outline-blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        aboutPage: {
                          ...p.aboutPage,
                          paragraphs: [...p.aboutPage.paragraphs, 'New paragraph text.'],
                        },
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Paragraph
                  </button>
                </div>

                <label className="form-field" style={{ marginTop: 18 }}>
                  <span>Disclaimer Note</span>
                  <input
                    type="text"
                    value={draft.aboutPage.disclaimer}
                    onChange={(e) =>
                      mutate((p) => ({
                        ...p,
                        aboutPage: { ...p.aboutPage, disclaimer: e.target.value },
                      }))
                    }
                  />
                </label>
              </div>

              {/* Key Standards */}
              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Key Standards List</h2>
                    <p>Displayed in the sidebar card on <code>/about</code>.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        aboutPage: {
                          ...p.aboutPage,
                          standards: [...p.aboutPage.standards, 'New editorial standard'],
                        },
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Standard
                  </button>
                </div>
                <div className="cms-item-list">
                  {draft.aboutPage.standards.map((std, idx) => (
                    <div key={idx} className="cms-inline-row">
                      <input
                        type="text"
                        className="cms-input"
                        value={std}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            aboutPage: {
                              ...p.aboutPage,
                              standards: p.aboutPage.standards.map((s, i) =>
                                i === idx ? e.target.value : s
                              ),
                            },
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="cms-icon-danger"
                        aria-label="Remove standard"
                        onClick={() =>
                          mutate((p) => ({
                            ...p,
                            aboutPage: {
                              ...p.aboutPage,
                              standards: p.aboutPage.standards.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Journal Details / Quick Facts */}
              <div className="cms-panel">
                <div className="cms-panel__head">
                  <h2>Journal Details Cards</h2>
                  <p>Frequency, review type, ISSN, and publication fee shown on <code>/about</code>.</p>
                </div>
                <div className="cms-item-list">
                  {draft.quickFacts.map((fact, idx) => (
                    <div key={idx} className="cms-item-card">
                      <div className="cms-form-grid cms-form-grid--3">
                        <label className="form-field">
                          <span>Label</span>
                          <input
                            type="text"
                            value={fact.label}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                quickFacts: p.quickFacts.map((f, i) =>
                                  i === idx ? { ...f, label: e.target.value } : f
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Value</span>
                          <input
                            type="text"
                            value={fact.value}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                quickFacts: p.quickFacts.map((f, i) =>
                                  i === idx ? { ...f, value: e.target.value } : f
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Note</span>
                          <input
                            type="text"
                            value={fact.note}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                quickFacts: p.quickFacts.map((f, i) =>
                                  i === idx ? { ...f, note: e.target.value } : f
                                ),
                              }))
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. Publication Process */}
          {activeTab === 'process' && (
            <div className="cms-stack">
              <div className="cms-panel">
                <div className="cms-panel__head">
                  <h2>Publication Process Header</h2>
                  <p>Introductory text shown at the top of <code>/publication-process</code>.</p>
                </div>
                <div className="cms-form-grid">
                  <label className="form-field">
                    <span>Eyebrow</span>
                    <input
                      type="text"
                      value={draft.processPage.eyebrow}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          processPage: { ...p.processPage, eyebrow: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field">
                    <span>Heading</span>
                    <input
                      type="text"
                      value={draft.processPage.heading}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          processPage: { ...p.processPage, heading: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field cms-span-2">
                    <span>Lead Description</span>
                    <input
                      type="text"
                      value={draft.processPage.lead}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          processPage: { ...p.processPage, lead: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Workflow Steps</h2>
                    <p>Steps animate sequentially from left to right.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        processSteps: [
                          ...p.processSteps,
                          {
                            step: String(p.processSteps.length + 1).padStart(2, '0'),
                            title: 'New Step',
                            description: 'Describe this stage.',
                            timeline: 'TBD',
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Step
                  </button>
                </div>
                <div className="cms-item-list">
                  {draft.processSteps.map((step, idx) => (
                    <div key={idx} className="cms-item-card">
                      <div className="cms-item-card__head">
                        <span className="cms-badge">Step {step.step}</span>
                        <button
                          type="button"
                          className="cms-icon-danger"
                          aria-label="Delete step"
                          onClick={() =>
                            mutate((p) => ({
                              ...p,
                              processSteps: p.processSteps.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="cms-form-grid cms-form-grid--3">
                        <label className="form-field">
                          <span>Number</span>
                          <input
                            type="text"
                            value={step.step}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                processSteps: p.processSteps.map((s, i) =>
                                  i === idx ? { ...s, step: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Title</span>
                          <input
                            type="text"
                            value={step.title}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                processSteps: p.processSteps.map((s, i) =>
                                  i === idx ? { ...s, title: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Timeline</span>
                          <input
                            type="text"
                            value={step.timeline}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                processSteps: p.processSteps.map((s, i) =>
                                  i === idx ? { ...s, timeline: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field cms-span-3">
                          <span>Description</span>
                          <input
                            type="text"
                            value={step.description}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                processSteps: p.processSteps.map((s, i) =>
                                  i === idx ? { ...s, description: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Pre-Submission Checklist</h2>
                    <p>Checklist items shown below the workflow timeline.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        processPage: {
                          ...p.processPage,
                          checklist: [...p.processPage.checklist, 'New checklist requirement'],
                        },
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Item
                  </button>
                </div>
                <div className="cms-item-list">
                  {draft.processPage.checklist.map((item, idx) => (
                    <div key={idx} className="cms-inline-row">
                      <input
                        type="text"
                        className="cms-input"
                        value={item}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            processPage: {
                              ...p.processPage,
                              checklist: p.processPage.checklist.map((c, i) =>
                                i === idx ? e.target.value : c
                              ),
                            },
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="cms-icon-danger"
                        aria-label="Remove item"
                        onClick={() =>
                          mutate((p) => ({
                            ...p,
                            processPage: {
                              ...p.processPage,
                              checklist: p.processPage.checklist.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 5. Editorial Board */}
          {activeTab === 'board' && (
            <div className="cms-stack">
              <div className="cms-panel">
                <div className="cms-panel__head">
                  <h2>Editorial Board Page Text</h2>
                  <p>Heading and notice text shown on <code>/editorial-board</code>.</p>
                </div>
                <div className="cms-form-grid">
                  <label className="form-field">
                    <span>Eyebrow</span>
                    <input
                      type="text"
                      value={draft.boardPage.eyebrow}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          boardPage: { ...p.boardPage, eyebrow: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field">
                    <span>Heading</span>
                    <input
                      type="text"
                      value={draft.boardPage.heading}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          boardPage: { ...p.boardPage, heading: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field cms-span-2">
                    <span>Lead Description</span>
                    <input
                      type="text"
                      value={draft.boardPage.lead}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          boardPage: { ...p.boardPage, lead: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field cms-span-2">
                    <span>Disclaimer Notice</span>
                    <input
                      type="text"
                      value={draft.boardPage.disclaimer}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          boardPage: { ...p.boardPage, disclaimer: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Board Members</h2>
                    <p>Add, edit, or remove editorial board profiles.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        editorialBoard: [
                          ...p.editorialBoard,
                          {
                            id: `ed-${Date.now()}`,
                            initials: 'NB',
                            role: 'Associate Editor',
                            name: 'Dr. New Member',
                            department: 'Department Name',
                            institution: p.siteInfo.collegeName,
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Member
                  </button>
                </div>
                <div className="cms-item-list">
                  {draft.editorialBoard.map((member, idx) => (
                    <div key={member.id} className="cms-item-card">
                      <div className="cms-item-card__head">
                        <span className="cms-badge">{member.role}</span>
                        <button
                          type="button"
                          className="cms-icon-danger"
                          aria-label="Delete member"
                          onClick={() =>
                            mutate((p) => ({
                              ...p,
                              editorialBoard: p.editorialBoard.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="cms-form-grid cms-form-grid--3">
                        <label className="form-field">
                          <span>Initials</span>
                          <input
                            type="text"
                            maxLength={3}
                            value={member.initials}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                editorialBoard: p.editorialBoard.map((m, i) =>
                                  i === idx ? { ...m, initials: e.target.value } : m
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Role</span>
                          <input
                            type="text"
                            value={member.role}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                editorialBoard: p.editorialBoard.map((m, i) =>
                                  i === idx ? { ...m, role: e.target.value } : m
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Full Name</span>
                          <input
                            type="text"
                            value={member.name}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                editorialBoard: p.editorialBoard.map((m, i) =>
                                  i === idx ? { ...m, name: e.target.value } : m
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field cms-span-2">
                          <span>Department / Designation</span>
                          <input
                            type="text"
                            value={member.department}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                editorialBoard: p.editorialBoard.map((m, i) =>
                                  i === idx ? { ...m, department: e.target.value } : m
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Institution</span>
                          <input
                            type="text"
                            value={member.institution}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                editorialBoard: p.editorialBoard.map((m, i) =>
                                  i === idx ? { ...m, institution: e.target.value } : m
                                ),
                              }))
                            }
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 6. Contact & Policies */}
          {activeTab === 'contact' && (
            <div className="cms-stack">
              <div className="cms-panel">
                <div className="cms-panel__head">
                  <h2>Contact Page Text</h2>
                  <p>
                    Email, phone, address, and office hours are edited in{' '}
                    <strong>Site &amp; Header/Footer</strong>.
                  </p>
                </div>
                <div className="cms-form-grid">
                  <label className="form-field">
                    <span>Office Card Eyebrow</span>
                    <input
                      type="text"
                      value={draft.contactPage.eyebrow}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          contactPage: { ...p.contactPage, eyebrow: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field">
                    <span>Inquiry Form Heading</span>
                    <input
                      type="text"
                      value={draft.contactPage.formTitle}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          contactPage: { ...p.contactPage, formTitle: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field cms-span-2">
                    <span>Inquiry Form Intro</span>
                    <input
                      type="text"
                      value={draft.contactPage.formLead}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          contactPage: { ...p.contactPage, formLead: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="form-field cms-span-2">
                    <span>Contact Disclaimer Note</span>
                    <input
                      type="text"
                      value={draft.contactPage.note}
                      onChange={(e) =>
                        mutate((p) => ({
                          ...p,
                          contactPage: { ...p.contactPage, note: e.target.value },
                        }))
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Footer Policies List</h2>
                    <p>Policy items displayed in the footer across all pages.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        policies: [...p.policies, 'New Policy'],
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Policy
                  </button>
                </div>
                <div className="cms-item-list">
                  {draft.policies.map((policy, idx) => (
                    <div key={idx} className="cms-inline-row">
                      <input
                        type="text"
                        className="cms-input"
                        value={policy}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            policies: p.policies.map((x, i) =>
                              i === idx ? e.target.value : x
                            ),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="cms-icon-danger"
                        aria-label="Remove policy"
                        onClick={() =>
                          mutate((p) => ({
                            ...p,
                            policies: p.policies.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <p className="cms-note">
                  Want to connect this CMS to a database and server-side authentication?
                  We can implement real REST API endpoints inside the reserved{' '}
                  <code>backend/</code> folder next.{' '}
                  <button
                    type="button"
                    className="cms-link-inline"
                    onClick={() =>
                      showComingSoon('Node.js backend CMS persistence is not yet connected.')
                    }
                  >
                    Learn more
                  </button>
                </p>
              </div>
            </div>
          )}

          {/* 7. Photos & Media Manager */}
          {activeTab === 'media' && (
            <div className="cms-stack">
              {/* College Crest Logo */}
              <div className="cms-panel">
                <div className="cms-panel__head">
                  <h2>College / Journal Logo</h2>
                  <p>
                    Replace the logo displayed across the header, footer, admin login,
                    and CMS sidebar. Transparent PNGs are preserved automatically.
                  </p>
                </div>

                <div className="cms-logo-editor">
                  <div className="cms-logo-editor__preview">
                    <span className="logo-frame">
                      <img
                        src={draft.siteInfo.logoSrc || '/college-logo.png'}
                        alt="Current site logo preview"
                      />
                    </span>
                  </div>
                  <div className="cms-logo-editor__controls">
                    <label className="form-field">
                      <span>Logo Path / URL</span>
                      <input
                        type="text"
                        value={
                          draft.siteInfo.logoSrc.startsWith('data:')
                            ? '(Uploaded Logo Image)'
                            : draft.siteInfo.logoSrc
                        }
                        readOnly={draft.siteInfo.logoSrc.startsWith('data:')}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            siteInfo: { ...p.siteInfo, logoSrc: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <div className="cms-media-card__actions" style={{ justifyContent: 'flex-start' }}>
                      <label className="btn btn--gold btn--sm cms-upload-btn" style={{ flex: '0 0 auto' }}>
                        <Upload size={14} />
                        Replace Logo
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={async (event) => {
                            const file = event.target.files?.[0];
                            if (!file) return;
                            try {
                              const dataUrl = await readAndCompressImage(file, 480, 0.9, true);
                              mutate((p) => ({
                                ...p,
                                siteInfo: { ...p.siteInfo, logoSrc: dataUrl },
                              }));
                              setSavedNotice(
                                'Logo updated — click Save Changes to apply across the site.'
                              );
                            } catch {
                              setSavedNotice('Could not load that logo file.');
                            }
                          }}
                        />
                      </label>
                      {draft.siteInfo.logoSrc !== '/college-logo.png' && (
                        <button
                          type="button"
                          className="btn btn--outline-blue btn--sm"
                          onClick={() =>
                            mutate((p) => ({
                              ...p,
                              siteInfo: { ...p.siteInfo, logoSrc: '/college-logo.png' },
                            }))
                          }
                        >
                          <RotateCcw size={14} />
                          Reset Default Logo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Hero Background Videos (Home Page)</h2>
                    <p>
                      Real looping <code>.mp4</code> videos played in sequence on the
                      right side of the home hero banner.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        heroSlides: [
                          ...p.heroSlides,
                          {
                            id: `vid-${Date.now()}`,
                            src: '/hero-video-1.mp4',
                            alt: 'New hero video clip',
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Video Clip
                  </button>
                </div>

                <div className="cms-media-grid">
                  {draft.heroSlides.map((slide, idx) => (
                    <div key={slide.id} className="cms-media-card">
                      <div className="cms-media-card__thumb">
                        {slide.src.endsWith('.mp4') || slide.src.endsWith('.webm') ? (
                          <video
                            src={slide.src}
                            muted
                            loop
                            autoPlay
                            playsInline
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <img src={slide.src} alt={slide.alt} />
                        )}
                        <span className="cms-media-card__badge">
                          Video {String(idx + 1).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="cms-media-card__body">
                        <label className="form-field">
                          <span>Video Path / URL (.mp4 / .webm)</span>
                          <input
                            type="text"
                            value={slide.src}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                heroSlides: p.heroSlides.map((s, i) =>
                                  i === idx ? { ...s, src: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Description</span>
                          <input
                            type="text"
                            value={slide.alt}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                heroSlides: p.heroSlides.map((s, i) =>
                                  i === idx ? { ...s, alt: e.target.value } : s
                                ),
                              }))
                            }
                          />
                        </label>
                        <div className="cms-media-card__actions">
                          {draft.heroSlides.length > 1 && (
                            <button
                              type="button"
                              className="cms-icon-danger"
                              aria-label="Delete hero video"
                              onClick={() =>
                                mutate((p) => ({
                                  ...p,
                                  heroSlides: p.heroSlides.filter((_, i) => i !== idx),
                                }))
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="cms-note">
                  Place any new <code>.mp4</code> clip inside <code>frontend/public/</code>{' '}
                  and enter its path (for example <code>/my-video.mp4</code>).
                </p>
              </div>

              <div className="cms-panel">
                <div className="cms-panel__head cms-panel__head--split">
                  <div>
                    <h2>Subject Areas Photos (Home Page Carousel)</h2>
                    <p>
                      Upload new photos, replace existing vertical (`3:4`) topic images,
                      or add new subject area cards.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--blue btn--sm"
                    onClick={() =>
                      mutate((p) => ({
                        ...p,
                        subjectAreas: [
                          ...p.subjectAreas,
                          {
                            id: `sub-${Date.now()}`,
                            title: 'New Subject Area',
                            image: '/subject-cs.jpg',
                            description: 'Brief scope summary for search.',
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={14} />
                    Add Subject Photo
                  </button>
                </div>

                <div className="cms-media-grid cms-media-grid--portrait">
                  {draft.subjectAreas.map((area, idx) => (
                    <div key={area.id} className="cms-media-card">
                      <div className="cms-media-card__thumb cms-media-card__thumb--portrait">
                        <img src={area.image} alt={area.title} />
                        <span className="cms-media-card__badge">{area.title}</span>
                      </div>
                      <div className="cms-media-card__body">
                        <label className="form-field">
                          <span>Card Title</span>
                          <input
                            type="text"
                            value={area.title}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                subjectAreas: p.subjectAreas.map((a, i) =>
                                  i === idx ? { ...a, title: e.target.value } : a
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className="form-field">
                          <span>Image Path / URL</span>
                          <input
                            type="text"
                            value={
                              area.image.startsWith('data:')
                                ? '(Uploaded Image)'
                                : area.image
                            }
                            readOnly={area.image.startsWith('data:')}
                            onChange={(e) =>
                              mutate((p) => ({
                                ...p,
                                subjectAreas: p.subjectAreas.map((a, i) =>
                                  i === idx ? { ...a, image: e.target.value } : a
                                ),
                              }))
                            }
                          />
                        </label>
                        <div className="cms-media-card__actions">
                          <label className="btn btn--gold btn--sm cms-upload-btn">
                            <Upload size={14} />
                            Replace Photo
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={async (event) => {
                                const file = event.target.files?.[0];
                                if (!file) return;
                                try {
                                  const dataUrl = await readAndCompressImage(file, 720);
                                  mutate((p) => ({
                                    ...p,
                                    subjectAreas: p.subjectAreas.map((a, i) =>
                                      i === idx ? { ...a, image: dataUrl } : a
                                    ),
                                  }));
                                  setSavedNotice(
                                    `Replaced "${area.title}" photo — click Save Changes to publish.`
                                  );
                                } catch {
                                  setSavedNotice('Could not load that image file.');
                                }
                              }}
                            />
                          </label>
                          {draft.subjectAreas.length > 1 && (
                            <button
                              type="button"
                              className="cms-icon-danger"
                              aria-label="Delete subject card"
                              onClick={() =>
                                mutate((p) => ({
                                  ...p,
                                  subjectAreas: p.subjectAreas.filter((_, i) => i !== idx),
                                }))
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="cms-note">
                  Uploaded images are automatically resized and saved in your browser.
                  Click <strong>Save Changes</strong> when done to apply them across the
                  live site.
                </p>
              </div>
            </div>
          )}

          {/* 8. Editorial Team Menu (Managing Editor & Associate Editor only) */}
          {activeTab === 'editorial-team' && (() => {
            const q = teamSearch.trim().toLowerCase();
            const filteredTeam = draft.editorialBoard.filter(
              (m) =>
                !q ||
                m.name.toLowerCase().includes(q) ||
                m.role.toLowerCase().includes(q) ||
                m.department.toLowerCase().includes(q) ||
                m.institution.toLowerCase().includes(q) ||
                (m.email || '').toLowerCase().includes(q) ||
                (m.phone || '').toLowerCase().includes(q)
            );

            const handleAddEditorialMember = async (e: React.FormEvent) => {
              e.preventDefault();
              setTeamFormError('');
              const name = teamForm.name.trim();
              const rawDept = teamForm.department.trim();
              const department =
                rawDept === 'Other' ? teamForm.departmentOther.trim() : rawDept;
              const institution = teamForm.institution.trim();
              const email = teamForm.email.trim().toLowerCase();
              const phone = teamForm.phone.trim();

              if (name.length < 2) {
                setTeamFormError('Please enter the member full name.');
                return;
              }
              if (!rawDept || (rawDept === 'Other' && department.length < 2)) {
                setTeamFormError('Please select or enter the department.');
                return;
              }
              if (institution.length < 2) {
                setTeamFormError('Please enter the institution name.');
                return;
              }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
                setTeamFormError('Please enter a valid email address.');
                return;
              }
              if (!phone || !/^[+\d][\d\s\-()]{5,14}$/.test(phone)) {
                setTeamFormError('Please enter a valid phone number.');
                return;
              }

              setTeamSending(true);
              try {
                const res = await fetch(
                  `${BACKEND_URL}/api/admin/editorial-invitations`,
                  {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Accept: 'application/json',
                    },
                    body: JSON.stringify({
                      name,
                      role: teamForm.role,
                      department,
                      institution,
                      email,
                      phone,
                    }),
                  }
                );
                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || 'Failed to send invitation email.');
                }

                mutateAndSave((p) => ({
                  ...p,
                  editorialBoard: [
                    ...p.editorialBoard,
                    {
                      id: `ed-${Date.now()}`,
                      initials: getNameInitials(name),
                      role: teamForm.role,
                      name,
                      department,
                      institution,
                      email,
                      phone,
                    },
                  ],
                }));
                setTeamForm({
                  name: '',
                  role: EDITORIAL_ROLES[0],
                  department: '',
                  departmentOther: '',
                  institution: draft.siteInfo.collegeName,
                  email: '',
                  phone: '',
                });
                fetchInvitations();
                setModalContent({
                  title: 'Invitation email sent',
                  text: `An Accept / Decline invitation email was sent to ${email}. When accepted, a unique login password is generated and shown to them.`,
                });
                setShowSavedModal(true);
              } catch (err) {
                setTeamFormError(
                  err instanceof Error && err.message !== 'Failed to fetch'
                    ? err.message
                    : 'Unable to reach backend server on http://localhost:5000. Start it with "npm start" inside backend/.'
                );
              } finally {
                setTeamSending(false);
              }
            };

            return (
              <div className="cms-stack">
                <div className="cms-panel">
                  <div className="cms-panel__head">
                    <h2>Add Editorial Team Member</h2>
                    <p>
                      Members added here are saved immediately and synced with the public{' '}
                      <code>/editorial-board</code> page.
                    </p>
                  </div>

                  {teamFormError && (
                    <p className="cms-inline-error" role="alert">
                      {teamFormError}
                    </p>
                  )}

                  <form className="cms-form-grid cms-form-grid--3" onSubmit={handleAddEditorialMember}>
                    <label className="form-field">
                      <span>Full Name *</span>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Dr. Priya Nair"
                        value={teamForm.name}
                        onChange={(e) =>
                          setTeamForm((prev) => ({ ...prev, name: e.target.value }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>Role *</span>
                      <select
                        required
                        value={teamForm.role}
                        onChange={(e) =>
                          setTeamForm((prev) => ({ ...prev, role: e.target.value }))
                        }
                      >
                        {EDITORIAL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="form-field">
                      <span>Department *</span>
                      <select
                        required
                        value={teamForm.department}
                        onChange={(e) =>
                          setTeamForm((prev) => ({
                            ...prev,
                            department: e.target.value,
                            departmentOther: e.target.value === 'Other' ? prev.departmentOther : '',
                          }))
                        }
                      >
                        <option value="">Select department...</option>
                        {DEPARTMENT_GROUPS.map((group) => (
                          <optgroup key={group.label} label={group.label}>
                            {group.options.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                        <option value="Other">Other (Specify below)</option>
                      </select>
                      {teamForm.department === 'Other' && (
                        <input
                          type="text"
                          required
                          placeholder="Enter department name"
                          style={{ marginTop: 8 }}
                          value={teamForm.departmentOther}
                          onChange={(e) =>
                            setTeamForm((prev) => ({
                              ...prev,
                              departmentOther: e.target.value,
                            }))
                          }
                        />
                      )}
                    </div>
                    <label className="form-field">
                      <span>Institution *</span>
                      <input
                        type="text"
                        required
                        value={teamForm.institution}
                        onChange={(e) =>
                          setTeamForm((prev) => ({ ...prev, institution: e.target.value }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>Email *</span>
                      <input
                        type="email"
                        required
                        placeholder="editor@mcc.edu.in"
                        value={teamForm.email}
                        onChange={(e) =>
                          setTeamForm((prev) => ({ ...prev, email: e.target.value }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>Phone *</span>
                      <input
                        type="tel"
                        required
                        placeholder="+91 9876543210"
                        value={teamForm.phone}
                        onChange={(e) =>
                          setTeamForm((prev) => ({ ...prev, phone: e.target.value }))
                        }
                      />
                    </label>
                    <div className="cms-span-3">
                      <button
                        type="submit"
                        className="btn btn--gold btn--sm"
                        disabled={teamSending}
                      >
                        <Mail size={15} />
                        {teamSending
                          ? 'Sending Invitation Email…'
                          : 'Add & Send Invitation Email'}
                      </button>
                    </div>
                  </form>
                </div>

                <div className="cms-panel">
                  <div className="cms-panel__head cms-panel__head--split">
                    <div>
                      <h2>Editorial Team Invitations ({invites.length})</h2>
                      <p>
                        Live status of sent Accept / Decline emails. Accepted members
                        automatically receive a unique login password.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline-blue btn--icon"
                      onClick={fetchInvitations}
                      disabled={invitesLoading}
                      title="Refresh"
                      aria-label="Refresh editorial invitations"
                    >
                      <RotateCcw size={15} className={invitesLoading ? 'btn-spin' : undefined} />
                    </button>
                  </div>

                  {invitesError && (
                    <p className="cms-inline-error" role="alert">
                      {invitesError}
                    </p>
                  )}

                  <div className="cms-table-wrap">
                    <table className="cms-table">
                      <thead>
                        <tr>
                          <th>Invitee</th>
                          <th>Role</th>
                          <th>Department</th>
                          <th>Status</th>
                          <th>Sent</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invitesLoading ? (
                          <tr>
                            <td colSpan={6} className="cms-table-empty">
                              Loading invitations…
                            </td>
                          </tr>
                        ) : invites.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="cms-table-empty">
                              No editorial invitations sent yet.
                            </td>
                          </tr>
                        ) : (
                          invites.map((inv) => (
                            <tr key={inv.invite_id}>
                              <td>
                                <div className="cms-member-cell">
                                  <span className="cms-member-avatar">
                                    {getNameInitials(inv.full_name)}
                                  </span>
                                  <div>
                                    <strong>{inv.full_name}</strong>
                                    <div className="cms-table-muted">{inv.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <span className="cms-badge">{inv.role}</span>
                              </td>
                              <td>{inv.department}</td>
                              <td>
                                <span
                                  className={`cms-invite-badge cms-invite-badge--${inv.status}`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                              <td className="cms-table-muted">
                                {inv.created_at
                                  ? new Date(inv.created_at).toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : '—'}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="cms-icon-danger"
                                  aria-label={`Delete invitation for ${inv.full_name}`}
                                  onClick={() => handleDeleteInvitation(inv.invite_id)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="cms-panel">
                  <div className="cms-panel__head cms-panel__head--split">
                    <div>
                      <h2>Accepted Editorial Team ({acceptedEditorialUsers.length})</h2>
                      <p>
                        Live accounts from MySQL <code>users</code> table with role{' '}
                        <strong>Managing Editor</strong> or <strong>Associate Editor</strong>.
                      </p>
                    </div>
                    <div className="cms-search-wrap">
                      <Search size={15} aria-hidden="true" />
                      <input
                        type="search"
                        className="cms-search-input"
                        placeholder="Search accepted members..."
                        value={teamSearch}
                        onChange={(e) => setTeamSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="cms-table-wrap">
                    <table className="cms-table">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Role</th>
                          <th>Department</th>
                          <th>Institution</th>
                          <th>Contact</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const fq = teamSearch.trim().toLowerCase();
                          const filteredAccepted = acceptedEditorialUsers.filter(
                            (m) =>
                              !fq ||
                              m.full_name.toLowerCase().includes(fq) ||
                              m.email.toLowerCase().includes(fq) ||
                              m.role.toLowerCase().includes(fq) ||
                              (m.department || '').toLowerCase().includes(fq) ||
                              (m.institution || '').toLowerCase().includes(fq)
                          );
                          const formatRoleLabel = (role: string) =>
                            role === 'managing_editor'
                              ? 'Managing Editor'
                              : role === 'associate_editor'
                                ? 'Associate Editor'
                                : role;

                          if (invitesLoading) {
                            return (
                              <tr>
                                <td colSpan={6} className="cms-table-empty">
                                  Loading accepted members from MySQL…
                                </td>
                              </tr>
                            );
                          }
                          if (filteredAccepted.length === 0) {
                            return (
                              <tr>
                                <td colSpan={6} className="cms-table-empty">
                                  {acceptedEditorialUsers.length === 0
                                    ? 'No accepted editorial team members in users table yet.'
                                    : 'No accepted members match your search.'}
                                </td>
                              </tr>
                            );
                          }
                          return filteredAccepted.map((member) => (
                            <tr key={member.user_id}>
                              <td>
                                <div className="cms-member-cell">
                                  <span className="cms-member-avatar">
                                    {getNameInitials(member.full_name)}
                                  </span>
                                  <strong>{member.full_name}</strong>
                                </div>
                              </td>
                              <td>
                                <span className="cms-badge">
                                  {formatRoleLabel(member.role)}
                                </span>
                              </td>
                              <td>{member.department || '—'}</td>
                              <td>{member.institution || '—'}</td>
                              <td className="cms-table-muted">
                                <div>{member.email}</div>
                                {member.phone && <div>{member.phone}</div>}
                              </td>
                              <td>
                                <span
                                  className={`cms-invite-badge ${
                                    member.is_active
                                      ? 'cms-invite-badge--accepted'
                                      : 'cms-invite-badge--declined'
                                  }`}
                                >
                                  {member.is_active ? 'Active' : 'Disabled'}
                                </span>
                              </td>
                            </tr>
                          ));
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 9. Users Directory Menu (Live from MySQL journalpublication.users) */}
          {activeTab === 'users' && (() => {
            const q = userSearch.trim().toLowerCase();
            const filteredUsers = mysqlUsers.filter((u) => {
              const matchesRole = userRoleFilter === 'all' || u.role === userRoleFilter;
              const matchesQuery =
                !q ||
                u.full_name.toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q) ||
                (u.department || '').toLowerCase().includes(q) ||
                (u.institution || '').toLowerCase().includes(q) ||
                u.role.toLowerCase().includes(q);
              return matchesRole && matchesQuery;
            });

            return (
              <div className="cms-stack">
                <div className="cms-panel">
                  <div className="cms-panel__head cms-panel__head--split">
                    <div>
                      <h2>All Users ({mysqlUsers.length})</h2>
                      <p>Live accounts registered in MySQL (<code>journalpublication.users</code>).</p>
                    </div>
                    <div className="cms-toolbar-row">
                      <select
                        className="cms-filter-select"
                        aria-label="Filter users by role"
                        value={userRoleFilter}
                        onChange={(e) =>
                          setUserRoleFilter(e.target.value as 'all' | DirectoryUserRole)
                        }
                      >
                        <option value="all">All Roles</option>
                        <option value="author">Author</option>
                        <option value="reviewer">Reviewer</option>
                        <option value="editor">Editor</option>
                        <option value="admin">Admin</option>
                      </select>
                      <div className="cms-search-wrap">
                        <Search size={15} aria-hidden="true" />
                        <input
                          type="search"
                          className="cms-search-input"
                          placeholder="Search users..."
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn--outline-blue btn--icon"
                        onClick={fetchMysqlUsers}
                        disabled={mysqlUsersLoading}
                        title="Refresh"
                        aria-label="Refresh users"
                      >
                        <RotateCcw size={15} className={mysqlUsersLoading ? 'btn-spin' : undefined} />
                      </button>
                    </div>
                  </div>

                  {mysqlUsersError && (
                    <p className="cms-inline-error" role="alert">
                      {mysqlUsersError}
                    </p>
                  )}

                  <div className="cms-table-wrap">
                    <table className="cms-table">
                      <thead>
                        <tr>
                          <th>User</th>
                          <th>Department</th>
                          <th>Institution</th>
                          <th>Phone / ORCID</th>
                          <th>Status</th>
                          <th>Joined</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mysqlUsersLoading ? (
                          <tr>
                            <td colSpan={6} className="cms-table-empty">
                              Loading users from MySQL...
                            </td>
                          </tr>
                        ) : filteredUsers.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="cms-table-empty">
                              {mysqlUsers.length === 0
                                ? 'No registered users found in MySQL.'
                                : 'No users match your search filter.'}
                            </td>
                          </tr>
                        ) : (
                          filteredUsers.map((user) => (
                            <tr key={user.user_id}>
                              <td>
                                <div className="cms-member-cell">
                                  <span className="cms-member-avatar">
                                    {getNameInitials(user.full_name)}
                                  </span>
                                  <div>
                                    <strong>{user.full_name}</strong>
                                    <div className="cms-table-muted">{user.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td>{user.department || '—'}</td>
                              <td>{user.institution || '—'}</td>
                              <td className="cms-table-muted">
                                {user.phone || user.orcid_id ? (
                                  <>
                                    {user.phone && <div>{user.phone}</div>}
                                    {user.orcid_id && <div>{user.orcid_id}</div>}
                                  </>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className={`cms-status-toggle ${
                                    user.is_active ? 'is-active' : 'is-disabled'
                                  }`}
                                  onClick={() => handleToggleMysqlUserStatus(user)}
                                >
                                  {user.is_active ? 'Active' : 'Disabled'}
                                </button>
                              </td>
                              <td className="cms-table-muted">
                                {user.created_at
                                  ? new Date(user.created_at).toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : '—'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 10. Reviewers Directory Menu (Live from MySQL role = 'reviewer') */}
          {activeTab === 'reviewers' && (() => {
            const allReviewers = mysqlUsers.filter((u) => u.role === 'reviewer');
            const q = reviewerSearch.trim().toLowerCase();
            const filteredReviewers = allReviewers.filter(
              (r) =>
                !q ||
                r.full_name.toLowerCase().includes(q) ||
                r.email.toLowerCase().includes(q) ||
                (r.department || '').toLowerCase().includes(q) ||
                (r.institution || '').toLowerCase().includes(q)
            );

            return (
              <div className="cms-stack">
                <div className="cms-panel">
                  <div className="cms-panel__head cms-panel__head--split">
                    <div>
                      <h2>All Reviewers ({allReviewers.length})</h2>
                      <p>
                        Live list of users with the <code>reviewer</code> role in MySQL.
                        Change any user&apos;s role to <strong>Reviewer</strong> in the{' '}
                        <strong>Users</strong> tab to include them here.
                      </p>
                    </div>
                    <div className="cms-toolbar-row">
                      <div className="cms-search-wrap">
                        <Search size={15} aria-hidden="true" />
                        <input
                          type="search"
                          className="cms-search-input"
                          placeholder="Search reviewers..."
                          value={reviewerSearch}
                          onChange={(e) => setReviewerSearch(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn--outline-blue btn--icon"
                        onClick={fetchMysqlUsers}
                        disabled={mysqlUsersLoading}
                        title="Refresh"
                        aria-label="Refresh reviewers"
                      >
                        <RotateCcw size={15} className={mysqlUsersLoading ? 'btn-spin' : undefined} />
                      </button>
                    </div>
                  </div>

                  {mysqlUsersError && (
                    <p className="cms-inline-error" role="alert">
                      {mysqlUsersError}
                    </p>
                  )}

                  <div className="cms-table-wrap">
                    <table className="cms-table">
                      <thead>
                        <tr>
                          <th>Reviewer</th>
                          <th>Department / Expertise</th>
                          <th>Institution</th>
                          <th>Phone / ORCID</th>
                          <th>Status</th>
                          <th>Joined</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mysqlUsersLoading ? (
                          <tr>
                            <td colSpan={6} className="cms-table-empty">
                              Loading reviewers from MySQL...
                            </td>
                          </tr>
                        ) : filteredReviewers.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="cms-table-empty">
                              {allReviewers.length === 0
                                ? 'No reviewers found yet. Set a user role to "Reviewer" under the Users tab.'
                                : 'No reviewers match your search.'}
                            </td>
                          </tr>
                        ) : (
                          filteredReviewers.map((rev) => (
                            <tr key={rev.user_id}>
                              <td>
                                <div className="cms-member-cell">
                                  <span className="cms-member-avatar">
                                    {getNameInitials(rev.full_name)}
                                  </span>
                                  <div>
                                    <strong>{rev.full_name}</strong>
                                    <div className="cms-table-muted">{rev.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td>{rev.department || '—'}</td>
                              <td>{rev.institution || '—'}</td>
                              <td className="cms-table-muted">
                                {rev.phone || rev.orcid_id ? (
                                  <>
                                    {rev.phone && <div>{rev.phone}</div>}
                                    {rev.orcid_id && <div>{rev.orcid_id}</div>}
                                  </>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className={`cms-status-toggle ${
                                    rev.is_active ? 'is-active' : 'is-disabled'
                                  }`}
                                  onClick={() => handleToggleMysqlUserStatus(rev)}
                                >
                                  {rev.is_active ? 'Active' : 'Disabled'}
                                </button>
                              </td>
                              <td className="cms-table-muted">
                                {rev.created_at
                                  ? new Date(rev.created_at).toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : '—'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 11. Email & SMTP Settings (Direct backend/.env Updater) */}
          {activeTab === 'email' && (() => {
            const es = draft.emailSettings;

            const handleSaveEmailEnv = async (e: React.FormEvent) => {
              e.preventDefault();
              setEmailErrorMsg(null);
              setEmailSaving(true);

              try {
                const res = await fetch(`${BACKEND_URL}/api/settings/email`, {
                  method: 'PUT',
                  headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                  },
                  body: JSON.stringify({
                    fromName: es.fromName,
                    fromAddress: es.fromAddress,
                    replyTo: es.replyTo,
                    subjectPrefix: es.subjectPrefix,
                    signature: es.signature,
                    smtpHost: es.smtpHost,
                    smtpPort: es.smtpPort,
                    smtpSecure: es.smtpSecure,
                    smtpUser: es.smtpUser,
                    smtpPass: smtpPassword,
                  }),
                });

                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || 'Failed to save email settings.');
                }

                setEmailHasPassword(Boolean(data.hasPassword));
                setSmtpPassword('');
                setModalContent({
                  title: 'Email settings updated',
                  text: 'Your From Address, SMTP settings, and message details were saved directly to backend/.env.',
                });
                setShowSavedModal(true);
              } catch (err) {
                setEmailErrorMsg(
                  err instanceof Error && err.message !== 'Failed to fetch'
                    ? err.message
                    : 'Unable to reach backend server on http://localhost:5000. Please start the backend server ("npm start" in backend/) and try again.'
                );
              } finally {
                setEmailSaving(false);
              }
            };

            const handleTestEmail = async () => {
              setEmailErrorMsg(null);
              const targetEmail = (testRecipient || es.fromAddress).trim();
              if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(targetEmail)) {
                setEmailErrorMsg('Please enter a valid email address to send the test mail.');
                return;
              }
              setEmailTesting(true);
              try {
                const res = await fetch(`${BACKEND_URL}/api/settings/email/test`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                  },
                  body: JSON.stringify({
                    fromName: es.fromName,
                    fromAddress: es.fromAddress,
                    replyTo: es.replyTo,
                    subjectPrefix: es.subjectPrefix,
                    signature: es.signature,
                    smtpHost: es.smtpHost,
                    smtpPort: es.smtpPort,
                    smtpSecure: es.smtpSecure,
                    smtpUser: es.smtpUser,
                    smtpPass: smtpPassword,
                    testTo: targetEmail,
                  }),
                });
                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || 'Failed to send test email.');
                }
                setModalContent({
                  title: 'Test email sent',
                  text: `A test email was sent successfully to ${targetEmail}. Please check your inbox.`,
                });
                setShowSavedModal(true);
              } catch (err) {
                setEmailErrorMsg(
                  err instanceof Error && err.message !== 'Failed to fetch'
                    ? err.message
                    : 'Unable to reach backend server on http://localhost:5000. Start it with "npm start" inside backend/.'
                );
              } finally {
                setEmailTesting(false);
              }
            };

            const handleResetEmailDefaults = async () => {
              setEmailErrorMsg(null);
              if (!window.confirm('Restore the default Email Address, SMTP settings, and App Password?')) {
                return;
              }
              setEmailResetting(true);
              try {
                const res = await fetch(`${BACKEND_URL}/api/settings/email/reset`, {
                  method: 'POST',
                  headers: { Accept: 'application/json' },
                });
                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || 'Failed to reset email settings.');
                }
                const s = data.settings || {};
                setDraft((prev) => ({
                  ...prev,
                  emailSettings: {
                    ...prev.emailSettings,
                    fromName: s.fromName || '',
                    fromAddress: s.fromAddress || '',
                    replyTo: s.replyTo || '',
                    subjectPrefix: s.subjectPrefix || '',
                    signature: s.signature || '',
                    smtpHost: s.smtpHost || '',
                    smtpPort: s.smtpPort || '587',
                    smtpSecure: s.smtpSecure === 'true' ? 'true' : 'false',
                    smtpUser: s.smtpUser || '',
                  },
                }));
                setEmailHasPassword(Boolean(s.hasPassword));
                setSmtpPassword('');
                setTestRecipient(s.fromAddress || '');
                setModalContent({
                  title: 'Restored to default',
                  text: 'Your original default Email Address, SMTP details, and App Password have been restored in backend/.env.',
                });
                setShowSavedModal(true);
              } catch (err) {
                setEmailErrorMsg(
                  err instanceof Error && err.message !== 'Failed to fetch'
                    ? err.message
                    : 'Unable to reach backend server on http://localhost:5000. Please restart the backend server and try again.'
                );
              } finally {
                setEmailResetting(false);
              }
            };

            return (
              <div className="cms-stack">
                <form className="cms-panel" onSubmit={handleSaveEmailEnv}>
                  <div className="cms-panel__head cms-panel__head--split">
                    <div>
                      <h2>Email &amp; SMTP Settings</h2>
                      <p>
                        Changes made here update <code>backend/.env</code> directly — no
                        manual copy-paste or hardcoding needed.
                      </p>
                    </div>
                    {emailLoading && (
                      <span className="cms-badge">Loading from .env…</span>
                    )}
                    {!emailLoading && emailHasPassword && (
                      <span className="cms-status-toggle is-active" style={{ cursor: 'default' }}>
                        SMTP Password Saved
                      </span>
                    )}
                  </div>

                  {emailErrorMsg && (
                    <p className="cms-inline-error" role="alert">
                      {emailErrorMsg}
                    </p>
                  )}

                  <div className="cms-preset-row" role="group" aria-label="SMTP provider presets">
                    <span className="cms-preset-label">Quick Preset:</span>
                    {SMTP_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className={`cms-preset-btn ${
                          preset.host && es.smtpHost === preset.host ? 'is-active' : ''
                        }`}
                        onClick={() =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: {
                              ...p.emailSettings,
                              smtpHost: preset.host,
                              smtpPort: preset.port,
                              smtpSecure: preset.secure,
                            },
                          }))
                        }
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="cms-form-grid">
                    <label className="form-field">
                      <span>From Name</span>
                      <input
                        type="text"
                        placeholder="e.g., The Campus Scholar"
                        value={es.fromName}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: { ...p.emailSettings, fromName: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>From Email Address *</span>
                      <input
                        type="email"
                        required
                        placeholder="e.g., journal@mcc.edu.in"
                        value={es.fromAddress}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: { ...p.emailSettings, fromAddress: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>Reply-To Address</span>
                      <input
                        type="email"
                        placeholder="Optional — defaults to From Address"
                        value={es.replyTo}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: { ...p.emailSettings, replyTo: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>SMTP Host *</span>
                      <input
                        type="text"
                        required
                        placeholder="smtp.gmail.com"
                        value={es.smtpHost}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: { ...p.emailSettings, smtpHost: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>SMTP Port *</span>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        placeholder="587"
                        value={es.smtpPort}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: {
                              ...p.emailSettings,
                              smtpPort: e.target.value.replace(/[^\d]/g, ''),
                            },
                          }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>Encryption</span>
                      <select
                        value={es.smtpSecure}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: {
                              ...p.emailSettings,
                              smtpSecure: e.target.value as 'false' | 'true',
                            },
                          }))
                        }
                      >
                        <option value="false">STARTTLS / TLS — Port 587</option>
                        <option value="true">SSL / Implicit TLS — Port 465</option>
                      </select>
                    </label>
                    <label className="form-field">
                      <span>SMTP Username</span>
                      <input
                        type="text"
                        placeholder="Usually your full email address"
                        value={es.smtpUser}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: { ...p.emailSettings, smtpUser: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <div className="form-field">
                      <span>SMTP Password / App Password</span>
                      <div className="cms-password-wrap">
                        <input
                          type={showSmtpPassword ? 'text' : 'password'}
                          placeholder={
                            emailHasPassword
                              ? 'Leave blank to keep existing saved password'
                              : 'Enter SMTP password / Gmail App Password'
                          }
                          autoComplete="new-password"
                          value={smtpPassword}
                          onChange={(e) => setSmtpPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="cms-password-toggle"
                          aria-label={showSmtpPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowSmtpPassword((prev) => !prev)}
                        >
                          {showSmtpPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                    <label className="form-field">
                      <span>Email Subject Prefix</span>
                      <input
                        type="text"
                        placeholder="e.g., [The Campus Scholar]"
                        value={es.subjectPrefix}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: {
                              ...p.emailSettings,
                              subjectPrefix: e.target.value,
                            },
                          }))
                        }
                      />
                    </label>
                    <label className="form-field">
                      <span>Default Email Message / Signature</span>
                      <input
                        type="text"
                        placeholder="e.g., Editorial Office — The Campus Scholar"
                        value={es.signature}
                        onChange={(e) =>
                          mutate((p) => ({
                            ...p,
                            emailSettings: { ...p.emailSettings, signature: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <label className="form-field cms-span-2">
                      <span>Send Test Email To</span>
                      <input
                        type="email"
                        placeholder={es.fromAddress || 'Defaults to From Email Address'}
                        value={testRecipient}
                        onChange={(e) => setTestRecipient(e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="form-actions" style={{ marginTop: 22 }}>
                    <button
                      type="submit"
                      className="btn btn--gold"
                      disabled={emailSaving || emailTesting || emailResetting}
                    >
                      <Save size={15} />
                      {emailSaving ? 'Saving to .env…' : 'Save Email Settings'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--blue"
                      disabled={emailTesting || emailSaving || emailResetting}
                      onClick={handleTestEmail}
                    >
                      <Mail size={15} />
                      {emailTesting ? 'Sending Test Email…' : 'Test'}
                    </button>
                    <button
                      type="button"
                      className="btn btn--outline-blue"
                      disabled={emailResetting || emailSaving || emailTesting}
                      onClick={handleResetEmailDefaults}
                    >
                      <RotateCcw size={15} />
                      {emailResetting ? 'Restoring…' : 'Reset to Default'}
                    </button>
                  </div>

                  <p className="cms-note">
                    For <strong>Gmail</strong>, use a 16-character Google{' '}
                    <strong>App Password</strong> (with 2-Step Verification enabled). The
                    saved password is never sent back to the browser — leave the field
                    blank to keep your existing password when changing other details.
                  </p>
                </form>
              </div>
            );
          })()}

          {/* 12. Admin Change Password (updates MySQL users table) */}
          {activeTab === 'change-password' && (() => {
            const handleAdminChangePassword = async (e: React.FormEvent) => {
              e.preventDefault();
              setAdminPwError(null);

              const { currentPassword, newPassword, confirmPassword } = adminPwForm;
              if (!currentPassword) {
                setAdminPwError('Please enter your current password.');
                return;
              }
              if (newPassword.length < 8) {
                setAdminPwError('New password must be at least 8 characters long.');
                return;
              }
              if (newPassword === currentPassword) {
                setAdminPwError('New password must be different from your current password.');
                return;
              }
              if (newPassword !== confirmPassword) {
                setAdminPwError('New password and confirm password do not match.');
                return;
              }

              setAdminPwSaving(true);
              try {
                const res = await fetch(`${BACKEND_URL}/api/admin/change-password`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                  },
                  body: JSON.stringify({
                    email: session.email,
                    current_password: currentPassword,
                    new_password: newPassword,
                    confirm_password: confirmPassword,
                  }),
                });
                const data = await res.json();
                if (!res.ok) {
                  throw new Error(data.error || 'Could not update password.');
                }

                setAdminPwForm({
                  currentPassword: '',
                  newPassword: '',
                  confirmPassword: '',
                });
                setModalContent({
                  title: 'Password changed',
                  text: 'Your administrator password has been updated in the MySQL database. Use your new password next time you sign in to /console.',
                });
                setShowSavedModal(true);
              } catch (err) {
                setAdminPwError(
                  err instanceof Error && err.message !== 'Failed to fetch'
                    ? err.message
                    : 'Unable to reach backend server on http://localhost:5000. Start it with "npm start" inside backend/.'
                );
              } finally {
                setAdminPwSaving(false);
              }
            };

            return (
              <div className="cms-stack">
                <form
                  className="cms-panel"
                  onSubmit={handleAdminChangePassword}
                >
                  <div className="cms-panel__head">
                    <h2>Change Administrator Password</h2>
                    <p>
                      Updates the <code>bcrypt</code>-hashed password for{' '}
                      <strong>{session.email}</strong> directly in MySQL (
                      <code>journalpublication.users</code>).
                    </p>
                  </div>

                  {adminPwError && (
                    <p className="cms-inline-error" role="alert">
                      {adminPwError}
                    </p>
                  )}

                  <div className="cms-form-grid" style={{ gridTemplateColumns: '1fr' }}>
                    <div className="form-field">
                      <span>Current Password *</span>
                      <div className="cms-password-wrap">
                        <input
                          type={showAdminPw ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          placeholder="Enter your current password"
                          value={adminPwForm.currentPassword}
                          onChange={(e) =>
                            setAdminPwForm((prev) => ({
                              ...prev,
                              currentPassword: e.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="cms-password-toggle"
                          aria-label={showAdminPw ? 'Hide passwords' : 'Show passwords'}
                          onClick={() => setShowAdminPw((prev) => !prev)}
                        >
                          {showAdminPw ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <label className="form-field">
                      <span>New Password *</span>
                      <input
                        type={showAdminPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder="Minimum 8 characters"
                        value={adminPwForm.newPassword}
                        onChange={(e) =>
                          setAdminPwForm((prev) => ({
                            ...prev,
                            newPassword: e.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="form-field">
                      <span>Confirm New Password *</span>
                      <input
                        type={showAdminPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        placeholder="Re-enter your new password"
                        value={adminPwForm.confirmPassword}
                        onChange={(e) =>
                          setAdminPwForm((prev) => ({
                            ...prev,
                            confirmPassword: e.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>

                  <div className="form-actions" style={{ marginTop: 22 }}>
                    <button
                      type="submit"
                      className="btn btn--gold"
                      disabled={adminPwSaving}
                    >
                      <Lock size={15} />
                      {adminPwSaving ? 'Updating Password…' : 'Update Password'}
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}
            </div>
          )}

          {viewMode !== 'editor' && (
            <section className="cms-preview-pane" aria-label="Live website editor preview">
              <div className="cms-preview-toolbar">
                <div className="cms-preview-pages">
                  {PREVIEW_PAGES.map((page) => (
                    <button
                      key={page.route}
                      type="button"
                      className={`cms-preview-page-btn ${
                        previewRoute === page.route ? 'is-active' : ''
                      }`}
                      onClick={() => setPreviewRoute(page.route)}
                    >
                      {page.label}
                    </button>
                  ))}
                </div>

                <div className="cms-preview-controls">
                  <button
                    type="button"
                    className={`cms-direct-edit-btn ${directEdit ? 'is-active' : ''}`}
                    onClick={() => setDirectEdit((prev) => !prev)}
                    title="Click sections or edit headlines directly on the live website"
                  >
                    <MousePointerClick size={14} />
                    <span>{directEdit ? 'Direct Edit: ON' : 'Direct Edit: OFF'}</span>
                  </button>
                  <button
                    type="button"
                    className={`cms-device-btn ${deviceMode === 'desktop' ? 'is-active' : ''}`}
                    aria-label="Desktop preview"
                    onClick={() => setDeviceMode('desktop')}
                  >
                    <Monitor size={15} />
                  </button>
                  <button
                    type="button"
                    className={`cms-device-btn ${deviceMode === 'mobile' ? 'is-active' : ''}`}
                    aria-label="Mobile preview"
                    onClick={() => setDeviceMode('mobile')}
                  >
                    <Smartphone size={15} />
                  </button>
                </div>
              </div>

              <div className="cms-preview-stage">
                <div
                  className={`cms-preview-frame-wrap ${
                    deviceMode === 'mobile' ? 'is-mobile' : ''
                  }`}
                >
                  <iframe
                    ref={iframeRef}
                    src={previewRoute}
                    title="Live website preview"
                    className="cms-preview-iframe"
                    onLoad={() => pushToPreview()}
                  />
                </div>
              </div>
              {directEdit && (
                <p className="cms-preview-hint">
                  Tip: Click any highlighted section in the live website to open its
                  editor, or click headlines directly to type changes inline. Hit{' '}
                  <strong>Save Changes</strong> to publish.
                </p>
              )}
            </section>
          )}
        </div>
      </div>

      {showSavedModal && (
        <div
          className="cms-modal-backdrop"
          role="presentation"
          onClick={() => setShowSavedModal(false)}
        >
          <div
            className="cms-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cms-saved-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cms-modal__icon" aria-hidden="true">
              <CheckCircle2 size={34} strokeWidth={2.2} />
            </div>
            <h2 id="cms-saved-modal-title" className="cms-modal__title">
              {modalContent.title}
            </h2>
            <p className="cms-modal__text">
              {modalContent.text}
            </p>
            <button
              type="button"
              className="btn btn--gold cms-modal__btn"
              onClick={() => setShowSavedModal(false)}
              autoFocus
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
