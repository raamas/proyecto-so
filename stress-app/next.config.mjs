/** @type {import('next').NextConfig} */
const nextConfig = {
  // Genera una carpeta .next/standalone con un servidor mínimo de Node.
  // El Dockerfile de runtime solo copia esa carpeta.
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // "pg" se ejecuta en el servidor; no debe intentar empaquetarse como
    // módulo del navegador durante el build de Next.
    serverComponentsExternalPackages: ['pg'],
  },
};

export default nextConfig;
