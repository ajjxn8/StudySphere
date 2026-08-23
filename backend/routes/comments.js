const express = require('express');
const pool = require('../config/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/comments/video/:videoId
router.get('/video/:videoId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.*, u.name AS user_name FROM comments c
       JOIN users u ON c.user_id = u.id
       WHERE c.video_id = $1 ORDER BY c.created_at ASC`,
      [req.params.videoId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch comments' });
  }
});

// POST /api/comments - add a comment (any logged-in user)
router.post('/', requireAuth, async (req, res) => {
  try {
    const { video_id, content } = req.body;
    if (!video_id || !content) {
      return res.status(400).json({ error: 'video_id and content are required' });
    }

    const result = await pool.query(
      `INSERT INTO comments (video_id, user_id, content) VALUES ($1, $2, $3) RETURNING *`,
      [video_id, req.user.id, content]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

// DELETE /api/comments/:id - author only
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const check = await pool.query('SELECT user_id FROM comments WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Comment not found' });
    if (check.rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'Not your comment' });
    }

    await pool.query('DELETE FROM comments WHERE id = $1', [req.params.id]);
    res.json({ message: 'Comment deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete comment' });
  }
});

module.exports = router;
