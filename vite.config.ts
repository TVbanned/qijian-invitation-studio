import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command }) => {
  const repositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1];
  const productionBase =
    process.env.GITHUB_ACTIONS === "true" && repositoryName
      ? `/${repositoryName}/`
      : "/invitation/";

  return {
    plugins: [react()],
    base: command === "build" ? productionBase : "/",
    server: {
      host: "0.0.0.0",
      port: 4173,
      watch: {
        ignored: ["**/.qa/**", "**/output/**"],
      },
    },
  };
});
