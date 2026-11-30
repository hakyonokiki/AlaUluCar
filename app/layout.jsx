import '../public/styles.css';

export const metadata = {
  title: 'AlaUlu — смены для бьюти-мастеров',
  description: 'Находите смены в салонах Москвы или приглашайте мастеров в свою команду.',
  icons: { icon: '/favicon.svg' }
};

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#fbf7f4' };

export default function Layout({ children }) {
  return <html lang="ru"><body>{children}</body></html>;
}
