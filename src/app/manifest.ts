import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "경희언어발달센터 운영",
    short_name: "경희센터",
    description: "아동·보호자·일정·회기 일지를 한 곳에서 관리하는 센터 운영 MVP",
    start_url: "/",
    display: "standalone",
    background_color: "#FBF9F4",
    theme_color: "#4C7460",
    lang: "ko",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
