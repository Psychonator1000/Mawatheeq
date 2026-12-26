"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { useEffect } from "react"
import { useLook } from "@/lib/use-look"

/**
 * The messages wait while the mouse is over them. One that goes away under the mouse takes the news of its leaving with
 * it, and the others then stayed on the screen for good (seen 26 December 2026); the next thing the mouse passes over
 * outside them says it has left.
 */
const mouseLeft = (e: MouseEvent) => {
  if ((e.target as Element | null)?.closest?.("[data-sonner-toaster]")) return
  for (const list of document.querySelectorAll("[data-sonner-toaster]"))
    if (list.querySelector('[data-sonner-toast][data-expanded="true"]'))
      list.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }))
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme(), look = useLook()
  useEffect(() => {
    document.addEventListener("mouseover", mouseLeft)
    return () => document.removeEventListener("mouseover", mouseLeft)
  }, [])

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className={"toaster group" + (look === "desk" ? " dk-toasts" : "")}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
