(function () {
  const PROFILE_URL = 'https://veoaifree.com/profile/';

  function showActivationOverlay() {
    if (document.getElementById('__veo_activation_overlay__')) return;

    const overlay = document.createElement('div');
    overlay.id = '__veo_activation_overlay__';
    overlay.style.cssText = [
      'position:fixed',
      'top:0',
      'left:0',
      'width:100vw',
      'height:100vh',
      'background:rgba(11, 18, 32, 0.85)',
      'backdrop-filter:blur(8px)',
      'z-index:2147483647',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'color:#ffffff',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'user-select:none'
    ].join(';');

    overlay.innerHTML = `
      <div style="background:#1e293b; padding:32px 40px; border-radius:16px; box-shadow:0 20px 40px rgba(0,0,0,0.4); text-align:center; border:1px solid rgba(255,255,255,0.1);">
        <div style="width:48px; height:48px; border:4px solid rgba(255,229,82,0.2); border-top-color:#ffe552; border-radius:50%; animation: __veo_spin 0.8s linear infinite; margin:0 auto 20px auto;"></div>
        <h2 style="margin:0 0 8px 0; font-size:20px; font-weight:700; color:#ffe552;">Activating Your Account...</h2>
        <p style="margin:0; font-size:14px; color:#94a3b8;">Activating Ultra Account. Please wait a moment...</p>
      </div>
      <style>
        @keyframes __veo_spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      </style>
    `;

    (document.body || document.documentElement).appendChild(overlay);
  }

  function startActivation(token) {
    if (!token || token.length !== 64 || window.__veo_activation_started) return;
    window.__veo_activation_started = true;
    
    if (document.body) {
      showActivationOverlay();
    } else {
      document.addEventListener('DOMContentLoaded', showActivationOverlay);
    }

    if (location.search.includes('veo_token')) {
      history.replaceState({}, '', location.pathname + location.hash);
    }

    chrome.runtime.sendMessage({ type: 'ACTIVATE_TOKEN', token: token }, function (res) {
      if (chrome.runtime.lastError) {
        console.warn('[VEO] ACTIVATE_TOKEN error:', chrome.runtime.lastError.message);
      }
      setTimeout(() => {
        window.location.replace('https://flow.google.com/');
      }, 500);
    });

    setTimeout(() => {
      window.location.replace('https://flow.google.com/');
    }, 2500);
  }

  function isFlowPage() {
    try {
      const u = location.href;
      return u.indexOf('https://flow.google.com/') === 0;
    } catch (e) {
      return false;
    }
  }

  function isStickyButtonPage() {
    try {
      const u = location.href;
      if (u.indexOf('https://labs.google/fx/api/auth/signin') === 0) return true;
      if (u.indexOf('https://accounts.google.com/v3/signin/') === 0) return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function showStickyProfileButton() {
    if (document.getElementById('__veo_sticky_profile_btn__')) return;

    const btn = document.createElement('a');
    btn.id = '__veo_sticky_profile_btn__';
    btn.href = PROFILE_URL;
    btn.target = '_blank';
    btn.rel = 'noopener noreferrer';
    btn.textContent = 'Connect Google Flow';
    btn.setAttribute('aria-label', 'Go to VEOAIFREE Profile');
    btn.style.cssText = [
      'position:fixed',
      'right:20px',
      'bottom:20px',
      'z-index:2147483646',
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
      'gap:8px',
      'height:48px',
      'padding:0 18px',
      'border-radius:999px',
      'background:linear-gradient(270deg,#ffe552 -8.96%,#adff33 100%)',
      'color:#0b1220',
      'font-size:14px',
      'font-weight:700',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'text-decoration:none',
      'box-shadow:0 8px 28px rgba(0,0,0,.28)',
      'cursor:pointer',
      'border:none',
      'user-select:none'
    ].join(';');

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      window.location.href = PROFILE_URL;
    });

    (document.body || document.documentElement).appendChild(btn);
  }

  const urlToken = new URLSearchParams(location.search).get('veo_token');
  if (urlToken && urlToken.length === 64) {
    startActivation(urlToken);
    return;
  }

  chrome.storage.local.get(['pendingToken'], (r) => {
    if (r && r.pendingToken && r.pendingToken.length === 64) {
      startActivation(r.pendingToken);
    }
  });

  if (isStickyButtonPage()) {
    function mountSticky() {
      showStickyProfileButton();
    }
    if (document.body) {
      mountSticky();
    } else {
      document.addEventListener('DOMContentLoaded', mountSticky);
    }
    return;
  }

  if (!isFlowPage()) {
    return;
  }

  let sessionChecked = false;

  function getUltraButton() {
    try {
      const r = document.evaluate(
        '//*[@id="__next"]/div[1]/div/button[2]',
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null
      );
      if (r.singleNodeValue) return r.singleNodeValue;
    } catch (e) {}
    try {
      const r = document.evaluate(
        '//button[.//div[contains(text(),"ULTRA")]]',
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null
      );
      return r.singleNodeValue;
    } catch (e) {
      return null;
    }
  }

  function isUltraActive() {
    try {
      const r = document.evaluate(
        '//div[contains(text(),"ULTRA")]',
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null
      );
      if (r.singleNodeValue) return true;
    } catch (e) {}
    const btn = getUltraButton();
    return !!(btn && btn.textContent && btn.textContent.includes('ULTRA'));
  }

  function disableTargetButton() {
    const btn = getUltraButton();
    if (!btn || btn.dataset.veoDisabled === 'true') return;
    btn.style.pointerEvents = 'none';
    btn.style.opacity = '0.65';
    btn.style.cursor = 'not-allowed';
    btn.title = 'This action is disabled';
    btn.dataset.veoDisabled = 'true';
    btn.addEventListener(
      'click',
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return false;
      },
      true
    );
  }

  function checkSessionOnce() {
    if (sessionChecked) return;
    sessionChecked = true;
    chrome.runtime.sendMessage({ type: 'CHECK_SESSION' }, function (res) {
      if (chrome.runtime.lastError) {
        console.warn('[VEO] CHECK_SESSION error:', chrome.runtime.lastError.message);
      }
      // If session check returns invalid or redirected, force navigate current tab to profile
      if (res && res.redirected) {
        window.location.replace(PROFILE_URL);
      }
    });
  }

  let canCheck = false;
  let stableNoUltra = 0;
  const STABLE_NEEDED = 6;

  function allowCheck() {
    canCheck = true;
  }

  if (document.readyState === 'complete') {
    setTimeout(allowCheck, 4000);
  } else {
    window.addEventListener('load', function () {
      setTimeout(allowCheck, 4000);
    });
  }
  setTimeout(allowCheck, 10000);

  function checkStatus() {
    if (!isFlowPage()) return;
    if (!canCheck) return;

    if (isUltraActive()) {
      stableNoUltra = 0;
      disableTargetButton();
      return;
    }

    stableNoUltra++;
    if (stableNoUltra >= STABLE_NEEDED) {
      checkSessionOnce();
    }
  }

  setInterval(checkStatus, 500);
})();