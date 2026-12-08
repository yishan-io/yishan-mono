import { RELAY_BASE_URL } from "@/config";
import { createNodesApi } from "@/nodes/nodesApi";

/** The app's one relay REST client. */
export const nodesApi = createNodesApi(RELAY_BASE_URL);
