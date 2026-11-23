import type { ChannelDriver, ChannelMessage, ChannelTarget } from "./driver";

export type FakeChannel = ChannelDriver & { sent: { target: ChannelTarget; message: ChannelMessage }[] };

// Sends nothing. Its provider id is the message's plain text (decision D20): the delivery row has no
// text column, and the end to end suite reads the digest text from it.
export function createFakeChannel(): FakeChannel {
  const sent: FakeChannel["sent"] = [];
  return {
    channel: "fake",
    sent,
    async send(target, message) {
      sent.push({ target, message });
      return { ok: true, data: { providerId: message.text } };
    },
  };
}
