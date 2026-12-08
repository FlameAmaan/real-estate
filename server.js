import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const publicDir = resolve(root, 'public');
const dataDir = resolve(process.env.DATA_DIR || resolve(root, 'data'));
const databaseFile = resolve(dataDir, 'store.json');
const photoDir = resolve(dataDir, 'photos');
mkdirSync(photoDir, { recursive: true });
let database;
try {
  database = JSON.parse(readFileSync(databaseFile, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  save({ listings: JSON.parse(readFileSync(resolve(root, 'listings.json'), 'utf8')), inquiries: [] });
}

function save(next) {
  const temporary = databaseFile + '.tmp';
  writeFileSync(temporary, JSON.stringify(next, null, 2));
  renameSync(temporary, databaseFile);
  database = next;
}

const sessions = new Map();
const loginAttempts = new Map();
const inquiryAttempts = new Map();
const sessionLifetime = 8 * 60 * 60 * 1000;
const host = process.env.HOST || '127.0.0.1';
const production = process.env.NODE_ENV === 'production';
const password = process.env.ADMIN_PASSWORD || (host === '127.0.0.1' && !production ? 'fieldstone-demo' : '');
const types = ['House', 'Apartment', 'Townhouse', 'Land', 'Commercial'];
const statuses = ['For sale', 'For rent', 'For lease', 'Sold', 'Leased', 'Draft'];
const maxPhotos = 8;
const maxPhotoBytes = 5 * 1024 * 1024;
const jsonLimit = 32 * 1024;
const listingLimit = maxPhotos * Math.ceil(maxPhotoBytes / 3) * 4 + jsonLimit;
const photoPath = /^\/api\/photos\/([a-f0-9-]{36}\.(?:jpg|png|webp))$/;
const photoTypes = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
};

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function respond(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req, limit = jsonLimit) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Send JSON data.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new RequestError(413, 'The request is too large.');
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value;
  } catch {
    throw new RequestError(400, 'Enter valid form data.');
  }
}

function string(data, key, max, required = true) {
  const value = typeof data[key] === 'string' ? data[key].trim() : '';
  if ((required && !value) || value.length > max) {
    throw new RequestError(400, `Check the ${key} field (maximum ${max} characters).`);
  }
  return value;
}

function number(data, key, max, integer = true, min = 0) {
  const value = data[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
      (integer && !Number.isInteger(value))) {
    throw new RequestError(400, `Check the ${key} field.`);
  }
  return value;
}

function listingFields(data) {
  const type = string(data, 'type', 30);
  const status = string(data, 'status', 30);
  if (!types.includes(type) || !statuses.includes(status)) {
    throw new RequestError(400, 'Choose a valid property type and status.');
  }
  return {
    title: string(data, 'title', 100),
    location: string(data, 'location', 100),
    type, status,
    price: number(data, 'price', 1_000_000_000, false),
    beds: number(data, 'beds', 200),
    baths: number(data, 'baths', 200, false),
    area: number(data, 'area', 1_000_000_000, true, 1),
    description: string(data, 'description', 4000),
  };
}

function listingPhotos(listing) {
  return listing?.photos ?? (listing?.image ? [listing.image] : []);
}

function decodePhoto(encoded) {
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxPhotoBytes / 3) * 4) {
    throw new RequestError(400, 'Each photo must be 5 MB or smaller.');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > maxPhotoBytes || bytes.toString('base64') !== encoded) {
    throw new RequestError(400, 'The photo could not be read or is larger than 5 MB.');
  }
  if (bytes.length > 4 && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return { bytes, extension: 'jpg' };
  if (bytes.length > 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { bytes, extension: 'png' };
  }
  if (bytes.length > 16 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    return { bytes, extension: 'webp' };
  }
  throw new RequestError(400, 'Choose JPG, PNG, or WebP photos.');
}

function removePhotos(photos) {
  for (const url of photos) {
    const filename = photoPath.exec(url)?.[1];
    if (!filename) continue;
    try {
      unlinkSync(resolve(photoDir, filename));
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(error);
    }
  }
}

