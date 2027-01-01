/* Shared inline Change Password handler for Editor, Reviewer, and Author dashboards */
(function () {
  'use strict';

  function initInlineChangePassword(form) {
    if (!form) return;
    var root = form.closest('[data-cp-panel]') || form.parentElement;
    var errBox = root ? root.querySelector('[data-cp-error]') : null;
    var okBox = root ? root.querySelector('[data-cp-success]') : null;
    var submitBtn = form.querySelector('button[type="submit"]');
    var curInput = form.querySelector('[name="current_password"]');
    var newInput = form.querySelector('[name="new_password"]');
    var cfmInput = form.querySelector('[name="confirm_password"]');

    function showBox(el, msg) {
      if (!el) return;
      var textEl = el.querySelector('.alert__text');
      if (textEl) textEl.textContent = msg;
      else el.textContent = msg;
      el.hidden = false;
    }

    function hideBox(el) {
      if (el) el.hidden = true;
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      hideBox(errBox);
      hideBox(okBox);

      var currentPassword = curInput ? curInput.value : '';
      var newPassword = newInput ? newInput.value : '';
      var confirmPassword = cfmInput ? cfmInput.value : '';

      if (!currentPassword) {
        showBox(errBox, 'Please enter your current password.');
        if (curInput) curInput.focus();
        return;
      }
      if (newPassword.length < 8) {
        showBox(errBox, 'New password must be at least 8 characters long.');
        if (newInput) newInput.focus();
        return;
      }
      if (newPassword !== confirmPassword) {
        showBox(errBox, 'New password and confirm password do not match.');
        if (cfmInput) cfmInput.focus();
        return;
      }
      if (currentPassword === newPassword) {
        showBox(errBox, 'New password must be different from your current password.');
        if (newInput) newInput.focus();
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Updating...';
      }

      fetch('/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'fetch',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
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
            showBox(errBox, (result.data && result.data.error) || 'Unable to update password.');
            return;
          }
          form.reset();
          showBox(okBox, (result.data && result.data.message) || 'Password updated successfully.');
        })
        .catch(function () {
          showBox(errBox, 'Network error while updating password. Please try again.');
        })
        .finally(function () {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Update Password';
          }
        });
    });
  }

  function initAuthorInlineTabs() {
    var pwdBtn = document.querySelector('[data-author-tab="password"]');
    var mainPanel = document.getElementById('author-main-panel');
    var pwdPanel = document.getElementById('panel-author-password');
    if (!pwdBtn || !mainPanel || !pwdPanel) return;

    var sidebar = document.getElementById('author-sidebar');
    var backdrop = document.getElementById('sidebar-backdrop');
    var activeLinks = document.querySelectorAll('.author-sidebar__nav .author-sidebar__link');
    var originallyActive = document.querySelector('.author-sidebar__nav .author-sidebar__link.is-active');

    pwdBtn.addEventListener('click', function () {
      var viewerPanel = document.getElementById('panel-author-viewer');
      document.body.classList.remove('is-author-viewing');
      activeLinks.forEach(function (el) {
        el.classList.remove('is-active');
        el.removeAttribute('aria-current');
      });
      pwdBtn.classList.add('is-active');
      pwdBtn.setAttribute('aria-current', 'page');
      mainPanel.hidden = true;
      if (viewerPanel) viewerPanel.hidden = true;
      pwdPanel.hidden = false;
      if (sidebar) sidebar.classList.remove('is-open');
      if (backdrop) backdrop.classList.remove('is-open');
      var cur = pwdPanel.querySelector('[name="current_password"]');
      if (cur) cur.focus();
    });

    // Clicking the current page's sidebar link toggles back to the main panel without reloading
    if (originallyActive && originallyActive !== pwdBtn) {
      originallyActive.addEventListener('click', function (e) {
        var viewerPanel = document.getElementById('panel-author-viewer');
        if (!pwdPanel.hidden || (viewerPanel && !viewerPanel.hidden)) {
          e.preventDefault();
          document.body.classList.remove('is-author-viewing');
          pwdBtn.classList.remove('is-active');
          pwdBtn.removeAttribute('aria-current');
          originallyActive.classList.add('is-active');
          originallyActive.setAttribute('aria-current', 'page');
          pwdPanel.hidden = true;
          if (viewerPanel) viewerPanel.hidden = true;
          mainPanel.hidden = false;
          if (sidebar) sidebar.classList.remove('is-open');
          if (backdrop) backdrop.classList.remove('is-open');
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('form[data-inline-cp]').forEach(initInlineChangePassword);
    initAuthorInlineTabs();
  });
})();
