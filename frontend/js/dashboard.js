// Ensure nav is rendered
renderNav();

// Auth check
const user = getUser();
if (!user || user.role !== 'instructor') {
  alert('Access denied. You must be logged in as an instructor to access the dashboard.');
  window.location.href = 'index.html';
}

// State variables
let allVideos = [];
let editingVideoId = null;

// DOM Elements
const videosTableBody = document.getElementById('videos-table-body');
const searchInput = document.getElementById('dashboard-search-input');
const statTotalVideos = document.getElementById('stat-total-videos');
const statTotalViews = document.getElementById('stat-total-views');
const statTotalDownloads = document.getElementById('stat-total-downloads');

// Modal Elements
const editModal = document.getElementById('edit-modal');
const editForm = document.getElementById('edit-video-form');
const editTitleInput = document.getElementById('edit-title');
const editDescInput = document.getElementById('edit-description');
const modalCloseBtn = document.getElementById('modal-close-btn');
const btnCancelEdit = document.getElementById('btn-cancel-edit');

/**
 * Fetch and load the dashboard data
 */
async function loadDashboard() {
  try {
    const data = await apiFetch('/videos/my-uploads');
    allVideos = data || [];
    
    updateStats(allVideos);
    renderVideosTable(allVideos);
  } catch (err) {
    console.error('Failed to load dashboard data:', err);
    videosTableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; color: var(--primary); padding: 40px;">
          Failed to load uploads: ${err.message}
        </td>
      </tr>
    `;
  }
}

/**
 * Calculate and render quick stats widgets
 */
function updateStats(videos) {
  const totalVideos = videos.length;
  const totalViews = videos.reduce((sum, v) => sum + (v.view_count || 0), 0);
  const totalDownloads = videos.reduce((sum, v) => sum + (v.download_count || 0), 0);

  statTotalVideos.textContent = totalVideos;
  statTotalViews.textContent = totalViews;
  statTotalDownloads.textContent = totalDownloads;
}

/**
 * Render the table rows for videos
 */
function renderVideosTable(videos) {
  if (videos.length === 0) {
    videosTableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; color: var(--muted); padding: 40px;">
          No videos found. Upload a video to get started.
        </td>
      </tr>
    `;
    return;
  }

  videosTableBody.innerHTML = videos.map(video => {
    const thumb = video.thumbnail_url || 'uploads/cloud_thumb.png';
    const uploadDate = new Date(video.created_at).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });

    return `
      <tr>
        <td>
          <div class="video-td">
            <img src="${escapeHtml(thumb)}" alt="Thumbnail">
            <div class="video-title-info">
              <span class="title">${escapeHtml(video.title)}</span>
              <span class="course">${escapeHtml(video.course_title || 'Course')}</span>
            </div>
          </div>
        </td>
        <td>
          <span style="font-size: 0.9rem; color: var(--muted);">${uploadDate}</span>
        </td>
        <td>
          <span style="font-weight: 700;">${video.view_count || 0}</span>
        </td>
        <td>
          <span style="font-weight: 700;">${video.download_count || 0}</span>
        </td>
        <td>
          <div class="actions-td">
            <button class="btn-icon btn-edit" data-id="${video.id}">✏️ Edit</button>
            <button class="btn-icon btn-delete" data-id="${video.id}">🗑️ Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Wire up event listeners
  videosTableBody.querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });

  videosTableBody.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteVideo(btn.dataset.id));
  });
}

/**
 * Filter the video list based on search query
 */
function handleSearch() {
  const query = searchInput.value.toLowerCase().trim();
  const filtered = allVideos.filter(video => {
    const titleMatch = video.title.toLowerCase().includes(query);
    const courseMatch = (video.course_title || '').toLowerCase().includes(query);
    return titleMatch || courseMatch;
  });
  renderVideosTable(filtered);
}

/**
 * Open the edit details modal and prefill data
 */
function openEditModal(videoId) {
  const video = allVideos.find(v => String(v.id) === String(videoId));
  if (!video) return;

  editingVideoId = videoId;
  editTitleInput.value = video.title;
  editDescInput.value = video.description || '';
  
  editModal.classList.add('active');
}

/**
 * Close the details modal and reset state
 */
function closeEditModal() {
  editModal.classList.remove('active');
  editingVideoId = null;
  editForm.reset();
}

/**
 * Submit edit details changes to server
 */
editForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!editingVideoId) return;

  const title = editTitleInput.value.trim();
  const description = editDescInput.value.trim();

  try {
    await apiFetch(`/videos/${editingVideoId}`, {
      method: 'PUT',
      body: JSON.stringify({ title, description })
    });
    
    closeEditModal();
    await loadDashboard(); // refresh
  } catch (err) {
    alert(`Failed to update video details: ${err.message}`);
  }
});

/**
 * Delete a video from server
 */
async function deleteVideo(videoId) {
  const video = allVideos.find(v => String(v.id) === String(videoId));
  if (!video) return;

  const confirmDelete = confirm(`Are you sure you want to delete "${video.title}"? This action cannot be undone.`);
  if (!confirmDelete) return;

  try {
    await apiFetch(`/videos/${videoId}`, {
      method: 'DELETE'
    });
    await loadDashboard();
  } catch (err) {
    alert(`Failed to delete video: ${err.message}`);
  }
}

// Event Listeners for Search and Modal close
searchInput.addEventListener('input', handleSearch);
modalCloseBtn.addEventListener('click', closeEditModal);
btnCancelEdit.addEventListener('click', closeEditModal);

// Close modal when clicking outside content area
editModal.addEventListener('click', (e) => {
  if (e.target === editModal) {
    closeEditModal();
  }
});

// Initial dashboard load
loadDashboard();
