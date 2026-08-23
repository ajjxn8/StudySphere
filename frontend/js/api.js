// Apply theme immediately on load to prevent flash of wrong style
const currentTheme = localStorage.getItem('studysphere_theme') || 'dark';
document.documentElement.setAttribute('data-theme', currentTheme);

document.addEventListener('DOMContentLoaded', () => {
  document.body.setAttribute('data-theme', currentTheme);
  initNotifications();
});

// Shared helpers for talking to the StudySphere API and managing the JWT session.
// Same-origin deployment: backend serves this frontend, so API_BASE is relative.
const API_BASE = '/api';

function getToken() {
  return localStorage.getItem('studysphere_token');
}

function getUser() {
  const raw = localStorage.getItem('studysphere_user');
  return raw ? JSON.parse(raw) : null;
}

function saveSession(user, token) {
  localStorage.setItem('studysphere_user', JSON.stringify(user));
  localStorage.setItem('studysphere_token', token);
}

function clearSession() {
  localStorage.removeItem('studysphere_user');
  localStorage.removeItem('studysphere_token');
}

async function apiFetch(path, options = {}) {
  const headers = options.headers || {};
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

// Renders the nav bar based on login state. Call on every page.
function renderNav() {
  const user = getUser();
  const linksEl = document.getElementById('nav-links');
  if (!linksEl) return;

  // Mobile responsive nav toggle
  let toggleBtn = document.getElementById('nav-toggle-btn');
  if (!toggleBtn) {
    toggleBtn = document.createElement('button');
    toggleBtn.id = 'nav-toggle-btn';
    toggleBtn.className = 'nav-toggle-btn';
    toggleBtn.innerHTML = '☰';
    toggleBtn.setAttribute('aria-label', 'Toggle Navigation');
    
    // Insert toggle button right before linksEl
    linksEl.parentNode.insertBefore(toggleBtn, linksEl);
    
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      linksEl.classList.toggle('active');
      toggleBtn.innerHTML = linksEl.classList.contains('active') ? '✕' : '☰';
    });

    // Close menu when clicking outside
    document.addEventListener('click', (e) => {
      if (linksEl.classList.contains('active') && !linksEl.contains(e.target) && e.target !== toggleBtn) {
        linksEl.classList.remove('active');
        toggleBtn.innerHTML = '☰';
      }
    });
  } else {
    // Reset toggle and links state when re-rendering nav
    linksEl.classList.remove('active');
    toggleBtn.innerHTML = '☰';
  }

  const currentPath = window.location.pathname;
  const isAboutActive = currentPath.includes('about.html') ? 'style="color: var(--primary);"' : '';
  const isSettingsActive = currentPath.includes('settings.html') ? 'style="color: var(--primary);"' : '';
  const isDashboardActive = currentPath.includes('dashboard.html') ? 'style="color: var(--primary);"' : '';
  const isBrowseActive = currentPath.includes('index.html') || currentPath === '/' || currentPath.endsWith('/') ? 'style="color: var(--primary);"' : '';

  if (user) {
    linksEl.innerHTML = `
      <a href="index.html" ${isBrowseActive}>Browse</a>
      ${user.role === 'instructor' ? `
        <a href="dashboard.html" ${isDashboardActive}>Dashboard</a>
        <a href="upload.html" ${currentPath.includes('upload.html') ? 'style="color: var(--primary);"' : ''}>Upload</a>
      ` : ''}
      <a href="settings.html" ${isSettingsActive}>Settings</a>
      <a href="about.html" ${isAboutActive}>About</a>
      
      <!-- Notification Dropdown -->
      <div class="notification-bell-container" id="nav-notif-container">
        <button class="notification-bell-btn" id="notif-bell-btn" aria-label="Notifications">
          🔔<span class="notification-badge" id="notif-badge" style="display:none;">0</span>
        </button>
        <div class="notification-dropdown" id="notif-dropdown">
          <div class="notification-header">
            <span>Notifications</span>
            <button class="clear-btn" id="notif-clear-btn">Clear All</button>
          </div>
          <div class="notification-list" id="notif-list">
            <!-- Dynamic Items -->
          </div>
        </div>
      </div>

      <span style="margin-left:14px;color:#6b7280;">${escapeHtml(user.name)} (${user.role})</span>
      <a href="#" id="logout-link">Logout</a>
    `;
    document.getElementById('logout-link').addEventListener('click', (e) => {
      e.preventDefault();
      clearSession();
      window.location.href = 'index.html';
    });

    // Wire up notification elements if enabled
    const showBell = localStorage.getItem('studysphere_setting_bell') !== 'false';
    const notifContainer = document.getElementById('nav-notif-container');
    if (!showBell && notifContainer) {
      notifContainer.style.display = 'none';
    } else {
      const bellBtn = document.getElementById('notif-bell-btn');
      const dropdown = document.getElementById('notif-dropdown');
      if (bellBtn && dropdown) {
        bellBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          dropdown.classList.toggle('active');
          if (dropdown.classList.contains('active')) {
            markAllNotificationsRead();
          }
        });
        document.addEventListener('click', () => {
          dropdown.classList.remove('active');
        });
        dropdown.addEventListener('click', (e) => {
          e.stopPropagation();
        });

        document.getElementById('notif-clear-btn').addEventListener('click', () => {
          clearAllNotifications();
        });

        renderNotifications();
      }
    }
  } else {
    linksEl.innerHTML = `
      <a href="index.html" ${isBrowseActive}>Browse</a>
      <a href="about.html" ${isAboutActive}>About</a>
      <a href="login.html">Login</a>
      <a href="signup.html" class="btn">Sign Up</a>
    `;
  }
}

