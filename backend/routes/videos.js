const express = require('express');
const pool = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

// POST /api/videos/upload - instructor uploads video + optional thumbnail to S3
router.post(
  '/upload',
  requireAuth,
  requireRole('instructor'),
  upload.fields([{ name: 'video', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }]),
  async (req, res) => {
    try {
      const { course_id, title, description, duration_sec } = req.body;
      if (!course_id || !title || !req.files?.video) {
        return res.status(400).json({ error: 'course_id, title, and video file are required' });
      }

      const videoUrl = req.files.video[0].location; // S3 object URL
      const thumbnailUrl = req.files.thumbnail ? req.files.thumbnail[0].location : null;

      const result = await pool.query(
        `INSERT INTO videos (course_id, title, description, video_url, thumbnail_url, duration_sec, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [course_id, title, description, videoUrl, thumbnailUrl, duration_sec || null, req.user.id]
      );

      res.status(201).json(result.rows[0]);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Video upload failed' });
    }
  }
);

// GET /api/videos/my-uploads - list all videos uploaded by current logged-in instructor
router.get('/my-uploads', requireAuth, requireRole('instructor'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT v.*, c.title AS course_title,
              COALESCE((SELECT COUNT(*) FROM downloads d WHERE d.video_id = v.id), 0) AS download_count
       FROM videos v JOIN courses c ON v.course_id = c.id
       WHERE v.uploaded_by = $1
       ORDER BY v.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching instructor uploads:', err);
    res.status(500).json({ error: 'Failed to fetch uploads' });
  }
});

// GET /api/videos/:id - fetch single video, increment view count
router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'UPDATE videos SET view_count = view_count + 1 WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Video not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch video' });
  }
});

// PUT /api/videos/:id - update metadata (uploader only)
router.put('/:id', requireAuth, requireRole('instructor'), async (req, res) => {
  try {
    const { title, description } = req.body;
    const check = await pool.query('SELECT uploaded_by FROM videos WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Video not found' });
    if (check.rows[0].uploaded_by !== req.user.id) {
      return res.status(403).json({ error: 'Not your video' });
    }

    const result = await pool.query(
      'UPDATE videos SET title = $1, description = $2 WHERE id = $3 RETURNING *',
      [title, description, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update video' });
  }
});

// DELETE /api/videos/:id - delete (uploader only). Note: does not delete the S3 object;
// add an S3 DeleteObjectCommand call here if you want full cleanup.
router.delete('/:id', requireAuth, requireRole('instructor'), async (req, res) => {
  try {
    const check = await pool.query('SELECT uploaded_by FROM videos WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Video not found' });
    if (check.rows[0].uploaded_by !== req.user.id) {
      return res.status(403).json({ error: 'Not your video' });
    }

    await pool.query('DELETE FROM videos WHERE id = $1', [req.params.id]);
    res.json({ message: 'Video deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete video' });
  }
});

// POST /api/videos/:id/watched - mark watched for progress tracking
router.post('/:id/watched', requireAuth, async (req, res) => {
  try {
    await pool.query(
      `INSERT INTO watch_progress (user_id, video_id, watched)
       VALUES ($1, $2, TRUE)
       ON CONFLICT (user_id, video_id) DO UPDATE SET watched = TRUE, updated_at = NOW()`,
      [req.user.id, req.params.id]
    );
    res.json({ message: 'Progress saved' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save progress' });
  }
});

// POST /api/videos/:id/download - log video downloads to the database (tracks guests or logged-in users)
router.post('/:id/download', async (req, res) => {
  try {
    const videoId = req.params.id;
    let userId = null;

    // Optional authentication check
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const jwt = require('jsonwebtoken');
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret-key-studysphere');
        userId = decoded.id;
      } catch (_) { /* Ignore invalid tokens, treat as guest */ }
    }

    await pool.query(
      `INSERT INTO downloads (user_id, video_id) VALUES ($1, $2)`,
      [userId, videoId]
    );

    res.json({ success: true, message: 'Download logged successfully' });
  } catch (err) {
    console.error('Error logging download:', err);
    res.status(500).json({ error: 'Failed to log download' });
  }
});

module.exports = router;
