/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Servimos direto com `next start` (via túnel Cloudflare), não em Docker.
  // Por isso NÃO usamos output:'standalone' (que exige `node server.js` +
  // cópia manual de .next/static e public). Se for empacotar em Docker um dia,
  // reative `output: 'standalone'`.
  outputFileTracingRoot: undefined,
  experimental: {
    // Permite ajustar limite de body em route handlers (PDF upload)
    serverActions: {
      bodySizeLimit: '25mb',
    },
  },
};

module.exports = nextConfig;
