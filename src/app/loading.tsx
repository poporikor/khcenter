import { BrandLoadingScreen } from "@/components/brand-loading-screen";
import { getRequestMessages } from "@/lib/i18n/server";

export default async function RootLoading() {
  const { messages } = await getRequestMessages();

  return <BrandLoadingScreen label={messages.loading.app} fullPage />;
}
