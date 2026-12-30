/* ============================================================
   荔园圈 · Toast、弹窗与登录引导
   ============================================================ */

import { store } from '../core/index.js';
import { esc } from './format.js';
import { icon } from './icons.js';
import { currentNext, loginHref } from './routing.js';

var INITIAL_FOCUSABLE = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]):not([data-modal-close]), a[href], [tabindex]:not([tabindex="-1"])';
  var FOCUSABLE = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/* ---------------- Toast ---------------- */
  function toast(message, type, duration) {
    var wrap = document.getElementById('cl-toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'cl-toast-wrap';
      wrap.className = 'cl-toast-wrap';
      wrap.setAttribute('aria-live', 'polite');
      (document.getElementById('cl-overlays') || document.body).appendChild(wrap);
    }
    var el = document.createElement('div');
    el.className = 'cl-toast' + (type === 'success' ? ' cl-toast--success' : type === 'error' ? ' cl-toast--error' : '');
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, duration || 2400);
  }

  /* ---------------- Modal ---------------- */
  var _modalStack = [];
  var _modalKeyBound = false;
  var _bodyOverflow = '';

  function bindOverlayKeyboard() {
    if (_modalKeyBound) return;
    _modalKeyBound = true;
    document.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (e.repeat) return;
        if (_modalStack.length) {
          _modalStack[_modalStack.length - 1].close();
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        var openMenus = document.querySelectorAll('.cl-menu.is-open');
        if (openMenus.length) {
          var menuWrap = openMenus[openMenus.length - 1].closest('.cl-menu-wrap');
          var toggle = menuWrap && menuWrap.querySelector('[data-action="toggle-menu"]');
          closeAllMenus();
          if (toggle && typeof toggle.focus === 'function') toggle.focus();
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      if (e.key !== 'Tab' || !_modalStack.length) return;
      var modalEl = _modalStack[_modalStack.length - 1].wrap.querySelector('.cl-modal');
      if (!modalEl) return;
      var focusable = Array.from(modalEl.querySelectorAll(FOCUSABLE));
      if (!focusable.length) {
        e.preventDefault();
        modalEl.focus();
        return;
      }
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      var active = document.activeElement;
      var outside = !modalEl.contains(active);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  function closeAllModals() {
    while (_modalStack.length) _modalStack[_modalStack.length - 1].close(false);
  }

  function modal(opts) {
    opts = opts || {};
    bindOverlayKeyboard();
    var wrap = document.createElement('div');
    wrap.className = 'cl-modal-backdrop';
    wrap.innerHTML =
      '<div class="cl-modal" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || 'Dialog') + '" tabindex="-1">' +
        '<div class="cl-modal-head">' +
          '<h3 class="cl-modal-title">' + esc(opts.title || '') + '</h3>' +
          '<button type="button" class="cl-icon-btn" data-modal-close aria-label="Close">' + icon('close') + '</button>' +
        '</div>' +
        '<div class="cl-modal-body">' + (opts.bodyHtml || '') + '</div>' +
        (opts.actionsHtml ? '<div class="cl-modal-actions">' + opts.actionsHtml + '</div>' : '') +
      '</div>';
    var triggerEl = document.activeElement;
    var closed = false;
    var entry = { wrap: wrap, close: close };
    var appEl = document.querySelector('.cl-app');
    if (!_modalStack.length) {
      _bodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      if (appEl) appEl.inert = true;
    } else {
      _modalStack[_modalStack.length - 1].wrap.inert = true;
    }
    _modalStack.push(entry);
    (document.getElementById('cl-overlays') || document.body).appendChild(wrap);

    function close(restoreFocus) {
      if (closed) return;
      var index = _modalStack.indexOf(entry);
      if (index === -1) return;
      while (_modalStack.length - 1 > index) _modalStack[_modalStack.length - 1].close(false);
      closed = true;
      try {
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      } finally {
        var currentIndex = _modalStack.indexOf(entry);
        if (currentIndex > -1) _modalStack.splice(currentIndex, 1);
        if (_modalStack.length) {
          _modalStack[_modalStack.length - 1].wrap.inert = false;
        } else {
          if (appEl) appEl.inert = false;
          document.body.style.overflow = _bodyOverflow;
        }
        if (restoreFocus !== false && triggerEl && triggerEl.isConnected && typeof triggerEl.focus === 'function') {
          triggerEl.focus();
        }
      }
      if (typeof opts.onClose === 'function') opts.onClose();
    }

    var backdropDown = false;
    var downEvent = typeof window !== 'undefined' && 'PointerEvent' in window ? 'pointerdown' : 'mousedown';
    wrap.addEventListener(downEvent, function (e) { backdropDown = e.target === wrap; });
    wrap.addEventListener('click', function (e) {
      var shouldClose = e.target === wrap && backdropDown;
      backdropDown = false;
      if (shouldClose || (e.target.closest && e.target.closest('[data-modal-close]'))) close();
    });
    var firstInput = wrap.querySelector(INITIAL_FOCUSABLE);
    var focusTarget = firstInput || wrap.querySelector('[data-modal-close]') || wrap.querySelector('.cl-modal');
    if (focusTarget && focusTarget.focus) { try { focusTarget.focus(); } catch { /* ignore */ } }
    if (typeof opts.onMount === 'function') {
      try {
        opts.onMount(wrap, close);
      } catch (err) {
        close(false);
        throw err;
      }
    }
    return { el: wrap, close: close };
  }

  function confirmDialog(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var answered = false;
      modal({
        title: opts.title || 'Please confirm',
        bodyHtml: '<p style="margin:0">' + esc(opts.message || '') + '</p>',
        actionsHtml:
          '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-act="cancel">' + esc(opts.cancelText || 'Cancel') + '</button>' +
          '<button type="button" class="cl-btn ' + (opts.danger ? 'cl-btn--danger' : 'cl-btn--primary') + ' cl-btn--sm" data-act="ok">' + esc(opts.confirmText || 'Confirm') + '</button>',
        onClose: function () { if (!answered) resolve(false); },
        onMount: function (el, close) {
          el.querySelector('[data-act="cancel"]').addEventListener('click', function () { answered = true; close(); resolve(false); });
          el.querySelector('[data-act="ok"]').addEventListener('click', function () { answered = true; close(); resolve(true); });
        }
      });
    });
  }

  function requireLogin(message, opts) {
    if (store.currentUser()) return true;
    var target = opts && opts.next !== undefined ? opts.next : currentNext();
    modal({
      title: 'Log in to continue',
      bodyHtml: '<p style="margin:0">' + esc(message || 'Log in to join the conversation.') + '</p>',
      actionsHtml:
        '<button type="button" class="cl-btn cl-btn--ghost cl-btn--sm" data-act="cancel">Not now</button>' +
        '<a class="cl-btn cl-btn--primary cl-btn--sm" href="' + loginHref(target) + '">Go to login</a>',
      onMount: function (el, close) {
        el.querySelector('[data-act="cancel"]').addEventListener('click', close);
      }
    });
    return false;
  }

function closeAllMenus() {
    var menus = document.querySelectorAll('.cl-menu.is-open');
    for (var i = 0; i < menus.length; i++) menus[i].classList.remove('is-open');
    var btns = document.querySelectorAll('[data-action="toggle-menu"][aria-expanded="true"]');
    for (var j = 0; j < btns.length; j++) btns[j].setAttribute('aria-expanded', 'false');
  }

export { toast, modal, confirmDialog, requireLogin, closeAllMenus, closeAllModals, bindOverlayKeyboard };
