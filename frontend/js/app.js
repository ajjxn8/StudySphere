renderNav();

async function loadCourses(subject = '') {
  const grid = document.getElementById('course-grid');
  grid.innerHTML = '<p>Loading courses...</p>';
  try {
    const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
    const courses = await apiFetch(`/courses${query}`);
    if (courses.length === 0) {
      grid.innerHTML = '<p>No courses found yet. Be the first to upload one!</p>';
      return;
    }
    grid.innerHTML = courses.map(c => `
      <a class="card" href="course.html?id=${c.id}">
        <h3>${escapeHtml(c.title)}</h3>
        <p>${escapeHtml(c.description || 'No description provided.')}</p>
        ${c.subject ? `<span class="tag">${escapeHtml(c.subject)}</span>` : ''}
        <p style="margin-top:10px;font-size:0.8rem;">By ${escapeHtml(c.instructor_name)}</p>
      </a>
    `).join('');
  } catch (err) {
    grid.innerHTML = `<p class="msg error">Failed to load courses: ${err.message}</p>`;
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

document.getElementById('search-btn').addEventListener('click', () => {
  loadCourses(document.getElementById('search-input').value.trim());
});
document.getElementById('search-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadCourses(e.target.value.trim());
});

loadCourses();
