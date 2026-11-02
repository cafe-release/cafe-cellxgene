/** Transport only: no second cache, host bridge, or display-coordinate conversion. */
export function createCafeAdapter({ request, baseUrl = "/api/cafe/anndata" } = {}) {
  const transport =
    request ||
    (async (path, options = {}) => {
      const response = await fetch(baseUrl + path, options);
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const error = new Error(body.error || `AnnData request failed: ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return response.json();
    });
  const read = (field, query, revision) =>
    transport("/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ field, ...query, revision }),
    });
  return {
    getMetadata: () => transport("/metadata", { cache: "no-store" }),
    getObs: (key, revision) => read("obs", { key }, revision),
    getVar: (key, revision) => read("var", { key }, revision),
    getExpression: ({ genes }, revision) => read("X", { genes }, revision),
    getEmbedding: (key, revision) => read("obsm", { key }, revision),
    getUns: (path, revision) => read("uns", { path }, revision),
  };
}
