require('dotenv').config();

const express = require('express');
const session = require('express-session');
const mongoose = require('mongoose');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Cloudinary setup (for production image storage)
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

const app = express();
const PORT = process.env.PORT || 3000;

// Admin credentials from environment variables
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'password123';

// ============ DATABASE SETUP ============

// MongoDB connection
const MONGODB_URI = process.env.MONGODB_URI;
let useMongoDb = false;
let Post;

if (MONGODB_URI) {
  // Production: Use MongoDB
  mongoose.connect(MONGODB_URI)
    .then(() => {
      console.log('Connected to MongoDB');
      useMongoDb = true;
    })
    .catch(err => {
      console.error('MongoDB connection error:', err.message);
      console.log('Falling back to JSON file storage');
    });

  // Post Schema
  const postSchema = new mongoose.Schema({
    title: { type: String, required: true },
    content: { type: String, required: true },
    published: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  });

  Post = mongoose.model('Post', postSchema);
} else {
  console.log('No MONGODB_URI set - using JSON file storage (dev mode)');
}

// JSON file storage fallback for local development
const POSTS_FILE = path.join(__dirname, 'data', 'posts.json');

function ensureDataDir() {
  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir);
  }
  if (!fs.existsSync(POSTS_FILE)) {
    fs.writeFileSync(POSTS_FILE, '[]');
  }
}

function getPostsFromFile() {
  ensureDataDir();
  const data = fs.readFileSync(POSTS_FILE, 'utf-8');
  return JSON.parse(data);
}

function savePostsToFile(posts) {
  ensureDataDir();
  fs.writeFileSync(POSTS_FILE, JSON.stringify(posts, null, 2));
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// ============ IMAGE UPLOAD SETUP ============

let uploadMiddleware;

// Check if Cloudinary is configured
if (process.env.CLOUDINARY_URL || (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY)) {
  // Production: Use Cloudinary
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });

  const cloudStorage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
      folder: 'blog-uploads',
      allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
      transformation: [{ width: 1200, height: 1200, crop: 'limit' }]
    }
  });

  uploadMiddleware = multer({
    storage: cloudStorage,
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB for cloud
  });

  console.log('Using Cloudinary for image storage');
} else {
  // Development: Use local storage
  const uploadsDir = path.join(__dirname, 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir);
  }

  const localStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
      const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9);
      const ext = path.extname(file.originalname) || '.png';
      cb(null, uniqueName + ext);
    }
  });

  uploadMiddleware = multer({
    storage: localStorage,
    limits: { fileSize: 25 * 1024 * 1024 }, // 25MB for local
    fileFilter: (req, file, cb) => {
      const allowedTypes = /jpeg|jpg|png|gif|webp/;
      const ext = allowedTypes.test(path.extname(file.originalname).toLowerCase());
      const mime = allowedTypes.test(file.mimetype);
      if (ext && mime) {
        cb(null, true);
      } else {
        cb(new Error('Only images are allowed'));
      }
    }
  });

  console.log('Using local storage for images (dev mode)');
}

// ============ MIDDLEWARE ============

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Session configuration
const sessionConfig = {
  secret: process.env.SESSION_SECRET || 'change-this-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000,
    secure: process.env.NODE_ENV === 'production'
  }
};

// Trust proxy for secure cookies on Render
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(session(sessionConfig));

// ============ HELPER FUNCTIONS ============

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

function getPreview(content, length = 120) {
  let text = content
    .replace(/!\[.*?\]\([^)]+\)/g, '')  // Remove images
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/^##\s+/gm, '')
    .replace(/^>\s+/gm, '')
    .replace(/^-\s+/gm, '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= length) return text;
  return text.substr(0, length).trim() + '...';
}

