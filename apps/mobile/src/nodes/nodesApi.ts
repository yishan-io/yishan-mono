import { AuthApiError } from "@/auth/errors";
import { type UserNode, parseUserNodes } from "@/nodes/nodes";

type FetchFunction = (input: string, init?: RequestInit) => Promise<Response>;

/** The relay's REST calls. */
export type NodesApi = {
  /** Lists the user's computers with their live status. A refused token throws an unauthorized AuthApiError. */
  listNodes(accessToken: string): Promise<UserNode[]>;
};

/** Creates the relay REST client. */
export function createNodesApi(relayBaseUrl: string, fetchFunction: FetchFunction = fetch): NodesApi {
  const baseUrl = relayBaseUrl.replace(/\/+$/, "");
  return {
    async listNodes(accessToken) {
      const response = await fetchFunction(`${baseUrl}/api/v1/me/nodes`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) {
        throw new AuthApiError(response.status, `Loading your computers failed (HTTP ${response.status})`);
      }
      const nodes = parseUserNodes(await response.json());
      if (!nodes) {
        throw new AuthApiError(0, "Loading your computers returned no list");
      }
      return nodes;
    },
  };
}
