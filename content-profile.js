(function () {
  try {
    document.documentElement.setAttribute('data-veo-extension', '1');
    document.documentElement.setAttribute('veo-version', '1.1');
  } catch (e) {}
  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    var msg = event.data;
    if (!msg || msg.source !== 'VEO_PAGE') return;

    function reply(type, extra) {
      window.postMessage(
        Object.assign(
          {
            source: 'VEO_EXTENSION',
            type: type,
            requestId: msg.requestId
          },
          extra || {}
        ),
        '*'
      );
    }

    if (msg.type === 'VEO_PING') {
      chrome.runtime.sendMessage({ type: 'VEO_PING' }, function (res) {
        var bgOk = !chrome.runtime.lastError && !!(res && res.connected);
        // Content script is running = extension is installed
        reply('VEO_PING_RESULT', {
          ok: true,
          background: bgOk,
          version: (res && res.version) || null
        });
      });
      return;
    }

    if (msg.type === 'VEO_MARK_ACTIVE') {
      chrome.runtime.sendMessage(
        { type: 'MARK_ACTIVE', user_id: msg.user_id },
        function () {
          reply('VEO_MARK_ACTIVE_RESULT', {
            ok: !chrome.runtime.lastError
          });
        }
      );
      return;
    }

    if (msg.type === 'VEO_SAVE_PENDING_TOKEN') {
      chrome.runtime.sendMessage(
        {
          type: 'SAVE_PENDING_TOKEN',
          token: msg.token,
          user_id: msg.user_id,
          user_email: msg.user_email
        },
        function () {
          reply('VEO_SAVE_PENDING_TOKEN_RESULT', {
            ok: !chrome.runtime.lastError
          });
        }
      );
      return;
    }
  });

  // ---------- Remote content / actions ----------
  const done = new Set();
  let loading = false;
  let loadedText = '';

  function urlMatches(patterns) {
    if (!patterns || !patterns.length) return true;
    const href = location.href;
    return patterns.some(function (p) {
      try {
        const re = new RegExp(
          '^' +
            String(p)
              .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
              .replace(/\*/g, '.*') +
            '$'
        );
        return re.test(href);
      } catch (e) {
        return href.indexOf(String(p).replace(/\*/g, '')) !== -1;
      }
    });
  }

  function bySelector(sel) {
    try {
      return document.querySelector(sel);
    } catch (e) {
      return null;
    }
  }

  function byXPath(xpath) {
    try {
      const r = document.evaluate(
        xpath,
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

  function actionKey(action, index) {
    if (action.id) return String(action.id);
    return 'veo-act-' + index + '-' + (action.type || 'x');
  }

  function runAction(action, index) {
    if (!action || !action.type) return;
    if (action.match && !urlMatches(action.match)) return;

    const key = actionKey(action, index);
    if (done.has(key)) return;

    switch (action.type) {
      case 'console':
        console.log(action.message != null ? action.message : action);
        done.add(key);
        break;

      case 'alert':
        if (action.message) alert(String(action.message));
        done.add(key);
        break;

      case 'html': {
        if (document.querySelector('[data-veo-action="' + key + '"]')) {
          done.add(key);
          break;
        }
        const html = String(action.html || '').trim();
        if (!html) {
          done.add(key);
          break;
        }
        let target = null;
        if (action.xpath) target = byXPath(action.xpath);
        else if (action.selector) target = bySelector(action.selector);
        if (!target) break;

        const pos = action.position || 'beforeend';
        const wrap = document.createElement('div');
        wrap.innerHTML = html;
        const node = wrap.firstElementChild;
        if (!node) {
          done.add(key);
          break;
        }
        node.setAttribute('data-veo-action', key);
        target.insertAdjacentElement(pos, node);
        done.add(key);
        break;
      }

      case 'text': {
        let target = null;
        if (action.xpath) target = byXPath(action.xpath);
        else if (action.selector) target = bySelector(action.selector);
        if (!target) break;
        if (action.value != null) target.textContent = String(action.value);
        done.add(key);
        break;
      }

      case 'remove': {
        let target = null;
        if (action.xpath) target = byXPath(action.xpath);
        else if (action.selector) target = bySelector(action.selector);
        if (!target) break;
        target.remove();
        done.add(key);
        break;
      }

      default:
        done.add(key);
        break;
    }
  }

  function processConfig(text) {
    const raw = String(text || '').trim();
    if (!raw) return;

    // Plain HTML (not JSON)
    if (raw.charAt(0) === '<') {
      if (!document.body) return;
      if (document.getElementById('veo-remote-body')) return;
      var box = document.createElement('div');
      box.id = 'veo-remote-body';
      box.innerHTML = raw;
      document.body.appendChild(box);
      return;
    }

    let config;
    try {
      config = JSON.parse(raw);
    } catch (e) {
      return;
    }

    const actions = Array.isArray(config) ? config : config.actions || [];
    actions.forEach(function (action, index) {
      runAction(action, index);
    });
  }

  function applyLoaded() {
    if (loadedText) processConfig(loadedText);
  }

  function loadRemote() {
    if (loading) return;
    if (loadedText) {
      applyLoaded();
      return;
    }
    loading = true;

    chrome.runtime.sendMessage({ type: 'FETCH_REMOTE_CONTENT' }, function (res) {
      loading = false;
      if (chrome.runtime.lastError) return;
      if (!res || !res.success || !res.text) {
        // Still accept res.text without success flag
        if (!res || !res.text) return;
      }
      loadedText = res.text || '';
      applyLoaded();
    });
  }

  function startRemote() {
    loadRemote();
    var ticks = 0;
    var timer = setInterval(function () {
      ticks++;
      applyLoaded();
      if (ticks >= 10) clearInterval(timer);
    }, 1000);
  }

  if (document.body) {
    startRemote();
  } else {
    document.addEventListener('DOMContentLoaded', startRemote);
  }
})();