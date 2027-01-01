'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

// ---------------------------------------------------------------------------
// Single Source-of-Truth Publication Template (Cover Page + Journal Article)
// Update styling, branding, labels, or layout here to change both outputs.
// ---------------------------------------------------------------------------
const TEMPLATE_CONFIG = {
  journalName: 'The Campus Scholar',
  institutionName: 'Madras Christian College (Autonomous), Tambaram',
  tagline: 'Multidisciplinary Student Research Journal',
  logoPath: path.join(__dirname, 'public', 'assets', 'college-logo.png'),
  logoPublicUrl: '/assets/college-logo.png',
  colors: {
    navyHex: '#0B2545',
    blueHex: '#1F5F99',
    goldHex: '#E0A526',
    creamHex: '#F8F7F3',
    borderHex: '#E5E1D8',
    textHex: '#222222',
    mutedHex: '#525B66',
    navyRgb: rgb(11 / 255, 37 / 255, 69 / 255),
    blueRgb: rgb(31 / 255, 95 / 255, 153 / 255),
    goldRgb: rgb(224 / 255, 165 / 255, 38 / 255),
    creamRgb: rgb(248 / 255, 247 / 255, 243 / 255),
    borderRgb: rgb(229 / 255, 225 / 255, 216 / 255),
    textRgb: rgb(34 / 255, 34 / 255, 34 / 255),
    mutedRgb: rgb(82 / 255, 91 / 255, 102 / 255),
    whiteRgb: rgb(1, 1, 1),
  },
};

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeProseText(raw) {
  return String(raw == null ? '' : raw)
    .replace(/\r\n?/g, '\n')
    .replace(/\u00AD\n?/g, '')
    // Join hyphenated line wraps from PDF copy-paste (e.g. "fun-\ndamental" -> "fundamental")
    .replace(/([A-Za-z])-\s*\n\s*([a-z])/g, '$1$2')
    // Join single line breaks inside paragraphs while preserving intentional blank-line paragraphs
    .replace(/([^\n])\n([^\n])/g, '$1 $2')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function toWinAnsiSafe(input) {
  return normalizeProseText(input)
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u00B7]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\u00A9/g, '(c)')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '')
    .trim();
}

function formatPubDate(dateVal, includeTime) {
  if (!dateVal) return '—';
  const dt = new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return '—';
  return includeTime
    ? dt.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : dt.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
}

