import { nonEmptyStringSchema, orgIdParamSchema } from "@/validation/common";
import { z } from "zod";

export const createOrganizationBodySchema = z.object({
  name: nonEmptyStringSchema,
  memberUserIds: z.array(nonEmptyStringSchema).optional().default([]),
});

export { orgIdParamSchema as organizationParamsSchema };

export type CreateOrganizationBodyInput = z.infer<typeof createOrganizationBodySchema>;
export type OrganizationParamsInput = z.infer<typeof orgIdParamSchema>;
