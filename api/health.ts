import { handlers } from "../src/server/handlers.ts";

export function GET() {
  return handlers().health();
}
