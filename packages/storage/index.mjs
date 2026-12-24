import { DatabaseSync } from "node:sqlite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { documentSchema, fromLegacy } from "../content/index.mjs";
import { workItemSchema } from "../content/work-item.mjs";
import { accountSchema, deliverySchema } from "../content/delivery.mjs";

export const failure = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const parse = (row) => (row ? JSON.parse(row.payload) : null);
export async function openPlatform(directory) {
  await mkdir(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, "yanshan.sqlite"));
  try {
    db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;",
    );
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (version > 1) throw failure("数据库版本较新，请使用对应版本的砚山", 409);
    db.exec(`CREATE TABLE IF NOT EXISTS entities(id TEXT PRIMARY KEY,kind TEXT NOT NULL,payload TEXT NOT NULL);
   CREATE INDEX IF NOT EXISTS entities_kind ON entities(kind);
   CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,payload TEXT NOT NULL);
   PRAGMA user_version=1;`);
    const stmt = {
      get: db.prepare("SELECT payload FROM entities WHERE kind=? AND id=?"),
      list: db.prepare(
        "SELECT payload FROM entities WHERE kind=? ORDER BY rowid DESC",
      ),
      put: db.prepare(
        "INSERT INTO entities(id,kind,payload) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload WHERE kind=excluded.kind",
      ),
      del: db.prepare("DELETE FROM entities WHERE kind=? AND id=?"),
      setting: db.prepare("SELECT payload FROM settings WHERE key=?"),
      set: db.prepare(
        "INSERT OR REPLACE INTO settings(key,payload) VALUES(?,?)",
      ),
      unset: db.prepare("DELETE FROM settings WHERE key=?"),
    };
    const transaction = (fn) => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = fn();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    };
    const get = (kind, id) => parse(stmt.get.get(kind, id));
    const list = (kind) => stmt.list.all(kind).map(parse);
    const setting = (key, fallback) => parse(stmt.setting.get(key)) ?? fallback;
    const set = (key, value) => stmt.set.run(key, JSON.stringify(value));
    const unset = (key) => stmt.unset.run(key);
    function save(kind, input, id = randomUUID(), expected) {
      const old = get(kind, id);
      if (old && expected !== undefined && old.version !== expected)
        throw failure("文档已有新版本，请先重新载入或导出当前内容", 409);
      if (!old && db.prepare("SELECT 1 FROM entities WHERE id=?").get(id))
        throw failure("记录标识冲突", 409);
      const now = new Date().toISOString();
      const record = {
        ...input,
        id,
        schemaVersion: 1,
        version: (old?.version || 0) + 1,
        createdAt: old?.createdAt || now,
        updatedAt: now,
      };
      stmt.put.run(id, kind, JSON.stringify(record));
      return record;
    }
    function saveDocument(input, id, expected) {
      const value = documentSchema.parse(input);
      const reading = value.metadata.reader;
      const linked = [
        value.body,
        ...["overview", "structure", "reading"].map(
          (key) => value.metadata[key] || "",
        ),
        ...(reading?.notes || []).map((note) => note.content),
      ].join("\n");
      value.assetIds = [
        ...new Set([
          ...value.assetIds,
          ...(reading?.pdfAssetId ? [reading.pdfAssetId] : []),
          ...(reading?.bookmarks || []).map((bookmark) => bookmark.assetId),
          ...(reading?.annotations || []).map((annotation) => annotation.assetId),
          ...(reading?.notes || []).flatMap((note) =>
            note.assetId ? [note.assetId] : [],
          ),
          ...Array.from(
            linked.matchAll(/\/api\/v1\/assets\/([a-f0-9-]+)\/file/g),
            (match) => match[1],
          ),
        ]),
      ];
      if (value.projectId && !get("project", value.projectId))
        throw failure("关联项目不存在");
      for (const assetId of value.assetIds)
        if (!get("asset", assetId)) throw failure("引用的资源不存在");
      const pageAssets = [
        reading?.pdfAssetId,
        ...(reading?.bookmarks || []).map((item) => item.assetId),
        ...(reading?.annotations || []).map((item) => item.assetId),
        ...(reading?.notes || []).map((item) => item.assetId),
      ].filter(Boolean);
      if (
        pageAssets.some(
          (assetId) => get("asset", assetId)?.mime !== "application/pdf",
        )
      )
        throw failure("页码定位必须关联 PDF 资源");
      const old = id ? get("document", id) : null;
      return save(
        "document",
        {
          ...value,
          ...(old?.publishedVersion
            ? { publishedVersion: old.publishedVersion }
            : {}),
        },
        id,
        expected,
      );
    }
    function saveWorkItem(input, id, expected) {
      const value = workItemSchema.parse(input);
      const old = id ? get("workItem", id) : null;
      if (id && !old) throw failure("任务不存在", 404);
      if (id && (!Number.isInteger(expected) || expected < 1))
        throw failure("缺少预期版本号");
      if (old && old.version !== expected)
        throw failure("任务已有新版本，请核对后保存", 409);
      if (value.projectId && !get("project", value.projectId))
        throw failure("关联项目不存在");
      if (value.documentId && !get("document", value.documentId))
        throw failure("关联内容不存在");
      return save(
        "workItem",
        {
          ...value,
          completedAt:
            value.status === "done"
              ? old?.status === "done"
                ? old.completedAt
                : new Date().toISOString()
              : null,
        },
        id,
        expected,
      );
    }
    function removeWorkItem(id, expected) {
      const old = get("workItem", id);
      if (!old) throw failure("任务不存在", 404);
      if (!Number.isInteger(expected) || expected < 1)
        throw failure("缺少预期版本号");
      if (old.version !== expected)
        throw failure("任务已有新版本，请核对后删除", 409);
      remove("workItem", id);
    }
    function saveAccount(input, id, expected) {
      const value = accountSchema.parse(input);
      return save("account", value, id, expected);
    }
    function saveDelivery(input, id, expected) {
      const value = deliverySchema.parse(input);
      // A new delivery must point at a kept account; historical records stay untouched.
      if (!id && !get("account", value.accountId))
        throw failure("所选账号不存在");
      return save("deliveryJob", value, id, expected);
    }
    function remove(kind, id) {
      if (!get(kind, id)) throw failure("记录不存在", 404);
      if (
        ["document", "project"].includes(kind) &&
        list("workItem").some(
          (item) =>
            item[kind === "document" ? "documentId" : "projectId"] === id,
        )
      )
        throw failure("任务仍关联这项内容，请先在任务中解除关联", 409);
      if (
        kind === "asset" &&
        [...list("document"), ...list("revision")].some(
          (d) =>
            d.assetIds.includes(id) || d.body.includes(`/api/v1/assets/${id}/`),
        )
      )
        throw failure("资源正在被文档或版本快照引用，请先保留所需资源", 409);
      if (
        kind === "project" &&
        list("document").some((d) => d.projectId === id)
      )
        throw failure("项目仍包含文档，请先移动文档", 409);
      // Delivery records keep their own snapshot, so removing an account never rewrites history.
      stmt.del.run(kind, id);
    }
    function snapshot(id) {
      const doc = get("document", id);
      if (!doc) throw failure("文档不存在", 404);
      return save("revision", {
        ...doc,
        documentId: id,
        documentVersion: doc.version,
        hash: createHash("sha256").update(JSON.stringify(doc)).digest("hex"),
      });
    }
    // One-time migration of the pre-platform state file; the original is never overwritten.
    if (!setting("legacy-migrated", false)) {
      let state = { drafts: [], accounts: [], jobs: [] };
      try {
        const original = await readFile(join(directory, "state.json"), "utf8");
        state = JSON.parse(original);
        for (const key of ["drafts", "accounts", "jobs"])
          if (!Array.isArray(state[key]))
            throw failure("旧数据格式不完整，迁移已停止");
        await writeFile(join(directory, "state.pre-sqlite.json"), original, {
          flag: "wx",
        }).catch((e) => {
          if (e.code !== "EEXIST") throw e;
        });
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      transaction(() => {
        for (const draft of state.drafts)
          save("document", fromLegacy(draft), draft.id);
        set("legacy", { accounts: state.accounts, jobs: state.jobs });
        set("legacy-migrated", true);
      });
    }
    // Accounts and delivery records become first-class entities; nothing is kept in settings.
    if (!setting("legacy-deliveries-migrated", false)) {
      const legacy = setting("legacy", { accounts: [], jobs: [] });
      transaction(() => {
        for (const account of legacy.accounts || [])
          if (account?.id)
            save(
              "account",
              {
                platform: account.platform,
                name: String(account.name || account.platform),
              },
              account.id,
            );
        for (const job of legacy.jobs || [])
          if (job?.id && job.post)
            save(
              "deliveryJob",
              {
                accountId: job.accountId,
                accountName: job.accountName || "",
                platform: job.platform,
                title: job.title,
                hash: job.hash,
                status: job.status,
                mode: job.mode,
                post: job.post,
                warnings: job.warnings || [],
                message: job.message || "",
                remoteUrl: job.remoteUrl || null,
                confirmedAt: job.confirmedAt || null,
              },
              job.id,
            );
        unset("legacy");
        set("legacy-deliveries-migrated", true);
      });
    }
    return {
      directory,
      db,
      get,
      list,
      save,
      saveDocument,
      saveWorkItem,
      saveAccount,
      saveDelivery,
      removeWorkItem,
      remove,
      snapshot,
      transaction,
      setting,
      set,
      unset,
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
