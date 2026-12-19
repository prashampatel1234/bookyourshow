"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** QR code for the ticket. Encodes only the booking ID (no personal data). */
export function TicketQr({ value }: { value: string }) {
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    QRCode.toString(value, {
      type: "svg",
      margin: 0,
      errorCorrectionLevel: "M",
      color: { dark: "#2a0a12ff", light: "#00000000" },
    })
      .then(setSvg)
      .catch(() => setSvg(null));
  }, [value]);

  return (
    <div
      className="h-36 w-36 bg-white p-2.5"
      role="img"
      aria-label={`QR code for booking ${value}`}
      // qrcode returns a self-contained SVG string built from `value` only
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
