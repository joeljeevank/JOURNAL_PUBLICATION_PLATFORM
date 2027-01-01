/* Shared auth state, left sidebar menu, mobile drawer toggle, safe DOM helpers & toast */
(function () {
  'use strict';

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message) {
    var toast = document.getElementById('site-toast');
    var msgEl = document.getElementById('site-toast-msg');
    if (!toast || !msgEl) return;
    msgEl.textContent = message;
    toast.hidden = false;
    window.clearTimeout(window.__campusToastTimer);
    window.__campusToastTimer = window.setTimeout(function () {
      toast.hidden = true;
    }, 4500);
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === 'string') el.textContent = text;
    return el;
  }

  function buildLink(href, className, text) {
    var a = createEl('a', className, text);
    a.href = href;
    return a;
  }

  function buildLogoutForm(btnClass, label) {
    var form = createEl('form', 'logout-form');
    form.method = 'POST';
    form.action = '/logout';
    var btn = createEl('button', btnClass, label || 'Logout');
    btn.type = 'submit';
    form.appendChild(btn);
    return form;
  }

  function getInitials(name) {
    var parts = String(name || 'A')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return 'A';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function populateSidebarUser(user) {
    if (!user) return;
    var nameEl = document.getElementById('sidebar-user-name');
    var metaEl = document.getElementById('sidebar-user-meta');
    var avatarEl = document.getElementById('sidebar-user-avatar');

    if (nameEl) nameEl.textContent = user.full_name || 'Author';
    if (metaEl) metaEl.textContent = user.department || user.email || 'Author Account';
    if (avatarEl) avatarEl.textContent = getInitials(user.full_name);
  }

  // Ensures logged-in author menu (User, My Papers, Submit Paper, Logout) lives on the LEFT menu
  function ensureLeftDrawer(user) {
    if (!user || document.getElementById('author-sidebar')) return;
    if (document.getElementById('left-auth-drawer')) return;

    var path = window.location.pathname;
    var backdrop = createEl('div', 'left-drawer-backdrop');
    backdrop.id = 'left-drawer-backdrop';

    var drawer = createEl('aside', 'left-drawer');
    drawer.id = 'left-auth-drawer';
    drawer.setAttribute('aria-label', 'Author menu');

    var head = createEl('div', 'author-sidebar__brand');
    var logoFrame = createEl('span', 'logo-frame logo-frame--sm');
    var logoImg = document.createElement('img');
    logoImg.src = '/assets/college-logo.png';
    logoImg.alt = 'Madras Christian College crest logo';
    logoImg.width = 40;
    logoImg.height = 40;
    logoFrame.appendChild(logoImg);

    var brandText = createEl('div', 'author-sidebar__brand-text');
    brandText.appendChild(createEl('span', 'author-sidebar__title', 'The Campus Scholar'));
    brandText.appendChild(createEl('span', 'author-sidebar__sub', 'Author Portal'));

    var closeBtn = createEl('button', 'left-drawer__close', '\u00d7');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close menu');

    head.appendChild(logoFrame);
    head.appendChild(brandText);
    head.appendChild(closeBtn);

    var userCard = createEl('div', 'author-sidebar__user');
    userCard.appendChild(createEl('span', 'author-sidebar__avatar', getInitials(user.full_name)));
    var userInfo = createEl('div', 'author-sidebar__user-info');
    userInfo.appendChild(createEl('span', 'author-sidebar__user-name', user.full_name || 'Author'));
    userInfo.appendChild(
      createEl('span', 'author-sidebar__user-meta', user.department || user.email || '')
    );
    userCard.appendChild(userInfo);

    var nav = createEl('nav', 'author-sidebar__nav');
    nav.appendChild(
      buildLink(
        '/submit',
        'author-sidebar__link' + (path === '/submit' ? ' is-active' : ''),
        'Submit Paper'
      )
    );
    nav.appendChild(
      buildLink(
        '/my-papers',
        'author-sidebar__link' + (path === '/my-papers' ? ' is-active' : ''),
        'My Papers'
      )
    );
    nav.appendChild(
      buildLink(
        '/change-password',
        'author-sidebar__link' + (path === '/change-password' ? ' is-active' : ''),
        'Change Password'
      )
    );

    var footer = createEl('div', 'author-sidebar__footer');
    footer.appendChild(buildLogoutForm('author-sidebar__logout', 'Logout'));

    drawer.appendChild(head);
    drawer.appendChild(userCard);
    drawer.appendChild(nav);
    drawer.appendChild(footer);

    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);

    function setOpen(open) {
      drawer.classList.toggle('is-open', open);
      backdrop.classList.toggle('is-open', open);
    }

    closeBtn.addEventListener('click', function () { setOpen(false); });
    backdrop.addEventListener('click', function () { setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setOpen(false);
    });

    window.__toggleLeftDrawer = setOpen;
  }

  function renderHeaderAuth(data) {
    var desktopSlot = document.getElementById('header-auth-desktop');
    var mobileSlot = document.getElementById('header-auth-mobile');
    var isLoggedIn = Boolean(data && data.loggedIn && data.user);

    if (isLoggedIn) {
      populateSidebarUser(data.user);
      ensureLeftDrawer(data.user);
    }

    if (desktopSlot) {
      desktopSlot.innerHTML = '';
      if (isLoggedIn) {
        // Keep top-right clean: author items live in the LEFT menu
        var menuBtn = createEl('button', 'btn btn--header-ghost btn--sm header-drawer-btn');
        menuBtn.type = 'button';
        menuBtn.textContent = '\u2630  ' + (data.user.full_name || 'Author Menu');
        menuBtn.addEventListener('click', function () {
          if (window.__toggleLeftDrawer) window.__toggleLeftDrawer(true);
        });
        desktopSlot.appendChild(menuBtn);
      } else {
        desktopSlot.appendChild(buildLink('/login', 'btn btn--header-ghost btn--sm', 'Login'));
        desktopSlot.appendChild(buildLink('/register', 'btn btn--gold btn--sm', 'Register'));
      }
    }

    if (mobileSlot) {
      mobileSlot.innerHTML = '';
      if (isLoggedIn) {
        mobileSlot.appendChild(
          createEl('p', 'nav-mobile__link', 'Signed in as ' + data.user.full_name)
        );
        mobileSlot.appendChild(
          buildLink('/my-papers', 'btn btn--header-ghost btn--full', 'My Papers')
        );
        mobileSlot.appendChild(
          buildLink('/submit', 'btn btn--gold btn--full', 'Submit Paper')
        );
        mobileSlot.appendChild(buildLogoutForm('btn btn--header-ghost btn--full'));
      } else {
        mobileSlot.appendChild(buildLink('/login', 'btn btn--header-ghost btn--full', 'Login'));
        mobileSlot.appendChild(buildLink('/register', 'btn btn--gold btn--full', 'Register'));
      }
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    // Persistent Left Sidebar mobile toggle (for /submit and /my-papers)
    var sidebar = document.getElementById('author-sidebar');
    var sidebarToggle = document.getElementById('sidebar-toggle');
    var sidebarClose = document.getElementById('sidebar-close');
    var sidebarBackdrop = document.getElementById('sidebar-backdrop');

    if (sidebar) {
      var setSidebarOpen = function (open) {
        sidebar.classList.toggle('is-open', open);
        if (sidebarBackdrop) sidebarBackdrop.classList.toggle('is-open', open);
        if (sidebarToggle) sidebarToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      };
      if (sidebarToggle) sidebarToggle.addEventListener('click', function () { setSidebarOpen(true); });
      if (sidebarClose) sidebarClose.addEventListener('click', function () { setSidebarOpen(false); });
      if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', function () { setSidebarOpen(false); });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') setSidebarOpen(false);
      });
    }

    // Standard header mobile menu toggle
    var menuToggle = document.getElementById('menu-toggle');
    var mobileMenu = document.getElementById('mobile-menu');
    if (menuToggle && mobileMenu) {
      menuToggle.addEventListener('click', function () {
        var open = mobileMenu.classList.toggle('is-open');
        menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }

    // Toast close button
    var toastClose = document.getElementById('site-toast-close');
    if (toastClose) {
      toastClose.addEventListener('click', function () {
        var toast = document.getElementById('site-toast');
        if (toast) toast.hidden = true;
      });
    }

    // Coming-soon triggers
    document.querySelectorAll('[data-coming-soon]').forEach(function (el) {
      el.addEventListener('click', function () {
        showToast(el.getAttribute('data-coming-soon') || 'Coming soon.');
      });
    });

    // Show logout confirmation toast
    var params = new URLSearchParams(window.location.search);
    if (params.get('logged_out') === '1') {
      showToast('You have been logged out safely.');
      window.history.replaceState({}, '', window.location.pathname);
    }

    // Fetch session state
    fetch('/api/me', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(function (res) {
        return res.ok ? res.json() : { loggedIn: false, user: null };
      })
      .then(function (data) {
        window.__campusUser = data && data.loggedIn ? data.user : null;
        renderHeaderAuth(data);
        document.dispatchEvent(new CustomEvent('campus:auth-loaded', { detail: data }));
      })
      .catch(function () {
        renderHeaderAuth({ loggedIn: false, user: null });
      });
  });

  window.CampusScholar = {
    escapeHtml: escapeHtml,
    showToast: showToast,
  };
})();
