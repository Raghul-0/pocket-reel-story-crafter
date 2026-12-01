import { createFileRoute } from "@tanstack/react-router";
import { ClipEditor } from "@/components/ClipEditor";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Framecut — Video Clip Editor" },
      { name: "description", content: "Trim local videos and add text, music, and a logo in Framecut." },
      { property: "og:title", content: "Framecut — Video Clip Editor" },
      { property: "og:description", content: "A focused workspace for turning local footage into short clips." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <ClipEditor />;
}