function parseMarkdown(text) {
  if (!text) return '';

  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const paragraphs = html.split(/\r?\n\r?\n/);

  const processed = paragraphs.map(para => {
    if (/^##\s+/.test(para)) {
      return '<h2>' + para.replace(/^##\s+/, '') + '</h2>';
    }

    if (/^&gt;\s+/.test(para)) {
      const quoteText = para.replace(/^&gt;\s+/gm, '');
      return '<blockquote>' + quoteText + '</blockquote>';
    }

    if (/^-\s+/.test(para)) {
      const items = para.split(/\r?\n/).map(line => {
        if (/^-\s+/.test(line)) {
          return '<li>' + line.replace(/^-\s+/, '') + '</li>';
        }
        return line;
      }).join('');
      return '<ul>' + items + '</ul>';
    }

    if (/^!\[.*?\]\(.+?\)$/.test(para.trim())) {
      const match = para.match(/!\[(.*?)\]\((.+?)\)/);
      if (match) {
        return '<figure class="post-image"><img src="' + match[2] + '" alt="' + match[1] + '"><figcaption>' + match[1] + '</figcaption></figure>';
      }
    }

    let formatted = para
      .replace(/!\[(.*?)\]\((.+?)\)/g, '<img src="$2" alt="$1" class="inline-image">')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\r?\n/g, '<br>');

    return '<p>' + formatted + '</p>';
  });

  return processed.join('\n');
}

function requireAuth(req, res, next) {
  if (req.session.isAuthenticated) {
    next();
  } else {
    res.redirect('/admin/login');
  }
}

