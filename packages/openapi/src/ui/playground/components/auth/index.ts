import type { AuthProvider } from "@vuesho/openapi/playground";
import MutualTLSNote from "./MutualTLSNote.vue";
import OAuthRows from "./OAuthRows.vue";

export const builtinAuthProviders: AuthProvider[] = [
  {
    on: ({ scheme }) => scheme.type === "oauth2" || scheme.type === "openIdConnect",
    render: OAuthRows,
  },
  {
    on: ({ scheme }) => scheme.type === "mutualTLS",
    render: MutualTLSNote,
  },
];
