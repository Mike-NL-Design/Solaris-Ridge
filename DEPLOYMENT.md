# Hosting & Deployment Guide — Solaris Ridge

Solaris Ridge is a **100% static browser app** (HTML, CSS, and JavaScript powered by Three.js and Web Audio). It needs **no database**, **no backend server**, and **no API keys**. All tracks, scores, daily streaks, unlocked paints, audio levels, and season preferences are stored locally in each visitor's browser (`localStorage`).

Because of this, you can host it on almost **any** web hosting provider or link/embed it directly on your homepage.

---

## 1. Build the Production Files

Make sure you have [Node.js](https://nodejs.org/) (v18 or newer) installed, then run these commands in the project folder:

```bash
npm install
npm run build
```

This creates a **`dist/`** folder containing the complete, ready-to-upload website (`index.html` and the `assets/` folder).

> **Putting it in a subfolder?**
> If you plan to host the game inside a subfolder such as `https://yourdomain.com/solaris-ridge/` instead of the root domain, build with relative paths instead:
> ```bash
> npx vite build --base=./
> ```

To preview the production build locally before uploading:

```bash
npm run preview
```

---

## 2. Option A — Traditional Hosting Provider (FTP / cPanel / DirectAdmin / Plesk)

1. Run `npx vite build --base=./` (safe for both root domains and subfolders).
2. Open your hosting provider's **File Manager** (or connect with **FileZilla / SFTP**).
3. Go to your website root folder (usually `public_html/`, `htdocs/`, or `www/`).
   - **As its own page or subfolder (recommended):** Create a folder such as `public_html/coaster/` and upload the **contents** of `dist/` inside it (`index.html` and `assets/`). It will be live at `https://yourdomain.com/coaster/`.
   - **As your main homepage:** Upload the **contents** of `dist/` directly into `public_html/`.
4. Enable **HTTPS (SSL)** in your hosting panel (usually free via Let's Encrypt) for the smoothest performance and browser compatibility.

> **Optional Apache tip (`.htaccess`):** If your host uses Apache, upload this `.htaccess` file next to `index.html` to enable clean caching:
> ```apache
> <IfModule mod_expires.c>
>   ExpiresActive On
>   ExpiresByType text/javascript "access plus 1 year"
>   ExpiresByType text/css "access plus 1 year"
>   ExpiresByType text/html "access plus 0 seconds"
> </IfModule>
> ```

---

## 3. Option B — Free Hosting Directly from GitHub

Once your project is pushed to your GitHub repository, you can deploy it automatically on every push:

### Netlify (Easiest)
1. Go to [netlify.com](https://www.netlify.com/) → **Add new site** → **Import an existing project**.
2. Choose **GitHub** and select this repository.
3. Use these settings:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
4. Click **Deploy site**.

### Cloudflare Pages
1. Go to [dash.cloudflare.com](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select this repository.
3. Use these settings:
   - **Framework preset:** Vite
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Click **Save and Deploy**.

### Vercel
1. Go to [vercel.com](https://vercel.com/) → **Add New Project** → select this GitHub repository.
2. Vercel auto-detects **Vite** (`npm run build` → `dist`).
3. Click **Deploy**.

### GitHub Pages
1. In your repo, go to **Settings → Pages → Source** and choose **GitHub Actions**.
2. Build with `--base=/YOUR-REPO-NAME/` (or add `.github/workflows/deploy.yml` running `npm ci && npx vite build --base=/YOUR-REPO-NAME/` and uploading `dist/` via `actions/deploy-pages@v4`).
3. Your site will appear at `https://YOUR-USERNAME.github.io/YOUR-REPO-NAME/`.

---

## 4. Embedding Solaris Ridge on Your Existing Homepage

If your homepage already runs on HTML, WordPress, Wix, Squarespace, or another site builder:

1. Host the `dist/` folder using any option above (for example at `https://yourdomain.com/coaster/`).
2. Add an `<iframe>` wherever you want the game to appear:

```html
<iframe
  src="https://yourdomain.com/coaster/"
  title="Solaris Ridge 3D Rollercoaster"
  style="width: 100%; height: 80vh; min-height: 540px; border: 0; border-radius: 12px;"
  allow="fullscreen; autoplay"
  allowfullscreen
></iframe>
```

*(Tip: A direct link/button opening `https://yourdomain.com/coaster/` gives players the full-screen experience and the sharpest 3D performance.)*

---

## 5. Pushing Updates to GitHub

Whenever you want to sync this project from AI Studio to your GitHub repository, use the **GitHub** panel button in AI Studio to connect your account, choose or create a repository, and push your files.

After pushing, every file needed to run and build Solaris Ridge (including this `DEPLOYMENT.md` guide) will be in your repository.

---

## 6. Good to Know

- **Controls:** `Space` Boost · `A/D` Lean · `S` Brake · `C` Camera · `L` Season · `V` Weather · `B` Track Builder · `M` Mute · `Esc` Pause
- **Saved data:** High scores, custom tracks, Daily Challenge streaks, unlocked paints, audio mix, and selected season are saved in the visitor's own browser (`localStorage`), so no server database is required.
- **Audio:** Sound starts automatically on the first click or key press (standard browser autoplay rule).