function saveListing(data, existing) {
  const fields = listingFields(data);
  const previousPhotos = listingPhotos(existing);
  const selections = data.photos === undefined ? previousPhotos : data.photos;
  if (!Array.isArray(selections) || selections.length > maxPhotos) {
    throw new RequestError(400, `Add up to ${maxPhotos} photos.`);
  }
  const uploads = [];
  const photos = selections.map(selection => {
    if (typeof selection === 'string') {
      if (!previousPhotos.includes(selection)) throw new RequestError(400, 'A selected photo is no longer on this property. Reopen the editor to refresh.');
      return selection;
    }
    const { bytes, extension } = decodePhoto(selection?.content);
    const filename = `${randomUUID()}.${extension}`;
    const url = '/api/photos/' + filename;
    uploads.push({ filename, url, bytes });
    return url;
  });
  const listing = { id: existing?.id ?? randomUUID(), ...fields, image: photos[0] || '', photos };
  const listings = existing
    ? database.listings.map(item => item.id === existing.id ? listing : item)
    : [listing, ...database.listings];
  try {
    for (const { filename, bytes } of uploads) writeFileSync(resolve(photoDir, filename), bytes);
    save({ ...database, listings });
  } catch (error) {
    removePhotos(uploads.map(upload => upload.url));
    throw error;
  }
  removePhotos(previousPhotos.filter(url => !photos.includes(url)));
  return listing;
}

function sessionToken(req) {
  return /(?:^|; *)fieldstone_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
}

function authenticated(req) {
  return (sessions.get(sessionToken(req)) || 0) > Date.now();
}

function checkRate(map, key, count, duration) {
  const now = Date.now();
  const entry = map.get(key) || { count: 0, until: now + duration };
  if (entry.until <= now) {
    entry.count = 0;
    entry.until = now + duration;
  }
  if (entry.count >= count) throw new RequestError(429, 'Too many attempts. Please try again later.');
  entry.count++;
  map.set(key, entry);
}

const cookie = 'HttpOnly; SameSite=Strict; Path=/api' + (production ? '; Secure' : '');
const digest = value => createHash('sha256').update(value).digest();
setInterval(() => {
  const now = Date.now();
  for (const [token, expiry] of sessions) if (expiry <= now) sessions.delete(token);
  for (const map of [loginAttempts, inquiryAttempts]) {
    for (const [key, entry] of map) if (entry.until <= now) map.delete(key);
  }
}, 60_000).unref();

