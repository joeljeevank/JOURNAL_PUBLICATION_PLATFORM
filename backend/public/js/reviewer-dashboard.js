/* Reviewer Dashboard — Assigned Papers, PDF.js Review Workspace, Compare PDFs & Summary Modal */
(function () {
  'use strict';

  function getInitials(name) {
    var parts = String(name || 'R').replace(/\b(Dr|Prof|Mr|Ms|Mrs)\.?\b/gi, '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'R';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function formatDate(d) {
    if (!d) return '—';
    var date = new Date(d);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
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

  function formatBytes(bytes) {
    var num = Number(bytes) || 0;
    if (num < 1024) return num + ' B';
    if (num < 1024 * 1024) return (num / 1024).toFixed(1) + ' KB';
    return (num / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function showCompareError(msg) {
    var el = document.getElementById('compare-error');
    if (!el) return;
    var text = el.querySelector('.alert__text');
    if (text) text.textContent = msg;
    el.hidden = false;
  }

  function hideCompareError() {
    var el = document.getElementById('compare-error');
    if (el) el.hidden = true;
  }

  function getGaugeColor(tone) {
    if (tone === 'identical') return '#15803D';
    if (tone === 'high') return '#B91C1C';
    if (tone === 'moderate_high') return '#B45309';
    if (tone === 'moderate') return '#1F5F99';
    if (tone === 'unreadable') return '#64748B';
    return '#1F5F99';
  }

  function makeIconSvg(kind) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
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
    } else if (kind === 'sparkle') {
      svg.innerHTML = '<path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/>';
    } else if (kind === 'comment') {
      svg.innerHTML = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>';
    }
    return svg;
  }

  document.addEventListener('DOMContentLoaded', function () {
    // -----------------------------------------------------------------------
    // Custom Accessible Dropdown Component (replaces native selects)
    // -----------------------------------------------------------------------
    var CHEVRON_SVG = '<svg class="cs-dd__chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
    var CHECK_SVG = '<svg class="cs-dd__check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
    var customDropdownInstances = [];

    function closeAllCustomDropdowns(exceptInst) {
      customDropdownInstances.forEach(function (inst) {
        if (inst !== exceptInst) inst.close(false);
      });
    }

    document.addEventListener('click', function (e) {
      customDropdownInstances.forEach(function (inst) {
        if (!inst.root.contains(e.target)) inst.close(false);
      });
    });

    function initCustomSelect(nativeSel, opts) {
      if (!nativeSel) return null;
      if (nativeSel._csInst) return nativeSel._csInst;
      var cfg = opts || {};

      var root = document.createElement('div');
      root.className = 'cs-dd' + (cfg.grow ? ' cs-dd--grow' : '') + (cfg.dark ? ' cs-dd--dark' : '');

      var trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'cs-dd__trigger';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      if (nativeSel.getAttribute('aria-label')) {
        trigger.setAttribute('aria-label', nativeSel.getAttribute('aria-label'));
      }
      if (nativeSel.title) trigger.title = nativeSel.title;

      var lblSpan = document.createElement('span');
      lblSpan.className = 'cs-dd__label';
      trigger.appendChild(lblSpan);
      trigger.insertAdjacentHTML('beforeend', CHEVRON_SVG);

      var menu = document.createElement('ul');
      menu.className = 'cs-dd__menu';
      menu.setAttribute('role', 'listbox');
      menu.hidden = true;

      root.appendChild(trigger);
      root.appendChild(menu);

      nativeSel.classList.add('cs-native-hidden');
      nativeSel.tabIndex = -1;
      nativeSel.setAttribute('aria-hidden', 'true');
      nativeSel.parentNode.insertBefore(root, nativeSel.nextSibling);

      var kbdIdx = -1;

      function getOptionItems() {
        return Array.from(menu.querySelectorAll('.cs-dd__opt'));
      }

      function highlightKbd(idx) {
        var items = getOptionItems();
        items.forEach(function (el, i) {
          el.classList.toggle('is-kbd-active', i === idx);
        });
        if (idx >= 0 && items[idx]) {
          items[idx].scrollIntoView({ block: 'nearest' });
        }
        kbdIdx = idx;
      }

      function sync() {
        var options = Array.from(nativeSel.options || []);
        var curVal = nativeSel.value;
        var selectedOpt = options.find(function (o) { return o.value === curVal; }) || options[0];

        trigger.disabled = Boolean(nativeSel.disabled);
        root.hidden = Boolean(nativeSel.hidden);
        if (selectedOpt) {
          lblSpan.textContent = cfg.triggerFormatter
            ? cfg.triggerFormatter(selectedOpt)
            : selectedOpt.textContent;
        } else {
          lblSpan.textContent = 'Select…';
        }

        menu.innerHTML = '';
        options.forEach(function (o, idx) {
          var li = document.createElement('li');
          li.className = 'cs-dd__opt';
          li.setAttribute('role', 'option');
          li.setAttribute('data-val', o.value);
          var isSel = o.value === curVal;
          li.setAttribute('aria-selected', isSel ? 'true' : 'false');
          if (isSel) kbdIdx = idx;

          var txt = document.createElement('span');
          txt.textContent = cfg.menuFormatter ? cfg.menuFormatter(o) : o.textContent;
          li.appendChild(txt);
          li.insertAdjacentHTML('beforeend', CHECK_SVG);

          li.addEventListener('click', function (e) {
            e.stopPropagation();
            if (nativeSel.value !== o.value) {
              nativeSel.value = o.value;
              nativeSel.dispatchEvent(new Event('change', { bubbles: true }));
            }
            sync();
            close(true);
          });
          menu.appendChild(li);
        });
      }

      function open() {
        if (nativeSel.disabled) return;
        closeAllCustomDropdowns(inst);
        sync();
        menu.hidden = false;
        root.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        highlightKbd(Math.max(0, kbdIdx));
      }

      function close(returnFocus) {
        if (menu.hidden) return;
        menu.hidden = true;
        root.classList.remove('is-open');
        trigger.setAttribute('aria-expanded', 'false');
        if (returnFocus) trigger.focus();
      }

      trigger.addEventListener('click', function (e) {
        e.stopPropagation();
        if (menu.hidden) open();
        else close(false);
      });

      trigger.addEventListener('keydown', function (e) {
        var items = getOptionItems();
        if (e.key === 'Escape') {
          if (!menu.hidden) {
            e.preventDefault();
            close(true);
          }
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (menu.hidden) {
            open();
            return;
          }
          var delta = e.key === 'ArrowDown' ? 1 : -1;
          var next = items.length ? (kbdIdx + delta + items.length) % items.length : -1;
          highlightKbd(next);
          return;
        }
        if (e.key === 'Home' && !menu.hidden) {
          e.preventDefault();
          highlightKbd(0);
          return;
        }
        if (e.key === 'End' && !menu.hidden) {
          e.preventDefault();
          highlightKbd(items.length - 1);
          return;
        }
        if ((e.key === 'Enter' || e.key === ' ') && !menu.hidden) {
          e.preventDefault();
          if (kbdIdx >= 0 && items[kbdIdx]) items[kbdIdx].click();
        }
      });

      var inst = { root: root, trigger: trigger, menu: menu, sync: sync, open: open, close: close };
      nativeSel._csInst = inst;
      customDropdownInstances.push(inst);
      sync();
      return inst;
    }

    function syncCustomSelect(nativeSel) {
      if (nativeSel && nativeSel._csInst) nativeSel._csInst.sync();
    }

    // -----------------------------------------------------------------------
    // Sidebar Drawer & Collapse-to-Icons Controls
    // -----------------------------------------------------------------------
    var sidebar = document.getElementById('rev-sidebar');
    var toggleBtn = document.getElementById('sidebar-toggle');
    var closeBtn = document.getElementById('sidebar-close');
    var backdrop = document.getElementById('sidebar-backdrop');
    var collapseBtn = document.getElementById('sidebar-collapse-btn');
    var viewerSidebarToggle = document.getElementById('rev-viewer-sidebar-toggle');

    function setOpen(open) {
      if (sidebar) sidebar.classList.toggle('is-open', open);
      if (backdrop) backdrop.classList.toggle('is-open', open);
    }

    function setSidebarCollapsed(collapsed) {
      if (!sidebar) return;
      sidebar.classList.toggle('is-collapsed', collapsed);
      if (collapseBtn) {
        collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        collapseBtn.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
      }
      if (viewerSidebarToggle) {
        viewerSidebarToggle.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
      }
      // Refit PDF smoothly after sidebar width transition
      if (pdfState.doc && pdfState.fitMode && !panelViewer.hidden) {
        window.setTimeout(function () {
          fitPdfToWidth(false);
        }, 250);
      }
    }

    if (toggleBtn) toggleBtn.addEventListener('click', function () { setOpen(true); });
    if (closeBtn) closeBtn.addEventListener('click', function () { setOpen(false); });
    if (backdrop) backdrop.addEventListener('click', function () { setOpen(false); });
    if (collapseBtn) {
      collapseBtn.addEventListener('click', function () {
        setSidebarCollapsed(!sidebar.classList.contains('is-collapsed'));
      });
    }
    if (viewerSidebarToggle) {
      viewerSidebarToggle.addEventListener('click', function () {
        setSidebarCollapsed(!sidebar.classList.contains('is-collapsed'));
      });
    }

    // -----------------------------------------------------------------------
    // Sidebar Tab Navigation
    // -----------------------------------------------------------------------
    var navButtons = document.querySelectorAll('.rev-nav-btn');
    var navWorkspaceBtn = document.getElementById('nav-review-workspace-btn');
    var navWorkspaceSub = document.getElementById('rev-nav-workspace-sub');
    var panelPapers = document.getElementById('panel-rev-papers');
    var panelWorkspaceEmpty = document.getElementById('panel-rev-workspace-empty');
    var wsPickerList = document.getElementById('rev-ws-picker-list');
    var panelViewer = document.getElementById('panel-rev-viewer');
    var panelCompare = document.getElementById('panel-rev-compare');
    var panelPassword = document.getElementById('panel-rev-password');
    var pageTitle = document.getElementById('rev-page-title');

    function setActiveNavTab(tabName) {
      navButtons.forEach(function (b) {
        var active = b.getAttribute('data-tab') === tabName;
        b.classList.toggle('is-active', active);
        if (active) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
    }

    function getLastWorkspacePaperKey() {
      return 'cs_rev_last_paper_' + String(currentReviewerUserKey || 'anon');
    }

    function readLastWorkspacePaperId() {
      try {
        var raw = window.localStorage.getItem(getLastWorkspacePaperKey());
        var n = Number(raw);
        return Number.isInteger(n) && n > 0 ? n : null;
      } catch (e) {
        return null;
      }
    }

    function saveLastWorkspacePaperId(paperId) {
      if (!paperId) return;
      try {
        window.localStorage.setItem(getLastWorkspacePaperKey(), String(paperId));
      } catch (e) {}
    }

    function findAssignedPaperById(paperId) {
      if (!paperId || !Array.isArray(revAllPapers)) return null;
      return revAllPapers.find(function (p) { return Number(p.paper_id) === Number(paperId); }) || null;
    }

    function syncWorkspaceNavMeta() {
      if (!navWorkspaceBtn || !navWorkspaceSub) return;
      var lastId = readLastWorkspacePaperId();
      var lastPaper = findAssignedPaperById(lastId);
      if (!lastPaper && activePaper && Number(activePaper.paper_id) === Number(lastId)) {
        lastPaper = activePaper;
      }
      if (lastPaper && lastPaper.title) {
        navWorkspaceSub.textContent = lastPaper.title;
        navWorkspaceSub.title = lastPaper.title;
        navWorkspaceSub.hidden = false;
        navWorkspaceBtn.title = 'Review Workspace — ' + lastPaper.title;
      } else {
        navWorkspaceSub.textContent = '';
        navWorkspaceSub.title = '';
        navWorkspaceSub.hidden = true;
        navWorkspaceBtn.title = 'Review Workspace — Choose a paper to review';
      }
    }

    function renderWorkspaceEmptyPicker() {
      if (!wsPickerList) return;
      wsPickerList.innerHTML = '';
      if (!Array.isArray(revAllPapers) || revAllPapers.length === 0) {
        var emptyBox = document.createElement('div');
        emptyBox.className = 'sj-empty';
        emptyBox.style.padding = '24px 16px';
        var t = document.createElement('p');
        t.style.margin = '0 0 12px';
        t.style.color = 'var(--text-muted)';
        t.textContent = 'No papers are currently assigned to you.';
        var backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'btn btn--outline-navy btn--sm';
        backBtn.textContent = 'Back to Assigned Papers';
        backBtn.addEventListener('click', function () {
          setActiveNavTab('papers');
          if (panelWorkspaceEmpty) panelWorkspaceEmpty.hidden = true;
          if (panelPapers) panelPapers.hidden = false;
          if (pageTitle) pageTitle.textContent = 'Assigned Papers';
        });
        emptyBox.appendChild(t);
        emptyBox.appendChild(backBtn);
        wsPickerList.appendChild(emptyBox);
        return;
      }

      revAllPapers.forEach(function (p) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rev-ws-picker-item';
        var main = document.createElement('span');
        main.className = 'rev-ws-picker-item__main';
        var titleSpan = document.createElement('span');
        titleSpan.className = 'rev-ws-picker-item__title';
        titleSpan.textContent = p.title || 'Untitled Manuscript';
        var metaSpan = document.createElement('span');
        metaSpan.className = 'rev-ws-picker-item__meta';
        metaSpan.textContent =
          (p.subject_area || 'General') +
          ' · v' + String(p.current_version || 1) +
          ' · Due ' + formatDate(p.review_deadline);
        main.appendChild(titleSpan);
        main.appendChild(metaSpan);

        var openSpan = document.createElement('span');
        openSpan.className = 'btn btn--outline-navy btn--xs';
        openSpan.textContent = 'Open';

        btn.appendChild(main);
        btn.appendChild(openSpan);
        btn.addEventListener('click', function () {
          openPaperViewer(p);
        });
        wsPickerList.appendChild(btn);
      });
    }

    function exitReviewMode() {
      document.body.classList.remove('is-reviewing');
      document.body.classList.remove('is-focus-mode');
      document.body.classList.remove('is-fit-width');
      clearVersionToastTimer();
      if (versionToast) versionToast.hidden = true;
      if (workspaceGrid) {
        workspaceGrid.classList.remove('is-panel-collapsed');
        workspaceGrid.classList.remove('has-panel-reserve');
        workspaceGrid.classList.remove('is-drawer-open');
      }
      if (drawerBackdrop) drawerBackdrop.hidden = true;
      if (reopenPanelBtn) {
        reopenPanelBtn.setAttribute('aria-hidden', 'true');
        reopenPanelBtn.setAttribute('tabindex', '-1');
      }
      if (togglePanelBtn) togglePanelBtn.setAttribute('aria-expanded', 'true');
      if (toggleFocusBtn) toggleFocusBtn.setAttribute('aria-pressed', 'false');
      if (sbsDocs.old) { try { sbsDocs.old.destroy(); } catch (e) {} sbsDocs.old = null; }
      if (sbsDocs.new) { try { sbsDocs.new.destroy(); } catch (e) {} sbsDocs.new = null; }
      if (typeof langState !== 'undefined' && langState) {
        langState.cancelled = true;
        if (langState.abortCtrl) { try { langState.abortCtrl.abort(); } catch (e) {} }
        if (typeof setLanguageRunningUI === 'function') setLanguageRunningUI(false);
      }
      setSidebarCollapsed(false);
      destroyPdfViewer();
    }

    navButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.getAttribute('data-tab');
        if (tab === 'workspace') {
          setOpen(false);
          if (panelViewer && !panelViewer.hidden && activePaper) {
            setActiveNavTab('workspace');
            return;
          }
          var lastId = readLastWorkspacePaperId();
          var targetPaper = findAssignedPaperById(lastId);
          if (targetPaper) {
            openPaperViewer(targetPaper);
            return;
          }
          exitReviewMode();
          setActiveNavTab('workspace');
          if (panelPapers) panelPapers.hidden = true;
          if (panelViewer) panelViewer.hidden = true;
          if (panelCompare) panelCompare.hidden = true;
          if (panelPassword) panelPassword.hidden = true;
          if (panelWorkspaceEmpty) panelWorkspaceEmpty.hidden = false;
          if (pageTitle) pageTitle.textContent = 'Review Workspace';
          renderWorkspaceEmptyPicker();
          return;
        }

        exitReviewMode();
        setActiveNavTab(tab);
        if (panelPapers) panelPapers.hidden = tab !== 'papers';
        if (panelWorkspaceEmpty) panelWorkspaceEmpty.hidden = true;
        if (panelViewer) panelViewer.hidden = true;
        if (panelCompare) panelCompare.hidden = tab !== 'compare';
        if (panelPassword) panelPassword.hidden = tab !== 'password';

        if (tab === 'compare') {
          if (pageTitle) pageTitle.textContent = 'Compare PDFs';
        } else if (tab === 'password') {
          if (pageTitle) pageTitle.textContent = 'Change Password';
        } else {
          if (pageTitle) pageTitle.textContent = 'Assigned Papers';
        }
        setOpen(false);
      });
    });

    // -----------------------------------------------------------------------
    // PDF.js Viewer Engine (local /vendor/pdfjs/pdf.min.mjs)
    // -----------------------------------------------------------------------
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

    var pdfScrollEl = document.getElementById('pdfjs-scroll');
    var pdfPagesEl = document.getElementById('pdfjs-pages');
    var pdfStatusEl = document.getElementById('pdfjs-status');
    var pdfPrevBtn = document.getElementById('pdfjs-prev');
    var pdfNextBtn = document.getElementById('pdfjs-next');
    var pdfPageInput = document.getElementById('pdfjs-page-input');
    var pdfPageTotal = document.getElementById('pdfjs-page-total');
    var pdfZoomOutBtn = document.getElementById('pdfjs-zoom-out');
    var pdfZoomInBtn = document.getElementById('pdfjs-zoom-in');
    var pdfZoomLabel = document.getElementById('pdfjs-zoom-label');
    var pdfFitWidthBtn = document.getElementById('pdfjs-fit-width');
    var pdfSearchInput = document.getElementById('pdfjs-search-input');
    var pdfSearchCount = document.getElementById('pdfjs-search-count');
    var pdfSearchPrevBtn = document.getElementById('pdfjs-search-prev');
    var pdfSearchNextBtn = document.getElementById('pdfjs-search-next');

    var pdfState = {
      doc: null,
      lib: null,
      totalPages: 0,
      currentPage: 1,
      scale: 1,
      fitMode: true,
      renderToken: 0,
      pageElements: [],
      pageTextLayers: [],
      pageHighlightLayers: [],
      pageLangLayers: [],
      basePageWidths: [],
      matches: [],
      matchIndex: -1,
      scrollRaf: null,
      suppressScrollSpyUntil: 0,
      searchQuery: '',
    };

    // Highlight & Comment state
    var highlightFab = document.getElementById('pdf-highlight-fab');
    var selectedPreviewEl = document.getElementById('selected-text-preview');
    var selectedPreviewBody = document.getElementById('selected-text-preview-body');
    var selectedClearBtn = document.getElementById('selected-text-clear');
    var currentComments = [];
    var selectedCommentId = null;
    var pendingSelection = null; // { pageNumber, selectedText, rects }
    var draftHighlight = null; // { pageNumber, selectedText, rects }

    // Page # locking state & collapsible pinned bottom composer
    var pageLock = {
      locked: false,
      reason: '', // 'typing' | 'manual'
    };

    var commentComposer = document.getElementById('rev-comment-composer');
    var composerCollapsedBtn = document.getElementById('rev-composer-collapsed-btn');
    var composerCollapsedLabel = document.getElementById('rev-composer-collapsed-label');
    var commentCatChips = document.getElementById('rev-comment-cat-chips');
    var commentCatInput = document.getElementById('rev-comment-category');
    var commentPageInput = document.getElementById('rev-comment-page');
    var commentTextInput = document.getElementById('rev-comment-text');
    var commentClearBtn = document.getElementById('rev-comment-clear');
    var pageLockStatusEl = document.getElementById('page-lock-status');
    var pageLockToggleBtn = document.getElementById('page-lock-toggle');

    function updateCollapsedComposerLabel() {
      if (!composerCollapsedLabel) return;
      if (typeof isViewingOlderVersion === 'function' && isViewingOlderVersion()) {
        composerCollapsedLabel.textContent = 'Switch to the latest version to comment';
        return;
      }
      var pg = (commentPageInput && commentPageInput.value) || pdfState.currentPage || 1;
      var draft = commentTextInput ? commentTextInput.value.trim() : '';
      if (draft) {
        var snippet = draft.length > 30 ? draft.slice(0, 30) + '\u2026' : draft;
        composerCollapsedLabel.textContent = 'Draft (p.' + String(pg) + '): ' + snippet;
      } else {
        composerCollapsedLabel.textContent = 'Add a comment on page ' + String(pg) + '\u2026';
      }
    }

    function updatePostButtonState() {
      if (!commentSubmitBtn || !commentTextInput) return;
      commentSubmitBtn.disabled = commentTextInput.value.trim().length === 0;
    }

    function setComposerExpanded(expanded, doFocus) {
      if (typeof isViewingOlderVersion === 'function' && isViewingOlderVersion()) {
        if (composerCollapsedBtn) {
          composerCollapsedBtn.hidden = true;
          composerCollapsedBtn.setAttribute('aria-expanded', 'false');
        }
        if (commentForm) commentForm.hidden = true;
        return;
      }
      if (composerCollapsedBtn) {
        composerCollapsedBtn.hidden = expanded;
        composerCollapsedBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      }
      if (commentForm) commentForm.hidden = !expanded;
      updateCollapsedComposerLabel();
      updatePostButtonState();
      if (expanded && doFocus && commentTextInput) {
        commentTextInput.focus();
      }
    }

    function setCommentCategoryValue(cat) {
      var val = cat || 'General';
      if (commentCatInput) commentCatInput.value = val;
      if (commentCatChips) {
        commentCatChips.querySelectorAll('.rev-chip').forEach(function (chip) {
          var active = chip.getAttribute('data-cat') === val;
          chip.classList.toggle('is-active', active);
          chip.setAttribute('aria-checked', active ? 'true' : 'false');
        });
      }
    }

    if (composerCollapsedBtn) {
      composerCollapsedBtn.addEventListener('click', function () {
        setComposerExpanded(true, true);
      });
    }

    if (commentCatChips) {
      commentCatChips.querySelectorAll('.rev-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
          setCommentCategoryValue(chip.getAttribute('data-cat'));
        });
      });
    }

    function updateLockUI() {
      if (!pageLockStatusEl || !pageLockToggleBtn) return;
      if (pageLock.locked) {
        var pgVal = commentPageInput && commentPageInput.value ? commentPageInput.value : String(pdfState.currentPage);
        pageLockStatusEl.textContent =
          pageLock.reason === 'manual'
            ? 'Pinned to page ' + pgVal
            : 'Pinned to page ' + pgVal + ' while typing';
        pageLockStatusEl.classList.add('is-locked');
        pageLockToggleBtn.hidden = false;
      } else {
        pageLockStatusEl.textContent = 'Following scroll';
        pageLockStatusEl.classList.remove('is-locked');
        pageLockToggleBtn.hidden = true;
      }
      updateCollapsedComposerLabel();
    }

    function syncCommentPageToVisible(pageNum) {
      if (!commentPageInput || pageLock.locked) return;
      var max = pdfState.totalPages || 999;
      var safe = Math.max(1, Math.min(max, Number(pageNum) || 1));
      commentPageInput.value = String(safe);
      updateCollapsedComposerLabel();
    }

    function resumePageAutoFill() {
      pageLock.locked = false;
      pageLock.reason = '';
      syncCommentPageToVisible(pdfState.currentPage);
      updateLockUI();
    }

    function clampCommentPageInput() {
      if (!commentPageInput || commentPageInput.value.trim() === '') return;
      var max = pdfState.totalPages || 999;
      var n = parseInt(commentPageInput.value, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > max) n = max;
      commentPageInput.value = String(n);
    }

    if (commentTextInput) {
      commentTextInput.addEventListener('input', function () {
        var hasText = commentTextInput.value.trim().length > 0;
        updatePostButtonState();
        updateCollapsedComposerLabel();
        if (hasText && !pageLock.locked) {
          pageLock.locked = true;
          pageLock.reason = 'typing';
          if (!commentPageInput.value) {
            commentPageInput.value = String(pdfState.currentPage || 1);
          }
          updateLockUI();
        } else if (!hasText && pageLock.locked && pageLock.reason === 'typing') {
          resumePageAutoFill();
        }
      });
    }

    if (commentPageInput) {
      commentPageInput.addEventListener('input', function () {
        if (commentPageInput.value.trim() !== '') {
          pageLock.locked = true;
          pageLock.reason = 'manual';
          updateLockUI();
        }
      });
      commentPageInput.addEventListener('change', function () {
        clampCommentPageInput();
        if (commentPageInput.value.trim() === '') {
          resumePageAutoFill();
        } else {
          pageLock.locked = true;
          pageLock.reason = 'manual';
          updateLockUI();
        }
      });
    }

    if (pageLockToggleBtn) {
      pageLockToggleBtn.addEventListener('click', function () {
        resumePageAutoFill();
      });
    }

    function hideHighlightFab() {
      if (highlightFab) highlightFab.hidden = true;
      pendingSelection = null;
    }

    function clearDraftHighlight() {
      draftHighlight = null;
      if (selectedPreviewEl) selectedPreviewEl.hidden = true;
      if (selectedPreviewBody) selectedPreviewBody.textContent = '';
      redrawAllHighlightLayers();
    }

    function normalizeRectsForPage(range, pageCard) {
      var pageRect = pageCard.getBoundingClientRect();
      if (!pageRect.width || !pageRect.height) return [];
      var rawRects = Array.from(range.getClientRects());
      var items = [];
      for (var i = 0; i < rawRects.length; i += 1) {
        var r = rawRects[i];
        if (r.width < 2 || r.height < 2) continue;
        // Clamp to page bounds
        var left = Math.max(pageRect.left, r.left);
        var top = Math.max(pageRect.top, r.top);
        var right = Math.min(pageRect.right, r.right);
        var bottom = Math.min(pageRect.bottom, r.bottom);
        if (right - left < 2 || bottom - top < 2) continue;
        items.push({
          x: Math.max(0, Math.min(1, (left - pageRect.left) / pageRect.width)),
          y: Math.max(0, Math.min(1, (top - pageRect.top) / pageRect.height)),
          w: Math.max(0, Math.min(1, (right - left) / pageRect.width)),
          h: Math.max(0, Math.min(1, (bottom - top) / pageRect.height)),
        });
      }
      // Sort top-to-bottom, left-to-right and merge same-line adjacent slivers
      items.sort(function (a, b) {
        if (Math.abs(a.y - b.y) > 0.008) return a.y - b.y;
        return a.x - b.x;
      });
      var merged = [];
      items.forEach(function (cur) {
        var prev = merged[merged.length - 1];
        if (
          prev &&
          Math.abs(prev.y - cur.y) < 0.008 &&
          Math.abs(prev.h - cur.h) < 0.01 &&
          cur.x <= prev.x + prev.w + 0.006
        ) {
          var newRight = Math.max(prev.x + prev.w, cur.x + cur.w);
          var newBottom = Math.max(prev.y + prev.h, cur.y + cur.h);
          prev.w = Math.min(1 - prev.x, newRight - prev.x);
          prev.h = Math.min(1 - prev.y, newBottom - prev.y);
        } else {
          merged.push({
            x: Math.round(cur.x * 100000) / 100000,
            y: Math.round(cur.y * 100000) / 100000,
            w: Math.round(cur.w * 100000) / 100000,
            h: Math.round(cur.h * 100000) / 100000,
          });
        }
      });
      return merged.slice(0, 200);
    }

    function selectCommentCard(commentId, scrollList) {
      selectedCommentId = commentId;
      // Update highlight rect active state across all pages
      pdfState.pageHighlightLayers.forEach(function (layer) {
        if (!layer) return;
        layer.querySelectorAll('.pdf-highlight-rect').forEach(function (el) {
          el.classList.toggle(
            'is-active',
            String(el.getAttribute('data-comment-id')) === String(commentId)
          );
        });
      });
      // Update comment card active state & optionally scroll list
      if (commentListEl) {
        var targetCard = null;
        commentListEl.querySelectorAll('.comment-card').forEach(function (card) {
          var isMatch = String(card.getAttribute('data-comment-id')) === String(commentId);
          card.classList.toggle('is-selected', isMatch);
          if (isMatch) targetCard = card;
        });
        if (targetCard && scrollList) {
          // Ensure panel & Comments tab are visible when clicking a highlight
          setRightPanelOpen(true);
          switchRevPane('comments');
          targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    }

    function redrawAllHighlightLayers() {
      pdfState.pageHighlightLayers.forEach(function (layer, idx) {
        if (!layer) return;
        var pageNum = idx + 1;
        layer.innerHTML = '';

        // Draw saved permanent highlights matching the currently viewed version when highlights toggle is ON
        var activeVer = activeViewerVersion || (activePaper ? Number(activePaper.current_version) || 1 : null);
        if (highlightsVisible) {
          currentComments.forEach(function (c) {
            if (activeVer !== null && Number(c.paper_version) !== activeVer) return;
            if (Number(c.page_number) !== pageNum || !Array.isArray(c.highlight_rects) || c.highlight_rects.length === 0) return;
            c.highlight_rects.forEach(function (r) {
              var box = document.createElement('div');
              box.className = 'pdf-highlight-rect';
              if (String(c.comment_id) === String(selectedCommentId)) {
                box.classList.add('is-active');
              }
              box.setAttribute('data-comment-id', String(c.comment_id));
              box.title = c.comment_text ? c.comment_text.slice(0, 140) : 'View comment';
              box.style.left = (Number(r.x) * 100) + '%';
              box.style.top = (Number(r.y) * 100) + '%';
              box.style.width = (Number(r.w) * 100) + '%';
              box.style.height = (Number(r.h) * 100) + '%';
              box.addEventListener('click', function (e) {
                e.stopPropagation();
                selectCommentCard(c.comment_id, true);
              });
              layer.appendChild(box);
            });
          });
        }

        // Draw temporary draft highlight while reviewer composes comment
        if (draftHighlight && Number(draftHighlight.pageNumber) === pageNum) {
          draftHighlight.rects.forEach(function (r) {
            var box = document.createElement('div');
            box.className = 'pdf-highlight-rect is-draft';
            box.style.left = (Number(r.x) * 100) + '%';
            box.style.top = (Number(r.y) * 100) + '%';
            box.style.width = (Number(r.w) * 100) + '%';
            box.style.height = (Number(r.h) * 100) + '%';
            layer.appendChild(box);
          });
        }
      });
    }

    function scrollToCommentHighlight(comment) {
      if (!comment || !comment.page_number) return;
      var targetVer = Number(comment.paper_version) || 1;
      highlightsVisible = true;
      if (activePaper && activeViewerVersion && targetVer !== activeViewerVersion) {
        // Auto-switch Single View to the comment's version so its saved highlight is immediately visible
        pendingJumpComment = comment;
        switchViewerToVersion(targetVer, true);
        return;
      }
      updateVersionHighlightNotice();
      redrawAllHighlightLayers();
      var pageNum = Number(comment.page_number);
      var card = pdfState.pageElements[pageNum - 1];
      if (!card || !pdfScrollEl) return;
      selectCommentCard(comment.comment_id, false);
      pdfState.suppressScrollSpyUntil = Date.now() + 650;
      pdfState.currentPage = pageNum;
      updateToolbarPageUI();
      syncCommentPageToVisible(pageNum);

      // Scroll directly to the first highlight rect on that page if available (using bounding rects for exact offset)
      if (Array.isArray(comment.highlight_rects) && comment.highlight_rects.length > 0) {
        var r0 = comment.highlight_rects[0];
        var scrollRect = pdfScrollEl.getBoundingClientRect();
        var cardRect = card.getBoundingClientRect();
        var nextTop = pdfScrollEl.scrollTop + (cardRect.top - scrollRect.top) + Number(r0.y) * cardRect.height - Math.max(60, pdfScrollEl.clientHeight * 0.25);
        pdfScrollEl.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      } else {
        scrollToPdfPage(pageNum, true);
      }
    }

    function handlePdfTextSelection() {
      if (!pdfPagesEl || !highlightFab || panelViewer.hidden || isViewingOlderVersion()) {
        hideHighlightFab();
        return;
      }
      var sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        hideHighlightFab();
        return;
      }
      var text = String(sel.toString() || '').trim();
      if (text.length < 2) {
        hideHighlightFab();
        return;
      }
      var range = sel.getRangeAt(0);
      var startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      var endEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
      if (!startEl || !endEl) {
        hideHighlightFab();
        return;
      }
      var startPageCard = startEl.closest('.pdf-page-card');
      var endPageCard = endEl.closest('.pdf-page-card');
      // Strictly enforce single-page selections
      if (!startPageCard || !endPageCard || startPageCard !== endPageCard || !pdfPagesEl.contains(startPageCard)) {
        hideHighlightFab();
        return;
      }
      var pageNumber = Number(startPageCard.getAttribute('data-page-number'));
      if (!pageNumber || pageNumber < 1) {
        hideHighlightFab();
        return;
      }
      var rects = normalizeRectsForPage(range, startPageCard);
      if (rects.length === 0) {
        hideHighlightFab();
        return;
      }
      var rBound = range.getBoundingClientRect();
      var fabX = Math.max(96, Math.min(window.innerWidth - 96, rBound.left + rBound.width / 2));
      var fabY = Math.max(46, rBound.top - 8);
      pendingSelection = {
        pageNumber: pageNumber,
        selectedText: text.slice(0, 2000),
        rects: rects,
      };
      highlightFab.style.left = fabX + 'px';
      highlightFab.style.top = fabY + 'px';
      highlightFab.hidden = false;
    }

    if (pdfPagesEl) {
      pdfPagesEl.addEventListener('mouseup', function () {
        window.setTimeout(handlePdfTextSelection, 10);
      });
      pdfPagesEl.addEventListener('touchend', function () {
        window.setTimeout(handlePdfTextSelection, 60);
      });
      pdfPagesEl.addEventListener('keyup', function () {
        window.setTimeout(handlePdfTextSelection, 10);
      });
    }
    if (pdfScrollEl) {
      pdfScrollEl.addEventListener('scroll', hideHighlightFab);
    }
    document.addEventListener('mousedown', function (e) {
      if (highlightFab && !highlightFab.hidden && e.target !== highlightFab && !highlightFab.contains(e.target)) {
        if (!pdfPagesEl || !pdfPagesEl.contains(e.target)) {
          hideHighlightFab();
        }
      }
    });

    if (highlightFab) {
      highlightFab.addEventListener('mousedown', function (e) {
        // Prevent browser from collapsing text selection before click fires
        e.preventDefault();
      });
      highlightFab.addEventListener('click', function () {
        if (!pendingSelection) return;
        draftHighlight = {
          pageNumber: pendingSelection.pageNumber,
          selectedText: pendingSelection.selectedText,
          rects: pendingSelection.rects,
        };
        hideHighlightFab();
        try { window.getSelection().removeAllRanges(); } catch (e) {}

        // Open panel / drawer if hidden, switch to Comments tab & expand composer
        setRightPanelOpen(true);
        switchRevPane('comments');
        setComposerExpanded(true, false);

        // Fill & lock Page #
        if (commentPageInput) commentPageInput.value = String(draftHighlight.pageNumber);
        pageLock.locked = true;
        pageLock.reason = 'manual';
        updateLockUI();

        // Show selected text preview above comment box
        if (selectedPreviewBody) selectedPreviewBody.textContent = '“' + draftHighlight.selectedText + '”';
        if (selectedPreviewEl) selectedPreviewEl.hidden = false;

        redrawAllHighlightLayers();
        updatePostButtonState();
        if (commentTextInput) commentTextInput.focus();
      });
    }

    if (selectedClearBtn) {
      selectedClearBtn.addEventListener('click', function () {
        clearDraftHighlight();
        if (!commentTextInput || !commentTextInput.value.trim()) {
          resumePageAutoFill();
        }
      });
    }

    // Cancel collapses the composer box while keeping any typed draft intact
    if (commentClearBtn) {
      commentClearBtn.addEventListener('click', function () {
        hideCommentBoxes();
        setComposerExpanded(false, false);
      });
    }

    function destroyPdfViewer() {
      pdfState.renderToken += 1;
      if (pdfState.doc) {
        try { pdfState.doc.destroy(); } catch (e) {}
      }
      pdfState.doc = null;
      pdfState.totalPages = 0;
      pdfState.currentPage = 1;
      pdfState.pageElements = [];
      pdfState.pageTextLayers = [];
      pdfState.pageHighlightLayers = [];
      pdfState.pageLangLayers = [];
      pdfState.basePageWidths = [];
      pdfState.matches = [];
      pdfState.matchIndex = -1;
      pdfState.searchQuery = '';
      hideHighlightFab();
      clearDraftHighlight();
      selectedCommentId = null;
      if (pdfPagesEl) pdfPagesEl.innerHTML = '';
      if (pdfStatusEl) {
        pdfStatusEl.textContent = 'Loading PDF document…';
        pdfStatusEl.hidden = false;
      }
      if (pdfSearchInput) pdfSearchInput.value = '';
      updateSearchUI();
    }

    function updateToolbarPageUI() {
      if (pdfPageInput) pdfPageInput.value = String(pdfState.currentPage);
      if (pdfPageTotal) pdfPageTotal.textContent = '/ ' + (pdfState.totalPages || '—');
      if (pdfPrevBtn) pdfPrevBtn.disabled = pdfState.currentPage <= 1;
      if (pdfNextBtn) pdfNextBtn.disabled = pdfState.currentPage >= pdfState.totalPages;
      if (pdfZoomLabel) pdfZoomLabel.textContent = Math.round(pdfState.scale * 100) + '%';
      if (pdfFitWidthBtn) pdfFitWidthBtn.classList.toggle('is-active', pdfState.fitMode);
    }

    function updateSearchUI() {
      var total = pdfState.matches.length;
      var hasQuery = Boolean(pdfSearchInput && pdfSearchInput.value.trim().length > 0);
      if (!pdfSearchCount || !pdfSearchPrevBtn || !pdfSearchNextBtn) return;
      pdfSearchCount.hidden = !hasQuery;
      pdfSearchPrevBtn.hidden = !hasQuery;
      pdfSearchNextBtn.hidden = !hasQuery;
      if (!hasQuery) return;
      pdfSearchPrevBtn.disabled = total === 0;
      pdfSearchNextBtn.disabled = total === 0;
      pdfSearchCount.textContent = total === 0 ? '0/0' : String(pdfState.matchIndex + 1) + '/' + String(total);
    }

    function computeFitWidthScale(pageWidth) {
      if (!pdfScrollEl || !pageWidth) return 1;
      // Reserve horizontal padding (32px) + vertical scrollbar (~18px) + card border/safety (12px) so fit-width never overflows horizontally
      var avail = Math.max(220, pdfScrollEl.clientWidth - 62);
      return Math.max(0.45, Math.min(3.0, avail / pageWidth));
    }

    function clearSearchHighlights() {
      pdfState.matches = [];
      pdfState.matchIndex = -1;
      pdfState.pageTextLayers.forEach(function (layer) {
        if (!layer) return;
        layer.querySelectorAll('.pdf-search-hit').forEach(function (span) {
          span.classList.remove('pdf-search-hit', 'is-current');
        });
      });
    }

    function applySearchHighlights(query, scrollToFirst) {
      clearSearchHighlights();
      var q = String(query || '').trim().toLowerCase();
      pdfState.searchQuery = q;
      if (!q) {
        updateSearchUI();
        return;
      }

      pdfState.pageTextLayers.forEach(function (layer, idx) {
        if (!layer) return;
        var spans = layer.querySelectorAll('span');
        spans.forEach(function (span) {
          var txt = (span.textContent || '').toLowerCase();
          if (txt && txt.indexOf(q) !== -1) {
            span.classList.add('pdf-search-hit');
            pdfState.matches.push({ page: idx + 1, el: span });
          }
        });
      });

      if (pdfState.matches.length > 0) {
        pdfState.matchIndex = 0;
        focusSearchMatch(0, scrollToFirst !== false);
      }
      updateSearchUI();
    }

    function focusSearchMatch(index, doScroll) {
      if (pdfState.matches.length === 0) return;
      pdfState.matches.forEach(function (m) { m.el.classList.remove('is-current'); });
      pdfState.matchIndex = (index + pdfState.matches.length) % pdfState.matches.length;
      var target = pdfState.matches[pdfState.matchIndex];
      target.el.classList.add('is-current');
      updateSearchUI();
      if (doScroll) {
        pdfState.suppressScrollSpyUntil = Date.now() + 500;
        target.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        pdfState.currentPage = target.page;
        updateToolbarPageUI();
        syncCommentPageToVisible(target.page);
      }
    }

    function renderAllPages(preservePage) {
      if (!pdfState.doc || !pdfPagesEl || !pdfState.lib) return;
      var token = ++pdfState.renderToken;
      var targetPageAfter = preservePage || pdfState.currentPage || 1;
      var scale = pdfState.scale;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);

      pdfPagesEl.innerHTML = '';
      pdfState.pageElements = [];
      pdfState.pageTextLayers = [];
      pdfState.pageHighlightLayers = [];
      pdfState.pageLangLayers = [];
      updateToolbarPageUI();

      var chain = Promise.resolve();
      for (var p = 1; p <= pdfState.totalPages; p += 1) {
        (function (pageNum) {
          chain = chain.then(function () {
            if (token !== pdfState.renderToken) return null;
            return pdfState.doc.getPage(pageNum).then(function (page) {
              if (token !== pdfState.renderToken) return null;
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

              var langLayerDiv = document.createElement('div');
              langLayerDiv.className = 'pdf-lang-layer';
              card.appendChild(langLayerDiv);

              pdfPagesEl.appendChild(card);
              pdfState.pageElements[pageNum - 1] = card;
              pdfState.pageTextLayers[pageNum - 1] = textLayerDiv;
              pdfState.pageHighlightLayers[pageNum - 1] = hlLayerDiv;
              pdfState.pageLangLayers[pageNum - 1] = langLayerDiv;
              redrawAllHighlightLayers();

              var ctx = canvas.getContext('2d');
              var renderTask = page.render({
                canvasContext: ctx,
                viewport: viewport,
                transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
              });

              var textPromise = page.getTextContent().then(function (textContent) {
                if (token !== pdfState.renderToken) return;
                if (typeof pdfState.lib.TextLayer === 'function') {
                  var tl = new pdfState.lib.TextLayer({
                    textContentSource: textContent,
                    container: textLayerDiv,
                    viewport: viewport,
                  });
                  return tl.render();
                }
              }).catch(function () {});

              return Promise.all([renderTask.promise, textPromise]).then(function () {
                if (token !== pdfState.renderToken) return;
                if (pageNum === 1 && pdfStatusEl) pdfStatusEl.hidden = true;
                if (typeof paintLangUnderlinesForPage === 'function') {
                  paintLangUnderlinesForPage(pageNum);
                }
                if (pendingJumpComment && Number(pendingJumpComment.page_number) === pageNum) {
                  var jumpTarget = pendingJumpComment;
                  pendingJumpComment = null;
                  scrollToCommentHighlight(jumpTarget);
                }
                if (pendingLangJump && Number(pendingLangJump.page_number) === pageNum) {
                  var langTarget = pendingLangJump;
                  pendingLangJump = null;
                  jumpToLanguageIssue(langTarget);
                }
              });
            });
          });
        })(p);
      }

      chain.then(function () {
        if (token !== pdfState.renderToken) return;
        if (pdfState.searchQuery) {
          applySearchHighlights(pdfState.searchQuery, false);
        }
        if (targetPageAfter > 1 && targetPageAfter <= pdfState.totalPages) {
          scrollToPdfPage(targetPageAfter, false);
        } else {
          detectMostVisiblePage();
        }
      }).catch(function () {});
    }

    function fitPdfToWidth(preservePage) {
      if (!pdfState.doc || pdfState.basePageWidths.length === 0) return;
      pdfState.fitMode = true;
      document.body.classList.add('is-fit-width');
      var newScale = computeFitWidthScale(pdfState.basePageWidths[0]);
      if (Math.abs(newScale - pdfState.scale) < 0.01 && pdfState.pageElements.length > 0) {
        updateToolbarPageUI();
        return;
      }
      pdfState.scale = newScale;
      renderAllPages(preservePage ? pdfState.currentPage : 1);
    }

    function scrollToPdfPage(pageNum, flash) {
      var num = Math.max(1, Math.min(pdfState.totalPages || 1, Number(pageNum) || 1));
      var card = pdfState.pageElements[num - 1];
      if (!card || !pdfScrollEl) return;
      pdfState.suppressScrollSpyUntil = Date.now() + 600;
      pdfState.currentPage = num;
      updateToolbarPageUI();
      syncCommentPageToVisible(num);
      var offsetTop = Math.max(0, card.offsetTop - 12);
      pdfScrollEl.scrollTo({ top: offsetTop, behavior: 'smooth' });
      if (flash) {
        card.classList.remove('is-flash');
        void card.offsetWidth;
        card.classList.add('is-flash');
        window.setTimeout(function () { card.classList.remove('is-flash'); }, 1400);
      }
    }

    function detectMostVisiblePage() {
      if (!pdfScrollEl || pdfState.pageElements.length === 0) return;
      if (Date.now() < pdfState.suppressScrollSpyUntil) return;

      var viewTop = pdfScrollEl.scrollTop;
      var viewBottom = viewTop + pdfScrollEl.clientHeight;
      var bestPage = pdfState.currentPage || 1;
      var bestArea = -1;

      for (var i = 0; i < pdfState.pageElements.length; i += 1) {
        var el = pdfState.pageElements[i];
        if (!el) continue;
        var top = el.offsetTop;
        var bottom = top + el.offsetHeight;
        var overlapY = Math.max(0, Math.min(viewBottom, bottom) - Math.max(viewTop, top));
        var area = overlapY * el.offsetWidth;
        if (area > bestArea) {
          bestArea = area;
          bestPage = i + 1;
        }
      }

      if (bestPage !== pdfState.currentPage) {
        pdfState.currentPage = bestPage;
        updateToolbarPageUI();
      }
      syncCommentPageToVisible(bestPage);
    }

    if (pdfScrollEl) {
      pdfScrollEl.addEventListener('scroll', function () {
        if (pdfState.scrollRaf) return;
        pdfState.scrollRaf = window.requestAnimationFrame(function () {
          pdfState.scrollRaf = null;
          detectMostVisiblePage();
        });
      });
    }

    function loadPdfDocument(paperId, versionNum) {
      destroyPdfViewer();
      var safeId = encodeURIComponent(String(paperId));
      var verQ = versionNum ? 'version=' + encodeURIComponent(String(versionNum)) + '&' : '';
      var url = '/papers/' + safeId + '/download?' + verQ + 'view=1';
      if (viewerOpenTab) viewerOpenTab.href = url;
      if (viewerDownload) viewerDownload.href = '/papers/' + safeId + '/download' + (versionNum ? '?version=' + encodeURIComponent(String(versionNum)) : '');
      if (pdfStatusEl) {
        pdfStatusEl.textContent = versionNum ? 'Loading PDF v' + String(versionNum) + '…' : 'Loading PDF document…';
        pdfStatusEl.hidden = false;
      }

      loadPdfJs()
        .then(function (lib) {
          pdfState.lib = lib;
          return fetch(url, { credentials: 'same-origin' }).then(function (res) {
            if (!res.ok) throw new Error('Unable to fetch PDF (' + res.status + ')');
            return res.arrayBuffer();
          });
        })
        .then(function (buffer) {
          return pdfState.lib.getDocument({ data: buffer }).promise;
        })
        .then(function (doc) {
          pdfState.doc = doc;
          pdfState.totalPages = doc.numPages;
          pdfState.currentPage = 1;
          if (pdfPageInput) pdfPageInput.max = String(doc.numPages);
          if (commentPageInput) commentPageInput.max = String(doc.numPages);
          syncCommentPageToVisible(1);
          updateLockUI();

          return doc.getPage(1).then(function (p1) {
            var vp1 = p1.getViewport({ scale: 1 });
            pdfState.basePageWidths = [vp1.width];
            pdfState.fitMode = true;
            document.body.classList.add('is-fit-width');
            pdfState.scale = computeFitWidthScale(vp1.width);
            renderAllPages(pendingJumpComment && pendingJumpComment.page_number ? Number(pendingJumpComment.page_number) : 1);
          });
        })
        .catch(function (err) {
          if (pdfStatusEl) {
            pdfStatusEl.textContent = 'Failed to load PDF viewer: ' + (err && err.message ? err.message : 'Please try downloading or opening in a new tab.');
            pdfStatusEl.hidden = false;
          }
        });
    }

    // PDF Toolbar Controls
    if (pdfPrevBtn) {
      pdfPrevBtn.addEventListener('click', function () {
        if (pdfState.currentPage > 1) scrollToPdfPage(pdfState.currentPage - 1, false);
      });
    }
    if (pdfNextBtn) {
      pdfNextBtn.addEventListener('click', function () {
        if (pdfState.currentPage < pdfState.totalPages) scrollToPdfPage(pdfState.currentPage + 1, false);
      });
    }
    if (pdfPageInput) {
      pdfPageInput.addEventListener('change', function () {
        var n = parseInt(pdfPageInput.value, 10);
        if (isNaN(n)) n = pdfState.currentPage;
        scrollToPdfPage(n, true);
      });
      pdfPageInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          pdfPageInput.blur();
        }
      });
    }
    if (pdfZoomOutBtn) {
      pdfZoomOutBtn.addEventListener('click', function () {
        if (!pdfState.doc) return;
        pdfState.fitMode = false;
        document.body.classList.remove('is-fit-width');
        pdfState.scale = Math.max(0.45, Math.round((pdfState.scale - 0.15) * 100) / 100);
        renderAllPages(pdfState.currentPage);
      });
    }
    if (pdfZoomInBtn) {
      pdfZoomInBtn.addEventListener('click', function () {
        if (!pdfState.doc) return;
        pdfState.fitMode = false;
        document.body.classList.remove('is-fit-width');
        pdfState.scale = Math.min(3.0, Math.round((pdfState.scale + 0.15) * 100) / 100);
        renderAllPages(pdfState.currentPage);
      });
    }
    if (pdfFitWidthBtn) {
      pdfFitWidthBtn.addEventListener('click', function () {
        fitPdfToWidth(true);
      });
    }

    var searchDebounce = null;
    if (pdfSearchInput) {
      pdfSearchInput.addEventListener('input', function () {
        if (searchDebounce) window.clearTimeout(searchDebounce);
        searchDebounce = window.setTimeout(function () {
          applySearchHighlights(pdfSearchInput.value, true);
        }, 180);
      });
      pdfSearchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (pdfState.matches.length === 0) {
            applySearchHighlights(pdfSearchInput.value, true);
          } else {
            focusSearchMatch(pdfState.matchIndex + (e.shiftKey ? -1 : 1), true);
          }
        }
      });
    }
    if (pdfSearchPrevBtn) {
      pdfSearchPrevBtn.addEventListener('click', function () {
        focusSearchMatch(pdfState.matchIndex - 1, true);
      });
    }
    if (pdfSearchNextBtn) {
      pdfSearchNextBtn.addEventListener('click', function () {
        focusSearchMatch(pdfState.matchIndex + 1, true);
      });
    }

    // Refit on window resize when in fit-to-width mode, and sync slide-over drawer breakpoint (1100px)
    var resizeTimer = null;
    var lastWasDrawer = window.innerWidth < 1100;
    window.addEventListener('resize', function () {
      if (!panelViewer || panelViewer.hidden) return;
      var nowDrawer = window.innerWidth < 1100;
      if (nowDrawer !== lastWasDrawer) {
        lastWasDrawer = nowDrawer;
        setRightPanelOpen(!nowDrawer && !(workspaceGrid && workspaceGrid.classList.contains('is-panel-collapsed')));
      }
      if (!pdfState.doc || !pdfState.fitMode) return;
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        fitPdfToWidth(true);
      }, 220);
    });

    // -----------------------------------------------------------------------
    // Workspace Panel Toggles: Collapsible Right Column / Drawer (<1100px) & Focus Mode
    // -----------------------------------------------------------------------
    var currentReviewerUserKey = 'anon';
    var workspaceGrid = document.getElementById('review-workspace-grid');
    var togglePanelBtn = document.getElementById('toggle-panel-btn');
    var reopenPanelBtn = document.getElementById('reopen-panel-btn');
    var drawerBackdrop = document.getElementById('review-drawer-backdrop');
    var toggleFocusBtn = document.getElementById('toggle-focus-btn');
    var focusExitPill = document.getElementById('focus-exit-pill');

    function isDrawerViewport() {
      return window.innerWidth < 1100;
    }

    var fitPanelTimer = null;
    function setRightPanelOpen(open, instant) {
      if (!workspaceGrid) return;
      if (fitPanelTimer) {
        window.clearTimeout(fitPanelTimer);
        fitPanelTimer = null;
      }
      var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (isDrawerViewport()) {
        workspaceGrid.classList.remove('is-panel-collapsed');
        workspaceGrid.classList.remove('has-panel-reserve');
        workspaceGrid.classList.toggle('is-drawer-open', open);
        if (drawerBackdrop) drawerBackdrop.hidden = !open;
      } else {
        workspaceGrid.classList.remove('is-drawer-open');
        if (drawerBackdrop) drawerBackdrop.hidden = true;
        workspaceGrid.classList.toggle('is-panel-collapsed', !open);
        if (instant || reduced) {
          workspaceGrid.classList.toggle('has-panel-reserve', open);
          if (pdfState.doc && pdfState.fitMode) {
            fitPdfToWidth(true);
          }
        } else {
          // Reserve space & refit PDF only after the 240ms GPU slide finishes to avoid 60fps layout thrash
          fitPanelTimer = window.setTimeout(function () {
            fitPanelTimer = null;
            if (!workspaceGrid || isDrawerViewport()) return;
            workspaceGrid.classList.toggle('has-panel-reserve', open);
            if (pdfState.doc && pdfState.fitMode) {
              fitPdfToWidth(true);
            }
          }, 250);
        }
      }
      if (reopenPanelBtn) {
        reopenPanelBtn.setAttribute('aria-hidden', open ? 'true' : 'false');
        reopenPanelBtn.setAttribute('tabindex', open ? '-1' : '0');
      }
      if (togglePanelBtn) {
        togglePanelBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        togglePanelBtn.title = open ? 'Collapse panel' : 'Expand panel';
      }
    }

    function setFocusMode(enabled) {
      document.body.classList.toggle('is-focus-mode', enabled);
      if (toggleFocusBtn) toggleFocusBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      if (enabled && isDrawerViewport() && workspaceGrid) {
        workspaceGrid.classList.remove('is-drawer-open');
        if (drawerBackdrop) drawerBackdrop.hidden = true;
      }
      if (pdfState.doc && pdfState.fitMode) {
        window.setTimeout(function () { fitPdfToWidth(true); }, 40);
        window.setTimeout(function () { fitPdfToWidth(true); }, 260);
      }
    }

    if (togglePanelBtn) {
      togglePanelBtn.addEventListener('click', function () {
        if (isDrawerViewport()) {
          setRightPanelOpen(!workspaceGrid.classList.contains('is-drawer-open'));
        } else {
          setRightPanelOpen(workspaceGrid.classList.contains('is-panel-collapsed'));
        }
      });
    }
    if (reopenPanelBtn) {
      reopenPanelBtn.addEventListener('click', function () {
        setRightPanelOpen(true);
      });
    }
    if (drawerBackdrop) {
      drawerBackdrop.addEventListener('click', function () {
        if (isDrawerViewport()) setRightPanelOpen(false);
      });
    }
    if (toggleFocusBtn) {
      toggleFocusBtn.addEventListener('click', function () {
        setFocusMode(!document.body.classList.contains('is-focus-mode'));
      });
    }
    if (focusExitPill) {
      focusExitPill.addEventListener('click', function () {
        setFocusMode(false);
      });
    }

    // -----------------------------------------------------------------------
    // Comments Panel, Version Selector Dot & Toolbar Highlights Notice
    // -----------------------------------------------------------------------
    var activePaper = null;
    var activeViewerVersion = null;
    var latestPaperVersion = 1;
    var highlightsVisible = true;
    var activeCommentVerFilter = 'this';
    var pendingJumpComment = null;
    var allPaperCommentsCache = [];
    var activeRowCountSpan = null;
    var activeRowCountBtn = null;
    var sideRow3El = document.getElementById('rev-side-row3');
    var verWrapEl = document.getElementById('rev-ver-wrap');
    var viewerVersionSel = document.getElementById('rev-viewer-version-select');
    var verUnseenDot = document.getElementById('rev-ver-unseen-dot');
    var oldVersionNoticeEl = document.getElementById('rev-old-version-notice');
    var goLatestBtn = document.getElementById('rev-go-latest-btn');
    var hlMenuWrap = document.getElementById('rev-hl-menu-wrap');
    var hlNoticeBtn = document.getElementById('rev-version-hl-btn');
    var hlMenuEl = document.getElementById('rev-hl-menu');
    var hlSepEl = document.getElementById('pdfjs-hl-sep');
    var viewerBackBtn = document.getElementById('rev-viewer-back');
    var tabCommentsLabel = document.getElementById('rev-tab-comments-label');
    var verChipsEl = document.getElementById('rev-comment-ver-chips');
    var verNoteEl = document.getElementById('rev-comments-ver-note');
    var versionsHistoryListEl = document.getElementById('versions-history-list');
    var finalApproveBtn = document.getElementById('rev-final-approve-btn');
    var approveStateTextEl = document.getElementById('rev-approve-state-text');
    var viewPublishedLinkEl = document.getElementById('rev-view-published-link');
    var sendbackNoticeEl = document.getElementById('rev-sendback-notice');
    var sendbackTextEl = document.getElementById('rev-sendback-text');
    var finalApproveModal = document.getElementById('final-approve-modal');
    var closeFinalApproveBtn = document.getElementById('close-final-approve-btn');
    var cancelFinalApproveBtn = document.getElementById('cancel-final-approve-btn');
    var confirmFinalApproveBtn = document.getElementById('confirm-final-approve-btn');
    var finalApproveErrEl = document.getElementById('final-approve-error');
    var faPaperTitleEl = document.getElementById('fa-modal-paper-title');
    var faVersionEl = document.getElementById('fa-modal-version');
    var faCommentsEl = document.getElementById('fa-modal-comments');
    var commentsCacheReady = false;

    function syncFinalApproveState() {
      if (!finalApproveBtn || !approveStateTextEl) return;
      if (!activePaper) {
        finalApproveBtn.disabled = true;
        finalApproveBtn.hidden = false;
        if (viewPublishedLinkEl) viewPublishedLinkEl.hidden = true;
        if (sendbackNoticeEl) sendbackNoticeEl.hidden = true;
        return;
      }

      var status = String(activePaper.current_status || 'under_review');
      var sendbackNote = String(activePaper.editor_sendback_note || '').trim();
      if (sendbackNoticeEl && sendbackTextEl) {
        if (sendbackNote && status !== 'ready_to_publish' && status !== 'published') {
          sendbackTextEl.textContent = sendbackNote;
          sendbackNoticeEl.hidden = false;
        } else {
          sendbackNoticeEl.hidden = true;
        }
      }

      if (viewPublishedLinkEl) {
        if (status === 'published') {
          viewPublishedLinkEl.href = '/published/' + encodeURIComponent(String(activePaper.paper_id));
          viewPublishedLinkEl.hidden = false;
        } else {
          viewPublishedLinkEl.hidden = true;
        }
      }

      if (status === 'published') {
        finalApproveBtn.hidden = true;
        finalApproveBtn.disabled = true;
        approveStateTextEl.textContent = 'Published (v' + String(activePaper.approved_version || latestPaperVersion || 1) + ')';
        approveStateTextEl.className = 'rev-approve-bar__state is-ready';
        return;
      }
      if (status === 'ready_to_publish') {
        finalApproveBtn.hidden = false;
        finalApproveBtn.disabled = true;
        finalApproveBtn.textContent = 'Approved';
        finalApproveBtn.title = 'Already approved and Ready to Publish';
        approveStateTextEl.textContent = 'Ready to Publish · Managing Editor notified';
        approveStateTextEl.className = 'rev-approve-bar__state is-ready';
        return;
      }
      if (status === 'rejected') {
        finalApproveBtn.hidden = false;
        finalApproveBtn.disabled = true;
        finalApproveBtn.textContent = 'Final Approve';
        approveStateTextEl.textContent = 'Manuscript rejected';
        approveStateTextEl.className = 'rev-approve-bar__state';
        return;
      }

      finalApproveBtn.hidden = false;
      finalApproveBtn.textContent = 'Final Approve';

      var viewingV = Number(activeViewerVersion) || 1;
      var latestV = Number(latestPaperVersion) || 1;
      var onLatest = viewingV === latestV;
      var unresolvedCount = commentsCacheReady
        ? allPaperCommentsCache.filter(function (c) { return c.status !== 'resolved'; }).length
        : (Number(activePaper.unresolved_comment_count) || 0);

      if (!commentsCacheReady) {
        finalApproveBtn.disabled = true;
        finalApproveBtn.title = 'Checking comment status...';
        approveStateTextEl.textContent = 'Checking comments...';
        approveStateTextEl.className = 'rev-approve-bar__state';
        return;
      }

      if (!onLatest) {
        finalApproveBtn.disabled = true;
        finalApproveBtn.title = 'Switch to the latest version (Version ' + latestV + ') to finalize approval.';
        approveStateTextEl.textContent = 'Switch to Version ' + latestV + ' (Latest) to approve';
        approveStateTextEl.className = 'rev-approve-bar__state';
        return;
      }

      if (unresolvedCount > 0) {
        finalApproveBtn.disabled = true;
        finalApproveBtn.title = 'Resolve all ' + unresolvedCount + ' open/addressed comment' + (unresolvedCount === 1 ? '' : 's') + ' before final approval.';
        approveStateTextEl.textContent = unresolvedCount + ' unresolved comment' + (unresolvedCount === 1 ? '' : 's') + ' remaining';
        approveStateTextEl.className = 'rev-approve-bar__state';
        return;
      }

      finalApproveBtn.disabled = false;
      finalApproveBtn.title = 'Approve Version ' + latestV + ' as Ready to Publish';
      approveStateTextEl.textContent = 'Version ' + latestV + ' eligible for Final Approval';
      approveStateTextEl.className = 'rev-approve-bar__state is-eligible';
    }

    function closeFinalApproveModal() {
      if (finalApproveModal) finalApproveModal.hidden = true;
      if (finalApproveErrEl) finalApproveErrEl.hidden = true;
    }

    function openFinalApproveModal() {
      if (!activePaper || !finalApproveModal) return;
      if (finalApproveErrEl) finalApproveErrEl.hidden = true;
      if (faPaperTitleEl) faPaperTitleEl.textContent = activePaper.title || 'Manuscript #' + activePaper.paper_id;
      var latestV = Number(latestPaperVersion) || Number(activePaper.current_version) || 1;
      if (faVersionEl) faVersionEl.textContent = 'Version ' + String(latestV) + ' (Latest)';
      var resolvedCnt = allPaperCommentsCache.filter(function (c) { return c.status === 'resolved'; }).length;
      if (faCommentsEl) {
        faCommentsEl.textContent = resolvedCnt > 0
          ? 'All ' + resolvedCnt + ' comment' + (resolvedCnt === 1 ? '' : 's') + ' resolved'
          : 'No open issues remaining';
      }
      if (confirmFinalApproveBtn) {
        confirmFinalApproveBtn.disabled = false;
        confirmFinalApproveBtn.textContent = 'Confirm Final Approve';
      }
      finalApproveModal.hidden = false;
    }

    if (finalApproveBtn) {
      finalApproveBtn.addEventListener('click', openFinalApproveModal);
    }
    if (closeFinalApproveBtn) closeFinalApproveBtn.addEventListener('click', closeFinalApproveModal);
    if (cancelFinalApproveBtn) cancelFinalApproveBtn.addEventListener('click', closeFinalApproveModal);
    if (finalApproveModal) {
      finalApproveModal.addEventListener('click', function (e) {
        if (e.target === finalApproveModal) closeFinalApproveModal();
      });
    }
    if (confirmFinalApproveBtn) {
      confirmFinalApproveBtn.addEventListener('click', function () {
        if (!activePaper) return;
        if (finalApproveErrEl) finalApproveErrEl.hidden = true;
        confirmFinalApproveBtn.disabled = true;
        confirmFinalApproveBtn.textContent = 'Approving...';
        var approveVer = Number(activeViewerVersion) || Number(latestPaperVersion) || 1;

        fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/final-approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ version: approveVer }),
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            if (!res.ok) {
              if (finalApproveErrEl) {
                var txt = finalApproveErrEl.querySelector('.alert__text');
                if (txt) txt.textContent = (res.d && res.d.error) || 'Final approval failed.';
                finalApproveErrEl.hidden = false;
              }
              return;
            }
            activePaper.current_status = 'ready_to_publish';
            activePaper.approved_version = approveVer;
            activePaper.editor_sendback_note = '';
            closeFinalApproveModal();
            syncFinalApproveState();
            showCommentBox(commentOkEl, (res.d && res.d.message) || 'Approved and Managing Editor notified.');
            renderAssignedPapers();
          })
          .catch(function () {
            if (finalApproveErrEl) {
              var txt = finalApproveErrEl.querySelector('.alert__text');
              if (txt) txt.textContent = 'Network error while finalizing approval.';
              finalApproveErrEl.hidden = false;
            }
          })
          .finally(function () {
            confirmFinalApproveBtn.disabled = false;
            confirmFinalApproveBtn.textContent = 'Confirm Final Approve';
          });
      });
    }

    function isViewingOlderVersion() {
      return Boolean(activePaper && Number(latestPaperVersion) > 1 && Number(activeViewerVersion) < Number(latestPaperVersion));
    }

    function closeHlMenu() {
      if (hlMenuEl) hlMenuEl.hidden = true;
      if (hlNoticeBtn) hlNoticeBtn.setAttribute('aria-expanded', 'false');
    }

    function closeAllCommentMoreMenus() {
      document.querySelectorAll('.comment-more-menu').forEach(function (m) { m.hidden = true; });
      document.querySelectorAll('.comment-more-btn').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    }

    function syncReadOnlyVersionState() {
      var older = isViewingOlderVersion();
      if (oldVersionNoticeEl) {
        oldVersionNoticeEl.hidden = !older;
      }
      if (older) {
        hideHighlightFab();
        clearDraftHighlight();
        setComposerExpanded(false, false);
        if (composerCollapsedBtn) {
          composerCollapsedBtn.hidden = false;
          composerCollapsedBtn.disabled = true;
          composerCollapsedBtn.setAttribute('aria-disabled', 'true');
        }
        if (commentForm) commentForm.hidden = true;
      } else {
        if (composerCollapsedBtn) {
          composerCollapsedBtn.disabled = false;
          composerCollapsedBtn.removeAttribute('aria-disabled');
          if (!commentForm || commentForm.hidden) {
            composerCollapsedBtn.hidden = false;
          }
        }
      }
      updateCollapsedComposerLabel();
    }

    function switchViewerToVersion(nextV, reloadPdf) {
      if (!activePaper) return;
      var targetV = Number(nextV) || Number(activePaper.current_version) || 1;
      activeViewerVersion = targetV;
      if (latestPaperVersion > 1 && targetV === latestPaperVersion) {
        markLatestVersionOpened(latestPaperVersion);
      }
      if (viewerVersionSel) {
        viewerVersionSel.value = String(targetV);
        syncCustomSelect(viewerVersionSel);
      }
      syncReadOnlyVersionState();
      updateVersionHighlightNotice();
      updateCommentFilterChipCounts();
      updateCommentsVerNote();
      if (typeof renderVersionsHistoryList === 'function') renderVersionsHistoryList();
      if (typeof renderLanguageTab === 'function') renderLanguageTab();
      syncFinalApproveState();
      if (activeCommentVerFilter === 'this') {
        loadPaperComments(activePaper.paper_id);
      }
      if (reloadPdf !== false) {
        loadPdfDocument(activePaper.paper_id, targetV);
      }
    }

    initCustomSelect(viewerVersionSel, {
      grow: true,
      triggerFormatter: function (opt) {
        var vNum = Number(opt.value) || 1;
        return 'Version ' + vNum + (vNum === latestPaperVersion ? ' (Latest)' : '');
      },
      menuFormatter: function (opt) {
        var vNum = Number(opt.value) || 1;
        return 'Version ' + vNum + (vNum === latestPaperVersion ? ' (Latest)' : '');
      },
    });

    function getSeenToastKey(paperId, ver) {
      return 'cs_rev_toast_' + String(currentReviewerUserKey) + '_' + String(paperId) + '_v' + String(ver);
    }

    function getOpenedVerKey(paperId, ver) {
      return 'cs_rev_opened_' + String(currentReviewerUserKey) + '_' + String(paperId) + '_v' + String(ver);
    }

    function readStorageFlag(key) {
      try {
        return window.localStorage.getItem(key) === '1';
      } catch (e) {
        return false;
      }
    }

    function writeStorageFlag(key) {
      try {
        window.localStorage.setItem(key, '1');
      } catch (e) {}
    }

    function markLatestVersionOpened(ver) {
      if (!activePaper || !ver || ver <= 1) return;
      writeStorageFlag(getOpenedVerKey(activePaper.paper_id, ver));
      if (verUnseenDot) verUnseenDot.hidden = true;
    }

    function updateVersionHighlightNotice() {
      if (!hlNoticeBtn || !hlMenuWrap || !hlMenuEl || !activePaper) return;
      var viewingVer = Number(activeViewerVersion) || Number(activePaper.current_version) || 1;
      var hlByVer = {};
      allPaperCommentsCache.forEach(function (c) {
        var cv = Number(c.paper_version) || 1;
        if (Array.isArray(c.highlight_rects) && c.highlight_rects.length > 0) {
          hlByVer[cv] = (hlByVer[cv] || 0) + 1;
        }
      });
      var versDesc = Object.keys(hlByVer).map(Number).sort(function (a, b) { return b - a; });
      if (versDesc.length === 0) {
        hlMenuWrap.hidden = true;
        closeHlMenu();
        if (hlSepEl) hlSepEl.hidden = true;
        return;
      }

      var prevVers = versDesc.filter(function (v) { return v < Number(latestPaperVersion); });
      var prevTotal = prevVers.reduce(function (sum, v) { return sum + (hlByVer[v] || 0); }, 0);
      var currentCount = hlByVer[viewingVer] || 0;

      hlNoticeBtn.innerHTML = '';
      var labelSpan = document.createElement('span');
      if (prevTotal > 0) {
        labelSpan.textContent = 'Previous highlights (' + String(prevTotal) + ')';
      } else {
        labelSpan.textContent = (highlightsVisible ? 'Hide' : 'Show') + ' highlights (' + String(currentCount) + ')';
      }
      var caretSpan = document.createElement('span');
      caretSpan.setAttribute('aria-hidden', 'true');
      caretSpan.textContent = '\u25be';
      hlNoticeBtn.appendChild(labelSpan);
      hlNoticeBtn.appendChild(caretSpan);
      hlNoticeBtn.classList.toggle('is-hl-on', highlightsVisible && currentCount > 0);

      hlMenuEl.innerHTML = '';
      if (currentCount > 0) {
        var toggleItem = document.createElement('button');
        toggleItem.type = 'button';
        toggleItem.className = 'pdfjs-hl-menu__item' + (highlightsVisible ? ' is-active' : '');
        toggleItem.setAttribute('role', 'menuitem');
        var tLeft = document.createElement('span');
        tLeft.textContent = highlightsVisible
          ? 'Hide highlights on v' + String(viewingVer)
          : 'Show highlights on v' + String(viewingVer);
        var tCnt = document.createElement('span');
        tCnt.className = 'pdfjs-hl-menu__count';
        tCnt.textContent = String(currentCount);
        toggleItem.appendChild(tLeft);
        toggleItem.appendChild(tCnt);
        toggleItem.addEventListener('click', function () {
          highlightsVisible = !highlightsVisible;
          closeHlMenu();
          updateVersionHighlightNotice();
          redrawAllHighlightLayers();
        });
        hlMenuEl.appendChild(toggleItem);

        if (versDesc.some(function (v) { return v !== viewingVer; })) {
          var divEl = document.createElement('div');
          divEl.className = 'pdfjs-hl-menu__divider';
          hlMenuEl.appendChild(divEl);
        }
      }

      versDesc.forEach(function (vNum) {
        if (vNum === viewingVer && currentCount > 0) return;
        var itemBtn = document.createElement('button');
        itemBtn.type = 'button';
        itemBtn.className = 'pdfjs-hl-menu__item' + (vNum === viewingVer ? ' is-active' : '');
        itemBtn.setAttribute('role', 'menuitem');
        var left = document.createElement('span');
        left.textContent = 'View v' + String(vNum) + (vNum === Number(latestPaperVersion) ? ' (latest)' : '') + ' highlights';
        var cntEl = document.createElement('span');
        cntEl.className = 'pdfjs-hl-menu__count';
        cntEl.textContent = String(hlByVer[vNum]);
        itemBtn.appendChild(left);
        itemBtn.appendChild(cntEl);
        itemBtn.addEventListener('click', function () {
          highlightsVisible = true;
          closeHlMenu();
          switchViewerToVersion(vNum, true);
        });
        hlMenuEl.appendChild(itemBtn);
      });

      hlMenuWrap.hidden = false;
      if (hlSepEl) hlSepEl.hidden = false;
    }

    if (hlNoticeBtn) {
      hlNoticeBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!hlMenuEl) return;
        var nextOpen = hlMenuEl.hidden;
        if (nextOpen) {
          var rect = hlNoticeBtn.getBoundingClientRect();
          hlMenuEl.style.left = Math.max(8, Math.min(window.innerWidth - 230, rect.left)) + 'px';
          hlMenuEl.style.top = (rect.bottom + 6) + 'px';
        }
        hlMenuEl.hidden = !nextOpen;
        hlNoticeBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });
    }
    document.addEventListener('click', function (e) {
      if (hlMenuWrap && hlMenuEl && !hlMenuEl.hidden && !hlMenuWrap.contains(e.target)) {
        closeHlMenu();
      }
      if (!e.target || !e.target.closest || !e.target.closest('.comment-more-wrap')) {
        closeAllCommentMoreMenus();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeHlMenu();
        closeAllCommentMoreMenus();
      }
    });

    function updateCommentsVerNote() {
      if (!verNoteEl) return;
      verNoteEl.hidden = true;
    }

    function updateCommentFilterChipCounts() {
      if (!verChipsEl) return;
      var viewingV = Number(activeViewerVersion) || Number(latestPaperVersion) || 1;
      var latestV = Number(latestPaperVersion) || 1;
      var thisCnt = 0;
      var openCnt = 0;
      allPaperCommentsCache.forEach(function (c) {
        var cv = Number(c.paper_version) || 1;
        if (cv === viewingV) thisCnt += 1;
        if (cv < latestV && c.status !== 'resolved') openCnt += 1;
      });
      var allCnt = allPaperCommentsCache.length;

      verChipsEl.querySelectorAll('.rev-chip').forEach(function (b) {
        var chipKey = b.getAttribute('data-ver-chip');
        if (chipKey === 'this') b.textContent = 'On this version (' + thisCnt + ')';
        else if (chipKey === 'unresolved') b.textContent = 'Still open (' + openCnt + ')';
        else if (chipKey === 'all') b.textContent = 'All (' + allCnt + ')';
      });
    }

    function syncCommentFilterControlsUI() {
      if (verChipsEl) {
        verChipsEl.querySelectorAll('.rev-chip').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-ver-chip') === activeCommentVerFilter);
        });
      }
      updateCommentFilterChipCounts();
    }

    function renderCommentVersionChips() {
      if (verChipsEl) {
        verChipsEl.querySelectorAll('.rev-chip').forEach(function (btn) {
          if (btn.getAttribute('data-bound') === '1') return;
          btn.setAttribute('data-bound', '1');
          btn.addEventListener('click', function () {
            activeCommentVerFilter = btn.getAttribute('data-ver-chip') || 'this';
            syncCommentFilterControlsUI();
            if (activePaper) loadPaperComments(activePaper.paper_id);
          });
        });
      }
      syncCommentFilterControlsUI();
    }

    if (viewerVersionSel) {
      viewerVersionSel.addEventListener('change', function () {
        if (!activePaper) return;
        var nextV = Number(viewerVersionSel.value) || Number(activePaper.current_version) || 1;
        switchViewerToVersion(nextV, true);
      });
    }

    if (goLatestBtn) {
      goLatestBtn.addEventListener('click', function () {
        if (!activePaper) return;
        switchViewerToVersion(latestPaperVersion || Number(activePaper.current_version) || 1, true);
      });
    }
    var viewerTitleEl = document.getElementById('rev-viewer-title');
    var viewerMetaEl = document.getElementById('rev-viewer-meta');
    var viewerOpenTab = document.getElementById('rev-viewer-open-tab');
    var viewerDownload = document.getElementById('rev-viewer-download');
    var viewerSummarize = document.getElementById('rev-viewer-summarize');
    var commentForm = document.getElementById('rev-comment-form');
    var commentListEl = document.getElementById('rev-comments-list');
    var commentOkEl = document.getElementById('rev-comment-success');
    var commentErrEl = document.getElementById('rev-comment-error');
    var commentSubmitBtn = document.getElementById('rev-comment-submit');

    function showCommentBox(el, msg) {
      if (!el) return;
      var t = el.querySelector('.alert__text');
      if (t) t.textContent = msg;
      el.hidden = false;
    }

    function hideCommentBoxes() {
      if (commentOkEl) commentOkEl.hidden = true;
      if (commentErrEl) commentErrEl.hidden = true;
    }

    function updateActiveRowCount(delta) {
      if (!activePaper) return;
      var next = Math.max(0, (Number(activePaper.comment_count) || 0) + delta);
      activePaper.comment_count = next;
      if (activeRowCountSpan) activeRowCountSpan.textContent = String(next);
      if (activeRowCountBtn) activeRowCountBtn.classList.toggle('has-comments', next > 0);
    }

    function renderComments(comments) {
      currentComments = Array.isArray(comments) ? comments.slice() : [];
      redrawAllHighlightLayers();
      updateCommentsVerNote();
      if (!commentListEl) return;
      commentListEl.innerHTML = '';
      if (currentComments.length === 0) {
        var emptyP = document.createElement('p');
        emptyP.style.fontSize = '0.84rem';
        emptyP.style.color = 'var(--text-muted)';
        emptyP.style.textAlign = 'center';
        emptyP.style.margin = '28px 8px';
        emptyP.style.lineHeight = '1.5';
        if (activeCommentVerFilter === 'unresolved') {
          emptyP.textContent =
            'No open comments from earlier versions. Switch to "On this version" or "All" to view other comments.';
        } else if (activeCommentVerFilter === 'all') {
          emptyP.textContent = isViewingOlderVersion()
            ? 'No comments on this manuscript yet. Switch to the latest version to highlight text or write a comment.'
            : 'No comments yet. Select text in the PDF to highlight or click the comment box below to write one.';
        } else {
          emptyP.textContent = isViewingOlderVersion()
            ? 'No comments on Version ' + String(activeViewerVersion) + '. Switch to "All" to view all comments, or switch to the latest version to add new ones.'
            : 'No comments on Version ' + String(activeViewerVersion) + ' yet. Select text in the PDF or click the comment box below to add one.';
        }
        commentListEl.appendChild(emptyP);
        return;
      }

      // Sort comments by page number ascending (null/general placed last)
      var sorted = currentComments.slice().sort(function (a, b) {
        var pa = a.page_number ? Number(a.page_number) : Number.MAX_SAFE_INTEGER;
        var pb = b.page_number ? Number(b.page_number) : Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      });

      var STATUS_LABELS_REV = { open: 'Open', addressed: 'Addressed', resolved: 'Resolved' };

      sorted.forEach(function (c) {
        var card = document.createElement('div');
        var catLower = String(c.category || '').toLowerCase();
        card.className = 'comment-card';
        card.setAttribute('data-comment-id', String(c.comment_id));
        if (String(c.comment_id) === String(selectedCommentId)) {
          card.classList.add('is-selected');
        }
        if (c.page_number) {
          card.classList.add('comment-card--clickable');
          card.title = 'Click to jump to Page ' + String(c.page_number);
          card.addEventListener('click', function () {
            scrollToCommentHighlight(c);
          });
        }
        if (catLower.indexOf('revision') !== -1) card.classList.add('comment-card--revision');
        else if (catLower.indexOf('strength') !== -1) card.classList.add('comment-card--strength');

        // Top line: page number, version, and ONE status badge
        var top = document.createElement('div');
        top.className = 'comment-card__top';

        var badges = document.createElement('div');
        badges.className = 'comment-card__badges';
        var pg = document.createElement('span');
        pg.className = 'comment-chip comment-chip--page';
        pg.textContent = c.page_number ? 'Page ' + String(c.page_number) : 'All Pages';
        badges.appendChild(pg);

        if (c.paper_version) {
          var vChip = document.createElement('span');
          vChip.className = 'comment-chip comment-ver-chip';
          vChip.textContent = 'v' + String(c.paper_version);
          badges.appendChild(vChip);
        }

        var stKey = STATUS_LABELS_REV[c.status] ? c.status : 'open';
        var stChip = document.createElement('span');
        stChip.className = 'comment-status-badge comment-status-badge--' + stKey;
        stChip.textContent = stKey === 'resolved' && c.resolved_in_version
          ? 'Resolved in v' + String(c.resolved_in_version)
          : STATUS_LABELS_REV[stKey];

        top.appendChild(badges);
        top.appendChild(stChip);
        card.appendChild(top);

        // Reviewer name, type (Highlight) & category as clean plain text
        var subLine = document.createElement('p');
        subLine.className = 'comment-card__sub';
        var authorStrong = document.createElement('strong');
        authorStrong.textContent = c.author_label || 'Peer Reviewer';
        subLine.appendChild(authorStrong);
        var parts = [];
        if (Array.isArray(c.highlight_rects) && c.highlight_rects.length > 0) {
          parts.push('Highlight');
        }
        if (c.category) {
          parts.push(c.category);
        }
        if (parts.length > 0) {
          subLine.appendChild(document.createTextNode(' · ' + parts.join(' · ')));
        }
        card.appendChild(subLine);

        if (c.selected_text) {
          var quote = document.createElement('blockquote');
          quote.className = 'comment-quote';
          quote.textContent = '“' + c.selected_text + '”';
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
          rLbl.textContent = 'Author Response';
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
          fLbl.textContent = 'Follow-Up Note';
          var fTxt = document.createElement('span');
          fTxt.textContent = c.followup_note;
          fuBox.appendChild(fLbl);
          fuBox.appendChild(fTxt);
          card.appendChild(fuBox);
        }

        // Single toggle button: "Mark as resolved" or "Reopen"
        if (activePaper) {
          var statusActions = document.createElement('div');
          statusActions.className = 'comment-status-actions';
          statusActions.addEventListener('click', function (e) { e.stopPropagation(); });

          var toggleStatusBtn = document.createElement('button');
          toggleStatusBtn.type = 'button';
          if (stKey === 'resolved') {
            toggleStatusBtn.className = 'btn btn--outline-navy btn--xs';
            toggleStatusBtn.textContent = 'Reopen';
            toggleStatusBtn.addEventListener('click', function () {
              updateCommentStatus(activePaper.paper_id, c.comment_id, 'open', '');
            });
          } else {
            toggleStatusBtn.className = 'btn btn--outline-blue btn--xs';
            toggleStatusBtn.textContent = 'Mark as resolved';
            toggleStatusBtn.addEventListener('click', function () {
              updateCommentStatus(activePaper.paper_id, c.comment_id, 'resolved', '');
            });
          }
          statusActions.appendChild(toggleStatusBtn);
          card.appendChild(statusActions);
        }

        var foot = document.createElement('div');
        foot.className = 'comment-card__foot';
        var ts = document.createElement('span');
        ts.textContent = formatDateTime(c.created_at);
        foot.appendChild(ts);

        if (c.can_delete && activePaper) {
          var moreWrap = document.createElement('div');
          moreWrap.className = 'comment-more-wrap';
          moreWrap.addEventListener('click', function (e) { e.stopPropagation(); });

          var moreBtn = document.createElement('button');
          moreBtn.type = 'button';
          moreBtn.className = 'comment-more-btn';
          moreBtn.setAttribute('aria-haspopup', 'menu');
          moreBtn.setAttribute('aria-expanded', 'false');
          moreBtn.setAttribute('aria-label', 'Comment actions');
          moreBtn.title = 'Comment actions';
          moreBtn.innerHTML = '&#8943;';

          var moreMenu = document.createElement('div');
          moreMenu.className = 'comment-more-menu';
          moreMenu.setAttribute('role', 'menu');
          moreMenu.hidden = true;

          var delItem = document.createElement('button');
          delItem.type = 'button';
          delItem.className = 'comment-more-item comment-more-item--danger';
          delItem.setAttribute('role', 'menuitem');
          delItem.textContent = 'Delete';
          delItem.addEventListener('click', function () {
            moreMenu.hidden = true;
            moreBtn.setAttribute('aria-expanded', 'false');
            if (!window.confirm('Delete this review comment and its highlight?')) return;
            fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/comments/' + encodeURIComponent(String(c.comment_id)), {
              method: 'DELETE',
              headers: { Accept: 'application/json' },
              credentials: 'same-origin',
            })
              .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
              .then(function (res) {
                if (!res.ok) {
                  showCommentBox(commentErrEl, (res.d && res.d.error) || 'Failed to delete comment.');
                  return;
                }
                if (String(selectedCommentId) === String(c.comment_id)) selectedCommentId = null;
                updateActiveRowCount(-1);
                loadPaperComments(activePaper.paper_id);
                loadPaperVersionsForReviewer(activePaper);
              })
              .catch(function () {
                showCommentBox(commentErrEl, 'Network error while deleting comment.');
              });
          });

          moreBtn.addEventListener('click', function () {
            var nextOpen = moreMenu.hidden;
            closeAllCommentMoreMenus();
            moreMenu.hidden = !nextOpen;
            moreBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
          });

          moreMenu.appendChild(delItem);
          moreWrap.appendChild(moreBtn);
          moreWrap.appendChild(moreMenu);
          foot.appendChild(moreWrap);
        }

        card.appendChild(foot);
        commentListEl.appendChild(card);
      });
    }

    function updateCommentStatus(paperId, commentId, statusVal, followupNote) {
      hideCommentBoxes();
      fetch('/api/papers/' + encodeURIComponent(String(paperId)) + '/comments/' + encodeURIComponent(String(commentId)) + '/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          status: statusVal,
          followup_note: followupNote || '',
          resolved_in_version: statusVal === 'resolved' ? (activeViewerVersion || latestPaperVersion || 1) : null,
        }),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok) {
            showCommentBox(commentErrEl, (res.d && res.d.error) || 'Could not update comment status.');
            return;
          }
          showCommentBox(commentOkEl, (res.d && res.d.message) || 'Status updated.');
          loadPaperComments(paperId);
          window.setTimeout(function () { if (commentOkEl) commentOkEl.hidden = true; }, 3000);
        })
        .catch(function () {
          showCommentBox(commentErrEl, 'Network error while updating status.');
        });
    }

    // -----------------------------------------------------------------------
    // Revision Controls: Version Filter, Changes (jsdiff) & Side-by-Side Dual PDF.js
    // -----------------------------------------------------------------------
    var paperVersions = [];
    var revPaneTabs = document.querySelectorAll('[data-rev-pane]');
    var revPaneComments = document.getElementById('rev-pane-comments');
    var revPaneChanges = document.getElementById('rev-pane-changes');
    var revPaneLanguage = document.getElementById('rev-pane-language');
    var versionToast = document.getElementById('rev-version-toast');
    var toastTitleEl = document.getElementById('rev-toast-title');
    var toastSummaryEl = document.getElementById('rev-toast-summary');
    var toastViewBtn = document.getElementById('rev-toast-view-btn');
    var toastCloseBtn = document.getElementById('rev-toast-close-btn');
    var toggleSbsBtn = document.getElementById('toggle-sbs-btn');
    var singlePdfPane = document.getElementById('review-single-pdf-pane');
    var sbsGrid = document.getElementById('rev-sbs-grid');
    var sbsOldSel = document.getElementById('sbs-old-ver');
    var sbsNewSel = document.getElementById('sbs-new-ver');
    var diffFromSel = document.getElementById('diff-from-ver');
    var diffToSel = document.getElementById('diff-to-ver');
    var diffRunBtn = document.getElementById('diff-run-btn');
    var versionsViewChangesBtn = document.getElementById('versions-view-changes-btn');
    var diffSummaryRow = document.getElementById('diff-summary-row');
    var diffListEl = document.getElementById('diff-list');

    initCustomSelect(diffFromSel);
    initCustomSelect(diffToSel);
    initCustomSelect(sbsOldSel, { dark: true });
    initCustomSelect(sbsNewSel, { dark: true });

    var versionToastTimer = { id: null, remaining: 6000, startedAt: 0, ver: 0, paperId: 0 };

    function clearVersionToastTimer() {
      if (versionToastTimer.id) {
        window.clearTimeout(versionToastTimer.id);
        versionToastTimer.id = null;
      }
    }

    function dismissVersionToast(markSeen) {
      clearVersionToastTimer();
      if (versionToast) versionToast.hidden = true;
      if (markSeen && versionToastTimer.paperId && versionToastTimer.ver > 1) {
        writeStorageFlag(getSeenToastKey(versionToastTimer.paperId, versionToastTimer.ver));
      }
    }

    function scheduleVersionToastTimer() {
      clearVersionToastTimer();
      if (!versionToast || versionToast.hidden) return;
      var ms = Math.max(1200, versionToastTimer.remaining || 6000);
      versionToastTimer.startedAt = Date.now();
      versionToastTimer.id = window.setTimeout(function () {
        dismissVersionToast(true);
      }, ms);
    }

    function pauseVersionToastTimer() {
      if (!versionToastTimer.id) return;
      var elapsed = Date.now() - versionToastTimer.startedAt;
      versionToastTimer.remaining = Math.max(1200, versionToastTimer.remaining - elapsed);
      clearVersionToastTimer();
    }

    function showNewVersionToast(paperId, ver, summary) {
      if (!versionToast || !toastTitleEl || !toastSummaryEl || !paperId || ver <= 1) return;
      if (readStorageFlag(getSeenToastKey(paperId, ver))) return;
      clearVersionToastTimer();
      versionToastTimer.paperId = paperId;
      versionToastTimer.ver = ver;
      versionToastTimer.remaining = 6000;
      toastTitleEl.textContent = 'New version v' + String(ver) + ' arrived';
      toastSummaryEl.textContent = summary ? summary : 'Author submitted a revised manuscript.';
      versionToast.hidden = false;
      scheduleVersionToastTimer();
    }

    if (versionToast) {
      versionToast.addEventListener('mouseenter', pauseVersionToastTimer);
      versionToast.addEventListener('mouseleave', scheduleVersionToastTimer);
      versionToast.addEventListener('focusin', pauseVersionToastTimer);
      versionToast.addEventListener('focusout', function (e) {
        if (!e.relatedTarget || !versionToast.contains(e.relatedTarget)) {
          scheduleVersionToastTimer();
        }
      });
    }

    if (toastCloseBtn) {
      toastCloseBtn.addEventListener('click', function () {
        dismissVersionToast(true);
      });
    }

    if (toastViewBtn) {
      toastViewBtn.addEventListener('click', function () {
        var ver = versionToastTimer.ver;
        dismissVersionToast(true);
        if (ver > 1) markLatestVersionOpened(ver);
        setRightPanelOpen(true);
        switchRevPane('changes');
        runVersionDiff();
      });
    }

    if (versionsViewChangesBtn) {
      versionsViewChangesBtn.addEventListener('click', function () {
        if (latestPaperVersion > 1) markLatestVersionOpened(latestPaperVersion);
        if (vmState.data && !vmPane.hidden) {
          showMergePane();
        } else {
          runVersionDiff();
        }
      });
    }

    var sbsDocs = { old: null, new: null };
    var sbsDiffCache = { key: '', data: null };
    var sbsLayers = {
      old: { version: 1, cards: [], textLayers: [], diffLayers: [], hlLayers: [] },
      new: { version: 2, cards: [], textLayers: [], diffLayers: [], hlLayers: [] },
    };

    // Version Merge elements & state
    var vmPane = document.getElementById('rev-merge-pane');
    var vmStage = document.getElementById('vm-stage');
    var vmScroll = document.getElementById('vm-scroll');
    var vmStatus = document.getElementById('vm-status');
    var vmPagesEl = document.getElementById('vm-pages');
    var vmSlideLayer = document.getElementById('vm-slide-layer');
    var vmSlideOldCanvas = document.getElementById('vm-slide-old-canvas');
    var vmSlideNewCanvas = document.getElementById('vm-slide-new-canvas');
    var vmSlideOldLbl = document.getElementById('vm-slide-old-lbl');
    var vmSlideNewLbl = document.getElementById('vm-slide-new-lbl');
    var vmSkipBtn = document.getElementById('vm-skip-btn');
    var vmReplayBtn = document.getElementById('vm-replay-btn');
    var vmExitBtn = document.getElementById('vm-exit-btn');

    var vmState = {
      data: null,
      selectedId: null,
      renderToken: 0,
      animTimers: [],
      oldDoc: null,
      newDoc: null,
      pageCards: [],
      textLayers: [],
      hlLayers: [],
      hlElementsByItem: {},
    };

    function clearVmTimers() {
      vmState.animTimers.forEach(function (t) { window.clearTimeout(t); });
      vmState.animTimers = [];
    }

    function hideMergePane() {
      clearVmTimers();
      if (vmPane) vmPane.hidden = true;
      if (sbsGrid && !sbsGrid.hidden) {
        if (singlePdfPane) singlePdfPane.hidden = true;
      } else if (singlePdfPane) {
        singlePdfPane.hidden = false;
      }
    }

    function showMergePane() {
      if (singlePdfPane) singlePdfPane.hidden = true;
      if (sbsGrid) sbsGrid.hidden = true;
      if (toggleSbsBtn) {
        toggleSbsBtn.textContent = 'Compare';
        toggleSbsBtn.setAttribute('aria-pressed', 'false');
      }
      if (vmPane) vmPane.hidden = false;
      if (vmStage) vmStage.hidden = false;
    }

    if (vmExitBtn) {
      vmExitBtn.addEventListener('click', function () {
        hideMergePane();
        switchRevPane('comments');
      });
    }

    function switchRevPane(target) {
      revPaneTabs.forEach(function (btn) {
        var active = btn.getAttribute('data-rev-pane') === target;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (revPaneComments) revPaneComments.hidden = target !== 'comments';
      if (revPaneChanges) revPaneChanges.hidden = target !== 'changes';
      if (revPaneLanguage) revPaneLanguage.hidden = target !== 'language';
      if (target !== 'changes') {
        hideMergePane();
      } else if (activePaper && paperVersions.length > 1) {
        if (vmState.data && Number(vmState.data.paper_id) === Number(activePaper.paper_id)) {
          showMergePane();
        }
      }
    }

    // -----------------------------------------------------------------------
    // Offline Harper Grammar & Spelling Checker (Language Tab)
    // -----------------------------------------------------------------------
    var langEngineSelect = document.getElementById('lang-engine-select');
    var langCheckPageBtn = document.getElementById('lang-check-page-btn');
    var langCheckAllBtn = document.getElementById('lang-check-all-btn');
    var langProgressBox = document.getElementById('lang-progress-box');
    var langProgressText = document.getElementById('lang-progress-text');
    var langProgressFill = document.getElementById('lang-progress-fill');
    var langCancelBtn = document.getElementById('lang-cancel-btn');
    var langFilterChips = document.getElementById('lang-filter-chips');
    var langLikelyOnlyCb = document.getElementById('lang-likely-only');
    var langHiddenCountBtn = document.getElementById('lang-hidden-count-btn');
    var langDictBar = document.getElementById('lang-dict-bar');
    var langDictChips = document.getElementById('lang-dict-chips');
    var langUnavailableBox = document.getElementById('lang-unavailable-box');
    var langScannedNote = document.getElementById('lang-scanned-note');
    var langIssuesList = document.getElementById('lang-issues-list');

    var pendingLangJump = null;
    var langState = {
      engine: 'harper',
      version: 1,
      issuesByPage: {},
      scannedPages: {},
      skippedRefPages: {},
      dictionary: [],
      filter: 'all',
      likelyOnly: true,
      selectedId: null,
      running: false,
      cancelled: false,
      abortCtrl: null,
      lastScopeText: '',
    };

    if (langEngineSelect) {
      initCustomSelect(langEngineSelect);
      langEngineSelect.addEventListener('change', function () {
        var nextEng = langEngineSelect.value === 'languagetool' ? 'languagetool' : 'harper';
        if (nextEng === langState.engine) return;
        langState.cancelled = true;
        if (langState.abortCtrl) { try { langState.abortCtrl.abort(); } catch (e) {} }
        langState.engine = nextEng;
        langState.issuesByPage = {};
        langState.scannedPages = {};
        langState.skippedRefPages = {};
        langState.selectedId = null;
        if (langUnavailableBox) langUnavailableBox.hidden = true;
        setLanguageRunningUI(false);
        renderLanguageTab();
        paintAllLangUnderlines();
      });
    }

    function getLangIgnoredKey(paperId, ver) {
      return 'cs_lang_ignored_' + String(currentReviewerUserKey || 'anon') + '_' + String(paperId) + '_v' + String(ver);
    }

    function readIgnoredLangMap(paperId, ver) {
      try {
        var raw = window.localStorage.getItem(getLangIgnoredKey(paperId, ver));
        return raw ? JSON.parse(raw) : {};
      } catch (e) {
        return {};
      }
    }

    function saveIgnoredLangKey(paperId, ver, issueKey) {
      if (!paperId || !issueKey) return;
      try {
        var map = readIgnoredLangMap(paperId, ver);
        map[issueKey] = 1;
        window.localStorage.setItem(getLangIgnoredKey(paperId, ver), JSON.stringify(map));
      } catch (e) {}
    }

    function makeIssueIgnoreKey(issue) {
      return String(issue.page_number) + '|' + String(issue.rule_id) + '|' + String(issue.matched_text || '').toLowerCase();
    }

    function makeIssueGroupIgnoreKey(issue) {
      var clean = String(issue.matched_text || '').trim().toLowerCase();
      return 'group|' + String(issue.kind || '') + '|' + clean;
    }

    function getActiveLanguageIssues(respectLikelyFilter) {
      if (!activePaper) return [];
      var ver = Number(activeViewerVersion) || Number(activePaper.current_version) || 1;
      if (langState.version !== ver) return [];
      var ignored = readIgnoredLangMap(activePaper.paper_id, ver);
      var dictSet = new Set((langState.dictionary || []).map(function (t) {
        return String(t.term_lower || t.term || '').toLowerCase();
      }));

      var all = [];
      Object.keys(langState.issuesByPage).map(Number).sort(function (a, b) { return a - b; }).forEach(function (pg) {
        (langState.issuesByPage[pg] || []).forEach(function (it) {
          if (ignored[makeIssueIgnoreKey(it)] || ignored[makeIssueGroupIgnoreKey(it)]) return;
          if (respectLikelyFilter && langState.likelyOnly && it.likely_mistake === false) return;
          var wClean = String(it.matched_text || '').trim().replace(/^['"(\[]+|['").,;:!?\]\s]+$/g, '').toLowerCase();
          if (dictSet.has(wClean) || dictSet.has(String(it.matched_text || '').trim().toLowerCase())) return;
          all.push(it);
        });
      });
      return all;
    }

    function findIssueRectsOnPage(pageNum, issue) {
      var tlEl = pdfState.pageTextLayers[pageNum - 1];
      var cardEl = pdfState.pageElements[pageNum - 1];
      if (!tlEl || !cardEl || !issue || !issue.matched_text) return [];
      // Try matching narrow phrase around matched_text first to hit the exact occurrence
      if (issue.sentence && issue.sentence.length > issue.matched_text.length) {
        var rOff = Math.max(0, Number(issue.rel_offset) || 0);
        var rLen = Math.max(1, Number(issue.rel_length) || issue.matched_text.length);
        var snippetStart = Math.max(0, rOff - 24);
        var snippet = issue.sentence.slice(snippetStart, rOff + rLen + 24).trim();
        var snipRects = snippet.length > issue.matched_text.length ? findNormalizedPhraseRects(tlEl, cardEl, snippet) : [];
        if (snipRects.length > 0) {
          // If matched_text matches within page, refine or highlight exact word rects first
          var exactWord = findNormalizedPhraseRects(tlEl, cardEl, issue.matched_text);
          if (exactWord.length > 0) {
            var sYMin = snipRects[0].y - 0.03;
            var sYMax = snipRects[snipRects.length - 1].y + snipRects[snipRects.length - 1].h + 0.03;
            var scoped = exactWord.filter(function (er) { return er.y >= sYMin && er.y <= sYMax; });
            if (scoped.length > 0) return scoped;
          }
          return snipRects;
        }
      }
      return findNormalizedPhraseRects(tlEl, cardEl, issue.matched_text);
    }

    function paintLangUnderlinesForPage(pageNum) {
      var layer = pdfState.pageLangLayers[pageNum - 1];
      if (!layer) return;
      layer.innerHTML = '';
      var viewingVer = Number(activeViewerVersion) || (activePaper ? Number(activePaper.current_version) || 1 : 1);
      if (langState.version !== viewingVer) return;

      var issues = getActiveLanguageIssues(true).filter(function (it) {
        return Number(it.page_number) === pageNum;
      });
      issues.forEach(function (it) {
        var rects = findIssueRectsOnPage(pageNum, it);
        rects.forEach(function (r) {
          var box = document.createElement('div');
          box.className = 'pdf-lang-underline pdf-lang-underline--' + (it.kind === 'spelling' ? 'spelling' : 'grammar');
          if (langState.selectedId === it.id) box.classList.add('is-active');
          box.setAttribute('data-lang-id', it.id);
          box.title = (it.kind === 'spelling' ? 'Spelling' : 'Grammar') + ': ' + (it.message || '') +
            (it.replacements && it.replacements[0] ? ' (Suggestion: ' + it.replacements[0] + ')' : '');
          box.style.left = (r.x * 100) + '%';
          box.style.top = (r.y * 100) + '%';
          box.style.width = (r.w * 100) + '%';
          box.style.height = (r.h * 100) + '%';
          box.addEventListener('click', function (e) {
            e.stopPropagation();
            langState.selectedId = it.id;
            switchRevPane('language');
            setRightPanelOpen(true);
            renderLanguageTab();
            var card = langIssuesList ? langIssuesList.querySelector('[data-lang-id="' + it.id + '"]') : null;
            if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          });
          layer.appendChild(box);
        });
      });
    }

    function paintAllLangUnderlines() {
      for (var i = 1; i <= pdfState.pageLangLayers.length; i += 1) {
        paintLangUnderlinesForPage(i);
      }
    }

    function jumpToLanguageIssue(issue) {
      if (!issue || !activePaper) return;
      langState.selectedId = issue.id;
      var viewingVer = Number(activeViewerVersion) || Number(activePaper.current_version) || 1;
      if (langState.version !== viewingVer) {
        activeViewerVersion = langState.version;
        if (viewerVersionSel) {
          viewerVersionSel.value = String(langState.version);
          syncCustomSelect(viewerVersionSel);
        }
        pendingLangJump = issue;
        loadPdfDocument(activePaper.paper_id, langState.version);
        return;
      }
      var pg = Number(issue.page_number) || 1;
      var cardEl = pdfState.pageElements[pg - 1];
      paintAllLangUnderlines();
      renderLanguageTab();
      if (!cardEl || !pdfScrollEl) return;

      var rects = findIssueRectsOnPage(pg, issue);
      if (rects.length > 0) {
        pdfState.suppressScrollSpyUntil = Date.now() + 650;
        pdfState.currentPage = pg;
        updateToolbarPageUI();
        syncCommentPageToVisible(pg);
        var sr = pdfScrollEl.getBoundingClientRect();
        var cr = cardEl.getBoundingClientRect();
        var nextTop = pdfScrollEl.scrollTop + (cr.top - sr.top) + rects[0].y * cr.height - Math.max(70, pdfScrollEl.clientHeight * 0.25);
        pdfScrollEl.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      } else {
        scrollToPdfPage(pg, true);
      }
    }

    function renderLanguageDictionary() {
      if (!langDictBar || !langDictChips) return;
      var terms = langState.dictionary || [];
      langDictChips.innerHTML = '';
      if (terms.length === 0) {
        langDictBar.hidden = true;
        return;
      }
      langDictBar.hidden = false;
      terms.forEach(function (t) {
        var chip = document.createElement('span');
        chip.className = 'lang-dict-chip';
        var txt = document.createElement('span');
        txt.textContent = t.term;
        var rm = document.createElement('button');
        rm.type = 'button';
        rm.title = 'Remove "' + t.term + '" from paper dictionary';
        rm.setAttribute('aria-label', 'Remove ' + t.term + ' from dictionary');
        rm.textContent = '\u00d7';
        rm.addEventListener('click', function () {
          if (!activePaper) return;
          fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/dictionary/' + encodeURIComponent(String(t.term_id)), {
            method: 'DELETE',
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
          })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
            .then(function (res) {
              if (res.ok && res.d && Array.isArray(res.d.terms)) {
                langState.dictionary = res.d.terms;
                renderLanguageDictionary();
                renderLanguageTab();
                paintAllLangUnderlines();
              }
            })
            .catch(function () {});
        });
        chip.appendChild(txt);
        chip.appendChild(rm);
        langDictChips.appendChild(chip);
      });
    }

    function groupLanguageIssues(issues) {
      var groups = [];
      var byKey = {};
      (issues || []).forEach(function (it) {
        var normText = String(it.matched_text || '').trim().toLowerCase();
        var gKey = String(it.kind || 'grammar') + '|' + normText;
        if (!byKey[gKey]) {
          byKey[gKey] = {
            groupKey: gKey,
            primary: it,
            occurrences: [it],
            pages: [Number(it.page_number) || 1],
          };
          groups.push(byKey[gKey]);
        } else {
          byKey[gKey].occurrences.push(it);
          var pg = Number(it.page_number) || 1;
          if (byKey[gKey].pages.indexOf(pg) === -1) {
            byKey[gKey].pages.push(pg);
          }
        }
      });
      groups.forEach(function (g) {
        g.pages.sort(function (a, b) { return a - b; });
      });
      return groups;
    }

    function renderLanguageTab() {
      if (!langIssuesList) return;
      var allUnfiltered = getActiveLanguageIssues(false);
      var allIssues = getActiveLanguageIssues(true);
      var hiddenByLikelyCount = Math.max(0, allUnfiltered.length - allIssues.length);
      var spellCount = allIssues.filter(function (i) { return i.kind === 'spelling'; }).length;
      var gramCount = allIssues.filter(function (i) { return i.kind === 'grammar'; }).length;

      if (langFilterChips) {
        langFilterChips.querySelectorAll('.rev-chip').forEach(function (chip) {
          var f = chip.getAttribute('data-lang-filter');
          if (f === 'all') chip.textContent = 'All (' + allIssues.length + ')';
          else if (f === 'spelling') chip.textContent = 'Spelling (' + spellCount + ')';
          else if (f === 'grammar') chip.textContent = 'Grammar (' + gramCount + ')';
          chip.classList.toggle('is-active', f === langState.filter);
        });
      }

      if (langLikelyOnlyCb) {
        langLikelyOnlyCb.checked = !!langState.likelyOnly;
      }
      if (langHiddenCountBtn) {
        if (langState.likelyOnly && hiddenByLikelyCount > 0) {
          langHiddenCountBtn.textContent = '+' + hiddenByLikelyCount + ' stylistic/name note' + (hiddenByLikelyCount > 1 ? 's' : '') + ' hidden';
          langHiddenCountBtn.hidden = false;
        } else {
          langHiddenCountBtn.hidden = true;
        }
      }

      if (langScannedNote) {
        var isCurrentVer = langState.version === (Number(activeViewerVersion) || 1);
        var scannedList = isCurrentVer ? Object.keys(langState.scannedPages).map(Number).sort(function (a, b) { return a - b; }) : [];
        var skippedRefList = isCurrentVer ? Object.keys(langState.skippedRefPages).map(Number).sort(function (a, b) { return a - b; }) : [];
        var notes = [];
        if (skippedRefList.length > 0) {
          notes.push('Skipped reference list page' + (skippedRefList.length > 1 ? 's' : '') + ': Page ' + skippedRefList.join(', '));
        }
        if (scannedList.length > 0) {
          notes.push('Scanned page' + (scannedList.length > 1 ? 's' : '') + ' with no text: Page ' + scannedList.join(', '));
        }
        if (notes.length > 0) {
          langScannedNote.textContent = notes.join(' · ');
          langScannedNote.hidden = false;
        } else {
          langScannedNote.hidden = true;
        }
      }

      var filtered = allIssues.filter(function (it) {
        if (langState.filter === 'all') return true;
        return it.kind === langState.filter;
      });
      var grouped = groupLanguageIssues(filtered);

      langIssuesList.innerHTML = '';
      var hasCheckedAny =
        Object.keys(langState.issuesByPage).length > 0 ||
        Object.keys(langState.scannedPages).length > 0 ||
        Object.keys(langState.skippedRefPages).length > 0;
      if (!hasCheckedAny && !langState.running) {
        var idleP = document.createElement('p');
        idleP.className = 'lang-empty-state';
        idleP.innerHTML = 'Click <strong>Check this page</strong> or <strong>Check whole paper</strong> to scan for spelling and grammar mistakes.';
        langIssuesList.appendChild(idleP);
        return;
      }

      if (grouped.length === 0) {
        var noneP = document.createElement('p');
        noneP.className = 'lang-empty-state';
        if (allIssues.length === 0) {
          noneP.textContent = langState.running
            ? 'Scanning pages… no likely mistakes found so far.'
            : (hiddenByLikelyCount > 0
              ? 'No likely spelling or grammar mistakes found' + (langState.lastScopeText ? ' on ' + langState.lastScopeText : '') + ' (' + hiddenByLikelyCount + ' low-confidence style/name notes hidden).'
              : 'No spelling or grammar issues found' + (langState.lastScopeText ? ' on ' + langState.lastScopeText : '') + '.');
        } else {
          noneP.textContent = 'No ' + langState.filter + ' mistakes match this filter.';
        }
        langIssuesList.appendChild(noneP);
        return;
      }

      grouped.forEach(function (group) {
        var issue = group.primary;
        var count = group.occurrences.length;
        var isSelected = group.occurrences.some(function (occ) { return langState.selectedId === occ.id; });

        var card = document.createElement('div');
        card.className = 'lang-card' + (issue.kind === 'spelling' ? ' lang-card--spelling' : '');
        card.setAttribute('data-lang-id', issue.id);
        if (isSelected) card.classList.add('is-selected');
        card.addEventListener('click', function () {
          if (count > 1) {
            var curIdx = group.occurrences.findIndex(function (occ) { return occ.id === langState.selectedId; });
            var nextOcc = group.occurrences[(curIdx + 1) % count] || issue;
            jumpToLanguageIssue(nextOcc);
          } else {
            jumpToLanguageIssue(issue);
          }
        });

        var top = document.createElement('div');
        top.className = 'lang-card__top';
        var topLeft = document.createElement('div');
        topLeft.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;';
        var pgChip = document.createElement('span');
        pgChip.className = 'comment-chip comment-chip--page';
        if (group.pages.length > 1) {
          var shownPgs = group.pages.slice(0, 4).join(', ');
          pgChip.textContent = 'Pages ' + shownPgs + (group.pages.length > 4 ? ' +' + (group.pages.length - 4) : '');
          pgChip.title = 'Found on pages: ' + group.pages.join(', ');
        } else {
          pgChip.textContent = 'Page ' + String(group.pages[0]);
        }
        topLeft.appendChild(pgChip);
        if (count > 1) {
          var cntPill = document.createElement('span');
          cntPill.className = 'lang-count-pill';
          cntPill.textContent = count + '\u00d7';
          cntPill.title = 'Appears ' + count + ' times';
          topLeft.appendChild(cntPill);
        }

        var kindPill = document.createElement('span');
        kindPill.className = 'lang-kind-pill lang-kind-pill--' + (issue.kind === 'spelling' ? 'spelling' : 'grammar');
        kindPill.textContent = issue.kind === 'spelling' ? 'Spelling' : 'Grammar';
        top.appendChild(topLeft);
        top.appendChild(kindPill);
        card.appendChild(top);

        if (count > 1) {
          var jumpsDiv = document.createElement('div');
          jumpsDiv.className = 'lang-page-jumps';
          jumpsDiv.addEventListener('click', function (e) { e.stopPropagation(); });
          group.occurrences.slice(0, 8).forEach(function (occ) {
            var jBtn = document.createElement('button');
            jBtn.type = 'button';
            jBtn.className = 'lang-page-jump' + (langState.selectedId === occ.id ? ' is-current' : '');
            jBtn.textContent = 'p.' + occ.page_number;
            jBtn.title = 'Jump to Page ' + occ.page_number;
            jBtn.addEventListener('click', function () {
              jumpToLanguageIssue(occ);
            });
            jumpsDiv.appendChild(jBtn);
          });
          card.appendChild(jumpsDiv);
        }

        // Sentence with mistake highlighted inline
        var sentP = document.createElement('p');
        sentP.className = 'lang-card__sentence';
        var s = String(issue.sentence || issue.matched_text || '');
        var rOff = Math.max(0, Math.min(s.length, Number(issue.rel_offset) || 0));
        var rLen = Math.max(0, Math.min(s.length - rOff, Number(issue.rel_length) || 0));
        if (rLen > 0) {
          if (rOff > 0) sentP.appendChild(document.createTextNode(s.slice(0, rOff)));
          var mark = document.createElement('mark');
          mark.className = 'lang-mark lang-mark--' + (issue.kind === 'spelling' ? 'spelling' : 'grammar');
          mark.textContent = s.slice(rOff, rOff + rLen);
          sentP.appendChild(mark);
          if (rOff + rLen < s.length) sentP.appendChild(document.createTextNode(s.slice(rOff + rLen)));
        } else {
          sentP.textContent = s;
        }
        card.appendChild(sentP);

        var fixP = document.createElement('p');
        fixP.className = 'lang-card__fix';
        var topFix = Array.isArray(issue.replacements) && issue.replacements[0] ? issue.replacements[0] : '';
        if (topFix) {
          var fixLbl = document.createElement('strong');
          fixLbl.textContent = 'Suggested fix: ';
          fixP.appendChild(fixLbl);
          fixP.appendChild(document.createTextNode(topFix));
          if (issue.replacements.length > 1) {
            fixP.appendChild(document.createTextNode(' (or: ' + issue.replacements.slice(1).join(', ') + ')'));
          }
        } else {
          fixP.style.color = 'var(--text-muted)';
          fixP.textContent = 'No automatic suggestion';
        }
        card.appendChild(fixP);

        var reasonP = document.createElement('p');
        reasonP.className = 'lang-card__reason';
        reasonP.textContent = issue.message || '';
        card.appendChild(reasonP);

        var actions = document.createElement('div');
        actions.className = 'lang-card__actions';
        actions.addEventListener('click', function (e) { e.stopPropagation(); });

        // 1. Add as comment (opens pre-filled comment box so reviewer can edit before posting)
        var addCmtBtn = document.createElement('button');
        addCmtBtn.type = 'button';
        addCmtBtn.className = 'btn btn--outline-navy btn--xs';
        addCmtBtn.textContent = 'Add as comment';
        addCmtBtn.addEventListener('click', function () {
          var targetOcc = group.occurrences.find(function (o) { return o.id === langState.selectedId; }) || issue;
          var pgNum = Number(targetOcc.page_number) || 1;
          var verNum = langState.version || (Number(activeViewerVersion) || 1);
          if (Number(activeViewerVersion) !== verNum && activePaper) {
            activeViewerVersion = verNum;
            if (viewerVersionSel) {
              viewerVersionSel.value = String(verNum);
              syncCustomSelect(viewerVersionSel);
            }
            loadPdfDocument(activePaper.paper_id, verNum);
          } else {
            scrollToPdfPage(pgNum, true);
          }

          var cardEl = pdfState.pageElements[pgNum - 1];
          var tlEl = pdfState.pageTextLayers[pgNum - 1];
          var rects = cardEl && tlEl ? findIssueRectsOnPage(pgNum, targetOcc) : [];
          if (rects.length > 0) {
            draftHighlight = {
              pageNumber: pgNum,
              selectedText: targetOcc.matched_text,
              rects: rects,
            };
            if (selectedPreviewBody) selectedPreviewBody.textContent = '“' + targetOcc.matched_text + '”';
            if (selectedPreviewEl) selectedPreviewEl.hidden = false;
            redrawAllHighlightLayers();
          }

          switchRevPane('comments');
          setRightPanelOpen(true);
          setComposerExpanded(true, false);
          if (commentPageInput) commentPageInput.value = String(pgNum);
          pageLock.locked = true;
          pageLock.reason = 'manual';
          updateLockUI();
          setCommentCategoryValue('Grammar / Formatting');

          var kindLabel = targetOcc.kind === 'spelling' ? 'Spelling' : 'Grammar';
          var fixText = topFix ? ' → Suggested fix: “' + topFix + '”' : '';
          var repeatNote = count > 1 ? ' (repeated ' + count + ' times on Pages ' + group.pages.join(', ') + ')' : '';
          var prefill = '[' + kindLabel + '] “' + targetOcc.matched_text + '”' + fixText + (targetOcc.message ? ' — ' + targetOcc.message : '') + repeatNote;
          if (commentTextInput) {
            commentTextInput.value = prefill;
            commentTextInput.focus();
            commentTextInput.setSelectionRange(prefill.length, prefill.length);
          }
          updatePostButtonState();
          updateCollapsedComposerLabel();
        });
        actions.appendChild(addCmtBtn);

        // 2. Ignore / Ignore all (ignores all grouped repetitions across the paper in one click)
        var ignoreBtn = document.createElement('button');
        ignoreBtn.type = 'button';
        ignoreBtn.className = 'btn btn--ghost-navy btn--xs';
        ignoreBtn.textContent = count > 1 ? 'Ignore all' : 'Ignore';
        ignoreBtn.addEventListener('click', function () {
          if (!activePaper) return;
          if (count > 1) {
            saveIgnoredLangKey(activePaper.paper_id, langState.version, makeIssueGroupIgnoreKey(issue));
          }
          group.occurrences.forEach(function (occ) {
            saveIgnoredLangKey(activePaper.paper_id, langState.version, makeIssueIgnoreKey(occ));
            if (langState.selectedId === occ.id) langState.selectedId = null;
          });
          renderLanguageTab();
          paintAllLangUnderlines();
        });
        actions.appendChild(ignoreBtn);

        // 3. Add to dictionary (for spelling / technical terms & author names)
        var cleanTerm = String(issue.matched_text || '').trim().replace(/^['"(\[]+|['").,;:!?\]\s]+$/g, '');
        if (cleanTerm && (issue.kind === 'spelling' || cleanTerm.split(/\s+/).length <= 2) && cleanTerm.length <= 60) {
          var dictBtn = document.createElement('button');
          dictBtn.type = 'button';
          dictBtn.className = 'btn btn--outline-blue btn--xs';
          dictBtn.textContent = 'Add to dictionary';
          dictBtn.addEventListener('click', function () {
            if (!activePaper) return;
            dictBtn.disabled = true;
            fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/dictionary', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ term: cleanTerm }),
            })
              .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
              .then(function (res) {
                if (res.ok && res.d && Array.isArray(res.d.terms)) {
                  langState.dictionary = res.d.terms;
                  renderLanguageDictionary();
                  renderLanguageTab();
                  paintAllLangUnderlines();
                } else {
                  dictBtn.disabled = false;
                }
              })
              .catch(function () { dictBtn.disabled = false; });
          });
          actions.appendChild(dictBtn);
        }

        card.appendChild(actions);
        langIssuesList.appendChild(card);
      });
    }

    function setLanguageRunningUI(running, progressLabel, pct) {
      langState.running = running;
      if (langCheckPageBtn) langCheckPageBtn.disabled = running;
      if (langCheckAllBtn) langCheckAllBtn.disabled = running;
      if (langProgressBox) langProgressBox.hidden = !running;
      if (langProgressText && progressLabel) langProgressText.textContent = progressLabel;
      if (langProgressFill && typeof pct === 'number') langProgressFill.style.width = Math.max(4, Math.min(100, pct)) + '%';
    }

    function loadPaperDictionary(paperId) {
      fetch('/api/papers/' + encodeURIComponent(String(paperId)) + '/dictionary', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (d && Array.isArray(d.terms)) {
            langState.dictionary = d.terms;
            renderLanguageDictionary();
          }
        })
        .catch(function () {});
    }

    function runLanguageCheckPages(pageNumbers, scopeLabel) {
      if (!activePaper || !Array.isArray(pageNumbers) || pageNumbers.length === 0) return;
      if (langState.running) return;

      var ver = Number(activeViewerVersion) || Number(activePaper.current_version) || 1;
      if (langState.version !== ver) {
        langState.version = ver;
        langState.issuesByPage = {};
        langState.scannedPages = {};
        langState.skippedRefPages = {};
        langState.selectedId = null;
      }
      if (langUnavailableBox) langUnavailableBox.hidden = true;
      langState.cancelled = false;
      langState.lastScopeText = scopeLabel;
      langState.abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;

      var engineUsed = langEngineSelect ? (langEngineSelect.value === 'languagetool' ? 'languagetool' : 'harper') : 'harper';
      langState.engine = engineUsed;
      var engineName = engineUsed === 'languagetool' ? 'LanguageTool' : 'Harper';

      var totalToRun = pageNumbers.length;
      setLanguageRunningUI(true, 'Checking page ' + pageNumbers[0] + (totalToRun > 1 ? ' of ' + totalToRun : '') + '…', 6);

      if (totalToRun === 1 && Object.keys(langState.issuesByPage).length === 0) {
        langIssuesList.innerHTML = '<p class="lang-empty-state">Checking page ' + pageNumbers[0] + ' with ' + engineName + '…</p>';
      }

      var idx = 0;
      function stepNext() {
        if (langState.cancelled || idx >= totalToRun || !activePaper) {
          setLanguageRunningUI(false);
          renderLanguageTab();
          paintAllLangUnderlines();
          return;
        }
        var pg = pageNumbers[idx];
        var pct = Math.round(((idx + 0.3) / totalToRun) * 100);
        setLanguageRunningUI(
          true,
          totalToRun > 1 ? 'Checking page ' + (idx + 1) + ' of ' + totalToRun + '…' : 'Checking page ' + pg + '…',
          pct
        );

        fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/language-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          signal: langState.abortCtrl ? langState.abortCtrl.signal : undefined,
          body: JSON.stringify({ version: ver, page: pg, engine: engineUsed }),
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
          .then(function (res) {
            if (langState.cancelled) return;
            if (!res.ok) {
              setLanguageRunningUI(false);
              if (langUnavailableBox) {
                langUnavailableBox.textContent = (res.d && res.d.error) || (engineName + ' grammar checker is unavailable.');
                langUnavailableBox.hidden = false;
              }
              renderLanguageTab();
              return;
            }
            var data = res.d || {};
            if (Array.isArray(data.dictionary)) {
              langState.dictionary = data.dictionary;
              renderLanguageDictionary();
            }
            if (data.skipped_reason === 'references') {
              langState.skippedRefPages[pg] = true;
              delete langState.scannedPages[pg];
              langState.issuesByPage[pg] = [];
            } else if (data.scanned) {
              delete langState.skippedRefPages[pg];
              langState.scannedPages[pg] = true;
              langState.issuesByPage[pg] = [];
            } else {
              delete langState.skippedRefPages[pg];
              delete langState.scannedPages[pg];
              langState.issuesByPage[pg] = Array.isArray(data.issues) ? data.issues : [];
            }
            renderLanguageTab();
            paintLangUnderlinesForPage(pg);

            idx += 1;
            stepNext();
          })
          .catch(function (err) {
            if (langState.cancelled || (err && err.name === 'AbortError')) {
              setLanguageRunningUI(false);
              renderLanguageTab();
              return;
            }
            setLanguageRunningUI(false);
            if (langUnavailableBox) {
              langUnavailableBox.textContent = 'Cannot reach backend grammar checker (' + engineName + '). Verify the server is running.';
              langUnavailableBox.hidden = false;
            }
            renderLanguageTab();
          });
      }

      stepNext();
    }

    if (langCheckPageBtn) {
      langCheckPageBtn.addEventListener('click', function () {
        var curPg = pdfState.currentPage || 1;
        runLanguageCheckPages([curPg], 'page ' + curPg);
      });
    }

    if (langCheckAllBtn) {
      langCheckAllBtn.addEventListener('click', function () {
        var total = pdfState.totalPages || 1;
        var pages = [];
        for (var p = 1; p <= total; p += 1) pages.push(p);
        runLanguageCheckPages(pages, 'all ' + total + ' pages');
      });
    }

    if (langCancelBtn) {
      langCancelBtn.addEventListener('click', function () {
        langState.cancelled = true;
        if (langState.abortCtrl) {
          try { langState.abortCtrl.abort(); } catch (e) {}
        }
        setLanguageRunningUI(false);
        renderLanguageTab();
      });
    }

    if (langLikelyOnlyCb) {
      langLikelyOnlyCb.addEventListener('change', function () {
        langState.likelyOnly = !!langLikelyOnlyCb.checked;
        renderLanguageTab();
        paintAllLangUnderlines();
      });
    }

    if (langHiddenCountBtn) {
      langHiddenCountBtn.addEventListener('click', function () {
        langState.likelyOnly = false;
        renderLanguageTab();
        paintAllLangUnderlines();
      });
    }

    if (langFilterChips) {
      langFilterChips.querySelectorAll('.rev-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
          langState.filter = chip.getAttribute('data-lang-filter') || 'all';
          renderLanguageTab();
        });
      });
    }

    revPaneTabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchRevPane(btn.getAttribute('data-rev-pane'));
      });
    });

    // Match normalized phrase inside a PDF.js TextLayer & return fraction rects (0..1)
    function findNormalizedPhraseRects(textLayerDiv, cardEl, targetText) {
      if (!textLayerDiv || !cardEl || !targetText) return [];
      var cardRect = cardEl.getBoundingClientRect();
      if (cardRect.width <= 0 || cardRect.height <= 0) return [];

      var normTarget = String(targetText).toLowerCase().replace(/\s+/g, ' ').trim();
      if (normTarget.length < 2) return [];

      var walker = document.createTreeWalker(textLayerDiv, NodeFilter.SHOW_TEXT);
      var nodes = [];
      var full = '';
      var map = []; // parallel char -> { node, offset }
      var prevSpace = true;

      var n;
      while ((n = walker.nextNode())) {
        var val = n.nodeValue || '';
        for (var i = 0; i < val.length; i += 1) {
          var ch = val[i];
          var isSp = /\s/.test(ch);
          if (isSp) {
            if (!prevSpace) {
              full += ' ';
              map.push({ node: n, offset: i });
              prevSpace = true;
            }
          } else {
            full += ch.toLowerCase();
            map.push({ node: n, offset: i });
            prevSpace = false;
          }
        }
        if (!prevSpace && val.length > 0) {
          full += ' ';
          map.push({ node: n, offset: val.length - 1 });
          prevSpace = true;
        }
      }

      var matchIdx = full.indexOf(normTarget);
      if (matchIdx === -1) {
        // Fallback: try matching first 40 alphanumeric chars if long phrase wraps oddly
        var shortTarget = normTarget.slice(0, 40).trim();
        if (shortTarget.length >= 6) matchIdx = full.indexOf(shortTarget);
        if (matchIdx === -1) return [];
        normTarget = shortTarget;
      }

      var startPos = map[matchIdx];
      var endPos = map[Math.min(map.length - 1, matchIdx + normTarget.length - 1)];
      if (!startPos || !endPos) return [];

      try {
        var range = document.createRange();
        range.setStart(startPos.node, startPos.offset);
        range.setEnd(endPos.node, Math.min((endPos.node.nodeValue || '').length, endPos.offset + 1));
        var clientRects = Array.prototype.slice.call(range.getClientRects());
        return clientRects
          .filter(function (r) { return r.width > 1 && r.height > 1; })
          .map(function (r) {
            return {
              x: (r.left - cardRect.left) / cardRect.width,
              y: (r.top - cardRect.top) / cardRect.height,
              w: r.width / cardRect.width,
              h: r.height / cardRect.height,
            };
          });
      } catch (e) {
        return [];
      }
    }

    function paintSbsReviewerHighlights(side) {
      var info = sbsLayers[side];
      if (!info) return;
      var verNum = Number(info.version) || 1;
      info.hlLayers.forEach(function (layer, idx) {
        if (!layer) return;
        layer.innerHTML = '';
        var pageNum = idx + 1;
        allPaperCommentsCache.forEach(function (c) {
          if (Number(c.paper_version) !== verNum) return;
          if (Number(c.page_number) !== pageNum || !Array.isArray(c.highlight_rects) || c.highlight_rects.length === 0) return;
          c.highlight_rects.forEach(function (r) {
            var box = document.createElement('div');
            box.className = 'pdf-highlight-rect';
            box.title = (c.selected_text ? '"' + c.selected_text + '" — ' : '') + (c.comment_text || '');
            box.style.left = (Number(r.x) * 100) + '%';
            box.style.top = (Number(r.y) * 100) + '%';
            box.style.width = (Number(r.w) * 100) + '%';
            box.style.height = (Number(r.h) * 100) + '%';
            layer.appendChild(box);
          });
        });
      });
    }

    function paintSbsDiffHighlightsForSide(side) {
      var info = sbsLayers[side];
      var diffData = sbsDiffCache.data;
      if (!info || !diffData) return;
      var items = side === 'old' ? (diffData.removedHighlights || []) : (diffData.addedHighlights || []);
      var clsName = side === 'old' ? 'pdf-diff-rect pdf-diff-rect--removed' : 'pdf-diff-rect pdf-diff-rect--added';

      info.diffLayers.forEach(function (layer, idx) {
        if (!layer) return;
        layer.innerHTML = '';
        var pageNum = idx + 1;
        var cardEl = info.cards[idx];
        var tlEl = info.textLayers[idx];
        if (!cardEl || !tlEl) return;

        var pageItems = items.filter(function (it) { return Number(it.page) === pageNum; });
        pageItems.forEach(function (it) {
          var rects = findNormalizedPhraseRects(tlEl, cardEl, it.text);
          rects.forEach(function (r) {
            var box = document.createElement('div');
            box.className = clsName;
            box.title = (side === 'old' ? 'Removed / changed in v' + diffData.from_version + ': ' : 'Added / changed in v' + diffData.to_version + ': ') + it.text;
            box.style.left = (r.x * 100) + '%';
            box.style.top = (r.y * 100) + '%';
            box.style.width = (r.w * 100) + '%';
            box.style.height = (r.h * 100) + '%';
            layer.appendChild(box);
          });
        });
      });
    }

    function ensureSbsDiffLoaded(paperId, oldV, newV) {
      if (!oldV || !newV || oldV === newV) return;
      var key = String(paperId) + ':' + String(oldV) + '->' + String(newV);
      if (sbsDiffCache.key === key && sbsDiffCache.data) {
        paintSbsDiffHighlightsForSide('old');
        paintSbsDiffHighlightsForSide('new');
        return;
      }
      fetch('/api/papers/' + encodeURIComponent(String(paperId)) + '/diff?from=' + encodeURIComponent(String(oldV)) + '&to=' + encodeURIComponent(String(newV)), {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.d) return;
          sbsDiffCache = { key: key, data: res.d };
          paintSbsDiffHighlightsForSide('old');
          paintSbsDiffHighlightsForSide('new');
        })
        .catch(function () {});
    }

    function renderMiniPdfInto(side, paperId, versionNum) {
      var scrollEl = document.getElementById('sbs-' + side + '-scroll');
      var pagesEl = document.getElementById('sbs-' + side + '-pages');
      var statusEl = document.getElementById('sbs-' + side + '-status');
      if (!scrollEl || !pagesEl || !statusEl) return;

      if (sbsDocs[side]) {
        try { sbsDocs[side].destroy(); } catch (e) {}
        sbsDocs[side] = null;
      }
      sbsLayers[side] = { version: Number(versionNum) || 1, cards: [], textLayers: [], diffLayers: [], hlLayers: [] };
      pagesEl.innerHTML = '';
      statusEl.textContent = 'Loading v' + String(versionNum) + '…';
      statusEl.hidden = false;

      var url = '/papers/' + encodeURIComponent(String(paperId)) + '/download?version=' + encodeURIComponent(String(versionNum)) + '&view=1';
      loadPdfJs()
        .then(function (lib) {
          return fetch(url, { credentials: 'same-origin' })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
            .then(function (buf) { return lib.getDocument({ data: buf }).promise.then(function (doc) { return { lib: lib, doc: doc }; }); });
        })
        .then(function (bundle) {
          var lib = bundle.lib;
          var doc = bundle.doc;
          sbsDocs[side] = doc;
          statusEl.hidden = true;
          var chain = Promise.resolve();
          for (var p = 1; p <= doc.numPages; p += 1) {
            (function (pn) {
              chain = chain.then(function () {
                if (sbsDocs[side] !== doc) return;
                return doc.getPage(pn).then(function (page) {
                  if (sbsDocs[side] !== doc) return;
                  var vp1 = page.getViewport({ scale: 1 });
                  var avail = Math.max(180, scrollEl.clientWidth - 28);
                  var scale = Math.max(0.4, Math.min(2.2, avail / vp1.width));
                  var vp = page.getViewport({ scale: scale });
                  var dpr = Math.min(window.devicePixelRatio || 1, 2);

                  var card = document.createElement('div');
                  card.className = 'pdf-page-card';
                  card.setAttribute('data-page-number', String(pn));
                  card.style.width = Math.floor(vp.width) + 'px';
                  card.style.height = Math.floor(vp.height) + 'px';
                  card.style.setProperty('--scale-factor', String(scale));
                  card.style.setProperty('--total-scale-factor', String(scale));

                  var badge = document.createElement('span');
                  badge.className = 'pdf-page-badge';
                  badge.textContent = 'v' + String(versionNum) + ' · p.' + String(pn);
                  card.appendChild(badge);

                  var canvas = document.createElement('canvas');
                  canvas.width = Math.floor(vp.width * dpr);
                  canvas.height = Math.floor(vp.height * dpr);
                  canvas.style.width = Math.floor(vp.width) + 'px';
                  canvas.style.height = Math.floor(vp.height) + 'px';
                  card.appendChild(canvas);

                  var textLayerDiv = document.createElement('div');
                  textLayerDiv.className = 'textLayer';
                  textLayerDiv.style.width = Math.floor(vp.width) + 'px';
                  textLayerDiv.style.height = Math.floor(vp.height) + 'px';
                  card.appendChild(textLayerDiv);

                  var diffLayerDiv = document.createElement('div');
                  diffLayerDiv.className = 'pdf-diff-layer';
                  card.appendChild(diffLayerDiv);

                  var hlLayerDiv = document.createElement('div');
                  hlLayerDiv.className = 'pdf-highlight-layer';
                  card.appendChild(hlLayerDiv);

                  pagesEl.appendChild(card);
                  sbsLayers[side].cards[pn - 1] = card;
                  sbsLayers[side].textLayers[pn - 1] = textLayerDiv;
                  sbsLayers[side].diffLayers[pn - 1] = diffLayerDiv;
                  sbsLayers[side].hlLayers[pn - 1] = hlLayerDiv;

                  var renderPromise = page.render({
                    canvasContext: canvas.getContext('2d'),
                    viewport: vp,
                    transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
                  }).promise;

                  var textPromise = page.getTextContent().then(function (tc) {
                    if (sbsDocs[side] !== doc) return;
                    if (typeof lib.TextLayer === 'function') {
                      var tl = new lib.TextLayer({
                        textContentSource: tc,
                        container: textLayerDiv,
                        viewport: vp,
                      });
                      return tl.render();
                    }
                  }).catch(function () {});

                  return Promise.all([renderPromise, textPromise]).then(function () {
                    if (sbsDocs[side] !== doc) return;
                    paintSbsReviewerHighlights(side);
                    paintSbsDiffHighlightsForSide(side);
                  });
                });
              });
            })(p);
          }
          return chain;
        })
        .catch(function (err) {
          statusEl.textContent = 'Unable to load v' + String(versionNum) + ': ' + (err && err.message || 'error');
          statusEl.hidden = false;
        });
    }

    function setSideBySideMode(enabled) {
      if (!sbsGrid || !singlePdfPane || !toggleSbsBtn) return;
      if (enabled && vmPane) vmPane.hidden = true;
      sbsGrid.hidden = !enabled;
      singlePdfPane.hidden = enabled;
      toggleSbsBtn.textContent = enabled ? 'Single View' : 'Compare';
      toggleSbsBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      if (enabled && activePaper && paperVersions.length > 0) {
        var oldV = Number(sbsOldSel.value) || 1;
        var newV = Number(sbsNewSel.value) || Number(activePaper.current_version) || 1;
        // Wait one frame so CSS layout allocates full 50/50 width before computing fit-to-width scale
        window.requestAnimationFrame(function () {
          renderMiniPdfInto('old', activePaper.paper_id, oldV);
          renderMiniPdfInto('new', activePaper.paper_id, newV);
          ensureSbsDiffLoaded(activePaper.paper_id, oldV, newV);
        });
      } else {
        if (sbsDocs.old) { try { sbsDocs.old.destroy(); } catch (e) {} sbsDocs.old = null; }
        if (sbsDocs.new) { try { sbsDocs.new.destroy(); } catch (e) {} sbsDocs.new = null; }
        if (pdfState.doc && pdfState.fitMode) {
          window.setTimeout(function () { fitPdfToWidth(true); }, 60);
        }
      }
    }

    if (toggleSbsBtn) {
      toggleSbsBtn.addEventListener('click', function () {
        setSideBySideMode(sbsGrid.hidden);
      });
    }
    if (sbsOldSel) sbsOldSel.addEventListener('change', function () {
      if (activePaper && !sbsGrid.hidden) {
        var oldV = Number(sbsOldSel.value);
        var newV = Number(sbsNewSel.value);
        renderMiniPdfInto('old', activePaper.paper_id, oldV);
        ensureSbsDiffLoaded(activePaper.paper_id, oldV, newV);
      }
    });
    if (sbsNewSel) sbsNewSel.addEventListener('change', function () {
      if (activePaper && !sbsGrid.hidden) {
        var oldV = Number(sbsOldSel.value);
        var newV = Number(sbsNewSel.value);
        renderMiniPdfInto('new', activePaper.paper_id, newV);
        ensureSbsDiffLoaded(activePaper.paper_id, oldV, newV);
      }
    });

    var MERGE_GROUPS = [
      { key: 'changed', label: 'Changed', hint: 'Updated between the compared versions' },
      { key: 'not_changed', label: 'Not changed', hint: 'Still unchanged from the base version' },
      { key: 'needs_check', label: 'Needs check', hint: 'Needs manual check between the two versions' },
      { key: 'other_change', label: 'Other changes', hint: 'Changed without a comment on the base version' },
    ];

    function revealAllVmHighlightsInstant() {
      clearVmTimers();
      vmHighlightsReadyToShow = true;
      if (vmSlideLayer) {
        vmSlideLayer.classList.remove('is-fading-out');
        vmSlideLayer.hidden = true;
      }
      if (vmPagesEl) vmPagesEl.classList.remove('is-hidden-during-slide');
      if (vmSkipBtn) vmSkipBtn.hidden = true;
      if (vmReplayBtn) vmReplayBtn.hidden = false;
      Object.keys(vmState.hlElementsByItem).forEach(function (id) {
        (vmState.hlElementsByItem[id] || []).forEach(function (el) {
          el.classList.add('is-visible');
        });
      });
    }

    function playMergeAnimation() {
      clearVmTimers();
      vmHighlightsReadyToShow = false;
      var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced || !vmSlideLayer || !vmPagesEl) {
        revealAllVmHighlightsInstant();
        return;
      }

      // Reset highlight visibility so they fade in softly one by one after the merge
      Object.keys(vmState.hlElementsByItem).forEach(function (id) {
        (vmState.hlElementsByItem[id] || []).forEach(function (el) {
          el.classList.remove('is-visible');
        });
      });

      vmPagesEl.classList.add('is-hidden-during-slide');
      vmSlideLayer.classList.remove('is-fading-out');
      vmSlideLayer.hidden = false;
      if (vmSkipBtn) vmSkipBtn.hidden = false;
      if (vmReplayBtn) vmReplayBtn.hidden = true;

      // Restart CSS slide animation cleanly
      var oldCard = document.getElementById('vm-slide-old');
      var newCard = document.getElementById('vm-slide-new');
      [oldCard, newCard].forEach(function (card) {
        if (!card) return;
        card.style.animation = 'none';
        void card.offsetWidth;
        card.style.animation = '';
      });

      // Gently crossfade slide overlay out as merged v2 page appears (~2.25s mark)
      var tCrossfade = window.setTimeout(function () {
        if (vmSlideLayer) vmSlideLayer.classList.add('is-fading-out');
        if (vmPagesEl) vmPagesEl.classList.remove('is-hidden-during-slide');
      }, 2200);
      vmState.animTimers.push(tCrossfade);

      // Hide slide overlay after crossfade finishes (~2.75s), then gently fade highlights in one by one
      var tMerge = window.setTimeout(function () {
        if (vmSlideLayer) {
          vmSlideLayer.hidden = true;
          vmSlideLayer.classList.remove('is-fading-out');
        }
        vmHighlightsReadyToShow = true;

        var itemIds = Object.keys(vmState.hlElementsByItem);
        var perItemGap = itemIds.length > 0 ? Math.min(340, Math.max(160, Math.floor(1700 / itemIds.length))) : 0;
        itemIds.forEach(function (id, idx) {
          var tHl = window.setTimeout(function () {
            (vmState.hlElementsByItem[id] || []).forEach(function (el) {
              el.classList.add('is-visible');
            });
          }, 180 + idx * perItemGap);
          vmState.animTimers.push(tHl);
        });

        var tDone = window.setTimeout(function () {
          if (vmSkipBtn) vmSkipBtn.hidden = true;
          if (vmReplayBtn) vmReplayBtn.hidden = false;
        }, 220 + itemIds.length * perItemGap + 780);
        vmState.animTimers.push(tDone);
      }, 2750);

      vmState.animTimers.push(tMerge);
    }

    if (vmSkipBtn) vmSkipBtn.addEventListener('click', revealAllVmHighlightsInstant);
    if (vmReplayBtn) vmReplayBtn.addEventListener('click', playMergeAnimation);

    var vmHighlightsReadyToShow = false;

    function selectVmItem(itemId, fromHighlight) {
      vmState.selectedId = itemId;

      // If clicked while merge slide overlay is still running, reveal merged pages immediately so scroll works
      if (!fromHighlight && vmSlideLayer && !vmSlideLayer.hidden) {
        revealAllVmHighlightsInstant();
      }

      // Sync right-panel card highlight
      if (diffListEl) {
        diffListEl.querySelectorAll('.vm-card').forEach(function (c) {
          var active = c.getAttribute('data-vm-id') === itemId;
          c.classList.toggle('is-selected', active);
          if (active && fromHighlight) {
            c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
      }

      // Sync merged PDF highlight selection + single pulse on card click
      Object.keys(vmState.hlElementsByItem).forEach(function (id) {
        (vmState.hlElementsByItem[id] || []).forEach(function (el) {
          var isMatch = id === itemId;
          el.classList.toggle('is-selected', isMatch);
          if (isMatch && !fromHighlight) {
            el.classList.add('is-visible');
            el.classList.remove('is-pulsing');
            void el.offsetWidth;
            el.classList.add('is-pulsing');
          }
        });
      });

      if (!fromHighlight && vmScroll) {
        var scrollRect = vmScroll.getBoundingClientRect();
        var matchedEls = vmState.hlElementsByItem[itemId];
        if (matchedEls && matchedEls.length > 0) {
          var hlRect = matchedEls[0].getBoundingClientRect();
          var nextTop = vmScroll.scrollTop + (hlRect.top - scrollRect.top) - Math.max(70, vmScroll.clientHeight * 0.25);
          vmScroll.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
        } else if (vmState.data && Array.isArray(vmState.data.items)) {
          var found = vmState.data.items.find(function (x) { return x.id === itemId; });
          var pg = found && (found.new_page || found.old_page);
          var pageCard = pg ? vmState.pageCards[pg - 1] : null;
          if (pageCard) {
            var pRect = pageCard.getBoundingClientRect();
            var pageTop = vmScroll.scrollTop + (pRect.top - scrollRect.top) - 18;
            vmScroll.scrollTo({ top: Math.max(0, pageTop), behavior: 'smooth' });
            pageCard.classList.remove('is-flash');
            void pageCard.offsetWidth;
            pageCard.classList.add('is-flash');
            window.setTimeout(function () { pageCard.classList.remove('is-flash'); }, 1400);
          }
        }
      }
    }

    function paintVmHighlightsForPage(idx, forceVisible) {
      var data = vmState.data;
      if (!data) return;
      var layer = vmState.hlLayers[idx];
      var cardEl = vmState.pageCards[idx];
      var tlEl = vmState.textLayers[idx];
      if (!layer || !cardEl || !tlEl) return;

      var pageNum = idx + 1;
      layer.innerHTML = '';

      // Clear any previous DOM refs for items on this page before repopulating
      Object.keys(vmState.hlElementsByItem).forEach(function (k) {
        vmState.hlElementsByItem[k] = (vmState.hlElementsByItem[k] || []).filter(function (el) {
          return el.parentElement !== layer;
        });
      });

      (data.items || []).forEach(function (item) {
        var targetPg = Number(item.new_page) || 0;
        if (targetPg !== pageNum || !item.highlight_text) return;

        var rects = findNormalizedPhraseRects(tlEl, cardEl, item.highlight_text);
        if (rects.length === 0) return;

        if (!vmState.hlElementsByItem[item.id]) vmState.hlElementsByItem[item.id] = [];
        rects.forEach(function (r) {
          var box = document.createElement('div');
          box.className = 'vm-hl vm-hl--' + item.effective_status;
          if (forceVisible || vmHighlightsReadyToShow) box.classList.add('is-visible');
          if (vmState.selectedId === item.id) box.classList.add('is-selected');
          box.setAttribute('data-vm-id', item.id);
          box.title = (item.comment_text || item.category || 'Change') + (item.reason ? ' — ' + item.reason : '');
          box.style.left = (r.x * 100) + '%';
          box.style.top = (r.y * 100) + '%';
          box.style.width = (r.w * 100) + '%';
          box.style.height = (r.h * 100) + '%';
          box.addEventListener('click', function (e) {
            e.stopPropagation();
            selectVmItem(item.id, true);
          });
          layer.appendChild(box);
          vmState.hlElementsByItem[item.id].push(box);
        });
      });
    }

    function paintVmHighlightsOnPages() {
      vmState.hlElementsByItem = {};
      for (var i = 0; i < vmState.hlLayers.length; i += 1) {
        paintVmHighlightsForPage(i, true);
      }
    }

    function renderVmSummaryAndCards() {
      var data = vmState.data;
      if (!data || !diffSummaryRow || !diffListEl) return;

      var counts = { changed: 0, not_changed: 0, needs_check: 0, other_change: 0 };
      (data.items || []).forEach(function (it) {
        if (counts[it.effective_status] !== undefined) counts[it.effective_status] += 1;
      });

      diffSummaryRow.innerHTML = '';
      MERGE_GROUPS.forEach(function (g) {
        var pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'vm-summary-pill vm-summary-pill--' + g.key;
        pill.textContent = g.label + ' (' + counts[g.key] + ')';
        pill.title = 'Jump to ' + g.label;
        pill.addEventListener('click', function () {
          var head = diffListEl.querySelector('[data-vm-group="' + g.key + '"]');
          if (head) head.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        diffSummaryRow.appendChild(pill);
      });
      diffSummaryRow.hidden = false;

      diffListEl.innerHTML = '';

      if (data.no_text) {
        var nt = document.createElement('div');
        nt.className = 'vm-notice-box';
        nt.textContent = data.no_text_message || 'No readable text found in one of these PDFs.';
        diffListEl.appendChild(nt);
        return;
      }

      if (data.no_comments) {
        var nc = document.createElement('div');
        nc.className = 'vm-notice-box';
        nc.textContent = 'No reviewer comments were recorded on v' + data.from_version + '. Unrequested v' + data.to_version + ' edits are shown below under Other changes.';
        diffListEl.appendChild(nc);
      }

      if (data.no_changes) {
        var nch = document.createElement('div');
        nch.className = 'vm-notice-box';
        nch.textContent = 'No text differences were detected between v' + data.from_version + ' and v' + data.to_version + '.';
        diffListEl.appendChild(nch);
      }

      var anyRendered = false;
      MERGE_GROUPS.forEach(function (g) {
        var groupItems = (data.items || []).filter(function (it) { return it.effective_status === g.key; });
        if (groupItems.length === 0) return;
        anyRendered = true;

        var gHead = document.createElement('div');
        gHead.className = 'vm-group-head';
        gHead.setAttribute('data-vm-group', g.key);
        var gLbl = document.createElement('span');
        gLbl.textContent = g.label;
        var gCnt = document.createElement('span');
        gCnt.textContent = String(groupItems.length);
        gHead.appendChild(gLbl);
        gHead.appendChild(gCnt);
        diffListEl.appendChild(gHead);

        groupItems.forEach(function (item) {
          var card = document.createElement('div');
          card.className = 'vm-card vm-card--' + item.effective_status;
          card.setAttribute('data-vm-id', item.id);
          if (vmState.selectedId === item.id) card.classList.add('is-selected');
          card.addEventListener('click', function () {
            selectVmItem(item.id, false);
          });

          var top = document.createElement('div');
          top.className = 'vm-card__top';
          var pg = document.createElement('span');
          pg.className = 'vm-card__pg';
          if (item.old_page && item.new_page) {
            pg.textContent = 'v' + data.from_version + ' p.' + item.old_page + ' → v' + data.to_version + ' p.' + item.new_page;
          } else if (item.new_page) {
            pg.textContent = 'Added in v' + data.to_version + ' p.' + item.new_page;
          } else {
            pg.textContent = 'v' + data.from_version + ' p.' + String(item.old_page || 1);
          }
          var cat = document.createElement('span');
          cat.style.fontSize = '0.68rem';
          cat.style.fontWeight = '700';
          cat.style.color = 'var(--text-muted)';
          cat.textContent = item.category || '';
          top.appendChild(pg);
          top.appendChild(cat);
          card.appendChild(top);

          if (item.comment_text) {
            var cp = document.createElement('p');
            cp.className = 'vm-card__comment';
            cp.textContent = 'v' + data.from_version + ' Comment: ' + item.comment_text;
            card.appendChild(cp);
          }

          if (item.v1_text) {
            var v1Box = document.createElement('div');
            v1Box.className = 'vm-card__kv';
            var v1Lbl = document.createElement('strong');
            v1Lbl.textContent = 'From v' + data.from_version + (item.old_page ? ' (Page ' + item.old_page + ')' : '');
            var v1Txt = document.createElement('span');
            if (Array.isArray(item.diff_parts) && item.diff_parts.length > 0) {
              item.diff_parts.forEach(function (part) {
                if (part.removed) {
                  var del = document.createElement('del');
                  del.className = 'vm-word-del';
                  del.textContent = part.value;
                  v1Txt.appendChild(del);
                } else if (!part.added) {
                  v1Txt.appendChild(document.createTextNode(part.value));
                }
              });
            } else {
              v1Txt.textContent = item.v1_text;
            }
            v1Box.appendChild(v1Lbl);
            v1Box.appendChild(v1Txt);
            card.appendChild(v1Box);
          }

          if (item.v2_text) {
            var v2Box = document.createElement('div');
            v2Box.className = 'vm-card__kv';
            var v2Lbl = document.createElement('strong');
            v2Lbl.textContent = 'In v' + data.to_version + (item.new_page ? ' (Page ' + item.new_page + ')' : '');
            var v2Txt = document.createElement('span');
            if (Array.isArray(item.diff_parts) && item.diff_parts.length > 0) {
              item.diff_parts.forEach(function (part) {
                if (part.added) {
                  var ins = document.createElement('ins');
                  ins.className = 'vm-word-add';
                  ins.textContent = part.value;
                  v2Txt.appendChild(ins);
                } else if (!part.removed) {
                  v2Txt.appendChild(document.createTextNode(part.value));
                }
              });
            } else {
              v2Txt.textContent = item.v2_text;
            }
            v2Box.appendChild(v2Lbl);
            v2Box.appendChild(v2Txt);
            card.appendChild(v2Box);
          }

          if (item.author_response) {
            var arBox = document.createElement('div');
            arBox.className = 'vm-card__kv';
            var arLbl = document.createElement('strong');
            arLbl.textContent = 'Author response (informational only)';
            var arTxt = document.createElement('span');
            arTxt.textContent = item.author_response;
            arBox.appendChild(arLbl);
            arBox.appendChild(arTxt);
            card.appendChild(arBox);
          }

          if (item.reason) {
            var rp = document.createElement('p');
            rp.className = 'vm-card__reason';
            rp.textContent = item.reason;
            card.appendChild(rp);
          }

          // Reviewer override selector (persisted via PATCH /api/papers/:id/merge-override)
          if (item.comment_id) {
            var ovRow = document.createElement('div');
            ovRow.className = 'vm-card__override';
            ovRow.addEventListener('click', function (e) { e.stopPropagation(); });
            var ovLbl = document.createElement('span');
            ovLbl.textContent = item.override_status ? 'Saved override:' : 'Verify status:';
            var ovSel = document.createElement('select');
            ovSel.setAttribute('aria-label', 'Override verification status');
            [
              { v: 'auto', t: 'Auto (' + (item.auto_status.replace('_', ' ')) + ')' },
              { v: 'changed', t: 'Changed' },
              { v: 'not_changed', t: 'Not changed' },
              { v: 'needs_check', t: 'Needs check' },
              { v: 'other_change', t: 'Other changes' },
            ].forEach(function (o) {
              var opt = document.createElement('option');
              opt.value = o.v;
              opt.textContent = o.t;
              ovSel.appendChild(opt);
            });
            ovSel.value = item.override_status || 'auto';
            ovSel.addEventListener('change', function () {
              var nextVal = ovSel.value;
              ovSel.disabled = true;
              fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/merge-override', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  comment_id: item.comment_id,
                  from_version: data.from_version,
                  to_version: data.to_version,
                  override_status: nextVal,
                }),
              })
                .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
                .then(function (res) {
                  ovSel.disabled = false;
                  if (!res.ok) {
                    window.alert((res.d && res.d.error) || 'Could not save override.');
                    ovSel.value = item.override_status || 'auto';
                    return;
                  }
                  item.override_status = res.d.override_status || null;
                  item.effective_status = item.override_status || item.auto_status;
                  renderVmSummaryAndCards();
                  paintVmHighlightsOnPages();
                  revealAllVmHighlightsInstant();
                })
                .catch(function () {
                  ovSel.disabled = false;
                  ovSel.value = item.override_status || 'auto';
                });
            });
            ovRow.appendChild(ovLbl);
            ovRow.appendChild(ovSel);
            card.appendChild(ovRow);
          }

          diffListEl.appendChild(card);
        });
      });

      if (!anyRendered && !data.no_text && !data.no_comments && !data.no_changes) {
        var ep = document.createElement('p');
        ep.style.fontSize = '0.82rem';
        ep.style.color = 'var(--text-muted)';
        ep.style.textAlign = 'center';
        ep.style.margin = '20px 0';
        ep.textContent = 'No comparison items to display.';
        diffListEl.appendChild(ep);
      }
    }

    function renderMergedPdfAndAnimate(paperId, fromV, toV) {
      vmState.renderToken += 1;
      var myToken = vmState.renderToken;
      clearVmTimers();
      if (vmState.oldDoc) { try { vmState.oldDoc.destroy(); } catch (e) {} vmState.oldDoc = null; }
      if (vmState.newDoc) { try { vmState.newDoc.destroy(); } catch (e) {} vmState.newDoc = null; }
      vmState.pageCards = [];
      vmState.textLayers = [];
      vmState.hlLayers = [];
      vmState.hlElementsByItem = {};
      if (vmPagesEl) vmPagesEl.innerHTML = '';
      if (vmSlideLayer) vmSlideLayer.hidden = true;
      if (vmStatus) {
        vmStatus.textContent = 'Merging v' + fromV + ' and v' + toV + '…';
        vmStatus.hidden = false;
      }

      var oldUrl = '/papers/' + encodeURIComponent(String(paperId)) + '/download?version=' + encodeURIComponent(String(fromV)) + '&view=1';
      var newUrl = '/papers/' + encodeURIComponent(String(paperId)) + '/download?version=' + encodeURIComponent(String(toV)) + '&view=1';

      loadPdfJs()
        .then(function (lib) {
          return Promise.all([
            fetch(oldUrl, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }),
            fetch(newUrl, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }),
          ]).then(function (bufs) {
            return Promise.all([
              lib.getDocument({ data: bufs[0] }).promise,
              lib.getDocument({ data: bufs[1] }).promise,
            ]).then(function (docs) { return { lib: lib, oldDoc: docs[0], newDoc: docs[1] }; });
          });
        })
        .then(function (bundle) {
          if (myToken !== vmState.renderToken) return;
          var lib = bundle.lib;
          vmState.oldDoc = bundle.oldDoc;
          vmState.newDoc = bundle.newDoc;

          // Render preview page 1 canvases for the 2-second side-by-side slide animation
          if (vmSlideOldLbl) vmSlideOldLbl.textContent = 'v' + fromV;
          if (vmSlideNewLbl) vmSlideNewLbl.textContent = 'v' + toV;

          function drawSlidePreview(doc, canvasEl) {
            if (!canvasEl) return Promise.resolve();
            return doc.getPage(1).then(function (pg) {
              var vp = pg.getViewport({ scale: 0.72 });
              canvasEl.width = Math.floor(vp.width);
              canvasEl.height = Math.floor(vp.height);
              return pg.render({ canvasContext: canvasEl.getContext('2d'), viewport: vp }).promise;
            });
          }

          var ghosts = (vmState.data && Array.isArray(vmState.data.removedGhosts)) ? vmState.data.removedGhosts : [];
          var hasAnyGhosts = ghosts.length > 0;
          var availW = Math.max(260, (vmScroll ? vmScroll.clientWidth : 700) - (hasAnyGhosts ? 250 : 48));

          // Fast page-1 base viewport so ALL numPages wrappers can be allocated immediately (fixes instant clicking on multi-page PDFs!)
          bundle.newDoc.getPage(1).then(function (p1) {
            if (myToken !== vmState.renderToken) return;
            var vp1Base = p1.getViewport({ scale: 1 });
            var baseScale = Math.max(0.55, Math.min(1.65, availW / vp1Base.width));
            var baseVp = p1.getViewport({ scale: baseScale });
            var dpr = Math.min(window.devicePixelRatio || 1, 2);

            for (var sp = 1; sp <= bundle.newDoc.numPages; sp += 1) {
              var wrap = document.createElement('div');
              wrap.className = 'vm-page-wrap';

              var card = document.createElement('div');
              card.className = 'vm-page-card';
              card.setAttribute('data-vm-page', String(sp));
              card.style.width = Math.floor(baseVp.width) + 'px';
              card.style.height = Math.floor(baseVp.height) + 'px';
              card.style.setProperty('--scale-factor', String(baseScale));
              card.style.setProperty('--total-scale-factor', String(baseScale));

              var badge = document.createElement('span');
              badge.className = 'pdf-page-badge';
              badge.textContent = 'v' + fromV + ' → v' + toV + ' · Page ' + sp;
              card.appendChild(badge);

              var canvas = document.createElement('canvas');
              canvas.width = Math.floor(baseVp.width * dpr);
              canvas.height = Math.floor(baseVp.height * dpr);
              canvas.style.width = Math.floor(baseVp.width) + 'px';
              canvas.style.height = Math.floor(baseVp.height) + 'px';
              card.appendChild(canvas);

              var tlDiv = document.createElement('div');
              tlDiv.className = 'textLayer';
              tlDiv.style.width = Math.floor(baseVp.width) + 'px';
              tlDiv.style.height = Math.floor(baseVp.height) + 'px';
              card.appendChild(tlDiv);

              var hlDiv = document.createElement('div');
              hlDiv.className = 'vm-hl-layer';
              card.appendChild(hlDiv);

              wrap.appendChild(card);

              // Side margin callout chips beside the merged page showing removals and actions done (v1 -> v2)
              var pageGhosts = ghosts.filter(function (g) { return Number(g.page) === sp; });
              if (pageGhosts.length > 0) {
                var gCol = document.createElement('div');
                gCol.className = 'vm-ghost-col';
                pageGhosts.slice(0, 8).forEach(function (g) {
                  var chip = document.createElement('div');
                  var kind = g.kind || 'removed';
                  chip.className = 'vm-ghost-chip vm-ghost-chip--' + kind;
                  if (g.item_id) {
                    chip.classList.add('is-clickable');
                    chip.title = 'Click to highlight details';
                    chip.addEventListener('click', function () {
                      selectVmItem(g.item_id, true);
                    });
                  }
                  var lbl = document.createElement('strong');
                  lbl.textContent = g.label || ('Removed from v' + fromV + ' (p.' + (g.old_page || sp) + ')');
                  chip.appendChild(lbl);
                  if (kind === 'changed' && g.old_text && g.new_text) {
                    var body = document.createElement('div');
                    body.className = 'vm-ghost-chip__diff';
                    var delEl = document.createElement('del');
                    delEl.textContent = g.old_text;
                    var arr = document.createTextNode(' → ');
                    var insEl = document.createElement('ins');
                    insEl.textContent = g.new_text;
                    body.appendChild(delEl);
                    body.appendChild(arr);
                    body.appendChild(insEl);
                    chip.appendChild(body);
                  } else {
                    var txt = document.createElement('span');
                    txt.textContent = g.text;
                    chip.appendChild(txt);
                  }
                  gCol.appendChild(chip);
                });
                wrap.appendChild(gCol);
              }

              if (vmPagesEl) vmPagesEl.appendChild(wrap);
              vmState.pageCards[sp - 1] = card;
              vmState.textLayers[sp - 1] = tlDiv;
              vmState.hlLayers[sp - 1] = hlDiv;
            }

            if (vmStatus) vmStatus.hidden = true;

            // Start the 2s slide-and-merge animation right after page-1 preview draws (do NOT wait for all 43 pages!)
            Promise.all([
              drawSlidePreview(bundle.oldDoc, vmSlideOldCanvas),
              drawSlidePreview(bundle.newDoc, vmSlideNewCanvas),
            ]).then(function () {
              if (myToken !== vmState.renderToken) return;
              playMergeAnimation();
            });

            // Prioritize rendering pages that contain comments/changes first, then all remaining pages cleanly
            var priorityPages = [];
            var seenPages = {};
            (vmState.data && Array.isArray(vmState.data.items) ? vmState.data.items : []).forEach(function (it) {
              var pg = Number(it.new_page || it.old_page) || 1;
              if (pg >= 1 && pg <= bundle.newDoc.numPages && !seenPages[pg]) {
                seenPages[pg] = true;
                priorityPages.push(pg);
              }
            });
            for (var pIdx = 1; pIdx <= bundle.newDoc.numPages; pIdx += 1) {
              if (!seenPages[pIdx]) {
                seenPages[pIdx] = true;
                priorityPages.push(pIdx);
              }
            }

            var renderChain = Promise.resolve();
            priorityPages.forEach(function (pn) {
              renderChain = renderChain.then(function () {
                if (myToken !== vmState.renderToken) return;
                return bundle.newDoc.getPage(pn).then(function (page) {
                  if (myToken !== vmState.renderToken) return;
                  var vp1 = page.getViewport({ scale: 1 });
                  var scale = Math.max(0.55, Math.min(1.65, availW / vp1.width));
                  var vp = page.getViewport({ scale: scale });

                  var card = vmState.pageCards[pn - 1];
                  var tlDiv = vmState.textLayers[pn - 1];
                  var canvas = card ? card.querySelector('canvas') : null;
                  if (!card || !tlDiv || !canvas) return;

                  card.style.width = Math.floor(vp.width) + 'px';
                  card.style.height = Math.floor(vp.height) + 'px';
                  card.style.setProperty('--scale-factor', String(scale));
                  card.style.setProperty('--total-scale-factor', String(scale));
                  canvas.width = Math.floor(vp.width * dpr);
                  canvas.height = Math.floor(vp.height * dpr);
                  canvas.style.width = Math.floor(vp.width) + 'px';
                  canvas.style.height = Math.floor(vp.height) + 'px';
                  tlDiv.style.width = Math.floor(vp.width) + 'px';
                  tlDiv.style.height = Math.floor(vp.height) + 'px';

                  var rTask = page.render({
                    canvasContext: canvas.getContext('2d'),
                    viewport: vp,
                    transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
                  }).promise;
                  var tTask = page.getTextContent().then(function (tc) {
                    if (myToken !== vmState.renderToken) return;
                    if (typeof lib.TextLayer === 'function') {
                      var tl = new lib.TextLayer({ textContentSource: tc, container: tlDiv, viewport: vp });
                      return tl.render();
                    }
                  }).catch(function () {});

                  return Promise.all([rTask, tTask]).then(function () {
                    if (myToken !== vmState.renderToken) return;
                    paintVmHighlightsForPage(pn - 1, vmHighlightsReadyToShow);
                    if (vmState.selectedId) {
                      var selMatch = vmState.hlElementsByItem[vmState.selectedId];
                      if (selMatch && selMatch.length > 0 && selMatch.some(function (el) { return el.parentElement === vmState.hlLayers[pn - 1]; })) {
                        selMatch.forEach(function (el) { el.classList.add('is-selected', 'is-visible'); });
                      }
                    }
                  });
                });
              });
            });
          });
        })
        .catch(function (err) {
          if (myToken !== vmState.renderToken) return;
          if (vmStatus) {
            vmStatus.textContent = 'Unable to load PDFs for Version Merge: ' + ((err && err.message) || 'error');
            vmStatus.hidden = false;
          }
        });
    }

    function runVersionDiff() {
      if (!activePaper || !diffListEl || !diffSummaryRow) return;
      var fromV = Number(diffFromSel.value);
      var toV = Number(diffToSel.value);
      if (!fromV || !toV || fromV === toV) {
        diffSummaryRow.hidden = true;
        diffListEl.innerHTML = '';
        var p = document.createElement('p');
        p.style.fontSize = '0.82rem';
        p.style.color = 'var(--text-muted)';
        p.style.textAlign = 'center';
        p.style.margin = '20px 0';
        p.textContent = 'Choose two different versions to run Version Merge.';
        diffListEl.appendChild(p);
        return;
      }

      showMergePane();
      diffSummaryRow.hidden = true;
      diffListEl.innerHTML = '';
      var loading = document.createElement('p');
      loading.style.fontSize = '0.82rem';
      loading.style.color = 'var(--text-muted)';
      loading.style.textAlign = 'center';
      loading.style.margin = '20px 0';
      loading.textContent = 'Comparing v' + fromV + ' → v' + toV + ' and matching reviewer comments…';
      diffListEl.appendChild(loading);

      fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/merge-compare?from=' + encodeURIComponent(String(fromV)) + '&to=' + encodeURIComponent(String(toV)), {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.d) {
            diffListEl.innerHTML = '';
            var ep = document.createElement('p');
            ep.style.color = '#B91C1C';
            ep.style.fontSize = '0.82rem';
            ep.style.textAlign = 'center';
            ep.textContent = (res.d && res.d.error) || 'Failed to run Version Merge.';
            diffListEl.appendChild(ep);
            if (vmStatus) { vmStatus.textContent = ep.textContent; vmStatus.hidden = false; }
            return;
          }
          vmState.data = res.d;
          vmState.selectedId = null;
          renderVmSummaryAndCards();
          if (res.d.no_text) {
            if (vmPagesEl) vmPagesEl.innerHTML = '';
            if (vmStatus) { vmStatus.textContent = res.d.no_text_message; vmStatus.hidden = false; }
            if (vmSkipBtn) vmSkipBtn.hidden = true;
            if (vmReplayBtn) vmReplayBtn.hidden = true;
            return;
          }
          renderMergedPdfAndAnimate(activePaper.paper_id, fromV, toV);
        })
        .catch(function () {
          diffListEl.innerHTML = '';
          var ep = document.createElement('p');
          ep.style.color = '#B91C1C';
          ep.style.fontSize = '0.82rem';
          ep.style.textAlign = 'center';
          ep.textContent = 'Network error while running Version Merge.';
          diffListEl.appendChild(ep);
        });
    }

    if (diffRunBtn) diffRunBtn.addEventListener('click', runVersionDiff);

    function renderVersionsHistoryList() {
      if (!versionsHistoryListEl) return;
      versionsHistoryListEl.innerHTML = '';
      if (!activePaper || !Array.isArray(paperVersions) || paperVersions.length === 0) return;

      var desc = paperVersions.slice().sort(function (a, b) {
        return Number(b.version_number) - Number(a.version_number);
      });

      desc.forEach(function (v) {
        var vNum = Number(v.version_number) || 1;
        var isLatest = vNum === Number(latestPaperVersion);
        var isViewing = vNum === Number(activeViewerVersion);
        var cCnt = Number(v.comment_count) || 0;

        var card = document.createElement('div');
        card.className = 'versions-history-card' + (isViewing ? ' is-viewing' : '');

        var top = document.createElement('div');
        top.className = 'versions-history-card__top';
        var titleWrap = document.createElement('div');
        titleWrap.className = 'versions-history-card__title';
        var vLbl = document.createElement('span');
        vLbl.textContent = 'Version ' + String(vNum) + ' (v' + String(vNum) + ')';
        titleWrap.appendChild(vLbl);
        if (isLatest) {
          var lBadge = document.createElement('span');
          lBadge.className = 'ver-latest-badge';
          lBadge.textContent = 'Latest';
          titleWrap.appendChild(lBadge);
        }

        var actions = document.createElement('div');
        actions.className = 'versions-history-card__actions';
        var viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = isViewing ? 'btn btn--gold btn--xs' : 'btn btn--outline-navy btn--xs';
        viewBtn.textContent = isViewing ? 'Viewing' : 'View';
        viewBtn.disabled = isViewing;
        viewBtn.addEventListener('click', function () {
          switchViewerToVersion(vNum, true);
        });
        actions.appendChild(viewBtn);

        if (desc.length >= 2) {
          var cmpBtn = document.createElement('button');
          cmpBtn.type = 'button';
          cmpBtn.className = 'btn btn--ghost-navy btn--xs';
          cmpBtn.textContent = 'Compare';
          cmpBtn.title = isLatest
            ? 'Compare previous version with v' + String(vNum)
            : 'Compare v' + String(vNum) + ' with latest v' + String(latestPaperVersion);
          cmpBtn.addEventListener('click', function () {
            var fromNum = isLatest ? Math.max(1, vNum - 1) : vNum;
            var toNum = isLatest ? vNum : Number(latestPaperVersion);
            if (fromNum === toNum) return;
            if (diffFromSel) diffFromSel.value = String(fromNum);
            if (diffToSel) diffToSel.value = String(toNum);
            [diffFromSel, diffToSel].forEach(syncCustomSelect);
            runVersionDiff();
          });
          actions.appendChild(cmpBtn);
        }

        top.appendChild(titleWrap);
        top.appendChild(actions);
        card.appendChild(top);

        var meta = document.createElement('div');
        meta.className = 'versions-history-card__meta';
        var dateSpan = document.createElement('span');
        dateSpan.textContent = v.uploaded_at ? formatDateTime(v.uploaded_at) : '\u2014';
        var cntSpan = document.createElement('span');
        cntSpan.textContent = String(cCnt) + ' comment' + (cCnt === 1 ? '' : 's');
        meta.appendChild(dateSpan);
        meta.appendChild(cntSpan);
        card.appendChild(meta);

        if (v.change_summary) {
          var sumP = document.createElement('p');
          sumP.style.cssText = 'margin:0;font-size:0.75rem;color:var(--text);line-height:1.35;';
          sumP.textContent = String(v.change_summary);
          card.appendChild(sumP);
        }

        versionsHistoryListEl.appendChild(card);
      });
    }

    function loadPaperVersionsForReviewer(paper) {
      var safeId = encodeURIComponent(String(paper.paper_id));
      fetch('/api/papers/' + safeId + '/versions', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var versions = (d && Array.isArray(d.versions) && d.versions.length > 0)
            ? d.versions
            : [{ version_number: Number(paper.current_version) || 1, change_summary: 'Initial submission', comment_count: Number(paper.comment_count) || 0 }];
          paperVersions = versions;
          var asc = versions.slice().sort(function (a, b) { return a.version_number - b.version_number; });
          var desc = asc.slice().reverse();
          var maxVerNum = asc.length > 0 ? Number(asc[asc.length - 1].version_number) || 1 : 1;
          latestPaperVersion = maxVerNum;

          renderCommentVersionChips(asc);

          [sbsOldSel, sbsNewSel, viewerVersionSel, diffFromSel, diffToSel].forEach(function (sel) {
            if (!sel) return;
            sel.innerHTML = '';
            var listOrder = (sel === diffFromSel || sel === diffToSel) ? desc : asc;
            listOrder.forEach(function (v) {
              var opt = document.createElement('option');
              opt.value = String(v.version_number);
              opt.textContent = 'v' + String(v.version_number);
              sel.appendChild(opt);
            });
          });

          if (sideRow3El) sideRow3El.hidden = false;
          if (verWrapEl) verWrapEl.hidden = false;
          if (viewerVersionSel) {
            viewerVersionSel.hidden = false;
            viewerVersionSel.value = String(activeViewerVersion || Number(paper.current_version) || 1);
          }

          if (asc.length >= 2) {
            var oldV = asc[asc.length - 2].version_number;
            var newV = asc[asc.length - 1].version_number;
            var latest = asc[asc.length - 1];
            if (diffFromSel) diffFromSel.value = String(oldV);
            if (diffToSel) diffToSel.value = String(newV);
            if (sbsOldSel) sbsOldSel.value = String(oldV);
            if (sbsNewSel) sbsNewSel.value = String(newV);
            if (toggleSbsBtn) toggleSbsBtn.hidden = false;
            if (verUnseenDot) {
              verUnseenDot.hidden = readStorageFlag(getOpenedVerKey(paper.paper_id, latestPaperVersion));
            }
            showNewVersionToast(paper.paper_id, latestPaperVersion, latest.change_summary || '');
          } else {
            if (toggleSbsBtn) toggleSbsBtn.hidden = true;
            if (verUnseenDot) verUnseenDot.hidden = true;
            dismissVersionToast(false);
          }

          syncReadOnlyVersionState();
          renderVersionsHistoryList();
          [viewerVersionSel, diffFromSel, diffToSel, sbsOldSel, sbsNewSel].forEach(syncCustomSelect);
        })
        .catch(function () {});
    }

    function loadPaperComments(paperId) {
      if (!commentListEl) return;
      commentListEl.innerHTML = '';
      var loadingP = document.createElement('p');
      loadingP.style.fontSize = '0.84rem';
      loadingP.style.color = 'var(--text-muted)';
      loadingP.style.textAlign = 'center';
      loadingP.style.margin = '20px 0';
      loadingP.textContent = 'Loading comments...';
      commentListEl.appendChild(loadingP);

      var filterVal = activeCommentVerFilter || 'this';
      var effectiveParam = filterVal === 'this'
        ? String(Number(activeViewerVersion) || (activePaper ? Number(activePaper.current_version) || 1 : 1))
        : String(filterVal);
      var qStr = '?version=' + encodeURIComponent(effectiveParam);
      if (effectiveParam === 'unresolved') {
        qStr += '&before_version=' + encodeURIComponent(String(Number(latestPaperVersion) || 1));
      }

      fetch('/api/papers/' + encodeURIComponent(String(paperId)) + '/comments' + qStr, {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok) {
            showCommentBox(commentErrEl, (res.d && res.d.error) || 'Could not load comments.');
            return;
          }
          var loadedList = res.d.comments || [];
          if (effectiveParam === 'all') {
            allPaperCommentsCache = loadedList.slice();
            commentsCacheReady = true;
            if (tabCommentsLabel) tabCommentsLabel.textContent = 'Comments (' + loadedList.length + ')';
            updateCommentFilterChipCounts();
            updateVersionHighlightNotice();
            syncFinalApproveState();
            if (sbsGrid && !sbsGrid.hidden) {
              paintSbsReviewerHighlights('old');
              paintSbsReviewerHighlights('new');
            }
          } else {
            fetch('/api/papers/' + encodeURIComponent(String(paperId)) + '/comments?version=all', {
              headers: { Accept: 'application/json' },
              credentials: 'same-origin',
            })
              .then(function (r2) { return r2.json(); })
              .then(function (d2) {
                if (d2 && Array.isArray(d2.comments)) {
                  allPaperCommentsCache = d2.comments.slice();
                  commentsCacheReady = true;
                  if (tabCommentsLabel) tabCommentsLabel.textContent = 'Comments (' + d2.comments.length + ')';
                  if (activePaper) {
                    activePaper.comment_count = d2.comments.length;
                    if (activeRowCountSpan) activeRowCountSpan.textContent = String(activePaper.comment_count);
                    if (activeRowCountBtn) activeRowCountBtn.classList.toggle('has-comments', activePaper.comment_count > 0);
                  }
                  updateCommentFilterChipCounts();
                  updateVersionHighlightNotice();
                  syncFinalApproveState();
                  redrawAllHighlightLayers();
                  if (sbsGrid && !sbsGrid.hidden) {
                    paintSbsReviewerHighlights('old');
                    paintSbsReviewerHighlights('new');
                  }
                }
              })
              .catch(function () {});
          }
          renderComments(loadedList);
        })
        .catch(function () {
          showCommentBox(commentErrEl, 'Network error while loading comments.');
        });
    }

    function openPaperViewer(paper, countBtn, countSpan) {
      if (!panelViewer || !paper) return;
      activePaper = paper;
      activeViewerVersion = Number(paper.current_version) || 1;
      latestPaperVersion = activeViewerVersion;
      highlightsVisible = true;
      activeCommentVerFilter = 'this';
      syncCommentFilterControlsUI();
      pendingJumpComment = null;
      allPaperCommentsCache = [];
      commentsCacheReady = false;
      syncFinalApproveState();
      sbsDiffCache = { key: '', data: null };
      vmState.data = null;
      vmState.selectedId = null;
      langState.cancelled = true;
      if (langState.abortCtrl) { try { langState.abortCtrl.abort(); } catch (e) {} }
      langState.version = activeViewerVersion;
      langState.issuesByPage = {};
      langState.scannedPages = {};
      langState.skippedRefPages = {};
      langState.dictionary = [];
      langState.filter = 'all';
      langState.likelyOnly = true;
      langState.selectedId = null;
      langState.lastScopeText = '';
      setLanguageRunningUI(false);
      if (langUnavailableBox) langUnavailableBox.hidden = true;
      if (langScannedNote) langScannedNote.hidden = true;
      renderLanguageDictionary();
      renderLanguageTab();
      hideMergePane();
      dismissVersionToast(false);
      if (verUnseenDot) verUnseenDot.hidden = true;
      if (hlMenuWrap) hlMenuWrap.hidden = true;
      closeHlMenu();
      if (hlSepEl) hlSepEl.hidden = true;
      syncReadOnlyVersionState();
      if (verNoteEl) verNoteEl.hidden = true;
      if (tabCommentsLabel) tabCommentsLabel.textContent = 'Comments (' + String(Number(paper.comment_count) || 0) + ')';
      activeRowCountBtn = countBtn || null;
      activeRowCountSpan = countSpan || null;
      hideCommentBoxes();
      if (commentForm) commentForm.reset();
      if (commentTextInput) commentTextInput.value = '';
      setCommentCategoryValue('General');
      clearDraftHighlight();
      setComposerExpanded(false, false);
      pageLock.locked = false;
      pageLock.reason = '';
      updateLockUI();

      // Reset to single PDF + Comments tab
      setSideBySideMode(false);
      switchRevPane('comments');

      // Right column open on desktop (>=1100px), closed drawer ready below 1100px
      setRightPanelOpen(!isDrawerViewport(), true);

      var safeId = encodeURIComponent(String(paper.paper_id));
      if (viewerTitleEl) viewerTitleEl.textContent = paper.title || 'Manuscript';
      if (viewerMetaEl) {
        viewerMetaEl.textContent =
          (paper.subject_area || 'General') +
          ' · Due ' + formatDate(paper.review_deadline);
      }
      if (viewerOpenTab) viewerOpenTab.href = '/papers/' + safeId + '/download?view=1';
      if (viewerDownload) viewerDownload.href = '/papers/' + safeId + '/download';

      if (panelPapers) panelPapers.hidden = true;
      if (panelWorkspaceEmpty) panelWorkspaceEmpty.hidden = true;
      if (panelCompare) panelCompare.hidden = true;
      if (panelPassword) panelPassword.hidden = true;
      panelViewer.hidden = false;

      // Remember last opened paper per user and highlight Review Workspace in sidebar
      saveLastWorkspacePaperId(paper.paper_id);
      syncWorkspaceNavMeta();
      setActiveNavTab('workspace');

      // Collapse sidebar to icons & switch to full-height flex workspace
      document.body.classList.add('is-reviewing');
      setSidebarCollapsed(true);
      setOpen(false);

      loadPaperVersionsForReviewer(paper);
      loadPdfDocument(paper.paper_id, activeViewerVersion);
      loadPaperComments(paper.paper_id);
      loadPaperDictionary(paper.paper_id);
    }

    if (viewerBackBtn) {
      viewerBackBtn.addEventListener('click', function () {
        exitReviewMode();
        setActiveNavTab('papers');
        if (panelViewer) panelViewer.hidden = true;
        if (panelWorkspaceEmpty) panelWorkspaceEmpty.hidden = true;
        if (panelPapers) panelPapers.hidden = false;
        if (pageTitle) pageTitle.textContent = 'Assigned Papers';
      });
    }

    if (viewerSummarize) {
      viewerSummarize.addEventListener('click', function () {
        if (activePaper) openSummaryModal(activePaper);
      });
    }

    if (commentForm) {
      commentForm.addEventListener('submit', function (e) {
        e.preventDefault();
        hideCommentBoxes();
        if (!activePaper) return;
        if (isViewingOlderVersion()) {
          showCommentBox(
            commentErrEl,
            'Older version v' + String(activeViewerVersion) + ' is read-only. Switch back to latest (v' + String(latestPaperVersion) + ') to add comments.'
          );
          return;
        }

        clampCommentPageInput();
        var pageVal = commentPageInput ? commentPageInput.value.trim() : '';
        var catVal = document.getElementById('rev-comment-category').value;
        var textVal = commentTextInput ? commentTextInput.value.trim() : '';

        if (pageVal !== '') {
          var pn = Number(pageVal);
          var maxPg = pdfState.totalPages || 999;
          if (!Number.isInteger(pn) || pn < 1 || pn > maxPg) {
            showCommentBox(commentErrEl, 'Page number must be between 1 and ' + maxPg + '.');
            return;
          }
        }
        if (textVal.length < 3) {
          showCommentBox(commentErrEl, 'Please enter at least 3 characters for your comment.');
          return;
        }
        if (commentSubmitBtn) {
          commentSubmitBtn.disabled = true;
          commentSubmitBtn.textContent = 'Posting...';
        }

        fetch('/api/papers/' + encodeURIComponent(String(activePaper.paper_id)) + '/comments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            page_number: pageVal ? Number(pageVal) : null,
            paper_version: activeViewerVersion || (activePaper ? Number(activePaper.current_version) || 1 : 1),
            category: catVal,
            comment_text: textVal,
            selected_text: draftHighlight ? draftHighlight.selectedText : null,
            highlight_rects: draftHighlight ? draftHighlight.rects : null,
          }),
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            if (!res.ok) {
              showCommentBox(commentErrEl, (res.d && res.d.error) || 'Could not save comment.');
              return;
            }
            if (commentTextInput) commentTextInput.value = '';
            setCommentCategoryValue('General');
            clearDraftHighlight();
            if (res.d && res.d.comment && res.d.comment.comment_id) {
              selectedCommentId = res.d.comment.comment_id;
            }
            resumePageAutoFill();
            setComposerExpanded(false, false);
            showCommentBox(commentOkEl, (res.d && res.d.message) || 'Comment posted for the author.');
            // Reload current version's comments & refresh version counts cleanly
            activeCommentVerFilter = 'this';
            syncCommentFilterControlsUI();
            loadPaperComments(activePaper.paper_id);
            loadPaperVersionsForReviewer(activePaper);
            window.setTimeout(function () {
              if (commentOkEl) commentOkEl.hidden = true;
            }, 3500);
          })
          .catch(function () {
            showCommentBox(commentErrEl, 'Network error while posting comment.');
          })
          .finally(function () {
            if (commentSubmitBtn) {
              commentSubmitBtn.textContent = 'Post comment';
              updatePostButtonState();
            }
          });
      });
    }

    // -----------------------------------------------------------------------
    // Compare PDFs UI Wiring
    // -----------------------------------------------------------------------
    var inputA = document.getElementById('pdf-a-input');
    var inputB = document.getElementById('pdf-b-input');
    var paperSelectA = document.getElementById('compare-paper-a');
    var assignedWrap = document.getElementById('compare-assigned-wrap');
    var dropA = document.getElementById('dropzone-a');
    var dropB = document.getElementById('dropzone-b');
    var labelA = document.getElementById('label-pdf-a');
    var labelB = document.getElementById('label-pdf-b');
    var metaA = document.getElementById('meta-pdf-a');
    var metaB = document.getElementById('meta-pdf-b');
    var clearA = document.getElementById('clear-pdf-a');
    var clearB = document.getElementById('clear-pdf-b');
    var compareForm = document.getElementById('compare-form');
    var submitBtn = document.getElementById('compare-submit-btn');
    var resetBtn = document.getElementById('compare-reset-btn');
    var resultCard = document.getElementById('compare-result');

    function updateSlotUI(side, file) {
      var label = side === 'a' ? labelA : labelB;
      var meta = side === 'a' ? metaA : metaB;
      var drop = side === 'a' ? dropA : dropB;
      var clear = side === 'a' ? clearA : clearB;
      var defaultTitle = side === 'a' ? 'Choose PDF 1 or drag & drop' : 'Choose PDF 2 or drag & drop';

      if (file) {
        if (label) label.textContent = file.name;
        if (meta) meta.textContent = formatBytes(file.size) + ' · Ready to compare';
        if (drop) drop.classList.add('has-file');
        if (clear) clear.hidden = false;
      } else {
        if (label) label.textContent = defaultTitle;
        if (meta) meta.textContent = 'PDF only · Max 10 MB';
        if (drop) drop.classList.remove('has-file');
        if (clear) clear.hidden = true;
      }
    }

    function wireDropzone(drop, input, side) {
      if (!drop || !input) return;
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) {
          e.preventDefault();
          drop.classList.add('is-dragover');
        });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) {
          e.preventDefault();
          drop.classList.remove('is-dragover');
        });
      });
      drop.addEventListener('drop', function (e) {
        var files = e.dataTransfer && e.dataTransfer.files;
        if (files && files[0]) {
          input.files = files;
          if (side === 'a' && paperSelectA) paperSelectA.value = '';
          updateSlotUI(side, files[0]);
          hideCompareError();
        }
      });
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (side === 'a' && f && paperSelectA) paperSelectA.value = '';
        updateSlotUI(side, f || null);
        hideCompareError();
      });
    }

    wireDropzone(dropA, inputA, 'a');
    wireDropzone(dropB, inputB, 'b');

    if (paperSelectA) {
      paperSelectA.addEventListener('change', function () {
        hideCompareError();
        if (paperSelectA.value) {
          if (inputA) inputA.value = '';
          var selectedOpt = paperSelectA.options[paperSelectA.selectedIndex];
          if (labelA) labelA.textContent = selectedOpt ? selectedOpt.textContent : 'Assigned Paper';
          if (metaA) metaA.textContent = 'Using your assigned paper from server';
          if (dropA) dropA.classList.add('has-file');
          if (clearA) clearA.hidden = false;
        } else {
          updateSlotUI('a', null);
        }
      });
    }

    if (clearA) {
      clearA.addEventListener('click', function () {
        if (inputA) inputA.value = '';
        if (paperSelectA) paperSelectA.value = '';
        updateSlotUI('a', null);
      });
    }
    if (clearB) {
      clearB.addEventListener('click', function () {
        if (inputB) inputB.value = '';
        updateSlotUI('b', null);
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (inputA) inputA.value = '';
        if (inputB) inputB.value = '';
        if (paperSelectA) paperSelectA.value = '';
        updateSlotUI('a', null);
        updateSlotUI('b', null);
        hideCompareError();
        if (resultCard) resultCard.hidden = true;
      });
    }

    function renderComparison(data) {
      if (!resultCard) return;
      var score = Number(data.overallSimilarity) || 0;
      var color = getGaugeColor(data.verdictTone);

      var gauge = document.getElementById('compare-gauge');
      if (gauge) {
        gauge.style.background =
          'conic-gradient(' + color + ' ' + Math.max(0, Math.min(100, score)) + '%, #E6E1D6 0%)';
      }
      var scoreEl = document.getElementById('compare-score');
      if (scoreEl) {
        scoreEl.textContent = score.toFixed(score % 1 === 0 ? 0 : 1) + '%';
        scoreEl.style.color = color;
      }

      var verdictEl = document.getElementById('compare-verdict');
      if (verdictEl) verdictEl.textContent = data.verdict || 'Comparison Complete';

      var badgeEl = document.getElementById('compare-exact-badge');
      if (badgeEl) {
        if (data.exactMatch) {
          badgeEl.className = 'status-badge status-badge--accepted';
          badgeEl.textContent = 'Exact Same File';
        } else if (data.identicalText) {
          badgeEl.className = 'status-badge status-badge--accepted';
          badgeEl.textContent = '100% Same Text';
        } else {
          badgeEl.className = 'status-badge status-badge--under_review';
          badgeEl.textContent = 'Different Files';
        }
      }

      var descEl = document.getElementById('compare-desc');
      if (descEl) {
        if (data.exactMatch) {
          descEl.textContent = 'Yes — both PDFs are 100% identical (exact same file).';
        } else if (!data.textExtracted) {
          descEl.textContent = 'The two files are not identical bytes, and text could not be extracted to score content similarity.';
        } else if (data.identicalText) {
          descEl.textContent = 'Yes — both PDFs contain 100% identical text.';
        } else {
          descEl.textContent = 'These two PDFs are approximately ' + score.toFixed(score % 1 === 0 ? 0 : 1) + '% similar based on text, phrases, and vocabulary.';
        }
      }

      var noteBox = document.getElementById('compare-note');
      var noteText = document.getElementById('compare-note-text');
      if (noteBox && noteText) {
        if (data.note) {
          noteText.textContent = data.note;
          noteBox.hidden = false;
        } else {
          noteBox.hidden = true;
        }
      }

      var bd = data.breakdown || {};
      var phraseLabel = document.getElementById('bar-phrase-label');
      if (phraseLabel) {
        phraseLabel.textContent = 'Phrase Match (' + String(data.phraseWindow || 5) + '-word sequences)';
      }

      function setBar(idPrefix, val) {
        var v = Number(val) || 0;
        var valEl = document.getElementById(idPrefix + '-val');
        var fillEl = document.getElementById(idPrefix);
        if (valEl) valEl.textContent = v.toFixed(v % 1 === 0 ? 0 : 1) + '%';
        if (fillEl) {
          fillEl.style.width = Math.max(0, Math.min(100, v)) + '%';
          fillEl.style.backgroundColor = color;
        }
      }

      setBar('bar-cosine', bd.cosineSimilarity);
      setBar('bar-phrase', bd.phraseSimilarity);
      setBar('bar-vocab', bd.vocabularySimilarity);

      var fa = data.fileA || {};
      var fb = data.fileB || {};
      document.getElementById('cmp-name-a').textContent = fa.name || '—';
      document.getElementById('cmp-name-b').textContent = fb.name || '—';
      document.getElementById('cmp-size-a').textContent = formatBytes(fa.sizeBytes);
      document.getElementById('cmp-size-b').textContent = formatBytes(fb.sizeBytes);
      document.getElementById('cmp-pages-a').textContent = String(fa.pages || 0);
      document.getElementById('cmp-pages-b').textContent = String(fb.pages || 0);
      document.getElementById('cmp-words-a').textContent = String(fa.wordCount || 0);
      document.getElementById('cmp-words-b').textContent = String(fb.wordCount || 0);
      document.getElementById('cmp-shared').textContent =
        String(bd.sharedWords || 0) + ' shared unique words · ' +
        String(bd.sharedPhrases || 0) + ' matching phrases';

      resultCard.hidden = false;
      resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    if (compareForm) {
      compareForm.addEventListener('submit', function (e) {
        e.preventDefault();
        hideCompareError();

        var fileA = inputA && inputA.files && inputA.files[0];
        var fileB = inputB && inputB.files && inputB.files[0];
        var selectedPaperId = paperSelectA ? paperSelectA.value : '';

        if (!fileA && !selectedPaperId) {
          showCompareError('Please upload PDF Document 1 (or select one of your assigned papers).');
          return;
        }
        if (!fileB) {
          showCompareError('Please upload PDF Document 2 to compare.');
          return;
        }
        if (fileA && fileA.size > 10 * 1024 * 1024) {
          showCompareError('PDF Document 1 exceeds the 10 MB limit.');
          return;
        }
        if (fileB.size > 10 * 1024 * 1024) {
          showCompareError('PDF Document 2 exceeds the 10 MB limit.');
          return;
        }

        var fd = new FormData();
        if (fileA) fd.append('pdf_a', fileA);
        else fd.append('paper_id_a', selectedPaperId);
        fd.append('pdf_b', fileB);

        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Comparing...';
        }

        fetch('/api/compare-pdfs', {
          method: 'POST',
          headers: { Accept: 'application/json', 'X-Requested-With': 'fetch' },
          credentials: 'same-origin',
          body: fd,
        })
          .then(function (res) {
            return res.json().then(function (data) {
              return { ok: res.ok, status: res.status, data: data };
            });
          })
          .then(function (result) {
            if (!result.ok) {
              if (result.status === 401 && result.data && result.data.redirect) {
                window.location.href = result.data.redirect;
                return;
              }
              showCompareError((result.data && result.data.error) || 'Failed to compare PDFs.');
              return;
            }
            renderComparison(result.data);
          })
          .catch(function () {
            showCompareError('Network error while comparing PDFs. Please try again.');
          })
          .finally(function () {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = 'Compare PDFs';
            }
          });
      });
    }

    // -----------------------------------------------------------------------
    // Summary Modal Popup (Gemini AI / Auto fallback)
    // -----------------------------------------------------------------------
    var summaryModal = document.getElementById('summary-modal');
    var summaryTitleEl = document.getElementById('summary-modal-title');
    var summarySubEl = document.getElementById('summary-modal-subtitle');
    var summaryLoadingEl = document.getElementById('summary-loading');
    var summaryErrorEl = document.getElementById('summary-error');
    var summaryContentEl = document.getElementById('summary-content');
    var copySummaryBtn = document.getElementById('copy-summary-btn');
    var closeSummaryBtn = document.getElementById('close-summary-modal-btn');
    var okSummaryBtn = document.getElementById('ok-summary-modal-btn');
    var lastSummaryPlainText = '';

    function closeSummaryModal() {
      if (!summaryModal) return;
      summaryModal.hidden = true;
      if (!document.body.classList.contains('is-reviewing')) {
        document.body.style.overflow = '';
      }
    }

    function openSummaryModal(paper) {
      if (!summaryModal || !paper) return;
      lastSummaryPlainText = '';
      if (summaryTitleEl) summaryTitleEl.textContent = paper.title || 'Paper Summary';
      if (summarySubEl) summarySubEl.textContent = 'Analyzing manuscript PDF...';
      if (summaryLoadingEl) summaryLoadingEl.hidden = false;
      if (summaryErrorEl) summaryErrorEl.hidden = true;
      if (summaryContentEl) summaryContentEl.hidden = true;
      if (copySummaryBtn) {
        copySummaryBtn.hidden = true;
        copySummaryBtn.textContent = 'Copy Summary';
      }

      summaryModal.hidden = false;

      fetch('/api/papers/' + encodeURIComponent(String(paper.paper_id)) + '/summarize', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { ok: res.ok, status: res.status, data: data };
          });
        })
        .then(function (result) {
          if (summaryLoadingEl) summaryLoadingEl.hidden = true;
          if (!result.ok) {
            if (result.status === 401 && result.data && result.data.redirect) {
              window.location.href = result.data.redirect;
              return;
            }
            if (summarySubEl) summarySubEl.textContent = 'Unable to summarize';
            if (summaryErrorEl) {
              var errSpan = summaryErrorEl.querySelector('.alert__text');
              if (errSpan) errSpan.textContent = (result.data && result.data.error) || 'Failed to summarize PDF.';
              summaryErrorEl.hidden = false;
            }
            return;
          }

          var d = result.data;
          if (summarySubEl) {
            summarySubEl.textContent = (d.filename || 'Manuscript Summary') + (d.engine === 'gemini' ? ' · Gemini AI Summary' : '');
          }
          var engineEl = document.getElementById('summary-meta-engine');
          if (engineEl) {
            engineEl.textContent = d.engine === 'gemini' ? 'Gemini AI Summary' : 'Auto Summary';
            engineEl.hidden = false;
          }
          document.getElementById('summary-meta-pages').textContent = String(d.pages || 0) + (d.pages === 1 ? ' page' : ' pages');
          document.getElementById('summary-meta-words').textContent = String(d.wordCount || 0) + ' words';
          document.getElementById('summary-meta-read').textContent = '~' + String(d.readingMinutes || 1) + ' min read';
          document.getElementById('summary-meta-subject').textContent = d.subject_area || 'General';

          var fbNote = document.getElementById('summary-fallback-note');
          var fbText = document.getElementById('summary-fallback-text');
          if (fbNote && fbText) {
            if (d.note) {
              fbText.textContent = d.note;
              fbNote.hidden = false;
            } else {
              fbNote.hidden = true;
            }
          }

          document.getElementById('summary-short-note').textContent = d.shortNote || '—';

          var hlWrap = document.getElementById('summary-highlights-wrap');
          var hlList = document.getElementById('summary-highlights-list');
          var highlights = Array.isArray(d.highlights) ? d.highlights : [];
          if (hlWrap && hlList) {
            hlList.innerHTML = '';
            if (highlights.length > 0) {
              highlights.forEach(function (point) {
                var li = document.createElement('li');
                li.textContent = point;
                hlList.appendChild(li);
              });
              hlWrap.hidden = false;
            } else {
              hlWrap.hidden = true;
            }
          }

          var kwWrap = document.getElementById('summary-keywords-wrap');
          var kwList = document.getElementById('summary-keywords-list');
          var kws = Array.isArray(d.keywords) ? d.keywords : [];
          if (kwWrap && kwList) {
            kwList.innerHTML = '';
            if (kws.length > 0) {
              kws.forEach(function (kw) {
                var chip = document.createElement('span');
                chip.className = 'summary-keyword-chip';
                chip.textContent = kw;
                kwList.appendChild(chip);
              });
              kwWrap.hidden = false;
            } else {
              kwWrap.hidden = true;
            }
          }

          lastSummaryPlainText =
            (d.title || 'Paper Summary') +
            '\n\nShort Note:\n' + (d.shortNote || '') +
            (highlights.length ? '\n\nKey Points:\n- ' + highlights.join('\n- ') : '') +
            (kws.length ? '\n\nKeywords: ' + kws.join(', ') : '');

          if (summaryContentEl) summaryContentEl.hidden = false;
          if (copySummaryBtn) copySummaryBtn.hidden = false;
        })
        .catch(function () {
          if (summaryLoadingEl) summaryLoadingEl.hidden = true;
          if (summarySubEl) summarySubEl.textContent = 'Network error';
          if (summaryErrorEl) {
            var errSpan = summaryErrorEl.querySelector('.alert__text');
            if (errSpan) errSpan.textContent = 'Network error while summarizing PDF. Please try again.';
            summaryErrorEl.hidden = false;
          }
        });
    }

    if (closeSummaryBtn) closeSummaryBtn.addEventListener('click', closeSummaryModal);
    if (okSummaryBtn) okSummaryBtn.addEventListener('click', closeSummaryModal);
    if (summaryModal) {
      summaryModal.addEventListener('click', function (e) {
        if (e.target === summaryModal) closeSummaryModal();
      });
    }
    if (copySummaryBtn) {
      copySummaryBtn.addEventListener('click', function () {
        if (!lastSummaryPlainText || !navigator.clipboard) return;
        navigator.clipboard.writeText(lastSummaryPlainText).then(function () {
          copySummaryBtn.textContent = 'Copied!';
          window.setTimeout(function () {
            copySummaryBtn.textContent = 'Copy Summary';
          }, 1800);
        }).catch(function () {});
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (summaryModal && !summaryModal.hidden) {
          closeSummaryModal();
        } else if (document.body.classList.contains('is-focus-mode')) {
          setFocusMode(false);
        } else if (isDrawerViewport() && workspaceGrid && workspaceGrid.classList.contains('is-drawer-open')) {
          setRightPanelOpen(false);
        }
      }
    });

    // -----------------------------------------------------------------------
    // Load Reviewer Profile, Summary KPIs & Assigned Papers Table
    // -----------------------------------------------------------------------
    var revAllPapers = [];
    var revFilter = 'all';
    var REV_FILTER_LABELS = {
      all: 'All Assigned',
      due_soon: 'Due Soon / Overdue',
      new_revision: 'New Revisions',
      open_comments: 'Open Comments',
    };

    function getDueMeta(dateStr) {
      if (!dateStr) return { text: 'No deadline', cls: 'sj-badge sj-badge--submitted' };
      var d = new Date(dateStr);
      if (isNaN(d.getTime())) return { text: '—', cls: 'sj-badge sj-badge--submitted' };
      var today = new Date();
      today.setHours(0, 0, 0, 0);
      var target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      var diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
      if (diffDays < 0) return { text: 'Overdue (' + Math.abs(diffDays) + 'd)', cls: 'sj-badge sj-badge--due-soon' };
      if (diffDays === 0) return { text: 'Due Today', cls: 'sj-badge sj-badge--due-soon' };
      if (diffDays <= 7) return { text: 'Due in ' + diffDays + 'd', cls: 'sj-badge sj-badge--due-soon' };
      return { text: 'Due ' + formatDate(dateStr), cls: 'sj-badge sj-badge--due' };
    }

    function isDueSoonPaper(p) {
      if (!p.review_deadline) return false;
      var d = new Date(p.review_deadline);
      if (isNaN(d.getTime())) return false;
      var today = new Date();
      today.setHours(0, 0, 0, 0);
      var target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      return Math.round((target - today) / (1000 * 60 * 60 * 24)) <= 7;
    }

    function updateRevStats() {
      var t = document.getElementById('rev-stat-total');
      var du = document.getElementById('rev-stat-due');
      var rv = document.getElementById('rev-stat-revisions');
      var op = document.getElementById('rev-stat-open');
      if (t) t.textContent = String(revAllPapers.length);
      if (du) du.textContent = String(revAllPapers.filter(isDueSoonPaper).length);
      if (rv) rv.textContent = String(revAllPapers.filter(function (p) { return Number(p.version_count) > 1; }).length);
      if (op) op.textContent = String(revAllPapers.filter(function (p) { return (Number(p.open_comment_count) || 0) > 0; }).length);
    }

    function renderRevPapersTable() {
      var loading = document.getElementById('rev-loading');
      var empty = document.getElementById('rev-empty');
      var filteredEmpty = document.getElementById('rev-filtered-empty');
      var wrap = document.getElementById('rev-table-wrap');
      var tbody = document.getElementById('rev-tbody');
      var filterBar = document.getElementById('rev-filter-bar');
      var filterLabel = document.getElementById('rev-filter-label');
      var filterCount = document.getElementById('rev-filter-count');
      if (loading) loading.hidden = true;
      updateRevStats();

      if (revAllPapers.length === 0) {
        if (wrap) wrap.hidden = true;
        if (filterBar) filterBar.hidden = true;
        if (filteredEmpty) filteredEmpty.hidden = true;
        if (empty) empty.hidden = false;
        return;
      }
      if (empty) empty.hidden = true;

      var list = revAllPapers.filter(function (p) {
        if (revFilter === 'due_soon') return isDueSoonPaper(p);
        if (revFilter === 'new_revision') return Number(p.version_count) > 1;
        if (revFilter === 'open_comments') return (Number(p.open_comment_count) || 0) > 0;
        return true;
      });

      if (filterBar) {
        filterBar.hidden = revFilter === 'all';
        if (filterLabel) filterLabel.textContent = REV_FILTER_LABELS[revFilter] || 'All Assigned';
        if (filterCount) filterCount.textContent = String(list.length);
      }

      if (list.length === 0) {
        if (wrap) wrap.hidden = true;
        if (filteredEmpty) filteredEmpty.hidden = false;
        return;
      }
      if (filteredEmpty) filteredEmpty.hidden = true;
      if (wrap) wrap.hidden = false;
      tbody.innerHTML = '';

      list.forEach(function (p) {
        var tr = document.createElement('tr');
        tr.className = 'paper-row-clickable';
        tr.title = 'Click to open PDF.js Review Workspace';

        var tdTitle = document.createElement('td');
        var tDiv = document.createElement('div');
        tDiv.className = 'paper-title-cell';
        tDiv.textContent = p.title || 'Untitled';
        tdTitle.appendChild(tDiv);

        var tdSub = document.createElement('td');
        tdSub.textContent = p.subject_area || '—';

        var tdVer = document.createElement('td');
        tdVer.className = 'cell-nowrap';
        var vp = document.createElement('span');
        vp.className = 'sj-badge sj-badge--version';
        vp.textContent = 'v' + String(p.current_version || 1);
        tdVer.appendChild(vp);
        if (Number(p.version_count) > 1) {
          var newBadge = document.createElement('span');
          newBadge.className = 'version-new-pill';
          newBadge.textContent = 'New';
          newBadge.title = p.latest_version_summary || 'Author uploaded a revised version';
          tdVer.appendChild(newBadge);
        }

        var tdDead = document.createElement('td');
        tdDead.className = 'cell-nowrap';
        var dueMeta = getDueMeta(p.review_deadline);
        var dueBadge = document.createElement('span');
        dueBadge.className = dueMeta.cls;
        dueBadge.textContent = dueMeta.text;
        tdDead.appendChild(dueBadge);

        var tdStatus = document.createElement('td');
        tdStatus.className = 'cell-nowrap';
        var REV_STATUS_LABELS = {
          submitted: 'Submitted',
          under_review: 'Under Review',
          revision_required: 'Revision Required',
          ready_to_publish: 'Ready to Publish',
          accepted: 'Accepted',
          rejected: 'Rejected',
          published: 'Published',
        };
        var stKey = REV_STATUS_LABELS[p.current_status] ? p.current_status : 'under_review';
        var badge = document.createElement('span');
        badge.className = 'sj-badge sj-badge--' + stKey;
        badge.textContent = REV_STATUS_LABELS[stKey];
        tdStatus.appendChild(badge);

        var cCount = Number(p.comment_count) || 0;
        var tdComments = document.createElement('td');
        tdComments.className = 'cell-nowrap';
        var cBtn = document.createElement('button');
        cBtn.type = 'button';
        cBtn.className = 'comment-count-btn' + (cCount > 0 ? ' has-comments' : '');
        cBtn.title = 'View PDF & add comments';
        cBtn.appendChild(makeIconSvg('comment'));
        var cSpan = document.createElement('span');
        cSpan.textContent = String(cCount);
        cBtn.appendChild(cSpan);
        cBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          openPaperViewer(p, cBtn, cSpan);
        });
        tdComments.appendChild(cBtn);

        var tdAct = document.createElement('td');
        tdAct.className = 'cell-nowrap';
        var acts = document.createElement('div');
        acts.className = 'table-actions';
        var safeId = encodeURIComponent(String(p.paper_id));

        var vl = document.createElement('button');
        vl.type = 'button';
        vl.className = 'btn btn--outline-blue btn--icon';
        vl.title = 'Open PDF & Comments';
        vl.setAttribute('aria-label', 'Open PDF and Comments');
        vl.appendChild(makeIconSvg('eye'));
        vl.addEventListener('click', function (e) {
          e.stopPropagation();
          openPaperViewer(p, cBtn, cSpan);
        });

        var dl = document.createElement('a');
        dl.className = 'btn btn--blue btn--icon';
        dl.href = '/papers/' + safeId + '/download';
        dl.title = 'Download PDF';
        dl.setAttribute('aria-label', 'Download PDF');
        dl.appendChild(makeIconSvg('download'));
        dl.addEventListener('click', function (e) { e.stopPropagation(); });

        var sumBtn = document.createElement('button');
        sumBtn.type = 'button';
        sumBtn.className = 'btn btn--gold btn--xs';
        sumBtn.appendChild(makeIconSvg('sparkle'));
        var sumLbl = document.createElement('span');
        sumLbl.textContent = 'Summarize';
        sumBtn.appendChild(sumLbl);
        sumBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          openSummaryModal(p);
        });

        acts.appendChild(vl);
        acts.appendChild(dl);
        acts.appendChild(sumBtn);
        tdAct.appendChild(acts);

        tr.addEventListener('click', function () {
          openPaperViewer(p, cBtn, cSpan);
        });

        tr.appendChild(tdTitle);
        tr.appendChild(tdSub);
        tr.appendChild(tdVer);
        tr.appendChild(tdDead);
        tr.appendChild(tdStatus);
        tr.appendChild(tdComments);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
      });
    }

    function applyRevFilter(f) {
      revFilter = REV_FILTER_LABELS[f] ? f : 'all';
      document.querySelectorAll('[data-rev-filter]').forEach(function (btn) {
        var active = btn.getAttribute('data-rev-filter') === revFilter;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderRevPapersTable();
    }

    document.querySelectorAll('[data-rev-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyRevFilter(btn.getAttribute('data-rev-filter'));
      });
    });
    var revFilterClear = document.getElementById('rev-filter-clear');
    var revEmptyReset = document.getElementById('rev-empty-reset');
    if (revFilterClear) revFilterClear.addEventListener('click', function () { applyRevFilter('all'); });
    if (revEmptyReset) revEmptyReset.addEventListener('click', function () { applyRevFilter('all'); });

    fetch('/api/me', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.loggedIn || !data.user) {
          window.location.href = '/login';
          return;
        }
        var u = data.user;
        currentReviewerUserKey = String(u.user_id || u.email || 'anon');
        document.getElementById('rev-name').textContent = u.full_name || 'Reviewer';
        document.getElementById('rev-avatar').textContent = getInitials(u.full_name);
        document.getElementById('rev-sub').textContent = u.full_name + ' — Peer Reviewer';

        return fetch('/api/reviewer/papers', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      })
      .then(function (r) { return r ? r.json() : null; })
      .then(function (data) {
        revAllPapers = (data && data.papers) || [];
        if (paperSelectA && assignedWrap && revAllPapers.length > 0) {
          assignedWrap.hidden = false;
          revAllPapers.forEach(function (p) {
            var opt = document.createElement('option');
            opt.value = String(p.paper_id);
            opt.textContent = (p.title || 'Paper #' + p.paper_id) + ' (v' + String(p.current_version || 1) + ')';
            paperSelectA.appendChild(opt);
          });
        }
        renderRevPapersTable();
        syncWorkspaceNavMeta();
        if (panelWorkspaceEmpty && !panelWorkspaceEmpty.hidden) {
          var lastIdNow = readLastWorkspacePaperId();
          var targetNow = findAssignedPaperById(lastIdNow);
          if (targetNow) openPaperViewer(targetNow);
          else renderWorkspaceEmptyPicker();
        }
      })
      .catch(function () {});
  });
})();
