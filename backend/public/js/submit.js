/* Paper submission page: PDF validation, drag-and-drop, multipart upload */
(function () {
  'use strict';

  var MAX_BYTES = 10 * 1024 * 1024; // 10 MB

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

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('submit-form');
    var fileInput = document.getElementById('paper_pdf');
    var dropzone = document.getElementById('pdf-dropzone');
    var fileChip = document.getElementById('selected-file-chip');
    var submitBtn = document.getElementById('submit-paper-btn');
    var authorLabel = document.getElementById('submit-author-name');

    document.addEventListener('campus:auth-loaded', function (e) {
      if (authorLabel && e.detail && e.detail.user) {
        authorLabel.textContent = e.detail.user.full_name;
      }
    });

    var params = new URLSearchParams(window.location.search);
    if (params.get('submitted') === '1') {
      showAlert(
        'submit-success',
        'Your manuscript has been submitted successfully! You can track it under My Papers.'
      );
    }
    if (params.get('error')) {
      showAlert('submit-error', params.get('error'));
    }

    function updateFilePreview() {
      var file = fileInput.files && fileInput.files[0];
      setFieldError('paper_pdf', '');
      dropzone.classList.remove('is-invalid');

      if (!file) {
        fileChip.hidden = true;
        fileChip.textContent = '';
        return false;
      }

      var isPdf =
        file.name.toLowerCase().endsWith('.pdf') &&
        (file.type === 'application/pdf' || file.type === '');

      if (!isPdf) {
        setFieldError('paper_pdf', 'Only PDF files (.pdf) are allowed.');
        dropzone.classList.add('is-invalid');
        fileChip.hidden = true;
        return false;
      }

      if (file.size > MAX_BYTES) {
        setFieldError('paper_pdf', 'File exceeds the 10 MB maximum size limit.');
        dropzone.classList.add('is-invalid');
        fileChip.hidden = true;
        return false;
      }

      fileChip.textContent = file.name + ' (' + formatBytes(file.size) + ')';
      fileChip.hidden = false;
      return true;
    }

    if (fileInput && dropzone) {
      fileInput.addEventListener('change', updateFilePreview);

      ['dragenter', 'dragover'].forEach(function (evtName) {
        dropzone.addEventListener(evtName, function (e) {
          e.preventDefault();
          dropzone.classList.add('is-dragover');
        });
      });

      ['dragleave', 'drop'].forEach(function (evtName) {
        dropzone.addEventListener(evtName, function (e) {
          e.preventDefault();
          dropzone.classList.remove('is-dragover');
        });
      });
    }

    if (!form) return;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      hideAlert('submit-error');
      hideAlert('submit-success');

      ['title', 'abstract', 'keywords', 'subject_area', 'paper_pdf'].forEach(
        function (f) { setFieldError(f, ''); }
      );
      dropzone.classList.remove('is-invalid');

      var title = document.getElementById('title').value.trim();
      var abstract = document.getElementById('abstract').value.trim();
      var keywords = document.getElementById('keywords').value.trim();
      var subjectArea = document.getElementById('subject_area').value;
      var file = fileInput.files && fileInput.files[0];

      var valid = true;

      if (title.length < 3 || title.length > 300) {
        setFieldError('title', 'Title is required (3 to 300 characters).');
        valid = false;
      }

      if (abstract.length < 20) {
        setFieldError('abstract', 'Abstract must be at least 20 characters.');
        valid = false;
      }

      if (keywords.length < 2 || keywords.length > 300) {
        setFieldError('keywords', 'Enter keywords separated by commas (max 300 chars).');
        valid = false;
      }

      if (!subjectArea) {
        setFieldError('subject_area', 'Please select a subject area.');
        valid = false;
      }

      if (!file) {
        setFieldError('paper_pdf', 'Please attach your manuscript as a PDF file.');
        dropzone.classList.add('is-invalid');
        valid = false;
      } else if (!updateFilePreview()) {
        valid = false;
      }

      if (!valid) return;

      var formData = new FormData(form);
      submitBtn.disabled = true;
      submitBtn.textContent = 'Uploading manuscript...';

      fetch('/submit', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'fetch',
        },
        credentials: 'same-origin',
        body: formData,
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
              'submit-error',
              (result.data && result.data.error) || 'Paper submission failed.'
            );
            submitBtn.disabled = false;
            submitBtn.textContent = 'Submit Manuscript';
            return;
          }

          showAlert(
            'submit-success',
            (result.data && result.data.message) ||
              'Paper submitted successfully! Status: Submitted (Version 1).'
          );
          form.reset();
          fileChip.hidden = true;
          fileChip.textContent = '';
          submitBtn.disabled = false;
          submitBtn.textContent = 'Submit Manuscript';
          window.scrollTo({ top: 0, behavior: 'smooth' });
        })
        .catch(function () {
          showAlert('submit-error', 'Network error during upload. Please try again.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Submit Manuscript';
        });
    });
  });
})();
