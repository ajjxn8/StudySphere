const fs = require('fs');
const path = require('path');
const https = require('https');
const bcrypt = require('bcryptjs');
const pool = require('./config/db');

// Paths to copy generated images from
const thumbs = {
  cloud: `C:\\Users\\user\\.gemini\\antigravity-ide\\brain\\e7a971a6-f9d9-43a3-8f10-8d9e3187d5c1\\cloud_computing_thumb_1786829884334.png`,
  bio: `C:\\Users\\user\\.gemini\\antigravity-ide\\brain\\e7a971a6-f9d9-43a3-8f10-8d9e3187d5c1\\biology_thumb_1786829899750.png`,
  physics: `C:\\Users\\user\\.gemini\\antigravity-ide\\brain\\e7a971a6-f9d9-43a3-8f10-8d9e3187d5c1\\physics_thumb_1786830787780.png`,
  finance: `C:\\Users\\user\\.gemini\\antigravity-ide\\brain\\e7a971a6-f9d9-43a3-8f10-8d9e3187d5c1\\finance_econ_thumb_1786831306061.png`,
  art_music: `C:\\Users\\user\\.gemini\\antigravity-ide\\brain\\e7a971a6-f9d9-43a3-8f10-8d9e3187d5c1\\art_music_thumb_1786831320499.png`,
  history_lit: `C:\\Users\\user\\.gemini\\antigravity-ide\\brain\\e7a971a6-f9d9-43a3-8f10-8d9e3187d5c1\\history_lit_thumb_1786831336837.png`
};

