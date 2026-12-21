import { handlers } from "../../src/server/handlers.ts";

export const config = { maxDuration: 30 };

export function POST(request: Request) {
  return handlers().resumeParse(request);
}
