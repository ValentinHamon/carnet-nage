// Tests « verifier-iphone » : moteur WebKit (Safari), iPhone 15.
// Lancer : npm test (réutilise le serveur local s'il tourne déjà sur le port 8080).
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  workers: 1,
  reporter: "list",
  use: { ...devices["iPhone 15"], browserName: "webkit", baseURL: "http://localhost:8080/" },
  webServer: { command: "python3 -m http.server 8080", url: "http://localhost:8080/", reuseExistingServer: true }
});
