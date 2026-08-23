renderNav();

const params = new URLSearchParams(window.location.search);
const courseId = params.get('id');
let currentVideoId = null;
let currentInstructor = null;
let currentSubject = null;
let allVideos = [];

// Canvas animation states
const canvas = document.getElementById('edu-canvas');
const ctx = canvas.getContext('2d');
let animFrameId = null;
let animTime = 0; // playback position in seconds
let animDuration = 600; // defaults to 10 minutes (600s)
let isAnimPaused = false;
let lastTickTime = null;

canvas.width = 1280;
canvas.height = 720;

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatTime(s) {
  const min = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

// Helper to get local states
function getLikesState() {
  const data = localStorage.getItem('studysphere_likes');
  return data ? JSON.parse(data) : {};
}

function saveLikesState(state) {
  localStorage.setItem('studysphere_likes', JSON.stringify(state));
}

function getSubscribersState() {
  const data = localStorage.getItem('studysphere_subscriptions');
  return data ? JSON.parse(data) : {};
}

function saveSubscribersState(state) {
  localStorage.setItem('studysphere_subscriptions', JSON.stringify(state));
}

function getProgressState() {
  const data = localStorage.getItem('studysphere_progress');
  return data ? JSON.parse(data) : {};
}

function saveProgressState(state) {
  localStorage.setItem('studysphere_progress', JSON.stringify(state));
}

async function loadCourse() {
  try {
    const course = await apiFetch(`/courses/${courseId}`);
    document.getElementById('course-title').textContent = course.title;
    document.getElementById('course-description').textContent = course.description || '';

    currentInstructor = course.instructor_name || 'Instructor';
    currentSubject = course.subject || 'Education';
    allVideos = course.videos || [];

    const playlist = document.getElementById('sidebar-video-list');
    if (allVideos.length === 0) {
      playlist.innerHTML = '<p style="color: var(--muted); font-size: 0.9rem;">No videos in this course yet.</p>';
      return;
    }

    // Build sidebar playlist
    const progressState = getProgressState();
    playlist.innerHTML = allVideos.map(v => {
      const thumb = v.thumbnail_url || '/uploads/cloud_thumb.png'; // default fallback
      const duration = v.duration_sec ? formatTime(v.duration_sec) : '10:00';
      const watched = !!progressState[String(v.id)];
      return `
        <div class="sidebar-card ${watched ? 'watched' : ''}" id="sidebar-card-${v.id}" data-id="${v.id}">
          <div class="thumb-wrap">
            <img src="${escapeHtml(thumb)}" alt="${escapeHtml(v.title)}">
          </div>
          <div class="video-info">
            <h4>${escapeHtml(v.title)}</h4>
            <p>${v.view_count || 0} views • ${duration}</p>
            <span class="watch-status ${watched ? 'watched-pill' : 'unwatched-pill'}">${watched ? 'Watched' : 'New'}</span>
          </div>
        </div>
      `;
    }).join('');

    // Attach click events to playlist items
    allVideos.forEach(v => {
      const card = document.getElementById(`sidebar-card-${v.id}`);
      card.addEventListener('click', (e) => {
        e.preventDefault();
        selectVideo(v.id);
      });
    });

    // Autoplay the first video in the course on load
    if (allVideos.length > 0) {
      selectVideo(allVideos[0].id);
    }
  } catch (err) {
    document.getElementById('course-title').textContent = 'Failed to load course';
    console.error(err);
  }
}

async function selectVideo(videoId) {
  const v = allVideos.find(video => video.id == videoId);
  if (!v) return;

  currentVideoId = videoId;

  // Show player, hide welcome
  document.getElementById('welcome-area').style.display = 'none';
  document.getElementById('player-area').style.display = 'block';

  // Highlight active card in playlist
  allVideos.forEach(video => {
    const card = document.getElementById(`sidebar-card-${video.id}`);
    if (card) {
      if (video.id == videoId) {
        card.classList.add('active');
      } else {
        card.classList.remove('active');
      }
    }
  });

  // Decide: Are we playing a local placeholder that should show our beautiful Canvas Animation?
  const player = document.getElementById('player');
  const canvasEl = document.getElementById('edu-canvas');
  const controlsEl = document.getElementById('canvas-controls');

  // Check if it's one of the seeded videos (using generic placeholder names)
  const isPlaceholderVideo = v.video_url.includes('video_bbb.mp4') || v.video_url.includes('video_movie.mp4');

  if (isPlaceholderVideo) {
    // Show standard video tag but visually hidden via hidden-player class to allow background audio
    player.style.display = 'block';
    player.className = 'hidden-player';
    canvasEl.style.display = 'block';
    controlsEl.style.display = 'flex';
    player.src = v.video_url;
    player.load();

    startCanvasPlayer(v.duration_sec || 600, currentSubject, v.title);
  } else {
    // Playing custom uploaded user video: Show standard video tag, hide canvas
    stopCanvasPlayer();
    canvasEl.style.display = 'none';
    controlsEl.style.display = 'none';
    player.style.display = 'block';
    player.className = '';
    player.src = v.video_url;
    player.load();
  }
  
  // Set text contents
  document.getElementById('video-title').textContent = v.title;
  document.getElementById('video-description').textContent = v.description || 'No description provided.';
  document.getElementById('video-views').textContent = `${v.view_count || 0} views`;
  
  // Set instructor info
  document.getElementById('instructor-name').textContent = currentInstructor;
  document.getElementById('instructor-avatar').textContent = currentInstructor.charAt(0).toUpperCase();

  // Increment view count via backend
  try {
    const updated = await apiFetch(`/videos/${v.id}`);
    document.getElementById('video-views').textContent = `${updated.view_count || v.view_count || 0} views`;
    if (getUser()) {
      await apiFetch(`/videos/${v.id}/watched`, { method: 'POST' });
      const progressState = getProgressState();
      progressState[String(v.id)] = true;
      saveProgressState(progressState);
      const card = document.getElementById(`sidebar-card-${v.id}`);
      if (card) {
        card.classList.add('watched');
        const status = card.querySelector('.watch-status');
        if (status) {
          status.textContent = 'Watched';
          status.className = 'watch-status watched-pill';
        }
      }
    }
  } catch (_) { /* non-critical endpoint fail */ }

  // Load interactive features
  setupLikesActions(videoId);
  setupSubscriptionAction();
  loadComments(videoId);
}

/* ==========================================================================
   Canvas Interactive Whiteboard Lecture Engines
   ========================================================================== */

// AI Audio Narration State & Helpers
const spokenCues = new Set();

function checkAudioCues(time, subject, title) {
  const sub = subject.toLowerCase();
  let cues = [];
  
  if (sub.includes('cloud')) {
    cues = [
      { time: 2, text: "Welcome to this Cloud Computing lecture. Today we are looking at Core Services and Serverless architecture." },
      { time: 10, text: "Observe the flow from EC2 compute, to S3 object storage, and RDS database." },
      { time: 25, text: "AWS Lambda allows you to run code without provisioning servers, charging only for compute time used." }
    ];
  } else if (sub.includes('biology')) {
    cues = [
      { time: 2, text: "Welcome to this Biology lecture. Let's explore the DNA double helix and cell structures." },
      { time: 12, text: "Observe how base pairs connect to form the genetic blueprint of living organisms." }
    ];
  } else if (sub.includes('physics') || sub.includes('astronomy')) {
    cues = [
      { time: 2, text: "Welcome to this Physics lecture. We are looking at orbital mechanics and gravitational attraction." },
      { time: 12, text: "Note the elliptical path of the satellite as it orbits the central planetary mass." }
    ];
  } else if (sub.includes('computer') || sub.includes('science')) {
    cues = [
      { time: 2, text: "Welcome to this Computer Science lecture. Today we are visualizing binary search trees and recursion." },
      { time: 12, text: "In a binary search tree, the left subtree contains values less than the parent node, and the right subtree contains values greater." }
    ];
  } else if (sub.includes('math')) {
    cues = [
      { time: 2, text: "Welcome to this Mathematics lecture. Let's study the sine and cosine trigonometric functions." },
      { time: 10, text: "The sine wave oscillates continuously, representing periodic motion and wave physics." }
    ];
  } else if (sub.includes('finance') || sub.includes('econ')) {
    cues = [
      { time: 2, text: "Welcome to this Finance lecture. Today we are examining balance sheets, assets, liabilities and equity." },
      { time: 10, text: "The fundamental accounting equation states that Assets must equal Liabilities plus Owner's Equity." }
    ];
  } else if (sub.includes('chemistry')) {
    cues = [
      { time: 2, text: "Welcome to this Chemistry lecture. We will study carbon hybridization and nucleophilic substitution reactions." },
      { time: 10, text: "Carbon atoms form sp3, sp2, or sp orbital hybridizations depending on single, double, or triple bonding." }
    ];
  } else if (sub.includes('art') || sub.includes('design')) {
    cues = [
      { time: 2, text: "Welcome to this Art and Design module. Let's explore the color wheel and color theory principles." },
      { time: 10, text: "Primary colors like Red, Blue, and Yellow mix to form secondary and complementary colors." }
    ];
  } else if (sub.includes('music')) {
    cues = [
      { time: 2, text: "Welcome to this Music theory lecture. Today we analyze sound frequencies, wave forms, and piano key layouts." },
      { time: 10, text: "Each octave on a keyboard consists of twelve half steps, arranged in white keys and black keys." }
    ];
  } else {
    cues = [
      { time: 2, text: `Welcome to this StudySphere lecture on ${subject}. Please follow along as we visualize the slideshow drawing for ${title}.` }
    ];
  }

  cues.forEach(cue => {
    if (time >= cue.time && !spokenCues.has(cue.time) && time < cue.time + 3) {
      speakText(cue.text);
      spokenCues.add(cue.time);
    }
  });
}

let sessionVoice = null;

function allocateVoiceForSession() {
  if ('speechSynthesis' in window) {
    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      const englishVoices = voices.filter(v => v.lang.startsWith('en'));
      
      const femaleVoices = englishVoices.filter(v => 
        v.name.toLowerCase().includes('female') || 
        v.name.toLowerCase().includes('zira') || 
        v.name.toLowerCase().includes('hazel') || 
        v.name.toLowerCase().includes('haruka') ||
        v.name.toLowerCase().includes('susan') ||
        (v.name.toLowerCase().includes('google') && !v.name.toLowerCase().includes('male'))
      );
      
      const maleVoices = englishVoices.filter(v => 
        v.name.toLowerCase().includes('male') || 
        v.name.toLowerCase().includes('david') || 
        v.name.toLowerCase().includes('george') || 
        v.name.toLowerCase().includes('ravi')
      );
      
      // Randomly allocate either a male or a female voice for this video session
      const useFemale = Math.random() < 0.5;
      if (useFemale && femaleVoices.length > 0) {
        sessionVoice = femaleVoices[Math.floor(Math.random() * femaleVoices.length)];
      } else if (maleVoices.length > 0) {
        sessionVoice = maleVoices[Math.floor(Math.random() * maleVoices.length)];
      } else {
        sessionVoice = englishVoices[Math.floor(Math.random() * englishVoices.length)];
      }
    }
  }
}