// ============ CSS STYLES ============

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');

  :root {
    --coral: #FF6B6B;
    --peach: #FFA07A;
    --warm-yellow: #FFD93D;
    --soft-pink: #FFB5B5;
    --cream: #FFF8F0;
    --text-dark: #2D3436;
    --text-gray: #636E72;
    --text-light: #B2BEC3;
    --white: #FFFFFF;
  }

  * {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  body {
    font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    line-height: 1.6;
    color: var(--text-dark);
    background: var(--white);
    min-height: 100vh;
  }

  .site-header {
    padding: 48px 24px 40px;
    max-width: 900px;
    margin: 0 auto;
  }

  .site-title {
    font-size: 2rem;
    font-weight: 700;
    color: var(--text-dark);
    margin-bottom: 6px;
    letter-spacing: -0.5px;
  }

  .site-title a {
    color: inherit;
    text-decoration: none;
  }

  .site-title a:hover {
    color: var(--coral);
  }

  .site-tagline {
    font-size: 1rem;
    color: var(--text-gray);
    font-weight: 400;
    margin-bottom: 24px;
  }

  .site-nav {
    display: flex;
    gap: 24px;
    flex-wrap: wrap;
    align-items: center;
  }

  .site-nav a {
    color: var(--text-gray);
    text-decoration: none;
    font-size: 0.9rem;
    font-weight: 500;
    transition: color 0.2s ease;
  }

  .site-nav a:hover {
    color: var(--coral);
  }

  .site-nav a.btn-primary {
    background: var(--coral);
    color: var(--white);
    padding: 8px 16px;
    border-radius: 6px;
    font-weight: 600;
  }

  .site-nav a.btn-primary:hover {
    background: #e85555;
  }

  .container {
    max-width: 900px;
    margin: 0 auto;
    padding: 0 24px 60px;
  }

  .post-list {
    list-style: none;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 20px;
  }

  .post-item {
    background: var(--white);
    border-radius: 10px;
    padding: 20px;
    box-shadow: 0 2px 8px rgba(0,0,0,0.04);
    transition: all 0.2s ease;
    cursor: pointer;
  }

  .post-item:hover {
    transform: translateY(-3px);
    box-shadow: 0 8px 24px rgba(255, 107, 107, 0.12);
  }

  .post-date {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--coral);
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.3px;
  }

  .post-title {
    font-size: 1.1rem;
    font-weight: 600;
    margin-bottom: 8px;
    line-height: 1.4;
  }

  .post-title a {
    color: var(--text-dark);
    text-decoration: none;
    transition: color 0.2s ease;
  }

  .post-item:hover .post-title a {
    color: var(--coral);
  }

  .post-preview {
    color: var(--text-gray);
    font-size: 0.875rem;
    line-height: 1.5;
  }

  .empty-message {
    color: var(--text-gray);
    text-align: center;
    padding: 60px 0;
    font-size: 1rem;
    grid-column: 1 / -1;
  }

  .section-title {
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: var(--text-light);
    margin-bottom: 20px;
  }

  .article-header {
    max-width: 680px;
    margin: 0 auto;
    padding: 48px 24px 32px;
  }

  .article-header .back-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-gray);
    text-decoration: none;
    font-size: 0.875rem;
    font-weight: 500;
    margin-bottom: 32px;
    transition: color 0.2s;
  }

  .article-header .back-link:hover {
    color: var(--coral);
  }

  .article-header .post-date {
    margin-bottom: 12px;
  }

  .article-header .post-title {
    font-size: 2.25rem;
    font-weight: 700;
    color: var(--text-dark);
    line-height: 1.25;
    letter-spacing: -0.5px;
    margin: 0;
  }

  .edit-link {
    display: inline-block;
    color: var(--coral);
    font-size: 0.85rem;
    font-weight: 500;
    text-decoration: none;
    margin-bottom: 24px;
  }

  .edit-link:hover {
    text-decoration: underline;
  }

  .article-container {
    max-width: 680px;
    margin: 0 auto;
    padding: 0 24px 80px;
  }

  .post-content {
    font-size: 1.0625rem;
    line-height: 1.8;
    color: var(--text-dark);
  }

  .post-content p {
    margin-bottom: 1.5em;
  }

  .post-content strong {
    font-weight: 600;
  }

  .post-content em {
    font-style: italic;
  }

  .post-content h2 {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--text-dark);
    margin: 2em 0 0.75em;
    letter-spacing: -0.3px;
  }

  .post-content ul, .post-content ol {
    margin: 1.5em 0;
    padding-left: 1.25em;
  }

  .post-content li {
    margin-bottom: 0.5em;
  }

  .post-content blockquote {
    margin: 1.5em 0;
    padding: 16px 20px;
    background: var(--cream);
    border-left: 3px solid var(--coral);
    border-radius: 0 8px 8px 0;
    font-style: italic;
    color: var(--text-gray);
  }

  .post-content blockquote p {
    margin: 0;
  }

  .post-image {
    margin: 2em 0;
  }

  .post-image img {
    max-width: 100%;
    height: auto;
    border-radius: 8px;
  }

  .post-image figcaption {
    margin-top: 8px;
    font-size: 0.85rem;
    color: var(--text-light);
    text-align: center;
  }

  .inline-image {
    max-width: 100%;
    height: auto;
    border-radius: 6px;
    margin: 0.5em 0;
  }

  .admin-container {
    max-width: 900px;
    margin: 0 auto;
    padding: 40px 24px;
  }

  .admin-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 32px;
    padding-bottom: 20px;
    border-bottom: 1px solid #eee;
  }

  .admin-header h1 {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--text-dark);
  }

  .btn {
    display: inline-block;
    padding: 10px 20px;
    background: var(--coral);
    color: var(--white);
    text-decoration: none;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.875rem;
    font-weight: 600;
    font-family: 'DM Sans', sans-serif;
    transition: all 0.2s ease;
  }

  .btn:hover {
    background: #e85555;
  }

  .btn-secondary {
    background: var(--white);
    color: var(--text-gray);
    border: 1px solid #ddd;
  }

  .btn-secondary:hover {
    background: #f8f8f8;
    border-color: #ccc;
  }

  .btn-danger {
    background: #e74c3c;
  }

  .btn-danger:hover {
    background: #c0392b;
  }

  .form-group {
    margin-bottom: 24px;
  }

  .form-group label {
    display: block;
    margin-bottom: 8px;
    font-weight: 600;
    font-size: 0.875rem;
    color: var(--text-dark);
  }

  .form-group input,
  .form-group textarea {
    width: 100%;
    padding: 12px 14px;
    border: 1px solid #ddd;
    border-radius: 8px;
    font-size: 1rem;
    font-family: inherit;
    transition: border-color 0.2s ease;
  }

  .form-group input:focus,
  .form-group textarea:focus {
    outline: none;
    border-color: var(--coral);
  }

  .form-group textarea {
    min-height: 400px;
    line-height: 1.6;
  }

  .login-form {
    max-width: 380px;
    margin: 80px auto;
    padding: 40px;
    background: var(--white);
    border: 1px solid #eee;
    border-radius: 12px;
  }

  .login-form h2 {
    margin-bottom: 28px;
    text-align: center;
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--text-dark);
  }

  .error-message {
    background: #fef2f2;
    color: #dc2626;
    padding: 12px 16px;
    border-radius: 8px;
    margin-bottom: 20px;
    text-align: center;
    font-size: 0.875rem;
    font-weight: 500;
  }

  .admin-posts {
    list-style: none;
  }

  .admin-post-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 16px 0;
    border-bottom: 1px solid #eee;
  }

  .admin-post-info h3 {
    font-size: 1rem;
    font-weight: 600;
    margin-bottom: 4px;
    color: var(--text-dark);
  }

  .admin-post-info span {
    color: var(--text-gray);
    font-size: 0.8rem;
  }

  .admin-post-actions {
    display: flex;
    gap: 8px;
  }

  .admin-post-actions a {
    padding: 8px 14px;
    font-size: 0.8rem;
  }

  .toolbar {
    margin-bottom: 12px;
    padding: 10px;
    background: #f8f8f8;
    border-radius: 8px;
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .toolbar button {
    padding: 6px 12px;
    background: var(--white);
    border: 1px solid #ddd;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.8rem;
    font-weight: 500;
    transition: all 0.15s ease;
  }

  .toolbar button:hover {
    background: var(--coral);
    color: var(--white);
    border-color: var(--coral);
  }

  .back-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 24px;
    color: var(--coral);
    text-decoration: none;
    font-size: 0.875rem;
    font-weight: 500;
  }

  .back-link:hover {
    text-decoration: underline;
  }

  @media (max-width: 640px) {
    .site-header {
      padding: 32px 20px 28px;
    }

    .site-title {
      font-size: 1.5rem;
    }

    .site-nav {
      gap: 16px;
    }

    .container {
      padding: 0 16px 40px;
    }

    .post-list {
      grid-template-columns: 1fr;
      gap: 16px;
    }

    .post-item {
      padding: 16px;
    }

    .post-title {
      font-size: 1rem;
    }

    .article-header {
      padding: 32px 16px 24px;
    }

    .article-header .post-title {
      font-size: 1.75rem;
    }

    .article-container {
      padding: 0 16px 60px;
    }

    .post-content {
      font-size: 1rem;
    }

    .admin-post-item {
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }

    .admin-post-actions {
      width: 100%;
    }

    .admin-post-actions a {
      flex: 1;
      text-align: center;
    }
  }
