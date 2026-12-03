import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.{test,spec}.ts"],
    coverage: {
      provider: "v8",
      // 覆盖运行逻辑与驱动层。限定 .ts，以免 V8 尝试解析目录文档。
      include: [
        "src/lib/game/**/*.ts",
        "src/lib/ai/**/*.ts",
        "src/lib/sim/**/*.ts",
        "src/store/**/*.ts",
      ],
      exclude: ["**/*.test.ts"],
      reporter: ["text", "html"],
    },
  },
});
