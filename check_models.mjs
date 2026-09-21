import { loadProjectConfig } from "file://G:/KimiData/kimi/workspace/penguin-harness/packages/core/dist/index.js";
const root = process.env.PENGUIN_HOME || (process.env.USERPROFILE + "/.penguin/data");
const cfg = await loadProjectConfig(root, "default_project");
console.log("default_model:", JSON.stringify(cfg.default_model));
console.log("model count:", cfg.models.length);
// Show all models with their provider and api_key status
for (const m of cfg.models) {
  const hasKey = m.api_key ? "HAS_KEY(" + m.api_key.slice(-6) + ")" : "NO_KEY";
  const isDefault = cfg.default_model?.provider === m.provider && cfg.default_model?.model_id === m.model_id;
  console.log(`${isDefault ? "*" : " "} ${m.provider}/${m.model_id} ${hasKey}`);
}