function speakText(text) {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = parseFloat(localStorage.getItem('studysphere_setting_speed')) || 1.0;
    
    if (!sessionVoice) {
      allocateVoiceForSession();
    }
    
    if (sessionVoice) {
      utterance.voice = sessionVoice;
    }

    window.speechSynthesis.speak(utterance);
  }
}

function startCanvasPlayer(durationSec, subject, title) {
  stopCanvasPlayer();
  
  const playBtn = document.getElementById('canvas-play-btn');
  playBtn.textContent = '⏸';

  const player = document.getElementById('player');
  const defaultSpeed = parseFloat(localStorage.getItem('studysphere_setting_speed')) || 1.0;
  player.playbackRate = defaultSpeed;

  player.play().catch(err => {
    console.warn("Playback blocked by browser policy, waiting for user click.", err);
    playBtn.textContent = '▶';
  });

  // Control handlers
  playBtn.onclick = () => {
    if (player.paused) {
      player.play().catch(err => console.error("Play failed:", err));
    } else {
      player.pause();
    }
  };

  const timelineWrap = document.getElementById('canvas-timeline-wrap');
  timelineWrap.onclick = (e) => {
    const rect = timelineWrap.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    player.currentTime = percentage * (player.duration || durationSec);
  };

  // Reset spoken cues
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  spokenCues.clear();
  sessionVoice = null; // Reset session voice allocation for new video

  function animLoop() {
    animTime = player.currentTime;
    animDuration = player.duration || durationSec;
    isAnimPaused = player.paused;

    // Update play button state
    playBtn.textContent = isAnimPaused ? '▶' : '⏸';

    // Sync speech synthesis state with player state
    if (isAnimPaused) {
      if ('speechSynthesis' in window && window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
      }
    } else {
      if ('speechSynthesis' in window && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    }

    // Update controls UI
    document.getElementById('canvas-timeline-progress').style.width = `${(animTime / animDuration) * 100}%`;
    document.getElementById('canvas-time').textContent = `${formatTime(animTime)} / ${formatTime(animDuration)}`;

    // Clear canvas and draw
    ctx.clearRect(0, 0, 1280, 720);
    drawEducationalAnimation(currentSubject, title);

    // AI Narration
    const narrationEnabled = localStorage.getItem('studysphere_setting_narration') !== 'false';
    if (narrationEnabled) {
      checkAudioCues(animTime, currentSubject, title);
    }

    animFrameId = requestAnimationFrame(animLoop);
  }

  animFrameId = requestAnimationFrame(animLoop);
}

function stopCanvasPlayer() {
  if (animFrameId) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  spokenCues.clear();
}

// Director that decides which whiteboard slide to draw
function drawEducationalAnimation(subject, title) {
  // Common Dark background
  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, 1280, 720);

  // Background Grid Lines
  ctx.strokeStyle = '#151515';
  ctx.lineWidth = 1;
  for (let i = 0; i < 1280; i += 80) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 720); ctx.stroke();
  }
  for (let j = 0; j < 720; j += 80) {
    ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(1280, j); ctx.stroke();
  }

  // Draw subject and title header card
  ctx.fillStyle = 'rgba(20, 20, 20, 0.9)';
  ctx.fillRect(30, 20, 1220, 80);
  ctx.strokeStyle = '#252525';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(30, 20, 1220, 80);

  // Draw subject tag
  ctx.fillStyle = '#e50914';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillRect(50, 32, 110, 22);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.fillText(subject.toUpperCase(), 105, 47);

  // Draw title text
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(title, 180, 48);

  ctx.fillStyle = '#9e9e9e';
  ctx.font = '13px monospace';
  ctx.fillText(`STATUS: STREAMING LECTURE | TIMELINE: ${formatTime(animTime)}`, 180, 78);

  // Dispatch subject drawer (topic specific)
  const sub = subject.toLowerCase();
  if (sub.includes('cloud')) {
    drawCloudComputingAnimation(title);
  } else if (sub.includes('biology')) {
    drawBiologyAnimation(title);
  } else if (sub.includes('physics') || sub.includes('astronomy')) {
    drawPhysicsAnimation(title);
  } else if (sub.includes('computer') || sub.includes('science')) {
    drawCSAnimation(title);
  } else if (sub.includes('math')) {
    drawMathAnimation(title);
  } else if (sub.includes('finance') || sub.includes('econ')) {
    drawFinanceAnimation(title);
  } else if (sub.includes('chemistry')) {
    drawChemistryAnimation(title);
  } else if (sub.includes('history') || sub.includes('literature') || sub.includes('psychology')) {
    drawHistoryLitAnimation(title);
  } else if (sub.includes('art') || sub.includes('design')) {
    drawArtAnimation(title);
  } else if (sub.includes('music')) {
    drawMusicAnimation(title);
  } else {
    drawGenericAnimation();
  }
}

/* ==========================================================================
   Topic Specific Sub-Drawing Engines
   ========================================================================== */

