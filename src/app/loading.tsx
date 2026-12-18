import { BrandLoader } from "@/components/brand-loader";
import { getRequestMessages } from "@/lib/i18n/server";

export default async function RootLoading() {
  const { messages } = await getRequestMessages();

  return (
    <div className="flex min-h-[70vh] w-full items-center justify-center bg-ivory px-4">
      <BrandLoader size="lg" label={messages.loading.app} showLabel />
    </div>
  );
}
