import { QueryClient } from "@tanstack/react-query";

/** The app's one react-query client, shared by the root layout and the actions that invalidate data. */
export const queryClient = new QueryClient();
