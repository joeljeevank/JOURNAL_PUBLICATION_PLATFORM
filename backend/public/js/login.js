/* Author login page validation & submission */
(function () {
  'use strict';

  function showAlert(id, message) {
    var el = document.getElementById(id);
    if (!el) return;
    var textEl = el.querySelector('.alert__text');
    if (textEl) textEl.textContent = message;
    el.hidden = false;
  }

  function hideAlert(id) {
    var el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('login-form');
    var submitBtn = document.getElementById('login-submit-btn');

    var params = new URLSearchParams(window.location.search);

    if (params.get('registered') === '1') {
      showAlert(
        'login-success',
        'Registration successful! Please sign in with your email and password.'
      );
    }

    var urlError = params.get('error');
    if (urlError === 'disabled') {
      showAlert(
        'login-error',
        'Your account has been disabled. Please contact the editorial office.'
      );
    } else if (urlError) {
      showAlert('login-error', urlError);
    }

    if (!form) return;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      hideAlert('login-error');
      hideAlert('login-success');

      var emailEl = document.getElementById('email');
      var passwordEl = document.getElementById('password');
      var emailErr = document.getElementById('err-email');
      var passErr = document.getElementById('err-password');

      emailErr.textContent = '';
      passErr.textContent = '';
      emailEl.classList.remove('is-invalid');
      passwordEl.classList.remove('is-invalid');

      var email = emailEl.value.trim();
      var password = passwordEl.value;
      var valid = true;

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        emailErr.textContent = 'Please enter a valid email address.';
        emailEl.classList.add('is-invalid');
        valid = false;
      }

      if (!password) {
        passErr.textContent = 'Please enter your password.';
        passwordEl.classList.add('is-invalid');
        valid = false;
      }

      if (!valid) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';

      fetch('/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'fetch',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          email: email,
          password: password,
        }),
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { ok: res.ok, data: data };
          });
        })
        .then(function (result) {
          if (!result.ok) {
            showAlert(
              'login-error',
              (result.data && result.data.error) || 'Invalid email address or password.'
            );
            submitBtn.disabled = false;
            submitBtn.textContent = 'Sign In';
            return;
          }
          window.location.href = (result.data && result.data.redirect) || '/submit';
        })
        .catch(function () {
          showAlert('login-error', 'Network error. Please try again.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Sign In';
        });
    });
  });
})();
