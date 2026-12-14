import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workItemSchema } from "../packages/content/work-item.mjs";
import {
  localDateKey,
  calendarDays,
  getPlannerData,
  filterWorkItems,
} from "../apps/studio/src/lib/work-items.mjs";
import { openPlatform } from "../packages/storage/index.mjs";
import { exportBackup, restoreBackup } from "../packages/storage/backup.mjs";

test("任务安排校验真实日历日期、时间和轻量默认值", () => {
  const item = workItemSchema.parse({ title: "  读一篇论文  " });
  assert.equal(item.title, "读一篇论文");
  assert.equal(item.status, "todo");
  assert.equal(item.scheduledDate, null);
  for (const date of [
    "2026-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-1-1",
    "0000-01-01",
  ])
    assert.equal(
      workItemSchema.safeParse({ title: "任务", scheduledDate: date }).success,
      false,
      date,
    );
  assert.equal(
    workItemSchema.safeParse({
      title: "任务",
      scheduledDate: "2028-02-29",
      scheduledTime: "09:30",
    }).success,
    true,
  );
  for (const time of ["24:00", "9:00", "09:60"])
    assert.equal(
      workItemSchema.safeParse({
        title: "任务",
        scheduledDate: "2026-11-30",
        scheduledTime: time,
      }).success,
      false,
    );
  assert.equal(
    workItemSchema.safeParse({ title: "任务", scheduledTime: "09:00" }).success,
    false,
  );
  assert.equal(workItemSchema.safeParse({ title: " " }).success, false);
});

test("日历日派生保留本地日期并正确跨月、跨年和闰年", () => {
  assert.equal(localDateKey(new Date(2026, 10, 30, 0, 5)), "2026-11-30");
  assert.deepEqual(calendarDays("2026-12-29", 7), [
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
    "2027-01-04",
  ]);
  assert.deepEqual(calendarDays("2028-02-28", 3), [
    "2028-02-28",
    "2028-02-29",
    "2028-03-01",
  ]);
});

test("今天包含单独的逾期组，七日安排、未安排、已完成互不混淆", () => {
  const make = (id, scheduledDate, priority = "normal", status = "todo") => ({
    id,
    title: id,
    notes: "",
    scheduledDate,
    scheduledTime: null,
    priority,
    status,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    projectId: null,
    documentId: null,
  });
  const items = [
    make("late", "2026-11-29"),
    make("normal", "2026-11-30"),
    make("high", "2026-11-30", "high"),
    make("next", "2026-12-06"),
    make("outside", "2026-12-07"),
    make("inbox", null),
    make("done", "2026-11-29", "normal", "done"),
  ];
  const data = getPlannerData(items, "2026-11-30");
  assert.equal(data.overdue.length, 1);
  assert.equal(data.today.length, 2);
  assert.equal(data.upcoming.length, 3);
  assert.equal(data.inbox.length, 1);
  assert.equal(data.done.length, 1);
  assert.deepEqual(
    filterWorkItems(items, { scope: "today", today: "2026-11-30" }).map(
      (item) => item.id,
    ),
    ["late", "high", "normal"],
  );
  assert.deepEqual(
    filterWorkItems(items, {
      scope: "inbox",
      today: "2026-11-30",
      query: "missing",
    }),
    [],
  );
  assert.equal(
    filterWorkItems(items, {
      scope: "date",
      date: "2026-12-07",
      today: "2026-11-30",
    })[0].id,
    "outside",
  );
});

test("SQLite 任务保存、完成时间、冲突、引用保护和备份恢复", async () => {
  const root = await mkdtemp(join(tmpdir(), "yanshan-work-items-"));
  const restoredRoot = await mkdtemp(join(tmpdir(), "yanshan-work-restore-"));
  let db, restored;
  try {
    db = await openPlatform(root);
    const project = db.save("project", { name: "课题" });
    const doc = db.saveDocument({ title: "文献", kind: "paper" });
    const item = db.saveWorkItem({
      title: "精读",
      projectId: project.id,
      documentId: doc.id,
      scheduledDate: "2026-11-30",
    });
    assert.equal(db.list("task").length, 0);
    assert.equal(item.completedAt, null);
    const done = db.saveWorkItem(
      { ...item, status: "done" },
      item.id,
      item.version,
    );
    assert.ok(done.completedAt);
    const again = db.saveWorkItem(
      { ...done, notes: "补充" },
      done.id,
      done.version,
    );
    assert.equal(again.completedAt, done.completedAt);
    assert.throws(
      () => db.saveWorkItem(item, item.id, item.version),
      (error) => error.status === 409,
    );
    assert.throws(
      () => db.removeWorkItem(item.id, item.version),
      (error) => error.status === 409,
    );
    assert.throws(
      () => db.saveWorkItem({ title: "坏引用", documentId: "missing" }),
      (error) => error.status === 400,
    );
    assert.throws(
      () => db.remove("document", doc.id),
      (error) => error.status === 409,
    );
    assert.throws(
      () => db.remove("project", project.id),
      (error) => error.status === 409,
    );
    const reopened = db.saveWorkItem(
      { ...again, status: "doing" },
      again.id,
      again.version,
    );
    assert.equal(reopened.completedAt, null);
    const zip = await exportBackup(db);
    const filename = join(root, "task-backup.zip");
    await writeFile(filename, zip);
    await restoreBackup(restoredRoot, filename);
    restored = await openPlatform(restoredRoot);
    assert.equal(restored.get("workItem", item.id).status, "doing");
    db.close();
    db = await openPlatform(root);
    assert.equal(db.get("workItem", item.id).notes, "补充");
    db.removeWorkItem(item.id, reopened.version);
    db.remove("document", doc.id);
    db.remove("project", project.id);
    assert.equal(db.list("workItem").length, 0);
  } finally {
    db?.close();
    restored?.close();
    await rm(root, { recursive: true, force: true });
    await rm(restoredRoot, { recursive: true, force: true });
  }
});
