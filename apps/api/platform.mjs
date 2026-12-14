import express from "express";
import { seedPlatform } from "./seed.mjs";
import { mountState } from "./routes/state.mjs";
import { mountContent } from "./routes/content.mjs";
import { mountAssets } from "./routes/assets.mjs";
import { mountPublish } from "./routes/publish.mjs";
import { mountMigration } from "./routes/migration.mjs";
import { mountDelivery } from "./routes/delivery.mjs";
import { mountSettings } from "./routes/settings.mjs";

// One API surface: every capability is reachable only through /api/v1.
export async function mountPlatform(app, { platform, root }) {
  await seedPlatform(platform, root);
  const context = { platform, root };
  const router = express.Router();
  mountState(router, context);
  mountContent(router, context);
  mountAssets(router, context);
  mountPublish(router, context);
  mountMigration(router, context);
  const delivery = mountDelivery(router, context);
  mountSettings(router, context);
  app.use("/api/v1", router);
  return { close: delivery.close };
}
