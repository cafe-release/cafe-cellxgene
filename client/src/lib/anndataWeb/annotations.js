/* eslint no-underscore-dangle: ["error", { "allow": ["_getColumn", "_setColumn", "_copyFrame", "_columns"] }] */
/** Dictionary-style lazy columns; ordinary table operations use loaded data only. */
export function createAnnotations(adata, axis) {
  return new Proxy(
    {},
    {
      get(_target, key) {
        if (key === "then") return undefined;
        if (key === Symbol.toStringTag) return "AnnDataAnnotations";
        if (typeof key !== "string") return undefined;
        if (key === "column") return (name) => adata._getColumn(axis, name);
        if (key === "keys")
          return () => [
            ...new Set([...(adata.schema?.[axis] || []), ...Object.keys(adata._columns[axis])]),
          ];
        if (key === "columns") return Object.keys(adata._columns[axis]);
        if (key === "index")
          return [...(adata.schema?.[axis === "obs" ? "obsNames" : "varNames"] || [])];
        if (key === "shape")
          return [
            adata.schema?.shape[axis === "obs" ? 0 : 1] || 0,
            Object.keys(adata._columns[axis]).length,
          ];
        if (key === "frame") return adata._copyFrame(axis);
        if (key === "toJSON") return () => adata.toDict()[axis];
        if (Object.hasOwn(adata._columns[axis], key) || adata.schema?.[axis].includes(key)) {
          return adata._getColumn(axis, key);
        }
        // Bind to a copy so inplace Danfo operations cannot silently mutate Redux data.
        const frame = adata._copyFrame(axis);
        const value = frame[key];
        return typeof value === "function" ? (...args) => value.apply(frame, args) : value;
      },
      set(_target, key, value) {
        if (typeof key !== "string") throw new Error("Column names must be strings");
        adata._setColumn(axis, key, value);
        return true;
      },
      deleteProperty() {
        throw new Error("Use adata.invalidate({ field, key }) to remove a local column");
      },
      defineProperty() {
        throw new Error("Assign a column directly instead of defining properties");
      },
    },
  );
}
