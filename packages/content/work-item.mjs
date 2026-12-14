import { z } from "zod";

const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD")
  .refine((value) => {
    const year = Number(value.slice(0, 4));
    const date = new Date(value + "T12:00:00Z");
    return (
      year >= 1 &&
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "请选择有效的日历日期");

export const workItemSchema = z
  .object({
    title: z.string().trim().min(1, "请填写任务标题").max(200),
    notes: z.string().max(10000).default(""),
    scheduledDate: calendarDate.nullable().default(null),
    scheduledTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "请选择有效的安排时间")
      .nullable()
      .default(null),
    priority: z.enum(["low", "normal", "high"]).default("normal"),
    status: z.enum(["todo", "doing", "done"]).default("todo"),
    projectId: z.string().min(1).max(100).nullable().default(null),
    documentId: z.string().min(1).max(100).nullable().default(null),
  })
  .superRefine((item, context) => {
    if (item.scheduledTime && !item.scheduledDate)
      context.addIssue({
        code: "custom",
        path: ["scheduledTime"],
        message: "请先选择安排日期",
      });
  });
