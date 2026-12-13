import type { Metadata } from 'next';

import './globals.css';

export const metadata: Metadata = {
  title: 'Servidor de Aplicaciones Bajo Estrés',
  description:
    'Laboratorio de Sistemas Operativos: CPU, RAM, disco y bloqueos en 4 contenedores Docker.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
