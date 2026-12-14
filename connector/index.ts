// Supabase Edge Function «priem-mcp»: ИИ-коннектор (MCP) для Claude и ChatGPT.
// Собирается командой: python -m backend.build_connector (копирует engine.js, report.js и анкету).
import { createHandler, makeRpc } from "./mcp.js";
import form from "./form.js";

const rpc = makeRpc(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "");
Deno.serve(createHandler({ rpc, form }));
