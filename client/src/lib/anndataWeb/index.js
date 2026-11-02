// Danfo exposes package exports without a legacy main; the ESLint node resolver lacks exports support.
// eslint-disable-next-line import/no-unresolved
import { DataFrame, Series, NDframe } from "danfojs";
import { createCache } from "./cache";
import { createAnnotations } from "./annotations";

function offsets(source, target) {
  if (
    !Array.isArray(source) ||
    source.length !== target.length ||
    new Set(source).size !== source.length
  ) {
    throw new Error("Invalid or duplicate axis index");
  }
  const positions = new Map(source.map((id, i) => [id, i]));
  return target.map((id) => {
    if (!positions.has(id)) throw new Error("Axis index does not match dataset");
    return positions.get(id);
  });
}

function table(columns, index) {
  return Object.keys(columns).length
    ? new DataFrame(columns, { index: [...index] })
    : new DataFrame([]);
}

/** Lazy remote reads and local edits. Neither setters nor snapshots persist to the server. */
export class AnnData {
  constructor({ adapter, cacheOptions, onChange } = {}) {
    if (!adapter) throw new Error("An adapter is required");
    this.adapter = adapter;
    this.cache = createCache(cacheOptions);
    this._generation = 0;
    this._epochs = {};
    this._columns = { obs: {}, var: {} };
    this._frames = { obs: table({}, []), var: table({}, []) };
    this._annotations = {
      obs: createAnnotations(this, "obs"),
      var: createAnnotations(this, "var"),
    };
    this._payloads = { X: {}, obsm: {}, uns: {} };
    this.onChange = onChange;
    this.schema = null;
    this._initializing = null;
    this.X = { get: (query) => this._expression(query) };
    this.obsm = {
      keys: () => [...this._metadata().obsm],
      get: (key) => this._embedding(key),
    };
    this.uns = { get: (path) => this._uns(path) };
  }

  _metadata() {
    if (!this.schema) throw new Error("Call initialize() before reading data");
    return this.schema;
  }

  get shape() {
    return [...this._metadata().shape];
  }

  get obsNames() {
    return [...this._metadata().obsNames];
  }

  get varNames() {
    return [...this._metadata().varNames];
  }

  get obs() {
    return this._annotations.obs;
  }

  set obs(value) {
    this._setTable("obs", value);
  }

  get var() {
    return this._annotations.var;
  }

  set var(value) {
    this._setTable("var", value);
  }

  toDict() {
    const metadata = this.schema;
    const snapshot = {
      datasetId: metadata?.datasetId || null,
      revision: metadata?.revision || null,
      shape: metadata ? [...metadata.shape] : null,
      obsNames: metadata?.obsNames || [],
      varNames: metadata?.varNames || [],
      schema: metadata,
      obs: this._columns.obs,
      var: this._columns.var,
      ...this._payloads,
    };
    return JSON.parse(
      JSON.stringify(snapshot, (_key, value) =>
        ArrayBuffer.isView(value) ? Array.from(value) : value,
      ),
    );
  }

  _emit() {
    if (typeof this.onChange === "function") this.onChange(this.toDict());
  }

  async _getColumn(axis, key) {
    this._metadata();
    if (!Object.hasOwn(this._columns[axis], key)) await this._loadTable(axis, [key]);
    const index = this.schema[axis === "obs" ? "obsNames" : "varNames"];
    return new Series([...this._columns[axis][key]], { index: [...index] });
  }

  _copyFrame(axis) {
    const index = this.schema?.[axis === "obs" ? "obsNames" : "varNames"] || [];
    return table(
      Object.fromEntries(
        Object.entries(this._columns[axis]).map(([key, values]) => [key, [...values]]),
      ),
      index,
    );
  }

