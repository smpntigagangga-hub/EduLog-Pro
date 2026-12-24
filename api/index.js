import apiHandler from '../netlify/functions/api.mjs';

async function readRawBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) {
      return req.body;
    }
    if (typeof req.body === 'object') {
      return JSON.stringify(req.body);
    }
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  try {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const incomingUrl = new URL(req.url || '/', `${protocol}://${host}`);

    const rewrittenPath = incomingUrl.searchParams.get('__path');
    incomingUrl.searchParams.delete('__path');

    const targetPath = rewrittenPath
      ? rewrittenPath.startsWith('/')
        ? rewrittenPath
        : `/${rewrittenPath}`
      : incomingUrl.pathname;

    const targetUrl = new URL(`${targetPath}${incomingUrl.search}`, `${protocol}://${host}`);

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (key.toLowerCase() === 'host' || key.toLowerCase() === 'content-length') continue;
      if (Array.isArray(value)) {
        for (const item of value) headers.append(key, item);
      } else {
        headers.set(key, String(value));
      }
    }

    const method = (req.method || 'GET').toUpperCase();
    const requestInit = { method, headers };

    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const bodyData = await readRawBody(req);
      if (bodyData && bodyData.length > 0) {
        requestInit.body = bodyData;
        if (!headers.has('content-type')) {
          headers.set('content-type', 'application/json');
        }
      }
    }

    const webRequest = new Request(targetUrl.toString(), requestInit);
    const webResponse = await apiHandler(webRequest);

    res.statusCode = webResponse.status;
    webResponse.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });

    const buf = Buffer.from(await webResponse.arrayBuffer());
    res.end(buf);
  } catch (err) {
    console.error('Vercel API adapter error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: 'Terjadi gangguan pada server Vercel saat memproses permintaan AI.',
      }),
    );
  }
}
