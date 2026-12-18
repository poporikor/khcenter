"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface GuardianSignatureFormProps {
  clientId: string;
  monthKey: string;
  returnTo: "/reports" | "/guardian";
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
  action,
  labels,
}: GuardianSignatureFormProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [signerName, setSignerName] = useState("");
  const [hasStroke, setHasStroke] = useState(false);
  const [signatureData, setSignatureData] = useState("");
  const [error, setError] = useState<string | null>(null);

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
    if (!hasStroke) setHasStroke(true);
    if (error) setError(null);
  }

  function finishStroke() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasStroke) {
      setSignatureData(canvas.toDataURL("image/png"));
    }
  }

  function handleClear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
    setSignatureData("");
    setError(null);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (!signerName.trim() || !hasStroke) {
      e.preventDefault();
      setError(labels.requiredError);
      return;
    }
    const canvas = canvasRef.current;
    if (canvas && !signatureData) {
      setSignatureData(canvas.toDataURL("image/png"));
    }
  }

  return (
    <form action={action} onSubmit={handleSubmit} className="mt-3 space-y-3">
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="month_key" value={monthKey} />
      <input type="hidden" name="return_to" value={returnTo} />
      <input type="hidden" name="signature_data" value={signatureData} />

      <div className="space-y-1.5">
        <Label htmlFor={`signer-${returnTo}`}>{labels.signerLabel}</Label>
        <Input
          id={`signer-${returnTo}`}
          name="signer_name"
          value={signerName}
          onChange={(e) => {
            setSignerName(e.target.value);
            if (error) setError(null);
          }}
          placeholder={labels.signerPlaceholder}
          maxLength={60}
          className="max-w-xs"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 max-w-sm">
          <Label htmlFor={`pad-${returnTo}`}>{labels.padLabel}</Label>
          <button
            type="button"
            onClick={handleClear}
            className="text-xs font-medium text-ink-600 underline underline-offset-2 hover:text-ink-900"
          >
            {labels.clear}
          </button>
        </div>
        <canvas
          id={`pad-${returnTo}`}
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
