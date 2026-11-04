"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconAction } from "@/components/ui/icon-action";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  closeLabel?: string;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  offsetBottom?: number;
}

export function BottomSheet({
  open,
  onClose,
  title,
  closeLabel = "סגור",
  children,
  className,
  contentClassName,
  offsetBottom = 0,
}: BottomSheetProps) {
  const titleId = React.useId();

  React.useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <>
      {open && (
        <button
          type="button"
          className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm"
          onClick={onClose}
          aria-label={closeLabel}
        />
      )}
      <div
        className={cn(
          "fixed inset-x-0 z-[95] transition-transform duration-300 ease-out motion-reduce:transition-none",
          open ? "translate-y-0" : "translate-y-full pointer-events-none",
        )}
        style={{
          bottom: offsetBottom,
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-hidden={!open}
        aria-labelledby={title ? titleId : undefined}
      >
        <div
          className={cn(
            "glass mx-3 mb-2 rounded-3xl overflow-hidden shadow-2xl overscroll-contain",
            className,
          )}
        >
          {title && (
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <h2 id={titleId} className="text-sm font-semibold text-foreground">
                {title}
              </h2>
              <IconAction ariaLabel={closeLabel} onClick={onClose}>
                <X />
              </IconAction>
            </div>
          )}
          <div className={contentClassName}>{children}</div>
        </div>
      </div>
    </>
  );
}
