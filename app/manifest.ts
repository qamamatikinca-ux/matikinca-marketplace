import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LoadLink",
    short_name: "LoadLink",
    description: "South African logistics marketplace",
    id: "/",
    scope: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f9fa",
    theme_color: "#f8f9fa",
    icons: [
      { src: "/images/loadlink-app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/images/loadlink-app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
