import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).config({
  site: { name: "Vapor", description: "Vapor components in Vuesho" },
});