async function api(req, res, path) {
  const { method } = req;
  if (!['GET', 'HEAD'].includes(method) && req.headers['sec-fetch-site'] === 'cross-site') {
    throw new RequestError(403, 'Request origin is not allowed.');
  }
  if (path === '/api/listings' && method === 'GET') {
    return respond(res, 200, database.listings.filter(listing => listing.status !== 'Draft'));
  }
  const filename = photoPath.exec(path)?.[1];
  if (filename && ['GET', 'HEAD'].includes(method)) {
    const listing = database.listings.find(item => listingPhotos(item).includes(path));
    if (!listing || (listing.status === 'Draft' && !authenticated(req))) {
      throw new RequestError(404, 'Photo not found.');
    }
    let content;
    try {
      content = await readFile(resolve(photoDir, filename));
    } catch (error) {
      if (error.code === 'ENOENT') throw new RequestError(404, 'Photo not found.');
      throw error;
    }
    res.writeHead(200, {
      'Content-Type': photoTypes[extname(filename)],
      'Cache-Control': 'private, no-store',
      'Content-Length': content.length,
    });
    return res.end(method === 'HEAD' ? undefined : content);
  }
  if (path === '/api/contact' && method === 'POST') {
    const data = await readJson(req);
    const name = string(data, 'name', 100);
    const email = string(data, 'email', 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError(400, 'Enter a valid email address.');
    const phone = string(data, 'phone', 40, false);
    const message = string(data, 'message', 4000);
    const property = database.listings.find(item => item.id === data.listingId && item.status !== 'Draft');
    checkRate(inquiryAttempts, req.socket.remoteAddress, 15, 15 * 60_000);
    const inquiry = {
      id: randomUUID(), name, email, phone, message,
      property: property?.title || '',
      createdAt: new Date().toISOString(),
    };
    save({ ...database, inquiries: [inquiry, ...database.inquiries] });
    return respond(res, 201, { saved: true });
  }
  if (path === '/api/admin/session' && method === 'GET') {
    return respond(res, 200, { authenticated: authenticated(req) });
  }
  if (path === '/api/admin/session' && method === 'POST') {
    if (!password) throw new RequestError(503, 'Set an administrator password to enable sign-in.');
    const data = await readJson(req);
    checkRate(loginAttempts, req.socket.remoteAddress, 10, 10 * 60_000);
    if (typeof data.password !== 'string' || !timingSafeEqual(digest(data.password), digest(password))) {
      throw new RequestError(401, 'Incorrect password.');
    }
    loginAttempts.delete(req.socket.remoteAddress);
    sessions.delete(sessionToken(req));
    const token = randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + sessionLifetime);
    res.setHeader('Set-Cookie', `fieldstone_session=${token}; Max-Age=${sessionLifetime / 1000}; ${cookie}`);
    return respond(res, 200, { authenticated: true });
  }
  if (path === '/api/admin/session' && method === 'DELETE') {
    sessions.delete(sessionToken(req));
    res.setHeader('Set-Cookie', `fieldstone_session=; Max-Age=0; ${cookie}`);
    return respond(res, 200, { authenticated: false });
  }
  if (path.startsWith('/api/admin/') && !authenticated(req)) {
    throw new RequestError(401, 'Sign in to continue.');
  }
  if (path === '/api/admin/inquiries' && method === 'GET') return respond(res, 200, database.inquiries);
  if (path === '/api/admin/listings' && method === 'GET') return respond(res, 200, database.listings);
  if (path === '/api/admin/listings' && method === 'POST') {
    const data = await readJson(req, listingLimit);
    if (!authenticated(req)) throw new RequestError(401, 'Sign in to continue.');
    return respond(res, 201, saveListing(data));
  }
  const id = /^\/api\/admin\/listings\/([a-z0-9-]+)$/.exec(path)?.[1];
  if (id && ['PATCH', 'DELETE'].includes(method)) {
    const data = method === 'PATCH' ? await readJson(req, listingLimit) : null;
    if (!authenticated(req)) throw new RequestError(401, 'Sign in to continue.');
    const existing = database.listings.find(item => item.id === id);
    if (!existing) throw new RequestError(404, 'Property not found.');
    if (!data) {
      save({ ...database, listings: database.listings.filter(item => item.id !== id) });
      removePhotos(listingPhotos(existing));
      return respond(res, 200, { deleted: true });
    }
    return respond(res, 200, saveListing(data, existing));
  }
  throw new RequestError(404, 'Route not found.');
}

createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) return await api(req, res, path);
    if (!['GET', 'HEAD'].includes(req.method)) throw new RequestError(405, 'Method not allowed.');
    const file = resolve(publicDir, '.' + (path === '/' || path === '/admin' ? '/index.html' : path));
    const type = contentTypes[extname(file)];
    if (!file.startsWith(publicDir + sep) || !type) throw new RequestError(404, 'Page not found.');
    let content;
    try { content = readFileSync(file); } catch (error) {
      if (['ENOENT', 'EISDIR'].includes(error.code)) throw new RequestError(404, 'Page not found.');
      throw error;
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': content.length });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!res.destroyed) respond(res, error.status || 500, { error: error.status ? error.message : 'Something went wrong.' });
  }
}).listen(Number(process.env.PORT || 3000), host, () => {
  console.log(`Fieldstone running at http://${host}:${process.env.PORT || 3000}`);
});
