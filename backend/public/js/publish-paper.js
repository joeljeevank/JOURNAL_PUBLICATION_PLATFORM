/* Managing Editor Review & Publish Screen */
(function () {
  'use strict';

  function formatDateTime(d) {
    if (!d) return '—';
    var dt = new Date(d);
    if (isNaN(dt.getTime())) return '—';
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function showBox(id, msg) {
    var el = document.getElementById(id);
    if (!el) return;
    var t = el.querySelector('.alert__text');
    if (t) t.textContent = msg;
    el.hidden = false;
  }

  function hideBox(id) {
    var el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var match = window.location.pathname.match(/\/editor\/publish\/(\d+)/);
    var paperId = match ? Number(match[1]) : 0;
    if (!paperId) {
      window.location.href = '/editor-dashboard';
      return;
    }

    var loadingEl = document.getElementById('pub-loading');
    var gridEl = document.getElementById('pub-workspace-grid');
    var headingEl = document.getElementById('pub-screen-heading');
    var auditEl = document.getElementById('pub-approval-audit');
    var verBadge = document.getElementById('pub-ver-badge');
    var statusBadge = document.getElementById('pub-status-badge');
    var iframeEl = document.getElementById('pub-pdf-iframe');
    var pdfFilenameEl = document.getElementById('pub-pdf-filename');
    var openRawPdf = document.getElementById('pub-open-raw-pdf');
    var dlRawPdf = document.getElementById('pub-dl-raw-pdf');

    var titleIn = document.getElementById('pub_title');
    var authorsIn = document.getElementById('pub_authors');
    var deptIn = document.getElementById('pub_department');
    var affilIn = document.getElementById('pub_affiliations');
    var absIn = document.getElementById('pub_abstract');
    var kwIn = document.getElementById('pub_keywords');
    var doiIn = document.getElementById('pub_doi');
    var copyIn = document.getElementById('pub_copyright');

    var chkDetails = document.getElementById('chk-details');
    var chkVersion = document.getElementById('chk-version');
    var chkPdf = document.getElementById('chk-pdf');
    var chkVerLbl = document.getElementById('chk-ver-label');
    var publishBtn = document.getElementById('publish-submit-btn');
    var formEl = document.getElementById('publish-paper-form');

    var successLinks = document.getElementById('pub-success-links');
    var viewArticleBtn = document.getElementById('pub-view-article-btn');
    var dlCoverBtn = document.getElementById('pub-download-cover-btn');

    var openSendbackBtn = document.getElementById('open-sendback-btn');
    var sendbackModal = document.getElementById('sendback-modal');
    var closeSendbackBtn = document.getElementById('close-sendback-btn');
    var cancelSendbackBtn = document.getElementById('cancel-sendback-btn');
    var sendbackForm = document.getElementById('sendback-form');
    var sendbackComment = document.getElementById('sendback-comment');
    var confirmSendbackBtn = document.getElementById('confirm-sendback-btn');

    var currentPaper = null;

    function syncPublishButtonState() {
      if (!publishBtn) return;
      if (!currentPaper || currentPaper.current_status !== 'ready_to_publish') {
        publishBtn.disabled = true;
        return;
      }
      var allChecked = Boolean(
        chkDetails && chkDetails.checked &&
        chkVersion && chkVersion.checked &&
        chkPdf && chkPdf.checked
      );
      publishBtn.disabled = !allChecked;
    }

    [chkDetails, chkVersion, chkPdf].forEach(function (chk) {
      if (chk) chk.addEventListener('change', syncPublishButtonState);
    });

    function loadDetails() {
      hideBox('pub-error');
      fetch('/api/editor/papers/' + encodeURIComponent(String(paperId)) + '/publish-details', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
        .then(function (res) {
          if (loadingEl) loadingEl.hidden = true;
          if (!res.ok || !res.d || !res.d.paper) {
            showBox('pub-error', (res.d && res.d.error) || 'Unable to load manuscript details.');
            return;
          }

          var p = res.d.paper;
          currentPaper = p;

          if (headingEl) headingEl.textContent = p.title || 'Review & Publish Manuscript';
          if (verBadge) verBadge.textContent = 'Approved v' + String(p.approved_version || p.current_version || 1);
          if (chkVerLbl) chkVerLbl.textContent = 'Version ' + String(p.approved_version || p.current_version || 1);

          if (auditEl) {
            var auditParts = [];
            if (p.approved_at) {
              auditParts.push('Final Approved by ' + (p.approved_by_name || 'Reviewer') + ' on ' + formatDateTime(p.approved_at));
            }
            if (p.published_at) {
              auditParts.push('Published by ' + (p.published_by_name || 'Managing Editor') + ' on ' + formatDateTime(p.published_at));
            }
            auditEl.textContent = auditParts.length > 0 ? auditParts.join(' · ') : 'Awaiting publication review.';
          }

          if (statusBadge) {
            if (p.current_status === 'published') {
              statusBadge.className = 'status-badge status-badge--published';
              statusBadge.textContent = 'Published';
            } else if (p.current_status === 'ready_to_publish') {
              statusBadge.className = 'status-badge status-badge--ready_to_publish';
              statusBadge.textContent = 'Ready to Publish';
            } else {
              statusBadge.className = 'status-badge status-badge--' + (p.current_status || 'submitted');
              statusBadge.textContent = p.current_status || 'Submitted';
            }
          }

          if (pdfFilenameEl && p.original_filename) {
            pdfFilenameEl.textContent = p.original_filename + ' · Approved Version ' + String(p.approved_version || 1);
          }
          var rawUrl = p.pdf_preview_url || ('/papers/' + paperId + '/download?version=' + String(p.approved_version || 1) + '&view=1');
          if (iframeEl) iframeEl.src = rawUrl;
          if (openRawPdf) openRawPdf.href = rawUrl;
          if (dlRawPdf) dlRawPdf.href = '/papers/' + paperId + '/download?version=' + String(p.approved_version || 1);

          if (titleIn) titleIn.value = p.title || '';
          if (authorsIn) authorsIn.value = p.published_authors || '';
          if (deptIn) deptIn.value = p.published_department || '';
          if (affilIn) affilIn.value = p.published_affiliations || '';
          if (absIn) absIn.value = p.abstract || '';
          if (kwIn) kwIn.value = p.keywords || '';
          if (doiIn) doiIn.value = p.published_doi || '';
          if (copyIn) copyIn.value = p.published_copyright || '';

          if (p.current_status === 'published') {
            showBox('pub-success', 'This article is already published.');
            if (successLinks) successLinks.hidden = false;
            if (viewArticleBtn) viewArticleBtn.href = '/published/' + paperId;
            if (dlCoverBtn) dlCoverBtn.href = '/papers/' + paperId + '/published-pdf';
            if (openSendbackBtn) openSendbackBtn.disabled = true;
          } else if (p.current_status !== 'ready_to_publish') {
            showBox('pub-error', 'This manuscript is not currently in "Ready to Publish" status.');
            if (openSendbackBtn) openSendbackBtn.disabled = true;
          }

          if (gridEl) gridEl.hidden = false;
          syncPublishButtonState();
        })
        .catch(function () {
          if (loadingEl) loadingEl.hidden = true;
          showBox('pub-error', 'Network error while loading manuscript details.');
        });
    }

    if (formEl) {
      formEl.addEventListener('submit', function (e) {
        e.preventDefault();
        hideBox('pub-error');
        hideBox('pub-success');
        if (!currentPaper || currentPaper.current_status !== 'ready_to_publish') return;

        publishBtn.disabled = true;
        publishBtn.textContent = 'Publishing...';

        fetch('/api/editor/papers/' + encodeURIComponent(String(paperId)) + '/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            title: titleIn ? titleIn.value.trim() : '',
            authors: authorsIn ? authorsIn.value.trim() : '',
            department: deptIn ? deptIn.value.trim() : '',
            affiliations: affilIn ? affilIn.value.trim() : '',
            abstract: absIn ? absIn.value.trim() : '',
            keywords: kwIn ? kwIn.value.trim() : '',
            doi: doiIn ? doiIn.value.trim() : '',
            copyright: copyIn ? copyIn.value.trim() : '',
            check_details: Boolean(chkDetails && chkDetails.checked),
            check_version: Boolean(chkVersion && chkVersion.checked),
            check_pdf: Boolean(chkPdf && chkPdf.checked),
          }),
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            if (!res.ok) {
              showBox('pub-error', (res.d && res.d.error) || 'Failed to publish manuscript.');
              return;
            }
            currentPaper.current_status = 'published';
            if (statusBadge) {
              statusBadge.className = 'status-badge status-badge--published';
              statusBadge.textContent = 'Published';
            }
            if (openSendbackBtn) openSendbackBtn.disabled = true;
            showBox('pub-success', (res.d && res.d.message) || 'Published successfully!');
            if (successLinks) successLinks.hidden = false;
            if (viewArticleBtn) viewArticleBtn.href = (res.d && res.d.published_url) || ('/published/' + paperId);
            if (dlCoverBtn) dlCoverBtn.href = (res.d && res.d.published_pdf_url) || ('/papers/' + paperId + '/published-pdf');
          })
          .catch(function () {
            showBox('pub-error', 'Network error while publishing manuscript.');
          })
          .finally(function () {
            publishBtn.textContent = 'Publish Manuscript';
            syncPublishButtonState();
          });
      });
    }

    function openSendbackModal() {
      if (!sendbackModal) return;
      hideBox('sendback-error');
      if (sendbackComment) sendbackComment.value = '';
      sendbackModal.hidden = false;
      window.setTimeout(function () {
        if (sendbackComment) sendbackComment.focus();
      }, 40);
    }

    function closeSendbackModal() {
      if (sendbackModal) sendbackModal.hidden = true;
      hideBox('sendback-error');
    }

    if (openSendbackBtn) openSendbackBtn.addEventListener('click', openSendbackModal);
    if (closeSendbackBtn) closeSendbackBtn.addEventListener('click', closeSendbackModal);
    if (cancelSendbackBtn) cancelSendbackBtn.addEventListener('click', closeSendbackModal);
    if (sendbackModal) {
      sendbackModal.addEventListener('click', function (e) {
        if (e.target === sendbackModal) closeSendbackModal();
      });
    }

    if (sendbackForm) {
      sendbackForm.addEventListener('submit', function (e) {
        e.preventDefault();
        hideBox('sendback-error');
        var comment = sendbackComment ? sendbackComment.value.trim() : '';
        if (comment.length < 3) {
          showBox('sendback-error', 'Please enter a comment explaining why this paper is being sent back.');
          return;
        }
        confirmSendbackBtn.disabled = true;
        confirmSendbackBtn.textContent = 'Sending back...';

        fetch('/api/editor/papers/' + encodeURIComponent(String(paperId)) + '/send-back', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ comment: comment }),
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            if (!res.ok) {
              showBox('sendback-error', (res.d && res.d.error) || 'Could not send manuscript back.');
              return;
            }
            closeSendbackModal();
            window.location.href = '/editor-dashboard';
          })
          .catch(function () {
            showBox('sendback-error', 'Network error while sending manuscript back.');
          })
          .finally(function () {
            confirmSendbackBtn.disabled = false;
            confirmSendbackBtn.textContent = 'Confirm Send Back';
          });
      });
    }

    loadDetails();
  });
})();
