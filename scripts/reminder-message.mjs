const KOREA_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_PLAN_DAYS = 7;

export const defaultMessage = "오늘 말씀을 읽고 모임방에 나눔을 남겨 보세요.";

// 잠금화면에 보일 수 있으므로 이름과 글 내용은 넣지 않습니다.
export function reminderMessage(shareCount) {
  return shareCount > 0
    ? `어제 모임방에 나눔 ${shareCount}개가 올라왔어요.`
    : defaultMessage;
}

export function yesterdayRange(dateKey) {
  const todayStart = Date.parse(`${dateKey}T00:00:00+09:00`);
  return { start: new Date(todayStart - DAY_MS), end: new Date(todayStart) };
}

function shiftDateKey(dateKey, days) {
  const koreanMidnight = Date.parse(`${dateKey}T00:00:00+09:00`);
  return new Date(koreanMidnight + days * DAY_MS + KOREA_OFFSET_MS)
    .toISOString().slice(0, 10);
}

// 알림을 누르면 말씀모임이 열리므로 말씀모임의 나눔만 셉니다.
export async function loadYesterdayShares(db, dateKey) {
  const { start, end } = yesterdayRange(dateKey);
  const roomsSnapshot = await db.collection("wordRooms").get();
  const rooms = roomsSnapshot.docs.filter((room) => room.get("type") !== "prayer");

  return Promise.all(rooms.map(async (room) => {
    // 지난 말씀에 늦게 단 나눔도 세되, 1년치 계획을 모두 읽지 않도록 최근 계획만 봅니다.
    const plansSnapshot = await room.ref.collection("plans")
      .where("date", ">=", shiftDateKey(dateKey, -RECENT_PLAN_DAYS))
      .where("date", "<=", dateKey)
      .get();
    const comments = await Promise.all(plansSnapshot.docs.map((plan) =>
      plan.ref.collection("comments")
        .where("createdAt", ">=", start)
        .where("createdAt", "<", end)
        .get()
    ));
    return {
      memberUids: room.get("memberUids") || [],
      authorUids: comments.flatMap((snapshot) =>
        snapshot.docs.map((comment) => comment.get("uid"))
      )
    };
  }));
}

// 받는 회원이 가입한 방에서 다른 회원이 쓴 나눔만 셉니다.
export function countSharesFor(uid, rooms) {
  return rooms
    .filter((room) => room.memberUids.includes(uid))
    .reduce((count, room) =>
      count + room.authorUids.filter((authorUid) => authorUid !== uid).length, 0);
}
