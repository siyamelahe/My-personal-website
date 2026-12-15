// Tiny JSON-file database. Zero native dependencies, easy to back up (copy data/db.json).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

let cache = null;

const uid = () => crypto.randomBytes(8).toString('hex');

function defaults() {
  const now = new Date().toISOString();
  return {
    admin: null, // created on first start by server.js
    profile: {
      name: 'Chowdhury Siyam Elahi',
      role: 'Web Designer & Frontend Developer',
      roles: 'Web Designer,Frontend Developer,UI/UX Designer,WordPress Developer',
      tagline:
        "I'm a passionate Computer Science Engineering student with 2+ years of professional web design experience. If you're seeking a visually captivating and highly functional website, you're in the right place!",
      about:
        "With a strong CSE foundation and extensive web design experience, I combine technical expertise with creative flair to create visually stunning and functional websites. My skills in HTML, SCSS, JavaScript, Figma, and Adobe ensure engagement with your audience. I'm committed to bringing your vision to life and creating a lasting impression.",
      email: 'chowdhurysiyamelahe@gmail.com',
      phone: '+8801829003936',
      address: 'Panchlaish, Katalganj, Chittagong',
      experienceYears: '2+',
      freelance: true,
      avatar: '/image/Siyam_e.png',
      cv: '',
      linkedin: 'https://www.linkedin.com/in/chowdhury-siyam-elahi-7735a128a',
      facebook: 'https://www.facebook.com/chowdhurysiyamelahi53',
      instagram: 'https://www.instagram.com/siyam_elahi53/',
      github: 'https://github.com/siyamelahe',
      behance: '',
    },
    works: [
      {
        id: uid(),
        title: 'E-commerce Platform',
        category: 'Frontend',
        description:
          'A feature-rich e-commerce front end with product listings, category filtering, shopping cart and checkout flow. Clean, responsive UI built for a seamless shopping experience on every device.',
        tech: ['HTML5', 'CSS3', 'JavaScript'],
        liveUrl: '',
        repoUrl: 'https://github.com/siyamelahe',
        image: 'https://i.ibb.co.com/7tD2NF1m/News-Paper.webp',
        featured: true,
        published: true,
        createdAt: now,
      },
    ],
    activities: [
      {
        id: uid(),
        title: 'Club Service Director — Rotaract',
        category: 'Leadership',
        date: new Date().toISOString().slice(0, 10),
        description:
          'Leading service projects, conducting sessions and managing team initiatives with the Rotaract club.',
        link: '',
        image: '',
        published: true,
        createdAt: now,
      },
    ],
    gallery: [],
    messages: [],
  };
}

function load() {
  if (cache) return cache;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    cache = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const d = defaults();
    for (const k of Object.keys(d)) if (cache[k] === undefined) cache[k] = d[k];
    cache.profile = { ...d.profile, ...cache.profile };
  } else {
    cache = defaults();
    save();
  }
  return cache;
}

function save() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
  fs.renameSync(tmp, FILE); // atomic replace so a crash never leaves a half-written file
}

module.exports = { load, save, uid };