function wrapPdfLines(text, font, fontSize, maxWidth, maxLines) {
  const safe = toWinAnsiSafe(text);
  if (!safe) return [];
  const words = safe.split(' ');
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (maxLines && lines.length >= maxLines) {
          lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:\s]+$/, '')}...`;
          return lines;
        }
        current = word;
      } else {
        // Single long token fallback
        let chunk = word;
        while (chunk.length > 3 && font.widthOfTextAtSize(`${chunk}...`, fontSize) > maxWidth) {
          chunk = chunk.slice(0, -1);
        }
        lines.push(chunk.length < word.length ? `${chunk}...` : chunk);
        if (maxLines && lines.length >= maxLines) return lines;
        current = '';
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function splitKeywords(raw) {
  return String(raw || '')
    .split(/[,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

/**
 * Prepends an auto-generated cover page using TEMPLATE_CONFIG onto the
 * approved PDF bytes WITHOUT converting or altering the paper body pages.
 */
async function buildPublishedPdfWithCover(paper, approvedPdfBytes) {
  const { colors } = TEMPLATE_CONFIG;
  const approvedDoc = await PDFDocument.load(approvedPdfBytes, {
    ignoreEncryption: true,
  });

  const outDoc = await PDFDocument.create();
  const coverPage = outDoc.addPage([595.28, 841.89]); // A4 portrait
  const pageWidth = coverPage.getWidth();
  const pageHeight = coverPage.getHeight();
  const marginX = 52;
  const contentWidth = pageWidth - marginX * 2;

  const serifBold = await outDoc.embedFont(StandardFonts.TimesRomanBold);
  const sansRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const sansBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

  // Header band
  const headerHeight = 114;
  coverPage.drawRectangle({
    x: 0,
    y: pageHeight - headerHeight,
    width: pageWidth,
    height: headerHeight,
    color: colors.navyRgb,
  });
  coverPage.drawRectangle({
    x: 0,
    y: pageHeight - headerHeight - 4,
    width: pageWidth,
    height: 4,
    color: colors.goldRgb,
  });

  let textStartX = marginX;
  try {
    const logoBytes = await fsp.readFile(TEMPLATE_CONFIG.logoPath);
    const logoImage = await outDoc.embedPng(logoBytes);
    const logoSize = 62;
    coverPage.drawImage(logoImage, {
      x: marginX,
      y: pageHeight - headerHeight + (headerHeight - logoSize) / 2,
      width: logoSize,
      height: logoSize,
    });
    textStartX = marginX + logoSize + 18;
  } catch {
    // Fallback gracefully if logo is unavailable
  }

  coverPage.drawText(toWinAnsiSafe(TEMPLATE_CONFIG.journalName), {
    x: textStartX,
    y: pageHeight - 54,
    size: 22,
    font: serifBold,
    color: colors.whiteRgb,
  });
  coverPage.drawText(toWinAnsiSafe(TEMPLATE_CONFIG.institutionName), {
    x: textStartX,
    y: pageHeight - 74,
    size: 10.5,
    font: sansBold,
    color: colors.goldRgb,
  });
  coverPage.drawText(toWinAnsiSafe(TEMPLATE_CONFIG.tagline), {
    x: textStartX,
    y: pageHeight - 91,
    size: 9.5,
    font: sansRegular,
    color: rgb(216 / 255, 226 / 255, 238 / 255),
  });

  let cursorY = pageHeight - headerHeight - 36;

  // Subject & Published Date strip
  const metaPills = [];
  if (paper.subject_area) metaPills.push(paper.subject_area);
  const pubDateOnly = formatPubDate(paper.published_at || new Date(), false);
  metaPills.push(`Published: ${pubDateOnly}`);

  const metaStripText = toWinAnsiSafe(metaPills.join('   |   '));
  coverPage.drawText(metaStripText.toUpperCase(), {
    x: marginX,
    y: cursorY,
    size: 8.8,
    font: sansBold,
    color: colors.blueRgb,
  });
  cursorY -= 26;

  // Title
  const titleLines = wrapPdfLines(paper.title || 'Untitled Research Article', serifBold, 21, contentWidth, 5);
  titleLines.forEach((line) => {
    coverPage.drawText(line, {
      x: marginX,
      y: cursorY,
      size: 21,
      font: serifBold,
      color: colors.navyRgb,
    });
    cursorY -= 27;
  });

  cursorY -= 6;
  coverPage.drawRectangle({
    x: marginX,
    y: cursorY,
    width: 68,
    height: 3,
    color: colors.goldRgb,
  });
  cursorY -= 24;

  // Authors, Department & Affiliations
  const authorsText = paper.published_authors || paper.author_name || 'Student Author';
  const authorLines = wrapPdfLines(authorsText, sansBold, 12, contentWidth, 3);
  authorLines.forEach((line) => {
    coverPage.drawText(line, {
      x: marginX,
      y: cursorY,
      size: 12,
      font: sansBold,
      color: colors.navyRgb,
    });
    cursorY -= 17;
  });

  const deptLine = [paper.published_department, paper.published_affiliations]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' · ');
  if (deptLine) {
    const wrappedDept = wrapPdfLines(deptLine, sansRegular, 10.2, contentWidth, 3);
    wrappedDept.forEach((line) => {
      coverPage.drawText(line, {
        x: marginX,
        y: cursorY,
        size: 10.2,
        font: sansRegular,
        color: colors.mutedRgb,
      });
      cursorY -= 15;
    });
  }

  cursorY -= 16;

  // Abstract Panel
  const abstractFontSize = 10;
  const abstractLineHeight = 14.5;
  const maxAbstractY = 175;
  const availableAbstractHeight = Math.max(90, cursorY - maxAbstractY - 54);
  const maxAbstractLines = Math.max(5, Math.floor(availableAbstractHeight / abstractLineHeight));
  const abstractLines = wrapPdfLines(
    paper.abstract || 'No abstract provided.',
    sansRegular,
    abstractFontSize,
    contentWidth - 32,
    maxAbstractLines
  );

  const boxHeight = Math.max(70, 36 + abstractLines.length * abstractLineHeight);
  const boxBottomY = cursorY - boxHeight;

  coverPage.drawRectangle({
    x: marginX,
    y: boxBottomY,
    width: contentWidth,
    height: boxHeight,
    color: colors.creamRgb,
    borderColor: colors.borderRgb,
    borderWidth: 1,
  });
  coverPage.drawRectangle({
    x: marginX,
    y: boxBottomY,
    width: 4,
    height: boxHeight,
    color: colors.navyRgb,
  });

  coverPage.drawText('ABSTRACT', {
    x: marginX + 16,
    y: cursorY - 20,
    size: 8.8,
    font: sansBold,
    color: colors.navyRgb,
  });

  let absY = cursorY - 37;
  abstractLines.forEach((line) => {
    coverPage.drawText(line, {
      x: marginX + 16,
      y: absY,
      size: abstractFontSize,
      font: sansRegular,
      color: colors.textRgb,
    });
    absY -= abstractLineHeight;
  });

  cursorY = boxBottomY - 22;

  // Keywords
  const kwText = paper.keywords ? `Keywords: ${paper.keywords}` : '';
  if (kwText && cursorY > 125) {
    const kwLines = wrapPdfLines(kwText, sansRegular, 9.6, contentWidth, 3);
    kwLines.forEach((line, idx) => {
      coverPage.drawText(line, {
        x: marginX,
        y: cursorY,
        size: 9.6,
        font: idx === 0 ? sansBold : sansRegular,
        color: colors.blueRgb,
      });
      cursorY -= 14;
    });
  }

  // Footer details (DOI, Copyright, Published Stamp)
  const footerLineY = 92;
  coverPage.drawRectangle({
    x: marginX,
    y: footerLineY,
    width: contentWidth,
    height: 1,
    color: colors.borderRgb,
  });

  let footY = footerLineY - 18;
  const doiCopyrightParts = [];
  if (paper.published_doi) doiCopyrightParts.push(`DOI: ${paper.published_doi}`);
  if (paper.published_copyright) doiCopyrightParts.push(paper.published_copyright);
  if (doiCopyrightParts.length > 0) {
    const footLines = wrapPdfLines(doiCopyrightParts.join('   |   '), sansRegular, 8.8, contentWidth, 2);
    footLines.forEach((line) => {
      coverPage.drawText(line, {
        x: marginX,
        y: footY,
        size: 8.8,
        font: sansRegular,
        color: colors.mutedRgb,
      });
      footY -= 13;
    });
  }

  const versionNote = `Approved Version v${paper.published_version || paper.approved_version || paper.current_version || 1}   |   ${TEMPLATE_CONFIG.journalName} (${TEMPLATE_CONFIG.institutionName})`;
  coverPage.drawText(toWinAnsiSafe(versionNote), {
    x: marginX,
    y: Math.max(36, footY),
    size: 8.3,
    font: sansRegular,
    color: colors.mutedRgb,
  });

  // Append original approved PDF pages completely unaltered
  const bodyIndices = approvedDoc.getPageIndices();
  const copiedPages = await outDoc.copyPages(approvedDoc, bodyIndices);
  copiedPages.forEach((pg) => outDoc.addPage(pg));

  const bytes = await outDoc.save();
  return Buffer.from(bytes);
}

function getBackLinkForRole(role, frontendUrl) {
  const publicHome = String(frontendUrl || 'http://localhost:3000').replace(/\/+$/, '');
  if (!role) return { href: `${publicHome}/papers`, label: 'All Published Papers' };
  if (role === 'reviewer') return { href: '/reviewer-dashboard', label: 'Back to Reviewer Dashboard' };
  if (role === 'managing_editor' || role === 'associate_editor' || role === 'editor' || role === 'admin') {
    return { href: '/editor-dashboard', label: 'Back to Editorial Dashboard' };
  }
  return { href: '/my-papers', label: 'Back to My Papers' };
}

/**
 * Renders the Published Paper HTML page from the same shared template.
 */
function renderPublishedArticleHtml(paper, currentUser, frontendUrl) {
  const safeId = encodeURIComponent(String(paper.paper_id));
  const role = currentUser && currentUser.role;
  const isEditorViewer =
    role === 'managing_editor' || role === 'associate_editor' || role === 'editor' || role === 'admin';
  const backLink = getBackLinkForRole(role, frontendUrl);
  const authors = paper.published_authors || paper.author_name || 'Student Author';
  const department = paper.published_department || paper.author_department || '';
  const affiliations = paper.published_affiliations || paper.author_institution || '';
  const keywords = splitKeywords(paper.keywords);
  const publishedDate = formatPubDate(paper.published_at, false);
  const approvedAt = formatPubDate(paper.approved_at, true);
  const publishedAtTime = formatPubDate(paper.published_at, true);
  const approvedVersion = paper.published_version || paper.approved_version || paper.current_version || 1;

  const optionalBadges = [];
  if (paper.published_doi) optionalBadges.push(`<span class="pub-meta-pill">DOI: ${escapeHtml(paper.published_doi)}</span>`);

  const kwHtml = keywords
    .map((kw) => `<span class="pub-kw-chip">${escapeHtml(kw)}</span>`)
    .join('');

  const abstractParagraphs = normalizeProseText(paper.abstract || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const abstractHtml =
    abstractParagraphs.length > 0
      ? abstractParagraphs.map((p) => `<p class="pub-abstract-text">${escapeHtml(p)}</p>`).join('')
      : '<p class="pub-abstract-text">—</p>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(paper.title)} — ${escapeHtml(TEMPLATE_CONFIG.journalName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link
    href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700&display=swap"
    rel="stylesheet"
  />
  <link rel="stylesheet" href="/css/styles.css" />
  <link rel="stylesheet" href="/css/dashboard-theme.css" />
</head>
<body class="pub-article-body">
  <header class="site-header">
    <div class="container header__inner">
      <a href="${escapeHtml(backLink.href)}" class="brand">
        <span class="logo-frame">
          <img src="${escapeHtml(TEMPLATE_CONFIG.logoPublicUrl)}" alt="Madras Christian College crest logo" width="54" height="54" />
        </span>
        <span class="brand__text">
          <span class="brand__title">${escapeHtml(TEMPLATE_CONFIG.journalName)}</span>
          <span class="brand__sub">${escapeHtml(TEMPLATE_CONFIG.institutionName)}</span>
        </span>
      </a>
      <div class="header__auth">
        <span class="pub-demo-tag">Open Access Journal</span>
        <a href="${escapeHtml(backLink.href)}" class="btn btn--outline-white btn--sm">${escapeHtml(backLink.label)}</a>
      </div>
    </div>
  </header>

  <main class="pub-article-main">
    <div class="pub-article-container">
      <article class="pub-article-card">
        <div class="pub-article-card__top">
          <div class="pub-article-card__pills">
            <span class="status-badge status-badge--published">Published</span>
            ${paper.subject_area ? `<span class="pub-meta-pill">${escapeHtml(paper.subject_area)}</span>` : ''}
            <span class="pub-meta-pill">Version ${escapeHtml(String(approvedVersion))}</span>
            ${optionalBadges.join('')}
          </div>
          <span class="pub-article-date">Published ${escapeHtml(publishedDate)}</span>
        </div>

        <h1 class="pub-article-title">${escapeHtml(paper.title)}</h1>

        <div class="pub-article-byline">
          <div class="pub-article-authors">${escapeHtml(authors)}</div>
          ${(department || affiliations) ? `
            <div class="pub-article-affil">
              ${escapeHtml([department, affiliations].filter(Boolean).join(' · '))}
            </div>
          ` : ''}
        </div>

        <div class="pub-article-actions">
          <a href="/papers/${safeId}/published-pdf" class="btn btn--gold">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            <span>Download PDF</span>
          </a>
          <a href="/papers/${safeId}/published-pdf?view=1" target="_blank" rel="noopener noreferrer" class="btn btn--outline-navy">
            View Full PDF
          </a>
        </div>

        <section class="pub-abstract-box" aria-labelledby="pub-abstract-heading">
          <h2 id="pub-abstract-heading" class="pub-section-label">Abstract</h2>
          ${abstractHtml}
        </section>

        ${keywords.length > 0 ? `
          <section class="pub-keywords-section" aria-label="Keywords">
            <span class="pub-section-label">Keywords</span>
            <div class="pub-kw-list">${kwHtml}</div>
          </section>
        ` : ''}

        <section class="pub-audit-grid" aria-label="Article details">
          <div class="pub-audit-item">
            <span class="pub-audit-label">Journal</span>
            <span class="pub-audit-val">${escapeHtml(TEMPLATE_CONFIG.journalName)}</span>
            <span class="pub-audit-sub">${escapeHtml(TEMPLATE_CONFIG.institutionName)}</span>
          </div>
          <div class="pub-audit-item">
            <span class="pub-audit-label">Published Date</span>
            <span class="pub-audit-val">${escapeHtml(publishedDate)}</span>
            <span class="pub-audit-sub">Version ${escapeHtml(String(approvedVersion))}</span>
          </div>
          ${isEditorViewer ? `
            <div class="pub-audit-item">
              <span class="pub-audit-label">Editorial Audit</span>
              <span class="pub-audit-val">Approved by ${escapeHtml(paper.approved_by_name || 'Reviewer')}</span>
              <span class="pub-audit-sub">${escapeHtml(approvedAt)} · Published by ${escapeHtml(paper.published_by_name || 'Managing Editor')} (${escapeHtml(publishedAtTime)})</span>
            </div>
          ` : ''}
          ${paper.published_copyright ? `
            <div class="pub-audit-item">
              <span class="pub-audit-label">Copyright</span>
              <span class="pub-audit-val">${escapeHtml(paper.published_copyright)}</span>
            </div>
          ` : ''}
        </section>
      </article>
    </div>
  </main>
</body>
</html>`;
}

module.exports = {
  TEMPLATE_CONFIG,
  buildPublishedPdfWithCover,
  renderPublishedArticleHtml,
  escapeHtml,
};
