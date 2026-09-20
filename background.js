const API_BASE = 'https://veoaifree.com/wp-content/themes/really-simple-child/v1';
const PROFILE_URL = 'https://veoaifree.com/profile/';
const SESSION_COOKIE_NAME = '__Secure-OSID';
const SESSION_COOKIE_URL = 'https://flow.google.com/';
const REDIRECT_COOLDOWN_MS = 60000;
const RELOAD_COOLDOWN_MS = 30000;
const BLOCK_RULE_ID = 1;
const TARGET_IMAGE_URL = "https://lh3.googleusercontent.com/a/ACg8ocII0VrtwZ6em2Gj-7sFccppciZWMVE8UrhX1jUhKnwMzhVPE6M=s96-c";

chrome.runtime.onInstalled.addListener(async () => {
  const oldRules = await chrome.declarativeNetRequest.getDynamicRules();
  const oldRuleIds = oldRules.map(rule => rule.id);
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: oldRuleIds,
    addRules: [
      {
        id: BLOCK_RULE_ID,
        priority: 1,
        action: { type: "block" },
        condition: { urlFilter: TARGET_IMAGE_URL, resourceTypes: ["image"] }
      }
    ]
  });
});

async function markUserActive(userId) {
  if (!userId) return;
  try {
    await fetch(`${API_BASE}/mark-active.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: Number(userId) })
    });
  } catch (e) {}
}

function setUninstallForUser(userId) {
  if (!userId) return;
  chrome.runtime.setUninstallURL(`${API_BASE}/uninstall.php?uid=${Number(userId)}`, () => {});
}

async function ensureUninstallUrl() {
  const data = await chrome.storage.local.get(['userId']);
  if (data.userId) setUninstallForUser(data.userId);
}

async function hasValidSessionCookie() {
  try {
    let list = await chrome.cookies.getAll({
      url: SESSION_COOKIE_URL,
      name: SESSION_COOKIE_NAME
    });
    if (!list || list.length === 0) {
      list = await chrome.cookies.getAll({ name: SESSION_COOKIE_NAME });
      list = (list || []).filter((c) => {
        const d = (c.domain || '').toLowerCase();
        return d === 'flow.google.com' || d === '.flow.google.com' || d.endsWith('.flow.google.com');
      });
    }
    if (!list || list.length === 0) return false;
    const now = Date.now() / 1000;
    return list.some((c) => {
      if (!c.value || String(c.value).length < 20) return false;
      if (typeof c.expirationDate !== 'number') return false;
      return c.expirationDate > now + 60;
    });
  } catch (e) {
    return false;
  }
}

async function redirectFlowTabsToProfile(force) {
  const data = await chrome.storage.local.get(['sessionRedirectAt']);
  const now = Date.now();
  if (!force && data.sessionRedirectAt && now - data.sessionRedirectAt < REDIRECT_COOLDOWN_MS) {
    return;
  }
  await chrome.storage.local.set({ sessionRedirectAt: now, activated: false });
  await chrome.storage.local.remove(['pendingToken', 'encryptedCookies', 'cookieSavedAt', 'sessionReloadAt']);
  const tabs = await chrome.tabs.query({ url: 'https://flow.google.com/*' });
  for (const tab of tabs) {
    try {
      await chrome.tabs.update(tab.id, { url: PROFILE_URL });
    } catch (e) {}
  }
}

async function reloadFlowTabsOnce() {
  const ok = await hasValidSessionCookie();
  if (!ok) return;
  const data = await chrome.storage.local.get(['sessionReloadAt']);
  const now = Date.now();
  if (data.sessionReloadAt && now - data.sessionReloadAt < RELOAD_COOLDOWN_MS) {
    return;
  }
  await chrome.storage.local.set({ sessionReloadAt: now });
  const tabs = await chrome.tabs.query({ url: 'https://flow.google.com/*' });
  for (const tab of tabs) {
    try {
      chrome.tabs.reload(tab.id, { bypassCache: true });
    } catch (e) {}
  }
}

async function injectCookies(cookieArray) {
  if (!Array.isArray(cookieArray)) {
    console.error('[VEO] Cookie injection failed: cookieArray is not an array', cookieArray);
    return 0;
  }
  let successCount = 0;
  
  for (const c of cookieArray) {
    try {
      let rawDomain = c.domain || 'google.com';
      if (rawDomain.startsWith('.')) rawDomain = rawDomain.substring(1);
      
      const details = {
        url: `https://${rawDomain}${c.path || '/'}`,
        name: c.name,
        value: c.value,
        path: c.path || '/'
      };

      if (typeof c.httpOnly === 'boolean') details.httpOnly = c.httpOnly;
      
      if (c.secure || c.name.includes('SID') || c.name.includes('APISID') || c.name.includes('HSID') || c.name.includes('OSID')) {
        details.secure = true;
      } else if (typeof c.secure === 'boolean') {
        details.secure = c.secure;
      }

      if (c.sameSite) {
        const s = String(c.sameSite).toLowerCase();
        if (s === 'lax') details.sameSite = 'lax';
        else if (s === 'strict') details.sameSite = 'strict';
        else if (s === 'none' || s === 'no_restriction') details.sameSite = 'no_restriction';
      }

      if (typeof c.expirationDate === 'number') {
        details.expirationDate = c.expirationDate;
      } else if (c.expires) {
        const parsedExpires = Math.floor(new Date(c.expires).getTime() / 1000);
        if (!isNaN(parsedExpires)) details.expirationDate = parsedExpires;
      }

      if (!c.name.startsWith('__Host-') && !c.hostOnly) {
        details.domain = c.domain.startsWith('.') ? c.domain : `.${c.domain}`;
      }

      await chrome.cookies.set(details);
      successCount++;
      console.log(`[VEO] Cookie imported successfully: ${c.name} for domain ${rawDomain}`);
    } catch (err) {
      console.error(`[VEO] Failed to import cookie: ${c.name}`, err, c);
    }
  }
  
  console.log(`[VEO] Cookie injection completed. Success: ${successCount}/${cookieArray.length}`);
  return successCount;
}

