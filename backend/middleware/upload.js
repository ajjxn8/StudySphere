const multer = require('multer');
const multerS3 = require('multer-s3');
const { S3Client } = require('@aws-sdk/client-s3');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

function fileFilter(req, file, cb) {
  const allowed = ['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg', 'image/png'];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Unsupported file type'), false);
  }
}

let upload;
const useS3 = process.env.S3_BUCKET_NAME && 
              process.env.S3_BUCKET_NAME.trim() !== '' && 
              !process.env.S3_BUCKET_NAME.includes('studysphere-media-bucket');

if (useS3) {
  console.log('Using Amazon S3 for file uploads inside S3 bucket:', process.env.S3_BUCKET_NAME);
  const s3 = new S3Client({ region: process.env.AWS_REGION });
  
  upload = multer({
    storage: multerS3({
      s3,
      bucket: process.env.S3_BUCKET_NAME,
      contentType: multerS3.AUTO_CONTENT_TYPE,
      key: (req, file, cb) => {
        const folder = file.mimetype.startsWith('video') ? 'videos' : 'thumbnails';
        const filename = `${folder}/${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`;
        cb(null, filename);
      }
    }),
    fileFilter,
    limits: { fileSize: 500 * 1024 * 1024 }
  });
} else {
  console.log('S3_BUCKET_NAME is not configured. Falling back to local disk storage in frontend/uploads/');
  
  const uploadDir = path.join(__dirname, '../../frontend/uploads');
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const diskStorage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const folder = file.mimetype.startsWith('video') ? 'videos' : 'thumbnails';
      const filename = `${folder}-${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`;
      cb(null, filename);
    }
  });

  // Wrap diskStorage to provide standard "location" property compatible with multer-s3
  const wrappedDiskStorage = {
    _handleFile(req, file, cb) {
      diskStorage._handleFile(req, file, (err, info) => {
        if (err) return cb(err);
        info.location = `/uploads/${info.filename}`;
        cb(null, info);
      });
    },
    _removeFile(req, file, cb) {
      diskStorage._removeFile(req, file, cb);
    }
  };

  upload = multer({
    storage: wrappedDiskStorage,
    fileFilter,
    limits: { fileSize: 500 * 1024 * 1024 }
  });
}

module.exports = upload;
