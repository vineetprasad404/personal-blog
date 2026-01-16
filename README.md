# Personal Blog

A simple personal blog with an admin panel, built with Node.js and Express.

## Features

- Clean, minimal public blog with warm coral theme
- Admin panel with login
- Post editor with formatting tools (bold, italic, headings, lists, quotes)
- Image uploads (paste with Cmd+V or click Image button)
- Publish/draft functionality
- MongoDB database storage
- Mobile-responsive design

## Local Development

### Prerequisites

- Node.js 18+
- MongoDB (local or cloud)

### Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   ```bash
   cp .env.example .env
   # Edit .env with your settings
   ```

3. **Start the server:**
   ```bash
   npm start
   ```

4. **Open in your browser:**
   - Blog: http://localhost:3000
   - Admin: http://localhost:3000/admin

### Default Login

- **Username:** admin
- **Password:** password123

---

## Deploy to Render (Step-by-Step)

### Step 1: Set Up MongoDB Atlas (Free Database)

1. Go to [mongodb.com/atlas](https://www.mongodb.com/atlas) and create a free account
2. Click "Build a Database" → Choose "M0 FREE"
3. Choose any cloud provider and region
4. Set a username and password (save these!)
5. Click "Finish and Close"
6. In the sidebar, click "Database" → "Connect"
7. Choose "Connect your application"
8. Copy the connection string (looks like `mongodb+srv://username:password@cluster.xxxxx.mongodb.net/...`)
9. Replace `<password>` with your actual password
10. Add `/blog` before the `?` to specify database name

Your final URI should look like:
```
mongodb+srv://youruser:yourpassword@cluster0.xxxxx.mongodb.net/blog?retryWrites=true&w=majority
```

### Step 2: Set Up Cloudinary (Free Image Hosting)

1. Go to [cloudinary.com](https://cloudinary.com) and create a free account
2. After login, go to your Dashboard
3. Copy these three values:
   - Cloud Name
   - API Key
   - API Secret

### Step 3: Push Code to GitHub

1. Create a new repository on GitHub
2. Push your code:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git push -u origin main
   ```

### Step 4: Deploy on Render

1. Go to [render.com](https://render.com) and sign up (free)
2. Click "New +" → "Web Service"
3. Connect your GitHub repository
4. Configure the service:
   - **Name:** `personal-blog` (or whatever you want)
   - **Environment:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`

5. Click "Advanced" and add these **Environment Variables**:

   | Key | Value |
   |-----|-------|
   | `NODE_ENV` | `production` |
   | `MONGODB_URI` | Your MongoDB connection string from Step 1 |
   | `SESSION_SECRET` | A random string (type anything long and random) |
   | `ADMIN_USERNAME` | Your desired admin username |
   | `ADMIN_PASSWORD` | Your desired admin password |
   | `CLOUDINARY_CLOUD_NAME` | Your Cloudinary cloud name |
   | `CLOUDINARY_API_KEY` | Your Cloudinary API key |
   | `CLOUDINARY_API_SECRET` | Your Cloudinary API secret |

6. Click "Create Web Service"
7. Wait for deployment (takes 2-5 minutes)
8. Your blog will be live at `https://your-app-name.onrender.com`

---

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `PORT` | Server port (default: 3000) | No |
| `NODE_ENV` | Set to `production` for deployment | Yes (prod) |
| `MONGODB_URI` | MongoDB connection string | Yes |
| `SESSION_SECRET` | Secret for session cookies | Yes |
| `ADMIN_USERNAME` | Admin login username | No (default: admin) |
| `ADMIN_PASSWORD` | Admin login password | No (default: password123) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | Yes (prod) |
| `CLOUDINARY_API_KEY` | Cloudinary API key | Yes (prod) |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | Yes (prod) |

---

## File Structure

```
personal-blog/
├── server.js         # Main application
├── package.json      # Dependencies
├── .env.example      # Environment template
├── .gitignore        # Git ignore rules
├── uploads/          # Local image uploads (dev only)
└── README.md         # This file
```

## Writing Posts

1. Go to `/admin` and log in
2. Click "New Post"
3. Use the toolbar for formatting:
   - **Bold** - wraps text in `**`
   - *Italic* - wraps text in `*`
   - Heading - adds `##`
   - List - adds `- `
   - Quote - adds `> `
   - Image - upload or paste (Cmd+V)
4. Click "Publish" to make it live

## Troubleshooting

**"MongoDB connection error"**
- Check your MONGODB_URI is correct
- Make sure your IP is whitelisted in MongoDB Atlas (Network Access → Add IP → Allow Access from Anywhere)

**Images not working in production**
- Make sure Cloudinary environment variables are set
- Check Cloudinary dashboard for upload errors

**Can't log in**
- Verify ADMIN_USERNAME and ADMIN_PASSWORD are set in Render environment variables
- Clear browser cookies and try again
