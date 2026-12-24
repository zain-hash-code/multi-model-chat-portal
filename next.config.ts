import type { NextConfig } from 'next';

const config: NextConfig = {
  output: process.env.STANDALONE ? 'standalone' : undefined, // set by the Dockerfile
  poweredByHeader: false,
  serverExternalPackages: ['pg'],
};

export default config;
