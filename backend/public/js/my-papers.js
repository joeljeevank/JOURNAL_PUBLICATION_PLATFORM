/* My Papers (Author Dashboard) — Modern Scholarly Journal Cards, Summary KPIs, Status Tracker, PDF.js Highlights & Revision Workflow */
(function () {
  'use strict';

  var STATUS_LABELS = {
    submitted: 'Submitted',
    under_review: 'Under Review',
    revision_required: 'Revision Required',
    ready_to_publish: 'Ready to Publish',
    accepted: 'Accepted',
    rejected: 'Rejected',
    published: 'Published',
  };

  var COMMENT_STATUS_LABELS = {
    open: 'Open',
    addressed: 'Addressed',
    resolved: 'Resolved',
  };

  var FILTER_LABELS = {
    all: 'All Papers',
    under_review: 'Under Review',
    action_needed: 'Action Needed',
    accepted_published: 'Accepted / Published',
  };

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    var date = new Date(dateStr);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function formatDateTime(d) {
    if (!d) return '';
    var dt = new Date(d);
    if (isNaN(dt.getTime())) return '';
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function makeIconSvg(kind, size) {
    var s = String(size || 15);
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', s);
    svg.setAttribute('height', s);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (kind === 'eye') {
      svg.innerHTML = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
    } else if (kind === 'download') {
      svg.innerHTML = '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>';
    } else if (kind === 'comment') {
      svg.innerHTML = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>';
    } else if (kind === 'calendar') {
      svg.innerHTML = '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>';
    } else if (kind === 'book') {
      svg.innerHTML = '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>';
    }
    return svg;
  }

  function showError(msg) {
    var el = document.getElementById('papers-error');
    if (!el) return;
    var textEl = el.querySelector('.alert__text');
    if (textEl) textEl.textContent = msg;
    el.hidden = false;
  }

  function showSuccessBanner(msg) {
    var banner = document.getElementById('papers-success');
    var txt = document.getElementById('papers-success-text');
    if (!banner || !txt) return;
    txt.textContent = msg;
    banner.hidden = false;
    window.setTimeout(function () { banner.hidden = true; }, 5000);
  }

  // Lazy-loaded PDF.js runtime (local vendor copy)
  var pdfjsLibPromise = null;
  function loadPdfJs() {
    if (!pdfjsLibPromise) {
      pdfjsLibPromise = import('/vendor/pdfjs/pdf.min.mjs').then(function (lib) {
        lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
        return lib;
      });
    }
    return pdfjsLibPromise;
  }

  var allPapers = [];
  var activeFilter = 'all';

  var mpState = {
    paper: null,
    activeVersion: 1,
    versions: [],
    doc: null,
    lib: null,
    totalPages: 0,
    currentPage: 1,
    scale: 1,
    fitMode: true,
    renderToken: 0,
    pageElements: [],
    pageHighlightLayers: [],
    basePageWidths: [],
    comments: [],
    selectedCommentId: null,
    scrollRaf: null,
    suppressScrollSpyUntil: 0,
  };

  function getViewerEls() {
    return {
      scroll: document.getElementById('mp-pdfjs-scroll'),
      pages: document.getElementById('mp-pdfjs-pages'),
      status: document.getElementById('mp-pdfjs-status'),
      prev: document.getElementById('mp-pdfjs-prev'),
      next: document.getElementById('mp-pdfjs-next'),
      pageInput: document.getElementById('mp-pdfjs-page-input'),
      pageTotal: document.getElementById('mp-pdfjs-page-total'),
      zoomOut: document.getElementById('mp-pdfjs-zoom-out'),
      zoomIn: document.getElementById('mp-pdfjs-zoom-in'),
      zoomLabel: document.getElementById('mp-pdfjs-zoom-label'),
      fitWidth: document.getElementById('mp-pdfjs-fit-width'),
      list: document.getElementById('mp-comments-list'),
      checklist: document.getElementById('mp-checklist-bar'),
      versionSelect: document.getElementById('mp-version-select'),
    };
  }

  // -------------------------------------------------------------------------
  // Status Tracker (strictly reflects real DB papers.current_status ENUM)
  // -------------------------------------------------------------------------
  function buildStatusTracker(rawStatus) {
    var status = STATUS_LABELS[rawStatus] ? rawStatus : 'submitted';
    var tracker = document.createElement('div');
    tracker.className = 'sj-tracker';
    tracker.setAttribute('aria-label', 'Manuscript status: ' + STATUS_LABELS[status]);

    var steps;
    if (status === 'rejected') {
      steps = [
        { key: 'submitted', label: 'Submitted', state: 'done' },
        { key: 'under_review', label: 'Under Review', state: 'done' },
        { key: 'rejected', label: 'Rejected', state: 'rejected' },
      ];
    } else if (status === 'revision_required') {
      steps = [
        { key: 'submitted', label: 'Submitted', state: 'done' },
        { key: 'under_review', label: 'Under Review', state: 'done' },
        { key: 'revision_required', label: 'Revision', state: 'current' },
        { key: 'accepted', label: 'Accepted', state: 'pending' },
        { key: 'published', label: 'Published', state: 'pending' },
      ];
    } else if (status === 'ready_to_publish') {
      steps = [
        { key: 'submitted', label: 'Submitted', state: 'done' },
        { key: 'under_review', label: 'Under Review', state: 'done' },
        { key: 'ready_to_publish', label: 'Ready to Publish', state: 'current' },
        { key: 'published', label: 'Published', state: 'pending' },
      ];
    } else {
      var order = ['submitted', 'under_review', 'accepted', 'published'];
      var labels = ['Submitted', 'Under Review', 'Accepted', 'Published'];
      var activeIdx = order.indexOf(status);
      steps = order.map(function (k, idx) {
        return {
          key: k,
          label: labels[idx],
          state: idx < activeIdx ? 'done' : idx === activeIdx ? 'current' : 'pending',
        };
      });
    }

    steps.forEach(function (step, idx) {
      var el = document.createElement('div');
      el.className = 'sj-step';
      el.style.setProperty('--step-idx', String(idx));
      if (step.state === 'done') el.classList.add('is-done');
      else if (step.state === 'current') el.classList.add('is-current');
      else if (step.state === 'rejected') el.classList.add('is-rejected');

      var dot = document.createElement('span');
      dot.className = 'sj-step__dot';
      dot.setAttribute('aria-hidden', 'true');
      if (step.state === 'done') {
        var tickSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        tickSvg.setAttribute('class', 'sj-step__tick');
        tickSvg.setAttribute('viewBox', '0 0 24 24');
        tickSvg.setAttribute('fill', 'none');
        tickSvg.setAttribute('stroke', 'currentColor');
        tickSvg.setAttribute('stroke-width', '3.2');
        tickSvg.setAttribute('stroke-linecap', 'round');
        tickSvg.setAttribute('stroke-linejoin', 'round');
        var tickPath = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        tickPath.setAttribute('pathLength', '100');
        tickPath.setAttribute('points', '5 12.5 10 17.5 19 7');
        tickSvg.appendChild(tickPath);
        dot.appendChild(tickSvg);
      } else if (step.state === 'rejected') {
        var xSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        xSvg.setAttribute('class', 'sj-step__cross');
        xSvg.setAttribute('viewBox', '0 0 24 24');
        xSvg.setAttribute('fill', 'none');
        xSvg.setAttribute('stroke', 'currentColor');
        xSvg.setAttribute('stroke-width', '3');
        xSvg.setAttribute('stroke-linecap', 'round');
        var l1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l1.setAttribute('pathLength', '100');
        l1.setAttribute('x1', '7');
        l1.setAttribute('y1', '7');
        l1.setAttribute('x2', '17');
        l1.setAttribute('y2', '17');
        var l2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        l2.setAttribute('pathLength', '100');
        l2.setAttribute('x1', '17');
        l2.setAttribute('y1', '7');
        l2.setAttribute('x2', '7');
        l2.setAttribute('y2', '17');
        xSvg.appendChild(l1);
        xSvg.appendChild(l2);
        dot.appendChild(xSvg);
      } else {
        dot.textContent = String(idx + 1);
      }

      var lbl = document.createElement('span');
      lbl.className = 'sj-step__label';
      lbl.textContent = step.label;

      el.appendChild(dot);
      el.appendChild(lbl);
      tracker.appendChild(el);
    });

    return tracker;
  }

  function paperNeedsAction(p) {
    return p.current_status === 'revision_required' || (Number(p.open_comment_count) || 0) > 0;
  }

  function getNextActionInfo(p) {
    var openCnt = Number(p.open_comment_count) || 0;
    var totalCnt = Number(p.comment_count) || 0;
    if (p.current_status === 'ready_to_publish') {
      return {
        hint: 'Peer review approved. Pending final publication by the Managing Editor.',
        label: 'View Manuscript',
        btnClass: 'btn btn--outline-blue btn--xs',
      };
    }
    if (p.current_status === 'published') {
      return {
        hint: 'Your manuscript has been published.',
        label: 'View Article',
        btnClass: 'btn btn--gold btn--xs',
      };
    }
    if (openCnt > 0) {
      return {
        hint: openCnt === 1 ? '1 open review comment awaiting your response.' : openCnt + ' open review comments awaiting your response.',
        label: 'Respond & Revise',
        btnClass: 'btn btn--gold btn--xs',
      };
    }
    if (p.current_status === 'revision_required') {
      return {
        hint: 'Revisions requested. Upload an updated PDF version.',
        label: 'Upload Revision',
        btnClass: 'btn btn--gold btn--xs',
      };
    }
    if (totalCnt > 0) {
      return {
        hint: 'All comments answered. Review feedback and versions.',
        label: 'View Feedback',
        btnClass: 'btn btn--blue btn--xs',
      };
    }
    if (p.current_status === 'published') {
      return {
        hint: 'Your manuscript has been published.',
        label: 'View Manuscript',
        btnClass: 'btn btn--outline-blue btn--xs',
      };
    }
    if (p.current_status === 'accepted') {
      return {
        hint: 'Accepted for publication. Awaiting final release.',
        label: 'View Manuscript',
        btnClass: 'btn btn--outline-blue btn--xs',
      };
    }
    if (p.current_status === 'under_review') {
      return {
        hint: 'Currently with peer reviewers. Check back for feedback.',
        label: 'View Manuscript',
        btnClass: 'btn btn--outline-blue btn--xs',
      };
    }
    return {
      hint: 'Received by the editorial office. Awaiting reviewer assignment.',
      label: 'View Submission',
      btnClass: 'btn btn--outline-blue btn--xs',
    };
  }

  // -------------------------------------------------------------------------
  // Summary KPI Cards & Filtering (real DB counts)
  // -------------------------------------------------------------------------
  function updateSummaryCards(papers) {
    var total = papers.length;
    var review = papers.filter(function (p) { return p.current_status === 'under_review'; }).length;
    var action = papers.filter(paperNeedsAction).length;
    var done = papers.filter(function (p) {
      return (
        p.current_status === 'ready_to_publish' ||
        p.current_status === 'accepted' ||
        p.current_status === 'published'
      );
    }).length;

    var elTotal = document.getElementById('stat-total');
    var elReview = document.getElementById('stat-review');
    var elAction = document.getElementById('stat-action');
    var elDone = document.getElementById('stat-done');
    if (elTotal) elTotal.textContent = String(total);
    if (elReview) elReview.textContent = String(review);
    if (elAction) elAction.textContent = String(action);
    if (elDone) elDone.textContent = String(done);
  }

  function applyFilter(filterKey) {
    activeFilter = FILTER_LABELS[filterKey] ? filterKey : 'all';
    document.querySelectorAll('[data-stat-filter]').forEach(function (btn) {
      var isActive = btn.getAttribute('data-stat-filter') === activeFilter;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
    renderPaperCards();
  }

  function getFilteredPapers() {
    if (activeFilter === 'under_review') {
      return allPapers.filter(function (p) { return p.current_status === 'under_review'; });
    }
    if (activeFilter === 'action_needed') {
      return allPapers.filter(paperNeedsAction);
    }
    if (activeFilter === 'accepted_published') {
      return allPapers.filter(function (p) {
        return (
          p.current_status === 'ready_to_publish' ||
          p.current_status === 'accepted' ||
          p.current_status === 'published'
        );
      });
    }
    return allPapers.slice();
  }

  function renderPaperCards() {
    var loadingEl = document.getElementById('papers-loading');
    var emptyEl = document.getElementById('papers-empty');
    var filteredEmptyEl = document.getElementById('papers-filtered-empty');
    var grid = document.getElementById('papers-cards-grid');
    var filterBar = document.getElementById('papers-filter-bar');
    var filterLabel = document.getElementById('papers-filter-label');
    var countEl = document.getElementById('papers-count');

    if (loadingEl) loadingEl.hidden = true;
    updateSummaryCards(allPapers);

    if (allPapers.length === 0) {
      if (grid) grid.hidden = true;
      if (filterBar) filterBar.hidden = true;
      if (filteredEmptyEl) filteredEmptyEl.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    var filtered = getFilteredPapers();

    if (filterBar) {
      filterBar.hidden = activeFilter === 'all';
      if (filterLabel) filterLabel.textContent = FILTER_LABELS[activeFilter] || 'All Papers';
      if (countEl) countEl.textContent = String(filtered.length);
    }

    if (filtered.length === 0) {
      if (grid) grid.hidden = true;
      if (filteredEmptyEl) filteredEmptyEl.hidden = false;
      return;
    }

    if (filteredEmptyEl) filteredEmptyEl.hidden = true;
    if (!grid) return;
    grid.hidden = false;
    grid.innerHTML = '';

    filtered.forEach(function (paper, idx) {
      var card = document.createElement('article');
      var needsAct = paperNeedsAction(paper);
      card.className = 'sj-paper-card' + (needsAct ? ' sj-paper-card--attention' : '');
      card.style.animationDelay = Math.min(idx * 45, 220) + 'ms';

      // Head: Title + file + badges
      var head = document.createElement('div');
      head.className = 'sj-paper-card__head';

      var headLeft = document.createElement('div');
      headLeft.style.minWidth = '0';
      var titleH = document.createElement('h2');
      titleH.className = 'sj-paper-card__title';
      var titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'sj-paper-card__title-btn';
      titleBtn.textContent = paper.title || 'Untitled Manuscript';
      titleBtn.addEventListener('click', function () { openAuthorPaperViewer(paper); });
      titleH.appendChild(titleBtn);
      headLeft.appendChild(titleH);

      if (paper.original_filename) {
        var fileMeta = document.createElement('div');
        fileMeta.className = 'sj-paper-card__file';
        fileMeta.textContent = paper.original_filename;
        headLeft.appendChild(fileMeta);
      }

      var badges = document.createElement('div');
      badges.className = 'sj-paper-card__badges';

      var verBadge = document.createElement('span');
      verBadge.className = 'sj-badge sj-badge--version';
      verBadge.textContent = 'v' + String(paper.current_version || 1);
      badges.appendChild(verBadge);

      var statusKey = STATUS_LABELS[paper.current_status] ? paper.current_status : 'submitted';
      var statusBadge = document.createElement('span');
      statusBadge.className = 'sj-badge sj-badge--' + statusKey;
      statusBadge.textContent = STATUS_LABELS[statusKey];
      badges.appendChild(statusBadge);

      head.appendChild(headLeft);
      head.appendChild(badges);
      card.appendChild(head);

      // Accurate Status Tracker
      card.appendChild(buildStatusTracker(statusKey));

      // Metadata strip
      var meta = document.createElement('div');
      meta.className = 'sj-paper-card__meta';

      var subItem = document.createElement('span');
      subItem.className = 'sj-meta-item';
      subItem.appendChild(makeIconSvg('book', 14));
      subItem.appendChild(document.createTextNode(paper.subject_area || 'General'));
      meta.appendChild(subItem);

      var dateItem = document.createElement('span');
      dateItem.className = 'sj-meta-item';
      dateItem.appendChild(makeIconSvg('calendar', 14));
      dateItem.appendChild(document.createTextNode('Submitted ' + formatDate(paper.submitted_at)));
      meta.appendChild(dateItem);

      var cCount = Number(paper.comment_count) || 0;
      var openCount = Number(paper.open_comment_count) || 0;
      var cItem = document.createElement('span');
      cItem.className = 'sj-meta-item';
      cItem.appendChild(makeIconSvg('comment', 14));
      if (openCount > 0) {
        var strongOpen = document.createElement('strong');
        strongOpen.textContent = openCount + ' open';
        cItem.appendChild(strongOpen);
        cItem.appendChild(document.createTextNode(' (' + cCount + ' total)'));
      } else {
        cItem.appendChild(document.createTextNode(cCount === 1 ? '1 comment' : cCount + ' comments'));
      }
      meta.appendChild(cItem);
      card.appendChild(meta);

      // Next Action footer strip
      var foot = document.createElement('div');
      foot.className = 'sj-paper-card__foot';

      var nextInfo = getNextActionInfo(paper);
      var hint = document.createElement('div');
      hint.className = 'sj-next-hint';
      var nextLabel = document.createElement('strong');
      nextLabel.textContent = 'Next step: ';
      hint.appendChild(nextLabel);
      hint.appendChild(document.createTextNode(nextInfo.hint));

      var actions = document.createElement('div');
      actions.className = 'sj-card-actions';
      var safeId = encodeURIComponent(String(paper.paper_id));

      var viewIcon = document.createElement('button');
      viewIcon.type = 'button';
      viewIcon.className = 'btn btn--outline-blue btn--icon';
      viewIcon.title = 'View PDF';
      viewIcon.setAttribute('aria-label', 'View PDF for ' + (paper.title || 'manuscript'));
      viewIcon.appendChild(makeIconSvg('eye'));
      viewIcon.addEventListener('click', function () { openAuthorPaperViewer(paper); });

      var dlIcon = document.createElement('a');
      dlIcon.className = 'btn btn--blue btn--icon';
      dlIcon.href = paper.current_status === 'published'
        ? '/papers/' + safeId + '/published-pdf'
        : '/papers/' + safeId + '/download';
      dlIcon.title = paper.current_status === 'published' ? 'Download Published PDF (with Cover)' : 'Download PDF';
      dlIcon.setAttribute('aria-label', 'Download PDF for ' + (paper.title || 'manuscript'));
      dlIcon.appendChild(makeIconSvg('download'));

      var primaryBtn;
      if (paper.current_status === 'published') {
        primaryBtn = document.createElement('a');
        primaryBtn.className = nextInfo.btnClass;
        primaryBtn.href = '/published/' + safeId;
        primaryBtn.textContent = 'View Article';
      } else {
        primaryBtn = document.createElement('button');
        primaryBtn.type = 'button';
        primaryBtn.className = nextInfo.btnClass;
        primaryBtn.textContent = nextInfo.label;
        primaryBtn.addEventListener('click', function () { openAuthorPaperViewer(paper); });
      }

      actions.appendChild(viewIcon);
      actions.appendChild(dlIcon);
      actions.appendChild(primaryBtn);

      foot.appendChild(hint);
      foot.appendChild(actions);
      card.appendChild(foot);

      grid.appendChild(card);
    });
  }

  // -------------------------------------------------------------------------
  // PDF.js Read-Only Viewer & Version-Scoped Highlights
  // -------------------------------------------------------------------------
  function updateToolbar() {
    var els = getViewerEls();
    if (els.pageInput) els.pageInput.value = String(mpState.currentPage);
    if (els.pageTotal) els.pageTotal.textContent = '/ ' + (mpState.totalPages || '—');
    if (els.prev) els.prev.disabled = mpState.currentPage <= 1;
    if (els.next) els.next.disabled = mpState.currentPage >= mpState.totalPages;
    if (els.zoomLabel) els.zoomLabel.textContent = Math.round(mpState.scale * 100) + '%';
    if (els.fitWidth) els.fitWidth.classList.toggle('is-active', mpState.fitMode);
  }

  function getBlockedOpenCount() {
    var versionOpen = 0;
    mpState.comments.forEach(function (c) {
      if (c.status !== 'resolved' && c.status !== 'addressed') versionOpen += 1;
    });
    var paperOpen = Number(mpState.paper && mpState.paper.open_comment_count) || 0;
    return Math.max(versionOpen, paperOpen);
  }

  function updateChecklistBar() {
    var els = getViewerEls();
    var openCount = 0;
    var addressedCount = 0;
    var resolvedCount = 0;
    mpState.comments.forEach(function (c) {
      if (c.status === 'resolved') resolvedCount += 1;
      else if (c.status === 'addressed') addressedCount += 1;
      else openCount += 1;
    });
    if (els.checklist) {
      els.checklist.textContent =
        openCount + ' Open · ' + addressedCount + ' Addressed · ' + resolvedCount + ' Resolved';
    }

    var reviseBtn = document.getElementById('mp-open-revise-btn');
    var reviseLockNote = document.getElementById('mp-revise-lock-note');
    var blockedOpen = getBlockedOpenCount();
    if (reviseBtn) {
      reviseBtn.disabled = blockedOpen > 0;
      reviseBtn.title = blockedOpen > 0
        ? 'Mark all ' + blockedOpen + ' open comment(s) as Addressed before uploading a revised version'
        : 'Upload revised manuscript PDF';
    }
    if (reviseLockNote) {
      if (blockedOpen > 0) {
        reviseLockNote.textContent =
          'Mark all open comments (' + blockedOpen + ') as Addressed to enable Upload Revised Version.';
        reviseLockNote.hidden = false;
      } else {
        reviseLockNote.hidden = true;
      }
    }
  }

  function destroyAuthorPdf() {
    mpState.renderToken += 1;
    if (mpState.doc) {
      try { mpState.doc.destroy(); } catch (e) {}
    }
    mpState.doc = null;
    mpState.totalPages = 0;
    mpState.currentPage = 1;
    mpState.pageElements = [];
    mpState.pageHighlightLayers = [];
    mpState.basePageWidths = [];
    mpState.comments = [];
    mpState.selectedCommentId = null;
    var els = getViewerEls();
    if (els.pages) els.pages.innerHTML = '';
    if (els.status) {
      els.status.textContent = 'Loading PDF document…';
      els.status.hidden = false;
    }
  }

  function selectAuthorComment(commentId, scrollList) {
    mpState.selectedCommentId = commentId;
    mpState.pageHighlightLayers.forEach(function (layer) {
      if (!layer) return;
      layer.querySelectorAll('.pdf-highlight-rect').forEach(function (box) {
        box.classList.toggle(
          'is-active',
          String(box.getAttribute('data-comment-id')) === String(commentId)
        );
      });
    });
    var listEl = document.getElementById('mp-comments-list');
    if (listEl) {
      var matchCard = null;
      listEl.querySelectorAll('.comment-card').forEach(function (card) {
        var active = String(card.getAttribute('data-comment-id')) === String(commentId);
        card.classList.toggle('is-selected', active);
        if (active) matchCard = card;
      });
      if (matchCard && scrollList) {
        matchCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  function redrawAuthorHighlights() {
    mpState.pageHighlightLayers.forEach(function (layer, idx) {
      if (!layer) return;
      var pageNum = idx + 1;
      layer.innerHTML = '';
      mpState.comments.forEach(function (c) {
        // STRICT: only draw highlights that belong to the version currently being viewed
        if (Number(c.paper_version) !== Number(mpState.activeVersion)) return;
        if (Number(c.page_number) !== pageNum || !Array.isArray(c.highlight_rects) || c.highlight_rects.length === 0) return;
        c.highlight_rects.forEach(function (r) {
          var box = document.createElement('div');
          box.className = 'pdf-highlight-rect';
          if (String(c.comment_id) === String(mpState.selectedCommentId)) {
            box.classList.add('is-active');
          }
          box.setAttribute('data-comment-id', String(c.comment_id));
          box.title = c.comment_text ? c.comment_text.slice(0, 140) : 'View reviewer comment';
          box.style.left = (Number(r.x) * 100) + '%';
          box.style.top = (Number(r.y) * 100) + '%';
          box.style.width = (Number(r.w) * 100) + '%';
          box.style.height = (Number(r.h) * 100) + '%';
          box.addEventListener('click', function (e) {
            e.stopPropagation();
            selectAuthorComment(c.comment_id, true);
          });
          layer.appendChild(box);
        });
      });
    });
  }

  function scrollToAuthorPage(pageNum, flash) {
    var els = getViewerEls();
    var num = Math.max(1, Math.min(mpState.totalPages || 1, Number(pageNum) || 1));
    var card = mpState.pageElements[num - 1];
    if (!card || !els.scroll) return;
    mpState.suppressScrollSpyUntil = Date.now() + 600;
    mpState.currentPage = num;
    updateToolbar();
    els.scroll.scrollTo({ top: Math.max(0, card.offsetTop - 12), behavior: 'smooth' });
    if (flash) {
      card.classList.remove('is-flash');
      void card.offsetWidth;
      card.classList.add('is-flash');
      window.setTimeout(function () { card.classList.remove('is-flash'); }, 1400);
    }
  }

  function jumpToAuthorComment(comment) {
    if (!comment || !comment.page_number) return;
    var els = getViewerEls();
    var pageNum = Number(comment.page_number);
    var card = mpState.pageElements[pageNum - 1];
    if (!card || !els.scroll) return;
    selectAuthorComment(comment.comment_id, false);
    mpState.suppressScrollSpyUntil = Date.now() + 650;
    mpState.currentPage = pageNum;
    updateToolbar();
    if (Array.isArray(comment.highlight_rects) && comment.highlight_rects.length > 0) {
      var r0 = comment.highlight_rects[0];
      var top = card.offsetTop + Number(r0.y) * card.offsetHeight - Math.max(60, els.scroll.clientHeight * 0.25);
      els.scroll.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    } else {
      scrollToAuthorPage(pageNum, true);
    }
  }

  function computeFitWidth(pageWidth) {
    var els = getViewerEls();
    if (!els.scroll || !pageWidth) return 1;
    var avail = Math.max(240, els.scroll.clientWidth - 40);
    return Math.max(0.45, Math.min(3.0, avail / pageWidth));
  }

  function renderAuthorPages(preservePage) {
    var els = getViewerEls();
    if (!mpState.doc || !els.pages || !mpState.lib) return;
    var token = ++mpState.renderToken;
    var scale = mpState.scale;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    els.pages.innerHTML = '';
    mpState.pageElements = [];
    mpState.pageHighlightLayers = [];
    updateToolbar();

    var chain = Promise.resolve();
    for (var p = 1; p <= mpState.totalPages; p += 1) {
      (function (pageNum) {
        chain = chain.then(function () {
          if (token !== mpState.renderToken) return null;
          return mpState.doc.getPage(pageNum).then(function (page) {
            if (token !== mpState.renderToken) return null;
            var viewport = page.getViewport({ scale: scale });

            var card = document.createElement('div');
            card.className = 'pdf-page-card';
            card.setAttribute('data-page-number', String(pageNum));
            card.style.width = Math.floor(viewport.width) + 'px';
            card.style.height = Math.floor(viewport.height) + 'px';
            card.style.setProperty('--scale-factor', String(scale));
            card.style.setProperty('--total-scale-factor', String(scale));

            var badge = document.createElement('span');
            badge.className = 'pdf-page-badge';
            badge.textContent = 'Page ' + String(pageNum);
            card.appendChild(badge);

            var canvas = document.createElement('canvas');
            canvas.width = Math.floor(viewport.width * dpr);
            canvas.height = Math.floor(viewport.height * dpr);
            canvas.style.width = Math.floor(viewport.width) + 'px';
            canvas.style.height = Math.floor(viewport.height) + 'px';
            card.appendChild(canvas);

            var textLayerDiv = document.createElement('div');
            textLayerDiv.className = 'textLayer';
            textLayerDiv.style.width = Math.floor(viewport.width) + 'px';
            textLayerDiv.style.height = Math.floor(viewport.height) + 'px';
            card.appendChild(textLayerDiv);

            var hlLayerDiv = document.createElement('div');
            hlLayerDiv.className = 'pdf-highlight-layer';
            card.appendChild(hlLayerDiv);

            els.pages.appendChild(card);
            mpState.pageElements[pageNum - 1] = card;
            mpState.pageHighlightLayers[pageNum - 1] = hlLayerDiv;
            redrawAuthorHighlights();

            var ctx = canvas.getContext('2d');
            var renderTask = page.render({
              canvasContext: ctx,
              viewport: viewport,
              transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
            });

            var textTask = page.getTextContent().then(function (textContent) {
              if (token !== mpState.renderToken) return;
              if (typeof mpState.lib.TextLayer === 'function') {
                var tl = new mpState.lib.TextLayer({
                  textContentSource: textContent,
                  container: textLayerDiv,
                  viewport: viewport,
                });
                return tl.render();
              }
            }).catch(function () {});

            return Promise.all([renderTask.promise, textTask]).then(function () {
              if (token === mpState.renderToken && pageNum === 1 && els.status) {
                els.status.hidden = true;
              }
            });
          });
        });
      })(p);
    }

    chain.then(function () {
      if (token !== mpState.renderToken) return;
      if (preservePage && preservePage > 1) scrollToAuthorPage(preservePage, false);
    }).catch(function () {});
  }

  function fitAuthorPdfToWidth(preservePage) {
    if (!mpState.doc || mpState.basePageWidths.length === 0) return;
    mpState.fitMode = true;
    var nextScale = computeFitWidth(mpState.basePageWidths[0]);
    if (Math.abs(nextScale - mpState.scale) < 0.01 && mpState.pageElements.length > 0) {
      updateToolbar();
      return;
    }
    mpState.scale = nextScale;
    renderAuthorPages(preservePage ? mpState.currentPage : 1);
  }

  function renderAuthorChecklist(paperId, version) {
    var els = getViewerEls();
    var listEl = els.list;
    listEl.innerHTML = '';
    updateChecklistBar();

    if (mpState.comments.length === 0) {
      var emptyP = document.createElement('p');
      emptyP.style.fontSize = '0.84rem';
      emptyP.style.color = 'var(--text-muted)';
      emptyP.style.textAlign = 'center';
      emptyP.style.margin = '20px 0';
      emptyP.textContent = 'No reviewer comments for version v' + String(version) + ' yet.';
      listEl.appendChild(emptyP);
      return;
    }

    var sorted = mpState.comments.slice().sort(function (a, b) {
      var pa = a.page_number ? Number(a.page_number) : Number.MAX_SAFE_INTEGER;
      var pb = b.page_number ? Number(b.page_number) : Number.MAX_SAFE_INTEGER;
      if (pa !== pb) return pa - pb;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });

    sorted.forEach(function (c) {
      var card = document.createElement('div');
      var catLower = String(c.category || '').toLowerCase();
      card.className = 'comment-card';
      card.setAttribute('data-comment-id', String(c.comment_id));
      if (String(c.comment_id) === String(mpState.selectedCommentId)) card.classList.add('is-selected');
      if (c.page_number) {
        card.classList.add('comment-card--clickable');
        card.title = 'Click to jump to Page ' + String(c.page_number);
        card.addEventListener('click', function () {
          jumpToAuthorComment(c);
        });
      }
      if (catLower.indexOf('revision') !== -1) card.classList.add('comment-card--revision');
      else if (catLower.indexOf('strength') !== -1) card.classList.add('comment-card--strength');

      var top = document.createElement('div');
      top.className = 'comment-card__top';
      var badges = document.createElement('div');
      badges.className = 'comment-card__badges';

      var pg = document.createElement('span');
      pg.className = 'comment-chip comment-chip--page';
      pg.textContent = c.page_number ? 'Page ' + String(c.page_number) : 'All Pages';
      badges.appendChild(pg);

      // Hide highlight chip when there is no actual highlight on this version
      if (Number(c.paper_version) === Number(version) && Array.isArray(c.highlight_rects) && c.highlight_rects.length > 0) {
        var hl = document.createElement('span');
        hl.className = 'comment-chip comment-chip--hl';
        hl.textContent = 'Highlight';
        badges.appendChild(hl);
      }

      var statusKey = COMMENT_STATUS_LABELS[c.status] ? c.status : 'open';
      var stBadge = document.createElement('span');
      stBadge.className = 'comment-status-badge comment-status-badge--' + statusKey;
      stBadge.textContent = COMMENT_STATUS_LABELS[statusKey];
      badges.appendChild(stBadge);

      var author = document.createElement('span');
      author.className = 'comment-card__author';
      author.textContent = c.author_label || 'Peer Reviewer';
      top.appendChild(badges);
      top.appendChild(author);
      card.appendChild(top);

      // Hide empty highlight quote box completely
      if (typeof c.selected_text === 'string' && c.selected_text.trim().length > 0) {
        var quote = document.createElement('blockquote');
        quote.className = 'comment-quote';
        quote.textContent = '“' + c.selected_text.trim() + '”';
        card.appendChild(quote);
      }

      var textP = document.createElement('p');
      textP.className = 'comment-card__text';
      textP.textContent = c.comment_text || '';
      card.appendChild(textP);

      if (c.author_response) {
        var respBox = document.createElement('div');
        respBox.className = 'comment-response-box';
        var rLbl = document.createElement('strong');
        rLbl.textContent = 'Your Response';
        var rTxt = document.createElement('span');
        rTxt.textContent = c.author_response;
        respBox.appendChild(rLbl);
        respBox.appendChild(rTxt);
        card.appendChild(respBox);
      }

      if (c.followup_note) {
        var fuBox = document.createElement('div');
        fuBox.className = 'comment-followup-box';
        var fLbl = document.createElement('strong');
        fLbl.textContent = 'Reviewer Follow-Up';
        var fTxt = document.createElement('span');
        fTxt.textContent = c.followup_note;
        fuBox.appendChild(fLbl);
        fuBox.appendChild(fTxt);
        card.appendChild(fuBox);
      }

      if (statusKey === 'open') {
        var rForm = document.createElement('div');
        rForm.className = 'comment-respond-form';
        rForm.addEventListener('click', function (e) { e.stopPropagation(); });

        var rBtn = document.createElement('button');
        rBtn.type = 'button';
        rBtn.className = 'btn btn--blue btn--xs';
        rBtn.style.alignSelf = 'flex-start';
        rBtn.textContent = 'Mark Addressed';

        rBtn.addEventListener('click', function () {
          rBtn.disabled = true;
          rBtn.textContent = 'Saving...';
          fetch('/api/papers/' + encodeURIComponent(String(paperId)) + '/comments/' + encodeURIComponent(String(c.comment_id)) + '/respond', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({}),
          })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
            .then(function (res) {
              if (!res.ok) {
                window.alert((res.d && res.d.error) || 'Could not mark comment as addressed.');
                rBtn.disabled = false;
                rBtn.textContent = 'Mark Addressed';
                return;
              }
              c.status = 'addressed';
              if (mpState.paper && Number(mpState.paper.open_comment_count) > 0) {
                mpState.paper.open_comment_count = Number(mpState.paper.open_comment_count) - 1;
              }
              renderAuthorChecklist(paperId, version);
            })
            .catch(function () {
              window.alert('Network error while marking comment as addressed.');
              rBtn.disabled = false;
              rBtn.textContent = 'Mark Addressed';
            });
        });

        rForm.appendChild(rBtn);
        card.appendChild(rForm);
      }

      var foot = document.createElement('div');
      foot.className = 'comment-card__foot';
      var ts = document.createElement('span');
      ts.textContent = formatDateTime(c.created_at);
      foot.appendChild(ts);
      card.appendChild(foot);

      listEl.appendChild(card);
    });
  }

  function loadAuthorVersion(paper, versionNum) {
    mpState.activeVersion = Number(versionNum) || 1;
    var safeId = encodeURIComponent(String(paper.paper_id));
    var vEnc = encodeURIComponent(String(mpState.activeVersion));
    var els = getViewerEls();

    destroyAuthorPdf();
    document.getElementById('mp-viewer-meta').textContent =
      (paper.subject_area || 'General') +
      ' · v' + String(mpState.activeVersion) +
      ' · Submitted ' + formatDate(paper.submitted_at);
    document.getElementById('mp-viewer-open-tab').href = '/papers/' + safeId + '/download?version=' + vEnc + '&view=1';
    document.getElementById('mp-viewer-download').href = '/papers/' + safeId + '/download?version=' + vEnc;

    loadPdfJs()
      .then(function (lib) {
        mpState.lib = lib;
        return fetch('/papers/' + safeId + '/download?version=' + vEnc + '&view=1', { credentials: 'same-origin' })
          .then(function (res) {
            if (!res.ok) throw new Error('Unable to load PDF (' + res.status + ')');
            return res.arrayBuffer();
          });
      })
      .then(function (buf) {
        return mpState.lib.getDocument({ data: buf }).promise;
      })
      .then(function (doc) {
        mpState.doc = doc;
        mpState.totalPages = doc.numPages;
        mpState.currentPage = 1;
        if (els.pageInput) els.pageInput.max = String(doc.numPages);
        return doc.getPage(1).then(function (p1) {
          var vp1 = p1.getViewport({ scale: 1 });
          mpState.basePageWidths = [vp1.width];
          mpState.fitMode = true;
          mpState.scale = computeFitWidth(vp1.width);
          renderAuthorPages(1);
        });
      })
      .catch(function (err) {
        if (els.status) {
          els.status.textContent = 'Failed to load PDF viewer: ' + (err && err.message ? err.message : 'Try opening in a new tab.');
          els.status.hidden = false;
        }
      });

    fetch('/api/papers/' + safeId + '/comments?version=' + vEnc, {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        var loaded = res.ok && res.d && Array.isArray(res.d.comments) ? res.d.comments : [];
        // Extra client guard: keep only comments belonging to this exact version
        mpState.comments = loaded.filter(function (c) {
          return Number(c.paper_version) === Number(mpState.activeVersion);
        });
        redrawAuthorHighlights();
        renderAuthorChecklist(paper.paper_id, mpState.activeVersion);
      })
      .catch(function () {
        if (els.list) {
          els.list.innerHTML = '';
          var p = document.createElement('p');
          p.style.color = '#B91C1C';
          p.style.fontSize = '0.84rem';
          p.style.textAlign = 'center';
          p.textContent = 'Unable to load comments right now.';
          els.list.appendChild(p);
        }
      });
  }

  function populateAuthorVersions(paper, selectVer) {
    var els = getViewerEls();
    var safeId = encodeURIComponent(String(paper.paper_id));
    fetch('/api/papers/' + safeId + '/versions', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var versions = (d && Array.isArray(d.versions) && d.versions.length > 0)
          ? d.versions
          : [{ version_number: Number(paper.current_version) || 1 }];
        mpState.versions = versions;
        if (els.versionSelect) {
          els.versionSelect.innerHTML = '';
          versions.forEach(function (v) {
            var opt = document.createElement('option');
            opt.value = String(v.version_number);
            opt.textContent = 'Version v' + String(v.version_number);
            els.versionSelect.appendChild(opt);
          });
          els.versionSelect.value = String(selectVer || paper.current_version || 1);
        }
      })
      .catch(function () {});
  }

  function openAuthorPaperViewer(paper) {
    var mainPanel = document.getElementById('author-main-panel');
    var pwdPanel = document.getElementById('panel-author-password');
    var viewerPanel = document.getElementById('panel-author-viewer');
    if (!viewerPanel || !paper) return;

    mpState.paper = paper;
    document.body.classList.add('is-author-viewing');
    document.getElementById('mp-viewer-title').textContent = paper.title || 'Manuscript';

    if (mainPanel) mainPanel.hidden = true;
    if (pwdPanel) pwdPanel.hidden = true;
    viewerPanel.hidden = false;

    var ver = Number(paper.current_version) || 1;
    populateAuthorVersions(paper, ver);
    loadAuthorVersion(paper, ver);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function fetchAndRenderMyPapers() {
    fetch('/api/my-papers', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, status: res.status, data: data };
        });
      })
      .then(function (result) {
        if (result.status === 401 && result.data && result.data.redirect) {
          window.location.href = result.data.redirect;
          return;
        }
        if (!result.ok) {
          var loadingEl = document.getElementById('papers-loading');
          if (loadingEl) loadingEl.hidden = true;
          showError((result.data && result.data.error) || 'Could not load your papers.');
          return;
        }
        allPapers = result.data.papers || [];
        renderPaperCards();
      })
      .catch(function () {
        var loadingEl = document.getElementById('papers-loading');
        if (loadingEl) loadingEl.hidden = true;
        showError('Network error while fetching your submissions.');
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    // Summary card filters
    document.querySelectorAll('[data-stat-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyFilter(btn.getAttribute('data-stat-filter'));
      });
    });

    var filterClearBtn = document.getElementById('papers-filter-clear');
    var emptyResetBtn = document.getElementById('papers-empty-reset');
    if (filterClearBtn) filterClearBtn.addEventListener('click', function () { applyFilter('all'); });
    if (emptyResetBtn) emptyResetBtn.addEventListener('click', function () { applyFilter('all'); });

    var successClose = document.getElementById('papers-success-close');
    if (successClose) {
      successClose.addEventListener('click', function () {
        document.getElementById('papers-success').hidden = true;
      });
    }

    var backBtn = document.getElementById('mp-viewer-back');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        destroyAuthorPdf();
        document.body.classList.remove('is-author-viewing');
        var viewerPanel = document.getElementById('panel-author-viewer');
        var mainPanel = document.getElementById('author-main-panel');
        if (viewerPanel) viewerPanel.hidden = true;
        if (mainPanel) mainPanel.hidden = false;
        fetchAndRenderMyPapers();
      });
    }

    var els = getViewerEls();
    if (els.versionSelect) {
      els.versionSelect.addEventListener('change', function () {
        if (mpState.paper) loadAuthorVersion(mpState.paper, Number(els.versionSelect.value));
      });
    }
    if (els.prev) els.prev.addEventListener('click', function () {
      if (mpState.currentPage > 1) scrollToAuthorPage(mpState.currentPage - 1, false);
    });
    if (els.next) els.next.addEventListener('click', function () {
      if (mpState.currentPage < mpState.totalPages) scrollToAuthorPage(mpState.currentPage + 1, false);
    });
    if (els.pageInput) {
      els.pageInput.addEventListener('change', function () {
        var n = parseInt(els.pageInput.value, 10);
        if (!isNaN(n)) scrollToAuthorPage(n, true);
      });
    }
    if (els.zoomOut) els.zoomOut.addEventListener('click', function () {
      if (!mpState.doc) return;
      mpState.fitMode = false;
      mpState.scale = Math.max(0.45, Math.round((mpState.scale - 0.15) * 100) / 100);
      renderAuthorPages(mpState.currentPage);
    });
    if (els.zoomIn) els.zoomIn.addEventListener('click', function () {
      if (!mpState.doc) return;
      mpState.fitMode = false;
      mpState.scale = Math.min(3.0, Math.round((mpState.scale + 0.15) * 100) / 100);
      renderAuthorPages(mpState.currentPage);
    });
    if (els.fitWidth) els.fitWidth.addEventListener('click', function () {
      fitAuthorPdfToWidth(true);
    });
    if (els.scroll) {
      els.scroll.addEventListener('scroll', function () {
        if (mpState.scrollRaf || Date.now() < mpState.suppressScrollSpyUntil) return;
        mpState.scrollRaf = window.requestAnimationFrame(function () {
          mpState.scrollRaf = null;
          if (!els.scroll || mpState.pageElements.length === 0) return;
          var vt = els.scroll.scrollTop;
          var vb = vt + els.scroll.clientHeight;
          var best = mpState.currentPage;
          var maxArea = -1;
          for (var i = 0; i < mpState.pageElements.length; i += 1) {
            var el = mpState.pageElements[i];
            if (!el) continue;
            var ov = Math.max(0, Math.min(vb, el.offsetTop + el.offsetHeight) - Math.max(vt, el.offsetTop));
            var area = ov * el.offsetWidth;
            if (area > maxArea) { maxArea = area; best = i + 1; }
          }
          if (best !== mpState.currentPage) {
            mpState.currentPage = best;
            updateToolbar();
          }
        });
      });
    }

    // Upload Revised Version Modal
    var reviseModal = document.getElementById('revise-paper-modal');
    var openReviseBtn = document.getElementById('mp-open-revise-btn');
    var closeReviseBtn = document.getElementById('close-revise-modal');
    var cancelReviseBtn = document.getElementById('cancel-revise-modal');
    var reviseForm = document.getElementById('revise-paper-form');
    var revisePdfInput = document.getElementById('revise-pdf-input');
    var reviseSummaryInput = document.getElementById('revise-summary-input');
    var reviseWarnEl = document.getElementById('revise-unanswered-warn');
    var reviseWarnText = document.getElementById('revise-unanswered-text');
    var reviseErrEl = document.getElementById('revise-error');
    var reviseSubmitBtn = document.getElementById('submit-revise-btn');

    function closeReviseModal() {
      if (reviseModal) reviseModal.hidden = true;
    }

    if (openReviseBtn) {
      openReviseBtn.addEventListener('click', function () {
        if (!mpState.paper || !reviseModal) return;
        var openCount = getBlockedOpenCount();
        if (openCount > 0) {
          window.alert('Please click "Mark Addressed" on all ' + openCount + ' open review comment(s) before uploading a revised version.');
          return;
        }
        if (reviseForm) reviseForm.reset();
        if (reviseErrEl) reviseErrEl.hidden = true;
        if (reviseWarnEl) reviseWarnEl.hidden = true;
        var nextV = (Number(mpState.paper.current_version) || 1) + 1;
        document.getElementById('revise-modal-subtitle').textContent =
          'Uploading as Version v' + String(nextV) + '. Previous PDFs remain preserved.';
        if (reviseSubmitBtn) reviseSubmitBtn.textContent = 'Upload Version v' + String(nextV);
        reviseModal.hidden = false;
      });
    }
    if (closeReviseBtn) closeReviseBtn.addEventListener('click', closeReviseModal);
    if (cancelReviseBtn) cancelReviseBtn.addEventListener('click', closeReviseModal);
    if (reviseModal) {
      reviseModal.addEventListener('click', function (e) {
        if (e.target === reviseModal) closeReviseModal();
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && reviseModal && !reviseModal.hidden) {
        closeReviseModal();
      }
    });

    if (reviseForm) {
      reviseForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (reviseErrEl) reviseErrEl.hidden = true;
        if (!mpState.paper) return;
        var file = revisePdfInput && revisePdfInput.files && revisePdfInput.files[0];
        var summary = reviseSummaryInput ? reviseSummaryInput.value.trim() : '';
        if (!file) {
          reviseErrEl.querySelector('.alert__text').textContent = 'Please attach your revised PDF file.';
          reviseErrEl.hidden = false;
          return;
        }
        if (summary.length < 5) {
          reviseErrEl.querySelector('.alert__text').textContent = 'Please enter a short summary of changes (at least 5 characters).';
          reviseErrEl.hidden = false;
          return;
        }
        var fd = new FormData();
        fd.append('paper_pdf', file);
        fd.append('change_summary', summary);

        if (reviseSubmitBtn) {
          reviseSubmitBtn.disabled = true;
          reviseSubmitBtn.textContent = 'Uploading...';
        }
        fetch('/api/papers/' + encodeURIComponent(String(mpState.paper.paper_id)) + '/revise', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
          body: fd,
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            if (!res.ok) {
              reviseErrEl.querySelector('.alert__text').textContent = (res.d && res.d.error) || 'Upload failed.';
              reviseErrEl.hidden = false;
              return;
            }
            var newVer = res.d.version.version_number;
            mpState.paper.current_version = newVer;
            mpState.paper.current_status = 'under_review';
            closeReviseModal();
            populateAuthorVersions(mpState.paper, newVer);
            loadAuthorVersion(mpState.paper, newVer);
            showSuccessBanner('Revised version v' + String(newVer) + ' uploaded successfully!');
          })
          .catch(function () {
            reviseErrEl.querySelector('.alert__text').textContent = 'Network error while uploading revised PDF.';
            reviseErrEl.hidden = false;
          })
          .finally(function () {
            if (reviseSubmitBtn) {
              reviseSubmitBtn.disabled = false;
              reviseSubmitBtn.textContent = 'Upload Revised Version';
            }
          });
      });
    }

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      var viewerPanel = document.getElementById('panel-author-viewer');
      if (!mpState.doc || !mpState.fitMode || !viewerPanel || viewerPanel.hidden) return;
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        fitAuthorPdfToWidth(true);
      }, 220);
    });

    fetchAndRenderMyPapers();
  });
})();
