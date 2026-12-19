import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // 비로그인 공개 랜딩페이지(정적 HTML, public/voucherlog).
  rewrites: async () => [{ source: "/voucherlog", destination: "/voucherlog/index.html" }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