// 1. Cloud Computing Whiteboards
function drawCloudComputingAnimation(title) {
  const lower = title.toLowerCase();
  if (lower.includes('core services')) {
    // AWS Core Services Diagrams
    const services = [
      { name: 'EC2', type: 'COMPUTE', x: 250, y: 380, icon: '💻', color: '#ff9500' },
      { name: 'S3', type: 'STORAGE', x: 640, y: 380, icon: '🪣', color: '#00e676' },
      { name: 'RDS', type: 'DATABASE', x: 1030, y: 380, icon: '🛢️', color: '#2f6fed' }
    ];

    services.forEach(s => {
      ctx.fillStyle = '#111';
      ctx.fillRect(s.x - 110, s.y - 90, 220, 180);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3;
      ctx.strokeRect(s.x - 110, s.y - 90, 220, 180);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 36px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(s.icon, s.x, s.y - 20);
      ctx.fillText(s.name, s.x, s.y + 25);
      
      ctx.fillStyle = s.color;
      ctx.font = 'bold 11px monospace';
      ctx.fillText(s.type, s.x, s.y + 60);
    });

    const progress = (animTime % 2.5) / 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(250, 380); ctx.lineTo(640, 380); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(640, 380); ctx.lineTo(1030, 380); ctx.stroke();

    ctx.fillStyle = '#ff2a2a';
    ctx.beginPath(); ctx.arc(250 + (640 - 250) * progress, 380, 8, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(640 + (1030 - 640) * progress, 380, 8, 0, Math.PI*2); ctx.fill();

  } else if (lower.includes('serverless')) {
    // API Gateway -> Lambda -> DB
    const flow = [
      { name: 'HTTP Client', x: 200, y: 380, color: '#fff', label: '📞 User Request' },
      { name: 'API Gateway', x: 520, y: 380, color: '#e50914', label: '🚦 Routing Proxy' },
      { name: 'AWS Lambda', x: 840, y: 380, color: '#ff9500', label: '⚙️ Serverless Function' },
      { name: 'DynamoDB', x: 1100, y: 380, color: '#00e676', label: '💾 NoSQL Table' }
    ];

    flow.forEach(f => {
      ctx.fillStyle = '#111';
      ctx.fillRect(f.x - 95, f.y - 60, 190, 120);
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(f.x - 95, f.y - 60, 190, 120);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(f.name, f.x, f.y - 5);
      
      ctx.fillStyle = '#9e9e9e';
      ctx.font = '12px sans-serif';
      ctx.fillText(f.label, f.x, f.y + 30);
    });

    const progress = (animTime % 3) / 3;
    const cX = 200 + (1100 - 200) * progress;
    ctx.fillStyle = '#e50914';
    ctx.beginPath(); ctx.arc(cX, 380, 12, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('REQ', cX, 383);

  } else {
    // Database RDS replication
    ctx.fillStyle = '#121212';
    ctx.fillRect(250, 280, 280, 220);
    ctx.strokeStyle = '#2f6fed';
    ctx.lineWidth = 3;
    ctx.strokeRect(250, 280, 280, 220);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PRIMARY RDS DB', 390, 350);
    ctx.fillStyle = '#9e9e9e';
    ctx.font = '14px sans-serif';
    ctx.fillText('Write / Read endpoint', 390, 390);
    ctx.fillStyle = '#00e676';
    ctx.font = '12px monospace';
    ctx.fillText('SQL_STATUS: ACTIVE', 390, 440);

    ctx.fillStyle = '#121212';
    ctx.fillRect(750, 280, 280, 220);
    ctx.strokeStyle = '#00e676';
    ctx.strokeRect(750, 280, 280, 220);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px monospace';
    ctx.fillText('STANDBY REPLICA', 890, 350);
    ctx.fillStyle = '#9e9e9e';
    ctx.font = '14px sans-serif';
    ctx.fillText('Auto Failover Node', 890, 390);
    ctx.fillStyle = '#00e676';
    ctx.font = '12px monospace';
    ctx.fillText('SYNCHRONIZED', 890, 440);

    const heartbeat = Math.floor(animTime * 2) % 2 === 0;
    ctx.strokeStyle = heartbeat ? '#ff9500' : '#444';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(530, 390); ctx.lineTo(750, 390); ctx.stroke();
    ctx.fillStyle = heartbeat ? '#ff9500' : '#fff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('SYNC STREAM', 640, 370);
  }
}

// 2. Biology Whiteboards
function drawBiologyAnimation(title) {
  const lower = title.toLowerCase();
  const centerX = 640, centerY = 410;

  if (lower.includes('dna')) {
    // Unzipping replication fork
    const numNodes = 20;
    const t = animTime * 1.5;

    for (let i = 0; i < numNodes; i++) {
      const angle = t + (i / numNodes) * Math.PI * 3;
      const progress = i / numNodes; // 0 = start, 1 = end of helix
      const y = 200 + (i * 22);

      // Width splits at the replication fork (progress > 0.4)
      const forkWidth = progress > 0.4 ? 120 + (progress - 0.4) * 180 : 120;
      const x1 = centerX + Math.sin(angle) * forkWidth;
      const x2 = centerX - Math.sin(angle) * forkWidth;

      const size1 = 8 + Math.cos(angle) * 3;
      const size2 = 8 - Math.cos(angle) * 3;

      // Draw connection bounds only if not completely unzipped (progress < 0.6)
      if (progress < 0.65) {
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
        
        ctx.strokeStyle = '#e50914';
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(centerX, y); ctx.stroke();
        ctx.strokeStyle = '#00e676';
        ctx.beginPath(); ctx.moveTo(x2, y); ctx.lineTo(centerX, y); ctx.stroke();
      } else {
        // Helicase enzyme splits them
        if (Math.abs(progress - 0.55) < 0.05) {
          ctx.fillStyle = 'rgba(229, 9, 20, 0.4)';
          ctx.beginPath(); ctx.arc(centerX, y, 30, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('HELICASE', centerX, y + 3);
        }
      }

      ctx.fillStyle = '#ff2a2a';
      ctx.beginPath(); ctx.arc(x1, y, size1, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#00e676';
      ctx.beginPath(); ctx.arc(x2, y, size2, 0, Math.PI*2); ctx.fill();
    }

  } else if (lower.includes('mitosis')) {
    // Cell division mitosis vs meiosis
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;

    // Mitosis: 1 -> 2
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(380, centerY, 100, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    
    // Dividing cytoplasm pinching
    const pinch = Math.sin(animTime * 1.5) * 15;
    ctx.fillStyle = '#151515';
    ctx.beginPath();
    ctx.arc(380 - 45, centerY, 55, 0, Math.PI*2);
    ctx.arc(380 + 45, centerY, 55, 0, Math.PI*2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MITOSIS: Identical Division', 380, centerY - 120);

    // Meiosis: 1 -> 4
    ctx.fillStyle = '#111';
    const cellCenters = [
      { x: 800, y: centerY - 60 },
      { x: 920, y: centerY - 60 },
      { x: 800, y: centerY + 60 },
      { x: 920, y: centerY + 60 }
    ];
    cellCenters.forEach(c => {
      ctx.beginPath(); ctx.arc(c.x, c.y, 40, 0, Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath(); ctx.arc(c.x, c.y, 8, 0, Math.PI*2); ctx.fill();
    });
    ctx.fillStyle = '#fff';
    ctx.fillText('MEIOSIS: 4 Gamete Cells', 860, centerY - 120);

  } else {
    // Photosynthesis chloroplast
    ctx.fillStyle = '#0e2311'; // Chlorophyll Green
    ctx.beginPath(); ctx.arc(centerX, centerY + 30, 150, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#00e676';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CHLOROPLAST: PHOTOSYNTHESIS', centerX, centerY - 150);

    // Sunlight
    const sunProgress = (animTime % 2) / 2;
    ctx.fillStyle = '#ff9500';
    ctx.beginPath(); ctx.arc(centerX - 240 + 100 * sunProgress, centerY - 140 + 100 * sunProgress, 15, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#ff9500';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('SUNLIGHT (hv)', centerX - 240, centerY - 160);

    // Chemical equation text overlay
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px serif';
    ctx.fillText('6CO₂ + 6H₂O  ──(hv)──>  C₆H₁₂O₆ + 6O₂', centerX, centerY + 35);
    ctx.fillStyle = '#a0a0a0';
    ctx.font = '14px sans-serif';
    ctx.fillText('Carbon Dioxide + Water  ==>  Glucose + Oxygen', centerX, centerY + 75);
  }
}

// 3. Physics Whiteboards
function drawPhysicsAnimation(title) {
  const lower = title.toLowerCase();
  const centerX = 640, centerY = 410;

  if (lower.includes('duality')) {
    // Wave particle double slit
    const t = animTime;

    // Electron gun emitter
    ctx.fillStyle = '#222';
    ctx.fillRect(100, centerY - 30, 80, 60);
    ctx.strokeStyle = '#444';
    ctx.strokeRect(100, centerY - 30, 80, 60);
    ctx.fillStyle = '#ff9500';
    ctx.beginPath(); ctx.arc(180, centerY, 8, 0, Math.PI*2); ctx.fill();

    // Double Slits screen
    ctx.fillStyle = '#333';
    ctx.fillRect(450, 160, 20, 160);
    ctx.fillRect(450, 360, 20, 320); // gap slits at y=320-360

    // Wave ripples propagating from gun
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 3;
    const waveRadius = (t * 120) % 360;
    ctx.beginPath(); ctx.arc(180, centerY, waveRadius, -Math.PI/3, Math.PI/3); ctx.stroke();

    // Wave ripples propagating from slits
    if (waveRadius > 270) {
      ctx.strokeStyle = 'rgba(229, 9, 20, 0.1)';
      ctx.beginPath(); ctx.arc(460, 340, waveRadius - 270, -Math.PI/2, Math.PI/2); ctx.stroke();
      ctx.strokeStyle = 'rgba(0, 230, 118, 0.1)';
      ctx.beginPath(); ctx.arc(460, 380, waveRadius - 270, -Math.PI/2, Math.PI/2); ctx.stroke();
    }

    // Detector screen (right side)
    ctx.fillStyle = '#111';
    ctx.fillRect(900, 160, 15, 420);
    ctx.strokeStyle = '#e50914';
    ctx.strokeRect(900, 160, 15, 420);

    // Probability interference pattern
    ctx.strokeStyle = '#e50914';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(920, 160);
    for (let sy = 160; sy <= 580; sy++) {
      const graphY = (sy - 370) / 40;
      // probability distribution pattern function: cos^2(y)*exp(-y^2)
      const p = Math.pow(Math.cos(graphY * 3), 2) * Math.exp(-Math.pow(graphY, 2) / 6);
      ctx.lineTo(920 + p * 180, sy);
    }
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('INTERFERENCE GRAPH', 930, 190);

  } else if (lower.includes('schrödinger')) {
    // Schrodinger potential barrier wave packet
    const t = animTime;

    // Draw Potential Barrier box in the middle
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(600, 220, 80, 360);
    ctx.strokeStyle = '#ff9500';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(600, 220, 80, 360);
    ctx.fillStyle = '#ff9500';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('POTENTIAL BARRIER (V)', 605, 200);

    // Quantum wave function passing through
    ctx.strokeStyle = '#00e676';
    ctx.lineWidth = 3;
    ctx.beginPath();

    const waveSpeed = t * 2.5;
    let first = true;
    for (let px = 100; px <= 1180; px++) {
      const coordX = px / 60;
      let amplitude = 80;

      // Inside barrier (600px - 680px), amplitude decays exponentially
      if (px > 600 && px <= 680) {
        amplitude = 80 * Math.exp(-(px - 600) / 25);
      } else if (px > 680) {
        amplitude = 80 * Math.exp(-80 / 25); // tunneling transmission amplitude
      }

      // Wave math
      const waveY = centerY + Math.sin(coordX * 6 - waveSpeed) * amplitude;
      
      if (first) {
        ctx.moveTo(px, waveY);
        first = false;
      } else {
        ctx.lineTo(px, waveY);
      }
    }
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px serif';
    ctx.textAlign = 'left';
    ctx.fillText('iℏ ∂/∂t Ψ(x,t) = [ -ℏ²/(2m) ∇² + V(x) ] Ψ(x,t)', 100, 230);
    ctx.fillStyle = '#00e676';
    ctx.fillText('Quantum Tunneling Probability', 100, 260);

  } else if (lower.includes('formation')) {
    // Solar system accretion disk
    const t = animTime;

    // Protostar center
    const grad = ctx.createRadialGradient(centerX, centerY, 5, centerX, centerY, 80);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.2, '#ffea00');
    grad.addColorStop(0.6, '#ff5722');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(centerX, centerY, 80, 0, Math.PI*2); ctx.fill();

    // Accretion disk spinning orbits
    ctx.strokeStyle = 'rgba(255, 149, 0, 0.15)';
    ctx.lineWidth = 1.5;
    for (let r = 120; r <= 320; r += 50) {
      ctx.beginPath(); ctx.arc(centerX, centerY, r, 0, Math.PI*2); ctx.stroke();
    }

    // Planets forming dust pockets
    const planetaryPlanets = [
      { r: 120, speed: 1.2, color: '#ff5722' },
      { r: 170, speed: 0.9, color: '#00e676' },
      { r: 220, speed: 0.7, color: '#2f6fed' },
      { r: 270, speed: 0.5, color: '#ffea00' }
    ];

    planetaryPlanets.forEach(p => {
      const angle = t * p.speed;
      const px = centerX + Math.cos(angle) * p.r;
      const py = centerY + Math.sin(angle) * p.r;

      // Planetesimal cluster circles
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI*2); ctx.fill();
      
      // Dust tail lines
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(centerX, centerY, p.r, angle - 0.4, angle);
      ctx.stroke();
    });

  } else {
    // Star lifecycle (Red giant -> supernova -> black hole)
    const phase = Math.floor(animTime / 4) % 3; // 3 phases

    if (phase === 0) {
      // Main sequence / Red Giant expansion
      const r = 100 + Math.sin(animTime * 1.5) * 40;
      const grad = ctx.createRadialGradient(centerX, centerY, 5, centerX, centerY, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.3, '#ff3d00');
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(centerX, centerY, r, 0, Math.PI*2); ctx.fill();
      
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('STAGE 1: RED GIANT SHELL EXPANSION', centerX, centerY + 180);
    } else if (phase === 1) {
      // Supernova explosion
      const r = 60 + (animTime % 4) * 80;
      ctx.strokeStyle = `rgba(229, 9, 20, ${1 - (animTime % 4)/4})`;
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(centerX, centerY, r, 0, Math.PI*2); ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('STAGE 2: SUPERNOVA CORE IMPLOSION', centerX, centerY + 180);
    } else {
      // Black hole bending grid space
      ctx.fillStyle = '#000000';
      ctx.beginPath(); ctx.arc(centerX, centerY, 35, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Accretion disk
      ctx.strokeStyle = '#ff9500';
      ctx.lineWidth = 6;
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(2.5, 0.4);
      ctx.rotate(animTime * 2);
      ctx.beginPath(); ctx.arc(0, 0, 50, 0, Math.PI*2); ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('STAGE 3: STELLAR MASS BLACK HOLE CORE', centerX, centerY + 180);
    }
  }
}

// 4. Computer Science Whiteboards
function drawCSAnimation(title) {
  const lower = title.toLowerCase();
  const codex = 80, codey = 200, codew = 600, codeh = 420;
  const conx = 720, cony = 200, conw = 480, conh = 420;

  if (lower.includes('variables')) {
    // CS Variables loops python IDE typing
    const loopCode = [
      "for index in range(5):",
      "    # Print loop iteration index",
      "    print('Iterating index:', index)",
      "    total_sum += index",
      "",
      "print('Final calculation sum:', total_sum)"
    ];

    ctx.fillStyle = '#111';
    ctx.fillRect(codex, codey, codew, codeh);
    ctx.strokeStyle = '#222';
    ctx.strokeRect(codex, codey, codew, codeh);

    ctx.fillStyle = '#222';
    ctx.fillRect(codex, codey, codew, 30);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('loops.py — Python editor', codex + 20, codey + 20);

    // Characters typing
    const totalChars = Math.floor(animTime * 20);
    let drawn = 0;
    ctx.font = '14px monospace';
    ctx.textAlign = 'left';

    for (let i = 0; i < loopCode.length; i++) {
      const line = loopCode[i];
      if (drawn >= totalChars) break;
      const length = Math.min(line.length, totalChars - drawn);
      ctx.fillStyle = line.trim().startsWith('#') ? '#555' : line.trim().startsWith('print') || line.trim().startsWith('for') ? '#e50914' : '#fff';
      ctx.fillText(line.substring(0, length), codex + 30, codey + 70 + (i * 24));
      drawn += line.length + 1;
    }

    // Terminal
    ctx.fillStyle = '#050505';
    ctx.fillRect(conx, cony, conw, conh);
    ctx.strokeStyle = '#e50914';
    ctx.strokeRect(conx, cony, conw, conh);
    ctx.fillStyle = '#222';
    ctx.fillRect(conx, cony, conw, 30);
    ctx.fillStyle = '#fff';
    ctx.fillText('Local Terminal Console', conx + 20, cony + 20);

    ctx.fillStyle = '#00e676';
    ctx.font = '13px monospace';
    ctx.fillText('$ python loops.py', conx + 30, cony + 70);

    const logDelay = Math.floor(animTime - 4);
    for (let index = 0; index <= Math.min(4, logDelay); index++) {
      ctx.fillStyle = '#fff';
      ctx.fillText(`Iterating index: ${index}`, conx + 30, cony + 110 + (index * 30));
    }
    if (logDelay >= 5) {
      ctx.fillStyle = '#00e676';
      ctx.fillText('Final calculation sum: 10', conx + 30, cony + 280);
    }

  } else if (lower.includes('big o')) {
    // Big O complexity graph plotting
    const originX = 760, originY = 560;

    // CS Chart window on left
    ctx.fillStyle = '#111';
    ctx.fillRect(80, 200, 560, 420);
    ctx.strokeStyle = '#222';
    ctx.strokeRect(80, 200, 560, 420);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('Complexity classes definition:', 100, 240);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#00e676'; ctx.fillText('• O(1)   - Constant time (Fastest)', 100, 280);
    ctx.fillStyle = '#ffea00'; ctx.fillText('• O(N)   - Linear growth rate', 100, 310);
    ctx.fillStyle = '#ff9500'; ctx.fillText('• O(NlogN)- Sorting algorithms standard', 100, 340);
    ctx.fillStyle = '#e50914'; ctx.fillText('• O(N^2) - Quadratic growth (Nested loops)', 100, 370);

    // Graph plotting on right
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(originX, originY); ctx.lineTo(1200, originY); ctx.stroke(); // X
    ctx.beginPath(); ctx.moveTo(originX, 220); ctx.lineTo(originX, originY); ctx.stroke(); // Y

    // O(1) Constant (flat)
    ctx.strokeStyle = '#00e676';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(originX, originY - 40); ctx.lineTo(1200, originY - 40); ctx.stroke();
    ctx.fillStyle = '#00e676'; ctx.fillText('O(1)', 1210, originY - 35);

    // O(N) Linear (slope)
    ctx.strokeStyle = '#ffea00';
    ctx.beginPath(); ctx.moveTo(originX, originY); ctx.lineTo(1150, originY - 200); ctx.stroke();
    ctx.fillStyle = '#ffea00'; ctx.fillText('O(N)', 1160, originY - 210);

    // O(N^2) Quadratic (curve)
    ctx.strokeStyle = '#e50914';
    ctx.beginPath();
    let first = true;
    for (let px = 0; px <= 350; px++) {
      const rx = px / 350;
      const ry = rx * rx;
      const sx = originX + px;
      const sy = originY - (ry * 300);
      if (first) { ctx.moveTo(sx, sy); first = false; } else { ctx.lineTo(sx, sy); }
    }
    ctx.stroke();
    ctx.fillStyle = '#e50914'; ctx.fillText('O(N²)', originX + 220, originY - 310);

  } else {
    // Recursion visual stack
    ctx.fillStyle = '#111';
    ctx.fillRect(codex, codey, codew, codeh);
    ctx.strokeStyle = '#222';
    ctx.strokeRect(codex, codey, codew, codeh);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('recursion.py — IDE', codex + 20, codey + 20);

    const factCode = [
      "def fact(n):",
      "    if n == 1: return 1",
      "    return n * fact(n - 1)",
      "",
      "print(fact(4))"
    ];
    ctx.font = '14px monospace';
    factCode.forEach((line, index) => {
      ctx.fillStyle = line.startsWith('def') || line.startsWith('return') ? '#e50914' : '#fff';
      ctx.fillText(line, codex + 30, codey + 70 + (index * 24));
    });

    // Call stack boxes pushing and popping
    const step = Math.floor(animTime * 0.9) % 8; // 8 phases
    const stackFrames = ['fact(1)', 'fact(2)', 'fact(3)', 'fact(4)'];
    
    // Draw Stack container
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 3;
    ctx.strokeRect(820, 240, 280, 320);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('MEMORY CALL STACK', 820, 220);

    let activeFramesCount = 0;
    if (step <= 3) activeFramesCount = step + 1; // Pushing
    else activeFramesCount = 7 - step; // Popping

    for (let i = 0; i < activeFramesCount; i++) {
      const sy = 510 - (i * 60);
      ctx.fillStyle = '#e50914';
      ctx.fillRect(835, sy, 250, 50);
      ctx.strokeStyle = '#fff';
      ctx.strokeRect(835, sy, 250, 50);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(stackFrames[i], 960, sy + 30);
    }
  }
}

// 5. Mathematics Whiteboards
function drawMathAnimation(title) {
  const lower = title.toLowerCase();
  const centerX = 640, centerY = 410;

  if (lower.includes('concept')) {
    // Limit intuitive concept approaching gap
    const originX = 640, originY = 460;
    const t = animTime;

    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(250, originY); ctx.lineTo(1030, originY); ctx.stroke(); // X
    ctx.beginPath(); ctx.moveTo(originX, 180); ctx.lineTo(originX, 600); ctx.stroke(); // Y

    // Plot: y = (x^2 - 4) / (x - 2) = x + 2 (with hole at x=2)
    ctx.strokeStyle = '#00e676';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(originX - 300, originY + 150);
    ctx.lineTo(originX + 300, originY - 150);
    ctx.stroke();

    // Draw the gap hole at x = 100px right, y = 50px up (meaning x=2, y=4)
    const gapX = originX + 120;
    const gapY = originY - 60;
    ctx.fillStyle = '#080808';
    ctx.beginPath(); ctx.arc(gapX, gapY, 8, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#ff3b30';
    ctx.stroke();

    // Left and Right approach cursors
    const approach = Math.abs(Math.sin(t * 0.8)); // 0 = wide, 1 = touching gap
    const distanceX = 140 * (1 - approach);
    const distanceY = 70 * (1 - approach);

    // Left arrow approach
    ctx.fillStyle = '#ff9500';
    ctx.beginPath(); ctx.arc(gapX - distanceX, gapY + distanceY, 6, 0, Math.PI*2); ctx.fill();
    
    // Right arrow approach
    ctx.fillStyle = '#ff9500';
    ctx.beginPath(); ctx.arc(gapX + distanceX, gapY - distanceY, 6, 0, Math.PI*2); ctx.fill();

    // Formulas
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px serif';
    ctx.textAlign = 'left';
    ctx.fillText('Limit as x approaches 2:', 100, 230);
    ctx.fillStyle = '#00e676';
    ctx.fillText('lim (x² - 4)/(x - 2) = 4', 100, 260);

  } else {
    // Differentiation chalkboard rules list
    ctx.fillStyle = '#101a14'; // chalkboard green
    ctx.fillRect(150, 180, 980, 480);
    ctx.strokeStyle = '#5d4037';
    ctx.lineWidth = 10;
    ctx.strokeRect(150, 180, 980, 480);

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'italic bold 28px serif';
    ctx.textAlign = 'center';
    ctx.fillText('CORE RULES OF DIFFERENTIATION', 640, 240);

    ctx.font = 'bold 22px serif';
    ctx.textAlign = 'left';
    ctx.fillText('1. Power Rule:    d/dx [ xⁿ ] = n·xⁿ⁻¹', 220, 320);
    ctx.fillText("2. Product Rule:  d/dx [ u·v ] = u'·v + u·v'", 220, 390);
    ctx.fillText("3. Chain Rule:    d/dx [ f(g(x)) ] = f'(g(x)) · g'(x)", 220, 460);
    ctx.fillText('4. Quotient Rule: d/dx [ u/v ] = (u\'v - uv\') / v²', 220, 530);
  }
}

// 6. Finance Whiteboards
function drawFinanceAnimation(title) {
  const lower = title.toLowerCase();
  const centerX = 640, centerY = 410;

  if (lower.includes('equation')) {
    // Accounting Equation balance scale
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px serif';
    ctx.textAlign = 'center';
    ctx.fillText('THE CORE BALANCE SHEET FORMULA', centerX, 200);

    // Draw balance scale structure
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(centerX, 280); ctx.lineTo(centerX, 580); ctx.stroke(); // pillar
    ctx.beginPath(); ctx.moveTo(centerX - 120, 580); ctx.lineTo(centerX + 120, 580); ctx.stroke(); // base

    // Arm swing animation
    const swing = Math.sin(animTime * 1.5) * 0.05; // angle rotation
    ctx.save();
    ctx.translate(centerX, 300);
    ctx.rotate(swing);
    
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-280, 0); ctx.lineTo(280, 0); ctx.stroke(); // arm

    // Left pan: Assets
    ctx.beginPath(); ctx.moveTo(-280, 0); ctx.lineTo(-320, 160); ctx.lineTo(-240, 160); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#2f6fed';
    ctx.fillRect(-330, 160, 100, 30);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('ASSETS', -280, 180);

    // Right pan: Liabilities + Equity
    ctx.beginPath(); ctx.moveTo(280, 0); ctx.lineTo(240, 160); ctx.lineTo(320, 160); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#e50914';
    ctx.fillRect(230, 160, 100, 30);
    ctx.fillStyle = '#fff';
    ctx.fillText('LIABILITIES', 280, 180);

    ctx.fillStyle = '#ff9500';
    ctx.fillRect(230, 195, 100, 30);
    ctx.fillStyle = '#fff';
    ctx.fillText('EQUITY', 280, 215);

    ctx.restore();

    ctx.fillStyle = '#00e676';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('ASSETS = LIABILITIES + EQUITY', centerX, 550);

  } else {
    // T-Accounts Ledger sheets
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('GENERAL LEDGER T-ACCOUNT SHEETS', centerX, 200);

    // Draw T grids
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 3;
    const drawTAccount = (name, x, y) => {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(name, x, y - 20);

      // horizontal line
      ctx.beginPath(); ctx.moveTo(x - 160, y); ctx.lineTo(x + 160, y); ctx.stroke();
      // vertical line
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 220); ctx.stroke();

      ctx.fillStyle = '#9e9e9e';
      ctx.font = '10px monospace';
      ctx.fillText('DEBIT (DR)', x - 80, y + 15);
      ctx.fillText('CREDIT (CR)', x + 80, y + 15);
    };

    drawTAccount('CASH ACCOUNT', 350, 300);
    drawTAccount('EQUIPMENT ASSETS', 930, 300);

    // Entries popping based on time
    ctx.fillStyle = '#00e676';
    ctx.font = '12px monospace';
    if (animTime > 3) ctx.fillText('+ $10,000', 270, 360);
    if (animTime > 5) ctx.fillText('+ $5,000', 270, 390);

    ctx.fillStyle = '#ff3b30';
    if (animTime > 7) ctx.fillText('- $4,000', 430, 360);
  }
}

// 7. Chemistry Whiteboards
function drawChemistryAnimation(title) {
  const lower = title.toLowerCase();
  const centerX = 640, centerY = 410;

  if (lower.includes('hybridization')) {
    // Carbon sp3 orbital clouds geometry
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CARBON sp³ HYBRIDIZATION TETRAHEDRAL GEOMETRY', centerX, 200);

    // Carbon center
    ctx.fillStyle = '#444';
    ctx.beginPath(); ctx.arc(centerX, centerY, 20, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(centerX - 10, centerY - 10, 20, 20);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('C', centerX, centerY + 4);

    // sp3 hybrid loops pointing to vertices of tetrahedron
    const angleSpeed = animTime * 0.4;
    const vertices = [
      { x: Math.cos(angleSpeed) * 110, y: Math.sin(angleSpeed) * 110 },
      { x: Math.cos(angleSpeed + 2.1) * 110, y: Math.sin(angleSpeed + 2.1) * 110 },
      { x: Math.cos(angleSpeed + 4.2) * 110, y: Math.sin(angleSpeed + 4.2) * 110 },
      { x: 0, y: -120 } // top vertex
    ];

    vertices.forEach(v => {
      const vx = centerX + v.x;
      const vy = centerY + v.y;

      // Draw orbital loop lines
      ctx.strokeStyle = 'rgba(0, 230, 118, 0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(centerX + v.x/2, centerY + v.y/2, 45, 18, Math.atan2(v.y, v.x), 0, Math.PI*2);
      ctx.stroke();

      // Hydrogen bonds at vertices
      ctx.strokeStyle = '#888';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(centerX, centerY); ctx.lineTo(vx, vy); ctx.stroke();

      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(vx, vy, 12, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#888';
      ctx.stroke();
      ctx.fillStyle = '#aaa';
      ctx.font = '9px monospace';
      ctx.fillText('H', vx, vy + 3);
    });

    ctx.fillStyle = '#ff9500';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('BOND ANGLE: 109.5°', centerX, centerY + 180);

  } else {
    // SN2 nucleophilic backside attack reaction
    const t = animTime % 6; // 6s loops

    // Target carbon
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(centerX, centerY, 30, 0, Math.PI*2); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('C', centerX, centerY + 5);

    // Leaving Group (Bromine)
    const lX = centerX + 180;
    const lY = centerY;
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(lX, lY, 20, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('LG⁻', lX, lY + 4);

    // Carbon to Leaving Group bond
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(centerX, centerY); ctx.lineTo(lX, lY); ctx.stroke();

    // Nucleophile (Nu) attacking from backend (left)
    const nStartX = centerX - 250;
    let nCurrX = nStartX;
    if (t < 3.5) {
      nCurrX = nStartX + (centerX - 50 - nStartX) * (t / 3.5);
    } else {
      nCurrX = centerX - 50; // docked nucleophile
    }

    ctx.fillStyle = '#00e676';
    ctx.beginPath(); ctx.arc(nCurrX, centerY, 20, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('Nu⁻', nCurrX, centerY + 4);

    // Leaving group flies away after transition state (t > 3.5)
    if (t > 3.5) {
      const flyProgress = (t - 3.5) / 2.5;
      const flyX = lX + 200 * flyProgress;
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath(); ctx.arc(flyX, centerY, 20, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText('LG⁻', flyX, centerY + 4);
    }
  }
}

// 8. History / Literature / Psychology Whiteboard outlines
function drawHistoryLitAnimation(title) {
  const lower = title.toLowerCase();
  const bbX = 140, bbY = 180, bbW = 1000, bbH = 460;

  ctx.fillStyle = '#0b1611'; // Slate green board
  ctx.fillRect(bbX, bbY, bbW, bbH);
  ctx.strokeStyle = '#3e2723';
  ctx.lineWidth = 10;
  ctx.strokeRect(bbX, bbY, bbW, bbH);

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'italic bold 28px serif';
  ctx.textAlign = 'center';

  if (lower.includes('world war')) {
    ctx.fillText('TRIGGERS OF WORLD WAR I (1914)', 640, 230);
    ctx.font = 'bold 20px serif';
    ctx.textAlign = 'left';
    ctx.fillText('• MILITARISM: Rapid arms race in Europe.', 220, 310);
    ctx.fillText('• ALLIANCES: Triple Entente vs. Central Powers.', 220, 370);
    ctx.fillText('• IMPERIALISM: Competition for colonies.', 220, 430);
    ctx.fillText('• ASSASSINATION: Archduke Ferdinand in Sarajevo.', 220, 490);

  } else if (lower.includes('cold war')) {
    ctx.fillText('THE COLD WAR ERA (1945 - 1991)', 640, 230);
    // Draw split border timeline
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(640, 280); ctx.lineTo(640, 580); ctx.stroke();

    ctx.font = 'bold 22px serif';
    ctx.fillText('WESTERN BLOCK (US / NATO)', 220, 290);
    ctx.font = '16px sans-serif';
    ctx.fillText('• Capitalism & Democracy', 220, 340);
    ctx.fillText('• Truman Doctrine (Containment)', 220, 390);

    ctx.font = 'bold 22px serif';
    ctx.fillText('EASTERN BLOCK (USSR / WARSAW)', 680, 290);
    ctx.font = '16px sans-serif';
    ctx.fillText('• State Communism', 680, 340);
    ctx.fillText('• Iron Curtain division policies', 680, 390);

  } else if (lower.includes('nature vs')) {
    ctx.fillText('NATURE VS. NURTURE HYPOTHESIS', 640, 230);
    // Draw intersecting Venn diagram circles
    ctx.strokeStyle = '#e50914';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(520, 420, 110, 0, Math.PI*2); ctx.stroke();
    ctx.fillStyle = '#e50914';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('NATURE (Genetics)', 420, 420);

    ctx.strokeStyle = '#00e676';
    ctx.beginPath(); ctx.arc(760, 420, 110, 0, Math.PI*2); ctx.stroke();
    ctx.fillStyle = '#00e676';
    ctx.fillText('NURTURE (Environment)', 860, 420);

  } else if (lower.includes('conditioning')) {
    ctx.fillText('PAVLOVIAN CLASSICAL CONDITIONING', 640, 230);

    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(200, 410, 200, 60);
    ctx.fillText('Unconditioned Stimulus', 300, 445);

    ctx.beginPath(); ctx.moveTo(400, 440); ctx.lineTo(540, 440); ctx.stroke();

    ctx.strokeRect(540, 410, 220, 60);
    ctx.fillText('Conditioned response', 650, 445);

  } else if (lower.includes('journey')) {
    ctx.fillText('THE HERO’S JOURNEY PLOT CIRCLE', 640, 230);
    // Story circle
    ctx.strokeStyle = '#ff9500';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(640, 430, 110, 0, Math.PI*2); ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = '14px sans-serif';
    ctx.fillText('Ordinary World', 640, 300);
    ctx.fillText('The Abyss (Death & Rebirth)', 640, 565);
    ctx.fillText('Cross Threshold', 490, 430);
    ctx.fillText('Return with Elixir', 780, 430);

  } else if (lower.includes('show, don’t')) {
    ctx.fillText('CREATIVE WRITING: SHOW, DON’T TELL', 640, 230);
    ctx.font = 'bold 20px serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff3b30';
    ctx.fillText("TELL (Weak):  'He was very angry.'", 200, 340);
    ctx.fillStyle = '#00e676';
    ctx.fillText("SHOW (Strong): 'He slammed his fist on the table,", 200, 430);
    ctx.fillText("               his face turning crimson.'", 200, 475);

  } else {
    // Default blackboard
    ctx.fillText('BLACKBOARD NOTES & SUMMARY', 640, 230);
    ctx.font = '20px serif';
    ctx.fillText(title, 640, 310);
    ctx.font = '16px serif';
    ctx.fillText('Watch and follow the syllabus guide closely.', 640, 370);
  }
}

// 9. Art & Design Whiteboards
function drawArtAnimation(title) {
  const lower = title.toLowerCase();
  const centerX = 640, centerY = 410;

  if (lower.includes('color theory')) {
    // Interactive color wheels showing complementary angles
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('COLOR HARMONY THEORY (COMPLEMENTARY COLORS)', centerX, 200);

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(animTime * 0.3);

    const slices = 12;
    for (let i = 0; i < slices; i++) {
      const a1 = (i / slices) * Math.PI * 2;
      const a2 = ((i + 1) / slices) * Math.PI * 2;
      ctx.fillStyle = `hsl(${(i / slices) * 360}, 90%, 55%)`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 140, a1, a2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Complementary pointer line
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(centerX - 170, centerY);
    ctx.lineTo(centerX + 170, centerY);
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(centerX - 170, centerY, 8, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(centerX + 170, centerY, 8, 0, Math.PI*2); ctx.fill();

  } else {
    // Grid systems layout
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('GRID SYSTEMS & LAYOUT ALIGNMENT HIERARCHY', centerX, 200);

    // Layout blocks wireframe
    ctx.strokeStyle = '#ff9500';
    ctx.lineWidth = 2;
    ctx.strokeRect(300, 240, 680, 360); // screen outer frame

    // Grid columns
    ctx.strokeStyle = 'rgba(255, 30, 30, 0.2)';
    ctx.lineWidth = 1;
    for (let i = 340; i < 980; i += 85) {
      ctx.beginPath(); ctx.moveTo(i, 240); ctx.lineTo(i, 600); ctx.stroke();
    }

    // Header wireframe
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(320, 260, 640, 60);

    // Content columns wireframes
    ctx.strokeRect(320, 340, 290, 240);
    ctx.strokeRect(630, 340, 330, 240);

    ctx.fillStyle = '#e50914';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('HEADER SECTION', 340, 295);
    ctx.fillText('ASIDE PANEL', 340, 375);
    ctx.fillText('MAIN CONTENT BODY', 650, 375);
  }
}

// 10. Music Whiteboards
function drawMusicAnimation(title) {
  const lower = title.toLowerCase();
  const centerX = 640, centerY = 410;

  if (lower.includes('reading sheet')) {
    // Sheet music staff notes clef E G B D F
    const staffY = 410;
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      const sy = staffY + (i * 18);
      ctx.beginPath(); ctx.moveTo(100, sy); ctx.lineTo(1180, sy); ctx.stroke();
    }

    ctx.fillStyle = '#e50914';
    ctx.font = 'bold 80px serif';
    ctx.textAlign = 'center';
    ctx.fillText('𝄞', 160, staffY + 30);

    // Static labelled notes
    const labels = ['E', 'G', 'B', 'D', 'F'];
    labels.forEach((label, i) => {
      const nx = 350 + (i * 180);
      const ny = staffY + 36 - (i * 18);

      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(nx, ny, 12, 8, Math.PI / 6, 0, Math.PI*2); ctx.fill();

      // Note stem
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(nx + 9, ny); ctx.lineTo(nx + 9, ny - 45); ctx.stroke();

      // Note label text
      ctx.fillStyle = '#00e676';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(label, nx, ny + 28);
    });

  } else {
    // Piano keyboard scales keys
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MAJOR SCALE FORMULA: WHOLE - WHOLE - HALF - WHOLE - WHOLE - WHOLE - HALF', centerX, 200);

    // Draw piano keys
    const startX = 240;
    const kw = 50, kh = 250;

    // White keys (16 keys)
    for (let i = 0; i < 16; i++) {
      const kx = startX + (i * kw);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(kx, 300, kw - 4, kh);
      ctx.strokeStyle = '#222';
      ctx.lineWidth = 2;
      ctx.strokeRect(kx, 300, kw - 4, kh);
    }

    // Black keys
    const blackKeyIndexes = [0, 1, 3, 4, 5, 7, 8, 10, 11, 12, 14];
    blackKeyIndexes.forEach(index => {
      const kx = startX + (index * kw) + 33;
      ctx.fillStyle = '#111111';
      ctx.fillRect(kx, 300, 30, 150);
    });

    // Highlight key scale progression notes
    const activeKey = Math.floor(animTime * 1.5) % 8; // 8 notes C D E F G A B C
    const majorScaleIndices = [0, 1, 2, 3, 4, 5, 6, 7]; // white key offsets
    
    const highlightX = startX + (majorScaleIndices[activeKey] * kw) + 23;
    ctx.fillStyle = '#e50914';
    ctx.beginPath(); ctx.arc(highlightX, 500, 10, 0, Math.PI*2); ctx.fill();
  }
}

// 11. Generic Whiteboard fallback
function drawGenericAnimation() {
  ctx.fillStyle = '#fff';
  ctx.font = 'italic bold 28px serif';
  ctx.textAlign = 'center';
  ctx.fillText('Educational Whiteboard Slideshow', 640, 320);
  ctx.font = '16px monospace';
  ctx.fillStyle = '#9e9e9e';
  ctx.fillText('Synthesizing dynamic graphs and lecture topics...', 640, 370);
  
  // Rotating gear drawing
  const gearX = 640, gearY = 480;
  const teeth = 8;
  const radius = 40;
  
  ctx.strokeStyle = '#e50914';
  ctx.lineWidth = 3.5;
  ctx.save();
  ctx.translate(gearX, gearY);
  ctx.rotate(animTime * 1.5);
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const angle = (i / teeth) * Math.PI * 2;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    ctx.lineTo(Math.cos(angle) * (radius+12), Math.sin(angle) * (radius+12));
    ctx.lineTo(Math.cos(angle + 0.3) * (radius+12), Math.sin(angle + 0.3) * (radius+12));
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function varColorText() {
  return '#ffffff';
}

/* ==========================================================================
   Like / Dislike & Subscriptions logic
   ========================================================================== */

function setupLikesActions(videoId) {
  const likeBtn = document.getElementById('like-btn');
  const dislikeBtn = document.getElementById('dislike-btn');
  const likeCountEl = document.getElementById('like-count');
  const dislikeCountEl = document.getElementById('dislike-count');
  
  // Mock base counts based on videoId to keep it realistic
  const baseLikes = (parseInt(videoId) * 17) % 150 + 12;
  const baseDislikes = (parseInt(videoId) * 3) % 12;

  let state = getLikesState();
  let userAction = state[videoId] || null; // 'like', 'dislike', or null

  const renderLikes = () => {
    likeCountEl.textContent = baseLikes + (userAction === 'like' ? 1 : 0);
    dislikeCountEl.textContent = baseDislikes + (userAction === 'dislike' ? 1 : 0);

    if (userAction === 'like') {
      likeBtn.classList.add('active');
      dislikeBtn.classList.remove('active');
    } else if (userAction === 'dislike') {
      dislikeBtn.classList.add('active');
      likeBtn.classList.remove('active');
    } else {
      likeBtn.classList.remove('active');
      dislikeBtn.classList.remove('active');
    }
  };

  likeBtn.onclick = () => {
    if (userAction === 'like') {
      userAction = null;
    } else {
      userAction = 'like';
    }
    state[videoId] = userAction;
    saveLikesState(state);
    renderLikes();
  };

  dislikeBtn.onclick = () => {
    if (userAction === 'dislike') {
      userAction = null;
    } else {
      userAction = 'dislike';
    }
    state[videoId] = userAction;
    saveLikesState(state);
    renderLikes();
  };

  document.getElementById('share-btn').onclick = () => {
    const shareUrl = window.location.href + `&play=${videoId}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      alert('Video link copied to clipboard!');
    }).catch(() => {
      alert(`Share link: ${shareUrl}`);
    });
  };

  const downloadBtn = document.getElementById('download-btn');
  downloadBtn.onclick = async () => {
    // Check if user is logged in
    const user = getUser();
    if (!user) {
      const modal = document.getElementById('download-prompt-modal');
      if (modal) {
        modal.classList.add('active');
      } else {
        if (confirm('Please sign up to create downloadspace for this device and proceed with downloading. Sign up now?')) {
          window.location.href = 'signup.html';
        }
      }
      return;
    }

    // 1. Log the download event to database
    try {
      await apiFetch(`/videos/${videoId}/download`, { method: 'POST' });
    } catch (_) {}

    // 2. Trigger appropriate download
    const canvas = document.getElementById('edu-canvas');
    if (canvas && canvas.style.display !== 'none') {
      // Whitesboard slide download
      const imgUrl = canvas.toDataURL("image/png");
      const link = document.createElement('a');
      link.href = imgUrl;
      const cleanTitle = (document.getElementById('video-title').textContent || 'whiteboard').replace(/[^a-z0-9]/gi, '_').toLowerCase();
      link.download = `${cleanTitle}_whiteboard_notes.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      // Video URL download
      const player = document.getElementById('player');
      if (player && player.src) {
        const link = document.createElement('a');
        link.href = player.src;
        link.target = '_blank';
        const cleanTitle = (document.getElementById('video-title').textContent || 'video').replace(/[^a-z0-9]/gi, '_').toLowerCase();
        link.download = `${cleanTitle}.mp4`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        alert('No active video source found to download.');
      }
    }
  };

  renderLikes();
}

function setupSubscriptionAction() {
  const subBtn = document.getElementById('subscribe-btn');
  const subCountEl = document.getElementById('subscriber-count');
  
  // Mock base subscriber counts based on instructor name
  const nameSum = currentInstructor.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const baseSubs = (nameSum % 900) + 124; // e.g. 248K

  let state = getSubscribersState();
  let isSubscribed = state[currentInstructor] || false;

  const renderSubscription = () => {
    const formattedSubs = baseSubs + (isSubscribed ? 1 : 0);
    subCountEl.textContent = `${formattedSubs}K subscribers`;

    if (isSubscribed) {
      subBtn.textContent = 'Subscribed';
      subBtn.classList.add('subscribed');
    } else {
      subBtn.textContent = 'Subscribe';
      subBtn.classList.remove('subscribed');
    }
  };

  subBtn.onclick = () => {
    isSubscribed = !isSubscribed;
    state[currentInstructor] = isSubscribed;
    saveSubscribersState(state);
    renderSubscription();
  };

  renderSubscription();
}

async function loadComments(videoId) {
  const list = document.getElementById('comment-list');
  list.innerHTML = 'Loading comments...';
  try {
    const comments = await apiFetch(`/comments/video/${videoId}`);
    const currentUser = getUser();
    list.innerHTML = comments.length
      ? comments.map(c => {
          const isOwner = currentUser && String(currentUser.id) === String(c.user_id);
          return `
            <div class="comment">
              <div class="comment-header" style="display: flex; justify-content: space-between; align-items: center;">
                <div>
                  <span class="author">${escapeHtml(c.user_name)}</span>
                  <span class="time">${new Date(c.created_at).toLocaleString()}</span>
                </div>
                ${isOwner ? `<button class="delete-comment-btn" data-comment-id="${c.id}" style="background: none; border: none; color: var(--muted); font-size: 0.8rem; cursor: pointer; padding: 2px 6px; border-radius: 4px; transition: all 0.2s;">🗑️ Delete</button>` : ''}
              </div>
              <p>${escapeHtml(c.content)}</p>
            </div>
          `;
        }).join('')
      : '<p style="color: var(--muted); font-size: 0.9rem; margin-top: 10px;">No comments yet. Be the first to start the discussion!</p>';

    list.querySelectorAll('.delete-comment-btn').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Are you sure you want to delete this comment?')) return;
        try {
          await apiFetch(`/comments/${btn.dataset.commentId}`, { method: 'DELETE' });
          loadComments(videoId);
        } catch (err) {
          alert(`Failed to delete comment: ${err.message}`);
        }
      };
    });
  } catch (err) {
    list.innerHTML = '<p class="msg error">Failed to load comments.</p>';
  }
}

document.getElementById('comment-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!getUser()) {
    alert('Please log in to add a comment.');
    window.location.href = 'login.html';
    return;
  }
  const input = document.getElementById('comment-input');
  try {
    await apiFetch('/comments', {
      method: 'POST',
      body: JSON.stringify({ video_id: currentVideoId, content: input.value.trim() })
    });
    input.value = '';
    loadComments(currentVideoId);
  } catch (err) {
    alert(err.message);
  }
});

// Setup autoplay & default speed listeners for HTML5 video player
const playerEl = document.getElementById('player');
if (playerEl) {
  playerEl.addEventListener('ended', () => {
    const autoplayEnabled = localStorage.getItem('studysphere_setting_autoplay') !== 'false';
    if (autoplayEnabled) {
      playNextVideo();
    } else {
      playerEl.currentTime = 0;
      playerEl.play().catch(() => {});
    }
  });

  playerEl.addEventListener('loadedmetadata', () => {
    const defaultSpeed = parseFloat(localStorage.getItem('studysphere_setting_speed')) || 1.0;
    playerEl.playbackRate = defaultSpeed;
  });
}

function playNextVideo() {
  if (currentVideoId === null) return;
  const currentIndex = allVideos.findIndex(v => v.id == currentVideoId);
  if (currentIndex !== -1 && currentIndex + 1 < allVideos.length) {
    const nextVideo = allVideos[currentIndex + 1];
    selectVideo(nextVideo.id);
  }
}

// Initialize download sign up prompt close listeners
const closePromptBtn = document.getElementById('close-download-prompt-btn');
const promptModal = document.getElementById('download-prompt-modal');
if (closePromptBtn && promptModal) {
  closePromptBtn.onclick = () => {
    promptModal.classList.remove('active');
  };
  promptModal.onclick = (e) => {
    if (e.target === promptModal) {
      promptModal.classList.remove('active');
    }
  };
}

loadCourse();
