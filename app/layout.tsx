import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Kaspa News Reproduction',
  description: 'Twitter-only Kaspa ecosystem dashboard reproduced with Next.js, React, and Tailwind.',
  manifest: '/manifest.json',
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    title: 'Kaspa News Reproduction',
    description: 'Twitter-only Kaspa ecosystem dashboard.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="safe-area-body">
        {children}
      </body>
    </html>
  );
}
