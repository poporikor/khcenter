import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireSession } from "@/lib/auth";
import { listClients } from "@/lib/data";
import { ageFromBirthDate, formatBirthDate } from "@/lib/format";
import { formatMessage } from "@/lib/i18n";
import { getRequestMessages } from "@/lib/i18n/server";
import { canManageClients } from "@/lib/validation";

export async function generateMetadata(): Promise<Metadata> {
  const { messages } = await getRequestMessages();
  return { title: messages.clients.metaTitle };
}

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const session = await requireSession();
  const { locale, messages: m } = await getRequestMessages();
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 50);
  const requestedPage = Number.parseInt(params.page ?? "1", 10) || 1;
  const result = await listClients(session, { q, page: requestedPage });
  const canManage = canManageClients(session.role);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  const hrefFor = (page: number) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (page > 1) search.set("page", String(page));
    const value = search.toString();
    return value ? `/clients?${value}` : "/clients";
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-900">{m.clients.title}</h1>
          <p className="mt-1 text-base text-ink-700">
            {session.role === "guardian" ? m.clients.introGuardian : m.clients.introStaff}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant="neutral" className="tabular-nums">
            {formatMessage(m.clients.total, { count: result.total })}
          </Badge>
          {canManage ? (
            <Button asChild>
              <Link href="/clients/new">{m.clients.add}</Link>
            </Button>
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>{m.clients.listTitle}</CardTitle>
            <CardDescription>{m.clients.listDesc}</CardDescription>
          </div>
          <form method="get" action="/clients" className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Input
              name="q"
              defaultValue={q}
              placeholder={m.clients.searchPlaceholder}
              aria-label={m.clients.searchAria}
              className="sm:w-64"
            />
            <Button type="submit" variant="outline" className="sm:w-auto">
              {m.clients.search}
            </Button>
            {q ? (
              <Button asChild variant="ghost">
                <Link href="/clients">{m.clients.showAll}</Link>
              </Button>
            ) : null}
          </form>
        </CardHeader>
        <CardContent>
          {result.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ivory-300 bg-ivory-100/60 px-4 py-12 text-center">
              <p className="text-base font-medium text-ink-900">
                {q ? m.clients.emptySearchTitle : m.clients.emptyNoneTitle}
              </p>
              <p className="mt-1 text-sm text-ink-700">
                {q ? m.clients.emptySearchDesc : m.clients.emptyNoneDesc}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {q ? (
                  <Button asChild variant="outline">
                    <Link href="/clients">{m.clients.showAll}</Link>
                  </Button>
                ) : canManage ? (
                  <Button asChild>
                    <Link href="/clients/new">{m.clients.add}</Link>
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-ivory-300 text-ink-700">
                      <th scope="col" className="px-3 py-3.5 font-semibold">{m.clients.colName}</th>
                      <th scope="col" className="px-3 py-3.5 text-right font-semibold">{m.clients.colBirth}</th>
                      <th scope="col" className="px-3 py-3.5 font-semibold">{m.clients.colTherapist}</th>
                      <th scope="col" className="px-3 py-3.5 font-semibold">{m.clients.colGuardian}</th>
                      <th scope="col" className="px-3 py-3.5 text-right font-semibold">{m.clients.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.items.map((client) => (
                      <tr key={client.id} className="border-b border-ivory-200 last:border-0 hover:bg-sage-25">
                        <td className="px-3 py-3">
                          <Link
                            href={`/clients/${client.id}`}
                            className="inline-flex min-h-11 items-center font-semibold text-ink-900 underline-offset-4 hover:underline"
                          >
                            {client.name}
                          </Link>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-ink-700">
                          {formatBirthDate(client.birthDate, locale)}
                          <span className="ml-1 text-xs">
                            {formatMessage(m.clients.ageLabel, { age: ageFromBirthDate(client.birthDate) })}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-ink-700">{client.therapistName ?? m.clients.unassigned}</td>
                        <td className="px-3 py-3 text-ink-700">
                          {formatMessage(m.clients.guardianNames, {
                            names: client.guardianNames || m.clients.unlinked,
                          })}
                          <span className="ml-1 text-xs tabular-nums">
                            ({formatMessage(m.clients.guardianCount, { count: client.guardianCount })})
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <Badge variant={client.status === "active" ? "success" : "neutral"}>
                            {m.status.client[client.status as keyof typeof m.status.client] ?? client.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-ivory-200 sm:hidden">
                {result.items.map((client) => (
                  <li key={client.id} className="py-4">
                    <div className="flex items-center justify-between gap-3">
                      <Link
                        href={`/clients/${client.id}`}
                        className="inline-flex min-h-11 items-center text-base font-semibold text-ink-900 underline-offset-4 hover:underline"
                      >
                        {client.name}
                      </Link>
                      <Badge variant={client.status === "active" ? "success" : "neutral"}>
                        {m.status.client[client.status as keyof typeof m.status.client] ?? client.status}
                      </Badge>
                    </div>
                    <div className="mt-1 flex items-end justify-between gap-3">
                      <div>
                        <p className="text-sm text-ink-700">
                          {formatMessage(m.clients.ageLabel, { age: ageFromBirthDate(client.birthDate) })} ·{" "}
                          {client.therapistName ?? m.clients.unassigned}
                        </p>
                        <p className="mt-0.5 text-sm text-ink-700">
                          {formatMessage(m.clients.guardianNames, {
                            names: client.guardianNames || m.clients.unlinked,
                          })}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm tabular-nums text-ink-700">
                        {formatMessage(m.clients.guardianCount, { count: client.guardianCount })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ivory-200 pt-4 text-sm">
                <span className="text-ink-700">
                  {formatMessage(m.clients.pageOf, { page: result.page, total: totalPages })}
                </span>
                <div className="flex gap-2">
                  {result.page > 1 ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={hrefFor(result.page - 1)}>{m.common.previous}</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled>
                      {m.common.previous}
                    </Button>
                  )}
                  {result.page < totalPages ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={hrefFor(result.page + 1)}>{m.common.next}</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled>
                      {m.common.next}
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
