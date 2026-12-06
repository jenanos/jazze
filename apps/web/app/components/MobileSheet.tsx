"use client";

import type { ReactNode } from "react";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@repo/ui/drawer";
import { cn } from "@repo/ui/utils";

type MobileSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Extra content on the right of the title row, e.g. a reset button. */
  headerAction?: ReactNode;
  children: ReactNode;
  className?: string;
};

/**
 * A bottom sheet for secondary controls on small screens: drag it down or tap
 * outside to close. The surface is opaque in every theme (the "Tynn Is"
 * background is transparent) and pads itself above the Android gesture bar.
 */
export function MobileSheet({
  open,
  onOpenChange,
  title,
  description,
  headerAction,
  children,
  className,
}: MobileSheetProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        // Radix asks for an explicit undefined when there is no description.
        {...(description ? {} : { "aria-describedby": undefined })}
        className="max-h-[85dvh] border-border bg-sidebar text-sidebar-foreground data-[vaul-drawer-direction=bottom]:max-h-[85dvh]"
      >
        <DrawerHeader className="flex-row items-center justify-between gap-3 px-4 pb-2 pt-3 text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
          <div className="min-w-0">
            <DrawerTitle className="text-base">{title}</DrawerTitle>
            {description ? (
              <DrawerDescription className="text-xs">
                {description}
              </DrawerDescription>
            ) : null}
          </div>
          {headerAction}
        </DrawerHeader>
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]",
            className,
          )}
        >
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
