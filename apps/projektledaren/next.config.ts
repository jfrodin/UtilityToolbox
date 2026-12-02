import type { NextConfig } from 'next';
const config: NextConfig = {
  output: 'standalone',
  serverExternalPackages: ['pg', '@electric-sql/pglite'],
};
export default config;
