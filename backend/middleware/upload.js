const multer = require('multer');
const cloudinary = require('../config/cloudinary');
const formats = ['jpg', 'jpeg', 'png', 'webp'];

const storage = {
  _handleFile(req, file, done) {
    const upload = cloudinary.uploader.upload_stream({
      folder: 'oxstore/products', resource_type: 'image', allowed_formats: formats
    }, (err, result) => {
      if (err) return done(err);
      done(null, {path: result.secure_url, filename: result.public_id, size: result.bytes});
    });
    file.stream.on('error', error => upload.destroy(error));
    file.stream.pipe(upload);
  },
  _removeFile(req, file, done) {
    cloudinary.uploader.destroy(file.filename).then(() => done(null), done);
  }
};

module.exports = multer({storage, limits:{fileSize:5*1024*1024, files:6, fields:24, fieldSize:16384},
  fileFilter(req,file,done) {
    if (['image/jpeg','image/png','image/webp'].includes(file.mimetype)) return done(null,true);
    done(Object.assign(new Error('Unsupported image format'), {status:415}));
  }
});
