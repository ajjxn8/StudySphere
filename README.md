# StudySphere — CSBC 252 Capstone Project

A micro-learning video platform (YouTube-style, education-focused). Instructors upload
short course videos; learners browse by subject, watch, comment, and track progress.

**Stack:** HTML/CSS/JavaScript (frontend) · Node.js/Express (backend) · PostgreSQL on
Amazon RDS (database) · Amazon S3 (video/thumbnail storage) · JWT (auth) · AWS EC2 (hosting)

---

## 1. Local Setup

```bash
cd backend
cp .env.example .env      # fill in real values
npm install
psql -h <rds-endpoint> -U <user> -d studysphere -f schema.sql   # create tables
npm run dev                # starts on http://localhost:3000
```

The frontend is plain static HTML/CSS/JS served directly by Express from `/frontend`,
so there's no separate build step — just open `http://localhost:3000`.

---

## 2. AWS Deployment Steps (maps to the grading rubric)

### IAM (Required)
1. Create an IAM Role (not a user with hardcoded keys) named `StudySphereEC2Role` with:
   - `AmazonS3FullAccess` scoped down to just your bucket (write a custom least-privilege
     policy: `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `arn:aws:s3:::studysphere-media-bucket/*`)
   - `CloudWatchAgentServerPolicy`
2. Attach this role to your EC2 instance at launch (Instance Settings > IAM Role).
   This means your app never needs `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` in `.env`
   on production — the SDK picks up credentials automatically from the instance role.

### Amazon EC2 (Required)
1. Launch a `t2.micro` (Free Tier) Amazon Linux 2023 or Ubuntu instance.
2. Attach the `StudySphereEC2Role` IAM role above.
3. SSH in, install Node.js, clone your repo, `npm install`, set `.env` (DB/S3 values only —
   no AWS keys needed), then run with a process manager: `npm install -g pm2 && pm2 start server.js`.

### Security Groups (Required)
Create a Security Group with:
- Inbound: TCP 22 (SSH) from **your IP only**, TCP 80/443 (HTTP/HTTPS) from `0.0.0.0/0`
- Outbound: allow all (default)
Create a **separate** Security Group for RDS that only allows TCP 5432 inbound from your
EC2 instance's Security Group (not the whole internet).

### Amazon RDS (Required)
1. Create a PostgreSQL RDS instance (`db.t3.micro`, Free Tier eligible).
2. Set the DB Security Group as described above.
3. Run `schema.sql` against it to create the tables (see ERD below).
4. Put the endpoint, username, and password into your EC2 `.env` file — never commit them.

### Amazon S3 (Required — files are uploaded)
1. Create a bucket, e.g. `studysphere-media-bucket`.
2. Block all public access at the bucket level; instead, either:
   - Use signed URLs for playback, or
   - Enable public read only on the specific `videos/*` and `thumbnails/*` prefixes via
     a bucket policy, if you want simple `<video src>` playback for the demo.
3. Confirm uploads never touch EC2 local disk — `multer-s3` in `middleware/upload.js`
   streams directly to S3.

### CloudWatch (Required)
1. Install the CloudWatch Agent on your EC2 instance to ship CPU/memory/disk metrics
   and application logs (`pm2 logs` output).
2. Create a simple CloudWatch Dashboard with EC2 CPUUtilization and a log group for
   your app's stdout/stderr — this is what goes in your Deployment Proof Portfolio.

### Application Load Balancer (Optional — bonus marks)
1. Launch a second EC2 instance identical to the first (same AMI/setup).
2. Create a Target Group with both instances, health check path `/api/health`.
3. Create an ALB listening on port 80/443, forwarding to the Target Group.
4. This gives you the highly-available 3-tier architecture shown in the capstone guide.

---

## 3. Entity-Relationship Diagram (for your System Design Document)

```
users (id, name, email, password_hash, role, created_at)
  └──< courses (id, title, description, subject, instructor_id → users.id, created_at)
         └──< videos (id, course_id → courses.id, title, description, video_url,
                       thumbnail_url, duration_sec, view_count, uploaded_by → users.id)
                └──< comments (id, video_id → videos.id, user_id → users.id, content)
                └──< watch_progress (id, user_id → users.id, video_id → videos.id, watched)
```

See `backend/schema.sql` for the full SQL definition.

---

## 4. API Endpoints Summary

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | /api/auth/signup | – | Create account |
| POST | /api/auth/login | – | Get JWT |
| GET | /api/courses | – | List/search courses |
| GET | /api/courses/:id | – | Course + its videos |
| POST | /api/courses | Instructor | Create course |
| PUT/DELETE | /api/courses/:id | Instructor (owner) | Update/delete course |
| POST | /api/videos/upload | Instructor | Upload video+thumbnail to S3 |
| GET | /api/videos/:id | – | Get video, increments views |
| POST | /api/videos/:id/watched | Learner | Mark watched |
| GET/POST/DELETE | /api/comments... | Auth for write | Comments |
| GET | /api/health | – | Health check (for CloudWatch/ALB) |

---

## 5. Suggested Group Role Split

1. **Cloud Architect** — IAM, EC2, Security Groups, ALB
2. **Backend Developer** — `backend/routes/*`, S3 integration
3. **Database Administrator** — `schema.sql`, RDS setup, ERD
4. **Frontend Developer** — `frontend/*`
5. **QA Specialist** — testing, CloudWatch dashboards, deployment verification
6. **Docs/PM Lead** — proposal, final report, video presentation
