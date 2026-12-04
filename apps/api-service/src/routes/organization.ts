import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";

import {
  createOrganizationHandler,
  deleteOrganizationHandler,
  leaveOrganizationHandler,
  listOrganizationMembersHandler,
  listOrganizationsHandler,
} from "@/handlers/organization";
import type { AppEnv } from "@/hono";
import { requireOrganizationMemberFromParam } from "@/middlewares/organization-access";
import { validationErrorResponse } from "@/validation/error-response";
import { createOrganizationBodySchema, organizationParamsSchema } from "@/validation/organization";

export const organizationRouter = new Hono<AppEnv>();

organizationRouter.get("/orgs", listOrganizationsHandler);
organizationRouter.post("/orgs", zValidator("json", createOrganizationBodySchema, validationErrorResponse), (c) =>
  createOrganizationHandler(c, c.req.valid("json")),
);
organizationRouter.delete(
  "/orgs/:orgId",
  requireOrganizationMemberFromParam,
  zValidator("param", organizationParamsSchema, validationErrorResponse),
  (c) => deleteOrganizationHandler(c, c.req.valid("param")),
);
organizationRouter.get(
  "/orgs/:orgId/members",
  requireOrganizationMemberFromParam,
  zValidator("param", organizationParamsSchema, validationErrorResponse),
  (c) => listOrganizationMembersHandler(c, c.req.valid("param")),
);
organizationRouter.post(
  "/orgs/:orgId/leave",
  requireOrganizationMemberFromParam,
  zValidator("param", organizationParamsSchema, validationErrorResponse),
  (c) => leaveOrganizationHandler(c, c.req.valid("param")),
);