  _setColumn(axis, key, value) {
    const metadata = this._metadata();
    const index = metadata[axis === "obs" ? "obsNames" : "varNames"];
    let values;
    if (value instanceof NDframe && value.ndim === 1) {
      values = offsets(value.index, index).map((i) => value.values[i]);
    } else if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      values = Array.from(value);
    } else {
      throw new Error("Assign an array, TypedArray or Danfo Series");
    }
    if (values.length !== index.length) throw new Error("Column length does not match axis");
    const columns = { ...this._columns[axis], [key]: values };
    const frame = table(columns, index);
    this._epochs[axis] = (this._epochs[axis] || 0) + 1;
    this.cache.invalidate(`${axis}:`);
    this._columns[axis] = columns;
    this._frames[axis] = frame;
    this._emit();
  }

  _setTable(axis, value) {
    if (!(value instanceof NDframe) || value.ndim !== 2)
      throw new Error("Assign a Danfo DataFrame");
    const index = this._metadata()[axis === "obs" ? "obsNames" : "varNames"];
    const order = offsets(value.index, index);
    const columns = Object.fromEntries(
      value.columns.map((key) => [key, order.map((i) => value.column(key).values[i])]),
    );
    const frame = table(columns, index);
    this._epochs[axis] = (this._epochs[axis] || 0) + 1;
    this.cache.invalidate(`${axis}:`);
    this._columns[axis] = columns;
    this._frames[axis] = frame;
    this._emit();
  }

  initialize() {
    if (this._initializing) return this._initializing;
    const generation = this._generation;
    const pending = Promise.resolve()
      .then(() => this.adapter.getMetadata())
      .then((metadata) => {
        if (generation !== this._generation)
          throw new Error("Dataset changed during initialization");
        for (const [axis, names] of [
          ["obs", metadata.obsNames],
          ["var", metadata.varNames],
        ]) {
          const size = metadata.shape[axis === "obs" ? 0 : 1];
          if (
            !Array.isArray(names) ||
            names.length !== size ||
            new Set(names).size !== names.length
          ) {
            throw new Error(`Invalid ${axis} index in metadata`);
          }
        }
        this.schema = metadata;
        this._frames = { obs: table({}, metadata.obsNames), var: table({}, metadata.varNames) };
        this._emit();
        return this;
      })
      .catch((error) => {
        if (this._initializing === pending) this._initializing = null;
        throw error;
      });
    this._initializing = pending;
    return pending;
  }

  refresh() {
    this._generation += 1;
    this.cache.clear();
    this._columns = { obs: {}, var: {} };
    this._payloads = { X: {}, obsm: {}, uns: {} };
    this.schema = null;
    this._frames = { obs: table({}, []), var: table({}, []) };
    this._initializing = null;
    this._emit();
    return this.initialize();
  }

  invalidate({ field, key } = {}) {
    if (!field) {
      this._generation += 1;
      this.cache.clear();
      this._columns = { obs: {}, var: {} };
      this._frames = { obs: table({}, []), var: table({}, []) };
      this._payloads = { X: {}, obsm: {}, uns: {} };
      this._emit();
      return;
    }
    this._epochs[field] = (this._epochs[field] || 0) + 1;
    this.cache.invalidate(`${field}:`);
    if (field === "obs" || field === "var") {
      if (key !== undefined) delete this._columns[field][key];
      else this._columns[field] = {};
      const names = this.schema?.[field === "obs" ? "obsNames" : "varNames"] || [];
      this._frames[field] = table(this._columns[field], names);
    } else if (field === "X" || field === "obsm" || field === "uns") {
      this._payloads[field] = {};
    }
    this._emit();
  }

  _read(field, query, load) {
    const metadata = this._metadata();
    const generation = this._generation;
    const epoch = this._epochs[field] || 0;
    const key = `${field}:${JSON.stringify([metadata.datasetId, metadata.revision, query])}`;
    return this.cache
      .getOrLoad(key, () => load(metadata.revision))
      .then((value) => {
        if (generation !== this._generation || epoch !== (this._epochs[field] || 0)) {
          throw new Error("Dataset changed during read; retry using the current snapshot");
        }
        return value;
      });
  }

  async _loadTable(axis, columns) {
    const metadata = this._metadata();
    const generation = this._generation;
    const epoch = this._epochs[axis] || 0;
    const keys = typeof columns === "string" ? [columns] : columns;
    if (!Array.isArray(keys)) throw new Error("Specify annotation columns");
    const index = metadata[axis === "obs" ? "obsNames" : "varNames"];
    const method = axis === "obs" ? "getObs" : "getVar";
    const loaded = await Promise.all(
      keys.map(async (key) => {
        if (Object.hasOwn(this._columns[axis], key)) return [key, this._columns[axis][key]];
        if (!metadata[axis].includes(key)) throw new Error(`Unknown ${axis} column: ${key}`);
        const result = await this._read(axis, key, (revision) =>
          this.adapter[method](key, revision),
        );
        if (result.values.length !== index.length)
          throw new Error("Annotation length does not match index");
        return [key, offsets(result.index, index).map((i) => result.values[i])];
      }),
    );
    if (generation !== this._generation || epoch !== (this._epochs[axis] || 0)) {
      throw new Error("Dataset changed during annotation load");
    }
    // Merge only after awaiting: simultaneous loads must not overwrite each other.
    const merged = { ...this._columns[axis], ...Object.fromEntries(loaded) };
    const frame = table(merged, index);
    this._columns[axis] = merged;
    this._frames[axis] = frame;
    this._emit();
    return this[axis];
  }

  loadObs(columns) {
    return this._loadTable("obs", columns);
  }

  loadVar(columns) {
    return this._loadTable("var", columns);
  }

  _matrix(result, columns) {
    const rows = this.obsNames;
    const rowOrder = offsets(result.rowIndex, rows);
    const colOrder = offsets(result.columnIndex, columns);
    const [nRows, nColumns] = result.shape;
    if (
      nRows !== rows.length ||
      nColumns !== columns.length ||
      result.values.length !== nRows * nColumns
    ) {
      throw new Error("Matrix shape does not match axis index");
    }
    const values = new Float64Array(nRows * nColumns);
    rowOrder.forEach((sourceRow, r) =>
      colOrder.forEach((sourceColumn, c) => {
        const value = result.values[sourceRow * nColumns + sourceColumn];
        values[r * nColumns + c] = value == null ? NaN : value;
      }),
    );
    return { ...result, rowIndex: rows, columnIndex: [...columns], values };
  }

  async _expression({ genes } = {}) {
    if (!Array.isArray(genes) || !genes.length || new Set(genes).size !== genes.length) {
      throw new Error("Specify a non-empty list of unique genes");
    }
    const names = new Set(this.varNames);
    if (genes.some((gene) => !names.has(gene))) throw new Error("Unknown gene");
    const result = await this._read("X", genes, (revision) =>
      this.adapter.getExpression({ genes }, revision),
    );
    const matrix = this._matrix(result, genes);
    this._payloads.X = { ...this._payloads.X, [JSON.stringify(genes)]: matrix };
    this._emit();
    return matrix;
  }

  async _embedding(key) {
    if (!this._metadata().obsm.includes(key)) throw new Error(`Unknown embedding: ${key}`);
    const result = await this._read("obsm", key, (revision) =>
      this.adapter.getEmbedding(key, revision),
    );
    if (result.coordinateSpace !== "raw") throw new Error("Expected raw embedding coordinates");
    const matrix = this._matrix(result, result.columnIndex);
    this._payloads.obsm = { ...this._payloads.obsm, [key]: matrix };
    this._emit();
    return matrix;
  }

  async _uns(path) {
    if (
      !Array.isArray(path) ||
      !path.length ||
      path.some((key) => typeof key !== "string" || !key)
    ) {
      throw new Error("Specify a non-empty uns path");
    }
    const value = await this._read("uns", path, (revision) => this.adapter.getUns(path, revision));
    const mergePath = (current, parts) => {
      const [key, ...rest] = parts;
      return { ...current, [key]: rest.length ? mergePath(current?.[key], rest) : value };
    };
    this._payloads.uns = mergePath(this._payloads.uns, path);
    this._emit();
    return value;
  }
}
