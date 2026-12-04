import type { Next } from "hono";

import { getServiceConfig } from "@/env";
import { DatabaseBindingMissingError } from "@/errors";
import type { AppContext } from "@/hono";
import { createServices } from "@/services";
import { D1SqlDatabase, createSqlStores } from "@/store";

export async function injectRequestContext(c: AppContext, next: Next) {
  const config = getServiceConfig(c);
  const db = c.env?.DB;
  if (!db) {
    throw new DatabaseBindingMissingError();
  }

  c.set("config", config);
  c.set("services", createServices({ stores: createSqlStores(new D1SqlDatabase(db)), config }));
  await next();
}
