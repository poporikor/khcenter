import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { formatMessage, type Locale } from "@/lib/i18n";

export interface SignatureEvidenceProps {
  locale: Locale;
  signedLabel: string;
  signedAt: string;
  signerName?: string | null;
  methodLabel?: string | null;
  version?: number | null;
  signatureDataUrl?: string | null;
  signatureSha256?: string | null;
  contentSha256?: string | null;
  labels: {
    previewAlt: string;
    imageHash: string;
    contentHash: string;
    version: string;
  };
}

export function SignatureEvidence({
  locale,
  signedLabel,
  signedAt,
  signerName,
  methodLabel,
  version,
  signatureDataUrl,
  signatureSha256,
  contentSha256,
  labels,
}: SignatureEvidenceProps) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="success">{signedLabel}</Badge>
        {version != null ? (
          <Badge variant="neutral">{formatMessage(labels.version, { version })}</Badge>
        ) : null}
        {methodLabel ? <Badge variant="info">{methodLabel}</Badge> : null}
        <span className="text-xs tabular-nums text-ink-700">
          {formatDateTime(new Date(signedAt), locale)}
        </span>
        {signerName ? <span className="text-xs font-medium text-ink-900">({signerName})</span> : null}
      </div>

      {signatureDataUrl ? (
        <div className="inline-block rounded-lg border border-ivory-300 bg-white p-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={signatureDataUrl}
            alt={labels.previewAlt}
            className="h-14 w-auto max-w-[200px] object-contain"
          />
        </div>
      ) : null}

      {signatureSha256 || contentSha256 ? (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600">
          {signatureSha256 ? (
            <div className="flex items-center gap-1">
              <dt className="font-medium">{labels.imageHash}:</dt>
              <dd className="font-mono tabular-nums">{signatureSha256.slice(0, 12)}…</dd>
            </div>
          ) : null}
          {contentSha256 ? (
            <div className="flex items-center gap-1">
              <dt className="font-medium">{labels.contentHash}:</dt>
              <dd className="font-mono tabular-nums">{contentSha256.slice(0, 12)}…</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}
