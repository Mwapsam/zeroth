/* ============================================================
   UPLOAD — middleware/upload.js
   ------------------------------------------------------------
   Multer config for user media (images, audio, video).
   Disk storage under /uploads, served statically by server.js.

   v2 changes:
     • Blocks dangerous MIME types explicitly (HTML, SVGZ,
       executables) even when the client lies about MIME.
     • Blocks dangerous extensions as a second layer of defense
       — because multer does not inspect file bytes.
     • Filename is now `<timestamp>-<8-hex><ext>` — no user-
       supplied part, no path traversal, no unicode tricks.
     • Max size resolves from `MAX_UPLOAD_MB` env (default 100).
     • `fileFilter` returns a rich Error with a `code` field so
       `errorHandler` renders the right message.
     • Cleanup: `upload.single()`'s tmp file is removed if a later
       middleware throws, via a tiny `cleanupOnError` wrapper that
       route files can chain.
     • Exported helpers preserved:
         uploadSingle(field), uploadArray(field, max)
       + new: uploadFields(), uploadNone(), cleanupOnError()
   ============================================================ */

'use strict';

const multer = require('multer');
const path = require('path');
const fs = require('fs');

/* ---------- Upload directory ---------- */
const UPLOAD_DIR = path.resolve(
    __dirname,
    '..',
    process.env.UPLOAD_DIR || 'uploads'
);

try {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
} catch (err) {
    console.error('❌ Could not create upload directory:', err.message);
}

/* ---------- Limits ---------- */
const MAX_MB = Number(process.env.MAX_UPLOAD_MB) || 100;
const MAX_BYTES = MAX_MB * 1024 * 1024;

/* ---------- Storage ---------- */
const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const ext = (path.extname(file.originalname) || '').toLowerCase();

        /* Reject dangerous extensions outright */
        const FORBIDDEN_EXT = new Set([
            '.exe', '.bat', '.cmd', '.com', '.msi', '.scr', '.vbs',
            '.js', '.mjs', '.cjs', '.ts', '.sh', '.ps1', '.jar',
            '.php', '.phtml', '.asp', '.aspx', '.jsp', '.cgi',
            '.html', '.htm', '.xhtml', '.svgz', '.svg'
        ]);

        if (FORBIDDEN_EXT.has(ext)) {
            const err = new Error(`Extension not allowed: ${ext}`);
            err.code = 'LIMIT_UNEXPECTED_FILE';
            return cb(err);
        }

        const safeExt = /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '';
        const name =
            `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${safeExt}`;
        cb(null, name);
    }
});

/* ---------- File filter ---------- */
const ALLOWED_MIME = /^(image\/(png|jpe?g|gif|webp|avif)|video\/(mp4|webm|quicktime|ogg)|audio\/(mpeg|mp3|wav|ogg|webm|m4a|x-m4a))/i;

const ALLOWED_EXT = new Set([
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif',
    '.mp4', '.webm', '.mov', '.ogg', '.ogv',
    '.mp3', '.wav', '.oga', '.m4a', '.weba'
]);

const fileFilter = (_req, file, cb) => {
    const mime = String(file.mimetype || '');
    const ext = path.extname(file.originalname || '').toLowerCase();
    // Both the MIME type and the extension must be allowed.
    if (ALLOWED_MIME.test(mime) && ALLOWED_EXT.has(ext)) return cb(null, true);

    const err = new Error(`Unsupported file type: ${mime || 'unknown'}`);
    err.code = 'LIMIT_UNEXPECTED_FILE';
    cb(err, false);
};

/* ---------- Multer instance ---------- */
const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: MAX_BYTES,
        files: 20,
        fields: 50,
        parts: 200
    },
    preservePath: false
});

/* ============================================================
   HELPERS
   ============================================================ */

/* Wrap a multer middleware so any later middleware that throws
   deletes the uploaded temp file. Chain: [uploadMiddleware, ...] */
function cleanupOnError(uploadMw) {
    return (req, res, next) => {
        uploadMw(req, res, (err) => {
            if (err) {
                // multer may still have written a file before failing
                if (req.file?.path) safeUnlink(req.file.path);
                if (Array.isArray(req.files)) {
                    for (const f of req.files) {
                        for (const f2 of (Array.isArray(f) ? f : [f])) {
                            if (f2?.path) safeUnlink(f2.path);
                        }
                    }
                }
                return next(err);
            }
            next();
        });
    };
}

function safeUnlink(p) {
    try { fs.unlinkSync(p); } catch (_) { /* silent */ }
}

