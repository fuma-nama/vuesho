import type { AuthProvider } from "@vuesho/openapi/playground";
import MutualTLSNote from "./MutualTLSNote.vue";
import OAuthRows from "./OAuthRows.vue";

/** The rows of OAuth and mutual TLS schemes in the built-in UI, after the providers of the page. */
export const builtinAuthProviders: AuthProvider[] = [
  {
    // These schemes are authorized in a panel.
    on: ({ scheme }) => scheme.type === "oauth2" || scheme.type === "openIdConnect",
    render: OAuthRows,
  },
  {
    // They have no value, since the browser presents a client certificate.
    on: ({ scheme }) => scheme.type === "mutualTLS",
    render: MutualTLSNote,
  },
];