`;

// ============ HTML TEMPLATES ============

function layout(title, content) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>${styles}</style>
</head>
<body>
  <div class="container">
    ${content}
  </div>
</body>
</html>
  `;
}

// ============ ROUTES ============

// Homepage
app.get('/', async (req, res) => {
  try {
    let posts;
    if (MONGODB_URI && Post) {
      posts = await Post.find({ published: true }).sort({ createdAt: -1 });
    } else {
      posts = getPostsFromFile()
        .filter(p => p.published)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    let postsHtml = '';
    if (posts.length === 0) {
      postsHtml = '<p class="empty-message">No posts yet. Check back soon!</p>';
    } else {
      postsHtml = '<ul class="post-list">';
      posts.forEach(post => {
        const postId = post._id || post.id;
        postsHtml += `
          <li class="post-item" onclick="window.location='/post/${postId}'">
            <p class="post-date">${formatDate(post.createdAt)}</p>
            <h2 class="post-title"><a href="/post/${postId}">${post.title}</a></h2>
            <p class="post-preview">${getPreview(post.content)}</p>
          </li>
        `;
      });
      postsHtml += '</ul>';
    }

    const isLoggedIn = req.session.isAuthenticated;
    const adminNav = isLoggedIn
      ? `<a href="/admin/new" class="btn-primary">+ New Post</a>
         <a href="/admin">Dashboard</a>
         <a href="/admin/logout">Logout</a>`
      : `<a href="/admin/login">Sign In</a>`;

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Vineet's Blog</title>
  <style>${styles}</style>
</head>
<body>
  <div class="site-header">
    <div class="site-header-content">
      <h1 class="site-title"><a href="/">Vineet's Blog</a></h1>
      <p class="site-tagline">Thoughts, stories, and ideas</p>
      <nav class="site-nav">
        <a href="/">Home</a>
        ${adminNav}
      </nav>
    </div>
  </div>
  <div class="container">
    <h2 class="section-title">Latest Posts</h2>
    ${postsHtml}
  </div>
</body>
</html>
    `;

    res.send(html);
  } catch (error) {
    console.error('Error fetching posts:', error);
    res.status(500).send(layout('Error', '<p>Something went wrong. Please try again.</p>'));
  }
});

// Single post
app.get('/post/:id', async (req, res) => {
  try {
    let post;
    if (MONGODB_URI && Post) {
      post = await Post.findOne({ _id: req.params.id, published: true });
    } else {
      const posts = getPostsFromFile();
      post = posts.find(p => p.id === req.params.id && p.published);
    }

    if (!post) {
      return res.status(404).send(layout('Not Found', '<p>Post not found.</p>'));
    }

    const postId = post._id || post.id;
    const isLoggedIn = req.session.isAuthenticated;
    const editLink = isLoggedIn
      ? `<a href="/admin/edit/${postId}" class="edit-link">Edit Post</a>`
      : '';

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${post.title} | Vineet's Blog</title>
  <style>${styles}</style>
</head>
<body>
  <div class="article-header">
    <div class="article-header-content">
      <a href="/" class="back-link">&larr; Back to all posts</a>
      ${editLink}
      <p class="post-date">${formatDate(post.createdAt)}</p>
      <h1 class="post-title">${post.title}</h1>
    </div>
  </div>
  <article class="article-container">
    <div class="post-content">
      ${parseMarkdown(post.content)}
    </div>
  </article>
</body>
</html>
    `;

    res.send(html);
  } catch (error) {
    console.error('Error fetching post:', error);
    res.status(500).send(layout('Error', '<p>Something went wrong. Please try again.</p>'));
  }
});

// Admin login page
app.get('/admin/login', (req, res) => {
  if (req.session.isAuthenticated) {
    return res.redirect('/admin');
  }

  const error = req.query.error ? '<p class="error-message">Invalid username or password</p>' : '';

  const content = `
    <div class="login-form">
      <h2>Admin Login</h2>
      ${error}
      <form method="POST" action="/admin/login">
        <div class="form-group">
          <label for="username">Username</label>
          <input type="text" id="username" name="username" required>
        </div>
        <div class="form-group">
          <label for="password">Password</label>
          <input type="password" id="password" name="password" required>
        </div>
        <button type="submit" class="btn" style="width: 100%;">Login</button>
      </form>
    </div>
  `;

  res.send(layout('Admin Login', content));
});

// Admin login handler
app.post('/admin/login', (req, res) => {
  const { username, password } = req.body;

  if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
    req.session.isAuthenticated = true;
    res.redirect('/admin');
  } else {
    res.redirect('/admin/login?error=1');
  }
});

