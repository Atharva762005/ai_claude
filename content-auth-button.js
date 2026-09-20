(function () {
  const PROFILE_URL = 'https://veoaifree.com/profile/';

  function shouldShowButton() {
    const u = location.href;
    // labs OAuth callback error
    if (u.indexOf('https://labs.google/fx/api/auth/signin') === 0) return true;
    // Google sign-in identifier page
    if (u.indexOf('https://accounts.google.com/v3/signin/identifier') === 0) return true;
    return false;
  }

  function injectStickyButton() {
    if (!shouldShowButton()) return;
    if (document.getElementById('__veo_profile_sticky_btn__')) return;

    const btn = document.createElement('a');
    btn.id = '__veo_profile_sticky_btn__';
    btn.href = PROFILE_URL;
    btn.textContent = 'Go to Profile';
    btn.setAttribute('title', 'Open VEOAIFREE Profile');
    btn.style.cssText = [
      'position:fixed',
      'right:20px',
      'bottom:20px',
      'z-index:2147483646',
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
      'height:48px',
      'padding:0 18px',
      'border-radius:999px',
      'background:linear-gradient(270deg,#ffe552 -8.96%,#adff33 100%)',
      'color:#0b1220',
      'font-size:14px',
      'font-weight:700',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'text-decoration:none',
      'box-shadow:0 8px 24px rgba(0,0,0,.25)',
      'cursor:pointer',
      'border:none'
    ].join(';');

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      window.location.href = PROFILE_URL;
    });

    (document.body || document.documentElement).appendChild(btn);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectStickyButton);
  } else {
    injectStickyButton();
  }

  // SPA / delayed body
  let tries = 0;
  const t = setInterval(function () {
    tries++;
    injectStickyButton();
    if (document.getElementById('__veo_profile_sticky_btn__') || tries > 20) {
      clearInterval(t);
    }
  }, 500);
})();