import { StatusCodes } from "http-status-codes";

import type { AppContext } from "@/hono";

export async function meHandler(c: AppContext) {
  const sessionUser = c.get("sessionUser");
  const user = await c.get("services").user.getById(sessionUser.id);
  if (!user) {
    return c.json({ error: "User not found" }, StatusCodes.NOT_FOUND);
  }
  return c.json({ user });
}
