document.addEventListener('DOMContentLoaded', () => {
  // Initialize navigation
  renderNav();

  // 1. Theme Selection Setup
  const themeCards = document.querySelectorAll('.theme-card');
  const activeTheme = localStorage.getItem('studysphere_theme') || 'dark';

  themeCards.forEach(card => {
    const themeName = card.getAttribute('data-theme');
    if (themeName === activeTheme) {
      card.classList.add('active');
    }

    card.addEventListener('click', () => {
      themeCards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      const chosenTheme = card.getAttribute('data-theme');
      
      localStorage.setItem('studysphere_theme', chosenTheme);
      document.documentElement.setAttribute('data-theme', chosenTheme);
      document.body.setAttribute('data-theme', chosenTheme);
    });
  });

  // 2. Playback Preferences Settings
  const autoplayCheckbox = document.getElementById('setting-autoplay');
  const speedDropdown = document.getElementById('setting-speed');
  const narrationCheckbox = document.getElementById('setting-narration');

  // Load saved values or set defaults
  autoplayCheckbox.checked = localStorage.getItem('studysphere_setting_autoplay') !== 'false';
  speedDropdown.value = localStorage.getItem('studysphere_setting_speed') || '1.0';
  narrationCheckbox.checked = localStorage.getItem('studysphere_setting_narration') !== 'false';

  // Add event listeners
  autoplayCheckbox.addEventListener('change', (e) => {
    localStorage.setItem('studysphere_setting_autoplay', e.target.checked ? 'true' : 'false');
  });

  speedDropdown.addEventListener('change', (e) => {
    localStorage.setItem('studysphere_setting_speed', e.target.value);
  });

  narrationCheckbox.addEventListener('change', (e) => {
    localStorage.setItem('studysphere_setting_narration', e.target.checked ? 'true' : 'false');
  });

  // 3. Notification Settings
  const bellCheckbox = document.getElementById('setting-bell');
  const bannerCheckbox = document.getElementById('setting-banner');

  // Load saved values or set defaults
  bellCheckbox.checked = localStorage.getItem('studysphere_setting_bell') !== 'false';
  bannerCheckbox.checked = localStorage.getItem('studysphere_setting_banner') !== 'false';

  // Add event listeners
  bellCheckbox.addEventListener('change', (e) => {
    localStorage.setItem('studysphere_setting_bell', e.target.checked ? 'true' : 'false');
    renderNav(); // Re-render navbar to show/hide notifications bell
  });

  bannerCheckbox.addEventListener('change', (e) => {
    localStorage.setItem('studysphere_setting_banner', e.target.checked ? 'true' : 'false');
    const existingBanner = document.getElementById('announcement-banner');
    
    if (e.target.checked) {
      if (!existingBanner) {
        initNotifications(); // Re-initialize the top banner if enabled
      }
    } else {
      if (existingBanner) {
        existingBanner.remove(); // Remove banner if disabled
      }
    }
  });

  // 4. User Profile Settings Panel
  renderUserProfile();
});

// Render user profile panel dynamically based on auth state
function renderUserProfile() {
  const user = getUser();
  const accountSection = document.getElementById('account-section');
  if (!accountSection) return;

  if (!user) {
    accountSection.innerHTML = `
      <div style="text-align: center; padding: 24px 0;">
        <p style="color: var(--muted); font-size: 0.95rem; margin-bottom: 20px; line-height: 1.5;">
          You are currently browsing anonymous settings. Log in to edit your profile name and synchronize details.
        </p>
        <a href="login.html" class="btn" style="padding: 10px 24px; border-radius: 20px; text-decoration: none; color: #fff; background: var(--primary); font-weight: 700; display: inline-block;">Log In</a>
      </div>
    `;
    return;
  }

  accountSection.innerHTML = `
    <form id="profile-form" style="margin: 0; padding: 0; background: none; border: none; box-shadow: none;">
      <div style="margin-bottom: 16px;">
        <label style="margin-top: 0; display: block; font-weight: 700; font-size: 0.75rem; color: var(--muted); text-transform: uppercase;">Email Address</label>
        <div style="font-size: 0.95rem; color: var(--text); padding-top: 6px;">${escapeHtml(user.email)}</div>
      </div>
      <div style="margin-bottom: 16px;">
        <label style="margin-top: 0; display: block; font-weight: 700; font-size: 0.75rem; color: var(--muted); text-transform: uppercase;">Account Role</label>
        <div style="font-size: 0.95rem; color: var(--text); padding-top: 6px; text-transform: capitalize;">${escapeHtml(user.role)}</div>
      </div>
      <div>
        <label for="profile-name" style="margin-top: 0; display: block; font-weight: 700; font-size: 0.75rem; color: var(--muted); text-transform: uppercase;">Display Name</label>
        <input type="text" id="profile-name" value="${escapeHtml(user.name)}" required style="margin-top: 6px; width: 100%; padding: 10px;">
      </div>
      <button type="submit" style="width: 100%; margin-top: 24px; padding: 12px;">Save Profile Name</button>
      <div id="profile-msg" class="msg" style="display: none; margin-top: 14px;"></div>
    </form>
  `;

  const profileForm = document.getElementById('profile-form');
  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newName = document.getElementById('profile-name').value.trim();
    const msgEl = document.getElementById('profile-msg');
    
    msgEl.style.display = 'none';
    msgEl.className = 'msg';
    
    if (!newName) {
      msgEl.textContent = 'Name cannot be empty';
      msgEl.classList.add('error');
      msgEl.style.display = 'block';
      return;
    }

    try {
      const data = await apiFetch('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ name: newName })
      });
      
      // Update session local storage variables
      saveSession(data.user, getToken());
      
      // Re-render layout elements to propagate changes immediately
      renderNav();
      renderUserProfile();
      
      const successMsgEl = document.getElementById('profile-msg');
      successMsgEl.textContent = 'Profile display name updated successfully!';
      successMsgEl.classList.add('success');
      successMsgEl.style.display = 'block';
    } catch (err) {
      msgEl.textContent = `Update failed: ${err.message}`;
      msgEl.classList.add('error');
      msgEl.style.display = 'block';
    }
  });
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