const uploadDir = path.join(__dirname, '../frontend/uploads');

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    if (fs.existsSync(dest)) {
      resolve();
      return;
    }
    console.log(`Downloading ${url} -> ${dest}`);
    const file = fs.createWriteStream(dest);
    https.get(url, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download: ${response.statusCode}`));
        return;
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close(resolve);
      });
    }).on('error', (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

async function seed() {
  try {
    // 1. Create upload directories
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    // 2. Copy the generated thumbnails
    for (const [key, srcPath] of Object.entries(thumbs)) {
      const destPath = path.join(uploadDir, `${key}_thumb.png`);
      if (fs.existsSync(srcPath)) {
        fs.copyFileSync(srcPath, destPath);
        console.log(`Copied ${key} thumbnail.`);
      } else {
        console.warn(`Source ${key} thumbnail not found at:`, srcPath);
      }
    }

    // 3. Download sample videos if they don't exist yet
    const video1 = path.join(uploadDir, 'video_bbb.mp4');
    const video2 = path.join(uploadDir, 'video_movie.mp4');

    await downloadFile('https://www.w3schools.com/html/mov_bbb.mp4', video1);
    await downloadFile('https://www.w3schools.com/html/movie.mp4', video2);

    console.log('Sample video assets ready.');

    // 4. Seed Database
    console.log('Clearing existing data...');
    await pool.query('DELETE FROM watch_progress');
    await pool.query('DELETE FROM comments');
    await pool.query('DELETE FROM videos');
    await pool.query('DELETE FROM courses');
    await pool.query('DELETE FROM users');

    const passwordHash = await bcrypt.hash('password123', 10);

    console.log('Inserting instructors and students...');
    const instructors = [];
    const instNames = ['Dr. Angela Yu', 'Prof. Richard Feynman', 'Dr. Donald Knuth', 'Prof. Adam Smith', 'Prof. Mary Shelley', 'Jane Doe'];
    for (const name of instNames) {
      const email = `${name.toLowerCase().replace(/\s/g, '').replace(/\./g, '')}@studysphere.edu`;
      const res = await pool.query(
        `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name`,
        [name, email, passwordHash, 'instructor']
      );
      instructors.push(res.rows[0]);
    }

    const students = [];
    const studNames = ['Alice Smith', 'Bob Jones', 'Charlie Brown', 'Diana Prince'];
    for (const name of studNames) {
      const email = `${name.toLowerCase().replace(/\s/g, '')}@student.edu`;
      const res = await pool.query(
        `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name`,
        [name, email, passwordHash, 'learner']
      );
      students.push(res.rows[0]);
    }

    console.log('Inserting courses...');
    const courseSeeds = [
      {
        title: 'Introduction to Cloud Computing',
        description: 'Learn the fundamentals of AWS, EC2, S3, RDS, IAM roles and serverless deployment strategies.',
        subject: 'Cloud Computing',
        instIndex: 0,
        thumb: '/uploads/cloud_thumb.png',
        videos: [
          { title: 'AWS Core Services Explained', desc: 'Detailed walkthrough of EC2 instances, S3 buckets, and RDS databases.', dur: 600, vid: '/uploads/video_bbb.mp4' },
          { title: 'Introduction to Serverless architectures', desc: 'Understanding AWS Lambda, API Gateway, and event-driven computing.', dur: 480, vid: '/uploads/video_movie.mp4' },
          { title: 'Managing Cloud Databases (RDS)', desc: 'How to scale and secure database endpoints.', dur: 520, vid: '/uploads/video_bbb.mp4' }
        ]
      },
      {
        title: 'General Biology & Genetics',
        description: 'An introductory guide to celular anatomy, Mendelian genetics, DNA replication and evolutionary theory.',
        subject: 'Biology',
        instIndex: 0,
        thumb: '/uploads/bio_thumb.png',
        videos: [
          { title: 'Understanding DNA Replication', desc: 'How helicase and DNA polymerase replicate genetic sequences.', dur: 450, vid: '/uploads/video_movie.mp4' },
          { title: 'Cell Division: Mitosis vs. Meiosis', desc: 'Comparing cell growth and reproductive divisions.', dur: 510, vid: '/uploads/video_bbb.mp4' },
          { title: 'Introduction to Photosynthesis', desc: 'How plant chloroplasts turn sunlight into chemical energy.', dur: 380, vid: '/uploads/video_movie.mp4' }
        ]
      },
      {
        title: 'Introductory Quantum Mechanics',
        description: 'Deep dive into wave-particle duality, the Schrodinger equation, atomic orbits, and spin states.',
        subject: 'Physics',
        instIndex: 1,
        thumb: '/uploads/physics_thumb.png',
        videos: [
          { title: 'Wave-Particle Duality Basics', desc: 'The famous double-slit experiment explained simply.', dur: 720, vid: '/uploads/video_movie.mp4' },
          { title: 'Understanding the Schrödinger Equation', desc: 'The foundational equation describing quantum states.', dur: 900, vid: '/uploads/video_bbb.mp4' }
        ]
      },
      {
        title: 'Python Programming & Core Algorithms',
        description: 'Learn computational thinking using Python. Covers lists, loops, OOP, sorting, and big-O complexity.',
        subject: 'Computer Science',
        instIndex: 2,
        thumb: '/uploads/cloud_thumb.png',
        videos: [
          { title: 'Variables, Loops, and Functions in Python', desc: 'Starting your programming journey with core syntax.', dur: 320, vid: '/uploads/video_bbb.mp4' },
          { title: 'Understanding Big O Notation', desc: 'Analysing algorithmic efficiency and time complexity.', dur: 410, vid: '/uploads/video_movie.mp4' },
          { title: 'Recursion Explained with Examples', desc: 'How functions call themselves to solve problems.', dur: 290, vid: '/uploads/video_bbb.mp4' }
        ]
      },
      {
        title: 'Calculus I: Limits and Derivatives',
        description: 'Master rate of change! Covers limits, rules of differentiation, derivatives, and optimizations.',
        subject: 'Mathematics',
        instIndex: 2,
        thumb: '/uploads/physics_thumb.png',
        videos: [
          { title: 'The Intuitive Concept of a Limit', desc: 'What happens as variables approach infinity.', dur: 350, vid: '/uploads/video_movie.mp4' },
          { title: 'Rules of Differentiation', desc: 'Power, Product, and Chain rules explained.', dur: 440, vid: '/uploads/video_bbb.mp4' }
        ]
      },
      {
        title: 'Introduction to Financial Accounting',
        description: 'Learn the language of business. Covers accounting cycle, balance sheets, income statements, and cash flows.',
        subject: 'Finance',
        instIndex: 3,
        thumb: '/uploads/finance_thumb.png',
        videos: [
          { title: 'The Accounting Equation', desc: 'Assets = Liabilities + Equity core formula.', dur: 300, vid: '/uploads/video_bbb.mp4' },
          { title: 'Understanding Balance Sheets vs. Income Statements', desc: 'Key financial statements you must know.', dur: 420, vid: '/uploads/video_movie.mp4' }
        ]
      },
      {
        title: 'Organic Chemistry Basics',
        description: 'Understand molecular mechanisms. Covers functional groups, stereochemistry, and substitution reactions.',
        subject: 'Chemistry',
        instIndex: 1,
        thumb: '/uploads/bio_thumb.png',
        videos: [
          { title: 'Introduction to Carbon Hybridization', desc: 'sp3, sp2, and sp carbon bonds.', dur: 390, vid: '/uploads/video_movie.mp4' },
          { title: 'Nucleophilic Substitution Reactions', desc: 'Differences between SN1 and SN2 pathways.', dur: 480, vid: '/uploads/video_bbb.mp4' }
        ]
      },
      {
        title: 'Modern World History: WWI to Present',
        description: 'Explore the events that shaped our modern world. WWI, WWII, the Cold War, and globalization.',
        subject: 'History',
        instIndex: 4,
        thumb: '/uploads/history_lit_thumb.png',
        videos: [
          { title: 'Causes and Catalysts of World War I', desc: 'Alliances, nationalism, and spark events in 1914.', dur: 610, vid: '/uploads/video_bbb.mp4' },
          { title: 'The Rise and Fall of the Cold War', desc: 'Bipolar geopolitical tensions between 1945 and 1991.', dur: 580, vid: '/uploads/video_movie.mp4' }
        ]
      },
      {
        title: 'Introduction to Psychology',
        description: 'An overview of human behavior, cognitive development, conditioning, and personality types.',
        subject: 'Psychology',
        instIndex: 5,
        thumb: '/uploads/history_lit_thumb.png',
        videos: [
          { title: 'Nature vs. Nurture', desc: 'Genetic factors versus environment in shaping behavior.', dur: 280, vid: '/uploads/video_movie.mp4' },
          { title: 'Pavlovian Classical Conditioning', desc: 'How stimuli and response pairing works.', dur: 340, vid: '/uploads/video_bbb.mp4' }
        ]
      },
      {
        title: 'Astronomy: Exploring the Solar System',
        description: 'Explore our cosmos. Planatery formation, stellar evolution, black holes, and the expanding universe.',
        subject: 'Astronomy',
        instIndex: 1,
        thumb: '/uploads/physics_thumb.png',
        videos: [
          { title: 'Formation and Evolution of the Solar System', desc: 'From nebula gas cloud to the modern planetary system.', dur: 460, vid: '/uploads/video_bbb.mp4' },
          { title: 'Life Cycle of Stars', desc: 'Protostars, supernovas, and black holes.', dur: 540, vid: '/uploads/video_movie.mp4' }
        ]
      },
      {
        title: 'Creative Writing: Story Structure',
        description: 'Learn to write compelling fiction. Developing character arcs, show don’t tell, and plotting.',
        subject: 'Literature',
        instIndex: 4,
        thumb: '/uploads/history_lit_thumb.png',
        videos: [
          { title: 'The Hero’s Journey Story Arc', desc: 'Using Campbell’s monomyth to structure your novel.', dur: 320, vid: '/uploads/video_movie.mp4' },
          { title: 'Show, Don’t Tell in Prose', desc: 'How to write descriptive sensory details.', dur: 270, vid: '/uploads/video_bbb.mp4' }
        ]
      },
      {
        title: 'Introduction to Graphic Design',
        description: 'Core concepts of design: grid layouts, color harmony, visual hierarchy, and typesetting.',
        subject: 'Art & Design',
        instIndex: 5,
        thumb: '/uploads/art_music_thumb.png',
        videos: [
          { title: 'Fundamentals of Color Theory', desc: 'Complementary colors, HSL values, and emotional impact.', dur: 310, vid: '/uploads/video_bbb.mp4' },
          { title: 'Grid Systems and Layout Hierarchy', desc: 'Aligning design components for optimal readability.', dur: 360, vid: '/uploads/video_movie.mp4' }
        ]
      },
      {
        title: 'Music Theory for Beginners',
        description: 'Read sheet music, construct major/minor scales, understand key signatures, and build basic chords.',
        subject: 'Music',
        instIndex: 5,
        thumb: '/uploads/art_music_thumb.png',
        videos: [
          { title: 'Reading Sheet Music', desc: 'Understanding staff notes, clefs, and signatures.', dur: 290, vid: '/uploads/video_movie.mp4' },
          { title: 'Understanding Major & Minor Scales', desc: 'Tones, semitones, and scale intervals.', dur: 330, vid: '/uploads/video_bbb.mp4' }
        ]
      }
    ];

    console.log('Inserting courses and videos...');
    for (const cSeed of courseSeeds) {
      const inst = instructors[cSeed.instIndex];
      const cRes = await pool.query(
        `INSERT INTO courses (title, description, subject, instructor_id) VALUES ($1, $2, $3, $4) RETURNING id`,
        [cSeed.title, cSeed.description, cSeed.subject, inst.id]
      );
      const courseId = cRes.rows[0].id;

      for (const vSeed of cSeed.videos) {
        const vRes = await pool.query(
          `INSERT INTO videos (course_id, title, description, video_url, thumbnail_url, duration_sec, uploaded_by) 
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [courseId, vSeed.title, vSeed.desc, vSeed.vid, cSeed.thumb, vSeed.dur, inst.id]
        );
        const videoId = vRes.rows[0].id;

        // Insert a random comment
        const rStudent = students[Math.floor(Math.random() * students.length)];
        const commentsList = [
          'Brilliant lecture! Very easy to follow.',
          'Love the practical examples. Keep it up!',
          'Perfect explanation, helped me solve my assignment.',
          'Excellent pace and visuals. Thanks!'
        ];
        const content = commentsList[Math.floor(Math.random() * commentsList.length)];
        await pool.query(
          `INSERT INTO comments (video_id, user_id, content) VALUES ($1, $2, $3)`,
          [videoId, rStudent.id, content]
        );
      }
    }

    console.log('Database populated with world-class subjects successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Seeding error:', err);
    process.exit(1);
  }
}

seed();
