/** The default home's per-project context link. */
export const defaultContextLinkName = ".my-context";

/** The command-line switch that hands the window's preload the context link name. */
export const contextLinkArgument = "--yishan-context-link=";

/** Reads the context link name from the preload's argv, falling back to the default home's. */
export function contextLinkFromArgv(argv: readonly string[]): string {
  const value = argv.find((arg) => arg.startsWith(contextLinkArgument))?.slice(contextLinkArgument.length);
  return value || defaultContextLinkName;
}
