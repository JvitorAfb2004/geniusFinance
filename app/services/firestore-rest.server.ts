/**
 * Firestore over the REST API (v1).
 *
 * The official `firebase-admin` SDK depends on gRPC/protobufjs, which builds
 * parsers with `new Function()` and is rejected by the Cloudflare Workers
 * runtime. This module exposes the small subset of the admin Firestore API the
 * app uses (doc get/set/create/update/delete, add, where/orderBy/limit queries)
 * on top of plain `fetch`.
 *
 * Usage:
 *   const db = getFirestoreClient();
 *   const snap = await db.collection("plans").doc("abc").get();
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const TOKEN_TTL_MS = 50 * 60 * 1000;

type JsonObject = Record<string, unknown>;

interface FirestoreCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  databaseId: string;
}

export interface DocumentSnapshot {
  readonly id: string;
  readonly exists: boolean;
  data(): JsonObject;
}

export interface QuerySnapshot {
  readonly empty: boolean;
  readonly docs: DocumentSnapshot[];
}

export interface DocumentReference {
  readonly id: string;
  readonly path: string;
  get(): Promise<DocumentSnapshot>;
  set(data: JsonObject, options?: { merge?: boolean }): Promise<void>;
  create(data: JsonObject): Promise<void>;
  update(data: JsonObject): Promise<void>;
  delete(): Promise<void>;
  collection(collectionPath: string): CollectionReference;
}

export interface Query {
  where(field: string, op: "==" | "!=" | "<" | "<=" | ">" | ">=", value: unknown): Query;
  orderBy(field: string, direction?: "asc" | "desc"): Query;
  limit(count: number): Query;
  get(): Promise<QuerySnapshot>;
}

export interface CollectionReference extends Query {
  readonly path: string;
  doc(id: string): DocumentReference;
  add(data: JsonObject): Promise<{ id: string }>;
}

export interface FirestoreClient {
  collection(path: string): CollectionReference;
}

export class FirestoreAlreadyExistsError extends Error {
  readonly code = 6;
  constructor(path: string) {
    super(`document already exists: ${path}`);
    this.name = "FirestoreAlreadyExistsError";
  }
}

export class FirestoreNotFoundError extends Error {
  readonly code = 5;
  constructor(path: string) {
    super(`document not found: ${path}`);
    this.name = "FirestoreNotFoundError";
  }
}

let cachedToken: { value: string; expiresAt: number } | null = null;
let cachedSigningKey: CryptoKey | null = null;

function readCredentials(): FirestoreCredentials {
  const projectId = String(process.env.FIREBASE_PROJECT_ID || "").trim();
  const clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  const privateKey = String(process.env.FIREBASE_PRIVATE_KEY || "")
    .trim()
    .replace(/\\n/g, "\n");
  const databaseId = String(process.env.FIREBASE_DATABASE_ID || "").trim() || "(default)";

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase credentials are not configured (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).",
    );
  }

  return { projectId, clientEmail, privateKey, databaseId };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}

async function getSigningKey(privateKey: string): Promise<CryptoKey> {
  if (cachedSigningKey) return cachedSigningKey;
  cachedSigningKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return cachedSigningKey;
}

async function createSignedJwt(credentials: FirestoreCredentials): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: credentials.clientEmail,
        scope: FIRESTORE_SCOPE,
        aud: TOKEN_URL,
        iat: nowSeconds,
        exp: nowSeconds + 3600,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const key = await getSigningKey(credentials.privateKey);
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${toBase64Url(new Uint8Array(signature))}`;
}

async function getAccessToken(credentials: FirestoreCredentials): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;

  const assertion = await createSignedJwt(credentials);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to obtain Google access token (status ${response.status}): ${await response.text()}`);
  }
  const payload = (await response.json()) as { access_token?: string };
  if (!payload.access_token) throw new Error("Google token response did not include access_token");

  cachedToken = { value: payload.access_token, expiresAt: Date.now() + TOKEN_TTL_MS };
  return cachedToken.value;
}

function encodeValue(value: unknown): JsonObject {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return { nullValue: null };
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object") {
    return { mapValue: { fields: encodeFields(value as JsonObject) } };
  }
  throw new Error(`Unsupported Firestore value type: ${typeof value}`);
}

function encodeFields(data: JsonObject): Record<string, JsonObject> {
  const fields: Record<string, JsonObject> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    fields[key] = encodeValue(value);
  }
  return fields;
}

function decodeValue(value: JsonObject): unknown {
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("referenceValue" in value) return value.referenceValue;
  if ("geoPointValue" in value) return value.geoPointValue;
  if ("arrayValue" in value) {
    const values = (value.arrayValue as { values?: JsonObject[] }).values || [];
    return values.map(decodeValue);
  }
  if ("mapValue" in value) {
    return decodeFields((value.mapValue as { fields?: Record<string, JsonObject> }).fields || {});
  }
  return null;
}

function decodeFields(fields: Record<string, JsonObject> = {}): JsonObject {
  const data: JsonObject = {};
  for (const [key, value] of Object.entries(fields)) data[key] = decodeValue(value);
  return data;
}

function documentIdFromName(name: string): string {
  const segments = name.split("/");
  return segments[segments.length - 1];
}

function splitCollectionPath(path: string): { parent: string; collectionId: string } {
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0 || segments.length % 2 === 0) {
    throw new Error(`Invalid Firestore collection path "${path}" (expected an odd number of segments)`);
  }
  return {
    collectionId: segments[segments.length - 1],
    parent: segments.slice(0, -1).join("/"),
  };
}

function documentsUrl(credentials: FirestoreCredentials, path: string): string {
  const base = `https://firestore.googleapis.com/v1/projects/${credentials.projectId}/databases/${credentials.databaseId}/documents`;
  if (!path) return base;
  const encoded = path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${base}/${encoded}`;
}

async function firestoreFetch(
  credentials: FirestoreCredentials,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = await getAccessToken(credentials);
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  return response;
}

function snapshotFromDocument(document: { name: string; fields?: Record<string, JsonObject> }): DocumentSnapshot {
  const data = decodeFields(document.fields);
  return {
    id: documentIdFromName(document.name),
    exists: true,
    data: () => data,
  };
}

const MISSING_SNAPSHOT: DocumentSnapshot = { id: "", exists: false, data: () => ({}) };

function createDocumentReference(path: string): DocumentReference {
  const docPath = path.replace(/^\/+|\/+$/g, "");
  const id = documentIdFromName(docPath);

  return {
    id,
    path: docPath,
    async get() {
      const credentials = readCredentials();
      const response = await firestoreFetch(credentials, documentsUrl(credentials, docPath));
      if (response.status === 404) return { ...MISSING_SNAPSHOT, id };
      if (!response.ok) throw new Error(`Firestore read failed (${response.status}) for ${docPath}: ${await response.text()}`);
      return snapshotFromDocument((await response.json()) as { name: string; fields?: Record<string, JsonObject> });
    },
    async set(data, options) {
      const credentials = readCredentials();
      const params = new URLSearchParams();
      if (options?.merge) {
        for (const key of Object.keys(data)) params.append("updateMask.fieldPaths", key);
      }
      const url = `${documentsUrl(credentials, docPath)}${params.size ? `?${params}` : ""}`;
      const response = await firestoreFetch(credentials, url, {
        method: "PATCH",
        body: JSON.stringify({ fields: encodeFields(data) }),
      });
      if (!response.ok) throw new Error(`Firestore write failed (${response.status}) for ${docPath}: ${await response.text()}`);
    },
    async create(data) {
      const credentials = readCredentials();
      const url = `${documentsUrl(credentials, docPath)}?currentDocument.exists=false`;
      const response = await firestoreFetch(credentials, url, {
        method: "PATCH",
        body: JSON.stringify({ fields: encodeFields(data) }),
      });
      if (response.status === 409 || response.status === 412 || response.status === 400) {
        throw new FirestoreAlreadyExistsError(docPath);
      }
      if (!response.ok) throw new Error(`Firestore create failed (${response.status}) for ${docPath}: ${await response.text()}`);
    },
    async update(data) {
      const credentials = readCredentials();
      const params = new URLSearchParams();
      for (const key of Object.keys(data)) params.append("updateMask.fieldPaths", key);
      const url = `${documentsUrl(credentials, docPath)}${params.size ? `?${params}` : ""}`;
      const response = await firestoreFetch(credentials, url, {
        method: "PATCH",
        body: JSON.stringify({ fields: encodeFields(data) }),
      });
      if (!response.ok) throw new Error(`Firestore update failed (${response.status}) for ${docPath}: ${await response.text()}`);
    },
    async delete() {
      const credentials = readCredentials();
      const response = await firestoreFetch(credentials, documentsUrl(credentials, docPath), { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Firestore delete failed (${response.status}) for ${docPath}: ${await response.text()}`);
      }
    },
    collection(collectionPath: string) {
      return createCollectionReference(`${docPath}/${collectionPath}`);
    },
  };
}

interface QueryState {
  filters: Array<{ field: string; op: string; value: unknown }>;
  order?: { field: string; direction: "asc" | "desc" };
  limit?: number;
}

function buildStructuredQuery(collectionPath: string, state: QueryState): JsonObject {
  const { parent, collectionId } = splitCollectionPath(collectionPath);
  const query: JsonObject = {
    from: [{ collectionId, ...(parent ? { allDescendants: false } : {}) }],
  };

  if (state.filters.length === 1) {
    const [filter] = state.filters;
    query.where = {
      fieldFilter: {
        field: { fieldPath: filter.field },
        op: filter.op,
        value: encodeValue(filter.value),
      },
    };
  } else if (state.filters.length > 1) {
    query.where = {
      compositeFilter: {
        op: "AND",
        filters: state.filters.map((filter) => ({
          fieldFilter: {
            field: { fieldPath: filter.field },
            op: filter.op,
            value: encodeValue(filter.value),
          },
        })),
      },
    };
  }

  if (state.order) {
    query.orderBy = [
      { field: { fieldPath: state.order.field }, direction: state.order.direction === "desc" ? "DESCENDING" : "ASCENDING" },
    ];
  }
  if (state.limit) query.limit = state.limit;

  return query;
}

const OPERATOR_MAP: Record<string, string> = {
  "==": "EQUAL",
  "!=": "NOT_EQUAL",
  "<": "LESS_THAN",
  "<=": "LESS_THAN_OR_EQUAL",
  ">": "GREATER_THAN",
  ">=": "GREATER_THAN_OR_EQUAL",
};

interface QueryRow {
  document?: { name: string; fields?: Record<string, JsonObject> };
}

function parseQueryRows(body: string): QueryRow[] {
  const trimmed = body.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed) as QueryRow[];
    } catch {
      return [];
    }
  }
  const rows: QueryRow[] = [];
  for (const line of trimmed.split("\n")) {
    if (!line.trim()) continue;
    try {
      rows.push(JSON.parse(line) as QueryRow);
    } catch {
      throw new Error(`Unexpected Firestore query response: ${trimmed.slice(0, 200)}`);
    }
  }
  return rows;
}

function createQuery(collectionPath: string, state: QueryState): Query {
  const query: Query = {
    where(field, op, value) {
      const mapped = OPERATOR_MAP[op];
      if (!mapped) throw new Error(`Unsupported Firestore operator "${op}"`);
      return createQuery(collectionPath, { ...state, filters: [...state.filters, { field, op: mapped, value }] });
    },
    orderBy(field, direction = "asc") {
      return createQuery(collectionPath, { ...state, order: { field, direction } });
    },
    limit(count) {
      return createQuery(collectionPath, { ...state, limit: count });
    },
    async get() {
      const credentials = readCredentials();
      const { parent } = splitCollectionPath(collectionPath);
      const url = `${documentsUrl(credentials, parent)}:runQuery`;
      const response = await firestoreFetch(credentials, url, {
        method: "POST",
        body: JSON.stringify({ structuredQuery: buildStructuredQuery(collectionPath, state) }),
      });
      if (!response.ok) {
        throw new Error(`Firestore query failed (${response.status}) for ${collectionPath}: ${await response.text()}`);
      }
      const body = await response.text();
      const docs: DocumentSnapshot[] = [];
      for (const row of parseQueryRows(body)) {
        if (row.document) docs.push(snapshotFromDocument(row.document));
      }
      return { empty: docs.length === 0, docs };
    },
  };
  return query;
}

function createCollectionReference(path: string): CollectionReference {
  const collectionPath = path.replace(/^\/+|\/+$/g, "");
  const query = createQuery(collectionPath, { filters: [] });

  return {
    ...query,
    path: collectionPath,
    doc(id: string) {
      if (!id) throw new Error(`Missing document id for collection "${collectionPath}"`);
      return createDocumentReference(`${collectionPath}/${id}`);
    },
    async add(data) {
      const credentials = readCredentials();
      const response = await firestoreFetch(credentials, documentsUrl(credentials, collectionPath), {
        method: "POST",
        body: JSON.stringify({ fields: encodeFields(data) }),
      });
      if (!response.ok) {
        throw new Error(`Firestore add failed (${response.status}) for ${collectionPath}: ${await response.text()}`);
      }
      const created = (await response.json()) as { name: string };
      return { id: documentIdFromName(created.name) };
    },
  };
}

export function getFirestoreClient(): FirestoreClient {
  return {
    collection: (path: string) => createCollectionReference(path),
  };
}
