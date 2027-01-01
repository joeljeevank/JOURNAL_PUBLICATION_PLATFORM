/* Change Password handler for Authors/Users & Editors (Current + New Password) */
(function () {
  'use strict';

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

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('change-password-form');
    var submitBtn = document.getElementById('cp-submit-btn');
    var backLink = document.getElementById('cp-back-link');
    var subtitleEl = document.getElementById('cp-subtitle');

    var params = new URLSearchParams(window.location.search);
    if (params.get('error')) showAlert('cp-error', params.get('error'));
    if (params.get('updated') === '1') {
      showAlert('cp-success', 'Your password has been updated successfully.');
    }

    // Show Back to Dashboard only when password change is NOT forced on first login
    fetch('/api/me', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || !data.loggedIn || !data.user) {
          window.location.href = '/login';
          return;
        }
        var u = data.user;
        if (u.must_change_password) {
          if (subtitleEl) {
            subtitleEl.textContent =
              'Before accessing your dashboard, enter your auto-generated current password and set a new password (minimum 8 characters).';
          }
        } else if (backLink) {
          backLink.href =
            u.role === 'managing_editor' || u.role === 'associate_editor' || u.role === 'editor'
              ? '/editor-dashboard'
              : '/submit';
          backLink.hidden = false;
        }
      })
      .catch(function () {});

    if (!form) return;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      hideAlert('cp-error');
      hideAlert('cp-success');

      var curEl = document.getElementById('current_password');
      var newEl = document.getElementById('new_password');
      var confEl = document.getElementById('confirm_password');
      var curErr = document.getElementById('err-current_password');
      var newErr = document.getElementById('err-new_password');
      var confErr = document.getElementById('err-confirm_password');

      curErr.textContent = '';
      newErr.textContent = '';
      confErr.textContent = '';
      curEl.classList.remove('is-invalid');
      newEl.classList.remove('is-invalid');
      confEl.classList.remove('is-invalid');

      var currentPassword = curEl.value;
      var newPassword = newEl.value;
      var confirmPassword = confEl.value;
      var valid = true;

      if (!currentPassword) {
        curErr.textContent = 'Please enter your current password.';
        curEl.classList.add('is-invalid');
        valid = false;
      }

      if (newPassword.length < 8) {
        newErr.textContent = 'New password must be at least 8 characters.';
        newEl.classList.add('is-invalid');
        valid = false;
      } else if (newPassword.length > 128) {
        newErr.textContent = 'New password must not exceed 128 characters.';
        newEl.classList.add('is-invalid');
        valid = false;
      } else if (currentPassword && newPassword === currentPassword) {
        newErr.textContent = 'New password must be different from your current password.';
        newEl.classList.add('is-invalid');
        valid = false;
      }

      if (confirmPassword !== newPassword) {
        confErr.textContent = 'Passwords do not match.';
        confEl.classList.add('is-invalid');
        valid = false;
      }

      if (!valid) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Updating...';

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
            showAlert(
              'cp-error',
              (result.data && result.data.error) || 'Could not update password.'
            );
            submitBtn.disabled = false;
            submitBtn.textContent = 'Update Password';
            return;
          }

          if (result.data && result.data.forcedChange) {
            window.location.href = result.data.redirect || '/editor-dashboard';
            return;
          }

          form.reset();
          showAlert(
            'cp-success',
            (result.data && result.data.message) ||
              'Password updated successfully in the database.'
          );
          if (backLink) backLink.hidden = false;
          submitBtn.disabled = false;
          submitBtn.textContent = 'Update Password';
        })
        .catch(function () {
          showAlert('cp-error', 'Network error. Please try again.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Update Password';
        });
    });
  });
})();
