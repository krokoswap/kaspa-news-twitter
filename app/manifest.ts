import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Kaspa News Reproduction',
    short_name: 'Kaspa News',
    description: 'Twitter-only Kaspa ecosystem dashboard.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0A0B0F',
    theme_color: '#49E9B9',
    icons: [],
  };
}
