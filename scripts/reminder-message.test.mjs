import test from "node:test";
import assert from "node:assert/strict";
import {
  countSharesFor, defaultMessage, loadYesterdayShares, reminderMessage, yesterdayRange
} from "./reminder-message.mjs";

const docOf = (data, children = {}) => ({
  get: (field) => data[field],
  ref: { collection: (name) => collectionOf(children[name] || []) }
});

function collectionOf(docs, filters = []) {
  return {
    where: (field, operator, value) => collectionOf(docs, [...filters, { field, operator, value }]),
    get: async () => ({
      docs: docs.filter((item) => filters.every(({ field, operator, value }) => {
        const actual = item.get(field);
        if (operator === ">=") return actual >= value;
        if (operator === "<=") return actual <= value;
        if (operator === "<") return actual < value;
        throw new Error(`Unexpected operator ${operator}`);
      }))
    })
  };
}

const comment = (uid, createdAt) => docOf({ uid, createdAt: new Date(createdAt) });

test("나눔이 있으면 개수를, 없으면 기본 문구를 쓴다", () => {
  assert.equal(reminderMessage(3), "어제 모임방에 나눔 3개가 올라왔어요.");
  assert.equal(reminderMessage(0), defaultMessage);
});

test("어제는 한국 시간 자정부터 자정까지다", () => {
  assert.deepEqual(yesterdayRange("2027-01-01"), {
    start: new Date("2026-12-30T15:00:00Z"),
    end: new Date("2026-12-31T15:00:00Z")
  });
});

test("가입한 말씀모임에 다른 회원이 어제 쓴 나눔만 센다", async () => {
  const db = {
    collection: () => collectionOf([
      docOf({ memberUids: ["a", "b"] }, {
        plans: [
          docOf({ date: "2026-12-31" }, { comments: [
            comment("a", "2026-12-30T15:00:00Z"),
            comment("b", "2026-12-31T14:59:59Z"),
            comment("b", "2026-12-31T15:00:00Z"),
            comment("b", "2026-12-30T14:59:59Z")
          ] }),
          docOf({ date: "2026-12-25" }, { comments: [comment("b", "2026-12-31T03:00:00Z")] }),
          docOf({ date: "2026-12-24" }, { comments: [comment("b", "2026-12-31T03:00:00Z")] })
        ]
      }),
      docOf({ type: "word", memberUids: ["a", "c"] }, {
        plans: [docOf({ date: "2026-12-31" }, { comments: [comment("c", "2026-12-31T03:00:00Z")] })]
      }),
      docOf({ type: "prayer", memberUids: ["a", "b"] }, {
        plans: [docOf({ date: "2026-12-31" }, { comments: [comment("b", "2026-12-31T03:00:00Z")] })]
      })
    ])
  };
  const rooms = await loadYesterdayShares(db, "2027-01-01");
  assert.equal(countSharesFor("a", rooms), 3);
  assert.equal(countSharesFor("b", rooms), 1);
  assert.equal(countSharesFor("c", rooms), 0);
  assert.equal(countSharesFor("d", rooms), 0);
});
