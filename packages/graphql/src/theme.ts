import type { PluginTheme } from "vuesho/client";
import type { GraphQLPluginTypes } from "@vuesho/graphql";

/** The theme that `graphqlPlugin()` brings. Only the pages with a GraphQL body load `GraphQLPage`. */
export default {
  bodies: {
    graphql: () => import("./ui/press").then((mod) => mod.GraphQLPage),
  },
} satisfies PluginTheme<GraphQLPluginTypes>;