// Admin logout
app.get('/admin/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

// Admin dashboard
app.get('/admin', requireAuth, async (req, res) => {
  try {
    let posts;
    if (MONGODB_URI && Post) {
      posts = await Post.find().sort({ createdAt: -1 });
    } else {
      posts = getPostsFromFile().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    let postsHtml = '';
    if (posts.length === 0) {
      postsHtml = '<p class="empty-message">No posts yet. Create your first post!</p>';
    } else {
      postsHtml = '<ul class="admin-posts">';
      posts.forEach(post => {
        const postId = post._id || post.id;
        const status = post.published ? 'Published' : 'Draft';
        postsHtml += `
          <li class="admin-post-item">
            <div class="admin-post-info">
              <h3>${post.title || 'Untitled'}</h3>
              <span>${formatDate(post.createdAt)} &middot; ${status}</span>
            </div>
            <div class="admin-post-actions">
              <a href="/admin/edit/${postId}" class="btn btn-secondary">Edit</a>
              <a href="/admin/delete/${postId}" class="btn btn-danger" onclick="return confirm('Delete this post?')">Delete</a>
            </div>
          </li>
        `;
      });
      postsHtml += '</ul>';
    }

    const content = `
      <div class="admin-header">
        <h1>Admin Dashboard</h1>
        <div>
          <a href="/" class="btn btn-secondary" target="_blank">View Blog</a>
          <a href="/admin/new" class="btn">New Post</a>
          <a href="/admin/logout" class="btn btn-secondary">Logout</a>
        </div>
      </div>
      ${postsHtml}
    `;

    res.send(layout('Admin Dashboard', content));
  } catch (error) {
    console.error('Error fetching posts:', error);
    res.status(500).send(layout('Error', '<p>Something went wrong. Please try again.</p>'));
  }
});

// Editor script (shared between new/edit)
const editorScript = `
  <script>
    function insertTag(before, after) {
      const textarea = document.getElementById('content');
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const text = textarea.value;
      const selected = text.substring(start, end);
      textarea.value = text.substring(0, start) + before + selected + after + text.substring(end);
      textarea.focus();
      textarea.selectionStart = start + before.length;
      textarea.selectionEnd = start + before.length + selected.length;
    }

    function showStatus(message, isError) {
      const status = document.getElementById('uploadStatus');
      status.textContent = message;
      status.style.display = 'block';
      status.style.background = isError ? '#fef2f2' : '#f0fdf4';
      status.style.color = isError ? '#dc2626' : '#16a34a';
      if (!isError) {
        setTimeout(() => { status.style.display = 'none'; }, 3000);
      }
    }

    function insertImageAtCursor(imageUrl) {
      const textarea = document.getElementById('content');
      const start = textarea.selectionStart;
      const text = textarea.value;
      const imageMarkdown = '![Image](' + imageUrl + ')';
      textarea.value = text.substring(0, start) + imageMarkdown + text.substring(start);
      textarea.focus();
      textarea.selectionStart = textarea.selectionEnd = start + imageMarkdown.length;
    }

    async function uploadImage(file) {
      if (!file || !file.type.startsWith('image/')) {
        showStatus('Please select an image file', true);
        return;
      }

      showStatus('Uploading image...', false);

      const formData = new FormData();
      formData.append('image', file);

      try {
        const response = await fetch('/admin/upload', {
          method: 'POST',
          body: formData
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Upload failed');
        }

        insertImageAtCursor(data.url);
        showStatus('Image uploaded!', false);
      } catch (error) {
        showStatus('Failed to upload: ' + error.message, true);
      }
    }

    document.getElementById('content').addEventListener('paste', async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            await uploadImage(file);
          }
          return;
        }
      }
    });
  </script>
`;

// New post form
app.get('/admin/new', requireAuth, (req, res) => {
  const content = `
    <div class="admin-header">
      <h1>New Post</h1>
      <a href="/admin" class="btn btn-secondary">Cancel</a>
    </div>
    <form method="POST" action="/admin/new">
      <div class="form-group">
        <label for="title">Title</label>
        <input type="text" id="title" name="title" required placeholder="Enter post title">
      </div>
      <div class="form-group">
        <label for="content">Content <span style="font-weight: normal; color: #64748b; font-size: 0.8rem;">(Tip: Paste images directly with Cmd+V)</span></label>
        <div class="toolbar">
          <button type="button" onclick="insertTag('**', '**')"><b>Bold</b></button>
          <button type="button" onclick="insertTag('*', '*')"><i>Italic</i></button>
          <button type="button" onclick="insertTag('\\n\\n## ', '\\n\\n')">Heading</button>
          <button type="button" onclick="insertTag('\\n- ', '')">List</button>
          <button type="button" onclick="insertTag('\\n> ', '\\n')">Quote</button>
          <button type="button" onclick="document.getElementById('imageInput').click()">Image</button>
          <input type="file" id="imageInput" accept="image/*" style="display: none;" onchange="uploadImage(this.files[0])">
        </div>
        <div id="uploadStatus" style="display: none; padding: 8px 12px; margin-bottom: 10px; border-radius: 8px; font-size: 0.85rem;"></div>
        <textarea id="content" name="content" required placeholder="Write your post here... You can paste images directly!"></textarea>
      </div>
      <button type="submit" name="action" value="publish" class="btn">Publish</button>
      <button type="submit" name="action" value="draft" class="btn btn-secondary">Save as Draft</button>
    </form>
    ${editorScript}
  `;

  res.send(layout('New Post', content));
});

// Create new post
app.post('/admin/new', requireAuth, async (req, res) => {
  try {
    const { title, content, action } = req.body;

    if (MONGODB_URI && Post) {
      const newPost = new Post({
        title,
        content,
        published: action === 'publish'
      });
      await newPost.save();
    } else {
      const posts = getPostsFromFile();
      posts.push({
        id: generateId(),
        title,
        content,
        published: action === 'publish',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      savePostsToFile(posts);
    }

    res.redirect('/admin');
  } catch (error) {
    console.error('Error creating post:', error);
    res.status(500).send(layout('Error', '<p>Failed to create post. Please try again.</p>'));
  }
});

// Edit post form
app.get('/admin/edit/:id', requireAuth, async (req, res) => {
  try {
    let post;
    if (MONGODB_URI && Post) {
      post = await Post.findById(req.params.id);
    } else {
      const posts = getPostsFromFile();
      post = posts.find(p => p.id === req.params.id);
    }

    if (!post) {
      return res.redirect('/admin');
    }

    const postId = post._id || post.id;
    const content = `
      <div class="admin-header">
        <h1>Edit Post</h1>
        <a href="/admin" class="btn btn-secondary">Cancel</a>
      </div>
      <form method="POST" action="/admin/edit/${postId}">
        <div class="form-group">
          <label for="title">Title</label>
          <input type="text" id="title" name="title" required value="${post.title.replace(/"/g, '&quot;')}">
        </div>
        <div class="form-group">
          <label for="content">Content <span style="font-weight: normal; color: #64748b; font-size: 0.8rem;">(Tip: Paste images directly with Cmd+V)</span></label>
          <div class="toolbar">
            <button type="button" onclick="insertTag('**', '**')"><b>Bold</b></button>
            <button type="button" onclick="insertTag('*', '*')"><i>Italic</i></button>
            <button type="button" onclick="insertTag('\\n\\n## ', '\\n\\n')">Heading</button>
            <button type="button" onclick="insertTag('\\n- ', '')">List</button>
            <button type="button" onclick="insertTag('\\n> ', '\\n')">Quote</button>
            <button type="button" onclick="document.getElementById('imageInput').click()">Image</button>
            <input type="file" id="imageInput" accept="image/*" style="display: none;" onchange="uploadImage(this.files[0])">
          </div>
          <div id="uploadStatus" style="display: none; padding: 8px 12px; margin-bottom: 10px; border-radius: 8px; font-size: 0.85rem;"></div>
          <textarea id="content" name="content" required>${post.content}</textarea>
        </div>
        <button type="submit" name="action" value="publish" class="btn">${post.published ? 'Update' : 'Publish'}</button>
        <button type="submit" name="action" value="draft" class="btn btn-secondary">Save as Draft</button>
      </form>
      ${editorScript}
    `;

    res.send(layout('Edit Post', content));
  } catch (error) {
    console.error('Error fetching post:', error);
    res.redirect('/admin');
  }
});

// Update post
app.post('/admin/edit/:id', requireAuth, async (req, res) => {
  try {
    const { title, content, action } = req.body;

    if (MONGODB_URI && Post) {
      await Post.findByIdAndUpdate(req.params.id, {
        title,
        content,
        published: action === 'publish',
        updatedAt: new Date()
      });
    } else {
      const posts = getPostsFromFile();
      const postIndex = posts.findIndex(p => p.id === req.params.id);
      if (postIndex !== -1) {
        posts[postIndex] = {
          ...posts[postIndex],
          title,
          content,
          published: action === 'publish',
          updatedAt: new Date().toISOString()
        };
        savePostsToFile(posts);
      }
    }

    res.redirect('/admin');
  } catch (error) {
    console.error('Error updating post:', error);
    res.status(500).send(layout('Error', '<p>Failed to update post. Please try again.</p>'));
  }
});

// Image upload endpoint
app.post('/admin/upload', requireAuth, (req, res) => {
  uploadMiddleware.single('image')(req, res, (err) => {
    if (err) {
      console.error('Upload error:', err);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Image too large (max 10MB)' });
      }
      return res.status(400).json({ error: err.message || 'Upload failed' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    // Cloudinary returns path in 'path', local storage in 'filename'
    const imageUrl = req.file.path || '/uploads/' + req.file.filename;
    res.json({ url: imageUrl });
  });
});

// Delete post
app.get('/admin/delete/:id', requireAuth, async (req, res) => {
  try {
    if (MONGODB_URI && Post) {
      await Post.findByIdAndDelete(req.params.id);
    } else {
      const posts = getPostsFromFile();
      const filteredPosts = posts.filter(p => p.id !== req.params.id);
      savePostsToFile(filteredPosts);
    }
    res.redirect('/admin');
  } catch (error) {
    console.error('Error deleting post:', error);
    res.redirect('/admin');
  }
});

// ============ START SERVER ============

app.listen(PORT, () => {
  const dbInfo = MONGODB_URI
    ? (MONGODB_URI.includes('localhost') ? 'Local MongoDB' : 'Cloud MongoDB')
    : 'JSON file (dev mode)';

  console.log(`
  ========================================
    Personal Blog Server Running!
  ========================================

  URL: http://localhost:${PORT}
  Admin: http://localhost:${PORT}/admin

  Environment: ${process.env.NODE_ENV || 'development'}
  Storage: ${dbInfo}

  Press Ctrl+C to stop the server
  ========================================
  `);
});
