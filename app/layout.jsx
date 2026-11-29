import 'leaflet/dist/leaflet.css';
import '../public/styles.css';

export const metadata = {
  title: 'AlaUluCar — попутки по России',
  description: 'Найдите попутку между городами России или предложите свободные места в своей машине.',
  icons: { icon: '/favicon.svg' }
};

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f5f7f4' };

export default function Layout({ children }) {
  return <html lang="ru"><body>{children}</body></html>;
}
