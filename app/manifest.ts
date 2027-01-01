import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OpenCite — Visual Research Studio",
    short_name: "OpenCite",
    description:
      "Search real scholarly papers, follow citation maps, and study ideas until they stick.",
    start_url: "/",
    display: "standalone",
    background_color: "#070913",
    theme_color: "#070913",
    orientation: "any",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
