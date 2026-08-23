renderNav();

const user = getUser();
if (!user || user.role !== 'instructor') {
  alert('You must be logged in as an instructor to access this page.');
  window.location.href = 'login.html';
}

const courseForm = document.getElementById('course-form');
const courseMsg = document.getElementById('course-msg');
const videoForm = document.getElementById('video-form');
const videoMsg = document.getElementById('video-msg');
const courseSelect = document.getElementById('video-course');
const myCoursesList = document.getElementById('my-courses-list');
const myVideosList = document.getElementById('my-videos-list');
const cancelCourseEditBtn = document.getElementById('cancel-course-edit');
const cancelVideoEditBtn = document.getElementById('cancel-video-edit');

let editingCourseId = null;
let editingVideoId = null;

function resetCourseForm() {
  editingCourseId = null;
  courseForm.reset();
  document.getElementById('course-submit-btn').textContent = 'Create Course';
  cancelCourseEditBtn.style.display = 'none';
}

function resetVideoForm() {
  editingVideoId = null;
  videoForm.reset();
  document.getElementById('video-submit-btn').textContent = 'Upload to S3';
  cancelVideoEditBtn.style.display = 'none';
}

function renderCourseList(courses) {
  if (!courses.length) {
    myCoursesList.innerHTML = '<p class="msg">No courses yet. Create your first course above.</p>';
    return;
  }

  myCoursesList.innerHTML = courses.map(course => `
    <div class="manage-item">
      <h4>${course.title}</h4>
      <p>${course.subject || 'General'} • ${course.description || 'No description provided.'}</p>
      <div class="manage-actions">
        <button type="button" class="small-btn" data-edit-course="${course.id}">Edit</button>
        <button type="button" class="danger-btn" data-delete-course="${course.id}">Delete</button>
      </div>
    </div>
  `).join('');

  myCoursesList.querySelectorAll('[data-edit-course]').forEach(btn => {
    btn.addEventListener('click', () => {
      const course = courses.find(c => String(c.id) === btn.dataset.editCourse);
      if (!course) return;
      editingCourseId = course.id;
      document.getElementById('course-title').value = course.title;
      document.getElementById('course-subject').value = course.subject || '';
      document.getElementById('course-description').value = course.description || '';
      document.getElementById('course-submit-btn').textContent = 'Save Course';
      cancelCourseEditBtn.style.display = 'inline-block';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  myCoursesList.querySelectorAll('[data-delete-course]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this course and all its videos?')) return;
      try {
        await apiFetch(`/courses/${btn.dataset.deleteCourse}`, { method: 'DELETE' });
        courseMsg.textContent = 'Course deleted.';
        courseMsg.className = 'msg success';
        await loadInstructorCourses();
      } catch (err) {
        courseMsg.textContent = err.message;
        courseMsg.className = 'msg error';
      }
    });
  });
}

function renderVideoList(videos) {
  if (!videos.length) {
    myVideosList.innerHTML = '<p class="msg">No videos uploaded yet.</p>';
    return;
  }

  myVideosList.innerHTML = videos.map(video => `
    <div class="manage-item">
      <h4>${video.title}</h4>
      <p>${video.course_title || 'Course'} • ${video.description || 'No description.'}</p>
      <div class="manage-actions">
        <button type="button" class="small-btn" data-edit-video="${video.id}">Edit</button>
        <button type="button" class="danger-btn" data-delete-video="${video.id}">Delete</button>
      </div>
    </div>
  `).join('');

  myVideosList.querySelectorAll('[data-edit-video]').forEach(btn => {
    btn.addEventListener('click', () => {
      const video = videos.find(v => String(v.id) === btn.dataset.editVideo);
      if (!video) return;
      editingVideoId = video.id;
      document.getElementById('video-title').value = video.title;
      document.getElementById('video-description').value = video.description || '';
      document.getElementById('video-submit-btn').textContent = 'Save Video';
      cancelVideoEditBtn.style.display = 'inline-block';
      const courseOption = courseSelect.querySelector(`option[value="${video.course_id}"]`);
      if (courseOption) courseSelect.value = String(video.course_id);
      window.scrollTo({ top: 300, behavior: 'smooth' });
    });
  });

  myVideosList.querySelectorAll('[data-delete-video]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this video?')) return;
      try {
        await apiFetch(`/videos/${btn.dataset.deleteVideo}`, { method: 'DELETE' });
        videoMsg.textContent = 'Video deleted.';
        videoMsg.className = 'msg success';
        await loadInstructorCourses();
      } catch (err) {
        videoMsg.textContent = err.message;
        videoMsg.className = 'msg error';
      }
    });
  });
}

