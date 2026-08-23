const express = require('express');
const pool = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// GET /api/courses - list all courses (with optional subject search)
router.get('/', async (req, res) => {
  try {
    const { subject } = req.query;
    let query = `SELECT c.*, u.name AS instructor_name
                 FROM courses c JOIN users u ON c.instructor_id = u.id`;
    const params = [];

    if (subject) {
      query += ' WHERE c.subject ILIKE $1';
      params.push(`%${subject}%`);
    }
    query += ' ORDER BY c.created_at DESC';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch courses' });
  }
});

// GET /api/courses/:id - single course with its videos
router.get('/:id', async (req, res) => {
  try {
    const course = await pool.query(
      `SELECT c.*, u.name AS instructor_name
       FROM courses c
       JOIN users u ON c.instructor_id = u.id
       WHERE c.id = $1`,
      [req.params.id]
    );
    if (course.rows.length === 0) return res.status(404).json({ error: 'Course not found' });

    const videos = await pool.query(
      'SELECT * FROM videos WHERE course_id = $1 ORDER BY created_at DESC',
      [req.params.id]
    );
    res.json({ ...course.rows[0], videos: videos.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch course' });
  }
});

// POST /api/courses - create (instructor only)
router.post('/', requireAuth, requireRole('instructor'), async (req, res) => {
  try {
    const { title, description, subject } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required' });

    const result = await pool.query(
      `INSERT INTO courses (title, description, subject, instructor_id)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [title, description, subject, req.user.id]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create course' });
  }
});

// PUT /api/courses/:id - update (owner instructor only)
router.put('/:id', requireAuth, requireRole('instructor'), async (req, res) => {
  try {
    const { title, description, subject } = req.body;
    const check = await pool.query('SELECT instructor_id FROM courses WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Course not found' });
    if (check.rows[0].instructor_id !== req.user.id) {
      return res.status(403).json({ error: 'Not your course' });
    }

    const result = await pool.query(
      `UPDATE courses SET title = $1, description = $2, subject = $3 WHERE id = $4 RETURNING *`,
      [title, description, subject, req.params.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update course' });
  }
});

// DELETE /api/courses/:id - delete (owner instructor only)
router.delete('/:id', requireAuth, requireRole('instructor'), async (req, res) => {
  try {
    const check = await pool.query('SELECT instructor_id FROM courses WHERE id = $1', [req.params.id]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Course not found' });
    if (check.rows[0].instructor_id !== req.user.id) {
      return res.status(403).json({ error: 'Not your course' });
    }

    await pool.query('DELETE FROM courses WHERE id = $1', [req.params.id]);
    res.json({ message: 'Course deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete course' });
  }
});

module.exports = router;
