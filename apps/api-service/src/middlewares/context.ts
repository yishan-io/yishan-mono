import type { Next } from "hono";

import { getServiceConfig } from "@/env";
import { DataBucketMissingError } from "@/errors";
import type { AppContext } from "@/hono";
import { createServices } from "@/services";
import { createStores } from "@/store";
import { R2BlobBucket } from "@/store/blob/r2-bucket";

export async function injectRequestContext(c: AppContext, next: Next) {
  const config = getServiceConfig(c);
  const bucket = c.env?.DATA;
  if (!bucket) {
    throw new DataBucketMissingError();
  }

  c.set("config", config);
  c.set("services", createServices({ stores: createStores(new R2BlobBucket(bucket)), config }));
  await next();
}
