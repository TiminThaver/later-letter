import { z } from "zod";

const uuid = z.string().uuid();

export const createLetterSchema = z.object({
  body: z.string().trim().min(1, "Write something to your future self.").max(50_000),
  subject: z.string().trim().max(160).optional().default(""),
  recipientEmail: z.email().max(320).transform((value) => value.toLowerCase()),
  deliverAt: z.iso.datetime({ offset: true }),
  timezone: z.string().min(1).max(100),
  visibility: z.literal("private").default("private"),
  termsAccepted: z.literal(true)
}).superRefine((value, ctx) => {
  if (new Date(value.deliverAt).getTime() <= Date.now() + 30_000) {
    ctx.addIssue({ code: "custom", path: ["deliverAt"], message: "Delivery must be in the future." });
  }
});

export const manageLetterSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("reschedule"), deliverAt: z.iso.datetime({ offset: true }) }),
  z.object({ action: z.literal("recipient"), recipientEmail: z.email().max(320).transform((v) => v.toLowerCase()) })
]);

export const reportSchema = z.object({
  letterId: uuid,
  reason: z.enum(["personal_information", "harassment", "spam", "other"]),
  details: z.string().trim().max(500).optional()
});
