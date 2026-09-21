import { setDefaultModel, loadProjectConfig } from "file://G:/KimiData/kimi/workspace/penguin-harness/packages/core/dist/index.js";
const root = process.env.PENGUIN_HOME || (process.env.USERPROFILE + "/.penguin/data");
await setDefaultModel(root, "default_project", { provider: "custom", model_id: "glm-5.3" });
const cfg = await loadProjectConfig(root, "default_project");
console.log("default:", JSON.stringify(cfg.default_model));
