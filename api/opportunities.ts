import { handlers } from "../src/server/handlers.ts";

export function GET(request: Request) {
  return handlers().opportunities(request);
}
