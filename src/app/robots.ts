import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/demo"],
        disallow: [
          "/r/",
          "/api/",
          "/dashboard",
          "/projects/",
          "/settings",
          "/login",
          "/reset-password",
          "/auth/",
        ],
      },
    ],
  };
}