async function loadInstructorCourses() {
  try {
    const courses = await apiFetch('/courses');
    const mine = courses.filter(c => c.instructor_name === user.name);
    courseSelect.innerHTML = mine.map(c => `<option value="${c.id}">${c.title}</option>`).join('')
      || '<option value="">Create a course first</option>';
    renderCourseList(mine);
    if (!mine.length) {
      myVideosList.innerHTML = '<p class="msg">Create a course before uploading a video.</p>';
      return;
    }
    const uploads = await apiFetch('/videos/my-uploads');
    renderVideoList(uploads);
  } catch (err) {
    courseSelect.innerHTML = '<option value="">Failed to load courses</option>';
    myCoursesList.innerHTML = '<p class="msg error">Failed to load courses.</p>';
    myVideosList.innerHTML = '<p class="msg error">Failed to load uploads.</p>';
  }
}

cancelCourseEditBtn.addEventListener('click', resetCourseForm);
cancelVideoEditBtn.addEventListener('click', resetVideoForm);

loadInstructorCourses();

courseForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    title: document.getElementById('course-title').value.trim(),
    subject: document.getElementById('course-subject').value.trim(),
    description: document.getElementById('course-description').value.trim()
  };

  try {
    if (editingCourseId) {
      await apiFetch(`/courses/${editingCourseId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      courseMsg.textContent = 'Course updated!';
    } else {
      await apiFetch('/courses', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      courseMsg.textContent = 'Course created!';
    }
    courseMsg.className = 'msg success';
    resetCourseForm();
    await loadInstructorCourses();
  } catch (err) {
    courseMsg.textContent = err.message;
    courseMsg.className = 'msg error';
  }
});

videoForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const courseId = courseSelect.value;
  if (!courseId) {
    videoMsg.textContent = 'Select or create a course first.';
    videoMsg.className = 'msg error';
    return;
  }

  if (editingVideoId) {
    try {
      await apiFetch(`/videos/${editingVideoId}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: document.getElementById('video-title').value.trim(),
          description: document.getElementById('video-description').value.trim()
        })
      });
      videoMsg.textContent = 'Video updated successfully!';
      videoMsg.className = 'msg success';
      resetVideoForm();
      await loadInstructorCourses();
    } catch (err) {
      videoMsg.textContent = err.message;
      videoMsg.className = 'msg error';
    }
    return;
  }

  const formData = new FormData();
  formData.append('course_id', courseId);
  formData.append('title', document.getElementById('video-title').value.trim());
  formData.append('description', document.getElementById('video-description').value.trim());
  formData.append('video', document.getElementById('video-file').files[0]);
  const thumb = document.getElementById('thumb-file').files[0];
  if (thumb) formData.append('thumbnail', thumb);

  videoMsg.textContent = 'Uploading to S3... this may take a moment.';
  videoMsg.className = 'msg';

  try {
    await apiFetch('/videos/upload', { method: 'POST', body: formData });
    videoMsg.textContent = 'Video uploaded successfully!';
    videoMsg.className = 'msg success';
    videoForm.reset();
    await loadInstructorCourses();
  } catch (err) {
    videoMsg.textContent = err.message;
    videoMsg.className = 'msg error';
  }
});
