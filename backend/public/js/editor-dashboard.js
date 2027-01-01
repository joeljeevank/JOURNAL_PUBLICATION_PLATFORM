/* Editorial Dashboard (Managing Editor & Associate Editor) — Papers, Reviewers & Assign Modal */
(function () {
  'use strict';

  var ROLE_LABELS = {
    managing_editor: 'Managing Editor',
    associate_editor: 'Associate Editor',
    editor: 'Editor',
    admin: 'Administrator',
  };

  var STATUS_LABELS = {
    submitted: 'Submitted',
    under_review: 'Under Review',
    revision_required: 'Revision Required',
    ready_to_publish: 'Ready to Publish',
    accepted: 'Accepted',
    rejected: 'Rejected',
    published: 'Published',
  };

  var ASSIGN_LABELS = {
    unassigned: 'Unassigned',
    not_invited: 'Not Invited',
    pending: 'Pending',
    accepted: 'Accepted',
    declined: 'Declined',
  };

  var allPapers = [];
  var allReviewers = [];
  var currentUserRole = '';
  var activeAssignPaper = null;
  var editingReviewerId = null;
  var openEditReviewerHandler = null;
  var edFilter = 'all';
  var unreadNotifications = [];
  var hasShownEntryToast = false;
  var entryToastTimer = null;

  function renderEditorNotifications(notifications) {
    unreadNotifications = Array.isArray(notifications) ? notifications.slice() : [];
    var banner = document.getElementById('ed-notif-banner');
    var listEl = document.getElementById('ed-notif-list');
    var cntEl = document.getElementById('ed-notif-count');
    var bellWrap = document.getElementById('ed-notif-bell-wrap');
    var bellBtn = document.getElementById('ed-notif-bell');
    var bellBadge = document.getElementById('ed-notif-badge');
    var popList = document.getElementById('ed-notif-popover-list');
    var popDismiss = document.getElementById('ed-popover-dismiss');

    if (currentUserRole !== 'managing_editor') {
      if (bellWrap) bellWrap.hidden = true;
      if (banner) banner.hidden = true;
      return;
    }

    if (bellWrap) bellWrap.hidden = false;

    var readyPapers = allPapers.filter(function (p) { return p.current_status === 'ready_to_publish'; });
    var unreadCount = unreadNotifications.length;

    if (bellBadge) {
      if (unreadCount > 0) {
        bellBadge.textContent = String(unreadCount);
        bellBadge.hidden = false;
      } else if (readyPapers.length > 0) {
        bellBadge.textContent = String(readyPapers.length);
        bellBadge.hidden = false;
      } else {
        bellBadge.hidden = true;
      }
    }
    if (bellBtn) {
      bellBtn.classList.toggle('has-unread', unreadCount > 0 || readyPapers.length > 0);
    }

    // Populate Bell Popover (shows unread notifications, plus any pending Ready to Publish items)
    if (popList) {
      popList.innerHTML = '';
      if (popDismiss) popDismiss.hidden = unreadCount === 0;
      var itemsToShow = unreadNotifications.length > 0
        ? unreadNotifications.map(function (n) {
            return {
              paper_id: n.paper_id,
              title: n.title || 'Approved by Reviewer',
              message: n.message || '',
              isUnread: true,
              created_at: n.created_at,
            };
          })
        : readyPapers.map(function (p) {
            return {
              paper_id: p.paper_id,
              title: 'Approved by Reviewer: ' + (p.title || 'Manuscript #' + p.paper_id),
              message: 'Approved by ' + (p.approved_by_name || p.assigned_reviewer_name || 'Reviewer') + ' (v' + String(p.approved_version || p.current_version || 1) + '). Ready for publication.',
              isUnread: false,
              created_at: p.approved_at,
            };
          });

      if (itemsToShow.length === 0) {
        var emptyPop = document.createElement('p');
        emptyPop.className = 'ed-notif-popover__empty';
        emptyPop.textContent = 'No new reviewer approvals right now.';
        popList.appendChild(emptyPop);
      } else {
        itemsToShow.forEach(function (item) {
          var row = document.createElement('div');
          row.className = 'ed-notif-popover__item' + (item.isUnread ? ' is-unread' : '');
          var strong = document.createElement('strong');
          strong.textContent = item.title;
          var msg = document.createElement('p');
          msg.textContent = item.message;
          var foot = document.createElement('div');
          foot.className = 'ed-notif-popover__foot';
          var dtSpan = document.createElement('span');
          dtSpan.textContent = item.created_at ? formatDate(item.created_at) : '';
          var actLink = document.createElement('a');
          actLink.className = 'btn btn--gold btn--xs';
          actLink.href = '/editor/publish/' + encodeURIComponent(String(item.paper_id));
          actLink.textContent = 'Review & Publish';
          foot.appendChild(dtSpan);
          foot.appendChild(actLink);
          row.appendChild(strong);
          row.appendChild(msg);
          row.appendChild(foot);
          popList.appendChild(row);
        });
      }
    }

    // Populate inline Submitted Papers notification banner
    if (banner && listEl) {
      if (unreadNotifications.length === 0) {
        banner.hidden = true;
        listEl.innerHTML = '';
      } else {
        if (cntEl) cntEl.textContent = '(' + unreadNotifications.length + ' unread)';
        listEl.innerHTML = '';
        unreadNotifications.forEach(function (n) {
          var item = document.createElement('div');
          item.className = 'ed-notif-item';
          var copy = document.createElement('div');
          copy.className = 'ed-notif-item__copy';
          var strong = document.createElement('strong');
          strong.textContent = n.title || 'Approved by Reviewer';
          var p = document.createElement('p');
          p.textContent = n.message || '';
          copy.appendChild(strong);
          copy.appendChild(p);
          var link = document.createElement('a');
          link.className = 'btn btn--gold btn--xs';
          link.href = '/editor/publish/' + encodeURIComponent(String(n.paper_id));
          link.textContent = 'Review & Publish';
          item.appendChild(copy);
          item.appendChild(link);
          listEl.appendChild(item);
        });
        banner.hidden = false;
      }
    }

    // Show immediate entry notification toast when Managing Editor enters the dashboard
    if (!hasShownEntryToast && (unreadCount > 0 || readyPapers.length > 0)) {
      hasShownEntryToast = true;
      showEntryToast(unreadNotifications, readyPapers);
    }
  }

  function showEntryToast(unread, readyList) {
    var toast = document.getElementById('ed-entry-toast');
    var msgEl = document.getElementById('ed-entry-toast-msg');
    var ctaEl = document.getElementById('ed-entry-toast-cta');
    if (!toast || !msgEl || !ctaEl) return;

    var count = unread.length > 0 ? unread.length : readyList.length;
    if (unread.length === 1) {
      msgEl.textContent = unread[0].title + ' — ' + (unread[0].message || 'Ready to Publish.');
      ctaEl.href = '/editor/publish/' + encodeURIComponent(String(unread[0].paper_id));
      ctaEl.textContent = 'Review & Publish';
    } else if (readyList.length === 1) {
      var rp = readyList[0];
      var revName = rp.approved_by_name || rp.assigned_reviewer_name || 'Reviewer';
      msgEl.textContent = '"' + (rp.title || 'Manuscript #' + rp.paper_id) + '" was approved by ' + revName + ' and is Ready to Publish.';
      ctaEl.href = '/editor/publish/' + encodeURIComponent(String(rp.paper_id));
      ctaEl.textContent = 'Review & Publish';
    } else {
      msgEl.textContent = count + ' manuscripts approved by reviewers are ready for Managing Editor publication.';
      ctaEl.href = '#ready-queue';
      ctaEl.textContent = 'View Ready Queue';
      ctaEl.onclick = function (ev) {
        ev.preventDefault();
        toast.hidden = true;
        var readyBtn = document.querySelector('[data-ed-filter="ready_to_publish"]');
        if (readyBtn) readyBtn.click();
      };
    }

    toast.hidden = false;
    window.clearTimeout(entryToastTimer);
    entryToastTimer = window.setTimeout(function () {
      toast.hidden = true;
    }, 9000);
  }

  function getEditorDueMeta(dateStr) {
    if (!dateStr) return null;
    var d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return { text: 'Overdue (' + Math.abs(diffDays) + 'd)', cls: 'sj-badge sj-badge--due-soon' };
    if (diffDays === 0) return { text: 'Due Today', cls: 'sj-badge sj-badge--due-soon' };
    if (diffDays <= 7) return { text: 'Due in ' + diffDays + 'd', cls: 'sj-badge sj-badge--due-soon' };
    return { text: 'Due ' + formatDate(dateStr), cls: 'sj-badge sj-badge--due' };
  }

  function isPaperUnderReview(p) {
    return p.current_status === 'under_review' || p.current_status === 'revision_required';
  }

  function updateEditorStats() {
    var elT = document.getElementById('ed-stat-total');
    var elU = document.getElementById('ed-stat-unassigned');
    var elP = document.getElementById('ed-stat-pending');
    var elR = document.getElementById('ed-stat-review');
    var elReady = document.getElementById('ed-stat-ready');
    var elPub = document.getElementById('ed-stat-published');
    if (elT) elT.textContent = String(allPapers.length);
    if (elU) elU.textContent = String(allPapers.filter(function (p) { return !p.assigned_reviewer_id && p.current_status !== 'published' && p.current_status !== 'rejected'; }).length);
    if (elP) elP.textContent = String(allPapers.filter(function (p) { return p.review_assignment_status === 'pending' && p.current_status !== 'published' && p.current_status !== 'rejected'; }).length);
    if (elR) elR.textContent = String(allPapers.filter(isPaperUnderReview).length);
    if (elReady) elReady.textContent = String(allPapers.filter(function (p) { return p.current_status === 'ready_to_publish'; }).length);
    if (elPub) elPub.textContent = String(allPapers.filter(function (p) { return p.current_status === 'published'; }).length);
  }

  function getInitials(name) {
    var parts = String(name || 'E')
      .replace(/\b(Dr|Prof|Mr|Ms|Mrs)\.?\b/gi, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return 'E';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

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
    } else if (kind === 'assign') {
      svg.innerHTML = '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>';
    }
    return svg;
  }

  function showAlert(id, msg) {
    var el = document.getElementById(id);
    if (!el) return;
    var textEl = el.querySelector('.alert__text');
    if (textEl) textEl.textContent = msg;
    el.hidden = false;
  }

  function hideAlert(id) {
    var el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  function setFieldError(inputId, msg) {
    var input = document.getElementById(inputId);
    var errEl = document.getElementById('err-' + inputId);
    if (input) {
      if (msg) input.classList.add('is-invalid');
      else input.classList.remove('is-invalid');
    }
    if (errEl) errEl.textContent = msg || '';
  }

  function buildAssignBadge(statusKey) {
    var key = ASSIGN_LABELS[statusKey] ? statusKey : 'unassigned';
    var span = document.createElement('span');
    var cssTone =
      key === 'accepted'
        ? 'accepted'
        : key === 'declined'
          ? 'rejected'
          : key === 'pending'
            ? 'revision_required'
            : 'submitted';
    span.className = 'status-badge status-badge--' + cssTone;
    span.textContent = ASSIGN_LABELS[key];
    return span;
  }

  // -------------------------------------------------------------------------
  // Submitted Papers
  // -------------------------------------------------------------------------
  function renderPapers(query, openAssignModal) {
    var loadingEl = document.getElementById('editor-papers-loading');
    var emptyEl = document.getElementById('editor-papers-empty');
    var tableWrap = document.getElementById('editor-papers-table-wrap');
    var tbody = document.getElementById('editor-papers-tbody');
    var countEl = document.getElementById('editor-papers-count');

    if (loadingEl) loadingEl.hidden = true;
    updateEditorStats();

    var q = String(query || '').trim().toLowerCase();
    var filtered = allPapers.filter(function (p) {
      if (edFilter === 'unassigned' && (p.assigned_reviewer_id || p.current_status === 'published' || p.current_status === 'rejected')) return false;
      if (edFilter === 'pending_invite' && (p.review_assignment_status !== 'pending' || p.current_status === 'published' || p.current_status === 'rejected')) return false;
      if (edFilter === 'under_review' && !isPaperUnderReview(p)) return false;
      if (edFilter === 'ready_to_publish' && p.current_status !== 'ready_to_publish') return false;
      if (edFilter === 'published' && p.current_status !== 'published') return false;
      if (!q) return true;
      return (
        String(p.title || '').toLowerCase().includes(q) ||
        String(p.author_name || '').toLowerCase().includes(q) ||
        String(p.author_email || '').toLowerCase().includes(q) ||
        String(p.subject_area || '').toLowerCase().includes(q) ||
        String(p.keywords || '').toLowerCase().includes(q) ||
        String(p.assigned_reviewer_name || '').toLowerCase().includes(q)
      );
    });

    var clearFilterBtn = document.getElementById('ed-filter-clear');
    if (clearFilterBtn) clearFilterBtn.hidden = edFilter === 'all';

    if (countEl) {
      countEl.textContent =
        filtered.length === allPapers.length
          ? (allPapers.length === 1 ? '1 manuscript' : allPapers.length + ' manuscripts')
          : filtered.length + ' of ' + allPapers.length + ' manuscripts';
    }

    if (filtered.length === 0) {
      if (tableWrap) tableWrap.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    if (tableWrap) tableWrap.hidden = false;

    tbody.innerHTML = '';

    filtered.forEach(function (paper) {
      var tr = document.createElement('tr');

      var tdTitle = document.createElement('td');
      var titleDiv = document.createElement('div');
      titleDiv.className = 'paper-title-cell';
      titleDiv.textContent = paper.title || 'Untitled Manuscript';
      tdTitle.appendChild(titleDiv);

      if (paper.original_filename) {
        var fileSpan = document.createElement('span');
        fileSpan.className = 'paper-file-meta';
        fileSpan.textContent = paper.original_filename;
        tdTitle.appendChild(fileSpan);
      }

      var tdAuthor = document.createElement('td');
      var authorName = document.createElement('div');
      authorName.style.fontWeight = '600';
      authorName.style.color = '#0B2545';
      authorName.textContent = paper.author_name || '—';
      tdAuthor.appendChild(authorName);
      if (paper.author_email) {
        var authorEmail = document.createElement('span');
        authorEmail.className = 'paper-file-meta';
        authorEmail.textContent = paper.author_email;
        tdAuthor.appendChild(authorEmail);
      }

      var tdSubject = document.createElement('td');
      tdSubject.textContent = paper.subject_area || '—';

      var tdDate = document.createElement('td');
      tdDate.className = 'cell-nowrap';
      tdDate.textContent = formatDate(paper.submitted_at);

      var tdVersion = document.createElement('td');
      tdVersion.className = 'cell-nowrap';
      var verPill = document.createElement('span');
      verPill.className = 'version-pill';
      verPill.textContent = 'v' + String(paper.current_version || 1);
      tdVersion.appendChild(verPill);

      var tdStatus = document.createElement('td');
      tdStatus.className = 'cell-nowrap';
      var statusKey = STATUS_LABELS[paper.current_status]
        ? paper.current_status
        : 'submitted';
      var badge = document.createElement('span');
      badge.className = 'status-badge status-badge--' + statusKey;
      badge.textContent = STATUS_LABELS[statusKey];
      tdStatus.appendChild(badge);

      // Assigned Reviewer column
      var tdAssigned = document.createElement('td');
      if (paper.assigned_reviewer_name) {
        var rName = document.createElement('div');
        rName.style.fontWeight = '600';
        rName.style.color = '#0B2545';
        rName.textContent = paper.assigned_reviewer_name;
        tdAssigned.appendChild(rName);

        var rMeta = document.createElement('div');
        rMeta.style.marginTop = '4px';
        rMeta.appendChild(buildAssignBadge(paper.review_assignment_status || 'pending'));
        tdAssigned.appendChild(rMeta);

        if (paper.review_deadline) {
          var dm = getEditorDueMeta(paper.review_deadline);
          if (dm) {
            var rDead = document.createElement('span');
            rDead.className = dm.cls;
            rDead.style.marginTop = '4px';
            rDead.textContent = dm.text;
            tdAssigned.appendChild(rDead);
          }
        }
      } else {
        var un = document.createElement('span');
        un.style.color = '#525B66';
        un.style.fontSize = '0.86rem';
        un.textContent = 'Unassigned';
        tdAssigned.appendChild(un);
      }

      // View / Download / Assign actions
      var tdActions = document.createElement('td');
      var actionsDiv = document.createElement('div');
      actionsDiv.className = 'table-actions';

      var safeId = encodeURIComponent(String(paper.paper_id));

      var viewLink = document.createElement('a');
      viewLink.className = 'btn btn--outline-blue btn--icon';
      viewLink.href = '/papers/' + safeId + '/download?view=1';
      viewLink.target = '_blank';
      viewLink.rel = 'noopener noreferrer';
      viewLink.title = 'View PDF';
      viewLink.setAttribute('aria-label', 'View PDF');
      viewLink.appendChild(makeIconSvg('eye'));

      var dlLink = document.createElement('a');
      dlLink.className = 'btn btn--blue btn--icon';
      dlLink.href = '/papers/' + safeId + '/download';
      dlLink.title = 'Download PDF';
      dlLink.setAttribute('aria-label', 'Download PDF');
      dlLink.appendChild(makeIconSvg('download'));

      actionsDiv.appendChild(viewLink);
      actionsDiv.appendChild(dlLink);

      if (currentUserRole === 'managing_editor') {
        if (paper.current_status === 'ready_to_publish') {
          var pubLink = document.createElement('a');
          pubLink.className = 'btn btn--gold btn--xs';
          pubLink.href = '/editor/publish/' + safeId;
          pubLink.textContent = 'Review & Publish';
          actionsDiv.appendChild(pubLink);
        } else if (paper.current_status === 'published') {
          var articleLink = document.createElement('a');
          articleLink.className = 'btn btn--outline-navy btn--xs';
          articleLink.href = '/published/' + safeId;
          articleLink.target = '_blank';
          articleLink.rel = 'noopener noreferrer';
          articleLink.textContent = 'View Article';
          actionsDiv.appendChild(articleLink);
        } else {
          var assignBtn = document.createElement('button');
          assignBtn.type = 'button';
          assignBtn.className = 'btn btn--gold btn--xs';
          assignBtn.appendChild(makeIconSvg('assign'));
          var assignLbl = document.createElement('span');
          assignLbl.textContent = paper.assigned_reviewer_id ? 'Reassign' : 'Assign';
          assignBtn.appendChild(assignLbl);
          assignBtn.addEventListener('click', function () {
            if (openAssignModal) openAssignModal(paper);
          });
          actionsDiv.appendChild(assignBtn);
        }
      } else if (paper.current_status === 'published') {
        var edArtLink = document.createElement('a');
        edArtLink.className = 'btn btn--outline-navy btn--xs';
        edArtLink.href = '/published/' + safeId;
        edArtLink.target = '_blank';
        edArtLink.rel = 'noopener noreferrer';
        edArtLink.textContent = 'View Article';
        actionsDiv.appendChild(edArtLink);
      }

      tdActions.appendChild(actionsDiv);

      tr.appendChild(tdTitle);
      tr.appendChild(tdAuthor);
      tr.appendChild(tdSubject);
      tr.appendChild(tdDate);
      tr.appendChild(tdVersion);
      tr.appendChild(tdStatus);
      tr.appendChild(tdAssigned);
      tr.appendChild(tdActions);
      tbody.appendChild(tr);
    });
  }

  function loadEditorPapers(openAssignModal) {
    var loadingEl = document.getElementById('editor-papers-loading');
    var searchEl = document.getElementById('editor-papers-search');
    hideAlert('editor-papers-error');
    if (loadingEl) loadingEl.hidden = false;

    fetch('/api/editor/papers', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, status: res.status, data: data };
        });
      })
      .then(function (result) {
        if ((result.status === 401 || result.status === 403) && result.data && result.data.redirect) {
          window.location.href = result.data.redirect;
          return;
        }
        if (!result.ok) {
          if (loadingEl) loadingEl.hidden = true;
          showAlert(
            'editor-papers-error',
            (result.data && result.data.error) || 'Unable to load submitted papers.'
          );
          return;
        }
        allPapers = result.data.papers || [];
        renderEditorNotifications(result.data.notifications || []);
        renderPapers(searchEl ? searchEl.value : '', openAssignModal);
      })
      .catch(function () {
        if (loadingEl) loadingEl.hidden = true;
        showAlert('editor-papers-error', 'Network error while loading submitted papers.');
      });
  }

  // -------------------------------------------------------------------------
  // Reviewers (Managing Editor only)
  // -------------------------------------------------------------------------
  function renderReviewers(reviewers) {
    var emptyEl = document.getElementById('reviewers-empty');
    var tableWrap = document.getElementById('reviewers-table-wrap');
    var tbody = document.getElementById('reviewers-tbody');

    if (!reviewers || reviewers.length === 0) {
      if (tableWrap) tableWrap.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    if (tableWrap) tableWrap.hidden = false;

    tbody.innerHTML = '';

    reviewers.forEach(function (rev) {
      var tr = document.createElement('tr');

      var tdName = document.createElement('td');
      var nameDiv = document.createElement('div');
      nameDiv.style.fontWeight = '600';
      nameDiv.style.color = '#0B2545';
      nameDiv.textContent = rev.name || '—';
      tdName.appendChild(nameDiv);

      var tdDesig = document.createElement('td');
      tdDesig.textContent = rev.designation || '—';

      var tdDept = document.createElement('td');
      tdDept.textContent = rev.department || '—';

      var tdSpec = document.createElement('td');
      tdSpec.textContent = rev.specialization || '—';

      var tdEmail = document.createElement('td');
      tdEmail.textContent = rev.college_email || '—';

      var tdPhone = document.createElement('td');
      tdPhone.className = 'cell-nowrap';
      tdPhone.textContent = rev.phone || '—';

      var tdStatus = document.createElement('td');
      tdStatus.className = 'cell-nowrap';
      tdStatus.appendChild(buildAssignBadge(rev.invitation_status || 'not_invited'));

      var tdDate = document.createElement('td');
      tdDate.className = 'cell-nowrap';
      tdDate.textContent = formatDate(rev.created_at);

      var tdAction = document.createElement('td');
      tdAction.className = 'cell-nowrap';
      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn--outline-blue btn--sm btn--xs';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', function () {
        if (openEditReviewerHandler) openEditReviewerHandler(rev);
      });
      tdAction.appendChild(editBtn);

      tr.appendChild(tdName);
      tr.appendChild(tdDesig);
      tr.appendChild(tdDept);
      tr.appendChild(tdSpec);
      tr.appendChild(tdEmail);
      tr.appendChild(tdPhone);
      tr.appendChild(tdStatus);
      tr.appendChild(tdDate);
      tr.appendChild(tdAction);
      tbody.appendChild(tr);
    });
  }

  function populateDeptFilter(reviewers) {
    var select = document.getElementById('assign-filter-dept');
    if (!select) return;
    var prev = select.value;
    var depts = {};
    reviewers.forEach(function (r) {
      if (r.department) depts[r.department] = true;
    });
    select.innerHTML = '';
    var allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'All Departments';
    select.appendChild(allOpt);
    Object.keys(depts).sort().forEach(function (d) {
      var opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      select.appendChild(opt);
    });
    if (prev && depts[prev]) select.value = prev;
  }

  function loadReviewers(callback) {
    if (currentUserRole !== 'managing_editor') return;
    hideAlert('reviewers-error');

    fetch('/api/reviewers', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { ok: res.ok, status: res.status, data: data };
        });
      })
      .then(function (result) {
        if ((result.status === 401 || result.status === 403) && result.data && result.data.redirect) {
          window.location.href = result.data.redirect;
          return;
        }
        if (!result.ok) {
          showAlert(
            'reviewers-error',
            (result.data && result.data.error) || 'Unable to load reviewers.'
          );
          return;
        }
        allReviewers = result.data.reviewers || [];
        renderReviewers(allReviewers);
        populateDeptFilter(allReviewers);
        if (callback) callback(allReviewers);
      })
      .catch(function () {
        showAlert('reviewers-error', 'Network error while loading reviewers.');
      });
  }

  // -------------------------------------------------------------------------
  // Init
  // -------------------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', function () {
    // Mobile sidebar drawer toggle
    var sidebar = document.getElementById('editor-sidebar');
    var toggleBtn = document.getElementById('sidebar-toggle');
    var closeBtn = document.getElementById('sidebar-close');
    var backdrop = document.getElementById('sidebar-backdrop');

    function setSidebarOpen(open) {
      if (!sidebar) return;
      sidebar.classList.toggle('is-open', open);
      if (backdrop) backdrop.classList.toggle('is-open', open);
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (toggleBtn) toggleBtn.addEventListener('click', function () { setSidebarOpen(true); });
    if (closeBtn) closeBtn.addEventListener('click', function () { setSidebarOpen(false); });
    if (backdrop) backdrop.addEventListener('click', function () { setSidebarOpen(false); });

    // Add / Edit Reviewer Modal
    var modal = document.getElementById('add-reviewer-modal');
    var modalTitle = document.getElementById('add-reviewer-modal-title');
    var modalSubtitle = document.getElementById('add-reviewer-modal-subtitle');
    var openModalBtn = document.getElementById('open-add-reviewer-btn');
    var closeModalBtn = document.getElementById('close-add-reviewer-btn');
    var cancelModalBtn = document.getElementById('cancel-add-reviewer-btn');
    var reviewerForm = document.getElementById('add-reviewer-form');
    var addSubmitBtn = document.getElementById('submit-add-reviewer-btn');
    var nameInput = document.getElementById('rev_name');
    var deptSelect = document.getElementById('rev_department');
    var fieldIds = [
      'rev_name',
      'rev_designation',
      'rev_department',
      'rev_specialization',
      'rev_email',
      'rev_phone',
    ];

    function clearModalErrors() {
      hideAlert('modal-reviewer-error');
      fieldIds.forEach(function (id) { setFieldError(id, ''); });
    }

    function ensureDeptOption(value) {
      if (!deptSelect || !value) return;
      var exists = false;
      for (var i = 0; i < deptSelect.options.length; i++) {
        if (deptSelect.options[i].value === value) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        var opt = document.createElement('option');
        opt.value = value;
        opt.textContent = value;
        deptSelect.appendChild(opt);
      }
    }

    function openReviewerModal() {
      if (!modal) return;
      editingReviewerId = null;
      if (reviewerForm) reviewerForm.reset();
      if (modalTitle) modalTitle.textContent = 'Add Reviewer';
      if (modalSubtitle) modalSubtitle.textContent = 'All fields are required.';
      if (addSubmitBtn) addSubmitBtn.textContent = 'Add';
      clearModalErrors();
      modal.hidden = false;
      document.body.style.overflow = 'hidden';
      if (nameInput) nameInput.focus();
    }

    function openEditReviewerModal(rev) {
      if (!modal || !rev) return;
      editingReviewerId = rev.id;
      clearModalErrors();
      if (modalTitle) modalTitle.textContent = 'Edit Reviewer';
      if (modalSubtitle) modalSubtitle.textContent = 'Update reviewer details below.';
      if (addSubmitBtn) addSubmitBtn.textContent = 'Save Changes';

      document.getElementById('rev_name').value = rev.name || '';
      document.getElementById('rev_designation').value = rev.designation || '';
      ensureDeptOption(rev.department || '');
      document.getElementById('rev_department').value = rev.department || '';
      document.getElementById('rev_specialization').value = rev.specialization || '';
      document.getElementById('rev_email').value = rev.college_email || '';
      document.getElementById('rev_phone').value = rev.phone || '';

      modal.hidden = false;
      document.body.style.overflow = 'hidden';
      if (nameInput) nameInput.focus();
    }
    openEditReviewerHandler = openEditReviewerModal;

    function closeReviewerModal() {
      if (!modal) return;
      modal.hidden = true;
      editingReviewerId = null;
      document.body.style.overflow = '';
    }

    if (openModalBtn) openModalBtn.addEventListener('click', openReviewerModal);
    if (closeModalBtn) closeModalBtn.addEventListener('click', closeReviewerModal);
    if (cancelModalBtn) cancelModalBtn.addEventListener('click', closeReviewerModal);
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeReviewerModal();
      });
    }

    // Assign Reviewer Modal (Department & Specialization Filters + Deadline + Send Email)
    var assignModal = document.getElementById('assign-reviewer-modal');
    var closeAssignBtn = document.getElementById('close-assign-modal-btn');
    var cancelAssignBtn = document.getElementById('cancel-assign-modal-btn');
    var assignDeadlineEl = document.getElementById('assign-deadline');
    var assignDeptEl = document.getElementById('assign-filter-dept');
    var assignSpecEl = document.getElementById('assign-filter-spec');
    var assignSubtitle = document.getElementById('assign-paper-subtitle');
    var assignTbody = document.getElementById('assign-reviewers-tbody');
    var assignWrap = document.getElementById('assign-reviewers-table-wrap');
    var assignEmpty = document.getElementById('assign-reviewers-empty');

    function closeAssignModal() {
      if (!assignModal) return;
      assignModal.hidden = true;
      activeAssignPaper = null;
      document.body.style.overflow = '';
    }

    function assignPaperToReviewer(reviewer, btn) {
      hideAlert('modal-assign-error');
      if (!activeAssignPaper) return;
      var deadline = assignDeadlineEl ? assignDeadlineEl.value.trim() : '';
      if (!deadline) {
        showAlert('modal-assign-error', 'Please choose a Review Deadline date before assigning.');
        if (assignDeadlineEl) assignDeadlineEl.focus();
        return;
      }

      var allAssignBtns = assignTbody.querySelectorAll('button');
      allAssignBtns.forEach(function (b) { b.disabled = true; });
      btn.textContent = 'Sending...';

      fetch('/api/papers/' + encodeURIComponent(String(activeAssignPaper.paper_id)) + '/assign-reviewer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'fetch',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          reviewer_id: reviewer.id,
          deadline: deadline,
        }),
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { ok: res.ok, status: res.status, data: data };
          });
        })
        .then(function (result) {
          if (!result.ok) {
            showAlert(
              'modal-assign-error',
              (result.data && result.data.error) || 'Failed to assign reviewer.'
            );
            return;
          }
          closeAssignModal();
          showAlert(
            'editor-papers-success',
            (result.data && result.data.message) ||
              'Reviewer assigned and invitation email sent!'
          );
          loadEditorPapers(openAssignModal);
          loadReviewers();
          window.setTimeout(function () {
            hideAlert('editor-papers-success');
          }, 6000);
        })
        .catch(function () {
          showAlert('modal-assign-error', 'Network error while sending assignment email.');
        })
        .finally(function () {
          allAssignBtns.forEach(function (b) { b.disabled = false; });
          btn.textContent = 'Assign';
        });
    }

    function renderAssignReviewerList() {
      var deptFilter = assignDeptEl ? assignDeptEl.value.trim().toLowerCase() : '';
      var specFilter = assignSpecEl ? assignSpecEl.value.trim().toLowerCase() : '';

      var matches = allReviewers.filter(function (r) {
        var okDept = !deptFilter || String(r.department || '').toLowerCase() === deptFilter;
        var okSpec =
          !specFilter ||
          String(r.specialization || '').toLowerCase().includes(specFilter) ||
          String(r.name || '').toLowerCase().includes(specFilter);
        return okDept && okSpec;
      });

      if (matches.length === 0) {
        if (assignWrap) assignWrap.hidden = true;
        if (assignEmpty) assignEmpty.hidden = false;
        return;
      }

      if (assignEmpty) assignEmpty.hidden = true;
      if (assignWrap) assignWrap.hidden = false;
      assignTbody.innerHTML = '';

      matches.forEach(function (rev) {
        var tr = document.createElement('tr');

        var tdRev = document.createElement('td');
        var nameDiv = document.createElement('div');
        nameDiv.style.fontWeight = '600';
        nameDiv.style.color = '#0B2545';
        nameDiv.textContent = rev.name || '—';
        tdRev.appendChild(nameDiv);
        var meta = document.createElement('span');
        meta.className = 'paper-file-meta';
        meta.textContent = (rev.designation || '') + ' · ' + (rev.college_email || '');
        tdRev.appendChild(meta);

        var tdDept = document.createElement('td');
        tdDept.textContent = rev.department || '—';

        var tdSpec = document.createElement('td');
        tdSpec.textContent = rev.specialization || '—';

        var tdAct = document.createElement('td');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn--gold btn--sm';
        btn.textContent = 'Assign';
        btn.addEventListener('click', function () {
          assignPaperToReviewer(rev, btn);
        });
        tdAct.appendChild(btn);

        tr.appendChild(tdRev);
        tr.appendChild(tdDept);
        tr.appendChild(tdSpec);
        tr.appendChild(tdAct);
        assignTbody.appendChild(tr);
      });
    }

    function openAssignModal(paper) {
      if (!assignModal) return;
      activeAssignPaper = paper;
      hideAlert('modal-assign-error');
      if (assignSubtitle) {
        assignSubtitle.textContent =
          'Paper: ' + (paper.title || 'Untitled') + ' (' + (paper.subject_area || 'General') + ')';
      }
      if (assignDeadlineEl) {
        var today = new Date();
        var minStr = today.toISOString().slice(0, 10);
        assignDeadlineEl.min = minStr;
        if (paper.review_deadline) {
          assignDeadlineEl.value = String(paper.review_deadline).slice(0, 10);
        } else {
          var defaultDate = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000);
          assignDeadlineEl.value = defaultDate.toISOString().slice(0, 10);
        }
      }
      if (assignDeptEl) assignDeptEl.value = '';
      if (assignSpecEl) assignSpecEl.value = '';
      assignModal.hidden = false;
      document.body.style.overflow = 'hidden';

      loadReviewers(function () {
        renderAssignReviewerList();
      });
    }

    if (closeAssignBtn) closeAssignBtn.addEventListener('click', closeAssignModal);
    if (cancelAssignBtn) cancelAssignBtn.addEventListener('click', closeAssignModal);
    if (assignModal) {
      assignModal.addEventListener('click', function (e) {
        if (e.target === assignModal) closeAssignModal();
      });
    }
    if (assignDeptEl) assignDeptEl.addEventListener('change', renderAssignReviewerList);
    if (assignSpecEl) assignSpecEl.addEventListener('input', renderAssignReviewerList);

    // Close open modal or sidebar on Esc key
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (assignModal && !assignModal.hidden) {
          closeAssignModal();
        } else if (modal && !modal.hidden) {
          closeReviewerModal();
        } else {
          setSidebarOpen(false);
        }
      }
    });

    // Submit Add Reviewer form
    if (reviewerForm) {
      reviewerForm.addEventListener('submit', function (event) {
        event.preventDefault();
        clearModalErrors();
        hideAlert('reviewers-success');

        var name = document.getElementById('rev_name').value.trim();
        var designation = document.getElementById('rev_designation').value.trim();
        var department = document.getElementById('rev_department').value.trim();
        var specialization = document.getElementById('rev_specialization').value.trim();
        var collegeEmail = document.getElementById('rev_email').value.trim().toLowerCase();
        var phone = document.getElementById('rev_phone').value.trim();

        var valid = true;

        if (!name || name.length < 2) {
          setFieldError('rev_name', 'Professor name is required.');
          valid = false;
        }
        if (!designation) {
          setFieldError('rev_designation', 'Please select a designation.');
          valid = false;
        }
        if (!department) {
          setFieldError('rev_department', 'Please select a department.');
          valid = false;
        }
        if (!specialization || specialization.length < 2) {
          setFieldError('rev_specialization', 'Specialization is required.');
          valid = false;
        }
        if (!collegeEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(collegeEmail)) {
          setFieldError('rev_email', 'Enter a valid college email address.');
          valid = false;
        }
        if (!/^[6-9]\d{9}$/.test(phone)) {
          setFieldError('rev_phone', 'Enter a valid 10-digit Indian mobile number.');
          valid = false;
        }

        if (!valid) return;

        var isEdit = editingReviewerId !== null;
        var url = isEdit
          ? '/api/reviewers/' + encodeURIComponent(String(editingReviewerId))
          : '/api/reviewers';
        var method = isEdit ? 'PUT' : 'POST';

        addSubmitBtn.disabled = true;
        addSubmitBtn.textContent = isEdit ? 'Saving...' : 'Adding...';

        fetch(url, {
          method: method,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Requested-With': 'fetch',
          },
          credentials: 'same-origin',
          body: JSON.stringify({
            name: name,
            designation: designation,
            department: department,
            specialization: specialization,
            college_email: collegeEmail,
            phone: phone,
          }),
        })
          .then(function (res) {
            return res.json().then(function (data) {
              return { ok: res.ok, status: res.status, data: data };
            });
          })
          .then(function (result) {
            if ((result.status === 401 || result.status === 403) && result.data && result.data.redirect) {
              window.location.href = result.data.redirect;
              return;
            }
            if (!result.ok) {
              var msg = (result.data && result.data.error) || (isEdit ? 'Unable to update reviewer.' : 'Unable to add reviewer.');
              showAlert('modal-reviewer-error', msg);
              if (result.data && result.data.field === 'college_email') {
                setFieldError('rev_email', msg);
              }
              return;
            }

            reviewerForm.reset();
            closeReviewerModal();
            showAlert(
              'reviewers-success',
              (result.data && result.data.message) ||
                (isEdit ? 'Reviewer details updated successfully.' : 'Reviewer added successfully.')
            );
            loadReviewers();
            if (isEdit) {
              loadEditorPapers(openAssignModal);
            }
            window.setTimeout(function () {
              hideAlert('reviewers-success');
            }, 5000);
          })
          .catch(function () {
            showAlert(
              'modal-reviewer-error',
              'Network error while saving reviewer. Please try again.'
            );
          })
          .finally(function () {
            addSubmitBtn.disabled = false;
            addSubmitBtn.textContent = editingReviewerId !== null ? 'Save Changes' : 'Add';
          });
      });
    }

    // Sidebar tab switching
    var navButtons = document.querySelectorAll('.editor-nav-btn');
    var panelPapers = document.getElementById('panel-papers');
    var panelReviewers = document.getElementById('panel-reviewers');
    var panelPassword = document.getElementById('panel-password');
    var pageTitle = document.getElementById('editor-page-title');

    navButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.getAttribute('data-tab');
        navButtons.forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          if (active) b.setAttribute('aria-current', 'page');
          else b.removeAttribute('aria-current');
        });

        if (panelPapers) panelPapers.hidden = tab !== 'papers';
        if (panelReviewers) panelReviewers.hidden = tab !== 'reviewers';
        if (panelPassword) panelPassword.hidden = tab !== 'password';

        if (tab === 'reviewers') {
          if (pageTitle) pageTitle.textContent = 'Reviewers';
          loadReviewers();
        } else if (tab === 'password') {
          if (pageTitle) pageTitle.textContent = 'Change Password';
        } else {
          if (pageTitle) pageTitle.textContent = 'Submitted Papers';
          loadEditorPapers(openAssignModal);
        }

        setSidebarOpen(false);
      });
    });

    var searchEl = document.getElementById('editor-papers-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        renderPapers(searchEl.value, openAssignModal);
      });
    }

    function applyEdFilter(f) {
      edFilter = f || 'all';
      document.querySelectorAll('[data-ed-filter]').forEach(function (btn) {
        var active = btn.getAttribute('data-ed-filter') === edFilter;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderPapers(searchEl ? searchEl.value : '', openAssignModal);
    }

    document.querySelectorAll('[data-ed-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyEdFilter(btn.getAttribute('data-ed-filter'));
      });
    });

    var edClearBtn = document.getElementById('ed-filter-clear');
    if (edClearBtn) {
      edClearBtn.addEventListener('click', function () { applyEdFilter('all'); });
    }

    var refreshBtn = document.getElementById('editor-papers-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        loadEditorPapers(openAssignModal);
      });
    }

    function markAllNotifsRead() {
      fetch('/api/editor/notifications/read', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function () { renderEditorNotifications([]); })
        .catch(function () {});
    }

    var notifDismissBtn = document.getElementById('ed-notif-dismiss');
    if (notifDismissBtn) {
      notifDismissBtn.addEventListener('click', markAllNotifsRead);
    }

    var popDismissBtn = document.getElementById('ed-popover-dismiss');
    if (popDismissBtn) {
      popDismissBtn.addEventListener('click', markAllNotifsRead);
    }

    var bellBtnEl = document.getElementById('ed-notif-bell');
    var bellPopoverEl = document.getElementById('ed-notif-popover');
    var bellWrapEl = document.getElementById('ed-notif-bell-wrap');
    if (bellBtnEl && bellPopoverEl) {
      bellBtnEl.addEventListener('click', function (e) {
        e.stopPropagation();
        var nextOpen = bellPopoverEl.hidden;
        bellPopoverEl.hidden = !nextOpen;
        bellBtnEl.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });
      document.addEventListener('click', function (e) {
        if (!bellPopoverEl.hidden && bellWrapEl && !bellWrapEl.contains(e.target)) {
          bellPopoverEl.hidden = true;
          bellBtnEl.setAttribute('aria-expanded', 'false');
        }
      });
    }

    var entryToastEl = document.getElementById('ed-entry-toast');
    var entryToastClose = document.getElementById('ed-entry-toast-close');
    if (entryToastClose && entryToastEl) {
      entryToastClose.addEventListener('click', function () {
        entryToastEl.hidden = true;
        window.clearTimeout(entryToastTimer);
      });
    }
    if (entryToastEl) {
      entryToastEl.addEventListener('mouseenter', function () { window.clearTimeout(entryToastTimer); });
    }

    // Load authenticated editor profile, then load papers & reviewers
    fetch('/api/me', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.loggedIn || !data.user) {
          window.location.href = '/login';
          return;
        }
        var u = data.user;
        currentUserRole = u.role || '';
        var roleLabel = ROLE_LABELS[u.role] || u.role || 'Editor';

        var nameEl = document.getElementById('editor-name');
        var roleBadgeEl = document.getElementById('editor-role-badge');
        var sidebarRoleEl = document.getElementById('editor-sidebar-role');
        var avatarEl = document.getElementById('editor-avatar');
        var subEl = document.getElementById('editor-page-sub');

        if (nameEl) nameEl.textContent = u.full_name || 'Editor';
        if (roleBadgeEl) roleBadgeEl.textContent = roleLabel;
        if (sidebarRoleEl) sidebarRoleEl.textContent = roleLabel;
        if (avatarEl) avatarEl.textContent = getInitials(u.full_name);
        if (subEl) subEl.textContent = u.full_name + ' — ' + roleLabel;

        if (currentUserRole === 'managing_editor' && openModalBtn) {
          openModalBtn.hidden = false;
          loadReviewers();
        }

        loadEditorPapers(openAssignModal);
      })
      .catch(function () {
        window.location.href = '/login';
      });
  });
})();
