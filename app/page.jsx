import Market from './market.jsx';

export const dynamic = 'force-dynamic';

export default function Page() {
  return <Market botName={process.env.TELEGRAM_BOT_USERNAME || ''} geocoding={Boolean(process.env.GEOAPIFY_API_KEY)} />;
}
