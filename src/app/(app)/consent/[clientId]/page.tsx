import { redirect } from "next/navigation";

export default async function ConsentIndexPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = await params;
  redirect(`/consent/${clientId}/privacy`);
}
