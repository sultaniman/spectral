import { createMDX } from 'fumadocs-mdx/next';

/** @type {import('next').NextConfig} */
const config = {
  basePath: process.env.NEXT_PUBLIC_DOCS_BASE_PATH ?? '',
  output: 'export',
  trailingSlash: true,
};

export default createMDX()(config);