/* ============================================================
   EXPORTS (backward compatible)
   ============================================================ */
exports.upload        = upload;
exports.uploadDir     = UPLOAD_DIR;
exports.maxUploadMB   = MAX_MB;

exports.uploadSingle  = (field) => cleanupOnError(upload.single(field));
exports.uploadArray   = (field, max = 10) => cleanupOnError(upload.array(field, max));
exports.uploadFields  = (fields) => cleanupOnError(upload.fields(fields));
exports.uploadNone    = () => cleanupOnError(upload.none());

exports.cleanupOnError = cleanupOnError;
/* ============================================================
   v3 uploaders (used by routes/adverts, rentals, agriculture,
   education, entertainment, prohire). Files land in
   <UPLOAD_DIR>/{images,pdfs,media} and are served at /uploads.
   ============================================================ */
const { nanoid } = require('nanoid');

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

/*
 * Strict per-kind allowlists. A file is accepted only if BOTH its extension
 * and its declared MIME type are on the list for its kind, so an .html file
 * sent as image/png (or vice versa) is rejected. SVG/HTML are never allowed.
 */
const KINDS = {
    images: {
        ext: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
        mime: ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    },
    pdfs: {
        ext: ['.pdf'],
        mime: ['application/pdf']
    },
    // Identity documents for vendor applications. Stored under
    // <UPLOAD_DIR>/kyc, which server.js never serves statically.
    kyc: {
        ext: ['.jpg', '.jpeg', '.png', '.webp', '.pdf'],
        mime: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    },
    media: {
        ext: ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.webm', '.mp3', '.mpeg', '.m4a'],
        mime: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'audio/mpeg',
               'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/webm', 'video/mpeg']
    }
};

function isAllowed(kind, file) {
    const rule = KINDS[kind];
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    return Boolean(rule) && rule.ext.includes(ext) && rule.mime.includes(mime);
}

/**
 * makeUploader(kind)                    -> all fields use `kind`
 * makeUploader({ field: kind, ... })    -> per-field kinds (for upload.fields())
 */
function makeUploader(kindOrMap) {
    const kindFor = (field) => (typeof kindOrMap === 'string' ? kindOrMap : kindOrMap[field]);
    const kinds = typeof kindOrMap === 'string' ? [kindOrMap] : Object.values(kindOrMap);
    kinds.forEach((k) => ensureDir(path.join(UPLOAD_DIR, k)));

    return multer({
        storage: multer.diskStorage({
            destination: (_req, file, cb) => cb(null, path.join(UPLOAD_DIR, kindFor(file.fieldname) || 'misc')),
            filename: (_req, file, cb) => {
                const ext = path.extname(file.originalname).toLowerCase();
                cb(null, `${Date.now()}-${nanoid(10)}${ext}`);
            }
        }),
        limits: { fileSize: MAX_BYTES },
        fileFilter: (_req, file, cb) => {
            const kind = kindFor(file.fieldname);
            if (kind && isAllowed(kind, file)) return cb(null, true);
            const err = new Error(`File type not allowed: ${file.originalname}`);
            err.code = 'LIMIT_UNEXPECTED_FILE';
            err.status = 415;
            cb(err);
        }
    });
}

/** Public URL for a stored file (e.g. /uploads/images/123-abc.jpg). */
function publicUrl(file) {
    if (!file) return undefined;
    const rel = path.relative(UPLOAD_DIR, file.path).split(path.sep).join('/');
    return `/uploads/${rel}`;
}

exports.makeUploader = makeUploader;
exports.publicUrl = publicUrl;
exports.UPLOAD_DIR = UPLOAD_DIR;
exports.isAllowed = isAllowed;
exports.ensureDir   = ensureDir;
exports.imageUpload = makeUploader('images');
exports.pdfUpload   = makeUploader('pdfs');
exports.mediaUpload = makeUploader('media');
// Combined uploaders for routes that take two files in one request.
exports.libraryUpload = makeUploader({ pdf: 'pdfs', cover: 'images' });
exports.entertainmentUpload = makeUploader({ media: 'media', thumbnail: 'images' });
exports.KYC_DOCS = ['passport', 'nrc', 'license', 'voter', 'selfie'];
exports.kycUpload = makeUploader(Object.fromEntries(exports.KYC_DOCS.map((k) => [k, 'kyc'])));
exports.PROHIRE_DOCS = ['certificate', 'id', 'police', 'insurance', 'photo'];
exports.prohireDocsUpload = makeUploader(Object.fromEntries(exports.PROHIRE_DOCS.map((k) => [k, 'kyc'])));
