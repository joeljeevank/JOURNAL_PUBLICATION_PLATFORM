/* Author registration client-side validation & submission */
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

  function setFieldError(fieldId, msg) {
    var input = document.getElementById(fieldId);
    var errEl = document.getElementById('err-' + fieldId);
    if (input) {
      if (msg) input.classList.add('is-invalid');
      else input.classList.remove('is-invalid');
    }
    if (errEl) errEl.textContent = msg || '';
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('register-form');
    var submitBtn = document.getElementById('register-submit-btn');
    var deptSelect = document.getElementById('department');
    var deptOther = document.getElementById('department_other');

    if (deptSelect && deptOther) {
      deptSelect.addEventListener('change', function () {
        if (deptSelect.value === 'Other') {
          deptOther.hidden = false;
          deptOther.required = true;
          deptOther.focus();
        } else {
          deptOther.hidden = true;
          deptOther.required = false;
          deptOther.value = '';
        }
        setFieldError('department', '');
      });
    }

    var params = new URLSearchParams(window.location.search);
    if (params.get('error')) {
      showAlert('register-error', params.get('error'));
    }

    if (!form) return;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      hideAlert('register-error');

      var fields = [
        'full_name',
        'email',
        'password',
        'confirm_password',
        'phone',
        'department',
        'institution',
        'orcid_id',
      ];
      fields.forEach(function (f) { setFieldError(f, ''); });

      var fullName = document.getElementById('full_name').value.trim();
      var email = document.getElementById('email').value.trim().toLowerCase();
      var password = document.getElementById('password').value;
      var confirmPassword = document.getElementById('confirm_password').value;
      var phone = document.getElementById('phone').value.trim();
      var rawDept = document.getElementById('department').value.trim();
      var department =
        rawDept === 'Other' && deptOther ? deptOther.value.trim() : rawDept;
      var institution = document.getElementById('institution').value.trim();
      var orcidId = document.getElementById('orcid_id').value.trim().toUpperCase();

      var valid = true;

      if (fullName.length < 2 || fullName.length > 100) {
        setFieldError('full_name', 'Enter your full name (2 to 100 characters).');
        valid = false;
      }

      if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        setFieldError('email', 'Enter a valid email address.');
        valid = false;
      }

      if (password.length < 8) {
        setFieldError('password', 'Password must be at least 8 characters.');
        valid = false;
      } else if (password.length > 128) {
        setFieldError('password', 'Password must not exceed 128 characters.');
        valid = false;
      }

      if (confirmPassword !== password) {
        setFieldError('confirm_password', 'Passwords do not match.');
        valid = false;
      }

      if (phone && (phone.length > 15 || !/^[+\d][\d\s\-()]{5,14}$/.test(phone))) {
        setFieldError('phone', 'Enter a valid phone number (max 15 characters).');
        valid = false;
      }

      if (!rawDept) {
        setFieldError('department', 'Please select your department.');
        valid = false;
      } else if (rawDept === 'Other' && (department.length < 2 || department.length > 100)) {
        setFieldError('department', 'Enter your department name (2 to 100 characters).');
        if (deptOther) deptOther.classList.add('is-invalid');
        valid = false;
      } else if (deptOther) {
        deptOther.classList.remove('is-invalid');
      }

      if (institution.length < 2 || institution.length > 150) {
        setFieldError('institution', 'Institution is required (2 to 150 characters).');
        valid = false;
      }

      if (orcidId && !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(orcidId)) {
        setFieldError('orcid_id', 'Format: 0000-0000-0000-0000 (optional).');
        valid = false;
      }

      if (!valid) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating account...';

      fetch('/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'fetch',
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          full_name: fullName,
          email: email,
          password: password,
          confirm_password: confirmPassword,
          phone: phone,
          department: department,
          institution: institution,
          orcid_id: orcidId,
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
              'register-error',
              (result.data && result.data.error) ||
                'Unable to complete registration. Please check your details.'
            );
            submitBtn.disabled = false;
            submitBtn.textContent = 'Create Author Account';
            return;
          }
          window.location.href =
            (result.data && result.data.redirect) || '/login?registered=1';
        })
        .catch(function () {
          showAlert('register-error', 'Network error. Please try again.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Create Author Account';
        });
    });
  });
})();
