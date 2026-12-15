# Siyam Elahi — Portfolio + Admin Dashboard

A modern dark/light portfolio website with a built-in admin panel. You log in at `/admin` and manage
**activities, works, gallery photos, your profile/CV and contact messages** — no code edits needed.

**Stack:** Node.js + Express, JSON-file storage (no database to install), plain HTML/CSS/JS front end.

## Run it

```bash
npm install
cp .env.example .env      # then edit ADMIN_USER / ADMIN_PASSWORD
npm start
```

- Website → http://localhost:3000
- Admin   → http://localhost:3000/admin

`ADMIN_USER` / `ADMIN_PASSWORD` are used **only on the first start** to create the admin account
(default if unset: `admin` / `ChangeMe123!`). Change them afterwards in **Dashboard → Settings**.

## Add your photo

Put your portrait at `public/image/Siyam_e.png` (or upload one in **Dashboard → Profile**, which is easier).
Until a photo exists, your initials are shown.

## What the admin can do

| Section    | Actions |
|------------|---------|
| Activities | add / edit / delete, photo, date, category, link, hide/show |
| Works      | title, description, tech tags, live + GitHub links, cover image, featured |
| Gallery    | upload many photos at once, captions, albums (filter chips appear automatically) |
| Messages   | read contact-form messages, reply by email, mark read, delete |
| Profile    | name, bio, roles (typing animation), contact info, social links, photo, CV (PDF) |
| Settings   | change username / password |

## Project layout

```
server.js        Express app: API, auth, uploads
lib/db.js        JSON database (data/db.json)
public/          the website (index.html, css/, js/)
admin/           the dashboard (index.html, admin.css, admin.js)
data/db.json     your content  ← back this up
uploads/         uploaded images and CV  ← back this up
```

## Security notes

- Passwords are bcrypt-hashed; login uses an httpOnly, SameSite=Strict cookie; login and contact form are rate-limited.
- Uploads are limited to images (and PDF for the CV), max 8 MB, saved under random names.
- All admin-entered text is rendered with `textContent`, and links must be `http(s)`.
- Strict Content-Security-Policy via `helmet`.
- **Always serve over HTTPS in production** and set `NODE_ENV=production` (makes the cookie `Secure`).

## Deploying

Any Node host works (Render, Railway, a VPS…). Important: `data/` and `uploads/` must be on **persistent disk**,
otherwise your content is wiped on redeploy. On a VPS: `npm i -g pm2 && pm2 start server.js --name portfolio`
behind Nginx/Caddy with HTTPS.
