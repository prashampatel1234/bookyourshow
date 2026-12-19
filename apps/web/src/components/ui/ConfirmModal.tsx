"use client";

import { useState, type ReactNode } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  onClose: () => void;
  /** The dialog closes when this settles; report failures (toast) inside it. */
  onConfirm: () => Promise<void>;
}

export function ConfirmModal({
  isOpen,
  title,
  children,
  confirmLabel,
  cancelLabel = "Keep it as is",
  variant = "danger",
  onClose,
  onConfirm,
}: ConfirmModalProps) {
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      onClose();
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <div className="mb-6">{children}</div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button variant="secondary" className="flex-1 !text-card-ink hover:!bg-card-ink hover:!text-white" onClick={onClose}>{cancelLabel}</Button>
        <Button variant={variant} className="flex-1" onClick={confirm} isLoading={busy}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}
