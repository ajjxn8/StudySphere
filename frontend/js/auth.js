renderNav();

const loginForm = document.getElementById('login-form');
const signupForm = document.getElementById('signup-form');
const msgEl = document.getElementById('msg');

function showMsg(text, type) {
  msgEl.textContent = text;
  msgEl.className = `msg ${type}`;
}

if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      saveSession(data.user, data.token);
      showMsg('Logged in! Redirecting...', 'success');
      setTimeout(() => (window.location.href = 'index.html'), 500);
    } catch (err) {
      showMsg(err.message, 'error');
    }
  });
}

if (signupForm) {
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const role = document.getElementById('role').value;
    try {
      const data = await apiFetch('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, role })
      });
      saveSession(data.user, data.token);
      showMsg('Account created! Redirecting...', 'success');
      setTimeout(() => (window.location.href = 'index.html'), 500);
    } catch (err) {
      showMsg(err.message, 'error');
    }
  });
}
