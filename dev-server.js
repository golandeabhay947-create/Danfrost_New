const http = require('http');
const fs = require('fs');
const path = require('path');

// Load .env.local into process.env for local development
const envPath = path.join(__dirname, '.env.local');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function enhanceRes(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify(data));
  };
  return res;
}

const PORT = process.env.PORT || 3000;

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  // 1. Route /api/* to Vercel serverless functions in ./api/ (matches vercel.json rewrites)
  if (pathname.startsWith('/api/')) {
    req.query = Object.fromEntries(parsedUrl.searchParams.entries());
    let fnPath = path.join(__dirname, `${pathname.slice(1)}.js`);

    if (pathname.startsWith('/api/admin/')) {
      req.query.action = pathname.slice('/api/admin/'.length);
      fnPath = path.join(__dirname, 'api', 'admin.js');
    } else if (pathname.startsWith('/api/cms/')) {
      req.query.resource = pathname.slice('/api/cms/'.length);
      fnPath = path.join(__dirname, 'api', 'cms.js');
    }

    if (!fnPath.startsWith(path.join(__dirname, 'api')) || !fs.existsSync(fnPath)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'API route not found' }));
    }

    enhanceRes(res);

    try {
      delete require.cache[require.resolve(fnPath)];
      const handler = require(fnPath);
      await handler(req, res);
    } catch (err) {
      console.error('API Error:', err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err.message || 'Internal server error' }));
      }
    }
    return;
  }

  // 2. Serve static files (with cleanUrls and directory index.html support like Vercel)
  let filePath = path.join(__dirname, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(__dirname)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    const dirIndex = path.join(filePath, 'index.html');
    if (fs.existsSync(dirIndex)) {
      filePath = dirIndex;
    } else {
      res.statusCode = 404;
      return res.end('Not found');
    }
  } else if (!fs.existsSync(filePath)) {
    const htmlCandidate = `${filePath}.html`;
    if (fs.existsSync(htmlCandidate) && fs.statSync(htmlCandidate).isFile()) {
      filePath = htmlCandidate;
    } else if (/^\/[a-z0-9-]+$/i.test(pathname)) {
      // Dynamic CMS page fallback (matches Vercel route)
      req.query = { ...Object.fromEntries(parsedUrl.searchParams.entries()), slug: pathname.slice(1) };
      enhanceRes(res);
      const pageHandlerPath = path.join(__dirname, 'api', 'page.js');
      delete require.cache[require.resolve(pageHandlerPath)];
      return require(pageHandlerPath)(req, res);
    } else {
      res.statusCode = 404;
      return res.end('Not found');
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`Danfrost local server running at http://localhost:${PORT}`);
});
