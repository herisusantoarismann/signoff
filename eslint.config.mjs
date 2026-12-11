import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

/** Atomic Design: a layer may import only layers below it (docs/CODING_RULES.md §3). */
const higherLayers = (...layers) =>
  layers.map((layer) => ({
    group: [`@/components/${layer}/*`, `../${layer}/*`],
    message: `Atomic Design: this layer must not import from components/${layer} (dependencies only point downward).`,
  }));

/** Server-only modules hold secrets or the service-role client (AGENTS.md invariant 1). */
const serverOnlyModules = [
  {
    group: [
      "@/lib/supabase/admin",
      "@/lib/supabase/server",
      "@/lib/supabase/http",
      "@/lib/supabase/review-http",
      "@/lib/supabase/broadcast",
      "@/lib/security/actor",
      "@/lib/security/extension-tokens",
      "@/lib/security/token-cipher",
      "@/lib/payments/gateway-server",
      "@/lib/notifications/dispatch",
      "@/lib/upload/orphan-cleanup",
    ],
    message: "Server-only module: never import it into components or client code.",
  },
];

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      ".next/**",
      ".next-verify/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "node_modules/**",
      ".impeccable/**",
      ".playwright-mcp/**",
      ".vercel/**",
      "public/pdf/**",
      "next-env.d.ts",
    ],
  },
  {
    rules: {
      // One way to write the common things, so code from different people reads the same.
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
      eqeqeq: ["error", "smart"],
      "prefer-const": "error",
      "no-var": "error",
      "object-shorthand": ["error", "always"],
      "no-console": ["warn", { allow: ["error", "warn"] }],
      // Brand SVGs and signed Supabase URLs are served as-is (`images.unoptimized`), so
      // next/image adds nothing here; see docs/adr/0007.
      "@next/next/no-img-element": "off",
    },
  },
  {
    files: ["src/components/atoms/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [...higherLayers("molecules", "organisms", "templates"), ...serverOnlyModules],
        },
      ],
    },
  },
  {
    files: ["src/components/molecules/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [...higherLayers("organisms", "templates"), ...serverOnlyModules] },
      ],
    },
  },
  {
    files: ["src/components/organisms/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [...higherLayers("templates"), ...serverOnlyModules] },
      ],
    },
  },
  {
    files: ["src/components/templates/**", "src/components/providers/**", "src/lib/a11y/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: serverOnlyModules }],
    },
  },
  {
    // Tests may poke at internals and log freely.
    files: ["src/__tests__/**", "e2e/**"],
    rules: {
      "no-console": "off",
    },
  },
];

export default eslintConfig;
