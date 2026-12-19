"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface GuardianSignatureFormProps {
  clientId?: string;
  monthKey?: string;
  returnTo?: "/reports" | "/guardian";
  idPrefix?: string;
  defaultSignerName?: string;
  extraFields?: Record<string, string>;
  action: (formData: FormData) => Promise<void>;
  labels: {
    signerLabel: string;
    signerPlaceholder: string;
    padLabel: string;
    padHint: string;
    clear: string;
    submit: string;
    requiredError: string;
  };
}

export function GuardianSignatureForm({
  clientId,
  monthKey,
  returnTo,
  idPrefix,
  defaultSignerName = "",
  extraFields,
  action,
  labels,
}: GuardianSignatureFormProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const drawingRef = useRef(false);
  const hasStrokeRef = useRef(false);
  const [signerName, setSignerName] = useState(defaultSignerName);
  const [error, setError] = useState<string | null>(null);

  const keyPrefix = idPrefix ?? returnTo ?? "sig";

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getPoint(e);
    ctx.strokeStyle = "#1F2937";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasStrokeRef.current) {
      hasStrokeRef.current = true;
    }
    if (error) setError(null);
  }

  function finishStroke() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasStrokeRef.current && hiddenInputRef.current) {
      hiddenInputRef.current.value = canvas.toDataURL("image/png");
    }
  }

  function handleClear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasStrokeRef.current = false;
    if (hiddenInputRef.current) {
      hiddenInputRef.current.value = "";
    }
    setError(null);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    const canvas = canvasRef.current;
    if (!signerName.trim() || !hasStrokeRef.current || !canvas) {
      e.preventDefault();
      setError(labels.requiredError);
      return;
    }
    // Synchronously serialize the canvas before the browser constructs FormData
    // so even a single stroke submitted immediately never sends an empty value.
    const dataUrl = canvas.toDataURL("image/png");
    if (hiddenInputRef.current) {
      hiddenInputRef.current.value = dataUrl;
    }
  }

  return (
    <form action={action} onSubmit={handleSubmit} className="mt-3 space-y-3">
      {clientId ? <input type="hidden" name="client_id" value={clientId} /> : null}
      {monthKey ? <input type="hidden" name="month_key" value={monthKey} /> : null}
      {returnTo ? <input type="hidden" name="return_to" value={returnTo} /> : null}
      {extraFields
        ? Object.entries(extraFields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))
        : null}
      <input ref={hiddenInputRef} type="hidden" name="signature_data" defaultValue="" />

      <div className="space-y-1.5">
        <Label htmlFor={`signer-${keyPrefix}`}>{labels.signerLabel}</Label>
        <Input
          id={`signer-${keyPrefix}`}
          name="signer_name"
          value={signerName}
          onChange={(e) => {
            setSignerName(e.target.value);
            if (error) setError(null);
          }}
          placeholder={labels.signerPlaceholder}
          maxLength={80}
          className="max-w-xs"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex max-w-sm items-center justify-between gap-2">
          <Label htmlFor={`pad-${keyPrefix}`}>{labels.padLabel}</Label>
          <button
            type="button"
            onClick={handleClear}
            className="text-xs font-medium text-ink-600 underline underline-offset-2 hover:text-ink-900"
          >
            {labels.clear}
          </button>
        </div>
        <canvas
          id={`pad-${keyPrefix}`}
          ref={canvasRef}
          width={320}
          height={112}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={finishStroke}
          aria-label={labels.padLabel}
          className="h-28 w-full max-w-sm touch-none cursor-crosshair rounded-xl border border-ivory-300 bg-white"
        />
        <p className="text-xs text-ink-600">{labels.padHint}</p>
      </div>

      {error ? (
        <p role="alert" className="text-xs font-medium text-danger-ink">
          {error}
        </p>
      ) : null}

      <Button type="submit">{labels.submit}</Button>
    </form>
  );
}
