import * as React from "react";
import { IconButton, type IconButtonProps } from "@/components/ui/icon-button";

interface IconActionProps extends Omit<IconButtonProps, "aria-label"> {
  ariaLabel: string;
}

export const IconAction = React.forwardRef<HTMLButtonElement, IconActionProps>(
  ({ ariaLabel, ...props }, ref) => (
    <IconButton ref={ref} aria-label={ariaLabel} {...props} />
  ),
);

IconAction.displayName = "IconAction";
