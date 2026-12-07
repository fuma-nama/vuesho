import type { NotionColor } from "./blocks";
import type { CalloutType } from "vuesho/ui/components/callout";
import { cn } from "cn";

export function getNotionColorClassName(color: NotionColor, inline = false): string | undefined {
  const background = inline ? "rounded-sm px-0.5" : "rounded-sm";

  switch (color) {
    case "default":
    case "default_background":
      return;
    case "gray":
      return "text-fd-muted-foreground";
    case "brown":
    case "orange":
      return "text-fd-idea";
    case "yellow":
      return "text-fd-warning";
    case "green":
      return "text-fd-success";
    case "blue":
      return "text-fd-info";
    case "purple":
    case "pink":
      return "text-fd-primary";
    case "red":
      return "text-fd-error";
    case "gray_background":
      return cn(background, "bg-fd-muted text-fd-foreground");
    case "brown_background":
    case "orange_background":
      return cn(background, "bg-fd-idea/15 text-fd-foreground");
    case "yellow_background":
      return cn(background, "bg-fd-warning/15 text-fd-foreground");
    case "green_background":
      return cn(background, "bg-fd-success/15 text-fd-foreground");
    case "blue_background":
      return cn(background, "bg-fd-info/15 text-fd-foreground");
    case "purple_background":
    case "pink_background":
      return cn(background, "bg-fd-primary/10 text-fd-foreground");
    case "red_background":
      return cn(background, "bg-fd-error/15 text-fd-foreground");
  }
}

export function getCalloutType(color: NotionColor): CalloutType | undefined {
  switch (color) {
    case "blue":
    case "blue_background":
      return "info";
    case "yellow":
    case "yellow_background":
    case "orange":
    case "orange_background":
      return "warning";
    case "red":
    case "red_background":
      return "error";
    case "green":
    case "green_background":
      return "success";
    case "purple":
    case "purple_background":
    case "pink":
    case "pink_background":
    case "brown":
    case "brown_background":
      return "idea";
    default:
      return;
  }
}

export function colorAttribute(color: NotionColor): string | undefined {
  return color === "default" || color === "default_background" ? undefined : color;
}