// Notification System Functions
function getNotifications() {
  const stored = localStorage.getItem('studysphere_notifications');
  if (stored) return JSON.parse(stored);

  const defaults = [
    { id: 1, title: 'Welcome to StudySphere! 🎓', message: 'Explore our micro-learning modules and start learning today.', time: 'Just now', read: false },
    { id: 2, title: 'Visual Themes Enabled 🎨', message: 'Pause any course lecture to interact with drawings, or head to Settings to choose Cyberpunk, Emerald, Slate or Oceanic themes!', time: '1 hour ago', read: false },
    { id: 3, title: 'Autoplay Added ⚡', message: 'You can now toggle auto-play in settings to play playlist videos sequentially.', time: '5 hours ago', read: false }
  ];
  localStorage.setItem('studysphere_notifications', JSON.stringify(defaults));
  return defaults;
}

function saveNotifications(notifs) {
  localStorage.setItem('studysphere_notifications', JSON.stringify(notifs));
}

function renderNotifications() {
  const notifs = getNotifications();
  const listEl = document.getElementById('notif-list');
  const badgeEl = document.getElementById('notif-badge');
  if (!listEl) return;

  const unreadCount = notifs.filter(n => !n.read).length;
  if (badgeEl) {
    if (unreadCount > 0) {
      badgeEl.textContent = unreadCount;
      badgeEl.style.display = 'flex';
    } else {
      badgeEl.style.display = 'none';
    }
  }

  if (notifs.length === 0) {
    listEl.innerHTML = '<div class="notification-empty">No notifications yet.</div>';
    return;
  }

  listEl.innerHTML = notifs.map(n => `
    <div class="notification-item ${n.read ? '' : 'unread'}" onclick="markNotificationRead(${n.id})">
      <h5>${escapeHtml(n.title)}</h5>
      <p>${escapeHtml(n.message)}</p>
      <span class="time-ago">${n.time}</span>
    </div>
  `).join('');
}

window.markNotificationRead = function(id) {
  const notifs = getNotifications();
  const notif = notifs.find(n => n.id === id);
  if (notif) {
    notif.read = true;
    saveNotifications(notifs);
    renderNotifications();
  }
};

function markAllNotificationsRead() {
  const notifs = getNotifications();
  notifs.forEach(n => n.read = true);
  saveNotifications(notifs);
  renderNotifications();
}

function clearAllNotifications() {
  saveNotifications([]);
  renderNotifications();
}

function initNotifications() {
  const bannerEnabled = localStorage.getItem('studysphere_setting_banner') !== 'false';
  const bannerDismissed = localStorage.getItem('studysphere_banner_dismissed') === 'true';

  if (bannerEnabled && !bannerDismissed) {
    const banner = document.createElement('div');
    banner.className = 'announcement-bar';
    banner.id = 'announcement-banner';
    banner.innerHTML = `
      <span>🚀 <strong>New Update:</strong> Change system themes and adjust playback speeds in the new Settings page!</span>
      <button class="close-btn" id="dismiss-banner-btn">&times;</button>
    `;
    document.body.prepend(banner);

    document.getElementById('dismiss-banner-btn').addEventListener('click', () => {
      banner.remove();
      localStorage.setItem('studysphere_banner_dismissed', 'true');
    });
  }
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