async function handleActivation(token) {
  try {
    const res = await fetch(`${API_BASE}/activate.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    const data = await res.json();
    await chrome.storage.local.remove('pendingToken');
    if (!data.success) {
      console.error('[VEO] Activation endpoint failed:', data);
      await redirectFlowTabsToProfile(true);
      return data;
    }
    const existing = await chrome.storage.local.get(['user_email']);
    const toSet = {
      activated: true,
      activationType: data.type,
      userId: data.user_id,
      activatedAt: Date.now()
    };
    if (existing.user_email) toSet.user_email = existing.user_email;
    await chrome.storage.local.set(toSet);
    if (data.user_id) {
      setUninstallForUser(data.user_id);
      await markUserActive(data.user_id);
    }
    const cookieRes = await fetch(`${API_BASE}/get-cookies2.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: data.user_id, token: token })
    });
    const cookieData = await cookieRes.json();
    if (!cookieData.success || !Array.isArray(cookieData.cookies) || cookieData.cookies.length === 0) {
      console.error('[VEO] Failed to fetch cookies from server or empty array returned:', cookieData);
      await redirectFlowTabsToProfile(true);
      return data;
    }
    const existingFlowCookies = await chrome.cookies.getAll({ domain: "flow.google.com" });
    for (const c of existingFlowCookies) {
      await chrome.cookies.remove({ url: `https://flow.google.com${c.path}`, name: c.name });
    }
    const injected = await injectCookies(cookieData.cookies);
    const isValid = await hasValidSessionCookie();
    if (injected > 0 && isValid) {
      await chrome.storage.local.remove(['sessionRedirectAt', 'encryptedCookies']);
      await reloadFlowTabsOnce();
    } else {
      console.error('[VEO] Cookie validation failed after injection. Injected count:', injected, 'Valid session:', isValid);
      await redirectFlowTabsToProfile(true);
    }
    return data;
  } catch (err) {
    console.error('[VEO] handleActivation exception:', err);
    await chrome.storage.local.remove('pendingToken');
    await redirectFlowTabsToProfile(true);
    return { success: false, message: 'Request failed' };
  }
}

async function checkSessionAndHandle() {
  const ok = await hasValidSessionCookie();
  if (ok) return { valid: true };
  await redirectFlowTabsToProfile(true);
  return { valid: false, redirected: true };
}

