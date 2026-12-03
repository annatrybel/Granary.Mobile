const backendOrigin = (process.env.BACKEND_ORIGIN ?? '')
  .trim()
  .replace(/\/+$/, '');

const connectSrc = backendOrigin ? `'self' ${backendOrigin}` : `'self'`;

export const config = {
  headers: [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
      ],
    },
    {
      source: '/((?!ngsw-worker\\.js$).*)',
      headers: [
        {
          key: 'Content-Security-Policy',
          value: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src ${connectSrc}; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`,
        },
      ],
    },
    {
      source: '/ngsw-worker.js',
      headers: [
        {
          key: 'Content-Security-Policy',
          value:
            "default-src 'self'; script-src 'self'; connect-src 'self' https:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        },
        { key: 'Cache-Control', value: 'no-cache' },
      ],
    },
    {
      source: '/config.json',
      headers: [{ key: 'Cache-Control', value: 'no-store' }],
    },
  ],
  rewrites: [
    ...(backendOrigin
      ? [
          { source: '/api/(.*)', destination: `${backendOrigin}/api/$1` },
          { source: '/uploads/(.*)', destination: `${backendOrigin}/uploads/$1` },
          { source: '/images/(.*)', destination: `${backendOrigin}/images/$1` },
        ]
      : []),
    { source: '/(.*)', destination: '/index.html' },
  ],
};