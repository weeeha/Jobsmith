import { describe, expect, it } from "vitest";
import { createFakeChannel } from "@/lib/notify/channels/fake";
import { NOTIFY_CHANNEL_NAMES, DELIVERY_KINDS, DELIVERY_STATUSES, LINK_STATUSES } from "@/lib/notify/values";
import * as schema from "@/lib/db/schema";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { batchTitle } from "@/lib/notify/messages";

describe("the fake channel", () => {
  it("sends nothing and returns ok with a provider id carrying the plain text of the message", async () => {
    const fake = createFakeChannel();
    const message = { subject: "s", text: "Jobsmith: 2 new roles", html: "<p>x</p>", telegramHtml: "<b>x</b>", url: "https://app.test/feed" };
    const result = await fake.send({ userId: "u1", chatId: "42" }, message);
    expect(result).toEqual({ ok: true, data: { providerId: "Jobsmith: 2 new roles" } });
    expect(fake.sent).toEqual([{ target: { userId: "u1", chatId: "42" }, message }]);
    expect(fake.channel).toBe("fake");
  });
});

describe("values match the table checks", () => {
  const checkText = (table: Parameters<typeof getTableConfig>[0], name: string) => {
    const check = getTableConfig(table).checks.find((c) => c.name === name);
    return check ? new PgDialect().sqlToQuery(check.value).sql : "";
  };
  it("channels, delivery kinds and statuses and link statuses are the ones the constraints list", () => {
    for (const channel of NOTIFY_CHANNEL_NAMES) {
      expect(checkText(schema.notificationDelivery, "notification_delivery_channel_check")).toContain(channel);
      expect(checkText(schema.notifyChannel, "notify_channel_channel_check")).toContain(channel);
    }
    for (const kind of DELIVERY_KINDS) expect(checkText(schema.notificationDelivery, "notification_delivery_kind_check")).toContain(kind);
    for (const status of DELIVERY_STATUSES) expect(checkText(schema.notificationDelivery, "notification_delivery_status_check")).toContain(status);
    for (const status of LINK_STATUSES) expect(checkText(schema.telegramLink, "telegram_link_status_check")).toContain(status);
  });
});

describe("batchTitle", () => {
  it("reads '5 new roles at 3 companies' and '1 new role at 1 company'", () => {
    expect(batchTitle(5, 3)).toBe("5 new roles at 3 companies");
    expect(batchTitle(1, 1)).toBe("1 new role at 1 company");
  });
});