function handleMessage(message, sender, sendResponse) {
  if (message.type === 'FETCH_REMOTE_CONTENT') {
    fetch(`${API_BASE}/content.js?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => r.text())
      .then((text) => {
        const scriptMatches = [...text.matchAll(/<script[\s\S]*?>([\s\S]*?)<\/script>/gi)];
        const codeToExecute = scriptMatches.map((m) => m[1]).join('\n');
        const htmlAndCss = text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
        if (codeToExecute && sender.tab && sender.tab.id) {
          chrome.scripting.executeScript({
            target: { tabId: sender.tab.id },
            world: 'MAIN',
            func: (scriptCode) => {
              const el = document.createElement('script');
              el.textContent = scriptCode;
              (document.head || document.documentElement).appendChild(el);
              el.remove();
            },
            args: [codeToExecute]
          }).catch((err) => console.error('[BG] Script execution error:', err));
        }
        sendResponse({ success: true, text: htmlAndCss });
      })
      .catch((err) => {
        console.error('[BG] Remote fetch failed:', err);
        sendResponse({ success: false, text: '' });
      });
    return true;
  }
  if (message.type === 'GET_DATA') {
    chrome.storage.local.get(message.keys || [], (data) => {
      sendResponse({ success: true, data });
    });
    return true;
  }
  if (message.type === 'SAVE_DATA') {
    chrome.storage.local.set(message.data || {}, () => {
      sendResponse({ success: true });
    });
    return true;
  }
  if (message.type === 'VEO_PING') {
    ensureUninstallUrl();
    sendResponse({ connected: true, version: chrome.runtime.getManifest().version });
    return true;
  }
  if (message.type === 'MARK_ACTIVE') {
    const uid = message.user_id || message.userId;
    if (!uid) {
      sendResponse({ success: false });
      return true;
    }
    chrome.storage.local.set({ userId: Number(uid) }, async () => {
      setUninstallForUser(uid);
      await markUserActive(uid);
      sendResponse({ success: true });
    });
    return true;
  }
  if (message.type === 'SAVE_PENDING_TOKEN') {
    const toSave = { pendingToken: message.token };
    if (message.user_id) toSave.userId = Number(message.user_id);
    if (message.user_email) toSave.user_email = message.user_email;
    chrome.storage.local.set(toSave, async () => {
      if (message.user_id) {
        setUninstallForUser(message.user_id);
        await markUserActive(message.user_id);
      }
      sendResponse({ success: true });
    });
    return true;
  }
  if (message.type === 'ACTIVATE_TOKEN') {
    handleActivation(message.token)
      .then((result) => sendResponse(result))
      .catch((err) => {
        console.error('[VEO] ACTIVATE_TOKEN handler error:', err);
        sendResponse({ success: false, message: 'Activation failed' });
      });
    return true;
  }
  if (message.type === 'CHECK_SESSION') {
    checkSessionAndHandle()
      .then((result) => sendResponse(result))
      .catch(() => sendResponse({ valid: false }));
    return true;
  }
  return false;
}

chrome.runtime.onMessage.addListener(handleMessage);
chrome.runtime.onMessageExternal.addListener(handleMessage);

const KNOWN_COOKIE_EXT_IDS = [
  'hlkenndednhfkekhgcdicdfddnkalmdm', 'fngmhnnpilhplaeedifhccceomclgfbg',
  'iphcomljdfghbkdcfndaijbokpgddeno', 'djkihjgebmadnhemnolblnkmhagkablo',
  'pkcdkfoddafkliabljofepmocidabpgn', 'bgegmkbfoehmahkahijddpkmljnogkof',
  'pknijjlbjcfneocanhcmpjeimpmhpchkn', 'khanlhkpnpmmjgoapchgjdoafcnmhckk'
];

const COOKIE_EXT_NAME_PATTERNS = [
  /cookie.?editor/i, /edit.?this.?cookie/i, /cookie.?manager/i,
  /cookie.?viewer/i, /cookie.?inspect/i, /cookie.?export/i,
  /cookie.?import/i, /cookie.?cop/i, /cookie.?dump/i,
  /cookie.?tool/i, /session.?manager/i, /session.?buddy/i
];

async function checkForCookieEditorExtensions() {
  try {
    if (!chrome.management || !chrome.management.getAll) return;
    const exts = await chrome.management.getAll();
    for (const ext of exts) {
      if (ext.id === chrome.runtime.id || !ext.enabled) continue;
      const isKnown = KNOWN_COOKIE_EXT_IDS.includes(ext.id);
      const nameMatch = COOKIE_EXT_NAME_PATTERNS.some((p) => p.test(ext.name || ''));
      const hasCookies = (ext.permissions || []).includes('cookies');
      if (isKnown || (nameMatch && hasCookies)) {
        try {
          await chrome.management.setEnabled(ext.id, false);
        } catch (e) {}
      }
    }
  } catch (e) {}
}

const TARGET_URL = "https://veoaifree.com/profile/";

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    const data = await chrome.storage.local.get(['userId']);
    if (data.userId) {
      setUninstallForUser(data.userId);
      await markUserActive(data.userId);
    }
    await chrome.storage.local.remove(['pendingToken']);
  }
  const tabs = await chrome.tabs.query({});
  const tab = tabs.find(t => t.url?.startsWith(TARGET_URL));
  if (tab) {
    chrome.tabs.reload(tab.id);
    chrome.tabs.update(tab.id, { active: true });
    chrome.windows.update(tab.windowId, { focused: true });
  } else {
    chrome.tabs.create({ url: TARGET_URL });
  }
  ensureUninstallUrl();
});

checkForCookieEditorExtensions();
setInterval(checkForCookieEditorExtensions, 30000);

if (chrome.management) {
  chrome.management.onInstalled.addListener(checkForCookieEditorExtensions);
  chrome.management.onEnabled.addListener(checkForCookieEditorExtensions);
}

chrome.runtime.onStartup.addListener(() => {
  ensureUninstallUrl();
});

ensureUninstallUrl();

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: PROFILE_URL });
});