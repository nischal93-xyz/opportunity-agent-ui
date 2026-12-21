import { handlers } from "../src/server/handlers.ts";

export const config = { maxDuration: 60 };

export function POST(request: Request) {
  return handlers().chat(request);
}
